import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { NetworkProfilesController } from './network-profiles.controller';
import { NetworkProfilesService } from './network-profiles.service';
import { PublicProfileReader } from './public-profile.reader';

/** SSD-PRF-001 (Wapsell Red, N1) — network profiles and capabilities of the person. */
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [NetworkProfilesController],
  providers: [NetworkProfilesService, PublicProfileReader],
})
export class NetworkProfilesModule {}
