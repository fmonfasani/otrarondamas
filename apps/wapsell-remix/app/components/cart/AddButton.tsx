import { Plus } from 'lucide-react';
import { useCartSummary } from '~/hooks/useCartSummary';
import { addOne } from '~/utils/cart-storage';
import { trackP02 } from '~/utils/tiendas';
import { announcePick } from './CartNotice';

/** What a card shows of a product, enough to have it in the cart. */
export type Pickable = {
  productoId: string;
  nombre: string;
  precio: string;
  foto: string | null;
  tienda: { nombre: string; slug: string };
};

/**
 * OR-B4-063 — «+»: this product goes to the cart from any screen, without entering its store. The
 * number says how many there already are.
 */
export function AddButton({ product }: Readonly<{ product: Pickable }>) {
  const { productoId, nombre, precio, foto, tienda } = product;
  const have = useCartSummary().byProduct[productoId] ?? 0;
  const label = `Agregar ${nombre} al carrito`;
  const add = () => {
    const ok = addOne(tienda.slug, { productoId, nombre, precio, foto, tienda: tienda.nombre });
    announcePick({ nombre, ok });
    trackP02('cart_product_added', { producto: productoId, tienda: tienda.slug, guardado: ok });
  };
  return (
    <button type="button" className="wk-add" onClick={add} aria-label={have > 0 ? `${label}, ya tenés ${have}` : label}>
      <span className="wk-add__face" aria-hidden="true">
        <Plus size={20} strokeWidth={2.4} />
      </span>
      {have > 0 ? (
        <span className="wk-add__have" aria-hidden="true">
          {have > 99 ? '99+' : have}
        </span>
      ) : null}
    </button>
  );
}
