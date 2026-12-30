import type { ReactNode } from 'react';
import { formatDateTime, formatMoney } from '~/utils/format';
import { starsText } from '~/utils/ratings';
import { authorText, type ChatCopy, type CreatorCopy, type OpinionCopy, type ProductCopy, type Report, type ReportCopy, type StoreCopy } from '~/utils/moderation';

const photo = 'max-h-48 rounded-xl border border-[color:var(--border-default)] object-contain';
const soft = 'text-sm text-[color:var(--text-secondary)]';
const GONE = 'Foto (si no se ve, ya la borraron)';

/**
 * OR-B4-065 — what the person was looking at when they reported it, even if it was changed since.
 * `files` is where its photos and files are asked for.
 */
export function ReportCopyView({ copy, files, tipo = 'CHAT' }: Readonly<{ copy: ReportCopy; files: string; tipo?: Report['tipo'] }>) {
  return <div className="mt-2 grid gap-2 rounded-xl bg-[color:var(--background-default)] p-4 text-sm">{shown(copy, files, tipo)}</div>;
}

function shown(copy: ReportCopy, files: string, tipo: Report['tipo']): ReactNode {
  if ('borrado' in copy) return <p>Esa persona borró su cuenta y con ella lo que se había reportado.</p>;
  if ('mensajes' in copy) return <Chat copy={copy} files={files} tipo={tipo} />;
  if ('fotos' in copy) return <Product copy={copy} files={files} />;
  if ('alias' in copy) return <Creator copy={copy} />;
  if ('estrellas' in copy) return <Opinion copy={copy} />;
  return <Store copy={copy} files={files} />;
}

function Opinion({ copy }: Readonly<{ copy: OpinionCopy }>) {
  return (
    <>
      <p aria-label={`${copy.estrellas} de 5 estrellas`}>{starsText(copy.estrellas)}</p>
      <p className="whitespace-pre-line break-words">{copy.comentario}</p>
    </>
  );
}

function Store({ copy, files }: Readonly<{ copy: StoreCopy; files: string }>) {
  return (
    <>
      <p className="font-semibold">{copy.nombre}</p>
      <p className="whitespace-pre-line">{copy.descripcion ?? 'Sin descripción.'}</p>
      {copy.logo ? <img className={photo} src={`${files}/${copy.logo}`} alt={GONE} loading="lazy" /> : null}
    </>
  );
}

function Product({ copy, files }: Readonly<{ copy: ProductCopy; files: string }>) {
  return (
    <>
      <p className="font-semibold">
        {[copy.nombre, copy.marca].filter(Boolean).join(' · ')} · {formatMoney(copy.precio)}
      </p>
      <p className="whitespace-pre-line">{copy.descripcion ?? 'Sin descripción.'}</p>
      {copy.fotos.length > 0 ? (
        <div className="flex flex-wrap gap-3">
          {copy.fotos.map((id) => (
            <img key={id} className={photo} src={`${files}/${id}`} alt={GONE} loading="lazy" />
          ))}
        </div>
      ) : null}
    </>
  );
}

/** Links are shown as text: opening one is up to whoever reviews. */
function Creator({ copy }: Readonly<{ copy: CreatorCopy }>) {
  const texts = [copy.bio, copy.titular, copy.presentacion].filter(Boolean);
  const lines = [
    ...copy.servicios.map(({ titulo, descripcion }) => `Servicio: ${[titulo, descripcion].filter(Boolean).join(' — ')}`),
    ...copy.trabajos.map(({ titulo, url }) => `Trabajo: ${[titulo, url].filter(Boolean).join(' — ')}`),
    ...copy.redes.map(({ red, url }) => `${red}: ${url}`),
  ];
  return (
    <>
      <p className="font-semibold">
        {copy.nombre} · @{copy.alias}
      </p>
      {texts.map((text) => (
        <p key={text} className="whitespace-pre-line">
          {text}
        </p>
      ))}
      {lines.length > 0 ? (
        <ul className="grid gap-1 break-words">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Chat({ copy, files, tipo }: Readonly<{ copy: ChatCopy; files: string; tipo: Report['tipo'] }>) {
  return (
    <>
      <p className={soft}>Los últimos mensajes, como estaban al reportarlo.</p>
      <ol className="grid max-h-96 gap-3 overflow-y-auto">
        {copy.mensajes.map((message, index) => (
          // The copy never changes, so its place in the list names each message.
          <li key={`${message.fecha}-${index}`} className="grid gap-1">
            <span className={soft}>
              <b>{authorText(message.de, tipo)}</b> · {formatDateTime(message.fecha)}
            </span>
            {message.texto ? <span className="whitespace-pre-line break-words">{message.texto}</span> : null}
            {message.archivos.map((file) => (
              <ChatFile key={file.id} file={file} href={`${files}/${file.id}`} />
            ))}
          </li>
        ))}
      </ol>
    </>
  );
}

function ChatFile({ file, href }: Readonly<{ file: ChatCopy['mensajes'][number]['archivos'][number]; href: string }>) {
  if (file.mimeType.startsWith('image/')) return <img className={photo} src={href} alt={GONE} loading="lazy" />;
  return (
    <a className="underline" href={href} target="_blank" rel="noreferrer">
      {file.nombre}
    </a>
  );
}
