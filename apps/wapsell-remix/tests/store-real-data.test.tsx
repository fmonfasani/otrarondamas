import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { StoreProfileHeader } from '../app/components/tiendas/StoreProfile';
import { StoreRowCard } from '../app/components/tiendas/TiendasParts';
import type { ExplorerStore } from '../app/utils/explorer';

const store = (extra: Partial<ExplorerStore> = {}): ExplorerStore => ({
  nombre: 'Kiosco 24',
  slug: 'kiosco-24',
  rubro: 'Kiosco',
  ciudad: 'Rosario',
  provincia: null,
  descripcion: null,
  abiertoAhora: null,
  portada: { productoId: 'p1', fotoId: 'f1' },
  ofertas: 0,
  ...extra,
});
const text = (node: React.ReactNode) =>
  renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// OR-B4-064 — a store shows what it published and what its customers rated, and nothing else.
describe('Only real data of a store', () => {
  const card = (extra?: Partial<ExplorerStore>) => text(<StoreRowCard store={store(extra)} km={null} />);

  it('says on its card how it delivers and its stars', () => {
    expect(card({ entrega: { envio: true, retiro: false }, valoracion: { promedio: 4.5, opiniones: 2 } })).toBe(
      'K2 Kiosco 24 4,5 · 2 opiniones Kiosco · Rosario Envío a domicilio',
    );
    expect(card({ entrega: { envio: true, retiro: true }, valoracion: null })).toBe('K2 Kiosco 24 Kiosco · Rosario Envío a domicilio Retiro');
  });

  it('fills nothing in when nobody rated it or the API does not say how it delivers', () => {
    expect(card({ entrega: { envio: false, retiro: true } })).toBe('K2 Kiosco 24 Kiosco · Rosario Retiro');
    expect(card()).toBe('K2 Kiosco 24 Kiosco · Rosario');
  });

  // Owner 2026-12-25: the card always shows the store's own logo (above, its initials «K2»
  // on its palette when it set none), never a photo of one of its products.
  it('shows the store logo it uploaded, never a product photo', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <StoreRowCard
          store={store({ marca: { paleta: { id: 'azul', nombre: 'Azul', primario: '#1d3f8f', sobrePrimario: '#fff', suave: '#eef' }, logo: { tipo: 'IMAGEN', version: 'v7' } } })}
          km={null}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('src="/tienda/kiosco-24/logo?v=v7"');
    expect(html).toContain('alt="Logo de Kiosco 24"');
    expect(html).not.toContain('/foto/');
  });

  it('shows inside the store the same stars, or none', () => {
    const header = (ratings: Parameters<typeof StoreProfileHeader>[0]['ratings']) =>
      text(<StoreProfileHeader store={{ nombre: 'Kiosco 24', slug: 'kiosco-24', entrega: { envio: true, retiro: true } }} tab="catalogo" ratings={ratings} />);
    const none = header({ promedio: null, cantidad: 0, recientes: [] });
    expect(none).toContain('Kiosco 24 Envío a domicilio · Retiro en el local Escribir a la tienda');
    expect(none).not.toMatch(/\d+ opini|\d+ min|muestra/i);
    expect(header({ promedio: 4.5, cantidad: 2, recientes: [] })).toContain('Kiosco 24 4,5 · 2 opiniones Envío a domicilio');
  });
});
