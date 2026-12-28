import { Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { AuditReportingService } from './audit-reporting.service';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';

@Module({
  // D-RPT-02 A: the old /audit-logs controller is gone; the business's audit trail is /auditoria.
  imports: [PrismaModule, AuthModule, BusinessContextModule],
  providers: [AuditService, AuditReportingService],
  exports: [AuditService, AuditReportingService],
})
export class AuditModule {}
