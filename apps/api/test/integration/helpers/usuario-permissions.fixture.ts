import type { RolUsuario } from '@prisma/client';
import type { PrismaService } from '../../../src/prisma/prisma.service';

/**
 * Integration fixtures must model effective permissions in the database.
 * JWT permission claims are deliberately not synchronized automatically:
 * tests for stale/revoked claims need the database state to remain independent.
 */
export async function seedUsuarioPermissions(
  prisma: PrismaService,
  usuarioIds: string[],
  permissionNames: string[],
): Promise<void> {
  const permissionIds = new Map<string, string>();
  for (const nombre of new Set(permissionNames)) {
    const permission = await prisma.permiso.upsert({
      where: { nombre },
      update: {},
      create: { nombre },
      select: { id: true },
    });
    permissionIds.set(nombre, permission.id);
  }

  // Each permission row carries its user's business (ADR-DAT-020).
  const owners = await prisma.usuario.findMany({
    where: { id: { in: usuarioIds } },
    select: { id: true, businessId: true },
  });
  const data = owners.flatMap(({ id: usuarioId, businessId }) =>
    [...permissionIds.values()].map((permisoId) => ({
      businessId,
      usuarioId,
      permisoId,
    })),
  );
  if (data.length > 0) {
    await prisma.usuarioPermiso.createMany({ data, skipDuplicates: true });
  }
}

export async function replaceUsuarioPermissions(
  prisma: PrismaService,
  usuarioId: string,
  permissionNames: string[],
): Promise<void> {
  await prisma.usuarioPermiso.deleteMany({ where: { usuarioId } });
  await seedUsuarioPermissions(prisma, [usuarioId], permissionNames);
}

/** Remove assignments before deleting the related legacy Usuario fixtures. */
export async function deleteUsuarioPermissionsForCompanies(
  prisma: PrismaService,
  companyIds: string[],
): Promise<void> {
  await prisma.usuarioPermiso.deleteMany({
    where: { Usuario: { businessId: { in: companyIds } } },
  });
}

/**
 * Temporarily revoke a legacy user's permissions for a negative HTTP test.
 * The original fixture assignments are restored even when an assertion fails.
 */
export async function withRevokedUsuarioPermissions<T>(
  prisma: PrismaService,
  usuarioId: string,
  restorePermissionNames: string[],
  assertion: () => Promise<T>,
): Promise<T> {
  await replaceUsuarioPermissions(prisma, usuarioId, []);
  try {
    // The role matrix decides (#161): "no access" means a role without staff permissions.
    return await withUsuarioRole(prisma, usuarioId, NO_STAFF_ROLE, assertion);
  } finally {
    await replaceUsuarioPermissions(prisma, usuarioId, restorePermissionNames);
  }
}

/** The role with the fewest staff permissions (only its own deliveries and audit entries, OR-B4-054). PROVEEDOR played this part until OR-B4-080 removed it. */
export const NO_STAFF_ROLE: RolUsuario = 'REPARTIDOR';

/** Temporarily set the legacy Usuario's role in the database; always restored. */
export async function withUsuarioRole<T>(
  prisma: PrismaService,
  usuarioId: string,
  rol: RolUsuario,
  assertion: () => Promise<T>,
): Promise<T> {
  const original = await prisma.usuario.findUniqueOrThrow({
    where: { id: usuarioId },
    select: { rol: true },
  });
  await prisma.usuario.update({ where: { id: usuarioId }, data: { rol } });
  try {
    return await assertion();
  } finally {
    await prisma.usuario.update({ where: { id: usuarioId }, data: { rol: original.rol } });
  }
}
