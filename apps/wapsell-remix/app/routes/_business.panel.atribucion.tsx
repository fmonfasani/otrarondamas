import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams, useSubmit } from 'react-router';
import { useState } from 'react';
import { CalendarDays, ListFilter, Percent, Receipt, Sparkles, TicketPercent, Wallet, X } from 'lucide-react';
import { CodeAlerts } from '~/components/panel/CodeAlerts';
import { CopyLink } from '~/components/panel/CopyLink';
import { FilterBar, KpiCards, PageHeader, Pagination, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit, settle } from '~/services/api.server';
import { customerSite } from '~/services/sitio.server';
import { alertText, type CodeAlert, apiPage, CODE_STATES, codeState, creatorLink, filterCodes, movesOf, recordState, suggestedCode } from '~/utils/atribucion';
import { formatDateTime, formatMoney } from '~/utils/format';
import { paginate } from '~/utils/panel-list';
import { PERIODS, periodFrom } from '~/utils/reports';

export const meta: MetaFunction = () => [{ title: 'Atribución · Wapsell' }];
export const handle = { pageHeader: true };

const PAGE_SIZE = 20;

interface CodeRow {
  id: string;
  codigo: string;
  estado: string;
  alias: string | null;
  propuestoAt: string;
  aceptadoAt: string | null;
  ventas: number;
  montoNeto: string;
  reversiones: number;
}
interface Summary {
  ventas: number;
  montoNeto: string;
  creadoresActivos: number;
  ventasDelNegocio: number;
  porcentajeConCodigo: number;
  codigos: CodeRow[];
}
interface SaleRow {
  id: string;
  ventaId: string;
  numero: number | null;
  fecha: string;
  codigo: string;
  montoNeto: string;
  estado: string;
}
interface Sales {
  total: number;
  pagina: number;
  porPagina: number;
  ventas: SaleRow[];
}
type HistoryRow = { que: string; cuando: string; quien: string | null };

/**
 * SSD-ATR-001 ATR-V01/V02/V03 — which creator sold what: the business's codes with what each one
 * brought in the period, one code's detail (or the form that proposes a new one) beside the list,
 * and the attributed sales one by one (`?vista=ventas`). Owner and Admin (ATTRIBUTION_VIEW/MANAGE).
 */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = url.searchParams;
  const vista = params.get('vista') === 'ventas' ? ('ventas' as const) : ('codigos' as const);
  const { desde, hasta, periodo } = periodFrom(params.has('periodo') || params.has('desde') ? params : new URLSearchParams('periodo=30d'));
  const period = `desde=${desde}&hasta=${hasta}`;
  const q = (params.get('q') ?? '').trim().slice(0, 40);
  const asked = Math.max(1, Math.trunc(Number(params.get('pagina'))) || 1);
  const selectedId = params.get('c');
  const salesQuery = new URLSearchParams({ desde, hasta, page: String(asked), ...(q ? { codigo: q } : {}) });
  const [summary, business, sales, alerts] = await Promise.all([
    settle(apiRequest<Summary>(token, `/red/atribucion/resumen?${period}`, { headers: screenVisit('/atribucion') })),
    settle(apiRequest<{ slug: string }>(token, '/negocio')),
    vista === 'ventas' ? settle(apiRequest<Sales>(token, `/red/atribucion/ventas?${salesQuery}`)) : null,
    settle(apiRequest<CodeAlert[]>(token, '/red/atribucion/alertas')),
  ]);
  const codes = summary?.codigos ?? [];
  const selected = codes.find((c) => c.id === selectedId) ?? null;
  const history = selected ? await settle(apiRequest<HistoryRow[]>(token, `/red/atribucion/codigos/${selected.id}/historial`)) : null;
  const estado = params.get('estado') ?? '';
  return data({
    vista,
    periodo,
    q,
    estado,
    failed: summary === null,
    salesFailed: vista === 'ventas' && sales === null,
    summary,
    codes: paginate(filterCodes(codes, q, estado), asked, PAGE_SIZE),
    sales: apiPage(sales?.ventas ?? [], sales?.total ?? 0, sales?.pagina ?? 1, sales?.porPagina ?? PAGE_SIZE),
    alerts: alerts ?? [],
    selected,
    history,
    proposing: params.get('nuevo'),
    justProposed: params.has('propuesto'),
    slug: business?.slug ?? null,
    site: customerSite(),
  });
}

type ActionData = { ok: boolean; message: string };

const DONE: Record<string, string> = {
  pausar: 'Código pausado: las ventas nuevas ya no cuentan para este creador.',
  activar: 'Código activo otra vez.',
  baja: 'Código dado de baja. Lo que ya vendió queda en el historial.',
};

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const intent = text('intent');
  try {
    if (intent === 'proponer') {
      const created = await apiRequest<{ id: string }>(token, '/red/atribucion/codigos', {
        method: 'POST',
        body: JSON.stringify({ creadorAlias: text('creadorAlias'), codigo: text('codigo') }),
      });
      return redirect(`/panel/atribucion?c=${encodeURIComponent(created.id)}&propuesto=1`);
    }
    if (Object.hasOwn(DONE, intent)) {
      await apiRequest(token, `/red/atribucion/codigos/${encodeURIComponent(text('id'))}/${intent}`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: DONE[intent] });
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
  }
  return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
}

const aliasText = (alias: string | null) => (alias ? `@${alias}` : 'Cuenta borrada');

/** ATR-V02 — proposes a code to a creator; it counts once they accept it. */
function NewCode({ alias, slug, site, busy, closeTo }: Readonly<{ alias: string; slug: string | null; site: string; busy: boolean; closeTo: string }>) {
  const [creator, setCreator] = useState(alias);
  // What the person typed wins over the suggestion.
  const [own, setOwn] = useState<string | null>(null);
  const code = own ?? suggestedCode(creator);
  return (
    <aside className="ws-card" aria-labelledby="new-code-title">
      <div className="ws-card__head">
        <h2 id="new-code-title" className="ws-card__title">Nuevo código</h2>
        <Link className="ws-icon-button" to={closeTo} aria-label="Cerrar">
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <p className="ws-meta">El creador lo tiene que aceptar desde su cuenta. Hasta entonces no cuenta ventas.</p>
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="proponer" />
        <label className="ws-field">
          <span className="ws-field__label">Alias del creador</span>
          <span className="ws-field__control">
            <input name="creadorAlias" value={creator} onChange={(e) => setCreator(e.target.value)} placeholder="@juana.cocina" required maxLength={31} autoCapitalize="none" autoComplete="off" />
          </span>
          <span className="ws-field__hint">
            Si no lo sabés, buscalo en <Link className="ws-link" to="/panel/creadores">Creadores</Link>.
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Código</span>
          <span className="ws-field__control">
            <input name="codigo" value={code} onChange={(e) => setOwn(e.target.value.toUpperCase())} placeholder="JUANA10" required minLength={3} maxLength={20} pattern="[A-Za-z0-9]{3,20}" autoComplete="off" />
          </span>
          <span className="ws-field__hint">De 3 a 20 letras o números, sin espacios.</span>
        </label>
        {slug && code.length >= 3 && (
          <p className="ws-meta">
            El link va a ser <code>{creatorLink(site, slug, code)}</code>
          </p>
        )}
        <button className="ws-button ws-button--primary" disabled={busy}>Proponer código</button>
      </Form>
    </aside>
  );
}

/** One code: when it was accepted, its link, its history and what can be done with it. */
function CodeDetail({ code, alert, history, slug, site, busy, closeTo }: Readonly<{ code: CodeRow; alert?: CodeAlert; history: HistoryRow[] | null; slug: string | null; site: string; busy: boolean; closeTo: string }>) {
  const state = codeState(code.estado);
  const moves = movesOf(code.estado);
  return (
    <aside className="ws-card" aria-labelledby="code-title">
      <div className="ws-card__head">
        <h2 id="code-title" className="ws-card__title">{code.codigo}</h2>
        <Link className="ws-icon-button" to={closeTo} aria-label="Cerrar">
          <X size={18} aria-hidden="true" />
        </Link>
      </div>
      <div>
        <StatusPill tone={state.tone}>{state.label}</StatusPill>
      </div>
      <p className="ws-meta">
        {code.aceptadoAt ? `${aliasText(code.alias)} lo aceptó el ${formatDateTime(code.aceptadoAt)}` : `Propuesto a ${aliasText(code.alias)} el ${formatDateTime(code.propuestoAt)}`}
      </p>
      {alert && (
        <p className="ws-warning-note">
          {alertText(alert)} Mirá esas ventas antes de decidir; si algo no cierra, podés pausarlo.
        </p>
      )}
      {code.estado === 'ACTIVO' && slug && (
        <div className="ws-context__group">
          <h3>Link del creador</h3>
          <code>{creatorLink(site, slug, code.codigo)}</code>
          <CopyLink value={creatorLink(site, slug, code.codigo)} />
        </div>
      )}
      {moves.length > 0 && (
        <div className="ws-context__group">
          {moves.map(({ accion, label }) => (
            <Form key={accion} method="post" className="ws-inline-form">
              <input type="hidden" name="intent" value={accion} />
              <input type="hidden" name="id" value={code.id} />
              <button
                className="ws-button ws-button--auto ws-button--outline"
                disabled={busy}
                onClick={(event) => {
                  if (accion === 'baja' && !window.confirm(`¿Dar de baja ${code.codigo}? No se puede volver a activar ni usar otra vez.`)) event.preventDefault();
                }}
              >
                {label}
              </button>
            </Form>
          ))}
        </div>
      )}
      <div className="ws-context__group">
        <h3>Historial</h3>
        {history === null ? (
          <p className="ws-alert" role="alert">No pudimos cargar el historial.</p>
        ) : (
          <ul className="ws-batches">
            {history.map((h) => (
              <li key={`${h.cuando}-${h.que}`}>
                <span>
                  {h.que}
                  <small>
                    {formatDateTime(h.cuando)}
                    {h.quien ? ` · ${h.quien}` : ''}
                  </small>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

function CodesTable({ rows, selectedId, hrefOf }: Readonly<{ rows: CodeRow[]; selectedId?: string; hrefOf: (id: string) => string }>) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th scope="col">Código</th>
            <th scope="col">Creador</th>
            <th scope="col">Estado</th>
            <th scope="col" className="is-num">Ventas</th>
            <th scope="col" className="is-num">Monto neto</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const state = codeState(c.estado);
            return (
              <tr key={c.id} className={c.id === selectedId ? 'is-selected' : undefined}>
                <td className="ws-table__strong">
                  <Link className="ws-link" to={hrefOf(c.id)} aria-label={`Ver el código ${c.codigo}`} preventScrollReset>{c.codigo}</Link>
                </td>
                <td>{aliasText(c.alias)}</td>
                <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                <td className="is-num">{c.ventas}</td>
                <td className="is-num">{formatMoney(c.montoNeto)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SalesTable({ rows }: Readonly<{ rows: SaleRow[] }>) {
  return (
    <div className="ws-table-wrap">
      <table className="ws-table ws-table--list">
        <thead>
          <tr>
            <th scope="col">Venta</th>
            <th scope="col">Fecha</th>
            <th scope="col">Código</th>
            <th scope="col">Estado</th>
            <th scope="col" className="is-num">Monto neto</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((v) => {
            const state = recordState(v.estado);
            return (
              <tr key={v.id}>
                <td>
                  <Link className="ws-link" to={`/panel/ventas/${v.ventaId}`}>{v.numero ? `N.º ${v.numero}` : 'Ver venta'}</Link>
                </td>
                <td>{formatDateTime(v.fecha)}</td>
                <td>{v.codigo}</td>
                <td><StatusPill tone={state.tone}>{state.label}</StatusPill></td>
                <td className="is-num ws-table__strong">{formatMoney(v.montoNeto)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type PageData = ReturnType<typeof useLoaderData<typeof loader>>;
type HrefWith = (changes: Record<string, string | null>) => string;

const VIEWS = [
  ['codigos', 'Códigos'],
  ['ventas', 'Ventas atribuidas'],
] as const;
const STATE_OPTIONS = [{ value: '', label: 'Todos los estados' }, ...Object.entries(CODE_STATES).map(([value, { label }]) => ({ value, label }))];

/** The period, kept apart from the filters because the cards follow it too. */
function PeriodPicker({ periodo, vista }: Readonly<Pick<PageData, 'periodo' | 'vista'>>) {
  const submit = useSubmit();
  return (
    <Form method="get" className="ws-filters">
      {vista === 'ventas' && <input type="hidden" name="vista" value="ventas" />}
      <label className="ws-filters__select">
        <CalendarDays size={18} aria-hidden="true" />
        <select name="periodo" key={periodo} defaultValue={periodo === 'custom' ? '' : periodo} aria-label="Período" onChange={(event) => void submit(event.currentTarget.form, { replace: true })}>
          {periodo === 'custom' && <option value="">Fechas elegidas</option>}
          {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </label>
    </Form>
  );
}

function CodesList({ d, href }: Readonly<{ d: PageData; href: HrefWith }>) {
  if (!d.summary) return <p className="ws-alert" role="alert">No pudimos cargar los códigos. Puede que tu rol no tenga acceso.</p>;
  if (d.summary.codigos.length === 0) {
    return (
      <div className="ws-empty">
        <TicketPercent size={28} aria-hidden="true" />
        <p><b>Todavía no tenés creadores.</b> Proponé un código a un creador para medir qué te vende.</p>
      </div>
    );
  }
  return (
    <>
      <FilterBar
        search={{ placeholder: 'Buscar por @alias o código', value: d.q }}
        keep={{ periodo: d.periodo }}
        selects={[{ name: 'estado', label: 'Estado', icon: ListFilter, value: d.estado, options: STATE_OPTIONS }]}
      />
      {d.codes.total === 0 ? (
        <p className="ws-empty">No hay códigos con esos filtros.</p>
      ) : (
        <CodesTable rows={d.codes.rows} selectedId={d.selected?.id} hrefOf={(id) => href({ c: id })} />
      )}
      <Pagination page={d.codes} noun={d.codes.total === 1 ? 'código' : 'códigos'} />
    </>
  );
}

function SalesList({ d }: Readonly<{ d: PageData }>) {
  if (d.salesFailed) return <p className="ws-alert" role="alert">No pudimos cargar las ventas atribuidas. Probá de nuevo.</p>;
  return (
    <>
      <FilterBar search={{ placeholder: 'Buscar por código', value: d.q }} keep={{ vista: 'ventas', periodo: d.periodo }} selects={[]} />
      {d.sales.total === 0 ? <p className="ws-empty">No hay ventas con código en este período.</p> : <SalesTable rows={d.sales.rows} />}
      <Pagination page={d.sales} noun={d.sales.total === 1 ? 'venta' : 'ventas'} />
    </>
  );
}

/** What goes beside the list: the form for a new code, the chosen one, or nothing. */
function asideOf(d: PageData, busy: boolean, closeTo: string) {
  const common = { slug: d.slug, site: d.site, busy, closeTo };
  if (d.proposing !== null) return <NewCode key={d.proposing} alias={d.proposing} {...common} />;
  return d.selected && <CodeDetail code={d.selected} alert={d.alerts.find((a) => a.id === d.selected?.id)} history={d.history} {...common} />;
}

export default function AttributionPage() {
  const d = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const [params] = useSearchParams();
  const href: HrefWith = (changes) => {
    const next = new URLSearchParams(params);
    for (const name of ['propuesto', 'nuevo']) next.delete(name);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) next.delete(name);
      else next.set(name, value);
    }
    const query = next.toString();
    return query ? `/panel/atribucion?${query}` : '/panel/atribucion';
  };
  const s = d.summary;
  const aside = asideOf(d, busy, href({ c: null }));
  const proposed = d.justProposed && !result ? d.selected : null;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Red"
        title="Atribución"
        lead="Mirá qué te vende cada creador con su código o su link."
        selectors={<PeriodPicker periodo={d.periodo} vista={d.vista} />}
        action={<Link className="ws-button ws-button--primary ws-button--auto" to={href({ vista: null, c: null, nuevo: '' })}>Nuevo código</Link>}
      />
      {s && (
        <KpiCards
          label="Resumen de atribución"
          items={[
            { icon: Receipt, tone: 'blue', value: s.ventas, label: 'Ventas atribuidas' },
            { icon: Wallet, tone: 'green', value: formatMoney(s.montoNeto), label: 'Monto neto', note: '(sin envíos ni devoluciones)' },
            { icon: Sparkles, tone: 'orange', value: s.creadoresActivos, label: 'Creadores activos' },
            { icon: Percent, tone: 'neutral', value: `${s.porcentajeConCodigo.toLocaleString('es-AR')}%`, label: 'De tus ventas, con código' },
          ]}
        />
      )}

      <CodeAlerts alerts={d.alerts.filter((a) => a.id !== d.selected?.id)} />

      <div aria-live="polite">
        {proposed && <ResultNote ok message={`Código propuesto a ${aliasText(proposed.alias)}, espera que lo acepte.`} />}
        {result && <ResultNote ok={result.ok} message={result.message} />}
      </div>

      <nav className="ws-inline-form" aria-label="Qué mostrar">
        {VIEWS.map(([value, label]) => (
          <Link
            key={value}
            className={`ws-chip ${d.vista === value ? 'ws-chip--secondary' : 'ws-chip--muted'}`}
            to={href({ vista: value === 'ventas' ? value : null, pagina: null, q: null, estado: null, c: null })}
            aria-current={d.vista === value ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      <div className={aside ? 'ws-workspace' : undefined}>
        <section className="ws-card ws-card--table" aria-label={d.vista === 'ventas' ? 'Ventas atribuidas' : 'Códigos de creadores'} aria-busy={busy}>
          {d.vista === 'ventas' ? <SalesList d={d} /> : <CodesList d={d} href={href} />}
        </section>
        {aside}
      </div>
    </div>
  );
}
