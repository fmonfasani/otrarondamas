import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * S-V1-02 — the Owner invites someone to the team and that person can use the panel.
 * Covers the three defects that blocked it: the invitation failed without FRONTEND_URL
 * (unset in production), the link pointed at a page the panel does not have, and the
 * activated account had no User/Membership, so BusinessContext refused it everywhere.
 */
describe('S-V1-02 — team invitations end to end', () => {
  const PORT = '3382';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string };
  let legacyOwner: { id: string };
  let owner: { id: string };
  const email = () => `s-v1-02-team-${suffix}@example.test`;
  const password = randomUUID();
  let token: string;
  let invitedAuth: string;

  const ownerAuth = () =>
    `Bearer ${signStaffToken({
      sub: legacyOwner.id,
      email: `s-v1-02-owner-${suffix}@example.test`,
      nombre: 'Owner',
      businessId: company.id,
      permisos: [],
    })}`;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = await prisma.empresa.create({
      // D-PLT-03: this suite grows a team past Negocio's 2 people; the plan's own limit has its
      // test at the end.
      data: {
        nombre: `S-V1-02 Team ${suffix}`,
        slug: `s-v1-02-team-${suffix}`,
        configuracion: {},
        plan: 'FRANQUICIA',
      },
      select: { id: true },
    });
    legacyOwner = await prisma.usuario.create({
      data: {
        businessId: company.id,
        nombre: 'Owner',
        email: `s-v1-02-owner-${suffix}@example.test`,
        activo: true,
        rol: 'OWNER',
      },
      select: { id: true },
    });
    owner = await prisma.user.create({
      data: {
        email: `s-v1-02-owner-user-${suffix}@example.test`,
        nombre: 'Owner',
        usuarioId: legacyOwner.id,
      },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: owner.id, businessId: company.id, role: 'OWNER', status: 'ACTIVE' },
    });
    // In shadow mode the legacy permission rows decide invitations and dossier approval.
    await seedUsuarioPermissions(prisma, [legacyOwner.id], ['usuarios.gestionar']);
    // Production has no FRONTEND_URL: the invitation must work without it.
    server = spawnApi({ PORT, FRONTEND_URL: '', WEB_APP_URL: 'https://panel.test' });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const usuarios = await prisma.usuario.findMany({
      where: { businessId: company.id },
      select: { id: true },
    });
    const ids = usuarios.map((u) => u.id);
    await prisma.membership.deleteMany({ where: { businessId: company.id } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.userEmpresa.deleteMany({ where: { businessId: company.id } });
    await prisma.invitacion.deleteMany({ where: { businessId: company.id } });
    await prisma.legajo.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: ids } } });
    await prisma.usuario.deleteMany({ where: { businessId: company.id } });
    // OR-B4-041: these operations now leave audit entries.
    await prisma.auditLog.deleteMany({ where: { businessId: company.id } });
    await prisma.empresa.deleteMany({ where: { id: company.id } });
    await prisma.$disconnect();
  });

  it('invites without FRONTEND_URL and links to the panel’s activation page', async () => {
    const res = await request(BASE)
      .post('/invitaciones')
      .set('Authorization', ownerAuth())
      .send({ email: email(), rol: 'VENDEDOR' })
      .expect(201);
    const link = new URL(res.body.linkActivacion);
    expect(link.origin + link.pathname).toBe('https://panel.test/es/auth/activar');
    token = link.searchParams.get('token') as string;
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it('lists the pending invitation without its token', async () => {
    const res = await request(BASE)
      .get('/invitaciones')
      .set('Authorization', ownerAuth())
      .expect(200);
    const pending = res.body.find((i: { email: string }) => i.email === email());
    expect(pending).toMatchObject({ rol: 'VENDEDOR', usadaEn: null });
    expect(pending).not.toHaveProperty('token');
  });

  it('activates the account with its User and an ACTIVE Membership', async () => {
    const res = await request(BASE)
      .post('/invitaciones/activar')
      .send({ token, nombre: 'Vale Vendedora', password })
      .expect(200);
    invitedAuth = `Bearer ${res.body.accessToken}`;
    const usuario = await prisma.usuario.findUnique({ where: { email: email() } });
    expect(usuario).toMatchObject({
      rol: 'VENDEDOR',
      estadoLegajo: 'PENDIENTE',
      businessId: company.id,
    });
    const user = await prisma.user.findUnique({
      where: { usuarioId: usuario?.id },
      include: { Membership: true },
    });
    expect(user?.Membership).toEqual([
      expect.objectContaining({ businessId: company.id, role: 'VENDEDOR', status: 'ACTIVE' }),
    ]);
  });

  it('lets the new person into the panel (BusinessContext resolves)', async () => {
    const res = await request(BASE)
      .get('/messaging/conversations/contacts')
      .set('Authorization', invitedAuth);
    expect(res.status).toBe(200);
    expect(res.body.map((c: { name: string }) => c.name)).toEqual(
      expect.arrayContaining(['Vale Vendedora']),
    );
  });

  it('refuses a used invitation', async () => {
    await request(BASE)
      .post('/invitaciones/activar')
      .send({ token, nombre: 'Otra', password })
      .expect(400);
  });

  it('shows the Owner the team with roles, status and dossier state; never to a Vendedor', async () => {
    const res = await request(BASE)
      .get('/memberships')
      .set('Authorization', ownerAuth())
      .expect(200);
    expect(res.body).toEqual([
      expect.objectContaining({ role: 'OWNER', status: 'ACTIVE', isViewer: true }),
      expect.objectContaining({
        nombre: 'Vale Vendedora',
        email: email(),
        role: 'VENDEDOR',
        status: 'ACTIVE',
        estadoLegajo: 'PENDIENTE',
        isViewer: false,
      }),
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|token/);
    await request(BASE).get('/memberships').set('Authorization', invitedAuth).expect(403);
    await request(BASE).get('/memberships').expect(401);
  });

  it('suspends and reactivates the new Membership', async () => {
    const team = (await request(BASE).get('/memberships').set('Authorization', ownerAuth())).body;
    const vale = team.find((m: { nombre: string }) => m.nombre === 'Vale Vendedora');
    await request(BASE)
      .patch(`/memberships/${vale.membershipId}/suspend`)
      .set('Authorization', ownerAuth())
      .expect(200);
    await request(BASE)
      .get('/messaging/conversations/contacts')
      .set('Authorization', invitedAuth)
      .expect(403);
    await request(BASE)
      .patch(`/memberships/${vale.membershipId}/reactivate`)
      .set('Authorization', ownerAuth())
      .expect(200);
    await request(BASE)
      .get('/messaging/conversations/contacts')
      .set('Authorization', invitedAuth)
      .expect(200);
  });

  // OR-B4-060 stage A: change role, hand over the pending work, cancel and resend invitations.
  it('changes the role in the Membership and the legacy account; a Vendedor cannot', async () => {
    const team = (await request(BASE).get('/memberships').set('Authorization', ownerAuth())).body;
    const vale = team.find((m: { nombre: string }) => m.nombre === 'Vale Vendedora');
    const me = team.find((m: { isViewer: boolean }) => m.isViewer);
    await request(BASE)
      .patch(`/memberships/${vale.membershipId}/rol`)
      .set('Authorization', invitedAuth)
      .send({ rol: 'GESTOR_DE_STOCK' })
      .expect(403);
    await request(BASE)
      .patch(`/memberships/${vale.membershipId}/rol`)
      .set('Authorization', ownerAuth())
      .send({ rol: 'OWNER' })
      .expect(400);
    await request(BASE)
      .patch(`/memberships/${me.membershipId}/rol`)
      .set('Authorization', ownerAuth())
      .send({ rol: 'ADMIN' })
      .expect(409);
    await request(BASE)
      .patch(`/memberships/${vale.membershipId}/rol`)
      .set('Authorization', ownerAuth())
      .send({ rol: 'GESTOR_DE_STOCK' })
      .expect(200);
    const usuario = await prisma.usuario.findUnique({ where: { email: email() } });
    expect(usuario?.rol).toBe('GESTOR_DE_STOCK');
    const membership = await prisma.membership.findUnique({ where: { id: vale.membershipId } });
    expect(membership?.role).toBe('GESTOR_DE_STOCK');
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: company.id, accion: 'EQUIPO_ROL_CAMBIADO' },
    });
    expect(audit?.entidadId).toBe(vale.membershipId);
  });

  it('reports and hands over the pending work (nothing to move here)', async () => {
    const team = (await request(BASE).get('/memberships').set('Authorization', ownerAuth())).body;
    const vale = team.find((m: { nombre: string }) => m.nombre === 'Vale Vendedora');
    const me = team.find((m: { isViewer: boolean }) => m.isViewer);
    const pending = await request(BASE)
      .get(`/memberships/${vale.membershipId}/pendientes`)
      .set('Authorization', ownerAuth())
      .expect(200);
    expect(pending.body).toEqual({ chats: 0, entregas: 0, entregasEnCamino: 0 });
    const moved = await request(BASE)
      .post(`/memberships/${vale.membershipId}/traspaso`)
      .set('Authorization', ownerAuth())
      .send({ aMembershipId: me.membershipId })
      .expect(200);
    expect(moved.body).toEqual({ chats: 0, entregas: 0 });
    await request(BASE)
      .post(`/memberships/${vale.membershipId}/traspaso`)
      .set('Authorization', ownerAuth())
      .send({ aMembershipId: 'not-a-uuid' })
      .expect(400);
  });

  it('resends an invitation with a new link and cancels it; neither link activates', async () => {
    const other = `s-v1-02-other-${suffix}@example.test`;
    const created = await request(BASE)
      .post('/invitaciones')
      .set('Authorization', ownerAuth())
      .send({ email: other, rol: 'REPARTIDOR' })
      .expect(201);
    const id = created.body.invitacion.id;
    const firstToken = new URL(created.body.linkActivacion).searchParams.get('token');
    const resent = await request(BASE)
      .post(`/invitaciones/${id}/reenviar`)
      .set('Authorization', ownerAuth())
      .expect(200);
    const secondToken = new URL(resent.body.linkActivacion).searchParams.get('token');
    expect(secondToken).not.toBe(firstToken);
    await request(BASE)
      .post('/invitaciones/activar')
      .send({ token: firstToken, nombre: 'X', password })
      .expect(404);
    await request(BASE)
      .post(`/invitaciones/${id}/anular`)
      .set('Authorization', invitedAuth)
      .expect(403);
    await request(BASE)
      .post(`/invitaciones/${id}/anular`)
      .set('Authorization', ownerAuth())
      .expect(200);
    await request(BASE)
      .post('/invitaciones/activar')
      .send({ token: secondToken, nombre: 'X', password })
      .expect(400);
    const actions = await prisma.auditLog.findMany({
      where: { businessId: company.id, entidadId: id },
      select: { accion: true },
    });
    expect(actions.map((a) => a.accion)).toEqual(
      expect.arrayContaining(['EQUIPO_INVITACION_REENVIADA', 'EQUIPO_INVITACION_ANULADA']),
    );
  });

  // OR-B4-060 stage A-2: reject a dossier with a reason, and remove a person for good.
  it('rejects a pending dossier with a reason; correcting it sends it again', async () => {
    const usuario = await prisma.usuario.findUnique({ where: { email: email() } });
    const id = usuario?.id as string;
    await request(BASE)
      .patch(`/legajo/${id}/rechazar`)
      .set('Authorization', ownerAuth())
      .send({ motivo: 'no' })
      .expect(400);
    await request(BASE)
      .patch(`/legajo/${id}/rechazar`)
      .set('Authorization', invitedAuth)
      .send({ motivo: 'Falta la foto del DNI' })
      .expect(403);
    await request(BASE)
      .patch(`/legajo/${id}/rechazar`)
      .set('Authorization', ownerAuth())
      .send({ motivo: 'Falta la foto del DNI' })
      .expect(200);
    const status = await request(BASE)
      .get('/legajo/mi-legajo/estado')
      .set('Authorization', invitedAuth)
      .expect(200);
    expect(status.body).toMatchObject({
      estadoLegajo: 'RECHAZADO',
      rechazoMotivo: 'Falta la foto del DNI',
    });
    // Only a pending dossier is rejected.
    await request(BASE)
      .patch(`/legajo/${id}/rechazar`)
      .set('Authorization', ownerAuth())
      .send({ motivo: 'Otra vez' })
      .expect(400);
    await request(BASE)
      .patch('/legajo/mi-legajo')
      .set('Authorization', invitedAuth)
      .send({ telefono: '1122334455' })
      .expect(200);
    const again = await prisma.usuario.findUnique({ where: { id } });
    expect(again?.estadoLegajo).toBe('PENDIENTE');
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: company.id, accion: 'LEGAJO_RECHAZADO', entidadId: id },
    });
    expect(audit).not.toBeNull();
  });

  it('removes the person for good: no access, not reactivable, history kept', async () => {
    const team = (await request(BASE).get('/memberships').set('Authorization', ownerAuth())).body;
    const vale = team.find((m: { nombre: string }) => m.nombre === 'Vale Vendedora');
    const me = team.find((m: { isViewer: boolean }) => m.isViewer);
    await request(BASE)
      .post(`/memberships/${me.membershipId}/baja`)
      .set('Authorization', ownerAuth())
      .send({})
      .expect(409);
    const res = await request(BASE)
      .post(`/memberships/${vale.membershipId}/baja`)
      .set('Authorization', ownerAuth())
      .send({})
      .expect(200);
    expect(res.body).toMatchObject({ status: 'INACTIVE', chats: 0, entregas: 0 });
    await request(BASE)
      .get('/messaging/conversations/contacts')
      .set('Authorization', invitedAuth)
      .expect((r) => expect([401, 403]).toContain(r.status));
    await request(BASE)
      .patch(`/memberships/${vale.membershipId}/reactivate`)
      .set('Authorization', ownerAuth())
      .expect(409);
    const after = (await request(BASE).get('/memberships').set('Authorization', ownerAuth())).body;
    expect(
      after.find((m: { membershipId: string }) => m.membershipId === vale.membershipId),
    ).toMatchObject({
      status: 'INACTIVE',
      bajaAt: expect.any(String),
    });
    const usuario = await prisma.usuario.findUnique({ where: { email: email() } });
    expect(usuario?.activo).toBe(false);
  });

  // OR-B4-060 C2 (Owner 2026-12-03): an Administrador gives roles (inviting or changing one) only
  // when the Owner let them, and only lesser roles.
  it('an Admin invites only once the Owner allows it, and never as Administrador', async () => {
    const adminLegacy = await prisma.usuario.create({
      data: {
        businessId: company.id,
        nombre: 'Ana Admin',
        email: `s-v1-02-admin-${suffix}@example.test`,
        activo: true,
        rol: 'ADMIN',
        estadoLegajo: 'APROBADO',
      },
      select: { id: true },
    });
    const adminUser = await prisma.user.create({
      data: {
        email: `s-v1-02-admin-user-${suffix}@example.test`,
        nombre: 'Ana Admin',
        usuarioId: adminLegacy.id,
      },
      select: { id: true },
    });
    const adminMembership = await prisma.membership.create({
      data: { userId: adminUser.id, businessId: company.id, role: 'ADMIN', status: 'ACTIVE' },
      select: { id: true },
    });
    await seedUsuarioPermissions(prisma, [adminLegacy.id], ['usuarios.gestionar']);
    const adminAuth = `Bearer ${signStaffToken({
      sub: adminLegacy.id,
      email: `s-v1-02-admin-${suffix}@example.test`,
      nombre: 'Ana Admin',
      businessId: company.id,
      permisos: [],
    })}`;
    const invite = (rol: string, n: number) =>
      request(BASE)
        .post('/invitaciones')
        .set('Authorization', adminAuth)
        .send({ email: `s-v1-02-by-admin-${n}-${suffix}@example.test`, rol });

    const before = await invite('VENDEDOR', 1).expect(403);
    expect(before.body.message).toMatch(/no te habilitó/);
    // The Admin cannot turn it on for themselves.
    await request(BASE)
      .patch(`/memberships/${adminMembership.id}/asigna-roles`)
      .set('Authorization', adminAuth)
      .send({ asignaRoles: true })
      .expect(403);

    await request(BASE)
      .patch(`/memberships/${adminMembership.id}/asigna-roles`)
      .set('Authorization', ownerAuth())
      .send({ asignaRoles: true })
      .expect(200);
    const team = (await request(BASE).get('/memberships').set('Authorization', ownerAuth())).body;
    expect(
      team.find((m: { membershipId: string }) => m.membershipId === adminMembership.id),
    ).toMatchObject({ asignaRoles: true });

    await invite('ADMIN', 2).expect(403);
    await invite('VENDEDOR', 3).expect(201);

    await request(BASE)
      .patch(`/memberships/${adminMembership.id}/asigna-roles`)
      .set('Authorization', ownerAuth())
      .send({ asignaRoles: false })
      .expect(200);
    await invite('REPARTIDOR', 4).expect(403);
    const audits = await prisma.auditLog.count({
      where: { businessId: company.id, accion: 'EQUIPO_DELEGACION_ROLES' },
    });
    expect(audits).toBe(2);
  });

  // D-PLT-03 (Owner 2026-12-26): the plan caps the team. Pending invitations hold a place, and an
  // invitation sent before the plan was lowered cannot go past it.
  it('stops inviting once the team and its pending invitations fill the plan', async () => {
    const invite = (n: number) =>
      request(BASE)
        .post('/invitaciones')
        .set('Authorization', ownerAuth())
        .send({ email: `s-v1-02-plan-${n}-${suffix}@example.test`, rol: 'VENDEDOR' });
    const team = await prisma.membership.count({
      where: { businessId: company.id, status: { not: 'INACTIVE' } },
    });
    const waiting = await prisma.invitacion.count({
      where: {
        businessId: company.id,
        rol: { not: 'PROVEEDOR' },
        usadaEn: null,
        expiraEn: { gt: new Date() },
      },
    });
    // Franquicia: 15 people.
    for (let n = team + waiting; n < 15; n += 1) await invite(n).expect(201);
    const refused = await invite(99).expect(409);
    expect(refused.body.message).toBe(
      'Tu plan Franquicia incluye hasta 15 personas en el equipo. Para sumar más, pedí un cambio de plan desde Pedidos a Wapsell.',
    );

    // Lowered to Negocio, a pending invitation can no longer bring one more person in.
    await prisma.empresa.update({ where: { id: company.id }, data: { plan: 'NEGOCIO' } });
    const last = await prisma.invitacion.findFirstOrThrow({
      where: { businessId: company.id, email: `s-v1-02-plan-14-${suffix}@example.test` },
      select: { token: true },
    });
    const activation = await request(BASE)
      .post('/invitaciones/activar')
      .send({ token: last.token, nombre: 'Una más', password: randomUUID() })
      .expect(409);
    expect(activation.body.message).toContain('Tu plan Negocio incluye hasta 2 personas');
    expect(
      await prisma.usuario.count({ where: { email: `s-v1-02-plan-14-${suffix}@example.test` } }),
    ).toBe(0);
  });
});
