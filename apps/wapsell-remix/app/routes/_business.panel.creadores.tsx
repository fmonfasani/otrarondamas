import { allows } from '~/utils/viewer';
import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useLocation, useNavigation, useRouteLoaderData, useSearchParams } from 'react-router';
import { BadgeCheck, Eye, Heart, MapPin, MessageCircle, Share2, Sparkles, Tag, TicketPercent, Users, X } from 'lucide-react';
import { FilterBar, KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { InstagramCard, type InstagramAccount } from '~/components/red/InstagramCard';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit, settle } from '~/services/api.server';
import type { Page } from '~/utils/panel-list';
import { DETAIL_MAX, reasonsOf } from '~/utils/reportes';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Creadores · Wapsell' }];
export const handle = { pageHeader: true };

const PAGE_SIZE = 20;

/** D-CRE-02 A: the platform's niches (seeded by migration 20261218050000_creadores_red). */
export const RUBROS = [
  ['gastronomia', 'Gastronomía'],
  ['moda', 'Moda'],
  ['belleza', 'Belleza'],
  ['hogar', 'Hogar'],
  ['tecnologia', 'Tecnología'],
  ['mascotas', 'Mascotas'],
  ['deportes', 'Deportes'],
  ['infantil', 'Infantil'],
  ['salud', 'Salud'],
  ['autos', 'Autos'],
  ['viajes', 'Viajes'],
  ['arte', 'Arte'],
  ['educacion', 'Educación'],
  ['humor', 'Humor'],
  ['barrio', 'Local / barrio'],
] as const;

export const REDES: Record<string, string> = {
  INSTAGRAM: 'Instagram',
  TIKTOK: 'TikTok',
  YOUTUBE: 'YouTube',
  FACEBOOK: 'Facebook',
  X: 'X',
  OTRA: 'Otra red',
};

type Zona = { provincia: string | null; localidad: string | null } | null;
export interface CreatorRow {
  alias: string;
  nombreVisible: string;
  zona: Zona;
  titular: string;
  aceptaPropuestas: boolean;
  rubros: { id: string; nombre: string }[];
  /** `verificadoAt`: the number is Instagram's, not declared by the creator (OR-B4-061). */
  redes: { red: string; seguidoresDeclarados: number | null; verificadoAt: string | null }[];
  precios: { desde: string; hasta: string } | null;
  favorito: boolean;
}
interface SearchResult {
  total: number;
  pagina: number;
  porPagina: number;
  creadores: CreatorRow[];
}
interface Showcase {
  alias: string;
  nombreVisible: string;
  bio: string;
  zona: Zona;
  favorito: boolean;
  creador: {
    titular: string;
    presentacion: string;
    aceptaPropuestas: boolean;
    rubros: { id: string; nombre: string }[];
    redes: { red: string; url: string; seguidoresDeclarados: number | null; declaradoAt: string; verificadoAt: string | null }[];
    instagram: InstagramAccount | null;
    servicios: { titulo: string; descripcion: string; formato: string; precioDesde: string | null; plazoDias: number | null }[];
    portfolio: { url: string | null; titulo: string; marcaMencionada: string | null }[];
  };
}

const pesos = (value: string) => `$ ${Number(value).toLocaleString('es-AR', { maximumFractionDigits: 0 })}`;
const zonaText = (z: Zona) => [z?.localidad, z?.provincia].filter(Boolean).join(', ');
const seguidores = (n: number | null) => (n == null ? '' : ` · ${n.toLocaleString('es-AR')}`);

/** «Instagram · 15.200 ✓»: the mark says that the number comes from Instagram. */
function Network({ r }: Readonly<{ r: CreatorRow['redes'][number] }>) {
  return (
    <span className="ws-network">
      {REDES[r.red] ?? r.red}
      {seguidores(r.seguidoresDeclarados)}
      {r.verificadoAt && <BadgeCheck size={14} role="img" aria-label="según Instagram" />}
    </span>
  );
}

/** The panel's page shape, from the API's total (the API pages by 20). */
export function pageOf<T>(rows: T[], total: number, page: number): Page<T> {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  return { rows, page, pages, total, from, to: total === 0 ? 0 : Math.min(total, from + rows.length - 1) };
}

/** The API query for the list, from the page URL (the Favoritos tab only lists favorites). */
export function searchQuery(url: URL, onlyFavorites: boolean): string {
  const query = new URLSearchParams();
  for (const name of ['q', 'rubro', 'provincia', 'red']) {
    const value = url.searchParams.get(name)?.trim();
    if (value) query.set(name, value);
  }
  const page = Number(url.searchParams.get('pagina'));
  if (Number.isInteger(page) && page > 1) query.set('page', String(page));
  if (onlyFavorites) query.set('favoritos', '1');
  const text = query.toString();
  return text ? `?${text}` : '';
}

/**
 * SSD-CRE-001 CRE-V01/V02 — the business finds creators of the Wapsell Red (list + showcase) and
 * keeps its favorites (tab Favoritos, same screen). CREATORS_VIEW to see, CREATORS_MANAGE to save.
 */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const onlyFavorites = url.pathname.endsWith('/favoritos');
  const selected = url.searchParams.get('c');
  const [result, favorites, showcase] = await Promise.all([
    settle(
      apiRequest<SearchResult>(token, `/red/creadores${searchQuery(url, onlyFavorites)}`, {
        headers: screenVisit('/creadores'),
      }),
    ),
    settle(apiRequest<SearchResult>(token, '/red/creadores?favoritos=1')),
    selected ? settle(apiRequest<Showcase>(token, `/red/creadores/${encodeURIComponent(selected)}`)) : null,
  ]);
  return data({
    onlyFavorites,
    failed: result === null,
    page: pageOf(result?.creadores ?? [], result?.total ?? 0, result?.pagina ?? 1),
    favoritesTotal: favorites?.total ?? 0,
    selected,
    showcase,
  });
}

type ActionData = { ok: boolean; message: string };

/** OR-B4-065 «Reportar» — goes to Wapsell; the creator does not hear who did it. */
async function reportCreator(token: string, alias: string, form: FormData) {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  try {
    const { repetido } = await apiRequest<{ repetido: boolean }>(token, `/red/creadores/${encodeURIComponent(alias)}/reportes`, {
      method: 'POST',
      body: JSON.stringify({ motivo: text('motivo'), detalle: text('detalle') }),
    });
    const message = repetido ? 'Ya nos habías avisado de este creador y lo estamos revisando.' : 'Gracias por avisar. Lo vamos a revisar.';
    return data<ActionData>({ ok: true, message });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const alias = String(form.get('alias') ?? '').trim();
  const intent = form.get('intent');
  const save = intent === 'guardar';
  if (!alias) return data<ActionData>({ ok: false, message: 'Elegí un creador.' }, { status: 400 });
  if (intent === 'reportar') return reportCreator(token, alias, form);
  if (intent === 'contactar') {
    // §7: opens the chat with the creator (or the one already open) and goes to Mensajes.
    try {
      const chat = await apiRequest<{ conversationId: string }>(token, `/red/creadores/${encodeURIComponent(alias)}/contactar`, { method: 'POST' });
      return redirect(`/panel/mensajes?c=${encodeURIComponent(chat.conversationId)}`);
    } catch (error) {
      if (error instanceof Response) throw error;
      const message = error instanceof ApiError ? error.message : 'No pudimos abrir el chat. Probá de nuevo.';
      return data<ActionData>({ ok: false, message }, { status: error instanceof ApiError ? error.status : 500 });
    }
  }
  const done = await settle(
    apiRequest(token, `/red/creadores/${encodeURIComponent(alias)}/favorito`, { method: save ? 'POST' : 'DELETE' }),
  );
  if (done === null) {
    return data<ActionData>({ ok: false, message: 'No pudimos guardar el cambio. Puede que tu rol no lo permita.' }, { status: 400 });
  }
  return data<ActionData>({ ok: true, message: save ? 'Lo guardamos en favoritos.' : 'Lo quitamos de favoritos.' });
}

/** §7 — «Contactar»: opens (or reuses) the business's chat with the creator. */
export function ContactButton({ alias, accepts, busy }: Readonly<{ alias: string; accepts: boolean; busy: boolean }>) {
  return (
    <Form method="post" className="ws-inline-form">
      <input type="hidden" name="alias" value={alias} />
      <input type="hidden" name="intent" value="contactar" />
      <button className="ws-button ws-button--auto ws-button--primary" disabled={busy || !accepts} title={accepts ? undefined : 'No está tomando propuestas por ahora'}>
        <MessageCircle size={16} aria-hidden="true" />
        Contactar
      </button>
    </Form>
  );
}

function FavoriteButton({ alias, favorito, busy }: Readonly<{ alias: string; favorito: boolean; busy: boolean }>) {
  return (
    <Form method="post" className="ws-inline-form">
      <input type="hidden" name="alias" value={alias} />
      <input type="hidden" name="intent" value={favorito ? 'quitar' : 'guardar'} />
      <button className={`ws-button ws-button--auto ${favorito ? 'ws-button--outline' : 'ws-button--primary'}`} disabled={busy}>
        <Heart size={16} aria-hidden="true" fill={favorito ? 'currentColor' : 'none'} />
        {favorito ? 'Quitar de favoritos' : 'Guardar en favoritos'}
      </button>
    </Form>
  );
}

/** Folded at the end of the showcase, for whoever sees it. */
export function ReportCreator({ alias, busy }: Readonly<{ alias: string; busy: boolean }>) {
  return (
    <details className="ws-creator-report">
      <summary>Reportar a este creador</summary>
      <Form method="post" className="ws-form">
        <input type="hidden" name="alias" value={alias} />
        <input type="hidden" name="intent" value="reportar" />
        <label className="ws-field">
          <span className="ws-field__label">¿Qué pasa?</span>
          <span className="ws-field__control">
            <select name="motivo" required defaultValue="">
              <option value="" disabled>
                Elegí un motivo
              </option>
              {reasonsOf('CREADOR').map(({ code, label }) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Contanos qué pasó</span>
          <span className="ws-field__control">
            <textarea name="detalle" rows={3} maxLength={DETAIL_MAX} />
          </span>
          <span className="ws-field__hint">Le llega a Wapsell. El creador no se entera de quién lo reportó.</span>
        </label>
        <button className="ws-button ws-button--auto ws-button--outline" disabled={busy}>
          Enviar reporte
        </button>
      </Form>
    </details>
  );
}

export default function CreadoresPage() {
  const d = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = allows(layout?.user, 'CREATORS_MANAGE', ['OWNER', 'ADMIN']);
  const withSelected = (alias: string | null) => {
    const next = new URLSearchParams(params);
    if (alias) next.set('c', alias);
    else next.delete('c');
    const text = next.toString();
    return text ? `${pathname}?${text}` : pathname;
  };
  const rows = d.page.rows;
  const s = d.showcase;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Red"
        title={d.onlyFavorites ? 'Creadores favoritos' : 'Creadores'}
        lead="Encontrá creadores de contenido de la Red de Wapsell para promocionar tu negocio."
      />
      <KpiCards
        label="Resumen de creadores"
        items={[
          { icon: Users, tone: 'blue', value: d.page.total, label: d.onlyFavorites ? 'Favoritos' : 'Creadores encontrados' },
          { icon: Heart, tone: 'orange', value: d.favoritesTotal, label: 'Guardados en favoritos', to: '/panel/creadores/favoritos' },
          { icon: Sparkles, tone: 'green', value: rows.filter((r) => r.aceptaPropuestas).length, label: 'Toman propuestas', note: '(en esta página)' },
          { icon: Tag, tone: 'neutral', value: rows.filter((r) => r.precios).length, label: 'Con precio publicado', note: '(en esta página)' },
        ]}
      />

      <div aria-live="polite">
        {result && !result.ok && <p className="ws-alert" role="alert">{result.message}</p>}
        {result?.ok && <output className="ws-success-note">{result.message}</output>}
      </div>

      <div className={`ws-catalog ws-catalog--two${s ? ' has-editor' : ''}`}>
        <section className="ws-card ws-card--table" aria-label="Creadores">
          <FilterBar
            search={{ placeholder: 'Buscar por nombre, @alias o titular', value: params.get('q') ?? '' }}
            selects={[
              { name: 'rubro', label: 'Rubro', icon: Tag, value: params.get('rubro') ?? '', options: [{ value: '', label: 'Todos los rubros' }, ...RUBROS.map(([value, label]) => ({ value, label }))] },
              { name: 'red', label: 'Red', icon: Share2, value: params.get('red') ?? '', options: [{ value: '', label: 'Todas las redes' }, ...Object.entries(REDES).map(([value, label]) => ({ value, label }))] },
            ]}
          />
          {d.failed ? (
            <p className="ws-alert" role="alert">No pudimos cargar los creadores. Puede que tu rol no tenga acceso.</p>
          ) : rows.length === 0 ? (
            <div className="ws-empty">
              <p>{d.onlyFavorites ? 'Todavía no guardaste creadores.' : 'No encontramos creadores con esos filtros.'}</p>
            </div>
          ) : (
            <div className="ws-table-wrap">
              <table className="ws-table ws-table--list">
                <thead>
                  <tr>
                    <th scope="col">Creador</th>
                    <th scope="col">Rubros</th>
                    <th scope="col">Zona</th>
                    <th scope="col">Redes (seguidores)</th>
                    <th scope="col" className="is-num">Precios</th>
                    <th scope="col"><span className="ws-sr-only">Acciones</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.alias} className={d.selected === c.alias ? 'is-selected' : undefined}>
                      <td>
                        <b>{c.nombreVisible}</b> {c.favorito && <Heart size={14} aria-label="Favorito" fill="currentColor" />}
                        <br />
                        <small>@{c.alias} · {c.titular}</small>
                        {!c.aceptaPropuestas && (
                          <>
                            {' '}
                            <StatusPill tone="muted">No toma propuestas</StatusPill>
                          </>
                        )}
                      </td>
                      <td>{c.rubros.map((r) => r.nombre).join(', ')}</td>
                      <td>{zonaText(c.zona) || '—'}</td>
                      <td>
                        {c.redes.map((r, i) => (
                          <Network key={`${r.red}-${i}`} r={r} />
                        ))}
                      </td>
                      <td className="is-num">
                        {c.precios ? (c.precios.desde === c.precios.hasta ? pesos(c.precios.desde) : `${pesos(c.precios.desde)} – ${pesos(c.precios.hasta)}`) : 'A convenir'}
                      </td>
                      <td>
                        <Link className="ws-icon-link" to={withSelected(c.alias)} aria-label={`Ver la vidriera de ${c.nombreVisible}`} title="Ver vidriera">
                          <Eye size={18} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {rows.length > 0 && (
            <p className="ws-page__lead ws-network-note">
              <BadgeCheck size={14} aria-hidden="true" /> Seguidores según Instagram. Los demás los declara cada creador.
            </p>
          )}
          <Pagination page={d.page} noun={d.page.total === 1 ? 'creador' : 'creadores'} />
        </section>

        {d.selected && !s && (
          <aside className="ws-card ws-catalog__editor">
            <p className="ws-alert" role="alert">Este creador no existe o ya no está visible.</p>
            <Link className="ws-button ws-button--outline ws-button--auto" to={withSelected(null)}>Cerrar</Link>
          </aside>
        )}
        {s && (
          <aside className="ws-card ws-catalog__editor" aria-labelledby="creator-title">
            <div className="ws-card__head">
              <h2 id="creator-title" className="ws-card__title">{s.nombreVisible}</h2>
              <Link className="ws-icon-button" to={withSelected(null)} aria-label="Cerrar">
                <X size={18} aria-hidden="true" />
              </Link>
            </div>
            <p className="ws-meta">
              @{s.alias} · {s.creador.titular}
              {zonaText(s.zona) && (
                <>
                  {' · '}
                  <MapPin size={14} aria-hidden="true" /> {zonaText(s.zona)}
                </>
              )}
            </p>
            <p className="ws-meta">{s.creador.rubros.map((r) => r.nombre).join(' · ')}</p>
            {s.creador.presentacion && <p>{s.creador.presentacion}</p>}
            {!s.creador.aceptaPropuestas && <p className="ws-alert">No está tomando propuestas por ahora.</p>}

            <div className="ws-context__group">
              <h3>Redes</h3>
              {s.creador.instagram && <InstagramCard account={s.creador.instagram} photo={`/@/${s.alias}/instagram/foto`} />}
              <ul className="ws-batches">
                {s.creador.redes.filter((r) => !r.verificadoAt).map((r) => (
                  <li key={r.url}>
                    <a href={r.url} target="_blank" rel="noopener noreferrer nofollow">{REDES[r.red] ?? r.red}</a>
                    {r.seguidoresDeclarados != null && ` · ${r.seguidoresDeclarados.toLocaleString('es-AR')} seguidores declarados (${new Date(r.declaradoAt).toLocaleDateString('es-AR')})`}
                  </li>
                ))}
              </ul>
            </div>
            <div className="ws-context__group">
              <h3>Servicios</h3>
              <ul className="ws-batches">
                {s.creador.servicios.map((x) => (
                  <li key={x.titulo}>
                    <b>{x.titulo}</b> · {x.precioDesde ? `desde ${pesos(x.precioDesde)}` : 'a convenir'}
                    {x.plazoDias ? ` · ${x.plazoDias} días` : ''}
                    {x.descripcion ? ` — ${x.descripcion}` : ''}
                  </li>
                ))}
              </ul>
              <p className="ws-page__lead">Los precios son orientativos; el real se acuerda con el creador.</p>
            </div>
            {s.creador.portfolio.length > 0 && (
              <div className="ws-context__group">
                <h3>Trabajos</h3>
                <ul className="ws-batches">
                  {s.creador.portfolio.map((t) => (
                    <li key={`${t.url}-${t.titulo}`}>
                      {t.url ? <a href={t.url} target="_blank" rel="noopener noreferrer nofollow">{t.titulo || t.url}</a> : t.titulo}
                      {t.marcaMencionada ? ` · con ${t.marcaMencionada}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {canManage && (
              <div className="ws-context__group">
                <ContactButton alias={s.alias} accepts={s.creador.aceptaPropuestas} busy={busy} />
                <FavoriteButton alias={s.alias} favorito={s.favorito} busy={busy} />
                <Link className="ws-button ws-button--auto ws-button--outline" to={`/panel/atribucion?nuevo=${encodeURIComponent(s.alias)}`}>
                  <TicketPercent size={16} aria-hidden="true" />
                  Proponer código
                </Link>
              </div>
            )}
            <ReportCreator key={`${s.alias}-${result?.ok}`} alias={s.alias} busy={busy} />
          </aside>
        )}
      </div>
    </div>
  );
}
