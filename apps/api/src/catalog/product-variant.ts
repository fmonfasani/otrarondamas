import { storedAttributes } from './product-attributes';

/**
 * A product sold by size: one product per model, colour and size, told apart by its attributes
 * «Modelo», «Color» and «Talle». The stock, count and purchase screens group by them.
 */
export type ProductVariant = { modelo: string; color: string | null; talle: string | null };

/** What the attributes say of the model; null when the product has no «Modelo». Pure, no I/O. */
export function variantOf(raw: unknown): ProductVariant | null {
  const values = new Map(
    storedAttributes(raw).map((a) => [a.nombre.trim().toLocaleLowerCase('es'), a.valor.trim()]),
  );
  const modelo = values.get('modelo');
  if (!modelo) return null;
  return { modelo, color: values.get('color') || null, talle: values.get('talle') || null };
}
