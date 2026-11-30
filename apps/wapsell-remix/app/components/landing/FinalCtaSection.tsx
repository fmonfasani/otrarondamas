import { Logo } from '~/components/brand/Logo';

const START_HREF = '/vender';

/** Final conversion point and site footer. */
export function FinalCtaSection() {
  return (
    <>
      <section className="lp-final-cta" aria-labelledby="lp-final-cta-title">
        <div className="lp-inner lp-final-cta__content">
          <span className="lp-pill lp-pill--card">EL PRÓXIMO PASO EMPIEZA CON UNA CONVERSACIÓN</span>
          <h2 id="lp-final-cta-title">Que ningún mensaje<br />quede en el aire.</h2>
          <p>Empezá a ordenar tus conversaciones y dale a tu equipo un lugar común para avanzar.</p>
          <div className="lp-final-cta__actions">
            <a className="lp-btn lp-btn--primary" href={START_HREF}>Empezar con Wapsell <span aria-hidden="true">↗</span></a>
            <a className="lp-btn lp-btn--light-outline" href="#funciones">Volver a las funciones</a>
          </div>
        </div>
      </section>
      <footer className="lp-footer">
        <div className="lp-inner lp-footer__main">
          <div className="lp-footer__brand">
            <Logo variant="light" />
            <p>Conversaciones con contexto. Equipos conectados.</p>
          </div>
          <nav className="lp-footer__links" aria-label="Navegación del pie">
            <a href="#funciones">Funciones</a>
            <a href="#plataforma">Plataforma</a>
            <a href="#como-funciona">Cómo funciona</a>
            <a href="#preguntas">Preguntas frecuentes</a>
            <a href="/es/auth/login">Ingresar</a>
            <a href={START_HREF}>Empezar</a>
          </nav>
        </div>
        <div className="lp-inner lp-footer__bottom">
          <span>© {new Date().getFullYear()} Wapsell. Todos los derechos reservados.</span>
          <span>Una plataforma para conversar mejor.</span>
        </div>
      </footer>
    </>
  );
}
