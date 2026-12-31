import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../../src/prisma/prisma.service';
import { InvitationsService } from '../../src/invitations/invitations.service';
import type { EmailService } from '../../src/email/email.service';
import type { AuthService } from '../../src/auth/auth.service';
import type { AuthCustomerService } from '../../src/auth/auth.customer.service';

// Invitation activation hashes the new account's password with bcryptjs. The
// API is ESM, and `import * as bcrypt` left `bcrypt.hash` undefined, so both
// public activation endpoints threw before creating the account. This pins
// that activation works and stores a hash that verifies against the password.
describe('Invitation activation (real PostgreSQL)', () => {
  let prisma: PrismaService;
  let service: InvitationsService;
  const tag = randomUUID().slice(0, 8);
  let empresaId: string;
  let ownerId: string;

  const issued: unknown[] = [];
  const authService = {
    issueSession: async (user: unknown) => {
      issued.push(user);
      return { session: 'staff' };
    },
  } as unknown as AuthService;
  const authCustomerService = {
    issueCustomerSession: async (customer: unknown) => {
      issued.push(customer);
      return { session: 'customer' };
    },
  } as unknown as AuthCustomerService;

  // OR-B4-080: a wholesale invitation is marked `mayorista` and has no team role.
  const createInvitation = (email: string, mayorista = false) =>
    prisma.invitacion.create({
      data: {
        businessId: empresaId,
        email,
        rol: mayorista ? null : 'VENDEDOR',
        mayorista,
        token: `inv-${randomUUID()}`,
        invitadoPorId: ownerId,
        expiraEn: new Date(Date.now() + 60 * 60 * 1000),
      },
      select: { id: true, token: true },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    service = new InvitationsService(prisma, {} as EmailService, authService, authCustomerService);
    const empresa = await prisma.empresa.create({
      data: { nombre: `Invitations ${tag}`, slug: `invitations-${tag}`, configuracion: {} },
      select: { id: true },
    });
    empresaId = empresa.id;
    const owner = await prisma.usuario.create({
      data: {
        businessId: empresaId,
        nombre: 'Owner',
        email: `owner-${tag}@example.test`,
        rol: 'OWNER',
      },
      select: { id: true },
    });
    ownerId = owner.id;
  });

  afterAll(async () => {
    if (prisma && empresaId) {
      // OR-B4-041: these operations now leave audit entries.
      await prisma.auditLog.deleteMany({ where: { businessId: empresaId } });
      await prisma.invitacion.deleteMany({ where: { businessId: empresaId } });
      await prisma.cliente.deleteMany({ where: { businessId: empresaId } });
      // Activation also creates the canonical User + Membership + UserEmpresa (S-V1-02).
      const usuarios = await prisma.usuario.findMany({
        where: { businessId: empresaId },
        select: { id: true },
      });
      await prisma.membership.deleteMany({ where: { businessId: empresaId } });
      await prisma.user.deleteMany({ where: { usuarioId: { in: usuarios.map((u) => u.id) } } });
      await prisma.userEmpresa.deleteMany({ where: { businessId: empresaId } });
      await prisma.usuario.deleteMany({ where: { businessId: empresaId } });
      await prisma.empresa.deleteMany({ where: { id: empresaId } });
    }
    await prisma?.$disconnect();
  });

  it('activates a staff invitation and stores a password hash that verifies', async () => {
    const email = `staff-${tag}@example.test`;
    const invitation = await createInvitation(email);

    await expect(
      service.activate({ token: invitation.token, nombre: 'Staff', password: 'secreto-123' }),
    ).resolves.toEqual({ session: 'staff' });

    const usuario = await prisma.usuario.findFirstOrThrow({
      where: { businessId: empresaId, email },
      select: { passwordHash: true, estadoLegajo: true, rol: true },
    });
    expect(await bcrypt.compare('secreto-123', usuario.passwordHash as string)).toBe(true);
    expect(usuario.estadoLegajo).toBe('PENDIENTE');
    // A pending Vendedor invitation activates as VENDEDOR (ASISTENTE_LOCAL is gone, OR-B4-080).
    expect(usuario.rol).toBe('VENDEDOR');
    const used = await prisma.invitacion.findUniqueOrThrow({
      where: { id: invitation.id },
      select: { usadaEn: true },
    });
    expect(used.usadaEn).not.toBeNull();
  });

  it('activates a wholesale invitation and stores a password hash that verifies', async () => {
    const email = `wholesale-${tag}@example.test`;
    const invitation = await createInvitation(email, true);

    await expect(
      service.activateWholesale({
        token: invitation.token,
        nombre: 'Mayorista',
        password: 'secreto-456',
      }),
    ).resolves.toEqual({ session: 'customer' });

    const cliente = await prisma.cliente.findFirstOrThrow({
      where: { businessId: empresaId, email },
      select: { passwordHash: true, esMayorista: true },
    });
    expect(await bcrypt.compare('secreto-456', cliente.passwordHash as string)).toBe(true);
    expect(cliente.esMayorista).toBe(true);
  });

  it('OR-B4-080: a wholesale link never makes a team member, and a team link never a wholesale customer', async () => {
    const wholesale = await createInvitation(`cross-w-${tag}@example.test`, true);
    const team = await createInvitation(`cross-t-${tag}@example.test`);
    await expect(
      service.activate({ token: wholesale.token, nombre: 'X', password: 'secreto-111' }),
    ).rejects.toThrow('Invitación no encontrada');
    await expect(
      service.activateWholesale({ token: team.token, nombre: 'X', password: 'secreto-222' }),
    ).rejects.toThrow('Invitación no encontrada');
    const unused = await prisma.invitacion.findMany({
      where: { id: { in: [wholesale.id, team.id] } },
      select: { usadaEn: true },
    });
    expect(unused.map((i) => i.usadaEn)).toEqual([null, null]);
    expect(
      await prisma.usuario.count({
        where: { businessId: empresaId, email: `cross-w-${tag}@example.test` },
      }),
    ).toBe(0);
    expect(
      await prisma.cliente.count({
        where: { businessId: empresaId, email: `cross-t-${tag}@example.test` },
      }),
    ).toBe(0);
  });

  it('SSD-IAM-002: a buyer who joins the team keeps their one User (no second User)', async () => {
    const email = `buyer-staff-${tag}@example.test`;
    const person = await prisma.user.create({ data: { email, nombre: 'Compradora' } });
    const buyer = await prisma.comprador.create({
      data: { email, nombre: 'Compradora', emailVerificadoAt: new Date(), userId: person.id },
    });
    const invitation = await createInvitation(email);
    try {
      await expect(
        service.activate({
          token: invitation.token,
          nombre: 'Compradora',
          password: 'secreto-789',
        }),
      ).resolves.toEqual({ session: 'staff' });
      const users = await prisma.user.findMany({
        where: { email },
        select: { id: true, usuarioId: true, Membership: { select: { businessId: true } } },
      });
      expect(users).toHaveLength(1);
      expect(users[0].id).toBe(person.id);
      expect(users[0].usuarioId).not.toBeNull();
      expect(users[0].Membership).toEqual([{ businessId: empresaId }]);
    } finally {
      await prisma.comprador.delete({ where: { id: buyer.id } });
    }
  });
});
