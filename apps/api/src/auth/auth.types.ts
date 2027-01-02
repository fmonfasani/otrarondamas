/**
 * Payload embedded in the JWT issued by /auth/login.
 * `permisos` remains for backwards compatibility with existing clients,
 * but it is not an authorization source of truth: PermissionsGuard reads the
 * current role from the database on each request (role matrix, #161).
 * Other claims such as dossier status may remain stale until the next login;
 * their enforcement and revocation semantics are tracked separately.
 */
// RF-17 (docs/spec-login-roles.md): same values as the Prisma enum
// UserRole — repeated here instead of importing @prisma/client so as
// not to tie auth.types.ts (also consumed outside the request context)
// to the Prisma client generation.
export type UserRole = 'OWNER' | 'ADMIN' | 'VENDEDOR' | 'GESTOR_DE_STOCK' | 'REPARTIDOR';
export type DossierStatus = 'PENDIENTE' | 'APROBADO' | 'RECHAZADO';

export interface EmpresaInJwt {
  id: string;
  nombre: string;
  role: string;
}

export interface JwtPayload {
  sub: string; // Usuario.id or Cliente.id depending on `type`
  // OR-B4-044: true when this session passed the second factor (or a remembered device).
  mfa?: boolean;
  email: string;
  nombre: string;
  // T-12 fase 5c (D1 §4.4): the session carries the business only as `businessId`.
  businessId: string;
  permisos: string[];
  // RF-17: they travel in the token for the same reason as `permisos` —
  // ApprovedDossierGuard needs `estadoLegajo` without querying the
  // database again on every protected request. Same limitation already
  // documented for `permisos`: if the owner approves a dossier, the
  // change is not reflected until that person logs in again.
  rol: UserRole;
  estadoLegajo: DossierStatus;
  // RF-17 customer: distinguishes whether the sub is a Usuario or a
  // Cliente — the same JWT_SECRET signs both so that two Passport
  // strategies are not needed; the guards read this field to know which
  // table to query.
  type: 'usuario' | 'cliente';
  // Only present when type === 'cliente'
  esMayorista?: boolean;
  // Multi-business: list of companies the user has access to
  empresas?: EmpresaInJwt[];
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  nombre: string;
  businessId: string;
  permisos: string[];
  rol: UserRole;
  estadoLegajo: DossierStatus;
  // RF-17 cliente
  type: 'usuario' | 'cliente';
  // OR-B4-044: the session passed the second factor.
  mfa?: boolean;
  esMayorista?: boolean;
  // Multi-business: list of companies the user has access to
  empresas?: EmpresaInJwt[];
}

/**
 * Shape of GET /auth/me — unlike AuthenticatedUser (which comes from
 * the JWT, without touching the database again on every protected
 * request), this one does query Prisma fresh: it includes profile data
 * (photo, company name) that makes no sense to embed in the signed
 * token because it can change without the user logging in again.
 */
export interface UserProfile extends AuthenticatedUser {
  empresaNombre: string;
  /** OR-B4-084: the stored role that decides for them; null with one of the fixed roles. */
  rolNegocio?: { id: string; nombre: string | null } | null;
  /** OR-B4-088 D-PRO-03: the profiles added to their role that count today. */
  perfiles?: ReadonlyArray<{ id: string; nombre: string; hasta: string | null }>;
  /** OR-B4-084: every canonical permission they hold, whatever gives it. Display only. */
  permisosRol?: readonly string[];
  /** ADR-IDN-014: the account lives in the internal Wapsell business (platform administration). */
  empresaInterna?: boolean;
  fotoUrl: string | null;
  /** Profile photo (Owner, 2026-12-11): version of the stored copy, or null. */
  foto?: string | null;
  /** OR-B4-065: Wapsell suspended the business's store, and why; null when it did not. */
  suspension?: { desde: string; motivo: string } | null;
  /**
   * OR-B4-074: the Wapsell plan is unpaid — `pausada` once the store paused, otherwise the date it
   * will (`pausaEl`). Null while it is paid or there is no subscription.
   */
  planImpago?: {
    motivo: 'SIN_TARJETA' | 'MORA' | 'BAJA';
    pausada: boolean;
    pausaEl: string | null;
    /** Nothing but «Tu plan» until the card (a new Business, OR-B4-075). */
    bloquea: boolean;
  } | null;
  metodoLogin: 'google' | 'password';
  createdAt: string;
  // Multi-business: list of companies the user has access to (fresh from DB)
  empresasDetail?: Array<{
    id: string;
    nombre: string;
    role: string;
    createdAt: string;
  }>;
}
