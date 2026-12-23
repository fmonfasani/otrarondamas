import { lineKey, MAX_LINES, type CartLine } from './store';

/**
 * OR-B4-063 — the cart as this browser keeps it, in two parts:
 *   wapsell-cart:<slug>   what was picked in a store and the customer's account does not have (yet);
 *                         for a visitor, their whole cart
 *   wapsell-cart-cuenta   how many of each product the account had the last time it was seen, and
 *                         whose account: so the bar and the «+» count without asking the server
 * The cart is the first on top of the second, as mergeCarts joins them.
 */
const PHONE = 'wapsell-cart:';
const ACCOUNT = 'wapsell-cart-cuenta';

/** How many of each line (lineKey), by store. */
type Counts = Record<string, Record<string, number>>;
/** `todo`: it has every store of the account, not only the ones opened here. */
type Account = { de: string; todo: boolean; tiendas: Counts };
type Kept = Readonly<{ productoId: string; presentacionId?: string | null; cantidad: number }>;

/** How many products are in the cart, and how many of each one. */
export type CartSummary = Readonly<{ count: number; byProduct: Readonly<Record<string, number>> }>;
export const EMPTY_SUMMARY: CartSummary = { count: 0, byProduct: {} };

const listeners = new Set<() => void>();
let summary: CartSummary | null = null;
let owner: string | null = null;

function changed() {
  summary = null;
  for (const listener of listeners) listener();
}

/** For useSyncExternalStore: this tab's changes and the other tabs'. */
export function onCartChange(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', changed);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', changed);
  };
}

function read(key: string): unknown {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

/** False when this browser cannot keep it (storage full or blocked). */
function write(key: string, value: object | null): boolean {
  try {
    if (value) window.localStorage.setItem(key, JSON.stringify(value));
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  } finally {
    changed();
  }
}

export function readStoredCart(slug: string): CartLine[] {
  const value = read(PHONE + slug);
  return Array.isArray(value) ? (value as CartLine[]).filter((line) => line?.productoId && line.cantidad > 0) : [];
}

export const writeStoredCart = (slug: string, lines: CartLine[]) => write(PHONE + slug, lines.length > 0 ? lines : null);

/**
 * The account answered for `sent`: this browser keeps `rest` instead (nothing, once it is saved). A
 * «+» on another screen meanwhile is not in that answer: then what is here stays, to be sent again.
 */
export function settleStoredCart(slug: string, sent: CartLine[], rest: CartLine[] = []) {
  if (JSON.stringify(readStoredCart(slug)) === JSON.stringify(sent)) writeStoredCart(slug, rest);
}

function storedSlugs(): string[] {
  try {
    const { localStorage } = window;
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    return keys.filter((key) => key.startsWith(PHONE)).map((key) => key.slice(PHONE.length));
  } catch {
    return [];
  }
}

/** Every store with something picked in this browser. */
export const storedCarts = () =>
  storedSlugs()
    .map((slug) => ({ slug, lines: readStoredCart(slug) }))
    .filter(({ lines }) => lines.length > 0);

/** «+»: one more of this product. False when this browser cannot keep it, or the store's cart is full. */
export function addOne(slug: string, line: Omit<CartLine, 'cantidad' | 'sumar'>): boolean {
  const lines = readStoredCart(slug);
  const same = lines.find((other) => lineKey(other) === lineKey(line));
  if (same) {
    return writeStoredCart(slug, lines.map((other) => (other === same ? { ...other, ...line, cantidad: other.cantidad + 1 } : other)));
  }
  return lines.length < MAX_LINES && writeStoredCart(slug, [...lines, { ...line, cantidad: 1, sumar: true }]);
}

/** Who is signed in (a print of their email) or nobody: the account's part is only theirs. */
export function setCartOwner(quien: string | null) {
  if (owner === quien) return;
  owner = quien;
  changed();
}

function readAccount(): Pick<Account, 'todo' | 'tiendas'> {
  const value = read(ACCOUNT) as Partial<Account> | null;
  if (!owner || value?.de !== owner) return { todo: false, tiendas: {} };
  return { todo: value.todo === true, tiendas: value.tiendas ?? {} };
}

function writeAccount(account: Pick<Account, 'todo' | 'tiendas'>) {
  if (owner) write(ACCOUNT, { de: owner, ...account });
}

/** Whether this browser has seen every cart of the account that is signed in. */
export const knowsAccount = () => readAccount().todo;

const countsOf = (lines: readonly Kept[]) => Object.fromEntries(lines.map((line) => [lineKey(line), line.cantidad]));

function rememberCounts(slug: string, change: (before: Counts[string]) => Counts[string]) {
  const { todo, tiendas } = readAccount();
  writeAccount({ todo, tiendas: { ...tiendas, [slug]: change(tiendas[slug] ?? {}) } });
}

/** How many the account has of each line, as far as this browser knows. */
export const accountCounts = () => readAccount().tiendas;

/**
 * The carts the account has saved, all of them. `asked` is what this browser knew when it asked: a
 * store whose cart changed here meanwhile knows better than the answer.
 */
export function rememberAccount(stores: ReadonlyArray<{ slug: string; lineas: readonly Kept[] }>, asked?: Counts) {
  const answer = Object.fromEntries(stores.map(({ slug, lineas }) => [slug, countsOf(lineas)]));
  const newer = Object.entries(asked ? accountCounts() : {}).filter(
    ([slug, counts]) => JSON.stringify(counts) !== JSON.stringify(asked?.[slug]),
  );
  writeAccount({ todo: true, tiendas: { ...answer, ...Object.fromEntries(newer) } });
}

/** The cart the account has saved in one store. */
export const rememberStore = (slug: string, lines: readonly Kept[]) => rememberCounts(slug, () => countsOf(lines));

/** One more, saved straight in the account (from the product page or the chat). */
export function rememberAdded(slug: string, line: Pick<Kept, 'productoId' | 'presentacionId'>) {
  const key = lineKey(line);
  rememberCounts(slug, (before) => ({ ...before, [key]: (before[key] ?? 0) + 1 }));
  // A quantity still to be saved from here would undo it: it is one more too.
  const lines = readStoredCart(slug);
  if (lines.some((other) => lineKey(other) === key && !other.sumar)) {
    writeStoredCart(slug, lines.map((other) => (lineKey(other) === key ? { ...other, cantidad: other.cantidad + 1 } : other)));
  }
}

/** A line sold by weight counts as one product, whatever it weighs. */
const pieces = (cantidad: number) => (Number.isInteger(cantidad) ? cantidad : 1);

export function cartSummary(): CartSummary {
  if (summary) return summary;
  const account = readAccount().tiendas;
  const byProduct: Record<string, number> = {};
  for (const slug of new Set([...Object.keys(account), ...storedSlugs()])) {
    const lines = new Map(Object.entries(account[slug] ?? {}));
    for (const line of readStoredCart(slug)) {
      const saved = line.sumar ? (lines.get(lineKey(line)) ?? 0) : 0;
      lines.set(lineKey(line), saved + line.cantidad);
    }
    for (const [key, cantidad] of lines) {
      const productoId = key.split('|')[0];
      byProduct[productoId] = (byProduct[productoId] ?? 0) + pieces(cantidad);
    }
  }
  summary = { count: Object.values(byProduct).reduce((sum, n) => sum + n, 0), byProduct };
  return summary;
}
