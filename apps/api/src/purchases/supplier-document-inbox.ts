import { ConflictException, NotFoundException } from '@nestjs/common';
import type { PurchasesService } from './purchases.service';
import { lineCost, type CostRule } from './document-loading.service';

type Tx = Parameters<PurchasesService['receiveWithin']>[0];

/** A sheet of a «Por revisar» document as stored, ready to become the document's attachment. */
export type InboxSheet = { storageKey: string; mimeType: string; sizeBytes: number; hash: string };

/** Plan v2: a cost that moves more than this against the product's current cost is reviewed. */
export const PRICE_JUMP = 0.15;

/** A reading still «Leyendo» after this long was cut (the API restarted): it can be read again. */
export const STALE_READING_MS = 10 * 60 * 1000;

/** The part of a stored reading the exceptions look at (it went through JSON: numbers as strings). */
export type StoredReading = {
  preciosSinIva?: boolean | null;
  total?: number | null;
  percepciones?: number | null;
  encabezado?: { tipo?: string | null; cuitEmisor?: string | null } | null;
  receptor?: string | null;
  proveedor?: { id: string; nombre: string; activo: boolean } | null;
  repetido?: { fecha: string } | null;
  renglones?: Array<{
    descripcion?: string | null;
    cantidad?: number | null;
    costoUnitario?: number | null;
    alicuotaIva?: number | null;
    importe?: number | null;
    impuestoInterno?: number | null;
    producto?: { nombre: string; costo: string | number } | null;
    combo?: unknown;
  }>;
};

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);
const pct = (ratio: number) => `${ratio > 0 ? '+' : '−'}${Math.round(Math.abs(ratio) * 100)} %`;

/** What a line's printed amounts add to the document, with IVA when it is printed apart. */
function lineAmount(line: NonNullable<StoredReading['renglones']>[number], withoutIva: boolean) {
  const base =
    line.importe ?? (line.cantidad && line.costoUnitario ? line.cantidad * line.costoUnitario : 0);
  const iva = withoutIva ? 1 + (line.alicuotaIva ?? 21) / 100 : 1;
  return base * iva + (line.impuestoInterno ?? 0);
}

/** The lines whose cost moved more than PRICE_JUMP against the product's current cost. */
function priceJumps(reading: StoredReading, rule: CostRule): string[] {
  const jumps: string[] = [];
  for (const line of reading.renglones ?? []) {
    const current = Number(line.producto?.costo ?? 0);
    if (!line.producto || !(current > 0) || !line.costoUnitario) continue;
    const perUnitTax =
      line.impuestoInterno && line.cantidad ? line.impuestoInterno / line.cantidad : 0;
    const kept = lineCost(
      line.costoUnitario,
      line.alicuotaIva ?? 21,
      !!reading.preciosSinIva,
      rule,
      perUnitTax,
    ).costo.toNumber();
    const ratio = kept / current - 1;
    if (Math.abs(ratio) > PRICE_JUMP) jumps.push(`«${line.producto.nombre}» ${pct(ratio)}`);
  }
  return jumps;
}

/**
 * Plan v2 stage G, «revisión por excepción»: only what does not close is shown. A document
 * without exceptions can be confirmed as read; each exception is one sentence for the person.
 */
export function exceptionsOf(reading: StoredReading | null, rule: CostRule): string[] {
  if (!reading) return [];
  const notes: string[] = [];
  const cuit = reading.encabezado?.cuitEmisor;
  if (!reading.proveedor) {
    notes.push(cuit ? `El CUIT ${cuit} no está en tus proveedores.` : 'Falta elegir el proveedor.');
  } else if (!reading.proveedor.activo) {
    notes.push(`«${reading.proveedor.nombre}» está dado de baja.`);
  }
  const tipo = reading.encabezado?.tipo;
  if (tipo && tipo !== 'FACTURA' && tipo !== 'REMITO') {
    notes.push('Es una nota de crédito o de débito: va desde la orden, en «Factura y deuda».');
  }
  if (reading.receptor === 'OTRO') {
    notes.push('Está a nombre de otro CUIT: decidí si va al inventario.');
  }
  if (reading.repetido) {
    notes.push(
      `Ya cargaste este documento el ${reading.repetido.fecha.split('-').reverse().join('/')}.`,
    );
  }
  const lines = reading.renglones ?? [];
  const unmatched = lines.filter((l) => !l.producto && !l.combo).length;
  if (unmatched > 0) {
    notes.push(`${plural(unmatched, 'Un renglón', 'renglones')} sin producto.`);
  }
  const unsure = lines.filter((l) => !l.cantidad).length;
  if (unsure > 0) {
    notes.push(`${plural(unsure, 'Un renglón', 'renglones')} con la cantidad dudosa.`);
  }
  const jumps = priceJumps(reading, rule);
  if (jumps.length > 0) notes.push(`Costo distinto del actual: ${jumps.join(', ')}.`);
  const total = Number(reading.total ?? 0);
  if (total > 0 && lines.length > 0) {
    const sum =
      lines.reduce((acc, l) => acc + lineAmount(l, !!reading.preciosSinIva), 0) +
      Number(reading.percepciones ?? 0);
    if (Math.abs(sum - total) > Math.max(1, total * 0.005)) {
      notes.push('La suma de los renglones no da el total impreso.');
    }
  }
  return notes;
}

/**
 * Inside the load's transaction: the «Por revisar» document becomes the loaded one, and its
 * photos become the document's attachments (the files stay where they are).
 */
export async function takeFromInbox(
  tx: Tx,
  companyId: string,
  inboxId: string,
  documentId: string,
) {
  const item = await tx.bandejaDocumento.findFirst({
    where: { id: inboxId, businessId: companyId },
    select: { estado: true, hojas: true },
  });
  if (!item) throw new NotFoundException('Ese documento ya no está en «Por revisar».');
  if (item.estado === 'CARGADO' || item.estado === 'DESCARTADO') {
    throw new ConflictException('Ese documento de «Por revisar» ya se cargó o se descartó.');
  }
  await tx.bandejaDocumento.update({
    where: { id: inboxId },
    data: { estado: 'CARGADO', documentoId: documentId },
  });
  const sheets = (item.hojas as InboxSheet[] | null) ?? [];
  for (const [orden, sheet] of sheets.entries()) {
    await tx.documentoProveedorAdjunto.create({
      data: { businessId: companyId, documentoId: documentId, orden, ...sheet },
    });
  }
}
