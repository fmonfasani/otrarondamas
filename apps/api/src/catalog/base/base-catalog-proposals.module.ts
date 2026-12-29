import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module';
import { BusinessContextModule } from '../../business-context/business-context.module';
import { BaseCatalogProposalsController } from './base-catalog-proposals.controller';
import { BaseCatalogProposalsService } from './base-catalog-proposals.service';

/** F1e E5 — a business proposes its products for the base catalogs (Platform decides: PlatformCatalogModule). */
@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [BaseCatalogProposalsController],
  providers: [BaseCatalogProposalsService],
})
export class BaseCatalogProposalsModule {}
