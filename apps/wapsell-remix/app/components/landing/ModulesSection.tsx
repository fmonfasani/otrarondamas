import { BarChart3, Boxes, MessagesSquare, ShoppingCart, Truck, Users, Wallet } from 'lucide-react';

/** One card per area of the product, as in the brand carousel. */
const MODULES = [
  { icon: MessagesSquare, tag: 'Mensajería y ventas', title: 'Conversaciones que se convierten en ventas', body: 'Compartí productos en el chat, armá el carrito del cliente y creá el pedido desde la conversación.' },
  { icon: ShoppingCart, tag: 'Tienda online', title: 'Vendé las 24 horas', body: 'Tu catálogo online con ofertas, destacados y fotos. El cliente compra y paga cuando quiere.' },
  { icon: Boxes, tag: 'Inventario', title: 'Controlá tu stock y evitá quiebres', body: 'Stock por lote, vencimientos, alertas de stock bajo y reservas al confirmar cada pedido.' },
  { icon: Wallet, tag: 'Pagos y caja', title: 'Cobrá fácil y mantené el orden', body: 'Efectivo, transferencia, QR y Mercado Pago. Caja con apertura, movimientos y arqueo.' },
  { icon: Users, tag: 'Clientes', title: 'Conocé a tus clientes', body: 'Historial de compras, mayoristas, niveles y la conversación de cada cliente en un lugar.' },
  { icon: Truck, tag: 'Entregas', title: 'Seguí cada entrega en tiempo real', body: 'Tus repartidores, el pedido en el mapa y la entrega confirmada con el código del cliente.' },
  { icon: BarChart3, tag: 'Reportes', title: 'Convertí tus datos en decisiones', body: 'Ventas, productos y caja en reportes claros para saber qué funciona.' },
];

export function ModulesSection() {
  return (
    <section id="funciones" className="lp-section lp-section--tint" aria-labelledby="lp-modules-title">
      <div className="lp-inner lp-intro">
        <p className="lp-eyebrow">TODO TU NEGOCIO</p>
        <h2 id="lp-modules-title" className="lp-title">Tienda, ventas y stock en <em>un solo lugar.</em></h2>
        <p className="lp-lead">Lo que vendés en el mostrador, en el chat y en la tienda online sale del mismo stock y entra a la misma caja.</p>
      </div>
      <div className="lp-inner lp-modules">
        {MODULES.map(({ icon: Icon, tag, title, body }) => (
          <article className="lp-module" key={tag}>
            <span className="lp-module__tag"><Icon size={16} aria-hidden="true" /> {tag}</span>
            <h3>{title}</h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
