import { redirect, type LoaderFunctionArgs } from 'react-router';
import { getBuyer } from '~/services/buyer-session.server';
import { signInCookie } from '~/services/customer-session.server';
import { openStoreAccount, withCookie } from '~/services/store-entry.server';
import { afterSignIn } from './_customer.tienda_.$slug_.cuenta';

/**
 * Enter a store with the universal buyer account — /tienda/:slug/cuenta/comprador (ADR-IDN-008).
 * The API links (or creates) this store's customer account for the buyer and returns the store
 * session, which goes to the store cookie. Without a buyer session: sign in first, and come back
 * here with the same `volver`.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const { pathname, search, searchParams } = new URL(request.url);
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(`/es/auth/login?redirectTo=${encodeURIComponent(pathname + search)}`);
  const login = await openStoreAccount(buyer, slug);
  if (!login) return redirect(`/tienda/${encodeURIComponent(slug)}/cuenta?error=comprador`);
  return redirect(afterSignIn(slug, searchParams.get('volver')), withCookie(await signInCookie(request, slug, login)));
}
