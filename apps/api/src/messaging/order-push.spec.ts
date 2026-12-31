import { MessagingAlertsService } from './messaging-alerts.service';

/**
 * Owner 2026-12-30 (D-PAY-24) — a paid order waiting to be accepted, or a transfer a customer said
 * they made, reaches the phones of who can answer it (ORDER_CONFIRM), and nobody else's.
 */
describe('MessagingAlertsService — avisos de pedidos y transferencias al celular', () => {
  const send = jest.fn();
  const prisma = {
    pedido: { findFirst: jest.fn() },
    checkoutPedido: { findFirst: jest.fn() },
    membership: { findMany: jest.fn() },
    pushSubscription: { findMany: jest.fn(), update: jest.fn(), delete: jest.fn() },
  };
  const subscription = (id: string, userId: string) => ({
    id,
    userId,
    customerId: null,
    endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
    p256dh: 'key',
    auth: 'auth',
  });
  let alerts: MessagingAlertsService;
  const payloads = () => send.mock.calls.map((call) => JSON.parse(call[1] as string));
  const endpoints = () => send.mock.calls.map((call) => (call[0] as { endpoint: string }).endpoint);

  beforeEach(() => {
    jest.clearAllMocks();
    send.mockReset();
    process.env.VAPID_PUBLIC_KEY = 'public';
    process.env.VAPID_PRIVATE_KEY = 'private';
    alerts = new MessagingAlertsService(prisma as never, { send: jest.fn() } as never);
    jest.spyOn(alerts as unknown as { deliver: typeof send }, 'deliver').mockImplementation(send);
    prisma.membership.findMany.mockResolvedValue([
      { userId: 'owner', role: 'OWNER' },
      { userId: 'seller', role: 'VENDEDOR' },
      { userId: 'stock', role: 'GESTOR_DE_STOCK' },
      { userId: 'courier', role: 'REPARTIDOR' },
    ]);
    prisma.pushSubscription.findMany.mockImplementation(
      ({ where }: { where: { userId: { in: string[] } } }) =>
        Promise.resolve(
          ['owner', 'seller', 'stock', 'courier']
            .filter((id) => where.userId.in.includes(id))
            .map((id) => subscription(`s-${id}`, id)),
        ),
    );
    prisma.pushSubscription.update.mockResolvedValue({});
  });

  afterAll(() => {
    delete process.env.VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
  });

  it('tells who can accept orders that a paid order is waiting', async () => {
    prisma.pedido.findFirst.mockResolvedValue({
      estado: 'RECIBIDO',
      aceptarAntes: new Date(Date.now() + 180_000),
      numero: 12,
      total: 3000,
      costoEnvio: 500,
    });
    expect(await alerts.pushOrderToTeam({ businessId: 'b', orderId: 'o1' })).toBe(2);
    expect(endpoints()).toEqual([
      'https://fcm.googleapis.com/fcm/send/s-owner',
      'https://fcm.googleapis.com/fcm/send/s-seller',
    ]);
    expect(payloads()[0]).toEqual({
      title: 'Pedido nuevo N° 12',
      body: 'Entró un pedido pagado de $ 3.500,00. Aceptalo antes de que pasen los 3 minutos.',
      tag: 'pedido-o1',
      url: '/panel/pedidos/vivo',
    });
    expect(prisma.membership.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { businessId: 'b', status: 'ACTIVE' } }),
    );
  });

  it('tells them a customer says they transferred, with the 30 minutes', async () => {
    prisma.checkoutPedido.findFirst.mockResolvedValue({
      total: 3000,
      costoEnvio: 0,
      Cliente: { nombre: 'Ana' },
    });
    expect(
      await alerts.pushOrderToTeam({ businessId: 'b', orderId: 'c1', transferencia: true }),
    ).toBe(2);
    expect(prisma.checkoutPedido.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'c1', businessId: 'b', estado: 'ESPERA_TRANSFERENCIA' },
      }),
    );
    expect(payloads()[0]).toEqual({
      title: 'Transferencia para confirmar',
      body: 'Ana dice que te transfirió $ 3.000,00. Revisá tu cuenta y confirmala en 30 minutos.',
      tag: 'transferencia-c1',
      url: '/panel/pedidos/vivo',
    });
  });

  it('says nothing of an order the team made by confirming a transfer, or one already accepted', async () => {
    prisma.pedido.findFirst.mockResolvedValue({
      estado: 'RECIBIDO',
      aceptarAntes: null,
      numero: 3,
      total: 1000,
      costoEnvio: 0,
    });
    expect(await alerts.pushOrderToTeam({ businessId: 'b', orderId: 'o2' })).toBe(0);
    prisma.pedido.findFirst.mockResolvedValue({
      estado: 'CONFIRMADO',
      aceptarAntes: new Date(),
      numero: 3,
      total: 1000,
      costoEnvio: 0,
    });
    expect(await alerts.pushOrderToTeam({ businessId: 'b', orderId: 'o2' })).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('says nothing of a transfer no longer waiting', async () => {
    prisma.checkoutPedido.findFirst.mockResolvedValue(null);
    expect(
      await alerts.pushOrderToTeam({ businessId: 'b', orderId: 'c2', transferencia: true }),
    ).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it('is off without the push keys', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    expect(await alerts.pushOrderToTeam({ businessId: 'b', orderId: 'o1' })).toBe(0);
    expect(prisma.pedido.findFirst).not.toHaveBeenCalled();
  });
});
