import { redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link } from 'react-router';
import { ShoppingBag } from 'lucide-react';
import { getBuyer } from '~/services/buyer-session.server';

export const meta: MetaFunction = () => [{ title: 'Mis compras · Wapsell' }];

/**
 * App Cliente — «Mis compras», a root destination of the bottom navigation. Etapa 1: the destination
 * exists and needs the buyer account; the cross-store list arrives in the next stage
 * (docs 04-ASIS/APP-CLIENTE-AUDITORIA-UX-2026-12-09, plan D).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  if (!(await getBuyer(request))) return redirect('/es/auth/login?redirectTo=%2Fcompras');
  return null;
}

export default function Page() {
  return (
    <main className="wc-page">
      <h1 className="wc-page__title">Mis compras</h1>
      <section className="wc-empty" aria-labelledby="wc-empty-title">
        <ShoppingBag size={36} aria-hidden="true" />
        <h2 id="wc-empty-title">Tus compras, en un solo lugar</h2>
        <p>Muy pronto vas a ver acá los pedidos de todas las tiendas. Por ahora están dentro de cada tienda, en «Mi cuenta».</p>
        <div className="wc-actions">
          <Link to="/tiendas" className="wc-button">Ir a Tiendas</Link>
        </div>
      </section>
    </main>
  );
}
