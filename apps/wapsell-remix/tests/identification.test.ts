import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  approvalSummary,
  correctionBodyFrom,
  labelsToPrint,
  paperWidthFrom,
  parseQuantity,
  printItemsFrom,
  qrSizeMm,
  reconciliationCsv,
  scanBodyFrom,
  scanMessage,
  signed,
  type PrintLabel,
  type ReconciliationRow,
  UNKNOWN_CODE,
  attachBodyFrom,
  unknownReadFrom,
} from '../app/utils/identification';
import { cameraReaderFor } from '../app/components/panel/InventoryScan';
import { FEEDBACK, signalRead } from '../app/utils/scan-feedback';
import { activeNav, navGroups } from '../app/components/panel/AppShell';
import { action as labelsAction } from '../app/routes/_business.panel.inventario_.etiquetas';
import { loader as qrLoader } from '../app/routes/_customer.tienda_.$slug_.p.$token';
import { action as scanAction } from '../app/routes/_business.panel.inventario_.sesiones_.$sesionId';
import { ok, postTo, runRoute, stubApi } from './helpers/route';

// SSD-INV-QR-001: etiquetas y QR, inventario por escaneo.

const KEY = '0b1e2f3a-4b5c-4d6e-8f70-112233445566';
const form = (pairs: Array<[string, string]>) => {
  const data = new FormData();
  for (const [key, value] of pairs) data.append(key, value);
  return data;
};

describe('etiquetas', () => {
  it('reads the ticked products with their copies', () => {
    expect(printItemsFrom(form([['producto', 'a'], ['producto', 'b'], ['copias-a', '3']]))).toEqual({
      ok: true,
      items: [
        { productoId: 'a', copias: 3 },
        { productoId: 'b', copias: 1 },
      ],
      total: 4,
    });
  });

  it('refuses no products, copies out of range and too many labels', () => {
    expect(printItemsFrom(form([]))).toMatchObject({ ok: false });
    expect(printItemsFrom(form([['producto', 'a'], ['copias-a', '0']]))).toMatchObject({ ok: false });
    expect(printItemsFrom(form([['producto', 'a'], ['copias-a', '2.5']]))).toMatchObject({ ok: false });
    const many: Array<[string, string]> = [];
    for (let i = 0; i < 41; i++) many.push(['producto', `p${i}`], [`copias-p${i}`, '50']);
    expect(printItemsFrom(form(many))).toMatchObject({ ok: false, message: expect.stringContaining('2000') });
  });

  it('prints one label per copy and leaves out a label whose QR was replaced', () => {
    const label = (productoId: string, copias: number, vigente = true): PrintLabel => ({
      productoId,
      nombre: productoId,
      codigoInterno: productoId,
      copias,
      vigente,
      qr: { identificadorId: productoId, token: 'X', codigo: 'WPS-X', url: 'u' },
    });
    expect(labelsToPrint([label('a', 2), label('b', 3, false), label('c', 1)]).map((l) => l.productoId)).toEqual(['a', 'a', 'c']);
  });

  it('uses 58 mm unless 80 is chosen, with a bigger QR on 80 mm', () => {
    expect(paperWidthFrom(form([['anchoPapel', '80']]))).toBe(80);
    expect(paperWidthFrom(form([['anchoPapel', 'x']]))).toBe(58);
    expect(qrSizeMm(80)).toBeGreaterThan(qrSizeMm(58));
  });
});

describe('inventario por escaneo', () => {
  it('reads quantities as people type them', () => {
    expect(parseQuantity('24')).toBe(24);
    expect(parseQuantity('1,5')).toBe(1.5);
    expect(parseQuantity('1.250,5')).toBe(1250.5);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
    expect(parseQuantity('1,2345')).toBeNull();
  });

  it('builds a read: one per scan, or the quantity typed', () => {
    expect(scanBodyFrom(form([['codigo', ' WPS-7KX9M2QA '], ['clave', KEY], ['fuente', 'CAMARA']]))).toEqual({
      ok: true,
      body: { codigo: 'WPS-7KX9M2QA', fuente: 'CAMARA', claveIdempotencia: KEY },
    });
    expect(scanBodyFrom(form([['codigo', '779'], ['clave', KEY], ['cantidad', '24']]))).toMatchObject({
      ok: true,
      body: { cantidad: 24, fuente: 'LECTOR' },
    });
    expect(scanBodyFrom(form([['codigo', ''], ['clave', KEY]]))).toMatchObject({ ok: false });
    expect(scanBodyFrom(form([['codigo', '779'], ['clave', 'x']]))).toMatchObject({ ok: false });
  });

  it('a correction needs a reason and may set zero', () => {
    const base: Array<[string, string]> = [['conteoId', KEY], ['clave', KEY]];
    expect(correctionBodyFrom(form([...base, ['cantidad', '0'], ['motivo', 'No había']]))).toMatchObject({ ok: true, body: { cantidad: 0 } });
    expect(correctionBodyFrom(form([...base, ['cantidad', '3'], ['motivo', ' ']]))).toMatchObject({ ok: false });
  });

  it('says what a read counted, and a box its units', () => {
    const result = {
      lectura: { id: 'l', tipo: 'MANUAL', cantidad: 12, createdAt: '' },
      producto: { id: 'p', nombre: 'Coca-Cola 2,25 L', codigoInterno: 'BEB-1', unidadBase: 'UNIDAD', controlaVencimiento: false },
      presentacion: { id: 'x', nombre: 'Pack x6' },
      conteo: { id: 'c', cantidadContada: 15 },
      aviso: null,
    };
    expect(scanMessage(result)).toBe('Coca-Cola 2,25 L: 15 contadas (Pack x6: +12).');
    expect(signed(-4)).toBe('−4');
    expect(signed(3)).toBe('+3');
  });

  it('exports the differences with ; for Excel and says what approving does', () => {
    const row = (over: Partial<ReconciliationRow>): ReconciliationRow => ({
      conteoId: 'c',
      producto: { id: 'p', nombre: 'Arroz; 1 kg', codigoInterno: 'ALM-1', unidadBase: 'UNIDAD', controlaVencimiento: false },
      teorico: 30,
      fisico: 26,
      diferencia: -4,
      stockActual: 30,
      cambioDesdeCierre: false,
      seAjusta: true,
      ...over,
    });
    const csv = reconciliationCsv([row({})]).split('\n');
    expect(csv[0]).toBe('Código;Producto;Unidad;Teórico;Físico;Diferencia;Se ajusta');
    expect(csv[1]).toBe('ALM-1;"Arroz; 1 kg";UNIDAD;30;26;−4;Sí');
    expect(approvalSummary({ productos: 3, conDiferencia: 2, aAjustar: 1, porLote: 1, cambiaronDesdeCierre: 0 })).toContain('lote por lote');
    expect(approvalSummary({ productos: 3, conDiferencia: 0, aAjustar: 0, porLote: 0, cambiaronDesdeCierre: 0 })).toContain('No hay diferencias');
  });
});

describe('panel', () => {
  it('shows Etiquetas y QR in Productos and Inventarios in Inventario, for stock roles only (SSD-PINV-001)', () => {
    const tabs = (role: string, key: string) => navGroups('es', role).find((g) => g.key === key)?.tabs.map((t) => t.label) ?? [];
    expect(tabs('GESTOR_DE_STOCK', 'productos')).toContain('Etiquetas y QR');
    expect(tabs('GESTOR_DE_STOCK', 'inventario')).toContain('Inventarios');
    expect(tabs('VENDEDOR', 'productos')).not.toContain('Etiquetas y QR');
    expect(tabs('VENDEDOR', 'inventario')).not.toContain('Inventarios');
    const active = activeNav(navGroups('es', 'OWNER'), '/panel/inventario/sesiones/abc/diferencias');
    expect(active.tab?.label).toBe('Inventarios');
  });
});

describe('routes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('preparing labels posts the job with its key and opens its print view', async () => {
    const api = stubApi();
    api.mockResolvedValue(ok({ id: 'job-1' }));
    const response = await postTo(labelsAction, 'inventario/etiquetas', [
      ['intent', 'imprimir'],
      ['clave', KEY],
      ['anchoPapel', '80'],
      ['producto', 'p-1'],
      ['copias-p-1', '2'],
    ]);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/panel/inventario/etiquetas/imprimir/job-1');
    const [url, init] = api.mock.calls[0];
    expect(url).toBe('http://api.test/catalogo/etiquetas/impresiones');
    expect(JSON.parse(String(init?.body))).toEqual({ anchoPapel: 80, claveIdempotencia: KEY, items: [{ productoId: 'p-1', copias: 2 }] });
  });

  it('a read goes to the session with its key, and the answer says what was counted', async () => {
    const api = stubApi();
    api.mockResolvedValue(
      ok({
        lectura: { id: 'l', tipo: 'ESCANEO', cantidad: 1, createdAt: '' },
        producto: { id: 'p', nombre: 'Yerba', codigoInterno: 'Y', unidadBase: 'UNIDAD', controlaVencimiento: false },
        presentacion: null,
        conteo: { id: 'c', cantidadContada: 3 },
        aviso: null,
      }),
    );
    const response = await postTo(scanAction, 'inventario/sesiones/s-1', [
      ['intent', 'leer'],
      ['codigo', 'WPS-7KX9M2QA'],
      ['fuente', 'LECTOR'],
      ['clave', KEY],
    ]);
    // postTo has no route params: the session id comes from the route in the app.
    expect(api.mock.calls[0][0]).toMatch(/\/inventario\/sesiones\/.*\/lecturas$/);
    expect(await response.json()).toMatchObject({ ok: true, message: 'Yerba: 3 contadas.' });
  });

  it('the public QR opens the product page, or says it is not available', async () => {
    const api = stubApi();
    api.mockResolvedValueOnce(ok({ disponible: true, productoId: 'p-9' }));
    const request = new Request('http://app.test/tienda/almacen/p/7KX9M2QA');
    const redirected = await runRoute(qrLoader, { request, params: { slug: 'almacen', token: '7KX9M2QA' }, context: {} }).catch((thrown) => thrown);
    expect(redirected).toBeInstanceOf(Response);
    expect((redirected as Response).headers.get('Location')).toBe('/tienda/almacen/producto/p-9');
    expect(api.mock.calls[0][0]).toBe('http://api.test/almacen/tienda/qr/7KX9M2QA');

    api.mockResolvedValueOnce(ok({ disponible: false }));
    const notAvailable = await runRoute(qrLoader, { request, params: { slug: 'almacen', token: '7KX9M2QA' }, context: {} });
    expect(notAvailable).toMatchObject({ init: { status: 404 } });
  });
});

// D-INVQR-03, 09, 10, 11 (approved by the Owner on 2026-12-22): one scanner for iPhone, Android
// and the scanner gun; an unknown code can be attached to a product from the count.
describe('escáner universal', () => {
  afterEach(() => vi.unstubAllGlobals());
  const PRODUCT = '9c2d3e4f-5a6b-4c7d-8e9f-a0b1c2d3e4f5';
  const notFound = (code: string) =>
    new Response(JSON.stringify({ statusCode: 404, code, message: 'No encontramos un producto con ese código.' }), { status: 404 });

  it('the camera uses the browser reader where there is one, ZXing where not (iPhone), and nothing without https', () => {
    expect(cameraReaderFor({ secure: true, camera: true, nativeFormats: ['qr_code', 'ean_13'] })).toBe('NAVEGADOR');
    expect(cameraReaderFor({ secure: true, camera: true, nativeFormats: null })).toBe('LIBRERIA');
    // A browser that reads barcodes but not QR (some desktops) still needs the library.
    expect(cameraReaderFor({ secure: true, camera: true, nativeFormats: ['ean_13'] })).toBe('LIBRERIA');
    expect(cameraReaderFor({ secure: false, camera: true, nativeFormats: ['qr_code'] })).toBe('NINGUNO');
    expect(cameraReaderFor({ secure: true, camera: false, nativeFormats: null })).toBe('NINGUNO');
  });

  it('attaching asks for a product and the code, without a type (the API deduces it)', () => {
    expect(attachBodyFrom(form([['productoId', PRODUCT], ['codigo', ' 7791234567898 ']]))).toEqual({
      ok: true,
      productoId: PRODUCT,
      body: { valor: '7791234567898' },
    });
    expect(attachBodyFrom(form([['productoId', 'x'], ['codigo', '779']]))).toMatchObject({ ok: false });
    expect(attachBodyFrom(form([['productoId', PRODUCT], ['codigo', '  ']]))).toMatchObject({ ok: false });
    expect(attachBodyFrom(form([['productoId', PRODUCT], ['codigo', 'x'.repeat(81)]]))).toMatchObject({ ok: false });
    expect(unknownReadFrom(form([['codigo', ' granel-07 '], ['fuente', 'CAMARA'], ['cantidad', '2']]))).toEqual({
      codigo: 'granel-07',
      fuente: 'CAMARA',
      cantidad: '2',
    });
    expect(unknownReadFrom(form([['codigo', 'x'], ['fuente', 'OTRA']])).fuente).toBe('LECTOR');
  });

  it('an unknown code does not count and comes back so the screen can offer to attach it', async () => {
    const api = stubApi();
    api.mockResolvedValue(notFound(UNKNOWN_CODE));
    const response = await postTo(scanAction, 'inventario/sesiones/s-1', [
      ['intent', 'leer'],
      ['codigo', '7791234567898'],
      ['fuente', 'CAMARA'],
      ['clave', KEY],
    ]);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({
      ok: false,
      desconocido: { codigo: '7791234567898', fuente: 'CAMARA', cantidad: '' },
    });
  });

  it('a replaced or unknown Wapsell QR is an error, not an offer to attach', async () => {
    const api = stubApi();
    api.mockResolvedValue(notFound('QR_NO_ENCONTRADO'));
    const response = await postTo(scanAction, 'inventario/sesiones/s-1', [
      ['intent', 'leer'],
      ['codigo', 'WPS-ZZZZ2345'],
      ['fuente', 'LECTOR'],
      ['clave', KEY],
    ]);
    const body = await response.json();
    expect(body.ok).toBe(false);
    expect(body.desconocido).toBeUndefined();
  });

  it('«Asociar y contar» attaches the code to the product and then counts the read', async () => {
    const api = stubApi();
    api.mockResolvedValueOnce(ok({ id: 'i-1' }));
    api.mockResolvedValueOnce(
      ok({
        lectura: { id: 'l', tipo: 'ESCANEO', cantidad: 2, createdAt: '' },
        producto: { id: PRODUCT, nombre: 'Arroz', codigoInterno: 'A', unidadBase: 'UNIDAD', controlaVencimiento: false },
        presentacion: null,
        conteo: { id: 'c', cantidadContada: 2 },
        aviso: null,
      }),
    );
    const response = await postTo(scanAction, 'inventario/sesiones/s-1', [
      ['intent', 'asociar'],
      ['productoId', PRODUCT],
      ['codigo', '7791234567898'],
      ['fuente', 'CAMARA'],
      ['cantidad', '2'],
      ['clave', KEY],
    ]);
    const [attachUrl, attachInit] = api.mock.calls[0];
    expect(attachUrl).toBe(`http://api.test/catalogo/productos/${PRODUCT}/identificadores`);
    expect(JSON.parse(String(attachInit?.body))).toEqual({ valor: '7791234567898' });
    expect(api.mock.calls[1][0]).toMatch(/\/inventario\/sesiones\/.*\/lecturas$/);
    expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toEqual({ codigo: '7791234567898', fuente: 'CAMARA', claveIdempotencia: KEY, cantidad: 2 });
    expect(await response.json()).toMatchObject({ ok: true, message: 'Código asociado. Arroz: 2 contadas.' });
  });

  it('if attaching fails nothing is counted and the code stays on screen; if only the count fails, it says so', async () => {
    const api = stubApi();
    api.mockResolvedValueOnce(new Response(JSON.stringify({ statusCode: 409, message: 'Ese código ya es de otro producto.' }), { status: 409 }));
    const refused = await postTo(scanAction, 'inventario/sesiones/s-1', [
      ['intent', 'asociar'],
      ['productoId', PRODUCT],
      ['codigo', '7791234567898'],
      ['fuente', 'LECTOR'],
      ['clave', KEY],
    ]);
    expect(api).toHaveBeenCalledTimes(1);
    expect(await refused.json()).toMatchObject({ ok: false, message: 'Ese código ya es de otro producto.', desconocido: { codigo: '7791234567898' } });

    api.mockReset();
    api.mockResolvedValueOnce(ok({ id: 'i-1' }));
    api.mockResolvedValueOnce(new Response(JSON.stringify({ statusCode: 409, message: 'El inventario ya está cerrado.' }), { status: 409 }));
    const halfway = await postTo(scanAction, 'inventario/sesiones/s-1', [
      ['intent', 'asociar'],
      ['productoId', PRODUCT],
      ['codigo', '7791234567898'],
      ['fuente', 'LECTOR'],
      ['clave', KEY],
    ]);
    expect((await halfway.json()).message).toMatch(/quedó asociado, pero no se contó/);
  });

  it('a read that counted beeps once and vibrates short; one that did not, low and longer', () => {
    expect(FEEDBACK.ok.tones).toHaveLength(1);
    expect(FEEDBACK.error.tones.length).toBeGreaterThan(1);
    expect(FEEDBACK.error.tones[0].hz).toBeLessThan(FEEDBACK.ok.tones[0].hz);
    const vibrate = vi.fn(() => true);
    vi.stubGlobal('navigator', { vibrate });
    signalRead('error');
    expect(vibrate).toHaveBeenCalledWith(FEEDBACK.error.vibrate);
    // Without vibration (iPhone) and without sound unlocked, nothing breaks.
    vi.stubGlobal('navigator', {});
    expect(() => signalRead('ok')).not.toThrow();
  });
});
