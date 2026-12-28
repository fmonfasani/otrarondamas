import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
  useLoaderData,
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
import { buyerHome, isCustomerPlace, returnPlaceCookie, workDestination } from '~/utils/entrada';
import { separated, sitioOf, type Sitio } from '~/services/sitio.server';
import { fromApp } from '~/services/modo-app.server';

/** SSD-IAM-003: once the two apps have their own sites, this page signs in only this site's app. */
const siteOf = (request: Request): Sitio | null => (separated() ? sitioOf(request) : null);

/** Wrong email or password, with where the other kind of account goes in (BR-IAM3-002/003). */
const WRONG: Record<Sitio | 'ambas', string> = {
  ambas: 'El correo o la contraseña no son correctos.',
  negocios:
    'El correo o la contraseña no son correctos. Si comprás en tiendas, entrá en la app Wapsell.',
  clientes:
    'El correo o la contraseña no son correctos. Si atendés un negocio, entrá en Wapsell Negocios.',
};

/** Where the team goes in on Wapsell Negocios' site: where they were going there, else the panel. */
function teamDestination(redirectTo: string | null) {
  const place = safeRedirectPath(redirectTo, '/panel');
  return isCustomerPlace(place) ? '/panel' : place;
}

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
  const sitio = siteOf(request);
  // On Wapsell's site a work session is no session at all (BR-IAM3-003).
  if (sitio === 'negocios' && session.get('jwt')) return redirect(teamDestination(redirectTo));
  if (sitio === null && session.get('jwt')) {
    // Already in with the work account and going to a customer place: enter as a customer, or the
    // place would send them back here.
    return redirect(redirectTo ? workDestination(redirectTo, null) : '/panel');
  }
  return data(
    {
      // Each one only once it is configured for this deployment.
      google: process.env.GOOGLE_LOGIN_ENABLED === '1',
      // Facebook signs in buyers only: never on Wapsell Negocios' site.
      facebook: process.env.FACEBOOK_LOGIN_ENABLED === '1' && sitio !== 'negocios',
      sitio,
      // Inside the Android apps there is no «Volver a Wapsell» (the public landing).
      app: fromApp(request),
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

  const sitio = siteOf(request);
  // BR-IAM3-003: Wapsell's site signs in buyers only; a work account is not tried at all.
  if (sitio === 'clientes') return signInBuyerOnly(request, email, password);

  try {
    const result = await loginWithNestJS(email, password, await deviceFrom(request));
    const lang = params.lang ?? 'es';
    const asked = new URL(request.url).searchParams.get('redirectTo');
    const redirectTo =
      sitio === 'negocios'
        ? teamDestination(asked)
        : workDestination(asked, request.headers.get('Cookie'));
    if (isMfaStep(result)) return toSecondFactor(request, result, lang, remember, redirectTo);
    return redirect(redirectTo, {
      headers: { 'Set-Cookie': await commitApiSession(request, result, remember) },
    });
  } catch (error) {
    return afterWorkRefused(request, error, sitio, email, password);
  }
}

/** OR-B4-044: the password is right; the second factor comes next. The ticket stays on the web
 * server (session cookie), never in the page. */
async function toSecondFactor(
  request: Request,
  step: { ticket: string; mfa: string },
  lang: string,
  remember: boolean,
  redirectTo: string,
) {
  const session = await getSession(request.headers.get('Cookie'));
  session.set('mfaTicket', step.ticket);
  session.set('mfaStep', step.mfa);
  session.set('mfaRemember', remember);
  session.set('mfaRedirect', redirectTo);
  session.unset('mfaEnroll');
  const next = step.mfa === 'activar' ? 'activar-mfa' : 'verificacion';
  return redirect(`/${lang}/auth/${next}`, {
    headers: { 'Set-Cookie': await commitSession(session) },
  });
}

/** The work account did not sign in: why, and on a single site, the buyer account instead. */
async function afterWorkRefused(
  request: Request,
  error: unknown,
  sitio: Sitio | null,
  email: string,
  password: string,
) {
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
  // BR-IAM3-002: Wapsell Negocios' site never opens a buyer session.
  if (sitio === 'negocios') return data({ error: WRONG.negocios, email }, { status: 400 });
  // ADR-IDN-008 (single site only): the same entry signs in the universal buyer.
  const buyer = await buyerApi<BuyerLogin>('/login', {
    method: 'POST',
    body: { email, password },
  });
  if (buyer.ok) return enterAsBuyer(request, buyer.data);
  return data({ error: WRONG.ambas, email }, { status: 400 });
}

/** Wapsell's site: the buyer account only (SSD-IAM-003). */
async function signInBuyerOnly(request: Request, email: string, password: string) {
  const buyer = await buyerApi<BuyerLogin>('/login', { method: 'POST', body: { email, password } });
  if (buyer.ok) return enterAsBuyer(request, buyer.data);
  // Too many attempts or no connection: the API's own words; a wrong pair: where else to go.
  if (buyer.status === 429 || buyer.status >= 500) {
    return data({ error: buyer.message, email }, { status: buyer.status === 429 ? 429 : 503 });
  }
  return data({ error: WRONG.clientes, email }, { status: 400 });
}

/** A dropped connection while sending becomes a message and one automatic retry, never an error page. */
export const clientAction = guardedClientAction<typeof action>();

export default function LoginPage() {
  const { app } = useLoaderData<typeof loader>();
  return (
    <AuthShell panel="compra" back={!app}>
      <LoginForm />
    </AuthShell>
  );
}
