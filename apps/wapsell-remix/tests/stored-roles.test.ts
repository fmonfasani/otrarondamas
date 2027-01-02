import { describe, expect, it } from 'vitest';
import { navGroups, navItems } from '~/components/panel/AppShell';
import { orderAbilities } from '~/utils/orders';
import { canVoidSales } from '~/utils/sales';
import { roleName } from '~/utils/viewer';
import { profilesByFamily, withStoredRoles, type RoleCatalog } from '~/utils/roles';
import {
  ROLE_LABELS,
  currentChoice,
  invitationRoleLabel,
  memberRoleLabel,
  roleChoice,
  roleGroups,
  storedRoleOptions,
  type TeamMember,
} from '~/utils/team';

/** OR-B4-084 — someone with a role stored for the Business sees what its permissions open. */
const cajero = {
  rol: 'VENDEDOR',
  rolNegocio: { id: 'r1', nombre: 'Cajero' },
  permisosRol: ['CATALOG_VIEW', 'CUSTOMERS_VIEW', 'SALES_VIEW', 'SALES_CREATE', 'CASH_VIEW', 'CASH_OPEN', 'CASH_CLOSE', 'PAYMENTS_VIEW', 'AUDIT_VIEW_OWN'],
};

describe('stored roles in the panel', () => {
  it('builds the menu from the permissions, not from the base role', () => {
    const paths = navItems('es', cajero).map((t) => t.to);
    expect(paths).toEqual(expect.arrayContaining(['/panel/ventas', '/panel/caja', '/panel/clientes', '/panel/mi-legajo']));
    for (const closed of ['/panel/pedidos', '/panel/mensajes', '/panel/clientes/cuenta-corriente', '/panel/equipo', '/panel/ajustes', '/panel/reportes/rentabilidad']) {
      expect(paths).not.toContain(closed);
    }
  });

  it('a removed role, which holds nothing, opens no screen that asks for a permission', () => {
    const groups = navGroups('es', { ...cajero, permisosRol: [] });
    expect(groups.flatMap((g) => g.tabs).filter((t) => t.permission || t.roles)).toEqual([]);
  });

  it('a role that only delivers gets its deliveries', () => {
    const keys = navGroups('es', { ...cajero, permisosRol: ['DELIVERIES_OWN'] }).map((g) => g.key);
    expect(keys).toContain('entregas');
  });

  it('every screen for only some roles says what it asks, except the Owner-only ones', () => {
    const silent = navItems('es').filter((t) => t.roles && !t.permission).map((t) => t.to);
    expect(silent.sort()).toEqual(['/panel/ajustes', '/panel/pedidos-wapsell', '/panel/reportes/ingresos-y-gastos', '/panel/reportes/rentabilidad']);
  });

  it('the actions follow the permissions; the fixed roles stay as they were', () => {
    expect(orderAbilities(cajero)).toEqual({ confirm: false, cancel: false, fulfill: false });
    expect(orderAbilities({ rol: 'VENDEDOR', rolNegocio: null })).toEqual(orderAbilities('VENDEDOR'));
    expect(canVoidSales(cajero)).toBe(false);
    expect(canVoidSales({ ...cajero, permisosRol: ['SALES_CANCEL'] })).toBe(true);
  });

  it('names the role as the business knows it', () => {
    expect(roleName(cajero, ROLE_LABELS)).toBe('Cajero');
    expect(roleName({ rol: 'VENDEDOR' }, ROLE_LABELS)).toBe('Vendedor');
  });
});

/** OR-B4-087 — a ready-made profile the business has not used yet. */
const analyst = {
  id: null,
  codigo: 'ANALISTA_DE_NEGOCIO',
  nombre: 'Analista de negocio',
  descripcion: 'Mira reportes.',
  familia: 'Análisis',
  permisos: ['REPORTS_VIEW'],
};

describe('giving a stored role', () => {
  it('gives a profile by its code until the business has it, and groups them by area', () => {
    const cashier = { id: 'r1', codigo: 'CAJERO', nombre: 'Cajero', permisos: [] };
    const options = storedRoleOptions([cashier, analyst, { ...analyst, id: 'r2', codigo: 'OTRO' }]);
    expect(roleChoice(options[1].value)).toEqual({ perfil: 'ANALISTA_DE_NEGOCIO' });
    expect(roleChoice(options[2].value)).toEqual({ rolNegocioId: 'r2' });
    expect(roleChoice('perfil:')).toBeNull();
    expect(options[1].help).toBe('Mira reportes.');
    const { plain, groups } = roleGroups(options);
    expect(plain.map((o) => o.label)).toEqual(['Cajero']);
    expect(groups.map((g) => [g.familia, g.options.length])).toEqual([['Análisis', 2]]);
  });

  const member = { role: 'VENDEDOR', rolNegocio: { id: 'r1', nombre: 'Cajero' } } as TeamMember;

  it('turns the choice into what the API takes', () => {
    const [option] = storedRoleOptions([{ id: 'r1', codigo: 'CAJERO', nombre: 'Cajero', permisos: [] }]);
    expect(roleChoice(option.value)).toEqual({ rolNegocioId: 'r1' });
    expect(roleChoice('VENDEDOR')).toEqual({ rol: 'VENDEDOR' });
    for (const bad of ['', 'OWNER', 'rol:', 'CAJERO']) expect(roleChoice(bad)).toBeNull();
    expect(currentChoice(member)).toBe(option.value);
  });

  it('shows the stored name in the team and in the invitations', () => {
    expect(memberRoleLabel(member)).toBe('Cajero');
    expect(invitationRoleLabel({ rol: 'VENDEDOR', RolNegocio: { id: 'r1', nombre: 'Cajero' } })).toBe('Cajero');
  });

  it('adds the stored roles as columns of «Roles y permisos»', () => {
    const catalog = {
      niveles: ['LEER'],
      roles: [{ rol: 'OWNER', nombre: 'Owner', fijo: true }],
      proximasPlantillas: [],
      areas: [{ id: 'caja', nombre: 'Caja', permisos: [{ codigo: 'CASH_VIEW', nivel: 'LEER', nombre: 'Ver', sensible: false, roles: ['OWNER'] }] }],
      total: 1,
    } as RoleCatalog;
    const merged = withStoredRoles(catalog, [
      { id: 'r1', codigo: 'CAJERO', nombre: 'Cajero', permisos: ['CASH_VIEW'] },
      analyst,
    ]);
    expect(merged.roles.map((r) => r.nombre)).toEqual(['Owner', 'Cajero']);
    expect(merged.areas[0].permisos[0].roles).toEqual(['OWNER', 'r1']);
    // The ready-made profiles are not columns: they are listed apart, in words.
    expect(profilesByFamily(catalog, [{ ...analyst, permisos: ['CASH_VIEW'] }])).toEqual([
      {
        familia: 'Análisis',
        perfiles: [
          {
            codigo: 'ANALISTA_DE_NEGOCIO',
            nombre: 'Analista de negocio',
            descripcion: 'Mira reportes.',
            areas: [{ nombre: 'Caja', permisos: ['Ver'] }],
          },
        ],
      },
    ]);
  });
});
