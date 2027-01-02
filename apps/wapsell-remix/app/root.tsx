import type { LinksFunction, LoaderFunctionArgs, MiddlewareFunction } from "react-router";
import { mergeRouteHeaders } from "./utils/route-headers.server";
import { separated, sitioOf, wrongSiteRedirect, type Sitio } from "./services/sitio.server";
import { appCookie, appHome, fromApp } from "./services/modo-app.server";
import { branchChoice, withBranchChoice } from "./services/branch.server";
import { Links, Meta, Outlet, Scripts, ScrollRestoration, redirect, useLocation, useRouteLoaderData } from "react-router";
import { useEffect } from "react";
import interLatin from "./fonts/inter-latin.woff2";
import styles from "./app.css?url";
import wapsellStyles from "./styles/wapsell.css?url";
import chatStyles from "./styles/chat.css?url";
import { PhotoAdjustFilters } from '~/components/PhotoAdjustFilters';

export const headers = mergeRouteHeaders;

/**
 * SSD-IAM-003 (Owner 2026-12-28): one app, one session. Every page and data request is checked here,
 * so a page of Wapsell Negocios never opens on Wapsell's site, nor the other way. Without
 * BUSINESS_SITE_URL there is a single site and this lets everything through.
 */
export const middleware: MiddlewareFunction<Response>[] = [
  ({ request }, next) => {
    const elsewhere = wrongSiteRedirect(request);
    if (elsewhere) throw redirect(elsewhere);
    return next();
  },
  // SSD-SUC-001: the branch chosen in the panel goes with every call to the API of this request.
  async ({ request }, next) => withBranchChoice(await branchChoice(request), () => next()),
  // Inside the Android apps the public landing is not shown: «/» is the app's own home.
  async ({ request }, next) => {
    const cookie = appCookie(request);
    const path = new URL(request.url).pathname.replace(/\.data$/, "");
    if ((path === "/" || path === "/_root") && fromApp(request)) {
      const headers = cookie ? { "Set-Cookie": cookie } : undefined;
      throw redirect(appHome(sitioOf(request)), { headers });
    }
    const response = await next();
    if (cookie) response.headers.append("Set-Cookie", cookie);
    return response;
  },
];

export const links: LinksFunction = () => [
  // Asked for right away: the styles that name it (app.css) take longer to arrive.
  { rel: "preload", as: "font", type: "font/woff2", href: interLatin, crossOrigin: "anonymous" },
  { rel: "stylesheet", href: styles },
  { rel: "stylesheet", href: wapsellStyles },
  // DSM-WAPSELL-001: the published design tokens, right after the bundled ones (values only).
  { rel: "stylesheet", href: "/design-tokens.css" },
  // Paquete 2: the chat's one look, for the store and the panel.
  { rel: "stylesheet", href: chatStyles },
];

/**
 * Login por rol (Owner, 2026-11-26): two installable apps from the same site. «Wapsell Negocios»
 * (the panel; keeps the original manifest, so installs already made stay the same) and «Wapsell»
 * (the customer: stores and their purchases, blue icon). Icons are kept by the service worker under
 * their name, so a new drawing needs a new file name.
 */
export function appOf(pathname: string, sitio: Sitio | null) {
  // SSD-IAM-003 PR 3: with a site per app, the site says which app it is (also on its sign-in and
  // shared pages); with a single site, the page does.
  const business = sitio ? sitio === "negocios" : pathname.startsWith("/panel");
  return business
    ? { manifest: "/manifest.webmanifest", icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png", title: "Wapsell Negocios" }
    : { manifest: "/manifest-cliente.webmanifest", icon: "/icons/cliente-azul-192.png", apple: "/icons/cliente-azul-apple-touch-icon.png", title: "Wapsell" };
}

/** Which app's site this is, or null with a single site; and whether an Android app opened it. */
export function loader({ request }: LoaderFunctionArgs) {
  return { sitio: separated() ? sitioOf(request) : null, android: fromApp(request) };
}

/** The site does not change while browsing it. */
export const shouldRevalidate = () => false;

/** Registers the service worker that makes Wapsell installable (production only; see public/sw.js). */
function useServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Not installable in this browser; the site works the same.
    });
  }, []);
}

export default function App() {
  useServiceWorker();
  const sitio = useRouteLoaderData<typeof loader>("root")?.sitio ?? null;
  const app = appOf(useLocation().pathname, sitio);
  return (
    <html lang="es">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="theme-color" content="#faf9f5" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content={app.title} />
        <link rel="manifest" href={app.manifest} />
        <link rel="icon" type="image/png" sizes="192x192" href={app.icon} />
        <link rel="apple-touch-icon" href={app.apple} />
        <Meta />
        <Links />
      </head>
      <body>
        <Outlet />
        {/* SSD-CAT-FOTO-001: the warmth of the adjusted product photos. */}
        <PhotoAdjustFilters />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}
