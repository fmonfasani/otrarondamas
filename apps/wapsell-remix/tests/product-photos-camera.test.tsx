import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ProductPhotos } from '../app/components/panel/ProductPhotos';

const render = (canEdit: boolean, photos = 0) => {
  const router = createMemoryRouter([
    {
      path: '/',
      element: (
        <ProductPhotos
          productId="p1"
          canEdit={canEdit}
          photos={Array.from({ length: photos }, (_, i) => ({ id: `f${i}` })) as never}
        />
      ),
    },
  ]);
  return renderToStaticMarkup(<RouterProvider router={router} />);
};

// Owner 2026-12-25: in «Modificar producto», besides choosing files, take the photo with the camera.
describe('Product photos: take a photo with the camera', () => {
  it('offers «Sacar foto», which opens the back camera', () => {
    const html = render(true);
    expect(html).toContain('Sacar foto');
    expect(html).toContain('capture="environment"');
    expect(html).toContain('Subir fotos');
  });

  it('offers no camera to someone who cannot edit, nor when the product has all its photos', () => {
    expect(render(false)).not.toContain('Sacar foto');
    expect(render(true, 5)).not.toContain('Sacar foto');
  });
});
