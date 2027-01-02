import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { Handshake, Receipt, RotateCcw, Wallet, X } from 'lucide-react';
import { Act, CampaignAgreement, creatorName, Folded, type PanelAgreement } from '~/components/panel/CampaignAgreement';
import { CampaignFields } from '~/components/panel/CampaignFields';
import { KpiCards, PageHeader, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { ProposeAgreement } from '~/components/panel/ProposeAgreement';
import { Field } from '~/components/red/AgreementParts';
import type { loader as businessLoader } from '~/routes/_business';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit, settle } from '~/services/api.server';
import { agreementState, approved, type Campaign, campaignState, deliverablesOf, endOf, formatDays, isLive, type Metrics, shortDays, termsOf, textOf } from '~/utils/colaboraciones';
import { formatMoney } from '~/utils/format';
import { todayAR } from '~/utils/reports';
import { allows } from '~/utils/viewer';

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [{ title: `${loaderData?.campaign.nombre ?? 'Campaña'} · Wapsell` }];
export const handle = { pageHeader: true };

interface Detail extends Campaign {
  metricas: Metrics;
  acuerdos: PanelAgreement[];
}

/** SSD-COL-001 COL-V03 to V06 — one campaign: what it sold, its agreements and one of them beside. */
export async function loader({ request, params, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  let campaign: Detail;
  try {
    campaign = await apiRequest<Detail>(token, `/red/campanas/${encodeURIComponent(params.id ?? '')}`, { headers: screenVisit('/campanas') });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // An id that is not one is a 400 in the API: for who opens the link, the campaign does not exist.
    throw new Response(error.message, { status: error.status === 400 ? 404 : error.status });
  }
  const proposing = url.searchParams.get('proponer');
  const favorites =
    proposing === null ? null : await settle(apiRequest<{ creadores: Array<{ alias: string; nombreVisible: string; aceptaPropuestas: boolean }> }>(token, '/red/creadores?favoritos=1'));
  return data({
    campaign,
    selected: campaign.acuerdos.find((a) => a.id === url.searchParams.get('a')) ?? null,
    proposing,
    creators: (favorites?.creadores ?? []).filter((c) => c.aceptaPropuestas).map((c) => ({ alias: c.alias, nombre: c.nombreVisible })),
    editing: url.searchParams.has('editar'),
    done: url.searchParams.get('listo'),
    today: todayAR(),
  });
}

type Call = { path: string; method?: string; body?: unknown; done: string };

/** What each button asks the API, and what it says when it is done. */
function callOf(form: FormData, campaignId: string): Call | null {
  const text = (name: string) => textOf(form, name);
  const id = encodeURIComponent(text('id'));
  const campaign = `/red/campanas/${campaignId}`;
  const agreement = `/red/acuerdos/${id}`;
  const deliverable = `/red/entregables/${id}`;
  const expectedVersion = Number(text('version'));
  const calls: Record<string, () => Call> = {
    abrir: () => ({ path: `${campaign}/abrir`, done: 'Campaña abierta. Ya se la podés proponer a creadores.' }),
    cerrar: () => ({ path: `${campaign}/cerrar`, done: 'Campaña cerrada.' }),
    cancelar: () => ({ path: `${campaign}/cancelar`, body: { motivo: text('motivo') || undefined }, done: 'Campaña cancelada.' }),
    editar: () => ({
      path: campaign,
      method: 'PATCH',
      body: { nombre: text('nombre'), objetivo: text('objetivo'), desde: text('desde'), hasta: text('hasta') },
      done: 'Cambios guardados.',
    }),
    aceptar: () => ({ path: `${agreement}/aceptar`, body: { expectedVersion }, done: 'Listo, quedó aceptado.' }),
    contrapropuesta: () => ({ path: `${agreement}/contrapropuesta`, body: { expectedVersion, terminos: termsOf(form) }, done: 'Contrapropuesta enviada.' }),
    retirar: () => ({ path: `${agreement}/retirar`, done: 'Retiraste la propuesta.' }),
    'cancelar-acuerdo': () => ({ path: `${agreement}/cancelar`, body: endOf(form), done: 'Acuerdo cancelado.' }),
    incumplido: () => ({ path: `${agreement}/incumplido`, body: endOf(form), done: 'Acuerdo marcado como incumplido.' }),
    aprobar: () => ({ path: `${deliverable}/aprobar`, done: 'Publicación aprobada.' }),
    'pedir-cambios': () => ({ path: `${deliverable}/pedir-cambios`, body: { comentario: text('comentario') }, done: 'Pediste cambios.' }),
    extender: () => ({ path: `${deliverable}/extender`, body: { nuevaFecha: text('nuevaFecha') }, done: 'Le diste más plazo.' }),
  };
  const intent = text('intent');
  return Object.hasOwn(calls, intent) ? calls[intent]() : null;
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const campaignId = encodeURIComponent(params.id ?? '');
  const send = (path: string, method: string, body?: unknown) =>
    apiRequest<{ id: string; estado: string }>(token, path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    if (form.get('intent') === 'proponer') {
      const created = await send(`/red/campanas/${campaignId}/acuerdos`, 'POST', {
        creadorAlias: textOf(form, 'creadorAlias'),
        terminos: termsOf(form),
        entregables: deliverablesOf(form),
      });
      return redirect(`/panel/campanas/${campaignId}?a=${created.id}&listo=propuesta`);
    }
    if (form.get('intent') === 'chat') {
      const chat = await apiRequest<{ conversationId: string }>(token, `/red/acuerdos/${encodeURIComponent(textOf(form, 'id'))}/chat`, { method: 'POST' });
      return redirect(`/panel/mensajes?c=${encodeURIComponent(chat.conversationId)}`);
    }
    const call = callOf(form, campaignId);
    if (!call) return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
    const after = await send(call.path, call.method ?? 'POST', call.body);
    if (form.get('intent') === 'editar') return redirect(`/panel/campanas/${campaignId}?listo=editada`);
    const finished = form.get('intent') === 'aprobar' && after.estado === 'CUMPLIDO';
    return data({ ok: true, message: finished ? 'Aprobaste todo: el acuerdo quedó cumplido.' : call.done });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data({ ok: false, message: error.message }, { status: error.status });
  }
}

const ARRIVED: Record<string, string> = {
  abierta: 'Campaña abierta. Ya se la podés proponer a creadores.',
  creada: 'Guardamos la campaña como borrador. Abrila para proponérsela a creadores.',
  editada: 'Cambios guardados.',
  propuesta: 'Propuesta enviada. El creador la ve en su cuenta.',
};

type PageData = ReturnType<typeof useLoaderData<typeof loader>>;

function AgreementsTable({ rows, selectedId, hrefOf }: Readonly<{ rows: PageData['campaign']['acuerdos']; selectedId?: string; hrefOf: (id: string) => string }>) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th scope="col">Creador</th>
            <th scope="col">Estado</th>
            <th scope="col">Fechas</th>
            <th scope="col" className="is-num">Aprobadas</th>
            <th scope="col" className="is-num">Monto neto</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const state = agreementState(a, 'COMERCIO');
            return (
              <tr key={a.id} className={a.id === selectedId ? 'is-selected' : undefined}>
                <td className="ws-table__strong">
                  <Link className="ws-link" to={hrefOf(a.id)} aria-label={`Ver el acuerdo con ${creatorName(a.alias)}`} preventScrollReset>{creatorName(a.alias)}</Link>
                </td>
                <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                <td className="ws-table__days">{shortDays(a.terminos)}</td>
                <td className="is-num">{approved(a)} de {a.entregables.length}</td>
                <td className="is-num">{a.metricas.medicion === 'ACTIVA' ? formatMoney(a.metricas.neto) : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Open, edit, close and cancel, as far as the campaign's state lets. */
function CampaignMoves({ campaign, editHref, busy }: Readonly<{ campaign: PageData['campaign']; editHref: string; busy: boolean }>) {
  const { estado, acuerdos } = campaign;
  const editable = estado === 'BORRADOR' || estado === 'ABIERTA';
  if (!editable && estado !== 'POR_CERRAR') return null;
  return (
    <section className="ws-card" aria-label="Acciones de la campaña">
      <div className="ws-inline-form">
        {estado === 'BORRADOR' && <Act intent="abrir" label="Abrir campaña" primary busy={busy} />}
        {editable && <Link className="ws-button ws-button--outline ws-button--auto" to={editHref} preventScrollReset>Editar</Link>}
      </div>
      {estado !== 'BORRADOR' && (
        <Folded title="Cerrar la campaña">
          {acuerdos.some(isLive) ? (
            <p className="ws-meta">Todavía hay acuerdos sin terminar. La vas a poder cerrar cuando terminen todos.</p>
          ) : (
            <>
              <p className="ws-meta">Ya no se la vas a poder proponer a nadie. Lo que vendió queda guardado.</p>
              <Act intent="cerrar" label="Cerrar la campaña" busy={busy} />
            </>
          )}
        </Folded>
      )}
      {editable && (
        <Folded title="Cancelar la campaña">
          <Form method="post" className="ws-form" preventScrollReset>
            <input type="hidden" name="intent" value="cancelar" />
            <p className="ws-meta">Se retiran las propuestas sin responder. Si hay acuerdos aceptados, cancelalos antes. No se puede deshacer.</p>
            <Field label="Motivo (opcional)">
              <input name="motivo" maxLength={300} autoComplete="off" />
            </Field>
            <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Cancelar la campaña</button>
          </Form>
        </Folded>
      )}
    </section>
  );
}

function EditCampaign({ campaign, busy, closeTo }: Readonly<{ campaign: PageData['campaign']; busy: boolean; closeTo: string }>) {
  return (
    <aside className="ws-card" aria-labelledby="edit-title">
      <div className="ws-card__head">
        <h2 id="edit-title" className="ws-card__title">Editar campaña</h2>
        <Link className="ws-icon-button" to={closeTo} aria-label="Cerrar" preventScrollReset>
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="editar" />
        <CampaignFields campaign={campaign} />
        <button className="ws-button ws-button--primary" disabled={busy}>Guardar cambios</button>
      </Form>
    </aside>
  );
}

export default function CampaignPage() {
  const d = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = (permission: string) => allows(layout?.user, permission, ['OWNER', 'ADMIN']);
  const canManage = can('CAMPAIGNS_MANAGE');
  const c = d.campaign;
  const m = c.metricas;
  const state = campaignState(c.estado);
  const open = c.estado === 'ABIERTA';
  const base = `/panel/campanas/${c.id}`;
  const arrived = d.done && !result ? ARRIVED[d.done] : undefined;
  const common = { campaign: c, busy, closeTo: base };
  let aside = null;
  if (canManage && open && d.proposing !== null) aside = <ProposeAgreement alias={d.proposing} creators={d.creators} today={d.today} {...common} />;
  else if (canManage && d.editing) aside = <EditCampaign {...common} />;
  else if (d.selected) aside = <CampaignAgreement key={d.selected.id} a={d.selected} canManage={canManage} canReview={can('CAMPAIGNS_APPROVE_DELIVERABLES')} {...common} />;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Red · Campaña"
        title={c.nombre}
        lead={[formatDays(c), c.objetivo].filter(Boolean).join(' · ')}
        selectors={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
        selectorsLabel="Estado de la campaña"
        action={canManage && open ? <Link className="ws-button ws-button--primary ws-button--auto" to={`${base}?proponer`}>Proponer a un creador</Link> : undefined}
      />
      <KpiCards
        label="Resultado de la campaña"
        items={[
          { icon: Handshake, tone: 'neutral', value: c.acuerdos.length, label: 'Acuerdos' },
          { icon: Receipt, tone: 'blue', value: m.ventas, label: 'Ventas', note: m.medicion === 'SIN_CODIGO' ? '(sin medición todavía)' : undefined },
          { icon: RotateCcw, tone: 'red', value: formatMoney(m.reversiones), label: 'Anulado o devuelto' },
          { icon: Wallet, tone: 'green', value: formatMoney(m.neto), label: 'Monto neto' },
        ]}
      />
      <div aria-live="polite">
        {arrived && <ResultNote ok message={arrived} />}
        {result && <ResultNote ok={result.ok} message={result.message} />}
      </div>
      <div className={aside ? 'ws-workspace' : undefined}>
        <section className="ws-card ws-card--table" aria-labelledby="agreements-title" aria-busy={busy}>
          <div className="ws-card__head">
            <h2 id="agreements-title" className="ws-card__title">Acuerdos con creadores</h2>
            <Link className="ws-link" to="/panel/campanas">Todas las campañas</Link>
          </div>
          {c.acuerdos.length === 0 ? (
            <p className="ws-empty"><b>Todavía no hay acuerdos.</b> {open ? 'Proponésela a un creador.' : 'Aparecen acá cuando se la proponés a un creador.'}</p>
          ) : (
            <AgreementsTable rows={c.acuerdos} selectedId={d.selected?.id} hrefOf={(id) => `${base}?a=${id}`} />
          )}
        </section>
        {aside}
      </div>
      {canManage && <CampaignMoves key={c.estado} campaign={c} editHref={`${base}?editar`} busy={busy} />}
    </div>
  );
}
