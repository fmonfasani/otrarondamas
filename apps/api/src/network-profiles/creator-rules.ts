/**
 * SSD-CRE-001 — the pure rules of a creator's showcase (BR-CRE-002/005/006 and §5 limits), shared
 * by the service and its unit tests. The database repeats `https://`, lengths and enums as CHECKs
 * (migration 20261218050000); the domain list and the counts live only here.
 */
export const MAX_REDES = 6;
export const MAX_RUBROS = 3;
export const MAX_SERVICIOS_ACTIVOS = 12;
export const MAX_PORTFOLIO = 24;

export const REDES = ['INSTAGRAM', 'TIKTOK', 'YOUTUBE', 'FACEBOOK', 'X', 'OTRA'] as const;
export type Red = (typeof REDES)[number];

export const FORMATOS = [
  'POST',
  'REEL',
  'HISTORIA',
  'VIDEO_LARGO',
  'EVENTO',
  'RESENA',
  'OTRO',
] as const;

/** D-CRE-06 A: each network accepts only its own domains (and their subdomains). */
const NETWORK_DOMAINS: Record<Exclude<Red, 'OTRA'>, readonly string[]> = {
  INSTAGRAM: ['instagram.com'],
  TIKTOK: ['tiktok.com'],
  YOUTUBE: ['youtube.com', 'youtu.be'],
  FACEBOOK: ['facebook.com', 'fb.com'],
  X: ['x.com', 'twitter.com'],
};

/** Known networks plus a few creator hubs, for «OTRA» (Twitch, Kick, Threads, LinkedIn, Spotify). */
const OTHER_DOMAINS = [
  'twitch.tv',
  'kick.com',
  'threads.net',
  'linkedin.com',
  'spotify.com',
  'pinterest.com',
  ...Object.values(NETWORK_DOMAINS).flat(),
];

/** D-CRE-06: link shorteners hide where they lead, so they are never accepted. */
const SHORTENERS = [
  'bit.ly',
  'tinyurl.com',
  't.co',
  'goo.gl',
  'ow.ly',
  'is.gd',
  'buff.ly',
  'cutt.ly',
  'rebrand.ly',
  'shorturl.at',
  'linktr.ee',
];

const matches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

/** The https URL's lowercase host, or null when it is not a plain https URL. */
export function httpsHost(raw: string): string | null {
  if (raw.length > 500) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  return host.includes('.') ? host : null;
}

/** BR-CRE-006: a network link must be https, on that network's domain, never a shortener. */
export function isAllowedNetworkUrl(red: Red, raw: string): boolean {
  const host = httpsHost(raw);
  if (!host || SHORTENERS.some((d) => matches(host, d))) return false;
  const allowed = red === 'OTRA' ? OTHER_DOMAINS : NETWORK_DOMAINS[red];
  return allowed.some((d) => matches(host, d));
}

/** BR-CRE-005/006: a portfolio link can be any https page, but not a shortener. */
export function isAllowedPortfolioUrl(raw: string): boolean {
  const host = httpsHost(raw);
  return host !== null && !SHORTENERS.some((d) => matches(host, d));
}

export type ShowcaseChecklist = {
  titular: string;
  rubros: number;
  redes: number;
  serviciosActivos: number;
};

/** BR-CRE-002: what is still missing to publish (empty = ready). */
export function missingToPublish(s: ShowcaseChecklist): string[] {
  const missing: string[] = [];
  if (!s.titular.trim()) missing.push('TITULAR');
  if (s.rubros < 1) missing.push('RUBRO');
  if (s.redes < 1) missing.push('RED');
  if (s.serviciosActivos < 1) missing.push('SERVICIO');
  return missing;
}
