import type { ChildProcess } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { FakeMercadoPago, placePaidOrder } from './helpers/mercadopago.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * OR-B4-037 — automatic order notices in the customer's chat: received, confirmed and
 * cancelled (with its reason), one message per order and event.
 */
describe('P13-2 — avisos de pedidos en el chat', () => {
  const PORT = '3377';
  const BASE = `http://127.0.0.1:${PORT}`;
  // OR-B4-055: every order is paid at checkout; the store takes payments with a fake Mercado Pago.
  const mp = new FakeMercadoPago(3421);
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string; slug: string };
  let owner: { usuarioId: string; auth: string };
  let ownerUserId: string;
  let customer: { id: string };
  let product: { id: string };
  // Chat files, and the product photos inside them (catalogo/), as on the server.
  const storage = mkdtempSync(path.join(tmpdir(), 'p13-2-pedidos-'));
  const photoBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    randomBytes(64),
  ]);
  const binary = (r: NodeJS.ReadableStream, done: (e: Error | null, b: Buffer) => void) => {
    const chunks: Buffer[] = [];
    r.on('data', (c: Buffer) => chunks.push(c));
    r.on('end', () => done(null, Buffer.concat(chunks)));
  };

  const customerAuth = () => `Bearer ${signCustomerToken(customer.id, company.id)}`;
  const order = async (auth = customerAuth()) =>
    (
      await placePaidOrder(BASE, mp, prisma, {
        slug: company.slug,
        companyId: company.id,
        auth,
        items: [{ productoId: product.id, cantidad: 1 }],
      })
    ).order.id;
  const notices = () =>
    prisma.message.findMany({
      where: { businessId: company.id, clientMessageId: { startsWith: 'pedido-' } },
      orderBy: { sequence: 'asc' },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = await prisma.empresa.create({
      data: { nombre: `P13-2 ${suffix}`, slug: `p13-2-${suffix}`, configuracion: {} },
      select: { id: true, slug: true },
    });
    const email = `p13-2-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: company.id, nombre: 'Owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Owner', usuarioId: usuario.id },
      select: { id: true },
    });
    ownerUserId = user.id;
    await prisma.membership.create({
      data: { userId: user.id, businessId: company.id, role: 'OWNER', status: 'ACTIVE' },
    });
    await seedUsuarioPermissions(prisma, [usuario.id], ['pedidos.gestionar']);
    owner = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'Owner', businessId: company.id, permisos: ['pedidos.gestionar'] })}`,
    };
    customer = await prisma.cliente.create({
      data: {
        businessId: company.id,
        nombre: 'Cliente Avisos',
        email: `p13-2-cliente-${suffix}@example.test`,
      },
      select: { id: true },
    });
    product = await createStoreProduct(prisma, company.id, 'P13-2', 'A', suffix);
    const key = `${company.id}/p13-2-${suffix}.png`;
    mkdirSync(path.join(storage, 'catalogo', company.id), { recursive: true });
    writeFileSync(path.join(storage, 'catalogo', key), photoBytes);
    await prisma.productoFoto.updateMany({
      where: { productoId: product.id },
      data: { storageKey: key, mimeType: 'image/png' },
    });
    await mp.start();
    await mp.connect(prisma, company.id);
    server = spawnApi({ PORT, ...mp.env(BASE), MESSAGING_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await mp.close();
    rmSync(storage, { recursive: true, force: true });
    await prisma.auditLog.deleteMany({ where: { businessId: company.id } });
    await deleteMessagingOf(prisma, [company.id]);
    await prisma.membership.deleteMany({ where: { businessId: company.id } });
    await prisma.user.deleteMany({ where: { id: ownerUserId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    // Orders and stock movements reference the user who took or made them, and those references
    // restrict deletes (ADR-DAT-020): they go first.
    await prisma.reembolsoPedido.deleteMany({ where: { businessId: company.id } });
    await prisma.pago.deleteMany({ where: { businessId: company.id } });
    await prisma.checkoutPedido.deleteMany({ where: { businessId: company.id } });
    await prisma.pedidoItem.deleteMany({ where: { businessId: company.id } });
    await prisma.pedido.deleteMany({ where: { businessId: company.id } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: company.id } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, [company.id]);
    await prisma.$disconnect();
  });

  it('the paid order enters the chat as one card with its number, then its payment (OR-B4-055)', async () => {
    const first = await order();
    const placed = await prisma.pedido.findUniqueOrThrow({
      where: { id: first },
      include: { PedidoItem: true },
    });
    expect(placed.numero).toBe(1);
    expect(placed.PedidoItem).toHaveLength(1);
    expect(Number(placed.PedidoItem[0].cantidad)).toBe(1);

    const received = await notices();
    expect(received.map((m) => m.clientMessageId)).toEqual([
      `pedido-${first}-recibido`,
      expect.stringMatching(new RegExp(`^pedido-${first}-pago-`)),
    ]);
    expect(received[0].content).toContain('Recibimos tu pedido N° 1');
    expect(received[1].content).toMatch(
      /^Recibimos tu pago de \$ .+ por Mercado Pago para el pedido N° 1\. ¡Gracias!$/,
    );

    const chat = await request(BASE)
      .get(`/${company.slug}/tienda/chat`)
      .set('Authorization', customerAuth())
      .expect(200);
    expect(chat.body.messages.map((m: { content: string }) => m.content)).toEqual(
      received.map((m) => m.content),
    );
    expect(chat.body.messages.every((m: { mine: boolean }) => !m.mine)).toBe(true);
    // Both are system notices; the first carries the live order card.
    expect(chat.body.messages.every((m: { aviso?: boolean }) => m.aviso === true)).toBe(true);
    expect(chat.body.messages[0].adjuntos).toEqual([
      {
        tipo: 'pedido',
        id: expect.any(String),
        pedidoId: first,
        numero: 1,
        estado: 'RECIBIDO',
        total: placed.total.toFixed(2),
        // Owner 2026-12-25: each product of the card with its photo.
        items: [{ producto: expect.any(String), cantidad: 1, productoId: product.id, foto: true }],
      },
    ]);

    // The photo comes from the card, for the customer and for the team; never a product that is
    // not in the order.
    const card = chat.body.messages[0].adjuntos[0];
    const forCustomer = await request(BASE)
      .get(`/${company.slug}/tienda/chat/adjuntos/${card.id}?producto=${product.id}`)
      .set('Authorization', customerAuth())
      .buffer(true)
      .parse(binary)
      .expect(200);
    expect(forCustomer.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(forCustomer.body as Buffer, photoBytes)).toBe(0);
    await request(BASE)
      .get(`/messaging/conversations/attachments/${card.id}?producto=${product.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    await request(BASE)
      .get(`/${company.slug}/tienda/chat/adjuntos/${card.id}?producto=${randomUUID()}`)
      .set('Authorization', customerAuth())
      .expect(404);
    // Without ?producto= the order card is still data, not a file.
    await request(BASE)
      .get(`/${company.slug}/tienda/chat/adjuntos/${card.id}`)
      .set('Authorization', customerAuth())
      .expect(404);
  });

  it('tells it when the paid order is confirmed (the card follows), and a later order is always a new one — cancelled with the reason, once', async () => {
    const [first] = (await notices()).map((m) =>
      m.clientMessageId.split('-').slice(1, -1).join('-'),
    );
    await request(BASE)
      .patch(`/pedidos/${first}/estado`)
      .set('Authorization', owner.auth)
      .send({ estado: 'CONFIRMADO' })
      .expect(200);
    // OR-B4-055: each paid checkout is its own order, with the next number.
    const second = await order();
    expect(second).not.toBe(first);
    expect((await prisma.pedido.findUniqueOrThrow({ where: { id: second } })).numero).toBe(2);
    await request(BASE)
      .post(`/pedidos/${second}/cancel`)
      .set('Authorization', owner.auth)
      .send({ motivo: 'Sin stock del sabor pedido' })
      .expect(200);
    // Cancelling again is a no-op, and so is its notice.
    await request(BASE)
      .post(`/pedidos/${second}/cancel`)
      .set('Authorization', owner.auth)
      .send({ motivo: 'Otra vez' })
      .expect(200);
    const all = await notices();
    const confirmed = all.find((m) => m.clientMessageId === `pedido-${first}-CONFIRMADO`);
    const cancelled = all.filter((m) => m.clientMessageId === `pedido-${second}-CANCELADO`);
    expect(confirmed?.content).toMatch(/^Confirmamos tu pedido N° 1 por \$ .+ Ya está pagado\.$/);
    // It was paid at checkout: never a link to pay it again.
    expect(confirmed?.content).not.toContain('pagarlo online');
    expect(all.some((m) => m.clientMessageId === `pedido-${second}-recibido`)).toBe(true);
    expect(cancelled).toHaveLength(1);
    expect(cancelled[0].content).toBe(
      'Cancelamos tu pedido N° 2. Motivo: Sin stock del sabor pedido',
    );
    expect(new Set(all.map((m) => m.conversationId)).size).toBe(1);

    // The first card now shows the order confirmed.
    const chat = await request(BASE)
      .get(`/${company.slug}/tienda/chat`)
      .set('Authorization', customerAuth())
      .expect(200);
    const cards = chat.body.messages.flatMap(
      (m: { adjuntos: Array<{ tipo: string; numero: number; estado: string }> }) => m.adjuntos,
    );
    expect(cards.map((c: { numero: number; estado: string }) => [c.numero, c.estado])).toEqual([
      [1, 'CONFIRMADO'],
      [2, 'CANCELADO'],
    ]);
  });

  it('numbers orders paid at the same moment without repeating (one sequence per business)', async () => {
    const others = await Promise.all(
      [1, 2, 3].map((n) =>
        prisma.cliente.create({
          data: {
            businessId: company.id,
            nombre: `Cliente ${n}`,
            email: `p13-2-otro-${n}-${suffix}@example.test`,
          },
          select: { id: true },
        }),
      ),
    );
    const ids = await Promise.all(
      others.map((other) => order(`Bearer ${signCustomerToken(other.id, company.id)}`)),
    );
    const numbers = (
      await prisma.pedido.findMany({ where: { id: { in: ids } }, select: { numero: true } })
    ).map((o) => o.numero);
    expect([...numbers].sort((a, b) => (a ?? 0) - (b ?? 0))).toEqual([3, 4, 5]);
  });
});
