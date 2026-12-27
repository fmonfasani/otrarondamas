import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrderCard } from '~/components/chat/OrderCard';
import type { OrderCardData } from '~/utils/order-card';

// Owner 2026-12-25: the order card in the chat shows each product with its photo.
describe('order card photos', () => {
  const card: OrderCardData = {
    tipo: 'pedido',
    id: 'card-1',
    pedidoId: 'pedido-1',
    numero: 7,
    estado: 'CONFIRMADO',
    total: '3500.00',
    items: [
      { producto: 'Alfajor triple', cantidad: 2, productoId: 'p-1', foto: true },
      { producto: 'Yerba 1 kg', cantidad: 1, productoId: 'p-2', foto: false },
    ],
  };

  it('a product with a photo shows it; one without gets a box with an icon', () => {
    const html = renderToStaticMarkup(
      <OrderCard card={card} time="10:30" photo={(id) => `/panel/mensajes/adjunto/card-1?producto=${id}`} />,
    );
    expect(html).toContain('<img class="order-card__thumb" src="/panel/mensajes/adjunto/card-1?producto=p-1"');
    expect(html).not.toContain('producto=p-2');
    expect(html.match(/order-card__thumb/g)).toHaveLength(2);
    expect(html).toContain('Alfajor triple');
  });

  it('without a photo address (older screens) no product asks for one', () => {
    const html = renderToStaticMarkup(<OrderCard card={card} time="10:30" />);
    expect(html).not.toContain('<img');
  });
});
