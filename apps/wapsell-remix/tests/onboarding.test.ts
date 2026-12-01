import { describe, expect, it } from 'vitest';
import { onboardingProgress, onboardingSteps, type OnboardingSignals } from '~/utils/onboarding';

const empty: OnboardingSignals = {
  business: { slug: 'mi-negocio', telefono: '', direccion: '' },
  products: [],
  hasSale: false,
  mercadoPago: { available: true, connected: false },
  delivery: { ubicacionConfirmada: false, envios: { envio: false, retiro: false } },
  hasOrder: false,
};

const product = (over: Partial<{ activo: boolean; publicado: boolean; precioMinorista: string }> = {}) => ({
  activo: true,
  publicado: false,
  precioMinorista: '0',
  ...over,
});

describe('onboarding · guide to the first order', () => {
  it('a brand-new business has only the account done, and the next step is its data', () => {
    const steps = onboardingSteps(empty);
    expect(steps).toHaveLength(9);
    const progress = onboardingProgress(steps);
    expect(progress.done).toBe(1);
    expect(progress.next?.key).toBe('datos');
  });

  it('ticks each step from the business data', () => {
    const steps = onboardingSteps({
      business: { slug: 'mi-negocio', telefono: '11 5555-5555', direccion: 'Av. Siempre Viva 742' },
      products: [product({ precioMinorista: '1500', publicado: true })],
      hasSale: true,
      mercadoPago: { available: true, connected: true },
      delivery: { ubicacionConfirmada: true, envios: { envio: false, retiro: true } },
      hasOrder: true,
    });
    expect(onboardingProgress(steps)).toMatchObject({ done: 9, complete: true, next: null });
  });

  it('inactive products do not count, and a price of 0 is not a price', () => {
    const steps = onboardingSteps({ ...empty, products: [product({ activo: false, publicado: true, precioMinorista: '900' }), product()] });
    const byKey = Object.fromEntries(steps.map((s) => [s.key, s.done]));
    expect(byKey).toMatchObject({ mercaderia: true, precios: false, tienda: false });
  });

  it('a signal the role cannot read leaves its step not done', () => {
    const steps = onboardingSteps({ business: null, products: null, hasSale: null, mercadoPago: null, delivery: null, hasOrder: null });
    expect(onboardingProgress(steps).done).toBe(1);
  });

  it('with Mercado Pago switched off on the platform the step has no link', () => {
    const pay = onboardingSteps({ ...empty, mercadoPago: { available: false, connected: false } }).find((s) => s.key === 'pagos');
    expect(pay?.to).toBeNull();
  });

  it('deliveries need the location confirmed and a way to deliver', () => {
    const done = (delivery: OnboardingSignals['delivery']) => onboardingSteps({ ...empty, delivery }).find((s) => s.key === 'entregas')?.done;
    expect(done({ ubicacionConfirmada: true, envios: { envio: false, retiro: false } })).toBe(false);
    expect(done({ ubicacionConfirmada: false, envios: { envio: true, retiro: true } })).toBe(false);
    expect(done({ ubicacionConfirmada: true, envios: { envio: true, retiro: false } })).toBe(true);
  });

  it('the last step links to the store to share it', () => {
    expect(onboardingSteps(empty).at(-1)?.to).toBe('/tienda/mi-negocio');
  });
});
