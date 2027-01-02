import { searchable, type Searchable } from './search-text';

const MAX_PREPARED = 20_000;
const prepared = new Map<string, Searchable>();

/**
 * Prepares each text once and keeps it for the next search: preparing thousands of names takes
 * longer than searching them. It only holds the texts themselves, never whose they are.
 */
export function textOf(text: string): Searchable {
  let ready = prepared.get(text);
  if (!ready) {
    if (prepared.size >= MAX_PREPARED) prepared.clear();
    prepared.set(text, (ready = searchable(text)));
  }
  return ready;
}

export const plainOf = (text: string): string => textOf(text).words.join(' ');
