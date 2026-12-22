import { describeAction } from '../auditoria/audit-catalog';
import { buildOrderEventLog, type AuditRow } from '../process-intelligence/order-event-log';

/**
 * SSD-ORD-001 D-ORD-06 A (Owner, 2026-12-21): the history of an order's states is read from the
 * audit trail, with no table of its own. It reuses the Order to Cash event log (order-event-log.ts),
 * so the panel and Process Intelligence read the same steps.
 */
export type OrderHistoryRow = AuditRow & { Usuario: { id: string; nombre: string } | null };

export type OrderHistoryStep = {
  estado: string;
  desde: string | null;
  fecha: Date;
  nombre: string;
  motivo: string | null;
  persona: { id: string; nombre: string } | null;
};

/**
 * The steps of one order, oldest first. Who made each step follows the audit rule (OR-B4-041):
 * every name with AUDIT_VIEW_ALL, otherwise only one's own; the step itself is never hidden.
 */
export function orderHistory(
  order: { id: string; createdAt: Date },
  rows: readonly OrderHistoryRow[],
  viewer: { usuarioId: string; todo: boolean },
): OrderHistoryStep[] {
  const people = new Map<string, { id: string; nombre: string }>();
  for (const row of rows) if (row.Usuario) people.set(row.Usuario.id, row.Usuario);
  return buildOrderEventLog([order], [...rows]).map((event) => {
    const visible = viewer.todo || event.actorId === viewer.usuarioId;
    const person = event.actorId ? people.get(event.actorId) : undefined;
    return {
      estado: event.activity,
      desde: event.from,
      fecha: event.at,
      nombre:
        event.source === 'Pedido.createdAt'
          ? 'Entró el pedido'
          : describeAction(event.source, 'Pedido').nombre,
      motivo: event.motivo ?? null,
      persona: visible && person ? person : null,
    };
  });
}
