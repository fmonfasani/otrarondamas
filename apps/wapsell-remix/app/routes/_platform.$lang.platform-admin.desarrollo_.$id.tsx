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
  ACTIVIDAD_ESTADOS,
  ALCANCES,
  NATURALEZAS,
  PRIORIDADES,
  SEVERIDADES,
  describeEvent,
  estadoOf,
  moveNeeds,
  proyectoCode,
  ticketCode,
  type DevProyectoRow,
  type DevSeguimiento,
  type DevTicketCanvas,
  type DevTicketEstado,
} from '~/utils/desarrollo';

export const meta: MetaFunction<typeof loader> = ({ loaderData: d }) => [
  { title: d ? `${ticketCode(d.ticket.numero)} · Gestión de Desarrollo · Wapsell` : 'Ticket · Wapsell' },
];

/** GESTION-DESARROLLO-SPEC v0.1 §6 — the Canvas of one ticket: summary, analysis, plan, history. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = params.id ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Response('Ticket no encontrado', { status: 404 });
  const [ticket, proyectos, seguimiento] = await Promise.all([
    platformRequest<DevTicketCanvas>(token, `/desarrollo/tickets/${id}`),
    platformRequest<DevProyectoRow[]>(token, '/desarrollo/proyectos'),
    platformRequest<DevSeguimiento>(token, `/desarrollo/seguimiento?tipo=TICKET&id=${id}`),
  ]);
  return data({
    ticket,
    seguimiento,
    proyectos: proyectos
      .filter((p) => !['FINALIZADO', 'CANCELADO'].includes(p.estado) || p.id === ticket.proyecto?.id)
      .map((p) => ({ id: p.id, numero: p.numero, nombre: p.nombre })),
  });
}

const BASE = '/platform-admin/desarrollo';

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const send = (path: string, method: string, body: object) =>
    apiRequest(token, `${BASE}${path}`, { method, body: JSON.stringify(body) });
  try {
    if (intent === 'move') {
      await send(`/tickets/${id}/estado`, 'POST', {
        estado: text('estado'),
        motivo: text('motivo') || undefined,
        resolucion: text('resolucion') || undefined,
        respuestaCliente: text('respuestaCliente') || undefined,
      });
      return data({ intent, ok: true, message: `Ticket en «${estadoOf(text('estado')).label}».` });
    }
    if (intent === 'edit') {
      await send(`/tickets/${id}`, 'PATCH', {
        titulo: text('titulo'),
        descripcion: text('descripcion'),
        naturaleza: text('naturaleza'),
        alcance: text('alcance'),
        prioridad: text('prioridad'),
        severidad: text('severidad'),
        responsable: text('responsable'),
        fechaObjetivo: text('fechaObjetivo') ? `${text('fechaObjetivo')}T12:00:00-03:00` : '',
        criteriosAceptacion: text('criteriosAceptacion'),
        proximaAccion: text('proximaAccion'),
        proyectoId: text('proyectoId'),
      });
      return data({ intent, ok: true, message: 'Cambios guardados.' });
    }
    if (intent === 'comment') {
      await send(`/tickets/${id}/comentarios`, 'POST', {
        texto: text('texto'),
        visibilidad: text('visibilidad') === 'CLIENTE' ? 'CLIENTE' : 'INTERNA',
      });
      return data({ intent, ok: true, message: 'Comentario agregado.' });
    }
    if (intent === 'activity') {
      await send(`/tickets/${id}/actividades`, 'POST', {
        titulo: text('titulo'),
        responsable: text('responsable') || undefined,
        vence: text('vence') ? `${text('vence')}T12:00:00-03:00` : undefined,
      });
      return data({ intent, ok: true, message: 'Actividad agregada.' });
    }
    if (intent === 'activity-state') {
      await send(`/actividades/${encodeURIComponent(text('actividadId'))}`, 'PATCH', { estado: text('estado') });
      return data({ intent, ok: true, message: 'Actividad actualizada.' });
    }
    return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

const dateInput = (value: string | null) => (value ? value.slice(0, 10) : '');

function Notice({ intent }: Readonly<{ intent: string }>) {
  const result = useActionData<typeof action>();
  if (!result || result.intent !== intent) return null;
  return (
    <p role={result.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">
      {result.message}
    </p>
  );
}

function MoveForm({ ticket }: Readonly<{ ticket: DevTicketCanvas }>) {
  const [to, setTo] = useState<DevTicketEstado | ''>('');
  const busy = useNavigation().state !== 'idle';
  if (ticket.siguientes.length === 0) {
    return (
      <>
        <p className="text-sm text-[color:var(--text-secondary)]">Este ticket está cerrado.</p>
        <Notice intent="move" />
      </>
    );
  }
  const needs = to ? moveNeeds(ticket, to) : null;
  return (
    <Form method="post" className="grid gap-3">
      <input type="hidden" name="intent" value="move" />
      <div className="flex flex-wrap gap-2">
        {ticket.siguientes.map((s) => (
          <label key={s} className={`${secondaryButton} cursor-pointer ${to === s ? 'border-[color:var(--action-primary)]' : ''}`}>
            <input type="radio" name="estado" value={s} className="sr-only" onChange={() => setTo(s)} required />
            {estadoOf(s).label}
          </label>
        ))}
      </div>
      {needs?.motivo && (
        <label className="grid gap-1 text-sm">Motivo<textarea name="motivo" required rows={2} maxLength={2000} className={field} /></label>
      )}
      {needs?.resolucion && (
        <label className="grid gap-1 text-sm">Qué se resolvió<textarea name="resolucion" required rows={2} maxLength={4000} defaultValue={ticket.resolucion ?? ''} className={field} /></label>
      )}
      {needs?.respuestaCliente && (
        <label className="grid gap-1 text-sm">Respuesta para el negocio (la ve el Owner)
          <textarea name="respuestaCliente" required rows={2} maxLength={2000} className={field} />
        </label>
      )}
      {to === 'CERRADO' && !ticket.criteriosAceptacion.trim() && (
        <p className="text-sm text-[color:var(--action-primary-strong)]">Para cerrar, cargá primero los criterios de aceptación.</p>
      )}
      <div><button type="submit" disabled={busy || !to} className={primaryButton}>Cambiar estado</button></div>
      <Notice intent="move" />
    </Form>
  );
}

export default function TicketCanvas() {
  const { ticket, proyectos, seguimiento } = useLoaderData<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const closed = ticket.siguientes.length === 0;
  const pendientes = ticket.actividades.filter((a) => a.estado !== 'HECHA' && a.estado !== 'DESCARTADA').length;

  return (
    <PlatformShell title={`${ticketCode(ticket.numero)} · ${ticket.titulo}`} subtitle="Canvas de seguimiento">
      <DevNav />
      <p>
        <Link to={`/${lang}/platform-admin/desarrollo`} className="text-sm underline">← Volver a los tickets</Link>
      </p>

      {/* Resumen ejecutivo */}
      <section className="grid gap-4 rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5 md:grid-cols-[2fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <EstadoPill estado={ticket.estado} />
            <Tag>{ticket.origen === 'CLIENTE' ? `Cliente · ${ticket.negocio?.nombre ?? 'negocio'}` : 'Interno'}</Tag>
            <Tag>{ticket.naturaleza === 'CORRECTIVO' ? 'Correctivo' : 'Evolutivo'}</Tag>
            <Tag>{ticket.alcance === 'TRANSVERSAL' ? 'Transversal' : 'Horizontal'}</Tag>
            <Tag>{ticket.prioridad}</Tag>
            <Tag>{ticket.severidad}</Tag>
          </div>
          {ticket.bloqueo && <p className="mt-3 text-sm font-medium text-[color:var(--action-primary-strong)]">Bloqueado: {ticket.bloqueo}</p>}
          {ticket.proyecto && (
            <p className="mt-3 text-sm"><b>Proyecto:</b>{' '}
              <Link className="underline" to={`/${lang}/platform-admin/desarrollo/proyectos/${ticket.proyecto.id}`}>{proyectoCode(ticket.proyecto.numero)} · {ticket.proyecto.nombre}</Link>
            </p>
          )}
          <p className="mt-3 text-sm"><b>Próxima acción:</b> {ticket.proximaAccion ?? 'sin definir'}{ticket.responsable ? ` · ${ticket.responsable}` : ''}</p>
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-[color:var(--text-secondary)]">Solicitante</dt><dd>{ticket.solicitante ?? '—'}</dd>
          <dt className="text-[color:var(--text-secondary)]">Creado</dt><dd>{formatDateTime(ticket.createdAt)}</dd>
          <dt className="text-[color:var(--text-secondary)]">Fecha objetivo</dt><dd>{ticket.fechaObjetivo ? dateInput(ticket.fechaObjetivo) : '—'}</dd>
          <dt className="text-[color:var(--text-secondary)]">Actividades abiertas</dt><dd>{pendientes} de {ticket.actividades.length}</dd>
        </dl>
      </section>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="grid gap-6">
          <Card title="Estado">
            {/* Remounts after each move, so the choice and its fields start empty. */}
            <MoveForm key={ticket.estado} ticket={ticket} />
          </Card>

          <Card title="Descripción y análisis">
            <Form method="post" className="grid gap-3 md:grid-cols-2">
              <input type="hidden" name="intent" value="edit" />
              <fieldset disabled={closed || busy} className="contents">
                <label className="grid gap-1 text-sm md:col-span-2">Título<input name="titulo" required minLength={5} maxLength={160} defaultValue={ticket.titulo} className={field} /></label>
                <label className="grid gap-1 text-sm md:col-span-2">Problema u oportunidad, contexto e impacto
                  <textarea name="descripcion" rows={5} maxLength={8000} defaultValue={ticket.descripcion} className={field} />
                </label>
                <label className="grid gap-1 text-sm md:col-span-2">Criterios de aceptación (uno por línea)
                  <textarea name="criteriosAceptacion" rows={3} maxLength={4000} defaultValue={ticket.criteriosAceptacion} className={field} />
                </label>
                <label className="grid gap-1 text-sm">Naturaleza
                  <select name="naturaleza" defaultValue={ticket.naturaleza} className={field}>{NATURALEZAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Alcance
                  <select name="alcance" defaultValue={ticket.alcance} className={field}>{ALCANCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Prioridad
                  <select name="prioridad" defaultValue={ticket.prioridad} className={field}>{PRIORIDADES.map((p) => <option key={p}>{p}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Severidad
                  <select name="severidad" defaultValue={ticket.severidad} className={field}>{SEVERIDADES.map((s) => <option key={s}>{s}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Responsable<input name="responsable" maxLength={120} defaultValue={ticket.responsable ?? ''} className={field} /></label>
                <label className="grid gap-1 text-sm">Fecha objetivo<input type="date" name="fechaObjetivo" defaultValue={dateInput(ticket.fechaObjetivo)} className={field} /></label>
                <label className="grid gap-1 text-sm md:col-span-2">Proyecto
                  <select name="proyectoId" defaultValue={ticket.proyecto?.id ?? ''} className={field}>
                    <option value="">Sin proyecto</option>
                    {proyectos.map((p) => <option key={p.id} value={p.id}>{proyectoCode(p.numero)} · {p.nombre}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm md:col-span-2">Próxima acción<input name="proximaAccion" maxLength={300} defaultValue={ticket.proximaAccion ?? ''} className={field} /></label>
                <div className="md:col-span-2"><button type="submit" className={primaryButton}>Guardar</button></div>
              </fieldset>
              <div className="md:col-span-2"><Notice intent="edit" /></div>
            </Form>
          </Card>

          <Card title="Plan de trabajo">
            {ticket.actividades.length === 0 && <p className="text-sm text-[color:var(--text-secondary)]">Sin actividades todavía.</p>}
            <ul className="grid gap-2">
              {ticket.actividades.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[color:var(--border-default)] p-3 text-sm">
                  <span>
                    <b>{a.titulo}</b>
                    {a.responsable ? ` · ${a.responsable}` : ''}
                    {a.vence ? ` · vence ${dateInput(a.vence)}` : ''}
                  </span>
                  <Form method="post" className="flex items-center gap-2">
                    <input type="hidden" name="intent" value="activity-state" />
                    <input type="hidden" name="actividadId" value={a.id} />
                    <select name="estado" defaultValue={a.estado} aria-label={`Estado de ${a.titulo}`} className={`${control} py-1`}>
                      {ACTIVIDAD_ESTADOS.map((s) => <option key={s}>{s}</option>)}
                    </select>
                    <button type="submit" disabled={busy} className={secondaryButton}>Actualizar</button>
                  </Form>
                </li>
              ))}
            </ul>
            {!closed && (
              <Form key={ticket.actividades.length} method="post" className="mt-4 grid gap-2 md:grid-cols-[2fr_1fr_1fr_auto]">
                <input type="hidden" name="intent" value="activity" />
                <input name="titulo" required minLength={3} maxLength={200} placeholder="Nueva actividad" aria-label="Nueva actividad" className={field} />
                <input name="responsable" maxLength={120} placeholder="Responsable" aria-label="Responsable" className={field} />
                <input type="date" name="vence" aria-label="Vence" className={field} />
                <button type="submit" disabled={busy} className={primaryButton}>Agregar</button>
              </Form>
            )}
            <Notice intent="activity" />
            <Notice intent="activity-state" />
          </Card>
        </div>

        <div className="grid content-start gap-6">
          {ticket.origen === 'CLIENTE' && (
            <Card title="Pedido del negocio">
              {ticket.pedido ? (
                <div className="grid gap-2 text-sm">
                  <p><b>{ticket.negocio?.nombre}</b> lo ve como «{ticket.pedido.estado}».</p>
                  {ticket.pedido.respuesta && <p><b>Última respuesta:</b> {ticket.pedido.respuesta}</p>}
                  {ticket.businessId && (ticket.pedido.tipo === 'CAMBIO_ROL' || ticket.pedido.tipo === 'ROL_NUEVO') && (
                    <Link className="font-medium underline" to={`/${lang}/platform-admin/negocios/${ticket.businessId}/roles`}>Diseñar sus roles</Link>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[color:var(--text-secondary)]">El pedido original ya no existe.</p>
              )}
            </Card>
          )}

          <SeguimientoCard seguimiento={seguimiento} />

          <Card title="Comentarios">
            <ul className="grid gap-3">
              {ticket.comentarios.map((c) => (
                <li key={c.id} className="rounded-xl bg-[color:var(--background-default)] p-3 text-sm">
                  <p className="text-xs text-[color:var(--text-secondary)]">
                    {c.autorNombre} · {formatDateTime(c.createdAt)}
                    {c.visibilidad === 'CLIENTE' ? ' · visible para el negocio' : ''}
                  </p>
                  <p className="mt-1 whitespace-pre-line">{c.texto}</p>
                </li>
              ))}
            </ul>
            <Form key={ticket.comentarios.length} method="post" className="mt-3 grid gap-2">
              <input type="hidden" name="intent" value="comment" />
              <textarea name="texto" required rows={2} maxLength={4000} placeholder="Comentario interno" aria-label="Comentario" className={field} />
              <div><button type="submit" disabled={busy} className={secondaryButton}>Comentar</button></div>
              <Notice intent="comment" />
            </Form>
          </Card>

          <Card title="Historial">
            <ol className="grid gap-2 text-sm">
              {ticket.historial.map((e) => (
                <li key={e.id} className="border-l-2 border-[color:var(--border-default)] pl-3">
                  <p>{describeEvent(e)}</p>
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
