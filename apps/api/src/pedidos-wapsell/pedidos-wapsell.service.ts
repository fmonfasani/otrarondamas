import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { BusinessContextService } from '../business-context/business-context.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import type { CreatePedidoWapsellDto } from './dto/pedido-wapsell.dto';

export const PEDIDO_TIPOS = ['CAMBIO_ROL', 'ROL_NUEVO', 'OTRO'] as const;
export const PEDIDO_ESTADOS = ['ABIERTO', 'EN_CURSO', 'RESUELTO', 'RECHAZADO'] as const;
export type PedidoEstado = (typeof PEDIDO_ESTADOS)[number];

/** Which state can follow which (a closed request is final; Wapsell answers when closing it). */
const NEXT: Readonly<Record<PedidoEstado, readonly PedidoEstado[]>> = {
  ABIERTO: ['EN_CURSO', 'RESUELTO', 'RECHAZADO'],
  EN_CURSO: ['RESUELTO', 'RECHAZADO'],
  RESUELTO: [],
  RECHAZADO: [],
};

export function canMove(from: string, to: string) {
  return (NEXT[from as PedidoEstado] ?? []).includes(to as PedidoEstado);
}

/**
 * OR-B4-060 C3 (Owner 2026-12-03) — «Pedidos a Wapsell», the Business side. Only the Owner asks
 * and sees them («the Owner assigns, Wapsell designs»). Wapsell answers from the platform admin
 * (PlatformAdminService).
 */
@Injectable()
export class PedidosWapsellService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async ownerContext(auth: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(auth);
    if (context.role !== 'OWNER') {
      throw new ForbiddenException('Solo el Owner hace pedidos a Wapsell');
    }
    return context;
  }

  async list(auth: AuthenticatedUser) {
    const context = await this.ownerContext(auth);
    return this.prismaFactory.forCompany(context.businessId).pedidoWapsell.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        tipo: true,
        asunto: true,
        detalle: true,
        estado: true,
        respuesta: true,
        createdAt: true,
        updatedAt: true,
        cerradoAt: true,
      },
    });
  }

  async create(auth: AuthenticatedUser, dto: CreatePedidoWapsellDto) {
    const context = await this.ownerContext(auth);
    const db = this.prismaFactory.forCompany(context.businessId);
    return db.$transaction(async (tx) => {
      const pedido = await tx.pedidoWapsell.create({
        data: {
          businessId: context.businessId,
          tipo: dto.tipo,
          asunto: dto.asunto.trim(),
          detalle: dto.detalle.trim(),
          creadoPorId: auth.id,
        },
      });
      await recordAudit(tx, context.businessId, auth.id, {
        accion: 'PEDIDO_WAPSELL_CREADO',
        entidad: 'PedidoWapsell',
        entidadId: pedido.id,
        despues: { tipo: pedido.tipo, asunto: pedido.asunto },
      });
      return pedido;
    });
  }
}

/** Platform side: move a request on and answer it (used by PlatformAdminService). */
export function validateAnswer(current: string, estado: string, respuesta: string | undefined) {
  if (!canMove(current, estado)) {
    throw new ConflictException(
      current === 'RESUELTO' || current === 'RECHAZADO'
        ? 'Ese pedido ya está cerrado'
        : 'Ese cambio de estado no es posible',
    );
  }
  const closing = estado === 'RESUELTO' || estado === 'RECHAZADO';
  if (closing && !respuesta?.trim()) {
    throw new BadRequestException('Al cerrar un pedido, escribí la respuesta para el negocio');
  }
}

export function notFoundPedido(): never {
  throw new NotFoundException('Pedido no encontrado');
}
