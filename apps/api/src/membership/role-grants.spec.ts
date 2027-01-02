import { ROLE_TEMPLATES } from '../authorization/role-templates';
import { grantRefusal, grantableRoles, storedGrantRefusal } from './role-grants';

const owner = { role: 'OWNER', storedPermissions: null, asignaRoles: false };

describe('who gives a role (OR-B4-060 C2)', () => {
  const all = ['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'];

  it("the Owner gives any of today's roles, never Owner", () => {
    expect(
      grantableRoles({ role: 'OWNER', storedPermissions: null, asignaRoles: false }, all),
    ).toEqual(all);
    expect(
      grantRefusal({ role: 'OWNER', storedPermissions: null, asignaRoles: false }, 'OWNER'),
    ).not.toBeNull();
  });

  it('an Admin gives nothing until the Owner lets them, then only lesser roles', () => {
    expect(
      grantableRoles({ role: 'ADMIN', storedPermissions: null, asignaRoles: false }, all),
    ).toEqual([]);
    expect(
      grantableRoles({ role: 'ADMIN', storedPermissions: null, asignaRoles: true }, all),
    ).toEqual(['VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR']);
  });

  it('nobody else gives roles, even with the flag', () => {
    for (const role of ['VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR', 'ASISTENTE_LOCAL', '']) {
      expect(grantableRoles({ role, storedPermissions: null, asignaRoles: true }, all)).toEqual([]);
    }
  });

  it('a name that is not a role is refused', () => {
    expect(grantRefusal(owner, 'CAJERO')).toMatch(/no existe/);
  });
});

describe('who gives a role stored for the Business (OR-B4-084)', () => {
  const template = (codigo: string) => {
    const t = ROLE_TEMPLATES.find((x) => x.codigo === codigo);
    return { ...t, activo: true };
  };
  const NEW = ['ENCARGADO_LOCAL', 'CAJERO', 'GERENTE_COMPRAS'];
  const admin = { role: 'ADMIN', storedPermissions: null, asignaRoles: true };

  it('the Owner, and an Admin they let assign, give the 3 new templates', () => {
    for (const codigo of NEW) {
      expect(storedGrantRefusal(owner, template(codigo))).toBeNull();
      expect(storedGrantRefusal(admin, template(codigo))).toBeNull();
      expect(storedGrantRefusal({ ...admin, asignaRoles: false }, template(codigo))).not.toBeNull();
      expect(storedGrantRefusal({ ...admin, role: 'VENDEDOR' }, template(codigo))).not.toBeNull();
    }
  });

  it("never the Owner's, a removed one, nor one the fixed matrix still decides", () => {
    for (const codigo of ['OWNER', 'ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR']) {
      expect(storedGrantRefusal(owner, template(codigo))).not.toBeNull();
    }
    expect(storedGrantRefusal(owner, { ...template('CAJERO'), activo: false })).not.toBeNull();
  });

  it('an Admin never gives more than they hold, nor managing the team', () => {
    const designed = (permisos: string[], base = 'VENDEDOR') => ({
      codigo: 'A_MEDIDA',
      base,
      fijo: false,
      activo: true,
      permisos,
    });
    expect(storedGrantRefusal(admin, designed(['SALES_VIEW']))).toBeNull();
    for (const role of [
      designed(['PAYMENTS_CONFIGURE']),
      designed(['USERS_MANAGE']),
      designed(['SALES_VIEW'], 'ADMIN'),
    ]) {
      expect(storedGrantRefusal(admin, role)).not.toBeNull();
      expect(storedGrantRefusal(owner, role)).toBeNull();
    }
    // An Admin whose own stored role is smaller gives only what fits in it, by name too.
    const small = { ...admin, storedPermissions: ['USERS_MANAGE', 'SALES_VIEW'] };
    expect(storedGrantRefusal(small, designed(['SALES_VIEW']))).toBeNull();
    expect(storedGrantRefusal(small, designed(['CASH_OPEN']))).not.toBeNull();
    expect(grantRefusal(small, 'VENDEDOR')).not.toBeNull();
  });
});
