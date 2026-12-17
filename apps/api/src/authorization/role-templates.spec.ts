import { PERMISSIONS, ROLE_PERMISSIONS, ROLES, type Permission } from './canonical-permissions';
import { ROLE_TEMPLATES } from './role-templates';
import { BusinessRolesShadow, businessRolesShadowEnabled } from './business-roles';
import { evaluate } from './authorization-engine';

describe('role templates (OR-B4-060 stage C)', () => {
  it('has the 8 templates, with unique codes', () => {
    expect(ROLE_TEMPLATES).toHaveLength(8);
    expect(new Set(ROLE_TEMPLATES.map((t) => t.codigo)).size).toBe(8);
  });

  it('copies the current matrix exactly for the 5 existing roles (so the shadow finds nothing)', () => {
    for (const role of ROLES) {
      const template = ROLE_TEMPLATES.find((t) => t.codigo === role);
      expect([...(template?.permisos ?? [])].sort()).toEqual([...ROLE_PERMISSIONS[role]].sort());
    }
  });

  it('uses only catalogue permissions, never platform ones, and only the Owner is fixed', () => {
    for (const t of ROLE_TEMPLATES) {
      expect(t.permisos.every((p) => (PERMISSIONS as readonly string[]).includes(p))).toBe(true);
      expect(t.permisos.some((p) => p.startsWith('PLATFORM_'))).toBe(false);
      expect(t.fijo).toBe(t.codigo === 'OWNER');
    }
  });

  it('keeps the approved limits of the new templates', () => {
    const of = (codigo: string) =>
      new Set(ROLE_TEMPLATES.find((t) => t.codigo === codigo)?.permisos);
    const cajero = of('CAJERO');
    for (const p of [
      'SALES_CANCEL',
      'REFUNDS_MANAGE',
      'PRICING_CHANGE',
      'CASH_WITHDRAW',
      'USERS_VIEW',
    ]) {
      expect(cajero.has(p as Permission)).toBe(false);
    }
    const encargado = of('ENCARGADO_LOCAL');
    for (const p of ['PRICING_CHANGE', 'PAYMENTS_CONFIGURE', 'USERS_MANAGE', 'BRAND_MANAGE']) {
      expect(encargado.has(p as Permission)).toBe(false);
    }
    // D-CASH-03 (Owner, 2026-12-15): the Encargado authorizes cash count differences; a Cajero does not.
    expect(encargado.has('CASH_ADJUST')).toBe(true);
    expect(cajero.has('CASH_ADJUST')).toBe(false);
    // D-SAL-06 (Owner, 2026-12-16): the Encargado authorizes discounts over the cap; a Cajero does not.
    expect(encargado.has('SALES_ADJUST')).toBe(true);
    expect(cajero.has('SALES_ADJUST')).toBe(false);
    const compras = of('GERENTE_COMPRAS');
    for (const p of ['SALES_CREATE', 'CASH_OPEN', 'PRICING_CHANGE', 'INVENTORY_ADJUST']) {
      expect(compras.has(p as Permission)).toBe(false);
    }
  });
});

describe('business roles shadow (OR-B4-060 stage C1)', () => {
  const rowsFor = (perms: Record<string, string[]>) =>
    Object.entries(perms).map(([codigo, list]) => ({
      codigo,
      Permisos: list.map((permiso) => ({ permiso })),
    }));
  const shadowWith = (perms: Record<string, string[]>) => {
    const findMany = jest.fn(async () => rowsFor(perms));
    const factory = { forCompany: () => ({ rolNegocio: { findMany } }) };
    return { shadow: new BusinessRolesShadow(factory as never), findMany };
  };
  const evaluation = (role: string, code: string) =>
    evaluate({ code, legacyRole: role, active: true, declared: code as Permission });

  it('finds no difference when the rows match the matrix', async () => {
    const { shadow } = shadowWith({ VENDEDOR: [...ROLE_PERMISSIONS.VENDEDOR] });
    for (const code of PERMISSIONS) {
      const result = await shadow.compare({
        businessId: 'b-1',
        legacyRole: 'VENDEDOR',
        principalId: 'u-1',
        evaluation: evaluation('VENDEDOR', code),
      });
      expect(result).toBeNull();
    }
  });

  it('logs a difference when a row grants or lacks what the matrix decides', async () => {
    const { shadow } = shadowWith({ VENDEDOR: ['SALES_CREATE', 'PRICING_CHANGE'] });
    const lacks = await shadow.compare({
      businessId: 'b-1',
      legacyRole: 'VENDEDOR',
      principalId: 'u-1',
      evaluation: evaluation('VENDEDOR', 'CASH_OPEN'),
    });
    expect(lacks).toMatchObject({ current: 'ALLOW', business: 'DENY', role: 'VENDEDOR' });
    const grants = await shadow.compare({
      businessId: 'b-1',
      legacyRole: 'VENDEDOR',
      principalId: 'u-1',
      evaluation: evaluation('VENDEDOR', 'PRICING_CHANGE'),
    });
    expect(grants).toMatchObject({ current: 'DENY', business: 'ALLOW' });
  });

  it('reports a Business without role rows, and caches the rows per Business', async () => {
    const { shadow, findMany } = shadowWith({});
    const input = {
      businessId: 'b-2',
      legacyRole: 'ADMIN',
      principalId: 'u-2',
      evaluation: evaluation('ADMIN', 'SALES_VIEW'),
    };
    expect(await shadow.compare(input)).toMatchObject({ business: 'NO_ROLE_ROWS' });
    await shadow.compare(input);
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('ignores decisions that do not depend on the role (inactive, customer, platform)', async () => {
    const { shadow, findMany } = shadowWith({});
    const inactive = evaluate({ code: 'SALES_VIEW', legacyRole: 'ADMIN', active: false });
    expect(
      await shadow.compare({
        businessId: 'b',
        legacyRole: 'ADMIN',
        principalId: 'u',
        evaluation: inactive,
      }),
    ).toBeNull();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('can be switched off without a deploy', () => {
    expect(businessRolesShadowEnabled({})).toBe(true);
    expect(businessRolesShadowEnabled({ BUSINESS_ROLES_SHADOW: 'off' })).toBe(false);
  });
});
