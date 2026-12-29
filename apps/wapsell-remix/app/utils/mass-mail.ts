/** SSD-MAIL-001 v0.8 — Plataforma · Correo · Envíos masivos (D-MAIL-09..12 A). */

export type MassList = { id: string; nombre: string; createdAt: string; contactos: number };

export type MassContact = {
  id: string;
  email: string;
  nombre: string | null;
  createdAt: string;
  baja: boolean;
};

export type CampaignState = 'BORRADOR' | 'PROGRAMADA' | 'ENVIANDO' | 'ENVIADA' | 'CANCELADA';

export type CampaignCounts = {
  total: number;
  PENDIENTE: number;
  ENVIANDO: number;
  ENVIADO: number;
  ERROR: number;
  OMITIDO: number;
};

export type CampaignSummary = {
  id: string;
  asunto: string;
  estado: CampaignState;
  programadaPara: string | null;
  iniciadaEn: string | null;
  terminadaEn: string | null;
  createdAt: string;
  lista: { id: string; nombre: string };
  envios?: CampaignCounts;
};

export type Campaign = {
  id: string;
  listaId: string;
  asunto: string;
  html: string;
  estado: CampaignState;
  programadaPara: string | null;
  iniciadaEn: string | null;
  terminadaEn: string | null;
  lista: string;
  envios?: CampaignCounts;
};

export type MassStatus = { remitente: string | null; topeDiario: number };

/** The most a list import may weigh (the API's limit). */
export const IMPORT_MAX_BYTES = 1024 * 1024;

/** Where a campaign stands, in a few words. */
export function campaignStateText(
  campaign: Pick<CampaignSummary, 'estado' | 'programadaPara' | 'envios'>,
  when: (iso: string) => string,
): string {
  const counts = campaign.envios;
  switch (campaign.estado) {
    case 'BORRADOR':
      return 'Borrador';
    case 'PROGRAMADA':
      return campaign.programadaPara ? `Sale el ${when(campaign.programadaPara)}` : 'Programada';
    case 'ENVIANDO':
      return counts ? `Saliendo: ${counts.ENVIADO} de ${counts.total}` : 'Saliendo';
    case 'ENVIADA':
      return counts ? `Enviada a ${counts.ENVIADO} de ${counts.total}` : 'Enviada';
    default:
      return counts ? `Frenada: salió a ${counts.ENVIADO} de ${counts.total}` : 'Frenada';
  }
}

/** The people a campaign did not reach, and why, when there are any. */
export function campaignMissText(counts: CampaignCounts | undefined): string | null {
  if (!counts) return null;
  const parts: string[] = [];
  if (counts.ERROR) parts.push(`${counts.ERROR} con error`);
  if (counts.OMITIDO) parts.push(`${counts.OMITIDO} sin enviar (se dieron de baja o se frenó)`);
  return parts.length ? parts.join(' · ') : null;
}

/** What a list import added, in a sentence. */
export function importText(result: {
  agregados: number;
  repetidos: number;
  invalidas: number;
}): string {
  const parts = [
    result.agregados === 1 ? 'Agregamos 1 persona' : `Agregamos ${result.agregados} personas`,
  ];
  if (result.repetidos) parts.push(`${result.repetidos} ya estaban`);
  if (result.invalidas) parts.push(`${result.invalidas} líneas sin un correo válido`);
  return `${parts.join(', ')}.`;
}
