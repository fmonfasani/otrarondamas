import { Module } from '@nestjs/common';
import { PlatformAdminModule } from '../platform-admin/platform-admin.module';
import { DesignSystemController } from './design-system.controller';

/** The published stylesheet reads the versions through the platform-admin path (D-17). */
@Module({ imports: [PlatformAdminModule], controllers: [DesignSystemController] })
export class DesignSystemModule {}
