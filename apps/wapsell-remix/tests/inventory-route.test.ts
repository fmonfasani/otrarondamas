import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, stubApi } from './helpers/route';
import { action as inventoryAction } from '../app/routes/_business.panel.inventario';
import { action as purchasesAction } from '../app/routes/_business.panel.compras';
import {
  adjustmentFrom,
  daysUntil,
  expiryLabel,
  inventoryAbilities,
  noticeDaysFrom,
  pendingOf,
  purchaseItemsFrom,
  receiptItemsFrom,
  receptionMessage,
  stockCounts,
  suggestedBatchNumber,
} from '../app/utils/inventory';

const formOf = (pairs: Array<[string, string]>) => {
  const form = new FormData();
  for (const [k, v] of pairs) form.append(k, v);
  return form;
};

describe('inventory helpers', () => {
  it('mirrors the matrix: stock roles adjust and buy, Vendedor only views', () => {
    expect(inventoryAbilities('GESTOR_DE_STOCK')).toEqual({ adjust: true, setMinimum: true, purchases: true });
    expect(inventoryAbilities('VENDEDOR')).toEqual({ adjust: false, setMinimum: false, purchases: false });
  });

  it('turns direction + quantity + cause into a signed adjustment that follows the unit (D-INV-04)', () => {
    expect(adjustmentFrom(formOf([['direccion', 'salida'], ['cantidad', '3'], ['causa', 'ROTURA'], ['detalle', '']]))).toEqual({
      ok: true,
      cantidad: -3,
      causa: 'ROTURA',
    });
    expect(adjustmentFrom(formOf([['direccion', 'entrada'], ['cantidad', '2'], ['causa', 'CONTEO'], ['detalle', 'góndola']]))).toEqual({
      ok: true,
      cantidad: 2,
      causa: 'CONTEO',
      motivo: 'góndola',
    });
    expect(adjustmentFrom(formOf([['cantidad', '1'], ['causa', 'Merma']]))).toEqual({ ok: false, message: 'Elige el motivo del ajuste.' });
    expect(adjustmentFrom(formOf([['cantidad', '1'], ['causa', 'OTRO'], ['detalle', 'se mojó']]))).toMatchObject({ ok: true, causa: 'OTRO', motivo: 'se mojó' });
    // D-INV-05: a product by the unit stays whole; one by the kilo takes up to 3 decimals.
    expect(adjustmentFrom(formOf([['unidadBase', 'UNIDAD'], ['cantidad', '1,5'], ['causa', 'ROTURA']]))).toEqual({
      ok: false,
      message: 'Esta unidad se cuenta en números enteros.',
    });
    expect(adjustmentFrom(formOf([['unidadBase', 'KILOGRAMO'], ['direccion', 'salida'], ['cantidad', '0,350'], ['causa', 'VENCIMIENTO']]))).toEqual({
      ok: true,
      cantidad: -0.35,
      causa: 'VENCIMIENTO',
    });
    expect(adjustmentFrom(formOf([['unidadBase', 'KILOGRAMO'], ['cantidad', '0,0005'], ['causa', 'ROTURA']]))).toMatchObject({ ok: false });
    expect(adjustmentFrom(formOf([['unidadBase', 'KILOGRAMO'], ['cantidad', '0'], ['causa', 'ROTURA']]))).toMatchObject({ ok: false });
    expect(adjustmentFrom(formOf([['cantidad', '1'], ['causa', 'OTRO'], ['detalle', '']]))).toMatchObject({ ok: false });
  });

  it('reads purchase rows, skips blank ones and rejects duplicates', () => {
    const parsed = purchaseItemsFrom(
      formOf([
        ['productoId', 'p1'], ['cantidad', '12'], ['costo', '450,50'],
        ['productoId', ''], ['cantidad', ''], ['costo', ''],
      ]),
    );
    expect(parsed).toEqual({ ok: true, items: [{ productoId: 'p1', cantidadPedida: 12, costoUnitario: 450.5 }] });
    expect(
      purchaseItemsFrom(formOf([['productoId', 'p1'], ['cantidad', '1'], ['costo', '1'], ['productoId', 'p1'], ['cantidad', '2'], ['costo', '1']])),
    ).toMatchObject({ ok: false });
    expect(purchaseItemsFrom(formOf([['productoId', 'p1'], ['cantidad', '0'], ['costo', '1']]))).toMatchObject({ ok: false });
  });

  it('reads receipt rows, skipping items with nothing received', () => {
    const parsed = receiptItemsFrom(
      formOf([
        ['compraItemId', 'i1'], ['recibido', '10'], ['lote', 'L-1'], ['vencimiento', '2027-03-01'],
        ['compraItemId', 'i2'], ['recibido', '0'], ['lote', 'L-1'], ['vencimiento', ''],
      ]),
    );
    expect(parsed).toEqual({ ok: true, items: [{ compraItemId: 'i1', cantidadRecibida: 10, numeroLote: 'L-1', vencimiento: '2027-03-01' }] });
    // OR-B4-046 rule 9: the date is asked only where the product controls expiry; the lot is optional.
    const plain = (lote: string, needs: string) =>
      receiptItemsFrom(formOf([['compraItemId', 'i1'], ['controlaVencimiento', needs], ['recibido', '5'], ['lote', lote], ['vencimiento', '']]));
    expect(plain('', '0')).toEqual({ ok: true, items: [{ compraItemId: 'i1', cantidadRecibida: 5 }] });
    expect(plain('L', '1')).toEqual({ ok: false, message: 'Indicá la fecha de vencimiento de los productos que la controlan.' });
    expect(
      receiptItemsFrom(formOf([['compraItemId', 'i1'], ['recibido', '5'], ['lote', ''], ['vencimiento', '01/02/2027']])),
    ).toMatchObject({ ok: false });
  });

  it('labels expiry relative to today and computes pending quantities', () => {
    const now = new Date(2026, 10, 12, 15, 0);
    expect(daysUntil('2026-11-15T00:00:00.000Z', now)).toBe(3);
    expect(expiryLabel('2026-11-10T00:00:00.000Z', now)).toEqual({ label: 'Vencido hace 2 días', tone: 'warning' });
    expect(expiryLabel('2026-11-12T00:00:00.000Z', now).label).toBe('Vence hoy');
    expect(expiryLabel(null, now)).toEqual({ label: 'Sin vencimiento', tone: 'muted' });
    expect(pendingOf({ id: 'i', productoId: 'p', cantidadPedida: '10', cantidadRecibida: '4', costoUnitario: '1' })).toBe(6);
    expect(suggestedBatchNumber({ id: 'ab12cd34-0000', RecepcionCompra: [{ id: 'r', createdAt: '' }] })).toBe('CAB12CD-2');
  });
});

describe('stock screen counts (D-INV-08)', () => {
  it('counts every product of the search and those at zero, not only one page', () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({ stockTotal: i < 4 ? 0 : i }));
    expect(stockCounts(rows)).toEqual({ productos: 30, sinStock: 4 });
    expect(stockCounts([{ stockTotal: -1 }])).toEqual({ productos: 1, sinStock: 1 });
    expect(stockCounts([])).toEqual({ productos: 0, sinStock: 0 });
  });
});

describe('days of notice before a lot expires (D-INV-06)', () => {
  it('takes whole days from 1 to 90', () => {
    expect(noticeDaysFrom(formOf([['diasAvisoVencimiento', '15']]))).toEqual({ ok: true, dias: 15 });
    for (const wrong of ['0', '91', '2,5', '', 'abc']) {
      expect(noticeDaysFrom(formOf([['diasAvisoVencimiento', wrong]]))).toMatchObject({ ok: false });
    }
  });
});

describe('inventory and purchases routes', () => {
  let api: ReturnType<typeof stubApi>;
  const post = (handler: typeof inventoryAction | typeof purchasesAction, path: string, pairs: Array<[string, string]>) => postTo(handler, path, pairs);
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('registers a stock adjustment on a batch', async () => {
    api.mockResolvedValueOnce(ok({ id: 'mov-1' }));
    const response = await post(inventoryAction, 'inventario', [
      ['intent', 'adjust'], ['loteId', 'lote-1'], ['direccion', 'salida'], ['cantidad', '2'], ['causa', 'ROTURA'], ['detalle', ''],
    ]);
    await expect(response.json()).resolves.toEqual({ ok: true, message: 'Ajuste registrado.' });
    expect(api.mock.calls[0]).toEqual([
      'http://api.test/inventario/ajustes',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ loteId: 'lote-1', cantidad: -2, causa: 'ROTURA' }) }),
    ]);
  });

  it('shows the API reason when an adjustment would go negative', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'El ajuste dejaría el lote con cantidad negativa' }), { status: 400 }));
    const response = await post(inventoryAction, 'inventario', [['intent', 'adjust'], ['loteId', 'lote-1'], ['direccion', 'salida'], ['cantidad', '99'], ['causa', 'ROTURA']]);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: expect.stringContaining('negativa') });
  });

  it('saves the business’s days of notice before a lot expires (D-INV-06)', async () => {
    api.mockResolvedValueOnce(ok({ diasAvisoVencimiento: 15 }));
    const response = await post(inventoryAction, 'inventario', [['intent', 'expiryNotice'], ['diasAvisoVencimiento', '15']]);
    await expect(response.json()).resolves.toEqual({ ok: true, message: 'Te avisamos de los lotes que vencen en los próximos 15 días.' });
    expect(api.mock.calls[0]).toEqual([
      'http://api.test/inventario/configuracion',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ diasAvisoVencimiento: 15 }) }),
    ]);
  });

  it('sets the low-stock threshold through the product', async () => {
    api.mockResolvedValueOnce(ok({ id: 'p-1' }));
    await post(inventoryAction, 'inventario', [['intent', 'minimum'], ['productId', 'p-1'], ['stockMinimo', '5']]);
    expect(api.mock.calls[0]).toEqual(['http://api.test/catalogo/productos/p-1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ stockMinimo: 5 }) })]);
  });

  it('creates and issues a purchase in one step, then opens it', async () => {
    api.mockResolvedValueOnce(ok({ id: 'compra-1' })).mockResolvedValueOnce(ok({ id: 'compra-1', estado: 'EMITIDA' }));
    const response = await post(purchasesAction, 'compras', [
      ['intent', 'createPurchase'], ['proveedorId', 'prov-1'], ['productoId', 'p-1'], ['cantidad', '24'], ['costo', '500'], ['emitir', '1'],
    ]);
    expect(response.headers.get('Location')).toBe('/panel/compras?c=compra-1');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ proveedorId: 'prov-1', items: [{ productoId: 'p-1', cantidadPedida: 24, costoUnitario: 500 }] });
    expect(api.mock.calls[1][0]).toBe('http://api.test/compras/compra-1/emitir');
  });

  it('receives goods into stock', async () => {
    api.mockResolvedValueOnce(ok({ id: 'rec-1' }));
    const response = await post(purchasesAction, 'compras', [
      ['intent', 'receive'], ['compraId', 'compra-1'], ['compraItemId', 'i-1'], ['recibido', '24'], ['lote', 'L-1'], ['vencimiento', '2027-06-30'],
    ]);
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0][0]).toBe('http://api.test/compras/compra-1/recepciones');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({
      items: [{ compraItemId: 'i-1', cantidadRecibida: 24, numeroLote: 'L-1', vencimiento: '2027-06-30' }],
    });
  });

  it('adds a supplier with only the fields given', async () => {
    api.mockResolvedValueOnce(ok({ id: 'prov-1' }));
    await post(purchasesAction, 'compras', [['intent', 'createSupplier'], ['nombre', 'Distribuidora Sur'], ['telefono', '11 4444 5555'], ['email', '']]);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ nombre: 'Distribuidora Sur', telefono: '11 4444 5555' });
  });
});

describe('reception message (stage C1, D10)', () => {
  it('says how many products came with another cost', () => {
    expect(receptionMessage(0)).toBe('Mercadería recibida. El stock ya está actualizado.');
    expect(receptionMessage(undefined)).toBe('Mercadería recibida. El stock ya está actualizado.');
    expect(receptionMessage(1)).toBe('Mercadería recibida. El stock ya está actualizado. 1 producto entró con otro costo: su precio se revisa en Mercadería.');
    expect(receptionMessage(3)).toContain('3 productos entraron con otro costo');
  });
});
