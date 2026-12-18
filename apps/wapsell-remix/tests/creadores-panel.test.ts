import { describe, expect, it } from 'vitest';
import { navGroups } from '../app/components/panel/AppShell';
import { pageOf, RUBROS, searchQuery } from '../app/routes/_business.panel.creadores';

describe('SSD-CRE-001 — Red › Creadores en el panel', () => {
  it('builds the API query from the page URL; Favoritos adds the flag', () => {
    const url = new URL('https://app.test/panel/creadores?q=%20juana%20&rubro=moda&red=&pagina=3&c=x');
    expect(searchQuery(url, false)).toBe('?q=juana&rubro=moda&page=3');
    expect(searchQuery(new URL('https://app.test/panel/creadores/favoritos'), true)).toBe('?favoritos=1');
  });

  it('turns the API total into the panel page («Mostrando X–Y de N»)', () => {
    expect(pageOf(Array(20).fill(0), 45, 3 - 1)).toMatchObject({ from: 21, to: 40, pages: 3, total: 45 });
    expect(pageOf([], 0, 1)).toMatchObject({ from: 0, to: 0, pages: 1 });
  });

  it('lists the 15 platform niches (D-CRE-02 A)', () => {
    expect(RUBROS).toHaveLength(15);
  });

  it('shows the Red group to Owner, Admin and Vendedor only (CREATORS_VIEW)', () => {
    const hasRed = (role: string) => navGroups('es', role).some((g) => g.key === 'red');
    expect(['OWNER', 'ADMIN', 'VENDEDOR'].map(hasRed)).toEqual([true, true, true]);
    expect(['GESTOR_DE_STOCK', 'REPARTIDOR'].map(hasRed)).toEqual([false, false]);
  });
});
