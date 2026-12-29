import { useId } from 'react';
import { sizeText, type DraftFile } from '~/utils/platform-mail';

/** SSD-MAIL-001 v0.6 — the files of a mail being written: the kept ones, and new ones to add. */
export function MailAttachments({ kept = [] }: Readonly<{ kept?: DraftFile[] }>) {
  const pickerId = useId();
  return (
    <fieldset className="grid gap-2 text-sm">
      <legend className="font-semibold">Adjuntos</legend>
      {kept.length ? (
        <ul className="grid gap-1">
          {kept.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center gap-x-3">
              <span>{file.nombre}</span>
              <span className="text-[color:var(--text-secondary)]">{sizeText(file.tamano)}</span>
              <label className="flex items-center gap-1">
                <input type="checkbox" name="quitar" value={file.id} /> Quitar
              </label>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="grid gap-1" htmlFor={pickerId}>
        <span>Adjuntar archivos (hasta 10, de 10 MB cada uno y 20 MB entre todos)</span>
        <input id={pickerId} type="file" name="adjuntos" multiple />
      </label>
    </fieldset>
  );
}
