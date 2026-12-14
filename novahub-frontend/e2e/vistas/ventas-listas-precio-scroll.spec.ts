import { test, expect } from '../helpers';
import type { Route } from '@playwright/test';

const lists = Array.from({ length: 12 }, (_, index) => ({
  id: `price-list-${index + 1}`,
  code: `LIST-${index + 1}`,
  name: index === 11 ? 'Lista institucional con nombre extenso para revisar el ajuste del encabezado' : `Lista ${index + 1}`,
  isDefault: index < 3,
  isActive: true,
}));
const productLists = lists.slice(0, 8);

const products = [{
  id: 'product-scroll-test',
  code: 'PRODUCTO-01',
  name: 'Producto de prueba para desplazamiento',
  salePrice: 120,
  costPrice: 80,
  itemType: 'PRODUCT',
  category: { id: 'category-1', name: 'Prueba' },
}];

const services = [{
  id: 'service-scroll-test',
  code: 'SERVICIO-01',
  name: 'Servicio de prueba para desplazamiento',
  salePrice: 240,
  costPrice: 160,
  itemType: 'SERVICE',
  category: { id: 'category-1', name: 'Prueba' },
}];

async function fulfillApiPreflight(route: Route) {
  if (route.request().method() !== 'OPTIONS') return false;
  const requestHeaders = route.request().headers()['access-control-request-headers'] || 'authorization,content-type';
  await route.fulfill({
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': requestHeaders,
      'access-control-allow-methods': 'GET, PATCH, OPTIONS',
    },
  });
  return true;
}

async function fulfillApiJson(route: Route, body: unknown) {
  await route.fulfill({
    status: 200,
    headers: { 'access-control-allow-origin': '*' },
    json: body,
  });
}

test.describe('Ventas - desplazamiento de la matriz de listas de precios', () => {
  test('desplaza las columnas de Servicios y Productos sin desbordar la página', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.route('**/api/sales/price-lists/matrix', async (route) => {
      if (await fulfillApiPreflight(route)) return;
      await fulfillApiJson(route, { lists: productLists, products, items: [] });
    });
    await page.route('**/api/sales/price-lists/services', async (route) => {
      if (await fulfillApiPreflight(route)) return;
      await fulfillApiJson(route, { lists, services, items: [] });
    });
    await page.route('**/api/user-preferences/view**', async (route) => {
      if (await fulfillApiPreflight(route)) return;
      if (route.request().method() === 'GET') {
        const viewKey = new URL(route.request().url()).searchParams.get('viewKey');
        await fulfillApiJson(route, {
          preferences: viewKey === 'sales.price-lists' ? { visibleColumnKeys: lists.map((list) => list.id) } : {},
          hasSavedPreferences: viewKey === 'sales.price-lists',
        });
        return;
      }
      const body = route.request().postDataJSON() as { preferences?: Record<string, unknown> };
      await fulfillApiJson(route, { preferences: body.preferences || {}, hasSavedPreferences: true });
    });

    await page.goto('/?m=ventas&sm=listas-precios');
    const matrix = page.locator('[data-tour="price-lists-matrix"]');
    await expect(matrix.getByRole('heading', { name: /Matriz de precios · Productos/i })).toBeVisible({ timeout: 30_000 });

    const checkHorizontalOverflow = async (lastListName: string) => {
      const scrollport = matrix.locator('[data-table-viewport-scroll="true"]');
      await expect.poll(() => scrollport.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      const moveRight = matrix.getByRole('button', { name: 'Desplazar una columna a la derecha' });
      for (let step = 0; step < lists.length + 4; step += 1) {
        if (await moveRight.isDisabled()) break;
        await moveRight.click();
      }
      await expect(moveRight).toBeDisabled();
      await expect(matrix.getByRole('columnheader').filter({ hasText: lastListName }).first()).toBeInViewport();
    };

    await page.getByRole('tab', { name: 'Servicios' }).click();
    await expect(matrix.getByText(services[0].name)).toBeVisible();
    await checkHorizontalOverflow(lists[11].name);

    await page.getByRole('tab', { name: 'Productos' }).click();
    await expect(matrix.getByText(products[0].name)).toBeVisible();
    await checkHorizontalOverflow(productLists[7].name);

    await page.setViewportSize({ width: 1024, height: 800 });
    await expect.poll(() => matrix.locator('[data-table-viewport-scroll="true"]').evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(matrix.locator('[aria-label="Matriz de precios en tarjetas"]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.setViewportSize({ width: 375, height: 850 });
    await expect(matrix.locator('[aria-label="Matriz de precios en tarjetas"]')).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
