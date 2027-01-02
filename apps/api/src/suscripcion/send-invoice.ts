import type { Response } from 'express';

/** Sends an invoice's PDF as a private download (OR-B4-086). */
export function sendInvoice(res: Response, file: { path: string; name: string }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(file.path);
}
