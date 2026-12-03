/** OR-B4-060 C3b — designing a Business's roles from the platform admin. */

export interface DesignCatalog {
  niveles: string[];
  areas: Array<{
    id: string;
    nombre: string;
    permisos: Array<{ codigo: string; nivel: string; nombre: string }>;
  }>;
  bases: string[];
  roles: Array<{
    id: string;
    codigo: string;
    nombre: string;
    base: string;
    plantilla: boolean;
    fijo: boolean;
    activo: boolean;
    permisos: string[];
  }>;
}

export const BASE_LABELS: Record<string, string> = {
  OWNER: 'Owner',
  ADMIN: 'Administrador',
  VENDEDOR: 'Vendedor',
  GESTOR_DE_STOCK: 'Gestor de stock',
  REPARTIDOR: 'Repartidor',
};

/** The ticked permissions of a role form, without repeats. */
export function permissionsFrom(form: FormData) {
  return [...new Set(form.getAll('permiso').map(String).filter(Boolean))];
}
