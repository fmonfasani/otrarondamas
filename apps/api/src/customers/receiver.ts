import { BadRequestException } from '@nestjs/common';
import type { CondicionIvaReceptor, TipoDocumentoReceptor } from '@prisma/client';
import { isValidCuit } from '../arca/cuit';

/**
 * D-CUS-03 A — who receives the invoice. ARCA takes the document type (80 CUIT, 86 CUIL, 87 CDI,
 * 96 DNI) with its number, and the IVA condition from a closed list. Type and number go together:
 * one without the other is refused, and an empty number clears both.
 */
export interface ReceiverInput {
  tipoDocumento?: TipoDocumentoReceptor | null;
  numeroDocumento?: string | null;
  condicionIvaReceptor?: CondicionIvaReceptor | null;
  razonSocial?: string | null;
}

type Saved = Pick<ReceiverInput, 'tipoDocumento' | 'numeroDocumento'>;

/** The fields to write, checked. Only what the caller sent is returned. */
export function receiverFields(input: ReceiverInput, saved: Saved = {}): ReceiverInput {
  const out: ReceiverInput = {};
  if ('razonSocial' in input && input.razonSocial !== undefined) {
    out.razonSocial = input.razonSocial?.trim() || null;
  }
  if ('condicionIvaReceptor' in input && input.condicionIvaReceptor !== undefined) {
    out.condicionIvaReceptor = input.condicionIvaReceptor ?? null;
  }
  const sentType = input.tipoDocumento !== undefined;
  const sentNumber = input.numeroDocumento !== undefined;
  if (!sentType && !sentNumber) return out;

  const number = sentNumber
    ? (input.numeroDocumento ?? '').replace(/[\s.-]/g, '')
    : (saved.numeroDocumento ?? '');
  const type = sentType ? (input.tipoDocumento ?? null) : (saved.tipoDocumento ?? null);
  if (!number && (sentNumber || !type))
    return { ...out, tipoDocumento: null, numeroDocumento: null };
  if (!number) throw new BadRequestException('Escribí el número de documento.');
  if (!type) throw new BadRequestException('Elegí el tipo de documento.');
  if (type === 'DNI') {
    if (!/^\d{7,8}$/.test(number)) throw new BadRequestException('El DNI lleva 7 u 8 números.');
  } else if (!/^\d{11}$/.test(number) || !isValidCuit(number)) {
    throw new BadRequestException(`El ${type} no es válido: revisá los 11 números.`);
  }
  return { ...out, tipoDocumento: type, numeroDocumento: number };
}
