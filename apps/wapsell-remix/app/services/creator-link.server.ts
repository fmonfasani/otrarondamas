import { createCookie, redirect } from 'react-router';
import { placeOf } from '~/utils/request-place';

/**
 * SSD-ATR-001 ATR-V07 — a creator's link, /tienda/:slug?ref=CODIGO. The code stays in this browser
 * for 7 days, apart for each store (D-ATR-07 A), and the last link opened is the one that counts.
 * It holds the code and when it was opened, nothing about the person; the API checks both.
 */
type OpenedLink = { codigo: string; vistoAt: string };

/** What the checkout tells the API about who recommended the store. */
export type CreatorCode =
  | { codigoAtribucion: string; codigoVia: 'LINK'; linkVistoAt: string }
  | { codigoAtribucion: string; codigoVia: 'CODIGO_CHECKOUT' };

const DAYS = 7;
const cookieOf = (slug: string) =>
  createCookie(`wapsell_ref_${slug.replace(/[^\w-]/g, '')}`, {
    httpOnly: true,
    maxAge: 60 * 60 * 24 * DAYS,
    path: '/',
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });

const normalize = (raw: FormDataEntryValue | null) => (typeof raw === 'string' ? raw.trim().toUpperCase() : '');

/** With `?ref=`: keeps the code and goes to the same address without it. Null without one. */
export async function openCreatorLink(request: Request, slug: string, now = new Date()): Promise<Response | null> {
  const place = new URL(placeOf(request), request.url);
  if (!place.searchParams.has('ref')) return null;
  const codigo = normalize(place.searchParams.get('ref'));
  place.searchParams.delete('ref');
  const headers = new Headers({ 'Cache-Control': 'private, no-store' });
  if (/^[A-Z0-9]{3,20}$/.test(codigo)) {
    headers.set('Set-Cookie', await cookieOf(slug).serialize({ codigo, vistoAt: now.toISOString() } satisfies OpenedLink));
  }
  return redirect(`${place.pathname}${place.search}`, { headers });
}

/** The code of the last link opened for this store, if it is still kept. */
export async function savedCreatorCode(request: Request, slug: string): Promise<OpenedLink | null> {
  const saved: unknown = await cookieOf(slug).parse(request.headers.get('Cookie'));
  if (!saved || typeof saved !== 'object') return null;
  const { codigo, vistoAt } = saved as Partial<OpenedLink>;
  return typeof codigo === 'string' && typeof vistoAt === 'string' && !Number.isNaN(Date.parse(vistoAt)) ? { codigo, vistoAt } : null;
}

/** What the checkout sends: the link's code left as it came, or the one the customer typed (BR-ATR-003). */
export async function creatorCodeFrom(request: Request, slug: string, typed: FormDataEntryValue | null): Promise<CreatorCode | null> {
  const codigoAtribucion = normalize(typed).slice(0, 20);
  if (!codigoAtribucion) return null;
  const link = await savedCreatorCode(request, slug);
  return link?.codigo === codigoAtribucion
    ? { codigoAtribucion, codigoVia: 'LINK', linkVistoAt: link.vistoAt }
    : { codigoAtribucion, codigoVia: 'CODIGO_CHECKOUT' };
}
