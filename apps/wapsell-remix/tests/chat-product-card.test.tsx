import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProductCardHead } from '~/components/chat/Media';
import { formatMoney } from '~/utils/format';

// Owner 2026-12-25: a product shared in the chat always shows its photo.
describe('chat product card', () => {
  it('shows the photo, the name and the price', () => {
    const html = renderToStaticMarkup(
      <ProductCardHead card={{ nombre: 'Alfajor triple', precio: '1500' }} photo="/panel/mensajes/adjunto/a1" />,
    );
    expect(html).toContain('<img class="chat-product__photo" src="/panel/mensajes/adjunto/a1" alt="Alfajor triple"');
    expect(html).toContain('Alfajor triple');
    expect(html).toContain('1.500');
    expect(html).not.toContain('Oferta');
  });

  it('with a discount: what the customer pays first, the list price crossed out, and «Oferta»', () => {
    const html = renderToStaticMarkup(
      <ProductCardHead card={{ nombre: 'Gaseosa', precio: '2000', precioFinal: '1600' }} photo={null} />,
    );
    expect(html).not.toContain('<img');
    expect(html).toContain(`<b>${formatMoney('1600')}</b> <s>${formatMoney('2000')}</s>`);
    expect(html).toContain('chat-product__offer">Oferta');
  });
});
