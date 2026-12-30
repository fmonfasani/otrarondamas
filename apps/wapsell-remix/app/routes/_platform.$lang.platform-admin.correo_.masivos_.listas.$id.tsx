import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  useSearchParams,
} from 'react-router';
import { MassSeries } from '~/components/platform/MassSeries';
import { PlatformShell } from '~/components/platform/PlatformShell';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { platformRequest } from '~/services/platform.server';
import { IMPORT_MAX_BYTES, importText, type MassContact, type Series } from '~/utils/mass-mail';
import { formText } from '~/utils/platform-mail';

export const meta: MetaFunction = () => [
  { title: 'Lista · Envíos masivos · Plataforma · Wapsell' },
];
export { mergeRouteHeaders as headers } from '~/utils/route-headers.server';

type Page = {
  lista: { id: string; nombre: string };
  total: number;
  pagina: number;
  porPagina: number;
  contactos: MassContact[];
};

/** SSD-MAIL-001 v0.8 — one list: its people, a page at a time; add (typed or a CSV), remove. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const page = new URL(request.url).searchParams.get('pagina') ?? '0';
  const path = `/correo/masivos/listas/${encodeURIComponent(params.id ?? '')}`;
  const [lista, serie] = await Promise.all([
    platformRequest<Page>(token, `${path}?pagina=${encodeURIComponent(page)}`),
    platformRequest<Series>(token, `${path}/serie`),
  ]);
  return data({ ...lista, serie }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function importedText(form: FormData): Promise<string | { error: string }> {
  const file = form.get('archivo');
  const typed = formText(form, 'texto').trim();
  if (file instanceof File && file.size > 0) {
    if (file.size > IMPORT_MAX_BYTES) return { error: 'El archivo pesa más de 1 MB.' };
    const text = await file.text();
    return typed ? `${typed}\n${text}` : text;
  }
  return typed || { error: 'Escribí los correos o elegí un archivo CSV.' };
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = encodeURIComponent(params.id ?? '');
  const api = `/platform-admin/correo/masivos/listas/${id}`;
  const here = `/${params.lang ?? 'es'}/platform-admin/correo/masivos`;
  const intent = formText(form, 'intent');
  try {
    if (intent === 'eliminar') {
      await apiRequest(token, api, { method: 'DELETE' });
      return redirect(`${here}?listaEliminada=1`);
    }
    if (intent === 'activarSerie' || intent === 'pausarSerie') {
      const on = intent === 'activarSerie';
      await apiRequest(token, `${api}/serie/${on ? 'activar' : 'pausar'}`, { method: 'POST' });
      return data({
        ok: on
          ? 'Listo, la serie está activa: le llega a quien entre desde ahora.'
          : 'Listo, pausamos la serie.',
      });
    }
    if (intent === 'quitar') {
      const contacto = encodeURIComponent(formText(form, 'contacto'));
      await apiRequest(token, `${api}/contactos/${contacto}`, { method: 'DELETE' });
      return data({ ok: 'Listo, la sacamos de la lista.' });
    }
    const texto = await importedText(form);
    if (typeof texto !== 'string') return data({ message: texto.error }, { status: 400 });
    const result = await apiRequest<{ agregados: number; repetidos: number; invalidas: number }>(
      token,
      `${api}/contactos`,
      { method: 'POST', body: JSON.stringify({ texto }) },
    );
    return data({ ok: importText(result) });
  } catch (error) {
    if (error instanceof ApiError)
      return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

const card =
  'rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4 sm:p-5';
const field = 'rounded-xl border border-[color:var(--border-default)] px-3 py-2';
const button =
  'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';
const soft = 'text-sm text-[color:var(--text-secondary)]';

export default function PlatformMassList() {
  const { lista, total, pagina, porPagina, contactos, serie } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const [params] = useSearchParams();
  const { lang = 'es' } = useParams();
  const busy = useNavigation().state !== 'idle';
  const back = `/${lang}/platform-admin/correo/masivos`;
  const pages = Math.max(1, Math.ceil(total / porPagina));
  return (
    <PlatformShell title={lista.nombre} subtitle={total === 1 ? '1 persona' : `${total} personas`}>
      <div className="flex flex-wrap gap-2">
        <Link to={back} className={button}>
          Volver a Envíos masivos
        </Link>
      </div>
      {params.get('pasoGuardado') === '1' ? (
        <output className="block text-[color:var(--status-success-strong)]">
          Listo, guardamos el correo de la serie.
        </output>
      ) : null}
      {params.get('pasoEliminado') === '1' ? (
        <output className="block text-[color:var(--status-success-strong)]">
          Listo, sacamos el correo de la serie.
        </output>
      ) : null}
      {params.get('creada') === '1' ? (
        <output className="block text-[color:var(--status-success-strong)]">
          Listo, creamos la lista. Ahora sumá a la gente.
        </output>
      ) : null}
      {result && 'ok' in result ? (
        <output className="block text-[color:var(--status-success-strong)]">{result.ok}</output>
      ) : null}
      {result && 'message' in result ? (
        <p role="alert" className="text-[color:var(--status-danger-strong)]">
          {result.message}
        </p>
      ) : null}

      <MassSeries serie={serie} base={`${back}/listas/${lista.id}`} busy={busy} />

      <Form method="post" encType="multipart/form-data" className={`${card} grid gap-3`}>
        <h2 className="text-base font-semibold">Sumar gente</h2>
        <p className={soft}>
          Solo personas que aceptaron recibir novedades de Wapsell. Una por línea: «correo» o
          «correo, nombre». Los repetidos se saltean.
        </p>
        <label className="grid gap-1 text-sm">
          <span>Correos</span>
          <textarea name="texto" rows={5} className={field} />
        </label>
        <label className="grid gap-1 text-sm">
          <span>O un archivo CSV (hasta 1 MB)</span>
          <input type="file" name="archivo" accept=".csv,text/csv,text/plain" />
        </label>
        <div>
          <button type="submit" name="intent" value="sumar" className={button} disabled={busy}>
            Sumar
          </button>
        </div>
      </Form>

      <section className={`${card} grid gap-2`} aria-label="Personas de la lista">
        {contactos.length === 0 ? (
          <p className={soft}>Todavía no hay nadie en esta lista.</p>
        ) : (
          <ul className="grid gap-1">
            {contactos.map((contacto) => (
              <li key={contacto.id} className="flex flex-wrap items-baseline gap-x-3">
                <span className="min-w-0 flex-1 truncate">
                  {contacto.email}
                  {contacto.nombre ? <span className={soft}> · {contacto.nombre}</span> : null}
                </span>
                {contacto.baja ? <span className={soft}>Se dio de baja</span> : null}
                <Form method="post">
                  <input type="hidden" name="contacto" value={contacto.id} />
                  <button
                    type="submit"
                    name="intent"
                    value="quitar"
                    className="text-sm underline"
                    disabled={busy}
                  >
                    Sacar
                  </button>
                </Form>
              </li>
            ))}
          </ul>
        )}
        {pages > 1 ? (
          <nav className="flex flex-wrap items-center gap-3 text-sm" aria-label="Páginas">
            {pagina > 0 ? <Link to={`?pagina=${pagina - 1}`}>Anterior</Link> : null}
            <span className={soft}>
              Página {pagina + 1} de {pages}
            </span>
            {pagina + 1 < pages ? <Link to={`?pagina=${pagina + 1}`}>Siguiente</Link> : null}
          </nav>
        ) : null}
      </section>

      <Form method="post">
        <button type="submit" name="intent" value="eliminar" className={button} disabled={busy}>
          Borrar la lista
        </button>
      </Form>
    </PlatformShell>
  );
}
