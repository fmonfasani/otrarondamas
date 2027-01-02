import {
  BadRequestException,
  Injectable,
  Optional,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';
import { shownTo } from '../store-blocks/blocks';
import { EmailService } from '../email/email.service';
import type { BusinessContext } from '../business-context/business-context.types';
import { notificationPreview } from './messaging.service';
import { PerformanceCollector } from '../performance/performance.collector';
import { escapeHtml } from '../common/escape-html';
import { businessWebUrl, customerWebUrl } from '../common/web-sites';
import {
  WITH_STORED_ROLE,
  hasCanonicalPermission,
  holderOf,
} from '../authorization/canonical-permissions';

/**
 * E3 (messaging like WhatsApp) — alerts that reach a team member with Wapsell closed.
 *
 * - **Push.** A browser that accepted notifications («Activar avisos») gets every new message
 *   at once, like WhatsApp, while that person has no Wapsell screen open (open screens
 *   already chime and notify by themselves, E2). Needs the VAPID keys (VAPID_PUBLIC_KEY,
 *   VAPID_PRIVATE_KEY); without them push is simply off.
 * - **E-mail.** When a customer's message stays unread MESSAGE_ALERT_AFTER_MS (10 min) and
 *   the person has no screen open, one e-mail per run of unread messages (it is sent again
 *   only after they read and new ones pile up).
 *
 * Paquete 1 F1: the customer is alerted too — push when the store answers (or a notice like
 * «Confirmamos tu pedido» arrives) with the store closed, and one e-mail per run of unread
 * answers. Nobody is alerted about a conversation they are not in.
 */

/**
 * Paquete 1 S2 — the push services browsers really use. The server only ever posts to these:
 * a subscription pointing anywhere else (an internal address, say) is refused, so nobody can
 * make Wapsell call a URL of their choosing. PUSH_EXTRA_HOSTS adds hosts (tests).
 */
const PUSH_SERVICE_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Opera
  /(^|\.)push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari
  /\.notify\.windows\.com$/, // Edge on Windows
];

export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  const extra = (process.env.PUSH_EXTRA_HOSTS ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  const host = url.hostname.toLowerCase();
  return extra.includes(host) || PUSH_SERVICE_HOSTS.some((pattern) => pattern.test(host));
}

/** Who a browser subscription belongs to: a team member or a customer. */
export type PushOwner = { userId: string | null; customerId: string | null };

type IsOnline = (
  businessId: string,
  actor: { userId: string | null; customerId: string | null },
) => boolean;

const minutes = (ms: number) => Math.round(ms / 60_000);

/** «$ 3.000,00», as the rest of the notices. */
const pesos = (n: number) =>
  `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** How long a customer's message waits unread before the e-mail. */
export function alertAfterMs(): number {
  const configured = Number(process.env.MESSAGE_ALERT_AFTER_MS);
  return Number.isFinite(configured) && configured >= 0 ? configured : 10 * 60_000;
}

/** How often the e-mail check runs; 0 turns it off. */
export function alertEveryMs(): number {
  const configured = Number(process.env.MESSAGE_ALERT_EVERY_MS);
  return Number.isFinite(configured) && configured >= 0 ? configured : 60_000;
}

/** The e-mail about unread customer messages. Every value from people is escaped. */
export function unreadEmail(input: {
  personName: string;
  customerName: string;
  businessName: string;
  unread: number;
  preview: string;
  link: string;
  afterMinutes: number;
}): { subject: string; html: string } {
  const subject = `${input.customerName} te escribió en ${input.businessName}`;
  const count = input.unread === 1 ? 'un mensaje' : `${input.unread} mensajes`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;color:#141413;max-width:520px">
  <p>Hola ${escapeHtml(input.personName)},</p>
  <p><b>${escapeHtml(input.customerName)}</b> te dejó ${count} en <b>${escapeHtml(input.businessName)}</b> y todavía no lo leíste:</p>
  <blockquote style="margin:16px 0;padding:12px 16px;border-left:3px solid #f68677;background:#faf9f5">${escapeHtml(input.preview)}</blockquote>
  <p><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#f68677;color:#141413;text-decoration:none;font-weight:600">Responder</a></p>
  <p style="color:#77736d;font-size:12px">Te avisamos porque pasaron ${input.afterMinutes} minutos y no tenías Wapsell abierto.</p>
</div>`;
  return { subject, html };
}

/** Paquete 1 F1 — the e-mail to a customer whose answer from the store is still unread. */
export function replyEmail(input: {
  customerName: string;
  businessName: string;
  unread: number;
  preview: string;
  link: string;
}): { subject: string; html: string } {
  const subject = `${input.businessName} te respondió`;
  const count = input.unread === 1 ? 'un mensaje' : `${input.unread} mensajes`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;color:#141413;max-width:520px">
  <p>Hola ${escapeHtml(input.customerName)},</p>
  <p><b>${escapeHtml(input.businessName)}</b> te dejó ${count} que todavía no leíste:</p>
  <blockquote style="margin:16px 0;padding:12px 16px;border-left:3px solid #0a6fd6;background:#f3f8fd">${escapeHtml(input.preview)}</blockquote>
  <p><a href="${escapeHtml(input.link)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#f68677;color:#141413;text-decoration:none;font-weight:600">Ver el chat</a></p>
  <p style="color:#77736d;font-size:12px">Te avisamos porque le escribiste a ${escapeHtml(input.businessName)} desde su tienda en Wapsell.</p>
</div>`;
  return { subject, html };
}

interface DueAlert {
  participantId: string;
  businessId: string;
  userId: string;
  conversationId: string;
  unread: number;
}

interface DueReply {
  participantId: string;
  businessId: string;
  customerId: string;
  conversationId: string;
  unread: number;
}

@Injectable()
export class MessagingAlertsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MessagingAlertsService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private isOnline: IsOnline = () => false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    // Rendimiento: how many pushes went out or failed.
    @Optional() private readonly performance?: PerformanceCollector,
  ) {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (publicKey && privateKey) {
      try {
        webpush.setVapidDetails(
          process.env.VAPID_SUBJECT || 'mailto:no-reply@wapsell.com',
          publicKey,
          privateKey,
        );
      } catch (error) {
        this.logger.error(`push disabled, invalid VAPID keys: ${(error as Error).message}`);
      }
    }
  }

  /** The gateway knows who has a screen open; it registers itself (no circular dependency). */
  usePresence(isOnline: IsOnline): void {
    this.isOnline = isOnline;
  }

  onModuleInit(): void {
    const every = alertEveryMs();
    if (every <= 0) return;
    this.timer = setInterval(() => {
      this.emailUnread().catch((error: unknown) =>
        this.logger.warn(`unread e-mails failed: ${(error as Error)?.message ?? String(error)}`),
      );
    }, every);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ------------------------------------------------------------------ push

  pushEnabled(): boolean {
    return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  }

  pushSettings() {
    return {
      enabled: this.pushEnabled(),
      publicKey: this.pushEnabled() ? process.env.VAPID_PUBLIC_KEY : null,
    };
  }

  /**
   * This browser accepted push, for a team member or a customer (paquete 1 F1). A browser
   * re-used by someone else moves to them. Only real push services (S2).
   */
  async subscribe(
    owner: PushOwner & { businessId: string },
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  ): Promise<void> {
    if (!owner.userId && !owner.customerId) return;
    if (!isPushService(subscription.endpoint)) {
      throw new BadRequestException('Ese navegador no usa un servicio de avisos conocido');
    }
    const who = {
      userId: owner.userId ?? null,
      customerId: owner.userId ? null : owner.customerId,
    };
    await this.prisma.pushSubscription.upsert({
      where: {
        businessId_endpoint: { businessId: owner.businessId, endpoint: subscription.endpoint },
      },
      create: {
        businessId: owner.businessId,
        ...who,
        endpoint: subscription.endpoint,
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth,
      },
      update: { ...who, p256dh: subscription.keys.p256dh, auth: subscription.keys.auth },
    });
  }

  async unsubscribe(owner: PushOwner & { businessId: string }, endpoint: string): Promise<void> {
    if (!owner.userId && !owner.customerId) return;
    await this.prisma.pushSubscription.deleteMany({
      where: {
        businessId: owner.businessId,
        endpoint,
        ...(owner.userId ? { userId: owner.userId } : { customerId: owner.customerId }),
      },
    });
    // Owner 2026-12-28: one switch for all the buyer's stores, so turning it off is for all too.
    if (!owner.userId && owner.customerId) {
      const siblings = await this.buyerSiblings([owner.customerId]);
      if (siblings.length > 0) {
        await this.prisma.pushSubscription.deleteMany({
          where: { endpoint, userId: null, customerId: { in: siblings } },
        });
      }
    }
  }

  /**
   * Owner 2026-12-28 — a Wapsell buyer's store accounts (Cliente.compradorId): every store
   * where they are a customer, active, never the internal business.
   */
  private buyerAccounts(compradorId: string) {
    return this.prisma.cliente.findMany({
      where: { compradorId, activo: true, Empresa: { interno: false } },
      select: { id: true, businessId: true },
    });
  }

  /**
   * Owner 2026-12-28 — the other store accounts of the buyers behind these customers. One
   * «Activar avisos» is for all of a buyer's stores: a browser subscribed in one store hears
   * from the others too. Customers without a Wapsell account (one store only) have none.
   */
  private async buyerSiblings(customerIds: string[]): Promise<string[]> {
    if (customerIds.length === 0) return [];
    const own = await this.prisma.cliente.findMany({
      where: { id: { in: customerIds }, compradorId: { not: null } },
      select: { compradorId: true },
    });
    const buyers = [...new Set(own.map((c) => c.compradorId as string))];
    if (buyers.length === 0) return [];
    const all = await this.prisma.cliente.findMany({
      where: { compradorId: { in: buyers }, activo: true },
      select: { id: true },
    });
    return all.map((c) => c.id).filter((id) => !customerIds.includes(id));
  }

  /** Owner 2026-12-28 — whether push is on, and in how many stores the buyer is a customer. */
  async buyerPushSettings(compradorId: string) {
    return { ...this.pushSettings(), tiendas: (await this.buyerAccounts(compradorId)).length };
  }

  /**
   * Owner 2026-12-28 — «Activar avisos» from the buyer's «Chat»: this browser hears from every
   * store where they are a customer. A store where this browser is already a team member's
   * keeps it (the owner of a store who is also a customer of it, on one phone).
   */
  async subscribeBuyer(
    compradorId: string,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  ): Promise<number> {
    if (!isPushService(subscription.endpoint)) {
      throw new BadRequestException('Ese navegador no usa un servicio de avisos conocido');
    }
    const accounts = await this.buyerAccounts(compradorId);
    const staffHere = new Set(
      (
        await this.prisma.pushSubscription.findMany({
          where: {
            endpoint: subscription.endpoint,
            userId: { not: null },
            businessId: { in: accounts.map((a) => a.businessId) },
          },
          select: { businessId: true },
        })
      ).map((s) => s.businessId),
    );
    let stores = 0;
    for (const account of accounts) {
      if (staffHere.has(account.businessId)) continue;
      await this.subscribe(
        { businessId: account.businessId, userId: null, customerId: account.id },
        subscription,
      );
      stores += 1;
    }
    return stores;
  }

  /** Owner 2026-12-28 — «Desactivar avisos» from the buyer's «Chat»: for all their stores. */
  async unsubscribeBuyer(compradorId: string, endpoint: string): Promise<void> {
    const accounts = await this.buyerAccounts(compradorId);
    if (accounts.length === 0) return;
    await this.prisma.pushSubscription.deleteMany({
      where: { endpoint, userId: null, customerId: { in: accounts.map((a) => a.id) } },
    });
  }

  /**
   * A message was saved: push it to whoever of the conversation is away (no Wapsell screen
   * open). Team members hear from customers and colleagues, never about the system's notices;
   * customers hear from the store, notices included (paquete 1 F1). Best-effort; a browser
   * that no longer exists is forgotten.
   */
  async pushNewMessage(messageId: string): Promise<number> {
    if (!this.pushEnabled()) return 0;
    const message = await this.prisma.message.findUnique({
      where: { id: messageId },
      select: {
        businessId: true,
        conversationId: true,
        authorUserId: true,
        authorCustomerId: true,
        authorExternalUserId: true,
        type: true,
        content: true,
        deletedAt: true,
        automatic: true,
        retenidoPara: true,
        Attachment: { where: { deletedAt: null }, select: { mimeType: true, filename: true } },
      },
    });
    if (!message || message.deletedAt) return 0;
    // Owner 2026-12-26: in a customers' group, the other customers hear from each other too.
    const group = await this.prisma.conversation.findUnique({
      where: { id: message.conversationId },
      select: { createdByCustomerId: true, nombre: true },
    });
    const customersGroup = Boolean(group?.createdByCustomerId);

    const participants = await this.prisma.conversationParticipant.findMany({
      where: {
        conversationId: message.conversationId,
        businessId: message.businessId,
        leftAt: null,
        removedAt: null,
        OR: [
          { userId: { not: null }, Membership: { status: 'ACTIVE' } },
          { customerId: { not: null } },
        ],
      },
      select: { userId: true, customerId: true },
    });
    const away = (actor: PushOwner) => !this.isOnline(message.businessId, actor);
    // E6b: nor about what the store sent by itself.
    const staff =
      message.type === 'SYSTEM' || message.automatic
        ? []
        : participants
            .filter((p) => p.userId && p.userId !== message.authorUserId)
            .filter(away)
            .map((p) => p.userId as string);
    // E6a: whoever muted this chat hears nothing from it.
    const muted = await this.mutedIn(message.businessId, message.conversationId, staff);
    const staffAwake = staff.filter((id) => !muted.has(id));
    const customers =
      message.authorCustomerId && !customersGroup
        ? []
        : participants
            // OR-B4-065: nothing from a store they blocked.
            .filter((p) => p.customerId && !message.retenidoPara.includes(p.customerId))
            .filter((p) => p.customerId !== message.authorCustomerId)
            .filter(away)
            .map((p) => p.customerId as string);
    if (staffAwake.length === 0 && customers.length === 0) return 0;

    const own = await this.prisma.pushSubscription.findMany({
      where: {
        businessId: message.businessId,
        OR: [{ userId: { in: staffAwake } }, { customerId: { in: customers } }],
      },
    });
    // Owner 2026-12-28: a buyer who turned avisos on in any of their stores hears from this one.
    const siblings = await this.buyerSiblings(customers);
    const elsewhere =
      siblings.length > 0
        ? await this.prisma.pushSubscription.findMany({
            where: { userId: null, customerId: { in: siblings } },
          })
        : [];
    // One notice per browser: a buyer's browser is saved once per store; this store's row first.
    const seen = new Set<string>();
    const subscriptions = [...own, ...elsewhere].filter((s) => {
      const key = `${s.userId ? 'u' : 'c'}:${s.endpoint}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (subscriptions.length === 0) return 0;

    const body = notificationPreview(message);
    const forStaff = subscriptions.some((s) => s.userId)
      ? JSON.stringify({
          title: await this.authorName(message),
          body,
          url: `/panel/mensajes?c=${message.conversationId}`,
          tag: message.conversationId,
        })
      : '';
    const business = subscriptions.some((s) => s.customerId)
      ? await this.prisma.empresa.findUnique({
          where: { id: message.businessId },
          select: { nombre: true, slug: true },
        })
      : null;
    let forCustomer = business
      ? JSON.stringify({
          title: business.nombre,
          body,
          url: `/tienda/${business.slug}/chat`,
          tag: `tienda-${message.businessId}`,
        })
      : '';
    if (business && customersGroup) {
      // The group's name; who wrote it before the text (a customer by name, or the store).
      const who = message.authorCustomerId
        ? ((
            await this.prisma.cliente.findFirst({
              where: { id: message.authorCustomerId, businessId: message.businessId },
              select: { nombre: true },
            })
          )?.nombre ?? 'Cliente')
        : business.nombre;
      forCustomer = JSON.stringify({
        title: group?.nombre ?? 'Grupo',
        body: `${who}: ${body}`,
        url: `/tienda/${business.slug}/chat/grupos/${message.conversationId}`,
        tag: `grupo-${message.conversationId}`,
      });
    }

    return this.sendAll(subscriptions, (s) => (s.userId ? forStaff : forCustomer));
  }

  /**
   * D-PAY-24 + Owner 2026-12-30 — a paid order waiting to be accepted, or a transfer a customer
   * said they made, reaches the phones of who can answer it (ORDER_CONFIRM), with Wapsell closed
   * or open: the store has 3 (or 30) minutes. An order the team itself made by confirming a
   * transfer (it never waits: `aceptarAntes` null) is not news to anyone.
   */
  async pushOrderToTeam(event: {
    businessId: string;
    orderId: string;
    transferencia?: boolean;
  }): Promise<number> {
    if (!this.pushEnabled()) return 0;
    const notice = event.transferencia
      ? await this.transferNotice(event.businessId, event.orderId)
      : await this.orderNotice(event.businessId, event.orderId);
    if (!notice) return 0;
    const members = await this.prisma.membership.findMany({
      where: { businessId: event.businessId, status: 'ACTIVE' },
      select: { userId: true, role: true, ...WITH_STORED_ROLE },
    });
    const answerers = members
      .filter((m) => hasCanonicalPermission(holderOf(m), 'ORDER_CONFIRM'))
      .map((m) => m.userId);
    if (answerers.length === 0) return 0;
    return this.pushToTeam(event.businessId, answerers, { ...notice, url: '/panel/pedidos/vivo' });
  }

  /** Something for these team members and not about a chat: to their browsers with the avisos on. */
  async pushToTeam(
    businessId: string,
    userIds: string[],
    notice: { title: string; body: string; url: string; tag: string },
  ): Promise<number> {
    if (!this.pushEnabled() || userIds.length === 0) return 0;
    const subscriptions = await this.prisma.pushSubscription.findMany({
      where: { businessId, userId: { in: userIds } },
    });
    const payload = JSON.stringify(notice);
    return this.sendAll(subscriptions, () => payload);
  }

  /**
   * SSD-ATR-001 PR D — something for the person and not about a store's chat: to every browser where
   * this buyer turned the avisos on, once each.
   */
  async pushToBuyer(
    compradorId: string,
    notice: { title: string; body: string; url: string; tag: string },
  ): Promise<number> {
    if (!this.pushEnabled()) return 0;
    const accounts = await this.buyerAccounts(compradorId);
    if (accounts.length === 0) return 0;
    const saved = await this.prisma.pushSubscription.findMany({
      where: { userId: null, customerId: { in: accounts.map((a) => a.id) } },
    });
    const browsers = [...new Map(saved.map((s) => [s.endpoint, s])).values()];
    const payload = JSON.stringify(notice);
    return this.sendAll(browsers, () => payload);
  }

  private async orderNotice(businessId: string, orderId: string) {
    const order = await this.prisma.pedido.findFirst({
      where: { id: orderId, businessId },
      select: { estado: true, aceptarAntes: true, numero: true, total: true, costoEnvio: true },
    });
    if (order?.estado !== 'RECIBIDO' || !order.aceptarAntes) return null;
    const amount = Number(order.total) + Number(order.costoEnvio ?? 0);
    return {
      title: order.numero ? `Pedido nuevo N° ${order.numero}` : 'Pedido nuevo',
      body: `Entró un pedido pagado de ${pesos(amount)}. Aceptalo antes de que pasen los 3 minutos.`,
      tag: `pedido-${orderId}`,
    };
  }

  private async transferNotice(businessId: string, checkoutId: string) {
    const checkout = await this.prisma.checkoutPedido.findFirst({
      where: { id: checkoutId, businessId, estado: 'ESPERA_TRANSFERENCIA' },
      select: { total: true, costoEnvio: true, Cliente: { select: { nombre: true } } },
    });
    if (!checkout) return null;
    const amount = Number(checkout.total) + Number(checkout.costoEnvio ?? 0);
    return {
      title: 'Transferencia para confirmar',
      body: `${checkout.Cliente.nombre || 'Un cliente'} dice que te transfirió ${pesos(amount)}. Revisá tu cuenta y confirmala en 30 minutos.`,
      tag: `transferencia-${checkoutId}`,
    };
  }

  /** Posts one payload to each browser; drops the ones the push service says are gone. */
  private async sendAll(
    subscriptions: Array<{
      id: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      userId: string | null;
    }>,
    payloadFor: (subscription: { userId: string | null }) => string,
  ): Promise<number> {
    let delivered = 0;
    for (const subscription of subscriptions) {
      // S2: a row saved before the check, or edited by hand, never makes the server call it.
      if (!isPushService(subscription.endpoint)) {
        await this.prisma.pushSubscription
          .delete({ where: { id: subscription.id } })
          .catch(() => undefined);
        continue;
      }
      try {
        await this.deliver(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          payloadFor(subscription),
          { TTL: 60 * 60 },
        );
        delivered += 1;
        this.performance?.push(true);
        await this.prisma.pushSubscription.update({
          where: { id: subscription.id },
          data: { lastUsedAt: new Date() },
        });
      } catch (error) {
        this.performance?.push(false);
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await this.prisma.pushSubscription
            .delete({ where: { id: subscription.id } })
            .catch(() => undefined);
        } else {
          this.logger.warn(`push failed (${status ?? 'network'}) for a subscription`);
        }
      }
    }
    return delivered;
  }

  /** The Web Push call itself (encrypts and posts to the browser's push service). */
  protected deliver(
    target: { endpoint: string; keys: { p256dh: string; auth: string } },
    payload: string,
    options: { TTL: number },
  ) {
    return webpush.sendNotification(target, payload, options);
  }

  /** E6a — the team members who muted this chat. */
  private async mutedIn(businessId: string, conversationId: string, userIds: string[]) {
    if (userIds.length === 0) return new Set<string>();
    const rows = await this.prisma.conversationPreference.findMany({
      where: {
        businessId,
        conversationId,
        userId: { in: userIds },
        mutedUntil: { gt: new Date() },
      },
      select: { userId: true },
    });
    return new Set(rows.map((r) => r.userId));
  }

  private async authorName(message: {
    businessId: string;
    authorUserId: string | null;
    authorCustomerId: string | null;
    authorExternalUserId?: string | null;
  }) {
    // SSD-CRE-001: a creator is named by their public profile.
    if (message.authorExternalUserId) {
      const profile = await this.prisma.networkProfile.findUnique({
        where: { userId: message.authorExternalUserId },
        select: { nombreVisible: true },
      });
      return profile?.nombreVisible ?? 'Un creador';
    }
    if (message.authorCustomerId) {
      const customer = await this.prisma.cliente.findFirst({
        where: { id: message.authorCustomerId, businessId: message.businessId },
        select: { nombre: true },
      });
      return customer?.nombre ?? 'Un cliente';
    }
    if (message.authorUserId) {
      const user = await this.prisma.user.findUnique({
        where: { id: message.authorUserId },
        select: { nombre: true },
      });
      return user?.nombre ?? 'Alguien del equipo';
    }
    return 'Wapsell';
  }

  // ---------------------------------------------------------------- e-mail

  /**
   * One pass of the unread-customer-message e-mails. Returns how many were sent. Safe to
   * call concurrently (a pass already running makes the next one a no-op).
   */
  async emailUnread(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = await this.prisma.$queryRaw<DueAlert[]>`
        SELECT p.id AS "participantId", p."businessId", p."userId", p."conversationId",
               count(m.id)::int AS unread
        FROM "ConversationParticipant" p
        JOIN "Conversation" c ON c.id = p."conversationId" AND c."businessId" = p."businessId" AND c."deletedAt" IS NULL
        JOIN "Membership" mb ON mb."userId" = p."userId" AND mb."businessId" = p."businessId" AND mb.status = 'ACTIVE'
        LEFT JOIN "ConversationReadState" s ON s."participantId" = p.id
        JOIN "Message" m ON m."conversationId" = p."conversationId" AND m."businessId" = p."businessId"
        WHERE p."userId" IS NOT NULL AND p."leftAt" IS NULL AND p."removedAt" IS NULL
          AND m."authorCustomerId" IS NOT NULL AND m."deletedAt" IS NULL
          AND m."createdAt" >= p."joinedAt"
          AND m."createdAt" > COALESCE(s."lastReadAt", '-infinity'::timestamp)
          -- E6a: a muted chat sends no e-mail.
          AND NOT EXISTS (
            SELECT 1 FROM "ConversationPreference" cp
            WHERE cp."conversationId" = p."conversationId" AND cp."businessId" = p."businessId"
              AND cp."userId" = p."userId" AND cp."mutedUntil" > ${now}
          )
        GROUP BY p.id, p."businessId", p."userId", p."conversationId", s."lastAlertedAt"
        HAVING min(m."createdAt") <= ${new Date(now.getTime() - alertAfterMs())}
           AND (s."lastAlertedAt" IS NULL OR s."lastAlertedAt" < min(m."createdAt"))
        LIMIT 200`;
      let sent = 0;
      for (const alert of due) {
        // Someone looking at Wapsell already sees the count and hears the chime.
        if (this.isOnline(alert.businessId, { userId: alert.userId, customerId: null })) continue;
        if (await this.emailOne(alert, now)) sent += 1;
      }
      // Paquete 1 F1: customers with the store's answer unread.
      const replies = await this.prisma.$queryRaw<DueReply[]>`
        SELECT p.id AS "participantId", p."businessId", p."customerId", p."conversationId",
               count(m.id)::int AS unread
        FROM "ConversationParticipant" p
        JOIN "Conversation" c ON c.id = p."conversationId" AND c."businessId" = p."businessId" AND c."deletedAt" IS NULL
        LEFT JOIN "ConversationReadState" s ON s."participantId" = p.id
        JOIN "Message" m ON m."conversationId" = p."conversationId" AND m."businessId" = p."businessId"
        WHERE p."customerId" IS NOT NULL AND p."leftAt" IS NULL AND p."removedAt" IS NULL
          AND m."authorUserId" IS NOT NULL AND m."deletedAt" IS NULL
          AND m."createdAt" >= p."joinedAt"
          AND m."createdAt" > COALESCE(s."lastReadAt", '-infinity'::timestamp)
          -- OR-B4-065: whoever blocked the store only hears about their order (the notices).
          AND NOT p."customerId" = ANY(m."retenidoPara")
          AND (m.type = 'SYSTEM' OR NOT EXISTS (
            SELECT 1 FROM "TiendaBloqueada" b JOIN "Cliente" cl ON cl.id = p."customerId"
            WHERE b."comercioId" = p."businessId"
              AND (b."clienteId" = cl.id OR b."compradorId" = cl."compradorId")
          ))
        GROUP BY p.id, p."businessId", p."customerId", p."conversationId", s."lastAlertedAt"
        HAVING min(m."createdAt") <= ${new Date(now.getTime() - alertAfterMs())}
           AND (s."lastAlertedAt" IS NULL OR s."lastAlertedAt" < min(m."createdAt"))
        LIMIT 200`;
      for (const reply of replies) {
        if (this.isOnline(reply.businessId, { userId: null, customerId: reply.customerId })) {
          continue;
        }
        if (await this.emailCustomer(reply, now)) sent += 1;
      }
      return sent;
    } finally {
      this.running = false;
    }
  }

  private async emailOne(alert: DueAlert, now: Date): Promise<boolean> {
    // Marked first: a slow or failing mail provider must never turn into repeated e-mails.
    await this.prisma.$executeRaw`
      INSERT INTO "ConversationReadState" (id, "participantId", "businessId", "lastAlertedAt", "updatedAt")
      VALUES (gen_random_uuid()::text, ${alert.participantId}, ${alert.businessId}, ${now}, now())
      ON CONFLICT ("participantId", "businessId") DO UPDATE SET "lastAlertedAt" = EXCLUDED."lastAlertedAt"`;

    const [user, business, newest] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: alert.userId },
        select: { email: true, nombre: true },
      }),
      this.prisma.empresa.findUnique({ where: { id: alert.businessId }, select: { nombre: true } }),
      this.prisma.message.findFirst({
        where: {
          conversationId: alert.conversationId,
          businessId: alert.businessId,
          deletedAt: null,
          authorCustomerId: { not: null },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          content: true,
          authorCustomerId: true,
          Attachment: { where: { deletedAt: null }, select: { mimeType: true, filename: true } },
        },
      }),
    ]);
    if (!user?.email || !newest?.authorCustomerId) return false;
    const customer = await this.prisma.cliente.findFirst({
      where: { id: newest.authorCustomerId, businessId: alert.businessId },
      select: { nombre: true },
    });
    const mail = unreadEmail({
      personName: user.nombre,
      customerName: customer?.nombre ?? 'Un cliente',
      businessName: business?.nombre ?? 'tu negocio',
      unread: alert.unread,
      preview: notificationPreview(newest),
      // SSD-IAM-003: the panel is on Wapsell Negocios' site.
      link: `${businessWebUrl(customerWebUrl())}/panel/mensajes?c=${alert.conversationId}`,
      afterMinutes: minutes(alertAfterMs()),
    });
    return this.email.send(user.email, mail.subject, mail.html);
  }

  /** Paquete 1 F1 — one e-mail to the customer about the store's unread answers. */
  private async emailCustomer(reply: DueReply, now: Date): Promise<boolean> {
    // Marked first, as for the team: never repeated e-mails.
    await this.prisma.$executeRaw`
      INSERT INTO "ConversationReadState" (id, "participantId", "businessId", "lastAlertedAt", "updatedAt")
      VALUES (gen_random_uuid()::text, ${reply.participantId}, ${reply.businessId}, ${now}, now())
      ON CONFLICT ("participantId", "businessId") DO UPDATE SET "lastAlertedAt" = EXCLUDED."lastAlertedAt"`;

    const [customer, business, newest] = await Promise.all([
      this.prisma.cliente.findFirst({
        where: { id: reply.customerId, businessId: reply.businessId },
        select: { email: true, nombre: true },
      }),
      this.prisma.empresa.findUnique({
        where: { id: reply.businessId },
        select: { nombre: true, slug: true },
      }),
      this.prisma.message.findFirst({
        where: {
          conversationId: reply.conversationId,
          businessId: reply.businessId,
          deletedAt: null,
          authorUserId: { not: null },
          ...shownTo(reply.customerId),
        },
        orderBy: { createdAt: 'desc' },
        select: {
          content: true,
          Attachment: { where: { deletedAt: null }, select: { mimeType: true, filename: true } },
        },
      }),
    ]);
    if (!customer?.email || !business || !newest) return false;
    const mail = replyEmail({
      customerName: customer.nombre,
      businessName: business.nombre,
      unread: reply.unread,
      preview: notificationPreview(newest),
      link: `${customerWebUrl()}/tienda/${business.slug}/chat`,
    });
    return this.email.send(customer.email, mail.subject, mail.html);
  }
}
