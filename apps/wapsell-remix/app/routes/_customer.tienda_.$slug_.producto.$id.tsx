import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useFetcher, useLoaderData, useSearchParams } from 'react-router';
import { useEffect, useState } from 'react';
import { announcePick } from '~/components/cart/CartNotice';
import { ReportLink } from '~/components/customer/ReportLink';
import { ProductAttributes, ProductDescription } from '~/components/store/Publication';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import { hasBlocked } from '~/services/blocks.server';
import { openCreatorLink } from '~/services/creator-link.server';
import { whoIsIn, withCookie } from '~/services/store-entry.server';
import { addToServerCart, fetchStore, fetchStoreProduct } from '~/services/store.server';
import { addOne, readStoredCart, rememberAdded } from '~/utils/cart-storage';
import { formatMoney } from '~/utils/format';
import { pictureProps } from '~/utils/publicacion';
import { addToCart, cartCount, newLine, offerUntil } from '~/utils/store';
import { isCutoutPhoto, storePhotoSrc } from '~/utils/store-browse';
import { adjustStyle } from '~/utils/photo-adjust';

/**
 * OR-B4-047 — the product page of the store: /tienda/:slug/producto/:id. Its price (with the
 * discount), whether there is stock, its description and «Agregar al carrito». Only a product
 * the Business published is found. A customer's pick goes to the cart of their account (OR-B4-029);
 * anyone else's waits in the browser, and «Tu carrito» shows both (OR-B4-063). Up to 5 photos
 * (OR-B4-046 rule 12); reviews come with stage F.
 */

export const meta: MetaFunction<typeof loader> = ({ loaderData }) =>
  loaderData
    ? [
        { title: `${loaderData.product.nombre} | ${loaderData.store.nombre}` },
        { name: 'description', content: (loaderData.product.descripcion ?? `${loaderData.product.nombre} en ${loaderData.store.nombre}.`).slice(0, 155) },
      ]
    : [{ title: 'Producto no encontrado' }];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const opened = await openCreatorLink(request, slug);
  if (opened) return opened;
  const unavailable = () => {
    throw new Response('No pudimos cargar el producto.', { status: 503 });
  };
  const who = whoIsIn(request, slug);
  const [store, product, { customer, cookie }, blocked] = await Promise.all([
    fetchStore(slug).catch(unavailable),
    fetchStoreProduct(slug, params.id ?? '').catch(unavailable),
    who,
    who.then((person) => hasBlocked(person, slug)),
  ]);
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  // OR-B4-065: a suspended store, or one this person blocked, shows no products; its page says why.
  if (store.suspendida || blocked) throw redirect(`/tienda/${slug}`, withCookie(cookie));
  if (!product) throw new Response('Producto no encontrado', { status: 404 });
  return data({ store, product, customer: customer ? { nombre: customer.nombre } : null }, withCookie(cookie));
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) return data({ ok: false, message: 'Ingresá a tu cuenta para guardar tu pedido.', added: null }, { status: 401 });
  const form = await request.formData();
  const cantidad = Math.min(Math.max(Math.trunc(Number(form.get('cantidad')) || 1), 1), 99);
  // F1d: the API checks the presentation belongs to this product and store.
  const presentacionId = String(form.get('presentacionId') ?? '') || null;
  const productoId = params.id ?? '';
  try {
    await addToServerCart(customer.jwt, productoId, cantidad, presentacionId);
    return data({ ok: true, message: '', added: { productoId, presentacionId } });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message, added: null }, { status: error.status });
    throw error;
  }
}

export default function ProductPage() {
  const { store, product, customer } = useLoaderData<typeof loader>();
  const add = useFetcher<typeof action>();
  const [searchParams] = useSearchParams();
  const wanted = searchParams.get('foto');
  const shown = wanted && product.fotos.includes(wanted) ? wanted : (product.fotos[0] ?? null);
  // F1d: «Unidad» or one of the presentations (pack x6…).
  const presentations = product.presentaciones ?? [];
  const [chosenId, setChosenId] = useState('');
  const chosen = presentations.find((p) => p.presentacionId === chosenId) ?? null;
  const canAdd = chosen ? chosen.disponible : product.disponible;
  const base = `/tienda/${store.slug}`;
  const estilo = store.marca?.publicacion;
  const picture = pictureProps(estilo, store.marca?.paleta);
  const say = (motivo?: string) => announcePick({ nombre: product.nombre, ok: motivo === undefined, motivo });
  useEffect(() => {
    if (!add.data) return;
    if (add.data.added) rememberAdded(store.slug, add.data.added);
    say(add.data.ok ? undefined : add.data.message);
    // Only a new answer matters here.
  }, [add.data]);
  /** Without an account in this store it waits in the browser, up to what the store has left. */
  const addHere = () => {
    const lines = readStoredCart(store.slug);
    if (cartCount(addToCart(lines, product, chosen)) === cartCount(lines)) {
      say('Ya tenés en tu carrito todo lo que queda.');
      return;
    }
    const photo = product.fotos[0] ?? null;
    const ok = addOne(store.slug, { ...newLine({ ...product, foto: photo }, chosen), tienda: store.nombre });
    say(ok ? undefined : 'No pudimos agregarlo a tu carrito.');
  };
  const categoryHref = `${base}?cat=${product.categoria.id}`;

  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customer?.nombre ?? null}>
        <a className="cart-trigger" href={`${base}?carrito=1`}>
          Mi pedido
        </a>
      </StoreHeader>

      <article className="product-page">
        <nav className="product-page__crumbs" aria-label="Estás en">
          <Link to={base}>Tienda</Link>
          <span aria-hidden="true">›</span>
          <Link to={categoryHref}>{product.categoria.nombre}</Link>
          {product.subcategoria ? (
            <>
              <span aria-hidden="true">›</span>
              <Link to={`${categoryHref}&sub=${product.subcategoria.id}`}>{product.subcategoria.nombre}</Link>
            </>
          ) : null}
        </nav>

        <div className="product-page__body">
          <div className="product-gallery">
            <div className={`${picture.className} product-page__visual`} style={picture.style}>
              {shown ? (
                <img className={`product-photo${isCutoutPhoto(shown) ? ' is-cutout' : ''}`} style={adjustStyle(product.ajustes?.[product.fotos.indexOf(shown)])} src={storePhotoSrc(store.slug, product.productoId, shown)} alt={product.nombre} />
              ) : (
                <span className="product-initial">{product.nombre.trim().charAt(0).toUpperCase()}</span>
              )}
              {product.oferta ? (
              <span className="discount-tag offer-tag">Oferta -{product.descuentoPorcentaje}%</span>
            ) : product.descuentoPorcentaje ? (
              <span className="discount-tag">-{product.descuentoPorcentaje}%</span>
            ) : null}
              {product.disponible ? null : <span className="unavailable-tag">Sin stock</span>}
              {product.destacado ? <span className="featured-tag">Destacado</span> : null}
            </div>
            {product.fotos.length > 1 ? (
              <ul className="product-gallery__thumbs" aria-label="Fotos del producto">
                {product.fotos.map((id, index) => (
                  <li key={id}>
                    <Link
                      to={`?foto=${encodeURIComponent(id)}`}
                      replace
                      preventScrollReset
                      className={id === shown ? 'is-active' : undefined}
                      aria-label={`Ver foto ${index + 1}`}
                      aria-current={id === shown ? 'true' : undefined}
                    >
                      <img src={storePhotoSrc(store.slug, product.productoId, id)} alt="" loading="lazy" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="product-page__info">
            <span className="product-code">{product.codigoInterno}</span>
            <h1>{product.nombre}</h1>
            {product.marca ? <p className="product-page__brand">{product.marca}</p> : null}
            <div className="product-page__price">
              <strong>{formatMoney(chosen ? chosen.precio : product.precio)}</strong>
              {!chosen && product.precioSinDescuento ? <del>{formatMoney(product.precioSinDescuento)}</del> : null}
              <small>{chosen ? `${chosen.nombre} · ${chosen.factor} u.` : product.unidadBase || 'Unidad'}</small>
            </div>
            {presentations.length > 0 ? (
              <fieldset className="product-page__presentations">
                <legend>¿Cómo lo querés?</legend>
                <label className={chosenId === '' ? 'is-active' : undefined}>
                  <input type="radio" name="presentacion" value="" checked={chosenId === ''} onChange={() => setChosenId('')} />
                  <span>Unidad</span>
                  <small>{formatMoney(product.precio)}</small>
                </label>
                {presentations.map((p) => (
                  <label key={p.presentacionId} className={chosenId === p.presentacionId ? 'is-active' : undefined}>
                    <input
                      type="radio"
                      name="presentacion"
                      value={p.presentacionId}
                      checked={chosenId === p.presentacionId}
                      disabled={!p.disponible}
                      onChange={() => setChosenId(p.presentacionId)}
                    />
                    <span>{p.nombre}</span>
                    <small>{p.disponible ? formatMoney(p.precio) : 'Sin stock'}</small>
                  </label>
                ))}
              </fieldset>
            ) : null}
            {product.oferta ? (
              <p className="product-page__offer">
                <b>{product.oferta.nombre}</b> · {offerUntil(product.oferta.hasta)}
              </p>
            ) : null}
            <p className={`product-page__stock ${product.disponible ? 'is-in' : 'is-out'}`}>
              {product.disponible ? 'Disponible' : 'Sin stock por ahora'}
            </p>

            {customer ? (
              <add.Form method="post">
                <input type="hidden" name="cantidad" value="1" />
                <input type="hidden" name="presentacionId" value={chosenId} />
                <button className="submit-order" type="submit" disabled={!canAdd || add.state !== 'idle'}>
                  {add.state === 'idle' ? 'Agregar al carrito' : 'Agregando…'}
                </button>
              </add.Form>
            ) : (
              <button className="submit-order" type="button" disabled={!canAdd} onClick={addHere}>
                Agregar al carrito
              </button>
            )}

            <ProductAttributes attributes={product.atributos} layout={estilo?.atributos} />
            <ProductDescription text={product.descripcion} layout={estilo?.descripcion} />
            <ReportLink reported={{ tipo: 'PRODUCTO', tienda: store.slug, productoId: product.productoId }}>Reportar este producto</ReportLink>
          </div>
        </div>

        <Link className="product-page__back" to={base}>
          ← Volver a la tienda
        </Link>
      </article>

      <a className="chat-fab" href={`${base}/chat`}>
        <span aria-hidden="true">💬</span> Escribinos
      </a>
    </main>
  );
}
