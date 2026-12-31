import { api } from './api';
import type { Product, Warehouse, PaginatedResponse, ApiFilters } from '../types';
import { resolveStorageReferences } from './storage.service';

export interface SimilarProductMatch {
  id: string;
  name: string;
  brand?: string | null;
  description?: string | null;
  code: string;
  sku?: string | null;
  category?: string | null;
  attributes?: Array<{ name: string; value: string }>;
  prices?: Array<{ list: string; price: number; currency?: string; variantId?: string | null }>;
  costPrice?: number | null;
  reasons?: string[];
  variants?: Array<{
    id: string;
    sku: string;
    name?: string | null;
    attributes?: Array<{ name: string; value: string }>;
  }>;
}

export interface SimilarProductGroup {
  inputKey: string;
  matches: SimilarProductMatch[];
}

export interface SalesProductOtherLocation {
  branchName: string;
  warehouseName: string;
  sourceType: 'BODEGA_SUCURSAL' | 'ALMACEN_RUBRO' | 'ALMACEN_GRUPO';
  isCurrentBranch?: boolean;
  available: number;
  baseAvailable?: number;
  variantStocks: Array<{ sku: string; name: string; available: number }>;
}

export type SalesOtherLocationsViewModule =
  | 'SALES_QUOTES'
  | 'SALES_ORDERS'
  | 'SALES_INVOICES'
  | 'SALES_RECURRING'
  | 'SALES_CREDIT_NOTES'
  | 'RETAIL_POS';

export type SimilarityResolutionAction = 'USE_EXISTING' | 'CREATE_NEW';

export interface SimilarityResolution {
  inputKey: string;
  action: SimilarityResolutionAction;
  productId?: string;
  variantId?: string;
}

export type ReplenishmentUrgency = 'OUT_OF_STOCK' | 'CRITICAL' | 'SOON' | 'OK' | 'OVERSTOCK' | 'NO_MOVEMENT';

export interface ReplenishmentRow {
  key: string;
  productId: string;
  variantId: string | null;
  productCode: string;
  productName: string;
  category: string | null;
  unit: string;
  warehouseId: string;
  warehouseName: string;
  onHand: number;
  reserved: number;
  available: number;
  incoming: number;
  draftQty: number;
  minStock: number;
  maxStock: number | null;
  /** Ausente si el usuario no tiene el permiso «Ver costo». */
  unitCost?: number;
  estimatedCost?: number;
  salePrice: number;
  abcClass: 'A' | 'B' | 'C';
  supplierId: string | null;
  supplierName: string | null;
  dailyDemand: number;
  demandPattern: 'NONE' | 'SMOOTH' | 'ERRATIC' | 'INTERMITTENT';
  trend: number;
  stockoutDaysInPeriod: number;
  unitsSoldInPeriod: number;
  leadTimeDays: number;
  leadTimeSource: 'HISTORY' | 'DEFAULT';
  safetyStock: number;
  reorderPoint: number;
  targetStock: number;
  position: number;
  daysOfCover: number | null;
  suggestedQty: number;
  urgency: ReplenishmentUrgency;
  reasons: string[];
}

export interface ReplenishmentResponse {
  data: ReplenishmentRow[];
  meta: { total: number; page: number; pageSize: number; totalPages: number };
  summary: {
    total: number;
    byUrgency: Record<ReplenishmentUrgency, number>;
    toBuy: number;
    estimatedInvestment: number | null;
    overstockValue: number | null;
  };
  params: { coverDays: number; serviceLevel: number; defaultLeadTimeDays: number; lookbackDays: number };
}

export const inventoryService = {
  getReplenishment: (filters?: Record<string, string | number | boolean | undefined>, signal?: AbortSignal) =>
    api.get<ReplenishmentResponse>('/inventory/replenishment', { params: filters as any, signal }),
  getIntegrationPolicy: () => api.get<{ accountingEnabled: boolean; accountingRequired: boolean; routes: Record<string, any> }>('/inventory/integration-policy'),
  getManualProductStockIncreaseSetting: () => api.get<{ enabled: boolean }>('/inventory/manual-stock-increase/config'),
  updateManualProductStockIncreaseSetting: (enabled: boolean) =>
    api.patch<{ enabled: boolean }>('/inventory/manual-stock-increase/config', { enabled }),
  increaseProductStock: (productId: string, data: {
    warehouseId: string;
    variantId?: string;
    quantity: number;
    unitCost?: number;
    currency?: string;
    lot?: { number: string; manufactureDate?: string; expirationDate?: string };
    seriesNumbers?: string[];
  }, idempotencyKey?: string) =>
    api.idempotentPost<any>(`/inventory/products/${encodeURIComponent(productId)}/stock-increases`, data, idempotencyKey),
  // ==================== PRODUCTS ====================
  getBrandCustomerMappings: (signal?: AbortSignal) => api.get<{ brands: any[]; customers: Array<{ id: string; name: string; companyName?: string | null; contactName?: string | null; contacts?: Array<{ name?: string | null }>; code?: string | null }> }>('/inventory/brands/customer-mappings', { signal }),
  assignBrandCustomer: (brandId: string, customerId: string | null) => api.patch<any>(`/inventory/brands/${brandId}/customer`, { customerId }),
  getProducts: async (filters?: ApiFilters, signal?: AbortSignal) => {
    const products = await api.get<PaginatedResponse<Product>>('/inventory/products', { params: filters as any, signal });
    return resolveStorageReferences(products);
  },
  getProductSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<{
    total: number;
    available: number;
    low: number;
    out: number;
    serviceCategories: number;
    serviceWeeklyAverage: number;
    serviceAveragePrice: number;
    brands: Array<{ value: string; label: string; count: number }>;
  }>('/inventory/products/summary', { params: filters as any, signal }),
  getProductLookup: async (filters?: ApiFilters, signal?: AbortSignal) => {
    const products = await api.get<PaginatedResponse<any>>('/inventory/products/lookup', { params: filters as any, signal });
    return resolveStorageReferences(products);
  },
  getAllProductLookupPages: async (filters?: ApiFilters, signal?: AbortSignal) => {
    const pageSize = 200;
    const firstPage = await inventoryService.getProductLookup({ ...filters, page: 1, pageSize }, signal);
    const pageCount = Math.max(1, Number(firstPage.meta?.totalPages) || 1);
    if (pageCount === 1) return firstPage;
    const remainingPages: typeof firstPage[] = [];
    const batchSize = 4;
    for (let firstPageInBatch = 2; firstPageInBatch <= pageCount; firstPageInBatch += batchSize) {
      const batchPageCount = Math.min(batchSize, pageCount - firstPageInBatch + 1);
      const batch = await Promise.all(Array.from({ length: batchPageCount }, (_, index) =>
        inventoryService.getProductLookup({ ...filters, page: firstPageInBatch + index, pageSize }, signal),
      ));
      remainingPages.push(...batch);
    }
    return {
      ...firstPage,
      data: [...firstPage.data, ...remainingPages.flatMap((page) => page.data)],
    };
  },
  getSalesProductOtherLocations: (productId: string, warehouseId: string | null | undefined, viewModule: SalesOtherLocationsViewModule, signal?: AbortSignal) =>
    api.get<{ productId: string; locations: SalesProductOtherLocation[] }>(
      `/inventory/products/${encodeURIComponent(productId)}/other-locations`,
      { params: { ...(warehouseId ? { warehouseId } : {}), viewModule }, signal },
    ),
  getProduct: async (id: string, signal?: AbortSignal) => {
    const product = await api.get<Product>(`/inventory/products/${id}`, { signal });
    return resolveStorageReferences(product);
  },
  createQuickService: (data: { name: string; salePrice: number; taxRate?: number; commercialNote?: string }) => api.post<Product>('/inventory/services/quick', data),
  createProduct: (data: Partial<Product> & {
    initialStock?: number;
    allowSimilarProductCreate?: boolean;
    prices?: Record<string, number | string>;
    priceSettings?: Record<string, { pricingMode: 'FIXED' | 'MARGIN'; marginPercent?: number | string | null }>;
    variantInitialStocks?: Array<{ attributes: Array<{ attributeId: string; attributeName: string; value: string }>; quantity: number; costPrice?: number | null; minStock?: number; maxStock?: number; prices?: Record<string, number | string>; priceSettings?: Record<string, { pricingMode: 'FIXED' | 'MARGIN'; marginPercent?: number | string | null }> }>;
  }) => api.post<Product>('/inventory/products', data),
  previewProductStockAccounting: (warehouseIds: string[]) =>
    api.post<{ ready: boolean; errors: string[]; warnings?: string[]; autoGenerationEnabled: boolean; accountingConnected?: boolean; warehouses: any[] }>('/inventory/products/accounting-preflight', { warehouseIds }),
  updateProduct: (id: string, data: Partial<Product>) => api.patch<Product>(`/inventory/products/${id}`, data),
  getBrands: (filters?: ApiFilters & { customerId?: string; unassigned?: boolean }, signal?: AbortSignal) =>
    api.get<PaginatedResponse<any>>('/inventory/brands', { params: filters as any, signal }),
  updateBrandCustomer: (brandId: string, customerId: string | null) =>
    api.patch<{ brandId: string; brandName: string; ownerCustomerId: string | null; ownerCustomerName: string | null }>(`/inventory/brands/${brandId}/customer`, { customerId }),
  updateProductStatus: (id: string, isActive: boolean) => api.patch<Product>(`/inventory/products/${id}/status`, { isActive }),
  duplicateProduct: (id: string) => api.post<Product>(`/inventory/products/${id}/duplicate`),
  checkProductCode: (code: string, excludeId?: string) => 
    api.get<{ exists: boolean }>('/inventory/products/check-code', { code, excludeId } as any),
  checkSimilarProducts: (items: any[]) =>
    api.post<{ matches: SimilarProductGroup[] }>('/inventory/products/check-similar', { items }),

  // ==================== CATEGORIES ====================
  getCategories: (signal?: AbortSignal) => api.get<any[]>('/inventory/categories', { signal }),
  getCategoryLookup: (signal?: AbortSignal) => api.get<Array<{ id: string; name: string; type?: string }>>('/inventory/categories/lookup', { signal }),
  createCategory: (data: { name: string; description?: string; type?: 'PRODUCT' | 'SERVICE' }) => api.post<any>('/inventory/categories', data),
  updateCategory: (id: string, data: { name: string; description?: string; type?: 'PRODUCT' | 'SERVICE' }) => api.patch<any>(`/inventory/categories/${id}`, data),
  deleteCategory: (id: string) => api.delete(`/inventory/categories/${id}`),

  // ==================== WAREHOUSES ====================
  getWarehouses: (signal?: AbortSignal) => api.get<Warehouse[]>('/inventory/warehouses', { signal }),
  getWarehouseCatalog: (filters?: ApiFilters & { branchId?: string; scopeType?: string }, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/inventory/warehouses/catalog', { params: filters as any, signal }),
  getWarehouse: (id: string) => api.get<Warehouse>(`/inventory/warehouses/${id}`),
  createWarehouse: (data: Partial<Warehouse>) => api.post<Warehouse>('/inventory/warehouses', data),
  updateWarehouse: (id: string, data: Partial<Warehouse>) => api.patch<Warehouse>(`/inventory/warehouses/${id}`, data),
  deleteWarehouse: (id: string) => api.delete(`/inventory/warehouses/${id}`),
  autoCreateAccountingLink: (id: string) => api.post<Warehouse>(`/inventory/warehouses/${id}/accounting-link/auto-create`, {}),

  // ==================== STOCK LEVELS ====================
  getAllStock: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/inventory/stock', { params: filters as any, signal }),
  getStockByWarehouse: (warehouseId: string, filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any>>(`/inventory/stock/${warehouseId}`, { params: filters as any, signal }),
  updateStockLevel: (data: { productId: string; warehouseId: string; variantId: string; quantity: number; minStock?: number; maxStock?: number }) => 
    api.post<any>('/inventory/stock/update', data),

  // ==================== LOTS ====================
  getLots: () => api.get<any[]>('/inventory/lots'),
  createLot: (data: { productId: string; number: string; expirationDate?: string; manufactureDate?: string; warehouseId?: string; variantId?: string; quantity?: number; minStock?: number; maxStock?: number }) => api.post<any>('/inventory/lots', data),
  updateLot: (id: string, data: { manufactureDate: string | null }) => api.patch<any>(`/inventory/lots/${id}`, data),
  deleteLot: (id: string) => api.delete(`/inventory/lots/${id}`),

  // ==================== SERIES ====================
  getSeries: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/inventory/series', { params: filters as any, signal }),
  createSeries: (data: { productId: string; number: string }) => api.post<any>('/inventory/series', data),
  deleteSeries: (id: string) => api.delete(`/inventory/series/${id}`),

  // ==================== ADJUSTMENTS ====================
  getAdjustments: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/inventory/adjustments', { params: filters as any, signal }),
  getAdjustment: (id: string) => api.get<any>(`/inventory/adjustments/${id}`),
  createAdjustment: (data: { warehouseId: string; reason: string; notes?: string; items: any[] }) => 
    api.post<any>('/inventory/adjustments', data),
  approveAdjustment: (id: string) => api.patch<any>(`/inventory/adjustments/${id}/approve`, {}),

  // ==================== TRANSFERS ====================
  getTransfers: (filters?: ApiFilters & { branchId?: string }, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/inventory/transfers', { params: filters as any, signal }),
  getTransferLocations: (signal?: AbortSignal) => api.get<any[]>('/inventory/transfers/locations', { signal }),
  getTransferAccountingPreflight: (
    fromId: string,
    toId: string,
    options?: { items?: Array<{ variantId: string; quantity: number }>; date?: string; activeBranchId?: string },
  ) => options?.items
    ? api.post<{ ready: boolean; errors: string[]; autoGenerationEnabled: boolean; accountingConnected?: boolean; accountingMode?: 'OPERATIONAL_ONLY' | 'BRANCH_TO_BRANCH'; warehouses: any[] }>('/inventory/transfers/accounting-preflight', { fromId, toId, ...options })
    : api.get<{ ready: boolean; errors: string[]; autoGenerationEnabled: boolean; accountingConnected?: boolean; accountingMode?: 'OPERATIONAL_ONLY' | 'BRANCH_TO_BRANCH'; warehouses: any[] }>('/inventory/transfers/accounting-preflight', { params: { fromId, toId, activeBranchId: options?.activeBranchId } }),
  getTransfer: (id: string, activeBranchId?: string) => api.get<any>(`/inventory/transfers/${id}`, { params: { activeBranchId } }),
  createTransfer: (data: { fromId: string; toId: string; carrier?: string; activeBranchId?: string; destinationClientTenantId?: string; businessUnitId?: string; reference?: string; items: { variantId: string; quantity: number }[] }) =>
    api.post<any>('/inventory/transfers', data),
  updateTransferStatus: (id: string, status: 'PENDING' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED') => 
    api.patch<any>(`/inventory/transfers/${id}/status`, { status }),

  // ==================== MOVEMENTS ====================
  getMovements: (filters?: ApiFilters & { limit?: number }, signal?: AbortSignal) =>
    api.get<PaginatedResponse<any>>('/inventory/movements', { params: filters as any, signal }),
  getMovementKpis: (filters?: ApiFilters, signal?: AbortSignal) =>
    api.get<{ purchases: number; sales: number; pending: number; pendingPurchases: number; pendingSales: number }>('/inventory/movements/kpis', { params: filters as any, signal }),
  createMovement: (data: { productId: string; warehouseId: string; variantId?: string; type: string; quantity: number; reference?: string }) => 
    api.post<any>('/inventory/movements', data),

  // ==================== DASHBOARD ====================
  getDashboardStats: () => api.get<any>('/inventory/dashboard/stats'),
  getLowStockProducts: () => api.get<any[]>('/inventory/dashboard/low-stock'),
  getReplenishmentReport: (period: 'weekly' | 'biweekly' | 'monthly' = 'weekly', signal?: AbortSignal) =>
    api.get<any>('/inventory/stock/replenishment-report', { params: { period }, signal }),
  getExpiryAlerts: (days = 30, signal?: AbortSignal) =>
    api.get<any>('/inventory/dashboard/expiry-alerts', { params: { days }, signal }),
  getDashboardInsights: (signal?: AbortSignal) =>
    api.get<any>('/inventory/dashboard/insights', { signal }),

  // ==================== ATTRIBUTES ====================
  getAttributes: (signal?: AbortSignal) => api.get<any[]>('/inventory/attributes', { signal }),
  getAttribute: (id: string, signal?: AbortSignal) => api.get<any>(`/inventory/attributes/${id}`, { signal }),
  createAttribute: (data: { name: string; description?: string; options: string[] }) => api.post<any>('/inventory/attributes', data),
  updateAttribute: (id: string, data: { name: string; description?: string; options: string[] }) => api.patch<any>(`/inventory/attributes/${id}`, data),
  deleteAttribute: (id: string) => api.delete(`/inventory/attributes/${id}`),

  // ==================== PRODUCT VARIANTS ====================
  getVariants: (productId: string, signal?: AbortSignal) => api.get<any[]>(`/inventory/products/${productId}/variants`, { signal }),
  createVariant: (productId: string, data: { sku: string; name?: string; priceModifier?: number; costModifier?: number; costPrice?: number | null; attributes?: any[] }) =>
    api.post<any>(`/inventory/products/${productId}/variants`, data),
  updateVariant: (variantId: string, data: { sku?: string; name?: string; priceModifier?: number; costModifier?: number; costPrice?: number | null; attributes?: any[] }) =>
    api.patch<any>(`/inventory/variants/${variantId}`, data),
  deleteVariant: (variantId: string) => api.delete(`/inventory/variants/${variantId}`),
  regenerateVariants: (productId: string) => api.post<any[]>(`/inventory/products/${productId}/variants/regenerate`),

  // ==================== BULK IMPORT ====================
  bulkCreateProducts: async (items: Array<Partial<Product> & { initialStock?: number; allowSimilarProductCreate?: boolean }>, onProgress?: (done: number, total: number) => void) => {
    const results: { success: number; skipped: number; failed: number; errors: string[] } = { success: 0, skipped: 0, failed: 0, errors: [] };
    const total = items.length;
    onProgress?.(0, total);
    try {
      const data = await api.post<{ success: number; skipped: number; errors: string[] }>('/inventory/products/batch', { items });
      results.success += data.success || 0;
      results.skipped += data.skipped || 0;
      if (data.errors) results.errors.push(...data.errors);
    } catch (e: any) {
      results.errors.push(`Error: ${e?.message || 'Error de red'}`);
    } finally {
      results.failed = results.errors.length;
      onProgress?.(total, total);
    }
    return results;
  },
  getInitialImportStatus: (signal?: AbortSignal) => api.get<{ completed: boolean; importedAt?: string | null; productCount?: number; priceListCode?: string | null; currency?: string | null; exchangeRate?: number | null; blockedByExistingProducts?: boolean }>('/inventory/initial-import/status', { signal }),
  importInitialCatalog: (data: { items?: any[]; catalog?: any; currency: string; exchangeRate?: number; priceListCode?: string; createMissingAttributes?: boolean; allowExistingParentVariantExtension?: boolean; reimportMode?: 'MERGE' | 'REJECT'; catalogPurpose?: 'INVENTORY' | 'PURCHASE_ORDER' | 'MANAGER'; similarityResolutions?: SimilarityResolution[]; importBatchId?: string; confirmText: string }) => api.post<any>('/inventory/initial-import', data),
  importServices: (data: { items: any[]; currency: string; exchangeRate?: number; reimportMode?: 'MERGE' | 'REJECT'; confirmText: string }) => api.post<any>('/inventory/services/import', data),
  updateProductImages: (items: Array<{ code: string; imageUrl: string }>) => api.patch<{ updated: number }>('/inventory/products/images/batch', { items }),
  deactivateProducts: (ids: string[]) => api.post<{ deleted: number }>('/inventory/products/batch-delete', { ids }),

  // ==================== AUDITORÍAS (INVENTARIO SELECTIVO) ====================
  getAudits: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/inventory/audits', { params: filters as any, signal }),
  getAudit: (id: string) => api.get<any>(`/inventory/audits/${id}`),
  createAdjustmentFromAudit: (id: string) => api.post<any>(`/inventory/audits/${id}/adjustment`, {}),
  createAudit: (data: {
    auditDate: string;
    warehouseId?: string | null;
    supervisorId?: string | null;
    supervisorName?: string | null;
    supervisors?: { userId?: string | null; name: string }[] | null;
    stockKeeperId?: string | null;
    stockKeeperName?: string | null;
    stockKeepers?: { userId?: string | null; name: string }[] | null;
    notes?: string | null;
    actaUri?: string | null;
    actaFileName?: string | null;
    items?: { productId: string; variantId?: string; variantName?: string | null; variantSku?: string | null; code: string; name: string; systemStock: number; countedStock: number; difference: number; reason?: string | null }[];
  }) => api.post<any>('/inventory/audits', data),
  deleteAudit: (id: string) => api.delete<any>(`/inventory/audits/${id}`),
  changeAuditStatus: (id: string, status: string, items?: { productId: string; reason?: string | null }[], reason?: string) => api.patch<any>(`/inventory/audits/${id}/status`, { status, ...(items ? { items } : {}), ...(status === 'CANCELLED' ? { reason } : {}) }),
  approveAudit: (id: string, items?: { productId: string; reason?: string | null }[]) => api.post<any>(`/inventory/audits/${id}/approve`, items ? { items } : {}),
  getAuditTheoretical: (id: string) => api.get<any[]>(`/inventory/audits/${id}/theoretical`),

  // ==================== PÉRDIDAS ====================
  getLosses: (filters?: ApiFilters & { dateFrom?: string; dateTo?: string }, signal?: AbortSignal) =>
    api.get<PaginatedResponse<any>>('/inventory/losses', { params: filters as any, signal }),

  // ==================== FALTANTES DE ENTREGA ====================
  getShortfalls: (filters?: Record<string, any>, signal?: AbortSignal) =>
    api.get<PaginatedResponse<any>>('/inventory/losses/shortfalls', { params: filters as any, signal }),
  getShortfallReport: (filters?: Record<string, any>, signal?: AbortSignal) =>
    api.get<any>('/inventory/losses/shortfalls/report', { params: filters as any, signal }),
  getShortfallInvoiceContext: (invoiceId: string, productId?: string, signal?: AbortSignal) =>
    api.get<any>(`/inventory/losses/shortfalls/invoice-context/${invoiceId}`, { params: productId ? { productId } : undefined, signal }),
  createShortfall: (data: Record<string, any>) => api.post<any>('/inventory/losses/shortfalls', data),
  cancelShortfall: (id: string, reason: string) => api.post<any>(`/inventory/losses/shortfalls/${id}/cancel`, { reason }),
};
