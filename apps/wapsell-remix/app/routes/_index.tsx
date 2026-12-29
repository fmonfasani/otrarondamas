import type { LinksFunction, MetaFunction } from 'react-router';
import landingStyles from '../styles/landing.css?url';
import { HeroSection } from '~/components/landing/HeroSection';
import { StartSection } from '~/components/landing/StartSection';
import { FeatureCarousel } from '~/components/landing/FeatureCarousel';
import { FeatureMarquee } from '~/components/landing/FeatureMarquee';
import { TourSection } from '~/components/landing/TourSection';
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
  { name: 'theme-color', content: '#faf9f5' },
  { property: 'og:type', content: 'website' },
  { property: 'og:title', content: 'Wapsell · Atendé, vendé, gestioná pedidos y hacé crecer tu negocio' },
  {
    property: 'og:description',
    content: 'Centralizá tus canales, convertí conversaciones en ventas y seguí cada entrega en tiempo real.',
  },
  { property: 'og:image', content: 'https://app.wapsell.com/landing/og.jpg' },
  { property: 'og:image:width', content: '1200' },
  { property: 'og:image:height', content: '630' },
  { name: 'twitter:card', content: 'summary_large_image' },
];

/** Public acquisition landing: light, on the Design System, with clips of the real panel. */
export default function LandingPage() {
  return (
    <div className="lp">
      <HeroSection />
      <main>
        <TourSection />
        <AiSection />
        <div id="funciones">
          <FeatureCarousel />
          <FeatureMarquee />
        </div>
        <StartSection />
        <BrandSection />
        <FaqSection />
      </main>
      <FinalCtaSection />
    </div>
  );
}
