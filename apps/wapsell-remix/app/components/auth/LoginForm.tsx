import { FacebookButton } from '~/components/auth/FacebookButton';
import { GoogleButton } from '~/components/auth/GoogleButton';
import { useState } from 'react';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useParams,
  useSearchParams,
} from 'react-router';
import { isCut, useRetryOnCut, type ConnectionCut } from '~/utils/connection';
import { CutNotice } from './CutNotice';
import { ArrowRight } from 'lucide-react';

interface ActionData {
  error?: string;
  email?: string;
}

/**
 * Entry of Wapsell (ADR-IDN-008, Figma Page 3 · 07): Google first, email second, and
 * «¿Querés vender en Wapsell?» to /vender. Wired to POST /auth/login.
 */
export function LoginForm() {
  const answer = useActionData<ActionData | ConnectionCut>();
  const actionData = isCut(answer) ? undefined : answer;
  const retry = useRetryOnCut(answer);
  const navigation = useNavigation();
  const { lang = 'es' } = useParams();
  const [showPassword, setShowPassword] = useState(false);
  const isSubmitting = navigation.state === 'submitting';
  const loaded = useLoaderData<
    { google?: boolean; facebook?: boolean; sitio?: 'negocios' | 'clientes' | null } | undefined
  >();
  // SSD-IAM-003: once each app has its own site, this page signs in only that app.
  const sitio = loaded?.sitio ?? null;
  const [search] = useSearchParams();
  const outsideError = search.get('error');

  return (
    <>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">WAPSELL</p>
        <h1 className="ws-intro__title">
          Ingresá a
          <br />
          Wapsell.
        </h1>
        <p className="ws-intro__lead">
          {sitio === 'negocios' && (
            <>
              Para <strong>atender tu negocio</strong> con tu equipo.
            </>
          )}
          {sitio === 'clientes' && (
            <>
              Para <strong>comprar en tus negocios favoritos.</strong>
            </>
          )}
          {sitio === null && (
            <>
              Para comprar en tus negocios favoritos o <strong>atender el tuyo.</strong>
            </>
          )}
        </p>
      </div>

      {loaded?.google && (
        <>
          {/* On Wapsell's site, Google signs in the buyer account (BR-IAM3-005). */}
          <GoogleButton
            href={sitio === 'clientes' ? '/registro/google' : '/auth/google'}
            label="Ingresar con Google"
          />
          {outsideError === 'google' && (
            <p className="ws-alert" role="alert">
              No pudimos ingresar con Google. Probá de nuevo o ingresá con tu email.
            </p>
          )}
          {outsideError === 'cliente' && (
            <p className="ws-alert" role="alert">
              Ese Google no es de un equipo de negocio. Para comprar en tiendas, entrá en la app Wapsell.
            </p>
          )}
          {outsideError === 'baja' && (
            <p className="ws-alert" role="alert">
              Con ese Google ya no tenés acceso al negocio donde trabajabas. Para abrir el tuyo, usá
              otro email.
            </p>
          )}
        </>
      )}
      {loaded?.facebook && (
        <FacebookButton
          note={
            sitio === 'clientes'
              ? 'Para comprar o crear contenido.'
              : 'Para comprar o crear contenido. Si atendés un negocio, entrá con Google o tu email.'
          }
        />
      )}
      {(loaded?.google || loaded?.facebook) && (
        <p className="ws-or" aria-hidden="true">
          o con tu email
        </p>
      )}

      <Form
        method="post"
        className="ws-form"
        noValidate={false}
        ref={retry.form}
        onSubmit={retry.onSubmit}
      >
        <label className="ws-field">
          <span className="ws-field__label">Correo electrónico</span>
          <span className="ws-field__control">
            <input
              type="email"
              name="email"
              required
              autoComplete="email"
              placeholder="lucia@ejemplo.com"
              defaultValue={actionData?.email}
            />
          </span>
        </label>

        <label className="ws-field">
          <span className="ws-field__label">Contraseña</span>
          <span className="ws-field__control">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              required
              autoComplete="current-password"
              placeholder="••••••••••••"
            />
            <button
              type="button"
              className="ws-field__toggle"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={showPassword}
            >
              <img src="/brand/eye.svg" alt="" width={20} height={20} />
            </button>
          </span>
        </label>

        <div className="ws-preferences">
          <label className="ws-checkbox">
            <input type="checkbox" name="remember" value="1" defaultChecked />
            <span className="ws-checkbox__control" aria-hidden="true">
              <img src="/brand/check.svg" alt="" width={12} height={12} />
            </span>
            Recordarme
          </label>
          <Link className="ws-link" to={`/${lang}/auth/recuperar`}>
            Olvidé mi contraseña
          </Link>
        </div>

        <CutNotice show={retry.cut && !isSubmitting} />
        {actionData?.error && (
          <p className="ws-alert" role="alert">
            {actionData.error}
          </p>
        )}

        <button type="submit" className="ws-button ws-button--primary" disabled={isSubmitting}>
          {isSubmitting ? 'Ingresando…' : 'Ingresar'}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </Form>

      <p className="ws-switch-account">
        {sitio === 'negocios' ? (
          <>
            ¿Todavía no tenés tu negocio en Wapsell? <Link to="/vender">Abrilo</Link>
          </>
        ) : (
          <>
            ¿No tenés cuenta? <Link to="/registro">Registrate</Link>
          </>
        )}
      </p>
    </>
  );
}
