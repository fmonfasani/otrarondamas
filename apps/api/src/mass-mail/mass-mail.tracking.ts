import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { readTrackingEvent } from './mass-mail.rules';

/**
 * SSD-MAIL-001 v0.11 (D-MAIL-19) — opens and clicks of mass mail, as Resend reports them through
 * the platform's webhook (already verified there). Only for mails this module sent: any other
 * email id changes nothing. A click also counts as an open (the picture may have been blocked).
 */
@Injectable()
export class MassMailTracking {
  constructor(private readonly prisma: PrismaService) {}

  /** Whether the notice was an open or a click; false lets the caller handle it. */
  async record(payload: unknown): Promise<boolean> {
    const event = readTrackingEvent(payload);
    if (!event) return false;
    const mail = { proveedorEmailId: event.emailId };
    await this.prisma.correoMasivoEnvio.updateMany({
      where: { ...mail, abiertoEn: null },
      data: { abiertoEn: event.at },
    });
    if (event.tipo === 'CLIC') {
      await this.prisma.correoMasivoEnvio.updateMany({
        where: mail,
        data: { clics: { increment: 1 } },
      });
      await this.prisma.correoMasivoEnvio.updateMany({
        where: { ...mail, clicEn: null },
        data: { clicEn: event.at },
      });
    }
    return true;
  }
}
