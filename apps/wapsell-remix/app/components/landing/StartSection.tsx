import { CreditCard, Laptop, Package, Rocket, Store, Tag, Target, Timer, Truck, UserRound } from 'lucide-react';
import { START_HREF } from './HeroSection';

/** The same path the panel guides (app/utils/onboarding.ts), told as a guide, not a fixed count. */
const STEPS = [
  { icon: UserRound, title: 'Creá tu cuenta', body: 'Con tu email o con Google.' },
  { icon: Store, title: 'Configurá tu negocio', body: 'Nombre, rubro, dirección y horario.' },
  { icon: Package, title: 'Cargá tus productos', body: 'Precios, stock y fotos.' },
  { icon: Tag, title: 'Armá tu catálogo', body: 'Elegí qué se ve en tu tienda y destacá ofertas.' },
  { icon: CreditCard, title: 'Definí tus pagos', body: 'Efectivo, transferencia y Mercado Pago.' },
  { icon: Truck, title: 'Configurá entregas', body: 'Retiro en el local o envío con tus repartidores.' },
  { icon: Rocket, title: '¡Listo! Empezá a vender', body: 'Compartí tu tienda y recibí tu primer pedido.' },
];

export function StartSection() {
  return (
    <section id="como-empezar" className="lp-section" aria-labelledby="lp-start-title">
      <div className="lp-inner lp-intro">
        <p className="lp-eyebrow">PUESTA EN MARCHA EXPRESS</p>
        <h2 id="lp-start-title" className="lp-title">Tu negocio vendiendo <em>hoy mismo.</em></h2>
        <p className="lp-lead">Una guía simple, en tu panel, que se va tildando a medida que avanzás. Hacé los pasos en el orden que quieras.</p>
      </div>
      <ol className="lp-inner lp-steps">
        {STEPS.map(({ icon: Icon, title, body }) => (
          <li className="lp-step" key={title}>
            <span className="lp-step__icon"><Icon size={26} aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{body}</p>
          </li>
        ))}
      </ol>
      <div className="lp-inner lp-facts">
        <div><Timer size={26} aria-hidden="true" /><span><b>Tiempo estimado</b>Menos de 15 minutos</span></div>
        <div><Laptop size={26} aria-hidden="true" /><span><b>Qué necesitás</b>Un email y los datos de tu negocio</span></div>
        <div><Target size={26} aria-hidden="true" /><span><b>Resultado</b>Tu tienda online y tu caja funcionando</span></div>
      </div>
      <div className="lp-inner lp-center">
        <a className="lp-btn lp-btn--primary lp-btn--lg" href={START_HREF}>Crear mi negocio gratis</a>
      </div>
    </section>
  );
}
