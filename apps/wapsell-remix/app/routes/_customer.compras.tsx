import { useEffect } from 'react';
import { data, redirect, Link, useLoaderData, useSearchParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { ChevronRight, ShoppingBag } from 'lucide-react';
import { AddButton } from '~/components/cart/AddButton';
import { buyerApi, getBuyer } from '~/services/buyer-session.server';
import { formatMoney } from '~/utils/format';
import { orderStateLabel, orderTitle } from '~/utils/order-card';
import { EMPTY_PURCHASES, PURCHASE_TABS, itemsSummary, orderLink, productLink, type FrequentProduct, type Purchases } from '~/utils/purchases';
import { trackP02 } from '~/utils/tiendas';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];
export const meta: MetaFunction = () => [{ title: 'Mis compras · Wapsell' }];

/**
 * App Cliente — «Mis compras» (Inicio I05): what the buyer buys often and their latest orders, in
 * every store (GET /auth/comprador/compras, read-only). «+» puts a product in the cart as it is
 * today, at the store's current price (OR-B4-063); the old order is never copied into a cart.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcompras');
  const result = await buyerApi<Purchases>('/compras', { jwt: buyer.jwt }).catch(() => null);
  if (result && !result.ok && result.status === 401) return redirect('/es/auth/login?redirectTo=%2Fcompras');
  return data(
    { compras: result?.ok ? result.data : EMPTY_PURCHASES, failed: !result?.ok },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

const fecha = (iso: string) => new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'short' });

export default function Page() {
  const { compras, failed } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const asked = params.get('ver');
  const tab = asked === 'recientes' || asked === 'frecuentes' ? asked : compras.frecuentes.length > 0 ? 'frecuentes' : 'recientes';
  useEffect(() => {
    trackP02('home_module_opened', { modulo: 'compras', frecuentes: compras.frecuentes.length, recientes: compras.recientes.length });
  }, []); // once per visit

  return (
    <div className="wx">
      <header className="wx-page-top">
        <h1>Mis compras</h1>
      </header>
      <nav className="wx-tabs" aria-label="Qué ver">
        {PURCHASE_TABS.map(([id, label]) => (
          <Link key={id} to={`?ver=${id}`} replace preventScrollReset aria-current={tab === id ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {failed ? <p className="wx-empty">No pudimos cargar tus compras. Probá en un ratito.</p> : null}

      {tab === 'frecuentes' ? (
        <section className="wx-section" aria-labelledby="wc-freq">
          <h2 id="wc-freq">Comprás seguido</h2>
          {compras.frecuentes.length === 0 ? (
            <p className="wx-empty">Cuando compres algo más de una vez, lo vas a tener acá a mano.</p>
          ) : (
            <ul className="wx-list">
              {compras.frecuentes.map((f) => (
                <li key={`${f.tienda.slug}-${f.productoId}`}>
                  {f.disponible ? (
                    <Link to={productLink(f)} className="wx-list__row" onClick={() => trackP02('home_recent_purchase_selected', { tipo: 'frecuente' })}>
                      <Frequent product={f} />
                    </Link>
                  ) : (
                    <Frequent product={f} />
                  )}
                  {f.disponible && f.precio !== null ? <AddButton product={{ ...f, precio: f.precio }} /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="wx-section" aria-labelledby="wc-recent">
          <h2 id="wc-recent">Últimas compras</h2>
          {compras.recientes.length === 0 ? (
            <div className="wx-empty">
              <ShoppingBag size={32} aria-hidden="true" />
              <p>Todavía no compraste en Wapsell.</p>
              <Link to="/tiendas">Ir a Tiendas</Link>
            </div>
          ) : (
            <ul className="wx-list">
              {compras.recientes.map((r) => (
                <li key={r.id}>
                  <Link to={orderLink(r)} className="wx-list__row" onClick={() => trackP02('home_recent_purchase_selected', { tipo: 'reciente' })}>
                    <div className="wx-list__text">
                      <strong>{orderTitle(r.numero)}</strong>
                      <small>{r.tienda.nombre}</small>
                      <small>
                        {orderStateLabel(r.estado)} · {fecha(r.creadoAt)}
                      </small>
                      <small>{itemsSummary(r)}</small>
                      <strong>{formatMoney(r.total)}</strong>
                    </div>
                    <ChevronRight size={18} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function Frequent({ product: { nombre, tienda, veces, disponible, precio } }: Readonly<{ product: FrequentProduct }>) {
  return (
    <div className="wx-list__text">
      <strong>{nombre}</strong>
      <small>
        {tienda.nombre} · {veces} veces
        {disponible ? '' : ' · no disponible hoy'}
      </small>
      {disponible && precio !== null ? <strong>{formatMoney(precio)}</strong> : null}
    </div>
  );
}
