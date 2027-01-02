import { useEffect, useRef, useState } from 'react';
import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useFetcher, useLoaderData } from 'react-router';
import { Archive, ArrowLeft, Ban, BellOff, Bell, Flag, Paperclip, Pin, SendHorizontal, Star } from 'lucide-react';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { PollCard, type ChatPoll } from '~/components/chat/PollCard';
import { ReactionChips } from '~/components/chat/MessageActions';
import { QUICK_REACTIONS } from '~/utils/messaging';
import { useLiveSource, useLiveUpdates, useTabVisible } from '~/hooks/useLiveUpdates';
import { inboxTime } from '~/utils/chat-inbox';
import { BlockedBar } from '~/components/customer/Blocks';
import { ClosedBar } from '~/components/chat/BlockedPerson';
import { blockHref } from '~/utils/bloqueos';
import { reportHref } from '~/utils/reportes';
import {
  attachmentView,
  MUTE_CHOICES,
  muteUntil,
  mutedLabel,
  type CreatorChatRow,
  type CreatorMessage,
} from '~/utils/creator-chat';
import chatStyles from '../styles/chat.css?url';
import chatsStyles from '../styles/chats.css?url';

export const links = () => [
  { rel: 'stylesheet', href: chatStyles },
  { rel: 'stylesheet', href: chatsStyles },
];
export const meta: MetaFunction<typeof loader> = ({ loaderData: d }) => [{ title: `${d?.negocio?.nombre ?? 'Chat'} · Wapsell` }];

type Page = { negocio: { nombre: string; slug: string } | null; campana?: string | null; bloqueada?: boolean; sinEscribir?: string | null; hayMas: boolean; mensajes: CreatorMessage[] };
type ActionResult = { ok: boolean; message: string; intent: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * SSD-CRE-001 PR 4 (D-CRE-03 B) — one chat of the creator with a business: the messages (the
 * business speaks as «the business», never as a team member), send text, files, polls, ⭐, and
 * pin / archive / mute. Without a live stream for the person of the Red, it asks every few
 * seconds (useLiveUpdates without a source).
 */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const id = params.id ?? '';
  if (!buyer) return redirect(`/es/auth/login?redirectTo=${encodeURIComponent(`/cuenta/red/chats/${id}`)}`);
  if (!UUID.test(id)) throw new Response('Conversación no encontrada', { status: 404 });
  const before = new URL(request.url).searchParams.get('antes');
  const query = before && /^\d{1,18}$/.test(before) ? `?antes=${before}` : '';
  const [page, polls, list] = await Promise.all([
    redApi<Page>(`/chats/${id}/mensajes${query}`, { jwt: buyer.jwt }),
    redApi<ChatPoll[]>(`/chats/${id}/encuestas`, { jwt: buyer.jwt }),
    redApi<CreatorChatRow[]>('/chats', { jwt: buyer.jwt }),
  ]);
  if (!page.ok) {
    if (page.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
    throw new Response(page.message, { status: page.status });
  }
  const row = list.ok ? list.data.find((c) => c.id === id) : undefined;
  return data(
    {
      id,
      negocio: page.data.negocio,
      campana: page.data.campana ?? null,
      mensajes: page.data.mensajes,
      hayMas: page.data.hayMas,
      bloqueada: page.data.bloqueada === true,
      sinEscribir: page.data.sinEscribir ?? null,
      older: query !== '',
      polls: polls.ok ? polls.data : [],
      prefs: { fijado: row?.fijado ?? false, archivado: row?.archivado ?? false, silenciadoHasta: row?.silenciadoHasta ?? null },
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function action({ request, params }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fchats');
  const id = params.id ?? '';
  if (!UUID.test(id)) throw new Response('Conversación no encontrada', { status: 404 });
  const jwt = buyer.jwt;
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const messageId = text('messageId');
  const base = `/chats/${id}`;
  let result: { ok: boolean; message?: string } = { ok: false, message: 'Acción desconocida' };
  if (intent === 'enviar') {
    const content = text('content');
    if (!content) return data<ActionResult>({ ok: false, message: 'Escribí un mensaje.', intent });
    result = await redApi(`${base}/mensajes`, { method: 'POST', jwt, body: { clientMessageId: text('clientMessageId') || crypto.randomUUID(), content } });
  } else if (intent === 'leido') {
    result = await redApi(`${base}/leido`, { method: 'POST', jwt });
  } else if (intent === 'destacar' && UUID.test(messageId)) {
    result = await redApi(`${base}/mensajes/${messageId}/destacado`, { method: form.get('on') === 'si' ? 'PUT' : 'DELETE', jwt });
  } else if (intent === 'reaccionar' && UUID.test(messageId)) {
    const emoji = text('emoji');
    result = emoji
      ? await redApi(`${base}/mensajes/${messageId}/reaccion`, { method: 'PUT', jwt, body: { emoji } })
      : await redApi(`${base}/mensajes/${messageId}/reaccion`, { method: 'DELETE', jwt });
  } else if (intent === 'votar' && UUID.test(text('pollId'))) {
    result = await redApi(`${base}/encuestas/${text('pollId')}/voto`, { method: 'PUT', jwt, body: { optionIds: form.getAll('optionIds').map(String) } });
  } else if (intent === 'fijar' || intent === 'archivar') {
    const on = form.get('on') === 'si';
    result = await redApi(`${base}/preferencias`, { method: 'PUT', jwt, body: intent === 'fijar' ? { fijado: on } : { archivado: on } });
  } else if (intent === 'silenciar') {
    const choice = text('hasta');
    const until = choice === 'no' ? null : muteUntil(choice);
    if (choice !== 'no' && !until) return data<ActionResult>({ ok: false, message: 'Elegí por cuánto tiempo.', intent });
    result = await redApi(`${base}/preferencias`, { method: 'PUT', jwt, body: { silenciadoHasta: until } });
  }
  return data<ActionResult>({ ok: result.ok, message: result.ok ? '' : (result.message ?? 'No pudimos completar la operación.'), intent });
}

function Attachment({ chatId, file }: Readonly<{ chatId: string; file: { id: string; mimeType: string; filename: string } }>) {
  const href = `/cuenta/red/chats/${chatId}/adjunto/${file.id}`;
  const view = attachmentView(file.mimeType);
  if (view === 'tarjeta') return null;
  if (view === 'imagen')
    return (
      <a href={href} target="_blank" rel="noreferrer" className="wcr-media">
        <img src={href} alt={file.filename} loading="lazy" />
      </a>
    );
  if (view === 'video') return <video className="wcr-media" src={href} controls preload="metadata" />;
  if (view === 'audio') return <audio src={href} controls preload="metadata" />;
  return (
    <a href={href} className="wcr-file" download={file.filename}>
      <Paperclip size={14} aria-hidden="true" /> {file.filename}
    </a>
  );
}

export default function CreatorChat() {
  const { id, negocio, campana, mensajes, hayMas, bloqueada, sinEscribir, older, polls, prefs } = useLoaderData<typeof loader>();
  const send = useFetcher<ActionResult>();
  const act = useFetcher<ActionResult>();
  const read = useFetcher();
  const upload = useFetcher<{ ok: boolean; message: string }>();
  const [clientMessageId, setClientMessageId] = useState(() => crypto.randomUUID());
  const formRef = useRef<HTMLFormElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wallRef = useRef<HTMLDivElement>(null);
  const sending = send.state !== 'idle' || upload.state !== 'idle';

  // No live stream for a person of the Red: useLiveUpdates asks every few seconds instead.
  useLiveUpdates(useLiveSource(null), { paused: sending || older, whenHidden: false });

  // Read while in front: the newest message from the business moves «leído».
  const visible = useTabVisible();
  const newestTheirs = [...mensajes].reverse().find((m) => !m.mio)?.id ?? null;
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (older || !visible || !newestTheirs || marked.current === newestTheirs) return;
    marked.current = newestTheirs;
    read.submit({ intent: 'leido' }, { method: 'post' });
  }, [older, visible, newestTheirs, read]);

  // A sent message clears the box and takes a fresh retry key.
  useEffect(() => {
    if (send.state === 'idle' && send.data?.intent === 'enviar' && send.data.ok) {
      formRef.current?.reset();
      setClientMessageId(crypto.randomUUID());
    }
  }, [send.state, send.data]);

  // Stay at the bottom when something new arrives.
  const last = mensajes[mensajes.length - 1]?.id;
  useEffect(() => {
    if (!older) wallRef.current?.scrollTo({ top: wallRef.current.scrollHeight });
  }, [last, older]);

  const pollByMessage = new Map(polls.map((p) => [p.messageId, p]));
  const error = [send.data, act.data].find((r) => r && !r.ok)?.message ?? (upload.data && !upload.data.ok ? upload.data.message : null);
  const muted = mutedLabel(prefs.silenciadoHasta);
  const name = negocio?.nombre ?? 'Negocio';
  const react = (messageId: string, emoji: string | null) => act.submit({ intent: 'reaccionar', messageId, emoji: emoji ?? '' }, { method: 'post' });
  const toggle = (intent: string, on: boolean, extra: Record<string, string> = {}) => act.submit({ intent, on: on ? 'si' : 'no', ...extra }, { method: 'post' });

  const about = campana ? `Campaña «${campana}»` : 'Negocio de Wapsell';

  return (
    <main className="wc-page">
      <section className="chat-screen wcr-screen" aria-label={`Chat con ${name}`}>
        <header className="chat-head">
          <Link to="/cuenta/red/chats" className="chat-head__back" aria-label="Volver a mis chats">
            <ArrowLeft size={20} />
          </Link>
          <div className="chat-head__who">
            <h1>{name}</h1>
            <span className="chat-head__status">{bloqueada ? 'Bloqueado' : (muted ?? about)}</span>
          </div>
          <div className="chat-head__actions">
            <button type="button" className="chat-head__action" aria-pressed={prefs.fijado} aria-label={prefs.fijado ? 'Desfijar chat' : 'Fijar chat'} onClick={() => toggle('fijar', !prefs.fijado)}>
              <Pin size={16} aria-hidden="true" />
            </button>
            <button type="button" className="chat-head__action" aria-pressed={prefs.archivado} aria-label={prefs.archivado ? 'Desarchivar chat' : 'Archivar chat'} onClick={() => toggle('archivar', !prefs.archivado)}>
              <Archive size={16} aria-hidden="true" />
            </button>
            {muted ? (
              <button type="button" className="chat-head__action" aria-label="Volver a avisar" onClick={() => act.submit({ intent: 'silenciar', hasta: 'no' }, { method: 'post' })}>
                <Bell size={16} aria-hidden="true" />
              </button>
            ) : (
              <label className="chat-head__action">
                <BellOff size={16} aria-hidden="true" />
                <span className="sr-only">Silenciar chat</span>
                <select aria-label="Silenciar chat" value="" onChange={(e) => e.target.value && act.submit({ intent: 'silenciar', hasta: e.target.value }, { method: 'post' })}>
                  <option value="">Silenciar</option>
                  {MUTE_CHOICES.map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mensajes.length > 0 ? (
              <Link className="chat-head__action" to={reportHref({ tipo: 'CHAT', conversacionId: id })} aria-label="Reportar este chat">
                <Flag size={16} aria-hidden="true" />
              </Link>
            ) : null}
            {negocio && !bloqueada ? (
              <Link className="chat-head__action" to={blockHref({ tienda: negocio.slug, desde: id })} aria-label="Bloquear a este negocio">
                <Ban size={16} aria-hidden="true" />
              </Link>
            ) : null}
          </div>
        </header>

        <div className="chat-wall-wrap">
          <div className="chat-wall" ref={wallRef}>
            {hayMas && mensajes.length > 0 ? (
              <Link className="chat-older" to={`?antes=${mensajes[0].sequence}`} preventScrollReset>
                Ver mensajes anteriores
              </Link>
            ) : null}
            {older ? (
              <Link className="chat-older" to=".">
                Volver a los últimos
              </Link>
            ) : null}
            {mensajes.length === 0 ? <p className="wch-none">Todavía no hay mensajes.</p> : null}
            {mensajes.map((m) => {
              const poll = pollByMessage.get(m.id);
              return (
                <article key={m.id} className={`chat-bubble ${m.mio ? 'chat-bubble--mine' : 'chat-bubble--theirs'}`}>
                  {m.mio ? null : <span className="chat-bubble__author">{name}</span>}
                  {m.adjuntos?.map((file) => <Attachment key={file.id} chatId={id} file={file} />)}
                  {poll ? (
                    <PollCard poll={poll} disabled={act.state !== 'idle'} onVote={(optionIds) => act.submit({ intent: 'votar', pollId: poll.id, optionIds }, { method: 'post' })} />
                  ) : m.content ? (
                    <p className="chat-bubble__text">{m.content}</p>
                  ) : null}
                  <ReactionChips reactions={m.reacciones ?? []} onPick={(emoji) => react(m.id, emoji)} />
                  <div className="chat-bubble__foot">
                    <span className="chat-meta">
                      {bloqueada || sinEscribir ? null : (
                        <select className="wcr-react" aria-label="Reaccionar" value="" onChange={(e) => e.target.value && react(m.id, e.target.value)}>
                          <option value="">☺</option>
                          {QUICK_REACTIONS.map((emoji) => (
                            <option key={emoji} value={emoji}>
                              {emoji}
                            </option>
                          ))}
                        </select>
                      )}
                      <button type="button" className="wcr-star" aria-pressed={!!m.destacado} aria-label={m.destacado ? 'Quitar de destacados' : 'Destacar mensaje'} onClick={() => toggle('destacar', !m.destacado, { messageId: m.id })}>
                        <Star size={12} fill={m.destacado ? 'currentColor' : 'none'} aria-hidden="true" />
                      </button>
                      <time dateTime={m.createdAt}>{inboxTime(m.createdAt)}</time>
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {error ? (
          <p className="chat-error" role="alert">
            {error}
          </p>
        ) : null}

        {bloqueada && negocio ? <BlockedBar tienda={negocio.slug} desde={id} /> : null}
        {!bloqueada && sinEscribir ? <ClosedBar why={sinEscribir} /> : null}
        {bloqueada || sinEscribir ? null : (
          <send.Form method="post" className="chat-composer" ref={formRef}>
            <input type="hidden" name="intent" value="enviar" />
            <input type="hidden" name="clientMessageId" value={clientMessageId} />
            <button type="button" className="chat-head__action" aria-label="Adjuntar archivo" disabled={sending} onClick={() => fileRef.current?.click()}>
              <Paperclip size={18} aria-hidden="true" />
            </button>
            <textarea
              name="content"
              rows={1}
              maxLength={4000}
              required
              placeholder="Escribí un mensaje"
              aria-label="Mensaje"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button type="submit" className="chat-head__action" aria-label="Enviar" disabled={sending}>
              <SendHorizontal size={18} aria-hidden="true" />
            </button>
          </send.Form>
        )}
        <upload.Form method="post" encType="multipart/form-data" action={`/cuenta/red/chats/${id}/adjuntar`} hidden>
          <input
            ref={fileRef}
            type="file"
            name="archivo"
            accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,application/pdf,.doc,.docx,.xls,.xlsx,.txt,.csv"
            onChange={(e) => {
              if (e.currentTarget.files?.length) upload.submit(e.currentTarget.form);
            }}
          />
        </upload.Form>
      </section>
    </main>
  );
}
