import { parseFormData } from '@remix-run/form-data-parser';
import { data, Form, Link, redirect, useActionData, useLoaderData, useNavigation, useRouteLoaderData, useSearchParams, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { ImageOff, Images, Scissors, Tags, Wand2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload, settle } from '~/services/api.server';
import { MAX_PHOTOS, PHOTO_UPLOAD_MAX_BYTES, catalogAbilities, panelPhotoSrc } from '~/utils/catalog';
import { searchQuery } from '~/utils/list-search';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { KpiCards, PageHeader, Pagination, ResultNote, type Kpi } from '~/components/panel/PageParts';
import { ADJUST_LEVELS, adjustStyle, signed } from '~/utils/photo-adjust';
import { MAX_BATCH, MAX_TAGS, PHOTO_SEARCH, TAG_MAX_LENGTH, adjustEditorHref, backQuery, backgroundEditorHref, galleryHref, optionCount, tagList, type GalleryPhoto, type GalleryResults, styledStateText } from '~/utils/photo-gallery';
import type { loader as businessLoader } from './_business';

export const handle = { pageHeader: true };

/**
 * SSD-CAT-FOTO-001 FOTO-V01/V02/V05 — every photo of the Business's products, found with the
 * search of Productos plus free tags; one photo opens at the side (`?f=`), and several can be
 * tagged at once. The API applies the filters again and answers only the Business's photos.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const results = await settle(apiRequest<GalleryResults>(token, `/catalogo/fotos?${searchQuery(url.searchParams, PHOTO_SEARCH)}`));
  return { results, saved: url.searchParams.get('guardado') };
}

/** PR-FOTO-02: the tags and text of one photo, or tags added to and taken from several. */
async function galleryAction(token: string, form: FormData, intent: string) {
  const back = String(form.get('volver') ?? '');
  const fail = (message: string, status = 400) => data({ ok: false, message }, { status });
  try {
    if (intent === 'tags') {
      const productId = String(form.get('productoId') ?? '');
      const photoId = String(form.get('fotoId') ?? '');
      if (!productId || !photoId) return fail('Falta la foto.');
      const etiquetas = tagList(String(form.get('etiquetas') ?? ''));
      if (etiquetas.length > MAX_TAGS) return fail(`Cada foto lleva hasta ${MAX_TAGS} etiquetas.`);
      if (etiquetas.some((t) => t.length > TAG_MAX_LENGTH)) return fail(`Cada etiqueta tiene de 1 a ${TAG_MAX_LENGTH} letras.`);
      const updatedAt = String(form.get('updatedAt') ?? '');
      await apiRequest(token, `/catalogo/productos/${encodeURIComponent(productId)}/fotos/${encodeURIComponent(photoId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ etiquetas, textoAlternativo: String(form.get('textoAlternativo') ?? ''), ...(updatedAt ? { updatedAt } : {}) }),
      });
      return redirect(galleryHref(back, 'Foto guardada.', photoId));
    }
    if (intent === 'store-version' || intent === 'drop-cutout') {
      const productId = String(form.get('productoId') ?? '');
      const photoId = String(form.get('fotoId') ?? '');
      if (!productId || !photoId) return fail('Falta la foto.');
      const url = `/catalogo/productos/${encodeURIComponent(productId)}/fotos/${encodeURIComponent(photoId)}`;
      if (intent === 'drop-cutout') {
        await apiRequest(token, `${url}/sin-fondo`, { method: 'DELETE' });
        return redirect(galleryHref(back, 'Listo: la tienda vuelve a mostrar la foto original.', photoId));
      }
      const use = form.get('usarSinFondo') === 'si';
      const updatedAt = String(form.get('updatedAt') ?? '');
      await apiRequest(token, url, { method: 'PATCH', body: JSON.stringify({ usarSinFondo: use, ...(updatedAt ? { updatedAt } : {}) }) });
      return redirect(galleryHref(back, use ? 'La tienda muestra la foto sin fondo.' : 'La tienda muestra la foto original.', photoId));
    }
    const ids = form.getAll('ids').map(String).filter(Boolean);
    const agregar = tagList(String(form.get('agregar') ?? ''));
    const quitar = tagList(String(form.get('quitar') ?? ''));
    if (!ids.length) return fail('Elegí una o más fotos.');
    if (ids.length > MAX_BATCH) return fail(`Elegí hasta ${MAX_BATCH} fotos por vez.`);
    if (!agregar.length && !quitar.length) return fail('Escribí qué etiqueta agregar o sacar.');
    const done = await apiRequest<{ cambiadas: number; sinLugar: number }>(token, '/catalogo/fotos/etiquetas', {
      method: 'POST',
      body: JSON.stringify({ ids, agregar, quitar }),
    });
    const changed = done.cambiadas === 1 ? '1 foto cambiada' : `${done.cambiadas} fotos cambiadas`;
    const full = done.sinLugar ? `; ${done.sinLugar} ya tenían ${MAX_TAGS} etiquetas y quedaron igual` : '';
    return redirect(galleryHref(back, `Listo: ${changed}${full}.`));
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/**
 * OR-B4-046 rule 12 — the photos of a product, from the Mercadería editor: upload (the browser
 * shrinks them first), make one the main photo, or remove one. The page's script sends
 * `respuesta=data` and gets JSON; a form (with or without JavaScript) comes back to the product.
 */
export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const acceptsJson = (request.headers.get('Accept') ?? '').includes('application/json');
  const multipart = (request.headers.get('Content-Type') ?? '').includes('multipart/form-json');
  const form = multipart
    ? await parseFormData(request, { maxFileSize: PHOTO_UPLOAD_MAX_BYTES, maxFiles: MAX_PHOTOS, maxTotalSize: MAX_PHOTOS * PHOTO_UPLOAD_MAX_BYTES + 1024 * 1024 }).catch(() => null)
    : await request.formData();
  const galleryIntent = form ? String(form.get('intent') ?? '') : '';
  if (['tags', 'retag', 'store-version', 'drop-cutout'].includes(galleryIntent)) return galleryAction(token, form as FormData, galleryIntent);
  const wantsJson = form ? form.get('respuesta') === 'json' : acceptsJson;
  const productId = String(form?.get('productoId') ?? '');
  const back = `/panel/mercaderia?p=${encodeURIComponent(productId)}`;
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) =>
    wantsJson ? data({ ok, message }, { status }) : redirect(ok ? `${back}&fotos=ok` : `${back}&fotos=${encodeURIComponent(message)}`);

  if (!form) return answer(false, 'Cada foto puede pesar hasta 10 MB.', 413);
  if (!productId) return answer(false, 'Falta el producto.');
  const base = `/catalogo/productos/${encodeURIComponent(productId)}/fotos`;
  const intent = String(form.get('intent') ?? '');
  try {
    if (intent === 'upload') {
      const files = form.getAll('archivo').filter((f): f is File => f instanceof File && f.size > 0);
      if (!files.length) return answer(false, 'Elegí una o más fotos.');
      for (const file of files.slice(0, MAX_PHOTOS)) {
        const upload = new FormData();
        upload.append('archivo', file, file.name || 'foto.jpg');
        await apiUpload(token, base, upload);
      }
      return answer(true, files.length === 1 ? 'Foto agregada.' : `${files.length} fotos agregadas.`);
    }
    const photoId = String(form.get('fotoId') ?? '');
    if (intent === 'first') {
      await apiRequest(token, `${base}/orden`, { method: 'PATCH', body: JSON.stringify({ ids: [photoId] }) });
      return answer(true, 'Listo: es la foto principal.');
    }
    if (intent === 'remove') {
      await apiRequest(token, `${base}/${encodeURIComponent(photoId)}`, { method: 'DELETE' });
      return answer(true, 'Foto quitada.');
    }
    return answer(false, 'Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}

/** What the store shows of a photo: the version without background when it is on (BR-FOTO-005). */
const shownSrc = (photo: GalleryPhoto) =>
  photo.enTiendaSinFondo ? panelPhotoSrc(photo.productoId, photo.id, 'tienda', photo.sinFondoAt) : panelPhotoSrc(photo.productoId, photo.id);

/** The marks of a card: «Sin fondo», «Ajustada» or «Ajuste IA» (FOTO-V01). */
const marks = (photo: GalleryPhoto) =>
  [
    photo.sinFondo ? `Sin fondo${photo.enTiendaSinFondo ? '' : ' (apagada)'}` : null,
    photo.ajuste ? (photo.ajusteOrigen === 'IA' ? 'Ajuste IA' : 'Ajustada') : null,
  ]
    .filter(Boolean)
    .join(' · ');

/** «Brillo +10 · Calidez -4» */
const adjustSummary = (ajuste: NonNullable<GalleryPhoto['ajuste']>) =>
  ADJUST_LEVELS.filter(({ key }) => ajuste[key] !== 0)
    .map(({ key, label }) => `${label} ${signed(ajuste[key])}`)
    .join(' · ');

const shortTags = (tags: string[]) => (tags.length > 3 ? [...tags.slice(0, 3), `+${tags.length - 3}`] : tags);

/** FOTO-V01: the gallery, with the photo open at the side and the batch bar when some are picked. */
export default function PhotosPage() {
  const { results, saved } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = catalogAbilities(layout?.user.rol ?? '').editProducts;
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const { params, loading } = useListParams();
  const [searchParams] = useSearchParams();
  const [picked, setPicked] = useState<string[]>([]);
  const back = backQuery(searchParams.toString());
  const photos = results?.fotos ?? [];
  const pageKey = photos.map((p) => p.id).join(',');
  // A new page or another search starts a new selection.
  useEffect(() => setPicked([]), [pageKey]);

  const openId = params.get('f');
  const open = photos.find((p) => p.id === openId) ?? null;
  const hrefTo = (photoId: string | null) => {
    const next = new URLSearchParams(back);
    if (photoId) next.set('f', photoId);
    const query = next.toString();
    return query ? `?${query}` : '.';
  };
  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id].slice(0, MAX_BATCH)));
  const allPicked = photos.length > 0 && photos.every((p) => picked.includes(p.id));

  const header = (
    <PageHeader
      eyebrow="Gestión de Inventario"
      title="Fotos de tus productos"
      lead="Todas las fotos juntas: buscalas con los mismos filtros de Productos y ordenalas con etiquetas."
    />
  );
  if (!results) {
    return (
      <div className="ws-page ws-page--wide">
        {header}
        <p className="ws-alert" role="alert">No pudimos traer las fotos. Probá de nuevo en un rato.</p>
      </div>
    );
  }
  const kpis: Kpi[] = [
    { icon: Images, tone: 'blue', value: results.total, label: results.total === 1 ? 'Foto con estos filtros' : 'Fotos con estos filtros' },
    { icon: Wand2, tone: 'green', value: optionCount(results.opciones, 'fondo', 'sacado'), label: 'Con el fondo sacado', to: '?fondo=sacado', active: params.getAll('fondo').includes('sacado') },
    { icon: Scissors, tone: 'yellow', value: optionCount(results.opciones, 'fondo', 'con-fondo'), label: 'Falta sacar el fondo', to: '?fondo=con-fondo', active: params.getAll('fondo').includes('con-fondo') },
    { icon: ImageOff, tone: 'orange', value: optionCount(results.opciones, 'foto', 'sin'), label: 'Productos sin foto', to: '/panel/mercaderia?foto=sin' },
    { icon: Tags, tone: 'neutral', value: optionCount(results.opciones, 'etiqueta', 'sin-etiqueta'), label: 'Fotos sin etiqueta', to: '?etiqueta=sin-etiqueta', active: params.getAll('etiqueta').includes('sin-etiqueta') },
  ];

  return (
    <div className="ws-page ws-page--wide">
      {header}
      {result ? <ResultNote ok={result.ok} message={result.message} /> : null}
      {!result && saved ? <ResultNote ok message={saved} /> : null}
      <KpiCards label="Resumen de fotos" items={kpis} />
      <div className="ws-workspace">
        <section className="ws-card" aria-busy={loading}>
          <h2 className="ws-card__title">Fotos</h2>
          <ListSearch
            definition={PHOTO_SEARCH}
            options={results.opciones}
            suggestions={results.sugerencias}
            total={results.total}
            picker={
              canManage && photos.length ? (
                <label className="ws-checkbox">
                  <input type="checkbox" checked={allPicked} onChange={() => setPicked(allPicked ? [] : photos.map((p) => p.id))} />
                  <span>Elegir las de esta página</span>
                </label>
              ) : undefined
            }
          />
          {canManage && picked.length ? <BatchBar picked={picked} back={back} busy={busy} onClear={() => setPicked([])} /> : null}
          {photos.length === 0 ? (
            <p className="ws-empty">
              {results.total === 0 && params.toString() === '' ? (
                <><b>Todavía no subiste fotos.</b> Empezá desde un producto en <Link to="/panel/mercaderia">Productos</Link>.</>
              ) : (
                <><b>No hay fotos con estos filtros.</b> <Link to=".">Quitar filtros</Link></>
              )}
            </p>
          ) : (
            <ul className="ws-gallery" aria-label="Fotos">
              {photos.map((photo) => (
                <li key={photo.id} className={`ws-gallery__item${photo.id === openId ? ' is-selected' : ''}`}>
                  <Link to={hrefTo(photo.id)} className="ws-gallery__open" preventScrollReset>
                    <img src={shownSrc(photo)} style={adjustStyle(photo.ajuste)} alt={photo.textoAlternativo || photo.producto.nombre} loading="lazy" />
                    <span className="ws-gallery__name">{photo.producto.nombre}</span>
                  </Link>
                  {photo.principal ? <span className="ws-gallery__main">Principal</span> : null}
                  {marks(photo) ? <span className="ws-gallery__cut">{marks(photo)}</span> : null}
                  {canManage ? (
                    <label className="ws-gallery__pick">
                      <input type="checkbox" checked={picked.includes(photo.id)} onChange={() => toggle(photo.id)} aria-label={`Elegir la foto de ${photo.producto.nombre}`} />
                    </label>
                  ) : null}
                  {photo.etiquetas.length ? (
                    <span className="ws-gallery__tags">
                      {shortTags(photo.etiquetas).map((t) => <span key={t} className="ws-label is-on">{t}</span>)}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          <Pagination
            noun={results.total === 1 ? 'foto' : 'fotos'}
            page={{
              rows: photos,
              page: results.pagina,
              pages: results.paginas,
              total: results.total,
              from: (results.pagina - 1) * results.porPagina + 1,
              to: (results.pagina - 1) * results.porPagina + photos.length,
            }}
          />
        </section>
        <aside className="ws-card">
          {open ? (
            <PhotoDetail key={`${open.id}-${open.updatedAt}`} photo={open} canManage={canManage} back={back} busy={busy} closeHref={hrefTo(null)} />
          ) : (
            <p className="ws-empty"><b>Tocá una foto para verla.</b> Desde acá le ponés etiquetas y la descripción.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

/** FOTO-V05: tags added to and taken away from the photos picked. */
function BatchBar({ picked, back, busy, onClear }: Readonly<{ picked: string[]; back: string; busy: boolean; onClear: () => void }>) {
  return (
    <Form method="post" className="ws-gallery__batch" aria-label="Etiquetar las fotos elegidas">
      <input type="hidden" name="intent" value="retag" />
      <input type="hidden" name="volver" value={back} />
      {picked.map((id) => <input key={id} type="hidden" name="ids" value={id} />)}
      <strong>{picked.length === 1 ? '1 elegida' : `${picked.length} elegidas`}</strong>
      <label className="ws-field">
        <span>Agregar etiquetas</span>
        <input className="ws-field__control" name="agregar" placeholder="verano, promo" />
      </label>
      <label className="ws-field">
        <span>Sacar etiquetas</span>
        <input className="ws-field__control" name="quitar" placeholder="viejas" />
      </label>
      <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Aplicar</button>
      <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={onClear}>Cancelar</button>
    </Form>
  );
}

/** FOTO-V02: the photo open, with its product, tags and description. */
function PhotoDetail({ photo, canManage, back, busy, closeHref }: Readonly<{ photo: GalleryPhoto; canManage: boolean; back: string; busy: boolean; closeHref: string }>) {
  const src = panelPhotoSrc(photo.productoId, photo.id);
  const cutSrc = photo.sinFondo ? panelPhotoSrc(photo.productoId, photo.id, 'sin-fondo', photo.sinFondoAt) : null;
  const styledSrc = panelPhotoSrc(photo.productoId, photo.id, 'estilo');
  return (
    <div className="ws-gallery__detail">
      <div className="ws-card__head">
        <h2 className="ws-card__title">{photo.producto.nombre}</h2>
        <Link to={closeHref} className="ws-button ws-button--outline ws-button--auto" preventScrollReset>Cerrar</Link>
      </div>
      {cutSrc ? (
        <div className="ws-gallery__versions">
          <figure>
            <img src={src} alt={`${photo.producto.nombre}: original`} />
            <figcaption>Original · <a href={src} download>Descargar</a></figcaption>
          </figure>
          <figure>
            <img src={cutSrc} alt={`${photo.producto.nombre}: sin fondo`} />
            <figcaption>Sin fondo · <a href={cutSrc} download>Descargar</a></figcaption>
          </figure>
        </div>
      ) : (
        <img src={src} style={adjustStyle(photo.ajuste)} alt={photo.textoAlternativo || photo.producto.nombre} className="ws-gallery__big" />
      )}
      <p className="ws-gallery__meta">
        {photo.principal ? 'Foto principal · ' : ''}
        {photo.producto.publicado ? 'En la tienda' : 'Sin publicar'} · <Link to={`/panel/mercaderia?p=${encodeURIComponent(photo.productoId)}`}>Ver el producto</Link>
        {cutSrc ? null : <> · <a href={src} download>Descargar</a></>}
      </p>
      {/* PR-FOTO-05: inside a closed <details> the image is not asked for, so nothing is drawn until it opens. */}
      <details className="ws-gallery__styled">
        <summary>Con el estilo de tu marca, para compartir</summary>
        <p className="ws-gallery__meta">{styledStateText(photo.estilo)} Es la que va en el chat.</p>
        <img src={styledSrc} loading="lazy" alt={`${photo.producto.nombre}: con el estilo de la marca`} />
        <a href={styledSrc} download={`${photo.producto.nombre}.jpg`} className="ws-button ws-button--outline ws-button--auto">
          Descargar con estilo
        </a>
      </details>
      {photo.ajuste ? (
        <p className="ws-gallery__meta">
          {photo.ajusteOrigen === 'IA' ? 'Ajuste elegido por la IA' : 'Ajuste'}: {adjustSummary(photo.ajuste)}. La tienda lo aplica al mostrarla; el archivo no cambia.
        </p>
      ) : null}
      {canManage ? (
        <div className="ws-eraser__row">
          <Link to={backgroundEditorHref(photo, back)} className="ws-button ws-button--secondary ws-button--auto">
            {photo.sinFondo ? 'Retocar el fondo' : 'Sacar el fondo'}
          </Link>
          <Link to={adjustEditorHref(photo, back)} className="ws-button ws-button--secondary ws-button--auto">
            {photo.ajuste ? 'Cambiar el ajuste' : 'Ajustar la foto'}
          </Link>
          {photo.sinFondo ? (
            <>
              <Form method="post">
                <input type="hidden" name="intent" value="store-version" />
                <input type="hidden" name="volver" value={back} />
                <input type="hidden" name="productoId" value={photo.productoId} />
                <input type="hidden" name="fotoId" value={photo.id} />
                <input type="hidden" name="updatedAt" value={photo.updatedAt} />
                <input type="hidden" name="usarSinFondo" value={photo.usarSinFondo ? 'no' : 'si'} />
                <button type="submit" className="ws-button ws-button--outline ws-button--auto" disabled={busy}>
                  {photo.usarSinFondo ? 'Mostrar la original en la tienda' : 'Mostrar la sin fondo en la tienda'}
                </button>
              </Form>
              <Form method="post">
                <input type="hidden" name="intent" value="drop-cutout" />
                <input type="hidden" name="volver" value={back} />
                <input type="hidden" name="productoId" value={photo.productoId} />
                <input type="hidden" name="fotoId" value={photo.id} />
                <button type="submit" className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Borrar la versión sin fondo</button>
              </Form>
            </>
          ) : null}
        </div>
      ) : null}
      {canManage ? (
        <Form method="post" className="ws-settings-fields">
          <input type="hidden" name="intent" value="tags" />
          <input type="hidden" name="volver" value={back} />
          <input type="hidden" name="productoId" value={photo.productoId} />
          <input type="hidden" name="fotoId" value={photo.id} />
          <input type="hidden" name="updatedAt" value={photo.updatedAt} />
          <label className="ws-field">
            <span>Etiquetas (separadas por coma)</span>
            <input className="ws-field__control" name="etiquetas" defaultValue={photo.etiquetas.join(', ')} placeholder="frente, promo" />
          </label>
          <label className="ws-field">
            <span>Descripción para quien no ve la foto</span>
            <input className="ws-field__control" name="textoAlternativo" maxLength={200} defaultValue={photo.textoAlternativo ?? ''} placeholder="Botella de 1,5 litros, de frente" />
          </label>
          <button type="submit" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Guardar</button>
        </Form>
      ) : (
        <>
          {photo.etiquetas.length ? (
            <p className="ws-gallery__tags">{photo.etiquetas.map((t) => <span key={t} className="ws-label is-on">{t}</span>)}</p>
          ) : null}
          {photo.textoAlternativo ? <p>{photo.textoAlternativo}</p> : null}
        </>
      )}
    </div>
  );
}
