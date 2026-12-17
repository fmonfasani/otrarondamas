import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CreatorsController } from './creators.controller';
import { CreatorsService } from './creators.service';
import { NetworkProfilesController } from './network-profiles.controller';
import { NetworkProfilesService } from './network-profiles.service';
import { PublicProfileReader } from './public-profile.reader';

/** SSD-PRF-001 + SSD-CRE-001 (Wapsell Red) — the person's network profile, capabilities and creator showcase. */
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [NetworkProfilesController, CreatorsController],
  providers: [NetworkProfilesService, PublicProfileReader, CreatorsService],
})
export class NetworkProfilesModule {}
