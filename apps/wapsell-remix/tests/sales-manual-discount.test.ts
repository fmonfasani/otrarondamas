import { describe, expect, it } from 'vitest';
import {
  addLine,
  canSetDiscountCap,
  discountCapFrom,
  lineDiscount,
  parseSaleLines,
  saleErrorMessage,
  saleItemsJson,
  type SearchProduct,
} from '../app/utils/sales';

const cheese: SearchProduct = {
  id: 'p1',
  nombre: 'Queso',
  codigoInterno: null,
  precioMinorista: '1000.00',
  unidadBase: 'UNIDAD',
  stockDisponible: 5,
};

describe('manual discount at the counter (D-SAL-06)', () => {
  it('sends the discount and its reason only when there is a discount', () => {
    const [line] = addLine([], cheese);
    expect(JSON.parse(saleItemsJson([line]))).toEqual([{ productoId: 'p1', nombre: 'Queso', cantidad: 1 }]);
    const discounted = { ...line, descuento: '1.234,5', motivo: '  caja golpeada ' };
    const sent = saleItemsJson([discounted]);
    expect(JSON.parse(sent)).toEqual([
      { productoId: 'p1', nombre: 'Queso', cantidad: 1, descuentoItem: 1234.5, motivoDescuento: 'caja golpeada' },
    ]);
    expect(parseSaleLines(sent)).toEqual([{ productoId: 'p1', cantidad: 1, descuentoItem: 1234.5, motivoDescuento: 'caja golpeada' }]);
  });

  it('reads the typed discount, ignoring empty, zero and nonsense', () => {
    expect(lineDiscount(undefined)).toBe(0);
    expect(lineDiscount('')).toBe(0);
    expect(lineDiscount('0')).toBe(0);
    expect(lineDiscount('abc')).toBe(0);
    expect(lineDiscount('50')).toBe(50);
    expect(lineDiscount('12,345')).toBe(12.35);
  });

  it('rejects a negative or non-numeric discount sent by the form', () => {
    expect(parseSaleLines('[{"productoId":"p","cantidad":1,"descuentoItem":-1}]')).toBeNull();
    expect(parseSaleLines('[{"productoId":"p","cantidad":1,"descuentoItem":"5"}]')).toBeNull();
  });

  it('takes the cap as a percentage from 0 to 100', () => {
    expect(discountCapFrom('')).toBe(0);
    expect(discountCapFrom('10')).toBe(10);
    expect(discountCapFrom('7,5')).toBe(7.5);
    expect(discountCapFrom('101')).toBeNull();
    expect(discountCapFrom('-1')).toBeNull();
    expect(discountCapFrom('diez')).toBeNull();
  });

  it('only Owner and Admin see the cap as editable', () => {
    expect(canSetDiscountCap('OWNER')).toBe(true);
    expect(canSetDiscountCap('ADMIN')).toBe(true);
    expect(canSetDiscountCap('VENDEDOR')).toBe(false);
  });

  it('explains the API answers in words', () => {
    expect(saleErrorMessage('MOTIVO_DESCUENTO_REQUERIDO')).toMatch(/motivo/);
    expect(saleErrorMessage('DESCUENTO_EXCEDE_LINEA')).toMatch(/mayor/);
    expect(saleErrorMessage('DESCUENTO_REQUIERE_AUTORIZACION')).toMatch(/autorizarlo/);
  });
});
