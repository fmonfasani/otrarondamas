/**
 * SSD-CAT-ALTA-001 BR-ALTA-013 (D-ALTA-05 A): a product's attributes are a free list of
 * name and value («Contenido: 750 cc»). Pure helpers, no I/O.
 */
export const MAX_ATTRIBUTES = 12;
export const ATTRIBUTE_NAME_MAX = 40;
export const ATTRIBUTE_VALUE_MAX = 80;

export type ProductAttribute = { nombre: string; valor: string };

/** Trims them and drops the empty ones; says why when a name repeats. */
export function cleanAttributes(
  list: ReadonlyArray<ProductAttribute>,
): { ok: true; atributos: ProductAttribute[] } | { ok: false; problema: string } {
  const atributos: ProductAttribute[] = [];
  const names = new Set<string>();
  for (const item of list) {
    const nombre = item.nombre.trim();
    const valor = item.valor.trim();
    if (!nombre || !valor) continue;
    const key = nombre.toLocaleLowerCase('es');
    if (names.has(key)) return { ok: false, problema: `El atributo «${nombre}» está repetido.` };
    names.add(key);
    atributos.push({ nombre, valor });
  }
  return { ok: true, atributos };
}

/** The attributes as they are stored (JSON); anything that is not a name with its value is left out. */
export function storedAttributes(raw: unknown): ProductAttribute[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item: Partial<ProductAttribute> | null) =>
    typeof item?.nombre === 'string' && typeof item.valor === 'string'
      ? [{ nombre: item.nombre, valor: item.valor }]
      : [],
  );
}
