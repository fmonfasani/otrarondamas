import { data, type ActionFunctionArgs, type ClientLoaderFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useFetcher, useLoaderData } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { CatalogControls } from '~/components/store/CatalogControls';
import { BlockedStore } from '~/components/customer/Blocks';
import { StoreHeader } from '~/components/store/StoreHeader';
import { StoreSearch } from '~/components/store/StoreSearch';
import { CheckoutDelivery, type DeliveryState } from '~/components/store/CheckoutDelivery';
import { mapTiles } from '~/services/map.server';
import { deliveryChoiceFrom, pesos } from '~/utils/envios';
import maplibreStyles from '../styles/maplibre-gl.css?url';
import mapStyles from '../styles/map.css?url';
import checkoutStyles from '../styles/checkout.css?url';
import tiendasStyles from '../styles/tiendas.css?url';
import { profileTabOf, StoreInfo, StoreProfileHeader, StoreReviews, SuspendedStore } from '~/components/tiendas/StoreProfile';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer, signOutCookie } from '~/services/customer-session.server';
import { hasBlocked } from '~/services/blocks.server';
import { creatorCodeFrom, openCreatorLink, savedCreatorCode } from '~/services/creator-link.server';
import { whoIsIn, withCookie } from '~/services/store-entry.server';
import { fetchStore, fetchStoreCatalog, fetchStoreCombos, fetchStoreRatings, loadServerCart, placeCustomerOrder } from '~/services/store.server';
import { addCombo, cartCombos, comboWhat, type StoreCombo } from '~/utils/combos';
import { isSaving, saveAll, saveSoon } from '~/utils/cart-saver';
import { readStoredCart, rememberStore, settleStoredCart, writeStoredCart } from '~/utils/cart-storage';
import { formatMoney } from '~/utils/format';
import { paymentMethodOf, paymentMethods, type PaymentMethod } from '~/utils/transferencia';
import { pictureProps } from '~/utils/publicacion';
import {
  draftLines,
  draftSavings,
  addToCart,
  cartCount,
  cartTotal,
  itemsJson,
  linesFromServer,
  baseUnits,
  lineKey,
  mergeCarts,
  offerUntil,
  parseItems,
  saveStoreCart,
  setQuantity,
  withCatalogPrices,
  type CartLine,
  type StoreProduct,
} from '~/utils/store';
import { EMPTY_LISTING, appendPage, linkWith, listingQuery, isCutoutPhoto, productHref, storePhotoSrc, type StoreListing } from '~/utils/store-browse';
import { adjustStyle } from '~/utils/photo-adjust';

/**
 * Store of one Business — /tienda/:slug (STORE-V1-03).
 *
 * Anyone browses the catalog and fills a cart; without an account the cart lives in the
 * browser. Signing in saves it to the customer's account (server cart, OR-B4-029) so the
 * business sees it too, and only a signed-in customer confirms an order, which is filed
 * under their account. The Business comes from the slug, never from a configured id. This is the
 * store's part of «Tu carrito» (OR-B4-063), and where it is paid.
 *
 * OR-B4-047 — a practical store: search with suggestions, categories with counts, filters, order
 * and «Ver más», all kept in the address so a search can be shared.
 */

export const links = () => [
  { rel: 'stylesheet', href: maplibreStyles },
  { rel: 'stylesheet', href: mapStyles },
  { rel: 'stylesheet', href: checkoutStyles },
  { rel: 'stylesheet', href: tiendasStyles },
];

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `${loaderData.store.nombre} | Tienda online` : 'Tienda no encontrada' },
  { name: 'description', content: loaderData ? `Explorá el catálogo de ${loaderData.store.nombre} y hacé tu pedido.` : '' },
];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const opened = await openCreatorLink(request, slug);
  if (opened) return opened;
  const url = new URL(request.url);
  const query = listingQuery(url);
  const tab = profileTabOf(url);
  let store: Awaited<ReturnType<typeof fetchStore>>;
  try {
    store = await fetchStore(slug);
  } catch {
    throw new Response('No pudimos cargar la tienda.', { status: 503 });
  }
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });

  // P04-V05: the store's real ratings (header and Opiniones tab); a failed read shows none.
  const who = whoIsIn(request, slug);
  const [catalog, { customer, buyer, cookie }, ratings, blocked, combos, link] = await Promise.all([
    fetchStoreCatalog(slug, query).then(
      (listing) => ({ listing, error: null as string | null }),
      () => ({ listing: EMPTY_LISTING, error: 'No pudimos cargar el catálogo. Intentá nuevamente en unos minutos.' }),
    ),
    who,
    fetchStoreRatings(slug).catch(() => null),
    who.then((person) => hasBlocked(person, slug)),
    // SSD-CAT-COMBO-001 COMBO-V03: the store's combos; none when the read fails.
    store.suspendida ? Promise.resolve([] as StoreCombo[]) : fetchStoreCombos(slug),
    savedCreatorCode(request, slug),
  ]);
  const page = { store, blocked, ...catalog, query: query.toString(), tab, ratings, tiles: mapTiles(), combos, recomendado: link?.codigo ?? '' };

  let savedCart: CartLine[] = [];
  if (customer) {
    try {
      savedCart = withCatalogPrices(linesFromServer(await loadServerCart(customer.jwt)), catalog.listing.productos);
    } catch (error) {
      // An expired or revoked customer session: continue as a visitor.
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        return data({ ...page, customer: null, buyer: false, savedCart }, withCookie(await signOutCookie(request)));
      }
    }
  }
  return data({ ...page, customer: customer ? { nombre: customer.nombre } : null, buyer: buyer !== null, savedCart }, withCookie(cookie));
}

/** What was just picked on another screen reaches the account before reading it. */
export async function clientLoader({ serverLoader }: ClientLoaderFunctionArgs) {
  await saveAll();
  return serverLoader<typeof loader>();
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const form = await request.formData();
  const intent = String(form.get('intent'));
  const customer = await getStoreCustomer(request, slug);
  if (!customer) {
    return data({ intent, ok: false, message: 'Ingresá a tu cuenta para confirmar el pedido.' }, { status: 401 });
  }
  const items = parseItems(form.get('items'));
  if (!items) return data({ intent, ok: false, message: 'El carrito no es válido.' }, { status: 400 });
  try {
    if (intent === 'order') {
      if (!items.length) return data({ intent, ok: false, message: 'Agregá al menos un producto.' }, { status: 400 });
      // OR-B4-054, fase 2b: delivery or pickup, checked again by the API (it computes the fee).
      const entrega = deliveryChoiceFrom(form.get('entrega'));
      if (entrega === 'invalid') return data({ intent, ok: false, message: 'Revisá la dirección de entrega.' }, { status: 400 });
      // OR-B4-055: the cart closes into a checkout; the customer pays it in Mercado Pago and the
      // store's order is born with the approved payment.
      // P04-V03: the customer's notes for the store, up to 500.
      const observaciones = String(form.get('observaciones') ?? '').trim().slice(0, 500);
      // D-PAY-22: Mercado Pago, or a transfer to the store's account (the API checks the store takes it).
      const medio = paymentMethodOf(form.get('medio'));
      // SSD-ATR-001: who recommended the store; a bad code never stops the order.
      const recomendado = await creatorCodeFrom(request, slug, form.get('codigoAtribucion'));
      const placed = await placeCustomerOrder(customer.jwt, slug, items, entrega ?? undefined, observaciones || undefined, medio, recomendado);
      if (medio === 'transferencia') {
        return data({ intent, ok: true, message: 'Te mostramos los datos para transferir…', pagar: `/tienda/${slug}/transferencia/${placed.checkoutId}` });
      }
      return data({ intent, ok: true, message: 'Te llevamos a Mercado Pago para pagar…', pagar: placed.pagar ?? '' });
    }
  } catch (error) {
    if (error instanceof ApiError) return data({ intent, ok: false, message: error.message }, { status: error.status });
    throw error;
  }
  return data({ intent, ok: false, message: 'Acción desconocida.' }, { status: 400 });
}

/** The button that closes the cart, for the way the customer pays. */
function submitLabel(method: PaymentMethod | null, idle: boolean, amount: number) {
  if (method === 'transferencia') return idle ? `Pagar ${formatMoney(amount)} por transferencia` : 'Preparando los datos…';
  return idle ? `Pagar ${formatMoney(amount)} con Mercado Pago` : 'Abriendo Mercado Pago…';
}

/** Each store starts with its own cart, also when going from one to another. */
export default function StoreRoute() {
  const { store, blocked, customer } = useLoaderData<typeof loader>();
  if (blocked) return <BlockedStore store={store} customerName={customer?.nombre ?? null} />;
  if (store.suspendida) return <SuspendedStore store={store} customerName={customer?.nombre ?? null} />;
  return <Store key={store.slug} />;
}

function Store() {
  const { store, listing, error, query: queryString, tab, ratings, customer, buyer, savedCart, tiles, combos, recomendado } = useLoaderData<typeof loader>();
  const query = new URLSearchParams(queryString);
  const base = `/tienda/${store.slug}`;
  const { products, nextPage, loadMore, loadingMore, moreError } = useListing(base, listing, query);
  const order = useFetcher<typeof action>();
  const signedIn = Boolean(customer);
  const { cart, setCart, emptiedOnServer } = usePersistentCart(store, signedIn, savedCart, listing.productos);
  const [cartOpen, setCartOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  // OR-B4-054: the store says how orders can be received; a store set up before keeps pickup.
  const offers = store.entrega ?? { envio: false, retiro: true };
  const [delivery, setDelivery] = useState<DeliveryState>({ choice: null, fee: 0, ready: false });
  // D-PAY-22: how the customer pays; the first way the store offers until they pick another.
  const methods = paymentMethods(store);
  const [method, setMethod] = useState<PaymentMethod | null>(methods[0] ?? null);

  useEffect(() => {
    if (new URL(window.location.href).searchParams.get('carrito') === '1') setCartOpen(true);
  }, []);

  useEffect(() => {
    if (order.data?.intent === 'order' && order.data.ok) {
      setConfirmation(order.data.message);
      emptiedOnServer();
      // OR-B4-055: off to pay; the order reaches the store when it is paid (Mercado Pago approves
      // it, or the store confirms the transfer).
      if ('pagar' in order.data && typeof order.data.pagar === 'string' && order.data.pagar) window.location.assign(order.data.pagar);
    }
    // Only a new order answer matters here.
  }, [order.data]);

  const stockOf = (productoId: string) => products.find((p) => p.productoId === productoId)?.stockTotal ?? Infinity;
  // F1d: how many more of this line fit, counting every line of the same product in units.
  const roomFor = (line: CartLine) =>
    Math.floor((stockOf(line.productoId) - cart.filter((other) => other.productoId === line.productoId).reduce((sum, other) => sum + baseUnits(other), 0)) / (line.factor ?? 1));
  // SSD-CAT-COMBO-001 (BR-COMBO-010): what the combos the cart completes save; the checkout charges it.
  const inCombos = cartCombos(cart, combos);
  const comboSaving = inCombos.reduce((sum, c) => sum + c.ahorro, 0) / 100;
  const total = cartTotal(cart) - comboSaving;
  const savings = draftSavings(draftLines(cart, products));
  const addComboToCart = (combo: StoreCombo) => {
    const priceOf = (productoId: string) => products.find((p) => p.productoId === productoId)?.precio ?? null;
    setCart((lines) => addCombo(lines, combo, priceOf, (part, precio) => ({ productoId: part.productoId, nombre: part.nombre, precio, cantidad: part.cantidad, foto: part.foto })));
    setCartOpen(true);
  };
  const items = itemsJson(cart);

  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customer?.nombre ?? null}>
        <button className="cart-trigger" type="button" onClick={() => setCartOpen(!cartOpen)}>
          Mi pedido <span>{cartCount(cart)}</span>
        </button>
      </StoreHeader>

      {confirmation ? (
        <output className="order-confirmation">
          <strong>Pedido enviado</strong>
          <span>{confirmation}</span>
          <button type="button" onClick={() => setConfirmation('')} aria-label="Cerrar confirmación">×</button>
        </output>
      ) : null}

      <StoreProfileHeader store={store} tab={tab} ratings={ratings} />

      {tab === 'info' ? <StoreInfo store={store} /> : null}
      {tab === 'opiniones' ? <StoreReviews store={store} ratings={ratings} /> : null}

      {tab === 'catalogo' || tab === 'ofertas' ? (
      <section className="catalog-section" id="catalogo">
        <div className="section-heading">
          <div><span className="eyebrow">SELECCIÓN DEL COMERCIO</span><h2>El catálogo</h2></div>
          <span className="product-count">{listing.total === 1 ? '1 producto' : `${listing.total} productos`}</span>
        </div>
        {tab === 'catalogo' && combos.length > 0 && queryString === '' ? <StoreCombos slug={store.slug} combos={combos} onAdd={addComboToCart} /> : null}
        <StoreSearch slug={store.slug} defaultValue={query.get('q') ?? ''} orden={query.get('orden')} />
        <CatalogControls base={base} query={query} listing={listing} />

        <Catalog
          slug={store.slug}
          products={products}
          picture={pictureProps(store.marca?.publicacion, store.marca?.paleta)}
          error={error}
          filtered={queryString !== ''}
          clearHref={base}
          onAdd={(product) => { setCart((lines) => addToCart(lines, product)); setCartOpen(true); }}
        />
        {nextPage ? (
          <div className="load-more">
            <span>Mostrando {products.length} de {listing.total}</span>
            <a
              href={linkWith(base, query, { pagina: String(nextPage) })}
              onClick={(event) => { event.preventDefault(); loadMore(); }}
              aria-disabled={loadingMore}
            >
              {loadingMore ? 'Cargando…' : 'Ver más'}
            </a>
            {moreError ? <output className="form-error">{moreError}</output> : null}
          </div>
        ) : null}
      </section>
      ) : null}

      <a className="chat-fab" href={`/tienda/${store.slug}/chat`}>
        <span aria-hidden="true">💬</span> Escribinos
      </a>

      <footer className="store-footer">
        <span>{store.nombre}</span>
        <span>Tienda online hecha con Wapsell.</span>
      </footer>

      {cartOpen ? (
        <div className="cart-backdrop">
          <button type="button" className="cart-dismiss" aria-label="Cerrar carrito" onClick={() => setCartOpen(false)} />
          <aside className="cart-panel" aria-label="Tu pedido">
            <div className="cart-heading">
              <div><span className="eyebrow">TU COMPRA</span><h2>Mi pedido</h2>{cart.length ? <span className="draft-badge">Borrador · {cartCount(cart) === 1 ? '1 unidad' : `${cartCount(cart)} unidades`}</span> : null}</div>
              <button type="button" className="close-cart" onClick={() => setCartOpen(false)} aria-label="Cerrar carrito">×</button>
            </div>
            {cart.length === 0 ? <p className="empty-cart">Todavía no agregaste productos.</p> : (
              <>
                <div className="cart-lines">
                  {draftLines(cart, products).map((line) => (
                    <div className="cart-line" key={lineKey(line)}>
                      {line.foto ? (
                        <img className="cart-line__photo" src={storePhotoSrc(store.slug, line.productoId, line.foto)} alt="" loading="lazy" />
                      ) : (
                        <span className="cart-line__photo cart-line__photo--empty" aria-hidden="true">{line.nombre.charAt(0)}</span>
                      )}
                      <div className="line-copy">
                        <strong>{line.nombre}</strong>
                        {line.presentacion ? <small className="cart-line__presentation">{line.presentacion}</small> : null}
                        <span>
                          {line.antes ? <del>{formatMoney(line.antes)}</del> : null} {formatMoney(line.precio)} c/u
                        </span>
                        {line.aviso ? <small className={line.aviso.startsWith('Sin') ? 'line-alert' : 'line-few'}>{line.aviso}</small> : null}
                        <button type="button" className="line-remove" onClick={() => setCart((lines) => setQuantity(lines, lineKey(line), 0))}>
                          Quitar
                        </button>
                      </div>
                      <div className="line-side">
                        <div className="quantity-control">
                          <button type="button" onClick={() => setCart((lines) => setQuantity(lines, lineKey(line), line.cantidad - 1))} aria-label={`Restar ${line.nombre}`}>−</button>
                          <span>{line.cantidad}</span>
                          <button type="button" disabled={roomFor(line) < 1} onClick={() => setCart((lines) => setQuantity(lines, lineKey(line), line.cantidad + 1))} aria-label={`Sumar ${line.nombre}`}>+</button>
                        </div>
                        <b>{formatMoney(line.importe)}</b>
                      </div>
                    </div>
                  ))}
                </div>
                <button type="button" className="line-add" onClick={() => setCartOpen(false)}>+ Agregar más productos</button>
                {signedIn ? (
                  <CheckoutDelivery
                    slug={store.slug}
                    offers={offers}
                    center={store.centro ?? null}
                    tiles={tiles}
                    storeAddress={store.contacto?.direccion}
                    onChange={setDelivery}
                  />
                ) : null}
                {inCombos.map((c) => (
                  <div className="cart-total cart-total--part cart-combo" key={c.id}>
                    <span>Combo {c.nombre}{c.veces > 1 ? ` × ${c.veces}` : ''}</span>
                    <strong>− {formatMoney(c.ahorro / 100)}</strong>
                  </div>
                ))}
                <div className="cart-total cart-total--part"><span>Subtotal</span><strong>{formatMoney(total)}</strong></div>
                {savings > 0 ? <p className="draft-savings">Ya incluye {formatMoney(savings)} de descuentos.</p> : null}
                {delivery.fee > 0 ? (
                  <div className="cart-total cart-total--part"><span>Envío</span><strong>{formatMoney(delivery.fee)}</strong></div>
                ) : null}
                <div className="cart-total">
                  <span>{delivery.fee > 0 ? 'Total con envío' : 'Total estimado'}</span>
                  <strong>{formatMoney(total + delivery.fee)}</strong>
                </div>
                {signedIn ? (
                  <order.Form method="post" className="checkout-form">
                    <input type="hidden" name="intent" value="order" />
                    <input type="hidden" name="items" value={items} />
                    <input type="hidden" name="entrega" value={delivery.choice ? JSON.stringify(delivery.choice) : ''} />
                    <label className="checkout-notes">
                      <span>Observaciones para el negocio (opcional)</span>
                      <textarea name="observaciones" maxLength={500} rows={2} placeholder="Ej.: sin hielo, tocar timbre 2B" />
                    </label>
                    <label className="checkout-notes">
                      <span>¿Te recomendó alguien? Código (opcional)</span>
                      <input name="codigoAtribucion" defaultValue={recomendado} maxLength={20} autoCapitalize="characters" autoComplete="off" placeholder="Ej.: JUANA10" />
                    </label>
                    <p className="checkout-as">Pedís como <strong>{customer?.nombre}</strong>. El comercio te contacta con los datos de tu cuenta.</p>
                    {methods.length > 1 ? (
                      <fieldset className="checkout-method">
                        <legend>Cómo pagás</legend>
                        <label>
                          <input type="radio" name="medio" value="MERCADOPAGO" checked={method === 'MERCADOPAGO'} onChange={() => setMethod('MERCADOPAGO')} />
                          <span>Mercado Pago</span>
                        </label>
                        <label>
                          <input type="radio" name="medio" value="transferencia" checked={method === 'transferencia'} onChange={() => setMethod('transferencia')} />
                          <span>Transferencia bancaria</span>
                        </label>
                      </fieldset>
                    ) : (
                      <input type="hidden" name="medio" value={method ?? ''} />
                    )}
                    {order.data && !order.data.ok ? <output className="form-error">{order.data.message}</output> : null}
                    {method ? null : (
                      <output className="form-error">Este negocio todavía no cobra online. Escribile por el chat para coordinar tu pedido.</output>
                    )}
                    <button className="submit-order" type="submit" disabled={order.state !== 'idle' || !delivery.ready || !method}>
                      {submitLabel(method, order.state === 'idle', total + delivery.fee)}
                    </button>
                    {delivery.fee > 0 ? <small>El envío ({pesos(delivery.fee)}) es todo para el repartidor.</small> : null}
                    <small>
                      {method === 'transferencia'
                        ? 'Después de transferir, el negocio confirma que le llegó y recibe tu pedido.'
                        : 'El negocio recibe tu pedido cuando Mercado Pago aprueba el pago.'}
                    </small>
                  </order.Form>
                ) : (
                  <SignInToOrder store={store} buyer={buyer} />
                )}
              </>
            )}
          </aside>
        </div>
      ) : null}
    </main>
  );
}

/** Someone with a Wapsell account only has to say yes; anyone else signs in first. */
function SignInToOrder({ store, buyer }: Readonly<{ store: { nombre: string; slug: string }; buyer: boolean }>) {
  const account = `/tienda/${store.slug}/cuenta`;
  return (
    <div className="checkout-form">
      <p className="checkout-as">
        {buyer
          ? `Al continuar, ${store.nombre} recibe tu nombre y tu email para preparar tu pedido.`
          : 'Para confirmar el pedido ingresá a tu cuenta o creá una. Tu carrito se guarda.'}
      </p>
      <a className="submit-order submit-order--link" href={buyer ? `${account}/comprador?volver=carrito` : `${account}?volver=carrito`}>
        {buyer ? 'Continuar' : 'Ingresar para confirmar'}
      </a>
    </div>
  );
}

/**
 * The cart, saved where it belongs: in the browser for a visitor, in the account once signed in.
 * What this browser holds joins the account's cart, and stays here until the account has it. The
 * cart as first loaded is already saved, so that run is skipped; so is the reset after an order
 * (the API already emptied it).
 */
function usePersistentCart(store: { slug: string; nombre: string }, signedIn: boolean, savedCart: CartLine[], products: StoreProduct[]) {
  const { slug } = store;
  const [cart, setCart] = useState<CartLine[]>(savedCart);
  const latest = useRef(cart);
  const skipSave = useRef(true);

  useEffect(() => {
    if (signedIn) rememberStore(slug, savedCart);
    const stored = readStoredCart(slug);
    if (stored.length > 0) setCart(withCatalogPrices(mergeCarts(stored, savedCart), products));
    // Runs once per store and sign-in state.
  }, [slug, signedIn]);

  useEffect(() => {
    latest.current = cart;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    const kept = cart.map((line) => ({ ...line, tienda: store.nombre }));
    writeStoredCart(slug, kept);
    if (!signedIn) return;
    rememberStore(slug, cart);
    saveSoon(slug, async () => {
      await saveStoreCart(slug, cart);
      if (latest.current === cart) settleStoredCart(slug, kept);
    });
    // Only cart changes matter here.
  }, [cart, signedIn, slug]);

  const emptiedOnServer = () => {
    skipSave.current = true;
    setCart([]);
    writeStoredCart(slug, []);
    rememberStore(slug, []);
    // A save still on its way would bring back what was just ordered.
    if (isSaving(slug)) saveSoon(slug, () => saveStoreCart(slug, []), 0);
  };
  return { cart, setCart, emptiedOnServer };
}

/**
 * The products on screen: the page the address asked for, plus the next ones «Ver más» brings
 * (without reloading the store). A new search or filter starts over.
 */
function useListing(base: string, listing: StoreListing, query: URLSearchParams) {
  const more = useFetcher<StoreListing>();
  const [shown, setShown] = useState(listing.productos);
  const [page, setPage] = useState(listing.pagina);
  const [moreError, setMoreError] = useState('');
  useEffect(() => {
    setShown(listing.productos);
    setPage(listing.pagina);
    setMoreError('');
  }, [listing]);
  useEffect(() => {
    if (!more.data) return;
    const next = more.data;
    if (next.error) {
      setMoreError(next.error);
      return;
    }
    setMoreError('');
    setShown((current) => appendPage(current, next.productos));
    setPage(next.pagina);
  }, [more.data]);
  const nextPage = page < listing.paginas ? page + 1 : null;
  const loadMore = () => {
    if (nextPage && more.state === 'idle') more.load(linkWith(`${base}/listado`, query, { pagina: String(nextPage) }));
  };
  return { products: shown, nextPage, loadMore, loadingMore: more.state !== 'idle', moreError };
}

function Catalog({
  slug,
  products,
  picture,
  error,
  filtered,
  clearHref,
  onAdd,
}: Readonly<{ slug: string; products: StoreProduct[]; picture: ReturnType<typeof pictureProps>; error: string | null; filtered: boolean; clearHref: string; onAdd: (product: StoreProduct) => void }>) {
  if (error) return <output className="catalog-state"><span>!</span><p>{error}</p></output>;
  if (products.length === 0) {
    return (
      <div className="catalog-state">
        <span>○</span>
        {filtered ? (
          <p>
            No encontramos productos con esa búsqueda o esos filtros. <Link to={clearHref} preventScrollReset>Ver todo el catálogo</Link>
          </p>
        ) : (
          <p>Esta tienda todavía no publicó productos. Escribinos por el chat y te ayudamos.</p>
        )}
      </div>
    );
  }
  return (
    <div className="product-grid">
      {products.map((product) => (
        <article className="product-card" key={product.productoId}>
          <Link {...picture} to={productHref(slug, product.productoId)} aria-label={`Ver ${product.nombre}`}>
            {product.foto ? (
              <img className={`product-photo${isCutoutPhoto(product.foto) ? ' is-cutout' : ''}`} style={adjustStyle(product.fotoAjuste)} src={storePhotoSrc(slug, product.productoId, product.foto)} alt="" loading="lazy" />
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
          </Link>
          <div className="product-info">
            <span className="product-code">{product.codigoInterno || 'PRODUCTO'}</span>
            <h3><Link to={productHref(slug, product.productoId)}>{product.nombre}</Link></h3>
            <div className="product-bottom">
              <div>
                <strong>{formatMoney(product.precio)}</strong>
                {product.precioSinDescuento ? <del>{formatMoney(product.precioSinDescuento)}</del> : null}
                <small>{product.oferta ? `Oferta ${offerUntil(product.oferta.hasta)}` : product.unidadBase || 'Unidad'}</small>
              </div>
              <button type="button" className="add-button" disabled={!product.disponible} onClick={() => onAdd(product)} aria-label={`Agregar ${product.nombre}`}>+</button>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

/**
 * SSD-CAT-COMBO-001 COMBO-V03 — the store's combos, above the catalog: the photos of their
 * products, the price, what they save and «Agregar combo», which puts the products in the cart.
 */
function StoreCombos({ slug, combos, onAdd }: Readonly<{ slug: string; combos: StoreCombo[]; onAdd: (combo: StoreCombo) => void }>) {
  return (
    <section className="store-combos" aria-labelledby="store-combos-title">
      <h3 id="store-combos-title">Combos</h3>
      <div className="store-combos__row">
        {combos.map((combo) => (
          <article className="store-combo" key={combo.id}>
            <div className="store-combo__photos" aria-hidden="true">
              {combo.componentes.slice(0, 4).map((part) =>
                part.foto ? (
                  <img key={part.productoId} src={storePhotoSrc(slug, part.productoId, part.foto)} alt="" loading="lazy" />
                ) : (
                  <span key={part.productoId}>{part.nombre.trim().charAt(0).toUpperCase()}</span>
                ),
              )}
            </div>
            <div className="store-combo__info">
              <h4>{combo.nombre}</h4>
              <p>{comboWhat(combo.componentes)}</p>
              {combo.descripcion ? <p>{combo.descripcion}</p> : null}
              <div className="store-combo__price">
                <strong>{formatMoney(combo.precio)}</strong>
                <del>{formatMoney(combo.precioPorSeparado)}</del>
              </div>
              <small>Ahorrás {formatMoney(combo.ahorro)}</small>
              <button type="button" className="store-combo__add" onClick={() => onAdd(combo)} aria-label={`Agregar combo ${combo.nombre}`}>
                Agregar combo
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
