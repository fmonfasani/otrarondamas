import Anthropic from '@anthropic-ai/sdk';
import { AnthropicProvider } from './anthropic.provider';
import { AiReadingError } from './ai-provider';
import { DEFAULT_TIMEOUT_MS, providerFromEnv } from './ai.service';
import { monthStart } from './ai-readings.service';

type Create = (
  body: Anthropic.MessageCreateParamsNonStreaming,
  options?: { timeout?: number },
) => Promise<Partial<Anthropic.Message>>;

function fakeClient(create: Create) {
  return { messages: { create } } as unknown as Pick<Anthropic, 'messages'>;
}

function provider(create: Create) {
  return new AnthropicProvider({
    apiKey: 'test',
    model: 'claude-haiku-5-5',
    timeoutMs: 1000,
    effort: 'medium',
    client: fakeClient(create),
  });
}

const answer = (
  text: string,
  stop: Anthropic.StopReason = 'end_turn',
): Partial<Anthropic.Message> => ({
  model: 'claude-haiku-5-5',
  stop_reason: stop,
  content: [{ type: 'text', text, citations: null }],
  usage: { input_tokens: 1200, output_tokens: 300 } as Anthropic.Usage,
});

const request = {
  instructions: 'Leé',
  schema: { type: 'object' },
  files: [
    { mimeType: 'image/jpeg' as const, data: Buffer.from('foto') },
    { mimeType: 'application/pdf' as const, data: Buffer.from('pdf') },
  ],
};

async function failureOf(promise: Promise<unknown>) {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(AiReadingError);
  return error as AiReadingError;
}

describe('IA compartida (D-ALTA-01, D-DOC-05)', () => {
  it('has no AI without a key, or with a provider it does not know', () => {
    expect(providerFromEnv({})).toBeNull();
    expect(providerFromEnv({ AI_PROVIDER: 'anthropic' })).toBeNull();
    expect(providerFromEnv({ AI_PROVIDER: 'otro', ANTHROPIC_API_KEY: 'k' })).toBeNull();
  });

  it('starts with Haiku 5.5 and takes the provider and model from the configuration (D-ALTA-03)', () => {
    expect(providerFromEnv({ ANTHROPIC_API_KEY: 'k' })).toMatchObject({
      name: 'anthropic',
      model: 'claude-haiku-5-5',
    });
    expect(
      providerFromEnv({
        AI_PROVIDER: 'Anthropic',
        AI_MODEL: 'claude-sonnet-5-6',
        ANTHROPIC_API_KEY: 'k',
      }),
    ).toMatchObject({ name: 'anthropic', model: 'claude-sonnet-5-6' });
    expect(DEFAULT_TIMEOUT_MS).toBe(20_000);
  });

  it('sends the photos and the PDF with the schema, and returns the parsed answer with its usage', async () => {
    let sent: Anthropic.MessageCreateParamsNonStreaming | undefined;
    const result = await provider(async (body) => {
      sent = body;
      return answer('{"renglones":[]}');
    }).extract(request);
    expect(result).toEqual({
      output: { renglones: [] },
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      inputTokens: 1200,
      outputTokens: 300,
    });
    expect(sent?.model).toBe('claude-haiku-5-5');
    expect(sent?.output_config).toEqual({
      effort: 'medium',
      format: { type: 'json_schema', schema: { type: 'object' } },
    });
    const content = sent?.messages[0].content as Anthropic.ContentBlockParam[];
    expect(content.map((block) => block.type)).toEqual(['image', 'document', 'text']);
    expect(content[0]).toMatchObject({
      source: { media_type: 'image/jpeg', data: Buffer.from('foto').toString('base64') },
    });
  });

  it('turns a refusal, a cut answer or text that is not JSON into an unreadable reading, keeping the usage', async () => {
    const refused = await failureOf(provider(async () => answer('', 'refusal')).extract(request));
    expect(refused.failure).toBe('ILEGIBLE');
    expect(refused.usage).toEqual({ inputTokens: 1200, outputTokens: 300 });
    expect(
      (await failureOf(provider(async () => answer('{"a"', 'max_tokens')).extract(request)))
        .failure,
    ).toBe('ILEGIBLE');
    expect(
      (await failureOf(provider(async () => answer('no es json')).extract(request))).failure,
    ).toBe('ILEGIBLE');
  });

  it('tells a timeout apart from a provider error', async () => {
    const timeout = await failureOf(
      provider(async () => {
        throw new Anthropic.APIConnectionTimeoutError();
      }).extract(request),
    );
    expect(timeout.failure).toBe('TIEMPO_AGOTADO');
    const limited = await failureOf(
      provider(async () => {
        throw new Anthropic.RateLimitError(429, undefined, 'limit', new Headers());
      }).extract(request),
    );
    expect(limited.failure).toBe('ERROR');
    expect(limited.message).not.toContain('test');
  });

  it('waits the limit per sheet, or what the caller asks for (SSD-PROC-DOC-001 §25)', async () => {
    const waited: (number | undefined)[] = [];
    const reader = provider(async (_body, options) => {
      waited.push(options?.timeout);
      return answer('{"renglones":[]}');
    });
    await reader.extract(request);
    await reader.extract({ ...request, files: [request.files[0]] });
    await reader.extract({ ...request, timeoutMs: 120000 });
    expect(waited).toEqual([2000, 1000, 120000]);
  });

  it("keeps the provider's own reason for rejecting a call, never the key", async () => {
    const rejected = await failureOf(
      provider(async () => {
        throw Anthropic.APIError.generate(
          400,
          {
            type: 'error',
            error: { type: 'invalid_request_error', message: 'image exceeds 5 MB maximum' },
          },
          undefined,
          new Headers(),
        );
      }).extract(request),
    );
    expect(rejected.failure).toBe('ERROR');
    expect(rejected.message).toBe('El proveedor de IA respondió 400: image exceeds 5 MB maximum.');
    expect(rejected.message).not.toContain('test');
  });

  it("counts the quota by Argentina's calendar month (D-ALTA-07)", () => {
    expect(monthStart(new Date('2026-12-28T05:00:00Z')).toISOString()).toBe(
      '2026-12-01T03:00:00.000Z',
    );
    expect(monthStart(new Date('2027-01-01T04:00:00Z')).toISOString()).toBe(
      '2027-01-01T03:00:00.000Z',
    );
    // 1 January 02:00 UTC is 31 December 23:00 in Argentina: still December.
    expect(monthStart(new Date('2027-01-01T02:00:00Z')).toISOString()).toBe(
      '2026-12-01T03:00:00.000Z',
    );
  });
});
