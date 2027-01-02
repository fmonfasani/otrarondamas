/** Shapes of /memberships and /invitaciones, and the pure helpers of the Equipo screen. */

export type TeamMember = {
  membershipId: string;
  userId: string;
  usuarioId: string | null;
  nombre: string;
  email: string;
  role: string;
  /** OR-B4-084: the stored role that decides for them; null with a fixed one. */
  rolNegocio?: { id: string; nombre: string | null } | null;
  /** OR-B4-088: the profiles added to that role; the permissions add up. */
  perfiles?: AddedProfile[];
  /** What is worth a second look in what they can do; only sent to the Owner. */
  riesgos?: string[];
  status: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' | string;
  estadoLegajo: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | string | null;
  since: string;
  /** OR-B4-060: when the person was removed from the team (status INACTIVE). */
  bajaAt?: string | null;
  /** OR-B4-060 C2: this Administrador may assign lesser roles (the Owner turned it on). */
  asignaRoles?: boolean;
  /** OR-B4-060: why the dossier was sent back; only sent to whoever approves dossiers. */
  rechazoMotivo?: string | null;
  isViewer: boolean;
  /** OR-B4-059: only sent to whoever approves dossiers. */
  identidad?: IdentityCheck | null;
};

/** A profile someone holds besides their main role, until `hasta` if it has an end. */
export type AddedProfile = { id: string; rolId: string; codigo: string; nombre: string; hasta: string | null };

/** OR-B4-059 — the dossier's DNI checked with ARCA (padrón A13). */
export type IdentityCheck = {
  estado: string | null;
  motivo: string | null;
  nombreArca: string | null;
  cuil: string | null;
};

/** It warns and never blocks the approval (rule D2): the Owner decides. */
export function identityInfo(state: string | null | undefined) {
  if (state === 'VERIFICADA') return { label: 'Identidad verificada', tone: 'success' } as const;
  if (state === 'NO_COINCIDE') return { label: 'Identidad: no coincide', tone: 'warning' } as const;
  if (state === 'NO_ENCONTRADA')
    return { label: 'DNI no encontrado en ARCA', tone: 'warning' } as const;
  if (state === 'PENDIENTE') return { label: 'Verificando identidad', tone: 'muted' } as const;
  return null;
}

/** D4: shown next to the DNI; saving it is the consent. */
export const IDENTITY_CONSENT =
  'Al guardar tu DNI, Wapsell lo verifica con ARCA para confirmar tu identidad. Solo se guarda tu nombre según ARCA y el resultado.';

/** «20-40987654-3» for an 11-digit CUIL. */
export const formatCuil = (cuil: string | null) =>
  cuil && /^\d{11}$/.test(cuil)
    ? `${cuil.slice(0, 2)}-${cuil.slice(2, 10)}-${cuil.slice(10)}`
    : cuil;

export type Invitation = {
  id: string;
  email: string;
  /** null on a wholesale customer invitation (OR-B4-080). */
  rol: string | null;
  /** OR-B4-084: the stored role it gives, if any. */
  RolNegocio?: { id: string; nombre: string } | null;
  mayorista?: boolean;
  expiraEn: string;
  usadaEn: string | null;
  createdAt: string;
};

/** Roles an Owner/Admin can invite (API INVITABLE_ROLES), with what each one can do. */
export const INVITABLE_ROLES = [
  {
    value: 'VENDEDOR',
    label: 'Vendedor',
    help: 'Vende, atiende mensajes y clientes, confirma pedidos y abre/cierra caja.',
  },
  {
    value: 'GESTOR_DE_STOCK',
    label: 'Gestor de stock',
    help: 'Carga productos (sin precios), compras, recepciones y ajustes de stock.',
  },
  {
    value: 'REPARTIDOR',
    label: 'Repartidor',
    help: 'Solo lleva los envíos que le asignan: ve la dirección, comparte su ubicación y entrega con el código del cliente.',
  },
  {
    value: 'ADMIN',
    label: 'Administrador',
    help: 'Todo, menos la marca y la cuenta de cobro. Puede invitar y suspender.',
  },
] as const;

export const ROLE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor',
  ASISTENTE_LOCAL: 'Vendedor',
  GESTOR_DE_STOCK: 'Gestor de stock',
  REPARTIDOR: 'Repartidor',
};

/** One choice of role in the forms: a fixed role by name, or `rol:<id>` for a stored one. */
export type RoleOption = {
  value: string;
  label: string;
  help: string;
  /** OR-B4-087: the area a ready-made profile belongs to; the choices are grouped by it. */
  familia?: string;
};

/** A role stored for the Business that the viewer may give (GET /memberships/roles-asignables). */
export type StoredRole = {
  /** null for a ready-made profile the Business has not used yet: it is given by its code. */
  id: string | null;
  codigo: string;
  nombre: string;
  descripcion?: string | null;
  familia?: string | null;
  permisos: string[];
};

const STORED = 'rol:';
const PROFILE = 'perfil:';
const STORED_HELP: Record<string, string> = {
  ENCARGADO_LOCAL:
    'Para quien está a cargo del local: vende, atiende y además resuelve cancelaciones, devoluciones y diferencias de caja.',
  CAJERO: 'Para la caja: vender en el mostrador, cobrar, y abrir y cerrar la caja.',
  GERENTE_COMPRAS: 'Para comprar: compras, proveedores, stock y reportes.',
};

/** OR-B4-084: the stored roles as choices, after the fixed ones. */
export function storedRoleOptions(roles: readonly StoredRole[]): RoleOption[] {
  return roles.map((r) => ({
    value: r.id ? `${STORED}${r.id}` : `${PROFILE}${r.codigo}`,
    label: r.nombre,
    help:
      STORED_HELP[r.codigo] ??
      (r.descripcion || `Rol a medida de tu negocio, con ${r.permisos.length} permisos.`),
    ...(r.familia ? { familia: r.familia } : {}),
  }));
}

/** The choices to show in a select: first the plain ones, then the profiles by area. */
export function roleGroups(options: readonly RoleOption[]) {
  const families = [...new Set(options.flatMap((o) => (o.familia ? [o.familia] : [])))];
  return {
    plain: options.filter((o) => !o.familia),
    groups: families.map((familia) => ({
      familia,
      options: options.filter((o) => o.familia === familia),
    })),
  };
}

/** The choice as the API takes it; null when it is none (the API checks the rest). */
export function roleChoice(
  value: string,
): { rol: string } | { rolNegocioId: string } | { perfil: string } | null {
  if (value.startsWith(PROFILE) && value.length > PROFILE.length)
    return { perfil: value.slice(PROFILE.length) };
  if (value.startsWith(STORED) && value.length > STORED.length) return { rolNegocioId: value.slice(STORED.length) };
  return INVITABLE_ROLES.some((r) => r.value === value) ? { rol: value } : null;
}

/** The choice that is today's role of a person. */
export const currentChoice = (member: TeamMember) => (member.rolNegocio ? `${STORED}${member.rolNegocio.id}` : member.role);

export const memberRoleLabel = (member: TeamMember) =>
  member.rolNegocio ? (member.rolNegocio.nombre ?? 'Rol del negocio') : (ROLE_LABELS[member.role] ?? member.role);

/** The day an added profile ends, as the business writes it. */
export const profileEnd = (profile: Pick<AddedProfile, 'hasta'>) =>
  profile.hasta
    ? new Date(profile.hasta).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires', day: 'numeric', month: 'numeric', year: 'numeric' })
    : null;

/** D-PRO-04: what the Owner should know about what this person can do together; null when nothing. */
export function riskNote(member: TeamMember): string | null {
  if (!member.riesgos?.length) return null;
  if (member.role === 'ADMIN' && !member.rolNegocio) return 'Para tener en cuenta: puede hacer casi todo, incluso aprobar lo que hizo.';
  return `Para tener en cuenta: ${member.riesgos.join('; también ')}.`;
}

/** Whether the viewer may add profiles to this person (API rules mirrored): the Administrador already has it all. */
export function profileOptionsFor(
  member: TeamMember,
  viewerRole: string | null,
  viewerAssigns: boolean,
  stored: readonly RoleOption[],
): RoleOption[] {
  if (member.status !== 'ACTIVE' || (member.role === 'ADMIN' && !member.rolNegocio)) return [];
  const fixed = roleOptionsFor(member, viewerRole, viewerAssigns);
  if (fixed.length === 0) return [];
  const held = new Set([
    currentChoice(member),
    ...(member.perfiles ?? []).flatMap((p) => [`${STORED}${p.rolId}`, p.codigo]),
  ]);
  return [...fixed.filter((r) => r.value !== 'ADMIN'), ...stored].filter((r) => !held.has(r.value));
}

export const STATUS_INFO: Record<string, { label: string; tone: string }> = {
  ACTIVE: { label: 'Activo', tone: 'success' },
  SUSPENDED: { label: 'Suspendido', tone: 'warning' },
  INACTIVE: { label: 'Dado de baja', tone: 'muted' },
};

/** Dossier state (RF-17): a pending person can sign in but not operate. */
export function dossierInfo(state: string | null) {
  if (state === 'PENDIENTE') return { label: 'Legajo pendiente', tone: 'warning' };
  if (state === 'APROBADO') return { label: 'Legajo aprobado', tone: 'success' };
  if (state === 'RECHAZADO') return { label: 'Legajo rechazado', tone: 'danger' };
  return { label: 'Sin legajo', tone: 'muted' };
}

const MISSING: Record<string, string> = {
  dni: 'DNI',
  telefono: 'teléfono',
  direccion: 'dirección',
  cuit: 'CUIT',
  razonSocial: 'razón social',
  condicionIva: 'condición frente al IVA',
  vehiculoDatos: 'datos del vehículo',
  licenciaConducir: 'licencia de conducir',
  'documento:ANTECEDENTES_PENALES': 'certificado de antecedentes penales',
  'documento:CONSTANCIA_CUIL': 'constancia de CUIL',
  // D-ORG-02 A: an expired document has to be renewed before approving.
  'documento:ANTECEDENTES_PENALES:vencido': 'certificado de antecedentes penales nuevo (el anterior venció)',
  'documento:CONSTANCIA_CUIL:vencido': 'constancia de CUIL nueva (la anterior venció)',
};

/** "Le falta: DNI, teléfono y constancia de CUIL." from the API's `faltantes`. */
export function missingSentence(missing: string[]): string {
  const words = missing.map((m) => MISSING[m] ?? m);
  if (words.length === 0) return '';
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} y ${words.at(-1)}`;
  return `Todavía no se puede aprobar. Le falta cargar: ${list}.`;
}

/** What the invitation gives: a team role, or a wholesale customer account (OR-B4-080). */
export function invitationRoleLabel(invitation: Pick<Invitation, 'rol' | 'mayorista' | 'RolNegocio'>) {
  if (invitation.mayorista || !invitation.rol) return 'Cliente mayorista';
  return invitation.RolNegocio?.nombre ?? ROLE_LABELS[invitation.rol] ?? invitation.rol;
}

export function invitationState(invitation: Invitation, now = new Date()) {
  if (invitation.usadaEn) return { label: 'Aceptada', tone: 'success' };
  if (new Date(invitation.expiraEn) <= now) return { label: 'Vencida', tone: 'muted' };
  return { label: 'Pendiente', tone: 'warning' };
}

/** Whether the viewer can suspend/reactivate this person (API rules mirrored). */
export function canChangeStatus(member: TeamMember, viewerRole: string | null) {
  if (member.isViewer) return false;
  if (member.role === 'OWNER') return viewerRole === 'OWNER';
  return true;
}

/**
 * The roles the viewer can give this person (API rules mirrored, OR-B4-060): never your own
 * role, never an Owner's, never the Owner role, and only the Owner gives or takes Admin.
 * Empty when the role cannot be changed.
 */
export function roleOptionsFor(
  member: TeamMember,
  viewerRole: string | null,
  viewerAssigns = false,
) {
  if (member.isViewer || member.role === 'OWNER') return [];
  if (member.role === 'ADMIN' && viewerRole !== 'OWNER') return [];
  return grantableRoles(viewerRole, viewerAssigns);
}

/**
 * OR-B4-060 C2 (Owner 2026-12-03), the API's rule mirrored: the Owner gives any of today's roles;
 * an Administrador only when the Owner let them, and only lesser roles; nobody else.
 */
export function grantableRoles(viewerRole: string | null, viewerAssigns: boolean) {
  if (viewerRole === 'OWNER') return [...INVITABLE_ROLES];
  if (viewerRole === 'ADMIN' && viewerAssigns)
    return INVITABLE_ROLES.filter((r) => r.value !== 'ADMIN');
  return [];
}

/** Whether the viewer (the Owner) can turn «Puede asignar roles» on or off for this person. */
export function canDelegateRoles(member: TeamMember, viewerRole: string | null) {
  return viewerRole === 'OWNER' && member.role === 'ADMIN' && member.status === 'ACTIVE';
}

/** Who can receive a person's pending work: someone else with active access. */
export function handOverTargets(team: readonly TeamMember[], from: TeamMember) {
  return team.filter((m) => m.membershipId !== from.membershipId && m.status === 'ACTIVE');
}

/** What can be done with an invitation: resend it if unused, cancel it only while pending. */
export function invitationActions(invitation: Invitation, now = new Date()) {
  if (invitation.usadaEn) return { resend: false, cancel: false };
  return { resend: true, cancel: new Date(invitation.expiraEn) > now };
}

/**
 * Whether the viewer can remove this person for good (API rules mirrored, OR-B4-060): never
 * yourself, never an Owner, only the Owner removes an Admin, and not someone already removed.
 */
export function canRemove(member: TeamMember, viewerRole: string | null) {
  if (member.isViewer || member.role === 'OWNER' || member.status === 'INACTIVE') return false;
  if (viewerRole !== 'OWNER' && viewerRole !== 'ADMIN') return false;
  return member.role !== 'ADMIN' || viewerRole === 'OWNER';
}

/** People removed from the team go last; the rest keep their order. */
export function teamOrder(team: readonly TeamMember[]) {
  return [
    ...team.filter((m) => m.status !== 'INACTIVE'),
    ...team.filter((m) => m.status === 'INACTIVE'),
  ];
}

export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

/**
 * Where a staff member stands with their dossier (RF-17), for the panel notice:
 * - pending: they can sign in but not operate until the Owner approves it;
 * - relogin: approved, but the session was opened while pending (the API reads the state
 *   from the session token), so they need to sign in again;
 * - ok: nothing to say.
 */
export type DossierStanding = 'ok' | 'pending' | 'relogin';

export function dossierStanding(
  role: string,
  stored: string | null | undefined,
  inSession: string | null | undefined,
): DossierStanding {
  if (role === 'OWNER') return 'ok';
  if (stored === 'PENDIENTE') return 'pending';
  if (inSession === 'PENDIENTE') return 'relogin';
  return 'ok';
}

/** Documents RF-17 asks every staff member for (API DOSSIER_DOCUMENT_TYPES). */
export const DOCUMENT_TYPES = [
  { value: 'ANTECEDENTES_PENALES', label: 'Certificado de antecedentes penales' },
  { value: 'CONSTANCIA_CUIL', label: 'Constancia de CUIL' },
] as const;

/** The API refuses files over 10 MB. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export type DossierDocument = {
  id: string;
  tipo: string;
  nombreArchivo: string;
  vencimiento: string;
  createdAt: string;
};

type DossierField = {
  name: string;
  label: string;
  inputMode?: 'numeric' | 'tel' | 'text';
  autoComplete?: string;
};

/** The data the API requires from each role (REQUIRED_FIELDS_BY_ROLE). */
export function dossierFieldsFor(role: string): DossierField[] {
  if (role === 'OWNER') {
    return [
      { name: 'cuit', label: 'CUIT', inputMode: 'numeric' },
      { name: 'razonSocial', label: 'Razón social', autoComplete: 'organization' },
      { name: 'condicionIva', label: 'Condición frente al IVA' },
    ];
  }
  const staff: DossierField[] = [
    { name: 'dni', label: 'DNI', inputMode: 'numeric' },
    { name: 'telefono', label: 'Teléfono', inputMode: 'tel', autoComplete: 'tel' },
    { name: 'direccion', label: 'Dirección', autoComplete: 'street-address' },
  ];
  if (role !== 'REPARTIDOR') return staff;
  return [
    ...staff,
    { name: 'vehiculoDatos', label: 'Vehículo (tipo, marca y patente)' },
    { name: 'licenciaConducir', label: 'Licencia de conducir (clase y vencimiento)' },
  ];
}

/** State chip and next step of the person's own dossier. */
export function dossierProgress(state: string | null, missing: string[], reason?: string | null) {
  if (state === 'APROBADO') return { label: 'Legajo aprobado', tone: 'success', hint: '' };
  if (state === 'RECHAZADO') {
    // OR-B4-060: the Owner sent it back; saving a correction sends it again.
    return {
      label: 'Legajo rechazado',
      tone: 'danger',
      hint: `El Owner te pidió corregir esto: «${reason || 'sin motivo'}». Cuando lo corrijas y guardes, vuelve a revisión.`,
    };
  }
  if (missing.length > 0) {
    const sentence = missingSentence(missing).replace(
      'Todavía no se puede aprobar. Le falta cargar:',
      'Para que el Owner pueda aprobarlo, falta:',
    );
    return { label: 'Legajo pendiente', tone: 'warning', hint: sentence };
  }
  return {
    label: 'Esperando aprobación',
    tone: 'warning',
    hint: 'Ya está todo cargado. Avisale al Owner para que lo apruebe desde Equipo.',
  };
}
