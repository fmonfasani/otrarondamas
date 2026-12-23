import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { LoginForm } from '~/components/auth/LoginForm';
import { guardedClientAction } from '~/utils/connection';
import {
  commitApiSession,
  commitSession,
  getSession,
  isMfaStep,
  loginWithNestJS,
  TooManyAttempts,
  safeRedirectPath,
} from '~/services/auth.server';
import { deviceFrom } from '~/services/mfa.server';
import { buyerApi, buyerSignInCookie, type BuyerLogin } from '~/services/buyer-session.server';
import { buyerHome, returnPlaceCookie, workDestination } from '~/utils/entrada';

/** Where a buyer may be sent after signing in: their home or a store, nothing else. */
function buyerDestination(redirectTo: string | null) {
  // The App Cliente's start (their choice, or the two cards) unless they were going somewhere.
  return buyerHome(safeRedirectPath(redirectTo, '/inicio'));
}

/** The buyer is in, and goes on to where they were going. */
async function enterAsBuyer(request: Request, login: BuyerLogin) {
  const headers = new Headers({ 'Set-Cookie': await buyerSignInCookie(request, login) });
  const redirectTo = new URL(request.url).searchParams.get('redirectTo');
  // They go straight there: nothing is left waiting.
  if (redirectTo) headers.append('Set-Cookie', returnPlaceCookie(null));
  return redirect(buyerDestination(redirectTo), { headers });
}

export const meta: MetaFunction = () => [{ title: 'Ingresar · Wapsell' }];

export async function loader({ request }: LoaderFunctionArgs) {
  const session = await getSession(request.headers.get('Cookie'));
  const redirectTo = new URL(request.url).searchParams.get('redirectTo');
  if (session.get('jwt')) {
    // Already in with the work account and going to a customer place: enter as a customer, or the
    // place would send them back here.
    return redirect(redirectTo ? workDestination(redirectTo, null) : '/panel');
  }
  return data(
    {
      // Each one only once it is configured for this deployment.
      google: process.env.GOOGLE_LOGIN_ENABLED === '1',
      facebook: process.env.FACEBOOK_LOGIN_ENABLED === '1',
    },
    // For whoever goes on with Google, Facebook or a new account.
    redirectTo ? { headers: { 'Set-Cookie': returnPlaceCookie(redirectTo) } } : undefined,
  );
}

export async function action({ request, params }: ActionFunctionArgs) {
  const formData = await request.formData();
  const email = formData.get('email');
  const password = formData.get('password');
  const remember = formData.get('remember') === '1';

  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return data(
      {
        error: 'Completa tu correo y tu contraseña.',
        email: typeof email === 'string' ? email : '',
      },
      { status: 400 },
    );
  }

  try {
    const result = await loginWithNestJS(email, password, await deviceFrom(request));
    const lang = params.lang ?? 'es';
    const redirectTo = workDestination(new URL(request.url).searchParams.get('redirectTo'), request.headers.get('Cookie'));
    if (isMfaStep(result)) {
      // OR-B4-044: the password is right; the second factor comes next. The ticket stays on
      // the web server (session cookie), never in the page.
      const session = await getSession(request.headers.get('Cookie'));
      session.set('mfaTicket', result.ticket);
      session.set('mfaStep', result.mfa);
      session.set('mfaRemember', remember);
      session.set('mfaRedirect', redirectTo);
      session.unset('mfaEnroll');
      const next = result.mfa === 'activar' ? 'activar-mfa' : 'verificacion';
      return redirect(`/${lang}/auth/${next}`, {
        headers: { 'Set-Cookie': await commitSession(session) },
      });
    }
    return redirect(redirectTo, {
      headers: { 'Set-Cookie': await commitApiSession(request, result, remember) },
    });
  } catch (error) {
    // D-IAM-01: too many attempts on this account; no second try as a buyer, it would count too.
    if (error instanceof TooManyAttempts) {
      return data({ error: error.message, email }, { status: 429 });
    }
    if (error instanceof Response) {
      return data(
        { error: 'No pudimos conectarnos. Intenta de nuevo en unos minutos.', email },
        { status: 503 },
      );
    }
    // ADR-IDN-008: the same entry signs in the universal buyer.
    const buyer = await buyerApi<BuyerLogin>('/login', { method: 'POST', body: { email, password } });
    if (buyer.ok) return enterAsBuyer(request, buyer.data);
    return data({ error: 'El correo o la contraseña no son correctos.', email }, { status: 400 });
  }
}

/** A dropped connection while sending becomes a message and one automatic retry, never an error page. */
export const clientAction = guardedClientAction<typeof action>();

export default function LoginPage() {
  return (
    <AuthShell panel="compra">
      <LoginForm />
    </AuthShell>
  );
}
