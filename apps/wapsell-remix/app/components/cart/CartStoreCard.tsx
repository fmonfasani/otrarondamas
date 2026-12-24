import { Link } from 'react-router';
import { ChevronRight, Minus, Plus, Trash2 } from 'lucide-react';
import { UnblockButton } from '~/components/customer/Blocks';
import { BrandMark } from '~/components/brand/BrandMark';
import { deliveryText, groupTotal, lineNotice, roomFor, type CartGroup, type CartLineShown } from '~/utils/cart';
import { formatMoney } from '~/utils/format';
import { storeLogoUrl } from '~/utils/marca';
import { lineKey } from '~/utils/store';
import { productHref, storePhotoSrc } from '~/utils/store-browse';

const PER: Record<string, string> = { KILOGRAMO: 'el kg', LITRO: 'el litro', METRO: 'el metro' };
const SHORT: Record<string, string> = { KILOGRAMO: ' kg', LITRO: ' l', METRO: ' m' };
const quantity = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });

type Props = Readonly<{
  group: CartGroup;
  payTo: string;
  /** Its last change is being saved before going to pay. */
  leaving: boolean;
  onChange: (lineas: CartLineShown[]) => void;
  onPay: (event: React.MouseEvent) => void;
}>;

/** One store of «Tu carrito»: what was picked there, and its own way to pay (OR-B4-063). */
export function CartStoreCard({ group, payTo, leaving, onChange, onPay }: Props) {
  const { slug, nombre, hoy, lineas, cargando } = group;
  const logo = hoy?.marca.logo;
  const about = [hoy && openText(hoy.abiertoAhora), hoy && deliveryText(hoy.entrega)].filter(Boolean).join(' · ');
  const set = (line: CartLineShown, cantidad: number) =>
    onChange(cantidad > 0 ? lineas.map((other) => (other === line ? { ...line, cantidad, bajo: false } : other)) : lineas.filter((other) => other !== line));

  return (
    <section className="wk-store" aria-label={nombre} aria-busy={cargando}>
      <Link to={`/tienda/${slug}`} className="wk-store__head">
        <BrandMark logo={logo} paleta={hoy?.marca.paleta} nombre={nombre} src={logo?.tipo === 'IMAGEN' ? storeLogoUrl(slug, logo.version) : null} size={40} />
        <span>
          <b>{nombre}</b>
          {about ? <small>{about}</small> : null}
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </Link>
      <ul className="wk-lines">
        {lineas.map((line) => (
          <CartLineRow key={lineKey(line)} slug={slug} line={line} room={roomFor(line, lineas)} onSet={(cantidad) => set(line, cantidad)} />
        ))}
      </ul>
      <CartStoreFoot group={group} payTo={payTo} leaving={leaving} onPay={onPay} onClear={() => onChange(lineas.filter((line) => line.estado === 'OK'))} />
    </section>
  );
}

function openText(open: boolean | null) {
  if (open === null) return null;
  return open ? 'Abierto' : 'Cerrado ahora';
}

function CartLineRow({ slug, line, room, onSet }: Readonly<{ slug: string; line: CartLineShown; room: number; onSet: (cantidad: number) => void }>) {
  const { productoId, nombre, presentacion, cantidad, precio, precioSinDescuento, unidadBase } = line;
  const ok = line.estado === 'OK';
  // The store no longer shows this product: neither its page nor its photo open.
  const gone = line.estado === 'NO_SE_VENDE';
  const notice = lineNotice(line);
  const unit = presentacion ? '' : unidadBase;
  const name = presentacion ? `${nombre}, ${presentacion}` : nombre;
  return (
    <li className={`wk-line${ok ? '' : ' is-gone'}`}>
      <LinePhoto src={line.foto && !gone ? storePhotoSrc(slug, productoId, line.foto) : null} nombre={nombre} />
      <div className="wk-line__body">
        <div className="wk-line__name">
          {gone ? <b>{nombre}</b> : <Link to={productHref(slug, productoId)}>{nombre}</Link>}
          <button type="button" onClick={() => onSet(0)} aria-label={`Quitar ${name} del carrito`}>
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
        {presentacion ? <small>{presentacion}</small> : null}
        {ok ? (
          <span className="wk-line__price">
            {formatMoney(precio)} {PER[unit] ?? 'c/u'} {precioSinDescuento ? <del>{formatMoney(precioSinDescuento)}</del> : null}
          </span>
        ) : null}
        {notice ? <small className={ok ? 'wk-line__few' : 'wk-line__alert'}>{notice}</small> : null}
        {ok ? (
          <div className="wk-line__row">
            <span className="wk-steps">
              <button type="button" onClick={() => onSet(cantidad - 1)} aria-label={cantidad > 1 ? `Uno menos de ${name}` : `Quitar ${name}`}>
                <Minus size={16} aria-hidden="true" />
              </button>
              <output aria-label={`Cantidad de ${name}`}>
                {quantity.format(cantidad)}
                {SHORT[unit] ?? ''}
              </output>
              <button type="button" onClick={() => onSet(cantidad + 1)} disabled={room < 1} aria-label={`Uno más de ${name}`}>
                <Plus size={16} aria-hidden="true" />
              </button>
            </span>
            <b className="wk-line__amount">{formatMoney(Number(precio) * cantidad)}</b>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function LinePhoto({ src, nombre }: Readonly<{ src: string | null; nombre: string }>) {
  return (
    <span className="wk-line__photo">
      {src ? <img src={src} alt="" loading="lazy" /> : <span aria-hidden="true">{nombre.charAt(0).toUpperCase()}</span>}
    </span>
  );
}

type FootProps = Pick<Props, 'group' | 'payTo' | 'leaving' | 'onPay'> & Readonly<{ onClear: () => void }>;

/** One thing to do at a time: take out what is gone, write to a store that does not charge online, or pay. */
function CartStoreFoot({ group, payTo, leaving, onPay, onClear }: FootProps) {
  const { slug, nombre, hoy, lineas, cargando } = group;
  if (!hoy && !cargando) {
    return (
      <div className="wk-store__foot">
        <p>Este negocio ya no está en Wapsell.</p>
        <button type="button" className="wc-button wc-button--ghost" onClick={onClear}>
          Quitar del carrito
        </button>
      </div>
    );
  }
  if (hoy?.bloqueada) {
    return (
      <div className="wk-store__foot">
        <p>Bloqueaste a esta tienda. Desbloqueala para comprarle.</p>
        <UnblockButton tienda={slug} desde="carrito" nombre={nombre} />
      </div>
    );
  }
  if (lineas.some((line) => line.estado !== 'OK')) {
    const nothingLeft = lineas.every((line) => line.estado !== 'OK');
    return (
      <div className="wk-store__foot">
        <p>{(nothingLeft && hoy?.noCobra) || 'Hay productos que hoy no se pueden comprar. Sacalos para seguir.'}</p>
        <button type="button" className="wc-button" onClick={onClear}>
          Quitar lo que no hay
        </button>
      </div>
    );
  }
  return (
    <div className="wk-store__foot">
      <p className="wk-store__total">
        <span>Subtotal</span> <strong>{formatMoney(groupTotal(group))}</strong>
      </p>
      {hoy?.noCobra ? (
        <>
          <p>{hoy.noCobra}</p>
          <Link className="wc-button wc-button--ghost" to={`/tienda/${slug}/chat`}>
            Escribirle a {nombre}
          </Link>
        </>
      ) : (
        <Link className="wc-button wk-pay" to={payTo} onClick={onPay} aria-disabled={cargando || leaving} aria-label={`Ir a pagar en ${nombre}`}>
          {leaving ? 'Un momento…' : 'Ir a pagar'}
        </Link>
      )}
    </div>
  );
}
