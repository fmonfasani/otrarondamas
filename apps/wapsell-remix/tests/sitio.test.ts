import { afterEach, describe, expect, it } from 'vitest';
import { onSite, separated, sitioOf } from '../app/services/sitio.server';

// SSD-IAM-003 — which app a request is for, by the site it came to.
describe('sitio', () => {
  afterEach(() => {
    delete process.env.BUSINESS_SITE_URL;
    delete process.env.CUSTOMER_SITE_URL;
  });

  it('is a single site, the customers one, until Wapsell Negocios has its own', () => {
    expect(separated()).toBe(false);
    expect(sitioOf(new Request('https://app.wapsell.com/panel'))).toBe('clientes');
    expect(onSite('negocios', '/panel')).toBe('/panel');
  });

  it('tells the two apps apart by host once configured', () => {
    process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com/';
    expect(separated()).toBe(true);
    expect(sitioOf(new Request('https://negocios.wapsell.com/panel'))).toBe('negocios');
    expect(sitioOf(new Request('https://NEGOCIOS.wapsell.com/panel'))).toBe('negocios');
    expect(sitioOf(new Request('https://app.wapsell.com/panel'))).toBe('clientes');
    // Another host is never taken for the business site.
    expect(sitioOf(new Request('https://negocios.wapsell.com.evil.test/panel'))).toBe('clientes');
  });

  it('builds the same path on the other site', () => {
    process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com';
    expect(onSite('negocios', '/panel/mensajes?c=1')).toBe('https://negocios.wapsell.com/panel/mensajes?c=1');
    expect(onSite('clientes', '/explorar')).toBe('https://app.wapsell.com/explorar');
    process.env.CUSTOMER_SITE_URL = 'https://clientes.example.test';
    expect(onSite('clientes', '/explorar')).toBe('https://clientes.example.test/explorar');
  });

  it('ignores a broken setting instead of splitting the site', () => {
    process.env.BUSINESS_SITE_URL = 'no es una url';
    expect(separated()).toBe(false);
  });
});
