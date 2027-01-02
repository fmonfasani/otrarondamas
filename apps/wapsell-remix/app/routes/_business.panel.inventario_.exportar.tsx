import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useLoaderData, useNavigate } from 'react-router';
import { AlertTriangle, Boxes, CalendarClock, CircleDollarSign, Download } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, screenVisit, settle } from '~/services/api.server';
import { formatMoney } from '~/utils/format';
import { cleared, hrefOf, isFiltered, renamedAddress } from '~/utils/list-search';
import { forRole } from '~/utils/product-search';
import { OLD_STOCK_NAMES, STOCK_SEARCH } from '~/utils/product-views';
import { byLotHref, exportProblem, exportQuery, type StockExportPreview } from '~/utils/stock-export';
import { KpiCards, PageHeader, StatusPill, type Kpi } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';

export const meta: MetaFunction = () => [{ title: 'Exportar stock · Inventario · Wapsell' }];
export const handle = { pageHeader: true };

/** SSD-PINV-001 INV-V07 (D-PINV-04 B) — the stock in Excel, with the filters of Stock. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = renamedAddress(url, OLD_STOCK_NAMES);
  if (moved) throw redirect(moved);
  const preview = await settle(
    apiRequest<StockExportPreview>(token, `/inventario/stock/exportar/vista-previa?${exportQuery(url.searchParams)}`, {
      headers: screenVisit('/inventario/exportar'),
    }),
  );
  return data({ preview });
}

const STATE_TONE: Record<string, string> = {
  'Con stock': 'success',
  'Bajo mínimo': 'warning',
  'Todo reservado': 'secondary',
  'Sin stock': 'danger',
};
const qty = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 4 });
const count = (value: number) => value.toLocaleString('es-AR');
/** «2027-02-01» → «01/02/2027». */
const day = (iso: string) => iso.split('-').reverse().join('/');

export default function ExportStockPage() {
  const { preview } = useLoaderData<typeof loader>();
  const { params, loading } = useListParams();
  const navigate = useNavigate();
  const header = <PageHeader eyebrow="Inventario" title="Exportar stock" lead="Bajá el stock a Excel con los filtros que elijas." />;

  if (!preview) {
    return (
      <div className="ws-page ws-page--wide">
        {header}
        <p className="ws-alert" role="alert">No pudimos cargar el stock. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const { tarjetas, filas, filasArchivo, porLote } = preview;
  const costs = tarjetas.valor !== undefined;
  const problem = exportProblem(preview);
  const kpis: Kpi[] = [
    { icon: Boxes, tone: 'blue', value: count(tarjetas.productos), label: 'Productos en el archivo' },
    { icon: AlertTriangle, tone: 'red', value: count(tarjetas.bajoMinimo), label: 'Bajo mínimo' },
    {
      icon: CalendarClock,
      tone: 'yellow',
      value: count(tarjetas.lotesPorVencer),
      label: 'Lotes por vencer',
      note: `próximos ${preview.diasAnticipacion} días`,
    },
  ];
  if (tarjetas.valor !== undefined) {
    kpis.push({ icon: CircleDollarSign, tone: 'neutral', value: formatMoney(tarjetas.valor), label: 'Valor del stock', note: 'disponible, a costo promedio' });
  }

  return (
    <div className="ws-page ws-page--wide">
      {header}
      <KpiCards label="Lo que va en el archivo" items={kpis} />
      <div className="ws-workspace">
        <section className="ws-card" aria-label="Vista previa" aria-busy={loading}>
          <h2 className="ws-card__title">Vista previa</h2>
          <ListSearch
            definition={forRole(STOCK_SEARCH, preview.opciones, params)}
            options={preview.opciones}
            suggestions={preview.sugerencias}
            total={preview.total}
          />
          {filas.length === 0 ? (
            <NothingFound clear={isFiltered(params, STOCK_SEARCH) ? hrefOf(cleared(params, STOCK_SEARCH)) : null}>
              <b>No hay productos que coincidan.</b> Cargá productos en «Productos» y después bajá su stock.
            </NothingFound>
          ) : (
            <>
              <div className="ws-table-wrap">
                <table className="ws-table">
                  <thead>
                    <tr>
                      <th scope="col">Producto</th>
                      {porLote && <th scope="col">Lote</th>}
                      {porLote && <th scope="col" className="is-num">En el lote</th>}
                      <th scope="col" className="is-num">Stock</th>
                      <th scope="col" className="is-num">Disponible</th>
                      <th scope="col">Estado</th>
                      {costs && <th scope="col" className="is-num">{porLote ? 'Valor del lote' : 'Valor'}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((row) => (
                      <tr key={`${row.productoId}:${row.numeroLote ?? ''}`}>
                        <td>
                          <b>{row.nombre}</b>
                          <br />
                          <small>{[row.codigoInterno, row.categoria].filter(Boolean).join(' · ')}</small>
                        </td>
                        {porLote && (
                          <td>
                            {row.numeroLote ?? 'Sin lotes'}
                            {row.vencimiento && (
                              <>
                                <br />
                                <small>Vence {day(row.vencimiento)}</small>
                              </>
                            )}
                          </td>
                        )}
                        {porLote && <td className="is-num">{typeof row.cantidadLote === 'number' ? qty(row.cantidadLote) : ''}</td>}
                        <td className="is-num">{qty(row.stock)}</td>
                        <td className="is-num">{qty(row.disponible)}</td>
                        <td><StatusPill tone={STATE_TONE[row.estado] ?? 'muted'}>{row.estado}</StatusPill></td>
                        {costs && <td className="is-num">{formatMoney(row.valor)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {filasArchivo > filas.length && (
                <p className="ws-page__lead">Estas son las primeras {filas.length} filas de {count(filasArchivo)}.</p>
              )}
            </>
          )}
        </section>

        <aside className="ws-card" aria-labelledby="export-title">
          <h2 id="export-title" className="ws-card__title">Tu archivo</h2>
          <label className="ws-check">
            <input
              type="checkbox"
              checked={params.get('porLote') === 'true'}
              onChange={(event) => navigate(hrefOf(byLotHref(params, event.currentTarget.checked)), { preventScrollReset: true })}
            />
            <span>
              <b>Una fila por lote</b>
              <small>Suma el número de lote, su vencimiento, dónde está y cuánto tiene.</small>
            </span>
          </label>
          <dl className="ws-audit-facts">
            <dt>Filas</dt>
            <dd>{count(filasArchivo)}</dd>
            <dt>Columnas</dt>
            <dd>{preview.columnas.join(', ')}</dd>
            {!costs && (
              <>
                <dt>Costos</dt>
                <dd>No salen en el archivo, porque tu rol no los ve.</dd>
              </>
            )}
          </dl>
          {problem && <p className="ws-alert" role="alert">{problem}</p>}
          {problem || filasArchivo === 0 ? (
            <button type="button" className="ws-button ws-button--primary" disabled>
              <Download size={16} aria-hidden="true" /> Descargar Excel
            </button>
          ) : (
            <a className="ws-button ws-button--primary" href={`/panel/inventario/exportar/archivo?${exportQuery(params)}`} download>
              <Download size={16} aria-hidden="true" /> Descargar Excel
            </a>
          )}
        </aside>
      </div>
    </div>
  );
}
