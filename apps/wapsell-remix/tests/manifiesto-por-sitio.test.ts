import { afterEach, describe, expect, it } from 'vitest';
import { appOf, loader } from '../app/root';

// SSD-IAM-003 PR 3 — the installable app is chosen by the site once each app has its own.
describe('the installable app of each page', () => {
  afterEach(() => {
    delete process.env.BUSINESS_SITE_URL;
  });
  const site = (url: string) =>
    loader({ request: new Request(url), params: {}, context: {} } as unknown as Parameters<typeof loader>[0]).sitio;

  it('on Wapsell Negocios is always Wapsell Negocios, also on its sign-in', () => {
    expect(appOf('/es/auth/login', 'negocios')).toMatchObject({ manifest: '/manifest.webmanifest', title: 'Wapsell Negocios' });
    expect(appOf('/privacidad', 'negocios').title).toBe('Wapsell Negocios');
  });

  it('on Wapsell is always Wapsell', () => {
    expect(appOf('/es/auth/login', 'clientes')).toMatchObject({ manifest: '/manifest-cliente.webmanifest', title: 'Wapsell' });
  });

  it('with a single site, the page says which one', () => {
    expect(appOf('/panel/caja', null).title).toBe('Wapsell Negocios');
    expect(appOf('/es/auth/login', null).title).toBe('Wapsell');
  });

  it('knows its site from the address', () => {
    expect(site('https://negocios.wapsell.com/es/auth/login')).toBeNull();
    process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com';
    expect(site('https://negocios.wapsell.com/es/auth/login')).toBe('negocios');
    expect(site('https://app.wapsell.com/es/auth/login')).toBe('clientes');
  });
});
