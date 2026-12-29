import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  onPlatformSite,
  platformDestination,
  platformSite,
  sitioOf,
  wrongSiteRedirect,
} from '../app/services/sitio.server';

// Owner, 2026-12-29: Wapsell's console lives only on platform.wapsell.com, and that site serves
// only the console and its sign-in (nginx lets in only the computers with Wapsell's certificate).
const at = (url: string) => wrongSiteRedirect(new Request(url));

describe('the console on its own site', () => {
  beforeEach(() => {
    process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com';
    process.env.PLATFORM_SITE_URL = 'https://platform.wapsell.com';
  });
  afterEach(() => {
    delete process.env.BUSINESS_SITE_URL;
    delete process.env.PLATFORM_SITE_URL;
  });

  it('is off until both sites are set up', () => {
    delete process.env.PLATFORM_SITE_URL;
    expect(platformSite()).toBeNull();
    expect(at('https://negocios.wapsell.com/es/platform-admin')).toBeNull();
    process.env.PLATFORM_SITE_URL = 'https://platform.wapsell.com';
    delete process.env.BUSINESS_SITE_URL;
    expect(platformSite()).toBeNull();
  });

  it('tells its host apart, and signs the team in as Wapsell Negocios does', () => {
    expect(onPlatformSite(new Request('https://platform.wapsell.com/es/platform-admin'))).toBe(
      true,
    );
    expect(onPlatformSite(new Request('https://negocios.wapsell.com/es/platform-admin'))).toBe(
      false,
    );
    expect(onPlatformSite(new Request('https://platform.wapsell.com.evil.test/'))).toBe(false);
    expect(sitioOf(new Request('https://platform.wapsell.com/es/auth/login'))).toBe('negocios');
  });

  it('sends the console from any other site to its own, keeping the path', () => {
    expect(at('https://negocios.wapsell.com/es/platform-admin/negocios?q=1')).toBe(
      'https://platform.wapsell.com/es/platform-admin/negocios?q=1',
    );
    expect(at('https://app.wapsell.com/es/platform-admin')).toBe(
      'https://platform.wapsell.com/es/platform-admin',
    );
    expect(at('https://negocios.wapsell.com/es/platform-admin/negocios.data')).toBe(
      'https://platform.wapsell.com/es/platform-admin/negocios',
    );
  });

  it('serves the console, its sign-in steps and the shared files on its site', () => {
    for (const path of [
      '/es/platform-admin',
      '/es/platform-admin/correo',
      '/es/auth/login',
      '/es/auth/verificacion',
      '/es/auth/activar-mfa',
      '/es/auth/recuperar',
      '/logout',
      '/design-tokens.css',
      '/assets/app.js',
    ]) {
      expect(at(`https://platform.wapsell.com${path}`)).toBeNull();
    }
  });

  it('opens the console at its start', () => {
    expect(at('https://platform.wapsell.com/')).toBe('/es/platform-admin');
    expect(at('https://platform.wapsell.com/es')).toBe('/es/platform-admin');
  });

  it('sends everything else on its site to where it belongs', () => {
    expect(at('https://platform.wapsell.com/panel')).toBe('https://negocios.wapsell.com/panel');
    expect(at('https://platform.wapsell.com/es/auth/register')).toBe(
      'https://negocios.wapsell.com/es/auth/register',
    );
    expect(at('https://platform.wapsell.com/explorar')).toBe('https://app.wapsell.com/explorar');
  });

  it('leaves the two other sites as they were', () => {
    expect(at('https://negocios.wapsell.com/panel')).toBeNull();
    expect(at('https://app.wapsell.com/explorar')).toBeNull();
    expect(at('https://app.wapsell.com/panel')).toBe('https://negocios.wapsell.com/panel');
  });

  it('after signing in there, goes to the console page asked for, else its start', () => {
    expect(platformDestination('/es/platform-admin/correo', 'es')).toBe(
      '/es/platform-admin/correo',
    );
    expect(platformDestination('/panel', 'es')).toBe('/es/platform-admin');
    expect(platformDestination('//evil.test/es/platform-admin', 'es')).toBe('/es/platform-admin');
    expect(platformDestination(null, 'en')).toBe('/en/platform-admin');
  });
});
