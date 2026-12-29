import { isValidCuit, normalizeCuit, receiverStatus } from './cuit';
import { cheaperThan, purchaseQuantity, suggestedQuantity } from './supplier-products.service';

describe('supplier data and the purchase suggestion (OR-B4-052, stage D1)', () => {
  it('accepts a CUIT with its check digit, with or without dashes', () => {
    expect(isValidCuit('20-12345678-6')).toBe(true);
    expect(isValidCuit('30712345671')).toBe(true);
    expect(normalizeCuit('27-28033514-8')).toBe('27280335148');
  });

  it('refuses a wrong check digit or length', () => {
    expect(isValidCuit('20-12345678-0')).toBe(false);
    expect(isValidCuit('2012345678')).toBe(false);
    expect(isValidCuit('20-1234567A-6')).toBe(false);
  });

  it('tells whether a document is made out to the Business (plan v2 stage A)', () => {
    expect(receiverStatus('20-12345678-6', '20123456786')).toBe('NEGOCIO');
    expect(receiverStatus('20123456786', '30712345671')).toBe('OTRO');
    // A «B» to Consumidor Final, a DNI or a Business without a CUIT: nothing to compare.
    expect(receiverStatus('20123456786', null)).toBe('SIN_DATO');
    expect(receiverStatus('20123456786', '12345678')).toBe('SIN_DATO');
    expect(receiverStatus(null, '30712345671')).toBe('SIN_DATO');
  });

  it('suggests bringing a product to twice its minimum, at least one unit', () => {
    expect(suggestedQuantity(3, 10)).toBe(17);
    expect(suggestedQuantity(0, 5)).toBe(10);
    expect(suggestedQuantity(9.5, 5)).toBe(1);
    expect(suggestedQuantity(2.5, 4)).toBe(6);
  });

  it("F2b: orders in the supplier's box, by its multiple, never under its minimum", () => {
    expect(purchaseQuantity(13, 1, null, null)).toBe(13);
    expect(purchaseQuantity(13, 6, null, null)).toBe(3); // 13 u. → 3 boxes of 6
    expect(purchaseQuantity(12, 6, null, null)).toBe(2);
    expect(purchaseQuantity(13, 6, 5, null)).toBe(5); // minimum 5 boxes
    expect(purchaseQuantity(13, 1, null, 6)).toBe(18); // by 6 units
    expect(purchaseQuantity(1, 6, 3, 2)).toBe(4); // minimum 3 by 2 → 4
    expect(purchaseQuantity(2.5, 1, null, null)).toBe(3);
  });
});

describe('D-PROC-12 — el aviso de proveedor más barato en la sugerencia', () => {
  const offer = { proveedor: { id: 'p2', nombre: 'Mayorista' }, costo: 100 };

  it('points out an offer cheaper per base unit than the usual supplier', () => {
    expect(cheaperThan(offer, 110)).toEqual({ proveedor: offer.proveedor, costoUnidadBase: 100 });
  });

  it('says nothing when the usual supplier is as cheap or cheaper', () => {
    expect(cheaperThan(offer, 100)).toBeNull();
    expect(cheaperThan(offer, 90)).toBeNull();
    expect(cheaperThan(undefined, 110)).toBeNull();
  });

  it('shows the offer when the usual supplier has no cost', () => {
    expect(cheaperThan(offer, null)).toEqual({ proveedor: offer.proveedor, costoUnidadBase: 100 });
  });
});
