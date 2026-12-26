import { BrandMark } from './BrandMark';
import { storeLogoUrl, type BrandLogo, type Palette } from '~/utils/marca';

/**
 * A store's own logo on a store card (Owner 2026-12-25: always the store's logo, never a product
 * photo). Its uploaded image, or the logo it built, or its initials on its palette.
 */
export function StoreLogo({
  store,
  size,
  className,
}: Readonly<{
  store: { nombre: string; slug: string; marca?: { paleta: Palette; logo: BrandLogo | null } };
  size: number;
  className?: string;
}>) {
  const logo = store.marca?.logo ?? null;
  return (
    <BrandMark
      className={className}
      logo={logo}
      paleta={store.marca?.paleta}
      nombre={store.nombre}
      src={logo?.tipo === 'IMAGEN' ? storeLogoUrl(store.slug, logo.version) : null}
      size={size}
    />
  );
}
