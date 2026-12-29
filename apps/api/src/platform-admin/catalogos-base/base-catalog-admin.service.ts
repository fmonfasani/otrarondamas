import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { readXlsx, XlsxError } from '../../catalog/import/xlsx';
import {
  baseItemChanged,
  baseItemKey,
  parseBaseSheet,
} from '../../catalog/base/base-catalog-sheet';
import type { CreateBaseCatalogDto, UpdateBaseCatalogDto } from './catalogos-base.dto';
import { MAX_FILE_BYTES, shown, storeTypes, summary } from '../../catalog/base/base-catalog.shared';

/**
 * F1e E1 — Wapsell's side of the base catalogs: create, load from Excel and publish. They belong
 * to no business, so this runs on the system client (wapsell_system), only behind
 * PlatformAdminGuard. Businesses read them through BaseCatalogService (RLS, read-only).
 */
@Injectable()
export class BaseCatalogAdminService {
  constructor(private readonly system: PrismaService) {}

  async adminList() {
    return (
      await this.system.catalogoBase.findMany({ orderBy: { nombre: 'asc' }, select: summary })
    ).map(shown);
  }

  async create(dto: CreateBaseCatalogDto) {
    try {
      return shown(
        await this.system.catalogoBase.create({
          data: {
            nombre: dto.nombre,
            tipo: dto.tipo,
            rubros: storeTypes(dto.rubros ?? []),
            descripcion: dto.descripcion ?? null,
          },
          select: summary,
        }),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay un catálogo base con ese nombre.');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateBaseCatalogDto) {
    const current = await this.system.catalogoBase.findUnique({
      where: { id },
      select: { _count: { select: { Item: true } } },
    });
    if (!current) throw new NotFoundException('Catálogo base no encontrado');
    if (dto.estado === 'PUBLICADO' && current._count.Item === 0) {
      throw new BadRequestException('Cargá productos antes de publicarlo.');
    }
    try {
      return shown(
        await this.system.catalogoBase.update({
          where: { id },
          data: {
            ...(dto.nombre === undefined ? {} : { nombre: dto.nombre }),
            ...(dto.rubros === undefined ? {} : { rubros: storeTypes(dto.rubros) }),
            ...(dto.descripcion === undefined ? {} : { descripcion: dto.descripcion || null }),
            ...(dto.estado === undefined ? {} : { estado: dto.estado }),
          },
          select: summary,
        }),
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay un catálogo base con ese nombre.');
      }
      throw error;
    }
  }

  /**
   * Replaces every product of the catalog with the Excel's, all or nothing: any wrong row and
   * nothing changes (the answer lists the rows to fix). Each load raises the version.
   */
  async loadItems(id: string, file: Express.Multer.File | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException('Subí el Excel (.xlsx).');
    if (file.size > MAX_FILE_BYTES) throw new BadRequestException('El archivo supera los 10 MB.');
    const catalog = await this.system.catalogoBase.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!catalog) throw new NotFoundException('Catálogo base no encontrado');
    let sheets;
    try {
      sheets = readXlsx(new Uint8Array(file.buffer));
    } catch (error) {
      if (error instanceof XlsxError) throw new BadRequestException(error.message);
      throw error;
    }
    const { items, errores } = parseBaseSheet(sheets[0]);
    if (errores.length) {
      throw new BadRequestException({
        // The first rows go in the message too, so any screen can show them as they are.
        message: `Hay filas para corregir; no se cargó nada. ${errores
          .slice(0, 10)
          .map((e) => `Fila ${e.fila}: ${e.motivo}`)
          .join(' · ')}${errores.length > 10 ? ` · y ${errores.length - 10} más.` : ''}`,
        errores: errores.slice(0, 100),
      });
    }
    // E4: a product keeps its identity across loads (same barcode, or same name and brand), so
    // the businesses that copied it can be told when it changed; only changed ones get the new
    // version. Products no longer in the file are removed.
    return this.system.$transaction(
      async (tx) => {
        const catalog = await tx.catalogoBase.update({
          where: { id },
          data: { version: { increment: 1 } },
          select: { version: true },
        });
        const existing = await tx.catalogoBaseItem.findMany({ where: { catalogoId: id } });
        const byKey = new Map(existing.map((e) => [baseItemKey(e), e]));
        const kept = new Set<string>();
        for (const item of items) {
          const previous = byKey.get(baseItemKey(item));
          const data = { ...item, presentaciones: item.presentaciones as Prisma.InputJsonValue };
          if (!previous || kept.has(previous.id)) {
            await tx.catalogoBaseItem.create({
              data: { ...data, catalogoId: id, versionCambio: catalog.version },
            });
            continue;
          }
          kept.add(previous.id);
          const changed = baseItemChanged(previous, item);
          await tx.catalogoBaseItem.update({
            where: { id: previous.id },
            data: { ...data, ...(changed ? { versionCambio: catalog.version } : {}) },
          });
        }
        const gone = existing.filter((e) => !kept.has(e.id)).map((e) => e.id);
        if (gone.length) await tx.catalogoBaseItem.deleteMany({ where: { id: { in: gone } } });
        return shown(await tx.catalogoBase.findUniqueOrThrow({ where: { id }, select: summary }));
      },
      { timeout: 120_000 },
    );
  }
}
