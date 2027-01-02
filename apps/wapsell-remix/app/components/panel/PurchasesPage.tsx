import { Fragment, useEffect, useState } from 'react';
import { groupByColor, sizeLabel } from '~/utils/product-models';
import { Form, Link, useActionData, useFetcher, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { CircleDollarSign, FileText, Plus, Trash2, Truck, Users, X } from 'lucide-react';
import { formatDateTime, formatMoney, parseArsNumber } from '~/utils/format';
import type { Presentation } from '~/utils/catalog';
import {
  IVA_CONDITIONS,
  PURCHASE_STATES,
  purchaseActions,
  purchaseNumberLabel,
  formatCuit,
  inventoryAbilities,
  paymentTerms,
  listDateLabel,
  listIsOld,
  orderRule,
  supplierCost,
  type SuggestionGroup,
  type SupplierProduct,
  packCost,
  packOf,
  packQuantityLabel,
  pendingInPacks,
  pendingOf,
  suggestedBatchNumber,
  type Purchase,
  type Supplier,
  activeSuppliers,
  DOCUMENT_KINDS,
  DUE_GROUPS,
  receivedValue,
  type Payables,
  type SupplierDocument,
  type SupplierComparison,
  overCheapest,
} from '~/utils/inventory';
import type { loader as businessLoader } from '~/routes/_business';
import type { purchasesAction, purchasesLoader } from '~/services/purchases.server';
import { KpiCards, PageHeader } from './PageParts';
import { SupplierDocumentLoader } from './SupplierDocumentLoader';
import {
  learnedList,
  nextStep,
  readingsLine,
  standingPill,
  type SupplierStanding as SupplierStandingView,
} from '~/utils/supplier-standing';
import {
  PAYMENT_METHODS,
  needsReference,
  paymentMethodLabel,
  returnableLines,
  type SupplierPayment,
  type SupplierReturn,
} from '~/utils/supplier-payments';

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

/** Compras: suppliers, purchase orders (draft → issued) and goods receipt into stock. */
export function PurchasesPage() {
  const data = useLoaderData<typeof purchasesLoader>();
  const result = useActionData<typeof purchasesAction>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const base = `/panel/compras`;
  const tab = data.tab;
  const supplier = data.suppliers.find((s) => s.id === data.supplierId) ?? null;
  const productName = (id: string) => data.products.find((p) => p.id === id)?.nombre ?? 'Producto';
  const controlsExpiry = (id: string) => Boolean(data.products.find((p) => p.id === id)?.controlaVencimiento);

  if (!data.available) {
    return (
      <div className="ws-page">
        <PageHeader title="Compras" />
        <p className="ws-alert" role="alert">No pudimos cargar las compras. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title="Compras"
        lead="Pedidos a proveedores y recepción de mercadería. Al recibir, el stock entra al inventario."
        action={
          can.purchases && activeSuppliers(data.suppliers).length > 0 ? (
            <Link className="ws-button ws-button--primary ws-button--auto" to={`${base}?nueva=1`}>
              <Plus size={16} aria-hidden="true" /> Nueva compra
            </Link>
          ) : null
        }
      />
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

      {result && (result.ok ? <output className="ws-success-note">{result.message}</output> : <p className="ws-alert" role="alert">{result.message}</p>)}


      {tab === 'proveedores' || data.suppliers.length === 0 ? (
        <div className="ws-columns">
          <section className="ws-card" aria-labelledby="suppliers-title">
            <h2 id="suppliers-title" className="ws-card__title">Proveedores</h2>
            {data.suppliers.length === 0 ? (
              <div className="ws-empty"><b>Todavía no hay proveedores.</b>Agrega el primero para poder cargar compras.</div>
            ) : (
              <div className="ws-list">
                {data.suppliers.map((s) => (
                  <Link key={s.id} className={`ws-list__row${s.id === data.supplierId ? ' is-selected' : ''}`} to={`${base}/proveedores?p=${s.id}`}>
                    <span className="ws-list__main">
                      <b>
                        {s.nombre}
                        {s.activo === false && <> <span className="ws-pill ws-pill--warning">Dado de baja</span></>}
                      </b>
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
              standing={data.standing}
              catalog={data.products}
              canEdit={can.purchases}
              busy={busy}
              close={`${base}/proveedores`}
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
      ) : tab === 'a-pagar' ? (
        <PayablesView payables={data.payables} />
      ) : tab === 'documentos' ? (
        <SupplierDocumentLoader
          suppliers={data.suppliers}
          purchases={data.purchases}
          products={data.products}
          recent={data.recentDocuments}
          canEdit={can.purchases}
          hierarchy={data.hierarchy}
          costRule={data.costRule}
          toReview={data.toReview}
          ai={data.ai}
          inbox={data.inbox}
        />
      ) : tab === 'comparar' ? (
        <SupplierComparisonView
          products={data.products}
          productId={data.compareId}
          comparison={data.comparison}
          canEdit={can.purchases}
          busy={busy}
        />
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

              <SupplierPayments
                purchase={data.selected}
                payments={data.payments}
                cashOpen={data.cashOpen}
                idempotencyKey={data.paymentKey}
                canEdit={can.purchases}
                busy={busy}
              />
              <SupplierReturns
                purchase={data.selected}
                returns={data.returns}
                productName={productName}
                idempotencyKey={data.returnKey}
                canEdit={can.purchases}
                busy={busy}
              />

              <SupplierDocuments purchase={data.selected} documents={data.documents} canEdit={can.purchases} busy={busy} />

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
                  {activeSuppliers(suppliers).map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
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
/** D-PROC-15: deactivate with a reason, or bring back, a supplier (its history stays). */
function SupplierStanding({ supplier, busy }: Readonly<{ supplier: Supplier; busy: boolean }>) {
  if (supplier.activo === false) {
    return (
      <Form method="post" className="ws-form ws-supplier__standing">
        <input type="hidden" name="intent" value="reactivateSupplier" />
        <input type="hidden" name="proveedorId" value={supplier.id} />
        <p className="ws-meta">
          Dado de baja{supplier.bajaMotivo ? `: ${supplier.bajaMotivo}` : ''}. No aparece para compras nuevas ni en la sugerencia; sus compras abiertas siguen.
        </p>
        <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Reactivar proveedor</button>
      </Form>
    );
  }
  return (
    <details className="ws-supplier__standing">
      <summary className="ws-meta">Dar de baja este proveedor</summary>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="deactivateSupplier" />
        <input type="hidden" name="proveedorId" value={supplier.id} />
        <label className="ws-field">
          <span className="ws-field__label">Motivo</span>
          <span className="ws-field__control">
            <input name="motivo" required minLength={3} maxLength={200} placeholder="Por ejemplo: dejó de vendernos" />
          </span>
        </label>
        <p className="ws-meta">Se conserva su historia y sus compras abiertas siguen. Lo podés reactivar cuando quieras.</p>
        <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Dar de baja</button>
      </Form>
    </details>
  );
}

/** Plan v2 stage I: how far the system learned this supplier, and when it loads on its own. */
function SupplierLearning({ standing }: Readonly<{ standing: SupplierStandingView }>) {
  const pill = standingPill(standing);
  const learned = learnedList(standing);
  const next = nextStep(standing);
  return (
    <section className="ws-supplier__learning" aria-label="Qué aprendió de este proveedor">
      <div className="ws-supplier__learning-head">
        <h3 className="ws-supplier__subtitle">Carga de sus documentos</h3>
        <span className={pill.className}>{pill.label}</span>
      </div>
      <p className="ws-meta">{readingsLine(standing)}</p>
      {learned.length > 0 && <p className="ws-meta">Aprendió: {learned.join(', ')}.</p>}
      {next && <p className="ws-meta">{next}</p>}
    </section>
  );
}

function SupplierRecord({
  supplier,
  products,
  standing,
  catalog,
  canEdit,
  busy,
  close,
}: {
  supplier: Supplier;
  products: SupplierProduct[];
  standing: SupplierStandingView | null;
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

      {canEdit && <SupplierStanding supplier={supplier} busy={busy} />}

      {standing && <SupplierLearning standing={standing} />}

      <div className="ws-card__head">
        <h3 className="ws-supplier__subtitle">Productos que provee</h3>
        {canEdit && (
          <Link className="ws-button ws-button--outline ws-button--auto" to={`/panel/compras/listas?p=${supplier.id}`}>
            Importar lista de precios
          </Link>
        )}
      </div>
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
                  {groupByColor(group.productos).map((model) => (
                    <Fragment key={model.key}>
                      {model.title && (
                        <tr className="ws-sheet__group">
                          <th scope="colgroup" className="ws-sheet__wide">{model.title}</th>
                          <td className="is-num" data-label="Disponible">{model.rows.reduce((sum, p) => sum + p.disponible, 0)}</td>
                          <td className="is-empty" colSpan={3} />
                        </tr>
                      )}
                      {model.rows.map((p) => (
                        <tr key={p.productoId}>
                          <td className="ws-sheet__wide">
                            <span className="ws-sheet__name">
                              <b>{model.title ? sizeLabel(p) : p.nombre}</b>
                              <small>{[p.codigoInterno, p.codigoProveedor ? `su código ${p.codigoProveedor}` : null].filter(Boolean).join(' · ')}</small>
                              {p.masBarato && (
                                <small>
                                  {p.masBarato.proveedor.nombre} lo tiene a {formatMoney(p.masBarato.costoUnidadBase)} la unidad.{' '}
                                  <Link to={`/panel/compras/comparar?producto=${p.productoId}`}>Comparar</Link>
                                </small>
                              )}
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
                    </Fragment>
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

/** Today in Argentina, as YYYY-MM-DD (the date field's default). */
function todayInArgentina() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

const dayLabel = (day: string) => day.split('-').reverse().join('/');

/**
 * D-PROC-05 / PROC-V11: what is owed on the order, its documents, and loading the supplier's invoice,
 * delivery note or note. The invoice fixes the debt and replaces the delivery note; a credit note
 * takes off what a return did not already take off (D-DOC-17).
 */
function SupplierDocuments({
  purchase,
  documents,
  canEdit,
  busy,
}: Readonly<{ purchase: Purchase; documents: SupplierDocument[]; canEdit: boolean; busy: boolean }>) {
  const received = (purchase.RecepcionCompra?.length ?? 0) > 0;
  const open = purchase.estado !== 'BORRADOR' && purchase.estado !== 'CANCELADA';
  const [tipo, setTipo] = useState<string>('FACTURA');
  const [importe, setImporte] = useState(() => String(receivedValue(purchase)));
  const differs = (tipo === 'FACTURA' || tipo === 'REMITO') && Number(importe.replace(',', '.')) !== receivedValue(purchase);
  if (!open) return null;
  return (
    <section className="ws-form" aria-labelledby={`docs-${purchase.id}`}>
      <h3 id={`docs-${purchase.id}`} className="ws-card__title">Factura y deuda</h3>
      <p className="ws-meta">
        <span>Recibido {formatMoney(receivedValue(purchase))}</span>
        <b>Debés {formatMoney(purchase.saldo ?? 0)}</b>
      </p>
      {documents.length > 0 && (
        <ul className="ws-list">
          {documents.map((doc) => (
            <li key={doc.id}>
              <b>{doc.etiqueta}</b> · {formatMoney(doc.importe)} · vence {dayLabel(doc.vencimiento)}
              {doc.sinAutorizacion ? ' · sin CAE' : ''}
              {doc.compras.some((c) => c.compraId === purchase.id && c.reemplazado) ? ' · reemplazado por la factura' : ''}
              {doc.motivo ? <small> · {doc.motivo}</small> : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit && received && (
        <Form method="post" className="ws-form" key={`${purchase.id}-${documents.length}`}>
          <input type="hidden" name="intent" value="createDocument" />
          <input type="hidden" name="compraId" value={purchase.id} />
          <input type="hidden" name="proveedorId" value={purchase.Proveedor.id} />
          <label className="ws-field">
            <span className="ws-field__label">Tipo</span>
            <span className="ws-field__control">
              <select name="tipo" value={tipo} onChange={(event) => setTipo(event.currentTarget.value)}>
                {DOCUMENT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
              </select>
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Letra</span>
            <span className="ws-field__control">
              <select name="letra" defaultValue={tipo === 'REMITO' ? 'X' : 'A'} key={tipo}>
                {['A', 'B', 'C', 'M', 'E', 'X'].map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Número (punto de venta y número)</span>
            <span className="ws-field__control"><input name="numero" placeholder="0008-00010294" inputMode="numeric" required /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Fecha</span>
            <span className="ws-field__control"><input name="fecha" type="date" defaultValue={todayInArgentina()} max={todayInArgentina()} required /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Vence (vacío: según el plazo del proveedor)</span>
            <span className="ws-field__control"><input name="vencimiento" type="date" /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Importe total</span>
            <span className="ws-field__control">
              <input name="importe" inputMode="decimal" value={importe} onChange={(event) => setImporte(event.currentTarget.value)} required />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">CAE (opcional)</span>
            <span className="ws-field__control"><input name="cae" inputMode="numeric" maxLength={16} /></span>
          </label>
          <label className="ws-check">
            <input type="checkbox" name="sinAutorizacion" /> <span>Dice «SIN CAE» o no tiene el QR de ARCA</span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">{differs || tipo === 'NOTA_DEBITO' || tipo === 'NOTA_CREDITO' ? 'Motivo (precio, bonificación, flete…)' : 'Motivo (si el importe no coincide)'}</span>
            <span className="ws-field__control"><input name="motivo" maxLength={200} required={differs || tipo === 'NOTA_DEBITO'} /></span>
          </label>
          <button className="ws-button ws-button--outline" disabled={busy}>Cargar documento</button>
        </Form>
      )}
    </section>
  );
}

/**
 * D-PROC-12 / PROC-V09: a product's suppliers side by side, cheapest per base unit first, so a
 * person chooses where to buy. Marking the usual supplier and drafting an order are the only actions.
 */
function SupplierComparisonView({
  products,
  productId,
  comparison,
  canEdit,
  busy,
}: Readonly<{
  products: Array<{ id: string; nombre: string; codigoInterno: string }>;
  productId: string | null;
  comparison: SupplierComparison | null;
  canEdit: boolean;
  busy: boolean;
}>) {
  const sorted = [...products].sort((a, b) => a.nombre.localeCompare(b.nombre));
  const cheapest = comparison?.proveedores.find((p) => p.activo && p.costoUnidadBase !== null)?.costoUnidadBase ?? null;
  return (
    <>
      <section className="ws-card" aria-labelledby="compare-title">
        <h2 id="compare-title" className="ws-card__title">Comparar proveedores</h2>
        <p className="ws-page__lead">Elegí un producto para ver lo que te cobra cada proveedor por unidad, de la más barata a la más cara.</p>
        <Form method="get" className="ws-form">
          <label className="ws-field">
            <span className="ws-field__label">Producto</span>
            <span className="ws-field__control">
              <select name="producto" defaultValue={productId ?? ''} required>
                <option value="" disabled>Elegí un producto</option>
                {sorted.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </span>
          </label>
          <button className="ws-button ws-button--outline ws-button--auto">Comparar</button>
        </Form>
      </section>

      {productId && !comparison && <p className="ws-alert" role="alert">No pudimos cargar los proveedores de ese producto.</p>}

      {comparison && (
        <section className="ws-card" aria-labelledby="compare-product">
          <h2 id="compare-product" className="ws-card__title">{comparison.producto.nombre}</h2>
          <p className="ws-meta">
            <span>En stock {comparison.producto.stock}</span>
            {comparison.producto.stockMinimo !== null && <span>Mínimo {comparison.producto.stockMinimo}</span>}
            {comparison.producto.costo !== null && <span>Costo promedio {formatMoney(comparison.producto.costo)}</span>}
          </p>
          {comparison.proveedores.length === 0 ? (
            <div className="ws-empty">
              <b>Ningún proveedor tiene este producto.</b>
              Sumalo a un proveedor en <Link to="/panel/compras/proveedores">Proveedores</Link>.
            </div>
          ) : (
            <ul className="ws-compare">
              {comparison.proveedores.map((row) => {
                const over = row.activo ? overCheapest(row.costoUnidadBase, cheapest) : null;
                return (
                  <li key={row.proveedorId} className="ws-compare__row">
                    <div className="ws-compare__head">
                      <b>{row.proveedor}</b>
                      {row.habitual && <span className="ws-chip ws-chip--success">Habitual</span>}
                      {!row.activo && <span className="ws-pill ws-pill--warning">Dado de baja</span>}
                      {listIsOld(row.listaFecha, new Date()) && <span className="ws-pill ws-pill--warning">Lista vieja</span>}
                    </div>
                    <p className="ws-compare__price">
                      {row.costoUnidadBase === null ? 'Sin costo cargado' : `${formatMoney(row.costoUnidadBase)} la unidad`}
                      {row.activo && row.costoUnidadBase !== null && row.costoUnidadBase === cheapest && <small> · el más barato</small>}
                      {over !== null && <small> · {over}% más caro</small>}
                    </p>
                    <p className="ws-meta">
                      {row.presentacion && row.costoCaja !== null && (
                        <span>{row.presentacion.nombre} ({row.presentacion.factor} u.) a {formatMoney(row.costoCaja)}</span>
                      )}
                      {orderRule(row) && <span>{orderRule(row)}</span>}
                      {row.codigoProveedor && <span>Su código {row.codigoProveedor}</span>}
                      <span>Lista {row.listaFecha ? listDateLabel(row.listaFecha) : 'sin fecha'}</span>
                      <span>Última compra {row.ultimaCompra ? formatDateTime(row.ultimaCompra) : 'nunca'}</span>
                      {row.plazoPagoDias !== null && <span>{paymentTerms(row.plazoPagoDias)}</span>}
                    </p>
                    {canEdit && row.activo && (
                      <div className="ws-ident__actions">
                        {!row.habitual && (
                          <Form method="post">
                            <input type="hidden" name="intent" value="saveSupplierProduct" />
                            <input type="hidden" name="proveedorId" value={row.proveedorId} />
                            <input type="hidden" name="productoId" value={comparison.producto.id} />
                            <input type="hidden" name="codigoProveedor" value={row.codigoProveedor ?? ''} />
                            <input type="hidden" name="habitual" value="true" />
                            <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Hacerlo habitual</button>
                          </Form>
                        )}
                        <Form method="post" className="ws-compare__order">
                          <input type="hidden" name="intent" value="draftFromSuggestion" />
                          <input type="hidden" name="proveedorId" value={row.proveedorId} />
                          <input type="hidden" name="productoId" value={comparison.producto.id} />
                          <label className="ws-field">
                            <span className="ws-field__label">{row.presentacion ? `Pedir (${row.presentacion.nombre})` : 'Pedir'}</span>
                            <span className="ws-field__control">
                              <input name="cantidad" inputMode="decimal" defaultValue={row.pedidoMinimo ?? 1} aria-label={`Cantidad a pedir a ${row.proveedor}`} />
                            </span>
                          </label>
                          <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Armar orden</button>
                        </Form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

/**
 * PROC-V12 (D-PROC-04, 07, 13): pay what the order owes. The amount starts at what is owed; a cheque
 * or a transfer needs its number; cash leaves the open register, so with it closed «Pagar» stays off.
 * The person sees what will happen before it is sent.
 */
function SupplierPayments({
  purchase,
  payments,
  cashOpen,
  idempotencyKey,
  canEdit,
  busy,
}: Readonly<{
  purchase: Purchase;
  payments: SupplierPayment[];
  cashOpen: boolean | null;
  idempotencyKey: string;
  canEdit: boolean;
  busy: boolean;
}>) {
  const owed = Number(purchase.saldo ?? 0);
  const [method, setMethod] = useState('EFECTIVO');
  const [amount, setAmount] = useState(String(owed).replace('.', ','));
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    setAmount(String(owed).replace('.', ','));
    setChecking(false);
  }, [purchase.id, owed]);
  if (owed <= 0 && payments.length === 0) return null;
  const cashBlocked = method === 'EFECTIVO' && cashOpen === false;
  const typed = parseArsNumber(amount) ?? 0;
  return (
    <section className="ws-purchase-money" aria-labelledby="pay-title">
      <h3 id="pay-title" className="ws-card__title">Pagos</h3>
      <p className="ws-meta"><span>Queda a pagar <b>{formatMoney(owed)}</b></span></p>
      {payments.length > 0 && (
        <ul className="ws-purchase-money__list">
          {payments.map((p) => (
            <li key={p.id}>
              <span>{formatDateTime(p.fecha)} · {paymentMethodLabel(p.medio, p.medioPago)}{p.referencia ? ` ${p.referencia}` : ''}</span>
              <b>{formatMoney(p.monto)}</b>
            </li>
          ))}
        </ul>
      )}
      {canEdit && owed > 0 && (
        <Form method="post" className="ws-form" key={`${purchase.id}-${payments.length}`} onSubmit={() => setChecking(false)}>
          <input type="hidden" name="intent" value="pay" />
          <input type="hidden" name="compraId" value={purchase.id} />
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
          <label className="ws-field">
            <span className="ws-field__label">Monto</span>
            <span className="ws-field__control">
              <input name="monto" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setChecking(false); }} required />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Cómo pagás</span>
            <span className="ws-field__control">
              <select name="medio" value={method} onChange={(e) => { setMethod(e.target.value); setChecking(false); }}>
                {PAYMENT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </span>
          </label>
          {needsReference(method) && (
            <label className="ws-field">
              <span className="ws-field__label">{method === 'CHEQUE' ? 'Número de cheque' : 'Número de operación'}</span>
              <span className="ws-field__control"><input name="referencia" maxLength={100} required /></span>
            </label>
          )}
          <label className="ws-field">
            <span className="ws-field__label">Notas (opcional)</span>
            <span className="ws-field__control"><input name="notas" maxLength={200} /></span>
          </label>
          {method === 'EFECTIVO' && (
            <p className={cashBlocked ? 'ws-alert' : 'ws-field__hint'} role={cashBlocked ? 'alert' : undefined}>
              {cashOpen === false
                ? 'La caja está cerrada. Abrila para pagar en efectivo, o elegí otro medio.'
                : 'El efectivo sale de la caja abierta.'}
            </p>
          )}
          {checking ? (
            <div className="ws-scan__pending" aria-live="polite">
              <p>Vas a pagar {formatMoney(typed)} a {purchase.Proveedor.nombre} en {paymentMethodLabel(method).toLowerCase()}.</p>
              <div className="ws-ident__actions">
                <button className="ws-button ws-button--primary" disabled={busy}>Confirmar pago</button>
                <button type="button" className="ws-button ws-button--outline" onClick={() => setChecking(false)}>Volver</button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="ws-button ws-button--primary"
              onClick={() => setChecking(true)}
              disabled={busy || cashBlocked || !(typed > 0) || typed > owed + 0.001}
            >
              Pagar
            </button>
          )}
          {typed > owed + 0.001 && <p className="ws-field__hint">El pago no puede superar lo que se debe ({formatMoney(owed)}).</p>}
        </Form>
      )}
    </section>
  );
}

/**
 * PROC-V13 (D-PROC-08): send back what arrived broken or expired. Each product shows what was
 * received and already returned; the API takes this order's lot that expires first and lowers the
 * saldo at the line's cost.
 */
function SupplierReturns({
  purchase,
  returns,
  productName,
  idempotencyKey,
  canEdit,
  busy,
}: Readonly<{
  purchase: Purchase;
  returns: SupplierReturn[];
  productName: (id: string) => string;
  idempotencyKey: string;
  canEdit: boolean;
  busy: boolean;
}>) {
  const lines = returnableLines(purchase, returns);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    setCounts({});
    setChecking(false);
  }, [purchase.id, returns.length]);
  if (lines.length === 0) return null;
  const chosen = lines
    .map((l) => ({ line: l, qty: parseArsNumber(counts[l.productoId] ?? '') ?? 0 }))
    .filter((c) => c.qty > 0);
  const units = chosen.reduce((sum, c) => sum + c.qty, 0);
  const value = chosen.reduce((sum, c) => sum + c.qty * c.line.costo, 0);
  const tooMany = chosen.some((c) => c.qty > c.line.disponible);
  const open = canEdit && lines.some((l) => l.disponible > 0);
  return (
    <section className="ws-purchase-money" aria-labelledby="return-title">
      <h3 id="return-title" className="ws-card__title">Devoluciones al proveedor</h3>
      {returns.length > 0 && (
        <ul className="ws-purchase-money__list">
          {returns.map((r) => (
            <li key={r.id}>
              <span>{formatDateTime(r.fecha)} · {r.motivo}</span>
              <b>{formatMoney(r.importe ?? 0)}</b>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <Form method="post" className="ws-form" key={`${purchase.id}-${returns.length}`} onSubmit={() => setChecking(false)}>
          <input type="hidden" name="intent" value="returnGoods" />
          <input type="hidden" name="compraId" value={purchase.id} />
          <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
          <div className="ws-receipt">
            {lines.map((line) => (
              <fieldset key={line.productoId} className="ws-receipt__row" disabled={line.disponible === 0}>
                <legend>
                  <b>{productName(line.productoId)}</b>
                  <small>Recibido {line.recibido} · devuelto {line.devuelto} · costo {formatMoney(line.costo)}</small>
                </legend>
                <input type="hidden" name="productoId" value={line.productoId} />
                <label className="ws-field">
                  <span className="ws-field__label">Devolver (hasta {line.disponible})</span>
                  <span className="ws-field__control">
                    <input
                      name="cantidad"
                      inputMode="decimal"
                      value={counts[line.productoId] ?? ''}
                      onChange={(e) => { setCounts((all) => ({ ...all, [line.productoId]: e.target.value })); setChecking(false); }}
                      placeholder="0"
                    />
                  </span>
                </label>
              </fieldset>
            ))}
          </div>
          <label className="ws-field">
            <span className="ws-field__label">Motivo</span>
            <span className="ws-field__control"><input name="motivo" minLength={3} maxLength={200} required placeholder="Llegó roto, vencido, equivocado…" /></span>
          </label>
          {tooMany && <p className="ws-field__hint">No podés devolver más de lo que queda de esa compra.</p>}
          {checking ? (
            <div className="ws-scan__pending" aria-live="polite">
              <p>Vas a sacar del stock {units} {units === 1 ? 'unidad' : 'unidades'} y bajar {formatMoney(value)} de la deuda con {purchase.Proveedor.nombre}.</p>
              <div className="ws-ident__actions">
                <button className="ws-button ws-button--primary" disabled={busy}>Confirmar devolución</button>
                <button type="button" className="ws-button ws-button--outline" onClick={() => setChecking(false)}>Volver</button>
              </div>
            </div>
          ) : (
            <button type="button" className="ws-button ws-button--outline" onClick={() => setChecking(true)} disabled={busy || units === 0 || tooMany}>
              Registrar devolución
            </button>
          )}
        </Form>
      )}
    </section>
  );
}

/** D-PROC-20 / PROC-V14: what is owed to suppliers, overdue first. */
function PayablesView({ payables }: Readonly<{ payables: Payables | null }>) {
  if (!payables) {
    return <p className="ws-alert" role="alert">No pudimos cargar lo que hay que pagar.</p>;
  }
  if (payables.ordenes.length === 0) {
    return <div className="ws-card"><div className="ws-empty"><b>No le debés nada a nadie.</b>Cuando recibas mercadería, la deuda aparece acá.</div></div>;
  }
  return (
    <section className="ws-card" aria-label="A pagar">
      <p className="ws-meta">
        <span>Total {formatMoney(payables.total)}</span>
        <span>Vencido {formatMoney(payables.vencido)}</span>
        <span>Esta semana {formatMoney(payables.estaSemana)}</span>
      </p>
      {DUE_GROUPS.map((group) => {
        const rows = payables.ordenes.filter((row) => row.grupo === group.key);
        if (rows.length === 0) return null;
        return (
          <div key={group.key}>
            <h2 className="ws-card__title">{group.label}</h2>
            <div className="ws-table-wrap">
              <table className="ws-table">
                <thead>
                  <tr>
                    <th>Proveedor</th>
                    <th>Vence</th>
                    <th className="is-num">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.compraId}>
                      <td>
                        <Link className="ws-catalog__name" to={`/panel/compras?c=${row.compraId}`}>{row.proveedor.nombre}</Link>
                        <small className="ws-catalog__brand">
                          {purchaseNumberLabel(row)}
                          {row.documento ? ` · ${row.documento}` : ' · sin factura'}
                        </small>
                      </td>
                      <td>
                        {dayLabel(row.vencimiento)}
                        {row.diasAtraso > 0 ? <small> · {row.diasAtraso} {row.diasAtraso === 1 ? 'día' : 'días'} de atraso</small> : null}
                      </td>
                      <td className="is-num">
                        {formatMoney(row.saldo)}
                        <br />
                        <Link className="ws-catalog__brand" to={`/panel/compras?c=${row.compraId}#pay-title`}>Pagar</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </section>
  );
}
