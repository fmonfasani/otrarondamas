import { platformRequest } from '~/services/platform.server';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { MetricCard, PlatformShell } from '~/components/platform/PlatformShell';
import { DevNav, EstadoPill, Tag, control, field, primaryButton } from '~/components/platform/DevParts';
import { formatDateTime } from '~/utils/format';
import {
  ALCANCES,
  ESTADOS,
  KANBAN,
  NATURALEZAS,
  PRIORIDADES,
  SEVERIDADES,
  ticketCode,
  type DevSummary,
  type DevTicket,
} from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Gestión de Desarrollo · Plataforma · Wapsell' }];

const ORIGENES: Array<[string, string]> = [
  ['', 'Todos'],
  ['INTERNO', 'Internos'],
  ['CLIENTE', 'De clientes'],
];

/** GESTION-DESARROLLO-SPEC v0.1, corte 1 — the tickets of Wapsell's evolution, as a table or a board. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const origen = ORIGENES.some(([v]) => v === params.get('origen')) ? (params.get('origen') ?? '') : '';
  const naturaleza = NATURALEZAS.some(([v]) => v === params.get('naturaleza')) ? (params.get('naturaleza') ?? '') : '';
  const estado = ESTADOS.some((e) => e.value === params.get('estado')) ? (params.get('estado') ?? '') : '';
  const q = (params.get('q') ?? '').slice(0, 80);
  const vista = params.get('vista') === 'kanban' ? 'kanban' : 'tabla';
  const query = new URLSearchParams();
  if (origen) query.set('origen', origen);
  if (naturaleza) query.set('naturaleza', naturaleza);
  if (estado) query.set('estado', estado);
  if (q) query.set('q', q);
  const [tickets, resumen] = await Promise.all([
    platformRequest<DevTicket[]>(token, `/desarrollo/tickets${query.size ? `?${query}` : ''}`),
    platformRequest<DevSummary>(token, '/desarrollo/resumen'),
  ]);
  return data({ tickets, resumen, filters: { origen, naturaleza, estado, q, vista } });
}

/** Create an internal ticket, then open its Canvas. */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  try {
    const ticket = await apiRequest<{ id: string }>(token, '/platform-admin/desarrollo/tickets', {
      method: 'POST',
      body: JSON.stringify({
        titulo: text('titulo'),
        descripcion: text('descripcion') || undefined,
        naturaleza: text('naturaleza'),
        alcance: text('alcance'),
        prioridad: text('prioridad') || undefined,
        severidad: text('severidad') || undefined,
        responsable: text('responsable') || undefined,
      }),
    });
    return redirect(`/${params.lang ?? 'es'}/platform-admin/desarrollo/${ticket.id}`);
  } catch (error) {
    if (error instanceof ApiError) return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

const count = (rows: Record<string, number>, keys: string[]) => keys.reduce((n, k) => n + (rows[k] ?? 0), 0);
const OPEN = ['NUEVO', 'PENDIENTE_ANALISIS', 'PRIORIZADO', 'PLANIFICADO', 'EN_PROGRESO', 'BLOQUEADO', 'EN_REVISION', 'EN_PRUEBAS'];

export default function GestionDesarrollo() {
  const { tickets, resumen, filters } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/desarrollo`;
  const withParam = (key: string, value: string) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v && k !== key) next.set(k, String(v));
    if (value) next.set(key, value);
    return next.size ? `?${next}` : '.';
  };
  const pill = (active: boolean) =>
    `rounded-full border px-4 py-2 text-sm ${active ? 'border-[color:var(--action-primary)] bg-[color:var(--status-danger-bg)] font-semibold' : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'}`;

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Tickets de la evolución de Wapsell: internos y de los negocios">
      <DevNav />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Abiertos" value={String(count(resumen.porEstado, OPEN))} detail={`${resumen.porEstado.BLOQUEADO ?? 0} bloqueados`} />
        <MetricCard label="De clientes / internos" value={`${resumen.porOrigen.CLIENTE ?? 0} / ${resumen.porOrigen.INTERNO ?? 0}`} />
        <MetricCard label="Correctivos / evolutivos" value={`${resumen.porNaturaleza.CORRECTIVO ?? 0} / ${resumen.porNaturaleza.EVOLUTIVO ?? 0}`} />
        <MetricCard label="Vencidos" value={String(resumen.vencidos)} detail="Con fecha objetivo pasada" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Origen">
          {ORIGENES.map(([value, label]) => (
            <Link key={value || 'all'} to={withParam('origen', value)} className={pill(filters.origen === value)}>
              {label}
            </Link>
          ))}
        </nav>
        <nav className="flex gap-2" aria-label="Vista">
          <Link to={withParam('vista', '')} className={pill(filters.vista === 'tabla')}>Tabla</Link>
          <Link to={withParam('vista', 'kanban')} className={pill(filters.vista === 'kanban')}>Kanban</Link>
        </nav>
      </div>

      <Form method="get" className="flex flex-wrap gap-2" role="search">
        {filters.origen && <input type="hidden" name="origen" value={filters.origen} />}
        {filters.vista === 'kanban' && <input type="hidden" name="vista" value="kanban" />}
        <input name="q" defaultValue={filters.q} placeholder="Buscar por título o número" aria-label="Buscar" className={`${control} w-full max-w-xs`} />
        <select name="naturaleza" defaultValue={filters.naturaleza} aria-label="Naturaleza" className={control}>
          <option value="">Toda naturaleza</option>
          {NATURALEZAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select name="estado" defaultValue={filters.estado} aria-label="Estado" className={control}>
          <option value="">Todo estado</option>
          {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
        </select>
        <button type="submit" className={primaryButton}>Filtrar</button>
      </Form>

      {filters.vista === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {KANBAN.map((column) => {
            const cards = tickets.filter((t) => column.estados.includes(t.estado));
            return (
              <section key={column.title} className="w-72 shrink-0 rounded-2xl bg-[color:var(--background-subtle)] p-3" aria-label={column.title}>
                <h2 className="px-1 text-sm font-semibold">{column.title} <span className="text-[color:var(--text-secondary)]">· {cards.length}</span></h2>
                <ul className="mt-3 grid gap-3">
                  {cards.map((t) => (
                    <li key={t.id}>
                      <Link to={`${base}/${t.id}`} className="block rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-3 hover:border-[color:var(--action-primary)]">
                        <p className="text-xs text-[color:var(--text-secondary)]">{ticketCode(t.numero)} · {t.prioridad}</p>
                        <p className="mt-1 text-sm font-semibold">{t.titulo}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          <EstadoPill estado={t.estado} />
                          {t.origen === 'CLIENTE' && <Tag>{t.negocio?.nombre ?? 'Cliente'}</Tag>}
                        </div>
                        {t.responsable && <p className="mt-2 text-xs text-[color:var(--text-secondary)]">{t.responsable}</p>}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)]">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-[color:var(--border-default)] text-xs uppercase tracking-[0.08em] text-[color:var(--text-secondary)]">
              <tr>
                <th className="p-3">Ticket</th>
                <th className="p-3">Estado</th>
                <th className="p-3">Origen</th>
                <th className="p-3">Naturaleza</th>
                <th className="p-3">Prioridad</th>
                <th className="p-3">Responsable</th>
                <th className="p-3">Actualizado</th>
              </tr>
            </thead>
            <tbody>
              {tickets.length === 0 && (
                <tr><td colSpan={7} className="p-6 text-center text-[color:var(--text-secondary)]">No hay tickets con estos filtros.</td></tr>
              )}
              {tickets.map((t) => (
                <tr key={t.id} className="border-b border-[color:var(--border-default)] last:border-0">
                  <td className="p-3">
                    <Link to={`${base}/${t.id}`} className="font-semibold hover:underline">{t.titulo}</Link>
                    <p className="text-xs text-[color:var(--text-secondary)]">{ticketCode(t.numero)}</p>
                  </td>
                  <td className="p-3"><EstadoPill estado={t.estado} /></td>
                  <td className="p-3">{t.origen === 'CLIENTE' ? (t.negocio?.nombre ?? 'Cliente') : 'Interno'}</td>
                  <td className="p-3">{t.naturaleza === 'CORRECTIVO' ? 'Correctivo' : 'Evolutivo'}</td>
                  <td className="p-3">{t.prioridad}</td>
                  <td className="p-3">{t.responsable ?? '—'}</td>
                  <td className="p-3 whitespace-nowrap">{formatDateTime(t.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <summary className="cursor-pointer font-semibold">Nuevo ticket interno</summary>
        <p className="mt-2 text-sm text-[color:var(--text-secondary)]">
          Los tickets de clientes nacen de los pedidos que hacen los negocios desde su panel.
        </p>
        <Form method="post" className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm md:col-span-2">Título<input name="titulo" required minLength={5} maxLength={160} className={field} /></label>
          <label className="grid gap-1 text-sm md:col-span-2">Descripción<textarea name="descripcion" rows={3} maxLength={8000} className={field} /></label>
          <label className="grid gap-1 text-sm">Naturaleza
            <select name="naturaleza" required className={field}>{NATURALEZAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Alcance
            <select name="alcance" required className={field}>{ALCANCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Prioridad
            <select name="prioridad" defaultValue="P3-MEDIA" className={field}>{PRIORIDADES.map((p) => <option key={p}>{p}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Severidad
            <select name="severidad" defaultValue="S3-MENOR" className={field}>{SEVERIDADES.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm md:col-span-2">Responsable<input name="responsable" maxLength={120} className={field} /></label>
          {result?.message && <p role="alert" className="text-sm font-medium md:col-span-2">{result.message}</p>}
          <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Crear ticket</button></div>
        </Form>
      </details>
    </PlatformShell>
  );
}
