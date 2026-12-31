import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AiReadingError, type AiFileType } from '../ai/ai-provider';
import { monthStart } from '../ai/ai-readings.service';
import { AiService } from '../ai/ai.service';
import { planInfo } from '../negocio/planes';
import { ProductPhotosService } from './product-photos.service';
import { ADJUST_INSTRUCTIONS, ADJUST_SCHEMA, suggestedAdjust } from './photo-adjust';

const AI_TYPES: readonly AiFileType[] = ['image/jpeg', 'image/png', 'image/webp'];

export interface PhotoAdjustStatus {
  /** This server has AI configured. */
  disponible: boolean;
  plan: string;
  /** Suggestions a month in the plan (ajustesFotoIA); null: agreed with the customer. */
  cupo: number | null;
  usados: number;
}

/**
 * SSD-CAT-FOTO-001 PR-FOTO-04 — the AI looks at a product photo and suggests an adjustment
 * (D-FOTO-01): it returns numbers inside fixed ranges, never pixels, and nothing is saved until a
 * person accepts it with the PATCH of the photo. Each request is a row of LecturaIA with use
 * AJUSTE_FOTO, counted against the plan's ajustesFotoIA (D-FOTO-06), not against the readings.
 */
@Injectable()
export class PhotoAdjustService {
  private readonly logger = new Logger(PhotoAdjustService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly ai: AiService,
    private readonly photos: ProductPhotosService,
  ) {}

  async status(companyId: string): Promise<PhotoAdjustStatus> {
    const db = this.prismaFactory.forCompany(companyId);
    const [business, usados] = await Promise.all([
      db.empresa.findUnique({ where: { id: companyId }, select: { plan: true } }),
      db.lecturaIA.count({
        where: {
          uso: 'AJUSTE_FOTO',
          consumeCupo: true,
          createdAt: { gte: monthStart(new Date()) },
        },
      }),
    ]);
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const plan = planInfo(business.plan);
    return {
      disponible: this.ai.provider() !== null,
      plan: plan.nombre,
      cupo: plan.limites.ajustesFotoIA,
      usados,
    };
  }

  /**
   * Asks the AI for an adjustment of the photo the store shows (the one without background when
   * it is used). Two requests at the same instant can share the last free one: a spending guard.
   */
  async suggest(companyId: string, userId: string, productId: string, photoId: string) {
    const provider = this.ai.provider();
    if (!provider) {
      throw new ServiceUnavailableException({
        message: 'La IA no está disponible ahora. Probá más tarde.',
        code: 'IA_NO_DISPONIBLE',
      });
    }
    // 404 for a photo of another Business before anything else (§29).
    const file = await this.photos.file(companyId, productId, photoId, {
      publishedOnly: false,
      version: 'tienda',
    });
    const status = await this.status(companyId);
    if (status.cupo !== null && status.usados >= status.cupo) {
      throw new HttpException(
        {
          message: `Usaste los ${status.cupo} ajustes con IA de este mes de tu plan ${status.plan}. El mes que viene tenés de nuevo.`,
          code: 'CUPO_AJUSTE_AGOTADO',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const mimeType = file.mimeType as AiFileType;
    if (!AI_TYPES.includes(mimeType)) throw new NotFoundException('Foto no encontrada');
    const data = await fs.readFile(file.path);

    const started = Date.now();
    const base = {
      businessId: companyId,
      usuarioId: userId,
      uso: 'AJUSTE_FOTO' as const,
      proveedorIA: provider.name,
      modelo: provider.model,
      hojas: 1,
      imagenHash: createHash('sha256').update(data).digest('hex'),
    };
    const db = this.prismaFactory.forCompany(companyId);
    try {
      // BR-FOTO-014: only the photo and the instructions; nothing about the Business or product.
      const result = await provider.extract({
        instructions: ADJUST_INSTRUCTIONS,
        files: [{ mimeType, data }],
        schema: ADJUST_SCHEMA,
        maxOutputTokens: 400,
      });
      const suggestion = suggestedAdjust(result.output);
      await db.lecturaIA.create({
        data: {
          ...base,
          modelo: result.model,
          resultado: suggestion ? 'OK' : 'ILEGIBLE',
          // BR-FOTO-010: a suggestion counts, accepted or not; an answer that brought none does not.
          consumeCupo: suggestion !== null,
          tokensEntrada: result.inputTokens,
          tokensSalida: result.outputTokens,
          duracionMs: Date.now() - started,
          elementos: suggestion ? 1 : 0,
        },
      });
      if (!suggestion) throw new AiReadingError('ILEGIBLE', 'sin ajuste');
      return {
        ...suggestion,
        cupo: status.cupo,
        usados: status.usados + 1,
      };
    } catch (error) {
      const failure = error instanceof AiReadingError ? error.failure : 'ERROR';
      if (!(error instanceof AiReadingError && error.message === 'sin ajuste')) {
        // Why it failed stays in the log: never the photo or the key.
        this.logger.warn(
          JSON.stringify({
            event: 'ia.ajuste_foto.failed',
            resultado: failure,
            detalle: error instanceof Error ? error.message.slice(0, 300) : 'desconocido',
            modelo: provider.model,
          }),
        );
        const usage = error instanceof AiReadingError ? error.usage : undefined;
        await db.lecturaIA.create({
          data: {
            ...base,
            resultado: failure,
            consumeCupo: false,
            tokensEntrada: usage?.inputTokens ?? 0,
            tokensSalida: usage?.outputTokens ?? 0,
            duracionMs: Date.now() - started,
          },
        });
      }
      throw new ServiceUnavailableException({
        message: 'La IA no pudo ajustar esta foto. No te descontamos el pedido: probá de nuevo.',
        code: 'IA_ERROR',
      });
    }
  }
}
