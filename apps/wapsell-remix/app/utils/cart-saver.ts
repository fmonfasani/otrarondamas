/**
 * OR-B4-063 — saving the carts while the customer changes them. Each store waits until its cart
 * stops changing, only the newest version travels, and one at a time, so an older save never lands
 * after a newer one. Nothing here knows about React: a save goes on when the screen that asked for
 * it is gone.
 */
type Save = () => Promise<unknown>;
type Store = { next: Save | null; timer: number; running: Promise<void> | null };

const stores = new Map<string, Store>();

/** A slow connection never holds a screen longer than this. */
const PATIENCE_MS = 4000;

/** Saves the cart of a store once it stops changing. */
export function saveSoon(slug: string, save: Save, wait = 400) {
  if (stores.size === 0) window.addEventListener('pagehide', saveBeforeLeaving);
  const store = stores.get(slug) ?? { next: null, timer: 0, running: null };
  stores.set(slug, store);
  store.next = save;
  window.clearTimeout(store.timer);
  store.timer = window.setTimeout(() => void saveNow(slug), wait);
}

/** What waits goes now; done when nothing of that store is on its way. */
export async function saveNow(slug: string): Promise<void> {
  const store = stores.get(slug);
  while (store && (store.running || store.next)) {
    if (!store.running && store.next) store.running = start(store, store.next);
    await store.running;
  }
}

function start(store: Store, save: Save): Promise<void> {
  store.next = null;
  window.clearTimeout(store.timer);
  return save()
    .catch(() => undefined)
    .then(() => {
      store.running = null;
    });
}

export const isSaving = (slug: string) => {
  const store = stores.get(slug);
  return Boolean(store?.running || store?.next);
};

/** Before reading the account again: what was just changed on any screen gets there first. */
export async function saveAll(): Promise<void> {
  const waiting = [...stores.keys()].filter(isSaving);
  if (waiting.length === 0) return;
  const patience = new Promise((done) => {
    window.setTimeout(done, PATIENCE_MS);
  });
  await Promise.race([Promise.all(waiting.map(saveNow)), patience]);
}

/** Closing the app: these requests leave with `keepalive`, and end without the page. */
function saveBeforeLeaving() {
  for (const slug of stores.keys()) void saveNow(slug);
}
