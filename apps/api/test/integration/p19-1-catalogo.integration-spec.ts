import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { BaseCatalogAdminService } from '../../src/platform-admin/catalogos-base/base-catalog-admin.service';
import { gtinCheckDigit } from '../../src/catalog/gtin';
import { writeXlsx } from '../../src/catalog/import/xlsx';
import { spawnApi } from './helpers/api-server.fixture';
import { FakeMercadoPago, placePaidOrder } from './helpers/mercadopago.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { registerConfirmed } from './helpers/store-account.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  givePhoto,
  waitPort,
  deleteMessagingOf,
} from './helpers/store-catalog.fixture';

/**
 * OR-B4-046, stage A — Mercadería and Catálogo. The panel sees every product; the store shows only
 * the published ones, featured first. Only an active product is published and only a published one
 * is featured. Publishing goes one by one or many at once, never touches another Business, and lands
 * in the audit trail. A published product without stock shows «Sin stock» unless the Business hides
 * those. The store (without an account) sells only the Catálogo; a signed-in customer may also order
 * what the Business shared in the chat.
 */
describe('P19-1 — mercadería y catálogo', () => {
  const PORT = '3383';
  // OR-B4-055: orders are paid at checkout; the store takes payments with a fake Mercado Pago.
  const mp = new FakeMercadoPago(3420);
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string; slug: string; nombre: string };
  let other: { id: string; slug: string; nombre: string };
  const people: Record<string, { usuarioId: string; auth: string }> = {};
  /** Product ids by letter; names sort in letter order («P19-1 Product A …» < «… B …»). */
  const ids: Record<string, string> = {};
  let otherProduct: string;

  async function person(
    companyId: string,
    role: 'OWNER' | 'VENDEDOR' | 'GESTOR_DE_STOCK',
    key: string,
    legacy: string[],
  ) {
    const email = `p19-1-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: `Nombre ${key}`, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `Nombre ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role, status: 'ACTIVE' },
    });
    // In `shadow` the legacy assignment decides the route guards.
    for (const nombre of legacy) {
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
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`,
    };
  }

  const api = (method: 'get' | 'patch' | 'post' | 'delete', path: string, who: string) =>
    request(BASE)[method](path).set('Authorization', people[who].auth);

  const storeIds = async () =>
    (await request(BASE).get(`/${shop.slug}/tienda/productos`).expect(200)).body.map(
      (p: { productoId: string }) => p.productoId,
    );

  const flags = (id: string) =>
    prisma.producto.findUniqueOrThrow({
      where: { id },
      select: { activo: true, publicado: true, destacado: true },
    });

  const auditOf = (id: string) =>
    prisma.auditLog.findMany({
      where: { businessId: shop.id, entidadId: id },
      orderBy: { fechaHora: 'asc' },
      select: { accion: true, valoresAnteriores: true, valoresPosteriores: true },
    });

  /** Another product in the same category as `of`, with stock and outside the store. */
  async function sibling(of: string, letter: string) {
    const base = await prisma.producto.findUniqueOrThrow({ where: { id: of } });
    const created = await prisma.producto.create({
      data: {
        businessId: base.businessId,
        nombre: `P19-1 Product ${letter} ${suffix}`,
        codigoInterno: `P191-${letter}-${suffix}`,
        familiaId: base.familiaId,
        subfamiliaId: base.subfamiliaId,
        tipoId: base.tipoId,
        subtipoId: base.subtipoId,
        unidadBase: 'UNIDAD',
        costo: 1,
        precioMinorista: 10,
      },
      select: { id: true },
    });
    // Owner 2026-12-25: nothing is published without a photo.
    await givePhoto(prisma, base.businessId, created.id);
    await prisma.lote.create({
      data: {
        businessId: base.businessId,
        productoId: created.id,
        numeroLote: `L-${letter}-${suffix}`,
        vencimiento: new Date('2099-01-01'),
        cantidad: 5,
      },
    });
    return created.id;
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const company = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `P19-1 ${tag} ${suffix}`,
          slug: `p19-1-${tag}-${suffix}`,
          configuracion: {},
        },
        select: { id: true, slug: true, nombre: true },
      });
    shop = await company('shop');
    other = await company('other');
    await person(shop.id, 'OWNER', 'owner', ['productos.gestionar']);
    await person(shop.id, 'GESTOR_DE_STOCK', 'stock', ['productos.gestionar']);
    await person(shop.id, 'VENDEDOR', 'seller', []);

    // A: published. B: published and featured. C: active, outside the store. D: inactive.
    // E: published, without stock.
    for (const letter of ['A', 'B', 'C', 'D', 'E']) {
      ids[letter] = (await createStoreProduct(prisma, shop.id, 'P19-1', letter, suffix)).id;
    }
    await prisma.producto.update({ where: { id: ids.B }, data: { destacado: true } });
    await prisma.producto.update({ where: { id: ids.C }, data: { publicado: false } });
    await prisma.producto.update({
      where: { id: ids.D },
      data: { activo: false, publicado: false },
    });
    await prisma.lote.deleteMany({ where: { productoId: ids.E } });
    // F and G share a category, both outside the store.
    ids.F = (await createStoreProduct(prisma, shop.id, 'P19-1', 'F', suffix)).id;
    await prisma.producto.update({ where: { id: ids.F }, data: { publicado: false } });
    ids.G = await sibling(ids.F, 'G');
    otherProduct = (await createStoreProduct(prisma, other.id, 'P19-1', 'Z', suffix)).id;

    await mp.start();
    await mp.connect(prisma, shop.id);
    server = spawnApi({ PORT, ...mp.env(BASE) });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await mp.close();
    const companies = [shop.id, other.id];
    const usuarioIds = (
      await prisma.usuario.findMany({
        where: { businessId: { in: companies } },
        select: { id: true },
      })
    ).map((u) => u.id);
    // Messaging rows restrict deleting the members and customers they cite (D6).
    await deleteMessagingOf(prisma, companies);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    // Codes and QRs restrict deleting their product.
    await prisma.identificadorProducto.deleteMany({ where: { businessId: { in: companies } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.catalogoBase.deleteMany({ where: { nombre: { startsWith: 'P19-1 ' } } });
    await prisma.$disconnect();
  });

  it('the store shows only the Catálogo, featured first; the panel sees every product', async () => {
    const store = await request(BASE).get(`/${shop.slug}/tienda/productos`).expect(200);
    expect(store.body.map((p: { productoId: string }) => p.productoId)).toEqual([
      ids.B,
      ids.A,
      ids.E,
    ]);
    expect(store.body[0]).toMatchObject({ destacado: true, disponible: true });
    expect(store.body[2]).toMatchObject({ productoId: ids.E, disponible: false });

    const panel = await api('get', '/catalogo/productos', 'owner').expect(200);
    const listed = panel.body.map((p: { id: string }) => p.id);
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) expect(listed).toContain(ids[letter]);
  });

  it('a published product without stock shows «Sin stock», unless the Business hides those', async () => {
    const hide = (ocultarSinStock: boolean) =>
      api('patch', '/negocio', 'owner').send({ nombre: shop.nombre, ocultarSinStock }).expect(200);
    const saved = await hide(true);
    expect(saved.body.ocultarSinStock).toBe(true);
    expect(await storeIds()).toEqual([ids.B, ids.A]);
    await hide(false);
    expect(await storeIds()).toEqual([ids.B, ids.A, ids.E]);
  });

  it('publishes one product from the panel, and refuses to publish an inactive one', async () => {
    const res = await api('patch', `/catalogo/productos/${ids.C}`, 'owner')
      .send({ publicado: true })
      .expect(200);
    expect(res.body).toMatchObject({ publicado: true, destacado: false });
    expect((await auditOf(ids.C)).map((a) => a.accion)).toEqual(['PRODUCTO_PUBLICADO']);
    expect(await storeIds()).toContain(ids.C);

    const refused = await api('patch', `/catalogo/productos/${ids.D}`, 'owner').send({
      publicado: true,
    });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe('Un producto inactivo no se publica en la tienda.');
    expect(await flags(ids.D)).toEqual({ activo: false, publicado: false, destacado: false });
  });

  it('deactivating takes the product out of the store; reactivating does not publish it again', async () => {
    await api('patch', `/catalogo/productos/${ids.C}`, 'owner')
      .send({ destacado: true })
      .expect(200);
    await api('patch', `/catalogo/productos/${ids.C}`, 'owner').send({ activo: false }).expect(200);
    expect(await flags(ids.C)).toEqual({ activo: false, publicado: false, destacado: false });
    expect(await storeIds()).not.toContain(ids.C);

    await api('patch', `/catalogo/productos/${ids.C}`, 'owner').send({ activo: true }).expect(200);
    expect(await flags(ids.C)).toEqual({ activo: true, publicado: false, destacado: false });
    const featureHidden = await api('patch', `/catalogo/productos/${ids.C}`, 'owner').send({
      destacado: true,
    });
    expect(featureHidden.status).toBe(400);
  });

  it('keeps the store description, without surrounding blanks', async () => {
    const res = await api('patch', `/catalogo/productos/${ids.A}`, 'owner')
      .send({ descripcion: '  Botella de 750 ml.  ' })
      .expect(200);
    expect(res.body.descripcion).toBe('Botella de 750 ml.');
    const cleared = await api('patch', `/catalogo/productos/${ids.A}`, 'owner')
      .send({ descripcion: '   ' })
      .expect(200);
    expect(cleared.body.descripcion).toBeNull();
  });

  it('publishes many at once: the picked ones, only if active', async () => {
    const res = await api('post', '/catalogo/productos/publicacion', 'owner')
      .send({ ids: [ids.C, ids.D], publicado: true })
      .expect(200);
    expect(res.body).toEqual({ actualizados: 1, suspendidos: 0, sinFoto: 0 });
    expect((await flags(ids.C)).publicado).toBe(true);
    expect((await flags(ids.D)).publicado).toBe(false);
  });

  it('unpublishing many drops the featured mark, and each change is in the audit trail', async () => {
    const res = await api('post', '/catalogo/productos/publicacion', 'owner')
      .send({ ids: [ids.A, ids.B, ids.C], publicado: false })
      .expect(200);
    expect(res.body).toEqual({ actualizados: 3, suspendidos: 0, sinFoto: 0 });
    expect(await flags(ids.B)).toEqual({ activo: true, publicado: false, destacado: false });
    const trail = await auditOf(ids.B);
    expect(trail.at(-1)).toMatchObject({
      accion: 'PRODUCTO_DESPUBLICADO',
      valoresAnteriores: { publicado: true },
      valoresPosteriores: { publicado: false },
    });
    expect(await storeIds()).toEqual([ids.E]);
  });

  it('publishes a whole category at once', async () => {
    const familiaId = (await prisma.producto.findUniqueOrThrow({ where: { id: ids.F } })).familiaId;
    const res = await api('post', '/catalogo/productos/publicacion', 'stock')
      .send({ familiaId, publicado: true })
      .expect(200);
    expect(res.body).toEqual({ actualizados: 2, suspendidos: 0, sinFoto: 0 });
    for (const id of [ids.F, ids.G]) {
      expect((await auditOf(id)).map((a) => a.accion)).toEqual(['PRODUCTO_PUBLICADO']);
    }
    const again = await api('post', '/catalogo/productos/publicacion', 'stock')
      .send({ familiaId, publicado: true })
      .expect(200);
    expect(again.body).toEqual({ actualizados: 0, suspendidos: 0, sinFoto: 0 });
  });

  it('asks for the products or a category, not both and not neither', async () => {
    const familiaId = (await prisma.producto.findUniqueOrThrow({ where: { id: ids.F } })).familiaId;
    for (const body of [{ publicado: true }, { publicado: true, ids: [ids.A], familiaId }]) {
      const res = await api('post', '/catalogo/productos/publicacion', 'owner').send(body);
      expect(res.status).toBe(400);
    }
  });

  it('never touches the products of another Business', async () => {
    const res = await api('post', '/catalogo/productos/publicacion', 'owner')
      .send({ ids: [otherProduct], publicado: false })
      .expect(200);
    expect(res.body).toEqual({ actualizados: 0, suspendidos: 0, sinFoto: 0 });
    expect((await flags(otherProduct)).publicado).toBe(true);
  });

  it('only who manages the Mercadería publishes', async () => {
    await api('post', '/catalogo/productos/publicacion', 'seller')
      .send({ ids: [ids.A], publicado: true })
      .expect(403);
    expect((await flags(ids.A)).publicado).toBe(false);
  });

  it('nobody orders without an account (OR-B4-055); a signed-in customer can order what the chat shared', async () => {
    // D is inactive; reactivate it outside the store, like a product shared in the chat.
    await prisma.producto.update({ where: { id: ids.D }, data: { activo: true } });
    const anonymous = await request(BASE)
      .post(`/${shop.slug}/tienda/pedidos`)
      .send({
        nombre: 'Visitante',
        email: `p19-1-visitor-${suffix}@example.test`,
        items: [{ productoId: ids.D, cantidad: 1 }],
      });
    expect(anonymous.status).toBe(410);

    const account = await registerConfirmed(BASE, prisma, shop.slug, {
      nombre: 'Clienta del chat',
      email: `p19-1-buyer-${suffix}@example.test`,
      password: randomUUID(),
    });
    const { order } = await placePaidOrder(BASE, mp, prisma, {
      slug: shop.slug,
      companyId: shop.id,
      auth: `Bearer ${account.body.accessToken}`,
      items: [{ productoId: ids.D, cantidad: 1 }],
    });
    expect(order.businessId).toBe(shop.id);
  });

  // SSD-CAT-ALTA-001 stage 1, through HTTP: the route, the body and what is saved.
  describe('quick create', () => {
    const PATH = '/catalogo/productos/alta-rapida';
    async function body(changes: Record<string, unknown> = {}) {
      const { familiaId, subfamiliaId, tipoId, subtipoId } =
        await prisma.producto.findUniqueOrThrow({ where: { id: ids.A } });
      return {
        claveIdempotencia: randomUUID(),
        nombre: `P19-1 Alta ${suffix}`,
        unidadBase: 'UNIDAD',
        familiaId,
        subfamiliaId,
        tipoId,
        subtipoId,
        costo: 100,
        precioMinorista: 150,
        atributos: [{ nombre: 'Contenido', valor: '750 cc' }],
        crearQr: true,
        ...changes,
      };
    }

    it('saves the product with its attributes and QR, once per key', async () => {
      const sent = await body();
      const first = await api('post', PATH, 'owner').send(sent).expect(201);
      expect(first.body).toMatchObject({
        repetido: false,
        producto: { nombre: sent.nombre, atributos: sent.atributos },
      });
      expect(first.body.qr.url).toContain(shop.slug);

      const again = await api('post', PATH, 'owner').send(sent).expect(201);
      expect(again.body).toMatchObject({
        repetido: true,
        producto: { id: first.body.producto.id },
        qr: { token: first.body.qr.token },
      });
    });

    it('keeps an own code and refuses it for a second product', async () => {
      const codigo = `PROPIO-${suffix}`;
      const first = await api('post', PATH, 'owner')
        .send(await body({ codigo, crearQr: false }))
        .expect(201);
      expect(first.body.qr).toBeNull();
      const codes = await prisma.identificadorProducto.findMany({
        where: { productoId: first.body.producto.id },
        select: { tipo: true, valor: true },
      });
      expect(codes).toEqual([{ tipo: 'OTRO', valor: codigo }]);
      await api('post', PATH, 'owner')
        .send(await body({ codigo, crearQr: false }))
        .expect(409);
    });

    it('is refused to who does not manage the Mercadería', async () => {
      await api('post', PATH, 'seller')
        .send(await body())
        .expect(403);
    });

    // D-ALTA-04 A: the read code first stops on a product the business has (BR-ALTA-007).
    it('looks a code up before saving: the product that has it, or nothing to suggest', async () => {
      const codigo = `BUSCAR-${suffix}`;
      const unknown = await api('get', `${PATH}/codigo/${codigo}`, 'owner').expect(200);
      expect(unknown.body).toEqual({
        existente: null,
        problema: null,
        fuente: 'NINGUNA',
        sugerencia: null,
      });
      const made = await api('post', PATH, 'owner')
        .send(await body({ codigo, crearQr: false }))
        .expect(201);
      const known = await api(
        'get',
        `${PATH}/codigo/${encodeURIComponent(codigo)}`,
        'owner',
      ).expect(200);
      expect(known.body.existente).toEqual({
        id: made.body.producto.id,
        nombre: made.body.producto.nombre,
      });
      await api('get', `${PATH}/codigo/${codigo}`, 'seller').expect(403);
    });

    // F1e E4: a product made from a base suggestion gets that base's updates, like a copied one.
    it('links the product to the suggested base item, and only while the code still matches', async () => {
      const admin = new BaseCatalogAdminService(prisma);
      const ean = (n: number) => {
        const digits = `78${String(suffix).slice(-8)}${n}${n}`;
        return `${digits}${gtinCheckDigit(digits)}`;
      };
      const [linked, other] = [ean(1), ean(2)];
      const sheet = (name: string) =>
        ({
          buffer: Buffer.from(
            writeXlsx([
              {
                name: 'P',
                rows: [
                  ['GTIN', 'Nombre', 'Categoría'],
                  [linked, name, 'Bebidas'],
                  [other, 'P19-1 Otra', 'Bebidas'],
                ],
              },
            ]),
          ),
          size: 1,
        }) as Express.Multer.File;
      const catalog = await admin.create({ nombre: `P19-1 Base ${suffix}`, tipo: 'MARCA' });
      await admin.loadItems(catalog.id, sheet('P19-1 Gaseosa'));
      await admin.update(catalog.id, { estado: 'PUBLICADO' });

      const found = await api('get', `${PATH}/codigo/${linked}`, 'owner').expect(200);
      const itemId = found.body.sugerencia.itemId as string;
      const made = await api('post', PATH, 'owner')
        .send(await body({ codigo: linked, crearQr: false, catalogoBaseItemId: itemId }))
        .expect(201);
      const product = await prisma.producto.findUniqueOrThrow({
        where: { id: made.body.producto.id },
        select: { catalogoBaseItemId: true, catalogoBaseVersion: true },
      });
      const { version } = await prisma.catalogoBase.findUniqueOrThrow({
        where: { id: catalog.id },
        select: { version: true },
      });
      expect(product).toEqual({ catalogoBaseItemId: itemId, catalogoBaseVersion: version });

      // The suggestion was for another code: the product is created, without the link.
      const loose = await api('post', PATH, 'owner')
        .send(await body({ codigo: other, crearQr: false, catalogoBaseItemId: itemId }))
        .expect(201);
      expect(
        await prisma.producto.findUniqueOrThrow({
          where: { id: loose.body.producto.id },
          select: { catalogoBaseItemId: true },
        }),
      ).toEqual({ catalogoBaseItemId: null });

      // Wapsell renames the base product: the business sees the update for the linked one only.
      await admin.loadItems(catalog.id, sheet('P19-1 Gaseosa Nueva'));
      const pending = await api('get', '/catalogo/base/actualizaciones', 'owner').expect(200);
      expect(pending.body).toEqual([
        expect.objectContaining({
          productoId: made.body.producto.id,
          nuevo: expect.objectContaining({ nombre: 'P19-1 Gaseosa Nueva', codigoBarras: linked }),
        }),
      ]);
    });
  });

  // Owner 2026-12-25: nothing is published without a photo, and nothing is shown without one.
  describe('nothing is published or shown without a photo', () => {
    it('refuses to publish it, leaves it out of a bulk publish, and allows it with a photo', async () => {
      const id = await sibling(ids.F, 'SinFoto');
      await prisma.productoFoto.deleteMany({ where: { productoId: id } });

      const bulk = await api('post', '/catalogo/productos/publicacion', 'owner')
        .send({ ids: [id], publicado: true })
        .expect(200);
      expect(bulk.body).toEqual({ actualizados: 0, suspendidos: 0, sinFoto: 1 });
      const one = await api('patch', `/catalogo/productos/${id}`, 'owner').send({
        publicado: true,
      });
      expect(one.status).toBe(400);
      expect(one.body.message).toBe(
        'Subí al menos una foto del producto antes de publicarlo en la tienda.',
      );
      expect((await flags(id)).publicado).toBe(false);

      await givePhoto(prisma, shop.id, id);
      await api('patch', `/catalogo/productos/${id}`, 'owner')
        .send({ publicado: true })
        .expect(200);
      expect(await storeIds()).toContain(id);
    });

    it('keeps the only photo of a published product, and hides one published without photos', async () => {
      const id = await sibling(ids.F, 'UnaFoto');
      await api('patch', `/catalogo/productos/${id}`, 'owner')
        .send({ publicado: true })
        .expect(200);
      const [photo] = await prisma.productoFoto.findMany({ where: { productoId: id } });
      const removed = await api('delete', `/catalogo/productos/${id}/fotos/${photo.id}`, 'owner');
      expect(removed.status).toBe(400);
      expect(await prisma.productoFoto.count({ where: { productoId: id } })).toBe(1);

      // One published before the rule (or by a bulk import) without photos stays out of sight.
      await prisma.productoFoto.deleteMany({ where: { productoId: id } });
      expect((await flags(id)).publicado).toBe(true);
      expect(await storeIds()).not.toContain(id);
      const listed = await api('get', '/catalogo/productos', 'owner').expect(200);
      expect(listed.body.find((p: { id: string }) => p.id === id)._count).toEqual({
        ProductoFoto: 0,
      });
    });
  });
});
