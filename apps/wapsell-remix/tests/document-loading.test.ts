import { describe, expect, it } from 'vitest';
import {
  draftShortage,
  draftTotal,
  emptyLine,
  headerFromQr,
  headerFromReading,
  readingWarnings,
  supplierToMake,
  looksLikeArcaQr,
  linesFromReading,
  mergeReadLines,
  loadBodyFrom,
  printedNumber,
  orderBodyFrom,
  comboBodyFrom,
  expandCombo,
  type DocumentReading,
  type DraftHeader,
  type QrReading,
  DOC_MAX_PHOTOS,
  DOC_UPLOAD_BUDGET_BYTES,
  addPhotos,
  internalTaxes,
  keptCost,
  suggestedPrice,
  linesWithoutProduct,
  DEFAULT_MARKUP,
  uploadProblem,
  quantityLabel,
  withFormat,
  type QuantityMeanings,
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
  caeVencimiento: '',
  impuestosInternos: '',
  percepciones: '',
  sinAutorizacion: false,
  preciosSinIva: false,
  motivo: '',
  notas: '',
};
const line = (key: number, patch: Partial<ReturnType<typeof emptyLine>>) => ({ ...emptyLine(key), ...patch });

describe('SSD-PROC-DOC-001 E1 — carga de documentos en el panel', () => {
  it('plan v2 stage D: the printed description goes with the line to be learned; a combo part does not', () => {
    const parsed = loadBodyFrom(
      header,
      [
        line(0, { productoId: 'p1', descripcion: ' Gaseosa Cola 2,25 ', cantidad: '1', costo: '10' }),
        line(1, { productoId: 'p2', descripcion: 'Takis', deCombo: 'CMB-7', cantidad: '1', costo: '10' }),
      ],
      () => false,
    );
    const sent = (parsed as unknown as { body: { renglones: Array<Record<string, unknown>> } }).body.renglones;
    expect(sent[0]).toMatchObject({ descripcionProveedor: 'Gaseosa Cola 2,25' });
    expect(sent[1]).not.toHaveProperty('descripcionProveedor');
  });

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

  it('D-DOC-05: the header read from the photo fills only what is blank, with the supplier by its CUIT', () => {
    const blank = { ...header, proveedorId: '', numero: '', fecha: '', importe: '', letra: 'A' };
    const read: DocumentReading = {
      ...reading,
      encabezado: { tipo: 'FACTURA', letra: 'B', puntoVenta: 5, numero: 89818, fecha: '2026-07-22', vencimiento: '2026-08-21', cuitEmisor: '30712345671', nombreEmisor: 'Junival SRL', cuitReceptor: null, cae: '76123456789012' },
      proveedor: { id: 'prov-9', nombre: 'Junival', activo: true },
      parecidos: [],
      repetido: null,
    };
    expect(headerFromReading(blank, read)).toMatchObject({
      proveedorId: 'prov-9',
      tipo: 'FACTURA',
      letra: 'B',
      numero: '0005-00089818',
      fecha: '2026-07-22',
      vencimiento: '2026-08-21',
      cae: '76123456789012',
      importe: '1210,5',
    });
    // What the person (or the QR) already wrote stays.
    expect(headerFromReading(header, read)).toMatchObject({ proveedorId: 'prov-1', numero: header.numero, letra: header.letra });
    // A supplier that was deactivated is not chosen.
    expect(headerFromReading(blank, { ...read, proveedor: { ...read.proveedor!, activo: false } }).proveedorId).toBe('');
    expect(readingWarnings(blank, { ...read, proveedor: null })).toContain('El CUIT 30712345671 no está en tus proveedores');
    const noCuit = { ...read, proveedor: null, encabezado: { ...read.encabezado!, cuitEmisor: null }, parecidos: [{ id: 'x', nombre: 'Fargo', activo: true }] };
    expect(readingWarnings(blank, noCuit)).toContain('¿Es Fargo?');
    expect(readingWarnings({ ...blank, proveedorId: 'prov-9' }, { ...read, repetido: { id: 'd', fecha: '2026-07-23' } })).toBe('Ya cargaste este documento el 23/07/2026.');
    expect(readingWarnings({ ...blank, proveedorId: 'prov-9' }, read)).toBeNull();
  });

  it('D-DOC-05: only an ARCA invoice QR found in a photo is used', () => {
    expect(looksLikeArcaQr('https://www.afip.gob.ar/fe/qr/?p=eyJ2ZXIiOjF9')).toBe(true);
    expect(looksLikeArcaQr('https://www.arca.gob.ar/fe/qr/?p=eyJ2ZXIiOjF9')).toBe(true);
    expect(looksLikeArcaQr('https://www.afip.gob.ar/fe/qr/')).toBe(false);
    expect(looksLikeArcaQr('https://afip.gob.ar.example.com/fe/qr/?p=x')).toBe(false);
    expect(looksLikeArcaQr('https://wa.me/5491100000000')).toBe(false);
    expect(looksLikeArcaQr('7791234567890')).toBe(false);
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

describe('D-DOC-11 — combos del proveedor', () => {
  const product = (id: string, costo: string) => ({ id, nombre: id, codigoInterno: id, costo, controlaVencimiento: false });
  const combo = (fernet: string, cola: string) => ({
    id: 'cb-1',
    codigo: 'CMB-7',
    descripcion: 'Combo Fernet + 2 Colas',
    componentes: [
      { producto: product('fernet', fernet), cantidad: 1 },
      { producto: product('cola', cola), cantidad: 2 },
    ],
  });
  const line = { ...emptyLine(3), codigo: 'CMB-7', descripcion: 'COMBO', cantidad: '2', costo: '12000', recibido: '' };

  it('splits the combo price by each component’s current cost, keeping the total', () => {
    // Fernet 8000 + 2 colas of 1000: 80% and 20% of 12000.
    const parts = expandCombo(line, combo('8000', '1000'), 10);
    expect(parts.map((p) => [p.key, p.productoId, p.cantidad, p.costo, p.codigo, p.deCombo, p.deComboId])).toEqual([
      [10, 'fernet', '2', '9600', '', 'CMB-7', 'cb-1'],
      [11, 'cola', '4', '1200', '', 'CMB-7', 'cb-1'],
    ]);
    const total = parts.reduce((sum, p) => sum + Number(p.cantidad) * Number(p.costo.replace(',', '.')), 0);
    expect(total).toBe(24000);
  });

  it('splits in equal parts per unit when a component has no cost yet', () => {
    const parts = expandCombo(line, combo('8000', '0'), 10);
    expect(parts.map((p) => p.costo)).toEqual(['4000', '4000']);
    expect(expandCombo({ ...line, costo: '' }, combo('8000', '1000'), 1).map((p) => p.costo)).toEqual(['', '']);
    expect(expandCombo({ ...line, recibido: '1' }, combo('8000', '1000'), 1).map((p) => p.recibido)).toEqual(['1', '2']);
  });

  it('a combo read from the photo comes in as its components', () => {
    const reading = {
      preciosSinIva: false,
      total: null,
      lectura: { proveedor: 'anthropic', modelo: 'm', cupoRestante: 1 },
      renglones: [
        { codigo: 'CMB-7', descripcion: 'COMBO', cantidadTexto: '1', cantidad: 1, precioUnitario: 10000, alicuotaIva: null, importe: null, producto: null, via: 'COMBO' as const, sugerencias: [], combo: combo('8000', '1000') },
        { codigo: 'X', descripcion: 'HIELO', cantidadTexto: '3', cantidad: 3, precioUnitario: 500, alicuotaIva: null, importe: null, producto: null, via: null, sugerencias: [] },
      ],
    };
    expect(linesFromReading(reading, 5).map((l) => [l.key, l.productoId || l.descripcion, l.costo])).toEqual([
      [5, 'fernet', '8000'],
      [6, 'cola', '1000'],
      [7, 'HIELO', '500'],
    ]);
  });

  it('the combo body needs the code, two products and their quantities', () => {
    const parts = [
      { productoId: 'fernet', cantidad: '1' },
      { productoId: 'cola', cantidad: '2' },
    ];
    expect(comboBodyFrom({ codigo: ' cmb-7 ', descripcion: 'COMBO' }, parts)).toEqual({
      ok: true,
      body: { codigo: 'CMB-7', descripcion: 'COMBO', componentes: [{ productoId: 'fernet', cantidad: 1 }, { productoId: 'cola', cantidad: 2 }] },
    });
    expect(comboBodyFrom({ codigo: '', descripcion: '' }, parts)).toMatchObject({ message: 'El combo necesita el código del proveedor.' });
    expect(comboBodyFrom({ codigo: 'C', descripcion: '' }, parts.slice(0, 1))).toMatchObject({ message: 'Un combo trae al menos dos productos.' });
    expect(comboBodyFrom({ codigo: 'C', descripcion: '' }, [parts[0], { productoId: '', cantidad: '1' }])).toMatchObject({ message: 'Producto 2: elegilo.' });
    expect(comboBodyFrom({ codigo: 'C', descripcion: '' }, [parts[0], { productoId: 'cola', cantidad: '0' }])).toMatchObject({ message: 'Producto 2: escribí cuántos trae el combo.' });
    expect(comboBodyFrom({ codigo: 'C', descripcion: '' }, [parts[0], parts[0]])).toMatchObject({ message: 'Un producto está dos veces: sumá las cantidades en uno.' });
  });
});

describe('D-DOC-07 — cómo escribe las cantidades cada proveedor', () => {
  const junival: QuantityMeanings = {
    UNIDADES: { bultos: 0, sueltas: 1, unidades: 1 },
    BULTOS_PUNTO_UNIDADES: { bultos: 1, sueltas: 0, unidades: 24 },
    COLUMNA_UNIDAD: { bultos: 0, sueltas: 1, unidades: 1 },
  };

  it('says a printed quantity in words (CA-V03-2)', () => {
    expect(quantityLabel({ bultos: 0, sueltas: 3, unidades: 3 })).toBe('3 unidades');
    expect(quantityLabel({ bultos: 0, sueltas: 1, unidades: 1 })).toBe('1 unidad');
    expect(quantityLabel({ bultos: 1, sueltas: 0, unidades: 24 })).toBe('1 bulto = 24 unidades');
    expect(quantityLabel({ bultos: 1, sueltas: 3, unidades: 27 })).toBe('1 bulto y 3 unidades = 27 unidades');
    expect(quantityLabel({ bultos: 2, sueltas: 0, unidades: null })).toBe('2 bultos: falta cuántas trae el bulto');
    expect(quantityLabel(null)).toBeNull();
  });

  it('a format chosen by hand changes the read lines only, blank when the line does not fit it', () => {
    const read = { ...emptyLine(1), leido: '1.000', cantidad: '1', cantidades: junival, porBulto: 24 };
    const typed = { ...emptyLine(2), cantidad: '7' };
    const odd = { ...emptyLine(3), leido: '0 14', cantidad: '', cantidades: { ...junival, BULTOS_PUNTO_UNIDADES: null } };
    const [a, b, c] = withFormat([read, typed, odd], 'BULTOS_PUNTO_UNIDADES');
    expect(a.cantidad).toBe('24');
    expect(b).toBe(typed);
    expect(c.cantidad).toBe('');
  });

  it('a box price split by the API is the cost of the line, and it says so', () => {
    const takis = { id: 'p-1', nombre: 'Agua', codigoInterno: 'A-1', costo: '50', controlaVencimiento: false };
    const reading: DocumentReading = {
      preciosSinIva: false,
      total: 19082.02,
      lectura: { proveedor: 'anthropic', modelo: 'claude-haiku-5-5', cupoRestante: 10 },
      renglones: [
        { codigo: 'D-1', descripcion: 'ANDES ROJA 1L X12', cantidadTexto: '0.006', cantidad: 6, costoUnitario: 3180.3367, precioPorBulto: true, porBulto: 12, precioUnitario: 38164.04, alicuotaIva: 21, importe: 19082.02, producto: takis, via: 'CODIGO_PROVEEDOR', sugerencias: [] },
      ],
    };
    const [line] = linesFromReading(reading, 1);
    expect(line).toMatchObject({ cantidad: '6', costo: '3180,3367', precioPorBulto: true, porBulto: 12 });
  });

  it('sends the printed quantity and the box so the API learns the format at confirmation', () => {
    const line = { ...emptyLine(1), productoId: 'p-1', cantidad: '24', costo: '100', leido: '1.000', porBulto: 24 };
    const typed = { ...emptyLine(2), productoId: 'p-2', cantidad: '3', costo: '10' };
    const body = loadBodyFrom(header, [line, typed], () => false);
    if (!body.ok) throw new Error(body.message);
    const [first, second] = body.body.renglones as Array<Record<string, unknown>>;
    expect(first).toMatchObject({ cantidad: 24, cantidadTexto: '1.000', porBulto: 24 });
    expect(second).not.toHaveProperty('cantidadTexto');
    expect(second).not.toHaveProperty('porBulto');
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

describe('internal taxes and perceptions (Delinter «A»)', () => {
  const delinter = { ...header, preciosSinIva: true, importe: '273.821,02', impuestosInternos: '28.197,30', percepciones: '' };
  const brahma = line(1, { productoId: 'p-brahma', cantidad: '8', costo: '25374,35' });

  it('spreads the foot total over the lines without their own, per unit', () => {
    const taxes = internalTaxes(delinter, [brahma]);
    expect(taxes.get(1)).toBeCloseTo(3524.6625, 4);
  });

  it('keeps the line printed one and spreads only what is left', () => {
    const lines = [line(1, { cantidad: '2', costo: '100', impuestoInterno: '10' }), line(2, { cantidad: '4', costo: '50' })];
    const taxes = internalTaxes({ impuestosInternos: '60' }, lines);
    expect(taxes.get(1)).toBe(10);
    expect(taxes.get(2)).toBe(10);
  });

  it('adds them to the cost kept, outside the IVA', () => {
    expect(keptCost(brahma, true, 'CON_IVA', 3524.6625)).toBeCloseTo(34227.626, 4);
    expect(keptCost(brahma, true, 'NETO', 3524.6625)).toBeCloseTo(28899.0125, 4);
  });

  it('sends each line its internal tax and the foot amounts', () => {
    const result = loadBodyFrom({ ...delinter, percepciones: '1.000', cae: '76123456789012', caeVencimiento: '2026-08-01' }, [brahma], () => false);
    if (!result.ok) throw new Error(result.message);
    expect(result.body).toMatchObject({
      impuestosInternos: 28197.3,
      percepciones: 1000,
      cae: '76123456789012',
      caeVencimiento: '2026-08-01',
      renglones: [{ productoId: 'p-brahma', costoUnitario: 25374.35, impuestoInterno: 3524.6625 }],
    });
  });

  it('does not send a CAE due date without a CAE, and checks the amounts', () => {
    const noCae = loadBodyFrom({ ...delinter, caeVencimiento: '2026-08-01' }, [brahma], () => false);
    if (!noCae.ok) throw new Error(noCae.message);
    expect(noCae.body).not.toHaveProperty('caeVencimiento');
    expect(loadBodyFrom({ ...delinter, percepciones: '-5' }, [brahma], () => false)).toEqual({
      ok: false,
      message: 'Revisá las percepciones.',
    });
  });
});

describe('the date read from the photo', () => {
  const reading = {
    preciosSinIva: true,
    total: 273821.02,
    impuestosInternos: 28197.3,
    percepciones: 0,
    encabezado: {
      tipo: 'FACTURA' as const,
      letra: 'A',
      puntoVenta: 8,
      numero: 10294,
      fecha: '2026-12-07',
      vencimiento: null,
      cuitEmisor: null,
      nombreEmisor: null,
      cuitReceptor: null,
      cae: '76123456789012',
      caeVencimiento: '2026-12-17',
    },
    renglones: [],
    lectura: { proveedor: 'anthropic', modelo: 'm', cupoRestante: 1 },
  };

  it('replaces today with the printed date when the number is blank or the same', () => {
    const today = { ...header, numero: '', fecha: '2026-12-28', importe: '' };
    expect(headerFromReading(today, reading)).toMatchObject({
      fecha: '2026-12-07',
      numero: '0008-00010294',
      caeVencimiento: '2026-12-17',
      impuestosInternos: '28197,3',
    });
    expect(headerFromReading({ ...today, numero: '8-10294' }, reading).fecha).toBe('2026-12-07');
    expect(headerFromReading({ ...today, numero: '0001-00000001' }, reading).fecha).toBe('2026-12-28');
  });
});

describe('plan v2 stage A — a document made out to someone else', () => {
  const qrOf = (receptor: QrReading['receptor']): QrReading => ({
    encabezado: {
      cuit: '30712345674',
      fecha: '2026-12-07',
      puntoVenta: 8,
      numero: 475318,
      tipo: 'FACTURA',
      letra: 'B',
      importe: 14794.96,
      cae: '86496306037650',
      receptorDocumento: '20111111112',
    },
    receptor,
    proveedor: { id: 'prov-1', nombre: 'Delinter', activo: true },
    repetido: null,
  });
  const lines = [line(1, { productoId: 'p1', cantidad: '1', costo: '100' })];

  it('asks before loading it, then sends the receiver with the note', () => {
    const read = headerFromQr(header, qrOf('OTRO'));
    expect(read).toMatchObject({ cuitTercero: '20111111112', terceroConfirmado: false });
    const asked = loadBodyFrom({ ...read, importe: '100' }, lines, () => false);
    expect(asked).toMatchObject({ ok: false, message: expect.stringContaining('20111111112') });
    const sent = loadBodyFrom({ ...read, importe: '100', terceroConfirmado: true }, lines, () => false);
    if (!sent.ok) throw new Error(sent.message);
    expect(sent.body).toMatchObject({ cuitReceptor: '20111111112' });
  });

  it('says nothing for the Business’s own CUIT or without one to compare', () => {
    for (const status of ['NEGOCIO', 'SIN_DATO', undefined] as const) {
      const read = headerFromQr(header, qrOf(status));
      expect(read.cuitTercero).toBe('');
      const sent = loadBodyFrom({ ...read, importe: '100' }, lines, () => false);
      if (!sent.ok) throw new Error(sent.message);
      expect(sent.body).not.toHaveProperty('cuitReceptor');
    }
  });
});

describe('plan v2 stage C: products made from the document', () => {
  it('the suggested sale price is the cost with IVA plus 30%, editable', () => {
    expect(DEFAULT_MARKUP).toBe(30);
    expect(suggestedPrice({ costo: '100', alicuota: '21' }, true)).toBe(157.3);
    expect(suggestedPrice({ costo: '121', alicuota: '21' }, false)).toBe(157.3);
    expect(suggestedPrice({ costo: '100', alicuota: '21' }, false, 0, 50)).toBe(150);
    expect(suggestedPrice({ costo: '100', alicuota: '21' }, false, 10)).toBe(143);
  });

  it('no cost, no suggested price', () => {
    expect(suggestedPrice({ costo: '', alicuota: '21' }, false)).toBeNull();
    expect(suggestedPrice({ costo: '0', alicuota: '21' }, false)).toBeNull();
    expect(suggestedPrice({ costo: '100', alicuota: '21' }, false, 0, -5)).toBeNull();
  });

  it('only the lines without a product that say what it is are made', () => {
    const lines = [
      { ...emptyLine(1), descripcion: 'Takis' },
      { ...emptyLine(2), descripcion: 'Doritos', productoId: 'p-1' },
      { ...emptyLine(3), codigo: '7790' },
      emptyLine(4),
    ];
    expect(linesWithoutProduct(lines).map((l) => l.key)).toEqual([1, 3]);
  });
});

describe('plan v2 stage B — a supplier made from its first invoice', () => {
  it('offers to make the issuer of a QR or a photo that is not a supplier yet', () => {
    const qr: QrReading = {
      encabezado: { cuit: '30712345671', fecha: '2026-12-07', puntoVenta: 8, numero: 1, tipo: 'FACTURA', letra: 'A', importe: 100, cae: '1' },
      proveedor: null,
      repetido: null,
    };
    expect(supplierToMake(qr)).toEqual({ cuit: '30712345671', nombre: '' });
    expect(supplierToMake({ ...qr, proveedor: { id: 'p', nombre: 'D', activo: true } })).toBeNull();
    const photo = {
      preciosSinIva: true,
      total: 100,
      renglones: [],
      lectura: { proveedor: 'anthropic', modelo: 'm', cupoRestante: 1 },
      proveedor: null,
      encabezado: {
        tipo: 'FACTURA', letra: 'A', puntoVenta: 8, numero: 1, fecha: null, vencimiento: null,
        cuitEmisor: '30712345671', nombreEmisor: 'DELINTER SA', cuitReceptor: null, cae: null,
      },
    } as DocumentReading;
    expect(supplierToMake(photo)).toEqual({ cuit: '30712345671', nombre: 'DELINTER SA' });
    expect(supplierToMake({ ...photo, encabezado: { ...photo.encabezado!, cuitEmisor: null } })).toBeNull();
  });
});
