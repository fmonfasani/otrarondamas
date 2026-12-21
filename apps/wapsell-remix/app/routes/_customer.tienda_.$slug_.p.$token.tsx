import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { fetchStoreQr } from '~/services/store.server';

export const meta: MetaFunction = () => [{ title: 'Producto no disponible · Wapsell' }, { name: 'robots', content: 'noindex' }];

/**
 * SSD-INV-QR-001 §4.2: the URL inside a product label's QR. A phone's camera opens it: an active,
 * published product goes to its store page; anything else says it is not available, without
 * telling why (§13: the QR shows nothing private). The panel's scanner reads the token directly.
 */
export async function loader({ params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const target = await fetchStoreQr(slug, params.token ?? '').catch(() => null);
  if (target?.disponible && target.productoId) {
    throw redirect(`/tienda/${encodeURIComponent(slug)}/producto/${encodeURIComponent(target.productoId)}`);
  }
  return data({ slug }, { status: 404 });
}

export default function ProductQrPage() {
  const { slug } = useLoaderData<typeof loader>();
  return (
    <main className="ws-page">
      <h1 className="ws-page__title">Este producto no está disponible en la tienda</h1>
      <p className="ws-page__lead">Puede que el negocio lo haya sacado de la venta online.</p>
      <Link className="ws-button ws-button--primary" to={`/tienda/${encodeURIComponent(slug)}`}>
        Ver la tienda
      </Link>
    </main>
  );
}
