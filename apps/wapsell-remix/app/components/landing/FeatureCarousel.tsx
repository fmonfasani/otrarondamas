import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bike,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  MessagesSquare,
  Palette,
  Sparkles,
  Store,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { START_HREF } from './HeroSection';

/** Semantic tint of the slide's icon container (Design System 2.0 §2.3): a hint, never a fill. */
type Tone = 'terracota' | 'azul' | 'verde' | 'amarillo';

type Slide = {
  id: string;
  icon: LucideIcon;
  tag: string;
  title: ReactNode;
  body: string;
  tone: Tone;
  soon?: boolean;
  visual: ReactNode;
};

type Badge = 'ok' | 'pend' | 'prep' | 'bad';
const BADGE_LABEL: Record<Badge, string> = {
  ok: 'Confirmado',
  pend: 'Pendiente',
  prep: 'En preparación',
  bad: 'Cancelado',
};
function StatusBadge({ kind, label }: Readonly<{ kind: Badge; label?: string }>) {
  return <span className={`fc-badge fc-badge--${kind}`}>{label ?? BADGE_LABEL[kind]}</span>;
}

const SLIDES: Slide[] = [
  {
    id: 'tienda',
    icon: Store,
    tag: 'Tienda online',
    title: <>Tu tienda abierta <em>las 24 horas.</em></>,
    body: 'Subí tus productos con foto y precio y compartí el link. Tus clientes compran y pagan cuando quieren.',
    tone: 'terracota',
    visual: (
      <div className="fc-mock">
        <div className="fc-mock__bar">tu-negocio.wapsell.com</div>
        <div className="fc-grid">
          {[
            ['Taza cerámica', '$ 8.500', '☕'],
            ['Cuaderno kraft', '$ 5.200', '📒'],
            ['Yerba 1 kg', '$ 4.900', '🧉'],
            ['Miel pura', '$ 5.600', '🍯'],
          ].map(([n, p, photo], i) => (
            <div key={n} className="fc-prod" style={{ animationDelay: `${0.1 + i * 0.12}s` }}>
              <i>{photo}</i>
              <b>{n}</b>
              <small>{p}</small>
              <span>Agregar</span>
            </div>
          ))}
        </div>
        <div className="fc-toast"><CheckCircle2 size={18} aria-hidden="true" /> Nuevo pedido · $ 10.500</div>
      </div>
    ),
  },
  {
    id: 'pedidos',
    icon: MessagesSquare,
    tag: 'Chat y pedidos',
    title: <>Del chat al pedido <em>en un toque.</em></>,
    body: 'Hablás con tu cliente, le mandás productos y el pedido queda armado. Todos tus pedidos, en una sola lista.',
    tone: 'azul',
    visual: (
      <div className="fc-mock">
        <p className="fc-mock__title">Pedidos</p>
        <table className="fc-table">
          <tbody>
            {(
              [
                ['#1024', 'Ana Torres', '$ 18.500', 'ok'],
                ['#1025', 'Lucas Giménez', '$ 12.800', 'pend'],
                ['#1026', 'María Ruiz', '$ 25.000', 'prep'],
                ['#1027', 'Javier Morales', '$ 9.900', 'bad'],
              ] as const
            ).map(([n, c, t, s], i) => (
              <tr key={n} style={{ animationDelay: `${0.1 + i * 0.15}s` }}>
                <td><b>{n}</b></td>
                <td>{c}</td>
                <td>{t}</td>
                <td><StatusBadge kind={s} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="fc-chat">
          <p className="fc-msg">¿Tenés taza de cerámica? Mandame 2 🙌</p>
          <p className="fc-msg fc-msg--out">¡Listo! Pedido #1028 creado</p>
        </div>
      </div>
    ),
  },
  {
    id: 'mostrador',
    icon: Wallet,
    tag: 'Ventas en el local',
    title: <>Cobrá en el mostrador <em>en segundos.</em></>,
    body: 'Buscás el producto, elegís cómo paga y listo. La caja cuadra sola al final del día.',
    tone: 'terracota',
    visual: (
      <div className="fc-mock">
        {[
          ['Taza cerámica', '$ 8.500'],
          ['Cuaderno kraft', '$ 5.200'],
          ['Botella térmica', '$ 22.000'],
        ].map(([n, p], i) => (
          <div key={n} className="fc-line" style={{ animationDelay: `${0.1 + i * 0.2}s` }}>
            <span>{n}</span>
            <b>{p}</b>
          </div>
        ))}
        <div className="fc-total"><span>Total</span><b>$ 35.700</b></div>
        <div className="fc-choice" role="presentation">
          <span>Efectivo</span><span className="is-on">QR</span><span>Tarjeta</span>
        </div>
        <span className="fc-primary">Cobrar $ 35.700</span>
      </div>
    ),
  },
  {
    id: 'stock',
    icon: Boxes,
    tag: 'Stock',
    title: <>Un solo stock para <em>el local y la web.</em></>,
    body: 'Lo que vendés en el mostrador, en el chat o en la tienda descuenta del mismo stock. Te avisamos antes de quedarte sin nada.',
    tone: 'verde',
    visual: (
      <div className="fc-mock">
        <p className="fc-mock__title">Productos</p>
        <table className="fc-table">
          <tbody>
            {(
              [
                ['Taza cerámica', '24', 'ok', 'Activo'],
                ['Cuaderno kraft', '3', 'pend', 'Stock bajo'],
                ['Botella térmica', '0', 'bad', 'Sin stock'],
              ] as const
            ).map(([n, q, s, l], i) => (
              <tr key={n} style={{ animationDelay: `${0.1 + i * 0.15}s` }}>
                <td><i className="fc-thumb" /> <b>{n}</b></td>
                <td>{q}</td>
                <td><StatusBadge kind={s} label={l} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="fc-alert fc-alert--warn"><TriangleAlert size={16} aria-hidden="true" /> 2 productos para reponer</div>
      </div>
    ),
  },
  {
    id: 'pagos',
    icon: CreditCard,
    tag: 'Cobros',
    title: <>Cobrá con <em>Mercado Pago</em> o como quieras.</>,
    body: 'Conectás tu cuenta y la plata va directo a vos. También efectivo, transferencia y QR.',
    tone: 'azul',
    visual: (
      <div className="fc-mock fc-mock--center">
        <small className="fc-muted">Pedido #1024</small>
        <div className="fc-amount">$ 26.290</div>
        <div className="fc-choice" role="presentation">
          <span className="is-on">Mercado Pago</span><span>Transferencia</span><span>Efectivo</span>
        </div>
        <div className="fc-alert fc-alert--ok"><CheckCircle2 size={16} aria-hidden="true" /> Pago aprobado</div>
      </div>
    ),
  },
  {
    id: 'entregas',
    icon: Bike,
    tag: 'Entregas',
    title: <>Tus pedidos <em>en el mapa.</em></>,
    body: 'Asignás un repartidor, seguís el pedido en vivo y el cliente confirma la entrega con su código.',
    tone: 'amarillo',
    visual: (
      <div className="fc-mock fc-map">
        <svg viewBox="0 0 300 200" aria-hidden="true">
          <path className="fc-map__route" d="M40 160 C 90 150, 90 90, 150 95 S 230 40, 262 44" />
        </svg>
        <span className="fc-map__pin fc-map__pin--a">🏪</span>
        <span className="fc-map__pin fc-map__pin--b">🏠</span>
        <span className="fc-map__rider">🛵</span>
        <div className="fc-toast"><StatusBadge kind="prep" label="En camino" /> Llega en 8 min</div>
      </div>
    ),
  },
  {
    id: 'marca',
    icon: Palette,
    tag: 'Tu marca',
    title: <>Una tienda con <em>tu cara.</em></>,
    body: 'Elegí los colores de tu tienda, subí tu logo o armá uno simple. Tus comprobantes salen con tu marca.',
    tone: 'terracota',
    visual: (
      <div className="fc-mock">
        <p className="fc-mock__title">Colores de tu tienda</p>
        <div className="fc-swatches">
          {['#c2410c', '#0f766e', '#1d4ed8', '#6d28d9', '#be185d'].map((c, i) => (
            <span key={c} className={i === 1 ? 'is-on' : ''} style={{ background: c, animationDelay: `${i * 0.1}s` }} />
          ))}
        </div>
        <div className="fc-storeprev">
          <span className="fc-storeprev__logo">LE</span>
          <b>Almacén La Esquina</b>
          <span className="fc-storeprev__cta">Ver catálogo</span>
        </div>
        <small className="fc-muted">Tu tienda usa tu paleta; los estados de pedidos y pagos se ven siempre igual.</small>
      </div>
    ),
  },
  {
    id: 'reportes',
    icon: BarChart3,
    tag: 'Reportes',
    title: <>Sabé qué se vende <em>y qué no.</em></>,
    body: 'Ventas del día, pedidos pendientes y caja en números claros, desde el celular.',
    tone: 'verde',
    visual: (
      <div className="fc-mock">
        <div className="fc-metrics">
          <div><span className="fc-ic fc-ic--amarillo">🛍️</span><b>24</b><small>Pedidos pendientes</small></div>
          <div><span className="fc-ic fc-ic--verde">💵</span><b>$ 250.000</b><small>Caja principal</small></div>
        </div>
        <div className="fc-bars">
          {[38, 52, 44, 70, 61, 88, 96].map((h, i) => (
            <i key={i} style={{ height: `${h}%`, animationDelay: `${i * 0.08}s` }} />
          ))}
        </div>
      </div>
    ),
  },
  {
    id: 'ia',
    icon: Sparkles,
    tag: 'Asistente con IA',
    title: <>Un asistente que <em>trabaja con vos.</em></>,
    body: 'Te va a sugerir precios, escribir las descripciones de tus productos y avisar qué conviene reponer.',
    tone: 'azul',
    soon: true,
    visual: (
      <div className="fc-mock">
        {[
          'Escribí la descripción de «Taza cerámica»',
          'El cuaderno kraft se agota el jueves: pedí 24',
          'Las botellas térmicas se venden más los lunes',
        ].map((t, i) => (
          <div key={t} className="fc-alert fc-alert--info" style={{ animationDelay: `${0.15 + i * 0.35}s` }}>
            <Sparkles size={16} aria-hidden="true" /> {t}
          </div>
        ))}
      </div>
    ),
  },
];

const INTERVAL_MS = 6500;

/**
 * The landing's stage: Wapsell's main features one after the other, in Design System 2.0 (light
 * matte surfaces, terracota for action, semantic tints only on small signals). Advances alone
 * (paused on hover, focus, a hidden tab or reduced motion) and moves with the tabs, the arrows,
 * the keyboard or a swipe.
 */
export function FeatureCarousel() {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  const touchX = useRef<number | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const slide = SLIDES[index];
  const running = !paused && !reduced;

  const go = useCallback((next: number) => setIndex((next + SLIDES.length) % SLIDES.length), []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // Keep the active tab in view on narrow screens (scrolls the strip only, never the page).
  useEffect(() => {
    const strip = tabs.current;
    const tab = strip?.children[index] as HTMLElement | undefined;
    if (strip && tab) strip.scrollTo({ left: tab.offsetLeft - strip.offsetLeft - 20, behavior: 'smooth' });
  }, [index]);

  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === 'visible') go(index + 1);
    }, INTERVAL_MS);
    return () => window.clearTimeout(timer);
  }, [index, running, go]);

  return (
    <section
      className="fc"
      aria-roledescription="carrusel"
      aria-label="Lo que podés hacer con Wapsell"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(index + 1);
        if (e.key === 'ArrowLeft') go(index - 1);
      }}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
        touchX.current = null;
      }}
    >
      <div ref={tabs} className="lp-inner fc__tabs" role="tablist" aria-label="Funciones">
        {SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={i === index}
            aria-controls={`fc-${s.id}`}
            className={`fc__tab${i === index ? ' is-on' : ''}`}
            onClick={() => go(i)}
          >
            <s.icon size={15} aria-hidden="true" />
            {s.tag}
          </button>
        ))}
      </div>

      <div className="lp-inner">
        <div
          className={`fc__stage fc--${slide.tone}`}
          id={`fc-${slide.id}`}
          role="tabpanel"
          aria-roledescription="diapositiva"
          aria-label={`${index + 1} de ${SLIDES.length}: ${slide.tag}`}
          key={slide.id}
        >
          <div className="fc__copy">
            <span className="fc__tag">
              <span className="fc__icon"><slide.icon size={18} aria-hidden="true" /></span>
              {slide.tag}
              {slide.soon && <small className="fc-badge fc-badge--pend">Próximamente</small>}
            </span>
            <h2 className="fc__title">{slide.title}</h2>
            <p className="fc__body">{slide.body}</p>
            <div className="fc__actions">
              <a className="lp-btn lp-btn--primary lp-btn--lg" href={START_HREF}>
                Probar gratis 14 días <ArrowRight size={18} aria-hidden="true" />
              </a>
              <span className="fc__count">{index + 1} / {SLIDES.length}</span>
            </div>
          </div>
          <div className="fc__visual" aria-hidden="true">{slide.visual}</div>
          <span className="fc__progress" aria-hidden="true">
            <b
              key={`${index}-${running}`}
              className={running ? 'is-running' : ''}
              style={{ animationDuration: `${INTERVAL_MS}ms` }}
            />
          </span>
        </div>
        <div className="fc__nav">
          <button type="button" className="fc__arrow" onClick={() => go(index - 1)} aria-label="Función anterior">
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button type="button" className="fc__arrow" onClick={() => go(index + 1)} aria-label="Función siguiente">
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

export const FEATURE_TAGS = SLIDES.map((s) => s.tag);
