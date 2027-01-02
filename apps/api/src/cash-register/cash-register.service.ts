import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AuthorizationsService } from '../authorizations/authorizations.service';
import { OpenCashRegisterDto } from './dto/open-cash-register.dto';
import { RegisterMovementDto } from './dto/register-movement.dto';
import { RegisterCashCountDto } from './dto/register-cash-count.dto';
import { AuthorizeCashCountDto } from './dto/authorize-cash-count.dto';
import { RejectCashCountDto } from './dto/reject-cash-count.dto';
import { UpdateCashSettingsDto } from './dto/update-cash-settings.dto';
import { ReverseMovementDto } from './dto/reverse-movement.dto';
import { SetCashPinDto } from './dto/set-cash-pin.dto';
import { recordAudit } from '../auditoria/audit-catalog';
import {
  WITH_STORED_ROLE,
  hasCanonicalPermission,
  holderOf,
} from '../authorization/canonical-permissions';
import { lockCashRegister, type CashTx } from './cash-lock';
import { nonCashSummary, nonCashWhere } from './non-cash-summary';
import { openingReason } from './opening-amount';
import { movementOrigins } from './movement-origins';
import { movementReplay } from './movement-replay';
import { businessDayRange } from './shift-filters';
import { shiftSalesSummary, shiftSalesWhere } from './shift-sales';

// D-CASH-02 (Owner, 2026-12-15): each business sets its own threshold (Caja.umbralDiferencia,
// 5000 by default, the old fixed reference). Strict '>' as before: a difference equal to the
// threshold does not need an authorization.
function overThreshold(difference: unknown, threshold: unknown): boolean {
  return Math.abs(Number(difference)) > Number(threshold);
}

// D-CASH-08: only manual movements are reversed here ('Venta', 'DeudaCobro', 'Devolucion',
// 'PagoProveedor' and 'PagoRepartidor' come from other modules and are corrected there). The reversal is the opposite
// manual movement.
const INFLOW_MANUAL = new Set(['Ingreso']);
const OUTFLOW_MANUAL = new Set(['Egreso', 'Gasto', 'Retiro']);

// VAL-CASH-05: manual movements that take money out need a description.
const REASON_REQUIRED_TYPES: ReadonlySet<string> = OUTFLOW_MANUAL;

/**
 * BR-CASH-022 / D-CASH-24 (Owner, 2026-12-17): whoever receives the shift does not decide on the
 * difference of the count they received (neither authorize nor reject it).
 */
export function assertNotIncoming(deciderId: string, incomingUserId: string): void {
  if (deciderId === incomingUserId) {
    throw new ForbiddenException(
      'Quien recibe el turno no puede autorizar ni rechazar la diferencia de ese arqueo.',
    );
  }
}

/** D-CASH-11: total of the optional count by denomination, in cents to avoid float drift. */
export function billsTotal(lines: ReadonlyArray<{ denominacion: number; cantidad: number }>) {
  const cents = lines.reduce(
    (sum, line) => sum + Math.round(line.denominacion * 100) * line.cantidad,
    0,
  );
  return cents / 100;
}

// D-CASH-05: a wrong PIN 5 times in a row locks it for 15 minutes (4 digits are easy to guess).
const PIN_MAX_FAILURES = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;

/**
 * D-CASH-21: the business day a moment belongs to, as YYYY-MM-DD. Argentina has no daylight
 * saving (UTC-3); a day that starts at 6 puts 3:00 a.m. on the previous day.
 */
export function businessDay(at: Date, startHour: number): string {
  const local = new Date(at.getTime() - 3 * 60 * 60 * 1000 - startHour * 60 * 60 * 1000);
  return local.toISOString().slice(0, 10);
}

// Alerts about shifts, never about people (D-CASH-20, Owner 2026-12-15).
const LONG_SHIFT_MS = 24 * 60 * 60 * 1000;
const RECENT_COUNTS = 5;
const REPEATED_DIFFERENCES = 2;

/** Only the shifts a person took part in (opened, counted, received or closed). */
function participantFilter(me: string) {
  return {
    OR: [
      { usuarioId: me },
      { ArqueoCaja: { some: { OR: [{ usuarioId: me }, { usuarioEntranteId: me }] } } },
      { CierreCaja: { is: { usuarioId: me } } },
    ],
  };
}

/** The shift's last count, which is the one the closing uses. */
function lastCountOf(client: CashTx, openingId: string) {
  // Same cast as cash-lock.ts: the Business-scoped client is a TransactionClient at runtime.
  const tx = client as Prisma.TransactionClient;
  return tx.arqueoCaja.findFirst({
    where: { aperturaCajaId: openingId },
    orderBy: { fechaArqueo: 'desc' },
  });
}

/**
 * RF-09 (cash register and cash counts). Every cash table carries businessId
 * and is scoped by companyScopeExtension (MODELS_WITH_BUSINESS_ID). The
 * service also resolves the business's Caja by Caja.businessId (unique) and
 * filters openings, counts and movements by its cajaId.
 */
@Injectable()
export class CashRegisterService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly authorizationsService: AuthorizationsService,
  ) {}

  private async getCashRegisterForCompany(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const cashRegister = await db.caja.findUnique({ where: { businessId: companyId } });
    if (!cashRegister) {
      throw new NotFoundException(
        'La empresa no tiene una caja configurada. Debe crearse desde el seed o un endpoint de configuración (no implementado en este incremento).',
      );
    }
    return cashRegister;
  }

  private async getCurrentOpening(companyId: string, cashRegisterId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.aperturaCaja.findFirst({
      where: { cajaId: cashRegisterId, fechaCierre: null },
      orderBy: { fechaApertura: 'desc' },
    });
  }

  async status(companyId: string) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const opening = await this.getCurrentOpening(companyId, cashRegister.id);
    return {
      caja: cashRegister,
      aperturaVigente: opening,
      arqueoPendiente: opening
        ? await this.pendingCashCount(companyId, opening.id, cashRegister.umbralDiferencia)
        : null,
      alertas: await this.alerts(companyId, cashRegister, opening),
      cobrosNoEfectivo: opening
        ? await this.nonCashOfShift(companyId, opening.fechaApertura, null)
        : null,
      // Owner, 2026-12-17: the shift's sales, in-person and online (information only).
      ventasTurno: opening ? await this.salesOfShift(companyId, opening.fechaApertura, null) : null,
      // BR-CASH-043 / D-CASH-25: with the register closed, the amount the next opening starts from.
      montoSugerido: opening
        ? null
        : await this.lastClosingAmount(
            this.prismaFactory.forCompany(companyId),
            companyId,
            cashRegister.id,
          ),
    };
  }

  /** BR-CASH-043: final amount of the register's last closing, or null before the first one. */
  private async lastClosingAmount(
    client: CashTx,
    companyId: string,
    cashRegisterId: string,
  ): Promise<number | null> {
    // Plain or Business-scoped client (see lockCashRegister): same delegate at runtime.
    const db = client as Prisma.TransactionClient;
    const last = await db.cierreCaja.findFirst({
      where: { businessId: companyId, AperturaCaja: { cajaId: cashRegisterId } },
      orderBy: { fechaCierre: 'desc' },
      select: { montoFinal: true },
    });
    return last ? Number(last.montoFinal) : null;
  }

  /**
   * BR-CASH-045 / D-CASH-27: what the shift collected by transfer and QR (approved payments made
   * while it was open). Information only: the expected cash never includes it (D-CASH-12).
   */
  private async nonCashOfShift(companyId: string, from: Date, to: Date | null) {
    const rows = await this.prismaFactory.forCompany(companyId).pago.findMany({
      where: nonCashWhere(companyId, from, to),
      select: { medio: true, monto: true },
    });
    return nonCashSummary(rows);
  }

  /** KPI «Ventas del turno»: the sales made while the shift was open (see shift-sales.ts). */
  private async salesOfShift(companyId: string, from: Date, to: Date | null) {
    const rows = await this.prismaFactory.forCompany(companyId).venta.findMany({
      where: shiftSalesWhere(companyId, from, to),
      select: { canal: true, total: true },
    });
    return shiftSalesSummary(rows);
  }

  /**
   * Alerts about the register's shifts (additive field of GET /caja/estado). They describe
   * shifts, never score people (D-CASH-20):
   * - TURNO_LARGO: the current shift has been open for more than 24 hours.
   * - DIFERENCIAS_REPETIDAS: 2 or more of the last 5 counts went over the business threshold.
   */
  private async alerts(
    companyId: string,
    cashRegister: { id: string; umbralDiferencia: unknown },
    opening: { fechaApertura: Date } | null,
  ) {
    const alerts: Array<{ codigo: string; mensaje: string }> = [];
    if (opening && Date.now() - opening.fechaApertura.getTime() > LONG_SHIFT_MS) {
      alerts.push({
        codigo: 'TURNO_LARGO',
        mensaje: 'El turno lleva más de 24 horas abierto. Conviene contar y cerrar la caja.',
      });
    }
    const recent = await this.prismaFactory.forCompany(companyId).arqueoCaja.findMany({
      where: { cajaId: cashRegister.id },
      orderBy: { fechaArqueo: 'desc' },
      take: RECENT_COUNTS,
      select: { diferencia: true },
    });
    const over = recent.filter((count) =>
      overThreshold(count.diferencia, cashRegister.umbralDiferencia),
    ).length;
    if (over >= REPEATED_DIFFERENCES) {
      alerts.push({
        codigo: 'DIFERENCIAS_REPETIDAS',
        mensaje: `${over} de los últimos ${recent.length} arqueos superaron el tope de diferencia.`,
      });
    }
    return alerts;
  }

  /**
   * One shift with its movements, counts and closing. Same visibility as history(): CASH_ADJUST
   * sees any shift; anyone else only the shifts they took part in (404 otherwise, so the id of
   * someone else's shift says nothing).
   */
  async shiftDetail(
    companyId: string,
    shiftId: string,
    viewer: { usuarioId: string; todo: boolean },
  ) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    const shift = await db.aperturaCaja.findFirst({
      where: {
        id: shiftId,
        cajaId: cashRegister.id,
        ...(viewer.todo ? {} : participantFilter(viewer.usuarioId)),
      },
      select: {
        id: true,
        montoInicial: true,
        motivoMontoInicial: true,
        fechaApertura: true,
        fechaCierre: true,
        Usuario: { select: { nombre: true } },
        CierreCaja: {
          select: { montoFinal: true, fechaCierre: true, Usuario: { select: { nombre: true } } },
        },
        MovimientoCaja: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            tipo: true,
            monto: true,
            descripcion: true,
            createdAt: true,
            revierteMovimientoId: true,
            referenciaId: true,
            Usuario: { select: { nombre: true } },
          },
        },
        ArqueoCaja: {
          orderBy: { fechaArqueo: 'asc' },
          select: {
            id: true,
            fechaArqueo: true,
            efectivoEsperado: true,
            efectivoContado: true,
            diferencia: true,
            detalleBilletes: true,
            autorizacionId: true,
            rechazadoAt: true,
            motivoRechazo: true,
            sinRelevo: true,
            motivoSinRelevo: true,
            Usuario_ArqueoCaja_usuarioIdToUsuario: { select: { nombre: true } },
            Usuario_ArqueoCaja_usuarioEntranteIdToUsuario: { select: { nombre: true } },
          },
        },
      },
    });
    if (!shift) throw new NotFoundException('Turno no encontrado');
    const origins = await this.originsOf(companyId, shift.MovimientoCaja);
    return {
      id: shift.id,
      abiertoPor: shift.Usuario?.nombre ?? null,
      montoInicial: shift.montoInicial,
      motivoMontoInicial: shift.motivoMontoInicial,
      fechaApertura: shift.fechaApertura,
      fechaCierre: shift.fechaCierre,
      cierre: shift.CierreCaja
        ? {
            montoFinal: shift.CierreCaja.montoFinal,
            fecha: shift.CierreCaja.fechaCierre,
            cerradoPor: shift.CierreCaja.Usuario?.nombre ?? null,
          }
        : null,
      movimientos: shift.MovimientoCaja.map(({ Usuario, ...movement }) => ({
        ...movement,
        cargadoPor: Usuario?.nombre ?? null,
        origen: origins.get(movement.id) ?? null,
      })),
      cobrosNoEfectivo: await this.nonCashOfShift(
        companyId,
        shift.fechaApertura,
        shift.fechaCierre,
      ),
      arqueos: shift.ArqueoCaja.map(
        ({
          Usuario_ArqueoCaja_usuarioIdToUsuario: counter,
          Usuario_ArqueoCaja_usuarioEntranteIdToUsuario: receiver,
          autorizacionId,
          rechazadoAt,
          ...count
        }) => ({
          ...count,
          contadoPor: counter?.nombre ?? null,
          recibio: receiver?.nombre ?? null,
          estado: autorizacionId ? 'AUTORIZADO' : rechazadoAt ? 'RECHAZADO' : 'SIN_DECISION',
        }),
      ),
    };
  }

  /**
   * The shift's last count when its difference is over the threshold and nobody authorized it
   * yet (additive field of GET /caja/estado, so the panel can offer the authorization after a
   * reload). Null otherwise.
   */
  private async pendingCashCount(companyId: string, openingId: string, threshold: unknown) {
    const last = await this.prismaFactory.forCompany(companyId).arqueoCaja.findFirst({
      where: { aperturaCajaId: openingId },
      orderBy: { fechaArqueo: 'desc' },
      select: {
        id: true,
        usuarioId: true,
        efectivoEsperado: true,
        efectivoContado: true,
        diferencia: true,
        autorizacionId: true,
        rechazadoAt: true,
        fechaArqueo: true,
        sinRelevo: true,
      },
    });
    // D-CASH-22: a count without relief carries its reason instead of a third person's decision.
    if (!last || last.autorizacionId || last.rechazadoAt || last.sinRelevo) return null;
    if (!overThreshold(last.diferencia, threshold)) return null;
    return {
      id: last.id,
      usuarioId: last.usuarioId,
      efectivoEsperado: last.efectivoEsperado,
      efectivoContado: last.efectivoContado,
      diferencia: last.diferencia,
      fechaArqueo: last.fechaArqueo,
    };
  }

  async open(dto: OpenCashRegisterDto, companyId: string, userId: string) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      // Under the Caja lock, so two simultaneous openings cannot both pass this check.
      const { opening: existing } = await lockCashRegister(tx, companyId);
      if (existing) {
        throw new ConflictException('Ya hay una apertura de caja vigente para esta empresa');
      }
      // BR-CASH-043 / D-CASH-25: a different amount from the last closing needs a reason.
      const montoUltimoCierre = await this.lastClosingAmount(tx, companyId, cashRegister.id);
      const motivoMontoInicial = openingReason(
        montoUltimoCierre,
        dto.montoInicial,
        dto.motivoMontoInicial,
      );
      const opening = await tx.aperturaCaja.create({
        data: {
          businessId: companyId,
          cajaId: cashRegister.id,
          usuarioId: userId,
          montoInicial: dto.montoInicial,
          ...(motivoMontoInicial ? { motivoMontoInicial } : {}),
        },
      });
      await tx.caja.update({ where: { id: cashRegister.id }, data: { estado: 'ABIERTA' } });
      await recordAudit(tx, companyId, userId, {
        accion: 'CAJA_ABIERTA',
        entidad: 'AperturaCaja',
        entidadId: opening.id,
        despues: {
          montoInicial: Number(opening.montoInicial),
          ...(montoUltimoCierre === null ? {} : { montoUltimoCierre }),
          ...(motivoMontoInicial ? { motivoMontoInicial } : {}),
        },
      });
      return opening;
    });
  }

  async registerMovement(dto: RegisterMovementDto, companyId: string, userId: string) {
    await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);

    return db.$transaction(async (tx) => {
      // Serialize movement creation with cash count/closure on the Caja row.
      // Without this lock, a movement could commit after the count snapshot
      // but before EN_ARQUEO becomes visible.
      const { register: lockedCashRegister, opening } = await lockCashRegister(tx, companyId);
      // BR-CASH-031: a retry returns the movement already recorded with this key, even if the
      // register moved on since (counted or closed). The Caja lock above serializes two requests
      // with the same key, so the second one always finds the first.
      const key = dto.idempotencyKey;
      if (key) {
        const replay = await movementReplay(tx, companyId, { ...dto, idempotencyKey: key });
        if (replay) return replay;
      }
      if (!opening) {
        throw new BadRequestException(
          'No hay una apertura de caja vigente para registrar movimientos',
        );
      }
      if (!lockedCashRegister || lockedCashRegister.estado !== 'ABIERTA') {
        throw new BadRequestException('La caja no está abierta para registrar movimientos');
      }
      // VAL-CASH-05: money that leaves the register by hand says why.
      const descripcion = dto.descripcion?.trim() || undefined;
      if (REASON_REQUIRED_TYPES.has(dto.tipo) && (descripcion?.length ?? 0) < 3) {
        throw new BadRequestException(
          'La descripción es obligatoria en Gasto, Egreso y Retiro (al menos 3 caracteres).',
        );
      }

      const movement = await tx.movimientoCaja.create({
        data: {
          businessId: companyId,
          cajaId: lockedCashRegister.id,
          aperturaCajaId: opening.id,
          usuarioId: userId,
          tipo: dto.tipo,
          monto: dto.monto,
          descripcion,
          idempotencyKey: dto.idempotencyKey ?? null,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'CAJA_MOVIMIENTO',
        entidad: 'MovimientoCaja',
        entidadId: movement.id,
        despues: { tipo: movement.tipo, monto: Number(movement.monto) },
        motivo: movement.descripcion ?? null,
      });
      return movement;
    });
  }

  /**
   * D-CASH-05 (Owner, 2026-12-15): whoever receives the cash confirms with their own PIN. Without
   * a PIN they cannot receive it. Failures are counted outside the count's transaction so a wrong
   * PIN is remembered even though the count is refused.
   */
  private async checkIncomingPin(
    companyId: string,
    incoming: {
      id: string;
      nombre: string;
      pinCajaHash: string | null;
      pinCajaFallidos: number;
      pinCajaBloqueadoHasta: Date | null;
    },
    pin: string,
  ) {
    if (!incoming.pinCajaHash) {
      throw new BadRequestException(
        `${incoming.nombre} todavía no creó su PIN de caja. Lo crea en Mi legajo.`,
      );
    }
    const now = Date.now();
    if (incoming.pinCajaBloqueadoHasta && incoming.pinCajaBloqueadoHasta.getTime() > now) {
      throw new BadRequestException(
        'El PIN quedó bloqueado por intentos fallidos. Probá de nuevo en unos minutos.',
      );
    }
    const db = this.prismaFactory.forCompany(companyId);
    if (await bcrypt.compare(pin, incoming.pinCajaHash)) {
      if (incoming.pinCajaFallidos > 0 || incoming.pinCajaBloqueadoHasta) {
        await db.usuario.update({
          where: { id: incoming.id },
          data: { pinCajaFallidos: 0, pinCajaBloqueadoHasta: null },
        });
      }
      return;
    }
    const failures = incoming.pinCajaFallidos + 1;
    const locked = failures >= PIN_MAX_FAILURES;
    await db.usuario.update({
      where: { id: incoming.id },
      data: locked
        ? { pinCajaFallidos: 0, pinCajaBloqueadoHasta: new Date(now + PIN_LOCK_MS) }
        : { pinCajaFallidos: failures },
    });
    throw new BadRequestException(
      locked
        ? 'PIN incorrecto. Quedó bloqueado por 15 minutos.'
        : 'El PIN de quien recibe la caja no es correcto.',
    );
  }

  /** D-CASH-05: whether the person already has a PIN (never the PIN itself). */
  async pinStatus(companyId: string, userId: string) {
    const person = await this.prismaFactory
      .forCompany(companyId)
      .usuario.findUnique({ where: { id: userId }, select: { pinCajaHash: true } });
    if (!person) throw new NotFoundException('Usuario no encontrado');
    return { tienePin: Boolean(person.pinCajaHash) };
  }

  /** D-CASH-05: each person sets or changes their own PIN, confirming their password if they have one. */
  async setPin(companyId: string, userId: string, dto: SetCashPinDto) {
    const db = this.prismaFactory.forCompany(companyId);
    const person = await db.usuario.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!person) throw new NotFoundException('Usuario no encontrado');
    if (
      person.passwordHash &&
      !(dto.password && (await bcrypt.compare(dto.password, person.passwordHash)))
    ) {
      throw new BadRequestException('La contraseña no es correcta');
    }
    const pinCajaHash = await bcrypt.hash(dto.pin, 10);
    await db.$transaction(async (tx) => {
      await tx.usuario.update({
        where: { id: userId },
        data: { pinCajaHash, pinCajaFallidos: 0, pinCajaBloqueadoHasta: null },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'CAJA_PIN_CONFIGURADO',
        entidad: 'Usuario',
        entidadId: userId,
      });
    });
    return { tienePin: true };
  }

  /**
   * D-CASH-08 (Owner, 2026-12-15): a wrong manual movement is neither edited nor deleted; a new
   * movement of the opposite sign and the same amount reverses it, with a reason. Only in the
   * current open shift, only once, and a reversal is not reversed again.
   */
  async reverseMovement(
    companyId: string,
    movementId: string,
    dto: ReverseMovementDto,
    userId: string,
  ) {
    await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (txClient) => {
      const { register: lockedCashRegister, opening } = await lockCashRegister(txClient, companyId);
      const tx = txClient as Prisma.TransactionClient;
      const original = await tx.movimientoCaja.findFirst({
        where: { id: movementId, businessId: companyId },
        include: { RevertidoPor: { select: { id: true } } },
      });
      if (!original) throw new NotFoundException('Movimiento no encontrado');
      if (!opening || original.aperturaCajaId !== opening.id) {
        throw new BadRequestException('Solo se pueden revertir movimientos del turno abierto');
      }
      if (!lockedCashRegister || lockedCashRegister.estado !== 'ABIERTA') {
        throw new BadRequestException('La caja no está abierta para registrar movimientos');
      }
      if (original.revierteMovimientoId) {
        throw new BadRequestException('Una reversión no se puede revertir');
      }
      if (original.RevertidoPor) {
        throw new ConflictException('Este movimiento ya fue revertido');
      }
      const inflow = INFLOW_MANUAL.has(original.tipo);
      if (!inflow && !OUTFLOW_MANUAL.has(original.tipo)) {
        throw new BadRequestException(
          'Solo se revierten movimientos manuales (ingreso, egreso, gasto o retiro)',
        );
      }
      const reversal = await tx.movimientoCaja.create({
        data: {
          businessId: companyId,
          cajaId: lockedCashRegister.id,
          aperturaCajaId: opening.id,
          usuarioId: userId,
          tipo: inflow ? 'Egreso' : 'Ingreso',
          monto: original.monto,
          descripcion: `Reversión: ${dto.motivo}`,
          revierteMovimientoId: original.id,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'CAJA_MOVIMIENTO_REVERTIDO',
        entidad: 'MovimientoCaja',
        entidadId: original.id,
        antes: { tipo: original.tipo, monto: Number(original.monto) },
        despues: { reversionId: reversal.id, tipo: reversal.tipo, monto: Number(reversal.monto) },
        motivo: dto.motivo,
      });
      return reversal;
    });
  }

  /**
   * Who can receive the shift in a cash count: the same active people the team list shows, minus
   * whoever is counting (countCash rejects them): id, name and whether they have a PIN. Whoever may count the cash
   * needs this list, even without permission to see the team (USERS_VIEW).
   */
  async listShiftCandidates(companyId: string, outgoingUserId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const people = await db.usuario.findMany({
      where: { activo: true, id: { not: outgoingUserId } },
      select: { id: true, nombre: true, pinCajaHash: true, rol: true, ...WITH_STORED_ROLE },
      orderBy: { nombre: 'asc' },
    });
    // D-CASH-05: the hash never leaves the service; the panel only needs to know it exists.
    // D-CASH-22: puedeAbrirCaja tells the panel whether a count without relief applies.
    return people.map((person) => ({
      id: person.id,
      nombre: person.nombre,
      tienePin: Boolean(person.pinCajaHash),
      puedeAbrirCaja: hasCanonicalPermission(holderOf(person), 'CASH_OPEN'),
    }));
  }

  /**
   * BR-CASH-041 / D-CASH-22: whether someone else in the business could receive the register,
   * meaning an active person, other than whoever counts, whose role holds CASH_OPEN.
   */
  private async hasRelief(companyId: string, userId: string): Promise<boolean> {
    const others = await this.prismaFactory.forCompany(companyId).usuario.findMany({
      where: { activo: true, id: { not: userId } },
      select: { rol: true, ...WITH_STORED_ROLE },
    });
    return others.some((person) => hasCanonicalPermission(holderOf(person), 'CASH_OPEN'));
  }

  async listMovements(companyId: string) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const opening = await this.getCurrentOpening(companyId, cashRegister.id);
    if (!opening) {
      return [];
    }
    const db = this.prismaFactory.forCompany(companyId);
    const movements = await db.movimientoCaja.findMany({
      where: { aperturaCajaId: opening.id },
      orderBy: { createdAt: 'asc' },
      // Who registered each movement, so the panel can filter by person.
      include: { Usuario: { select: { nombre: true } } },
    });
    const origins = await this.originsOf(companyId, movements);
    return movements.map((movement) => ({ ...movement, origen: origins.get(movement.id) ?? null }));
  }

  /** Canal and comprobante of each movement (see movement-origins.ts). Read only. */
  private originsOf(
    companyId: string,
    movements: { id: string; tipo: string; referenciaId: string | null }[],
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const where = (ids: string[]) => ({ id: { in: ids } });
    return movementOrigins(movements, {
      payments: (ids) => {
        return db.pago.findMany({ where: where(ids), select: { id: true, ventaId: true } });
      },
      returns: (ids) => {
        return db.devolucionCliente.findMany({
          where: where(ids),
          select: { id: true, ventaId: true, numeroDevolucion: true },
        });
      },
      supplierPayments: async (ids) => {
        const rows = await db.pagoProveedor.findMany({
          where: where(ids),
          select: { id: true, Compra: { select: { numeroFactura: true } } },
        });
        return rows.map((row) => ({ id: row.id, numeroFactura: row.Compra.numeroFactura }));
      },
      sales: (ids) => {
        return db.venta.findMany({
          where: where(ids),
          select: { id: true, canal: true, numero: true },
        });
      },
    });
  }

  /**
   * D-CASH-15 (Owner, 2026-12-15): shift history. Whoever holds CASH_ADJUST (Dueño, Admin,
   * Encargado) sees every shift of the business; anyone else only the shifts they opened,
   * counted, received or closed. Read only, newest first, last 50. `desde` and `hasta` (business
   * days, AAAA-MM-DD, both optional) keep only the shifts opened in those days.
   */
  async history(
    companyId: string,
    viewer: { usuarioId: string; todo: boolean },
    filter: { desde?: string; hasta?: string } = {},
  ) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const opened = businessDayRange(filter.desde, filter.hasta, cashRegister.inicioDiaHora);
    const db = this.prismaFactory.forCompany(companyId);
    const me = viewer.usuarioId;
    const shifts = await db.aperturaCaja.findMany({
      where: {
        cajaId: cashRegister.id,
        ...(opened ? { fechaApertura: opened } : {}),
        ...(viewer.todo ? {} : participantFilter(me)),
      },
      orderBy: { fechaApertura: 'desc' },
      take: 50,
      select: {
        id: true,
        usuarioId: true,
        montoInicial: true,
        fechaApertura: true,
        fechaCierre: true,
        Usuario: { select: { nombre: true } },
        CierreCaja: { select: { montoFinal: true, fechaCierre: true, usuarioId: true } },
        ArqueoCaja: {
          orderBy: { fechaArqueo: 'desc' },
          take: 1,
          select: {
            efectivoEsperado: true,
            efectivoContado: true,
            diferencia: true,
            autorizacionId: true,
            rechazadoAt: true,
            sinRelevo: true,
          },
        },
        _count: { select: { MovimientoCaja: true } },
      },
    });
    return shifts.map((shift) => ({
      id: shift.id,
      diaNegocio: businessDay(shift.fechaApertura, cashRegister.inicioDiaHora),
      abiertoPor: shift.Usuario?.nombre ?? null,
      usuarioId: shift.usuarioId,
      montoInicial: shift.montoInicial,
      fechaApertura: shift.fechaApertura,
      fechaCierre: shift.fechaCierre,
      montoFinal: shift.CierreCaja?.montoFinal ?? null,
      ultimoArqueo: shift.ArqueoCaja[0] ?? null,
      movimientos: shift._count.MovimientoCaja,
    }));
  }

  async countCash(dto: RegisterCashCountDto, companyId: string, outgoingUserId: string) {
    // D-CASH-22 / BR-CASH-041 (Owner, 2026-12-17): count without relief.
    const alone = dto.sinRelevo === true;
    const motivoSinRelevo = dto.motivoSinRelevo?.trim() || undefined;
    if (alone && (dto.usuarioEntranteId || dto.pinEntrante)) {
      throw new BadRequestException('Un arqueo sin relevo no lleva quien recibe ni PIN.');
    }
    if (!alone && motivoSinRelevo) {
      throw new BadRequestException(
        'El motivo sin relevo solo corresponde a un arqueo sin relevo.',
      );
    }
    if (motivoSinRelevo && motivoSinRelevo.length < 3) {
      throw new BadRequestException('El motivo tiene que tener al menos 3 caracteres.');
    }
    if (!alone && dto.usuarioEntranteId === outgoingUserId) {
      // RF-09: 'confirmed by outgoing and incoming seller' — two different
      // people. A user cannot self-confirm the cash count (same principle that
      // D-06 applies to Autorizacion: no agent/user authorizes themselves).
      throw new BadRequestException('El usuario entrante debe ser distinto del usuario saliente');
    }

    // D-CASH-11: the optional count by denomination has to add up to the counted cash.
    if (dto.detalleBilletes?.length && billsTotal(dto.detalleBilletes) !== dto.efectivoContado) {
      throw new BadRequestException('El detalle por billete no suma el efectivo contado');
    }

    await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    let receiver: { id: string; nombre: string };
    if (alone) {
      // With someone else able to receive the register, the two-person count stays (BR-CASH-017).
      if (await this.hasRelief(companyId, outgoingUserId)) {
        throw new BadRequestException(
          'Hay otra persona del equipo que puede recibir la caja: el arqueo lo confirma quien recibe, con su PIN.',
        );
      }
      const counter = await db.usuario.findUnique({
        where: { id: outgoingUserId },
        select: { id: true, nombre: true },
      });
      if (!counter) {
        throw new NotFoundException('Usuario no encontrado');
      }
      receiver = counter;
    } else {
      if (!dto.usuarioEntranteId) {
        throw new BadRequestException('Elegí quién recibe el turno.');
      }
      // Verify that the incoming user exists and belongs to the same company
      // (Usuario is indeed covered by companyScopeExtension).
      const incomingUser = await db.usuario.findUnique({ where: { id: dto.usuarioEntranteId } });
      if (!incomingUser) {
        throw new NotFoundException('Usuario entrante no encontrado');
      }
      await this.checkIncomingPin(companyId, incomingUser, dto.pinEntrante ?? '');
      receiver = incomingUser;
    }

    return db.$transaction(async (tx) => {
      // The same row lock is taken by every cash write (cash-lock.ts). Whichever
      // operation acquires it first is reflected consistently in the count snapshot.
      const { register: lockedCashRegister, opening } = await lockCashRegister(tx, companyId);
      if (!opening || !lockedCashRegister) {
        throw new BadRequestException('No hay una apertura de caja vigente para arquear');
      }
      // D-CASH-04 (Owner, 2026-12-15): a new count does not replace a difference that still
      // waits for an authorization (R-02, F1 3-a). It has to be authorized or rejected first.
      const previous = await lastCountOf(tx, opening.id);
      if (
        previous &&
        !previous.autorizacionId &&
        !previous.rechazadoAt &&
        !previous.sinRelevo &&
        overThreshold(previous.diferencia, lockedCashRegister.umbralDiferencia)
      ) {
        throw new ConflictException(
          'Hay una diferencia de caja pendiente: tiene que autorizarse o rechazarse antes de volver a contar.',
        );
      }

      const movements = await tx.movimientoCaja.findMany({
        where: { aperturaCajaId: opening.id },
      });
      // Expected cash computed from real system movements, not a number
      // declared by the operator: opening float + cash sale collections -
      // expenses/withdrawals. 'DeudaCobro' is the cash collected of prior debts
      // (OR-B4-081); a debt that comes from a sale is collected as 'Venta'.
      const cashSales = sumByType(movements, ['Venta']);
      const debtsCash = sumByType(movements, ['DeudaCobro']);
      // 'Egreso' is a manual cash-out offered in Caja; 'Devolucion' is a cash refund of a
      // customer return (OR-B4-034); 'PagoProveedor' is a supplier paid in cash (D-CASH-23,
      // BR-CASH-015); 'PagoRepartidor' is a courier paid in cash (D-FUL-04).
      const expensesAndWithdrawals = sumByType(movements, [
        'Gasto',
        'Retiro',
        'Egreso',
        'Devolucion',
        'PagoProveedor',
        'PagoRepartidor',
      ]);
      const manualIncome = sumByType(movements, ['Ingreso']);
      const expectedCash =
        Number(opening.montoInicial) +
        cashSales +
        debtsCash +
        manualIncome -
        expensesAndWithdrawals;
      const difference = dto.efectivoContado - expectedCash;
      // D-05: reference threshold $5,000, strict '>' condition — NOT confirmed
      // as a final decision (see the constant above). A cash count with a
      // difference above the threshold is recorded with autorizacionId=null
      // (blocked) instead of inventing an automatic authorization: that would
      // explicitly violate D-06 ('no agent or automatic process can authorize
      // itself').
      const over = overThreshold(difference, lockedCashRegister.umbralDiferencia);
      // BR-CASH-041: without relief nobody else can decide; the reason takes the decision's place.
      if (alone && over && !motivoSinRelevo) {
        throw new BadRequestException(
          'La diferencia supera el tope de la caja: escribí el motivo para registrar el arqueo sin relevo.',
        );
      }
      const requiresAuthorization = over && !alone;

      const cashCount = await tx.arqueoCaja.create({
        data: {
          businessId: companyId,
          cajaId: lockedCashRegister.id,
          aperturaCajaId: opening.id,
          usuarioId: outgoingUserId,
          usuarioEntranteId: receiver.id,
          sinRelevo: alone,
          ...(motivoSinRelevo ? { motivoSinRelevo } : {}),
          fondoFijoContado: opening.montoInicial,
          efectivoVentasContado: cashSales,
          efectivoDeudasContado: debtsCash,
          gastosRetirosRegistrados: expensesAndWithdrawals,
          efectivoEsperado: expectedCash,
          efectivoContado: dto.efectivoContado,
          diferencia: difference,
          ...(dto.detalleBilletes?.length
            ? {
                detalleBilletes: dto.detalleBilletes.map((line) => ({
                  denominacion: line.denominacion,
                  cantidad: line.cantidad,
                })),
              }
            : {}),
        },
      });
      await tx.caja.update({
        where: { id: lockedCashRegister.id },
        data: { estado: 'EN_ARQUEO' },
      });
      await recordAudit(tx, companyId, outgoingUserId, {
        accion: 'CAJA_ARQUEO',
        entidad: 'ArqueoCaja',
        entidadId: cashCount.id,
        despues: {
          persona: receiver.nombre,
          ...(alone ? { sinRelevo: true, motivoSinRelevo: motivoSinRelevo ?? null } : {}),
          efectivoEsperado: expectedCash,
          efectivoContado: dto.efectivoContado,
          diferencia: difference,
          requiereAutorizacion: requiresAuthorization,
        },
      });
      return { arqueo: cashCount, requiereAutorizacion: requiresAuthorization };
    });
  }

  /**
   * D-06 connected: the cash count that was left blocked in countCash()
   * (with `requiereAutorizacion: true` and `autorizacionId: null`) receives
   * here the credentials of whoever authorizes it. It delegates the whole
   * validation (identity, permission, no self-authorization) to
   * AuthorizationsService — this method only links the already created and
   * valid Autorizacion to the ArqueoCaja.
   */
  async authorizeCashCount(
    companyId: string,
    cashCountId: string,
    dto: AuthorizeCashCountDto,
    requesterId: string,
  ) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    const cashCount = await db.arqueoCaja.findFirst({
      where: { id: cashCountId, cajaId: cashRegister.id },
    });
    if (!cashCount) {
      throw new NotFoundException('Arqueo no encontrado');
    }
    if (cashCount.autorizacionId) {
      throw new BadRequestException('Este arqueo ya tiene una autorización registrada.');
    }
    if (cashCount.sinRelevo) {
      throw new BadRequestException('Este arqueo es sin relevo: no necesita autorización.');
    }

    // Credentials first (bcrypt, outside the lock). D-CASH-03: neither the requester nor
    // whoever counted may authorize this difference; D-CASH-24: nor whoever receives the shift.
    const operation = {
      operacion: 'caja.cierreConDiferencia' as const,
      entidadAfectada: 'ArqueoCaja',
      entidadId: cashCountId,
      motivo: dto.motivo,
    };
    const authorizer = await this.authorizationsService.verifyAuthorizer(
      companyId,
      { ...operation, email: dto.email, password: dto.password },
      [requesterId, cashCount.usuarioId],
    );
    assertNotIncoming(authorizer.id, cashCount.usuarioEntranteId);

    // R-04: the Autorizacion, its link to the count and the audit entry commit together,
    // under the Caja lock, so a concurrent authorization or closing cannot interleave.
    return db.$transaction(async (tx) => {
      const { opening } = await lockCashRegister(tx, companyId);
      const current = await this.decidableCount(tx, opening, cashCountId);
      const authorization = await this.authorizationsService.record(
        tx,
        companyId,
        authorizer.id,
        operation,
      );
      const updated = await tx.arqueoCaja.update({
        where: { id: cashCountId },
        data: { autorizacionId: authorization.id },
      });
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: requesterId,
          accion: 'CAJA_ARQUEO_AUTORIZADO',
          entidadAfectada: 'ArqueoCaja',
          entidadId: cashCountId,
          valoresPosteriores: { diferencia: Number(current.diferencia) },
          motivo: dto.motivo ?? null,
          autorizacionId: authorization.id,
        },
      });
      return updated;
    });
  }

  /**
   * D-CASH-04: the alternative to authorizing. Someone with CASH_ADJUST (not who counted, not who
   * asks) rejects the difference with a reason; the register opens again for a new count.
   */
  async rejectCashCount(
    companyId: string,
    cashCountId: string,
    dto: RejectCashCountDto,
    requesterId: string,
  ) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    const cashCount = await db.arqueoCaja.findFirst({
      where: { id: cashCountId, cajaId: cashRegister.id },
    });
    if (!cashCount) {
      throw new NotFoundException('Arqueo no encontrado');
    }
    if (cashCount.sinRelevo) {
      throw new BadRequestException('Este arqueo es sin relevo: no necesita autorización.');
    }
    const rejecter = await this.authorizationsService.verifyAuthorizer(
      companyId,
      { operacion: 'caja.cierreConDiferencia', email: dto.email, password: dto.password },
      [requesterId, cashCount.usuarioId],
    );
    assertNotIncoming(rejecter.id, cashCount.usuarioEntranteId);
    const motivo = dto.motivo.trim();

    return db.$transaction(async (tx) => {
      const { register, opening } = await lockCashRegister(tx, companyId);
      const current = await this.decidableCount(tx, opening, cashCountId);
      if (!overThreshold(current.diferencia, register?.umbralDiferencia)) {
        throw new BadRequestException('Este arqueo no tiene una diferencia que requiera decisión.');
      }
      const updated = await tx.arqueoCaja.update({
        where: { id: cashCountId },
        data: { rechazadoPorId: rejecter.id, rechazadoAt: new Date(), motivoRechazo: motivo },
      });
      await tx.caja.update({ where: { id: cashRegister.id }, data: { estado: 'ABIERTA' } });
      await recordAudit(tx, companyId, requesterId, {
        accion: 'CAJA_ARQUEO_RECHAZADO',
        entidad: 'ArqueoCaja',
        entidadId: cashCountId,
        despues: { diferencia: Number(current.diferencia), rechazadoPor: rejecter.id, motivo },
      });
      return updated;
    });
  }

  /** D-CASH-02: the business's own difference threshold. Needs CASH_ADJUST (controller). */
  async updateSettings(companyId: string, dto: UpdateCashSettingsDto, userId: string) {
    if (
      dto.umbralDiferencia === undefined &&
      dto.inicioDiaHora === undefined &&
      dto.fondoFijo === undefined
    ) {
      throw new BadRequestException('No hay nada para guardar');
    }
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const { register } = await lockCashRegister(tx, companyId);
      if (!register) {
        throw new NotFoundException('La empresa no tiene una caja configurada.');
      }
      const updated = await tx.caja.update({
        where: { id: register.id },
        data: {
          ...(dto.umbralDiferencia !== undefined ? { umbralDiferencia: dto.umbralDiferencia } : {}),
          ...(dto.inicioDiaHora !== undefined ? { inicioDiaHora: dto.inicioDiaHora } : {}),
          ...(dto.fondoFijo !== undefined ? { fondoFijo: dto.fondoFijo } : {}),
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'CAJA_CONFIGURADA',
        entidad: 'Caja',
        entidadId: register.id,
        antes: {
          umbralDiferencia: Number(register.umbralDiferencia),
          inicioDiaHora: register.inicioDiaHora,
          fondoFijo: Number(register.fondoFijo),
        },
        despues: {
          umbralDiferencia: Number(updated.umbralDiferencia),
          inicioDiaHora: updated.inicioDiaHora,
          fondoFijo: Number(updated.fondoFijo),
        },
      });
      return updated;
    });
  }

  /**
   * Under the lock: the count exists, is the current shift's last one and nobody decided on it
   * yet. Authorizing or rejecting an older count would not change what the closing uses.
   */
  private async decidableCount(
    client: CashTx,
    opening: { id: string } | null,
    cashCountId: string,
  ) {
    const tx = client as Prisma.TransactionClient;
    const current = await tx.arqueoCaja.findFirst({ where: { id: cashCountId } });
    if (!current || current.autorizacionId) {
      throw new BadRequestException('Este arqueo ya tiene una autorización registrada.');
    }
    if (current.sinRelevo) {
      throw new BadRequestException('Este arqueo es sin relevo: no necesita autorización.');
    }
    if (current.rechazadoAt) {
      throw new BadRequestException('Este arqueo ya fue rechazado.');
    }
    if (!opening || current.aperturaCajaId !== opening.id) {
      throw new BadRequestException('El arqueo no pertenece al turno abierto.');
    }
    const last = await lastCountOf(tx, opening.id);
    if (last?.id !== current.id) {
      throw new BadRequestException('Solo se puede decidir sobre el último arqueo del turno.');
    }
    return current;
  }

  async close(companyId: string, userId: string) {
    const cashRegister = await this.getCashRegisterForCompany(companyId);
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      // Under the Caja lock: no cash sale, refund or movement can land between the
      // checks below and the closing.
      const { register, opening } = await lockCashRegister(tx, companyId);
      if (!opening) {
        throw new BadRequestException('No hay una apertura de caja vigente para cerrar');
      }
      const lastCashCount = await lastCountOf(tx, opening.id);
      if (!lastCashCount) {
        throw new BadRequestException('No se puede cerrar la caja sin un arqueo previo del turno');
      }
      if (lastCashCount.rechazadoAt) {
        throw new BadRequestException(
          'La diferencia del último arqueo fue rechazada: hay que volver a contar antes de cerrar.',
        );
      }
      if (
        overThreshold(lastCashCount.diferencia, register?.umbralDiferencia) &&
        !lastCashCount.autorizacionId &&
        // D-CASH-22: a count without relief over the threshold already carries its reason.
        !lastCashCount.sinRelevo
      ) {
        // INV-08: 'a closing with a difference above the threshold requires
        // authorization'. Without it, this blocks the closing instead of
        // pretending the authorization exists.
        throw new BadRequestException(
          'El último arqueo tiene una diferencia que supera el umbral y no tiene autorización registrada. Tiene que autorizarla o rechazarla alguien con permiso que no haya contado ni reciba el turno.',
        );
      }

      const closing = await tx.cierreCaja.create({
        data: {
          businessId: companyId,
          aperturaCajaId: opening.id,
          usuarioId: userId,
          montoFinal: lastCashCount.efectivoContado,
        },
      });
      await tx.aperturaCaja.update({
        where: { id: opening.id },
        data: { fechaCierre: new Date() },
      });
      await tx.caja.update({ where: { id: cashRegister.id }, data: { estado: 'CERRADA' } });
      await recordAudit(tx, companyId, userId, {
        accion: 'CAJA_CERRADA',
        entidad: 'CierreCaja',
        entidadId: closing.id,
        despues: {
          montoInicial: Number(opening.montoInicial),
          montoFinal: Number(closing.montoFinal),
          diferencia: Number(lastCashCount.diferencia),
        },
      });
      return closing;
    });
  }
}

function sumByType(movements: { tipo: string; monto: unknown }[], types: string[]): number {
  return movements
    .filter((m) => types.includes(m.tipo))
    .reduce((acc, m) => acc + Number(m.monto), 0);
}
