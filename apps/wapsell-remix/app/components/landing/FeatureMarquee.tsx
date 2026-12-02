import { FEATURE_TAGS } from './FeatureCarousel';

const EXTRA = ['Mayoristas', 'Equipo y permisos', 'Vencimientos', 'Arqueo de caja', 'Comprobantes con tu logo', 'Pedidos desde el chat'];

/** A slow ribbon of everything Wapsell does, between the stage and the rest of the page. */
export function FeatureMarquee() {
  const items = [...FEATURE_TAGS, ...EXTRA];
  return (
    <div className="lp-marquee" aria-hidden="true">
      <div className="lp-marquee__track">
        {[...items, ...items].map((t, i) => (
          <span key={i}>{t} <b>✦</b></span>
        ))}
      </div>
    </div>
  );
}
