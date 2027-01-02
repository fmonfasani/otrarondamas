import type { ReactNode } from 'react';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
  useSearchParams,
} from 'react-router';
import { AlertTriangle, Boxes, CalendarClock, ClipboardCheck, Filter, Layers, PackageX, PackagePlus, Truck, X } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, parseArsNumber } from '~/utils/format';
import {
  ADJUSTMENT_CAUSES,
  adjustmentFrom,
  expiryLabel,
  inventoryAbilities,
  noticeDaysFrom,
  stockCounts,
  type Alerts,
  type Batch,
  type StockMovement,
  type StockRow,
} from '~/utils/inventory';
import type { loader as businessLoader } from './_business';
import { FilterBar, KpiCards, PageHeader, Pagination } from '~/components/panel/PageParts';
import { paginate } from '~/utils/panel-list';

export const meta: MetaFunction = () => [{ title: 'Inventario · Wapsell' }];
export const handle = { pageHeader: true };

/** D-INV-08: the stock table goes by pages, like every list of the panel. */
export const PAGE_SIZE = 25;

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() ?? '';
  const onlyLow = url.searchParams.get('bajo') === '1';
  const selectedId = url.searchParams.get('p');
  const params = new URLSearchParams();
  if (query) params.set('search', query);
  if (onlyLow) params.set('soloConStockBajo', 'true');

  const id = selectedId ? encodeURIComponent(selectedId) : '';
  const [stock, alerts, batches, movements] = await Promise.all([
    settle(apiRequest<StockRow[]>(token, `/inventario/stock${params.size ? `?${params}` : ''}`)),
    settle(apiRequest<Alerts>(token, '/inventario/alertas')),
    selectedId ? settle(apiRequest<Batch[]>(token, `/inventario/productos/${id}/lotes`)) : null,
    selectedId ? settle(apiRequest<StockMovement[]>(token, `/inventario/productos/${id}/movimientos`)) : null,
  ]);
  const selected =
    selectedId && (stock?.find((row) => row.productoId === selectedId) ??
      (await settle(apiRequest<StockRow[]>(token, `/inventario/stock`)))?.find((row) => row.productoId === selectedId));

  const page = paginate(stock ?? [], url.searchParams.get('pagina'), PAGE_SIZE);
  return data({
    available: stock !== null,
    /** Whether it sells by size, to offer the stock by model. */
    bySize: (stock ?? []).some((row) => row.variante),
    page,
    counts: stockCounts(stock ?? []),
    alerts,
    selected: selected || null,
    batches: batches ?? [],
    movements: movements ?? [],
  });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  try {
    if (intent === 'adjust') {
      const loteId = String(form.get('loteId') ?? '');
      if (!loteId) return fail('Elige el lote a ajustar.');
      const parsed = adjustmentFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, '/inventario/ajustes', {
        method: 'POST',
        body: JSON.stringify({ loteId, cantidad: parsed.cantidad, causa: parsed.causa, motivo: parsed.motivo }),
      });
      return data<ActionData>({ ok: true, message: 'Ajuste registrado.' });
    }
    if (intent === 'expiryNotice') {
      // SSD-INV-001 D-INV-06: the business's own days of notice before a lot expires.
      const parsed = noticeDaysFrom(form);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, '/inventario/configuracion', {
        method: 'PUT',
        body: JSON.stringify({ diasAvisoVencimiento: parsed.dias }),
      });
      return data<ActionData>({ ok: true, message: `Te avisamos de los lotes que vencen en los próximos ${parsed.dias} días.` });
    }
    if (intent === 'minimum') {
      const productId = String(form.get('productId') ?? '');
      const value = parseArsNumber(form.get('stockMinimo')) ?? Number.NaN;
      if (!(value >= 0)) return fail('El stock mínimo tiene que ser 0 o más.');
      await apiRequest(token, `/catalogo/productos/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ stockMinimo: value }),
      });
      return data<ActionData>({ ok: true, message: value === 0 ? 'Alerta de stock bajo desactivada.' : `Te avisamos cuando quede ${value} o menos.` });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

const STOCK_FILTERS = [
  { value: '', label: 'Todos' },
  { value: '1', label: 'Stock bajo' },
];

const qty = (value: number | string) => Number(value).toLocaleString('es-AR', { maximumFractionDigits: 3 });

/** Inventario: consolidated stock, alerts, and per-product batches, movements and adjustments. */
export default function InventoryPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user);
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [searchParams] = useSearchParams();
  const base = `/panel/inventario`;
  const hrefWith = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `${base}?${qs}` : base;
  };

  const header = (actions?: ReactNode) => (
    <PageHeader
      eyebrow="Inventario"
      title="Stock"
      lead="Stock por producto, sumando todos sus lotes. La mercadería entra con una compra, con la carga inicial o con un conteo."
      action={actions}
    />
  );

  if (!data.available) {
    return (
      <div className="ws-page ws-page--wide">
        {header()}
        <p className="ws-alert" role="alert">No pudimos cargar el inventario. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const onlyLow = searchParams.get('bajo') === '1';
  const query = searchParams.get('q') ?? '';
  const alerts = data.alerts;
  const selected = data.selected;

  return (
    <div className="ws-page ws-page--wide">
      {header(
        <>
          {data.bySize && (
            <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/modelos">
              <Layers size={16} aria-hidden="true" /> Ver por modelo
            </Link>
          )}
          {can.adjust && (
            <>
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/conteo">
                <ClipboardCheck size={16} aria-hidden="true" /> Contar stock
              </Link>
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/carga-inicial">
                <PackagePlus size={16} aria-hidden="true" /> Carga inicial
              </Link>
            </>
          )}
          {can.purchases && (
            <Link className="ws-button ws-button--outline ws-button--auto" to={`/panel/compras?nueva=1`}>
              <Truck size={16} aria-hidden="true" /> Cargar compra
            </Link>
          )}
        </>,
      )}

      {result && <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>{result.message}</p>}

      {alerts && (
        <KpiCards
          label="Alertas de stock"
          items={[
            { icon: Boxes, tone: 'blue', value: data.counts.productos, label: onlyLow || query ? 'Con este filtro' : 'Productos' },
            {
              icon: AlertTriangle,
              tone: 'red',
              value: alerts.stockBajo.length,
              label: 'Stock bajo',
              note: 'según el mínimo de cada producto',
              to: hrefWith({ bajo: '1', p: null, pagina: null }),
            },
            {
              icon: CalendarClock,
              tone: 'yellow',
              value: alerts.lotesPorVencer.length,
              label: 'Lotes por vencer',
              note: `próximos ${alerts.diasAnticipacion} días`,
            },
            { icon: PackageX, tone: 'neutral', value: data.counts.sinStock, label: 'Sin stock', note: 'productos en 0' },
          ]}
        />
      )}

      {alerts && can.adjust && (
        <details className="ws-catalog__add">
          <summary>Aviso de vencimiento: {alerts.diasAnticipacion} días antes</summary>
          <Form method="post" className="ws-form" key={alerts.diasAnticipacion}>
            <input type="hidden" name="intent" value="expiryNotice" />
            <label className="ws-field">
              <span className="ws-field__label">Avisar de los lotes que vencen en los próximos (días)</span>
              <span className="ws-field__control">
                <input name="diasAvisoVencimiento" inputMode="numeric" required defaultValue={alerts.diasAnticipacion} />
              </span>
            </label>
            <button className="ws-button ws-button--primary" disabled={busy}>Guardar</button>
          </Form>
        </details>
      )}

      {alerts && alerts.lotesPorVencer.length > 0 && (
        <section className="ws-card" aria-labelledby="expiring-title">
          <h2 id="expiring-title" className="ws-card__title">Lotes por vencer</h2>
          <div className="ws-list">
            {alerts.lotesPorVencer.map((batch) => {
              const expiry = expiryLabel(batch.vencimiento);
              return (
                <Link key={batch.loteId} className="ws-list__row" to={hrefWith({ p: batch.productoId })}>
                  <span className="ws-list__main">
                    <b>{batch.productoNombre}</b>
                    <span>Lote {batch.numeroLote} · {qty(batch.cantidad)} unidades</span>
                  </span>
                  <span className={`ws-chip ws-chip--${expiry.tone}`}>{expiry.label}</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Marco estándar §3.2: list and detail 7/5; without a product open, the list takes the width. */}
      <div className={selected ? 'ws-workspace' : undefined}>
        <section className="ws-card ws-card--table" aria-labelledby="stock-title">
          <h2 id="stock-title" className="ws-card__title">Stock por producto</h2>
          <FilterBar
            search={{ placeholder: 'Buscar por nombre o código', value: query }}
            selects={[{ name: 'bajo', label: 'Estado', icon: Filter, value: onlyLow ? '1' : '', options: STOCK_FILTERS }]}
          />
          {data.page.rows.length === 0 ? (
            <div className="ws-empty">
              <b>{onlyLow ? 'No hay productos con stock bajo.' : 'No hay productos activos.'}</b>
              {!onlyLow && 'Carga productos en Mercadería; su stock entra con la carga inicial o con una compra.'}
            </div>
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--stock">
                <thead>
                  <tr>
                    <th>Producto</th>
                    <th>Código</th>
                    <th className="is-num">Stock</th>
                    <th className="is-num">Reservado</th>
                    <th className="is-num">Disponible</th>
                    <th className="is-num">Mínimo</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.page.rows.map((row) => (
                    <tr key={row.productoId} className={row.productoId === selected?.productoId ? 'is-selected' : undefined}>
                      <td>
                        <Link className="ws-catalog__name" to={hrefWith({ p: row.productoId })}>{row.nombre}</Link>
                      </td>
                      <td className="ws-catalog__code">{row.codigoInterno}</td>
                      <td className="is-num">{qty(row.stockTotal)}</td>
                      <td className="is-num">{row.reservado > 0 ? qty(row.reservado) : '—'}</td>
                      <td className="is-num">{qty(row.disponible)}</td>
                      <td className="is-num">{row.stockMinimo > 0 ? qty(row.stockMinimo) : '—'}</td>
                      <td>
                        {row.stockBajo ? (
                          <span className="ws-chip ws-chip--warning">Stock bajo</span>
                        ) : row.stockTotal <= 0 ? (
                          <span className="ws-chip ws-chip--muted">Sin stock</span>
                        ) : row.disponible <= 0 ? (
                          <span className="ws-chip ws-chip--secondary">Todo reservado</span>
                        ) : (
                          <span className="ws-chip ws-chip--success">OK</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <Pagination page={data.page} noun="productos" />
            </div>
          )}
        </section>

        {selected && (
          <aside className="ws-card ws-catalog__editor" aria-labelledby="stock-detail-title">
            <div className="ws-card__head">
              <h2 id="stock-detail-title" className="ws-card__title">{selected.nombre}</h2>
              <Link className="ws-icon-button" to={hrefWith({ p: null })} aria-label="Cerrar">
                <X size={18} aria-hidden="true" />
              </Link>
            </div>
            <p className="ws-meta">
              <span>{selected.codigoInterno}</span>
              <b>Stock total: {qty(selected.stockTotal)}</b>
              {selected.reservado > 0 && (
                <span>
                  Reservado para pedidos: {qty(selected.reservado)} · disponible: {qty(selected.disponible)}
                </span>
              )}
            </p>

            <div className="ws-context__group">
              <span>LOTES</span>
              {data.batches.length === 0 ? (
                <p className="ws-page__lead">Sin lotes. El stock entra con una compra, la carga inicial o un conteo.</p>
              ) : (
                <ul className="ws-batches">
                  {data.batches.map((batch) => {
                    const expiry = expiryLabel(batch.vencimiento);
                    return (
                      <li key={batch.id}>
                        <span>
                          <b>Lote {batch.numeroLote}</b>
                          <small>{expiry.label}</small>
                        </span>
                        <b>{qty(batch.cantidad)}</b>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {can.adjust && data.batches.length > 0 && (
              <details className="ws-catalog__add">
                <summary>Ajustar stock</summary>
                <Form method="post" className="ws-form" key={data.movements.length}>
                  <input type="hidden" name="intent" value="adjust" />
                  <input type="hidden" name="unidadBase" value={selected?.unidadBase ?? ''} />
                  <label className="ws-field">
                    <span className="ws-field__label">Lote</span>
                    <span className="ws-field__control">
                      <select name="loteId" required>
                        {data.batches.map((batch) => (
                          <option key={batch.id} value={batch.id}>Lote {batch.numeroLote} ({qty(batch.cantidad)})</option>
                        ))}
                      </select>
                    </span>
                  </label>
                  <div className="ws-catalog__pair">
                    <label className="ws-field">
                      <span className="ws-field__label">Movimiento</span>
                      <span className="ws-field__control">
                        <select name="direccion" defaultValue="salida">
                          <option value="salida">Restar</option>
                          <option value="entrada">Sumar</option>
                        </select>
                      </span>
                    </label>
                    <label className="ws-field">
                      <span className="ws-field__label">Cantidad</span>
                      <span className="ws-field__control"><input name="cantidad" inputMode="decimal" required /></span>
                    </label>
                  </div>
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo</span>
                    <span className="ws-field__control">
                      <select name="causa" defaultValue="CONTEO">
                        {ADJUSTMENT_CAUSES.map((cause) => <option key={cause.value} value={cause.value}>{cause.label}</option>)}
                      </select>
                    </span>
                  </label>
                  <label className="ws-field">
                    <span className="ws-field__label">Detalle (opcional; obligatorio si es "Otro")</span>
                    <span className="ws-field__control"><input name="detalle" maxLength={160} /></span>
                  </label>
                  <button className="ws-button ws-button--primary" disabled={busy}>Registrar ajuste</button>
                </Form>
              </details>
            )}

            {can.setMinimum && (
              <Form method="post" className="ws-form ws-form--inline" key={`min-${selected.stockMinimo}`}>
                <input type="hidden" name="intent" value="minimum" />
                <input type="hidden" name="productId" value={selected.productoId} />
                <label className="ws-field">
                  <span className="ws-field__label">Avisarme con stock mínimo de</span>
                  <span className="ws-field__control"><input name="stockMinimo" inputMode="decimal" defaultValue={String(selected.stockMinimo)} /></span>
                </label>
                <button className="ws-button ws-button--outline" disabled={busy}>Guardar</button>
              </Form>
            )}

            <div className="ws-context__group">
              <span>ÚLTIMOS MOVIMIENTOS</span>
              {data.movements.length === 0 ? (
                <p className="ws-page__lead">Todavía no hay movimientos.</p>
              ) : (
                <ul className="ws-batches">
                  {data.movements.map((movement) => (
                    <li key={movement.id}>
                      <span>
                        <b>{movement.motivo}</b>
                        <small>{formatDateTime(movement.createdAt)}{movement.loteVencidoAlMomento ? ' · lote vencido' : ''}</small>
                      </span>
                      <b className={movement.tipoMovimiento === 'ENTRADA' ? 'is-in' : 'is-out'}>
                        {movement.tipoMovimiento === 'ENTRADA' ? '+' : '−'}{qty(movement.cantidad)}
                      </b>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
