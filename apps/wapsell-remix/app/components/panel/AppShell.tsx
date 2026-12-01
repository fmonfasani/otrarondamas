import type { ReactNode } from 'react';
import { Form, Link, NavLink, useLocation } from '@remix-run/react';
import type { LucideIcon } from 'lucide-react';
import { BarChart3, Boxes, History, ChevronDown, CreditCard, House, LogOut, MessagesSquare, Package, Palette, Receipt, RotateCcw, Settings, ShoppingBag, Truck, UserCog, Users, Wallet, Bike } from 'lucide-react';
import { Logo } from '~/components/brand/Logo';
import { badgeText } from '~/utils/alerts';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** Roles that can use the section (mirrors the API role matrix); absent = every staff role. */
  roles?: readonly string[];
}

const SELLING = ['OWNER', 'ADMIN', 'VENDEDOR'] as const;
const MANAGERS = ['OWNER', 'ADMIN'] as const;

/** AS-IS role names the panel may receive, as canonical roles (OR-B4-027 alias). */
const CANONICAL_ROLE: Record<string, string> = { ASISTENTE_LOCAL: 'VENDEDOR' };

/**
 * Sections of the business panel, only the ones the person's role can use (the API still
 * authorizes every call; this only avoids offering screens that would answer "no access").
 * New sections are added here as they ship.
 */
export function navItems(lang: string, role?: string): NavItem[] {
  const base = `/panel`;
  const all: NavItem[] = [
    { to: base, label: 'Inicio', icon: House, end: true },
    { to: `${base}/mensajes`, label: 'Mensajes', icon: MessagesSquare },
    { to: `${base}/pedidos`, label: 'Pedidos', icon: ShoppingBag },
    { to: `${base}/ventas`, label: 'Ventas', icon: Receipt, roles: SELLING },
    { to: `${base}/devoluciones`, label: 'Devoluciones', icon: RotateCcw },
    { to: `${base}/clientes`, label: 'Clientes', icon: Users, roles: SELLING },
    { to: `${base}/caja`, label: 'Caja', icon: Wallet, roles: SELLING },
    { to: `${base}/mercaderia`, label: 'Mercadería', icon: Package },
    { to: `${base}/inventario`, label: 'Inventario', icon: Boxes },
    { to: `${base}/compras`, label: 'Compras', icon: Truck, roles: ['OWNER', 'ADMIN', 'GESTOR_DE_STOCK'] },
    { to: `${base}/reportes`, label: 'Reportes', icon: BarChart3, roles: MANAGERS },
    { to: `${base}/equipo`, label: 'Equipo', icon: UserCog, roles: MANAGERS },
    { to: `${base}/auditoria`, label: 'Auditoría', icon: History },
    { to: `${base}/cobros`, label: 'Cobros', icon: CreditCard, roles: ['OWNER'] },
    { to: `${base}/marca`, label: 'Tu marca', icon: Palette, roles: ['OWNER'] },
    { to: `${base}/ajustes`, label: 'Ajustes', icon: Settings, roles: MANAGERS },
  ];
  if (role === undefined) return all;
  const canonical = CANONICAL_ROLE[role] ?? role;
  // Fase 5 (OR-B4-054): a courier only carries their own deliveries.
  if (canonical === 'REPARTIDOR') return [{ to: `${base}/entregas`, label: 'Mis entregas', icon: Bike, end: true }];
  return all.filter((item) => !item.roles || item.roles.includes(canonical));
}

export interface ShellUser {
  nombre: string;
  empresaNombre: string;
  rol: string;
  /** RF-17: whether to tell the person their dossier blocks them (see dossierStanding). */
  dossier?: 'ok' | 'pending' | 'relogin';
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor',
  ASISTENTE_LOCAL: 'Vendedor',
  GESTOR_DE_STOCK: 'Gestor de stock',
  REPARTIDOR: 'Repartidor',
};

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * Business panel chrome, from the Figma messaging-center mockup (145:12487): a 64px
 * toolbar (logo, "Negocio / Sección", role pill, avatar) and a 64px icon rail. On mobile
 * the rail becomes a bottom tab bar.
 */
export function AppShell({
  user,
  lang,
  unread = 0,
  children,
}: {
  user: ShellUser;
  lang: string;
  /** E2 — unread messages, shown on «Mensajes». */
  unread?: number;
  children: ReactNode;
}) {
  const items = navItems(lang, user.rol);
  const { pathname } = useLocation();
  const current =
    [...items].sort((a, b) => b.to.length - a.to.length).find((item) => pathname.startsWith(item.to)) ?? items[0];

  return (
    <div className="ws-panel">
      <header className="ws-panel__toolbar">
        <Logo variant="dark" href={items[0].to} />
        <span className="ws-panel__workspace">
          {user.empresaNombre} / {current.label}
          <ChevronDown size={14} aria-hidden="true" />
        </span>
        <div className="ws-panel__account">
          <span className="ws-chip ws-chip--success">{ROLE_LABELS[user.rol] ?? user.rol}</span>
          {/* Keyed by the path so it closes after choosing a link. */}
          <details className="ws-panel__menu" key={pathname}>
            <summary className="ws-avatar" aria-label={`Cuenta de ${user.nombre}`}>
              {initials(user.nombre)}
            </summary>
            <div className="ws-panel__menu-list">
              <p>
                <b>{user.nombre}</b>
                <span>{user.empresaNombre}</span>
              </p>
              <Link to={`/panel/perfil`} className="ws-panel__menu-link">
                Mi perfil
              </Link>
              <Link to={`/panel/mi-legajo`} className="ws-panel__menu-link">
                Mi legajo
              </Link>
              {/* Login por rol: the same person, as a customer of every store. */}
              <Link to="/entrar?como=cliente" className="ws-panel__menu-link">
                Comprar en Wapsell
              </Link>
              <Form method="post" action="/logout">
                <button type="submit">
                  <LogOut size={16} aria-hidden="true" /> Cerrar sesión
                </button>
              </Form>
            </div>
          </details>
        </div>
      </header>

      <div className="ws-panel__body">
        <nav className="ws-panel__rail" aria-label="Secciones">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `ws-panel__nav${isActive ? ' is-active' : ''}`}
              title={item.label}
            >
              <item.icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
              {item.to.endsWith('/mensajes') && unread > 0 ? (
                <span className="ws-panel__badge" aria-label={`${unread} sin leer`}>
                  {badgeText(unread)}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
        <main className="ws-panel__main">
          <DossierNotice standing={user.dossier ?? 'ok'} lang={lang} onDossierPage={pathname.endsWith('/mi-legajo')} />
          {children}
        </main>
      </div>
    </div>
  );
}

/** Why the panel cannot load data for a person whose dossier is not approved yet. */
function DossierNotice({ standing, onDossierPage }: Readonly<{ standing: string; lang: string; onDossierPage: boolean }>) {
  if (standing === 'pending' && !onDossierPage) {
    return (
      <p className="ws-alert ws-dossier-notice" role="alert">
        Todavía no podés operar: completá tu legajo y esperá que el Owner lo apruebe.{' '}
        <Link className="ws-link" to={`/panel/mi-legajo`}>Completar mi legajo</Link>
      </p>
    );
  }
  if (standing === 'relogin') {
    return (
      <div className="ws-notice ws-dossier-notice" role="status">
        Tu legajo ya fue aprobado. Cerrá sesión y volvé a ingresar para empezar a operar.{' '}
        <Form method="post" action="/logout" className="ws-dossier-notice__form">
          <button type="submit" className="ws-link">Cerrar sesión</button>
        </Form>
      </div>
    );
  }
  return null;
}
