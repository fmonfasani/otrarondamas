import { CashEvent, cashVariants } from './cash-event-log';
import { CashProcessService } from './cash-process.service';
import { OrderEvent } from './order-event-log';
import { OrderIntegrityService, Violation } from './order-integrity.service';

/**
 * Process Platform (audit addendum 2, A2.5 #1): what the read-only process check reports for
 * each Business. Only ids, states, counts and times: no names, no free text (a cancellation
 * reason may carry personal data, so the CSV leaves it out).
 */
export interface BusinessReport {
  empresaId: string;
  pedidos: number;
  eventos: number;
  violaciones: Record<string, number>;
  detalle: Violation[];
}

export async function businessReport(
  integrity: OrderIntegrityService,
  empresaId: string,
): Promise<{ report: BusinessReport; log: OrderEvent[] }> {
  const [violations, log] = await Promise.all([
    integrity.check(empresaId),
    integrity.eventLog(empresaId),
  ]);
  const violaciones: Record<string, number> = {};
  for (const v of violations) violaciones[v.invariant] = (violaciones[v.invariant] ?? 0) + 1;
  return {
    report: {
      empresaId,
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
export function eventLogCsv(rows: { empresaId: string; log: OrderEvent[] }[]): string {
  const lines = [CSV_HEADER];
  for (const { empresaId, log } of rows)
    for (const e of log)
      lines.push(
        [
          empresaId,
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
  empresaId: string,
): Promise<{ report: CashReport; log: CashEvent[] }> {
  const log = await cash.eventLog(empresaId);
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
export function cashEventLogCsv(rows: { empresaId: string; log: CashEvent[] }[]): string {
  const lines = [CASH_CSV_HEADER];
  for (const { empresaId, log } of rows)
    for (const e of log)
      lines.push(
        [empresaId, e.caseId, e.activity, e.at.toISOString(), e.actorId ?? '', e.source].join(','),
      );
  return lines.join('\n') + '\n';
}
