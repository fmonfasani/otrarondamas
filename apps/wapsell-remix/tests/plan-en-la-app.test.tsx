import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { loader as rootLoader } from '../app/root';
import { UnpaidPlanNotice } from '../app/components/panel/AppShell';
import TuPlan, { type PlanStatus } from '../app/routes/_business.panel.plan';

const status: PlanStatus = {
  disponible: true,
  plan: 'NEGOCIO',
  planDesde: '2026-12-01T00:00:00Z',
  pausada: false,
  diasDeGracia: 7,
  cobra: false,
  aviso: null,
  diasDePrueba: 14,
  conPrueba: false,
  planes: [
    { id: 'NEGOCIO', nombre: 'Negocio', precioMensual: 39000 },
    { id: 'CADENA', nombre: 'Cadena', precioMensual: 89000 },
  ],
  suscripcion: null,
};
const paying: PlanStatus = {
  ...status,
  suscripcion: {
    id: 's1', plan: 'NEGOCIO', estado: 'ACTIVA', montoMensual: '39000', emailPagador: 'dueno@example.test',
    pagadoHasta: '2027-02-01T12:00:00Z', enPrueba: false, sinPagarDesde: null, pausaEl: null,
  },
};
const newBusiness: PlanStatus = { ...status, cobra: true, pausada: true, conPrueba: true, aviso: { motivo: 'SIN_TARJETA', pausada: true, pausaEl: null } };
const unpaid: PlanStatus = { ...paying, suscripcion: { ...paying.suscripcion!, estado: 'EN_MORA', pausaEl: '2027-02-08T12:00:00Z' } };

function render(android: boolean, element: React.ReactElement, page: unknown = null) {
  const router = createMemoryRouter(
    [{ id: 'root', path: '/', loader: () => null, children: [{ id: 'page', index: true, loader: () => null, element }] }],
    { hydrationData: { loaderData: { root: { sitio: 'negocios', android }, page } } },
  );
  return renderToStaticMarkup(<RouterProvider router={router} />);
}
const plan = (android: boolean, s: PlanStatus) => render(android, <TuPlan />, { status: s, denied: false, error: null });
const SELLING = /Mercado Pago|tarjeta|Elegí tu plan|Cambiar de plan|name="plan"|name="email"/;

describe('the Wapsell plan inside the Android app (OR-B4-085)', () => {
  it('the page knows whether an Android app opened it', () => {
    const at = (url: string) => rootLoader({ request: new Request(url), params: {}, context: {} } as never);
    expect(at('https://negocios.wapsell.com/panel?source=android').android).toBe(true);
    expect(at('https://negocios.wapsell.com/panel').android).toBe(false);
  });

  it('sells and asks for nothing in the app, whatever the state of the plan', () => {
    for (const s of [status, paying, newBusiness, unpaid]) {
      const out = plan(true, s);
      expect(out).toContain('Plan Negocio');
      expect(out).not.toMatch(SELLING);
      expect(out).toContain('Desde la app no se puede contratar ni cambiar el plan.');
    }
  });

  it('the app still shows what is paid, and lets the Owner end the debit', () => {
    const out = plan(true, paying);
    expect(out).toContain('Pagado hasta el');
    expect(out).toContain('Dar de baja el débito');
    expect(plan(true, unpaid)).toContain('la tienda se pausa el');
  });

  it('the web stays the same', () => {
    expect(plan(false, status)).toContain('Pagar con Mercado Pago');
    expect(plan(false, newBusiness)).toContain('Cargar la tarjeta en Mercado Pago');
    expect(plan(false, paying)).toContain('Cambiar de plan');
    expect(plan(false, unpaid)).toContain('Revisá la tarjeta en Mercado Pago');
    expect(plan(false, paying)).not.toContain('Desde la app');
  });

  it('OR-B4-086: shows the invoices Wapsell made, in the app and on the web', () => {
    const facturas = [{ id: 'f1', numero: 'C 00001-00000012', fecha: '2026-12-30', monto: 39000 }];
    for (const android of [true, false]) {
      const out = plan(android, { ...paying, facturas });
      expect(out).toContain('30/12/2026');
      expect(out).toContain('href="/panel/plan/factura/f1"');
    }
    expect(plan(false, paying)).not.toContain('Facturas de Wapsell');
  });

  it('the notice on every panel page does not ask for a card in the app', () => {
    const notice = (android: boolean) =>
      render(android, <UnpaidPlanNotice plan={{ motivo: 'SIN_TARJETA', pausada: true, pausaEl: null }} owner onPlanPage={false} />);
    expect(notice(true)).not.toMatch(/tarjeta/);
    expect(notice(true)).toContain('Ver tu plan');
    expect(notice(false)).toContain('Cargar la tarjeta');
  });
});
