import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { OrderNoticeService } from '../../src/customer-notices/order-notice.service';
import { EmailService } from '../../src/email/email.service';
import { MessagingService } from '../../src/messaging/messaging.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * OR-B4-067 (Owner, 2026-12-24) — «Reportar» and «Bloquear» from the business's side: a customer or
 * a creator the team blocked can no longer write to that business, is not told, and their orders go
 * on; the report reaches Wapsell, which may suspend that person from every chat.
 */
describe('Un negocio bloquea y reporta a una persona', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const sent: Array<{ to: string; subject: string; html: string }> = [];
  let app: INestApplication;
  let prisma: PrismaService;
  let suffix: number;
  let hq: string;
  type Person = { id: string; auth: string; participant: string; chat: string };
  type Member = { auth: string; usuarioId: string; userId: string };
  type Shop = { id: string; slug: string };
  let shop: Shop;
  let other: Shop;
  const team: Record<string, Member> = {};
  const buyers: Record<string, { id: string; auth: string }> = {};
  /** Ana (a buyer, in both stores) and Caro (without a Wapsell account), and Juana, a creator. */
  const people: Record<string, Person> = {};
  let juanaBuyer: string;
  let juanaUser: string;

  const http = () => request(app.getHttpServer());
  type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
  const as = (auth: string, method: Method, url: string) =>
    http()[method](url).set('Authorization', auth);
  const door = (who: string, what: 'bloqueo' | 'reportes') =>
    `/messaging/conversations/${people[who].chat}/personas/${people[who].participant}/${what}`;
  const block = (who: string, method: 'put' | 'delete' = 'put', by = 'owner') =>
    as(team[by].auth, method, door(who, 'bloqueo'));
  const report = (who: string, body: object, by = 'owner') =>
    as(team[by].auth, 'post', door(who, 'reportes')).send(body);
  const inChat = (who: string, method: Method, path = '', slug = shop.slug) =>
    as(people[who].auth, method, `/${slug}/tienda/chat${path}`);
  const text = (content: string) => ({ clientMessageId: randomUUID(), content });
  const says = (who: string, content: string, slug = shop.slug) =>
    inChat(who, 'post', '/mensajes', slug).send(text(content));
  const shopSays = (who: string, content: string) =>
    as(team.owner.auth, 'post', `/messaging/conversations/${people[who].chat}/messages`).send(
      text(content),
    );
  const juana = (method: Method, path = '') =>
    as(juanaBuyer, method, `/red/chats/${people.juana.chat}${path}`);
  type Row = { id: string; participants: Array<{ id: string; bloqueado?: boolean }> };
  const inboxOf = async (by = 'owner') =>
    (await as(team[by].auth, 'get', '/messaging/conversations').expect(200)).body as Row[];
  const blockedFor = async (who: string) =>
    (await inboxOf())
      .find((row) => row.id === people[who].chat)
      ?.participants.find((p) => p.id === people[who].participant)?.bloqueado === true;
  type Case = {
    sobre: string;
    nombre: string;
    suspendido: boolean;
    reportes: Array<{ id: string; tipo: string; contenido: object }>;
  };
  const cases = async (estado = 'abiertos') =>
    (
      await as(team.wapsell.auth, 'get', `/platform-admin/reportes?estado=${estado}`).expect(200)
    ).body.casos.filter((c: Case) => c.reportes.some((r) => r.tipo === 'PERSONA')) as Case[];
  const decide = (id: string, what: 'suspender' | 'restituir', body = {}) =>
    as(team.wapsell.auth, 'post', `/platform-admin/reportes/${id}/${what}`).send(body);

  const business = (label: string) =>
    prisma.empresa.create({
      data: {
        nombre: `Persona ${label} ${suffix}`,
        slug: `persona-${label}-${suffix}`,
        configuracion: {},
      },
      select: { id: true, slug: true },
    });

  async function member(key: string, businessId: string, role: 'OWNER' | 'VENDEDOR') {
    const email = `persona-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    const claims = { sub: usuario.id, email, nombre: key, businessId, permisos: [] };
    team[key] = {
      auth: `Bearer ${signStaffToken(claims)}`,
      usuarioId: usuario.id,
      userId: user.id,
    };
  }

  async function buyer(key: string, userId?: string) {
    const { id } = await prisma.comprador.create({
      data: {
        email: `persona-${key}-${suffix}@example.test`,
        nombre: key,
        emailVerificadoAt: new Date(),
        userId,
      },
      select: { id: true },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: id,
      typ: 'comprador',
    });
    buyers[key] = { id, auth: `Bearer ${token}` };
  }

  /** A chat of a business with this person, attended by its owner. */
  async function chat(
    businessId: string,
    owner: string,
    person: { customerId: string } | { externalUserId: string },
  ) {
    const { id } = await prisma.conversation.create({
      data: { businessId, type: 'DIRECT' },
      select: { id: true },
    });
    const place = { conversationId: id, businessId };
    await prisma.conversationParticipant.create({
      data: { ...place, userId: team[owner].userId, isAdmin: true },
    });
    const participant = await prisma.conversationParticipant.create({
      data: { ...place, ...person },
      select: { id: true },
    });
    return { chat: id, participant: participant.id };
  }

  async function customer(key: string, at: Shop, owner: string, name: string, account?: string) {
    const { id } = await prisma.cliente.create({
      data: {
        businessId: at.id,
        nombre: `Nombre de ${name}`,
        email: `persona-${name}-${suffix}@example.test`,
        compradorId: account,
      },
      select: { id: true },
    });
    const auth = `Bearer ${signCustomerToken(id, at.id)}`;
    people[key] = { id, auth, ...(await chat(at.id, owner, { customerId: id })) };
  }

  beforeAll(async () => {
    suffix = Date.now();
    const env = {
      PLATFORM_ADMIN_EMAILS: `persona-wapsell-${suffix}@example.test`,
      WEB_APP_URL: 'https://app.wapsell.test',
    };
    for (const [key, value] of Object.entries(env)) {
      savedEnv[key] = process.env[key];
      process.env[key] = value;
    }
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmailService)
      .useValue({
        send: async (to: string, subject: string, html: string) => {
          sent.push({ to, subject, html });
          return true;
        },
      })
      .compile();
    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    hq = (await business('hq')).id;
    shop = await business('kiosco');
    other = await business('otro');
    await member('wapsell', hq, 'OWNER');
    await member('owner', shop.id, 'OWNER');
    await member('seller', shop.id, 'VENDEDOR');
    await member('rival', other.id, 'OWNER');
    await buyer('ana');
    await customer('ana', shop, 'owner', 'ana', buyers.ana.id);
    await customer('caro', shop, 'owner', 'caro');
    await customer('anaThere', other, 'rival', 'ana', buyers.ana.id);
    juanaUser = (
      await prisma.user.create({
        data: { email: `persona-juana-${suffix}@example.test`, nombre: 'Juana' },
        select: { id: true },
      })
    ).id;
    await buyer('juana', juanaUser);
    juanaBuyer = buyers.juana.auth;
    await prisma.networkProfile.create({
      data: {
        userId: juanaUser,
        alias: `j_${suffix.toString(36)}`,
        nombreVisible: 'Juana Crea',
        visibilidad: 'PUBLICO',
      },
    });
    people.juana = {
      id: juanaUser,
      auth: juanaBuyer,
      ...(await chat(shop.id, 'owner', { externalUserId: juanaUser })),
    };
    await says('ana', 'Hola, ¿tenés yerba?').expect(201);
    await shopSays('ana', 'Sí, de medio kilo').expect(201);
  }, 180000);

  afterAll(async () => {
    const companies = [hq, shop.id, other.id];
    const scope = { where: { businessId: { in: companies } } };
    const usuarios = Object.values(team).map((m) => m.usuarioId);
    await prisma.reporte.deleteMany({ where: { usuarioId: { in: usuarios } } });
    await prisma.auditLog.deleteMany(scope);
    await deleteStoreCompanies(prisma, companies).catch(() => undefined);
    await prisma.usuarioPermiso.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.comprador.deleteMany({ where: { email: { contains: String(suffix) } } });
    await prisma.networkProfile.deleteMany({ where: { userId: juanaUser } });
    await prisma.user.deleteMany({ where: { email: { contains: String(suffix) } } });
    await prisma.usuario.deleteMany(scope);
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await app.close();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  describe('bloquear', () => {
    it('is for whoever of the team attends that chat, and about someone outside the team', async () => {
      await http().put(door('ana', 'bloqueo')).expect(401);
      await as(people.ana.auth, 'put', door('ana', 'bloqueo')).expect(403);
      // The seller is not in this chat, and the other business has nothing to do with it.
      await block('ana', 'put', 'seller').expect(404);
      await block('ana', 'put', 'rival').expect(404);
      const mine = await prisma.conversationParticipant.findFirstOrThrow({
        where: { conversationId: people.ana.chat, userId: team.owner.userId },
        select: { id: true },
      });
      const url = `/messaging/conversations/${people.ana.chat}/personas/${mine.id}/bloqueo`;
      await as(team.owner.auth, 'put', url).expect(404);
      expect(await prisma.personaBloqueada.count({ where: { businessId: shop.id } })).toBe(0);
    });

    it('closes every way of writing to that business, and nobody is told', async () => {
      await says('ana', 'Un insulto').expect(201);
      const own = await prisma.message.findFirstOrThrow({
        where: { conversationId: people.ana.chat, content: 'Un insulto' },
        select: { id: true },
      });
      const theirs = await shopSays('ana', 'Te pido respeto').expect(201);
      expect((await inChat('ana', 'get').expect(200)).body.sinEscribir).toBeNull();
      const before = sent.length;

      expect((await block('ana').expect(200)).body).toEqual({ bloqueado: true });
      await block('ana').expect(200);
      expect(await blockedFor('ana')).toBe(true);

      const refused = await says('ana', 'Otro insulto').expect(403);
      expect(refused.body.message).toBe(
        'Por ahora no podés escribir en este chat. Tus pedidos siguen igual.',
      );
      await inChat('ana', 'patch', `/mensajes/${own.id}`).send({ content: 'x' }).expect(403);
      const reaction = `/mensajes/${theirs.body.id}/reaccion`;
      await inChat('ana', 'put', reaction).send({ emoji: '👎' }).expect(403);
      const scheduled = await prisma.scheduledMessage.create({
        data: {
          businessId: shop.id,
          conversationId: people.ana.chat,
          authorCustomerId: people.ana.id,
          content: 'Programado',
          sendAt: new Date(),
        },
        select: { id: true },
      });
      expect(await app.get(MessagingService).sendScheduled(scheduled.id)).toBeNull();

      // They read their chat as always, with why there is no box to write.
      const seen = (await inChat('ana', 'get').expect(200)).body;
      expect(seen.sinEscribir).toContain('no podés escribir');
      const contents = seen.messages.map((m: { content: string }) => m.content);
      expect(contents.slice(-1)).toEqual(['Te pido respeto']);
      expect(sent).toHaveLength(before);
      // Only in that business.
      await says('anaThere', 'Hola', other.slug).expect(201);
    });

    it('nor does the team write to them; the notices of their orders arrive', async () => {
      const refused = await shopSays('ana', 'Una oferta').expect(409);
      expect(refused.body.message).toContain('Desbloqueala');
      const pedido = await prisma.pedido.create({
        data: {
          businessId: shop.id,
          clienteId: people.ana.id,
          canalOrigen: 'web',
          estado: 'CONFIRMADO',
          total: 10,
        },
        select: { id: true },
      });
      const about = { id: pedido.id, clienteId: people.ana.id, total: 10, numero: 7 };
      await app.get(OrderNoticeService).status(shop.id, about, 'EN_CAMINO');
      const seen = (await inChat('ana', 'get').expect(200)).body;
      expect(seen.messages.at(-1).content).toBe('Tu pedido está en camino.');
    });

    it('is undone the same way, and the business keeps who did each thing', async () => {
      await block('ana', 'delete').expect(200);
      await block('ana', 'delete').expect(200);
      expect(await blockedFor('ana')).toBe(false);
      await says('ana', 'Perdón').expect(201);
      await shopSays('ana', 'Está bien').expect(201);
      const trail = await prisma.auditLog.findMany({
        where: { businessId: shop.id, entidadId: people.ana.id },
        orderBy: { createdAt: 'asc' },
        select: { accion: true, usuarioId: true },
      });
      expect(trail).toEqual([
        { accion: 'PERSONA_BLOQUEADA', usuarioId: team.owner.usuarioId },
        { accion: 'PERSONA_DESBLOQUEADA', usuarioId: team.owner.usuarioId },
      ]);
    });

    it('a creator stops writing too', async () => {
      await juana('post', '/mensajes').send(text('Hola')).expect(201);
      await block('juana').expect(200);
      expect(await blockedFor('juana')).toBe(true);
      const refused = await juana('post', '/mensajes').send(text('¿Y?')).expect(403);
      expect(refused.body.message).toBe('Por ahora no podés escribir en este chat.');
      const seen = await juana('get', '/mensajes').expect(200);
      expect(seen.body.sinEscribir).toContain('no podés escribir');
      await shopSays('juana', 'Hola').expect(409);
      await block('juana', 'delete').expect(200);
      await juana('post', '/mensajes').send(text('Gracias')).expect(201);
    });
  });

  describe('reportar', () => {
    it('reaches Wapsell once, with the chat, and says nothing to that person', async () => {
      const body = { motivo: 'ACOSO', detalle: 'Insulta a los vendedores' };
      await report('ana', body, 'seller').expect(404);
      await report('ana', body, 'rival').expect(404);
      await as(people.ana.auth, 'post', door('ana', 'reportes')).send(body).expect(403);
      await report('ana', { motivo: 'PROHIBIDO' }).expect(400);
      sent.length = 0;
      expect((await report('ana', body).expect(200)).body).toEqual({
        enviado: true,
        repetido: false,
      });
      expect((await report('ana', body).expect(200)).body.repetido).toBe(true);
      expect(sent.map((mail) => mail.to)).toEqual([`persona-wapsell-${suffix}@example.test`]);
      expect(sent[0].subject).toContain('la cuenta de Nombre de ana');
      const [found, ...rest] = await cases();
      expect(rest).toEqual([]);
      expect(found).toMatchObject({ sobre: 'CLIENTE', nombre: 'Nombre de ana', suspendido: false });
      expect(found.reportes[0].contenido).toMatchObject({
        mensajes: expect.arrayContaining([
          expect.objectContaining({ de: 'PERSONA', texto: 'Un insulto' }),
          expect.objectContaining({ de: 'TIENDA', texto: 'Te pido respeto' }),
        ]),
      });
    });

    it('two stores report the same buyer: one case, and one suspension for every chat', async () => {
      const body = { motivo: 'SPAM' };
      await report('anaThere', body, 'rival').expect(200);
      const [found, ...rest] = await cases();
      expect(rest).toEqual([]);
      expect(found.reportes).toHaveLength(2);

      sent.length = 0;
      await decide(found.reportes[0].id, 'suspender', { motivo: 'Insultó a dos tiendas' }).expect(
        200,
      );
      expect(sent.map((mail) => mail.to)).toEqual([`persona-ana-${suffix}@example.test`]);
      expect(sent[0].html).toContain('Insultó a dos tiendas');
      expect(sent[0].html).not.toContain(shop.slug);
      for (const [who, slug] of [
        ['ana', shop.slug],
        ['anaThere', other.slug],
      ]) {
        const refused = await says(who, 'Hola?', slug).expect(403);
        expect(refused.body.message).toContain('Wapsell suspendió tu cuenta');
      }
      // The store does not read it in the customer's file.
      const file = await as(team.owner.auth, 'get', `/clientes/${people.ana.id}`).expect(200);
      expect(JSON.stringify(file.body)).not.toMatch(/suspen|Insultó/);

      const [closed] = await cases('suspendidos');
      expect(closed).toMatchObject({ suspendido: true });
      await decide(closed.reportes[0].id, 'restituir').expect(200);
      await says('ana', 'Gracias').expect(201);
      await says('anaThere', 'Gracias', other.slug).expect(201);
    });

    it('a customer without a Wapsell account is suspended where they are', async () => {
      await says('caro', 'Hola').expect(201);
      await report('caro', { motivo: 'OFENSIVO' }).expect(200);
      const [found] = await cases();
      await decide(found.reportes[0].id, 'suspender', { motivo: 'Mensajes ofensivos' }).expect(200);
      await says('caro', 'Hola?').expect(403);
      await decide(found.reportes[0].id, 'restituir').expect(200);
      await says('caro', 'Hola!').expect(201);
    });

    it("a creator's case is the one of their profile", async () => {
      await report('juana', { motivo: 'ESTAFA' }).expect(200);
      const [found] = await cases();
      expect(found).toMatchObject({ sobre: 'CREADOR' });
      await decide(found.reportes[0].id, 'suspender', { motivo: 'Cobra y no trabaja' }).expect(200);
      await juana('post', '/mensajes').send(text('Hola')).expect(403);
      await decide(found.reportes[0].id, 'restituir').expect(200);
      // It is not about the store: its audit trail says nothing.
      const { count } = await prisma.auditLog.deleteMany({
        where: { businessId: shop.id, accion: { startsWith: 'PLATFORM_' } },
      });
      expect(count).toBe(0);
    });

    it('nothing of theirs is left when they delete their account', async () => {
      await block('juana').expect(200);
      await prisma.reporte.updateMany({
        where: { creadorId: juanaUser },
        data: { estado: 'ABIERTO', resueltoAt: null, resueltoPorId: null },
      });
      await as(juanaBuyer, 'post', '/auth/comprador/eliminar-cuenta')
        .send({ confirmacion: 'ELIMINAR' })
        .expect(200);
      expect(await prisma.personaBloqueada.count({ where: { personaId: juanaUser } })).toBe(0);
      const left = await prisma.reporte.findMany({ where: { creadorId: juanaUser } });
      expect(left.map((r) => [r.contenido, r.estado])).toEqual([[{ borrado: true }, 'DESCARTADO']]);
    });
  });
});
