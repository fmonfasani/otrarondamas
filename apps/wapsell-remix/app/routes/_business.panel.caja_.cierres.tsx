import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useSearchParams } from 'react-router';
import { PageHeader, Pagination } from '~/components/panel/PageParts';
import { ShiftsTable } from '~/components/panel/CashParts';
import { requireAuth } from '~/services/auth.server';
import { loadCash } from '~/services/cash.server';
import { screenVisit } from '~/services/api.server';
import { shiftDateFilter } from '~/utils/cash';
import { paginate } from '~/utils/panel-list';

export const meta: MetaFunction = () => [{ title: 'Cierres · Caja · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const filter = shiftDateFilter(new URL(request.url).searchParams);
  // A bad range is not sent: the page says why and lists nothing.
  const cash = await loadCash(token, {
    shifts: !filter.error,
    shiftsQuery: filter.query,
    headers: screenVisit('/caja/cierres'),
  });
  return data({ ...cash, filter });
}

/** Caja · Cierres: the shifts the person may see (D-CASH-15), each one opening its detail. */
export default function CashClosingsPage() {
  const { status, shifts, filter } = useLoaderData<typeof loader>();
  const filtered = Boolean(filter.desde || filter.hasta);
  const [params] = useSearchParams();
  const page = paginate(shifts, params.get('pagina'));
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={status?.caja.nombre ?? 'Caja'}
        title="Cierres"
        lead="Cada turno con su monto inicial, lo contado en el último arqueo y la diferencia. Tocá la apertura para ver el detalle."
      />
      {!status ? <p className="ws-alert" role="alert">No pudimos cargar la caja. Puede que tu rol no tenga acceso.</p> : null}
      {status ? (
        <section className="ws-card" aria-labelledby="history-title">
          <h2 id="history-title" className="ws-card__title">Turnos</h2>
          <Form method="get" className="ws-audit-filters" aria-label="Filtrar turnos por día">
            <label className="ws-field">
              <span className="ws-field__label">Desde</span>
              <span className="ws-field__control">
                <input type="date" name="desde" defaultValue={filter.desde} />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Hasta</span>
              <span className="ws-field__control">
                <input type="date" name="hasta" defaultValue={filter.hasta} />
              </span>
            </label>
            <div className="ws-audit-filters__actions">
              <button className="ws-button ws-button--primary ws-button--auto" type="submit">Filtrar</button>
              {filtered ? <Link className="ws-link" to=".">Limpiar</Link> : null}
            </div>
          </Form>
          {filter.error ? <p className="ws-alert" role="alert">{filter.error}</p> : null}
          {filter.error ? null : <ShiftsTable shifts={page.rows} filtered={filtered} />}
          {filter.error ? null : <Pagination page={page} noun={page.total === 1 ? 'turno' : 'turnos'} />}
          <p className="ws-field__hint">Los días son del negocio (empiezan a la hora que configuraste). Se muestran hasta 50 turnos.</p>
        </section>
      ) : null}
    </div>
  );
}
