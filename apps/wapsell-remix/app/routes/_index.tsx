import type { LinksFunction, MetaFunction } from '@remix-run/node';
import landingStyles from '../styles/landing.css?url';
import { HeroSection } from '~/components/landing/HeroSection';
import { StartSection } from '~/components/landing/StartSection';
import { FeatureCarousel } from '~/components/landing/FeatureCarousel';
import { FeatureMarquee } from '~/components/landing/FeatureMarquee';
import { AiSection } from '~/components/landing/AiSection';
import { BrandSection } from '~/components/landing/BrandSection';
import { FaqSection } from '~/components/landing/FaqSection';
import { FinalCtaSection } from '~/components/landing/FinalCtaSection';

export const links: LinksFunction = () => [{ rel: 'stylesheet', href: landingStyles }];

export const meta: MetaFunction = () => [
  { title: 'Wapsell · Abrí tu negocio y vendé en 15 minutos' },
  {
    name: 'description',
    content:
      'Tienda online, ventas en el local, stock y caja en un solo lugar. Probá Wapsell gratis 14 días.',
  },
  { name: 'theme-color', content: '#fff8f3' },
  { property: 'og:type', content: 'website' },
  { property: 'og:title', content: 'Wapsell · Abrí tu negocio y vendé en 15 minutos' },
  {
    property: 'og:description',
    content: 'Cargá tus productos, abrí tu tienda online y empezá a vender en 15 minutos.',
  },
];

/** Public acquisition landing — brand references of 2026-11-30 (orange, «vendé en 15 minutos»). */
export default function LandingPage() {
  return (
    <div className="lp">
      <HeroSection />
      <main>
        <div id="funciones">
          <FeatureCarousel />
          <FeatureMarquee />
        </div>
        <StartSection />
        <AiSection />
        <BrandSection />
        <FaqSection />
      </main>
      <FinalCtaSection />
    </div>
  );
}
