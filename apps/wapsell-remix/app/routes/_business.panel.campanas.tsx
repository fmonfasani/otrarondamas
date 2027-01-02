import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import { ClipboardCheck, Handshake, ListFilter, Megaphone, MessageSquareReply, Receipt, X } from 'lucide-react';
import { FilterBar, KpiCards, PageHeader, Pagination, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { CampaignFields } from '~/components/panel/CampaignFields';
import type { loader as businessLoader } from '~/routes/_business';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit, settle } from '~/services/api.server';
import { apiPage } from '~/utils/atribucion';
import { type Campaign, CAMPAIGN_STATES, campaignState, shortDays } from '~/utils/colaboraciones';
import { formatMoney } from '~/utils/format';
import { todayAR } from '~/utils/reports';
import { allows } from '~/utils/viewer';

export const meta: MetaFunction = () => [{ title: 'Campañas · Wapsell' }];
export const handle = { pageHeader: true };

interface Row extends Campaign {
  acuerdos: number;
  ventas: number;
  neto: string;
  medicion: 'ACTIVA' | 'SIN_CODIGO';
}
interface Campaigns {
  total: number;
  pagina: number;
  porPagina: number;
  resumen: { activas: number; enCurso: number; porRevisar: number; porResponder: number; ventasDelMes: number; netoDelMes: string };
  campanas: Row[];
}

/** SSD-COL-001 COL-V01/V02 — the business's campaigns with creators, and the form for a new one. */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = url.searchParams;
  const q = (params.get('q') ?? '').trim().slice(0, 80);
  const asked = params.get('estado') ?? '';
  const estado = Object.hasOwn(CAMPAIGN_STATES, asked) ? asked : '';
  const page = Math.max(1, Math.trunc(Number(params.get('pagina'))) || 1);
  const query = new URLSearchParams({ page: String(page), ...(q ? { q } : {}), ...(estado ? { estado } : {}) });
  const list = await settle(apiRequest<Campaigns>(token, `/red/campanas?${query}`, { headers: screenVisit('/campanas') }));
  return data({
    q,
    estado,
    failed: list === null,
    summary: list?.resumen ?? null,
    page: apiPage(list?.campanas ?? [], list?.total ?? 0, list?.pagina ?? 1, list?.porPagina ?? 20),
    creating: params.has('nueva'),
    today: todayAR(),
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const open = form.get('intent') === 'abrir';
  let id: string;
  try {
    const body = { nombre: text('nombre'), objetivo: text('objetivo') || undefined, desde: text('desde'), hasta: text('hasta') };
    ({ id } = await apiRequest<{ id: string }>(token, '/red/campanas', { method: 'POST', body: JSON.stringify(body) }));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data({ ok: false, message: error.message }, { status: error.status });
  }
  // It is saved already: if it does not open, its page shows it as a draft, with the button to try again.
  const opened = open ? await settle(apiRequest(token, `/red/campanas/${id}/abrir`, { method: 'POST' })) : null;
  return redirect(`/panel/campanas/${id}?listo=${opened ? 'abierta' : 'creada'}`);
}

const STATE_OPTIONS = [{ value: '', label: 'Todos los estados' }, ...Object.entries(CAMPAIGN_STATES).map(([value, { label }]) => ({ value, label }))];

function NewCampaign({ today, busy }: Readonly<{ today: string; busy: boolean }>) {
  return (
    <aside className="ws-card" aria-labelledby="new-campaign-title">
      <div className="ws-card__head">
        <h2 id="new-campaign-title" className="ws-card__title">Nueva campaña</h2>
        <Link className="ws-icon-button" to="/panel/campanas" aria-label="Cerrar">
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <p className="ws-meta">Abrila cuando quieras empezar a proponérsela a creadores.</p>
      <Form method="post" className="ws-form">
        <CampaignFields min={today} />
        <div className="ws-inline-form">
          <button className="ws-button ws-button--primary ws-button--auto" name="intent" value="abrir" disabled={busy}>Guardar y abrir</button>
          <button className="ws-button ws-button--outline ws-button--auto" name="intent" value="guardar" disabled={busy}>Guardar borrador</button>
        </div>
      </Form>
    </aside>
  );
}

function CampaignsTable({ rows }: Readonly<{ rows: Row[] }>) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th scope="col">Campaña</th>
            <th scope="col">Fechas</th>
            <th scope="col">Estado</th>
            <th scope="col" className="is-num">Acuerdos</th>
            <th scope="col" className="is-num">Ventas</th>
            <th scope="col" className="is-num">Monto neto</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const state = campaignState(c.estado);
            return (
              <tr key={c.id}>
                <td className="ws-table__strong">
                  <Link className="ws-link" to={`/panel/campanas/${c.id}`}>{c.nombre}</Link>
                </td>
                <td className="ws-table__days">{shortDays(c)}</td>
                <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                <td className="is-num">{c.acuerdos}</td>
                <td className="is-num">{c.ventas}</td>
                <td className="is-num">{formatMoney(c.neto)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type PageData = ReturnType<typeof useLoaderData<typeof loader>>;

function CampaignsList({ d, canManage }: Readonly<{ d: PageData; canManage: boolean }>) {
  if (d.failed) return <p className="ws-alert" role="alert">No pudimos cargar las campañas. Puede que tu rol no tenga acceso.</p>;
  if (d.page.total === 0 && !d.q && !d.estado) {
    return (
      <div className="ws-empty">
        <Megaphone size={28} aria-hidden="true" />
        <p><b>Todavía no tenés campañas.</b> Creá una y proponésela a un creador.</p>
        {canManage && !d.creating && <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/campanas?nueva">Crear campaña</Link>}
      </div>
    );
  }
  return (
    <>
      <FilterBar
        search={{ placeholder: 'Buscar por nombre', value: d.q }}
        selects={[{ name: 'estado', label: 'Estado', icon: ListFilter, value: d.estado, options: STATE_OPTIONS }]}
      />
      {d.page.total === 0 ? <p className="ws-empty">No hay campañas con esos filtros.</p> : <CampaignsTable rows={d.page.rows} />}
      <Pagination page={d.page} noun={d.page.total === 1 ? 'campaña' : 'campañas'} />
    </>
  );
}

export default function CampaignsPage() {
  const d = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const [params] = useSearchParams();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = allows(layout?.user, 'CAMPAIGNS_MANAGE', ['OWNER', 'ADMIN']);
  const creating = d.creating && canManage;
  const s = d.summary;
  const newHref = new URLSearchParams(params);
  newHref.set('nueva', '');

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Red"
        title="Campañas"
        lead="Acordá con creadores qué publican, cuándo y por cuánto, y mirá qué te vendió cada campaña."
        action={canManage ? <Link className="ws-button ws-button--primary ws-button--auto" to={`/panel/campanas?${newHref}`}>Nueva campaña</Link> : undefined}
      />
      {s && (
        <KpiCards
          label="Resumen de campañas"
          items={[
            { icon: Megaphone, tone: 'blue', value: s.activas, label: 'Campañas activas' },
            { icon: Handshake, tone: 'neutral', value: s.enCurso, label: 'Acuerdos en curso' },
            { icon: MessageSquareReply, tone: 'orange', value: s.porResponder, label: 'Propuestas por responder' },
            { icon: ClipboardCheck, tone: 'yellow', value: s.porRevisar, label: 'Publicaciones por revisar' },
            { icon: Receipt, tone: 'green', value: formatMoney(s.netoDelMes), label: 'Vendido este mes', note: `(${s.ventasDelMes} ${s.ventasDelMes === 1 ? 'venta' : 'ventas'})` },
          ]}
        />
      )}
      <div aria-live="polite">{result && <ResultNote ok={result.ok} message={result.message} />}</div>
      <div className={creating ? 'ws-workspace' : undefined}>
        <section className="ws-card ws-card--table" aria-label="Campañas" aria-busy={busy}>
          <CampaignsList d={d} canManage={canManage} />
        </section>
        {creating && <NewCampaign today={d.today} busy={busy} />}
      </div>
    </div>
  );
}
