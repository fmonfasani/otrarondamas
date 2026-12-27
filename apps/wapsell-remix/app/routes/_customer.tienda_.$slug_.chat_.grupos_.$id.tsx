import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useFetcher, useLoaderData, useSearchParams } from 'react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChartBar, Copy, LogOut, Paperclip, RefreshCw, Reply, SendHorizontal, Share2, Trash2, Users, X } from 'lucide-react';
import { Bubble, BubbleMeta, ChatAvatar, DayDivider, TypingBubble } from '~/components/chat/ChatParts';
import { useLiveSource, useLiveUpdates, useTypingNotifier } from '~/hooks/useLiveUpdates';
import { groupTypingLabel } from '~/utils/live';
import { MessageMedia, usePhotoViewer } from '~/components/chat/Media';
import { PollCard, type ChatPoll } from '~/components/chat/PollCard';
import { PollForm } from '~/components/chat/PollForm';
import {
  ComposerContext,
  DeletedText,
  MenuButton,
  MessageMenu,
  QuoteLine,
  ReactionChips,
  useJumpTo,
  usePressToOpen,
  type MessageAction,
} from '~/components/chat/MessageActions';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import {
  createCustomerGroupPoll,
  deleteCustomerGroup,
  fetchCustomerGroup,
  fetchStore,
  leaveCustomerGroup,
  reactInCustomerGroup,
  renewCustomerGroupLink,
  sendCustomerGroupMessage,
  voteInCustomerGroup,
  type CustomerGroupMessage,
} from '~/services/store.server';
import { groupInvitePath, membersLabel, reactedBy } from '~/utils/customer-groups';
import { CHAT_PHOTO_OR_VIDEO_ACCEPT, bubbleRuns, fileTooBig, groupByDay, isFileName, mediaOf, messageTime, shortText } from '~/utils/messaging';

/** Owner 2026-12-26 — one of the customer's groups: its members, its messages and its link. */
export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `${loaderData.group.nombre} | ${loaderData.store.nombre}` : 'Grupo no encontrado' },
];

const MAX_LENGTH = 2000;

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const store = await fetchStore(slug).catch(() => {
    throw new Response('No pudimos cargar la tienda.', { status: 503 });
  });
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=grupos`);
  try {
    const group = await fetchCustomerGroup(customer.jwt, slug, params.id ?? '');
    const origin = new URL(request.url).origin;
    const link = group.codigo ? `${origin}${groupInvitePath(slug, group.codigo)}` : null;
    return data({ store, customer: { nombre: customer.nombre }, group, link });
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) throw redirect(`/tienda/${slug}/chat/grupos`);
    if (error instanceof ApiError && [401, 403].includes(error.status)) throw redirect(`/tienda/${slug}/cuenta?volver=grupos`);
    throw error;
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const id = params.id ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=grupos`);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? 'send');
  try {
    if (intent === 'leave') {
      await leaveCustomerGroup(customer.jwt, slug, id);
      return redirect(`/tienda/${slug}/chat/grupos`);
    }
    if (intent === 'delete') {
      await deleteCustomerGroup(customer.jwt, slug, id);
      return redirect(`/tienda/${slug}/chat/grupos`);
    }
    if (intent === 'renew') {
      await renewCustomerGroupLink(customer.jwt, slug, id);
      return data({ ok: true, message: 'Listo: el link anterior ya no sirve.' });
    }
    // Owner 2026-12-27: any member posts a poll; everyone votes (counts only).
    if (intent === 'poll') {
      await createCustomerGroupPoll(customer.jwt, slug, id, {
        clientMessageId: String(form.get('clientMessageId') ?? '') || crypto.randomUUID(),
        question: String(form.get('question') ?? '').trim(),
        options: form.getAll('option').map((o) => String(o).trim()).filter(Boolean),
        multiple: form.get('multiple') === '1',
      });
      return data({ ok: true, message: '' });
    }
    if (intent === 'vote') {
      await voteInCustomerGroup(customer.jwt, slug, id, String(form.get('pollId') ?? ''), form.getAll('optionId').map(String));
      return data({ ok: true, message: '' });
    }
    if (intent === 'react') {
      await reactInCustomerGroup(customer.jwt, slug, id, String(form.get('messageId') ?? ''), String(form.get('emoji') ?? '') || null);
      return data({ ok: true, message: '' });
    }
    const content = String(form.get('content') ?? '').trim();
    if (!content) return data({ ok: false, message: 'Escribí un mensaje.' }, { status: 400 });
    await sendCustomerGroupMessage(
      customer.jwt,
      slug,
      id,
      String(form.get('clientMessageId') ?? '') || crypto.randomUUID(),
      content.slice(0, MAX_LENGTH),
      String(form.get('replyToMessageId') ?? '') || null,
    );
    return data({ ok: true, message: '' });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function CustomerGroupPage() {
  const { store, customer, group, link } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const send = useFetcher<typeof action>();
  const act = useFetcher<typeof action>();
  // Owner 2026-12-26: photos and files in the group, through the store chat's upload route.
  const upload = useFetcher<{ ok: boolean; message: string }>();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const fileUrl = (id: string) => `/tienda/${store.slug}/chat/adjunto/${id}`;
  const photos = useMemo(
    () =>
      group.messages.flatMap((m) =>
        m.eliminado ? [] : mediaOf(m).filter((a) => a.tipo === 'imagen').map((a) => ({ id: a.id, nombre: 'nombre' in a ? a.nombre : 'foto' })),
      ),
    [group.messages],
  );
  const { openPhoto, viewer } = usePhotoViewer(photos, fileUrl);
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [showInfo, setShowInfo] = useState(params.get('nuevo') === '1');
  const wall = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // Owner 2026-12-27: reply quoting a message and react, like the store chat.
  const react = useFetcher<typeof action>();
  const [replyTo, setReplyTo] = useState<CustomerGroupMessage | null>(null);
  const [menuFor, setMenuFor] = useState<CustomerGroupMessage | null>(null);
  const jumpTo = useJumpTo({ canLoadOlder: false, loading: false, loadOlder: () => undefined, loadedCount: group.messages.length });
  const whoWrote = (m: { mine?: boolean; mia?: boolean; autor: string | null }) => ((m.mine ?? m.mia) ? 'Vos' : (m.autor ?? store.nombre));
  const closePoll = useCallback(() => setPolling(false), []);
  const reactTo = (messageId: string, emoji: string | null) =>
    react.submit({ intent: 'react', messageId, emoji: emoji ?? '' }, { method: 'post' });
  const [polling, setPolling] = useState(false);
  const pollOf = useMemo(() => new Map(group.encuestas.map((p) => [p.messageId, p])), [group.encuestas]);
  const vote = (pollId: string, optionIds: string[]) => {
    const form = new FormData();
    form.append('intent', 'vote');
    form.append('pollId', pollId);
    for (const optionId of optionIds) form.append('optionId', optionId);
    react.submit(form, { method: 'post' });
  };
  const startReply = (message: CustomerGroupMessage) => {
    setReplyTo(message);
    boxRef.current?.focus();
  };

  // Owner 2026-12-27: what the others write arrives at once through the store chat's stream
  // (only this group's changes); without it, the page asks every few seconds.
  const live = useLiveSource(`/tienda/${store.slug}/chat/eventos`);
  const { typing } = useLiveUpdates(live, { paused: send.state !== 'idle', only: group.id });
  const writing = typing[group.id];
  const notifyTyping = useTypingNotifier(`/tienda/${store.slug}/chat/escribiendo`, group.id);

  useEffect(() => {
    wall.current?.scrollTo({ top: wall.current.scrollHeight });
  }, [group.messages.length]);

  useEffect(() => {
    if (send.state === 'idle' && send.data?.ok) {
      setDraft('');
      setReplyTo(null);
    }
  }, [send.state, send.data]);

  const share = async () => {
    if (!link) return;
    const text = `Sumate a «${group.nombre}» en ${store.nombre}: ${link}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: group.nombre, text });
        return;
      } catch {
        // Cancelled or not allowed: copying still works.
      }
    }
    await navigator.clipboard?.writeText(link);
    setCopied(true);
  };

  const days = groupByDay(group.messages);
  const sending = send.state !== 'idle';
  const others = group.miembros.length;

  return (
    <main className="store-shell store-shell--chat">
      <StoreHeader store={store} customerName={customer.nombre}>
        <Link className="cart-trigger" to={`/tienda/${store.slug}?carrito=1`}>Mi pedido</Link>
      </StoreHeader>
      <section className="chat-screen store-chat-screen" aria-label={`Grupo ${group.nombre}`}>
        <header className="chat-head">
          <Link className="chat-head__back" to={`/tienda/${store.slug}/chat/grupos`} aria-label="Volver a mis grupos">
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
          <ChatAvatar name={group.nombre} letters={group.nombre.slice(0, 2).toUpperCase()} tone="neutral" />
          <span className="chat-head__who">
            <h1>{group.nombre}</h1>
            <span className="chat-head__status">{membersLabel(others)}</span>
          </span>
          <span className="chat-head__actions">
            <button type="button" className="chat-head__action" onClick={() => setShowInfo((v) => !v)} aria-expanded={showInfo}>
              <Users size={15} aria-hidden="true" />
              <span className="chat-only-wide">Integrantes</span>
            </button>
          </span>
        </header>

        {showInfo ? (
          <aside className="store-group-info" aria-label="Integrantes y link">
            <ul>
              {group.miembros.map((m, index) => (
                <li key={`${m.nombre}-${index}`}>
                  {m.nombre}
                  {m.tienda ? <small> · la tienda</small> : null}
                  {m.yo ? <small> · vos</small> : null}
                </li>
              ))}
            </ul>
            {link ? (
              <div className="store-group-info__link">
                <p>Compartí este link para que se sumen (tienen que entrar con su cuenta de {store.nombre}):</p>
                <code>{link}</code>
                <span className="store-group-info__actions">
                  <button type="button" className="submit-order" onClick={() => void share()}>
                    <Share2 size={15} aria-hidden="true" /> Compartir
                  </button>
                  <button type="button" className="ws-link-button" onClick={() => void navigator.clipboard?.writeText(link).then(() => setCopied(true))}>
                    <Copy size={14} aria-hidden="true" /> {copied ? 'Copiado' : 'Copiar'}
                  </button>
                  <act.Form method="post">
                    <button type="submit" name="intent" value="renew" className="ws-link-button" disabled={act.state !== 'idle'}>
                      <RefreshCw size={14} aria-hidden="true" /> Cambiar link
                    </button>
                  </act.Form>
                </span>
              </div>
            ) : null}
            <act.Form
              method="post"
              onSubmit={(event) => {
                const question = group.mio ? '¿Borrar el grupo para todos?' : '¿Salir del grupo?';
                if (!window.confirm(question)) event.preventDefault();
              }}
            >
              {group.mio ? (
                <button type="submit" name="intent" value="delete" className="ws-link-button store-group-info__danger">
                  <Trash2 size={14} aria-hidden="true" /> Borrar grupo
                </button>
              ) : (
                <button type="submit" name="intent" value="leave" className="ws-link-button store-group-info__danger">
                  <LogOut size={14} aria-hidden="true" /> Salir del grupo
                </button>
              )}
            </act.Form>
            {act.data?.message ? <output className={act.data.ok ? 'form-success' : 'form-error'}>{act.data.message}</output> : null}
          </aside>
        ) : null}

        <div className="chat-wall-wrap">
          <div className="chat-wall" ref={wall} aria-live="polite">
            {group.messages.length === 0 ? <p className="store-groups__empty">Todavía no hay mensajes. ¡Escribí el primero!</p> : null}
            {days.map((day) => {
              const runs = bubbleRuns(day.items, (m) => (m.mine ? 'me' : (m.autor ?? 'otro')));
              return (
                <div key={day.key} className="chat-day-group">
                  <DayDivider label={day.label} />
                  {day.items.map((message, index) => (
                    <GroupBubble
                      key={message.id}
                      message={message}
                      run={runs[index]}
                      fileUrl={fileUrl}
                      quoteWho={message.respuesta ? whoWrote(message.respuesta) : ''}
                      onOpenMenu={() => setMenuFor(message)}
                      onReact={(emoji) => reactTo(message.id, emoji)}
                      onQuote={jumpTo}
                      onOpenPhoto={openPhoto}
                      poll={pollOf.get(message.id) ?? null}
                      onVote={vote}
                      voting={react.state !== 'idle'}
                    />
                  ))}
                </div>
              );
            })}
            {writing ? <TypingBubble label={groupTypingLabel(writing)} /> : null}
          </div>
        </div>

        {send.state === 'idle' && send.data && !send.data.ok ? <output className="chat-error">{send.data.message}</output> : null}
        {react.state === 'idle' && react.data && !react.data.ok ? <output className="chat-error">{react.data.message}</output> : null}
        {menuFor ? (
          <MessageMenu
            preview={menuFor.eliminado ? '' : shortText(menuFor.content) || 'Foto o archivo'}
            myReaction={menuFor.reacciones?.find((r) => r.mia)?.emoji ?? null}
            onReact={menuFor.eliminado ? null : (emoji) => reactTo(menuFor.id, emoji)}
            actions={groupActions(menuFor, startReply)}
            confirmDelete={null}
            onClose={() => setMenuFor(null)}
          />
        ) : null}
        {polling ? (
          <div className="store-group-poll" role="region" aria-label="Nueva encuesta">
            <div className="store-group-poll__head">
              <b>Nueva encuesta</b>
              <button type="button" className="chat-context__close" aria-label="Cerrar" onClick={() => setPolling(false)}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <PollForm fields={{ intent: 'poll' }} onDone={closePoll} />
          </div>
        ) : null}
        {replyTo ? (
          <ComposerContext kind="reply" who={whoWrote(replyTo)} text={shortText(replyTo.content) || 'Archivo'} onClose={() => setReplyTo(null)} />
        ) : null}
        {upload.state !== 'idle' ? <output className="chat-sending">Enviando…</output> : null}
        {fileProblem ? <output className="chat-error">{fileProblem}</output> : null}
        {upload.state === 'idle' && upload.data && !upload.data.ok ? <output className="chat-error">{upload.data.message}</output> : null}
        <send.Form method="post" className="chat-composer">
          <input type="hidden" name="replyToMessageId" value={replyTo?.id ?? ''} />
          <button
            type="button"
            className="chat-round"
            aria-label="Mandar una foto o un archivo"
            onClick={() => fileRef.current?.click()}
            disabled={upload.state !== 'idle'}
          >
            <Paperclip size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="chat-round"
            aria-label="Crear una encuesta"
            aria-expanded={polling}
            onClick={() => setPolling((open) => !open)}
          >
            <ChartBar size={20} aria-hidden="true" />
          </button>
          <textarea
            ref={boxRef}
            name="content"
            aria-label="Mensaje"
            placeholder="Escribí un mensaje"
            rows={1}
            maxLength={MAX_LENGTH}
            value={draft}
            onChange={(event) => {
              setDraft(event.currentTarget.value);
              if (event.currentTarget.value.trim()) notifyTyping();
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && replyTo) {
                event.preventDefault();
                setReplyTo(null);
              }
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                if (draft.trim() && !sending) send.submit(event.currentTarget.form);
              }
            }}
          />
          <button type="submit" className="chat-round chat-send" aria-label="Enviar" disabled={sending || !draft.trim()}>
            <SendHorizontal size={20} aria-hidden="true" />
          </button>
        </send.Form>
        {viewer}
        <upload.Form method="post" encType="multipart/form-data" action={`/tienda/${store.slug}/chat/adjuntar`} hidden>
          <input type="hidden" name="grupo" value={group.id} />
          <input
            ref={fileRef}
            type="file"
            name="archivo"
            aria-label="Foto, video o archivo"
            accept={`${CHAT_PHOTO_OR_VIDEO_ACCEPT},application/pdf`}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              const problem = file ? fileTooBig(file) : null;
              setFileProblem(problem);
              if (file && !problem) upload.submit(event.currentTarget.form);
              event.currentTarget.value = '';
            }}
          />
        </upload.Form>
      </section>
    </main>
  );
}

/** One message of the group: who wrote it, the quote it answers, its media and reactions. */
function GroupBubble({
  message,
  run,
  fileUrl,
  quoteWho,
  onOpenMenu,
  onReact,
  onQuote,
  onOpenPhoto,
  poll,
  onVote,
  voting,
}: Readonly<{
  message: CustomerGroupMessage;
  run: { cont: boolean; tail: boolean };
  fileUrl: (id: string) => string;
  quoteWho: string;
  onOpenMenu: () => void;
  onReact: (emoji: string | null) => void;
  onQuote: (messageId: string) => void;
  onOpenPhoto: (id: string) => void;
  poll: ChatPoll | null;
  onVote: (pollId: string, optionIds: string[]) => void;
  voting: boolean;
}>) {
  const press = usePressToOpen(onOpenMenu);
  const deleted = Boolean(message.eliminado);
  const files = deleted ? [] : mediaOf(message);
  let text: string | null = deleted ? null : message.content;
  if (!deleted && isFileName(message.content, files)) text = null;
  // A poll shows as its card (the question is in it), not as the «📊 …» text.
  if (poll) text = null;
  const quote = message.respuesta && !deleted ? message.respuesta : null;
  return (
    <Bubble
      id={message.id}
      mine={message.mine}
      run={run}
      author={message.mine || run.cont ? null : message.autor}
      text={text}
      deleted={deleted}
      press={press}
      menu={<MenuButton onClick={onOpenMenu} />}
      top={quote ? <QuoteLine who={quoteWho} quote={quote} mine={quote.mia} onOpen={() => onQuote(quote.id)} /> : null}
      meta={<BubbleMeta time={messageTime(message.createdAt)} dateTime={message.createdAt} edited={Boolean(message.editado)} />}
      reactions={
        message.reacciones?.length && !deleted ? (
          <ReactionChips reactions={message.reacciones} onPick={onReact} titleOf={(chip) => reactedBy(message, chip.emoji)} />
        ) : null
      }
    >
      {poll && !deleted ? <PollCard poll={poll} disabled={voting} onVote={(optionIds) => onVote(poll.id, optionIds)} /> : null}
      {files.length > 0 ? <MessageMedia items={files} fileUrl={fileUrl} mine={message.mine} onOpenPhoto={onOpenPhoto} /> : null}
      {deleted ? <DeletedText mine={message.mine} /> : null}
    </Bubble>
  );
}

/** What a member can do with a message: reply quoting it, and copy its text. */
function groupActions(message: CustomerGroupMessage, reply: (m: CustomerGroupMessage) => void): MessageAction[] {
  if (message.eliminado) return [];
  const actions: MessageAction[] = [{ key: 'reply', label: 'Responder', icon: <Reply size={18} aria-hidden="true" />, run: () => reply(message) }];
  if (message.content) {
    actions.push({
      key: 'copy',
      label: 'Copiar',
      icon: <Copy size={18} aria-hidden="true" />,
      run: () => {
        navigator.clipboard?.writeText(message.content ?? '').catch(() => {
          // Nothing to do: the browser did not let us copy.
        });
      },
    });
  }
  return actions;
}
