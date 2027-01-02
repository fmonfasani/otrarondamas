import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordAudit, type AuditAction } from '../auditoria/audit-catalog';
import { CreatorDirectoryReader } from '../network-profiles/creator-directory.reader';
import { normalizeAlias } from '../network-profiles/profile-rules';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { isCode, normalizeCode } from './attribution-capture';
import { AttributionNoticeService } from './attribution-notice.service';
import { AttributionPersonReader } from './attribution-person.reader';
import { AttributionUpkeepService } from './attribution-upkeep.service';

const fail = (code: string, message: string) => ({ code, message });
const NOT_FOUND = fail('CODIGO_NO_ENCONTRADO', 'Ese código no existe.');

/** §21.1: what each action needs the code to be in, and leaves it in. */
const MOVES = {
  aceptar: { from: ['PROPUESTO'], to: 'ACTIVO', accion: 'ATRIBUCION_CODIGO_ACEPTADO' },
  rechazar: { from: ['PROPUESTO'], to: 'BAJA', accion: 'ATRIBUCION_CODIGO_RECHAZADO' },
  pausar: { from: ['ACTIVO'], to: 'PAUSADO', accion: 'ATRIBUCION_CODIGO_PAUSADO' },
  activar: { from: ['PAUSADO'], to: 'ACTIVO', accion: 'ATRIBUCION_CODIGO_ACTIVADO' },
  baja: {
    from: ['PROPUESTO', 'ACTIVO', 'PAUSADO'],
    to: 'BAJA',
    accion: 'ATRIBUCION_CODIGO_BAJA',
  },
} as const satisfies Record<string, { from: string[]; to: string; accion: AuditAction }>;
type Move = keyof typeof MOVES;

/**
 * SSD-ATR-001 — the life of a code: the business proposes it, the creator accepts or refuses it
 * (D-ATR-01 A), the business pauses, resumes or ends it. Past attributions never change (BR-ATR-012).
 */
@Injectable()
export class AttributionCodesService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly directory: CreatorDirectoryReader,
    private readonly people: AttributionPersonReader,
    private readonly upkeep: AttributionUpkeepService,
    private readonly notices: AttributionNoticeService,
  ) {}

  /** BR-ATR-002. A creator who blocked the business answers like one that does not exist (BR-ATR-017). */
  async propose(
    businessId: string,
    usuarioId: string,
    given: { creadorAlias: string; codigo: string },
  ) {
    const codigo = normalizeCode(given.codigo);
    if (!isCode(codigo)) {
      throw new BadRequestException(
        fail('CODIGO_INVALIDO', 'El código lleva de 3 a 20 letras o números, sin espacios.'),
      );
    }
    const alias = normalizeAlias(given.creadorAlias);
    const creadorUserId = await this.directory.visibleCreator(businessId, alias);
    if (!creadorUserId) {
      throw new NotFoundException(
        fail('CREADOR_NO_ENCONTRADO', 'No encontramos un creador con ese alias.'),
      );
    }
    await this.assertFree(businessId, codigo, creadorUserId);
    try {
      const proposal = await this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
        const code = await tx.attributionCode.create({
          data: { businessId, creadorUserId, codigo, creadoPorUsuarioId: usuarioId },
          select: { id: true, codigo: true, estado: true },
        });
        await recordAudit(tx, businessId, usuarioId, {
          accion: 'ATRIBUCION_CODIGO_PROPUESTO',
          entidad: 'AttributionCode',
          entidadId: code.id,
          despues: { codigo, creador: alias, estado: code.estado },
        });
        return { ...code, alias };
      });
      // Once it is saved, and without making the business wait for the mail.
      void this.notices.proposed(businessId, creadorUserId, proposal);
      return proposal;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        // Two proposals at once: say which of the two rules the other one took.
        await this.assertFree(businessId, codigo, creadorUserId);
      }
      throw error;
    }
  }

  private async assertFree(businessId: string, codigo: string, creadorUserId: string) {
    const db = this.prismaFactory.forCompany(businessId);
    if (await db.attributionCode.count({ where: { codigo } })) {
      throw new ConflictException(
        fail('CODIGO_EN_USO', 'Ese código ya se usó en tu negocio. Elegí otro.'),
      );
    }
    if (await db.attributionCode.count({ where: { creadorUserId, estado: { not: 'BAJA' } } })) {
      throw new ConflictException(
        fail('CREADOR_YA_TIENE_CODIGO', 'Ese creador ya tiene un código en tu negocio.'),
      );
    }
  }

  /** The business pauses, resumes or ends one of its codes. */
  async move(
    businessId: string,
    usuarioId: string,
    id: string,
    move: 'pausar' | 'activar' | 'baja',
  ) {
    const code = await this.prismaFactory.forCompany(businessId).attributionCode.findFirst({
      where: { id },
      select: { creadorUserId: true },
    });
    if (!code) throw new NotFoundException(NOT_FOUND);
    if (move === 'activar' && !(await this.upkeep.canSell(code.creadorUserId))) {
      throw new ConflictException(
        fail('CREADOR_NO_DISPONIBLE', 'El creador no está disponible por ahora.'),
      );
    }
    return this.apply(businessId, usuarioId, id, move);
  }

  /** R-RED-008: the creator answers a proposal of theirs; someone else's is a 404. */
  async answer(
    creadorUserId: string,
    businessId: string,
    id: string,
    move: 'aceptar' | 'rechazar',
  ) {
    if (!(await this.people.ownCode(creadorUserId, businessId, id))) {
      throw new NotFoundException(NOT_FOUND);
    }
    if (move === 'aceptar' && !(await this.people.isActiveCreator(creadorUserId))) {
      throw new ConflictException(
        fail('CAPACIDAD_INACTIVA', 'Activá «Hago contenido» en tu perfil para aceptar el código.'),
      );
    }
    return this.apply(businessId, null, id, move);
  }

  private apply(businessId: string, usuarioId: string | null, id: string, move: Move) {
    const { from, to, accion } = MOVES[move];
    return this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      const before = await tx.attributionCode.findFirst({
        where: { id },
        select: { codigo: true, estado: true },
      });
      const { count } = await tx.attributionCode.updateMany({
        where: { id, estado: { in: [...from] } },
        data: { estado: to, ...(move === 'aceptar' ? { aceptadoAt: new Date() } : {}) },
      });
      if (!before || count !== 1) {
        throw new ConflictException(
          fail('CODIGO_ESTADO_INVALIDO', 'El código cambió mientras tanto. Actualizá la pantalla.'),
        );
      }
      await recordAudit(tx, businessId, usuarioId, {
        accion,
        entidad: 'AttributionCode',
        entidadId: id,
        antes: { estado: before.estado },
        despues: { codigo: before.codigo, estado: to },
      });
      return { id, codigo: before.codigo, estado: to };
    });
  }
}
