import { Logo } from '~/components/brand/Logo';
import { ArrowRight, Check, CheckCircle2, Search, ShoppingBag } from 'lucide-react';

export const LOGIN_HREF = '/es/auth/login';
export const START_HREF = '/vender';

const PRODUCTS = [
  { name: 'Yerba 1 kg', price: '$ 4.900', tone: 'a' },
  { name: 'Café en grano', price: '$ 12.400', tone: 'b' },
  { name: 'Alfajores x12', price: '$ 8.990', tone: 'c' },
];

/** Header and hero: open a business and sell within 15 minutes, with a 14-day free trial. */
export function HeroSection() {
  return (
    <header className="lp-top">
      <div className="lp-inner lp-header">
        <Logo variant="dark" />
        <nav className="lp-nav" aria-label="Principal">
          <a href="#como-empezar">Cómo empezar</a>
          <a href="#funciones">Funciones</a>
          <a href="#tu-marca">Tu marca</a>
          <a href="#preguntas">Preguntas</a>
        </nav>
        <div className="lp-header__actions">
          <a className="lp-btn lp-btn--ghost" href={LOGIN_HREF}>Ingresar</a>
          <a className="lp-btn lp-btn--primary" href={START_HREF}>Probar gratis</a>
        </div>
      </div>

      <div className="lp-inner lp-hero">
        <div className="lp-hero__copy">
          <span className="lp-pill"><ShoppingBag size={14} aria-hidden="true" /> Tienda, ventas y stock en un solo lugar</span>
          <h1 className="lp-hero__title">
            Abrí tu Wapsell y empezá a vender en <em>15 minutos.</em>
          </h1>
          <p className="lp-hero__lead">
            Cargá tus productos, abrí tu tienda online y cobrá en el local y por internet con el mismo stock.
            Tu panel te guía paso a paso.
          </p>
          <div className="lp-hero__actions">
            <a className="lp-btn lp-btn--primary lp-btn--lg" href={START_HREF}>
              Probar gratis 14 días <ArrowRight size={18} aria-hidden="true" />
            </a>
            <a className="lp-btn lp-btn--outline lp-btn--lg" href="#como-empezar">Ver cómo empezar</a>
          </div>
          <ul className="lp-checks">
            {['14 días gratis', 'Sin conocimientos técnicos', 'Soporte en español'].map((item) => (
              <li key={item}><Check size={16} aria-hidden="true" /> {item}</li>
            ))}
          </ul>
        </div>

        <div className="lp-hero__visual" aria-hidden="true">
          <div className="lp-store">
            <div className="lp-store__awning" />
            <div className="lp-store__bar">
              <Search size={14} /> <span>Buscar productos…</span>
            </div>
            <div className="lp-store__grid">
              {PRODUCTS.map((p) => (
                <div className="lp-store__card" key={p.name}>
                  <div className={`lp-store__img lp-store__img--${p.tone}`} />
                  <b>{p.name}</b>
                  <span>{p.price}</span>
                  <i>Agregar +</i>
                </div>
              ))}
            </div>
          </div>
          <div className="lp-toast">
            <CheckCircle2 size={28} />
            <div>
              <b>¡Primer pedido!</b>
              <span>Pedido #1 · $ 26.290</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
