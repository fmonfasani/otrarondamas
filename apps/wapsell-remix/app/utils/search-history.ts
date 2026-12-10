/**
 * P02-02 — the customer's recent searches. Kept only in this browser (localStorage), never sent
 * to the server: like the history of a phone's keyboard. At most 8, newest first, no repeats.
 */
const KEY = 'wapsell:busquedas-recientes';
export const MAX_RECENT = 8;

/** Adds a search to the front of the list (case-insensitive repeats move up instead of doubling). */
export function addRecent(list: readonly string[], query: string): string[] {
  const q = query.trim().replaceAll(/\s+/g, ' ').slice(0, 100);
  if (q.length < 2) return [...list];
  const lower = q.toLocaleLowerCase('es');
  return [q, ...list.filter((x) => x.toLocaleLowerCase('es') !== lower)].slice(0, MAX_RECENT);
}

/** Parses what was stored; anything odd yields an empty history instead of an error. */
export function parseRecent(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string' && x.trim().length >= 2).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function readRecent(): string[] {
  try {
    return parseRecent(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export function saveRecent(query: string): string[] {
  const next = addRecent(readRecent(), query);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode or blocked storage: the search still works, only without history.
  }
  return next;
}

export function clearRecent(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
