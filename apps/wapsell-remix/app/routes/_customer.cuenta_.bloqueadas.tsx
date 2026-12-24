import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { ArrowLeft, Ban } from 'lucide-react';
import { BrandMark } from '~/components/brand/BrandMark';
import { UnblockButton } from '~/components/customer/Blocks';
import { buyerApi, getBuyer } from '~/services/buyer-session.server';
import { signInAgain } from '~/services/store-entry.server';
import { loginTo } from '~/utils/explorer';
import { storeLogoUrl, type Brand } from '~/utils/marca';
import reportStyles from '../styles/report.css?url';

export const links = () => [{ rel: 'stylesheet', href: reportStyles }];
export const meta: MetaFunction = () => [{ title: 'Tiendas bloqueadas · Wapsell' }];

type Blocked = { nombre: string; slug: string; marca: Brand; desde: string };

/** OR-B4-065 — /cuenta/bloqueadas: the stores this person does not want to hear from, and the way back. */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(loginTo('/cuenta/bloqueadas'));
  const list = await buyerApi<{ tiendas: Blocked[] }>('/bloqueos', { jwt: buyer.jwt });
  if (!list.ok && list.status === 401) return signInAgain(request);
  return data({ tiendas: list.ok ? list.data.tiendas : null }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export default function BlockedStores() {
  const { tiendas } = useLoaderData<typeof loader>();
  return (
    <main className="wc-page wr">
      <Link className="wr__back" to="/cuenta">
        <ArrowLeft size={18} aria-hidden="true" /> Mi perfil
      </Link>
      <h1 className="wc-page__title">Tiendas bloqueadas</h1>
      {tiendas === null ? (
        <section className="wc-empty" role="alert">
          <h2>No pudimos cargar la lista</h2>
          <div className="wc-actions">
            <Link className="wc-button" to="/cuenta/bloqueadas" reloadDocument>
              Reintentar
            </Link>
          </div>
        </section>
      ) : null}
      {tiendas?.length === 0 ? (
        <section className="wc-empty">
          <Ban size={36} aria-hidden="true" />
          <h2>No bloqueaste a ninguna tienda</h2>
          <p>Si no querés que una tienda te escriba, entrá a su página y tocá «Bloquear».</p>
        </section>
      ) : null}
      {tiendas?.length ? (
        <>
          <p className="wc-page__lead">No te pueden escribir y no te mostramos sus productos.</p>
          <ul className="wr__stores">
            {tiendas.map((t) => (
              <li key={t.slug}>
                <BrandMark
                  logo={t.marca.logo}
                  paleta={t.marca.paleta}
                  nombre={t.nombre}
                  src={t.marca.logo?.tipo === 'IMAGEN' ? storeLogoUrl(t.slug, t.marca.logo.version) : null}
                  size={44}
                />
                <b>{t.nombre}</b>
                <UnblockButton tienda={t.slug} desde="cuenta" nombre={t.nombre} className="wc-button wc-button--ghost" />
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </main>
  );
}
