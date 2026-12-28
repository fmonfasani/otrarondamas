import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import type { SupplierComboDto } from './dto/load-supplier-document.dto';

const VIEW = {
  id: true,
  codigoProveedor: true,
  descripcion: true,
  ComboProveedorComponente: {
    select: {
      cantidad: true,
      Producto: { select: { id: true, nombre: true, codigoInterno: true, costo: true } },
    },
    orderBy: { id: 'asc' as const },
  },
} as const;

/**
 * SSD-PROC-DOC-001 D-DOC-11: a supplier's combos, mapped once to their components. A combo code
 * cannot also be a product's code of the same supplier, so a line never means two things.
 */
@Injectable()
export class SupplierCombosService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async list(companyId: string, supplierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const supplier = await db.proveedor.findUnique({
      where: { id: supplierId },
      select: { id: true },
    });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    return db.comboProveedor.findMany({
      where: { proveedorId: supplierId },
      select: VIEW,
      orderBy: { codigoProveedor: 'asc' },
    });
  }

  /** Creates the combo, or replaces its description and components when the code exists. */
  async save(companyId: string, userId: string, supplierId: string, dto: SupplierComboDto) {
    const productIds = dto.componentes.map((c) => c.productoId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException('Un producto está dos veces en el combo: juntalo en uno.');
    }
    return this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      const supplier = await tx.proveedor.findUnique({
        where: { id: supplierId },
        select: { id: true },
      });
      if (!supplier) throw new NotFoundException('Proveedor no encontrado');
      const products = await tx.producto.findMany({
        where: { id: { in: productIds } },
        select: { id: true },
      });
      if (products.length !== productIds.length)
        throw new NotFoundException('Producto no encontrado');
      const ownProduct = await tx.productoProveedor.findFirst({
        where: {
          proveedorId: supplierId,
          codigoProveedor: { equals: dto.codigo, mode: 'insensitive' },
        },
        select: { id: true },
      });
      const ownIdentifier = await tx.identificadorProducto.findFirst({
        where: { tipo: 'PROVEEDOR', proveedorId: supplierId, activo: true, valor: dto.codigo },
        select: { id: true },
      });
      if (ownProduct || ownIdentifier) {
        throw new ConflictException({
          message:
            'Ese código ya es de un producto de este proveedor. Usá otro o cambiá el del producto.',
          code: 'COMBO_CODIGO_DE_PRODUCTO',
        });
      }
      const before = await tx.comboProveedor.findFirst({
        where: { proveedorId: supplierId, codigoProveedor: dto.codigo },
        select: VIEW,
      });
      let comboId: string;
      if (before) {
        comboId = before.id;
        await tx.comboProveedorComponente.deleteMany({ where: { comboId } });
        await tx.comboProveedor.update({
          where: { id: comboId },
          data: { descripcion: dto.descripcion },
        });
      } else {
        comboId = (
          await tx.comboProveedor.create({
            data: {
              businessId: companyId,
              proveedorId: supplierId,
              codigoProveedor: dto.codigo,
              descripcion: dto.descripcion,
            },
            select: { id: true },
          })
        ).id;
      }
      await tx.comboProveedorComponente.createMany({
        data: dto.componentes.map((c) => ({
          businessId: companyId,
          comboId,
          productoId: c.productoId,
          cantidad: c.cantidad,
        })),
      });
      const after = await tx.comboProveedor.findUniqueOrThrow({
        where: { id: comboId },
        select: VIEW,
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMBO_PROVEEDOR_GUARDADO',
        entidad: 'ComboProveedor',
        entidadId: comboId,
        antes: before ? summary(before) : undefined,
        despues: { proveedorId: supplierId, ...summary(after) },
      });
      return after;
    });
  }

  async remove(companyId: string, userId: string, supplierId: string, comboId: string) {
    return this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      const combo = await tx.comboProveedor.findFirst({
        where: { id: comboId, proveedorId: supplierId },
        select: VIEW,
      });
      if (!combo) throw new NotFoundException('Combo no encontrado');
      await tx.comboProveedorComponente.deleteMany({ where: { comboId } });
      await tx.comboProveedor.delete({ where: { id: comboId } });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMBO_PROVEEDOR_BORRADO',
        entidad: 'ComboProveedor',
        entidadId: comboId,
        antes: { proveedorId: supplierId, ...summary(combo) },
      });
      return { borrado: true };
    });
  }
}

function summary(combo: {
  codigoProveedor: string;
  descripcion: string;
  ComboProveedorComponente: Array<{ cantidad: unknown; Producto: { id: string } }>;
}) {
  return {
    codigo: combo.codigoProveedor,
    descripcion: combo.descripcion,
    componentes: combo.ComboProveedorComponente.map((c) => ({
      productoId: c.Producto.id,
      cantidad: Number(c.cantidad),
    })),
  };
}
