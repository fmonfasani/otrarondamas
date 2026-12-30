import type { Attribute, ProductStyle } from '~/utils/publicacion';

/** OR-B4-072 — the attributes and the description of a product, the way its store shows them. */
export function ProductAttributes({ attributes, layout }: Readonly<{ attributes: ReadonlyArray<Attribute> | undefined; layout: ProductStyle['atributos'] | undefined }>) {
  if (!attributes?.length || !layout || layout === 'NO') return null;
  return (
    <section className="product-page__attributes" aria-label="Características">
      <h2>Características</h2>
      <dl className={`is-${layout.toLowerCase()}`}>
        {attributes.map((a) => (
          <div key={a.nombre}>
            <dt>{a.nombre}</dt>
            <dd>{a.valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function ProductDescription({ text, layout }: Readonly<{ text: string | null; layout: ProductStyle['descripcion'] | undefined }>) {
  if (!text) return null;
  return (
    <section className={`product-page__description is-${(layout ?? 'SIMPLE').toLowerCase()}`} aria-label="Descripción">
      <h2>Descripción</h2>
      <p>{text}</p>
    </section>
  );
}
