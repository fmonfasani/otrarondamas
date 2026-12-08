import { platformRequest } from '~/services/platform.server';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import {
  TRANSICION_CAMPOS,
  cicloEstadoOf,
  type DevCiclo,
  type DevPrograma,
  type DevTransicion,
  type TransicionSnapshot,
} from '~/utils/desarrollo';

type TransicionView = { transicion: DevTransicion | null; vivo: TransicionSnapshot | null };
type Comparacion = Array<{ id: string; numero: number; nombre: string; estado: string; dias: number; proyectos: number; proyectosFinalizados: number; ticketsResueltos: number; decisionesTomadas: number; releasesPublicadas: number }>;

export const meta: MetaFunction = () => [{ title: 'Evolución · Gestión de Desarrollo · Wapsell' }];

/** The UI only offers these moves; the API decides (and refuses a second active cycle). */
const NEXT: Record<string, string[]> = {
  PROPUESTO: ['PLANIFICADO'],
  PLANIFICADO: ['ACTIVO', 'PROPUESTO'],
  ACTIVO: ['EN_TRANSICION'],
  EN_TRANSICION: ['CERRADO', 'ACTIVO'],
  CERRADO: ['ARCHIVADO'],
  ARCHIVADO: [],
};

/** GESTION-DESARROLLO-SPEC v0.1 §3 — evolution cycles (open and close) and strategic programs. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [ciclos, programas, comparacion] = await Promise.all([
    platformRequest<DevCiclo[]>(token, '/desarrollo/ciclos'),
    platformRequest<DevPrograma[]>(token, '/desarrollo/programas'),
    platformRequest<Comparacion>(token, '/desarrollo/comparacion-ciclos'),
  ]);
  // Corte 6: the transition of the cycles that are closing or closed.
  const conTransicion = ciclos.filter((c) => c.estado === 'EN_TRANSICION' || c.estado === 'CERRADO');
  const transiciones = Object.fromEntries(
    await Promise.all(
      conTransicion.map(async (c) => [c.id, await platformRequest<TransicionView>(token, `/desarrollo/ciclos/${c.id}/transicion`)] as const),
    ),
  );
  return data({ ciclos, programas, comparacion, transiciones });
}

const day = (value: string) => (value ? `${value}T12:00:00-03:00` : '');

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const send = (path: string, method: string, body: object) =>
    apiRequest(token, `/platform-admin/desarrollo${path}`, { method, body: JSON.stringify(body) });
  const ok = (message: string) => data({ intent, ok: true, message });
  try {
    switch (intent) {
      case 'cycle-create':
        await send('/ciclos', 'POST', {
          nombre: text('nombre'),
          diagnostico: text('diagnostico') || undefined,
          objetivos: text('objetivos') || undefined,
          alcance: text('alcance') || undefined,
          responsable: text('responsable') || undefined,
          inicio: day(text('inicio')) || undefined,
          cierrePrevisto: day(text('cierrePrevisto')) || undefined,
        });
        return ok('Ciclo creado.');
      case 'cycle-edit':
        await send(`/ciclos/${encodeURIComponent(text('id'))}`, 'PATCH', {
          objetivos: text('objetivos'),
          cierrePrevisto: day(text('cierrePrevisto')),
          resultados: text('resultados'),
          evaluacion: text('evaluacion'),
        });
        return ok('Ciclo guardado.');
      case 'cycle-move':
        await send(`/ciclos/${encodeURIComponent(text('id'))}/estado`, 'POST', { estado: text('estado') });
        return ok(`Ciclo en «${cicloEstadoOf(text('estado')).label}».`);
      case 'transition':
        await send(`/ciclos/${encodeURIComponent(text('id'))}/transicion`, 'PUT', Object.fromEntries(TRANSICION_CAMPOS.map(([k]) => [k, text(k)])));
        return ok('Transición guardada.');
      case 'next-cycle':
        await send(`/ciclos/${encodeURIComponent(text('id'))}/siguiente`, 'POST', {
          nombre: text('nombre'),
          cierrePrevisto: day(text('cierrePrevisto')) || undefined,
        });
        return ok('Ciclo siguiente abierto: lo encontrás arriba, planificado.');
      case 'program-create':
        await send('/programas', 'POST', {
          codigo: text('codigo').toUpperCase(),
          nombre: text('nombre'),
          descripcion: text('descripcion') || undefined,
          responsable: text('responsable') || undefined,
        });
        return ok('Programa creado.');
      default:
        return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

const dateInput = (value: string | null) => (value ? value.slice(0, 10) : '');

function Notice({ intent }: Readonly<{ intent: string }>) {
  const result = useActionData<typeof action>();
  if (!result || result.intent !== intent) return null;
  return <p role={result.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">{result.message}</p>;
}

function Snapshot({ s, frozen }: Readonly<{ s: TransicionSnapshot; frozen: boolean }>) {
  const list = (items: Array<{ codigo: string; nombre: string }>) => items.map((p) => `${p.codigo} ${p.nombre}`).join(', ') || '—';
  return (
    <dl className="mt-2 grid gap-1 text-xs md:grid-cols-2">
      <dt className="text-[color:var(--text-secondary)]">{frozen ? 'Foto al cerrar' : 'Hoy'}</dt><dd>{s.tomadoAt.slice(0, 10)}</dd>
      <dt className="text-[color:var(--text-secondary)]">Proyectos finalizados</dt><dd>{list(s.proyectosFinalizados)}</dd>
      <dt className="text-[color:var(--text-secondary)]">Continúan al ciclo siguiente</dt><dd>{list(s.proyectosContinuan)}</dd>
      <dt className="text-[color:var(--text-secondary)]">Cancelados</dt><dd>{list(s.proyectosCancelados)}</dd>
      <dt className="text-[color:var(--text-secondary)]">Abiertos en la plataforma</dt>
      <dd>{s.ticketsAbiertos} tickets · {s.riesgosAbiertos} riesgos · {s.deudaAbierta} deudas · {s.decisionesPropuestas} decisiones pendientes</dd>
      <dt className="text-[color:var(--text-secondary)]">Releases publicadas</dt><dd>{s.releasesPublicadas}</dd>
    </dl>
  );
}

/** Corte 6 — the transition of a closing cycle, and the next cycle that starts from it. */
function Transicion({ ciclo, view, busy }: Readonly<{ ciclo: DevCiclo; view: TransicionView; busy: boolean }>) {
  const t = view.transicion;
  const editing = ciclo.estado === 'EN_TRANSICION';
  return (
    <div className="mt-3 rounded-xl bg-[color:var(--background-default)] p-3">
      <p className="text-sm font-semibold">Transición del ciclo</p>
      {editing ? (
        <Form key={t?.id ?? 'new'} method="post" className="mt-2 grid gap-2 md:grid-cols-2">
          <input type="hidden" name="intent" value="transition" />
          <input type="hidden" name="id" value={ciclo.id} />
          {TRANSICION_CAMPOS.map(([k, label, required]) => (
            <label key={k} className="grid gap-1 text-xs">
              {label}{required ? ' (para cerrar)' : ''}
              <textarea name={k} rows={2} maxLength={4000} defaultValue={(t?.[k] as string) ?? ''} className={field} />
            </label>
          ))}
          <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Guardar transición</button></div>
        </Form>
      ) : (
        <dl className="mt-2 grid gap-1 text-xs md:grid-cols-2">
          {TRANSICION_CAMPOS.filter(([k]) => t?.[k]).map(([k, label]) => (
            <div key={k} className="contents"><dt className="text-[color:var(--text-secondary)]">{label}</dt><dd className="whitespace-pre-line">{t?.[k] as string}</dd></div>
          ))}
        </dl>
      )}
      {view.vivo && <Snapshot s={view.vivo} frozen={false} />}
      {t?.snapshot && <Snapshot s={t.snapshot} frozen />}
      {ciclo.estado === 'CERRADO' && t && !t.siguienteCicloId && (
        <Form method="post" className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="intent" value="next-cycle" />
          <input type="hidden" name="id" value={ciclo.id} />
          <label className="grid gap-1 text-xs">Nombre del ciclo siguiente<input name="nombre" required minLength={3} maxLength={120} className={field} /></label>
          <label className="grid gap-1 text-xs">Cierre previsto<input type="date" name="cierrePrevisto" className={field} /></label>
          <button type="submit" disabled={busy} className={primaryButton}>Abrir ciclo siguiente</button>
        </Form>
      )}
      {t?.siguienteCicloId && <p className="mt-2 text-xs text-[color:var(--text-secondary)]">Ya tiene su ciclo siguiente.</p>}
    </div>
  );
}

export default function Evolucion() {
  const { ciclos, programas, comparacion, transiciones } = useLoaderData<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  const activo = ciclos.find((c) => c.estado === 'ACTIVO');

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Evolución: los ciclos se cierran y se renuevan; la evolución sigue">
      <DevNav />
      <p className="text-sm text-[color:var(--text-secondary)]">
        {activo ? <>Ciclo activo: <b>Ciclo {activo.numero} · {activo.nombre}</b>.</> : 'No hay un ciclo activo.'}
      </p>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <Card title="Ciclos de evolución">
          <Notice intent="cycle-move" /><Notice intent="cycle-edit" /><Notice intent="transition" /><Notice intent="next-cycle" />
          <ul className="grid gap-3">
            {ciclos.length === 0 && <li className="text-sm text-[color:var(--text-secondary)]">Todavía no hay ciclos. Creá el primero abajo.</li>}
            {ciclos.map((c) => (
              <li key={c.id} className="rounded-xl border border-[color:var(--border-default)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">Ciclo {c.numero} · {c.nombre}</p>
                  <EstadoPill estado={c.estado} of={cicloEstadoOf} />
                </div>
                <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
                  {c.inicio ? `Inicio ${dateInput(c.inicio)}` : 'Sin inicio'} · {c.cierrePrevisto ? `cierre previsto ${dateInput(c.cierrePrevisto)}` : 'sin cierre previsto'}
                  {c.cierreReal ? ` · cerrado ${dateInput(c.cierreReal)}` : ''} · {(c._count?.DevProyectoCiclo ?? 0) === 1 ? '1 proyecto' : `${c._count?.DevProyectoCiclo ?? 0} proyectos`}
                </p>
                {c.objetivos && <p className="mt-2 whitespace-pre-line text-sm">{c.objetivos}</p>}
                {(NEXT[c.estado] ?? []).length > 0 && (
                  <Form method="post" className="mt-3 flex flex-wrap gap-2">
                    <input type="hidden" name="intent" value="cycle-move" />
                    <input type="hidden" name="id" value={c.id} />
                    {(NEXT[c.estado] ?? []).map((s) => (
                      <button key={s} name="estado" value={s} disabled={busy} className={secondaryButton}>Pasar a «{cicloEstadoOf(s).label}»</button>
                    ))}
                  </Form>
                )}
                {transiciones[c.id] && <Transicion ciclo={c} view={transiciones[c.id]} busy={busy} />}
                {c.estado !== 'ARCHIVADO' && c.estado !== 'CERRADO' && (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm underline">Objetivos, cierre y evaluación</summary>
                    <Form method="post" className="mt-3 grid gap-2">
                      <input type="hidden" name="intent" value="cycle-edit" />
                      <input type="hidden" name="id" value={c.id} />
                      <label className="grid gap-1 text-sm">Objetivos<textarea name="objetivos" rows={3} maxLength={4000} defaultValue={c.objetivos} className={field} /></label>
                      <label className="grid gap-1 text-sm">Cierre previsto<input type="date" name="cierrePrevisto" defaultValue={dateInput(c.cierrePrevisto)} className={field} /></label>
                      <label className="grid gap-1 text-sm">Resultados (para cerrar)<textarea name="resultados" rows={2} maxLength={4000} defaultValue={c.resultados ?? ''} className={field} /></label>
                      <label className="grid gap-1 text-sm">Evaluación final (para cerrar)<textarea name="evaluacion" rows={2} maxLength={4000} defaultValue={c.evaluacion ?? ''} className={field} /></label>
                      <div><button type="submit" disabled={busy} className={primaryButton}>Guardar</button></div>
                    </Form>
                  </details>
                )}
              </li>
            ))}
          </ul>
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold">Nuevo ciclo</summary>
            <Form key={ciclos.length} method="post" className="mt-3 grid gap-2 md:grid-cols-2">
              <input type="hidden" name="intent" value="cycle-create" />
              <label className="grid gap-1 text-sm md:col-span-2">Nombre<input name="nombre" required minLength={3} maxLength={120} className={field} /></label>
              <label className="grid gap-1 text-sm md:col-span-2">Diagnóstico de partida<textarea name="diagnostico" rows={2} maxLength={4000} className={field} /></label>
              <label className="grid gap-1 text-sm md:col-span-2">Objetivos<textarea name="objetivos" rows={2} maxLength={4000} className={field} /></label>
              <label className="grid gap-1 text-sm md:col-span-2">Alcance<textarea name="alcance" rows={2} maxLength={4000} className={field} /></label>
              <label className="grid gap-1 text-sm">Inicio<input type="date" name="inicio" className={field} /></label>
              <label className="grid gap-1 text-sm">Cierre previsto<input type="date" name="cierrePrevisto" className={field} /></label>
              <label className="grid gap-1 text-sm md:col-span-2">Responsable<input name="responsable" maxLength={120} className={field} /></label>
              <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Crear ciclo</button></div>
            </Form>
            <Notice intent="cycle-create" />
          </details>
        </Card>

        <Card title="Programas estratégicos">
          <ul className="grid gap-2 text-sm">
            {programas.length === 0 && <li className="text-[color:var(--text-secondary)]">Todavía no hay programas.</li>}
            {programas.map((p) => (
              <li key={p.id} className="rounded-xl bg-[color:var(--background-default)] p-3">
                <p><b>{p.codigo}</b> · {p.nombre} <span className="text-[color:var(--text-secondary)]">· {p._count?.DevProyecto ?? 0} proyectos · {p.estado}</span></p>
                {p.descripcion && <p className="mt-1 text-[color:var(--text-secondary)]">{p.descripcion}</p>}
              </li>
            ))}
          </ul>
          <Form key={programas.length} method="post" className="mt-4 grid gap-2">
            <input type="hidden" name="intent" value="program-create" />
            <input name="codigo" required pattern="[A-Za-z0-9-]{2,20}" placeholder="Código (ej. PRG-BPMN)" aria-label="Código del programa" className={field} />
            <input name="nombre" required minLength={3} maxLength={120} placeholder="Nombre" aria-label="Nombre del programa" className={field} />
            <textarea name="descripcion" rows={2} maxLength={2000} placeholder="Descripción" aria-label="Descripción del programa" className={field} />
            <input name="responsable" maxLength={120} placeholder="Responsable" aria-label="Responsable del programa" className={field} />
            <div><button type="submit" disabled={busy} className={primaryButton}>Crear programa</button></div>
            <Notice intent="program-create" />
          </Form>
        </Card>
      </div>
      {comparacion.length > 0 && (
        <Card title="Comparación entre ciclos">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="text-xs uppercase tracking-[0.08em] text-[color:var(--text-secondary)]">
                <tr><th className="p-2">Ciclo</th><th className="p-2">Días</th><th className="p-2">Proyectos</th><th className="p-2">Finalizados</th><th className="p-2">Tickets resueltos</th><th className="p-2">Decisiones</th><th className="p-2">Releases</th></tr>
              </thead>
              <tbody>
                {comparacion.map((c) => (
                  <tr key={c.id} className="border-t border-[color:var(--border-default)]">
                    <td className="p-2"><b>Ciclo {c.numero}</b> · {c.nombre} <EstadoPill estado={c.estado} of={cicloEstadoOf} /></td>
                    <td className="p-2">{c.dias}</td>
                    <td className="p-2">{c.proyectos}</td>
                    <td className="p-2">{c.proyectosFinalizados}</td>
                    <td className="p-2">{c.ticketsResueltos}</td>
                    <td className="p-2">{c.decisionesTomadas}</td>
                    <td className="p-2">{c.releasesPublicadas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-[color:var(--text-secondary)]">Cada ciclo se cuenta dentro de sus propias fechas (de su inicio a su cierre, u hoy si sigue abierto).</p>
        </Card>
      )}
    </PlatformShell>
  );
}
