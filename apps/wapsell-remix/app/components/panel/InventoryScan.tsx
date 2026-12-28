import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Check, X } from 'lucide-react';

/** The browser's own barcode reader (Chrome on Android, desktop Chrome/Edge); absent on iPhone. */
type Detected = { rawValue: string };
type BarcodeDetectorLike = { detect(source: HTMLVideoElement | HTMLCanvasElement): Promise<Detected[]> };
type BarcodeDetectorCtor = {
  new (options: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
};

const FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];
/** The same code seen again within this time is the same read (the camera sees it many times a second). */
export const SAME_CODE_MS = 1500;
const SCAN_EVERY_MS = 250;

/**
 * D-INVQR-03 (approved 2026-12-22): which reader the camera uses.
 * - NAVEGADOR: the browser reads codes itself (Android with Chrome).
 * - LIBRERIA: the browser cannot, so the page reads the picture with ZXing (iPhone, Firefox).
 * - NINGUNO: no camera here, or the page is not on https (browsers only open the camera on https).
 */
export type CameraReader = 'NAVEGADOR' | 'LIBRERIA' | 'NINGUNO';

export function cameraReaderFor(env: { secure: boolean; camera: boolean; nativeFormats: string[] | null }): CameraReader {
  if (!env.secure || !env.camera) return 'NINGUNO';
  return env.nativeFormats?.includes('qr_code') ? 'NAVEGADOR' : 'LIBRERIA';
}

function detectorClass(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector ?? null;
}

async function nativeFormats(): Promise<string[] | null> {
  const Detector = detectorClass();
  if (!Detector) return null;
  try {
    return Detector.getSupportedFormats ? await Detector.getSupportedFormats() : FORMATS;
  } catch {
    return null;
  }
}

/**
 * The back camera at a good resolution: without asking, phones give 640×480, too little for the
 * dense QR of an invoice, which then never reads.
 */
const CAMERA: MediaStreamConstraints = {
  video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
  audio: false,
};

/** Continuous autofocus where the camera offers it (Chrome on Android); elsewhere nothing changes. */
async function keepFocus(stream: MediaStream | null) {
  const track = stream?.getVideoTracks()[0];
  const modes = (track?.getCapabilities?.() as { focusMode?: string[] } | undefined)?.focusMode ?? [];
  if (!track || !modes.includes('continuous')) return;
  await track.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => undefined);
}

/** Starts reading with the browser's reader; returns how to stop it. */
async function startNative(video: HTMLVideoElement, seen: (code: string) => void): Promise<() => void> {
  const Detector = detectorClass() as BarcodeDetectorCtor;
  const detector = new Detector({ formats: FORMATS });
  const stream = await navigator.mediaDevices.getUserMedia(CAMERA);
  video.srcObject = stream;
  await keepFocus(stream);
  await video.play();
  const timer = setInterval(async () => {
    if (video.readyState < 2) return;
    const found = await detector.detect(video).catch(() => []);
    const code = found[0]?.rawValue?.trim();
    if (code) seen(code);
  }, SCAN_EVERY_MS);
  return () => {
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
  };
}

/** Starts reading with ZXing, loaded only when the camera is turned on (it is not in the first page load). */
async function startLibrary(video: HTMLVideoElement, seen: (code: string) => void): Promise<() => void> {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library'),
  ]);
  const hints = new Map<number, unknown>([
    [
      DecodeHintType.POSSIBLE_FORMATS,
      [
        BarcodeFormat.QR_CODE,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
      ],
    ],
  ]);
  const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: SCAN_EVERY_MS });
  const controls = await reader.decodeFromConstraints(CAMERA, video, (result) => {
    const code = result?.getText().trim();
    if (code) seen(code);
  });
  await keepFocus(video.srcObject instanceof MediaStream ? video.srcObject : null);
  return () => controls.stop();
}

/** The longest side the photo is read at: a QR read from a 12 MP photo takes too long on a phone. */
const PHOTO_SIDES = [2000, 1200];

/**
 * D-DOC-05: the QR inside a photo of the document. The phone's camera app focuses far better than
 * the live video, so a photo of the invoice is the other way to read its ARCA QR. Null when there
 * is none or it does not read.
 */
export async function readQrFromPhoto(file: File): Promise<string | null> {
  if (typeof createImageBitmap !== 'function' || !file.type.startsWith('image/')) return null;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;
  try {
    const native = (await nativeFormats())?.includes('qr_code');
    for (const side of PHOTO_SIDES) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const code = native ? await nativeQr(canvas) : await libraryQr(canvas);
      if (code) return code;
    }
    return null;
  } finally {
    bitmap.close();
  }
}

async function nativeQr(canvas: HTMLCanvasElement): Promise<string | null> {
  const Detector = detectorClass() as BarcodeDetectorCtor;
  const found = await new Detector({ formats: ['qr_code'] }).detect(canvas).catch(() => []);
  return found[0]?.rawValue?.trim() || null;
}

async function libraryQr(canvas: HTMLCanvasElement): Promise<string | null> {
  const { BrowserQRCodeReader } = await import('@zxing/browser');
  try {
    return new BrowserQRCodeReader().decodeFromCanvas(canvas).getText().trim() || null;
  } catch {
    return null;
  }
}

const PROBLEMS: Record<'inseguro' | 'sinCamara' | 'permiso', string> = {
  inseguro: 'La cámara solo se abre con la página en https. Usá la pistola lectora o escribí el código.',
  sinCamara: 'Este navegador no deja usar la cámara. Usá la pistola lectora o escribí el código.',
  permiso: 'No pudimos usar la cámara. Revisá el permiso de cámara del navegador.',
};

/** The words of the scanner's buttons and hint; Inventory counts, other pages only use the code read. */
export type ScannerLabels = { start: string; hint: string; confirm: string };

const COUNT_LABELS: ScannerLabels = {
  start: 'Escanear con la cámara',
  hint: 'Apuntá al código. Cuando lo lea, tocá «Contar».',
  confirm: 'Contar',
};

/**
 * SSD-INV-QR-001 §27 QR-V05: reads QR and barcodes with the phone's camera, on Android and on
 * iPhone. Each code seen waits for a tap on «Contar» (D-INVQR-10) before it goes to `onCode`, so a
 * code the camera catches by accident is not counted. The camera turns on only when asked.
 * `stopAfterRead` turns it off once a code is used (a page that needs one code, like an invoice QR).
 */
export function CameraScanner({
  onCode,
  disabled,
  labels = COUNT_LABELS,
  stopAfterRead = false,
}: Readonly<{ onCode: (code: string) => void; disabled?: boolean; labels?: ScannerLabels; stopAfterRead?: boolean }>) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const waiting = useRef<string | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const handler = useRef(onCode);
  handler.current = onCode;

  // Only refs and state setters here, so the camera effect can keep the first copy.
  const seen = useRef((code: string) => {
    if (waiting.current) return;
    if (code === last.current.code && Date.now() - last.current.at < SAME_CODE_MS) return;
    waiting.current = code;
    setPending(code);
  }).current;

  const decide = (count: boolean) => {
    const code = waiting.current;
    waiting.current = null;
    setPending(null);
    if (!code) return;
    last.current = { code, at: Date.now() };
    if (!count) return;
    handler.current(code);
    if (stopAfterRead) setOn(false);
  };

  useEffect(() => {
    if (!on) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    const fail = (message: string) => {
      if (cancelled) return;
      setProblem(message);
      setOn(false);
    };
    (async () => {
      const reader = cameraReaderFor({
        secure: window.isSecureContext,
        camera: Boolean(navigator.mediaDevices?.getUserMedia),
        nativeFormats: await nativeFormats(),
      });
      if (reader === 'NINGUNO') return fail(window.isSecureContext ? PROBLEMS.sinCamara : PROBLEMS.inseguro);
      if (!video.current || cancelled) return;
      setStarting(true);
      const start = reader === 'NAVEGADOR' ? startNative : startLibrary;
      const stopper = await start(video.current, seen);
      if (cancelled) stopper();
      else stop = stopper;
    })()
      .catch(() => fail(PROBLEMS.permiso))
      .finally(() => {
        if (!cancelled) setStarting(false);
      });
    return () => {
      cancelled = true;
      stop?.();
      waiting.current = null;
      setPending(null);
    };
  }, [on, seen]);

  return (
    <div className="ws-scan">
      <div className="ws-ident__actions">
        <button
          type="button"
          className="ws-button ws-button--outline ws-button--auto"
          onClick={() => {
            setProblem(null);
            setOn((value) => !value);
          }}
          disabled={disabled}
        >
          {on ? <CameraOff size={16} aria-hidden="true" /> : <Camera size={16} aria-hidden="true" />}
          {on ? 'Apagar cámara' : labels.start}
        </button>
      </div>
      {on ? <video ref={video} className="ws-scan__video" muted playsInline autoPlay aria-label="Vista de la cámara" /> : null}
      {on && starting ? <p className="ws-field__hint">Abriendo la cámara…</p> : null}
      {on && !starting && !pending ? <p className="ws-field__hint">{labels.hint}</p> : null}
      {pending ? (
        <div className="ws-scan__pending" aria-live="polite">
          <p>
            Leí <span className="ws-ident__code">{pending}</span>
          </p>
          <div className="ws-ident__actions">
            <button type="button" className="ws-button ws-button--primary" onClick={() => decide(true)} disabled={disabled}>
              <Check size={16} aria-hidden="true" /> {labels.confirm}
            </button>
            <button type="button" className="ws-button ws-button--outline" onClick={() => decide(false)}>
              <X size={16} aria-hidden="true" /> Descartar
            </button>
          </div>
        </div>
      ) : null}
      {problem ? <p className="ws-field__hint">{problem}</p> : null}
    </div>
  );
}
