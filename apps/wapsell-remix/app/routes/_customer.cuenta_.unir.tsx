import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { buyerApi, getBuyer } from '~/services/buyer-session.server';

export const meta: MetaFunction = () => [{ title: 'Unir tus cuentas · Wapsell' }];

/**
 * SSD-IAM-002 C3 — the emailed link that joins the buyer account to the work account with the
 * same email (Google-only work accounts). It must be opened with the same buyer session that
 * asked for it: the session and the inbox are proven by the same person.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const link = new URL(request.url).searchParams.get('token') ?? '';
  if (!buyer) {
    const back = `/cuenta/unir?token=${encodeURIComponent(link)}`;
    return redirect(`/es/auth/login?redirectTo=${encodeURIComponent(back)}`);
  }
  const result = await buyerApi('/unir/confirmar', {
    method: 'POST',
    jwt: buyer.jwt,
    body: { token: link },
  });
  if (result.ok) return redirect('/cuenta?unida=1');
  return data({ error: result.message });
}

export default function UnirDesdeComprador() {
  const { error } = useLoaderData<typeof loader>();
  return (
    <AuthShell>
      <div className="ws-entrar">
        <h1>No pudimos unir tus cuentas</h1>
        <p className="ws-alert" role="alert">
          {error}
        </p>
        <Link className="ws-button ws-button--primary" to="/cuenta">
          Volver a mi perfil
        </Link>
      </div>
    </AuthShell>
  );
}
