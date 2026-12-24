import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { blockStoreAsCreator, deleteBlockingCreators } from './helpers/store-block.fixture';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-CRE-001 §7 (D-CRE-03 B) — «Contactar»: the business opens its one chat with a creator (a
 * person of the Red) or gets the existing one; blocked or hidden creators are 404, one not taking
 * proposals is 409, more than 20 new creators a day is 429; the chat lists the creator as a
 * CREATOR participant by their public name; CREATORS_MANAGE only. Real API and DB.
 */
describe('SSD-CRE-001 — contactar a un creador desde el panel', () => {
  const PORT = '3493';
  const BASE = `http://127.0.0.1:${PORT}`;
  const enforce = process.env.AUTHZ_ENGINE_MODE === 'enforce';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: string;
  const businesses: string[] = [];
  const staff: { legacyId: string; userId: string; auth: string }[] = [];
  const creators: Record<string, string> = {};
  let cafe: string;
  let pizzeria: string;
  let auth: Record<'owner' | 'vendedor' | 'stock' | 'pizza' | 'lleno', string>;
  let lleno: string;

  async function business(name: string) {
    const id = (
      await prisma.empresa.create({
        data: { nombre: `P56 ${name} ${suffix}`, slug: `p56-${name}-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    businesses.push(id);
    return id;
  }

  async function member(businessId: string, role: 'OWNER' | 'VENDEDOR' | 'GESTOR_DE_STOCK') {
    const email = `p56-${role.toLowerCase()}-${staff.length}-${suffix}@example.test`;
    const legacy = await prisma.usuario.create({
      data: { businessId, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `c-${email}`, nombre: role, usuarioId: legacy.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    const token = signStaffToken({ sub: legacy.id, email, nombre: role, businessId, permisos: [] });
    staff.push({ legacyId: legacy.id, userId: user.id, auth: `Bearer ${token}` });
    return `Bearer ${token}`;
  }

  /** A creator straight in the DB: public profile, capability and showcase in the given state. */
  async function creator(
    key: string,
    opts: {
      estado?: string;
      visibilidad?: string;
      capacidad?: string;
      rubro?: string;
      acepta?: boolean;
      provincia?: string;
      red?: string;
    } = {},
  ) {
    const user = await prisma.user.create({
      data: { email: `p56-${key}-${suffix}@example.test`, nombre: key },
      select: { id: true },
    });
    const userId = user.id;
    creators[key] = userId;
    await prisma.networkProfile.create({
      data: {
        userId,
        alias: `${key}_${suffix}`,
        nombreVisible: `Creador ${key}`,
        visibilidad: opts.visibilidad ?? 'PUBLICO',
        zonaProvincia: opts.provincia ?? 'Santa Fe',
        zonaLocalidad: 'Rosario',
        fechaNacimiento: new Date('1990-05-01'),
      },
    });
    await prisma.userCapability.create({
      data: { userId, tipo: 'CREADOR', estado: opts.capacidad ?? 'ACTIVA' },
    });
    await prisma.creatorProfile.create({
      data: {
        userId,
        titular: `Titular ${key}`,
        estado: opts.estado ?? 'PUBLICADO',
        aceptaPropuestas: opts.acepta ?? true,
      },
    });
    await prisma.creatorRubro.create({
      data: { userId, rubroId: opts.rubro ?? 'gastronomia' },
    });
    const red = opts.red ?? 'INSTAGRAM';
    await prisma.creatorSocialLink.create({
      data: {
        userId,
        red,
        url: `https://${red === 'TIKTOK' ? 'tiktok' : 'instagram'}.com/${key}`,
        seguidoresDeclarados: 5000,
      },
    });
    await prisma.creatorService.createMany({
      data: [
        { userId, titulo: 'Reel', formato: 'REEL', precioDesde: 30000 },
        { userId, titulo: 'Posteo', formato: 'POST', precioDesde: 10000 },
      ],
    });
    return userId;
  }

  const list = (who: string, query = '') =>
    request(BASE).get(`/red/creadores${query}`).set('Authorization', who);
  const aliasesIn = (body: { creadores: { alias: string }[] }) =>
    body.creadores.map((c) => c.alias.replace(`_${suffix}`, '')).sort((a, b) => a.localeCompare(b));

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now().toString(36);
    cafe = await business('cafe');
    pizzeria = await business('pizzeria');
    lleno = await business('lleno');
    auth = {
      owner: await member(cafe, 'OWNER'),
      vendedor: await member(cafe, 'VENDEDOR'),
      stock: await member(cafe, 'GESTOR_DE_STOCK'),
      pizza: await member(pizzeria, 'OWNER'),
      lleno: await member(lleno, 'OWNER'),
    };
    await creator('juana');
    await creator('ocupada', { acepta: false });
    const bloquea = await creator('bloquea');
    await blockStoreAsCreator(prisma, bloquea, cafe);
    // «lleno» already contacted 20 creators today (D-CRE-04 A).
    const conversation = await prisma.conversation.create({
      data: { businessId: lleno, type: 'DIRECT' },
      select: { id: true },
    });
    await prisma.conversationAssociation.createMany({
      data: Array.from({ length: 20 }, (_, i) => ({
        conversationId: conversation.id,
        businessId: lleno,
        entityType: 'CREATOR' as const,
        entityId: `p56-lleno-${i}-${suffix}`,
      })),
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = Object.values(creators);
    const mine = { where: { userId: { in: users } } };
    const where = { businessId: { in: businesses } };
    await prisma.conversationAssociation.deleteMany({ where });
    await prisma.conversationParticipant.deleteMany({ where });
    await prisma.message.deleteMany({ where });
    await prisma.conversation.deleteMany({ where });
    await deleteBlockingCreators(prisma, users);
    await prisma.creatorRubro.deleteMany(mine);
    await prisma.creatorSocialLink.deleteMany(mine);
    await prisma.creatorService.deleteMany(mine);
    await prisma.creatorProfile.deleteMany(mine);
    await prisma.userCapability.deleteMany(mine);
    await prisma.networkProfile.deleteMany(mine);
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({
      where: { id: { in: [...users, ...staff.map((s) => s.userId)] } },
    });
    await prisma.usuario.deleteMany({ where: { id: { in: staff.map((s) => s.legacyId) } } });
    await prisma.rolNegocioPermiso.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.rolNegocio.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.empresa.deleteMany({ where: { id: { in: businesses } } });
    await prisma.$disconnect();
  });

  const contact = (who: string, key: string) =>
    request(BASE).post(`/red/creadores/${key}_${suffix}/contactar`).set('Authorization', who);

  it('opens one chat with the creator and reuses it after that', async () => {
    const first = await contact(auth.owner, 'juana').expect(200);
    expect(first.body).toMatchObject({ nueva: true });
    const again = await contact(auth.owner, 'juana').expect(200);
    expect(again.body).toEqual({ conversationId: first.body.conversationId, nueva: false });
    expect(
      await prisma.conversationParticipant.count({
        where: { conversationId: first.body.conversationId, externalUserId: creators.juana },
      }),
    ).toBe(1);
  });

  it('the chat shows the creator as a CREATOR participant, by their public name', async () => {
    const list = await request(BASE)
      .get('/messaging/conversations')
      .set('Authorization', auth.owner)
      .expect(200);
    const chat = list.body.find((c: { participants: { kind: string }[] }) =>
      c.participants.some((p) => p.kind === 'CREATOR'),
    );
    const person = chat.participants.find((p: { kind: string }) => p.kind === 'CREATOR');
    expect(person).toMatchObject({ name: 'Creador juana', alias: `juana_${suffix}` });
    expect(JSON.stringify(person)).not.toMatch(/@example|1990/);
  });

  it('blocked or hidden is 404; not taking proposals is 409 (D-CRE-07, BR-CRE-008)', async () => {
    await contact(auth.owner, 'bloquea').expect(404);
    await contact(auth.owner, 'no-existe').expect(404);
    const busy = await contact(auth.owner, 'ocupada').expect(409);
    expect(busy.body.code).toBe('NO_ACEPTA_PROPUESTAS');
    await contact(auth.pizza, 'bloquea').expect(200);
  });

  it('D-CRE-04: a business that contacted 20 creators today gets LIMITE_CONTACTOS', async () => {
    const res = await contact(auth.lleno, 'juana').expect(429);
    expect(res.body.code).toBe('LIMITE_CONTACTOS');
  });

  it('CREATORS_MANAGE only: the seller cannot contact (enforce)', async () => {
    if (!enforce) return;
    await contact(auth.vendedor, 'juana').expect(403);
    await contact(auth.stock, 'juana').expect(403);
  });
});
