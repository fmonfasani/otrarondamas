import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { ProfilePhotoField } from '~/components/profile/ProfilePhotoField';
import { getApiBaseUrl } from '~/services/api.server';
import { AuthShell } from '~/components/auth/AuthShell';
import { buyerApi, buyerSignOutCookie, getBuyer } from '~/services/buyer-session.server';

export const meta: MetaFunction = () => [{ title: 'Mi perfil · Wapsell' }];

type Business = {
  nombre: string;
  slug: string;
  ciudad: string | null;
  provincia: string | null;
  rubro: string | null;
};

/**
 * ADR-IDN-001/008 — home of the universal buyer: the businesses on Wapsell to buy from. Entering
 * one opens that store with the buyer account (its own customer account, linked).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta');
  const me = await buyerApi<{ nombre: string; email: string; foto?: string | null }>('/me', {
    jwt: buyer.jwt,
  });
  if (!me.ok) {
    return redirect('/es/auth/login', {
      headers: { 'Set-Cookie': await buyerSignOutCookie(request) },
    });
  }
  const [list, join] = await Promise.all([
    buyerApi<Business[]>('/negocios'),
    buyerApi<JoinStatus>('/unir', { jwt: buyer.jwt }),
  ]);
  const params = new URL(request.url).searchParams;
  return data({
    buyer: me.data,
    businesses: list.ok ? list.data : null,
    welcome: params.get('bienvenida') === '1',
    joined: params.get('unida') === '1',
    join: join.ok ? join.data : null,
  });
}

type PhotoResult = { ok: boolean; message: string; scope?: 'unir' };

/** SSD-IAM-002 C3 — whether this buyer still has a work account (same email) to confirm. */
type JoinStatus =
  { estado: 'unida' | 'nada' } | { estado: 'por-confirmar'; metodo: 'clave' | 'mail' };

export async function action({ request }: ActionFunctionArgs) {
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  // SSD-IAM-002 C3: confirm, from here, that the work account with this email is theirs.
  if (intent === 'unir-clave' || intent === 'unir-mail') {
    const buyer = await getBuyer(request);
    if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta');
    const result =
      intent === 'unir-clave'
        ? await buyerApi('/unir/clave', {
            method: 'POST',
            jwt: buyer.jwt,
            body: { password: String(form.get('password') ?? '') },
          })
        : await buyerApi('/unir/mail', { method: 'POST', jwt: buyer.jwt });
    if (!result.ok) {
      return data<PhotoResult>(
        { ok: false, message: result.message, scope: 'unir' },
        { status: 400 },
      );
    }
    if (intent === 'unir-clave') return redirect('/cuenta?unida=1');
    return data<PhotoResult>({
      ok: true,
      scope: 'unir',
      message: 'Te mandamos un mail. Abrí el enlace en este mismo dispositivo (vale 30 minutos).',
    });
  }
  // Profile photo (Owner, 2026-12-11): shown to the stores the buyer chats with.
  if (intent === 'foto-subir' || intent === 'foto-quitar') {
    const buyer = await getBuyer(request);
    if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta');
    if (intent === 'foto-quitar') {
      const result = await buyerApi('/foto', { method: 'DELETE', jwt: buyer.jwt });
      return data<PhotoResult>(
        result.ok
          ? { ok: true, message: 'Listo, quitamos tu foto.' }
          : { ok: false, message: result.message },
        { status: result.ok ? 200 : 400 },
      );
    }
    const file = form.get('archivo');
    if (!(file instanceof File) || file.size === 0) {
      return data<PhotoResult>({ ok: false, message: 'Elegí una foto.' }, { status: 400 });
    }
    const upload = new FormData();
    upload.append('archivo', file, file.name);
    const response = await fetch(`${getApiBaseUrl()}/auth/comprador/foto`, {
      method: 'PUT',
      headers: { Accept: 'application/json', Authorization: `Bearer ${buyer.jwt}` },
      body: upload,
    }).catch(() => null);
    if (!response?.ok) {
      const payload = (await response?.json().catch(() => ({}))) as
        { message?: string } | undefined;
      return data<PhotoResult>(
        { ok: false, message: payload?.message ?? 'No pudimos guardar la foto. Probá de nuevo.' },
        { status: 400 },
      );
    }
    return data<PhotoResult>({ ok: true, message: 'Listo, guardamos tu foto.' });
  }
  return redirect('/es/auth/login', {
    headers: { 'Set-Cookie': await buyerSignOutCookie(request) },
  });
}

export default function BuyerHome() {
  const { buyer, businesses, welcome, joined, join } = useLoaderData<typeof loader>();
  const photoResult = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const joinResult = photoResult?.scope === 'unir' ? photoResult : undefined;
  const photoOnly = photoResult?.scope === 'unir' ? undefined : photoResult;
  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">{welcome ? 'CUENTA CONFIRMADA' : 'TU CUENTA'}</p>
        <h1 className="ws-intro__title">Hola, {buyer.nombre.split(' ')[0]}.</h1>
        <p className="ws-intro__lead">Elegí un negocio para comprar. Tu cuenta sirve en todos.</p>
      </div>
      {joined && <output className="ws-notice">Listo, tus cuentas quedaron unidas.</output>}
      {join?.estado === 'por-confirmar' && (
        <section className="ws-notice" aria-label="Confirmá tu cuenta">
          <p>
            <b>Confirmá que esta cuenta es tuya para usar tu perfil.</b> Tu email también es el de
            una cuenta de trabajo en Wapsell. Podés seguir comprando igual.
          </p>
          {join.metodo === 'clave' ? (
            <Form method="post">
              <input type="hidden" name="intent" value="unir-clave" />
              <label>
                Contraseña de tu cuenta de trabajo
                <input type="password" name="password" autoComplete="current-password" required />
              </label>
              <button type="submit" className="ws-button ws-button--primary" disabled={busy}>
                Unir mis cuentas
              </button>
            </Form>
          ) : (
            <Form method="post">
              <input type="hidden" name="intent" value="unir-mail" />
              <button type="submit" className="ws-button ws-button--primary" disabled={busy}>
                Mandame el enlace por mail
              </button>
            </Form>
          )}
          {joinResult?.ok && <output>{joinResult.message}</output>}
          {joinResult && !joinResult.ok && (
            <p className="ws-alert" role="alert">
              {joinResult.message}
            </p>
          )}
        </section>
      )}
      {businesses === null ? (
        <p className="ws-alert" role="alert">
          No pudimos cargar los negocios. Probá en unos minutos.
        </p>
      ) : (
        <ul className="ws-businesses">
          {businesses.map((b) => (
            <li key={b.slug}>
              <a className="ws-business" href={`/tienda/${b.slug}/cuenta/comprador`}>
                <b>{b.nombre}</b>
                <span>
                  {[b.rubro, b.ciudad, b.provincia].filter(Boolean).join(' · ') ||
                    'Tienda en Wapsell'}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <section aria-label="Tu foto">
        <ProfilePhotoField
          name={buyer.nombre}
          src={buyer.foto ? `/cuenta/foto?v=${buyer.foto}` : null}
          busy={busy}
          google
        />
        {photoOnly?.ok && <output className="ws-notice">{photoOnly.message}</output>}
        {photoOnly && !photoOnly.ok && (
          <p className="ws-alert" role="alert">
            {photoOnly.message}
          </p>
        )}
      </section>
      <nav className="ws-switch-account" aria-label="Mi perfil">
        <Link to="/carrito">Mi carrito</Link> · <Link to="/favoritos">Mis favoritos</Link> ·{' '}
        <Link to="/compras">Mis compras</Link>
      </nav>
      <section aria-label="Modo creador">
        <Link className="ws-business" to="/cuenta/red">
          <b>Modo creador</b>
          <span>¿Hacés contenido? Armá tu perfil y tu vidriera, y chateá con negocios.</span>
        </Link>
      </section>
      {/* Login por rol: whoever also works in a store enters the panel with the work key. */}
      <p className="ws-switch-account">
        ¿Trabajás en un negocio? <Link to="/panel">Entrar al panel</Link>
      </p>
      <Form method="post" className="ws-switch-account">
        {buyer.email} ·{' '}
        <button type="submit" className="ws-link-button">
          Cerrar sesión
        </button>
      </Form>
      <p className="ws-switch-account">
        <Link to="/cuenta/eliminar">Eliminar mi cuenta</Link>
      </p>
    </AuthShell>
  );
}
