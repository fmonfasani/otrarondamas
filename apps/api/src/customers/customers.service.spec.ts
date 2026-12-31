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
    venta: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
    pedido: { count: jest.fn().mockResolvedValue(0), findMany: jest.fn().mockResolvedValue([]) },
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

  it('lists every level with one query for sales and one for orders, not two per customer', async () => {
    const rows = [
      { id: 'a', businessId: 'b', nombre: 'Ana' },
      { id: 'b', businessId: 'b', nombre: 'Beto' },
      { id: 'c', businessId: 'b', nombre: 'Caro' },
    ];
    const db = {
      cliente: { findMany: jest.fn().mockResolvedValue(rows) },
      venta: {
        count: jest.fn(),
        // 8 sales of Ana and 2 of Beto: one row per confirmed sale.
        findMany: jest
          .fn()
          .mockResolvedValue([
            ...Array.from({ length: 8 }, () => ({ clienteId: 'a' })),
            { clienteId: 'b' },
            { clienteId: 'b' },
          ]),
      },
      pedido: {
        count: jest.fn(),
        findMany: jest.fn().mockResolvedValue([{ clienteId: 'a' }, { clienteId: 'a' }]),
      },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    const listed = await service.list('b');
    expect(listed.map((c) => [c.id, c.nivel])).toEqual([
      ['a', 'VIP'],
      ['b', 'NUEVO'],
      ['c', 'NUEVO'],
    ]);
    expect(db.venta.findMany).toHaveBeenCalledTimes(1);
    expect(db.pedido.findMany).toHaveBeenCalledTimes(1);
    // groupBy has no tenant handling in the company scope: the listing must not use it.
    expect(db.venta).not.toHaveProperty('groupBy');
    expect(db.venta.count).not.toHaveBeenCalled();
  });

  it('answers one page with the total, reading levels only for that page', async () => {
    const page = [{ id: 'd', businessId: 'b', nombre: 'Dani' }];
    const db = {
      cliente: {
        count: jest.fn().mockResolvedValue(51),
        findMany: jest.fn().mockResolvedValue(page),
      },
      venta: { findMany: jest.fn().mockResolvedValue([{ clienteId: 'd' }]) },
      pedido: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    const result = await service.listPage('b', 'da', 3, 25);
    expect(result).toMatchObject({ total: 51, pagina: 3, porPagina: 25 });
    expect(result.clientes.map((c) => [c.id, c.nivel])).toEqual([['d', 'NUEVO']]);
    const where = {
      OR: [
        { nombre: { contains: 'da', mode: 'insensitive' } },
        { email: { contains: 'da', mode: 'insensitive' } },
      ],
    };
    expect(db.cliente.count).toHaveBeenCalledWith({ where: { AND: [where, {}] } });
    expect(db.cliente.findMany).toHaveBeenCalledWith({
      where: { AND: [where, {}] },
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      skip: 50,
      take: 25,
    });
    expect(db.venta.findMany).toHaveBeenCalledWith({
      where: { clienteId: { in: ['d'] }, estado: 'CONFIRMADA' },
      select: { clienteId: true },
    });
  });

  it('filters a page by level from the purchases of every customer', async () => {
    const db = {
      cliente: { count: jest.fn().mockResolvedValue(1), findMany: jest.fn().mockResolvedValue([]) },
      // a: 10 purchases (VIP), b: 3 (FRECUENTE), c: 1 (NUEVO).
      venta: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            ...Array.from({ length: 10 }, () => ({ clienteId: 'a' })),
            ...Array.from({ length: 3 }, () => ({ clienteId: 'b' })),
            { clienteId: 'c' },
            { clienteId: null },
          ]),
      },
      pedido: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    await service.listPage('b', undefined, 1, 10, 'VIP');
    expect(db.cliente.count).toHaveBeenLastCalledWith({
      where: { AND: [{}, { id: { in: ['a'] } }] },
    });
    await service.listPage('b', undefined, 1, 10, 'NUEVO');
    expect(db.cliente.count).toHaveBeenLastCalledWith({
      where: { AND: [{}, { id: { notIn: ['a', 'b'] } }] },
    });
    await service.listPage('b', undefined, 1, 10, 'MAYORISTA');
    expect(db.cliente.count).toHaveBeenLastCalledWith({
      where: { AND: [{}, { esMayorista: true }] },
    });
    // Every confirmed sale of the business, not only the page's customers.
    expect(db.venta.findMany).toHaveBeenCalledWith({
      where: { estado: 'CONFIRMADA' },
      select: { clienteId: true },
    });
  });

  it('counts the cards without loading the list', async () => {
    const db = {
      cliente: {
        count: jest
          .fn()
          .mockResolvedValueOnce(40)
          .mockResolvedValueOnce(5)
          .mockResolvedValueOnce(2),
      },
      venta: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            ...Array.from({ length: 10 }, () => ({ clienteId: 'a' })),
            ...Array.from({ length: 3 }, () => ({ clienteId: 'b' })),
            ...Array.from({ length: 4 }, () => ({ clienteId: 'c' })),
          ]),
      },
      pedido: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    const now = new Date('2026-12-29T12:00:00Z');
    await expect(service.summary('b', now)).resolves.toEqual({
      total: 40,
      recientes: 5,
      frecuentes: 2,
      vip: 1,
      mayoristas: 2,
    });
    expect(db.cliente.count).toHaveBeenCalledWith({
      where: { createdAt: { gte: new Date('2026-11-29T12:00:00Z') } },
    });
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

// SPEC-ACC-001 D-ACC-04 A: a customer's debt is the sum of their confirmed sales with a balance.
describe('CustomersService.debtOf', () => {
  it('adds up the sales that still have a balance, oldest first', async () => {
    const db = {
      cliente: { findUnique: jest.fn().mockResolvedValue({ id: 'c-1' }) },
      venta: {
        findMany: jest.fn().mockResolvedValue([
          // 1000 + 200 delivery, 700 paid: 500 owed.
          {
            id: 'v-1',
            numero: 1,
            createdAt: new Date('2026-12-01T10:00:00Z'),
            total: '1000',
            costoEnvio: '200',
            Pago: [{ monto: '700' }],
          },
          // Paid in full: left out.
          {
            id: 'v-2',
            numero: 2,
            createdAt: new Date('2026-12-02T10:00:00Z'),
            total: '300',
            costoEnvio: '0',
            Pago: [{ monto: '300' }],
          },
          // Nothing paid: 99.99 owed.
          {
            id: 'v-3',
            numero: 3,
            createdAt: new Date('2026-12-03T10:00:00Z'),
            total: '99.99',
            costoEnvio: '0',
            Pago: [],
          },
        ]),
      },
      // OR-B4-081: 400 owed from before Wapsell, 150 already collected; the other one is settled.
      deudaAnterior: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'd-1',
            clienteId: 'c-1',
            fecha: new Date('2026-11-20T00:00:00Z'),
            nota: 'fiambre',
            monto: '400',
            Cobros: [{ monto: '150' }],
          },
          {
            id: 'd-2',
            clienteId: 'c-1',
            fecha: new Date('2026-11-21T00:00:00Z'),
            nota: null,
            monto: '50',
            Cobros: [{ monto: '50' }],
          },
        ]),
      },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    const result = await service.debtOf('b', 'c-1');
    expect(result).toEqual({
      clienteId: 'c-1',
      deuda: '849.99',
      ventas: [
        {
          id: 'v-1',
          numero: 1,
          fecha: new Date('2026-12-01T10:00:00Z'),
          total: '1200.00',
          saldo: '500.00',
        },
        {
          id: 'v-3',
          numero: 3,
          fecha: new Date('2026-12-03T10:00:00Z'),
          total: '99.99',
          saldo: '99.99',
        },
      ],
      anteriores: [
        { id: 'd-1', fecha: '2026-11-20', nota: 'fiambre', monto: '400.00', saldo: '250.00' },
      ],
    });
    expect(db.venta.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { clienteId: 'c-1', estado: 'CONFIRMADA' },
        orderBy: { createdAt: 'asc' },
      }),
    );
  });

  it('answers 404 for a customer of another business or that does not exist', async () => {
    const db = {
      cliente: { findUnique: jest.fn().mockResolvedValue(null) },
      venta: { findMany: jest.fn() },
    };
    const service = new CustomersService({ forCompany: () => db } as never);
    await expect(service.debtOf('b', 'x')).rejects.toThrow('Cliente no encontrado');
    expect(db.venta.findMany).not.toHaveBeenCalled();
  });
});
