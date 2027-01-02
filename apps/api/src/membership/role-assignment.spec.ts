import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { profileOf } from '../authorization/role-library';
import { resolveGrant, type RoleRow, type RoleSource } from './role-assignment';

/** OR-B4-087 — giving a ready-made profile creates its row only when it can be given. */
describe('resolveGrant with a ready-made profile', () => {
  const owner = { role: 'OWNER', storedPermissions: null, asignaRoles: false };
  const admin = { role: 'ADMIN', storedPermissions: null, asignaRoles: true };
  const rowOf = (codigo: string, over: Partial<RoleRow> = {}): RoleRow => {
    const p = profileOf(codigo);
    return {
      id: `row-${codigo}`,
      codigo,
      nombre: p.nombre,
      descripcion: p.descripcion,
      base: p.base,
      plantilla: true,
      fijo: false,
      activo: true,
      Permisos: p.permisos.map((permiso) => ({ permiso })),
      ...over,
    };
  };
  const source = (plan: 'NEGOCIO' | 'CADENA', existing: RoleRow | null = null) => ({
    plan: jest.fn(async () => plan),
    byId: jest.fn(async () => existing),
    byCode: jest.fn(async () => existing),
    create: jest.fn(async (p: { codigo: string }) => rowOf(p.codigo)),
  });
  const give = (granter: typeof owner, perfil: string, from: RoleSource) =>
    resolveGrant(granter, { perfil }, from);

  it('creates the row the first time and uses it afterwards', async () => {
    const first = source('CADENA');
    await expect(give(owner, 'GESTOR_DE_PRECIOS', first)).resolves.toEqual({
      role: 'GESTOR_DE_STOCK',
      rolNegocioId: 'row-GESTOR_DE_PRECIOS',
      nombre: 'Gestor de precios',
      permisos: ['CATALOG_VIEW', 'PRICING_CHANGE', 'PROMOTIONS_MANAGE', 'AUDIT_VIEW_OWN'],
    });
    expect(first.create).toHaveBeenCalledTimes(1);
    const later = source('CADENA', rowOf('GESTOR_DE_PRECIOS'));
    await give(owner, 'GESTOR_DE_PRECIOS', later);
    expect(later.create).not.toHaveBeenCalled();
  });

  it('refuses it outside the plan, used before or not, creating nothing', async () => {
    for (const existing of [null, rowOf('GESTOR_DE_PRECIOS')]) {
      const from = source('NEGOCIO', existing);
      await expect(give(owner, 'GESTOR_DE_PRECIOS', from)).rejects.toThrow(/plan Cadena/);
      expect(from.create).not.toHaveBeenCalled();
    }
    const byId = source('NEGOCIO', rowOf('GESTOR_DE_PRECIOS'));
    await expect(resolveGrant(owner, { rolNegocioId: 'x' }, byId)).rejects.toThrow(/plan Cadena/);
  });

  it('an Admin never gives the auditor, who sees more than they do', async () => {
    const from = source('CADENA');
    await expect(give(admin, 'AUDITOR_INTERNO', from)).rejects.toBeInstanceOf(ForbiddenException);
    expect(from.create).not.toHaveBeenCalled();
    await expect(give(admin, 'GESTOR_DE_PRECIOS', from)).resolves.toBeTruthy();
  });

  it('refuses a removed one, an unknown code and two choices at once', async () => {
    const removed = source('CADENA', rowOf('GESTOR_DE_PRECIOS', { activo: false }));
    await expect(give(owner, 'GESTOR_DE_PRECIOS', removed)).rejects.toThrow(/no se puede/);
    const from = source('CADENA');
    await expect(give(owner, 'JEFE', from)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      resolveGrant(owner, { rol: 'VENDEDOR', perfil: 'GESTOR_DE_PRECIOS' }, from),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
