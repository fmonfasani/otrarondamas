import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  buildSettlementsEventLog,
  type SettlementEvent,
  settlementsAnalysis,
} from './settlements-event-log';

/**
 * SSD-STL-001 §28: the process log of one Business's accounts with creators, read-only through the
 * RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class SettlementsProcessService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** One case per account. */
  async eventLog(businessId: string): Promise<SettlementEvent[]> {
    const db = this.prismaFactory.forCompany(businessId);
    const accounts = await db.settlement.findMany({
      where: { businessId },
      select: { id: true, createdAt: true },
    });
    if (accounts.length === 0) return [];
    const trail = await db.auditLog.findMany({
      where: { businessId, entidadAfectada: 'Settlement' },
      select: {
        id: true,
        entidadId: true,
        accion: true,
        fechaHora: true,
        valoresPosteriores: true,
      },
    });
    return buildSettlementsEventLog(trail, accounts);
  }

  async analysis(businessId: string, now = new Date()) {
    const log = await this.eventLog(businessId);
    return { log, ...settlementsAnalysis(log, now) };
  }
}
