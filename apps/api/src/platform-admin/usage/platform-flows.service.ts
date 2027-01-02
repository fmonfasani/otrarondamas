import { Injectable } from '@nestjs/common';
import {
  ATTRIBUTION_ACTIVITIES,
  CODE_ACTIVITIES,
} from '../../process-intelligence/attribution-event-log';
import { AttributionProcessService } from '../../process-intelligence/attribution-process.service';
import { CashProcessService } from '../../process-intelligence/cash-process.service';
import { CASH_ACTIVITIES } from '../../process-intelligence/cash-event-log';
import { COLLABORATION_ACTIVITIES } from '../../process-intelligence/collaborations-event-log';
import { CollaborationsProcessService } from '../../process-intelligence/collaborations-process.service';
import { OrderIntegrityService } from '../../process-intelligence/order-integrity.service';
import { PurchasesProcessService } from '../../process-intelligence/purchases-process.service';
import { PURCHASES_ACTIVITIES } from '../../process-intelligence/purchases-event-log';
import { SalesProcessService } from '../../process-intelligence/sales-process.service';
import { SALES_ACTIVITIES } from '../../process-intelligence/sales-event-log';
import { SETTLEMENT_ACTIVITIES } from '../../process-intelligence/settlements-event-log';
import { SettlementsProcessService } from '../../process-intelligence/settlements-process.service';
import { PlatformUsageService, windowOf } from './platform-usage.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/** One event of any process log: the case, the activity and when. */
export interface FlowEvent {
  caseId: string;
  activity: string;
  at: Date;
}

export interface FlowStep {
  actividad: string;
  nombre: string;
}

export interface Flow {
  clave: string;
  nombre: string;
  pasos: readonly FlowStep[];
}

/** The steps each process shows, in order; the first one starts the case. */
export const FLOWS: readonly Flow[] = [
  {
    clave: 'ventas',
    nombre: 'Ventas',
    pasos: [
      { actividad: SALES_ACTIVITIES.RECOGNIZED, nombre: 'Registrada' },
      { actividad: SALES_ACTIVITIES.COLLECTED, nombre: 'Cobrada' },
      { actividad: SALES_ACTIVITIES.RETURNED, nombre: 'Con devolución' },
      { actividad: SALES_ACTIVITIES.VOIDED, nombre: 'Anulada' },
    ],
  },
  {
    clave: 'pedidos',
    nombre: 'Pedidos',
    pasos: [
      { actividad: 'RECIBIDO', nombre: 'Recibido' },
      { actividad: 'CONFIRMADO', nombre: 'Confirmado' },
      { actividad: 'ENTREGADO', nombre: 'Entregado' },
      { actividad: 'CANCELADO', nombre: 'Cancelado' },
      { actividad: 'RECHAZADO', nombre: 'Rechazado' },
    ],
  },
  {
    clave: 'caja',
    nombre: 'Caja',
    pasos: [
      { actividad: CASH_ACTIVITIES.A01, nombre: 'Abierta' },
      { actividad: CASH_ACTIVITIES.A08, nombre: 'Con arqueo' },
      { actividad: CASH_ACTIVITIES.A09, nombre: 'Con diferencia' },
      { actividad: CASH_ACTIVITIES.A13, nombre: 'Cerrada' },
    ],
  },
  {
    clave: 'compras',
    nombre: 'Compras',
    pasos: [
      { actividad: PURCHASES_ACTIVITIES.DRAFTED, nombre: 'Armada' },
      { actividad: PURCHASES_ACTIVITIES.ISSUED, nombre: 'Emitida' },
      { actividad: PURCHASES_ACTIVITIES.RECEIVED, nombre: 'Recibida' },
      { actividad: PURCHASES_ACTIVITIES.PAID, nombre: 'Pagada' },
      { actividad: PURCHASES_ACTIVITIES.CANCELLED, nombre: 'Cancelada' },
    ],
  },
  {
    clave: 'codigos',
    nombre: 'Códigos de creadores',
    pasos: [
      { actividad: CODE_ACTIVITIES.PROPOSED, nombre: 'Propuesto' },
      { actividad: CODE_ACTIVITIES.ACCEPTED, nombre: 'Aceptado' },
      { actividad: CODE_ACTIVITIES.REJECTED, nombre: 'Rechazado' },
      { actividad: CODE_ACTIVITIES.PAUSED, nombre: 'Pausado' },
      { actividad: CODE_ACTIVITIES.RETIRED, nombre: 'Dado de baja' },
    ],
  },
  {
    clave: 'atribucion',
    nombre: 'Ventas con código',
    pasos: [
      { actividad: ATTRIBUTION_ACTIVITIES.CAPTURED, nombre: 'Con código' },
      { actividad: ATTRIBUTION_ACTIVITIES.RECORDED, nombre: 'Atribuida' },
      { actividad: ATTRIBUTION_ACTIVITIES.ADJUSTED, nombre: 'Con descuento' },
      { actividad: ATTRIBUTION_ACTIVITIES.REVERSED, nombre: 'Revertida' },
    ],
  },
  {
    clave: 'colaboraciones',
    nombre: 'Acuerdos con creadores',
    pasos: [
      { actividad: COLLABORATION_ACTIVITIES.PROPOSED, nombre: 'Propuesto' },
      { actividad: COLLABORATION_ACTIVITIES.COUNTERED, nombre: 'Con contrapropuesta' },
      { actividad: COLLABORATION_ACTIVITIES.ACCEPTED, nombre: 'Aceptado' },
      { actividad: COLLABORATION_ACTIVITIES.SUBMITTED, nombre: 'Con publicación enviada' },
      { actividad: COLLABORATION_ACTIVITIES.FULFILLED, nombre: 'Cumplido' },
      { actividad: COLLABORATION_ACTIVITIES.BREACHED, nombre: 'Incumplido' },
      { actividad: COLLABORATION_ACTIVITIES.CANCELLED, nombre: 'Cancelado' },
    ],
  },
  {
    clave: 'liquidaciones',
    nombre: 'Cuentas con creadores',
    pasos: [
      { actividad: SETTLEMENT_ACTIVITIES.OPENED, nombre: 'Abierta' },
      { actividad: SETTLEMENT_ACTIVITIES.DUE, nombre: 'Para pagar' },
      { actividad: SETTLEMENT_ACTIVITIES.NOTHING_DUE, nombre: 'Sin nada a pagar' },
      { actividad: SETTLEMENT_ACTIVITIES.REPORTED, nombre: 'Con pago informado' },
      { actividad: SETTLEMENT_ACTIVITIES.DISPUTED, nombre: 'Con pago no recibido' },
      { actividad: SETTLEMENT_ACTIVITIES.CONFIRMED, nombre: 'Confirmada' },
    ],
  },
];

/**
 * How many cases that started on or after `since` reached each step, and in how many Businesses.
 * A case starts at its first event; steps are counted once per case.
 */
export function flowSummary(
  logs: Array<{ businessId: string; log: FlowEvent[] }>,
  pasos: readonly FlowStep[],
  since: Date,
) {
  const reached = new Map<string, number>(pasos.map((p) => [p.actividad, 0]));
  const businesses = new Set<string>();
  let casos = 0;
  for (const { businessId, log } of logs) {
    const byCase = new Map<string, FlowEvent[]>();
    for (const e of log) byCase.set(e.caseId, [...(byCase.get(e.caseId) ?? []), e]);
    for (const events of byCase.values()) {
      const start = Math.min(...events.map((e) => e.at.getTime()));
      if (start < since.getTime()) continue;
      casos += 1;
      businesses.add(businessId);
      for (const activity of new Set(events.map((e) => e.activity)))
        if (reached.has(activity)) reached.set(activity, (reached.get(activity) ?? 0) + 1);
    }
  }
  return {
    casos,
    negocios: businesses.size,
    pasos: pasos.map((p) => {
      const n = reached.get(p.actividad) ?? 0;
      return { nombre: p.nombre, casos: n, porcentaje: casos ? Math.round((n / casos) * 100) : 0 };
    }),
  };
}

/**
 * PLAN-PLT-USO-002 §7 «Flujos» — how far the Businesses' cases go in each process, from the
 * read-only Process Intelligence event logs (SSD-SAL-001, SSD-CASH-001, SSD-PROC-001, SSD-ATR-001,
 * SSD-COL-001, SSD-STL-001 and the Order to Cash log). Counts only: no amounts, names or free text.
 */
@Injectable()
export class PlatformFlowsService {
  constructor(
    private readonly usage: PlatformUsageService,
    private readonly orders: OrderIntegrityService,
    private readonly sales: SalesProcessService,
    private readonly cash: CashProcessService,
    private readonly purchases: PurchasesProcessService,
    private readonly attribution: AttributionProcessService,
    private readonly collaborations: CollaborationsProcessService,
    private readonly settlements: SettlementsProcessService,
  ) {}

  async flows(dias = 30, now = new Date()) {
    const window = windowOf(dias);
    const since = new Date(now.getTime() - window * DAY_MS);
    const ids = await this.usage.businessIds();
    const read = (source: { eventLog(id: string): Promise<FlowEvent[]> }) =>
      Promise.all(
        ids.map(async (businessId) => ({ businessId, log: await source.eventLog(businessId) })),
      );
    const logs: Record<string, Array<{ businessId: string; log: FlowEvent[] }>> = {};
    // One process at a time: each reads every Business; they do not all hit the database at once.
    logs.ventas = await read(this.sales);
    logs.pedidos = await read(this.orders);
    logs.caja = await read(this.cash);
    logs.compras = await read(this.purchases);
    logs.codigos = await read({ eventLog: (id) => this.attribution.codeLog(id) });
    logs.atribucion = await read(this.attribution);
    logs.colaboraciones = await read(this.collaborations);
    logs.liquidaciones = await read(this.settlements);
    return {
      dias: window,
      flujos: FLOWS.map((f) => ({
        clave: f.clave,
        nombre: f.nombre,
        ...flowSummary(logs[f.clave] ?? [], f.pasos, since),
      })),
    };
  }
}
