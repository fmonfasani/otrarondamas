import type { LinksFunction, MetaFunction } from 'react-router';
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
  { title: 'Wapsell · Atendé, vendé, gestioná pedidos y hacé crecer tu negocio' },
  {
    name: 'description',
    content:
      'Conversaciones, ventas y pedidos en un solo lugar: centralizá tus canales, despachá pedidos y seguí cada entrega. Probá Wapsell gratis 14 días.',
  },
  { name: 'theme-color', content: '#1d140d' },
  { property: 'og:type', content: 'website' },
  { property: 'og:title', content: 'Wapsell · Atendé, vendé, gestioná pedidos y hacé crecer tu negocio' },
  {
    property: 'og:description',
    content: 'Centralizá tus canales, convertí conversaciones en ventas y seguí cada entrega en tiempo real.',
  },
];

/** Public acquisition landing — dark hero from the owner design of 2026-12-16; sections below as of 2026-11-30. */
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
