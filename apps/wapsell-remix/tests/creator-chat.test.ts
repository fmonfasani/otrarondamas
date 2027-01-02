import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachmentView,
  creatorPreview,
  creatorTabOf,
  creatorChatName,
  filterCreatorChats,
  mutedLabel,
  muteUntil,
  type CreatorChatRow,
} from '../app/utils/creator-chat';

const row = (over: Partial<CreatorChatRow>): CreatorChatRow => ({
  id: 'c1',
  negocio: { nombre: 'Café Central', slug: 'cafe' },
  ultimoMensaje: { tipo: 'TEXT', texto: 'Hola', fecha: '2026-12-18T10:00:00.000Z', mio: false },
  sinLeer: 0,
  actualizado: '2026-12-18T10:00:00.000Z',
  fijado: false,
  archivado: false,
  silenciadoHasta: null,
  ...over,
});

describe('SSD-CRE-001 PR 4 — chats del creador en la App', () => {
  it('reads the tab from the URL; anything else is «todos»', () => {
    expect(creatorTabOf('no-leidos')).toBe('no-leidos');
    expect(creatorTabOf('destacados')).toBe('destacados');
    expect(creatorTabOf('cualquiera')).toBe('todos');
    expect(creatorTabOf(null)).toBe('todos');
  });

  it('«Todos» hides archived chats; «Archivados» shows only them; search by business', () => {
    const rows = [
      row({ id: 'a', negocio: { nombre: 'Café Central', slug: 'a' } }),
      row({ id: 'b', negocio: { nombre: 'Pizzería Sol', slug: 'b' }, archivado: true }),
      row({ id: 'c', negocio: { nombre: 'Heladería', slug: 'c' }, sinLeer: 2 }),
    ];
    expect(filterCreatorChats(rows, 'todos', '').map((r) => r.id)).toEqual(['a', 'c']);
    expect(filterCreatorChats(rows, 'archivados', '').map((r) => r.id)).toEqual(['b']);
    expect(filterCreatorChats(rows, 'no-leidos', '').map((r) => r.id)).toEqual(['c']);
    expect(filterCreatorChats(rows, 'todos', '  CAFÉ ').map((r) => r.id)).toEqual(['a']);
  });

  it('an agreement’s chat carries its campaign, and is found by it', () => {
    const rows = [row({ id: 'general' }), row({ id: 'acuerdo', campana: 'Verano' })];
    expect(rows.map(creatorChatName)).toEqual(['Café Central', 'Café Central · Verano']);
    expect(filterCreatorChats(rows, 'todos', 'verano').map((r) => r.id)).toEqual(['acuerdo']);
  });

  it('previews the last message by its kind', () => {
    expect(creatorPreview(row({}))).toBe('Hola');
    expect(creatorPreview(row({ ultimoMensaje: null }))).toBe('Todavía no hay mensajes');
    expect(creatorPreview(row({ ultimoMensaje: { tipo: 'IMAGE', texto: 'foto.jpg', fecha: '', mio: true } }))).toBe('📷 Foto');
    expect(creatorPreview(row({ ultimoMensaje: { tipo: 'POLL', texto: '¿Qué formato?', fecha: '', mio: false } }))).toBe('📊 Encuesta: ¿Qué formato?');
  });

  it('shows photos, videos and audio in place; cards are not downloaded', () => {
    expect(attachmentView('image/jpeg')).toBe('imagen');
    expect(attachmentView('video/mp4')).toBe('video');
    expect(attachmentView('audio/ogg')).toBe('audio');
    expect(attachmentView('application/pdf')).toBe('archivo');
    expect(attachmentView('application/vnd.wapsell.order+json')).toBe('tarjeta');
  });

  it('turns a mute choice into a date and says until when', () => {
    const now = Date.UTC(2026, 11, 18, 12, 0, 0);
    expect(muteUntil('8h', now)).toBe('2026-12-18T20:00:00.000Z');
    expect(muteUntil('otra', now)).toBeNull();
    expect(mutedLabel(null, now)).toBeNull();
    expect(mutedLabel('2026-12-18T11:00:00.000Z', now)).toBeNull();
    expect(mutedLabel(muteUntil('siempre', now), now)).toBe('Silenciado');
    expect(mutedLabel(muteUntil('1s', now), now)).toMatch(/^Silenciado hasta el \d{2}\/\d{2} a las /);
  });
});

describe('SSD-CRE-001 PR 4 — la conversación habla con /red/chats', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  async function act(form: Record<string, string | string[]>, id = '11111111-1111-4111-8111-111111111111') {
    const calls: Array<{ path: string; init: { method?: string; body?: unknown } }> = [];
    vi.resetModules();
    vi.doMock('../app/services/buyer-session.server', () => ({
      getBuyer: async () => ({ jwt: 't', nombre: '', email: '' }),
      redApi: async (path: string, init: { method?: string; body?: unknown }) => {
        calls.push({ path, init });
        return { ok: true, data: {} };
      },
    }));
    const { action } = await import('../app/routes/_customer.cuenta_.red_.chats_.$id');
    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(form)) for (const one of [v].flat()) body.append(k, one);
    const request = new Request(`https://app.test/cuenta/red/chats/${id}`, { method: 'POST', body });
    await action({ request, params: { id }, context: {} } as never);
    return calls;
  }

  it('sends text with its retry key, votes and mutes through the right endpoints', async () => {
    const chat = '/chats/11111111-1111-4111-8111-111111111111';
    expect(await act({ intent: 'enviar', content: ' Hola ', clientMessageId: 'k1' })).toEqual([
      { path: `${chat}/mensajes`, init: { method: 'POST', jwt: 't', body: { clientMessageId: 'k1', content: 'Hola' } } },
    ]);
    const poll = '22222222-2222-4222-8222-222222222222';
    expect((await act({ intent: 'votar', pollId: poll, optionIds: ['o1', 'o2'] }))[0]).toMatchObject({
      path: `${chat}/encuestas/${poll}/voto`,
      init: { method: 'PUT', body: { optionIds: ['o1', 'o2'] } },
    });
    expect((await act({ intent: 'silenciar', hasta: 'no' }))[0]).toMatchObject({
      path: `${chat}/preferencias`,
      init: { method: 'PUT', body: { silenciadoHasta: null } },
    });
    const msg = '33333333-3333-4333-8333-333333333333';
    expect((await act({ intent: 'destacar', messageId: msg, on: 'no' }))[0]).toMatchObject({
      path: `${chat}/mensajes/${msg}/destacado`,
      init: { method: 'DELETE' },
    });
  });

  it('reacts with an emoji and takes it back with an empty one', async () => {
    const chat = '/chats/11111111-1111-4111-8111-111111111111';
    const msg = '33333333-3333-4333-8333-333333333333';
    expect((await act({ intent: 'reaccionar', messageId: msg, emoji: '❤️' }))[0]).toMatchObject({
      path: `${chat}/mensajes/${msg}/reaccion`,
      init: { method: 'PUT', body: { emoji: '❤️' } },
    });
    expect((await act({ intent: 'reaccionar', messageId: msg, emoji: '' }))[0]).toMatchObject({
      path: `${chat}/mensajes/${msg}/reaccion`,
      init: { method: 'DELETE' },
    });
  });

  it('never calls the API for an empty text or a message id that is not a UUID', async () => {
    expect(await act({ intent: 'enviar', content: '   ' })).toEqual([]);
    expect(await act({ intent: 'destacar', messageId: '../../otra', on: 'si' })).toEqual([]);
  });
});
