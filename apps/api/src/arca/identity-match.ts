/**
 * OR-B4-059 — whether a dossier's DNI belongs to the person, from what ARCA's padrón A13 says.
 * Pure, so it is unit-testable.
 */
import type { A13Person } from './arca-a13';

export type IdentityState = 'VERIFICADA' | 'NO_COINCIDE' | 'NO_ENCONTRADA' | 'PENDIENTE';
export type IdentityResult = {
  estado: IdentityState;
  cuil: string | null;
  nombreArca: string | null;
  motivo: string | null;
};

/** Particles that alone never make two surnames the same person. */
const PARTICLES = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y', 'DI', 'DA', 'VAN', 'VON']);

/** Upper case, no accents (Ñ kept), only letters: «Gómez-Paz» → ["GOMEZ", "PAZ"]. */
export function nameWords(text: string): string[] {
  return text
    .toUpperCase()
    .replaceAll('Ñ', '\u0000')
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .replaceAll('\u0000', 'Ñ')
    .split(/[^A-ZÑ]+/)
    .filter((w) => w.length > 1 && !PARTICLES.has(w));
}

/**
 * Rule D3 (Owner, 2026-12-01): ignoring accents and case, the name matches when one word of
 * ARCA's surname and one of its given names are in the name the person gave. «Lucas Ferreyra»
 * matches FERREYRA / LUCAS MARTIN.
 */
export function namesMatch(
  declared: string,
  person: Pick<A13Person, 'nombre' | 'apellido'>,
): boolean {
  const words = new Set(nameWords(declared));
  const surname = nameWords(person.apellido);
  const given = nameWords(person.nombre);
  return surname.some((w) => words.has(w)) && given.some((w) => words.has(w));
}

const fullName = (p: A13Person) => [p.apellido, p.nombre].filter(Boolean).join(' ') || null;

/**
 * The outcome for a DNI given the people ARCA lists for it (a DNI may have more than one key):
 * VERIFICADA when one of them is active, alive and has the person's name; otherwise NO_COINCIDE
 * with the reason, preferring the person whose name matches.
 */
export function decideIdentity(declared: string, people: A13Person[]): IdentityResult {
  if (people.length === 0) {
    return {
      estado: 'NO_ENCONTRADA',
      cuil: null,
      nombreArca: null,
      motivo: 'ARCA no tiene a nadie con ese DNI.',
    };
  }
  const named = people.filter((p) => namesMatch(declared, p));
  const ok = named.find((p) => p.activo && !p.fallecido);
  if (ok) return { estado: 'VERIFICADA', cuil: ok.cuil, nombreArca: fullName(ok), motivo: null };
  const dead = named.find((p) => p.fallecido);
  if (dead) {
    return {
      estado: 'NO_COINCIDE',
      cuil: dead.cuil,
      nombreArca: fullName(dead),
      motivo: 'ARCA informa a esa persona como fallecida.',
    };
  }
  const inactive = named.find((p) => !p.activo);
  if (inactive) {
    return {
      estado: 'NO_COINCIDE',
      cuil: inactive.cuil,
      nombreArca: fullName(inactive),
      motivo: 'El CUIL de ese DNI está inactivo en ARCA.',
    };
  }
  const other = people[0];
  return {
    estado: 'NO_COINCIDE',
    cuil: other.cuil,
    nombreArca: fullName(other),
    motivo: 'El nombre no coincide con el que figura en ARCA para ese DNI.',
  };
}
