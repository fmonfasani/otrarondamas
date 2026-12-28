import { afterEach, describe, expect, it } from 'vitest';
import {
  onSite,
  separated,
  siteOfPage,
  sitioOf,
  wrongSiteRedirect,
} from '../app/services/sitio.server';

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
    expect(onSite('negocios', '/panel/mensajes?c=1')).toBe(
      'https://negocios.wapsell.com/panel/mensajes?c=1',
    );
    expect(onSite('clientes', '/explorar')).toBe('https://app.wapsell.com/explorar');
    process.env.CUSTOMER_SITE_URL = 'https://clientes.example.test';
    expect(onSite('clientes', '/explorar')).toBe('https://clientes.example.test/explorar');
  });

  it('ignores a broken setting instead of splitting the site', () => {
    process.env.BUSINESS_SITE_URL = 'no es una url';
    expect(separated()).toBe(false);
  });

  // BR-IAM3-004: each page lives on its own app's site.
  it('knows which app each page belongs to', () => {
    for (const page of [
      '/panel',
      '/panel/mensajes.data',
      '/es/platform-admin/reportes',
      '/auth/google/callback',
      '/vender',
      '/entrar',
      '/es/auth/activar',
      '/es/auth/verificacion',
    ]) {
      expect([page, siteOfPage(page)]).toEqual([page, 'negocios']);
    }
    for (const page of [
      '/inicio',
      '/explorar',
      '/tienda/otra-ronda-mas/chat',
      '/chats',
      '/registro',
      '/registro/google',
      '/@lucia',
      '/compras.data',
    ]) {
      expect([page, siteOfPage(page)]).toEqual([page, 'clientes']);
    }
    for (const page of [
      '/',
      '/_root.data',
      '/es/auth/login',
      '/es/auth/recuperar',
      '/es/auth/nueva-contrasena',
      '/logout',
      '/privacidad',
      '/.well-known/assetlinks.json',
      '/api/health',
      '/sw.js',
      '/manifest-cliente.webmanifest',
      '/cuenta/eliminar',
    ]) {
      expect([page, siteOfPage(page)]).toEqual([page, null]);
    }
    // A look-alike is not the panel.
    expect(siteOfPage('/panelito')).toBe('clientes');
  });

  it('sends a page asked on the other site to its own, keeping the path and query', () => {
    expect(wrongSiteRedirect(new Request('https://app.wapsell.com/panel'))).toBeNull();
    process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com';
    expect(wrongSiteRedirect(new Request('https://app.wapsell.com/panel/mensajes?c=1'))).toBe(
      'https://negocios.wapsell.com/panel/mensajes?c=1',
    );
    expect(
      wrongSiteRedirect(new Request('https://negocios.wapsell.com/tienda/x/chat.data?y=2')),
    ).toBe('https://app.wapsell.com/tienda/x/chat?y=2');
    expect(wrongSiteRedirect(new Request('https://negocios.wapsell.com/panel'))).toBeNull();
    expect(wrongSiteRedirect(new Request('https://app.wapsell.com/explorar'))).toBeNull();
    expect(wrongSiteRedirect(new Request('https://negocios.wapsell.com/es/auth/login'))).toBeNull();
  });
});
