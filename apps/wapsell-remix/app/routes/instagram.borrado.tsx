import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';

export const meta: MetaFunction = () => [
  { title: 'Datos de Instagram borrados · Wapsell' },
  { name: 'robots', content: 'noindex' },
];

/**
 * Where Meta sends whoever removed Wapsell in Instagram or asked to delete their data (OR-B4-061):
 * it requires a page to check it and a code to ask about it. By then the API already deleted it.
 */
export function loader({ request }: LoaderFunctionArgs) {
  const codigo = new URL(request.url).searchParams.get('codigo') ?? '';
  return data({ codigo: /^[0-9a-f]{12}$/.test(codigo) ? codigo : null });
}

export default function InstagramBorrado() {
  const { codigo } = useLoaderData<typeof loader>();
  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">INSTAGRAM</p>
        <h1 className="ws-intro__title">Borramos tus datos de Instagram</h1>
        <p className="ws-intro__lead">
          Wapsell ya no guarda nada de lo que trajo tu Instagram: ni tu usuario, ni tu nombre, tu
          foto, tu biografía, tu web o tus números.
        </p>
      </div>
      {codigo && (
        <p>
          Tu código es <b>{codigo}</b>. Si querés preguntar por este pedido, escribinos a{' '}
          <a href="mailto:admin@wapsell.com">admin@wapsell.com</a> con ese código.
        </p>
      )}
      <p className="ws-switch-account">
        Tu cuenta de Wapsell sigue activa. Si también querés borrarla, hacelo desde{' '}
        <Link to="/cuenta/eliminar">Eliminar mi cuenta</Link>.
      </p>
    </AuthShell>
  );
}
