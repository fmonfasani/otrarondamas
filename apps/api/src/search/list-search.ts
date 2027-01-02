import { plain, slipsFor, sound, wordMatcher, type Searchable } from './search-text';
import { textOf } from './text-cache';

/**
 * SSD-SRC-001 — the one way a list is filtered, counted, ordered and cut into pages. Pure: a list
 * gives its fields, its score for the typed text and its order; everything else is the same.
 *
 * Every filter applies before the page is cut (BR-SRC-001), so the total and the number beside
 * each option always come from the same rows.
 */

/** The option for a row without that value. */
export const WITHOUT = 'sin-dato';
/** The most options a filter lists; the most used ones stay. */
export const MAX_OPTIONS = 200;

export type SearchOption = { valor: string; etiqueta: string; cantidad: number };

/** A filter that takes several values. */
export type ListField<Row, Key extends string = string> = {
  key: Key;
  /** Its options when they are always the same ones, in the order they are read. */
  fixed?: ReadonlyArray<readonly [string, string]>;
  values: (row: Row) => string[];
  /** The name of an option that is not fixed; empty leaves it out. */
  label?: (value: string, row: Row) => string;
};

export type ChosenLists<Key extends string = string> = Partial<Record<Key, string[]>>;

export type ListQuery<Row, Key extends string> = {
  rows: readonly Row[];
  fields: ReadonlyArray<ListField<Row, Key>>;
  chosen: ChosenLists<Key>;
  /** The filters that are not a list: the state, the price, the dates. */
  keep?: (row: Row) => boolean;
  /** 0 is not found; more is more alike. */
  score?: (row: Row) => number;
  compare: (a: { row: Row; score: number }, b: { row: Row; score: number }) => number;
  page: number;
  pageSize: number;
};

const stringsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (v): v is string => typeof v === 'string' && v.trim() !== '',
  );

/** The first text of a parameter, trimmed; '' when there is none. */
export const oneOf = (value: unknown): string => stringsOf(value)[0]?.trim() ?? '';
export const typedText = (value: unknown): string => oneOf(value).slice(0, 100);
/** An amount of money; null when there is none or it is not one. */
export function amountOf(value: unknown): number | null {
  const text = oneOf(value);
  const n = Number(text);
  return text && Number.isFinite(n) && n >= 0 ? n : null;
}
export const pageOf = (value: unknown): number =>
  Math.max(1, Math.trunc(Number(oneOf(value))) || 1);

/** The values chosen in each filter. A value a fixed filter does not know is left out. */
export function chosenLists<Key extends string>(
  query: Record<string, unknown>,
  fields: ReadonlyArray<Pick<ListField<never, Key>, 'key' | 'fixed'>>,
): ChosenLists<Key> {
  const chosen: ChosenLists<Key> = {};
  for (const { key, fixed } of fields) {
    const known = fixed?.map(([value]) => value);
    const values = [...new Set(stringsOf(query[key]))]
      .filter((v) => !known || known.includes(v))
      .slice(0, 50);
    if (values.length) chosen[key] = values;
  }
  return chosen;
}

// One collator for all: `localeCompare` with options builds a new one in every comparison.
export const byText = new Intl.Collator('es', { numeric: true }).compare;

export function searchList<Row, Key extends string>(list: ListQuery<Row, Key>) {
  const { rows, fields, score = () => 1, keep = () => true } = list;
  const wanted = fields.map(({ key }) => (list.chosen[key] ? new Set(list.chosen[key]) : null));
  const options = fields.map(
    ({ fixed }) =>
      new Map<string, SearchOption>(
        (fixed ?? []).map(([valor, etiqueta]) => [valor, { valor, etiqueta, cantidad: 0 }]),
      ),
  );
  const found: Array<{ row: Row; score: number }> = [];

  for (const row of rows) {
    const values = fields.map((field) => field.values(row));
    const missed = fields
      .map((_, i) => i)
      .filter((i) => wanted[i] && !values[i].some((v) => wanted[i]!.has(v)));
    const points = missed.length <= 1 && keep(row) ? score(row) : 0;
    fields.forEach((field, i) => {
      // An option counts what would stay by choosing it with the other filters on (BR-SRC-003).
      const counts = points > 0 && (missed.length === 0 || missed[0] === i);
      for (const valor of values[i]) {
        let option = options[i].get(valor);
        if (!option) {
          option = { valor, etiqueta: field.label?.(valor, row) ?? valor, cantidad: 0 };
          options[i].set(valor, option);
        }
        if (counts) option.cantidad += 1;
      }
    });
    if (points > 0 && missed.length === 0) found.push({ row, score: points });
  }

  const ordered = found.sort(list.compare).map((f) => f.row);
  const paginas = Math.max(1, Math.ceil(ordered.length / list.pageSize));
  const pagina = Math.min(list.page, paginas);
  return {
    ordered,
    rows: ordered.slice((pagina - 1) * list.pageSize, pagina * list.pageSize),
    total: ordered.length,
    pagina,
    paginas,
    porPagina: list.pageSize,
    opciones: Object.fromEntries(
      fields.map((field, i) => [
        field.key,
        optionList([...options[i].values()], Boolean(field.fixed), list.chosen[field.key] ?? []),
      ]),
    ) as Record<Key, SearchOption[]>,
  };
}

/** What every list answers besides its rows and its number cards. */
export const pageInfo = <Row, Key extends string>(
  found: ReturnType<typeof searchList<Row, Key>>,
) => ({
  total: found.total,
  pagina: found.pagina,
  paginas: found.paginas,
  porPagina: found.porPagina,
  opciones: found.opciones,
});

/** Fixed lists keep their order; the rest go by name, with what gives nothing at the end. */
export function optionList(
  all: SearchOption[],
  fixed: boolean,
  selected: string[],
): SearchOption[] {
  if (fixed) return all;
  const kept =
    all.length <= MAX_OPTIONS
      ? all
      : [...all]
          .sort(
            (a, b) =>
              Number(selected.includes(b.valor)) - Number(selected.includes(a.valor)) ||
              b.cantidad - a.cantidad,
          )
          .slice(0, MAX_OPTIONS);
  return kept
    .filter((o) => o.etiqueta)
    .sort(
      (a, b) =>
        Number(b.cantidad > 0) - Number(a.cantidad > 0) ||
        Number(a.valor === WITHOUT) - Number(b.valor === WITHOUT) ||
        byText(a.etiqueta, b.etiqueta),
    );
}

/**
 * How well a typed text is found in a few texts of a row (a note, a name): every word has to be in
 * one of them. Numbers have no slips (BR-SRC-006).
 */
export function wordsScorer(
  q: string,
): (texts: ReadonlyArray<string | null | undefined>) => number {
  // The same supplier or product repeats in many rows: each text is scored once per word.
  const find = plain(q)
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      const match = finder(word);
      const known = new Map<Searchable, number>();
      return (text: Searchable) => {
        let score = known.get(text);
        if (score === undefined) known.set(text, (score = match(text, true)));
        return score;
      };
    });
  return (texts) => {
    const ready = texts.flatMap((text) => (text ? [textOf(text)] : []));
    let total = find.length ? 0 : 1;
    for (const match of find) {
      const best = Math.max(0, ...ready.map(match));
      if (best === 0) return 0;
      total += best;
    }
    return total;
  };
}

/** Finds one typed word in many texts. Numbers have no slips: «108» is not «109» (BR-SRC-006). */
export function finder(word: string): (text: Searchable, main: boolean) => number {
  if (/\d/.test(word)) {
    return (text) => {
      if (text.words.includes(word)) return 4;
      return text.words.some((w) => w.startsWith(word)) ? 3 : 0;
    };
  }
  const match = wordMatcher(word);
  return (text, main) => {
    // Outside the name, two letters inside another word say nothing.
    if (!main && word.length < 3) return text.words.some((w) => w.startsWith(word)) ? 3 : 0;
    return match(text);
  };
}

/** «Coca-Cola · Marca»: the options whose name is what the person is typing. */
export function suggestions<Key extends string>(
  q: string,
  opciones: Partial<Record<Key, SearchOption[]>>,
  filters: readonly Key[],
) {
  const typed = plain(q);
  if (typed.length < 2) return [];
  const words = typed.split(' ');
  const last = words.join('');
  const matchLast = wordMatcher(last);
  const matchWords = words.map(wordMatcher);
  return filters
    .flatMap((filtro) =>
      (opciones[filtro] ?? []).flatMap((option) => {
        if (option.valor === WITHOUT || option.cantidad === 0) return [];
        const text = textOf(option.etiqueta);
        const near =
          matchWords.every((match) => match(text) >= 3) ||
          text.joined.startsWith(last) ||
          (sound(last).length >= 3 && text.joinedSound.startsWith(sound(last))) ||
          (slipsFor(last) > 0 && matchLast(text) > 0);
        return near ? [{ filtro, ...option }] : [];
      }),
    )
    .slice(0, 5);
}
