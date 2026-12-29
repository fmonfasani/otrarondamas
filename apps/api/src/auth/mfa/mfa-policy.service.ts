import { Injectable } from '@nestjs/common';
import { MembershipStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

const CACHE_MS = 60_000;
const MAX_PAUSE_MS = 45 * 24 * 60 * 60 * 1000;
const ROLES_THAT_NEED_MFA = new Set(['OWNER', 'ADMIN']);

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
 * OR-B3-014, OR-B4-009, OR-B4-044 — who must pass the second factor to use a session:
 * an Owner or Admin of any Business (active Membership, or the legacy role while both models
 * coexist), a Wapsell platform administrator, and anyone who turned MFA on by choice.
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
    return Boolean(factor?.confirmedAt) || this.requiredByRole(usuarioId);
  }

  /** Required by role or platform access, regardless of a factor turned on by choice. */
  async requiredByRole(usuarioId: string): Promise<boolean> {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { email: true, rol: true },
    });
    if (!usuario) return false;
    if (ROLES_THAT_NEED_MFA.has(usuario.rol)) return true;
    if (platformAdminEmails().has(usuario.email.toLowerCase())) return true;
    const managing = await this.prisma.membership.count({
      where: {
        status: MembershipStatus.ACTIVE,
        role: { in: ['OWNER', 'ADMIN'] },
        User: { usuarioId },
      },
    });
    return managing > 0;
  }
}
