import { ImageUp, Palette, Store } from 'lucide-react';

// Store palettes offered in Tu marca (apps/api/src/negocio/marca.ts) — the Business Brand Theme, not Wapsell's own.
const COLORS = ['#c2410c', '#0f766e', '#1d4ed8', '#6d28d9', '#262626'];

/** Owner decision 2026-11-30: each store carries its own logo and colors on Wapsell's design system. */
export function BrandSection() {
  return (
    <section id="tu-marca" className="lp-section" aria-labelledby="lp-brand-title">
      <div className="lp-inner lp-split">
        <div className="lp-brand__preview" aria-hidden="true">
          <div className="lp-brand__logo">TU<br />LOGO</div>
          <p>Color principal</p>
          <div className="lp-brand__colors">
            {COLORS.map((c, i) => (
              <span key={c} style={{ background: c }} className={i === 0 ? 'is-on' : undefined} />
            ))}
          </div>
          <div className="lp-brand__cover" />
        </div>
        <div className="lp-intro lp-intro--left">
          <p className="lp-eyebrow">TU MARCA</p>
          <h2 id="lp-brand-title" className="lp-title">Una tienda que se ve <em>como tu negocio.</em></h2>
          <p className="lp-lead">Subí tu logo, elegí tus colores y una portada. Wapsell se encarga del diseño para que tu tienda se vea prolija en el celular y en la computadora.</p>
          <ul className="lp-checks lp-checks--col">
            <li><ImageUp size={16} aria-hidden="true" /> Tu logo y tu portada</li>
            <li><Palette size={16} aria-hidden="true" /> Tus colores, con un diseño cuidado</li>
            <li><Store size={16} aria-hidden="true" /> Tu link propio para compartir</li>
          </ul>
        </div>
      </div>
    </section>
  );
}
