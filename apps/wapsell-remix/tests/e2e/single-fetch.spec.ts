import { expect, test } from '@playwright/test';

test.describe('Single Fetch', () => {
  test('loads route loader data through one client-side .data request', async ({ page }) => {
    await page.goto('/es/auth/login');
    await expect(page.getByRole('heading', { name: /Ingresá a Wapsell/i })).toBeVisible();
    // The heading is server-rendered; wait for hydration before exercising the client-side Link.
    await page.waitForLoadState('networkidle');

    const dataRequestPromise = page.waitForRequest((request) => {
      const url = new URL(request.url());
      return request.method() === 'GET' && url.pathname.endsWith('.data');
    });

    // This is the real React Router Link rendered by LoginForm, not a document navigation.
    await page.getByRole('link', { name: 'Registrate' }).click();

    const dataRequest = await dataRequestPromise;
    expect(new URL(dataRequest.url()).pathname).toBe('/registro.data');

    await expect(page).toHaveURL(/\/registro$/);
    await expect(page.getByRole('heading', { name: /Comprá en tu negocio más cercano/i })).toBeVisible();
    await expect(page.locator('input[name="nombre"]')).toBeVisible();
  });

  test('returns route loader cache headers in a Single Fetch data response', async ({ page }) => {
    // Delivery quote always emits its cache policy, including when the optional quote API is down.
    // This isolates the Single Fetch transport contract without relying on a live API or fake
    // parent/child route nesting: the flat route convention makes these two routes siblings.
    await page.goto('/es/auth/login');

    const result = await page.evaluate(async () => {
      const response = await fetch('/tienda/single-fetch-contract/envio.data?lat=-34.6037&lng=-58.3816');
      return {
        status: response.status,
        cacheControl: response.headers.get('Cache-Control'),
        contentType: response.headers.get('Content-Type'),
      };
    });

    expect(result.status).toBe(200);
    expect(result.cacheControl).toBe('private, max-age=60');
    expect(result.contentType).toBe('text/x-script');
  });
});
