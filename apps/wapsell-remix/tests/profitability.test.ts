import { describe, expect, it } from 'vitest';
import { navItems } from '../app/components/panel/AppShell';
import { percentText, profitNotices, type ProfitabilityReport } from '../app/utils/profitability';

const report = (over: Partial<ProfitabilityReport>) =>
  ({ ventasSinCosto: 0, porcentajeSinCosto: 0, costoEstimado: 0, ...over }) as ProfitabilityReport;
const money = (n: number) => `$ ${n}`;

/** SSD-RNT-001 — Rentabilidad. */
describe('profitability', () => {
  it('shows a dash, never a zero, when there is nothing to measure', () => {
    expect(percentText(null)).toBe('—');
    expect(percentText(0)).toBe('0 %');
    expect(percentText(12.5)).toBe('12,5 %');
  });

  it('warns about what has no cost and what is estimated, and only then', () => {
    expect(profitNotices(report({}), money)).toEqual([]);
    const [missing, estimated] = profitNotices(
      report({ ventasSinCosto: 300, porcentajeSinCosto: 75, costoEstimado: 120 }),
      money,
    );
    expect(missing).toContain('75 % de lo vendido ($ 300)');
    expect(estimated).toContain('$ 120');
  });

  it('is in the menu of the Owner alone', () => {
    const sees = (role: string) => navItems('es', role).some((i) => i.to.endsWith('/reportes/rentabilidad'));
    expect(sees('OWNER')).toBe(true);
    for (const role of ['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR']) expect(sees(role)).toBe(false);
  });
});
