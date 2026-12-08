import { platformRequest } from '~/services/platform.server';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useParams } from 'react-router';
import type { ReactNode } from 'react';
import { requireAuth } from '~/services/auth.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, TonePill } from '~/components/platform/DevParts';
import { formatDateTime } from '~/utils/format';
import {
  CALENDARIO_TIPOS,
  cicloEstadoOf,
  describeAnyEvent,
  ganttBar,
  ganttRange,
  monthGrid,
  proyectoEstadoOf,
  shiftMonth,
  type DevEvento,
} from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Planificación · Gestión de Desarrollo · Wapsell' }];

type Vista = 'gantt' | 'calendario' | 'timeline' | 'carga';
const VISTAS: Array<[Vista, string]> = [
  ['gantt', 'Gantt'],
  ['calendario', 'Calendario'],
  ['timeline', 'Timeline'],
  ['carga', 'Carga de trabajo'],
];
const ENTIDADES = ['Ticket', 'Proyecto', 'Ciclo', 'Programa', 'Decision', 'Riesgo', 'Dependencia', 'Proceso', 'Componente'];

interface Gantt {
  ciclos: Array<{ id: string; numero: number; nombre: string; estado: string; inicio: string | null; cierrePrevisto: string | null; cierreReal: string | null }>;
  proyectos: Array<{
    id: string;
    codigo: string;
    nombre: string;
    estado: string;
    avance: number;
    programa: string | null;
    inicio: string | null;
    fin: string | null;
    hitos: Array<{ id: string; nombre: string; fechaPrevista: string | null; fechaReal: string | null }>;
  }>;
}
interface Calendario {
  mes: string;
  items: Array<{ fecha: string; tipo: string; titulo: string; ref: { tipo: 'PROYECTO' | 'TICKET' | 'CICLO'; id: string }; cumplido: boolean }>;
}
type Timeline = Array<DevEvento & { entidad: string; entidadId: string }>;
type Carga = Array<{ responsable: string; tickets: number; vencidos: number; proyectos: number; actividades: number }>;

const thisMonth = () => new Date().toISOString().slice(0, 7);

/**
 * GESTION-DESARROLLO-SPEC v0.1 §6-§9, corte 5 — Gantt, calendar, timeline and workload over the same
 * stored data. The URL keeps the view and its filters, so a link is a saved view.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const params = new URL(request.url).searchParams;
  const vista = (VISTAS.find(([v]) => v === params.get('vista'))?.[0] ?? 'gantt') as Vista;
  if (vista === 'calendario') {
    const mes = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('mes') ?? '') ? (params.get('mes') as string) : thisMonth();
    return data({ vista, mes, calendario: await platformRequest<Calendario>(token, `/desarrollo/planificacion/calendario?mes=${mes}`) });
  }
  if (vista === 'timeline') {
    const entidad = ENTIDADES.includes(params.get('entidad') ?? '') ? (params.get('entidad') as string) : '';
    const timeline = await platformRequest<Timeline>(token, `/desarrollo/planificacion/timeline${entidad ? `?entidad=${entidad}` : ''}`);
    return data({ vista, entidad, timeline });
  }
  if (vista === 'carga') {
    return data({ vista, carga: await platformRequest<Carga>(token, '/desarrollo/planificacion/carga') });
  }
  const cerrados = params.get('cerrados') === '1';
  return data({ vista, cerrados, gantt: await platformRequest<Gantt>(token, `/desarrollo/planificacion/gantt${cerrados ? '?cerrados=1' : ''}`) });
}

const day = (value: string | null) => (value ? value.slice(0, 10) : '—');

type Bar = ReturnType<typeof ganttBar>;

function GanttRow({
  label,
  sub,
  bar,
  tone,
  today,
  children,
}: Readonly<{ label: ReactNode; sub?: string; bar: Bar; tone: string; today: Bar; children?: ReactNode }>) {
  return (
    <div className="grid grid-cols-[16rem_1fr] items-center gap-3 border-b border-[color:var(--border-default)] py-2 last:border-0">
      <div className="min-w-0 text-sm">
        <div className="truncate">{label}</div>
        {sub && <div className="truncate text-xs text-[color:var(--text-secondary)]">{sub}</div>}
      </div>
      <div className="relative h-6 rounded bg-[color:var(--background-subtle)]">
        {today && <span className="absolute inset-y-0 w-px bg-[color:var(--action-primary-strong)]" style={{ left: `${today.left}%` }} aria-hidden="true" />}
        {bar ? (
          <span className={`absolute inset-y-1 rounded ${tone}`} style={{ left: `${bar.left}%`, width: `${bar.width}%` }} />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-xs text-[color:var(--text-secondary)]">sin fechas</span>
        )}
        {children}
      </div>
    </div>
  );
}

function GanttView({ gantt, cerrados }: Readonly<{ gantt: Gantt; cerrados: boolean }>) {
  const { lang = 'es' } = useParams();
  const range = ganttRange([
    ...gantt.proyectos.flatMap((p) => [p.inicio, p.fin, ...p.hitos.map((h) => h.fechaReal ?? h.fechaPrevista)]),
    ...gantt.ciclos.flatMap((c) => [c.inicio, c.cierreReal ?? c.cierrePrevisto]),
  ]);
  const toggle = cerrados ? '?vista=gantt' : '?vista=gantt&cerrados=1';
  if (!range) {
    return <p className="text-sm text-[color:var(--text-secondary)]">Todavía no hay fechas cargadas. Poné inicio y fecha objetivo en los proyectos para verlos acá.</p>;
  }
  const todayBar = ganttBar(range, new Date().toISOString(), null);
  return (
    <>
      <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-[color:var(--text-secondary)]">
        <span>{new Date(range.from).toISOString().slice(0, 10)} → {new Date(range.to).toISOString().slice(0, 10)} · la línea vertical marca hoy · ◆ hito</span>
        <Link to={toggle} className="underline">{cerrados ? 'Ocultar finalizados y cancelados' : 'Incluir finalizados y cancelados'}</Link>
      </p>
      <div className="overflow-x-auto">
        <div className="min-w-[760px]">
          {gantt.ciclos.map((c) => (
            <GanttRow key={c.id} today={todayBar} label={<b>Ciclo {c.numero} · {c.nombre}</b>} sub={cicloEstadoOf(c.estado).label} tone="bg-[color:var(--status-info-bg)] border border-[color:var(--status-info-fg)]" bar={ganttBar(range, c.inicio, c.cierreReal ?? c.cierrePrevisto)} />
          ))}
          {gantt.proyectos.map((p) => (
            <GanttRow
              key={p.id}
              today={todayBar}
              label={<Link className="hover:underline" to={`/${lang}/platform-admin/desarrollo/proyectos/${p.id}`}>{p.codigo} · {p.nombre}</Link>}
              sub={[proyectoEstadoOf(p.estado).label, `${p.avance}%`, p.programa].filter(Boolean).join(' · ')}
              tone="bg-[color:var(--action-primary)]"
              bar={ganttBar(range, p.inicio, p.fin)}
            >
              {p.hitos.map((h) => {
                const at = ganttBar(range, h.fechaReal ?? h.fechaPrevista, null);
                return at ? (
                  <span key={h.id} title={[h.nombre, day(h.fechaReal ?? h.fechaPrevista), h.fechaReal ? '(cumplido)' : ''].filter(Boolean).join(' · ')} className={`absolute top-0 -translate-x-1/2 text-sm ${h.fechaReal ? 'text-[color:var(--status-success-strong)]' : ''}`} style={{ left: `${at.left}%` }}>◆</span>
                ) : null;
              })}
            </GanttRow>
          ))}
        </div>
      </div>
    </>
  );
}

function CalendarView({ calendario }: Readonly<{ calendario: Calendario }>) {
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/desarrollo`;
  const href = (ref: Calendario['items'][number]['ref']) => {
    if (ref.tipo === 'PROYECTO') return `${base}/proyectos/${ref.id}`;
    if (ref.tipo === 'TICKET') return `${base}/${ref.id}`;
    return `${base}/evolucion`;
  };
  const byDay = new Map<number, Calendario['items']>();
  for (const item of calendario.items) {
    const d = Number(item.fecha.slice(8, 10));
    byDay.set(d, [...(byDay.get(d) ?? []), item]);
  }
  const raw = new Date(`${calendario.mes}-15T12:00:00Z`).toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const label = raw.charAt(0).toUpperCase() + raw.slice(1);
  return (
    <>
      <div className="flex items-center justify-between">
        <Link to={`?vista=calendario&mes=${shiftMonth(calendario.mes, -1)}`} className="underline">← Mes anterior</Link>
        <h2 className="text-lg font-semibold">{label}</h2>
        <Link to={`?vista=calendario&mes=${shiftMonth(calendario.mes, 1)}`} className="underline">Mes siguiente →</Link>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed text-xs">
          <thead>
            <tr>{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => <th key={d} className="p-2 text-left text-[color:var(--text-secondary)]">{d}</th>)}</tr>
          </thead>
          <tbody>
            {monthGrid(calendario.mes).map((week) => (
              <tr key={`w${week.find((d) => d !== null)}`}>
                {week.map((d, j) => (
                  <td key={d ?? `blank-${week.find((x) => x !== null)}-${j}`} className="h-24 border border-[color:var(--border-default)] p-1 align-top">
                    {d && <div className="font-semibold">{d}</div>}
                    {d && (byDay.get(d) ?? []).map((item) => (
                      <Link key={`${item.tipo}-${item.ref.id}-${item.titulo}`} to={href(item.ref)} title={`${CALENDARIO_TIPOS[item.tipo] ?? item.tipo}: ${item.titulo}`} className={`mt-1 block truncate rounded px-1 ${item.cumplido ? 'bg-[color:var(--status-success-bg)] line-through' : 'bg-[color:var(--status-warning-bg)]'}`}>
                        {item.tipo === 'HITO' ? '◆ ' : ''}{item.titulo}
                      </Link>
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-[color:var(--text-secondary)]">Hitos, fechas objetivo de proyectos y tickets, vencimientos de actividades y cierres de ciclo. Tachado = cumplido.</p>
    </>
  );
}

function TimelineView({ timeline, entidad }: Readonly<{ timeline: Timeline; entidad: string }>) {
  const days = new Map<string, Timeline>();
  for (const e of timeline) {
    const d = e.createdAt.slice(0, 10);
    days.set(d, [...(days.get(d) ?? []), e]);
  }
  return (
    <>
      <nav className="flex flex-wrap gap-2 text-sm" aria-label="Filtrar por tipo">
        <Link to="?vista=timeline" className={entidad ? 'underline' : 'font-semibold'}>Todo</Link>
        {ENTIDADES.map((e) => <Link key={e} to={`?vista=timeline&entidad=${e}`} className={entidad === e ? 'font-semibold' : 'underline'}>{e}</Link>)}
      </nav>
      {timeline.length === 0 && <p className="text-sm text-[color:var(--text-secondary)]">Sin eventos.</p>}
      {[...days.entries()].map(([d, events]) => (
        <section key={d}>
          <h2 className="mb-2 text-sm font-semibold">{d}</h2>
          <ol className="grid gap-2 border-l-2 border-[color:var(--border-default)] pl-4 text-sm">
            {events.map((e) => (
              <li key={e.id}>
                <span className="mr-2 text-xs text-[color:var(--text-secondary)]">{formatDateTime(e.createdAt).split(',').pop()?.trim()}</span>
                <TonePill tone="info">{e.entidad}</TonePill> {describeAnyEvent(e)}
                {e.motivo && <span className="text-[color:var(--text-secondary)]"> · {e.motivo}</span>}
                <span className="text-xs text-[color:var(--text-secondary)]"> · {e.autorNombre}</span>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}

function CargaView({ carga }: Readonly<{ carga: Carga }>) {
  const max = Math.max(1, ...carga.map((c) => c.tickets + c.proyectos + c.actividades));
  if (carga.length === 0) return <p className="text-sm text-[color:var(--text-secondary)]">No hay trabajo abierto.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs uppercase tracking-[0.08em] text-[color:var(--text-secondary)]">
          <tr><th className="p-2">Responsable</th><th className="p-2">Tickets</th><th className="p-2">Vencidos</th><th className="p-2">Proyectos</th><th className="p-2">Actividades</th><th className="w-1/3 p-2">Carga</th></tr>
        </thead>
        <tbody>
          {carga.map((c) => {
            const total = c.tickets + c.proyectos + c.actividades;
            return (
              <tr key={c.responsable} className="border-t border-[color:var(--border-default)]">
                <td className="p-2 font-semibold">{c.responsable}</td>
                <td className="p-2">{c.tickets}</td>
                <td className="p-2">{c.vencidos ? <TonePill tone="danger">{c.vencidos}</TonePill> : 0}</td>
                <td className="p-2">{c.proyectos}</td>
                <td className="p-2">{c.actividades}</td>
                <td className="p-2">
                  <span className="block h-2 overflow-hidden rounded-full bg-[color:var(--background-subtle)]" role="img" aria-label={`${total} elementos abiertos`}>
                    <span className="block h-full bg-[color:var(--action-primary)]" style={{ width: `${(total / max) * 100}%` }} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-[color:var(--text-secondary)]">Cuenta lo abierto por la persona responsable cargada en cada elemento; la capacidad no se estima porque no se registra.</p>
    </div>
  );
}

export default function Planificacion() {
  const loaded = useLoaderData<typeof loader>();
  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Planificación: las mismas fechas vistas como Gantt, calendario, timeline y carga">
      <DevNav />
      <nav className="flex flex-wrap gap-2" aria-label="Vista">
        {VISTAS.map(([v, label]) => (
          <Link key={v} to={`?vista=${v}`} className={`rounded-full border px-4 py-2 text-sm ${loaded.vista === v ? 'border-[color:var(--action-primary)] bg-[color:var(--status-danger-bg)] font-semibold' : 'border-[color:var(--border-default)] bg-[color:var(--surface-card)] text-[color:var(--text-secondary)]'}`}>
            {label}
          </Link>
        ))}
      </nav>
      <Card title={VISTAS.find(([v]) => v === loaded.vista)?.[1] ?? ''}>
        <div className="grid gap-4">
          {'gantt' in loaded && <GanttView gantt={loaded.gantt} cerrados={loaded.cerrados} />}
          {'calendario' in loaded && <CalendarView calendario={loaded.calendario} />}
          {'timeline' in loaded && <TimelineView timeline={loaded.timeline} entidad={loaded.entidad} />}
          {'carga' in loaded && <CargaView carga={loaded.carga} />}
        </div>
      </Card>
      <p className="text-xs text-[color:var(--text-secondary)]">
        Cada vista queda en la dirección del navegador: copiá el link para guardarla o compartirla.
      </p>
    </PlatformShell>
  );
}
