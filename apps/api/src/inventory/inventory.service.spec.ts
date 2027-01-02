import { BadRequestException } from '@nestjs/common';
import { InventoryService } from './inventory.service';

describe('InventoryService.deductStock', () => {
  const batch = {
    id: 'batch-a',
    businessId: 'company-a',
    productoId: 'product-a',
    cantidad: 5,
    vencimiento: new Date('2030-01-01T00:00:00.000Z'),
  };

  const makeTx = (claimCount: number) => ({
    lote: {
      findMany: jest.fn().mockResolvedValue([batch]),
      updateMany: jest.fn().mockResolvedValue({ count: claimCount }),
    },
    movimientoStock: {
      create: jest.fn().mockResolvedValue({ id: 'movement-a' }),
    },
    // ADR-DAT-009: the movement keeps the product's current cost.
    producto: {
      findFirst: jest.fn().mockResolvedValue({ costo: 7 }),
    },
  });

  const service = new InventoryService({} as never);

  it('rejects a batch claim lost to a concurrent stock change', async () => {
    const tx = makeTx(0);

    await expect(
      service.deductStock(
        tx as never,
        'company-a',
        'product-a',
        3,
        'Venta',
        'VENTA',
        'sale-a',
        'user-a',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(tx.lote.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'batch-a',
        businessId: 'company-a',
        productoId: 'product-a',
        cantidad: { gte: 3 },
      },
      data: { cantidad: { decrement: 3 } },
    });
    expect(tx.movimientoStock.create).not.toHaveBeenCalled();
  });

  it('records a stock movement only after a successful conditional deduction', async () => {
    const tx = makeTx(1);

    await service.deductStock(
      tx as never,
      'company-a',
      'product-a',
      3,
      'Venta',
      'VENTA',
      'sale-a',
      'user-a',
    );

    expect(tx.movimientoStock.create).toHaveBeenCalledTimes(1);
    expect(tx.movimientoStock.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'company-a',
        productoId: 'product-a',
        loteId: 'batch-a',
        tipoMovimiento: 'SALIDA',
        causa: 'VENTA',
        cantidad: 3,
        motivo: 'Venta',
        referenciaId: 'sale-a',
        costoUnitario: 7,
      }),
    });
  });
});

describe('InventoryService.returnToLots (D-INV-01)', () => {
  const service = new InventoryService({} as never);
  const movement = {
    cause: 'DEVOLUCION' as const,
    reason: 'Devolución #7',
    referenceId: 'return-a',
    userId: 'user-a',
  };
  const makeTx = (count = 1) => ({
    lote: { updateMany: jest.fn().mockResolvedValue({ count }) },
    movimientoStock: { create: jest.fn().mockResolvedValue({ id: 'movement-a' }) },
  });

  it('adds each quantity to its lot of the business and writes its ENTRADA movement', async () => {
    const tx = makeTx();
    await service.returnToLots(
      tx,
      'company-a',
      [
        { productId: 'product-a', lotId: 'lot-1', quantity: 2, unitCost: 7 },
        { productId: 'product-a', lotId: 'lot-2', quantity: 0, unitCost: 7 },
        { productId: 'product-a', lotId: 'lot-3', quantity: 1.5, unitCost: null },
      ],
      movement,
    );
    expect(tx.lote.updateMany).toHaveBeenCalledTimes(2);
    expect(tx.lote.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 'lot-1', businessId: 'company-a', productoId: 'product-a' },
      data: { cantidad: { increment: 2 } },
    });
    expect(tx.movimientoStock.create).toHaveBeenNthCalledWith(2, {
      data: expect.objectContaining({
        businessId: 'company-a',
        loteId: 'lot-3',
        tipoMovimiento: 'ENTRADA',
        causa: 'DEVOLUCION',
        cantidad: 1.5,
        motivo: 'Devolución #7',
        referenciaId: 'return-a',
        usuarioId: 'user-a',
        costoUnitario: null,
      }),
    });
  });

  it('an entry without a lot only writes its movement (old outflows)', async () => {
    const tx = makeTx();
    await service.returnToLots(
      tx,
      'company-a',
      [{ productId: 'product-a', lotId: null, quantity: 1, unitCost: 7 }],
      { ...movement, cause: 'ANULACION', reason: 'Anulación venta' },
    );
    expect(tx.lote.updateMany).not.toHaveBeenCalled();
    expect(tx.movimientoStock.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ loteId: null, causa: 'ANULACION', cantidad: 1 }),
    });
  });

  it('aborts when the lot is not there, before writing its movement', async () => {
    const tx = makeTx(0);
    await expect(
      service.returnToLots(
        tx,
        'company-a',
        [{ productId: 'product-a', lotId: 'lot-x', quantity: 1, unitCost: 7 }],
        movement,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.movimientoStock.create).not.toHaveBeenCalled();
  });
});
