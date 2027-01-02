import * as fs from 'fs';
import * as path from 'path';
import {
  HIGH_SENSITIVITY,
  LEGACY_ROLE_MAP,
  PERMISSIONS,
  PLATFORM_PERMISSIONS,
  ROLE_PERMISSIONS,
  ROLES,
  canonicalRoleFor,
  hasCanonicalPermission,
  holderOf,
  isPermission,
  permissionsForRole,
  permissionsOf,
  roleHasPermission,
  storedRoleAllows,
  type Permission,
} from './canonical-permissions';
import { evaluate } from './authorization-engine';
import { ROLE_TEMPLATES } from './role-templates';

/** Someone with one of the fixed roles and no stored one. */
const fixed = (role: string | null) => ({ role, storedPermissions: null });

// Pins the Role → Permission matrix approved by the Owner (Authorization spec v0.2 §4,
// OR-B4-024). Changing a row must be a deliberate, reviewed change to this test.
describe('canonical authorization model (Authorization spec v0.2)', () => {
  const sorted = (xs: Iterable<string>) => [...xs].sort();

  it('has 60 unique canonical permissions (36 of OR-B4-024 + RETURNS_VIEW, PURCHASES_VIEW of OR-B4-025 + PAYMENTS_CONFIGURE of OR-B4-033 + RETURNS_RECEIVE of OR-B4-035 + PROMOTIONS_MANAGE of OR-B4-046 + DELIVERIES_OWN, COURIER_PAYOUTS of OR-B4-054 + SALES_ADJUST of D-SAL-06 + the CAMPAIGNS_* of D-COL-04 + 7 of SSD-SUC-001 + the SETTLEMENTS_* of D-STL-08, among others)', () => {
    expect(PERMISSIONS).toHaveLength(60);
    expect(new Set(PERMISSIONS).size).toBe(PERMISSIONS.length);
  });

  it('marks only catalogue permissions as high-sensitivity', () => {
    expect(HIGH_SENSITIVITY.every(isPermission)).toBe(true);
  });

  describe('matrix', () => {
    it('gives the Owner every Business permission', () => {
      expect(sorted(permissionsForRole('OWNER'))).toEqual(sorted(PERMISSIONS));
    });

    it('gives the Admin everything except the Brand, the payment account and the whole audit trail (Owner-only)', () => {
      expect(roleHasPermission('ADMIN', 'BRAND_MANAGE')).toBe(false);
      expect(roleHasPermission('ADMIN', 'PAYMENTS_CONFIGURE')).toBe(false);
      // OR-B4-041: the Admin sees only their own audit entries.
      expect(roleHasPermission('ADMIN', 'AUDIT_VIEW_ALL')).toBe(false);
      expect(roleHasPermission('ADMIN', 'AUDIT_VIEW_OWN')).toBe(true);
      // SSD-SUC-001: the Admin sees the branches; the Owner changes them and who works in each.
      expect(roleHasPermission('ADMIN', 'BRANCHES_VIEW')).toBe(true);
      const ownerOnly = [
        'BRAND_MANAGE',
        'PAYMENTS_CONFIGURE',
        'AUDIT_VIEW_ALL',
        'BRANCHES_MANAGE',
        'BRANCH_ACCESS_MANAGE',
      ];
      expect(sorted(permissionsForRole('ADMIN'))).toEqual(
        sorted(PERMISSIONS.filter((p) => !ownerOnly.includes(p))),
      );
    });

    it('lets only the Owner connect the payment account (OR-B4-033)', () => {
      expect(roleHasPermission('OWNER', 'PAYMENTS_CONFIGURE')).toBe(true);
      for (const role of ['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK'] as const) {
        expect(roleHasPermission(role, 'PAYMENTS_CONFIGURE')).toBe(false);
      }
      expect(HIGH_SENSITIVITY).toContain('PAYMENTS_CONFIGURE');
    });

    it('lets the Vendedor confirm orders and register small cash expenses, but not cancel or adjust', () => {
      const vendedor: Permission[] = [
        'ORDER_CONFIRM',
        'CASH_EXPENSE',
        'SALES_CREATE',
        'MESSAGING_USE',
      ];
      const notVendedor: Permission[] = [
        'ORDER_CANCEL',
        'SALES_CANCEL',
        'SALES_ADJUST',
        'REFUNDS_MANAGE',
        'CASH_ADJUST',
        'CASH_WITHDRAW',
        'PRICING_CHANGE',
        'USERS_MANAGE',
        'INVENTORY_ADJUST',
        'BRAND_MANAGE',
      ];
      for (const p of vendedor) expect(roleHasPermission('VENDEDOR', p)).toBe(true);
      for (const p of notVendedor) expect(roleHasPermission('VENDEDOR', p)).toBe(false);
    });

    it('lets the Gestor de Stock manage the catalogue and stock, without prices or sales', () => {
      const gestor: Permission[] = [
        'CATALOG_MANAGE',
        'INVENTORY_MOVE',
        'INVENTORY_ADJUST',
        'PURCHASES_MANAGE',
      ];
      const notGestor: Permission[] = [
        'PRICING_CHANGE',
        'ORDER_CONFIRM',
        'SALES_CREATE',
        'CASH_OPEN',
        'USERS_MANAGE',
      ];
      for (const p of gestor) expect(roleHasPermission('GESTOR_DE_STOCK', p)).toBe(true);
      for (const p of notGestor) expect(roleHasPermission('GESTOR_DE_STOCK', p)).toBe(false);
    });

    it('lets the Gestor de stock move goods between branches, but not approve it (D-SUC-09)', () => {
      for (const step of ['REQUEST', 'DISPATCH', 'RECEIVE'] as const) {
        expect(roleHasPermission('GESTOR_DE_STOCK', `STOCK_TRANSFER_${step}`)).toBe(true);
      }
      expect(roleHasPermission('GESTOR_DE_STOCK', 'STOCK_TRANSFER_APPROVE')).toBe(false);
      expect(roleHasPermission('ADMIN', 'STOCK_TRANSFER_APPROVE')).toBe(true);
      expect(roleHasPermission('VENDEDOR', 'STOCK_TRANSFER_REQUEST')).toBe(false);
    });

    it('lets only the Owner and the Admin create and end offers (OR-B4-046 §4.11)', () => {
      expect(roleHasPermission('OWNER', 'PROMOTIONS_MANAGE')).toBe(true);
      expect(roleHasPermission('ADMIN', 'PROMOTIONS_MANAGE')).toBe(true);
      expect(roleHasPermission('VENDEDOR', 'PROMOTIONS_MANAGE')).toBe(false);
      expect(roleHasPermission('GESTOR_DE_STOCK', 'PROMOTIONS_MANAGE')).toBe(false);
    });

    it('pins the exact rows of the delegated roles', () => {
      expect(ROLE_PERMISSIONS.VENDEDOR).toHaveLength(21);
      expect(ROLE_PERMISSIONS.GESTOR_DE_STOCK).toHaveLength(17);
      expect([...ROLE_PERMISSIONS.REPARTIDOR]).toEqual(['DELIVERIES_OWN', 'AUDIT_VIEW_OWN']);
    });

    it('applies OR-B4-054 (Fase 5): anyone may carry their own deliveries; only Owner and Admin pay couriers', () => {
      for (const role of ROLES) expect(roleHasPermission(role, 'DELIVERIES_OWN')).toBe(true);
      expect(roleHasPermission('OWNER', 'COURIER_PAYOUTS')).toBe(true);
      expect(roleHasPermission('ADMIN', 'COURIER_PAYOUTS')).toBe(true);
      for (const role of ['VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const) {
        expect(roleHasPermission(role, 'COURIER_PAYOUTS')).toBe(false);
      }
      // A courier sees no orders list, customers, sales, cash or catalogue.
      for (const p of [
        'ORDERS_VIEW',
        'CUSTOMERS_VIEW',
        'SALES_VIEW',
        'CASH_VIEW',
        'CATALOG_VIEW',
      ] as const) {
        expect(roleHasPermission('REPARTIDOR', p)).toBe(false);
      }
    });

    it('applies OR-B4-025: read access to returns and purchases', () => {
      expect(roleHasPermission('VENDEDOR', 'RETURNS_VIEW')).toBe(true);
      expect(roleHasPermission('VENDEDOR', 'PURCHASES_VIEW')).toBe(false);
      expect(roleHasPermission('GESTOR_DE_STOCK', 'RETURNS_VIEW')).toBe(true);
      // OR-B4-035 rule 11: the Gestor receives and inspects returns; money stays with Owner/Admin.
      expect(roleHasPermission('GESTOR_DE_STOCK', 'RETURNS_RECEIVE')).toBe(true);
      expect(roleHasPermission('GESTOR_DE_STOCK', 'REFUNDS_MANAGE')).toBe(false);
      expect(roleHasPermission('GESTOR_DE_STOCK', 'PAYMENTS_REFUND')).toBe(false);
      expect(roleHasPermission('VENDEDOR', 'RETURNS_RECEIVE')).toBe(false);
      expect(roleHasPermission('ADMIN', 'RETURNS_RECEIVE')).toBe(true);
      expect(roleHasPermission('GESTOR_DE_STOCK', 'PURCHASES_VIEW')).toBe(true);
      expect(roleHasPermission('ADMIN', 'RETURNS_VIEW')).toBe(true);
      expect(roleHasPermission('ADMIN', 'PURCHASES_VIEW')).toBe(true);
    });

    it('only grants catalogue permissions and never a platform permission', () => {
      for (const role of ROLES) {
        for (const p of ROLE_PERMISSIONS[role]) {
          expect(isPermission(p)).toBe(true);
          expect((PLATFORM_PERMISSIONS as readonly string[]).includes(p)).toBe(false);
        }
      }
    });
  });

  // OR-B4-025: endpoint declarations decided by the Owner.
  describe('Owner-decided endpoint policies (OR-B4-025)', () => {
    const read = (file: string) => fs.readFileSync(path.join(process.cwd(), 'src', file), 'utf8');

    it('creating a product requires PRICING_CHANGE: the Gestor de Stock cannot set the first price', () => {
      expect(read('catalog/catalog.controller.ts')).toMatch(
        /@CanonicalPermission\(\['CATALOG_MANAGE', 'PRICING_CHANGE'\]\)\s*@Post\(\)/,
      );
    });

    it('reading returns and purchases uses the new view permissions', () => {
      const returns = read('devoluciones/devoluciones.controller.ts');
      const purchases = read('purchases/purchases.controller.ts');
      // list, detail and (OR-B4-035 rule 4) the return window: every read is RETURNS_VIEW.
      expect(returns.match(/@CanonicalPermission\('RETURNS_VIEW'\)\s*@Get\(/g)).toHaveLength(3);
      expect(returns.match(/@Get\(/g)).toHaveLength(3);
      expect(purchases.match(/@CanonicalPermission\('PURCHASES_VIEW'\)\s*@Get\(/g)).toHaveLength(5);
      expect(purchases).not.toMatch(/@CanonicalPermission\('PURCHASES_MANAGE'\)\s*@Get\(/);
    });
  });

  describe('legacy roles (OR-B4-006)', () => {
    it('answers service-level permission checks by legacy role (OR-B4-027)', () => {
      expect(hasCanonicalPermission(fixed('OWNER'), 'MESSAGING_MANAGE')).toBe(true);
      expect(hasCanonicalPermission(fixed('ADMIN'), 'MESSAGING_MANAGE')).toBe(true);
      expect(hasCanonicalPermission(fixed('ADMIN'), 'BRAND_MANAGE')).toBe(false);
      expect(hasCanonicalPermission(fixed('VENDEDOR'), 'USERS_MANAGE')).toBe(false);
      expect(hasCanonicalPermission(fixed('ASISTENTE_LOCAL'), 'SALES_CREATE')).toBe(true);
      expect(hasCanonicalPermission(fixed('PROVEEDOR'), 'CATALOG_VIEW')).toBe(false);
      expect(hasCanonicalPermission(fixed(null), 'CATALOG_VIEW')).toBe(false);
      expect(hasCanonicalPermission(fixed('SUPERUSER'), 'CATALOG_VIEW')).toBe(false);
    });

    it('maps the canonical roles to themselves (OR-B4-027)', () => {
      for (const role of ROLES) expect(canonicalRoleFor(role)).toBe(role);
    });

    it('still resolves the removed ASISTENTE_LOCAL and PROVEEDOR of old sessions (OR-B4-080; REPARTIDOR is a role, OR-B4-054)', () => {
      expect(canonicalRoleFor('OWNER')).toBe('OWNER');
      expect(canonicalRoleFor('ASISTENTE_LOCAL')).toBe('VENDEDOR');
      expect(canonicalRoleFor('PROVEEDOR')).toBeNull();
      expect(canonicalRoleFor('REPARTIDOR')).toBe('REPARTIDOR');
      expect(canonicalRoleFor('UNKNOWN')).toBeUndefined();
    });

    it('has exactly the canonical roles in RolUsuario (D-IAM-06, OR-B4-080)', () => {
      const schema = fs.readFileSync(path.join(process.cwd(), 'prisma', 'schema.prisma'), 'utf8');
      const enumBody = /enum RolUsuario \{([^}]*)\}/.exec(schema)?.[1] ?? '';
      const values = enumBody
        .split('\n')
        .map((line) => line.replace(/\/\/.*$/, '').trim())
        .filter(Boolean);
      expect(values.length).toBeGreaterThan(0);
      expect(sorted(values)).toEqual(sorted([...ROLES]));
      for (const value of values) expect(LEGACY_ROLE_MAP[value]).toBe(value);
    });
  });

  describe('retired legacy decorators (#161 stage 5)', () => {
    // The single engine decides from @CanonicalPermission alone. A legacy decorator coming back
    // would look like authorization but restrict nothing: it fails here.
    it('no source file uses @RequirePermission or @Authorize any more', () => {
      const root = path.join(process.cwd(), 'src');
      const found: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
            const source = fs.readFileSync(full, 'utf8');
            if (/@(?:RequirePermission|Authorize)\(/.test(source)) found.push(full);
          }
        }
      };
      walk(root);
      expect(found).toEqual([]);
    });
  });
});

describe('stored roles decide for whoever holds one (OR-B4-084)', () => {
  const cajero = ROLE_TEMPLATES.find((t) => t.codigo === 'CAJERO');
  const row = (over: object = {}) => ({
    rol: 'VENDEDOR',
    rolNegocioId: 'rol-1',
    RolNegocio: { activo: true, Permisos: cajero.permisos.map((permiso) => ({ permiso })) },
    ...over,
  });

  it('decides with its own permissions, never with its base role', () => {
    const holder = holderOf(row());
    expect([...permissionsOf(holder)].sort()).toEqual([...cajero.permisos].sort());
    expect(hasCanonicalPermission(fixed('VENDEDOR'), 'ORDERS_VIEW')).toBe(true);
    expect(hasCanonicalPermission(holder, 'ORDERS_VIEW')).toBe(false);
  });

  it('holds nothing when the role was removed, is empty or could not be read', () => {
    for (const RolNegocio of [
      { activo: false, Permisos: [{ permiso: 'SALES_CREATE' }] },
      { activo: true, Permisos: [] },
      null,
    ]) {
      expect(permissionsOf(holderOf(row({ RolNegocio })))).toEqual([]);
    }
  });

  it('without a stored role the fixed matrix decides, as before', () => {
    for (const role of ROLES) {
      const holder = holderOf({ role, rolNegocioId: null, RolNegocio: null, Perfiles: [] });
      expect(permissionsOf(holder)).toEqual(
        PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].includes(p)),
      );
    }
  });

  describe('with profiles added to the main role (OR-B4-088 D-PRO-03)', () => {
    const added = (codigo: string, permisos: string[], over = {}) => ({
      hasta: null as Date | null,
      Rol: { codigo, activo: true, Permisos: permisos.map((permiso) => ({ permiso })) },
      ...over,
    });
    const seller = (...Perfiles: ReturnType<typeof added>[]) =>
      holderOf({ role: 'VENDEDOR', rolNegocioId: null, RolNegocio: null, Perfiles });

    it('the permissions add up, over a fixed role and over a stored one', () => {
      const withReports = seller(added('X', ['REPORTS_VIEW']));
      expect(permissionsOf(withReports)).toEqual(
        PERMISSIONS.filter((p) => p === 'REPORTS_VIEW' || ROLE_PERMISSIONS.VENDEDOR.includes(p)),
      );
      const stored = holderOf(row({ Perfiles: [added('X', ['REPORTS_VIEW'])] }));
      expect([...permissionsOf(stored)].sort()).toEqual(
        [...new Set([...cajero.permisos, 'REPORTS_VIEW'])].sort(),
      );
    });

    it('an added fixed role gives what the matrix says, whatever its row holds', () => {
      const holder = seller(added('GESTOR_DE_STOCK', ['PAYMENTS_CONFIGURE']));
      expect(hasCanonicalPermission(holder, 'PURCHASES_MANAGE')).toBe(true);
      expect(hasCanonicalPermission(holder, 'PAYMENTS_CONFIGURE')).toBe(false);
    });

    it('one that expired or was removed adds nothing', () => {
      const past = added('X', ['REPORTS_VIEW'], { hasta: new Date(Date.now() - 1000) });
      const later = added('X', ['REPORTS_VIEW'], { hasta: new Date(Date.now() + 60_000) });
      const removed = added('X', ['REPORTS_VIEW']);
      removed.Rol.activo = false;
      expect(hasCanonicalPermission(seller(past), 'REPORTS_VIEW')).toBe(false);
      expect(hasCanonicalPermission(seller(removed), 'REPORTS_VIEW')).toBe(false);
      expect(hasCanonicalPermission(seller(later), 'REPORTS_VIEW')).toBe(true);
      // And the main role is what it was.
      expect(hasCanonicalPermission(seller(past), 'SALES_CREATE')).toBe(true);
    });

    it('a removed main role still holds nothing by itself, only what was added', () => {
      const RolNegocio = { activo: false, Permisos: [{ permiso: 'SALES_CREATE' }] };
      const holder = holderOf(row({ RolNegocio, Perfiles: [added('X', ['REPORTS_VIEW'])] }));
      expect(permissionsOf(holder)).toEqual(['REPORTS_VIEW']);
    });

    it('carries deliveries when an added profile does', () => {
      expect(storedRoleAllows(row(), 'DELIVERIES_OWN')).toBe(false);
      const both = row({ Perfiles: [added('REPARTIDOR', [])] });
      expect(storedRoleAllows(both, 'DELIVERIES_OWN')).toBe(true);
    });
  });

  it('a stored role receives chats and deliveries only when it holds them', () => {
    expect(storedRoleAllows(row(), 'DELIVERIES_OWN')).toBe(false);
    expect(
      storedRoleAllows({ rolNegocioId: null, RolNegocio: null, Perfiles: [] }, 'DELIVERIES_OWN'),
    ).toBe(true);
  });

  it('the route engine decides the same way', () => {
    const ask = (storedPermissions: string[] | null) =>
      evaluate({
        legacyRole: 'VENDEDOR',
        storedPermissions,
        active: true,
        declared: 'ORDERS_VIEW',
      }).decision;
    expect(ask(null)).toBe('ALLOW');
    expect(ask(['SALES_CREATE'])).toBe('DENY');
    expect(ask([])).toBe('DENY');
    expect(ask(['ORDERS_VIEW'])).toBe('ALLOW');
  });
});
