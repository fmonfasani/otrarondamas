import type { ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { zipSync } from 'fflate';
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
 *
 * Stage 2: photos from a ZIP (FOTOS sheet or `CODIGO__01.jpg` names) are previewed, then stored as
 * any product photo, main photo first; replacing a product's photos needs its own yes.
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
  const storage = mkdtempSync(path.join(tmpdir(), 'p39-fotos-'));
  const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
  const PHOTO_HEADERS = [
    'codigo_interno',
    'orden_imagen',
    'nombre_archivo',
    'url_origen',
    'texto_alternativo',
    'es_principal',
    'accion',
  ];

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
    'alicuota_iva',
    'stock_minimo',
    'controla_vencimiento',
    'descripcion',
    'activo',
    'publicado',
  ];

  async function xlsx(rows: Array<Array<string | number | null>>): Promise<Buffer> {
    return Buffer.from(writeXlsx([{ name: 'PRODUCTOS', rows: [HEADERS, ...rows] }]));
  }

  /** PRODUCTOS and FOTOS sheets (`photos` rows follow PHOTO_HEADERS). */
  function workbook(rows: Array<Array<string | number | null>>, photos: string[][]): Buffer {
    return Buffer.from(
      writeXlsx([
        { name: 'PRODUCTOS', rows: [HEADERS, ...rows] },
        { name: 'FOTOS', rows: [PHOTO_HEADERS, ...photos] },
      ]),
    );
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
      data: { businessId: companyId, nombre: `P39 ${key}`, email, activo: true, rol: role },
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
        data: { businessId: companyId, usuarioId: usuario.id, permisoId: permiso.id },
      });
    }
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`,
    };
  }

  async function category(companyId: string, name: string) {
    const fam = await prisma.familia.create({
      data: { businessId: companyId, nombre: name, prefijo: 'PT' },
    });
    const sub = await prisma.subfamilia.create({
      data: { businessId: companyId, familiaId: fam.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId: companyId, subfamiliaId: sub.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId: companyId, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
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
    prisma.producto.findFirst({ where: { businessId: empresaId, codigoInterno: code(key) } });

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
        businessId: company,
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
    server = spawnApi({ PORT, CATALOG_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    for (const empresaId of [company, other]) {
      const usuarioIds = (
        await prisma.usuario.findMany({ where: { businessId: empresaId }, select: { id: true } })
      ).map((u) => u.id);
      await prisma.auditLog.deleteMany({ where: { businessId: empresaId } });
      await prisma.importacionCatalogo.deleteMany({ where: { businessId: empresaId } });
      await prisma.productoFoto.deleteMany({ where: { businessId: empresaId } });
      await prisma.producto.deleteMany({ where: { businessId: empresaId } });
      await prisma.subtipo.deleteMany({ where: { businessId: empresaId } });
      await prisma.tipo.deleteMany({ where: { businessId: empresaId } });
      await prisma.subfamilia.deleteMany({ where: { businessId: empresaId } });
      await prisma.familia.deleteMany({ where: { businessId: empresaId } });
      await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
      await prisma.membership.deleteMany({ where: { businessId: empresaId } });
      await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
      await prisma.usuario.deleteMany({ where: { businessId: empresaId } });
      await prisma.empresa.deleteMany({ where: { id: empresaId } });
    }
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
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
      where: { businessId: company, entidadId: { in: [created?.id ?? '', updated?.id ?? ''] } },
    });
    expect(audit.map((a) => a.accion).sort((a, b) => a.localeCompare(b))).toEqual([
      'PRODUCTO_CREADO',
      'PRODUCTO_PRECIO_CAMBIADO',
    ]);
    expect(await prisma.movimientoStock.count({ where: { businessId: company } })).toBe(0);
    expect(await prisma.lote.count({ where: { businessId: company } })).toBe(0);
  });

  it('confirming again creates nothing twice', async () => {
    const res = await confirm('owner', importId).expect(200);
    expect(res.body.resultado).toHaveLength(5);
    expect(
      await prisma.producto.count({ where: { businessId: company, codigoInterno: code('A') } }),
    ).toBe(1);
  });

  it('D-CAT-01: a rate in the file is saved as reviewed; an empty one keeps 21 % unreviewed', async () => {
    const file = await xlsx([
      row('CREAR', 'IVA-A', { alicuota_iva: '10,5' }),
      row('CREAR', 'IVA-B'),
      row('ACTUALIZAR', 'EXIST', {
        nombre: null,
        familia: null,
        subfamilia: null,
        tipo: null,
        subtipo: null,
        unidad_base: null,
        costo: null,
        precio_minorista: null,
        alicuota_iva: 'Exento',
      }),
      row('CREAR', 'IVA-C', { alicuota_iva: '19 %' }),
    ]);
    const analysed = await upload('owner', file).expect(201);
    expect(analysed.body.resumen).toMatchObject({ validas: 3, conError: 1 });
    const wrong = analysed.body.filas.find((f: { fila: number }) => f.fila === 5);
    expect(wrong.errores[0]).toMatchObject({ campo: 'alicuota_iva' });
    await confirm('owner', analysed.body.id).expect(200);
    expect(await productOf('IVA-A')).toMatchObject({
      alicuotaIva: 'IVA_10_5',
      alicuotaIvaRevisada: true,
    });
    expect(await productOf('IVA-B')).toMatchObject({
      alicuotaIva: 'IVA_21',
      alicuotaIvaRevisada: false,
    });
    expect(await productOf('EXIST')).toMatchObject({
      alicuotaIva: 'EXENTO',
      alicuotaIvaRevisada: true,
    });
    expect(await productOf('IVA-C')).toBeNull();
  });

  it('a product of the same code in another business is not touched, and its imports are out of reach', async () => {
    await prisma.producto.create({
      data: {
        businessId: other,
        nombre: 'P39 Ajeno',
        codigoInterno: code('AJENO'),
        ...(await prisma.subtipo
          .findFirstOrThrow({
            where: { businessId: other },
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

  let photoImport: string;
  const photosOf = async (key: string) =>
    prisma.productoFoto.findMany({
      where: { businessId: company, Producto: { codigoInterno: code(key) } },
      orderBy: { orden: 'asc' },
    });

  it('photos from a ZIP are previewed and, once confirmed, stored main photo first', async () => {
    const zip = Buffer.from(
      zipSync({
        'fotos/frente.jpg': JPG,
        'fotos/dorso.jpg': JPG,
        [`fotos/${code('F')}__03.jpg`]: JPG,
        'fotos/notas.txt': new Uint8Array([104, 111, 108, 97]),
      }),
    );
    const file = workbook(
      [row('CREAR', 'F')],
      [
        [code('F'), '2', 'frente.jpg', '', '', '', ''],
        [code('F'), '1', 'dorso.jpg', '', 'Dorso de la botella', 'Sí', 'AGREGAR'],
        [code('EXIST'), '', 'falta.jpg', '', '', '', ''],
      ],
    );
    const res = await request(BASE)
      .post('/catalogo/importaciones')
      .set('Authorization', people.owner.auth)
      .attach('archivo', file, 'mercaderia.xlsx')
      .attach('fotos', zip, 'fotos.zip')
      .expect(201);
    photoImport = res.body.id;
    expect(res.body.fotos.resumen).toEqual({ productos: 2, conError: 1, fotos: 3, reemplazan: 0 });
    expect(res.body.fotos.sinUsar).toEqual(['notas.txt']);
    const [f, exist] = res.body.fotos.grupos;
    expect(f.fotos.map((p: { archivo: string }) => p.archivo)).toEqual([
      'dorso.jpg',
      'frente.jpg',
      `${code('F')}__03.jpg`,
    ]);
    expect(exist.errores[0].motivo).toContain('falta.jpg');
    // Thumbnails: only for this business.
    const thumb = `/catalogo/importaciones/${photoImport}/fotos/${f.fotos[0].miniatura}`;
    await request(BASE)
      .get(thumb)
      .set('Authorization', people.owner.auth)
      .expect(200)
      .expect('Content-Type', 'image/jpeg');
    await request(BASE).get(thumb).set('Authorization', people.stranger.auth).expect(404);
    expect(await photosOf('EXIST')).toHaveLength(0);

    const done = await confirm('owner', photoImport).expect(200);
    expect(
      done.body.fotosResultado.map((r: { resultado: string; fotos: number }) => [
        r.resultado,
        r.fotos,
      ]),
    ).toEqual([
      ['AGREGADAS', 3],
      ['ERROR', 0],
    ]);
    const stored = await photosOf('F');
    expect(stored.map((p) => [p.orden, p.origenArchivo, p.textoAlternativo])).toEqual([
      [0, 'dorso.jpg', 'Dorso de la botella'],
      [1, 'frente.jpg', null],
      [2, `${code('F')}__03.jpg`, null],
    ]);
    expect(stored.every((p) => existsSync(path.join(storage, p.storageKey)))).toBe(true);
    // The waiting folder is gone; the confirmed thumbnail is the product photo now.
    expect(existsSync(path.join(storage, 'importaciones', company, photoImport))).toBe(false);
    await request(BASE).get(thumb).set('Authorization', people.owner.auth).expect(200);
  });

  it('replacing photos needs its own yes, and removes the old files', async () => {
    const before = await photosOf('F');
    const res = await request(BASE)
      .post('/catalogo/importaciones')
      .set('Authorization', people.owner.auth)
      .attach(
        'archivo',
        workbook([], [[code('F'), '', 'nueva.jpg', '', '', '', 'REEMPLAZAR']]),
        'm.xlsx',
      )
      .attach('fotos', Buffer.from(zipSync({ 'nueva.jpg': JPG })), 'fotos.zip')
      .expect(201);
    expect(res.body.fotos.resumen.reemplazan).toBe(1);
    await confirm('owner', res.body.id).expect(400);
    expect(await photosOf('F')).toHaveLength(3);

    const done = await confirm('owner', res.body.id).send({ reemplazarFotos: true }).expect(200);
    expect(done.body.fotosResultado[0]).toMatchObject({ resultado: 'REEMPLAZADAS', fotos: 1 });
    const after = await photosOf('F');
    expect(after.map((p) => p.origenArchivo)).toEqual(['nueva.jpg']);
    expect(before.some((p) => existsSync(path.join(storage, p.storageKey)))).toBe(false);
    expect(readdirSync(path.join(storage, company))).toHaveLength(1);
  });

  it('refuses links that are not https or point inside, without downloading anything', async () => {
    const plain = ['http', '//cdn.example/a.jpg'].join(':');
    const res = await request(BASE)
      .post('/catalogo/importaciones')
      .set('Authorization', people.owner.auth)
      .attach(
        'archivo',
        workbook(
          [],
          [
            [code('EXIST'), '', '', plain, '', '', ''],
            [code('EXIST'), '', '', 'https://127.0.0.1/a.jpg', '', '', ''],
            [code('EXIST'), '', '', 'https://169.254.169.254/latest/meta-data', '', '', ''],
          ],
        ),
        'm.xlsx',
      )
      .expect(201);
    const [group] = res.body.fotos.grupos;
    expect(group.estado).toBe('ERROR');
    expect(group.errores.map((e: { motivo: string }) => e.motivo)).toEqual([
      'Fila 2: El link no sirve: solo se aceptan links https.',
      'Fila 3: El link no sirve: el link apunta a una dirección interna.',
      'Fila 4: El link no sirve: el link apunta a una dirección interna.',
    ]);
  });
});
