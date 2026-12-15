import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

type Chain = { id: string; tipoId: string; subtipoId: string };

/**
 * F2a (Mercadería ERP, Owner 2026-12-11) — categories and subcategories are renamed,
 * (de)activated and moved; products move between subcategories. A category with active products
 * cannot be deactivated. Every change lands in the audit trail and never reaches another Business.
 */
describe('P40 — gestión de categorías', () => {
  const PORT = '3391';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const shops: Record<string, string> = {};
  const auth: Record<string, string> = {};
  const usuarioIds: string[] = [];

  async function owner(key: string, companyId: string, permisos: string[]) {
    const email = `p40-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: key, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    usuarioIds.push(usuario.id);
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role: 'OWNER', status: 'ACTIVE' },
    });
    for (const nombre of permisos) {
      const permiso = await prisma.permiso.upsert({
        where: { nombre },
        update: {},
        create: { nombre },
        select: { id: true },
      });
      await prisma.usuarioPermiso.create({
        data: { businessId: companyId, usuarioId: usuario.id, permisoId: permiso.id },
      });
    }
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`;
  }

  const api = (method: 'get' | 'patch' | 'post', path: string, who = 'owner') =>
    request(BASE)[method](path).set('Authorization', auth[who]);

  async function category(nombre: string): Promise<{ id: string; general: Chain }> {
    const res = await api('post', '/catalogo/jerarquia/categorias').send({ nombre }).expect(201);
    return { id: res.body.id, general: res.body.subfamilias[0] };
  }

  async function subcategory(familiaId: string, nombre: string): Promise<Chain> {
    const res = await api('post', `/catalogo/jerarquia/categorias/${familiaId}/subcategorias`)
      .send({ nombre })
      .expect(201);
    return res.body;
  }

  async function product(familiaId: string, sub: Chain, code: string) {
    return prisma.producto.create({
      data: {
        businessId: shops.shop,
        nombre: `P40 ${code}`,
        codigoInterno: `P40-${code}-${suffix}`,
        familiaId,
        subfamiliaId: sub.id,
        tipoId: sub.tipoId,
        subtipoId: sub.subtipoId,
        unidadBase: 'UNIDAD',
        costo: 1,
        precioMinorista: 10,
      },
      select: { id: true },
    });
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    for (const tag of ['shop', 'other']) {
      shops[tag] = (
        await prisma.empresa.create({
          data: { nombre: `P40 ${tag} ${suffix}`, slug: `p40-${tag}-${suffix}`, configuracion: {} },
          select: { id: true },
        })
      ).id;
    }
    await owner('owner', shops.shop, ['productos.gestionar']);
    await owner('intruder', shops.other, ['productos.gestionar']);
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = Object.values(shops);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('renames, moves products, then deactivates and reactivates', async () => {
    const drinks = await category(`Bebidas ${suffix}`);
    const food = await category(`Almacén ${suffix}`);
    const sodas = await subcategory(drinks.id, 'Gaseosas');
    const a = await product(drinks.id, sodas, 'A');
    const b = await product(drinks.id, sodas, 'B');

    // Rename.
    await api('patch', `/catalogo/jerarquia/categorias/${drinks.id}`)
      .send({ nombre: `Bebidas frías ${suffix}` })
      .expect(200);
    // Same name as another category: 409.
    await api('patch', `/catalogo/jerarquia/categorias/${drinks.id}`)
      .send({ nombre: `Almacén ${suffix}` })
      .expect(409);

    // With active products it cannot be deactivated.
    const blocked = await api('patch', `/catalogo/jerarquia/categorias/${drinks.id}`)
      .send({ activo: false })
      .expect(409);
    expect(blocked.body.message).toContain('2 productos activos');

    // Move one product, then the rest, to Almacén / General.
    const one = await api('post', `/catalogo/jerarquia/subcategorias/${sodas.id}/mover-productos`)
      .send({ destinoSubfamiliaId: food.general.id, productoIds: [a.id] })
      .expect(201);
    expect(one.body).toEqual({ movidos: 1 });
    const rest = await api('post', `/catalogo/jerarquia/subcategorias/${sodas.id}/mover-productos`)
      .send({ destinoSubfamiliaId: food.general.id })
      .expect(201);
    expect(rest.body).toEqual({ movidos: 1 });
    const moved = await prisma.producto.findUniqueOrThrow({ where: { id: b.id } });
    expect(moved).toMatchObject({
      familiaId: food.id,
      subfamiliaId: food.general.id,
      tipoId: food.general.tipoId,
      subtipoId: food.general.subtipoId,
    });

    // Now it can be deactivated: its subcategories go with it, and the list hides them.
    await api('patch', `/catalogo/jerarquia/categorias/${drinks.id}`)
      .send({ activo: false })
      .expect(200);
    const subs = await prisma.subfamilia.findMany({ where: { familiaId: drinks.id } });
    expect(subs.every((s) => !s.activo)).toBe(true);
    const visible = await api('get', '/catalogo/jerarquia').expect(200);
    expect(visible.body.familias.map((f: { id: string }) => f.id)).not.toContain(drinks.id);
    const all = await api('get', '/catalogo/jerarquia?inactivas=true').expect(200);
    expect(all.body.familias.map((f: { id: string }) => f.id)).toContain(drinks.id);

    // A subcategory of a deactivated category cannot be reactivated first.
    await api('patch', `/catalogo/jerarquia/subcategorias/${sodas.id}`)
      .send({ activo: true })
      .expect(400);
    await api('patch', `/catalogo/jerarquia/categorias/${drinks.id}`)
      .send({ activo: true })
      .expect(200);
    await api('patch', `/catalogo/jerarquia/subcategorias/${sodas.id}`)
      .send({ activo: true })
      .expect(200);

    const audit = await prisma.auditLog.findMany({
      where: { businessId: shops.shop, accion: { startsWith: 'CATEGORIA_' } },
      select: { accion: true },
    });
    expect(audit.map((e) => e.accion).sort((x, y) => x.localeCompare(y))).toEqual([
      'CATEGORIA_ACTIVADA',
      'CATEGORIA_ACTIVADA',
      'CATEGORIA_DESACTIVADA',
      'CATEGORIA_EDITADA',
    ]);
    const movedAudit = await prisma.auditLog.count({
      where: { businessId: shops.shop, accion: 'PRODUCTOS_MOVIDOS' },
    });
    expect(movedAudit).toBe(2);
  });

  it('moves a subcategory to another category with its products', async () => {
    const from = await category(`Limpieza ${suffix}`);
    const to = await category(`Hogar ${suffix}`);
    const sub = await subcategory(from.id, 'Lavandina');
    const p = await product(from.id, sub, 'C');

    await api('patch', `/catalogo/jerarquia/subcategorias/${sub.id}`)
      .send({ familiaId: to.id })
      .expect(200);
    const after = await prisma.producto.findUniqueOrThrow({ where: { id: p.id } });
    expect(after.familiaId).toBe(to.id);
    expect(after.subfamiliaId).toBe(sub.id);
  });

  it('moves categories and subcategories in the manual order (F1d)', async () => {
    // Names next to each other in alphabetical order among this business's categories.
    const first = await category(`Orden1 ${suffix}`);
    const second = await category(`Orden2 ${suffix}`);
    const ids = async () =>
      (await api('get', '/catalogo/jerarquia').expect(200)).body.familias
        .map((f: { id: string }) => f.id)
        .filter((id: string) => id === first.id || id === second.id);
    expect(await ids()).toEqual([first.id, second.id]);
    await api('post', `/catalogo/jerarquia/categorias/${second.id}/orden`)
      .send({ direccion: 'arriba' })
      .expect(201);
    expect(await ids()).toEqual([second.id, first.id]);
    await api('post', `/catalogo/jerarquia/categorias/${second.id}/orden`)
      .send({ direccion: 'costado' })
      .expect(400);

    const a = await subcategory(first.id, 'Zeta');
    const subIds = async () =>
      (await api('get', '/catalogo/jerarquia').expect(200)).body.subfamilias
        .filter((s: { familiaId: string }) => s.familiaId === first.id)
        .map((s: { id: string }) => s.id);
    expect(await subIds()).toEqual([first.general.id, a.id]);
    await api('post', `/catalogo/jerarquia/subcategorias/${a.id}/orden`)
      .send({ direccion: 'arriba' })
      .expect(201);
    expect(await subIds()).toEqual([a.id, first.general.id]);
    // The first one cannot go further up.
    const top = await api('post', `/catalogo/jerarquia/subcategorias/${a.id}/orden`)
      .send({ direccion: 'arriba' })
      .expect(201);
    expect(top.body).toEqual({ movido: false });
    await api('post', `/catalogo/jerarquia/categorias/${first.id}/orden`, 'intruder')
      .send({ direccion: 'abajo' })
      .expect(404);
  });

  it('another Business cannot touch these categories', async () => {
    const mine = await category(`Propia ${suffix}`);
    await api('patch', `/catalogo/jerarquia/categorias/${mine.id}`, 'intruder')
      .send({ nombre: 'Robada' })
      .expect(404);
    await api('patch', `/catalogo/jerarquia/subcategorias/${mine.general.id}`, 'intruder')
      .send({ activo: false })
      .expect(404);
    const theirs = await prisma.familia.findUniqueOrThrow({ where: { id: mine.id } });
    expect(theirs.nombre).toBe(`Propia ${suffix}`);
  });
});
