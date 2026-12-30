import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { HTML_MAX, cleanMailHtml, hasMailContent } from '../platform-mail/platform-mail.html';
import {
  LIST_MAX_CONTACTS,
  STEPS_MAX,
  STEP_DAYS_MAX,
  massFrom,
  parseContacts,
  publicSite,
  unsubscribeEmail,
  unsubscribeSecret,
} from './mass-mail.rules';

const SCHEDULE_MAX_DAYS = 365;
const PAGE = 200;

export type Repeat = 'NUNCA' | 'SEMANAL' | 'MENSUAL';
export type CampaignInput = { listaId: string; asunto?: string; html?: string; repetir?: Repeat };
export type StepInput = { dias: number; asunto?: string; html?: string };

/**
 * SSD-MAIL-001 v0.8 — Plataforma · Correo · Envíos masivos: lists of people who agreed to get
 * Wapsell's news (D-MAIL-09 A) and campaigns to them. Each administrator only sees their own
 * lists and campaigns (D-MAIL-07 A). The sending is MassMailSender's.
 */
@Injectable()
export class MassMailService {
  constructor(private readonly prisma: PrismaService) {}

  async lists(usuarioId: string) {
    const rows = await this.prisma.correoMasivoLista.findMany({
      where: { usuarioId },
      orderBy: { nombre: 'asc' },
      select: { id: true, nombre: true, createdAt: true, _count: { select: { Contactos: true } } },
    });
    return rows.map(({ _count, ...list }) => ({ ...list, contactos: _count.Contactos }));
  }

  async createList(usuarioId: string, nombre: string) {
    const clean = nombre.trim().replaceAll(/\s+/g, ' ').slice(0, 120);
    if (!clean) throw new BadRequestException('Poné un nombre a la lista.');
    const saved = await this.unique(
      () =>
        this.prisma.correoMasivoLista.create({
          data: { usuarioId, nombre: clean },
          select: { id: true, nombre: true },
        }),
      'Ya tenés una lista con ese nombre.',
    );
    await this.audit(usuarioId, 'PLATFORM_MASS_LIST_CREATE', 'CorreoMasivoLista', saved.id);
    return saved;
  }

  async deleteList(usuarioId: string, listaId: string) {
    await this.ownList(usuarioId, listaId);
    const used = await this.prisma.correoMasivoCampana.count({ where: { listaId } });
    if (used > 0) {
      throw new ConflictException('Esa lista tiene campañas: no se puede borrar.');
    }
    await this.prisma.correoMasivoLista.deleteMany({ where: { id: listaId, usuarioId } });
    await this.audit(usuarioId, 'PLATFORM_MASS_LIST_DELETE', 'CorreoMasivoLista', listaId);
    return { ok: true };
  }

  /** A page of a list's people, and whether each one unsubscribed (D-MAIL-11 A). */
  async contacts(usuarioId: string, listaId: string, page = 0) {
    const lista = await this.ownList(usuarioId, listaId);
    const [total, rows] = await Promise.all([
      this.prisma.correoMasivoContacto.count({ where: { listaId } }),
      this.prisma.correoMasivoContacto.findMany({
        where: { listaId },
        orderBy: { email: 'asc' },
        skip: Math.max(0, page) * PAGE,
        take: PAGE,
        select: { id: true, email: true, nombre: true, createdAt: true },
      }),
    ]);
    const out = await this.prisma.correoMasivoBaja.findMany({
      where: { email: { in: rows.map((row) => row.email) } },
      select: { email: true },
    });
    const gone = new Set(out.map((row) => row.email));
    return {
      lista,
      total,
      pagina: Math.max(0, page),
      porPagina: PAGE,
      contactos: rows.map((row) => ({ ...row, baja: gone.has(row.email) })),
    };
  }

  /** Adds the people of a CSV or of typed lines; repeated ones are left as they were. */
  async addContacts(usuarioId: string, listaId: string, text: string) {
    await this.ownList(usuarioId, listaId);
    const { contactos, invalidas } = parseContacts(text);
    if (contactos.length === 0) {
      throw new BadRequestException('No encontramos ninguna dirección de correo válida.');
    }
    const total = await this.prisma.correoMasivoContacto.count({ where: { listaId } });
    if (total + contactos.length > LIST_MAX_CONTACTS) {
      const room = Math.max(0, LIST_MAX_CONTACTS - total);
      throw new BadRequestException(
        `Una lista tiene hasta ${LIST_MAX_CONTACTS} personas: entran ${room} más.`,
      );
    }
    const created = await this.prisma.correoMasivoContacto.createMany({
      data: contactos.map((contact) => ({ listaId, ...contact })),
      skipDuplicates: true,
    });
    await this.audit(usuarioId, 'PLATFORM_MASS_CONTACTS_ADD', 'CorreoMasivoLista', listaId);
    return { agregados: created.count, repetidos: contactos.length - created.count, invalidas };
  }

  async removeContact(usuarioId: string, listaId: string, contactoId: string) {
    const removed = await this.prisma.correoMasivoContacto.deleteMany({
      where: { id: contactoId, listaId, Lista: { usuarioId } },
    });
    if (removed.count !== 1) throw new NotFoundException('Esa persona no está en la lista.');
    await this.audit(usuarioId, 'PLATFORM_MASS_CONTACT_REMOVE', 'CorreoMasivoLista', listaId);
    return { ok: true };
  }

  /** The administrator's campaigns, with how many went, failed, or were left out. */
  async campaigns(usuarioId: string) {
    const rows = await this.prisma.correoMasivoCampana.findMany({
      where: { usuarioId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        asunto: true,
        estado: true,
        programadaPara: true,
        iniciadaEn: true,
        terminadaEn: true,
        repetir: true,
        sugeridaPara: true,
        createdAt: true,
        Lista: { select: { id: true, nombre: true } },
      },
    });
    const counts = await this.counts(rows.map((row) => row.id));
    return rows.map(({ Lista, ...row }) => ({ ...row, lista: Lista, envios: counts.get(row.id) }));
  }

  async campaign(usuarioId: string, id: string) {
    const row = await this.prisma.correoMasivoCampana.findFirst({
      where: { id, usuarioId },
      select: {
        id: true,
        listaId: true,
        asunto: true,
        html: true,
        estado: true,
        programadaPara: true,
        iniciadaEn: true,
        terminadaEn: true,
        repetir: true,
        siguienteEn: true,
        sugeridaPara: true,
        Lista: { select: { nombre: true } },
      },
    });
    if (!row) throw new NotFoundException('Esa campaña no existe.');
    const counts = await this.counts([id]);
    const { Lista, ...rest } = row;
    return { ...rest, lista: Lista.nombre, envios: counts.get(id) };
  }

  async createCampaign(usuarioId: string, input: CampaignInput) {
    await this.ownList(usuarioId, input.listaId);
    const saved = await this.prisma.correoMasivoCampana.create({
      data: { usuarioId, listaId: input.listaId, ...this.content(input) },
      select: { id: true },
    });
    await this.audit(usuarioId, 'PLATFORM_MASS_CAMPAIGN_CREATE', 'CorreoMasivoCampana', saved.id);
    return saved;
  }

  /** Only a draft changes: once it is scheduled, it first goes back to draft. */
  async updateCampaign(usuarioId: string, id: string, input: CampaignInput) {
    await this.ownList(usuarioId, input.listaId);
    const changed = await this.prisma.correoMasivoCampana.updateMany({
      where: { id, usuarioId, estado: 'BORRADOR' },
      data: { listaId: input.listaId, ...this.content(input) },
    });
    if (changed.count !== 1) {
      throw new ConflictException('Solo se cambia una campaña en borrador.');
    }
    await this.audit(usuarioId, 'PLATFORM_MASS_CAMPAIGN_UPDATE', 'CorreoMasivoCampana', id);
    return { id };
  }

  async deleteCampaign(usuarioId: string, id: string) {
    const removed = await this.prisma.correoMasivoCampana.deleteMany({
      where: { id, usuarioId, estado: 'BORRADOR' },
    });
    if (removed.count !== 1) {
      throw new ConflictException('Solo se borra una campaña en borrador.');
    }
    await this.audit(usuarioId, 'PLATFORM_MASS_CAMPAIGN_DELETE', 'CorreoMasivoCampana', id);
    return { ok: true };
  }

  /**
   * Sends a draft campaign now, or schedules it (up to a year ahead). It needs the sending
   * subdomain and the unsubscribe link configured, a subject, a text and someone to send it to.
   */
  async schedule(usuarioId: string, id: string, enviarEn?: string) {
    this.requireSending();
    const row = await this.prisma.correoMasivoCampana.findFirst({
      where: { id, usuarioId, estado: 'BORRADOR' },
      select: { asunto: true, html: true, listaId: true },
    });
    if (!row) throw new ConflictException('Solo se envía una campaña en borrador.');
    if (!row.asunto.trim()) throw new BadRequestException('Escribí el asunto.');
    if (!hasMailContent(row.html)) throw new BadRequestException('Escribí el mensaje.');
    const people = await this.prisma.correoMasivoContacto.count({
      where: { listaId: row.listaId },
    });
    if (people === 0) throw new BadRequestException('La lista no tiene a nadie.');
    const now = new Date();
    const at = enviarEn ? new Date(enviarEn) : now;
    if (Number.isNaN(at.getTime()) || at.getTime() < now.getTime() - 60_000) {
      throw new BadRequestException('Elegí un momento que no haya pasado.');
    }
    if (at.getTime() > now.getTime() + SCHEDULE_MAX_DAYS * 86_400_000) {
      throw new BadRequestException('Se programa hasta un año adelante.');
    }
    const taken = await this.prisma.correoMasivoCampana.updateMany({
      where: { id, usuarioId, estado: 'BORRADOR' },
      data: { estado: 'PROGRAMADA', programadaPara: at },
    });
    if (taken.count !== 1) throw new ConflictException('Solo se envía una campaña en borrador.');
    await this.audit(usuarioId, 'PLATFORM_MASS_CAMPAIGN_SCHEDULE', 'CorreoMasivoCampana', id);
    return { id, estado: 'PROGRAMADA', programadaPara: at };
  }

  /**
   * Stops a campaign: a scheduled one goes back to draft; one that is going out stops, and the
   * people it had not reached yet are left out.
   */
  async cancel(usuarioId: string, id: string) {
    const back = await this.prisma.correoMasivoCampana.updateMany({
      where: { id, usuarioId, estado: 'PROGRAMADA' },
      data: { estado: 'BORRADOR', programadaPara: null },
    });
    let estado = 'BORRADOR';
    if (back.count !== 1) {
      const stopped = await this.prisma.correoMasivoCampana.updateMany({
        where: { id, usuarioId, estado: 'ENVIANDO' },
        // A stopped campaign does not leave its next draft either.
        data: { estado: 'CANCELADA', terminadaEn: new Date(), siguienteEn: null },
      });
      if (stopped.count !== 1) throw new ConflictException('Esa campaña ya no se puede frenar.');
      await this.prisma.correoMasivoEnvio.updateMany({
        where: { campanaId: id, estado: 'PENDIENTE' },
        data: { estado: 'OMITIDO', error: 'Campaña frenada.' },
      });
      estado = 'CANCELADA';
    }
    await this.audit(usuarioId, 'PLATFORM_MASS_CAMPAIGN_CANCEL', 'CorreoMasivoCampana', id);
    return { id, estado };
  }

  /**
   * SSD-MAIL-001 v0.9 (D-MAIL-13 A) — a list's welcome and series: its steps in order of days,
   * with how many went out of each.
   */
  async steps(usuarioId: string, listaId: string) {
    const lista = await this.ownList(usuarioId, listaId);
    const pasos = await this.prisma.correoMasivoPaso.findMany({
      where: { listaId },
      orderBy: [{ dias: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, dias: true, asunto: true, createdAt: true },
    });
    const sent = pasos.length
      ? await this.prisma.correoMasivoEnvio.groupBy({
          by: ['pasoId'],
          where: { pasoId: { in: pasos.map((p) => p.id) }, estado: 'ENVIADO' },
          _count: { _all: true },
        })
      : [];
    const count = new Map(sent.map((row) => [row.pasoId, row._count._all]));
    const opened = pasos.length
      ? await this.prisma.correoMasivoEnvio.groupBy({
          by: ['pasoId'],
          where: { pasoId: { in: pasos.map((p) => p.id) }, abiertoEn: { not: null } },
          _count: { _all: true },
        })
      : [];
    const opens = new Map(opened.map((row) => [row.pasoId, row._count._all]));
    return {
      activa: lista.serieActiva,
      activadaEn: lista.serieActivadaEn,
      pasos: pasos.map((p) => ({
        ...p,
        enviados: count.get(p.id) ?? 0,
        abiertos: opens.get(p.id) ?? 0,
      })),
    };
  }

  async step(usuarioId: string, listaId: string, pasoId: string) {
    const paso = await this.prisma.correoMasivoPaso.findFirst({
      where: { id: pasoId, listaId, Lista: { usuarioId } },
      select: { id: true, dias: true, asunto: true, html: true },
    });
    if (!paso) throw new NotFoundException('Ese correo de la serie no existe.');
    return paso;
  }

  async createStep(usuarioId: string, listaId: string, input: StepInput) {
    await this.ownList(usuarioId, listaId);
    const total = await this.prisma.correoMasivoPaso.count({ where: { listaId } });
    if (total >= STEPS_MAX) {
      throw new BadRequestException(`Una serie tiene hasta ${STEPS_MAX} correos.`);
    }
    const saved = await this.prisma.correoMasivoPaso.create({
      data: { listaId, ...this.stepContent(input) },
      select: { id: true },
    });
    await this.audit(usuarioId, 'PLATFORM_MASS_STEP_CREATE', 'CorreoMasivoPaso', saved.id);
    return saved;
  }

  /** A change applies to the mails of this step that have not gone out yet. */
  async updateStep(usuarioId: string, listaId: string, pasoId: string, input: StepInput) {
    const changed = await this.prisma.correoMasivoPaso.updateMany({
      where: { id: pasoId, listaId, Lista: { usuarioId } },
      data: this.stepContent(input),
    });
    if (changed.count !== 1) throw new NotFoundException('Ese correo de la serie no existe.');
    await this.audit(usuarioId, 'PLATFORM_MASS_STEP_UPDATE', 'CorreoMasivoPaso', pasoId);
    return { id: pasoId };
  }

  /** Its mails go with it, those already sent included (they stop counting). */
  async deleteStep(usuarioId: string, listaId: string, pasoId: string) {
    const removed = await this.prisma.correoMasivoPaso.deleteMany({
      where: { id: pasoId, listaId, Lista: { usuarioId } },
    });
    if (removed.count !== 1) throw new NotFoundException('Ese correo de la serie no existe.');
    await this.audit(usuarioId, 'PLATFORM_MASS_STEP_DELETE', 'CorreoMasivoPaso', pasoId);
    return { ok: true };
  }

  /**
   * Turns the series on: from now on, whoever joins the list gets its mails (D-MAIL-13 A: nobody
   * who was already there). Needs sending configured and at least one mail with subject and text.
   */
  async activateSeries(usuarioId: string, listaId: string) {
    this.requireSending();
    await this.ownList(usuarioId, listaId);
    const pasos = await this.prisma.correoMasivoPaso.findMany({
      where: { listaId },
      select: { asunto: true, html: true },
    });
    if (pasos.length === 0) throw new BadRequestException('Agregá al menos un correo a la serie.');
    if (pasos.some((p) => !p.asunto.trim() || !hasMailContent(p.html))) {
      throw new BadRequestException('Cada correo de la serie necesita asunto y texto.');
    }
    const changed = await this.prisma.correoMasivoLista.updateMany({
      where: { id: listaId, usuarioId, serieActiva: false },
      data: { serieActiva: true, serieActivadaEn: new Date() },
    });
    if (changed.count !== 1) throw new ConflictException('La serie ya está activa.');
    await this.audit(usuarioId, 'PLATFORM_MASS_SERIES_ON', 'CorreoMasivoLista', listaId);
    return { activa: true };
  }

  /**
   * Pauses it: what had not gone out is left out, and turning it on again only reaches people who
   * join after that.
   */
  async pauseSeries(usuarioId: string, listaId: string) {
    const changed = await this.prisma.correoMasivoLista.updateMany({
      where: { id: listaId, usuarioId, serieActiva: true },
      data: { serieActiva: false },
    });
    if (changed.count !== 1) throw new ConflictException('La serie no está activa.');
    await this.prisma.correoMasivoEnvio.updateMany({
      where: { estado: 'PENDIENTE', Paso: { listaId } },
      data: { estado: 'OMITIDO', error: 'Serie pausada.' },
    });
    await this.audit(usuarioId, 'PLATFORM_MASS_SERIES_OFF', 'CorreoMasivoLista', listaId);
    return { activa: false };
  }

  private stepContent(input: StepInput) {
    if (!Number.isInteger(input.dias) || input.dias < 0 || input.dias > STEP_DAYS_MAX) {
      throw new BadRequestException(`Los días van de 0 a ${STEP_DAYS_MAX}.`);
    }
    const { asunto, html } = this.content({ listaId: '', asunto: input.asunto, html: input.html });
    return { dias: input.dias, asunto, html };
  }

  private requireSending() {
    if (!massFrom() || !unsubscribeSecret() || !publicSite()) {
      throw new ServiceUnavailableException(
        'Los envíos masivos no están configurados todavía (remitente, clave de baja o sitio público).',
      );
    }
  }

  /**
   * D-MAIL-11 A — someone with a signed link asks not to get mass mail any more, from any list.
   * Public: the signature is the only key. Saying it twice changes nothing.
   */
  async unsubscribe(e: string, t: string) {
    const secret = unsubscribeSecret();
    const email = secret ? unsubscribeEmail(e, t, secret) : null;
    if (!email) throw new BadRequestException('Ese enlace no es válido.');
    await this.prisma.correoMasivoBaja.upsert({ where: { email }, create: { email }, update: {} });
    await this.prisma.correoMasivoEnvio.updateMany({
      where: { email, estado: 'PENDIENTE' },
      data: { estado: 'OMITIDO', error: 'Se dio de baja.' },
    });
    return { ok: true };
  }

  private content(input: CampaignInput) {
    const html = (input.html ?? '').trim();
    if (html.length > HTML_MAX) throw new BadRequestException('El mensaje es demasiado largo.');
    return {
      asunto: (input.asunto ?? '').trim().slice(0, 998),
      html: html ? cleanMailHtml(html) : '',
      ...(input.repetir ? { repetir: input.repetir } : {}),
    };
  }

  private async counts(ids: string[]) {
    const groups = ids.length
      ? await this.prisma.correoMasivoEnvio.groupBy({
          by: ['campanaId', 'estado'],
          where: { campanaId: { in: ids } },
          _count: { _all: true },
        })
      : [];
    const out = new Map<string, Record<string, number>>();
    for (const id of ids)
      out.set(id, {
        total: 0,
        PENDIENTE: 0,
        ENVIANDO: 0,
        ENVIADO: 0,
        ERROR: 0,
        OMITIDO: 0,
        abiertos: 0,
        conClic: 0,
      });
    for (const group of groups) {
      const row = group.campanaId ? out.get(group.campanaId) : undefined;
      if (!row) continue;
      row[group.estado] = group._count._all;
      row.total += group._count._all;
    }
    await this.addOpens(ids, out);
    return out;
  }

  /** D-MAIL-19: how many opened each campaign and how many touched a link, as Resend reports. */
  private async addOpens(ids: string[], out: Map<string, Record<string, number>>) {
    if (!ids.length) return;
    for (const [key, field] of [
      ['abiertos', 'abiertoEn'],
      ['conClic', 'clicEn'],
    ] as const) {
      const seen = await this.prisma.correoMasivoEnvio.groupBy({
        by: ['campanaId'],
        where: { campanaId: { in: ids }, [field]: { not: null } },
        _count: { _all: true },
      });
      for (const group of seen) {
        const row = group.campanaId ? out.get(group.campanaId) : undefined;
        if (row) row[key] = group._count._all;
      }
    }
  }

  private async ownList(usuarioId: string, listaId: string) {
    const lista = await this.prisma.correoMasivoLista.findFirst({
      where: { id: listaId, usuarioId },
      select: { id: true, nombre: true, serieActiva: true, serieActivadaEn: true },
    });
    // Another administrator's list reads as missing.
    if (!lista) throw new NotFoundException('Esa lista no existe.');
    return lista;
  }

  private async unique<T>(write: () => Promise<T>, message: string): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(message);
      }
      throw error;
    }
  }

  /** Written to the administrator's own Business audit log, ids only. */
  private async audit(usuarioId: string, accion: string, entidad: string, entidadId: string) {
    const actor = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { businessId: true },
    });
    if (!actor) return;
    await this.prisma.auditLog.create({
      data: {
        businessId: actor.businessId,
        usuarioId,
        accion,
        entidadAfectada: entidad,
        entidadId,
      },
    });
  }
}
