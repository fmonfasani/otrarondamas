import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AiReadingError, type AiProvider } from '../ai/ai-provider';
import { monthStart } from '../ai/ai-readings.service';
import { AiService } from '../ai/ai.service';
import { planInfo } from './planes';
import {
  drawingOf,
  LOGO_BRIEF_MIN,
  LOGO_DIRECTIONS,
  LOGO_SCHEMA,
  logoInstructions,
  type LogoDrawing,
  type LogoStyle,
} from './logo-ia';

export interface LogoAiStatus {
  /** This server has a provider with its key. */
  disponible: boolean;
  plan: string;
  /** Requests a month in the plan; null: agreed with the customer (Holding). */
  cupo: number | null;
  usados: number;
}

/**
 * OR-B4-069 — the logos drawn with AI. The Owner describes what they sell and gets up to four
 * drawings; nothing is saved until one is picked, which is uploaded as any other logo. Each
 * request is one row of LecturaIA (use LOGO), counted against the plan and not against the
 * photo readings of the month.
 */
@Injectable()
export class LogoAiService {
  private readonly logger = new Logger(LogoAiService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly ai: AiService,
  ) {}

  async status(companyId: string): Promise<LogoAiStatus> {
    const db = this.prismaFactory.forCompany(companyId);
    const [business, usados] = await Promise.all([
      db.empresa.findUnique({ where: { id: companyId }, select: { plan: true } }),
      db.lecturaIA.count({
        where: { uso: 'LOGO', consumeCupo: true, createdAt: { gte: monthStart(new Date()) } },
      }),
    ]);
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const plan = planInfo(business.plan);
    return {
      disponible: this.ai.logoProvider() !== null,
      plan: plan.nombre,
      cupo: plan.limites.logosIA,
      usados,
    };
  }

  /** Two requests at the same instant can share the last free one: a spending guard, not money. */
  async create(companyId: string, userId: string, brief: string, style: LogoStyle) {
    const text = brief.replace(/\s+/g, ' ').trim();
    if (text.length < LOGO_BRIEF_MIN) throw new BadRequestException('Contanos qué vendés.');
    const provider = this.ai.logoProvider();
    if (!provider) {
      throw new ServiceUnavailableException({
        message: 'La IA todavía no está disponible. Podés subir tu logo o usar tus iniciales.',
        code: 'IA_NO_DISPONIBLE',
      });
    }
    const status = await this.status(companyId);
    if (status.cupo !== null && status.usados >= status.cupo) {
      throw new HttpException(
        {
          message: `Ya usaste los ${status.cupo} pedidos de logo con IA de este mes de tu plan ${status.plan}. El mes que viene tenés de nuevo.`,
          code: 'CUPO_LOGO_AGOTADO',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const started = Date.now();
    // At the same time: one after another would not fit in the time the site waits.
    const drawn = await Promise.all(
      LOGO_DIRECTIONS.map((direction) => this.draw(provider, text, style, direction)),
    );
    const opciones = drawn.flatMap((d) => (d.drawing ? [d.drawing] : []));
    const ok = opciones.length > 0;
    const failure = drawn.find((d) => d.failure)?.failure ?? 'ILEGIBLE';
    await this.prismaFactory.forCompany(companyId).lecturaIA.create({
      data: {
        businessId: companyId,
        usuarioId: userId,
        uso: 'LOGO',
        proveedorIA: provider.name,
        modelo: provider.model,
        hojas: LOGO_DIRECTIONS.length,
        resultado: ok ? 'OK' : failure,
        // Without a single drawing the Owner got nothing: it does not count.
        consumeCupo: ok,
        tokensEntrada: drawn.reduce((sum, d) => sum + d.inputTokens, 0),
        tokensSalida: drawn.reduce((sum, d) => sum + d.outputTokens, 0),
        duracionMs: Date.now() - started,
        elementos: opciones.length,
      },
    });
    if (!ok) {
      throw new ServiceUnavailableException({
        message:
          'La IA no pudo dibujar tu logo esta vez. No te descontamos el pedido: probá de nuevo.',
        code: 'IA_ERROR',
      });
    }
    return { opciones, cupo: status.cupo, usados: status.usados + 1 };
  }

  private async draw(
    provider: AiProvider,
    brief: string,
    style: LogoStyle,
    direction: (typeof LOGO_DIRECTIONS)[number],
  ) {
    try {
      const { output, inputTokens, outputTokens } = await provider.extract({
        instructions: logoInstructions(brief, style, direction),
        files: [],
        schema: LOGO_SCHEMA,
        maxOutputTokens: 8000,
      });
      const drawing: LogoDrawing | null = drawingOf(output, direction);
      return {
        drawing,
        inputTokens,
        outputTokens,
        failure: drawing ? null : ('ILEGIBLE' as const),
      };
    } catch (error) {
      const known = error instanceof AiReadingError ? error : null;
      this.logger.warn(
        JSON.stringify({
          event: 'ia.logo.failed',
          resultado: known?.failure ?? 'ERROR',
          detalle: error instanceof Error ? error.message.slice(0, 300) : 'desconocido',
          modelo: provider.model,
        }),
      );
      return {
        drawing: null,
        inputTokens: known?.usage.inputTokens ?? 0,
        outputTokens: known?.usage.outputTokens ?? 0,
        failure: known?.failure ?? ('ERROR' as const),
      };
    }
  }
}
