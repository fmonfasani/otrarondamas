export type Work = { url: string | null; foto: string | null; titulo: string; marcaMencionada: string | null };

const LINK = { target: '_blank', rel: 'noopener noreferrer nofollow' } as const;

/**
 * SSD-CRE-001 (D-CRE-08) — one work of a creator's portfolio: a photo, which opens in full, or a
 * link. `photos` is where their photos are served.
 */
export function WorkItem({ work, photos }: Readonly<{ work: Work; photos: string }>) {
  const brand = work.marcaMencionada ? ` · con ${work.marcaMencionada}` : '';
  if (!work.foto) {
    return (
      <>
        {work.url ? (
          <a href={work.url} {...LINK}>
            {work.titulo || work.url}
          </a>
        ) : (
          work.titulo
        )}
        {brand}
      </>
    );
  }
  const src = `${photos}/${work.foto}`;
  return (
    <figure className="ws-work">
      <a href={src} target="_blank" rel="noopener noreferrer">
        <img src={src} alt={work.titulo || 'Foto de un trabajo'} loading="lazy" />
      </a>
      {(work.titulo || brand) && (
        <figcaption>
          {work.titulo}
          {work.titulo ? brand : brand.replace(' · con', 'Con')}
        </figcaption>
      )}
    </figure>
  );
}

/** A creator's works, as anyone sees them: their profile and the panel's directory. */
export function WorkList({ works, photos, className }: Readonly<{ works: Work[]; photos: string; className: string }>) {
  return (
    <ul className={className} aria-label="Trabajos">
      {works.map((work) => (
        <li key={work.foto ?? `${work.url}-${work.titulo}`}>
          <WorkItem work={work} photos={photos} />
        </li>
      ))}
    </ul>
  );
}
