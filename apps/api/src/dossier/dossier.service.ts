import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateDossierDto } from './dto/update-dossier.dto';
import { UploadDocumentDto } from './dto/upload-document.dto';
import type { UserRole } from '../auth/auth.types';
import { ArcaA13Client } from '../arca/arca-a13.client';
import { decideIdentity } from '../arca/identity-match';

/** OR-B4-059: how often the identity sweep runs, and how long a PENDIENTE waits to be retried. */
/** ARCA_IDENTITY_SWEEP_MS exists for tests. */
const IDENTITY_SWEEP_MS = Number(process.env.ARCA_IDENTITY_SWEEP_MS) || 5 * 60 * 1000;
const IDENTITY_RETRY_MS = 15 * 60 * 1000;
const IDENTITY_BATCH = 20;
/** A short, loggable reason for an unexpected failure. */
const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : (JSON.stringify(error) ?? 'unknown')).slice(0, 200);
const onlyDigits = (value: string | null | undefined) => (value ?? '').replaceAll(/\D/g, '');

// Required fields by role (docs/spec-login-roles.md, section 3) — the only
// place in the code that knows this table, so as not to duplicate it nor
// leave it implicit in several places. `null` in the table = that role has
// no dossier (today no Usuario role falls in that case, but the type is
// prepared; wholesale Cliente is validated separately, see
// verifyCustomerComplete()).
const REQUIRED_FIELDS_BY_ROLE: Record<UserRole, (keyof UpdateDossierDto)[]> = {
  OWNER: ['cuit', 'razonSocial', 'condicionIva'],
  ASISTENTE_LOCAL: ['dni', 'telefono', 'direccion'],
  // OR-B4-027: the staff roles ask for the same dossier as the Vendedor (ex ASISTENTE_LOCAL).
  VENDEDOR: ['dni', 'telefono', 'direccion'],
  ADMIN: ['dni', 'telefono', 'direccion'],
  GESTOR_DE_STOCK: ['dni', 'telefono', 'direccion'],
  PROVEEDOR: ['cuit', 'razonSocial', 'tipoFactura'],
  REPARTIDOR: ['dni', 'telefono', 'direccion', 'vehiculoDatos', 'licenciaConducir'],
};

// Only these roles upload sensitive documents (criminal record, CUIL
// certificate) — Owner and Proveedor do not. Staff roles per OR-B4-027.
const ROLES_WITH_DOCUMENTS: UserRole[] = [
  'ASISTENTE_LOCAL',
  'VENDEDOR',
  'ADMIN',
  'GESTOR_DE_STOCK',
  'REPARTIDOR',
];
/** Prisma's P2002: the row already exists (another request created it first). */
const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

const REQUIRED_DOCUMENTS: UploadDocumentDto['tipo'][] = ['ANTECEDENTES_PENALES', 'CONSTANCIA_CUIL'];

/**
 * RF-17 (docs/spec-login-roles.md): dossier of an account on the
 * 'Business' side (non-OWNER Usuario) or of a wholesale Cliente — fields +
 * documents according to the role, with manual approval by the owner
 * before being able to operate.
 *
 * Document storage: decision resolved in the definition session — VPS
 * disk, in a folder OUTSIDE the webroot (never served directly by nginx),
 * never external cloud storage. `LEGAJO_STORAGE_DIR` fails explicitly if
 * missing (same pattern as the rest of the project's critical env vars,
 * see GOOGLE_SIGNUP_EMPRESA_ID) — no default path is assumed for
 * sensitive data.
 */
@Injectable()
export class DossierService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DossierService.name);
  private identitySweep?: ReturnType<typeof setInterval>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly a13: ArcaA13Client,
  ) {}

  onModuleInit() {
    if (process.env.ARCA_SWEEP === 'off') return;
    this.identitySweep = setInterval(() => {
      void this.sweepIdentities().catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({ event: 'identity.sweep.failed', error: errorText(error) }),
        ),
      );
    }, IDENTITY_SWEEP_MS);
    this.identitySweep.unref?.();
  }

  onModuleDestroy() {
    if (this.identitySweep) clearInterval(this.identitySweep);
  }

  private storageDir(): string {
    const dir = process.env.LEGAJO_STORAGE_DIR;
    if (!dir) {
      throw new Error(
        'LEGAJO_STORAGE_DIR no configurado (ver apps/api/.env) — no se puede guardar documentación sensible sin una ruta explícita.',
      );
    }
    return dir;
  }

  /**
   * Own dossier of the authenticated user — creates the empty record on the
   * first access (a Usuario ASISTENTE_LOCAL/PROVEEDOR/REPARTIDOR just
   * activated from an invitation has no Legajo yet, see
   * InvitationsService.activate()).
   */
  async getOrCreateForUser(userId: string) {
    const existing = await this.prisma.legajo.findUnique({
      where: { usuarioId: userId },
      include: { DocumentoLegajo: true },
    });
    if (existing) return existing;
    // The dossier lives in its owner's business (ADR-DAT-020).
    const { businessId } = await this.prisma.usuario.findUniqueOrThrow({
      where: { id: userId },
      select: { businessId: true },
    });
    try {
      return await this.prisma.legajo.create({
        data: { businessId, usuarioId: userId },
        include: { DocumentoLegajo: true },
      });
    } catch (error) {
      // Two first requests at once (Mi legajo asks for the dossier and its state together):
      // the other one created it a moment ago.
      if (!isUniqueViolation(error)) throw error;
      return this.prisma.legajo.findUniqueOrThrow({
        where: { usuarioId: userId },
        include: { DocumentoLegajo: true },
      });
    }
  }

  async getOrCreateForCustomer(customerId: string) {
    const existing = await this.prisma.legajo.findUnique({
      where: { clienteId: customerId },
      include: { DocumentoLegajo: true },
    });
    if (existing) return existing;
    const { businessId } = await this.prisma.cliente.findUniqueOrThrow({
      where: { id: customerId },
      select: { businessId: true },
    });
    try {
      return await this.prisma.legajo.create({
        data: { businessId, clienteId: customerId },
        include: { DocumentoLegajo: true },
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      return this.prisma.legajo.findUniqueOrThrow({
        where: { clienteId: customerId },
        include: { DocumentoLegajo: true },
      });
    }
  }

  /**
   * OR-B4-060: a rejected dossier goes back to waiting for the Owner as soon as the person
   * corrects something (data or a document). The reason stays visible until it is approved.
   */
  async resubmitIfRejected(userId: string) {
    await this.prisma.usuario.updateMany({
      where: { id: userId, estadoLegajo: 'RECHAZADO' },
      data: { estadoLegajo: 'PENDIENTE' },
    });
  }

  async updateForUser(userId: string, dto: UpdateDossierDto) {
    const dossier = await this.getOrCreateForUser(userId);
    const newDni = dto.dni !== undefined && onlyDigits(dto.dni) !== onlyDigits(dossier.dni);
    const updated = await this.prisma.legajo.update({
      where: { id: dossier.id },
      data: {
        ...dto,
        // OR-B4-059 D4/D5: saving a (new) DNI is the consent to check it with ARCA; the check
        // starts over and an approved dossier goes back to waiting for the Owner.
        ...(newDni
          ? {
              cuil: null,
              identidadEstado: onlyDigits(dto.dni) ? 'PENDIENTE' : null,
              identidadDni: null,
              identidadNombre: null,
              identidadMotivo: null,
              identidadIntentoAt: null,
              identidadVerificadaAt: null,
              identidadConsentimientoAt: onlyDigits(dto.dni) ? new Date() : null,
            }
          : {}),
      },
      include: { DocumentoLegajo: true },
    });
    await this.resubmitIfRejected(userId);
    if (newDni && dossier.dni) {
      await this.prisma.usuario.updateMany({
        where: { id: userId, estadoLegajo: 'APROBADO' },
        data: { estadoLegajo: 'PENDIENTE' },
      });
    }
    if (newDni && onlyDigits(dto.dni)) {
      void this.verifyIdentity(updated.id).catch((error: unknown) =>
        this.logger.warn(
          JSON.stringify({ event: 'identity.check.failed', error: errorText(error) }),
        ),
      );
    }
    return updated;
  }

  /**
   * OR-B4-059 — checks a team member's DNI with ARCA (padrón A13) and keeps only the result, the
   * CUIL and the name ARCA gives. When ARCA does not answer the dossier stays PENDIENTE and the
   * sweep retries it. Wholesale customers' dossiers are never checked (rule D1).
   */
  async verifyIdentity(dossierId: string) {
    const dossier = await this.prisma.legajo.findUnique({
      where: { id: dossierId },
      select: { id: true, dni: true, usuarioId: true, Usuario: { select: { nombre: true } } },
    });
    const dni = onlyDigits(dossier?.dni);
    if (!dossier?.usuarioId || !dossier.Usuario || !dni) return null;
    const now = new Date();
    const lookup = await this.a13.peopleByDni(dni);
    if (lookup.kind === 'unavailable') {
      await this.prisma.legajo.updateMany({
        where: { id: dossier.id, dni: dossier.dni },
        data: {
          identidadEstado: 'PENDIENTE',
          identidadIntentoAt: now,
          identidadMotivo: lookup.reason,
        },
      });
      return 'PENDIENTE';
    }
    const result = decideIdentity(dossier.Usuario.nombre, lookup.people);
    // Only if the DNI is still the one checked (the person may have changed it meanwhile).
    await this.prisma.legajo.updateMany({
      where: { id: dossier.id, dni: dossier.dni },
      data: {
        identidadEstado: result.estado,
        cuil: result.cuil,
        identidadNombre: result.nombreArca,
        identidadMotivo: result.motivo,
        identidadDni: dni,
        identidadIntentoAt: now,
        identidadVerificadaAt: now,
      },
    });
    return result.estado;
  }

  /**
   * OR-B4-059 D6 — the team's dossiers with a DNI never checked (the ones that existed before
   * this rule keep their approval: only the result is shown), and the PENDIENTE ones ARCA did
   * not answer, retried every IDENTITY_RETRY_MS. Crosses businesses, hence the system client.
   */
  async sweepIdentities() {
    if (!this.a13.isConfigured()) return 0;
    const retryBefore = new Date(Date.now() - IDENTITY_RETRY_MS);
    const due = await this.prisma.legajo.findMany({
      where: {
        usuarioId: { not: null },
        dni: { not: null },
        OR: [
          { identidadEstado: null },
          {
            identidadEstado: 'PENDIENTE',
            OR: [{ identidadIntentoAt: null }, { identidadIntentoAt: { lt: retryBefore } }],
          },
        ],
      },
      select: { id: true },
      orderBy: { updatedAt: 'asc' },
      take: IDENTITY_BATCH,
    });
    for (const { id } of due) await this.verifyIdentity(id);
    return due.length;
  }

  async updateForCustomer(customerId: string, dto: UpdateDossierDto) {
    const dossier = await this.getOrCreateForCustomer(customerId);
    return this.prisma.legajo.update({
      where: { id: dossier.id },
      data: dto,
      include: { DocumentoLegajo: true },
    });
  }

  /**
   * Saves the file on disk (outside the webroot) with a generated name
   * (never the original name — avoids collisions and any path traversal
   * attempt via the uploaded file name) and registers the document. Replaces
   * a previous document of the same `tipo` if one already existed
   * (re-uploading the same renewed certificate).
   */
  async uploadDocument(
    dossierId: string,
    dto: UploadDocumentDto,
    file: { buffer: Buffer; originalname: string; mimetype: string },
  ) {
    // D-ORG-01 A: the type is read from the file's own bytes, never from what the browser says
    // or the name's extension; the stored name takes the extension of what the file is.
    const kind = file?.buffer ? dossierFileKind(file.buffer) : null;
    if (!kind) {
      throw new BadRequestException('Formato de archivo no permitido — solo PDF, JPG o PNG.');
    }

    const dossier = await this.prisma.legajo.findUnique({ where: { id: dossierId } });
    if (!dossier) {
      throw new NotFoundException('Legajo no encontrado');
    }

    const generatedName = `${crypto.randomUUID()}.${kind}`;
    const dossierDir = path.join(this.storageDir(), dossierId);
    await fs.mkdir(dossierDir, { recursive: true });
    const fullPath = path.join(dossierDir, generatedName);
    await fs.writeFile(fullPath, file.buffer);

    // Relative path stored in the database — never the absolute one of the
    // disk, so as not to leak the VPS filesystem structure if this data is
    // ever exposed by mistake.
    const relativePath = path.join(dossierId, generatedName);

    const existing = await this.prisma.documentoLegajo.findFirst({
      where: { legajoId: dossierId, tipo: dto.tipo },
    });
    if (existing) {
      // The old file on disk is replaced — it is not left orphaned taking up
      // space nor reachable through an already unlinked path.
      await fs.unlink(path.join(this.storageDir(), existing.rutaArchivo)).catch(() => {
        // Si el archivo viejo ya no existe en disco (borrado manual,
        // migración, etc.) no bloquea el reemplazo del registro.
      });
      return this.prisma.documentoLegajo.update({
        where: { id: existing.id },
        data: {
          rutaArchivo: relativePath,
          nombreArchivo: file.originalname,
          vencimiento: new Date(dto.vencimiento),
        },
      });
    }

    return this.prisma.documentoLegajo.create({
      data: {
        businessId: dossier.businessId,
        legajoId: dossierId,
        tipo: dto.tipo,
        rutaArchivo: relativePath,
        nombreArchivo: file.originalname,
        vencimiento: new Date(dto.vencimiento),
      },
    });
  }

  /** Absolute path on disk of a document — only to serve it authenticated. */
  async absoluteDocumentPath(documentId: string): Promise<{ ruta: string; nombre: string }> {
    const document = await this.prisma.documentoLegajo.findUnique({
      where: { id: documentId },
    });
    if (!document) {
      throw new NotFoundException('Documento no encontrado');
    }
    return {
      ruta: path.join(this.storageDir(), document.rutaArchivo),
      nombre: document.nombreArchivo,
    };
  }

  /**
   * Complete fields + documents according to the role — the only place that
   * decides whether a dossier is ready for the owner to approve. It does
   * not approve by itself (that is done by whoever invokes it, see
   * InvitationsService/UsersController), it only answers yes/no and why.
   */
  async verifyRoleComplete(
    userId: string,
    role: UserRole,
    now = new Date(),
  ): Promise<{ completo: boolean; faltantes: string[] }> {
    const dossier = await this.getOrCreateForUser(userId);
    const requiredFields = REQUIRED_FIELDS_BY_ROLE[role];
    const missing: string[] = requiredFields.filter((field) => !dossier[field]);

    if (ROLES_WITH_DOCUMENTS.includes(role)) {
      for (const type of REQUIRED_DOCUMENTS) {
        const document = dossier.DocumentoLegajo.find((d) => d.tipo === type);
        if (!document) {
          missing.push(`documento:${type}`);
        } else if (new Date(document.vencimiento) < now) {
          // D-ORG-02 A: an expired document does not count to approve; it has to be renewed.
          missing.push(`documento:${type}:vencido`);
        }
      }
    }

    return { completo: missing.length === 0, faltantes: missing };
  }

  /**
   * Same criterion as verifyRoleComplete() but for wholesale Cliente —
   * without documents, only fiscal fields (see the dossier-by-role table in
   * spec-login-roles.md).
   */
  async verifyCustomerComplete(
    customerId: string,
  ): Promise<{ completo: boolean; faltantes: string[] }> {
    const dossier = await this.getOrCreateForCustomer(customerId);
    const requiredFields: (keyof UpdateDossierDto)[] = ['cuit', 'razonSocial', 'condicionIva'];
    const missing = requiredFields.filter((field) => !dossier[field]);
    return { completo: missing.length === 0, faltantes: missing };
  }
}

/** What a dossier document is, read from its first bytes: PDF, JPG or PNG; anything else, null. */
export function dossierFileKind(buffer: Buffer): 'pdf' | 'jpg' | 'png' | null {
  if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-') return 'pdf';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  return null;
}
