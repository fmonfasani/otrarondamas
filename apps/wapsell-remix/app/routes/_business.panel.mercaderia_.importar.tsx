import { parseFormData } from '@remix-run/form-data-parser';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import { ArrowLeft, Download, FileSpreadsheet, Images } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import { catalogAbilities } from '~/utils/catalog';
import type { loader as businessLoader } from './_business';
import { SectionTabs } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Importar mercadería · Wapsell' }];
export const handle = { pageHeader: true };

const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
const ZIP_MAX_BYTES = 50 * 1024 * 1024;
/** Rows shown at once: a whole catalog does not fit on one screen. */
const SHOWN = 300;

type RowIssue = { campo: string; motivo: string; sugerencia: string };
type ImportRow = { fila: number; accion: string | null; codigo: string; nombre: string; estado: 'VALIDO' | 'ERROR'; errores: RowIssue[] };
type RowResult = { fila: number; codigo: string; resultado: 'CREADO' | 'ACTUALIZADO' | 'SIN_CAMBIOS' | 'ERROR'; motivo?: string };
type PhotoGroup = {
  codigo: string;
  accion: 'CONSERVAR' | 'AGREGAR' | 'REEMPLAZAR';
  filas: number[];
  estado: 'VALIDO' | 'ERROR';
  errores: RowIssue[];
  fotos: Array<{ archivo: string; principal: boolean; alt: string | null; url: string | null; miniatura: string }>;
};
type PhotoResult = { codigo: string; resultado: 'AGREGADAS' | 'REEMPLAZADAS' | 'SIN_CAMBIOS' | 'ERROR'; fotos: number; motivo?: string };
type ImportView = {
  id: string;
  archivoNombre: string;
  estado: 'ANALIZADA' | 'CONFIRMANDO' | 'CONFIRMADA';
  resumen: { total: number; validas: number; conError: number; crear: number; actualizar: number };
  filas: ImportRow[];
  resultado: RowResult[] | null;
  fotos: {
    resumen: { productos: number; conError: number; fotos: number; reemplazan: number };
    sinUsar: string[];
    grupos: PhotoGroup[];
  } | null;
  fotosResultado: PhotoResult[] | null;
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
    const form = await parseFormData(request, { maxFileSize: ZIP_MAX_BYTES, maxFiles: 2 }).catch(() => null);
    if (!form) return fail('El Excel puede pesar hasta 10 MB y el ZIP de fotos hasta 50 MB.');
    const file = form.get('archivo');
    if (!(file instanceof File) || file.size === 0) return fail('Elegí el archivo Excel.');
    if (file.size > IMPORT_MAX_BYTES) return fail('El Excel supera los 10 MB.');
    const upload = new FormData();
    upload.append('archivo', file, file.name);
    const photos = form.get('fotos');
    if (photos instanceof File && photos.size > 0) upload.append('fotos', photos, photos.name);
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
    await apiRequest<ImportView>(token, `/catalogo/importaciones/${encodeURIComponent(id)}/confirmar`, {
      method: 'POST',
      body: JSON.stringify({ reemplazarFotos: form.get('reemplazarFotos') === 'si' }),
    });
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

const PHOTO_RESULT_LABEL: Record<PhotoResult['resultado'], string> = {
  AGREGADAS: 'Fotos agregadas',
  REEMPLAZADAS: 'Fotos reemplazadas',
  SIN_CAMBIOS: 'Sin cambios',
  ERROR: 'No se aplicó',
};

const PHOTO_ACTION_LABEL: Record<PhotoGroup['accion'], string> = {
  CONSERVAR: 'Conserva sus fotos',
  AGREGAR: 'Agrega',
  REEMPLAZAR: 'Reemplaza todas sus fotos por',
};

/** The photos planned for one product, with thumbnails, or why they will not be loaded. */
function PhotoGroupItem({ importId, group, result }: Readonly<{ importId: string; group: PhotoGroup; result: PhotoResult | undefined }>) {
  const count = group.fotos.length;
  const what = group.accion === 'CONSERVAR' ? PHOTO_ACTION_LABEL.CONSERVAR : `${PHOTO_ACTION_LABEL[group.accion]} ${count} ${count === 1 ? 'foto' : 'fotos'}`;
  return (
    <li className="ws-import__photo-group">
      <div>
        <strong>{group.codigo || '—'}</strong> · {what}
        {result && ` · ${PHOTO_RESULT_LABEL[result.resultado]}${result.motivo ? `: ${result.motivo}` : ''}`}
      </div>
      {group.estado === 'ERROR' && (
        <ul className="ws-import__issues">
          {group.errores.map((issue) => (
            <li key={`${issue.campo}-${issue.motivo}`}>
              {issue.motivo} {issue.sugerencia}
            </li>
          ))}
        </ul>
      )}
      {count > 0 && (
        <ul className="ws-import__thumbs">
          {group.fotos.map((photo) => (
            <li key={photo.miniatura}>
              <figure>
                <img
                  src={`/panel/mercaderia/importar/foto/${importId}/${photo.miniatura}`}
                  alt={photo.alt ?? photo.archivo}
                  loading="lazy"
                />
                <figcaption title={photo.url ?? photo.archivo}>{photo.principal ? `★ ${photo.archivo}` : photo.archivo}</figcaption>
              </figure>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const RESULT_LABEL: Record<RowResult['resultado'], string> = {
  CREADO: 'Creado',
  ACTUALIZADO: 'Actualizado',
  SIN_CAMBIOS: 'Sin cambios',
  ERROR: 'No se aplicó',
};

/**
 * Bulk load of goods (Owner, 2026-12-10): download the template, upload the Excel (and a ZIP of
 * photos), review row by row what is wrong, then apply only the valid rows and photos. Replacing a
 * product's photos needs its own tick.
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
  const photoResults = view?.fotosResultado ?? [];
  const photos = view?.fotos;
  const photoCount = photos?.resumen.fotos ?? 0;
  const replaces = (photos?.resumen.reemplazan ?? 0) > 0;
  const nothingToApply = (view?.resumen.validas ?? 0) === 0 && photoCount === 0;
  const added = photoResults.reduce((total, r) => total + (r.resultado === 'ERROR' ? 0 : r.fotos), 0);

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
            <li>
              Si querés cargar fotos, juntalas en un ZIP (nombralas CODIGO__01.jpg, CODIGO__02.jpg…) o poné
              en la hoja FOTOS un link https directo a cada foto. Guardamos una copia; el link queda como origen.
            </li>
            <li>Subí el Excel (y el ZIP) y revisá lo que va a pasar con cada fila y cada foto.</li>
          </ol>
          <Form method="post" encType="multipart/form-data" className="ws-import__upload">
            <label className="ws-field">
              <span className="ws-field__label">Archivo Excel (.xlsx, hasta 10 MB)</span>
              <span className="ws-field__control">
                <input type="file" name="archivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required />
              </span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Fotos en ZIP (opcional, hasta 50 MB; JPG, PNG o WebP de hasta 5 MB cada una)</span>
              <span className="ws-field__control">
                <input type="file" name="fotos" accept=".zip,application/zip" />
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
                {view.resultado?.filter((r) => r.resultado === 'ACTUALIZADO').length ?? 0} actualizados
                {photos ? `, ${added} ${added === 1 ? 'foto cargada' : 'fotos cargadas'}` : ''}. El stock no cambió.
              </output>
            ) : (
              <Form method="post" className="ws-page__actions">
                <input type="hidden" name="id" value={view.id} />
                {replaces && (
                  <label className="ws-import__replace">
                    <input type="checkbox" name="reemplazarFotos" value="si" required />
                    <span>
                      Entiendo que se borran las fotos actuales de {photos?.resumen.reemplazan}{' '}
                      {photos?.resumen.reemplazan === 1 ? 'producto' : 'productos'} y quedan solo las nuevas.
                    </span>
                  </label>
                )}
                <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy || nothingToApply}>
                  {busy ? 'Aplicando…' : `Aplicar ${view.resumen.validas} ${view.resumen.validas === 1 ? 'fila válida' : 'filas válidas'}${photoCount ? ` y ${photoCount} ${photoCount === 1 ? 'foto' : 'fotos'}` : ''}`}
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

          {photos && (
            <section className="ws-card" aria-labelledby="import-photos">
              <h2 id="import-photos" className="ws-card__title">
                <Images size={18} aria-hidden="true" /> Fotos
              </h2>
              <p>
                {photos.resumen.fotos} {photos.resumen.fotos === 1 ? 'foto' : 'fotos'} para {photos.resumen.productos}{' '}
                {photos.resumen.productos === 1 ? 'producto' : 'productos'}
                {photos.resumen.conError > 0 && `; ${photos.resumen.conError} con errores (sus fotos no se cargan)`}.
              </p>
              {photos.sinUsar.length > 0 && (
                <p className="ws-import__hint">
                  Del ZIP no se usan: {photos.sinUsar.slice(0, 20).join(', ')}
                  {photos.sinUsar.length > 20 ? ` y ${photos.sinUsar.length - 20} más` : ''}. Nombralos CODIGO__01.jpg o listalos en la hoja FOTOS.
                </p>
              )}
              <ul className="ws-import__photos">
                {photos.grupos.slice(0, SHOWN).map((group, index) => (
                  <PhotoGroupItem
                    key={`${group.codigo}-${group.filas[0] ?? index}`}
                    importId={view.id}
                    group={group}
                    result={photoResults[index]}
                  />
                ))}
              </ul>
            </section>
          )}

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
