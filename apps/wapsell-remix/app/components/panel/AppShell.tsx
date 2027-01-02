import { byPermission, roleName, type Viewer } from '~/utils/viewer';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Form, Link, useLocation, useMatches } from 'react-router';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Bike,
  Boxes,
  Calculator,
  CircleDollarSign,
  IdCard,
  Landmark,
  Banknote,
  ChevronDown,
  ChevronsLeft,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  FolderTree,
  FileUser,
  History,
  House,
  Image,
  LogOut,
  Megaphone,
  Menu,
  MessageSquare,
  NotebookPen,
  Package,
  Palette,
  Percent,
  Radio,
  Receipt,
  RotateCcw,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Store,
  Tag,
  TrendingUp,
  Truck,
  UserCog,
  Users,
  Wallet,
  Warehouse,
  QrCode,
  ScanLine,
  ReceiptText,
  ShieldCheck,
  LifeBuoy,
  ListChecks,
  CalendarClock,
  HandCoins,
  Heart,
  Sparkles,
  TicketPercent,
  Scale,
} from 'lucide-react';
import { tabHref } from '~/utils/product-views';
import { Logo } from '~/components/brand/Logo';
import { BranchSelector } from './BranchSelector';
import type { BranchOption } from '~/utils/branches';
import { badgeText } from '~/utils/alerts';
import { MODERATION_CONTACT } from '~/utils/reportes';
import { formatDateTime } from '~/utils/format';
import { useInAndroidApp } from '~/hooks/useInAndroidApp';
import { SectionTabsContext } from './PageParts';

/** One screen of the panel (a tab inside a section). */
export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  /** Roles that can use the screen (mirrors the API role matrix); absent = every staff role. */
  roles?: readonly string[];
  /**
   * OR-B4-084: what the screen asks for, for whoever holds a stored role. Without it, a screen with
   * `roles` is the fixed roles' alone and one without them is everybody's.
   */
  permission?: string;
  /** SSD-SUC-001: only for a business with more than one branch. */
  severalBranches?: boolean;
}

/** A section of the side menu; its tabs are the screens shown inside it. */
export interface NavGroup {
  key: string;
  label: string;
  icon: LucideIcon;
  /** Shown apart, at the bottom of the menu (Ajustes). */
  footer?: boolean;
  tabs: NavItem[];
}

const SELLING = ['OWNER', 'ADMIN', 'VENDEDOR'] as const;
const MANAGERS = ['OWNER', 'ADMIN'] as const;
const STOCK = ['OWNER', 'ADMIN', 'GESTOR_DE_STOCK'] as const;
// SSD-CAT-FOTO-001 BR-FOTO-012: the sellers see the photos (to send them), without changing them.
const PHOTO_VIEWERS = [...STOCK, 'VENDEDOR', 'ASISTENTE_LOCAL'] as const;

/** AS-IS role names the panel may receive, as canonical roles (OR-B4-027 alias). */
const CANONICAL_ROLE: Record<string, string> = { ASISTENTE_LOCAL: 'VENDEDOR' };

function allGroups(): NavGroup[] {
  const base = '/panel';
  return [
    { key: 'inicio', label: 'Inicio', icon: House, tabs: [{ to: base, label: 'Inicio', icon: House, end: true }] },
    { key: 'mensajeria', label: 'Mensajería', icon: MessageSquare, tabs: [{ to: `${base}/mensajes`, permission: 'MESSAGING_USE', label: 'Mensajes', icon: MessageSquare }] },
    {
      key: 'pedidos',
      label: 'Pedidos',
      icon: ShoppingBag,
      tabs: [
        { to: `${base}/pedidos`, permission: 'ORDERS_VIEW', label: 'Pedidos', icon: ShoppingBag },
        { to: `${base}/pedidos/vivo`, permission: 'ORDERS_VIEW', label: 'Pedidos en vivo', icon: Radio },
        { to: `${base}/pedidos/entregas`, permission: 'ORDERS_VIEW', label: 'Entregas', icon: Truck },
        // D-PAY-24/27: the transfers customers said they made, to confirm.
        { to: `${base}/pedidos/transferencias`, permission: 'ORDERS_VIEW', label: 'Transferencias', icon: Banknote },
      ],
    },
    {
      key: 'ventas',
      label: 'Ventas',
      icon: ShoppingCart,
      tabs: [
        { to: `${base}/ventas`, permission: 'SALES_CREATE', label: 'Ventas', icon: ShoppingCart, roles: SELLING },
        { to: `${base}/ventas/historial`, permission: 'SALES_VIEW', label: 'Historial', icon: Receipt, roles: SELLING },
        { to: `${base}/devoluciones`, permission: 'RETURNS_VIEW', label: 'Devoluciones', icon: RotateCcw, roles: SELLING },
      ],
    },
    {
      key: 'caja',
      label: 'Caja',
      icon: Calculator,
      // Marco estándar: the module's tabs (the turno detail, /caja/turnos/:id, stays under «Caja»).
      tabs: [
        { to: `${base}/caja`, permission: 'CASH_VIEW', label: 'Caja', icon: Wallet, roles: SELLING },
        { to: `${base}/caja/movimientos`, permission: 'CASH_VIEW', label: 'Movimientos', icon: ArrowLeftRight, roles: SELLING },
        { to: `${base}/caja/arqueo`, permission: 'CASH_CLOSE', label: 'Arqueo', icon: Calculator, roles: SELLING },
        { to: `${base}/caja/cierres`, permission: 'CASH_VIEW', label: 'Cierres', icon: History, roles: SELLING },
      ],
    },
    {
      key: 'clientes',
      label: 'Clientes',
      icon: Users,
      tabs: [
        { to: `${base}/clientes`, permission: 'CUSTOMERS_VIEW', label: 'Clientes', icon: Users, roles: SELLING },
        // OR-B4-081: who owes, since when, and collecting it.
        { to: `${base}/clientes/cuenta-corriente`, permission: 'RECEIVABLES_VIEW', label: 'Cuenta corriente', icon: NotebookPen, roles: SELLING },
      ],
    },
    {
      // SSD-PINV-001 (fase 1): what is sold and at what price, apart from how much there is. The menu
      // only places each screen; its domain, permission and URL stay the same (BR-PINV-002).
      key: 'productos',
      label: 'Productos',
      icon: Package,
      tabs: [
        { to: `${base}/mercaderia`, permission: 'CATALOG_VIEW', label: 'Productos', icon: Package },
        // SSD-INV-QR-001: product QR and labels (its URL moves in fase 2, D-PINV-02).
        { to: `${base}/inventario/etiquetas`, permission: 'CATALOG_MANAGE', label: 'Etiquetas y QR', icon: QrCode, roles: STOCK },
        { to: `${base}/mercaderia/categorias`, permission: 'CATALOG_MANAGE', label: 'Categorías', icon: FolderTree, roles: STOCK },
        // D-PINV-01 B (Owner, 2026-12-31): prices and offers go with the products.
        { to: `${base}/mercaderia/ofertas`, permission: 'CATALOG_VIEW', label: 'Ofertas', icon: Tag },
        // SSD-CAT-COMBO-001: several products sold together at one price, apart from Ofertas.
        { to: `${base}/mercaderia/combos`, permission: 'CATALOG_VIEW', label: 'Combos', icon: Boxes },
        { to: `${base}/mercaderia/precios`, permission: 'PRICING_CHANGE', label: 'Precios', icon: Percent, roles: MANAGERS },
        { to: `${base}/mercaderia/fotos`, permission: 'CATALOG_VIEW', label: 'Fotos', icon: Image, roles: PHOTO_VIEWERS },
        { to: `${base}/mercaderia/importar`, permission: 'PRICING_CHANGE', label: 'Importar', icon: FileSpreadsheet, roles: MANAGERS },
        { to: `${base}/mercaderia/actividad`, permission: 'CATALOG_MANAGE', label: 'Actividad', icon: History, roles: STOCK },
      ],
    },
    {
      // SSD-PINV-001 (fase 1): how much there is and what happened to it.
      key: 'inventario',
      label: 'Inventario',
      icon: Warehouse,
      tabs: [
        { to: `${base}/inventario`, permission: 'INVENTORY_VIEW', label: 'Stock', icon: Warehouse },
        { to: `${base}/inventario/conteo`, permission: 'INVENTORY_ADJUST', label: 'Conteo', icon: ClipboardCheck, roles: STOCK },
        // SSD-INV-QR-001: inventory by scanning.
        { to: `${base}/inventario/sesiones`, permission: 'INVENTORY_ADJUST', label: 'Inventarios', icon: ScanLine, roles: STOCK },
        // SSD-SUC-001 E3: goods from one branch to another.
        { to: `${base}/inventario/transferencias`, permission: 'INVENTORY_VIEW', label: 'Transferencias', icon: ArrowLeftRight, roles: STOCK, severalBranches: true },
      ],
    },
    {
      // D-PROC-02 (Owner, 2026-12-19; confirmed 2026-12-28): Compras is its own module, apart from
      // the inventory; suppliers and their catalogs live inside it.
      key: 'compras',
      label: 'Compras',
      icon: Truck,
      tabs: [
        { to: `${base}/compras`, permission: 'PURCHASES_VIEW', label: 'Compras', icon: Truck, roles: STOCK },
        { to: `${base}/compras/proveedores`, permission: 'PURCHASES_VIEW', label: 'Proveedores', icon: Users, roles: STOCK },
        { to: `${base}/compras/sugerencia`, permission: 'PURCHASES_VIEW', label: 'Sugerencia', icon: ListChecks, roles: STOCK },
        // D-PROC-12 / PROC-V09: a product's suppliers side by side.
        { to: `${base}/compras/comparar`, permission: 'PURCHASES_VIEW', label: 'Comparar', icon: Scale, roles: STOCK },
        // D-PROC-20 / PROC-V14: what is owed to suppliers and when.
        { to: `${base}/compras/a-pagar`, permission: 'PURCHASES_VIEW', label: 'A pagar', icon: CalendarClock, roles: STOCK },
        // SSD-PROC-DOC-001 E1: a supplier's invoice or delivery note loaded in one step.
        { to: `${base}/compras/documentos`, permission: 'PURCHASES_VIEW', label: 'Facturas y remitos', icon: ReceiptText, roles: STOCK },
      ],
    },
    {
      key: 'colaboradores',
      label: 'Colaboradores',
      icon: IdCard,
      tabs: [
        { to: `${base}/equipo`, permission: 'USERS_VIEW', label: 'Equipo', icon: UserCog, roles: MANAGERS },
        { to: `${base}/mi-legajo`, label: 'Mi legajo', icon: FileUser },
        { to: `${base}/roles`, permission: 'USERS_VIEW', label: 'Roles y permisos', icon: ShieldCheck, roles: MANAGERS },
      ],
    },
    {
      key: 'pagos',
      label: 'Pasarelas de pago',
      icon: Landmark,
      tabs: [
        // D-PAY-11: every role with PAYMENTS_VIEW.
        { to: `${base}/cobros/movimientos`, permission: 'PAYMENTS_VIEW', label: 'Cobros', icon: Receipt, roles: SELLING },
        // D-PAY-13: refunds to give back by hand or that Mercado Pago could not make (PAYMENTS_REFUND).
        { to: `${base}/cobros/reembolsos`, permission: 'PAYMENTS_REFUND', label: 'Reembolsos', icon: RotateCcw, roles: MANAGERS },
        { to: `${base}/cobros`, permission: 'PAYMENTS_CONFIGURE', label: 'Configuración · Mercado Pago y CUIT', icon: CreditCard, roles: ['OWNER'], end: true },
      ],
    },
    {
      // SSD-CRE-001 §9: the Wapsell Red, seen from the business (CREATORS_VIEW: Owner, Admin, Vendedor).
      key: 'red',
      label: 'Red',
      icon: Sparkles,
      tabs: [
        { to: `${base}/creadores`, permission: 'CREATORS_VIEW', label: 'Creadores', icon: Sparkles, roles: SELLING, end: true },
        { to: `${base}/creadores/favoritos`, permission: 'CREATORS_VIEW', label: 'Favoritos', icon: Heart, roles: SELLING },
        { to: `${base}/atribucion`, permission: 'ATTRIBUTION_VIEW', label: 'Atribución', icon: TicketPercent, roles: MANAGERS },
        { to: `${base}/campanas`, permission: 'CAMPAIGNS_VIEW', label: 'Campañas', icon: Megaphone, roles: MANAGERS },
        { to: `${base}/liquidaciones`, permission: 'SETTLEMENTS_VIEW', label: 'Liquidaciones', icon: HandCoins, roles: MANAGERS },
      ],
    },
    {
      key: 'reportes',
      label: 'Reportes',
      icon: BarChart3,
      tabs: [
        { to: `${base}/reportes`, permission: 'REPORTS_VIEW', label: 'Reportes', icon: BarChart3, roles: MANAGERS },
        // OR-B4-083: what came in and went out, from every module; the Owner's alone (D-FIN-16 C).
        { to: `${base}/reportes/ingresos-y-gastos`, label: 'Ingresos y gastos', icon: CircleDollarSign, roles: ['OWNER'] },
        { to: `${base}/auditoria`, permission: 'AUDIT_VIEW_OWN', label: 'Auditoría', icon: History },
        // SSD-RNT-001: what the business earns is the Owner's alone (D-FIN-16 C).
        { to: `${base}/reportes/rentabilidad`, label: 'Rentabilidad', icon: TrendingUp, roles: ['OWNER'] },
      ],
    },
    {
      key: 'ajustes',
      label: 'Ajustes',
      icon: Settings,
      footer: true,
      tabs: [
        { to: `${base}/ajustes`, label: 'Ajustes', icon: Settings, roles: MANAGERS },
        // SSD-SUC-001: the Admin sees the branches they work in; the Owner changes them.
        { to: `${base}/sucursales`, permission: 'BRANCHES_VIEW', label: 'Sucursales', icon: Store, roles: MANAGERS },
        { to: `${base}/marca`, permission: 'BRAND_MANAGE', label: 'Tu marca', icon: Palette, roles: ['OWNER'] },
        // OR-B4-074: the Wapsell plan and its monthly payment (PAYMENTS_CONFIGURE, Owner only).
        { to: `${base}/plan`, permission: 'PAYMENTS_CONFIGURE', label: 'Tu plan', icon: CreditCard, roles: ['OWNER'] },
        { to: `${base}/pedidos-wapsell`, label: 'Pedidos a Wapsell', icon: LifeBuoy, roles: ['OWNER'] },
      ],
    },
  ];
}

/**
 * Sections of the business panel with only the screens the person's role can use (the API
 * still authorizes every call; this only avoids offering screens that would answer "no
 * access"). A section with no screen left is not shown.
 */
export function navGroups(_lang: string, viewer?: Viewer | string, severalBranches = false): NavGroup[] {
  if (viewer === undefined) return allGroups();
  const groups = allGroups().map((group) => ({ ...group, tabs: group.tabs.filter((tab) => severalBranches || !tab.severalBranches) }));
  const role = typeof viewer === 'string' ? viewer : (viewer.rol ?? '');
  if (typeof viewer !== 'string' && byPermission(viewer)) return storedRoleGroups(groups, viewer);
  const canonical = CANONICAL_ROLE[role] ?? role;
  // Fase 5 (OR-B4-054): a courier only carries their own deliveries.
  if (canonical === 'REPARTIDOR') {
    return [OWN_DELIVERIES];
  }
  return groups
    .map((group) => ({ ...group, tabs: group.tabs.filter((tab) => !tab.roles || tab.roles.includes(canonical)) }))
    .filter((group) => group.tabs.length > 0);
}

const OWN_DELIVERIES: NavGroup = { key: 'entregas', label: 'Mis entregas', icon: Bike, tabs: [{ to: '/panel/entregas', label: 'Mis entregas', icon: Bike, end: true }] };

/** OR-B4-084: the menu of a stored role or of several profiles, by their permissions. */
function storedRoleGroups(groups: NavGroup[], viewer: Viewer): NavGroup[] {
  const can = (permission: string) => viewer.permisosRol?.includes(permission) ?? false;
  const own = groups
    .map((group) => ({ ...group, tabs: group.tabs.filter((tab) => (tab.permission ? can(tab.permission) : !tab.roles)) }))
    .filter((group) => group.tabs.length > 0);
  // Whoever assigns deliveries sees them in Pedidos; the rest need the screen of their own.
  return can('DELIVERIES_OWN') && !can('ORDERS_VIEW') ? [...own, OWN_DELIVERIES] : own;
}

/** Every screen the person can open, in menu order. */
export function navItems(lang: string, viewer?: Viewer | string): NavItem[] {
  return navGroups(lang, viewer).flatMap((group) => group.tabs);
}

function matches(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to || pathname === `${item.to}/`;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

/** The section and screen the path belongs to (the most specific screen wins). */
export function activeNav(groups: NavGroup[], pathname: string): { group?: NavGroup; tab?: NavItem } {
  let best: { group?: NavGroup; tab?: NavItem } = {};
  for (const group of groups) {
    for (const tab of group.tabs) {
      if (matches(tab, pathname) && (!best.tab || tab.to.length > best.tab.to.length)) best = { group, tab };
    }
  }
  return best;
}

export interface ShellUser extends Viewer {
  nombre: string;
  empresaNombre: string;
  rol: string;
  /** The version of the person's photo (their own, or the one from Google); initials without one. */
  foto?: string | null;
  /** RF-17: whether to tell the person their dossier blocks them (see dossierStanding). */
  dossier?: 'ok' | 'pending' | 'relogin';
  /** OR-B4-065: Wapsell suspended the store, and why. */
  suspension?: { motivo: string } | null;
  /** OR-B4-074: the Wapsell plan is unpaid: paused already, or the date it will pause. */
  planImpago?: PlanNoticeData | null;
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

const RAIL_KEY = 'ws-panel-rail';

/**
 * Business panel chrome: a toolbar (menu button, logo, «Negocio / Sección», notices, role,
 * avatar), a side menu that opens with names or closes to icons (desktop; remembered per
 * browser) and, for sections with several screens, a row of tabs above the content. On
 * mobile the menu is a bottom bar with one entry per section.
 */
export function AppShell({
  user,
  lang,
  unread = 0,
  branches = [],
  branch = null,
  severalBranches = false,
  children,
}: {
  user: ShellUser;
  lang: string;
  /** E2 — unread messages, shown on «Mensajería» and the bell. */
  unread?: number;
  /** SSD-SUC-001 — the branches the person works in, and the one chosen (null: all of them). */
  branches?: BranchOption[];
  branch?: string | null;
  /** The business has more than one, even if this person works in only one. */
  severalBranches?: boolean;
  children: ReactNode;
}) {
  const groups = useMemo(() => navGroups(lang, user, severalBranches), [lang, user, severalBranches]);
  const { pathname } = useLocation();
  const { group: currentGroup = groups[0], tab: currentTab } = useMemo(() => activeNav(groups, pathname), [groups, pathname]);
  const [collapsed, toggle] = useRailState();
  const ownHeader = useOwnHeader();
  const sectionTabs = useMemo(
    () =>
      currentGroup && currentGroup.tabs.length > 1 && currentTab ? (
        <PanelTabs tabs={currentGroup.tabs} current={currentTab} label={currentGroup.label} />
      ) : null,
    [currentGroup, currentTab],
  );

  const main = groups.filter((group) => !group.footer);
  const footer = groups.filter((group) => group.footer);
  const hasMessages = groups.some((group) => group.key === 'mensajeria');
  const renderGroup = (group: NavGroup) => (
    <RailLink key={group.key} group={group} active={group.key === currentGroup?.key} unread={unread} />
  );

  return (
    <div className={`ws-panel${collapsed ? ' is-rail-closed' : ''}`}>
      <header className="ws-panel__toolbar">
        <div className="ws-panel__brand">
          <button
            type="button"
            className="ws-panel__rail-toggle"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Abrir menú' : 'Cerrar menú'}
            title={collapsed ? 'Abrir menú' : 'Cerrar menú'}
          >
            {collapsed ? <Menu size={20} aria-hidden="true" /> : <ChevronsLeft size={20} aria-hidden="true" />}
          </button>
          <Logo variant="dark" href={groups[0].tabs[0].to} />
        </div>
        <span className="ws-panel__workspace">
          {user.empresaNombre} / {currentTab && currentGroup && currentGroup.tabs.length > 1 ? currentTab.label : currentGroup?.label}
          <ChevronDown size={14} aria-hidden="true" />
        </span>
        {/* Back to the section's list: what is open may belong to another branch. */}
        <BranchSelector branches={branches} chosen={branch} back={currentTab?.to ?? '/panel'} />
        <div className="ws-panel__account">
          {hasMessages ? (
            <Link to="/panel/mensajes" className="ws-panel__bell" aria-label={unread > 0 ? `Avisos: ${unread} sin leer` : 'Avisos'}>
              <Bell size={20} aria-hidden="true" />
              {unread > 0 ? <span className="ws-panel__bell-dot" aria-hidden="true" /> : null}
            </Link>
          ) : null}
          <span className="ws-chip ws-chip--success">{roleName(user, ROLE_LABELS)}</span>
          {/* Keyed by the path so it closes after choosing a link. */}
          <details className="ws-panel__menu" key={pathname}>
            <summary className="ws-avatar" aria-label={`Cuenta de ${user.nombre}`}>
              {user.foto ? <img src={`/panel/perfil/foto?v=${user.foto}`} alt="" /> : initials(user.nombre)}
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
          {main.map(renderGroup)}
          {footer.length > 0 ? <hr className="ws-panel__rail-sep" /> : null}
          {footer.map(renderGroup)}
        </nav>
        <main className="ws-panel__main">
          {user.suspension ? <SuspensionNotice motivo={user.suspension.motivo} /> : null}
          {user.planImpago && !user.suspension ? (
            <UnpaidPlanNotice plan={user.planImpago} owner={(CANONICAL_ROLE[user.rol] ?? user.rol) === 'OWNER'} onPlanPage={pathname.endsWith('/plan')} />
          ) : null}
          <DossierNotice standing={user.dossier ?? 'ok'} lang={lang} onDossierPage={pathname.endsWith('/mi-legajo')} />
          {/* A page with its own header (handle.pageHeader) places the tabs under it. */}
          {sectionTabs && !ownHeader ? sectionTabs : null}
          <SectionTabsContext.Provider value={sectionTabs}>{children}</SectionTabsContext.Provider>
        </main>
      </div>
    </div>
  );
}

/** Whether the side menu is closed (remembered per browser), and how to flip it. */
function useRailState(): [boolean, () => void] {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(RAIL_KEY) === 'closed');
    } catch {
      /* no storage: the menu stays open */
    }
  }, []);
  const toggle = () =>
    setCollapsed((was) => {
      try {
        window.localStorage.setItem(RAIL_KEY, was ? 'open' : 'closed');
      } catch {
        /* no storage: only this visit */
      }
      return !was;
    });
  return [collapsed, toggle];
}

/** Whether the current page draws its own header (and so places the section tabs itself). */
function useOwnHeader(): boolean {
  return useMatches().some((match) => (match.handle as { pageHeader?: boolean } | undefined)?.pageHeader === true);
}

/** One section in the side menu (unread count on Mensajería). */
function RailLink({ group, active, unread }: Readonly<{ group: NavGroup; active: boolean; unread: number }>) {
  return (
    <Link
      to={group.tabs[0].to}
      className={`ws-panel__nav${active ? ' is-active' : ''}`}
      aria-current={active ? 'page' : undefined}
      title={group.label}
    >
      <group.icon size={20} aria-hidden="true" />
      <span className="ws-panel__nav-label">{group.label}</span>
      {group.key === 'mensajeria' && unread > 0 ? (
        <span className="ws-panel__badge" aria-label={`${unread} sin leer`}>
          {badgeText(unread)}
        </span>
      ) : null}
    </Link>
  );
}

/**
 * The screens of the current section, as tabs (from the Wapsell panel mockups). Between screens of
 * products the filters they share go along (SSD-SRC-001 BR-SRC-008).
 */
export function PanelTabs({ tabs, current, label }: Readonly<{ tabs: NavItem[]; current: NavItem; label: string }>) {
  const here = useLocation();
  const row = useRef<HTMLElement>(null);
  // On a phone the row scrolls sideways: the tab in use is never left out of sight.
  useEffect(() => {
    const nav = row.current;
    const tab = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && tab) nav.scrollLeft += tab.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - tab.offsetWidth) / 2;
  }, [current.to]);
  return (
    <nav ref={row} className="ws-sectabs" aria-label={label}>
      {tabs.map((tab) => {
        const active = tab.to === current.to;
        return (
          <Link key={tab.to} to={tabHref(tab.to, here)} className={`ws-sectabs__tab${active ? ' is-active' : ''}`} aria-current={active ? 'page' : undefined}>
            <tab.icon size={18} aria-hidden="true" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** OR-B4-065 — the store is suspended: why, what still works and where to answer. */
function SuspensionNotice({ motivo }: Readonly<{ motivo: string }>) {
  return (
    <p className="ws-alert ws-dossier-notice" role="alert">
      <b>Wapsell suspendió tu tienda.</b> No se ve y no toma pedidos ni clientes nuevos. Motivo: {motivo}
      <br />
      Podés terminar los pedidos en curso y responderles a tus clientes. Si creés que es un error, escribinos a{' '}
      <a className="ws-link" href={`mailto:${MODERATION_CONTACT}`}>
        {MODERATION_CONTACT}
      </a>
      .
    </p>
  );
}

/**
 * OR-B4-074 — the Wapsell plan went unpaid. The Owner, who pays it, gets the way to fix it; the rest
 * of the team only learns the store is (or will be) paused. «Tu plan» says it itself.
 */
export type PlanNoticeData = {
  motivo?: 'SIN_TARJETA' | 'MORA' | 'BAJA';
  pausada: boolean;
  pausaEl: string | null;
  /** OR-B4-076: the panel only opens «Tu plan» until the card is in. */
  bloquea?: boolean;
};

/** What the notice says, by why the plan stops the store (OR-B4-074/075). */
export function unpaidPlanText(plan: PlanNoticeData): string {
  if (plan.motivo === 'SIN_TARJETA') {
    return 'Para empezar a usar Wapsell, el Owner tiene que cargar una tarjeta de crédito o débito. Los primeros 14 días son gratis.';
  }
  if (plan.motivo === 'BAJA') {
    return plan.pausada
      ? 'Tu tienda está en pausa porque se dio de baja el plan de Wapsell: no se ve y no toma pedidos ni clientes nuevos.'
      : `Se dio de baja el plan de Wapsell. La tienda sigue abierta hasta el ${plan.pausaEl ? formatDateTime(plan.pausaEl) : 'último día pagado'}; después se pausa.`;
  }
  return plan.pausada
    ? 'Tu tienda está en pausa porque el plan de Wapsell no se pagó: no se ve y no toma pedidos ni clientes nuevos.'
    : `No se pudo cobrar el plan de Wapsell. Si no se paga, la tienda se pausa el ${plan.pausaEl ? formatDateTime(plan.pausaEl) : 'en unos días'}.`;
}

export function UnpaidPlanNotice({
  plan,
  owner,
  onPlanPage,
}: Readonly<{ plan: PlanNoticeData; owner: boolean; onPlanPage: boolean }>) {
  const inApp = useInAndroidApp();
  if (onPlanPage) return null;
  // OR-B4-085: nothing is paid, nor asked to be paid, inside the Android app.
  const noCard = inApp && plan.motivo === 'SIN_TARJETA';
  const what = noCard ? 'Tu negocio todavía no está habilitado en Wapsell.' : unpaidPlanText(plan);
  return (
    <p className="ws-alert ws-dossier-notice" role="alert">
      <b>{what}</b>{' '}
      {owner ? (
        <Link className="ws-link" to="/panel/plan">
          {inApp ? 'Ver tu plan' : plan.motivo === 'SIN_TARJETA' ? 'Cargar la tarjeta' : 'Revisar el pago del plan'}
        </Link>
      ) : (
        'Avisale al Owner del negocio.'
      )}
    </p>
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
