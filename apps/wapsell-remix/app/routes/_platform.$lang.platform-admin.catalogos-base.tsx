import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import { platformRequest } from '~/services/platform.server';
import { PlatformShell } from '~/components/platform/PlatformShell';

export const meta: MetaFunction = () => [{ title: 'Catálogos base · Plataforma · Wapsell' }];

type BaseCatalog = {
  id: string;
  nombre: string;
  tipo: 'MARCA' | 'PLANTILLA_RUBRO';
  rubros: string[];
  descripcion: string | null;
  estado: 'BORRADOR' | 'PUBLICADO';
  version: number;
  productos: number;
};

const PATH = '/platform-admin/catalogos-base';

/**
 * F1e E1 (Owner 2026-12-11) — Wapsell's shared base catalogs: a brand's products or a template per
 * store type. Wapsell loads them from Excel (no photos, no prices) and publishes them; businesses
 * copy what they want into their own Mercadería (E2).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return { catalogs: await platformRequest<BaseCatalog[]>(token, '/catalogos-base') };
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = encodeURIComponent(String(form.get('id') ?? ''));
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) => data<ActionData>({ ok, message }, { status });
  try {
    if (intent === 'create') {
      const rubros = String(form.get('rubros') ?? '')
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean);
      const created = await apiRequest<BaseCatalog>(token, PATH, {
        method: 'POST',
        body: JSON.stringify({ nombre: String(form.get('nombre') ?? ''), tipo: String(form.get('tipo') ?? 'MARCA'), rubros }),
      });
      return answer(true, `Catálogo «${created.nombre}» creado. Ahora subí su Excel.`);
    }
    if (intent === 'load') {
      const file = form.get('archivo');
      if (!(file instanceof File) || file.size === 0) return answer(false, 'Elegí el Excel (.xlsx).');
      const body = new FormData();
      body.append('archivo', file, file.name);
      const loaded = await apiUpload<BaseCatalog>(token, `${PATH}/${id}/productos`, body);
      return answer(true, `Cargados ${loaded.productos} productos (versión ${loaded.version}).`);
    }
    if (intent === 'publish' || intent === 'unpublish') {
      await apiRequest(token, `${PATH}/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ estado: intent === 'publish' ? 'PUBLICADO' : 'BORRADOR' }),
      });
      return answer(true, intent === 'publish' ? 'Publicado: los negocios ya lo ven.' : 'Vuelve a borrador: los negocios dejan de verlo.');
    }
    return answer(false, 'Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}

const field = 'rounded-xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] px-3 py-2';
const button = 'rounded-xl border border-[color:var(--border-default)] px-4 py-2 text-sm font-semibold';

export default function BaseCatalogs() {
  const { catalogs } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  return (
    <PlatformShell
      title="Catálogos base"
      subtitle="Productos de marcas y plantillas por rubro que cada negocio puede copiar a su Mercadería. Sin fotos ni precios: cada negocio pone los suyos."
    >
      {result && (
        <p role={result.ok ? 'status' : 'alert'} className={result.ok ? 'text-[color:var(--status-success-strong)]' : 'text-[color:var(--status-danger-strong)]'}>
          {result.message}
        </p>
      )}

      <section className="rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-5">
        <h2 className="mb-3 text-lg font-semibold">Nuevo catálogo</h2>
        <Form method="post" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="intent" value="create" />
          <label className="grid gap-1 text-sm">
            Nombre
            <input name="nombre" required minLength={2} maxLength={80} className={field} placeholder="Arcor" />
          </label>
          <label className="grid gap-1 text-sm">
            Tipo
            <select name="tipo" className={field} defaultValue="MARCA">
              <option value="MARCA">Marca / proveedor</option>
              <option value="PLANTILLA_RUBRO">Plantilla por rubro</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Rubros (separados por coma)
            <input name="rubros" className={field} placeholder="kiosco, almacén" />
          </label>
          <button type="submit" className={button} disabled={busy}>Crear</button>
        </Form>
        <p className="mt-3 text-sm text-[color:var(--text-secondary)]">
          Excel: primera hoja, columnas <b>Nombre</b>, <b>Categoría</b> y, si las tenés, GTIN, Marca, Unidad (unidad, kg, litro, metro), Contenido, Subcategoría y
          Presentaciones («Pack x6 (6) 7790000000014; Caja x12 (12)»). Cada carga reemplaza todos los productos del catálogo; si una fila está mal no se carga nada.
        </p>
      </section>

      {catalogs.length === 0 ? (
        <p className="text-[color:var(--text-secondary)]">Todavía no hay catálogos base.</p>
      ) : (
        <ul className="grid gap-3">
          {catalogs.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-[color:var(--border-default)] bg-[color:var(--surface-card)] p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {c.nombre}{' '}
                  <span className="text-sm font-normal text-[color:var(--text-secondary)]">
                    · {c.tipo === 'MARCA' ? 'Marca' : 'Plantilla'} · {c.productos} productos · versión {c.version}
                    {c.rubros.length ? ` · ${c.rubros.join(', ')}` : ''}
                  </span>
                </p>
                <p className={`text-sm ${c.estado === 'PUBLICADO' ? 'text-[color:var(--status-success-strong)]' : 'text-[color:var(--text-secondary)]'}`}>
                  {c.estado === 'PUBLICADO' ? 'Publicado' : 'Borrador (los negocios no lo ven)'}
                </p>
              </div>
              <Form method="post" encType="multipart/form-data" className="flex items-center gap-2">
                <input type="hidden" name="intent" value="load" />
                <input type="hidden" name="id" value={c.id} />
                <input type="file" name="archivo" accept=".xlsx" required aria-label={`Excel de ${c.nombre}`} className="text-sm" />
                <button type="submit" className={button} disabled={busy}>Subir Excel</button>
              </Form>
              <Form method="post">
                <input type="hidden" name="intent" value={c.estado === 'PUBLICADO' ? 'unpublish' : 'publish'} />
                <input type="hidden" name="id" value={c.id} />
                <button type="submit" className={button} disabled={busy || (c.estado !== 'PUBLICADO' && c.productos === 0)}>
                  {c.estado === 'PUBLICADO' ? 'Pasar a borrador' : 'Publicar'}
                </button>
              </Form>
            </li>
          ))}
        </ul>
      )}
    </PlatformShell>
  );
}
