import type { LoaderFunction } from 'react-router';
import { Outlet, redirect, useParams } from 'react-router';
import customerStyles from '../styles/customer.css?url';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export { ErrorBoundary } from './_customer';
export const headers = mergeRouteHeaders;
export const links = () => [{ rel: 'stylesheet', href: customerStyles }];

export const loader: LoaderFunction = async ({ params, url }) => {
  const validLocales = ['es', 'en'];
  // Any address of one word that no page has lands here, and there is nothing to show.
  if (url.pathname.split('/').filter(Boolean).length === 1) {
    if (validLocales.includes(params.lang as string)) return redirect('/');
    throw new Response(null, { status: 404 });
  }
  const locale = validLocales.includes(params.lang as string)
    ? params.lang
    : 'es';

  return { locale };
};

export default function LocaleLayout() {
  const { lang } = useParams();

  return (
    <div data-locale={lang}>
      <Outlet />
    </div>
  );
}
