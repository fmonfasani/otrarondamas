import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PersonScopedPrismaService } from '../prisma/person-scoped-prisma.service';
import {
  MAX_PORTFOLIO,
  MAX_SERVICIOS_ACTIVOS,
  isAllowedNetworkUrl,
  isAllowedPortfolioUrl,
  missingToPublish,
} from './creator-rules';
import type {
  CreatorServiceDto,
  PortfolioLinkDto,
  PortfolioPhotoDto,
  PutSocialLinksDto,
  UpdateShowcaseDto,
} from './creators.dto';
import { photoOfVersion, portfolioCard } from './portfolio-card';
import { ProfilePhotoService } from '../profile-photo/profile-photo.service';
import { NETWORKS_ORDER, OWN_INSTAGRAM_CARD, ownInstagramCard } from './instagram-card';

export const fail = (code: string, message: string, extra: Record<string, unknown> = {}) => ({
  code,
  message,
  ...extra,
});

const workTexts = (dto: PortfolioPhotoDto) => ({
  titulo: dto.titulo?.trim() ?? '',
  marcaMencionada: dto.marcaMencionada?.trim() || null,
});

export const isPrismaError = (error: unknown, code: string) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;

/**
 * SSD-CRE-001 §8.1 — the creator's own showcase, from the App Cliente. Everything runs under the
 * person's lock (RLS by `app.user_id`) and only with the CREADOR capability ACTIVA (BR-CRE-001);
 * the showcase row is born BORRADOR the first time the creator opens it. What others see goes
 * through PublicProfileReader (R-RED-009), never through here.
 */
@Injectable()
export class CreatorsService {
  constructor(
    private readonly people: PersonScopedPrismaService,
    private readonly photos: ProfilePhotoService,
  ) {}

  /** The platform's niches (D-CRE-02 A), active ones in their order. Global catalog, no lock. */
  async rubros(userId: string) {
    return this.people.forPerson(userId).rubro.findMany({
      where: { activo: true },
      select: { id: true, nombre: true },
      orderBy: { orden: 'asc' },
    });
  }

  /** BR-CRE-001: 403 without the capability; creates the BORRADOR showcase the first time. */
  private async ensureCreator(userId: string) {
    const db = this.people.forPerson(userId);
    const capacidad = await db.userCapability.findUnique({
      where: { userId_tipo: { userId, tipo: 'CREADOR' } },
      select: { estado: true },
    });
    if (capacidad?.estado !== 'ACTIVA') {
      throw new ForbiddenException(
        fail('CAPACIDAD_INACTIVA', 'Activá la función de creador en tu perfil.'),
      );
    }
    const showcase = await db.creatorProfile.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
    return { db, showcase };
  }

  /** The own showcase, to change it: 409 while Wapsell has it suspended. */
  async editable(userId: string) {
    const found = await this.ensureCreator(userId);
    if (found.showcase.estado === 'SUSPENDIDO') {
      throw new ConflictException(
        fail('VIDRIERA_SUSPENDIDA', 'Tu vidriera está suspendida. Escribinos a soporte.'),
      );
    }
    return found;
  }

  /** GET /red/creador/vidriera — the whole own showcase plus what is missing to publish. */
  async showcase(userId: string) {
    const { db } = await this.ensureCreator(userId);
    const s = await db.creatorProfile.findUniqueOrThrow({
      where: { userId },
      include: {
        CreatorRubro: { select: { Rubro: { select: { id: true, nombre: true } } } },
        CreatorSocialLink: {
          select: {
            id: true,
            red: true,
            url: true,
            seguidoresDeclarados: true,
            declaradoAt: true,
            verificadoAt: true,
          },
          orderBy: NETWORKS_ORDER,
        },
        CreatorInstagram: { select: OWN_INSTAGRAM_CARD },
        CreatorService: { orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }] },
        CreatorPortfolioItem: { orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }] },
      },
    });
    const servicios = s.CreatorService.map((x) => ({
      id: x.id,
      titulo: x.titulo,
      descripcion: x.descripcion,
      formato: x.formato,
      precioDesde: x.precioDesde?.toFixed(2) ?? null,
      moneda: x.moneda,
      plazoDias: x.plazoDias,
      activo: x.activo,
    }));
    return {
      titular: s.titular,
      presentacion: s.presentacion,
      estado: s.estado,
      aceptaPropuestas: s.aceptaPropuestas,
      publicadoAt: s.publicadoAt,
      rubros: s.CreatorRubro.map((r) => r.Rubro),
      redes: s.CreatorSocialLink,
      instagram: s.CreatorInstagram && ownInstagramCard(s.CreatorInstagram),
      // OR-B4-061: the button waits for Meta's approval.
      instagramDisponible: process.env.INSTAGRAM_CONNECT_ENABLED === '1',
      servicios,
      portfolio: s.CreatorPortfolioItem.map((p) => ({
        id: p.id,
        ...portfolioCard(p),
      })),
      faltan: missingToPublish({
        titular: s.titular,
        rubros: s.CreatorRubro.length,
        redes: s.CreatorSocialLink.length,
        serviciosActivos: servicios.filter((x) => x.activo).length,
      }),
    };
  }

  /** PUT /red/creador/vidriera — text, niches (≤ 3, active) and whether it takes proposals. */
  async update(userId: string, dto: UpdateShowcaseDto) {
    const { db } = await this.editable(userId);
    const rubroIds = dto.rubroIds && [...new Set(dto.rubroIds)];
    if (rubroIds?.length) {
      const known = await db.rubro.count({ where: { id: { in: rubroIds }, activo: true } });
      if (known !== rubroIds.length) {
        throw new BadRequestException(fail('RUBRO_INVALIDO', 'Elegí rubros de la lista.'));
      }
    }
    await db.$transaction(async (tx) => {
      await tx.creatorProfile.update({
        where: { userId },
        data: {
          ...(dto.titular === undefined ? {} : { titular: dto.titular.trim() }),
          ...(dto.presentacion === undefined ? {} : { presentacion: dto.presentacion.trim() }),
          ...(dto.aceptaPropuestas === undefined ? {} : { aceptaPropuestas: dto.aceptaPropuestas }),
        },
      });
      if (rubroIds) {
        await tx.creatorRubro.deleteMany({ where: { userId } });
        if (rubroIds.length) {
          await tx.creatorRubro.createMany({
            data: rubroIds.map((rubroId) => ({ userId, rubroId })),
          });
        }
      }
    });
    return this.showcase(userId);
  }

  /**
   * PUT /red/creador/redes — replaces the declared list (≤ 6); BR-CRE-006 per link. A connected
   * Instagram is apart: it stays as Instagram gave it, and one typed here is left out.
   */
  async putNetworks(userId: string, dto: PutSocialLinksDto, now = new Date()) {
    const { db } = await this.editable(userId);
    const connected = await db.creatorInstagram.count({ where: { userId } });
    const redes = dto.redes
      .filter((r) => !connected || r.red !== 'INSTAGRAM')
      .map((r) => ({ ...r, url: r.url.trim() }));
    const bad = redes.find((r) => !isAllowedNetworkUrl(r.red, r.url));
    if (bad) {
      throw new BadRequestException(
        fail('URL_NO_PERMITIDA', `El link de ${bad.red} no corresponde a esa red.`),
      );
    }
    if (new Set(redes.map((r) => `${r.red} ${r.url}`)).size !== redes.length) {
      throw new BadRequestException(fail('RED_REPETIDA', 'Hay un link repetido.'));
    }
    await db.$transaction(async (tx) => {
      const declared = { where: { userId, verificadoAt: null } };
      const before = await tx.creatorSocialLink.findMany(declared);
      await tx.creatorSocialLink.deleteMany(declared);
      if (redes.length) {
        await tx.creatorSocialLink.createMany({
          data: redes.map((r) => {
            const same = before.find((b) => b.red === r.red && b.url === r.url);
            const keepsDate =
              same && same.seguidoresDeclarados === (r.seguidoresDeclarados ?? null);
            return {
              userId,
              red: r.red,
              url: r.url,
              seguidoresDeclarados: r.seguidoresDeclarados ?? null,
              // BR-CRE-003: the date says when the number was declared.
              declaradoAt: keepsDate ? same.declaradoAt : now,
            };
          }),
        });
      }
    });
    return this.showcase(userId);
  }

  /** POST /red/creador/servicios — up to 12 active. */
  async addService(userId: string, dto: CreatorServiceDto) {
    const { db } = await this.editable(userId);
    if (!dto.titulo || !dto.formato) {
      throw new BadRequestException(fail('SERVICIO_INCOMPLETO', 'Poné un título y un formato.'));
    }
    if (dto.activo !== false) await this.underServiceLimit(userId);
    const last = await db.creatorService.aggregate({ where: { userId }, _max: { orden: true } });
    await db.creatorService.create({
      data: {
        userId,
        titulo: dto.titulo.trim(),
        descripcion: dto.descripcion?.trim() ?? '',
        formato: dto.formato,
        precioDesde: dto.precioDesde ?? null,
        plazoDias: dto.plazoDias ?? null,
        activo: dto.activo ?? true,
        orden: (last._max.orden ?? -1) + 1,
      },
    });
    return this.showcase(userId);
  }

  private async underServiceLimit(userId: string) {
    const active = await this.people
      .forPerson(userId)
      .creatorService.count({ where: { userId, activo: true } });
    if (active >= MAX_SERVICIOS_ACTIVOS) {
      throw new ConflictException(
        fail('LIMITE_SERVICIOS', `Podés tener hasta ${MAX_SERVICIOS_ACTIVOS} servicios activos.`),
      );
    }
  }

  /** PUT /red/creador/servicios/:id — any field. */
  async updateService(userId: string, id: string, dto: CreatorServiceDto) {
    const { db } = await this.editable(userId);
    const current = await db.creatorService.findFirst({ where: { id, userId } });
    if (!current) throw new NotFoundException();
    if (dto.activo === true && !current.activo) await this.underServiceLimit(userId);
    await db.creatorService.update({
      where: { id },
      data: {
        ...(dto.titulo === undefined ? {} : { titulo: dto.titulo.trim() }),
        ...(dto.descripcion === undefined ? {} : { descripcion: dto.descripcion.trim() }),
        ...(dto.formato === undefined ? {} : { formato: dto.formato }),
        ...(dto.precioDesde === undefined ? {} : { precioDesde: dto.precioDesde }),
        ...(dto.plazoDias === undefined ? {} : { plazoDias: dto.plazoDias }),
        ...(dto.activo === undefined ? {} : { activo: dto.activo }),
      },
    });
    return this.showcase(userId);
  }

  async deleteService(userId: string, id: string) {
    const { db } = await this.editable(userId);
    const { count } = await db.creatorService.deleteMany({ where: { id, userId } });
    if (count !== 1) throw new NotFoundException();
    return this.showcase(userId);
  }

  /** POST /red/creador/portfolio — a link (any https page, no shorteners), up to 24 items. */
  async addPortfolioLink(userId: string, dto: PortfolioLinkDto) {
    const { db } = await this.editable(userId);
    const url = dto.url.trim();
    if (!isAllowedPortfolioUrl(url)) {
      throw new BadRequestException(
        fail('URL_NO_PERMITIDA', 'Usá un link que empiece con https:// (sin acortadores).'),
      );
    }
    await db.creatorPortfolioItem.create({
      data: {
        userId,
        tipo: 'LINK',
        url,
        ...workTexts(dto),
        orden: await this.nextPortfolioPlace(userId),
      },
    });
    return this.showcase(userId);
  }

  /** The place of a new item, after the others; 409 once there are 24. */
  private async nextPortfolioPlace(userId: string): Promise<number> {
    const items = await this.people.forPerson(userId).creatorPortfolioItem.findMany({
      where: { userId },
      select: { orden: true },
    });
    if (items.length >= MAX_PORTFOLIO) {
      throw new ConflictException(
        fail('LIMITE_PORTFOLIO', `Podés mostrar hasta ${MAX_PORTFOLIO} trabajos.`),
      );
    }
    return items.reduce((max, i) => Math.max(max, i.orden), -1) + 1;
  }

  /** POST /red/creador/portfolio/foto — D-CRE-08: a photo, without where it was taken. */
  async addPortfolioPhoto(
    userId: string,
    dto: PortfolioPhotoDto,
    file: { buffer: Buffer; size: number } | undefined,
  ) {
    const { db } = await this.editable(userId);
    const orden = await this.nextPortfolioPlace(userId);
    await this.photos.addWork(userId, file, async (fotoKey) => {
      await db.creatorPortfolioItem.create({
        data: { userId, tipo: 'FOTO', fotoKey, ...workTexts(dto), orden },
      });
    });
    return this.showcase(userId);
  }

  /** The own photo with that version, published or not. */
  async portfolioPhoto(userId: string, version: string) {
    const items = await this.people.forPerson(userId).creatorPortfolioItem.findMany({
      where: { userId, tipo: 'FOTO' },
      select: { fotoKey: true },
    });
    return this.photos.file(photoOfVersion(items, version));
  }

  async deletePortfolio(userId: string, id: string) {
    const { db } = await this.editable(userId);
    const item = await db.creatorPortfolioItem.findFirst({
      where: { id, userId },
      select: { fotoKey: true },
    });
    if (!item) throw new NotFoundException();
    await db.creatorPortfolioItem.deleteMany({ where: { id, userId } });
    await this.photos.removeFile(item.fotoKey);
    return this.showcase(userId);
  }

  /** PUT /red/creador/portfolio/orden — must name every item exactly once. */
  async reorderPortfolio(userId: string, ids: string[]) {
    const { db } = await this.editable(userId);
    const items = await db.creatorPortfolioItem.findMany({
      where: { userId },
      select: { id: true },
    });
    const same =
      ids.length === items.length &&
      new Set(ids).size === ids.length &&
      items.every((i) => ids.includes(i.id));
    if (!same) {
      throw new BadRequestException(fail('ORDEN_INVALIDO', 'Mandá todos los trabajos, una vez.'));
    }
    await db.$transaction(async (tx) => {
      for (const [orden, id] of ids.entries()) {
        await tx.creatorPortfolioItem.update({ where: { id }, data: { orden } });
      }
    });
    return this.showcase(userId);
  }

  /** BR-CRE-002: needs the public network profile and the checklist complete. */
  async publish(userId: string, now = new Date()) {
    const { db } = await this.editable(userId);
    const perfil = await db.networkProfile.findUnique({
      where: { userId },
      select: { visibilidad: true, estado: true },
    });
    if (perfil?.visibilidad !== 'PUBLICO' || perfil.estado !== 'ACTIVO') {
      throw new ConflictException(
        fail('PERFIL_NO_PUBLICO', 'Primero publicá tu perfil de la Red.'),
      );
    }
    const current = await this.showcase(userId);
    if (current.faltan.length) {
      throw new ConflictException(
        fail('VIDRIERA_INCOMPLETA', 'A tu vidriera le falta información.', {
          faltan: current.faltan,
        }),
      );
    }
    await db.creatorProfile.updateMany({
      where: { userId, estado: { in: ['BORRADOR', 'OCULTO'] } },
      data: { estado: 'PUBLICADO', publicadoAt: now },
    });
    return this.showcase(userId);
  }

  async hide(userId: string) {
    const { db } = await this.editable(userId);
    await db.creatorProfile.updateMany({
      where: { userId, estado: 'PUBLICADO' },
      data: { estado: 'OCULTO' },
    });
    return this.showcase(userId);
  }
}

/**
 * BR-CRE-001 — pausing the CREADOR capability hides a published showcase in the same lock. A
 * BORRADOR or SUSPENDIDO showcase stays as it is; reactivating never republishes by itself.
 */
export async function hideShowcaseOnPause(
  db: Pick<Prisma.TransactionClient, 'creatorProfile'>,
  userId: string,
) {
  await db.creatorProfile.updateMany({
    where: { userId, estado: 'PUBLICADO' },
    data: { estado: 'OCULTO' },
  });
}
