import { PERMISSIONS, ROLE_PERMISSIONS } from './canonical-permissions';
import { AREAS, roleCatalog } from './role-catalog';

describe('role catalog (OR-B4-060 stage B)', () => {
  const listed = AREAS.flatMap((area) => area.permissions.map(([code]) => code));

  it('places every catalogue permission in exactly one area', () => {
    expect([...listed].sort()).toEqual([...PERMISSIONS].sort());
    expect(new Set(listed).size).toBe(listed.length);
  });

  it('uses Borrar only in the areas the Owner approved', () => {
    const withDelete = AREAS.filter((a) => a.permissions.some(([, level]) => level === 'BORRAR'));
    const allowed = ['precios', 'caja', 'equipo', 'clientes', 'pedidos'];
    expect(withDelete.every((a) => allowed.includes(a.id))).toBe(true);
  });

  it('reports exactly the roles that the engine grants each permission', () => {
    for (const area of roleCatalog().areas) {
      for (const p of area.permisos) {
        for (const [rol, perms] of Object.entries(ROLE_PERMISSIONS)) {
          expect(p.roles.includes(rol as never)).toBe(perms.includes(p.codigo));
        }
      }
    }
  });

  it('never shows a role with a platform permission', () => {
    const codes = roleCatalog().areas.flatMap((a) => a.permisos.map((p) => p.codigo as string));
    expect(codes.some((c) => c.startsWith('PLATFORM_'))).toBe(false);
  });
});
