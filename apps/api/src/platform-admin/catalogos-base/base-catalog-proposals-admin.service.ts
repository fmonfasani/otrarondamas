import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  proposalSelect,
  type ProposalData,
} from '../../catalog/base/base-catalog-proposals.service';

/**
 * F1e E5 — Wapsell reviews the businesses' proposals. They span every business, so this runs on
 * the system client (wapsell_system), only behind PlatformAdminGuard. Approving copies the
 * product into a base catalog (raising its version); rejecting keeps the reason for the business.
 */
@Injectable()
export class BaseCatalogProposalsAdminService {
  constructor(private readonly system: PrismaService) {}

  list(estado: 'PENDIENTE' | 'APROBADA' | 'RECHAZADA' = 'PENDIENTE') {
    return this.system.propuestaCatalogoBase.findMany({
      where: { estado },
      orderBy: { createdAt: estado === 'PENDIENTE' ? 'asc' : 'desc' },
      take: 200,
      select: { ...proposalSelect, catalogoId: true, Empresa: { select: { nombre: true } } },
    });
  }

  private async pending(id: string) {
    const proposal = await this.system.propuestaCatalogoBase.findUnique({
      where: { id },
      select: { estado: true, datos: true },
    });
    if (!proposal) throw new NotFoundException('Propuesta no encontrada');
    if (proposal.estado !== 'PENDIENTE')
      throw new ConflictException('Esa propuesta ya fue revisada.');
    return proposal;
  }

  async approve(id: string, catalogId: string) {
    const proposal = await this.pending(id);
    const datos = proposal.datos as unknown as ProposalData;
    const catalog = await this.system.catalogoBase.findUnique({
      where: { id: catalogId },
      select: { id: true },
    });
    if (!catalog) throw new NotFoundException('Catálogo base no encontrado');
    try {
      return await this.system.$transaction(async (tx) => {
        const last = await tx.catalogoBaseItem.aggregate({
          where: { catalogoId: catalogId },
          _max: { orden: true },
        });
        const item = await tx.catalogoBaseItem.create({
          data: {
            catalogoId: catalogId,
            gtin: datos.gtin,
            nombre: datos.nombre,
            marca: datos.marca,
            unidadBase: datos.unidadBase as Prisma.CatalogoBaseItemCreateInput['unidadBase'],
            categoria: datos.categoria,
            subcategoria: datos.subcategoria,
            presentaciones: datos.presentaciones as unknown as Prisma.InputJsonValue,
            orden: (last._max.orden ?? -1) + 1,
          },
          select: { id: true },
        });
        await tx.catalogoBase.update({
          where: { id: catalogId },
          data: { version: { increment: 1 } },
        });
        // Only a still-pending proposal moves: two reviewers at once cannot both approve it.
        const moved = await tx.propuestaCatalogoBase.updateMany({
          where: { id, estado: 'PENDIENTE' },
          data: {
            estado: 'APROBADA',
            catalogoId: catalogId,
            catalogoBaseItemId: item.id,
            revisadaAt: new Date(),
          },
        });
        if (moved.count !== 1) throw new ConflictException('Esa propuesta ya fue revisada.');
        return { id, estado: 'APROBADA' as const, catalogoBaseItemId: item.id };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ese catálogo ya tiene un producto con ese código de barras.');
      }
      throw error;
    }
  }

  async reject(id: string, motivo: string) {
    await this.pending(id);
    const moved = await this.system.propuestaCatalogoBase.updateMany({
      where: { id, estado: 'PENDIENTE' },
      data: { estado: 'RECHAZADA', motivo, revisadaAt: new Date() },
    });
    if (moved.count !== 1) throw new ConflictException('Esa propuesta ya fue revisada.');
    return { id, estado: 'RECHAZADA' as const };
  }
}
