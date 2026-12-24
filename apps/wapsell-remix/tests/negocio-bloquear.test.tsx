import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { BlockedPersonBar, ClosedBar } from '../app/components/chat/BlockedPerson';
import { ReportCopyView } from '../app/components/platform/ReportCopyView';
import PersonPage, { action, loader } from '../app/routes/_business.panel.mensajes_.persona';
import { everyoneBlocked, personHref, personOf } from '../app/utils/chat-people';
import type { Conversation, Participant } from '../app/utils/messaging';

const CHAT = '7d0c1f6a-2f5e-4b7a-8a51-6a3f0f9f1c22';
const MARIA = '0b9f3f0e-5a53-4a5e-9c55-0f3c5f6a7b80';
const PEDRO = '1b9f3f0e-5a53-4a5e-9c55-0f3c5f6a7b81';
const person = (id: string, name: string, extra: Partial<Participant> = {}): Participant => ({
  id,
  userId: null,
  customerId: `c-${id}`,
  kind: 'CUSTOMER',
  name,
  role: null,
  isAdmin: false,
  isViewer: false,
  ...extra,
});
const lucia = person('p-l', 'Lucía', { userId: 'u-l', customerId: null, kind: 'STAFF', isViewer: true });
const maria = person(MARIA, 'María');
const pedro = person(PEDRO, 'Pedro');
const chat = (...participants: Participant[]): Conversation => ({
  id: CHAT,
  type: 'DIRECT',
  createdAt: '2026-12-24T12:00:00Z',
  updatedAt: '2026-12-24T12:00:00Z',
  viewerAccess: { canSend: true, mode: 'PARTICIPANT' },
  participants,
  lastMessage: null,
});

// OR-B4-067 — «Reportar» and «Bloquear», from the business's side.
describe('a customer or a creator of the chat', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const open = async (href: string) =>
    runRoute(loader as Parameters<typeof runRoute>[0], {
      request: new Request(`http://app.test${href}`, { headers: { Cookie: await sessionCookie() } }),
      params: {},
      context: {},
    }).then(toResponse);
  const statusOf = (href: string) => open(href).then((r) => r.status, (thrown: Response) => thrown.status);
  const page = async (href: string, actionData?: object) => {
    const loaderData = await (await open(href)).json();
    const path = '/panel/mensajes/persona';
    const router = createMemoryRouter([{ id: 'p', path, element: <PersonPage />, loader: () => loaderData, action: () => null }], {
      initialEntries: [href],
      hydrationData: { loaderData: { p: loaderData }, ...(actionData ? { actionData: { p: actionData } } : {}) },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />);
  };
  const post = (href: string, pairs: Array<[string, string]>) => postTo(action, href.replace('/panel/', ''), pairs);

  it('is the only one there is, or the one the address names', () => {
    expect(personOf(chat(lucia, maria), null)?.name).toBe('María');
    expect(personOf(chat(lucia, maria, pedro), null)).toBeNull();
    expect(personOf(chat(lucia, maria, pedro), PEDRO)?.name).toBe('Pedro');
    // Never someone of the team.
    expect(personOf(chat(lucia, maria), 'p-l')).toBeNull();
  });

  it('closes the box only when nobody is left to answer', () => {
    expect(everyoneBlocked(chat(lucia))).toBe(false);
    expect(everyoneBlocked(chat(lucia, { ...maria, bloqueado: true }))).toBe(true);
    expect(everyoneBlocked(chat(lucia, { ...maria, bloqueado: true }, pedro))).toBe(false);
  });

  it('says what blocking does before doing it', async () => {
    api.mockImplementation(async () => ok(chat(lucia, maria)));
    const html = await page(personHref(CHAT, 'bloquear'));
    expect(html).toContain('¿Bloquear a María?');
    expect(html).toContain('No le mandamos ningún aviso');
    expect(html).toContain('Sus pedidos siguen normales');
    expect(html).toContain('value="bloquear"');
  });

  it('offers to undo it when they are already blocked', async () => {
    api.mockImplementation(async () => ok(chat(lucia, { ...maria, bloqueado: true })));
    const html = await page(personHref(CHAT, 'bloquear'));
    expect(html).toContain('Bloqueaste a María');
    expect(html).toContain('value="desbloquear"');
  });

  it('asks which one in a group', async () => {
    api.mockImplementation(async () => ok(chat(lucia, maria, pedro)));
    const html = await page(personHref(CHAT, 'reportar'));
    expect(html).toContain('¿A quién querés reportar?');
    expect(html).toContain(`p=${PEDRO}`);
    expect(html).not.toContain('Lucía');
  });

  it('is not found without a chat, or with someone who is not in it', async () => {
    api.mockImplementation(async () => ok(chat(lucia, maria)));
    expect(await statusOf('/panel/mensajes/persona')).toBe(404);
    expect(await statusOf(personHref(CHAT, 'bloquear', PEDRO))).toBe(404);
    api.mockImplementation(async () => ok(chat(lucia)));
    expect(await statusOf(personHref(CHAT, 'bloquear'))).toBe(404);
    api.mockImplementation(async () => new Response('{}', { status: 404 }));
    expect(await statusOf(personHref(CHAT, 'bloquear'))).toBe(404);
  });

  it('blocks, unblocks and reports by the API, and goes back to the chat', async () => {
    api.mockImplementation(async () => ok({ repetido: false }));
    const blocked = await post(personHref(CHAT, 'bloquear', MARIA), [['intent', 'bloquear']]);
    expect(blocked.headers.get('Location')).toBe(`/panel/mensajes?c=${CHAT}`);
    await post(personHref(CHAT, 'bloquear', MARIA), [['intent', 'desbloquear']]);
    const reported = await post(personHref(CHAT, 'reportar', MARIA), [
      ['intent', 'reportar'],
      ['motivo', 'ACOSO'],
      ['detalle', ' Insulta '],
    ]);
    expect(await reported.json()).toEqual({ sent: true, again: false, message: '' });
    const base = `http://api.test/messaging/conversations/${CHAT}/personas/${MARIA}`;
    expect(api.mock.calls.map(([url, init]) => [init?.method, url, init?.body])).toEqual([
      ['PUT', `${base}/bloqueo`, undefined],
      ['DELETE', `${base}/bloqueo`, undefined],
      ['POST', `${base}/reportes`, '{"motivo":"ACOSO","detalle":"Insulta"}'],
    ]);
  });

  it('says why when the API refuses, and offers to block after a report', async () => {
    api.mockImplementation(async () => new Response(JSON.stringify({ message: 'Contanos qué pasó.' }), { status: 400 }));
    const refused = await post(personHref(CHAT, 'reportar', MARIA), [['intent', 'reportar'], ['motivo', 'OTRO']]);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ sent: false, message: 'Contanos qué pasó.' });
    api.mockImplementation(async () => ok(chat(lucia, maria)));
    const html = await page(personHref(CHAT, 'reportar'), { sent: true, again: false, message: '' });
    expect(html).toContain('Gracias por avisar');
    expect(html).toContain('Bloquear a María');
  });

  it('shows each side why there is no box to write', () => {
    const inRouter = (element: React.ReactNode) =>
      renderToStaticMarkup(<RouterProvider router={createMemoryRouter([{ path: '/', element }])} />);
    expect(inRouter(<BlockedPersonBar conversation={chat(lucia, { ...maria, bloqueado: true })} />)).toContain('Desbloquear a María');
    const theirs = inRouter(<ClosedBar why="Por ahora no podés escribir en este chat." />);
    expect(theirs).toContain('no podés escribir');
    expect(theirs).not.toMatch(/bloque/i);
  });

  it('names the reported person in Wapsell’s copy of the chat', () => {
    const copy = { mensajes: [{ de: 'PERSONA' as const, texto: 'Un insulto', fecha: '2026-12-24T12:00:00Z', archivos: [] }] };
    expect(renderToStaticMarkup(<ReportCopyView copy={copy} files="" tipo="PERSONA" />)).toContain('La persona reportada');
    expect(renderToStaticMarkup(<ReportCopyView copy={copy} files="" />)).toContain('Quien reportó');
  });
});
