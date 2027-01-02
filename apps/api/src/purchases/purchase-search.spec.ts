import { dateRange, inRange } from '../search/dates';
import {
  searchDocuments,
  searchPayables,
  searchPurchases,
  searchSuppliers,
  type DocumentSearchRow,
  type PurchaseSearchRow,
  type SupplierSearchRow,
} from './purchase-search';

const DAY = 86_400_000;
const NOW = Date.parse('2027-01-02T15:00:00Z');
const names = new Map([
  ['p1', { nombre: 'Coca Cola 2,25 L', codigo: 'BEB-1' }],
  ['p2', { nombre: 'Fernet Branca 750', codigo: 'BEB-2' }],
]);

describe('SSD-SRC-001 stage 3 — Compras', () => {
  const purchase = (id: string, changes: Partial<PurchaseSearchRow>): PurchaseSearchRow => ({
    id,
    numero: null,
    numeroFactura: null,
    estado: 'RECIBIDA',
    total: 1000,
    saldo: 0,
    pagado: 1000,
    fecha: NOW,
    proveedorId: 's1',
    proveedor: 'Delinter',
    productos: ['p1'],
    documentos: [],
    ...changes,
  });
  const rows = [
    purchase('paid', { numero: 12, documentos: ['Factura A 0008-00010294'], fecha: NOW - DAY }),
    purchase('owed', { numero: 120, saldo: 1000, pagado: 0, total: 3000, productos: ['p2'] }),
    purchase('part', { saldo: 400, pagado: 600, fecha: NOW - 40 * DAY }),
    purchase('draft', { estado: 'BORRADOR', proveedorId: 's2', proveedor: 'Bizz', pagado: 0 }),
    purchase('coming', { estado: 'EMITIDA', pagado: 0, fecha: NOW - 2 * DAY }),
    purchase('gone', { estado: 'CANCELADA', saldo: 50, pagado: 0, fecha: NOW - 3 * DAY }),
  ];
  const ask = (query: Record<string, unknown>) => searchPurchases(rows, names, query, NOW);
  const ids = (query: Record<string, unknown>) =>
    ask(query)
      .filas.map((r) => r.id)
      .sort();

  it('finds by supplier, order number, receipt number and product, with slips', () => {
    expect(ids({ q: 'biz' })).toEqual(['draft']);
    expect(ids({ q: '10294' })).toEqual(['paid']);
    expect(ids({ q: '0008-00010294' })).toEqual(['paid']);
    expect(ids({ q: '8-10294' })).toEqual(['paid']);
    expect(ids({ q: 'oc 120' })).toEqual(['owed']);
    expect(ids({ q: 'delinter fernet' })).toEqual(['owed']);
  });

  it('says what is paid only where there is something to pay', () => {
    expect(ids({ pago: 'impaga' })).toEqual(['owed']);
    expect(ids({ pago: 'parcial' })).toEqual(['part']);
    expect(ids({ pago: 'pagada' })).toEqual(['paid']);
    expect(ids({ pago: ['impaga', 'parcial'] })).toEqual(['owed', 'part']);
  });

  it('joins the filters, and an option counts what choosing it would leave', () => {
    const found = ask({ proveedor: 's1', factura: 'con' });
    expect(found.total).toBe(1);
    expect(found.opciones.factura.map((o) => o.cantidad)).toEqual([1, 4]);
    expect(found.opciones.proveedor).toEqual([
      { valor: 's1', etiqueta: 'Delinter', cantidad: 1 },
      { valor: 's2', etiqueta: 'Bizz', cantidad: 0 },
    ]);
    expect(ids({ recepcion: 'pendiente' })).toEqual(['coming']);
    expect(ids({ producto: 'p2' })).toEqual(['owed']);
  });

  it('keeps the dates and amounts, and the cards are of everything', () => {
    expect(ids({ desde: '2027-01-02' })).toEqual(['draft', 'owed']);
    expect(ids({ hasta: '2026-12-01' })).toEqual(['part']);
    expect(ids({ importe_min: '2000' })).toEqual(['owed']);
    expect(ask({ q: 'nada de esto' })).toMatchObject({
      total: 0,
      tarjetas: { todas: 6, porRecibir: 1, borradores: 1, sinPagar: 2, comprado30: 5000 },
    });
  });

  it('orders by date, amount or debt', () => {
    const first = (orden: string) => ask({ orden }).filas[0].id;
    expect(first('viejos')).toBe('part');
    expect(first('total')).toBe('owed');
    expect(first('debe')).toBe('owed');
  });
});

describe('SSD-SRC-001 stage 3 — Proveedores', () => {
  const supplier = (id: string, changes: Partial<SupplierSearchRow>): SupplierSearchRow => ({
    id,
    nombre: id,
    cuit: null,
    condicionIva: null,
    plazoPagoDias: null,
    telefono: null,
    email: null,
    activo: true,
    debe: 0,
    comprado: 0,
    compras: 0,
    ultimaCompra: null,
    ...changes,
  });
  const rows = [
    supplier('Delinter', { cuit: '30712345678', debe: 500.1, plazoPagoDias: 15, comprado: 10 }),
    supplier('Bizz', { cuit: '30555555550', debe: 20.2, plazoPagoDias: 0, comprado: 90 }),
    supplier('Viejo', { activo: false }),
  ];
  const ids = (query: Record<string, unknown>) =>
    searchSuppliers(rows, query).filas.map((r) => r.id);

  it('finds a CUIT with its dashes or without them', () => {
    expect(ids({ q: '30712345678' })).toEqual(['Delinter']);
    expect(ids({ q: '30-71234567-8' })).toEqual(['Delinter']);
    expect(ids({ q: 'delintre' })).toEqual(['Delinter']);
  });

  it('filters by debt, terms and standing, and orders', () => {
    expect(ids({})).toEqual(['Bizz', 'Delinter', 'Viejo']);
    expect(ids({ orden: 'debe' })[0]).toBe('Delinter');
    expect(ids({ orden: 'comprado' })[0]).toBe('Bizz');
    expect(ids({ deuda: 'con', pago: 'plazo' })).toEqual(['Delinter']);
    expect(ids({ activo: 'no' })).toEqual(['Viejo']);
    expect(searchSuppliers(rows, {}).tarjetas).toEqual({
      todos: 3,
      conDeuda: 2,
      deuda: 520.3,
      sinCuit: 1,
      deBaja: 1,
    });
  });
});

describe('SSD-SRC-001 stage 3 — Facturas y remitos', () => {
  const doc = (id: string, changes: Partial<DocumentSearchRow>): DocumentSearchRow => ({
    id,
    tipo: 'FACTURA',
    etiqueta: 'Factura A 0001-00000001',
    fecha: NOW,
    vencimiento: NOW,
    importe: 100,
    cae: null,
    sinAutorizacion: false,
    arca: null,
    hojas: 1,
    proveedorId: 's1',
    proveedor: 'Delinter',
    productos: ['p1'],
    debe: false,
    grupo: null,
    ...changes,
  });
  const rows = [
    doc('late', { debe: true, grupo: 'VENCIDO', vencimiento: NOW - DAY, hojas: 0 }),
    doc('soon', { debe: true, grupo: 'ESTA_SEMANA', vencimiento: NOW + DAY }),
    doc('paid', { arca: 'VERIFICADA', vencimiento: NOW - 9 * DAY, cae: '76521234567890' }),
    doc('note', { tipo: 'NOTA_CREDITO', debe: null, arca: 'SIN_CONSULTAR' }),
    doc('slip', { tipo: 'REMITO', debe: null, sinAutorizacion: true }),
  ];
  const ids = (query: Record<string, unknown>) => searchDocuments(rows, names, query, NOW).ids;

  it('filters by payment, due date and what ARCA said', () => {
    expect(ids({ pago: 'debe' }).sort()).toEqual(['late', 'soon']);
    expect(ids({ vencimiento: 'VENCIDO' })).toEqual(['late']);
    expect(ids({ arca: 'sin-cae' })).toEqual(['slip']);
    expect(ids({ arca: 'sin-consultar' }).sort()).toEqual(['late', 'note', 'soon']);
    expect(ids({ hojas: 'sin' })).toEqual(['late']);
    expect(ids({ q: '76521234567890' })).toEqual(['paid']);
  });

  it('puts what has to be paid first, the soonest before', () => {
    expect(ids({ orden: 'vencimiento' }).slice(0, 2)).toEqual(['late', 'soon']);
  });
});

describe('SSD-SRC-001 stage 3 — A pagar', () => {
  const owed = (
    compraId: string,
    saldo: number,
    vencimiento: string,
    grupo: 'VENCIDO' | 'ESTA_SEMANA',
  ) => ({
    compraId,
    numero: 7,
    proveedor: { id: compraId, nombre: `Proveedor ${compraId}` },
    saldo: { toNumber: () => saldo },
    documento: null,
    vencimiento,
    diasAtraso: 0,
    grupo,
  });
  const rows = [
    owed('a', 100.1, '2027-01-05', 'ESTA_SEMANA'),
    owed('b', 50.2, '2026-12-20', 'VENCIDO'),
    owed('c', 900, '2026-12-30', 'VENCIDO'),
  ];

  it('goes by due date, adds up what is filtered and keeps the totals of everything', () => {
    expect(searchPayables(rows, {}).filas.map((r) => r.compraId)).toEqual(['b', 'c', 'a']);
    expect(searchPayables(rows, { orden: 'saldo' }).filas[0].compraId).toBe('c');
    expect(searchPayables(rows, { vencimiento: 'VENCIDO' })).toMatchObject({
      total: 2,
      suma: 950.2,
      tarjetas: { total: 1050.3, vencido: 950.2, estaSemana: 100.1, masAdelante: 0 },
    });
  });
});

describe('SSD-SRC-001 — dates', () => {
  it('takes whole days in Argentina and leaves out what is not a day', () => {
    const day = dateRange({ desde: '2027-01-02', hasta: '2027-01-02' });
    expect(inRange(Date.parse('2027-01-02T03:00:00Z'), day)).toBe(true);
    expect(inRange(Date.parse('2027-01-03T02:59:59Z'), day)).toBe(true);
    expect(inRange(Date.parse('2027-01-03T03:00:00Z'), day)).toBe(false);
    expect(inRange(Date.parse('2027-01-02T02:59:59Z'), day)).toBe(false);
    expect(dateRange({ desde: '2026-02-30', hasta: 'ayer' })).toEqual({ from: null, until: null });
  });

  it('with a period and a date, the later start applies', () => {
    const { from } = dateRange({ periodo: '30d', desde: '2027-01-01' }, NOW);
    expect(new Date(from!).toISOString()).toBe('2027-01-01T03:00:00.000Z');
  });
});
