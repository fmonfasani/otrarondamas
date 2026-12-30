import { createHash } from 'node:crypto';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { UsoLecturaIA } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { argentinaDay } from '../sales/sale-daily-counters';
import type { AiExtractRequest, AiExtractResult } from './ai-provider';
import { AiReadingError } from './ai-provider';
import { AiService } from './ai.service';

/** The first instant of this month in Argentina (UTC-3, no daylight saving). */
export function monthStart(now: Date): Date {
  const [year, month] = argentinaDay(now).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1, 3));
}

export interface AiStatus {
  /** This server has a provider with its key. */
  disponible: boolean;
  /** D-ALTA-08: the Owner turned on «Sugerencias con IA». */
  habilitada: boolean;
  cupo: number;
  usadas: number;
  proveedor: string | null;
  modelo: string | null;
}

/**
 * D-ALTA-07 / D-ALTA-08 for every AI feature: whether the Business turned it on, its monthly
 * quota, and the append-only log of each reading (LecturaIA). Features call `read`, never the
 * provider directly.
 */
@Injectable()
export class AiReadingsService {
  private readonly logger = new Logger(AiReadingsService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly ai: AiService,
  ) {}

  async status(companyId: string): Promise<AiStatus> {
    const business = await this.prismaFactory.forCompany(companyId).empresa.findUnique({
      where: { id: companyId },
      select: { iaHabilitada: true, cupoLecturasIA: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const provider = this.ai.provider();
    return {
      disponible: provider !== null,
      habilitada: business.iaHabilitada,
      cupo: business.cupoLecturasIA,
      usadas: await this.used(companyId),
      proveedor: provider?.name ?? null,
      modelo: provider?.model ?? null,
    };
  }

  /** D-ALTA-08: the Owner turns «Sugerencias con IA» on or off; it is audited. */
  async setEnabled(companyId: string, userId: string, enabled: boolean) {
    await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { iaHabilitada: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      if (business.iaHabilitada === enabled) return;
      await tx.empresa.update({ where: { id: companyId }, data: { iaHabilitada: enabled } });
      await recordAudit(tx, companyId, userId, {
        accion: 'NEGOCIO_IA',
        entidad: 'Empresa',
        entidadId: companyId,
        antes: { iaHabilitada: business.iaHabilitada },
        despues: { iaHabilitada: enabled },
      });
    });
    return this.status(companyId);
  }

  /** Readings that count for this month's quota; the logos have their own, in the plan (OR-B4-069). */
  private async used(companyId: string): Promise<number> {
    return this.prismaFactory.forCompany(companyId).lecturaIA.count({
      where: {
        uso: { notIn: ['LOGO', 'PORTADA'] },
        consumeCupo: true,
        createdAt: { gte: monthStart(new Date()) },
      },
    });
  }

  /**
   * One reading: checks that the server has AI, that the Business turned it on and has quota
   * left, asks the provider and logs it. `count` says how many items the answer brought.
   * Two readings at the same instant can pass the last free slot together: the quota is a
   * spending guard, not money, so that is accepted (SSD-PROC-DOC-001 §25).
   */
  async read(
    companyId: string,
    userId: string,
    use: UsoLecturaIA,
    request: AiExtractRequest,
    count: (output: unknown) => number,
  ): Promise<AiExtractResult & { cupoRestante: number }> {
    const provider = this.ai.provider();
    if (!provider) {
      throw new ServiceUnavailableException({
        message: 'La lectura con IA todavía no está disponible. Cargá los renglones a mano.',
        code: 'IA_NO_DISPONIBLE',
      });
    }
    const status = await this.status(companyId);
    if (!status.habilitada) {
      throw new ForbiddenException({
        message: 'Activá «Sugerencias con IA» para leer la foto, o cargá los renglones a mano.',
        code: 'DOC_IA_DESACTIVADA',
      });
    }
    if (status.usadas >= status.cupo) {
      throw new HttpException(
        {
          message: `Ya usaste las ${status.cupo} lecturas con IA de este mes. Cargá los renglones a mano.`,
          code: 'CUPO_IA_AGOTADO',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const started = Date.now();
    const base = {
      usuarioId: userId,
      uso: use,
      proveedorIA: provider.name,
      modelo: provider.model,
      hojas: request.files.length,
      imagenHash: request.files[0]
        ? createHash('sha256').update(request.files[0].data).digest('hex')
        : null,
    };
    const db = this.prismaFactory.forCompany(companyId);
    try {
      const result = await provider.extract(request);
      const items = count(result.output);
      await db.lecturaIA.create({
        data: {
          ...base,
          businessId: companyId,
          modelo: result.model,
          resultado: items > 0 ? 'OK' : 'ILEGIBLE',
          consumeCupo: true,
          tokensEntrada: result.inputTokens,
          tokensSalida: result.outputTokens,
          duracionMs: Date.now() - started,
          elementos: items,
        },
      });
      return { ...result, cupoRestante: Math.max(0, status.cupo - status.usadas - 1) };
    } catch (error) {
      const failure = error instanceof AiReadingError ? error.failure : 'ERROR';
      // Why it failed stays in the API log, so it can be told apart later: never the photo or the key.
      this.logger.warn(
        JSON.stringify({
          event: 'ia.lectura.failed',
          uso: use,
          resultado: failure,
          detalle: error instanceof Error ? error.message.slice(0, 300) : 'desconocido',
          modelo: provider.model,
          hojas: request.files.length,
          bytes: request.files.reduce((sum, file) => sum + file.data.length, 0),
          duracionMs: Date.now() - started,
        }),
      );
      await db.lecturaIA.create({
        data: {
          ...base,
          businessId: companyId,
          resultado: failure,
          // The provider billed an unusable answer: it counts. A timeout or an error does not.
          consumeCupo: failure === 'ILEGIBLE',
          tokensEntrada: error instanceof AiReadingError ? error.usage.inputTokens : 0,
          tokensSalida: error instanceof AiReadingError ? error.usage.outputTokens : 0,
          duracionMs: Date.now() - started,
        },
      });
      if (failure === 'TIEMPO_AGOTADO') {
        throw new HttpException(
          {
            message: 'La lectura tardó demasiado. Probá de nuevo o cargá los renglones a mano.',
            code: 'IA_TIEMPO_AGOTADO',
          },
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      if (failure === 'ILEGIBLE') {
        throw new HttpException(
          {
            message: 'No se lee bien. Sacá otra foto con más luz y el papel derecho.',
            code: 'DOC_LECTURA_ILEGIBLE',
          },
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }
      // The provider's own reason (never the key), so the panel says why without the server's log.
      const why = error instanceof AiReadingError ? ` (${error.message.replace(/\.$/, '')})` : '';
      throw new ServiceUnavailableException({
        message: `La IA no respondió${why}. Probá de nuevo en un rato o cargá los renglones a mano.`,
        code: 'IA_ERROR',
      });
    }
  }
}
