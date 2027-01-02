import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, type EstadoSuscripcion, type PlanWapsell } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import {
  chooseBranches,
  fitBranchesToPlan,
  planBranches,
  stayingBranches,
} from '../branches/branch-plan';
import { isPlan, planInfo, PLANES } from '../negocio/planes';
import { businessWebUrl } from '../common/web-sites';
import { validMercadoPagoSignature } from '../payments/mercadopago/mercadopago-checkout.service';
import {
  GRACE_DAYS,
  CARD_DAYS_AFTER_GRATIFICATION,
  GRATIFICATION_MONTHS,
  addMonths,
  monthlyAmount,
  monthlyPrice,
  owesPlan,
  planChangeAt,
  paidUntilAfter,
  pauseAt,
  planNotice,
  subscriptionsOn,
  pausesNow,
  stateForPreapproval,
  TRIAL_DAYS,
  trialEnd,
  unpaidSince,
  validPayerEmail,
} from './suscripcion-rules';

const DEFAULT_WEB_APP_URL = 'https://app.wapsell.com';

/** Mercado Pago's preapproval, as much of it as Wapsell reads. */
type Preapproval = {
  id: string;
  status: string;
  external_reference?: string | null;
  init_point?: string;
};

/** One debit of a preapproval («authorized payment»). */
type AuthorizedPayment = {
  id: number | string;
  preapproval_id: string;
  transaction_amount?: number;
  payment?: { id?: number | string; status?: string } | null;
};

const VIGENTE: EstadoSuscripcion[] = ['PENDIENTE', 'ACTIVA', 'EN_MORA'];

/** OR-B4-075: the subscription that pays, and the last cancelled one that ever paid. */
export const PAYING_WHERE = { estado: { in: ['ACTIVA', 'EN_MORA'] as EstadoSuscripcion[] } };
export const ENDED_WHERE = {
  estado: 'CANCELADA' as const,
  OR: [{ pagadoHasta: { not: null } }, { enMoraDesde: { not: null } }],
};
export const ENDED_ORDER = { canceladaAt: 'desc' as const };

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;

/** OR-B4-076: the current gratificación of a Business (one not ended). */
export const CURRENT_GRANT = { finalizadaAt: null };
const DAY_MS = 24 * 60 * 60 * 1000;

/** The audit cites the person's Usuario (ADR-DAT-020), linked from their User. */
type UserReader = {
  user: {
    findUnique(args: {
      where: { id: string };
      select: { usuarioId: true };
    }): Promise<{ usuarioId: string | null } | null>;
  };
};

async function auditPerson(tx: UserReader, userId: string | null) {
  if (!userId) return null;
  const person = await tx.user.findUnique({ where: { id: userId }, select: { usuarioId: true } });
  return person?.usuarioId ?? null;
}

/** The external reference Wapsell gives a preapproval: whose and which subscription. */
export const referenceOf = (businessId: string, subscriptionId: string) =>
  `wapsell-plan:${businessId}:${subscriptionId}`;

export function parseReference(
  value: string | null | undefined,
): { businessId: string; subscriptionId: string } | null {
  const match = /^wapsell-plan:([^:]+):([^:]+)$/.exec(value ?? '');
  return match ? { businessId: match[1], subscriptionId: match[2] } : null;
}

/**
 * OR-B4-074 (Owner 2026-12-30) — the Business pays its Wapsell plan with a monthly Mercado Pago
 * debit, into Wapsell's own account (not the Business's: that one is OR-B4-033's).
 *
 * Configuration (env, the server's): MERCADOPAGO_WAPSELL_ACCESS_TOKEN (Wapsell's account) and
 * MERCADOPAGO_WAPSELL_WEBHOOK_SECRET (the signature of its subscription webhooks). Without the token
 * the panel says subscriptions are not available yet. MERCADOPAGO_API_URL exists for tests.
 *
 * Everything inside one Business goes through forCompany(); a notice names its Business only in
 * the preapproval Mercado Pago returns to Wapsell's token, never in the request.
 */
@Injectable()
export class SuscripcionService {
  private readonly logger = new Logger(SuscripcionService.name);

  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private apiUrl() {
    return (process.env.MERCADOPAGO_API_URL || 'https://api.mercadopago.com').replace(/\/+$/, '');
  }

  private token() {
    return process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN ?? '';
  }

  /** Whether Wapsell can take subscriptions (its Mercado Pago account is configured). */
  available() {
    return subscriptionsOn();
  }

  private async mp<T>(path: string, init?: { method: string; body: unknown; key?: string }) {
    let response: Response;
    try {
      response = await fetch(`${this.apiUrl()}${path}`, {
        method: init?.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${this.token()}`,
          Accept: 'application/json',
          ...(init ? { 'Content-Type': 'application/json' } : {}),
          ...(init?.key ? { 'X-Idempotency-Key': init.key } : {}),
        },
        body: init ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new ServiceUnavailableException('No pudimos hablar con Mercado Pago. Probá de nuevo.');
    }
    if (!response.ok) {
      this.logger.warn(
        JSON.stringify({
          event: 'suscripcion.mp.failed',
          path: path.split('/')[1],
          status: response.status,
        }),
      );
      throw new ServiceUnavailableException('Mercado Pago no respondió bien. Probá de nuevo.');
    }
    return (await response.json()) as T;
  }

  /** The panel's «Plan y pago»: the plans, the current one and how its payment goes. */
  async status(businessId: string, now = new Date()) {
    const db = this.prismaFactory.forCompany(businessId);
    const [business, sub, state, branches] = await Promise.all([
      db.empresa.findUnique({
        where: { id: businessId },
        select: { plan: true, planDesde: true, pausadaPorPagoAt: true },
      }),
      db.suscripcionWapsell.findFirst({
        where: { businessId, estado: { in: VIGENTE } },
        orderBy: { createdAt: 'desc' },
      }),
      this.readPlan(db, businessId, now),
      planBranches(db, businessId),
    ]);
    const open = branches.filter((branch) => branch.estado !== 'INACTIVA');
    const since = sub ? unpaidSince(sub, now) : null;
    // Free days: no debit approved yet and paid ahead (the 14 days of OR-B4-075).
    const enPrueba =
      sub?.estado === 'ACTIVA' &&
      sub.pagadoHasta !== null &&
      sub.pagadoHasta.getTime() > now.getTime() &&
      (await db.pagoSuscripcion.count({ where: { suscripcionId: sub.id, aprobado: true } })) === 0;
    return {
      disponible: this.available(),
      plan: business?.plan ?? 'NEGOCIO',
      planDesde: business?.planDesde ?? null,
      pausada: business?.pausadaPorPagoAt != null,
      diasDeGracia: GRACE_DAYS,
      // OR-B4-075: whether this Business pays its plan, and what it means for the store now.
      cobra: state.cobra,
      aviso: state.notice,
      diasDePrueba: TRIAL_DAYS,
      conPrueba: state.firstCard,
      // OR-B4-076: Wapsell's share, what each plan costs with it, and a plan chosen for later.
      gratificacion: state.grant && {
        porcentaje: state.grant.porcentaje,
        hasta: state.grant.hasta,
      },
      montoAPagar: monthlyAmount(state.plan, state.porcentaje),
      planSiguiente: state.business?.planSiguiente
        ? {
            plan: state.business.planSiguiente,
            desde: state.business.planSiguienteDesde,
            // SSD-SUC-001 §36.4: the ones that go on with it, when not all of them fit.
            siguen: this.namesThatStay(open, state.business.planSiguiente),
          }
        : null,
      sucursales: open.map((branch) => ({
        id: branch.id,
        nombre: branch.nombre,
        principal: branch.principal,
        elegida: branch.sigueAlBajar,
      })),
      planes: PLANES.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        precioMensual: p.precioMensual,
        precioConGratificacion: monthlyAmount(p.id, state.porcentaje),
        locales: p.limites.locales,
      })),
      suscripcion: sub && {
        id: sub.id,
        plan: sub.plan,
        estado: sub.estado,
        montoMensual: sub.montoMensual.toString(),
        emailPagador: sub.emailPagador,
        pagadoHasta: sub.pagadoHasta,
        enPrueba,
        sinPagarDesde: since,
        pausaEl: since ? pauseAt(since) : null,
      },
    };
  }

  /** The names of the branches that go on with `plan`, or null when all of them fit. */
  private namesThatStay(open: Awaited<ReturnType<typeof planBranches>>, plan: PlanWapsell) {
    const max = planInfo(plan).limites.locales;
    if (max === null || open.length <= max) return null;
    return stayingBranches(open, max).map((branch) => branch.nombre);
  }

  /** OR-B4-074/075: the plan's state for a Business, with its own client or inside a transaction. */
  private async readPlan(
    db: Pick<ScopedDb, 'empresa' | 'suscripcionWapsell' | 'gratificacionPlan'>,
    businessId: string,
    now: Date,
  ) {
    const [business, paying, ended, grant, grants] = await Promise.all([
      db.empresa.findUnique({
        where: { id: businessId },
        select: {
          plan: true,
          planSiguiente: true,
          planSiguienteDesde: true,
          cobroPlanDesde: true,
          pausadaPorPagoAt: true,
        },
      }),
      db.suscripcionWapsell.findFirst({ where: { businessId, ...PAYING_WHERE } }),
      db.suscripcionWapsell.findFirst({
        where: { businessId, ...ENDED_WHERE },
        orderBy: ENDED_ORDER,
      }),
      db.gratificacionPlan.findFirst({ where: { businessId, ...CURRENT_GRANT } }),
      db.gratificacionPlan.count({ where: { businessId } }),
    ]);
    const plan = business?.plan ?? 'NEGOCIO';
    // OR-B4-076: Wapsell's share, over whatever plan the Business has (an expired one still counts).
    const porcentaje = grant?.porcentaje ?? 0;
    const owes = owesPlan(plan, porcentaje);
    const cobra = business?.cobroPlanDesde != null;
    const notice = planNotice(
      {
        cobroPlanDesde: business?.cobroPlanDesde ?? null,
        pausadaPorPagoAt: business?.pausadaPorPagoAt ?? null,
        owes,
        paying,
        ended,
      },
      now,
    );
    // The first card of a new Business gets the free days (OR-B4-075): not after a gratificación.
    const firstCard = cobra && owes && !paying && !ended && grants === 0;
    // What a new card does not charge yet: the free days, or what an ended one already paid.
    const paidAhead = firstCard
      ? trialEnd(now)
      : ended?.pagadoHasta && ended.pagadoHasta.getTime() > now.getTime()
        ? ended.pagadoHasta
        : null;
    return {
      cobra,
      notice,
      paying,
      ended,
      firstCard,
      paidAhead,
      business,
      plan,
      porcentaje,
      owes,
      grant,
    };
  }

  /**
   * The Owner subscribes to a plan: a pending preapproval in Wapsell's account, and the URL where
   * the Owner enters the card. A pending one left from before is replaced; a paying one is not.
   */
  async subscribe(businessId: string, userId: string | null, planValue: unknown, email: unknown) {
    if (!this.available()) {
      throw new ServiceUnavailableException('Los pagos del plan todavía no están disponibles.');
    }
    if (!isPlan(planValue)) throw new BadRequestException('Elegí un plan');
    const plan: PlanWapsell = planValue;
    if (monthlyPrice(plan) === null) {
      throw new BadRequestException(
        'Ese plan se arregla con Wapsell: escribinos para contratarlo.',
      );
    }
    if (!validPayerEmail(email)) {
      throw new BadRequestException('Escribí el email de tu cuenta de Mercado Pago');
    }
    const payer = email.trim().toLowerCase();
    const db = this.prismaFactory.forCompany(businessId);
    const now = new Date();
    // OR-B4-076: the plan's price less Wapsell's share.
    const grant = await db.gratificacionPlan.findFirst({ where: { businessId, ...CURRENT_GRANT } });
    const price = monthlyAmount(plan, grant?.porcentaje ?? 0) ?? 0;
    if (price <= 0) {
      throw new ConflictException(
        'Wapsell te bonifica el plan completo: no hace falta cargar tarjeta.',
      );
    }

    const created = await db.$transaction(async (tx) => {
      const current = await tx.suscripcionWapsell.findFirst({
        where: { businessId, estado: { in: VIGENTE } },
      });
      if (current && current.estado !== 'PENDIENTE') {
        throw new ConflictException(
          'Ya tenés un plan con débito automático. Para cambiarlo, primero dalo de baja.',
        );
      }
      if (current) {
        await tx.suscripcionWapsell.update({
          where: { id: current.id },
          data: { estado: 'CANCELADA', canceladaAt: new Date() },
        });
      }
      const sub = await tx.suscripcionWapsell.create({
        data: { businessId, plan, montoMensual: price, emailPagador: payer },
      });
      await recordAudit(tx, businessId, await auditPerson(tx, userId), {
        accion: 'SUSCRIPCION_INICIADA',
        entidad: 'SuscripcionWapsell',
        entidadId: sub.id,
        despues: { plan, montoMensual: price },
      });
      const { paidAhead } = await this.readPlan(tx, businessId, now);
      return { sub, replaced: current?.mpPreapprovalId ?? null, paidAhead };
    });
    // The replaced pending one is cancelled in Mercado Pago too, so it can never charge.
    if (created.replaced) await this.cancelInMercadoPago(created.replaced).catch(() => undefined);

    const info = PLANES.find((p) => p.id === plan);
    let preapproval: Preapproval;
    try {
      preapproval = await this.mp<Preapproval>('/preapproval', {
        method: 'POST',
        key: `wapsell-plan-${created.sub.id}`,
        body: {
          reason: `Wapsell · Plan ${info?.nombre ?? plan}`,
          external_reference: referenceOf(businessId, created.sub.id),
          payer_email: payer,
          back_url: new URL(
            '/panel/plan',
            businessWebUrl(process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL),
          ).toString(),
          auto_recurring: {
            frequency: 1,
            frequency_type: 'months',
            transaction_amount: price,
            currency_id: 'ARS',
            // OR-B4-075: the first debit comes after the free days (or what is already paid).
            ...(created.paidAhead ? { start_date: created.paidAhead.toISOString() } : {}),
          },
          status: 'pending',
        },
      });
    } catch (error) {
      await db.suscripcionWapsell.update({
        where: { id: created.sub.id },
        data: { estado: 'CANCELADA', canceladaAt: new Date() },
      });
      throw error;
    }
    if (!preapproval.init_point) {
      throw new ServiceUnavailableException('Mercado Pago no devolvió dónde cargar la tarjeta.');
    }
    await db.suscripcionWapsell.update({
      where: { id: created.sub.id },
      data: { mpPreapprovalId: String(preapproval.id) },
    });
    return { url: preapproval.init_point };
  }

  private async cancelInMercadoPago(preapprovalId: string) {
    await this.mp(`/preapproval/${encodeURIComponent(preapprovalId)}`, {
      method: 'PUT',
      body: { status: 'cancelled' },
    });
  }

  /**
   * The Owner ends the monthly debit. Mercado Pago is told first: if it cannot be reached, nothing
   * changes here and the Owner tries again. The plan stays as it is.
   */
  async cancel(businessId: string, userId: string | null) {
    const db = this.prismaFactory.forCompany(businessId);
    const sub = await db.suscripcionWapsell.findFirst({
      where: { businessId, estado: { in: VIGENTE } },
    });
    if (!sub) throw new ConflictException('No tenés un plan con débito automático');
    if (sub.mpPreapprovalId) await this.cancelInMercadoPago(sub.mpPreapprovalId);
    await this.markCancelled(businessId, sub.id, userId);
  }

  private async markCancelled(businessId: string, subscriptionId: string, userId: string | null) {
    await this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      const sub = await tx.suscripcionWapsell.findFirst({
        where: { id: subscriptionId, businessId },
      });
      if (!sub || sub.estado === 'CANCELADA') return;
      await tx.suscripcionWapsell.update({
        where: { id: sub.id },
        data: { estado: 'CANCELADA', canceladaAt: new Date() },
      });
      await recordAudit(tx, businessId, await auditPerson(tx, userId), {
        accion: 'SUSCRIPCION_CANCELADA',
        entidad: 'SuscripcionWapsell',
        entidadId: sub.id,
        antes: { estado: sub.estado },
        despues: { estado: 'CANCELADA' },
      });
    });
  }

  /**
   * Mercado Pago's subscription notices, signed with Wapsell's webhook secret. What happened is
   * then read from Mercado Pago with Wapsell's token: the body only says what to look up.
   */
  async handleNotification(input: {
    signature?: string;
    requestId?: string;
    query: Record<string, string | undefined>;
    body: { type?: string; data?: { id?: string | number } };
  }): Promise<{ handled: boolean }> {
    const secret = process.env.MERCADOPAGO_WAPSELL_WEBHOOK_SECRET ?? '';
    const dataId =
      input.query['data.id'] ??
      (input.body.data?.id !== undefined ? String(input.body.data.id) : undefined);
    if (!validMercadoPagoSignature(input.signature, input.requestId, dataId, secret)) {
      throw new UnauthorizedException('Firma de Mercado Pago inválida');
    }
    if (!dataId || !this.available()) return { handled: false };
    const type = input.body.type ?? input.query.type ?? input.query.topic;
    if (type === 'subscription_preapproval') return this.syncPreapproval(dataId);
    if (type === 'subscription_authorized_payment') return this.syncAuthorizedPayment(dataId);
    return { handled: false };
  }

  /** The subscription a preapproval belongs to, from the reference Wapsell gave it. */
  private async subscriptionOf(preapproval: Preapproval) {
    const ref = parseReference(preapproval.external_reference);
    if (!ref) return null;
    const sub = await this.prismaFactory.forCompany(ref.businessId).suscripcionWapsell.findFirst({
      where: { id: ref.subscriptionId, businessId: ref.businessId },
    });
    // A preapproval that is not the one this subscription keeps is never trusted.
    if (!sub || (sub.mpPreapprovalId && sub.mpPreapprovalId !== String(preapproval.id))) {
      this.logger.warn(
        JSON.stringify({
          event: 'suscripcion.webhook.unknown',
          preapprovalId: String(preapproval.id),
        }),
      );
      return null;
    }
    return sub;
  }

  /** The card was authorized (the plan starts) or the preapproval ended. */
  async syncPreapproval(preapprovalId: string): Promise<{ handled: boolean }> {
    const preapproval = await this.mp<Preapproval>(
      `/preapproval/${encodeURIComponent(preapprovalId)}`,
    );
    const sub = await this.subscriptionOf(preapproval);
    if (!sub) return { handled: false };
    const next = stateForPreapproval(preapproval.status, sub.estado);
    if (next === sub.estado || sub.estado === 'CANCELADA') return { handled: true };
    if (next === 'CANCELADA') {
      await this.markCancelled(sub.businessId, sub.id, null);
      return { handled: true };
    }
    await this.prismaFactory.forCompany(sub.businessId).$transaction(async (tx) => {
      const current = await tx.suscripcionWapsell.findFirst({
        where: { id: sub.id, businessId: sub.businessId },
      });
      if (!current || current.estado !== 'PENDIENTE') return;
      const { paidAhead } = await this.readPlan(tx, sub.businessId, new Date());
      await tx.suscripcionWapsell.update({
        where: { id: sub.id },
        data: {
          estado: 'ACTIVA',
          mpPreapprovalId: String(preapproval.id),
          ...(paidAhead ? { pagadoHasta: paidAhead } : {}),
        },
      });
      const business = await tx.empresa.findUnique({
        where: { id: sub.businessId },
        select: { plan: true },
      });
      // The plan the Owner pays for applies from now.
      await tx.empresa.update({
        where: { id: sub.businessId },
        // OR-B4-075: with days paid ahead (the free ones), the store opens with the card.
        data: {
          plan: sub.plan,
          planDesde: new Date(),
          planSiguiente: null,
          planSiguienteDesde: null,
          ...(paidAhead ? { pausadaPorPagoAt: null } : {}),
        },
      });
      // SSD-SUC-001 §36.4: over the new limit, branches are left in read only; with room, they return.
      await fitBranchesToPlan(tx, sub.businessId, sub.plan, null);
      await recordAudit(tx, sub.businessId, null, {
        accion: 'SUSCRIPCION_ACTIVA',
        entidad: 'SuscripcionWapsell',
        entidadId: sub.id,
        antes: { plan: business?.plan ?? null },
        despues: { plan: sub.plan, pagadoHasta: paidAhead?.toISOString() ?? null },
      });
    });
    return { handled: true };
  }

  /**
   * One monthly debit. Approved: paid one month more, mora ends and a paused store opens again.
   * Rejected: the subscription goes into mora (the store pauses GRACE_DAYS later). Recorded once per
   * Mercado Pago debit; a repeated notice changes nothing.
   */
  async syncAuthorizedPayment(id: string, now = new Date()): Promise<{ handled: boolean }> {
    const debit = await this.mp<AuthorizedPayment>(
      `/authorized_payments/${encodeURIComponent(id)}`,
    );
    const status = debit.payment?.status;
    if (status !== 'approved' && status !== 'rejected') return { handled: false };
    const preapproval = await this.mp<Preapproval>(
      `/preapproval/${encodeURIComponent(debit.preapproval_id)}`,
    );
    const sub = await this.subscriptionOf(preapproval);
    if (!sub) return { handled: false };
    const approved = status === 'approved';
    const amount = Number(debit.transaction_amount ?? sub.montoMensual);

    await this.prismaFactory.forCompany(sub.businessId).$transaction(
      async (tx) => {
        const seen = await tx.pagoSuscripcion.findUnique({
          where: {
            proveedor_referenciaProveedor: {
              proveedor: 'MERCADOPAGO',
              referenciaProveedor: String(debit.id),
            },
          },
        });
        // Each debit counts once; a rejection later approved (a retry) counts as approved.
        if (seen && (seen.aprobado || !approved)) return;
        if (seen) {
          await tx.pagoSuscripcion.update({ where: { id: seen.id }, data: { aprobado: true } });
        } else {
          await tx.pagoSuscripcion.create({
            data: {
              businessId: sub.businessId,
              suscripcionId: sub.id,
              proveedor: 'MERCADOPAGO',
              referenciaProveedor: String(debit.id),
              monto: Number.isFinite(amount) ? amount : 0,
              aprobado: approved,
            },
          });
        }
        const current = await tx.suscripcionWapsell.findFirst({
          where: { id: sub.id, businessId: sub.businessId },
        });
        if (!current || current.estado === 'CANCELADA') return;
        if (approved) {
          await tx.suscripcionWapsell.update({
            where: { id: sub.id },
            data: {
              estado: 'ACTIVA',
              enMoraDesde: null,
              pagadoHasta: paidUntilAfter(current.pagadoHasta, 1, now),
            },
          });
          const business = await tx.empresa.findUnique({
            where: { id: sub.businessId },
            select: { pausadaPorPagoAt: true },
          });
          if (business?.pausadaPorPagoAt || current.estado !== 'ACTIVA') {
            await tx.empresa.update({
              where: { id: sub.businessId },
              data: {
                pausadaPorPagoAt: null,
                // The first debit can arrive before the card's notice: the plan starts with it.
                ...(current.estado === 'PENDIENTE' ? { plan: sub.plan, planDesde: now } : {}),
              },
            });
            await recordAudit(tx, sub.businessId, null, {
              accion: 'SUSCRIPCION_ACTIVA',
              entidad: 'SuscripcionWapsell',
              entidadId: sub.id,
              antes: { estado: current.estado, pausada: business?.pausadaPorPagoAt != null },
              despues: { estado: 'ACTIVA', pausada: false },
            });
          }
          return;
        }
        if (current.estado === 'EN_MORA') return;
        await tx.suscripcionWapsell.update({
          where: { id: sub.id },
          data: { estado: 'EN_MORA', enMoraDesde: now },
        });
        await recordAudit(tx, sub.businessId, null, {
          accion: 'SUSCRIPCION_EN_MORA',
          entidad: 'SuscripcionWapsell',
          entidadId: sub.id,
          antes: { estado: current.estado },
          despues: { estado: 'EN_MORA', pausaEl: pauseAt(now).toISOString() },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return { handled: true };
  }

  /**
   * OR-B4-076 — the Owner chooses another plan, up or down. It applies from the day of the next
   * debit (or the 1st of next month when nothing is paid); Mercado Pago debits the new price from
   * that debit on. Choosing the current plan again drops a pending change.
   * `branches`: the ones that go on when not all of them fit in the plan (SSD-SUC-001 §36.4).
   */
  async changePlan(
    businessId: string,
    userId: string | null,
    planValue: unknown,
    now = new Date(),
    branches: readonly string[] = [],
  ) {
    if (!isPlan(planValue)) throw new BadRequestException('Elegí un plan');
    const plan: PlanWapsell = planValue;
    if (monthlyPrice(plan) === null) {
      throw new BadRequestException(
        'Ese plan se arregla con Wapsell: escribinos para contratarlo.',
      );
    }
    const db = this.prismaFactory.forCompany(businessId);
    const result = await db.$transaction(async (tx) => {
      const state = await this.readPlan(tx, businessId, now);
      const current = state.plan;
      const desde = plan === current ? null : planChangeAt(state.paying?.pagadoHasta ?? null, now);
      await tx.empresa.update({
        where: { id: businessId },
        data: { planSiguiente: plan === current ? null : plan, planSiguienteDesde: desde },
      });
      const staying = await chooseBranches(tx, businessId, plan, plan === current ? [] : branches);
      await recordAudit(tx, businessId, await auditPerson(tx, userId), {
        accion: 'SUSCRIPCION_CAMBIO_PLAN',
        entidad: 'Empresa',
        entidadId: businessId,
        antes: { plan: current, planSiguiente: state.business?.planSiguiente ?? null },
        despues: {
          planSiguiente: plan === current ? null : plan,
          desde: desde?.toISOString() ?? null,
          ...(staying.length > 0 ? { sucursales: staying } : {}),
        },
      });
      return { planSiguiente: plan === current ? null : plan, desde };
    });
    await this.syncAmount(businessId, userId);
    return result;
  }

  /** OR-B4-076 — the hourly sweep: a plan the Owner chose, once its day came. */
  async applyPlanChange(businessId: string, now = new Date()) {
    const applied = await this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: businessId },
        select: { plan: true, planSiguiente: true, planSiguienteDesde: true },
      });
      if (!business?.planSiguiente || !business.planSiguienteDesde) return false;
      if (business.planSiguienteDesde.getTime() > now.getTime()) return false;
      await tx.empresa.update({
        where: { id: businessId },
        data: {
          plan: business.planSiguiente,
          planDesde: now,
          planSiguiente: null,
          planSiguienteDesde: null,
        },
      });
      await tx.suscripcionWapsell.updateMany({
        where: { businessId, ...PAYING_WHERE },
        data: { plan: business.planSiguiente },
      });
      await fitBranchesToPlan(tx, businessId, business.planSiguiente, null);
      await recordAudit(tx, businessId, null, {
        accion: 'SUSCRIPCION_PLAN_APLICADO',
        entidad: 'Empresa',
        entidadId: businessId,
        antes: { plan: business.plan },
        despues: { plan: business.planSiguiente },
      });
      return true;
    });
    if (applied) await this.syncAmount(businessId, null);
    return applied;
  }

  /**
   * OR-B4-076 — keeps the monthly debit equal to the plan of the next debit less Wapsell's share.
   * Nothing to pay ends the debit; a new amount goes to Mercado Pago for the next debit.
   */
  async syncAmount(businessId: string, userId: string | null, now = new Date()) {
    if (!this.available()) return;
    const db = this.prismaFactory.forCompany(businessId);
    const state = await this.readPlan(db, businessId, now);
    const paying = state.paying;
    if (!paying) return;
    const next = state.business?.planSiguiente ?? state.plan;
    const amount = monthlyAmount(next, state.porcentaje) ?? 0;
    if (amount <= 0) {
      // Wapsell gives it all: the card is not debited any more.
      if (paying.mpPreapprovalId) await this.cancelInMercadoPago(paying.mpPreapprovalId);
      await this.markCancelled(businessId, paying.id, userId);
      return;
    }
    if (Number(paying.montoMensual) === amount && paying.plan === next) return;
    if (paying.mpPreapprovalId) {
      await this.mp(`/preapproval/${encodeURIComponent(paying.mpPreapprovalId)}`, {
        method: 'PUT',
        body: { auto_recurring: { transaction_amount: amount, currency_id: 'ARS' } },
      });
    }
    await db.suscripcionWapsell.update({
      where: { id: paying.id },
      data: { montoMensual: amount },
    });
  }

  /**
   * OR-B4-076 — Wapsell gives a Business a share of its plan (1 to 100), for `meses` (6 unless
   * said otherwise), counted from the end of the current one when it has not ended. 0 removes it.
   * When it now has to pay and has no card, it gets CARD_DAYS_AFTER_GRATIFICATION days for it;
   * when it pays nothing any more, a store paused only for its card opens.
   */
  async setGratification(
    businessId: string,
    actorUsuarioId: string | null,
    input: { porcentaje: number; meses?: number; motivo?: string | null },
    now = new Date(),
  ) {
    const porcentaje = Math.round(input.porcentaje);
    if (!(porcentaje >= 0 && porcentaje <= 100)) {
      throw new BadRequestException('La gratificación va de 0 a 100 %.');
    }
    const meses = Math.round(input.meses ?? GRATIFICATION_MONTHS);
    if (!(meses >= 1 && meses <= 24)) throw new BadRequestException('De 1 a 24 meses.');
    const db = this.prismaFactory.forCompany(businessId);
    const saved = await db.$transaction(async (tx) => {
      const before = await this.readPlan(tx, businessId, now);
      const current = before.grant;
      if (current) {
        await tx.gratificacionPlan.update({
          where: { id: current.id },
          data: { finalizadaAt: now },
        });
      }
      // Renewing the same share adds months after the current end; a new share starts today.
      const from =
        current && current.porcentaje === porcentaje && current.hasta.getTime() > now.getTime()
          ? current.hasta
          : now;
      const grant =
        porcentaje > 0
          ? await tx.gratificacionPlan.create({
              data: {
                businessId,
                porcentaje,
                desde: now,
                hasta: addMonths(from, meses),
                motivo: input.motivo?.trim() || null,
              },
            })
          : null;
      const owesNow = owesPlan(before.plan, porcentaje);
      if (owesNow && !before.owes && !before.paying) {
        // It did not pay and now it does: days to enter the card (OR-B4-076).
        await tx.empresa.update({
          where: { id: businessId },
          data: {
            cobroPlanDesde: new Date(now.getTime() + CARD_DAYS_AFTER_GRATIFICATION * DAY_MS),
          },
        });
      }
      if (!owesNow && before.notice?.pausada && before.notice.motivo !== 'MORA') {
        await tx.empresa.update({ where: { id: businessId }, data: { pausadaPorPagoAt: null } });
      }
      await recordAudit(tx, businessId, actorUsuarioId, {
        accion: 'PLATFORM_GRATIFICACION',
        entidad: 'GratificacionPlan',
        entidadId: grant?.id ?? current?.id ?? businessId,
        antes: {
          porcentaje: current?.porcentaje ?? 0,
          hasta: current?.hasta.toISOString() ?? null,
        },
        despues: { porcentaje, hasta: grant?.hasta.toISOString() ?? null },
      });
      return grant;
    });
    await this.syncAmount(businessId, null, now);
    return saved
      ? {
          porcentaje: saved.porcentaje,
          desde: saved.desde,
          hasta: saved.hasta,
          motivo: saved.motivo,
        }
      : null;
  }

  /**
   * OR-B4-076: Wapsell changed this Business's plan. A pending change chosen by its Owner is
   * dropped; if it now has to pay and never was asked for a card, it has the same days a
   * lowered gratificación gives; and the debit follows the new price.
   */
  async platformPlanChanged(businessId: string, now = new Date()) {
    const db = this.prismaFactory.forCompany(businessId);
    await db.$transaction(async (tx) => {
      const state = await this.readPlan(tx, businessId, now);
      await tx.empresa.update({
        where: { id: businessId },
        data: {
          planSiguiente: null,
          planSiguienteDesde: null,
          ...(state.owes && !state.paying && state.business.cobroPlanDesde === null
            ? { cobroPlanDesde: new Date(now.getTime() + CARD_DAYS_AFTER_GRATIFICATION * DAY_MS) }
            : {}),
        },
      });
    });
    await this.syncAmount(businessId, null, now);
  }

  /** OR-B4-076: Wapsell was told about this gratificación (about to end, or ended). */
  async markGratificationNotice(
    businessId: string,
    grantId: string,
    kind: 'POR_VENCER' | 'VENCIDA',
    now = new Date(),
  ) {
    await this.prismaFactory.forCompany(businessId).gratificacionPlan.updateMany({
      where: { id: grantId, businessId },
      data:
        kind === 'POR_VENCER'
          ? { avisoPorVencerAt: now }
          : { avisoVencidaAt: now, avisoPorVencerAt: now },
    });
  }

  /**
   * The hourly sweep's decision for one Business (OR-B4-074/075): no card yet, a debit unpaid for
   * GRACE_DAYS (any Business), or an ended debit past its last paid day pauses the store. A
   * Business that does not have to pay is never paused for lacking a card.
   */
  async pauseIfDue(businessId: string, now = new Date()) {
    return this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      const { paying, notice } = await this.readPlan(tx, businessId, now);
      if (!notice || !pausesNow(notice, now)) return false;
      // A month that ended without any charge counts as a missed payment too.
      if (paying?.estado === 'ACTIVA') {
        await tx.suscripcionWapsell.update({
          where: { id: paying.id },
          data: { estado: 'EN_MORA', enMoraDesde: paying.pagadoHasta ?? now },
        });
      }
      await tx.empresa.update({ where: { id: businessId }, data: { pausadaPorPagoAt: now } });
      await recordAudit(tx, businessId, null, {
        accion: 'SUSCRIPCION_PAUSO_TIENDA',
        entidad: paying ? 'SuscripcionWapsell' : 'Empresa',
        entidadId: paying?.id ?? businessId,
        despues: { pausadaPorPagoAt: now.toISOString(), motivo: notice.motivo },
      });
      return true;
    });
  }
}
