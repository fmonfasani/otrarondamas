import { Logo } from '~/components/brand/Logo';
import { ArrowRight, Check } from 'lucide-react';

export const LOGIN_HREF = '/es/auth/login';
export const START_HREF = '/vender';

/** Header and a short, centered promise; the feature carousel right below is the real hero. */
export function HeroSection() {
  return (
    <header className="lp-top">
      <div className="lp-inner lp-header">
        <Logo variant="dark" />
        <nav className="lp-nav" aria-label="Principal">
          <a href="#funciones">Funciones</a>
          <a href="#como-empezar">Cómo empezar</a>
          <a href="#tu-marca">Tu marca</a>
          <a href="#preguntas">Preguntas</a>
        </nav>
        <div className="lp-header__actions">
          <a className="lp-btn lp-btn--ghost" href={LOGIN_HREF}>Ingresar</a>
          <a className="lp-btn lp-btn--primary" href={START_HREF}>Probar gratis</a>
        </div>
      </div>

      <div className="lp-inner lp-hero">
        <span className="lp-pill"><span className="lp-dot" aria-hidden="true" /> Tienda, local, stock y caja en un solo lugar</span>
        <h1 className="lp-hero__title">
          Abrí tu negocio online y vendé en <em>15 minutos.</em>
        </h1>
        <p className="lp-hero__lead">Todo lo que tu negocio necesita para vender más, en una sola app. Mirá lo que podés hacer 👇</p>
        <div className="lp-hero__actions">
          <a className="lp-btn lp-btn--primary lp-btn--lg" href={START_HREF}>
            Empezar gratis <ArrowRight size={18} aria-hidden="true" />
          </a>
          <ul className="lp-checks">
            {['14 días gratis', 'Sin tarjeta', 'Soporte en español'].map((item) => (
              <li key={item}><Check size={16} aria-hidden="true" /> {item}</li>
            ))}
          </ul>
        </div>
      </div>
    </header>
  );
}
