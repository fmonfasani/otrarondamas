import type { LinksFunction, MetaFunction } from '@remix-run/node';
import landingStyles from '../styles/landing.css?url';
import { HeroSection } from '~/components/landing/HeroSection';
import { PlatformSection } from '~/components/landing/PlatformSection';
import { FeaturesSection } from '~/components/landing/FeaturesSection';
import { ChannelsSection } from '~/components/landing/ChannelsSection';
import { AutomationSection } from '~/components/landing/AutomationSection';
import { TeamSection } from '~/components/landing/TeamSection';
import { OperationSection } from '~/components/landing/OperationSection';
import { HowItWorksSection } from '~/components/landing/HowItWorksSection';
import { UseCasesSection } from '~/components/landing/UseCasesSection';
import { FaqSection } from '~/components/landing/FaqSection';
import { FinalCtaSection } from '~/components/landing/FinalCtaSection';

export const links: LinksFunction = () => [{ rel: 'stylesheet', href: landingStyles }];

export const meta: MetaFunction = () => [
  { title: 'Wapsell · Cada conversación puede ser una venta' },
  {
    name: 'description',
    content:
      'Centralizá las conversaciones de tu negocio, organizá la atención y trabajá en equipo con contexto. Conocé Wapsell.',
  },
  { name: 'theme-color', content: '#faf9f5' },
  { property: 'og:type', content: 'website' },
  { property: 'og:title', content: 'Wapsell · Cada conversación puede ser una venta' },
  {
    property: 'og:description',
    content: 'Reuní tus mensajes, acompañá a cada cliente y vendé en equipo desde un mismo lugar.',
  },
];

/** Public acquisition landing — built on the Wapsell brand and current product capabilities. */
export default function LandingPage() {
  return (
    <div className="lp">
      <HeroSection />
      <main>
        <PlatformSection />
        <FeaturesSection />
        <ChannelsSection />
        <AutomationSection />
        <TeamSection />
        <OperationSection />
        <HowItWorksSection />
        <UseCasesSection />
        <FaqSection />
      </main>
      <FinalCtaSection />
    </div>
  );
}
