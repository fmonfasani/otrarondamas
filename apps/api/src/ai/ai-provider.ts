/**
 * SSD-CAT-ALTA-001 (D-ALTA-01, D-ALTA-03) and SSD-PROC-DOC-001 (D-DOC-05): the one way Wapsell asks
 * an AI provider to read images. Every feature (supplier documents now, product labels next) goes
 * through this contract, so the provider and the model are configuration: AI_PROVIDER and AI_MODEL.
 * A new provider is a new class that implements AiProvider, registered in ai.service.ts.
 */

/** What the providers read: photos or a PDF, already reduced by the client (≤1568 px). */
export type AiFileType = 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';

export interface AiFile {
  mimeType: AiFileType;
  data: Buffer;
}

export interface AiExtractRequest {
  /** What to read and how: plain instructions for the model. Never the Business's name or data. */
  instructions: string;
  files: AiFile[];
  /** JSON Schema (object) the answer must follow. The caller validates the values again. */
  schema: Record<string, unknown>;
  maxOutputTokens?: number;
  /**
   * How long to wait for the answer. Default: the server's limit (AI_TIMEOUT_MS) per sheet, as
   * SSD-PROC-DOC-001 §25 says; a reading nobody waits for (the «Por revisar» tray) can wait more.
   */
  timeoutMs?: number;
}

export interface AiExtractResult {
  /** The parsed JSON answer. Unknown on purpose: the feature validates it. */
  output: unknown;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  extract(request: AiExtractRequest): Promise<AiExtractResult>;
}

/** Why a reading failed, independent of the provider. */
export type AiFailure =
  /** It took longer than the limit (does not count for the quota). */
  | 'TIEMPO_AGOTADO'
  /** The provider answered, but not a usable reading (refused, cut, off-schema). */
  | 'ILEGIBLE'
  /** The provider failed or rejected the call (key, limits, outage). */
  | 'ERROR';

export class AiReadingError extends Error {
  constructor(
    readonly failure: AiFailure,
    message: string,
    /** Tokens the provider billed anyway, when it says so. */
    readonly usage: { inputTokens: number; outputTokens: number } = {
      inputTokens: 0,
      outputTokens: 0,
    },
  ) {
    super(message);
    this.name = 'AiReadingError';
  }
}
