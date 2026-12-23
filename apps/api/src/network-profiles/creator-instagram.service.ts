import { randomBytes } from 'node:crypto';
import {
  BadGatewayException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { webAppUrl } from '../auth/store-google.service';
import { hit } from '../common/rate-limit/rate-limit';
import {
  decryptSecret,
  encryptSecret,
  purposeKey,
} from '../payments/mercadopago/mercadopago-crypto';
import { PersonScopedPrismaService } from '../prisma/person-scoped-prisma.service';
import { ProfilePhotoService } from '../profile-photo/profile-photo.service';
import { CreatorsService, fail, isPrismaError } from './creators.service';
import { type InstagramAccess, InstagramClient, InstagramError } from './instagram.client';
import { normalizeAlias } from './profile-rules';
import { PublicProfileReader } from './public-profile.reader';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Halfway through its 60 days the permission is renewed, so it never ends by itself. */
const RENEW_MS = 30 * DAY_MS;
const TRIES_PER_HOUR = 10;

const tokenKey = () => purposeKey('instagram-token');

/** The permission kept here cannot be opened any more (the API's secret changed). */
class UnreadableToken extends Error {}

/**
 * OR-B4-061 / SSD-CRE-001 D-CRE-05 B — the professional Instagram a creator connects to their
 * showcase. What it shows (user name, photo, biography, web, followers, following, posts) comes
 * from Instagram and is read again every day; nobody types it. Under the person's lock, like the
 * rest of the showcase; what crosses people goes through PublicProfileReader.
 */
@Injectable()
export class CreatorInstagramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CreatorInstagramService.name);
  private sweep?: ReturnType<typeof setInterval>;

  constructor(
    private readonly creators: CreatorsService,
    private readonly people: PersonScopedPrismaService,
    private readonly reader: PublicProfileReader,
    private readonly instagram: InstagramClient,
    private readonly photos: ProfilePhotoService,
  ) {}

  onModuleInit() {
    this.sweep = setInterval(() => {
      void this.readDue().catch((error: Error) => this.warn('instagram.sweep.failed', error));
    }, HOUR_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /** For the team: the reason, never the person's data nor their permission. */
  private warn(event: string, error: Error) {
    this.logger.warn(JSON.stringify({ event, reason: error.message.slice(0, 200) }));
  }

  private brake(userId: string) {
    if (hit(`instagram:${userId}`, TRIES_PER_HOUR, HOUR_MS) > 0) {
      throw new HttpException(
        fail('ESPERA', 'Probaste muchas veces. Esperá una hora.'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Instagram's screen, where the person accepts; whoever could not connect it does not go. */
  async authorizeUrl(userId: string, state: string) {
    await this.creators.editable(userId);
    return { url: this.instagram.authorizeUrl(state) };
  }

  /** The person accepted in Instagram: `code` becomes the permission and the first reading. */
  async connect(userId: string, code: string) {
    await this.creators.editable(userId);
    this.brake(userId);
    try {
      await this.read(userId, await this.instagram.connect(code), true);
    } catch (error) {
      if (isPrismaError(error, 'P2002')) {
        throw new ConflictException(
          fail('INSTAGRAM_EN_USO', 'Ese Instagram ya está conectado a otra cuenta de Wapsell.'),
        );
      }
      throw this.failure(error as Error);
    }
    return this.creators.showcase(userId);
  }

  /** «Actualizar»: the numbers of this moment. */
  async refresh(userId: string) {
    await this.creators.editable(userId);
    this.brake(userId);
    await this.readAgain(userId).catch((error: Error) => {
      throw this.failure(error);
    });
    return this.creators.showcase(userId);
  }

  private failure(error: Error) {
    if (error instanceof HttpException) return error;
    this.warn('instagram.failed', error);
    return new BadGatewayException(
      fail('INSTAGRAM_FALLO', 'No pudimos leer tu Instagram. Probá de nuevo en un rato.'),
    );
  }

  /** Every hour: whoever has not been read for a day. One failure does not stop the others. */
  async readDue(now = new Date()) {
    for (const userId of await this.reader.instagramDue(new Date(now.getTime() - DAY_MS), now)) {
      await this.readAgain(userId, now).catch((error: Error) =>
        this.warn('instagram.read.failed', error),
      );
    }
  }

  private async readAgain(userId: string, now = new Date()) {
    const db = this.people.forPerson(userId);
    const row = await db.creatorInstagram.findUnique({ where: { userId } });
    if (!row) {
      throw new NotFoundException(fail('INSTAGRAM_SIN_CONECTAR', 'No conectaste tu Instagram.'));
    }
    try {
      if (row.tokenVenceAt <= now) throw new UnreadableToken('ended');
      const access = { token: this.open(row.tokenCifrado), venceAt: row.tokenVenceAt };
      const old = access.venceAt.getTime() - now.getTime() < RENEW_MS;
      await this.read(userId, old ? await this.instagram.renew(access.token) : access, false);
    } catch (error) {
      const ended = error instanceof InstagramError ? error.expired : false;
      if (!ended && !(error instanceof UnreadableToken)) throw error;
      await db.creatorInstagram.updateMany({ where: { userId }, data: { tokenVenceAt: now } });
      throw new ConflictException(
        fail('INSTAGRAM_VENCIDO', 'Instagram nos pide que lo conectes de nuevo.'),
      );
    }
  }

  private open(sealed: string) {
    try {
      return decryptSecret(sealed, tokenKey());
    } catch {
      throw new UnreadableToken('unreadable');
    }
  }

  /** Reads the account and keeps what it says, with its link as the creator's Instagram. */
  private async read(userId: string, access: InstagramAccess, connecting: boolean) {
    const { fotoUrl, ...account } = await this.instagram.profile(access.token);
    const db = this.people.forPerson(userId);
    const now = new Date();
    const before = await db.creatorInstagram.findUnique({
      where: { userId },
      select: { instagramId: true, fotoKey: true },
    });
    // Another account, or one without a photo: the old photo must not stay next to the new name.
    const dropPhoto = before?.fotoKey && (!fotoUrl || before.instagramId !== account.instagramId);
    const data = {
      ...account,
      ...(dropPhoto ? { fotoKey: null } : {}),
      tokenCifrado: encryptSecret(access.token, tokenKey()),
      tokenVenceAt: access.venceAt,
      actualizadoAt: now,
    };
    await db.$transaction(async (tx) => {
      if (connecting) {
        const first = { ...data, conectadoAt: now };
        await tx.creatorInstagram.upsert({
          where: { userId },
          create: { userId, ...first },
          update: first,
        });
      } else {
        // Fails if they disconnected while Instagram answered: nothing comes back by itself.
        await tx.creatorInstagram.update({ where: { userId }, data });
      }
      await tx.creatorSocialLink.deleteMany({ where: { userId, red: 'INSTAGRAM' } });
      await tx.creatorSocialLink.create({
        data: {
          userId,
          red: 'INSTAGRAM',
          url: `https://www.instagram.com/${account.usuario}/`,
          seguidoresDeclarados: account.seguidores,
          declaradoAt: now,
          verificadoAt: now,
        },
      });
    });
    if (dropPhoto) await this.photos.removeFile(before.fotoKey);
    await this.photos.replaceFromInstagram(
      {
        owner: { kind: 'instagram', id: userId },
        read: async () => {
          const row = await db.creatorInstagram.findUnique({
            where: { userId },
            select: { fotoKey: true },
          });
          return row && { ...row, fotoPropia: false, fotoOrigenUrl: null };
        },
        save: async ({ fotoKey }) => {
          await db.creatorInstagram.update({ where: { userId }, data: { fotoKey } });
        },
      },
      fotoUrl,
    );
  }

  /** «Desconectar»: everything Instagram gave goes, its photo and its link included. */
  async disconnect(userId: string) {
    const db = this.people.forPerson(userId);
    const row = await db.creatorInstagram.findUnique({
      where: { userId },
      select: { fotoKey: true },
    });
    await db.$transaction(async (tx) => {
      await tx.creatorSocialLink.deleteMany({ where: { userId, verificadoAt: { not: null } } });
      await tx.creatorInstagram.deleteMany({ where: { userId } });
    });
    await this.photos.removeFile(row?.fotoKey ?? null);
    return { conectado: false };
  }

  /**
   * Meta says the person removed Wapsell in Instagram, or asked to delete their data. Its answer
   * must carry a page where they can check it and a code to ask about it.
   */
  async forget(signedRequest: unknown) {
    const owner = await this.reader.instagramOwner(this.instagram.signedUser(signedRequest));
    if (owner) await this.disconnect(owner);
    const codigo = randomBytes(6).toString('hex');
    this.logger.log(
      JSON.stringify({ event: 'instagram.deleted_by_meta', found: Boolean(owner), codigo }),
    );
    return { url: webAppUrl('/instagram/borrado', { codigo }), confirmation_code: codigo };
  }

  /** The stored photo: the own one, or by alias the one anyone can see. */
  async ownPhoto(userId: string) {
    const row = await this.people.forPerson(userId).creatorInstagram.findUnique({
      where: { userId },
      select: { fotoKey: true },
    });
    return this.photos.file(row?.fotoKey);
  }

  async publicPhoto(alias: string) {
    return this.photos.file(await this.reader.instagramPhoto(normalizeAlias(alias)));
  }
}
