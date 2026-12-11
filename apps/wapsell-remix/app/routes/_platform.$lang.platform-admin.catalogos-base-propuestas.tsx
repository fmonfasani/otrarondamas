import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { platformRequest } from '~/services/platform.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { proposalSummary, type BaseProposal } from '~/utils/base-proposals';

export const meta: MetaFunction = () => [{ title: 'Propuestas de negocios · Plataforma · Wapsell' }];

type Pending = BaseProposal & { Empresa: { nombre: string } };
type CatalogOption = { id: string; nombre: string; estado: string };

const PATH = '/platform-admin/catalogos-base-propuestas';

/**
 * F1e E5 (Owner 2026-12-11) — products the businesses propose for the base catalogs. Wapsell
 * approves one into a catalog (it becomes a base product, new version) or rejects it with a reason
 * the business sees. Prices never travel.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [pending, catalogs] = await Promise.all([
    platformRequest<Pending[]>(token, '/catalogos-base-propuestas'),
    platformRequest<CatalogOption[]>(token, '/catalogos-base'),
  ]);
  return { pending, catalogs };
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(String(form.get('id') ?? ''));
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) => data<ActionData>({ ok, message }, { status });
  try {
    if (form.get('intent') === 'approve') {
      const catalogoId = String(form.get('catalogoId') ?? '');
      if (!catalogoId) return answer(false, 'Elegí el catálogo donde va.');
      await apiRequest(token, `${PATH}/${id}/aprobar`, { method: 'POST', body: JSON.stringify({ catalogoId }) });
      return answer(true, 'Aprobada: ya es un producto del catálogo base.');
    }
    if (form.get('intent') === 'reject') {
      const motivo = String(form.get('motivo') ?? '').trim();
      if (motivo.length < 3) return answer(false, 'Escribí el motivo del rechazo: el negocio lo va a ver.');
      await apiRequest(token, `${PATH}/${id}/rechazar`, { method: 'POST', body: JSON.stringify({ motivo }) });
      return answer(true, 'Rechazada: el negocio ve el motivo.');
    }
    return answer(false, 'Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}

const field = 'rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2 text-sm';
const button = 'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';

export default function BaseCatalogProposals() {
  const { pending, catalogs } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  return (
    <PlatformShell title="Propuestas de negocios" subtitle="Productos que los negocios proponen para los catálogos base. Aprobalos en un catálogo o rechazalos con un motivo.">
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-[color:var(--status-success-strong)]' : 'text-[color:var(--status-danger-strong)]'}>
          {result.message}
        </p>
      )}
      {pending.length === 0 ? (
        <p className="text-[color:var(--text-secondary)]">No hay propuestas esperando revisión.</p>
      ) : (
        <ul className="grid gap-3">
          {pending.map((p) => (
            <li key={p.id} className="grid gap-3 rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4">
              <div>
                <p className="font-semibold">{proposalSummary(p.datos)}</p>
                <p className="text-sm text-[color:var(--text-secondary)]">
                  {p.Empresa.nombre} · categoría {p.datos.categoria}
                  {p.comentario ? ` · «${p.comentario}»` : ''}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Form method="post" className="flex items-center gap-2">
                  <input type="hidden" name="intent" value="approve" />
                  <input type="hidden" name="id" value={p.id} />
                  <select name="catalogoId" required className={field} aria-label="Catálogo donde va" defaultValue="">
                    <option value="" disabled>Elegí el catálogo…</option>
                    {catalogs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                        {c.estado === 'PUBLICADO' ? '' : ' (borrador)'}
                      </option>
                    ))}
                  </select>
                  <button type="submit" className={button} disabled={busy}>Aprobar</button>
                </Form>
                <Form method="post" className="flex items-center gap-2">
                  <input type="hidden" name="intent" value="reject" />
                  <input type="hidden" name="id" value={p.id} />
                  <input name="motivo" required minLength={3} maxLength={500} className={field} placeholder="Motivo del rechazo" aria-label="Motivo del rechazo" />
                  <button type="submit" className={button} disabled={busy}>Rechazar</button>
                </Form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </PlatformShell>
  );
}
