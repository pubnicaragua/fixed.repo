import { api } from './api';
import type { ProductVariant } from '../types/variants';

export interface PriceList {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  isDefault: boolean;
  isActive: boolean;
  _count?: { items: number };
}

export interface PriceListItem {
  id: string;
  priceListId: string;
  productId: string;
  variantId?: string | null;
  price: number;
  currency: string;
  exchangeRate: number;
  basePrice: number;
  pricingMode?: 'FIXED' | 'MARGIN';
  marginPercent?: number | null;
  product?: any;
  variant?: ProductVariant | null;
  priceList?: { code: string; name: string };
}

export interface PriceListItemVariant {
  id: string;
  priceListId: string;
  productId: string;
  variantId: string;
  price: number;
  currency: string;
  exchangeRate: number;
  basePrice: number;
  pricingMode?: 'FIXED' | 'MARGIN';
  marginPercent?: number | null;
  variant?: ProductVariant;
  priceList?: { code: string; name: string };
}

export interface PriceListMatrixProduct {
  id: string;
  code: string;
  name: string;
  salePrice: number;
  salePriceOriginal?: number;
  priceCurrency?: string;
  priceExchangeRate?: number;
  costPrice: number;
  itemType?: string;
  category?: { id: string; name: string };
  isVariable?: boolean;
  variants?: ProductVariant[];
}

export interface PriceListMatrix {
  tariffProducts?: Array<{ priceListId: string; productId: string }>;
  lists: PriceList[];
  products: PriceListMatrixProduct[];
  items: PriceListItem[];
}

export interface ServicePriceListMatrix {
  lists: PriceList[];
  services: PriceListMatrixProduct[];
  items: PriceListItem[];
}

export interface DestinationPriceSelection {
  customerId: string;
  productId: string;
  variantId?: string;
}

export interface DestinationPrice {
  id: string;
  destination: string;
  price: number | string;
  currency: string;
}

export const priceListsService = {
  getDestinationPrices: (selection: DestinationPriceSelection, signal?: AbortSignal) => {
    const params = new URLSearchParams({ customerId: selection.customerId, productId: selection.productId });
    if (selection.variantId) params.set('variantId', selection.variantId);
    return api.get<{ prices: DestinationPrice[]; currency: string; priceListId: string | null }>(
      '/sales/price-lists/destination-prices?' + params.toString(), { signal },
    );
  },

  saveDestinationPrice: (data: DestinationPriceSelection & { id?: string; destination: string; price: number }) =>
    api.put<DestinationPrice>('/sales/price-lists/destination-prices', data),

  getAll: (signal?: AbortSignal) => api.get<PriceList[]>('/sales/price-lists', { signal }),

  getPermissionCatalog: (signal?: AbortSignal) =>
    api.get<PriceList[]>('/sales/price-lists/permission-catalog', { signal }),

  getMatrix: (signal?: AbortSignal) =>
    api.get<PriceListMatrix>('/sales/price-lists/matrix', { signal }),

  getServiceMatrix: (signal?: AbortSignal) =>
    api.get<ServicePriceListMatrix>('/sales/price-lists/services', { signal }),

  getItems: (id: string, signal?: AbortSignal) =>
    api.get<PriceListItem[]>(`/sales/price-lists/${id}/items`, { signal }),

  getVariantItems: (listId: string, productId: string, signal?: AbortSignal) =>
    api.get<PriceListItemVariant[]>(`/sales/price-lists/${listId}/items/${productId}/variants`, { signal }),

  create: (data: { name: string; code?: string; description?: string }) =>
    api.post<PriceList>('/sales/price-lists', data),

  update: (id: string, data: Partial<Pick<PriceList, 'name' | 'description' | 'isActive'>>) =>
    api.patch<PriceList>(`/sales/price-lists/${id}`, data),

  /** Solo cambia a los clientes indicados; los demás conservan su lista. */
  updateCustomers: (id: string, data: { assign: string[]; unassign: string[] }) =>
    api.patch<{ added: number; removed: number }>(`/sales/price-lists/${id}/customers`, data),

  updateItem: (id: string, productId: string, data: {
    price: number;
    currency: string;
    exchangeRate?: number;
    variantId?: string | null;
    pricingMode?: 'FIXED' | 'MARGIN';
    marginPercent?: number | string | null;
  }) => api.patch<PriceListItem>(`/sales/price-lists/${id}/items/${productId}`, data),

  updateServiceItem: (id: string, productId: string, data: {
    price: number;
    currency: string;
    exchangeRate?: number;
    pricingMode?: 'FIXED' | 'MARGIN';
    marginPercent?: number | string | null;
  }) => api.patch<PriceListItem>(`/sales/price-lists/${id}/services/${productId}`, data),

  updateVariantItem: (listId: string, productId: string, variantId: string, data: {
    price: number;
    currency: string;
    exchangeRate?: number;
    pricingMode?: 'FIXED' | 'MARGIN';
    marginPercent?: number | string | null;
  }) => api.patch<PriceListItemVariant>(`/sales/price-lists/${listId}/items/${productId}/variants/${variantId}`, data),

  importMatrix: (data: {
    currency: string;
    exchangeRate?: number;
    itemType?: 'PRODUCT' | 'SERVICE';
    listCodes: string[];
    rows: Array<{
      code: string;
      variantId?: string;
      prices: Record<string, number | string | null>;
    }>;
    confirmText: string;
  }) => api.post<{ updated: number; unchanged: number; errors: string[] }>('/sales/price-lists/import', data),
};

export interface PriceListCustomerRow {
  tariffProductIds?: string[];
  id: string;
  code: string;
  name: string;
  companyName?: string | null;
  priceListId: string | null;
  priceList: { id: string; code: string; name: string } | null;
  /** Todas sus listas asignadas (la principal primero). */
  priceLists?: Array<{ id: string; code: string; name: string }>;
}

export interface PriceListCustomersPage {
  data: PriceListCustomerRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Array<{ priceListId: string | null; count: number }>;
}

export interface CustomerLinkedPriceList {
  id: string;
  name: string;
  assigned: boolean;
}

export const customerPriceListsService = {
  get: (customerId: string, signal?: AbortSignal) =>
    api.get<CustomerLinkedPriceList[]>(`/sales/price-lists/customers/${encodeURIComponent(customerId)}/lists`, { signal }),
};

export const customerAvailableListsService = {
  get: (customerId: string, signal?: AbortSignal) =>
    api.get<{ ids: string[] }>(`/sales/price-lists/customers/${encodeURIComponent(customerId)}/available`, { signal }),
};

export const priceListCustomersService = {
  /** priceListId: id de la lista, 'none' para clientes sin lista, vacío para todos. */
  search: (params: { search?: string; priceListId?: string; page?: number; pageSize?: number }, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.priceListId) qs.set('priceListId', params.priceListId);
    qs.set('page', String(params.page || 1));
    qs.set('pageSize', String(params.pageSize || 50));
    return api.get<PriceListCustomersPage>(`/sales/price-lists/customers?${qs.toString()}`, { signal });
  },
};
