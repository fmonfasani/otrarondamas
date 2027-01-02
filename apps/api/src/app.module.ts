import { Module } from '@nestjs/common';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DesignSystemModule } from './design-system/design-system.module';
import { PrismaModule } from './prisma/prisma.module';
import { I18nModule } from './i18n/i18n.module';
import { AuthModule } from './auth/auth.module';
import { AttributionModule } from './attribution/attribution.module';
import { CollaborationsModule } from './collaborations/collaborations.module';
import { NetworkSettlementsModule } from './network-settlements/network-settlements.module';
import { NetworkProfilesModule } from './network-profiles/network-profiles.module';
import { ModerationModule } from './moderation/moderation.module';
import { StoreBlocksModule } from './store-blocks/store-blocks.module';
import { CatalogModule } from './catalog/catalog.module';
import { BaseCatalogProposalsModule } from './catalog/base/base-catalog-proposals.module';
import { PlatformCatalogModule } from './platform-admin/catalogos-base/platform-catalog.module';
import { OffersModule } from './offers/offers.module';
import { CombosModule } from './combos/combos.module';
import { SalesModule } from './sales/sales.module';
import { PaymentsModule } from './payments/payments.module';
import { MercadoPagoModule } from './payments/mercadopago/mercadopago.module';
import { SuscripcionModule } from './suscripcion/suscripcion.module';
import { ArcaModule } from './arca/arca.module';
import { CashRegisterModule } from './cash-register/cash-register.module';
import { UsersModule } from './users/users.module';
import { InventoryModule } from './inventory/inventory.module';
import { PurchasesModule } from './purchases/purchases.module';
import { AuthorizationsModule } from './authorizations/authorizations.module';
import { StoreModule } from './store/store.module';
import { OrdersModule } from './orders/orders.module';
import { CustomersModule } from './customers/customers.module';
import { CuentaCorrienteModule } from './cuenta-corriente/cuenta-corriente.module';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { DossierModule } from './dossier/dossier.module';
import { InvitationsModule } from './invitations/invitations.module';
import { HealthModule } from './health/health.module';
import { MembershipModule } from './membership/membership.module';
import { PedidosWapsellModule } from './pedidos-wapsell/pedidos-wapsell.module';
import { PlatformMailModule } from './platform-mail/platform-mail.module';
import { MassMailModule } from './mass-mail/mass-mail.module';
import { MembershipRevocationModule } from './membership/membership-revocation.module';
import { BusinessContextModule } from './business-context/business-context.module';
import { MessagingModule } from './messaging/messaging.module';
import { DevolucionesModule } from './devoluciones/devoluciones.module';
import { ReportsModule } from './reports/reports.module';
import { AuditoriaModule } from './auditoria/auditoria.module';
import { NegocioModule } from './negocio/negocio.module';
import { BranchesModule } from './branches/branches.module';
import { BranchScopeInterceptor } from './branches/branch-scope.interceptor';
import { AuditModule } from './audit/audit.module';
import { EmailModule } from './email/email.module';
import { PlatformAdminModule } from './platform-admin/platform-admin.module';
import { PerformanceModule } from './performance/performance.module';
import { ObservabilityModule } from './observability/observability.module';
import { OrderEventsModule } from './orders/order-events.service';
import { ExplorerModule } from './explorer/explorer.module';
// import { SMSNotificationsModule } from './sms-notifications/sms-notifications.module'; // DEFERRED
// import { SearchModule } from './search/search.module'; // TODO: Fix schema issues
// import { AssetsModule } from './assets/assets.module'; // TODO: Enable after implementation
// import { SeoModule } from './seo/seo.module'; // TODO: Fix service imports
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { AiModule } from './ai/ai.module';
import { PermissionsGuard } from './auth/guards/permissions.guard';
import { BusinessRolesShadow } from './authorization/business-roles';
import { StaffIdentityGuard } from './auth/guards/staff-identity.guard';

@Module({
  imports: [
    PrismaModule,
    DesignSystemModule,
    // P13-1: Internationalization (i18n) - Multi-language support
    I18nModule,
    AuthModule,
    NetworkProfilesModule,
    AttributionModule,
    CollaborationsModule,
    NetworkSettlementsModule,
    // OR-B4-065: «Reportar», and Wapsell's answer to each report.
    ModerationModule,
    StoreBlocksModule,
    CatalogModule,
    BaseCatalogProposalsModule,
    PlatformCatalogModule,
    OffersModule,
    CombosModule,
    SalesModule,
    PaymentsModule,
    MercadoPagoModule,
    // OR-B4-074: the Business pays its Wapsell plan.
    SuscripcionModule,
    ArcaModule,
    CashRegisterModule,
    UsersModule,
    InventoryModule,
    PurchasesModule,
    AuthorizationsModule,
    StoreModule,
    OrdersModule,
    CustomersModule,
    CuentaCorrienteModule,
    LoyaltyModule,
    DossierModule,
    InvitationsModule,
    HealthModule,
    // S-V1-01: membership reads (no own controllers).
    MembershipModule,
    PedidosWapsellModule,
    PlatformMailModule,
    MassMailModule,
    // Identity & Membership: Owner-controlled Membership status transitions.
    MembershipRevocationModule,
    // S-V1-02: context resolution + adapter (no controllers).
    BusinessContextModule,
    // M1: Messaging module boundary; domain capabilities are introduced in later milestones.
    MessagingModule,
    // P3-2: Devoluciones (Returns) API
    DevolucionesModule,
    ReportsModule,
    AuditoriaModule,
    NegocioModule,
    // SSD-SUC-001 E1: branches, their points of sale and who works in each.
    BranchesModule,
    // D-ALTA-01 / D-DOC-05: the AI shared by every feature (provider and model by configuration).
    AiModule,
    // P4-3: Audit Log Reporting API
    AuditModule,
    // P8-2: Email Notifications Module
    EmailModule,
    PlatformAdminModule,
    // Rendimiento (Owner, 2026-11-26): how the platform answers, minute by minute.
    PerformanceModule,
    ObservabilityModule,
    OrderEventsModule,
    // Marketplace (Owner, 2026-11-26): Wapsell's explorer of stores and offers.
    ExplorerModule,
    // P8-3: SMS Notifications (OTP, alerts, transactional)
    // SMSNotificationsModule, // DEFERRED: Twilio missing peer deps (scmp) - post-MVP
    // P14-1: Full-Text Search with Elasticsearch
    // SearchModule, // TODO: Fix Prisma schema issues and service imports
    // P12-1: CDN Infrastructure - Asset Management Service
    // AssetsModule, // TODO: Enable after asset service is fully implemented
    // P15-1: SEO & Metadata - OG tags, JSON-LD, sitemaps
    // SeoModule, // TODO: Fix PrismaService import path
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // OR-B4-060 C1: the global PermissionsGuard compares with each Business's role rows.
    BusinessRolesShadow,
    // Global guards, in this order: authentication first (populates
    // request.user from the JWT), then permission authorization
    // (@CanonicalPermission, reads the already populated request.user). See
    // the comment in jwt-auth.guard.ts on why this has to be global and not
    // a per-controller @UseGuards.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: StaffIdentityGuard },
    // SSD-SUC-001: after the guards, the branches this request reaches.
    { provide: APP_INTERCEPTOR, useClass: BranchScopeInterceptor },
  ],
})
export class AppModule {}
