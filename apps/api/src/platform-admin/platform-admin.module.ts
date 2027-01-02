import { BusinessRolesDesignService } from './business-roles-design.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { PlatformAdminController } from './platform-admin.controller';
import { DevelopmentController } from './development/development.controller';
import { DevelopmentService } from './development/development.service';
import { EvolutionController } from './development/evolution.controller';
import { EvolutionService } from './development/evolution.service';
import { TrackingController } from './development/tracking.controller';
import { TrackingService } from './development/tracking.service';
import { ArchitectureController } from './development/architecture.controller';
import { ArchitectureService } from './development/architecture.service';
import { PlanningController } from './development/planning.controller';
import { PlanningService } from './development/planning.service';
import { LifecycleController } from './development/lifecycle.controller';
import { LifecycleService } from './development/lifecycle.service';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PlatformAdminService } from './platform-admin.service';
import { PlatformInsightsService } from './platform-insights.service';
import { PlatformUsageController } from './usage/platform-usage.controller';
import { PlatformUsageService } from './usage/platform-usage.service';
import { PlatformFlowsService } from './usage/platform-flows.service';
import { OrderIntegrityService } from '../process-intelligence/order-integrity.service';
import { SalesProcessService } from '../process-intelligence/sales-process.service';
import { CashProcessService } from '../process-intelligence/cash-process.service';
import { AttributionProcessService } from '../process-intelligence/attribution-process.service';
import { CollaborationsProcessService } from '../process-intelligence/collaborations-process.service';
import { SettlementsProcessService } from '../process-intelligence/settlements-process.service';
import { PurchasesProcessService } from '../process-intelligence/purchases-process.service';
import { UsageSnapshotScheduler } from './usage/usage-snapshot.scheduler';
import { UsageVisitCollector } from './usage/usage-visit.collector';
import { UsageGuideService } from './usage/usage-guide.service';
import { PlatformMailModule } from '../platform-mail/platform-mail.module';
import { SuscripcionModule } from '../suscripcion/suscripcion.module';
import { WapsellInvoicesController } from './wapsell-invoices.controller';

@Module({
  imports: [PrismaModule, AuthModule, PlatformMailModule, SuscripcionModule],
  controllers: [
    PlatformAdminController,
    WapsellInvoicesController,
    DevelopmentController,
    EvolutionController,
    TrackingController,
    ArchitectureController,
    PlanningController,
    LifecycleController,
    PlatformUsageController,
  ],
  providers: [
    BusinessRolesDesignService,
    DevelopmentService,
    EvolutionService,
    TrackingService,
    ArchitectureService,
    PlanningService,
    LifecycleService,
    PlatformAdminGuard,
    PlatformAdminService,
    PlatformInsightsService,
    PlatformUsageService,
    PlatformFlowsService,
    OrderIntegrityService,
    SalesProcessService,
    CashProcessService,
    PurchasesProcessService,
    AttributionProcessService,
    CollaborationsProcessService,
    SettlementsProcessService,
    UsageSnapshotScheduler,
    UsageVisitCollector,
    UsageGuideService,
  ],
  exports: [PlatformAdminService, UsageVisitCollector],
})
export class PlatformAdminModule {}
