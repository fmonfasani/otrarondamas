import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { UnpaidPlanNotice } from '../app/components/panel/AppShell';

/** OR-B4-074: the panel-wide warning when the Wapsell plan is unpaid. */
function html(props: Parameters<typeof UnpaidPlanNotice>[0]) {
  const router = createMemoryRouter([{ path: '/', element: <UnpaidPlanNotice {...props} /> }], { initialEntries: ['/'] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

describe('UnpaidPlanNotice (OR-B4-074)', () => {
  it('tells the Owner when the store will pause, with the way to fix it', () => {
    const out = html({ plan: { pausada: false, pausaEl: '2027-02-08T13:00:00Z' }, owner: true, onPlanPage: false });
    expect(out).toContain('No se pudo cobrar el plan de Wapsell');
    expect(out).toContain('href="/panel/plan"');
  });

  it('tells the rest of the team only that the store is paused, and to tell the Owner', () => {
    const out = html({ plan: { pausada: true, pausaEl: null }, owner: false, onPlanPage: false });
    expect(out).toContain('Tu tienda está en pausa');
    expect(out).toContain('Avisale al Owner');
    expect(out).not.toContain('/panel/plan');
  });

  it('is not repeated on «Tu plan», which says it itself', () => {
    expect(html({ plan: { pausada: true, pausaEl: null }, owner: true, onPlanPage: true })).toBe('');
  });

  it('OR-B4-075: asks for the card first, and says how long an ended plan lasts', () => {
    const card = html({ plan: { motivo: 'SIN_TARJETA', pausada: true, pausaEl: null }, owner: true, onPlanPage: false });
    expect(card).toContain('cargar una tarjeta de crédito o débito');
    expect(card).toContain('14 días son gratis');
    expect(card).toContain('Cargar la tarjeta');
    const ended = html({ plan: { motivo: 'BAJA', pausada: false, pausaEl: '2027-03-01T13:00:00Z' }, owner: false, onPlanPage: false });
    expect(ended).toContain('Se dio de baja el plan de Wapsell');
    expect(ended).toContain('después se pausa');
  });
});
