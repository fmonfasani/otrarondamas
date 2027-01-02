import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  expectedReceptionDate,
  isCashMethod,
  PurchasesService,
  receptionDate,
  supplierPaymentMethod,
} from './purchases.service';

describe('PurchasesService.receivePurchase', () => {
  const tx = {
    // D-PROC-13: the purchase is locked and read again inside the transaction.
    $queryRaw: jest.fn().mockResolvedValue([]),
    compra: {
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        estado: 'EMITIDA',
        CompraItem: [{ id: 'item-1', cantidadPedida: 10, cantidadRecibida: 0 }],
      }),
      update: jest.fn(),
    },
    compraItem: { update: jest.fn(), findMany: jest.fn() },
    movimientoStock: { create: jest.fn() },
    recepcionCompra: { create: jest.fn(), findFirst: jest.fn(), findUniqueOrThrow: jest.fn() },
    // OR-B4-046 stage C1: the reception reads the product's cost and its stock first.
    producto: {
      findMany: jest.fn().mockResolvedValue([
        {
          id: 'prod-1',
          nombre: 'Yerba',
          costo: new Prisma.Decimal(10),
          costoPromedio: null,
          precioMinorista: new Prisma.Decimal(15),
          precioSugerido: null,
        },
      ]),
      update: jest.fn(),
    },
    lote: { create: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
    // SSD-SUC-001 BR-SUC-037: what is on the way between branches weighs in the average cost.
    transferenciaStockLote: { findMany: jest.fn().mockResolvedValue([]) },
    // OR-B4-052 (stage D1): the reception keeps what the supplier charged for each product.
    productoProveedor: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(),
      update: jest.fn(),
    },
    auditLog: { createMany: jest.fn() },
  };
  const db = {
    compra: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'compra-1',
        estado: 'EMITIDA',
        CompraItem: [
          {
            id: 'item-1',
            productoId: 'prod-1',
            cantidadPedida: 10,
            cantidadRecibida: 0,
            costoUnitario: new Prisma.Decimal(10),
          },
        ],
      }),
    },
    // OR-B4-046 rule 9: the reception asks which products control expiry.
    producto: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'prod-1', nombre: 'Yerba', controlaVencimiento: false }]),
    },
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const service = new PurchasesService({ forCompany: () => db } as never);

  it('answers a reused batch number for the same product as a 409, not a server error', async () => {
    tx.recepcionCompra.create.mockResolvedValue({ id: 'rec-1' });
    tx.lote.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'test' }),
    );

    await expect(
      service.receivePurchase(
        'company-a',
        'compra-1',
        {
          items: [
            {
              compraItemId: 'item-1',
              cantidadRecibida: 5,
              vencimiento: '2027-01-01',
              numeroLote: 'L1',
            },
          ],
        },
        'user-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('isCashMethod (D-CASH-23)', () => {
  it('reads «Efectivo» in any case and without spaces around it as cash', () => {
    expect(isCashMethod('Efectivo')).toBe(true);
    expect(isCashMethod(' efectivo ')).toBe(true);
    expect(isCashMethod('EFECTIVO')).toBe(true);
  });

  it('leaves every other method out of the register', () => {
    expect(isCashMethod('Transferencia')).toBe(false);
    expect(isCashMethod('Cheque')).toBe(false);
    expect(isCashMethod('Efectivo y transferencia')).toBe(false);
    expect(isCashMethod('')).toBe(false);
    expect(isCashMethod(undefined)).toBe(false);
  });
});

describe('PurchasesService.createPayment (D-CASH-23 / BR-CASH-042)', () => {
  const purchase = {
    id: 'compra-1',
    proveedorId: 'prov-1',
    total: new Prisma.Decimal(1000),
    saldo: new Prisma.Decimal(1000),
    totalPagado: new Prisma.Decimal(0),
    numeroFactura: 'A-0001',
    Proveedor: { nombre: 'Distribuidora Sur' },
  };

  function setup(
    register: { estado: string } | null,
    opening: { id: string } | null,
    current: { saldo: Prisma.Decimal; totalPagado: Prisma.Decimal } = {
      saldo: new Prisma.Decimal(1000),
      totalPagado: new Prisma.Decimal(0),
    },
  ) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      // D-PROC-17: every Compras write leaves its audit entry in the same transaction.
      auditLog: { create: jest.fn() },
      caja: {
        findUnique: jest.fn().mockResolvedValue(register ? { id: 'caja-1', ...register } : null),
      },
      aperturaCaja: { findFirst: jest.fn().mockResolvedValue(opening) },
      pagoProveedor: {
        create: jest.fn().mockResolvedValue({ id: 'pago-1' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      movimientoCaja: { create: jest.fn() },
      compra: { update: jest.fn(), findUniqueOrThrow: jest.fn().mockResolvedValue(current) },
    };
    const db = {
      compra: { findUnique: jest.fn().mockResolvedValue(purchase) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    const service = new PurchasesService({ forCompany: () => db } as never);
    return { tx, service };
  }

  const dto = (medioPago: string) => ({ monto: 300, medioPago, referencia: 'OP-1' });

  it('records a cash payment as a PagoProveedor outflow of the open register', async () => {
    const { tx, service } = setup({ estado: 'ABIERTA' }, { id: 'apertura-1' });

    await service.createPayment('company-a', 'compra-1', dto('Efectivo'), 'user-1');

    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.movimientoCaja.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'company-a',
        cajaId: 'caja-1',
        aperturaCajaId: 'apertura-1',
        usuarioId: 'user-1',
        tipo: 'PagoProveedor',
        monto: new Prisma.Decimal(300),
        descripcion: 'Pago a Distribuidora Sur, factura A-0001',
        referenciaId: 'pago-1',
      }),
    });
    // D-PROC-14: the saldo is computed in Decimal from the value read under the lock.
    expect(tx.compra.update).toHaveBeenCalledWith({
      where: { id: 'compra-1' },
      data: { totalPagado: new Prisma.Decimal(300), saldo: new Prisma.Decimal(700) },
    });
  });

  it('refuses a cash payment with CAJA_CERRADA when the register is counted and writes nothing', async () => {
    const { tx, service } = setup({ estado: 'EN_ARQUEO' }, { id: 'apertura-1' });

    await expect(
      service.createPayment('company-a', 'compra-1', dto('Efectivo'), 'user-1'),
    ).rejects.toThrow(new ConflictException('CAJA_CERRADA'));
    expect(tx.pagoProveedor.create).not.toHaveBeenCalled();
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
    expect(tx.compra.update).not.toHaveBeenCalled();
  });

  it('refuses a cash payment with CAJA_CERRADA when there is no current opening', async () => {
    const { tx, service } = setup({ estado: 'CERRADA' }, null);

    await expect(
      service.createPayment('company-a', 'compra-1', dto('efectivo'), 'user-1'),
    ).rejects.toThrow(new ConflictException('CAJA_CERRADA'));
    expect(tx.pagoProveedor.create).not.toHaveBeenCalled();
  });

  it('pays by any other method without touching the register, even when it is closed', async () => {
    const { tx, service } = setup(null, null);

    await service.createPayment('company-a', 'compra-1', dto('Transferencia'), 'user-1');

    // Only the purchase is locked (D-PROC-13); the register is not read.
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.caja.findUnique).not.toHaveBeenCalled();
    expect(tx.movimientoCaja.create).not.toHaveBeenCalled();
    expect(tx.pagoProveedor.create).toHaveBeenCalled();
    expect(tx.compra.update).toHaveBeenCalled();
  });
});

describe('PurchasesService.createPayment (D-PROC-04, 13, 14)', () => {
  const purchase = {
    id: 'compra-1',
    proveedorId: 'prov-1',
    total: new Prisma.Decimal(1000),
    saldo: new Prisma.Decimal(0),
    totalPagado: new Prisma.Decimal(0),
    numeroFactura: null,
    Proveedor: { nombre: 'Distribuidora Sur' },
  };

  function setup(current: { saldo: string; totalPagado: string }, stored: object | null = null) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      // D-PROC-17: every Compras write leaves its audit entry in the same transaction.
      auditLog: { create: jest.fn() },
      caja: { findUnique: jest.fn() },
      aperturaCaja: { findFirst: jest.fn() },
      pagoProveedor: {
        create: jest.fn().mockResolvedValue({ id: 'pago-1' }),
        findFirst: jest.fn().mockResolvedValue(stored),
      },
      movimientoCaja: { create: jest.fn() },
      compra: {
        update: jest.fn(),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          saldo: new Prisma.Decimal(current.saldo),
          totalPagado: new Prisma.Decimal(current.totalPagado),
        }),
      },
    };
    const db = {
      compra: { findUnique: jest.fn().mockResolvedValue(purchase) },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
    };
    return { tx, service: new PurchasesService({ forCompany: () => db } as never) };
  }

  it('refuses any payment while nothing was received (saldo 0) and writes nothing', async () => {
    const { tx, service } = setup({ saldo: '0', totalPagado: '0' });

    await expect(
      service.createPayment(
        'company-a',
        'compra-1',
        { monto: 1, medioPago: 'Transferencia', referencia: 'OP-1' },
        'user-1',
      ),
    ).rejects.toThrow('supera el saldo pendiente ($0.00)');
    expect(tx.pagoProveedor.create).not.toHaveBeenCalled();
    expect(tx.compra.update).not.toHaveBeenCalled();
  });

  it('pays exactly the saldo without floating-point leftovers', async () => {
    const { tx, service } = setup({ saldo: '0.30', totalPagado: '0.00' });

    await service.createPayment(
      'company-a',
      'compra-1',
      { monto: 0.1 + 0.2, medioPago: 'Transferencia', referencia: 'OP-1' },
      'user-1',
    );

    expect(tx.compra.update).toHaveBeenCalledWith({
      where: { id: 'compra-1' },
      data: { totalPagado: new Prisma.Decimal('0.30'), saldo: new Prisma.Decimal(0) },
    });
  });

  it('returns the first payment when the same key comes again', async () => {
    const first = { id: 'pago-0', compraId: 'compra-1', idempotencyKey: 'clave-0001' };
    const { tx, service } = setup({ saldo: '500', totalPagado: '500' }, first);

    const result = await service.createPayment(
      'company-a',
      'compra-1',
      { monto: 500, medioPago: 'Transferencia', referencia: 'OP-1', idempotencyKey: 'clave-0001' },
      'user-1',
    );

    expect(result).toBe(first);
    expect(tx.pagoProveedor.create).not.toHaveBeenCalled();
    expect(tx.compra.update).not.toHaveBeenCalled();
  });

  it('refuses a key already used by another purchase with 409', async () => {
    const other = { id: 'pago-9', compraId: 'compra-9', idempotencyKey: 'clave-0001' };
    const { service } = setup({ saldo: '500', totalPagado: '0' }, other);

    await expect(
      service.createPayment(
        'company-a',
        'compra-1',
        {
          monto: 100,
          medioPago: 'Transferencia',
          referencia: 'OP-1',
          idempotencyKey: 'clave-0001',
        },
        'user-1',
      ),
    ).rejects.toThrow(new ConflictException('IDEMPOTENCY_KEY_REUSED'));
  });
});

describe('supplierPaymentMethod (D-PROC-07 / BR-PROC-033)', () => {
  it('takes the typed method and keeps its label as text', () => {
    expect(supplierPaymentMethod({ medio: 'CHEQUE' })).toEqual({
      medio: 'CHEQUE',
      texto: 'Cheque',
    });
  });

  it('reads the old free text the same way the migration did', () => {
    expect(supplierPaymentMethod({ medioPago: ' efectivo ' })?.medio).toBe('EFECTIVO');
    expect(supplierPaymentMethod({ medioPago: 'Transferencia' })?.medio).toBe('TRANSFERENCIA');
    expect(supplierPaymentMethod({ medioPago: 'CHEQUE' })?.medio).toBe('CHEQUE');
    expect(supplierPaymentMethod({ medioPago: 'Mercado Pago' })).toEqual({
      medio: 'OTRO',
      texto: 'Mercado Pago',
    });
  });

  it('answers null when no method was sent', () => {
    expect(supplierPaymentMethod({})).toBeNull();
    expect(supplierPaymentMethod({ medioPago: '  ' })).toBeNull();
  });
});

describe('expected reception date of a purchase', () => {
  it('turns the date field value into a Date, and an empty one into no date', () => {
    expect(expectedReceptionDate('2026-12-30')).toEqual(new Date('2026-12-30T00:00:00.000Z'));
    expect(expectedReceptionDate('')).toBeNull();
    expect(expectedReceptionDate(null)).toBeNull();
    expect(expectedReceptionDate(undefined)).toBeUndefined();
  });

  it('createPurchase saves the date as a Date, not as the text the web sent', async () => {
    const create = jest.fn().mockResolvedValue({ id: 'compra-1' });
    const db = {
      proveedor: { findUnique: jest.fn().mockResolvedValue({ id: 'prov-1', activo: true }) },
      producto: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'prod-1', nombre: 'Yerba', unidadBase: 'UNIDAD' }]),
      },
      presentacion: { findMany: jest.fn().mockResolvedValue([]) },
      compra: { create },
      auditLog: { create: jest.fn() },
    };
    Object.assign(db, { $transaction: (callback: (client: typeof db) => unknown) => callback(db) });
    const service = new PurchasesService({ forCompany: () => db } as never);

    await service.createPurchase(
      'shop-1',
      {
        proveedorId: 'prov-1',
        fechaRecepcionEsperada: '2026-12-30',
        items: [{ productoId: 'prod-1', cantidadPedida: 2, costoUnitario: 100 }],
      } as never,
      'user-1',
    );

    const saved = create.mock.calls[0][0].data.fechaRecepcionEsperada;
    expect(saved).toBeInstanceOf(Date);
    expect(saved.toISOString()).toBe('2026-12-30T00:00:00.000Z');
  });
});

describe('plan v2 stage H — the day the goods arrived', () => {
  // 2026-12-29 15:00 in Argentina.
  const now = new Date('2026-12-29T18:00:00.000Z');

  it('keeps today as now and an earlier day at noon in Argentina', () => {
    expect(receptionDate('2026-12-29', now)).toBe(now);
    expect(receptionDate('2026-12-25', now)).toEqual(new Date('2026-12-25T15:00:00.000Z'));
  });

  it('refuses a day to come, a day that does not exist and one more than a year back', () => {
    expect(() => receptionDate('2026-12-30', now)).toThrow('después de hoy');
    expect(() => receptionDate('2026-02-30', now)).toThrow('no es válida');
    expect(() => receptionDate('2025-12-01', now)).toThrow('más de un año');
  });
});
