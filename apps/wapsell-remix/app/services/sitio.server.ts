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
export const customerSite = () => originOf(process.env.CUSTOMER_SITE_URL) ?? 'https://app.wapsell.com';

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
