import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { PrismaService } from '../prisma/prisma.service';
import {
  type PhotoRowStore,
  ProfilePhotoService,
  photoVersion,
} from '../profile-photo/profile-photo.service';

const PHOTO_COLUMNS = { id: true, fotoKey: true, fotoPropia: true, fotoOrigenUrl: true } as const;

/**
 * Mi perfil — each person's own name and password. Always the session's Usuario: there is
 * no id in the request.
 */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly photos: ProfilePhotoService,
  ) {}

  /**
   * The photo columns of the session's person. Staff appear in chats as their `User` (the
   * identity of memberships), found by the session's Usuario; null when there is none yet.
   */
  private async photoRows(usuarioId: string): Promise<PhotoRowStore | null> {
    const user = await this.prisma.user.findUnique({
      where: { usuarioId },
      select: PHOTO_COLUMNS,
    });
    if (!user) return null;
    return {
      owner: { kind: 'user', id: user.id },
      read: () => this.prisma.user.findUnique({ where: { id: user.id }, select: PHOTO_COLUMNS }),
      save: async (data) => {
        await this.prisma.user.update({ where: { id: user.id }, data });
      },
    };
  }

  private async requirePhotoRows(usuarioId: string): Promise<PhotoRowStore> {
    const rows = await this.photoRows(usuarioId);
    if (!rows) throw new NotFoundException('Tu cuenta todavía no tiene perfil para los chats.');
    return rows;
  }

  /** Profile photo (Owner, 2026-12-11): its version, or null without one. */
  async photoVersionOf(usuarioId: string): Promise<string | null> {
    const rows = await this.photoRows(usuarioId);
    return photoVersion((await rows?.read())?.fotoKey ?? null);
  }

  async photoFile(usuarioId: string) {
    const rows = await this.requirePhotoRows(usuarioId);
    return this.photos.file((await rows.read())?.fotoKey);
  }

  async uploadPhoto(usuarioId: string, file: { buffer: Buffer; size: number } | undefined) {
    return this.photos.upload(await this.requirePhotoRows(usuarioId), file);
  }

  async removePhoto(usuarioId: string) {
    return this.photos.remove(await this.requirePhotoRows(usuarioId));
  }

  /** After a Google sign-in: copies the Google photo unless the person chose one. Never throws. */
  async syncGooglePhoto(usuarioId: string, url: string | null): Promise<void> {
    try {
      const rows = await this.photoRows(usuarioId);
      if (rows) await this.photos.syncFromGoogle(rows, url);
    } catch {
      // A photo never blocks a sign-in.
    }
  }

  async updateProfile(usuarioId: string, nombre: string) {
    const name = nombre.trim();
    if (name.length < 2)
      throw new BadRequestException('El nombre tiene que tener al menos 2 letras.');
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { businessId: true },
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado');
    await this.prisma.$transaction([
      this.prisma.usuario.update({ where: { id: usuarioId }, data: { nombre: name } }),
      // The canonical User (team lists, messaging) carries the same name.
      this.prisma.user.updateMany({ where: { usuarioId }, data: { nombre: name } }),
      this.prisma.auditLog.create({
        data: {
          businessId: usuario.businessId,
          usuarioId,
          accion: 'UPDATE',
          entidadAfectada: 'Usuario.perfil',
          entidadId: usuarioId,
          valoresPosteriores: { nombre: name },
        },
      }),
    ]);
    return { nombre: name };
  }

  /**
   * Change the password knowing the current one. Pending reset links stop working, so an
   * old "forgot password" email cannot undo the change.
   */
  async changePassword(usuarioId: string, current: string, next: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { passwordHash: true, businessId: true },
    });
    if (!usuario) throw new NotFoundException('Usuario no encontrado');
    if (!usuario.passwordHash) {
      throw new BadRequestException('Tu cuenta entra con Google: no tiene contraseña de Wapsell.');
    }
    if (!(await bcrypt.compare(current, usuario.passwordHash))) {
      throw new BadRequestException('La contraseña actual no es correcta.');
    }
    if (next.length < 8)
      throw new BadRequestException('La contraseña nueva tiene que tener al menos 8 caracteres.');
    if (next === current)
      throw new BadRequestException('La contraseña nueva tiene que ser distinta de la actual.');
    const passwordHash = await bcrypt.hash(next, 10);
    await this.prisma.$transaction([
      this.prisma.usuario.update({ where: { id: usuarioId }, data: { passwordHash } }),
      this.prisma.passwordResetToken.updateMany({
        where: { usuarioId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.prisma.auditLog.create({
        data: {
          businessId: usuario.businessId,
          usuarioId,
          accion: 'UPDATE',
          entidadAfectada: 'Usuario.password',
          entidadId: usuarioId,
        },
      }),
    ]);
    return { ok: true };
  }
}
