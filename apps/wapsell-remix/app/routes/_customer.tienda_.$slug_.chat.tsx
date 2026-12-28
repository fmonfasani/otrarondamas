import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Link, useFetcher, useLoaderData, useSearchParams } from 'react-router';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowLeft, Bell, BellRing, Bold, Camera, Clock, Code, Contact, Copy, ImageIcon, Info, Italic, LayoutGrid, List, ListOrdered, PackageSearch, Paperclip, Pencil, Plus, Reply, SendHorizontal, ShoppingBag, ShoppingCart, Store, Strikethrough, Tag, Type, Underline, UserRound, Users } from 'lucide-react';
import { contactText, inputDateTime, scheduledLabel, toggleList, toggleStyle, type ChatStyle, type Edit } from '~/utils/chat-format';
import { rememberAdded } from '~/utils/cart-storage';
import { trackP02 } from '~/utils/tiendas';
import {
  ProductCardHead,
  EmojiButton,
  MessageMedia,
  MicButton,
  MicDenied,
  RecorderBar,
  insertAtCursor,
  usePhotoViewer,
  useVoiceRecorder,
} from '~/components/chat/Media';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ProductAsk, StoreProfile, openNowLabel } from '~/components/chat/StoreChatExtras';
import { ChatMenu } from '~/components/chat/ChatMenu';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer, signOutCookie } from '~/services/customer-session.server';
import {
  addToServerCart,
  cancelCustomerScheduled,
  fetchCustomerPolls,
  fetchCustomerScheduled,
  voteCustomerPoll,
  scheduleCustomerMessage,
  deleteCustomerMessage,
  editCustomerMessage,
  fetchCustomerChat,
  fetchStore,
  reactAsCustomer,
  sendCustomerMessage,
  sendCustomerProduct,
  type CustomerChat,
} from '~/services/store.server';
import { storeMark } from '~/utils/store';
import {
  CHAT_DOCUMENT_ACCEPT,
  CHAT_PHOTO_OR_VIDEO_ACCEPT,
  bubbleRuns,
  canStillDelete,
  canStillEdit,
  fileTooBig,
  groupByDay,
  isFileName,
  mediaOf,
  messageTime,
  shortText,
} from '~/utils/messaging';
import { BlockedBar } from '~/components/customer/Blocks';
import { ClosedBar } from '~/components/chat/BlockedPerson';
import { NoticeLine, OrderCard } from '~/components/chat/OrderCard';
import { PollCard, type ChatPoll } from '~/components/chat/PollCard';
import {
  Bubble,
  BubbleMeta,
  ChatAvatar,
  ChatEmpty,
  DayDivider,
  NewBelow,
  TypingBubble,
  growTextarea,
  useTouchScreen,
} from '~/components/chat/ChatParts';
import { orderCardOf } from '~/utils/order-card';
import {
  ComposerContext,
  DeletedText,
  AutoTag,
  ForwardedTag,
  MenuButton,
  MessageMenu,
  QuoteLine,
  ReactionChips,
  useJumpTo,
  usePressToOpen,
  type MessageAction,
} from '~/components/chat/MessageActions';
import { useLiveSource, useLiveUpdates, useTabVisible, useTypingNotifier } from '~/hooks/useLiveUpdates';
import { useStickToBottom } from '~/hooks/useStickToBottom';
import { playChime, titleWithCount } from '~/utils/alerts';
import { keepSlidOut, useWhenBackOnline } from '~/hooks/useRetry';
import { ALERTS_CHANGED, askForAlerts, currentAlertsOffer, ensurePushSubscription, storePushSettings } from '~/utils/push';

/**
 * Chat of the store customer with the Business — /tienda/:slug/chat (STORE-V1-04).
 * The first message opens a conversation with the Owner (OR-B4-031), who answers from
 * Mensajes in the panel. Answers and «escribiendo…» appear at once through the page's own
 * stream (E1, chat/eventos); the token stays on the server. Without the stream, every 5 s.
 * Paquete 2: it looks like the panel's chat, and fills the phone's screen like WhatsApp.
 */

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `Mensajes | ${loaderData.store.nombre}` : 'Tienda no encontrada' },
];

const MAX_LENGTH = 2000;

/** P04-V02: keep «came from the inbox» through the store's sign-in. */
const chatBack = (request: Request) => (new URL(request.url).searchParams.get('desde') === 'chats' ? 'chat-bandeja' : 'chat');

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const store = await fetchStore(slug).catch(() => {
    throw new Response('No pudimos cargar la tienda.', { status: 503 });
  });
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=${chatBack(request)}`);
  try {
    const [chat, scheduled, polls] = await Promise.all([
      fetchCustomerChat(customer.jwt, slug, new URL(request.url).searchParams.get('antes')),
      // Composer stage 2: what the customer left programmed and the store's polls (the chat works without them).
      fetchCustomerScheduled(customer.jwt, slug).catch(() => []),
      fetchCustomerPolls(customer.jwt, slug).catch(() => [] as ChatPoll[]),
    ]);
    return data({ store, customer: { nombre: customer.nombre }, chat, scheduled, polls, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
      // `error`: the account page asks instead of coming in by itself, or the two would go in circles.
      throw redirect(`/tienda/${slug}/cuenta?volver=${chatBack(request)}&error=sesion`, { headers: { 'Set-Cookie': await signOutCookie(request) } });
    }
    return data({
      store,
      customer: { nombre: customer.nombre },
      chat: { conversationId: null, messages: [] } as CustomerChat,
      scheduled: [],
      polls: [] as ChatPoll[],
      error: 'No pudimos cargar tus mensajes. Probá de nuevo en unos minutos.',
    });
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=chat`);
  const form = await request.formData();
  if (form.get('intent') === 'cart-add') {
    try {
      await addToServerCart(customer.jwt, String(form.get('productoId') ?? ''));
      return data({ ok: true, message: '', added: String(form.get('productoId') ?? '') });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
      throw error;
    }
  }
  // E4: react, edit or delete one message of the chat.
  const intent = String(form.get('intent') ?? 'send');
  // E6b «+ Productos»: the customer asks about a product of the store.
  if (intent === 'product') {
    try {
      await sendCustomerProduct(customer.jwt, slug, String(form.get('clientMessageId') ?? '') || crypto.randomUUID(), String(form.get('productoId') ?? ''));
      return data({ ok: true, message: '', added: '' });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
      throw error;
    }
  }
  // Composer stage 2: the customer's vote in one of the store's polls.
  if (intent === 'vote') {
    try {
      await voteCustomerPoll(customer.jwt, slug, String(form.get('pollId') ?? ''), form.getAll('optionId').map(String));
      return data({ ok: true, message: '', added: '' });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
      throw error;
    }
  }
  // Composer stage 2: program a message for later, or cancel one before it goes out.
  if (intent === 'schedule' || intent === 'cancel-scheduled') {
    try {
      if (intent === 'schedule') {
        await scheduleCustomerMessage(customer.jwt, slug, String(form.get('content') ?? '').trim(), String(form.get('sendAt') ?? ''));
        return data({ ok: true, message: '', added: 'scheduled' });
      }
      await cancelCustomerScheduled(customer.jwt, slug, String(form.get('scheduledId') ?? ''));
      return data({ ok: true, message: '', added: '' });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
      throw error;
    }
  }
  const messageId = String(form.get('messageId') ?? '');
  if (intent === 'react' || intent === 'delete') {
    try {
      if (intent === 'react') await reactAsCustomer(customer.jwt, slug, messageId, String(form.get('emoji') ?? '') || null);
      else await deleteCustomerMessage(customer.jwt, slug, messageId);
      return data({ ok: true, message: '', added: '' });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
      throw error;
    }
  }
  const content = String(form.get('content') ?? '').trim();
  const clientMessageId = String(form.get('clientMessageId') ?? '');
  if (!content) return data({ ok: false, message: 'Escribí un mensaje.', added: '' }, { status: 400 });
  if (content.length > MAX_LENGTH) {
    return data({ ok: false, message: `El mensaje puede tener hasta ${MAX_LENGTH} caracteres.`, added: '' }, { status: 400 });
  }
  if (intent === 'edit') {
    try {
      await editCustomerMessage(customer.jwt, slug, messageId, content);
      return data({ ok: true, message: '', added: '' });
    } catch (error) {
      if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
      throw error;
    }
  }
  if (!clientMessageId) return data({ ok: false, message: 'No pudimos enviar el mensaje.', added: '' }, { status: 400 });
  try {
    await sendCustomerMessage(customer.jwt, slug, clientMessageId, content, String(form.get('replyToMessageId') ?? '') || null);
    return data({ ok: true, message: '', added: '' });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message, added: '' }, { status: error.status });
    if (error instanceof Response) throw error;
    // Paquete 1 F3: the API did not answer — keep the text for «Reintentar».
    return data({ ok: false, message: 'No se pudo enviar. Revisá tu conexión y reintentá.', added: '' }, { status: 503 });
  }
}

type FilePick = 'foto' | 'camara' | 'archivo';

/**
 * What each option lets the customer pick. The API checks every file again by its content:
 * photos, videos, PDF and (composer stage 1) Word, Excel, text and CSV.
 */
const FILE_PICKS: Record<FilePick, string> = {
  foto: CHAT_PHOTO_OR_VIDEO_ACCEPT,
  camara: CHAT_PHOTO_OR_VIDEO_ACCEPT,
  archivo: CHAT_DOCUMENT_ACCEPT,
};

/** Composer stage 1 — the format bar: B, I, U, S, bullets, numbers and code. */
const FORMAT_TOOLS: { key: ChatStyle | 'ul' | 'ol'; label: string; icon: typeof Bold }[] = [
  { key: 'b', label: 'Negrita', icon: Bold },
  { key: 'i', label: 'Cursiva', icon: Italic },
  { key: 'u', label: 'Subrayado', icon: Underline },
  { key: 's', label: 'Tachado', icon: Strikethrough },
  { key: 'ul', label: 'Viñetas', icon: List },
  { key: 'ol', label: 'Lista numerada', icon: ListOrdered },
  { key: 'code', label: 'Texto de código', icon: Code },
];

type ContactPicker = {
  select: (
    props: string[],
    options: { multiple: boolean },
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
};

export default function CustomerChat() {
  const fromInbox = useSearchParams()[0].get('desde') === 'chats';
  const { store, customer, chat: newest, scheduled, polls, error } = useLoaderData<typeof loader>();
  const pollOf = useMemo(() => new Map(polls.map((p) => [p.messageId, p])), [polls]);
  // Paquete 1 F2: older pages the customer asked for, above the newest page (which stays live).
  const olderPage = useFetcher<typeof loader>();
  const [older, setOlder] = useState<typeof newest.messages>([]);
  const [olderMore, setOlderMore] = useState<boolean | null>(null);
  const wall = useRef<HTMLDivElement>(null);
  const keepScroll = useRef<number | null>(null);
  useEffect(() => {
    const page = olderPage.data?.chat;
    if (olderPage.state !== 'idle' || !page) return;
    const el = wall.current;
    keepScroll.current = el ? el.scrollHeight - el.scrollTop : null;
    setOlder((current) => {
      const known = new Set(current.map((m) => m.id));
      return [...page.messages.filter((m) => !known.has(m.id)), ...current];
    });
    setOlderMore(Boolean(page.hayMas));
  }, [olderPage.state, olderPage.data]);
  useEffect(() => {
    // Stay on the same message while older ones appear above it.
    const el = wall.current;
    if (el && keepScroll.current !== null) el.scrollTop = el.scrollHeight - keepScroll.current;
    keepScroll.current = null;
  }, [older]);
  // A message that slides out of the newest page (a new one came in) stays with the older ones.
  const previousNewest = useRef(newest.messages);
  useEffect(() => {
    const before = previousNewest.current;
    previousNewest.current = newest.messages;
    if (older.length === 0 || newest.messages.length === 0) return;
    setOlder((current) => keepSlidOut(current, before, newest.messages));
  }, [newest.messages, older.length]);
  const chat = useMemo(() => {
    const known = new Set(newest.messages.map((m) => m.id));
    return { ...newest, messages: [...older.filter((m) => !known.has(m.id)), ...newest.messages] };
  }, [newest, older]);
  const canLoadOlder = (olderMore ?? newest.hayMas) === true;
  const loadOlder = () => {
    const oldest = chat.messages[0]?.id;
    if (oldest && olderPage.state === 'idle') olderPage.load(`/tienda/${store.slug}/chat?antes=${encodeURIComponent(oldest)}`);
  };
  const send = useFetcher<typeof action>();
  const cart = useFetcher<typeof action>();
  // OR-B4-063: the number on the bar counts it too.
  useEffect(() => {
    if (cart.data?.ok && cart.data.added) rememberAdded(store.slug, { productoId: cart.data.added });
  }, [cart.data, store.slug]);
  const upload = useFetcher<{ ok: boolean; message: string }>();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  // E6b: the store's profile sheet and «+ Productos».
  const [showProfile, setShowProfile] = useState(false);
  const [asking, setAsking] = useState(false);
  const ask = useFetcher<typeof action>();
  useEffect(() => {
    if (ask.state === 'idle' && ask.data?.ok) setAsking(false);
  }, [ask.state, ask.data]);
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState('');
  const [clientMessageId, setClientMessageId] = useState(() => newMessageId());
  const sending = send.state !== 'idle';
  // E4: an edit goes out through `send` too, but it is not a new bubble.
  const pending = sending && send.formData?.get('intent') !== 'edit' ? String(send.formData?.get('content') ?? '').trim() : '';
  const act = useFetcher<typeof action>();
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const jumpTo = useJumpTo({
    canLoadOlder: (olderMore ?? newest.hayMas) === true,
    loading: olderPage.state !== 'idle',
    loadOlder: () => {
      const oldest = chat.messages[0]?.id;
      if (oldest) olderPage.load(`/tienda/${store.slug}/chat?antes=${encodeURIComponent(oldest)}`);
    },
    loadedCount: chat.messages.length,
  });
  const whoWrote = (m: { mine?: boolean; mia?: boolean }) => (m.mine ?? m.mia ? 'Vos' : store.nombre);
  const react = (messageId: string, emoji: string | null) =>
    act.submit({ intent: 'react', messageId, emoji: emoji ?? '' }, { method: 'post' });
  const startEdit = (message: ChatMessage) => {
    setReplyTo(null);
    setEditing(message);
    setDraft(message.content ?? '');
    requestAnimationFrame(() => {
      const box = boxRef.current;
      if (!box) return;
      growTextarea(box);
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
    });
  };
  const stopEdit = () => {
    setEditing(null);
    setDraft('');
    growTextarea(boxRef.current, true);
  };
  const startReply = (message: ChatMessage) => {
    if (editing) stopEdit();
    setReplyTo(message);
    boxRef.current?.focus();
  };
  const touch = useTouchScreen();
  // E5: a file over its limit is said before uploading it.
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const uploadAction = `/tienda/${store.slug}/chat/adjuntar`;
  // E5: the voice note goes like a file, marked as coming from the microphone.
  const voice = useVoiceRecorder(({ file, seconds }) => {
    const form = new FormData();
    form.append('archivo', file, file.name);
    form.append('voz', '1');
    form.append('duracion', String(seconds));
    upload.submit(form, { method: 'post', encType: 'multipart/form-data', action: uploadAction });
  });
  const fileUrl = (id: string) => `/tienda/${store.slug}/chat/adjunto/${id}`;
  // E5: the chat's photos, to go through them full screen.
  const photos = useMemo(
    () =>
      chat.messages.flatMap((m) =>
        m.eliminado ? [] : mediaOf(m).filter((a) => a.tipo === 'imagen').map((a) => ({ id: a.id, nombre: 'nombre' in a ? a.nombre : 'foto' })),
      ),
    [chat.messages],
  );
  const { openPhoto, viewer } = usePhotoViewer(photos, fileUrl);
  // Composer stage 1: the «A» opens the format bar; each tool edits the text around the selection.
  const [formatOpen, setFormatOpen] = useState(false);
  // Composer stage 2: «Programar mensaje» — the box's text goes at the chosen day and time.
  const plan = useFetcher<typeof action>();
  const [planning, setPlanning] = useState(false);
  const [planAt, setPlanAt] = useState('');
  useEffect(() => {
    if (plan.state !== 'idle' || !plan.data?.ok) return;
    setPlanning(false);
    if (plan.data.added === 'scheduled') {
      setDraft('');
      growTextarea(boxRef.current, true);
    }
  }, [plan.state, plan.data]);
  const schedule = () => {
    const when = new Date(planAt);
    if (!draft.trim() || Number.isNaN(when.getTime())) return;
    plan.submit({ intent: 'schedule', content: draft, sendAt: when.toISOString() }, { method: 'post' });
  };
  const applyEdit = (change: (value: string, start: number, end: number) => Edit) => {
    const box = boxRef.current;
    if (!box) return;
    const next = change(
      box.value,
      box.selectionStart ?? box.value.length,
      box.selectionEnd ?? box.value.length,
    );
    box.value = next.value;
    setDraft(next.value);
    box.focus();
    box.setSelectionRange(next.start, next.end);
    growTextarea(box);
  };
  const format = (key: ChatStyle | 'ul' | 'ol') =>
    applyEdit((value, start, end) =>
      key === 'ul' || key === 'ol'
        ? toggleList(value, start, end, key)
        : toggleStyle(value, start, end, key),
    );
  const putInBox = (text: string) => {
    const box = boxRef.current;
    if (!box) return;
    const value = box.value.trim() ? `${box.value.trimEnd()}\n${text}` : text;
    box.value = value;
    setDraft(value);
    box.focus();
    box.setSelectionRange(value.length, value.length);
    growTextarea(box);
  };
  // «Contacto»: the phone's contact list where the browser has one (Android), else a template.
  const shareContact = async () => {
    setMenuOpen(false);
    const picker = (navigator as Navigator & { contacts?: ContactPicker }).contacts;
    if (!picker) {
      putInBox(contactText('Nombre', 'Teléfono'));
      return;
    }
    try {
      const [picked] = await picker.select(['name', 'tel'], { multiple: false });
      if (picked) putInBox(contactText(picked.name?.[0] ?? '', picked.tel?.[0] ?? ''));
    } catch {
      // Closed without choosing: nothing to add.
    }
  };
  const addEmoji = (emoji: string) => {
    const box = boxRef.current;
    if (!box) return;
    setDraft(insertAtCursor(box, emoji));
    growTextarea(box);
  };

  // E1: the store's answers and «escribiendo…» at once — also with the tab in the background
  // (E2), so the title can count them; reading happens only when the customer looks.
  const live = useLiveSource(`/tienda/${store.slug}/chat/eventos`);
  const { typing } = useLiveUpdates(live, { paused: sending, whenHidden: true });
  const storeTyping = Object.keys(typing).length > 0;
  const notifyTyping = useTypingNotifier(`/tienda/${store.slug}/chat/escribiendo`, null);

  // E2: read while in front; count, title and chime while in the background.
  const visible = useTabVisible();
  const fromStore = chat.messages.filter((m) => !m.mine);
  const newestFromStore = fromStore[fromStore.length - 1]?.id ?? null;
  const markedRead = useRef<string | null>(null);
  useEffect(() => {
    if (!visible || !newestFromStore || markedRead.current === newestFromStore) return;
    markedRead.current = newestFromStore;
    fetch(`/tienda/${store.slug}/chat/leido`, { method: 'POST', credentials: 'same-origin' }).catch(() => {
      // Best-effort: the next look marks it.
    });
  }, [visible, newestFromStore, store.slug]);
  const seenFromStore = useRef(fromStore.length);
  const unseenBefore = useRef(0);
  useEffect(() => {
    if (visible) {
      seenFromStore.current = fromStore.length;
      unseenBefore.current = 0;
      document.title = titleWithCount(document.title, 0);
      return;
    }
    const unseen = Math.max(0, fromStore.length - seenFromStore.current);
    if (unseen > unseenBefore.current) playChime();
    unseenBefore.current = unseen;
    document.title = titleWithCount(document.title, unseen);
  }, [visible, fromStore.length]);

  // Sent: clear the box and take a new retry key (a failed send keeps both, so retrying
  // the same message cannot duplicate it).
  useEffect(() => {
    if (send.state === 'idle' && send.data?.ok) {
      setDraft('');
      setClientMessageId(newMessageId());
      setReplyTo(null);
      setEditing(null);
      growTextarea(boxRef.current, true);
    }
  }, [send.state, send.data]);

  // Paquete 2 A6: follow the newest message while at the bottom; «↓ N nuevos» while reading above.
  const items = useMemo(() => chat.messages.map((m) => ({ id: m.id, mine: Boolean(m.mine) })), [chat.messages]);
  const { unseen, away, toBottom } = useStickToBottom(wall, items, { extraBelow: storeTyping || Boolean(pending) });

  // `false` only when it goes by itself (back online): browsers ask only after a tap.
  const submit = (byHand: unknown = true) => {
    if (!draft.trim() || sending) return;
    if (editing) {
      send.submit({ intent: 'edit', messageId: editing.id, content: draft }, { method: 'post' });
      return;
    }
    send.submit({ content: draft, clientMessageId, replyToMessageId: replyTo?.id ?? '' }, { method: 'post' });
    // Owner 2026-12-28: «al primer uso» — the first message sent asks for the avisos, once. One
    // yes is for all the buyer's stores (the API reaches them through any of their accounts).
    if (byHand !== false && currentAlertsOffer() === 'banner') void askForAlerts(storePushSettings(store.slug));
  };
  // Paquete 1 F3: a message that did not go out goes by itself when the connection is back.
  useWhenBackOnline(send.state === 'idle' && send.data?.ok === false && Boolean(draft.trim()), () => submit(false));
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape' && (editing || replyTo)) {
      if (editing) stopEdit();
      setReplyTo(null);
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };
  const pick = (kind: FilePick) => {
    setMenuOpen(false);
    const input = fileRef.current;
    if (!input) return;
    input.accept = FILE_PICKS[kind];
    if (kind === 'camara') input.setAttribute('capture', 'environment');
    else input.removeAttribute('capture');
    input.click();
  };

  const blocked = chat.bloqueada === true;
  // OR-B4-067: nor does whoever cannot write see the box, whatever the reason.
  const closed = blocked || Boolean(chat.sinEscribir);
  const recording = voice.state === 'recording';
  let status = 'Te responden por acá';
  let statusClass = '';
  if (blocked) {
    status = 'Bloqueada';
  } else if (storeTyping) {
    status = 'escribiendo…';
    statusClass = ' is-typing';
  } else if (chat.tiendaEnLinea) {
    status = 'en línea';
    statusClass = ' is-online';
  } else if (chat.perfil?.abiertoAhora === false) {
    // E6b: outside its hours the store says so (its away message may also answer).
    status = openNowLabel(false) ?? status;
  }

  return (
    <main className="store-shell store-shell--chat">
      <StoreHeader store={store} customerName={customer.nombre}>
        <Link className="cart-trigger" to={`/tienda/${store.slug}?carrito=1`}>Mi pedido</Link>
      </StoreHeader>
      <section className="chat-screen store-chat-screen" aria-label={`Mensajes con ${store.nombre}`}>
        <header className="chat-head">
          {/* P04-V02: opened from the inbox, back goes to every chat; otherwise to the store. */}
          <Link
            className="chat-head__back chat-only-mobile"
            to={fromInbox ? '/chats' : `/tienda/${store.slug}`}
            aria-label={fromInbox ? 'Volver a mis chats' : 'Volver a la tienda'}
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
          <ChatAvatar name={store.nombre} letters={storeMark(store.nombre)} tone="store" online={Boolean(chat.tiendaEnLinea)} />
          <span className="chat-head__who">
            <h1>{store.nombre}</h1>
            <span className={`chat-head__status${statusClass}`}>{status}</span>
            {/* P04 (Owner, 2026-12-10): no sales assistant yet — people of the store answer. */}
            <span className="chat-head__mode">
              <UserRound size={12} aria-hidden="true" /> Atención del comercio
            </span>
          </span>
          <span className="chat-head__actions">
            <button type="button" className="chat-head__action" onClick={() => setShowProfile(true)} aria-label={`Sobre ${store.nombre}`}>
              <Info size={15} aria-hidden="true" />
              <span className="chat-only-wide">Info</span>
            </button>
            {/* Owner 2026-12-26: the customer's own groups in this store. */}
            <Link className="chat-head__action" to={`/tienda/${store.slug}/chat/grupos`} aria-label="Mis grupos">
              <Users size={15} aria-hidden="true" />
              <span className="chat-only-wide">Grupos</span>
            </Link>
            <ReplyAlerts slug={store.slug} />
            <Link className="chat-head__action chat-only-mobile" to={`/tienda/${store.slug}?carrito=1`} aria-label="Mi pedido">
              <ShoppingBag size={15} aria-hidden="true" />
            </Link>
          </span>
        </header>

        <div className="chat-wall-wrap">
          <div className="chat-wall" ref={wall} aria-live="polite">
            {error ? <output className="form-error">{error}</output> : null}
            {canLoadOlder ? (
              <button type="button" className="chat-older" onClick={loadOlder} disabled={olderPage.state !== 'idle'}>
                {olderPage.state === 'idle' ? 'Ver mensajes anteriores' : 'Cargando…'}
              </button>
            ) : null}
            {!error && !closed && chat.messages.length === 0 && !pending ? (
              <ChatEmpty title={`Escribile a ${store.nombre}`}>
                Consultá por productos, envíos o tu pedido. Te responden por acá.
              </ChatEmpty>
            ) : null}
            {groupByDay(chat.messages).map((day) => {
              const runs = bubbleRuns(day.items, (m) => {
                if (m.aviso) return null;
                return m.mine ? 'me' : 'store';
              });
              return (
                <div key={day.key} className="chat-day-group">
                  <DayDivider label={day.label} />
                  {day.items.map((message, index) => {
                    // OR-B4-053: the order as one live card; the system's other notices as short lines.
                    const orderCard = message.aviso ? orderCardOf(message) : null;
                    if (orderCard) {
                      return <OrderCard key={message.id} card={orderCard} time={messageTime(message.createdAt)} href={`/tienda/${store.slug}/cuenta`} photo={(productoId) => `${fileUrl(orderCard.id)}?producto=${encodeURIComponent(productoId)}`} />;
                    }
                    if (message.aviso) {
                      return <NoticeLine key={message.id} text={message.content ?? ''} time={messageTime(message.createdAt)} />;
                    }
                    return (
                      <CustomerBubble
                        key={message.id}
                        message={message}
                        run={runs[index]}
                        slug={store.slug}
                        cart={cart}
                        quoteWho={message.respuesta ? whoWrote(message.respuesta) : ''}
                        onOpenMenu={() => setMenuFor(message)}
                        onReact={(emoji) => react(message.id, emoji)}
                        onQuote={jumpTo}
                        onOpenPhoto={openPhoto}
                        poll={pollOf.get(message.id) ?? null}
                        onVote={(pollId, optionIds) => {
                          const form = new FormData();
                          form.append('intent', 'vote');
                          form.append('pollId', pollId);
                          for (const id of optionIds) form.append('optionId', id);
                          act.submit(form, { method: 'post' });
                        }}
                        voting={act.state !== 'idle'}
                      />
                    );
                  })}
                </div>
              );
            })}
            {pending ? (
              <Bubble mine run={{ cont: false, tail: true }} text={pending} pending meta={<BubbleMeta time="" estado="pendiente" />} />
            ) : null}
            {storeTyping ? <TypingBubble label={`${store.nombre} está escribiendo…`} /> : null}
          </div>
          <NewBelow count={unseen} away={away} onClick={() => toBottom(true)} />
        </div>

        {send.data && !send.data.ok && send.state === 'idle' ? (
          <output className="chat-error">
            {send.data.message}{' '}
            <button type="button" className="chat-retry" onClick={submit}>
              Reintentar
            </button>
          </output>
        ) : null}
        {cart.data && !cart.data.ok ? <output className="chat-error">{cart.data.message}</output> : null}
        {act.state === 'idle' && act.data && !act.data.ok ? <output className="chat-error">{act.data.message}</output> : null}
        {menuFor ? (
          <MessageMenu
            preview={menuFor.eliminado ? '' : shortText(menuFor.content) || 'Foto o archivo'}
            myReaction={menuFor.reacciones?.find((r) => r.mia)?.emoji ?? null}
            onReact={menuFor.eliminado || closed ? null : (emoji) => react(menuFor.id, emoji)}
            actions={customerActions(menuFor, { reply: startReply, edit: startEdit }, closed)}
            confirmDelete={
              !blocked && menuFor.mine && !menuFor.eliminado && canStillDelete(menuFor.createdAt)
                ? () => act.submit({ intent: 'delete', messageId: menuFor.id }, { method: 'post' })
                : null
            }
            onClose={() => setMenuFor(null)}
          />
        ) : null}
        {replyTo ? (
          <ComposerContext kind="reply" who={whoWrote(replyTo)} text={shortText(replyTo.content) || 'Archivo'} onClose={() => setReplyTo(null)} />
        ) : null}
        {editing ? <ComposerContext kind="edit" who="" text={shortText(editing.content)} onClose={stopEdit} /> : null}
        {asking ? (
          <ProductAsk
            slug={store.slug}
            sending={ask.state !== 'idle'}
            onClose={() => setAsking(false)}
            onSend={(productoId) =>
              ask.submit({ intent: 'product', productoId, clientMessageId: crypto.randomUUID() }, { method: 'post' })
            }
          />
        ) : null}
        {ask.state === 'idle' && ask.data && !ask.data.ok ? <output className="chat-error">{ask.data.message}</output> : null}
        {showProfile ? (
          <StoreProfile
            name={store.nombre}
            slug={store.slug}
            reportable={chat.messages.length > 0}
            blocked={blocked}
            profile={{ ...(store.contacto ?? { descripcion: '', horario: '', direccion: '', telefono: '' }), ...(chat.perfil ?? {}) }}
            onClose={() => setShowProfile(false)}
          />
        ) : null}
        {upload.state === 'idle' && upload.data && !upload.data.ok ? <output className="chat-error">{upload.data.message}</output> : null}
        {fileProblem ? <output className="chat-error">{fileProblem}</output> : null}
        {voice.state === 'denied' ? <MicDenied /> : null}
        {upload.state !== 'idle' ? <output className="chat-sending">Enviando…</output> : null}
        {blocked ? <BlockedBar tienda={store.slug} desde="chat" /> : null}
        {!blocked && chat.sinEscribir ? <ClosedBar why={chat.sinEscribir} /> : null}
        {closed || recording || editing ? null : <QuickActions slug={store.slug} />}
        {!closed && recording ? (
          <RecorderBar seconds={voice.seconds} onCancel={() => voice.stop(false)} onSend={() => voice.stop(true)} />
        ) : null}
        {closed || recording ? null : (
        <send.Form
          method="post"
          className="chat-composer chat-composer--stacked"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {scheduled.length > 0 ? (
            <details className="chat-scheduled">
              <summary>
                <Clock size={14} aria-hidden="true" />{' '}
                {scheduled.length === 1 ? '1 mensaje programado' : `${scheduled.length} mensajes programados`}
              </summary>
              <ul>
                {scheduled.map((item) => (
                  <li key={item.id}>
                    <time dateTime={item.sendAt}>{scheduledLabel(item.sendAt)}</time>
                    <span>{shortText(item.content, 60)}</span>
                    <button
                      type="button"
                      className="ws-link-button"
                      disabled={plan.state !== 'idle'}
                      onClick={() => plan.submit({ intent: 'cancel-scheduled', scheduledId: item.id }, { method: 'post' })}
                    >
                      Cancelar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {planning ? (
            <div className="chat-plan" role="group" aria-label="Programar mensaje">
              <label>
                <span>Enviar el</span>
                <input
                  type="datetime-local"
                  value={planAt}
                  min={inputDateTime(new Date(Date.now() + 60_000))}
                  onChange={(event) => setPlanAt(event.target.value)}
                />
              </label>
              <button type="button" className="chat-plan__go" disabled={!draft.trim() || !planAt || plan.state !== 'idle'} onClick={schedule}>
                {plan.state === 'idle' ? 'Programar' : 'Guardando…'}
              </button>
              <button type="button" className="ws-link-button" onClick={() => setPlanning(false)}>
                Cancelar
              </button>
              {plan.data && !plan.data.ok ? (
                <p className="chat-plan__error" role="alert">
                  {plan.data.message}
                </p>
              ) : null}
            </div>
          ) : null}
          {formatOpen ? (
              <div className="chat-format-bar" role="toolbar" aria-label="Formato del texto">
                {FORMAT_TOOLS.map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    className={`chat-format-bar__tool${key === 'ul' ? ' is-group-start' : ''}`}
                    aria-label={label}
                    title={label}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => format(key)}
                  >
                    <Icon size={17} aria-hidden="true" />
                  </button>
                ))}
              </div>
            ) : null}
            <label className="sr-only" htmlFor="chat-content">
              Tu mensaje
            </label>
            <textarea
              ref={boxRef}
              id="chat-content"
              name="content"
              rows={1}
              maxLength={MAX_LENGTH}
              placeholder="Escribí un mensaje"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                growTextarea(event.currentTarget);
                notifyTyping();
              }}
              onKeyDown={onKeyDown}
            />
            <div className="chat-composer__tools">
              <button
                type="button"
                className={`chat-tool${formatOpen ? ' is-on' : ''}`}
                aria-label="Formato"
                aria-pressed={formatOpen}
                title="Formato"
                onClick={() => setFormatOpen((v) => !v)}
              >
                <Type size={20} aria-hidden="true" />
              </button>
              <EmojiButton onPick={addEmoji} />
              <button
                type="button"
                className="chat-tool"
                aria-label="Adjuntar archivo"
                title="Adjuntar archivo (PDF, Word, Excel, texto o CSV)"
                disabled={upload.state !== 'idle'}
                onClick={() => pick('archivo')}
              >
                <Paperclip size={20} aria-hidden="true" />
              </button>
              <div className="chat-plus">
                <button
                  type="button"
                  className={`chat-tool chat-plus__button${menuOpen ? ' is-open' : ''}`}
                  aria-label="Más opciones"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <Plus size={20} aria-hidden="true" />
                </button>
                {menuOpen ? (
                  <ChatMenu onClose={closeMenu}>
                    {touch ? (
                      <button
                        type="button"
                        role="menuitem"
                        disabled={upload.state !== 'idle'}
                        onClick={() => pick('camara')}
                      >
                        <span className="chat-menu__icon chat-menu__icon--camera">
                          <Camera size={16} aria-hidden="true" />
                        </span>
                        Cámara
                      </button>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      disabled={upload.state !== 'idle'}
                      onClick={() => pick('foto')}
                    >
                      <span className="chat-menu__icon chat-menu__icon--photo">
                        <ImageIcon size={16} aria-hidden="true" />
                      </span>
                      {upload.state === 'idle' ? 'Foto o video' : 'Enviando…'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setAsking(true);
                      }}
                    >
                      <span className="chat-menu__icon chat-menu__icon--product">
                        <PackageSearch size={16} aria-hidden="true" />
                      </span>{' '}
                      Consultar por un producto
                    </button>
                    <Link
                      role="menuitem"
                      to={`/tienda/${store.slug}?carrito=1`}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span className="chat-menu__icon chat-menu__icon--order">
                        <ShoppingCart size={16} aria-hidden="true" />
                      </span>
                      Crear pedido
                    </Link>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        setPlanAt(inputDateTime(new Date(Date.now() + 60 * 60_000)));
                        setPlanning(true);
                        boxRef.current?.focus();
                      }}
                    >
                      <span className="chat-menu__icon chat-menu__icon--schedule">
                        <Clock size={16} aria-hidden="true" />
                      </span>
                      Programar mensaje
                    </button>
                    <button type="button" role="menuitem" onClick={() => void shareContact()}>
                      <span className="chat-menu__icon chat-menu__icon--contact">
                        <Contact size={16} aria-hidden="true" />
                      </span>
                      Contacto
                    </button>
                    <Link
                      role="menuitem"
                      to={`/tienda/${store.slug}`}
                      onClick={() => setMenuOpen(false)}
                    >
                      <span className="chat-menu__icon chat-menu__icon--store">
                        <Store size={16} aria-hidden="true" />
                      </span>
                      Tienda
                    </Link>
                  </ChatMenu>
                ) : null}
              </div>
              <span className="chat-composer__spacer" />
              {!draft.trim() && !editing && voice.supported ? (
                <MicButton onClick={() => void voice.start()} disabled={upload.state !== 'idle'} />
              ) : (
                <button
                  type="submit"
                  className="chat-round chat-send"
                  aria-label="Enviar"
                  disabled={sending || !draft.trim()}
                >
                  <SendHorizontal size={20} aria-hidden="true" />
                </button>
              )}
            </div>
          </send.Form>
        )}
        {viewer}
        <upload.Form method="post" encType="multipart/form-data" action={`/tienda/${store.slug}/chat/adjuntar`} hidden>
          <input
            ref={fileRef}
            type="file"
            name="archivo"
            aria-label="Foto, video o archivo"
            accept={FILE_PICKS.foto}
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

type ChatMessage = CustomerChat['messages'][number];
type CartFetcher = ReturnType<typeof useFetcher<typeof action>>;

/** One message of the customer or the store: text, photos, files or product cards. */
function CustomerBubble({
  message,
  run,
  slug,
  cart,
  quoteWho,
  onOpenMenu,
  onReact,
  onQuote,
  onOpenPhoto,
  poll,
  onVote,
  voting,
}: Readonly<{
  /** Composer stage 2: the store's poll this message carries, if any. */
  poll: ChatPoll | null;
  onVote: (pollId: string, optionIds: string[]) => void;
  voting: boolean;
  message: ChatMessage;
  run: { cont: boolean; tail: boolean };
  slug: string;
  cart: CartFetcher;
  quoteWho: string;
  onOpenMenu: () => void;
  onReact: (emoji: string | null) => void;
  onQuote: (messageId: string) => void;
  onOpenPhoto: (id: string) => void;
}>) {
  const files = mediaOf(message);
  const products = (message.adjuntos ?? []).filter((a) => a.tipo === 'producto' && a.productoId);
  // E4: «Se eliminó este mensaje» — what it said is gone.
  const deleted = Boolean(message.eliminado) || (message.content == null && files.length === 0 && products.length === 0);
  let text: string | null = message.content ?? null;
  if (products.length > 0 || deleted || poll) text = null;
  else if (isFileName(message.content, files)) text = null;
  const press = usePressToOpen(onOpenMenu);
  const meta = (
    <BubbleMeta
      time={messageTime(message.createdAt)}
      dateTime={message.createdAt}
      edited={Boolean(message.editado)}
      estado={message.mine && !deleted ? message.estado : null}
    />
  );
  const top =
    message.reenviado || message.automatico || (message.respuesta && !deleted) ? (
      <>
        {message.automatico ? <AutoTag /> : null}
        {message.reenviado ? <ForwardedTag /> : null}
        {message.respuesta && !deleted ? (
          <QuoteLine who={quoteWho} quote={message.respuesta} mine={message.respuesta.mia} onOpen={() => onQuote(message.respuesta!.id)} />
        ) : null}
      </>
    ) : null;
  return (
    <Bubble
      id={message.id}
      mine={Boolean(message.mine)}
      run={run}
      text={text}
      meta={meta}
      deleted={deleted}
      top={top}
      press={press}
      menu={<MenuButton onClick={onOpenMenu} />}
      reactions={
        message.reacciones?.length && !deleted ? <ReactionChips reactions={message.reacciones} onPick={onReact} /> : null
      }
    >
      {poll && !deleted ? (
        <PollCard poll={poll} disabled={voting} onVote={(optionIds) => onVote(poll.id, optionIds)} />
      ) : null}
      {deleted ? null : (
        <MessageMedia
          items={files}
          fileUrl={(id) => `/tienda/${slug}/chat/adjunto/${id}`}
          mine={Boolean(message.mine)}
          onOpenPhoto={onOpenPhoto}
        />
      )}
      {products.map((a) => (
        <span key={a.id} className="chat-product">
          <ProductCardHead card={a} photo={a.imagen ? `/tienda/${slug}/chat/adjunto/${a.id}` : null} />
          {cart.state === 'idle' && cart.data?.ok && cart.data.added === a.productoId ? (
            <Link to={`/tienda/${slug}?carrito=1`}>Agregado · Ver mi pedido</Link>
          ) : (
            <cart.Form method="post">
              <input type="hidden" name="intent" value="cart-add" />
              <input type="hidden" name="productoId" value={a.productoId} />
              <button type="submit" className="submit-order" disabled={cart.state !== 'idle'}>
                Agregar a mi pedido
              </button>
            </cart.Form>
          )}
        </span>
      ))}
      {deleted ? <DeletedText mine={Boolean(message.mine)} /> : null}
    </Bubble>
  );
}

/** E4 — what the customer can do with a message: reply, copy, and edit their own text (15 min). */
function customerActions(
  message: ChatMessage,
  { reply, edit }: { reply: (m: ChatMessage) => void; edit: (m: ChatMessage) => void },
  blocked: boolean,
): MessageAction[] {
  if (message.eliminado) return [];
  // OR-B4-065: nobody writes to a store they blocked.
  const actions: MessageAction[] = blocked ? [] : [{ key: 'reply', label: 'Responder', icon: <Reply size={18} aria-hidden="true" />, run: () => reply(message) }];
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
  if (!blocked && message.editable && canStillEdit(message.createdAt)) {
    actions.push({ key: 'edit', label: 'Editar', icon: <Pencil size={18} aria-hidden="true" />, run: () => edit(message) });
  }
  return actions;
}

/** P04-V02 — shortcuts above the composer: the order (the store's cart), the catalog and its offers. */
function QuickActions({ slug }: Readonly<{ slug: string }>) {
  const items = [
    { key: 'pedido', label: 'Armar pedido', href: `/tienda/${slug}?carrito=1`, icon: <ShoppingCart size={15} aria-hidden="true" /> },
    { key: 'catalogo', label: 'Ver catálogo', href: `/tienda/${slug}`, icon: <LayoutGrid size={15} aria-hidden="true" /> },
    { key: 'ofertas', label: 'Ofertas', href: `/tienda/${slug}?oferta=1`, icon: <Tag size={15} aria-hidden="true" /> },
  ];
  return (
    <nav className="chat-quick" aria-label="Accesos rápidos">
      {items.map((item) => (
        <Link key={item.key} to={item.href} className="chat-quick__item" onClick={() => trackP02('chat_quick_action', { accion: item.key })}>
          {item.icon} {item.label}
        </Link>
      ))}
    </nav>
  );
}

function newMessageId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.round(performance.now() * 1000)}`;
}

/**
 * Paquete 1 F1 — «Avisarme cuando me respondan»: with the customer's OK, the store's answers
 * (and «Confirmamos tu pedido») reach this browser with the store closed. Once allowed, it
 * re-subscribes by itself; it hides where the browser cannot do push.
 */
function ReplyAlerts({ slug }: Readonly<{ slug: string }>) {
  const [state, setState] = useState<'unknown' | 'ask' | 'on' | 'blocked'>('unknown');
  useEffect(() => {
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) return;
    const check = () => {
      if (Notification.permission === 'granted') {
        ensurePushSubscription(storePushSettings(slug))
          .then((ok) => setState(ok ? 'on' : 'unknown'))
          .catch(() => setState('unknown'));
      } else {
        setState(Notification.permission === 'denied' ? 'blocked' : 'ask');
      }
    };
    check();
    // Owner 2026-12-28: answered from the first message sent.
    window.addEventListener(ALERTS_CHANGED, check);
    return () => window.removeEventListener(ALERTS_CHANGED, check);
  }, [slug]);
  if (state === 'unknown' || state === 'blocked') return null;
  if (state === 'on') {
    return (
      <span className="chat-head__action store-alerts is-on" aria-live="polite" title="Te avisamos cuando te respondan">
        <BellRing size={15} aria-hidden="true" /> <span className="chat-only-wide">Avisos activos</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="chat-head__action store-alerts"
      title="Avisarme cuando me respondan"
      onClick={async () => {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') return setState(permission === 'denied' ? 'blocked' : 'ask');
        setState((await ensurePushSubscription(storePushSettings(slug))) ? 'on' : 'unknown');
      }}
    >
      <Bell size={15} aria-hidden="true" /> <span className="chat-only-wide">Avisarme</span>
    </button>
  );
}
