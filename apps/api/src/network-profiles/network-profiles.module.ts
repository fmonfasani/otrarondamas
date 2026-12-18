import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { MessagingModule } from '../messaging/messaging.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CreatorDiscoveryController } from './creator-discovery.controller';
import { CreatorDiscoveryService } from './creator-discovery.service';
import { CreatorDirectoryReader } from './creator-directory.reader';
import { CreatorsController } from './creators.controller';
import { CreatorsService } from './creators.service';
import { NetworkProfilesController } from './network-profiles.controller';
import { NetworkProfilesService } from './network-profiles.service';
import { PublicProfileReader } from './public-profile.reader';

/** SSD-PRF-001 + SSD-CRE-001 (Wapsell Red) — the person's network profile, capabilities and creator showcase. */
@Module({
  imports: [PrismaModule, AuthModule, BusinessContextModule, MessagingModule],
  controllers: [NetworkProfilesController, CreatorsController, CreatorDiscoveryController],
  providers: [
    NetworkProfilesService,
    PublicProfileReader,
    CreatorsService,
    CreatorDirectoryReader,
    CreatorDiscoveryService,
  ],
})
export class NetworkProfilesModule {}
