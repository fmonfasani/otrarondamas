import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, isRouteErrorResponse, useLoaderData, useRouteError } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { redApi } from '~/services/buyer-session.server';

type PublicProfile = {
  alias: string;
  nombreVisible: string;
  bio: string;
  zona: { provincia: string | null; localidad: string | null } | null;
  insignias: string[];
  miembroDesde: string;
};

const INSIGNIAS: Record<string, string> = { CREADOR: 'Creador', CANDIDATO: 'Busca trabajo' };

export const meta: MetaFunction<typeof loader> = ({ loaderData: d }) => [
  { title: d ? `${d.nombreVisible} (@${d.alias}) · Wapsell` : 'Perfil · Wapsell' },
];

/**
 * SSD-PRF-001 PRF-V05 — the public profile at /@/:alias. Only public fields; private, suspended,
 * anonymized and missing profiles all get the same friendly 404 (BR-PRF-007).
 */
export async function loader({ params }: LoaderFunctionArgs) {
  const profile = await redApi<PublicProfile>(`/@/${encodeURIComponent(params.alias ?? '')}`);
  if (!profile.ok) {
    throw new Response('No encontrado', { status: profile.status === 404 ? 404 : 503 });
  }
  return data(profile.data, { headers: { 'Cache-Control': 'public, max-age=60' } });
}

export default function PerfilPublico() {
  const p = useLoaderData<typeof loader>();
  const zona = [p.zona?.localidad, p.zona?.provincia].filter(Boolean).join(', ');
  const [anio, mes] = p.miembroDesde.split('-');
  return (
    <AuthShell>
      <div className="ws-intro">
        <p className="ws-intro__eyebrow">@{p.alias}</p>
        <h1 className="ws-intro__title">{p.nombreVisible}</h1>
        {p.bio && <p className="ws-intro__lead">{p.bio}</p>}
      </div>
      {p.insignias.length > 0 && (
        <ul className="ws-switch-account" aria-label="Insignias">
          {p.insignias.map((i) => (
            <li key={i}>{INSIGNIAS[i] ?? i}</li>
          ))}
        </ul>
      )}
      <p className="ws-switch-account">
        {zona && <>{zona} · </>}En Wapsell desde {mes}/{anio}
      </p>
    </AuthShell>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const missing = isRouteErrorResponse(error) && error.status === 404;
  return (
    <AuthShell>
      <div className="ws-entrar">
        <h1>{missing ? 'Este perfil no existe o no es público' : 'No pudimos cargar el perfil'}</h1>
        <Link className="ws-button ws-button--primary" to="/">
          Ir a Wapsell
        </Link>
      </div>
    </AuthShell>
  );
}
