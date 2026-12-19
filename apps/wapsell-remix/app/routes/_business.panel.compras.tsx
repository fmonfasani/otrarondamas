import { randomUUID } from 'node:crypto';
import { useEffect, useState } from 'react';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
  useSearchParams,
} from 'react-router';
import { CircleDollarSign, FileText, Plus, Trash2, Truck, Users, X } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import type { Presentation, Product } from '~/utils/catalog';
import {
  IVA_CONDITIONS,
  PURCHASE_STATES,
  purchaseActions,
  purchaseNumberLabel,
  formatCuit,
  inventoryAbilities,
  paymentTerms,
  supplierBody,
  suggestionItemsFrom,
  listDateLabel,
  listIsOld,
  orderRule,
  supplierCost,
  supplierProductPayload,
  type SuggestionGroup,
  type SupplierProduct,
  packCost,
  packOf,
  packQuantityLabel,
  pendingInPacks,
  pendingOf,
  purchaseItemsFrom,
  receiptItemsFrom,
  receptionMessage,
  suggestedBatchNumber,
  type Purchase,
  type Supplier,
} from '~/utils/inventory';
import type { loader as businessLoader } from './_business';
import { KpiCards, SectionTabs } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Compras · Wapsell' }];
export const handle = { pageHeader: true };

/** The cards: purchases still to receive, drafts, and what was bought in the last 30 days. */
export function purchaseKpis(purchases: ReadonlyArray<Pick<Purchase, 'estado' | 'total' | 'fechaOrden'>>, now = new Date()) {
  const since = now.getTime() - 30 * 86_400_000;
  return {
    open: purchases.filter((p) => p.estado === 'EMITIDA' || p.estado === 'RECEPCION_PARCIAL').length,
    drafts: purchases.filter((p) => p.estado === 'BORRADOR').length,
    last30: purchases
      .filter((p) => p.estado !== 'BORRADOR' && Date.parse(p.fechaOrden) >= since)
      .reduce((sum, p) => sum + Number(p.total || 0), 0),
  };
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const selectedId = url.searchParams.get('c');
  const composing = url.searchParams.get('nueva') === '1';
  const tab = url.searchParams.get('tab');
  // OR-B4-052 (stage D1): a supplier's record and the products it provides; the purchase suggestion.
  const supplierId = tab === 'proveedores' ? url.searchParams.get('p') : null;

  const [purchases, suppliers, selected, products, supplierProducts, suggestion] = await Promise.all([
    settle(apiRequest<Purchase[]>(token, '/compras')),
    settle(apiRequest<Supplier[]>(token, '/proveedores')),
    selectedId ? settle(apiRequest<Purchase>(token, `/compras/${encodeURIComponent(selectedId)}`)) : null,
    composing || selectedId || supplierId ? settle(apiRequest<Product[]>(token, '/catalogo/productos?activo=true')) : null,
    supplierId ? settle(apiRequest<SupplierProduct[]>(token, `/proveedores/${encodeURIComponent(supplierId)}/productos`)) : null,
    tab === 'sugerencia' ? settle(apiRequest<SuggestionGroup[]>(token, '/sugerencia-compra')) : null,
  ]);
  return data({
    available: purchases !== null && suppliers !== null,
    purchases: purchases ?? [],
    suppliers: suppliers ?? [],
    selected,
    selectedId,
    composing,
    supplierId,
    supplierProducts: supplierProducts ?? [],
    suggestion: suggestion ?? [],
    // D-PROC-13: sending the same receipt form again (double click, retry) records it once.
    receiptKey: randomUUID(),
    products: (products ?? []).map((p) => ({
      id: p.id,
      nombre: p.nombre,
      codigoInterno: p.codigoInterno,
      costo: p.costo,
      controlaVencimiento: p.controlaVencimiento,
    })),
  });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const base = `/panel/compras`;
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  const text = (key: string) => String(form.get(key) ?? '').trim();
  try {
    if (intent === 'createSupplier') {
      const parsed = supplierBody(form, false);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, '/proveedores', { method: 'POST', body: JSON.stringify(parsed.body) });
      return data<ActionData>({ ok: true, message: `Proveedor "${parsed.body.nombre}" agregado.` });
    }
    // OR-B4-052 (stage D1): the supplier's data, the products it provides and the suggestion.
    if (intent === 'updateSupplier') {
      const parsed = supplierBody(form, true);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}`, { method: 'PATCH', body: JSON.stringify(parsed.body) });
      return data<ActionData>({ ok: true, message: 'Datos del proveedor guardados.' });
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
      return data<ActionData>({ ok: true, message: 'Producto del proveedor guardado.' });
    }
    if (intent === 'removeSupplierProduct') {
      await apiRequest(token, `/proveedores/${encodeURIComponent(text('proveedorId'))}/productos/${encodeURIComponent(text('productoId'))}`, {
        method: 'DELETE',
      });
      return data<ActionData>({ ok: true, message: 'Producto quitado del proveedor.' });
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
      return data<ActionData>({ ok: true, message: 'Compra emitida. Cuando llegue la mercadería, regístrala acá.' });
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
      return data<ActionData>({ ok: true, message: receptionMessage(reception?.preciosARevisar) });
    }
    // D-PROC-09: cancel (draft, or issued with nothing received) or close with goods missing.
    if (intent === 'cancel' || intent === 'close') {
      const motivo = text('motivo');
      if (motivo.length < 3) return fail('Escribí el motivo (al menos 3 letras).');
      const path = intent === 'cancel' ? 'cancelar' : 'cerrar';
      await apiRequest(token, `/compras/${encodeURIComponent(text('compraId'))}/${path}`, {
        method: 'POST',
        body: JSON.stringify({ motivo }),
      });
      return data<ActionData>({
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

/** Compras: suppliers, purchase orders (draft → issued) and goods receipt into stock. */
export default function PurchasesPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [searchParams] = useSearchParams();
  const base = `/panel/compras`;
  const tabParam = searchParams.get('tab');
  const tab = tabParam === 'proveedores' || tabParam === 'sugerencia' ? tabParam : 'compras';
  const supplier = data.suppliers.find((s) => s.id === data.supplierId) ?? null;
  const productName = (id: string) => data.products.find((p) => p.id === id)?.nombre ?? 'Producto';
  const controlsExpiry = (id: string) => Boolean(data.products.find((p) => p.id === id)?.controlaVencimiento);

  if (!data.available) {
    return (
      <div className="ws-page">
        <h1 className="ws-page__title">Compras</h1>
        <p className="ws-alert" role="alert">No pudimos cargar las compras. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">{layout?.user.empresaNombre.toUpperCase()}</p>
          <h1 className="ws-page__title">Compras</h1>
          <p className="ws-page__lead">Pedidos a proveedores y recepción de mercadería. Al recibir, el stock entra al inventario.</p>
        </div>
        {can.purchases && data.suppliers.length > 0 && (
          <Link className="ws-button ws-button--primary ws-button--auto" to={`${base}?nueva=1`}>
            <Plus size={16} aria-hidden="true" /> Nueva compra
          </Link>
        )}
      </div>
      <SectionTabs />
      {data.available ? (
        <KpiCards
          label="Tus compras"
          items={[
            { icon: Truck, tone: 'blue', value: purchaseKpis(data.purchases).open, label: 'Por recibir', note: 'emitidas o recibidas en parte' },
            { icon: FileText, tone: 'neutral', value: purchaseKpis(data.purchases).drafts, label: 'Borradores' },
            { icon: Users, tone: 'green', value: data.suppliers.length, label: 'Proveedores' },
            { icon: CircleDollarSign, tone: 'orange', value: formatMoney(purchaseKpis(data.purchases).last30), label: 'Comprado', note: 'últimos 30 días' },
          ]}
        />
      ) : null}

      {result && <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>{result.message}</p>}

      <div className="ws-tabs">
        <Link className={`ws-chip ${tab === 'compras' ? 'ws-chip--secondary' : ''}`} to={base}>Compras · {data.purchases.length}</Link>
        <Link className={`ws-chip ${tab === 'proveedores' ? 'ws-chip--secondary' : ''}`} to={`${base}?tab=proveedores`}>Proveedores · {data.suppliers.length}</Link>
        <Link className={`ws-chip ${tab === 'sugerencia' ? 'ws-chip--secondary' : ''}`} to={`${base}?tab=sugerencia`}>Sugerencia de compra</Link>
      </div>

      {tab === 'proveedores' || data.suppliers.length === 0 ? (
        <div className="ws-columns">
          <section className="ws-card" aria-labelledby="suppliers-title">
            <h2 id="suppliers-title" className="ws-card__title">Proveedores</h2>
            {data.suppliers.length === 0 ? (
              <div className="ws-empty"><b>Todavía no hay proveedores.</b>Agrega el primero para poder cargar compras.</div>
            ) : (
              <div className="ws-list">
                {data.suppliers.map((s) => (
                  <Link key={s.id} className={`ws-list__row${s.id === data.supplierId ? ' is-selected' : ''}`} to={`${base}?tab=proveedores&p=${s.id}`}>
                    <span className="ws-list__main">
                      <b>{s.nombre}</b>
                      <span>
                        {[formatCuit(s.cuit) ? `CUIT ${formatCuit(s.cuit)}` : null, paymentTerms(s.plazoPagoDias), s.telefono, s.email]
                          .filter(Boolean)
                          .join(' · ') || 'Sin datos de contacto'}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
          {supplier ? (
            <SupplierRecord
              supplier={supplier}
              products={data.supplierProducts}
              catalog={data.products}
              canEdit={can.purchases}
              busy={busy}
              close={`${base}?tab=proveedores`}
            />
          ) : can.purchases && (
            <section className="ws-card" aria-labelledby="new-supplier">
              <h2 id="new-supplier" className="ws-card__title">Agregar proveedor</h2>
              <Form method="post" className="ws-form" key={data.suppliers.length}>
                <input type="hidden" name="intent" value="createSupplier" />
                {[
                  ['nombre', 'Nombre', true],
                  ['telefono', 'Teléfono (opcional)', false],
                  ['email', 'Email (opcional)', false],
                  ['direccion', 'Dirección (opcional)', false],
                ].map(([name, label, required]) => (
                  <label key={String(name)} className="ws-field">
                    <span className="ws-field__label">{label}</span>
                    <span className="ws-field__control">
                      <input name={String(name)} required={Boolean(required)} type={name === 'email' ? 'email' : 'text'} />
                    </span>
                  </label>
                ))}
                <TaxFields />
                <button className="ws-button ws-button--primary" disabled={busy}>Agregar</button>
              </Form>
            </section>
          )}
        </div>
      ) : tab === 'sugerencia' ? (
        <Suggestion groups={data.suggestion} canEdit={can.purchases} busy={busy} />
      ) : data.composing && can.purchases ? (
        <NewPurchase suppliers={data.suppliers} products={data.products} busy={busy} close={base} />
      ) : (
        <div className={`ws-catalog ws-catalog--two${data.selected ? ' has-editor' : ''}`}>
          <section className="ws-card" aria-label="Compras">
            {data.purchases.length === 0 ? (
              <div className="ws-empty"><b>Todavía no hay compras.</b>Usa "Nueva compra" para pedir mercadería a un proveedor.</div>
            ) : (
              <div className="ws-table-wrap">
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th>Proveedor</th>
                      <th>Fecha</th>
                      <th className="is-num">Total</th>
                      <th>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.purchases.map((purchase) => {
                      const state = PURCHASE_STATES[purchase.estado];
                      return (
                        <tr key={purchase.id} className={purchase.id === data.selectedId ? 'is-selected' : undefined}>
                          <td>
                            <Link className="ws-catalog__name" to={`${base}?c=${purchase.id}`}>{purchase.Proveedor.nombre}</Link>
                            <small className="ws-catalog__brand">{purchaseNumberLabel(purchase)} · {purchase.CompraItem.length} {purchase.CompraItem.length === 1 ? 'producto' : 'productos'}</small>
                          </td>
                          <td>{formatDateTime(purchase.fechaOrden)}</td>
                          <td className="is-num">{formatMoney(purchase.total)}</td>
                          <td><span className={`ws-chip ws-chip--${state.tone}`}>{state.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {data.selected && (
            <aside className="ws-card ws-catalog__editor ws-catalog__editor--wide" aria-labelledby="purchase-title">
              <div className="ws-card__head">
                <h2 id="purchase-title" className="ws-card__title">{data.selected.numero ? `${purchaseNumberLabel(data.selected)} · ` : ''}Compra a {data.selected.Proveedor.nombre}</h2>
                <Link className="ws-icon-button" to={base} aria-label="Cerrar"><X size={18} aria-hidden="true" /></Link>
              </div>
              <p className="ws-meta">
                <span>{formatDateTime(data.selected.fechaOrden)} · Total {formatMoney(data.selected.total)}</span>
                <b><span className={`ws-chip ws-chip--${PURCHASE_STATES[data.selected.estado].tone}`}>{PURCHASE_STATES[data.selected.estado].label}</span></b>
              </p>

              {data.selected.estado === 'BORRADOR' && (
                <>
                  <ItemsTable purchase={data.selected} productName={productName} />
                  {can.purchases && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="issue" />
                      <input type="hidden" name="compraId" value={data.selected.id} />
                      <button className="ws-button ws-button--primary" disabled={busy}>Emitir compra</button>
                    </Form>
                  )}
                </>
              )}

              {(data.selected.estado === 'EMITIDA' || data.selected.estado === 'RECEPCION_PARCIAL') && (can.purchases ? (
                <Form method="post" className="ws-form" key={data.selected.RecepcionCompra?.length ?? 0}>
                  <input type="hidden" name="intent" value="receive" />
                  <input type="hidden" name="compraId" value={data.selected.id} />
                  <input type="hidden" name="idempotencyKey" value={data.receiptKey} />
                  <h3 className="ws-card__title">Recibir mercadería</h3>
                  <div className="ws-receipt">
                    {data.selected.CompraItem.map((item) => {
                      const pending = pendingOf(item);
                      return (
                        <fieldset key={item.id} className="ws-receipt__row" disabled={pending === 0}>
                          <legend>
                            <b>{productName(item.productoId)}</b>
                            <small>Pedido {packQuantityLabel(Number(item.cantidadPedida), item)} · recibido {packQuantityLabel(Number(item.cantidadRecibida), item)}</small>
                          </legend>
                          <input type="hidden" name="compraItemId" value={item.id} />
                          <input type="hidden" name="factor" value={packOf(item)?.factor ?? 1} />
                          <input type="hidden" name="pendiente" value={pending} />
                          <input type="hidden" name="controlaVencimiento" value={controlsExpiry(item.productoId) ? '1' : '0'} />
                          <label className="ws-field">
                            <span className="ws-field__label">{packOf(item) ? `Llegaron (${packOf(item)!.nombre})` : 'Llegaron'}</span>
                            <span className="ws-field__control"><input name="recibido" inputMode="decimal" defaultValue={pending ? String(pendingInPacks(item)) : '0'} /></span>
                          </label>
                          <label className="ws-field">
                            <span className="ws-field__label">Lote (opcional)</span>
                            <span className="ws-field__control"><input name="lote" defaultValue={suggestedBatchNumber(data.selected!)} /></span>
                          </label>
                          {controlsExpiry(item.productoId) ? (
                            <label className="ws-field">
                              <span className="ws-field__label">Vence</span>
                              <span className="ws-field__control"><input name="vencimiento" type="date" required /></span>
                            </label>
                          ) : (
                            // OR-B4-046 rule 9: no date for a product that does not control expiry.
                            <input type="hidden" name="vencimiento" value="" />
                          )}
                        </fieldset>
                      );
                    })}
                  </div>
                  <label className="ws-field">
                    <span className="ws-field__label">Observaciones (opcional)</span>
                    <span className="ws-field__control"><input name="observaciones" maxLength={200} /></span>
                  </label>
                  <button className="ws-button ws-button--primary" disabled={busy}>Registrar recepción</button>
                </Form>
              ) : (
                <ItemsTable purchase={data.selected} productName={productName} />
              ))}

              {(data.selected.estado === 'RECIBIDA' || data.selected.estado === 'CANCELADA' || data.selected.estado === 'CERRADA') && (
                <ItemsTable purchase={data.selected} productName={productName} />
              )}
              {data.selected.motivoCierre && (
                <p className="ws-meta"><span>Motivo: {data.selected.motivoCierre}</span></p>
              )}

              {can.purchases && (purchaseActions(data.selected).cancel || purchaseActions(data.selected).close) && (
                <Form method="post" className="ws-form" key={`${data.selected.id}-${data.selected.estado}`}>
                  <input type="hidden" name="intent" value={purchaseActions(data.selected).cancel ? 'cancel' : 'close'} />
                  <input type="hidden" name="compraId" value={data.selected.id} />
                  <label className="ws-field">
                    <span className="ws-field__label">
                      {purchaseActions(data.selected).cancel ? 'Motivo para cancelar' : 'Motivo para cerrar con faltante'}
                    </span>
                    <span className="ws-field__control"><input name="motivo" minLength={3} maxLength={200} required /></span>
                  </label>
                  <button className="ws-button ws-button--outline" disabled={busy}>
                    {purchaseActions(data.selected).cancel ? 'Cancelar compra' : 'Cerrar con faltante'}
                  </button>
                </Form>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function ItemsTable({ purchase, productName }: { purchase: Purchase; productName: (id: string) => string }) {
  return (
    <table className="ws-table">
      <thead>
        <tr>
          <th>Producto</th>
          <th className="is-num">Pedido</th>
          <th className="is-num">Recibido</th>
          <th className="is-num">Costo</th>
        </tr>
      </thead>
      <tbody>
        {purchase.CompraItem.map((item) => (
          <tr key={item.id}>
            <td>{productName(item.productoId)}</td>
            <td className="is-num">{packQuantityLabel(Number(item.cantidadPedida), item)}</td>
            <td className="is-num">{packQuantityLabel(Number(item.cantidadRecibida), item)}</td>
            <td className="is-num">{formatMoney(packCost(item))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function NewPurchase({
  suppliers,
  products,
  busy,
  close,
}: {
  suppliers: Supplier[];
  products: Array<{ id: string; nombre: string; codigoInterno: string; costo: string }>;
  busy: boolean;
  close: string;
}) {
  const [rows, setRows] = useState([0]);
  const [nextKey, setNextKey] = useState(1);
  const costOf = (id: string) => {
    const cost = products.find((p) => p.id === id)?.costo;
    return cost ? String(Number(cost)).replace('.', ',') : '';
  };
  return (
    <section className="ws-card" aria-labelledby="new-purchase">
      <div className="ws-card__head">
        <h2 id="new-purchase" className="ws-card__title">Nueva compra</h2>
        <Link className="ws-icon-button" to={close} aria-label="Cancelar"><X size={18} aria-hidden="true" /></Link>
      </div>
      {products.length === 0 ? (
        <p className="ws-page__lead">Primero carga productos en Mercadería.</p>
      ) : (
        <Form method="post" className="ws-form">
          <input type="hidden" name="intent" value="createPurchase" />
          <div className="ws-catalog__pair">
            <label className="ws-field">
              <span className="ws-field__label">Proveedor</span>
              <span className="ws-field__control">
                <select name="proveedorId" required defaultValue="">
                  <option value="" disabled>Elige un proveedor</option>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Llega aprox. (opcional)</span>
              <span className="ws-field__control"><input name="fechaRecepcionEsperada" type="date" /></span>
            </label>
          </div>
          <div className="ws-purchase-rows">
            {rows.map((key, index) => (
              <PurchaseRow
                key={key}
                index={index}
                products={products}
                costOf={costOf}
                onRemove={rows.length > 1 ? () => setRows(rows.filter((k) => k !== key)) : null}
              />
            ))}
          </div>
          <button
            type="button"
            className="ws-button ws-button--outline ws-button--auto"
            onClick={() => {
              setRows([...rows, nextKey]);
              setNextKey(nextKey + 1);
            }}
          >
            <Plus size={16} aria-hidden="true" /> Agregar producto
          </button>
          <div className="ws-form--inline">
            <button className="ws-button ws-button--outline" name="emitir" value="0" disabled={busy}>Guardar borrador</button>
            <button className="ws-button ws-button--primary" name="emitir" value="1" disabled={busy}>Guardar y emitir</button>
          </div>
        </Form>
      )}
    </section>
  );
}

/**
 * One row of a new purchase. F1d: when the product has presentations the row can buy them (boxes
 * x12…): quantity and cost are then per box, and the API keeps both in units.
 */
function PurchaseRow({
  index,
  products,
  costOf,
  onRemove,
}: Readonly<{
  index: number;
  products: Array<{ id: string; nombre: string; codigoInterno: string }>;
  costOf: (id: string) => string;
  onRemove: (() => void) | null;
}>) {
  const presentations = useFetcher<{ presentations: Presentation[] }>();
  const [productId, setProductId] = useState('');
  const [presentationId, setPresentationId] = useState('');
  const options = productId ? (presentations.data?.presentations ?? []) : [];
  const chosen = options.find((p) => p.id === presentationId) ?? null;
  return (
    <div className="ws-purchase-row">
      <label className="ws-field">
        <span className="ws-field__label">Producto {index + 1}</span>
        <span className="ws-field__control">
          <select
            name="productoId"
            value={productId}
            onChange={(event) => {
              const id = event.currentTarget.value;
              setProductId(id);
              setPresentationId('');
              if (id) presentations.load(`/panel/mercaderia/presentaciones?p=${encodeURIComponent(id)}`);
              const cost = event.currentTarget.closest('.ws-purchase-row')?.querySelector<HTMLInputElement>('input[name=costo]');
              if (cost && !cost.value) cost.value = costOf(id);
            }}
          >
            <option value="">Elige un producto</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.nombre} · {p.codigoInterno}</option>)}
          </select>
        </span>
      </label>
      {options.length > 0 ? (
        <label className="ws-field">
          <span className="ws-field__label">Se compra por</span>
          <span className="ws-field__control">
            <select name="presentacionId" value={presentationId} onChange={(event) => setPresentationId(event.currentTarget.value)}>
              <option value="">Unidad</option>
              {options.map((p) => <option key={p.id} value={p.id}>{p.nombre} ({Number(p.factorConversion)} u.)</option>)}
            </select>
          </span>
        </label>
      ) : (
        <input type="hidden" name="presentacionId" value="" />
      )}
      <label className="ws-field">
        <span className="ws-field__label">{chosen ? `Cantidad de ${chosen.nombre}` : 'Cantidad'}</span>
        <span className="ws-field__control"><input name="cantidad" inputMode="decimal" /></span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">{chosen ? `Costo por ${chosen.nombre}` : 'Costo unitario'}</span>
        <span className="ws-field__control"><input name="costo" inputMode="decimal" /></span>
      </label>
      {onRemove && (
        <button type="button" className="ws-icon-button" aria-label={`Quitar fila ${index + 1}`} onClick={onRemove}>
          <Trash2 size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** OR-B4-052: CUIT, VAT condition and payment terms, empty or with the supplier's values. */
function TaxFields({ supplier }: { supplier?: Supplier }) {
  return (
    <>
      <label className="ws-field">
        <span className="ws-field__label">CUIT (opcional)</span>
        <span className="ws-field__control"><input name="cuit" inputMode="numeric" placeholder="30-71234567-1" defaultValue={formatCuit(supplier?.cuit)} /></span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Condición de IVA (opcional)</span>
        <span className="ws-field__control">
          <select name="condicionIva" defaultValue={supplier?.condicionIva ?? ''}>
            <option value="">Sin indicar</option>
            {IVA_CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Plazo de pago en días (opcional)</span>
        <span className="ws-field__control">
          <input name="plazoPagoDias" inputMode="numeric" placeholder="0 = contado" defaultValue={supplier?.plazoPagoDias ?? ''} />
        </span>
      </label>
    </>
  );
}

/** OR-B4-052: a supplier's data and the products it provides (code, last cost, usual supplier). */
function SupplierRecord({
  supplier,
  products,
  catalog,
  canEdit,
  busy,
  close,
}: {
  supplier: Supplier;
  products: SupplierProduct[];
  catalog: Array<{ id: string; nombre: string; codigoInterno: string }>;
  canEdit: boolean;
  busy: boolean;
  close: string;
}) {
  const linked = new Set(products.map((p) => p.productoId));
  return (
    <section className="ws-card ws-supplier" aria-labelledby="supplier-title">
      <div className="ws-card__head">
        <h2 id="supplier-title" className="ws-card__title">{supplier.nombre}</h2>
        <Link className="ws-icon-button" to={close} aria-label="Cerrar"><X size={18} aria-hidden="true" /></Link>
      </div>
      <Form method="post" className="ws-form" key={`${supplier.id}-${supplier.cuit ?? ''}-${supplier.plazoPagoDias ?? ''}`}>
        <input type="hidden" name="intent" value="updateSupplier" />
        <input type="hidden" name="proveedorId" value={supplier.id} />
        <fieldset disabled={!canEdit} className="ws-form ws-catalog__fields">
          {[
            ['nombre', 'Nombre', true, supplier.nombre],
            ['telefono', 'Teléfono (opcional)', false, supplier.telefono],
            ['email', 'Email (opcional)', false, supplier.email],
            ['direccion', 'Dirección (opcional)', false, supplier.direccion],
          ].map(([name, label, required, value]) => (
            <label key={String(name)} className="ws-field">
              <span className="ws-field__label">{label}</span>
              <span className="ws-field__control">
                <input name={String(name)} required={Boolean(required)} type={name === 'email' ? 'email' : 'text'} defaultValue={String(value ?? '')} />
              </span>
            </label>
          ))}
          <TaxFields supplier={supplier} />
          {canEdit && <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Guardar datos</button>}
        </fieldset>
      </Form>

      <h3 className="ws-supplier__subtitle">Productos que provee</h3>
      {products.length === 0 ? (
        <p className="ws-meta">Todavía ninguno. Se agregan solos al recibir una compra, o a mano acá abajo.</p>
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table ws-table--sheet ws-table--supplier">
            <thead>
              <tr>
                <th>Producto</th>
                <th>Su código</th>
                <th>Se compra por</th>
                <th className="is-num">Costo</th>
                <th>Lista</th>
                <th>Última compra</th>
                <th>Habitual</th>
                {canEdit && <th aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.productoId}>
                  <td className="ws-sheet__wide">
                    <span className="ws-sheet__name"><b>{p.nombre}</b><small>{p.codigoInterno}</small></span>
                  </td>
                  <td data-label="Su código">{p.codigoProveedor ?? '—'}</td>
                  <td data-label="Se compra por">
                    {p.presentacion ? `${p.presentacion.nombre} (${p.presentacion.factor} u.)` : 'Unidad'}
                    {orderRule(p) && <small className="ws-meta"> · {orderRule(p)}</small>}
                  </td>
                  <td className="is-num" data-label="Costo">{supplierCost(p) === null ? '—' : formatMoney(supplierCost(p))}</td>
                  <td data-label="Lista">
                    {p.listaFecha ? listDateLabel(p.listaFecha) : '—'}
                    {listIsOld(p.listaFecha, new Date()) && <span className="ws-pill ws-pill--warning">Vieja</span>}
                  </td>
                  <td data-label="Última compra">{p.ultimaCompra ? formatDateTime(p.ultimaCompra) : '—'}</td>
                  <td data-label="Habitual">
                    {p.habitual ? (
                      <span className="ws-chip ws-chip--success">Habitual</span>
                    ) : canEdit ? (
                      <Form method="post">
                        <input type="hidden" name="intent" value="saveSupplierProduct" />
                        <input type="hidden" name="proveedorId" value={supplier.id} />
                        <input type="hidden" name="productoId" value={p.productoId} />
                        <input type="hidden" name="codigoProveedor" value={p.codigoProveedor ?? ''} />
                        <input type="hidden" name="habitual" value="true" />
                        <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Hacerlo habitual</button>
                      </Form>
                    ) : (
                      '—'
                    )}
                  </td>
                  {canEdit && (
                    <td className="ws-sheet__wide">
                      <details className="ws-supplier__edit">
                        <summary>Editar</summary>
                        <SupplierProductForm supplierId={supplier.id} product={p} busy={busy} />
                      </details>
                      <Form method="post">
                        <input type="hidden" name="intent" value="removeSupplierProduct" />
                        <input type="hidden" name="proveedorId" value={supplier.id} />
                        <input type="hidden" name="productoId" value={p.productoId} />
                        <button className="ws-icon-button" aria-label={`Quitar ${p.nombre}`} disabled={busy}><Trash2 size={16} aria-hidden="true" /></button>
                      </Form>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canEdit && (
        <Form method="post" className="ws-supplier__add" key={products.length}>
          <input type="hidden" name="intent" value="saveSupplierProduct" />
          <input type="hidden" name="proveedorId" value={supplier.id} />
          <label className="ws-field">
            <span className="ws-field__label">Agregar un producto</span>
            <span className="ws-field__control">
              <select name="productoId" required defaultValue="">
                <option value="" disabled>Elegí un producto</option>
                {catalog.filter((c) => !linked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.nombre} · {c.codigoInterno}</option>)}
              </select>
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Su código (opcional)</span>
            <span className="ws-field__control"><input name="codigoProveedor" maxLength={60} /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Costo (opcional)</span>
            <span className="ws-field__control"><input name="costoUnitario" inputMode="decimal" /></span>
          </label>
          <label className="ws-check">
            <input type="checkbox" name="habitual" value="true" />
            <span><b>Es su proveedor habitual</b></span>
          </label>
          <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Agregar producto</button>
        </Form>
      )}
    </section>
  );
}

/**
 * F2b (Owner 2026-12-12): how a supplier sells one product — its code, the box it sells in, its
 * cost per that box, the least to order and by how many, and the date of its price list.
 */
function SupplierProductForm({ supplierId, product, busy }: Readonly<{ supplierId: string; product: SupplierProduct; busy: boolean }>) {
  const presentations = useFetcher<{ presentations: Presentation[] }>();
  const [presentationId, setPresentationId] = useState(product.presentacionId ?? '');
  const { load } = presentations;
  useEffect(() => {
    load(`/panel/mercaderia/presentaciones?p=${encodeURIComponent(product.productoId)}`);
  }, [load, product.productoId]);
  const options = presentations.data?.presentations ?? [];
  const factor = Number(options.find((o) => o.id === presentationId)?.factorConversion ?? (presentationId ? product.presentacion?.factor : 1) ?? 1);
  const unit = presentationId ? (options.find((o) => o.id === presentationId)?.nombre ?? product.presentacion?.nombre ?? 'caja') : 'unidad';
  const cost = product.costoUnitario === null ? '' : String(Math.round(product.costoUnitario * factor * 100) / 100);
  return (
    <Form method="post" className="ws-form" key={`${presentationId}-${product.costoUnitario ?? ''}`}>
      <input type="hidden" name="intent" value="saveSupplierProduct" />
      <input type="hidden" name="proveedorId" value={supplierId} />
      <input type="hidden" name="productoId" value={product.productoId} />
      <input type="hidden" name="factor" value={factor} />
      <label className="ws-field">
        <span className="ws-field__label">Su código</span>
        <span className="ws-field__control"><input name="codigoProveedor" maxLength={60} defaultValue={product.codigoProveedor ?? ''} /></span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Lo vende por</span>
        <span className="ws-field__control">
          <select name="presentacionId" value={presentationId} onChange={(event) => setPresentationId(event.currentTarget.value)}>
            <option value="">Unidad</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.nombre} ({Number(o.factorConversion)} u.)</option>)}
            {presentationId && !options.some((o) => o.id === presentationId) && product.presentacion && (
              <option value={presentationId}>{product.presentacion.nombre}</option>
            )}
          </select>
        </span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Costo por {unit}</span>
        <span className="ws-field__control"><input name="costoUnitario" inputMode="decimal" defaultValue={cost} /></span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Pedido mínimo ({unit})</span>
        <span className="ws-field__control"><input name="pedidoMinimo" inputMode="decimal" defaultValue={product.pedidoMinimo ?? ''} /></span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">De a cuántos ({unit})</span>
        <span className="ws-field__control"><input name="multiplo" inputMode="decimal" defaultValue={product.multiplo ?? ''} /></span>
      </label>
      <label className="ws-field">
        <span className="ws-field__label">Fecha de la lista</span>
        <span className="ws-field__control"><input name="listaFecha" type="date" defaultValue={product.listaFecha?.slice(0, 10) ?? ''} /></span>
      </label>
      <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Guardar</button>
    </Form>
  );
}

/** OR-B4-052: what is under its minimum stock, by usual supplier, ready to become a draft purchase. */
function Suggestion({ groups, canEdit, busy }: { groups: SuggestionGroup[]; canEdit: boolean; busy: boolean }) {
  if (groups.length === 0) {
    return (
      <section className="ws-card">
        <div className="ws-empty">
          <b>No hay productos debajo de su stock mínimo.</b>
          Definí el stock mínimo de cada producto en Inventario para recibir sugerencias.
        </div>
      </section>
    );
  }
  return (
    <>
      <p className="ws-page__lead">
        Los productos debajo de su stock mínimo, por su proveedor habitual. Sugerimos llevar cada uno al doble del mínimo; cambiá
        las cantidades (0 lo saca) y armá la orden.
      </p>
      {groups.map((group) => (
        <section key={group.proveedor?.id ?? 'none'} className="ws-card" aria-label={group.proveedor?.nombre ?? 'Sin proveedor habitual'}>
          <h2 className="ws-card__title">{group.proveedor?.nombre ?? 'Sin proveedor habitual'}</h2>
          <Form method="post" className="ws-form">
            <input type="hidden" name="intent" value="draftFromSuggestion" />
            {group.proveedor && <input type="hidden" name="proveedorId" value={group.proveedor.id} />}
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--sheet">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th className="is-num">Disponible</th>
                    <th className="is-num">Mínimo</th>
                    <th className="is-num">Costo</th>
                    <th className="is-num">Pedir</th>
                  </tr>
                </thead>
                <tbody>
                  {group.productos.map((p) => (
                    <tr key={p.productoId}>
                      <td className="ws-sheet__wide">
                        <span className="ws-sheet__name">
                          <b>{p.nombre}</b>
                          <small>{[p.codigoInterno, p.codigoProveedor ? `su código ${p.codigoProveedor}` : null].filter(Boolean).join(' · ')}</small>
                        </span>
                        <input type="hidden" name="productoId" value={p.productoId} />
                      </td>
                      <td className="is-num" data-label="Disponible">{p.disponible}</td>
                      <td className="is-num" data-label="Mínimo">{p.stockMinimo}</td>
                      <td className="is-num" data-label="Costo">{p.costoUnitario === null ? '—' : formatMoney(p.costoUnitario)}</td>
                      <td className="is-num" data-label="Pedir">
                        <input className="ws-sheet-input" name="cantidad" inputMode="decimal" defaultValue={p.cantidadSugerida} aria-label={`Cantidad de ${p.nombre}${p.unidadCompra ? ` (${p.unidadCompra.nombre})` : ''}`} disabled={!group.proveedor} />
                        {p.unidadCompra && <small className="ws-meta">{p.unidadCompra.nombre}</small>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="ws-sheet__foot">
              <p className="ws-sheet__summary">
                {group.proveedor
                  ? 'La orden queda en borrador, al último costo de este proveedor: revisala y emitila.'
                  : 'Estos productos no tienen proveedor habitual: marcalo en Proveedores para que aparezcan con él.'}
              </p>
              {canEdit && group.proveedor && (
                <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Armar orden</button>
              )}
            </div>
          </Form>
        </section>
      ))}
    </>
  );
}
