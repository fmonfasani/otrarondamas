import { randomUUID } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AttributionPersonReader } from '../attribution/attribution-person.reader';
import { CollaborationReader } from '../collaborations/collaboration.reader';
import { conflict, toDate } from '../collaborations/collaboration-rules';
import { serializable, type Tx } from '../collaborations/collaboration-tx';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PersonScopedPrismaService } from '../prisma/person-scoped-prisma.service';
import { addLine, audit, carry, closeMonth } from './settlement-ledger';
import { SettlementNoticeService } from './settlement-notice.service';
import { assertNoBankData, assertPastDay, dayOf, lastDay, monthOf } from './settlement-rules';
import {
  ACCOUNT,
  accountView,
  DETAIL,
  type DetailRow,
  linesView,
  paymentsView,
} from './settlement-view';
import { SettlementReader } from './settlement.reader';
import type { AdjustDto, ListSettlementsDto, PaymentDto } from './settlements.dto';

const ZERO = new Prisma.Decimal(0);
const NEWEST = [{ anio: 'desc' }, { mes: 'desc' }, { id: 'asc' }] as const;
const notFound = () =>
  new NotFoundException({
    code: 'LIQUIDACION_NO_ENCONTRADA',
    message: 'No encontramos esa cuenta.',
  });
/** Without a year: this one, and whatever is still unsettled from before. In January, December is there. */
const inYear = (year: number | undefined, current: number): Prisma.SettlementWhereInput =>
  year === undefined
    ? {
        OR: [
          { anio: current },
          { anio: { lt: current }, estado: { in: ['A_PAGAR', 'PAGADA_INFORMADA', 'EN_DISPUTA'] } },
        ],
      }
    : { anio: year };
const sumOf = (rows: readonly { monto: Prisma.Decimal }[]) =>
  rows.reduce((sum, r) => sum.plus(r.monto), ZERO);

/**
 * SSD-STL-001 — what a business owes each creator, and what each of them says about it. It only keeps
 * the account (BR-STL-001, D-RED-02 A): nothing here charges, pays or touches the cash register. The
 * creator's answers are written inside the business, once the account is known to be theirs.
 */
@Injectable()
export class SettlementsService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly persons: PersonScopedPrismaService,
    private readonly reader: SettlementReader,
    private readonly people: AttributionPersonReader,
    private readonly collaborations: CollaborationReader,
    private readonly notices: SettlementNoticeService,
  ) {}

  /** STL-V01. The summary is of every account in those years, whatever the list is filtered by. */
  async list(businessId: string, dto: ListSettlementsDto) {
    const current = monthOf(dayOf(new Date())).anio;
    const all = await this.prismaFactory.forCompany(businessId).settlement.findMany({
      where: inYear(dto.anio, current),
      select: ACCOUNT,
      orderBy: [...NEWEST],
    });
    const shown = all.filter(
      (s) => (!dto.mes || s.mes === dto.mes) && (!dto.estado || s.estado === dto.estado),
    );
    const aliases = await this.people.aliasesOf([...new Set(shown.map((s) => s.creadorUserId))]);
    const sum = (estado: string, of: 'total' | 'pagadoMonto') =>
      all
        .filter((s) => s.estado === estado)
        .reduce((total, s) => total.plus(s[of]), ZERO)
        .toFixed(2);
    return {
      anio: dto.anio ?? current,
      resumen: {
        aPagar: sum('A_PAGAR', 'total'),
        sinConfirmar: sum('PAGADA_INFORMADA', 'pagadoMonto'),
        enDisputa: sum('EN_DISPUTA', 'total'),
        confirmado: sum('PAGADA_CONFIRMADA', 'pagadoMonto'),
      },
      items: shown.map((s) => ({
        ...accountView(s),
        alias: aliases.get(s.creadorUserId) ?? null,
      })),
    };
  }

  /** STL-V02. */
  async detail(businessId: string, id: string) {
    const row = await this.prismaFactory
      .forCompany(businessId)
      .settlement.findFirst({ where: { id }, select: DETAIL });
    if (!row) throw notFound();
    const aliases = await this.people.aliasesOf([row.creadorUserId]);
    return { ...(await this.view(row)), alias: aliases.get(row.creadorUserId) ?? null };
  }

  /** STL-V03: a creator's accounts of a year, in every business. */
  async mine(creadorUserId: string, year?: number) {
    const current = monthOf(dayOf(new Date())).anio;
    const rows = await this.persons.forPerson(creadorUserId).settlement.findMany({
      where: { creadorUserId, ...inYear(year, current) },
      select: ACCOUNT,
      orderBy: [...NEWEST],
    });
    const names = await this.reader.businessesOf(creadorUserId, [
      ...new Set(rows.map((r) => r.businessId)),
    ]);
    return {
      anio: year ?? current,
      items: rows.map((r) => ({
        ...accountView(r),
        businessId: r.businessId,
        comercio: names.get(r.businessId) ?? null,
      })),
    };
  }

  /** STL-V04: the same lines the business sees. */
  async mineOne(creadorUserId: string, businessId: string, id: string) {
    const row = await this.persons.forPerson(creadorUserId).settlement.findFirst({
      where: { id, businessId, creadorUserId },
      select: DETAIL,
    });
    if (!row) throw notFound();
    const names = await this.reader.businessesOf(creadorUserId, [businessId]);
    return { ...(await this.view(row)), businessId, comercio: names.get(businessId) ?? null };
  }

  private async view(row: DetailRow) {
    const agreements = row.SettlementLine.flatMap((l) => l.agreementId ?? []);
    const names = await this.collaborations.campaignsOf(row.creadorUserId, [
      ...new Set(agreements),
    ]);
    return {
      ...accountView(row),
      lineas: linesView(row.SettlementLine, names),
      pagos: paymentsView(row.SettlementPayment),
    };
  }

  /**
   * CU-STL-05, BR-STL-007. In a month that closed nothing changes (BR-STL-005): it goes to the
   * current one, and that is the account answered.
   */
  async adjust(businessId: string, usuarioId: string, id: string, { monto, motivo }: AdjustDto) {
    assertNoBankData(motivo);
    const today = dayOf(new Date());
    const where = await this.change(businessId, id, async (tx, s) => {
      const last = lastDay(s);
      const fecha = s.estado === 'ABIERTA' && last < today ? last : today;
      const line = {
        tipo: 'AJUSTE',
        origenClave: `ADJ:${randomUUID()}`,
        fecha,
        monto: new Prisma.Decimal(monto),
        motivo,
      } as const;
      const target = (await addLine(tx, s, line, today)) ?? id;
      await audit(tx, businessId, usuarioId, target, 'LIQUIDACION_AJUSTE', { monto }, motivo);
      return target;
    });
    return this.detail(businessId, where);
  }

  /** §21.2: an adjustment of its own, while the month is open. It stays in sight, annulled. */
  async annul(businessId: string, usuarioId: string, id: string, lineId: string) {
    await this.change(businessId, id, async (tx, s) => {
      const line = s.SettlementLine.find((l) => l.id === lineId && l.tipo === 'AJUSTE');
      if (!line?.monto) throw notFound();
      if (s.estado !== 'ABIERTA') {
        throw conflict(
          'LIQUIDACION_CERRADA',
          'Ese mes ya cerró. Agregá otro ajuste para corregir.',
        );
      }
      if (line.estado === 'ANULADA') return;
      await tx.settlementLine.updateMany({ where: { id: lineId }, data: { estado: 'ANULADA' } });
      await tx.settlement.updateMany({
        where: { id },
        data: { total: { decrement: line.monto } },
      });
      await audit(tx, businessId, usuarioId, id, 'LIQUIDACION_AJUSTE_ANULADO', {
        monto: line.monto.toFixed(2),
      });
    });
    return this.detail(businessId, id);
  }

  /** CU-STL-01: the amount of a fee «a convenir». Once: afterwards it is changed with an adjustment. */
  async price(businessId: string, usuarioId: string, id: string, lineId: string, monto: string) {
    const today = dayOf(new Date());
    await this.change(businessId, id, async (tx, s) => {
      const line = s.SettlementLine.find((l) => l.id === lineId && l.tipo === 'FIJO');
      if (!line) throw notFound();
      if (line.monto !== null) {
        throw conflict('MONTO_YA_CARGADO', 'Ese monto ya está cargado. Corregilo con un ajuste.');
      }
      const amount = new Prisma.Decimal(monto);
      await tx.settlementLine.updateMany({ where: { id: lineId }, data: { monto: amount } });
      await tx.settlement.updateMany({
        where: { id },
        data: { total: { increment: amount } },
      });
      await audit(tx, businessId, usuarioId, id, 'LIQUIDACION_MONTO_CARGADO', { monto });
      // A month that closed waiting for it is settled now: there may be nothing to pay after all.
      if (s.estado === 'A_PAGAR') {
        await closeMonth(tx, { ...s, total: s.total.plus(amount) }, today);
      }
    });
    return this.detail(businessId, id);
  }

  /** CU-STL-03, BR-STL-009: the business says it paid, outside Wapsell. */
  async pay(businessId: string, usuarioId: string, id: string, dto: PaymentDto) {
    assertPastDay(dto.fecha, dayOf(new Date()));
    assertNoBankData(dto.referencia, dto.comprobanteCreador);
    await this.change(businessId, id, async (tx, s) => {
      if (s.estado === 'ABIERTA') {
        throw conflict('LIQUIDACION_ABIERTA', 'El mes todavía no cerró.');
      }
      if (s.estado === 'SIN_PAGO' || s.estado === 'PAGADA_CONFIRMADA') {
        throw conflict('NADA_A_PAGAR', 'Esta cuenta no tiene nada pendiente de pago.');
      }
      if (s.SettlementLine.some((l) => l.monto === null)) {
        throw conflict('FALTA_MONTO', 'Falta cargar el monto de un honorario a convenir.');
      }
      if (s.estado === 'PAGADA_INFORMADA' && s.pagadoMonto.gte(s.total)) {
        throw conflict(
          'PAGO_YA_INFORMADO',
          'Ya informaste el pago. Falta que el creador confirme.',
        );
      }
      await tx.settlementPayment.create({
        data: {
          businessId,
          settlementId: id,
          fecha: toDate(dto.fecha),
          monto: dto.monto,
          referencia: dto.referencia || null,
          comprobanteCreador: dto.comprobanteCreador || null,
        },
      });
      await tx.settlement.updateMany({
        where: { id },
        data: { estado: 'PAGADA_INFORMADA', pagadoMonto: s.pagadoMonto.plus(dto.monto) },
      });
      await audit(tx, businessId, usuarioId, id, 'LIQUIDACION_PAGO_INFORMADO', {
        monto: dto.monto,
        fecha: dto.fecha,
      });
    });
    void this.notices.tell(businessId, id, 'PAGO_INFORMADO');
    return this.detail(businessId, id);
  }

  /** CU-STL-04. What was paid over or under goes on to the next month. */
  async confirm(creadorUserId: string, businessId: string, id: string) {
    await this.assertMine(creadorUserId, businessId, id);
    const now = new Date();
    const answered = await this.change(businessId, id, async (tx, s) => {
      if (s.estado === 'PAGADA_CONFIRMADA') return false;
      const arrived = this.answerable(s);
      await tx.settlementPayment.updateMany({
        where: { id: { in: arrived.map((p) => p.id) } },
        data: { confirmadoAt: now },
      });
      const paid = sumOf(arrived);
      await tx.settlement.updateMany({
        where: { id },
        data: { estado: 'PAGADA_CONFIRMADA', pagadoMonto: paid },
      });
      const left = s.total.minus(paid);
      if (!left.isZero()) await carry(tx, s, left, dayOf(now));
      await audit(tx, businessId, null, id, 'LIQUIDACION_CONFIRMADA', {
        pagado: paid.toFixed(2),
        saldo: left.toFixed(2),
      });
      return true;
    });
    if (answered) void this.notices.tell(businessId, id, 'CONFIRMADO');
    return this.mineOne(creadorUserId, businessId, id);
  }

  /** D-STL-04 A: it did not arrive. Nobody decides who is right; they talk it over in their chat. */
  async notReceived(creadorUserId: string, businessId: string, id: string, motivo: string) {
    assertNoBankData(motivo);
    await this.assertMine(creadorUserId, businessId, id);
    const answered = await this.change(businessId, id, async (tx, s) => {
      if (s.estado === 'EN_DISPUTA') return false;
      const missing = this.answerable(s);
      await tx.settlementPayment.updateMany({
        where: { id: { in: missing.map((p) => p.id) } },
        data: { noRecibidoAt: new Date(), noRecibidoMotivo: motivo },
      });
      await tx.settlement.updateMany({
        where: { id },
        data: { estado: 'EN_DISPUTA', pagadoMonto: 0 },
      });
      await audit(tx, businessId, null, id, 'LIQUIDACION_NO_RECIBIDA', undefined, motivo);
      return true;
    });
    if (answered) void this.notices.tell(businessId, id, 'NO_RECIBIDO');
    return this.mineOne(creadorUserId, businessId, id);
  }

  /**
   * The payments the creator's answer is about: the ones told and not answered or, in a dispute, the
   * last ones they said had not arrived. One replaced by a later payment stays as not received.
   */
  private answerable({ estado, SettlementPayment: payments }: DetailRow) {
    if (estado === 'PAGADA_INFORMADA') return payments.filter((p) => !p.noRecibidoAt);
    if (estado === 'EN_DISPUTA') {
      const last = Math.max(...payments.map((p) => p.noRecibidoAt?.getTime() ?? 0));
      return payments.filter((p) => p.noRecibidoAt?.getTime() === last);
    }
    throw conflict('SIN_PAGO_INFORMADO', 'El comercio todavía no informó el pago.');
  }

  /** R-RED-008: only what belongs to this creator; otherwise a 404. */
  private async assertMine(creadorUserId: string, businessId: string, id: string) {
    const mine = await this.persons
      .forPerson(creadorUserId)
      .settlement.count({ where: { id, businessId, creadorUserId } });
    if (!mine) throw notFound();
  }

  /** One change of an account, as if nobody else were writing in it (§30). */
  private change<T>(businessId: string, id: string, run: (tx: Tx, s: DetailRow) => Promise<T>) {
    return serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      const row = await tx.settlement.findFirst({ where: { id }, select: DETAIL });
      if (!row) throw notFound();
      return run(tx, row);
    });
  }
}
