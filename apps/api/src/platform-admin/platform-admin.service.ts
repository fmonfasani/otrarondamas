import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { MembershipStatus, PlanWapsell, Prisma } from '@prisma/client';
import { PLANES, planSummary } from '../negocio/planes';
import { PrismaService } from '../prisma/prisma.service';
import { ticketEstadoForPedido } from './development/ticket-states';
import { notFoundPedido, validateAnswer } from '../pedidos-wapsell/pedidos-wapsell.service';
import { PasswordResetService } from '../auth/password-reset.service';
import { SLUG_PATTERN, createBusinessWithOwner } from './create-business';
import { isPlan } from '../negocio/planes';
import {
  GRATIFICATION_MONTHS,
  GRATIFICATION_WARNING_DAYS,
  addMonths,
  monthlyAmount,
  monthlyPrice,
} from '../suscripcion/suscripcion-rules';
import { SuscripcionService } from '../suscripcion/suscripcion.service';
import { assertBusinessCreationAllowed } from './business-creation-gate';
import { BASELINE_CSS, BASELINE_HASH, REGISTRY } from '../design-system/design-tokens.registry';
import { DESIGN_PRESETS, PRESETS_BY_ID } from '../design-system/design-presets';
import { MfaService } from '../auth/mfa/mfa.service';
import {
  DraftError,
  STEP_UP_WINDOW_MS,
  applyChanges,
  cssOf,
  diffOf,
  effectiveValues,
  reportOf,
} from '../design-system/design-draft';
import { NEGOCIO_REAL } from '../common/datos-de-prueba';
import { type BranchDb, fitBranchesToPlan } from '../branches/branch-plan';

const DAY_MS = 24 * 60 * 60 * 1000;

/** OR-B4-076: a gratificación in force, ending within the warning days, or ended unrenewed. */
const grantState = (hasta: Date, now: Date) =>
  hasta.getTime() <= now.getTime()
    ? ('VENCIDA' as const)
    : hasta.getTime() - now.getTime() <= GRATIFICATION_WARNING_DAYS * DAY_MS
      ? ('POR_VENCER' as const)
      : ('VIGENTE' as const);
const PAGE_SIZE = 50;

/** Sold in a window: counter sales not cancelled + store orders paid or delivered (OR-B4-036). */
const soldOrdersWhere = (from: Date): Prisma.PedidoWhereInput => ({
  // P04-V03: a rejected order was refunded, like a cancelled one.
  estado: { notIn: ['CANCELADO', 'RECHAZADO'] },
  createdAt: { gte: from },
  OR: [{ estado: 'ENTREGADO' }, { Pago: { some: { estado: 'APROBADO' } } }],
});

const mercadoPagoConnected = (configuracion: Prisma.JsonValue | null) => {
  const mp = ((configuracion ?? {}) as { mercadoPago?: { userId?: unknown } }).mercadoPago;
  return Boolean(mp && mp.userId);
};

/**
 * Wapsell platform administration, first stage (OR-B4-038): read-only and aggregates only.
 * It sees every Business by design (PLATFORM_BUSINESSES_VIEW, OR-B4-020), never the
 * personal data of their customers: names and contact of the Business and its Owner, sizes,
 * counts and totals. Opening a Business's detail is written to that Business's audit log.
 */
@Injectable()
export class PlatformAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordResetService,
    private readonly mfa: MfaService,
    private readonly subscriptions: SuscripcionService,
  ) {}

  /** OR-B4-044 — whether this administrator's account has the second factor active. */
  async viewerHasMfa(usuarioId: string): Promise<boolean> {
    const factor = await this.prisma.mfaFactor.findUnique({
      where: { usuarioId },
      select: { confirmedAt: true },
    });
    return Boolean(factor?.confirmedAt);
  }

  /**
   * OR-B4-039 — a new Business with its Owner, from the platform. Strict: if the store
   * address, the name or the Owner's email already exist, nothing is created. The Owner gets
   * a welcome email with a 7-day single-use link to create their password; the link is also
   * returned so it can be passed on if the email does not arrive. Written to the new
   * Business's audit log.
   */
  async createBusiness(
    input: {
      nombre: string;
      slug: string;
      ownerNombre: string;
      ownerEmail: string;
      cobro?: string;
    },
    viewerUsuarioId: string,
  ) {
    // OR-B4-044: only an administrator with MFA active (OR-B4-009).
    assertBusinessCreationAllowed(await this.viewerHasMfa(viewerUsuarioId));
    const nombre = input.nombre.trim();
    const slug = input.slug.trim().toLowerCase();
    const ownerNombre = input.ownerNombre.trim();
    const ownerEmail = input.ownerEmail.trim().toLowerCase();
    // OR-B4-075: free unless Wapsell gives it a plan it pays (the DTO allows only priced plans).
    const paidPlan =
      input.cobro && input.cobro !== 'GRATIS' && isPlan(input.cobro) && monthlyPrice(input.cobro)
        ? input.cobro
        : null;
    if (!SLUG_PATTERN.test(slug) || slug.length < 3 || slug.length > 40) {
      throw new BadRequestException(
        'La dirección de la tienda va en minúsculas, números y guiones (3 a 40).',
      );
    }
    const [bySlug, byName, byEmail] = await Promise.all([
      this.prisma.empresa.findUnique({ where: { slug }, select: { id: true } }),
      this.prisma.empresa.findUnique({ where: { nombre }, select: { id: true } }),
      this.prisma.usuario.findFirst({
        where: { email: { equals: ownerEmail, mode: 'insensitive' } },
        select: { id: true },
      }),
    ]);
    if (bySlug) throw new ConflictException('Ya hay un negocio con esa dirección de tienda.');
    if (byName) throw new ConflictException('Ya hay un negocio con ese nombre.');
    if (byEmail) throw new ConflictException('Ese email ya tiene una cuenta en Wapsell.');

    const now = new Date();
    const created = await this.prisma.$transaction(async (tx) => {
      const result = await createBusinessWithOwner(tx, {
        nombre,
        slug,
        ownerNombre,
        ownerEmail,
        ...(paidPlan ? { cobraPlan: true, plan: paidPlan } : {}),
      });
      if (!paidPlan) {
        // OR-B4-076: «Gratis» is Wapsell's 100 % gratificación, renewable every 6 months.
        await tx.gratificacionPlan.create({
          data: {
            businessId: result.businessId,
            porcentaje: 100,
            desde: now,
            hasta: addMonths(now, GRATIFICATION_MONTHS),
            motivo: 'Alta gratis por Wapsell',
          },
        });
      }
      await tx.auditLog.create({
        data: {
          businessId: result.businessId,
          usuarioId: viewerUsuarioId,
          accion: 'PLATFORM_CREATE',
          entidadAfectada: 'Empresa',
          entidadId: result.businessId,
          valoresPosteriores: {
            nombre,
            slug,
            ownerNombre,
            ownerEmail,
            cobro: paidPlan ?? 'GRATIS',
          },
        },
      });
      return result;
    });
    const welcome = await this.passwords.issueWelcomeLink(created.usuarioId, nombre);
    return {
      id: created.businessId,
      nombre,
      slug,
      owner: { nombre: ownerNombre, email: ownerEmail },
      cobro: paidPlan ?? 'GRATIS',
      enlace: welcome.link,
      mailEnviado: welcome.sent,
      venceEl: welcome.expiresAt,
    };
  }

  async overview(now = new Date()) {
    const from30 = new Date(now.getTime() - 30 * DAY_MS);
    const [businesses, newBusinesses, users, customers, orders, recentBusinesses] =
      await Promise.all([
        this.prisma.empresa.count({ where: { interno: false, ...NEGOCIO_REAL } }),
        this.prisma.empresa.count({
          where: { interno: false, ...NEGOCIO_REAL, createdAt: { gte: from30 } },
        }),
        this.prisma.membership.count({
          where: { status: MembershipStatus.ACTIVE, Empresa: { interno: false, ...NEGOCIO_REAL } },
        }),
        this.prisma.cliente.count({ where: { Empresa: NEGOCIO_REAL } }),
        this.prisma.pedido.count({ where: { Empresa: NEGOCIO_REAL } }),
        this.prisma.empresa.findMany({
          where: { interno: false, ...NEGOCIO_REAL },
          select: { id: true, nombre: true, slug: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 8,
        }),
      ]);
    return {
      generatedAt: now.toISOString(),
      metrics: { businesses, newBusinesses, users, customers, orders },
      recentBusinesses,
    };
  }

  async listBusinesses(query: { search?: string; page?: number }, now = new Date()) {
    const search = query.search?.trim();
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const where: Prisma.EmpresaWhereInput = search
      ? {
          interno: false,
          OR: [
            { nombre: { contains: search, mode: 'insensitive' } },
            { slug: { contains: search, mode: 'insensitive' } },
          ],
        }
      : { interno: false };
    const [total, rows] = await Promise.all([
      this.prisma.empresa.count({ where }),
      this.prisma.empresa.findMany({
        where,
        select: {
          id: true,
          nombre: true,
          slug: true,
          createdAt: true,
          configuracion: true,
          plan: true,
        },
        orderBy: { createdAt: 'desc' },
        take: PAGE_SIZE,
        skip: (page - 1) * PAGE_SIZE,
      }),
    ]);
    const stats = await this.stats(
      rows.map((r) => r.id),
      now,
    );
    return {
      total,
      page,
      pageSize: PAGE_SIZE,
      items: rows.map((r) => ({
        id: r.id,
        nombre: r.nombre,
        slug: r.slug,
        createdAt: r.createdAt,
        cobraOnline: mercadoPagoConnected(r.configuracion),
        plan: r.plan,
        ...stats.get(r.id)!,
      })),
    };
  }

  /**
   * D-PLT-03 — Wapsell gives a Business a plan. Written to that Business's audit log, so its
   * Owner sees the change. The internal Business has no plan to change.
   */
  async changePlan(businessId: string, plan: PlanWapsell, actorUsuarioId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: { interno: true, plan: true, planDesde: true },
    });
    if (!business || business.interno) throw new NotFoundException('Negocio no encontrado');
    if (business.plan === plan) return planSummary(plan, business.planDesde);
    const summary = await this.prisma.$transaction(async (tx) => {
      const changed = await tx.empresa.update({
        where: { id: businessId },
        data: { plan, planDesde: new Date() },
        select: { plan: true, planDesde: true },
      });
      // SSD-SUC-001 §36.4: over the new limit, branches are left in read only; with room, they return.
      // (The system client's transaction does the same calls; only the scoped one's type differs.)
      await fitBranchesToPlan(tx as unknown as BranchDb, businessId, plan, actorUsuarioId);
      await tx.auditLog.create({
        data: {
          businessId,
          usuarioId: actorUsuarioId,
          accion: 'PLATFORM_PLAN_CAMBIADO',
          entidadAfectada: 'Empresa',
          entidadId: businessId,
          valoresAnteriores: { plan: business.plan },
          valoresPosteriores: { plan },
        },
      });
      return planSummary(changed.plan, changed.planDesde);
    });
    // OR-B4-076: the debit follows the new price; a plan it must pay asks for the card.
    await this.subscriptions.platformPlanChanged(businessId);
    return summary;
  }

  /**
   * OR-B4-076 — every gratificación in force: the ended ones first (Wapsell decides whether to
   * renew), then the ones about to end. Nothing is paused when one ends.
   */
  async listGratifications(now = new Date()) {
    const rows = await this.prisma.gratificacionPlan.findMany({
      where: { finalizadaAt: null, Empresa: { interno: false } },
      select: {
        porcentaje: true,
        desde: true,
        hasta: true,
        motivo: true,
        Empresa: { select: { id: true, nombre: true, slug: true, plan: true } },
      },
      orderBy: { hasta: 'asc' },
      take: 1000,
    });
    return {
      meses: GRATIFICATION_MONTHS,
      items: rows.map((r) => ({
        negocio: r.Empresa,
        porcentaje: r.porcentaje,
        desde: r.desde,
        hasta: r.hasta,
        motivo: r.motivo,
        estado: grantState(r.hasta, now),
        montoAPagar: monthlyAmount(r.Empresa.plan, r.porcentaje),
      })),
    };
  }

  /** OR-B4-076 — Wapsell gives, renews, changes or removes (0 %) a Business's gratificación. */
  async setGratification(
    businessId: string,
    input: { porcentaje: number; meses?: number; motivo?: string },
    actorUsuarioId: string,
  ) {
    await this.requireBusiness(businessId);
    return this.subscriptions.setGratification(businessId, actorUsuarioId, input);
  }

  /** A customer of Wapsell: it exists and is not Wapsell's own. */
  async requireBusiness(businessId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: { interno: true },
    });
    if (!business || business.interno) throw new NotFoundException('Negocio no encontrado');
  }

  async businessDetail(businessId: string, viewerUsuarioId: string, now = new Date()) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        nombre: true,
        slug: true,
        createdAt: true,
        configuracion: true,
        interno: true,
        plan: true,
        planDesde: true,
      },
    });
    if (!business || business.interno) throw new NotFoundException('Negocio no encontrado');
    const from30 = new Date(now.getTime() - 30 * DAY_MS);
    const [stats, team, returns, conversations, sales30, orders30, grant] = await Promise.all([
      this.stats([businessId], now),
      this.prisma.membership.groupBy({
        by: ['role'],
        where: { businessId, status: MembershipStatus.ACTIVE },
        _count: { _all: true },
      }),
      this.prisma.devolucionCliente.count({ where: { businessId: businessId } }),
      this.prisma.conversation.count({ where: { businessId, deletedAt: null } }),
      this.prisma.venta.aggregate({
        where: { businessId: businessId, estado: { not: 'ANULADA' }, createdAt: { gte: from30 } },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.pedido.aggregate({
        where: { businessId: businessId, ...soldOrdersWhere(from30) },
        _sum: { total: true },
        _count: { _all: true },
      }),
      this.prisma.gratificacionPlan.findFirst({
        where: { businessId, finalizadaAt: null },
        select: { porcentaje: true, desde: true, hasta: true, motivo: true },
      }),
    ]);
    const contact =
      ((business.configuracion ?? {}) as { negocio?: Record<string, unknown> }).negocio ?? {};
    // Written to the Business's own audit log: its Owner can see that Wapsell looked.
    await this.prisma.auditLog.create({
      data: {
        businessId: businessId,
        usuarioId: viewerUsuarioId,
        accion: 'PLATFORM_VIEW',
        entidadAfectada: 'Empresa',
        entidadId: businessId,
      },
    });
    return {
      id: business.id,
      nombre: business.nombre,
      slug: business.slug,
      createdAt: business.createdAt,
      cobraOnline: mercadoPagoConnected(business.configuracion),
      plan: planSummary(business.plan, business.planDesde),
      planes: PLANES,
      gratificacion: grant ? { ...grant, estado: grantState(grant.hasta, now) } : null,
      montoAPagar: monthlyAmount(business.plan, grant?.porcentaje ?? 0),
      telefono: typeof contact.telefono === 'string' ? contact.telefono : '',
      direccion: typeof contact.direccion === 'string' ? contact.direccion : '',
      ...stats.get(businessId)!,
      equipoPorRol: Object.fromEntries(team.map((t) => [t.role, t._count._all])),
      devoluciones: returns,
      conversaciones: conversations,
      ultimos30: {
        mostrador: { operaciones: sales30._count._all, total: Number(sales30._sum.total ?? 0) },
        tienda: { operaciones: orders30._count._all, total: Number(orders30._sum.total ?? 0) },
      },
    };
  }

  /** Per Business: Owner, team size, counts, sold in the last 30 days and last activity. */
  private async stats(ids: string[], now: Date) {
    const from30 = new Date(now.getTime() - 30 * DAY_MS);
    const byBusiness = { in: ids };
    const [
      owners,
      team,
      products,
      customers,
      orders,
      sales,
      soldOrders,
      lastSale,
      lastOrder,
      lastMessage,
    ] = await Promise.all([
      this.prisma.membership.findMany({
        where: { businessId: byBusiness, role: 'OWNER', status: MembershipStatus.ACTIVE },
        orderBy: { createdAt: 'asc' },
        select: { businessId: true, User: { select: { nombre: true, email: true } } },
      }),
      this.prisma.membership.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness, status: MembershipStatus.ACTIVE },
        _count: { _all: true },
      }),
      this.prisma.producto.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness, activo: true },
        _count: { _all: true },
      }),
      this.prisma.cliente.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness },
        _count: { _all: true },
      }),
      this.prisma.pedido.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness },
        _count: { _all: true },
      }),
      this.prisma.venta.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness, estado: { not: 'ANULADA' }, createdAt: { gte: from30 } },
        _sum: { total: true },
      }),
      this.prisma.pedido.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness, ...soldOrdersWhere(from30) },
        _sum: { total: true },
      }),
      this.prisma.venta.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness },
        _max: { createdAt: true },
      }),
      this.prisma.pedido.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness },
        _max: { createdAt: true },
      }),
      this.prisma.message.groupBy({
        by: ['businessId'],
        where: { businessId: byBusiness },
        _max: { createdAt: true },
      }),
    ]);
    const count = <T extends { _count: { _all: number } }>(rows: T[], key: (r: T) => string) =>
      new Map(rows.map((r) => [key(r), r._count._all]));
    const teamOf = count(team, (r) => r.businessId);
    const productsOf = count(products, (r) => r.businessId);
    const customersOf = count(customers, (r) => r.businessId);
    const ordersOf = count(orders, (r) => r.businessId);
    const salesOf = new Map(sales.map((r) => [r.businessId, Number(r._sum.total ?? 0)]));
    const soldOrdersOf = new Map(soldOrders.map((r) => [r.businessId, Number(r._sum.total ?? 0)]));
    const latest = new Map<string, Date>();
    for (const [id, at] of [
      ...lastSale.map((r) => [r.businessId, r._max.createdAt] as const),
      ...lastOrder.map((r) => [r.businessId, r._max.createdAt] as const),
      ...lastMessage.map((r) => [r.businessId, r._max.createdAt] as const),
    ]) {
      if (at && (!latest.has(id) || latest.get(id)! < at)) latest.set(id, at);
    }
    const ownerOf = new Map<string, { nombre: string; email: string }>();
    for (const o of owners) if (!ownerOf.has(o.businessId)) ownerOf.set(o.businessId, o.User);
    return new Map(
      ids.map((id) => [
        id,
        {
          owner: ownerOf.get(id) ?? null,
          equipo: teamOf.get(id) ?? 0,
          productos: productsOf.get(id) ?? 0,
          clientes: customersOf.get(id) ?? 0,
          pedidos: ordersOf.get(id) ?? 0,
          vendido30: Math.round(((salesOf.get(id) ?? 0) + (soldOrdersOf.get(id) ?? 0)) * 100) / 100,
          ultimaActividad: latest.get(id) ?? null,
        },
      ]),
    );
  }

  // ------------------------------------------------- DSM-WAPSELL-001 (design system manager)

  /** Published stylesheet cache; invalidated on publish/restore in this process (§9.5). */
  private publishedCss: { css: string; hash: string; at: number } | null = null;
  /** D-19 — when each administrator last confirmed a phone code for a design change. */
  private readonly stepUps = new Map<string, number>();

  private async designState() {
    const [published, draft] = await Promise.all([
      this.prisma.designTokenVersion.findFirst({ where: { status: 'PUBLISHED' } }),
      this.prisma.designTokenVersion.findFirst({ where: { status: 'DRAFT' } }),
    ]);
    const pub = effectiveValues(published?.tokens as Record<string, unknown> | null);
    const dra = draft ? effectiveValues(draft.tokens as Record<string, unknown>) : null;
    return { published, draft, pub, dra };
  }

  /** The current published CSS for GET /design-system/tokens.css; baseline if the DB fails. */
  async designPublishedCss(now = Date.now()): Promise<{ css: string; hash: string }> {
    if (this.publishedCss && now - this.publishedCss.at < 60_000) return this.publishedCss;
    try {
      const published = await this.prisma.designTokenVersion.findFirst({
        where: { status: 'PUBLISHED' },
        select: { tokens: true },
      });
      const { css, hash } = cssOf(
        effectiveValues(published?.tokens as Record<string, unknown> | null),
      );
      this.publishedCss = { css, hash, at: now };
      return this.publishedCss;
    } catch {
      return { css: BASELINE_CSS, hash: BASELINE_HASH };
    }
  }

  /** Stage 2 + 3 — definitions with baseline, published and draft values, and the draft report. */
  async designRegistry() {
    const { published, draft, pub, dra } = await this.designState();
    return {
      baselineHash: BASELINE_HASH,
      published: published && {
        number: published.number,
        // From the effective values (tokens added after this version take their registry value),
        // so it always matches the ETag of tokens.css.
        cssHash: cssOf(pub).hash,
        publishedAt: published.publishedAt,
      },
      draft: draft && {
        number: draft.number,
        createdAt: draft.createdAt,
        note: draft.note,
        ...reportOf(dra!, pub),
      },
      presets: DESIGN_PRESETS.map(({ id, name, description, changes }) => ({
        id,
        name,
        description,
        changedKeys: Object.keys(changes).length,
      })),
      tokens: REGISTRY.map((t) => ({
        ...t,
        baseline: t.value,
        published: pub[t.cssVar],
        draft: dra ? dra[t.cssVar] : undefined,
      })),
    };
  }

  /** Version history, newest first, with how many keys each changed against the previous one. */
  async designVersions() {
    const versions = await this.prisma.designTokenVersion.findMany({ orderBy: { number: 'desc' } });
    return versions.map((v, i) => {
      const prev = versions[i + 1];
      const now = effectiveValues(v.tokens as Record<string, unknown>);
      const before = prev ? effectiveValues(prev.tokens as Record<string, unknown>) : now;
      return {
        number: v.number,
        status: v.status,
        isBaseline: v.isBaseline,
        note: v.note,
        cssHash: cssOf(now).hash,
        createdById: v.createdById,
        createdAt: v.createdAt,
        publishedAt: v.publishedAt,
        changedKeys: Object.keys(diffOf(before, now).posteriores).length,
      };
    });
  }

  /** Report for some changes over the current draft (or the published values), not saved. */
  async designValidate(changes: Record<string, unknown>) {
    const { pub, dra } = await this.designState();
    return reportOf(this.applyOrBadRequest(dra ?? pub, changes), pub);
  }

  /** Creates or updates the single open draft. Saving is allowed even if a check fails. */
  async designSaveDraft(
    changes: Record<string, unknown>,
    note: string | undefined,
    actorId: string,
  ) {
    const { published, draft, pub, dra } = await this.designState();
    const before = dra ?? pub;
    const values = this.applyOrBadRequest(before, changes);
    const data = {
      tokens: values,
      cssHash: cssOf(values).hash,
      ...(note !== undefined ? { note: note.trim().slice(0, 300) || null } : {}),
    };
    try {
      if (draft) {
        await this.prisma.designTokenVersion.update({ where: { id: draft.id }, data });
      } else {
        const last = await this.prisma.designTokenVersion.aggregate({ _max: { number: true } });
        await this.prisma.designTokenVersion.create({
          data: {
            ...data,
            number: (last._max.number ?? published?.number ?? 0) + 1,
            status: 'DRAFT',
            createdById: actorId,
          },
        });
      }
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('Se abrió otro borrador al mismo tiempo. Recargá la página.');
      throw error;
    }
    await this.designAudit(actorId, 'DESIGN_DRAFT_SAVE', draft?.id ?? null, before, values);
    return this.designRegistry();
  }

  async designDiscardDraft(actorId: string) {
    const { draft, pub, dra } = await this.designState();
    if (!draft) throw new NotFoundException('No hay un borrador abierto.');
    await this.prisma.designTokenVersion.delete({ where: { id: draft.id } });
    await this.designAudit(actorId, 'DESIGN_DRAFT_DISCARD', draft.id, dra!, pub);
    return this.designRegistry();
  }

  /**
   * Loads a whole look into the draft (Owner, 2026-12-03): the values of any version, or of a
   * preset over the registry baseline. It replaces the open draft, or opens one; nothing is
   * published — publishing keeps its checks and phone code (D-19).
   */
  async designLoadDraft(source: { version?: number; preset?: string }, actorId: string) {
    let values: Record<string, string>;
    let note: string;
    if (source.preset !== undefined) {
      const preset = PRESETS_BY_ID.get(source.preset);
      if (!preset) throw new NotFoundException('Ese preestablecido no existe.');
      values = this.applyOrBadRequest(effectiveValues(null), preset.changes);
      note = `Cargado desde el preestablecido «${preset.name}»`;
    } else if (source.version !== undefined) {
      const version = await this.prisma.designTokenVersion.findUnique({
        where: { number: source.version },
      });
      if (!version || version.status === 'DRAFT')
        throw new NotFoundException('Versión no encontrada');
      values = effectiveValues(version.tokens as Record<string, unknown>);
      note = `Cargado desde la versión ${version.number}`;
    } else {
      throw new BadRequestException('Elegí una versión o un preestablecido.');
    }
    const { pub, dra } = await this.designState();
    const changes: Record<string, string> = {};
    for (const t of REGISTRY)
      if (values[t.cssVar] !== (dra ?? pub)[t.cssVar]) changes[t.cssVar] = values[t.cssVar];
    return this.designSaveDraft(changes, note, actorId);
  }

  /** Publishes the draft: every check must pass (§13) and a recent phone code is needed (D-19). */
  async designPublish(actorId: string, codigo: string | undefined, now = new Date()) {
    const { published, draft, pub, dra } = await this.designState();
    if (!draft) throw new NotFoundException('No hay un borrador para publicar.');
    this.assertPublishable(
      dra!,
      pub,
      'El borrador no cumple los controles. Corregilo antes de publicar.',
    );
    await this.designStepUp(actorId, codigo, now);
    await this.prisma.$transaction(async (tx) => {
      if (published)
        await tx.designTokenVersion.update({
          where: { id: published.id },
          data: { status: 'SUPERSEDED' },
        });
      await tx.designTokenVersion.update({
        where: { id: draft.id },
        data: {
          status: 'PUBLISHED',
          cssHash: cssOf(dra!).hash,
          publishedById: actorId,
          publishedAt: now,
        },
      });
    });
    this.publishedCss = null;
    await this.designAudit(actorId, 'DESIGN_PUBLISH', draft.id, pub, dra!);
    return this.designRegistry();
  }

  /** Rollback = a new published version with the values of an older one (history stays). */
  async designRestore(
    number: number,
    actorId: string,
    codigo: string | undefined,
    now = new Date(),
  ) {
    const { published, draft, pub } = await this.designState();
    if (draft)
      throw new ConflictException(
        'Hay un borrador abierto. Publicalo o descartalo antes de restaurar.',
      );
    const source = await this.prisma.designTokenVersion.findUnique({ where: { number } });
    if (!source) throw new NotFoundException('Versión no encontrada');
    const values = effectiveValues(source.tokens as Record<string, unknown>);
    this.assertPublishable(values, pub, 'Esa versión no cumple los controles actuales.');
    await this.designStepUp(actorId, codigo, now);
    const last = await this.prisma.designTokenVersion.aggregate({ _max: { number: true } });
    const created = await this.prisma.$transaction(async (tx) => {
      if (published)
        await tx.designTokenVersion.update({
          where: { id: published.id },
          data: { status: 'SUPERSEDED' },
        });
      return tx.designTokenVersion.create({
        data: {
          number: (last._max.number ?? 0) + 1,
          status: 'PUBLISHED',
          tokens: values,
          cssHash: cssOf(values).hash,
          note: `Restaurada desde la versión ${number}`,
          createdById: actorId,
          publishedById: actorId,
          publishedAt: now,
        },
      });
    });
    this.publishedCss = null;
    await this.designAudit(actorId, 'DESIGN_RESTORE', created.id, pub, values);
    return this.designRegistry();
  }

  private assertPublishable(
    values: Record<string, string>,
    published: Record<string, string>,
    message: string,
  ) {
    const report = reportOf(values, published);
    if (report.changed.length === 0)
      throw new BadRequestException('No cambia ningún valor de la versión publicada.');
    if (report.failed.length > 0) throw new UnprocessableEntityException(message);
  }

  private applyOrBadRequest(base: Record<string, string>, changes: Record<string, unknown>) {
    try {
      return applyChanges(base, changes);
    } catch (error) {
      if (error instanceof DraftError)
        throw new BadRequestException({ message: error.message, token: error.cssVar });
      throw error;
    }
  }

  /** D-19: a phone code confirmed in the last 10 minutes, or a new one now. */
  private async designStepUp(actorId: string, codigo: string | undefined, now: Date) {
    const last = this.stepUps.get(actorId);
    if (!codigo && last !== undefined && now.getTime() - last < STEP_UP_WINDOW_MS) return;
    if (!codigo)
      throw new ForbiddenException(
        'Para publicar, escribí el código de 6 números de tu app de autenticación',
      );
    await this.mfa.verify(actorId, { codigo }, false, now);
    this.stepUps.set(actorId, now.getTime());
  }

  /** Written to the administrator's own Business audit log (the internal Wapsell one). */
  private async designAudit(
    actorId: string,
    accion: string,
    versionId: string | null,
    before: Record<string, string>,
    after: Record<string, string>,
  ) {
    const actor = await this.prisma.usuario.findUnique({
      where: { id: actorId },
      select: { businessId: true },
    });
    if (!actor) return;
    const { anteriores, posteriores } = diffOf(before, after);
    await this.prisma.auditLog.create({
      data: {
        businessId: actor.businessId,
        usuarioId: actorId,
        accion,
        entidadAfectada: 'DesignTokenVersion',
        entidadId: versionId,
        valoresAnteriores: anteriores,
        valoresPosteriores: posteriores,
      },
    });
  }

  /** OR-B4-060 C3 — every Business's «Pedidos a Wapsell», open ones first. */
  async listPedidos(estado?: string) {
    const where = estado ? { estado } : {};
    const rows = await this.prisma.pedidoWapsell.findMany({
      where,
      orderBy: [{ cerradoAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'asc' }],
      take: 200,
      include: { Empresa: { select: { nombre: true, slug: true } } },
    });
    return rows.map(({ Empresa, ...pedido }) => ({ ...pedido, negocio: Empresa }));
  }

  /**
   * OR-B4-060 C3 — Wapsell moves a request on and answers it. Closing needs an answer; a closed
   * request is final. Written to the Business's audit log, so its Owner sees it was attended.
   */
  async answerPedido(
    id: string,
    estado: string,
    respuesta: string | undefined,
    actor: { id: string; nombre: string },
  ) {
    const current = await this.prisma.pedidoWapsell.findUnique({ where: { id } });
    if (!current) notFoundPedido();
    validateAnswer(current.estado, estado, respuesta);
    const closing = estado === 'RESUELTO' || estado === 'RECHAZADO';
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.pedidoWapsell.updateMany({
        where: { id, estado: current.estado },
        data: {
          estado,
          respuesta: respuesta?.trim() || current.respuesta,
          atendidoPor: actor.nombre,
          cerradoAt: closing ? new Date() : null,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException('El pedido cambió mientras lo atendías; recargá');
      }
      await tx.auditLog.create({
        data: {
          businessId: current.businessId,
          usuarioId: actor.id,
          accion: 'PLATFORM_PEDIDO_ATENDIDO',
          entidadAfectada: 'PedidoWapsell',
          entidadId: id,
          valoresAnteriores: { estado: current.estado },
          valoresPosteriores: { estado, respuesta: respuesta?.trim() ?? null },
        },
      });
      // Gestión de Desarrollo (D-GD-2): the request's ticket follows it, so both stay in step.
      const target = ticketEstadoForPedido(estado);
      const ticket = await tx.devTicket.findUnique({ where: { pedidoWapsellId: id } });
      if (
        target &&
        ticket &&
        ticket.estado !== target &&
        !['CERRADO', 'RECHAZADO'].includes(ticket.estado)
      ) {
        const now = new Date();
        await tx.devTicket.update({
          where: { id: ticket.id },
          data: {
            estado: target,
            resolucion: respuesta?.trim() || ticket.resolucion,
            resueltoAt: target === 'RESUELTO' ? now : ticket.resueltoAt,
            cerradoAt: target === 'RECHAZADO' ? now : null,
          },
        });
        await tx.devEvento.create({
          data: {
            entidad: 'Ticket',
            entidadId: ticket.id,
            accion: 'CAMBIO_ESTADO',
            antes: { estado: ticket.estado },
            despues: { estado: target, desde: 'pedidos' },
            autorId: actor.id,
            autorNombre: actor.nombre,
          },
        });
      }
      return tx.pedidoWapsell.findUniqueOrThrow({ where: { id } });
    });
  }
}
