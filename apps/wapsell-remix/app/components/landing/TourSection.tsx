import { Boxes, CheckCircle2, KeyRound, MapPin, ReceiptText, ShoppingCart, Timer, Truck } from 'lucide-react';
import { DemoVideo } from './DemoVideo';

/** The daily work, shown with the real panel: what each clip shows is what the panel does today. */
export function TourSection() {
  return (
    <section id="recorrido" className="lp-section lp-tour" aria-labelledby="lp-tour-title">
      <div className="lp-inner lp-intro">
        <p className="lp-eyebrow">ASÍ SE USA</p>
        <h2 id="lp-tour-title" className="lp-title">Tu día de trabajo, <em>sin vueltas.</em></h2>
        <p className="lp-lead">Esto es Wapsell por dentro, con un negocio de ejemplo.</p>
      </div>
      <div className="lp-inner lp-split lp-split--video">
        <div className="lp-intro lp-intro--left">
          <h3 className="lp-tour__title">Cobrá en el mostrador en segundos</h3>
          <ul className="lp-checks lp-checks--col">
            <li><ShoppingCart size={18} aria-hidden="true" /> Buscás el producto y lo agregás</li>
            <li><ReceiptText size={18} aria-hidden="true" /> Elegís cómo paga y ves el vuelto</li>
            <li><Boxes size={18} aria-hidden="true" /> El stock se descuenta solo</li>
          </ul>
        </div>
        <DemoVideo clip="venta" label="Una venta en el mostrador, de la búsqueda al comprobante" />
      </div>
      <div className="lp-inner lp-split lp-split--video lp-split--flip">
        <div className="lp-intro lp-intro--left">
          <h3 className="lp-tour__title">Seguí cada pedido en el mapa</h3>
          <ul className="lp-checks lp-checks--col">
            <li><MapPin size={18} aria-hidden="true" /> Vos y quien compra ven por dónde viene</li>
            <li><Timer size={18} aria-hidden="true" /> El tiempo estimado se actualiza en el camino</li>
            <li><KeyRound size={18} aria-hidden="true" /> Se entrega con un código, sin confusiones</li>
          </ul>
        </div>
        <DemoVideo clip="seguimiento" label="Un pedido en camino, visto por quien compra y por quien reparte, hasta la entrega con código" />
      </div>
      <div className="lp-inner lp-split lp-split--video">
        <div className="lp-intro lp-intro--left">
          <h3 className="lp-tour__title">Sabé qué reponer y a quién pedirle</h3>
          <ul className="lp-checks lp-checks--col">
            <li><Boxes size={18} aria-hidden="true" /> Ves lo que quedó debajo de tu stock mínimo</li>
            <li><CheckCircle2 size={18} aria-hidden="true" /> Wapsell sugiere cuánto pedir y vos lo ajustás</li>
            <li><Truck size={18} aria-hidden="true" /> La orden se arma por proveedor</li>
          </ul>
        </div>
        <DemoVideo clip="sugerencia" label="La sugerencia de compra se convierte en una orden al proveedor" />
      </div>
    </section>
  );
}
