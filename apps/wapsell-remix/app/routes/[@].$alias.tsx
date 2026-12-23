import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, isRouteErrorResponse, useLoaderData, useRouteError } from 'react-router';
import { AuthShell } from '~/components/auth/AuthShell';
import { InstagramCard, type InstagramAccount } from '~/components/red/InstagramCard';
import { redApi } from '~/services/buyer-session.server';
import { reportHref } from '~/utils/reportes';

type PublicProfile = {
  alias: string;
  nombreVisible: string;
  bio: string;
  zona: { provincia: string | null; localidad: string | null } | null;
  insignias: string[];
  miembroDesde: string;
  creador: Creador | null;
};

type Creador = {
  titular: string;
  presentacion: string;
  aceptaPropuestas: boolean;
  rubros: { id: string; nombre: string }[];
  redes: {
    red: string;
    url: string;
    seguidoresDeclarados: number | null;
    declaradoAt: string;
    /** Set for the connected Instagram, which has its own card. */
    verificadoAt: string | null;
  }[];
  instagram: InstagramAccount | null;
  servicios: {
    titulo: string;
    descripcion: string;
    formato: string;
    precioDesde: string | null;
    plazoDias: number | null;
  }[];
  portfolio: { url: string | null; titulo: string; marcaMencionada: string | null }[];
};

const RED_NOMBRE: Record<string, string> = {
  INSTAGRAM: 'Instagram',
  TIKTOK: 'TikTok',
  YOUTUBE: 'YouTube',
  FACEBOOK: 'Facebook',
  X: 'X',
  OTRA: 'Otra red',
};

/** SSD-CRE-001 CRE-V02 — the published showcase; links open outside with nofollow (§10). */
function VidrieraCreador({ c, alias }: Readonly<{ c: Creador; alias: string }>) {
  const ext = { target: '_blank', rel: 'noopener noreferrer nofollow' } as const;
  const declared = c.redes.filter((r) => !r.verificadoAt);
  return (
    <section aria-labelledby="t-creador" className="ws-form">
      <h2 id="t-creador">{c.titular || 'Creador de contenido'}</h2>
      {c.rubros.length > 0 && (
        <p className="ws-switch-account">{c.rubros.map((r) => r.nombre).join(' · ')}</p>
      )}
      {c.presentacion && <p>{c.presentacion}</p>}
      {c.instagram && <InstagramCard account={c.instagram} photo={`/@/${alias}/instagram/foto`} />}
      {declared.length > 0 && (
        <ul className="ws-switch-account" aria-label="Redes">
          {declared.map((r) => (
            <li key={r.url}>
              <a href={r.url} {...ext}>
                {RED_NOMBRE[r.red] ?? r.red}
              </a>
              {r.seguidoresDeclarados == null
                ? ''
                : ` · ${r.seguidoresDeclarados.toLocaleString('es-AR')} seguidores (declarados, ${new Date(r.declaradoAt).toLocaleDateString('es-AR')})`}
            </li>
          ))}
        </ul>
      )}
      {c.servicios.length > 0 && (
        <ul className="ws-switch-account" aria-label="Servicios">
          {c.servicios.map((s) => (
            <li key={s.titulo}>
              <b>{s.titulo}</b> ·{' '}
              {s.precioDesde
                ? `desde $ ${Number(s.precioDesde).toLocaleString('es-AR')}`
                : 'a convenir'}
              {s.plazoDias ? ` · ${s.plazoDias} días` : ''}
              {s.descripcion ? ` — ${s.descripcion}` : ''}
            </li>
          ))}
        </ul>
      )}
      {c.portfolio.length > 0 && (
        <ul className="ws-switch-account" aria-label="Trabajos">
          {c.portfolio.map((t) => (
            <li key={`${t.url}-${t.titulo}`}>
              {t.url ? (
                <a href={t.url} {...ext}>
                  {t.titulo || t.url}
                </a>
              ) : (
                t.titulo
              )}
              {t.marcaMencionada ? ` · con ${t.marcaMencionada}` : ''}
            </li>
          ))}
        </ul>
      )}
      {!c.aceptaPropuestas && <p className="ws-switch-account">No está tomando propuestas.</p>}
    </section>
  );
}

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
      {p.creador && <VidrieraCreador c={p.creador} alias={p.alias} />}
      <p className="ws-switch-account">
        <Link to={reportHref({ tipo: 'CREADOR', creador: p.alias })}>Reportar este perfil</Link>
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
