import {
  WITH_STORED_ROLE,
  holderOf,
  permissionsOf,
  profilesInForce,
} from '../authorization/canonical-permissions';
import {
  Optional,
  Body,
  Controller,
  Delete,
  Put,
  UploadedFile,
  UseInterceptors,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import 'multer';
import { PHOTO_MAX_BYTES } from '../catalog/product-photos';
import { sendPhoto } from '../catalog/product-photos.service';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { AuthGoogleService } from './auth.google.service';
import { MembershipService } from '../membership/membership.service';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { PasswordResetService } from './password-reset.service';
import { AccountService } from './account.service';
import { MfaPolicyService } from './mfa/mfa-policy.service';
import { MfaService } from './mfa/mfa.service';
import { SignupService } from './signup.service';
import {
  STORE_GOOGLE_COOKIE,
  StoreGoogleService,
  businessAppUrl,
  webAppUrl,
  type StoreGoogleTarget,
} from './store-google.service';
import { AuthCustomerService } from './auth.customer.service';
import { CompradorService } from './comprador/comprador.service';
import { GoogleAccountNotFound, TeamAccountRemoved } from './auth.google.service';
import { ChangePasswordDto, UpdateProfileDto } from './dto/account.dto';
import { Public } from './decorators/public.decorator';
import { LIMITS, RateLimit } from '../common/rate-limit/rate-limit';
import { CurrentUser } from './decorators/current-user.decorator';
import { AuthenticatedUser, UserProfile } from './auth.types';
import { GoogleProfile } from './google.strategy';
import {
  CanonicalPermission,
  AUTHENTICATED,
} from '../authorization/canonical-permission.decorator';
import { separatedSites } from '../common/web-sites';
import { owesPlan, planNotice } from '../suscripcion/suscripcion-rules';
import {
  CURRENT_GRANT,
  ENDED_ORDER,
  ENDED_WHERE,
  PAYING_WHERE,
} from '../suscripcion/suscripcion.service';
import type { PlanWapsell } from '@prisma/client';

const googleLogger = new Logger('GoogleSignIn');

/**
 * Why a Google sign-in failed, for the team: the flow and the error, never the person's email,
 * name or token (those stay out of the logs).
 */
function logGoogleFailure(flow: string, error: unknown) {
  const reason =
    error instanceof Error ? `${error.constructor.name}: ${error.message}` : 'error desconocido';
  googleLogger.warn(JSON.stringify({ event: 'google.signin.failed', flow, reason }));
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly authGoogleService: AuthGoogleService,
    private readonly membershipService: MembershipService,
    private readonly prisma: PrismaService,
    private readonly passwordReset: PasswordResetService,
    private readonly account: AccountService,
    @Optional() private readonly mfaPolicy?: MfaPolicyService,
    @Optional() private readonly mfa?: MfaService,
    @Optional() private readonly signup?: SignupService,
    @Optional() private readonly storeGoogle?: StoreGoogleService,
    @Optional() private readonly customers?: AuthCustomerService,
    @Optional() private readonly buyers?: CompradorService,
  ) {}

  /** D-IAM-01: 8 attempts per account every 5 minutes; then 429 with Retry-After. */
  @Public()
  @RateLimit(LIMITS.staffSignIn)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto.email, dto.password, dto.dispositivo);
  }

  /**
   * Figma "Recuperar contraseña": sends a single-use link by email. Always answers the
   * same, so it does not reveal whether an account exists.
   */
  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.passwordReset.requestReset(dto.email, new Date(), dto.app);
    return { ok: true };
  }

  /** Figma "Nueva contraseña": consumes the link and sets the new password. */
  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.passwordReset.resetPassword(dto.token, dto.password);
    return { ok: true };
  }

  // Validate JWT without fetching full user data
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Post('validate')
  @HttpCode(HttpStatus.OK)
  validate(@CurrentUser() user: AuthenticatedUser) {
    return { valid: true, userId: user.id };
  }

  // Unlike the rest of /auth, it queries the DB on every call (not only
  // what already comes in the JWT) — the profile module needs data that
  // can change without a re-login (photo, company name) and that makes
  // no sense to embed in the signed token.
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserProfile> {
    const userRecord = await this.prisma.usuario.findUnique({
      where: { id: user.id },
      include: {
        Empresa: true,
        UsuarioPermiso: {
          include: { Permiso: { select: { nombre: true } } },
        },
        RolNegocio: WITH_STORED_ROLE.RolNegocio,
        Perfiles: WITH_STORED_ROLE.Perfiles,
      },
    });
    if (!userRecord) {
      // The JWT is still valid but the user no longer exists in the database
      // (deleted between login and this request) — rare case, but we must
      // not assume CurrentUser() always has a live record behind it.
      throw new NotFoundException('Usuario no encontrado');
    }

    return {
      id: userRecord.id,
      email: userRecord.email,
      nombre: userRecord.nombre,
      businessId: userRecord.businessId,
      empresaNombre: userRecord.Empresa.nombre,
      empresaInterna: userRecord.Empresa.interno,
      permisos: userRecord.UsuarioPermiso.map((assignment) => assignment.Permiso.nombre),
      fotoUrl: userRecord.fotoUrl,
      metodoLogin: userRecord.googleId ? 'google' : 'password',
      createdAt: userRecord.createdAt.toISOString(),
      // Fresh from the database, not from the JWT — GET /auth/me exists
      // precisely to reflect changes without waiting for a new login (see
      // the JwtPayload class comment about this limitation).
      rol: userRecord.rol,
      // OR-B4-084: the stored role that decides for them, if any, and what they can do.
      rolNegocio: userRecord.rolNegocioId
        ? { id: userRecord.rolNegocioId, nombre: userRecord.RolNegocio?.nombre ?? null }
        : null,
      // OR-B4-088 D-PRO-03: the profiles added to it that count today.
      perfiles: profilesInForce(userRecord).map((p) => ({
        id: p.id,
        nombre: p.Rol.nombre,
        hasta: p.hasta?.toISOString() ?? null,
      })),
      permisosRol: permissionsOf(holderOf(userRecord)),
      estadoLegajo: userRecord.estadoLegajo,
      type: 'usuario' as const,
      // Profile photo (Owner, 2026-12-11): the version of the stored copy, or null.
      foto: await this.account.photoVersionOf(userRecord.id),
      suspension: userRecord.Empresa.suspendidaAt && {
        desde: userRecord.Empresa.suspendidaAt.toISOString(),
        motivo: userRecord.Empresa.suspensionMotivo ?? '',
      },
      planImpago: await this.unpaidPlan(userRecord.businessId, userRecord.Empresa),
    };
  }

  /**
   * OR-B4-074/075: what the Wapsell plan's payment means for the store, for the panel: no card yet
   * (the panel only opens «Tu plan»), a debit unpaid, or an ended one. Null when nothing is due.
   */
  private async unpaidPlan(
    businessId: string,
    empresa: { cobroPlanDesde: Date | null; pausadaPorPagoAt: Date | null; plan: PlanWapsell },
  ) {
    const dates = { estado: true, enMoraDesde: true, pagadoHasta: true } as const;
    const [paying, ended, grant, grants] = await Promise.all([
      this.prisma.suscripcionWapsell.findFirst({
        where: { businessId, ...PAYING_WHERE },
        select: dates,
      }),
      this.prisma.suscripcionWapsell.findFirst({
        where: { businessId, ...ENDED_WHERE },
        orderBy: ENDED_ORDER,
        select: dates,
      }),
      // OR-B4-076: Wapsell's share of the plan.
      this.prisma.gratificacionPlan.findFirst({
        where: { businessId, ...CURRENT_GRANT },
        select: { porcentaje: true },
      }),
      this.prisma.gratificacionPlan.count({ where: { businessId } }),
    ]);
    const owes = owesPlan(empresa.plan, grant?.porcentaje ?? 0);
    const notice = planNotice(
      {
        cobroPlanDesde: empresa.cobroPlanDesde,
        pausadaPorPagoAt: empresa.pausadaPorPagoAt,
        owes,
        paying,
        ended,
      },
      new Date(),
    );
    return (
      notice && {
        motivo: notice.motivo,
        pausada: notice.pausada,
        pausaEl: notice.pausaEl?.toISOString() ?? null,
        // OR-B4-075: only a new Business with no card yet has nothing but «Tu plan».
        bloquea:
          notice.motivo === 'SIN_TARJETA' && notice.pausada && grants === 0 && ended === null,
      }
    );
  }

  /** Mi perfil — your photo (the stored copy), for the panel. */
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Get('me/foto')
  async myPhoto(@CurrentUser() user: AuthenticatedUser, @Res() res: Response) {
    sendPhoto(res, await this.account.photoFile(user.id), 'private');
  }

  /** Mi perfil — upload your own photo (JPG, PNG or WebP, up to 5 MB). Google won't replace it. */
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Put('me/foto')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: PHOTO_MAX_BYTES + 1024 * 1024, files: 1 } }),
  )
  uploadMyPhoto(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file: Express.Multer.File) {
    return this.account.uploadPhoto(user.id, file);
  }

  /** Mi perfil — remove your photo (initials are shown; Google won't put one back). */
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Delete('me/foto')
  removeMyPhoto(@CurrentUser() user: AuthenticatedUser) {
    return this.account.removePhoto(user.id);
  }

  /** Mi perfil — change your own name. */
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Patch('me')
  updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateProfileDto) {
    return this.account.updateProfile(user.id, dto.nombre);
  }

  /** Mi perfil — change your password, confirming the current one. */
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto) {
    return this.account.changePassword(user.id, dto.actual, dto.nueva);
  }

  // S-V1-01: memberships of the authenticated user (read-only). Uses the
  // session's Usuario.id to resolve the canonical User through the
  // explicit link created by the backfill; without a link it returns an
  // empty list (account not yet migrated). Does not touch login, JWT,
  // /auth/me or permissions.
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Get('memberships')
  async memberships(@CurrentUser() user: AuthenticatedUser) {
    const canonical = await this.membershipService.findUserByLegacyUserId(user.id);
    if (!canonical) return [];
    return this.membershipService.getMembershipsForUser(canonical.id);
  }

  // Multi-business: switch to a different business
  @ApiBearerAuth()
  @CanonicalPermission(AUTHENTICATED)
  @Post('switch-business/:businessId')
  @HttpCode(HttpStatus.OK)
  async switchBusiness(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
  ) {
    return this.authService.switchBusiness(user.id, businessId, user.mfa === true);
  }

  // Triggers the redirect to the Google consent screen. AuthGuard('google')
  // does all the work: there is no handler of its own to run, Passport
  // intercepts the request before it gets here.
  @Public()
  @UseGuards(AuthGuard('google'))
  @Get('google')
  @ApiExcludeEndpoint() // not a JSON endpoint, makes no sense in Swagge
  googleLogin() {}

  // Google redirects here after consent, with the code already exchanged
  // by Passport (GoogleStrategy.validate has already run). It does not
  // return JSON: this is a browser navigation, not a frontend fetch, so
  // the only way to hand over the token is a redirect with the token in
  // the URL. FRONTEND_URL must never point to an uncontrolled domain — if
  // an attacker managed to change that env var they would get the token
  // of anyone logging in at that moment, hence it is not derived from a
  // request header (Origin/Referer can be forged).
  @Public()
  @UseGuards(AuthGuard('google'))
  @Get('google/callback')
  @ApiExcludeEndpoint()
  async googleCallback(
    @Req()
    req: { user: GoogleProfile; query: Record<string, unknown>; headers: { cookie?: string } },
    @Res() res: Response,
  ) {
    const back = (path: string, params: Record<string, string>) =>
      res.redirect(webAppUrl(path, params));
    // SSD-IAM-003: the team's sign-in comes back to Wapsell Negocios' site.
    const team = (path: string, params: Record<string, string>) =>
      res.redirect(businessAppUrl(path, params));
    // ADR-IDN-007/008: the store, the universal buyer and «Vendé en Wapsell» share this callback
    // and carry a signed `state` (the plain staff sign-in never sends one). Only the browser that
    // started the flow gets in.
    if (this.storeGoogle?.isStoreState(req.query.state)) {
      res.clearCookie(STORE_GOOGLE_COOKIE, { path: '/auth' });
      const target = await this.storeGoogle.read(req.query.state, req.headers.cookie);
      await this.finishGoogleFlow(target, req.user, back, team);
      return;
    }
    await this.staffGoogle(req.user, back, false, team);
  }

  /** The store, buyer and «Vendé en Wapsell» flows named by a valid Google state. */
  private async finishGoogleFlow(
    target: StoreGoogleTarget | null,
    profile: GoogleProfile,
    back: (path: string, params: Record<string, string>) => void,
    team: (path: string, params: Record<string, string>) => void,
  ) {
    if (target?.kind === 'store' && this.customers) {
      const store = `/tienda/${encodeURIComponent(target.slug)}/cuenta`;
      try {
        const session = await this.customers.loginWithGoogleInBusiness(target.businessId, profile);
        back(`${store}/google`, {
          token: session.accessToken,
          web: target.web,
          ...(target.volver ? { volver: target.volver } : {}),
        });
      } catch (error) {
        logGoogleFailure('tienda', error);
        back(store, { error: 'google' });
      }
      return;
    }
    if (target?.kind === 'buyer' && this.buyers) {
      try {
        const session = await this.buyers.loginWithGoogle(profile);
        back('/registro/google', { token: session.accessToken, web: target.web });
      } catch (error) {
        logGoogleFailure('comprador', error);
        back('/registro', { error: 'google' });
      }
      return;
    }
    if (target?.kind === 'vender') {
      await this.staffGoogle(profile, back, true, team);
      return;
    }
    logGoogleFailure('estado', new Error('El inicio con Google no es de este navegador o venció.'));
    back('/es/auth/login', { error: 'google' });
  }

  /**
   * Google for a staff account. Without one: from «Vendé en Wapsell» the Google identity may
   * register a Business (OR-B4-045); from the Wapsell entry it continues as a buyer
   * (ADR-IDN-008), which signs in or creates the universal buyer account. Whoever was removed
   * from their team (OR-B4-060) also continues as a buyer: leaving a job does not close Wapsell.
   */
  private async staffGoogle(
    profile: GoogleProfile,
    back: (path: string, params: Record<string, string>) => void,
    fromSell: boolean,
    team: (path: string, params: Record<string, string>) => void = back,
  ) {
    try {
      const session = await this.authGoogleService.loginWithGoogle(profile);
      // OR-B4-044: Google is only the first factor. An account that needs a second one gets the
      // 10-minute ticket (it only allows the second step), never a session.
      const usuarioId = session.usuario.id;
      if (this.mfa && (await this.mfaPolicy?.requiresMfa(usuarioId))) {
        const step = (await this.mfa.isActive(usuarioId)) ? 'verificar' : 'activar';
        team('/auth/google/callback', { mfa: step, ticket: await this.mfa.issueTicket(usuarioId) });
        return;
      }
      team('/auth/google/callback', { token: session.accessToken });
    } catch (error) {
      await this.staffGoogleRefused(error, back, fromSell, team);
    }
  }

  /** The Google account opened no work session: where the person goes instead. */
  private async staffGoogleRefused(
    error: unknown,
    back: (path: string, params: Record<string, string>) => void,
    fromSell: boolean,
    team: (path: string, params: Record<string, string>) => void,
  ) {
    const removed = error instanceof TeamAccountRemoved;
    const notFound = error instanceof GoogleAccountNotFound;
    if (notFound && fromSell && this.signup) {
      team('/vender', { google: await this.signup.signupTicket(error.profile) });
      return;
    }
    if (!fromSell && (notFound || removed)) {
      // SSD-IAM-003 (BR-IAM3-005): once Wapsell Negocios has its own site, the team's Google never
      // goes on as a buyer; the person is told where buying signs in (or that they were removed).
      if (separatedSites()) {
        team('/es/auth/login', { error: removed ? 'baja' : 'cliente' });
        return;
      }
      if (this.buyers) {
        // The buyer flow binds the browser before any buyer session is handed over.
        back('/registro/google', {});
        return;
      }
    }
    // The exact reason is not leaked to the browser (same criterion as password login), but it
    // is logged for the team. Someone removed is told so: trying again would never work.
    logGoogleFailure(fromSell ? 'vender' : 'personal', error);
    team('/es/auth/login', { error: removed ? 'baja' : 'google' });
  }
}
