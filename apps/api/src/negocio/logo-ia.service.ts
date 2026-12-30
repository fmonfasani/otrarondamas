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
import type { LogoFill, LogoShape } from './marca';
import { planInfo } from './planes';
import { COVER_DIRECTIONS, coverInstructions, coverOf, type CoverDrawing } from './portada-ia';
import {
  drawingOf,
  LOGO_BRIEF_MIN,
  LOGO_SCHEMA,
  logoDirections,
  logoInstructions,
  type LogoDrawing,
  type LogoStyle,
} from './logo-ia';

/** What the Owner asks for; with a shape and a fill, it starts from the logo they put together. */
type LogoWish = {
  descripcion: string;
  estilo: LogoStyle;
  forma?: LogoShape;
  relleno?: LogoFill;
};

/** What is asked for each option, and how its answer is read. */
type Ask<T> = { instructions: string; read: (output: unknown) => T | null };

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
 * photo readings of the month. The covers (OR-B4-070, use PORTADA) work the same way and share
 * those requests.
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
        where: {
          uso: { in: ['LOGO', 'PORTADA'] },
          consumeCupo: true,
          createdAt: { gte: monthStart(new Date()) },
        },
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

  logos(companyId: string, userId: string, wish: LogoWish) {
    return this.create<LogoDrawing>(companyId, userId, 'LOGO', wish.descripcion, (text) =>
      logoDirections(wish.forma, wish.relleno).map((direction) => ({
        instructions: logoInstructions(text, wish.estilo, direction),
        read: (output) => drawingOf(output, direction),
      })),
    );
  }

  covers(companyId: string, userId: string, brief: string, style: LogoStyle) {
    return this.create<CoverDrawing>(companyId, userId, 'PORTADA', brief, (text) =>
      COVER_DIRECTIONS.map((direction) => ({
        instructions: coverInstructions(text, style, direction),
        read: (output) => coverOf(output, direction),
      })),
    );
  }

  /** Two requests at the same instant can share the last free one: a spending guard, not money. */
  private async create<T>(
    companyId: string,
    userId: string,
    uso: 'LOGO' | 'PORTADA',
    brief: string,
    asksFor: (text: string) => Ask<T>[],
  ) {
    const text = brief.replace(/\s+/g, ' ').trim();
    if (text.length < LOGO_BRIEF_MIN) throw new BadRequestException('Contanos qué vendés.');
    const provider = this.ai.logoProvider();
    if (!provider) {
      throw new ServiceUnavailableException({
        message: 'La IA todavía no está disponible. Podés subir tu propia imagen.',
        code: 'IA_NO_DISPONIBLE',
      });
    }
    const status = await this.status(companyId);
    if (status.cupo !== null && status.usados >= status.cupo) {
      throw new HttpException(
        {
          message: `Ya usaste los ${status.cupo} pedidos de logo o portada con IA de este mes de tu plan ${status.plan}. El mes que viene tenés de nuevo.`,
          code: 'CUPO_LOGO_AGOTADO',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const started = Date.now();
    // At the same time: one after another would not fit in the time the site waits.
    const asks = asksFor(text);
    const drawn = await Promise.all(asks.map((ask) => this.draw(provider, uso, ask)));
    const opciones = drawn.flatMap((d) => (d.drawing ? [d.drawing] : []));
    const ok = opciones.length > 0;
    const failure = drawn.find((d) => d.failure)?.failure ?? 'ILEGIBLE';
    await this.prismaFactory.forCompany(companyId).lecturaIA.create({
      data: {
        businessId: companyId,
        usuarioId: userId,
        uso,
        proveedorIA: provider.name,
        modelo: provider.model,
        hojas: asks.length,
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
        message: 'La IA no pudo dibujar esta vez. No te descontamos el pedido: probá de nuevo.',
        code: 'IA_ERROR',
      });
    }
    return { opciones, cupo: status.cupo, usados: status.usados + 1 };
  }

  private async draw<T>(provider: AiProvider, uso: string, ask: Ask<T>) {
    try {
      const { output, inputTokens, outputTokens } = await provider.extract({
        instructions: ask.instructions,
        files: [],
        schema: LOGO_SCHEMA,
        maxOutputTokens: 12_000,
      });
      const drawing = ask.read(output);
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
          uso,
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
