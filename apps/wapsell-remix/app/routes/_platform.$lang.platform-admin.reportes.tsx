import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ReportCopyView } from '~/components/platform/ReportCopyView';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { formatDateTime } from '~/utils/format';
import {
  answerText,
  REASON_MIN,
  REPORT_TABS,
  reporterText,
  reportTabOf,
  SUBJECTS,
  type Report,
  type ReportedCase,
  type ReportTab,
} from '~/utils/moderation';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const meta: MetaFunction = () => [{ title: 'Reportes · Plataforma · Wapsell' }];
export const headers = mergeRouteHeaders;

const PATH = '/platform-admin/reportes';

/**
 * OR-B4-065 — what people reported, together when it is about the same store, product, creator or customer.
 * Wapsell suspends it (the reported one reads the reason and never who reported) or dismisses the
 * reports, and can lift a suspension.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const tab = reportTabOf(new URL(request.url).searchParams.get('estado'));
  const { pendientes, casos } = await platformRequest<{ pendientes: number; casos: ReportedCase[] }>(token, `/reportes?estado=${tab}`);
  return data({ tab, pendientes, casos }, { headers: { 'Cache-Control': 'private, no-store' } });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  const id = encodeURIComponent(String(form.get('id') ?? ''));
  const send = (path: string, body?: unknown) => apiRequest(token, `${PATH}/${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) });
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) => data<ActionData>({ ok, message }, { status });
  try {
    if (intent === 'suspender') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < REASON_MIN) return answer(false, 'Escribí el motivo con un poco más de detalle: es lo que va a leer.');
      await send(`${id}/suspender`, { motivo });
      return answer(true, 'Listo, quedó suspendido. Le avisamos por mail con el motivo, sin decirle quién lo reportó.');
    }
    if (intent === 'descartar') {
      await send('descartar', { ids: form.getAll('ids').map(String) });
      return answer(true, 'Listo, descartado. Todo sigue como estaba y nadie recibe un aviso.');
    }
    if (intent === 'restituir') {
      await send(`${id}/restituir`);
      return answer(true, 'Listo, se levantó la suspensión. Le avisamos por mail.');
    }
    return answer(false, 'Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}

const card = 'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const soft = 'text-sm text-[color:var(--text-secondary)]';
const button = 'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';
const chip = 'rounded-full border border-[color:var(--border-default)] px-3 py-1 text-xs font-semibold';

const NOTHING: Readonly<Record<ReportTab, string>> = {
  abiertos: 'No hay reportes para revisar.',
  suspendidos: 'No hay nada suspendido.',
  cerrados: 'Todavía no se cerró ningún reporte.',
};

export default function Reports() {
  const { tab, pendientes, casos } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  return (
    <PlatformShell title="Reportes" subtitle="Lo que las personas reportaron. Suspendé lo que no corresponde o descartá el reporte: al reportado nunca se le dice quién fue.">
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Estado de los reportes">
        {REPORT_TABS.map(([key, label]) => (
          <Link
            key={key}
            to={`?estado=${key}`}
            aria-current={key === tab ? 'page' : undefined}
            className={`${button} ${key === tab ? 'bg-[color:var(--text-primary)] text-[color:var(--surface-card)]' : ''}`}
          >
            {label}
            {key === 'abiertos' && pendientes > 0 ? ` (${pendientes})` : ''}
          </Link>
        ))}
      </nav>
      {result ? (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-[color:var(--status-success-strong)]' : 'text-[color:var(--status-danger-strong)]'}>
          {result.message}
        </p>
      ) : null}
      {casos.length === 0 ? <p className="text-[color:var(--text-secondary)]">{NOTHING[tab]}</p> : null}
      <ul className="grid gap-5">
        {casos.map((item) => (
          <li key={item.clave} className={`${card} grid gap-4`}>
            <CaseHead item={item} />
            <ul className="grid gap-4">
              {item.reportes.map((report) => (
                <ReportRow key={report.id} report={report} />
              ))}
            </ul>
            {tab === 'abiertos' ? <Decide item={item} busy={busy} /> : null}
            {tab === 'suspendidos' ? <Lift item={item} busy={busy} /> : null}
          </li>
        ))}
      </ul>
    </PlatformShell>
  );
}

/** What was reported, as it is today, with the way to see it (nobody sees what is suspended). */
function CaseHead({ item }: Readonly<{ item: ReportedCase }>) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className={chip}>{SUBJECTS[item.sobre].chip}</span>
        <h2 className="text-base font-semibold">
          {item.nombre}
          {item.tienda ? <span className="font-normal text-[color:var(--text-secondary)]"> · {item.tienda}</span> : null}
        </h2>
        {item.suspendido ? <span className={`${chip} bg-[color:var(--status-danger-bg)] text-[color:var(--status-danger-strong)]`}>Suspendido</span> : null}
      </div>
      {item.enlace && !item.suspendido ? (
        <a className="text-sm underline" href={item.enlace} target="_blank" rel="noreferrer">
          Verlo en Wapsell como está hoy
        </a>
      ) : null}
      {item.suspendido && item.motivo ? <p className={soft}>Motivo que leyó: {item.motivo}</p> : null}
    </div>
  );
}

function ReportRow({ report }: Readonly<{ report: Report }>) {
  const { lang = 'es' } = useParams();
  const answered = answerText(report);
  return (
    <li className="grid gap-2 border-t border-[color:var(--border-default)] pt-4">
      <p className="font-semibold">
        {report.motivo}
        {report.tipo === 'CHAT' || report.tipo === 'PERSONA' ? <span className="font-normal"> · desde el chat</span> : null}
      </p>
      {report.detalle ? <p className="whitespace-pre-line">«{report.detalle}»</p> : null}
      <p className={soft}>
        {reporterText(report.quien)}. {formatDateTime(report.fecha)}
      </p>
      {answered ? <p className={soft}>{answered}</p> : null}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Ver lo que reportó</summary>
        <ReportCopyView tipo={report.tipo} copy={report.contenido} files={`/${lang}${PATH}/${report.id}/archivos`} />
      </details>
    </li>
  );
}

/** Suspend with a reason, or dismiss exactly the reports on the screen. */
function Decide({ item, busy }: Readonly<{ item: ReportedCase; busy: boolean }>) {
  const { name, effect } = SUBJECTS[item.sobre];
  return (
    <div className="flex flex-wrap items-end gap-4 border-t border-[color:var(--border-default)] pt-4">
      {item.suspendido ? null : (
        <Form method="post" className="grid min-w-0 flex-1 basis-80 gap-2">
          <input type="hidden" name="intent" value="suspender" />
          <input type="hidden" name="id" value={item.reportes[0].id} />
          <label className="grid gap-1 text-sm font-semibold">
            Motivo (es lo que va a leer)
            <textarea
              name="motivo"
              rows={2}
              required
              minLength={REASON_MIN}
              maxLength={500}
              className="w-full rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 font-normal"
            />
          </label>
          <p className={soft}>{effect}</p>
          <button type="submit" className={`${button} justify-self-start bg-[color:var(--status-danger-bg)] text-[color:var(--status-danger-strong)]`} disabled={busy}>
            Suspender {name}
          </button>
        </Form>
      )}
      <Form method="post">
        <input type="hidden" name="intent" value="descartar" />
        {item.reportes.map(({ id }) => (
          <input key={id} type="hidden" name="ids" value={id} />
        ))}
        <button type="submit" className={button} disabled={busy}>
          {item.reportes.length === 1 ? 'Descartar el reporte' : `Descartar los ${item.reportes.length} reportes`}
        </button>
      </Form>
    </div>
  );
}

function Lift({ item, busy }: Readonly<{ item: ReportedCase; busy: boolean }>) {
  return (
    <Form method="post" className="border-t border-[color:var(--border-default)] pt-4">
      <input type="hidden" name="intent" value="restituir" />
      <input type="hidden" name="id" value={item.reportes[0].id} />
      <button type="submit" className={button} disabled={busy}>
        Levantar la suspensión
      </button>
    </Form>
  );
}
