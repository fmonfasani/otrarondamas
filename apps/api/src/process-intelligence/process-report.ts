import { AttributionEvent, attributionAnalysis } from './attribution-event-log';
import { AttributionProcessService } from './attribution-process.service';
import { CashEvent, cashVariants } from './cash-event-log';
import { CashProcessService } from './cash-process.service';
import { CollaborationEvent } from './collaborations-event-log';
import { CollaborationsProcessService } from './collaborations-process.service';
import { SettlementEvent } from './settlements-event-log';
import { SettlementsProcessService } from './settlements-process.service';
import { OrderEvent } from './order-event-log';
import { SalesEvent, salesVariants } from './sales-event-log';
import { SalesProcessService } from './sales-process.service';
import { PaymentsEvent, paymentsVariants } from './payments-event-log';
import { PaymentsProcessService } from './payments-process.service';
import { PurchasesEvent, purchasesVariants } from './purchases-event-log';
import { PurchasesProcessService } from './purchases-process.service';
import { OrderIntegrityService, Violation } from './order-integrity.service';
import { NEGOCIO_REAL } from '../common/datos-de-prueba';

/**
 * Process Platform (audit addendum 2, A2.5 #1): what the read-only process check reports for
 * each Business. Only ids, states, counts and times: no names, no free text (a cancellation
 * reason may carry personal data, so the CSV leaves it out).
 */
export interface BusinessReport {
  businessId: string;
  pedidos: number;
  eventos: number;
  violaciones: Record<string, number>;
  detalle: Violation[];
}

export async function businessReport(
  integrity: OrderIntegrityService,
  businessId: string,
): Promise<{ report: BusinessReport; log: OrderEvent[] }> {
  const [violations, log] = await Promise.all([
    integrity.check(businessId),
    integrity.eventLog(businessId),
  ]);
  const violaciones: Record<string, number> = {};
  for (const v of violations) violaciones[v.invariant] = (violaciones[v.invariant] ?? 0) + 1;
  return {
    report: {
      businessId,
      pedidos: new Set(log.map((e) => e.caseId)).size,
      eventos: log.length,
      violaciones,
      detalle: violations,
    },
    log,
  };
}

const CSV_HEADER = 'empresa_id,case_id,activity,from_state,timestamp,actor_id,source';

/** The event log as CSV (one row per event), the format Process Mining tools import. */
export function eventLogCsv(rows: { businessId: string; log: OrderEvent[] }[]): string {
  const lines = [CSV_HEADER];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [
          businessId,
          e.caseId,
          e.activity,
          e.from ?? '',
          e.at.toISOString(),
          e.actorId ?? '',
          e.source,
        ].join(','),
      );
  return lines.join('\n') + '\n';
}

/** SSD-CASH-001 §28: the cash process of one Business — shifts, events and their variants. */
export interface CashReport {
  turnosCaja: number;
  eventosCaja: number;
  variantesCaja: { secuencia: string; turnos: number }[];
}

export async function cashReport(
  cash: CashProcessService,
  businessId: string,
): Promise<{ report: CashReport; log: CashEvent[] }> {
  const log = await cash.eventLog(businessId);
  const variantesCaja = [...cashVariants(log)]
    .map(([secuencia, turnos]) => ({ secuencia, turnos }))
    .sort((a, b) => b.turnos - a.turnos || a.secuencia.localeCompare(b.secuencia));
  return {
    report: {
      turnosCaja: new Set(log.map((e) => e.caseId)).size,
      eventosCaja: log.length,
      variantesCaja,
    },
    log,
  };
}

const CASH_CSV_HEADER = 'empresa_id,case_id,activity,timestamp,actor_id,source';

/** The cash event log as CSV, same shape as the order log (no amounts, no free text). */
export function cashEventLogCsv(rows: { businessId: string; log: CashEvent[] }[]): string {
  const lines = [CASH_CSV_HEADER];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [businessId, e.caseId, e.activity, e.at.toISOString(), e.actorId ?? '', e.source].join(','),
      );
  return lines.join('\n') + '\n';
}

/** SSD-SAL-001 / D-SAL-11: the sale process of one Business — sales, events and their variants. */
export interface SalesReport {
  ventas: number;
  eventosVentas: number;
  variantesVentas: { secuencia: string; ventas: number }[];
}

export async function salesReport(
  sales: SalesProcessService,
  businessId: string,
): Promise<{ report: SalesReport; log: SalesEvent[] }> {
  const log = await sales.eventLog(businessId);
  const variantesVentas = [...salesVariants(log)]
    .map(([secuencia, ventas]) => ({ secuencia, ventas }))
    .sort((a, b) => b.ventas - a.ventas || a.secuencia.localeCompare(b.secuencia));
  return {
    report: {
      ventas: new Set(log.map((e) => e.caseId)).size,
      eventosVentas: log.length,
      variantesVentas,
    },
    log,
  };
}

const SALES_CSV_HEADER = 'empresa_id,case_id,activity,detail,timestamp,actor_id,source';

/** The sale event log as CSV, same shape as the others (no amounts, no free text). */
export function salesEventLogCsv(rows: { businessId: string; log: SalesEvent[] }[]): string {
  const lines = [SALES_CSV_HEADER];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [
          businessId,
          e.caseId,
          e.activity,
          e.detail ?? '',
          e.at.toISOString(),
          e.actorId ?? '',
          e.source,
        ].join(','),
      );
  return lines.join('\n') + '\n';
}

/** SSD-PAY-001 / D-PAY-12: Payments of one Business � cases, events and their variants. */
export interface PaymentsReport {
  casosPagos: number;
  eventosPagos: number;
  variantesPagos: { secuencia: string; casos: number }[];
}

export async function paymentsReport(
  payments: PaymentsProcessService,
  businessId: string,
): Promise<{ report: PaymentsReport; log: PaymentsEvent[] }> {
  const log = await payments.eventLog(businessId);
  const variantesPagos = [...paymentsVariants(log)]
    .map(([secuencia, casos]) => ({ secuencia, casos }))
    .sort((a, b) => b.casos - a.casos || a.secuencia.localeCompare(b.secuencia));
  return {
    report: {
      casosPagos: new Set(log.map((e) => e.caseId)).size,
      eventosPagos: log.length,
      variantesPagos,
    },
    log,
  };
}

/** The Payments event log as CSV, same shape as the sales one (no amounts, no free text). */
export function paymentsEventLogCsv(rows: { businessId: string; log: PaymentsEvent[] }[]): string {
  return salesEventLogCsv(rows);
}

/** SSD-PROC-001 / D-PROC-16 (B): purchases of one Business — orders, events and their variants. */
export interface PurchasesReport {
  compras: number;
  eventosCompras: number;
  variantesCompras: { secuencia: string; compras: number }[];
}

export async function purchasesReport(
  purchases: PurchasesProcessService,
  businessId: string,
): Promise<{ report: PurchasesReport; log: PurchasesEvent[] }> {
  const log = await purchases.eventLog(businessId);
  const variantesCompras = [...purchasesVariants(log)]
    .map(([secuencia, compras]) => ({ secuencia, compras }))
    .sort((a, b) => b.compras - a.compras || a.secuencia.localeCompare(b.secuencia));
  return {
    report: {
      compras: new Set(log.map((e) => e.caseId)).size,
      eventosCompras: log.length,
      variantesCompras,
    },
    log,
  };
}

/** The purchase event log as CSV, same shape as the others (no amounts, no free text). */
export function purchasesEventLogCsv(
  rows: { businessId: string; log: PurchasesEvent[] }[],
): string {
  const lines = [SALES_CSV_HEADER];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [
          businessId,
          e.caseId,
          e.activity,
          e.detail ?? '',
          e.at.toISOString(),
          e.actorId ?? '',
          e.source,
        ].join(','),
      );
  return lines.join('\n') + '\n';
}

/** SSD-ATR-001 §28: Attribution of one Business — codes, sales with a code and what they became. */
export interface AttributionReport {
  atribucion: { codigos: number; eventos: number } & ReturnType<typeof attributionAnalysis>;
}

export async function attributionReport(
  attribution: AttributionProcessService,
  businessId: string,
): Promise<{ report: AttributionReport; log: AttributionEvent[] }> {
  const codes = await attribution.codeLog(businessId);
  const sales = await attribution.eventLog(businessId);
  return {
    report: {
      atribucion: {
        codigos: new Set(codes.map((e) => e.caseId)).size,
        eventos: codes.length + sales.length,
        ...attributionAnalysis(codes, sales),
      },
    },
    log: [...codes, ...sales],
  };
}

/** §28.B: the only log with amounts (what was attributed), and nobody's id. */
export function attributionEventLogCsv(
  rows: { businessId: string; log: AttributionEvent[] }[],
): string {
  const lines = ['empresa_id,case_id,activity,via,monto,timestamp,source'];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [
          businessId,
          e.caseId,
          e.activity,
          e.via ?? '',
          e.monto ?? '',
          e.at.toISOString(),
          e.source,
        ].join(','),
      );
  return lines.join('\n') + '\n';
}

/** SSD-COL-001 §28: Collaborations of one Business — agreements, how they go and how they end. */
export type CollaborationsReport = {
  colaboraciones: { acuerdos: number; eventos: number } & Omit<
    Awaited<ReturnType<CollaborationsProcessService['analysis']>>,
    'log'
  >;
};

export async function collaborationsReport(
  collaborations: CollaborationsProcessService,
  businessId: string,
): Promise<{ report: CollaborationsReport; log: CollaborationEvent[] }> {
  const { log, ...analysis } = await collaborations.analysis(businessId);
  return {
    report: {
      colaboraciones: {
        acuerdos: new Set(log.map((e) => e.caseId)).size,
        eventos: log.length,
        ...analysis,
      },
    },
    log,
  };
}

/** §28: who acted is the party (business, creator, platform or the system), never the person. */
export function collaborationsEventLogCsv(
  rows: { businessId: string; log: CollaborationEvent[] }[],
): string {
  const lines = ['empresa_id,case_id,campaign_id,activity,entity_id,actor,timestamp,source'];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [
          businessId,
          e.caseId,
          e.campaignId,
          e.activity,
          e.entityId,
          e.actor,
          e.at.toISOString(),
          e.source,
        ].join(','),
      );
  return lines.join('\n') + '\n';
}

/** SSD-STL-001 §28: one Business's accounts with creators — how long until they are settled, and how. */
export type SettlementsReport = {
  liquidaciones: { cuentas: number; eventos: number } & Omit<
    Awaited<ReturnType<SettlementsProcessService['analysis']>>,
    'log'
  >;
};

export async function settlementsReport(
  settlements: SettlementsProcessService,
  businessId: string,
): Promise<{ report: SettlementsReport; log: SettlementEvent[] }> {
  const { log, ...analysis } = await settlements.analysis(businessId);
  return {
    report: {
      liquidaciones: {
        cuentas: new Set(log.map((e) => e.caseId)).size,
        eventos: log.length,
        ...analysis,
      },
    },
    log,
  };
}

/** §28.G: no amounts, bank details or buyers. */
export function settlementsEventLogCsv(
  rows: { businessId: string; log: SettlementEvent[] }[],
): string {
  const lines = ['empresa_id,case_id,activity,actor,timestamp,source'];
  for (const { businessId, log } of rows)
    for (const e of log)
      lines.push(
        [businessId, e.caseId, e.activity, e.actor, e.at.toISOString(), e.source].join(','),
      );
  return lines.join('\n') + '\n';
}

/**
 * The Businesses the process check reads, in a stable order. Owner 2026-12-30 («Filtrarlos
 * ahora»): the test Businesses (configuracion.datosDePrueba) stay out of Process Intelligence.
 */
export function businessesToCheck(prisma: {
  empresa: { findMany(args: object): Promise<Array<{ id: string }>> };
}) {
  return prisma.empresa.findMany({
    where: NEGOCIO_REAL,
    select: { id: true },
    orderBy: { id: 'asc' },
  });
}
