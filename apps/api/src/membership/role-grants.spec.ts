import { grantRefusal, grantableRoles } from './role-grants';

describe('who gives a role (OR-B4-060 C2)', () => {
  const all = ['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'];

  it("the Owner gives any of today's roles, never Owner", () => {
    expect(grantableRoles({ role: 'OWNER', asignaRoles: false }, all)).toEqual(all);
    expect(grantRefusal({ role: 'OWNER', asignaRoles: false }, 'OWNER')).not.toBeNull();
  });

  it('an Admin gives nothing until the Owner lets them, then only lesser roles', () => {
    expect(grantableRoles({ role: 'ADMIN', asignaRoles: false }, all)).toEqual([]);
    expect(grantableRoles({ role: 'ADMIN', asignaRoles: true }, all)).toEqual([
      'VENDEDOR',
      'GESTOR_DE_STOCK',
      'REPARTIDOR',
    ]);
  });

  it('nobody else gives roles, even with the flag', () => {
    for (const role of ['VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR', 'ASISTENTE_LOCAL', '']) {
      expect(grantableRoles({ role, asignaRoles: true }, all)).toEqual([]);
    }
  });

  it('never the 3 new templates before the switch-on', () => {
    for (const role of ['CAJERO', 'ENCARGADO_LOCAL', 'GERENTE_COMPRAS']) {
      expect(grantRefusal({ role: 'ADMIN', asignaRoles: true }, role)).not.toBeNull();
      expect(grantRefusal({ role: 'OWNER', asignaRoles: false }, role)).toMatch(/encendido/);
    }
  });
});
