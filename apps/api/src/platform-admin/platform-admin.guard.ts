import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';

export const PLATFORM_MFA_MESSAGE =
  'Para entrar a la plataforma tenés que pasar la verificación en dos pasos (MFA). Cerrá sesión y volvé a entrar con tu código.';

/**
 * Platform access is deliberately independent from business membership roles.
 * Configure PLATFORM_ADMIN_EMAILS as a comma-separated allowlist.
 * Missing configuration denies access (fail closed).
 *
 * SPEC-PLT-001 D-PLT-01 A: every platform route also needs a session that passed the second
 * factor (or a remembered device), even while MFA_PAUSED_UNTIL pauses it for the businesses.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user as AuthenticatedUser | undefined;

    if (!user || user.type !== 'usuario' || !user.email) {
      throw new ForbiddenException('Se requiere una identidad interna de Wapsell');
    }

    const allowedEmails = (process.env.PLATFORM_ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    if (allowedEmails.length === 0 || !allowedEmails.includes(user.email.toLowerCase())) {
      throw new ForbiddenException('No tienes permisos de administración de la plataforma');
    }

    if (user.mfa !== true) {
      throw new ForbiddenException(PLATFORM_MFA_MESSAGE);
    }

    return true;
  }
}
