import { profitability, type ProductFacts, type ProfitabilityInput } from './profitability';

const product = (id: string, over: Partial<ProductFacts> = {}): ProductFacts => ({
  id,
  nombre: `Producto ${id}`,
  categoria: 'Bebidas',
  costo: 60,
  stock: 0,
  ...over,
});
const sale = (id: string, total: number, ...lines: Array<[string, number, number]>) => ({
  id,
  total,
  lines: lines.map(([productoId, cantidad, importe]) => ({ productoId, cantidad, importe })),
});
const run = (over: Partial<ProfitabilityInput>) =>
  profitability({
    operaciones: [],
    salidas: [],
    productos: [],
    devoluciones: 0,
    costoReingresado: 0,
    dias: 10,
    ...over,
  });

describe('SSD-RNT-001 — profitability', () => {
  it('takes from what was sold the cost each exit kept, not the cost of today', () => {
    const r = run({
      operaciones: [sale('v1', 200, ['a', 2, 200])],
      salidas: [{ productoId: 'a', cantidad: 2, costoUnitario: 50 }],
      productos: [product('a', { costo: 90 })],
    });
    expect(r).toMatchObject({ ventas: 200, costo: 100, costoEstimado: 0, ganancia: 100 });
    expect(r.margen).toBe(50);
    expect(r.masGanancia[0]).toMatchObject({ productoId: 'a', ganancia: 100, margen: 50 });
  });

  it('shares out a discount on the whole ticket, so the categories add up to what was sold', () => {
    const r = run({
      operaciones: [sale('v1', 180, ['a', 1, 100], ['b', 1, 100])],
      salidas: [
        { productoId: 'a', cantidad: 1, costoUnitario: 60 },
        { productoId: 'b', cantidad: 1, costoUnitario: 95 },
      ],
      productos: [product('a'), product('b', { categoria: 'Kiosco' })],
    });
    expect(r.categorias.reduce((sum, c) => sum + c.ventas, 0)).toBe(180);
    expect(r.ganancia).toBe(25);
    expect(r.aPerdida).toEqual([expect.objectContaining({ productoId: 'b', ganancia: -5 })]);
  });

  it('never counts a product without a cost as pure profit', () => {
    const r = run({
      operaciones: [sale('v1', 400, ['a', 1, 100], ['b', 1, 300])],
      salidas: [
        { productoId: 'a', cantidad: 1, costoUnitario: 60 },
        { productoId: 'b', cantidad: 1, costoUnitario: 0 },
      ],
      productos: [product('a'), product('b', { costo: 0 })],
    });
    expect(r).toMatchObject({ ventasSinCosto: 300, porcentajeSinCosto: 75, ganancia: 40 });
    expect(r.margen).toBe(40);
    expect(r.masGanancia.map((p) => p.productoId)).toEqual(['a']);
  });

  it('estimates with the cost of today what is paid and did not leave yet', () => {
    const r = run({
      operaciones: [sale('p1', 300, ['a', 3, 300])],
      salidas: [{ productoId: 'a', cantidad: 1, costoUnitario: 50 }],
      productos: [product('a', { costo: 60 })],
    });
    expect(r).toMatchObject({ costo: 170, costoEstimado: 120, ganancia: 130 });
  });

  it('does not charge twice what left, came back and left again', () => {
    const r = run({
      operaciones: [sale('p1', 100, ['a', 1, 100])],
      salidas: [
        { productoId: 'a', cantidad: 1, costoUnitario: 60 },
        { productoId: 'a', cantidad: -1, costoUnitario: 60 },
        { productoId: 'a', cantidad: 1, costoUnitario: 60 },
      ],
      productos: [product('a')],
    });
    expect(r).toMatchObject({ costo: 60, costoEstimado: 0, ganancia: 40 });
  });

  it('a return takes the money off, and its cost only when the goods went back to the stock', () => {
    const base = {
      operaciones: [sale('v1', 200, ['a', 2, 200])],
      salidas: [{ productoId: 'a', cantidad: 2, costoUnitario: 60 }],
      productos: [product('a')],
      devoluciones: 100,
    };
    expect(run({ ...base, costoReingresado: 60 }).ganancia).toBe(40);
    expect(run({ ...base, costoReingresado: 0 }).ganancia).toBe(-20);
  });

  it('says how much money the stock holds, how long it lasts and what did not sell', () => {
    const r = run({
      operaciones: [sale('v1', 200, ['a', 2, 200])],
      salidas: [{ productoId: 'a', cantidad: 2, costoUnitario: 60 }],
      productos: [
        product('a', { stock: 10 }),
        product('b', { stock: 5, costo: 20 }),
        product('c', { stock: 3, costo: 0 }),
        product('d', { stock: 0 }),
      ],
    });
    expect(r.stock).toMatchObject({ capital: 700, productosSinCosto: 1, cobertura: 58 });
    expect(r.stock.retorno).toBe(11.4);
    expect(r.stock.sinVentas).toMatchObject({ productos: 1, capital: 100 });
  });

  it('with no sales there is no margin to show, and nothing breaks', () => {
    const r = run({ productos: [product('a', { stock: 1 })] });
    expect(r).toMatchObject({ ventas: 0, ganancia: 0, margen: null, porcentajeSinCosto: 0 });
    expect(r.stock.cobertura).toBeNull();
    expect(run({ operaciones: [sale('v0', 0, ['a', 1, 0])] }).ganancia).toBe(0);
  });
});
