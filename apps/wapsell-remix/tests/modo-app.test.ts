import { describe, expect, it } from 'vitest';
import { appCookie, appHome, fromApp } from '../app/services/modo-app.server';

// The Android apps open the site with ?source=android; the site remembers it in a cookie.
describe('modo app', () => {
  it('knows the app by its start address, and later by the cookie', () => {
    expect(fromApp(new Request('https://app.wapsell.com/inicio?source=android'))).toBe(true);
    const later = new Request('https://app.wapsell.com/cuenta', {
      headers: { Cookie: 'otra=1; __wapsell_app=android' },
    });
    expect(fromApp(later)).toBe(true);
  });

  it('a browser is not the app', () => {
    expect(fromApp(new Request('https://app.wapsell.com/'))).toBe(false);
    expect(fromApp(new Request('https://app.wapsell.com/?source=web'))).toBe(false);
    const other = new Request('https://app.wapsell.com/', { headers: { Cookie: 'x__wapsell_app=android' } });
    expect(fromApp(other)).toBe(false);
  });

  it('sets the cookie once, only for its own host and never readable by scripts', () => {
    const first = appCookie(new Request('https://app.wapsell.com/inicio?source=android'));
    expect(first).toMatch(/^__wapsell_app=android; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax/);
    expect(first).not.toMatch(/Domain=/i);
    const again = new Request('https://app.wapsell.com/inicio?source=android', {
      headers: { Cookie: '__wapsell_app=android' },
    });
    expect(appCookie(again)).toBeNull();
    expect(appCookie(new Request('https://app.wapsell.com/inicio'))).toBeNull();
  });

  it("each app's home", () => {
    expect(appHome('clientes')).toBe('/inicio');
    expect(appHome('negocios')).toBe('/panel');
  });
});
