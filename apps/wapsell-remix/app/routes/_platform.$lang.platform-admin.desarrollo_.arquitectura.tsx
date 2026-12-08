import { platformRequest } from '~/services/platform.server';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, TonePill, control, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import {
  COMPONENTE_CAPAS,
  COMPONENTE_MADUREZ,
  DEUDA_ESTADOS,
  NIVELES,
  componenteMadurezOf,
  type DevComponenteRow,
} from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Arquitectura · Gestión de Desarrollo · Wapsell' }];

interface Matriz {
  procesos: Array<{ id: string; codigo: string; nombre: string; componentes: string[] }>;
  componentes: Array<{ id: string; codigo: string; nombre: string; capa: string }>;
}

/** GESTION-DESARROLLO-SPEC v0.1 §8 — components by layer, maturity, technical debt, dependencies, matrix. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [componentes, matriz] = await Promise.all([
    platformRequest<DevComponenteRow[]>(token, '/desarrollo/componentes'),
    platformRequest<Matriz>(token, '/desarrollo/arquitectura/matriz'),
  ]);
  return data({ componentes, matriz });
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const send = (path: string, method: string, body?: object) =>
    apiRequest(token, `/platform-admin/desarrollo${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const ok = (message: string) => data({ intent, ok: true, message });
  const id = encodeURIComponent(text('id'));
  try {
    switch (intent) {
      case 'create':
        await send('/componentes', 'POST', {
          codigo: text('codigo').toUpperCase(),
          nombre: text('nombre'),
          capa: text('capa'),
          madurez: text('madurez') || undefined,
          descripcion: text('descripcion') || undefined,
        });
        return ok('Componente creado.');
      case 'madurez':
        await send(`/componentes/${id}`, 'PATCH', { madurez: text('madurez') });
        return ok('Madurez actualizada.');
      case 'deuda':
        await send(`/componentes/${id}/deuda`, 'POST', { descripcion: text('descripcion'), impacto: text('impacto') });
        return ok('Deuda técnica registrada.');
      case 'deuda-estado':
        await send(`/deuda/${id}`, 'PATCH', { estado: text('estado') });
        return ok('Deuda actualizada.');
      case 'depende':
        await send(`/componentes/${id}/dependencias/${encodeURIComponent(text('destinoId'))}`, 'PUT', {});
        return ok('Dependencia registrada.');
      default:
        return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

const IMPACT_TONE: Record<string, string> = { ALTO: 'danger', MEDIO: 'warning', BAJO: 'info' };
const impactTone = (impacto: string) => IMPACT_TONE[impacto] ?? 'info';

export default function Arquitectura() {
  const { componentes, matriz } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const deudaAbierta = componentes.reduce((n, c) => n + c.deuda.filter((d) => d.estado !== 'SALDADA').length, 0);
  const criticos = componentes.filter((c) => c.madurez === 'INEXISTENTE' || c.madurez === 'INICIAL').length;

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Arquitectura: capas, componentes, madurez, deuda técnica y dependencias">
      <DevNav />
      <p className="text-sm text-[color:var(--text-secondary)]">
        {componentes.length} componentes · {criticos} inexistentes o iniciales · {deudaAbierta} deudas técnicas abiertas
      </p>
      {result && <p role={result.ok ? 'status' : 'alert'} className="text-sm font-medium">{result.message}</p>}

      {COMPONENTE_CAPAS.filter(([capa]) => componentes.some((c) => c.capa === capa)).map(([capa, label]) => (
        <Card key={capa} title={label}>
          <ul className="grid gap-3">
            {componentes.filter((c) => c.capa === capa).map((c) => (
              <li key={c.id} className="rounded-xl border border-[color:var(--border-default)] p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p><b>{c.codigo}</b> · {c.nombre} <span className="text-[color:var(--text-secondary)]">· {c.procesos} procesos</span></p>
                  <Form method="post" className="flex items-center gap-2">
                    <input type="hidden" name="intent" value="madurez" />
                    <input type="hidden" name="id" value={c.id} />
                    <EstadoPill estado={c.madurez} of={componenteMadurezOf} />
                    <select name="madurez" defaultValue={c.madurez} aria-label={`Madurez de ${c.codigo}`} className={`${control} py-1`}>
                      {COMPONENTE_MADUREZ.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                    <button type="submit" disabled={busy} className={secondaryButton}>Actualizar</button>
                  </Form>
                </div>
                {c.modulos && <p className="mt-1 font-mono text-xs text-[color:var(--text-secondary)]">{c.modulos}</p>}
                {c.dependeDe.length > 0 && (
                  <p className="mt-2 text-xs">Depende de: {c.dependeDe.map((d) => d.codigo).join(', ')}</p>
                )}
                {c.deuda.length > 0 && (
                  <ul className="mt-2 grid gap-1">
                    {c.deuda.map((d) => (
                      <li key={d.id} className="flex flex-wrap items-center gap-2 text-xs">
                        <TonePill tone={impactTone(d.impacto)}>{d.impacto}</TonePill>
                        <span className={d.estado === 'SALDADA' ? 'line-through' : ''}>{d.descripcion}</span>
                        <Form method="post" className="flex items-center gap-1">
                          <input type="hidden" name="intent" value="deuda-estado" />
                          <input type="hidden" name="id" value={d.id} />
                          <select name="estado" defaultValue={d.estado} aria-label={`Estado de la deuda ${d.descripcion}`} className={`${control} py-0.5 text-xs`}>
                            {DEUDA_ESTADOS.map((s) => <option key={s}>{s}</option>)}
                          </select>
                          <button type="submit" disabled={busy} className="underline">ok</button>
                        </Form>
                      </li>
                    ))}
                  </ul>
                )}
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs underline">Agregar deuda técnica o dependencia</summary>
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    <Form method="post" className="grid gap-2">
                      <input type="hidden" name="intent" value="deuda" />
                      <input type="hidden" name="id" value={c.id} />
                      <input name="descripcion" required minLength={5} maxLength={2000} placeholder="Deuda técnica" aria-label={`Deuda de ${c.codigo}`} className={field} />
                      <select name="impacto" aria-label={`Impacto de la deuda de ${c.codigo}`} className={field}>{NIVELES.map((n) => <option key={n} value={n}>Impacto {n.toLowerCase()}</option>)}</select>
                      <div><button type="submit" disabled={busy} className={secondaryButton}>Registrar deuda</button></div>
                    </Form>
                    <Form method="post" className="grid content-start gap-2">
                      <input type="hidden" name="intent" value="depende" />
                      <input type="hidden" name="id" value={c.id} />
                      <select name="destinoId" required aria-label={`${c.codigo} depende de`} className={field} defaultValue="">
                        <option value="" disabled>Depende de…</option>
                        {componentes.filter((o) => o.id !== c.id).map((o) => <option key={o.id} value={o.id}>{o.codigo} · {o.nombre}</option>)}
                      </select>
                      <div><button type="submit" disabled={busy} className={secondaryButton}>Registrar dependencia</button></div>
                    </Form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      ))}

      <Card title="Matriz procesos × componentes">
        <div className="overflow-x-auto">
          <table className="text-xs">
            <thead>
              <tr>
                <th className="p-2 text-left">Proceso</th>
                {matriz.componentes.map((c) => (
                  <th key={c.id} className="p-2" title={c.nombre}><span className="whitespace-nowrap">{c.codigo}</span></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matriz.procesos.map((p) => (
                <tr key={p.id} className="border-t border-[color:var(--border-default)]">
                  <td className="whitespace-nowrap p-2">
                    <Link className="hover:underline" to={`/${lang}/platform-admin/desarrollo/procesos/${p.id}`}>{p.codigo} · {p.nombre}</Link>
                  </td>
                  {matriz.componentes.map((c) => (
                    <td key={c.id} className="p-2 text-center" aria-label={p.componentes.includes(c.id) ? `${p.codigo} usa ${c.codigo}` : undefined}>
                      {p.componentes.includes(c.id) ? '●' : ''}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-[color:var(--text-secondary)]">Los vínculos se editan desde el Canvas de cada proceso.</p>
      </Card>

      <details className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <summary className="cursor-pointer font-semibold">Nuevo componente</summary>
        <Form key={componentes.length} method="post" className="mt-4 grid gap-3 md:grid-cols-2">
          <input type="hidden" name="intent" value="create" />
          <label className="grid gap-1 text-sm">Código<input name="codigo" required pattern="[A-Za-z0-9-]{2,20}" placeholder="CMP-13" className={field} /></label>
          <label className="grid gap-1 text-sm">Nombre<input name="nombre" required minLength={3} maxLength={160} className={field} /></label>
          <label className="grid gap-1 text-sm">Capa
            <select name="capa" className={field}>{COMPONENTE_CAPAS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Madurez
            <select name="madurez" defaultValue="INICIAL" className={field}>{COMPONENTE_MADUREZ.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm md:col-span-2">Descripción<textarea name="descripcion" rows={2} maxLength={2000} className={field} /></label>
          <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Crear componente</button></div>
        </Form>
      </details>
    </PlatformShell>
  );
}
