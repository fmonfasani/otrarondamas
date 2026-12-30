import { useEffect, useRef } from 'react';
import { Play, X } from 'lucide-react';

/** «Ver demo»: the one-minute tour in a dialog. Closing it stops the video. */
export function DemoDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  // A click on the backdrop also closes it (the keyboard has Escape and the close button).
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onClick = (event: MouseEvent) => {
      if (event.target === el) el.close();
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, []);

  const open = () => {
    dialog.current?.showModal();
    void video.current?.play().catch(() => undefined);
  };

  return (
    <>
      <button type="button" className="lp-btn lp-btn--ghost lp-btn--lg" onClick={open}>
        <span className="lp-play" aria-hidden="true"><Play size={12} /></span> Ver demo (1 min y medio)
      </button>
      <dialog
        ref={dialog}
        className="lp-demo"
        aria-label="Demo de Wapsell"
        onClose={() => video.current?.pause()}
      >
        <button type="button" className="lp-demo__close" onClick={() => dialog.current?.close()} aria-label="Cerrar la demo">
          <X size={20} aria-hidden="true" />
        </button>
        <video ref={video} src="/landing/demo/demo.mp4" poster="/landing/demo/demo.webp" width={1600} height={1000} controls muted playsInline preload="none" />
      </dialog>
    </>
  );
}
