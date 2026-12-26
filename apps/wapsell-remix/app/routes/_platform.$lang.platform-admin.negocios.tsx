import { platformRequest } from '~/services/platform.server';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { activityLabel, numberText, type BusinessList } from '~/utils/platform';
import { planName } from '~/utils/planes';
import { formatMoney } from '~/utils/format';

export const meta: MetaFunction = () => [{ title: 'Negocios · Plataforma · Wapsell' }];

/** Every Business on Wapsell with its size and activity (aggregates only, OR-B4-038). */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const search = url.searchParams.get('q')?.trim() ?? '';
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const params = new URLSearchParams({ page: String(page), ...(search ? { search } : {}) });
  const list = await platformRequest<BusinessList>(token, `/businesses?${params}`);
  return data({ list, search });
}

export default function PlatformBusinesses() {
  const { list, search } = useLoaderData<typeof loader>();
  const { lang = 'es' } = useParams();
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const pageHref = (page: number) =>
    `?${new URLSearchParams({ page: String(page), ...(search ? { q: search } : {}) })}`;
  return (
    <PlatformShell
      title="Negocios"
      subtitle={`${numberText(list.total)} ${list.total === 1 ? 'negocio' : 'negocios'}${search ? ` con «${search}»` : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Form method="get" role="search" className="flex w-full max-w-xl gap-2">
          <input
            name="q"
            defaultValue={search}
            placeholder="Buscar por nombre o tienda"
            aria-label="Buscar negocios"
            className="min-w-0 flex-1 rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-[color:var(--text-primary)] px-5 py-2.5 text-sm font-medium text-[color:var(--background-default)]"
          >
            Buscar
          </button>
        </Form>
        <Link
          to={`/${lang}/platform-admin/negocios/nuevo`}
          className="rounded-xl bg-[color:var(--action-primary)] px-5 py-2.5 text-sm font-semibold text-[color:var(--text-primary)]"
        >
          Nuevo negocio
        </Link>
      </div>
      <section className="overflow-hidden rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] shadow-sm">
        {list.items.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-[color:var(--text-secondary)]">
            No hay negocios{search ? ' con esa búsqueda' : ''}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-[color:var(--background-default)] text-xs uppercase tracking-wide text-[color:var(--text-secondary)]">
                <tr>
                  <th className="px-6 py-3 font-medium">Negocio</th>
                  <th className="px-4 py-3 font-medium">Owner</th>
                  <th className="px-4 py-3 text-right font-medium">Equipo</th>
                  <th className="px-4 py-3 text-right font-medium">Productos</th>
                  <th className="px-4 py-3 text-right font-medium">Clientes</th>
                  <th className="px-4 py-3 text-right font-medium">Vendido 30 días</th>
                  <th className="px-6 py-3 font-medium">Última actividad</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[color:var(--border-default)]">
                {list.items.map((b) => (
                  <tr key={b.id} className="hover:bg-[color:var(--background-default)]">
                    <td className="px-6 py-4">
                      <Link
                        to={`/${lang}/platform-admin/negocios/${b.id}`}
                        className="font-medium text-[color:var(--text-primary)] underline-offset-2 hover:underline"
                      >
                        {b.nombre}
                      </Link>
                      <span className="block text-xs text-[color:var(--text-secondary)]">
                        /tienda/{b.slug} · alta {new Date(b.createdAt).toLocaleDateString('es-AR')}
                        {` · plan ${planName(b.plan)}`}
                        {b.cobraOnline ? ' · cobra online' : ''}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-[color:var(--text-secondary)]">
                      {b.owner ? (
                        <>
                          {b.owner.nombre}
                          <span className="block text-xs text-[color:var(--text-secondary)]">{b.owner.email}</span>
                        </>
                      ) : (
                        <span className="text-[color:var(--text-secondary)]">Sin Owner</span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-right tabular-nums">{b.equipo}</td>
                    <td className="px-4 py-4 text-right tabular-nums">{numberText(b.productos)}</td>
                    <td className="px-4 py-4 text-right tabular-nums">{numberText(b.clientes)}</td>
                    <td className="px-4 py-4 text-right tabular-nums">
                      {formatMoney(b.vendido30)}
                    </td>
                    <td className="px-6 py-4 text-[color:var(--text-secondary)]">{activityLabel(b.ultimaActividad)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {pages > 1 ? (
        <nav className="flex items-center gap-3 text-sm" aria-label="Páginas">
          {list.page > 1 ? (
            <Link to={pageHref(list.page - 1)} className="underline">
              Anterior
            </Link>
          ) : null}
          <span className="text-[color:var(--text-secondary)]">
            Página {list.page} de {pages}
          </span>
          {list.page < pages ? (
            <Link to={pageHref(list.page + 1)} className="underline">
              Siguiente
            </Link>
          ) : null}
        </nav>
      ) : null}
    </PlatformShell>
  );
}
