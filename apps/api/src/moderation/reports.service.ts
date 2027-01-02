import { HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { platformAdminEmails } from '../auth/mfa/mfa-policy.service';
import { DEFAULT_WEB_APP_URL } from '../auth/password-reset.service';
import { EmailService } from '../email/email.service';
import { isServableChatFile } from '../messaging/chat-files';
import { contactOf } from '../negocio/negocio.service';
import { brandOf } from '../negocio/marca';
import { normalizeAlias } from '../network-profiles/profile-rules';
import { PublicProfileReader } from '../network-profiles/public-profile.reader';
import { publicName } from '../orders/order-ratings.service';
import { PrismaService } from '../prisma/prisma.service';
import { shownTo } from '../store-blocks/blocks';
import type {
  ChatCopy,
  CreatorCopy,
  OpinionCopy,
  ProductCopy,
  ReportCopy,
  StoreCopy,
} from './report-copy';
import { newReportEmail } from './report-emails';
import { CHAT_COPY, REPORTS_PER_DAY, reasonOf, type Reason, type Subject } from './report-rules';
import { businessWebUrl } from '../common/web-sites';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Who reports: a buyer, a store's own customer or someone of a team. */
export type Reporter = { compradorId: string } | { clienteId: string } | { usuarioId: string };

export type Reported =
  | { tipo: 'TIENDA'; businessId: string }
  | { tipo: 'PRODUCTO'; businessId: string; productoId: string }
  | { tipo: 'CREADOR'; alias: string }
  /** OR-B4-077: a customer's comment in «Opiniones». */
  | { tipo: 'OPINION'; businessId: string; opinionId: string }
  /** A chat of whoever reports it: a customer's with that store, or a creator's. */
  | {
      tipo: 'CHAT';
      persona:
        | { customerId: string; businessId: string }
        | { externalUserId: string; conversationId: string };
    }
  /** OR-B4-067: a customer or a creator, by whoever of the team reads their chat. */
  | { tipo: 'PERSONA'; team: TeamReader; conversationId: string; participantId: string };

/** Someone of a team; `readsAll` (Owner, Admin) also reads the chats they are not in. */
export type TeamReader = { businessId: string; userId: string; readsAll: boolean };

type Columns = Pick<
  Prisma.ReporteUncheckedCreateInput,
  'comercioId' | 'productoId' | 'conversationId' | 'creadorId' | 'reportadoId' | 'opinionId'
>;
/** What was found: the columns of the report, what it is about, its copy and its name in the email. */
type Found = {
  columns: Columns;
  sobre: Subject;
  copy: ReportCopy;
  nombre: string;
  tienda: string | null;
};

const gone = (message: string) => new NotFoundException(message);

/**
 * OR-B4-065 «Reportar» — receives the reports of buyers, store customers and teams, with a copy of
 * what they were looking at, and tells Wapsell by email. Nothing of this reaches the reported one,
 * and no answer says more than «received». Crosses businesses and people on purpose (system
 * client, ADR-DAT-019 allowlist); every caller proved before that the person can see what they
 * report.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: PublicProfileReader,
    private readonly email: EmailService,
  ) {}

  async report(
    reporter: Reporter,
    reported: Reported,
    input: { motivo: string; detalle?: string },
    now = new Date(),
  ): Promise<{ enviado: true; repetido: boolean }> {
    const { motivo, detalle } = reasonOf(reported.tipo, input.motivo, input.detalle);
    const who = await this.identified(reporter);
    const found = await this.look(reported);
    const same = { ...who, ...found.columns, tipo: reported.tipo, estado: 'ABIERTO' };
    const open = await this.prisma.reporte.findFirst({ where: same, select: { id: true } });
    if (open) return { enviado: true, repetido: true };
    const today = await this.prisma.reporte.count({
      where: { ...who, createdAt: { gte: new Date(now.getTime() - DAY_MS) } },
    });
    if (today >= REPORTS_PER_DAY) {
      throw new HttpException(
        'Ya enviaste muchos reportes hoy. Probá de nuevo mañana.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    try {
      await this.prisma.reporte.create({
        data: { ...same, motivo, detalle, contenido: found.copy as unknown as Prisma.JsonObject },
      });
    } catch (error) {
      // Two taps at once: the database keeps one open report.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return { enviado: true, repetido: true };
      throw error;
    }
    // Whoever reports does not wait for the email; without it, the report is on the screen anyway.
    this.tellWapsell(reported, found, motivo, detalle).catch((error: Error) =>
      this.logger.warn(`report email failed: ${error.message}`),
    );
    return { enviado: true, repetido: false };
  }

  /** A store's customer who has a Wapsell account is that buyer, whichever door they came by. */
  private async identified(reporter: Reporter): Promise<Reporter> {
    if (!('clienteId' in reporter)) return reporter;
    const { compradorId } = await this.prisma.cliente.findUniqueOrThrow({
      where: { id: reporter.clienteId },
      select: { compradorId: true },
    });
    return compradorId ? { compradorId } : reporter;
  }

  private look(reported: Reported): Promise<Found> {
    if (reported.tipo === 'TIENDA') return this.store(reported.businessId);
    if (reported.tipo === 'PRODUCTO') return this.product(reported);
    if (reported.tipo === 'CREADOR') return this.creator(reported.alias);
    if (reported.tipo === 'PERSONA') return this.person(reported);
    if (reported.tipo === 'OPINION') return this.opinion(reported);
    return this.chat(reported.persona);
  }

  private async store(businessId: string): Promise<Found> {
    const store = await this.prisma.empresa.findUniqueOrThrow({
      where: { id: businessId },
      select: { nombre: true, configuracion: true },
    });
    const { logo } = brandOf(store.configuracion);
    const copy: StoreCopy = {
      nombre: store.nombre,
      descripcion: contactOf(store.configuracion).descripcion || null,
      logo:
        logo?.tipo === 'IMAGEN' ? { storageKey: logo.storageKey, mimeType: logo.mimeType } : null,
    };
    return {
      columns: { comercioId: businessId },
      sobre: 'TIENDA',
      copy,
      nombre: store.nombre,
      tienda: null,
    };
  }

  private async product(reported: { businessId: string; productoId: string }): Promise<Found> {
    const product = await this.prisma.producto.findFirst({
      where: { id: reported.productoId, businessId: reported.businessId },
      select: {
        id: true,
        nombre: true,
        marca: true,
        descripcion: true,
        precioMinorista: true,
        ProductoFoto: {
          orderBy: { orden: 'asc' },
          select: { id: true, storageKey: true, mimeType: true },
        },
        Empresa: { select: { nombre: true } },
      },
    });
    if (!product) throw gone('Ese producto ya no está.');
    const copy: ProductCopy = {
      nombre: product.nombre,
      marca: product.marca,
      descripcion: product.descripcion,
      precio: product.precioMinorista.toFixed(2),
      fotos: product.ProductoFoto,
    };
    return {
      columns: { comercioId: reported.businessId, productoId: product.id },
      sobre: 'PRODUCTO',
      copy,
      nombre: product.nombre,
      tienda: product.Empresa.nombre,
    };
  }

  /** A comment anyone sees in the store. Its copy keeps no name: whoever wrote it may leave. */
  private async opinion(reported: { businessId: string; opinionId: string }): Promise<Found> {
    const opinion = await this.prisma.valoracionPedido.findFirst({
      where: {
        id: reported.opinionId,
        businessId: reported.businessId,
        comentario: { not: null },
        suspendidoAt: null,
      },
      select: {
        id: true,
        estrellas: true,
        comentario: true,
        Cliente: { select: { nombre: true, Empresa: { select: { nombre: true } } } },
      },
    });
    if (!opinion) throw gone('Esa opinión ya no está.');
    const copy: OpinionCopy = {
      estrellas: opinion.estrellas,
      comentario: opinion.comentario as string,
    };
    return {
      columns: { comercioId: reported.businessId, opinionId: opinion.id },
      sobre: 'OPINION',
      copy,
      nombre: publicName(opinion.Cliente.nombre),
      tienda: opinion.Cliente.Empresa.nombre,
    };
  }

  private async creator(rawAlias: string): Promise<Found> {
    const alias = normalizeAlias(rawAlias);
    const [profile, owner] = await Promise.all([
      this.profiles.byAlias(alias),
      this.prisma.networkProfile.findUnique({ where: { alias }, select: { userId: true } }),
    ]);
    if (!profile || !owner) throw gone('Ese perfil ya no se ve.');
    const showcase = profile.creador;
    const copy: CreatorCopy = {
      alias: profile.alias,
      nombre: profile.nombreVisible,
      bio: profile.bio,
      titular: showcase?.titular ?? null,
      presentacion: showcase?.presentacion ?? null,
      redes: (showcase?.redes ?? []).map(({ red, url }) => ({ red, url })),
      servicios: (showcase?.servicios ?? []).map(({ titulo, descripcion }) => ({
        titulo,
        descripcion,
      })),
      trabajos: (showcase?.portfolio ?? []).map(({ titulo, url, foto }) => ({
        titulo: titulo || (foto ? 'Foto sin título' : ''),
        url,
      })),
    };
    return {
      columns: { creadorId: owner.userId },
      sobre: 'CREADOR',
      copy,
      nombre: `@${profile.alias}`,
      tienda: null,
    };
  }

  /**
   * The newest messages the person can see: from when they joined, never the deleted ones. A
   * customer has one chat with the store; if there are more, theirs is the last one that moved.
   */
  private async chat(persona: Extract<Reported, { tipo: 'CHAT' }>['persona']): Promise<Found> {
    const place = await this.prisma.conversationParticipant.findFirst({
      where: { ...persona, leftAt: null, removedAt: null, Conversation: { deletedAt: null } },
      orderBy: { Conversation: { updatedAt: 'desc' } },
      select: {
        businessId: true,
        conversationId: true,
        joinedAt: true,
        Conversation: { select: { Empresa: { select: { nombre: true } } } },
      },
    });
    if (!place) throw gone('Ese chat ya no está.');
    const { businessId, conversationId } = place;
    const own = 'customerId' in persona ? persona.customerId : persona.externalUserId;
    const seen = { createdAt: { gte: place.joinedAt }, ...shownTo(own) };
    return {
      columns: { comercioId: businessId, conversationId },
      sobre: 'TIENDA',
      copy: await this.newest({ conversationId, businessId, ...seen }, own),
      nombre: place.Conversation.Empresa.nombre,
      tienda: null,
    };
  }

  /**
   * OR-B4-067 — a customer or a creator of a chat of the team, with the newest messages that team
   * member can read. Not in a chat of another business, nor in one they do not take part in.
   */
  private async person({
    team: { businessId, userId, readsAll },
    conversationId,
    participantId,
  }: Extract<Reported, { tipo: 'PERSONA' }>): Promise<Found> {
    const [person, reader] = await Promise.all([
      this.prisma.conversationParticipant.findFirst({
        where: {
          id: participantId,
          conversationId,
          businessId,
          userId: null,
          Conversation: { deletedAt: null },
        },
        select: {
          customerId: true,
          externalUserId: true,
          Cliente: { select: { nombre: true } },
          ExternalUser: { select: { NetworkProfile: { select: { alias: true } } } },
          Conversation: { select: { Empresa: { select: { nombre: true } } } },
        },
      }),
      this.prisma.conversationParticipant.findFirst({
        where: { conversationId, businessId, userId, leftAt: null, removedAt: null },
        select: { joinedAt: true },
      }),
    ]);
    if (!person || !(reader || readsAll)) throw gone('Esa persona ya no está en este chat.');
    const { customerId, externalUserId } = person;
    const since = readsAll || !reader ? {} : { createdAt: { gte: reader.joinedAt } };
    const alias = person.ExternalUser?.NetworkProfile?.alias;
    return {
      columns: {
        comercioId: businessId,
        conversationId,
        ...(customerId ? { reportadoId: customerId } : { creadorId: externalUserId }),
      },
      sobre: customerId ? 'CLIENTE' : 'CREADOR',
      copy: await this.newest(
        { conversationId, businessId, ...since },
        (customerId ?? externalUserId) as string,
      ),
      nombre: person.Cliente?.nombre ?? (alias ? `@${alias}` : 'un creador'),
      tienda: person.Conversation.Empresa.nombre,
    };
  }

  /** The newest messages of a chat, never the deleted ones; `own` is whose chat it is. */
  private async newest(where: Prisma.MessageWhereInput, own: string): Promise<ChatCopy> {
    const messages = await this.prisma.message.findMany({
      where: { ...where, deletedAt: null },
      orderBy: { sequence: 'desc' },
      take: CHAT_COPY,
      select: {
        type: true,
        content: true,
        createdAt: true,
        authorUserId: true,
        authorCustomerId: true,
        authorExternalUserId: true,
        Attachment: {
          where: { deletedAt: null },
          select: { id: true, filename: true, mimeType: true },
        },
      },
    });
    const from = (m: (typeof messages)[number]): ChatCopy['mensajes'][number]['de'] => {
      if (m.type === 'SYSTEM') return 'AVISO';
      if (m.authorCustomerId === own || m.authorExternalUserId === own) return 'PERSONA';
      return m.authorUserId ? 'TIENDA' : 'OTRA';
    };
    return {
      mensajes: messages.reverse().map((m) => ({
        de: from(m),
        texto: m.content,
        fecha: m.createdAt.toISOString(),
        archivos: m.Attachment.filter((a) => isServableChatFile(a.mimeType)).map((a) => ({
          id: a.id,
          nombre: a.filename,
          mimeType: a.mimeType,
        })),
      })),
    };
  }

  private async tellWapsell(reported: Reported, found: Found, motivo: Reason, detalle: string) {
    // SSD-IAM-003: Wapsell's console is on the business site.
    const base = businessWebUrl(process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL);
    const mail = newReportEmail({
      sobre: found.sobre,
      nombre: found.nombre,
      tienda: found.tienda,
      chat: reported.tipo === 'CHAT' || reported.tipo === 'PERSONA',
      motivo,
      detalle,
      link: `${base}/es/platform-admin/reportes`,
    });
    await Promise.all(
      [...platformAdminEmails()].map((address) =>
        this.email.send(address, mail.subject, mail.html),
      ),
    );
  }
}
