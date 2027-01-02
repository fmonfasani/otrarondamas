/** OR-B4-086: an invoice Wapsell made to a Business for its plan. */
export type WapsellInvoice = { id: string; numero: string; fecha: string; monto: number };

export const INVOICE_MAX_BYTES = 10 * 1024 * 1024;
