import { Logo } from '~/components/brand/Logo';

export const LOGIN_HREF = '/es/auth/login';
export const START_HREF = '/vender';

/** Public acquisition header and hero, aligned with the approved Wapsell identity. */
export function HeroSection() {
  return (
    <header>
      <div className="lp-header">
        <span className="lp-header__balance" aria-hidden="true" />
        <Logo variant="dark" />
        <nav className="lp-nav" aria-label="Principal">
          <a className="lp-nav__link" href="#funciones">Funciones</a>
          <a className="lp-nav__link" href="#como-funciona">Cómo funciona</a>
          <a className="lp-nav__link" href="#para-quien">Para quién</a>
          <a className="lp-nav__link" href="#preguntas">Preguntas</a>
          <a className="lp-nav__login-text" href={LOGIN_HREF}>Ingresar ↗</a>
          <a className="lp-btn lp-btn--primary lp-nav__start" href={START_HREF}>Empezar</a>
        </nav>
      </div>

      <div className="lp-hero">
        <span className="lp-pill lp-pill--card">
          <img src="/landing/messages-square-12.svg" alt="" width={12} height={12} />
          MENOS FRICCIÓN. MÁS CONVERSACIÓN.
        </span>
        <h1 className="lp-hero__title">
          Cada conversación<br />
          puede ser una <em>venta.</em>
        </h1>
        <p className="lp-hero__lead">
          Reuní tus mensajes, acompañá a cada cliente y vendé en equipo. Todo desde un mismo lugar,
          con el contexto necesario para que cada conversación avance.
        </p>
        <div className="lp-hero__actions">
          <a className="lp-btn lp-btn--primary" href={START_HREF}>
            Empezar con Wapsell <span aria-hidden="true">↗</span>
          </a>
          <a className="lp-btn lp-btn--outline" href="#plataforma">Ver cómo funciona</a>
        </div>
        <ul className="lp-promises">
          {['Una bandeja compartida', 'Atención con contexto', 'Tu equipo conectado'].map((promise) => (
            <li key={promise}>
              <img src="/landing/check-14.svg" alt="" width={14} height={14} />
              {promise}
            </li>
          ))}
        </ul>
      </div>
    </header>
  );
}
