import type { PlanWapsell, Prisma } from '@prisma/client';
import { ensureRoleTemplates } from '../authorization/business-roles';
import { claimStaffUser } from '../auth/person';
import { subscriptionsOn } from '../suscripcion/suscripcion-rules';

export type NewBusiness = {
  nombre: string;
  slug: string;
  ownerNombre: string;
  ownerEmail: string;
  fondoFijo?: number;
  passwordHash?: string | null;
  /**
   * OR-B4-075: the Business pays its Wapsell plan (it registered itself). It starts paused (once
   * Wapsell takes plan payments): the Owner enters the card first, and the store opens with it.
   */
  cobraPlan?: boolean;
  /** The plan it starts with (OR-B4-075: the one Wapsell gave it to pay). */
  plan?: PlanWapsell;
};

/** Store addresses: lowercase letters, numbers and dashes; 3 to 40 characters. */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Creates (or completes) a Business with its Owner, idempotently, inside the caller's
 * transaction: Empresa + Caja + Usuario (OWNER, dossier approved) + User + Membership
 * (OWNER, ACTIVE) + UserEmpresa. Shared by the `business:create` script and Wapsell platform
 * administration (OR-B4-039), so both create exactly the same thing.
 */
export async function createBusinessWithOwner(tx: Prisma.TransactionClient, input: NewBusiness) {
  const ownerEmail = input.ownerEmail.trim();
  const empresa =
    (await tx.empresa.findUnique({ where: { slug: input.slug } })) ??
    (await tx.empresa.create({
      data: {
        nombre: input.nombre,
        slug: input.slug,
        configuracion: {},
        ...(input.plan ? { plan: input.plan } : {}),
        ...(input.cobraPlan ? { cobroPlanDesde: new Date() } : {}),
        // Closed until the card, once Wapsell takes plan payments (until then nobody is asked).
        ...(input.cobraPlan && subscriptionsOn() ? { pausadaPorPagoAt: new Date() } : {}),
      },
    }));

  const caja =
    (await tx.caja.findUnique({ where: { businessId: empresa.id } })) ??
    (await tx.caja.create({ data: { businessId: empresa.id, fondoFijo: input.fondoFijo ?? 0 } }));
  // OR-B4-060 stage C: every Business starts with the 8 role templates.
  await ensureRoleTemplates(tx, empresa.id);

  let usuario = await tx.usuario.findUnique({ where: { email: ownerEmail } });
  if (usuario && usuario.businessId !== empresa.id) {
    throw new Error('Ese email ya pertenece a otro negocio');
  }
  usuario ??= await tx.usuario.create({
    data: {
      businessId: empresa.id,
      nombre: input.ownerNombre,
      email: ownerEmail,
      rol: 'OWNER',
      activo: true,
      estadoLegajo: 'APROBADO',
      passwordHash: input.passwordHash ?? null,
    },
  });

  const user =
    (await tx.user.findUnique({ where: { usuarioId: usuario.id } })) ??
    // SSD-IAM-002: a buyer who registers a Business keeps their one User.
    (await claimStaffUser(tx, {
      email: ownerEmail,
      nombre: input.ownerNombre,
      usuarioId: usuario.id,
    }));

  const membership =
    (await tx.membership.findUnique({
      where: { userId_businessId: { userId: user.id, businessId: empresa.id } },
    })) ??
    (await tx.membership.create({
      data: { userId: user.id, businessId: empresa.id, role: 'OWNER', status: 'ACTIVE' },
    }));

  await tx.userEmpresa.upsert({
    where: { usuarioId_businessId: { usuarioId: usuario.id, businessId: empresa.id } },
    update: {},
    create: { usuarioId: usuario.id, businessId: empresa.id, role: 'owner' },
  });

  return {
    businessId: empresa.id,
    cajaId: caja.id,
    usuarioId: usuario.id,
    userId: user.id,
    membershipId: membership.id,
    conPassword: Boolean(usuario.passwordHash),
  };
}
