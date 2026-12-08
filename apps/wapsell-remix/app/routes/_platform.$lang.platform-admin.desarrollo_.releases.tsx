import { platformRequest } from '~/services/platform.server';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { Card, DevNav, EstadoPill, Tag, control, field, primaryButton, secondaryButton } from '~/components/platform/DevParts';
import { formatDateTime } from '~/utils/format';
import { estadoOf, ticketCode, type DevCiclo, type DevReleaseRow, type DevTicket } from '~/utils/desarrollo';

export const meta: MetaFunction = () => [{ title: 'Releases · Gestión de Desarrollo · Wapsell' }];

const RELEASE_TONE = (value: string) =>
  value === 'PUBLICADA' ? { label: 'Publicada', tone: 'success' } : { label: 'Planificada', tone: 'info' };

/** GESTION-DESARROLLO-SPEC v0.1 §3.7, corte 6 — software releases, apart from evolution cycles. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [releases, ciclos, tickets] = await Promise.all([
    platformRequest<DevReleaseRow[]>(token, '/desarrollo/releases'),
    platformRequest<DevCiclo[]>(token, '/desarrollo/ciclos'),
    platformRequest<DevTicket[]>(token, '/desarrollo/tickets'),
  ]);
  return data({
    releases,
    ciclos: ciclos.filter((c) => c.estado !== 'ARCHIVADO').map((c) => ({ id: c.id, numero: c.numero, nombre: c.nombre })),
    tickets: tickets
      .filter((t) => ['RESUELTO', 'CERRADO', 'EN_PRUEBAS', 'EN_REVISION'].includes(t.estado))
      .map((t) => ({ id: t.id, numero: t.numero, titulo: t.titulo })),
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const id = encodeURIComponent(text('id'));
  const send = (path: string, method: string, body?: object) =>
    apiRequest(token, `/platform-admin/desarrollo${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const ok = (message: string) => data({ intent, ok: true, message });
  try {
    switch (intent) {
      case 'create':
        await send('/releases', 'POST', {
          version: text('version'),
          nombre: text('nombre') || undefined,
          cicloId: text('cicloId') || undefined,
          notas: text('notas') || undefined,
        });
        return ok('Release creada.');
      case 'edit':
        await send(`/releases/${id}`, 'PATCH', {
          nombre: text('nombre'),
          cicloId: text('cicloId'),
          commit: text('commit'),
          pr: text('pr'),
          deploy: text('deploy'),
          notas: text('notas'),
        });
        return ok('Release guardada.');
      case 'publish':
        await send(`/releases/${id}/publicar`, 'POST', {});
        return ok('Release publicada.');
      case 'link-ticket':
        await send(`/releases/${id}/vinculos`, 'PUT', { tipo: 'TICKET', id: text('ticketId') });
        return ok('Ticket incluido.');
      case 'unlink-ticket':
        await send(`/releases/${id}/vinculos`, 'DELETE', { tipo: 'TICKET', id: text('ticketId') });
        return ok('Ticket quitado.');
      default:
        return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function Releases() {
  const { releases, ciclos, tickets } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es' } = useParams();

  return (
    <PlatformShell title="Gestión de Desarrollo" subtitle="Releases: versiones del software, separadas de los ciclos de evolución">
      <DevNav />
      {result && <p role={result.ok ? 'status' : 'alert'} className="text-sm font-medium">{result.message}</p>}
      {releases.length === 0 && <p className="text-sm text-[color:var(--text-secondary)]">Todavía no hay releases.</p>}
      {releases.map((r) => {
        const open = r.estado === 'PLANIFICADA';
        const included = new Set(r.tickets.map((t) => t.id));
        return (
          <Card key={r.id} title={[r.version, r.nombre].filter(Boolean).join(' · ')}>
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <EstadoPill estado={r.estado} of={RELEASE_TONE} />
              {r.ciclo && <Tag>Ciclo {r.ciclo.numero} · {r.ciclo.nombre}</Tag>}
              {r.commit && <Tag><span className="font-mono">{r.commit}</span></Tag>}
              {r.deploy && <Tag>Deploy {r.deploy}</Tag>}
              {r.publicadaAt && <span className="text-xs text-[color:var(--text-secondary)]">Publicada {formatDateTime(r.publicadaAt)}</span>}
            </p>
            {r.notas && <p className="mt-2 whitespace-pre-line text-sm">{r.notas}</p>}
            <ul className="mt-3 grid gap-1 text-sm">
              {r.tickets.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-2">
                  <Link className="hover:underline" to={`/${lang}/platform-admin/desarrollo/${t.id}`}>{t.codigo} · {t.titulo}</Link>
                  <EstadoPill estado={t.estado} of={estadoOf} />
                  {open && (
                    <Form method="post">
                      <input type="hidden" name="intent" value="unlink-ticket" />
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="ticketId" value={t.id} />
                      <button type="submit" disabled={busy} className="text-xs underline">Quitar</button>
                    </Form>
                  )}
                </li>
              ))}
              {r.tickets.length === 0 && <li className="text-[color:var(--text-secondary)]">Sin tickets incluidos.</li>}
            </ul>
            {open && (
              <div className="mt-4 grid gap-3">
                <Form method="post" className="flex flex-wrap gap-2">
                  <input type="hidden" name="intent" value="link-ticket" />
                  <input type="hidden" name="id" value={r.id} />
                  <select name="ticketId" required aria-label={`Ticket para ${r.version}`} className={control} defaultValue="">
                    <option value="" disabled>Incluir ticket resuelto o en revisión…</option>
                    {tickets.filter((t) => !included.has(t.id)).map((t) => <option key={t.id} value={t.id}>{ticketCode(t.numero)} · {t.titulo}</option>)}
                  </select>
                  <button type="submit" disabled={busy} className={secondaryButton}>Incluir</button>
                </Form>
                <Form method="post" className="grid gap-2 md:grid-cols-2">
                  <input type="hidden" name="intent" value="edit" />
                  <input type="hidden" name="id" value={r.id} />
                  <input name="nombre" maxLength={120} defaultValue={r.nombre} placeholder="Nombre" aria-label={`Nombre de ${r.version}`} className={field} />
                  <select name="cicloId" defaultValue={r.cicloId ?? ''} aria-label={`Ciclo de ${r.version}`} className={field}>
                    <option value="">Sin ciclo</option>
                    {ciclos.map((c) => <option key={c.id} value={c.id}>Ciclo {c.numero} · {c.nombre}</option>)}
                  </select>
                  <input name="commit" maxLength={40} defaultValue={r.commit ?? ''} placeholder="Commit (SHA)" aria-label={`Commit de ${r.version}`} className={`${field} font-mono`} />
                  <input name="pr" maxLength={300} defaultValue={r.pr ?? ''} placeholder="PR (ej. #407)" aria-label={`PR de ${r.version}`} className={field} />
                  <input name="deploy" maxLength={300} defaultValue={r.deploy ?? ''} placeholder="Deploy (ej. #292)" aria-label={`Deploy de ${r.version}`} className={field} />
                  <textarea name="notas" rows={2} maxLength={4000} defaultValue={r.notas} placeholder="Notas de la versión" aria-label={`Notas de ${r.version}`} className={field} />
                  <div className="flex flex-wrap gap-2 md:col-span-2">
                    <button type="submit" disabled={busy} className={secondaryButton}>Guardar</button>
                  </div>
                </Form>
                <Form method="post">
                  <input type="hidden" name="intent" value="publish" />
                  <input type="hidden" name="id" value={r.id} />
                  <button type="submit" disabled={busy} className={primaryButton}>Publicar {r.version}</button>
                  <span className="ml-2 text-xs text-[color:var(--text-secondary)]">Necesita el commit; una vez publicada no cambia.</span>
                </Form>
              </div>
            )}
          </Card>
        );
      })}
      <details className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <summary className="cursor-pointer font-semibold">Nueva release</summary>
        <Form key={releases.length} method="post" className="mt-4 grid gap-3 md:grid-cols-2">
          <input type="hidden" name="intent" value="create" />
          <label className="grid gap-1 text-sm">Versión<input name="version" required pattern="[0-9A-Za-z][0-9A-Za-z.+\-]{0,31}" placeholder="2026.12.1" className={field} /></label>
          <label className="grid gap-1 text-sm">Nombre<input name="nombre" maxLength={120} className={field} /></label>
          <label className="grid gap-1 text-sm">Ciclo
            <select name="cicloId" className={field}>
              <option value="">Sin ciclo</option>
              {ciclos.map((c) => <option key={c.id} value={c.id}>Ciclo {c.numero} · {c.nombre}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm md:col-span-2">Notas<textarea name="notas" rows={2} maxLength={4000} className={field} /></label>
          <div className="md:col-span-2"><button type="submit" disabled={busy} className={primaryButton}>Crear release</button></div>
        </Form>
      </details>
    </PlatformShell>
  );
}
