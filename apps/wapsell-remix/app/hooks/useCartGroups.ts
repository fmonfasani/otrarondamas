import { useEffect, useRef, useState } from 'react';
import {
  askCart,
  byName,
  groupOf,
  groupToday,
  lineKept,
  lineShown,
  payable,
  type CartGroup,
  type CartLineShown,
  type CartStoreToday,
} from '~/utils/cart';
import { saveNow, saveSoon } from '~/utils/cart-saver';
import { rememberAccount, rememberStore, settleStoredCart, storedCarts, writeStoredCart } from '~/utils/cart-storage';
import { lineKey, mergeCarts } from '~/utils/store';

const keptLines = (group: CartGroup) => group.lineas.map((line) => lineKept(line, group.nombre));

/**
 * What the customer has on the page is in this browser right away, so nothing is lost if the
 * connection drops; once the account has it, the browser's copy goes.
 */
function keepHere(group: CartGroup) {
  writeStoredCart(group.slug, keptLines(group));
  if (group.hoy?.guardado) rememberStore(group.slug, group.lineas);
}

function keepAnswered(asked: CartGroup, answered: CartGroup) {
  const saved = answered.hoy?.guardado ?? false;
  settleStoredCart(asked.slug, keptLines(asked), saved ? [] : keptLines(answered));
  rememberStore(asked.slug, saved ? answered.lineas.filter((line) => line.estado !== 'NO_SE_VENDE') : []);
}

/** The account's carts with what this browser holds on top; those stores are still to be asked. */
function joined(saved: CartStoreToday[]): CartGroup[] {
  const groups = new Map(saved.map((store) => [store.slug, groupOf(store)]));
  for (const { slug, lines } of storedCarts()) {
    const account = groups.get(slug);
    const known = new Map(account?.lineas.map((line) => [lineKey(line), line]));
    const lineas = mergeCarts(lines, account ? keptLines(account) : []).map(
      (line): CartLineShown => ({ ...lineShown(line), ...known.get(lineKey(line)), cantidad: line.cantidad }),
    );
    const nombre = account?.nombre ?? lines.find((line) => line.tienda)?.tienda ?? slug;
    groups.set(slug, { slug, nombre, hoy: account?.hoy ?? null, lineas, cargando: true });
  }
  return byName([...groups.values()]);
}

/**
 * OR-B4-063 — «Tu carrito» on the page: the carts of the account (`saved`; null if they could not
 * be read) joined with what this browser holds. Every change shows at once and is saved behind.
 */
export function useCartGroups(saved: CartStoreToday[] | null) {
  // The server does not know what this browser holds: with nothing saved, the page waits to look.
  const [groups, setGroups] = useState<CartGroup[] | null>(saved?.length ? saved.map(groupOf) : null);
  const [unsaved, setUnsaved] = useState<readonly string[]>([]);
  /** What the page shows of each store now: the answer to something older is not for the screen. */
  const latest = useRef(new Map<string, CartGroup>());

  const show = (group: CartGroup) => {
    latest.current.set(group.slug, group);
    setGroups((all) => byName([...(all ?? []).filter((other) => other.slug !== group.slug), ...(group.lineas.length > 0 ? [group] : [])]));
  };

  const save = (group: CartGroup, wait?: number) => {
    const isLatest = () => latest.current.get(group.slug) === group;
    const run = async () => {
      try {
        const answered = groupToday(group, await askCart(group.slug, group.lineas));
        // Changed meanwhile: its own save comes right behind this one.
        if (!isLatest()) return;
        keepAnswered(group, answered);
        show(answered);
        setUnsaved((slugs) => slugs.filter((slug) => slug !== group.slug));
      } catch {
        if (isLatest()) setUnsaved((slugs) => [...new Set([...slugs, group.slug])]);
      }
    };
    saveSoon(group.slug, run, wait);
  };

  useEffect(() => {
    if (!saved) return;
    rememberAccount(saved);
    const all = joined(saved);
    latest.current = new Map(all.map((group) => [group.slug, group]));
    setGroups(all);
    for (const group of all.filter((g) => g.cargando)) {
      // From here on the customer sees the quantities: they are these, not «one more».
      keepHere(group);
      save(group, 0);
    }
  }, [saved]);

  const change = (group: CartGroup, lineas: CartLineShown[]) => {
    const changed = { ...group, lineas };
    show(changed);
    keepHere(changed);
    save(changed);
  };

  const retry = () => {
    for (const slug of unsaved) {
      const group = latest.current.get(slug);
      if (group) save(group, 0);
    }
  };

  /** Before going to pay: the last change is saved, and the store can sell all of it today. */
  const ready = async (slug: string) => {
    await saveNow(slug);
    const group = latest.current.get(slug);
    return group !== undefined && payable(group);
  };

  return { groups, change, ready, unsaved: unsaved.length > 0, retry };
}
