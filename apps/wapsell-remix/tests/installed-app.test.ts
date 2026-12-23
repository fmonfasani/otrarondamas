import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { links } from '~/root';

const PUBLIC = join(__dirname, '../public');
const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');

type Shown = { title: string; body: string; icon: string; data: { url: string } };
type Waits = { waitUntil: (work: Promise<unknown>) => void };

// One site, two installed apps: «Wapsell» for whoever buys, «Wapsell Negocios» under /panel.
describe('the installed apps', () => {
  const listeners = new Map<string, (event: Waits & Record<string, unknown>) => void>();
  const kept: string[] = [];
  let shown: Shown[] = [];

  /** Does what the browser does: tells the service worker, and waits until it finishes. */
  const tell = async (name: string, event: Record<string, unknown> = {}) => {
    const work: Promise<unknown>[] = [];
    listeners.get(name)?.({ ...event, waitUntil: (promise) => work.push(promise) });
    await Promise.all(work);
  };

  beforeAll(async () => {
    vi.stubGlobal('self', {
      location: new URL('https://app.example/sw.js'),
      addEventListener: (name: string, listener: (event: Waits) => void) => listeners.set(name, listener),
      skipWaiting: async () => undefined,
      registration: {
        showNotification: async (title: string, options: Omit<Shown, 'title'>) => {
          shown.push({ title, ...options });
        },
      },
    });
    vi.stubGlobal('caches', { open: async () => ({ addAll: async (paths: string[]) => kept.push(...paths) }) });
    const file = '../public/sw.js';
    await import(/* @vite-ignore */ file);
    await tell('install');
  });
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => {
    shown = [];
  });

  it('keep on the phone everything the page without connection shows', () => {
    const icons = read('public/offline.html').match(/\/icons\/[\w-]+\.png/g) ?? [];
    expect([...icons].sort((a, b) => a.localeCompare(b))).toEqual(['/icons/cliente-azul-192.png', '/icons/icon-192.png']);
    expect(kept).toEqual(expect.arrayContaining(['/offline.html', ...icons]));
    for (const path of kept) expect(existsSync(join(PUBLIC, path)), path).toBe(true);
  });

  it('give each notification the icon of the app it opens', async () => {
    const message = (data: object) => ({ data: { json: () => data } });
    await tell('push', message({ title: 'Verdulería Don José', body: 'Ya sale tu pedido', url: '/tienda/don-jose/chat' }));
    await tell('push', message({ title: 'Lucía', body: 'Hola', url: '/panel/mensajes?c=1' }));
    // An address of another site is never opened.
    await tell('push', message({ title: 'X', url: 'https://evil.example' }));
    expect(shown.map(({ icon, data }) => [icon, data.url])).toEqual([
      ['/icons/cliente-azul-192.png', '/tienda/don-jose/chat'],
      ['/icons/icon-192.png', '/panel/mensajes?c=1'],
      ['/icons/icon-192.png', '/panel/mensajes'],
    ]);
  });

  it('do not need another site to be drawn', () => {
    const asked = links() as { rel?: string; as?: string; href?: string }[];
    expect(asked.filter(({ href }) => /^(https?:)?\/\//.test(href ?? ''))).toEqual([]);
    expect(asked.find(({ rel }) => rel === 'preload')).toMatchObject({ as: 'font', href: expect.stringContaining('inter-latin') });
    const files = [...read('app/app.css').matchAll(/url\("\.\/(fonts\/[^"]+)"\)/g)].map(([, path]) => path);
    expect(files).toEqual(['fonts/inter-latin.woff2', 'fonts/inter-latin-ext.woff2']);
    for (const path of files) expect(existsSync(join(__dirname, '../app', path)), path).toBe(true);
  });
});
