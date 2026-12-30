import { GoogleButton } from '~/components/auth/GoogleButton';
import { groupBack } from '~/utils/customer-groups';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { buyerSignOutCookie } from '~/services/buyer-session.server';
import { getStoreCustomer, signInCookie, signOutCookie, storeAuth } from '~/services/customer-session.server';
import { whoIsIn, withCookie } from '~/services/store-entry.server';
import {
  cancelCustomerOrder,
  fetchCustomerOrders,
  fetchCustomerPurchases,
  fetchStore,
  payOrder,
  type CustomerOrder,
  type CustomerPurchase,
} from '~/services/store.server';
import { useCartSummary } from '~/hooks/useCartSummary';
import { returnState } from '~/utils/returns';
import { PAYMENT_RETURN, checkoutToPay, paymentOf } from '~/utils/store';
import { formatDateTime, formatMoney, orderState } from '~/utils/format';
import { isActive, orderToTrack } from '~/utils/tracking';
import { checkoutToTransfer } from '~/utils/transferencia';

/**
 * Customer account of one Business store — /tienda/:slug/cuenta (STORE-V1-03).
 * Signed out (ADR-IDN-007): «Continuar con Google» first, email second, and the way into the
 * business side at the bottom. A Wapsell buyer who already is a customer here comes in by
 * themselves (OR-B4-063). Signed in: the customer's orders in this store, their purchases with the
 * returns they asked for (OR-B4-035 rule 1) and sign out.
 */

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `Mi cuenta | ${loaderData.store.nombre}` : 'Tienda no encontrada' },
];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const store = await fetchStore(slug).catch(() => {
    throw new Response('No pudimos cargar la tienda.', { status: 503 });
  });
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  const { customer, buyer, cookie } = await whoIsIn(request, slug);
  const volver = new URL(request.url).searchParams.get('volver');
  // Nothing to ask: on to where they were going.
  if (cookie && volver) return redirect(afterSignIn(slug, volver), withCookie(cookie));
  const google = process.env.GOOGLE_LOGIN_ENABLED === '1';
  const buyerName = buyer?.nombre ?? null;
  const purchasesOf = (jwt: string) => fetchCustomerPurchases(jwt, slug).catch(() => [] as CustomerPurchase[]);
  if (!customer) return data({ store, google, buyerName, customer: null, orders: [] as CustomerOrder[], purchases: [] as CustomerPurchase[], ordersError: null });
  try {
    const [orders, purchases] = await Promise.all([fetchCustomerOrders(customer.jwt, slug), purchasesOf(customer.jwt)]);
    return data(
      { store, google, customer: { nombre: customer.nombre, email: customer.email }, orders, purchases, ordersError: null as string | null },
      withCookie(cookie),
    );
  } catch (error) {
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
      return data(
        { store, google, customer: null, orders: [] as CustomerOrder[], purchases: [] as CustomerPurchase[], ordersError: null },
        { headers: { 'Set-Cookie': await signOutCookie(request) } },
      );
    }
    return data({
      store,
      google,
      customer: { nombre: customer.nombre, email: customer.email },
      orders: [] as CustomerOrder[],
      purchases: [] as CustomerPurchase[],
      ordersError: 'No pudimos cargar tus pedidos.',
    });
  }
}

/**
 * Where to go after signing in: back to the cart or the chat when the customer came from
 * there. Only these known places: never a URL taken from the request.
 */
export function afterSignIn(slug: string, volver: string | null) {
  if (volver === 'carrito') return `/tienda/${slug}?carrito=1`;
  if (volver === 'chat') return `/tienda/${slug}/chat`;
  if (volver === 'chat-bandeja') return `/tienda/${slug}/chat?desde=chats`;
  // Owner 2026-12-26: the customer's groups, and joining one with its link.
  const group = groupBack(slug, volver);
  if (group) return group;
  // OR-B4-055: the link to pay a checkout (sent in the chat) asked to sign in first.
  const checkout = checkoutToPay(volver);
  if (checkout) return `/tienda/${slug}/pagar/${checkout}`;
  // D-PAY-22: the page to pay a checkout by transfer asked to sign in first.
  const transfer = checkoutToTransfer(volver);
  if (transfer) return `/tienda/${slug}/transferencia/${transfer}`;
  // Fase 4: the tracking page asked to sign in first.
  const tracked = orderToTrack(volver);
  if (tracked) return `/tienda/${slug}/pedido/${tracked}`;
  return `/tienda/${slug}/cuenta`;
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const form = await request.formData();
  const intent = String(form.get('intent'));
  const text = (name: string) => String(form.get(name) ?? '').trim();

  if (intent === 'logout') {
    const headers = new Headers({ 'Set-Cookie': await signOutCookie(request) });
    // The Wapsell session too, or they would come right back in by themselves.
    headers.append('Set-Cookie', await buyerSignOutCookie(request));
    return redirect(`/tienda/${slug}`, { headers });
  }

  if (intent === 'cancel') {
    const customer = await getStoreCustomer(request, slug);
    if (!customer) return redirect(`/tienda/${slug}/cuenta`);
    try {
      await cancelCustomerOrder(customer.jwt, slug, text('orderId'));
      return redirect(`/tienda/${slug}/cuenta?cancelado=1`);
    } catch (error) {
      if (error instanceof ApiError) return data({ intent, message: error.message }, { status: error.status });
      throw error;
    }
  }

  if (intent === 'pay') {
    const customer = await getStoreCustomer(request, slug);
    if (!customer) return redirect(`/tienda/${slug}/cuenta`);
    try {
      const { url } = await payOrder(customer.jwt, slug, text('orderId'));
      return redirect(url);
    } catch (error) {
      if (error instanceof ApiError) return data({ intent, message: error.message }, { status: error.status });
      throw error;
    }
  }

  const email = text('email');
  const password = String(form.get('password') ?? '');
  if (!email || !password) return data({ intent, message: 'Completá tu email y tu contraseña.' }, { status: 400 });

  let result;
  if (intent === 'register') {
    const nombre = text('nombre');
    if (nombre.length < 2) return data({ intent, message: 'Contanos tu nombre.' }, { status: 400 });
    if (password.length < 8) return data({ intent, message: 'La contraseña tiene que tener al menos 8 caracteres.' }, { status: 400 });
    result = await storeAuth(slug, 'registro', { nombre, email, password });
  } else if (intent === 'login') {
    result = await storeAuth(slug, 'login', { email, password });
  } else {
    return data({ intent, message: 'Acción desconocida.' }, { status: 400 });
  }

  if (!result.ok && result.pending) return data({ intent, message: result.message, pending: true });
  if (!result.ok) return data({ intent, message: result.message }, { status: 400 });
  return redirect(afterSignIn(slug, text('volver') || null), {
    headers: { 'Set-Cookie': await signInCookie(request, slug, result) },
  });
}

export default function Account() {
  const data = useLoaderData<typeof loader>();
  const { store, google, customer, orders, purchases, ordersError } = data;
  const buyerName = ('buyerName' in data ? data.buyerName : null) as string | null;

  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customer?.nombre ?? null}>
        <Link className="cart-trigger" to={`/tienda/${store.slug}?carrito=1`}>Mi pedido</Link>
      </StoreHeader>
      <section className="account-section">
        {customer ? (
          <>
            <Orders customer={customer} orders={orders} error={ordersError} slug={store.slug} pagosOnline={Boolean(store.pagosOnline)} />
            <Purchases purchases={purchases} slug={store.slug} />
          </>
        ) : (
          <SignIn store={store} google={google} buyerName={buyerName} />
        )}
      </section>
    </main>
  );
}

function SignIn({
  store,
  google,
  buyerName,
}: Readonly<{ store: { nombre: string; slug: string; suspendida?: boolean; pausada?: boolean }; google: boolean; buyerName: string | null }>) {
  const result = useActionData<typeof action>();
  // OR-B4-065: a suspended store takes no new customers; the ones it has still come in.
  const closed = store.suspendida === true;
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const busy = navigation.state !== 'idle';
  const volver = params.get('volver') ?? '';
  const known = afterSignIn(store.slug, volver) !== afterSignIn(store.slug, null);
  const back = known ? `?volver=${encodeURIComponent(volver)}` : '';

  return (
    <>
      <div className="account-intro">
        <span className="eyebrow">TIENDA {store.nombre.toUpperCase()}</span>
        <h1>{closed ? (store.pausada ? 'Esta tienda no está disponible por ahora.' : 'Esta tienda está suspendida.') : 'Ingresá para comprar.'}</h1>
        <p>
          {closed
            ? 'Por ahora no suma clientes nuevos. Si ya tenés una cuenta acá, ingresá para ver tus pedidos.'
            : 'Con tu cuenta confirmás pedidos, tu carrito queda guardado y seguís tus compras.'}
        </p>
      </div>
      <div className="entry">
        {buyerName && !closed ? (
          <a className="entry-google entry-buyer" href={`/tienda/${store.slug}/cuenta/comprador${back}`}>
            Continuar como {buyerName.split(' ')[0]}
          </a>
        ) : null}
        {params.get('error') === 'sesion' ? (
          <output className="form-error">Tu sesión en esta tienda terminó. Ingresá de nuevo.</output>
        ) : null}
        {params.get('error') === 'comprador' && !closed ? (
          <output className="form-error">No pudimos entrar con tu cuenta de Wapsell. Probá de nuevo.</output>
        ) : null}
        {params.get('error') === 'confirmar' ? (
          <output className="form-error">El enlace para confirmar tu email no es válido o venció. Registrate de nuevo y te mandamos otro.</output>
        ) : null}
        {params.get('error') === 'google' ? (
          <output className="form-error">No pudimos ingresar con Google. Probá de nuevo o usá tu email.</output>
        ) : null}
        {google ? (
          <>
            <GoogleButton
              href={`/tienda/${store.slug}/cuenta/google${back}`}
              label="Ingresar o registrarse con Google"
            />
            <p className="entry-divider">o con tu email</p>
          </>
        ) : null}
        <details className="entry-email" open={!google || Boolean(result)}>
          <summary>Continuar con email</summary>
          <div className="account-forms">
            <Form method="post" className="checkout-form account-card" aria-labelledby="login-title">
              <h2 id="login-title">Ya tengo cuenta</h2>
              <input type="hidden" name="intent" value="login" />
              <input type="hidden" name="volver" value={volver} />
              <label>Email<input name="email" type="email" required autoComplete="email" /></label>
              <label>Contraseña<input name="password" type="password" required autoComplete="current-password" /></label>
              {result?.intent === 'login' ? <output className="form-error">{result.message}</output> : null}
              <button className="submit-order" type="submit" disabled={busy}>Ingresar</button>
            </Form>
            {closed ? null : (
              <Form method="post" className="checkout-form account-card" aria-labelledby="register-title">
                <h2 id="register-title">Soy nuevo</h2>
                <input type="hidden" name="intent" value="register" />
                <input type="hidden" name="volver" value={volver} />
                <label>Nombre<input name="nombre" required minLength={2} autoComplete="name" /></label>
                <label>Email<input name="email" type="email" required autoComplete="email" /></label>
                <label>Contraseña <span>(mínimo 8 caracteres)</span><input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
                {result?.intent === 'register' ? (
                  <output className={'pending' in result && result.pending ? 'form-success' : 'form-error'}>{result.message}</output>
                ) : null}
                <button className="submit-order submit-order--dark" type="submit" disabled={busy}>Crear cuenta</button>
              </Form>
            )}
          </div>
        </details>
        <nav className="entry-others" aria-label="Otros accesos">
          <a href="/vender">¿Querés vender en Wapsell? <strong>Creá tu negocio →</strong></a>
          <a href="/es/auth/login">¿Trabajás en una tienda? <strong>Ingresá al panel →</strong></a>
          <small>Si todavía no tenés acceso, pedile una invitación al dueño de la tienda.</small>
        </nav>
        <p className="entry-legal">
          Al continuar, aceptás los <a href="/terminos">Términos</a> y la <a href="/privacidad">Política de privacidad</a>.
        </p>
      </div>
    </>
  );
}

function Orders({
  customer,
  orders,
  error,
  slug,
  pagosOnline,
}: Readonly<{
  customer: { nombre: string; email: string };
  orders: CustomerOrder[];
  error: string | null;
  slug: string;
  pagosOnline: boolean;
}>) {
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  const returned = PAYMENT_RETURN[params.get('pago') ?? ''];
  // OR-B4-063: each business is paid on its own; after one, the way back to the rest.
  const { count: inCart } = useCartSummary();
  // OR-B4-055: a checkout not paid yet can be paid again from here.
  const retry = returned && params.get('pago') !== 'aprobado' ? checkoutToPay(`pagar:${params.get('checkout') ?? ''}`) : null;
  return (
    <>
      <div className="account-intro account-intro--row">
        <div>
          <span className="eyebrow">MI CUENTA</span>
          <h1>Hola, {customer.nombre}</h1>
          <p>{customer.email}</p>
        </div>
        <Form method="post">
          <input type="hidden" name="intent" value="logout" />
          <button type="submit" className="account-logout">Cerrar sesión</button>
        </Form>
      </div>
      <h2 className="account-subtitle">Mis pedidos</h2>
      {returned ? <output className={returned.ok ? 'form-success' : 'form-error'}>{returned.text}</output> : null}
      {retry ? (
        <a className="submit-order submit-order--link" href={`/tienda/${slug}/pagar/${retry}`}>
          Intentar de nuevo con Mercado Pago
        </a>
      ) : null}
      {returned && inCart > 0 ? (
        <p className="wk-note">
          Te quedan productos en tu carrito. <Link to="/carrito">Ver mi carrito</Link>
        </p>
      ) : null}
      {params.get('cancelado') ? (
        <output className="form-success">Cancelaste el pedido. Te devolvemos el dinero por Mercado Pago.</output>
      ) : null}
      {result?.intent === 'pay' || result?.intent === 'cancel' ? <output className="form-error">{result.message}</output> : null}
      {error ? <output className="form-error">{error}</output> : null}
      {!error && orders.length === 0 ? (
        <div className="catalog-state"><span>○</span><p>Todavía no hiciste pedidos. <a href={`/tienda/${slug}#catalogo`}>Ver el catálogo</a></p></div>
      ) : null}
      <ul className="account-orders">
        {orders.map((order) => {
          const state = orderState(order.estado);
          return (
            <li key={order.id} className="account-order">
              <div className="account-order__head">
                <strong>
                  {order.numero ? `Pedido N° ${order.numero} · ` : ''}
                  {formatDateTime(order.createdAt)}
                </strong>
                <span className={`account-chip account-chip--${state.tone}`}>{state.label}</span>
              </div>
              <p>{order.items.map((item) => `${item.cantidad} × ${item.producto}`).join(' · ')}</p>
              <strong className="account-order__total">{formatMoney(order.total)}</strong>
              <OrderPayment order={order} pagosOnline={pagosOnline} busy={navigation.state !== 'idle'} />
              <OrderRefund order={order} busy={navigation.state !== 'idle'} />
              {isActive(order.estado) ? (
                <Link className="submit-order submit-order--link" to={`/tienda/${slug}/pedido/${order.id}`}>
                  Seguir el pedido
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function OrderPayment({ order, pagosOnline, busy }: Readonly<{ order: CustomerOrder; pagosOnline: boolean; busy: boolean }>) {
  const payment = paymentOf(order, pagosOnline);
  if (payment.kind === 'paid') return <span className="account-chip account-chip--success account-order__paid">Pagado</span>;
  if (payment.kind === 'wait') return <small className="account-order__hint">Vas a poder pagarlo online cuando el comercio lo confirme.</small>;
  if (payment.kind === 'none') return null;
  return (
    <Form method="post" className="account-order__pay">
      <input type="hidden" name="intent" value="pay" />
      <input type="hidden" name="orderId" value={order.id} />
      <button className="submit-order" type="submit" disabled={busy}>
        Pagar con Mercado Pago · {formatMoney(payment.remaining)}
      </button>
    </Form>
  );
}

function refundText(refunds: NonNullable<CustomerOrder['reembolsos']>) {
  const total = formatMoney(refunds.reduce((sum, r) => sum + Number(r.monto), 0));
  if (refunds.every((r) => r.estado === 'REALIZADO')) return `Te devolvimos ${total} por Mercado Pago.`;
  if (refunds.some((r) => r.estado === 'FALLIDO')) return `No pudimos devolverte ${total} solos: el negocio te lo devuelve. Escribile por el chat.`;
  return `Te estamos devolviendo ${total} por Mercado Pago.`;
}

/**
 * OR-B4-055 — while the store has not accepted it the customer may cancel; the money of a
 * rejected or cancelled order goes back by itself, and here they see where it is.
 */
function OrderRefund({ order, busy }: Readonly<{ order: CustomerOrder; busy: boolean }>) {
  const refunds = order.reembolsos ?? [];
  if (refunds.length > 0) {
    return <small className="account-order__hint">{refundText(refunds)}</small>;
  }
  if (order.estado !== 'RECIBIDO') return null;
  return (
    <Form method="post" className="account-order__pay">
      <input type="hidden" name="intent" value="cancel" />
      <input type="hidden" name="orderId" value={order.id} />
      <button className="account-logout" type="submit" disabled={busy}>
        Cancelar pedido
      </button>
      <small className="account-order__hint">Podés cancelarlo hasta que el negocio lo acepte. Te devolvemos el dinero.</small>
    </Form>
  );
}

/** OR-B4-035 rule 1 — purchases made at the counter to this customer, and their returns. */
function Purchases({ purchases, slug }: Readonly<{ purchases: CustomerPurchase[]; slug: string }>) {
  const [params] = useSearchParams();
  const requested = params.get('devolucion');
  if (purchases.length === 0 && !requested) return null;
  return (
    <>
      <h2 className="account-subtitle">Mis compras</h2>
      {requested ? (
        <output className="form-success">Pediste la devolución #{requested}. Te avisamos por el chat cuando la revisemos.</output>
      ) : null}
      <ul className="account-orders">
        {purchases.map((purchase) => {
          const returnable = purchase.devolvible && purchase.items.some((i) => i.disponible > 0);
          return (
            <li key={purchase.id} className="account-order">
              <div className="account-order__head">
                <strong>{formatDateTime(purchase.fecha)}</strong>
                {purchase.numero ? <span className="account-order__hint">Compra #{purchase.numero}</span> : null}
              </div>
              <p>{purchase.items.map((item) => `${item.cantidad} × ${item.producto}`).join(' · ')}</p>
              <strong className="account-order__total">{formatMoney(purchase.total)}</strong>
              {purchase.devoluciones.map((r) => {
                const state = returnState(r);
                return (
                  <p key={r.id} className="account-return">
                    Devolución {r.numero ? `#${r.numero}` : ''}: {r.items.map((i) => `${i.cantidad} × ${i.producto}`).join(', ')}{' '}
                    <span className={`account-chip account-chip--${state.tone === 'success' ? 'success' : 'muted'}`}>{state.label}</span>
                  </p>
                );
              })}
              {returnable ? (
                <Link className="account-order__return" to={`/tienda/${slug}/cuenta/devolucion/${purchase.id}`}>
                  Pedir devolución · quedan {purchase.diasParaDevolver} {purchase.diasParaDevolver === 1 ? 'día' : 'días'}
                </Link>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
