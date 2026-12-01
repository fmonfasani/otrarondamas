import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { MercadoPagoAccountService } from '../payments/mercadopago/mercadopago-account.service';
import { PrismaService } from '../prisma/prisma.service';
import { ArcaPadronClient } from './arca-padron.client';
import { cuitMatchesIdentification, formatCuit, isValidCuit, normalizeCuit } from './cuit';
import { cuitDaysLeft, cuitDeadline, isCuitLimited, shouldWarnCuit } from './cuit-deadline';

export type CuitState = 'PENDIENTE' | 'FALTA_MP' | 'VALIDADO' | 'RECHAZADO';

const SWEEP_MS = 5 * 60 * 1000;
/** A pending check is retried at most this often. */
const RETRY_MS = 15 * 60 * 1000;

const CUIT_SELECT = {
  createdAt: true,
  cuit: true,
  cuitEstado: true,
  cuitRazonSocial: true,
  cuitMotivo: true,
  cuitAvisos: true,
  cuitVerificadoAt: true,
  cuitValidadoAt: true,
  cuitExento: true,
} as const;

/**
 * OR-B4-058 — the Business's CUIT: the check digit first, then ARCA (exists and is active; its
 * warnings are shown but do not stop it), then the Mercado Pago account connected (same CUIT,
 * or the DNI inside it). If ARCA or Mercado Pago do not answer, the CUIT stays PENDIENTE and a
 * sweep retries it; the 90 days keep running. Wapsell's platform rows (Empresa) are read and
 * written with the system client, as the Mercado Pago connection does.
 */
@Injectable()
export class BusinessCuitService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BusinessCuitService.name);
  private sweep?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly arca: ArcaPadronClient,
    private readonly mercadoPago: MercadoPagoAccountService,
  ) {}

  onModuleInit() {
    if (process.env.ARCA_SWEEP === 'off') return;
    this.sweep = setInterval(() => {
      void this.retryPending().catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({ event: 'cuit.sweep.failed', error: String(error).slice(0, 200) }),
        ),
      );
    }, SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /** What the panel shows. */
  async status(businessId: string) {
    const business = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: businessId },
      select: CUIT_SELECT,
    });
    return {
      disponible: this.arca.isConfigured(),
      cuit: business.cuit,
      cuitFormateado: business.cuit ? formatCuit(business.cuit) : null,
      estado: (business.cuitEstado as CuitState | null) ?? null,
      razonSocial: business.cuitRazonSocial,
      motivo: business.cuitMotivo,
      avisos: business.cuitAvisos,
      verificadoAt: business.cuitVerificadoAt,
      validadoAt: business.cuitValidadoAt,
      exento: business.cuitExento,
      vence: cuitDeadline(business),
      diasRestantes: cuitDaysLeft(business),
      avisar: shouldWarnCuit(business),
      limitado: isCuitLimited(business),
    };
  }

  /** The Owner gives (or changes) the CUIT; it is checked at once. */
  async setCuit(businessId: string, userId: string, input: string) {
    const cuit = normalizeCuit(input ?? '');
    if (!cuit || !isValidCuit(cuit)) {
      throw new BadRequestException('Ese CUIT no es válido: revisá los 11 números.');
    }
    const other = await this.prisma.empresa.findFirst({
      where: { cuit, id: { not: businessId } },
      select: { id: true },
    });
    if (other) throw new ConflictException('Ese CUIT ya está en otro negocio de Wapsell.');
    try {
      await this.prisma.$transaction(async (tx) => {
        const before = await tx.empresa.findUniqueOrThrow({
          where: { id: businessId },
          select: { cuit: true },
        });
        await tx.empresa.update({
          where: { id: businessId },
          data: {
            cuit,
            cuitEstado: 'PENDIENTE',
            cuitRazonSocial: null,
            cuitMotivo: null,
            cuitAvisos: [],
            cuitVerificadoAt: null,
            cuitValidadoAt: null,
          },
        });
        await recordAudit(tx, businessId, userId, {
          accion: 'CUIT_CARGADO',
          entidad: 'Empresa',
          entidadId: businessId,
          antes: { cuit: before.cuit },
          despues: { cuit },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ese CUIT ya está en otro negocio de Wapsell.');
      }
      throw error;
    }
    await this.verify(businessId);
    return this.status(businessId);
  }

  /** Asks ARCA and Mercado Pago again (the Owner's «Verificar de nuevo», or the sweep). */
  async verify(businessId: string) {
    const business = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: businessId },
      select: { cuit: true, cuitEstado: true },
    });
    if (!business.cuit) return this.status(businessId);
    const outcome = await this.check(businessId, business.cuit);
    await this.prisma.$transaction(async (tx) => {
      await tx.empresa.update({
        where: { id: businessId },
        data: {
          cuitEstado: outcome.estado,
          cuitRazonSocial: outcome.razonSocial,
          cuitMotivo: outcome.motivo,
          cuitAvisos: outcome.avisos,
          cuitVerificadoAt: new Date(),
          ...(outcome.estado === 'VALIDADO'
            ? business.cuitEstado === 'VALIDADO'
              ? {}
              : { cuitValidadoAt: new Date() }
            : { cuitValidadoAt: null }),
        },
      });
      if (outcome.estado !== business.cuitEstado && outcome.estado !== 'PENDIENTE') {
        await recordAudit(tx, businessId, null, {
          accion: 'CUIT_VERIFICADO',
          entidad: 'Empresa',
          entidadId: businessId,
          antes: { estado: business.cuitEstado },
          despues: { estado: outcome.estado, motivo: outcome.motivo },
        });
      }
    });
    this.logger.log(JSON.stringify({ event: 'cuit.verified', businessId, estado: outcome.estado }));
    return this.status(businessId);
  }

  private async check(
    businessId: string,
    cuit: string,
  ): Promise<{
    estado: CuitState;
    razonSocial: string | null;
    motivo: string | null;
    avisos: string[];
  }> {
    const found = await this.arca.lookup(cuit);
    if (found.kind === 'unavailable') {
      return { estado: 'PENDIENTE', razonSocial: null, motivo: found.reason, avisos: [] };
    }
    if (found.kind === 'missing') {
      return {
        estado: 'RECHAZADO',
        razonSocial: null,
        motivo: 'ARCA no tiene registrado ese CUIT.',
        avisos: [],
      };
    }
    if (found.kind === 'blocked') {
      return {
        estado: 'RECHAZADO',
        razonSocial: null,
        motivo: `ARCA no da la constancia de ese CUIT: ${found.reasons.join(' ')}`,
        avisos: [],
      };
    }
    if (!found.active) {
      return {
        estado: 'RECHAZADO',
        razonSocial: found.name,
        motivo: `En ARCA el CUIT figura como ${found.state || 'no activo'}.`,
        avisos: found.warnings,
      };
    }
    const base = { razonSocial: found.name, avisos: found.warnings };
    const identification = await this.mercadoPago.accountIdentification(businessId);
    if (identification === null) {
      return {
        ...base,
        estado: 'FALTA_MP',
        motivo: 'Conectá tu cuenta de Mercado Pago para terminar la validación.',
      };
    }
    if (identification === 'unavailable') {
      return { ...base, estado: 'PENDIENTE', motivo: 'Mercado Pago no respondió' };
    }
    if (!cuitMatchesIdentification(cuit, identification)) {
      return {
        ...base,
        estado: 'RECHAZADO',
        motivo:
          'El CUIT no coincide con el titular de la cuenta de Mercado Pago conectada. Tienen que ser de la misma persona o empresa.',
      };
    }
    return { ...base, estado: 'VALIDADO', motivo: null };
  }

  /**
   * The sweep: CUITs ARCA or Mercado Pago could not answer, and those waiting for a Mercado
   * Pago account that is now connected.
   */
  async retryPending(now = new Date()) {
    const before = new Date(now.getTime() - RETRY_MS);
    const candidates = await this.prisma.empresa.findMany({
      where: {
        cuit: { not: null },
        OR: [
          { cuitEstado: 'PENDIENTE', cuitVerificadoAt: null },
          { cuitEstado: 'PENDIENTE', cuitVerificadoAt: { lt: before } },
          { cuitEstado: 'FALTA_MP' },
        ],
      },
      select: { id: true, cuitEstado: true, configuracion: true },
      orderBy: { cuitVerificadoAt: { sort: 'asc', nulls: 'first' } },
      take: 50,
    });
    const due = candidates
      .filter((business) => {
        if (business.cuitEstado !== 'FALTA_MP') return true;
        const config = (business.configuracion ?? {}) as { mercadoPago?: { userId?: string } };
        return Boolean(config.mercadoPago?.userId);
      })
      .slice(0, 20);
    for (const business of due) {
      // NOSONAR: one after another, ARCA answers each in turn
      await this.verify(business.id).catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({
            event: 'cuit.retry.failed',
            businessId: business.id,
            error: String(error).slice(0, 200),
          }),
        ),
      );
    }
    return due.length;
  }
}
