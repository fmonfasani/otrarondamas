import { initialsOf } from '~/components/chat/ChatParts';

/** What Instagram says of the account a creator connected (OR-B4-061); nobody typed it. */
export type InstagramAccount = {
  usuario: string;
  nombre: string;
  biografia: string;
  web: string | null;
  seguidores: number | null;
  seguidos: number | null;
  publicaciones: number | null;
  /** The photo's version, for its link; null without a photo. */
  foto: string | null;
  actualizadoAt: string;
};

const day = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
});
const OUTSIDE = { target: '_blank', rel: 'noopener noreferrer nofollow' } as const;

/**
 * The same card in the creator's own showcase, in their public profile and in the businesses'
 * panel. `photo` is where each of them reads the photo.
 */
export function InstagramCard({
  account: a,
  photo,
}: Readonly<{ account: InstagramAccount; photo: string }>) {
  const name = a.nombre || a.usuario;
  const numbers: Array<[string, number | null]> = [
    ['publicaciones', a.publicaciones],
    ['seguidores', a.seguidores],
    ['seguidos', a.seguidos],
  ];
  return (
    <div className="ws-instagram">
      <div className="ws-instagram__head">
        {a.foto ? (
          <img
            className="ws-instagram__photo"
            src={`${photo}?v=${a.foto}`}
            alt={`Foto de ${name} en Instagram`}
            width={72}
            height={72}
          />
        ) : (
          <span className="ws-instagram__photo" aria-hidden="true">
            {initialsOf(name)}
          </span>
        )}
        <dl className="ws-instagram__numbers">
          {numbers.map(([label, value]) =>
            value === null ? null : (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value.toLocaleString('es-AR')}</dd>
              </div>
            ),
          )}
        </dl>
      </div>
      <p>
        <b>{name}</b>
        <br />
        <a href={`https://www.instagram.com/${a.usuario}/`} {...OUTSIDE}>
          @{a.usuario}
        </a>
      </p>
      {a.biografia && <p className="ws-instagram__bio">{a.biografia}</p>}
      {a.web && (
        <p>
          <a href={a.web} {...OUTSIDE}>
            {a.web.replace('https://', '')}
          </a>
        </p>
      )}
      <small>Datos de Instagram del {day.format(new Date(a.actualizadoAt))}.</small>
    </div>
  );
}
