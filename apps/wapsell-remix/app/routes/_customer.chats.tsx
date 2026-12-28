import { useEffect } from 'react';
import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData } from 'react-router';
import { Check, MessageCircle, Search, ShoppingBag } from 'lucide-react';
import { buyerApi, getBuyer } from '~/services/buyer-session.server';
import { BrandMark } from '~/components/brand/BrandMark';
import { BlockedChip } from '~/components/customer/Blocks';
import { storeLogoUrl } from '~/utils/marca';
import { orderStateLabel, orderTitle } from '~/utils/order-card';
import { filterInbox, INBOX_TABS, inboxTabOf, inboxTime, previewOf, type InboxRow } from '~/utils/chat-inbox';
import { trackP02 } from '~/utils/tiendas';
import { BUYER_PUSH_SETTINGS, ensurePushSubscription } from '~/utils/push';
import { AlertsOffer } from '~/components/alerts/AlertsOffer';
import chatsStyles from '../styles/chats.css?url';

export const links = () => [{ rel: 'stylesheet', href: chatsStyles }];
export const meta: MetaFunction = () => [{ title: 'Chat · Wapsell' }];

/**
 * P04-V02 — «Chat», the buyer's conversations with every store in one list (Owner, 2026-12-10):
 * search, tabs Todos / Pedidos / No leídos, the last message, unread count and the order in
 * course. Each row opens that store's chat.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fchats');
  const url = new URL(request.url);
  const result = await buyerApi<{ chats: InboxRow[] }>('/chats', { jwt: buyer.jwt });
  return data(
    {
      chats: result.ok ? result.data.chats : [],
      failed: !result.ok,
      tab: inboxTabOf(url.searchParams.get('tab')),
      q: (url.searchParams.get('q') ?? '').slice(0, 80),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export default function Chats() {
  const { chats, failed, tab, q } = useLoaderData<typeof loader>();
  const rows = filterInbox(chats, tab, q);
  useEffect(() => trackP02('chat_opened', { conversaciones: chats.length }), [chats.length]);
  // Owner 2026-12-28: once allowed, stores the buyer joined later hear this browser too.
  useEffect(() => {
    void ensurePushSubscription(BUYER_PUSH_SETTINGS);
  }, []);
  const tabHref = (key: string) => {
    const p = new URLSearchParams();
    if (key !== 'todos') p.set('tab', key);
    if (q) p.set('q', q);
    const s = p.toString();
    return s ? `/chats?${s}` : '/chats';
  };

  return (
    <main className="wc-page wch">
      <h1 className="wc-page__title">Chat</h1>
      {chats.length > 0 ? (
        <AlertsOffer
          settingsUrl={BUYER_PUSH_SETTINGS}
          text="Activá los avisos y te avisamos cuando una tienda te responda, aunque Wapsell esté cerrado."
        />
      ) : null}
      <Form method="get" role="search" className="wch-search">
        <Search size={18} aria-hidden="true" />
        {tab === 'todos' ? null : <input type="hidden" name="tab" value={tab} />}
        <input type="search" name="q" defaultValue={q} placeholder="Buscar conversación…" aria-label="Buscar conversación" maxLength={80} />
      </Form>
      <nav className="wch-tabs" aria-label="Filtrar conversaciones">
        {INBOX_TABS.map(([key, label]) => (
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
        <section className="wc-empty" aria-labelledby="wch-empty">
          <MessageCircle size={36} aria-hidden="true" />
          <h2 id="wch-empty">Todavía no hablaste con ninguna tienda</h2>
          <p>Entrá a una tienda y tocá «Escribir a la tienda» para empezar.</p>
          <div className="wc-actions">
            <Link to="/tiendas" className="wc-button">
              Ir a Tiendas
            </Link>
          </div>
        </section>
      ) : null}

      {!failed && chats.length > 0 && rows.length === 0 ? <p className="wch-none">No hay conversaciones que coincidan.</p> : null}

      {rows.length > 0 ? (
        <ul className="wch-list">
          {rows.map((r) => (
            <li key={r.tienda.slug}>
              <Link to={`/tienda/${r.tienda.slug}/chat?desde=chats`} className="wch-row" onClick={() => trackP02('conversation_selected', { tienda: r.tienda.slug, noLeidos: r.noLeidos })}>
                <BrandMark
                  logo={r.tienda.marca?.logo}
                  paleta={r.tienda.marca?.paleta}
                  nombre={r.tienda.nombre}
                  src={r.tienda.marca?.logo?.tipo === 'IMAGEN' ? storeLogoUrl(r.tienda.slug, r.tienda.marca.logo.version) : null}
                  size={52}
                  className="wch-logo"
                />
                <span className="wch-body">
                  <span className="wch-top">
                    <b>{r.tienda.nombre}</b>
                    {r.ultimo ? <time dateTime={r.ultimo.at}>{inboxTime(r.ultimo.at)}</time> : null}
                  </span>
                  <span className="wch-preview">
                    <span className={r.noLeidos > 0 ? 'is-unread' : undefined}>
                      {r.ultimo?.mio ? <Check size={14} aria-label="Enviado por vos" /> : null}
                      {previewOf(r)}
                    </span>
                    {r.noLeidos > 0 ? (
                      <span className="wch-badge" aria-label={`${r.noLeidos} sin leer`}>
                        {r.noLeidos > 99 ? '99+' : r.noLeidos}
                      </span>
                    ) : null}
                  </span>
                  {r.bloqueada ? <BlockedChip /> : null}
                  {r.pedido ? (
                    <span className="wch-order">
                      <ShoppingBag size={13} aria-hidden="true" /> {orderTitle(r.pedido.numero)} · {orderStateLabel(r.pedido.estado)}
                    </span>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </main>
  );
}
