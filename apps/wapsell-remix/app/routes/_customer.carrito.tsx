import { useState } from 'react';
import {
  data,
  Link,
  useLoaderData,
  useNavigate,
  useRevalidator,
  type ClientLoaderFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { ShoppingCart } from 'lucide-react';
import { CartStoreCard } from '~/components/cart/CartStoreCard';
import { useCartGroups } from '~/hooks/useCartGroups';
import { buyerSignOutCookie, getBuyer } from '~/services/buyer-session.server';
import { cartElsewhere, savedCarts } from '~/services/cart.server';
import { groupTotal, payHref, type CartGroup } from '~/utils/cart';
import { isSaving, saveAll } from '~/utils/cart-saver';
import { formatMoney } from '~/utils/format';
import { trackP02 } from '~/utils/tiendas';
import cartStyles from '../styles/cart.css?url';

export const links = () => [{ rel: 'stylesheet', href: cartStyles }];
export const meta: MetaFunction = () => [{ title: 'Tu carrito · Wapsell' }];

const PRIVATE = { 'Cache-Control': 'private, no-store' };

/**
 * App Cliente — «Tu carrito» (OR-B4-063, Owner 2026-12-23): what the customer picked in every store,
 * together and by store. Each store charges and delivers its own part. Anyone can use it: a
 * visitor's cart lives in the browser, and paying is what asks for an account.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const saved = buyer ? await savedCarts(buyer) : null;
  if (saved?.ok) return data({ signedIn: true, saved: saved.data.tiendas, elsewhere: null }, { headers: PRIVATE });
  if (saved && saved.status !== 401) return data({ signedIn: true, saved: null, elsewhere: null }, { headers: PRIVATE });
  const headers = new Headers(PRIVATE);
  // The session ended: the cart goes on as a visitor's.
  if (saved) headers.set('Set-Cookie', await buyerSignOutCookie(request));
  return data({ signedIn: false, saved: [], elsewhere: await cartElsewhere(request) }, { headers });
}

/** What was just changed on another screen reaches the account before reading it. */
export async function clientLoader({ serverLoader }: ClientLoaderFunctionArgs) {
  await saveAll();
  return serverLoader<typeof loader>();
}

export default function CartPage() {
  const { signedIn, saved, elsewhere } = useLoaderData<typeof loader>();
  const { groups, change, ready, unsaved, retry } = useCartGroups(saved);
  const [leaving, setLeaving] = useState<string | null>(null);
  const navigate = useNavigate();

  const pay = async (event: React.MouseEvent, slug: string, cargando: boolean) => {
    trackP02('cart_checkout_started', { tienda: slug });
    if (!cargando && !isSaving(slug)) return;
    event.preventDefault();
    setLeaving(slug);
    if (await ready(slug)) await navigate(payHref(slug, signedIn));
    setLeaving(null);
  };

  return (
    <main className="wc-page wk">
      <h1 className="wc-page__title">Tu carrito</h1>
      {groups && groups.length > 1 ? (
        <p className="wc-page__lead">Tenés productos de {groups.length} negocios. Cada uno cobra y entrega lo suyo.</p>
      ) : null}
      {elsewhere ? (
        <p className="wk-note">
          En tu cuenta de {elsewhere.nombre} tenés {elsewhere.productos === 1 ? '1 producto guardado' : `${elsewhere.productos} productos guardados`}.{' '}
          <Link to={`/tienda/${elsewhere.slug}?carrito=1`}>Ver mi pedido</Link>
        </p>
      ) : null}
      {unsaved ? (
        <p className="wk-note wk-note--alert" role="alert">
          No pudimos actualizar tu carrito. Revisá tu conexión.{' '}
          <button type="button" onClick={retry}>
            Probar de nuevo
          </button>
        </p>
      ) : null}
      {saved === null ? <CouldNotRead /> : null}
      {saved !== null && groups === null ? <output className="wk-wait">Abriendo tu carrito…</output> : null}
      {groups?.length === 0 && !elsewhere ? <EmptyCart /> : null}
      {groups?.map((group) => (
        <CartStoreCard
          key={group.slug}
          group={group}
          payTo={payHref(group.slug, signedIn)}
          leaving={leaving === group.slug}
          onChange={(lineas) => change(group, lineas)}
          onPay={(event) => void pay(event, group.slug, group.cargando)}
        />
      ))}
      {groups && groups.length > 0 ? <CartFoot groups={groups} signedIn={signedIn} /> : null}
    </main>
  );
}

function CartFoot({ groups, signedIn }: Readonly<{ groups: CartGroup[]; signedIn: boolean }>) {
  return (
    <footer className="wk-foot">
      {groups.length > 1 ? (
        <p className="wk-foot__total">
          En total <strong>{formatMoney(groups.reduce((sum, group) => sum + groupTotal(group), 0))}</strong>
        </p>
      ) : null}
      <p>
        {signedIn ? '' : 'Para pagar ingresás o creás tu cuenta: tu carrito queda guardado. '}
        Al ir a pagar, el negocio recibe tu nombre y tu email.
      </p>
      <Link to="/explorar">Seguir comprando</Link>
    </footer>
  );
}

function EmptyCart() {
  return (
    <section className="wc-empty" aria-labelledby="wk-empty">
      <ShoppingCart size={36} aria-hidden="true" />
      <h2 id="wk-empty">Tu carrito está vacío</h2>
      <p>Tocá el + de un producto y queda acá, sea del negocio que sea.</p>
      <div className="wc-actions">
        <Link to="/explorar" className="wc-button">
          Ver productos
        </Link>
      </div>
    </section>
  );
}

function CouldNotRead() {
  const { revalidate, state } = useRevalidator();
  return (
    <section className="wc-empty" role="alert">
      <h2>No pudimos abrir tu carrito</h2>
      <p>Tus productos están guardados. Revisá tu conexión y probá de nuevo.</p>
      <div className="wc-actions">
        <button type="button" className="wc-button" disabled={state !== 'idle'} onClick={() => void revalidate()}>
          Probar de nuevo
        </button>
      </div>
    </section>
  );
}
