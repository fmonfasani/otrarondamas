import { redirect, type LoaderFunctionArgs } from 'react-router';
import {
  commitSession,
  getCurrentUser,
  getSession,
} from '~/services/auth.server';
import { REMEMBER_ME_MAX_AGE } from '~/constants/auth';
import { returnPlaceCookie, returnPlaceOf, workDestination } from '~/utils/entrada';

/**
 * Where the API sends the browser back after Google:
 *   ?token=…                   a session (accounts without a second factor)
 *   ?mfa=verificar|activar&ticket=…   OR-B4-044: the second step is still missing
 * The values leave the address right away: the session lives in the httpOnly cookie. It opens the
 * panel: the work key never opens a customer place (SSD-IAM-003 PR 3), so a place left waiting
 * (OR-B4-063) is forgotten.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const fail = redirect('/es/auth/login?error=google');
  const session = await getSession(request.headers.get('Cookie'));
  const place = returnPlaceOf(request.headers.get('Cookie'));
  const next = workDestination(place);

  const mfa = url.searchParams.get('mfa');
  const ticket = url.searchParams.get('ticket');
  if ((mfa === 'verificar' || mfa === 'activar') && ticket) {
    session.unset('jwt');
    session.set('mfaTicket', ticket);
    session.set('mfaStep', mfa);
    session.set('mfaRemember', true);
    session.set('mfaRedirect', next);
    session.unset('mfaEnroll');
    return redirect(`/es/auth/${mfa === 'activar' ? 'activar-mfa' : 'verificacion'}`, {
      headers: leaving(await commitSession(session)),
    });
  }

  const token = url.searchParams.get('token');
  if (!token) return fail;
  const user = await getCurrentUser(token);
  if (!user) return fail;
  session.set('jwt', token);
  session.set('userId', user.id);
  session.set('businessId', user.businessId);
  return redirect(next, { headers: leaving(await commitSession(session, { maxAge: REMEMBER_ME_MAX_AGE })) });
}

/** The session, and nothing left waiting: the place goes in the address or in the session. */
function leaving(session: string) {
  const headers = new Headers({ 'Set-Cookie': session });
  headers.append('Set-Cookie', returnPlaceCookie(null));
  return headers;
}
