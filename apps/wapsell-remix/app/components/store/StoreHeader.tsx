import type { ReactNode } from 'react';
import { BrandMark } from '~/components/brand/BrandMark';
import { brandCss, storeLogoUrl, type Brand } from '~/utils/marca';

/** Header of a Business store: its name, catalog, messages, the account link and (optionally) the cart. */
export function StoreHeader({
  store,
  customerName,
  children,
}: Readonly<{
  store: { nombre: string; slug: string; marca?: Brand };
  customerName: string | null;
  children?: ReactNode;
}>) {
  const home = `/tienda/${store.slug}`;
  const marca = store.marca;
  const css = brandCss(marca?.paleta);
  const logoSrc = marca?.logo?.tipo === 'IMAGEN' ? storeLogoUrl(store.slug, marca.logo.version) : null;
  return (
    <header className="store-header">
      {/* Tu marca: the store paints with its palette (validated hex colors only). */}
      {css && <style>{css}</style>}
      <a className="brand" href={home} aria-label={`${store.nombre}, inicio`}>
        <BrandMark logo={marca?.logo} paleta={marca?.paleta} nombre={store.nombre} src={logoSrc} size={36} />
        <span className="store-name">{store.nombre}</span>
      </a>
      <nav className="header-actions" aria-label="Navegación principal">
        {/* Marketplace: «wapsell.» goes back to every store. */}
        <a href="/explorar" className="wapsell-link" aria-label="Wapsell: todos los negocios">
          wapsell<span>.</span>
        </a>
        <a href={`${home}#catalogo`} className="hide-mobile">Catálogo</a>
        <a href={`${home}/chat`} className="hide-mobile">Mensajes</a>
        <a href={`${home}/cuenta`} className="account-link">
          {customerName ? `Hola, ${customerName.split(' ')[0]}` : 'Ingresar'}
        </a>
        {children}
      </nav>
    </header>
  );
}
