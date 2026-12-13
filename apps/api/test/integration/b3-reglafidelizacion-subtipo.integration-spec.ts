import { LoyaltyService } from '../../src/loyalty/loyalty.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';

// INIT-019 PR 4, module 3 (ADR-DAT-020): the catalog left the relation registry, which is gone.
// Its references are composite, so the database rejects a row of another business or one that
// does not exist (P2003), whichever role writes. Before, the registry answered P2025 from the
// application.
describe('B3 relation isolation — ReglaFidelizacion.subtipo ownership candidate', () => {
  let prisma: PrismaService;
  let scopedPrisma: CompanyScopedPrismaService;
  let loyalty: LoyaltyService;
  let suffix: number;
  let sequence = 0;

  let companyA: { id: string };
  let companyB: { id: string };
  let subtypeA: { id: string };
  let subtypeB: { id: string };

  const uniqueName = (id: string) => `B3RF-${id}-${suffix}-${++sequence}`;

  const rejectionCode = async (operation: Promise<unknown>): Promise<string> => {
    try {
      await operation;
      return 'RESOLVED';
    } catch (error) {
      return (error as { code?: string }).code ?? 'NO_CODE';
    }
  };

  const createHierarchy = async (label: 'A' | 'B', s: number, prefix: string) => {
    const company = await prisma.empresa.create({
      data: {
        nombre: `B3 RF ${label} ${s}`,
        slug: `b3-reglafidelizacion-subtipo-${label.toLowerCase()}-${s}`,
        configuracion: {},
      },
      select: { id: true },
    });
    const family = await prisma.familia.create({
      data: {
        businessId: company.id,
        nombre: `B3 RF Familia ${label} ${s}`,
        prefijo: `${prefix}F`,
      },
      select: { id: true },
    });
    const subfamily = await prisma.subfamilia.create({
      data: {
        businessId: company.id,
        familiaId: family.id,
        nombre: `B3 RF Sub ${label} ${s}`,
        prefijo: `${prefix}S`,
      },
      select: { id: true },
    });
    const type = await prisma.tipo.create({
      data: {
        businessId: company.id,
        subfamiliaId: subfamily.id,
        nombre: `B3 RF Tipo ${label} ${s}`,
        prefijo: `${prefix}T`,
      },
      select: { id: true },
    });
    const subtype = await prisma.subtipo.create({
      data: {
        businessId: company.id,
        tipoId: type.id,
        nombre: `B3 RF Subtipo ${label} ${s}`,
        prefijo: `${prefix}X`,
      },
      select: { id: true },
    });
    return { empresa: company, subtipo: subtype };
  };

  const ruleData = (companyId: string, subtypeId: string | undefined, name: string) => ({
    businessId: companyId,
    nombre: name,
    nivelRequerido: 'NUEVO' as const,
    descuentoPorcentaje: 10,
    subtipoId: subtypeId,
  });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    scopedPrisma = new CompanyScopedPrismaService(prisma);
    loyalty = new LoyaltyService(scopedPrisma);
    suffix = Date.now();
    const hierA = await createHierarchy('A', suffix, 'V');
    const hierB = await createHierarchy('B', suffix, 'U');
    companyA = hierA.empresa;
    companyB = hierB.empresa;
    subtypeA = hierA.subtipo;
    subtypeB = hierB.subtipo;
  });

  afterAll(async () => {
    const companies = [companyA.id, companyB.id];
    await prisma.reglaFidelizacion.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.subtipo.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.tipo.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.subfamilia.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.familia.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  it('RF-P-01: same-Business Subtipo reference persists', async () => {
    const db = scopedPrisma.forCompany(companyA.id);
    const name = uniqueName('01');
    const created = await db.reglaFidelizacion.create({
      data: ruleData(companyA.id, subtypeA.id, name),
      select: { businessId: true, subtipoId: true },
    });

    expect(created.businessId).toBe(companyA.id);
    expect(created.subtipoId).toBe(subtypeA.id);
  });

  it('RF-P-02: cross-Business Subtipo create rejects with P2003 and no persistence', async () => {
    const db = scopedPrisma.forCompany(companyA.id);
    const name = uniqueName('02');

    expect(
      await rejectionCode(
        db.reglaFidelizacion.create({ data: ruleData(companyA.id, subtypeB.id, name) }),
      ),
    ).toBe('P2003');

    expect(await prisma.reglaFidelizacion.count({ where: { nombre: name } })).toBe(0);
  });

  it('RF-P-03: cross-Business Subtipo update rejects with P2003 and preserves the relation', async () => {
    const db = scopedPrisma.forCompany(companyA.id);
    const rule = await prisma.reglaFidelizacion.create({
      data: ruleData(companyA.id, subtypeA.id, uniqueName('03-base')),
      select: { id: true },
    });

    expect(
      await rejectionCode(
        db.reglaFidelizacion.update({ where: { id: rule.id }, data: { subtipoId: subtypeB.id } }),
      ),
    ).toBe('P2003');

    const persisted = await prisma.reglaFidelizacion.findUnique({
      where: { id: rule.id },
      select: { subtipoId: true },
    });
    expect(persisted?.subtipoId).toBe(subtypeA.id);
  });

  it('RF-P-04: nonexistent Subtipo fails closed with P2003 and no persistence', async () => {
    const db = scopedPrisma.forCompany(companyA.id);
    const name = uniqueName('04');

    expect(
      await rejectionCode(
        db.reglaFidelizacion.create({
          data: ruleData(companyA.id, `no-existe-${suffix}`, name),
        }),
      ),
    ).toBe('P2003');

    expect(await prisma.reglaFidelizacion.count({ where: { nombre: name } })).toBe(0);
  });

  it('RF-P-05: rejected cross-Business create rolls back the valid Regla of the same transaction', async () => {
    const db = scopedPrisma.forCompany(companyA.id);
    const valid = uniqueName('05-OK');
    const invalid = uniqueName('05-BAD');

    expect(
      await rejectionCode(
        db.$transaction(async (tx) => {
          await tx.reglaFidelizacion.create({ data: ruleData(companyA.id, subtypeA.id, valid) });
          await tx.reglaFidelizacion.create({ data: ruleData(companyA.id, subtypeB.id, invalid) });
        }),
      ),
    ).toBe('P2003');

    expect(
      await prisma.reglaFidelizacion.count({ where: { nombre: { in: [valid, invalid] } } }),
    ).toBe(0);
  });

  it('RF-P-06: control — service create() with cross-Business Subtipo keeps rejecting without persistence', async () => {
    const name = uniqueName('06');

    await expect(
      loyalty.create(companyA.id, {
        nombre: name,
        nivelRequerido: 'NUEVO',
        descuentoPorcentaje: 10,
        subtipoId: subtypeB.id,
      }),
    ).rejects.toThrow('Subtipo no encontrado');

    expect(await prisma.reglaFidelizacion.count({ where: { nombre: name } })).toBe(0);
  });

  it('RF-P-07: control — service update() with cross-Business Subtipo keeps rejecting and preserves the relation', async () => {
    const rule = await prisma.reglaFidelizacion.create({
      data: ruleData(companyA.id, subtypeA.id, uniqueName('07-base')),
      select: { id: true },
    });

    await expect(loyalty.update(companyA.id, rule.id, { subtipoId: subtypeB.id })).rejects.toThrow(
      'Subtipo no encontrado',
    );

    const persisted = await prisma.reglaFidelizacion.findUnique({
      where: { id: rule.id },
      select: { subtipoId: true },
    });
    expect(persisted?.subtipoId).toBe(subtypeA.id);
  });
});
