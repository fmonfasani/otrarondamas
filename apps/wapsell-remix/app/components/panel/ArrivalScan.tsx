import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { ScanLine, X } from 'lucide-react';
import type { DocumentLoadingAnswer } from '~/routes/_business.panel.compras_.documentos_.carga';
import { arrivalProgress, startArrivalScan, tickArrival, type DraftLine } from '~/utils/document-loading';
import { CameraScanner, type ScannerLabels } from './InventoryScan';

const ACTION = '/panel/compras/documentos/carga';

const ARRIVAL_SCANNER: ScannerLabels = {
  start: 'Escanear con la cámara',
  hint: 'Apuntá al código de cada caja o unidad. Cuando lo lea, tocá «Llegó».',
  confirm: 'Llegó',
};

type Note = { id: number; text: string; tone: 'ok' | 'warn' };

/**
 * Plan v2 stage H «Recepción escaneando»: while the goods are unloaded, each box scanned is ticked
 * against the document's lines (a box's barcode counts its units). What is never scanned loads as
 * «no llegó». The lines stay editable: the scan only fills «Llegó».
 */
export function ArrivalScan({
  lines,
  onLines,
  disabled,
}: Readonly<{ lines: DraftLine[]; onLines: (lines: DraftLine[]) => void; disabled?: boolean }>) {
  const scanner = useFetcher<DocumentLoadingAnswer>();
  const [on, setOn] = useState(false);
  const [typed, setTyped] = useState('');
  const [notes, setNotes] = useState<Note[]>([]);
  const current = useRef(lines);
  current.current = lines;
  const seen = useRef<unknown>(null);
  const nextId = useRef(0);

  const note = (text: string, tone: Note['tone']) => {
    nextId.current += 1;
    const id = nextId.current;
    setNotes((all) => [{ id, text, tone }, ...all].slice(0, 6));
  };

  useEffect(() => {
    const answer = scanner.data;
    if (!answer || scanner.state !== 'idle' || seen.current === answer) return;
    seen.current = answer;
    if (!answer.ok) {
      note(answer.message, 'warn');
      return;
    }
    if (answer.intent !== 'scan') return;
    const tick = tickArrival(current.current, answer.producto);
    if (tick.lines !== current.current) onLines(tick.lines);
    note(tick.message, tick.tone);
  }, [scanner.data, scanner.state, onLines]);

  const scan = (code: string) => {
    const codigo = code.trim();
    if (!codigo) return;
    scanner.submit({ intent: 'scan', codigo }, { method: 'post', action: ACTION });
  };

  const addTyped = () => {
    scan(typed);
    setTyped('');
  };

  const withProduct = lines.some((l) => l.productoId);
  if (!on) {
    return (
      <div className="ws-doc-arrival">
        <button
          type="button"
          className="ws-button ws-button--outline ws-button--auto"
          disabled={disabled || !withProduct}
          onClick={() => {
            onLines(startArrivalScan(current.current));
            setNotes([]);
            setOn(true);
          }}
        >
          <ScanLine size={16} aria-hidden="true" /> Escanear lo que llegó
        </button>
        <p className="ws-field__hint">
          {withProduct
            ? 'Pone «Llegó» en cero y suma cada caja que escanees. Lo que no escanees se carga como que no llegó.'
            : 'Primero elegí los productos de los renglones.'}
        </p>
      </div>
    );
  }

  const { completos, faltan } = arrivalProgress(lines);
  return (
    <section className="ws-doc-arrival ws-doc-arrival--on" aria-label="Recepción escaneando">
      <div className="ws-doc-arrival__head">
        <strong>
          {completos} completos · {faltan} {faltan === 1 ? 'falta' : 'faltan'}
        </strong>
        <button type="button" className="ws-icon-button" aria-label="Terminar de escanear" onClick={() => setOn(false)}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <CameraScanner labels={ARRIVAL_SCANNER} disabled={disabled || scanner.state !== 'idle'} onCode={scan} />
      <div className="ws-doc-arrival__typed">
        <label className="ws-field">
          <span className="ws-field__label">O escribí el código</span>
          <span className="ws-field__control">
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTyped();
                }
              }}
              autoComplete="off"
            />
          </span>
        </label>
        <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={addTyped} disabled={disabled || scanner.state !== 'idle' || !typed.trim()}>
          Sumar
        </button>
      </div>
      {notes.length > 0 && (
        <ul className="ws-doc-arrival__log" aria-live="polite">
          {notes.map((n) => (
            <li key={n.id} className={n.tone === 'warn' ? 'ws-doc-arrival__warn' : undefined}>
              {n.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
