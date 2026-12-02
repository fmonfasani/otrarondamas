import { describe, expect, it } from 'vitest';
import { customerKpis, matchesLevel } from '../app/routes/_business.panel.clientes';

const now = new Date('2026-12-01T18:00:00Z');

describe('Clientes cards and level filter', () => {
  const customers = [
    { nivel: 'NUEVO' as const, esMayorista: false, createdAt: '2026-11-28T12:00:00Z' },
    { nivel: 'FRECUENTE' as const, esMayorista: true, createdAt: '2026-06-01T12:00:00Z' },
    { nivel: 'VIP' as const, esMayorista: false, createdAt: '2025-01-01T12:00:00Z' },
    { nivel: undefined, esMayorista: undefined, createdAt: '2026-11-30T12:00:00Z' },
  ];

  it('counts all, new in 30 days, frequent, VIP and wholesale', () => {
    expect(customerKpis(customers, now)).toEqual({ total: 4, recent: 2, frequent: 1, vip: 1, wholesale: 1 });
  });

  it('filters by level, a missing level is «Nuevo», and wholesale is its own filter', () => {
    expect(customers.filter((c) => matchesLevel(c, 'NUEVO'))).toHaveLength(2);
    expect(customers.filter((c) => matchesLevel(c, 'MAYORISTA'))).toHaveLength(1);
    expect(customers.filter((c) => matchesLevel(c, ''))).toHaveLength(4);
  });
});
