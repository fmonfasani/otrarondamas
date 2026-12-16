import { returnStatusOf } from './sales.service';

// D-SAL-09 (SSD-SAL-001): the return status of a sale is derived from processed returns.
describe('returnStatusOf', () => {
  const line = (cantidad: number, ...returned: number[]) => ({
    cantidad,
    DevolucionClienteItem: returned.map((r) => ({ cantidad: r })),
  });

  it('sin devoluciones procesadas → SIN_DEVOLUCION', () => {
    expect(returnStatusOf([line(2), line(1)])).toBe('SIN_DEVOLUCION');
  });

  it('una línea devuelta en parte → PARCIALMENTE_DEVUELTA', () => {
    expect(returnStatusOf([line(3, 1), line(1)])).toBe('PARCIALMENTE_DEVUELTA');
  });

  it('una línea entera pero otra no → PARCIALMENTE_DEVUELTA', () => {
    expect(returnStatusOf([line(2, 2), line(1)])).toBe('PARCIALMENTE_DEVUELTA');
  });

  it('todo devuelto, aunque sea en varias devoluciones → DEVUELTA', () => {
    expect(returnStatusOf([line(3, 1, 2), line(0.5, 0.5)])).toBe('DEVUELTA');
  });

  it('una venta sin líneas → SIN_DEVOLUCION', () => {
    expect(returnStatusOf([])).toBe('SIN_DEVOLUCION');
  });
});
