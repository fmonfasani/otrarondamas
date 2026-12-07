import { platformRequest } from '~/services/platform.server';
import {
  data,
  type ActionFunctionArgs,
  type LinksFunction,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import type { CSSProperties } from 'react';
import { AlertTriangle, ShoppingBag, Users, Wallet } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import { KpiCards } from '~/components/panel/PageParts';
import { numberText } from '~/utils/platform';
import panelStyles from '../styles/panel.css?url';
import {
  DESIGN_VIEWS,
  VERSION_STATUS_NAMES,
  changesFromForm,
  currentValue,
  editableName,
  formatCheck,
  groupTokens,
  isPaintable,
  parseDesignView,
  pickerHex,
  previewStyle,
  type DesignRegistry,
  type DesignToken,
  type DesignPreset,
  type DesignVersion,
} from '~/utils/design-system';

export const meta: MetaFunction = () => [{ title: 'Diseño · Plataforma · Wapsell' }];

/** The gallery shows the real panel components, so it needs the panel stylesheet. */
export const links: LinksFunction = () => [{ rel: 'stylesheet', href: panelStyles }];

/**
 * DSM-WAPSELL-001 — Design System Manager: the registry, a single draft with its contrast
 * report, a side-by-side preview, publishing (with a recent phone code, D-19) and restoring.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const view = parseDesignView(params.get('vista'));
  const [registry, versions] = await Promise.all([
    platformRequest<DesignRegistry>(token, '/design-system/registry'),
    platformRequest<DesignVersion[]>(token, '/design-system/versions'),
  ]);
  return data({ registry, versions, view, query: params.get('q') ?? '' });
}

type ActionResult = { ok?: string; error?: string; needCode?: boolean };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const codigo = String(form.get('codigo') ?? '').trim() || undefined;
  const send = (path: string, method: string, body?: unknown) =>
    apiRequest(token, `/platform-admin/design-system${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  try {
    if (intent === 'save') {
      const registry = await platformRequest<DesignRegistry>(token, '/design-system/registry');
      const changes = changesFromForm(form, registry.tokens);
      const note = String(form.get('note') ?? '');
      if (Object.keys(changes).length === 0 && note === (registry.draft?.note ?? ''))
        return data<ActionResult>({ error: 'No cambiaste ningún valor.' });
      await send('/draft', 'PUT', { changes, note });
      return data<ActionResult>({ ok: 'Borrador guardado.' });
    }
    if (intent === 'reset') {
      const cssVar = String(form.get('token') ?? '');
      const value = String(form.get('value') ?? '');
      await send('/draft', 'PUT', { changes: { [cssVar]: value } });
      return data<ActionResult>({ ok: `${cssVar} volvió al valor publicado.` });
    }
    if (intent === 'discard') {
      await send('/draft', 'DELETE');
      return data<ActionResult>({ ok: 'Borrador descartado.' });
    }
    if (intent === 'publish') {
      await send('/draft/publish', 'POST', { codigo });
      return data<ActionResult>({ ok: 'Publicado. Los paneles lo toman en la próxima página que abran.' });
    }
    if (intent === 'load') {
      const preset = String(form.get('preset') ?? '');
      const number = Number(form.get('number'));
      await send('/draft/load', 'POST', preset ? { preset } : { version: number });
      return data<ActionResult>({
        ok: 'Cargado en el borrador. Miralo en «Ver cómo queda» y publicalo cuando te guste.',
      });
    }
    if (intent === 'restore') {
      const number = Number(form.get('number'));
      await send(`/versions/${number}/restore`, 'POST', { codigo });
      return data<ActionResult>({ ok: `Se restauró la versión ${number} como una versión nueva.` });
    }
    return data<ActionResult>({ error: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) {
      return data<ActionResult>(
        {
          error: error.message,
          needCode: error.status === 403 && (intent === 'publish' || intent === 'restore'),
        },
        { status: error.status >= 500 ? 502 : 200 },
      );
    }
    throw error;
  }
}

const plural = (n: number, one: string, many: string) => `${numberText(n)} ${n === 1 ? one : many}`;

const dateText = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
    : '—';

export default function PlatformDesign() {
  const { registry, versions, view, query } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const editable = registry.tokens.filter((t) => t.editable === true).length;
  const restricted = registry.tokens.filter((t) => t.editable === 'restricted').length;
  return (
    <PlatformShell
      title="Diseño"
      subtitle="Los colores, tamaños y tipografías de Wapsell en un solo lugar. Los cambios se preparan en un borrador y se publican con tu código."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Valores registrados" value={numberText(registry.tokens.length)} />
        <MetricCard
          label="Versión publicada"
          value={registry.published ? `N° ${registry.published.number}` : '—'}
          detail={registry.published ? `Desde ${dateText(registry.published.publishedAt)}` : 'Sin versión publicada'}
        />
        <MetricCard
          label="Borrador"
          value={registry.draft ? plural(registry.draft.changed.length, 'cambio', 'cambios') : 'Ninguno'}
          detail={
            registry.draft
              ? registry.draft.failed.length
                ? `${plural(registry.draft.failed.length, 'control', 'controles')} sin cumplir`
                : 'Cumple todos los controles'
              : `${numberText(editable + restricted)} valores se pueden editar`
          }
        />
      </div>

      {result?.ok && (
        <p role="status" className="rounded-xl border border-[color:var(--status-success-fg)] bg-[color:var(--status-success-bg)] px-4 py-3 text-sm text-[color:var(--status-success-strong)]">
          {result.ok}
        </p>
      )}
      {result?.error && (
        <p role="alert" className="rounded-xl border border-[color:var(--action-primary)] bg-[color:var(--status-danger-bg)] px-4 py-3 text-sm text-[color:var(--action-primary-strong)]">
          {result.error}
        </p>
      )}

      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Secciones de diseño">
        {DESIGN_VIEWS.map(([value, name]) => (
          <Link
            key={value}
            to={`?vista=${value}`}
            aria-current={value === view ? 'page' : undefined}
            className={`rounded-full border px-4 py-2 ${
              value === view
                ? 'border-[color:var(--text-primary)] bg-[color:var(--text-primary)] text-[color:var(--background-default)]'
                : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'
            }`}
          >
            {name}
            {value === 'editar' && registry.draft ? ` (${registry.draft.changed.length})` : ''}
          </Link>
        ))}
      </nav>

      {view === 'tokens' && <TokensView registry={registry} query={query} />}
      {view === 'editar' && <DraftView registry={registry} query={query} needCode={!!result?.needCode} />}
      {view === 'componentes' && <ComponentsView registry={registry} />}
      {view === 'historial' && <HistoryView versions={versions} presets={registry.presets ?? []} hasDraft={!!registry.draft} needCode={!!result?.needCode} />}
    </PlatformShell>
  );
}

function Swatch({ t, value }: { t: DesignToken; value?: string }) {
  return isPaintable(t) ? (
    <span
      aria-hidden="true"
      className="block h-7 w-7 shrink-0 rounded-lg border border-[color:var(--border-default)]"
      style={value ? ({ [t.cssVar]: value, background: `var(${t.cssVar})` } as CSSProperties) : { background: `var(${t.cssVar})` }}
    />
  ) : (
    <span className="w-7 shrink-0 text-xs text-[color:var(--text-secondary)]">{t.type === 'dimension' ? 'px' : 'Aa'}</span>
  );
}

function SearchBox({ view, query }: { view: string; query: string }) {
  return (
    <Form method="get" className="flex flex-wrap gap-2" role="search">
      <input type="hidden" name="vista" value={view} />
      <label className="sr-only" htmlFor="dsm-q">Buscar un valor</label>
      <input
        id="dsm-q"
        name="q"
        defaultValue={query}
        placeholder="Buscar por nombre o valor (ej. action, #d97757)"
        className="min-w-0 flex-1 rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-4 py-2 text-sm"
      />
      <button className="rounded-xl border border-[color:var(--text-primary)] bg-[color:var(--text-primary)] px-4 py-2 text-sm text-[color:var(--background-default)]">Buscar</button>
    </Form>
  );
}

function TokensView({ registry, query }: { registry: DesignRegistry; query: string }) {
  const groups = groupTokens(registry.tokens, query);
  return (
    <>
      <SearchBox view="tokens" query={query} />
      {groups.length === 0 ? (
        <p className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-6 py-10 text-center text-sm text-[color:var(--text-secondary)]">
          Ningún valor coincide con «{query}».
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.family} className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm">
            <h2 className="mb-3 font-semibold text-[color:var(--text-primary)]">
              {g.name} <span className="text-sm font-normal text-[color:var(--text-secondary)]">({g.items.length})</span>
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-[color:var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Muestra</th>
                    <th className="py-2 pr-3 font-medium">Nombre</th>
                    <th className="py-2 pr-3 font-medium">Valor publicado</th>
                    <th className="py-2 pr-3 font-medium">Edición</th>
                  </tr>
                </thead>
                <tbody>
                  {g.items.map((t) => (
                    <tr key={t.cssVar} className="border-t border-[color:var(--border-default)]">
                      <td className="py-2 pr-3"><Swatch t={t} value={t.published ?? undefined} /></td>
                      <td className="py-2 pr-3 font-mono text-xs text-[color:var(--text-primary)]">{t.cssVar}</td>
                      <td className="py-2 pr-3 font-mono text-xs text-[color:var(--text-secondary)]">
                        {t.published ?? t.baseline}
                        {t.published !== null && t.published !== t.baseline && (
                          <span className="ml-2 rounded-full bg-[color:var(--status-warning-bg)] px-2 py-0.5 text-[color:var(--text-primary)]">distinto del código</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-[color:var(--text-secondary)]">
                        {editableName(t.editable)}
                        {t.impact === 'critical' && (
                          <span className="ml-2 rounded-full bg-[color:var(--status-danger-bg)] px-2 py-0.5 text-[color:var(--action-primary-strong)]">crítico</span>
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

function CodeField({ id }: { id: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-[color:var(--text-secondary)]" htmlFor={id}>
      Código de tu app de autenticación
      <input
        id={id}
        name="codigo"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        className="w-40 rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 font-mono text-base tracking-widest"
      />
    </label>
  );
}

function DraftView({ registry, query, needCode }: Readonly<{ registry: DesignRegistry; query: string; needCode: boolean }>) {
  const busy = useNavigation().state !== 'idle';
  const draft = registry.draft;
  const failedTokens = new Set(draft?.failed.flatMap((c) => c.tokens) ?? []);
  const groups = groupTokens(
    registry.tokens.filter((t) => t.editable !== false),
    query,
  );
  return (
    <>
      <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm" aria-labelledby="dsm-draft">
        <h2 id="dsm-draft" className="font-semibold text-[color:var(--text-primary)]">
          {draft ? `Borrador (versión ${draft.number})` : 'Todavía no hay borrador'}
        </h2>
        <p className="mt-1 text-sm text-[color:var(--text-secondary)]">
          {draft
            ? `${plural(draft.changed.length, 'valor distinto', 'valores distintos')} de la versión publicada. Nadie lo ve hasta que lo publiques.`
            : 'Cambiá uno o más valores abajo y guardá: se crea un borrador que nadie ve hasta que lo publiques.'}
        </p>
        {draft && draft.failed.length > 0 && (
          <div role="alert" className="mt-4 rounded-xl border border-[color:var(--action-primary)] bg-[color:var(--status-danger-bg)] p-4 text-sm text-[color:var(--action-primary-strong)]">
            <p className="font-semibold">No se puede publicar: estos controles no se cumplen</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {draft.failed.map((c) => (
                <li key={c.id}>
                  {c.label} — {formatCheck(c)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {draft && draft.failed.length === 0 && draft.changed.length > 0 && (
          <p className="mt-4 rounded-xl border border-[color:var(--status-success-fg)] bg-[color:var(--status-success-bg)] px-4 py-3 text-sm text-[color:var(--status-success-strong)]">
            Cumple los {numberText(draft.checks.length)} controles de contraste y distinción de colores.
          </p>
        )}
        {draft && (
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Form method="post" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="intent" value="publish" />
              {needCode && <CodeField id="dsm-code-publish" />}
              <button
                disabled={busy || !draft.publishable}
                className="rounded-xl border border-[color:var(--text-primary)] bg-[color:var(--text-primary)] px-4 py-2 text-sm text-[color:var(--background-default)] disabled:opacity-40"
              >
                Publicar
              </button>
            </Form>
            <Form method="post">
              <input type="hidden" name="intent" value="discard" />
              <button disabled={busy} className="rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-4 py-2 text-sm text-[color:var(--text-secondary)]">
                Descartar borrador
              </button>
            </Form>
            <Link to="?vista=componentes" className="px-2 py-2 text-sm text-[color:var(--text-secondary)] underline underline-offset-2">
              Ver cómo queda
            </Link>
          </div>
        )}
      </section>

      <SearchBox view="editar" query={query} />

      <Form method="post" className="flex flex-col gap-4">
        <input type="hidden" name="intent" value="save" />
        {groups.map((g) => (
          <fieldset key={g.family} className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm">
            <legend className="px-1 font-semibold text-[color:var(--text-primary)]">{g.name}</legend>
            <ul className="divide-y divide-[color:var(--border-default)]">
              {g.items.map((t) => {
                const value = currentValue(t);
                const hex = pickerHex(value);
                const changed = draft?.changed.includes(t.cssVar);
                return (
                  <li key={t.cssVar} className="flex flex-wrap items-center gap-3 py-2">
                    <Swatch t={t} value={value} />
                    <label htmlFor={`v-${t.cssVar}`} className="min-w-0 flex-1 font-mono text-xs text-[color:var(--text-primary)]">
                      {t.cssVar}
                      {t.impact === 'critical' && <span className="ml-2 font-sans text-[color:var(--action-primary-strong)]">crítico</span>}
                      {failedTokens.has(t.cssVar) && <span className="ml-2 font-sans text-[color:var(--action-primary-strong)]">· no cumple</span>}
                      {changed && <span className="ml-2 font-sans text-[color:var(--text-primary)]">· cambiado (publicado: {t.published})</span>}
                    </label>
                    {hex && t.type === 'color' && (
                      <input
                        type="color"
                        aria-label={`Elegir color para ${t.cssVar}`}
                        defaultValue={hex}
                        className="h-8 w-10 cursor-pointer rounded border border-[color:var(--border-default)] bg-[color:var(--surface-card)]"
                        onChange={(e) => {
                          const text = document.getElementById(`v-${t.cssVar}`) as HTMLInputElement | null;
                          if (text) text.value = e.currentTarget.value;
                        }}
                      />
                    )}
                    <input
                      id={`v-${t.cssVar}`}
                      name={`v:${t.cssVar}`}
                      defaultValue={value}
                      spellCheck={false}
                      maxLength={120}
                      className="w-full rounded-lg border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-1.5 font-mono text-xs sm:w-80"
                    />
                    {changed && t.published && (
                      <button
                        type="submit"
                        form={`reset-${t.cssVar}`}
                        className="text-xs text-[color:var(--text-secondary)] underline underline-offset-2"
                      >
                        Volver al publicado
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        ))}
        <label className="flex flex-col gap-1 text-sm text-[color:var(--text-secondary)]" htmlFor="dsm-note">
          Nota de la versión (opcional)
          <input
            id="dsm-note"
            name="note"
            maxLength={300}
            defaultValue={draft?.note ?? ''}
            className="rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-4 py-2 text-sm"
          />
        </label>
        <div className="sticky bottom-0 flex flex-wrap gap-3 border-t border-[color:var(--border-default)] bg-[color:var(--background-default)] py-3">
          <button disabled={busy} className="rounded-xl border border-[color:var(--text-primary)] bg-[color:var(--text-primary)] px-4 py-2 text-sm text-[color:var(--background-default)] disabled:opacity-40">
            Guardar borrador
          </button>
          <span className="self-center text-xs text-[color:var(--text-secondary)]">
            Se guarda aunque algún control no se cumpla; solo no se puede publicar.
          </span>
        </div>
      </Form>
      {registry.tokens
        .filter((t) => draft?.changed.includes(t.cssVar) && t.published)
        .map((t) => (
          <Form key={t.cssVar} id={`reset-${t.cssVar}`} method="post" hidden>
            <input type="hidden" name="intent" value="reset" />
            <input type="hidden" name="token" value={t.cssVar} />
            <input type="hidden" name="value" value={t.published ?? ''} />
          </Form>
        ))}
    </>
  );
}

/** The real panel components (MetricCard via KpiCards, chips, buttons), with sample data. */
function Gallery() {
  return (
    <>
      <KpiCards
        label="Tarjetas de ejemplo"
        items={[
          { icon: ShoppingBag, tone: 'orange', value: 3, label: 'Pedidos por confirmar', to: '#' },
          { icon: Wallet, tone: 'green', value: '$ 25.000', label: 'Caja', note: 'Abierta desde las 9:00' },
          { icon: AlertTriangle, tone: 'red', value: 2, label: 'Alertas de stock', note: 'Stock bajo y lotes por vencer' },
          { icon: Users, tone: 'blue', value: 48, label: 'Clientes', delta: { text: '+12% vs. mes anterior', trend: 'up' } },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        {(['danger', 'secondary', 'success', 'warning', 'muted'] as const).map((tone) => (
          <span key={tone} className={`ws-chip ws-chip--${tone}`}>{tone}</span>
        ))}
      </div>
      <div className="grid max-w-xl gap-3 sm:grid-cols-2">
        <button type="button" className="ws-button ws-button--primary">Botón principal</button>
        <button type="button" className="ws-button ws-button--secondary">Botón secundario</button>
      </div>
    </>
  );
}

/** §9.4 — the same gallery with the published values and, if any, the draft's: side by side. */
function ComponentsView({ registry }: { registry: DesignRegistry }) {
  const frame = { minHeight: 'auto', borderRadius: 16, padding: 20, gap: 20 };
  const panes: Array<[string, Record<string, string>]> = [
    ['Publicado', previewStyle(registry.tokens, (t) => t.published)],
    ...(registry.draft
      ? ([['Borrador', previewStyle(registry.tokens, (t) => t.draft)]] as Array<[string, Record<string, string>]>)
      : []),
  ];
  return (
    <>
      <p className="text-sm text-[color:var(--text-secondary)]">
        Los componentes del panel de cada negocio, con datos de ejemplo.
        {registry.draft ? ' A la izquierda lo publicado, a la derecha el borrador.' : ' No hay borrador para comparar.'}
      </p>
      <div className={`grid gap-4 ${panes.length > 1 ? 'xl:grid-cols-2' : ''}`}>
        {panes.map(([name, vars]) => (
          <section key={name} aria-label={name} className="flex min-w-0 flex-col gap-2">
            <h2 className="text-sm font-semibold text-[color:var(--text-primary)]">{name}</h2>
            <div data-dsm-preview className="ws-panel" style={{ ...frame, ...vars } as CSSProperties}>
              <Gallery />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function LoadButton({ hasDraft, children }: { hasDraft: boolean; children: string }) {
  const busy = useNavigation().state !== 'idle';
  return (
    <button
      disabled={busy}
      onClick={(event) => {
        if (hasDraft && !window.confirm('Esto reemplaza el borrador abierto. ¿Seguimos?')) event.preventDefault();
      }}
      className="rounded-xl border border-[color:var(--text-primary)] bg-[color:var(--text-primary)] px-4 py-2 text-sm font-medium text-[color:var(--background-default)] disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/**
 * History plus presets (Owner, 2026-12-03): any version or preset loads into the draft with one
 * click, where it is previewed, checked and published with the phone code as usual.
 */
function HistoryView({
  versions,
  presets,
  hasDraft,
  needCode,
}: {
  versions: DesignVersion[];
  presets: DesignPreset[];
  hasDraft: boolean;
  needCode: boolean;
}) {
  const busy = useNavigation().state !== 'idle';
  const card = 'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 shadow-sm';
  return (
    <div className="space-y-8">
      <section aria-labelledby="dsm-presets" className="space-y-3">
        <div>
          <h2 id="dsm-presets" className="text-lg font-semibold text-[color:var(--text-primary)]">
            Preestablecidos
          </h2>
          <p className="text-sm text-[color:var(--text-secondary)]">
            Un clic los carga en el borrador; nada cambia en vivo hasta que publiques.
          </p>
        </div>
        <ul className="grid gap-3 md:grid-cols-3">
          {presets.map((p) => (
            <li key={p.id} className={`${card} flex flex-col gap-3`}>
              <div>
                <p className="font-semibold text-[color:var(--text-primary)]">{p.name}</p>
                <p className="mt-1 text-sm text-[color:var(--text-secondary)]">{p.description}</p>
                <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
                  {p.changedKeys === 0 ? 'Los valores de origen' : plural(p.changedKeys, 'valor distinto', 'valores distintos')}
                </p>
              </div>
              <Form method="post" className="mt-auto">
                <input type="hidden" name="intent" value="load" />
                <input type="hidden" name="preset" value={p.id} />
                <LoadButton hasDraft={hasDraft}>Usar este</LoadButton>
              </Form>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="dsm-versions" className="space-y-3">
        <h2 id="dsm-versions" className="text-lg font-semibold text-[color:var(--text-primary)]">
          Versiones
        </h2>
        <ul className="space-y-3">
          {versions.map((v) => (
            <li key={v.number} className={card}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold text-[color:var(--text-primary)]">
                  Versión {v.number}
                  {v.isBaseline && <span className="ml-2 text-sm font-normal text-[color:var(--text-secondary)]">(punto de partida)</span>}
                </span>
                <span className="rounded-full border border-[color:var(--border-default)] px-3 py-1 text-xs text-[color:var(--text-secondary)]">
                  {VERSION_STATUS_NAMES[v.status]}
                </span>
              </div>
              <p className="mt-1 text-sm text-[color:var(--text-secondary)]">{v.note ?? 'Sin nota'}</p>
              <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
                {v.publishedAt ? `Publicada ${dateText(v.publishedAt)}` : `Creada ${dateText(v.createdAt)}`}
                {!v.isBaseline && ` · ${plural(v.changedKeys, 'valor cambiado', 'valores cambiados')}`}
              </p>
              {v.status !== 'DRAFT' && (
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <Form method="post">
                    <input type="hidden" name="intent" value="load" />
                    <input type="hidden" name="number" value={v.number} />
                    <LoadButton hasDraft={hasDraft}>Cargar en el borrador</LoadButton>
                  </Form>
                  {v.status === 'SUPERSEDED' && (
                    <Form method="post" className="flex flex-wrap items-end gap-3">
                      <input type="hidden" name="intent" value="restore" />
                      <input type="hidden" name="number" value={v.number} />
                      {needCode && <CodeField id={`dsm-code-${v.number}`} />}
                      <button
                        disabled={busy || hasDraft}
                        title={hasDraft ? 'Publicá o descartá el borrador antes de restaurar' : undefined}
                        className="rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-4 py-2 text-sm text-[color:var(--text-primary)] disabled:opacity-40"
                      >
                        Restaurar esta versión
                      </button>
                    </Form>
                  )}
                </div>
              )}
              {v.status === 'DRAFT' && (
                <Link to="?vista=editar" className="mt-3 inline-block text-sm font-medium text-[color:var(--action-primary-strong)] underline">
                  Abrir el borrador
                </Link>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
