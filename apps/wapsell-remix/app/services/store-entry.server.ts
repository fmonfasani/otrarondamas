import { redirect } from 'react-router';
import { placeOf } from '~/utils/request-place';
import { buyerApi, buyerSignOutCookie, getBuyer, type Buyer } from './buyer-session.server';
import { getStoreCustomer, signInCookie, signOutCookie, type StoreCustomer } from './customer-session.server';

type StoreLogin = { accessToken: string; cliente: { nombre: string; email: string } };

/**
 * The buyer's account in a store (ADR-IDN-008). The store hears of the buyer the first time, so
 * that takes their «Continuar»; `onlyIfCustomer` opens it just where the store already knows them.
 */
export async function openStoreAccount(buyer: Buyer, slug: string, onlyIfCustomer = false): Promise<StoreLogin | null> {
  const opened = await buyerApi<StoreLogin>(`/negocio/${encodeURIComponent(slug)}`, {
    method: 'POST',
    jwt: buyer.jwt,
    body: onlyIfCustomer ? { existente: true } : undefined,
  });
  return opened.ok ? opened.data : null;
}

/**
 * Who is looking at a store (OR-B4-063). The browser holds the session of one store at a time: a
 * buyer who already is a customer here comes in by themselves, and `cookie` carries that session,
 * to go in the answer. `buyer` is whoever has a Wapsell account and is not a customer here yet.
 * With `?error=` in the address nobody comes in: the last try failed, and it would go in circles.
 */
export async function whoIsIn(
  request: Request,
  slug: string,
): Promise<{ customer: StoreCustomer | null; buyer: Buyer | null; cookie: string | null }> {
  const customer = await getStoreCustomer(request, slug);
  if (customer) return { customer, buyer: null, cookie: null };
  const buyer = await getBuyer(request);
  const failed = new URL(request.url).searchParams.has('error');
  const login = buyer && !failed ? await openStoreAccount(buyer, slug, true) : null;
  if (!login) return { customer: null, buyer, cookie: null };
  return {
    customer: { jwt: login.accessToken, ...login.cliente },
    buyer: null,
    cookie: await signInCookie(request, slug, login),
  };
}

/** The session ended: out with it, and this same address asks to sign in. */
export async function signInAgain(request: Request) {
  const headers = new Headers({ 'Set-Cookie': await buyerSignOutCookie(request) });
  headers.append('Set-Cookie', await signOutCookie(request));
  return redirect(placeOf(request), { headers });
}

/** The answer's headers when a session was opened just now. */
export const withCookie = (cookie: string | null) => (cookie ? { headers: { 'Set-Cookie': cookie } } : undefined);
