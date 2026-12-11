import { redirect, type LoaderFunctionArgs } from 'react-router';
import { confirmStoreEmail, signInCookie } from '~/services/customer-session.server';

/**
 * 7A — /tienda/:slug/cuenta/confirmar?token=… is the link of the confirmation email. The API
 * confirms the account and returns a session, which moves to the httpOnly cookie right away.
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const account = `/tienda/${encodeURIComponent(slug)}/cuenta`;
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (!token) return redirect(`${account}?error=confirmar`);
  const result = await confirmStoreEmail(slug, token);
  if (!result.ok) return redirect(`${account}?error=confirmar`);
  return redirect(`/tienda/${encodeURIComponent(slug)}`, {
    headers: { 'Set-Cookie': await signInCookie(request, slug, result) },
  });
}
