/**
 * P8-2: Email Provider Abstraction Layer
 *
 * Defines the interface for multi-provider email sending (Resend, SendGrid, AWS SES).
 * Each provider implements this interface with graceful fallback on failure.
 */

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  from?: string;
  replyTo?: string;
  metadata?: Record<string, string>;
  /** SSD-MAIL-001: copies, plain-text body and threading headers (In-Reply-To, References). */
  cc?: string[];
  /** SSD-MAIL-001 v0.4: blind copies. */
  bcc?: string[];
  text?: string;
  headers?: Record<string, string>;
  /** SSD-MAIL-001 v0.6: files sent with the mail. */
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
}

export interface EmailProviderResponse {
  messageId: string;
  sent: boolean;
  error?: string;
}

export interface BounceEvent {
  timestamp: Date;
  email: string;
  bounceType: 'permanent' | 'temporary';
  bounceSubType: string;
}

export interface ComplaintEvent {
  timestamp: Date;
  email: string;
  reason: string;
}

export interface IEmailProvider {
  name: string;
  isConfigured(): boolean;
  send(options: SendEmailOptions): Promise<EmailProviderResponse>;
  getBounceEvents(since: Date): Promise<BounceEvent[]>;
  getComplaintEvents(since: Date): Promise<ComplaintEvent[]>;
}
