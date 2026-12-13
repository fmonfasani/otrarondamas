import { PrismaService } from '../../src/prisma/prisma.service';
import { deleteStoreCompanies } from './helpers/store-catalog.fixture';

/**
 * T-12, phase 3, domain «avisos y métricas» (D1 §4.4): the Prisma field businessId is now the column
 * "businessId". "empresaId" stays nullable, filled by the phase 2 trigger, so the previous image
 * (which writes only "empresaId") keeps working. Foreign keys and plain indexes moved to
 * "businessId"; the unique indexes on "empresaId" stay until phase 4 for the previous image's upsert.
 */
/** In byte order, the order of `COLLATE "C"` in the queries below. */
const DOMAIN = [
  'AnalyticsAggregation',
  'AnalyticsDashboard',
  'AnalyticsEvent',
  'EmailCampaign',
  'EmailLog',
  'EmailPreference',
  'EmailTemplate',
  'Notificacion',
  'NotificationDigest',
  'NotificationPreference',
  'OTPSession',
  'PhoneNumber',
  'SMSAlert',
  'SMSLog',
];

describe('T12-3 — avisos y métricas usan la columna businessId (fase 3)', () => {
  let system: PrismaService;
  let suffix: number;
  let A: string;
  let B: string;

  type Pair = { empresaId: string | null; businessId: string | null };
  const phonePair = async (id: string) => {
    const rows = await system.$queryRaw<Pair[]>`
      SELECT "empresaId", "businessId" FROM "PhoneNumber" WHERE "id" = ${id}`;
    return rows[0];
  };
  const rejection = async (promise: Promise<unknown>) => {
    try {
      await promise;
      return 'written';
    } catch (error) {
      return (error as { code?: string }).code ?? String((error as Error).message);
    }
  };

  beforeAll(async () => {
    system = new PrismaService();
    await system.$connect();
    suffix = Date.now();
    const business = async (label: string) => {
      const { id } = await system.empresa.create({
        data: {
          nombre: `T12-3 ${label} ${suffix}`,
          slug: `t12-3-${label}-${suffix}`,
          configuracion: {},
        },
        select: { id: true },
      });
      return id;
    };
    A = await business('a');
    B = await business('b');
  });

  afterAll(async () => {
    const companies = [A, B].filter(Boolean);
    const scope = { where: { businessId: { in: companies } } };
    await system.phoneNumber.deleteMany(scope);
    // A campaign restricts deleting its template, so neither is left to the business's cascade.
    await system.emailCampaign.deleteMany(scope);
    await system.emailTemplate.deleteMany(scope);
    await deleteStoreCompanies(system, companies);
    await system.$disconnect();
  });

  it('"businessId" is required and "empresaId" optional in the 14 tables', async () => {
    const columns = await system.$queryRaw<
      Array<{ table: string; column: string; nullable: string }>
    >`
      SELECT table_name::text AS table, column_name::text AS column, is_nullable::text AS nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ANY(${DOMAIN})
        AND column_name IN ('empresaId', 'businessId')
      ORDER BY table_name::text COLLATE "C", column_name::text COLLATE "C"`;
    expect(columns).toEqual(
      DOMAIN.flatMap((table) => [
        { table, column: 'businessId', nullable: 'NO' },
        { table, column: 'empresaId', nullable: 'YES' },
      ]),
    );
  });

  it('no foreign key or plain index of the domain uses "empresaId"; nine unique indexes still do', async () => {
    const fks = await system.$queryRaw<Array<{ name: string }>>`
      SELECT c.conname::text AS name
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
      WHERE c.contype = 'f' AND t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'`;
    expect(fks).toEqual([]);

    const indexes = await system.$queryRaw<Array<{ name: string; unique: boolean }>>`
      SELECT i.relname::text AS name, x.indisunique AS unique
      FROM pg_index x
      JOIN pg_class i ON i.oid = x.indexrelid
      JOIN pg_class t ON t.oid = x.indrelid
      JOIN pg_attribute a ON a.attrelid = x.indrelid AND a.attnum = ANY(x.indkey)
      WHERE t.relname::text = ANY(${DOMAIN}) AND a.attname = 'empresaId'
      ORDER BY i.relname::text COLLATE "C"`;
    expect(indexes.filter((index) => !index.unique)).toEqual([]);
    expect(indexes.map((index) => index.name)).toEqual([
      'AnalyticsAggregation_empresaId_period_periodStart_eventType_key',
      'EmailPreference_clienteId_empresaId_key',
      'EmailPreference_empresaId_email_key',
      'EmailPreference_empresaId_usuarioId_key',
      'EmailTemplate_empresaId_id_key',
      'EmailTemplate_empresaId_nombre_versionActual_key',
      'NotificationPreference_usuarioId_empresaId_key',
      'PhoneNumber_empresaId_id_key',
      'PhoneNumber_empresaId_phoneNumber_key',
    ]);
  });

  it('the API writes "businessId" and the trigger fills "empresaId"; its upsert works', async () => {
    const phoneNumber = `+54911${suffix % 100_000_000}`;
    const where = { businessId_phoneNumber: { businessId: A, phoneNumber } };
    const created = await system.phoneNumber.upsert({
      where,
      create: { businessId: A, phoneNumber },
      update: { isPrimary: true },
    });
    expect(await phonePair(created.id)).toEqual({ empresaId: A, businessId: A });
    const updated = await system.phoneNumber.upsert({
      where,
      create: { businessId: A, phoneNumber },
      update: { isPrimary: true },
    });
    expect(updated).toMatchObject({ id: created.id, isPrimary: true });
  });

  it('the previous image still works: it writes only "empresaId" and upserts on the old index', async () => {
    const phoneNumber = `+54922${suffix % 100_000_000}`;
    const upsertAsBefore = () => system.$queryRaw<Array<{ id: string }>>`
      INSERT INTO "PhoneNumber" ("id", "empresaId", "phoneNumber", "updatedAt")
      VALUES (gen_random_uuid()::text, ${A}, ${phoneNumber}, now())
      ON CONFLICT ("empresaId", "phoneNumber") DO UPDATE SET "isPrimary" = true
      RETURNING "id"`;
    const [{ id }] = await upsertAsBefore();
    expect(await phonePair(id)).toEqual({ empresaId: A, businessId: A });
    const [again] = await upsertAsBefore();
    expect(again.id).toBe(id);
  });

  it('the new composite keys refuse another business on the "businessId" column', async () => {
    const template = await system.emailTemplate.create({
      data: {
        businessId: B,
        nombre: `T12-3 ${suffix}`,
        asunto: 'T12-3',
        contenidoHtml: '<p>T12-3</p>',
      },
    });
    expect(
      await rejection(
        system.emailCampaign.create({
          data: { businessId: A, templateId: template.id, nombre: 'T12-3 intrusa' },
        }),
      ),
    ).toBe('P2003');
    expect(
      await rejection(
        system.emailCampaign.create({
          data: { businessId: B, templateId: template.id, nombre: 'T12-3 propia' },
        }),
      ),
    ).toBe('written');
  });
});
