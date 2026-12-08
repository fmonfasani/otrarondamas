import { platformRequest } from '~/services/platform.server';
import {
  data,
  type ActionFunctionArgs,
  type LinksFunction,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useFetcher, useLoaderData, useNavigation, useParams } from 'react-router';
import diagramCss from 'bpmn-js/dist/assets/diagram-js.css?url';
import bpmnCss from 'bpmn-js/dist/assets/bpmn-js.css?url';
import bpmnFontCss from 'bpmn-js/dist/assets/bpmn-font/css/bpmn-embedded.css?url';
import { BpmnModeler, EMPTY_BPMN } from '~/components/platform/BpmnModeler';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, Tag, control, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import { formatDateTime } from '~/utils/format';
import {
  PROCESO_MADUREZ,
  componenteMadurezOf,
  procesoMadurezOf,
  proyectoCode,
  proyectoEstadoOf,
  type DevComponenteRow,
} from '~/utils/desarrollo';

interface ProcesoCanvas {
  id: string;
  codigo: string;
  nombre: string;
  dominio: string;
  objetivo: string;
  eventoInicio: string;
  actores: string;
  modulos: string;
  madurez: string;
  responsable: string | null;
  versiones: Array<{ id: string; version: number; tipo: string; hash: string; notas: string; autorNombre: string; createdAt: string }>;
  componentes: Array<{ id: string; codigo: string; nombre: string; capa: string; madurez: string }>;
  proyectos: Array<{ id: string; numero: number; nombre: string; estado: string }>;
}

export const meta: MetaFunction<typeof loader> = ({ loaderData: d }) => [
  { title: d ? `${d.proceso.codigo} · Procesos · Wapsell` : 'Proceso · Wapsell' },
];

/** bpmn-js styles, only on this page (corte 7). */
export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: diagramCss },
  { rel: 'stylesheet', href: bpmnCss },
  { rel: 'stylesheet', href: bpmnFontCss },
];

/** A BPMN file over this size is refused here and in the API (default JSON limit is 100 kB). */
const BPMN_MAX = 95_000;

/** Into or out of the modeler, keeping the version in view. */
function modelerLink(editing: boolean, version?: string) {
  const q = new URLSearchParams();
  if (!editing) q.set('editar', '1');
  if (version) q.set('version', version);
  return `?${q.toString()}`;
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** GESTION-DESARROLLO-SPEC v0.1 §7-§8 — one process: its data, BPMN versions and components. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = params.id ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Response('Proceso no encontrado', { status: 404 });
  const [proceso, componentes] = await Promise.all([
    platformRequest<ProcesoCanvas>(token, `/desarrollo/procesos/${id}`),
    platformRequest<DevComponenteRow[]>(token, '/desarrollo/componentes'),
  ]);
  // Corte 7: the diagram shown is the version in the link (?version=), or the latest one.
  const search = new URL(request.url).searchParams;
  const wanted = proceso.versiones.find((v) => v.id === search.get('version')) ?? proceso.versiones[0];
  const modelo = wanted
    ? await platformRequest<{ id: string; version: number; tipo: string; bpmnXml: string }>(token, `/desarrollo/versiones/${wanted.id}`)
    : null;
  return data({
    proceso,
    componentes: componentes.map((c) => ({ id: c.id, codigo: c.codigo, nombre: c.nombre })),
    modelo: modelo && { id: modelo.id, version: modelo.version, tipo: modelo.tipo, xml: modelo.bpmnXml },
    editar: search.get('editar') === '1',
  });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const send = (path: string, method: string, body?: object) =>
    apiRequest(token, `/platform-admin/desarrollo${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const ok = (message: string) => data({ intent, ok: true, message });
  try {
    switch (intent) {
      case 'edit':
        await send(`/procesos/${id}`, 'PATCH', {
          nombre: text('nombre'),
          dominio: text('dominio'),
          objetivo: text('objetivo'),
          eventoInicio: text('eventoInicio'),
          actores: text('actores'),
          modulos: text('modulos'),
          madurez: text('madurez'),
          responsable: text('responsable'),
        });
        return ok('Cambios guardados.');
      case 'version': {
        const file = form.get('archivo');
        const fromFile = file instanceof File && file.size > 0 ? await file.text() : '';
        const xml = fromFile || text('bpmnXml');
        if (!xml) return data({ intent, ok: false, message: 'Subí un archivo .bpmn o pegá el XML.' }, { status: 400 });
        if (xml.length > BPMN_MAX) {
          return data({ intent, ok: false, message: 'El BPMN supera los 95.000 caracteres.' }, { status: 400 });
        }
        await send(`/procesos/${id}/versiones`, 'POST', { tipo: text('tipo'), bpmnXml: xml, notas: text('notas') || undefined });
        return ok('Versión guardada.');
      }
      case 'link':
        await send(`/procesos/${id}/componentes/${encodeURIComponent(text('componenteId'))}`, 'PUT', {});
        return ok('Componente vinculado.');
      case 'unlink':
        await send(`/procesos/${id}/componentes/${encodeURIComponent(text('componenteId'))}`, 'DELETE');
        return ok('Componente desvinculado.');
      default:
        return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

function Notice({ intents }: Readonly<{ intents: string[] }>) {
  const result = useActionData<typeof action>();
  if (!result || !intents.includes(result.intent)) return null;
  return <p role={result.ok ? 'status' : 'alert'} className="mt-3 text-sm font-medium">{result.message}</p>;
}

export default function ProcesoCanvasPage() {
  const { proceso, componentes, modelo, editar } = useLoaderData<typeof loader>();
  const saver = useFetcher<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();
  const base = `/${lang}/platform-admin/desarrollo`;
  const linked = new Set(proceso.componentes.map((c) => c.id));

  return (
    <PlatformShell title={`${proceso.codigo} · ${proceso.nombre}`} subtitle="Proceso de negocio">
      <DevNav />
      <p><Link to={`${base}/procesos`} className="text-sm underline">← Volver a los procesos</Link></p>
      <section className="flex flex-wrap items-center gap-2 rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <EstadoPill estado={proceso.madurez} of={procesoMadurezOf} />
        {proceso.dominio && <Tag>{proceso.dominio}</Tag>}
        <Tag>{plural(proceso.versiones.length, 'versión BPMN', 'versiones BPMN')}</Tag>
        <Tag>{plural(proceso.componentes.length, 'componente', 'componentes')}</Tag>
      </section>

      <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="grid gap-6">
          <Card title={editar ? 'Modelador BPMN' : 'Diagrama'}>
            {modelo || editar ? (
              <>
                <p className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {modelo ? `v${modelo.version} · ${modelo.tipo === 'ASIS' ? 'AS-IS' : 'TO-BE'}` : 'Diagrama nuevo'}
                    {editar && ' · editando: al guardar se crea una versión nueva'}
                  </span>
                  <Link className={secondaryButton} to={modelerLink(editar, modelo?.id)}>
                    {editar ? 'Salir del modelador' : 'Editar en el modelador'}
                  </Link>
                </p>
                {editar ? (
                  <>
                    <div className="mb-2 flex flex-wrap gap-2 text-sm">
                      <select id="modelo-tipo" aria-label="Tipo de la versión nueva" className={control} defaultValue={modelo?.tipo ?? 'ASIS'}>
                        <option value="ASIS">Guardar como AS-IS</option>
                        <option value="TOBE">Guardar como TO-BE</option>
                      </select>
                      <input id="modelo-notas" aria-label="Notas de la versión nueva" maxLength={2000} placeholder="Notas de la versión" className={control} />
                    </div>
                    <BpmnModeler
                      xml={modelo?.xml ?? EMPTY_BPMN}
                      saving={saver.state !== 'idle'}
                      onSave={(xml) => {
                        const tipo = (document.getElementById('modelo-tipo') as HTMLSelectElement | null)?.value ?? 'ASIS';
                        const notas = (document.getElementById('modelo-notas') as HTMLInputElement | null)?.value ?? '';
                        saver.submit({ intent: 'version', tipo, notas, bpmnXml: xml }, { method: 'post' });
                      }}
                    />
                    {saver.data && (
                      <p role={saver.data.ok ? 'status' : 'alert'} className="mt-2 text-sm font-medium">{saver.data.message}</p>
                    )}
                  </>
                ) : (
                  modelo && <BpmnModeler xml={modelo.xml} readOnly />
                )}
              </>
            ) : (
              <p className="text-sm text-[color:var(--text-secondary)]">
                Sin modelo todavía. <Link className="underline" to="?editar=1">Dibujalo en el modelador</Link> o subí un archivo .bpmn.
              </p>
            )}
          </Card>

          <Card title="Modelos BPMN 2.0">
            {proceso.versiones.length === 0 && <p className="text-sm text-[color:var(--text-secondary)]">Todavía no hay un modelo. Subí el archivo .bpmn.</p>}
            <ul className="grid gap-2 text-sm">
              {proceso.versiones.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[color:var(--background-default)] p-3">
                  <span>
                    <b>v{v.version}</b> · {v.tipo === 'ASIS' ? 'AS-IS' : 'TO-BE'} · {v.autorNombre} · {formatDateTime(v.createdAt)}
                    {v.notas ? ` · ${v.notas}` : ''}
                    <span className="ml-2 font-mono text-xs text-[color:var(--text-secondary)]">{v.hash}</span>
                  </span>
                  <span className="flex gap-2">
                    <Link className={secondaryButton} to={`?version=${v.id}`}>Ver</Link>
                    <a className={secondaryButton} href={`${base}/versiones/${v.id}`} download>Descargar .bpmn</a>
                  </span>
                </li>
              ))}
            </ul>
            <Form key={proceso.versiones.length} method="post" encType="multipart/form-data" className="mt-4 grid gap-2">
              <input type="hidden" name="intent" value="version" />
              <div className="flex flex-wrap gap-2">
                <select name="tipo" aria-label="Tipo de modelo" className={control}><option value="ASIS">AS-IS (cómo funciona hoy)</option><option value="TOBE">TO-BE (cómo debería funcionar)</option></select>
                <input type="file" name="archivo" accept=".bpmn,.xml,application/xml,text/xml" aria-label="Archivo BPMN" className={control} />
              </div>
              <textarea name="bpmnXml" rows={3} maxLength={BPMN_MAX} placeholder="…o pegá el XML BPMN 2.0 acá" aria-label="XML BPMN" className={`${field} font-mono text-xs`} />
              <input name="notas" maxLength={2000} placeholder="Notas de la versión" aria-label="Notas de la versión" className={field} />
              <div><button type="submit" disabled={busy} className={primaryButton}>Guardar versión</button></div>
              <p className="text-xs text-[color:var(--text-secondary)]">Cada subida es una versión nueva: las anteriores no se modifican.</p>
            </Form>
            <Notice intents={['version']} />
          </Card>

          <Card title="Datos del proceso">
            <Form method="post" className="grid gap-3 md:grid-cols-2">
              <input type="hidden" name="intent" value="edit" />
              <label className="grid gap-1 text-sm md:col-span-2">Nombre<input name="nombre" required minLength={3} maxLength={160} defaultValue={proceso.nombre} className={field} /></label>
              <label className="grid gap-1 text-sm">Dominio<input name="dominio" maxLength={120} defaultValue={proceso.dominio} className={field} /></label>
              <label className="grid gap-1 text-sm">Madurez
                <select name="madurez" defaultValue={proceso.madurez} className={field}>{PROCESO_MADUREZ.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select>
              </label>
              <label className="grid gap-1 text-sm md:col-span-2">Objetivo<textarea name="objetivo" rows={2} maxLength={2000} defaultValue={proceso.objetivo} className={field} /></label>
              <label className="grid gap-1 text-sm">Evento de inicio<input name="eventoInicio" maxLength={500} defaultValue={proceso.eventoInicio} className={field} /></label>
              <label className="grid gap-1 text-sm">Actores<input name="actores" maxLength={500} defaultValue={proceso.actores} className={field} /></label>
              <label className="grid gap-1 text-sm">Módulos ERP<input name="modulos" maxLength={500} defaultValue={proceso.modulos} className={field} /></label>
              <label className="grid gap-1 text-sm">Responsable<input name="responsable" maxLength={120} defaultValue={proceso.responsable ?? ''} className={field} /></label>
              <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Guardar</button></div>
            </Form>
            <Notice intents={['edit']} />
          </Card>
        </div>

        <div className="grid content-start gap-6">
          <Card title="Componentes que lo soportan">
            <ul className="grid gap-2 text-sm">
              {proceso.componentes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span><b>{c.codigo}</b> · {c.nombre} <EstadoPill estado={c.madurez} of={componenteMadurezOf} /></span>
                  <Form method="post">
                    <input type="hidden" name="intent" value="unlink" />
                    <input type="hidden" name="componenteId" value={c.id} />
                    <button type="submit" disabled={busy} className="text-xs underline">Quitar</button>
                  </Form>
                </li>
              ))}
              {proceso.componentes.length === 0 && <li className="text-[color:var(--text-secondary)]">Sin componentes vinculados.</li>}
            </ul>
            <Form method="post" className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="intent" value="link" />
              <select name="componenteId" required aria-label="Componente" className={control} defaultValue="">
                <option value="" disabled>Vincular componente…</option>
                {componentes.filter((c) => !linked.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.codigo} · {c.nombre}</option>)}
              </select>
              <button type="submit" disabled={busy} className={secondaryButton}>Vincular</button>
            </Form>
            <Notice intents={['link', 'unlink']} />
          </Card>

          <Card title="Proyectos que lo mejoran">
            <ul className="grid gap-2 text-sm">
              {proceso.proyectos.map((p) => (
                <li key={p.id}>
                  <Link className="hover:underline" to={`${base}/proyectos/${p.id}`}>{proyectoCode(p.numero)} · {p.nombre}</Link>{' '}
                  <EstadoPill estado={p.estado} of={proyectoEstadoOf} />
                </li>
              ))}
              {proceso.proyectos.length === 0 && <li className="text-[color:var(--text-secondary)]">Se vinculan desde el Canvas de cada proyecto.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </PlatformShell>
  );
}
