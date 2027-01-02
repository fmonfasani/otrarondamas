/** SSD-SUC-001 — the branches as the API gives them. */
export type BranchState = 'ACTIVA' | 'SOLO_LECTURA' | 'INACTIVA';

/** GET /sucursales/mi-contexto: the ones this person works in. */
export interface BranchOption {
  id: string;
  codigo: string;
  nombre: string;
  principal: boolean;
  estado: BranchState;
}

export interface PointOfSale {
  id: string;
  codigo: string;
  nombre: string;
  activo: boolean;
}

export interface Branch extends BranchOption {
  direccion: string | null;
  telefono: string | null;
  email: string | null;
  atiendeTienda: boolean;
  responsable: { id: string; nombre: string } | null;
  puntosDeVenta: PointOfSale[];
}

/** GET /sucursales. */
export interface BranchList {
  sucursales: Branch[];
  plan: { nombre: string; usadas: number; maximo: number | null };
  habilitada: boolean;
  hayLugar: boolean;
}

/** GET /sucursales/personas. */
export interface BranchPerson {
  membershipId: string;
  usuarioId: string | null;
  nombre: string;
  rol: string;
  /** The Owner: always every branch. */
  fijo: boolean;
  todas: boolean;
  sucursalIds: string[];
}

export const BRANCH_STATES: Record<BranchState, { label: string; tone: string }> = {
  ACTIVA: { label: 'Activa', tone: 'success' },
  SOLO_LECTURA: { label: 'Solo lectura', tone: 'warning' },
  INACTIVA: { label: 'Desactivada', tone: 'muted' },
};

/** What the selector offers: a closed branch is seen from «Todas», not worked in. */
export const selectableBranches = (branches: BranchOption[]) =>
  branches.filter((branch) => branch.estado !== 'INACTIVA');

/**
 * What counts as a half-filled form: a field of a form that saves something. A search or a filter
 * (method get) loses nothing, and neither does the selector itself.
 */
export function isHalfFilled(field: Pick<Element, 'closest'> | null): boolean {
  const form = field?.closest('form');
  return Boolean(form) && form?.getAttribute('method')?.toLowerCase() === 'post' && !form.classList.contains('ws-branch-select');
}

const branchesText = (n: number) => (n === 1 ? '1 sucursal' : `${n} sucursales`);

/** «2 de 3 sucursales», or only how many when the plan has no limit. */
export function branchUsage({ usadas, maximo }: BranchList['plan']): string {
  return maximo === null ? branchesText(usadas) : `${usadas} de ${branchesText(maximo)}`;
}

/** Why «Abrir sucursal» is not offered, in plain words; null when it is. */
export function cannotOpenReason(list: BranchList): string | null {
  if (!list.habilitada) return 'Abrir más sucursales todavía no está disponible.';
  if (!list.hayLugar)
    return `Tu plan ${list.plan.nombre} incluye ${branchesText(list.plan.maximo ?? 0)}. Para abrir otra, cambiá de plan.`;
  return null;
}
