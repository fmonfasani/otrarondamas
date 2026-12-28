import { describe, expect, it } from 'vitest';
import {
  draftShortage,
  draftTotal,
  emptyLine,
  headerFromQr,
  headerFromReading,
  linesFromReading,
  mergeReadLines,
  loadBodyFrom,
  printedNumber,
  orderBodyFrom,
  type DocumentReading,
  type DraftHeader,
  type QrReading,
  DOC_MAX_PHOTOS,
  DOC_UPLOAD_BUDGET_BYTES,
  addPhotos,
  uploadProblem,
} from '~/utils/document-loading';

const header: DraftHeader = {
  proveedorId: 'prov-1',
  compraId: '',
  tipo: 'FACTURA',
  letra: 'A',
  numero: '0008-00010294',
  fecha: '2026-12-20',
  vencimiento: '',
  importe: '1.000,00',
  cae: '',
  sinAutorizacion: false,
  preciosSinIva: false,
  motivo: '',
  notas: '',
};
const line = (key: number, patch: Partial<ReturnType<typeof emptyLine>>) => ({ ...emptyLine(key), ...patch });

describe('SSD-PROC-DOC-001 E1 — carga de documentos en el panel', () => {
  it('values what did not arrive at cost; a blank «Llegó» is all of it (D-DOC-08)', () => {
    const lines = [
      line(0, { cantidad: '10', costo: '60', recibido: '' }),
      line(1, { cantidad: '4', costo: '100', recibido: '2' }),
    ];
    expect(draftShortage(lines)).toBe(200);
    expect(draftTotal(lines)).toBe(1000);
  });

  it('builds the one-step body, with the supplier code to learn (BR-DOC-009)', () => {
    const parsed = loadBodyFrom(
      header,
      [line(0, { productoId: 'p1', codigo: ' T-90 ', cantidad: '10', costo: '60,5', recibido: '' }), emptyLine(1)],
      () => false,
    );
    expect(parsed).toEqual({
      ok: true,
      proveedorId: 'prov-1',
      body: {
        tipo: 'FACTURA',
        letra: 'A',
        puntoVenta: 8,
        numero: 10294,
        fecha: '2026-12-20',
        importe: 1000,
        sinAutorizacion: false,
        renglones: [{ productoId: 'p1', codigoProveedor: 'T-90', cantidad: 10, costoUnitario: 60.5, recibido: 10 }],
      },
    });
  });

  it('says what to fix first', () => {
    const p = (patch: Partial<ReturnType<typeof emptyLine>>, expiry = false) =>
      loadBodyFrom(header, [line(0, patch)], () => expiry);
    expect(p({ descripcion: 'Takis' })).toMatchObject({ ok: false, message: 'Renglón 1: elegí el producto o crealo.' });
    expect(p({ productoId: 'p1', cantidad: '2', costo: '1', recibido: '3' })).toMatchObject({ ok: false, message: 'Renglón 1: llegó más de lo facturado.' });
    expect(p({ productoId: 'p1', cantidad: '2', costo: '1', recibido: '0' })).toMatchObject({ ok: false, message: 'Marcá lo que llegó: no hay nada para sumar al stock.' });
    expect(p({ productoId: 'p1', cantidad: '2', costo: '1' }, true)).toMatchObject({ ok: false, message: 'Renglón 1: ese producto controla vencimiento, indicá la fecha.' });
    expect(loadBodyFrom({ ...header, proveedorId: '' }, [], () => false)).toMatchObject({ ok: false, message: 'Elegí el proveedor.' });
    expect(
      loadBodyFrom(header, [line(0, { productoId: 'p1', cantidad: '1', costo: '1' }), line(1, { productoId: 'p1', cantidad: '1', costo: '1' })], () => false),
    ).toMatchObject({ ok: false, message: 'Un producto está en dos renglones: juntalos en uno.' });
  });

  it('fills the header from the ARCA QR and keeps the rest (D-DOC-05)', () => {
    const reading: QrReading = {
      encabezado: { cuit: '30712345674', fecha: '2026-12-21', puntoVenta: 5, numero: 89143, tipo: 'FACTURA', letra: 'B', importe: 1234.5, cae: '76123456789012' },
      proveedor: { id: 'prov-2', nombre: 'Junival', activo: true },
      repetido: null,
    };
    expect(headerFromQr({ ...header, compraId: 'c1', motivo: 'flete' }, reading)).toMatchObject({
      proveedorId: 'prov-2',
      compraId: '',
      letra: 'B',
      numero: '0005-00089143',
      fecha: '2026-12-21',
      importe: '1234,5',
      cae: '76123456789012',
      motivo: 'flete',
    });
    expect(printedNumber(8, 10294)).toBe('0008-00010294');
  });

  it('D-DOC-03: an «A» invoice prints lines without IVA; the shortage counts what the document charges', async () => {
    const { keptCost } = await import('~/utils/document-loading');
    const lines = [line(0, { cantidad: '2', costo: '100', recibido: '1', alicuota: '21' })];
    expect(draftShortage(lines, true)).toBe(121);
    expect(draftTotal(lines, true)).toBe(242);
    expect(keptCost(lines[0], true, 'CON_IVA')).toBe(121);
    expect(keptCost(lines[0], true, 'NETO')).toBe(100);
    expect(keptCost({ costo: '121', alicuota: '21' }, false, 'NETO')).toBe(100);
    const parsed = loadBodyFrom({ ...header, preciosSinIva: true }, [line(0, { productoId: 'p1', cantidad: '2', costo: '100', alicuota: '10.5' })], () => false);
    expect(parsed).toMatchObject({ ok: true, body: { preciosSinIva: true, renglones: [{ alicuotaIva: 10.5 }] } });
  });
});

describe('SSD-PROC-DOC-001 E2 — renglones leídos con IA', () => {
  const takis = { id: 'p-1', nombre: 'Takis', codigoInterno: 'SNK-1', costo: '55', controlaVencimiento: false };
  const reading: DocumentReading = {
    preciosSinIva: true,
    total: 1210.5,
    lectura: { proveedor: 'anthropic', modelo: 'claude-haiku-5-5', cupoRestante: 10 },
    renglones: [
      { codigo: 'T-90', descripcion: 'TAKIS 56GR', cantidadTexto: '0.010', cantidad: null, precioUnitario: 60.5, alicuotaIva: 10.5, importe: 605, producto: takis, via: 'CODIGO_PROVEEDOR', sugerencias: [] },
      { codigo: null, descripcion: 'Agua 2L', cantidadTexto: '6', cantidad: 6, precioUnitario: null, alicuotaIva: null, importe: null, producto: null, via: null, sugerencias: [takis] },
    ],
  };

  it('turns the read lines into draft lines, leaving an unsure quantity blank with what was read', () => {
    const [first, second] = linesFromReading(reading, 7);
    expect(first).toMatchObject({ key: 7, codigo: 'T-90', productoId: 'p-1', cantidad: '', costo: '60,5', alicuota: '10.5', leido: '0.010', via: 'CODIGO_PROVEEDOR' });
    expect(second).toMatchObject({ key: 8, codigo: '', productoId: '', cantidad: '6', costo: '', alicuota: '21', sugerencias: [takis] });
  });

  it('fills the total and «sin IVA» only when the header has no total yet', () => {
    expect(headerFromReading({ ...header, importe: '' , preciosSinIva: false }, reading)).toMatchObject({ importe: '1210,5', preciosSinIva: true });
    expect(headerFromReading({ ...header, importe: '999' }, reading).importe).toBe('999');
    expect(headerFromReading(header, { ...reading, preciosSinIva: null }).preciosSinIva).toBe(header.preciosSinIva);
  });

  it('updates the order’s line of the same product instead of repeating it, and drops blank lines', () => {
    const fromOrder = { ...emptyLine(1), productoId: 'p-1', cantidad: '12', costo: '55' };
    const merged = mergeReadLines([emptyLine(0), fromOrder], linesFromReading(reading, 7));
    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ key: 1, productoId: 'p-1', cantidad: '12', costo: '60,5', codigo: 'T-90', leido: '0.010' });
    expect(merged[1]).toMatchObject({ key: 8, descripcion: 'Agua 2L' });
  });
});


describe('D-DOC-14 — pedido o presupuesto del proveedor', () => {
  const order = { ...header, tipo: 'PEDIDO' as const, numero: '', importe: '' };

  it('turns the lines into an order: product, quantity and cost, nothing about arrival or debt', () => {
    const lines = [
      { ...emptyLine(1), productoId: 'p-1', cantidad: '12', costo: '1.000,50', recibido: '3' },
      { ...emptyLine(2) },
    ];
    expect(orderBodyFrom(order, lines, 'CON_IVA')).toEqual({
      ok: true,
      body: { proveedorId: 'prov-1', items: [{ productoId: 'p-1', cantidadPedida: 12, costoUnitario: 1000.5 }] },
    });
  });

  it('keeps the cost as the business does when the prices are without IVA', () => {
    const lines = [{ ...emptyLine(1), productoId: 'p-1', cantidad: '2', costo: '100', alicuota: '21' }];
    const body = orderBodyFrom({ ...order, preciosSinIva: true }, lines, 'CON_IVA');
    expect(body.ok && body.body.items[0].costoUnitario).toBe(121);
    const net = orderBodyFrom({ ...order, preciosSinIva: true }, lines, 'NETO');
    expect(net.ok && net.body.items[0].costoUnitario).toBe(100);
  });

  it('says what to fix first', () => {
    expect(orderBodyFrom({ ...order, proveedorId: '' }, [], 'CON_IVA')).toMatchObject({ ok: false, message: 'Elegí el proveedor.' });
    expect(orderBodyFrom(order, [emptyLine(1)], 'CON_IVA')).toMatchObject({ ok: false, message: 'Agregá los renglones del pedido.' });
    expect(orderBodyFrom(order, [{ ...emptyLine(1), descripcion: 'Coca' }], 'CON_IVA')).toMatchObject({ message: 'Renglón 1: elegí el producto o crealo.' });
    expect(orderBodyFrom(order, [{ ...emptyLine(1), productoId: 'p-1', cantidad: '0', costo: '5' }], 'CON_IVA')).toMatchObject({ message: 'Renglón 1: escribí la cantidad pedida.' });
    expect(orderBodyFrom(order, [{ ...emptyLine(1), productoId: 'p-1', cantidad: '1', costo: '' }], 'CON_IVA')).toMatchObject({ message: 'Renglón 1: escribí el costo por unidad.' });
    const twice = [{ ...emptyLine(1), productoId: 'p-1', cantidad: '1', costo: '5' }, { ...emptyLine(2), productoId: 'p-1', cantidad: '2', costo: '5' }];
    expect(orderBodyFrom(order, twice, 'CON_IVA')).toMatchObject({ message: 'Un producto está en dos renglones: juntalos en uno.' });
  });
});

describe('document photos taken on a phone', () => {
  it('keeps adding photos up to the limit and says how many did not fit', () => {
    expect(addPhotos(['a', 'b'], ['c'])).toEqual({ photos: ['a', 'b', 'c'], dropped: 0 });
    expect(addPhotos(['a', 'b', 'c', 'd'], ['e', 'f', 'g'])).toEqual({ photos: ['a', 'b', 'c', 'd', 'e'], dropped: 2 });
    expect(addPhotos(['a', 'b', 'c', 'd', 'e'], ['f'])).toEqual({ photos: ['a', 'b', 'c', 'd', 'e'], dropped: 1 });
    expect(DOC_MAX_PHOTOS).toBe(5);
  });

  it('keeps one upload under the 10 MB the proxy accepts', () => {
    const mb = 1024 * 1024;
    expect(DOC_UPLOAD_BUDGET_BYTES).toBeLessThan(10 * mb);
    expect(uploadProblem([800_000, 900_000, 700_000])).toBeNull();
    // Three photos straight from a phone camera, about 4 MB each, did not fit in one upload.
    expect(uploadProblem([4 * mb, 4 * mb, 4 * mb])).toBe(
      'Las fotos pesan 12,0 MB y entran hasta 9,0 MB juntas. Sacá alguna, o subí el PDF más liviano.',
    );
  });
});
