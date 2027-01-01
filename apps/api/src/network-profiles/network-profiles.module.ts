import { Module } from '@nestjs/common';
import { AttributionUpkeepModule } from '../attribution/attribution-upkeep.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessContextModule } from '../business-context/business-context.module';
import { MessagingModule } from '../messaging/messaging.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProfilePhotoModule } from '../profile-photo/profile-photo.module';
import { CreatorDiscoveryController } from './creator-discovery.controller';
import { CreatorDiscoveryService } from './creator-discovery.service';
import { CreatorDirectoryReader } from './creator-directory.reader';
import { CreatorInstagramController } from './creator-instagram.controller';
import { CreatorInstagramService } from './creator-instagram.service';
import { CreatorsController } from './creators.controller';
import { CreatorsService } from './creators.service';
import { InstagramClient } from './instagram.client';
import { NetworkProfilesController } from './network-profiles.controller';
import { NetworkProfilesService } from './network-profiles.service';
import { PublicProfileReader } from './public-profile.reader';

/** SSD-PRF-001 + SSD-CRE-001 (Wapsell Red) — the person's network profile, capabilities and creator showcase. */
@Module({
  imports: [
    PrismaModule,
    AuthModule,
    BusinessContextModule,
    MessagingModule,
    ProfilePhotoModule,
    AttributionUpkeepModule,
  ],
  controllers: [
    NetworkProfilesController,
    CreatorsController,
    CreatorInstagramController,
    CreatorDiscoveryController,
  ],
  providers: [
    NetworkProfilesService,
    PublicProfileReader,
    CreatorsService,
    CreatorInstagramService,
    InstagramClient,
    CreatorDirectoryReader,
    CreatorDiscoveryService,
  ],
  // OR-B4-065: a report copies the profile as anyone sees it.
  // SSD-ATR-001: a code is proposed only to a creator the business may see.
  exports: [PublicProfileReader, CreatorDirectoryReader],
})
export class NetworkProfilesModule {}
