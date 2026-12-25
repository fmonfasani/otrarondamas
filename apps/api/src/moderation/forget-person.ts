import type { Prisma } from '@prisma/client';
import { withoutTheirWords, type ReportCopy } from './report-copy';

/**
 * OR-B4-065 — a person deletes their account (CompradorService.deleteAccount, inside its
 * transaction). The reports they sent stay without what they wrote in them, and nobody can tell
 * they were theirs. The reports about them, as a creator or as a customer, keep no copy of their
 * profile nor of their chat, and the open ones are closed: nothing is left to suspend.
 */
export async function forgetPersonInReports(
  tx: Prisma.TransactionClient,
  person: { compradorId: string; clienteIds: string[]; persons: string[] },
  now: Date,
): Promise<void> {
  const sent = {
    OR: [{ compradorId: person.compradorId }, { clienteId: { in: person.clienteIds } }],
  };
  const chats = await tx.reporte.findMany({
    where: { ...sent, tipo: 'CHAT' },
    select: { id: true, contenido: true },
  });
  for (const { id, contenido } of chats) {
    const copy = withoutTheirWords(contenido as unknown as ReportCopy);
    await tx.reporte.update({
      where: { id },
      data: { contenido: copy as unknown as Prisma.JsonObject },
    });
  }
  await tx.reporte.updateMany({ where: sent, data: { detalle: '' } });

  const about = {
    OR: [{ creadorId: { in: person.persons } }, { reportadoId: { in: person.clienteIds } }],
  };
  await tx.reporte.updateMany({ where: about, data: { contenido: { borrado: true } } });
  await tx.reporte.updateMany({
    where: { ...about, estado: 'ABIERTO' },
    data: { estado: 'DESCARTADO', resolucion: 'La persona borró su cuenta.', resueltoAt: now },
  });
}
