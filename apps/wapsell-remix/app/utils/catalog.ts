/**
 * Shapes of /catalogo/productos and /catalogo/jerarquia, and the pure helpers the
 * Mercadería screen uses (OR-B4-028: the panel shows category + subcategory; the Tipo and
 * Subtipo the model requires are the "General" ones of each subcategory). OR-B4-046: the
 * Mercadería is every product; the Catálogo is what the Business publishes in its store.
 */
import { allows, type ViewerLike } from './viewer';
import { parseArsNumber } from './format';
import type { Ajuste } from '~/utils/photo-adjust';

export interface Product {
  id: string;
  nombre: string;
  codigoInterno: string;
  codigoBarras: string | null;
  marca: string | null;
  familiaId: string;
  subfamiliaId: string;
  tipoId: string;
  subtipoId: string;
  unidadBase: string;
  /** The last cost that entered, or the one typed in. The API leaves every cost out for the Vendedor (D-SRC-05). */
  costo?: string;
  /** ADR-DAT-009: moving weighted average; null until something enters with a cost. */
  costoPromedio?: string | null;
  precioMinorista: string;
  precioMayorista: string | null;
  descuentoPorcentaje: string | null;
  /** D10: the price that keeps the markup after a new cost, for a person to apply or dismiss. */
  precioSugerido?: string | null;
  activo: boolean;
  /** In the store (the Catálogo). Only an active product is published. */
  publicado: boolean;
  /** First in the store. Only a published product is featured. */
  destacado: boolean;
  /** OR-B4-065: Wapsell took it out of the store, and why; it cannot be published meanwhile. */
  suspendidoAt?: string | null;
  suspensionMotivo?: string | null;
  /** What the customer reads on the product page. */
  descripcion: string | null;
  /** OR-B4-046 rule 9: its lots carry an expiry date (FEFO); otherwise they leave in arrival order. */
  controlaVencimiento: boolean;
  /** D-CAT-01 A: the IVA rate it is invoiced with; 21 % until the business reviews it. */
  alicuotaIva?: AlicuotaIva;
  /** Whether a person chose or confirmed the rate. */
  alicuotaIvaRevisada?: boolean;
  /** Owner 2026-12-25: how many photos it has (the list says «Falta foto» when published without one). */
  _count?: { ProductoFoto: number };
}

/** D-CAT-01 A: the IVA rates of ARCA's invoices, plus the operations outside IVA. */
export const IVA_RATES = [
  { value: 'IVA_21', label: '21 %' },
  { value: 'IVA_10_5', label: '10,5 %' },
  { value: 'IVA_27', label: '27 %' },
  { value: 'IVA_5', label: '5 %' },
  { value: 'IVA_2_5', label: '2,5 %' },
  { value: 'IVA_0', label: '0 %' },
  { value: 'EXENTO', label: 'Exento' },
  { value: 'NO_GRAVADO', label: 'No gravado' },
] as const;
export type AlicuotaIva = (typeof IVA_RATES)[number]['value'];

/** Longest store description the API takes. */
export const DESCRIPTION_MAX = 2000;

/** OR-B4-046 rule 12: photos per product, and what one upload may weigh before the API's check. */
export const MAX_PHOTOS = 5;
export const PHOTO_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
/** The browser shrinks photos to this longest side before sending them. */
export const PHOTO_MAX_SIDE = 1600;

export type ProductPhoto = {
  id: string;
  orden: number;
  mimeType: string;
  sizeBytes: number;
  /** SSD-CAT-FOTO-001: the background editor sends it back to refuse a change over an older copy. */
  updatedAt?: string;
  sinFondoAt?: string | null;
  /** SSD-CAT-FOTO-001 §24.3: the saved adjustment and who chose it. */
  ajuste?: Ajuste | null;
  ajusteOrigen?: 'MANUAL' | 'IA' | null;
};

/** SSD-CAT-FOTO-001: which file of a photo; «tienda» is what the store shows. */
/** SSD-CAT-FOTO-001: «estilo» is the file with the brand's style, for outside the store (PR-FOTO-05). */
export type PhotoVersion = 'original' | 'sin-fondo' | 'tienda' | 'estilo';

/**
 * Address of a product photo in the panel. Another version adds `version`, and `cambio` (when
 * that version was made) so a new one is not taken from the browser's cache.
 */
export const panelPhotoSrc = (productId: string, photoId: string, version?: PhotoVersion, cambio?: string | null) => {
  const base = `/panel/mercaderia/foto/${encodeURIComponent(productId)}/${encodeURIComponent(photoId)}`;
  if (!version || version === 'original') return base;
  const query = new URLSearchParams({ version });
  if (cambio) query.set('cambio', cambio);
  return `${base}?${query.toString()}`;
};

/** What the photos form says after coming back without JavaScript (`?fotos=`). */
export const photosNotice = (value: string | null) =>
  value === null ? null : value === 'ok' ? { ok: true, message: 'Fotos actualizadas.' } : { ok: false, message: value };

interface Node {
  id: string;
  nombre: string;
  prefijo: string;
}
export interface Hierarchy {
  familias: Node[];
  subfamilias: Array<Node & { familiaId: string }>;
  tipos: Array<Node & { subfamiliaId: string }>;
  subtipos: Array<Node & { tipoId: string }>;
}

export const UNITS = [
  { value: 'UNIDAD', label: 'Unidad' },
  { value: 'KILOGRAMO', label: 'Kilogramo' },
  { value: 'LITRO', label: 'Litro' },
  { value: 'METRO', label: 'Metro' },
  { value: 'PACK', label: 'Pack' },
  { value: 'CAJA', label: 'Caja' },
];

/** Who can do what, mirroring the canonical matrix (the API still decides). */
export function catalogAbilities(viewer: ViewerLike) {
  const manage = allows(viewer, 'CATALOG_MANAGE', ['OWNER', 'ADMIN', 'GESTOR_DE_STOCK']);
  const pricing = allows(viewer, 'PRICING_CHANGE', ['OWNER', 'ADMIN']);
  return { manageCategories: manage, createProducts: manage && pricing, editProducts: manage, changePrices: pricing };
}

/** "1.234,50", "1234.5", "$ 900" → number; empty → null; garbage → NaN. */
export function parseAmount(value: FormDataEntryValue | null): number | null {
  return parseArsNumber(value);
}

/** Subcategory options grouped by category, "General" shown as the category itself. */
export function categoryOptions(hierarchy: Hierarchy) {
  return hierarchy.familias.map((familia) => ({
    familia,
    subcategories: hierarchy.subfamilias
      .filter((sub) => sub.familiaId === familia.id)
      .sort((a, b) => (a.prefijo === 'GEN' ? -1 : b.prefijo === 'GEN' ? 1 : a.nombre.localeCompare(b.nombre, 'es')))
      .map((sub) => ({ id: sub.id, label: sub.prefijo === 'GEN' ? `${familia.nombre} (general)` : `${familia.nombre} › ${sub.nombre}` })),
  }));
}

/**
 * Full 4-level chain for a subcategory: its "General" Tipo/Subtipo (prefix GEN) or, for
 * catalogs loaded before OR-B4-028, the first one available. Null when incomplete.
 */
export function chainFor(hierarchy: Hierarchy, subfamiliaId: string) {
  const subfamilia = hierarchy.subfamilias.find((s) => s.id === subfamiliaId);
  if (!subfamilia) return null;
  const tipos = hierarchy.tipos.filter((t) => t.subfamiliaId === subfamilia.id);
  const tipo = tipos.find((t) => t.prefijo === 'GEN') ?? tipos[0];
  if (!tipo) return null;
  const subtipos = hierarchy.subtipos.filter((s) => s.tipoId === tipo.id);
  const subtipo = subtipos.find((s) => s.prefijo === 'GEN') ?? subtipos[0];
  if (!subtipo) return null;
  return { familiaId: subfamilia.familiaId, subfamiliaId: subfamilia.id, tipoId: tipo.id, subtipoId: subtipo.id };
}

export function categoryLabel(hierarchy: Hierarchy, product: Pick<Product, 'familiaId' | 'subfamiliaId'>) {
  const familia = hierarchy.familias.find((f) => f.id === product.familiaId);
  const sub = hierarchy.subfamilias.find((s) => s.id === product.subfamiliaId);
  if (!familia) return '—';
  return sub && sub.prefijo !== 'GEN' ? `${familia.nombre} › ${sub.nombre}` : familia.nombre;
}

type Fields = Record<string, FormDataEntryValue | null>;
type Payload = Record<string, string | number | boolean>;

/**
 * Validates the product form and builds the API body. Price fields are only included
 * when the caller may change prices; on edit, a price left as it was is not resent (the
 * API asks PRICING_CHANGE for any body carrying a price).
 */
export function productPayload(
  fields: Fields,
  hierarchy: Hierarchy,
  options: { mode: 'create' | 'update'; changePrices: boolean; current?: Product },
): { ok: true; body: Payload } | { ok: false; message: string } {
  const text = (key: string) => String(fields[key] ?? '').trim();
  const nombre = text('nombre');
  if (!nombre) return { ok: false, message: 'El nombre es obligatorio.' };
  const body: Payload = { nombre, unidadBase: text('unidadBase') || 'UNIDAD' };
  for (const key of ['marca', 'codigoBarras'] as const) {
    const value = text(key);
    if (value || options.current?.[key]) body[key] = value;
  }
  if (options.mode === 'create' && text('codigoInterno')) body.codigoInterno = text('codigoInterno').toUpperCase();

  const subfamiliaId = text('subfamiliaId');
  if (options.mode === 'create' || subfamiliaId !== options.current?.subfamiliaId) {
    const chain = chainFor(hierarchy, subfamiliaId);
    if (!chain) return { ok: false, message: 'Elige una categoría.' };
    Object.assign(body, chain);
  }

  if (options.changePrices) {
    const prices: Array<[string, keyof Product, boolean]> = [
      ['costo', 'costo', true],
      ['precioMinorista', 'precioMinorista', true],
      ['precioMayorista', 'precioMayorista', false],
    ];
    for (const [field, column, required] of prices) {
      const amount = parseAmount(fields[field]);
      if (amount === null) {
        if (required) return { ok: false, message: 'El costo y el precio de venta son obligatorios.' };
        continue;
      }
      if (!(amount > 0)) return { ok: false, message: 'Los precios tienen que ser números mayores a cero.' };
      if (options.current && Number(options.current[column]) === amount) continue;
      body[field] = amount;
    }
    const discount = parseAmount(fields.descuentoPorcentaje);
    if (discount !== null) {
      if (!(discount >= 0 && discount <= 100)) return { ok: false, message: 'El descuento va de 0 a 100.' };
      if (!options.current || Number(options.current.descuentoPorcentaje ?? 0) !== discount) body.descuentoPorcentaje = discount;
    }
  }

  // OR-B4-046: the store fields. Each checkbox travels after a hidden "false", so a field the
  // form did not send at all leaves things as they are.
  const flag = (key: string) => (fields[key] === undefined || fields[key] === null ? undefined : String(fields[key]) === 'true');
  const publicado = flag('publicado');
  const destacado = flag('destacado');
  if (destacado && !(publicado ?? options.current?.publicado)) {
    return { ok: false, message: 'Solo un producto publicado en la tienda puede ser destacado.' };
  }
  if (publicado !== undefined && publicado !== Boolean(options.current?.publicado)) body.publicado = publicado;
  const controlaVencimiento = flag('controlaVencimiento');
  if (controlaVencimiento !== undefined && controlaVencimiento !== Boolean(options.current?.controlaVencimiento)) {
    body.controlaVencimiento = controlaVencimiento;
  }
  if (destacado !== undefined && destacado !== Boolean(options.current?.destacado)) body.destacado = destacado;
  // D-CAT-01 A: the rate travels when it changes, or to confirm one nobody reviewed yet.
  const alicuotaIva = text('alicuotaIva');
  if (alicuotaIva) {
    if (!IVA_RATES.some((rate) => rate.value === alicuotaIva)) return { ok: false, message: 'Elige la alícuota de IVA.' };
    const current = options.current;
    if (!current || alicuotaIva !== current.alicuotaIva || !current.alicuotaIvaRevisada) body.alicuotaIva = alicuotaIva;
  }
  if (fields.descripcion !== undefined && fields.descripcion !== null) {
    const descripcion = text('descripcion');
    if (descripcion.length > DESCRIPTION_MAX) return { ok: false, message: `La descripción puede tener hasta ${DESCRIPTION_MAX} caracteres.` };
    if (descripcion !== (options.current?.descripcion ?? '')) body.descripcion = descripcion;
  }
  return { ok: true, body };
}

/**
 * Owner 2026-12-25: a published product without a photo is not seen in the store. The panel warns
 * about these (Owner 2026-12-28: "solo que le avise") and nothing changes by itself.
 */
export const missingPhoto = (product: Product) =>
  product.activo && product.publicado && !product.suspendidoAt && product._count?.ProductoFoto === 0;

/** OR-B4-065: the ones Wapsell suspended stay out of the store. */
const heldBack = (count: number) =>
  count === 1 ? '1 producto no se publicó porque Wapsell lo suspendió.' : `${count} productos no se publicaron porque Wapsell los suspendió.`;

function published(updated: number, publicado: boolean) {
  if (updated === 0) {
    return publicado
      ? 'No había productos para publicar: ya estaban en la tienda o están inactivos.'
      : 'Esos productos ya estaban fuera de la tienda.';
  }
  const products = updated === 1 ? '1 producto' : `${updated} productos`;
  return publicado ? `Listo: ${products} en la tienda.` : `Listo: ${products} fuera de la tienda.`;
}

/** Owner 2026-12-25: the ones without a photo are not published. */
const withoutPhoto = (count: number) =>
  count === 1 ? '1 producto no se publicó porque no tiene foto.' : `${count} productos no se publicaron porque no tienen foto.`;

/** What the Business reads after publishing or unpublishing many products at once. */
export function publishMessage(updated: number, publicado: boolean, suspended = 0, noPhoto = 0) {
  const left = [suspended ? heldBack(suspended) : '', noPhoto ? withoutPhoto(noPhoto) : ''].filter(Boolean);
  if (left.length === 0) return published(updated, publicado);
  return updated === 0 ? left.join(' ') : `${published(updated, publicado)} ${left.join(' ')}`;
}

/** D10 (stage C1): an active product whose cost changed and whose price nobody reviewed yet. */
export const hasPriceToReview = (product: Product) => product.activo && Boolean(product.precioSugerido);

/** Markup over cost, in whole percent; null when there is no cost or the numbers are not valid. */
export function markupOf(price: number | string | null | undefined, cost: number | string | null | undefined): number | null {
  const p = Number(price);
  const c = Number(cost);
  if (!Number.isFinite(p) || !Number.isFinite(c) || c <= 0 || price === null || price === '' || price === undefined) return null;
  return Math.round(((p - c) / c) * 100);
}

/** «Ganancia: 50 % sobre el costo» and friends, for the editor. */
export function markupLabel(markup: number | null): string {
  if (markup === null) return 'Cargá el costo para ver la ganancia.';
  if (markup < 0) return `Pérdida: ${Math.abs(markup)} % por debajo del costo.`;
  return `Ganancia: ${markup} % sobre el costo.`;
}

/** What the person reads after applying or dismissing a suggested price. */
export function reviewMessage(applied: boolean, price: string | null | undefined, format: (v: string) => string) {
  return applied && price ? `Listo: el precio ahora es ${format(price)}.` : 'Listo: el precio quedó como estaba.';
}

/** OR-B4-046 §4.3, stage C2: the rule of a bulk price update, as the API takes it. */
export type BulkRule = {
  familiaId?: string;
  marca?: string;
  proveedorId?: string;
  modo: 'porcentaje' | 'margen';
  valor: number;
  redondeo: 1 | 10 | 100;
};

export type BulkPreview = {
  regla: string;
  cambian: number;
  productos: Array<{
    productoId: string;
    nombre: string;
    codigoInterno: string;
    marca: string | null;
    costo: number;
    precioActual: number;
    precioNuevo: number | null;
    cambia: boolean;
  }>;
};

/** Reads the rule from the page's address or form; null while there is no value to apply yet. */
export function bulkRuleFrom(params: URLSearchParams): { ok: true; rule: BulkRule } | { ok: false; message: string } | null {
  const raw = params.get('valor')?.trim() ?? '';
  if (!raw) return null;
  const valor = parseArsNumber(raw.replace(/%/g, ''));
  const modo = params.get('modo') === 'margen' ? 'margen' : 'porcentaje';
  if (valor === null || Number.isNaN(valor)) return { ok: false, message: 'Escribí un número para el porcentaje.' };
  if (modo === 'porcentaje' && (valor < -90 || valor > 1000)) {
    return { ok: false, message: 'El porcentaje va de −90 a 1000.' };
  }
  if (modo === 'margen' && (valor < 0 || valor > 1000)) return { ok: false, message: 'La ganancia va de 0 a 1000 %.' };
  if (modo === 'porcentaje' && valor === 0) return { ok: false, message: 'Un 0 % no cambia ningún precio.' };
  const step = Number(params.get('redondeo'));
  const rule: BulkRule = {
    modo,
    valor: Math.round(valor * 100) / 100,
    redondeo: step === 10 || step === 100 ? step : 1,
  };
  const familiaId = params.get('cat')?.trim();
  const marca = params.get('marca')?.trim();
  const proveedorId = params.get('proveedor')?.trim();
  if (familiaId) rule.familiaId = familiaId;
  if (marca) rule.marca = marca;
  if (proveedorId) rule.proveedorId = proveedorId;
  return { ok: true, rule };
}

/** The products the person confirms, with the price they saw. */
export function bulkItemsFrom(form: FormData): Array<{ productoId: string; precioActual: number }> {
  const ids = form.getAll('productoId').map(String);
  const prices = form.getAll('precioActual').map((v) => Number(v));
  return ids.map((productoId, i) => ({ productoId, precioActual: prices[i] })).filter((i) => i.productoId && Number.isFinite(i.precioActual));
}

/** What the person reads after applying. */
export function bulkMessage(updated: number, rule: string): string {
  if (updated === 0) return 'No cambió ningún precio.';
  return `Listo: ${updated === 1 ? '1 precio actualizado' : `${updated} precios actualizados`} (${rule}).`;
}

/** The brands of the products, without repeats, in order. */
export function brandsOf(products: Array<{ marca: string | null }>): string[] {
  const seen = new Map<string, string>();
  for (const p of products) {
    const brand = p.marca?.trim();
    if (brand && !seen.has(brand.toLowerCase())) seen.set(brand.toLowerCase(), brand);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'es'));
}

/** Mercadería F1 — a presentation of a product (pack x6…), as /presentaciones answers it. */
export interface Presentation {
  id: string;
  nombre: string;
  /** Base units it holds, as a decimal string. */
  factorConversion: string;
  codigoBarras: string | null;
  /** Null = calculated from the unit price. */
  precioManual: string | null;
  orden: number;
  activo: boolean;
  /** What it sells at, and what it would sell at calculated. */
  precio: string;
  precioCalculado: string;
}

/** The presentation's request body from the form; a message instead when something is wrong. */
export function presentationPayload(
  form: FormData,
  options: { changePrices: boolean },
): { ok: true; body: Record<string, unknown> } | { ok: false; message: string } {
  const nombre = String(form.get('nombre') ?? '').trim();
  if (!nombre) return { ok: false, message: 'Escribí el nombre (por ejemplo «Pack x6»).' };
  const factor = parseArsNumber(form.get('factorConversion'));
  if (factor === null || Number.isNaN(factor) || factor <= 0) {
    return { ok: false, message: 'Indicá cuántas unidades trae (un número mayor a cero).' };
  }
  const body: Record<string, unknown> = {
    nombre,
    factorConversion: factor,
    codigoBarras: String(form.get('codigoBarras') ?? '').trim(),
  };
  if (options.changePrices) {
    const manual = String(form.get('precioManual') ?? '').trim();
    if (manual) {
      const price = parseArsNumber(manual);
      if (price === null || Number.isNaN(price) || price < 0) return { ok: false, message: 'El precio no es válido.' };
      body.precioManual = price;
    } else {
      body.precioManual = null;
    }
  }
  return { ok: true, body };
}

/** F1e E2 — the products to copy from a base catalog: the ticked rows that have cost and price. */
export function adoptionItems(
  form: FormData,
): { ok: true; items: Array<{ itemId: string; costo: number; precioMinorista: number }> } | { ok: false; message: string } {
  const picked = new Set(form.getAll('elegido').map(String));
  if (picked.size === 0) return { ok: false, message: 'Tildá al menos un producto.' };
  const items: Array<{ itemId: string; costo: number; precioMinorista: number }> = [];
  for (const itemId of picked) {
    const costo = parseArsNumber(form.get(`costo-${itemId}`));
    const precio = parseArsNumber(form.get(`precio-${itemId}`));
    const name = String(form.get(`nombre-${itemId}`) ?? 'un producto');
    if (costo === null || Number.isNaN(costo) || costo <= 0 || precio === null || Number.isNaN(precio) || precio <= 0) {
      return { ok: false, message: `Poné costo y precio de «${name}» (sin precio no se copia).` };
    }
    items.push({ itemId, costo, precioMinorista: precio });
  }
  return { ok: true, items };
}

/** F1e E3 — a base catalog as the business sees it in the list. */
export type BaseCatalogSummary = { id: string; nombre: string; tipo: 'MARCA' | 'PLANTILLA_RUBRO'; rubros: string[]; productos: number };

/** F1e E3 — the store types the published catalogs cover, for the «¿Qué negocio tenés?» chips. */
export const baseStoreTypes = (catalogs: BaseCatalogSummary[]) =>
  [...new Set(catalogs.flatMap((c) => c.rubros))].sort((a, b) => a.localeCompare(b, 'es'));

/**
 * F1e E3 — the catalogs for a store type (all when none is chosen), templates first, then brands.
 * A catalog without store types suits every business.
 */
export function baseCatalogsFor(catalogs: BaseCatalogSummary[], rubro: string | null) {
  const fits = rubro ? catalogs.filter((c) => c.rubros.length === 0 || c.rubros.includes(rubro)) : catalogs;
  return {
    plantillas: fits.filter((c) => c.tipo === 'PLANTILLA_RUBRO'),
    marcas: fits.filter((c) => c.tipo === 'MARCA'),
  };
}

/** D-CATB-02 — where a Wapsell category of the page would go in the business (from the API). */
export type BaseDestination = {
  categoria: string;
  subcategoria: string | null;
  origen: 'GUARDADA' | 'POR_NOMBRE' | 'NUEVA';
  familiaId: string | null;
  subfamiliaId: string | null;
  familia: string;
  subfamilia: string;
};

/** D-CATB-02 — what the «Va a» list says for a category, before the owner changes it. */
export function destinationLabel(d: BaseDestination) {
  const place = d.subfamilia && d.subfamilia !== 'General' ? `${d.familia} › ${d.subfamilia}` : d.familia;
  if (d.origen === 'GUARDADA') return `${place} (la que elegiste antes)`;
  if (d.origen === 'POR_NOMBRE') return `${place} (mismo nombre)`;
  return `Crear «${place}»`;
}

/**
 * D-CATB-01/02 — the distributor and the categories the owner chose in the copy form: `proveedorId`
 * and, per category row i, `eq-cat-i`, `eq-sub-i` and `eq-dest-i` («familiaId:subfamiliaId», empty
 * to let Wapsell create or reuse it by name).
 */
export function adoptionChoices(form: FormData): {
  proveedorId?: string;
  equivalencias: Array<{ categoria: string; subcategoria?: string; familiaId: string; subfamiliaId: string }>;
} {
  const proveedorId = String(form.get('proveedorId') ?? '').trim();
  const equivalencias: Array<{ categoria: string; subcategoria?: string; familiaId: string; subfamiliaId: string }> = [];
  for (const [name, value] of form.entries()) {
    const match = /^eq-dest-(\d+)$/.exec(name);
    if (!match) continue;
    const [familiaId, subfamiliaId] = String(value).split(':');
    const categoria = String(form.get(`eq-cat-${match[1]}`) ?? '').trim();
    if (!familiaId || !subfamiliaId || !categoria) continue;
    const subcategoria = String(form.get(`eq-sub-${match[1]}`) ?? '').trim();
    equivalencias.push({ categoria, ...(subcategoria ? { subcategoria } : {}), familiaId, subfamiliaId });
  }
  return { ...(proveedorId ? { proveedorId } : {}), equivalencias };
}
