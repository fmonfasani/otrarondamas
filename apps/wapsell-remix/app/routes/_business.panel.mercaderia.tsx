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
  useRouteLoaderData,
  useSearchParams,
} from 'react-router';
import { Download, EyeOff, FileSpreadsheet, ImageOff, Library, Package, Percent, Plus, Star, Store, Tag, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatMoney, parseArsNumber } from '~/utils/format';
import { ProductPhotos } from '~/components/panel/ProductPhotos';
import { ProductPresentations } from '~/components/panel/ProductPresentations';
import { PriceHistory } from '~/components/panel/PriceHistory';
import { MissingPhotosNotice } from '~/components/panel/MissingPhotosNotice';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { cleared, hrefOf, isOn, isUseful, only, searchQuery, toggled } from '~/utils/list-search';
import { PRODUCT_SEARCH, currentAddress, stockText, type FoundProduct, type ProductResults } from '~/utils/product-search';
import type { PriceHistoryLine } from '~/utils/price-history';
import type { Presentation } from '~/utils/catalog';
import {
  DESCRIPTION_MAX,
  IVA_RATES,
  UNITS,
  catalogAbilities,
  categoryLabel,
  hasPriceToReview,
  markupLabel,
  markupOf,
  reviewMessage,
  categoryOptions,
  productPayload,
  photosNotice,
  publishMessage,
  type Hierarchy,
  type Product,
  type ProductPhoto,
} from '~/utils/catalog';
import type { loader as businessLoader } from './_business';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Productos · Wapsell' }];
export const handle = { pageHeader: true };

/** Products a single «publish many» request may carry (the API takes up to 500). */
const MAX_PICKED = 500;

const NOTHING: ProductResults = {
  filas: [],
  total: 0,
  pagina: 1,
  paginas: 1,
  porPagina: 50,
  tarjetas: { activos: 0, enTienda: 0, sinPublicar: 0, sinFoto: 0, faltaFoto: 0, precioARevisar: 0 },
  opciones: {},
  sugerencias: [],
};

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = currentAddress(url);
  if (moved) throw redirect(moved);
  const selectedId = url.searchParams.get('p');

  const [results, hierarchy, selected, photos, presentations, baseUpdates, priceHistory] = await Promise.all([
    // SSD-SRC-001: filtered, counted and paged by the API, so the total and the list always agree.
    settle(apiRequest<ProductResults>(token, `/catalogo/productos/buscar?${searchQuery(url.searchParams, PRODUCT_SEARCH)}`)),
    settle(apiRequest<Hierarchy>(token, '/catalogo/jerarquia')),
    selectedId ? settle(apiRequest<Product>(token, `/catalogo/productos/${encodeURIComponent(selectedId)}`)) : null,
    // OR-B4-046 rule 12: the photos of the product open in the editor.
    selectedId ? settle(apiRequest<ProductPhoto[]>(token, `/catalogo/productos/${encodeURIComponent(selectedId)}/fotos`)) : null,
    // Mercadería F1d: its presentations (pack x6…).
    selectedId ? settle(apiRequest<Presentation[]>(token, `/catalogo/productos/${encodeURIComponent(selectedId)}/presentaciones`)) : null,
    // F1e E4: copied base products with an update waiting.
    settle(apiRequest<unknown[]>(token, '/catalogo/base/actualizaciones')),
    // SSD-CAT-001 D-CAT-04: its price history, read from the audit trail.
    selectedId ? settle(apiRequest<PriceHistoryLine[]>(token, `/catalogo/productos/${encodeURIComponent(selectedId)}/historial-precios`)) : null,
  ]);

  return data({
    available: results !== null && hierarchy !== null,
    hierarchy: hierarchy ?? { familias: [], subfamilias: [], tipos: [], subtipos: [] },
    results: results ?? NOTHING,
    selected,
    selectedId,
    photos: photos ?? [],
    presentations: presentations ?? [],
    baseUpdates: baseUpdates?.length ?? 0,
    priceHistory,
  });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const base = `/panel/mercaderia`;
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });

  try {
    if (intent === 'createCategory' || intent === 'createSubcategory') {
      const nombre = String(form.get('nombre') ?? '').trim();
      if (!nombre) return fail('Escribe un nombre.');
      const familiaId = String(form.get('familiaId') ?? '');
      const path =
        intent === 'createCategory'
          ? '/catalogo/jerarquia/categorias'
          : `/catalogo/jerarquia/categorias/${encodeURIComponent(familiaId)}/subcategorias`;
      await apiRequest(token, path, { method: 'POST', body: JSON.stringify({ nombre }) });
      return data<ActionData>({ ok: true, message: intent === 'createCategory' ? `Categoría "${nombre}" creada.` : `Subcategoría "${nombre}" creada.` });
    }

    if (intent === 'createProduct' || intent === 'updateProduct') {
      // The role comes from the API (/auth/me), never from the form.
      const me = await getCurrentUser(token);
      const abilities = catalogAbilities(me?.rol ?? '');
      const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia');
      const productId = String(form.get('productId') ?? '');
      const current = intent === 'updateProduct' ? await apiRequest<Product>(token, `/catalogo/productos/${encodeURIComponent(productId)}`) : undefined;
      const fields = Object.fromEntries(form.entries());
      const built = productPayload(fields, hierarchy, {
        mode: intent === 'createProduct' ? 'create' : 'update',
        changePrices: abilities.changePrices,
        current,
      });
      if (!built.ok) return fail(built.message);
      const saved =
        intent === 'createProduct'
          ? await apiRequest<Product>(token, '/catalogo/productos', { method: 'POST', body: JSON.stringify(built.body) })
          : await apiRequest<Product>(token, `/catalogo/productos/${encodeURIComponent(productId)}`, {
              method: 'PATCH',
              body: JSON.stringify(built.body),
            });
      return redirect(`${base}?p=${saved.id}&guardado=1`);
    }

    // D10 (stage C1): apply the price Wapsell suggested after a new cost, or keep the current one.
    if (intent === 'reviewPrice') {
      const productId = String(form.get('productId') ?? '');
      const aplicar = form.get('aplicar') === 'true';
      const saved = await apiRequest<Product>(token, `/catalogo/productos/${encodeURIComponent(productId)}/precio-sugerido`, {
        method: 'POST',
        body: JSON.stringify({ aplicar }),
      });
      return data<ActionData>({ ok: true, message: reviewMessage(aplicar, saved.precioMinorista, formatMoney) });
    }

    if (intent === 'toggleActive') {
      const productId = String(form.get('productId') ?? '');
      const activo = form.get('activo') === 'true';
      await apiRequest(token, `/catalogo/productos/${encodeURIComponent(productId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ activo }),
      });
      return data<ActionData>({
        ok: true,
        message: activo ? 'Producto activado.' : 'Producto desactivado. Ya no se ofrece para la venta ni en la tienda.',
      });
    }

    // OR-B4-046: publish or unpublish the products picked in the list. SSD-SRC-001 BR-SRC-010/011:
    // «every result» is worked out again by the API with the same filters, never sent by the page.
    if (intent === 'publish') {
      const publicado = form.get('publicado') === 'true';
      let ids = form.getAll('id').map(String).filter(Boolean);
      if (form.get('todos') === '1') {
        const query = searchQuery(new URLSearchParams(String(form.get('filtros') ?? '')), PRODUCT_SEARCH);
        const all = await apiRequest<{ ids: string[]; total: number }>(token, `/catalogo/productos/buscar/ids?${query}`);
        if (all.total > MAX_PICKED) {
          return fail(`Son ${all.total} productos y se cambian hasta ${MAX_PICKED} por vez. Achicá la búsqueda con un filtro.`);
        }
        ids = all.ids;
      }
      if (!ids.length) return fail('Marcá al menos un producto.');
      if (ids.length > MAX_PICKED) return fail(`Se publican hasta ${MAX_PICKED} productos por vez.`);
      const result = await apiRequest<{ actualizados: number; suspendidos?: number; sinFoto?: number }>(token, '/catalogo/productos/publicacion', {
        method: 'POST',
        body: JSON.stringify({ ids, publicado }),
      });
      return data<ActionData>({ ok: true, message: publishMessage(result.actualizados, publicado, result.suspendidos, result.sinFoto) });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/**
 * Mercadería (OR-B4-046): every product of the Business, with its categories (OR-B4-028),
 * the one search of Wapsell (SSD-SRC-001), create/edit, and what the store shows (the Catálogo):
 * published and featured, one by one or many at once.
 */
export default function MercaderiaPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const role = layout?.user.rol ?? '';
  const can = catalogAbilities(role);
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [searchParams] = useSearchParams();
  const base = `/panel/mercaderia`;
  const { params } = useListParams();
  const [picked, setPicked] = useState<string[]>([]);
  // Every result of the search, not only the page in sight (BR-SRC-010).
  const [everything, setEverything] = useState(false);
  const listQuery = searchQuery(searchParams, PRODUCT_SEARCH);
  // A new answer (or another list) starts a new selection; opening a product does not.
  useEffect(() => {
    setPicked([]);
    setEverything(false);
  }, [result, listQuery]);
  // Where the editor is not beside the list, opening a product takes the person to it.
  const editorRef = useRef<HTMLElement>(null);
  const opened = searchParams.get('nuevo') === '1' ? 'nuevo' : data.selectedId;
  useEffect(() => {
    if (opened && window.matchMedia('(max-width: 1023px)').matches) editorRef.current?.scrollIntoView({ block: 'start' });
  }, [opened]);
  const hrefWith = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    next.delete('guardado');
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const qs = next.toString();
    return qs ? `${base}?${qs}` : base;
  };

  if (!data.available) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow={layout?.user.empresaNombre} title="Productos" />
        <p className="ws-alert" role="alert">No pudimos cargar la mercadería. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const { results } = data;
  const { tarjetas } = results;
  const creating = searchParams.get('nuevo') === '1';
  const editing = data.selected;
  const options = categoryOptions(data.hierarchy);
  const hasCategories = data.hierarchy.familias.length > 0;
  const saved = searchParams.get('guardado') === '1';
  const photosResult = photosNotice(searchParams.get('fotos'));
  // A new product starts in the category the list is showing.
  const [onlyCategory, ...moreCategories] = searchParams.getAll('categoria');
  const pickable = can.editProducts ? results.filas.filter((p) => p.activo || p.publicado).map((p) => p.id) : [];
  const allPicked = pickable.length > 0 && pickable.every((id) => picked.includes(id));
  const pickedCount = everything ? results.total : picked.length;
  const toggle = (id: string) => {
    setEverything(false);
    setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  };
  // A card shows exactly what it counts, and a second tap goes back to everything.
  const card = (key: string, value: string) => {
    const active = searchQuery(params, PRODUCT_SEARCH) === searchQuery(only(params, PRODUCT_SEARCH, key, value), PRODUCT_SEARCH);
    return { active, to: hrefOf(active ? cleared(params, PRODUCT_SEARCH) : only(params, PRODUCT_SEARCH, key, value)) };
  };
  // The API gives suppliers only to who may see purchases.
  const seesSuppliers = isUseful('proveedor', results.opciones, params);
  const reviewingPhotos = isOn(params, 'tienda', 'falta-foto');
  const reviewingPrices = isOn(params, 'precio', 'revisar');

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={layout?.user.empresaNombre}
        title="Productos"
        lead={
          <>
            Tu tienda muestra {tarjetas.enTienda} de {tarjetas.activos} {tarjetas.activos === 1 ? 'producto activo' : 'productos activos'}.
          </>
        }
        action={
          <>
            {hasCategories && tarjetas.activos > 0 && (
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia/ofertas">
                <Tag size={16} aria-hidden="true" /> Ofertas
              </Link>
            )}
            {can.changePrices && hasCategories && tarjetas.activos > 0 && (
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia/precios">
                <Percent size={16} aria-hidden="true" /> Actualizar precios
              </Link>
            )}
            {can.createProducts && tarjetas.activos > 0 && (
              <a className="ws-button ws-button--outline ws-button--auto" href="/panel/mercaderia/exportar" download>
                <Download size={16} aria-hidden="true" /> Exportar Excel
              </a>
            )}
            {can.createProducts && can.changePrices && (
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia/catalogo-base">
                <Library size={16} aria-hidden="true" /> Catálogos base
              </Link>
            )}
            {can.createProducts && hasCategories && (
              <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia/importar">
                <FileSpreadsheet size={16} aria-hidden="true" /> Importar Excel
              </Link>
            )}
            {can.createProducts && hasCategories && (
              <Link className="ws-button ws-button--outline ws-button--auto" to={hrefWith({ nuevo: '1', p: null })}>
                <Plus size={16} aria-hidden="true" /> Carga manual
              </Link>
            )}
          </>
        }
      />
      {/* SSD-CAT-ALTA-001 D-ALTA-02 A: the quick create comes first, before the numbers. */}
      {can.createProducts && (
        <Link className="ws-card ws-new-product" to="/panel/mercaderia/nuevo">
          <span className="ws-new-product__icon" aria-hidden="true">
            <Plus size={28} />
          </span>
          <span className="ws-new-product__text">
            <strong>Nuevo producto</strong>
            <span>Foto, datos, código y precio en pocos pasos. Le creamos el QR si no tiene código.</span>
          </span>
        </Link>
      )}
      {data.baseUpdates > 0 && can.editProducts && (
        <p className="ws-success-note" role="status">
          {data.baseUpdates === 1 ? 'Hay una actualización' : `Hay ${data.baseUpdates} actualizaciones`} del catálogo base para productos que copiaste.{' '}
          <Link className="ws-link" to="/panel/mercaderia/actualizaciones">
            Revisar
          </Link>
        </p>
      )}
      {hasCategories ? (
        <KpiCards
          label="Tu mercadería"
          items={[
            { icon: Package, tone: 'blue', value: tarjetas.activos, label: 'Productos activos', to: hrefOf(cleared(params, PRODUCT_SEARCH)) },
            { icon: Store, tone: 'green', value: tarjetas.enTienda, label: 'En la tienda', ...card('tienda', 'publicados') },
            { icon: EyeOff, tone: 'neutral', value: tarjetas.sinPublicar, label: 'Sin publicar', ...card('tienda', 'sin-publicar') },
            { icon: ImageOff, tone: 'yellow', value: tarjetas.sinFoto, label: 'Sin foto', ...card('foto', 'sin') },
          ]}
        />
      ) : null}

      {result && <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>{result.message}</p>}
      {saved && !result && <p className="ws-success-note" role="status">Producto guardado.</p>}
      {photosResult && !result && (
        <p className={photosResult.ok ? 'ws-success-note' : 'ws-alert'} role={photosResult.ok ? 'status' : 'alert'}>
          {photosResult.message}
        </p>
      )}

      {/* One notice at a time, in one line (SSD-SRC-001 §5): first what the store is not showing. */}
      {tarjetas.faltaFoto > 0 && !reviewingPhotos ? (
        <MissingPhotosNotice count={tarjetas.faltaFoto} to={hrefOf(only(params, PRODUCT_SEARCH, 'tienda', 'falta-foto'))} action="Ver cuáles" />
      ) : can.changePrices && tarjetas.precioARevisar > 0 && !reviewingPrices ? (
        <p className="ws-catalog__notice">
          <span>
            <b>{tarjetas.precioARevisar === 1 ? '1 producto entró con otro costo.' : `${tarjetas.precioARevisar} productos entraron con otro costo.`}</b>{' '}
            Wapsell calculó el precio que mantiene tu ganancia; no cambia hasta que lo confirmes.
          </span>
          <Link className="ws-button ws-button--outline ws-button--auto" to={hrefOf(only(params, PRODUCT_SEARCH, 'precio', 'revisar'))}>
            Revisar precios
          </Link>
        </p>
      ) : hasCategories && tarjetas.activos > 0 && tarjetas.enTienda === 0 && can.editProducts ? (
        <p className="ws-catalog__notice">
          <span>
            <b>Tu tienda todavía no muestra productos.</b> Marcá en la lista los que querés vender online y tocá «Publicar en la tienda».
          </span>
        </p>
      ) : null}

      {!hasCategories ? (
        <section className="ws-card" aria-labelledby="first-category">
          <h2 id="first-category" className="ws-card__title">Empecemos por las categorías</h2>
          <p className="ws-page__lead">
            Cada producto va en una categoría (por ejemplo Bebidas, Almacén, Limpieza). Crea la primera y después cargas los productos.
          </p>
          {can.manageCategories ? (
            <CategoryForm intent="createCategory" label="Nombre de la categoría" busy={busy} />
          ) : (
            <p className="ws-page__lead">Pídele a quien administra el negocio que cree las categorías.</p>
          )}
        </section>
      ) : (
        <div className={`ws-catalog ws-catalog--two${creating || editing ? ' has-editor' : ''}`}>
          <section className="ws-card ws-catalog__list" aria-label="Productos">
            <ListSearch
              definition={seesSuppliers ? PRODUCT_SEARCH : { ...PRODUCT_SEARCH, placeholder: 'Nombre, código, marca…' }}
              options={results.opciones}
              suggestions={results.sugerencias}
              total={results.total}
              counts={{ 'precio:revisar': can.changePrices ? tarjetas.precioARevisar : 0 }}
              footers={
                can.manageCategories
                  ? {
                      categoria: (
                        <Link className="ws-link" to="/panel/mercaderia/categorias">
                          Crear y ordenar categorías
                        </Link>
                      ),
                    }
                  : undefined
              }
              picker={
                pickable.length > 0 ? (
                  <label className="ws-search__pick">
                    <input
                      type="checkbox"
                      aria-label="Marcar todos los productos de la página"
                      checked={allPicked}
                      onChange={() => {
                        setEverything(false);
                        setPicked(allPicked ? [] : pickable);
                      }}
                    />
                  </label>
                ) : null
              }
            />
            {results.filas.length === 0 ? (
              <NoProducts filtered={params.has('q') || cleared(params, PRODUCT_SEARCH).toString() !== params.toString()} canCreate={can.createProducts} clear={hrefOf(cleared(params, PRODUCT_SEARCH))} />
            ) : (
              <ul className="ws-hit">
                {results.filas.map((product) => (
                  <ProductRow
                    key={product.id}
                    product={product}
                    category={categoryLabel(data.hierarchy, product)}
                    selected={product.id === data.selectedId}
                    href={hrefWith({ p: product.id, nuevo: null })}
                    tagHref={(value) => hrefOf(isOn(params, 'atributo', value) ? params : toggled(params, 'atributo', value))}
                    pick={
                      can.editProducts ? (
                        <input
                          type="checkbox"
                          aria-label={`Marcar ${product.nombre}`}
                          checked={everything || picked.includes(product.id)}
                          disabled={!product.activo && !product.publicado}
                          onChange={() => toggle(product.id)}
                        />
                      ) : null
                    }
                  />
                ))}
              </ul>
            )}
            <Pagination
              noun={results.total === 1 ? 'producto' : 'productos'}
              page={{
                rows: results.filas,
                page: results.pagina,
                pages: results.paginas,
                total: results.total,
                from: (results.pagina - 1) * results.porPagina + 1,
                to: (results.pagina - 1) * results.porPagina + results.filas.length,
              }}
            />
            {pickedCount > 0 && (
              <Form method="post" className="ws-picked" aria-label="Productos elegidos">
                <input type="hidden" name="intent" value="publish" />
                {everything ? (
                  <>
                    <input type="hidden" name="todos" value="1" />
                    <input type="hidden" name="filtros" value={listQuery} />
                  </>
                ) : (
                  picked.map((id) => <input key={id} type="hidden" name="id" value={id} />)
                )}
                <span className="ws-picked__count" aria-live="polite">
                  <b>{pickedCount}</b> {pickedCount === 1 ? 'elegido' : 'elegidos'}
                </span>
                {allPicked && !everything && results.total > results.filas.length && (
                  <button type="button" className="ws-picked__more" onClick={() => setEverything(true)}>
                    Elegir los {results.total}
                  </button>
                )}
                <button className="ws-button ws-button--primary ws-button--auto" name="publicado" value="true" disabled={busy}>
                  Publicar en la tienda
                </button>
                <button className="ws-button ws-button--outline ws-button--auto" name="publicado" value="false" disabled={busy}>
                  Sacar de la tienda
                </button>
                <button
                  type="button"
                  className="ws-picked__more"
                  onClick={() => {
                    setPicked([]);
                    setEverything(false);
                  }}
                >
                  Cancelar
                </button>
              </Form>
            )}
          </section>

          {(creating || editing) && (
            <aside ref={editorRef} className="ws-card ws-catalog__editor" aria-labelledby="editor-title">
              <div className="ws-card__head">
                <h2 id="editor-title" className="ws-card__title">{creating ? 'Nuevo producto' : 'Editar producto'}</h2>
                <Link className="ws-icon-button" to={hrefWith({ nuevo: null, p: null })} aria-label="Cerrar">
                  <X size={18} aria-hidden="true" />
                </Link>
              </div>
              {editing?.suspendidoAt && (
                <p className="ws-alert" role="alert">
                  <b>Wapsell suspendió este producto.</b> No se ve en tu tienda y no se puede publicar. Motivo: {editing.suspensionMotivo}
                </p>
              )}
              <div className="ws-catalog__suggested-slot">
                {!creating && editing && hasPriceToReview(editing) && (
                  <SuggestedPrice product={editing} canPrice={can.changePrices} busy={busy} />
                )}
              </div>
              <ProductForm
                key={creating ? 'new' : editing?.id}
                product={creating ? null : editing}
                options={options}
                busy={busy}
                canEdit={creating ? can.createProducts : can.editProducts}
                canPrice={can.changePrices}
                photoCount={creating ? 0 : data.photos.length}
                defaultSubfamilia={onlyCategory && moreCategories.length === 0 ? options.find((o) => o.familia.id === onlyCategory)?.subcategories[0]?.id : undefined}
              />
              {!creating && editing && (
                <>
                  <ProductPhotos key={editing.id} productId={editing.id} photos={data.photos} canEdit={can.editProducts} />
                  <ProductPresentations
                    key={`pres-${editing.id}`}
                    productId={editing.id}
                    presentations={data.presentations}
                    canEdit={can.editProducts}
                    canPrice={can.changePrices}
                  />
                  <PriceHistory key={`hist-${editing.id}`} lines={data.priceHistory} />
                  {can.editProducts && (
                    <Link
                      className="ws-button ws-button--outline ws-button--auto"
                      to={`/panel/mercaderia/propuestas?p=${encodeURIComponent(editing.id)}&n=${encodeURIComponent(editing.nombre)}`}
                    >
                      Proponer al catálogo base
                    </Link>
                  )}
                </>
              )}
              {!creating && editing && can.editProducts && (
                <Form method="post">
                  <input type="hidden" name="intent" value="toggleActive" />
                  <input type="hidden" name="productId" value={editing.id} />
                  <input type="hidden" name="activo" value={String(!editing.activo)} />
                  <button className="ws-button ws-button--outline" disabled={busy}>
                    {editing.activo ? 'Desactivar producto' : 'Activar producto'}
                  </button>
                </Form>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}

function NoProducts({ filtered, canCreate, clear }: Readonly<{ filtered: boolean; canCreate: boolean; clear: string }>) {
  return (
    <div className="ws-empty">
      <b>{filtered ? 'Nada coincide con lo que buscás.' : 'Todavía no hay productos acá.'}</b>
      {filtered ? (
        <Link className="ws-button ws-button--outline ws-button--auto" to={clear} preventScrollReset>
          Limpiar todo
        </Link>
      ) : (
        canCreate && 'Usá «Nuevo producto» para cargar el primero.'
      )}
    </div>
  );
}

/** A product of the list: what it is, how it stands, its features (each one filters), price and stock. */
function ProductRow({
  product,
  category,
  selected,
  href,
  tagHref,
  pick,
}: Readonly<{ product: FoundProduct; category: string; selected: boolean; href: string; tagHref: (value: string) => string; pick: React.ReactNode }>) {
  return (
    <li className={`ws-hit__row${selected ? ' is-selected' : ''}${pick ? ' has-pick' : ''}`}>
      {pick && <label className="ws-search__pick">{pick}</label>}
      <div className="ws-hit__what">
        <Link className="ws-catalog__name" to={href} preventScrollReset aria-current={selected ? 'true' : undefined}>
          {product.nombre}
        </Link>
        <p className="ws-hit__meta">{[product.codigoInterno, product.marca, category].filter(Boolean).join(' · ')}</p>
        <div className="ws-hit__marks">
          <StoreStatus product={product} />
          {hasPriceToReview(product) && <StatusPill tone="warning">Precio a revisar</StatusPill>}
          {product.atributos.map((attribute) => (
            <Link key={attribute.filtro} className="ws-tag" to={tagHref(attribute.filtro)} preventScrollReset title={`Ver solo ${attribute.nombre}: ${attribute.valor}`}>
              {attribute.valor}
            </Link>
          ))}
        </div>
      </div>
      <div className="ws-hit__figure">
        <b>{formatMoney(product.precioMinorista)}</b>
        <small className={product.disponible <= 0 ? 'is-out' : undefined}>{stockText(product.disponible, product.unidadBase)}</small>
      </div>
    </li>
  );
}

/** Where the product stands: suspended, inactive, out of the store, waiting for a photo, or in it. */
function StoreStatus({ product }: Readonly<{ product: Product }>) {
  if (product.suspendidoAt) return <StatusPill tone="danger">Suspendido por Wapsell</StatusPill>;
  if (!product.activo) return <StatusPill tone="muted">Inactivo</StatusPill>;
  if (!product.publicado) return <StatusPill tone="muted">Sin publicar</StatusPill>;
  // Owner 2026-12-25: published without a photo, it is not seen in the store until it gets one.
  if (product._count?.ProductoFoto === 0) return <StatusPill tone="warning">Falta foto</StatusPill>;
  return (
    <StatusPill tone="success">
      {product.destacado && <Star size={12} aria-hidden="true" />} {product.destacado ? 'Destacado' : 'En la tienda'}
    </StatusPill>
  );
}

function CategoryForm({ intent, familiaId, label, busy }: { intent: string; familiaId?: string; label: string; busy: boolean }) {
  return (
    <Form method="post" className="ws-form" key={`${intent}-${familiaId ?? ''}`}>
      <input type="hidden" name="intent" value={intent} />
      {familiaId && <input type="hidden" name="familiaId" value={familiaId} />}
      <label className="ws-field">
        <span className="ws-field__label">{label}</span>
        <span className="ws-field__control">
          <input name="nombre" required maxLength={80} />
        </span>
      </label>
      <button className="ws-button ws-button--primary" disabled={busy}>Crear</button>
    </Form>
  );
}

function ProductForm({
  product,
  options,
  busy,
  canEdit,
  canPrice,
  photoCount,
  defaultSubfamilia,
}: {
  product: Product | null;
  options: ReturnType<typeof categoryOptions>;
  busy: boolean;
  canEdit: boolean;
  canPrice: boolean;
  /** Owner 2026-12-25: nothing is published without a photo. */
  photoCount: number;
  defaultSubfamilia?: string;
}) {
  const amount = (value: string | null | undefined) => (value === null || value === undefined ? '' : String(Number(value)).replace('.', ','));
  return (
    <Form method="post" className="ws-form">
      <input type="hidden" name="intent" value={product ? 'updateProduct' : 'createProduct'} />
      {product && <input type="hidden" name="productId" value={product.id} />}
      <fieldset disabled={!canEdit} className="ws-form ws-catalog__fields">
        <Field label="Nombre">
          <input name="nombre" required defaultValue={product?.nombre} />
        </Field>
        <Field label="Categoría">
          <select name="subfamiliaId" required defaultValue={product?.subfamiliaId ?? defaultSubfamilia ?? ''}>
            <option value="" disabled>Elige una categoría</option>
            {options.map((group) => (
              <optgroup key={group.familia.id} label={group.familia.nombre}>
                {group.subcategories.map((sub) => (
                  <option key={sub.id} value={sub.id}>{sub.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        {product ? (
          <p className="ws-meta">
            <span>Código interno</span>
            <b>{product.codigoInterno}</b>
          </p>
        ) : (
          <Field label="Código interno (opcional)" hint="Si lo dejas vacío lo generamos, por ejemplo BEB-0001.">
            <input name="codigoInterno" maxLength={40} autoCapitalize="characters" />
          </Field>
        )}
        <div className="ws-catalog__pair">
          <Field label="Marca (opcional)">
            <input name="marca" defaultValue={product?.marca ?? ''} />
          </Field>
          <Field label="Código de barras (opcional)">
            <input name="codigoBarras" inputMode="numeric" defaultValue={product?.codigoBarras ?? ''} />
          </Field>
        </div>
        <Field label="Unidad">
          <select name="unidadBase" defaultValue={product?.unidadBase ?? 'UNIDAD'}>
            {UNITS.map((unit) => (
              <option key={unit.value} value={unit.value}>{unit.label}</option>
            ))}
          </select>
        </Field>
        {/* D-CAT-01 A: the IVA rate; saving the form confirms one nobody reviewed yet. */}
        <Field
          label="IVA"
          hint={product && !product.alicuotaIvaRevisada ? 'Sin revisar: confirmala antes de facturar. Al guardar queda revisada.' : 'La alícuota con la que se factura este producto.'}
        >
          <select name="alicuotaIva" defaultValue={product?.alicuotaIva ?? 'IVA_21'}>
            {IVA_RATES.map((rate) => (
              <option key={rate.value} value={rate.value}>{rate.label}</option>
            ))}
          </select>
        </Field>
        {/* OR-B4-046 rule 9: lots with an expiry date only for products that control it. */}
        <input type="hidden" name="controlaVencimiento" value="false" />
        <label className="ws-check">
          <input type="checkbox" name="controlaVencimiento" value="true" defaultChecked={product?.controlaVencimiento ?? false} />
          <span>
            <b>Controla vencimiento</b>
            <small>Al recibir mercadería pide la fecha de cada lote, y sale primero lo que vence antes.</small>
          </span>
        </label>
        {canPrice ? (
          <>
            <PriceFields product={product} amount={amount} />
            <div className="ws-catalog__pair">
              <Field label="Precio mayorista (opcional)">
                <input name="precioMayorista" inputMode="decimal" defaultValue={amount(product?.precioMayorista)} />
              </Field>
              <Field label="Descuento % (opcional)">
                <input name="descuentoPorcentaje" inputMode="decimal" defaultValue={amount(product?.descuentoPorcentaje)} />
              </Field>
            </div>
          </>
        ) : (
          product && (
            <p className="ws-meta">
              <span>Precio de venta</span>
              <b>{formatMoney(product.precioMinorista)}</b>
              <span>Los precios los cambia el Owner o un Administrador.</span>
            </p>
          )
        )}
        <StoreFields product={product} photoCount={photoCount} />
        {canEdit && (
          <button className="ws-button ws-button--primary" disabled={busy}>
            {product ? 'Guardar cambios' : 'Crear producto'}
          </button>
        )}
      </fieldset>
    </Form>
  );
}

/**
 * OR-B4-046: what the store shows of the product. Each checkbox goes after a hidden "false", so
 * unticking it unpublishes; an inactive product, or one Wapsell suspended (OR-B4-065), cannot be
 * published (the API refuses it too).
 */
function StoreFields({ product, photoCount }: { product: Product | null; photoCount: number }) {
  const suspended = Boolean(product?.suspendidoAt);
  const inactive = product ? !product.activo : false;
  // Owner 2026-12-25: nothing is published without a photo (the API refuses it too).
  const noPhoto = photoCount === 0 && !product?.publicado;
  const held = suspended || inactive || noPhoto;
  const why = storeFieldsHint({ suspended, inactive, isNew: !product });
  const hiddenNoPhoto = Boolean(product?.publicado) && photoCount === 0;
  return (
    <fieldset className="ws-new__group ws-catalog__store">
      <legend>En la tienda</legend>
      <input type="hidden" name="publicado" value="false" />
      <label className="ws-check">
        <input type="checkbox" name="publicado" value="true" defaultChecked={product?.publicado ?? false} disabled={held} />
        <span>
          <b>Publicado en la tienda</b>
          <small>{held ? why : 'Se ve y se puede pedir en tu tienda online.'}</small>
        </span>
      </label>
      {hiddenNoPhoto ? (
        <p className="ws-alert" role="status">
          <b>Falta foto:</b> está publicado pero no se ve en la tienda hasta que le subas una foto.
        </p>
      ) : null}
      <input type="hidden" name="destacado" value="false" />
      <label className="ws-check">
        <input type="checkbox" name="destacado" value="true" defaultChecked={product?.destacado ?? false} disabled={held} />
        <span>
          <b>Destacado</b>
          <small>Aparece primero en la tienda. Tiene que estar publicado.</small>
        </span>
      </label>
      <Field label="Descripción para la tienda (opcional)" hint="La lee el cliente en la ficha del producto.">
        <textarea name="descripcion" rows={4} maxLength={DESCRIPTION_MAX} defaultValue={product?.descripcion ?? ''} />
      </Field>
    </fieldset>
  );
}

/** Why «Publicado en la tienda» cannot be ticked, in the order the Business can fix it. */
function storeFieldsHint({ suspended, inactive, isNew }: { suspended: boolean; inactive: boolean; isNew: boolean }) {
  if (suspended) return 'Wapsell lo suspendió: por ahora no se puede publicar.';
  if (inactive) return 'Activá el producto para publicarlo.';
  return isNew ? 'Guardalo y subile una foto: después lo podés publicar.' : 'Subile al menos una foto para publicarlo.';
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="ws-field">
      <span className="ws-field__label">{label}</span>
      <span className="ws-field__control">{children}</span>
      {hint && <span className="ws-field__hint">{hint}</span>}
    </label>
  );
}

/** Cost and price, with the markup as they are typed and the average cost (ADR-DAT-009). */
function PriceFields({ product, amount }: { product: Product | null; amount: (value: string | null | undefined) => string }) {
  const [cost, setCost] = useState(amount(product?.costo));
  const [price, setPrice] = useState(amount(product?.precioMinorista));
  const markup = markupOf(parseArsNumber(price), parseArsNumber(cost));
  const average = product?.costoPromedio;
  return (
    <>
      <div className="ws-catalog__pair">
        <Field label="Costo" hint={average ? `Promedio: ${formatMoney(average)}` : undefined}>
          <input name="costo" inputMode="decimal" required value={cost} onChange={(e) => setCost(e.target.value)} />
        </Field>
        <Field label="Precio de venta">
          <input name="precioMinorista" inputMode="decimal" required value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <p className={`ws-catalog__markup${markup !== null && markup < 0 ? ' is-loss' : ''}`} aria-live="polite">
        {markupLabel(markup)}
      </p>
    </>
  );
}

/** D10: the price that keeps the markup after a new cost; applied or dismissed by who sets prices. */
function SuggestedPrice({ product, canPrice, busy }: { product: Product; canPrice: boolean; busy: boolean }) {
  const suggested = product.precioSugerido ?? '';
  const markup = markupOf(product.precioMinorista, product.costo);
  const today = markup === null ? 'no hay ganancia para calcular' : markup < 0 ? `perdés ${Math.abs(markup)} %` : `ganás ${markup} %`;
  return (
    <section className="ws-catalog__suggested" aria-labelledby="suggested-title">
      <h3 id="suggested-title">Entró con otro costo</h3>
      <p>
        El costo ahora es {formatMoney(product.costo)}. Con el precio de hoy ({formatMoney(product.precioMinorista)}) {today}. Para
        mantener tu ganancia, el precio sugerido es <b>{formatMoney(suggested)}</b>.
      </p>
      {canPrice ? (
        <Form method="post" className="ws-catalog__suggested-actions">
          <input type="hidden" name="intent" value="reviewPrice" />
          <input type="hidden" name="productId" value={product.id} />
          <button className="ws-button ws-button--primary ws-button--auto" name="aplicar" value="true" disabled={busy}>
            Usar {formatMoney(suggested)}
          </button>
          <button className="ws-button ws-button--outline ws-button--auto" name="aplicar" value="false" disabled={busy}>
            Dejar el precio
          </button>
        </Form>
      ) : (
        <p className="ws-meta">Los precios los cambia el Owner o un Administrador.</p>
      )}
    </section>
  );
}
