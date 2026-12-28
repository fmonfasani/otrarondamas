/**
 * SSD-IAM-003 (Owner 2026-12-28) — one app, one session. Wapsell Negocios lives on its own site
 * (BUSINESS_SITE_URL, e.g. https://negocios.wapsell.com) and Wapsell, the customers' app, on
 * CUSTOMER_SITE_URL (https://app.wapsell.com). Cookies belong to the host, so a session opened
 * on one site never reaches the other.
 *
 * Without BUSINESS_SITE_URL there is a single site and nothing changes (BR-IAM3-008).
 */
export type Sitio = 'negocios' | 'clientes';

const originOf = (value: string | undefined): string | null => {
  const text = (value ?? '').trim();
  if (!text) return null;
  try {
    return new URL(text).origin;
  } catch {
    return null;
  }
};

/** Wapsell Negocios' site, or null while it is not set up. */
export const businessSite = () => originOf(process.env.BUSINESS_SITE_URL);

/** Wapsell's (customers) site. */
export const customerSite = () =>
  originOf(process.env.CUSTOMER_SITE_URL) ?? 'https://app.wapsell.com';

/** Whether the two apps already have their own sites. */
export const separated = () => businessSite() !== null;

/**
 * The host this request came to. Behind nginx (`proxy_set_header Host $host`) the request's own
 * address carries it; X-Forwarded-Host is read only when the request address has none.
 */
function hostOf(request: Request): string {
  const own = new URL(request.url).host;
  if (own) return own.toLowerCase();
  return (request.headers.get('X-Forwarded-Host') ?? '').split(',')[0].trim().toLowerCase();
}

/** Which app this request is for. With a single site, it is the customers' one. */
export function sitioOf(request: Request): Sitio {
  const business = businessSite();
  if (!business) return 'clientes';
  return hostOf(request) === new URL(business).host ? 'negocios' : 'clientes';
}

/** The same path on the other app's site (for a link that landed on the wrong one). */
export function onSite(sitio: Sitio, path: string): string {
  const base = sitio === 'negocios' ? businessSite() : customerSite();
  return base ? new URL(path, base).toString() : path;
}

/** Pages of Wapsell Negocios: the panel, Wapsell's console, the team's sign-in steps, opening a business. */
const BUSINESS_PATHS = [
  /^\/panel(?:\/|$)/,
  /^\/[a-z]{2}\/platform-admin(?:\/|$)/,
  /^\/[a-z]{2}\/dashboard(?:\/|$)/,
  /^\/[a-z]{2}\/auth\/(?:activar|activar-mfa|verificacion|register)\/?$/,
  /^\/auth\/google(?:\/|$)/,
  /^\/vender(?:\/|$)/,
  /^\/entrar(?:\/|$)/,
];

/** Pages both sites serve; each one answers for its own app (sign-in, password, legal, files). */
const SHARED_PATHS = [
  /^\/$/,
  /^\/_root$/,
  /^\/[a-z]{2}\/?$/,
  /^\/[a-z]{2}\/auth(?:\/(?:login|recuperar|nueva-contrasena))?\/?$/,
  /^\/logout\/?$/,
  /^\/(?:privacidad|terminos)\/?$/,
  /^\/cuenta\/(?:eliminar|eliminada)\/?$/,
  /^\/instagram\/borrado\/?$/,
  /^\/\.well-known\//,
  /^\/api\//,
  /^\/design-tokens\.css$/,
  /^\/(?:assets|brand|icons|landing|locales|map)\//,
  /^\/(?:sw\.js|offline\.html|manifest(?:-cliente)?\.webmanifest|favicon\.ico|robots\.txt)$/,
];

/** The page's path without the `.data` ending of React Router's data requests. */
function pageOf(pathname: string): string {
  return pathname.endsWith('.data') ? pathname.slice(0, -'.data'.length) : pathname;
}

/** Which app a page belongs to; null when both sites serve it. Everything else is the customers'. */
export function siteOfPage(pathname: string): Sitio | null {
  const page = pageOf(pathname);
  if (SHARED_PATHS.some((path) => path.test(page))) return null;
  return BUSINESS_PATHS.some((path) => path.test(page)) ? 'negocios' : 'clientes';
}

/**
 * BR-IAM3-004: a page of one app asked on the other app's site goes to its own site, without any
 * session (cookies are per host). Null when it is on the right one, or with a single site.
 */
export function wrongSiteRedirect(request: Request): string | null {
  if (!separated()) return null;
  const url = new URL(request.url);
  const owner = siteOfPage(url.pathname);
  if (!owner || owner === sitioOf(request)) return null;
  return onSite(owner, pageOf(url.pathname) + url.search);
}
