import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, stubApi } from './helpers/route';
import { action as teamAction, handOverSentence } from '../app/routes/_business.panel.equipo';
import {
  canRemove,
  dossierInfo,
  dossierProgress,
  handOverTargets,
  invitationActions,
  invitationRoleLabel,
  roleOptionsFor,
  grantableRoles,
  canDelegateRoles,
  teamOrder,
  type TeamMember,
} from '../app/utils/team';

const member = (overrides: Partial<TeamMember>): TeamMember => ({
  membershipId: 'm-1',
  userId: 'u-1',
  usuarioId: 'us-1',
  nombre: 'Vale',
  email: 'vale@test',
  role: 'VENDEDOR',
  status: 'ACTIVE',
  estadoLegajo: 'APROBADO',
  since: '2026-11-12T00:00:00Z',
  isViewer: false,
  ...overrides,
});
const values = (list: ReadonlyArray<{ value: string }>) => list.map((r) => r.value);

/** Posts a hand-over style action for m-1 → m-2 and checks the call and the message. */
const movesWork = async (
  api: ReturnType<typeof stubApi>,
  intent: string,
  path: string,
  answer: object,
  message: string,
) => {
  api.mockResolvedValueOnce(ok(answer));
  const response = await postTo(teamAction, 'equipo', [
    ['intent', intent],
    ['membershipId', 'm-1'],
    ['aMembershipId', 'm-2'],
  ]);
  await expect(response.json()).resolves.toMatchObject({
    ok: true,
    message: expect.stringContaining(message),
  });
  expect(api.mock.calls[0]).toEqual([
    `http://api.test/memberships/m-1/${path}`,
    expect.objectContaining({ method: 'POST' }),
  ]);
  expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ aMembershipId: 'm-2' });
};

describe('team management helpers (OR-B4-060)', () => {
  it('offers every role to the Owner; to an Admin only lesser roles, once the Owner allowed it', () => {
    expect(values(roleOptionsFor(member({}), 'OWNER'))).toContain('ADMIN');
    // OR-B4-060 C2 (Owner 2026-12-03): an Admin assigns nothing until the Owner lets them.
    expect(roleOptionsFor(member({}), 'ADMIN')).toEqual([]);
    expect(values(roleOptionsFor(member({}), 'ADMIN', true))).not.toContain('ADMIN');
    expect(values(roleOptionsFor(member({}), 'ADMIN', true))).toContain('REPARTIDOR');
  });

  it('invites with the same rule (inviting is giving a role)', () => {
    expect(values(grantableRoles('OWNER', false))).toContain('ADMIN');
    expect(grantableRoles('ADMIN', false)).toEqual([]);
    expect(values(grantableRoles('ADMIN', true))).toEqual([
      'VENDEDOR',
      'GESTOR_DE_STOCK',
      'REPARTIDOR',
    ]);
    expect(grantableRoles('VENDEDOR', true)).toEqual([]);
  });

  it('only the Owner turns «Puede asignar roles» on, and only for an active Admin', () => {
    expect(canDelegateRoles(member({ role: 'ADMIN' }), 'OWNER')).toBe(true);
    expect(canDelegateRoles(member({ role: 'ADMIN' }), 'ADMIN')).toBe(false);
    expect(canDelegateRoles(member({ role: 'VENDEDOR' }), 'OWNER')).toBe(false);
    expect(canDelegateRoles(member({ role: 'ADMIN', status: 'SUSPENDED' }), 'OWNER')).toBe(false);
  });

  it('never changes your own role, an Owner, or an Admin unless you are the Owner', () => {
    expect(roleOptionsFor(member({ isViewer: true }), 'OWNER')).toEqual([]);
    expect(roleOptionsFor(member({ role: 'OWNER' }), 'OWNER')).toEqual([]);
    expect(roleOptionsFor(member({ role: 'ADMIN' }), 'ADMIN')).toEqual([]);
    expect(roleOptionsFor(member({ role: 'ADMIN' }), 'OWNER').length).toBeGreaterThan(0);
    expect(roleOptionsFor(member({}), 'VENDEDOR')).toEqual([]);
  });

  it('hands work only to someone else with active access', () => {
    const team = [
      member({ membershipId: 'a' }),
      member({ membershipId: 'b' }),
      member({ membershipId: 'c', status: 'SUSPENDED' }),
    ];
    expect(handOverTargets(team, team[0]).map((m) => m.membershipId)).toEqual(['b']);
  });

  it('resends unused invitations and cancels only pending ones', () => {
    const now = new Date('2026-11-12T12:00:00Z');
    const base = { id: 'i', email: 'a@b.c', rol: 'VENDEDOR', createdAt: '2026-11-10T00:00:00Z' };
    expect(
      invitationActions({ ...base, expiraEn: '2026-11-15T00:00:00Z', usadaEn: null }, now),
    ).toEqual({ resend: true, cancel: true });
    expect(
      invitationActions({ ...base, expiraEn: '2026-11-11T00:00:00Z', usadaEn: null }, now),
    ).toEqual({ resend: true, cancel: false });
    expect(
      invitationActions(
        { ...base, expiraEn: '2026-11-15T00:00:00Z', usadaEn: '2026-11-11T00:00:00Z' },
        now,
      ),
    ).toEqual({ resend: false, cancel: false });
  });

  it('says what a hand-over moved', () => {
    expect(handOverSentence({ chats: 0, entregas: 0 })).toContain('No tenía');
    expect(handOverSentence({ chats: 1, entregas: 2 })).toContain('1 chat y 2 entregas');
  });
});

describe('Equipo route — team management actions', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('changes a role', async () => {
    api.mockResolvedValueOnce(ok({ membershipId: 'm-1', role: 'REPARTIDOR' }));
    const response = await postTo(teamAction, 'equipo', [
      ['intent', 'role'],
      ['membershipId', 'm-1'],
      ['rol', 'REPARTIDOR'],
    ]);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      message: expect.stringContaining('Repartidor'),
    });
    expect(api.mock.calls[0]).toEqual([
      'http://api.test/memberships/m-1/rol',
      expect.objectContaining({ method: 'PATCH' }),
    ]);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ rol: 'REPARTIDOR' });
  });

  it('does not send the Owner role', async () => {
    const response = await postTo(teamAction, 'equipo', [
      ['intent', 'role'],
      ['membershipId', 'm-1'],
      ['rol', 'OWNER'],
    ]);
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('hands over the pending work', async () => {
    await movesWork(api, 'handover', 'traspaso', { chats: 2, entregas: 1 }, '2 chats y 1 entrega');
  });

  it('asks who receives the work before calling the API', async () => {
    const response = await postTo(teamAction, 'equipo', [
      ['intent', 'handover'],
      ['membershipId', 'm-1'],
    ]);
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('cancels an invitation', async () => {
    api.mockResolvedValueOnce(ok({ id: 'i-1', anulada: true }));
    await postTo(teamAction, 'equipo', [
      ['intent', 'cancel-invite'],
      ['invitationId', 'i-1'],
    ]);
    expect(api.mock.calls[0]).toEqual([
      'http://api.test/invitaciones/i-1/anular',
      expect.objectContaining({ method: 'POST' }),
    ]);
  });

  it('resends an invitation and offers the new link when the email did not go out', async () => {
    api.mockResolvedValueOnce(
      ok({ linkActivacion: 'https://app.test/es/auth/activar?token=new', emailEnviado: false }),
    );
    const response = await postTo(teamAction, 'equipo', [
      ['intent', 'resend-invite'],
      ['invitationId', 'i-1'],
    ]);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      emailSent: false,
      link: 'https://app.test/es/auth/activar?token=new',
    });
    expect(api.mock.calls[0]).toEqual([
      'http://api.test/invitaciones/i-1/reenviar',
      expect.objectContaining({ method: 'POST' }),
    ]);
  });
});

describe('removal and rejection (OR-B4-060 stage A-2)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('removes nobody who is you, an Owner, already removed, or an Admin unless you are the Owner', () => {
    expect(canRemove(member({}), 'OWNER')).toBe(true);
    expect(canRemove(member({}), 'ADMIN')).toBe(true);
    expect(canRemove(member({ isViewer: true }), 'OWNER')).toBe(false);
    expect(canRemove(member({ role: 'OWNER' }), 'OWNER')).toBe(false);
    expect(canRemove(member({ status: 'INACTIVE' }), 'OWNER')).toBe(false);
    expect(canRemove(member({ role: 'ADMIN' }), 'ADMIN')).toBe(false);
    expect(canRemove(member({}), 'VENDEDOR')).toBe(false);
  });

  it('lists removed people last', () => {
    const team = [member({ membershipId: 'a', status: 'INACTIVE' }), member({ membershipId: 'b' })];
    expect(teamOrder(team).map((m) => m.membershipId)).toEqual(['b', 'a']);
  });

  it('shows a rejected dossier with its reason', () => {
    expect(dossierInfo('RECHAZADO')).toEqual({ label: 'Legajo rechazado', tone: 'danger' });
    expect(dossierProgress('RECHAZADO', [], 'La foto no se lee')).toMatchObject({
      label: 'Legajo rechazado',
      hint: expect.stringContaining('La foto no se lee'),
    });
  });

  it('rejects a dossier with a reason', async () => {
    api.mockResolvedValueOnce(ok({ rechazado: true }));
    const response = await postTo(teamAction, 'equipo', [
      ['intent', 'reject'],
      ['usuarioId', 'us-1'],
      ['motivo', 'La foto del DNI no se lee'],
    ]);
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0]).toEqual([
      'http://api.test/legajo/us-1/rechazar',
      expect.objectContaining({ method: 'PATCH' }),
    ]);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({
      motivo: 'La foto del DNI no se lee',
    });
  });

  it('asks for a real reason before calling the API', async () => {
    const response = await postTo(teamAction, 'equipo', [
      ['intent', 'reject'],
      ['usuarioId', 'us-1'],
      ['motivo', 'no'],
    ]);
    expect(response.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('removes a person, handing the work over when chosen', async () => {
    await movesWork(api, 'remove', 'baja', { status: 'INACTIVE', chats: 1, entregas: 0 }, '1 chat');
  });

  it('removes without a hand-over when nobody is chosen', async () => {
    api.mockResolvedValueOnce(ok({ status: 'INACTIVE', chats: 0, entregas: 0 }));
    await postTo(teamAction, 'equipo', [
      ['intent', 'remove'],
      ['membershipId', 'm-1'],
      ['aMembershipId', ''],
    ]);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({});
  });
});

describe('invitationRoleLabel (OR-B4-080)', () => {
  it('names the team role, or a wholesale customer when the invitation has no role', () => {
    expect(invitationRoleLabel({ rol: 'GESTOR_DE_STOCK', mayorista: false })).toBe('Gestor de stock');
    expect(invitationRoleLabel({ rol: null, mayorista: true })).toBe('Cliente mayorista');
    expect(invitationRoleLabel({ rol: null })).toBe('Cliente mayorista');
  });
});
