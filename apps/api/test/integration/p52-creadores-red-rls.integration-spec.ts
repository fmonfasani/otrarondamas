import { Prisma } from '@prisma/client';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { forPersonWithRls } from '../../src/prisma/person-context';
import { forCompanyWithRls } from '../../src/prisma/business-context';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * SSD-CRE-001 — the creator tables: the showcase is the person's (RLS by app.user_id), a business's
 * saved creators are the business's (RLS by app.business_id), the niche list is read-only for the
 * app, and the database enforces prices, links and allowed values. Real PostgreSQL, no API.
 */
describe('SSD-CRE-001 — tablas de creadores con sus cerraduras', () => {
  let system: PrismaService;
  let app: TenantPrismaService;
  let suffix: string;
  let juana: string;
  let pedro: string;
  let pizzeria: string;
  let cafe: string;

  const failure = async (op: Promise<unknown>) => {
    try {
      await op;
      return 'ok';
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
      return (error as Error).message;
    }
  };

  beforeAll(async () => {
    system = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([system.$connect(), app.$connect()]);
    suffix = Date.now().toString(36);
    const user = (n: string) =>
      system.user.create({ data: { email: `p52-${n}-${suffix}@example.test`, nombre: n } });
    juana = (await user('juana')).id;
    pedro = (await user('pedro')).id;
    const store = (n: string) =>
      system.empresa.create({
        data: { nombre: `P52 ${n} ${suffix}`, slug: `p52-${n}-${suffix}`, configuracion: {} },
      });
    pizzeria = (await store('pizzeria')).id;
    cafe = (await store('cafe')).id;
  });

  afterAll(async () => {
    const people = [juana, pedro].filter(Boolean);
    await system.creatorBookmark.deleteMany({ where: { creadorUserId: { in: people } } });
    await system.creatorBlock.deleteMany({ where: { userId: { in: people } } });
    await system.creatorRubro.deleteMany({ where: { userId: { in: people } } });
    await system.creatorPortfolioItem.deleteMany({ where: { userId: { in: people } } });
    await system.creatorService.deleteMany({ where: { userId: { in: people } } });
    await system.creatorSocialLink.deleteMany({ where: { userId: { in: people } } });
    await system.creatorProfile.deleteMany({ where: { userId: { in: people } } });
    await deleteStoreCompanies(system, [pizzeria, cafe].filter(Boolean));
    await system.user.deleteMany({ where: { id: { in: people } } });
    await Promise.all([system.$disconnect(), app.$disconnect()]);
  });

  it('a creator builds their showcase; another person cannot see or touch it', async () => {
    const asJuana = forPersonWithRls(app, juana);
    await asJuana.creatorProfile.create({
      data: { userId: juana, titular: 'Gastronomía en Rosario' },
    });
    await asJuana.creatorService.create({
      data: { userId: juana, titulo: 'Reel en tu local', formato: 'REEL', precioDesde: '20000.00' },
    });
    await asJuana.creatorRubro.create({ data: { userId: juana, rubroId: 'gastronomia' } });
    await forPersonWithRls(app, pedro).creatorProfile.create({ data: { userId: pedro } });

    const asPedro = forPersonWithRls(app, pedro);
    expect(await asPedro.creatorService.findMany({ where: { userId: juana } })).toEqual([]);
    expect(
      (
        await asPedro.creatorProfile.updateMany({
          where: { userId: juana },
          data: { titular: 'hackeado' },
        })
      ).count,
    ).toBe(0);
    expect(
      await failure(
        asPedro.creatorService.create({
          data: { userId: juana, titulo: 'Falso', formato: 'POST' },
        }),
      ),
    ).not.toBe('ok');
    expect(
      await app.creatorProfile.findMany({ where: { userId: { in: [juana, pedro] } } }),
    ).toEqual([]);
  });

  it('a business sees only its own saved creators', async () => {
    await forCompanyWithRls(app, pizzeria).creatorBookmark.create({
      data: { businessId: pizzeria, creadorUserId: juana },
    });
    const asCafe = forCompanyWithRls(app, cafe);
    expect(await asCafe.creatorBookmark.findMany({ where: { creadorUserId: juana } })).toEqual([]);
    // Writing «as the pizzeria» from the café never lands in the pizzeria: the business filter
    // (first barrier) or RLS (second) keeps it in the café or refuses it.
    await failure(
      asCafe.creatorBookmark.create({ data: { businessId: pizzeria, creadorUserId: pedro } }),
    );
    const pizzeriaSaved = await system.creatorBookmark.findMany({
      where: { businessId: pizzeria },
    });
    expect(pizzeriaSaved.map((b) => b.creadorUserId)).toEqual([juana]);
  });

  it('a block is the creator’s: the blocked business cannot read it', async () => {
    await forPersonWithRls(app, juana).creatorBlock.create({
      data: { userId: juana, comercioId: cafe },
    });
    expect(await app.creatorBlock.findMany({ where: { comercioId: cafe } })).toEqual([]);
  });

  it('the niche list is readable but not writable by the app', async () => {
    const rubros = await forPersonWithRls(app, juana).rubro.findMany({ orderBy: { orden: 'asc' } });
    expect(rubros).toHaveLength(15);
    expect(rubros[0]).toMatchObject({ id: 'gastronomia', nombre: 'Gastronomía' });
    expect(
      await failure(
        forPersonWithRls(app, juana).rubro.create({
          data: { id: `x${suffix}`, nombre: `X ${suffix}` },
        }),
      ),
    ).not.toBe('ok');
  });

  it('the database refuses bad prices, links and values', async () => {
    const asJuana = forPersonWithRls(app, juana);
    const bad = [
      asJuana.creatorService.create({
        data: { userId: juana, titulo: 'Gratis', formato: 'REEL', precioDesde: '0' },
      }),
      asJuana.creatorService.create({
        data: { userId: juana, titulo: 'Raro', formato: 'PODCAST' },
      }),
      asJuana.creatorService.create({
        data: { userId: juana, titulo: 'Dólares', formato: 'POST', moneda: 'USD' },
      }),
      asJuana.creatorSocialLink.create({
        data: { userId: juana, red: 'INSTAGRAM', url: 'ftp://instagram.com/juana' },
      }),
      asJuana.creatorSocialLink.create({
        data: { userId: juana, red: 'MYSPACE', url: 'https://myspace.com/juana' },
      }),
      asJuana.creatorPortfolioItem.create({ data: { userId: juana, tipo: 'FOTO' } }),
    ];
    for (const op of bad) expect(await failure(op)).not.toBe('ok');
    await asJuana.creatorSocialLink.create({
      data: {
        userId: juana,
        red: 'INSTAGRAM',
        url: 'https://instagram.com/juana',
        seguidoresDeclarados: 12000,
      },
    });
  });
});
