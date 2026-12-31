import { ApiError, apiRequest } from '~/services/api.server';
import { isCheckoutId } from '~/utils/transferencia';

export type TransferAnswer = { ok: boolean; message: string; pedidoId?: string; status: number };

/**
 * D-PAY-24/27 — the team's answer to a transfer a customer said they made, from any screen that
 * lists them (Transferencias, Pedidos en vivo): «Me llegó» (`confirmar`) makes the order, paid and
 * accepted; «No me llegó» (`rechazar`) closes it without an order. The API checks who may answer.
 */
export async function answerTransfer(token: string, form: FormData): Promise<TransferAnswer> {
  const id = field(form, 'id');
  const intent = field(form, 'intent');
  if (!isCheckoutId(id) || !['confirmar', 'rechazar'].includes(intent)) {
    return { ok: false, message: 'Transferencia no encontrada.', status: 400 };
  }
  try {
    if (intent === 'rechazar') {
      await apiRequest(token, `/cobros/transferencias/${id}/rechazar`, { method: 'POST' });
      return { ok: true, message: 'Listo: quedó cerrada sin pedido y los productos volvieron al stock.', status: 200 };
    }
    const done = await apiRequest<{ pedidoId: string; numero: number | null; aceptado: boolean; motivo?: string }>(
      token,
      `/cobros/transferencias/${id}/confirmar`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    const name = done.numero ? `El pedido N° ${done.numero}` : 'El pedido';
    return {
      ok: true,
      message: done.aceptado ? `Listo: ${name} entró pagado y aceptado.` : (done.motivo ?? `${name} entró pagado: aceptalo desde Pedidos.`),
      pedidoId: done.pedidoId,
      status: 200,
    };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, message: error.message, status: error.status };
    throw error;
  }
}

/** Whether a board's form is an answer to a transfer (and not to an order). */
export const isTransferAnswer = (form: FormData) => ['confirmar', 'rechazar'].includes(field(form, 'intent'));

/** A text field of the form; a file or a missing field reads as ''. */
function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === 'string' ? value : '';
}
