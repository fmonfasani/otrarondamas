import { formatDateTime, orderState } from '~/utils/format';

/** SSD-ORD-001 D-ORD-06: one step of an order, as `GET /pedidos/:id/historial` returns it. */
export type OrderHistoryStep = {
  estado: string;
  desde: string | null;
  fecha: string;
  nombre: string;
  motivo: string | null;
  persona: { id: string; nombre: string } | null;
};

/** Who made the step: their name when the viewer may see it (OR-B4-041), otherwise no name. */
export function stepAuthor(step: Pick<OrderHistoryStep, 'persona' | 'desde'>): string {
  if (step.persona) return step.persona.nombre;
  return step.desde === null ? 'El cliente, al pagar' : 'Otra persona o el sistema';
}

/**
 * SSD-ORD-001 D-ORD-06 A: the order's steps, read from the audit trail, oldest first. Shown in
 * the order's detail; null when the history could not be read.
 */
export function OrderHistory({ steps }: Readonly<{ steps: OrderHistoryStep[] | null }>) {
  return (
    <section className="ws-card" aria-labelledby="history-title">
      <h2 id="history-title" className="ws-card__title">Historial</h2>
      {steps === null ? (
        <p className="ws-meta" role="status">No pudimos traer el historial del pedido. Probá de nuevo en un rato.</p>
      ) : (
        <ol className="ws-order-history">
          {steps.map((step) => (
            <li key={`${step.estado}-${step.fecha}`}>
              <b>{orderState(step.estado).label}</b>
              <small>
                {formatDateTime(step.fecha)} · {stepAuthor(step)}
                {step.motivo ? ` · ${step.motivo}` : ''}
              </small>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
