import { Injectable, Logger } from '@nestjs/common';
import type { AiProvider } from './ai-provider';
import { AnthropicProvider } from './anthropic.provider';

/** D-ALTA-03: the model starts as Haiku 5.5 and is compared with others on real photos. */
export const DEFAULT_MODEL: Record<string, string> = { anthropic: 'claude-haiku-5-5' };
/** SSD-PROC-DOC-001 §25: a reading answers within 20 s per sheet. */
export const DEFAULT_TIMEOUT_MS = 20_000;

type Env = Record<string, string | undefined>;

/**
 * The providers Wapsell knows. Each reads its own key from the environment and returns null when
 * it has none, so a server without a key simply has no AI.
 */
const PROVIDERS: Record<string, (env: Env, model: string, timeoutMs: number) => AiProvider | null> =
  {
    anthropic: (env, model, timeoutMs) =>
      env.ANTHROPIC_API_KEY
        ? new AnthropicProvider({
            apiKey: env.ANTHROPIC_API_KEY,
            model,
            timeoutMs,
            effort: effortOf(env.AI_EFFORT),
          })
        : null,
  };

function effortOf(value: string | undefined): 'low' | 'medium' | 'high' {
  return value === 'low' || value === 'high' ? value : 'medium';
}

/** The configured provider, or null when AI is not set up on this server. */
export function providerFromEnv(env: Env): AiProvider | null {
  const name = (env.AI_PROVIDER || 'anthropic').trim().toLowerCase();
  const build = PROVIDERS[name];
  if (!build) return null;
  const model = env.AI_MODEL?.trim() || DEFAULT_MODEL[name];
  const timeout = Number(env.AI_TIMEOUT_MS);
  return build(env, model, Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS);
}

/**
 * The AI of the whole API (D-ALTA-01 A: Wapsell provides it). Features never build a provider
 * themselves: they ask this service, so changing provider or model is only configuration.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly current: AiProvider | null;

  constructor() {
    this.current = providerFromEnv(process.env);
    if (this.current) {
      this.logger.log(`IA: ${this.current.name} con ${this.current.model}`);
    } else if (process.env.AI_PROVIDER || process.env.AI_MODEL) {
      // The names only: never the key.
      this.logger.warn(
        `IA sin configurar: el proveedor «${process.env.AI_PROVIDER ?? ''}» no tiene clave o no existe`,
      );
    }
  }

  /** Null when this server has no AI configured. */
  provider(): AiProvider | null {
    return this.current;
  }
}
