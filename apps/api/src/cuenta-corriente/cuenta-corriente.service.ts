import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { lockOpenRegisterForCash } from '../cash-register/cash-lock';
import { CustomersService } from '../customers/customers.service';
import { statementOf } from '../customers/credit-rules';
import {
  creditSettings,
  creditSettingsOf,
  creditStateOf,
  lockCustomer,
} from '../customers/credit-state';
import { dayInArgentina, openDebts, sumBalances } from '../customers/open-debts';
import { acrossBranches } from '../branches/branch-scope';
import { planState, type PlanFrequency } from '../customers/payment-plan';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { assertCardCoupon, SalesService } from '../sales/sales.service';
import type {
  CollectDebtDto,
  CreatePlanDto,
  CreatePriorDebtDto,
  CreditSettingsDto,
  SetCreditDto,
  VoidPriorDebtDto,
} from './dto/cuenta-corriente.dto';

type Db = ReturnType<CompanyScopedPrismaService['forCompany']>;
type Tx = Parameters<Parameters<Db['$transaction']>[0]>[0];
type Part = {
  kind: 'venta' | 'anterior';
  id: string;
  numero: number | null;
  monto: Prisma.Decimal;
};

const planOf = (row: {
  total: Prisma.Decimal;
  cuotas: number;
  frecuencia: string;
  primerVencimiento: Date;
}) => ({
  total: row.total,
  cuotas: row.cuotas,
  frecuencia: row.frecuencia as PlanFrequency,
  primerVencimiento: row.primerVencimiento.toISOString().slice(0, 10),
});

/**
 * OR-B4-081 — the customers' current account. There is no balance stored: what is owed is always
 * the sales left unpaid plus the prior debts (open-debts.ts). A collection goes to the oldest debt
 * first; what belongs to a sale is a normal payment of that sale, so cash, reports and the sale
 * itself see it as any other.
 */
@Injectable()
export class CuentaCorrienteService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly customers: CustomersService,
    private readonly sales: SalesService,
  ) {}

  debtors(companyId: string) {
    return this.customers.debtors(companyId);
  }

  /** OR-B4-082: the whole account of one customer. */
  async account(companyId: string, customerId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const cliente = await db.cliente.findFirst({
      where: { id: customerId },
      select: { id: true, nombre: true, telefono: true },
    });
    if (!cliente) throw new NotFoundException('Cliente no encontrado');
    const [state, plan] = await Promise.all([
      creditStateOf(db, companyId, customerId),
      db.acuerdoPago.findFirst({
        where: { clienteId: customerId, anuladoAt: null },
        orderBy: { createdAt: 'desc' },
      }),
    ]);
    const { behaviour, credito, marca } = state;
    const paidSince = plan
      ? state.debts
          .flatMap(({ cobros }) => cobros)
          .filter(({ at }) => at >= plan.createdAt)
          .reduce((total, { monto }) => total.plus(monto), new Prisma.Decimal(0))
      : null;
    return {
      cliente,
      deuda: state.deuda.toFixed(2),
      comportamiento: {
        grado: behaviour.grado,
        llevado: behaviour.llevado.toFixed(2),
        pagado: behaviour.pagado.toFixed(2),
        porcentaje: behaviour.porcentaje,
        pagos: behaviour.pagos,
        promedio: behaviour.promedio.toFixed(2),
        dias: behaviour.dias,
      },
      credito: {
        motivo: credito.motivo,
        tope: credito.tope?.toFixed(2) ?? null,
        disponible: credito.disponible?.toFixed(2) ?? null,
        aplica: credito.aplica,
      },
      marca: {
        suspendido: Boolean(marca?.suspendidoAt),
        limite: marca?.limite?.toFixed(2) ?? null,
        motivo: marca?.motivo ?? null,
      },
      acuerdo:
        plan && paidSince
          ? {
              id: plan.id,
              total: plan.total.toFixed(2),
              frecuencia: plan.frecuencia,
              nota: plan.nota,
              ...planState(planOf(plan), paidSince, dayInArgentina(new Date())),
            }
          : null,
      reglas: state.reglas,
      movimientos: statementOf(state.debts),
    };
  }

  settings(companyId: string) {
    return creditSettings(this.prismaFactory.forCompany(companyId), companyId);
  }

  /** Whether the automatic rules stop a sale; kept in configuracion.cuentaCorriente, audited. */
  updateSettings(companyId: string, dto: CreditSettingsDto, userId: string) {
    return this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      const antes = creditSettingsOf(business.configuracion);
      const despues = { reglas: dto.reglas };
      const current = (business.configuracion ?? {}) as Record<string, unknown>;
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: { ...current, cuentaCorriente: despues } as Prisma.InputJsonValue },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'FIADO_REGLAS',
        entidad: 'Empresa',
        entidadId: companyId,
        antes,
        despues,
      });
      return despues;
    });
  }

  /** What the Owner decides for one customer: suspended, or the most they may owe. */
  async setCredit(companyId: string, customerId: string, dto: SetCreditDto, userId: string) {
    const motivo = dto.motivo?.trim() || null;
    if (dto.suspendido && (motivo?.length ?? 0) < 3) {
      throw new BadRequestException('MOTIVO_REQUERIDO');
    }
    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await lockCustomer(tx, companyId, customerId);
      const before = await tx.creditoCliente.findFirst({ where: { clienteId: customerId } });
      const data = {
        usuarioId: userId,
        limite: dto.limite === null ? null : new Prisma.Decimal(dto.limite),
        suspendidoAt: dto.suspendido ? (before?.suspendidoAt ?? new Date()) : null,
        motivo,
      };
      if (before) await tx.creditoCliente.update({ where: { id: before.id }, data });
      else {
        await tx.creditoCliente.create({
          data: { ...data, businessId: companyId, clienteId: customerId },
        });
      }
      const seen = (row: { limite: Prisma.Decimal | null; suspendidoAt: Date | null } | null) => ({
        limite: row?.limite?.toString() ?? null,
        suspendido: Boolean(row?.suspendidoAt),
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'FIADO_CLIENTE',
        entidad: 'Cliente',
        entidadId: customerId,
        antes: seen(before),
        despues: { ...seen(data), motivo },
      });
    });
    return this.account(companyId, customerId);
  }

  /** Paying what is owed in installments. It moves no money; one in force per customer. */
  async addPlan(companyId: string, customerId: string, dto: CreatePlanDto, userId: string) {
    const first = new Date(`${dto.primerVencimiento}T00:00:00.000Z`);
    if (
      Number.isNaN(first.getTime()) ||
      first.toISOString().slice(0, 10) !== dto.primerVencimiento
    ) {
      throw new BadRequestException('FECHA_INVALIDA');
    }
    if (dto.primerVencimiento < dayInArgentina(new Date())) {
      throw new BadRequestException('FECHA_PASADA');
    }
    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await lockCustomer(tx, companyId, customerId);
      const state = await creditStateOf(tx, companyId, customerId);
      const total = new Prisma.Decimal(dto.total);
      if (total.greaterThan(state.deuda)) throw new BadRequestException('ACUERDO_EXCEDE_DEUDA');
      const inForce = await tx.acuerdoPago.findFirst({
        where: { clienteId: customerId, anuladoAt: null },
        orderBy: { createdAt: 'desc' },
      });
      if (inForce) {
        const paid = state.debts
          .flatMap(({ cobros }) => cobros)
          .filter(({ at }) => at >= inForce.createdAt)
          .reduce((sum, { monto }) => sum.plus(monto), new Prisma.Decimal(0));
        if (paid.lessThan(inForce.total)) throw new ConflictException('ACUERDO_VIGENTE');
      }
      const plan = await tx.acuerdoPago.create({
        data: {
          businessId: companyId,
          clienteId: customerId,
          usuarioId: userId,
          total,
          cuotas: dto.cuotas,
          frecuencia: dto.frecuencia,
          primerVencimiento: first,
          nota: dto.nota?.trim() || null,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'ACUERDO_PAGO_ANOTADO',
        entidad: 'AcuerdoPago',
        entidadId: plan.id,
        despues: {
          clienteId: customerId,
          total: total.toString(),
          cuotas: dto.cuotas,
          frecuencia: dto.frecuencia,
          primerVencimiento: dto.primerVencimiento,
        },
      });
    });
    return this.account(companyId, customerId);
  }

  async voidPlan(
    companyId: string,
    customerId: string,
    planId: string,
    dto: VoidPriorDebtDto,
    userId: string,
  ) {
    const reason = dto.motivo.trim();
    if (reason.length < 3) throw new BadRequestException('MOTIVO_REQUERIDO');
    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await lockCustomer(tx, companyId, customerId);
      const plan = await tx.acuerdoPago.findFirst({ where: { id: planId, clienteId: customerId } });
      if (!plan) throw new NotFoundException('ACUERDO_NO_ENCONTRADO');
      if (plan.anuladoAt) throw new ConflictException('ACUERDO_ANULADO');
      await tx.acuerdoPago.update({
        where: { id: planId },
        data: { anuladoAt: new Date(), anuladoPorId: userId, motivoAnulacion: reason },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'ACUERDO_PAGO_ANULADO',
        entidad: 'AcuerdoPago',
        entidadId: planId,
        antes: { clienteId: customerId, total: plan.total.toString() },
        despues: { motivo: reason },
      });
    });
    return this.account(companyId, customerId);
  }

  async addPriorDebt(
    companyId: string,
    customerId: string,
    dto: CreatePriorDebtDto,
    userId: string,
  ) {
    const today = dayInArgentina(new Date());
    const day = dto.fecha ?? today;
    const date = new Date(`${day}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
      throw new BadRequestException('FECHA_INVALIDA');
    }
    if (day > today) throw new BadRequestException('FECHA_FUTURA');

    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await lockCustomer(tx, companyId, customerId);
      if (dto.idempotencyKey) {
        const first = await tx.deudaAnterior.findFirst({
          where: { idempotencyKey: dto.idempotencyKey },
        });
        if (first && first.clienteId !== customerId) {
          throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
        }
        if (first) return;
      }
      const debt = await tx.deudaAnterior.create({
        data: {
          businessId: companyId,
          clienteId: customerId,
          usuarioId: userId,
          monto: new Prisma.Decimal(dto.monto),
          fecha: date,
          nota: dto.nota?.trim() || null,
          idempotencyKey: dto.idempotencyKey ?? null,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'DEUDA_ANTERIOR_ANOTADA',
        entidad: 'DeudaAnterior',
        entidadId: debt.id,
        despues: { clienteId: customerId, monto: debt.monto.toString(), fecha: day },
      });
    });
    return this.customers.debtOf(companyId, customerId);
  }

  async voidPriorDebt(
    companyId: string,
    customerId: string,
    debtId: string,
    dto: VoidPriorDebtDto,
    userId: string,
  ) {
    const reason = dto.motivo.trim();
    if (reason.length < 3) throw new BadRequestException('MOTIVO_REQUERIDO');
    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await lockCustomer(tx, companyId, customerId);
      const debt = await tx.deudaAnterior.findFirst({
        where: { id: debtId, clienteId: customerId },
        include: { Cobros: { select: { id: true }, take: 1 } },
      });
      if (!debt) throw new NotFoundException('DEUDA_NO_ENCONTRADA');
      if (debt.anuladaAt) throw new ConflictException('DEUDA_ANULADA');
      if (debt.Cobros.length > 0) throw new ConflictException('DEUDA_CON_COBROS');
      await tx.deudaAnterior.update({
        where: { id: debtId },
        data: { anuladaAt: new Date(), anuladaPorId: userId, motivoAnulacion: reason },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'DEUDA_ANTERIOR_ANULADA',
        entidad: 'DeudaAnterior',
        entidadId: debtId,
        antes: { clienteId: customerId, monto: debt.monto.toString() },
        despues: { motivo: reason },
      });
    });
    return this.customers.debtOf(companyId, customerId);
  }

  /** The customer pays all or part of what they owe, by one method: the oldest debt first. */
  async collect(companyId: string, customerId: string, dto: CollectDebtDto, userId: string) {
    assertCardCoupon(dto);
    const amount = new Prisma.Decimal(dto.monto);
    const received =
      dto.medio === 'efectivo' && dto.montoRecibido !== undefined
        ? new Prisma.Decimal(dto.montoRecibido)
        : null;
    if (received?.lessThan(amount)) throw new BadRequestException('MONTO_RECIBIDO_INSUFICIENTE');
    // Every part of this collection carries this prefix, so a retry finds them.
    const prefix = `cc:${dto.idempotencyKey ?? randomUUID()}:`;

    const collected = await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      // One collection at a time per customer; then every sale, as POST /ventas/:id/pagos does, so
      // no payment nor void slips in between the balance read below and the payments written.
      await lockCustomer(tx, companyId, customerId);
      const replay = await this.replayOf(tx, customerId, prefix);
      if (replay) return replay;
      await tx.$queryRaw`SELECT "id" FROM "Venta" WHERE "businessId" = ${companyId} AND "clienteId" = ${customerId} AND "estado" = 'CONFIRMADA' ORDER BY "id" FOR UPDATE`;

      const parts = await this.partsFor(tx, customerId, amount, dto.medio);
      for (const [index, part] of parts.entries()) {
        const key = `${prefix}${index}`;
        if (part.kind === 'venta') {
          await this.sales.writePayment(
            tx,
            part.numero,
            part.id,
            {
              medio: dto.medio,
              monto: part.monto.toNumber(),
              referencia: dto.referencia,
              idempotencyKey: key,
            },
            companyId,
            userId,
            part.monto,
          );
        } else {
          await this.writePriorDebtCollection(tx, companyId, userId, part, dto, key);
        }
      }
      await recordAudit(tx, companyId, userId, {
        accion: 'DEUDA_COBRADA',
        entidad: 'Cliente',
        entidadId: customerId,
        despues: {
          monto: amount.toString(),
          medio: dto.medio,
          montoRecibido: received?.toString() ?? null,
          partes: parts.map((part) => ({
            tipo: part.kind,
            id: part.id,
            monto: part.monto.toString(),
          })),
        },
      });
      return amount;
    });

    const account = await this.customers.debtOf(companyId, customerId);
    return {
      cobrado: collected.toFixed(2),
      vuelto: received ? received.minus(collected).toFixed(2) : null,
      cuenta: account,
    };
  }

  /** What was already collected with this key, or null. */
  private async replayOf(tx: Tx, customerId: string, prefix: string) {
    const where = { idempotencyKey: { startsWith: prefix } };
    // SSD-SUC-001: the debt is the business's, so a collection may pay sales of any branch.
    const [payments, prior] = await acrossBranches(() =>
      Promise.all([
        tx.pago.findMany({
          where,
          select: { monto: true, Venta: { select: { clienteId: true } } },
        }),
        tx.cobroDeudaAnterior.findMany({
          where,
          select: { monto: true, DeudaAnterior: { select: { clienteId: true } } },
        }),
      ]),
    );
    const parts = [
      ...payments.map((p) => ({ saldo: p.monto, clienteId: p.Venta?.clienteId })),
      ...prior.map((p) => ({ saldo: p.monto, clienteId: p.DeudaAnterior.clienteId })),
    ];
    if (parts.length === 0) return null;
    if (parts.some((part) => part.clienteId !== customerId)) {
      throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
    }
    return sumBalances(parts);
  }

  /** Splits the amount over the open debts, oldest first. */
  private async partsFor(
    tx: Tx,
    customerId: string,
    amount: Prisma.Decimal,
    medio: string,
  ): Promise<Part[]> {
    const { ventas, anteriores } = await openDebts(tx, { clienteId: customerId });
    if (amount.greaterThan(sumBalances([...ventas, ...anteriores]))) {
      throw new BadRequestException('PAGO_EXCEDE_SALDO');
    }
    const open = [
      ...anteriores.map((d) => ({ ...d, kind: 'anterior' as const, numero: null })),
      // OR-B4-051 rule 1: a sale priced for one method is only paid with that method.
      ...ventas
        .filter((v) => !v.medioPagoDescuento || v.medioPagoDescuento === medio)
        .map((v) => ({ ...v, kind: 'venta' as const })),
    ].sort((a, b) => a.dia.localeCompare(b.dia));

    let left = amount;
    const parts: Part[] = [];
    for (const debt of open) {
      if (left.lessThanOrEqualTo(0)) break;
      const monto = Prisma.Decimal.min(left, debt.saldo);
      parts.push({ kind: debt.kind, id: debt.id, numero: debt.numero, monto });
      left = left.minus(monto);
    }
    if (left.greaterThan(0)) throw new ConflictException('MEDIO_PAGO_DEL_DESCUENTO');
    return parts;
  }

  /** D-CASH-09: in cash it enters the open register as «DeudaCobro», apart from the sales. */
  private async writePriorDebtCollection(
    tx: Tx,
    companyId: string,
    userId: string,
    part: Part,
    dto: CollectDebtDto,
    key: string,
  ) {
    const row = await tx.cobroDeudaAnterior.create({
      data: {
        businessId: companyId,
        deudaAnteriorId: part.id,
        usuarioId: userId,
        monto: part.monto,
        medio: dto.medio,
        referencia: dto.referencia ?? null,
        idempotencyKey: key,
      },
    });
    if (dto.medio !== 'efectivo') return;
    const register = await lockOpenRegisterForCash(tx, companyId);
    if (!register) throw new ConflictException('CAJA_CERRADA');
    await tx.movimientoCaja.create({
      data: {
        businessId: companyId,
        cajaId: register.cajaId,
        aperturaCajaId: register.aperturaCajaId,
        usuarioId: userId,
        tipo: 'DeudaCobro',
        monto: part.monto,
        descripcion: 'Cobro en efectivo de una deuda anterior',
        referenciaId: row.id,
      },
    });
  }
}
