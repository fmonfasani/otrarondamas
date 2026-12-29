import Anthropic from '@anthropic-ai/sdk';
import type { AiExtractRequest, AiExtractResult, AiProvider } from './ai-provider';
import { AiReadingError } from './ai-provider';

type Effort = 'low' | 'medium' | 'high';
type MessagesClient = Pick<Anthropic, 'messages'>;

export interface AnthropicProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  effort: Effort;
  /** Tests pass a fake; production builds the SDK client. */
  client?: MessagesClient;
}

/** The provider's own short reason for rejecting a call, when it gives one. */
function providerReason(error: InstanceType<typeof Anthropic.APIError>): string | null {
  const body = error.error as { error?: { message?: unknown } } | undefined;
  const message = body?.error?.message;
  return typeof message === 'string' && message.trim()
    ? message.replace(/\s+/g, ' ').trim().slice(0, 200)
    : null;
}

/**
 * D-ALTA-01 A: Wapsell's own Anthropic account (ANTHROPIC_API_KEY). Structured outputs give back
 * JSON that follows the schema; anything else (refusal, cut answer) is a failed reading.
 */
export class AnthropicProvider implements AiProvider {
  readonly name = 'anthropic';
  readonly model: string;
  private readonly client: MessagesClient;
  private readonly effort: Effort;
  private readonly timeoutMs: number;

  constructor(options: AnthropicProviderOptions) {
    this.model = options.model;
    this.effort = options.effort;
    this.timeoutMs = options.timeoutMs;
    // No retries: SSD-PROC-DOC-001 §25 wants an answer within the time limit, not later.
    this.client =
      options.client ??
      new Anthropic({ apiKey: options.apiKey, timeout: options.timeoutMs, maxRetries: 0 });
  }

  async extract(request: AiExtractRequest): Promise<AiExtractResult> {
    const content: Anthropic.ContentBlockParam[] = request.files.map((file) =>
      file.mimeType === 'application/pdf'
        ? {
            type: 'document',
            source: {
              type: 'base64',
              media_type: 'application/pdf',
              data: file.data.toString('base64'),
            },
          }
        : {
            type: 'image',
            source: {
              type: 'base64',
              media_type: file.mimeType,
              data: file.data.toString('base64'),
            },
          },
    );
    content.push({ type: 'text', text: request.instructions });

    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create(
        {
          model: this.model,
          max_tokens: request.maxOutputTokens ?? 16000,
          output_config: {
            effort: this.effort,
            format: { type: 'json_schema', schema: request.schema },
          },
          messages: [{ role: 'user', content }],
        },
        // SSD-PROC-DOC-001 §25: the limit is per sheet, not one for the whole document.
        { timeout: request.timeoutMs ?? this.timeoutMs * Math.max(1, request.files.length) },
      );
    } catch (error) {
      if (error instanceof Anthropic.APIConnectionTimeoutError) {
        throw new AiReadingError('TIEMPO_AGOTADO', 'La lectura tardó demasiado.');
      }
      if (error instanceof Anthropic.APIError) {
        // Its own words say why (an image too big, a model it does not know); never the key.
        const why = providerReason(error);
        throw new AiReadingError(
          'ERROR',
          `El proveedor de IA respondió ${error.status ?? 'sin estado'}${why ? `: ${why}` : ''}.`,
        );
      }
      throw new AiReadingError('ERROR', 'No se pudo hablar con el proveedor de IA.');
    }

    const usage = {
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
    };
    if (response.stop_reason !== 'end_turn') {
      throw new AiReadingError(
        'ILEGIBLE',
        `La lectura terminó por ${response.stop_reason}.`,
        usage,
      );
    }
    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === 'text')
      .map((block) => block.text)
      .join('');
    let output: unknown;
    try {
      output = JSON.parse(text);
    } catch {
      throw new AiReadingError('ILEGIBLE', 'La respuesta no era JSON.', usage);
    }
    return { output, provider: this.name, model: response.model || this.model, ...usage };
  }
}
