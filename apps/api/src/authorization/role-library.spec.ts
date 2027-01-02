import { HIGH_SENSITIVITY, PERMISSIONS, type Permission } from './canonical-permissions';
import { FAMILIES, ROLE_LIBRARY, planOffers, profileOf } from './role-library';
import { ROLE_TEMPLATES } from './role-templates';

// Pins the ready-made profiles of 05b §3 (OR-B4-087): changing one is a reviewed change here.
describe('ready-made profiles (OR-B4-087)', () => {
  const of = (codigo: string) => new Set<string>(profileOf(codigo)?.permisos);

  it('are the 21 that today’s permissions allow, apart from the 8 templates', () => {
    expect(ROLE_LIBRARY).toHaveLength(21);
    const codes = [...ROLE_TEMPLATES, ...ROLE_LIBRARY].map((p) => p.codigo);
    expect(new Set(codes).size).toBe(29);
    for (const family of FAMILIES)
      expect(ROLE_LIBRARY.some((p) => p.familia === family)).toBe(true);
  });

  it('hold only catalogue permissions, without repeats, and never the Owner’s own', () => {
    for (const p of ROLE_LIBRARY) {
      expect(p.permisos.every((x) => (PERMISSIONS as readonly string[]).includes(x))).toBe(true);
      expect(new Set(p.permisos).size).toBe(p.permisos.length);
      expect(p.permisos).toContain('AUDIT_VIEW_OWN');
      for (const own of ['USERS_MANAGE', 'PAYMENTS_CONFIGURE', 'BRAND_MANAGE'] as Permission[]) {
        expect(p.permisos).not.toContain(own);
      }
      expect(p.fijo).toBe(false);
      expect(p.descripcion.length).toBeGreaterThan(10);
    }
  });

  it('those that only look cannot change anything', () => {
    for (const codigo of [
      'AUDITOR_INTERNO',
      'ANALISTA_DE_NEGOCIO',
      'ANALISTA_DE_INVENTARIO',
      'ADMINISTRADOR_DE_REPORTES',
      'CONTADOR_EXTERNO',
    ]) {
      for (const p of of(codigo)) expect(p).toMatch(/_VIEW(_OWN|_ALL)?$/);
    }
    // Only the auditor sees what the whole team did.
    const all = ROLE_LIBRARY.filter((p) => p.permisos.includes('AUDIT_VIEW_ALL'));
    expect(all.map((p) => p.codigo)).toEqual(['AUDITOR_INTERNO']);
  });

  it('keep the limits their descriptions promise', () => {
    const sensitive = (codigo: string) => HIGH_SENSITIVITY.filter((p) => of(codigo).has(p));
    expect(sensitive('GESTOR_DE_CATALOGO')).toEqual([]);
    expect(sensitive('PREPARADOR_DE_PEDIDOS')).toEqual([]);
    expect(sensitive('AGENTE_DE_MENSAJERIA')).toEqual([]);
    expect(sensitive('ATENCION_AL_CLIENTE')).toEqual([]);
    expect(sensitive('GESTOR_DE_PRECIOS')).toEqual(['PRICING_CHANGE']);
    expect(of('ADMINISTRADOR_DE_CAJA').has('SALES_CREATE')).toBe(false);
    expect(sensitive('CONTADOR_EXTERNO')).toEqual([]);
    // Giving money back and adding to a debt stay in different hands.
    expect(of('ENCARGADO_DE_DEVOLUCIONES').has('RECEIVABLES_MANAGE')).toBe(false);
    expect(of('RESPONSABLE_DE_COBRANZAS').has('PAYMENTS_REFUND')).toBe(false);
    expect(of('RESPONSABLE_DE_INVENTARIO').has('CATALOG_MANAGE')).toBe(false);
  });

  it('come from Cadena on; the templates and designed roles with any plan', () => {
    const profile = { codigo: 'AUDITOR_INTERNO', plantilla: true };
    expect(planOffers('CADENA', profile)).toBe(true);
    expect(planOffers('FRANQUICIA', profile)).toBe(true);
    expect(planOffers('HOLDING', profile)).toBe(true);
    for (const plan of ['NEGOCIO', null] as const) {
      expect(planOffers(plan, profile)).toBe(false);
      expect(planOffers(plan, { codigo: 'CAJERO', plantilla: true })).toBe(true);
      expect(planOffers(plan, { codigo: 'AUDITOR_INTERNO', plantilla: false })).toBe(true);
    }
  });
});
