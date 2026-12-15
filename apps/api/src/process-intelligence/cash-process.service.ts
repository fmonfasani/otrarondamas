import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { buildCashEventLog, CashEvent } from './cash-event-log';

/**
 * SSD-CASH-001 §28.2, phase 0: the cash process log of one Business, read-only through the
 * RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class CashProcessService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async eventLog(companyId: string): Promise<CashEvent[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const register = await db.caja.findUnique({
      where: { businessId: companyId },
      select: { umbralDiferencia: true },
    });
    if (!register) return [];
    const [shifts, movements, counts] = await Promise.all([
      db.aperturaCaja.findMany({
        where: { businessId: companyId },
        select: {
          id: true,
          usuarioId: true,
          fechaApertura: true,
          CierreCaja: { select: { id: true, usuarioId: true, fechaCierre: true } },
        },
      }),
      db.movimientoCaja.findMany({
        where: { businessId: companyId, aperturaCajaId: { not: null } },
        select: { id: true, aperturaCajaId: true, usuarioId: true, tipo: true, createdAt: true },
      }),
      db.arqueoCaja.findMany({
        where: { businessId: companyId },
        select: {
          id: true,
          aperturaCajaId: true,
          usuarioId: true,
          diferencia: true,
          fechaArqueo: true,
          rechazadoPorId: true,
          rechazadoAt: true,
          Autorizacion: { select: { autorizadorId: true, fechaAutorizacion: true } },
        },
      }),
    ]);
    return buildCashEventLog(shifts, movements, counts, Number(register.umbralDiferencia));
  }
}
