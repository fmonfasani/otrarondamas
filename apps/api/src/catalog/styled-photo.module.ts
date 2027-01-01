import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { StyledPhotoService } from './styled-photo.service';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-05 — the styled file of a product photo, on its own so the chat
 * (MessagingModule) can send it without importing the whole catalog.
 */
@Module({
  imports: [PrismaModule],
  providers: [StyledPhotoService],
  exports: [StyledPhotoService],
})
export class StyledPhotoModule {}
