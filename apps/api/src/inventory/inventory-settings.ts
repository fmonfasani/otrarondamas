import type { Prisma } from '@prisma/client';

/**
 * SSD-INV-001 D-INV-06 A (Owner, 2026-12-21): how many days ahead the expiry alert looks is a
 * setting of each business, kept in Empresa.configuracion.inventario (like the sales settings of
 * D-SAL-06), 7 by default. Until a business sets it, the old deployment-wide variable
 * INVENTARIO_ALERTA_VENCIMIENTO_DIAS still gives the default, so nothing changes on deploy.
 */
export type InventorySettings = { diasAvisoVencimiento: number };

export const DEFAULT_EXPIRY_NOTICE_DAYS = 7;
export const MIN_EXPIRY_NOTICE_DAYS = 1;
export const MAX_EXPIRY_NOTICE_DAYS = 90;

const valid = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= MIN_EXPIRY_NOTICE_DAYS &&
  value <= MAX_EXPIRY_NOTICE_DAYS;

/** The default when the business has not chosen: the deployment variable if valid, else 7. */
export function defaultExpiryNoticeDays(env: string | undefined): number {
  const fromEnv = env === undefined || env.trim() === '' ? Number.NaN : Number(env);
  return valid(fromEnv) ? fromEnv : DEFAULT_EXPIRY_NOTICE_DAYS;
}

export function inventorySettingsOf(
  configuracion: Prisma.JsonValue | null,
  fallbackDays: number = DEFAULT_EXPIRY_NOTICE_DAYS,
): InventorySettings {
  const raw = ((configuracion ?? {}) as { inventario?: Record<string, unknown> }).inventario ?? {};
  const days = raw.diasAvisoVencimiento;
  return { diasAvisoVencimiento: valid(days) ? days : fallbackDays };
}
