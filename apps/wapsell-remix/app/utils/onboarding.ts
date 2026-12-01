/**
 * Onboarding · the guided path from a new business to its first online order («vendé en 15 minutos»).
 * The landing tells the same path (components/landing/StartSection.tsx). It is a guide, not a fixed
 * count: each step is done when the business's own data says so, and nothing is stored to tick it.
 * A signal the role cannot read (null) leaves its step not done rather than guessing.
 */
export interface OnboardingSignals {
  business: { telefono?: string | null; direccion?: string | null; slug?: string | null } | null;
  products: { activo: boolean; publicado: boolean; precioMinorista: string }[] | null;
  /** Mercado Pago status; available=false means the platform has it switched off. */
  mercadoPago: { available: boolean; connected: boolean } | null;
  /** Delivery settings: the location is confirmed and the store ships or lets customers pick up. */
  delivery: { ubicacionConfirmada: boolean; envios: { envio: boolean; retiro: boolean } } | null;
  /** At least one sale at the counter. */
  hasSale: boolean | null;
  /** At least one order from the store or the chat. */
  hasOrder: boolean | null;
}

export interface OnboardingStep {
  key: string;
  title: string;
  text: string;
  to: string | null;
  done: boolean;
}

const filled = (value?: string | null) => Boolean(value && value.trim());

export function onboardingSteps(s: OnboardingSignals, base = '/panel'): OnboardingStep[] {
  const active = (s.products ?? []).filter((p) => p.activo);
  const slug = s.business?.slug ?? null;
  const mpOff = s.mercadoPago?.available === false;
  return [
    { key: 'cuenta', title: 'Creá tu cuenta', text: 'Tu negocio ya existe en Wapsell.', to: null, done: true },
    {
      key: 'datos',
      title: 'Configurá tu negocio',
      text: 'Teléfono y dirección: es lo que ven tus clientes.',
      to: `${base}/ajustes`,
      done: filled(s.business?.telefono) && filled(s.business?.direccion),
    },
    {
      key: 'mercaderia',
      title: 'Cargá tus productos',
      text: 'El panel tiene el 100 % de tus productos: todas las ventas pasan por acá.',
      to: `${base}/mercaderia`,
      done: active.length > 0,
    },
    {
      key: 'precios',
      title: 'Poné precios',
      text: 'Con precio, el producto se puede vender en el local y en la tienda.',
      to: `${base}/mercaderia`,
      done: active.some((p) => Number(p.precioMinorista) > 0),
    },
    {
      key: 'tienda',
      title: 'Armá tu catálogo',
      text: 'Elegí qué productos se ven en tu tienda online.',
      to: `${base}/mercaderia?tienda=sin-publicar`,
      done: active.some((p) => p.publicado),
    },
    {
      key: 'pagos',
      title: 'Definí tus pagos',
      text: mpOff ? 'Muy pronto vas a poder cobrar online desde acá.' : 'Conectá Mercado Pago: la plata va directo a tu cuenta.',
      to: mpOff ? null : `${base}/cobros`,
      done: s.mercadoPago?.connected === true,
    },
    {
      key: 'entregas',
      title: 'Configurá entregas',
      text: 'Confirmá dónde está tu local y elegí envío, retiro o los dos.',
      to: `${base}/ajustes`,
      done: s.delivery !== null && s.delivery.ubicacionConfirmada && (s.delivery.envios.envio || s.delivery.envios.retiro),
    },
    {
      key: 'venta',
      title: 'Hacé tu primera venta en el local',
      text: 'Abrí la caja y cobrá en el mostrador.',
      to: `${base}/ventas`,
      done: s.hasSale === true,
    },
    {
      key: 'pedido',
      title: '¡Listo! Recibí tu primer pedido',
      text: 'Compartí el link de tu tienda por WhatsApp o redes.',
      to: slug ? `/tienda/${slug}` : null,
      done: s.hasOrder === true,
    },
  ];
}

export function onboardingProgress(steps: OnboardingStep[]) {
  const done = steps.filter((step) => step.done).length;
  return { done, total: steps.length, complete: done === steps.length, next: steps.find((step) => !step.done) ?? null };
}
