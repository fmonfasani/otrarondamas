import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';
import { readXlsx, writeXlsx } from '../../src/catalog/import/xlsx';

/**
 * Bulk load of goods from a spreadsheet (Owner, 2026-12-10), stage 1. Analysing changes nothing and
 * says, row by row, what is wrong and how to fix it; categories are found by name and never
 * created. Confirming applies only the valid rows, with the same audit entries as the form, never
 * touches stock, and a second confirmation creates nothing twice. Another business's products and
 * imports are out of reach, and a seller without the permission cannot import.
 */
describe('P39 — importación masiva de mercadería', () => {
  const PORT = '3490';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: string;
  let other: string;
  let familyName: string;
  const people: Record<string, { usuarioId: string; auth: string }> = {};

  const HEADERS = [
    'accion',
    'codigo_interno',
    'codigo_barras',
    'nombre',
    'marca',
    'familia',
    'subfamilia',
    'tipo',
    'subtipo',
    'unidad_base',
    'costo',
    'precio_minorista',
    'precio_mayorista',
    'stock_minimo',
    'controla_vencimiento',
    'descripcion',
    'activo',
    'publicado',
  ];

  async function xlsx(rows: Array<Array<string | number | null>>): Promise<Buffer> {
    return Buffer.from(writeXlsx([{ name: 'PRODUCTOS', rows: [HEADERS, ...rows] }]));
  }

  const code = (key: string) => `P39-${key}-${suffix}`;
  const row = (accion: string, key: string, overrides: Record<string, unknown> = {}) => {
    const values: Record<string, unknown> = {
      accion,
      codigo_interno: code(key),
      nombre: `P39 ${key}`,
      familia: familyName,
      subfamilia: 'General',
      tipo: 'General',
      subtipo: 'General',
      unidad_base: 'UNIDAD',
      costo: '1.000',
      precio_minorista: '1500,50',
      ...overrides,
    };
    return HEADERS.map((h) => (values[h] as string | number | null | undefined) ?? null);
  };

  async function person(
    companyId: string,
    key: string,
    legacy: string[],
    role: 'OWNER' | 'VENDEDOR',
  ) {
    const email = `p39-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { empresaId: companyId, nombre: `P39 ${key}`, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `P39 ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role, status: 'ACTIVE' },
    });
    for (const nombre of legacy) {
      const permiso = await prisma.permiso.upsert({
        where: { nombre },
        update: {},
        create: { nombre },
        select: { id: true },
      });
      await prisma.usuarioPermiso.create({
        data: { empresaId: companyId, usuarioId: usuario.id, permisoId: permiso.id },
      });
    }
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, empresaId: companyId, permisos: [] })}`,
    };
  }

  async function category(companyId: string, name: string) {
    const fam = await prisma.familia.create({
      data: { empresaId: companyId, nombre: name, prefijo: 'PT' },
    });
    const sub = await prisma.subfamilia.create({
      data: { empresaId: companyId, familiaId: fam.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { empresaId: companyId, subfamiliaId: sub.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { empresaId: companyId, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    return { familiaId: fam.id, subfamiliaId: sub.id, tipoId: tipo.id, subtipoId: subtipo.id };
  }

  const upload = (who: string, file: Buffer) =>
    request(BASE)
      .post('/catalogo/importaciones')
      .set('Authorization', people[who].auth)
      .attach('archivo', file, 'mercaderia.xlsx');
  const confirm = (who: string, id: string) =>
    request(BASE)
      .post(`/catalogo/importaciones/${id}/confirmar`)
      .set('Authorization', people[who].auth);
  const productOf = (key: string, empresaId = company) =>
    prisma.producto.findFirst({ where: { empresaId, codigoInterno: code(key) } });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    familyName = `P39 Bebidas ${suffix}`;
    const business = async (tag: string) =>
      (
        await prisma.empresa.create({
          data: { nombre: `P39 ${tag} ${suffix}`, slug: `p39-${tag}-${suffix}`, configuracion: {} },
        })
      ).id;
    company = await business('a');
    other = await business('b');
    await person(company, 'owner', ['productos.gestionar'], 'OWNER');
    await person(company, 'seller', [], 'VENDEDOR');
    await person(other, 'stranger', ['productos.gestionar'], 'OWNER');
    const chain = await category(company, familyName);
    await category(other, familyName);
    // An existing product, with its price suggestion pending, to be updated by the import.
    await prisma.producto.create({
      data: {
        empresaId: company,
        nombre: 'P39 Existente',
        codigoInterno: code('EXIST'),
        ...chain,
        unidadBase: 'UNIDAD',
        costo: 500,
        precioMinorista: 900,
        precioSugerido: 950,
        marca: 'Vieja',
      },
    });
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    for (const empresaId of [company, other]) {
      const usuarioIds = (
        await prisma.usuario.findMany({ where: { empresaId }, select: { id: true } })
      ).map((u) => u.id);
      await prisma.auditLog.deleteMany({ where: { empresaId } });
      await prisma.importacionCatalogo.deleteMany({ where: { empresaId } });
      await prisma.producto.deleteMany({ where: { empresaId } });
      await prisma.subtipo.deleteMany({ where: { empresaId } });
      await prisma.tipo.deleteMany({ where: { empresaId } });
      await prisma.subfamilia.deleteMany({ where: { empresaId } });
      await prisma.familia.deleteMany({ where: { empresaId } });
      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
      await prisma.membership.deleteMany({ where: { businessId: empresaId } });
      await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
      await prisma.usuario.deleteMany({ where: { empresaId } });
      await prisma.empresa.deleteMany({ where: { id: empresaId } });
    }
    await prisma.$disconnect();
  });

  let importId: string;

  it('the template carries the columns and the business categories', async () => {
    const res = await request(BASE)
      .get('/catalogo/importaciones/plantilla')
      .set('Authorization', people.owner.auth)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const sheets = readXlsx(res.body as Buffer);
    expect(
      sheets
        .find((s) => s.name === 'PRODUCTOS')
        ?.rows.get(1)
        ?.get(2),
    ).toBe('codigo_interno');
    expect(
      sheets
        .find((s) => s.name === 'CATEGORIAS')
        ?.rows.get(2)
        ?.get(1),
    ).toBe(familyName);
  });

  it('analysing reports each problem by row and changes nothing', async () => {
    const file = await xlsx([
      row('CREAR', 'A', { marca: 'Nueva', publicado: 'Sí' }),
      row('CREAR', 'B', { subtipo: 'No existe' }),
      row('CREAR', 'A'),
      row('ACTUALIZAR', 'EXIST', {
        nombre: null,
        familia: null,
        subfamilia: null,
        tipo: null,
        subtipo: null,
        unidad_base: null,
        costo: null,
        precio_minorista: '1000',
        marca: 'Nueva',
      }),
      row('ACTUALIZAR', 'NADA'),
    ]);
    const res = await upload('owner', file).expect(201);
    importId = res.body.id;
    expect(res.body.resumen).toEqual({
      total: 5,
      validas: 2,
      conError: 3,
      crear: 1,
      actualizar: 1,
    });
    const byRow = Object.fromEntries(res.body.filas.map((f: { fila: number }) => [f.fila, f]));
    expect(byRow[3].errores[0]).toMatchObject({ campo: 'subtipo' });
    expect(byRow[3].errores[0].sugerencia).toContain('CATEGORIAS');
    expect(byRow[4].errores[0].motivo).toContain('fila 2');
    expect(byRow[6].errores[0]).toMatchObject({ campo: 'codigo_interno' });
    expect(await productOf('A')).toBeNull();
  });

  it('confirming applies only the valid rows, like the form, and never stock', async () => {
    const res = await confirm('owner', importId).expect(200);
    expect(res.body.estado).toBe('CONFIRMADA');
    const results = res.body.resultado.map((r: { fila: number; resultado: string }) => [
      r.fila,
      r.resultado,
    ]);
    expect(results).toEqual([
      [2, 'CREADO'],
      [3, 'ERROR'],
      [4, 'ERROR'],
      [5, 'ACTUALIZADO'],
      [6, 'ERROR'],
    ]);
    const created = await productOf('A');
    expect(created).toMatchObject({ marca: 'Nueva', publicado: true, activo: true });
    expect(Number(created?.costo)).toBe(1000);
    expect(Number(created?.precioMinorista)).toBe(1500.5);
    const updated = await productOf('EXIST');
    expect(updated).toMatchObject({
      nombre: 'P39 Existente',
      marca: 'Nueva',
      precioSugerido: null,
    });
    expect(Number(updated?.precioMinorista)).toBe(1000);
    expect(Number(updated?.costo)).toBe(500);
    expect(await productOf('B')).toBeNull();
    const audit = await prisma.auditLog.findMany({
      where: { empresaId: company, entidadId: { in: [created?.id ?? '', updated?.id ?? ''] } },
    });
    expect(audit.map((a) => a.accion).sort((a, b) => a.localeCompare(b))).toEqual([
      'PRODUCTO_CREADO',
      'PRODUCTO_PRECIO_CAMBIADO',
    ]);
    expect(await prisma.movimientoStock.count({ where: { empresaId: company } })).toBe(0);
    expect(await prisma.lote.count({ where: { empresaId: company } })).toBe(0);
  });

  it('confirming again creates nothing twice', async () => {
    const res = await confirm('owner', importId).expect(200);
    expect(res.body.resultado).toHaveLength(5);
    expect(
      await prisma.producto.count({ where: { empresaId: company, codigoInterno: code('A') } }),
    ).toBe(1);
  });

  it('a product of the same code in another business is not touched, and its imports are out of reach', async () => {
    await prisma.producto.create({
      data: {
        empresaId: other,
        nombre: 'P39 Ajeno',
        codigoInterno: code('AJENO'),
        ...(await prisma.subtipo
          .findFirstOrThrow({
            where: { empresaId: other },
            include: { Tipo: { include: { Subfamilia: true } } },
          })
          .then((s) => ({
            familiaId: s.Tipo.Subfamilia.familiaId,
            subfamiliaId: s.Tipo.subfamiliaId,
            tipoId: s.tipoId,
            subtipoId: s.id,
          }))),
        unidadBase: 'UNIDAD',
        costo: 1,
        precioMinorista: 2,
      },
    });
    const res = await upload(
      'owner',
      await xlsx([row('ACTUALIZAR', 'AJENO', { precio_minorista: '5' })]),
    ).expect(201);
    expect(res.body.filas[0].errores[0]).toMatchObject({ campo: 'codigo_interno' });
    await request(BASE)
      .get(`/catalogo/importaciones/${importId}`)
      .set('Authorization', people.stranger.auth)
      .expect(404);
    await confirm('stranger', importId).expect(404);
    expect(Number((await productOf('AJENO', other))?.precioMinorista)).toBe(2);
  });

  it('refuses a file that is not an Excel, and a seller without the permission', async () => {
    await request(BASE)
      .post('/catalogo/importaciones')
      .set('Authorization', people.owner.auth)
      .attach('archivo', Buffer.from('codigo;nombre\n1;x'), 'mercaderia.csv')
      .expect(400);
    await upload('seller', await xlsx([row('CREAR', 'S')])).expect(403);
  });
});
