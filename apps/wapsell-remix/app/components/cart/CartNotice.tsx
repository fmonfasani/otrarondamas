import { useEffect, useState } from 'react';
import { Link } from 'react-router';

const PICKED = 'wapsell:carrito';
const SHOWN_MS = 4000;
/** There is something to read, and maybe to do. */
const PROBLEM_MS = 8000;

/** `motivo`: why it could not be added, when the screen knows. */
type Pick = { nombre: string; ok: boolean; motivo?: string };

export const announcePick = (pick: Pick) => window.dispatchEvent(new CustomEvent<Pick>(PICKED, { detail: pick }));

/** OR-B4-063 — after adding a product on any screen, says for a moment that it is in the cart, right above the bar. */
export function CartNotice() {
  const [pick, setPick] = useState<Pick | null>(null);
  useEffect(() => {
    let timer = 0;
    const show = (event: Event) => {
      const { detail } = event as CustomEvent<Pick>;
      window.clearTimeout(timer);
      setPick(detail);
      timer = window.setTimeout(() => setPick(null), detail.ok ? SHOWN_MS : PROBLEM_MS);
    };
    window.addEventListener(PICKED, show);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(PICKED, show);
    };
  }, []);
  return (
    <output className="wk-notice">
      {pick ? (
        <span className="wk-notice__card">
          {pick.ok ? (
            <>
              <span>
                <b>{pick.nombre}</b> está en tu carrito
              </span>
              <Link to="/carrito" onClick={() => setPick(null)}>
                Ver carrito
              </Link>
            </>
          ) : (
            <span>
              {pick.motivo ?? (
                <>
                  No pudimos agregar <b>{pick.nombre}</b>. Entrá a la tienda y probá desde ahí.
                </>
              )}
            </span>
          )}
        </span>
      ) : null}
    </output>
  );
}
