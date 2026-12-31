import { Eraser, Paintbrush, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  BRUSH_ERASE,
  BRUSH_KEEP,
  THRESHOLD_DEFAULT,
  THRESHOLD_MAX,
  THRESHOLD_MIN,
  autoAlpha,
  contentBox,
  finalAlpha,
  paintBrush,
  prepare,
  workSize,
} from '~/utils/background-removal';

/** BR-FOTO-003: the PNG without background goes up to 5 MB. */
const MAX_BYTES = 5 * 1024 * 1024;
const UNDO_STEPS = 10;

type Work = { rgba: Uint8ClampedArray; width: number; height: number };

/** Turns the canvas into a PNG under 5 MB (smaller each round if needed), cropped to what stays. */
async function exportPng(work: Work, alpha: Uint8ClampedArray): Promise<Blob | null> {
  const box = contentBox(alpha, work.width, work.height);
  if (!box) return null;
  const full = document.createElement('canvas');
  full.width = work.width;
  full.height = work.height;
  const pixels = new Uint8ClampedArray(work.rgba);
  for (let i = 0; i < alpha.length; i++) pixels[i * 4 + 3] = alpha[i];
  full.getContext('2d')?.putImageData(new ImageData(pixels, work.width, work.height), 0, 0);
  let scale = 1;
  for (let round = 0; round < 6; round++) {
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(box.width * scale));
    out.height = Math.max(1, Math.round(box.height * scale));
    out.getContext('2d')?.drawImage(full, box.x, box.y, box.width, box.height, 0, 0, out.width, out.height);
    const blob = await new Promise<Blob | null>((done) => out.toBlob(done, 'image/png'));
    if (!blob || blob.size <= MAX_BYTES) return blob;
    scale *= 0.8;
  }
  return null;
}

/**
 * SSD-CAT-FOTO-001 FOTO-V03 — takes the background out of a photo in the browser, without AI and
 * without sending the photo anywhere (BR-FOTO-004): a slider for how much to take, a brush to
 * erase or bring back by hand, undo, and «hold to compare» with the original. The heavy part runs
 * in a worker; without one (an old browser) it runs here, a little slower.
 */
export function BackgroundEraser({
  src,
  busy,
  onSave,
  onCancel,
}: Readonly<{ src: string; busy: boolean; onSave: (png: Blob) => void; onCancel: () => void }>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const work = useRef<Work | null>(null);
  const auto = useRef<Uint8ClampedArray | null>(null);
  const brush = useRef<Uint8Array | null>(null);
  const dist = useRef<Float32Array | null>(null);
  const worker = useRef<Worker | null>(null);
  const undo = useRef<Uint8Array[]>([]);
  const painting = useRef(false);
  const drawLatest = useRef<() => void>(() => undefined);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [hard, setHard] = useState(false);
  const [threshold, setThreshold] = useState(THRESHOLD_DEFAULT);
  const [mode, setMode] = useState<'erase' | 'keep'>('erase');
  const [size, setSize] = useState(24);
  const [comparing, setComparing] = useState(false);
  const [steps, setSteps] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);

  /** Draws the photo with its current alpha (or the original while comparing). */
  const draw = useCallback(
    (only?: { x: number; y: number; width: number; height: number }) => {
      const w = work.current;
      const ctx = canvas.current?.getContext('2d');
      if (!w || !ctx || !auto.current || !brush.current) return;
      const alpha = finalAlpha(auto.current, brush.current);
      const pixels = new Uint8ClampedArray(w.rgba);
      if (!comparing) for (let i = 0; i < alpha.length; i++) pixels[i * 4 + 3] = alpha[i];
      const image = new ImageData(pixels, w.width, w.height);
      if (only) ctx.putImageData(image, 0, 0, only.x, only.y, only.width, only.height);
      else ctx.putImageData(image, 0, 0);
    },
    [comparing],
  );

  // Load the photo, at the working size, and prepare it (worker when there is one).
  useEffect(() => {
    let gone = false;
    const image = new Image();
    image.onload = () => {
      if (gone) return;
      const { width, height } = workSize(image.naturalWidth, image.naturalHeight);
      const c = canvas.current;
      const ctx = c?.getContext('2d', { willReadFrequently: true });
      if (!c || !ctx) return setStatus('error');
      c.width = width;
      c.height = height;
      ctx.drawImage(image, 0, 0, width, height);
      const rgba = ctx.getImageData(0, 0, width, height).data;
      work.current = { rgba: new Uint8ClampedArray(rgba), width, height };
      brush.current = new Uint8Array(width * height);
      if (typeof Worker !== 'undefined') {
        try {
          const w = new Worker(new URL('../../workers/background-removal.worker.ts', import.meta.url), { type: 'module' });
          worker.current = w;
          w.onmessage = (event: MessageEvent<{ type: string; hard?: boolean; alpha?: Uint8ClampedArray }>) => {
            if (event.data.type === 'prepared') {
              setHard(Boolean(event.data.hard));
              w.postMessage({ type: 'mask', threshold: THRESHOLD_DEFAULT });
            } else if (event.data.type === 'mask' && event.data.alpha) {
              auto.current = event.data.alpha;
              setStatus('ready');
              drawLatest.current();
            }
          };
          w.onerror = () => setStatus('error');
          w.postMessage({ type: 'prepare', rgba: new Uint8ClampedArray(rgba), width, height });
          return;
        } catch {
          worker.current = null;
        }
      }
      const ready = prepare(rgba, width, height);
      dist.current = ready.dist;
      setHard(ready.hard);
      auto.current = autoAlpha(ready.dist, width, height, THRESHOLD_DEFAULT);
      setStatus('ready');
    };
    image.onerror = () => !gone && setStatus('error');
    image.src = src;
    return () => {
      gone = true;
      worker.current?.terminate();
      worker.current = null;
    };
  }, [src]);

  // The worker answers later; it always draws with the latest «compare» state.
  drawLatest.current = draw;
  useEffect(() => {
    if (status === 'ready') draw();
  }, [status, draw]);

  const changeThreshold = (value: number) => {
    setThreshold(value);
    const w = work.current;
    if (worker.current) worker.current.postMessage({ type: 'mask', threshold: value });
    else if (w && dist.current) {
      auto.current = autoAlpha(dist.current, w.width, w.height, value);
      draw();
    }
  };

  const pointAt = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current;
    if (!c) return null;
    const box = c.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * c.width, y: ((event.clientY - box.top) / box.height) * c.height, scale: c.width / box.width };
  };
  const stroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const w = work.current;
    const point = pointAt(event);
    if (!w || !brush.current || !point) return;
    const touched = paintBrush(brush.current, w.width, w.height, point.x, point.y, (size / 2) * point.scale, mode === 'erase' ? BRUSH_ERASE : BRUSH_KEEP);
    draw(touched);
  };
  const startStroke = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (status !== 'ready' || !brush.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    undo.current = [...undo.current, brush.current.slice()].slice(-UNDO_STEPS);
    setSteps(undo.current.length);
    painting.current = true;
    stroke(event);
  };
  const back = () => {
    const last = undo.current.pop();
    if (last) brush.current = last;
    setSteps(undo.current.length);
    draw();
  };

  const save = async () => {
    const w = work.current;
    if (!w || !auto.current || !brush.current) return;
    setProblem(null);
    const png = await exportPng(w, finalAlpha(auto.current, brush.current));
    if (!png) {
      setProblem('No quedó nada de la foto: bajá la barra o recuperá el producto con el pincel.');
      return;
    }
    onSave(png);
  };

  return (
    <div className="ws-eraser">
      <div className="ws-eraser__stage">
        {status === 'loading' ? <p className="ws-eraser__status">Buscando el fondo…</p> : null}
        {status === 'error' ? (
          <p className="ws-alert" role="alert">No pudimos abrir la foto. Probá de nuevo.</p>
        ) : null}
        <canvas
          ref={canvas}
          className="ws-eraser__canvas"
          aria-label="Foto sin fondo: pintá para borrar o recuperar"
          onPointerDown={startStroke}
          onPointerMove={(event) => painting.current && stroke(event)}
          onPointerUp={() => {
            painting.current = false;
          }}
          onPointerCancel={() => {
            painting.current = false;
          }}
        />
      </div>
      <div className="ws-eraser__tools">
        {hard ? (
          <p className="ws-alert">Este fondo es difícil: ajustá la barra y usá el pincel para retocar.</p>
        ) : null}
        <label className="ws-field">
          <span>Cuánto fondo sacar: {threshold}</span>
          <input
            type="range"
            min={THRESHOLD_MIN}
            max={THRESHOLD_MAX}
            value={threshold}
            disabled={status !== 'ready'}
            onChange={(event) => changeThreshold(Number(event.currentTarget.value))}
          />
        </label>
        <fieldset className="ws-eraser__modes">
          <legend>Pincel</legend>
          <label className={`ws-eraser__mode${mode === 'erase' ? ' is-on' : ''}`}>
            <input type="radio" name="pincel" checked={mode === 'erase'} onChange={() => setMode('erase')} />
            <Eraser size={16} aria-hidden="true" /> Borrar
          </label>
          <label className={`ws-eraser__mode${mode === 'keep' ? ' is-on' : ''}`}>
            <input type="radio" name="pincel" checked={mode === 'keep'} onChange={() => setMode('keep')} />
            <Paintbrush size={16} aria-hidden="true" /> Recuperar
          </label>
        </fieldset>
        <label className="ws-field">
          <span>Tamaño del pincel: {size}</span>
          <input type="range" min={5} max={80} value={size} onChange={(event) => setSize(Number(event.currentTarget.value))} />
        </label>
        <div className="ws-eraser__row">
          <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={back} disabled={steps === 0}>
            <Undo2 size={16} aria-hidden="true" /> Deshacer
          </button>
          <button
            type="button"
            className="ws-button ws-button--outline ws-button--auto"
            disabled={status !== 'ready'}
            onPointerDown={() => setComparing(true)}
            onPointerUp={() => setComparing(false)}
            onPointerLeave={() => setComparing(false)}
            onKeyDown={(event) => (event.key === ' ' || event.key === 'Enter') && setComparing(true)}
            onKeyUp={() => setComparing(false)}
          >
            Mantené para comparar
          </button>
        </div>
        {problem ? <p className="ws-alert" role="alert">{problem}</p> : null}
        <div className="ws-eraser__row">
          <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={save} disabled={status !== 'ready' || busy}>
            {busy ? 'Guardando…' : 'Guardar sin fondo'}
          </button>
          <button type="button" className="ws-button ws-button--outline ws-button--auto" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
        </div>
        <p className="ws-gallery__meta">La foto original no cambia. Esto se hace en tu equipo, sin mandar la foto a nadie.</p>
      </div>
    </div>
  );
}
