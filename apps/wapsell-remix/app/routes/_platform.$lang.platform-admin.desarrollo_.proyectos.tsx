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
import { PlatformShell } from '~/components/platform/PlatformShell';
import { DevNav, EstadoPill, Tag, control, field, primaryButton } from '~/components/platform/DevParts';
import {
  ALCANCES,
  PRIORIDADES,
  PROYECTO_ESTADOS,
  PROYECTO_KANBAN,
  proyectoCode,
  proyectoEstadoOf,
  type DevPrograma,
  type DevProyectoRow,
} from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Proyectos · Gestión de Desarrollo · Wapsell' }];

/** GESTION-DESARROLLO-SPEC v0.1, corte 2 — transversal and horizontal projects, as a table or a board. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const tipo = ALCANCES.some(([v]) => v === params.get('tipo')) ? (params.get('tipo') ?? '') : '';
  const estado = PROYECTO_ESTADOS.some((e) => e.value === params.get('estado')) ? (params.get('estado') ?? '') : '';
  const vista = params.get('vista') === 'kanban' ? 'kanban' : 'tabla';
  const query = new URLSearchParams();
  if (tipo) query.set('tipo', tipo);
  if (estado) query.set('estado', estado);
  const [proyectos, programas] = await Promise.all([
    platformRequest<DevProyectoRow[]>(token, `/desarrollo/proyectos${query.size ? `?${query}` : ''}`),
    platformRequest<DevPrograma[]>(token, '/desarrollo/programas'),
  ]);
  return data({ proyectos, programas, filters: { tipo, estado, vista } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  try {
    const proyecto = await apiRequest<{ id: string }>(token, '/platform-admin/desarrollo/proyectos', {
      method: 'POST',
      body: JSON.stringify({
        nombre: text('nombre'),
        tipo: text('tipo'),
        programaId: text('programaId') || undefined,
        objetivo: text('objetivo') || undefined,
        responsable: text('responsable') || undefined,
        prioridad: text('prioridad') || undefined,
      }),
    });
    return redirect(`/${params.lang ?? 'es'}/platform-admin/desarrollo/proyectos/${proyecto.id}`);
  } catch (error) {
    if (error instanceof ApiError) return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

export default function Proyectos() {
  const { proyectos, programas, filters } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/desarrollo/proyectos`;
  const withParam = (key: string, value: string) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v && k !== key && !(k === 'vista' && v === 'tabla')) next.set(k, v);
    if (value) next.set(key, value);
    return next.size ? `?${next}` : '.';
  };
  const pill = (active: boolean) =>
    `rounded-full border px-4 py-2 text-sm ${active ? 'border-[color:var(--action-primary)] bg-[color:var(--status-danger-bg)] font-semibold' : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'}`;

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Proyectos: tienen alcance, comienzo y fin">
      <DevNav />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2" aria-label="Tipo">
          <Link to={withParam('tipo', '')} className={pill(filters.tipo === '')}>Todos</Link>
          <Link to={withParam('tipo', 'TRANSVERSAL')} className={pill(filters.tipo === 'TRANSVERSAL')}>Transversales</Link>
          <Link to={withParam('tipo', 'HORIZONTAL')} className={pill(filters.tipo === 'HORIZONTAL')}>Horizontales</Link>
        </nav>
        <div className="flex flex-wrap items-center gap-2">
          <Form method="get" className="flex gap-2">
            {filters.tipo && <input type="hidden" name="tipo" value={filters.tipo} />}
            {filters.vista === 'kanban' && <input type="hidden" name="vista" value="kanban" />}
            <select name="estado" defaultValue={filters.estado} aria-label="Estado" className={control}>
              <option value="">Todo estado</option>
              {PROYECTO_ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
            </select>
            <button type="submit" className={primaryButton}>Filtrar</button>
          </Form>
          <Link to={withParam('vista', '')} className={pill(filters.vista === 'tabla')}>Tabla</Link>
          <Link to={withParam('vista', 'kanban')} className={pill(filters.vista === 'kanban')}>Kanban</Link>
        </div>
      </div>

      {filters.vista === 'kanban' ? (
        <div className="flex gap-4 overflow-x-auto pb-2">
          {PROYECTO_KANBAN.map((column) => {
            const cards = proyectos.filter((p) => column.estados.includes(p.estado));
            return (
              <section key={column.title} aria-label={column.title} className="w-72 shrink-0 rounded-2xl bg-[color:var(--background-subtle)] p-3">
                <h2 className="px-1 text-sm font-semibold">{column.title} <span className="text-[color:var(--text-secondary)]">· {cards.length}</span></h2>
                <ul className="mt-3 grid gap-3">
                  {cards.map((p) => (
                    <li key={p.id}>
                      <Link to={`${base}/${p.id}`} className="block rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-3 hover:border-[color:var(--action-primary)]">
                        <p className="text-xs text-[color:var(--text-secondary)]">{proyectoCode(p.numero)} · {p.programa?.codigo ?? 'sin programa'}</p>
                        <p className="mt-1 text-sm font-semibold">{p.nombre}</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          <EstadoPill estado={p.estado} of={proyectoEstadoOf} />
                          <Tag>{p.avance}%</Tag>
                        </div>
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
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-[color:var(--border-default)] text-xs uppercase tracking-[0.08em] text-[color:var(--text-secondary)]">
              <tr>
                <th className="p-3">Proyecto</th>
                <th className="p-3">Estado</th>
                <th className="p-3">Tipo</th>
                <th className="p-3">Programa</th>
                <th className="p-3">Ciclos</th>
                <th className="p-3">Avance</th>
                <th className="p-3">Tickets</th>
                <th className="p-3">Responsable</th>
              </tr>
            </thead>
            <tbody>
              {proyectos.length === 0 && (
                <tr><td colSpan={8} className="p-6 text-center text-[color:var(--text-secondary)]">Todavía no hay proyectos con estos filtros.</td></tr>
              )}
              {proyectos.map((p) => (
                <tr key={p.id} className="border-b border-[color:var(--border-default)] last:border-0">
                  <td className="p-3">
                    <Link to={`${base}/${p.id}`} className="font-semibold hover:underline">{p.nombre}</Link>
                    <p className="text-xs text-[color:var(--text-secondary)]">{proyectoCode(p.numero)}</p>
                  </td>
                  <td className="p-3"><EstadoPill estado={p.estado} of={proyectoEstadoOf} /></td>
                  <td className="p-3">{p.tipo === 'TRANSVERSAL' ? 'Transversal' : 'Horizontal'}</td>
                  <td className="p-3">{p.programa?.codigo ?? '—'}</td>
                  <td className="p-3">{p.ciclos.map((c) => `C${c.numero}`).join(', ') || '—'}</td>
                  <td className="p-3">{p.avance}%</td>
                  <td className="p-3">{p.tickets}</td>
                  <td className="p-3">{p.responsable ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <summary className="cursor-pointer font-semibold">Nuevo proyecto</summary>
        <Form method="post" className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="grid gap-1 text-sm md:col-span-2">Nombre<input name="nombre" required minLength={5} maxLength={160} className={field} /></label>
          <label className="grid gap-1 text-sm">Tipo
            <select name="tipo" required className={field}>{ALCANCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Programa
            <select name="programaId" className={field}>
              <option value="">Sin programa</option>
              {programas.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm md:col-span-2">Objetivo<textarea name="objetivo" rows={2} maxLength={4000} className={field} /></label>
          <label className="grid gap-1 text-sm">Responsable<input name="responsable" maxLength={120} className={field} /></label>
          <label className="grid gap-1 text-sm">Prioridad
            <select name="prioridad" defaultValue="P3-MEDIA" className={field}>{PRIORIDADES.map((p) => <option key={p}>{p}</option>)}</select>
          </label>
          {result?.message && <p role="alert" className="text-sm font-medium md:col-span-2">{result.message}</p>}
          <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Crear proyecto</button></div>
        </Form>
      </details>
    </PlatformShell>
  );
}
