import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';

/** The browser's barcode reader (Chrome on Android, desktop Chrome/Edge); absent on iOS Safari. */
type Detected = { rawValue: string };
type BarcodeDetectorLike = { detect(source: HTMLVideoElement): Promise<Detected[]> };
type BarcodeDetectorCtor = new (options: { formats: string[] }) => BarcodeDetectorLike;

const FORMATS = ['qr_code', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39'];
/** The same code read again within this time counts once (the camera sees it many times a second). */
export const SAME_CODE_MS = 1500;

function detectorClass(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined') return null;
  return ((window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector ?? null);
}

/**
 * SSD-INV-QR-001 §11 Vista 4: reads QR and barcodes with the phone's camera and hands each code to
 * `onCode`. Uses the browser's own reader; where there is none it says so, and the scanner gun or
 * the code field still work. The camera turns on only when the person asks.
 */
export function CameraScanner({ onCode, disabled }: Readonly<{ onCode: (code: string) => void; disabled?: boolean }>) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const last = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const handler = useRef(onCode);
  handler.current = onCode;

  useEffect(() => {
    if (!on) return;
    const Detector = detectorClass();
    if (!Detector) {
      setProblem('Este navegador no lee códigos con la cámara. Usá la pistola lectora o escribí el código.');
      setOn(false);
      return;
    }
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let stopped = false;
    const detector = new Detector({ formats: FORMATS });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(async (media) => {
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = media;
        if (!video.current) return;
        video.current.srcObject = media;
        await video.current.play();
        timer = setInterval(async () => {
          if (!video.current || video.current.readyState < 2) return;
          const found = await detector.detect(video.current).catch(() => []);
          const code = found[0]?.rawValue?.trim();
          if (!code) return;
          const now = Date.now();
          if (code === last.current.code && now - last.current.at < SAME_CODE_MS) return;
          last.current = { code, at: now };
          handler.current(code);
        }, 250);
      })
      .catch(() => {
        setProblem('No pudimos usar la cámara. Revisá el permiso de cámara del navegador.');
        setOn(false);
      });
    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [on]);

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
          {on ? 'Apagar cámara' : 'Escanear con la cámara'}
        </button>
      </div>
      {on ? <video ref={video} className="ws-scan__video" muted playsInline aria-label="Vista de la cámara" /> : null}
      {problem ? <p className="ws-field__hint">{problem}</p> : null}
    </div>
  );
}
