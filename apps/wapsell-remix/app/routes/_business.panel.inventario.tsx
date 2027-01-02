import type { ReactNode } from 'react';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
  useSearchParams,
} from 'react-router';
import { AlertTriangle, Boxes, CalendarClock, ClipboardCheck, FileDown, Layers, PackageX, PackagePlus, Truck, X } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, parseArsNumber } from '~/utils/format';
import {
  ADJUSTMENT_CAUSES,
  adjustmentFrom,
  expiryLabel,
  inventoryAbilities,
  noticeDaysFrom,
  type Batch,
  type StockMovement,
  type StockRow,
} from '~/utils/inventory';
import type { loader as businessLoader } from './_business';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';
import { cardLink, cleared, hrefOf, isFiltered, only, pageOf, renamedAddress, searchQuery, type ListResults } from '~/utils/list-search';
import { forRole, stockText } from '~/utils/product-search';
import { OLD_STOCK_NAMES, STOCK_SEARCH, type FoundStock } from '~/utils/product-views';
import { exportHref } from '~/utils/stock-export';

export const meta: MetaFunction = () => [{ title: 'Inventario · Wapsell' }];
export const handle = { pageHeader: true };

type StockResults = ListResults<FoundStock, 'activos' | 'stock:sin' | 'stock:bajo' | 'vencimiento:vencido' | 'vencimiento:pronto'> & {
  /** How many days ahead «vence pronto» looks. */
  diasAnticipacion: number;
  /** Whether it sells by size, to offer the stock by model. */
  porModelo: boolean;
};

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = renamedAddress(url, OLD_STOCK_NAMES);
  if (moved) throw redirect(moved);
  const selectedId = url.searchParams.get('p');
  const id = selectedId ? encodeURIComponent(selectedId) : '';
  const [results, batches, movements] = await Promise.all([
    // SSD-SRC-001: filtered, counted and paged by the API, so «bajo mínimo» never misses a product.
    settle(apiRequest<StockResults>(token, `/inventario/stock/buscar?${searchQuery(url.searchParams, STOCK_SEARCH)}`)),
    selectedId ? settle(apiRequest<Batch[]>(token, `/inventario/productos/${id}/lotes`)) : null,
    selectedId ? settle(apiRequest<StockMovement[]>(token, `/inventario/productos/${id}/movimientos`)) : null,
  ]);
  // The product open at the side may be out of the page in sight.
  const selected: Detail | null = selectedId
    ? (results?.filas.find((row) => row.productoId === selectedId) ??
      (await settle(apiRequest<StockRow[]>(token, '/inventario/stock')))?.find((row) => row.productoId === selectedId) ??
      null)
    : null;

  return data({ results, selected, batches: batches ?? [], movements: movements ?? [] });
}

/** What the side needs of a product, from either list. */
type Detail = Pick<StockRow, 'productoId' | 'nombre' | 'codigoInterno' | 'unidadBase' | 'stockTotal' | 'reservado' | 'disponible' | 'stockMinimo'>;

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
  const { params } = useListParams();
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

  const { results, selected } = data;
  if (!results) {
    return (
      <div className="ws-page ws-page--wide">
        {header()}
        <p className="ws-alert" role="alert">No pudimos cargar el inventario. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const { tarjetas } = results;
  const card = (key: string, value: string) => cardLink(params, STOCK_SEARCH, key, value);
  const expired = tarjetas['vencimiento:vencido'];

  return (
    <div className="ws-page ws-page--wide">
      {header(
        <>
          {results.porModelo && (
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
          {can.export && (
            <Link className="ws-button ws-button--outline ws-button--auto" to={exportHref(params)}>
              <FileDown size={16} aria-hidden="true" /> Exportar
            </Link>
          )}
          {can.purchases && (
            <Link className="ws-button ws-button--outline ws-button--auto" to={`/panel/compras?nueva=1`}>
              <Truck size={16} aria-hidden="true" /> Cargar compra
            </Link>
          )}
        </>,
      )}

      {result && <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>{result.message}</p>}

      <KpiCards
        label="Tu stock"
        items={[
          { icon: Boxes, tone: 'blue', value: tarjetas.activos, label: 'Productos activos', to: hrefOf(cleared(params, STOCK_SEARCH)) },
          { icon: PackageX, tone: 'neutral', value: tarjetas['stock:sin'], label: 'Sin stock', ...card('stock', 'sin') },
          { icon: AlertTriangle, tone: 'red', value: tarjetas['stock:bajo'], label: 'Bajo mínimo', note: 'según el de cada producto', ...card('stock', 'bajo') },
          {
            icon: CalendarClock,
            tone: 'yellow',
            value: tarjetas['vencimiento:pronto'],
            label: 'Vence pronto',
            note: `próximos ${results.diasAnticipacion} días`,
            ...card('vencimiento', 'pronto'),
          },
        ]}
      />

      {expired > 0 && !card('vencimiento', 'vencido').active && (
        <p className="ws-catalog__notice">
          <span>
            <b>{expired === 1 ? '1 producto tiene mercadería vencida.' : `${expired} productos tienen mercadería vencida.`}</b> Revisala y sacala del stock.
          </span>
          <Link className="ws-button ws-button--outline ws-button--auto" to={hrefOf(only(params, STOCK_SEARCH, 'vencimiento', 'vencido'))}>
            Ver cuáles
          </Link>
        </p>
      )}

      {can.adjust && (
        <details className="ws-catalog__add">
          <summary>Aviso de vencimiento: {results.diasAnticipacion} días antes</summary>
          <Form method="post" className="ws-form" key={results.diasAnticipacion}>
            <input type="hidden" name="intent" value="expiryNotice" />
            <label className="ws-field">
              <span className="ws-field__label">Avisar de los lotes que vencen en los próximos (días)</span>
              <span className="ws-field__control">
                <input name="diasAvisoVencimiento" inputMode="numeric" required defaultValue={results.diasAnticipacion} />
              </span>
            </label>
            <button className="ws-button ws-button--primary" disabled={busy}>Guardar</button>
          </Form>
        </details>
      )}

      {/* Marco estándar §3.2: list and detail 7/5; without a product open, the list takes the width. */}
      <div className={selected ? 'ws-workspace' : undefined}>
        <section className="ws-card ws-catalog__list" aria-label="Stock por producto">
          <ListSearch
            definition={forRole(STOCK_SEARCH, results.opciones, params)}
            options={results.opciones}
            suggestions={results.sugerencias}
            total={results.total}
          />
          {results.filas.length === 0 ? (
            <NothingFound clear={isFiltered(params, STOCK_SEARCH) ? hrefOf(cleared(params, STOCK_SEARCH)) : null}>
              <b>No hay productos activos.</b>
              Cargá productos en «Productos»; su stock entra con la carga inicial o con una compra.
            </NothingFound>
          ) : (
            <ul className="ws-hit">
              {results.filas.map((row) => (
                <StockLine key={row.productoId} row={row} selected={row.productoId === selected?.productoId} href={hrefWith({ p: row.productoId })} />
              ))}
            </ul>
          )}
          <Pagination page={pageOf(results)} noun={results.total === 1 ? 'producto' : 'productos'} />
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

/** A product of the list: what there is, what is held, its minimum and when it expires. */
function StockLine({ row, selected, href }: Readonly<{ row: FoundStock; selected: boolean; href: string }>) {
  const expiry = row.vencimiento ? expiryLabel(row.vencimiento) : null;
  return (
    <li className={`ws-hit__row${selected ? ' is-selected' : ''}`}>
      <div className="ws-hit__what">
        <Link className="ws-catalog__name" to={href} preventScrollReset aria-current={selected ? 'true' : undefined}>
          {row.nombre}
        </Link>
        <p className="ws-hit__meta">
          {[
            row.codigoInterno,
            row.marca,
            row.reservado > 0 ? `${qty(row.stockTotal)} en total, ${qty(row.reservado)} reservado` : null,
            row.stockMinimo > 0 ? `mínimo ${qty(row.stockMinimo)}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="ws-hit__marks">
          <StockState row={row} />
          {expiry && <StatusPill tone={expiry.tone}>{expiry.label}</StatusPill>}
        </div>
      </div>
      <div className="ws-hit__figure">
        <b className={row.disponible <= 0 ? 'is-out' : undefined}>{stockText(row.disponible, row.unidadBase)}</b>
        {row.disponible > 0 && <small>disponible</small>}
      </div>
    </li>
  );
}

function StockState({ row }: Readonly<{ row: FoundStock }>) {
  if (row.nivel === 'bajo') return <StatusPill tone="warning">Bajo mínimo</StatusPill>;
  if (row.nivel === 'con') return <StatusPill tone="success">Con stock</StatusPill>;
  return row.stockTotal > 0 ? <StatusPill tone="secondary">Todo reservado</StatusPill> : <StatusPill tone="danger">Sin stock</StatusPill>;
}
