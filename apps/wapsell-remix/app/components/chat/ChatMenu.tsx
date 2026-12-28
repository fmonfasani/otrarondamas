import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const NARROW = '(max-width: 640px)';

const isNarrow = () => typeof window !== 'undefined' && window.matchMedia(NARROW).matches;

/**
 * The «+» menu of the chat composer, for the store and the panel. On a phone it is a sheet that
 * rises from the bottom over a dimmed screen (big round icons, four per row), drawn at the end of
 * the page so no container can clip it or keep it under the bottom bar. On a wider screen it is a
 * small list over the button. Tapping outside or pressing Escape closes it.
 *
 * It only ever opens after a tap, so it is never rendered on the server.
 */
export function ChatMenu({
  onClose,
  children,
}: Readonly<{ onClose: () => void; children: ReactNode }>) {
  const [narrow, setNarrow] = useState(isNarrow);

  useEffect(() => {
    const media = window.matchMedia(NARROW);
    const follow = () => setNarrow(media.matches);
    media.addEventListener('change', follow);
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', close);
    return () => {
      media.removeEventListener('change', follow);
      window.removeEventListener('keydown', close);
    };
  }, [onClose]);

  const menu = (
    <>
      <button
        type="button"
        className="chat-menu-backdrop"
        aria-label="Cerrar opciones"
        onClick={onClose}
      />
      <div className={`chat-menu${narrow ? ' chat-menu--sheet' : ''}`} role="menu" aria-label="Enviar o hacer">
        {children}
      </div>
    </>
  );
  return narrow ? createPortal(<div className="chat-menu-layer">{menu}</div>, document.body) : menu;
}
