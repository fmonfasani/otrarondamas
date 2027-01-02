import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * D-CAT-01 A (Owner 2026-12-21) — every product carries the IVA rate Billing invoices it with.
 * A product nobody chose a rate for has 21 % and is «not reviewed»; choosing or confirming the
 * rate (create or edit) marks it reviewed, and a change of rate lands in the audit trail.
 */
describe('D-CAT-01 — alícuota de IVA por producto', () => {
  const PORT = '3451';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let auth: string;
  let existing: string;
  let chain: { familiaId: string; subfamiliaId: string; tipoId: string; subtipoId: string };

  const post = (body: object) =>
    request(BASE).post('/catalogo/productos').set('Authorization', auth).send(body);
  const patch = (id: string, body: object) =>
    request(BASE).patch(`/catalogo/productos/${id}`).set('Authorization', auth).send(body);
  const rate = (id: string) =>
    prisma.producto.findUniqueOrThrow({
      where: { id },
      select: { alicuotaIva: true, alicuotaIvaRevisada: true },
    });
  const newProduct = (tag: string, extra: object = {}) => ({
    nombre: `D-CAT-01 ${tag} ${suffix}`,
    unidadBase: 'UNIDAD',
    costo: 1,
    precioMinorista: 10,
    ...chain,
    ...extra,
  });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shop = await prisma.empresa.create({
      data: { nombre: `D-CAT-01 ${suffix}`, slug: `d-cat-01-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const email = `d-cat-01-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: 'Owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'Owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role: 'OWNER', status: 'ACTIVE' },
    });
    auth = `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'Owner', businessId: shop.id, permisos: [] })}`;
    existing = (await createStoreProduct(prisma, shop.id, 'D-CAT-01', 'A', suffix)).id;
    chain = await prisma.producto.findUniqueOrThrow({
      where: { id: existing },
      select: { familiaId: true, subfamiliaId: true, tipoId: true, subtipoId: true },
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id];
    const usuarioIds = (
      await prisma.usuario.findMany({ where: { businessId: shop.id }, select: { id: true } })
    ).map((u) => u.id);
    await deleteMessagingOf(prisma, companies);
    await prisma.auditLog.deleteMany({ where: { businessId: shop.id } });
    await prisma.membership.deleteMany({ where: { businessId: shop.id } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await prisma.identificadorProducto.deleteMany({ where: { businessId: shop.id } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('a product that existed has 21 % and is not reviewed', async () => {
    expect(await rate(existing)).toEqual({ alicuotaIva: 'IVA_21', alicuotaIvaRevisada: false });
  });

  it('a new product without a rate takes 21 % and stays not reviewed', async () => {
    const res = await post(newProduct('sin')).expect(201);
    expect(await rate(res.body.id)).toEqual({ alicuotaIva: 'IVA_21', alicuotaIvaRevisada: false });
  });

  it('a new product with a rate keeps it, reviewed', async () => {
    const res = await post(newProduct('con', { alicuotaIva: 'IVA_10_5' })).expect(201);
    expect(await rate(res.body.id)).toEqual({ alicuotaIva: 'IVA_10_5', alicuotaIvaRevisada: true });
  });

  it('an unknown rate is refused', async () => {
    await post(newProduct('mal', { alicuotaIva: 'IVA_99' })).expect(400);
    await patch(existing, { alicuotaIva: '21' }).expect(400);
  });

  it('an edit without the rate leaves it not reviewed', async () => {
    await patch(existing, { marca: 'Otra' }).expect(200);
    expect(await rate(existing)).toEqual({ alicuotaIva: 'IVA_21', alicuotaIvaRevisada: false });
  });

  it('confirming the same rate marks it reviewed, with nothing new in the audit trail', async () => {
    const before = await prisma.auditLog.count({ where: { entidadId: existing } });
    await patch(existing, { alicuotaIva: 'IVA_21' }).expect(200);
    expect(await rate(existing)).toEqual({ alicuotaIva: 'IVA_21', alicuotaIvaRevisada: true });
    expect(await prisma.auditLog.count({ where: { entidadId: existing } })).toBe(before);
  });

  it('changing the rate lands in the audit trail with before and after', async () => {
    await patch(existing, { alicuotaIva: 'EXENTO' }).expect(200);
    expect(await rate(existing)).toEqual({ alicuotaIva: 'EXENTO', alicuotaIvaRevisada: true });
    const last = await prisma.auditLog.findFirstOrThrow({
      where: { entidadId: existing },
      orderBy: { fechaHora: 'desc' },
      select: { accion: true, valoresAnteriores: true, valoresPosteriores: true },
    });
    expect(last.accion).toBe('PRODUCTO_EDITADO');
    expect(last.valoresAnteriores).toMatchObject({ alicuotaIva: 'IVA_21' });
    expect(last.valoresPosteriores).toMatchObject({ alicuotaIva: 'EXENTO' });
  });
});
