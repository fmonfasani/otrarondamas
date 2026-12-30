/** What a pin marks: the store, or the address where the order goes. */
export type PinKind = 'tienda' | 'destino';

/** Drawn inside the pin, so the two are told apart without relying on the colour. */
export const PIN_ICONS: Record<PinKind, string> = {
  tienda: 'M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-5h6v5',
  destino: 'M3 11l9-8 9 8M5.5 9.5V20h13V9.5',
};

const EDIT_LABELS: Record<PinKind, string> = {
  tienda: 'Tu negocio (arrastralo)',
  destino: 'Tu dirección (arrastrala)',
};

/** What the draggable pin says it is. */
export const editLabel = (tipo: PinKind): string => EDIT_LABELS[tipo];

export const pinClass = (state: string, tipo?: PinKind): string => ['wmap-pin', state, tipo ? `is-${tipo}` : ''].filter(Boolean).join(' ');
