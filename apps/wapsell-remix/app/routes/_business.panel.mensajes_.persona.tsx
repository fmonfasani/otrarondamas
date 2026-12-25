import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '~/components/panel/PageParts';
import { UnblockPerson } from '~/components/chat/BlockedPerson';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';
import { chatHref, outsidersOf, personHref, personOf, type PersonStep } from '~/utils/chat-people';
import type { Conversation, Participant } from '~/utils/messaging';
import { DETAIL_MAX, reasonsOf } from '~/utils/reportes';

export const meta: MetaFunction = () => [{ title: 'Reportar o bloquear · Mensajes · Wapsell' }];
export const handle = { pageHeader: true };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOT_FOUND = () => new Response('No encontrado', { status: 404 });

/** What the address says: the chat, whom of it (if it says) and what for. */
function wanted(url: URL) {
  const c = url.searchParams.get('c') ?? '';
  const p = url.searchParams.get('p');
  if (!UUID.test(c) || (p !== null && !UUID.test(p))) throw NOT_FOUND();
  const paso: PersonStep = url.searchParams.get('paso') === 'reportar' ? 'reportar' : 'bloquear';
  return { c, p, paso };
}

/**
 * OR-B4-067 (Owner, 2026-12-24) — /panel/mensajes/persona?c=…&paso=reportar|bloquear: the team
 * reports a customer or a creator to Wapsell, or blocks them in this business. Nobody tells that
 * person. In a group with several, it asks which one first.
 */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const { c, p, paso } = wanted(url);
  let chat: Conversation;
  try {
    chat = await apiRequest<Conversation>(token, `/messaging/conversations/${c}`);
  } catch (error) {
    if (error instanceof ApiError && [403, 404].includes(error.status)) throw NOT_FOUND();
    throw error;
  }
  const people = outsidersOf(chat);
  const person = personOf(chat, p);
  if (people.length === 0 || (p && !person)) throw NOT_FOUND();
  return data({ c, paso, people, person }, { headers: { 'Cache-Control': 'private, no-store' } });
}

type ActionData = { sent: boolean; again: boolean; message: string };

export async function action({ request, url }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const { c, p } = wanted(url);
  if (!p) throw NOT_FOUND();
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const intent = text('intent');
  const person = `/messaging/conversations/${c}/personas/${p}`;
  try {
    if (intent === 'reportar') {
      const { repetido } = await apiRequest<{ repetido: boolean }>(token, `${person}/reportes`, {
        method: 'POST',
        body: JSON.stringify({ motivo: text('motivo'), detalle: text('detalle') }),
      });
      return data<ActionData>({ sent: true, again: repetido, message: '' });
    }
    if (intent !== 'bloquear' && intent !== 'desbloquear') {
      return data<ActionData>({ sent: false, again: false, message: 'Acción desconocida.' }, { status: 400 });
    }
    await apiRequest(token, `${person}/bloqueo`, { method: intent === 'bloquear' ? 'PUT' : 'DELETE' });
    return redirect(chatHref(c));
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data<ActionData>({ sent: false, again: false, message: error.message }, { status: error.status });
  }
}

const TITLES: Readonly<Record<PersonStep, (name: string) => string>> = {
  reportar: (name) => `Reportar a ${name}`,
  bloquear: (name) => `¿Bloquear a ${name}?`,
};

export default function PersonPage() {
  const { c, paso, people, person } = useLoaderData<typeof loader>();
  const answer = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const back = (
    <Link className="ws-back" to={chatHref(c)}>
      <ArrowLeft size={16} aria-hidden="true" /> Volver al chat
    </Link>
  );

  if (!person) {
    return (
      <div className="ws-page ws-chatperson">
        {back}
        <PageHeader eyebrow="Mensajes" title={paso === 'reportar' ? '¿A quién querés reportar?' : '¿A quién querés bloquear?'} />
        <ul className="ws-card ws-chatperson__who">
          {people.map((p) => (
            <li key={p.id}>
              <Link to={personHref(c, paso, p.id)}>{p.name}</Link>
              {p.bloqueado ? <span className="ws-chip ws-chip--secondary">Con bloqueo</span> : null}
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const problem = answer?.message ? (
    <p className="ws-alert" role="alert">
      {answer.message}
    </p>
  ) : null;

  if (answer?.sent) {
    return (
      <div className="ws-page ws-chatperson">
        <PageHeader
          eyebrow="Mensajes"
          title={answer.again ? 'Ya nos habías avisado' : 'Gracias por avisar'}
          lead={`${answer.again ? 'Lo estamos revisando.' : 'Lo vamos a revisar.'} ${person.name} no se entera.`}
        />
        <div className="ws-chatperson__actions">
          <Link className="ws-button ws-button--primary ws-button--auto" to={chatHref(c)}>
            Volver al chat
          </Link>
          {person.bloqueado ? null : (
            <Link className="ws-button ws-button--auto ws-button--outline" to={personHref(c, 'bloquear', person.id)}>
              Bloquear a {person.name}
            </Link>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="ws-page ws-chatperson">
      {back}
      {paso === 'bloquear' && person.bloqueado ? (
        <>
          <PageHeader eyebrow="Mensajes" title={`Bloqueaste a ${person.name}`} lead="No le puede escribir a tu negocio, ni tu equipo a esa persona." />
          {problem}
          <UnblockPerson conversationId={c} person={person} />
        </>
      ) : (
        <>
          <PageHeader eyebrow="Mensajes" title={TITLES[paso](person.name)} />
          {problem}
          {paso === 'reportar' ? <ReportForm person={person} c={c} busy={busy} /> : <BlockForm person={person} c={c} busy={busy} />}
        </>
      )}
    </div>
  );
}

type FormProps = Readonly<{ person: Participant; c: string; busy: boolean }>;

function BlockForm({ person, c, busy }: FormProps) {
  const customer = person.kind === 'CUSTOMER';
  return (
    <div className="ws-card">
      <ul className="ws-chatperson__what">
        <li>No le va a poder escribir a tu negocio, y tu equipo tampoco a esa persona.</li>
        <li>No le mandamos ningún aviso. Si abre el chat, ve que por ahora no puede escribir.</li>
        {customer ? <li>Sus pedidos siguen normales: le llegan los avisos y puede volver a comprar.</li> : null}
        <li>Podés desbloquear a esa persona cuando quieras.</li>
      </ul>
      <Form method="post" action={personHref(c, 'bloquear', person.id)} className="ws-chatperson__actions">
        <input type="hidden" name="intent" value="bloquear" />
        <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>
          {busy ? 'Bloqueando…' : 'Bloquear'}
        </button>
        <Link className="ws-button ws-button--auto ws-button--outline" to={chatHref(c)}>
          Cancelar
        </Link>
      </Form>
    </div>
  );
}

function ReportForm({ person, c, busy }: FormProps) {
  return (
    <Form method="post" action={personHref(c, 'reportar', person.id)} className="ws-card ws-form">
      <input type="hidden" name="intent" value="reportar" />
      <fieldset className="ws-chatperson__reasons">
        <legend>¿Qué pasa?</legend>
        {reasonsOf('PERSONA').map(({ code, label }) => (
          <label key={code}>
            <input type="radio" name="motivo" value={code} required /> {label}
          </label>
        ))}
      </fieldset>
      <label className="ws-field">
        <span className="ws-field__label">Contanos qué pasó</span>
        <span className="ws-field__control">
          <textarea name="detalle" rows={3} maxLength={DETAIL_MAX} />
        </span>
        <span className="ws-field__hint">Es opcional, salvo que elijas «Otro motivo».</span>
      </label>
      <p className="ws-chatperson__note">Wapsell va a leer los últimos mensajes de este chat para revisarlo. {person.name} no se entera.</p>
      <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>
        {busy ? 'Enviando…' : 'Enviar reporte'}
      </button>
    </Form>
  );
}
