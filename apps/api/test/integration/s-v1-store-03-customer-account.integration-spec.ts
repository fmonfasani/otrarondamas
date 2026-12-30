import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { registerConfirmed } from './helpers/store-account.fixture';
import { FakeMercadoPago, placePaidOrder } from './helpers/mercadopago.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * STORE-V1-03 — customer account per Business store: register and sign in through the
 * store's slug, order as the signed-in customer and list their own orders. Accounts never
 * cross Businesses.
 */
describe('STORE-V1-03 — customer account in a Business store', () => {
  const PORT = '3389';
  const BASE = `http://127.0.0.1:${PORT}`;
  // OR-B4-055: orders are paid at checkout; store A takes payments with a fake Mercado Pago.
  const mp = new FakeMercadoPago(3414);
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let companyA: { id: string; slug: string; nombre: string };
  let companyB: { id: string; slug: string; nombre: string };
  let productA: { id: string; nombre: string };
  let productB: { id: string; nombre: string };
  let email: string;
  let tokenA: string;
  let customerAId: string;
  // Generated per run: no credential literals in the repository.
  const secretA = randomUUID();
  const secretB = randomUUID();
  const wrongSecret = randomUUID();

  const createCompany = (tag: string) =>
    prisma.empresa.create({
      data: {
        nombre: `STORE-V1-03 ${tag} ${suffix}`,
        slug: `store-v1-03-${tag.toLowerCase()}-${suffix}`,
        configuracion: {},
      },
      select: { id: true, slug: true, nombre: true },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    email = `store-v1-03-${suffix}@example.test`;
    companyA = await createCompany('A');
    companyB = await createCompany('B');
    productA = await createStoreProduct(prisma, companyA.id, 'STORE-V1-03', 'A', suffix);
    productB = await createStoreProduct(prisma, companyB.id, 'STORE-V1-03', 'B', suffix);
    await mp.start();
    await mp.connect(prisma, companyA.id);
    server = spawnApi({ PORT, ...mp.env(BASE) });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await mp.close();
    await deleteStoreCompanies(prisma, [companyA.id, companyB.id]);
    await prisma.$disconnect();
  });

  it('shows the store name by slug and 404s an unknown store', async () => {
    const res = await request(BASE).get(`/${companyA.slug}/tienda`).expect(200);
    expect(res.body).toEqual({
      nombre: companyA.nombre,
      slug: companyA.slug,
      suspendida: false,
      // OR-B4-074: not paused for an unpaid Wapsell plan.
      pausada: false,
      // OR-B4-055: store A takes online payments (fake Mercado Pago connected).
      pagosOnline: true,
      // D-PAY-22: it does not take transfers (no account set).
      transferencia: false,
      // Ajustes del negocio: empty until the Owner fills them in.
      contacto: { telefono: '', direccion: '', horario: '', descripcion: '' },
      // OR-B4-054: a store set up before offers pickup only, and has no pin yet.
      entrega: { envio: false, retiro: true },
      centro: null,
      // Tu marca (2026-12-01): a store that chose nothing keeps the default look, with no logo.
      marca: {
        paleta: {
          id: 'naranja',
          nombre: 'Naranja',
          primario: '#c2410c',
          sobrePrimario: '#ffffff',
          suave: '#ffedd5',
        },
        logo: null,
        documentos: { logoEnComprobantes: true, contactoEnComprobantes: true, pie: '' },
        // OR-B4-072: a store that chose no style looks as before.
        publicacion: {
          foto: 'LLENA',
          fondo: 'LISO',
          color: null,
          colores: null,
          intensidad: 45,
          luz: 'NINGUNA',
          sombra: 'NINGUNA',
          efecto3d: 'NINGUNO',
          atributos: 'NO',
          descripcion: 'SIMPLE',
        },
      },
    });
    await request(BASE).get('/no-such-store/tienda').expect(404);
  });

  it('registers a customer in the Business of the slug', async () => {
    const res = await registerConfirmed(BASE, prisma, companyA.slug, {
      nombre: 'Ana Compradora',
      email,
      password: secretA,
    });
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.cliente).toMatchObject({ email, businessId: companyA.id, esMayorista: false });
    expect(res.body.cliente).not.toHaveProperty('passwordHash');
    tokenA = res.body.accessToken;
    customerAId = res.body.cliente.id;
  });

  it('refuses a second account with the same email in the same store', async () => {
    const res = await request(BASE)
      .post(`/auth/cliente/negocio/${companyA.slug}/registro`)
      .send({ nombre: 'Otra Ana', email, password: secretB });
    expect(res.status).toBe(400);
  });

  it('signs in only in the store where the account exists', async () => {
    const ok = await request(BASE)
      .post(`/auth/cliente/negocio/${companyA.slug}/login`)
      .send({ email, password: secretA })
      .expect(200);
    expect(ok.body.cliente.id).toBe(customerAId);
    await request(BASE)
      .post(`/auth/cliente/negocio/${companyB.slug}/login`)
      .send({ email, password: secretA })
      .expect(401);
    await request(BASE)
      .post(`/auth/cliente/negocio/${companyA.slug}/login`)
      .send({ email, password: wrongSecret })
      .expect(401);
  });

  it('keeps accounts per store: the same email can register in another Business', async () => {
    const res = await request(BASE)
      .post(`/auth/cliente/negocio/${companyB.slug}/registro`)
      .send({ nombre: 'Ana en B', email, password: secretB })
      .expect(201);
    expect(res.body).toMatchObject({ pendienteConfirmacion: true, email });
    const inB = await prisma.cliente.findFirst({ where: { businessId: companyB.id, email } });
    expect(inB!.id).not.toBe(customerAId);
  });

  it('orders as the signed-in customer, filed under their account', async () => {
    const { order } = await placePaidOrder(BASE, mp, prisma, {
      slug: companyA.slug,
      companyId: companyA.id,
      auth: `Bearer ${tokenA}`,
      items: [{ productoId: productA.id, cantidad: 2 }],
    });
    expect(order).toMatchObject({ businessId: companyA.id, clienteId: customerAId });
    const customer = await prisma.cliente.findUnique({ where: { id: customerAId } });
    expect(customer?.nombre).toBe('Ana Compradora');
  });

  it('refuses a product of another Business in a customer order', async () => {
    const res = await request(BASE)
      .post(`/${companyA.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ productoId: productB.id, cantidad: 1 }] });
    expect(res.status).toBe(400);
  });

  it('lists only the customer’s own orders', async () => {
    const res = await request(BASE)
      .get(`/${companyA.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].items).toEqual([{ producto: productA.nombre, cantidad: 2 }]);
  });

  it('refuses the account in another Business’s store', async () => {
    await request(BASE)
      .get(`/${companyB.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(403);
    await request(BASE)
      .post(`/${companyB.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ items: [{ productoId: productB.id, cantidad: 1 }] })
      .expect(403);
  });

  it('requires a customer session', async () => {
    await request(BASE).get(`/${companyA.slug}/tienda/mis-pedidos`).expect(401);
    await request(BASE)
      .post(`/${companyA.slug}/tienda/mis-pedidos`)
      .send({ items: [{ productoId: productA.id, cantidad: 1 }] })
      .expect(401);
  });

  it('ignores a token whose businessId claim points at the store: the account decides', async () => {
    const forged = signCustomerToken(customerAId, companyB.id);
    await request(BASE)
      .get(`/${companyB.slug}/tienda/mis-pedidos`)
      .set('Authorization', `Bearer ${forged}`)
      .expect(403);
  });
});
