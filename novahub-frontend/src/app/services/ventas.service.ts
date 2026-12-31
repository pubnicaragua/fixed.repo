import { api } from './api';
import type {
  Customer, CustomerContactPayload, Estimate, SalesOrder, Invoice,
  RecurringInvoice, PaymentReceived, SalesReturn,
  CreditNote, CreditDocument, PaginatedResponse, ApiFilters,
} from '../types';
import type { CustomerHistoryProfile } from '../utils/customer-history-profile';
import { fetchAllReportPages } from '../utils/reportPagination';

export type CustomerCreditInstallmentPayload = {
  dueDate: string;
  totalAmount: number;
  interestAmount: number;
};

export type CustomerCreditPlanPayload = {
  planEnabled?: boolean;
  planCalculationMode?: 'AMOUNT' | 'DEADLINE' | 'MANUAL';
  firstInstallmentDate?: string;
  frequency?: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
  installmentAmount?: number;
  manualInstallments?: CustomerCreditInstallmentPayload[];
  excludedWeekdays?: number[];
  holidayIds?: string[];
};

export type CustomerCreditHoliday = { id: string; date: string; name: string };

export type CustomerCreditReminderFrequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export type CustomerCreditReminderScope = 'GENERAL' | 'CREDIT' | 'LOAN';
export type CustomerCreditReminderRule = {
  beforeDueDays: number | null;
  dueDayEnabled: boolean;
  firstOverdueDays: number;
  repeatEveryDays: number;
  maxOverdueReminders: number;
  dailyInstallmentsThreshold: number;
  dailyEscalationThreshold: number;
};
export type CustomerCreditReminderPolicy = {
  general: Record<CustomerCreditReminderFrequency, CustomerCreditReminderRule>;
  credit: Partial<Record<CustomerCreditReminderFrequency, CustomerCreditReminderRule | null>>;
  loan: Partial<Record<CustomerCreditReminderFrequency, CustomerCreditReminderRule | null>>;
};

export const customerCreditCalendarService = {
  listHolidays: () => api.get<CustomerCreditHoliday[]>('/sales/customer-credit-calendar/holidays'),
  createHoliday: (data: { date: string; name: string }) => api.post<CustomerCreditHoliday>('/sales/customer-credit-calendar/holidays', data),
  updateHoliday: (id: string, data: Partial<{ date: string; name: string }>) => api.patch<CustomerCreditHoliday>(`/sales/customer-credit-calendar/holidays/${id}`, data),
  deleteHoliday: (id: string) => api.delete<void>(`/sales/customer-credit-calendar/holidays/${id}`),
};

export interface CustomerPortalAdminAccess {
  customerId: string;
  customerCode: string;
  customerName: string;
  customerStatus: string;
  portalEmail: string;
  accessIsActive: boolean;
}

export type CustomerPortalAdminAccessResponse = PaginatedResponse<CustomerPortalAdminAccess>;

export interface CustomerOverviewResponse {
  customer: Customer;
  baseCurrency: string;
  exchangeRate: number;
  totals: {
    cashTotal: number;
    creditOutstanding: number;
    /** Notas por pérdida aprobadas que aún no se aplican a una factura. */
    pendingCredit?: number;
  };
}

export interface CustomerKpiSummary {
  total: number;
  groups: Array<{
    type: string;
    status: string;
    count: number;
    balanceDue: number;
    balanceDueOriginalCurrencyBreakdown: Array<{ currency: string; amount: number; count: number }>;
  }>;
}

export interface InvoiceKpiSummary {
  total: number;
  groups: Array<{
    status: string;
    frequency: string;
    intervalDays?: number | null;
    currency: string;
    exchangeRate: number;
    count: number;
    total: number;
    amountPaid: number;
  }>;
}

export interface EstimateKpiSummary {
  total: number;
  groups: Array<{
    status: string;
    currency: string;
    exchangeRate: number;
    count: number;
    total: number;
    baseTotal: number | null;
    baseTotalCount: number;
  }>;
}

export interface SalesOrderKpiSummary {
  total: number;
  groups: Array<{
    status: string;
    currency: string;
    exchangeRate: number;
    count: number;
    total: number;
  }>;
}

export interface LossNoteContext {
  driverEmployeeId: string | null;
  employees: Array<{ id: string; name: string }>;
  customerAccounts: Array<{ id: string; code: string; name: string }>;
  customerAccountId: string | null;
  driverAccounts: Array<{ id: string; code: string; name: string }>;
  driverAccountId: string | null;
}

export interface SalesReturnKpiSummary {
  total: number;
  groups: Array<{
    status: string;
    currency: string;
    exchangeRate: number;
    count: number;
    total: number;
    baseTotal: number | null;
    baseTotalCount: number;
  }>;
}

export interface RecurringInvoiceKpiSummary {
  total: number;
  upcomingCount: number;
  groups: Array<{
    status: string;
    currency: string;
    exchangeRate: number;
    count: number;
    total: number;
    baseTotal: number | null;
    baseTotalCount: number;
  }>;
}

export interface PaymentKpiSummaryGroup {
  count: number;
  baseTotal: number;
  currencyBreakdown: Array<{ currency: string; amount: number; count: number }>;
  methodCounts: Array<{ method: string; count: number }>;
}

export interface PaymentKpiSummary {
  all: PaymentKpiSummaryGroup;
  documented: PaymentKpiSummaryGroup;
  unapplied?: { count: number; baseTotal: number };
}

export interface CustomerMovement {
  id: string;
  kind: string;
  number: string;
  date: string;
  createdAt?: string | null;
  status?: string;
  amount: number;
  currency: string;
  exchangeRate: number;
  description?: string;
  paymentMethods?: string[];
  paymentReference?: string;
  movementNote?: string;
}

export interface CustomerMovementPage {
  data: CustomerMovement[];
  nextCursor: string | null;
  hasMore: boolean;
  total: number;
}

export interface CustomerBalanceImportBatch {
  batchId: string;
  currency: string;
  customers: Array<{ id: string; code: string; name: string; taxId?: string | null }>;
  excluded: Array<{ id: string; code: string; name: string; reason: string; balanceDue: number; balanceFavor: number }>;
}

export interface CustomerBalanceImportResult {
  batchId: string;
  totalRows: number;
  imported: number;
  omitted: number;
  rejected: number;
  currency: string;
  adjustments: Array<{ id: string }>;
  errors: Array<{ row: number; code: string; reason: string; message: string }>;
  warnings: Array<{ row: number; code: string; reason: string; message: string }>;
}

export interface CustomerHistoricalSummary {
  id: string;
  activityType: string;
  recordCount: number;
  recordCountLabel?: string | null;
  measureLabel?: string | null;
  measureValue?: number | null;
  measureUnit?: string | null;
  amount: number;
  currency: string;
  sourceFileName?: string | null;
  importedAt?: string | null;
}

export interface CustomerAuditPage {
  data: any[];
  nextCursor: string | null;
  hasMore: boolean;
  createdEvent?: any | null;
  updatedEvent?: any | null;
}

export interface CustomerLoanPage extends CustomerAuditPage {
  summary?: {
    totalCount: number;
    activeCount: number;
    outstandingByCurrency: Array<{ currency: string; amount: number }>;
  };
}

// ---- Customers ----
type CustomerLookup = Pick<Customer,
  'id' | 'code' | 'name' | 'companyName' | 'contactName' | 'status' | 'phone' | 'contactPhone'
  | 'openingBalanceDue' | 'openingBalanceFavor' | 'customerBalanceAdjustmentDue' | 'generalBalanceDue'
> & { contacts?: Array<{ name?: string | null }> };

type CustomerCreditCapacityLookup = Pick<Customer,
  'id' | 'code' | 'name' | 'companyName' | 'contactName' | 'status' | 'creditLimit' | 'creditLimitCurrency'
  | 'creditDays' | 'priceListId' | 'balance' | 'balanceDue' | 'balanceFavor'
  | 'openingBalanceDue' | 'openingBalanceFavor' | 'availableCredit'
> & { contacts?: Array<{ name?: string | null }> };

export const customersService = {
  getFormOptions: () => api.get<{ defaultCountryCode: string; countries: Array<{ code: string; name: string; phoneCode: string; taxIdLabel: string; rucLabel: string; strictIdentifiers: boolean; phoneNationalDigits?: number }> }>('/sales/customers/formats'),
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<Customer>>('/sales/customers', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<CustomerKpiSummary>('/sales/customers/summary', { params: filters as any, signal }),
  getLookup: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<CustomerLookup>>('/sales/customers/lookup', { params: filters as any, signal }),
  /**
   * Todos los clientes del lookup, recorriendo las páginas. El lookup entrega como máximo 200 por
   * página ordenados por nombre; usar solo la primera dejaba fuera a los demás clientes del selector.
   */
  getAllLookup: (filters?: ApiFilters, signal?: AbortSignal) => fetchAllReportPages<CustomerLookup>(
    (page) => customersService.getLookup(page, signal),
    { ...filters, pageSize: 200 },
    signal,
  ),
  getCreditCapacityLookup: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<CustomerCreditCapacityLookup>>('/sales/customers/credit-capacity/lookup', { params: filters as any, signal }),
  getAllCreditCapacityLookup: (filters?: ApiFilters, signal?: AbortSignal) => fetchAllReportPages<CustomerCreditCapacityLookup>(
    (page) => customersService.getCreditCapacityLookup(page, signal),
    { ...filters, pageSize: 200 },
    signal,
  ),
  getLookupById: (id: string, signal?: AbortSignal, purpose?: string) => api.get<Pick<Customer, 'id' | 'code' | 'name' | 'companyName' | 'status' | 'phone' | 'contactPhone'>>(`/sales/customers/lookup/${id}`, { params: purpose ? { purpose } : undefined, signal }),
  getById: (id: string) => api.get<Customer>(`/sales/customers/${id}`),
  getOverview: (id: string, signal?: AbortSignal) => api.get<CustomerOverviewResponse>(`/sales/customers/${id}/overview`, { signal }),
  getHistoricalSummaries: (id: string, signal?: AbortSignal) => api.get<CustomerHistoricalSummary[]>(`/sales/customers/${id}/historical-summaries`, { signal }),
  getMovements: (id: string, filters: { limit?: number; cursor?: string; kind?: string } = {}, signal?: AbortSignal) =>
    api.get<CustomerMovementPage>(`/sales/customers/${id}/movements`, { params: filters, signal }),
  getCustomerHistoryProfile: () => api.get<CustomerHistoryProfile>('/sales/customers/history-profile'),
  saveCustomerHistoryProfile: (profile: Pick<CustomerHistoryProfile, 'activityType' | 'recordCountLabel' | 'measureLabel' | 'measureUnit'>) =>
    api.put<CustomerHistoryProfile>('/sales/customers/history-profile', profile),
  getCustomerLoansConfig: (signal?: AbortSignal) => api.get<{ enabled: boolean }>('/sales/customer-loans/config', { signal }),
  getCustomerLoans: (customerId: string) => api.get<any[]>(`/sales/customers/${customerId}/loans`),
  getCustomerLoansPage: (customerId: string, filters: { limit?: number; cursor?: string }, signal?: AbortSignal) =>
    api.get<CustomerLoanPage>(`/sales/customers/${customerId}/loans`, { params: filters, signal }),
  prepareBalanceImportBatch: (customerIds: string[]) =>
    api.post<CustomerBalanceImportBatch>('/sales/customers/balance-import-batches', { customerIds }),
  importBalanceAdjustments: (batchId: string, data: { sourceFileName?: string; rows: Array<{ code: string; name: string; amount?: string | number | null; status?: string | null; sourceRow?: number }> }) =>
    api.post<CustomerBalanceImportResult>(`/sales/customers/balance-import-batches/${encodeURIComponent(batchId)}/import`, data),
  importBalanceAdjustmentsFromFile: (data: { sourceFileName?: string; rows: Array<{ code: string; name: string; amount?: string | number | null; status?: string | null; sourceRow?: number }> }) =>
    api.post<CustomerBalanceImportResult>('/sales/customers/balance-adjustments/import', data),
  getBalanceAdjustment: (id: string, signal?: AbortSignal) => api.get<any>(`/sales/customers/balance-adjustments/${encodeURIComponent(id)}`, { signal }),
  getLoanMoraTypes: () => api.get<any[]>('/sales/customer-loans/mora-types'),
  createLoanMoraType: (data: { name: string; description: string }) => api.post<any>('/sales/customer-loans/mora-types', data),
  updateLoanMoraType: (id: string, data: { name?: string; description?: string; isActive?: boolean }) => api.patch<any>(`/sales/customer-loans/mora-types/${id}`, data),
  createCustomerLoan: (customerId: string, data: Record<string, unknown>, idempotencyKey: string) =>
    api.idempotentPost<any>(`/sales/customers/${customerId}/loans`, data, idempotencyKey),
  create: (data: Partial<Customer> & { contacts?: CustomerContactPayload[] }) => api.post<Customer>('/sales/customers', data),
  importMassive: (data: {
    openingBalanceDate?: string;
    sourceFileName?: string;
    historyOnly?: boolean;
    historicalSummaries?: Array<{
      identifier: string;
      activityType: string;
      recordCount: number;
      recordCountLabel?: string;
      measureLabel?: string | null;
      measureValue?: number | null;
      measureUnit?: string | null;
      amount: number;
      currency: 'NIO' | 'USD';
    }>;
    rows: Array<Partial<Customer> & { fiscalRegime?: string; customerClass?: string; priceListCode?: string; creditLimitCurrency?: 'NIO' | 'USD'; openingBalanceType?: 'PENDING' | 'FAVOR'; openingBalanceAmount?: number; openingBalanceCurrency?: 'NIO' | 'USD' }>;
  }) => api.post<{ total: number; created: number; historicalSummariesCreated?: number; historicalSummariesSkipped?: number; historicalSummariesUnmatched?: number; skipped: number; errors: string[]; warnings: string[] }>('/sales/customers/import', data),
  update: (id: string, data: Omit<Partial<Customer>, 'contacts'> & { contacts?: CustomerContactPayload[]; expectedContactsVersion?: number; confirmMissingRuc?: boolean }) => api.patch<Customer>(`/sales/customers/${id}`, data),
  setStatus: (id: string, status: Customer['status']) => api.patch<Customer>(`/sales/customers/${id}/status`, { status }),
  delete: (id: string, confirmUnlinkForceSalesPoint = false) => api.delete<void>(`/sales/customers/${id}${confirmUnlinkForceSalesPoint ? '?confirmUnlinkForceSalesPoint=true' : ''}`),
  getPortalAccess: (id: string) => api.get<any>(`/customer-portal/admin/customers/${id}/access`),
  savePortalAccess: (id: string, data: { email: string; password?: string; isActive?: boolean }) => api.put<any>(`/customer-portal/admin/customers/${id}/access`, data),
  setPortalAccessStatus: (id: string, isActive: boolean) => api.patch<any>(`/customer-portal/admin/customers/${id}/access/status`, { isActive }),
  resetPortalPassword: (id: string, password: string) => api.patch<any>(`/customer-portal/admin/customers/${id}/access/password`, { password }),
  getPortalAccesses: (filters?: ApiFilters, signal?: AbortSignal) => api.get<CustomerPortalAdminAccessResponse>('/customer-portal/admin/accesses', { params: filters as any, signal }),
};

export const auditService = {
  getEntityHistory: (entity: string, entityId: string) => api.get<any[]>(`/audit/entity/${entity}/${entityId}`),
  getEntityHistoryPage: (entity: string, entityId: string, filters: { limit?: number; cursor?: string }, signal?: AbortSignal) =>
    api.get<CustomerAuditPage>(`/audit/entity/${entity}/${entityId}`, { params: filters, signal }),
};

export const sellersService = {
  getLookup: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<{ id: string; employeeNumber?: string; name: string; firstName: string; lastName: string }>>('/sales/sellers/lookup', { params: filters as any, signal }),
};

// ---- Estimates ----
export const estimatesService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<Estimate>>('/sales/estimates', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<EstimateKpiSummary>('/sales/estimates/summary', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<Estimate>(`/sales/estimates/${id}`, signal ? { signal } : undefined),
  create: (data: Partial<Estimate>, idempotencyKey?: string) => api.idempotentPost<Estimate>('/sales/estimates', data, idempotencyKey),
  update: (id: string, data: Partial<Estimate>) => api.patch<Estimate>(`/sales/estimates/${id}`, data),
  issue: (id: string) => api.post<Estimate>(`/sales/estimates/${id}/issue`, {}),
  cancel: (id: string, reason: string) => api.idempotentPatch<Estimate>(`/sales/estimates/${id}/cancel`, { reason }),
  delete: (id: string) => api.delete<void>(`/sales/estimates/${id}`),
  convertToOrder: (id: string, data?: { sellerEmployeeId?: string | null }) => api.post<SalesOrder>(`/sales/estimates/${id}/convert-to-order`, data || {}),
  convertToInvoice: (id: string, data?: { accountId?: string; sellerEmployeeId?: string | null }, idempotencyKey?: string) =>
    api.idempotentPost<any>(`/sales/estimates/${id}/convert-to-invoice`, data || {}, idempotencyKey),
  convertToCash: (id: string, data?: { accountId?: string; sellerEmployeeId?: string | null }, idempotencyKey?: string) =>
    api.idempotentPost<any>(`/sales/estimates/${id}/convert-to-cash`, data || {}, idempotencyKey),
};

// ---- Sales Orders ----
export const salesOrdersService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<SalesOrder>>('/sales/orders', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<SalesOrderKpiSummary>('/sales/orders/summary', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<SalesOrder>(`/sales/orders/${id}`, signal ? { signal } : undefined),
  create: (data: Partial<SalesOrder>, idempotencyKey?: string) => api.idempotentPost<SalesOrder>('/sales/orders', data, idempotencyKey),
  update: (id: string, data: Partial<SalesOrder>) => api.patch<SalesOrder>(`/sales/orders/${id}`, data),
  delete: (id: string) => api.delete<void>(`/sales/orders/${id}`),
  cancel: (id: string, reason: string) => api.idempotentPatch<SalesOrder>(`/sales/orders/${id}/cancel`, { reason }),
  confirm: (id: string) => api.patch<SalesOrder>(`/sales/orders/${id}/confirm`, {}),
  convertToInvoice: (id: string, data?: Pick<SalesOrder, 'accountId' | 'sellerEmployeeId'> & { number?: string }, idempotencyKey?: string) =>
    api.idempotentPost<Invoice>(`/sales/orders/${id}/convert-to-invoice`, data || {}, idempotencyKey),
  convertToCash: (id: string, data?: Pick<SalesOrder, 'accountId' | 'sellerEmployeeId'>, idempotencyKey?: string) =>
    api.idempotentPost<any>(`/sales/orders/${id}/convert-to-cash`, data || {}, idempotencyKey),
};

// ---- Invoices ----
export interface SalesNumberingSettings {
  invoiceOnPayment: boolean;
  invoiceOnPrint: boolean;
  quoteOnIssue: boolean;
  orderOnApproval: boolean;
  listingMinimumValue: number;
}

export interface SalesGeneralSettings {
  /** Selector de productos y servicios en caja, factura, orden y cotización. UNIFIED usa el selector múltiple. CLASSIC por defecto. */
  salesFormDesign?: 'CLASSIC' | 'UNIFIED';
  /** Diseño de Facturación por Caja. CLASSIC por defecto. */
  posFormDesign?: 'CLASSIC' | 'SIMPLIFIED';
  /** Descuento por producto y contabilidad propia de descuentos, cupones y aumentos de precio. Apagado por defecto. */
  creditNoteDetailEnabled?: boolean;
  /** Filtro de origen y destino en el estado de cuenta del cliente. Apagado por defecto. */
  statementRouteFilterEnabled?: boolean;
  /** Un abono parcial deja el saldo en la factura, sin generar un crédito. Apagado por defecto. */
  partialPaymentKeepsInvoiceBalance?: boolean;
  /** Muestra el micrófono de dictado en factura y caja. Apagado por defecto. */
  voiceDictationEnabled?: boolean;
  allowCreditWithoutCustomerLimit: boolean;
  /** Habilita las retenciones del cliente (DGI / IMI) en los formularios de cobro. Apagado por defecto. */
  paymentWithholdingsEnabled: boolean;
  /** Permite marcar qué clientes llevan flete; el reporte de trazabilidad calcula el flete solo para ellos. Apagado por defecto. */
  customerFreightEnabled: boolean;
  /** Habilita la vista Conciliación (anticipos y saldos a favor aplicados a facturas). Apagado por defecto. */
  reconciliationsEnabled: boolean;
  /** Permite conciliar entre monedas distintas. Encendido por defecto. */
  reconciliationAllowCrossCurrency: boolean;
  /** Al terminar un cobro se abre solo el formulario de impresión (formatos DINICO). Encendido por defecto. */
  autoOpenReceiptForm: boolean;
  /** Al terminar una factura se abre solo el formulario de impresión (formatos DINICO). Apagado por defecto. */
  autoOpenInvoiceForm: boolean;
  /** Al anular una factura emitida se crea sola una copia en borrador que la reemplaza. Apagado por defecto. */
  autoVoidReplacementDraft: boolean;
  /** Un cobro que supera el saldo del documento deja el excedente como anticipo (saldo a favor) del cliente. Apagado por defecto. */
  excessPaymentAsAdvance: boolean;
  /** Cómo se nombra el saldo del cliente en los textos de Ventas. */
  favorTerminology: 'FAVOR' | 'ADVANCE' | 'BOTH';
}

export const salesGeneralSettingsService = {
  get: () => api.get<SalesGeneralSettings>('/sales/general-settings'),
  save: (data: Partial<SalesGeneralSettings>) => api.put<SalesGeneralSettings>('/sales/general-settings', data),
};

export type ReconciliationStatus = 'ACTIVE' | 'VOIDED' | 'VOIDING';
export type ReconciliationSourceType = 'ADVANCE' | 'OTHER_FAVOR';
export type ReconciliationMode = 'CANCEL' | 'PARTIAL';

export interface ReconciliationLine {
  id: string;
  sourceType: ReconciliationSourceType;
  sourcePaymentId: string | null;
  sourceNumber: string | null;
  sourceDate?: string | null;
  sourceAmount?: number | null;
  sourceCurrency?: string | null;
  sourceMethod?: string | null;
  invoiceId: string;
  invoiceNumber: string | null;
  invoiceCurrency: string | null;
  invoiceDate?: string | null;
  invoiceTotal?: number | null;
  invoiceBalance?: number | null;
  invoiceStatus?: string | null;
  paymentId: string | null;
  paymentNumber: string | null;
  amount: number;
  currency: string;
  exchangeRate: number;
  baseAmount: number;
  mode: ReconciliationMode;
}

export interface Reconciliation {
  id: string;
  number: string;
  customerId: string;
  customer?: { id: string; name: string; code?: string | null };
  branchId: string | null;
  date: string;
  currency: string;
  status: ReconciliationStatus;
  totalBase: number;
  notes: string | null;
  voidReason: string | null;
  voidedAt: string | null;
  createdAt: string;
  invoiceNumbers: string[];
  lines: ReconciliationLine[];
}

export interface ReconciliationSummary {
  baseCurrency: string;
  count: number;
  voided: number;
  reconciledByCurrency: Array<{ currency: string; amount: number; baseAmount: number }>;
  reconciledBase: number;
  favor: { customers: number; totalBase: number; byCurrency: Array<{ currency: string; amount: number }> };
  pendingInvoices: number;
}

export interface FavorBalanceRow {
  customerId: string;
  name: string;
  code?: string | null;
  documents: number;
  totalBase: number;
  byCurrency: Array<{ currency: string; amount: number }>;
}

export interface FavorBalanceItem {
  kind: 'ADVANCE' | 'RETURN' | 'OPENING';
  id: string;
  number: string | null;
  date: string | null;
  currency: string;
  exchangeRate: number;
  original: number;
  applied: number;
  available: number;
  availableBase: number;
}

export interface ReconciliationCandidates {
  customer: { id: string; name: string; code?: string | null };
  baseCurrency: string;
  advances: Array<{ id: string; number: string; currency: string; exchangeRate: number; amount: number; applied: number; available: number }>;
  otherFavor: { returnsBase: number; openingBase: number; availableBase: number };
  invoices: Array<{ id: string; number: string; date: string; dueDate?: string | null; status: string; currency: string; exchangeRate: number; total: number; balance: number }>;
}

export interface CreateReconciliationPayload {
  customerId: string;
  date?: string;
  notes?: string;
  branchId?: string;
  origins: Array<{ type: ReconciliationSourceType; paymentId?: string; amount: number }>;
  targets: Array<{ invoiceId: string; mode: ReconciliationMode; amount?: number }>;
}

export const reconciliationsService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<Reconciliation>>('/sales/reconciliations', { params: filters as any, signal }),
  getNextNumber: (signal?: AbortSignal) => api.get<{ number: string }>('/sales/reconciliations/next-number', { signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<ReconciliationSummary>('/sales/reconciliations/summary', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<Reconciliation>(`/sales/reconciliations/${id}`, { signal }),
  getCandidates: (customerId: string, branchId?: string, signal?: AbortSignal) =>
    api.get<ReconciliationCandidates>('/sales/reconciliations/candidates', { params: { customerId, ...(branchId ? { branchId } : {}) }, signal }),
  getFavorBalances: (filters?: ApiFilters, signal?: AbortSignal) =>
    api.get<PaginatedResponse<FavorBalanceRow> & { totals: { customers: number; totalBase: number; baseCurrency: string } }>('/sales/reconciliations/favor-balances', { params: filters as any, signal }),
  getFavorBalanceDetail: (customerId: string, signal?: AbortSignal) =>
    api.get<{ customerId: string; baseCurrency: string; totalBase: number; byCurrency: Array<{ currency: string; amount: number }>; items: FavorBalanceItem[] }>(`/sales/reconciliations/favor-balances/${customerId}`, { signal }),
  create: (data: CreateReconciliationPayload, idempotencyKey?: string) => api.idempotentPost<Reconciliation>('/sales/reconciliations', data, idempotencyKey),
};

export const invoicesService = {
  getNumberingSettings: () => api.get<SalesNumberingSettings>('/sales/numbering-settings'),
  saveNumberingSettings: (data: Partial<SalesNumberingSettings>) => api.put<SalesNumberingSettings>('/sales/numbering-settings', data),
  getNumberPolicies: () => api.get<Array<{ seriesKey: string; allowReuse: boolean; reason: string | null; reviewedById: string | null; reviewedAt: string | null }>>('/sales/document-number-policy'),
  saveNumberPolicy: (data: { seriesKey: string; allowReuse: boolean; reason?: string }) => api.put('/sales/document-number-policy', data),
  getNumberSeries: () => api.get<Array<{ seriesKey: string; seriesType: string; prefix: string; _max: { value: number | null }; _count: { _all: number } }>>('/sales/document-number-series'),
  getNumberEvents: (params: { seriesKey: string; number?: string; eventType?: 'CORRECTED'; before?: number; limit?: number }) => api.get<{ items: Array<{ eventOrder: number; number: string; previousNumber: string | null; value: number; eventType: string; documentType: string; documentId: string; actorId: string | null; actorName: string; reason: string | null; operationId: string | null; createdAt: string }>; nextCursor: number | null }>('/sales/document-number-events', { params }),
  searchCorrectionInvoices: (q: string) => api.get<Array<{ id: string; number: string | null; status: string; date: string; seriesPrefix: string | null }>>('/sales/document-number-invoice-search', { params: { q } }),
  getCorrectionTargets: (id: string) => api.get<{ invoice: { id: string; number: string; status: string }; seriesKey: string; reuseAllowed: boolean; targets: Array<{ number: string; value: number }> }>(`/sales/invoices/${id}/correction-targets`),
  correctNumber: (id: string, data: { expectedNumber: string; number: string; reason: string }, key: string) => api.idempotentPost<{ id: string; number: string; operationId: string }>(`/sales/invoices/${id}/correct-number`, data, key),
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<Invoice>>('/sales/invoices', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<InvoiceKpiSummary>('/sales/invoices/summary', { params: filters as any, signal }),
  getReportOptions: (signal?: AbortSignal) => api.get<{ customers: Array<{ id: string; name: string; code?: string | null }>; products: Array<{ id: string; name: string; code?: string | null }>; origins: string[]; destinations: string[] }>('/sales/invoices/report-options', { signal }),
  getLookup: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any>>('/sales/invoices/lookup', { params: filters as any, signal }),
  getLookupById: (id: string, signal?: AbortSignal) => api.get<any>(`/sales/invoices/lookup/${id}`, { signal }),
  getNextNumber: () => api.get<string>('/sales/invoices/next-number'),
  getNumberOnPrint: () => api.get<{ invoiceOnPrint: boolean }>('/sales/invoices/number-on-print'),
  getNumberReservation: (id: string) => api.get<{ number: string | null; reason: string | null }>(`/sales/invoices/${id}/number-reservation`),
  reserveNumber: (id: string, data: { number: string; reason?: string }) => api.put<{ number: string | null; reason: string | null }>(`/sales/invoices/${id}/number-reservation`, data),
  clearNumberReservation: (id: string) => api.delete<{ number: string | null }>(`/sales/invoices/${id}/number-reservation`),
  assignNumber: (id: string) => api.post<{ id: string; number: string }>(`/sales/invoices/${id}/assign-number`, {}),
  setNextNumber: (next: number) => api.put<{ nextNumber: string }>('/sales/invoices/next-number', { next }),
  getDocumentSeries: () => api.get<SalesDocumentSeries[]>('/sales/document-series'),
  saveDocumentSeries: (data: { documentType: string; prefix: string | null }) => api.put<SalesDocumentSeries[]>('/sales/document-series', data),
  getSeriesConfiguration: () => api.get<InvoiceSeriesConfiguration>('/sales/invoice-series'),
  saveSeriesConfiguration: (data: { documentType: 'SALES_INVOICE' | 'POS_INVOICE'; prefix?: string | null; shareWithOtherType?: boolean }) =>
    api.put<any>('/sales/invoice-series', data),
  getById: (id: string, signal?: AbortSignal) => api.get<Invoice>(`/sales/invoices/${id}`, signal ? { signal } : undefined),
  accountingPreflight: (data: { warehouseId?: string; items?: Array<{ productId?: string; warehouseId?: string }> }) =>
    api.post<{ ready: boolean; hasInventoryItems?: boolean; errors: string[]; warnings: string[]; warehouses?: any[] }>('/sales/invoices/accounting-preflight', data),
  create: (data: Partial<Invoice> & {
    creditTermOverrideConfirmed?: boolean;
    initialAction?: 'PAYMENT' | 'CREDIT';
    initialPayment?: {
      payments: Array<{ method: string; amount: number; currency?: 'NIO' | 'USD'; exchangeRate?: number; bankAccountId?: string; reference?: string; notes?: string }>;
      currency?: 'NIO' | 'USD';
      paymentDate?: string;
      dueDate?: string;
      cashRegisterId?: string;
      cashSessionId?: string;
      creditTermOverrideConfirmed?: boolean;
    } & CustomerCreditPlanPayload;
  }, idempotencyKey?: string) => api.idempotentPost<Invoice>('/sales/invoices', data, idempotencyKey),
  createMixedPayment: (id: string, data: Partial<PaymentReceived> & { payments: Array<{ method: string; amount: number; currency?: 'NIO' | 'USD'; exchangeRate?: number; accountId?: string; bankAccountId?: string; cardCommissionPercent?: number; reference?: string; notes?: string }>; cashRegisterId?: string; cashSessionId?: string; dueDate?: string; creditTermOverrideConfirmed?: boolean } & CustomerCreditPlanPayload, idempotencyKey?: string) =>
    api.idempotentPost<PaymentReceived & { payments?: PaymentReceived[] }>(`/sales/invoices/${id}/payments/mixed`, data, idempotencyKey),
  submit: (id: string, idempotencyKey?: string) => api.idempotentPost<Invoice>(`/sales/invoices/${id}/submit`, {}, idempotencyKey),
  update: (id: string, data: Partial<Invoice> & { creditTermOverrideConfirmed?: boolean }) => api.patch<Invoice>(`/sales/invoices/${id}`, data),
  sendToCredit: (id: string, data: { dueDate?: string; creditTermOverrideConfirmed?: boolean; interestMode?: 'NONE' | 'FIXED_AMOUNT' | 'PERCENTAGE'; interestValue?: number } & CustomerCreditPlanPayload, idempotencyKey?: string) =>
    api.idempotentPost<{ invoice: Invoice; credit: CreditNote }>(`/sales/invoices/${id}/send-to-credit`, data, idempotencyKey),
  sendToCash: (id: string, data?: { notes?: string }) =>
    api.post<any>(`/sales/invoices/${id}/send-to-cash`, data || {}),
  checkNumber: (number: string, excludeId?: string) =>
    api.get<{ exists: boolean; record?: Pick<Invoice, 'id' | 'number' | 'status'> }>(`/sales/invoices/check-number/${encodeURIComponent(number)}`, excludeId ? ({ excludeId } as any) : undefined),
  /** releaseNumber: si Contabilidad aprueba, el número queda libre para volver a usarse; sin la marca queda anulado. */
  requestCancellation: (invoiceId: string, reason: string, idempotencyKey?: string, releaseNumber = false, cancelPayments = false) =>
    api.idempotentPost<{ request: { id: string; status: string }; invoice: Invoice; created: boolean; message: string }>('/sales/invoices/cancellation-requests', { invoiceId, reason, releaseNumber, cancelPayments }, idempotencyKey),
  /** Compatibilidad temporal: el endpoint ya no anula; crea una solicitud. */
  cancel: (id: string, reason?: string, idempotencyKey?: string) =>
    api.idempotentPost<{ request: { id: string; status: string }; invoice: Invoice; created: boolean; message: string }>(`/sales/invoices/${id}/cancel`, { reason }, idempotencyKey),
  cancelDraft: (id: string, reason: string, idempotencyKey?: string) =>
    api.idempotentPost<Invoice>(`/sales/invoices/${id}/cancel-draft`, { reason }, idempotencyKey),
  getCancellationRequests: (status = 'PENDING', signal?: AbortSignal) =>
    api.get<any[]>('/sales/invoices/cancellation-requests', { params: { status }, signal }),
  reviewCancellationRequest: (requestId: string, decision: 'APPROVE' | 'REJECT', reason?: string, idempotencyKey?: string) =>
    api.idempotentPost<any>(`/sales/invoices/cancellation-requests/${requestId}/review`, { decision, reason }, idempotencyKey),
  /** Un borrador que no es el último de su serie queda anulado (conserva su número); lo indica annulledInsteadOfDeleted. */
  delete: (id: string) => api.delete<{ annulledInsteadOfDeleted?: boolean } | void>(`/sales/invoices/${id}`),
};

export interface InvoiceSeriesConfiguration {
  currentTenant: { id: string; name: string; slug: string };
  branches: Array<{ id: string; name: string; code: string }>;
  items: Array<{
    id: string | null;
    scopeKey: string;
    branchId: string | null;
    branchName: string;
    branchCode: string;
    documentType: 'SALES_INVOICE' | 'POS_INVOICE';
    documentLabel: string;
      prefix: string;
      defaultPrefix: string;
      configured: boolean;
      inherited?: boolean;
      sharedWithNormal?: boolean;
      nextNumber: string;
  }>;
}

// ---- Recurring Invoices ----
export const recurringInvoicesService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<RecurringInvoice>>('/sales/recurring-invoices', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<RecurringInvoiceKpiSummary>('/sales/recurring-invoices/summary', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<RecurringInvoice>(`/sales/recurring-invoices/${id}`, signal ? { signal } : undefined),
  create: (data: Partial<RecurringInvoice>) => api.post<RecurringInvoice>('/sales/recurring-invoices', data),
  update: (id: string, data: Partial<RecurringInvoice>) => api.patch<RecurringInvoice>(`/sales/recurring-invoices/${id}`, data),
  pause: (id: string) => api.patch<RecurringInvoice>(`/sales/recurring-invoices/${id}/pause`, {}),
  resume: (id: string) => api.patch<RecurringInvoice>(`/sales/recurring-invoices/${id}/resume`, {}),
  cancel: (id: string, reason: string) => api.idempotentPatch<RecurringInvoice>(`/sales/recurring-invoices/${id}/cancel`, { reason }),
  delete: (id: string) => api.delete<void>(`/sales/recurring-invoices/${id}`),
};

// ---- Payments Received ----
export interface PaymentNumberReservation {
  id: string;
  number: string;
  status: 'RESERVED' | 'RELEASED' | 'USED' | 'VETOED';
  reason: string;
  createdAt: string;
  reservedByName: string | null;
  resolutionReason: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
}

export const paymentsService = {
  getNumberReservations: () => api.get<{ prefix: string; nextNumber: string; items: PaymentNumberReservation[] }>('/sales/payment-number-reservations'),
  reserveNumbers: (values: number[], reason: string) => api.post<{ numbers: string[] }>('/sales/payment-number-reservations', { values, reason }),
  resolveNumberReservations: (ids: string[], action: 'RELEASE' | 'VETO', reason: string) => api.post<{ numbers: string[] }>('/sales/payment-number-reservations/resolve', { ids, action, reason }),
  /** Próximo número de cada serie general (recibos PAG, órdenes ORD...). */
  getDocumentNumbers: () => api.get<Array<{ prefix: string; nextNumber: string }>>('/sales/document-numbers'),
  getIntegrationPolicy: () => api.get<{ financeEnabled: boolean; accountingEnabled: boolean; accountingRequired: boolean }>('/sales/integration-policy'),
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<PaymentReceived>>('/sales/payments', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaymentKpiSummary>('/sales/payments/summary', { params: filters as any, signal }),
  getCustomerLookup: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<Pick<Customer,
    'id' | 'code' | 'name' | 'companyName' | 'status' | 'phone' | 'contactPhone'
    | 'balance' | 'balanceDue' | 'balanceFavor' | 'openingBalanceDue' | 'openingBalanceFavor'
    | 'customerBalanceAdjustmentDue' | 'generalBalanceDue'
  >>>('/sales/payments/customers/lookup', { params: filters as any, signal }),
  getAllCustomerLookup: (filters?: ApiFilters, signal?: AbortSignal) => fetchAllReportPages<Pick<Customer,
    'id' | 'code' | 'name' | 'companyName' | 'status' | 'phone' | 'contactPhone'
    | 'balance' | 'balanceDue' | 'balanceFavor' | 'openingBalanceDue' | 'openingBalanceFavor'
    | 'customerBalanceAdjustmentDue' | 'generalBalanceDue'
  >>((page) => paymentsService.getCustomerLookup(page, signal), { ...filters, pageSize: 200 }, signal),
  getEligibleCredits: (customerId: string, branchId?: string, signal?: AbortSignal) => api.get<CreditNote[]>('/sales/payments/eligible-credits', {
    params: { customerId, ...(branchId ? { branchId } : {}) },
    signal,
  }),
  getEligibleDebitNotes: (customerId: string, branchId?: string, signal?: AbortSignal) => api.get<Array<{ id: string; number: string; customerId: string; date: string; amount: number; currency: string; invoiceId: string | null }>>('/sales/payments/eligible-debit-notes', {
    params: { customerId, ...(branchId ? { branchId } : {}) },
    signal,
  }),
  getEligibleInvoices: (customerId: string, branchId?: string, signal?: AbortSignal) => api.get<Invoice[]>('/sales/payments/eligible-invoices', {
    params: { customerId, ...(branchId ? { branchId } : {}) },
    signal,
  }),
  getById: (id: string, signal?: AbortSignal) => api.get<PaymentReceived>(`/sales/payments/${id}`, signal ? { signal } : undefined),
  create: (data: Partial<PaymentReceived> & { cashRegisterId?: string; cashSessionId?: string; dueDate?: string; creditTermOverrideConfirmed?: boolean }, idempotencyKey?: string) => api.idempotentPost<PaymentReceived>('/sales/payments', data, idempotencyKey),
  createBatch: (payments: Array<Partial<PaymentReceived> & { dueDate?: string }>, idempotencyKey?: string) => api.idempotentPost<PaymentReceived[]>('/sales/payments/batch', { payments }, idempotencyKey),
  createMixed: (data: Partial<PaymentReceived> & { cashRegisterId?: string; cashSessionId?: string; dueDate?: string; creditTermOverrideConfirmed?: boolean; payments: Array<{ method: string; amount: number; currency?: 'NIO' | 'USD'; exchangeRate?: number; accountId?: string; bankAccountId?: string; cardCommissionPercent?: number; reference?: string; notes?: string }> }, idempotencyKey?: string) =>
    api.idempotentPost<PaymentReceived & { payments?: PaymentReceived[] }>('/sales/payments/mixed', data, idempotencyKey),
  changeMethodAndBank: (id: string, body: { method?: string; bankAccountId?: string; reason?: string }) => api.patch<{ updated: number }>(`/sales/payments/${id}/method-bank`, body),
  addReference: (id: string, reference: string) => api.patch<{ updated: number; reference: string }>(`/sales/payments/${id}/reference`, { reference }),
  update: (id: string, data: Partial<PaymentReceived>) => api.patch<PaymentReceived>(`/sales/payments/${id}`, data),
  checkNumber: (number: string, excludeId?: string) =>
    api.get<{ exists: boolean; record?: Pick<PaymentReceived, 'id' | 'number'> }>(`/sales/payments/check-number/${encodeURIComponent(number)}`, excludeId ? ({ excludeId } as any) : undefined),
  cancel: (id: string, reason?: string, idempotencyKey?: string) => api.idempotentPost<PaymentReceived>(`/sales/payments/${id}/cancel`, { reason }, idempotencyKey),
  delete: (id: string) => api.delete<void>(`/sales/payments/${id}`),
};

// ---- Sales Returns ----
export const salesReturnsService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<SalesReturn>>('/sales/returns', { params: filters as any, signal }),
  getSummary: (filters?: ApiFilters, signal?: AbortSignal) => api.get<SalesReturnKpiSummary>('/sales/returns/summary', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<SalesReturn>(`/sales/returns/${id}`, signal ? { signal } : undefined),
  create: (data: Partial<SalesReturn>, idempotencyKey?: string) => api.idempotentPost<SalesReturn>('/sales/returns', data, idempotencyKey),
  update: (id: string, data: Partial<SalesReturn>) => api.patch<SalesReturn>(`/sales/returns/${id}`, data),
  approve: (id: string, idempotencyKey?: string) => api.idempotentPatch<SalesReturn>(`/sales/returns/${id}/approve`, {}, idempotencyKey),
  process: (id: string, idempotencyKey?: string, invoiceId?: string) => api.idempotentPatch<SalesReturn>(`/sales/returns/${id}/process`, invoiceId ? { invoiceId } : {}, idempotencyKey),
  getChargeAccounts: (signal?: AbortSignal) => api.get<Record<'discountExpense' | 'couponExpense' | 'deliveryLossExpense', Array<{ id: string; code: string; name: string }>>>('/sales/returns/charge-accounts', { signal }),
  getLossContext: (params: { customerId?: string; invoiceId?: string; driverEmployeeId?: string; search?: string }, signal?: AbortSignal) => api.get<LossNoteContext>('/sales/returns/loss-context', { params: params as any, signal }),
  reject: (id: string) => api.idempotentPatch<SalesReturn>(`/sales/returns/${id}/reject`, {}),
  delete: (id: string) => api.delete<void>(`/sales/returns/${id}`),
  renumber: (id: string, number: string) => api.put<{ id: string; number: string }>(`/sales/returns/${id}/number`, { number }),
};

// ---- Credit Notes ----
export const creditNotesService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<CreditNote>>('/sales/credit-notes', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<CreditNote>(`/sales/credit-notes/${id}`, signal ? { signal } : undefined),
  create: (data: Partial<CreditNote>, idempotencyKey?: string) => api.idempotentPost<CreditNote>('/sales/credit-notes', data, idempotencyKey),
  update: (id: string, data: Partial<CreditNote>) => api.patch<CreditNote>(`/sales/credit-notes/${id}`, data),
  approve: (id: string, idempotencyKey?: string) => api.idempotentPatch<CreditNote>(`/sales/credit-notes/${id}/approve`, {}, idempotencyKey),
  issue: (id: string, idempotencyKey?: string) => api.idempotentPatch<CreditNote>(`/sales/credit-notes/${id}/issue`, {}, idempotencyKey),
  sendToCash: (id: string, data?: { notes?: string }) => api.post<any>(`/sales/credit-notes/${id}/send-to-cash`, data || {}),
  apply: (id: string, data: any, idempotencyKey?: string) => api.idempotentPatch<CreditNote>(`/sales/credit-notes/${id}/apply`, data, idempotencyKey),
  cancel: (id: string, reason: string) => api.idempotentPatch<CreditNote>(`/sales/credit-notes/${id}/cancel`, { reason }),
  delete: (id: string) => api.delete<void>(`/sales/credit-notes/${id}`),
};

export const creditDocumentsService = {
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<CreditDocument>>('/sales/credit-documents', { params: filters as any, signal }),
};

export const customerLoansService = {
  getConfig: (signal?: AbortSignal) => api.get<{ enabled: boolean }>('/sales/customer-loans/config', signal ? { signal } : undefined),
  getAll: (filters?: ApiFilters, signal?: AbortSignal) => api.get<PaginatedResponse<any> & { summary?: { totalContracts: number; activeContracts: number; outstandingByCurrency: Array<{ currency: string; amount: number }>; overdueByCurrency: Array<{ currency: string; amount: number }> } }>('/sales/customer-loans', { params: filters as any, signal }),
  getById: (id: string, signal?: AbortSignal) => api.get<any>(`/sales/customer-loans/${id}`, signal ? { signal } : undefined),
  approve: (id: string) => api.patch<any>(`/sales/customer-loans/${id}/approve`, {}),
  disburse: (id: string) => api.patch<any>(`/sales/customer-loans/${id}/disburse`, {}),
  cancel: (id: string) => api.patch<any>(`/sales/customer-loans/${id}/cancel`, {}),
  applyPayment: (id: string, data: Record<string, unknown>, idempotencyKey?: string) =>
    api.idempotentPost<any>(`/sales/customer-loans/${id}/payments`, data, idempotencyKey),
};

export const customerCreditRemindersService = {
  getConfig: () => api.get<any>('/sales/credit-reminders/config'),
  updateRule: (data: { scope: CustomerCreditReminderScope; frequency: CustomerCreditReminderFrequency; rule: CustomerCreditReminderRule | null }) =>
    api.put<any>('/sales/credit-reminders/config', data),
  list: (view: 'CREDIT' | 'LOAN' = 'CREDIT', status: 'PENDING' | 'SENT' | 'RESOLVED_BY_PAYMENT' | 'ALL' = 'PENDING') =>
    api.get<any[]>('/sales/credit-reminders', { params: { view, status } }),
  openDraft: (id: string, channel: 'WHATSAPP' | 'EMAIL', message?: string) => api.idempotentPost<any>(`/sales/credit-reminders/${id}/open`, { channel, ...(message ? { message } : {}) }),
  confirmSent: (id: string, draftVersion: number) => api.idempotentPatch<any>(`/sales/credit-reminders/${id}/confirm-sent`, { draftVersion }),
};

export const reportsService = {
  getAging: (customerId?: string) => api.get<any>('/sales/reports/aging', { customerId }),
  getSalesSummary: () => api.get<any>('/sales/reports/summary'),
};

export interface SalesDocumentSeries {
  documentType: string;
  label: string;
  prefix: string;
  defaultPrefix: string;
  configured: boolean;
  nextNumber: string;
}
