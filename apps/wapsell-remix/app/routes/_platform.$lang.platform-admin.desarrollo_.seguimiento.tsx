import { platformRequest } from '~/services/platform.server';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, TonePill, control, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import {
  DEPENDENCIA_TIPOS,
  NIVELES,
  RIESGO_ESTADOS,
  criticidadTone,
  decisionCode,
  decisionEstadoOf,
  elementoPath,
  proyectoCode,
  riesgoCode,
  ticketCode,
  type DevCiclo,
  type DevDecisionRow,
  type DevDependenciaRow,
  type DevPrograma,
  type DevProyectoRow,
  type DevRiesgoRow,
  type DevTicket,
} from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Seguimiento · Gestión de Desarrollo · Wapsell' }];

/** GESTION-DESARROLLO-SPEC v0.1 §11.5-§11.7 — decisions, risks and blockers, dependencies. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [decisiones, riesgos, dependencias, tickets, proyectos, ciclos, programas] = await Promise.all([
    platformRequest<DevDecisionRow[]>(token, '/desarrollo/decisiones'),
    platformRequest<DevRiesgoRow[]>(token, '/desarrollo/riesgos'),
    platformRequest<DevDependenciaRow[]>(token, '/desarrollo/dependencias'),
    platformRequest<DevTicket[]>(token, '/desarrollo/tickets'),
    platformRequest<DevProyectoRow[]>(token, '/desarrollo/proyectos'),
    platformRequest<DevCiclo[]>(token, '/desarrollo/ciclos'),
    platformRequest<DevPrograma[]>(token, '/desarrollo/programas'),
  ]);
  // The elements a decision, risk or dependency can point to, as «TIPO:id» options.
  const elementos = [
    ...proyectos.map((p) => ({ value: `PROYECTO:${p.id}`, label: `${proyectoCode(p.numero)} · ${p.nombre}` })),
    ...tickets
      .filter((t) => !['CERRADO', 'RECHAZADO'].includes(t.estado))
      .map((t) => ({ value: `TICKET:${t.id}`, label: `${ticketCode(t.numero)} · ${t.titulo}` })),
    ...ciclos.map((c) => ({ value: `CICLO:${c.id}`, label: `Ciclo ${c.numero} · ${c.nombre}` })),
    ...programas.map((p) => ({ value: `PROGRAMA:${p.id}`, label: `${p.codigo} · ${p.nombre}` })),
  ];
  return data({ decisiones, riesgos, dependencias, elementos });
}

const ref = (value: string) => {
  const [tipoEntidad, entidadId] = value.split(':');
  return { tipoEntidad, entidadId };
};

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const send = (path: string, method: string, body: object = {}) =>
    apiRequest(token, `/platform-admin/desarrollo${path}`, { method, body: JSON.stringify(body) });
  const ok = (message: string) => data({ intent, ok: true, message });
  try {
    switch (intent) {
      case 'decision-create':
        await send('/decisiones', 'POST', {
          titulo: text('titulo'),
          contexto: text('contexto') || undefined,
          alternativas: text('alternativas') || undefined,
          decision: text('decision') || undefined,
          justificacion: text('justificacion') || undefined,
          responsable: text('responsable') || undefined,
          afecta: form.getAll('afecta').map(String).filter(Boolean).map(ref),
        });
        return ok('Decisión registrada.');
      case 'decision-edit':
        await send(`/decisiones/${encodeURIComponent(text('id'))}`, 'PATCH', {
          decision: text('decision'),
          justificacion: text('justificacion'),
        });
        return ok('Decisión guardada.');
      case 'decision-move':
        await send(`/decisiones/${encodeURIComponent(text('id'))}/estado`, 'POST', {
          estado: text('estado'),
          reemplazadaPorId: text('reemplazadaPorId') || undefined,
        });
        return ok(`Decisión ${decisionEstadoOf(text('estado')).label.toLowerCase()}.`);
      case 'risk-create': {
        const target = ref(text('elemento'));
        await send('/riesgos', 'POST', {
          tipo: text('tipo'),
          ...target,
          descripcion: text('descripcion'),
          probabilidad: text('probabilidad'),
          impacto: text('impacto'),
          mitigacion: text('mitigacion') || undefined,
          responsable: text('responsable') || undefined,
        });
        return ok('Registrado.');
      }
      case 'risk-update':
        await send(`/riesgos/${encodeURIComponent(text('id'))}`, 'PATCH', { estado: text('estado'), mitigacion: text('mitigacion') });
        return ok('Actualizado.');
      case 'dep-create': {
        const origen = ref(text('origen'));
        const destino = ref(text('destino'));
        await send('/dependencias', 'POST', {
          tipoOrigen: origen.tipoEntidad,
          origenId: origen.entidadId,
          tipoDestino: destino.tipoEntidad,
          destinoId: destino.entidadId,
          tipo: text('tipo'),
          descripcion: text('descripcion') || undefined,
        });
        return ok('Dependencia registrada.');
      }
      case 'dep-resolve':
        await send(`/dependencias/${encodeURIComponent(text('id'))}/resolver`, 'POST');
        return ok('Dependencia resuelta.');
      default:
        return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

function Notice({ intent }: Readonly<{ intent: string }>) {
  const result = useActionData<typeof action>();
  if (!result || !result.intent.startsWith(intent)) return null;
  return <p role={result.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">{result.message}</p>;
}

type Option = { value: string; label: string };
function ElementSelect({ name, label, options, required = true }: Readonly<{ name: string; label: string; options: Option[]; required?: boolean }>) {
  return (
    <select name={name} required={required} aria-label={label} className={field} defaultValue="">
      <option value="" disabled={required}>{label}</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export default function Seguimiento() {
  const { decisiones, riesgos, dependencias, elementos } = useLoaderData<typeof loader>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const abiertos = riesgos.filter((r) => r.estado !== 'CERRADO');

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Seguimiento: decisiones, riesgos y bloqueos, dependencias">
      <DevNav />

      <Card title="Decisiones">
        <Notice intent="decision" />
        <ul className="grid gap-3">
          {decisiones.length === 0 && <li className="text-sm text-[color:var(--text-secondary)]">Sin decisiones registradas.</li>}
          {decisiones.map((d) => (
            <li key={d.id} className="rounded-xl border border-[color:var(--border-default)] p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{decisionCode(d.numero)} · {d.titulo}</p>
                <EstadoPill estado={d.estado} of={decisionEstadoOf} />
              </div>
              {d.contexto && <p className="mt-1 text-[color:var(--text-secondary)]">{d.contexto}</p>}
              {d.decision && <p className="mt-2"><b>Decisión:</b> {d.decision}</p>}
              {d.justificacion && <p><b>Por qué:</b> {d.justificacion}</p>}
              {d.afecta.length > 0 && (
                <p className="mt-2 flex flex-wrap gap-2">
                  {d.afecta.map((a) => (
                    <Link key={`${a.tipoEntidad}:${a.entidadId}`} className="underline" to={elementoPath(lang, a.tipoEntidad, a.entidadId)}>{a.elemento}</Link>
                  ))}
                </p>
              )}
              {d.estado === 'PROPUESTA' && (
                <Form method="post" className="mt-3 grid gap-2">
                  <input type="hidden" name="id" value={d.id} />
                  <textarea name="decision" rows={2} maxLength={4000} defaultValue={d.decision} placeholder="Qué se decide" aria-label={`Decisión de ${d.titulo}`} className={field} />
                  <textarea name="justificacion" rows={2} maxLength={4000} defaultValue={d.justificacion} placeholder="Por qué" aria-label={`Justificación de ${d.titulo}`} className={field} />
                  <div className="flex flex-wrap gap-2">
                    <button name="intent" value="decision-edit" disabled={busy} className={secondaryButton}>Guardar</button>
                  </div>
                </Form>
              )}
              {d.estado === 'PROPUESTA' && (
                <Form method="post" className="mt-2 flex flex-wrap gap-2">
                  <input type="hidden" name="intent" value="decision-move" />
                  <input type="hidden" name="id" value={d.id} />
                  <button name="estado" value="APROBADA" disabled={busy} className={primaryButton}>Aprobar</button>
                  <button name="estado" value="RECHAZADA" disabled={busy} className={secondaryButton}>Rechazar</button>
                </Form>
              )}
              {d.estado === 'APROBADA' && (
                <Form method="post" className="mt-3 flex flex-wrap items-center gap-2">
                  <input type="hidden" name="intent" value="decision-move" />
                  <input type="hidden" name="id" value={d.id} />
                  <input type="hidden" name="estado" value="REEMPLAZADA" />
                  <select name="reemplazadaPorId" required aria-label={`Reemplazo de ${d.titulo}`} className={control} defaultValue="">
                    <option value="" disabled>Reemplazada por…</option>
                    {decisiones.filter((o) => o.id !== d.id).map((o) => <option key={o.id} value={o.id}>{decisionCode(o.numero)} · {o.titulo}</option>)}
                  </select>
                  <button type="submit" disabled={busy} className={secondaryButton}>Marcar reemplazada</button>
                </Form>
              )}
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Nueva decisión</summary>
          <Form key={decisiones.length} method="post" className="mt-3 grid gap-2 md:grid-cols-2">
            <input type="hidden" name="intent" value="decision-create" />
            <input name="titulo" required minLength={5} maxLength={200} placeholder="Título" aria-label="Título de la decisión" className={`${field} md:col-span-2`} />
            <textarea name="contexto" rows={2} maxLength={4000} placeholder="Contexto" aria-label="Contexto" className={field} />
            <textarea name="alternativas" rows={2} maxLength={4000} placeholder="Alternativas" aria-label="Alternativas" className={field} />
            <textarea name="decision" rows={2} maxLength={4000} placeholder="Qué se decide (para aprobar)" aria-label="Decisión" className={field} />
            <textarea name="justificacion" rows={2} maxLength={4000} placeholder="Por qué (para aprobar)" aria-label="Justificación" className={field} />
            <input name="responsable" maxLength={120} placeholder="Responsable" aria-label="Responsable de la decisión" className={field} />
            <select name="afecta" multiple aria-label="Elementos afectados" className={`${field} h-28`}>
              {elementos.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Registrar decisión</button></div>
          </Form>
        </details>
      </Card>

      <Card title="Riesgos y bloqueos">
        <Notice intent="risk" />
        <ul className="grid gap-2">
          {abiertos.length === 0 && <li className="text-sm text-[color:var(--text-secondary)]">Sin riesgos ni bloqueos abiertos.</li>}
          {abiertos.map((r) => (
            <li key={r.id} className="grid gap-2 rounded-xl bg-[color:var(--background-default)] p-3 text-sm md:grid-cols-[2fr_1fr] md:items-center">
              <div>
                <p className="flex flex-wrap items-center gap-2">
                  <TonePill tone={criticidadTone(r.criticidad)}>{r.criticidad}</TonePill>
                  <b>{riesgoCode(r.numero, r.tipo)}</b> {r.descripcion}
                </p>
                <p className="mt-1 text-xs text-[color:var(--text-secondary)]">
                  <Link className="underline" to={elementoPath(lang, r.tipoEntidad, r.entidadId)}>{r.elemento}</Link>
                  {' '}· probabilidad {r.probabilidad.toLowerCase()} · impacto {r.impacto.toLowerCase()}{r.responsable ? ` · ${r.responsable}` : ''}
                </p>
                {r.mitigacion && <p className="mt-1 text-xs">Mitigación: {r.mitigacion}</p>}
              </div>
              <Form method="post" className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="intent" value="risk-update" />
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="mitigacion" value={r.mitigacion} />
                <select name="estado" defaultValue={r.estado} aria-label={`Estado de ${riesgoCode(r.numero, r.tipo)}`} className={`${control} py-1`}>
                  {RIESGO_ESTADOS.map((s) => <option key={s}>{s}</option>)}
                </select>
                <button type="submit" disabled={busy} className={secondaryButton}>Actualizar</button>
              </Form>
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Nuevo riesgo o bloqueo</summary>
          <Form key={riesgos.length} method="post" className="mt-3 grid gap-2 md:grid-cols-2">
            <input type="hidden" name="intent" value="risk-create" />
            <select name="tipo" aria-label="Tipo" className={field}><option value="RIESGO">Riesgo</option><option value="BLOQUEO">Bloqueo</option></select>
            <ElementSelect name="elemento" label="Elemento afectado" options={elementos} />
            <textarea name="descripcion" required minLength={5} rows={2} maxLength={2000} placeholder="Descripción" aria-label="Descripción del riesgo" className={`${field} md:col-span-2`} />
            <select name="probabilidad" aria-label="Probabilidad" defaultValue="MEDIO" className={field}>{NIVELES.map((n) => <option key={n} value={n}>Probabilidad {n.toLowerCase()}</option>)}</select>
            <select name="impacto" aria-label="Impacto" defaultValue="MEDIO" className={field}>{NIVELES.map((n) => <option key={n} value={n}>Impacto {n.toLowerCase()}</option>)}</select>
            <input name="mitigacion" maxLength={2000} placeholder="Mitigación" aria-label="Mitigación" className={field} />
            <input name="responsable" maxLength={120} placeholder="Responsable" aria-label="Responsable del riesgo" className={field} />
            <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Registrar</button></div>
          </Form>
        </details>
      </Card>

      <Card title="Dependencias">
        <Notice intent="dep" />
        <ul className="grid gap-2 text-sm">
          {dependencias.length === 0 && <li className="text-[color:var(--text-secondary)]">Sin dependencias registradas.</li>}
          {dependencias.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[color:var(--background-default)] p-3">
              <span className={d.estado === 'RESUELTA' ? 'text-[color:var(--text-secondary)] line-through' : ''}>
                <Link className="underline" to={elementoPath(lang, d.tipoOrigen, d.origenId)}>{d.origen}</Link>
                {' '}{DEPENDENCIA_TIPOS.find(([v]) => v === d.tipo)?.[1] ?? d.tipo}{' '}
                <Link className="underline" to={elementoPath(lang, d.tipoDestino, d.destinoId)}>{d.destino}</Link>
              </span>
              {d.estado === 'ABIERTA' && (
                <Form method="post">
                  <input type="hidden" name="intent" value="dep-resolve" />
                  <input type="hidden" name="id" value={d.id} />
                  <button type="submit" disabled={busy} className={secondaryButton}>Resuelta</button>
                </Form>
              )}
            </li>
          ))}
        </ul>
        <details className="mt-4">
          <summary className="cursor-pointer font-semibold">Nueva dependencia</summary>
          <Form key={dependencias.length} method="post" className="mt-3 grid gap-2 md:grid-cols-3">
            <input type="hidden" name="intent" value="dep-create" />
            <ElementSelect name="origen" label="Este elemento…" options={elementos} />
            <select name="tipo" aria-label="Tipo de dependencia" className={field}>{DEPENDENCIA_TIPOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <ElementSelect name="destino" label="…este otro" options={elementos} />
            <input name="descripcion" maxLength={2000} placeholder="Descripción" aria-label="Descripción de la dependencia" className={`${field} md:col-span-3`} />
            <div className="md:col-span-3"><button type="submit" disabled={busy} className={primaryButton}>Registrar dependencia</button></div>
          </Form>
        </details>
      </Card>
    </PlatformShell>
  );
}
