import { Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { TenantPrismaService } from './tenant-prisma.service';
import { CompanyScopedPrismaService } from './company-scoped-prisma.service';
import { PersonScopedPrismaService } from './person-scoped-prisma.service';

/**
 * ADR-DAT-019: two database roles. CompanyScopedPrismaService (inside one business) uses
 * TenantPrismaService (`wapsell_app`), which is deliberately not exported; PrismaService
 * (`wapsell_system`) is only for the files in system-client-allowlist.json. PersonScopedPrismaService
 * (SSD-PRF-001) is the same `wapsell_app` client limited to one person instead of one business.
 */
@Module({
  providers: [
    PrismaService,
    TenantPrismaService,
    CompanyScopedPrismaService,
    PersonScopedPrismaService,
  ],
  exports: [PrismaService, CompanyScopedPrismaService, PersonScopedPrismaService],
})
export class PrismaModule {}
