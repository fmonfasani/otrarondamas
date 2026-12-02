import { json, type LinksFunction, type LoaderFunctionArgs, type MetaFunction } from '@remix-run/node';
import { Form, Link, useLoaderData } from '@remix-run/react';
import { AlertTriangle, ShoppingBag, Users, Wallet } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import { numberText, platformRequest } from '~/utils/platform';
import panelStyles from '../styles/panel.css?url';
import {
  DESIGN_VIEWS,
  VERSION_STATUS_NAMES,
  editableName,
  groupTokens,
  isPaintable,
  parseDesignView,
  type DesignRegistry,
  type DesignVersion,
} from '~/utils/design-system';

export const meta: MetaFunction = () => [{ title: 'Diseño · Plataforma · Wapsell' }];

/** The gallery shows the real panel components, so it needs the panel stylesheet. */
export const links: LinksFunction = () => [{ rel: 'stylesheet', href: panelStyles }];

/**
 * DSM-WAPSELL-001 Stage 2 — Design System Manager, read-only: the registry with its published
 * values, the components that use them, and the version history. Editing comes in Stage 3.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const view = parseDesignView(params.get('vista'));
  const [registry, versions] = await Promise.all([
    platformRequest<DesignRegistry>(token, '/design-system/registry'),
    platformRequest<DesignVersion[]>(token, '/design-system/versions'),
  ]);
  return json({ registry, versions, view, query: params.get('q') ?? '' });
}

const dateText = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
    : '—';

export default function PlatformDesign() {
  const { registry, versions, view, query } = useLoaderData<typeof loader>();
  const editable = registry.tokens.filter((t) => t.editable === true).length;
  const restricted = registry.tokens.filter((t) => t.editable === 'restricted').length;
  return (
    <PlatformShell
      title="Diseño"
      subtitle="Los colores, tamaños y tipografías de Wapsell en un solo lugar. Por ahora solo para ver: la edición llega en la próxima etapa."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Valores registrados" value={numberText(registry.tokens.length)} />
        <MetricCard
          label="Versión publicada"
          value={registry.published ? `N° ${registry.published.number}` : '—'}
          detail={registry.published ? `Desde ${dateText(registry.published.publishedAt)}` : 'Sin versión publicada'}
        />
        <MetricCard
          label="Se podrán editar"
          value={numberText(editable + restricted)}
          detail={`${numberText(restricted)} con control de contraste obligatorio`}
        />
      </div>

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Secciones de diseño">
        {DESIGN_VIEWS.map(([value, name]) => (
          <Link
            key={value}
            to={`?vista=${value}`}
            aria-current={value === view ? 'page' : undefined}
            className={`rounded-full border px-4 py-2 ${
              value === view
                ? 'border-[#211f1b] bg-[#211f1b] text-white'
                : 'border-[#e2ded6] bg-white text-[#615c55]'
            }`}
          >
            {name}
          </Link>
        ))}
      </nav>

      {view === 'tokens' && <TokensView registry={registry} query={query} />}
      {view === 'componentes' && <ComponentsView />}
      {view === 'historial' && <HistoryView versions={versions} />}
    </PlatformShell>
  );
}

function TokensView({ registry, query }: { registry: DesignRegistry; query: string }) {
  const groups = groupTokens(registry.tokens, query);
  return (
    <>
      <Form method="get" className="flex flex-wrap gap-2" role="search">
        <input type="hidden" name="vista" value="tokens" />
        <label className="sr-only" htmlFor="dsm-q">Buscar un valor</label>
        <input
          id="dsm-q"
          name="q"
          defaultValue={query}
          placeholder="Buscar por nombre o valor (ej. action, #d97757)"
          className="min-w-0 flex-1 rounded-xl border border-[#e2ded6] bg-white px-4 py-2 text-sm"
        />
        <button className="rounded-xl border border-[#211f1b] bg-[#211f1b] px-4 py-2 text-sm text-white">
          Buscar
        </button>
      </Form>
      {groups.length === 0 ? (
        <p className="rounded-2xl border border-[#e8e4dc] bg-white px-6 py-10 text-center text-sm text-[#96918a]">
          Ningún valor coincide con «{query}».
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.family} className="rounded-2xl border border-[#e8e4dc] bg-white p-5 shadow-sm">
            <h2 className="mb-3 font-semibold text-[#34312c]">
              {g.name} <span className="text-sm font-normal text-[#96918a]">({g.items.length})</span>
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-[#96918a]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Muestra</th>
                    <th className="py-2 pr-3 font-medium">Nombre</th>
                    <th className="py-2 pr-3 font-medium">Valor publicado</th>
                    <th className="py-2 pr-3 font-medium">Edición</th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((t) => (
                    <tr key={t.cssVar} className="border-t border-[#f0ece4]">
                      <td className="py-2 pr-3">
                        {isPaintable(t) ? (
                          <span
                            aria-hidden="true"
                            className="block h-7 w-7 rounded-lg border border-[#e2ded6]"
                            style={{ background: `var(${t.cssVar})` }}
                          />
                        ) : (
                          <span className="text-xs text-[#96918a]">{t.type === 'dimension' ? 'px' : 'Aa'}</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs text-[#34312c]">{t.cssVar}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-[#615c55]">
                        {t.published ?? t.baseline}
                        {t.published !== null && t.published !== t.baseline && (
                          <span className="ml-2 rounded-full bg-[#fbf5e4] px-2 py-0.5 text-[#7a5a12]">
                            distinto del código
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-[#615c55]">
                        {editableName(t.editable)}
                        {t.impact === 'critical' && (
                          <span className="ml-2 rounded-full bg-[#fbeee9] px-2 py-0.5 text-[#9c3d27]">crítico</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
    </>
  );
}

/** The real panel components (panel.css), with sample data: what a change would touch. */
function ComponentsView() {
  return (
    <div className="ws-panel" style={{ minHeight: 'auto', borderRadius: 16, padding: 20, gap: 20 }}>
      <p className="text-sm text-[#615c55]">
        Así se ven hoy los componentes del panel de cada negocio, con datos de ejemplo.
      </p>
      <div className="ws-stats">
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--warning"><ShoppingBag size={20} aria-hidden="true" /></span>
          </span>
          <span className="ws-stat__value">3</span>
          <span className="ws-stat__label">Pedidos por confirmar</span>
        </div>
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--success"><Wallet size={20} aria-hidden="true" /></span>
            <span className="ws-chip ws-chip--success">Abierta</span>
          </span>
          <span className="ws-stat__value">$ 25.000</span>
          <span className="ws-stat__label">Caja</span>
        </div>
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--primary"><AlertTriangle size={20} aria-hidden="true" /></span>
          </span>
          <span className="ws-stat__value">2</span>
          <span className="ws-stat__label">Alertas de stock</span>
        </div>
        <div className="ws-stat">
          <span className="ws-stat__top">
            <span className="ws-stat__symbol ws-chip--secondary"><Users size={20} aria-hidden="true" /></span>
          </span>
          <span className="ws-stat__value">48</span>
          <span className="ws-stat__label">Clientes</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {(['primary', 'secondary', 'success', 'warning', 'muted'] as const).map((tone) => (
          <span key={tone} className={`ws-chip ws-chip--${tone}`}>{tone}</span>
        ))}
      </div>
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <button type="button" className="ws-button ws-button--primary">Botón principal</button>
        <button type="button" className="ws-button ws-button--secondary">Botón secundario</button>
      </div>
    </div>
  );
}

function HistoryView({ versions }: { versions: DesignVersion[] }) {
  return (
    <ul className="space-y-3">
      {versions.map((v) => (
        <li key={v.number} className="rounded-2xl border border-[#e8e4dc] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-semibold text-[#34312c]">
              Versión {v.number}
              {v.isBaseline && <span className="ml-2 text-sm font-normal text-[#96918a]">(punto de partida)</span>}
            </span>
            <span className="rounded-full border border-[#e2ded6] px-3 py-1 text-xs text-[#615c55]">
              {VERSION_STATUS_NAMES[v.status]}
            </span>
          </div>
          <p className="mt-1 text-sm text-[#615c55]">{v.note ?? 'Sin nota'}</p>
          <p className="mt-1 text-xs text-[#96918a]">
            {v.publishedAt ? `Publicada ${dateText(v.publishedAt)}` : `Creada ${dateText(v.createdAt)}`}
            {!v.isBaseline && ` · ${numberText(v.changedKeys)} valores cambiados`}
          </p>
        </li>
      ))}
    </ul>
  );
}
