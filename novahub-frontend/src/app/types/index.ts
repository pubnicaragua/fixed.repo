// ============================================================
// Nova Hub ERP - TypeScript Types
// Mirrors Prisma schema for frontend type safety
// ============================================================

// ---- Shared / Base ----
export type EntityStatus = 'active' | 'inactive' | 'archived' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type DocumentStatus = 'draft' | 'in_process' | 'sent' | 'approved' | 'rejected' | 'cancelled' | 'DRAFT' | 'IN_PROCESS' | 'SENT' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type PaymentStatus = 'pending' | 'partial' | 'credit' | 'paid' | 'overdue' | 'refunded' | 'cancelled' | 'voided' | 'PENDING' | 'PARTIAL' | 'CREDIT' | 'PAID' | 'OVERDUE' | 'REFUNDED' | 'CANCELLED' | 'VOIDED';
export type PaymentMethod = 'cash' | 'transfer' | 'check' | 'card' | 'other' | 'customer_balance' | 'CASH' | 'TRANSFER' | 'CHECK' | 'CARD' | 'OTHER' | 'CUSTOMER_BALANCE' | 'WITHHOLDING';
export type Currency = 'USD' | 'EUR' | 'GTQ' | 'HNL' | 'NIO' | 'CRC' | 'PAB';

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  };
}

export interface ApiFilters {
  search?: string;
  paymentSource?: PaymentSourceFilter;
  /** Códigos/SKU separados por coma para resolver coincidencias exactas en cargas masivas. */
  codes?: string;
  categoryId?: string;
  brand?: string;
  stockStatus?: string;
  trackBatch?: boolean;
  type?: string;
  warehouseId?: string;
  branchId?: string;
  productId?: string;
  supplierId?: string;
  supplierInvoiceId?: string;
  status?: string;
  customerId?: string;
  purpose?: string;
  dateFrom?: string;
  dateTo?: string;
  upcomingFrom?: string;
  upcomingTo?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  /** Bounded bulk mode used by reports; regular lists remain capped at 200. */
  report?: boolean;
  /** Requiere el permiso export cuando se solicita una descarga masiva. */
  export?: boolean | string;
  /** Includes actor names in inventory movement exports. */
  includeUsers?: boolean | string;
  /** Omite relaciones pesadas cuando el exportador solo necesita columnas resumen. */
  light?: boolean | string;
  /** Incluye ítems inactivos (p. ej. servicios "No disponible") en el listado de inventario. */
  includeInactive?: boolean | string;
  /** Excluye facturas que ya tienen una devolución activa. */
  excludeReturned?: boolean | string;
}

export type SalesPageSize = 50 | 100 | 200 | 400 | 500;

export interface SalesPaginationControls {
  page: number;
  pageSize: SalesPageSize;
  total: number;
  /** Cuando la lista junta varios registros en una sola fila (p. ej. un recibo con varias facturas), cuántas filas se ven en esta página. */
  groupedRows?: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: SalesPageSize) => void;
}

// ---- Tenants ----
export interface Tenant {
  id: string;
  name: string;
  slug: string;
  logo?: string;
  primaryColor?: string;
  createdAt: string;
  updatedAt: string;
}

// ---- Users ----
export interface User {
  id: string;
  tenantId: string;
  /** Canonical ERP tenant id returned by the current auth/session API. */
  clientTenantId?: string;
  branchIds?: string[];
  isTenantAdmin?: boolean;
  isPlatformAdmin?: boolean;
  isPlatformSupportAgent?: boolean;
  email: string;
  name: string;
  avatar?: string;
  employee?: {
    id: string;
    employeeNumber?: string;
    firstName?: string;
    lastName?: string;
    isSeller?: boolean;
    employmentStatus?: string;
    clientTenantId?: string;
  } | null;
  role: 'admin' | 'manager' | 'employee' | 'viewer' | 'platform_support_agent';
  isActive: boolean;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// VENTAS (Sales)
// ============================================================

// ---- Customers ----
export interface CustomerHistoricalSummary {
  id: string;
  customerId: string;
  clientTenantId: string;
  activityType: string;
  recordCount: number;
  recordCountLabel?: string;
  measureLabel?: string | null;
  measureValue?: number | string | null;
  measureUnit?: string | null;
  amount: number | string;
  currency: 'NIO' | 'USD' | string;
  sourceFileName?: string | null;
  sourceFingerprint: string;
  importedById?: string | null;
  importedAt: string;
}

export type CustomerBalanceStatus = 'ACTIVE' | 'OVERDUE' | 'MATURED';

export interface CustomerContact {
  id: string;
  name?: string | null;
  roleOrRelationship?: string | null;
  phone?: string | null;
  email?: string | null;
  isPrimary: boolean;
  legacySource?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export type CustomerContactPayload = {
  id?: string;
  name?: string | null;
  roleOrRelationship?: string | null;
  phone?: string | null;
  email?: string | null;
  isPrimary?: boolean;
};

export interface Customer {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  companyName?: string | null;
  type: 'individual' | 'company';
  fiscalRegime?: string;
  customerClass?: string;
  taxId?: string;
  ruc?: string;
  dv?: string;
  razonSocial?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  department?: string;
  country?: string;
  countryCode?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  contacts?: CustomerContact[];
  contactsVersion?: number;
  primaryContact?: Pick<CustomerContact, 'id' | 'name' | 'roleOrRelationship' | 'phone' | 'email' | 'isPrimary'> | null;
  creditLimit: number;
  /** Moneda original en la que se configuró el límite de crédito. */
  creditLimitCurrency?: 'NIO' | 'USD';
  creditDays?: number | null;
  /** El cliente lleva flete (solo reportes de ventas y compras). */
  carriesFreight?: boolean;
  /** Saldo calculado en moneda base; puede coexistir con saldo a favor. */
  balanceDue?: number;
  balanceFavor?: number;
  openingBalanceDue?: number;
  openingBalanceFavor?: number;
  customerBalanceAdjustmentDue?: number;
  customerBalanceStatus?: CustomerBalanceStatus | null;
  /** Deuda general pendiente (saldo inicial más cargos importados). */
  generalBalanceDue?: number;
  balanceDueOriginalCurrencyBreakdown?: Array<{ currency: string; amount: number; count?: number }>;
  balanceFavorOriginalCurrencyBreakdown?: Array<{ currency: string; amount: number; count?: number }>;
  availableCredit?: number;
  customerLoansSummary?: {
    activeCount: number;
    totalCount: number;
    outstandingBalance: number;
    currency: string;
  };
  customerLoans?: CustomerLoan[];
  moraTypeId?: string | null;
  moraType?: { id: string; name: string; description: string; isActive: boolean } | null;
  balance: number;
  status: EntityStatus;
  notes?: string;
  priceListId?: string;
  portalUser?: { id: string; email: string; name?: string; isActive: boolean } | null;
  portalAccessEnabled?: boolean;
  priceList?: { id: string; code: string; name: string } | null;
  historicalSummaries?: CustomerHistoricalSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface CustomerLoan {
  id: string;
  customerId: string;
  principal: number | string;
  interest: number | string;
  interestMode?: 'NONE' | 'FIXED_AMOUNT' | 'PERCENTAGE' | string;
  interestRate?: number | string | null;
  total: number | string;
  frequency: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | null;
  dueDate: string;
  firstInstallmentDate?: string | null;
  planCalculationMode?: 'AMOUNT' | 'DEADLINE' | 'MANUAL' | null;
  planEnabled?: boolean;
  installmentAmount?: number | string | null;
  principalBalance?: number | string;
  interestBalance?: number | string;
  remindersEligibleAtIssue?: boolean;
  installments?: CustomerCreditInstallment[];
  currency: string;
  moraTypeId?: string | null;
  moraTypeNameSnapshot?: string | null;
  moraTypeDescriptionSnapshot?: string | null;
  invoice: {
    id: string;
    number: string;
    date: string;
    dueDate?: string | null;
    total: number | string;
    amountPaid: number | string;
    balance: number | string;
    currency: string;
    status: string;
  };
  moraType?: { id: string; name: string; description: string; isActive: boolean } | null;
}

export type ImageGalleryColumns = 1 | 2 | 3;
export type ImageGallerySize = 'small' | 'medium' | 'large';

export const ESTIMATE_IMAGE_TTL_MS = 5 * 60 * 1000; // 5 minutos de vigencia temporal

export function isEstimateImageExpired(img?: { createdAt?: string; url?: string } | null): boolean {
  if (!img) return true;
  if (!img.url || typeof img.url !== 'string' || !img.url.trim()) return true;
  if (!img.createdAt) return false;
  const createdTime = new Date(img.createdAt).getTime();
  if (isNaN(createdTime)) return false;
  return Date.now() - createdTime > ESTIMATE_IMAGE_TTL_MS;
}

export interface EstimateCustomField {
  id?: string;
  title: string;
  description: string;
  createdAt?: string;
}

export function isEstimateCustomFieldExpired(field?: { createdAt?: string } | null, ttlMs: number = ESTIMATE_IMAGE_TTL_MS): boolean {
  if (!field) return true;
  if (!field.createdAt) return false;
  const createdTime = new Date(field.createdAt).getTime();
  if (isNaN(createdTime)) return false;
  return Date.now() - createdTime > ttlMs;
}

export interface EstimateImageGalleryConfig {
  columns: ImageGalleryColumns;
  size: ImageGallerySize;
  showFileName?: boolean;
}

export interface EstimateImage {
  id: string;
  url: string;
  name: string;
  title?: string;
  caption?: string;
  description?: string;
  showFileName?: boolean;
  byteSize?: number;
  createdAt?: string;
}

export interface EstimateImagesPayload {
  items: EstimateImage[];
  columns?: ImageGalleryColumns;
  size?: ImageGallerySize;
  showFileName?: boolean;
  customFields?: EstimateCustomField[];
}

export function normalizeEstimateImages(rawImages: unknown): {
  items: EstimateImage[];
  columns: ImageGalleryColumns;
  size: ImageGallerySize;
  showFileName: boolean;
  customFields: EstimateCustomField[];
} {
  if (!rawImages) {
    return { items: [], columns: 2, size: 'medium', showFileName: true, customFields: [] };
  }
  let parsedImages = rawImages;
  if (typeof rawImages === 'string') {
    try {
      parsedImages = JSON.parse(rawImages);
    } catch {
      return { items: [], columns: 2, size: 'medium', showFileName: true, customFields: [] };
    }
  }
  if (Array.isArray(parsedImages)) {
    const validItems = parsedImages
      .filter(Boolean)
      .filter((img) => !isEstimateImageExpired(img))
      .map((img) => ({
        ...img,
        title: img.title || img.caption || '',
        description: img.description || (img.title && img.title !== img.caption ? img.caption : '') || '',
        showFileName: img.showFileName !== false,
      }));
    return {
      items: validItems,
      columns: 2,
      size: 'medium',
      showFileName: true,
      customFields: [],
    };
  }
  if (typeof parsedImages === 'object' && parsedImages !== null) {
    const obj = parsedImages as any;
    const rawList = Array.isArray(obj.items) ? obj.items : [];
    const validItems = rawList
      .filter(Boolean)
      .filter((img: any) => !isEstimateImageExpired(img))
      .map((img: any) => ({
        ...img,
        title: img.title || img.caption || '',
        description: img.description || (img.title && img.title !== img.caption ? img.caption : '') || '',
        showFileName: img.showFileName !== false,
      }));
    const rawCustomFields = Array.isArray(obj.customFields) ? obj.customFields : [];
    const customFields = rawCustomFields
      .filter((cf: any) => cf && typeof cf.title === 'string' && cf.title.trim())
      .filter((cf: any) => !isEstimateCustomFieldExpired(cf))
      .map((cf: any) => ({
        id: cf.id,
        title: cf.title.trim(),
        description: String(cf.description || '').trim(),
        createdAt: cf.createdAt,
      }));
    return {
      items: validItems,
      columns: obj.columns === 1 ? 1 : obj.columns === 3 ? 3 : 2,
      size: obj.size === 'small' || obj.size === 'large' ? obj.size : 'medium',
      showFileName: obj.showFileName !== false,
      customFields,
    };
  }
  return { items: [], columns: 2, size: 'medium', showFileName: true, customFields: [] };
}

// ---- Estimates ----
export interface Estimate {
  id: string;
  tenantId: string;
  number: string | null;
  customerId?: string;
  customer?: Customer;
  priceListId?: string;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  warehouseId?: string;
  warehouse?: { id: string; name: string } | null;
  date: string;
  expiryDate: string;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
  extraCostDescription?: string | null;
  extraCostAmount?: number;
  extraCharges?: Array<{ id?: string; description?: string | null; amount?: number }>;
  deliveryDescription?: string | null;
  deliveryAmount?: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  status: DocumentStatus;
  notes?: string;
  customCustomerName?: string;
  customCustomerEmail?: string;
  customCustomerPhone?: string;
  items: EstimateItem[];
  images?: EstimateImage[] | EstimateImagesPayload;
  customFields?: EstimateCustomField[];
  createdAt: string;
  updatedAt: string;
}

export interface EstimateItem {
  destinationPriceId?: string | null;
  destinationSnapshot?: string | null;
  id: string;
  estimateId: string;
  productId?: string;
  variantId?: string | null;
  productCode?: string | null;
  variantSku?: string | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  priceListId?: string | null;
  total: number;
}

// ---- Sales Orders ----
export interface SalesOrder {
  id: string;
  tenantId: string;
  number: string | null;
  customerId: string;
  customer?: Customer;
  priceListId?: string;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  estimateId?: string;
  date: string;
  expectedDelivery?: string;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
  extraCostDescription?: string | null;
  extraCostAmount?: number;
  extraCharges?: Array<{ id?: string; description?: string | null; amount?: number }>;
  deliveryDescription?: string | null;
  deliveryAmount?: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  accountId?: string;
  warehouseId?: string;
  warehouse?: { id: string; name: string } | null;
  status: 'DRAFT' | 'IN_PROCESS' | 'APPROVED' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'draft' | 'pending_review' | 'confirmed' | 'in_progress' | 'shipped' | 'delivered' | 'cancelled';
  notes?: string;
  paymentMethod?: string;
  items: SalesOrderItem[];
  createdAt: string;
  updatedAt: string;
  invoiceId?: string;
  invoiceNumber?: string;
  invoicedAt?: string;
  invoiceCreatedAt?: string;
  invoiceCreatedAt?: string;
  invoicedBy?: { id?: string; name?: string };
  paymentId?: string;
  paymentNumber?: string;
  paymentDate?: string;
  paymentCreatedAt?: string;
  paymentCreatedAt?: string;
  paymentStatus?: string;
  paymentAmount?: number;
  sellerEmployeeId?: string;
  sellerEmployee?: { id?: string; firstName?: string; lastName?: string };
  commissionType?: 'PERCENTAGE' | 'FIXED';
  commissionRate?: number;
  commissionAmount?: number;
}

export interface SalesOrderItem {
  destinationPriceId?: string | null;
  destinationSnapshot?: string | null;
  id: string;
  salesOrderId: string;
  productId?: string;
  variantId?: string | null;
  productCode?: string | null;
  variantSku?: string | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  priceListId?: string | null;
  total: number;
}

// ---- Invoices ----
export interface Invoice {
  remisionNumbers?: string[];
  /** Origen y destino de la remisión; solo llega cuando se pide para el reporte de facturas. */
  routes?: Array<{ origin: string | null; destination: string | null }>;
  /** Primera impresión del formato oficial; vacío = pendiente de facturar. */
  printedAt?: string | null;
  customerLoan?: {
    id?: string;
    number: string;
    planEnabled?: boolean;
    nextInstallment?: { id: string; installmentNumber: number; dueDate: string; remainingAmount: number } | null;
  } | null;
  id: string;
  tenantId: string;
  number: string | null;
  customerId: string;
  customer?: Customer;
  priceListId?: string;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  salesOrderId?: string;
  salesOrder?: { number?: string | null; status?: string; expectedDelivery?: string | null } | null;
  warehouseId?: string;
  date: string;
  dueDate: string;
  creditTermDeadline?: string | null;
  expectedDelivery?: string | null;
  subtotal: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
  extraCostDescription?: string | null;
  extraCostAmount?: number;
  extraCharges?: Array<{ id?: string; description?: string | null; amount?: number }>;
  deliveryDescription?: string | null;
  deliveryAmount?: number;
  amountPaid: number;
  balance: number;
  paymentMethod?: string | null;
  /** Indica que la factura fue financiada, incluso después de quedar pagada. */
  wasFinanced?: boolean;
  /** Disponibilidad en moneda base, excluyendo esta factura y considerando la deuda restante del cliente. */
  creditAvailableBase?: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  accountId?: string;
  registerId?: string | null;
  sessionId?: string | null;
  cashQueue?: {
    id: string;
    status: 'PENDING' | 'CLAIMED' | 'PAID' | 'CANCELLED' | string;
    registerId?: string | null;
    sessionId?: string | null;
    claimedById?: string | null;
    claimExpiresAt?: string | null;
    lastActivityAt?: string | null;
    createdAt?: string;
  } | null;
  sourceType?: 'ESTIMATE' | 'SALES_ORDER' | 'CASH_SALE' | 'RECURRING' | 'DIRECT' | string;
  sourceLabel?: string | null;
  status: PaymentStatus;
  cancellationRequests?: Array<{ status: string; createdAt?: string }>;
  creditNotes?: Array<{
    id: string;
    number: string;
    status: string;
    total: number;
    amountPaid: number;
    balance: number;
    dueDate?: string | null;
    payments?: Array<{ method?: string | null }>;
  }>;
  payments?: PaymentReceived[];
  paymentModality?: string | null;
  paymentMethodSummary?: string | null;
  paymentMethods?: string[];
  notes?: string;
  sellerEmployeeId?: string | null;
  commissionRate?: number | null;
  commissionType?: 'PERCENTAGE' | 'FIXED' | null;
  commissionAmount?: number | null;
  items: InvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  destinationPriceId?: string | null;
  destinationSnapshot?: string | null;
  id: string;
  invoiceId: string;
  productId?: string;
  variantId?: string | null;
  productCode?: string | null;
  variantSku?: string | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discount: number;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  priceListId?: string | null;
  total: number;
}

// ---- Recurring Invoices ----
export type RecurrenceFrequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'CUSTOM_DAYS' | 'TWICE_MONTHLY' | 'MONTHLY' | 'QUARTERLY' | 'SEMIANNUAL' | 'YEARLY';
export type RecurrenceFrequencyValue = RecurrenceFrequency | Lowercase<RecurrenceFrequency>;

export interface RecurringInvoice {
  id: string;
  /** Consecutivo de la empresa (FRC-001). Lo asigna el servidor al crear. */
  number?: string;
  tenantId: string;
  customerId: string;
  customer?: Customer;
  priceListId?: string;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  frequency: RecurrenceFrequencyValue;
  intervalDays?: number | null;
  dayOfMonth?: number | null;
  startDate: string;
  endDate?: string;
  nextInvoiceDate: string;
  subtotal: number;
  taxAmount: number;
  discountAmount?: number;
  total: number;
  extraCostDescription?: string | null;
  extraCostAmount?: number;
  extraCharges?: Array<{ id?: string; description?: string | null; amount?: number }>;
  deliveryDescription?: string | null;
  deliveryAmount?: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  accountId?: string;
  warehouseId?: string;
  warehouse?: { id: string; name: string } | null;
  status: 'active' | 'paused' | 'expired' | 'cancelled';
  sourceRecurringExpenseId?: string;
  sourceRecurringExpenseRef?: string;
  items: RecurringInvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

export type RecurringInvoiceStatus = 'active' | 'paused' | 'expired' | 'cancelled' | 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'CANCELLED';

export interface RecurringInvoiceItem {
  id: string;
  recurringInvoiceId: string;
  itemType?: 'product' | 'service' | 'PRODUCT' | 'SERVICE';
  productId?: string;
  variantId?: string | null;
  productCode?: string | null;
  variantSku?: string | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  serviceName?: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  discount?: number;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  priceListId?: string | null;
  total: number;
}

// ---- Payments Received ----
export interface CustomerCreditInstallment {
  id: string;
  installmentNumber: number;
  dueDate: string;
  principalAmount: number | string;
  interestAmount: number | string;
  totalAmount: number | string;
  principalPaid: number | string;
  interestPaid: number | string;
  remainingAmount?: number | string;
  status?: 'PENDING' | 'PARTIAL' | 'PAID' | string;
  overdue?: boolean;
  remindersEnabled?: boolean;
  allocations?: Array<{ id: string; principalAmount: number | string; interestAmount: number | string }>;
}

export type PaymentSourceFilter = 'ALL' | 'DOCUMENT' | 'INVOICE' | 'CREDIT' | 'LOAN' | 'GENERAL_BALANCE' | 'ADVANCE' | 'UNAPPLIED' | 'METHOD_TRANSFER' | 'METHOD_CHECK' | 'METHOD_CARD' | 'METHOD_CASH';

export interface PaymentReceived {
  /** Cobro de una nota de débito. */
  debitNoteId?: string | null;
  debitNoteNumber?: string | null;
  /** false: el cobro fue un abono a la nota; no la dejó pagada. */
  debitNoteSettled?: boolean | null;
  id: string;
  tenantId: string;
  number: string;
  customerId: string;
  customer?: Customer;
  invoiceId?: string;
  invoiceNumber?: string;
  invoice?: Invoice;
  /** Remisiones de la venta que cubre este pago (las envía el servidor). */
  remisionNumbers?: string[];
  creditNoteId?: string;
  creditNote?: CreditNote;
  balanceApplicationType?: 'GENERAL_BALANCE' | null;
  openingBalanceAppliedAmount?: number | null;
  appliedPrincipal?: number | string | null;
  appliedInterest?: number | string | null;
  appliedCurrency?: string | null;
  remainingPrincipal?: number | string | null;
  remainingInterest?: number | string | null;
  installmentAllocations?: Array<{ id: string; principalAmount: number | string; interestAmount: number | string; installment?: CustomerCreditInstallment }>;
  sourceType?: 'SALES_ORDER' | 'CASH_SALE' | string;
  sourceLabel?: string | null;
  date: string;
  amount: number;
  /** Monto que tenía el cobro antes de anularse (no aplicado). */
  cancelledAmount?: number | string | null;
  currency: Currency;
  exchangeRate?: number;
  baseAmount?: number;
  accountId?: string | null;
  bankAccountId?: string | null;
  bankAccount?: { id: string; bankName: string; accountNumber: string; currency?: string; cardCommissionPercent?: number };
  method: PaymentMethod | 'MIXED';
  reference?: string;
  notes?: string;
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
  payments?: PaymentReceived[];
  paymentLabel?: string;
  receiptGroupId?: string | null;
  settlesInvoice?: boolean;
  receiptInvoices?: Array<{ number: string; kind: 'INVOICE' | 'CREDIT' | 'DEBIT_NOTE'; concept: 'CANCELA' | 'ABONA'; amount: number; remissions: string[]; paymentIds: string[] }>;
  receiptAdvance?: number;
  paymentCount?: number;
  isGroupedPayment?: boolean;
  cardCommissionPercent?: number | null;
  /** Porcentaje de una línea de retención (método WITHHOLDING). */
  withholdingPercent?: number | string | null;
  /** Tipo de una línea de retención: DGI (IR/IVA) o IMI (alcaldía). Vacío = DGI. */
  withholdingKind?: 'DGI' | 'IMI' | string | null;
  cardCommissionAmount?: number | null;
  cardCommissionBaseAmount?: number | null;
  salesAccountingEnabledAtCreation?: boolean | null;
  cardCommissionAccountId?: string | null;
}

// ---- Sales Returns ----
export interface SelectedSalesReturnCharge {
  kind: 'EXTRA' | 'DELIVERY';
  sourceIndex: number;
  description?: string | null;
  amount: number;
}

/** Precio nuevo de una línea facturada (ajuste de precio por producto). */
export interface PriceAdjustmentInput { invoiceItemId: string; newPrice: number; quantity?: number }

export interface SalesReturn {
  kind?: 'LOSS' | null;
  lossAssumedBy?: 'DRIVER' | 'COMPANY' | null;
  driverEmployeeId?: string | null;
  driverName?: string | null;
  priceAdjustments?: Array<PriceAdjustmentInput & { description: string; oldPrice: number; amount: number }> | null;
  id: string;
  tenantId: string;
  number: string;
  customerId: string;
  customer?: Customer;
  priceListId?: string;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  invoiceId: string;
  warehouseId?: string;
  warehouse?: { id: string; name: string } | null;
  invoice?: Invoice;
  date: string;
  subtotal?: number;
  taxAmount?: number;
  discountAmount?: number;
  total: number;
  principalAmount?: number | string;
  interestAmount?: number | string;
  interestMode?: 'NONE' | 'FIXED_AMOUNT' | 'PERCENTAGE' | string;
  interestRate?: number | string | null;
  planEnabled?: boolean;
  frequency?: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | null;
  installmentAmount?: number | string | null;
  principalBalance?: number | string;
  interestBalance?: number | string;
  remindersEligibleAtIssue?: boolean;
  installments?: CustomerCreditInstallment[];
  selectedCharges?: SelectedSalesReturnCharge[] | null;
  baseTotal?: number;
  currency?: Currency;
  exchangeRate?: number;
  appliedToInvoice?: number;
  isPartial?: boolean;
  reason: string;
  accountId?: string;
  status: 'draft' | 'pending' | 'approved' | 'processed' | 'applied' | 'rejected' | 'DRAFT' | 'PENDING' | 'APPROVED' | 'PROCESSED' | 'APPLIED' | 'REJECTED';
  items: SalesReturnItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SalesReturnItem {
  id: string;
  salesReturnId: string;
  invoiceItemId?: string;
  productId?: string;
  variantId?: string | null;
  productCode?: string | null;
  variantSku?: string | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  originalQuantity?: number;
  quantityToInventory?: number;
  quantityDiscarded?: number;
  discardReason?: string | null;
  unitPrice: number;
  taxRate?: number;
  discount?: number;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  priceListId?: string | null;
  total: number;
}

// ---- Credit Notes ----
export interface CreditNote {
  id: string;
  tenantId: string;
  number: string;
  customerId: string;
  customer?: Customer;
  priceListId?: string;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  invoiceId?: string;
  invoice?: Pick<Invoice, 'id' | 'number' | 'status' | 'subtotal' | 'taxAmount' | 'discountAmount' | 'total' | 'amountPaid' | 'balance' | 'currency' | 'exchangeRate' | 'extraCostDescription' | 'extraCostAmount' | 'extraCharges' | 'deliveryDescription' | 'deliveryAmount' | 'baseTotal'>;
  salesReturnId?: string;
  warehouseId?: string;
  warehouse?: { id: string; name: string } | null;
  date: string;
  dueDate?: string | null;
  firstInstallmentDate?: string | null;
  planCalculationMode?: 'AMOUNT' | 'DEADLINE' | 'MANUAL' | null;
  planEnabled?: boolean;
  frequency?: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | null;
  installmentAmount?: number | string | null;
  installments?: CustomerCreditInstallment[];
  subtotal?: number;
  taxAmount?: number;
  discountAmount?: number;
  total: number;
  extraCostDescription?: string | null;
  extraCostAmount?: number;
  extraCharges?: Array<{ id?: string; description?: string | null; amount?: number }>;
  deliveryDescription?: string | null;
  deliveryAmount?: number;
  amountPaid?: number;
  balance?: number;
  cashQueue?: {
    id: string;
    status: 'PENDING' | 'CLAIMED' | 'PAID' | 'CANCELLED' | string;
    registerId?: string | null;
    sessionId?: string | null;
    claimedById?: string | null;
    claimExpiresAt?: string | null;
    createdAt?: string;
  } | null;
  currency?: Currency;
  exchangeRate?: number;
  status: 'draft' | 'approved' | 'active' | 'paid' | 'cancelled' | 'issued' | 'partial' | 'applied' | 'overdue' | 'voided' | 'DRAFT' | 'APPROVED' | 'ACTIVE' | 'PAID' | 'CANCELLED' | 'ISSUED' | 'PARTIAL' | 'APPLIED' | 'OVERDUE' | 'VOIDED';
  reason: string;
  accountId?: string;
  sellerEmployeeId?: string | null;
  commissionType?: 'PERCENTAGE' | 'FIXED' | null;
  commissionRate?: number | string | null;
  commissionAmount?: number | string | null;
  items: CreditNoteItem[];
  createdAt: string;
  updatedAt: string;
}

/** A normal credit note or a customer loan surfaced in the unified Credits view. */
export interface CreditDocument extends CreditNote {
  kind: 'CREDIT_NOTE' | 'CUSTOMER_LOAN';
  frequency?: 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | null;
  principal?: number | string;
  interest?: number | string;
  moraType?: { id: string; name: string; description?: string } | null;
  moraTypeNameSnapshot?: string | null;
  notes?: string | null;
  nextInstallment?: { id?: string; installmentNumber?: number; dueDate: string; remainingAmount: number | string } | null;
  overdueBalance?: number | string;
  paymentHistory?: Array<any>;
}

export interface CreditNoteItem {
  id: string;
  creditNoteId: string;
  productId?: string;
  variantId?: string | null;
  productCode?: string | null;
  variantSku?: string | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  discount?: number;
  irRate?: number;
  irTaxId?: string | null;
  irAmount?: number;
  priceListId?: string | null;
  total: number;
}

// ============================================================
// COMPRAS (Purchases)
// ============================================================

// ---- Suppliers ----
export interface Supplier {
  payableAccountCode?: string | null;
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type?: 'COMPANY' | 'INDIVIDUAL';
  companyName?: string | null;
  taxId?: string;
  ruc?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  paymentTerms?: string;
  balance: number;
  openingBalanceDue?: number;
  openingBalanceFavor?: number;
  balanceOriginalCurrencyBreakdown?: Array<{ currency: string; amount: number; count?: number }>;
  balanceFavorOriginalCurrencyBreakdown?: Array<{ currency: string; amount: number; count?: number }>;
  rating: number;
  status: EntityStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ---- Purchase Orders ----
export interface PurchaseOrder {
  id: string;
  tenantId: string;
  number: string;
  supplierId: string;
  supplier?: Supplier;
  date: string;
  expectedDelivery?: string;
  subtotal: number;
  taxAmount: number;
  withholdingTotal?: number;
  withholdingBase?: number;
  total: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  status: PurchaseOrderStatus;
  requestedBy: string;
  warehouseId?: string;
  warehouse?: Warehouse;
  address?: string;
  purchaseType?: string;
  includeTax?: boolean;
  taxRate?: number;
  withholdingRate?: number;
  withholdingAmount?: number;
  isService?: boolean;
  purchaseRequestId?: string;
  purchaseRequestNumber?: string;
  evidenceFileName?: string;
  evidenceFileType?: string;
  evidenceFileSize?: number;
  evidenceFileUrl?: string;
  notes?: string;
  items: PurchaseOrderItem[];
  receipts?: Array<{ id: string; number: string; status: string; items: Array<{ id: string; productId?: string; quantityReceived: number; quantityRejected?: number }> }>;
  createdAt: string;
  updatedAt: string;
}

export type PurchaseOrderStatus = 'draft' | 'in_process' | 'approved' | 'rejected' | 'DRAFT' | 'IN_PROCESS' | 'APPROVED' | 'REJECTED' | 'pending' | 'PENDING' | 'cancelled' | 'CANCELLED';

export interface PurchaseOrderItem {
  id: string;
  purchaseOrderId: string;
  productId?: string;
  variantId?: string;
  description?: string;
  commercialNoteSnapshot?: string | null;
  pendingCatalog?: Record<string, any>;
  code?: string;
  name?: string;
  category?: string;
  categoryId?: string;
  stockApplies?: boolean;
  stock?: number;
  currentStock?: number;
  quantity: number;
  unitPrice: number;
  taxRate?: number;
  taxType?: string;
  taxBase?: number;
  taxAmount?: number;
  withholdingType?: string;
  withholdingRate?: number;
  withholdingBase?: number;
  accountId?: string;
  costCenterId?: string;
  total: number;
}

// ---- Purchase Receipts ----
export interface InventoryCostOperationLine {
  description: string;
  quantity: number;
  sourceUnitCost: number;
  sourceSubtotal: number;
  sourceTaxAmount: number;
  sourceWithholdingAmount: number;
  sourceEffectiveTotal: number;
  taxRate: number;
  withholdingRate: number;
  baseUnitCost: number;
  totalCost: number;
  warehouseId?: string;
}

export interface InventoryCostOperation {
  productId: string;
  productCode?: string | null;
  productName: string;
  baseCurrency: Currency;
  sourceCurrency: Currency;
  exchangeRate: number;
  previousQuantity: number;
  previousUnitCost: number;
  previousTotalCost: number;
  receivedQuantity: number;
  receivedUnitCost: number;
  receivedSubtotal: number;
  receivedTaxAmount: number;
  receivedWithholdingTotal: number;
  receivedTotalCost: number;
  sourceReceivedSubtotal: number;
  sourceReceivedTaxAmount: number;
  sourceReceivedWithholdingTotal: number;
  sourceReceivedTotalCost: number;
  finalQuantity: number;
  newAverageCost: number;
  lines: InventoryCostOperationLine[];
}

export interface PurchaseReceipt {
  id: string;
  tenantId: string;
  number: string;
  purchaseOrderId: string;
  purchaseOrder?: PurchaseOrder;
  supplierId: string;
  supplier?: Supplier;
  date: string;
  status: 'pending' | 'received' | 'partial' | 'rejected' | 'with_incidents' | 'paid' | 'cancelled' | 'PENDING' | 'RECEIVED' | 'PARTIAL' | 'REJECTED' | 'WITH_INCIDENTS' | 'PAID' | 'CANCELLED';
  subtotal?: number;
  taxAmount?: number;
  withholdingTotal?: number;
  withholdingBase?: number;
  total?: number;
  currency?: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  freightCost?: number;
  insuranceCost?: number;
  customsCost?: number;
  otherCosts?: number;
  additionalCosts?: Record<string, any>;
  inventoryProcessedAt?: string;
  inventoryCostOperations?: InventoryCostOperation[];
  notes?: string;
  items: PurchaseReceiptItem[];
  supplierInvoices?: SupplierInvoice[];
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseReceiptItem {
  id: string;
  purchaseReceiptId: string;
  code?: string;
  name?: string;
  productId?: string;
  variantId?: string;
  warehouseId?: string;
  description: string;
  commercialNoteSnapshot?: string | null;
  pendingCatalog?: Record<string, any>;
  category?: string;
  categoryId?: string;
  stockApplies?: boolean;
  stock?: number;
  currentStock?: number;
  quantityOrdered: number;
  quantityReceived: number;
  quantityRejected?: number;
  unitPrice?: number;
  taxType?: string;
  taxBase?: number;
  taxAmount?: number;
  withholdingType?: string;
  withholdingRate?: number;
  withholdingBase?: number;
  accountId?: string;
  costCenterId?: string;
  inventoryProcessedQuantity?: number;
}

// ---- Supplier Invoices ----
export interface SupplierInvoice {
  id: string;
  tenantId: string;
  number: string;
  supplierId: string;
  supplier?: Supplier;
  purchaseOrderId?: string;
  purchaseReceiptId?: string;
  originType?: 'PURCHASE_REQUEST' | 'PURCHASE_ORDER' | 'DIRECT' | string;
  originLabel?: string | null;
  originNumber?: string | null;
  date: string;
  dueDate: string;
  subtotal: number;
  taxAmount: number;
  withholdingTotal?: number;
  withholdingBase?: number;
  total: number;
  amountPaid: number;
  balance: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  status: PaymentStatus;
  notes?: string;
  attachments?: SupplierInvoiceAttachment[];
  items: SupplierInvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SupplierInvoiceAttachment {
  id: string;
  supplierInvoiceId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  fileUrl: string;
  createdAt: string;
}

export interface SupplierInvoiceItem {
  id: string;
  supplierInvoiceId: string;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  taxType?: string;
  taxBase?: number;
  taxAmount?: number;
  withholdingType?: string;
  withholdingRate?: number;
  withholdingBase?: number;
  accountId?: string;
  costCenterId?: string;
  total: number;
}

// ---- Recurring Supplier Invoices ----
export interface RecurringSupplierInvoice {
  id: string;
  tenantId: string;
  supplierId: string;
  supplier?: Supplier;
  frequency: RecurrenceFrequencyValue;
  intervalDays?: number | null;
  dayOfMonth?: number | null;
  startDate: string;
  endDate?: string;
  nextInvoiceDate: string;
  warehouseId?: string | null;
  warehouse?: { id: string; name: string } | null;
  description?: string;
  subtotal?: number;
  taxAmount?: number;
  withholdingTotal?: number;
  total: number;
  currency: Currency;
  exchangeRate?: number;
  baseTotal?: number;
  status: 'active' | 'paused' | 'expired' | 'cancelled';
  items: RecurringSupplierInvoiceItem[];
  createdAt: string;
  updatedAt: string;
}

export interface RecurringSupplierInvoiceItem {
  id: string;
  recurringSupplierInvoiceId: string;
  productId?: string | null;
  variantId?: string | null;
  variant?: {
    id: string;
    sku: string;
    name: string;
    attributes?: Array<{ attributeId?: string; attributeName?: string; value?: string }> | null;
  } | null;
  description: string;
  commercialNoteSnapshot?: string | null;
  quantity: number;
  unitPrice: number;
  taxType?: string;
  taxRate?: number;
  withholdingType?: string;
  withholdingRate?: number;
  total: number;
}

// ---- Payments Made ----
export interface PaymentMade {
  id: string;
  tenantId: string;
  number: string;
  supplierId: string;
  supplier?: Supplier;
  supplierInvoiceId?: string;
  balanceApplicationType?: 'GENERAL_BALANCE' | null;
  openingBalanceAppliedAmount?: number | null;
  date: string;
  amount: number;
  currency: Currency;
  exchangeRate?: number;
  baseAmount?: number;
  accountId?: string;
  bankAccountId?: string;
  method: PaymentMethod | 'MIXED';
  reference?: string;
  /** Valor de presentación para listados agrupados; no se persiste en backend. */
  displayReference?: string;
  notes?: string;
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
  supplierInvoice?: {
    id: string;
    number: string;
    total?: number;
    amountPaid?: number;
    balance?: number;
    currency?: Currency;
    exchangeRate?: number;
    status?: PaymentStatus;
    items?: Array<{
      id?: string;
      productId?: string | null;
      description?: string;
      commercialNoteSnapshot?: string | null;
      quantity?: number;
      unitPrice?: number;
      total?: number;
      product?: { id?: string; code?: string; name?: string } | null;
      variantId?: string | null;
      variantSku?: string | null;
      variantName?: string | null;
      variantAttributes?: unknown;
      variant?: { id?: string; sku?: string; name?: string; attributes?: unknown } | null;
    }>;
    purchaseReceipt?: {
      id?: string;
      status?: string;
      total?: number;
      currency?: Currency;
      exchangeRate?: number;
      purchaseOrder?: { total?: number; currency?: Currency; exchangeRate?: number };
      items?: Array<{
        id?: string;
        productId?: string | null;
        variantId?: string | null;
        code?: string | null;
        name?: string | null;
        description?: string;
        commercialNoteSnapshot?: string | null;
        quantityReceived?: number;
        unitPrice?: number;
        product?: { id?: string; code?: string; name?: string } | null;
        variant?: { id?: string; sku?: string; name?: string; attributes?: unknown } | null;
      }>;
    } | null;
  } | null;
  payments?: PaymentMade[];
  paymentLabel?: string;
  paymentCount?: number;
  isGroupedPayment?: boolean;
}

// ---- Supplier Credits ----
export interface SupplierCredit {
  id: string;
  tenantId: string;
  number: string;
  supplierId: string;
  supplier?: Supplier;
  supplierInvoiceId?: string;
  supplierInvoice?: { id: string; number: string; date?: string; total?: number; status?: string } | null;
  date: string;
  dueDate?: string | null;
  interestRate?: number;
  hasInterest?: boolean;
  subtotal?: number;
  discountRate?: number;
  discountAmount?: number;
  taxType?: string;
  taxRate?: number;
  taxAmount?: number;
  withholdingType?: string;
  withholdingRate?: number;
  withholdingTotal?: number;
  total: number;
  currency?: string;
  exchangeRate?: number;
  baseTotal?: number;
  status: 'draft' | 'issued' | 'applied' | 'partial' | 'paid' | 'voided' | 'DRAFT' | 'ISSUED' | 'APPLIED' | 'PARTIAL' | 'PAID' | 'VOIDED';
  reason: string;
  items: SupplierCreditItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SupplierCreditItem {
  id: string;
  supplierCreditId: string;
  itemType?: 'PRODUCT' | 'SERVICE' | 'MANUAL' | string;
  productId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

// ============================================================
// FINANZAS (Finance)
// ============================================================

// ---- Accounts ----
export interface Account {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  parentId?: string;
  balance: number;
  currency: Currency;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---- Income ----
export interface Income {
  id: string;
  tenantId: string;
  number: string;
  accountId?: string | null;
  account?: Account;
  customerId?: string;
  customer?: Customer;
  date: string;
  amount: number;
  currency: Currency;
  exchangeRate?: number;
  baseAmount?: number;
  category: string;
  description: string;
  reference?: string;
  source?: string;
  sourcePaymentId?: string | null;
  notes?: string;
  /** OPERATING (por defecto), PARTNER_CONTRIBUTION, LOAN_RECEIVED o FINANCING. */
  kind?: 'OPERATING' | 'PARTNER_CONTRIBUTION' | 'LOAN_RECEIVED' | 'FINANCING';
  counterpartyName?: string | null;
  paymentMethod?: string | null;
  bankAccountId?: string | null;
  evidenceFileName?: string | null;
  evidenceFileType?: string | null;
  evidenceFileSize?: number | null;
  evidenceFileUrl?: string | null;
  interestRate?: number | null;
  termMonths?: number | null;
  createdAt: string;
  updatedAt: string;
}

// ---- Expenses ----
export interface Expense {
  id: string;
  /** Database-derived source permission row for merged Compras > Gastos lists. */
  originModule?: 'PURCHASES_EXPENSES' | 'FINANCIAL_EXPENSES';
  tenantId: string;
  number: string;
  accountId?: string | null;
  account?: Account;
  supplierId?: string;
  supplier?: Supplier;
  date: string;
  time?: string;
  amount: number;
  /** IVA reconocido dentro del importe total, si aplica. */
  taxAmount?: number;
  taxMode?: 'NONE' | 'INCLUDED_15' | 'ADDED_15' | 'MANUAL_ADDED' | 'MANUAL_INCLUDED';
  currency: Currency;
  exchangeRate?: number;
  baseAmount?: number;
  category: string;
  categoryCustom?: string;
  expenseCategoryId?: string;
  expenseCategory?: {
    id: string;
    name: string;
    code?: string;
    color?: string;
  };
  description: string;
  paidTo?: string;
  paymentSource?: 'CASH' | 'CARD' | 'TRANSFER' | 'CHECK' | 'OTHER' | 'EFECTIVO' | 'BAC' | 'LAFISE' | 'ATLANTIDA' | 'FICOHSA' | 'BANPRO' | 'BDF' | 'AVANZ';
  bankAccountId?: string | null;
  evidenceFileName?: string;
  evidenceFileType?: string;
  evidenceFileSize?: number;
  evidenceFileUrl?: string;
  reference?: string;
  source?: string;
  sourcePaymentId?: string | null;
  notes?: string;
  status: ExpenseStatus;
  createdAt: string;
  updatedAt: string;
}

export type ExpenseStatus = 'draft' | 'pending' | 'paid' | 'approved' | 'rejected' | 'DRAFT' | 'PENDING' | 'PAID' | 'APPROVED' | 'REJECTED';

// ---- Recurring Expenses ----
export interface RecurringExpense {
  id: string;
  tenantId: string;
  accountId: string;
  account?: Account;
  supplierId?: string;
  supplier?: Supplier;
  frequency: RecurrenceFrequencyValue;
  intervalDays?: number | null;
  dayOfMonth?: number | null;
  startDate: string;
  endDate?: string;
  nextDate: string;
  amount: number;
  taxAmount?: number;
  taxMode?: 'NONE' | 'INCLUDED_15' | 'ADDED_15' | 'MANUAL_ADDED' | 'MANUAL_INCLUDED';
  currency: Currency;
  exchangeRate?: number;
  baseAmount?: number;
  category: string;
  expenseCategoryId?: string | null;
  description: string;
  source?: string;
  paymentSource?: string;
  bankAccountId?: string;
  notes?: string;
  status: RecurringExpenseStatus;
  createdAt: string;
  updatedAt: string;
}

export type RecurringExpenseStatus = 'active' | 'paused' | 'expired' | 'cancelled' | 'ACTIVE' | 'PAUSED' | 'EXPIRED' | 'CANCELLED';
export type Frequency = RecurrenceFrequencyValue;

// ---- Journal Entries ----
export interface JournalEntry {
  id: string;
  tenantId: string;
  number: string;
  date: string;
  description: string;
  status: 'draft' | 'posted' | 'voided';
  lines: JournalEntryLine[];
  referenceType?: string;
  referenceId?: string;
  sourceCurrency?: string | null;
  baseCurrency?: string | null;
  baseExchangeRate?: number | string | null;
  costCenterId?: string;
  costCenter?: any;
  branchLinks?: Array<{ branch?: { id: string; code?: string; name: string } }>;
  createdBy?: { id: string; name: string; email?: string | null } | null;
  referenceNumber?: string | null;
  partyType?: 'CUSTOMER' | 'SUPPLIER';
  partyName?: string;
  createdAt: string;
  postedAt?: string | null;
  voidedAt?: string | null;
  updatedAt?: string;
}

export interface JournalEntryLine {
  id: string;
  journalEntryId: string;
  accountId: string;
  account?: Account;
  debit: number;
  credit: number;
  sourceDebit?: number | string | null;
  sourceCredit?: number | string | null;
  description?: string;
}

// ---- Transactions ----
export interface Transaction {
  id: string;
  tenantId: string;
  accountId: string;
  account?: Account;
  date: string;
  type: 'debit' | 'credit';
  amount: number;
  balance: number;
  description: string;
  referenceType?: string;
  referenceId?: string;
  createdAt: string;
}

// ============================================================
// INVENTARIO (Inventory)
// ============================================================

export interface Product {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  description?: string;
  commercialNote?: string | null;
  imageUrl?: string | null;
  imageUrlStorageUri?: string;
  categoryId?: string;
  brand?: string;
  brandId?: string | null;
  brandCustomerId?: string | null;
  brandCustomerName?: string | null;
  ownerCustomerId?: string | null;
  ownerCustomerName?: string | null;
  unit?: string;
  price: number;
  cost: number;
  salePrice: number;
  priceCurrency?: string;
  priceExchangeRate?: number;
  salePriceOriginal?: number;
  costPrice: number;
  taxRate: number;
  stock: number;
  minStock: number;
  maxStock?: number | null;
  trackSerialNumbers?: boolean;
  itemType?: 'PRODUCT' | 'SERVICE';
  trackInventory?: boolean;
  isActive?: boolean;
  status: EntityStatus;
  isVariable?: boolean;
  linkedAttributes?: Array<{
    attributeId: string;
    name?: string;
    selectedOptions: string[];
  }>;
  variants?: Array<{
    id: string;
    sku: string;
    name: string;
    priceModifier?: number;
    costModifier?: number;
    attributes?: Array<{
      attributeId: string;
      attributeName: string;
      value: string;
    }>;
  }>;
  stockLevels?: Array<{
    warehouseId: string;
    warehouse?: { id: string; name: string };
    variantId?: string | null;
    quantity: number;
    reserved?: number;
    minStock?: number;
    maxStock?: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface CostHistory {
  id: string;
  clientTenantId: string;
  productId: string;
  warehouseId?: string | null;
  date: string;
  documentType: 'PURCHASE_ORDER' | 'PURCHASE_RECEIPT' | 'SUPPLIER_INVOICE' | 'ADJUSTMENT' | string;
  documentId: string;
  documentNumber?: string | null;
  previousCost: number;
  previousQty: number;
  orderPrice: number;
  receivedCost: number;
  invoicedCost: number;
  quantityChange: number;
  newQuantity: number;
  newAverageCost: number;
  product?: Product;
}

export interface Warehouse {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  location?: string;
  isMain: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  branches?: { id: string; name: string; code?: string; isPrimary?: boolean }[];
  primaryBranch?: { id: string; name: string; code?: string } | null;
}

// ============================================================
// ROLES & SETTINGS
// ============================================================

export interface RoleManagement {
  id: string;
  tenantId: string;
  name: string;
  description?: string;
  permissions: Permission[];
  warehouseIds?: string[];
  color?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Permission {
  module: string;
  read: boolean;
  write: boolean;
  delete: boolean;
  create?: boolean;
  edit?: boolean;
  deactivate?: boolean;
  cancel?: boolean;
  import?: boolean;
  export?: boolean;
  allowedPriceListIds?: string[];
  [action: string]: unknown;
}

// ============================================================
// RECURSOS HUMANOS (HR)
// ============================================================

// ---- Employees ----
export interface Employee {
  id: string;
  userId?: string;
  clientTenantId?: string;
  tenantId: string;
  code: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  position: string;
  department: string;
  departmentId?: string;
  positionId?: string;
  managerId?: string;
  hireDate: string;
  terminationDate?: string;
  probationEndDate?: string;
  salary: number;
  salaryType: 'monthly' | 'biweekly' | 'hourly';
  currency: Currency;
  bankAccount?: string;
  taxId?: string;
  nationalId?: string;
  socialSecurityNumber?: string;
  address?: string;
  emergencyContact?: string;
  emergencyPhone?: string;
  status: 'active' | 'on_leave' | 'terminated';
  employmentStatus?: string;
  isSeller?: boolean;
  approvalStatus?: string;
  rejectionReason?: string;
  contractType?: string;
  payFrequency?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ---- Payroll ----
export interface Payroll {
  id: string;
  tenantId: string;
  number: string;
  periodStart: string;
  periodEnd: string;
  payDate: string;
  employeeCount: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  currency: Currency;
  status: 'draft' | 'processing' | 'approved' | 'paid';
  items: PayrollItem[];
  createdAt: string;
  updatedAt: string;
}

// ---- Payroll Items ----
export interface PayrollItem {
  id: string;
  payrollId: string;
  employeeId: string;
  employee?: Employee;
  baseSalary: number;
  overtime: number;
  bonuses: number;
  grossPay: number;
  taxDeduction: number;
  socialSecurity: number;
  otherDeductions: number;
  totalDeductions: number;
  netPay: number;
}

// ---- Time Off (Vacations) ----
export interface TimeOff {
  id: string;
  tenantId: string;
  employeeId: string;
  employee?: Employee;
  type: 'vacation' | 'sick_leave' | 'personal' | 'other';
  startDate: string;
  endDate: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  approvedById?: string;
  reason?: string;
  createdAt: string;
}

export type ActivityType = 'call' | 'meeting' | 'email' | 'task' | 'deadline' | 'event' | 'CALL' | 'MEETING' | 'EMAIL' | 'TASK' | 'DEADLINE' | 'EVENT';
export type TaskStatus = 'pending' | 'in_progress' | 'waiting_approval' | 'completed' | 'cancelled' | 'PENDING' | 'IN_PROGRESS' | 'WAITING_APPROVAL' | 'COMPLETED' | 'CANCELLED';

export interface Activity {
  id: string;
  tenantId: string;
  title: string;
  description?: string;
  type: ActivityType;
  assignedToId: string;
  assignedTo?: User;
  dueDate?: string;
  status: TaskStatus;
}

export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'open' | 'in_progress' | 'resolved' | 'closed';
export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT' | 'low' | 'medium' | 'high' | 'urgent';

export interface TicketProductLink {
  id: string;
  productId: string;
  invoiceItemId?: string | null;
  product?: { id: string; code?: string; name: string; type?: string } | null;
  invoiceItem?: { id: string; description: string; quantity?: number; unitPrice?: number; total?: number } | null;
}

export interface Ticket {
  id: string;
  number: string;
  subject: string;
  description: string;
  customerId?: string;
  customer?: Pick<Customer, 'id' | 'name' | 'code' | 'email' | 'phone'> | null;
  createdById?: string | null;
  createdBy?: Pick<User, 'id' | 'name' | 'email'> | null;
  assignedToId?: string;
  assignedTo?: Pick<User, 'id' | 'name' | 'email'> | null;
  categoryId?: string | null;
  category?: { id: string; name: string; color?: string | null } | null;
  invoiceId?: string | null;
  invoice?: { id: string; number: string; date?: string; total?: number; currency?: string; customerId?: string | null } | null;
  productId?: string | null;
  product?: { id: string; code?: string; name: string; type?: string } | null;
  productIds?: string[];
  ticketProducts?: TicketProductLink[];
  resolutionNote?: string | null;
  attachments?: Array<{ id: string; uri: string; uriStorageUri?: string; fileName: string; mimeType?: string | null; byteSize?: number; createdAt: string; uploadedBy?: Pick<User, 'id' | 'name' | 'email'> | null }>;
  clientTenant?: { id: string; name: string; slug?: string } | null;
  status: TicketStatus;
  priority: Priority;
  slaDueAt?: string;
  slaBreachedAt?: string;
  slaReminderSentAt?: string;
  resolvedAt?: string;
  closedAt?: string;
  evidenceUrl1?: string;
  evidenceUrl2?: string;
  createdAt: string;
  updatedAt?: string;
  _count?: {
    comments?: number;
  };
}

export interface TicketComment {
  id: string;
  ticketId: string;
  authorId: string;
  message: string;
  isInternal?: boolean;
  createdAt: string;
  updatedAt?: string;
  author?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface TicketAudit {
  id: string;
  ticketId: string;
  actorId?: string | null;
  action: string;
  message?: string | null;
  metadata?: Record<string, any> | null;
  createdAt: string;
  actor?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface Document {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
  folderId?: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  timestamp: string;
  read: boolean;
  link?: string | null;
  dedupeKey?: string | null;
  metadata?: unknown;
  isGroup?: boolean;
  groupCount?: number;
  unreadCount?: number;
  latestNotificationId?: string;
  notificationGroupId?: string;
}

export interface Transfer {
  id: string;
  number: string;
  fromId?: string;
  toId?: string;
  date: string;
  status: 'PENDING' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED';
  items?: {
    id: string;
    variantId: string;
    quantity: number;
    variant?: any;
  }[];
}

export interface Document {
  id: string;
  projectId?: string;
  name: string;
  url: string;
  size: number;
  mimeType: string;
  folder?: string;
  uploadedById: string;
}

export interface ActivityComment {
  id: string;
  activityId: string;
  authorId: string;
  body: string;
  createdAt: string;
  author?: { id: string; name: string | null } | null;
}

export interface ActivityReportFile {
  id: string;
  fileName: string;
  fileUrl: string;
  fileSize?: number | null;
  fileType?: string | null;
  uploadedAt: string;
}

/** Reporte de avance o de entrega de una tarea. */
export interface ActivityReport {
  id: string;
  activityId: string;
  authorId?: string;
  kind: 'PROGRESS' | 'DELIVERY' | 'NOTE' | string;
  body: string | null;
  progressPercent: number | null;
  isIncomplete: boolean;
  incompleteNote: string | null;
  flaggedAt?: string | null;
  flaggedBy?: { id: string; name: string | null } | null;
  createdAt: string;
  author?: { id: string; name: string | null; email?: string | null } | null;
  evidences: ActivityReportFile[];
}

/** Fila del centro de reportes: un reporte, o una evidencia anterior a los reportes (source = LEGACY_EVIDENCE). */
export interface ActivityReportFeedItem {
  id: string;
  source: 'REPORT' | 'LEGACY_EVIDENCE';
  activityId: string;
  task: { id: string; title: string; status: string; priority?: string; dueDate?: string | null; categoryId?: string | null; assignees: Array<{ id: string; name: string | null }> };
  kind: string;
  body: string | null;
  progressPercent: number | null;
  isIncomplete: boolean;
  incompleteNote: string | null;
  flaggedBy: { id: string; name: string | null } | null;
  flaggedAt: string | null;
  createdAt: string;
  author: { id: string; name: string | null } | null;
  files: ActivityReportFile[];
}

export interface ActivityReportsResponse {
  items: ActivityReportFeedItem[];
  summary: { total: number; withFiles: number; incomplete: number; authors: number; tasks: number };
  truncated: boolean;
}

export interface ActivitySubtask {
  id: string;
  activityId: string;
  title: string;
  isCompleted: boolean;
  completedAt?: string;
  completedBy?: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityTimeEntry {
  id: string;
  activityId: string;
  userId: string;
  user?: { id: string; name: string; email?: string };
  description?: string;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  isManual: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Clave de la categoría de una tarea. Las cinco originales (SISTEMAS, OPERACIONES…) se conservan y cada
 * empresa puede crear las suyas (CAT_…): ver ActivityCategoryItem.
 */
export type ActivityCategory = string;

/** Categoría de tareas editable por empresa (vista estilo Notion). Nunca se borra: se archiva. */
export interface ActivityCategoryItem {
  id: string;
  key: string;
  name: string;
  description: string | null;
  icon: string | null;
  color: string | null;
  position: number;
  isArchived: boolean;
  isDefault: boolean;
}

/** Entrada del historial de reasignaciones / auto-asignaciones (§3). */
export interface ActivityReassignmentEntry {
  id: string;
  date: string;
  fromUserId: string | null;
  fromUserName: string | null;
  toUserId: string;
  toUserName: string;
  reason: string;
  actorId: string | null;
  actorName: string | null;
  message: string;
}

export interface ActivityCustomField {
  key: string;
  value: string;
}

export type SlaStatus = 'NONE' | 'ON_TIME' | 'AT_RISK' | 'BREACHED';

export interface ActivityPause {
  id: string;
  reason: 'PRIORITY' | 'WAITING_THIRD_PARTY' | 'BLOCKER';
  note?: string | null;
  displacedByActivityId?: string | null;
  displacedBy?: { id: string; title: string } | null;
  pausedAt: string;
  pausedBy?: { id: string; name: string } | null;
  resumedAt?: string | null;
  resumedBy?: { id: string; name: string } | null;
  /** Si el plazo se detiene mientras dure la pausa. */
  approval: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedAt?: string | null;
  reviewedBy?: { id: string; name: string } | null;
  reviewNote?: string | null;
  extendedMinutes?: number | null;
  dueDateBefore?: string | null;
  dueDateAfter?: string | null;
}

export interface ActivityRebound {
  id: string;
  category: 'ERROR' | 'SCOPE_CHANGE' | 'BLOCKER' | 'UNCLASSIFIED';
  reason: string;
  rejectedAt: string;
  rejectedBy?: { id: string; name: string } | null;
  assigneeIds?: string[];
  source?: 'APP' | 'HISTORY';
  reviewedAt?: string | null;
  reviewedBy?: { id: string; name: string } | null;
}

/** Cuánto vale cada entrega según sus rebotes por error (0–100), por empresa. */
export interface ActivityScoringConfig {
  creditFirstPass: number;
  creditOneRebound: number;
  creditManyRebounds: number;
}

export interface Task {
  id: string;
  title: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  dueDate?: string;
  assignedTo?: string;
  assignedToId?: string;
  assignedUser?: { id: string; name: string; email?: string };
  assignments?: Array<{ id: string; userId?: string; user?: { id: string; name: string; email?: string } }>;
  parentActivityId?: string | null;
  recurrentRule?: { frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'; interval?: number; endAfterOccurrences?: number } | null;
  approvalNotes?: string | null;
  rejectedReason?: string | null;
  rejectedAt?: string | null;
  rejectedById?: string | null;
  rejectedBy?: { id: string; name: string } | null;
  categoryId?: ActivityCategory | null;
  customFields?: Record<string, string> | null;
  slaDueAt?: string | null;
  slaBreachedAt?: string | null;
  estimatedMinutes?: number | null;
  /** Cuándo pasó a completada (null en tareas anteriores a este registro). */
  completedAt?: string | null;
  /** Desde cuándo está en pausa (null si no lo está), con el historial de pausas y de rebotes. */
  pausedAt?: string | null;
  pauses?: ActivityPause[];
  rebounds?: ActivityRebound[];
  /** Quién creó la tarea (null en tareas anteriores que no se pudieron reconstruir). */
  createdById?: string | null;
  createdBy?: { id: string; name: string } | null;
  /** Primera vez que pasó a En progreso y quién la empezó. */
  startedAt?: string | null;
  startedBy?: { id: string; name: string } | null;
  /** Última vez que se mandó a revisión y quién la mandó. */
  submittedAt?: string | null;
  submittedBy?: { id: string; name: string } | null;
  /** Quién la marcó como completada o la aprobó. */
  completedBy?: { id: string; name: string } | null;
  /** Calificación 1–5 de quien revisó la tarea y su retroalimentación. */
  rating?: number | null;
  ratingComment?: string | null;
  ratedAt?: string | null;
  ratedBy?: { id: string; name: string } | null;
  reassignmentHistory?: ActivityReassignmentEntry[];
  /** Último reporte de avance (para mostrar el avance en la lista) y conteos de conversación y reportes. */
  reports?: Array<{ id: string; progressPercent?: number | null; isIncomplete?: boolean; createdAt: string; authorId?: string }>;
  _count?: { comments?: number; reports?: number };
  subtasks?: ActivitySubtask[];
  timeEntries?: ActivityTimeEntry[];
  evidences?: Array<{ id: string; fileName: string; fileUrl: string; fileSize?: number; uploadedAt: string; uploadedBy?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface Event {
  id: string;
  title: string;
  type?: 'EVENT' | 'MEETING' | string;
  description?: string;
  startDate: string;
  endDate: string;
  location?: string;
  attendees?: string[];
  guestEmails?: string[];
  cost?: number;
  income?: number;
  currency?: string;
  exchangeRate?: number;
  baseCost?: number | null;
  baseIncome?: number | null;
  expenseId?: string;
  incomeId?: string;
  status?: 'PENDING' | 'COMPLETED' | 'CANCELLED' | string;
  meetingUrl?: string | null;
  meetingPlatform?: string | null;
  meetingId?: string | null;
  meetingData?: any;
  createdAt: string;
}
export interface Reminder { id: string; title: string; description?: string; reminderDate: string; eventDate?: string; advanceMinutes?: number; repeatInterval?: number | null; repeatUnit?: 'MINUTES' | 'HOURS' | 'DAYS' | 'WEEKS' | 'MONTHS' | null; repeatTimeZone?: string | null; status: string; scope?: string; targetId?: string; activityId?: string; createdAt: string; }
export interface ActivityLog { id: string; action: string; entity: string; entityId: string; userId: string; timestamp: string; details?: string; activityId?: string; fileUrl?: string; fileName?: string; fileSize?: number; }

export interface Contract { id: string; number: string; title: string; clientId: string; startDate: string; endDate: string; value: number; currency?: Currency; exchangeRate?: number; status: string; createdAt: string; }
export interface LegalInvoice { id: string; number: string; type: string; amount: number; currency?: Currency; exchangeRate?: number; issueDate: string; dueDate: string; status: string; createdAt: string; }
export interface Report { id: string; title: string; type: string; generatedDate: string; format: string; size: number; createdBy: string; }
export interface File { id: string; name: string; type: string; size: number; uploadDate: string; uploadedBy: string; category: string; url: string; }

export interface Alert { id: string; title: string; content: string; type: string; severity?: string; isRead: boolean; createdAt: string; link?: string | null; metadata?: unknown; }
export interface MessageParticipant {
  id: string;
  name: string;
  email?: string;
  avatar?: string | null;
  role?: string;
}

export interface ChatMessage {
  id: string;
  content: string;
  createdAt: string;
  isRead: boolean;
  mine: boolean;
  sender: MessageParticipant;
  recipient: MessageParticipant;
  link?: string | null;
  attachments?: MessageAttachment[];
}

export interface MessageAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
}

export interface Message {
  id: string;
  title: string;
  kind: 'DIRECT' | 'SYSTEM' | 'SUPPORT';
  participant: MessageParticipant;
  preview: string;
  lastMessageAt: string;
  unreadCount: number;
  canReply: boolean;
  messages: ChatMessage[];
}
export interface PushNotification { id: string; title: string; content: string; type: string; sent?: boolean; isRead: boolean; createdAt: string; deviceId?: string; link?: string | null; metadata?: unknown; }

// ============================================================
// SOLICITUDES DE COMPRA
// ============================================================
export type PurchasePriority = 'NORMAL' | 'URGENT' | 'CRITICAL';
export type PurchaseRequestStatus = 'DRAFT' | 'SUBMITTED' | 'RECEIVED' | 'IN_REVIEW' | 'IN_QUOTATION' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'RETURNED_FOR_CORRECTION' | 'CONVERTED_TO_ORDER' | 'CLOSED' | 'CANCELLED';

export interface PurchaseRequestItem {
  id: string;
  purchaseRequestId: string;
  productId?: string;
  variantId?: string;
  code?: string;
  description: string;
  quantity: number;
  unitCost?: number;
  currentStock: number;
  minStock: number;
  warehouseId: string;
  observations?: string;
  product?: Product;
}

export interface PurchaseRequest {
  id: string;
  number: string;
  clientTenantId: string;
  warehouseId: string;
  warehouse?: Warehouse;
  supplierId?: string;
  supplier?: Supplier;
  branchId?: string;
  branch?: any;
  requestedById?: string | null;
  requestedBy?: { id: string; firstName: string; lastName: string; employeeNumber?: string } | null;
  requestedBySalesSellerId?: string | null;
  requestedBySalesSeller?: { id: string; code?: string; name: string } | null;
  userId?: string;
  date: string;
  requiredDate?: string;
  priority: PurchasePriority;
  status: PurchaseRequestStatus;
  justification?: string;
  notes?: string;
  items: PurchaseRequestItem[];
  management?: PurchaseManagement[];
  purchaseOrder?: { id: string; number: string; status?: string } | null;
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// GESTIÓN DE COMPRA
// ============================================================
export type PurchaseManagementStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'RETURNED_FOR_CORRECTION' | 'CONVERTED_TO_ORDER' | 'CANCELLED';

export interface PurchaseManagementItem {
  id: string;
  purchaseManagementId: string;
  productId?: string;
  variantId?: string;
  code?: string;
  description: string;
  quantityRequested: number;
  quantityProposed: number;
  unitPrice: number;
  discount: number;
  taxType: string;
  taxRate: number;
  taxBase: number;
  taxAmount: number;
  subtotal: number;
  total: number;
  accountId?: string;
  product?: Product;
}

export interface PurchaseManagement {
  id: string;
  number: string;
  purchaseRequestId?: string;
  purchaseRequest?: PurchaseRequest;
  clientTenantId: string;
  date: string;
  status: PurchaseManagementStatus;
  currency: string;
  exchangeRate: number;
  baseTotal?: number;
  supplierId?: string;
  supplier?: Supplier;
  quotationNumber?: string;
  quotationDate?: string;
  quotationValidity?: string;
  supplierContact?: string;
  paymentTerms?: string;
  creditDays?: number;
  advancePayment: number;
  expectedDelivery?: string;
  shippingCost: number;
  total: number;
  internalNotes?: string;
  notes?: string;
  approvedById?: string;
  approvedBy?: { id: string; name: string };
  approvedAt?: string;
  rejectionReason?: string;
  items: PurchaseManagementItem[];
  createdAt: string;
  updatedAt: string;
}

// ---- HR Extensions ----
export interface EmployeeChangeLog {
  id: string;
  employeeId: string;
  field: string;
  oldValue?: string;
  newValue?: string;
  changedById: string;
  effectiveDate: string;
  createdAt: string;
}

export interface VacationBalance {
  id: string;
  employeeId: string;
  year: number;
  totalDays: number;
  usedDays: number;
  pendingDays: number;
  remainingDays: number;
  employee?: { id: string; firstName: string; lastName: string; employeeNumber: string };
}

export interface AbsenceType {
  id: string;
  code: string;
  name: string;
  paidByCompanyPct: number;
  paidByThirdPartyPct: number;
  maxDays?: number;
  cap?: number;
  salaryBase: string;
  requiresDoc: boolean;
  isActive: boolean;
}

export interface KpiDefinition {
  id: string;
  name: string;
  description?: string;
  target?: number;
  weight: number;
  periodType: string;
  assignToType: string;
  assignToId?: string;
  isActive: boolean;
}

export interface KpiResult {
  id: string;
  employeeId: string;
  employee?: { id: string; firstName: string; lastName: string };
  kpiDefinitionId: string;
  kpiDefinition?: KpiDefinition;
  periodStart: string;
  periodEnd: string;
  target?: number;
  actual: number;
  weight: number;
  evaluatorId?: string;
  comment?: string;
  createdAt: string;
}
