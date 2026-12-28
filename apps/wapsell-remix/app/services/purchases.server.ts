import { randomUUID } from 'node:crypto';
import { data, redirect, type ActionFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import type { Hierarchy, Product } from '~/utils/catalog';
import type { AiStatus, CostRule, ProductToReview } from '~/utils/document-loading';
import {
  purchaseItemsFrom,
  receiptItemsFrom,
  receptionMessage,
  suggestionItemsFrom,
  supplierBody,
  supplierDocumentFrom,
  supplierProductPayload,
  type Payables,
  type RecentDocument,
  type Purchase,
  type SuggestionGroup,
  type SupplierDocument,
  type Supplier,
  type SupplierProduct,
  type SupplierComparison,
} from '~/utils/inventory';

/**
 * D-PROC-02: the Compras module's tabs, each its own route (`/panel/compras`, `/proveedores`,
 * `/sugerencia`, `/a-pagar`, `/documentos`).
 */
export type PurchasesTab = 'compras' | 'proveedores' | 'sugerencia' | 'a-pagar' | 'documentos' | 'comparar';

export async function purchasesLoader(request: Request, tab: PurchasesTab) {
  const url = new URL(request.url);
  // Links from before the module had its own routes (?tab=proveedores, ?tab=sugerencia).
  const legacy = url.searchParams.get('tab');
  if (tab === 'compras' && (legacy === 'proveedores' || legacy === 'sugerencia')) {
    url.searchParams.delete('tab');
    const query = url.searchParams.toString();
    throw redirect(`/panel/compras/${legacy}${query ? `?${query}` : ''}`);
  }
  const token = await requireAuth(request);
  const selectedId = url.searchParams.get('c');
  const composing = url.searchParams.get('nueva') === '1';
  // OR-B4-052 (stage D1): a supplier's record and the products it provides; the purchase suggestion.
  const supplierId = tab === 'proveedores' ? url.searchParams.get('p') : null;

  const loading = tab === 'documentos';
  // D-PROC-12 / PROC-V09: the suppliers of one product, side by side.
  const comparing = tab === 'comparar';
  const compareId = comparing ? url.searchParams.get('producto') : null;
  const [purchases, suppliers, selected, products, supplierProducts, suggestion, documents, payables, recent, hierarchy, loadSettings, toReview, ai, comparison] = await Promise.all([
    settle(apiRequest<Purchase[]>(token, '/compras')),
    settle(apiRequest<Supplier[]>(token, '/proveedores')),
    selectedId ? settle(apiRequest<Purchase>(token, `/compras/${encodeURIComponent(selectedId)}`)) : null,
    composing || selectedId || supplierId || loading || comparing ? settle(apiRequest<Product[]>(token, '/catalogo/productos?activo=true')) : null,
    supplierId ? settle(apiRequest<SupplierProduct[]>(token, `/proveedores/${encodeURIComponent(supplierId)}/productos`)) : null,
    tab === 'sugerencia' ? settle(apiRequest<SuggestionGroup[]>(token, '/sugerencia-compra')) : null,
    // D-PROC-05: the documents of the open order; D-PROC-20: what is owed, by due date.
    selectedId ? settle(apiRequest<SupplierDocument[]>(token, `/compras/${encodeURIComponent(selectedId)}/documentos`)) : null,
    tab === 'a-pagar' ? settle(apiRequest<Payables>(token, '/compras/a-pagar')) : null,
    // SSD-PROC-DOC-001 DOC-V01: the latest documents of every supplier.
    loading ? settle(apiRequest<RecentDocument[]>(token, '/compras/documentos')) : null,
    // D-DOC-10: a new product is made right in the load (its category), and waits to be reviewed.
    loading ? settle(apiRequest<Hierarchy>(token, '/catalogo/jerarquia')) : null,
    loading ? settle(apiRequest<{ costoCon: CostRule }>(token, '/compras/documentos/configuracion')) : null,
    loading ? settle(apiRequest<ProductToReview[]>(token, '/catalogo/productos/para-revisar')) : null,
    // E2 (D-ALTA-07/08): whether the lines can be read with AI, and the month's quota.
    loading ? settle(apiRequest<AiStatus>(token, '/negocio/ia')) : null,
    compareId ? settle(apiRequest<SupplierComparison>(token, `/productos/${encodeURIComponent(compareId)}/proveedores`)) : null,
  ]);
  return data({
    available: purchases !== null && suppliers !== null,
    purchases: purchases ?? [],
    suppliers: suppliers ?? [],
    selected,
    selectedId,
    composing,
    supplierId,
    tab,
    supplierProducts: supplierProducts ?? [],
    suggestion: suggestion ?? [],
    documents: documents ?? [],
    payables,
    recentDocuments: recent ?? [],
    hierarchy,
    costRule: loadSettings?.costoCon ?? null,
    toReview: toReview ?? [],
    ai,
    // D-PROC-13: sending the same receipt form again (double click, retry) records it once.
    receiptKey: randomUUID(),
    compareId,
    comparison,
    products: (products ?? []).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      codigoInterno: p.codigoInterno,
      costo: p.costo,
      controlaVencimiento: p.controlaVencimiento,
    })),
  });
}


export type PurchasesActionData = { ok: boolean; message: string };

/** PROC-V11: posts the document to its supplier; the message says when it is due. */
async function createSupplierDocument(token: string, form: FormData) {
  const parsed = supplierDocumentFrom(form);
  if (!parsed.ok) return data<PurchasesActionData>({ ok: false, message: parsed.message }, { status: 400 });
  const doc = await apiRequest<SupplierDocument>(token, `/proveedores/${encodeURIComponent(parsed.proveedorId)}/documentos`, {
    method: 'POST',
    body: JSON.stringify(parsed.body),
  });
  const due = (doc?.vencimiento ?? '').split('-').reverse().join('/');
  return data<PurchasesActionData>({ ok: true, message: `Cargaste: ${doc?.etiqueta ?? 'el documento'}. Vence el ${due}.` });
}

export async function purchasesAction({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const base = `/panel/compras`;
  const fail = (message: string, status = 400) => data<PurchasesActionData>({ ok: false, message }, { status });
  const text = (key: string) => String(form.get(key) ?? '').trim();
  try {
    if (intent === 'createSupplier') {
      const parsed = supplierBody(form, false);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, '/proveedores', { method: 'POST', body: JSON.stringify(parsed.body) });
      return data<PurchasesActionData>({ ok: true, message: `Proveedor "${parsed.body.nombre}" agregado.` });
    }
    // OR-B4-052 (stage D1): the supplier's data, the products it provides and the suggestion.
    if (intent === 'updateSupplier') {
      const parsed = supplierBody(form, true);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}`, { method: 'PATCH', body: JSON.stringify(parsed.body) });
      return data<PurchasesActionData>({ ok: true, message: 'Datos del proveedor guardados.' });
    }
    // D-PROC-15: soft delete with a reason, and back.
    if (intent === 'deactivateSupplier') {
      const motivo = text('motivo');
      if (motivo.length < 3) return fail('Escribí el motivo (al menos 3 letras).');
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}/baja`, {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      });
      return data<PurchasesActionData>({ ok: true, message: 'Proveedor dado de baja. Su historia se conserva.' });
    }
    if (intent === 'reactivateSupplier') {
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}/reactivar`, { method: 'POST' });
      return data<PurchasesActionData>({ ok: true, message: 'Proveedor reactivado.' });
    }
    if (intent === 'saveSupplierProduct') {
      const productoId = text('productoId');
      if (!productoId) return fail('Elegí el producto.');
      const parsed = supplierProductPayload(form);
      if (!parsed.ok) return fail(parsed.message);
      const body = parsed.body;
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}/productos/${encodeURIComponent(productoId)}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      return data<PurchasesActionData>({ ok: true, message: 'Producto del proveedor guardado.' });
    }
    if (intent === 'removeSupplierProduct') {
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}/productos/${encodeURIComponent(text('productoId'))}`, {
        method: 'DELETE',
      });
      return data<PurchasesActionData>({ ok: true, message: 'Producto quitado del proveedor.' });
    }
    if (intent === 'draftFromSuggestion') {
      const parsed = suggestionItemsFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      const created = await apiRequest<Purchase>(token, '/sugerencia-compra/orden', {
        method: 'POST',
        body: JSON.stringify({ proveedorId: text('proveedorId'), items: parsed.items }),
      });
      return redirect(`${base}?c=${created.id}`);
    }
    if (intent === 'createPurchase') {
      const proveedorId = text('proveedorId');
      if (!proveedorId) return fail('Elige el proveedor.');
      const parsed = purchaseItemsFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      const created = await apiRequest<Purchase>(token, '/compras', {
        method: 'POST',
        body: JSON.stringify({ proveedorId, items: parsed.items, ...(text('fechaRecepcionEsperada') ? { fechaRecepcionEsperada: text('fechaRecepcionEsperada') } : {}) }),
      });
      if (form.get('emitir') === '1') {
        await apiRequest(token, `/compras/${created.id}/emitir`, { method: 'POST' });
      }
      return redirect(`${base}?c=${created.id}`);
    }
    if (intent === 'issue') {
      await apiRequest(token, `/compras/${encodeURIComponent(text('compraId'))}/emitir`, { method: 'POST' });
      return data<PurchasesActionData>({ ok: true, message: 'Compra emitida. Cuando llegue la mercadería, regístrala acá.' });
    }
    if (intent === 'receive') {
      const parsed = receiptItemsFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      const reception = await apiRequest<{ preciosARevisar?: number }>(token, `/compras/${encodeURIComponent(text('compraId'))}/recepciones`, {
        method: 'POST',
        body: JSON.stringify({
          items: parsed.items,
          ...(text('observaciones') ? { observaciones: text('observaciones') } : {}),
          ...(text('idempotencyKey') ? { idempotencyKey: text('idempotencyKey') } : {}),
        }),
      });
      return data<PurchasesActionData>({ ok: true, message: receptionMessage(reception?.preciosARevisar) });
    }
    // D-PROC-05 / PROC-V11: the supplier's invoice, delivery note or note, applied to this order.
    if (intent === 'createDocument') return await createSupplierDocument(token, form);
    // D-PROC-09: cancel (draft, or issued with nothing received) or close with goods missing.
    if (intent === 'cancel' || intent === 'close') {
      const motivo = text('motivo');
      if (motivo.length < 3) return fail('Escribí el motivo (al menos 3 letras).');
      const path = intent === 'cancel' ? 'cancelar' : 'cerrar';
      await apiRequest(token, `/compras/${encodeURIComponent(text('compraId'))}/${path}`, {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      });
      return data<PurchasesActionData>({
        ok: true,
        message: intent === 'cancel' ? 'Compra cancelada.' : 'Compra cerrada con faltante. Lo recibido sigue a pagar.',
      });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

