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

/** SSD-MAIL-001 v0.9 (D-MAIL-14 A): a repeating campaign leaves a new draft every week or month. */
export type Repeat = 'NUNCA' | 'SEMANAL' | 'MENSUAL';

export const REPEAT_OPTIONS: [Repeat, string][] = [
  ['NUNCA', 'No se repite'],
  ['SEMANAL', 'Cada semana'],
  ['MENSUAL', 'Cada mes'],
];

/** «se repite cada semana», or null. */
export function repeatText(repetir: Repeat | undefined): string | null {
  if (repetir === 'SEMANAL') return 'Se repite cada semana';
  if (repetir === 'MENSUAL') return 'Se repite cada mes';
  return null;
}

export const asRepeat = (value: string): Repeat =>
  REPEAT_OPTIONS.find(([key]) => key === value)?.[0] ?? 'NUNCA';

/** SSD-MAIL-001 v0.9 (D-MAIL-13 A) — a list's welcome and series. */
export type SeriesStep = {
  id: string;
  dias: number;
  asunto: string;
  createdAt: string;
  enviados: number;
  /** v0.11 (D-MAIL-19): how many opened it, as Resend reports it. */
  abiertos?: number;
};
export type Series = { activa: boolean; activadaEn: string | null; pasos: SeriesStep[] };
export type SeriesStepFull = { id: string; dias: number; asunto: string; html: string };
export const STEPS_MAX = 10;
export const STEP_DAYS_MAX = 365;

/** «Al entrar» for the welcome; «A los 3 días» for the others. */
export function stepWhen(dias: number): string {
  if (dias === 0) return 'Al entrar (bienvenida)';
  return dias === 1 ? 'Al día siguiente' : `A los ${dias} días`;
}

export type CampaignCounts = {
  total: number;
  PENDIENTE: number;
  ENVIANDO: number;
  ENVIADO: number;
  ERROR: number;
  OMITIDO: number;
  /** v0.11 (D-MAIL-19): how many opened it and how many touched a link. */
  abiertos?: number;
  conClic?: number;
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
  repetir?: Repeat;
  sugeridaPara?: string | null;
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
  repetir?: Repeat;
  siguienteEn?: string | null;
  sugeridaPara?: string | null;
};

export type MassStatus = { remitente: string | null; topeDiario: number };

/** The most a list import may weigh (the API's limit). */
export const IMPORT_MAX_BYTES = 1024 * 1024;

/** Where a campaign stands, in a few words. */
export function campaignStateText(
  campaign: Pick<CampaignSummary, 'estado' | 'programadaPara' | 'envios'> & {
    sugeridaPara?: string | null;
  },
  when: (iso: string) => string,
): string {
  const counts = campaign.envios;
  switch (campaign.estado) {
    case 'BORRADOR':
      // D-MAIL-14 A: the new draft a repeating campaign left, waiting to be reviewed.
      return campaign.sugeridaPara
        ? `Borrador para revisar (va el ${when(campaign.sugeridaPara)})`
        : 'Borrador';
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

/**
 * SSD-MAIL-001 v0.11 (D-MAIL-19) — «La abrieron 12 de 28 (43 %) · 3 tocaron un enlace», or null
 * before anything went out. An estimate: some programs block the picture that counts the opens.
 */
export function openText(counts: CampaignCounts | undefined): string | null {
  const sent = counts?.ENVIADO ?? 0;
  if (!sent) return null;
  const opened = counts?.abiertos ?? 0;
  const clicked = counts?.conClic ?? 0;
  const share = Math.round((opened / sent) * 100);
  const opens = `La abrieron ${opened} de ${sent} (${share} %)`;
  if (!clicked) return opens;
  const who = clicked === 1 ? '1 tocó' : `${clicked} tocaron`;
  return `${opens} · ${who} un enlace`;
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
