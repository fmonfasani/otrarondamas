import {
  Form,
  Link,
  data,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { MailLabelChip } from '~/components/platform/MailLabelChip';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import {
  LABEL_COLORS,
  filterText,
  formText,
  type MailFilterRule,
  type MailLabel,
  type Mailbox,
} from '~/utils/platform-mail';

export const meta: MetaFunction = () => [
  { title: 'Etiquetas y filtros · Correo · Plataforma · Wapsell' },
];
export { mergeRouteHeaders as headers } from '~/utils/route-headers.server';

/**
 * SSD-MAIL-001 v0.10 — the administrator's labels (one set for all their mailboxes, D-MAIL-17 A)
 * and filters: what to do with a mail when it arrives (D-MAIL-18).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [{ etiquetas }, { filtros }, { buzones }] = await Promise.all([
    platformRequest<{ etiquetas: MailLabel[] }>(token, '/correo/etiquetas'),
    platformRequest<{ filtros: MailFilterRule[] }>(token, '/correo/filtros'),
    platformRequest<{ buzones: Mailbox[] }>(token, '/correo/buzones'),
  ]);
  return data(
    { etiquetas, filtros, buzones },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

/** The body of a new filter, from the form. */
function filterBody(form: FormData) {
  return {
    campo: formText(form, 'campo'),
    contiene: formText(form, 'contiene').trim(),
    ...(formText(form, 'buzonId') ? { buzonId: formText(form, 'buzonId') } : {}),
    ...(formText(form, 'etiquetaId') ? { etiquetaId: formText(form, 'etiquetaId') } : {}),
    archivar: form.get('archivar') === 'on',
    marcarLeido: form.get('marcarLeido') === 'on',
    papelera: form.get('papelera') === 'on',
  };
}

const API = '/platform-admin/correo';

async function run(token: string, form: FormData): Promise<string> {
  const id = encodeURIComponent(formText(form, 'id'));
  switch (formText(form, 'intent')) {
    case 'crear-etiqueta': {
      const body = { nombre: formText(form, 'nombre').trim(), color: formText(form, 'color') };
      await apiRequest(token, `${API}/etiquetas`, { method: 'POST', body: JSON.stringify(body) });
      return 'Listo, creamos la etiqueta.';
    }
    case 'cambiar-etiqueta': {
      const body = { nombre: formText(form, 'nombre').trim(), color: formText(form, 'color') };
      await apiRequest(token, `${API}/etiquetas/${id}`, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
      return 'Listo, guardamos la etiqueta.';
    }
    case 'borrar-etiqueta':
      await apiRequest(token, `${API}/etiquetas/${id}`, { method: 'DELETE' });
      return 'Listo, borramos la etiqueta. Los correos siguen donde estaban.';
    case 'crear-filtro':
      await apiRequest(token, `${API}/filtros`, {
        method: 'POST',
        body: JSON.stringify(filterBody(form)),
      });
      return 'Listo, creamos el filtro. Vale para lo que llegue desde ahora.';
    case 'borrar-filtro':
      await apiRequest(token, `${API}/filtros/${id}`, { method: 'DELETE' });
      return 'Listo, borramos el filtro.';
    default:
      throw new ApiError(400, 'Acción desconocida.');
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  try {
    return data({ ok: true, message: await run(token, form) });
  } catch (error) {
    if (error instanceof ApiError)
      return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

const card =
  'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const field = 'rounded-xl border border-[color:var(--border-default)] px-3 py-2';
const button =
  'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';
const soft = 'text-sm text-[color:var(--text-secondary)]';

function ColorSelect({ value }: Readonly<{ value?: string }>) {
  return (
    <select name="color" defaultValue={value ?? 'gris'} className={field} aria-label="Color">
      {LABEL_COLORS.map(([key, text]) => (
        <option key={key} value={key}>
          {text}
        </option>
      ))}
    </select>
  );
}

export default function PlatformMailOrganize() {
  const { etiquetas, filtros, buzones } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const mailboxOf = (id: string | null) => buzones.find((b) => b.id === id)?.direccion ?? null;
  return (
    <PlatformShell title="Etiquetas y filtros" subtitle="Ordená la bandeja de todos tus buzones.">
      <div className="flex flex-wrap gap-2">
        <Link to={`/${lang}/platform-admin/correo`} className={button}>
          Volver al correo
        </Link>
      </div>
      {result?.ok ? (
        <output className="block text-[color:var(--status-success-strong)]">
          {result.message}
        </output>
      ) : null}
      {result && !result.ok ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {result.message}
        </p>
      ) : null}

      <section className={`${card} grid gap-3`} aria-labelledby="etiquetas">
        <h2 id="etiquetas" className="text-base font-semibold">
          Etiquetas
        </h2>
        {etiquetas.length === 0 ? <p className={soft}>Todavía no tenés etiquetas.</p> : null}
        <ul className="grid gap-2">
          {etiquetas.map((label) => (
            <li key={label.id}>
              <Form method="post" className="flex flex-wrap items-center gap-2">
                <input type="hidden" name="id" value={label.id} />
                <MailLabelChip label={label} />
                <input
                  name="nombre"
                  required
                  maxLength={40}
                  defaultValue={label.nombre}
                  aria-label="Nombre"
                  className={field}
                />
                <ColorSelect value={label.color} />
                <button
                  type="submit"
                  name="intent"
                  value="cambiar-etiqueta"
                  className={button}
                  disabled={busy}
                >
                  Guardar
                </button>
                <button
                  type="submit"
                  name="intent"
                  value="borrar-etiqueta"
                  formNoValidate
                  className="text-sm underline"
                  disabled={busy}
                >
                  Borrar
                </button>
              </Form>
            </li>
          ))}
        </ul>
        <Form method="post" className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="intent" value="crear-etiqueta" />
          <label className="grid gap-1 text-sm">
            <span>Etiqueta nueva</span>
            <input
              name="nombre"
              required
              maxLength={40}
              className={field}
              placeholder="Proveedores"
            />
          </label>
          <ColorSelect />
          <button type="submit" className={button} disabled={busy}>
            Crear etiqueta
          </button>
        </Form>
      </section>

      <section className={`${card} grid gap-3`} aria-labelledby="filtros">
        <h2 id="filtros" className="text-base font-semibold">
          Filtros
        </h2>
        <p className={soft}>
          Cuando llega un correo que cumple la condición, el filtro hace lo que elijas. Vale para lo
          que llegue desde que lo creás.
        </p>
        {filtros.length === 0 ? <p className={soft}>Todavía no tenés filtros.</p> : null}
        <ul className="grid gap-2">
          {filtros.map((filter) => (
            <li key={filter.id}>
              <Form method="post" className="flex flex-wrap items-baseline gap-3">
                <input type="hidden" name="id" value={filter.id} />
                <span className="min-w-0 flex-1">
                  {filterText(filter, etiquetas, mailboxOf(filter.buzonId))}
                </span>
                <button
                  type="submit"
                  name="intent"
                  value="borrar-filtro"
                  className="text-sm underline"
                  disabled={busy}
                >
                  Borrar
                </button>
              </Form>
            </li>
          ))}
        </ul>
        <Form method="post" className="grid gap-3">
          <input type="hidden" name="intent" value="crear-filtro" />
          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-sm">
              <span>Si</span>
              <select name="campo" defaultValue="DE" className={field}>
                <option value="DE">el remitente</option>
                <option value="PARA">el destinatario</option>
                <option value="ASUNTO">el asunto</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>contiene</span>
              <input
                name="contiene"
                required
                maxLength={200}
                className={field}
                placeholder="@proveedor.com"
              />
            </label>
            {buzones.length > 1 ? (
              <label className="grid gap-1 text-sm">
                <span>En</span>
                <select name="buzonId" defaultValue="" className={field}>
                  <option value="">Todos mis buzones</option>
                  {buzones.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.direccion}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          <fieldset className="flex flex-wrap items-center gap-4 text-sm">
            <legend className="mb-1 text-sm">Entonces</legend>
            {etiquetas.length ? (
              <label className="flex items-center gap-2">
                <span>Poner la etiqueta</span>
                <select name="etiquetaId" defaultValue="" className={field}>
                  <option value="">(ninguna)</option>
                  {etiquetas.map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.nombre}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="flex items-center gap-2">
              <input type="checkbox" name="archivar" /> Archivar
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="marcarLeido" /> Marcar como leído
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="papelera" /> Mandar a Papelera
            </label>
          </fieldset>
          <div>
            <button type="submit" className={button} disabled={busy}>
              Crear filtro
            </button>
          </div>
        </Form>
      </section>
    </PlatformShell>
  );
}
