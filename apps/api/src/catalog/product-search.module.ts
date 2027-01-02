import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductSearchService } from './product-search.service';

/** SSD-SRC-001: the one search of products, for every module with a screen that lists them. */
@Module({
  imports: [PrismaModule],
  providers: [ProductSearchService],
  exports: [ProductSearchService],
})
export class ProductSearchModule {}
