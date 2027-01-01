import type { ChatPoll } from '~/components/chat/PollCard';
import type { CreatorCode } from './creator-link.server';
import type { Brand } from '~/utils/marca';
import { ApiError, apiRequest, apiUpload, getApiBaseUrl } from './api.server';
import type { CartItemInput, ServerCart } from '~/utils/store';
import type { CheckoutStatus, PaymentMethod } from '~/utils/transferencia';
import type { DeliveryChoice, DeliveryQuoteAnswer, SavedAddress } from '~/utils/envios';
import { EMPTY_LISTING, type StoreListing, type StoreProductDetail, type Suggestions } from '~/utils/store-browse';
import type { OrderCardData } from '~/utils/order-card';
import type { QuotedMessage, ReactionChip } from '~/utils/messaging';

/** Server-side calls of the per-Business store (/tienda/:slug). */

const storePath = (slug: string, rest = '') => `/${encodeURIComponent(slug)}/tienda${rest}`;

async function publicGet<T>(path: string, jwt?: string): Promise<T | null> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: { Accept: 'application/json', ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}) },
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new ApiError(response.status, 'No pudimos cargar la tienda.');
  return (await response.json()) as T;
}

/** Who is looking: the API leaves out the stores they blocked (OR-B4-065). */
type Looking = { jwt: string } | null;

/** Marketplace — Wapsell's explorer (public, cached a minute by the API). */
export const fetchExplorer = (buyer: Looking) => publicGet<import('~/utils/explorer').Explorer>('/explorar', buyer?.jwt);

/** Marketplace, step 3 — Wapsell's search across every store (params already filtered). */
export const fetchExplorerSearch = (params: URLSearchParams, buyer: Looking) =>
  publicGet<import('~/utils/explorer').ExplorerSearchResult>(`/explorar/buscar?${params.toString()}`, buyer?.jwt);

export const fetchExplorerSuggestions = (q: string, buyer: Looking) =>
  publicGet<import('~/utils/explorer').ExplorerSuggestions>(`/explorar/sugerencias?q=${encodeURIComponent(q)}`, buyer?.jwt);

/** The store's public name; null when no Business has that slug. */
export const fetchStore = (slug: string) =>
  publicGet<{
    nombre: string;
    slug: string;
    /** OR-B4-065: Wapsell suspended it; it shows no products and takes no new orders or customers. */
    suspendida?: boolean;
    /** OR-B4-074: closed like a suspension, but the page says only «not available for now». */
    pausada?: boolean;
    pagosOnline?: boolean;
    /** D-PAY-22: customers can pay an order by transfer to the store's account. */
    transferencia?: boolean;
    /** Ajustes del negocio: what customers can see; empty strings when not set. */
    contacto?: { telefono: string; direccion: string; horario: string; descripcion: string };
    /** OR-B4-054: how customers can receive orders here. */
    entrega?: { envio: boolean; retiro: boolean };
    /** Where the store's map opens (rounded for a store that shows only its zone). */
    centro?: { lat: number; lng: number } | null;
    /** Tu marca: the store's palette and logo. */
    marca?: Brand;
  }>(storePath(slug));

/** SSD-CAT-COMBO-001 COMBO-V03 — the combos the store shows; none when the read fails. */
export const fetchStoreCombos = (slug: string) =>
  publicGet<import('~/utils/combos').StoreCombo[]>(storePath(slug, '/combos'))
    .then((combos) => combos ?? [])
    .catch(() => []);

/** OR-B4-054 — what a delivery to that point costs in this store, or why there is none. */
export const fetchDeliveryQuote = (slug: string, lat: number, lng: number) =>
  publicGet<DeliveryQuoteAnswer>(storePath(slug, `/envio?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`));

/** The customer's saved addresses (in their Wapsell account). */
export const customerAddresses = (jwt: string, slug: string) =>
  apiRequest<{ direcciones: SavedAddress[]; puedeGuardar: boolean }>(jwt, storePath(slug, '/mis-direcciones'));

export const saveCustomerAddress = (jwt: string, slug: string, address: Omit<SavedAddress, 'id'>) =>
  apiRequest<SavedAddress>(jwt, storePath(slug, '/mis-direcciones'), { method: 'POST', body: JSON.stringify(address) });

export const removeCustomerAddress = (jwt: string, slug: string, id: string) =>
  apiRequest(jwt, storePath(slug, `/mis-direcciones/${encodeURIComponent(id)}`), { method: 'DELETE' });

/**
 * OR-B4-047 — one page of the store listing, with the categories, brands and price range the
 * customer can still pick from. `query` comes from listingQuery() (already cleaned).
 */
export async function fetchStoreCatalog(slug: string, query: URLSearchParams) {
  const qs = query.toString();
  return (await publicGet<StoreListing>(storePath(slug, `/catalogo${qs ? `?${qs}` : ''}`))) ?? EMPTY_LISTING;
}

/** A few products and categories while the customer types. */
export async function fetchSuggestions(slug: string, q: string): Promise<Suggestions> {
  return (
    (await publicGet<Suggestions>(storePath(slug, `/sugerencias?q=${encodeURIComponent(q)}`))) ?? {
      productos: [],
      categorias: [],
    }
  );
}

/** The product page; null when the product is not published in this store. */
export const fetchStoreProduct = (slug: string, productoId: string) =>
  publicGet<StoreProductDetail>(storePath(slug, `/productos/${encodeURIComponent(productoId)}`));

/** SSD-INV-QR-001 §4.2: where the QR of a product label leads (only an active, published product). */
export const fetchStoreQr = (slug: string, token: string) =>
  publicGet<{ disponible: boolean; productoId?: string }>(storePath(slug, `/qr/${encodeURIComponent(token)}`));

/** The signed-in customer's cart (created if missing). */
export const loadServerCart = (jwt: string) => apiRequest<ServerCart>(jwt, '/cart', { method: 'POST' });

/** Makes the account's cart hold exactly these items, in this order (it is the order they show in). */
export async function replaceServerCart(jwt: string, items: CartItemInput[]) {
  const cart = await loadServerCart(jwt);
  await apiRequest(jwt, `/cart/${cart.id}`, { method: 'DELETE' });
  for (const item of items) {
    await apiRequest(jwt, `/cart/${cart.id}/items`, { method: 'POST', body: JSON.stringify(item) });
  }
}

/**
 * OR-B4-055 — the customer closes the cart to pay it: a checkout, and the Mercado Pago link (or,
 * D-PAY-22, the store's account to transfer to). The store's order is born when it is paid.
 */
export async function placeCustomerOrder(
  jwt: string,
  slug: string,
  items: CartItemInput[],
  entrega?: DeliveryChoice,
  observaciones?: string,
  medio: PaymentMethod = 'MERCADOPAGO',
  recomendado?: CreatorCode | null,
) {
  const order = await apiRequest<{ checkoutId: string; total: string; costoEnvio: string; pagar?: string }>(jwt, storePath(slug, '/mis-pedidos'), {
    method: 'POST',
    body: JSON.stringify({
      items,
      ...(entrega ? { entrega } : {}),
      ...(observaciones ? { observaciones } : {}),
      ...(medio === 'transferencia' ? { medio } : {}),
      ...recomendado,
    }),
  });
  // The order is placed; failing to empty the saved cart must not report it as failed.
  await replaceServerCart(jwt, []).catch(() => undefined);
  return order;
}

export type CustomerOrder = {
  id: string;
  /** OR-B4-053: N° per business. */
  numero?: number | null;
  estado: string;
  total: string;
  /** Approved online payments so far (OR-B4-032). */
  pagado?: string;
  createdAt: string;
  items: Array<{ producto: string; cantidad: number }>;
  /** OR-B4-055: until then the store may accept it; the customer may cancel it while RECIBIDO. */
  aceptarAntes?: string | null;
  /** Money going back by Mercado Pago (rejected or cancelled). */
  reembolsos?: Array<{ estado: 'PENDIENTE' | 'REALIZADO' | 'FALLIDO' | 'PENDIENTE_MANUAL'; monto: string; medio?: string }>;
};

/** D-PAY-22..24 — the customer's own checkout: its state and, while they must transfer, the account. */
export const fetchCheckout = (jwt: string, slug: string, checkoutId: string) =>
  apiRequest<CheckoutStatus>(jwt, storePath(slug, `/mis-checkouts/${encodeURIComponent(checkoutId)}`));

/** «Ya transferí» (BR-PAY-037): the operation number and the receipt photo, both optional. */
export const declareTransfer = (jwt: string, slug: string, checkoutId: string, body: FormData) =>
  apiUpload<{ estado: 'ESPERA_TRANSFERENCIA'; confirmarAntes: string }>(
    jwt,
    storePath(slug, `/mis-checkouts/${encodeURIComponent(checkoutId)}/transferencia`),
    body,
  );

/** OR-B4-055 — back to the Mercado Pago payment of a checkout still waiting for it. */
export const payCheckout = (jwt: string, slug: string, checkoutId: string) =>
  apiRequest<{ url: string }>(jwt, storePath(slug, `/mis-checkouts/${encodeURIComponent(checkoutId)}/pagar`), { method: 'POST' });

/** Mercado Pago checkout for a confirmed order: the URL to send the customer to. */
export const payOrder = (jwt: string, slug: string, orderId: string) =>
  apiRequest<{ url: string }>(jwt, storePath(slug, `/mis-pedidos/${encodeURIComponent(orderId)}/pagar`), { method: 'POST' });

/** Fase 4 — the customer follows their own order. */
export const fetchOrderTracking = (jwt: string, slug: string, orderId: string) =>
  apiRequest<import('~/utils/tracking').TrackedOrder>(jwt, storePath(slug, `/mis-pedidos/${encodeURIComponent(orderId)}`));

/** OR-B4-055 — the customer cancels their paid order before the store accepts it. */
export const cancelCustomerOrder = (jwt: string, slug: string, orderId: string) =>
  apiRequest<{ id: string; estado: string }>(jwt, storePath(slug, `/mis-pedidos/${encodeURIComponent(orderId)}/cancelar`), { method: 'POST' });

/** P04-V03 — the customer accepts the change the store asked; the store accepts it again. */
export const acceptOrderChange = (jwt: string, slug: string, orderId: string) =>
  apiRequest<{ id: string; estado: string }>(jwt, storePath(slug, `/mis-pedidos/${encodeURIComponent(orderId)}/aceptar-cambio`), { method: 'POST' });

/** P04-V05 — the customer's rating of their order (null: not rated yet). */
export const fetchOrderRating = (jwt: string, slug: string, orderId: string) =>
  apiRequest<{ valoracion: import('~/utils/ratings').OrderRating | null }>(jwt, storePath(slug, `/mis-pedidos/${encodeURIComponent(orderId)}/valoracion`));

/** P04-V05 — rate a delivered order, once. */
export const rateCustomerOrder = (jwt: string, slug: string, orderId: string, estrellas: number, comentario: string) =>
  apiRequest<{ valoracion: import('~/utils/ratings').OrderRating }>(jwt, storePath(slug, `/mis-pedidos/${encodeURIComponent(orderId)}/valoracion`), {
    method: 'POST',
    body: JSON.stringify({ estrellas, ...(comentario ? { comentario } : {}) }),
  });

/** P04-V05 — the store's average and latest comments (public). */
export const fetchStoreRatings = (slug: string) => publicGet<import('~/utils/ratings').StoreRatings>(storePath(slug, '/valoraciones'));

export const fetchCustomerOrders = (jwt: string, slug: string) =>
  apiRequest<CustomerOrder[]>(jwt, storePath(slug, '/mis-pedidos'));

export type ChatMessage = {
  id: string;
  clientMessageId: string;
  content: string | null;
  createdAt: string;
  mine: boolean;
  /** E2 — ticks of the customer's own message: ✓ saved, ✓✓ reached the store, blue ✓✓ read. */
  estado?: 'enviado' | 'entregado' | 'leido';
  /** OR-B4-037: product cards (and photos) the team shared; OR-B4-053: the order card. */
  adjuntos?: Array<{
    tipo: string;
    id: string;
    productoId?: string;
    nombre: string;
    precio?: string;
    precioFinal?: string;
    mimeType?: string;
    tamano?: number;
    // E5: a voice note's length; a link's preview (tipo 'enlace').
    duracion?: number | null;
    url?: string;
    titulo?: string;
    descripcion?: string | null;
    sitio?: string;
    imagen?: boolean;
    // The order card (tipo 'pedido'): read with orderCardOf.
    pedidoId?: OrderCardData['pedidoId'];
    numero?: OrderCardData['numero'];
    estado?: OrderCardData['estado'];
    total?: OrderCardData['total'];
    items?: OrderCardData['items'];
  }>;
  /** OR-B4-053: posted by the system (the order moved, a return), not typed by someone. */
  aviso?: boolean;
  /** E6b: the greeting or the away message the store sent by itself. */
  automatico?: boolean;
  /** E4: deleted, edited, editable (their own typed text), forwarded, the quote and reactions. */
  eliminado?: boolean;
  editado?: boolean;
  editable?: boolean;
  reenviado?: boolean;
  respuesta?: QuotedMessage;
  reacciones?: ReactionChip[];
};

/** OR-B4-037 — the customer adds a product shared in the chat to their saved cart. */
export async function addToServerCart(jwt: string, productoId: string, cantidad = 1, presentacionId?: string | null) {
  const cart = await loadServerCart(jwt);
  await apiRequest(jwt, `/cart/${cart.id}/items`, {
    method: 'POST',
    body: JSON.stringify(presentacionId ? { productoId, cantidad, presentacionId } : { productoId, cantidad }),
  });
}
export type CustomerChat = {
  conversationId: string | null;
  messages: ChatMessage[];
  /** E2b — someone of the store's team in this chat has a screen open. */
  tiendaEnLinea?: boolean;
  /** OR-B4-065: the customer blocked the store; neither writes to the other. */
  bloqueada?: boolean;
  /** OR-B4-067: why they cannot write here (the store blocked them, or Wapsell suspended them). */
  sinEscribir?: string | null;
  /** Paquete 1 F2: a full page; older messages can be loaded. */
  hayMas?: boolean;
  /** E6b: the store's profile, and whether it is open now (null: no hours loaded). */
  perfil?: { descripcion: string; horario: string; direccion: string; telefono: string; abiertoAhora: boolean | null } | null;
};

/** E6b «+ Productos» — the customer sends a product of the store to ask about it. */
export const sendCustomerProduct = (jwt: string, slug: string, clientMessageId: string, productoId: string) =>
  apiRequest(jwt, storePath(slug, '/chat/productos'), {
    method: 'POST',
    body: JSON.stringify({ clientMessageId, productoId }),
  });

/** The signed-in customer's conversation with the store (empty until they write). */
/** Paquete 1 F2: the newest page, or the one before message `antes` (its id). */
export const fetchCustomerChat = (jwt: string, slug: string, antes?: string | null) =>
  apiRequest<CustomerChat>(jwt, storePath(slug, `/chat${antes ? `?antes=${encodeURIComponent(antes)}` : ''}`));

export const sendCustomerMessage = (
  jwt: string,
  slug: string,
  clientMessageId: string,
  content: string,
  replyToMessageId?: string | null,
) =>
  apiRequest<{ conversationId: string; message: ChatMessage }>(jwt, storePath(slug, '/chat/mensajes'), {
    method: 'POST',
    body: JSON.stringify({ clientMessageId, content, ...(replyToMessageId ? { replyToMessageId } : {}) }),
  });

/** Composer stage 2 — the polls the store posted in the customer's chat, and voting in one. */
export const fetchCustomerPolls = (jwt: string, slug: string) =>
  apiRequest<ChatPoll[]>(jwt, storePath(slug, '/chat/encuestas'));

export const voteCustomerPoll = (jwt: string, slug: string, pollId: string, optionIds: string[]) =>
  apiRequest(jwt, storePath(slug, `/chat/encuestas/${encodeURIComponent(pollId)}/voto`), {
    method: 'PUT',
    body: JSON.stringify({ optionIds }),
  });

/** Composer stage 2 — a message the chat sends later (the API checks 1 minute to 90 days). */
export type ScheduledChatMessage = { id: string; content: string; sendAt: string; estado: string };

export const fetchCustomerScheduled = (jwt: string, slug: string) =>
  apiRequest<ScheduledChatMessage[]>(jwt, storePath(slug, '/chat/programados'));

export const scheduleCustomerMessage = (jwt: string, slug: string, content: string, sendAt: string) =>
  apiRequest<ScheduledChatMessage>(jwt, storePath(slug, '/chat/programados'), {
    method: 'POST',
    body: JSON.stringify({ content, sendAt }),
  });

export const cancelCustomerScheduled = (jwt: string, slug: string, id: string) =>
  apiRequest(jwt, storePath(slug, `/chat/programados/${encodeURIComponent(id)}`), { method: 'DELETE' });

/** E4 — the customer edits their message (15 minutes) or deletes it for everyone (2 days). */
export const editCustomerMessage = (jwt: string, slug: string, messageId: string, content: string) =>
  apiRequest(jwt, storePath(slug, `/chat/mensajes/${encodeURIComponent(messageId)}`), {
    method: 'PATCH',
    body: JSON.stringify({ content }),
  });

export const deleteCustomerMessage = (jwt: string, slug: string, messageId: string) =>
  apiRequest(jwt, storePath(slug, `/chat/mensajes/${encodeURIComponent(messageId)}`), { method: 'DELETE' });

/** E4 — the customer's reaction (null takes it back). */
export const reactAsCustomer = (jwt: string, slug: string, messageId: string, emoji: string | null) =>
  apiRequest(jwt, storePath(slug, `/chat/mensajes/${encodeURIComponent(messageId)}/reaccion`), {
    method: emoji ? 'PUT' : 'DELETE',
    ...(emoji ? { body: JSON.stringify({ emoji }) } : {}),
  });

/** OR-B4-035 rule 1 — a sale made to the customer, what is still returnable and its returns. */
export type CustomerPurchase = {
  id: string;
  numero: number | null;
  fecha: string;
  total: string;
  diasParaDevolver: number;
  devolvible: boolean;
  items: Array<{ ventaItemId: string; producto: string; cantidad: number; disponible: number; precio: string }>;
  devoluciones: Array<{
    id: string;
    numero: number | null;
    estado: string;
    reembolso: { estado: string; metodo: string | null; monto: string; resultado: string | null } | null;
    fechaSolicitud: string;
    montoReembolsable: string;
    items: Array<{ producto: string; cantidad: number }>;
  }>;
};

export const fetchCustomerPurchases = (jwt: string, slug: string) =>
  apiRequest<CustomerPurchase[]>(jwt, storePath(slug, '/mis-compras'));

export const requestCustomerReturn = (
  jwt: string,
  slug: string,
  saleId: string,
  body: { items: Array<{ ventaItemId: string; cantidad: number; motivoCodigo: string; motivo?: string }>; motivo_general?: string },
) =>
  apiRequest<{ id: string; numero: number | null }>(jwt, storePath(slug, `/mis-compras/${encodeURIComponent(saleId)}/devolucion`), {
    method: 'POST',
    body: JSON.stringify(body),
  });

// ---- Owner 2026-12-26: the customer's own groups in a store (up to 3), joined by a link ----

export type CustomerGroupSummary = {
  id: string;
  nombre: string;
  mio: boolean;
  miembros: number;
  ultimo: { texto: string; createdAt: string } | null;
};
export type CustomerGroups = { maximo: number; creados: number; grupos: CustomerGroupSummary[] };
export type CustomerGroupMessage = Omit<ChatMessage, 'respuesta' | 'reacciones'> & {
  autor: string | null;
  /** Owner 2026-12-27: whose message the reply quotes (a customer, or the store). */
  respuesta?: QuotedMessage & { autor: string | null };
  /** …and who reacted with each emoji («Vos» for the viewer). */
  reacciones?: Array<ReactionChip & { quienes: string[] }>;
};
export type CustomerGroup = {
  id: string;
  nombre: string;
  mio: boolean;
  /** Only for whoever created it: the code of its invitation link. */
  codigo?: string;
  maximo: number;
  miembros: Array<{ nombre: string; tienda: boolean; yo: boolean }>;
  hayMas: boolean;
  /** Owner 2026-12-27: the group's polls (counts and the viewer's votes, never who voted). */
  encuestas: ChatPoll[];
  messages: CustomerGroupMessage[];
};

const groupPath = (slug: string, rest = '') => storePath(slug, `/chat/grupos${rest}`);

export const fetchCustomerGroups = (jwt: string, slug: string) => apiRequest<CustomerGroups>(jwt, groupPath(slug));

export const createCustomerGroup = (jwt: string, slug: string, nombre: string) =>
  apiRequest<{ id: string; nombre: string; codigo: string }>(jwt, groupPath(slug), {
    method: 'POST',
    body: JSON.stringify({ nombre }),
  });

export const fetchCustomerGroup = (jwt: string, slug: string, id: string) =>
  apiRequest<CustomerGroup>(jwt, groupPath(slug, `/${encodeURIComponent(id)}`));

export const sendCustomerGroupMessage = (
  jwt: string,
  slug: string,
  id: string,
  clientMessageId: string,
  content: string,
  replyToMessageId?: string | null,
) =>
  apiRequest<{ conversationId: string; message: ChatMessage }>(jwt, groupPath(slug, `/${encodeURIComponent(id)}/mensajes`), {
    method: 'POST',
    body: JSON.stringify(replyToMessageId ? { clientMessageId, content, replyToMessageId } : { clientMessageId, content }),
  });

/** Owner 2026-12-27 — any member posts a poll in the group: the question and 2 to 10 options. */
export const createCustomerGroupPoll = (
  jwt: string,
  slug: string,
  id: string,
  poll: { clientMessageId: string; question: string; options: string[]; multiple: boolean },
) =>
  apiRequest<{ conversationId: string; messageId: string; pollId: string }>(jwt, groupPath(slug, `/${encodeURIComponent(id)}/encuestas`), {
    method: 'POST',
    body: JSON.stringify(poll),
  });

/** …and votes in one (an empty choice takes the vote back). */
export const voteInCustomerGroup = (jwt: string, slug: string, id: string, pollId: string, optionIds: string[]) =>
  apiRequest<{ ok: true }>(jwt, groupPath(slug, `/${encodeURIComponent(id)}/encuestas/${encodeURIComponent(pollId)}/voto`), {
    method: 'PUT',
    body: JSON.stringify({ optionIds }),
  });

/** Owner 2026-12-27 — react to a group message (null takes the reaction back). */
export const reactInCustomerGroup = (jwt: string, slug: string, id: string, messageId: string, emoji: string | null) =>
  apiRequest<{ id: string }>(
    jwt,
    groupPath(slug, `/${encodeURIComponent(id)}/mensajes/${encodeURIComponent(messageId)}/reaccion`),
    emoji ? { method: 'PUT', body: JSON.stringify({ emoji }) } : { method: 'DELETE' },
  );

export const joinCustomerGroup = (jwt: string, slug: string, codigo: string) =>
  apiRequest<{ id: string; nombre: string }>(jwt, groupPath(slug, '/unirse'), {
    method: 'POST',
    body: JSON.stringify({ codigo }),
  });

export const renewCustomerGroupLink = (jwt: string, slug: string, id: string) =>
  apiRequest<{ codigo: string }>(jwt, groupPath(slug, `/${encodeURIComponent(id)}/link`), { method: 'POST' });

export const leaveCustomerGroup = (jwt: string, slug: string, id: string) =>
  apiRequest<{ ok: true }>(jwt, groupPath(slug, `/${encodeURIComponent(id)}/salir`), { method: 'POST' });

export const deleteCustomerGroup = (jwt: string, slug: string, id: string) =>
  apiRequest<{ ok: true }>(jwt, groupPath(slug, `/${encodeURIComponent(id)}`), { method: 'DELETE' });
