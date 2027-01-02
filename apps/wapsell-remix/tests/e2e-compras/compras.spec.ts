import { expect, test, type Page } from '@playwright/test';

/**
 * SSD-PROC-001 §37.3 step 8 (UAT-PROC-001): the purchase flow in the panel, end to end, against a
 * real API and database. A supplier is added, an order of 10 at $1.000 is issued and received
 * (the debt is born at reception, D-PROC-04), $4.000 is paid by transfer (D-PROC-07), 2 go back to
 * the supplier at the line's cost (D-PROC-08), and «A pagar» shows the $4.000 left. On every screen
 * the page fits the device's width.
 */
const EMAIL = process.env.E2E_OWNER_EMAIL ?? 'dueno-e2e@example.test';
const PASSWORD = process.env.E2E_OWNER_PASSWORD ?? '';
const PRODUCT = 'Fernet de prueba 750 ml';

/** Nothing on the page is wider than the screen (the Owner's phone report, 2026-12-28). */
async function fitsTheScreen(page: Page) {
  const { client, scroll } = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(scroll, 'la página se pasa de ancho').toBeLessThanOrEqual(client);
}

test('compra de punta a punta: proveedor, orden, recepción, pago, devolución y a pagar', async ({ page }, info) => {
  expect(PASSWORD, 'E2E_OWNER_PASSWORD').not.toBe('');
  const supplier = `Distribuidora E2E ${info.project.name} ${Date.now()}`;

  await test.step('entrar', async () => {
    await page.goto(`/es/auth/login?redirectTo=${encodeURIComponent('/panel/compras/proveedores')}`);
    await page.locator('input[name="email"]').fill(EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('input[name="password"]').press('Enter');
    await page.waitForURL(/\/panel\/compras\/proveedores/);
    await fitsTheScreen(page);
  });

  await test.step('agregar el proveedor', async () => {
    const card = page.locator('section', { hasText: 'Agregar proveedor' });
    await card.locator('input[name="nombre"]').fill(supplier);
    await card.getByRole('button', { name: 'Agregar' }).click();
    await expect(page.getByText(supplier).first()).toBeVisible();
  });

  await test.step('armar y emitir la orden', async () => {
    await page.goto('/panel/compras?nueva=1');
    const form = page.locator('section', { hasText: 'Nueva compra' });
    await form.locator('select[name="proveedorId"]').selectOption({ label: supplier });
    const product = form.locator('select[name="productoId"]').first();
    const value = await product.locator('option', { hasText: PRODUCT }).getAttribute('value');
    await product.selectOption(value ?? '');
    await form.locator('input[name="cantidad"]').first().fill('10');
    await form.locator('input[name="costo"]').first().fill('1000');
    await form.getByRole('button', { name: 'Guardar y emitir' }).click();
    await page.waitForURL(/\/panel\/compras\?c=/);
    await expect(page.getByRole('heading', { name: new RegExp(`Compra a ${supplier}`) })).toBeVisible();
    await fitsTheScreen(page);
  });

  await test.step('recibir lo que llegó: nace la deuda', async () => {
    await page.getByRole('button', { name: 'Registrar recepción' }).click();
    await expect(page.locator('#pay-title').locator('..')).toContainText(/Queda a pagar\s*\$\s*10\.000,00/);
  });

  await test.step('pagar $4.000 por transferencia', async () => {
    const pay = page.locator('#pay-title').locator('..');
    await pay.locator('input[name="monto"]').fill('4.000');
    await pay.locator('select[name="medio"]').selectOption('TRANSFERENCIA');
    await pay.locator('input[name="referencia"]').fill('OP-E2E-1');
    await pay.getByRole('button', { name: 'Pagar' }).click();
    await expect(pay).toContainText(/Vas a pagar \$\s*4\.000,00/);
    await pay.getByRole('button', { name: 'Confirmar pago' }).click();
    await expect(page.locator('.ws-success-note')).toContainText(/Pagaste \$\s*4\.000,00.*Queda a pagar \$\s*6\.000,00/);
  });

  await test.step('devolver 2 al proveedor: baja la deuda al costo de la línea', async () => {
    const back = page.locator('#return-title').locator('..');
    await back.locator('input[name="cantidad"]').fill('2');
    await back.locator('input[name="motivo"]').fill('Llegaron rotas');
    await back.getByRole('button', { name: 'Registrar devolución' }).click();
    await back.getByRole('button', { name: 'Confirmar devolución' }).click();
    await expect(page.locator('.ws-success-note')).toContainText(/Devolviste 2 unidades por \$\s*2\.000,00\. Queda a pagar \$\s*4\.000,00/);
    await fitsTheScreen(page);
  });

  await test.step('«A pagar» muestra lo que queda', async () => {
    await page.goto('/panel/compras/a-pagar');
    const row = page.locator('.ws-hit__row', { hasText: supplier });
    await expect(row).toContainText(/\$\s*4\.000,00/);
    await fitsTheScreen(page);
  });
});
