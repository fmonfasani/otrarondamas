import { useEffect, useRef } from 'react';
import { Logo } from '~/components/brand/Logo';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Play,
  ShoppingCart,
  Truck,
  Users,
  Zap,
} from 'lucide-react';

export const LOGIN_HREF = '/es/auth/login';
export const START_HREF = '/vender';
/** No demo video yet: «Ver demo» opens the interactive feature tour right below the hero. */
export const DEMO_HREF = '#funciones';

type NavLink = { label: string; href: string };
type NavItem = NavLink | { label: string; items: NavLink[] };

/** Every entry points to a section or page that exists today; the PR lists the provisional ones. */
const NAV: NavItem[] = [
  {
    label: 'Producto',
    items: [
      { label: 'Funciones', href: '#funciones' },
      { label: 'Plataforma inteligente', href: '#plataforma' },
    ],
  },
  {
    label: 'Soluciones',
    items: [
      { label: 'Cómo empezar', href: '#como-empezar' },
      { label: 'Tu marca', href: '#tu-marca' },
    ],
  },
  { label: 'Integraciones', href: '#plataforma' },
  { label: 'Precios', href: '#preguntas' },
  {
    label: 'Recursos',
    items: [
      { label: 'Preguntas frecuentes', href: '#preguntas' },
      { label: 'Términos', href: '/terminos' },
      { label: 'Privacidad', href: '/privacidad' },
    ],
  },
];

const BENEFITS = [
  { icon: ShoppingCart, title: 'Más ventas', body: 'Convertí conversaciones en pedidos.' },
  { icon: Truck, title: 'Pedidos sin complicaciones', body: 'Prepará, despachá y seguí entregas.' },
  { icon: Users, title: 'Tu equipo, coordinado', body: 'Asigná y hacé seguimiento.' },
  { icon: BarChart3, title: 'Todo en un solo lugar', body: 'Conversaciones, ventas y reportes.' },
];

/** Closes an open menu on an outside click or on Escape (the menus are <details>, so they work without JS). */
function useNavMenus() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const openMenus = () => Array.from(nav.querySelectorAll<HTMLDetailsElement>('details[open]'));
    const onClick = (event: MouseEvent) => {
      for (const menu of openMenus()) {
        if (!menu.contains(event.target as Node)) menu.open = false;
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      for (const menu of openMenus()) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);
  return ref;
}

/** Dark hero (owner design of 2026-12-16): header, promise, product shot and four benefits. */
export function HeroSection() {
  const navRef = useNavMenus();

  return (
    <header className="lp-top">
      {/* The backdrop photo sits behind the header and the hero only; the benefits stay on the plain band. */}
      <div className="lp-stage">
        <div className="lp-inner lp-header">
          <Logo variant="light" />
          <nav className="lp-nav" aria-label="Principal" ref={navRef}>
            {NAV.map((item) =>
              'items' in item ? (
                <details className="lp-menu" key={item.label}>
                  <summary>
                    {item.label} <ChevronDown size={16} aria-hidden="true" />
                  </summary>
                  <div className="lp-menu__list">
                    {item.items.map((link) => (
                      <a key={link.label} href={link.href}>{link.label}</a>
                    ))}
                  </div>
                </details>
              ) : (
                <a key={item.label} href={item.href}>{item.label}</a>
              ),
            )}
          </nav>
          <div className="lp-header__actions">
            <a className="lp-btn lp-btn--ghost" href={LOGIN_HREF}>Iniciar sesión</a>
            <a className="lp-btn lp-btn--primary" href={START_HREF}>Probar gratis</a>
          </div>
        </div>

        <div className="lp-inner lp-hero">
          <div className="lp-hero__copy">
            <span className="lp-pill">
              <Zap size={18} aria-hidden="true" /> Conversaciones, ventas y pedidos en un solo lugar
            </span>
            <h1 className="lp-hero__title">
              Atendé, vendé, gestioná pedidos y hacé crecer <span className="lp-hero__accent">tu negocio.</span>
            </h1>
            <p className="lp-hero__lead">
              Centralizá tus canales, convertí conversaciones en ventas, despachá pedidos y seguí cada entrega en
              tiempo real.
            </p>
            <div className="lp-hero__actions">
              <a className="lp-btn lp-btn--primary lp-btn--lg" href={START_HREF}>
                Probar gratis por 14 días <ArrowRight size={18} aria-hidden="true" />
              </a>
              <a className="lp-btn lp-btn--ghost lp-btn--lg" href={DEMO_HREF}>
                <span className="lp-play" aria-hidden="true"><Play size={12} /></span> Ver demo (2 min)
              </a>
            </div>
            <ul className="lp-checks">
              {['Sin tarjeta de crédito', 'Implementación rápida', 'Soporte en español'].map((item) => (
                <li key={item}><CheckCircle2 size={18} aria-hidden="true" /> {item}</li>
              ))}
            </ul>
          </div>
          <div className="lp-hero__visual">
            <img
              className="lp-hero__piece lp-hero__piece--mug"
              src="/landing/hero/mug-240.webp"
              width={240}
              height={212}
              alt=""
              aria-hidden="true"
              loading="lazy"
            />
            <img
              className="lp-hero__piece lp-hero__piece--laptop"
              src="/landing/hero/laptop-1200.webp"
              srcSet="/landing/hero/laptop-720.webp 720w, /landing/hero/laptop-1200.webp 1200w"
              sizes="(min-width: 1024px) 50vw, 90vw"
              width={1200}
              height={800}
              alt="El panel de Wapsell en una laptop, con conversaciones, ventas y un pedido, y el seguimiento de la entrega en el celular"
              fetchPriority="high"
            />
            <img
              className="lp-hero__piece lp-hero__piece--phone"
              src="/landing/hero/phone-360.webp"
              width={360}
              height={719}
              alt=""
              aria-hidden="true"
            />
            <img
              className="lp-hero__piece lp-hero__piece--notebook"
              src="/landing/hero/notebook-460.webp"
              width={460}
              height={348}
              alt=""
              aria-hidden="true"
              loading="lazy"
            />
            <img
              className="lp-hero__piece lp-hero__piece--pen"
              src="/landing/hero/pen-440.webp"
              width={440}
              height={215}
              alt=""
              aria-hidden="true"
              loading="lazy"
            />
          </div>
        </div>
      </div>

      <ul className="lp-inner lp-benefits">
        {BENEFITS.map(({ icon: Icon, title, body }) => (
          <li key={title}>
            <span className="lp-benefits__icon"><Icon size={26} aria-hidden="true" /></span>
            <span>
              <b>{title}</b>
              <small>{body}</small>
            </span>
          </li>
        ))}
      </ul>
    </header>
  );
}
