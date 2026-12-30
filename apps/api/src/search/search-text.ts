/**
 * SSD-SRC-001 — the text rules of every search in Wapsell: the panel's lists and the marketplace.
 *
 * It forgives how people type: no accents or capitals («Almacén» = «almacen»), words written
 * together or apart («cocacola» = «Coca-Cola»), how they sound in Spanish («koka» = «coca»,
 * «sapatilla» = «zapatilla», «vino» = «bino») and one or two slips in longer words («fideso»).
 * Every word typed has to be found; a closer match ranks higher.
 */

/** Lowercase, without accents, letters and digits only («Coca-Cola 2,25 l» → «coca cola 2 25 l»). */
export function plain(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .trim();
}

/** How a word sounds in Spanish, so spelling slips that sound the same are the same word. */
export function sound(word: string): string {
  return word
    .replace(/ñ/g, 'ni')
    .replace(/qu([ei])/g, 'k$1')
    .replace(/c([ei])/g, 's$1')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/v/g, 'b')
    .replace(/w/g, 'u')
    .replace(/ll/g, 'y')
    .replace(/h/g, '')
    .replace(/x/g, 'ks')
    .replace(/(.)\1+/g, '$1');
}

/** Edits (insert, delete, change, swap two letters) to go from a to b; stops past `limit`. */
export function distance(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows: number[][] = [];
  for (let i = 0; i <= a.length; i += 1) rows.push([i]);
  for (let j = 1; j <= b.length; j += 1) rows[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let best = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, rows[i - 2][j - 2] + 1);
      }
      rows[i][j] = value;
      best = Math.min(best, value);
    }
    if (best > limit) return limit + 1;
  }
  return rows[a.length][b.length];
}

/**
 * Slips forgiven for a word of this length: none for short words (they are caught by sound),
 * one from 5 letters, two from 8 («cola» never finds «colchón»).
 */
export const slipsFor = (word: string) => (word.length >= 8 ? 2 : word.length >= 5 ? 1 : 0);

/** A text ready to be searched many times. */
export type Searchable = { words: string[]; sounds: string[]; joined: string; joinedSound: string };

export function searchable(text: string): Searchable {
  const words = plain(text).split(' ').filter(Boolean);
  const sounds = words.map(sound);
  return { words, sounds, joined: words.join(''), joinedSound: sounds.join('') };
}

/**
 * How well one typed word is found in the text: 4 a whole word, 3 the start of a word, 2 inside
 * the text (words together or apart), 1 sounds alike or one or two slips; 0 not found.
 */
export const wordScore = (typed: string, text: Searchable): number => wordMatcher(typed)(text);

/**
 * `wordScore` for one word against many texts. The slips are the slow part and names repeat their
 * words («lata», «500»), so each different word is compared once.
 */
export function wordMatcher(typed: string): (text: Searchable) => number {
  const said = sound(typed);
  const slips = slipsFor(typed);
  const known = (test: (word: string) => boolean) => {
    const answers = new Map<string, boolean>();
    return (word: string) => {
      let answer = answers.get(word);
      if (answer === undefined) answers.set(word, (answer = test(word)));
      return answer;
    };
  };
  // A slip anywhere in a word, or in the beginning of a longer one («fideso» → «fideos»).
  const near = known(
    (w) =>
      distance(typed, w, slips) <= slips ||
      (w.length > typed.length && distance(typed, w.slice(0, typed.length), slips) <= slips),
  );
  const nearSound = known((s) => distance(said, s, slips) <= slips);
  return (text) => {
    if (text.words.includes(typed)) return 4;
    if (text.words.some((w) => w.startsWith(typed))) return 3;
    if (text.joined.includes(typed)) return 2;
    if (
      said.length >= 3 &&
      (text.sounds.some((s) => s.startsWith(said)) || text.joinedSound.includes(said))
    ) {
      return 1;
    }
    return slips > 0 && (text.words.some(near) || text.sounds.some(nearSound)) ? 1 : 0;
  };
}

/**
 * How well the whole query is found: every word has to be there. The query written together is
 * also tried as one word («coca cola» finds «Cocacola»). 0 = not found; higher is closer.
 */
export function queryScore(query: string, text: Searchable): number {
  const typed = plain(query).split(' ').filter(Boolean);
  if (typed.length === 0) return 1;
  let total = 0;
  for (const word of typed) {
    const score = wordScore(word, text);
    if (score === 0) {
      const together = wordScore(typed.join(''), text);
      return together > 0 ? together * typed.length : 0;
    }
    total += score;
  }
  return total;
}
