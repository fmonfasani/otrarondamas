import { randomUUID } from 'crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { LabelPrintService } from '../../src/catalog/label-print.service';
import { ProductIdentificationService } from '../../src/catalog/product-identification.service';
import { InventoryService } from '../../src/inventory/inventory.service';
import { InventorySessionsService } from '../../src/inventory/inventory-sessions.service';
import { COUNT_REASON, StockEntriesService } from '../../src/inventory/stock-entries.service';
import { ProductSearchService } from '../../src/catalog/product-search.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { givePhoto } from './helpers/store-catalog.fixture';

/**
 * SSD-INV-QR-001 — identificación QR, etiquetas e inventario por escaneo, against a real database
 * (row-level security, partial unique indexes, SERIALIZABLE approvals). UAT ids in the names.
 */
describe('SSD-INV-QR-001 — identificación QR, etiquetas e inventario por escaneo', () => {
  let prisma: PrismaService;
  let identification: ProductIdentificationService;
  let labels: LabelPrintService;
  let sessions: InventorySessionsService;
  let entries: StockEntriesService;
  let suffix: number;
  let company: string;
  let otherCompany: string;
  let slug: string;
  let user: string;
  let otherUser: string;
  let coca: string;
  let arroz: string;
  let leche: string;
  let otherProduct: string;
  let pack: string;

  async function product(businessId: string, name: string, extra: Record<string, unknown> = {}) {
    const fam = await prisma.familia.create({
      data: {
        businessId,
        nombre: `QR F ${name} ${suffix}`,
        prefijo: name.slice(0, 3).toUpperCase(),
      },
    });
    const sub = await prisma.subfamilia.create({
      data: { businessId, familiaId: fam.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId, subfamiliaId: sub.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    const created = (
      await prisma.producto.create({
        data: {
          businessId,
          nombre: `QR ${name} ${suffix}`,
          codigoInterno: `QR-${name}-${suffix}`.toUpperCase(),
          familiaId: fam.id,
          subfamiliaId: sub.id,
          tipoId: tipo.id,
          subtipoId: subtipo.id,
          unidadBase: 'UNIDAD',
          costo: 10,
          precioMinorista: 20,
          ...extra,
        },
      })
    ).id;
    // Owner 2026-12-25: nothing is shown in the store without a photo.
    if (extra.publicado) await givePhoto(prisma, businessId, created);
    return created;
  }

  const stockOf = async (productoId: string) =>
    (await prisma.lote.findMany({ where: { productoId } })).reduce(
      (sum, l) => sum + Number(l.cantidad),
      0,
    );

  async function business(name: string) {
    const created = await prisma.empresa.create({
      data: { nombre: `QR ${name} ${suffix}`, slug: `qr-${name}-${suffix}`, configuracion: {} },
    });
    return created;
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const scoped = new CompanyScopedPrismaService(prisma);
    identification = new ProductIdentificationService(scoped, new ProductSearchService(scoped));
    labels = new LabelPrintService(scoped, identification);
    entries = new StockEntriesService(scoped, new InventoryService(scoped));
    sessions = new InventorySessionsService(scoped, entries);
    suffix = Date.now();
    const main = await business('a');
    company = main.id;
    slug = main.slug;
    otherCompany = (await business('b')).id;
    user = (
      await prisma.usuario.create({
        data: { businessId: company, nombre: 'QR', email: `qr-${suffix}@example.test` },
      })
    ).id;
    otherUser = (
      await prisma.usuario.create({
        data: { businessId: otherCompany, nombre: 'QR B', email: `qr-b-${suffix}@example.test` },
      })
    ).id;
    coca = await product(company, 'Coca', { codigoBarras: '7790895000997', publicado: true });
    arroz = await product(company, 'Arroz');
    leche = await product(company, 'Leche', { controlaVencimiento: true });
    otherProduct = await product(otherCompany, 'Ajeno');
    pack = (
      await prisma.presentacion.create({
        data: {
          businessId: company,
          productoId: coca,
          nombre: 'Pack x6',
          factorConversion: 6,
          codigoBarras: '17790895000994',
        },
      })
    ).id;
    // Opening stock: 30 Coca, 15 Arroz (no other operation yet, D8).
    await entries.openingStock(
      company,
      {
        items: [
          { productoId: coca, cantidad: 30 },
          { productoId: arroz, cantidad: 15 },
        ],
      },
      user,
    );
  });

  afterAll(async () => {
    for (const businessId of [company, otherCompany]) {
      await prisma.lecturaInventario.deleteMany({ where: { businessId } });
      await prisma.conteoInventario.deleteMany({ where: { businessId } });
      await prisma.sesionInventario.deleteMany({ where: { businessId } });
      await prisma.trabajoImpresionItem.deleteMany({ where: { businessId } });
      await prisma.trabajoImpresion.deleteMany({ where: { businessId } });
      await prisma.identificadorProducto.deleteMany({ where: { businessId } });
      await prisma.auditLog.deleteMany({ where: { businessId } });
      await prisma.movimientoStock.deleteMany({ where: { businessId } });
      await prisma.lote.deleteMany({ where: { businessId } });
      await prisma.presentacion.deleteMany({ where: { businessId } });
      await prisma.productoFoto.deleteMany({ where: { businessId } });
      await prisma.producto.deleteMany({ where: { businessId } });
      await prisma.subtipo.deleteMany({ where: { businessId } });
      await prisma.tipo.deleteMany({ where: { businessId } });
      await prisma.subfamilia.deleteMany({ where: { businessId } });
      await prisma.familia.deleteMany({ where: { businessId } });
      await prisma.usuario.deleteMany({ where: { businessId } });
      await prisma.ubicacion.deleteMany({ where: { businessId } });
      await prisma.empresa.deleteMany({ where: { id: businessId } });
    }
    await prisma.$disconnect();
  });

  describe('identificación', () => {
    it('UAT-01/UAT-03: generates one QR per product, keeps it, and audits only the first time', async () => {
      const first = await identification.generateQr(company, arroz, user);
      const again = await identification.generateQr(company, arroz, user);
      expect(first.creado).toBe(true);
      expect(again.creado).toBe(false);
      expect(again.qr.token).toBe(first.qr.token);
      expect(first.qr.codigo).toBe(`WPS-${first.qr.token}`);
      expect(first.qr.url).toMatch(new RegExp(`/tienda/${slug}/p/${first.qr.token}$`));
      const audits = await prisma.auditLog.count({
        where: { businessId: company, accion: 'PRODUCTO_QR_GENERADO', entidadId: arroz },
      });
      expect(audits).toBe(1);
    });

    it('generating at once from two requests still leaves one active QR', async () => {
      const [a, b] = await Promise.all([
        identification.generateQr(company, coca, user),
        identification.generateQr(company, coca, user),
      ]);
      expect(a.qr.token).toBe(b.qr.token);
      expect(
        await prisma.identificadorProducto.count({
          where: { productoId: coca, tipo: 'QR_WAPSELL', activo: true },
        }),
      ).toBe(1);
    });

    it('UAT-02: keeps the manufacturer EAN and refuses a code already used elsewhere', async () => {
      const upc = await identification.addIdentifier(
        company,
        arroz,
        { tipo: 'UPC', valor: '036000291452' },
        user,
      );
      expect(upc.origen).toBe('FABRICANTE');
      // The same GTIN padded to 13 digits is the same code.
      await expect(
        identification.addIdentifier(
          company,
          coca,
          { tipo: 'EAN13', valor: '0036000291452' },
          user,
        ),
      ).rejects.toThrow(ConflictException);
      // The product's own barcode, and a presentation's.
      await expect(
        identification.addIdentifier(
          company,
          arroz,
          { tipo: 'EAN13', valor: '7790895000997' },
          user,
        ),
      ).rejects.toThrow(/Coca/);
      await expect(
        identification.addIdentifier(
          company,
          arroz,
          { tipo: 'GTIN14', valor: '17790895000994' },
          user,
        ),
      ).rejects.toThrow(/Pack x6/);
      await expect(
        identification.addIdentifier(
          company,
          arroz,
          { tipo: 'EAN13', valor: '7790895000998' },
          user,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('resolves the QR URL, the printed code, a GTIN, a box barcode and a supplier code', async () => {
      const qr = (await identification.generateQr(company, arroz, user)).qr;
      expect((await identification.resolve(company, qr.url)).producto.id).toBe(arroz);
      expect((await identification.resolve(company, qr.codigo)).producto.id).toBe(arroz);
      expect((await identification.resolve(company, '0036000291452')).producto.id).toBe(arroz);
      const box = await identification.resolve(company, '17790895000994');
      expect(box.producto.id).toBe(coca);
      expect(box.presentacion).toMatchObject({ id: pack, factorConversion: 6 });
      await identification.addIdentifier(
        company,
        arroz,
        { tipo: 'PROVEEDOR', valor: 'ar-001' },
        user,
      );
      expect((await identification.resolve(company, ' AR-001 ')).tipoIdentificador).toBe(
        'PROVEEDOR',
      );
    });

    it('UAT-11: a QR of another business does not resolve here', async () => {
      const foreign = await identification.generateQr(otherCompany, otherProduct, otherUser);
      await expect(identification.resolve(company, foreign.qr.url)).rejects.toThrow(
        NotFoundException,
      );
      await expect(identification.detail(company, otherProduct)).rejects.toThrow(NotFoundException);
    });

    it('rule 5: a deactivated QR stops resolving and the next one is new', async () => {
      const old = (await identification.generateQr(company, arroz, user)).qr;
      await identification.deactivateIdentifier(company, arroz, old.identificadorId, user);
      await expect(identification.resolve(company, old.codigo)).rejects.toThrow(/reemplazado/);
      const fresh = (await identification.generateQr(company, arroz, user)).qr;
      expect(fresh.token).not.toBe(old.token);
      const detail = await identification.detail(company, arroz);
      expect(detail.qr?.token).toBe(fresh.token);
      expect(detail.qrAnteriores.map((q) => q.codigo)).toContain(old.codigo);
    });

    it('rule 7: the public QR leads only to an active, published product', async () => {
      const cocaQr = (await identification.generateQr(company, coca, user)).qr;
      expect(await identification.publicTarget(company, cocaQr.token)).toEqual({
        disponible: true,
        productoId: coca,
      });
      const arrozQr = (await identification.generateQr(company, arroz, user)).qr;
      expect(await identification.publicTarget(company, arrozQr.token)).toEqual({
        disponible: false,
      });
    });

    it('lists coverage for the KPIs and filters products without QR', async () => {
      const list = await identification.list(company, 'OWNER', { qr: 'sin' });
      expect(list.filas.map((p) => p.id)).toEqual([leche]);
      expect(list.tarjetas).toMatchObject({ activos: 3, 'qr:con': 2, 'qr:sin': 1 });
    });
  });

  describe('etiquetas', () => {
    it('UAT-04/UAT-03: a batch job gives a QR to the products without one and never a second one', async () => {
      const key = randomUUID();
      const job = await labels.create(company, user, {
        anchoPapel: 58,
        claveIdempotencia: key,
        items: [
          { productoId: coca, copias: 2 },
          { productoId: leche, copias: 3 },
        ],
      });
      expect(job.totalEtiquetas).toBe(5);
      expect(job.estado).toBe('CREADO');
      const lecheQr = job.etiquetas.find((e) => e.productoId === leche)!.qr;
      // The same key (a retried request) returns the same job.
      const repeated = await labels.create(company, user, {
        anchoPapel: 58,
        claveIdempotencia: key,
        items: [{ productoId: coca, copias: 2 }],
      });
      expect(repeated.id).toBe(job.id);
      // A reprint uses the same QR.
      const reprint = await labels.create(company, user, {
        anchoPapel: 80,
        claveIdempotencia: randomUUID(),
        items: [{ productoId: leche, copias: 1 }],
      });
      expect(reprint.etiquetas[0].qr.token).toBe(lecheQr.token);
      expect(
        await prisma.identificadorProducto.count({
          where: { productoId: leche, tipo: 'QR_WAPSELL' },
        }),
      ).toBe(1);
    });

    it('§12.1: a job moves only forward, fails, and is retried with the same labels', async () => {
      const job = await labels.create(company, user, {
        anchoPapel: 80,
        claveIdempotencia: randomUUID(),
        items: [{ productoId: arroz, copias: 1 }],
      });
      await expect(labels.report(company, job.id, { estado: 'COMPLETADO' })).rejects.toThrow(
        ConflictException,
      );
      const sent = await labels.report(company, job.id, { estado: 'ENVIADO' });
      expect(sent).toMatchObject({ estado: 'ENVIADO', intentos: 1 });
      const failed = await labels.report(company, job.id, {
        estado: 'FALLIDO',
        error: 'Sin papel',
      });
      expect(failed).toMatchObject({ estado: 'FALLIDO', error: 'Sin papel' });
      const retried = await labels.retry(company, job.id);
      expect(retried.estado).toBe('CREADO');
      await labels.report(company, job.id, { estado: 'ENVIADO' });
      const done = await labels.report(company, job.id, { estado: 'COMPLETADO' });
      expect(done).toMatchObject({ estado: 'COMPLETADO', intentos: 2, etiquetasConfirmadas: 1 });
      expect(done.etiquetas[0].qr.token).toBe(retried.etiquetas[0].qr.token);
    });
  });

  describe('inventario por escaneo', () => {
    const scan = (sessionId: string, codigo: string, cantidad?: number) =>
      sessions.scan(company, sessionId, user, {
        codigo,
        fuente: 'LECTOR',
        claveIdempotencia: randomUUID(),
        ...(cantidad === undefined ? {} : { cantidad }),
      });

    it('UAT-05..09: reads add up, a retried read counts once, a box counts its factor', async () => {
      const session = await sessions.create(company, user, {});
      expect(session.ubicacion.nombre).toBeTruthy();
      const cocaQr = (await identification.generateQr(company, coca, user)).qr;
      await scan(session.id, cocaQr.url);
      await scan(session.id, cocaQr.codigo);
      const key = randomUUID();
      const read = { codigo: '7790895000997', fuente: 'CAMARA' as const, claveIdempotencia: key };
      const third = await sessions.scan(company, session.id, user, read);
      const retried = await sessions.scan(company, session.id, user, read);
      expect(retried.lectura.id).toBe(third.lectura.id);
      expect(third.conteo.cantidadContada).toBe(3);
      // §7.1: scan once and type 24 — here a box of 6, twice.
      const box = await scan(session.id, '17790895000994', 2);
      expect(box.conteo.cantidadContada).toBe(15);
      expect(box.presentacion?.id).toBe(pack);
      await expect(scan(session.id, '7790895000997', 1.5)).rejects.toThrow(BadRequestException);
      await expect(scan(session.id, 'NO-EXISTE')).rejects.toThrow(NotFoundException);
      const detail = await sessions.get(company, session.id);
      expect(detail.conteos).toHaveLength(1);
      expect(detail.lecturas).toHaveLength(4);
      // Counting never touched the stock (§14 rule 1).
      expect(await stockOf(coca)).toBe(30);
      await sessions.cancel(company, session.id, user);
    });

    it('D-INVQR-09: an unknown code says why, and once attached from the count it is counted', async () => {
      const session = await sessions.create(company, user, {});
      const reasonOf = (codigo: string) =>
        scan(session.id, codigo).then(
          () => 'counted',
          (error: unknown) => {
            expect(error).toBeInstanceOf(NotFoundException);
            return ((error as NotFoundException).getResponse() as { code?: string }).code;
          },
        );
      // A manufacturer barcode and an own code the business has not loaded yet can be attached.
      expect(await reasonOf('7791234567898')).toBe('CODIGO_NO_ENCONTRADO');
      expect(await reasonOf('granel-' + suffix)).toBe('CODIGO_NO_ENCONTRADO');
      // A printed Wapsell QR that is not this business's is never offered to attach.
      expect(await reasonOf('WPS-ZZZZ2345')).toBe('QR_NO_ENCONTRADO');

      // Attached without its type: the API deduces EAN-13 (manufacturer) and own code.
      const ean = await identification.addIdentifier(
        company,
        arroz,
        { valor: '7791234567898' },
        user,
      );
      expect(ean).toMatchObject({ tipo: 'EAN13', origen: 'FABRICANTE', valor: '7791234567898' });
      const own = await identification.addIdentifier(
        company,
        arroz,
        { valor: 'granel-' + suffix },
        user,
      );
      expect(own).toMatchObject({
        tipo: 'OTRO',
        origen: 'NEGOCIO',
        valor: ('GRANEL-' + suffix).toUpperCase(),
      });
      await expect(
        identification.addIdentifier(company, arroz, { valor: 'WPS-ZZZZ2345' }, user),
      ).rejects.toThrow(BadRequestException);

      const counted = await scan(session.id, '7791234567898');
      expect(counted.producto.id).toBe(arroz);
      expect((await scan(session.id, 'granel-' + suffix)).conteo.cantidadContada).toBe(2);
      // Attaching changed no stock (§14 rule 1).
      expect(await stockOf(arroz)).toBe(15);
      await sessions.cancel(company, session.id, user);
    });

    it('UAT-09/UAT-10/UAT-12: close takes the theoretical stock and approval adjusts it once, audited', async () => {
      const session = await sessions.create(company, user, { nota: 'Góndola' });
      await scan(session.id, '7790895000997', 26);
      const arrozCount = await scan(session.id, 'QR-ARROZ-' + suffix, 10);
      // §7.1: the person corrects a count before closing; the history keeps it.
      const fixed = await sessions.correct(company, session.id, arrozCount.conteo.id, user, {
        cantidad: 18,
        motivo: 'Faltaba una caja',
        claveIdempotencia: randomUUID(),
      });
      expect(fixed.conteo.cantidadContada).toBe(18);
      await scan(session.id, 'QR-LECHE-' + suffix, 4);

      const closed = await sessions.close(company, session.id, user);
      expect(closed.sesion.estado).toBe('CERRADA');
      const byProduct = new Map(closed.filas.map((f) => [f.producto.id, f]));
      expect(byProduct.get(coca)).toMatchObject({
        teorico: 30,
        fisico: 26,
        diferencia: -4,
        seAjusta: true,
      });
      expect(byProduct.get(arroz)).toMatchObject({
        teorico: 15,
        fisico: 18,
        diferencia: 3,
        seAjusta: true,
      });
      expect(byProduct.get(leche)).toMatchObject({ diferencia: 4, seAjusta: false });
      await expect(scan(session.id, '7790895000997')).rejects.toThrow(ConflictException);

      const approved = await sessions.approve(company, session.id, user);
      expect(approved.sesion.estado).toBe('APROBADA');
      expect(await stockOf(coca)).toBe(26);
      expect(await stockOf(arroz)).toBe(18);
      expect(await stockOf(leche)).toBe(0);
      const movements = await prisma.movimientoStock.findMany({
        where: { businessId: company, referenciaId: approved.sesion.referenciaAjuste! },
      });
      expect(movements.every((m) => m.motivo.startsWith(COUNT_REASON))).toBe(true);
      expect(
        await prisma.auditLog.count({
          where: {
            businessId: company,
            accion: 'INVENTARIO_SESION_APROBADA',
            entidadId: session.id,
          },
        }),
      ).toBe(1);
      // §14 rule 3: never twice.
      await expect(sessions.approve(company, session.id, user)).rejects.toThrow(/ya fue aprobada/);
      expect(await stockOf(coca)).toBe(26);
    });

    it('§14: an approval against a stock that moved after closing is refused whole', async () => {
      const session = await sessions.create(company, user, {});
      await scan(session.id, '7790895000997', 20);
      await sessions.close(company, session.id, user);
      // A sale or reception after closing: here an adjustment through the count sheet.
      await entries.count(
        company,
        { items: [{ productoId: coca, cantidadSistema: 26, cantidadContada: 25 }] },
        user,
      );
      const rows = await sessions.reconciliation(company, session.id);
      expect(rows.resumen.cambiaronDesdeCierre).toBe(1);
      await expect(sessions.approve(company, session.id, user)).rejects.toThrow(
        /Volvé a abrir el inventario/,
      );
      expect((await sessions.get(company, session.id)).estado).toBe('CERRADA');
      expect(await stockOf(coca)).toBe(25);
      // Reopening and closing again takes the new theoretical stock.
      await sessions.reopen(company, session.id, user);
      await sessions.close(company, session.id, user);
      await sessions.approve(company, session.id, user);
      expect(await stockOf(coca)).toBe(20);
    });

    it('two approvals of the same session at once: one applies, the other is refused', async () => {
      const session = await sessions.create(company, user, {});
      await scan(session.id, '7790895000997', 21);
      await sessions.close(company, session.id, user);
      const results = await Promise.allSettled([
        sessions.approve(company, session.id, user),
        sessions.approve(company, session.id, user),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await stockOf(coca)).toBe(21);
    });

    it('UAT-11: a session of another business is not found here', async () => {
      const session = await sessions.create(company, user, {});
      await expect(sessions.get(otherCompany, session.id)).rejects.toThrow(NotFoundException);
      await expect(
        sessions.scan(otherCompany, session.id, user, {
          codigo: '7790895000997',
          fuente: 'LECTOR',
          claveIdempotencia: randomUUID(),
        }),
      ).rejects.toThrow();
      await sessions.cancel(company, session.id, user);
    });
  });
});
