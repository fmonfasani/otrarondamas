import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ buyer: null as { nombre: string } | null }));
vi.mock('~/services/buyer-session.server', () => ({ getBuyer: async () => state.buyer }));

import { action, loader } from '~/routes/inicio';
import { buyerHome, startChoiceCookie, startChoiceOf, workDestination } from '~/utils/entrada';

const args = (init: RequestInit) => ({ request: new Request('https://app.example/inicio', init), params: {}, context: {} });
const open = (cookie = '') => loader(args({ headers: { Cookie: cookie } }) as unknown as Parameters<typeof loader>[0]);
const choose = (elegir: string) =>
  action(args({ method: 'POST', body: new URLSearchParams({ elegir }) }) as unknown as Parameters<typeof action>[0]);
const location = (result: unknown) => (result instanceof Response ? result.headers.get('Location') : null);

// Owner, 2026-12-23: sign in or up first; once inside, buy or create content.
describe('/inicio, where the App Cliente opens', () => {
  beforeEach(() => {
    state.buyer = null;
  });

  it('shows the entry without an account, and goes to the stores if they chose to look', async () => {
    expect(await open()).toMatchObject({ data: { nombre: null } });
    expect(location(await open('wapsell_inicio=mirar'))).toBe('/explorar');
    // A session that ended: the old choice does not skip signing in.
    expect(await open('wapsell_inicio=creador')).toMatchObject({ data: { nombre: null } });
  });

  it('asks once with an account, then opens where they chose', async () => {
    state.buyer = { nombre: 'Lucía Pérez' };
    expect(await open()).toMatchObject({ data: { nombre: 'Lucía' } });
    expect(await open('wapsell_inicio=mirar')).toMatchObject({ data: { nombre: 'Lucía' } });
    expect(location(await open('wapsell_inicio=comprar'))).toBe('/explorar');
    expect(location(await open('a=1; wapsell_inicio=creador'))).toBe('/cuenta/red');
  });

  it('remembers the choice; buying or creating needs an account, looking does not', async () => {
    expect(location(await choose('comprar'))).toBe('/es/auth/login?redirectTo=%2Finicio');
    expect(location(await choose('mirar'))).toBe('/explorar');
    expect(location(await choose('https://evil.example'))).toBe('/inicio');
    state.buyer = { nombre: 'Lucía' };
    const chosen = await choose('creador');
    expect(location(chosen)).toBe('/cuenta/red');
    expect((chosen as Response).headers.get('Set-Cookie')).toContain('wapsell_inicio=creador');
  });

  it('is where the app opens and where signing in comes back to', () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, '../public/manifest-cliente.webmanifest'), 'utf8')) as { id: string; start_url: string };
    expect(manifest).toMatchObject({ id: '/cliente', start_url: '/inicio?source=pwa' });
    expect(buyerHome('/inicio')).toBe('/inicio');
    // Someone with a work account enters as a customer.
    expect(workDestination('/inicio', null)).toBe('/entrar?como=cliente&volver=%2Finicio');
  });

  it('has every icon of the installed app, with the size it says', () => {
    const file = (path: string) => readFileSync(join(__dirname, '../public', path));
    const manifest = JSON.parse(file('manifest-cliente.webmanifest').toString()) as {
      icons: { src: string; sizes: string; purpose: string }[];
      shortcuts: { icons: { src: string; sizes: string }[] }[];
    };
    expect(manifest.icons.map((icon) => icon.purpose)).toEqual(['any', 'any', 'maskable']);
    for (const { src, sizes } of [...manifest.icons, ...manifest.shortcuts.flatMap((shortcut) => shortcut.icons)]) {
      const png = file(src);
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
    }
  });

  it('forgets the choice when signing out', () => {
    expect(startChoiceCookie(null)).toContain('Max-Age=0');
    expect(startChoiceOf('wapsell_inicio=otro')).toBeNull();
  });
});
