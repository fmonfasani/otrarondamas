import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { readXlsx, XlsxError } from '../import/xlsx';
import { parseBaseSheet } from './base-catalog-sheet';
import type { CreateBaseCatalogDto, UpdateBaseCatalogDto } from './base-catalog.dto';
import { MAX_FILE_BYTES, shown, storeTypes, summary } from './base-catalog.shared';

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
    return this.system.$transaction(async (tx) => {
      await tx.catalogoBaseItem.deleteMany({ where: { catalogoId: id } });
      await tx.catalogoBaseItem.createMany({
        data: items.map((item) => ({
          ...item,
          catalogoId: id,
          presentaciones: item.presentaciones as Prisma.InputJsonValue,
        })),
      });
      const updated = await tx.catalogoBase.update({
        where: { id },
        data: { version: { increment: 1 } },
        select: summary,
      });
      return shown(updated);
    });
  }
}
