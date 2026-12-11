import { Module } from '@nestjs/common';
import { ProfilePhotoService } from './profile-photo.service';

@Module({ providers: [ProfilePhotoService], exports: [ProfilePhotoService] })
export class ProfilePhotoModule {}
