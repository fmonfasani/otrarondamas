/**
 * SSD-PRF-001 — the pure rules of a network profile (BR-PRF-002..004), shared by the service and
 * its unit tests. The database repeats the alias format as a CHECK (migration 20261218040000).
 */
export const ALIAS_CHANGE_DAYS = 30;
export const ALIAS_RESERVE_DAYS = 90;
export const ADULT_AGE = 18;

/** Words of the platform that nobody takes as an alias (D-PRF-04; store slugs are checked apart). */
export const RESERVED_ALIASES = new Set([
  'wapsell',
  'admin',
  'soporte',
  'tienda',
  'panel',
  'api',
  'ayuda',
  'red',
  'plataforma',
]);

/** Lowercase, trimmed, without a leading «@». */
export function normalizeAlias(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

/** BR-PRF-002: 3-30 of [a-z0-9._], not starting or ending with a dot, no «..». */
export function isValidAlias(alias: string): boolean {
  if (alias.length < 3 || alias.length > 30) return false;
  if (!/^[a-z0-9._]+$/.test(alias)) return false;
  return !alias.startsWith('.') && !alias.endsWith('.') && !alias.includes('..');
}

/** BR-PRF-004: completed years at `now` (birth dates are calendar dates, read in UTC). */
export function ageAt(birth: Date, now: Date): number {
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < birth.getUTCMonth() ||
    (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** BR-PRF-003: the alias can change once every 30 days. */
export function canChangeAlias(lastChange: Date | null, now: Date): boolean {
  return !lastChange || now.getTime() - lastChange.getTime() >= ALIAS_CHANGE_DAYS * 86_400_000;
}

export const CAPABILITY_TYPES = ['CREADOR', 'CANDIDATO'] as const;
export type CapabilityType = (typeof CAPABILITY_TYPES)[number];
