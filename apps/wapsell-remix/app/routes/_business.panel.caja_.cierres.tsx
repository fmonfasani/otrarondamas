import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useLoaderData } from 'react-router';
import { PageHeader } from '~/components/panel/PageParts';
import { ShiftsTable } from '~/components/panel/CashParts';
import { requireAuth } from '~/services/auth.server';
import { loadCash } from '~/services/cash.server';

export const meta: MetaFunction = () => [{ title: 'Cierres · Caja · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await loadCash(token, { shifts: true }));
}

/** Caja · Cierres: the shifts the person may see (D-CASH-15), each one opening its detail. */
export default function CashClosingsPage() {
  const { status, shifts } = useLoaderData<typeof loader>();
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
          <ShiftsTable shifts={shifts} />
        </section>
      ) : null}
    </div>
  );
}
