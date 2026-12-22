import { orderHistory, type OrderHistoryRow } from './order-history';

describe('history of an order (SSD-ORD-001 D-ORD-06)', () => {
  const order = { id: 'o1', createdAt: new Date('2026-12-20T15:00:00.000Z') };
  const ana = { id: 'u-ana', nombre: 'Ana' };
  const beto = { id: 'u-beto', nombre: 'Beto' };
  const row = (over: Partial<OrderHistoryRow>): OrderHistoryRow => ({
    entidadId: 'o1',
    accion: 'PEDIDO_ESTADO',
    usuarioId: ana.id,
    createdAt: new Date('2026-12-20T15:05:00.000Z'),
    motivo: null,
    valoresAnteriores: { estado: 'RECIBIDO' },
    valoresPosteriores: { estado: 'CONFIRMADO' },
    Usuario: ana,
    ...over,
  });
  const rows = [
    row({}),
    row({
      usuarioId: beto.id,
      Usuario: beto,
      createdAt: new Date('2026-12-20T15:20:00.000Z'),
      valoresAnteriores: { estado: 'CONFIRMADO' },
      valoresPosteriores: { estado: 'EN_PREPARACION' },
    }),
    // The order's birth (D-ORD-03) carries no state: it is not a step.
    row({
      accion: 'PEDIDO_CREADO',
      usuarioId: null,
      Usuario: null,
      createdAt: new Date('2026-12-20T15:00:00.000Z'),
      valoresAnteriores: null,
      valoresPosteriores: { numero: 7 },
    }),
  ];

  it('lists the steps oldest first, starting when the order came in', () => {
    const steps = orderHistory(order, rows, { usuarioId: ana.id, todo: true });
    expect(steps.map((s) => [s.desde, s.estado, s.nombre])).toEqual([
      [null, 'RECIBIDO', 'Entró el pedido'],
      ['RECIBIDO', 'CONFIRMADO', 'Cambió el estado de un pedido'],
      ['CONFIRMADO', 'EN_PREPARACION', 'Cambió el estado de un pedido'],
    ]);
    expect(steps.map((s) => s.persona?.nombre ?? null)).toEqual([null, 'Ana', 'Beto']);
  });

  it('without the whole audit trail, only the viewer’s own steps carry a name', () => {
    const steps = orderHistory(order, rows, { usuarioId: beto.id, todo: false });
    expect(steps.map((s) => s.persona?.nombre ?? null)).toEqual([null, null, 'Beto']);
  });

  it('keeps the reason of a cancellation', () => {
    const steps = orderHistory(
      order,
      [
        row({
          accion: 'CANCELAR_ORDEN',
          usuarioId: null,
          Usuario: null,
          motivo: 'El negocio no lo aceptó a tiempo',
          valoresPosteriores: { estado: 'CANCELADO' },
        }),
      ],
      { usuarioId: ana.id, todo: true },
    );
    expect(steps[1]).toMatchObject({
      estado: 'CANCELADO',
      nombre: 'Canceló un pedido',
      motivo: 'El negocio no lo aceptó a tiempo',
      persona: null,
    });
  });
});
