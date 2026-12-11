import { parseFormData } from '@remix-run/form-data-parser';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import { ArrowLeft, Download, FileSpreadsheet } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import { catalogAbilities } from '~/utils/catalog';
import type { loader as businessLoader } from './_business';
import { SectionTabs } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Importar mercadería · Wapsell' }];
export const handle = { pageHeader: true };

const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
/** Rows shown at once: a whole catalog does not fit on one screen. */
const SHOWN = 300;

type RowIssue = { campo: string; motivo: string; sugerencia: string };
type ImportRow = { fila: number; accion: string | null; codigo: string; nombre: string; estado: 'VALIDO' | 'ERROR'; errores: RowIssue[] };
type RowResult = { fila: number; codigo: string; resultado: 'CREADO' | 'ACTUALIZADO' | 'SIN_CAMBIOS' | 'ERROR'; motivo?: string };
type ImportView = {
  id: string;
  archivoNombre: string;
  estado: 'ANALIZADA' | 'CONFIRMANDO' | 'CONFIRMADA';
  resumen: { total: number; validas: number; conError: number; crear: number; actualizar: number };
  filas: ImportRow[];
  resultado: RowResult[] | null;
};

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return data({ view: null as ImportView | null, error: null as string | null });
  try {
    const view = await apiRequest<ImportView>(token, `/catalogo/importaciones/${encodeURIComponent(id)}`);
    return data({ view, error: null });
  } catch (error) {
    return data({ view: null, error: error instanceof ApiError ? error.message : 'No encontramos esa importación.' });
  }
}

type ActionData = { ok: false; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const fail = (message: string) => data<ActionData>({ ok: false, message }, { status: 400 });
  const multipart = (request.headers.get('Content-Type') ?? '').includes('multipart/form-data');
  if (multipart) {
    const form = await parseFormData(request, { maxFileSize: IMPORT_MAX_BYTES, maxFiles: 1 }).catch(() => null);
    if (!form) return fail('El archivo supera los 10 MB.');
    const file = form.get('archivo');
    if (!(file instanceof File) || file.size === 0) return fail('Elegí el archivo Excel.');
    const upload = new FormData();
    upload.append('archivo', file, file.name);
    try {
      const view = await apiUpload<ImportView>(token, '/catalogo/importaciones', upload);
      return redirect(`/panel/mercaderia/importar?id=${encodeURIComponent(view.id)}`);
    } catch (error) {
      return fail(error instanceof ApiError ? error.message : 'No pudimos leer el archivo.');
    }
  }
  const form = await request.formData();
  const id = String(form.get('id') ?? '');
  if (!id) return fail('Falta la importación.');
  try {
    await apiRequest<ImportView>(token, `/catalogo/importaciones/${encodeURIComponent(id)}/confirmar`, { method: 'POST' });
    return redirect(`/panel/mercaderia/importar?id=${encodeURIComponent(id)}`);
  } catch (error) {
    return fail(error instanceof ApiError ? error.message : 'No pudimos aplicar la importación.');
  }
}

/** What happened, or will happen, with one row. */
function RowStatus({ row, result }: Readonly<{ row: ImportRow; result: RowResult | undefined }>) {
  if (result) return <span>{RESULT_LABEL[result.resultado]}{result.motivo ? `: ${result.motivo}` : ''}</span>;
  if (row.estado === 'VALIDO') return <span>Válida</span>;
  return (
    <ul className="ws-import__issues">
      {row.errores.map((issue) => (
        <li key={`${issue.campo}-${issue.motivo}`}>
          <strong>{issue.campo}</strong>: {issue.motivo} {issue.sugerencia}
        </li>
      ))}
    </ul>
  );
}

const RESULT_LABEL: Record<RowResult['resultado'], string> = {
  CREADO: 'Creado',
  ACTUALIZADO: 'Actualizado',
  SIN_CAMBIOS: 'Sin cambios',
  ERROR: 'No se aplicó',
};

/**
 * Bulk load of goods (Owner, 2026-12-10), stage 1: download the template, upload the Excel, review
 * row by row what is wrong, then apply only the valid rows. Photos come in the next stage.
 */
export default function ImportGoodsPage() {
  const { view, error } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = catalogAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const [searchParams] = useSearchParams();
  const onlyErrors = searchParams.get('ver') === 'errores';

  const head = (
    <>
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">{layout?.user.empresaNombre.toUpperCase()}</p>
          <h1 className="ws-page__title">Importar mercadería</h1>
          <p className="ws-page__subtitle">
            Cargá o actualizá muchos productos con un Excel. Primero revisás cada fila; nada cambia hasta que confirmes.
          </p>
        </div>
        <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia">
          <ArrowLeft size={16} aria-hidden="true" /> Mercadería
        </Link>
      </div>
      <SectionTabs />
    </>
  );

  if (!can.createProducts) {
    return (
      <div className="ws-page ws-page--wide">
        {head}
        <p className="ws-alert" role="alert">La importación la hace el Owner o un Administrador.</p>
      </div>
    );
  }

  const all = view?.filas ?? [];
  const rows = onlyErrors ? all.filter((r) => r.estado === 'ERROR') : all;
  const resultOf = new Map((view?.resultado ?? []).map((r) => [r.fila, r]));

  return (
    <div className="ws-page ws-page--wide">
      {head}
      {failed && <p className="ws-alert" role="alert">{failed.message}</p>}
      {error && <p className="ws-alert" role="alert">{error}</p>}

      {!view && (
        <section className="ws-card" aria-labelledby="import-steps">
          <h2 id="import-steps" className="ws-card__title">Cómo se hace</h2>
          <ol className="ws-import__steps">
            <li>
              Descargá la plantilla. Trae tus categorías en la hoja CATEGORIAS y un producto de ejemplo.{' '}
              <a className="ws-button ws-button--outline ws-button--auto" href="/panel/mercaderia/importar/plantilla" download>
                <Download size={16} aria-hidden="true" /> Descargar plantilla
              </a>
            </li>
            <li>Completá una fila por producto: CREAR para uno nuevo, ACTUALIZAR para uno que ya tenés.</li>
            <li>Subí el Excel y revisá lo que va a pasar con cada fila.</li>
          </ol>
          <Form method="post" encType="multipart/form-data" className="ws-import__upload">
            <label className="ws-field">
              <span className="ws-field__label">Archivo Excel (.xlsx, hasta 10 MB)</span>
              <span className="ws-field__control">
                <input type="file" name="archivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
              </span>
            </label>
            <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>
              <FileSpreadsheet size={16} aria-hidden="true" /> {busy ? 'Revisando…' : 'Revisar el Excel'}
            </button>
          </Form>
        </section>
      )}

      {view && (
        <>
          <section className="ws-card" aria-labelledby="import-summary">
            <h2 id="import-summary" className="ws-card__title">{view.archivoNombre}</h2>
            <p>
              {view.resumen.total} {view.resumen.total === 1 ? 'fila' : 'filas'}: {view.resumen.crear} para crear,{' '}
              {view.resumen.actualizar} para actualizar y {view.resumen.conError} con errores.
            </p>
            {view.estado === 'CONFIRMADA' ? (
              <output className="ws-success-note">
                Listo: {view.resultado?.filter((r) => r.resultado === 'CREADO').length ?? 0} creados y{' '}
                {view.resultado?.filter((r) => r.resultado === 'ACTUALIZADO').length ?? 0} actualizados. El stock no cambió.
              </output>
            ) : (
              <Form method="post" className="ws-page__actions">
                <input type="hidden" name="id" value={view.id} />
                <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy || view.resumen.validas === 0}>
                  {busy ? 'Aplicando…' : `Aplicar ${view.resumen.validas} ${view.resumen.validas === 1 ? 'fila válida' : 'filas válidas'}`}
                </button>
                <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia/importar">
                  Subir otro Excel
                </Link>
              </Form>
            )}
            {view.resumen.conError > 0 && view.estado !== 'CONFIRMADA' && (
              <p className="ws-import__hint">Las filas con errores no se aplican. Corregilas en el Excel y subilo de nuevo.</p>
            )}
          </section>

          <section className="ws-card" aria-labelledby="import-rows">
            <div className="ws-import__rowshead">
              <h2 id="import-rows" className="ws-card__title">Filas</h2>
              <Link to={`?id=${view.id}${onlyErrors ? '' : '&ver=errores'}`}>{onlyErrors ? 'Ver todas' : 'Ver solo errores'}</Link>
            </div>
            <table className="ws-table">
              <thead>
                <tr>
                  <th scope="col">Fila</th>
                  <th scope="col">Código</th>
                  <th scope="col">Producto</th>
                  <th scope="col">Acción</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, SHOWN).map((row) => {
                  const result = resultOf.get(row.fila);
                  return (
                    <tr key={row.fila}>
                      <td>{row.fila}</td>
                      <td>{row.codigo || '—'}</td>
                      <td>{row.nombre || '—'}</td>
                      <td>{row.accion ?? '—'}</td>
                      <td>
                        <RowStatus row={row} result={result} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {rows.length > SHOWN && (
              <p className="ws-import__hint">Se muestran las primeras {SHOWN} de {rows.length} filas.</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}
