import {
  CUSTOMER_POLICY,
  canonicalRoleFor,
  isPermission,
  roleHasPermission,
  type Permission,
  type Role,
} from './canonical-permissions';
import {
  AUTHENTICATED,
  PROVIDER_WEBHOOK,
  resolveRequirement,
  type CanonicalRequest,
  type CanonicalRequirement,
} from './canonical-permission.decorator';

/**
 * The single authorization engine (Authorization spec §5.3; backlog #161).
 *
 * It resolves `role → matrix` (or the person's stored role, OR-B4-084) and decides every staff request from the endpoint's
 * `@CanonicalPermission` declaration. Since stage 5 (Owner, 2026-12-29) there is no other
 * decider: the legacy per-user permissions (`UsuarioPermiso`) and the RoleTemplate /
 * CapabilityGrant overrides are no longer read, and `AUTHZ_ENGINE_MODE=shadow` no longer exists.
 */

export type CanonicalDecision = 'ALLOW' | 'DENY' | 'NOT_APPLICABLE';

export interface CanonicalEvaluation {
  decision: CanonicalDecision;
  /** Canonical permissions the declaration requires (empty for policies). */
  required: readonly Permission[];
  canonicalRole: Role | null;
  reason:
    | 'ROLE_HAS_PERMISSION'
    | 'ROLE_LACKS_PERMISSION'
    | 'NOT_A_MEMBERSHIP_ROLE'
    | 'UNKNOWN_ROLE'
    | 'INACTIVE'
    | 'UNKNOWN_CODE'
    | 'UNDECLARED'
    | 'SELF_SERVICE'
    | 'CUSTOMER_POLICY'
    | 'PROVIDER_WEBHOOK'
    | 'PLATFORM_POLICY';
}

export interface EvaluationInput {
  /** AS-IS `RolUsuario` of the principal (Usuario.rol or Membership.role). */
  legacyRole: string | null | undefined;
  /** OR-B4-084: the permissions of their stored role; null or absent = the matrix decides. */
  storedPermissions?: readonly string[] | null;
  /** Whether the account / Membership is active. */
  active: boolean;
  /** Endpoint's `@CanonicalPermission`; `undefined` = the endpoint declares nothing. */
  declared: CanonicalRequirement | undefined;
  /** Raw request, for declarations that depend on the body. */
  request?: CanonicalRequest;
}

/**
 * Pure canonical decision. Unknown permissions, unknown roles and endpoints without a
 * declaration fail closed (AUTH-10). The role must hold ALL the declared permissions.
 */
export function evaluate(input: EvaluationInput): CanonicalEvaluation {
  const mappedRole = input.legacyRole ? canonicalRoleFor(input.legacyRole) : undefined;
  const canonicalRole = mappedRole ?? null;
  const none = { required: [] as readonly Permission[], canonicalRole };

  // AUTH-10: an endpoint with no declaration fails closed.
  if (input.declared === undefined) return { ...none, decision: 'DENY', reason: 'UNDECLARED' };

  const declared = resolveRequirement(input.declared, input.request ?? {});

  // Policy markers (non-permission policies).
  if (typeof declared === 'string') {
    if (declared === AUTHENTICATED) {
      return input.active
        ? { ...none, decision: 'ALLOW', reason: 'SELF_SERVICE' }
        : { ...none, decision: 'DENY', reason: 'INACTIVE' };
    }
    return {
      ...none,
      decision: 'NOT_APPLICABLE',
      reason:
        declared === CUSTOMER_POLICY
          ? 'CUSTOMER_POLICY'
          : declared === PROVIDER_WEBHOOK
            ? 'PROVIDER_WEBHOOK'
            : 'PLATFORM_POLICY',
    };
  }

  if (declared.length === 0 || !declared.every(isPermission)) {
    return { ...none, decision: 'DENY', reason: 'UNKNOWN_CODE' };
  }

  const base = { required: declared, canonicalRole };
  if (!input.active) return { ...base, decision: 'DENY', reason: 'INACTIVE' };
  if (mappedRole === undefined) return { ...base, decision: 'DENY', reason: 'UNKNOWN_ROLE' };
  if (mappedRole === null) return { ...base, decision: 'DENY', reason: 'NOT_A_MEMBERSHIP_ROLE' };
  const stored = input.storedPermissions;
  return declared.every((permission) =>
    stored ? stored.includes(permission) : roleHasPermission(mappedRole, permission),
  )
    ? { ...base, decision: 'ALLOW', reason: 'ROLE_HAS_PERMISSION' }
    : { ...base, decision: 'DENY', reason: 'ROLE_LACKS_PERMISSION' };
}
