import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  NotFoundException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { type BranchScope, runInBranchScope } from './branch-scope';

/** The branch the panel works in: an id, or `todas`. */
export const BRANCH_HEADER = 'x-sucursal-id';
export const ALL_BRANCHES = 'todas';

type BranchRow = { id: string; estado: BranchScope['allowed'][number]['estado'] };
type MemberRow = {
  role: string;
  todasLasSucursales: boolean;
  MembershipSucursal: Array<{ sucursalId: string }>;
} | null;

/** BR-SUC-008/009: what the person reaches, and what they asked to see. Pure, for its tests. */
export function branchScopeFor(
  businessId: string,
  branches: BranchRow[],
  member: MemberRow,
  asked: string | undefined,
): BranchScope {
  // No active membership: nothing is reached (fails closed).
  const own = new Set(member?.MembershipSucursal.map((row) => row.sucursalId));
  const all = member !== null && (member.role === 'OWNER' || member.todasLasSucursales);
  const allowed = branches.filter((branch) => all || own.has(branch.id));
  if (!asked || asked === ALL_BRANCHES) {
    return { businessId, allowed, selected: allowed.length === 1 ? allowed[0].id : null };
  }
  // The same answer for a branch of another business, one that does not exist and one out of reach.
  if (!allowed.some((branch) => branch.id === asked)) {
    throw new NotFoundException({
      statusCode: 404,
      code: 'SUCURSAL_NO_DISPONIBLE',
      message: 'No encontramos esa sucursal.',
    });
  }
  return { businessId, allowed, selected: asked };
}

/**
 * SSD-SUC-001 §23 — fixes the branches of each request, after the guards. Reads them from the
 * database every time, never from the session: a change applies on the next request. An
 * interceptor and not a guard because it has to wrap the handler for the scope to reach it.
 */
@Injectable()
export class BranchScopeInterceptor implements NestInterceptor {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const request = context
      .switchToHttp()
      .getRequest<{ user?: AuthenticatedUser; headers: Record<string, unknown> }>();
    const user = request.user;
    if (user?.type !== 'usuario' || !user.businessId) return next.handle();
    const businessId = user.businessId;
    const db = this.prismaFactory.forCompany(businessId);
    const branches = await db.sucursal.findMany({
      where: { businessId },
      select: { id: true, estado: true },
    });
    // One branch: everything works as before branches existed.
    if (branches.length <= 1) return next.handle();
    const member = await db.membership.findFirst({
      where: { businessId, status: 'ACTIVE', User: { usuarioId: user.id } },
      select: {
        role: true,
        todasLasSucursales: true,
        MembershipSucursal: { select: { sucursalId: true } },
      },
    });
    const asked = request.headers[BRANCH_HEADER];
    const scope = branchScopeFor(
      businessId,
      branches,
      member,
      typeof asked === 'string' && asked ? asked : undefined,
    );
    return new Observable((subscriber) =>
      runInBranchScope(scope, () => next.handle().subscribe(subscriber)),
    );
  }
}
