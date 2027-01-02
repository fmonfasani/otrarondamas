import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma, type Autorizacion } from '@prisma/client';
import {
  hasCanonicalPermission,
  holderOf,
  type Permission,
} from '../authorization/canonical-permissions';
import { AuthService } from '../auth/auth.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { RequestAuthorizationDto } from './dto/request-authorization.dto';

/**
 * D-06 of the SDD: 'centralized authorization mechanism for restricted
 * operations, recording who authorized, when, for which operation and
 * with what result'. Explicit SDD restrictions: do not store PINs in
 * plain text (does not apply here — owner login was chosen, not a PIN,
 * see docs/scaffolding-notas.md); no agent or automatic process can
 * authorize itself.
 *
 * Chosen mechanism (owner's decision, not invented): login of the
 * authorizer (email+password) at the moment of the block, reusing
 * AuthService.verifyCredentials() — no new PIN to manage, rotate or
 * reset. Who can authorize: anyone who has been assigned the permission
 * that operation already requires (see REQUIRED_PERMISSION_BY_OPERATION),
 * not a hardcoded 'owner' account nor a new 'authorize.exceptions'
 * permission.
 */

// Closed operation -> permission mapping that the AUTHORIZER must have.
// Do not trust the caller to declare the permission: if an operation is
// added here tomorrow without its corresponding entry, TypeScript warns
// (exhaustive Record<..., string> over AUTHORIZABLE_OPERATIONS).
import { AUTHORIZABLE_OPERATIONS } from './dto/request-authorization.dto';

const REQUIRED_PERMISSION_BY_OPERATION: Record<
  (typeof AUTHORIZABLE_OPERATIONS)[number],
  Permission
> = {
  // RF-09/INV-08: closing the cash register with a cash count that exceeded
  // the difference threshold. D-CASH-03 (Owner, 2026-12-15): authorized by
  // CASH_ADJUST («Corregir diferencias de caja») — Owner, Admin and the
  // Encargado de local template — no longer by caja.gastos, which every
  // seller holds.
  'caja.cierreConDiferencia': 'CASH_ADJUST',
  // D-SAL-06 (Owner, 2026-12-16): a manual discount over the business's cap is authorized by
  // SALES_ADJUST — Owner, Admin and the Encargado de local template.
  'ventas.descuentoSobreTope': 'SALES_ADJUST',
};

/** The one call `record` needs; a company-scoped client or a transaction both fit. */
interface AuthorizationWriter {
  autorizacion: {
    create(args: { data: Prisma.AutorizacionUncheckedCreateInput }): Promise<Autorizacion>;
  };
}

@Injectable()
export class AuthorizationsService {
  constructor(
    private readonly authService: AuthService,
    private readonly prismaFactory: CompanyScopedPrismaService,
  ) {}

  /**
   * `solicitanteId` is the session user who is ASKING for the authorization
   * (e.g. the seller closing the cash register) — never the credentials in
   * the dto itself, which belong to whoever GRANTS it. If they coincide, it
   * is self-authorization and D-06 explicitly forbids it.
   */
  async authorize(companyId: string, dto: RequestAuthorizationDto, requesterId: string) {
    const authorizer = await this.verifyAuthorizer(companyId, dto, [requesterId]);
    return this.record(this.prismaFactory.forCompany(companyId), companyId, authorizer.id, dto);
  }

  /**
   * Checks the credentials and that whoever they belong to may authorize the operation:
   * same company, the permission the operation requires, and none of `excludedUserIds`
   * (the requester, and for a cash count whoever counted — D-06, D-CASH-03).
   */
  async verifyAuthorizer(
    companyId: string,
    dto: Pick<RequestAuthorizationDto, 'operacion' | 'email' | 'password'>,
    excludedUserIds: readonly string[],
  ) {
    const authorizer = await this.authService.verifyCredentials(dto.email, dto.password);

    if (excludedUserIds.includes(authorizer.id)) {
      throw new ForbiddenException(
        'No podés autorizar tu propia operación (D-06: ningún usuario puede autorizarse a sí mismo).',
      );
    }

    if (authorizer.businessId !== companyId) {
      // The credentials were valid, but belong to a user of ANOTHER company —
      // a working login is not enough, it must be someone from the same company
      // as the operation being authorized.
      throw new ForbiddenException('El autorizador debe pertenecer a la misma empresa.');
    }

    const requiredPermission = REQUIRED_PERMISSION_BY_OPERATION[dto.operacion];
    if (!hasCanonicalPermission(holderOf(authorizer), requiredPermission)) {
      throw new ForbiddenException(
        `El usuario autorizador no tiene el permiso requerido ('${requiredPermission}') para autorizar '${dto.operacion}'.`,
      );
    }
    return authorizer;
  }

  /** Stores the Autorizacion; pass the caller's transaction so it commits with what it authorizes. */
  async record(
    db: AuthorizationWriter,
    companyId: string,
    authorizerId: string,
    dto: Pick<RequestAuthorizationDto, 'operacion' | 'entidadAfectada' | 'entidadId' | 'motivo'>,
  ) {
    // Explicit Prisma.AutorizacionUncheckedCreateInput: same problem already
    // documented in catalog.controller.ts — without the annotation, through
    // the generic type returned by companyScopeExtension, TypeScript does not
    // resolve the Exact<XOR<...>> that Prisma requires.
    const data: Prisma.AutorizacionUncheckedCreateInput = {
      businessId: companyId,
      autorizadorId: authorizerId,
      operacion: dto.operacion,
      entidadAfectada: dto.entidadAfectada,
      entidadId: dto.entidadId,
      motivo: dto.motivo,
    };
    return db.autorizacion.create({ data });
  }
}
