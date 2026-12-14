import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { canMove as canMovePedido } from '../../pedidos-wapsell/pedidos-wapsell.service';
import type {
  CreateDevActividadDto,
  CreateDevComentarioDto,
  CreateDevTicketDto,
  MoveDevTicketDto,
  UpdateDevActividadDto,
  UpdateDevTicketDto,
} from './development.dto';
import { canMoveTicket, pedidoEstadoFor, TICKET_ESTADOS, type TicketEstado } from './ticket-states';

export type DevActor = { id: string; nombre: string };
type Tx = Prisma.TransactionClient;

const FINAL: readonly string[] = ['CERRADO', 'RECHAZADO'];
const EDITABLE = [
  'titulo',
  'descripcion',
  'naturaleza',
  'alcance',
  'prioridad',
  'severidad',
  'responsable',
  'fechaObjetivo',
  'criteriosAceptacion',
  'proximaAccion',
  'proyectoId',
] as const;

/** Required text fields keep '' when cleared; optional ones become null; the date is parsed. */
function editedValue(key: (typeof EDITABLE)[number], raw: string): string | Date | null {
  if (key === 'fechaObjetivo') return raw ? new Date(raw) : null;
  const text = raw.trim();
  if (text) return text;
  return key === 'descripcion' || key === 'criteriosAceptacion' ? '' : null;
}

export interface TicketFilters {
  origen?: string;
  estado?: string;
  naturaleza?: string;
  q?: string;
}

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 1 — tickets of Wapsell's evolution (platform admin only).
 * Platform-level tables through the system client: never inside a Business. A CLIENTE ticket is
 * its Owner's PedidoWapsell seen from Wapsell; moving the ticket moves the request the Owner sees,
 * with the same rules (forward only, an answer to close) and the same audit in their Business.
 */
@Injectable()
export class DevelopmentService {
  constructor(private readonly prisma: PrismaService) {}

  private event(
    tx: Tx | PrismaService,
    actor: DevActor,
    entidad: string,
    entidadId: string,
    accion: string,
    detail: { antes?: unknown; despues?: unknown; motivo?: string | null } = {},
  ) {
    return tx.devEvento.create({
      data: {
        entidad,
        entidadId,
        accion,
        antes: (detail.antes ?? undefined) as Prisma.InputJsonValue | undefined,
        despues: (detail.despues ?? undefined) as Prisma.InputJsonValue | undefined,
        motivo: detail.motivo ?? null,
        autorId: actor.id,
        autorNombre: actor.nombre,
      },
    });
  }

  /** Every Owner request has its CLIENTE ticket (D-GD-2). Idempotent: the link is unique. */
  async syncClientTickets() {
    const missing = await this.prisma.pedidoWapsell.findMany({
      where: { DevTicket: null },
      select: {
        id: true,
        businessId: true,
        asunto: true,
        detalle: true,
        estado: true,
        respuesta: true,
      },
      take: 500,
    });
    if (missing.length === 0) return 0;
    const map: Record<string, TicketEstado> = {
      EN_CURSO: 'EN_PROGRESO',
      RESUELTO: 'RESUELTO',
      RECHAZADO: 'RECHAZADO',
    };
    const created = await this.prisma.devTicket.createMany({
      data: missing.map((p) => ({
        titulo: p.asunto,
        descripcion: p.detalle,
        origen: 'CLIENTE',
        naturaleza: 'EVOLUTIVO',
        alcance: 'HORIZONTAL',
        estado: map[p.estado] ?? 'NUEVO',
        solicitante: 'Owner',
        businessId: p.businessId,
        pedidoWapsellId: p.id,
        resolucion: p.respuesta,
      })),
      skipDuplicates: true,
    });
    return created.count;
  }

  async list(filters: TicketFilters) {
    await this.syncClientTickets();
    const where: Prisma.DevTicketWhereInput = {};
    if (filters.origen) where.origen = filters.origen;
    if (filters.estado) where.estado = filters.estado;
    if (filters.naturaleza) where.naturaleza = filters.naturaleza;
    if (filters.q?.trim()) {
      const q = filters.q.trim();
      const numero = /^\d+$/.test(q) ? Number(q) : undefined;
      where.OR = [
        { titulo: { contains: q, mode: 'insensitive' } },
        ...(numero ? [{ numero }] : []),
      ];
    }
    const rows = await this.prisma.devTicket.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      take: 300,
      include: { Empresa: { select: { nombre: true, slug: true } } },
    });
    return rows.map(({ Empresa, ...t }) => ({ ...t, negocio: Empresa }));
  }

  /** Counts for the module's summary, from the stored tickets (never estimated). */
  async summary() {
    await this.syncClientTickets();
    const [byEstado, byOrigen, byNaturaleza, vencidos] = await Promise.all([
      this.prisma.devTicket.groupBy({ by: ['estado'], _count: { _all: true } }),
      this.prisma.devTicket.groupBy({ by: ['origen'], _count: { _all: true } }),
      this.prisma.devTicket.groupBy({ by: ['naturaleza'], _count: { _all: true } }),
      this.prisma.devTicket.count({
        where: { fechaObjetivo: { lt: new Date() }, estado: { notIn: ['RESUELTO', ...FINAL] } },
      }),
    ]);
    const count = (
      rows: Array<{ _count: { _all: number } } & Record<string, unknown>>,
      key: string,
    ) => Object.fromEntries(rows.map((r) => [String(r[key]), r._count._all]));
    return {
      porEstado: count(byEstado, 'estado'),
      porOrigen: count(byOrigen, 'origen'),
      porNaturaleza: count(byNaturaleza, 'naturaleza'),
      vencidos,
    };
  }

  async create(dto: CreateDevTicketDto, actor: DevActor) {
    return this.prisma.$transaction(async (tx) => {
      const ticket = await tx.devTicket.create({
        data: {
          titulo: dto.titulo.trim(),
          descripcion: dto.descripcion?.trim() ?? '',
          origen: 'INTERNO',
          naturaleza: dto.naturaleza,
          alcance: dto.alcance,
          prioridad: dto.prioridad ?? 'P3-MEDIA',
          severidad: dto.severidad ?? 'S3-MENOR',
          responsable: dto.responsable?.trim() || null,
          solicitante: actor.nombre,
          creadoPorId: actor.id,
        },
      });
      await this.event(tx, actor, 'Ticket', ticket.id, 'CREADO', {
        despues: { titulo: ticket.titulo, origen: ticket.origen, estado: ticket.estado },
      });
      return ticket;
    });
  }

  async get(id: string) {
    const ticket = await this.prisma.devTicket.findUnique({
      where: { id },
      include: {
        Empresa: { select: { nombre: true, slug: true } },
        DevProyecto: { select: { id: true, numero: true, nombre: true } },
        PedidoWapsell: { select: { id: true, tipo: true, estado: true, respuesta: true } },
        DevTicketComentario: { orderBy: { createdAt: 'asc' } },
        DevTicketActividad: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!ticket) throw new NotFoundException('Ticket no encontrado');
    const historial = await this.prisma.devEvento.findMany({
      where: { entidad: 'Ticket', entidadId: id },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const {
      Empresa,
      DevProyecto,
      PedidoWapsell,
      DevTicketComentario,
      DevTicketActividad,
      ...rest
    } = ticket;
    return {
      ...rest,
      negocio: Empresa,
      proyecto: DevProyecto,
      pedido: PedidoWapsell,
      comentarios: DevTicketComentario,
      actividades: DevTicketActividad,
      historial,
      siguientes: TICKET_ESTADOS.filter((e) => canMoveTicket(ticket.estado, e)),
    };
  }

  async update(id: string, dto: UpdateDevTicketDto, actor: DevActor) {
    const current = await this.prisma.devTicket.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Ticket no encontrado');
    if (FINAL.includes(current.estado)) throw new ConflictException('El ticket está cerrado');
    if (
      dto.proyectoId &&
      !(await this.prisma.devProyecto.count({ where: { id: dto.proyectoId } }))
    ) {
      throw new BadRequestException('Ese proyecto no existe');
    }
    const data: Prisma.DevTicketUpdateInput = {};
    const antes: Record<string, unknown> = {};
    const despues: Record<string, unknown> = {};
    for (const key of EDITABLE) {
      const raw = dto[key];
      if (raw === undefined) continue;
      const value = editedValue(key, raw);
      const before = current[key];
      const same =
        before instanceof Date && value instanceof Date
          ? before.getTime() === value.getTime()
          : before === value;
      if (same) continue;
      (data as Record<string, unknown>)[key] = value;
      antes[key] = before;
      despues[key] = value;
    }
    if (Object.keys(despues).length === 0) return this.get(id);
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.devTicket.updateMany({
        where: { id, updatedAt: current.updatedAt },
        data: data as Prisma.DevTicketUncheckedUpdateManyInput,
      });
      if (changed.count !== 1)
        throw new ConflictException('El ticket cambió mientras lo editabas; recargá');
      await this.event(tx, actor, 'Ticket', id, 'EDITADO', { antes, despues });
    });
    return this.get(id);
  }

  /** The only way a ticket changes state (spec §5.3); a CLIENTE ticket moves its Owner's request. */
  async move(id: string, dto: MoveDevTicketDto, actor: DevActor) {
    const current = await this.prisma.devTicket.findUnique({
      where: { id },
      include: { PedidoWapsell: true },
    });
    if (!current) throw new NotFoundException('Ticket no encontrado');
    if (!canMoveTicket(current.estado, dto.estado)) {
      throw new ConflictException(
        FINAL.includes(current.estado)
          ? 'El ticket está cerrado'
          : 'Ese cambio de estado no es posible',
      );
    }
    const motivo = dto.motivo?.trim() || null;
    const resolucion = dto.resolucion?.trim() || current.resolucion;
    const respuesta = dto.respuestaCliente?.trim() || null;
    if ((dto.estado === 'BLOQUEADO' || dto.estado === 'RECHAZADO') && !motivo) {
      throw new BadRequestException('Escribí el motivo');
    }
    if (dto.estado === 'RESUELTO' && !resolucion) {
      throw new BadRequestException('Escribí qué se resolvió');
    }
    if (dto.estado === 'CERRADO' && !current.criteriosAceptacion.trim()) {
      throw new BadRequestException('Para cerrar, el ticket necesita sus criterios de aceptación');
    }

    const pedido = current.PedidoWapsell;
    const pedidoTarget = pedido ? pedidoEstadoFor(dto.estado) : null;
    const pedidoMoves = Boolean(pedido && pedidoTarget && pedidoTarget !== pedido.estado);
    if (pedido && pedidoTarget && pedidoMoves && !canMovePedido(pedido.estado, pedidoTarget)) {
      throw new ConflictException('El pedido del negocio ya está cerrado');
    }
    const pedidoCloses =
      pedidoMoves && (pedidoTarget === 'RESUELTO' || pedidoTarget === 'RECHAZADO');
    if (pedidoCloses && !respuesta) {
      throw new BadRequestException('Escribí la respuesta para el negocio');
    }

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.devTicket.updateMany({
        where: { id, estado: current.estado },
        data: {
          estado: dto.estado,
          resolucion,
          bloqueo: dto.estado === 'BLOQUEADO' ? motivo : null,
          resueltoAt: dto.estado === 'RESUELTO' ? now : current.resueltoAt,
          cerradoAt: FINAL.includes(dto.estado) ? now : null,
        },
      });
      if (changed.count !== 1)
        throw new ConflictException('El ticket cambió mientras lo movías; recargá');
      await this.event(tx, actor, 'Ticket', id, 'CAMBIO_ESTADO', {
        antes: { estado: current.estado },
        despues: { estado: dto.estado, ...(pedidoMoves ? { pedido: pedidoTarget } : {}) },
        motivo,
      });
      if (respuesta) {
        await tx.devTicketComentario.create({
          data: {
            ticketId: id,
            autorId: actor.id,
            autorNombre: actor.nombre,
            texto: respuesta,
            visibilidad: 'CLIENTE',
          },
        });
      }
      if (pedido && pedidoTarget && pedidoMoves) {
        const moved = await tx.pedidoWapsell.updateMany({
          where: { id: pedido.id, estado: pedido.estado },
          data: {
            estado: pedidoTarget,
            respuesta: respuesta ?? pedido.respuesta,
            atendidoPor: actor.nombre,
            cerradoAt: pedidoCloses ? now : null,
          },
        });
        if (moved.count !== 1) throw new ConflictException('El pedido del negocio cambió; recargá');
        // Same trace in the Business's audit log as answering from the old «Pedidos» page.
        await tx.auditLog.create({
          data: {
            businessId: pedido.businessId,
            usuarioId: actor.id,
            accion: 'PLATFORM_PEDIDO_ATENDIDO',
            entidadAfectada: 'PedidoWapsell',
            entidadId: pedido.id,
            valoresAnteriores: { estado: pedido.estado },
            valoresPosteriores: { estado: pedidoTarget, respuesta },
          },
        });
      }
    });
    return this.get(id);
  }

  private async open(id: string) {
    const ticket = await this.prisma.devTicket.findUnique({
      where: { id },
      select: { estado: true },
    });
    if (!ticket) throw new NotFoundException('Ticket no encontrado');
    return ticket;
  }

  async comment(id: string, dto: CreateDevComentarioDto, actor: DevActor) {
    await this.open(id);
    return this.prisma.$transaction(async (tx) => {
      const comentario = await tx.devTicketComentario.create({
        data: {
          ticketId: id,
          autorId: actor.id,
          autorNombre: actor.nombre,
          texto: dto.texto.trim(),
          visibilidad: dto.visibilidad ?? 'INTERNA',
        },
      });
      await this.event(tx, actor, 'Ticket', id, 'COMENTARIO', {
        despues: { visibilidad: comentario.visibilidad },
      });
      return comentario;
    });
  }

  async addActivity(id: string, dto: CreateDevActividadDto, actor: DevActor) {
    const ticket = await this.open(id);
    if (FINAL.includes(ticket.estado)) throw new ConflictException('El ticket está cerrado');
    return this.prisma.$transaction(async (tx) => {
      const actividad = await tx.devTicketActividad.create({
        data: {
          ticketId: id,
          titulo: dto.titulo.trim(),
          responsable: dto.responsable?.trim() || null,
          vence: dto.vence ? new Date(dto.vence) : null,
        },
      });
      await this.event(tx, actor, 'Ticket', id, 'ACTIVIDAD_CREADA', {
        despues: { actividad: actividad.titulo },
      });
      return actividad;
    });
  }

  async moveActivity(activityId: string, dto: UpdateDevActividadDto, actor: DevActor) {
    const current = await this.prisma.devTicketActividad.findUnique({ where: { id: activityId } });
    if (!current) throw new NotFoundException('Actividad no encontrada');
    if (current.estado === dto.estado) return current;
    return this.prisma.$transaction(async (tx) => {
      const actividad = await tx.devTicketActividad.update({
        where: { id: activityId },
        data: { estado: dto.estado },
      });
      await this.event(tx, actor, 'Ticket', current.ticketId, 'ACTIVIDAD_ESTADO', {
        antes: { actividad: current.titulo, estado: current.estado },
        despues: { actividad: current.titulo, estado: dto.estado },
      });
      return actividad;
    });
  }
}
