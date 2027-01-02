import { Module } from '@nestjs/common';
import { BusinessContextModule } from '../business-context/business-context.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';

@Module({
  imports: [PrismaModule, BusinessContextModule],
  controllers: [BranchesController],
  providers: [BranchesService],
})
export class BranchesModule {}
