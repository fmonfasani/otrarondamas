import { chainFor, parseAmount, type Hierarchy } from '~/utils/catalog';

/**
 * SSD-CAT-ALTA-001 stage 1 — the quick product create (CAT-V14): photo, data, code, price,
 * review. Pure helpers, no I/O: the route posts the body to QUICK_CREATE_PATH.
 */

/** API: CatalogController.quickCreate. */
export const QUICK_CREATE_PATH = '/catalogo/productos/alta-rapida';

export const QUICK_STEPS = [
  { key: 'foto', label: 'Foto' },
  { key: 'datos', label: 'Datos' },
  { key: 'codigo', label: 'Código' },
  { key: 'precio', label: 'Precio' },
  { key: 'revisar', label: 'Guardar' },
] as const;

export type QuickStep = (typeof QUICK_STEPS)[number]['key'];

/** Mirrors the API (product-attributes.ts): up to 12, name 40 and value 80 characters. */
export const MAX_ATTRIBUTES = 12;
export const ATTRIBUTE_NAME_MAX = 40;
export const ATTRIBUTE_VALUE_MAX = 80;

export type Attribute = { nombre: string; valor: string };

/** Trims them and drops the half-filled ones; says why when a name repeats or there are too many. */
export function cleanAttributes(list: ReadonlyArray<Attribute>): { ok: true; atributos: Attribute[] } | { ok: false; message: string } {
  const atributos: Attribute[] = [];
  const names = new Set<string>();
  for (const item of list) {
    const nombre = item.nombre.trim();
    const valor = item.valor.trim();
    if (!nombre || !valor) continue;
    if (nombre.length > ATTRIBUTE_NAME_MAX || valor.length > ATTRIBUTE_VALUE_MAX) {
      return { ok: false, message: `El atributo «${nombre.slice(0, 20)}» es muy largo.` };
    }
    const key = nombre.toLocaleLowerCase('es');
    if (names.has(key)) return { ok: false, message: `El atributo «${nombre}» está repetido.` };
    names.add(key);
    atributos.push({ nombre, valor });
  }
  if (atributos.length > MAX_ATTRIBUTES) return { ok: false, message: `Se cargan hasta ${MAX_ATTRIBUTES} atributos.` };
  return { ok: true, atributos };
}

/** D-ALTA-10 A: the Wapsell QR comes on by default only when the product has no code of its own. */
export const qrByDefault = (code: string) => code.trim() === '';

type Fields = Record<string, FormDataEntryValue | null | undefined>;

export type QuickCreateBody = {
  claveIdempotencia: string;
  nombre: string;
  marca?: string;
  unidadBase: string;
  familiaId: string;
  subfamiliaId: string;
  tipoId: string;
  subtipoId: string;
  costo: number;
  precioMinorista: number;
  atributos: Attribute[];
  codigo?: string;
  crearQr: boolean;
  /** The base item whose suggestion filled the form: the API links the product to it (F1e E4). */
  catalogoBaseItemId?: string;
};

/** A form value as text; a file (never expected here) reads as empty. */
const asText = (value: Fields[string]) => (typeof value === 'string' ? value : '');

/** An amount that is a real number above zero. */
const positive = (amount: number) => !Number.isNaN(amount) && amount > 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function attributesField(value: Fields[string]): Attribute[] | null {
  const raw = asText(value);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.map((item) => ({
      nombre: String((item as Attribute | null)?.nombre ?? ''),
      valor: String((item as Attribute | null)?.valor ?? ''),
    }));
  } catch {
    return null;
  }
}

/** Validates the wizard's form and builds the body; D-ALTA-06 A: price and cost are required. */
export function quickCreatePayload(fields: Fields, hierarchy: Hierarchy): { ok: true; body: QuickCreateBody } | { ok: false; message: string } {
  const text = (key: string) => asText(fields[key]).trim();
  const claveIdempotencia = text('claveIdempotencia');
  if (!UUID.test(claveIdempotencia)) return { ok: false, message: 'Recargá la página y probá de nuevo.' };
  const nombre = text('nombre');
  if (!nombre) return { ok: false, message: 'El nombre es obligatorio.' };
  if (nombre.length > 200) return { ok: false, message: 'El nombre es muy largo.' };
  const chain = chainFor(hierarchy, text('subfamiliaId'));
  if (!chain) return { ok: false, message: 'Elegí una categoría.' };

  const costo = parseAmount(fields.costo ?? null);
  const precioMinorista = parseAmount(fields.precioMinorista ?? null);
  if (costo === null || precioMinorista === null) return { ok: false, message: 'El costo y el precio de venta son obligatorios.' };
  if (!positive(costo) || !positive(precioMinorista)) return { ok: false, message: 'Los precios tienen que ser números mayores a cero.' };

  const list = attributesField(fields.atributos);
  if (!list) return { ok: false, message: 'No pudimos leer los atributos. Probá de nuevo.' };
  const attributes = cleanAttributes(list);
  if (!attributes.ok) return attributes;

  const codigo = text('codigo');
  const body: QuickCreateBody = {
    claveIdempotencia,
    nombre,
    unidadBase: text('unidadBase') || 'UNIDAD',
    ...chain,
    costo,
    precioMinorista,
    atributos: attributes.atributos,
    crearQr: text('crearQr') === 'true',
  };
  const marca = text('marca');
  if (marca) body.marca = marca;
  if (codigo) body.codigo = codigo;
  // Only with a code: the API links it while the base item still has that barcode.
  const catalogoBaseItemId = text('catalogoBaseItemId');
  if (codigo && UUID.test(catalogoBaseItemId)) body.catalogoBaseItemId = catalogoBaseItemId;
  return { ok: true, body };
}

/** Which step a server message belongs to, so the wizard can go back to it. */
export function stepOfMessage(message: string): QuickStep {
  if (/código|QR/i.test(message)) return 'codigo';
  if (/precio|costo/i.test(message)) return 'precio';
  if (/nombre|categoría|atributo/i.test(message)) return 'datos';
  return 'revisar';
}

/** API: CatalogController.quickCodeLookup, GET with the read code (D-ALTA-04 A). */
export const codeLookupPath = (codigo: string) => `${QUICK_CREATE_PATH}/codigo/${encodeURIComponent(codigo.trim())}`;

/** A category of the business the suggestion points to; `nueva` when the business lacks it. */
export type SuggestedCategory = { id: string | null; nombre: string; nueva: boolean };

/** What the published base catalogs know about a code (SSD-CAT-ALTA-001 §24). */
export type Suggestion = {
  itemId: string;
  titulo: string;
  marca: string | null;
  categoria: SuggestedCategory | null;
  subcategoria: SuggestedCategory | null;
  unidadBase: string;
  atributos: Attribute[];
  catalogo: string;
};

export type CodeLookup = {
  existente: { id: string; nombre: string } | null;
  problema: string | null;
  fuente: 'CATALOGO_BASE' | 'NINGUNA';
  sugerencia: Suggestion | null;
};

/** The suggested category the business does not have yet, to offer creating it (D-ALTA-09 A). */
export type MissingCategory = { familiaId: string | null; familia: string; subcategoria: string };

/** The subcategory name the API gives to a category's own «General» one (catalog-codes.ts). */
const GENERAL = 'general';

export const missingCategoryLabel = (missing: MissingCategory) =>
  missing.subcategoria.trim().toLowerCase() === GENERAL ? missing.familia : `${missing.familia} › ${missing.subcategoria}`;

type Fillable = { nombre: string; marca: string; unidadBase: string; subfamiliaId: string; atributos: ReadonlyArray<Attribute> };

export type Filled = {
  changes: { nombre?: string; marca?: string; unidadBase?: string; subfamiliaId?: string };
  /** Attributes to add: the suggested ones whose name the product does not have yet. */
  atributos: Attribute[];
  missing: MissingCategory | null;
  /** How many fields the suggestion completed. */
  count: number;
};

/**
 * CAT-V14 step 3: a suggestion completes only the empty fields and never replaces what the person
 * wrote or chose (BR-ALTA-002); the unit counts as empty while it is still the default.
 */
export function fillFromSuggestion(draft: Fillable, suggestion: Suggestion): Filled {
  const changes: Filled['changes'] = {};
  if (!draft.nombre.trim() && suggestion.titulo) changes.nombre = suggestion.titulo;
  if (!draft.marca.trim() && suggestion.marca) changes.marca = suggestion.marca;
  if (draft.unidadBase === 'UNIDAD' && suggestion.unidadBase !== 'UNIDAD') changes.unidadBase = suggestion.unidadBase;

  let missing: MissingCategory | null = null;
  const { categoria, subcategoria } = suggestion;
  if (!draft.subfamiliaId && categoria && subcategoria) {
    if (subcategoria.id) changes.subfamiliaId = subcategoria.id;
    else missing = { familiaId: categoria.id, familia: categoria.nombre, subcategoria: subcategoria.nombre };
  }

  const names = new Set(draft.atributos.map((a) => a.nombre.trim().toLocaleLowerCase('es')));
  const room = MAX_ATTRIBUTES - draft.atributos.length;
  const atributos = suggestion.atributos.filter((a) => !names.has(a.nombre.trim().toLocaleLowerCase('es'))).slice(0, Math.max(0, room));

  return { changes, atributos, missing, count: Object.keys(changes).length + atributos.length + (missing ? 1 : 0) };
}
