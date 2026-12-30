import { data, type ActionFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatMoney, parseArsNumber } from '~/utils/format';
import {
  billsFromForm,
  openingNeedsReason,
  REASON_REQUIRED,
  type CashActionData,
  type CashCountAnswer,
  type CashStatus,
  type Movement,
  type ShiftRow,
  type StaffUser,
} from '~/utils/cash';

/**
 * Caja: the loader data and the form actions shared by the module's tabs. Every tab posts to its
 * own route, which answers with cashAction, so the message shows where the form was.
 */

/**
 * What a Caja tab needs from the API; each tab asks only for its parts. `shiftsQuery` filters
 * GET /caja/turnos (Cierres: desde and hasta, already checked by shiftDateFilter).
 */
export async function loadCash(
  token: string,
  want: { movements?: boolean; staff?: boolean; shifts?: boolean; shiftsQuery?: string; headers?: Record<string, string> },
): Promise<{ status: CashStatus | null; movements: Movement[]; staff: StaffUser[]; shifts: ShiftRow[] }> {
  const status = await settle(apiRequest<CashStatus>(token, '/caja/estado', { headers: want.headers }));
  // GET /caja/movimientos lists the current shift, open or counted (EN_ARQUEO).
  const hasShift = Boolean(status?.aperturaVigente);
  const open = status?.caja.estado === 'ABIERTA';
  const shiftsPath = want.shiftsQuery ? `/caja/turnos?${want.shiftsQuery}` : '/caja/turnos';
  const [movements, staff, shifts] = await Promise.all([
    want.movements && hasShift ? settle(apiRequest<Movement[]>(token, '/caja/movimientos')) : Promise.resolve(null),
    want.staff && open ? settle(apiRequest<StaffUser[]>(token, '/caja/turno/candidatos')) : Promise.resolve(null),
    want.shifts && status ? settle(apiRequest<ShiftRow[]>(token, shiftsPath)) : Promise.resolve(null),
  ]);
  return { status, movements: movements ?? [], staff: staff ?? [], shifts: shifts ?? [] };
}

const amount = (value: FormDataEntryValue | null) => parseArsNumber(value) ?? Number.NaN;

export async function cashAction({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  try {
    switch (intent) {
      case 'open': {
        const montoInicial = amount(form.get('montoInicial'));
        if (!(montoInicial >= 0)) return data<CashActionData>({ ok: false, message: 'Ingresá el monto inicial (puede ser 0).' }, { status: 400 });
        // BR-CASH-043 / D-CASH-25: a different amount from the last closing says why.
        const rawSuggested = String(form.get('montoSugerido') ?? '').trim();
        const suggested = rawSuggested ? Number(rawSuggested) : null;
        const motivoMontoInicial = String(form.get('motivoMontoInicial') ?? '').trim();
        if (openingNeedsReason(suggested, montoInicial) && motivoMontoInicial.length < 3) {
          return data<CashActionData>(
            { ok: false, message: 'El monto no coincide con el último cierre: escribí el motivo (al menos 3 caracteres).' },
            { status: 400 },
          );
        }
        await apiRequest(token, '/caja/apertura', {
          method: 'POST',
          body: JSON.stringify({ montoInicial, ...(motivoMontoInicial ? { motivoMontoInicial } : {}) }),
        });
        return data<CashActionData>({ ok: true, message: 'Caja abierta.' });
      }
      case 'movement': {
        const monto = amount(form.get('monto'));
        const tipo = String(form.get('tipo') ?? '');
        const descripcion = String(form.get('descripcion') ?? '').trim();
        const idempotencyKey = String(form.get('idempotencyKey') ?? '');
        if (!(monto > 0)) return data<CashActionData>({ ok: false, message: 'Ingresa un monto mayor a cero.' }, { status: 400 });
        // VAL-CASH-05: the API asks the same; checking here saves the round trip.
        if (REASON_REQUIRED.has(tipo) && descripcion.length < 3) {
          return data<CashActionData>(
            { ok: false, message: 'La descripción es obligatoria en Gasto, Egreso y Retiro (al menos 3 caracteres).' },
            { status: 400 },
          );
        }
        await apiRequest(token, '/caja/movimientos', {
          method: 'POST',
          // BR-CASH-031: the same key again returns the movement already recorded.
          body: JSON.stringify({
            tipo,
            monto,
            ...(descripcion ? { descripcion } : {}),
            ...(idempotencyKey ? { idempotencyKey } : {}),
          }),
        });
        return data<CashActionData>({ ok: true, message: 'Movimiento registrado.' });
      }
      case 'count': {
        const bills = billsFromForm(form);
        if (bills.error) return data<CashActionData>({ ok: false, message: 'Las cantidades de billetes tienen que ser números enteros.' }, { status: 400 });
        const typed = String(form.get('efectivoContado') ?? '').trim();
        // D-CASH-11: with a count by bill the total may be left empty; if both are typed they must match.
        const efectivoContado = typed ? amount(typed) : bills.lines.length ? bills.total : Number.NaN;
        if (bills.lines.length && efectivoContado !== bills.total) {
          return data<CashActionData>({ ok: false, message: `El detalle por billete suma ${formatMoney(bills.total)} y no coincide con el efectivo contado.` }, { status: 400 });
        }
        if (form.get('sinRelevo') === 'true') {
          if (!(efectivoContado >= 0)) {
            return data<CashActionData>({ ok: false, message: 'Ingresa el efectivo contado.' }, { status: 400 });
          }
          const motivoSinRelevo = String(form.get('motivoSinRelevo') ?? '').trim();
          if (motivoSinRelevo && motivoSinRelevo.length < 3) {
            return data<CashActionData>({ ok: false, message: 'El motivo tiene que tener al menos 3 caracteres.' }, { status: 400 });
          }
          const answer = await apiRequest<CashCountAnswer>(token, '/caja/arqueo', {
            method: 'POST',
            body: JSON.stringify({
              sinRelevo: true,
              efectivoContado,
              ...(motivoSinRelevo ? { motivoSinRelevo } : {}),
              ...(bills.lines.length ? { detalleBilletes: bills.lines } : {}),
            }),
          });
          return data<CashActionData>({
            ok: true,
            message: 'Arqueo registrado sin relevo. Ya podés cerrar la caja.',
            count: answer.arqueo,
            requiereAutorizacion: answer.requiereAutorizacion,
          });
        }
        const usuarioEntranteId = String(form.get('usuarioEntranteId') ?? '');
        // D-CASH-05: typed by whoever receives the cash.
        const pinEntrante = String(form.get('pinEntrante') ?? '');
        if (!/^\d{4}$/.test(pinEntrante)) {
          return data<CashActionData>({ ok: false, message: 'Quien recibe la caja tiene que escribir su PIN de 4 números.' }, { status: 400 });
        }
        if (!(efectivoContado >= 0) || !usuarioEntranteId) {
          return data<CashActionData>({ ok: false, message: 'Elige quién recibe el turno e ingresa el efectivo contado.' }, { status: 400 });
        }
        const answer = await apiRequest<CashCountAnswer>(token, '/caja/arqueo', {
          method: 'POST',
          body: JSON.stringify({ usuarioEntranteId, efectivoContado, pinEntrante, ...(bills.lines.length ? { detalleBilletes: bills.lines } : {}) }),
        });
        return data<CashActionData>({
          ok: true,
          message: 'Arqueo registrado.',
          count: answer.arqueo,
          requiereAutorizacion: answer.requiereAutorizacion,
        });
      }
      case 'authorize': {
        // D-06: the person who authorizes types their own credentials; they are sent once and never echoed back.
        const arqueoId = String(form.get('arqueoId') ?? '');
        const email = String(form.get('email') ?? '').trim();
        const password = String(form.get('password') ?? '');
        const motivo = String(form.get('motivo') ?? '').trim();
        // D-CASH-04: the same person may authorize the difference or reject it (with a reason).
        const reject = form.get('decision') === 'reject';
        if (reject && motivo.length < 3) {
          return data<CashActionData>(
            { ok: false, message: 'Para rechazar la diferencia escribí el motivo.', pendingCountId: arqueoId || undefined },
            { status: 400 },
          );
        }
        if (!arqueoId || !email || !password) {
          return data<CashActionData>(
            { ok: false, message: 'Ingresá el email y la contraseña de quien autoriza.', pendingCountId: arqueoId || undefined },
            { status: 400 },
          );
        }
        try {
          await apiRequest(token, `/caja/arqueo/${encodeURIComponent(arqueoId)}/${reject ? 'rechazar' : 'autorizar'}`, {
            method: 'PATCH',
            body: JSON.stringify({ email, password, ...(motivo ? { motivo } : {}) }),
          });
        } catch (error) {
          if (error instanceof ApiError) {
            return data<CashActionData>({ ok: false, message: error.message, pendingCountId: arqueoId }, { status: error.status });
          }
          throw error;
        }
        return data<CashActionData>({
          ok: true,
          message: reject
            ? 'Diferencia rechazada. La caja vuelve a estar abierta: revisá y volvé a contar.'
            : 'Diferencia autorizada. Ya podés cerrar la caja.',
        });
      }
      case 'reverse': {
        const movementId = String(form.get('movimientoId') ?? '');
        const motivo = String(form.get('motivo') ?? '').trim();
        if (!movementId || motivo.length < 3) {
          return data<CashActionData>({ ok: false, message: 'Para revertir un movimiento escribí el motivo.' }, { status: 400 });
        }
        await apiRequest(token, `/caja/movimientos/${encodeURIComponent(movementId)}/revertir`, {
          method: 'POST',
          body: JSON.stringify({ motivo }),
        });
        return data<CashActionData>({ ok: true, message: 'Movimiento revertido.' });
      }
      case 'settings': {
        const umbralDiferencia = amount(form.get('umbralDiferencia'));
        const inicioDiaHora = Number(form.get('inicioDiaHora') ?? 0);
        const fondoFijo = amount(form.get('fondoFijo'));
        if (!(fondoFijo >= 0)) {
          return data<CashActionData>({ ok: false, message: 'Ingresá un fondo fijo válido (puede ser 0).' }, { status: 400 });
        }
        if (!(umbralDiferencia >= 0)) {
          return data<CashActionData>({ ok: false, message: 'Ingresá un tope válido (puede ser 0).' }, { status: 400 });
        }
        if (!Number.isInteger(inicioDiaHora) || inicioDiaHora < 0 || inicioDiaHora > 23) {
          return data<CashActionData>({ ok: false, message: 'Elegí la hora en que empieza el día.' }, { status: 400 });
        }
        await apiRequest(token, '/caja/configuracion', { method: 'PUT', body: JSON.stringify({ umbralDiferencia, inicioDiaHora, fondoFijo }) });
        return data<CashActionData>({ ok: true, message: 'Configuración de caja guardada.' });
      }
      case 'close':
        await apiRequest(token, '/caja/cierre', { method: 'POST' });
        return data<CashActionData>({ ok: true, message: 'Caja cerrada.' });
      default:
        return data<CashActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data<CashActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}
