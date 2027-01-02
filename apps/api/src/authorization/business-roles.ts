import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { canonicalRoleFor } from './canonical-permissions';
import type { CanonicalEvaluation } from './authorization-engine';
import { ROLE_TEMPLATES, type RoleTemplate } from './role-templates';

/**
 * Gives a Business its 8 role templates (OR-B4-060 stage C). Idempotent: existing roles and
 * permissions are kept as they are. Called inside the transaction that creates a Business.
 */
export async function ensureRoleTemplates(tx: Prisma.TransactionClient, businessId: string) {
  await createTemplateRows(tx, businessId, ROLE_TEMPLATES);
}

/** The rows of some templates, with their permissions; whatever exists is kept as it is. */
export async function createTemplateRows(
  tx: Prisma.TransactionClient,
  businessId: string,
  templates: ReadonlyArray<RoleTemplate & { descripcion?: string }>,
) {
  await tx.rolNegocio.createMany({
    data: templates.map((t) => ({
      businessId,
      codigo: t.codigo,
      nombre: t.nombre,
      descripcion: t.descripcion ?? null,
      base: t.base,
      plantilla: true,
      fijo: t.fijo,
    })),
    skipDuplicates: true,
  });
  const roles = await tx.rolNegocio.findMany({
    where: { businessId, codigo: { in: templates.map((t) => t.codigo) } },
    select: { id: true, codigo: true },
  });
  const idOf = new Map(roles.map((r) => [r.codigo, r.id]));
  await tx.rolNegocioPermiso.createMany({
    data: templates.flatMap((t) =>
      t.permisos.map((permiso) => ({ businessId, rolId: idOf.get(t.codigo) as string, permiso })),
    ),
    skipDuplicates: true,
  });
}

/** Kill switch: BUSINESS_ROLES_SHADOW=off stops the comparison (no deploy needed to revert). */
export function businessRolesShadowEnabled(env: NodeJS.ProcessEnv = process.env) {
  return env.BUSINESS_ROLES_SHADOW?.trim().toLowerCase() !== 'off';
}

const CACHE_MS = 60_000;

function outcome(allowed: boolean | null) {
  if (allowed === null) return 'NO_ROLE_ROWS';
  return allowed ? 'ALLOW' : 'DENY';
}

export interface BusinessRoleShadowInput {
  businessId: string | null | undefined;
  legacyRole: string | null | undefined;
  principalId: string;
  evaluation: CanonicalEvaluation | undefined;
}

/**
 * OR-B4-060 stage C1 — shadow comparison. The current matrix keeps deciding; this checks what
 * the Business's own role rows (RolNegocio) would decide for the same request and logs any
 * difference («authz.business-roles.divergence»). It never awaits on the request path, never
 * throws and never changes the outcome. Logs carry ids, codes and roles only.
 */
@Injectable()
export class BusinessRolesShadow {
  private readonly logger = new Logger('BusinessRolesShadow');
  private readonly cache = new Map<string, { at: number; roles: Map<string, Set<string>> }>();

  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** Fire and forget: the request does not wait for it. */
  observe(input: BusinessRoleShadowInput): void {
    if (!businessRolesShadowEnabled()) return;
    void this.compare(input).catch(() => undefined);
  }

  /** The comparison itself (exported for tests). Returns the divergence it logged, if any. */
  async compare(input: BusinessRoleShadowInput) {
    const { evaluation, businessId } = input;
    if (!evaluation || !businessId) return null;
    if (evaluation.decision === 'NOT_APPLICABLE') return null;
    // Only decisions that depend on the role's permissions are comparable.
    if (
      evaluation.reason !== 'ROLE_HAS_PERMISSION' &&
      evaluation.reason !== 'ROLE_LACKS_PERMISSION'
    ) {
      return null;
    }
    const role = input.legacyRole ? canonicalRoleFor(input.legacyRole) : null;
    if (!role) return null;

    const roles = await this.rolesOf(businessId);
    const held = roles.get(role);
    const required = evaluation.required;
    const businessAllowed = held ? required.every((p) => held.has(p)) : null;
    const currentAllowed = evaluation.decision === 'ALLOW';
    if (businessAllowed === currentAllowed) return null;

    const divergence = {
      event: 'authz.business-roles.divergence',
      businessId,
      principalId: input.principalId,
      role,
      required,
      current: currentAllowed ? 'ALLOW' : 'DENY',
      business: outcome(businessAllowed),
    };
    this.logger.warn(JSON.stringify(divergence));
    return divergence;
  }

  private async rolesOf(businessId: string) {
    const hit = this.cache.get(businessId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.roles;
    const rows = await this.prismaFactory.forCompany(businessId).rolNegocio.findMany({
      where: { activo: true },
      select: { codigo: true, Permisos: { select: { permiso: true } } },
    });
    const roles = new Map(rows.map((r) => [r.codigo, new Set(r.Permisos.map((p) => p.permiso))]));
    this.cache.set(businessId, { at: Date.now(), roles });
    return roles;
  }
}
