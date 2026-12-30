import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ResendProvider } from '../email/providers/resend.provider';
import { mailDocumentHtml, mailHtmlToText } from '../platform-mail/platform-mail.html';
import {
  DAY_MS,
  MASS_BATCH,
  massDailyMax,
  massFrom,
  nextDate,
  personalize,
  publicSite,
  unsubscribeFooter,
  unsubscribeHeaders,
  unsubscribeSecret,
  unsubscribeUrl,
} from './mass-mail.rules';

const STUCK_MS = 10 * 60_000;

type Pending = {
  id: string;
  campanaId: string | null;
  pasoId: string | null;
  email: string;
  nombre: string | null;
};

/**
 * SSD-MAIL-001 v0.8 — how a campaign goes out (D-MAIL-10 A): when its time comes it takes the
 * people of its list once (without those who unsubscribed), and then a few mails per sweep, never
 * more than the daily limit. Each mail is taken before it is sent, so it never goes twice.
 * v0.9: the mails of a list's series (MassMailAutomation queues them) go out the same way, under
 * the same daily limit.
 */
@Injectable()
export class MassMailDelivery {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resend: ResendProvider,
  ) {}

  /** One sweep: starts due campaigns, sends a few mails, closes finished ones. How many went. */
  async sweep(now = new Date()): Promise<number> {
    await this.startDue(now);
    await this.prisma.correoMasivoEnvio.updateMany({
      where: { estado: 'ENVIANDO', updatedAt: { lt: new Date(now.getTime() - STUCK_MS) } },
      // Not sent again: it may have arrived.
      data: { estado: 'ERROR', error: 'Se cortó mientras salía; puede haber llegado.' },
    });
    const sent = await this.sendSome(now);
    await this.closeFinished(now);
    return sent;
  }

  private async startDue(now: Date) {
    const due = await this.prisma.correoMasivoCampana.findMany({
      where: { estado: 'PROGRAMADA', programadaPara: { lte: now } },
      select: { id: true, listaId: true, programadaPara: true, repetir: true },
      take: 5,
    });
    for (const campaign of due) {
      // NOSONAR: one campaign after another, each taken with its people in one transaction
      await this.prisma.$transaction(async (tx) => {
        const taken = await tx.correoMasivoCampana.updateMany({
          where: { id: campaign.id, estado: 'PROGRAMADA' },
          // D-MAIL-14 A: a repeating one keeps the date of the next one, for its draft.
          data: {
            estado: 'ENVIANDO',
            iniciadaEn: now,
            siguienteEn: nextDate(campaign.programadaPara ?? now, campaign.repetir),
          },
        });
        if (taken.count !== 1) return;
        const people = await tx.correoMasivoContacto.findMany({
          where: { listaId: campaign.listaId },
          select: { email: true, nombre: true },
        });
        const gone = await tx.correoMasivoBaja.findMany({
          where: { email: { in: people.map((p) => p.email) } },
          select: { email: true },
        });
        const out = new Set(gone.map((row) => row.email));
        await tx.correoMasivoEnvio.createMany({
          data: people
            .filter((p) => !out.has(p.email))
            .map((p) => ({ campanaId: campaign.id, email: p.email, nombre: p.nombre })),
          skipDuplicates: true,
        });
      });
    }
  }

  private async sendSome(now: Date): Promise<number> {
    const from = massFrom();
    const secret = unsubscribeSecret();
    const site = publicSite();
    if (!from || !secret || !site) return 0;
    const sentToday = await this.prisma.correoMasivoEnvio.count({
      where: { estado: 'ENVIADO', enviadoEn: { gte: new Date(now.getTime() - DAY_MS) } },
    });
    const room = Math.min(MASS_BATCH, massDailyMax() - sentToday);
    if (room <= 0) return 0;
    const next = await this.prisma.correoMasivoEnvio.findMany({
      where: {
        estado: 'PENDIENTE',
        OR: [{ Campana: { estado: 'ENVIANDO' } }, { Paso: { Lista: { serieActiva: true } } }],
      },
      orderBy: { createdAt: 'asc' },
      take: room,
      select: { id: true, campanaId: true, pasoId: true, email: true, nombre: true },
    });
    let sent = 0;
    for (const mail of next) {
      // NOSONAR: one mail after another, slowly on purpose
      if (await this.sendOne(mail, { from, secret, site })) sent += 1;
    }
    return sent;
  }

  private async sendOne(
    mail: Pending,
    config: { from: string; secret: string; site: string },
  ): Promise<boolean> {
    const taken = await this.prisma.correoMasivoEnvio.updateMany({
      where: { id: mail.id, estado: 'PENDIENTE' },
      data: { estado: 'ENVIANDO' },
    });
    if (taken.count !== 1) return false;
    const gone = await this.prisma.correoMasivoBaja.findUnique({
      where: { email: mail.email },
      select: { id: true },
    });
    if (gone) {
      await this.mark(mail.id, { estado: 'OMITIDO', error: 'Se dio de baja.' });
      return false;
    }
    const campaign = await this.content(mail);
    if (!campaign) {
      await this.mark(mail.id, { estado: 'OMITIDO', error: 'Ya no existe.' });
      return false;
    }
    const url = unsubscribeUrl(config.site, mail.email, config.secret);
    const footer = unsubscribeFooter(url);
    const body = personalize(campaign.html, mail.nombre, true);
    const result = await this.resend.send({
      from: config.from,
      to: mail.email,
      subject: personalize(campaign.asunto, mail.nombre, false),
      html: mailDocumentHtml(body + footer.html),
      text: mailHtmlToText(body) + footer.text,
      headers: unsubscribeHeaders(url),
    });
    if (!result.sent) {
      await this.mark(mail.id, { estado: 'ERROR', error: 'Resend no lo aceptó.' });
      return false;
    }
    await this.mark(mail.id, {
      estado: 'ENVIADO',
      enviadoEn: new Date(),
      proveedorEmailId: result.messageId || null,
    });
    return true;
  }

  /** What the mail says: its campaign's, or its series step's. */
  private content(mail: Pending): Promise<{ asunto: string; html: string } | null> {
    const select = { asunto: true, html: true };
    if (mail.campanaId) {
      return this.prisma.correoMasivoCampana.findUnique({ where: { id: mail.campanaId }, select });
    }
    if (mail.pasoId) {
      return this.prisma.correoMasivoPaso.findUnique({ where: { id: mail.pasoId }, select });
    }
    return Promise.resolve(null);
  }

  private mark(id: string, data: Record<string, unknown>) {
    return this.prisma.correoMasivoEnvio.update({ where: { id }, data });
  }

  private async closeFinished(now: Date) {
    const going = await this.prisma.correoMasivoCampana.findMany({
      where: {
        estado: 'ENVIANDO',
        Envios: { none: { estado: { in: ['PENDIENTE', 'ENVIANDO'] } } },
      },
      select: { id: true },
      take: 20,
    });
    if (going.length === 0) return;
    await this.prisma.correoMasivoCampana.updateMany({
      where: { id: { in: going.map((c) => c.id) }, estado: 'ENVIANDO' },
      data: { estado: 'ENVIADA', terminadaEn: now },
    });
  }
}
