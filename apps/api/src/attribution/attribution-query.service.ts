import { Injectable, NotFoundException } from '@nestjs/common';
import { ACTIONS } from '../auditoria/audit-catalog';
import { argentinaToday, periodRange } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { balanceOf, totalsOf, toReview } from './attribution-amounts';
import { isCode, normalizeCode } from './attribution-capture';
import { AttributionPersonReader } from './attribution-person.reader';
import type { AttributedSalesDto, AttributionPeriodDto } from './attribution.dto';

const PAGE_SIZE = 20;
const DEFAULT_DAYS = 30;

/** The period asked for, or the last 30 days. */
export function periodOf(dto: AttributionPeriodDto, now = new Date()) {
  const hasta = dto.hasta ?? argentinaToday(now);
  const desde =
    dto.desde ??
    new Date(Date.parse(`${hasta}T00:00:00Z`) - (DEFAULT_DAYS - 1) * 86_400_000)
      .toISOString()
      .slice(0, 10);
  return { desde, hasta, ...periodRange(desde, hasta) };
}

/** SSD-ATR-001 §24.3 — the dashboards: the business's (ATR-V01/V03) and the creator's (ATR-V05). */
@Injectable()
export class AttributionQueryService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly people: AttributionPersonReader,
  ) {}

  async codes(businessId: string) {
    const rows = await this.prismaFactory.forCompany(businessId).attributionCode.findMany({
      select: {
        id: true,
        codigo: true,
        estado: true,
        aceptadoAt: true,
        createdAt: true,
        creadorUserId: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const aliases = await this.people.aliasesOf(rows.map((r) => r.creadorUserId));
    // The person's id never leaves; the @alias is what the business knows them by.
    return rows.map(({ creadorUserId, createdAt, ...code }) => ({
      ...code,
      propuestoAt: createdAt,
      alias: aliases.get(creadorUserId) ?? null,
    }));
  }

  /** D-ADS-01 A: whose code it is, for the seller to confirm with the customer. */
  async check(businessId: string, raw: string) {
    const codigo = normalizeCode(raw);
    const code = isCode(codigo)
      ? await this.prismaFactory.forCompany(businessId).attributionCode.findFirst({
          where: { businessId, codigo, estado: 'ACTIVO' },
          select: { creadorUserId: true },
        })
      : null;
    if (!code) return { codigo, valido: false, alias: null };
    const aliases = await this.people.aliasesOf([code.creadorUserId]);
    return { codigo, valido: true, alias: aliases.get(code.creadorUserId) ?? null };
  }

  /** What happened to a code, the newest first (from the audit trail). */
  async history(businessId: string, id: string) {
    const db = this.prismaFactory.forCompany(businessId);
    if (!(await db.attributionCode.count({ where: { id } }))) {
      throw new NotFoundException('Ese código no existe.');
    }
    const rows = await db.auditLog.findMany({
      where: { entidadAfectada: 'AttributionCode', entidadId: id },
      select: { accion: true, createdAt: true, Usuario: { select: { nombre: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return rows.map((r) => ({
      que: ACTIONS[r.accion]?.nombre ?? r.accion,
      cuando: r.createdAt,
      quien: r.Usuario?.nombre ?? null,
    }));
  }

  async summary(businessId: string, dto: AttributionPeriodDto) {
    const { desde, hasta, from, to } = periodOf(dto);
    const db = this.prismaFactory.forCompany(businessId);
    const createdAt = { gte: from, lt: to };
    const [codes, records, sales] = await Promise.all([
      this.codes(businessId),
      db.attributionRecord.findMany({
        where: { createdAt },
        select: {
          codeId: true,
          montoAtribuido: true,
          estado: true,
          AttributionAdjustment: { select: { monto: true } },
        },
      }),
      db.venta.count({ where: { createdAt, estado: 'CONFIRMADA' } }),
    ]);
    const byCode = new Map<string, typeof records>();
    for (const record of records) {
      const list = byCode.get(record.codeId);
      if (list) list.push(record);
      else byCode.set(record.codeId, [record]);
    }
    const total = totalsOf(records);
    return {
      desde,
      hasta,
      ...total,
      creadoresActivos: codes.filter((c) => c.estado === 'ACTIVO').length,
      ventasDelNegocio: sales,
      porcentajeConCodigo: sales ? Math.round((total.ventas / sales) * 1000) / 10 : 0,
      codigos: codes.map((c) => ({ ...c, ...totalsOf(byCode.get(c.id) ?? []) })),
    };
  }

  /**
   * §28.D — the live codes with many sales voided or returned in the last 30 days. It is about the
   * code, never a score of the person, and it changes nothing by itself: the business decides.
   */
  async alerts(businessId: string, now = new Date()) {
    const { from, to } = periodOf({}, now);
    const records = await this.prismaFactory.forCompany(businessId).attributionRecord.findMany({
      where: { createdAt: { gte: from, lt: to }, AttributionCode: { estado: 'ACTIVO' } },
      select: { codeId: true, estado: true, AttributionCode: { select: { codigo: true } } },
    });
    const byCode = new Map<string, typeof records>();
    for (const r of records) {
      const list = byCode.get(r.codeId);
      if (list) list.push(r);
      else byCode.set(r.codeId, [r]);
    }
    return [...byCode]
      .flatMap(([id, rows]) => {
        const review = toReview(rows);
        return review ? [{ id, codigo: rows[0].AttributionCode.codigo, ...review }] : [];
      })
      .sort((a, b) => b.porcentaje - a.porcentaje || a.codigo.localeCompare(b.codigo));
  }

  async sales(businessId: string, dto: AttributedSalesDto) {
    const { from, to } = periodOf(dto);
    const page = dto.page ?? 1;
    const codigo = normalizeCode(dto.codigo);
    const db = this.prismaFactory.forCompany(businessId);
    const where = {
      createdAt: { gte: from, lt: to },
      ...(codigo ? { AttributionCode: { codigo } } : {}),
    };
    const [total, rows] = await Promise.all([
      db.attributionRecord.count({ where }),
      db.attributionRecord.findMany({
        where,
        select: {
          id: true,
          ventaId: true,
          estado: true,
          createdAt: true,
          montoAtribuido: true,
          Venta: { select: { numero: true } },
          AttributionCode: { select: { codigo: true } },
          AttributionAdjustment: { select: { monto: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
    ]);
    return {
      total,
      pagina: page,
      porPagina: PAGE_SIZE,
      ventas: rows.map((r) => ({
        id: r.id,
        ventaId: r.ventaId,
        numero: r.Venta.numero,
        fecha: r.createdAt,
        codigo: r.AttributionCode.codigo,
        monto: r.montoAtribuido.toFixed(2),
        montoNeto: balanceOf(r.montoAtribuido, r.AttributionAdjustment).toFixed(2),
        estado: r.estado,
      })),
    };
  }

  /** BR-ATR-013: how many, how much and when; nothing of who bought nor what. */
  async results(creadorUserId: string, dto: AttributionPeriodDto) {
    const { desde, hasta, from, to } = periodOf(dto);
    const businesses = await this.people.recordsOf(creadorUserId, from, to);
    return {
      desde,
      hasta,
      comercios: businesses.map(({ comercio, records, detalle }) => ({
        comercio,
        ...totalsOf(records),
        detalle: detalle.map((r) => ({
          fecha: r.createdAt,
          monto: balanceOf(r.montoAtribuido, r.AttributionAdjustment).toFixed(2),
          estado: r.estado,
        })),
      })),
    };
  }
}
