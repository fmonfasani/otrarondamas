import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useSearchParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime } from '~/utils/format';
import { auditQuery, type AuditList } from '~/utils/audit';
import { SectionTabs } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Actividad · Mercadería · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * F2c (Mercadería ERP, Owner 2026-12-11) — what happened to the merchandise: products, prices,
 * categories and packs, read from the audit trail (topic «Productos y precios»). Same rules as
 * Auditoría: the Owner sees the whole team; everyone else, what they did.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const search = new URL(request.url).searchParams;
  const page = Math.max(1, Number(search.get('page')) || 1);
  try {
    const list = await apiRequest<AuditList>(token, `/auditoria?${auditQuery(search, { tema: 'precios', page: String(page) })}`);
    return data({ list, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 400 || error.status === 403)) {
      return data({
        list: null,
        error: error.status === 403 ? 'Tu rol no tiene permiso para ver la actividad.' : error.message,
      });
    }
    throw error;
  }
}

export default function MercaderiaActividad() {
  const { list, error } = useLoaderData<typeof loader>();
  const [search] = useSearchParams();
  const pages = list ? Math.max(1, Math.ceil(list.total / list.pageSize)) : 1;
  const pageHref = (page: number) => `?${auditQuery(search, { page: String(page) })}`;
  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">MERCADERÍA</p>
          <h1 className="ws-page__title">Actividad</h1>
          <p className="ws-page__lead">
            {list?.todo
              ? 'Qué cambió en la mercadería y quién lo hizo: productos, precios, categorías y packs.'
              : 'Lo que cambiaste vos en la mercadería. El Owner ve los cambios de todo el equipo.'}
          </p>
        </div>
      </div>
      <SectionTabs />

      {error && (
        <p className="ws-alert" role="alert">
          {error}
        </p>
      )}
      {list?.items.length === 0 && (
        <div className="ws-empty">
          <b>Todavía no hay cambios.</b> Acá aparecen los productos nuevos, los cambios de precio, las categorías y los packs.
        </div>
      )}
      {list && list.items.length > 0 && (
        <section className="ws-card">
          <p className="ws-meta ws-audit-count">
            {list.total} {list.total === 1 ? 'cambio' : 'cambios'}
          </p>
          <table className="ws-table ws-table--audit">
            <thead>
              <tr>
                <th>Cuándo</th>
                <th>Quién</th>
                <th>Qué hizo</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((it) => (
                <tr key={it.id}>
                  <td data-label="Cuándo">{formatDateTime(it.fecha)}</td>
                  <td data-label="Quién">{it.persona?.nombre ?? 'Sistema'}</td>
                  <td data-label="Qué hizo">
                    <Link className="ws-link" to={`/panel/auditoria/${it.id}`}>
                      {it.nombre}
                    </Link>
                    {(it.sobre || it.motivo) && (
                      <small className="ws-team__email">{[it.sobre, it.motivo].filter(Boolean).join(' · ')}</small>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {list && pages > 1 && (
        <nav className="ws-audit-pager" aria-label="Páginas">
          {list.page > 1 && (
            <Link className="ws-link" to={pageHref(list.page - 1)}>
              Anterior
            </Link>
          )}
          <span className="ws-meta">
            Página {list.page} de {pages}
          </span>
          {list.page < pages && (
            <Link className="ws-link" to={pageHref(list.page + 1)}>
              Siguiente
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
