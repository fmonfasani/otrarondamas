import { vi } from 'vitest';

/** The little of a browser that the cart uses, for tests that run without one. */
export function stubBrowser() {
  const kept = new Map<string, string>();
  const events = new EventTarget();
  const blocked = { writes: false };
  const localStorage = {
    get length() {
      return kept.size;
    },
    key: (i: number) => [...kept.keys()][i] ?? null,
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (blocked.writes) throw new Error('QuotaExceededError');
      kept.set(key, value);
    },
    removeItem: (key: string) => {
      kept.delete(key);
    },
  };
  vi.stubGlobal('window', {
    localStorage,
    setTimeout: (run: () => void, ms?: number) => setTimeout(run, ms),
    clearTimeout: (id?: number) => clearTimeout(id),
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
  });
  return { kept, blocked, emit: (name: string) => events.dispatchEvent(new Event(name)) };
}
