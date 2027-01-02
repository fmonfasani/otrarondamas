import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useNavigation } from 'react-router';
import { BadgeCheck, Calendar, CircleAlert, Clock, ListFilter, Wallet } from 'lucide-react';
import { creatorName } from '~/components/panel/CampaignAgreement';
import { FilterBar, KpiCards, PageHeader, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, screenVisit, settle } from '~/services/api.server';
import { formatMoney } from '~/utils/format';
import { type Account, ACCOUNT_STATES, accountState, LEGEND, MONTH_OPTIONS, monthText, yearOf, yearOptions } from '~/utils/liquidaciones';

export const meta: MetaFunction = () => [{ title: 'Liquidaciones · Wapsell' }];
export const handle = { pageHeader: true };

interface Row extends Account {
  alias: string | null;
}
interface Accounts {
  anio: number;
  resumen: { aPagar: string; sinConfirmar: string; enDisputa: string; confirmado: string };
  items: Row[];
}

/** SSD-STL-001 STL-V01 — what the business owes each creator, month by month. */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = url.searchParams;
  const anio = yearOf(params.get('anio'));
  const mes = MONTH_OPTIONS.find((m) => m.value === params.get('mes'))?.value ?? '';
  const asked = params.get('estado') ?? '';
  const estado = Object.hasOwn(ACCOUNT_STATES, asked) ? asked : '';
  const query = new URLSearchParams({ ...(anio ? { anio } : {}), ...(mes ? { mes } : {}), ...(estado ? { estado } : {}) });
  const list = await settle(apiRequest<Accounts>(token, `/red/liquidaciones?${query}`, { headers: screenVisit('/liquidaciones') }));
  return data({ year: anio, mes, estado, years: yearOptions(), failed: list === null, anio: list?.anio ?? null, summary: list?.resumen ?? null, rows: list?.items ?? [] });
}

const STATE_OPTIONS = [{ value: '', label: 'Todos los estados' }, ...Object.entries(ACCOUNT_STATES).map(([value, { label }]) => ({ value, label }))];
const ALL_MONTHS = [{ value: '', label: 'Todos los meses' }, ...MONTH_OPTIONS];

type PageData = ReturnType<typeof useLoaderData<typeof loader>>;

function AccountsTable({ rows }: Readonly<{ rows: PageData['rows'] }>) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th scope="col">Creador</th>
            <th scope="col">Mes</th>
            <th scope="col">Estado</th>
            <th scope="col" className="is-num">Total</th>
            <th scope="col" className="is-num">Pagado</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const state = accountState(a);
            return (
              <tr key={a.id}>
                <td className="ws-table__strong">
                  <Link className="ws-link" to={`/panel/liquidaciones/${a.id}`} aria-label={`Ver la cuenta de ${monthText(a)} con ${creatorName(a.alias)}`}>{creatorName(a.alias)}</Link>
                </td>
                <td>{monthText(a)}</td>
                <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                <td className="is-num">{formatMoney(a.total)}</td>
                <td className="is-num">{formatMoney(a.pagado)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function AccountsList({ d }: Readonly<{ d: PageData }>) {
  if (d.failed) return <p className="ws-alert" role="alert">No pudimos cargar las liquidaciones. Puede que tu rol no tenga acceso.</p>;
  const filtered = Boolean(d.year || d.mes || d.estado);
  return (
    <>
      <FilterBar
        selects={[
          { name: 'anio', label: 'Año', icon: Calendar, value: d.year, options: d.years },
          { name: 'mes', label: 'Mes', icon: Calendar, value: d.mes, options: ALL_MONTHS },
          { name: 'estado', label: 'Estado', icon: ListFilter, value: d.estado, options: STATE_OPTIONS },
        ]}
      />
      {d.rows.length > 0 && <AccountsTable rows={d.rows} />}
      {d.rows.length === 0 && (
        <p className="ws-empty">{filtered ? 'No hay cuentas con esos filtros.' : 'Cuando tengas acuerdos con creadores, vas a ver acá lo que les debés.'}</p>
      )}
    </>
  );
}

export default function SettlementsPage() {
  const d = useLoaderData<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  const s = d.summary;
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader eyebrow="Red" title="Liquidaciones" lead={`Lo que le debés a cada creador, mes por mes. ${LEGEND}`} />
      {s && (
        <KpiCards
          label={'Resumen de las cuentas'}
          items={[
            { icon: Wallet, tone: 'yellow', value: formatMoney(s.aPagar), label: 'A pagar' },
            { icon: Clock, tone: 'blue', value: formatMoney(s.sinConfirmar), label: 'Pagado, sin confirmar' },
            { icon: CircleAlert, tone: 'red', value: formatMoney(s.enDisputa), label: 'No les llegó' },
            { icon: BadgeCheck, tone: 'green', value: formatMoney(s.confirmado), label: 'Confirmado', note: `(en ${d.anio})` },
          ]}
        />
      )}
      <section className="ws-card ws-card--table" aria-label="Cuentas con creadores" aria-busy={busy}>
        <AccountsList d={d} />
      </section>
    </div>
  );
}
