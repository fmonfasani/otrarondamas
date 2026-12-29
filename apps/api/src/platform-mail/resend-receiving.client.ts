import { Injectable } from '@nestjs/common';
import { isSafeDownloadUrl } from './platform-mail.rules';

const API = 'https://api.resend.com';
const TIMEOUT_MS = 20_000;

/** A received mail as Resend's «Retrieve received email» answers it (only what we use). */
export interface ReceivedEmail {
  id: string;
  from?: string;
  to?: string[];
  cc?: string[] | null;
  subject?: string | null;
  message_id?: string | null;
  html?: string | null;
  text?: string | null;
  headers?: Record<string, unknown> | null;
  authentication?: Record<string, string> | null;
  created_at?: string;
  attachments?: Array<{
    id: string;
    filename?: string | null;
    content_type?: string | null;
    content_disposition?: string | null;
    content_id?: string | null;
    size?: number | null;
  }>;
}

export class ResendReceivingError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * SSD-MAIL-001 — reads received mail from Resend. The webhook only says that a mail arrived;
 * body, headers and attachments are asked for here, with the same RESEND_API_KEY the sending
 * provider uses (`email/providers/resend.provider.ts`). Never logs the key or the content.
 */
@Injectable()
export class ResendReceivingClient {
  isConfigured(): boolean {
    return !!process.env.RESEND_API_KEY;
  }

  /** GET /emails/receiving/{id} */
  async getEmail(emailId: string): Promise<ReceivedEmail> {
    const email = await this.getJson(`/emails/receiving/${encodeURIComponent(emailId)}`);
    return email as ReceivedEmail;
  }

  /** GET /emails/receiving/{emailId}/attachments/{id}: its signed, expiring download link. */
  async getAttachmentUrl(emailId: string, attachmentId: string): Promise<string> {
    const email = encodeURIComponent(emailId);
    const attachment = encodeURIComponent(attachmentId);
    const link = await this.getJson(`/emails/receiving/${email}/attachments/${attachment}`);
    const url = (link as { download_url?: unknown }).download_url;
    if (!isSafeDownloadUrl(url)) {
      throw new ResendReceivingError('Resend no devolvió un enlace de descarga válido');
    }
    return url;
  }

  /** Downloads a file Resend linked, refusing anything larger than `maxBytes`. */
  async download(url: string, maxBytes: number): Promise<Buffer | null> {
    if (!isSafeDownloadUrl(url)) throw new ResendReceivingError('Enlace de descarga no válido');
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (!response.ok) {
      throw new ResendReceivingError(`Descarga fallida (${response.status})`, response.status);
    }
    const declared = Number(response.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    return bytes.length > maxBytes ? null : bytes;
  }

  private async getJson(pathname: string): Promise<unknown> {
    const key = process.env.RESEND_API_KEY;
    if (!key) throw new ResendReceivingError('RESEND_API_KEY no está configurada');
    const response = await fetch(`${API}${pathname}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new ResendReceivingError(`Resend respondió ${response.status}`, response.status);
    }
    return response.json();
  }
}
