import { useEffect, useRef, useState } from 'react';
import { useFetcher, useRevalidator } from 'react-router';
import { Camera, ImagePlus } from 'lucide-react';
import {
  DOC_MAX_PHOTOS,
  SHEET_PHOTO_MAX_SIDE,
  inboxPill,
  inboxTitle,
  uploadProblem,
  type DocumentReading,
  type InboxItem,
} from '~/utils/document-loading';
import { formatMoney } from '~/utils/format';
import type { DocumentLoadingAnswer } from '~/routes/_business.panel.compras_.documentos_.carga';
import { shrink } from './ProductPhotos';

const ACTION = '/panel/compras/documentos/carga';
/** While a document is being read, the list asks again this often. */
const POLL_MS = 4000;

async function lighter(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  const blob = await shrink(file, SHEET_PHOTO_MAX_SIDE);
  if (blob === file) return file;
  return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: blob.type || 'image/jpeg' });
}

/** One document of the tray: what it is, what does not close, and what can be done with it. */
function InboxRow({
  item,
  canEdit,
  reviewing,
  onReview,
}: Readonly<{ item: InboxItem; canEdit: boolean; reviewing: boolean; onReview: (id: string) => void }>) {
  const actor = useFetcher<DocumentLoadingAnswer>();
  const [note, setNote] = useState('');
  const [holding, setHolding] = useState(false);
  const pill = inboxPill(item);
  const busy = actor.state !== 'idle';
  const failed = actor.data && !actor.data.ok ? actor.data.message : null;
  const send = (intent: string, extra: Record<string, string> = {}) =>
    actor.submit({ intent, bandejaId: item.id, ...extra }, { method: 'post', action: ACTION });
  const summary = item.resumen;

  return (
    <li className="ws-doc-inbox__item">
      <div className="ws-doc-inbox__head">
        <span className={`ws-pill ws-pill--${pill.tone}`}>{pill.label}</span>
        <b>{inboxTitle(item)}</b>
        {summary?.proveedor && <span>{summary.proveedor}</span>}
        {summary?.total ? <span>{formatMoney(summary.total)}</span> : null}
        <span className="ws-doc-inbox__sheets">
          {Array.from({ length: item.hojas }, (_, orden) => (
            <a key={`${item.id}-${orden}`} className="ws-link" href={`/panel/compras/bandeja/${item.id}/${orden}`} target="_blank" rel="noopener">
              {item.hojas === 1 ? 'Ver foto' : `Hoja ${orden + 1}`}
            </a>
          ))}
        </span>
      </div>
      {item.motivo && <p className="ws-doc-inbox__reason">{item.motivo}</p>}
      {item.excepciones.length > 0 && (
        <ul className="ws-doc-inbox__exceptions">
          {item.excepciones.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {failed && <p className="ws-field__error" role="alert">{failed}</p>}
      {canEdit && (
        <div className="ws-ident__actions">
          {(item.estado === 'POR_REVISAR' || item.estado === 'EN_ESPERA') && (
            <button type="button" className="ws-button ws-button--primary ws-button--auto" disabled={busy || reviewing} onClick={() => onReview(item.id)}>
              Revisar y cargar
            </button>
          )}
          {item.estado === 'FALLO' && (
            <button type="button" className="ws-button ws-button--outline ws-button--auto" disabled={busy} onClick={() => send('inboxRetry')}>
              Leer de nuevo
            </button>
          )}
          {item.estado !== 'LEYENDO' && item.estado !== 'EN_ESPERA' && (
            <button type="button" className="ws-button ws-button--ghost ws-button--auto" disabled={busy} onClick={() => setHolding((h) => !h)}>
              Dejar en espera
            </button>
          )}
          {item.estado !== 'LEYENDO' && (
            <button type="button" className="ws-button ws-button--ghost ws-button--auto" disabled={busy} onClick={() => send('inboxDiscard')}>
              Descartar
            </button>
          )}
        </div>
      )}
      {holding && (
        <div className="ws-form--inline">
          <label className="ws-field">
            <span className="ws-field__label">Por qué queda en espera (no suma stock ni deuda)</span>
            <span className="ws-field__control">
              <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
            </span>
          </label>
          <button
            type="button"
            className="ws-button ws-button--outline ws-button--auto"
            disabled={busy || !note.trim()}
            onClick={() => {
              send('inboxHold', { nota: note.trim() });
              setHolding(false);
            }}
          >
            Guardar en espera
          </button>
        </div>
      )}
    </li>
  );
}

/**
 * Plan v2 stage G: «Por revisar». The photo is uploaded and the seller goes back to the counter;
 * the reading, the matching and the exceptions arrive on their own. Each document shows only what
 * does not close, and «Revisar y cargar» opens it in the load below, with its photos.
 */
export function SupplierDocumentInbox({
  items,
  canEdit,
  onReview,
  onProblem,
}: Readonly<{
  items: InboxItem[];
  canEdit: boolean;
  onReview: (id: string, reading: DocumentReading) => void;
  onProblem: (message: string) => void;
}>) {
  const uploader = useFetcher<DocumentLoadingAnswer>();
  const opener = useFetcher<DocumentLoadingAnswer>();
  const revalidator = useRevalidator();
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const reading = items.some((i) => i.estado === 'LEYENDO');

  // While something is being read, the list refreshes on its own.
  useEffect(() => {
    if (!reading) return;
    const timer = setInterval(() => {
      if (revalidator.state === 'idle') revalidator.revalidate();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [reading, revalidator]);

  useEffect(() => {
    const answer = uploader.data;
    if (!answer) return;
    if (!answer.ok) return setProblem(answer.message);
    setProblem(null);
  }, [uploader.data]);

  useEffect(() => {
    const answer = opener.data;
    if (!answer) return;
    if (!answer.ok) return onProblem(answer.message);
    if (answer.intent === 'inboxRead') onReview(answer.item.id, answer.lectura);
  }, [opener.data]);

  const upload = async (input: HTMLInputElement | null) => {
    const picked = Array.from(input?.files ?? []).slice(0, DOC_MAX_PHOTOS);
    if (input) input.value = '';
    if (picked.length === 0) return;
    setPreparing(true);
    try {
      const ready = await Promise.all(picked.map(lighter));
      const tooBig = uploadProblem(ready.map((f) => f.size));
      if (tooBig) return setProblem(tooBig);
      const form = new FormData();
      form.append('intent', 'inboxAdd');
      for (const file of ready) form.append('archivo', file, file.name);
      uploader.submit(form, { method: 'post', action: ACTION, encType: 'multipart/form-data' });
    } finally {
      setPreparing(false);
    }
  };

  const busy = preparing || uploader.state !== 'idle';

  return (
    <section className="ws-card" aria-labelledby="doc-inbox-title">
      <div className="ws-card__head">
        <h2 id="doc-inbox-title" className="ws-card__title">Por revisar</h2>
      </div>
      {canEdit && (
        <>
          <p className="ws-page__lead">
            Sacá la foto de la factura y seguí atendiendo: se lee sola y queda acá con lo que haya que mirar. Las fotos se guardan
            aunque la lectura falle.
          </p>
          <div className="ws-ident__actions">
            <button type="button" className="ws-button ws-button--primary ws-button--auto" disabled={busy} onClick={() => camera.current?.click()}>
              <Camera size={16} aria-hidden="true" /> Sacar foto y seguir
            </button>
            <button type="button" className="ws-button ws-button--outline ws-button--auto" disabled={busy} onClick={() => picker.current?.click()}>
              <ImagePlus size={16} aria-hidden="true" /> Subir fotos o PDF
            </button>
          </div>
          <input ref={camera} className="ws-sr-only" type="file" accept="image/*" capture="environment" tabIndex={-1} aria-hidden="true" onChange={(e) => void upload(e.currentTarget)} />
          <input
            ref={picker}
            className="ws-sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void upload(e.currentTarget)}
          />
          {problem && <p className="ws-field__error" role="alert">{problem}</p>}
        </>
      )}
      {items.length === 0 ? (
        <div className="ws-empty">
          <b>No hay documentos por revisar.</b>Las fotos que subas aparecen acá mientras se leen.
        </div>
      ) : (
        <ul className="ws-doc-inbox">
          {items.map((item) => (
            <InboxRow
              key={item.id}
              item={item}
              canEdit={canEdit}
              reviewing={opener.state !== 'idle'}
              onReview={(id) => opener.submit({ intent: 'inboxRead', bandejaId: id }, { method: 'post', action: ACTION })}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
