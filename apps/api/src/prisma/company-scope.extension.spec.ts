import { Prisma, PrismaClient } from '@prisma/client';
import {
  companyScopeExtension,
  enforceTenantOnUpdateData,
  GLOBAL_MODELS,
  isUniqueReadOwnedByTenant,
  MODELS_WITH_BUSINESS_ID,
} from './company-scope.extension';

describe('companyScopeExtension tenant model registry', () => {
  it('keeps globally shared RoleTemplate outside tenant-scoped model registries', () => {
    expect(GLOBAL_MODELS).toContain('RoleTemplate');
    expect([...MODELS_WITH_BUSINESS_ID]).not.toContain('RoleTemplate');
  });

  it('includes every Prisma model with a direct tenant identifier', () => {
    const scopedModels = new Set<string>([...MODELS_WITH_BUSINESS_ID]);
    const globalModels = new Set<string>(GLOBAL_MODELS);
    const tenantOwnedModels = Prisma.dmmf.datamodel.models
      .filter(
        (model) =>
          !globalModels.has(model.name) &&
          model.fields.some((field) => field.name === 'empresaId' || field.name === 'businessId'),
      )
      .map((model) => model.name);

    expect(tenantOwnedModels.filter((model) => !scopedModels.has(model))).toEqual([]);
  });

  // Business-id rename (D1 §4.4): a model moves to MODELS_WITH_BUSINESS_ID in the same change
  // that renames its Prisma field, so the extension never filters by a field the model lacks.
  it('lists each model under the tenant field its Prisma model actually has', () => {
    const fields = new Map<string, string[]>(
      Prisma.dmmf.datamodel.models.map((model) => [model.name, model.fields.map((f) => f.name)]),
    );
    const lacking = (names: readonly string[], field: string) =>
      names.filter((name) => !fields.get(name)?.includes(field));
    expect(lacking(MODELS_WITH_BUSINESS_ID, 'businessId')).toEqual([]);
  });
});

describe('companyScopeExtension update ownership', () => {
  it('overrides a caller-supplied businessId in single-record updates', () => {
    expect(
      enforceTenantOnUpdateData(
        { nombre: 'Producto', businessId: 'empresa-b' },
        'businessId',
        'empresa-a',
      ),
    ).toEqual({ nombre: 'Producto', businessId: 'empresa-a' });
  });

  it('overrides a caller-supplied businessId in bulk updates', () => {
    expect(
      enforceTenantOnUpdateData(
        [{ businessId: 'empresa-b' }, { businessId: 'empresa-c' }],
        'businessId',
        'empresa-a',
      ),
    ).toEqual([{ businessId: 'empresa-a' }, { businessId: 'empresa-a' }]);
  });
});

describe('companyScopeExtension unique-read ownership', () => {
  it('rejects a foreign-company record independently of the caller select', async () => {
    const client = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ businessId: 'empresa-b' }),
      },
    };

    await expect(
      isUniqueReadOwnedByTenant(client, 'Usuario', { id: 'usuario-1' }, 'empresa-a'),
    ).resolves.toBe(false);

    expect(client.usuario.findUnique).toHaveBeenCalledWith({
      where: { id: 'usuario-1' },
      select: { businessId: true },
    });
  });

  it('checks businessId models through their own tenant field', async () => {
    const client = {
      cart: {
        findUnique: jest.fn().mockResolvedValue({ businessId: 'empresa-b' }),
      },
    };

    await expect(
      isUniqueReadOwnedByTenant(client, 'Cart', { id: 'cart-1' }, 'empresa-a'),
    ).resolves.toBe(false);

    expect(client.cart.findUnique).toHaveBeenCalledWith({
      where: { id: 'cart-1' },
      select: { businessId: true },
    });
  });

  it('accepts a record owned by the authenticated tenant', async () => {
    const client = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue({ businessId: 'empresa-a' }),
      },
    };

    await expect(
      isUniqueReadOwnedByTenant(client, 'Usuario', { id: 'usuario-1' }, 'empresa-a'),
    ).resolves.toBe(true);
  });

  it('leaves missing records to Prisma so native not-found semantics are preserved', async () => {
    const client = {
      usuario: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
    };

    await expect(
      isUniqueReadOwnedByTenant(client, 'Usuario', { id: 'missing' }, 'empresa-a'),
    ).resolves.toBe(true);
  });
});

describe('companyScopeExtension grouped reads', () => {
  it('groups only the rows of the authenticated tenant, whatever business is asked for', async () => {
    // The second extension answers in place of the database, with what would reach it.
    const db = new PrismaClient()
      .$extends(companyScopeExtension('empresa-a'))
      .$extends({ query: { auditLog: { groupBy: async ({ args }) => args as never } } });
    const reached = (where: Prisma.AuditLogWhereInput) =>
      db.auditLog.groupBy({ by: ['accion'], where }) as unknown as Promise<{ where: unknown }>;
    expect((await reached({})).where).toEqual({ businessId: 'empresa-a' });
    expect((await reached({ businessId: 'empresa-b', accion: 'X' })).where).toEqual({
      businessId: 'empresa-a',
      accion: 'X',
    });
  });
});
