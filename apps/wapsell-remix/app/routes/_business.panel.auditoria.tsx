import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useSearchParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { loadAuditPage } from '~/services/audit.server';
import { auditQuery, hasFilters } from '~/utils/audit';
import { SectionTabs } from '~/components/panel/PageParts';
import { AuditEntries, AuditPager } from '~/components/panel/AuditEntries';

export const meta: MetaFunction = () => [{ title: 'Auditoría · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * Auditoría — who did what in the Business, and what changed (OR-B4-041). The Owner sees
 * everyone and can download it; everyone else sees only what they did.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await loadAuditPage(token, new URL(request.url).searchParams, { forbidden: 'Tu rol no tiene permiso para ver la auditoría del negocio.' }));
}

export default function Auditoria() {
  const { list, error } = useLoaderData<typeof loader>();
  const [search] = useSearchParams();
  const base = `/panel/auditoria`;
  const pageHref = (page: number) => `?${auditQuery(search, { page: String(page) })}`;
  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">REPORTES</p>
          <h1 className="ws-page__title">Auditoría</h1>
          <p className="ws-page__lead">
            {list?.todo
              ? 'Quién hizo qué en el negocio y qué cambió. Nada de esto se puede editar ni borrar.'
              : 'Lo que hiciste vos en el negocio y qué cambió. El Owner ve los movimientos de todo el equipo.'}
          </p>
        </div>
        {list?.todo && (
          <a
            className="ws-button ws-button--outline ws-button--auto"
            href={`${base}/exportar?${auditQuery(search)}`}
            download
          >
            Descargar CSV
          </a>
        )}
      </div>
      <SectionTabs />

      <Form method="get" className="ws-audit-filters" aria-label="Filtrar movimientos">
        <label className="ws-field">
          <span className="ws-field__label">Desde</span>
          <span className="ws-field__control">
            <input type="date" name="desde" defaultValue={search.get('desde') ?? ''} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Hasta</span>
          <span className="ws-field__control">
            <input type="date" name="hasta" defaultValue={search.get('hasta') ?? ''} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Tema</span>
          <span className="ws-field__control">
            <select name="tema" defaultValue={search.get('tema') ?? ''}>
              <option value="">Todos</option>
              {list?.temas.map((t) => (
                <option key={t.clave} value={t.clave}>
                  {t.nombre}
                </option>
              ))}
            </select>
          </span>
        </label>
        {list?.todo && (
          <label className="ws-field">
            <span className="ws-field__label">Persona</span>
            <span className="ws-field__control">
              <select name="usuarioId" defaultValue={search.get('usuarioId') ?? ''}>
                <option value="">Todo el equipo</option>
                {list.personas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            </span>
          </label>
        )}
        <div className="ws-audit-filters__actions">
          <button className="ws-button ws-button--primary ws-button--auto" type="submit">
            Filtrar
          </button>
          {hasFilters(search) && (
            <Link className="ws-link" to=".">
              Limpiar
            </Link>
          )}
        </div>
      </Form>

      {error && (
        <p className="ws-alert" role="alert">
          {error}
        </p>
      )}
      {list?.items.length === 0 && (
        <div className="ws-empty">
          <b>No hay movimientos{hasFilters(search) ? ' con esos filtros' : ' todavía'}.</b> Acá van
          a aparecer las ventas, los cambios de precio, la caja, el equipo y más.
        </div>
      )}
      {list && list.items.length > 0 && <AuditEntries list={list} noun={['movimiento', 'movimientos']} withTopic />}
      {list && <AuditPager list={list} href={pageHref} />}
    </div>
  );
}
