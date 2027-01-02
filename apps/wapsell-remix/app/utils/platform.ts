/** Shapes and helpers of Wapsell platform administration (OR-B4-038). */
import type { BusinessPlan, PlanId, PlanInfo } from './planes';

export type PlatformOverview = {
  generatedAt: string;
  metrics: {
    businesses: number;
    newBusinesses: number;
    users: number;
    customers: number;
    orders: number;
  };
  recentBusinesses: Array<{ id: string; nombre: string; slug: string; createdAt: string }>;
};

export type BusinessRow = {
  id: string;
  nombre: string;
  slug: string;
  createdAt: string;
  cobraOnline: boolean;
  /** D-PLT-03. */
  plan: PlanId;
  owner: { nombre: string; email: string } | null;
  equipo: number;
  productos: number;
  clientes: number;
  pedidos: number;
  vendido30: number;
  ultimaActividad: string | null;
};

export type BusinessList = { total: number; page: number; pageSize: number; items: BusinessRow[] };

export type BusinessDetail = Omit<BusinessRow, 'plan'> & {
  /** D-PLT-03: the Business's plan, and every plan to change it to. */
  plan: BusinessPlan;
  planes: PlanInfo[];
  /** OR-B4-076: Wapsell's share of the plan, in force (an ended one still counts until renewed). */
  gratificacion?: Gratificacion | null;
  /** What the Business is debited a month with that share; null for a plan «a consultar». */
  montoAPagar?: number | null;
  /** PLAN-PLT-USO-002: what the Business uses of Wapsell in the last 30 days. */
  uso?: UsageProfile;
  /** OR-B4-086: the invoices Wapsell made to it, newest first. */
  facturas?: import('./facturas-wapsell').WapsellInvoice[];
  telefono: string;
  direccion: string;
  equipoPorRol: Record<string, number>;
  devoluciones: number;
  conversaciones: number;
  ultimos30: {
    mostrador: { operaciones: number; total: number };
    tienda: { operaciones: number; total: number };
  };
};

/** «hace 3 días», «hoy», «sin actividad». */
export function activityLabel(value: string | null, now = new Date()) {
  if (!value) return 'Sin actividad';
  const days = Math.floor((now.getTime() - new Date(value).getTime()) / 86_400_000);
  if (days <= 0) return 'Hoy';
  if (days === 1) return 'Ayer';
  if (days < 30) return `Hace ${days} días`;
  const months = Math.floor(days / 30);
  return months === 1 ? 'Hace 1 mes' : `Hace ${months} meses`;
}

export const ROLE_NAMES: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor',
  GESTOR_DE_STOCK: 'Gestor de stock',
  REPARTIDOR: 'Repartidor',
};

export const numberText = (n: number) => new Intl.NumberFormat('es-AR').format(n);

/** A store address from a name: «Otra Ronda Más» → «otra-ronda-mas». */
export function slugFrom(name: string) {
  return (
    name
      .normalize('NFD')
      // Accents (combining marks U+0300–U+036F) go: «Más» → «Mas».
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
      // Runs of other characters were already collapsed to one dash, so at most one per end.
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-/, '')
      .replace(/-$/, '')
      .slice(0, 40)
      .replace(/-$/, '')
  );
}

/** OR-B4-039 — the new Business form, checked like the API does. */
/** OR-B4-075: what the new Business pays — nothing, or one of the plans with a price. */
export const COBROS = ['GRATIS', 'NEGOCIO', 'CADENA', 'FRANQUICIA'] as const;
export type Cobro = (typeof COBROS)[number];

export function newBusinessFrom(
  form: FormData,
):
  | {
      ok: true;
      data: { nombre: string; slug: string; ownerNombre: string; ownerEmail: string; cobro: Cobro };
    }
  | { ok: false; message: string } {
  const nombre = String(form.get('nombre') ?? '').trim();
  const slug = String(form.get('slug') ?? '')
    .trim()
    .toLowerCase();
  const ownerNombre = String(form.get('ownerNombre') ?? '').trim();
  const ownerEmail = String(form.get('ownerEmail') ?? '')
    .trim()
    .toLowerCase();
  if (nombre.length < 2) return { ok: false, message: 'Escribí el nombre del negocio.' };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3 || slug.length > 40) {
    return {
      ok: false,
      message: 'La dirección de la tienda va en minúsculas, números y guiones (3 a 40).',
    };
  }
  if (ownerNombre.length < 2) return { ok: false, message: 'Escribí el nombre del Owner.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail))
    return { ok: false, message: 'Revisá el email del Owner.' };
  const cobro = String(form.get('cobro') ?? 'GRATIS') as Cobro;
  if (!COBROS.includes(cobro)) return { ok: false, message: 'Elegí si el negocio es gratis o qué plan paga.' };
  return { ok: true, data: { nombre, slug, ownerNombre, ownerEmail, cobro } };
}

/* ---- OR-B4-040: platform insights ---- */

export type Severity = 'alta' | 'media' | 'baja';

export type HealthReport = {
  negocios: number;
  conAlertas: number;
  resumen: Record<Severity, number>;
  items: Array<{
    id: string;
    nombre: string;
    slug: string;
    alertas: Array<{ tipo: string; severidad: Severity; detalle: string; accion: string }>;
  }>;
};

export type ActivityMonth = {
  mes: string;
  negociosNuevos: number;
  negociosActivos: number;
  vendido: number;
  ventas: number;
  pedidos: number;
  mensajes: number;
};

/** SSD-RNT-001 — /platform-admin/revenue: what Wapsell charges for its plans. */
export type PlatformRevenue = {
  mrr: number;
  arr: number;
  negocios: number;
  pagan: number;
  arpa: number | null;
  enPrueba: { negocios: number; mrr: number };
  enRiesgo: { negocios: number; mrr: number };
  bonificado: { negocios: number; monto: number };
  meses: Array<{
    mes: string;
    mrr: number;
    pagan: number;
    cobrado: number;
    nuevo: number;
    expansion: number;
    contraccion: number;
    perdido: number;
    bajas: number;
    churn: number | null;
    nrr: number | null;
  }>;
};

export type AdoptionReport = {
  negocios: number;
  funciones: Array<{
    clave: string;
    nombre: string;
    periodo: string;
    negocios: number;
    porcentaje: number;
  }>;
};

export type PlatformAudit = {
  total: number;
  page: number;
  pageSize: number;
  items: Array<{
    id: string;
    fecha: string;
    accion: string;
    negocio: { id: string; nombre: string };
    quien: { nombre: string; email: string } | null;
  }>;
};

export const SEVERITY_NAMES: Record<Severity, string> = {
  alta: 'Urgente',
  media: 'Atender',
  baja: 'Sugerencia',
};

/** Which alerts to show: all, or only one severity. */
export function filterHealth(items: HealthReport['items'], severity: Severity | null) {
  if (!severity) return items;
  return items
    .map((b) => ({ ...b, alertas: b.alertas.filter((a) => a.severidad === severity) }))
    .filter((b) => b.alertas.length > 0);
}

export const parseSeverity = (value: string | null): Severity | null =>
  value === 'alta' || value === 'media' || value === 'baja' ? value : null;

/** «2026-11» → «nov 2026». */
export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15))
    .toLocaleDateString('es-AR', { month: 'short', year: 'numeric', timeZone: 'UTC' })
    .replace('.', '');
}

/** Where a bar's tooltip sits so it never leaves the chart: edges align, the rest centre. */
export function tooltipSide(index: number, count: number) {
  if (index >= count - 2) return 'right-0';
  if (index <= 1) return 'left-0';
  return 'left-1/2 -translate-x-1/2';
}

/** Bar heights in % of the highest value; a non-zero value never disappears. */
export function monthBarHeights(values: number[]) {
  const max = Math.max(0, ...values);
  return values.map((v) => (max <= 0 || v <= 0 ? 0 : Math.max(3, Math.round((v / max) * 100))));
}

/** «+25 % vs. el mes anterior», or null when there is nothing to compare with. */
export function monthChange(current: number, previous: number) {
  if (previous <= 0) return null;
  const pct = Math.round(((current - previous) / previous) * 100);
  return `${pct > 0 ? '+' : ''}${pct} % vs. el mes anterior`;
}

export const AUDIT_ACTIONS: Record<string, string> = {
  PLATFORM_VIEW: 'Abrió el negocio',
  PLATFORM_CREATE: 'Creó el negocio',
  PLATFORM_SUSPENDIO_TIENDA: 'Suspendió la tienda',
  PLATFORM_LEVANTO_SUSPENSION_TIENDA: 'Levantó la suspensión de la tienda',
  PLATFORM_SUSPENDIO_PRODUCTO: 'Suspendió un producto',
  PLATFORM_LEVANTO_SUSPENSION_PRODUCTO: 'Levantó la suspensión de un producto',
  PLATFORM_SUSPENDIO_OPINION: 'Suspendió la opinión de un cliente',
  PLATFORM_LEVANTO_SUSPENSION_OPINION: 'Levantó la suspensión de una opinión',
};

/** Why the platform stays closed: not a platform administrator, or (D-PLT-01 A) no MFA. */
export const PLATFORM_RESERVED_TEXT = 'Esta sección es solo para el equipo administrador de Wapsell.';
export const PLATFORM_MFA_TEXT =
  'Para entrar a la plataforma tenés que pasar la verificación en dos pasos. Cerrá sesión y volvé a entrar con tu código.';

// ── PLAN-PLT-USO-002: the usage map (módulo → función → subfunción) ──────────────────────

export type UsageMetrics = {
  negocios: number;
  disponibles: number;
  porcentaje: number;
  eventos: number;
  diasPromedio: number;
  personas: number;
  ultima: string | null;
};

export type UsageSource = 'auditoria' | 'tabla' | 'configuracion' | 'pantalla';
export type UsagePlan = 'NEGOCIO' | 'CADENA' | 'FRANQUICIA' | 'HOLDING';
export type UsageLevel = 'modulo' | 'funcion' | 'subfuncion';

export type UsageTree = {
  dias: number;
  plan: UsagePlan | null;
  negocios: number;
  resumen: {
    funciones: number;
    funcionesMedibles: number;
    subfunciones: number;
    sinUso: Array<{ clave: string; nombre: string }>;
  };
  modulos: Array<{
    clave: string;
    nombre: string;
    uso: UsageMetrics;
    funciones: Array<{
      clave: string;
      nombre: string;
      ruta: string;
      uso: UsageMetrics;
      subfunciones: Array<{
        clave: string;
        nombre: string;
        medible: boolean;
        fuentes: UsageSource[];
        desdePlan: UsagePlan | null;
        uso: UsageMetrics;
      }>;
    }>;
  }>;
};

export type UsageDetail = {
  nivel: UsageLevel;
  clave: string;
  nombre: string;
  dias: number;
  uso: UsageMetrics;
  hijos: Array<{ nivel: UsageLevel; clave: string; nombre: string; uso: UsageMetrics }>;
  negocios: Array<{
    id: string;
    nombre: string;
    slug: string;
    plan: UsagePlan;
    disponible: boolean;
    usa: boolean;
    eventos: number;
    dias: number;
    personas: number;
    ultima: string | null;
  }>;
  tendencia: Array<{ mes: string; negocios: number; eventos: number }>;
  tendenciaParcial: boolean;
};

export type UsageModuleCell = {
  funcionesUsadas: number;
  funcionesDisponibles: number;
  eventos: number;
};

export type UsageBusinessProfile = {
  id: string;
  nombre: string;
  slug: string;
  plan: UsagePlan;
  amplitud: number;
  funcionesUsadas: number;
  funcionesDisponibles: number;
  modulos: Record<string, UsageModuleCell>;
};

export type UsageMatrix = {
  dias: number;
  modulos: Array<{ clave: string; nombre: string }>;
  negocios: UsageBusinessProfile[];
};

export type UsageProfile = UsageBusinessProfile & {
  dias: number;
  /** guia: Plataforma can prepare its guide for the Owner (PLAN-PLT-USO-002 fase 5). */
  sinUsar: Array<{ modulo: string; clave: string; nombre: string; guia?: boolean }>;
};

export const USAGE_WINDOWS = [7, 30, 90] as const;
export const USAGE_PLANS: readonly UsagePlan[] = ['NEGOCIO', 'CADENA', 'FRANQUICIA', 'HOLDING'];
export const PLAN_LABELS: Record<UsagePlan, string> = {
  NEGOCIO: 'Negocio',
  CADENA: 'Cadena',
  FRANQUICIA: 'Franquicia',
  HOLDING: 'Holding',
};
export const SOURCE_LABELS: Record<UsageSource, string> = {
  auditoria: 'auditoría',
  tabla: 'datos',
  configuracion: 'configuración',
  pantalla: 'visitas',
};

/** The window in days from `?dias=`: 7, 30 or 90 (30 otherwise). */
export function parseUsageWindow(value: string | null): number {
  const n = Number(value);
  return (USAGE_WINDOWS as readonly number[]).includes(n) ? n : 30;
}

/** The plan from `?plan=`, or null for every plan. */
export function parseUsagePlan(value: string | null): UsagePlan | null {
  return USAGE_PLANS.includes(value as UsagePlan) ? (value as UsagePlan) : null;
}

/** The level and key of a node from `?nivel=&clave=`, or null if they make no node. */
export function parseUsageNode(search: URLSearchParams): { nivel: UsageLevel; clave: string } | null {
  const nivel = search.get('nivel');
  const clave = (search.get('clave') ?? '').trim();
  if (!clave || (nivel !== 'modulo' && nivel !== 'funcion' && nivel !== 'subfuncion')) return null;
  return { nivel, clave };
}

/** The query of a usage page, keeping only what it understands. */
export function usageQuery(params: Record<string, string | number | null | undefined>) {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '') query.set(k, String(v));
  return query.toString();
}

/** «12 de 17 negocios», for a metric. */
export function reachText(m: UsageMetrics) {
  return `${numberText(m.negocios)} de ${numberText(m.disponibles)} ${m.disponibles === 1 ? 'negocio' : 'negocios'}`;
}

/** A day YYYY-MM-DD the way people read it («20 dic»), or «—». */
export function dayText(day: string | null) {
  if (!day) return '—';
  const [y, m, d] = day.split('-').map(Number);
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** How strong a share is, for the heat of a cell: 0 (none) to 4 (all). */
export function shareLevel(used: number, available: number) {
  if (!available || !used) return 0;
  const share = used / available;
  if (share >= 0.75) return 4;
  if (share >= 0.5) return 3;
  if (share >= 0.25) return 2;
  return 1;
}

export type UsageFlows = {
  dias: number;
  flujos: Array<{
    clave: string;
    nombre: string;
    casos: number;
    negocios: number;
    pasos: Array<{ nombre: string; casos: number; porcentaje: number }>;
  }>;
};

/** OR-B4-076 — Wapsell's gratificación of a Business's plan. */
export type Gratificacion = {
  porcentaje: number;
  desde: string;
  hasta: string;
  motivo: string | null;
  estado: 'VIGENTE' | 'POR_VENCER' | 'VENCIDA';
};

export const GRATIFICACION_ESTADOS: Record<Gratificacion['estado'], string> = {
  VIGENTE: 'Vigente',
  POR_VENCER: 'Por vencer',
  VENCIDA: 'Vencida: el negocio sigue igual hasta que decidas',
};
