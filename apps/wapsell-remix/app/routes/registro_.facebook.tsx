import { redirect, type LoaderFunctionArgs } from 'react-router';
import { buyerApi } from '~/services/buyer-session.server';
import {
  enterWithToken,
  facebookPendingCookie,
  outsideSignIn,
  type FacebookPending,
} from '~/services/outside-signin.server';

const facebook = outsideSignIn('facebook');

/**
 * «Continuar con Facebook» for the universal buyer — /registro/facebook (OR-B4-061).
 *   nothing   → hand the browser to the API (/auth/comprador/facebook), which talks to Facebook.
 *   ?token=…  → this Facebook already has an account: its session moves to the httpOnly cookie.
 *   ?alta=…   → the first time: the API sends a code to the email and the next screen asks for it.
 * It works by its address even while the button is hidden, so Meta's review can try it.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const params = new URL(request.url).searchParams;
  const token = params.get('token');
  const alta = params.get('alta');
  if (token) return facebook.receive(request, (headers) => enterWithToken(request, token, headers));
  if (!alta) return facebook.start();
  return facebook.receive(request, async (headers) => {
    const sent = await buyerApi<FacebookPending>('/facebook/codigo', { method: 'POST', body: { alta } });
    // Without an email from Facebook, or if it could not be sent, the screen asks for one.
    const pending = sent.ok ? sent.data : { alta, nombre: '', email: null };
    headers.append('Set-Cookie', await facebookPendingCookie(pending));
    return redirect('/registro/facebook/codigo', { headers });
  });
}
