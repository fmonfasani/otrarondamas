import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { RoleHolder } from '../authorization/canonical-permissions';
import { risksAdded } from '../authorization/risky-combinations';

/** The panel asks for the reason when the API answers this code. */
export const RISKY_COMBINATION = 'COMBINACION_RIESGOSA';

/**
 * OR-B4-088 D-PRO-04 A — a risky combination the person did not have before is allowed, but only
 * the Owner decides it, and writes why. `known` are the sets that already had theirs.
 */
export function reasonForRisk(
  actor: RoleHolder,
  after: readonly string[],
  known: ReadonlyArray<readonly string[]>,
  motivo?: string,
): { motivo: string | null; riesgos: string[] } {
  const risks = risksAdded(after, ...known);
  if (risks.length === 0) return { motivo: null, riesgos: [] };
  const sentence = `Con esa combinación ${risks.map((r) => r.riesgo).join('; también ')}.`;
  if (actor.role !== 'OWNER') {
    throw new ForbiddenException(`${sentence} La tiene que dar el Owner.`);
  }
  const reason = motivo?.trim() ?? '';
  if (reason.length < 5) {
    throw new ConflictException({
      code: RISKY_COMBINATION,
      message: `${sentence} Si igual querés seguir, escribí el motivo: queda en la auditoría.`,
      riesgos: risks.map(({ id, riesgo }) => ({ id, riesgo })),
    });
  }
  return { motivo: reason, riesgos: risks.map((r) => r.id) };
}

/** The writer of a transaction, company-scoped or not. */
interface ProfileWriter {
  membershipPerfil: {
    updateMany(args: Prisma.MembershipPerfilUpdateManyArgs): PromiseLike<{ count: number }>;
  };
}

/** Ends added profiles (logical): they stop counting on the next request. */
export function closeProfiles(
  tx: ProfileWriter,
  businessId: string,
  where: Prisma.MembershipPerfilWhereInput,
) {
  return tx.membershipPerfil.updateMany({
    where: { ...where, businessId, bajaAt: null },
    data: { bajaAt: new Date() },
  });
}
