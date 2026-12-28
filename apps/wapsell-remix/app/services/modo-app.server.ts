import type { Sitio } from './sitio.server';

/**
 * The Android apps open the site with `?source=android` (apps/android/app/build.gradle,
 * start_url). The site remembers it in a cookie of its own host, so the pages that only make sense
 * in a browser (the public landing, «Volver a Wapsell») stay out of the apps.
 */
const COOKIE = '__wapsell_app';
const ONE_YEAR = 60 * 60 * 24 * 365;

const askedByApp = (request: Request) =>
  new URL(request.url).searchParams.get('source') === 'android';

const rememberedApp = (request: Request) =>
  (request.headers.get('Cookie') ?? '')
    .split(';')
    .some((pair) => pair.trim() === `${COOKIE}=android`);

/** The request comes from one of the Android apps. */
export function fromApp(request: Request): boolean {
  return askedByApp(request) || rememberedApp(request);
}

/** The cookie to set the first time an app opens the site; null when it is already set or not an app. */
export function appCookie(request: Request): string | null {
  if (!askedByApp(request) || rememberedApp(request)) return null;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE}=android; Path=/; Max-Age=${ONE_YEAR}; HttpOnly; SameSite=Lax${secure}`;
}

/** Where an app's «home» is: the panel in Wapsell Negocios, the stores in Wapsell. */
export const appHome = (sitio: Sitio) => (sitio === 'negocios' ? '/panel' : '/inicio');
