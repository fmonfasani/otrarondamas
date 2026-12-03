import {
  json,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from '@remix-run/node';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
} from '@remix-run/react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { platformRequest } from '~/utils/platform';
import { BASE_LABELS, permissionsFrom, type DesignCatalog } from '~/utils/roles-design';

export const meta: MetaFunction = () => [{ title: 'Roles del negocio · Plataforma · Wapsell' }];

/**
 * OR-B4-060 C3b (Owner 2026-12-03: «the Owner assigns, Wapsell designs») — the Wapsell team
 * designs a Business's roles. Nothing changes anyone's access until the switch-on.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const [catalog, business] = await Promise.all([
    platformRequest<DesignCatalog>(token, `/businesses/${id}/roles`),
    platformRequest<{ nombre: string }>(token, `/businesses/${id}`),
  ]);
  return json({ catalog, nombre: business.nombre });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent'));
  const base = `/platform-admin/businesses/${encodeURIComponent(params.id ?? '')}/roles`;
  const rolId = encodeURIComponent(String(form.get('rolId') ?? ''));
  try {
    if (intent === 'create') {
      await apiRequest(token, base, {
        method: 'POST',
        body: JSON.stringify({
          nombre: String(form.get('nombre') ?? '').trim(),
          base: String(form.get('base') ?? ''),
          copiarDe: String(form.get('copiarDe') ?? '') || undefined,
        }),
      });
      return json({ ok: true, rolId: null, message: 'Rol creado. Ajustá sus permisos abajo.' });
    }
    if (intent === 'update') {
      await apiRequest(token, `${base}/${rolId}`, {
        method: 'PUT',
        body: JSON.stringify({
          nombre: String(form.get('nombre') ?? '').trim() || undefined,
          permisos: permissionsFrom(form),
        }),
      });
      return json({ ok: true, rolId: form.get('rolId'), message: 'Permisos guardados.' });
    }
    if (intent === 'remove') {
      await apiRequest(token, `${base}/${rolId}/baja`, { method: 'POST' });
      return json({ ok: true, rolId: form.get('rolId'), message: 'Rol dado de baja.' });
    }
    return json({ ok: false, rolId: null, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) {
      return json(
        { ok: false, rolId: form.get('rolId'), message: error.message },
        { status: error.status },
      );
    }
    throw error;
  }
}

const card =
  'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5';
const input = 'rounded-xl border border-[color:var(--border-default)] px-3 py-2 text-sm';
const button =
  'rounded-full border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold hover:bg-[color:var(--background-default)]';

export default function BusinessRolesDesign() {
  const { catalog, nombre } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const { lang = 'es', id = '' } = useParams();
  const copyable = catalog.roles.filter((r) => !r.fijo && r.activo);
  return (
    <PlatformShell
      title={`Roles de ${nombre}`}
      subtitle="Lo diseña Wapsell; el Owner los asigna a su equipo"
    >
      <Link
        to={`/${lang}/platform-admin/negocios/${id}`}
        className="text-sm text-[color:var(--text-secondary)] underline"
      >
        ← Volver al negocio
      </Link>
      <p className="mt-4 rounded-xl bg-[color:var(--status-warning-bg)] p-4 text-sm">
        Los cambios se aplican con el encendido de los roles nuevos. Hasta entonces cada persona
        conserva lo que puede hacer con su rol de hoy, y la comparación en sombra muestra la
        diferencia planeada.
      </p>
      {result && !result.rolId && (
        <p role={result.ok ? 'status' : 'alert'} className="mt-4 text-sm font-medium">
          {result.message}
        </p>
      )}

      <section className={`${card} mt-6`} aria-labelledby="new-role">
        <h2 id="new-role" className="font-semibold">
          Rol nuevo
        </h2>
        <Form method="post" className="mt-3 flex flex-wrap items-end gap-3">
          <input type="hidden" name="intent" value="create" />
          <label className="grid gap-1 text-sm">
            Nombre
            <input
              name="nombre"
              required
              minLength={3}
              maxLength={60}
              className={input}
              placeholder="Cajero sábado"
            />
          </label>
          <label className="grid gap-1 text-sm">
            Se comporta como
            <select name="base" className={input} defaultValue="VENDEDOR">
              {catalog.bases.map((b) => (
                <option key={b} value={b}>
                  {BASE_LABELS[b] ?? b}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Copiar permisos de
            <select name="copiarDe" className={input} defaultValue="">
              <option value="">Ninguno (empieza vacío)</option>
              {copyable.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </label>
          <button className={button} disabled={busy}>
            Crear rol
          </button>
        </Form>
      </section>

      <ul className="mt-6 grid gap-4">
        {catalog.roles.map((rol) => {
          const held = new Set(rol.permisos);
          const editable = !rol.fijo && rol.activo;
          return (
            <li key={rol.id} className={card}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{rol.nombre}</b>
                <span className="text-xs text-[color:var(--text-secondary)]">
                  {rol.fijo ? 'Fijo (Owner)' : rol.plantilla ? 'Plantilla' : 'Diseñado a pedido'}
                  {' · '}
                  {BASE_LABELS[rol.base] ?? rol.base}
                  {rol.activo ? '' : ' · dado de baja'}
                  {` · ${rol.permisos.length} permisos`}
                </span>
              </div>
              {result && result.rolId === rol.id && (
                <p role={result.ok ? 'status' : 'alert'} className="mt-2 text-sm font-medium">
                  {result.message}
                </p>
              )}
              {editable ? (
                <>
                  <Form method="post" className="mt-4 grid gap-4">
                    <input type="hidden" name="intent" value="update" />
                    <input type="hidden" name="rolId" value={rol.id} />
                    <label className="grid gap-1 text-sm sm:max-w-xs">
                      Nombre
                      <input
                        name="nombre"
                        defaultValue={rol.nombre}
                        minLength={3}
                        maxLength={60}
                        className={input}
                      />
                    </label>
                    {catalog.areas.map((area) => (
                      <fieldset key={area.id} className="grid gap-2">
                        <legend className="text-sm font-semibold">{area.nombre}</legend>
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                          {area.permisos.map((p) => (
                            <label key={p.codigo} className="flex items-center gap-2 text-sm">
                              <input
                                type="checkbox"
                                name="permiso"
                                value={p.codigo}
                                defaultChecked={held.has(p.codigo)}
                              />
                              {p.nombre}
                            </label>
                          ))}
                        </div>
                      </fieldset>
                    ))}
                    <div>
                      <button className={button} disabled={busy}>
                        Guardar permisos
                      </button>
                    </div>
                  </Form>
                  {!rol.plantilla && (
                    <Form method="post" className="mt-3">
                      <input type="hidden" name="intent" value="remove" />
                      <input type="hidden" name="rolId" value={rol.id} />
                      <button className={button} disabled={busy}>
                        Dar de baja este rol
                      </button>
                    </Form>
                  )}
                </>
              ) : (
                <p className="mt-2 text-sm text-[color:var(--text-secondary)]">
                  {rol.fijo
                    ? 'El rol del Owner tiene todo y no se edita.'
                    : 'Dado de baja: queda en el historial.'}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </PlatformShell>
  );
}
