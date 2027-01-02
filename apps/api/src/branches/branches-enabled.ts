/**
 * BR-SUC-004 (D-SUC-03 A) — nobody opens a second branch until stages E1 to E3 are in production:
 * before that, two branches would share cash and stock and the numbers would be false.
 * MULTISUCURSAL_HABILITADA: empty (nobody), `all`, or business ids separated by commas.
 */
export function branchesEnabled(
  businessId: string,
  value = process.env.MULTISUCURSAL_HABILITADA,
): boolean {
  const list = (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return list.includes('all') || list.includes(businessId);
}
