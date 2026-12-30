import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

const CACHE_MS = 60_000;
const MAX_PAUSE_MS = 45 * 24 * 60 * 60 * 1000;

/** The Wapsell administrators (same list as PlatformAdminGuard). */
export function platformAdminEmails(): Set<string> {
  return new Set(
    (process.env.PLATFORM_ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Testing pause: while the instant in MFA_PAUSED_UNTIL (ISO date) is ahead, no Business account is
 * asked for the second factor; a Wapsell platform administrator with a factor already turned on
 * still is (D-PLT-01 A), so that their session can open the platform. It ends by itself. A missing or unreadable value, or one further
 * away than MAX_PAUSE_MS, is not a pause: a typo never leaves the second factor off.
 */
export function mfaIsPaused(now = Date.now()): boolean {
  const until = Date.parse(process.env.MFA_PAUSED_UNTIL ?? '');
  return until > now && until - now <= MAX_PAUSE_MS;
}

/**
 * OR-B4-044, OR-B4-073 — who must pass the second factor to use a session: a Wapsell platform
 * administrator, always, and anyone else who turned it on by choice. No Business role requires it.
 * Answers are cached for a minute per account (the check runs on every request).
 */
@Injectable()
export class MfaPolicyService {
  private readonly cache = new Map<string, { value: boolean; until: number }>();

  constructor(private readonly prisma: PrismaService) {}

  forget(usuarioId: string) {
    this.cache.delete(usuarioId);
    this.cache.delete(`pausa:${usuarioId}`);
  }

  async requiresMfa(usuarioId: string, now = Date.now()): Promise<boolean> {
    const paused = mfaIsPaused(now);
    const key = paused ? `pausa:${usuarioId}` : usuarioId;
    const hit = this.cache.get(key);
    if (hit && hit.until > now) return hit.value;
    const value = paused
      ? await this.platformAdminWithFactor(usuarioId)
      : await this.compute(usuarioId);
    this.cache.set(key, { value, until: now + CACHE_MS });
    return value;
  }

  /**
   * D-PLT-01 A during the pause: the platform only takes a session that passed the second factor,
   * so a platform administrator who already turned it on is asked for the code at sign-in. One who
   * has not signs in as before and turns it on from «Mi cuenta» (that session then opens the platform).
   */
  private async platformAdminWithFactor(usuarioId: string): Promise<boolean> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { email: true },
    });
    if (!usuario || !platformAdminEmails().has(usuario.email.toLowerCase())) return false;
    const factor = await this.prisma.mfaFactor.findUnique({
      where: { usuarioId },
      select: { confirmedAt: true },
    });
    return Boolean(factor?.confirmedAt);
  }

  private async compute(usuarioId: string): Promise<boolean> {
    const factor = await this.prisma.mfaFactor.findUnique({
      where: { usuarioId },
      select: { confirmedAt: true },
    });
    return Boolean(factor?.confirmedAt) || this.isMandatory(usuarioId);
  }

  /** Only the Wapsell platform administrators cannot turn it off (OR-B4-073). */
  async isMandatory(usuarioId: string): Promise<boolean> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { email: true },
    });
    return Boolean(usuario && platformAdminEmails().has(usuario.email.toLowerCase()));
  }
}
