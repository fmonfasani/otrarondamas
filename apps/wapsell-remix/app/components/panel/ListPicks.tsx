import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

/** The most products one action takes: the API says the same (MAX_IDS). */
export const MAX_PICKED = 500;

export interface Picks {
  ids: readonly string[];
  /** Every result of the search, not only the ones marked (BR-SRC-010). */
  everything: boolean;
  count: number;
  has: (id: string) => boolean;
  toggle: (id: string) => void;
  /** Marks or unmarks every row in sight. */
  togglePage: () => void;
  pageMarked: boolean;
  /** «Elegir los 120»: offered once the whole page is marked and there is more behind it. */
  canPickAll: boolean;
  pickAll: () => void;
  clear: () => void;
}

/**
 * What is marked in a list. The marks stay when searching something else or changing page, so a
 * selection is put together in several searches; «every result» belongs to one search, so another
 * search ends it. `done` changes when an action went well: that starts again.
 */
export function usePicks(pageIds: readonly string[], total: number, search: string, done: unknown): Picks {
  const [ids, setIds] = useState<string[]>([]);
  const [everything, setEverything] = useState(false);
  useEffect(() => setEverything(false), [search]);
  useEffect(() => {
    setIds([]);
    setEverything(false);
  }, [done]);
  const pageMarked = pageIds.length > 0 && pageIds.every((id) => ids.includes(id));
  return {
    ids,
    everything,
    count: everything ? total : ids.length,
    has: (id) => everything || ids.includes(id),
    toggle: (id) => {
      setEverything(false);
      setIds((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
    },
    togglePage: () => {
      setEverything(false);
      setIds((now) => (pageMarked ? now.filter((id) => !pageIds.includes(id)) : [...new Set([...now, ...pageIds])]));
    },
    pageMarked,
    canPickAll: pageMarked && !everything && total > ids.length,
    pickAll: () => setEverything(true),
    clear: () => {
      setIds([]);
      setEverything(false);
    },
  };
}

/** The box at the left of the total that marks the rows in sight. */
export function PagePicker({ picks }: Readonly<{ picks: Picks }>) {
  return (
    <label className="ws-search__pick">
      <input type="checkbox" aria-label="Marcar todos los de la página" checked={picks.everything || picks.pageMarked} onChange={picks.togglePage} />
    </label>
  );
}

/** What goes with the action: the marked ones, or the search the API works out again (BR-SRC-011). */
export function PickedFields({ picks, search, name = 'producto' }: Readonly<{ picks: Picks; search: string; name?: string }>) {
  return picks.everything ? (
    <>
      <input type="hidden" name="todos" value="1" />
      <input type="hidden" name="filtros" value={search} />
    </>
  ) : (
    picks.ids.map((id) => <input key={id} type="hidden" name={name} value={id} />)
  );
}

/** The bar that stays in sight while something is marked: how many, every result, and the actions. */
export function PickBar({ picks, total, children }: Readonly<{ picks: Picks; total: number; children: ReactNode }>) {
  if (picks.count === 0) return null;
  return (
    <section className="ws-picked" aria-label="Productos elegidos">
      <span className="ws-picked__count" aria-live="polite">
        <b>{picks.count}</b> {picks.count === 1 ? 'elegido' : 'elegidos'}
      </span>
      {picks.canPickAll && (
        <button type="button" className="ws-picked__more" onClick={picks.pickAll}>
          Elegir los {total}
        </button>
      )}
      {children}
      <button type="button" className="ws-picked__more" onClick={picks.clear}>
        Cancelar
      </button>
    </section>
  );
}

/** Nothing to show: with filters on, the way out is one tap (BR-SRC-012). */
export function NothingFound({ clear, children }: Readonly<{ clear: string | null; children: ReactNode }>) {
  return (
    <div className="ws-empty">
      {clear === null ? (
        children
      ) : (
        <>
          <b>Nada coincide con lo que buscás.</b>
          <Link className="ws-button ws-button--outline ws-button--auto" to={clear} preventScrollReset>
            Limpiar todo
          </Link>
        </>
      )}
    </div>
  );
}
