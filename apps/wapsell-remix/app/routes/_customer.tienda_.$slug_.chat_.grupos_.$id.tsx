import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useFetcher, useLoaderData, useRevalidator, useSearchParams } from 'react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Copy, LogOut, Paperclip, RefreshCw, SendHorizontal, Share2, Trash2, Users } from 'lucide-react';
import { Bubble, BubbleMeta, ChatAvatar, DayDivider } from '~/components/chat/ChatParts';
import { MessageMedia, usePhotoViewer } from '~/components/chat/Media';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import {
  deleteCustomerGroup,
  fetchCustomerGroup,
  fetchStore,
  leaveCustomerGroup,
  renewCustomerGroupLink,
  sendCustomerGroupMessage,
} from '~/services/store.server';
import { groupInvitePath, membersLabel } from '~/utils/customer-groups';
import { CHAT_PHOTO_OR_VIDEO_ACCEPT, bubbleRuns, fileTooBig, groupByDay, isFileName, mediaOf, messageTime } from '~/utils/messaging';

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
    const content = String(form.get('content') ?? '').trim();
    if (!content) return data({ ok: false, message: 'Escribí un mensaje.' }, { status: 400 });
    await sendCustomerGroupMessage(customer.jwt, slug, id, String(form.get('clientMessageId') ?? '') || crypto.randomUUID(), content.slice(0, MAX_LENGTH));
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
  const revalidator = useRevalidator();
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [showInfo, setShowInfo] = useState(params.get('nuevo') === '1');
  const wall = useRef<HTMLDivElement>(null);

  // New messages from the others: a light refresh while the page is open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && revalidator.state === 'idle') void revalidator.revalidate();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [revalidator]);

  useEffect(() => {
    wall.current?.scrollTo({ top: wall.current.scrollHeight });
  }, [group.messages.length]);

  useEffect(() => {
    if (send.state === 'idle' && send.data?.ok) setDraft('');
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
                  {day.items.map((message, index) => {
                    const files = message.eliminado ? [] : mediaOf(message);
                    let text: string | null = message.eliminado ? 'Se eliminó este mensaje' : message.content;
                    if (!message.eliminado && isFileName(message.content, files)) text = null;
                    return (
                      <Bubble
                        key={message.id}
                        id={message.id}
                        mine={message.mine}
                        run={runs[index]}
                        author={message.mine || runs[index].cont ? null : message.autor}
                        text={text}
                        deleted={Boolean(message.eliminado)}
                        meta={<BubbleMeta time={messageTime(message.createdAt)} dateTime={message.createdAt} edited={Boolean(message.editado)} />}
                      >
                        {files.length > 0 ? <MessageMedia items={files} fileUrl={fileUrl} mine={message.mine} onOpenPhoto={openPhoto} /> : null}
                      </Bubble>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>

        {send.state === 'idle' && send.data && !send.data.ok ? <output className="chat-error">{send.data.message}</output> : null}
        {upload.state !== 'idle' ? <output className="chat-sending">Enviando…</output> : null}
        {fileProblem ? <output className="chat-error">{fileProblem}</output> : null}
        {upload.state === 'idle' && upload.data && !upload.data.ok ? <output className="chat-error">{upload.data.message}</output> : null}
        <send.Form method="post" className="chat-composer">
          <button
            type="button"
            className="chat-round"
            aria-label="Mandar una foto o un archivo"
            onClick={() => fileRef.current?.click()}
            disabled={upload.state !== 'idle'}
          >
            <Paperclip size={20} aria-hidden="true" />
          </button>
          <textarea
            name="content"
            aria-label="Mensaje"
            placeholder="Escribí un mensaje"
            rows={1}
            maxLength={MAX_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={(event) => {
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
