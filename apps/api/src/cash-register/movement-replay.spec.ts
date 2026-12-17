import { ConflictException } from '@nestjs/common';
import { movementReplay, sameMovement } from './movement-replay';

describe('sameMovement (BR-CASH-031)', () => {
  const ice = { tipo: 'Gasto', monto: '150.50', descripcion: 'Compra de hielo' };
  const income = { tipo: 'Ingreso', monto: 200, descripcion: null };

  it('is the same request when type, amount and trimmed description match', () => {
    const retry = { tipo: 'Gasto', monto: 150.5, descripcion: ' Compra de hielo ' };
    expect(sameMovement(ice, retry)).toBe(true);
    expect(sameMovement(income, { tipo: 'Ingreso', monto: 200 })).toBe(true);
    expect(sameMovement(income, { tipo: 'Ingreso', monto: 200, descripcion: '  ' })).toBe(true);
  });

  it('is another request when any of them differs', () => {
    const request = { tipo: 'Gasto', monto: 150.5, descripcion: 'Compra de hielo' };
    expect(sameMovement(ice, { ...request, tipo: 'Retiro' })).toBe(false);
    expect(sameMovement(ice, { ...request, monto: 150.51 })).toBe(false);
    expect(sameMovement(ice, { ...request, descripcion: 'Hielo y vasos' })).toBe(false);
  });
});

describe('movementReplay (BR-CASH-031 / EXC-CASH-13)', () => {
  const client = (found: unknown) => {
    const findFirst = jest.fn().mockResolvedValue(found);
    return { tx: { movimientoCaja: { findFirst } }, findFirst };
  };
  const request = { tipo: 'Gasto', monto: 80, descripcion: 'Hielo', idempotencyKey: 'clave-0001' };

  it('looks the key up in the business and returns nothing when it is new', async () => {
    const { tx, findFirst } = client(null);
    await expect(movementReplay(tx, 'biz-1', request)).resolves.toBeNull();
    expect(findFirst).toHaveBeenCalledWith({
      where: { businessId: 'biz-1', idempotencyKey: 'clave-0001' },
    });
  });

  it('returns the movement already recorded for the same request', async () => {
    const stored = { id: 'm-1', tipo: 'Gasto', monto: '80.00', descripcion: 'Hielo' };
    const { tx } = client(stored);
    await expect(movementReplay(tx, 'biz-1', request)).resolves.toBe(stored);
  });

  it('refuses the same key with other content', async () => {
    const { tx } = client({ id: 'm-1', tipo: 'Gasto', monto: '90.00', descripcion: 'Hielo' });
    await expect(movementReplay(tx, 'biz-1', request)).rejects.toBeInstanceOf(ConflictException);
  });
});
