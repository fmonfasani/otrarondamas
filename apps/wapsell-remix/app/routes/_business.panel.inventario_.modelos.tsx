import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useRouteLoaderData, useSearchParams } from 'react-router';
import { ArrowLeft, ClipboardCheck, Filter } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, settle } from '~/services/api.server';
import { inventoryAbilities, type StockRow } from '~/utils/inventory';
import { paginate } from '~/utils/panel-list';
import { matchesModel, sizeLabel, stockModels } from '~/utils/product-models';
import type { loader as businessLoader } from './_business';
import { FilterBar, PageHeader, Pagination } from '~/components/panel/PageParts';

export const handle = { pageHeader: true };
export const meta: MetaFunction = () => [{ title: 'Stock por modelo · Wapsell' }];

const PAGE_SIZE = 25;

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  // The whole stock, not the API's search: that one stops at 50 products and would cut a model.
  const stock = await settle(apiRequest<StockRow[]>(token, '/inventario/stock'));
  const query = url.searchParams.get('q')?.trim() ?? '';
  const onlyMissing = url.searchParams.get('falta') === '1';
  const models = stockModels((stock ?? []).filter((row) => row.variante)).filter((m) => (!onlyMissing || m.agotados > 0) && (!query || matchesModel(m, query)));
  return data({
    available: stock !== null,
    units: models.reduce((sum, m) => sum + m.total, 0),
    page: paginate(models, url.searchParams.get('pagina'), PAGE_SIZE),
  });
}

const qty = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });

/** Stock por modelo: each model with its colours and, side by side, what is left of every size. */
export default function StockByModelPage() {
  const { available, units, page } = useLoaderData<typeof loader>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = inventoryAbilities(layout?.user.rol ?? '');
  const [params] = useSearchParams();
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title="Stock por modelo"
        lead="Lo disponible de cada modelo, por color y talle. Los talles en 0 son los que te faltan."
        action={
          <>
            <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario">
              <ArrowLeft size={16} aria-hidden="true" /> Stock
            </Link>
            {can.adjust && (
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/inventario/conteo">
                <ClipboardCheck size={16} aria-hidden="true" /> Contar stock
              </Link>
            )}
          </>
        }
      />
      {!available ? (
        <p className="ws-alert" role="alert">No pudimos cargar el stock. Puede que tu rol no tenga acceso.</p>
      ) : (
        <section className="ws-card" aria-label="Modelos">
          <FilterBar
            search={{ placeholder: 'Buscar por modelo, color o código', value: params.get('q') ?? '' }}
            selects={[
              {
                name: 'falta',
                label: 'Talles',
                icon: Filter,
                value: params.get('falta') === '1' ? '1' : '',
                options: [
                  { value: '', label: 'Todos' },
                  { value: '1', label: 'Con talles agotados' },
                ],
              },
            ]}
          />
          {page.rows.length === 0 ? (
            <div className="ws-empty">
              <b>No hay modelos para mostrar.</b>
              Para agrupar un producto, cargale las características «Modelo», «Color» y «Talle».
            </div>
          ) : (
            <>
              <p className="ws-meta">{qty(units)} unidades disponibles en {page.total} {page.total === 1 ? 'modelo' : 'modelos'}</p>
              <ul className="ws-models">
                {page.rows.map((model) => (
                  <li key={model.key} className="ws-models__model">
                    <h2 className="ws-models__head">
                      <span>{model.modelo}</span>
                      <span>{qty(model.total)}</span>
                    </h2>
                    {model.colores.map((color) =>
                      color.title ? (
                        <div key={color.key} className="ws-models__color">
                          <span>{color.color ?? 'Sin color'}</span>
                          <ul className="ws-models__sizes">
                            {color.rows.map((row) => (
                              <li key={row.productoId}>
                                <Link
                                  className={`ws-models__size${row.disponible <= 0 ? ' is-out' : ''}`}
                                  to={`/panel/inventario?p=${encodeURIComponent(row.productoId)}`}
                                  aria-label={`${model.modelo}${color.color ? ` ${color.color}` : ''}, ${sizeLabel(row)}: ${qty(row.disponible)}`}
                                >
                                  <small>{row.variante?.talle ?? 'Único'}</small>
                                  <b>{qty(row.disponible)}</b>
                                </Link>
                              </li>
                            ))}
                          </ul>
                          <b>{qty(color.total)}</b>
                        </div>
                      ) : null,
                    )}
                  </li>
                ))}
              </ul>
              <Pagination page={page} noun={page.total === 1 ? 'modelo' : 'modelos'} />
            </>
          )}
        </section>
      )}
    </div>
  );
}
