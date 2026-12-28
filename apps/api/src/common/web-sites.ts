/**
 * SSD-IAM-003 (Owner 2026-12-28) — one app, one session: Wapsell Negocios lives on its own site
 * (BUSINESS_WEB_URL, e.g. https://negocios.wapsell.com) and Wapsell, the customers' app, on the
 * usual one. Links for the team (panel, invitations, their password, Google, MercadoPago) go to
 * the business site; links for customers stay where they were.
 *
 * Without BUSINESS_WEB_URL nothing changes: the team's links keep the site they had
 * (BR-IAM3-008). Like FRONTEND_URL, it comes from the deployment, never from a request.
 */
export function businessWebUrl(fallback: string): string {
  const configured = (process.env.BUSINESS_WEB_URL ?? '').trim();
  if (!configured) return fallback.replace(/\/+$/, '');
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
