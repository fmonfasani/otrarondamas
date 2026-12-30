import { checkoutUnits } from '../inventory/reservations';
import { receiptStorageDir, transferOffered } from './store-transfer.service';

const CBU = '2850590940090418135201';
const account = { activo: true, alias: 'tienda.prueba', cbu: CBU, titular: 'Tienda SRL' };

describe('D-PAY-22..25 — paying a store checkout by transfer', () => {
  it('offers the account only when it is on and complete', () => {
    expect(transferOffered({ transferencia: account })).toMatchObject({ alias: 'tienda.prueba' });
    expect(transferOffered({ transferencia: { ...account, activo: false } })).toBeNull();
    expect(transferOffered({ transferencia: { ...account, titular: '' } })).toBeNull();
    expect(transferOffered({})).toBeNull();
    expect(transferOffered(null)).toBeNull();
  });

  it('adds up the units of each product of a checkout, skipping malformed lines', () => {
    const units = checkoutUnits([
      { productoId: 'a', cantidad: 2 },
      { productoId: 'a', cantidad: '1.5' },
      { productoId: 'b', cantidad: 3 },
      { productoId: 'c', cantidad: 0 },
      { productoId: 7, cantidad: 1 },
      { cantidad: 1 },
      null,
    ]);
    expect([...units]).toEqual([
      ['a', 3.5],
      ['b', 3],
    ]);
    expect(checkoutUnits('x').size).toBe(0);
  });

  it('keeps receipts in the chat files volume, or nowhere', () => {
    expect(receiptStorageDir({ MESSAGING_STORAGE_DIR: '/data/chat' })).toBe(
      '/data/chat/comprobantes',
    );
    expect(receiptStorageDir({})).toBeNull();
  });
});
