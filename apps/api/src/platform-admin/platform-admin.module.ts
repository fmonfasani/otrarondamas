import { BusinessRolesDesignService } from './business-roles-design.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { PlatformAdminController } from './platform-admin.controller';
import { DevelopmentController } from './development/development.controller';
import { DevelopmentService } from './development/development.service';
import { PlatformAdminGuard } from './platform-admin.guard';
import { PlatformAdminService } from './platform-admin.service';
import { PlatformInsightsService } from './platform-insights.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [PlatformAdminController, DevelopmentController],
  providers: [
    BusinessRolesDesignService,
    DevelopmentService,
    PlatformAdminGuard,
    PlatformAdminService,
    PlatformInsightsService,
  ],
  exports: [PlatformAdminService],
})
export class PlatformAdminModule {}
