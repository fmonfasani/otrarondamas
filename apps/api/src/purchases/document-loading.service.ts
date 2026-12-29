import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { argentinaDay } from '../sales/sale-daily-counters';
import { resolveCode } from '../catalog/code-resolver';
import { classifyCode } from '../catalog/product-identifiers';
import { isValidCuit, normalizeCuit, receiverStatus } from './cuit';
import { ArcaPadronClient } from '../arca/arca-padron.client';
import { SupplierDocumentArcaService } from './supplier-document-arca.service';
import { parseArcaQr } from './arca-qr';
import { PurchasesService } from './purchases.service';
import { fiscalFoot, SupplierDocumentsService } from './supplier-documents.service';
import { SupplierQuantityFormatService } from './supplier-quantity-format.service';
import { takeFromInbox } from './supplier-document-inbox';
import { documentLabel } from './supplier-documents';
import type {
  LoadSupplierDocumentDto,
  MatchLineDto,
  SupplierFromDocumentDto,
} from './dto/load-supplier-document.dto';

const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const money = (value: Prisma.Decimal) => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;

const PRODUCT_VIEW = {
  id: true,
  nombre: true,
  codigoInterno: true,
  costo: true,
  controlaVencimiento: true,
} as const;

type MatchedProduct = Prisma.ProductoGetPayload<{ select: typeof PRODUCT_VIEW }>;

const COMBO_VIEW = {
  id: true,
  codigoProveedor: true,
  descripcion: true,
  ComboProveedorComponente: {
    select: { cantidad: true, Producto: { select: PRODUCT_VIEW } },
    orderBy: { id: 'asc' as const },
  },
} as const;

/** D-DOC-11: a supplier's combo as a line shows it: its components and how many each combo brings. */
export interface MatchedCombo {
  id: string;
  codigo: string;
  descripcion: string;
  componentes: Array<{ producto: MatchedProduct; cantidad: number }>;
}

/** Words of a printed description worth searching by: three letters or more, no units. */
export function searchWords(description: string): string[] {
  return description
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !/^x?\d+(cc|ml|gr?|kg|lts?|un|u)?$/.test(w))
    .slice(0, 4);
}

/**
 * Plan v2 stage D: a supplier's description as it is kept and compared: no accents, upper case,
 * single spaces. A document without codes («remito X» by hand) matches by it the next time.
 */
export function supplierDescription(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * Plan v2 stage D: a learned code whose printed description now shares no word with the one it
 * was learned with (sizes aside) may be another product: the line says so before stock moves.
 */
export function looksDifferent(
  learned: string | null | undefined,
  printed: string | null | undefined,
) {
  if (!learned || !printed) return false;
  const before = new Set(searchWords(learned));
  const now = searchWords(printed);
  if (before.size === 0 || now.length === 0) return false;
  return !now.some((w) => before.has(w));
}

/**
 * Shortage valued at each line's cost (D-DOC-08): what was invoiced and did not arrive. A line
 * that arrived in full adds nothing; more than invoiced is refused before this.
 */
export function shortageOf(
  lines: Array<{ cantidad: number; recibido: number; costoUnitario: number }>,
) {
  return money(
    lines.reduce(
      (sum, l) => sum.plus(D(l.cantidad).minus(l.recibido).times(l.costoUnitario)),
      D(0),
    ),
  );
}

/**
 * D-DOC-03 A: a «responsable inscripto» keeps the cost net, so what arrived is worth less than the
 * document charges for it. When the IVA of what arrived (plus perceptions) is the whole
 * difference, that is its reason; any other difference still needs the person's own (1 peso of
 * rounding allowed). Null when nothing is left out of the cost.
 */
export function ivaReason(
  lines: Array<{ recibido: number; costoUnitario: number; bruto: number }>,
  applied: Prisma.Decimal,
  perceptions = 0,
): string | null {
  const iva = money(
    lines.reduce(
      (sum, l) => sum.plus(D(l.recibido).times(D(l.bruto).minus(l.costoUnitario))),
      D(0),
    ),
  );
  if (!iva.greaterThan(0)) return null;
  const received = lines.reduce((sum, l) => sum.plus(D(l.recibido).times(l.costoUnitario)), D(0));
  const left = applied.minus(received).minus(iva).minus(perceptions).abs();
  return left.lessThanOrEqualTo(1)
    ? `IVA por $${iva.toFixed(2)} (crédito fiscal, fuera del costo)`
    : null;
}

/** D-DOC-03: how a cost is kept, by the business's IVA condition. */
export type CostRule = 'CON_IVA' | 'NETO';

/**
 * D-DOC-03 A: a «responsable inscripto» keeps costs net (it takes the IVA back); a monotributista
 * or an exempt business keeps what it really pays, with IVA. The condition is the one in the
 * Owner's dossier (free text); when it says nothing, with IVA, as the Owner said of today.
 */
export function costRuleOf(condicionIva: string | null | undefined): CostRule {
  const text = (condicionIva ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return /responsable[\s_]*inscripto|^\s*r\.?\s*i\.?\s*$/.test(text) ? 'NETO' : 'CON_IVA';
}

/**
 * A printed line price turned into the cost kept (`costo`) and what the document charges for it
 * with IVA (`bruto`, which values a shortage against the document's total).
 */
export function lineCost(
  price: number,
  rate: number,
  printedWithoutIva: boolean,
  rule: CostRule,
  internalTax = 0,
): { costo: Prisma.Decimal; bruto: Prisma.Decimal } {
  const factor = D(1).plus(D(rate).dividedBy(100));
  const printed = printedWithoutIva ? D(price).times(factor) : D(price);
  // Internal taxes are not recovered by anyone: they are cost under either rule, and IVA does
  // not apply over them on the document.
  const bruto = printed.plus(internalTax);
  const costo = (rule === 'NETO' ? printed.dividedBy(factor) : printed).plus(internalTax);
  const four = (v: Prisma.Decimal) => v.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  return { costo: four(costo), bruto: four(bruto) };
}

/** DOC-V03: what a load must have before anything is written. */
function assertLoadable(dto: LoadSupplierDocumentDto) {
  if (dto.fecha > argentinaDay(new Date())) {
    throw new BadRequestException('La fecha del documento no puede ser posterior a hoy.');
  }
  const productIds = dto.renglones.map((l) => l.productoId);
  if (new Set(productIds).size !== productIds.length) {
    throw new BadRequestException('Un producto está en dos renglones: juntalos en uno.');
  }
  if (dto.renglones.some((line) => line.recibido > line.cantidad)) {
    throw new BadRequestException(
      'Lo que llegó no puede ser más que lo facturado. Corregí la cantidad facturada.',
    );
  }
  if (!dto.renglones.some((l) => l.recibido > 0)) {
    throw new BadRequestException('Marcá lo que llegó: no hay nada para sumar al stock.');
  }
}

/** A product that controls expiry needs the lot's date for what arrived. */
function assertExpiries(
  dto: LoadSupplierDocumentDto,
  productById: Map<string, { nombre: string; controlaVencimiento: boolean }>,
) {
  for (const line of dto.renglones) {
    const product = productById.get(line.productoId);
    if (product?.controlaVencimiento && line.recibido > 0 && !line.vencimiento) {
      throw new BadRequestException(
        `«${product.nombre}» controla vencimiento: indicá la fecha del lote.`,
      );
    }
  }
}

/**
 * SSD-PROC-DOC-001 stage E1 (D-DOC-05, 06, 08, 09, 13, 17; Owner 2026-12-28): the supplier's
 * invoice or delivery note loaded in one step. The header can come from the ARCA QR, the lines
 * are matched by the supplier's code, then a barcode, then suggested by name for a person to
 * confirm; the confirmation creates or completes the order, receives what arrived, remembers the
 * supplier's codes and records the document, all in one transaction. New products are created
 * before, through the quick create of Catálogo (D-DOC-10), so their rules stay in their domain.
 */
@Injectable()
export class DocumentLoadingService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly purchases: PurchasesService,
    private readonly documents: SupplierDocumentsService,
    private readonly formats: SupplierQuantityFormatService,
    private readonly padron: ArcaPadronClient,
    private readonly arca: SupplierDocumentArcaService,
  ) {}

  /**
   * Plan v2 stage B: the first invoice of an unknown supplier makes it, from the issuer's CUIT.
   * ARCA's register (ws_sr_constancia_inscripcion) gives the name, the fiscal address and the IVA
   * condition when it answers; otherwise the name read on the document is used and the person is
   * told to check it. Nothing is refused for what ARCA says (owner's ruling: nothing is blocked):
   * it comes back as warnings. A supplier with that CUIT already there is returned as it is.
   */
  async supplierFromDocument(companyId: string, dto: SupplierFromDocumentDto, userId: string) {
    const cuit = normalizeCuit(dto.cuit);
    if (!isValidCuit(cuit)) {
      throw new BadRequestException('El CUIT no es válido: revisá el dígito verificador.');
    }
    const db = this.prismaFactory.forCompany(companyId);
    const business = await db.empresa.findUnique({
      where: { id: companyId },
      select: { cuit: true },
    });
    // BR-DOC-001: the Business's own CUIT is the receiver, never a supplier.
    if (business?.cuit && normalizeCuit(business.cuit) === cuit) {
      throw new BadRequestException({
        message: 'Ese es el CUIT del negocio, no el del proveedor.',
        code: 'DOC_CUIT_PROPIO',
      });
    }
    const view = { id: true, nombre: true, activo: true } as const;
    const existing = await db.proveedor.findFirst({ where: { cuit }, select: view });
    if (existing) return { proveedor: existing, creado: false, arca: null, avisos: [] };

    const arca = await this.padron.lookup(cuit);
    const found = arca.kind === 'found' ? arca : null;
    const nombre = found?.name ?? dto.nombre?.trim() ?? '';
    if (!nombre) {
      throw new BadRequestException({
        message: 'No pudimos saber el nombre del proveedor: escribilo.',
        code: 'DOC_PROVEEDOR_SIN_NOMBRE',
      });
    }
    const avisos: string[] = [];
    if (arca.kind === 'unavailable') {
      avisos.push(`No pudimos consultar ARCA (${arca.reason}): revisá los datos del proveedor.`);
    } else if (arca.kind === 'missing') {
      avisos.push('ARCA no tiene ese CUIT: revisá que esté bien leído.');
    } else if (arca.kind === 'blocked') {
      avisos.push(`ARCA dice: ${arca.reasons.join(' ')}`);
    } else if (!arca.active) {
      avisos.push(`En ARCA el CUIT figura ${arca.state.toLowerCase() || 'inactivo'}.`);
    }
    const created = await this.purchases.createSupplier(
      companyId,
      {
        nombre: nombre.slice(0, 120),
        cuit,
        ...(found?.domicilio ? { direccion: found.domicilio } : {}),
        ...(found?.condicionIva ? { condicionIva: found.condicionIva } : {}),
      },
      userId,
    );
    return {
      proveedor: { id: created.id, nombre: created.nombre, activo: created.activo },
      creado: true,
      arca: arca.kind,
      avisos,
    };
  }

  /**
   * DOC-V02: what the ARCA QR says, which supplier issued it (by CUIT, never the business's own:
   * BR-DOC-001) and whether it was already loaded (D-DOC-13).
   */
  async readQr(companyId: string, text: string) {
    const header = parseArcaQr(text);
    if (!header) {
      throw new BadRequestException({
        message: 'Ese código no es el QR de ARCA de una factura. Cargá los datos a mano.',
        code: 'DOC_QR_INVALIDO',
      });
    }
    const db = this.prismaFactory.forCompany(companyId);
    const business = await db.empresa.findUnique({
      where: { id: companyId },
      select: { cuit: true },
    });
    const supplier = await db.proveedor.findFirst({
      where: { cuit: normalizeCuit(header.cuit) },
      select: { id: true, nombre: true, activo: true },
    });
    const repeated = supplier
      ? await db.documentoProveedor.findFirst({
          where: {
            proveedorId: supplier.id,
            tipo: header.tipo,
            letra: header.letra,
            puntoVenta: header.puntoVenta,
            numero: header.numero,
          },
          select: { id: true, createdAt: true },
        })
      : null;
    return {
      encabezado: header,
      receptor: receiverStatus(business?.cuit, header.receptorDocumento),
      proveedor: supplier,
      repetido: repeated ? { id: repeated.id, fecha: argentinaDay(repeated.createdAt) } : null,
    };
  }

  /**
   * Plan v2 stage A (owner's ruling, 2026-12-29: «no bloquees nada, que pase todo, luego se
   * categoriza»): a document made out to another CUIT loads like any other, with that reason kept,
   * in its notes, so it can be sorted out later. Without a receiver CUIT to compare there is nothing to say.
   */
  private async receiverReason(db: ScopedClient, companyId: string, receiver?: string) {
    if (!receiver) return null;
    const business = await db.empresa.findUnique({
      where: { id: companyId },
      select: { cuit: true },
    });
    return receiverStatus(business?.cuit, receiver) === 'OTRO'
      ? `A nombre de otro CUIT (${normalizeCuit(receiver)})`
      : null;
  }

  /**
   * D-DOC-06 / BR-DOC-003, BR-DOC-004: each line's product. A supplier code matches only inside
   * that supplier; a barcode matches as the scanner does; by name it only suggests.
   */
  async match(companyId: string, supplierId: string, lines: MatchLineDto[]) {
    const db = this.prismaFactory.forCompany(companyId);
    const supplier = await db.proveedor.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    const codes = [...new Set(lines.map((l) => l.codigo?.trim()).filter((c): c is string => !!c))];
    const bySupplierCode = await this.supplierCodes(db, supplierId, codes);
    const combos = await this.supplierCombos(db, supplierId, codes);
    const byDescription = await this.supplierDescriptions(
      db,
      supplierId,
      lines.flatMap((l) => (l.descripcion?.trim() ? [supplierDescription(l.descripcion)] : [])),
    );
    const result = [];
    for (const line of lines) {
      const code = line.codigo?.trim().toUpperCase() ?? '';
      const combo = code && !bySupplierCode.has(code) ? combos.get(code) : undefined;
      // D-DOC-11: a combo line enters as its components; the page splits it.
      if (combo) {
        result.push({ producto: null, via: 'COMBO' as const, sugerencias: [], combo, aviso: null });
      } else {
        result.push({
          ...(await this.matchLine(db, bySupplierCode, byDescription, line)),
          combo: null,
        });
      }
    }
    return result;
  }

  /** D-DOC-11: this supplier's combos by code. */
  private async supplierCombos(db: ScopedClient, supplierId: string, codes: string[]) {
    const byCode = new Map<string, MatchedCombo>();
    if (codes.length === 0) return byCode;
    const found = await db.comboProveedor.findMany({
      where: {
        proveedorId: supplierId,
        codigoProveedor: { in: codes.map((c) => c.toUpperCase()) },
      },
      select: COMBO_VIEW,
    });
    for (const combo of found) {
      byCode.set(combo.codigoProveedor, {
        id: combo.id,
        codigo: combo.codigoProveedor,
        descripcion: combo.descripcion,
        componentes: combo.ComboProveedorComponente.map((c) => ({
          producto: c.Producto,
          cantidad: Number(c.cantidad),
        })),
      });
    }
    return byCode;
  }

  /** Plan v2 stage D: the products this supplier's documents call by each learned description. */
  private async supplierDescriptions(db: ScopedClient, supplierId: string, descriptions: string[]) {
    const byDescription = new Map<string, MatchedProduct>();
    if (descriptions.length === 0) return byDescription;
    const links = await db.productoProveedor.findMany({
      where: { proveedorId: supplierId, descripcionProveedor: { in: [...new Set(descriptions)] } },
      select: { descripcionProveedor: true, Producto: { select: PRODUCT_VIEW } },
    });
    for (const link of links) {
      if (link.descripcionProveedor) byDescription.set(link.descripcionProveedor, link.Producto);
    }
    return byDescription;
  }

  /**
   * The products this supplier calls by each code (its catalog and its identifiers), with the
   * description the code was learned with when there is one (plan v2 stage D).
   */
  private async supplierCodes(db: ScopedClient, supplierId: string, codes: string[]) {
    const bySupplierCode = new Map<string, MatchedProduct & { aprendida?: string | null }>();
    if (codes.length === 0) return bySupplierCode;
    const links = await db.productoProveedor.findMany({
      where: {
        proveedorId: supplierId,
        OR: codes.map((c) => ({ codigoProveedor: { equals: c, mode: 'insensitive' as const } })),
      },
      select: {
        codigoProveedor: true,
        descripcionProveedor: true,
        Producto: { select: PRODUCT_VIEW },
      },
    });
    const identifiers = await db.identificadorProducto.findMany({
      where: {
        tipo: 'PROVEEDOR',
        proveedorId: supplierId,
        activo: true,
        valor: { in: codes.map((c) => c.toUpperCase()) },
      },
      select: { valor: true, Producto: { select: PRODUCT_VIEW } },
    });
    for (const link of links) {
      if (link.codigoProveedor) {
        bySupplierCode.set(link.codigoProveedor.toUpperCase(), {
          ...link.Producto,
          aprendida: link.descripcionProveedor,
        });
      }
    }
    for (const id of identifiers) {
      const before = bySupplierCode.get(id.valor.toUpperCase());
      const aprendida = before?.id === id.Producto.id ? before.aprendida : null;
      bySupplierCode.set(id.valor.toUpperCase(), { ...id.Producto, aprendida });
    }
    return bySupplierCode;
  }

  /**
   * One line, in this order (plan v2 stage D): its supplier code, a barcode, the description this
   * supplier's documents already taught, and last up to 3 suggestions by name, which never match
   * alone (BR-DOC-003/004).
   */
  private async matchLine(
    db: ScopedClient,
    bySupplierCode: Map<string, MatchedProduct & { aprendida?: string | null }>,
    byDescription: Map<string, MatchedProduct>,
    line: MatchLineDto,
  ) {
    const code = line.codigo?.trim() ?? '';
    const found = code ? bySupplierCode.get(code.toUpperCase()) : undefined;
    if (found) {
      const { aprendida, ...own } = found;
      const aviso = looksDifferent(aprendida, line.descripcion)
        ? `El código ${code} era «${aprendida}». Revisá que sea el mismo producto.`
        : null;
      return { producto: own, via: 'CODIGO_PROVEEDOR' as const, sugerencias: [], aviso };
    }
    const scanned = code ? await this.byBarcode(db, code) : null;
    if (scanned)
      return { producto: scanned, via: 'CODIGO_BARRAS' as const, sugerencias: [], aviso: null };
    const learned = line.descripcion?.trim()
      ? byDescription.get(supplierDescription(line.descripcion))
      : undefined;
    if (learned)
      return {
        producto: learned,
        via: 'DESCRIPCION_PROVEEDOR' as const,
        sugerencias: [],
        aviso: null,
      };
    const words = searchWords(line.descripcion ?? '').slice(0, 2);
    const sugerencias = words.length
      ? await db.producto.findMany({
          where: {
            activo: true,
            AND: words.map((w) => ({ nombre: { contains: w, mode: 'insensitive' as const } })),
          },
          select: PRODUCT_VIEW,
          take: 3,
          orderBy: { nombre: 'asc' },
        })
      : [];
    return { producto: null, via: null, sugerencias, aviso: null };
  }

  /**
   * Plan v2 stage H «Recepción escaneando»: what a scanned box or unit is, and how many base units
   * it brings (a box's barcode counts its presentation). Inside this business only.
   */
  async scanArrival(companyId: string, code: string) {
    const found = await resolveCode(this.prismaFactory.forCompany(companyId), code.trim());
    return {
      productoId: found.producto.id,
      nombre: found.producto.nombre,
      presentacion: found.presentacion?.nombre ?? null,
      unidades: found.presentacion?.factorConversion ?? 1,
    };
  }

  /** A barcode (GTIN) read as the scanner reads it; anything else is not one. */
  private async byBarcode(db: ScopedClient, code: string) {
    if (classifyCode(code)?.kind !== 'gtin') return null;
    const found = await resolveCode(db, code).catch(() => null);
    if (!found) return null;
    return db.producto.findUnique({ where: { id: found.producto.id }, select: PRODUCT_VIEW });
  }

  /**
   * DOC-V03 «Confirmar»: in one transaction, the order (created issued when there was none,
   * D-DOC-09; a line the order did not have is added to it), the reception of what arrived, the
   * supplier's codes, and the document applied for what arrived (D-DOC-08: a shortage lowers what
   * is owed). The document's number checks a second load (D-DOC-13).
   */
  async load(companyId: string, supplierId: string, dto: LoadSupplierDocumentDto, userId: string) {
    assertLoadable(dto);
    const productIds = dto.renglones.map((l) => l.productoId);
    const db = this.prismaFactory.forCompany(companyId);
    const receiverReason = await this.receiverReason(db, companyId, dto.cuitReceptor);
    const rule = await this.costRule(db);
    const lines = dto.renglones.map((l) => {
      const { costo, bruto } = lineCost(
        l.costoUnitario,
        l.alicuotaIva ?? 21,
        !!dto.preciosSinIva,
        rule,
        l.impuestoInterno ?? 0,
      );
      return { ...l, costoUnitario: costo.toNumber(), bruto: bruto.toNumber() };
    });
    const faltante = shortageOf(lines.map((l) => ({ ...l, costoUnitario: l.bruto })));
    const applied = money(D(dto.importe).minus(faltante));
    if (applied.isNegative()) {
      throw new BadRequestException({
        message: 'Lo que falta vale más que el total del documento. Revisá cantidades y costos.',
        code: 'DOC_TOTAL_NO_CIERRA',
      });
    }

    const products = await db.producto.findMany({
      where: { id: { in: productIds } },
      select: { id: true, nombre: true, controlaVencimiento: true },
    });
    if (products.length !== productIds.length)
      throw new NotFoundException('Producto no encontrado');
    assertExpiries(dto, new Map(products.map((p) => [p.id, p])));

    const loaded = await db.$transaction(async (tx) => {
      const supplier = await tx.proveedor.findUnique({ where: { id: supplierId } });
      if (!supplier) throw new NotFoundException('Proveedor no encontrado');
      const duplicate = await tx.documentoProveedor.findFirst({
        where: {
          proveedorId: supplierId,
          tipo: dto.tipo,
          letra: dto.letra,
          puntoVenta: dto.puntoVenta,
          numero: dto.numero,
        },
      });
      if (duplicate) {
        throw new ConflictException({
          message: `Ya cargaste este documento el ${argentinaDay(duplicate.createdAt).split('-').reverse().join('/')}.`,
          code: 'DOCUMENT_NUMBER_DUPLICATE',
        });
      }

      const purchase = dto.compraId
        ? await this.completeOrder(tx, companyId, supplierId, { ...dto, renglones: lines }, userId)
        : await this.issuedOrder(tx, companyId, supplier, { ...dto, renglones: lines }, userId);

      const items = await tx.compraItem.findMany({ where: { compraId: purchase.id } });
      const itemByProduct = new Map(items.map((i) => [i.productoId, i]));
      await this.purchases.receiveWithin(
        tx,
        companyId,
        purchase,
        new Map(items.map((i) => [i.id, i])),
        {
          items: dto.renglones
            .filter((l) => l.recibido > 0)
            .map((l) => ({
              compraItemId: itemByProduct.get(l.productoId)!.id,
              cantidadRecibida: l.recibido,
              ...(l.vencimiento ? { vencimiento: l.vencimiento } : {}),
              ...(l.numeroLote ? { numeroLote: l.numeroLote } : {}),
            })),
          observaciones: `${dto.tipo === 'REMITO' ? 'Remito' : 'Factura'} ${dto.letra} ${dto.puntoVenta}-${dto.numero}`,
          ...(dto.fechaRecepcion ? { fechaRecepcion: dto.fechaRecepcion } : {}),
        },
        userId,
      );

      await this.learnFromLines(tx, companyId, supplierId, dto);

      const shortageReason = faltante.isZero()
        ? null
        : `No llegó mercadería por $${faltante.toFixed(2)}`;
      // Perceptions are owed with the document but are no goods' cost: they explain the difference.
      const perceptions = fiscalFoot(dto).percepciones;
      const perceptionReason = perceptions.greaterThan(0)
        ? `Percepciones por $${money(perceptions).toFixed(2)}`
        : null;
      const netReason = ivaReason(lines, applied, perceptions.toNumber());
      const document = await this.documents.createWithin(
        tx,
        companyId,
        supplierId,
        {
          tipo: dto.tipo,
          letra: dto.letra,
          puntoVenta: dto.puntoVenta,
          numero: dto.numero,
          fecha: dto.fecha,
          vencimiento: dto.vencimiento,
          importe: dto.importe,
          cae: dto.cae,
          caeVencimiento: dto.caeVencimiento,
          impuestosInternos: dto.impuestosInternos,
          percepciones: dto.percepciones,
          ivas: dto.ivas,
          netoNoGravado: dto.netoNoGravado,
          exento: dto.exento,
          percepcionesDetalle: dto.percepcionesDetalle,
          sinAutorizacion: dto.sinAutorizacion,
          motivo:
            [shortageReason, netReason, perceptionReason, dto.motivo].filter(Boolean).join('. ') ||
            undefined,
          // Kept apart from the reason, which explains a difference in the amount.
          notas: [receiverReason, dto.notas].filter(Boolean).join('. ') || undefined,
          compras: [{ compraId: purchase.id, importeAplicado: applied.toNumber() }],
        },
        userId,
      );
      // Plan v2 stage I: how well the reading went, for the supplier's standing.
      if (dto.correccionesLectura !== undefined) {
        await tx.documentoProveedor.update({
          where: { id: document.id },
          data: { correccionesLectura: dto.correccionesLectura },
        });
      }
      // Plan v2 stage G: a document from «Por revisar» leaves the tray with its photos.
      if (dto.bandejaId) await takeFromInbox(tx, companyId, dto.bandejaId, document.id);
      // D-DOC-07: the first load that tells how this supplier writes its quantities teaches it.
      const formatoAprendido = await this.formats.learnWithin(
        tx,
        companyId,
        userId,
        supplierId,
        dto.renglones.flatMap((l) =>
          l.cantidadTexto
            ? [{ texto: l.cantidadTexto, unidades: l.cantidad, porBulto: l.porBulto ?? null }]
            : [],
        ),
      );
      const order = await tx.compra.findUniqueOrThrow({
        where: { id: purchase.id },
        select: { id: true, numero: true, estado: true, saldo: true },
      });
      return {
        documento: document,
        compra: order,
        faltante,
        formatoAprendido,
        costoCon: rule,
        etiqueta: documentLabel({
          tipo: dto.tipo,
          letra: dto.letra,
          puntoVenta: dto.puntoVenta,
          numero: dto.numero,
        }),
      };
    });
    // Plan v2 stage F: ARCA is asked once the load is committed, without making the person wait;
    // what it says is kept on the document and never undoes the load.
    this.arca.checkLater(companyId, loaded.documento.id);
    return loaded;
  }

  /**
   * BR-DOC-009 and plan v2 stage D: what the confirmed lines teach about this supplier: its codes,
   * its printed descriptions and its box, so its next documents match on their own.
   */
  private async learnFromLines(
    tx: Parameters<PurchasesService['receiveWithin']>[0],
    companyId: string,
    supplierId: string,
    dto: LoadSupplierDocumentDto,
  ) {
    // BR-DOC-009: the next document of this supplier matches by these codes on its own. A
    // combo's code (D-DOC-11) stays the combo's: its components never take it.
    const comboCodes = new Set(
      (
        await tx.comboProveedor.findMany({
          where: {
            proveedorId: supplierId,
            codigoProveedor: {
              in: dto.renglones.flatMap((l) =>
                l.codigoProveedor ? [l.codigoProveedor.toUpperCase()] : [],
              ),
            },
          },
          select: { codigoProveedor: true },
        })
      ).map((c) => c.codigoProveedor),
    );
    for (const line of dto.renglones) {
      const isCombo = !!line.codigoProveedor && comboCodes.has(line.codigoProveedor.toUpperCase());
      if (isCombo) continue;
      const code = line.codigoProveedor;
      // Plan v2 stage D: the printed description is learned too, so a document without codes
      // matches the next time, and a code that changes product is noticed.
      const description = line.descripcionProveedor
        ? supplierDescription(line.descripcionProveedor)
        : '';
      // Plan v2 stage D: a box the line was read in («x12») that the product already has as a
      // presentation becomes this supplier's box, so its next documents count it on their own.
      const box =
        line.porBulto && line.porBulto > 1
          ? await tx.presentacion.findFirst({
              where: {
                productoId: line.productoId,
                activo: true,
                factorConversion: line.porBulto,
              },
              select: { id: true },
            })
          : null;
      if (!code && !description && !box) continue;
      // The person just confirmed which product this code (and description) is: no other keeps it.
      if (code) {
        await tx.productoProveedor.updateMany({
          where: {
            proveedorId: supplierId,
            productoId: { not: line.productoId },
            codigoProveedor: { equals: code, mode: 'insensitive' },
          },
          data: { codigoProveedor: null },
        });
      }
      if (description) {
        await tx.productoProveedor.updateMany({
          where: {
            proveedorId: supplierId,
            productoId: { not: line.productoId },
            descripcionProveedor: description,
          },
          data: { descripcionProveedor: null },
        });
      }
      const learned = {
        ...(code ? { codigoProveedor: code } : {}),
        ...(description ? { descripcionProveedor: description } : {}),
      };
      // The scoped client has no upsert: find the link (reception may have just made it).
      const link = await tx.productoProveedor.findFirst({
        where: { productoId: line.productoId, proveedorId: supplierId },
        select: { id: true, presentacionId: true },
      });
      if (link) {
        // A box chosen by hand (F2b) is kept.
        const kept = box && !link.presentacionId ? { presentacionId: box.id } : {};
        await tx.productoProveedor.update({
          where: { id: link.id },
          data: { ...learned, ...kept },
        });
      } else {
        await tx.productoProveedor.create({
          data: {
            businessId: companyId,
            productoId: line.productoId,
            proveedorId: supplierId,
            ...learned,
            ...(box ? { presentacionId: box.id } : {}),
          },
        });
      }
    }
  }

  /** D-DOC-03: the cost rule of the business, from the Owner's dossier. */
  async costRule(db: ReturnType<CompanyScopedPrismaService['forCompany']>) {
    const dossier = await db.legajo.findFirst({
      where: { Usuario: { rol: 'OWNER' } },
      select: { condicionIva: true },
      orderBy: { createdAt: 'asc' },
    });
    return costRuleOf(dossier?.condicionIva);
  }

  /** What the panel needs before a load: how costs are kept here (D-DOC-03). */
  async settings(companyId: string) {
    return { costoCon: await this.costRule(this.prismaFactory.forCompany(companyId)) };
  }

  /** D-DOC-09: no order before, so the document is the order, created already issued. */
  private async issuedOrder(
    tx: Parameters<PurchasesService['receiveWithin']>[0],
    companyId: string,
    supplier: { id: string; nombre: string; activo: boolean },
    dto: LoadSupplierDocumentDto,
    userId: string,
  ) {
    if (!supplier.activo) {
      throw new ConflictException(
        `${supplier.nombre} está dado de baja. Reactivalo para cargarle una compra nueva.`,
      );
    }
    const total = money(
      dto.renglones.reduce((sum, l) => sum.plus(D(l.cantidad).times(l.costoUnitario)), D(0)),
    );
    // The database numbers an order born issued (Compra_numerar), like one issued later.
    const created = await tx.compra.create({
      data: {
        businessId: companyId,
        proveedorId: supplier.id,
        usuarioId: userId,
        estado: 'EMITIDA',
        total,
        CompraItem: {
          create: dto.renglones.map((l) => ({
            productoId: l.productoId,
            cantidadPedida: l.cantidad,
            costoUnitario: l.costoUnitario,
          })),
        },
      },
    });
    await recordAudit(tx, companyId, userId, {
      accion: 'COMPRA_CREADA',
      entidad: 'Compra',
      entidadId: created.id,
      despues: {
        proveedorId: supplier.id,
        total,
        renglones: dto.renglones.length,
        origen: 'DOCUMENTO',
      },
    });
    await recordAudit(tx, companyId, userId, {
      accion: 'COMPRA_EMITIDA',
      entidad: 'Compra',
      entidadId: created.id,
      antes: { estado: 'BORRADOR' },
      despues: { estado: 'EMITIDA', numero: created.numero },
    });
    return created;
  }

  /**
   * The order the document comes for: issued or received in part, of this supplier. A line the
   * order did not have is added, and an order line is raised when more came than was pending, so
   * what the document says arrived can be received.
   */
  private async completeOrder(
    tx: Parameters<PurchasesService['receiveWithin']>[0],
    companyId: string,
    supplierId: string,
    dto: LoadSupplierDocumentDto,
    userId: string,
  ) {
    await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${dto.compraId} FOR UPDATE`;
    const order = await tx.compra.findUnique({
      where: { id: dto.compraId },
      include: { CompraItem: true },
    });
    if (order?.proveedorId !== supplierId) throw new NotFoundException('Compra no encontrada');
    if (order.estado !== 'EMITIDA' && order.estado !== 'RECEPCION_PARCIAL') {
      throw new ConflictException(
        'Esa orden no espera mercadería (está en borrador, recibida, cerrada o cancelada).',
      );
    }
    const byProduct = new Map(order.CompraItem.map((i) => [i.productoId, i]));
    let added = 0;
    for (const line of dto.renglones) {
      const item = byProduct.get(line.productoId);
      if (!item) {
        await tx.compraItem.create({
          data: {
            businessId: companyId,
            compraId: order.id,
            productoId: line.productoId,
            cantidadPedida: line.recibido,
            costoUnitario: line.costoUnitario,
          },
        });
        added += 1;
        continue;
      }
      const pending = D(item.cantidadPedida).minus(item.cantidadRecibida);
      if (D(line.recibido).greaterThan(pending)) {
        await tx.compraItem.update({
          where: { id: item.id },
          data: { cantidadPedida: D(item.cantidadRecibida).plus(line.recibido) },
        });
        added += 1;
      }
    }
    if (added > 0) {
      const lines = await tx.compraItem.findMany({ where: { compraId: order.id } });
      const total = money(
        lines.reduce((sum, l) => sum.plus(D(l.cantidadPedida).times(l.costoUnitario)), D(0)),
      );
      await tx.compra.update({ where: { id: order.id }, data: { total } });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMPRA_EDITADA',
        entidad: 'Compra',
        entidadId: order.id,
        antes: { total: order.total },
        despues: { total, renglonesAgregadosPorDocumento: added },
      });
    }
    return order;
  }
}
