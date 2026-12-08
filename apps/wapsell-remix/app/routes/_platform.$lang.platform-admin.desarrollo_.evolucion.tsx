import { platformRequest } from '~/services/platform.server';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import { cicloEstadoOf, type DevCiclo, type DevPrograma } from '~/utils/desarrollo';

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
  const [ciclos, programas] = await Promise.all([
    platformRequest<DevCiclo[]>(token, '/desarrollo/ciclos'),
    platformRequest<DevPrograma[]>(token, '/desarrollo/programas'),
  ]);
  return data({ ciclos, programas });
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

export default function Evolucion() {
  const { ciclos, programas } = useLoaderData<typeof loader>();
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
          <Notice intent="cycle-move" /><Notice intent="cycle-edit" />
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
                  {c.cierreReal ? ` · cerrado ${dateInput(c.cierreReal)}` : ''} · {c._count?.DevProyectoCiclo ?? 0} proyectos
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
                {c.estado !== 'ARCHIVADO' && (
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
    </PlatformShell>
  );
}
