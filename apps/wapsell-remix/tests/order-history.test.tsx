import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { OrderHistory, stepAuthor, type OrderHistoryStep } from '../app/components/panel/OrderHistory';

// SSD-ORD-001 D-ORD-06 A: an order's steps in its detail, read from the audit trail.
const step = (over: Partial<OrderHistoryStep> = {}): OrderHistoryStep => ({
  estado: 'CONFIRMADO',
  desde: 'RECIBIDO',
  fecha: '2026-12-20T15:05:00.000Z',
  nombre: 'Cambió el estado de un pedido',
  motivo: null,
  persona: { id: 'u1', nombre: 'Ana' },
  ...over,
});

describe('OrderHistory', () => {
  it('names who made each step only when it may be seen', () => {
    expect(stepAuthor(step())).toBe('Ana');
    expect(stepAuthor(step({ persona: null }))).toBe('Otra persona o el sistema');
    expect(stepAuthor(step({ persona: null, desde: null }))).toBe('El cliente, al pagar');
  });

  it('lists the steps with their reason', () => {
    const html = renderToStaticMarkup(
      <OrderHistory steps={[step(), step({ estado: 'CANCELADO', persona: null, motivo: 'El negocio no lo aceptó a tiempo' })]} />,
    );
    expect(html).toContain('Historial');
    expect(html).toContain('Ana');
    expect(html).toContain('El negocio no lo aceptó a tiempo');
  });

  it('says when the history could not be read', () => {
    expect(renderToStaticMarkup(<OrderHistory steps={null} />)).toContain('No pudimos traer el historial');
  });
});
