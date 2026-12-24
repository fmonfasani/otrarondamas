import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { OrderNoticeService } from '../../src/customer-notices/order-notice.service';
import { EmailService } from '../../src/email/email.service';
import { MessagingAlertsService } from '../../src/messaging/messaging-alerts.service';
import { MessagingService } from '../../src/messaging/messaging.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * OR-B4-065 (Owner, 2026-12-23) — «Bloquear»: the store can no longer write to that person and its
 * products stop appearing to them; the notices of an order in progress still arrive; the store does
 * not find out, and the person can undo it.
 */
describe('Bloquear una tienda', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const sent: Array<{ to: string; subject: string; html: string }> = [];
  let app: INestApplication;
  let prisma: PrismaService;
  let suffix: number;
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  let gorra: { id: string; nombre: string };
  let owner: { auth: string; userId: string; usuarioId: string };
  let juana: string;
  let chatAna: string;
  let chatCaro: string;
  let chatJuana: string;
  const buyers: Record<string, { auth: string; id: string }> = {};
  /** Customers of `shop`: Ana and Beto are also buyers, Caro only bought there. */
  const customers: Record<string, { auth: string; id: string }> = {};

  const http = () => request(app.getHttpServer());
  type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
  const asBuyer = (who: string, method: Method, url: string) =>
    http()[method](url).set('Authorization', buyers[who].auth);
  const mine = (who: string, method: Method, slug = shop.slug) =>
    asBuyer(who, method, `/auth/comprador/bloqueos/${slug}`);
  const inStore = (who: string, method: Method, path: string, slug = shop.slug) =>
    http()[method](`/${slug}/tienda${path}`).set('Authorization', customers[who].auth);
  const asShop = (method: Method, url: string) =>
    http()[method](`/messaging/conversations${url}`).set('Authorization', owner.auth);
  const shopWrites = async (chat: string, content: string) =>
    (
      await asShop('post', `/${chat}/messages`)
        .send({ clientMessageId: randomUUID(), content })
        .expect(201)
    ).body as { id: string };
  type Shown = { id: string; content: string; estado?: string };
  const seenBy = async (who: string) =>
    (await inStore(who, 'get', '/chat').expect(200)).body as {
      bloqueada: boolean;
      messages: Shown[];
    };
  const textsOf = async (who: string) => (await seenBy(who)).messages.map((m) => m.content);
  type InboxRow = {
    tienda: { slug: string };
    bloqueada: boolean;
    noLeidos: number;
    ultimo: { texto: string } | null;
  };
  const rowOf = async (who: string) => {
    const { body } = await asBuyer(who, 'get', '/auth/comprador/chats').expect(200);
    return (body.chats as InboxRow[]).find((row) => row.tienda.slug === shop.slug);
  };
  async function order(clienteId: string, estado: 'CONFIRMADO' | 'ENTREGADO') {
    const pedido = await prisma.pedido.create({
      data: { businessId: shop.id, clienteId, canalOrigen: 'web', estado, total: 10 },
      select: { id: true },
    });
    await prisma.pedidoItem.create({
      data: {
        businessId: shop.id,
        pedidoId: pedido.id,
        productoId: gorra.id,
        cantidad: 1,
        precioUnitario: 10,
      },
    });
    return pedido;
  }

  const business = (label: string) =>
    prisma.empresa.create({
      data: {
        nombre: `Bloqueo ${label} ${suffix}`,
        slug: `bloqueo-${label}-${suffix}`,
        configuracion: {},
      },
      select: { id: true, slug: true },
    });

  async function buyer(key: string, userId?: string) {
    const { id } = await prisma.comprador.create({
      data: {
        email: `bloqueo-${key}-${suffix}@example.test`,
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
    buyers[key] = { auth: `Bearer ${token}`, id };
  }

  async function customer(key: string, compradorId?: string) {
    const { id } = await prisma.cliente.create({
      data: {
        businessId: shop.id,
        nombre: `Nombre de ${key}`,
        email: `bloqueo-${key}-${suffix}@example.test`,
        compradorId,
      },
      select: { id: true },
    });
    customers[key] = { auth: `Bearer ${signCustomerToken(id, shop.id)}`, id };
  }

  async function chat(person: { customerId: string } | { externalUserId: string }) {
    const { id } = await prisma.conversation.create({
      data: { businessId: shop.id, type: 'DIRECT' },
      select: { id: true },
    });
    const place = { conversationId: id, businessId: shop.id };
    await prisma.conversationParticipant.create({
      data: { ...place, userId: owner.userId, isAdmin: true },
    });
    await prisma.conversationParticipant.create({ data: { ...place, ...person } });
    return id;
  }

  beforeAll(async () => {
    suffix = Date.now();
    const env = { WEB_APP_URL: 'https://app.wapsell.test', MESSAGE_ALERT_AFTER_MS: '0' };
    for (const [key, value] of Object.entries({ ...env, MESSAGE_ALERT_EVERY_MS: '0' })) {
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

    shop = await business('kiosco');
    other = await business('otro');
    const email = `bloqueo-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: 'Dueña', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email, nombre: 'Dueña', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const claims = {
      sub: usuario.id,
      email,
      nombre: 'Dueña',
      businessId: shop.id,
      permisos: [],
    };
    owner = {
      auth: `Bearer ${signStaffToken(claims)}`,
      userId: user.id,
      usuarioId: usuario.id,
    };
    gorra = await createStoreProduct(prisma, shop.id, 'Gorra', 'A', suffix);
    await createStoreProduct(prisma, other.id, 'Yerba', 'B', suffix);

    await buyer('ana');
    await buyer('beto');
    await customer('ana', buyers.ana.id);
    await customer('beto', buyers.beto.id);
    await customer('caro');
    const person = await prisma.user.create({
      data: { email: `bloqueo-juana-${suffix}@example.test`, nombre: 'Juana' },
      select: { id: true },
    });
    juana = person.id;
    await buyer('juana', juana);
    chatAna = await chat({ customerId: customers.ana.id });
    chatCaro = await chat({ customerId: customers.caro.id });
    chatJuana = await chat({ externalUserId: juana });
    await shopWrites(chatAna, 'Hola Ana');
  }, 180000);

  afterAll(async () => {
    const companies = [shop.id, other.id];
    const scope = { where: { businessId: { in: companies } } };
    await prisma.comprador
      .deleteMany({ where: { email: { contains: String(suffix) } } })
      .catch(() => undefined);
    await prisma.auditLog.deleteMany(scope);
    await deleteStoreCompanies(prisma, companies).catch(() => undefined);
    await prisma.usuarioPermiso.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { id: { in: [owner.userId, juana] } } });
    await prisma.usuario.deleteMany(scope);
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.comprador.deleteMany({ where: { email: { contains: String(suffix) } } });
    await app.close();
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('needs a buyer and a known store', async () => {
    await http().put(`/auth/comprador/bloqueos/${shop.slug}`).expect(401);
    await http().get('/auth/comprador/bloqueos').expect(401);
    await http()
      .put(`/auth/comprador/bloqueos/${shop.slug}`)
      .set('Authorization', owner.auth)
      .expect(401);
    await mine('ana', 'put', `no-existe-${suffix}`).expect(404);
    expect(await prisma.tiendaBloqueada.count({ where: { comercioId: shop.id } })).toBe(0);
  });

  describe('la tienda ya no le escribe', () => {
    it('is on the list of who blocked it, once, with their orders in progress', async () => {
      const pedido = await order(customers.ana.id, 'CONFIRMADO');
      const before = await mine('ana', 'get').expect(200);
      expect(before.body).toMatchObject({ bloqueada: false, pedidosEnCurso: 1 });
      const blocked = await mine('ana', 'put').expect(200);
      expect(blocked.body).toMatchObject({
        tienda: { slug: shop.slug },
        bloqueada: true,
        pedidosEnCurso: 1,
      });
      await mine('ana', 'put').expect(200);
      const list = await asBuyer('ana', 'get', '/auth/comprador/bloqueos').expect(200);
      expect(list.body.tiendas).toEqual([expect.objectContaining({ slug: shop.slug })]);
      expect((await asBuyer('beto', 'get', '/auth/comprador/bloqueos').expect(200)).body).toEqual({
        tiendas: [],
      });
      await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: 'ENTREGADO' } });
    });

    it('sends, and nothing arrives: one tick for the store, no unread, no e-mail', async () => {
      const { id } = await shopWrites(chatAna, 'Oferta solo por hoy');
      const chat = await seenBy('ana');
      expect(chat.bloqueada).toBe(true);
      expect(chat.messages.map((m) => m.content)).toEqual(['Hola Ana']);
      expect(await rowOf('ana')).toMatchObject({
        bloqueada: true,
        ultimo: { texto: 'Hola Ana' },
      });
      await inStore('ana', 'post', '/chat/leido').expect(204);
      expect(await rowOf('ana')).toMatchObject({ noLeidos: 0 });
      // Nor by its id: neither a reaction nor a quote.
      await inStore('ana', 'put', `/chat/mensajes/${id}/reaccion`)
        .send({ emoji: '👍' })
        .expect(404);

      const shown = await asShop('get', `/${chatAna}/messages`).expect(200);
      const theirs = (shown.body as Shown[]).map(({ content, estado }) => [content, estado]);
      expect(theirs).toEqual([
        ['Hola Ana', 'leido'],
        ['Oferta solo por hoy', 'enviado'],
      ]);
      expect(JSON.stringify(shown.body)).not.toMatch(/retenido|bloque/i);
      const inbox = await asShop('get', '').expect(200);
      expect(JSON.stringify(inbox.body)).not.toMatch(/retenido|bloque/i);

      await app.get(MessagingAlertsService).emailUnread(new Date(Date.now() + 1000));
      expect(sent.filter((mail) => mail.to.includes('-ana-'))).toEqual([]);
    });

    it('cannot slip something new into an old message', async () => {
      const { id } = await shopWrites(chatCaro, 'Hola Caro');
      expect(await textsOf('caro')).toEqual(['Hola Caro']);
      await inStore('caro', 'put', '/bloqueo').expect(200);
      const edited = await asShop('patch', `/${chatCaro}/messages/${id}`)
        .send({ content: 'Mirá esta oferta' })
        .expect(200);
      expect(JSON.stringify(edited.body)).not.toMatch(/retenido|bloque/i);
      expect(await textsOf('caro')).toEqual([]);
      await inStore('caro', 'delete', '/bloqueo').expect(200);
    });

    it('still tells them about their order, also by e-mail, and not about one it made up', async () => {
      const pedido = await order(customers.ana.id, 'CONFIRMADO');
      const notices = app.get(OrderNoticeService);
      await notices.toPay(
        shop.id,
        { id: randomUUID(), clienteId: customers.ana.id, total: 10, costoEnvio: 0 },
        'https://app.wapsell.test/pagar',
      );
      expect(await textsOf('ana')).toEqual(['Hola Ana']);
      const about = { id: pedido.id, clienteId: customers.ana.id, total: 10, numero: 7 };
      await notices.status(shop.id, about, 'EN_CAMINO');
      expect(await textsOf('ana')).toEqual(['Hola Ana', 'Tu pedido está en camino.']);
      expect(await rowOf('ana')).toMatchObject({ noLeidos: 1 });
      await app.get(MessagingAlertsService).emailUnread(new Date(Date.now() + 1000));
      const mails = sent.filter((mail) => mail.to.includes('-ana-'));
      expect(mails).toHaveLength(1);
      expect(mails[0].html).toContain('está en camino');
      await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: 'ENTREGADO' } });
    });

    it('they do not write to it either, not even what they had scheduled', async () => {
      const text = { clientMessageId: randomUUID(), content: 'Hola?' };
      const refused = await inStore('ana', 'post', '/chat/mensajes').send(text).expect(409);
      expect(refused.body.message).toContain('Desbloqueala');
      const scheduled = await prisma.scheduledMessage.create({
        data: {
          businessId: shop.id,
          conversationId: chatAna,
          content: 'Programado antes',
          sendAt: new Date(),
          authorCustomerId: customers.ana.id,
        },
      });
      expect(await app.get(MessagingService).sendScheduled(scheduled.id)).toBeNull();
    });

    it('the store does not see when they are here', async () => {
      const messaging = app.get(MessagingService);
      const context = { businessId: shop.id, userId: null, customerId: customers.ana.id };
      await messaging.recordLastSeen(context as never, new Date());
      const seen = () =>
        prisma.cliente.findUnique({
          where: { id: customers.ana.id },
          select: { lastSeenAt: true },
        });
      expect((await seen())?.lastSeenAt).toBeNull();
      expect(await messaging.presenceHiddenBy(shop.id, [customers.ana.id])).toEqual(
        new Set([customers.ana.id]),
      );
    });
  });

  describe('sus productos no le aparecen', () => {
    const slugsIn = (body: { negocios: Array<{ slug: string }> }) =>
      body.negocios.map((n) => n.slug);

    it('leaves the store out of what they see, and only of what they see', async () => {
      const visitor = await http().get('/explorar').expect(200);
      expect(slugsIn(visitor.body)).toEqual(expect.arrayContaining([shop.slug, other.slug]));
      expect(visitor.headers['cache-control']).toBe('public, max-age=60');

      const own = await asBuyer('ana', 'get', '/explorar').expect(200);
      expect(slugsIn(own.body)).toContain(other.slug);
      expect(JSON.stringify(own.body)).not.toContain(shop.slug);
      expect(own.headers['cache-control']).toBe('private, no-store');
      expect(slugsIn((await asBuyer('beto', 'get', '/explorar').expect(200)).body)).toContain(
        shop.slug,
      );
      // An old session is a visitor's, not an error.
      const old = await http().get('/explorar').set('Authorization', 'Bearer vencida').expect(200);
      expect(slugsIn(old.body)).toContain(shop.slug);
    });

    it('neither searching, nor suggested, nor among favorites and usual products', async () => {
      const q = encodeURIComponent(gorra.nombre);
      const found = await asBuyer('beto', 'get', `/explorar/buscar?q=${q}`).expect(200);
      expect(found.body.total).toBe(1);
      const hidden = await asBuyer('ana', 'get', `/explorar/buscar?q=${q}`).expect(200);
      expect(JSON.stringify(hidden.body.productos)).not.toContain(shop.slug);
      expect(slugsIn(hidden.body)).not.toContain(shop.slug);
      const hint = await asBuyer('ana', 'get', `/explorar/sugerencias?q=${q}`).expect(200);
      expect(JSON.stringify([hint.body.productos, hint.body.negocios])).not.toContain(shop.slug);

      await prisma.compradorFavorito.createMany({
        data: ['ana', 'beto'].map((who) => ({
          compradorId: buyers[who].id,
          productoId: gorra.id,
        })),
      });
      await order(customers.ana.id, 'ENTREGADO');
      await order(customers.ana.id, 'ENTREGADO');
      const favorites = async (who: string) =>
        (await asBuyer(who, 'get', '/auth/comprador/favoritos').expect(200)).body;
      expect(JSON.stringify(await favorites('beto'))).toContain(gorra.id);
      expect(JSON.stringify(await favorites('ana'))).not.toContain(shop.slug);
      const bought = await asBuyer('ana', 'get', '/auth/comprador/compras').expect(200);
      expect(bought.body.frecuentes).toEqual([]);
      expect(bought.body.recientes.length).toBeGreaterThan(0);
    });
  });

  it('undone, the store writes again; what it sent meanwhile never arrives', async () => {
    const undone = await mine('ana', 'delete').expect(200);
    expect(undone.body.bloqueada).toBe(false);
    await shopWrites(chatAna, 'Hola de nuevo');
    expect(await textsOf('ana')).toEqual([
      'Hola Ana',
      'Tu pedido está en camino.',
      'Hola de nuevo',
    ]);
    expect(JSON.stringify((await asBuyer('ana', 'get', '/explorar').expect(200)).body)).toContain(
      shop.slug,
    );
    await inStore('ana', 'post', '/chat/mensajes')
      .send({ clientMessageId: randomUUID(), content: 'Hola' })
      .expect(201);
  });

  it('works for a customer without a Wapsell account, and follows them when they get one', async () => {
    await http().put(`/${shop.slug}/tienda/bloqueo`).expect(401);
    await inStore('caro', 'put', '/bloqueo', other.slug).expect(403);
    expect((await inStore('caro', 'put', '/bloqueo').expect(200)).body.bloqueada).toBe(true);
    await shopWrites(chatCaro, 'Hola?');
    expect(await textsOf('caro')).toEqual([]);

    await buyer('caro');
    await prisma.cliente.update({
      where: { id: customers.caro.id },
      data: { compradorId: buyers.caro.id },
    });
    const list = await asBuyer('caro', 'get', '/auth/comprador/bloqueos').expect(200);
    expect(list.body.tiendas).toHaveLength(1);
    await mine('caro', 'delete').expect(200);
    expect((await inStore('caro', 'get', '/bloqueo').expect(200)).body.bloqueada).toBe(false);
  });

  it('works for a creator in the chat a business opened with them', async () => {
    const theirs = `/red/chats/${chatJuana}/mensajes`;
    await shopWrites(chatJuana, 'Te proponemos algo');
    await mine('juana', 'put').expect(200);
    await shopWrites(chatJuana, '¿Lo viste?');
    const chat = (await asBuyer('juana', 'get', theirs).expect(200)).body;
    expect(chat.bloqueada).toBe(true);
    expect(chat.mensajes.map((m: Shown) => m.content)).toEqual(['Te proponemos algo']);
    const [row] = (await asBuyer('juana', 'get', '/red/chats').expect(200)).body;
    expect(row).toMatchObject({ bloqueada: true, sinLeer: 1 });
    await asBuyer('juana', 'post', theirs)
      .send({ clientMessageId: randomUUID(), content: 'No, gracias' })
      .expect(409);
    const shown = await asShop('get', `/${chatJuana}/messages`).expect(200);
    expect((shown.body as Shown[]).at(-1)?.estado).toBe('enviado');
  });

  it('goes away with the account of who blocked', async () => {
    await mine('beto', 'put').expect(200);
    await prisma.tiendaBloqueada.create({
      data: { clienteId: customers.beto.id, comercioId: shop.id },
    });
    await asBuyer('beto', 'post', '/auth/comprador/eliminar-cuenta')
      .send({ confirmacion: 'ELIMINAR' })
      .expect((response) => expect(response.status).toBeLessThan(300));
    const left = await prisma.tiendaBloqueada.count({
      where: { OR: [{ compradorId: buyers.beto.id }, { clienteId: customers.beto.id }] },
    });
    expect(left).toBe(0);
  });
});
