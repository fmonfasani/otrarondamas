import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { activeSuppliers, parseDocumentNumber, receivedValue, supplierDocumentFrom } from '../app/utils/inventory';
import { action as ordersAction, loader as ordersLoader } from '../app/routes/_business.panel.compras';
import { loader as suppliersLoader } from '../app/routes/_business.panel.compras_.proveedores';
import { loader as suggestionLoader } from '../app/routes/_business.panel.compras_.sugerencia';
import { loader as payablesLoader } from '../app/routes/_business.panel.compras_.a-pagar';
import { loader as documentsLoader } from '../app/routes/_business.panel.compras_.documentos';
import { action as loadingAction } from '../app/routes/_business.panel.compras_.documentos_.carga';

type Loader = typeof ordersLoader;

async function load(loader: Loader, path: string) {
  const request = new Request(`http://app.test/panel/${path}`, { headers: { Cookie: await sessionCookie() } });
  try {
    return toResponse(await runRoute(loader as never, { request, params: { lang: 'es' }, context: {} }));
  } catch (thrown) {
    if (thrown instanceof Response) return thrown;
    throw thrown;
  }
}

describe('Compras module routes (D-PROC-02)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends the links of the old single screen to their own tab, keeping the rest of the query', async () => {
    stubApi();
    const suppliers = await load(ordersLoader, 'compras?tab=proveedores&p=prov-1');
    expect(suppliers.status).toBe(302);
    expect(suppliers.headers.get('Location')).toBe('/panel/compras/proveedores?p=prov-1');
    const suggestion = await load(ordersLoader, 'compras?tab=sugerencia');
    expect(suggestion.headers.get('Location')).toBe('/panel/compras/sugerencia');
  });

  it('opens a supplier record on the Proveedores tab', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok([]));
    const response = await load(suppliersLoader, 'compras/proveedores?p=prov-1');
    await expect(response.json()).resolves.toMatchObject({ tab: 'proveedores', supplierId: 'prov-1' });
    expect(api.mock.calls.map((call) => call[0])).toContain('http://api.test/proveedores/prov-1/productos');
  });

  it('asks for the suggestion only on its tab', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok([]));
    await expect((await load(suggestionLoader, 'compras/sugerencia')).json()).resolves.toMatchObject({ tab: 'sugerencia' });
    expect(api.mock.calls.map((call) => call[0])).toContain('http://api.test/sugerencia-compra');
    api.mockClear();
    await expect((await load(ordersLoader, 'compras?p=prov-1')).json()).resolves.toMatchObject({ tab: 'compras', supplierId: null });
    expect(api.mock.calls.map((call) => call[0])).not.toContain('http://api.test/sugerencia-compra');
  });
});

describe('supplier standing (D-PROC-15)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('offers only active suppliers for a new order; an older API without the flag counts as active', () => {
    expect(activeSuppliers([{ id: 'a', activo: true }, { id: 'b', activo: false }, { id: 'c' }]).map((s) => s.id)).toEqual(['a', 'c']);
  });

  it('deactivates with its reason and reactivates', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ id: 'prov-1' }));
    const off = await postTo(ordersAction, 'compras/proveedores?p=prov-1', [['intent', 'deactivateSupplier'], ['proveedorId', 'prov-1'], ['motivo', ' Dejó de vendernos ']]);
    await expect(off.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0]).toEqual(['http://api.test/proveedores/prov-1/baja', expect.objectContaining({ method: 'POST', body: JSON.stringify({ motivo: 'Dejó de vendernos' }) })]);
    await postTo(ordersAction, 'compras/proveedores?p=prov-1', [['intent', 'reactivateSupplier'], ['proveedorId', 'prov-1']]);
    expect(api.mock.calls[1][0]).toBe('http://api.test/proveedores/prov-1/reactivar');
  });

  it('asks for the reason before calling the API', async () => {
    const api = stubApi();
    const response = await postTo(ordersAction, 'compras/proveedores', [['intent', 'deactivateSupplier'], ['proveedorId', 'prov-1'], ['motivo', 'no']]);
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });
});

describe('supplier documents and «A pagar» (D-PROC-05, D-PROC-20)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads the number as printed, with or without the point of sale', () => {
    expect(parseDocumentNumber('0008-00010294')).toEqual({ puntoVenta: 8, numero: 10294 });
    expect(parseDocumentNumber(' 5 - 89818 ')).toEqual({ puntoVenta: 5, numero: 89818 });
    expect(parseDocumentNumber('850')).toEqual({ puntoVenta: 0, numero: 850 });
    expect(parseDocumentNumber('A-12')).toBeNull();
    expect(parseDocumentNumber('0000-00000000')).toBeNull();
  });

  it('values what was received at each line cost', () => {
    expect(receivedValue({ CompraItem: [{ cantidadRecibida: '3', costoUnitario: '817.09' }, { cantidadRecibida: '0', costoUnitario: '10' }] } as never)).toBe(2451.27);
  });

  it('builds the document applied whole to its order, with an Argentine amount', () => {
    const form = new FormData();
    for (const [k, v] of [['tipo', 'FACTURA'], ['letra', 'A'], ['numero', '0008-00010294'], ['fecha', '2026-12-20'], ['importe', '513.600,00'], ['compraId', 'c-1'], ['proveedorId', 'p-1'], ['cae', '7652 1234 5678 90'], ['motivo', 'Faltó el Malbec']]) form.set(k, v);
    const parsed = supplierDocumentFrom(form);
    expect(parsed).toEqual({
      ok: true,
      proveedorId: 'p-1',
      body: {
        tipo: 'FACTURA', letra: 'A', puntoVenta: 8, numero: 10294, fecha: '2026-12-20', importe: 513600,
        cae: '76521234567890', sinAutorizacion: false, motivo: 'Faltó el Malbec',
        compras: [{ compraId: 'c-1', importeAplicado: 513600 }],
      },
    });
    form.set('cae', '123');
    expect(supplierDocumentFrom(form)).toMatchObject({ ok: false });
  });

  it('asks for what is owed only on its tab, and posts the document to the supplier', async () => {
    const api = stubApi();
    api.mockImplementation(async (url: string) => ok(url.endsWith('/compras/a-pagar') ? { hoy: '2026-12-28', total: '0', vencido: '0', estaSemana: '0', ordenes: [] } : []));
    await expect((await load(payablesLoader, 'compras/a-pagar')).json()).resolves.toMatchObject({ tab: 'a-pagar', payables: { ordenes: [] } });
    expect(api.mock.calls.map((call) => call[0])).toContain('http://api.test/compras/a-pagar');

    api.mockClear();
    api.mockImplementation(async () => ok({ etiqueta: 'Factura A 0008-00010294', vencimiento: '2027-01-19' }));
    const response = await postTo(ordersAction, 'compras?c=c-1', [['intent', 'createDocument'], ['tipo', 'FACTURA'], ['letra', 'A'], ['numero', '8-10294'], ['fecha', '2026-12-20'], ['importe', '1000'], ['compraId', 'c-1'], ['proveedorId', 'p-1']]);
    await expect(response.json()).resolves.toEqual({ ok: true, message: 'Cargaste: Factura A 0008-00010294. Vence el 19/01/2027.' });
    expect(api.mock.calls[0][0]).toBe('http://api.test/proveedores/p-1/documentos');
  });

  it('SSD-PROC-DOC-001 E1: the documents tab lists every supplier’s latest ones, and a load goes to its supplier', async () => {
    const api = stubApi();
    api.mockImplementation(async (url: string) => ok(url.endsWith('/compras/documentos') ? [{ id: 'd-1', etiqueta: 'Factura A 0008-00010294', hojas: [] }] : []));
    await expect((await load(documentsLoader, 'compras/documentos')).json()).resolves.toMatchObject({
      tab: 'documentos',
      recentDocuments: [{ id: 'd-1' }],
    });
    expect(api.mock.calls.map((call) => call[0])).toEqual(
      expect.arrayContaining(['http://api.test/compras/documentos', 'http://api.test/catalogo/productos?activo=true']),
    );

    api.mockClear();
    api.mockImplementation(async () =>
      ok({ documento: { id: 'd-2', etiqueta: 'Factura A 0008-00010295' }, compra: { id: 'c-9', numero: 12, estado: 'RECIBIDA', saldo: '800' }, faltante: '200' }),
    );
    const body = JSON.stringify({ tipo: 'FACTURA', renglones: [] });
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'load'], ['proveedorId', 'p-1'], ['cuerpo', body]]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'load', documento: { id: 'd-2' }, faltante: '200', proveedorId: 'p-1' });
    expect(api.mock.calls[0][0]).toBe('http://api.test/proveedores/p-1/documentos/cargar');
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'POST', body });
  });

  it('D-DOC-10: a line’s new product is made by the quick create, marked as made from a document', async () => {
    const api = stubApi();
    const hierarchy = {
      familias: [{ id: 'f-1', nombre: 'Snacks', prefijo: 'SNK' }],
      subfamilias: [{ id: 's-1', nombre: 'General', prefijo: 'GEN', familiaId: 'f-1' }],
      tipos: [{ id: 't-1', nombre: 'General', prefijo: 'GEN', subfamiliaId: 's-1' }],
      subtipos: [{ id: 'u-1', nombre: 'General', prefijo: 'GEN', tipoId: 't-1' }],
    };
    api.mockImplementation(async (url: string) =>
      ok(url.endsWith('/catalogo/jerarquia') ? hierarchy : { producto: { id: 'p-9', nombre: 'Takis', codigoInterno: 'SNK-1', costo: '70', controlaVencimiento: false } }),
    );
    const response = await postTo(loadingAction, 'compras/documentos/carga', [
      ['intent', 'create'],
      ['linea', '3'],
      ['claveIdempotencia', '8f6f0b8e-1d7a-4c51-9b51-0f3a2f8d1e11'],
      ['nombre', 'Takis'],
      ['subfamiliaId', 's-1'],
      ['unidadBase', 'UNIDAD'],
      ['costo', '70'],
      ['precioMinorista', '120'],
      ['controlaVencimiento', 'false'],
      ['crearQr', 'false'],
    ]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'create', linea: '3', producto: { id: 'p-9' } });
    const sent = api.mock.calls.find((call) => String(call[0]).endsWith('/catalogo/productos/alta-rapida'));
    expect(JSON.parse(String(sent?.[1]?.body))).toMatchObject({ desdeDocumento: true, familiaId: 'f-1', subtipoId: 'u-1', costo: 70, precioMinorista: 120 });
  });

  it('plan v2 stage C: every line without a product is made at once; one that fails is told and the rest are made', async () => {
    const api = stubApi();
    const hierarchy = {
      familias: [{ id: 'f-1', nombre: 'Snacks', prefijo: 'SNK' }],
      subfamilias: [{ id: 's-1', nombre: 'General', prefijo: 'GEN', familiaId: 'f-1' }],
      tipos: [{ id: 't-1', nombre: 'General', prefijo: 'GEN', subfamiliaId: 's-1' }],
      subtipos: [{ id: 'u-1', nombre: 'General', prefijo: 'GEN', tipoId: 't-1' }],
    };
    api.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/catalogo/jerarquia')) return ok(hierarchy);
      const body = JSON.parse(String(init?.body));
      if (body.nombre === 'Repetido') return new Response(JSON.stringify({ message: 'Ya existe un producto con ese nombre.' }), { status: 409 });
      return ok({ producto: { id: `p-${body.nombre}`, nombre: body.nombre, codigoInterno: 'SNK-1', costo: String(body.costo), controlaVencimiento: false } });
    });
    const productos = [
      { linea: '1', clave: '8f6f0b8e-1d7a-4c51-9b51-0f3a2f8d1e21', nombre: 'Takis', costo: '70', precio: '109,82' },
      { linea: '2', clave: '8f6f0b8e-1d7a-4c51-9b51-0f3a2f8d1e22', nombre: 'Repetido', costo: '50', precio: '78,65' },
      { linea: '3', clave: 'no-es-uuid', nombre: 'Sin clave', costo: '50', precio: '78,65' },
    ];
    const response = await postTo(loadingAction, 'compras/documentos/carga', [
      ['intent', 'createMany'],
      ['subfamiliaId', 's-1'],
      ['productos', JSON.stringify(productos)],
    ]);
    const answer = await response.json();
    expect(answer).toMatchObject({ ok: true, intent: 'createMany', creados: [{ linea: '1', producto: { id: 'p-Takis' } }] });
    expect(answer.errores).toEqual([
      { linea: '2', nombre: 'Repetido', message: 'Ya existe un producto con ese nombre.' },
      { linea: '3', nombre: 'Sin clave', message: 'Recargá la página y probá de nuevo.' },
    ]);
    const sent = api.mock.calls.filter((call) => String(call[0]).endsWith('/catalogo/productos/alta-rapida'));
    expect(sent).toHaveLength(2);
    expect(JSON.parse(String(sent[0][1]?.body))).toMatchObject({ desdeDocumento: true, unidadBase: 'UNIDAD', costo: 70, precioMinorista: 109.82, subtipoId: 'u-1' });
  });

  it('plan v2 stage C: no lines to make is refused', async () => {
    stubApi();
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'createMany'], ['subfamiliaId', 's-1'], ['productos', '[]']]);
    expect(response.status).toBe(400);
  });

  it('a category and subcategory typed while making the product are made first (OR-B4-028)', async () => {
    const api = stubApi();
    const hierarchy = {
      familias: [{ id: 'f-2', nombre: 'Cervezas', prefijo: 'CER' }],
      subfamilias: [
        { id: 's-2', nombre: 'General', prefijo: 'GEN', familiaId: 'f-2' },
        { id: 's-3', nombre: 'Retornables', prefijo: 'RET', familiaId: 'f-2' },
      ],
      tipos: [{ id: 't-3', nombre: 'General', prefijo: 'GEN', subfamiliaId: 's-3' }],
      subtipos: [{ id: 'u-3', nombre: 'General', prefijo: 'GEN', tipoId: 't-3' }],
    };
    api.mockImplementation(async (url: string) => {
      if (url.endsWith('/catalogo/jerarquia')) return ok(hierarchy);
      if (url.endsWith('/catalogo/categorias')) return ok({ id: 'f-2', subfamilias: [{ id: 's-2' }] });
      if (url.endsWith('/catalogo/categorias/f-2/subcategorias')) return ok({ id: 's-3' });
      return ok({ producto: { id: 'p-10', nombre: 'Brahma x12', codigoInterno: 'CER-1', costo: '34227', controlaVencimiento: false } });
    });
    const response = await postTo(loadingAction, 'compras/documentos/carga', [
      ['intent', 'create'],
      ['linea', '1'],
      ['claveIdempotencia', '8f6f0b8e-1d7a-4c51-9b51-0f3a2f8d1e12'],
      ['nombre', 'Brahma x12'],
      ['subfamiliaId', ''],
      ['nuevaCategoria', 'Cervezas'],
      ['nuevaSubcategoria', 'Retornables'],
      ['unidadBase', 'UNIDAD'],
      ['costo', '34227'],
      ['precioMinorista', '45000'],
      ['controlaVencimiento', 'false'],
      ['crearQr', 'false'],
    ]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'create', categoriaNueva: 'Cervezas › Retornables' });
    const urls = api.mock.calls.map((call) => String(call[0]));
    expect(urls.indexOf('http://api.test/catalogo/categorias')).toBeLessThan(urls.indexOf('http://api.test/catalogo/categorias/f-2/subcategorias'));
    const sent = api.mock.calls.find((call) => String(call[0]).endsWith('/catalogo/productos/alta-rapida'));
    expect(JSON.parse(String(sent?.[1]?.body))).toMatchObject({ familiaId: 'f-2', subfamiliaId: 's-3', subtipoId: 'u-3' });
  });

  it('E2: the documents tab asks whether AI is on; the photos are read for their supplier', async () => {
    const api = stubApi();
    api.mockImplementation(async (url: string) =>
      ok(url.endsWith('/negocio/ia') ? { disponible: true, habilitada: true, cupo: 200, usadas: 3, puedeCambiar: true } : []),
    );
    const page = await load(documentsLoader, 'compras/documentos');
    await expect(page.json()).resolves.toMatchObject({ ai: { habilitada: true, usadas: 3 } });

    api.mockClear();
    const reading = { preciosSinIva: true, total: 1210, renglones: [], lectura: { proveedor: 'anthropic', modelo: 'claude-haiku-5-5', cupoRestante: 196 } };
    api.mockImplementation(async () => ok(reading));
    const form = new FormData();
    form.append('intent', 'read');
    form.append('proveedorId', 'p-1');
    form.append('archivo', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], 'factura.jpg', { type: 'image/jpeg' }));
    const request = new Request('http://app.test/panel/compras/documentos/carga', {
      method: 'POST',
      body: form,
      headers: { Cookie: await sessionCookie() },
    });
    const response = toResponse(await runRoute(loadingAction as never, { request, params: { lang: 'es' }, context: {} }));
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'read', lectura: { total: 1210 } });
    expect(api.mock.calls[0][0]).toBe('http://api.test/proveedores/p-1/documentos/leer');
    const sent = api.mock.calls[0][1]?.body as FormData;
    expect(sent.getAll('hojas')).toHaveLength(1);
  });

  it('D-DOC-05: without a supplier chosen the whole document is read and the photo says who it is', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ preciosSinIva: true, total: 1210, renglones: [], proveedor: { id: 'p-1' }, lectura: { proveedor: 'anthropic', modelo: 'm', cupoRestante: 1 } }));
    const form = new FormData();
    form.append('intent', 'read');
    form.append('archivo', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], 'factura.jpg', { type: 'image/jpeg' }));
    const request = new Request('http://app.test/panel/compras/documentos/carga', {
      method: 'POST',
      body: form,
      headers: { Cookie: await sessionCookie() },
    });
    const response = toResponse(await runRoute(loadingAction as never, { request, params: { lang: 'es' }, context: {} }));
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'read', lectura: { proveedor: { id: 'p-1' } } });
    expect(api.mock.calls[0][0]).toBe('http://api.test/compras/documentos/leer');
  });

  it('an AI failure the API explains (503 with its code) reaches the person as it is; a bare 500 stays generic', async () => {
    const api = stubApi();
    const read = async () => {
      const form = new FormData();
      form.append('intent', 'read');
      form.append('archivo', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], 'factura.jpg', { type: 'image/jpeg' }));
      const request = new Request('http://app.test/panel/compras/documentos/carga', { method: 'POST', body: form, headers: { Cookie: await sessionCookie() } });
      return toResponse(await runRoute(loadingAction as never, { request, params: { lang: 'es' }, context: {} })).json();
    };
    api.mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'La IA no respondió. Probá de nuevo en un rato o cargá los renglones a mano.', code: 'IA_ERROR' }), { status: 503 }),
    );
    await expect(read()).resolves.toMatchObject({ ok: false, code: 'IA_ERROR', message: expect.stringContaining('La IA no respondió') });
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Internal server error' }), { status: 500 }));
    await expect(read()).resolves.toMatchObject({ ok: false, message: 'No pudimos completar la operación. Intenta de nuevo en unos minutos.' });
  });

  it('D-DOC-14: a supplier order or quote is created and issued as a purchase order', async () => {
    const api = stubApi();
    api.mockImplementation(async (url: string) =>
      ok(url.endsWith('/emitir') ? { id: 'c-9', numero: 41, estado: 'EMITIDA' } : { id: 'c-9', numero: null, estado: 'BORRADOR' }),
    );
    const cuerpo = JSON.stringify({ proveedorId: 'p-1', items: [{ productoId: 'x', cantidadPedida: 12, costoUnitario: 900 }] });
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'order'], ['cuerpo', cuerpo]]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'order', compra: { id: 'c-9', numero: 41, estado: 'EMITIDA' } });
    expect(api.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['http://api.test/compras', 'POST'],
      ['http://api.test/compras/c-9/emitir', 'POST'],
    ]);
    expect(api.mock.calls[0][1]?.body).toBe(cuerpo);
  });

  it('D-DOC-14: when issuing fails the order stays a draft and the page says so', async () => {
    const api = stubApi();
    api.mockImplementation(async (url: string) =>
      url.endsWith('/emitir')
        ? new Response(JSON.stringify({ message: 'El proveedor está dado de baja.' }), { status: 409 })
        : ok({ id: 'c-9', numero: null, estado: 'BORRADOR' }),
    );
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'order'], ['cuerpo', '{}']]);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'La orden quedó en borrador: El proveedor está dado de baja.' });
  });

  it('D-DOC-11: a combo is saved for the supplier and matched again by its code', async () => {
    const api = stubApi();
    const combo = { id: 'cb-1', codigo: 'CMB-7', descripcion: 'Combo', componentes: [] };
    api.mockImplementation(async (url: string) =>
      ok(url.endsWith('/emparejar') ? [{ producto: null, via: 'COMBO', sugerencias: [], combo }] : { id: 'cb-1' }),
    );
    const cuerpo = JSON.stringify({ codigo: 'CMB-7', descripcion: 'Combo', componentes: [] });
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'combo'], ['proveedorId', 'p-1'], ['linea', '4'], ['cuerpo', cuerpo]]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'combo', linea: '4', combo: { id: 'cb-1' } });
    expect(api.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([
      ['http://api.test/proveedores/p-1/combos', 'POST'],
      ['http://api.test/proveedores/p-1/documentos/emparejar', 'POST'],
    ]);
    expect(api.mock.calls[0][1]?.body).toBe(cuerpo);
    expect(api.mock.calls[1][1]?.body).toBe(JSON.stringify({ renglones: [{ codigo: 'CMB-7' }] }));
  });

  it('D-DOC-11: a combo is deleted from the screen', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ id: 'cb-1' }));
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'comboBorrado'], ['proveedorId', 'p-1'], ['comboId', 'cb-1']]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'comboBorrado', comboId: 'cb-1' });
    expect(api.mock.calls.map((c) => [c[0], c[1]?.method])).toEqual([['http://api.test/proveedores/p-1/combos/cb-1', 'DELETE']]);
  });

  it('D-DOC-11: a code that already is a product of the supplier is not saved as a combo', async () => {
    const api = stubApi();
    api.mockImplementation(async () => new Response(JSON.stringify({ message: 'Ese código ya es de un producto.', code: 'COMBO_CODIGO_DE_PRODUCTO' }), { status: 409 }));
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'combo'], ['proveedorId', 'p-1'], ['cuerpo', '{"codigo":"C-2"}']]);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'Ese código ya es de un producto.' });
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('D-ALTA-08: «Activar Sugerencias con IA» goes to the Owner’s switch', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ disponible: true, habilitada: true, cupo: 200, usadas: 0, puedeCambiar: true }));
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'ia'], ['habilitada', 'true']]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'ia', ia: { habilitada: true } });
    expect(api.mock.calls[0][0]).toBe('http://api.test/negocio/ia');
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ habilitada: true }) });
  });

  it('plan v2 stage B: makes the supplier of a first invoice from its CUIT and the name read', async () => {
    const api = stubApi();
    api.mockImplementation(async () =>
      ok({ proveedor: { id: 'p-9', nombre: 'DELINTER SA', activo: true }, creado: true, avisos: [] }),
    );
    const response = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'supplier'], ['cuit', '30712345671'], ['nombre', 'Delinter']]);
    await expect(response.json()).resolves.toMatchObject({ ok: true, intent: 'supplier', creado: true, proveedor: { id: 'p-9' } });
    expect(api.mock.calls[0][0]).toBe('http://api.test/compras/documentos/proveedor');
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'POST', body: JSON.stringify({ cuit: '30712345671', nombre: 'Delinter' }) });
  });

  it('D-DOC-07 (DOC-V06): reads how the supplier writes its quantities, sets it by hand or clears it', async () => {
    const api = stubApi();
    api.mockImplementation(async () => ok({ formato: { cantidad: 'BULTOS_PUNTO_UNIDADES', origen: 'APRENDIDO' } }));
    const read = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'formato'], ['proveedorId', 'p-1']]);
    await expect(read.json()).resolves.toMatchObject({ ok: true, intent: 'formato', proveedorId: 'p-1', formato: { cantidad: 'BULTOS_PUNTO_UNIDADES' } });
    expect(api.mock.calls[0][0]).toBe('http://api.test/proveedores/p-1/formato');
    expect(api.mock.calls[0][1]?.method ?? 'GET').toBe('GET');

    api.mockClear();
    await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'formato'], ['proveedorId', 'p-1'], ['cantidad', 'UNIDADES']]);
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ cantidad: 'UNIDADES' }) });

    api.mockClear();
    await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'formato'], ['proveedorId', 'p-1'], ['cantidad', '']]);
    expect(api.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ cantidad: null }) });

    api.mockClear();
    const bad = await postTo(loadingAction, 'compras/documentos/carga', [['intent', 'formato'], ['proveedorId', 'p-1'], ['cantidad', 'MEDIO']]);
    await expect(bad.json()).resolves.toMatchObject({ ok: false });
    expect(api).not.toHaveBeenCalled();
  });
});
