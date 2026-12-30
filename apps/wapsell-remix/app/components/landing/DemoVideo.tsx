import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

/** The clips in public/landing/demo: the real panel, recorded with an example business (invented data). */
export type DemoClip = 'venta' | 'pedidos' | 'seguimiento' | 'sugerencia' | 'factura' | 'marca' | 'publicar';

/**
 * A silent clip of the panel that plays while it is on screen. It loads nothing until then, stays on
 * its picture with reduced motion, and can always be paused (WCAG 2.2.2).
 */
export function DemoVideo({ clip, label }: Readonly<{ clip: DemoClip; label: string }>) {
  const ref = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    stopped.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) video.pause();
        else if (!stopped.current) void video.play().catch(() => undefined);
      },
      { threshold: 0.35 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  const toggle = () => {
    const video = ref.current;
    if (!video) return;
    stopped.current = !video.paused;
    if (video.paused) void video.play().catch(() => undefined);
    else video.pause();
  };

  return (
    <div className="lp-video">
      <video
        ref={ref}
        src={`/landing/demo/${clip}.mp4`}
        poster={`/landing/demo/${clip}.webp`}
        width={1000}
        height={640}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button type="button" className="lp-video__toggle" onClick={toggle} aria-label={`${playing ? 'Pausar' : 'Reproducir'}: ${label}`}>
        {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
      </button>
    </div>
  );
}
