import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { EmailService } from '../../src/email/email.service';
import { ExplorerService } from '../../src/explorer/explorer.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { createStoreProduct, deleteStoreCompanies } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * OR-B4-065 (Owner, 2026-12-23) — «Reportar»: a buyer, a store's customer, a creator or a team
 * reports what they see; Wapsell reads it with a copy of what was there and suspends or dismisses.
 * The reported one reads the reason and never who did it, and nobody with an order in progress is
 * left without an answer.
 */
describe('Reportes', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const storage = mkdtempSync(path.join(tmpdir(), 'reportes-'));
  const sent: Array<{ to: string; subject: string; html: string }> = [];
  let app: INestApplication;
  let prisma: PrismaService;
  let suffix: number;
  let hq: { id: string; slug: string };
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  let yerba: string;
  let gorra: string;
  let theirs: string;
  let photo: string;
  let chatId: string;
  let creatorChat: string;
  let creatorAlias: string;
  const team: Record<string, { auth: string; usuarioId: string; userId: string; email: string }> =
    {};
  const buyers: Record<string, { auth: string; id: string; email: string }> = {};
  /** Customers of `shop`: Ana is also a buyer, Caro only bought there. */
  const customers: Record<string, { auth: string; id: string }> = {};

  const http = () => request(app.getHttpServer());
  const report = (who: string, body: object) =>
    http().post('/auth/comprador/reportes').set('Authorization', buyers[who].auth).send(body);
  const reportInStore = (who: string, body: object, slug = shop.slug) =>
    http().post(`/${slug}/tienda/reportes`).set('Authorization', customers[who].auth).send(body);
  const wapsell = (method: 'get' | 'post', url: string, who = 'wapsell') =>
    http()[method](`/platform-admin/reportes${url}`).set('Authorization', team[who].auth);
  type Shown = { id: string; tipo: string; detalle: string; quien: { email: string } | null };
  type Case = { clave: string; nombre: string; suspendido: boolean; reportes: Shown[] };
  const casesIn = async (estado: string): Promise<Case[]> =>
    (await wapsell('get', `?estado=${estado}`).expect(200)).body.casos;
  const caseOf = async (estado: string, clave: string) =>
    (await casesIn(estado)).find((c) => c.clave === clave);
  const write = (content: string) =>
    http()
      .post(`/messaging/conversations/${chatId}/messages`)
      .set('Authorization', team.owner.auth)
      .send({ clientMessageId: randomUUID(), content });
  const lastEmails = () => sent.splice(0);
  /** The stores anyone sees in Wapsell at this moment. */
  const storesShown = async () =>
    (await app.get(ExplorerService).explore()).negocios.map((n) => n.slug);

  async function business(label: string) {
    return prisma.empresa.create({
      data: {
        nombre: `Reportes ${label} ${suffix}`,
        slug: `reportes-${label}-${suffix}`,
        configuracion: {
          negocio: { descripcion: 'Una descripción ofensiva', direccion: 'Lavalle 100' },
        },
      },
      select: { id: true, slug: true },
    });
  }

  async function member(key: string, businessId: string, role: 'OWNER' | 'VENDEDOR') {
    const email = `reportes-${key}-${suffix}@example.test`;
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
    const auth = `Bearer ${signStaffToken(claims)}`;
    team[key] = { auth, usuarioId: usuario.id, userId: user.id, email };
  }

  async function buyer(key: string, userId?: string) {
    const email = `reportes-${key}-${suffix}@example.test`;
    const { id } = await prisma.comprador.create({
      data: { email, nombre: `Nombre de ${key}`, emailVerificadoAt: new Date(), userId },
      select: { id: true },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: id,
      typ: 'comprador',
    });
    buyers[key] = { auth: `Bearer ${token}`, id, email };
  }

  async function customer(key: string, compradorId?: string) {
    const { id } = await prisma.cliente.create({
      data: {
        businessId: shop.id,
        nombre: `Nombre de ${key}`,
        email: `reportes-${key}-${suffix}@example.test`,
        compradorId,
      },
      select: { id: true },
    });
    customers[key] = { auth: `Bearer ${signCustomerToken(id, shop.id)}`, id };
  }

  /** The shop's chat with a customer or a creator, with a message from each side. */
  async function chat(
    person: { customerId: string } | { externalUserId: string },
    texts: { theirs: string; shops: string },
  ) {
    const { id } = await prisma.conversation.create({
      data: { businessId: shop.id, type: 'DIRECT' },
      select: { id: true },
    });
    const place = { conversationId: id, businessId: shop.id };
    await prisma.conversationParticipant.create({
      data: { ...place, userId: team.owner.userId, isAdmin: true },
    });
    await prisma.conversationParticipant.create({ data: { ...place, ...person } });
    const author =
      'customerId' in person
        ? { authorCustomerId: person.customerId }
        : { authorExternalUserId: person.externalUserId };
    const say = (sequence: number, content: string, from: object, deletedAt?: Date) =>
      prisma.message.create({
        data: {
          ...place,
          ...from,
          sequence,
          clientMessageId: randomUUID(),
          type: 'TEXT',
          content,
          deletedAt,
        },
      });
    await say(1, texts.theirs, author);
    await say(2, texts.shops, { authorUserId: team.owner.userId });
    await say(3, 'Mensaje borrado', { authorUserId: team.owner.userId }, new Date());
    return id;
  }

  beforeAll(async () => {
    suffix = Date.now();
    const env = {
      PLATFORM_ADMIN_EMAILS: `reportes-wapsell-${suffix}@example.test`,
      CATALOG_STORAGE_DIR: storage,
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
    // As in main.ts: what a phone sends is checked before anything reads it.
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    prisma = moduleFixture.get(PrismaService);

    hq = await business('hq');
    shop = await business('kiosco');
    other = await business('otro');
    await member('wapsell', hq.id, 'OWNER');
    await member('owner', shop.id, 'OWNER');
    await member('seller', shop.id, 'VENDEDOR');
    // In `shadow` the audit trail asks for the legacy assignment.
    await seedUsuarioPermissions(prisma, [team.owner.usuarioId], ['audit.leer']);
    const product = async (tag: string, businessId = shop.id) =>
      (await createStoreProduct(prisma, businessId, 'Rep', tag, suffix)).id;
    yerba = await product('A');
    gorra = await product('B');
    theirs = await product('Z', other.id);
    const storageKey = `${shop.id}/gorra.webp`;
    mkdirSync(path.join(storage, shop.id));
    writeFileSync(path.join(storage, storageKey), 'una foto');
    // The gorra's own photo is the one reported (the fixture's stand-in photo goes).
    await prisma.productoFoto.deleteMany({ where: { productoId: gorra } });
    photo = (
      await prisma.productoFoto.create({
        data: {
          businessId: shop.id,
          productoId: gorra,
          storageKey,
          mimeType: 'image/webp',
          sizeBytes: 8,
          orden: 0,
        },
        select: { id: true },
      })
    ).id;

    await buyer('ana');
    await buyer('beto');
    await customer('ana', buyers.ana.id);
    await customer('caro');
    chatId = await chat(
      { customerId: customers.ana.id },
      { theirs: 'Vivo en Lavalle 200', shops: 'Un insulto' },
    );

    const juana = await prisma.user.create({
      data: { email: `reportes-juana-${suffix}@example.test`, nombre: 'Juana' },
      select: { id: true },
    });
    await buyer('juana', juana.id);
    creatorAlias = `juana_${suffix.toString(36)}`;
    await prisma.networkProfile.create({
      data: {
        userId: juana.id,
        alias: creatorAlias,
        nombreVisible: 'Juana Crea',
        bio: 'Una bio ofensiva',
        visibilidad: 'PUBLICO',
      },
    });
    creatorChat = await chat(
      { externalUserId: juana.id },
      { theirs: 'Hola, soy Juana', shops: 'Otro insulto' },
    );
  }, 180000);

  afterAll(async () => {
    const companies = [hq.id, shop.id, other.id];
    const scope = { where: { businessId: { in: companies } } };
    const people = Object.values(team).map((p) => p.usuarioId);
    await prisma.reporte.deleteMany({
      where: {
        OR: [
          { comercioId: { in: companies } },
          { resueltoPorId: { in: people } },
          { usuarioId: { in: people } },
          { compradorId: buyers.beto?.id },
        ],
      },
    });
    // The audit trail and the chats restrict deleting the members they cite.
    await prisma.auditLog.deleteMany(scope);
    await deleteStoreCompaniesExceptTeams(companies);
    await prisma.usuarioPermiso.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: { in: people } } });
    await prisma.usuario.deleteMany(scope);
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.comprador.deleteMany({ where: { email: { contains: String(suffix) } } });
    await app.close();
    rmSync(storage, { recursive: true, force: true });
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  /** The shared clean-up deletes the businesses at the end, which their teams still restrict. */
  async function deleteStoreCompaniesExceptTeams(companies: string[]) {
    await deleteStoreCompanies(prisma, companies).catch(() => undefined);
  }

  describe('quién y qué se reporta', () => {
    it('takes a report once, with a copy of what was there, and tells Wapsell', async () => {
      const body = {
        tipo: 'TIENDA',
        tienda: shop.slug,
        motivo: 'ESTAFA',
        detalle: 'Pagué y no llegó',
      };
      const first = await report('ana', body).expect(200);
      expect(first.body).toEqual({ enviado: true, repetido: false });
      const again = await report('ana', { ...body, detalle: 'Otra vez' }).expect(200);
      expect(again.body).toEqual({ enviado: true, repetido: true });

      const rows = await prisma.reporte.findMany({ where: { comercioId: shop.id } });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        tipo: 'TIENDA',
        motivo: 'ESTAFA',
        detalle: 'Pagué y no llegó',
        compradorId: buyers.ana.id,
        estado: 'ABIERTO',
        contenido: { descripcion: 'Una descripción ofensiva', logo: null },
      });
      const emails = lastEmails();
      expect(emails).toHaveLength(1);
      expect(emails[0].to).toBe(team.wapsell.email);
      expect(emails[0].html).toContain('Pagué y no llegó');
      expect(emails[0].html).toContain('https://app.wapsell.test/es/platform-admin/reportes');
      expect(emails[0].html).not.toContain('Nombre de ana');
    });

    it('needs a buyer, a known store or product, and one of the reasons', async () => {
      const body = { tipo: 'TIENDA', tienda: shop.slug, motivo: 'ESTAFA' };
      await http().post('/auth/comprador/reportes').send(body).expect(401);
      await http()
        .post('/auth/comprador/reportes')
        .set('Authorization', customers.ana.auth)
        .send(body)
        .expect(401);
      await report('beto', { ...body, motivo: 'SPAM' }).expect(400);
      await report('beto', { ...body, motivo: 'OTRO' }).expect(400);
      await report('beto', { ...body, detalle: 'a'.repeat(1001) }).expect(400);
      await report('beto', { ...body, tipo: 'PEDIDO' }).expect(400);
      await report('beto', { ...body, tienda: `no-existe-${suffix}` }).expect(404);
      await report('beto', { tipo: 'TIENDA', motivo: 'ESTAFA' }).expect(404);
      const product = { tipo: 'PRODUCTO', tienda: shop.slug, motivo: 'PROHIBIDO' };
      await report('beto', product).expect(404);
      await report('beto', { ...product, productoId: theirs }).expect(404);
      expect(await prisma.reporte.count({ where: { comercioId: shop.id } })).toBe(1);
      expect(sent).toHaveLength(0);
    });

    it("takes a store customer's report, as the buyer they are when they have an account", async () => {
      const product = { tipo: 'PRODUCTO', productoId: gorra, motivo: 'SUPLANTACION' };
      await reportInStore('caro', product).expect(200);
      await reportInStore('ana', { tipo: 'CHAT', motivo: 'ACOSO' }).expect(200);
      // The same person by the other door: already reported.
      const again = await reportInStore('ana', { tipo: 'TIENDA', motivo: 'OFENSIVO' }).expect(200);
      expect(again.body.repetido).toBe(true);
      await reportInStore('ana', { tipo: 'TIENDA', motivo: 'ESTAFA' }, other.slug).expect(403);
      await reportInStore('caro', { tipo: 'CHAT', motivo: 'ACOSO' }).expect(404);
      await http().post(`/${shop.slug}/tienda/reportes`).send(product).expect(401);

      const byProduct = await prisma.reporte.findFirstOrThrow({ where: { productoId: gorra } });
      expect(byProduct).toMatchObject({ clienteId: customers.caro.id, compradorId: null });
      expect(byProduct.contenido).toMatchObject({ precio: '10.00', fotos: [{ id: photo }] });
      const byChat = await prisma.reporte.findFirstOrThrow({ where: { conversationId: chatId } });
      expect(byChat).toMatchObject({ clienteId: null, compradorId: buyers.ana.id });
      // What the person can read, and who said it: never a deleted message.
      expect(byChat.contenido).toMatchObject({
        mensajes: [
          { de: 'PERSONA', texto: 'Vivo en Lavalle 200' },
          { de: 'TIENDA', texto: 'Un insulto' },
        ],
      });
      lastEmails();
    });

    it("takes a creator's report of their own chat, and nobody else's", async () => {
      const body = { tipo: 'CHAT', conversacionId: creatorChat, motivo: 'ACOSO' };
      await report('juana', body).expect(200);
      await report('juana', { ...body, conversacionId: chatId }).expect(404);
      // A buyer who is not joined to a person has no creator's chats.
      await report('beto', body).expect(409);
    });

    it('takes a report about a creator from a buyer or a team that sees creators', async () => {
      const body = { motivo: 'OFENSIVO', detalle: 'La bio' };
      await report('beto', { ...body, tipo: 'CREADOR', creador: creatorAlias }).expect(200);
      await report('beto', { ...body, tipo: 'CREADOR', creador: 'nadie_asi' }).expect(404);
      const url = `/red/creadores/${creatorAlias}/reportes`;
      await http().post(url).set('Authorization', team.seller.auth).send(body).expect(200);
      await http().post(url).send(body).expect(401);
      const rows = await prisma.reporte.findMany({
        where: { tipo: 'CREADOR', Creador: { NetworkProfile: { alias: creatorAlias } } },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows.map((r) => [r.compradorId, r.usuarioId, r.comercioId])).toEqual([
        [buyers.beto.id, null, null],
        [null, team.seller.usuarioId, null],
      ]);
      expect(rows[0].contenido).toMatchObject({ alias: creatorAlias, bio: 'Una bio ofensiva' });
      lastEmails();
    });

    it('stops at ten a day', async () => {
      await buyer('insistente');
      await prisma.reporte.createMany({
        data: Array.from({ length: 10 }, () => ({
          tipo: 'TIENDA',
          comercioId: other.id,
          motivo: 'SPAM',
          contenido: {},
          compradorId: buyers.insistente.id,
          estado: 'DESCARTADO',
          resueltoAt: new Date(),
        })),
      });
      const body = { tipo: 'TIENDA', tienda: other.slug, motivo: 'ESTAFA' };
      const refused = await report('insistente', body).expect(429);
      expect(refused.body.message).toContain('mañana');
      await prisma.reporte.deleteMany({ where: { compradorId: buyers.insistente.id } });
    });
  });

  describe('la pantalla de Wapsell', () => {
    it('is only for Wapsell', async () => {
      await http().get('/platform-admin/reportes').expect(401);
      await wapsell('get', '', 'owner').expect(403);
      await wapsell('post', `/${randomUUID()}/suspender`, 'owner')
        .send({ motivo: 'Porque se me ocurre' })
        .expect(403);
      await http()
        .get('/platform-admin/reportes')
        .set('Authorization', customers.ana.auth)
        .expect(403);
    });

    it('puts together what is about the same, with who reported and what they saw', async () => {
      const store = await caseOf('abiertos', `TIENDA:${shop.id}`);
      expect(store).toMatchObject({
        sobre: 'TIENDA',
        enlace: `/tienda/${shop.slug}`,
        suspendido: false,
        motivo: null,
      });
      // The store and its two chats: one case. The product and the creator are others.
      expect(store?.reportes.map((r) => r.tipo)).toEqual(['TIENDA', 'CHAT', 'CHAT']);
      expect(store?.reportes[0]).toMatchObject({
        motivo: 'Estafa o engaño',
        detalle: 'Pagué y no llegó',
        quien: { como: 'COMPRADOR', nombre: 'Nombre de ana', email: buyers.ana.email },
      });
      const product = await caseOf('abiertos', `PRODUCTO:${gorra}`);
      expect(product).toMatchObject({ enlace: `/tienda/${shop.slug}/producto/${gorra}` });
      expect(product?.reportes[0]).toMatchObject({
        quien: { como: 'CLIENTE' },
        contenido: { fotos: [photo] },
      });
      const all = (await wapsell('get', '').expect(200)).body;
      expect(all.pendientes).toBeGreaterThanOrEqual(6);
      expect(JSON.stringify(all)).not.toContain('storageKey');
    });

    it('opens the photos of a report, and only those', async () => {
      const id = (await caseOf('abiertos', `PRODUCTO:${gorra}`))?.reportes[0].id as string;
      const res = await wapsell('get', `/${id}/archivos/${photo}`).expect(200);
      expect(res.headers['content-type']).toBe('image/webp');
      expect(res.headers['cache-control']).toContain('private');
      await wapsell('get', `/${id}/archivos/${randomUUID()}`).expect(404);
      const store = (await caseOf('abiertos', `TIENDA:${shop.id}`))?.reportes[0].id as string;
      await wapsell('get', `/${store}/archivos/${photo}`).expect(404);
      await wapsell('get', `/${id}/archivos/${photo}`, 'owner').expect(403);
    });
  });

  describe('suspender una tienda', () => {
    let reportId: string;
    const motivo = 'Cobra y no entrega.';

    beforeAll(async () => {
      reportId = (await caseOf('abiertos', `TIENDA:${shop.id}`))?.reportes[0].id as string;
      lastEmails();
    });

    it('needs a reason, answers every report about it at once and tells the owner why', async () => {
      await wapsell('post', `/${reportId}/suspender`).send({ motivo: 'no' }).expect(400);
      await wapsell('post', `/${reportId}/suspender`).send({}).expect(400);
      expect(await storesShown()).toContain(shop.slug);
      await wapsell('post', `/${reportId}/suspender`).send({ motivo }).expect(200);
      await wapsell('post', `/${reportId}/suspender`).send({ motivo }).expect(409);

      expect(await caseOf('abiertos', `TIENDA:${shop.id}`)).toBeUndefined();
      expect(await caseOf('suspendidos', `TIENDA:${shop.id}`)).toMatchObject({
        suspendido: true,
        motivo,
        reportes: [{ resolucion: motivo }, { resolucion: motivo }, { resolucion: motivo }],
      });
      // The product's report is another matter.
      expect(await caseOf('abiertos', `PRODUCTO:${gorra}`)).toBeDefined();

      const emails = lastEmails();
      expect(emails.map((e) => e.to)).toEqual([team.owner.email]);
      expect(emails[0].html).toContain(motivo);
      const audit = await http()
        .get('/auditoria?tema=plataforma')
        .set('Authorization', team.owner.auth)
        .expect(200);
      expect(audit.body.items[0]).toMatchObject({ nombre: 'Wapsell suspendió la tienda', motivo });
      const me = await http().get('/auth/me').set('Authorization', team.owner.auth).expect(200);
      expect(me.body.suspension).toMatchObject({ motivo });
      // Nothing of this says who reported.
      for (const text of [emails[0].html, JSON.stringify(audit.body), JSON.stringify(me.body)]) {
        expect(text).not.toMatch(/Nombre de ana|Pagué y no llegó/);
        expect(text).not.toContain(buyers.ana.email);
      }
    });

    it('takes the store and its products out of sight, and keeps where to find it', async () => {
      const info = (await http().get(`/${shop.slug}/tienda`).expect(200)).body;
      expect(info).toMatchObject({
        suspendida: true,
        pagosOnline: false,
        contacto: { direccion: 'Lavalle 100', descripcion: '' },
        centro: null,
      });
      expect((await http().get(`/${shop.slug}/tienda/catalogo`).expect(200)).body.total).toBe(0);
      expect((await http().get(`/${shop.slug}/tienda/productos`).expect(200)).body).toEqual([]);
      await http().get(`/${shop.slug}/tienda/productos/${yerba}`).expect(404);
      await http().get(`/${shop.slug}/tienda/productos/${gorra}/fotos/${photo}`).expect(404);
      await http().get(`/${shop.slug}/tienda/logo`).expect(404);
      // At once, although the list is kept for a minute.
      expect(await storesShown()).toContain(other.slug);
      expect(await storesShown()).not.toContain(shop.slug);
      const listed = (await http().get('/auth/comprador/negocios').expect(200)).body;
      expect(listed.map((n: { slug: string }) => n.slug)).not.toContain(shop.slug);
    });

    it('takes no new orders nor customers, and lets in the ones it has', async () => {
      const tiendas = [{ slug: shop.slug, items: [{ productoId: yerba, cantidad: 1 }] }];
      const visitor = await http().post('/explorar/carrito').send({ tiendas }).expect(200);
      expect(visitor.body.tiendas[0].noCobra).toContain('está suspendida');
      await http()
        .post(`/${shop.slug}/tienda/mis-checkouts/${randomUUID()}/pagar`)
        .set('Authorization', customers.ana.auth)
        .expect(409);
      const enter = (who: string) =>
        http()
          .post(`/auth/comprador/negocio/${shop.slug}`)
          .set('Authorization', buyers[who].auth)
          .send({});
      await enter('beto').expect(409);
      await enter('ana').expect((res) => expect(res.status).toBeLessThan(300));
      await http()
        .post(`/auth/cliente/negocio/${shop.slug}/registro`)
        .send({ nombre: 'Nueva', email: `nueva-${suffix}@example.test`, password: randomUUID() })
        .expect(409);
      expect(await prisma.cliente.count({ where: { businessId: shop.id } })).toBe(2);
    });

    it('answers its customers, and writes to nobody else', async () => {
      const refused = await write('¿Por qué me reportaste?').expect(403);
      expect(refused.body.message).toContain('Tu tienda está suspendida');
      // With an order in progress the team can write; once it is over, it cannot.
      const order = await prisma.pedido.create({
        data: {
          businessId: shop.id,
          clienteId: customers.ana.id,
          canalOrigen: 'web',
          estado: 'CONFIRMADO',
          total: 10,
        },
      });
      await write('Tu pedido sale hoy').expect(201);
      await prisma.pedido.update({ where: { id: order.id }, data: { estado: 'ENTREGADO' } });
      await write('¿Seguro?').expect(403);
      // The customer asks: the team answers.
      await http()
        .post(`/${shop.slug}/tienda/chat/mensajes`)
        .set('Authorization', customers.ana.auth)
        .send({ clientMessageId: randomUUID(), content: '¿Y mi plata?' })
        .expect(201);
      await write('Te la devolvemos').expect(201);
    });

    it('comes back when Wapsell lifts it', async () => {
      const id = (await caseOf('suspendidos', `TIENDA:${shop.id}`))?.reportes[0].id as string;
      lastEmails();
      await wapsell('post', `/${id}/restituir`).expect(200);
      await wapsell('post', `/${id}/restituir`).expect(409);
      expect(await storesShown()).toContain(shop.slug);
      expect((await http().get(`/${shop.slug}/tienda`).expect(200)).body).toMatchObject({
        suspendida: false,
        contacto: { descripcion: 'Una descripción ofensiva' },
      });
      await http().get(`/${shop.slug}/tienda/productos/${yerba}`).expect(200);
      expect(lastEmails()).toEqual([
        expect.objectContaining({
          to: team.owner.email,
          subject: expect.stringContaining('levantó la suspensión'),
        }),
      ]);
      expect((await caseOf('cerrados', `TIENDA:${shop.id}`))?.suspendido).toBe(false);
      const me = await http().get('/auth/me').set('Authorization', team.owner.auth).expect(200);
      expect(me.body.suspension).toBeNull();
    });
  });

  describe('suspender un producto', () => {
    const motivo = 'Es una réplica.';
    const publish = (ids: string[]) =>
      http()
        .post('/catalogo/productos/publicacion')
        .set('Authorization', team.owner.auth)
        .send({ publicado: true, ids });

    beforeAll(async () => {
      const permiso = await prisma.permiso.upsert({
        where: { nombre: 'productos.gestionar' },
        update: {},
        create: { nombre: 'productos.gestionar' },
        select: { id: true },
      });
      await prisma.usuarioPermiso.create({
        data: { businessId: shop.id, usuarioId: team.owner.usuarioId, permisoId: permiso.id },
      });
    });

    it('leaves the store and nobody there can publish it again', async () => {
      const id = (await caseOf('abiertos', `PRODUCTO:${gorra}`))?.reportes[0].id as string;
      await wapsell('post', `/${id}/suspender`).send({ motivo }).expect(200);
      expect(await prisma.producto.findUniqueOrThrow({ where: { id: gorra } })).toMatchObject({
        publicado: false,
        destacado: false,
        suspensionMotivo: motivo,
      });
      await http().get(`/${shop.slug}/tienda/productos/${gorra}`).expect(404);
      await http().get(`/${shop.slug}/tienda/productos/${yerba}`).expect(200);

      const one = await http()
        .patch(`/catalogo/productos/${gorra}`)
        .set('Authorization', team.owner.auth)
        .send({ publicado: true })
        .expect(400);
      expect(one.body.message).toContain(motivo);
      expect((await publish([gorra, yerba]).expect(200)).body).toEqual({
        actualizados: 0,
        suspendidos: 1,
        sinFoto: 0,
      });
      // Not even writing it straight in the database.
      await expect(
        prisma.producto.update({ where: { id: gorra }, data: { publicado: true } }),
      ).rejects.toThrow();
      expect(lastEmails()[0].subject).toContain('Wapsell suspendió el producto');
    });

    it('can be published again once lifted, by its business', async () => {
      const id = (await caseOf('suspendidos', `PRODUCTO:${gorra}`))?.reportes[0].id as string;
      await wapsell('post', `/${id}/restituir`).expect(200);
      await http().get(`/${shop.slug}/tienda/productos/${gorra}`).expect(404);
      expect((await publish([gorra]).expect(200)).body).toEqual({
        actualizados: 1,
        suspendidos: 0,
        sinFoto: 0,
      });
      await http().get(`/${shop.slug}/tienda/productos/${gorra}`).expect(200);
      lastEmails();
    });
  });

  describe('suspender a un creador', () => {
    const as = (method: 'get' | 'post', url: string) =>
      http()[method](url).set('Authorization', buyers.juana.auth);
    const say = () =>
      as('post', `/red/chats/${creatorChat}/mensajes`).send({
        clientMessageId: randomUUID(),
        content: 'Hola',
      });
    let clave: string;

    beforeAll(async () => {
      const row = await prisma.networkProfile.findUniqueOrThrow({
        where: { alias: creatorAlias },
        select: { userId: true },
      });
      clave = `CREADOR:${row.userId}`;
    });

    it('takes the profile out of sight; the person reads their chats, and does not write', async () => {
      await say().expect((res) => expect(res.status).toBeLessThan(300));
      const reported = await caseOf('abiertos', clave);
      expect(reported).toMatchObject({ nombre: `@${creatorAlias}`, enlace: `/@/${creatorAlias}` });
      const id = reported?.reportes[0].id as string;
      await wapsell('post', `/${id}/suspender`).send({ motivo: 'Bio ofensiva.' }).expect(200);
      await http().get(`/red/@/${creatorAlias}`).expect(404);
      const refused = await say().expect(403);
      expect(refused.body.message).toContain('suspendió tu perfil');
      await as('get', `/red/chats/${creatorChat}/mensajes`).expect(200);
      expect(JSON.stringify((await as('get', '/red/perfil').expect(200)).body)).toContain(
        'Bio ofensiva.',
      );
      await as('post', '/red/perfil/publicar').expect((res) =>
        expect(res.status).toBeGreaterThanOrEqual(400),
      );
      expect(lastEmails().map((e) => e.to)).toEqual([buyers.juana.email]);
    });

    it('comes back private: publishing it is up to them', async () => {
      const id = (await caseOf('suspendidos', clave))?.reportes[0].id as string;
      await wapsell('post', `/${id}/restituir`).expect(200);
      expect(
        await prisma.networkProfile.findUniqueOrThrow({ where: { alias: creatorAlias } }),
      ).toMatchObject({ estado: 'ACTIVO', visibilidad: 'PRIVADO', suspensionMotivo: null });
      await say().expect((res) => expect(res.status).toBeLessThan(300));
      await http().get(`/red/@/${creatorAlias}`).expect(404);
      lastEmails();
    });
  });

  describe('una opinión (OR-B4-076)', () => {
    let insult: string;
    let foreign: string;
    const opinions = async () =>
      (await http().get(`/${shop.slug}/tienda/valoraciones`).expect(200)).body;
    const rated = async (clienteId: string, estrellas: number, comentario: string | null) => {
      const pedido = await prisma.pedido.create({
        data: {
          businessId: shop.id,
          clienteId,
          estado: 'ENTREGADO',
          canalOrigen: 'TIENDA',
          total: 1000,
        },
        select: { id: true },
      });
      const { id } = await prisma.valoracionPedido.create({
        data: { businessId: shop.id, pedidoId: pedido.id, clienteId, estrellas, comentario },
        select: { id: true },
      });
      return id;
    };

    beforeAll(async () => {
      insult = await rated(customers.caro.id, 1, 'El vendedor es un insulto');
      await rated(customers.ana.id, 5, 'Todo bien');
      foreign = await rated(customers.ana.id, 3, null);
      await buyer('dora');
      lastEmails();
    });

    afterAll(async () => {
      await prisma.reporte.deleteMany({ where: { tipo: 'OPINION', comercioId: shop.id } });
      await prisma.valoracionPedido.deleteMany({ where: { businessId: shop.id } });
      await prisma.pedido.deleteMany({ where: { businessId: shop.id } });
    });

    it('is reported once by a buyer or a customer, only where it is seen', async () => {
      const body = { tipo: 'OPINION', tienda: shop.slug, opinionId: insult, motivo: 'ACOSO' };
      expect((await report('dora', body).expect(200)).body.repetido).toBe(false);
      expect((await report('dora', body).expect(200)).body.repetido).toBe(true);
      await reportInStore('caro', body).expect(200);
      await report('dora', { ...body, tienda: other.slug }).expect(404);
      await report('dora', { ...body, opinionId: undefined }).expect(404);
      // Without words there is nothing to report.
      await report('dora', { ...body, opinionId: foreign }).expect(404);
      await report('dora', { ...body, motivo: 'PROHIBIDO' }).expect(400);
      const row = await prisma.reporte.findFirst({
        where: { opinionId: insult, compradorId: buyers.dora.id },
      });
      expect(row?.contenido).toEqual({ estrellas: 1, comentario: 'El vendedor es un insulto' });
    });

    it('hides the words and keeps the stars, tells who wrote it, and comes back', async () => {
      lastEmails();
      const before = await opinions();
      expect(before.recientes).toHaveLength(2);
      const found = await caseOf('abiertos', `OPINION:${insult}`);
      expect(found).toMatchObject({ nombre: 'Nombre D.', suspendido: false });
      expect(found?.reportes).toHaveLength(2);
      const id = found?.reportes[0].id;

      await wapsell('post', `/${id}/suspender`)
        .send({ motivo: 'Insulta a una persona' })
        .expect(200);
      const hidden = await opinions();
      expect(hidden).toMatchObject({ promedio: before.promedio, cantidad: before.cantidad });
      expect(hidden.recientes.map((r: { comentario: string }) => r.comentario)).toEqual([
        'Todo bien',
      ]);
      const emails = lastEmails();
      expect(emails.map((e) => e.to)).toEqual([`reportes-caro-${suffix}@example.test`]);
      expect(emails[0].html).toContain('Insulta a una persona');
      const audit = await prisma.auditLog.findFirst({
        where: { businessId: shop.id, accion: 'PLATFORM_SUSPENDIO_OPINION' },
      });
      expect(audit).toMatchObject({ entidadId: insult, motivo: 'Insulta a una persona' });
      // The store itself was not touched, and what nobody sees cannot be reported again.
      expect(await storesShown()).toContain(shop.slug);
      await report('dora', {
        tipo: 'OPINION',
        tienda: shop.slug,
        opinionId: insult,
        motivo: 'ACOSO',
      }).expect(404);

      await wapsell('post', `/${id}/restituir`).expect(200);
      expect((await opinions()).recientes).toHaveLength(2);
      lastEmails();
    });
  });

  describe('descartar, y borrar la cuenta', () => {
    it('dismisses what was read, and nothing else happens', async () => {
      await reportInStore('caro', { tipo: 'TIENDA', motivo: 'OTRO', detalle: 'No me gusta' });
      const [open] = (await caseOf('abiertos', `TIENDA:${shop.id}`))?.reportes as Shown[];
      const dismiss = (ids: string[]) => wapsell('post', '/descartar').send({ ids });
      await dismiss([]).expect(400);
      await dismiss([open.id]).expect(200);
      await dismiss([open.id]).expect(409);
      expect(await caseOf('abiertos', `TIENDA:${shop.id}`)).toBeUndefined();
      expect(await prisma.empresa.findUniqueOrThrow({ where: { id: shop.id } })).toMatchObject({
        suspendidaAt: null,
      });
      // Solved, so the same person may report it again.
      const again = await reportInStore('caro', { tipo: 'TIENDA', motivo: 'ESTAFA' }).expect(200);
      expect(again.body.repetido).toBe(false);
      // Only Wapsell heard of these two.
      expect(new Set(lastEmails().map((e) => e.to))).toEqual(new Set([team.wapsell.email]));
    });

    it('forgets what a person wrote when they delete their account', async () => {
      await reportInStore('ana', { tipo: 'CHAT', motivo: 'ACOSO', detalle: 'Me molesta' });
      await http()
        .post('/auth/comprador/eliminar-cuenta')
        .set('Authorization', buyers.ana.auth)
        .send({ confirmacion: 'ELIMINAR' })
        .expect((res) => expect(res.status).toBeLessThan(300));
      const rows = await prisma.reporte.findMany({
        where: { conversationId: chatId },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row).toMatchObject({ detalle: '', compradorId: null });
      expect(JSON.stringify(rows)).not.toMatch(/Lavalle 200|Me molesta|Y mi plata/);
      // What the store wrote is what was reported.
      expect(JSON.stringify(rows)).toContain('Un insulto');
      const open = await caseOf('abiertos', `TIENDA:${shop.id}`);
      expect(open?.reportes.find((r) => r.tipo === 'CHAT')?.quien).toBeNull();
    });

    it('closes the reports about a creator who deletes their account', async () => {
      await prisma.networkProfile.update({
        where: { alias: creatorAlias },
        data: { visibilidad: 'PUBLICO' },
      });
      await report('beto', { tipo: 'CREADOR', creador: creatorAlias, motivo: 'OFENSIVO' });
      await http()
        .post('/auth/comprador/eliminar-cuenta')
        .set('Authorization', buyers.juana.auth)
        .send({ confirmacion: 'ELIMINAR' })
        .expect((res) => expect(res.status).toBeLessThan(300));
      const rows = await prisma.reporte.findMany({
        where: { compradorId: buyers.beto.id, tipo: 'CREADOR' },
      });
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.contenido).toEqual({ borrado: true });
        expect(row.estado).not.toBe('ABIERTO');
      }
      const closed = (await casesIn('cerrados')).find((c) => c.nombre === 'Cuenta eliminada');
      expect(closed).toMatchObject({ sobre: 'CREADOR', enlace: null, suspendido: false });
    });
  });
});
