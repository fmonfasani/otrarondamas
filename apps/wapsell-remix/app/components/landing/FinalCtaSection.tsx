import { Logo } from '~/components/brand/Logo';
import { ArrowRight } from 'lucide-react';
import { LOGIN_HREF, START_HREF } from './HeroSection';

/** Final conversion point and site footer. */
export function FinalCtaSection() {
  return (
    <>
      <section className="lp-cta" aria-labelledby="lp-cta-title">
        <div className="lp-inner lp-cta__box">
          <h2 id="lp-cta-title">Tu tienda online, lista en <em>15 minutos.</em></h2>
          <p>Probá Wapsell gratis durante 14 días.</p>
          <a className="lp-btn lp-btn--primary lp-btn--lg" href={START_HREF}>
            Crear mi cuenta gratis <ArrowRight size={18} aria-hidden="true" />
          </a>
        </div>
      </section>
      <footer className="lp-footer">
        <div className="lp-inner lp-footer__main">
          <div className="lp-footer__brand">
            <Logo variant="light" />
            <p>Vendé en tu local, por chat y online, desde un solo lugar.</p>
          </div>
          <nav className="lp-footer__links" aria-label="Navegación del pie">
            <a href="#como-empezar">Cómo empezar</a>
            <a href="#funciones">Funciones</a>
            <a href="#tu-marca">Tu marca</a>
            <a href="#preguntas">Preguntas frecuentes</a>
          </nav>
          <nav className="lp-footer__links" aria-label="Cuenta">
            <a href={LOGIN_HREF}>Ingresar</a>
            <a href={START_HREF}>Crear cuenta</a>
            <a href="/terminos">Términos</a>
            <a href="/privacidad">Privacidad</a>
          </nav>
        </div>
        <div className="lp-inner lp-footer__bottom">
          © {new Date().getFullYear()} Wapsell. Todos los derechos reservados.
        </div>
      </footer>
    </>
  );
}
