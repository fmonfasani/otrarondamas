import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { buyerApi, buyerSignOutCookie, getBuyer } from '~/services/buyer-session.server';
import { signOutCookie } from '~/services/customer-session.server';

export const meta: MetaFunction = () => [{ title: 'Eliminar mi cuenta · Wapsell' }];

/**
 * Google Play account deletion (Owner, 2026-12-08). A public page: it explains what is deleted
 * and what each business keeps, and a signed-in buyer deletes the account here. Anyone without
 * the app reaches it from the web; the app links to it from «Mi cuenta».
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return data({ email: null });
  const me = await buyerApi<{ email: string }>('/me', { jwt: buyer.jwt });
  return data({ email: me.ok ? me.data.email : null });
}

export async function action({ request }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Feliminar');
  const form = await request.formData();
  const password = String(form.get('password') ?? '');
  const result = await buyerApi<{ eliminada: boolean }>('/eliminar-cuenta', {
    method: 'POST',
    jwt: buyer.jwt,
    body: {
      confirmacion: String(form.get('confirmacion') ?? '')
        .trim()
        .toUpperCase(),
      ...(password ? { password } : {}),
    },
  });
  if (!result.ok) return data({ error: result.message }, { status: result.status });
  const headers = new Headers({ 'Set-Cookie': await buyerSignOutCookie(request) });
  headers.append('Set-Cookie', await signOutCookie(request));
  return redirect('/cuenta/eliminada', { headers });
}

export default function DeleteAccount() {
  const { email } = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();
  const deleting = useNavigation().state === 'submitting';
  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">TU CUENTA</p>
        <h1 className="ws-intro__title">Eliminar mi cuenta de Wapsell</h1>
        <p className="ws-intro__lead">Es definitivo: no se puede deshacer.</p>
      </div>
      <p>
        <b>Se borra:</b> tu nombre, email, teléfono, direcciones, favoritos, tus mensajes en los
        chats y tu forma de ingresar (contraseña, Google o Facebook), con la foto que nos dieron. Si
        creás contenido, también tu perfil, tu vidriera y todo lo que trajo tu Instagram.
      </p>
      <p>
        <b>Queda en cada negocio, sin tus datos:</b> los pedidos y compras que ya hiciste, a nombre
        de «Cliente eliminado», porque son parte de su caja. Si diste un CUIT para una factura, el
        negocio lo conserva por obligación fiscal.
      </p>
      <p>Si tenés un pedido en curso, esperá a que termine o cancelalo antes.</p>
      <p>
        <b>¿Es la cuenta con la que trabajás en un negocio (Wapsell Negocios)?</b> Pedinos que la
        borremos escribiendo a <a href="mailto:admin@wapsell.com">admin@wapsell.com</a> desde el
        email de la cuenta.
      </p>

      {email ? (
        <Form method="post" className="ws-form">
          <label className="ws-field">
            <span className="ws-field__label">
              Tu contraseña (si entrás con Google o Facebook, dejala vacía)
            </span>
            <span className="ws-field__control">
              <input type="password" name="password" autoComplete="current-password" />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Escribí ELIMINAR para confirmar</span>
            <span className="ws-field__control">
              <input type="text" name="confirmacion" required autoComplete="off" />
            </span>
          </label>
          {actionData?.error && (
            <p className="ws-alert" role="alert">
              {actionData.error}
            </p>
          )}
          <button type="submit" className="ws-button ws-button--primary" disabled={deleting}>
            {deleting ? 'Eliminando…' : `Eliminar la cuenta ${email}`}
          </button>
          <p className="ws-switch-account">
            <Link to="/cuenta">Volver sin eliminar</Link>
          </p>
        </Form>
      ) : (
        <p className="ws-switch-account">
          Para eliminarla,{' '}
          <Link to="/es/auth/login?redirectTo=%2Fcuenta%2Feliminar">ingresá con tu cuenta</Link>. Si
          no podés ingresar, escribinos a <a href="mailto:admin@wapsell.com">admin@wapsell.com</a>{' '}
          desde el email de la cuenta.
        </p>
      )}
    </AuthShell>
  );
}
