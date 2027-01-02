import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData } from 'react-router';
import { Archive, BellOff, Check, MessageCircle, Pin, Search, Star } from 'lucide-react';
import { BlockedChip } from '~/components/customer/Blocks';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { inboxTime } from '~/utils/chat-inbox';
import {
  CREATOR_CHAT_TABS,
  creatorChatName,
  creatorPreview,
  creatorTabOf,
  filterCreatorChats,
  mutedLabel,
  type CreatorChatRow,
  type CreatorMessage,
} from '~/utils/creator-chat';
import chatsStyles from '../styles/chats.css?url';

export const links = () => [{ rel: 'stylesheet', href: chatsStyles }];
export const meta: MetaFunction = () => [{ title: 'Chats con negocios · Wapsell' }];

const LOGIN = '/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fchats';

type Starred = CreatorMessage & { conversationId: string; destacadoEl: string };

/**
 * SSD-CRE-001 PR 4 (D-CRE-03 B) — the creator's chats with the businesses that contacted them,
 * in the App Cliente: pinned first, unread counts, search, Archivados and Destacados. Each row
 * opens the conversation. Only for a person of the Red (buyer joined to its User).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(LOGIN);
  const url = new URL(request.url);
  const tab = creatorTabOf(url.searchParams.get('tab'));
  const q = (url.searchParams.get('q') ?? '').slice(0, 80);
  const [chats, starred] = await Promise.all([
    redApi<CreatorChatRow[]>('/chats', { jwt: buyer.jwt }),
    tab === 'destacados' ? redApi<Starred[]>('/chats/destacados', { jwt: buyer.jwt }) : null,
  ]);
  if (!chats.ok && chats.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
  return data(
    {
      chats: chats.ok ? chats.data : [],
      starred: starred?.ok ? starred.data : [],
      failed: !chats.ok || (starred !== null && !starred.ok),
      tab,
      q,
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export default function CreatorChats() {
  const { chats, starred, failed, tab, q } = useLoaderData<typeof loader>();
  const rows = filterCreatorChats(chats, tab, q);
  const names = new Map(chats.map((c) => [c.id, creatorChatName(c)]));
  const tabHref = (key: string) => {
    const p = new URLSearchParams();
    if (key !== 'todos') p.set('tab', key);
    if (q && key !== 'destacados') p.set('q', q);
    const s = p.toString();
    return s ? `/cuenta/red/chats?${s}` : '/cuenta/red/chats';
  };

  return (
    <main className="wc-page wch">
      <p>
        <Link to="/cuenta/red">← Mi perfil en la Red</Link>
      </p>
      <h1 className="wc-page__title">Chats con negocios</h1>
      {tab === 'destacados' ? null : (
        <Form method="get" role="search" className="wch-search">
          <Search size={18} aria-hidden="true" />
          {tab === 'todos' ? null : <input type="hidden" name="tab" value={tab} />}
          <input type="search" name="q" defaultValue={q} placeholder="Buscar negocio…" aria-label="Buscar negocio" maxLength={80} />
        </Form>
      )}
      <nav className="wch-tabs" aria-label="Filtrar chats">
        {CREATOR_CHAT_TABS.map(([key, label]) => (
          <Link key={key} to={tabHref(key)} className={`wch-tab${tab === key ? ' is-on' : ''}`} aria-current={tab === key ? 'page' : undefined} preventScrollReset>
            {label}
          </Link>
        ))}
      </nav>

      {failed ? (
        <section className="wc-empty" role="alert">
          <h2>No pudimos cargar tus chats</h2>
          <p>Revisá tu conexión y probá de nuevo.</p>
          <div className="wc-actions">
            <Link to={tabHref(tab)} className="wc-button" reloadDocument>
              Reintentar
            </Link>
          </div>
        </section>
      ) : null}

      {!failed && chats.length === 0 ? (
        <section className="wc-empty" aria-labelledby="wcr-empty">
          <MessageCircle size={36} aria-hidden="true" />
          <h2 id="wcr-empty">Todavía no te escribió ningún negocio</h2>
          <p>Cuando un negocio te contacte desde tu vidriera, la charla aparece acá.</p>
          <div className="wc-actions">
            <Link to="/cuenta/red/vidriera" className="wc-button">
              Ver mi vidriera
            </Link>
          </div>
        </section>
      ) : null}

      {tab === 'destacados' && !failed ? (
        starred.length === 0 ? (
          <p className="wch-none">Todavía no destacaste mensajes. Tocá la ⭐ de un mensaje para guardarlo acá.</p>
        ) : (
          <ul className="wch-list">
            {starred.map((m) => (
              <li key={m.id}>
                <Link to={`/cuenta/red/chats/${m.conversationId}`} className="wch-row">
                  <Star size={20} aria-hidden="true" />
                  <span className="wch-body">
                    <span className="wch-top">
                      <b>{m.mio ? 'Vos' : (names.get(m.conversationId) ?? 'Negocio')}</b>
                      <time dateTime={m.createdAt}>{inboxTime(m.createdAt)}</time>
                    </span>
                    <span className="wch-preview">
                      <span>{m.content ?? '📎 Archivo'}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {tab !== 'destacados' && !failed && chats.length > 0 && rows.length === 0 ? (
        <p className="wch-none">{tab === 'archivados' ? 'No tenés chats archivados.' : 'No hay chats que coincidan.'}</p>
      ) : null}

      {tab !== 'destacados' && rows.length > 0 ? (
        <ul className="wch-list">
          {rows.map((r) => (
            <li key={r.id}>
              <Link to={`/cuenta/red/chats/${r.id}`} className="wch-row">
                <span className="wch-logo wcr-initial" aria-hidden="true">
                  {r.negocio.nombre.charAt(0).toUpperCase()}
                </span>
                <span className="wch-body">
                  <span className="wch-top">
                    <b>{creatorChatName(r)}</b>
                    <time dateTime={r.actualizado}>{inboxTime(r.actualizado)}</time>
                  </span>
                  <span className="wch-preview">
                    <span className={r.sinLeer > 0 ? 'is-unread' : undefined}>
                      {r.ultimoMensaje?.mio ? <Check size={14} aria-label="Enviado por vos" /> : null}
                      {creatorPreview(r)}
                    </span>
                    {r.fijado ? <Pin size={14} aria-label="Fijado" /> : null}
                    {mutedLabel(r.silenciadoHasta) ? <BellOff size={14} aria-label={mutedLabel(r.silenciadoHasta) ?? ''} /> : null}
                    {r.archivado ? <Archive size={14} aria-label="Archivado" /> : null}
                    {r.sinLeer > 0 ? (
                      <span className="wch-badge" aria-label={`${r.sinLeer} sin leer`}>
                        {r.sinLeer > 99 ? '99+' : r.sinLeer}
                      </span>
                    ) : null}
                  </span>
                  {r.bloqueada ? <BlockedChip /> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
