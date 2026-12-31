import { randomUUID } from 'node:crypto';
import { CompradorService } from '../../src/auth/comprador/comprador.service';
import {
  NEGOCIO_REAL,
  SIN_DATOS_DE_PRUEBA_SQL,
  empresaDePrueba,
  exigirBaseDePrueba,
} from '../../src/common/datos-de-prueba';
import { PlatformAdminService } from '../../src/platform-admin/platform-admin.service';
import { PlatformInsightsService } from '../../src/platform-admin/platform-insights.service';
import { PlatformUsageService } from '../../src/platform-admin/usage/platform-usage.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { businessesToCheck } from '../../src/process-intelligence/process-report';

/**
 * Owner 2026-12-30, «Filtrarlos ahora»: contra PostgreSQL, un Negocio de prueba
 * (configuracion.datosDePrueba) no aparece en métricas, uso, directorio ni Process Intelligence,
 * y uno real sí. Los unitarios (src/common/negocios-de-prueba-fuera.spec.ts) prueban que cada
 * consulta pide el filtro; acá se prueba lo que el filtro hace en la base.
 */
describe('Negocios de prueba fuera de métricas, directorio y Process Intelligence (PostgreSQL)', () => {
  let prisma: PrismaService;
  let real: { id: string; slug: string };
  let prueba: { id: string; slug: string };
  let pruebaIncompleta: { id: string; slug: string };

  beforeAll(async () => {
    exigirBaseDePrueba();
    prisma = new PrismaService();
    await prisma.$connect();
    const suffix = randomUUID().slice(0, 8);
    real = await prisma.empresa.create({
      data: { nombre: `Kiosco real ${suffix}`, slug: `kiosco-real-${suffix}`, configuracion: {} },
      select: { id: true, slug: true },
    });
    prueba = await prisma.empresa.create({
      data: empresaDePrueba({ nombre: `Kiosco ${suffix}`, proceso: 'filtro-negocios-de-prueba' }),
      select: { id: true, slug: true },
    });
    // Con la clave pero sin marca completa: también cuenta como prueba, igual que en el SQL.
    pruebaIncompleta = await prisma.empresa.create({
      data: {
        nombre: `Kiosco incompleto ${suffix}`,
        slug: `kiosco-incompleto-${suffix}`,
        configuracion: { datosDePrueba: null },
      },
      select: { id: true, slug: true },
    });
  });

  afterAll(async () => {
    if (!prisma) return; // exigirBaseDePrueba() cortó antes de conectar: no hay nada que borrar.
    await prisma.empresa.deleteMany({
      where: { id: { in: [real, prueba, pruebaIncompleta].filter(Boolean).map((e) => e.id) } },
    });
    await prisma.$disconnect();
  });

  const ids = () => [real.id, prueba.id, pruebaIncompleta.id];

  it('NEGOCIO_REAL (Prisma) deja solo al real', async () => {
    const rows = await prisma.empresa.findMany({
      where: { id: { in: ids() }, ...NEGOCIO_REAL },
      select: { id: true },
    });
    expect(rows.map((r) => r.id)).toEqual([real.id]);
  });

  it('la condición SQL dice lo mismo que el filtro de Prisma', async () => {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Empresa" WHERE id IN (${real.id}, ${prueba.id}, ${pruebaIncompleta.id})
        AND ${SIN_DATOS_DE_PRUEBA_SQL}`;
    expect(rows.map((r) => r.id)).toEqual([real.id]);
  });

  it('Plataforma › Resumen: cuenta al real y no a los de prueba', async () => {
    const admin = new PlatformAdminService(prisma, {} as never, {} as never, {} as never);
    const before = await prisma.empresa.count({ where: { interno: false } });
    const { metrics, recentBusinesses } = await admin.overview();
    expect(metrics.businesses).toBe(before - 2);
    const recent = recentBusinesses.map((b) => b.id);
    expect(recent).toContain(real.id);
    expect(recent).not.toContain(prueba.id);
    expect(recent).not.toContain(pruebaIncompleta.id);
  });

  it('Plataforma › Actividad del mes: los negocios nuevos no incluyen los de prueba', async () => {
    const insights = new PlatformInsightsService(prisma);
    const { meses } = await insights.activity(1);
    const allThisMonth = await prisma.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM "Empresa" WHERE NOT interno
        AND date_trunc('month', "createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Argentina/Buenos_Aires')
          = date_trunc('month', now() AT TIME ZONE 'America/Argentina/Buenos_Aires')`;
    expect(meses.at(-1)?.negociosNuevos).toBe(allThisMonth[0].n - 2);
  });

  it('Plataforma › Uso por función: el negocio de prueba no está', async () => {
    const usage = new PlatformUsageService(prisma) as unknown as {
      businesses(plan?: string, id?: string): Promise<Array<{ id: string }>>;
    };
    expect(await usage.businesses(undefined, prueba.id)).toEqual([]);
    expect((await usage.businesses(undefined, real.id)).map((b) => b.id)).toEqual([real.id]);
  });

  it('Directorio › «Comprá en tu negocio más cercano»: aparece el real, no los de prueba', async () => {
    const buyers = new CompradorService(
      prisma,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const slugs = (await buyers.businesses()).map((b) => (b as { slug: string }).slug);
    expect(slugs).toContain(real.slug);
    expect(slugs).not.toContain(prueba.slug);
    expect(slugs).not.toContain(pruebaIncompleta.slug);
  });

  it('Process Intelligence › el control recorre al real y no a los de prueba', async () => {
    const checked = (await businessesToCheck(prisma)).map((b) => b.id);
    expect(checked).toContain(real.id);
    expect(checked).not.toContain(prueba.id);
    expect(checked).not.toContain(pruebaIncompleta.id);
  });
});
