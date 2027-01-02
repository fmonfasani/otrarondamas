import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AttributionUpkeepService } from '../attribution/attribution-upkeep.service';
import { PersonScopedPrismaService } from '../prisma/person-scoped-prisma.service';
import { PublicProfileReader } from './public-profile.reader';
import { hideShowcaseOnPause } from './creators.service';
import {
  ADULT_AGE,
  ALIAS_RESERVE_DAYS,
  RESERVED_ALIASES,
  ageAt,
  canChangeAlias,
  isValidAlias,
  normalizeAlias,
  type CapabilityType,
} from './profile-rules';
import type { UpdateProfileDto } from './network-profiles.dto';

const fail = (code: string, message: string) => ({ code, message });

/**
 * SSD-PRF-001 — the person's own network profile and capabilities. Every read and write goes
 * through the person's lock (`forPerson`, RLS by `app.user_id`); what crosses people (the alias of
 * someone else, the public page) goes through PublicProfileReader. Born PRIVADO (BR-PRF-001).
 */
@Injectable()
export class NetworkProfilesService {
  private aliasChecks = new Map<string, number[]>();

  constructor(
    private readonly people: PersonScopedPrismaService,
    private readonly reader: PublicProfileReader,
    private readonly attribution: AttributionUpkeepService,
  ) {}

  /** The own profile (or null) and the capabilities. */
  async mine(userId: string) {
    const db = this.people.forPerson(userId);
    const [perfil, capacidades] = await Promise.all([
      db.networkProfile.findUnique({ where: { userId } }),
      db.userCapability.findMany({
        where: { userId },
        select: { tipo: true, estado: true, activadaAt: true },
        orderBy: { tipo: 'asc' },
      }),
    ]);
    return {
      perfil: perfil && {
        alias: perfil.alias,
        nombreVisible: perfil.nombreVisible,
        bio: perfil.bio,
        zonaProvincia: perfil.zonaProvincia,
        zonaLocalidad: perfil.zonaLocalidad,
        fechaNacimiento: perfil.fechaNacimiento?.toISOString().slice(0, 10) ?? null,
        visibilidad: perfil.visibilidad,
        estado: perfil.estado,
        suspensionMotivo: perfil.suspensionMotivo,
        publicadoAt: perfil.publicadoAt,
        aliasCambiadoAt: perfil.aliasCambiadoAt,
      },
      capacidades,
    };
  }

  /** Why an alias cannot be this person's, or null when it can. */
  private async aliasProblem(userId: string, alias: string, now: Date) {
    if (!isValidAlias(alias)) {
      return fail('ALIAS_INVALIDO', 'Usá de 3 a 30 letras, números, punto o guion bajo.');
    }
    if (RESERVED_ALIASES.has(alias)) return fail('ALIAS_EN_USO', 'Ese alias no está disponible.');
    const holder = await this.reader.aliasHolder(alias, now);
    const taken =
      (holder.profileUserId && holder.profileUserId !== userId) ||
      (holder.reservedFor && holder.reservedFor !== userId) ||
      (holder.storeId && !(await this.reader.ownsStore(userId, holder.storeId)));
    return taken ? fail('ALIAS_EN_USO', 'Ese alias ya está en uso.') : null;
  }

  /** «@juana.cocina está libre», braked to 30 checks a minute per person. */
  async aliasAvailable(userId: string, raw: string, now = new Date()) {
    const recent = (this.aliasChecks.get(userId) ?? []).filter((t) => now.getTime() - t < 60_000);
    if (recent.length >= 30) {
      throw new HttpException('Esperá un momento.', HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now.getTime());
    this.aliasChecks.set(userId, recent);
    const alias = normalizeAlias(raw);
    return { alias, disponible: !(await this.aliasProblem(userId, alias, now)) };
  }

  /** Creates the profile the first time, or edits it (BR-PRF-002/003). */
  async update(userId: string, dto: UpdateProfileDto, now = new Date()) {
    const db = this.people.forPerson(userId);
    const current = await db.networkProfile.findUnique({ where: { userId } });
    if (current && current.estado !== 'ACTIVO') {
      throw new ConflictException(fail('PERFIL_NO_EDITABLE', 'Tu perfil no se puede editar.'));
    }
    const alias = dto.alias === undefined ? undefined : normalizeAlias(dto.alias);
    const changesAlias = alias !== undefined && alias !== current?.alias;
    if (!current && (!alias || !dto.nombreVisible)) {
      throw new BadRequestException(
        fail('PERFIL_INCOMPLETO', 'Elegí un alias y el nombre que van a ver los demás.'),
      );
    }
    if (changesAlias) {
      const problem = await this.aliasProblem(userId, alias, now);
      if (problem) {
        throw problem.code === 'ALIAS_INVALIDO'
          ? new BadRequestException(problem)
          : new ConflictException(problem);
      }
      if (current && !canChangeAlias(current.aliasCambiadoAt, now)) {
        throw new HttpException(
          fail('ALIAS_CAMBIO_RECIENTE', 'Podés cambiar tu alias una vez cada 30 días.'),
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    const data = {
      ...(dto.nombreVisible === undefined ? {} : { nombreVisible: dto.nombreVisible.trim() }),
      ...(dto.bio === undefined ? {} : { bio: dto.bio.trim() }),
      ...(dto.zonaProvincia === undefined ? {} : { zonaProvincia: dto.zonaProvincia || null }),
      ...(dto.zonaLocalidad === undefined ? {} : { zonaLocalidad: dto.zonaLocalidad || null }),
      ...(dto.fechaNacimiento === undefined
        ? {}
        : { fechaNacimiento: dto.fechaNacimiento ? new Date(dto.fechaNacimiento) : null }),
    };
    try {
      await db.$transaction(async (tx) => {
        if (!current) {
          await tx.networkProfile.create({
            data: { userId, alias: alias!, nombreVisible: dto.nombreVisible!.trim(), ...data },
          });
        } else {
          await tx.networkProfile.update({
            where: { userId },
            data: { ...data, ...(changesAlias ? { alias, aliasCambiadoAt: now } : {}) },
          });
        }
        if (changesAlias) {
          // Its own reservation, if any, is used up; the alias left behind is kept 90 days.
          await tx.aliasHistorial.deleteMany({ where: { alias, userId } });
          if (current) {
            await tx.aliasHistorial.upsert({
              where: { alias: current.alias },
              create: {
                alias: current.alias,
                userId,
                liberaAt: new Date(now.getTime() + ALIAS_RESERVE_DAYS * 86_400_000),
              },
              update: { liberaAt: new Date(now.getTime() + ALIAS_RESERVE_DAYS * 86_400_000) },
            });
          }
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(fail('ALIAS_EN_USO', 'Ese alias ya está en uso.'));
      }
      throw error;
    }
    return this.mine(userId);
  }

  /** BR-PRF-001: publishing is explicit, with consent. */
  async publish(userId: string, consentimiento: boolean, now = new Date()) {
    if (consentimiento !== true) {
      throw new BadRequestException(
        fail('CONSENTIMIENTO_REQUERIDO', 'Confirmá que querés que tu perfil se vea en Wapsell.'),
      );
    }
    const db = this.people.forPerson(userId);
    const { count } = await db.networkProfile.updateMany({
      where: { userId, estado: 'ACTIVO' },
      data: { visibilidad: 'PUBLICO', publicadoAt: now },
    });
    if (count !== 1) {
      throw new ConflictException(fail('PERFIL_INCOMPLETO', 'Primero armá tu perfil.'));
    }
    return this.mine(userId);
  }

  async hide(userId: string) {
    await this.people
      .forPerson(userId)
      .networkProfile.updateMany({ where: { userId }, data: { visibilidad: 'PRIVADO' } });
    return this.mine(userId);
  }

  /** BR-PRF-004/005: 18+ to turn a capability on; it never publishes the profile by itself. */
  async activate(userId: string, tipo: CapabilityType, now = new Date()) {
    const db = this.people.forPerson(userId);
    const [perfil, capacidad] = await Promise.all([
      db.networkProfile.findUnique({ where: { userId } }),
      db.userCapability.findUnique({ where: { userId_tipo: { userId, tipo } } }),
    ]);
    if (!perfil) throw new ConflictException(fail('PERFIL_INCOMPLETO', 'Primero armá tu perfil.'));
    if (!perfil.fechaNacimiento || ageAt(perfil.fechaNacimiento, now) < ADULT_AGE) {
      throw new ForbiddenException(fail('EDAD_INSUFICIENTE', 'Tenés que ser mayor de 18.'));
    }
    if (capacidad?.estado === 'SUSPENDIDA') {
      throw new ConflictException(
        fail('CAPACIDAD_SUSPENDIDA', 'Esta función está suspendida. Escribinos a soporte.'),
      );
    }
    await db.userCapability.upsert({
      where: { userId_tipo: { userId, tipo } },
      create: { userId, tipo },
      update: { estado: 'ACTIVA' },
    });
    return this.mine(userId);
  }

  /** BR-PRF-010: pausing hides it without losing its data. */
  async pause(userId: string, tipo: CapabilityType) {
    const count = await this.people.forPerson(userId).$transaction(async (tx) => {
      const paused = await tx.userCapability.updateMany({
        where: { userId, tipo, estado: 'ACTIVA' },
        data: { estado: 'PAUSADA' },
      });
      // SSD-CRE-001 BR-CRE-001: a paused creator's showcase leaves the public at once.
      if (paused.count === 1 && tipo === 'CREADOR') await hideShowcaseOnPause(tx, userId);
      return paused.count;
    });
    if (count !== 1) throw new NotFoundException();
    // SSD-ATR-001 BR-ATR-014: their codes stop counting sales at once.
    if (tipo === 'CREADOR') await this.attribution.run(userId);
    return this.mine(userId);
  }

  /** BR-PRF-007: private, suspended, anonymized and missing all answer the same 404. */
  async publicProfile(raw: string) {
    const profile = await this.reader.byAlias(normalizeAlias(raw));
    if (!profile) throw new NotFoundException('Este perfil no existe o no es público.');
    return profile;
  }
}

/**
 * BR-PRF-008 — deleting the account anonymizes the person's network data, inside the deletion's
 * transaction (system client): the profile stays as an empty ANONIMIZADO shell (its User is
 * referenced with Restrict), its alias is reserved 90 days before anyone can take it, capabilities
 * go, and so does all their creator showcase had, the Instagram they connected included (only an
 * empty BORRADOR row stays, which the favorites of businesses point to). Returns whether the
 * person had a profile.
 */
export async function anonymizeNetworkPerson(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date,
): Promise<boolean> {
  const profile = await tx.networkProfile.findUnique({
    where: { userId },
    select: { alias: true },
  });
  const mine = { where: { userId } };
  await tx.userCapability.deleteMany(mine);
  await tx.creatorInstagram.deleteMany(mine);
  await tx.creatorSocialLink.deleteMany(mine);
  await tx.creatorService.deleteMany(mine);
  await tx.creatorPortfolioItem.deleteMany(mine);
  await tx.creatorRubro.deleteMany(mine);
  await tx.creatorBlock.deleteMany(mine);
  await tx.creatorProfile.updateMany({
    ...mine,
    data: {
      titular: '',
      presentacion: '',
      estado: 'BORRADOR',
      aceptaPropuestas: false,
      publicadoAt: null,
    },
  });
  if (!profile) return false;
  const placeholder = `borrado_${userId.replaceAll('-', '').slice(0, 20)}`;
  await tx.aliasHistorial.upsert({
    where: { alias: profile.alias },
    create: {
      alias: profile.alias,
      userId,
      liberaAt: new Date(now.getTime() + ALIAS_RESERVE_DAYS * 86_400_000),
    },
    update: { liberaAt: new Date(now.getTime() + ALIAS_RESERVE_DAYS * 86_400_000) },
  });
  await tx.networkProfile.update({
    where: { userId },
    data: {
      alias: placeholder,
      nombreVisible: 'Cuenta eliminada',
      bio: '',
      zonaProvincia: null,
      zonaLocalidad: null,
      fechaNacimiento: null,
      visibilidad: 'PRIVADO',
      estado: 'ANONIMIZADO',
      suspensionMotivo: null,
      publicadoAt: null,
    },
  });
  return true;
}
