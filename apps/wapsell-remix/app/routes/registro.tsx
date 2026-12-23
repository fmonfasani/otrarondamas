import { FacebookButton } from '~/components/auth/FacebookButton';
import { GoogleButton } from '~/components/auth/GoogleButton';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { PasswordField } from '~/components/auth/PasswordField';
import { buyerApi, getBuyer } from '~/services/buyer-session.server';
import { ArrowRight } from 'lucide-react';

export const meta: MetaFunction = () => [{ title: 'Creá tu cuenta · Wapsell' }];

/**
 * ADR-IDN-008 — «Creá tu cuenta»: the universal buyer account, reached from the Wapsell entry.
 * Google and Facebook first, email second (a verification link follows). At the bottom, quieter,
 * the way to sell: «¿Querés vender en Wapsell?» → /vender.
 */
const ERRORS: Record<string, string> = {
  google: 'No pudimos continuar con Google. Probá de nuevo o usá tu email.',
  facebook: 'No pudimos continuar con Facebook. Probá de nuevo o usá tu email.',
  enlace: 'El enlace venció o ya se usó. Registrate de nuevo y te mandamos otro.',
};

export async function loader({ request }: LoaderFunctionArgs) {
  if (await getBuyer(request)) return redirect('/inicio');
  const code = new URL(request.url).searchParams.get('error') ?? '';
  return data({
    google: process.env.GOOGLE_LOGIN_ENABLED === '1',
    facebook: process.env.FACEBOOK_LOGIN_ENABLED === '1',
    error: ERRORS[code] ?? null,
  });
}

/** A plausible email without a backtracking-prone regular expression. */
function isEmail(value: string) {
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@') || /\s/.test(value)) return false;
  const domain = value.slice(at + 1);
  const dot = domain.lastIndexOf('.');
  return dot > 0 && dot < domain.length - 1;
}

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const field = (k: string) => String(form.get(k) ?? '').trim();
  const nombre = field('nombre');
  const email = field('email').toLowerCase();
  const password = String(form.get('password') ?? '');
  const values = { nombre, email };
  if (nombre.length < 2) return data({ error: 'Escribí tu nombre.', values }, { status: 400 });
  if (!isEmail(email)) return data({ error: 'Revisá el email.', values }, { status: 400 });
  if (password.length < 8) return data({ error: 'La contraseña tiene que tener al menos 8 caracteres.', values }, { status: 400 });
  const result = await buyerApi<{ email: string; mailEnviado: boolean }>('/registro', {
    method: 'POST',
    body: { nombre, email, password },
  });
  if (!result.ok) return data({ error: result.message, values }, { status: result.status });
  return data({ sent: result.data });
}

export default function BuyerSignup() {
  const { google, facebook, error: loadError } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';

  if (result && 'sent' in result) {
    return (
      <AuthShell panel="parque">
        <div className="ws-intro">
          <p className="ws-intro__eyebrow">CUENTA CREADA</p>
          <h1 className="ws-intro__title">Revisá tu email.</h1>
          <p className="ws-intro__lead">
            Te mandamos a <b>{result.sent.email}</b> un enlace para confirmar tu cuenta (vale 3 días). Si no lo ves, mirá
            en Spam.
          </p>
        </div>
        <Steps done />
        {!result.sent.mailEnviado && (
          <p className="ws-alert" role="alert">
            No pudimos enviar el email ahora. Probá registrarte de nuevo en unos minutos.
          </p>
        )}
        <Link className="ws-button ws-button--primary" to="/es/auth/login">
          Ir a ingresar
        </Link>
      </AuthShell>
    );
  }

  const values = result && 'values' in result ? result.values : null;
  const error = result && 'error' in result ? String(result.error) : loadError;

  return (
    <AuthShell panel="parque">
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">WAPSELL</p>
        <h1 className="ws-intro__title">
          Creá tu cuenta
          <br />
          en Wapsell.
        </h1>
        <p className="ws-intro__lead">
          Comprá en tus negocios favoritos, seguí tus pedidos y recibí todas las novedades.
        </p>
      </div>
      <Steps />

      {google && <GoogleButton href="/registro/google" label="Registrarse con Google" />}
      {facebook && <FacebookButton note="Usamos tu nombre, email y foto de Facebook." />}
      {(google || facebook) && (
        <p className="ws-or" aria-hidden="true">
          o completá tus datos
        </p>
      )}

      <Form method="post" className="ws-form">
        <label className="ws-field">
          <span className="ws-field__label">Nombre y apellido</span>
          <span className="ws-field__control">
            <input name="nombre" required minLength={2} autoComplete="name" placeholder="Lucía Pérez" defaultValue={values?.nombre} />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Correo electrónico</span>
          <span className="ws-field__control">
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="lucia@ejemplo.com"
              defaultValue={values?.email}
            />
          </span>
        </label>
        <PasswordField name="password" label="Contraseña (mínimo 8 caracteres)" />
        {error && (
          <p className="ws-alert" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="ws-button ws-button--primary" disabled={busy}>
          {busy ? 'Creando…' : 'Crear mi cuenta'}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </Form>

      <p className="ws-switch-account">
        ¿Ya tenés una cuenta? <Link to="/es/auth/login">Ingresar</Link>
      </p>
      <p className="ws-sell-link">
        ¿Querés vender en Wapsell? <Link to="/vender">Registrá tu negocio →</Link>
      </p>
    </AuthShell>
  );
}

/**
 * Two steps (Owner's reference, 2026-12-17): create the account, then confirm it from the email.
 * The first bar lights on the form, both once the confirmation email is on its way.
 */
function Steps({ done = false }: Readonly<{ done?: boolean }>) {
  return (
    <div className="ws-steps" role="img" aria-label={`Paso ${done ? 2 : 1} de 2`}>
      <span className="ws-steps__bar ws-steps__bar--on" />
      <span className={`ws-steps__bar${done ? ' ws-steps__bar--on' : ''}`} />
    </div>
  );
}
