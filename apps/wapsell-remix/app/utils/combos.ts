/**
 * SSD-CAT-COMBO-001 — pure helpers of the Combos tab (COMBO-V01/V02) and the store's combos
 * (COMBO-V03), wired to /combos and /tienda/:slug/combos. The calculator mirrors the API's
 * combo-price.ts so the panel shows the same numbers before saving; the API decides.
 */
import { allows, type ViewerLike } from './viewer';
import { formatMoney, parseArsNumber } from './format';

export type ComboVigencia = 'rige' | 'programado' | 'vencido' | 'pausado' | 'terminado';

export type ComboPart = {
  productoId: string;
  nombre: string;
  codigo: string;
  cantidad: number;
  unidadBase: string;
  precio: string;
  /** Only for who may see costs (BR-COMBO-016). */
  costo?: string;
  disponible: number;
  activo: boolean;
  fotoId: string | null;
};

/** GET /combos (SSD §24 ComboRow). */
export type Combo = {
  id: string;
  nombre: string;
  descripcion: string | null;
  tipo: 'PRECIO' | 'PORCENTAJE';
  precio: string;
  descuentoPorcentaje: number;
  porcentajeGuardado: number | null;
  estado: 'ACTIVO' | 'PAUSADO' | 'TERMINADO';
  /** BR-COMBO-018: in the store (Owner 2027-01-01). */
  publicado: boolean;
  vigencia: ComboVigencia;
  desde: string | null;
  hasta: string | null;
  updatedAt: string;
  precioPorSeparado: string;
  ahorro: string;
  costo?: string;
  ganancia?: string;
  gananciaPorcentaje?: number | null;
  alcanzan: number;
  aRevisar: string[];
  componentes: ComboPart[];
};

/** GET /tienda/:slug/combos. */
export type StoreCombo = {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio: string;
  precioPorSeparado: string;
  ahorro: string;
  descuentoPorcentaje: number;
  alcanzan: number;
  componentes: Array<{ productoId: string; nombre: string; cantidad: number; precio: string; foto: string | null }>;
};

/** §27 COMBO-V01: the state as a pill (panel-layout §3.4). */
export const VIGENCIA: Record<ComboVigencia, { label: string; tone: string }> = {
  rige: { label: 'Rige', tone: 'success' },
  programado: { label: 'Programado', tone: 'secondary' },
  pausado: { label: 'Pausado', tone: 'muted' },
  vencido: { label: 'Vencido', tone: 'muted' },
  terminado: { label: 'Terminado', tone: 'muted' },
};

export const REVIEW: Record<string, string> = {
  'mas-caro': 'Hoy sale igual o más caro que comprar los productos por separado: la tienda no lo aplica.',
  'bajo-costo': 'Se vende por debajo del costo.',
  'producto-inactivo': 'Tiene un producto inactivo o suspendido.',
};

/** Who arms and changes combos (PROMOTIONS_MANAGE, D-COMBO-14): the Owner and the Admin. */
export const canManageCombos = (viewer: ViewerLike) => allows(viewer, 'PROMOTIONS_MANAGE', ['OWNER', 'ADMIN']);

/** «3 × Speed · 1 × Vodka». */
export const comboWhat = (parts: ReadonlyArray<{ cantidad: number; nombre: string }>) =>
  parts.map((p) => `${quantity(p.cantidad)} × ${p.nombre}`).join(' · ');

const QUANTITY = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
export const quantity = (value: number) => QUANTITY.format(value);

const cents = (value: string | number) => Math.round(Number(value) * 100);

/** One product of the combo being armed. */
export type DraftPart = {
  productoId: string;
  nombre: string;
  codigo: string;
  unidadBase: string;
  precio: string;
  costo?: string;
  disponible: number;
  cantidad: number;
};

export type Calculation = {
  /** BR-COMBO-003, in cents. */
  separado: number;
  costo: number | null;
  /** The combo's price, in cents; null while the value is missing or wrong. */
  precio: number | null;
  /** Percent off against buying them separately, one decimal. */
  descuento: number | null;
  ahorro: number | null;
  ganancia: number | null;
  /** Over the cost, like the Precios tab. */
  gananciaPorcentaje: number | null;
  alcanzan: number;
  unidades: number;
};

/**
 * COMBO-V02 — the calculator: by total price (the percent is worked out) or by percent (the price
 * is worked out), with the same rounding as the API (BR-COMBO-004).
 */
export function calculate(parts: readonly DraftPart[], tipo: 'PRECIO' | 'PORCENTAJE', valor: string): Calculation {
  const separado = parts.reduce((sum, p) => sum + Math.round(cents(p.precio) * p.cantidad), 0);
  const seesCost = parts.length > 0 && parts.every((p) => p.costo !== undefined);
  const costo = seesCost ? parts.reduce((sum, p) => sum + Math.round(cents(p.costo as string) * p.cantidad), 0) : null;
  const typed = parseArsNumber(valor);
  let precio: number | null = null;
  if (typed !== null && Number.isFinite(typed)) {
    if (tipo === 'PRECIO' && typed > 0) precio = Math.round(typed * 100);
    if (tipo === 'PORCENTAJE' && typed >= 1 && typed <= 90) precio = Math.round((separado * (100 - typed)) / 100);
  }
  let descuento: number | null = null;
  if (precio !== null) descuento = separado > 0 && precio < separado ? Math.round((100 - (precio * 100) / separado) * 10) / 10 : 0;
  const ganancia = precio !== null && costo !== null ? precio - costo : null;
  const alcanzan = parts.length === 0 ? 0 : Math.min(...parts.map((p) => Math.floor(Math.max(p.disponible, 0) / p.cantidad)));
  return {
    separado,
    costo,
    precio,
    descuento,
    ahorro: precio === null ? null : Math.max(separado - precio, 0),
    ganancia,
    gananciaPorcentaje: ganancia !== null && costo ? Math.round((ganancia * 1000) / costo) / 10 : null,
    alcanzan: Number.isFinite(alcanzan) ? alcanzan : 0,
    unidades: parts.reduce((sum, p) => sum + p.cantidad, 0),
  };
}

/** Money from cents, with the Argentine separators. */
export const moneyOf = (value: number) => formatMoney(value / 100);

/** Adds one of a product, or one more if it is there already. */
export function withProduct(parts: readonly DraftPart[], product: Omit<DraftPart, 'cantidad'>): DraftPart[] {
  const found = parts.find((p) => p.productoId === product.productoId);
  if (found) return parts.map((p) => (p === found ? { ...p, cantidad: p.cantidad + 1 } : p));
  return [...parts, { ...product, cantidad: 1 }];
}

/** A quantity typed or stepped; a product sold by the unit keeps whole numbers. */
export function withQuantity(parts: readonly DraftPart[], productoId: string, cantidad: number): DraftPart[] {
  return parts.map((p) => {
    if (p.productoId !== productoId) return p;
    const weighed = ['KILOGRAMO', 'LITRO', 'METRO'].includes(p.unidadBase);
    const clean = weighed ? Math.round(cantidad * 1000) / 1000 : Math.round(cantidad);
    return { ...p, cantidad: Math.max(weighed ? 0.001 : 1, clean) };
  });
}

/** What the form needs to save (BR-COMBO-001, -005); null when it can. */
export function cannotSave(nombre: string, calc: Calculation): string | null {
  if (!nombre.trim()) return 'Poné un nombre.';
  if (calc.unidades < 2) return 'Un combo lleva al menos 2 unidades.';
  if (calc.precio === null) return 'Poné el precio total o el descuento.';
  return null;
}

/** The parts as the API takes them. */
export const partsPayload = (parts: readonly DraftPart[]) =>
  parts.map(({ productoId, cantidad }) => ({ productoId, cantidad }));

/** The day of a stored instant, in Argentina, as AAAA-MM-DD (for the date inputs). */
export function dayOf(iso: string | null, exclusiveEnd = false): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (exclusiveEnd) date.setUTCDate(date.getUTCDate() - 1);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(date);
}

/**
 * COMBO-V03 — an estimate for the store's cart of what its combos save, the same way the checkout
 * does it (BR-COMBO-010/011): whole combos only, the one that saves the most first, and only when
 * cheaper than the products at the cart's prices. The checkout is what charges.
 */
export function cartCombos(
  lines: ReadonlyArray<{ productoId: string; presentacionId?: string | null; cantidad: number; precio: string }>,
  combos: readonly StoreCombo[],
): Array<{ id: string; nombre: string; veces: number; ahorro: number }> {
  const units = new Map<string, number>();
  const loose = new Map<string, number>();
  for (const line of lines) {
    if (line.presentacionId) continue;
    units.set(line.productoId, (units.get(line.productoId) ?? 0) + line.cantidad);
    loose.set(line.productoId, cents(line.precio));
  }
  const ranked = combos
    .filter((c) => c.componentes.every((p) => loose.has(p.productoId)))
    .map((c) => ({
      combo: c,
      saving: c.componentes.reduce((sum, p) => sum + (loose.get(p.productoId) as number) * p.cantidad, 0) - cents(c.precio),
    }))
    .filter((c) => c.saving > 0)
    .sort((a, b) => b.saving - a.saving || a.combo.id.localeCompare(b.combo.id));
  const applied: Array<{ id: string; nombre: string; veces: number; ahorro: number }> = [];
  for (const { combo, saving } of ranked) {
    const veces = Math.min(...combo.componentes.map((p) => Math.floor((units.get(p.productoId) ?? 0) / p.cantidad)));
    if (!(veces > 0)) continue;
    for (const p of combo.componentes) units.set(p.productoId, (units.get(p.productoId) ?? 0) - p.cantidad * veces);
    applied.push({ id: combo.id, nombre: combo.nombre, veces, ahorro: saving * veces });
  }
  return applied;
}

/**
 * COMBO-V03 «Agregar combo» (BR-COMBO-009): puts each product of the combo in the cart, by the
 * unit, with the price the store shows for it today (the combo's price is taken at checkout).
 */
export function addCombo<L extends { productoId: string; presentacionId?: string | null; cantidad: number; precio: string; nombre: string; foto?: string | null }>(
  lines: readonly L[],
  combo: StoreCombo,
  priceOf: (productoId: string) => string | null,
  make: (part: StoreCombo['componentes'][number], precio: string) => L,
): L[] {
  let next = [...lines];
  for (const part of combo.componentes) {
    const found = next.find((l) => l.productoId === part.productoId && !l.presentacionId);
    if (found) next = next.map((l) => (l === found ? { ...l, cantidad: l.cantidad + part.cantidad } : l));
    else next = [...next, make(part, priceOf(part.productoId) ?? part.precio)];
  }
  return next;
}
