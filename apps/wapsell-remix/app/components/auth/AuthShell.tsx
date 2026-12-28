import type { ReactNode } from 'react';
import { BarChart3, Bell, MapPin, MessageSquareText, ShoppingCart } from 'lucide-react';
import { Logo } from '~/components/brand/Logo';

/** Where "¿Necesitas ayuda?" points until a support channel is defined. */
export const SUPPORT_HREF = '/#ayuda';

/**
 * Which story the dark panel tells. `negocio` is the original Figma panel (chat bubbles);
 * `compra` is the photo panel of the sign-in redesign (Owner, 2026-12-17): a buyer ordering
 * from a nearby store by chat. `gestion` is the photo panel of the sign-up (Owner, 2026-12-17):
 * a laptop with the Wapsell inbox, for the business side. `parque` is the photo panel of the
 * buyer sign-up (Owner, 2026-12-17): a young woman shopping from her phone in a park.
 */
export type AuthPanel = 'negocio' | 'compra' | 'gestion' | 'parque';

const PANEL_CLASS: Record<AuthPanel, string> = {
  negocio: 'ws-auth',
  compra: 'ws-auth ws-auth--compra',
  gestion: 'ws-auth ws-auth--compra ws-auth--gestion',
  parque: 'ws-auth ws-auth--compra ws-auth--parque',
};

/**
 * Layout of the auth screens — Figma "Ingresar a Wapsell · Web" (145:13208) and
 * "· Móvil" (145:13261). Web: dark brand panel + centered form. Mobile: dark logo,
 * "Volver a Wapsell", form and footer. Inside the Android apps (`back={false}`) there is no
 * "Volver a Wapsell": the public landing it leads to is not part of the apps.
 */
export function AuthShell({
  children,
  panel = 'negocio',
  back = true,
}: Readonly<{ children: ReactNode; panel?: AuthPanel; back?: boolean }>) {
  return (
    <div className={PANEL_CLASS[panel]}>
      {panel === 'compra' && <ShoppingPanel />}
      {panel === 'gestion' && <ManagementPanel />}
      {panel === 'parque' && <ParkPanel />}
      {panel === 'negocio' && <BusinessPanel />}

      <main className="ws-auth__main">
        <div className="ws-auth__mobile-header">
          <Logo variant="dark" />
          {back ? (
            <a className="ws-auth__back" href="/">
              <img src="/brand/arrow-left.svg" alt="" width={16} height={16} />
              Volver a Wapsell
            </a>
          ) : null}
        </div>

        <nav className="ws-auth__utility" aria-label="Navegación">
          {back ? <a href="/">← Volver a Wapsell</a> : <span />}
          <a href={SUPPORT_HREF}>¿Necesitas ayuda? ↗</a>
        </nav>

        <div className="ws-auth__content">{children}</div>

        <footer className="ws-auth__footer">
          <a className="ws-auth__help" href={SUPPORT_HREF}>
            ¿Necesitas ayuda? Contacta a soporte ↗
          </a>
          <p className="ws-auth__legal">
            Al continuar, aceptas los <a href="/terminos">Términos y condiciones</a>
            <br />y la <a href="/privacidad">Política de privacidad</a> de Wapsell.
          </p>
        </footer>
      </main>
    </div>
  );
}

/** Figma 145:13208: dark panel with the business story and two chat bubbles. */
function BusinessPanel() {
  return (
    <aside className="ws-auth__brand" aria-label="Wapsell">
      <Logo variant="light" />
      <div className="ws-brand-story">
        <p className="ws-brand-story__eyebrow">CADA CONVERSACIÓN CUENTA</p>
        <p className="ws-brand-story__title">
          Más cerca
          <br />
          de tus clientes.
          <br />
          Más lejos
          <br />
          del caos.
        </p>
        <p className="ws-brand-story__lead">
          Tu equipo, tus canales y el contexto que necesitas. Todo listo para seguir la
          conversación.
        </p>
        <div className="ws-brand-chat" aria-hidden="true">
          <div className="ws-brand-chat__bubble ws-brand-chat__bubble--customer">
            <img src="/brand/message-circle.svg" alt="" width={20} height={20} />
            <span>Hola, ¿me ayudas a elegir?</span>
          </div>
          <div className="ws-brand-chat__bubble ws-brand-chat__bubble--team">
            <span>¡Claro! Cuéntame qué estás buscando.</span>
          </div>
        </div>
      </div>
      <div className="ws-brand-footer">
        <span>© 2026 Wapsell</span>
        <span>Conversar. Conectar. Vender.</span>
      </div>
    </aside>
  );
}

/**
 * Sign-in redesign (Owner's reference, 2026-12-17): photo of a phone with a Wapsell order
 * chat on a wooden table, under a dark gradient so the white headline keeps its contrast.
 */
function ShoppingPanel() {
  return (
    <aside className="ws-auth__brand ws-brand-photo" aria-label="Wapsell">
      <Logo variant="light" />
      <div className="ws-brand-story">
        <p className="ws-brand-story__eyebrow">VENTAS, PEDIDOS Y PAGOS</p>
        <p className="ws-brand-story__title">
          Comprá en tus negocios <span className="ws-brand-story__accent">más cercanos.</span>
        </p>
        <p className="ws-brand-story__lead">
          Chateá, buscá, elegí, comprá y hacé el seguimiento de tus pedidos,{' '}
          <strong>todo en un solo lugar.</strong>
        </p>
        <span className="ws-brand-story__underline" aria-hidden="true" />
      </div>
      <div className="ws-brand-footer">
        <span>© 2026 Wapsell</span>
        <span>Conversar. Conectar. Comprar.</span>
      </div>
    </aside>
  );
}

const BENEFITS = [
  { Icon: MessageSquareText, text: 'Conversá y vendé desde un solo lugar' },
  { Icon: ShoppingCart, text: 'Gestioná pedidos y cobros' },
  { Icon: BarChart3, text: 'Controlá tu negocio con reportes' },
] as const;

/**
 * Sign-up redesign (Owner's reference, 2026-12-17): photo of a laptop with the Wapsell inbox
 * on a wooden table; the story sits on the dark wall to the right, under a dark gradient.
 */
function ManagementPanel() {
  return (
    <aside className="ws-auth__brand ws-brand-photo ws-brand-photo--gestion" aria-label="Wapsell">
      <Logo variant="light" />
      <p className="ws-brand-photo__kicker">VENTAS, ATENCIÓN Y GESTIÓN</p>
      <div className="ws-brand-story ws-brand-story--rule">
        <p className="ws-brand-story__title">
          Tus clientes de barrio, <span className="ws-brand-story__accent">más cerca.</span>
        </p>
        <p className="ws-brand-story__lead">
          Centralizá tus conversaciones, ventas, pedidos y clientes, con reportes en tiempo real.
        </p>
        <ul className="ws-brand-benefits">
          {BENEFITS.map(({ Icon, text }) => (
            <li key={text}>
              <span className="ws-brand-benefits__icon" aria-hidden="true">
                <Icon size={26} strokeWidth={1.75} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}

const BUYER_BENEFITS = [
  { Icon: ShoppingCart, text: 'Comprá fácilmente en tus negocios' },
  { Icon: MapPin, text: 'Seguimiento en tiempo real' },
  { Icon: Bell, text: 'Recibí novedades, pedidos y promos' },
] as const;

/**
 * Buyer sign-up redesign (Owner's reference, 2026-12-17): photo of a young woman shopping from
 * her phone in a park; the story sits on the left, under a dark gradient.
 */
function ParkPanel() {
  return (
    <aside className="ws-auth__brand ws-brand-photo ws-brand-photo--parque" aria-label="Wapsell">
      <Logo variant="light" />
      <div className="ws-brand-story">
        <p className="ws-brand-photo__kicker">COMPRÁ EN TUS NEGOCIOS FAVORITOS</p>
        <p className="ws-brand-story__title">
          Tus compras, más cerca, <span className="ws-brand-story__accent">más libres.</span>
        </p>
        <p className="ws-brand-story__lead">
          Descubrí, elegí y comprá en los negocios de tu barrio, desde donde estés.
        </p>
        <span className="ws-brand-story__underline" aria-hidden="true" />
        <ul className="ws-brand-benefits">
          {BUYER_BENEFITS.map(({ Icon, text }) => (
            <li key={text}>
              <span className="ws-brand-benefits__icon" aria-hidden="true">
                <Icon size={26} strokeWidth={1.75} />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
