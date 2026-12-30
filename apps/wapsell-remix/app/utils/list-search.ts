/**
 * SSD-SRC-001 — the rules of the one search every list of Wapsell uses. Pure: a screen gives its
 * definition (its filters, chips and orders) and everything else is the same everywhere.
 *
 * The filters live in the address (BR-SRC-007), so going back, reloading or sharing the link
 * gives the same list. Changing any of them goes back to page 1 (BR-SRC-009).
 */

/** An option of a filter, with how many results it would leave (BR-SRC-003). */
export interface SearchOption {
  valor: string;
  etiqueta: string;
  cantidad: number;
}
export type SearchOptions = Record<string, SearchOption[] | undefined>;
export type SearchSuggestion = SearchOption & { filtro: string };

/** A filter that takes several values; its options come with the results. */
export interface ListFilter {
  key: string;
  label: string;
}

/** A filter with one value out of a few; `fallback` is what applies when none is chosen. */
export interface ChoiceFilter {
  key: string;
  label: string;
  fallback: string;
  options: ReadonlyArray<{ value: string; label: string }>;
}

export interface RangeFilter {
  label: string;
  min: string;
  max: string;
}

/** One tap for the most used filters. */
export interface QuickFilter {
  key: string;
  value: string;
  label: string;
  /** The name of the filter once applied, for the ones that are not in `filters`. */
  group?: string;
}

/** What changes from one screen to another. */
export interface ListSearchDefinition {
  placeholder: string;
  /** Singular and plural: «producto», «productos». */
  noun: readonly [string, string];
  quick: readonly QuickFilter[];
  /** The filters that also have their own button outside the sheet. */
  buttons: readonly string[];
  /** Every filter of the sheet: the screen's own ones first, then the common ones. */
  filters: readonly ListFilter[];
  choices: readonly ChoiceFilter[];
  ranges: readonly RangeFilter[];
  orders: ReadonlyArray<{ value: string; label: string; onlyWithText?: boolean }>;
}

/** The value of a product that does not have that data («Sin marca»). */
export const WITHOUT = 'sin-dato';

/** What only says how the last action went, never part of a search. */
const PASSING = ['pagina', 'guardado', 'fotos'];

const copyOf = (params: URLSearchParams) => {
  const next = new URLSearchParams(params);
  for (const key of PASSING) next.delete(key);
  return next;
};

export const hrefOf = (params: URLSearchParams) => {
  const query = params.toString();
  return query ? `?${query}` : '.';
};

/** The names in the address that filter this screen, besides the text. */
export function filterKeys(def: ListSearchDefinition): string[] {
  return [
    ...new Set([
      ...def.filters.map((f) => f.key),
      ...def.quick.map((f) => f.key),
      ...def.choices.map((f) => f.key),
      ...def.ranges.flatMap((r) => [r.min, r.max]),
    ]),
  ];
}

export const isOn = (params: URLSearchParams, key: string, value: string) => params.getAll(key).includes(value);

/** Adds a value to a filter, or takes it out if it was there. */
export function toggled(params: URLSearchParams, key: string, value: string): URLSearchParams {
  const next = copyOf(params);
  const values = params.getAll(key);
  next.delete(key);
  for (const v of values.includes(value) ? values.filter((x) => x !== value) : [...values, value]) next.append(key, v);
  return next;
}

/** Sets a filter to one value; an empty one takes it out. */
export function withValue(params: URLSearchParams, key: string, value: string | null): URLSearchParams {
  const next = copyOf(params);
  next.delete(key);
  if (value) next.set(key, value);
  return next;
}

/** «Limpiar todo»: no text and no filters; the order stays. */
export function cleared(params: URLSearchParams, def: ListSearchDefinition): URLSearchParams {
  const next = copyOf(params);
  for (const key of ['q', ...filterKeys(def)]) next.delete(key);
  return next;
}

/** Only this filter: a number card shows exactly what it counts. */
export function only(params: URLSearchParams, def: ListSearchDefinition, key: string, value: string): URLSearchParams {
  const next = cleared(params, def);
  next.set(key, value);
  return next;
}

/** What goes to the API: the text, the filters, the order and the page. Nothing else of the address. */
export function searchQuery(params: URLSearchParams, def: ListSearchDefinition): string {
  const query = new URLSearchParams();
  for (const key of ['q', ...filterKeys(def), 'orden', 'pagina']) {
    for (const value of params.getAll(key)) if (value.trim()) query.append(key, value.trim());
  }
  return query.toString();
}

export interface AppliedFilter {
  id: string;
  group: string;
  label: string;
  /** The search without this one. */
  without: URLSearchParams;
}

const PESOS = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2, minimumFractionDigits: 0 });

/** Everything that is filtering now, each one ready to be taken out. */
export function appliedFilters(params: URLSearchParams, def: ListSearchDefinition, options: SearchOptions): AppliedFilter[] {
  const applied: AppliedFilter[] = [];
  const listed = new Set(def.filters.map((f) => f.key));
  for (const { key, label } of def.filters) {
    for (const value of new Set(params.getAll(key))) {
      if (!value) continue;
      const option = options[key]?.find((o) => o.valor === value);
      applied.push({ id: `${key}:${value}`, group: label, label: option?.etiqueta ?? 'Ya no existe', without: toggled(params, key, value) });
    }
  }
  for (const chip of def.quick) {
    if (listed.has(chip.key) || !isOn(params, chip.key, chip.value)) continue;
    applied.push({ id: `${chip.key}:${chip.value}`, group: chip.group ?? '', label: chip.label, without: toggled(params, chip.key, chip.value) });
  }
  for (const choice of def.choices) {
    const chosen = choice.options.find((o) => o.value === params.get(choice.key));
    if (!chosen || chosen.value === choice.fallback) continue;
    applied.push({ id: choice.key, group: choice.label, label: chosen.label, without: withValue(params, choice.key, null) });
  }
  for (const range of def.ranges) {
    const [min, max] = [amount(params.get(range.min)), amount(params.get(range.max))];
    if (min === null && max === null) continue;
    const label =
      min !== null && max !== null
        ? `${PESOS.format(min)} a ${PESOS.format(max)}`
        : min !== null
          ? `desde ${PESOS.format(min)}`
          : `hasta ${PESOS.format(max as number)}`;
    applied.push({ id: range.min, group: range.label, label, without: withValue(withValue(params, range.min, null), range.max, null) });
  }
  return applied;
}

function amount(value: string | null): number | null {
  if (!value?.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** A filter nobody could use here is not shown: no options, or only «sin dato». */
export const isUseful = (key: string, options: SearchOptions, params: URLSearchParams) =>
  params.getAll(key).some(Boolean) || Boolean(options[key]?.some((o) => o.valor !== WITHOUT));

/** The options whose name has what is typed in the filter's own box. */
export function optionsMatching(options: readonly SearchOption[], typed: string): SearchOption[] {
  const flat = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
  const wanted = flat(typed);
  return wanted ? options.filter((o) => flat(o.etiqueta).includes(wanted)) : [...options];
}
