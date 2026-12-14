import type { ProductVariant } from '../types/variants';
import { getCurrencyDecimalPlaces } from './currency';

export interface SalesPriceListMatrix {
  lists: any[];
  products: any[];
  items: any[];
}

/** Normaliza respuestas directas y respuestas envueltas por la API. */
export function unwrapSalesPriceListMatrix(response: any): SalesPriceListMatrix {
  let value = response?.data && !Array.isArray(response.data) ? response.data : response;
  if (value?.data && !Array.isArray(value.data) && !value.lists) value = value.data;
  return {
    lists: Array.isArray(value?.lists) ? value.lists : [],
    products: Array.isArray(value?.products) ? value.products : [],
    items: Array.isArray(value?.items) ? value.items : [],
  };
}

export function sameSalesId(left: unknown, right: unknown): boolean {
  return Boolean(left) && Boolean(right) && String(left) === String(right);
}

/**
 * Indica si la lista tiene un precio guardado para el producto/servicio.
 * Para variantes, el precio del producto padre también cuenta como heredado.
 * La existencia de la fila es suficiente: un precio explícito de cero también
 * está configurado.
 */
export function hasConfiguredSalesPriceListPrice(
  items: any[] = [],
  priceListId: unknown,
  productIds: unknown | unknown[],
  variantId?: unknown,
): boolean {
  const candidateProductIds = new Set(
    (Array.isArray(productIds) ? productIds : [productIds])
      .filter(Boolean)
      .map((id) => String(id)),
  );
  if (!priceListId || !candidateProductIds.size) return false;

  const matchesListAndProduct = (item: any) => {
    const itemProductId = item?.productId ?? item?.product?.id;
    return sameSalesId(item?.priceListId, priceListId)
      && candidateProductIds.has(String(itemProductId || ''));
  };
  const isParentPrice = (item: any) => {
    const itemVariantId = item?.variantId ?? item?.variant?.id;
    return itemVariantId === null || itemVariantId === undefined || itemVariantId === '';
  };

  if (variantId) {
    const hasVariantPrice = items.some((item) =>
      matchesListAndProduct(item)
      && sameSalesId(item?.variantId ?? item?.variant?.id, variantId),
    );
    if (hasVariantPrice) return true;
  }

  return items.some((item) => matchesListAndProduct(item) && isParentPrice(item));
}

/**
 * Identifica la lista efectiva de una línea. Las líneas que no traen una
 * lista propia heredan la lista del documento o del cliente.
 */
export function getSalesLinePriceListId(item: any, fallbackPriceListId?: string | null): string | null {
  const value = item?.priceListId || fallbackPriceListId || '';
  return String(value).trim() || null;
}

/** No permite repetir producto+lista, excluyendo la línea que se está editando. */
export function hasSalesProductPriceListConflict(
  items: any[] = [],
  productId: unknown,
  priceListId: unknown,
  excludeIndex = -1,
  fallbackPriceListId?: string | null,
  variantId?: unknown,
  destinationPriceId?: string | null,
): boolean {
  if (!productId || !priceListId) return false;
  return items.some((item, index) =>
    index !== excludeIndex
    && String(item?.itemType || '').toUpperCase() !== 'SERVICE'
    && sameSalesId(item?.productId, productId)
    && String(item?.variantId || '') === String(variantId || '')
    && (item.destinationPriceId || null) === (destinationPriceId || null)
    && sameSalesId(getSalesLinePriceListId(item, fallbackPriceListId), priceListId),
  );
}

/** Detecta conflictos dentro de un documento ya construido, por ejemplo al
 * cambiar el cliente y aplicar su lista a todas las líneas de productos. */
export function hasSalesProductPriceListConflicts(
  items: any[] = [],
  fallbackPriceListId?: string | null,
): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item?.productId || String(item?.itemType || '').toUpperCase() === 'SERVICE') continue;
    const priceListId = getSalesLinePriceListId(item, fallbackPriceListId);
    if (!priceListId) continue;
    const key = `${String(item.productId)}:${String(item?.variantId || '')}:${priceListId}:${item.destinationPriceId || ''}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

/** Formato visual único para importes de Ventas: 44,999.00. */
export function formatSalesAmount(value: unknown): string {
  const amount = Number(value || 0);
  return (Number.isFinite(amount) ? amount : 0).toLocaleString('en-US', {
    minimumFractionDigits: getCurrencyDecimalPlaces(),
    maximumFractionDigits: getCurrencyDecimalPlaces(),
  });
}

/**
 * Precio de catálogo de un producto expresado en la moneda del documento.
 * Un producto registrado en dólares conserva su precio original cuando el documento también es en dólares: no se pasa
 * por córdobas ni por la tasa del día (eso hacía perder centavos y cambiaba el precio que se registró).
 */
export function getCatalogUnitPrice(product: any, currency: unknown = 'NIO', exchangeRate: unknown = 1): number {
  const docCurrency = String(currency || 'NIO').toUpperCase();
  const productCurrency = String(product?.priceCurrency || 'NIO').toUpperCase();
  const original = Number(product?.salePriceOriginal);
  if (docCurrency === 'USD' && productCurrency === 'USD' && Number.isFinite(original) && original > 0) return original;
  const rawBase = Number(product?.salePrice ?? product?.price ?? 0);
  const base = Number.isFinite(rawBase) ? rawBase : 0;
  return docCurrency === 'USD' ? base / Math.max(Number(exchangeRate) || 1, 0.000001) : base;
}

/** Devuelve el precio expresado en la moneda del documento. */
export function getSalesUnitPrice(item: any, currency = 'NIO', exchangeRate = 1): number | undefined {
  // Si el precio se registró en dólares y el documento es en dólares, se respeta tal cual (sin ida y vuelta por córdobas).
  const ownPrice = Number(item?.price);
  if (String(currency).toUpperCase() === 'USD' && String(item?.currency || 'NIO').toUpperCase() === 'USD' && Number.isFinite(ownPrice) && ownPrice > 0) return ownPrice;
  let basePrice = Number(item?.basePrice);
  if (!(basePrice > 0) && Number(item?.price) > 0) {
    const listCurrency = String(item?.currency || 'NIO').toUpperCase();
    const listExchangeRate = Math.max(Number(item?.exchangeRate) || 1, 0.000001);
    basePrice = listCurrency === 'USD' ? Number(item.price) * listExchangeRate : Number(item.price);
  }
  if (!Number.isFinite(basePrice) || basePrice < 0) return undefined;
  return String(currency).toUpperCase() === 'USD'
    ? basePrice / Math.max(Number(exchangeRate) || 1, 0.000001)
    : basePrice;
}

/**
 * Resuelve el precio para un producto/variante en una lista de precios.
 * Prioridad: precio de variante → precio del producto padre → undefined.
 */
export function resolveVariantPrice(
  items: any[],
  priceListId: string,
  productId: string,
  variantId?: string | null,
  allowZero = false,
): { price: number; basePrice: number; currency: string; exchangeRate: number; isVariantPrice: boolean } | undefined {
  const hasValidPrice = (item: any) => Number.isFinite(Number(item?.basePrice))
    && (allowZero ? Number(item.basePrice) >= 0 : Number(item.basePrice) > 0);
  if (variantId) {
    const variantItem = items.find(
      (item) =>
        sameSalesId(item.priceListId, priceListId) &&
        sameSalesId(item.productId, productId) &&
        sameSalesId(item.variantId, variantId)
    );
    if (variantItem && hasValidPrice(variantItem)) {
      return {
        price: Number(variantItem.price),
        basePrice: Number(variantItem.basePrice),
        currency: variantItem.currency || 'NIO',
        exchangeRate: Number(variantItem.exchangeRate) || 1,
        isVariantPrice: true,
      };
    }
  }

  const parentItem = items.find(
    (item) =>
      sameSalesId(item.priceListId, priceListId) &&
      sameSalesId(item.productId, productId) &&
      (!item.variantId || item.variantId === null)
  );
  if (parentItem && hasValidPrice(parentItem)) {
    return {
      price: Number(parentItem.price),
      basePrice: Number(parentItem.basePrice),
      currency: parentItem.currency || 'NIO',
      exchangeRate: Number(parentItem.exchangeRate) || 1,
      isVariantPrice: false,
    };
  }

  return undefined;
}

/**
 * Resuelve el precio para POS: busca precio de variante, luego del padre.
 * Retorna el precio en la moneda de visualización.
 */
export function getConfiguredPriceForVariant(
  items: any[],
  priceListId: string,
  productId: string,
  variantId?: string | null,
  currency = 'NIO',
  exchangeRate = 1,
  allowZero = false,
): { unitPrice: number; priceMissing: boolean; isVariantPrice: boolean } {
  const resolved = resolveVariantPrice(items, priceListId, productId, variantId, allowZero);
  if (!resolved) {
    return { unitPrice: 0, priceMissing: true, isVariantPrice: false };
  }
  const unitPrice = getSalesUnitPrice(resolved, currency, exchangeRate) ?? 0;
  return {
    unitPrice,
    priceMissing: allowZero ? false : unitPrice <= 0,
    isVariantPrice: resolved.isVariantPrice,
  };
}

/** Líneas de venta con producto que todavía no tienen un precio válido para la lista elegida. */
export function getMissingSalesPriceItems(items: any[] = []): any[] {
  return items.filter((item) => {
    if (!item?.productId) return false;
    const hasVisiblePrice = Number(item?.unitPrice) > 0;
    return (item?.priceMissing === true && !hasVisiblePrice) || (!item?.priceListId && !hasVisiblePrice);
  });
}

export function getMissingSalesPriceMessage(items: any[] = []): string {
  const missing = getMissingSalesPriceItems(items);
  if (!missing.length) return '';
  const names = missing
    .map((item) => String(item.description || item.productCode || item.productId || 'Producto'))
    .slice(0, 3)
    .join(', ');
  const suffix = missing.length > 3 ? ` y ${missing.length - 3} más` : '';
  return `Falta el precio configurado en la lista seleccionada para: ${names}${suffix}. Selecciona una lista con precio antes de continuar.`;
}

/**
 * Construye la descripción enriquecida de una línea de venta
 * incluyendo atributos de variante si existen.
 */
export function buildLineDescription(
  productName: string,
  variant?: ProductVariant | null,
): string {
  if (!variant?.attributes?.length) return productName;
  const attrs = variant.attributes.map((a) => a.value).join(' / ');
  return `${productName} - ${attrs}`;
}

/**
 * Obtiene el SKU para una línea de venta.
 * Prioridad: SKU de variante → SKU de producto.
 */
export function getLineSku(
  product: { code?: string },
  variant?: ProductVariant | null,
): string {
  return variant?.sku || product?.code || '';
}
