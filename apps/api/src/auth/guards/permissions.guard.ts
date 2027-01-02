import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth.types';
import { evaluate } from '../../authorization/authorization-engine';
import { WITH_STORED_ROLE, storedPermissionsOf } from '../../authorization/canonical-permissions';
import { BusinessRolesShadow } from '../../authorization/business-roles';
import {
  isPolicyMarker,
  readCanonicalRequirement,
} from '../../authorization/canonical-permission.decorator';

/**
 * The single staff authorization guard (Authorization spec §5.3, #161 stage 5).
 * It must always be applied AFTER JwtAuthGuard, because it depends on request.user
 * already populated by the JWT strategy.
 *
 * Every routed endpoint declares `@CanonicalPermission` (AUTH-10, endpoint-policy-coverage).
 * A staff permission is decided by the role matrix; the role and the active flag are read from
 * the database on every request, never from the JWT, so a role change or a deactivation takes
 * effect on the next request. Policy markers (self-service, customer, provider webhook,
 * platform) are decided by their own guards. An endpoint with no declaration fails closed.
 *
 * D-06 note: the 'owner authorization' mechanism for specific exceptions
 * (PIN or other) is separate from this guard.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    // OR-B4-060 C1: for whoever only has a fixed role, compares with the Business's own role rows; never decides.
    @Optional() private readonly businessRoles?: BusinessRolesShadow,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const declared = readCanonicalRequirement(context);
    const staffPermission = declared !== undefined && !isPolicyMarker(declared);
    const request = context.switchToHttp().getRequest();
    const user = request?.user as AuthenticatedUser | undefined;

    if (!user) {
      // Public routes carry no user; a staff permission without a session is refused.
      if (staffPermission) throw new UnauthorizedException('Sesión no autenticada');
      return true;
    }
    if (user.type !== 'usuario') {
      // Customers hold no staff permissions (StaffIdentityGuard also refuses them).
      if (staffPermission) {
        throw new ForbiddenException('Los clientes no pueden acceder a endpoints internos');
      }
      return true;
    }
    if (isPolicyMarker(declared)) return true;

    const currentUser = await this.prisma.usuario.findUnique({
      where: { id: user.id },
      select: { activo: true, rol: true, ...WITH_STORED_ROLE },
    });
    if (!currentUser || !currentUser.activo) {
      throw new UnauthorizedException('La cuenta ya no está activa');
    }
    // OR-B4-084: a stored role decides for whoever holds one, plus the profiles added to it
    // (OR-B4-088); the matrix for the rest.
    const storedPermissions = storedPermissionsOf(currentUser);
    const evaluation = evaluate({
      legacyRole: currentUser.rol,
      storedPermissions,
      active: true,
      declared,
      request,
    });
    if (!storedPermissions) {
      this.businessRoles?.observe({
        businessId: user.businessId,
        legacyRole: currentUser.rol,
        principalId: user.id,
        evaluation,
      });
    }
    if (evaluation.decision !== 'ALLOW') {
      const required = evaluation.required.length
        ? evaluation.required.join(', ')
        : 'una política declarada';
      throw new ForbiddenException(`Requiere ${required}`);
    }
    return true;
  }
}
