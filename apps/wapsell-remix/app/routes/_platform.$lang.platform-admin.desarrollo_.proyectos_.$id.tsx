import { platformRequest } from '~/services/platform.server';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { useState } from 'react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, Tag, control, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import { formatDateTime } from '~/utils/format';
import { SeguimientoCard } from '~/components/platform/SeguimientoCard';
import {
  ALCANCES,
  ENTREGABLE_ESTADOS,
  PRIORIDADES,
  cicloEstadoOf,
  describeEvolutionEvent,
  proyectoCode,
  proyectoEstadoOf,
  proyectoMoveNeedsMotivo,
  ticketCode,
  type DevCiclo,
  type DevEvento,
  type DevPrograma,
  type DevProcesoRow,
  type DevSeguimiento,
  procesoMadurezOf,
} from '~/utils/desarrollo';

interface ProyectoCanvas {
  id: string;
  numero: number;
  nombre: string;
  tipo: string;
  estado: string;
  objetivo: string;
  justificacion: string;
  alcance: string;
  exclusiones: string;
  responsable: string | null;
  prioridad: string;
  inicio: string | null;
  fechaObjetivo: string | null;
  finReal: string | null;
  avance: number;
  criteriosAceptacion: string;
  resultado: string | null;
  motivo: string | null;
  programaId: string | null;
  programa: { id: string; codigo: string; nombre: string } | null;
  ciclos: Array<{ id: string; numero: number; nombre: string; estado: string; alcanceEnCiclo: string }>;
  hitos: Array<{ id: string; nombre: string; criterio: string; fechaPrevista: string | null; fechaReal: string | null }>;
  entregables: Array<{ id: string; nombre: string; estado: string; evidencia: string | null; aceptadoPor: string | null; hitoId: string | null }>;
  tickets: Array<{ id: string; numero: number; titulo: string; estado: string; prioridad: string }>;
  historial: DevEvento[];
  siguientes: string[];
}

export const meta: MetaFunction<typeof loader> = ({ loaderData: d }) => [
  { title: d ? `${proyectoCode(d.proyecto.numero)} · Gestión de Desarrollo · Wapsell` : 'Proyecto · Wapsell' },
];

/** GESTION-DESARROLLO-SPEC v0.1 §4.5 — the Canvas of one project. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = params.id ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Response('Proyecto no encontrado', { status: 404 });
  const [proyecto, programas, ciclos, seguimiento, procesos, todosLosProcesos] = await Promise.all([
    platformRequest<ProyectoCanvas>(token, `/desarrollo/proyectos/${id}`),
    platformRequest<DevPrograma[]>(token, '/desarrollo/programas'),
    platformRequest<DevCiclo[]>(token, '/desarrollo/ciclos'),
    platformRequest<DevSeguimiento>(token, `/desarrollo/seguimiento?tipo=PROYECTO&id=${id}`),
    platformRequest<Array<{ id: string; codigo: string; nombre: string; madurez: string }>>(token, `/desarrollo/proyectos/${id}/procesos`),
    platformRequest<DevProcesoRow[]>(token, '/desarrollo/procesos'),
  ]);
  return data({
    proyecto,
    programas,
    seguimiento,
    procesos,
    procesosDisponibles: todosLosProcesos
      .filter((p) => !procesos.some((q) => q.id === p.id))
      .map((p) => ({ id: p.id, codigo: p.codigo, nombre: p.nombre })),
    ciclos: ciclos.filter((c) => c.estado !== 'CERRADO' && c.estado !== 'ARCHIVADO') });
}

const BASE = '/platform-admin/desarrollo';
const day = (value: string) => (value ? `${value}T12:00:00-03:00` : '');

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const send = (path: string, method: string, body: object) =>
    apiRequest(token, `${BASE}${path}`, { method, body: JSON.stringify(body) });
  const ok = (message: string) => data({ intent, ok: true, message });
  try {
    switch (intent) {
      case 'move':
        await send(`/proyectos/${id}/estado`, 'POST', { estado: text('estado'), motivo: text('motivo') || undefined });
        return ok(`Proyecto en «${proyectoEstadoOf(text('estado')).label}».`);
      case 'edit':
        await send(`/proyectos/${id}`, 'PATCH', {
          nombre: text('nombre'),
          tipo: text('tipo'),
          programaId: text('programaId'),
          objetivo: text('objetivo'),
          justificacion: text('justificacion'),
          alcance: text('alcance'),
          exclusiones: text('exclusiones'),
          responsable: text('responsable'),
          prioridad: text('prioridad'),
          inicio: day(text('inicio')),
          fechaObjetivo: day(text('fechaObjetivo')),
          avance: Math.max(0, Math.min(100, Number(text('avance')) || 0)),
          criteriosAceptacion: text('criteriosAceptacion'),
          resultado: text('resultado'),
        });
        return ok('Cambios guardados.');
      case 'cycle':
        await send(`/proyectos/${id}/ciclos/${encodeURIComponent(text('cicloId'))}`, 'PUT', { alcanceEnCiclo: text('alcanceEnCiclo') });
        return ok('Ciclo actualizado.');
      case 'milestone':
        await send(`/proyectos/${id}/hitos`, 'POST', {
          nombre: text('nombre'),
          criterio: text('criterio') || undefined,
          fechaPrevista: day(text('fechaPrevista')) || undefined,
        });
        return ok('Hito agregado.');
      case 'milestone-done':
        await send(`/hitos/${encodeURIComponent(text('hitoId'))}`, 'PATCH', { fechaReal: day(text('fechaReal')) });
        return ok('Hito actualizado.');
      case 'deliverable':
        await send(`/proyectos/${id}/entregables`, 'POST', { nombre: text('nombre'), hitoId: text('hitoId') || undefined });
        return ok('Entregable agregado.');
      case 'process-link':
        await send(`/proyectos/${id}/procesos/${encodeURIComponent(text('procesoId'))}`, 'PUT', {});
        return ok('Proceso vinculado.');
      case 'process-unlink':
        await apiRequest(token, `${BASE}/proyectos/${id}/procesos/${encodeURIComponent(text('procesoId'))}`, { method: 'DELETE' });
        return ok('Proceso desvinculado.');
      case 'deliverable-state':
        await send(`/entregables/${encodeURIComponent(text('entregableId'))}/estado`, 'POST', {
          estado: text('estado'),
          evidencia: text('evidencia') || undefined,
        });
        return ok('Entregable actualizado.');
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

function MoveForm({ proyecto }: Readonly<{ proyecto: ProyectoCanvas }>) {
  const [to, setTo] = useState('');
  const busy = useNavigation().state !== 'idle';
  if (proyecto.siguientes.length === 0) {
    return (
      <>
        <p className="text-sm text-[color:var(--text-secondary)]">Este proyecto está cerrado.</p>
        <Notice intent="move" />
      </>
    );
  }
  return (
    <Form method="post" className="grid gap-3">
      <input type="hidden" name="intent" value="move" />
      <div className="flex flex-wrap gap-2">
        {proyecto.siguientes.map((s) => (
          <label key={s} className={`${secondaryButton} cursor-pointer ${to === s ? 'border-[color:var(--action-primary)]' : ''}`}>
            <input type="radio" name="estado" value={s} className="sr-only" onChange={() => setTo(s)} required />
            {proyecto.estado === 'SUSPENDIDO' && s !== 'CANCELADO' ? `Reanudar (${proyectoEstadoOf(s).label})` : proyectoEstadoOf(s).label}
          </label>
        ))}
      </div>
      {proyectoMoveNeedsMotivo(to) && (
        <label className="grid gap-1 text-sm">Motivo<textarea name="motivo" required rows={2} maxLength={2000} className={field} /></label>
      )}
      {to === 'APROBADO' && (!proyecto.objetivo.trim() || !proyecto.alcance.trim() || !proyecto.responsable) && (
        <p className="text-sm text-[color:var(--action-primary-strong)]">Para aprobarlo, cargá objetivo, alcance y responsable.</p>
      )}
      {to === 'FINALIZADO' && !proyecto.resultado?.trim() && (
        <p className="text-sm text-[color:var(--action-primary-strong)]">Para finalizarlo, registrá su resultado.</p>
      )}
      <div><button type="submit" disabled={busy || !to} className={primaryButton}>Cambiar estado</button></div>
      <Notice intent="move" />
    </Form>
  );
}

export default function ProyectoCanvasPage() {
  const { proyecto, programas, ciclos, seguimiento, procesos, procesosDisponibles } = useLoaderData<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const closed = proyecto.siguientes.length === 0;
  const pendientes = proyecto.entregables.filter((e) => e.estado !== 'ACEPTADO' && e.estado !== 'DESCARTADO').length;

  return (
    <PlatformShell title={`${proyectoCode(proyecto.numero)} · ${proyecto.nombre}`} subtitle="Canvas del proyecto">
      <DevNav />
      <p><Link to={`/${lang}/platform-admin/desarrollo/proyectos`} className="text-sm underline">← Volver a los proyectos</Link></p>

      <section className="grid gap-4 rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 md:grid-cols-[2fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <EstadoPill estado={proyecto.estado} of={proyectoEstadoOf} />
            <Tag>{proyecto.tipo === 'TRANSVERSAL' ? 'Transversal' : 'Horizontal'}</Tag>
            <Tag>{proyecto.programa ? `${proyecto.programa.codigo} · ${proyecto.programa.nombre}` : 'Sin programa'}</Tag>
            <Tag>{proyecto.prioridad}</Tag>
          </div>
          {proyecto.motivo && <p className="mt-3 text-sm font-medium text-[color:var(--action-primary-strong)]">Motivo: {proyecto.motivo}</p>}
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[color:var(--background-subtle)]" role="progressbar" aria-valuenow={proyecto.avance} aria-valuemin={0} aria-valuemax={100} aria-label="Avance">
            <div className="h-full bg-[color:var(--action-primary)]" style={{ width: `${proyecto.avance}%` }} />
          </div>
          <p className="mt-1 text-xs text-[color:var(--text-secondary)]">{proyecto.avance}% de avance · {pendientes} entregables abiertos · {proyecto.tickets.length} tickets</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-[color:var(--text-secondary)]">Responsable</dt><dd>{proyecto.responsable ?? '—'}</dd>
          <dt className="text-[color:var(--text-secondary)]">Inicio</dt><dd>{dateInput(proyecto.inicio) || '—'}</dd>
          <dt className="text-[color:var(--text-secondary)]">Objetivo</dt><dd>{dateInput(proyecto.fechaObjetivo) || '—'}</dd>
          <dt className="text-[color:var(--text-secondary)]">Fin real</dt><dd>{dateInput(proyecto.finReal) || '—'}</dd>
        </dl>
      </section>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="grid gap-6">
          <Card title="Estado"><MoveForm key={proyecto.estado} proyecto={proyecto} /></Card>

          <Card title="Definición">
            <Form method="post" className="grid gap-3 md:grid-cols-2">
              <input type="hidden" name="intent" value="edit" />
              <fieldset disabled={closed || busy} className="contents">
                <label className="grid gap-1 text-sm md:col-span-2">Nombre<input name="nombre" required minLength={5} maxLength={160} defaultValue={proyecto.nombre} className={field} /></label>
                <label className="grid gap-1 text-sm">Tipo
                  <select name="tipo" defaultValue={proyecto.tipo} className={field}>{ALCANCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Programa
                  <select name="programaId" defaultValue={proyecto.programaId ?? ''} className={field}>
                    <option value="">Sin programa</option>
                    {programas.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm md:col-span-2">Objetivo<textarea name="objetivo" rows={2} maxLength={4000} defaultValue={proyecto.objetivo} className={field} /></label>
                <label className="grid gap-1 text-sm md:col-span-2">Justificación<textarea name="justificacion" rows={2} maxLength={4000} defaultValue={proyecto.justificacion} className={field} /></label>
                <label className="grid gap-1 text-sm">Alcance<textarea name="alcance" rows={3} maxLength={4000} defaultValue={proyecto.alcance} className={field} /></label>
                <label className="grid gap-1 text-sm">Exclusiones<textarea name="exclusiones" rows={3} maxLength={4000} defaultValue={proyecto.exclusiones} className={field} /></label>
                <label className="grid gap-1 text-sm">Responsable<input name="responsable" maxLength={120} defaultValue={proyecto.responsable ?? ''} className={field} /></label>
                <label className="grid gap-1 text-sm">Prioridad
                  <select name="prioridad" defaultValue={proyecto.prioridad} className={field}>{PRIORIDADES.map((p) => <option key={p}>{p}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Inicio<input type="date" name="inicio" defaultValue={dateInput(proyecto.inicio)} className={field} /></label>
                <label className="grid gap-1 text-sm">Fecha objetivo<input type="date" name="fechaObjetivo" defaultValue={dateInput(proyecto.fechaObjetivo)} className={field} /></label>
                <label className="grid gap-1 text-sm">Avance (%)<input type="number" name="avance" min={0} max={100} defaultValue={proyecto.avance} className={field} /></label>
                <label className="grid gap-1 text-sm md:col-span-2">Criterios de aceptación<textarea name="criteriosAceptacion" rows={2} maxLength={4000} defaultValue={proyecto.criteriosAceptacion} className={field} /></label>
                <label className="grid gap-1 text-sm md:col-span-2">Resultado (obligatorio para finalizar)<textarea name="resultado" rows={2} maxLength={4000} defaultValue={proyecto.resultado ?? ''} className={field} /></label>
                <div className="md:col-span-2"><button type="submit" className={primaryButton}>Guardar</button></div>
              </fieldset>
              <div className="md:col-span-2"><Notice intent="edit" /></div>
            </Form>
          </Card>

          <Card title="Hitos y entregables">
            <ul className="grid gap-2">
              {proyecto.hitos.map((h) => (
                <li key={h.id} className="rounded-xl border border-[color:var(--border-default)] p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span><b>{h.nombre}</b>{h.fechaPrevista ? ` · previsto ${dateInput(h.fechaPrevista)}` : ''}{h.fechaReal ? ` · cumplido ${dateInput(h.fechaReal)}` : ''}</span>
                    {!closed && !h.fechaReal && (
                      <Form method="post" className="flex items-center gap-2">
                        <input type="hidden" name="intent" value="milestone-done" />
                        <input type="hidden" name="hitoId" value={h.id} />
                        <input type="date" name="fechaReal" required aria-label={`Cumplido de ${h.nombre}`} className={`${control} py-1`} />
                        <button type="submit" disabled={busy} className={secondaryButton}>Marcar cumplido</button>
                      </Form>
                    )}
                  </div>
                  {h.criterio && <p className="mt-1 text-[color:var(--text-secondary)]">{h.criterio}</p>}
                </li>
              ))}
            </ul>
            <ul className="mt-4 grid gap-2">
              {proyecto.entregables.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[color:var(--background-default)] p-3 text-sm">
                  <span><b>{e.nombre}</b> · {e.estado}{e.evidencia ? ` · ${e.evidencia}` : ''}{e.aceptadoPor ? ` · aceptado por ${e.aceptadoPor}` : ''}</span>
                  {!closed && (
                    <Form method="post" className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="intent" value="deliverable-state" />
                      <input type="hidden" name="entregableId" value={e.id} />
                      <select name="estado" defaultValue={e.estado} aria-label={`Estado de ${e.nombre}`} className={`${control} py-1`}>
                        {ENTREGABLE_ESTADOS.map((s) => <option key={s}>{s}</option>)}
                      </select>
                      <input name="evidencia" maxLength={500} placeholder="Evidencia (PR, enlace)" aria-label={`Evidencia de ${e.nombre}`} defaultValue={e.evidencia ?? ''} className={`${control} py-1`} />
                      <button type="submit" disabled={busy} className={secondaryButton}>Actualizar</button>
                    </Form>
                  )}
                </li>
              ))}
            </ul>
            {!closed && (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <Form key={`h${proyecto.hitos.length}`} method="post" className="grid gap-2">
                  <input type="hidden" name="intent" value="milestone" />
                  <input name="nombre" required minLength={3} maxLength={160} placeholder="Nuevo hito" aria-label="Nuevo hito" className={field} />
                  <input name="criterio" maxLength={1000} placeholder="Criterio verificable" aria-label="Criterio del hito" className={field} />
                  <input type="date" name="fechaPrevista" aria-label="Fecha prevista del hito" className={field} />
                  <div><button type="submit" disabled={busy} className={primaryButton}>Agregar hito</button></div>
                </Form>
                <Form key={`e${proyecto.entregables.length}`} method="post" className="grid content-start gap-2">
                  <input type="hidden" name="intent" value="deliverable" />
                  <input name="nombre" required minLength={3} maxLength={160} placeholder="Nuevo entregable" aria-label="Nuevo entregable" className={field} />
                  <select name="hitoId" aria-label="Hito del entregable" className={field}>
                    <option value="">Sin hito</option>
                    {proyecto.hitos.map((h) => <option key={h.id} value={h.id}>{h.nombre}</option>)}
                  </select>
                  <div><button type="submit" disabled={busy} className={primaryButton}>Agregar entregable</button></div>
                </Form>
              </div>
            )}
            <Notice intent="milestone" /><Notice intent="milestone-done" /><Notice intent="deliverable" /><Notice intent="deliverable-state" />
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card title="Ciclos">
            <ul className="grid gap-2 text-sm">
              {proyecto.ciclos.map((c) => (
                <li key={c.id} className="rounded-xl bg-[color:var(--background-default)] p-3">
                  <p className="flex flex-wrap items-center gap-2"><b>Ciclo {c.numero} · {c.nombre}</b> <EstadoPill estado={c.estado} of={cicloEstadoOf} /></p>
                  {c.alcanceEnCiclo && <p className="mt-1 text-[color:var(--text-secondary)]">{c.alcanceEnCiclo}</p>}
                </li>
              ))}
              {proyecto.ciclos.length === 0 && <li className="text-[color:var(--text-secondary)]">Todavía no está en ningún ciclo.</li>}
            </ul>
            {ciclos.length > 0 && (
              <Form key={proyecto.ciclos.map((c) => `${c.id}:${c.alcanceEnCiclo}`).join('|')} method="post" className="mt-3 grid gap-2">
                <input type="hidden" name="intent" value="cycle" />
                <select name="cicloId" required aria-label="Ciclo" className={field}>
                  {ciclos.map((c) => <option key={c.id} value={c.id}>Ciclo {c.numero} · {c.nombre}</option>)}
                </select>
                <input name="alcanceEnCiclo" maxLength={2000} placeholder="Qué alcance se ejecuta en ese ciclo" aria-label="Alcance en el ciclo" className={field} />
                <div><button type="submit" disabled={busy} className={secondaryButton}>Sumar o actualizar</button></div>
                <Notice intent="cycle" />
              </Form>
            )}
          </Card>

          <Card title="Procesos que mejora">
            <ul className="grid gap-2 text-sm">
              {procesos.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <Link className="hover:underline" to={`/${lang}/platform-admin/desarrollo/procesos/${p.id}`}>{p.codigo} · {p.nombre}</Link>{' '}
                    <EstadoPill estado={p.madurez} of={procesoMadurezOf} />
                  </span>
                  {!closed && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="process-unlink" />
                      <input type="hidden" name="procesoId" value={p.id} />
                      <button type="submit" disabled={busy} className="text-xs underline">Quitar</button>
                    </Form>
                  )}
                </li>
              ))}
              {procesos.length === 0 && <li className="text-[color:var(--text-secondary)]">No mejora ningún proceso registrado.</li>}
            </ul>
            {!closed && procesosDisponibles.length > 0 && (
              <Form method="post" className="mt-3 flex flex-wrap gap-2">
                <input type="hidden" name="intent" value="process-link" />
                <select name="procesoId" required aria-label="Proceso" className={control} defaultValue="">
                  <option value="" disabled>Vincular proceso…</option>
                  {procesosDisponibles.map((p) => <option key={p.id} value={p.id}>{p.codigo} · {p.nombre}</option>)}
                </select>
                <button type="submit" disabled={busy} className={secondaryButton}>Vincular</button>
              </Form>
            )}
            <Notice intent="process-link" /><Notice intent="process-unlink" />
          </Card>

          <SeguimientoCard seguimiento={seguimiento} />

          <Card title="Tickets del proyecto">
            <ul className="grid gap-2 text-sm">
              {proyecto.tickets.map((t) => (
                <li key={t.id}>
                  <Link to={`/${lang}/platform-admin/desarrollo/${t.id}`} className="hover:underline">{ticketCode(t.numero)} · {t.titulo}</Link>
                  <span className="ml-2"><EstadoPill estado={t.estado} /></span>
                </li>
              ))}
              {proyecto.tickets.length === 0 && <li className="text-[color:var(--text-secondary)]">Se vinculan desde el Canvas de cada ticket.</li>}
            </ul>
          </Card>

          <Card title="Historial">
            <ol className="grid gap-2 text-sm">
              {proyecto.historial.map((e) => (
                <li key={e.id} className="border-l-2 border-[color:var(--border-default)] pl-3">
                  <p>{describeEvolutionEvent(e)}</p>
                  {e.motivo && <p className="text-[color:var(--text-secondary)]">Motivo: {e.motivo}</p>}
                  <p className="text-xs text-[color:var(--text-secondary)]">{e.autorNombre} · {formatDateTime(e.createdAt)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </PlatformShell>
  );
}
