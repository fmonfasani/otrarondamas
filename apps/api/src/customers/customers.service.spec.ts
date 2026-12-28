import { CustomersService, levelOf, toCustomerView } from './customers.service';

describe('CustomersService — staff view never exposes customer credentials', () => {
  const stored = {
    id: 'c-1',
    businessId: 'company-a',
    nombre: 'María',
    email: 'maria@ejemplo.com',
    passwordHash: '$2b$10$secret',
    googleId: 'google-123',
  };
  const db = {
    cliente: {
      findMany: jest.fn().mockResolvedValue([stored]),
      findUnique: jest.fn().mockResolvedValue(stored),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(stored),
      update: jest.fn().mockResolvedValue(stored),
    },
    venta: { count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
    pedido: { count: jest.fn().mockResolvedValue(0), groupBy: jest.fn().mockResolvedValue([]) },
    auditLog: { create: jest.fn() },
    // OR-B4-051: create and update run in a transaction (the wholesale mark is audited with them).
    $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(db)),
  };
  const service = new CustomersService({ forCompany: () => db } as never);

  it('strips passwordHash and googleId', () => {
    expect(toCustomerView(stored)).toEqual({
      id: 'c-1',
      businessId: 'company-a',
      nombre: 'María',
      email: 'maria@ejemplo.com',
    });
  });

  it.each([
    ['list', () => service.list('company-a').then((rows) => rows[0])],
    ['get', () => service.get('company-a', 'c-1')],
    ['create', () => service.create('company-a', { nombre: 'María' })],
    ['update', () => service.update('company-a', 'c-1', { telefono: '1' })],
  ])('%s answers without credentials', async (_name, call) => {
    const result = (await call()) as Record<string, unknown>;
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('googleId');
    expect(result.nombre).toBe('María');
  });
});

describe('CustomersService — levels and the low (D-CUS-09, D-CUS-01)', () => {
  it('reads the level from the confirmed purchases (3 frequent, 10 VIP by default)', () => {
    expect(levelOf(0)).toBe('NUEVO');
    expect(levelOf(2)).toBe('NUEVO');
    expect(levelOf(3)).toBe('FRECUENTE');
    expect(levelOf(10)).toBe('VIP');
  });

  it('lists every level with two grouped counts, not two counts per customer', async () => {
    const rows = [
      { id: 'a', businessId: 'b', nombre: 'Ana' },
      { id: 'b', businessId: 'b', nombre: 'Beto' },
      { id: 'c', businessId: 'b', nombre: 'Caro' },
    ];
    const db = {
      cliente: { findMany: jest.fn().mockResolvedValue(rows) },
      venta: {
        count: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([
          { clienteId: 'a', _count: { _all: 8 } },
          { clienteId: 'b', _count: { _all: 2 } },
        ]),
      },
      pedido: {
        count: jest.fn(),
        groupBy: jest.fn().mockResolvedValue([{ clienteId: 'a', _count: { _all: 2 } }]),
      },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    const listed = await service.list('b');
    expect(listed.map((c) => [c.id, c.nivel])).toEqual([
      ['a', 'VIP'],
      ['b', 'NUEVO'],
      ['c', 'NUEVO'],
    ]);
    expect(db.venta.groupBy).toHaveBeenCalledTimes(1);
    expect(db.pedido.groupBy).toHaveBeenCalledTimes(1);
    expect(db.venta.count).not.toHaveBeenCalled();
  });

  it('audits a low and a return, keeping the customer', async () => {
    const existing = {
      id: 'c-1',
      businessId: 'b',
      nombre: 'Ana',
      activo: true,
      esMayorista: false,
    };
    const auditLog = { create: jest.fn() };
    const db = {
      cliente: {
        findUnique: jest.fn().mockResolvedValue(existing),
        update: jest.fn().mockResolvedValue({ ...existing, activo: false }),
      },
      auditLog,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(db)),
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    const updated = await service.update('b', 'c-1', { activo: false }, 'u-1');
    expect(updated).toMatchObject({ id: 'c-1', activo: false });
    expect(auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ accion: 'CLIENTE_BAJA', entidadId: 'c-1' }),
      }),
    );
  });
});
