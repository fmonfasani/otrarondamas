import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { buyerApi, buyerSignInCookie, type BuyerLogin } from '~/services/buyer-session.server';
import { sixDigits } from '~/services/mfa.server';
import { facebookPendingCookie, readFacebookPending, type FacebookPending } from '~/services/outside-signin.server';

export const meta: MetaFunction = () => [{ title: 'Confirmá tu email · Wapsell' }];

const HERE = '/registro/facebook/codigo';

/**
 * The first time with Facebook (OR-B4-061): the code sent to the email proves it is theirs.
 * Without an email from Facebook, or to use another one, it asks for it first.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const pending = await readFacebookPending(request);
  if (!pending) return redirect('/registro');
  return data({
    nombre: pending.nombre.split(' ')[0],
    email: pending.email,
    sent: new URL(request.url).searchParams.has('enviado'),
  });
}

export async function action({ request }: ActionFunctionArgs) {
  const pending = await readFacebookPending(request);
  if (!pending) return redirect('/registro?error=facebook');
  const form = await request.formData();
  const intent = form.get('intent');

  if (intent === 'otro-email') {
    return redirect(HERE, { headers: { 'Set-Cookie': await facebookPendingCookie({ ...pending, email: null }) } });
  }

  if (intent === 'enviar') {
    const email = String(form.get('email') ?? '').trim();
    const sent = await buyerApi<FacebookPending>('/facebook/codigo', { method: 'POST', body: { alta: pending.alta, email } });
    if (!sent.ok) return data({ error: sent.message }, { status: sent.status });
    return redirect(`${HERE}?enviado=1`, { headers: { 'Set-Cookie': await facebookPendingCookie(sent.data) } });
  }

  const codigo = String(form.get('codigo') ?? '').replaceAll(/\s/g, '');
  if (!sixDigits(codigo)) return data({ error: 'Escribí los 6 números que te mandamos.' }, { status: 400 });
  const opened = await buyerApi<BuyerLogin>('/facebook/confirmar', { method: 'POST', body: { alta: pending.alta, codigo } });
  if (!opened.ok) return data({ error: opened.message }, { status: opened.status });
  const headers = new Headers({ 'Set-Cookie': await facebookPendingCookie(null) });
  headers.append('Set-Cookie', await buyerSignInCookie(request, opened.data));
  return redirect('/inicio', { headers });
}

export default function FacebookCode() {
  const { nombre, email, sent } = useLoaderData<typeof loader>();
  const error = useActionData<typeof action>()?.error;
  const busy = useNavigation().state !== 'idle';
  const alert = error && (
    <p className="ws-alert" role="alert">
      {error}
    </p>
  );

  if (!email) {
    return (
      <AuthShell panel="parque">
        <div className="ws-intro">
          <p className="ws-intro__eyebrow">ÚLTIMO PASO</p>
          <h1 className="ws-intro__title">{nombre ? `${nombre}, ¿cuál es tu email?` : '¿Cuál es tu email?'}</h1>
          <p className="ws-intro__lead">Te mandamos un código para confirmar que es tuyo. Ahí te avisamos de tus pedidos.</p>
        </div>
        <Form method="post" className="ws-form">
          <label className="ws-field">
            <span className="ws-field__label">Correo electrónico</span>
            <span className="ws-field__control">
              <input name="email" type="email" required autoComplete="email" placeholder="lucia@ejemplo.com" />
            </span>
          </label>
          {alert}
          <button className="ws-button ws-button--primary" name="intent" value="enviar" disabled={busy}>
            {busy ? 'Enviando…' : 'Mandarme el código'}
          </button>
        </Form>
      </AuthShell>
    );
  }

  return (
    <AuthShell panel="parque">
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">ÚLTIMO PASO</p>
        <h1 className="ws-intro__title">Revisá tu email.</h1>
        <p className="ws-intro__lead">
          Te mandamos un código de 6 números a <b>{email}</b>. Es solo esta vez: después entrás con un toque.
        </p>
      </div>
      <Form method="post" className="ws-form">
        <label className="ws-field">
          <span className="ws-field__label">Código</span>
          <span className="ws-field__control">
            <input
              name="codigo"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9 ]{6,7}"
              maxLength={7}
              placeholder="123456"
            />
          </span>
        </label>
        {alert}
        {sent && !error && (
          <p className="ws-notice" role="status">
            Código enviado. Si no lo ves, fijate en Spam.
          </p>
        )}
        <button className="ws-button ws-button--primary" name="intent" value="entrar" disabled={busy}>
          {busy ? 'Un momento…' : 'Entrar'}
        </button>
      </Form>
      <Form method="post" className="ws-switch-account">
        <input type="hidden" name="email" value={email} />
        ¿No te llegó?{' '}
        <button className="ws-link-button" name="intent" value="enviar" disabled={busy}>
          Mandar otro código
        </button>{' '}
        o{' '}
        <button className="ws-link-button" name="intent" value="otro-email" disabled={busy}>
          usar otro email
        </button>
      </Form>
    </AuthShell>
  );
}
