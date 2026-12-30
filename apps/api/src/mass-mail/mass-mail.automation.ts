import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { REPEAT_DRAFT_AHEAD_MS, stepWindow } from './mass-mail.rules';

/** People of one step queued per sweep (the daily limit still decides how fast they go). */
const STEP_BATCH = 500;

/**
 * SSD-MAIL-001 v0.9 — what mass mail does by itself, once a minute:
 *  - A list's welcome and series (D-MAIL-13 A): each step is queued for the people who joined
 *    after the series was turned on and after the step was added, once `dias` days passed. Each
 *    step goes once per address; who unsubscribed is left out. MassMailDelivery sends them.
 *  - Repeating campaigns (D-MAIL-14 A): two days before the next date, a new draft copied from
 *    the last one appears, with that date suggested. It never goes out by itself.
 */
@Injectable()
export class MassMailAutomation {
  constructor(private readonly prisma: PrismaService) {}

  async run(now = new Date()): Promise<{ encolados: number; borradores: number }> {
    const encolados = await this.queueSteps(now);
    const borradores = await this.copyRepeating(now);
    return { encolados, borradores };
  }

  private async queueSteps(now: Date): Promise<number> {
    const lists = await this.prisma.correoMasivoLista.findMany({
      where: { serieActiva: true, serieActivadaEn: { not: null } },
      select: {
        id: true,
        serieActivadaEn: true,
        Pasos: { select: { id: true, dias: true, createdAt: true } },
      },
    });
    let queued = 0;
    for (const list of lists) {
      for (const step of list.Pasos) {
        // NOSONAR: one step after another; each is a few small queries
        queued += await this.queueStep(list.id, step, list.serieActivadaEn as Date, now);
      }
    }
    return queued;
  }

  private async queueStep(
    listaId: string,
    step: { id: string; dias: number; createdAt: Date },
    activadaEn: Date,
    now: Date,
  ): Promise<number> {
    const window = stepWindow(step, activadaEn, now);
    if (!window) return 0;
    const people = await this.prisma.correoMasivoContacto.findMany({
      where: {
        listaId,
        createdAt: { gte: window.desde, lte: window.hasta },
        NOT: { email: { in: await this.alreadyQueued(step.id) } },
      },
      orderBy: { createdAt: 'asc' },
      take: STEP_BATCH,
      select: { email: true, nombre: true },
    });
    if (people.length === 0) return 0;
    const gone = await this.prisma.correoMasivoBaja.findMany({
      where: { email: { in: people.map((p) => p.email) } },
      select: { email: true },
    });
    const out = new Set(gone.map((row) => row.email));
    const created = await this.prisma.correoMasivoEnvio.createMany({
      data: people
        .filter((p) => !out.has(p.email))
        .map((p) => ({ pasoId: step.id, email: p.email, nombre: p.nombre })),
      skipDuplicates: true,
    });
    return created.count;
  }

  private async alreadyQueued(pasoId: string): Promise<string[]> {
    const rows = await this.prisma.correoMasivoEnvio.findMany({
      where: { pasoId },
      select: { email: true },
    });
    return rows.map((row) => row.email);
  }

  private async copyRepeating(now: Date): Promise<number> {
    const due = await this.prisma.correoMasivoCampana.findMany({
      where: {
        repetir: { not: 'NUNCA' },
        estado: { in: ['ENVIANDO', 'ENVIADA'] },
        siguienteEn: { lte: new Date(now.getTime() + REPEAT_DRAFT_AHEAD_MS) },
      },
      select: {
        id: true,
        usuarioId: true,
        listaId: true,
        asunto: true,
        html: true,
        repetir: true,
        siguienteEn: true,
      },
      take: 20,
    });
    let made = 0;
    for (const campaign of due) {
      // NOSONAR: one copy after another, each claimed so it is made once
      const copied = await this.prisma.$transaction(async (tx) => {
        const taken = await tx.correoMasivoCampana.updateMany({
          where: { id: campaign.id, siguienteEn: campaign.siguienteEn },
          data: { siguienteEn: null },
        });
        if (taken.count !== 1) return false;
        await tx.correoMasivoCampana.create({
          data: {
            usuarioId: campaign.usuarioId,
            listaId: campaign.listaId,
            asunto: campaign.asunto,
            html: campaign.html,
            repetir: campaign.repetir,
            sugeridaPara: campaign.siguienteEn,
          },
        });
        return true;
      });
      if (copied) made += 1;
    }
    return made;
  }
}
