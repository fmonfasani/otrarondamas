import { redirect, type LoaderFunctionArgs } from 'react-router';
import { enterWithToken, outsideSignIn } from '~/services/outside-signin.server';

const google = outsideSignIn('google');

/**
 * «Continuar con Google» for the universal buyer — /registro/google (ADR-IDN-008).
 *   no token  → hand the browser to the API (/auth/comprador/google), which talks to Google.
 *   ?token=…  → the API is back with a buyer session: it moves to the httpOnly cookie.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = new URL(request.url).searchParams.get('token');
  if (token) return google.receive(request, (headers) => enterWithToken(request, token, headers));
  return process.env.GOOGLE_LOGIN_ENABLED === '1' ? google.start() : redirect('/registro');
}
