/**
 * SSD-IAM-003 (Owner 2026-12-28) — one app, one session: Wapsell Negocios lives on its own site
 * (BUSINESS_WEB_URL, e.g. https://negocios.wapsell.com) and Wapsell, the customers' app, on the
 * usual one. Links for the team (panel, invitations, their password, Google, MercadoPago) go to
 * the business site; links for customers stay where they were.
 *
 * Without BUSINESS_WEB_URL nothing changes: the team's links keep the site they had
 * (BR-IAM3-008). Like FRONTEND_URL, it comes from the deployment, never from a request.
 */
/** The address without the slashes at its end (no regular expression: nothing to backtrack). */
export function withoutTrailingSlashes(address: string): string {
  let end = address.length;
  while (end > 0 && address[end - 1] === '/') end -= 1;
  return address.slice(0, end);
}

/** The customers' app, for links in e-mails. */
export const customerWebUrl = () =>
  withoutTrailingSlashes(
    process.env.WEB_APP_URL || process.env.FRONTEND_URL || 'https://app.wapsell.com',
  );

/** Whether Wapsell Negocios already has its own site (SSD-IAM-003). */
export const separatedSites = () => (process.env.BUSINESS_WEB_URL ?? '').trim() !== '';

export function businessWebUrl(fallback: string): string {
  const configured = (process.env.BUSINESS_WEB_URL ?? '').trim();
  if (!configured) return withoutTrailingSlashes(fallback);
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new Error('BUSINESS_WEB_URL no es una dirección válida');
  }
  if (url.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
    throw new Error('BUSINESS_WEB_URL tiene que ser https');
  }
  return url.origin;
}
