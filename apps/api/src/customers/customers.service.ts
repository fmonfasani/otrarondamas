import { recordAudit } from '../auditoria/audit-catalog';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { behaviourOf, creditDebts, creditOf } from './credit-rules';
import { creditSettings } from './credit-state';
import { allDebts, dayInArgentina, onlyOpen, openDebts, sumBalances } from './open-debts';
import { receiverFields } from './receiver';

// Phase 3 of the Loyalty roadmap: confirmed purchase thresholds for each
// level, configurable by env var (same pattern as
// INVENTARIO_ALERTA_VENCIMIENTO_DIAS in inventory.service.ts) — not
// hardcoded, so they can be adjusted without a migration if the owner
// decides to change them later. Confirmed with the owner: New 0-2,
// Frequent 3-9, VIP 10+.
export type LoyaltyLevel = 'NUEVO' | 'FRECUENTE' | 'VIP';
/** The Clientes screen's level filter: a loyalty level, or the wholesale mark. */
export type CustomerLevelFilter = LoyaltyLevel | 'MAYORISTA';
export const CUSTOMER_LEVEL_FILTERS: CustomerLevelFilter[] = [
  'NUEVO',
  'FRECUENTE',
  'VIP',
  'MAYORISTA',
];

/**
 * Staff-facing view of a Cliente: never the credentials a store customer signs in with
 * (`passwordHash`, `googleId`). Every response of this service goes through it.
 */
export function toCustomerView<
  T extends {
    passwordHash?: unknown;
    googleId?: unknown;
    suspendidoAt?: unknown;
    suspensionMotivo?: unknown;
  },
>(customer: T) {
  const {
    passwordHash: _passwordHash,
    googleId: _googleId,
    // OR-B4-067: between Wapsell and that person; the store does not read it.
    suspendidoAt: _suspendidoAt,
    suspensionMotivo: _suspensionMotivo,
    ...view
  } = customer;
  return view;
}

/**
 * Phase 1 of the Loyalty roadmap: minimal Cliente CRUD — blocking base
 * for everything else (loyalty levels, discount rules). The
 * `clientes.gestionar` permission already existed in the seed since the
 * initial scaffolding, with no real use until this module.
 *
 * What a customer owes is only read here; collecting it is the current account's
 * (src/cuenta-corriente, OR-B4-081).
 */
/** Every debt, grouped by its customer. */
function byId(all: Awaited<ReturnType<typeof allDebts>>) {
  const groups = new Map<string, typeof all>();
  const groupOf = (id: string) => {
    const group = groups.get(id) ?? { ventas: [], anteriores: [] };
    groups.set(id, group);
    return group;
  };
  for (const sale of all.ventas) if (sale.clienteId) groupOf(sale.clienteId).ventas.push(sale);
  for (const debt of all.anteriores) groupOf(debt.clienteId).anteriores.push(debt);
  return groups;
}

/**
 * Phase 3 of the Loyalty roadmap: the level from the number of confirmed purchases (sales plus
 * orders). The thresholds come from the environment (10 for VIP, 3 for FRECUENTE by default).
 */
export function levelOf(totalPurchases: number): LoyaltyLevel {
  const vipThreshold = Number(process.env.FIDELIZACION_UMBRAL_VIP ?? 10);
  const frequentThreshold = Number(process.env.FIDELIZACION_UMBRAL_FRECUENTE ?? 3);
  if (totalPurchases >= vipThreshold) return 'VIP';
  if (totalPurchases >= frequentThreshold) return 'FRECUENTE';
  return 'NUEVO';
}

/** Customers whose name or email contains the search (all of them without one). */
function customerSearch(search?: string): Prisma.ClienteWhereInput {
  if (!search) return {};
  return {
    OR: [
      { nombre: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ],
  };
}

@Injectable()
export class CustomersService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async list(companyId: string, search?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const customers = await db.cliente.findMany({
      where: customerSearch(search),
      orderBy: { nombre: 'asc' },
      ...(search ? { take: 50 } : {}),
    });
    return this.withLevels(companyId, customers);
  }

  /**
   * SSD-CUS-001 D-CUS-09 A: one page of the list, by name, with the total. The level is read only
   * for the customers of the page. `GET /clientes` without `pagina` still answers the whole list,
   * which the sale screens read.
   */
  async listPage(
    companyId: string,
    search: string | undefined,
    page: number,
    pageSize: number,
    level?: CustomerLevelFilter,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const where: Prisma.ClienteWhereInput = {
      AND: [customerSearch(search), await this.levelWhere(companyId, level)],
    };
    const [total, customers] = await Promise.all([
      db.cliente.count({ where }),
      db.cliente.findMany({
        where,
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return {
      clientes: await this.withLevels(companyId, customers),
      total,
      pagina: page,
      porPagina: pageSize,
    };
  }

  /**
   * The customers of a level filter. Wholesale is a mark on the customer; the others come from the
   * confirmed purchases of every customer of the business, read once.
   */
  private async levelWhere(
    companyId: string,
    level?: CustomerLevelFilter,
  ): Promise<Prisma.ClienteWhereInput> {
    if (!level) return {};
    if (level === 'MAYORISTA') return { esMayorista: true };
    const totals = await this.purchasesOf(companyId, 'all');
    const ranked = [...totals].filter(([, n]) => levelOf(n) !== 'NUEVO');
    if (level === 'NUEVO') return { id: { notIn: ranked.map(([id]) => id) } };
    return { id: { in: ranked.filter(([, n]) => levelOf(n) === level).map(([id]) => id) } };
  }

  /**
   * SSD-CUS-001 D-CUS-09 A: the cards of the Clientes screen without loading the list: how many
   * customers, new in the last 30 days, frequent, VIP and wholesale.
   */
  async summary(companyId: string, now = new Date()) {
    const db = this.prismaFactory.forCompany(companyId);
    const since = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const [total, recent, wholesale, totals] = await Promise.all([
      db.cliente.count({ where: {} }),
      db.cliente.count({ where: { createdAt: { gte: since } } }),
      db.cliente.count({ where: { esMayorista: true } }),
      this.purchasesOf(companyId, 'all'),
    ]);
    const levels = [...totals.values()].map(levelOf);
    return {
      total,
      recientes: recent,
      frecuentes: levels.filter((l) => l === 'FRECUENTE').length,
      vip: levels.filter((l) => l === 'VIP').length,
      mayoristas: wholesale,
    };
  }

  /** The level of every listed customer in two grouped reads, not two counts per customer. */
  private async withLevels<T extends Parameters<typeof toCustomerView>[0] & { id: string }>(
    companyId: string,
    customers: T[],
  ) {
    const purchases = await this.purchasesOf(
      companyId,
      customers.map((c) => c.id),
    );
    return customers.map((c) => ({
      ...toCustomerView(c),
      nivel: levelOf(purchases.get(c.id) ?? 0),
    }));
  }

  /**
   * Confirmed sales plus confirmed orders per customer, in one query each. It reads only the
   * customer of each one with findMany: the company scope (company-scope.extension.ts) filters
   * findMany by business and rejects groupBy, which has no tenant handling defined.
   */
  private async purchasesOf(
    companyId: string,
    ids: string[] | 'all',
  ): Promise<Map<string, number>> {
    const totals = new Map<string, number>();
    if (ids !== 'all' && ids.length === 0) return totals;
    const db = this.prismaFactory.forCompany(companyId);
    const only = ids === 'all' ? {} : { clienteId: { in: ids } };
    const [sales, orders] = await Promise.all([
      db.venta.findMany({
        where: { ...only, estado: 'CONFIRMADA' },
        select: { clienteId: true },
      }),
      db.pedido.findMany({
        where: { ...only, estado: 'CONFIRMADO' },
        select: { clienteId: true },
      }),
    ]);
    for (const { clienteId } of [...sales, ...orders]) {
      if (!clienteId) continue;
      totals.set(clienteId, (totals.get(clienteId) ?? 0) + 1);
    }
    return totals;
  }

  /**
   * SPEC-ACC-001 D-ACC-04 A and OR-B4-081: what a customer owes is the sum of their confirmed sales
   * with a balance (BR-ACC-007, the same rule as the sale screen) plus what is left of their prior
   * debts, from before Wapsell. Oldest first.
   */
  async debtOf(companyId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const customer = await db.cliente.findUnique({ where: { id }, select: { id: true } });
    if (!customer) {
      throw new NotFoundException('Cliente no encontrado');
    }
    const { ventas, anteriores } = await openDebts(db, { clienteId: id });
    return {
      clienteId: id,
      deuda: sumBalances([...ventas, ...anteriores]).toFixed(2),
      ventas: ventas.map((sale) => ({
        id: sale.id,
        numero: sale.numero,
        fecha: sale.fecha,
        total: sale.total.toFixed(2),
        saldo: sale.saldo.toFixed(2),
      })),
      anteriores: anteriores.map((debt) => ({
        id: debt.id,
        fecha: debt.dia,
        nota: debt.nota,
        monto: debt.monto.toFixed(2),
        saldo: debt.saldo.toFixed(2),
      })),
    };
  }

  /** OR-B4-081: everyone who owes something, since when and how much; who owes the longest, first. */
  async debtors(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const [all, { reglas }] = await Promise.all([
      allDebts(db, { clienteId: { not: null } }),
      creditSettings(db, companyId),
    ]);
    const { ventas, anteriores } = onlyOpen(all);
    const byCustomer = new Map<string, Array<{ dia: string; saldo: Prisma.Decimal }>>();
    for (const debt of [...ventas, ...anteriores]) {
      if (!debt.clienteId) continue;
      byCustomer.set(debt.clienteId, [...(byCustomer.get(debt.clienteId) ?? []), debt]);
    }
    const ids = [...byCustomer.keys()];
    const [customers, marks] = await Promise.all([
      db.cliente.findMany({
        where: { id: { in: ids } },
        select: { id: true, nombre: true, telefono: true },
      }),
      db.creditoCliente.findMany({ where: { clienteId: { in: ids } } }),
    ]);
    const markOf = new Map(marks.map((mark) => [mark.clienteId, mark]));
    const history = byId(all);
    const today = dayInArgentina(new Date());
    const rows = customers.map((customer) => {
      const debts = byCustomer.get(customer.id) ?? [];
      const dias = debts.map((debt) => debt.dia).sort((x, y) => x.localeCompare(y));
      const deuda = sumBalances(debts);
      // OR-B4-082: how they pay and how much more they may take.
      const credits = creditDebts(history.get(customer.id) ?? { ventas: [], anteriores: [] });
      const behaviour = behaviourOf(credits, today);
      const mark = markOf.get(customer.id);
      const credito = creditOf({
        marca: mark ? { suspendido: mark.suspendidoAt !== null, limite: mark.limite } : null,
        debts: credits,
        behaviour,
        deuda,
        reglas,
      });
      return {
        ...customer,
        deuda: deuda.toFixed(2),
        desde: dias[0],
        cantidad: debts.length,
        grado: behaviour.grado,
        porcentaje: behaviour.porcentaje,
        motivo: credito.motivo,
        disponible: credito.disponible?.toFixed(2) ?? null,
      };
    });
    rows.sort((x, y) => x.desde.localeCompare(y.desde) || x.nombre.localeCompare(y.nombre));
    return { total: sumBalances([...ventas, ...anteriores]).toFixed(2), reglas, clientes: rows };
  }

  async get(companyId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const customer = await db.cliente.findUnique({ where: { id } });
    if (!customer) {
      throw new NotFoundException('Cliente no encontrado');
    }
    const level = await this.calculateLevel(companyId, id);
    return { ...toCustomerView(customer), nivel: level };
  }

  /**
   * Phase 3 of the Loyalty roadmap: level computed on the fly from the real
   * history — a denormalized `nivel` field that could go stale is never
   * persisted (same criterion as InventoryService.consolidatedStock(), which
   * does not persist a total either). Counts Venta (estado 'CONFIRMADA', see
   * sales.service.ts — today it is the only state that exists, no
   * cancellation is implemented yet) + Pedido (estado 'CONFIRMADO')
   * associated to this customer.
   */
  async calculateLevel(companyId: string, customerId: string): Promise<LoyaltyLevel> {
    const db = this.prismaFactory.forCompany(companyId);
    const [confirmedSales, confirmedOrders] = await Promise.all([
      db.venta.count({ where: { clienteId: customerId, estado: 'CONFIRMADA' } }),
      db.pedido.count({ where: { clienteId: customerId, estado: 'CONFIRMADO' } }),
    ]);
    return levelOf(confirmedSales + confirmedOrders);
  }

  async create(companyId: string, dto: CreateCustomerDto, userId?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    if (dto.email) {
      await this.verifyEmailAvailable(companyId, dto.email);
    }
    // Explicit Prisma.ClienteUncheckedCreateInput: without this annotation,
    // through the generic type returned by companyScopeExtension, TypeScript
    // cannot resolve the Exact<XOR<...>> that Prisma requires for `create`
    // (same pattern as Proveedor/Producto).
    // The tenant comes only from companyId: any businessId, or the old name
    // empresaId (no column since T-12 fase 6b), that the caller slipped into
    // the DTO is dropped here (the HTTP ValidationPipe whitelist strips them too).
    const {
      empresaId: _empresaId,
      businessId: _businessId,
      ...fields
    } = dto as CreateCustomerDto & { empresaId?: unknown; businessId?: unknown };
    const data: Prisma.ClienteUncheckedCreateInput = {
      ...fields,
      ...receiverFields(fields),
      businessId: companyId,
    };
    return db.$transaction(async (tx) => {
      const created = await tx.cliente.create({ data });
      if (created.esMayorista) await this.auditWholesale(tx, companyId, userId, created, false);
      return toCustomerView(created);
    });
  }

  async update(companyId: string, id: string, dto: UpdateCustomerDto, userId?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const existing = await db.cliente.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Cliente no encontrado');
    }
    if (dto.email && dto.email !== existing.email) {
      await this.verifyEmailAvailable(companyId, dto.email, id);
    }
    return db.$transaction(async (tx) => {
      const updated = await tx.cliente.update({
        where: { id },
        data: { ...dto, ...receiverFields(dto, existing) },
      });
      if (updated.esMayorista !== existing.esMayorista) {
        await this.auditWholesale(tx, companyId, userId, updated, existing.esMayorista);
      }
      if (updated.activo !== existing.activo) {
        await recordAudit(tx, companyId, userId ?? null, {
          accion: updated.activo ? 'CLIENTE_REACTIVADO' : 'CLIENTE_BAJA',
          entidad: 'Cliente',
          entidadId: updated.id,
          antes: { nombre: existing.nombre, activo: existing.activo },
          despues: { nombre: updated.nombre, activo: updated.activo },
        });
      }
      return toCustomerView(updated);
    });
  }

  /** OR-B4-051: marking (or unmarking) a wholesale customer changes what they pay: audited. */
  private auditWholesale(
    tx: Parameters<
      Parameters<ReturnType<CompanyScopedPrismaService['forCompany']>['$transaction']>[0]
    >[0],
    companyId: string,
    userId: string | undefined,
    customer: { id: string; nombre: string; esMayorista: boolean },
    before: boolean,
  ) {
    return recordAudit(tx, companyId, userId ?? null, {
      accion: 'CLIENTE_MAYORISTA',
      entidad: 'Cliente',
      entidadId: customer.id,
      antes: { nombre: customer.nombre, esMayorista: before },
      despues: { nombre: customer.nombre, esMayorista: customer.esMayorista },
    });
  }

  /**
   * Cliente.email is @@unique([empresaId, email]) — checked here, before
   * create/update, to return an explicit 400 ('a customer with that email
   * already exists') instead of letting Postgres reject with a less clear
   * constraint error for whoever uses the panel.
   */
  private async verifyEmailAvailable(companyId: string, email: string, excludeId?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const existing = await db.cliente.findFirst({ where: { email } });
    if (existing && existing.id !== excludeId) {
      throw new BadRequestException(`Ya existe un cliente con el email ${email}`);
    }
  }
}
