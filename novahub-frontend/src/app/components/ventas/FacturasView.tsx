import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';
import { api } from '../../services/api';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { convertSalesDocumentAmounts } from '../../utils/documentCurrency';
import { isPartiallyPaidInvoice } from '../../utils/invoicePartialStatus';
import { DinicoFormButton } from './dinico/DinicoFormButton';
import { receiptFormData } from './dinico/formData';
import { matchesSalesDocumentSearch, purchaseLinkDetails } from './purchaseLinks';
import { invoiceFormData } from './dinico/formData';
import { DebitNoteButton } from './dinico/DebitNoteButton';
import { PendingTripCostsPanel } from '../flota/PendingTripCostsPanel';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as Sentry from '@sentry/react';
import { getOnlyWarehouseId } from '../../utils/single-warehouse';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { Copy,
  Bluetooth, ChevronDown, FileText, Plus, Printer, TrendingUp, CheckCircle2, AlertCircle, CreditCard, Eye, Trash2, Ban, ChevronLeft, Send, Inbox, Link2, Smartphone, Upload, Save, FileSpreadsheet, Download
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { useDirectCancellation } from './useDirectCancellation';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { Button } from '../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Input, QuantityInput } from '../ui/input';
import { Label } from '../ui/label';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { useLocalStorageState } from '../../hooks/useLocalStorageState';
import { customersService, invoicesService, paymentsService, type InvoiceKpiSummary } from '../../services/ventas.service';
import { useSalesIntegrationPolicy } from '../../hooks/useSalesIntegrationPolicy';
import { toast } from '@/app/services/toast';
import { toastInsufficientStock } from '../../utils/stockAlert';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { cn } from '../ui/utils';
import type { Invoice, Customer, Product, PaymentReceived, SalesPaginationControls } from '../../types';
import { Badge } from '../ui/badge';
import { Combobox } from '../ui/Combobox';
import { getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { CurrencySelector } from '../ui/CurrencySelector';
import { Switch } from '../ui/switch';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useSalesLineIncome } from '../../hooks/useSalesLineIncome';
import { InvoiceLineIncomeFields } from './InvoiceLineIncomeFields';
import { CreditTermDateField } from './CreditTermDateField';
import { useTheme } from '../../contexts/ThemeContext';
import { previewSalesTransactionPDF, printSalesPaymentTicket } from '../../utils/pdfGenerator';
import { getInvoicePaymentBalance, shouldSubmitExistingDraftBeforePayment } from '../../utils/invoicePaymentWorkflow';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { publicAccessService, publicLinkUrl } from '../../services/public-access.service';
import { InvoiceDetailSheet } from './InvoiceDetailSheet';
import { SalesLinePriceListSelect, PriceMissingBadge } from './SalesLinePriceListSelect';
import { getCatalogUnitPrice, formatSalesAmount, hasSalesProductPriceListConflict, hasSalesProductPriceListConflicts } from '../../utils/salesPriceList';
import { getSalesInvoiceOriginBadge } from '../../utils/document-origin-badges';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';
import { SalesListToolbar } from './SalesListToolbar';
import { SalesViewTutorial } from './SalesViewTutorial';
import { SalesKpiCard } from './SalesKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { buildInvoiceExportRows, exportInvoicesExcel, exportInvoicesPdf } from '../../utils/invoicesListExport';
import { InvoiceReportDialog } from './InvoiceReportDialog';
import { buildCustomerWhatsAppUrl, resolveCustomerPhone, WhatsAppActionButton } from './WhatsAppActionButton';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from '../compras/PurchaseAlertsButton';
import { cajaService, type CashRegister, type CashRegisterSession } from '../../services/caja.service';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatCivilDateTime, formatDateEs } from '../../utils/dateFormat';
import { getCreditTermDeadline } from '../../utils/creditTerms';
import { SALES_STATUS_COLORS, SALES_WORKFLOW_STATUS_COLORS } from '../../utils/salesStatus';
import { getInvoicePaymentPresentation, hasPaymentReferenceField, isBankPaymentMethod, requiresPaymentReference, isCardPaymentMethod, calculateCardCommission, formatCommissionPercent, paymentMethodLabel } from '../../utils/paymentMethods';
import { getSalesAdditionalCharges } from '../../utils/salesCharges';
import { getPaymentLineDocumentAmount } from '../../utils/paymentSettlement';
import { appliedAmount, displayedLineAmount, storedFromDisplayedAmount, emptyWithholding, isWithholdingActive, withWithholdingLine, type WithholdingConfig } from '../../utils/paymentWithholding';
import { PaymentWithholdingFields } from './PaymentWithholdingFields';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import { SalesActionTooltip, SalesActionTooltips } from './SalesActionTooltip';
import { clearSalesEditorDraft, getSalesEditorDraftKey, readSalesEditorDraft, writeSalesEditorDraft } from '../../services/sales-draft-storage';
import { SalesWarehouseStockHint } from './SalesWarehouseStockHint';
import { PoketPayLinkDialog } from './PoketPayLinkDialog';
import { PoketAppToAppDialog } from './PoketAppToAppDialog';
import { getAvailableSalesStock, getSingleSalesVariant } from '../../utils/sales-stock';
import { SalesVariantSelect } from './SalesVariantSelect';
import { SalesProductPicker, type SalesCatalogItem, type SalesCatalogVariant } from './SalesProductPicker';
import { UnifiedItemPicker, type UnifiedPickSelection } from './UnifiedItemPicker';
import { useSalesPricingDefaults, useUnifiedSalesForm } from '../../hooks/useUnifiedSalesForm';
import { SalesCustomerActionButton } from './SalesCustomerActionButton';
import { getCustomerDebtAmount, getCustomerFavorAmount, getMaximumCustomerFavorToApply } from '../../utils/customerBalance';
import { printThermalPaymentTicket } from '../../utils/thermalPaymentTicket';
import { equivalentInOtherCurrency, summarizeAmountsByCurrency } from '../../utils/currency';
import { allocatePaymentLinesToBalance, cashCoversPaymentChange, getPaymentCashBase, getPaymentChangeBase } from '../../utils/paymentSettlement';
import { splitFavorSurplus } from '../../utils/customerFavor';
import { CustomerFavorPanel, useCustomerFavorSurplus } from './CustomerFavorPanel';
import { useLoggedInSellerId } from '../../hooks/useLoggedInSellerId';
import { VoiceSaleComposer } from './VoiceSaleComposer';
import type { VoiceSaleLine, VoiceSaleMetadata } from '../../utils/voice-sale-parser';
import { SalesImportWizard } from './importacion/SalesImportWizard';
import { getCurrencyDecimalPlaces, roundCurrencyNumber } from '../../utils/currency';
import { calculateCustomerCreditPlanEstimate, type CustomerCreditFrequency, type CustomerCreditManualInstallmentDraft, type CustomerCreditPlanCalculationMode } from '../../utils/customerCreditInstallmentPlan';
import { CustomerCreditPlanEditor } from './CustomerCreditPlanEditor';
import { CustomerCreditCalendarSelector } from './CustomerCreditCalendarSelector';
import { generateCustomerCreditInstallmentReport } from '../../utils/customerCreditInstallmentReport';
import { TripCostBlock } from '../flota/TripCostBlock';
import { initialDocumentExchangeRate } from '../../utils/currency';
import { roundDecimal } from '../../utils/currency';
import { EditInvoiceNumberButton } from './EditInvoiceNumberButton';
import { EditInvoiceDatesButton } from './EditInvoiceDatesButton';
import { EditableDocumentNumber } from './EditableDocumentNumber';
import { VoidInvoiceNumbersButton } from './VoidInvoiceNumbersButton';
import { favorTerms } from '../../utils/favorTerminology';

interface FacturasViewProps {
  data: Invoice[];
  summaryData?: InvoiceKpiSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => void;
  customers?: Customer[];
  products?: Product[];
  productsLoading?: boolean;
  productsError?: boolean;
  series?: any[];
  warehouses?: any[];
  employees?: any[];
  invoiceDraft?: Partial<Invoice>;
  onClearInvoiceDraft?: () => void;
  targetInvoiceId?: string | null;
  onClearTargetInvoiceId?: () => void;
  targetInvoiceDetailId?: string | null;
  onClearTargetInvoiceDetailId?: () => void;
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  onDateRangeChange?: (dateFrom: string, dateTo: string) => void;
  selectedBranchId?: string;
  salesAlert?: PurchaseAlertDetail;
  isSidebarCollapsed?: boolean;
}

// Todos los estados posibles (para visualización en badges)
const statusOptions = [
  { label: 'Borrador', value: 'DRAFT', color: SALES_WORKFLOW_STATUS_COLORS.DRAFT },
  { label: 'Pendiente de cobro', value: 'PENDING', color: SALES_WORKFLOW_STATUS_COLORS.IN_PROCESS },
  { label: 'Enviada a caja', value: 'CASH_QUEUE', color: SALES_STATUS_COLORS.CREDIT },
  { label: 'Pago parcial', value: 'PARTIAL', color: SALES_STATUS_COLORS.CREDIT },
  { label: 'A crédito', value: 'CREDIT', color: SALES_STATUS_COLORS.CREDIT },
  { label: 'Pagada', value: 'PAID', color: SALES_STATUS_COLORS.PAID },
  { label: 'Pagada · A crédito', value: 'PAID_CREDIT', color: SALES_STATUS_COLORS.PAID },
  { label: 'Enviada a anulación', value: 'CANCELLATION_REQUESTED', color: SALES_STATUS_COLORS.CANCELLATION_REQUESTED },
  { label: 'Anulada', value: 'VOIDED', color: SALES_STATUS_COLORS.VOIDED },
  { label: 'Cancelada (borrador)', value: 'CANCELLED', color: SALES_WORKFLOW_STATUS_COLORS.CANCELLED },
];

const paymentMethodOptions = [
  { label: 'Efectivo', value: 'CASH' },
  { label: 'Tarjeta', value: 'CARD' },
  { label: 'Transferencia', value: 'TRANSFER' },
  { label: 'Cheque', value: 'CHECK' },
  { get label() { return favorTerms().Term; }, value: 'CUSTOMER_BALANCE' },
];

const isInvoiceInCashQueue = (invoice?: Partial<Invoice> | null) =>
  ['PENDING', 'CLAIMED'].includes(String(invoice?.cashQueue?.status || '').toUpperCase());

const invoiceStatusFilterKey = (invoice: Partial<Invoice>) => {
  if (invoice.cancellationRequests?.some((request) => ['PENDING', 'PROCESSING', 'FAILED'].includes(String(request.status || '').toUpperCase()))) return 'CANCELLATION_REQUESTED';
  if (isInvoiceInCashQueue(invoice)) return 'CASH_QUEUE';
  const status = String(invoice.status || '').toUpperCase();
  if (status === 'PAID' && invoice.wasFinanced) return 'PAID_CREDIT';
  if (isPartiallyPaidInvoice(invoice)) return 'PARTIAL';
  if (status === 'OVERDUE') return 'CREDIT';
  return status;
};

const invoiceIsOverdue = (invoice: Partial<Invoice>) => {
  const status = String(invoice.status || '').toUpperCase();
  if (['DRAFT', 'PAID', 'CANCELLED', 'VOIDED', 'REFUNDED'].includes(status) || Number(invoice.balance || 0) <= 0.01 || !invoice.dueDate) return false;
  const due = new Date(invoice.dueDate);
  due.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return due < today;
};

const invoiceStatusLabel = (invoice: Partial<Invoice>) => {
  const key = invoiceStatusFilterKey(invoice);
  if (key === 'CREDIT' && invoiceIsOverdue(invoice)) return 'A crédito · Atrasada';
  if (key === 'PARTIAL' && invoiceIsOverdue(invoice)) return 'Pago parcial · Atrasada';
  return statusOptions.find((option) => option.value === key)?.label || String(invoice.status || '—');
};

type InvoicePaymentLine = {
  method: string;
  amount: number;
  currency: 'NIO' | 'USD';
  exchangeRate: number;
  bankAccountId?: string;
  reference?: string;
  cardCommissionPercent?: number;
  cardCommissionAmount?: number;
  cardCommissionAccountId?: string;
};

type InvoiceSaveAction = 'SAVE' | 'DRAFT' | 'PENDING' | 'PAYMENT' | 'CREDIT' | 'CASH_QUEUE';

/** Campos de una línea del editor que usa el alta de productos y servicios. */
type EditorLine = {
  id?: string;
  productId?: string | null;
  productCode?: string | null;
  itemType?: string;
  variantId?: string | null;
  priceListId?: string | null;
  warehouseId?: string;
  description?: string;
  commercialNoteSnapshot?: string | null;
  quantity?: number | string;
  unitPrice?: number | string;
  total?: number | string;
  taxRate?: number | string;
  [key: string]: unknown;
};
type EditorProduct = SalesCatalogItem & { taxRate?: number | string | null };

export function FacturasView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, customers = [], products = [], productsLoading = false, productsError = false, series = [], warehouses = [], employees = [], invoiceDraft, onClearInvoiceDraft, targetInvoiceId, onClearTargetInvoiceId, targetInvoiceDetailId, onClearTargetInvoiceDetailId, pagination, onSearchChange, dateFrom = '', dateTo = '', onDateRangeChange, selectedBranchId = '', salesAlert, isSidebarCollapsed = false }: FacturasViewProps) {
  const destinationPricingEnabled = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');
  const invoiceListStartedAt = useRef<number | null>(typeof performance === 'undefined' ? null : performance.now());
  const invoiceListSpan = useRef<ReturnType<typeof Sentry.startInactiveSpan> | null>(Sentry.startInactiveSpan({ op: 'ui.load', name: 'Sales invoices list ready' }));
  const invoiceListMeasured = useRef(false);
  useEffect(() => {
    if (invoiceListMeasured.current || loading || summaryLoading) return;
    invoiceListMeasured.current = true;
    if (invoiceListStartedAt.current != null && typeof performance !== 'undefined') {
      performance.measure('novahub.sales.invoices-list-ready', { start: invoiceListStartedAt.current, end: performance.now() });
    }
    invoiceListSpan.current?.setAttribute('outcome', summaryError ? 'partial' : 'success');
    invoiceListSpan.current?.end();
    invoiceListSpan.current = null;
  }, [loading, summaryLoading, summaryError]);
  useEffect(() => () => {
    if (invoiceListMeasured.current || !invoiceListSpan.current) return;
    invoiceListSpan.current.setAttribute('outcome', 'cancelled');
    invoiceListSpan.current.end();
    invoiceListSpan.current = null;
  }, []);
  const {
    exchangeRate: globalRate,
    displayCurrency,
    baseCurrency,
    valuationMode,
    valuationModeLabel,
    valuationModeSuffix,
    displayMode,
    showValuationLegend,
    formatConvertedAmount,
    formatHistoricalAmount,
    formatCurrentAmount,
    convertAmount,
    convertCurrentAmount,
    convertBetweenCurrencies,
    formatExplicitAmount,
    toBaseAmount,
  } = useCurrency();
  const { user, canPerform } = useAuth();
  const loggedInSellerId = useLoggedInSellerId();
  const cashAvailabilityQuery = useQuery({
    queryKey: ['sales', 'open-cash-availability', user?.clientTenantId || user?.tenantId],
    queryFn: async () => {
      const response: any = await cajaService.getRegisters();
      const registers = Array.isArray(response) ? response : response?.data || [];
      return registers.some((register: any) => register.hasActiveSession);
    },
    enabled: Boolean(user?.clientTenantId || user?.tenantId),
    staleTime: 30_000,
  });
  const hasOpenCash = cashAvailabilityQuery.data === true;
  const lineIncome = useSalesLineIncome();
  const salesIntegrationQuery = useSalesIntegrationPolicy();
  const salesGeneralSettingsQuery = useSalesGeneralSettings();
  const allowCreditWithoutCustomerLimit = salesGeneralSettingsQuery.data?.allowCreditWithoutCustomerLimit === true;
  const salesAccountingRequired = salesIntegrationQuery.data?.accountingRequired ?? true;
  const salesFinanceEnabled = salesIntegrationQuery.data?.financeEnabled ?? true;
  const voiceDictationEnabled = salesGeneralSettingsQuery.data?.voiceDictationEnabled === true;
  const { themeConfig } = useTheme();
  const salesDraftStorageKey = getSalesEditorDraftKey('invoice', user?.tenantId, user?.id);
  const [searchTerm, setSearchTerm] = useState(() => {
    try {
      if (sessionStorage.getItem('global-search-module') !== 'facturas') return '';
      sessionStorage.removeItem('global-search-module');
      return sessionStorage.getItem('global-search-term') || '';
    } catch {
      return '';
    }
  });
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'BILLED' | 'RECEIVABLE' | 'OVERDUE' | 'DRAFT' | 'PENDING' | 'CASH_QUEUE' | 'PARTIAL' | 'CREDIT' | 'PAID' | 'PAID_CREDIT' | 'CANCELLATION_REQUESTED' | 'VOIDED' | 'CANCELLED'>('ALL');
  useEffect(() => { try { sessionStorage.removeItem('global-search-term') } catch {} }, [])
  const [pendingCancelIds, setPendingCancelIds] = useState<string[] | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelReleaseNumber, setCancelReleaseNumber] = useState(false);
  const [bulkReleaseNumber, setBulkReleaseNumber] = useState(false);
  const [cancelRelatedPayments, setCancelRelatedPayments] = useState(true);
  const directCancellation = useDirectCancellation();
  const [pendingBulkInvoiceActions, setPendingBulkInvoiceActions] = useState<{ draftIds: string[]; invoiceIds: string[] } | null>(null);
  const [bulkInvoiceActionReason, setBulkInvoiceActionReason] = useState('');
  const [bulkInvoiceActionReasonAttempted, setBulkInvoiceActionReasonAttempted] = useState(false);
  const [bulkInvoiceActionLoading, setBulkInvoiceActionLoading] = useState(false);
  const [pendingDraftCancelInvoiceId, setPendingDraftCancelInvoiceId] = useState<string | null>(null);
  const [draftCancelReason, setDraftCancelReason] = useState('');
  const [draftCancelReasonAttempted, setDraftCancelReasonAttempted] = useState(false);
  const [draftCancelLoading, setDraftCancelLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<any>(null);
  const [salesProductPickerItemId, setSalesProductPickerItemId] = useState<string | null>(null);
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);

  const getCatalogItemType = (product: any) => String(product?.itemType || product?.type || 'PRODUCT').toUpperCase();
  const normalizeCatalogTaxRatePercent = (value: unknown) => {
    const rate = Math.max(0, Number(value || 0));
    return rate > 0 && rate <= 1 ? rate * 100 : rate;
  };
  const productCatalog = products.filter((p) => getCatalogItemType(p) !== 'SERVICE');
  const serviceCatalog = products.filter((p) => getCatalogItemType(p) === 'SERVICE');
  const findProductForItem = (item: any) => products.find((product: any) => String(product.id) === String(item?.productId))
    || products.find((product: any) => product.code && String(product.code).trim().toUpperCase() === String(item?.code || item?.productCode || '').trim().toUpperCase())
    || products.find((product: any) => String(product.name || '').trim().toLowerCase() === String(item?.description || '').trim().toLowerCase());
  const getEffectiveServiceTaxRate = (item: any) => item?.taxRate !== undefined && item?.taxRate !== null
    ? normalizeCatalogTaxRatePercent(item.taxRate)
    : normalizeCatalogTaxRatePercent(findProductForItem(item)?.taxRate);
  const resolveItemType = (item: any) => {
    const catalogType = getCatalogItemType(findProductForItem(item));
    return catalogType === 'SERVICE' ? 'SERVICE' : (item.itemType || 'PRODUCT');
  };
  const getItemCatalog = (item: any) => {
    const catalog = resolveItemType(item) === 'SERVICE' ? serviceCatalog : productCatalog;
    if (!item?.productId || catalog.some((product) => product.id === item.productId)) return catalog;
    const linkedProduct = products.find((product) => product.id === item.productId);
    return [...catalog, linkedProduct || { id: item.productId, code: '', name: item.description || 'Artículo vinculado', itemType: item.itemType || 'PRODUCT' }];
  };
  const getActiveVariantCount = (product: any) => (product?.variants || []).filter((variant: any) => variant.isActive !== false).length;
  const showVariantColumn = (localDoc?.items || []).some((item: any) => (
    resolveItemType(item) !== 'SERVICE' && getActiveVariantCount(findProductForItem(item)) > 1
  ));
  const showPriceListColumn = (localDoc?.items || []).some((item: any) => (
    Boolean(item.productId)
  ));
  const productLineLayoutClass = showVariantColumn
    ? showPriceListColumn ? 'sales-quote-line-product-layout--variant-and-price' : 'sales-quote-line-product-layout--variant-only'
    : showPriceListColumn ? 'sales-quote-line-product-layout--price-only' : 'sales-quote-line-product-layout--product-only';
  const getDefaultWarehouseId = () => {
    const activeWarehouses = warehouses.filter((warehouse: any) => warehouse?.isActive !== false);
    // La API devuelve la bodega más reciente primero. Preferimos una bodega
    // activa con inventario para que el stock mostrado coincida con la salida.
    return activeWarehouses.find((warehouse: any) => Number(warehouse?.stockCount || 0) > 0)?.id
      || activeWarehouses[0]?.id
      || warehouses[0]?.id
      || '';
  };
  // Con una sola bodega activa no hay nada que elegir; si el documento guarda otra, el selector se muestra.
  const onlyWarehouseId = getOnlyWarehouseId(warehouses);
  const getItemWarehouseId = (item: any) => item?.warehouseId || localDoc?.warehouseId || getDefaultWarehouseId();
  const getItemStock = (item: any, product?: any) => getAvailableSalesStock(product || findProductForItem(item), getItemWarehouseId(item), item?.variantId);
  const [localRates, setLocalRates] = useState({ dRate: 0, tRate: 15 });
  const [pricingMode, setPricingMode] = useState<'global' | 'individual'>('global');
  const [isCreating, setIsCreating] = useState(false);
  // Diseño unificado (Configuración de Ventas): selector de productos y servicios, con IVA y descuento recordados.
  const unifiedDesign = useUnifiedSalesForm();
  const pricingDefaults = useSalesPricingDefaults();
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  // Muestra el % de descuento global aunque todavía esté en cero.
  const [discountOpen, setDiscountOpen] = useState(false);
  const pendingPricingDefaultsRef = useRef(false);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [paymentInvoiceInitialStatus, setPaymentInvoiceInitialStatus] = useState<string | null>(null);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  // Número del recibo del pago: se propone el siguiente de la serie y quien puede cambiar números lo edita aquí.
  const [paymentReceiptNumber, setPaymentReceiptNumber] = useState('');
  const [suggestedReceiptNumber, setSuggestedReceiptNumber] = useState('');
  const [partialPaymentEnabled, setPartialPaymentEnabled] = useState(false);
  const [paymentCreditPlanEnabled, setPaymentCreditPlanEnabled] = useState(false);
  const [paymentCreditPlanCalculationMode, setPaymentCreditPlanCalculationMode] = useState<CustomerCreditPlanCalculationMode>('AMOUNT');
  const [paymentCreditFrequency, setPaymentCreditFrequency] = useState<CustomerCreditFrequency>('WEEKLY');
  const [paymentCreditFirstInstallmentDate, setPaymentCreditFirstInstallmentDate] = useState('');
  const [paymentCreditInstallmentAmount, setPaymentCreditInstallmentAmount] = useState('');
  const [paymentCreditManualInstallments, setPaymentCreditManualInstallments] = useState<CustomerCreditManualInstallmentDraft[]>([{ dueDate: '', totalAmount: '', interestAmount: '0' }]);
  const [mixedPaymentEnabled, setMixedPaymentEnabled] = useState(false);
  const [paymentLines, setPaymentLines] = useState<InvoicePaymentLine[]>([]);
  const [withholding, setWithholding] = useState<WithholdingConfig>(emptyWithholding());
  const favorSurplusEnabled = useCustomerFavorSurplus();
  const [paymentDate, setPaymentDate] = useState('');
  const [paymentDueDate, setPaymentDueDate] = useState('');
  const [paymentCreditTermOverrideConfirmed, setPaymentCreditTermOverrideConfirmed] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentVoucher, setPaymentVoucher] = useState<{ payment: PaymentReceived; invoice: Invoice; remaining: number; change: number } | null>(null);
  const [ticketCopies, setTicketCopies] = useState('1');
  const [ticketBluetoothPrinting, setTicketBluetoothPrinting] = useState(false);
  const [ticketBluetoothError, setTicketBluetoothError] = useState('');
  const [cashRegisters, setCashRegisters] = useState<CashRegister[]>([]);
  const [cashRegisterId, setCashRegisterId] = useState('');
  const [cashSession, setCashSession] = useState<CashRegisterSession | null>(null);
  const [cashLoading, setCashLoading] = useState(false);
  const [sendToCashLoadingId, setSendToCashLoadingId] = useState<string | null>(null);
  const [creditInvoice, setCreditInvoice] = useState<Invoice | null>(null);
  const [creditInvoiceWasDraft, setCreditInvoiceWasDraft] = useState(false);
  const [creditDueDate, setCreditDueDate] = useState('');
  const [creditFirstInstallmentDate, setCreditFirstInstallmentDate] = useState('');
  const [creditInterestMode, setCreditInterestMode] = useState<'NONE' | 'FIXED_AMOUNT' | 'PERCENTAGE'>('NONE');
  const [creditInterestValue, setCreditInterestValue] = useState('');
  const [creditPlanEnabled, setCreditPlanEnabled] = useState(false);
  const [creditPlanCalculationMode, setCreditPlanCalculationMode] = useState<'AMOUNT' | 'DEADLINE' | 'MANUAL'>('AMOUNT');
  const [creditFrequency, setCreditFrequency] = useState<'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'>('WEEKLY');
  const [creditInstallmentAmount, setCreditInstallmentAmount] = useState('');
  const [creditManualInstallments, setCreditManualInstallments] = useState<CustomerCreditManualInstallmentDraft[]>([{ dueDate: '', totalAmount: '', interestAmount: '' }]);
  const [creditExcludedWeekdays, setCreditExcludedWeekdays] = useState<number[]>([]);
  const [creditHolidayIds, setCreditHolidayIds] = useState<string[]>([]);
  const [creditExcludedDates, setCreditExcludedDates] = useState<string[]>([]);
  const deferredPaymentCreditInstallmentAmount = useDebouncedValue(paymentCreditInstallmentAmount);
  const deferredCreditInstallmentAmount = useDebouncedValue(creditInstallmentAmount);
  const [creditTermOverrideConfirmed, setCreditTermOverrideConfirmed] = useState(false);
  const [creditNewLimit, setCreditNewLimit] = useState('');
  const [creditNewDays, setCreditNewDays] = useState('');
  const raisesCreditEnabled = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  // Con «fijar numeración» el número de la factura impresa se escribe al crearla, en vez de corregirlo después.
  const typeInvoiceNumber = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const canEditReceiptNumber = typeInvoiceNumber && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  useEffect(() => {
    if (!paymentDialogOpen) { setPaymentReceiptNumber(''); return; }
    let alive = true;
    void paymentsService.getDocumentNumbers()
      .then((series) => {
        const next = series.find((item) => item.prefix === 'PAG')?.nextNumber;
        if (!alive || !next) return;
        const value = String(next).toUpperCase();
        setSuggestedReceiptNumber(value);
        setPaymentReceiptNumber((current) => current || value);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [paymentDialogOpen]);
  // Al crear una factura se sugiere el siguiente número de la serie configurada (editable por quien factura).
  // El número ya no se reserva al abrir la factura: se asigna al facturar o imprimir (ver handleSaveInvoice).
  // El que le tocaría a esta factura, solo para mostrarlo: se asigna al guardar.
  const [suggestedNumber, setSuggestedNumber] = useState('');
  // Un borrador que viene de una orden también muestra el número que le tocaría.
  const formNeedsNumber = Boolean(!isCreating && localDoc?.id && (!localDoc.number || String(localDoc.number).startsWith('PEND-'))
    && !['CANCELLED', 'CANCELED', 'VOIDED', 'ANNULLED'].includes(String(localDoc.status || '').toUpperCase()));
  useEffect(() => {
    if (!isCreating && !formNeedsNumber) return;
    let alive = true;
    setSuggestedNumber('');
    void invoicesService.getNextNumber().then((next) => { if (alive && next) setSuggestedNumber(String(next).toUpperCase()); }).catch(() => undefined);
    return () => { alive = false; };
  }, [isCreating, formNeedsNumber]);
  // Número escrito directo en el formulario de una factura sin número: queda reservado al salir del campo.
  const [inlineNumber, setInlineNumber] = useState('');
  const [inlineReserved, setInlineReserved] = useState('');
  const [inlineNumberSaving, setInlineNumberSaving] = useState(false);
  const canEditInvoiceNumber = typeInvoiceNumber && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  const inlineInvoiceId = formNeedsNumber && canEditInvoiceNumber ? String(localDoc?.id || '') : '';
  const inlineAvailability = useDocumentNumberAvailability({ mode: 'edit', kind: 'invoices', id: inlineInvoiceId }, inlineNumber, Boolean(inlineInvoiceId));
  const newInvoiceAvailability = useDocumentNumberAvailability({ mode: 'create', kind: 'invoices' }, String(localDoc?.number || ''), isCreating && typeInvoiceNumber);
  const receiptAvailability = useDocumentNumberAvailability({ mode: 'create', kind: 'payments' }, paymentReceiptNumber, paymentDialogOpen && canEditReceiptNumber && paymentLines.length <= 1);
  useEffect(() => {
    setInlineNumber(''); setInlineReserved('');
    if (!inlineInvoiceId) return;
    let alive = true;
    void invoicesService.getNumberReservation(inlineInvoiceId).then((result) => {
      if (!alive) return;
      setInlineNumber(result?.number || ''); setInlineReserved(result?.number || '');
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [inlineInvoiceId]);
  const saveInlineNumber = async () => {
    if (!inlineInvoiceId || inlineNumberSaving) return;
    const value = inlineNumber.trim().toUpperCase();
    if (value === inlineReserved) return;
    if (value && !inlineAvailability.data?.available) return;
    setInlineNumberSaving(true);
    try {
      if (!value) {
        await invoicesService.clearNumberReservation(inlineInvoiceId);
        setInlineReserved('');
        toast.success('Se quitó el número escrito. La factura tomará el siguiente de la serie.');
      } else {
        const result = await invoicesService.reserveNumber(inlineInvoiceId, { number: value });
        const saved = String(result?.number || value).toUpperCase();
        setInlineNumber(saved); setInlineReserved(saved);
        toast.success(`El número ${saved} quedó guardado para esta factura.`);
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo guardar el número.');
    } finally {
      setInlineNumberSaving(false);
    }
  };
  const needsSuggestedNumber = false as boolean;
  useEffect(() => {
    if (!needsSuggestedNumber) return;
    let alive = true;
    void invoicesService.getNextNumber().then((next) => {
      if (alive && next) setLocalDoc((doc: any) => (doc && !String(doc.number || '').trim() ? { ...doc, number: String(next).toUpperCase() } : doc));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [needsSuggestedNumber]);
  // Con formatos oficiales, una factura emitida sigue «pendiente de facturar» hasta que se imprime.
  const awaitingPrint = (invoice: Partial<Invoice>) => raisesCreditEnabled && !invoice.printedAt && !['DRAFT', 'CANCELLED', 'VOIDED'].includes(String(invoice.status || '').toUpperCase());
  const [creditLoading, setCreditLoading] = useState(false);
  const [detailInvoice, setDetailInvoice] = useState<Invoice | null>(null);
  // Factura recién creada cuyo formulario de impresión debe abrirse solo (si la empresa lo activó).
  const [autoPrintInvoiceId, setAutoPrintInvoiceId] = useState<string | null>(null);
  // Antes de cambiar de estado una factura sin número (pasar a pendiente, a crédito o registrar el pago) se confirma el consecutivo.
  const [numberGate, setNumberGate] = useState<{ invoice: Invoice; run: () => void; suggested: string; editable: boolean } | null>(null);
  const [numberGateValue, setNumberGateValue] = useState('');
  const [numberGateLoading, setNumberGateLoading] = useState(false);
  const gateAvailability = useDocumentNumberAvailability({ mode: 'edit', kind: 'invoices', id: numberGate?.invoice.id }, numberGateValue, Boolean(numberGate?.editable));
  const askNumberThen = async (invoice: Invoice, run: () => void) => {
    const needs = Boolean(invoice.id && (!invoice.number || String(invoice.number).startsWith('PEND-'))
      && !['CANCELLED', 'CANCELED', 'VOIDED', 'ANNULLED'].includes(String(invoice.status).toUpperCase()));
    if (!needs) { run(); return; }
    const editable = typeInvoiceNumber && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
    const [next, reserved] = await Promise.all([
      invoicesService.getNextNumber().catch(() => ''),
      editable ? invoicesService.getNumberReservation(invoice.id).catch(() => null) : Promise.resolve(null),
    ]);
    const suggested = String(reserved?.number || next || '').toUpperCase();
    if (!suggested) { run(); return; }
    setNumberGateValue(suggested);
    setNumberGate({ invoice, run, suggested, editable });
  };
  // Factura sin número definitivo: el panel indica cuál le tocaría y permite escribir otro.
  const detailNeedsNumber = Boolean(detailInvoice && (!detailInvoice.number || String(detailInvoice.number).startsWith('PEND-'))
    && !['CANCELLED', 'CANCELED', 'VOIDED', 'ANNULLED'].includes(String(detailInvoice.status).toUpperCase()));
  const [detailSuggestedNumber, setDetailSuggestedNumber] = useState('');
  useEffect(() => {
    if (!detailNeedsNumber) { setDetailSuggestedNumber(''); return; }
    let alive = true;
    void invoicesService.getNextNumber().then((next) => { if (alive && next) setDetailSuggestedNumber(String(next).toUpperCase()); }).catch(() => undefined);
    return () => { alive = false; };
  }, [detailNeedsNumber, detailInvoice?.id]);
  // Con la opción de Configuración de ventas, imprimir (en cualquier formato) asigna el número a la factura que aún no lo tiene.
  const [numberOnPrint, setNumberOnPrint] = useState(false);
  useEffect(() => {
    let alive = true;
    void invoicesService.getNumberOnPrint().then((result) => { if (alive) setNumberOnPrint(Boolean(result?.invoiceOnPrint)); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const [salesImportOpen, setSalesImportOpen] = useState(false);
  const [paylinkInvoice, setPaylinkInvoice] = useState<Invoice | null>(null);
  const [poketAppInvoice, setPoketAppInvoice] = useState<Invoice | null>(null);
  useEffect(() => {
    if (!paymentVoucher) return;
    setTicketCopies('1');
    setTicketBluetoothPrinting(false);
    setTicketBluetoothError('');
  }, [paymentVoucher?.payment.id]);
  const localDocRef = useRef<any>(null);
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const commitLocalDoc = (nextDoc: any) => {
    const normalizedDoc = nextDoc && Array.isArray(nextDoc.items)
      ? {
        ...nextDoc,
        items: nextDoc.items.map((item: any) => resolveItemType(item) === 'SERVICE'
          ? { ...item, itemType: 'SERVICE', variantId: null, warehouseId: undefined }
          : item),
      }
      : nextDoc;
    localDocRef.current = normalizedDoc;
    setLocalDoc(normalizedDoc);
  };

  useEffect(() => {
    localDocRef.current = localDoc;
  }, [localDoc]);

  useEffect(() => {
    if (!salesDraftStorageKey || hydratedDraftKeyRef.current === salesDraftStorageKey) return;
    hydratedDraftKeyRef.current = salesDraftStorageKey;
    if (invoiceDraft) {
      const timer = window.setTimeout(() => setDraftHydrated(true), 0);
      return () => window.clearTimeout(timer);
    }
    const stored = readSalesEditorDraft<any>(salesDraftStorageKey);
    const timer = window.setTimeout(() => {
      if (stored) {
        if (stored.document) commitLocalDoc(stored.document);
        if (stored.editingId) setEditingId(stored.editingId);
        setIsCreating(Boolean(stored.isCreating));
        const rates = stored.metadata?.localRates;
        if (rates && typeof rates === 'object') setLocalRates(rates as { dRate: number; tRate: number });
        const storedPricingMode = stored.metadata?.pricingMode;
        if (storedPricingMode === 'global' || storedPricingMode === 'individual') setPricingMode(storedPricingMode);
      }
      setDraftHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [invoiceDraft, salesDraftStorageKey]);

  useEffect(() => {
    if (!draftHydrated || !salesDraftStorageKey || invoiceDraft) return;
    if (!localDoc || (!editingId && !isCreating)) {
      clearSalesEditorDraft(salesDraftStorageKey);
      return;
    }
    writeSalesEditorDraft(salesDraftStorageKey, {
      editingId,
      isCreating,
      document: localDoc,
      metadata: { localRates, pricingMode },
    });
  }, [draftHydrated, editingId, invoiceDraft, isCreating, localDoc, localRates, pricingMode, salesDraftStorageKey]);

  const paymentCurrency = paymentLines[0]?.currency || displayCurrency;
  const paymentLineRate = (currency: 'NIO' | 'USD') => currency === baseCurrency ? 1 : Number(globalRate || 1);
  const paymentLine = (method: string, amount = 0, currency: 'NIO' | 'USD' = displayCurrency): InvoicePaymentLine => ({
    method,
    amount,
    currency,
    exchangeRate: paymentLineRate(currency),
  });

  useEffect(() => {
    if (!paymentDialogOpen || !paymentInvoice) return;
    let active = true;
    setCashLoading(true);
    setCashSession(null);
    cajaService.getRegisters()
      .then((response: any) => {
        if (!active) return;
        const registers = (Array.isArray(response) ? response : response?.data || [])
          .filter((register: CashRegister) => register.hasActiveSession);
        setCashRegisters(registers);
        setCashRegisterId((current) => registers.some((register: CashRegister) => register.id === current)
          ? current
          : registers.length === 1 ? registers[0].id : '');
      })
      .catch(() => {
        if (active) {
          setCashRegisters([]);
          setCashRegisterId('');
        }
      })
      .finally(() => { if (active) setCashLoading(false); });
    return () => { active = false; };
  }, [paymentDialogOpen, paymentInvoice?.id]);

  useEffect(() => {
    if (!paymentDialogOpen || !cashRegisterId) {
      setCashSession(null);
      return;
    }
    let active = true;
    setCashLoading(true);
    cajaService.getActiveSession(cashRegisterId)
      .then((session) => { if (active) setCashSession(session?.status === 'OPEN' ? session : null); })
      .catch(() => { if (active) setCashSession(null); })
      .finally(() => { if (active) setCashLoading(false); });
    return () => { active = false; };
  }, [paymentDialogOpen, cashRegisterId]);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  const getCustomerPriceListId = (customerId?: string | null) => {
    const customer = customers.find((entry: any) => entry.id === customerId);
    return customer?.priceListId || (customer as any)?.priceList?.id || null;
  };

  const getCustomerPhone = (invoice: Invoice | null = localDoc): string | null => {
    if (!invoice) return null;
    return resolveCustomerPhone(invoice.customerId, invoice.customer, customers, invoice.customCustomerPhone);
  };

  const handleWhatsApp = async (invoiceOverride?: Invoice) => {
    const invoice = invoiceOverride || localDoc;
    const phone = getCustomerPhone(invoice);
    if (!phone) { toast.error('El cliente no tiene un número asociado para enviar la factura por WhatsApp'); return; }
    if (!invoice?.id) {
      toast.info('Guarda la factura como borrador para habilitar el envío por WhatsApp.');
      return;
    }
    const whatsappToastId = toast.loading('Preparando factura para WhatsApp...');
    const customerName = invoice?.customer?.name || customers.find((entry) => entry.id === invoice?.customerId)?.name || '';
    let message = `Hola ${customerName}, te compartimos la factura ${invoice?.number} por un total de ${invoice?.currency === 'USD' ? '$' : 'C$'}${formatSalesAmount(invoice?.total)}.`;
    try {
      if (invoice?.customerId && invoice?.id) {
        const [documentLink, portalLink] = await Promise.all([
          publicAccessService.createDocumentLink({ customerId: invoice.customerId, documentType: 'invoice', documentId: invoice.id, allowPrint: true, allowDownload: true, allowRelated: true }),
          publicAccessService.createPortalLink({ customerId: invoice.customerId }),
        ]);
        message += `\n\nPodés consultar la factura de forma segura aquí:\n${publicLinkUrl(documentLink.path)}`;
        message += `\n\nPortal del cliente (historial y saldo):\n${publicLinkUrl(portalLink.path)}`;
      } else {
        message += ' Adjunto encontrarás el documento PDF con todos los detalles.';
      }
    } catch (error) {
      console.warn('No se pudo crear el enlace seguro de la factura, se conserva el mensaje actual.', error);
      message += ' Adjunto encontrarás el documento PDF con todos los detalles.';
    }
    const whatsappUrl = buildCustomerWhatsAppUrl(phone, message);
    if (!whatsappUrl) { toast.error('El cliente no tiene un teléfono E.164 válido para WhatsApp.', { id: whatsappToastId }); return; }
    window.open(whatsappUrl, '_blank');
    toast.success('Factura preparada y WhatsApp abierto', { id: whatsappToastId });
  };

  const isSerialTracked = (product: any) =>
    Boolean(
      product?.trackSerialNumbers ||
      product?.serialTracking ||
      product?.serialNumberTracking ||
      String(product?.trackingType || '').toUpperCase() === 'SERIAL',
    );

  const getAvailableSeriesForItem = (item: any) => {
    if (!item?.productId) return [];
    return series.filter((s: any) => {
      const sameProduct = s.productId === item.productId || s.product?.id === item.productId;
      if (!sameProduct) return false;
      if (item.warehouseId) {
        const serialWh = s.warehouseId || s.warehouse?.id;
        if (serialWh && serialWh !== item.warehouseId) return false;
      }
      const status = String(s.status || 'AVAILABLE').toUpperCase();
      return ['AVAILABLE', 'IN_STOCK', 'ACTIVE', ''].includes(status);
    });
  };

  // La factura no tiene una columna propia para el modo de cargos. Se conserva
  // mediante los campos del documento: cargos en las líneas significan
  // "Por producto"; cargos solo en el encabezado significan "Global".
  const inferPricingMode = (doc: any): 'global' | 'individual' => (
    (doc?.items || []).some((line: any) =>
      Number(line.discount || 0) !== 0 || Number(line.taxRate || 0) !== 0,
    ) ? 'individual' : 'global'
  );

  type ExtraChargeLine = { id: string; description: string; amount: number };

  const normalizeExtraCharges = (doc: any): ExtraChargeLine[] => {
    if (Array.isArray(doc?.extraCharges)) {
      return doc.extraCharges.map((charge: any, index: number) => ({
        id: String(charge?.id || `extra-${index}`),
        description: String(charge?.description || ''),
        amount: Math.max(0, Number(charge?.amount || 0)),
      }));
    }
    const amount = Math.max(0, Number(doc?.extraCostAmount || 0));
    const description = String(doc?.extraCostDescription || '').trim();
    return amount > 0 || description
      ? [{ id: 'legacy-extra-0', description, amount }]
      : [];
  };

  const getExtraChargesPayload = (doc: any = localDoc) => normalizeExtraCharges(doc)
    .map(({ description, amount }) => ({ description: description.trim(), amount: Math.max(0, Number(amount || 0)) }))
    .filter((charge) => charge.amount > 0 || charge.description);

  const getExtraChargesAmount = (doc: any = localDoc) => getExtraChargesPayload(doc)
    .reduce((sum, charge) => sum + Number(charge.amount || 0), 0);

  const getLegacyExtraCostFields = (charges: Array<{ description: string; amount: number }>) => ({
    extraCostDescription: charges.length === 1
      ? charges[0].description || null
      : charges.length > 1 ? 'Varios costes extra' : null,
    extraCostAmount: charges.reduce((sum, charge) => sum + Number(charge.amount || 0), 0),
  });

  // Helper para mostrar la fecha sin desfase de zona horaria (UTC-local)
  const formatDateSafe = (dateStr: string) => {
    if (!dateStr) return 'N/A';
    const clean = dateStr.includes('T') ? dateStr.split('T')[0] : dateStr;
    const [y, m, d] = clean.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    return formatDateEs(new Date(y, m - 1, d));
  };

  const formatDateTimeSafe = (dateStr: string) => {
    if (!dateStr) return 'N/A';
    const parsed = new Date(dateStr);
    return Number.isNaN(parsed.getTime()) ? dateStr : formatDateEs(dateStr, true);
  };

  useEffect(() => {
    if (!invoiceDraft) return;

    const draftId = (invoiceDraft as Partial<Invoice>).id;
    const isExistingInvoice = Boolean(draftId);
    setIsCreating(!isExistingInvoice);
    setEditingId(isExistingInvoice ? draftId! : null);
    const draftSnapshot = JSON.parse(JSON.stringify(invoiceDraft));
    const draftWarehouseId = String(draftSnapshot.warehouseId || '').trim()
      || (!isExistingInvoice ? getDefaultWarehouseId() : '');
    const draftItems = (draftSnapshot.items || []).map((item: any) => ({
      ...item,
      warehouseId: item.warehouseId || draftWarehouseId || undefined,
    }));
    setLocalDoc({
      ...draftSnapshot,
      warehouseId: draftWarehouseId || draftSnapshot.warehouseId || null,
      items: draftItems,
      extraCharges: normalizeExtraCharges(draftSnapshot),
    });
    setPricingMode(inferPricingMode(draftSnapshot));
    setDiscountOpen(false);
    pendingPricingDefaultsRef.current = false;

    const sub = Number(invoiceDraft.subtotal || 0);
    if (sub > 0) {
      const dRate = (Number(invoiceDraft.discountAmount || 0) / sub) * 100;
      const tRate = Number(invoiceDraft.taxAmount || 0) > 0 ? 15 : 0;
      setLocalRates({ dRate: roundDecimal(dRate, 2), tRate: roundDecimal(tRate, 2) });
    } else {
      setLocalRates({ dRate: 0, tRate: 15 });
    }

    if (onClearInvoiceDraft && !isExistingInvoice) {
      setTimeout(() => onClearInvoiceDraft(), 0);
    }
  }, [invoiceDraft]);

  // El documento abierto es un snapshot local. Las actualizaciones de la
  // lista paginada no deben reemplazarlo con una respuesta parcial sin líneas.
  useEffect(() => {
    if (!draftHydrated) return;
    if (invoiceDraft) return;
    if (editingId) {
      const localSnapshot = localDocRef.current?.id === editingId ? localDocRef.current : null;
      if (localSnapshot) {
        setIsCreating(false);
      } else {
        const inv = data.find(x => x.id === editingId);
        if (inv) {
          setIsCreating(false);
          const invoiceSnapshot = JSON.parse(JSON.stringify(inv));
          commitLocalDoc({ ...invoiceSnapshot, extraCharges: normalizeExtraCharges(invoiceSnapshot) });
          setPricingMode(inferPricingMode(invoiceSnapshot));
          setDiscountOpen(false);
          pendingPricingDefaultsRef.current = false;
          const sub = Number(inv.subtotal || 0);
          if (sub > 0) {
            const dRate = (Number(inv.discountAmount || 0) / sub) * 100;
            const tRate = Number(inv.taxAmount || 0) > 0 ? 15 : 0;
            setLocalRates({ dRate: roundDecimal(dRate, 2), tRate: roundDecimal(tRate, 2) });
          }
        }
      }
    } else if (!isCreating) {
      localDocRef.current = null;
      commitLocalDoc(null);
    }
    // `data` se usa únicamente para inicializar al cambiar de factura.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, draftHydrated, editingId, invoiceDraft, isCreating]);

  useEffect(() => {
    if (targetInvoiceId) {
      const exists = data.find(x => x.id === targetInvoiceId);
      if (exists) {
        setHighlightedAlertId(targetInvoiceId);
        onClearTargetInvoiceId?.();
      }
    }
  }, [targetInvoiceId, data, onClearTargetInvoiceId]);

  const matchesInvoiceStatus = (invoice: Invoice, statusFilterValue: string = statusFilter) => {
    const key = invoiceStatusFilterKey(invoice);
    if (statusFilterValue === 'ALL') return true;
    if (statusFilterValue === 'BILLED') return !['DRAFT', 'CANCELLED', 'VOIDED'].includes(key);
    if (statusFilterValue === 'RECEIVABLE') return ['PENDING', 'CASH_QUEUE', 'PARTIAL', 'CREDIT'].includes(key);
    if (statusFilterValue === 'OVERDUE') return invoiceIsOverdue(invoice);
    if (statusFilterValue === 'PAID') return ['PAID', 'PAID_CREDIT'].includes(key);
    return key === statusFilterValue;
  };

  const filtered = data.filter(f =>
    matchesInvoiceStatus(f) &&
    matchesSalesDocumentSearch(f, searchTerm)
  );

  const colFilters = useColumnFilters();
  const filterGetters = {
    customer: (row: Invoice) => row.customer?.name || 'Varios',
    date: (row: Invoice) => (row.date ? new Date(row.date).getTime() : null),
    dueDate: (row: Invoice) => (row.dueDate ? new Date(row.dueDate).getTime() : null),
    total: (row: Invoice) => Number(row.total || 0),
    balance: (row: Invoice) => getInvoiceBalance(row),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const [exportingInvoices, setExportingInvoices] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  // El reporte se monta al abrirlo por primera vez: arranca con las fechas de la tabla y conserva lo elegido.
  const [reportDialogMounted, setReportDialogMounted] = useState(false);
  const handleExportInvoices = async (format: 'excel' | 'pdf') => {
    if (exportingInvoices) return;
    setExportingInvoices(true);
    try {
      // Trae todas las páginas con búsqueda/fechas/sucursal y aplica estado y filtros de columna.
      const all = await fetchAllReportPages<Invoice>(
        (filters) => invoicesService.getAll(filters),
        { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo, branchId: selectedBranchId || undefined },
      );
      const rows = colFilters.applyTo(
        all.filter((invoice) => String(invoice.paymentMethod || '').toUpperCase() !== 'CUSTOMER_LOAN' && matchesInvoiceStatus(invoice) && matchesSalesDocumentSearch(invoice, searchTerm)),
        filterGetters,
      );
      if (rows.length === 0) { toast.info('No hay facturas para exportar con los filtros actuales.'); return; }
      const exportRows = buildInvoiceExportRows(rows, invoiceStatusLabel, getInvoiceBalance);
      const statusText = statusOptions.find((option) => option.value === statusFilter)?.label || statusFilter;
      const summary = [
        statusFilter !== 'ALL' ? `Estado: ${statusText}` : '',
        dateFrom || dateTo ? `Fechas: ${dateFrom || '…'} a ${dateTo || '…'}` : '',
        searchTerm ? `Búsqueda: ${searchTerm}` : '',
      ].filter(Boolean).join(' · ');
      const options = { filtersSummary: summary };
      if (format === 'excel') await exportInvoicesExcel(exportRows, options); else await exportInvoicesPdf(exportRows, options);
      toast.success(`${exportRows.length} factura${exportRows.length === 1 ? '' : 's'} exportada${exportRows.length === 1 ? '' : 's'}.`);
      setExportDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar las facturas.');
    } finally {
      setExportingInvoices(false);
    }
  };
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['sales', 'invoices-kpi-filtered-rows', user?.tenantId, searchTerm, dateFrom, dateTo, selectedBranchId],
    queryFn: ({ signal }) => fetchAllReportPages<Invoice>(
      (filters) => invoicesService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo, branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  const summarySearchRows = (fallbackSummaryRows || []).filter((invoice) => {
    if (String(invoice.paymentMethod || '').toUpperCase() === 'CUSTOMER_LOAN') return false;
    return matchesSalesDocumentSearch(invoice, searchTerm);
  });
  const summaryGroups = summaryData?.groups || [];
  const summaryRowsWithoutStatusFilter = colFilters.applyTo(summarySearchRows, filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((invoice) => matchesInvoiceStatus(invoice)), filterGetters);
  const summaryReceivableRows = summaryRowsWithoutStatusFilter.filter((invoice) => ['PENDING', 'CASH_QUEUE', 'PARTIAL', 'CREDIT'].includes(invoiceStatusFilterKey(invoice)));
  const summaryPaidRows = summaryRowsWithoutStatusFilter.filter((invoice) => ['PAID', 'PAID_CREDIT'].includes(invoiceStatusFilterKey(invoice)));
  const summaryCreditCount = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.filter((invoice) => invoiceStatusFilterKey(invoice) === 'CREDIT').length
    : summaryGroups.filter((group) => ['CREDIT', 'OVERDUE'].includes(group.status)).reduce((total, group) => total + group.count, 0);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const selectedSummaryGroups = hasColumnValueFilters ? [] : summaryGroups.filter((group) =>
    statusFilter === 'ALL'
      || (statusFilter === 'BILLED' && !['DRAFT', 'CANCELLED', 'VOIDED'].includes(group.status))
      || (statusFilter === 'RECEIVABLE' && ['PENDING', 'OVERDUE', 'PARTIAL', 'CREDIT'].includes(group.status))
      || (statusFilter === 'PAID' && group.status === 'PAID')
      || group.status === statusFilter,
  );
  const receivableSummaryGroups = hasColumnValueFilters ? [] : summaryGroups.filter((group) => ['PENDING', 'OVERDUE', 'PARTIAL', 'CREDIT'].includes(group.status));
  const paidSummaryGroups = hasColumnValueFilters ? [] : summaryGroups.filter((group) => group.status === 'PAID');
  const distinctCustomers = [...new Map(filtered.map((f) => [f.customer?.name || 'Varios', f.customer?.name || 'Varios'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((f) => (f.customer?.name || 'Varios') === label).length }));

  const handleUpdate = async (id: string | number, updates: Partial<Invoice>) => {
    try {
      const payload = { ...updates } as any;
      const updatePricingMode = String((updates as any).pricingMode || pricingMode).toLowerCase();
      payload.pricingMode = updatePricingMode;
      if (Array.isArray(payload.items)) {
        payload.items = payload.items.map((item: any) => updatePricingMode === 'global'
          ? { ...item, taxRate: 0, discount: 0 }
          : item);
      }
      await invoicesService.update(id.toString(), payload);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar');
      throw e;
    }
  };

  const openInvoicePayment = (invoice: Invoice) => {
    const invoiceStatus = String(invoice.status || (!invoice.id ? 'DRAFT' : '')).toUpperCase();
    if (!canPerform('SALES_INVOICES', 'pay') || (invoiceStatus === 'DRAFT' && !canPerform('SALES_INVOICES', 'submit'))) {
      toast.error('No tienes permiso para registrar el cobro de esta factura');
      return;
    }
    if (invoiceStatus === 'PAID') return;
    if (!['DRAFT', 'PENDING', 'PARTIAL', 'OVERDUE', 'CREDIT'].includes(invoiceStatus)) {
      toast.error('Solo se pueden pagar facturas en borrador o emitidas');
      return;
    }

    const amount = getInvoicePaymentBalance(invoice, getInvoiceBalance(invoice));
    if (amount <= 0) {
      toast.error('La factura no tiene saldo pendiente');
      return;
    }

    const today = new Date().toISOString().split('T')[0];
    const existingDueDate = invoice.dueDate ? String(invoice.dueDate).split('T')[0] : '';
    // El modal calcula el cobro como pendiente; se conserva el estado original
    // para emitir primero un borrador existente al confirmar el pago.
    setPaymentInvoiceInitialStatus(invoiceStatus);
    setPaymentInvoice(invoiceStatus === 'DRAFT' ? ({ ...invoice, status: 'PENDING' } as Invoice) : invoice);
    const invoiceCurrency = String(invoice.currency || baseCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
    const initialCurrency = displayCurrency;
    const initialAmount = Number(convertBetweenCurrencies(
      amount,
      invoiceCurrency,
      initialCurrency,
      Number(invoice.exchangeRate || 1),
      paymentLineRate(initialCurrency),
    ).toFixed(getCurrencyDecimalPlaces()));
    setPaymentLines([paymentLine('CASH', initialAmount, initialCurrency)]);
    setWithholding(emptyWithholding());
    setPartialPaymentEnabled(false);
    setPaymentCreditPlanEnabled(false);
    setPaymentCreditPlanCalculationMode('AMOUNT');
    setPaymentCreditFrequency('WEEKLY');
    setPaymentCreditFirstInstallmentDate(today);
    setPaymentCreditInstallmentAmount('');
    setPaymentCreditManualInstallments([{ dueDate: today, totalAmount: '', interestAmount: '0' }]);
    setMixedPaymentEnabled(false);
    setPaymentDate(today);
    const { deadline } = getInvoiceCreditTerm(invoice);
    setPaymentDueDate(deadline && deadline >= today
      ? deadline
      : existingDueDate && existingDueDate >= today
        ? existingDueDate
        : today);
    setPaymentCreditTermOverrideConfirmed(false);
    setCashRegisterId('');
    setCashSession(null);
    setPaymentDialogOpen(true);
  };

  const getInvoiceBalanceInBase = (invoice: Invoice) => toBaseAmount(
    getInvoiceBalance(invoice),
    invoice.currency,
    Number(invoice.exchangeRate || 1),
  );

  const getInvoiceCreditAvailable = (invoice: Invoice) => {
    const rawApiAvailable = invoice.creditAvailableBase;
    const apiAvailable = Number(rawApiAvailable);
    if (rawApiAvailable !== undefined && rawApiAvailable !== null && Number.isFinite(apiAvailable)) return Math.max(0, apiAvailable);

    // Compatibilidad con respuestas antiguas: el saldo firmado incluye la
    // factura actual, por lo que se excluye antes de calcular lo disponible.
    const customer = (!invoice.id ? undefined : invoice.customer)
      || customers.find((item) => item.id === invoice.customerId)
      || invoice.customer;
    const customerAvailable = Number(customer?.availableCredit);
    if (customer?.availableCredit !== undefined && customer.availableCredit !== null && Number.isFinite(customerAvailable)) {
      return Math.max(0, customerAvailable);
    }
    const limitCurrency = customer?.creditLimitCurrency === 'USD' ? 'USD' : 'NIO';
    const limit = Math.max(0, toBaseAmount(
      Number(customer?.creditLimit || 0),
      limitCurrency,
      limitCurrency === baseCurrency ? 1 : Number(globalRate || 1),
    ));
    const currentDebt = getCustomerDebtAmount(customer);
    const sourceStatus = String((invoice as Invoice & { __creditSourceStatus?: string }).__creditSourceStatus || invoice.status || '').toUpperCase();
    const debtWithoutInvoice = invoice.id && sourceStatus !== 'DRAFT'
      ? Math.max(0, currentDebt - getInvoiceBalanceInBase(invoice))
      : currentDebt;
    return Math.max(0, Number((limit - debtWithoutInvoice).toFixed(2)));
  };

  const openInvoiceDetail = async (invoice: Invoice) => {
    setDetailInvoice(invoice);
    try {
      const fullInvoice = await invoicesService.getById(invoice.id);
      setDetailInvoice(fullInvoice);
    } catch (error) {
      // El resumen de la tabla sigue siendo suficiente para consultar la factura.
      console.warn('No se pudo cargar el historial completo de la factura.', error);
    }
  };

  useEffect(() => {
    if (!targetInvoiceDetailId) return;
    let active = true;
    const invoiceId = targetInvoiceDetailId;
    void invoicesService.getById(invoiceId)
      .then((invoice) => {
        if (active) setDetailInvoice(invoice);
      })
      .catch((error: any) => {
        if (active) {
          toast.error(error?.response?.data?.message || error?.message || 'No se pudo abrir el detalle de la factura');
        }
      })
      .finally(() => {
        if (active) onClearTargetInvoiceDetailId?.();
      });
    return () => { active = false; };
  }, [targetInvoiceDetailId, onClearTargetInvoiceDetailId]);

  const canSendInvoiceToCash = (invoice?: Partial<Invoice> | null) => {
    const status = String(invoice?.status || '').toUpperCase();
    return Boolean(
      invoice?.id
        && canPerform('SALES_INVOICES', 'sendToCash')
        && (status !== 'DRAFT' || canPerform('SALES_INVOICES', 'submit'))
        && !['PAID', 'CANCELLED', 'VOIDED', 'CREDIT'].includes(status)
        && getInvoiceActionBalance(invoice) > 0.01
        && !isInvoiceInCashQueue(invoice),
    );
  };

  const handleSendInvoiceToCash = async (invoice: Invoice) => {
    if (!canPerform('SALES_INVOICES', 'sendToCash')) return;
    if (!canSendInvoiceToCash(invoice)) return;

    setSendToCashLoadingId(invoice.id);
    const sendToastId = toast.loading(`Enviando factura ${invoice.number} a Caja...`);
    try {
      if (String(invoice.status || '').toUpperCase() === 'DRAFT') {
        await invoicesService.submit(invoice.id);
      }
      await invoicesService.sendToCash(invoice.id);
      toast.success(`Factura ${invoice.number} enviada a Caja`, { id: sendToastId });
      void onRefresh?.();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo enviar la factura a Caja', { id: sendToastId });
    } finally {
      setSendToCashLoadingId(null);
    }
    if (detailInvoice?.id === invoice.id) {
      try {
        setDetailInvoice(await invoicesService.getById(invoice.id));
      } catch (error) {
        console.warn('No se pudo actualizar el detalle de la factura enviada a Caja.', error);
      }
    }
  };

  const invoiceCanProceedWithoutCreditLimit = (invoice: Invoice) => {
    const customer = customers.find((item) => item.id === invoice.customerId) || invoice.customer;
    return allowCreditWithoutCustomerLimit;
  };

  const invoiceFitsAvailableCredit = (invoice: Invoice) =>
    invoiceCanProceedWithoutCreditLimit(invoice) || getInvoiceCreditAvailable(invoice) + 0.01 >= toBaseAmount(
      getInvoiceActionBalance(invoice),
      invoice.currency,
      Number(invoice.exchangeRate || 1),
    );

  const getInvoiceCreditTerm = (invoice: Invoice) => {
    const customer = invoice.customer || customers.find((item) => item.id === invoice.customerId);
    return {
      customer,
      deadline: getCreditTermDeadline(invoice.date, customer?.creditDays, invoice.creditTermDeadline),
    };
  };

  const closeInvoicePayment = () => {
    if (paymentLoading) return;
    // Conserva el contenido durante la animación de salida. Los campos se
    // reinicializan al abrir el siguiente pago para evitar un modal fantasma.
    setPaymentDialogOpen(false);
    setPaymentInvoiceInitialStatus(null);
  };

  // Quien puede editar clientes asigna o amplía el límite y el plazo al enviar a crédito.
  const canRaiseCredit = raisesCreditEnabled && canPerform('SALES_CLIENTS', 'edit');

  const creditCustomerOf = (invoice: Invoice): any =>
    customers.find((item) => item.id === invoice.customerId) || invoice.customer;

  /** Propone el límite actual o, si no alcanza, el mínimo que cubre esta factura. */
  const prepareCreditTerms = (invoice: Invoice) => {
    const customer = creditCustomerOf(invoice);
    const currency = customer?.creditLimitCurrency === 'USD' ? 'USD' : 'NIO';
    const rate = currency === baseCurrency ? 1 : Number(globalRate || 1);
    let limit = Number(customer?.creditLimit || 0);
    if (!invoiceFitsAvailableCredit(invoice)) {
      const required = toBaseAmount(getInvoiceActionBalance(invoice), invoice.currency, Number(invoice.exchangeRate || 1));
      const sourceStatus = String((invoice as any).__creditSourceStatus || invoice.status || '').toUpperCase();
      const debt = getCustomerDebtAmount(customer);
      const otherDebt = invoice.id && sourceStatus !== 'DRAFT' ? Math.max(0, debt - getInvoiceBalanceInBase(invoice)) : debt;
      const needed = Math.max(
        toBaseAmount(limit, currency, rate) + required - getInvoiceCreditAvailable(invoice),
        otherDebt + required,
      );
      limit = Math.ceil(currency === baseCurrency ? needed : convertBetweenCurrencies(needed, baseCurrency, currency, 1, rate));
    }
    setCreditNewLimit(limit > 0 ? String(limit) : '');
    setCreditNewDays(customer?.creditDays == null ? '' : String(customer.creditDays));
  };

  /** Guarda en la ficha del cliente el límite y el plazo escritos, solo si cambiaron. */
  const saveCreditTerms = async (invoice: Invoice) => {
    if (!canRaiseCredit || !invoice.customerId) return true;
    const customer = creditCustomerOf(invoice);
    const limit = Number(creditNewLimit);
    const days = creditNewDays.trim() === '' ? null : Number(creditNewDays);
    const canOmitMissingLimit = allowCreditWithoutCustomerLimit
      && !creditNewLimit.trim();
    const hasValidLimit = Number.isFinite(limit) && limit > 0;
    if (!hasValidLimit && !canOmitMissingLimit) {
      toast.error('Escribe el límite de crédito del cliente.');
      return false;
    }
    if (days !== null && (!Number.isInteger(days) || days < 0)) { toast.error('El plazo debe ser un número entero de días.'); return false; }
    if ((!hasValidLimit || limit === Number(customer?.creditLimit || 0)) && days === (customer?.creditDays ?? null)) return true;
    try {
      setCreditLoading(true);
      await customersService.update(invoice.customerId, {
        ...(hasValidLimit ? {
          creditLimit: limit,
          creditLimitCurrency: customer?.creditLimitCurrency === 'USD' ? 'USD' : 'NIO',
        } : {}),
        creditDays: days,
        confirmMissingRuc: true,
      } as any);
      return true;
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo actualizar el crédito del cliente');
      return false;
    } finally {
      setCreditLoading(false);
    }
  };

  const openInvoiceCredit = (invoice: Invoice) => {
    const status = String(invoice.status || (!invoice.id ? 'DRAFT' : '')).toUpperCase();
    const isDraft = status === 'DRAFT';
    const isNewDraft = !invoice.id && isDraft;
    if (!canPerform('SALES_INVOICES', 'sendToCredit')
      || (isDraft && !canPerform('SALES_INVOICES', 'submit'))
      || (isNewDraft && !canPerform('SALES_INVOICES', 'create'))) {
      toast.error('No tienes permisos para enviar esta factura a crédito');
      return;
    }
    const actionInvoice = isDraft
      ? ({ ...invoice, status: 'PENDING', __creditSourceStatus: 'DRAFT' } as Invoice)
      : invoice;
    if (!['PENDING', 'CREDIT', 'PARTIAL', 'OVERDUE'].includes(String(actionInvoice.status || '').toUpperCase()) || getInvoiceBalance(actionInvoice) <= 0.01) {
      toast.error('Solo se puede enviar a crédito una factura con saldo pendiente');
      return;
    }
    if (!invoiceFitsAvailableCredit(actionInvoice) && !canRaiseCredit) {
      const available = getInvoiceCreditAvailable(actionInvoice);
      const required = getInvoiceBalanceInBase(actionInvoice);
      const currencyLabel = baseCurrency === 'USD' ? '$' : 'C$';
      toast.error(`El saldo pendiente (${currencyLabel} ${formatSalesAmount(required)}) supera el crédito disponible (${currencyLabel} ${formatSalesAmount(available)})`);
      return;
    }
    const today = new Date().toISOString().split('T')[0];
    const existingDueDate = invoice.dueDate ? String(invoice.dueDate).split('T')[0] : '';
    const { deadline } = getInvoiceCreditTerm(actionInvoice);
    // DINICO registra facturas atrasadas: se respeta el plazo desde la emisión aunque ya haya pasado.
    const suggestedDueDate = deadline && (raisesCreditEnabled || deadline >= today)
      ? deadline
      : existingDueDate && existingDueDate >= today
        ? existingDueDate
        : today;
    if (canRaiseCredit) prepareCreditTerms(actionInvoice);
    setCreditInvoice(actionInvoice);
    setCreditInvoiceWasDraft(isDraft && Boolean(invoice.id));
    setCreditDueDate(suggestedDueDate);
    setCreditFirstInstallmentDate(today);
    setCreditTermOverrideConfirmed(false);
    setCreditInterestMode('NONE');
    setCreditInterestValue('');
    setCreditPlanEnabled(false);
    setCreditPlanCalculationMode('AMOUNT');
    setCreditFrequency('WEEKLY');
    setCreditInstallmentAmount('');
    setCreditManualInstallments([{ dueDate: today, totalAmount: '', interestAmount: '' }]);
    setCreditExcludedWeekdays([]);
    setCreditHolidayIds([]);
    setCreditExcludedDates([]);
  };

  // Evita el doble envío: el estado `creditLoading` se actualiza de forma asíncrona y un doble clic rápido lo atravesaría.
  const creditSubmitInFlight = useRef(false);

  const handleSendInvoiceToCredit = async () => {
    if (creditSubmitInFlight.current) return;
    creditSubmitInFlight.current = true;
    try {
      await sendInvoiceToCredit();
    } finally {
      creditSubmitInFlight.current = false;
    }
  };

  const sendInvoiceToCredit = async () => {
    if (!canPerform('SALES_INVOICES', 'sendToCredit')) {
      toast.error('No tienes permiso para enviar facturas a crédito');
      return;
    }
    if (!creditInvoice) {
      toast.error('Selecciona una factura para enviarla a crédito.');
      return;
    }
    const currentCreditPrincipal = getInvoiceBalance(creditInvoice);
    const currentCreditInterest = creditInterestMode === 'NONE' ? 0 : creditInterestMode === 'PERCENTAGE'
      ? roundCurrencyNumber(currentCreditPrincipal * Number(creditInterestValue || 0) / 100)
      : roundCurrencyNumber(Number(creditInterestValue || 0));
    const currentCreditPlanEstimate = creditPlanEnabled
      ? calculateCustomerCreditPlanEstimate({
        principal: currentCreditPrincipal,
        interest: currentCreditInterest,
        frequency: creditFrequency,
        firstInstallmentDate: creditFirstInstallmentDate,
        calculationMode: creditPlanCalculationMode,
        installmentAmount: creditInstallmentAmount,
        finalDueDate: creditDueDate,
        manualInstallments: creditManualInstallments,
        excludedWeekdays: creditExcludedWeekdays,
        excludedDates: creditExcludedDates,
      })
      : null;
    const currentCreditDueDate = creditPlanEnabled ? currentCreditPlanEstimate?.finalDueDate || '' : creditDueDate;
    if (!currentCreditDueDate) {
      toast.error('Selecciona la fecha de pago del crédito');
      return;
    }
    if (creditPlanEnabled && (!currentCreditPlanEstimate || !currentCreditPlanEstimate.isValid || (creditPlanCalculationMode !== 'MANUAL' && !creditFirstInstallmentDate))) {
      toast.error(currentCreditPlanEstimate?.validationErrors[0] || 'Completa los datos del plan para calcular sus abonos y vencimiento.');
      return;
    }
    const termOverrideConfirmed = true;
    const invoice = creditInvoice;
    if (!await saveCreditTerms(invoice)) return;
    if (!invoice.id) {
      setCreditInvoice(null);
      setCreditInvoiceWasDraft(false);
      await handleSaveInvoice('CREDIT', {
        dueDate: new Date(`${currentCreditDueDate}T12:00:00`).toISOString(),
        creditTermOverrideConfirmed: termOverrideConfirmed,
        initialCreditInterestMode: creditInterestMode,
        initialCreditInterestValue: Number(creditInterestValue || 0),
        initialCreditPlanEnabled: creditPlanEnabled,
        initialCreditPlanCalculationMode: creditPlanCalculationMode,
        initialCreditFirstInstallmentDate: creditPlanEnabled ? currentCreditPlanEstimate?.firstInstallmentDate : undefined,
        initialCreditFrequency: creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? creditFrequency : undefined,
        initialCreditInstallmentAmount: creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? currentCreditPlanEstimate?.installmentAmount : undefined,
        initialCreditManualInstallments: creditPlanEnabled && creditPlanCalculationMode === 'MANUAL'
          ? creditManualInstallments.map((item) => ({ dueDate: item.dueDate, totalAmount: Number(item.totalAmount), interestAmount: Number(item.interestAmount) }))
          : undefined,
        initialCreditExcludedWeekdays: creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? creditExcludedWeekdays : undefined,
        initialCreditHolidayIds: creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? creditHolidayIds : undefined,
      });
      return;
    }
    const creditToastId = toast.loading(`Enviando factura ${invoice.number || invoice.id.slice(0, 8)} a crédito...`);
    try {
      setCreditLoading(true);
      if (creditInvoiceWasDraft) {
        const submittedInvoice = await invoicesService.submit(invoice.id);
        setCreditInvoice(submittedInvoice);
        setCreditInvoiceWasDraft(false);
        if (detailInvoice?.id === invoice.id) setDetailInvoice(submittedInvoice);
      }
      const creditResult = await invoicesService.sendToCredit(invoice.id, {
        dueDate: new Date(`${currentCreditDueDate}T12:00:00`).toISOString(),
        firstInstallmentDate: creditPlanEnabled ? currentCreditPlanEstimate?.firstInstallmentDate : undefined,
        creditTermOverrideConfirmed: termOverrideConfirmed,
        interestMode: creditInterestMode,
        interestValue: Number(creditInterestValue || 0),
        planEnabled: creditPlanEnabled,
        planCalculationMode: creditPlanCalculationMode,
        ...(creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? { frequency: creditFrequency, installmentAmount: currentCreditPlanEstimate?.installmentAmount } : {}),
        manualInstallments: creditPlanEnabled && creditPlanCalculationMode === 'MANUAL'
          ? creditManualInstallments.map((item) => ({ dueDate: item.dueDate, totalAmount: Number(item.totalAmount), interestAmount: Number(item.interestAmount) }))
          : undefined,
        excludedWeekdays: creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? creditExcludedWeekdays : undefined,
        holidayIds: creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' ? creditHolidayIds : undefined,
      });
      toast.success(`Factura ${creditResult.invoice.number || invoice.number || invoice.id.slice(0, 8)} enviada a Créditos por su saldo pendiente`, { id: creditToastId });
      setCreditInvoice(null);
      setCreditInvoiceWasDraft(false);
      // El panel de detalle refleja el nuevo estado de inmediato, sin esperar al refresco de la lista.
      setDetailInvoice((current) => (current?.id === invoice.id ? { ...current, ...creditResult.invoice, status: 'CREDIT' as Invoice['status'] } : current));
      if (localDoc?.id === invoice.id) {
        setEditingId(null);
        setIsCreating(false);
        setLocalDoc(null);
      }
      await onRefresh();
      if (detailInvoice?.id === invoice.id) {
        try {
          setDetailInvoice(await invoicesService.getById(invoice.id));
        } catch (error) {
          console.warn('No se pudo actualizar el detalle de la factura enviada a crédito.', error);
        }
      }
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'No se pudo enviar la factura a crédito';
      toast.error(Array.isArray(message) ? message[0] : message, { id: creditToastId });
    } finally {
      setCreditLoading(false);
    }
  };

  const paymentSubmitInFlight = useRef(false);

  const handleInvoicePayment = async () => {
    if (paymentSubmitInFlight.current) return;
    paymentSubmitInFlight.current = true;
    try {
      await submitInvoicePayment();
    } finally {
      paymentSubmitInFlight.current = false;
    }
  };

  const submitInvoicePayment = async () => {
    if (!paymentInvoice) return;
    if (receiptAvailability.active && !receiptAvailability.data?.available) { toast.error('Comprueba la disponibilidad del número de recibo.'); return; }
    const cashControlAlreadyLinked = Boolean(paymentInvoice.registerId || paymentInvoice.sessionId);
    const maxAmount = getInvoiceBalance(paymentInvoice);
    const getLineBaseAmount = (line: InvoicePaymentLine) => {
      const lineRate = line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate || 1);
      return toBaseAmount(Number(line.amount || 0), line.currency, lineRate);
    };
    const balanceBase = getInvoiceBalanceInBase(paymentInvoice);
    // Lo que sobra en tarjeta, transferencia o cheque se abona al saldo a favor del cliente.
    // Con retención no hay vuelto ni excedente a favor: lo aplicado no puede superar el saldo.
    const withholdingOn = isWithholdingActive(withholding);
    if (withholding.enabled && !withholdingOn) {
      toast.error('Indica un porcentaje de retención válido (de 1 a 100; en "Deducido", menor que 100).');
      return;
    }
    if (withholdingOn && paymentLines.some((line) => line.currency !== paymentLines[0]?.currency)) {
      toast.error('Con retención, todas las formas de pago deben estar en la misma moneda.');
      return;
    }
    const surplusAllowed = !withholdingOn && favorSurplusEnabled && Boolean(paymentInvoice.id && paymentInvoice.customerId);
    const split = surplusAllowed ? splitFavorSurplus(paymentLines, balanceBase, getLineBaseAmount) : { lines: paymentLines, favorSurplus: [], surplusBase: 0 };
    const changeBase = withholdingOn ? 0 : getPaymentChangeBase(split.lines, balanceBase, getLineBaseAmount);
    if (changeBase > 0.01 && !cashCoversPaymentChange(split.lines, balanceBase, getLineBaseAmount)) {
      toast.error('No se puede dar vuelto de una tarjeta, transferencia o banco. El excedente debe cubrirse con efectivo.');
      return;
    }
    const allocatedPaymentLines = withholdingOn ? split.lines : allocatePaymentLinesToBalance(
      split.lines,
      balanceBase,
      getLineBaseAmount,
      (appliedBase, line) => {
        const lineRate = line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate || 1);
        return Number(convertBetweenCurrencies(appliedBase, baseCurrency, line.currency, 1, lineRate).toFixed(getCurrencyDecimalPlaces()));
      },
    );
    // La retención viaja como una línea más (método WITHHOLDING, sin banco ni referencia);
    // si es "No deducido" las líneas de dinero se reducen en lo retenido.
    const submittedPaymentLines = (withholdingOn
      ? withWithholdingLine(allocatedPaymentLines, withholding, {
        currency: paymentLines[0]?.currency || paymentCurrency,
        exchangeRate: paymentLines[0]?.exchangeRate,
      }, getCurrencyDecimalPlaces())
      : allocatedPaymentLines) as InvoicePaymentLine[];
    const amount = Number(submittedPaymentLines.reduce((sum, line) => sum + Number(line.amount || 0), 0).toFixed(getCurrencyDecimalPlaces()));
    if (!paymentDate || Number.isNaN(new Date(`${paymentDate}T12:00:00`).getTime())) {
      toast.error('Selecciona una fecha válida para registrar el pago');
      return;
    }
    const paymentBaseAmount = Number(submittedPaymentLines.reduce((sum, line) => sum + toBaseAmount(
      Number(line.amount || 0),
      line.currency,
      line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
    ), 0).toFixed(getCurrencyDecimalPlaces()));
    const paymentCustomer = paymentInvoice.customer || customers.find((customer) => customer.id === paymentInvoice.customerId);
    const customerFavorBase = getCustomerFavorAmount(paymentCustomer);
    const customerFavorAppliedBase = Number(submittedPaymentLines
      .filter((line) => line.method === 'CUSTOMER_BALANCE')
      .reduce((sum, line) => sum + toBaseAmount(
        Number(line.amount || 0),
        line.currency,
        line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
      ), 0).toFixed(getCurrencyDecimalPlaces()));
    if (customerFavorAppliedBase > customerFavorBase + 0.01) {
      toast.error(`El ${favorTerms().term} disponible es de ${formatConvertedAmount(customerFavorBase, baseCurrency)}.`);
      return;
    }
    const invoiceCurrency = String(paymentInvoice.currency || baseCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
    const amountAppliedToInvoice = Number(convertBetweenCurrencies(
      paymentBaseAmount,
      baseCurrency,
      invoiceCurrency,
      1,
      paymentInvoice.exchangeRate,
    ).toFixed(getCurrencyDecimalPlaces()));
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('El monto del pago debe ser mayor que cero');
      return;
    }
    if (amountAppliedToInvoice > maxAmount + 0.01) {
      toast.error('El pago no puede superar el saldo pendiente de la factura');
      return;
    }
    if (paymentLines.some((line) => requiresPaymentReference(line.method) && !line.reference?.trim())) {
      toast.error('La referencia es obligatoria para tarjeta, transferencia y cheque');
      return;
    }
    if (salesAccountingRequired && paymentLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId)) {
      toast.error('Selecciona el banco global para cada tarjeta, transferencia o cheque');
      return;
    }
    const remaining = Math.max(0, Number((maxAmount - amountAppliedToInvoice).toFixed(getCurrencyDecimalPlaces())));
    if (remaining > 0.01 && !paymentPartialActive) {
      toast.error('Marca "Pago parcial" para dejar un saldo pendiente');
      return;
    }
    const usePaymentCreditPlan = remaining > 0.01 && !paymentHasActiveCredit && paymentCreditPlanEnabled;
    const currentPaymentCreditPlanEstimate = usePaymentCreditPlan
      ? calculateCustomerCreditPlanEstimate({
        principal: remaining,
        interest: 0,
        frequency: paymentCreditFrequency,
        firstInstallmentDate: paymentCreditFirstInstallmentDate,
        calculationMode: paymentCreditPlanCalculationMode,
        installmentAmount: paymentCreditInstallmentAmount,
        finalDueDate: paymentDueDate,
        manualInstallments: paymentCreditManualInstallments,
      })
      : null;
    const remainingDueDate = usePaymentCreditPlan
      ? (paymentCreditPlanCalculationMode === 'AMOUNT' || paymentCreditPlanCalculationMode === 'MANUAL'
        ? currentPaymentCreditPlanEstimate?.finalDueDate || ''
        : currentPaymentCreditPlanEstimate?.finalDueDate || paymentDueDate)
      : paymentDueDate;
    if (remaining > 0.01 && !remainingDueDate) {
      toast.error('Selecciona la fecha en que se pagará el saldo restante');
      return;
    }
    if (usePaymentCreditPlan && (!currentPaymentCreditPlanEstimate?.isValid
      || (paymentCreditPlanCalculationMode !== 'MANUAL' && !paymentCreditFirstInstallmentDate))) {
      toast.error(currentPaymentCreditPlanEstimate?.validationErrors[0] || 'Completa el plan de abonos antes de confirmar el pago.');
      return;
    }
    const hasActiveCredit = (paymentInvoice.creditNotes || [])
      .some((credit) => ['ACTIVE', 'ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status).toUpperCase()));
    const remainingBase = toBaseAmount(
      remaining,
      invoiceCurrency,
      Number(paymentInvoice.exchangeRate || 1),
    );
    const availableCreditBase = getInvoiceCreditAvailable(paymentInvoice);
    if (remaining > 0.01 && !hasActiveCredit && !invoiceCanProceedWithoutCreditLimit(paymentInvoice) && remainingBase > availableCreditBase + 0.01) {
      toast.error('El saldo restante supera el crédito disponible del cliente, considerando sus créditos y facturas pendientes');
      return;
    }
    const invoice = paymentInvoice;
    if (!invoice.id) {
      setPaymentDialogOpen(false);
      try {
        setPaymentLoading(true);
        const savedResult = await handleSaveInvoice('PAYMENT', {
          payments: submittedPaymentLines.map((line) => ({
            ...line,
            accountId: salesAccountingRequired ? line.accountId : undefined,
            bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? line.bankAccountId : undefined,
            cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(line.method) ? line.cardCommissionPercent : undefined,
          })),
          currency: submittedPaymentLines[0]?.currency || paymentCurrency,
          exchangeRate: paymentLineRate(paymentCurrency),
          paymentDate: new Date(`${paymentDate}T12:00:00`).toISOString(),
          dueDate: remaining > 0.01 ? new Date(`${remainingDueDate}T12:00:00`).toISOString() : undefined,
          creditTermOverrideConfirmed: remaining > 0.01 ? true : undefined,
          planEnabled: usePaymentCreditPlan,
          planCalculationMode: usePaymentCreditPlan ? paymentCreditPlanCalculationMode : undefined,
          firstInstallmentDate: usePaymentCreditPlan && paymentCreditPlanCalculationMode !== 'MANUAL' ? paymentCreditFirstInstallmentDate : undefined,
          frequency: usePaymentCreditPlan && paymentCreditPlanCalculationMode !== 'MANUAL' ? paymentCreditFrequency : undefined,
          installmentAmount: usePaymentCreditPlan && paymentCreditPlanCalculationMode === 'AMOUNT' ? currentPaymentCreditPlanEstimate?.installmentAmount || Number(paymentCreditInstallmentAmount) : undefined,
          manualInstallments: usePaymentCreditPlan && paymentCreditPlanCalculationMode === 'MANUAL'
            ? paymentCreditManualInstallments.map((item) => ({ dueDate: item.dueDate, totalAmount: Number(item.totalAmount), interestAmount: 0 }))
            : undefined,
          cashRegisterId,
          cashSessionId: cashSession?.id,
        });
        const savedInvoice = savedResult?.invoice || savedResult;
        if (savedInvoice?.id) {
          let receiptInvoice = savedInvoice as Invoice;
          try {
            receiptInvoice = await invoicesService.getById(savedInvoice.id);
          } catch (error) {
            console.warn('No se pudo cargar el detalle de la factura recién creada para el ticket.', error);
          }
          const registeredRows = Array.isArray((receiptInvoice as any).payments) ? (receiptInvoice as any).payments : [];
          const sameCurrency = submittedPaymentLines.every((line) => line.currency === submittedPaymentLines[0]?.currency);
          const voucherCurrency = sameCurrency ? submittedPaymentLines[0]?.currency || paymentCurrency : baseCurrency;
          const voucherRate = sameCurrency ? Number(submittedPaymentLines[0]?.exchangeRate || 1) : 1;
          const paymentForVoucher = registeredRows.length > 0
            ? {
              ...registeredRows[0],
              total: amount,
              invoice: receiptInvoice,
              customer: receiptInvoice.customer || paymentCustomer,
              payments: registeredRows,
            }
            : {
              id: '',
              number: '',
              customerId: receiptInvoice.customerId,
              customer: receiptInvoice.customer || paymentCustomer,
              invoice: receiptInvoice,
              date: new Date(`${paymentDate}T12:00:00`).toISOString(),
              amount,
              total: amount,
              currency: voucherCurrency,
              exchangeRate: voucherRate,
              method: submittedPaymentLines.length > 1 ? 'MIXED' : submittedPaymentLines[0]?.method || 'CASH',
              payments: submittedPaymentLines,
            };
          setPaymentVoucher({ payment: paymentForVoucher as PaymentReceived, invoice: receiptInvoice, remaining, change: paymentChangeInInvoiceCurrency });
        }
      } finally {
        setPaymentLoading(false);
      }
      return;
    }
    let updatedPaymentInvoice = invoice;
    const payToastId = toast.loading(`Registrando pago de factura ${invoice.number || invoice.id.slice(0, 8)}...`);
    try {
      setPaymentLoading(true);
      if (shouldSubmitExistingDraftBeforePayment(invoice.id, paymentInvoiceInitialStatus)) {
        // Formalizar el borrador antes del cobro para que se descuente stock,
        // se genere el asiento de venta y luego el pago pueda conciliarse.
        updatedPaymentInvoice = await invoicesService.submit(invoice.id);
        setPaymentInvoiceInitialStatus('PENDING');
      }
      const activeCredit = (invoice.creditNotes || []).find((credit) => ['ACTIVE', 'ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status).toUpperCase()));
      const registeredPayment = await invoicesService.createMixedPayment(invoice.id, {
        customerId: invoice.customerId,
        invoiceId: activeCredit ? undefined : invoice.id,
        creditNoteId: activeCredit?.id,
        date: new Date(`${paymentDate}T12:00:00`).toISOString(),
        amount,
        currency: paymentCurrency,
        exchangeRate: paymentLineRate(paymentCurrency),
        method: submittedPaymentLines[0]?.method || 'CASH',
        payments: submittedPaymentLines.map((line) => ({
          ...line,
          accountId: salesAccountingRequired ? line.accountId : undefined,
          bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? line.bankAccountId : undefined,
          cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(line.method) ? line.cardCommissionPercent : undefined,
        })),
        favorSurplus: split.favorSurplus.length ? split.favorSurplus.map((line) => ({
          ...line,
          bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? line.bankAccountId : undefined,
        })) : undefined,
        dueDate: remaining > 0.01 ? new Date(`${remainingDueDate}T12:00:00`).toISOString() : undefined,
        creditTermOverrideConfirmed: remaining > 0.01 ? true : undefined,
        planEnabled: usePaymentCreditPlan,
        planCalculationMode: usePaymentCreditPlan ? paymentCreditPlanCalculationMode : undefined,
        firstInstallmentDate: usePaymentCreditPlan && paymentCreditPlanCalculationMode !== 'MANUAL' ? paymentCreditFirstInstallmentDate : undefined,
        frequency: usePaymentCreditPlan && paymentCreditPlanCalculationMode !== 'MANUAL' ? paymentCreditFrequency : undefined,
        installmentAmount: usePaymentCreditPlan && paymentCreditPlanCalculationMode === 'AMOUNT' ? currentPaymentCreditPlanEstimate?.installmentAmount || Number(paymentCreditInstallmentAmount) : undefined,
        manualInstallments: usePaymentCreditPlan && paymentCreditPlanCalculationMode === 'MANUAL'
          ? paymentCreditManualInstallments.map((item) => ({ dueDate: item.dueDate, totalAmount: Number(item.totalAmount), interestAmount: 0 }))
          : undefined,
        cashRegisterId: cashControlAlreadyLinked ? undefined : cashRegisterId,
        cashSessionId: cashControlAlreadyLinked ? undefined : cashSession?.id,
        ...(canEditReceiptNumber && submittedPaymentLines.length === 1 && paymentReceiptNumber.trim() ? { number: paymentReceiptNumber.trim().toUpperCase() } : {}),
        notes: `Cobro registrado desde Facturas (${updatedPaymentInvoice.number || invoice.id.slice(0, 8)})`,
      } as any);

      if (localDoc?.id === invoice.id) {
        setEditingId(null);
        setIsCreating(false);
        setLocalDoc(null);
      }

      const creditForVoucher = activeCredit
        ? {
          ...activeCredit,
          invoiceId: invoice.id,
          amountPaid: Math.max(0, Number(activeCredit.total || 0) - remaining),
          balance: remaining,
          status: remaining > 0.01 ? 'ACTIVE' : 'PAID',
        }
        : registeredPayment?.creditNote;
      updatedPaymentInvoice = registeredPayment?.invoice || updatedPaymentInvoice;
      const paymentForVoucher = registeredPayment
        ? ({ ...registeredPayment, invoice: registeredPayment.invoice || invoice, creditNote: creditForVoucher, customer: registeredPayment.customer || invoice.customer, paymentLabel: creditForVoucher && remaining <= 0.01 ? 'Crédito cancelado' : remaining > 0.01 ? 'Pago parcial' : 'Pago completo' } as PaymentReceived)
        : null;
      toast.success(remaining > 0.01 ? `Pago parcial registrado. Saldo restante: ${formatInvoiceAmount(remaining, invoice.currency, invoice.exchangeRate)}` : `Factura ${updatedPaymentInvoice.number || invoice.id.slice(0, 8)} pagada`, {
        id: payToastId,
      });
      if (paymentForVoucher) setPaymentVoucher({ payment: paymentForVoucher, invoice: updatedPaymentInvoice, remaining, change: paymentChangeInInvoiceCurrency });
      setPaymentDialogOpen(false);
      // El panel de detalle muestra el nuevo estado y sus acciones sin cerrarlo y volver a abrirlo.
      setDetailInvoice((current) => (current?.id === invoice.id ? { ...current, ...updatedPaymentInvoice } : current));
      await onRefresh();
      if (detailInvoice?.id === invoice.id) {
        try {
          setDetailInvoice(await invoicesService.getById(invoice.id));
        } catch (error) {
          console.warn('No se pudo actualizar el detalle de la factura pagada.', error);
        }
      }
    } catch (e: any) {
      console.error('Error al pagar factura:', e);
      const msg = e.response?.data?.message || e.message || 'No se pudo registrar el pago';
      toast.error(Array.isArray(msg) ? msg[0] : msg, { id: payToastId });
    } finally {
      setPaymentLoading(false);
    }
  };

  /** Solo para documentos nuevos: arranca con el modo y las marcas que el usuario dejó guardadas. */
  const applyPricingDefaults = () => {
    const { applyTax, applyDiscount, discountPercent, pricingMode: mode } = pricingDefaults;
    setPricingMode(mode);
    setLocalRates(mode === 'global'
      ? { dRate: applyDiscount ? discountPercent : 0, tRate: applyTax ? 15 : 0 }
      : { dRate: 0, tRate: 0 });
    setDiscountOpen(applyDiscount);
  };

  const startNewInvoice = () => {
    clearSalesEditorDraft(salesDraftStorageKey);
    localDocRef.current = null;
    setIsCreating(true);
    setEditingId(null);
    const newInvoiceDraft = {
      customerId: '',
      number: '',
      date: new Date().toISOString().split('T')[0],
      // DINICO: la factura vence el mismo día salvo que el cliente tenga días de crédito.
      dueDate: new Date(Date.now() + (raisesCreditEnabled ? 0 : 30) * 86400000).toISOString().split('T')[0],
      currency: displayCurrency as any,
      exchangeRate: initialDocumentExchangeRate(displayCurrency, baseCurrency, globalRate),
      warehouseId: getDefaultWarehouseId(),
      items: [],
      subtotal: 0,
      taxAmount: 0,
      discountAmount: 0,
      extraCostDescription: null,
      extraCostAmount: 0,
      extraCharges: [],
      deliveryDescription: null,
      deliveryAmount: 0,
      total: 0,
      status: 'DRAFT',
      notes: '',
      sellerEmployeeId: loggedInSellerId || '',
      commissionType: 'PERCENTAGE',
      commissionRate: 0,
      commissionAmount: 0,
    };
    commitLocalDoc(newInvoiceDraft);
    setLocalRates({ dRate: 0, tRate: 15 });
    setDiscountOpen(false);
    pendingPricingDefaultsRef.current = false;
    if (unifiedDesign && !pricingDefaults.isLoading) applyPricingDefaults();
    else pendingPricingDefaultsRef.current = true;
  };

  // Si las preferencias aún cargaban al abrir la factura, se aplican al llegar (mientras siga sin líneas).
  useEffect(() => {
    if (!pendingPricingDefaultsRef.current || !unifiedDesign || pricingDefaults.isLoading) return;
    pendingPricingDefaultsRef.current = false;
    if (isCreating && !localDocRef.current?.items?.length) applyPricingDefaults();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unifiedDesign, pricingDefaults.isLoading]);

  /** Refacturar: copia una factura anulada como borrador nuevo SIN número. El número lo asigna la configuración al imprimir/cobrar,
   * y el de la anulada nunca se reutiliza. La orden y su remisión ya quedaron libres al anularla. */
  const duplicateInvoice = async (invoice: Invoice) => {
    let source: any = invoice;
    try {
      source = await invoicesService.getById(invoice.id);
    } catch {
      toast.error('No se pudo cargar la factura para refacturarla');
      return;
    }

    setDetailInvoice(null);
    startNewInvoice();
    const items = (source.items || []).map(({ id: _id, invoiceId: _invoiceId, createdAt: _createdAt, updatedAt: _updatedAt, ...item }: any) => ({
      ...item,
      warehouseId: item.warehouseId || source.warehouseId || undefined,
    }));
    commitLocalDoc({
      ...localDocRef.current,
      customerId: source.customerId,
      customer: source.customer,
      ...(raisesCreditEnabled ? { dueDate: getCreditTermDeadline(localDocRef.current?.date, source.customer?.creditDays ?? 0) } : {}),
      currency: source.currency,
      exchangeRate: source.exchangeRate,
      warehouseId: source.warehouseId || getDefaultWarehouseId(),
      items,
      subtotal: Number(source.subtotal || 0),
      taxAmount: Number(source.taxAmount || 0),
      discountAmount: Number(source.discountAmount || 0),
      total: Number(source.total || 0),
      extraCostDescription: source.extraCostDescription || null,
      extraCostAmount: Number(source.extraCostAmount || 0),
      extraCharges: normalizeExtraCharges(source),
      deliveryDescription: source.deliveryDescription || null,
      deliveryAmount: Number(source.deliveryAmount || 0),
      notes: String(source.notes || '').split(String.fromCharCode(10)).filter((text) => !text.startsWith('Anulado:')).join(String.fromCharCode(10)),
      sellerEmployeeId: source.sellerEmployeeId || loggedInSellerId || '',
      commissionType: source.commissionType || 'PERCENTAGE',
      commissionRate: Number(source.commissionRate || 0),
      commissionAmount: Number(source.commissionAmount || 0),
    } as any);
    setPricingMode(inferPricingMode(source));
    setDiscountOpen(false);
    pendingPricingDefaultsRef.current = false;
    const base = Number(source.subtotal || 0);
    setLocalRates({
      dRate: base > 0 ? roundDecimal((Number(source.discountAmount || 0) / base) * 100, 2) : 0,
      tRate: Number(source.taxAmount || 0) > 0 ? 15 : 0,
    });
    toast.success(`Refacturación de ${source.number}. Revísela y guárdela; el número se asigna al imprimir o cobrar.`);
  };

  const handleSaveInvoice = async (
    action: InvoiceSaveAction = 'PENDING',
    settlement?: { payments?: InvoicePaymentLine[]; currency?: string; exchangeRate?: number; paymentDate?: string; dueDate?: string; cashRegisterId?: string; cashSessionId?: string; creditTermOverrideConfirmed?: boolean; planEnabled?: boolean; planCalculationMode?: CustomerCreditPlanCalculationMode; firstInstallmentDate?: string; frequency?: CustomerCreditFrequency; installmentAmount?: number; manualInstallments?: Array<{ dueDate: string; totalAmount: number; interestAmount: number }>; initialCreditInterestMode?: string; initialCreditInterestValue?: number; initialCreditPlanEnabled?: boolean; initialCreditPlanCalculationMode?: 'AMOUNT' | 'DEADLINE' | 'MANUAL'; initialCreditFirstInstallmentDate?: string; initialCreditFrequency?: string; initialCreditInstallmentAmount?: number; initialCreditManualInstallments?: Array<{ dueDate: string; totalAmount: number; interestAmount: number }>; initialCreditExcludedWeekdays?: number[]; initialCreditHolidayIds?: string[] },
  ) => {
    if (!localDoc) return;
    if (action !== 'DRAFT' && newInvoiceAvailability.active && /\d/.test(String(localDoc.number || '')) && !newInvoiceAvailability.data?.available) { toast.error('Comprueba la disponibilidad del número de factura.'); return; }
    if (action === 'PENDING' && !canPerform('SALES_INVOICES', 'submit')) {
      toast.error('No tienes permiso para emitir facturas');
      return;
    }
    if (action === 'PAYMENT' && !canPerform('SALES_INVOICES', 'pay')) {
      toast.error('No tienes permiso para registrar cobros');
      return;
    }
    if (action === 'CREDIT' && !canPerform('SALES_INVOICES', 'sendToCredit')) {
      toast.error('No tienes permiso para enviar facturas a crédito');
      return;
    }
    if (action === 'CASH_QUEUE' && !canPerform('SALES_INVOICES', 'sendToCash')) {
      toast.error('No tienes permiso para enviar facturas a Caja');
      return;
    }
    if (action === 'CASH_QUEUE' && !hasOpenCash) {
      toast.error('Abre una caja en esta sucursal antes de emitir la factura a Caja.');
      return;
    }
    const isDraftAction = action === 'DRAFT';
    if (!isDraftAction && !localDoc.customerId) {
      toast.error('Selecciona un cliente');
      return;
    }
    if (!isDraftAction && (!localDoc.items || localDoc.items.length === 0)) {
      toast.error('Agrega al menos un producto');
      return;
    }
    if (!isDraftAction && !localDoc.salesOrderId) {
      for (const item of localDoc.items || []) {
        if (resolveItemType(item) !== 'SERVICE') continue;
        const p = findProductForItem(item);
        if (p && p.isActive === false) {
          toast.error(`El servicio ${p.name || item.description || ''} no está disponible`);
          return;
        }
      }
    }
    const serialRows = isDraftAction ? [] : (localDoc.items || []).filter((item: any) => {
      const p = findProductForItem(item);
      return isSerialTracked(p);
    });
    const seenSerials = new Set<string>();
    for (const row of serialRows) {
      if (!row.warehouseId) {
        toast.error('Selecciona almacén origen para cada producto serializado');
        return;
      }
      const serialNumbers = (row.serialNumbers || []).map((n: string) => String(n || '').trim()).filter(Boolean);
      const unique = new Set(serialNumbers);
      if (serialNumbers.length !== unique.size) {
        toast.error('Hay IMEI repetidos en la misma línea');
        return;
      }
      if (Number(row.quantity || 0) !== serialNumbers.length) {
        toast.error('La cantidad debe coincidir con los IMEI seleccionados');
        return;
      }
      const available = getAvailableSeriesForItem(row).map((s: any) => String(s.number || '').trim());
      for (const serial of serialNumbers) {
        if (seenSerials.has(serial)) {
          toast.error(`El IMEI ${serial} está repetido en más de una línea`);
          return;
        }
        seenSerials.add(serial);
        if (available.length > 0 && !available.includes(serial)) {
          toast.error(`El IMEI ${serial} no está disponible para el producto/almacén seleccionado`);
          return;
        }
      }
    }

    const serialNotes = serialRows.length > 0
      ? `\n[SERIALES]\n${serialRows.map((row: any) => {
          const prod = findProductForItem(row);
          const wh = warehouses.find((w: any) => w.id === row.warehouseId);
          return `${prod?.code || row.productId} (${wh?.name || 'Sin almacén'}): ${(row.serialNumbers || []).join(', ')}`;
        }).join('\n')}`
      : '';

    let typedInvoiceNumber = isCreating && typeInvoiceNumber ? String(localDoc.number || '').trim().toUpperCase() : '';
    if (isCreating && typeInvoiceNumber && action !== 'DRAFT' && (!typedInvoiceNumber || /^[A-Z]*-?$/.test(typedInvoiceNumber))) {
      // El número se asigna recién al facturar (no al abrir el formulario): se toma el siguiente de la serie, salvo que se haya escrito otro.
      const next = await invoicesService.getNextNumber().catch(() => null);
      if (!next) {
        toast.error('No se pudo obtener el siguiente número. Escriba el número de la factura antes de guardar.');
        return;
      }
      typedInvoiceNumber = String(next).toUpperCase();
      setLocalDoc((doc: any) => (doc ? { ...doc, number: typedInvoiceNumber } : doc));
    }

    const baseNotes = String(localDoc.notes || '').split('\n[SERIALES]\n')[0];
    const finalNotes = `${baseNotes}${serialNotes}`.trim();

    const saveToastId = toast.loading(
      action === 'DRAFT'
        ? 'Guardando factura como borrador...'
        : action === 'PAYMENT'
        ? 'Creando y registrando pago...'
        : action === 'CREDIT'
          ? 'Creando y enviando a crédito...'
          : action === 'CASH_QUEUE'
            ? 'Creando y enviando a Caja...'
          : 'Guardando factura...',
    );
    let createdInvoiceResult: any = null;
    try {
      if (isCreating) {
        createdInvoiceResult = await invoicesService.create({
          customerId: localDoc.customerId || undefined,
          number: typedInvoiceNumber && !/^[A-Z]*-?$/.test(typedInvoiceNumber) ? typedInvoiceNumber : undefined,
          date: new Date(localDoc.date).toISOString(),
          dueDate: new Date(localDoc.dueDate).toISOString(),
          currency: localDoc.currency,
          exchangeRate: Number(localDoc.exchangeRate || globalRate),
          warehouseId: (localDoc as any).warehouseId || warehouses[0]?.id || undefined,
          priceListId: localDoc.priceListId || undefined,
          items: localDoc.items.map((item: any) => ({
            productId: item.productId || undefined,
            itemType: resolveItemType(item),
            variantId: resolveItemType(item) === 'SERVICE' ? undefined : item.variantId || undefined,
            warehouseId: resolveItemType(item) === 'SERVICE' ? undefined : item.warehouseId || undefined,
            description: item.description || '',
            commercialNoteSnapshot: item.commercialNoteSnapshot || findProductForItem(item)?.commercialNote || null,
            quantity: Number(item.quantity || 1),
            unitPrice: Number(item.unitPrice || 0),
            productCode: item.productCode || item.code || findProductForItem(item)?.code || undefined,
            taxRate: pricingMode === 'global' ? 0 : Number(item.taxRate || 0),
            discount: Number(item.discount || 0),
            priceListId: item.priceListId || localDoc.priceListId || undefined,
            destinationPriceId: item.destinationPriceId || undefined,
            incomeAccountId: item.incomeAccountId || undefined,
            costCenterId: item.costCenterId || undefined,
            total: Number(item.total || 0),
          })),
          subtotal: Number(localDoc.subtotal || 0),
          taxAmount: Number(localDoc.taxAmount || 0),
          discountAmount: Number(localDoc.discountAmount || 0),
          extraCostDescription: localDoc.extraCostDescription || null,
          extraCostAmount: Number(localDoc.extraCostAmount || 0),
          extraCharges: getExtraChargesPayload(localDoc),
          deliveryDescription: localDoc.deliveryDescription || null,
          deliveryAmount: Number(localDoc.deliveryAmount || 0),
          total: Number(localDoc.total || 0),
          pricingMode,
          status: action === 'DRAFT' ? 'DRAFT' : 'PENDING',
          initialAction: action === 'PAYMENT' || action === 'CREDIT' || action === 'CASH_QUEUE' ? action : undefined,
          initialPayment: action === 'PAYMENT' ? {
            payments: settlement?.payments || [],
            currency: settlement?.currency,
            paymentDate: settlement?.paymentDate,
            dueDate: settlement?.dueDate,
            planEnabled: settlement?.planEnabled,
            planCalculationMode: settlement?.planCalculationMode,
            firstInstallmentDate: settlement?.firstInstallmentDate,
            frequency: settlement?.frequency,
            installmentAmount: settlement?.installmentAmount,
            manualInstallments: settlement?.manualInstallments,
            creditTermOverrideConfirmed: settlement?.creditTermOverrideConfirmed,
            cashRegisterId: settlement?.cashRegisterId,
            cashSessionId: settlement?.cashSessionId,
          } : undefined,
          initialCreditDueDate: action === 'CREDIT' ? settlement?.dueDate : undefined,
          initialCreditInterestMode: action === 'CREDIT' ? settlement?.initialCreditInterestMode || 'NONE' : undefined,
          initialCreditInterestValue: action === 'CREDIT' ? settlement?.initialCreditInterestValue || 0 : undefined,
          initialCreditPlanEnabled: action === 'CREDIT' ? Boolean(settlement?.initialCreditPlanEnabled) : undefined,
          initialCreditPlanCalculationMode: action === 'CREDIT' ? settlement?.initialCreditPlanCalculationMode || 'AMOUNT' : undefined,
          initialCreditFirstInstallmentDate: action === 'CREDIT' && settlement?.initialCreditPlanEnabled ? settlement.initialCreditFirstInstallmentDate : undefined,
          initialCreditFrequency: action === 'CREDIT' && settlement?.initialCreditPlanEnabled && settlement.initialCreditPlanCalculationMode !== 'MANUAL' ? settlement.initialCreditFrequency || 'WEEKLY' : undefined,
          initialCreditInstallmentAmount: action === 'CREDIT' && settlement?.initialCreditPlanEnabled && settlement.initialCreditPlanCalculationMode !== 'MANUAL' && Number(settlement.initialCreditInstallmentAmount) >= 0.01 ? Number(settlement.initialCreditInstallmentAmount) : undefined,
          initialCreditManualInstallments: action === 'CREDIT' && settlement?.initialCreditPlanEnabled && settlement.initialCreditPlanCalculationMode === 'MANUAL' ? settlement.initialCreditManualInstallments : undefined,
          initialCreditExcludedWeekdays: action === 'CREDIT' && settlement?.initialCreditPlanEnabled && settlement.initialCreditPlanCalculationMode !== 'MANUAL' ? settlement.initialCreditExcludedWeekdays : undefined,
          initialCreditHolidayIds: action === 'CREDIT' && settlement?.initialCreditPlanEnabled && settlement.initialCreditPlanCalculationMode !== 'MANUAL' ? settlement.initialCreditHolidayIds : undefined,
          creditTermOverrideConfirmed: settlement?.creditTermOverrideConfirmed ?? (localDoc as any).creditTermOverrideConfirmed,
          expectedDelivery: localDoc.expectedDelivery ? new Date(localDoc.expectedDelivery).toISOString() : undefined,
          notes: finalNotes,
          salesOrderId: localDoc.salesOrderId || undefined,
          sellerEmployeeId: localDoc.sellerEmployeeId || undefined,
        } as any);
        toast.success(
          action === 'DRAFT' ? 'Factura guardada como borrador'
            : action === 'PAYMENT' ? 'Factura creada y pago registrado'
            : action === 'CREDIT' ? 'Factura creada y enviada a Créditos'
              : action === 'CASH_QUEUE' ? 'Factura creada y enviada a Caja'
              : 'Factura guardada como pendiente de cobro',
          { id: saveToastId },
        );
      } else {
        const { commissionType: _commissionType, commissionRate: _commissionRate, commissionAmount: _commissionAmount, ...invoiceUpdates } = { ...localDoc };
        delete invoiceUpdates.paymentMethod;
        delete invoiceUpdates.paymentDetails;
        delete invoiceUpdates.status;
        const updates = {
          ...invoiceUpdates,
          items: localDoc.items,
          notes: finalNotes,
          pricingMode,
          creditTermOverrideConfirmed: (localDoc as any).creditTermOverrideConfirmed === true,
        } as Partial<Invoice> & { creditTermOverrideConfirmed?: boolean };
        if (action === 'DRAFT') updates.status = 'DRAFT';
        if (action === 'PENDING') updates.status = 'PENDING';
        await handleUpdate(localDoc.id, updates);
        toast.success(
          action === 'DRAFT' ? 'Factura guardada como borrador' : action === 'PENDING' ? 'Factura guardada como pendiente de cobro' : 'Cambios guardados',
          { id: saveToastId },
        );
      }
      setIsCreating(false);
      setEditingId(null);
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      commitLocalDoc(null);
      onRefresh();
      const createdInvoiceId = String(createdInvoiceResult?.invoice?.id || createdInvoiceResult?.id || '');
      if (isCreating && action !== 'DRAFT' && createdInvoiceId && salesGeneralSettingsQuery.data?.autoOpenInvoiceForm === true && canPerform('SALES_INVOICES', 'export')) {
        try {
          setDetailInvoice(await invoicesService.getById(createdInvoiceId));
          setAutoPrintInvoiceId(createdInvoiceId);
        } catch { /* si no carga, la factura queda en la lista y se imprime desde su detalle */ }
      }
      return action === 'PAYMENT' && isCreating ? createdInvoiceResult : undefined;
    } catch (e: any) {
      toast.apiFailure(e, 'No se pudo guardar la factura.', { id: saveToastId });
      return undefined;
    }
  };

  const paymentTotalBase = paymentLines.reduce((sum, line) => sum + toBaseAmount(
    Number(line.amount || 0),
    line.currency,
    line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
  ), 0);
  const paymentInvoiceCurrency = paymentInvoice && String(paymentInvoice.currency || baseCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
  // Retención del cliente: lo ingresado se traduce a lo que realmente salda la factura.
  const paymentWithholdingOn = isWithholdingActive(withholding);
  // Con una sola línea de dinero, «Monto» muestra lo realmente recibido (el ingresado menos la retención).
  const paymentSingleMoneyLineWithholding = paymentLines.filter((line) => line.method !== 'CUSTOMER_BALANCE').length === 1;
  const paymentLinesMixedCurrency = paymentLines.some((line) => line.currency !== paymentLines[0]?.currency);
  const paymentEnteredAmount = paymentLinesMixedCurrency
    ? paymentTotalBase
    : paymentLines.reduce((sum, line) => sum + Number(line.amount || 0), 0);
  const paymentEnteredCurrency = paymentLinesMixedCurrency ? baseCurrency : (paymentLines[0]?.currency || displayCurrency);
  const paymentAppliedEntered = paymentWithholdingOn ? appliedAmount(paymentEnteredAmount, withholding, getCurrencyDecimalPlaces()) : paymentEnteredAmount;
  const paymentAppliedBase = paymentWithholdingOn && paymentEnteredAmount > 0
    ? paymentTotalBase * (paymentAppliedEntered / paymentEnteredAmount)
    : paymentTotalBase;
  const paymentTotalInInvoiceCurrency = paymentInvoice
    ? convertBetweenCurrencies(paymentAppliedBase, baseCurrency, paymentInvoiceCurrency, 1, paymentInvoice.exchangeRate)
    : paymentAppliedBase;
  const paymentWithholdingExceeds = Boolean(paymentInvoice && paymentWithholdingOn
    && paymentTotalInInvoiceCurrency > getInvoiceBalance(paymentInvoice) + 0.01);
  const paymentWithholdingInvalid = withholding.enabled && !paymentWithholdingOn;
  const paymentWithholdingBlocked = paymentWithholdingInvalid || paymentWithholdingExceeds || (paymentWithholdingOn && paymentLinesMixedCurrency);
  const paymentRemainingInInvoiceCurrency = paymentInvoice
    ? Math.max(0, getInvoiceBalance(paymentInvoice) - paymentTotalInInvoiceCurrency)
    : 0;
  const paymentInvoiceTerm = paymentInvoice ? getInvoiceCreditTerm(paymentInvoice) : null;
  const paymentCreditPlanEstimate = useMemo(() => paymentCreditPlanEnabled && paymentRemainingInInvoiceCurrency > 0.01
    ? calculateCustomerCreditPlanEstimate({
      principal: paymentRemainingInInvoiceCurrency,
      interest: 0,
      frequency: paymentCreditFrequency,
      firstInstallmentDate: paymentCreditFirstInstallmentDate,
      calculationMode: paymentCreditPlanCalculationMode,
      installmentAmount: deferredPaymentCreditInstallmentAmount,
      finalDueDate: paymentDueDate,
      manualInstallments: paymentCreditManualInstallments,
    })
    : null, [paymentCreditPlanEnabled, paymentRemainingInInvoiceCurrency, paymentCreditFrequency, paymentCreditFirstInstallmentDate, paymentCreditPlanCalculationMode, deferredPaymentCreditInstallmentAmount, paymentDueDate, paymentCreditManualInstallments]);
  // Pasar el plazo pactado ya no pide confirmación: el cobro siempre continúa.
  const paymentTermOverrideRequired = false;
  const creditInvoiceTerm = creditInvoice ? getInvoiceCreditTerm(creditInvoice) : null;
  const creditPrincipal = creditInvoice ? getInvoiceBalance(creditInvoice) : 0;
  const creditInterestAmount = creditInterestMode === 'NONE' ? 0 : creditInterestMode === 'PERCENTAGE'
    ? roundCurrencyNumber(creditPrincipal * Number(creditInterestValue || 0) / 100)
    : roundCurrencyNumber(Number(creditInterestValue || 0));
  const creditPlanEstimate = useMemo(() => creditPlanEnabled
    ? calculateCustomerCreditPlanEstimate({
      principal: creditPrincipal,
      interest: creditInterestAmount,
      frequency: creditFrequency,
      firstInstallmentDate: creditFirstInstallmentDate,
      calculationMode: creditPlanCalculationMode,
      installmentAmount: deferredCreditInstallmentAmount,
      finalDueDate: creditDueDate,
      manualInstallments: creditManualInstallments,
      excludedWeekdays: creditExcludedWeekdays,
      excludedDates: creditExcludedDates,
    })
    : null, [creditPlanEnabled, creditPrincipal, creditInterestAmount, creditFrequency, creditFirstInstallmentDate, creditPlanCalculationMode, deferredCreditInstallmentAmount, creditDueDate, creditManualInstallments, creditExcludedWeekdays, creditExcludedDates]);
  const effectiveCreditDueDate = creditPlanEnabled && (creditPlanCalculationMode === 'AMOUNT' || creditPlanCalculationMode === 'MANUAL')
    ? creditPlanEstimate?.finalDueDate || ''
    : creditDueDate;
  const creditTermOverrideRequired = false;
  const printCreditInstallmentPlan = async () => {
    if (!creditInvoice || !creditPlanEstimate) return;
    const toastId = toast.loading('Preparando el reporte de abonos...');
    try {
      const report = await generateCustomerCreditInstallmentReport({
        tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Mi Empresa',
        tenantLogo: themeConfig?.logo || user?.sessionBranding?.logo,
        title: `Plan de abonos · Factura ${creditInvoice.number}`,
        customerName: creditInvoice.customer?.name || 'Cliente',
        contractNumber: creditInvoice.number || 'Sin número',
        currency: creditInvoice.currency,
        frequencyLabel: creditPlanCalculationMode === 'MANUAL' ? undefined : ({ DAILY: 'Diaria', WEEKLY: 'Semanal', BIWEEKLY: 'Cada 15 días', MONTHLY: 'Mensual' } as const)[creditFrequency],
        principalAmount: creditPlanEstimate.principalAmount,
        interestAmount: creditPlanEstimate.interestAmount,
        installments: creditPlanEstimate.schedule,
      });
      if (!report) throw new Error('No se pudo generar el reporte.');
      toast.success('Reporte de abonos listo para imprimir o guardar como PDF.', { id: toastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo preparar el reporte de abonos.', { id: toastId });
    }
  };
  const paymentInvoiceTotal = paymentInvoice ? Math.max(0, Number(paymentInvoice.total || 0)) : 0;
  const paymentInvoiceAlreadyPaid = paymentInvoice ? Math.max(0, Number(paymentInvoice.amountPaid || 0)) : 0;
  const paymentInvoiceCurrentBalance = paymentInvoice ? getInvoiceBalance(paymentInvoice) : 0;
  const paymentHasActiveCredit = Boolean(paymentInvoice?.creditNotes?.some((credit) => ['ACTIVE', 'ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status).toUpperCase())));
  const paymentCreditAvailableBase = paymentInvoice ? getInvoiceCreditAvailable(paymentInvoice) : 0;
  const paymentRemainingBase = paymentInvoice
    ? toBaseAmount(paymentRemainingInInvoiceCurrency, paymentInvoice.currency, Number(paymentInvoice.exchangeRate || 1))
    : 0;
  const paymentCreditAfterBase = Math.max(0, Number((paymentCreditAvailableBase - paymentRemainingBase).toFixed(getCurrencyDecimalPlaces())));
  const paymentPartialCreditFits = paymentHasActiveCredit
    || Boolean(paymentInvoice && invoiceCanProceedWithoutCreditLimit(paymentInvoice))
    || paymentRemainingBase <= paymentCreditAvailableBase + 0.01;
  const paymentPartialActive = partialPaymentEnabled && paymentPartialCreditFits;
  const paymentKeepsBalanceOnInvoice = salesGeneralSettingsQuery.data?.partialPaymentKeepsInvoiceBalance === true
    && !paymentHasActiveCredit
    && String(paymentInvoice?.status || '').toUpperCase() !== 'CREDIT';
  useEffect(() => {
    if (paymentKeepsBalanceOnInvoice && paymentCreditPlanEnabled) setPaymentCreditPlanEnabled(false);
  }, [paymentKeepsBalanceOnInvoice, paymentCreditPlanEnabled]);
  const paymentCustomer = paymentInvoice?.customer || (paymentInvoice?.customerId ? customers.find((customer) => customer.id === paymentInvoice.customerId) : undefined);
  const paymentCustomerFavorBase = getCustomerFavorAmount(paymentCustomer);
  const paymentCustomerFavorAppliedBase = Number(paymentLines
    .filter((line) => line.method === 'CUSTOMER_BALANCE')
    .reduce((sum, line) => sum + toBaseAmount(
      Number(line.amount || 0),
      line.currency,
      line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
    ), 0).toFixed(getCurrencyDecimalPlaces()));
  const paymentCustomerFavorExceeded = paymentCustomerFavorAppliedBase > paymentCustomerFavorBase + 0.01;
  const handlePaymentMethodChange = (index: number, nextMethod: string) => {
    setPaymentLines((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const nextLine = {
        ...item,
        method: nextMethod,
        bankAccountId: undefined,
        reference: '',
        cardCommissionPercent: nextMethod === 'CARD' ? item.cardCommissionPercent : 0,
        cardCommissionAmount: nextMethod === 'CARD' ? item.cardCommissionAmount : 0,
      };
      if (nextMethod !== 'CUSTOMER_BALANCE' || !paymentInvoice) return nextLine;
      const currentLineBase = toBaseAmount(
        Number(item.amount || 0),
        item.currency,
        item.currency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate),
      );
      const otherPaymentsBase = paymentTotalBase - currentLineBase;
      const maximumBase = getMaximumCustomerFavorToApply(
        paymentCustomerFavorBase,
        getInvoiceBalanceInBase(paymentInvoice),
        otherPaymentsBase,
      );
      return { ...nextLine, amount: maximumBase, currency: baseCurrency, exchangeRate: 1 };
    }));
  };
  const paymentBalanceBase = paymentInvoice ? getInvoiceBalanceInBase(paymentInvoice) : 0;
  const paymentCashTotalBase = getPaymentCashBase(paymentLines, (line) => toBaseAmount(
    Number(line.amount || 0),
    line.currency,
    line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
  ));
  const getModalLineBase = (line: InvoicePaymentLine) => toBaseAmount(
    Number(line.amount || 0),
    line.currency,
    line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
  );
  const paymentSurplusAllowed = favorSurplusEnabled && Boolean(paymentInvoice?.id && paymentInvoice?.customerId);
  // Con retención activa no hay vuelto ni excedente: el monto aplicado no puede superar el saldo.
  const paymentChangeBase = paymentWithholdingOn ? 0 : Math.max(0, getPaymentChangeBase(paymentLines, paymentBalanceBase, getModalLineBase)
    - (paymentSurplusAllowed ? splitFavorSurplus(paymentLines, paymentBalanceBase, getModalLineBase).surplusBase : 0));
  const paymentChangeUnsupported = paymentChangeBase > 0.01 && paymentCashTotalBase + 0.01 < paymentChangeBase;
  const paymentChangeInInvoiceCurrency = paymentInvoice
    ? convertBetweenCurrencies(paymentChangeBase, baseCurrency, paymentInvoiceCurrency, 1, paymentInvoice.exchangeRate)
    : 0;
  const paymentHasRemaining = paymentRemainingInInvoiceCurrency > 0.01;
  const paymentCreditPlanInvalid = paymentHasRemaining && paymentPartialActive && !paymentHasActiveCredit && paymentCreditPlanEnabled
    && (!paymentCreditPlanEstimate?.isValid
      || (paymentCreditPlanCalculationMode !== 'MANUAL' && !paymentCreditFirstInstallmentDate));
  const paymentHasChange = !paymentHasRemaining && paymentChangeBase > 0.01;
  const paymentSettlementLabel = paymentHasRemaining
    ? 'Pendiente'
    : paymentHasChange ? 'Vuelto por dar' : 'Saldo cubierto';
  const paymentSettlementAmount = paymentHasRemaining
    ? paymentRemainingInInvoiceCurrency
    : paymentChangeInInvoiceCurrency;

  const additionalChargesTotal = (doc: any = localDoc) => getExtraChargesAmount(doc) + Math.max(0, Number(doc?.deliveryAmount || 0));

  const updateExtraCharges = (charges: ExtraChargeLine[]) => {
    if (!localDoc) return;
    const payload = getExtraChargesPayload({ extraCharges: charges });
    const legacyFields = getLegacyExtraCostFields(payload);
    const nextDoc = { ...localDoc, extraCharges: charges, ...legacyFields };
    const baseTotal = Number(localDoc.total || 0) - additionalChargesTotal(localDoc);
    const total = baseTotal + additionalChargesTotal(nextDoc);
    setLocalDoc({ ...nextDoc, total });
    if (!isCreating) void handleUpdate(localDoc.id, { extraCharges: payload, ...legacyFields, total } as any);
  };

  const editExtraChargeDescription = (index: number, description: string) => {
    if (!localDoc) return;
    setLocalDoc({
      ...localDoc,
      extraCharges: normalizeExtraCharges(localDoc).map((item, itemIndex) => itemIndex === index ? { ...item, description } : item),
    });
  };

  const persistExtraCharges = () => {
    if (localDoc) updateExtraCharges(normalizeExtraCharges(localDoc));
  };

  const updateDelivery = (updates: Record<string, unknown>) => {
    if (!localDoc) return;
    const nextDoc = { ...localDoc, ...updates };
    const baseTotal = Number(localDoc.total || 0) - additionalChargesTotal(localDoc);
    const total = baseTotal + additionalChargesTotal(nextDoc);
    setLocalDoc({ ...nextDoc, total });
    if (!isCreating) void handleUpdate(localDoc.id, { ...updates, total } as any);
  };

  const recalcTotals = (items: any[], dRate: number, tRate: number, mode: 'global' | 'individual' = pricingMode) => {
    if (mode === 'individual') return recalcIndividualTotals(items);
    const subtotal = items.reduce((acc: number, it: any) => acc + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0);
    const discountAmount = subtotal * (dRate / 100);
    const taxableSubtotal = subtotal;
    const taxAmount = Math.max(0, taxableSubtotal - taxableSubtotal * (dRate / 100)) * (tRate / 100);
    const base = subtotal - discountAmount;
    const total = base + taxAmount + additionalChargesTotal();
    // Mantener las líneas en ambos modos. El selector de lista de precios
    // también recalcula los totales cuando su matriz termina de cargar; si
    // este retorno no incluye `items`, esa actualización visualiza la factura
    // sin líneas aunque la base de datos las conserve.
    return {
      items: items.map((line: any) => ({
        ...line,
        total: Number(line.quantity || 0) * Number(line.unitPrice || 0),
      })),
      subtotal,
      discountAmount,
      taxAmount,
      total,
    };
  };

  const recalcIndividualTotals = (items: any[]) => {
    const pricedItems = items.map((line: any) => {
      const gross = Number(line.quantity || 0) * Number(line.unitPrice || 0);
      const discount = gross * (Number(line.discount || 0) / 100);
      const taxable = gross - discount;
      const tax = taxable * (Number(line.taxRate || 0) / 100);
      return { ...line, total: taxable + tax };
    });
    const subtotal = pricedItems.reduce((sum: number, line: any) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
    const discountAmount = pricedItems.reduce((sum: number, line: any) => sum + (Number(line.quantity || 0) * Number(line.unitPrice || 0) * Number(line.discount || 0) / 100), 0);
    const taxAmount = pricedItems.reduce((sum: number, line: any) => {
      const gross = Number(line.quantity || 0) * Number(line.unitPrice || 0);
      return sum + (gross - gross * Number(line.discount || 0) / 100) * Number(line.taxRate || 0) / 100;
    }, 0);
    return { items: pricedItems, subtotal, discountAmount, taxAmount, total: subtotal - discountAmount + taxAmount + additionalChargesTotal() };
  };

  const updateInvoiceItemTaxRate = (index: number, taxRate: number) => {
    if (!localDoc) return;
    const nextItems = [...(localDoc.items || [])];
    nextItems[index] = { ...nextItems[index], taxRate };
    const calc = recalcTotals(nextItems, localRates.dRate, localRates.tRate);
    setLocalDoc({ ...localDoc, ...calc });
    if (!isCreating && localDoc.id) void handleUpdate(localDoc.id, calc as any);
  };

  const changePricingMode = (mode: 'global' | 'individual') => {
    if (unifiedDesign && mode === pricingMode) return;
    const applyTax = !unifiedDesign || pricingDefaults.applyTax;
    const applyDiscount = unifiedDesign && pricingDefaults.applyDiscount;
    const nextRates = mode === 'global'
      ? { dRate: applyDiscount ? pricingDefaults.discountPercent : 0, tRate: applyTax ? 15 : 0 }
      : { dRate: 0, tRate: 0 };
    setPricingMode(mode);
    setLocalRates(nextRates);
    if (unifiedDesign) {
      setDiscountOpen(applyDiscount);
      pricingDefaults.update({ pricingMode: mode });
    }
    if (!localDoc) return;

    const sourceItems = localDoc.items || [];
    const itemsForMode = mode === 'individual'
      ? sourceItems.map((item: any) => ({
        ...item,
        taxRate: applyTax ? normalizeCatalogTaxRatePercent(findProductForItem(item)?.taxRate) : 0,
      }))
      : sourceItems.map((item: any) => ({ ...item, taxRate: 0, discount: 0 }));
    const calc = recalcTotals(itemsForMode, nextRates.dRate, nextRates.tRate, mode);
    setLocalDoc({ ...localDoc, ...calc });
    if (!isCreating && localDoc.id) {
      void handleUpdate(localDoc.id, { ...calc, pricingMode: mode } as any);
    }
  };

  const applyVoiceLinesToInvoice = (lines: VoiceSaleLine<Product>[], metadata: VoiceSaleMetadata) => {
    if (!localDoc || !lines.length) return;
    const normalizeCustomer = (value: string) => value
      .toLocaleLowerCase('es-NI')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const customerQuery = normalizeCustomer(metadata.customerText || '');
    const matchedCustomer = customerQuery
      ? customers.find((customer) => {
        const customerName = normalizeCustomer(customer.name || '');
        return customerName && (customerName.includes(customerQuery) || customerQuery.includes(customerName));
      })
      : undefined;
    if (metadata.customerText && !matchedCustomer) {
      toast.warning(`No encontré el cliente “${metadata.customerText}”. Revisalo antes de guardar.`);
    }
    const nextCustomerId = matchedCustomer?.id || localDoc.customerId;
    const priceListId = localDoc.priceListId || getCustomerPriceListId(nextCustomerId);
    const dictatedPrice = metadata.unitPrice !== null && lines.length === 1
      ? (metadata.unitPriceCurrency && metadata.unitPriceCurrency !== localDoc.currency
        ? convertBetweenCurrencies(metadata.unitPrice, metadata.unitPriceCurrency, localDoc.currency, 1, Number(localDoc.exchangeRate || globalRate || 1))
        : metadata.unitPrice)
      : undefined;
    if (metadata.unitPrice !== null && lines.length !== 1) {
      toast.warning('Detecté un precio dictado, pero hay varias líneas. Revisá el precio de cada producto antes de guardar.');
    }
    const addedItems = lines.map((line, index) => {
      const product = line.product;
      const variant = line.variantName
        ? product.variants?.find((candidate: any) => String(candidate.name || '').trim().toLowerCase() === String(line.variantName || '').trim().toLowerCase())
        : undefined;
      const itemType = getCatalogItemType(product);
      const unitPrice = dictatedPrice ?? getCatalogUnitPrice(product, localDoc.currency, Number(localDoc.exchangeRate || globalRate || 1));
      const quantity = Number(line.quantity) > 0 ? Number(line.quantity) : 1;
      return {
        id: `voice-${Date.now()}-${index}`,
        productId: product.id,
        productCode: (product as any).code || null,
        itemType,
        variantId: itemType === 'SERVICE' ? null : variant?.id || null,
        variantName: itemType === 'SERVICE' ? null : variant?.name || null,
        variantSku: itemType === 'SERVICE' ? null : variant?.sku || null,
        variantAttributes: itemType === 'SERVICE' ? null : variant?.attributes || null,
        warehouseId: itemType === 'SERVICE' ? undefined : localDoc.warehouseId || getDefaultWarehouseId(),
        description: product.name,
        commercialNoteSnapshot: (product as any).commercialNote || null,
        quantity,
        unitPrice,
        priceListId: priceListId || null,
        discount: 0,
        taxRate: unifiedDesign && pricingMode === 'individual' && !pricingDefaults.applyTax ? 0 : normalizeCatalogTaxRatePercent((product as any).taxRate),
        total: quantity * unitPrice,
      };
    });
    const nextItems = [...(localDoc.items || []), ...addedItems];
    const calc = recalcTotals(nextItems, localRates.dRate, localRates.tRate);
    const voiceNotes = [
      metadata.notes ? `[DICTADO] ${metadata.notes}` : '',
      metadata.unmatchedText ? `[DICTADO_NO_CATALOGADO] ${metadata.unmatchedText}` : '',
    ].filter(Boolean).join('\n');
    const nextDoc = {
      ...localDoc,
      customerId: nextCustomerId,
      priceListId,
      notes: voiceNotes
        ? `${String(localDoc.notes || '').trim()}${localDoc.notes ? '\n' : ''}${voiceNotes}`
        : localDoc.notes,
      ...calc,
    };
    commitLocalDoc(nextDoc);
    if (!isCreating) void handleUpdate(localDoc.id, { customerId: nextCustomerId, priceListId, items: nextItems, notes: nextDoc.notes, ...calc } as any);
    if (metadata.total !== null && Math.abs(Number(calc.total || 0) - metadata.total) > 0.01) {
      toast.warning(`El total dictado (${formatInvoiceAmount(metadata.total, localDoc.currency, localDoc.exchangeRate)}) no coincide con el cálculo (${formatInvoiceAmount(Number(calc.total || 0), localDoc.currency, localDoc.exchangeRate)}). Revisá impuestos, descuentos o cargos.`);
    }
  };

  /**
   * Pone el producto o servicio elegido en la línea `idx` de `items` (lo usan el selector de cada línea
   * y el selector unificado). Devuelve `false` si la combinación producto + lista ya existe.
   */
  const applyProductToLine = (items: EditorLine[], idx: number, productId: string, selectedProd: EditorProduct | undefined, pickedVariant?: SalesCatalogVariant, isNewLine = false) => {
    const current = items[idx];
    const selectedItemType = selectedProd ? getCatalogItemType(selectedProd) : resolveItemType(current);
    const selectedVariant = selectedItemType === 'SERVICE' ? null : pickedVariant || getSingleSalesVariant(selectedProd);
    const effectivePriceListId = current.priceListId || localDoc.priceListId || getCustomerPriceListId(localDoc.customerId);
    if (selectedItemType !== 'SERVICE' && productId && !destinationPricingEnabled && hasSalesProductPriceListConflict(items, productId, effectivePriceListId, idx, localDoc.priceListId || getCustomerPriceListId(localDoc.customerId))) {
      toast.error('Este producto ya está agregado con la misma lista de precios.');
      return false;
    }
    const withoutTax = unifiedDesign && !pricingDefaults.applyTax && (isNewLine || isCreating);
    items[idx] = {
      ...current,
      productId,
      destinationPriceId: null,
      destinationSnapshot: null,
      variantId: selectedVariant?.id || null,
      variantSku: (selectedVariant as SalesCatalogVariant & { sku?: string | null } | null)?.sku || null,
      variantName: selectedVariant?.name || null,
      variantAttributes: selectedVariant?.attributes || null,
      productCode: selectedProd?.code || current.productCode,
      itemType: selectedItemType,
      priceListId: effectivePriceListId,
      warehouseId: selectedItemType === 'SERVICE' ? undefined : current.warehouseId || localDoc?.warehouseId || getDefaultWarehouseId(),
      taxRate: withoutTax ? 0 : selectedProd
        ? normalizeCatalogTaxRatePercent(selectedProd.taxRate)
        : Number(current.taxRate || 0),
      serialNumbers: [],
    };
    if (selectedProd) {
      items[idx].description = selectedProd.name || '';
      items[idx].commercialNoteSnapshot = selectedProd.commercialNote || null;
      items[idx].unitPrice = getCatalogUnitPrice(selectedProd, localDoc?.currency, Number(localDoc?.exchangeRate || globalRate || 1));
      items[idx].total = Number(items[idx].quantity) * Number(items[idx].unitPrice);
    }
    return true;
  };

  const commitProductLines = (items: EditorLine[]) => {
    const calc = recalcTotals(items, localRates.dRate, localRates.tRate);
    setLocalDoc({ ...localDoc, items, ...calc });
    if (!isCreating && !hasSalesProductPriceListConflicts(items, localDoc.priceListId)) {
      handleUpdate(localDoc!.id, { items, ...calc } as unknown as Partial<Invoice>);
    }
  };

  /** Selector unificado: todas las selecciones entran en un solo cambio del documento. */
  const addPickedItems = (selections: UnifiedPickSelection[]) => {
    if (!localDoc) return;
    const items: EditorLine[] = [...(localDoc.items || [])];
    let changed = false;
    selections.forEach(({ product, variant, quantity }, order) => {
      const isService = getCatalogItemType(product) === 'SERVICE';
      const variantId = isService ? null : (variant || getSingleSalesVariant(product))?.id || null;
      const existingIndex = items.findIndex((line) => String(line.productId || '') === String(product.id)
        && String(line.variantId || '') === String(variantId || ''));
      if (existingIndex >= 0) {
        const line = items[existingIndex];
        const nextQuantity = Number(line.quantity || 0) + quantity;
        const available = isService ? null : getItemStock(line, product);
        if (available !== null && nextQuantity > available) {
          toastInsufficientStock(`Stock insuficiente para ${line.description || product.name} en la bodega seleccionada. Disponible: ${available}`, { id: `stock-warn-${existingIndex}` });
          return;
        }
        items[existingIndex] = { ...line, quantity: nextQuantity, total: nextQuantity * Number(line.unitPrice || 0) };
        changed = true;
        return;
      }
      const itemType = isService ? 'SERVICE' : 'PRODUCT';
      items.push({ id: `${Date.now()}-${order}-${Math.random().toString(36).slice(2, 8)}`, itemType, description: '', quantity, unitPrice: 0, total: 0, productId: null, warehouseId: isService ? undefined : localDoc.warehouseId || getDefaultWarehouseId(), taxRate: 0, priceListId: localDoc.priceListId || undefined, serialNumbers: [] });
      if (applyProductToLine(items, items.length - 1, product.id, product as EditorProduct, variant, true)) changed = true;
      else items.pop();
    });
    if (changed) commitProductLines(items);
  };

  function getInvoiceBalance(invoice: Partial<Invoice>) {
    const status = String(invoice.status || '').toUpperCase();
    if (['DRAFT', 'CANCELLED', 'VOIDED'].includes(status)) return 0;
    const total = Number(invoice.total);
    const amountPaid = Number(invoice.amountPaid || 0);
    if (Number.isFinite(total)) {
      // `total` ya incluye subtotal, impuestos (incluido IVA), descuentos y
      // retenciones. El saldo no debe depender del campo persistido `balance`.
      return Math.max(0, Number((total - amountPaid).toFixed(getCurrencyDecimalPlaces())));
    }
    return Math.max(0, Number(invoice.balance || 0));
  }

  const getInvoiceActionBalance = (invoice: Partial<Invoice>) => {
    if (String(invoice.status || '').toUpperCase() === 'DRAFT') {
      return Math.max(0, Number((Number(invoice.total || 0) - Number(invoice.amountPaid || 0)).toFixed(getCurrencyDecimalPlaces())));
    }
    return getInvoiceBalance(invoice);
  };

  const getPaymentAppliedAmountInInvoiceCurrency = (payment: PaymentReceived, invoice: Invoice) => {
    const sourceCurrency = (payment.currency || invoice.currency || baseCurrency) as 'NIO' | 'USD';
    const targetCurrency = (invoice.currency || baseCurrency) as 'NIO' | 'USD';
    const sourceRate = Number(payment.exchangeRate || (sourceCurrency === baseCurrency ? 1 : globalRate) || 1);
    const targetRate = Number(invoice.exchangeRate || (targetCurrency === baseCurrency ? 1 : globalRate) || 1);
    return convertBetweenCurrencies(
      Number(payment.amount || 0),
      sourceCurrency,
      targetCurrency,
      sourceRate,
      targetRate,
    );
  };

  const getHistoricalPaymentRemaining = (payment: PaymentReceived, invoice: Invoice) => {
    const payments = [...(invoice.payments || [])].sort((left, right) => {
      const dateDifference = new Date(left.date || left.createdAt).getTime() - new Date(right.date || right.createdAt).getTime();
      if (dateDifference !== 0) return dateDifference;
      return String(left.createdAt || '').localeCompare(String(right.createdAt || ''));
    });
    const paymentIndex = payments.findIndex((candidate) => candidate.id === payment.id);
    if (paymentIndex < 0) return getInvoiceBalance(invoice);
    const cumulativePaid = payments
      .slice(0, paymentIndex + 1)
      .reduce((sum, candidate) => sum + getPaymentAppliedAmountInInvoiceCurrency(candidate, invoice), 0);
    return Math.max(0, Number((Number(invoice.total || 0) - cumulativePaid).toFixed(getCurrencyDecimalPlaces())));
  };

  const formatInvoiceAmount = (amount: number, currency?: string, rate?: number) => (
    valuationMode === 'CURRENT'
      ? formatCurrentAmount(amount, currency)
      : formatHistoricalAmount(amount, currency, rate)
  );

  const isInvoiceCancellableFromList = (invoice: Partial<Invoice>) => {
    const status = String(invoice.status || '').toUpperCase();
    if (invoice.cancellationRequests?.some((request) => ['PENDING', 'PROCESSING', 'FAILED'].includes(String(request.status || '').toUpperCase()))) return false;
    // Pagadas o emitidas; las que tienen abonos se solicitan anulando también sus pagos.
    return ['PAID', 'PARTIAL', 'PENDING', 'CREDIT', 'OVERDUE'].includes(status);
  };
  const hasLinkedPayments = (ids: string[] | null | undefined) => data.some((invoice) => ids?.includes(invoice.id)
    && (Number(invoice.amountPaid || 0) > 0 || ['PAID', 'PARTIAL'].includes(String(invoice.status || '').toUpperCase())));
  const relatedPaymentsCheckbox = (id: string, disabled: boolean) => (
    <label htmlFor={id} className="mt-3 flex cursor-pointer items-start justify-start gap-2 text-left text-sm">
      <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0" checked={cancelRelatedPayments} disabled={disabled} onChange={(event) => setCancelRelatedPayments(event.target.checked)} />
      <span>
        <span className="font-medium">Anular pagos relacionados</span>
        <span className="block text-xs text-muted-foreground">{cancelRelatedPayments
          ? 'Al aprobar Contabilidad, se anulan los recibos de esta factura y se revierten sus asientos.'
          : 'Los recibos seguirán vigentes. Las facturas con abonos parciales no se pueden solicitar así.'}</span>
      </span>
    </label>
  );
  const isDraftInvoice = (invoice: Partial<Invoice>) => String(invoice.status || '').toUpperCase() === 'DRAFT';
  const canBulkActionInvoice = (invoice: Partial<Invoice>) => isDraftInvoice(invoice) || isInvoiceCancellableFromList(invoice);

  const handleDownloadInvoicePdf = async (invoice: Invoice, format: PdfDownloadFormat = 'configured', numberConfirmed = false): Promise<void> => {
    // Al imprimir una factura sin número, primero se confirma (o se cambia) el consecutivo que va a recibir.
    if (!numberConfirmed && numberOnPrint) {
      await askNumberThen(invoice, () => { void handleDownloadInvoicePdf(invoice, format, true); });
      return;
    }
    const previewToastId = toast.loading('Preparando la previsualización de la factura...');
    try {
      let completeInvoice = invoice.id ? await invoicesService.getById(invoice.id).catch(() => invoice) : invoice;
      const needsPrintNumber = numberOnPrint && completeInvoice.id
        && (!completeInvoice.number || String(completeInvoice.number).startsWith('PEND-'))
        && !['CANCELLED', 'CANCELED', 'VOIDED', 'ANNULLED'].includes(String(completeInvoice.status).toUpperCase());
      if (needsPrintNumber) {
        const assigned = await invoicesService.assignNumber(completeInvoice.id);
        completeInvoice = { ...completeInvoice, number: assigned.number };
        setDetailInvoice((current) => (current?.id === completeInvoice.id ? { ...current, number: assigned.number } : current));
        void onRefresh?.();
      }
      await previewSalesTransactionPDF({
        document: completeInvoice,
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
        formatAmount: formatConvertedAmount as any,
        tenantLogo: themeConfig?.logo,
        documentType: 'invoice',
        format,
      });
      toast.success('Previsualización abierta. Descargá el PDF desde el visor del navegador.', { id: previewToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo abrir la previsualización', { id: previewToastId });
    }
  };

  const handleDownloadPaymentVoucher = async (payment: PaymentReceived, invoice: Invoice, format: PdfDownloadFormat = 'configured', remainingOverride?: number, autoPrint = false) => {
    const paymentRows = payment.payments?.length ? payment.payments : [payment];
    const documentReference = invoice.number || payment.invoice?.number || 'Factura';
    const sameCurrency = paymentRows.every((row) => String(row.currency || '').toUpperCase() === String(paymentRows[0]?.currency || '').toUpperCase());
    const voucherCurrency = sameCurrency ? (paymentRows[0]?.currency || invoice.currency) : baseCurrency;
    const voucherRate = sameCurrency ? Number(paymentRows[0]?.exchangeRate || 1) : 1;
    const total = sameCurrency
      ? paymentRows.reduce((sum, row) => sum + Number(row.amount || 0), 0)
      : paymentRows.reduce((sum, row) => sum + Number(row.baseAmount ?? toBaseAmount(Number(row.amount || 0), row.currency, row.exchangeRate)), 0);
    const remaining = Math.max(0, Number(remainingOverride ?? getInvoiceBalance(invoice) ?? 0));
    const creditSource = payment.creditNote || invoice.creditNotes?.find((credit) => credit.id === payment.creditNoteId);
    const creditForVoucher = payment.creditNoteId && creditSource
      ? {
        ...creditSource,
        invoiceId: invoice.id,
        amountPaid: Math.max(0, Number(creditSource.total || 0) - remaining),
        balance: remaining,
        status: remaining > 0.01 ? 'ACTIVE' : 'PAID',
      }
      : payment.creditNote;
    const voucher = {
      ...payment,
      invoice,
      creditNote: creditForVoucher,
      customer: payment.customer || invoice.customer,
      number: payment.number || '',
      currency: voucherCurrency,
      exchangeRate: voucherRate,
      remaining,
      balance: remaining,
      paymentLabel: remainingOverride !== undefined
        ? (creditForVoucher && remaining <= 0.01 ? 'Crédito cancelado' : remaining > 0.01 ? 'Pago parcial' : 'Pago completo')
        : payment.paymentLabel || (creditForVoucher && remaining <= 0.01 ? 'Crédito cancelado' : remaining > 0.01 ? 'Pago parcial' : 'Pago completo'),
      total,
      items: paymentRows.map((row) => ({
        description: `Pago ${String(row.method || payment.method || '').toUpperCase()}${row.reference ? ` · Ref. ${row.reference}` : ''}`,
        quantity: 1,
        unitPrice: Number(row.amount || 0),
        total: Number(row.amount || 0),
      })),
      notes: `${payment.notes || ''}${payment.notes ? '\n' : ''}Factura aplicada: ${documentReference}`,
    };
    const previewToastId = toast.loading('Preparando el voucher del pago...');
    try {
      await previewSalesTransactionPDF({
        document: voucher,
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
        formatAmount: formatConvertedAmount as any,
        tenantLogo: themeConfig?.logo,
        documentType: 'payment',
        format,
        autoPrint,
      });
      toast.success(autoPrint ? 'Ticket abierto para imprimir.' : 'Voucher listo para descargar desde el visor del navegador.', { id: previewToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo preparar el voucher del pago', { id: previewToastId });
    }
  };

  const handlePrintPaymentVoucher = async (payment: PaymentReceived, invoice: Invoice, remainingOverride?: number, copies = 1) => {
    const paymentRows = payment.payments?.length ? payment.payments : [payment];
    const remaining = Math.max(0, Number(remainingOverride ?? getInvoiceBalance(invoice) ?? 0));
    const creditSource = payment.creditNote || invoice.creditNotes?.find((credit) => credit.id === payment.creditNoteId);
    const voucher = {
      ...payment,
      invoice,
      creditNote: creditSource ? { ...creditSource, invoiceId: invoice.id, balance: remaining, status: remaining > 0.01 ? 'ACTIVE' : 'PAID' } : payment.creditNote,
      customer: payment.customer || invoice.customer,
      remaining,
      balance: remaining,
      paymentLabel: remaining > 0.01 ? 'Pago parcial' : 'Pago completo',
      payments: paymentRows,
    };
    const printToastId = toast.loading('Preparando el ticket de pago...');
    try {
      await printSalesPaymentTicket({
        payment: voucher,
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
        formatAmount: formatConvertedAmount as any,
        tenantLogo: themeConfig?.logo,
        baseCurrency,
        copies,
      });
      toast.success('Ticket abierto para imprimir.', { id: printToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo preparar el ticket de pago', { id: printToastId });
    }
  };

  const handlePrintPaymentVoucherBluetooth = async (payment: PaymentReceived, invoice: Invoice, remaining: number, change: number) => {
    setTicketBluetoothPrinting(true);
    setTicketBluetoothError('');
    const paymentRows = payment.payments?.length ? payment.payments : [payment];
    try {
      await printThermalPaymentTicket({
        number: payment.number,
        date: formatCivilDateTime(payment.date, payment.createdAt) || payment.date,
        customerName: payment.customer?.name || invoice.customer?.name || 'Cliente',
        documentLabel: `Factura ${invoice.number}`,
        amount: paymentRows.reduce((sum, row) => sum + Number(row.amount || 0), 0) || Number(payment.amount || 0),
        currency: String(payment.currency || invoice.currency || baseCurrency),
        method: paymentMethodLabel(String(payment.method || '').toUpperCase()),
        reference: payment.reference,
        notes: [remaining > 0.01 ? `Saldo pendiente: ${formatInvoiceAmount(remaining, invoice.currency, invoice.exchangeRate)}` : '', change > 0.01 ? `Cambio entregado: ${formatInvoiceAmount(change, invoice.currency, invoice.exchangeRate)}` : '', payment.notes].filter(Boolean).join(' · '),
        payments: paymentRows.map((row) => ({
          method: paymentMethodLabel(String(row.method || payment.method || '').toUpperCase()),
          amount: Number(row.amount || 0),
          reference: row.reference,
        })),
      }, Number(ticketCopies));
      toast.success('Ticket enviado a la impresora.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo conectar con la impresora. Puedes reintentar o imprimir desde PDF.';
      setTicketBluetoothError(message);
      toast.error(message);
    } finally {
      setTicketBluetoothPrinting(false);
    }
  };

  const getInvoiceExchangeDifference = (amount: number, currency?: string, rate?: number) => {
    const sourceCurrency = String(currency || baseCurrency).toUpperCase();
    if (!amount || sourceCurrency === baseCurrency || sourceCurrency === displayCurrency) return 0;
    return convertCurrentAmount(amount, currency) - convertAmount(amount, currency, rate || globalRate);
  };


  const columns: ColumnDef<Invoice>[] = [
    {
      key: 'number',
      header: 'N° Factura',
      width: '140px',
      render: (val, row) => {
        const source = getSalesInvoiceOriginBadge(row);
        return (
          <div className="flex min-w-0 flex-col items-start gap-1">
            {val ? <EditableDocumentNumber kind="invoices" id={row.id} number={String(val)} onSaved={() => onRefresh()}>
              <span className="text-xs font-black font-mono text-primary cursor-pointer hover:underline" onClick={(event) => { event.stopPropagation(); void openInvoiceDetail(row); }}>{val}</span>
            </EditableDocumentNumber> : <button type="button" className="text-xs font-black font-mono text-primary hover:underline" onClick={(event) => { event.stopPropagation(); void openInvoiceDetail(row); }}>{row.salesOrder?.number ? `Orden ${row.salesOrder.number}` : 'Sin número'}</button>}
            {purchaseLinkDetails(row).map((detail) => (
              <span key={detail.label} className="max-w-full break-words text-[10px] leading-tight text-muted-foreground">{detail.label}: {detail.value}</span>
            ))}
            {source && <Badge className={cn('max-w-full rounded-md whitespace-normal break-words text-left leading-tight border-none px-1.5 py-0 text-[8px] font-black', source.className)}>{source.label}</Badge>}
          </div>
        );
      }
    },
    {
      key: 'customer',
      header: 'Cliente',
      headerExtra: <ColumnFilterMenu label="Cliente" options={distinctCustomers} selected={colFilters.state.customer?.values || []} onSelect={(values) => colFilters.setValues('customer', values)} sort={colFilters.state.customer?.sort || null} onSort={(sort) => colFilters.setSort('customer', sort)} />,
      render: (_val, row) => <span className="text-[13px] font-bold text-foreground">{row.customer?.name || 'Varios'}</span>
    },
    {
      key: 'date',
      header: 'Fecha Emisión',
      headerExtra: <ColumnFilterMenu label="Fecha Emisión" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />,
      render: (val, row) => <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">{formatCivilDateTime(val, row.createdAt)}</span>
    },
    {
      key: 'status',
      header: 'Estado',
      width: '145px',
      render: (val, row) => {
        const key = invoiceStatusFilterKey(row);
        const opt = statusOptions.find(o => o.value === key);
        // Con formatos oficiales: Pendiente de facturar → Facturada → Pagada; anulada en rojo.
        const rowStatus = String(row.status || '').toUpperCase();
        const official = raisesCreditEnabled && rowStatus !== 'DRAFT';
        const hasCancellationRequest = row.cancellationRequests?.some((request) => ['PENDING', 'PROCESSING', 'FAILED'].includes(String(request.status || '').toUpperCase()));
        const officialLabel = !official ? null
          : hasCancellationRequest ? 'Enviada a anulación'
          : rowStatus === 'VOIDED' ? 'Anulada'
          : rowStatus === 'CANCELLED' ? 'Cancelada'
          : awaitingPrint(row) ? 'Pendiente de facturar'
          : rowStatus === 'PAID' ? 'Pagada'
          : invoiceIsOverdue(row) ? 'Facturada · Atrasada' : 'Facturada';
        const officialColor = officialLabel === 'Anulada' || officialLabel === 'Cancelada' ? 'bg-rose-600/15 text-rose-600'
          : officialLabel === 'Enviada a anulación' ? 'bg-amber-500/15 text-amber-600'
          : officialLabel === 'Pendiente de facturar' ? 'bg-amber-500/15 text-amber-600'
          : officialLabel === 'Pagada' ? SALES_STATUS_COLORS.PAID
          : 'bg-sky-500/15 text-sky-600';
        return (
          <Badge variant="outline" className={cn(
            "max-w-full whitespace-normal break-words text-center text-[9px] font-black uppercase leading-tight tracking-widest px-1.5 py-0.5 border-none shadow-none",
            officialLabel ? officialColor : opt?.color || 'bg-muted/20 text-muted-foreground'
          )}>
            {officialLabel || invoiceStatusLabel(row)}
          </Badge>
        );
      }
    },
    {
      key: 'total',
      header: 'Total Neto',
      width: '150px',
      headerExtra: <ColumnFilterMenu label="Total Neto" sort={colFilters.state.total?.sort || null} onSort={(sort) => colFilters.setSort('total', sort)} />,
      render: (val, row) => {
        const originalAmount = Number(val || 0);
        // La lista trae solo descuentos aplicados (notas sin productos).
        const discount = (((row as any).salesReturns || []) as Array<{ total: number; items?: unknown[] }>)
          .filter((note) => !note.items?.length)
          .reduce((sum, note) => sum + Number(note.total || 0), 0);
        const amount = Math.max(0, originalAmount - discount);
        const difference = getInvoiceExchangeDifference(amount, row.currency, row.exchangeRate);
        return (
          <div className="min-w-0">
            {discount > 0 && <p className="text-[10px] tabular-nums text-muted-foreground line-through" title="Monto original antes del descuento">{formatConvertedAmount(originalAmount, row.currency, row.exchangeRate)}</p>}
            <span className="text-[13px] font-black tabular-nums text-foreground">
              {formatInvoiceAmount(amount, row.currency, row.exchangeRate)}
            </span>
            {showValuationLegend && <div className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
              {valuationModeLabel}
              {valuationMode === 'CURRENT' && Math.abs(difference) >= 0.005 && (
                <span className={cn('ml-1', difference > 0 ? 'text-orange-500' : 'text-emerald-500')}>
                  · Δ {formatCurrentAmount(difference, displayCurrency)}
                </span>
              )}
            </div>}
          </div>
        );
      }
    },
    {
      key: 'units',
      header: 'Unidades',
      width: '90px',
      render: (_val, row) => {
        const units = (row.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        return <span className="text-xs font-bold tabular-nums text-muted-foreground">{(row.items || []).length ? units.toLocaleString('es-NI', { maximumFractionDigits: 3 }) : '—'}</span>;
      },
    },
    {
      key: 'dueDate',
      header: 'Vencimiento',
      headerExtra: <ColumnFilterMenu label="Vencimiento" sort={colFilters.state.dueDate?.sort || null} onSort={(sort) => colFilters.setSort('dueDate', sort)} sortOptions={[{ value: 'asc', label: 'Próximos a vencer' }, { value: 'desc', label: 'Más lejanos' }]} />,
      render: (val, row) => (
        <span className={cn(
          "text-xs font-bold",
           (row.status || '').toUpperCase() === 'OVERDUE' ? 'text-primary' : 'text-muted-foreground'
        )}>
          {formatDateSafe(val)}
        </span>
      )
    },
    ...(salesGeneralSettingsQuery.data?.partialPaymentKeepsInvoiceBalance ? [{
      key: 'amountPaid',
      header: 'Monto abonado',
      width: '140px',
      render: (val: unknown, row: any) => (
        <span className="text-[13px] font-black tabular-nums text-foreground">{formatInvoiceAmount(Number(val || 0), row.currency, row.exchangeRate)}</span>
      ),
    }] : []),
    {
      key: 'balance',
      header: 'Saldo pendiente',
      width: '150px',
      headerExtra: <ColumnFilterMenu label="Saldo pendiente" sort={colFilters.state.balance?.sort || null} onSort={(sort) => colFilters.setSort('balance', sort)} />,
      render: (_val, row) => {
        const balance = getInvoiceBalance(row);
        const difference = getInvoiceExchangeDifference(balance, row.currency, row.exchangeRate);
        return (
          <div className="min-w-0">
            <span className={cn(
              "text-[13px] font-black tabular-nums",
              balance > 0 ? "text-orange-500" : "text-emerald-500"
            )}>
              <span title="Total de la factura, incluido el IVA, menos pagos y aplicaciones">
                {formatInvoiceAmount(balance, row.currency, row.exchangeRate)}
              </span>
            </span>
            {showValuationLegend && <div className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground">
              {valuationModeLabel}
              {valuationMode === 'CURRENT' && Math.abs(difference) >= 0.005 && (
                <span className={cn('ml-1', difference > 0 ? 'text-orange-500' : 'text-emerald-500')}>
                  · Δ {formatCurrentAmount(difference, displayCurrency)}
                </span>
              )}
            </div>}
          </div>
        );
      }
    },
    {
      key: 'paymentMethod',
      header: 'Forma de Pago',
      width: '130px',
      render: (val, row) => {
        const presentation = getInvoicePaymentPresentation({ ...row, paymentMethod: val || row.paymentMethod });
        if (!presentation.method && !presentation.isCredit) return <span className="text-[11px] font-medium text-muted-foreground">—</span>;
        return (
          <div className="flex flex-col items-start gap-0.5">
            <Badge className="border-none bg-primary/10 px-2 py-0.5 text-[8px] font-black uppercase tracking-widest text-primary">
              {presentation.modalityLabel}
            </Badge>
            {presentation.methodLabel && <span className="text-[9px] font-bold uppercase text-muted-foreground/70">{presentation.methodLabel}</span>}
          </div>
        );
      }
    }
  ];

  const displayInvoiceAmount = (amount: number, currency?: string, rate?: number) => (
    valuationMode === 'CURRENT'
      ? convertCurrentAmount(amount, currency)
      : convertAmount(amount, currency, rate || globalRate)
  );

  const totalBilledInDisplayCurrency = hasColumnValueFilters
    ? summaryFilteredData.reduce(
      (acc, invoice) => acc + displayInvoiceAmount(Number(invoice.total ?? invoice.baseTotal ?? 0), invoice.currency, invoice.exchangeRate),
      0,
    )
    : selectedSummaryGroups.reduce((acc, group) => acc + displayInvoiceAmount(group.total, group.currency, group.exchangeRate), 0);
  const accountsReceivableInDisplayCurrency = hasColumnValueFilters
    ? summaryReceivableRows.reduce((acc, invoice) => acc + displayInvoiceAmount(getInvoiceBalance(invoice), invoice.currency, invoice.exchangeRate), 0)
    : receivableSummaryGroups.reduce((acc, group) => acc + displayInvoiceAmount(Math.max(0, group.total - group.amountPaid), group.currency, group.exchangeRate), 0);
  const paidInDisplayCurrency = hasColumnValueFilters
    ? summaryPaidRows.reduce((acc, invoice) => acc + displayInvoiceAmount(Number(invoice.amountPaid || 0), invoice.currency, invoice.exchangeRate), 0)
    : paidSummaryGroups.reduce((acc, group) => acc + displayInvoiceAmount(group.amountPaid, group.currency, group.exchangeRate), 0);
  const sumGroupCount = (groups: Array<{ count?: number }>) => groups.reduce((total, group) => total + Number(group.count || 0), 0);
  const billedCount = hasColumnValueFilters ? summaryFilteredData.length : sumGroupCount(selectedSummaryGroups as any);
  const receivableCount = hasColumnValueFilters ? summaryReceivableRows.length : sumGroupCount(receivableSummaryGroups as any);
  const paidCount = hasColumnValueFilters ? summaryPaidRows.length : sumGroupCount(paidSummaryGroups as any);
  const countText = (count: number, one: string, many: string) => `${count.toLocaleString('es-NI')} ${count === 1 ? one : many}`;
  const originalBilled = summarizeAmountsByCurrency(
    hasColumnValueFilters ? summaryFilteredData : selectedSummaryGroups,
    (invoice: any) => Number(invoice.total ?? invoice.baseTotal ?? 0),
    (invoice: any) => invoice.currency,
    baseCurrency,
  );
  const originalReceivable = summarizeAmountsByCurrency(
    hasColumnValueFilters ? summaryReceivableRows : receivableSummaryGroups,
    (invoice: any) => hasColumnValueFilters ? getInvoiceBalance(invoice) : Math.max(0, invoice.total - invoice.amountPaid),
    (invoice: any) => invoice.currency,
    baseCurrency,
  );
  const originalPaid = summarizeAmountsByCurrency(
    hasColumnValueFilters ? summaryPaidRows : paidSummaryGroups,
    (invoice: any) => Number(invoice.amountPaid || 0),
    (invoice: any) => invoice.currency,
    baseCurrency,
  );

  const invoiceActionDialogs = (
    <>
      <Dialog open={!!creditInvoice} onOpenChange={(open) => { if (!open && !creditLoading) { setCreditInvoice(null); setCreditInvoiceWasDraft(false); } }}>
        <DialogContent className="!flex !flex-col !max-h-[calc(100dvh-1rem)] w-[calc(100%-1.5rem)] !max-w-6xl !overflow-hidden rounded-3xl p-4 sm:w-[calc(100%-3rem)] sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 nh-module-title">
              <Send className="size-5 text-primary" /> Enviar factura a crédito
            </DialogTitle>
            <DialogDescription>
              Se trasladará únicamente el saldo pendiente a Créditos{allowCreditWithoutCustomerLimit ? '.' : ' y se validará el límite disponible del cliente.'}
            </DialogDescription>
          </DialogHeader>
          {creditInvoice && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-3 [scrollbar-gutter:stable]">
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{creditInvoice.number || 'Nueva factura'} · {creditInvoice.customer?.name || customers.find((customer) => customer.id === creditInvoice.customerId)?.name || 'Cliente'}</p>
                <p className="mt-1 text-2xl font-black text-primary">Saldo a crédito: {formatInvoiceAmount(getInvoiceBalance(creditInvoice), creditInvoice.currency, creditInvoice.exchangeRate)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Interés estimado: {formatInvoiceAmount(creditInterestMode === 'NONE' ? 0 : creditInterestMode === 'PERCENTAGE' ? getInvoiceBalance(creditInvoice) * Number(creditInterestValue || 0) / 100 : Number(creditInterestValue || 0), creditInvoice.currency, creditInvoice.exchangeRate)} · Total pactado: {formatInvoiceAmount(getInvoiceBalance(creditInvoice) + (creditInterestMode === 'NONE' ? 0 : creditInterestMode === 'PERCENTAGE' ? getInvoiceBalance(creditInvoice) * Number(creditInterestValue || 0) / 100 : Number(creditInterestValue || 0)), creditInvoice.currency, creditInvoice.exchangeRate)}</p>
                <p className="mt-2 text-[10px] font-bold text-muted-foreground">La factura conservará el estado A CRÉDITO y el registro aparecerá en la vista Créditos.</p>
              </div>
              {canRaiseCredit && (
                <div className="grid gap-3 rounded-2xl border border-border/50 p-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="invoice-credit-limit">Límite de crédito del cliente ({creditCustomerOf(creditInvoice)?.creditLimitCurrency === 'USD' ? '$' : 'C$'})</Label>
                    <Input id="invoice-credit-limit" type="number" min="0" step="0.01" value={creditNewLimit} onChange={(event) => setCreditNewLimit(event.target.value)} currencyPrecision />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="invoice-credit-days">Plazo del cliente (días)</Label>
                    <Input id="invoice-credit-days" type="number" min="0" step="1" value={creditNewDays} onChange={(event) => {
                      setCreditNewDays(event.target.value);
                      const days = Number(event.target.value);
                      if (event.target.value === '' || !Number.isInteger(days) || days < 0) return;
                      const deadline = getCreditTermDeadline(creditInvoice.date, days);
                      const today = new Date().toISOString().split('T')[0];
                      if (deadline) setCreditDueDate(deadline > today ? deadline : today);
                    }} />
                  </div>
                  <p className="text-[11px] text-muted-foreground sm:col-span-2">Al enviar se guarda en la ficha del cliente.</p>
                </div>
              )}
              <CreditTermDateField
                issueDate={creditInvoice.date}
                creditDays={creditInvoiceTerm?.customer?.creditDays}
                savedDeadline={creditInvoice.creditTermDeadline}
                value={creditPlanEnabled && (creditPlanCalculationMode === 'AMOUNT' || creditPlanCalculationMode === 'MANUAL') ? creditPlanEstimate?.finalDueDate || creditDueDate : creditDueDate}
                onChange={(value) => {
                  setCreditDueDate(value);
                  setCreditTermOverrideConfirmed(false);
                  if (creditPlanEnabled && creditPlanCalculationMode === 'AMOUNT') setCreditPlanCalculationMode('DEADLINE');
                }}
                overrideConfirmed={creditTermOverrideConfirmed || canRaiseCredit}
                onOverrideConfirmedChange={setCreditTermOverrideConfirmed}
                label={creditPlanEnabled ? (creditPlanCalculationMode === 'AMOUNT' ? 'Vencimiento estimado' : creditPlanCalculationMode === 'MANUAL' ? 'Vencimiento final' : 'Fecha final de vencimiento *') : 'Fecha de pago *'}
                minDate={raisesCreditEnabled ? undefined : new Date().toISOString().split('T')[0]}
                readOnly={creditPlanEnabled}
              />
              <div className="space-y-3 rounded-2xl border border-border/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Interés opcional</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label className="flex items-end leading-tight sm:min-h-10">Interés del crédito</Label>
                    <Select value={creditInterestMode} onValueChange={(value) => setCreditInterestMode(value as typeof creditInterestMode)}>
                      <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NONE">Sin interés</SelectItem>
                        <SelectItem value="FIXED_AMOUNT">Monto fijo</SelectItem>
                        <SelectItem value="PERCENTAGE">Porcentaje único</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {creditInterestMode !== 'NONE' && <div className="space-y-1.5">
                    <Label htmlFor="invoice-credit-interest" className="flex items-end leading-tight sm:min-h-10">{creditInterestMode === 'PERCENTAGE' ? 'Porcentaje sobre el saldo (%)' : 'Interés fijo'}</Label>
                    <Input id="invoice-credit-interest" type="number" min="0" step="0.01" max={creditInterestMode === 'PERCENTAGE' ? 100 : undefined} value={creditInterestValue} onChange={(event) => setCreditInterestValue(event.target.value)} currencyPrecision={creditInterestMode !== 'PERCENTAGE'} />
                  </div>}
                </div>
                <p className="text-[10px] text-muted-foreground">El interés se calcula una sola vez sobre el saldo trasladado. El saldo original de la factura no cambia.</p>
              </div>
              <CustomerCreditPlanEditor
                idPrefix="invoice-credit"
                enabled={creditPlanEnabled}
                onEnabledChange={(enabled) => {
                  setCreditPlanEnabled(enabled);
                  setCreditTermOverrideConfirmed(false);
                  if (enabled && !creditFirstInstallmentDate) setCreditFirstInstallmentDate(new Date().toISOString().split('T')[0]);
                }}
                calculationMode={creditPlanCalculationMode}
                onCalculationModeChange={(mode) => {
                  if (mode === 'DEADLINE') {
                    const firstDate = creditFirstInstallmentDate || new Date().toISOString().split('T')[0];
                    const requestedDate = creditPlanEstimate?.finalDueDate || creditDueDate || firstDate;
                    setCreditDueDate(requestedDate >= firstDate ? requestedDate : firstDate);
                  }
                  if (mode === 'MANUAL') setCreditManualInstallments((rows) => rows.map((row, index) => index === 0 && !row.dueDate
                    ? { ...row, dueDate: creditFirstInstallmentDate || new Date().toISOString().split('T')[0] }
                    : row));
                  setCreditPlanCalculationMode(mode);
                  setCreditTermOverrideConfirmed(false);
                }}
                frequency={creditFrequency}
                onFrequencyChange={(frequency) => { setCreditFrequency(frequency); setCreditTermOverrideConfirmed(false); }}
                firstInstallmentDate={creditFirstInstallmentDate}
                onFirstInstallmentDateChange={(date) => {
                  setCreditFirstInstallmentDate(date);
                  if (creditPlanCalculationMode === 'DEADLINE' && date && creditDueDate < date) setCreditDueDate(date);
                  setCreditTermOverrideConfirmed(false);
                }}
                finalDueDate={creditDueDate}
                onFinalDueDateChange={(date) => { setCreditDueDate(date); setCreditTermOverrideConfirmed(false); }}
                installmentAmount={creditInstallmentAmount}
                onInstallmentAmountChange={(amount) => { setCreditInstallmentAmount(amount); setCreditTermOverrideConfirmed(false); }}
                estimate={creditPlanEstimate}
                isEstimatePending={creditInstallmentAmount !== deferredCreditInstallmentAmount}
                currency={creditInvoice.currency}
                formatAmount={(amount) => formatInvoiceAmount(amount, creditInvoice.currency, creditInvoice.exchangeRate)}
                manualInstallments={creditManualInstallments}
                onManualInstallmentChange={(index, field, value) => {
                  setCreditManualInstallments((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
                  setCreditTermOverrideConfirmed(false);
                }}
                onAddManualInstallment={() => setCreditManualInstallments((rows) => [...rows, { dueDate: '', totalAmount: '', interestAmount: '' }])}
                onRemoveManualInstallment={(index) => setCreditManualInstallments((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
                onPrint={() => void printCreditInstallmentPlan()}
              />
              {creditPlanEnabled && creditPlanCalculationMode !== 'MANUAL' && <CustomerCreditCalendarSelector
                excludedWeekdays={creditExcludedWeekdays}
                holidayIds={creditHolidayIds}
                onChange={(value) => {
                  setCreditExcludedWeekdays(value.excludedWeekdays);
                  setCreditHolidayIds(value.holidayIds);
                  setCreditExcludedDates(value.excludedDates);
                  setCreditTermOverrideConfirmed(false);
                }}
              />}
            </div>
          )}
          <DialogFooter className="shrink-0">
            <Button type="button" variant="outline" onClick={() => { setCreditInvoice(null); setCreditInvoiceWasDraft(false); }} disabled={creditLoading}>Cancelar</Button>
            <Button type="button" onClick={() => void handleSendInvoiceToCredit()} disabled={creditLoading || !effectiveCreditDueDate || (creditTermOverrideRequired && !creditTermOverrideConfirmed) || (creditInterestMode !== 'NONE' && !Number.isFinite(Number(creditInterestValue))) || (creditPlanEnabled && (!creditPlanEstimate || !creditPlanEstimate.isValid || (creditPlanCalculationMode !== 'MANUAL' && !creditFirstInstallmentDate) || (creditPlanCalculationMode === 'AMOUNT' && creditInstallmentAmount !== deferredCreditInstallmentAmount)))} className="bg-primary font-black text-primary-foreground hover:bg-primary/90">
              {creditLoading ? 'Enviando...' : 'Confirmar crédito'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={paymentDialogOpen} onOpenChange={(open) => { if (!open) closeInvoicePayment(); }}>
        <DialogContent className="!flex !flex-col !max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] !max-w-xl !overflow-hidden rounded-3xl p-4 sm:w-[calc(100%-2rem)] sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 nh-module-title">
              <CreditCard className="size-5 text-primary" /> Pagar factura
            </DialogTitle>
          </DialogHeader>
          {paymentInvoice && (
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-3 [scrollbar-gutter:stable]">
              <div className="rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{paymentInvoice.number} · {paymentInvoice.customer?.name || 'Cliente'}</p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Total factura</p>
                    <p className="mt-0.5 text-lg font-black text-foreground">{formatInvoiceAmount(paymentInvoiceTotal, paymentInvoice.currency, paymentInvoice.exchangeRate)}</p>
                  </div>
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Abonado</p>
                    <p className="mt-0.5 text-lg font-black text-foreground">{formatInvoiceAmount(paymentInvoiceAlreadyPaid, paymentInvoice.currency, paymentInvoice.exchangeRate)}</p>
                  </div>
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Saldo actual</p>
                    <p className="mt-0.5 text-lg font-black text-primary">{formatInvoiceAmount(paymentInvoiceCurrentBalance, paymentInvoice.currency, paymentInvoice.exchangeRate)}</p>
                  </div>
                </div>
              </div>
              {paymentLines.length <= 1 && (suggestedReceiptNumber || canEditReceiptNumber) && (
                <div className="space-y-1 rounded-xl border border-border/60 bg-muted/10 p-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Número de recibo</p>
                  {canEditReceiptNumber ? (
                    <>
                      <Input
                        value={paymentReceiptNumber}
                        onChange={(event) => setPaymentReceiptNumber(event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))}
                        onBlur={() => { if (!paymentReceiptNumber.trim() && suggestedReceiptNumber) setPaymentReceiptNumber(suggestedReceiptNumber); }}
                        maxLength={30}
                        disabled={paymentLoading}
                        aria-label="Número del recibo"
                        className="h-9 font-mono font-bold uppercase"
                      />
                      <NumberAvailabilityFeedback check={receiptAvailability} />
                      <p className="text-[10px] text-muted-foreground">Será {suggestedReceiptNumber ? <strong className="font-mono text-foreground">{suggestedReceiptNumber}</strong> : 'el siguiente de la serie'}. Puede editarlo; se valida que no esté usado.</p>
                    </>
                  ) : (
                    <p className="text-sm font-black font-mono text-foreground">{suggestedReceiptNumber}</p>
                  )}
                </div>
              )}
              {!paymentInvoice.registerId && !paymentInvoice.sessionId && (
                <div className="space-y-2 rounded-xl border border-border/60 bg-muted/10 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Caja (opcional)</p>
                    {cashSession && <span className="text-[10px] font-black text-emerald-600">Abierta</span>}
                  </div>
                  {cashRegisters.length > 0 ? (
                    <Select value={cashRegisterId || '__none__'} onValueChange={(value) => setCashRegisterId(value === '__none__' ? '' : value)} disabled={cashLoading || paymentLoading}>
                      <SelectTrigger className="h-9 text-xs">
                        <SelectValue placeholder="Selecciona la caja donde se recibió el pago" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">No asociar a una caja</SelectItem>
                        {cashRegisters.map((register) => (
                          <SelectItem key={register.id} value={register.id}>{register.name} ({register.code})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-[10px] font-medium text-muted-foreground">Sin caja abierta. El pago se registrará sin movimiento en Control de Caja.</p>
                  )}
                </div>
              )}
              <div className="space-y-3 rounded-2xl border border-border/60 bg-muted/10 p-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Forma de pago</p>
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                    <label
                      className={cn(
                        'flex items-center gap-2 text-[10px] font-black uppercase tracking-widest',
                        paymentPartialCreditFits ? 'cursor-pointer text-muted-foreground' : 'cursor-not-allowed text-muted-foreground/50',
                      )}
                      title={!paymentPartialCreditFits ? 'El saldo restante supera el crédito disponible del cliente' : undefined}
                    >
                      <Switch
                        checked={paymentPartialActive}
                        onCheckedChange={(checked) => setPartialPaymentEnabled(checked)}
                        disabled={paymentLoading || !paymentPartialCreditFits}
                        aria-label="Activar pago parcial"
                      />
                      Pago parcial
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                      <Switch
                        checked={mixedPaymentEnabled}
                        onCheckedChange={(checked) => {
                          setMixedPaymentEnabled(checked);
                          if (!checked) setPaymentLines((current) => current.slice(0, 1));
                        }}
                        disabled={paymentLoading}
                        aria-label="Activar pago mixto"
                      />
                      Pago mixto
                    </label>
                  </div>
                </div>
                {paymentHasRemaining && !paymentPartialCreditFits && !paymentHasActiveCredit && (
                  <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                    El saldo restante supera el crédito disponible del cliente. Reduce el monto del pago para habilitar Pago parcial.
                  </p>
                )}
                {paymentLines.map((line, index) => (
                  <div key={`${index}-${line.method}`} className="rounded-xl border border-border/60 bg-background/70 p-3 space-y-2">
                    <div className="flex items-end gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Método</p>
                        <Select value={line.method} onValueChange={(nextMethod) => handlePaymentMethodChange(index, nextMethod)}>
                          <SelectTrigger size="sm" className="h-9 w-full rounded-lg border-input bg-background px-2 text-xs font-bold uppercase"><SelectValue /></SelectTrigger>
                          <SelectContent>{paymentMethodOptions.filter((method) => method.value !== 'CUSTOMER_BALANCE' || paymentCustomerFavorBase > 0.01).map((method) => <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <Button type="button" variant="ghost" size="icon" disabled={paymentLines.length === 1} onClick={() => setPaymentLines((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Eliminar forma de pago" className="size-9 shrink-0 text-muted-foreground hover:text-rose-500"><Trash2 className="size-4" /></Button>
                    </div>
                    <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] sm:items-end">
                      <CurrencySelector
                        value={line.currency}
                        baseCurrency={baseCurrency}
                        exchangeRate={globalRate}
                          label=""
                          hideLabel
                          rateDecimals={2}
                          disabled={line.method === 'CUSTOMER_BALANCE' || paymentLoading}
                        onChange={(nextCurrency) => setPaymentLines((current) => current.map((item, itemIndex) => {
                          if (itemIndex !== index) return item;
                          const previousRate = item.currency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate);
                          const nextRate = paymentLineRate(nextCurrency);
                          return {
                            ...item,
                            amount: Number(convertBetweenCurrencies(item.amount, item.currency, nextCurrency, previousRate, nextRate).toFixed(getCurrencyDecimalPlaces())),
                            currency: nextCurrency,
                            exchangeRate: nextRate,
                            bankAccountId: undefined,
                            cardCommissionPercent: 0,
                            cardCommissionAmount: 0,
                            cardCommissionAccountId: undefined,
                          };
                        }))}
                      />
                      <div>
                        <Input type="number" min="0.01" step="0.01" value={displayedLineAmount(Number(line.amount || 0), paymentSingleMoneyLineWithholding && line.method !== 'CUSTOMER_BALANCE' && paymentWithholdingOn ? withholding : null, getCurrencyDecimalPlaces()) || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => { if (itemIndex !== index) return item; const storedAmount = storedFromDisplayedAmount(Number(event.target.value) || 0, paymentSingleMoneyLineWithholding && item.method !== 'CUSTOMER_BALANCE' && paymentWithholdingOn ? withholding : null, getCurrencyDecimalPlaces()); return { ...item, amount: storedAmount, cardCommissionAmount: isCardPaymentMethod(item.method) ? calculateCardCommission(storedAmount, Number(item.cardCommissionPercent || 0)) : item.cardCommissionAmount }; }))} autoFocus={index === 0} placeholder="Monto" className="h-9 text-xs tabular-nums"  currencyPrecision/>
                      </div>
                    </div>
                    {(salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(line.method, true) && <BankAccountSelect currency={line.currency} className="mt-2" allowUnlinked={!salesAccountingRequired && salesFinanceEnabled} required={salesAccountingRequired} endpoint="/bank-accounts/payment-options" value={line.bankAccountId} onChange={(bankAccountId) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, bankAccountId } : item))} onAccountSelect={(account) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: account?.cardCommissionPercent || 0, cardCommissionAmount: isCardPaymentMethod(item.method) ? calculateCardCommission(Number(item.amount || 0), account?.cardCommissionPercent || 0) : 0, cardCommissionAccountId: account?.cardCommissionAccountId || undefined } : item))} label={salesAccountingRequired ? 'Banco global de destino' : 'Banco destino (opcional)'} />}
                    {isCardPaymentMethod(line.method) && !salesAccountingRequired && <label className="block max-w-40 text-[10px] font-bold text-muted-foreground">Comisión de tarjeta (%)<Input type="number" min="0" max="100" step="0.01" value={line.cardCommissionPercent || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: Number(event.target.value) || 0, cardCommissionAmount: calculateCardCommission(Number(item.amount || 0), Number(event.target.value) || 0) } : item))} className="mt-1 h-9" /></label>}
                    {paymentInvoice && line.currency !== paymentInvoiceCurrency && <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente factura: {formatInvoiceAmount(getPaymentLineDocumentAmount(line, paymentInvoiceCurrency, paymentInvoice.exchangeRate, baseCurrency, convertBetweenCurrencies), paymentInvoice.currency, paymentInvoice.exchangeRate)}</p>}
                    {isCardPaymentMethod(line.method) && (line.bankAccountId || !salesAccountingRequired) && Number(line.cardCommissionPercent || 0) > 0 && (
                      <div className="mt-2 flex items-center gap-3 rounded-lg border border-purple-500/20 bg-purple-500/5 px-3 py-2 text-[10px]">
                        <span className="font-black uppercase tracking-widest text-purple-600">Comisión:</span>
                        <span className="font-mono font-bold">{formatCommissionPercent(line.cardCommissionPercent)}</span>
                        <span className="text-muted-foreground">|</span>
                        <span className="font-black uppercase tracking-widest text-muted-foreground">Monto:</span>
                        <span className="font-mono font-bold text-purple-600">{line.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(Number(line.cardCommissionAmount || calculateCardCommission(Number(line.amount || 0), Number(line.cardCommissionPercent || 0))))}</span>
                      </div>
                    )}
                    {hasPaymentReferenceField(line.method) && <div className="mt-2">
                      <Label htmlFor={`invoice-payment-reference-${index}`} required={requiresPaymentReference(line.method)} className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Referencia</Label>
                      <Input id={`invoice-payment-reference-${index}`} value={line.reference || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} placeholder="Transferencia, voucher, cheque..." required={requiresPaymentReference(line.method)} className="h-9 text-xs" />
                    </div>}
                    {line.method === 'CUSTOMER_BALANCE' && <p className="mt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Disponible a favor: {formatConvertedAmount(paymentCustomerFavorBase, baseCurrency)}. Puedes aplicar solo una parte.</p>}
                  </div>
                ))}
                {paymentInvoice && <CustomerFavorPanel
                  lines={paymentLines}
                  onChange={setPaymentLines}
                  availableBase={paymentCustomerFavorBase}
                  customerId={paymentInvoice.customerId}
                  balanceBase={paymentBalanceBase}
                  baseCurrency={baseCurrency}
                  globalRate={globalRate}
                  getBaseAmount={getModalLineBase}
                  createLine={(method, amount, currency, exchangeRate) => ({ ...paymentLine(method, amount, currency), exchangeRate })}
                  surplusAllowed={paymentSurplusAllowed}
                />}
                {mixedPaymentEnabled && (
                  <Button type="button" variant="outline" className="w-full border-dashed text-[10px] font-black uppercase tracking-widest" onClick={() => setPaymentLines((current) => [...current, paymentLine('CARD')])}>
                    <Plus className="mr-2 size-4" /> Agregar pago mixto
                  </Button>
                )}
              </div>
              <PaymentWithholdingFields
                value={withholding}
                onChange={setWithholding}
                entered={paymentEnteredAmount}
                currency={paymentEnteredCurrency}
                disabled={paymentLoading}
                idPrefix="invoice-payment"
              />
              {paymentWithholdingInvalid && (
                <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Indica un porcentaje de retención válido para continuar.</p>
              )}
              {paymentWithholdingOn && paymentLinesMixedCurrency && (
                <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Con retención, todas las formas de pago deben estar en la misma moneda.</p>
              )}
              {paymentWithholdingExceeds && (
                <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">El monto que salda la retención supera el saldo pendiente de la factura. Reduce el monto ingresado.</p>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha del pago *</p>
                  <Input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} />
                </div>
                <div className="rounded-xl border border-border/50 bg-background/60 p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Este pago</p>
                  <p className="mt-1 text-lg font-black text-foreground">{formatInvoiceAmount(paymentTotalInInvoiceCurrency, paymentInvoice.currency, paymentInvoice.exchangeRate)}</p>
                  <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente base: {formatConvertedAmount(paymentTotalBase, baseCurrency)}</p>
                </div>
              </div>
              <div className={cn('rounded-xl border p-3', paymentHasRemaining ? 'border-primary/25 bg-primary/5' : paymentChangeUnsupported ? 'border-rose-500/30 bg-rose-500/5' : paymentHasChange ? 'border-emerald-500/25 bg-emerald-500/5' : 'border-border/50 bg-muted/20')}>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">{paymentSettlementLabel}</p>
                    <p className={cn('mt-1 text-xl font-black', paymentChangeUnsupported ? 'text-rose-600 dark:text-rose-400' : paymentHasChange ? 'text-emerald-600 dark:text-emerald-400' : 'text-primary')}>
                      {formatInvoiceAmount(paymentSettlementAmount, paymentInvoice.currency, paymentInvoice.exchangeRate)}
                    </p>
                    <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente base: {formatConvertedAmount(paymentHasRemaining ? paymentRemainingBase : paymentChangeBase, baseCurrency)}</p>
                  </div>
                </div>
                {paymentChangeUnsupported && (
                  <p className="mt-2 border-t border-rose-500/15 pt-2 text-[10px] font-bold text-rose-600 dark:text-rose-400">No se puede dar vuelto de una tarjeta, transferencia o banco. Reduce esos montos o agrega suficiente efectivo para cubrir el excedente.</p>
                )}
                {paymentHasChange && !paymentChangeUnsupported && (
                  <p className="mt-2 border-t border-emerald-500/15 pt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">El pago supera el saldo de la factura y el excedente se devolverá al cliente.</p>
                )}
                {paymentHasRemaining && (
                  paymentHasActiveCredit ? (
                    <p className="mt-2 border-t border-primary/15 pt-2 text-[10px] font-bold text-primary">El saldo restante ya pertenece al crédito activo de esta factura; el abono continuará sobre ese crédito.</p>
                  ) : (
                    <div className="mt-2 space-y-1 border-t border-primary/15 pt-2 text-[10px]">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">Crédito disponible considerando deuda activa</span>
                        <span className="font-black text-foreground">{formatConvertedAmount(paymentCreditAvailableBase, baseCurrency)}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-muted-foreground">Disponible después de este saldo</span>
                        <span className={cn('font-black', paymentPartialCreditFits ? 'text-emerald-600' : 'text-rose-600')}>{formatConvertedAmount(paymentCreditAfterBase, baseCurrency)}</span>
                      </div>
                      <p className={cn('font-bold', paymentPartialCreditFits ? 'text-emerald-600' : 'text-rose-600')}>
                        {paymentPartialCreditFits
                          ? (paymentKeepsBalanceOnInvoice ? 'El saldo restante queda pendiente en la factura; no se crea un crédito.' : 'El saldo restante se enviará a crédito con la fecha indicada.')
                          : 'El saldo restante supera el límite de crédito disponible.'}
                      </p>
                    </div>
                  )
                )}
                {paymentCustomerFavorAppliedBase > 0.01 && <p className="mt-2 border-t border-emerald-500/15 pt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Aplicado desde {favorTerms().term}: {formatConvertedAmount(paymentCustomerFavorAppliedBase, baseCurrency)}{paymentCustomerFavorExceeded ? ' · supera el disponible' : ''}</p>}
              </div>
              {paymentRemainingInInvoiceCurrency > 0.01 && (
                <CreditTermDateField
                  issueDate={paymentInvoice.date}
                  creditDays={paymentInvoiceTerm?.customer?.creditDays}
                  savedDeadline={paymentInvoice.creditTermDeadline}
                  value={paymentCreditPlanEnabled && (paymentCreditPlanCalculationMode === 'AMOUNT' || paymentCreditPlanCalculationMode === 'MANUAL')
                    ? paymentCreditPlanEstimate?.finalDueDate || paymentDueDate
                    : paymentDueDate}
                  onChange={(value) => {
                    setPaymentDueDate(value);
                    setPaymentCreditTermOverrideConfirmed(false);
                    if (paymentCreditPlanEnabled && paymentCreditPlanCalculationMode === 'AMOUNT') setPaymentCreditPlanCalculationMode('DEADLINE');
                  }}
                  overrideConfirmed={paymentCreditTermOverrideConfirmed}
                  onOverrideConfirmedChange={setPaymentCreditTermOverrideConfirmed}
                  label={paymentCreditPlanEnabled
                    ? (paymentCreditPlanCalculationMode === 'AMOUNT' ? 'Vencimiento estimado' : paymentCreditPlanCalculationMode === 'MANUAL' ? 'Vencimiento final' : 'Fecha final de vencimiento *')
                    : 'Fecha del saldo pendiente *'}
                  minDate={raisesCreditEnabled ? undefined : (paymentDate || new Date().toISOString().split('T')[0])}
                  readOnly={paymentCreditPlanEnabled}
                />
              )}
              {paymentHasRemaining && paymentPartialActive && !paymentHasActiveCredit && !paymentKeepsBalanceOnInvoice && <CustomerCreditPlanEditor
                idPrefix="invoice-partial-credit"
                enabled={paymentCreditPlanEnabled}
                onEnabledChange={(enabled) => {
                  setPaymentCreditPlanEnabled(enabled);
                  setPaymentCreditTermOverrideConfirmed(false);
                  if (enabled && !paymentCreditFirstInstallmentDate) setPaymentCreditFirstInstallmentDate(new Date().toISOString().split('T')[0]);
                  if (enabled) setPaymentCreditManualInstallments((rows) => rows.map((row, index) => index === 0 && !row.dueDate
                    ? { ...row, dueDate: paymentCreditFirstInstallmentDate || new Date().toISOString().split('T')[0] }
                    : row));
                }}
                calculationMode={paymentCreditPlanCalculationMode}
                onCalculationModeChange={(mode) => {
                  if (mode === 'DEADLINE') {
                    const firstDate = paymentCreditFirstInstallmentDate || new Date().toISOString().split('T')[0];
                    const requestedDate = paymentCreditPlanEstimate?.finalDueDate || paymentDueDate || firstDate;
                    setPaymentDueDate(requestedDate >= firstDate ? requestedDate : firstDate);
                  }
                  if (mode === 'MANUAL') setPaymentCreditManualInstallments((rows) => rows.map((row, index) => index === 0 && !row.dueDate
                    ? { ...row, dueDate: paymentCreditFirstInstallmentDate || new Date().toISOString().split('T')[0] }
                    : row));
                  setPaymentCreditPlanCalculationMode(mode);
                  setPaymentCreditTermOverrideConfirmed(false);
                }}
                frequency={paymentCreditFrequency}
                onFrequencyChange={(frequency) => { setPaymentCreditFrequency(frequency); setPaymentCreditTermOverrideConfirmed(false); }}
                firstInstallmentDate={paymentCreditFirstInstallmentDate}
                onFirstInstallmentDateChange={(date) => {
                  setPaymentCreditFirstInstallmentDate(date);
                  if (paymentCreditPlanCalculationMode === 'DEADLINE' && date && paymentDueDate < date) setPaymentDueDate(date);
                  setPaymentCreditTermOverrideConfirmed(false);
                }}
                finalDueDate={paymentDueDate}
                onFinalDueDateChange={(date) => { setPaymentDueDate(date); setPaymentCreditTermOverrideConfirmed(false); }}
                installmentAmount={paymentCreditInstallmentAmount}
                onInstallmentAmountChange={(amount) => { setPaymentCreditInstallmentAmount(amount); setPaymentCreditTermOverrideConfirmed(false); }}
                estimate={paymentCreditPlanEstimate}
                isEstimatePending={paymentCreditInstallmentAmount !== deferredPaymentCreditInstallmentAmount}
                currency={paymentInvoice.currency || baseCurrency}
                formatAmount={(amount) => formatInvoiceAmount(amount, paymentInvoice.currency, paymentInvoice.exchangeRate)}
                manualInstallments={paymentCreditManualInstallments}
                onManualInstallmentChange={(index, field, value) => {
                  setPaymentCreditManualInstallments((rows) => rows.map((row, rowIndex) => rowIndex === index
                    ? { ...row, [field]: field === 'interestAmount' ? '0' : value }
                    : row));
                  setPaymentCreditTermOverrideConfirmed(false);
                }}
                onAddManualInstallment={() => setPaymentCreditManualInstallments((rows) => [...rows, { dueDate: '', totalAmount: '', interestAmount: '0' }])}
                onRemoveManualInstallment={(index) => setPaymentCreditManualInstallments((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
                manualInterestEditable={false}
                description="El plan distribuye el saldo pendiente entre fechas y abonos; no agrega intereses al crédito."
              />}
            </div>
          )}
          <DialogFooter className="shrink-0">
            <Button type="button" variant="outline" onClick={closeInvoicePayment} disabled={paymentLoading}>Cancelar</Button>
            <Button onClick={() => void handleInvoicePayment()} disabled={paymentLoading || cashLoading || paymentChangeUnsupported || paymentWithholdingBlocked || paymentCustomerFavorExceeded || paymentCreditPlanInvalid || (paymentCreditPlanEnabled && paymentCreditPlanCalculationMode === 'AMOUNT' && paymentCreditInstallmentAmount !== deferredPaymentCreditInstallmentAmount) || (paymentTermOverrideRequired && !paymentCreditTermOverrideConfirmed) || (!paymentPartialCreditFits && !paymentHasActiveCredit) || paymentLines.some((line) => requiresPaymentReference(line.method) && !line.reference?.trim()) || (salesAccountingRequired && paymentLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId))} className="bg-primary font-black">
              {paymentLoading ? 'Registrando...' : 'Confirmar pago'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );

  // ─── INLINE EDITOR VIEW ────────────────────────────────────────────────
  if ((editingId || isCreating) && localDoc) {
    const isInvoiceLocked = !isCreating && ['PAID', 'CANCELLED', 'VOIDED'].includes(String(localDoc?.status || '').toUpperCase());
    const isDraftInvoice = isCreating || String(localDoc?.status || '').toUpperCase() === 'DRAFT';
    const newInvoiceCreditCandidate = { ...localDoc, status: 'PENDING' } as Invoice;
    const canEmitNewInvoiceToCredit = Boolean(
      isCreating
      && localDoc.customerId
      && (localDoc.items || []).length > 0
      && getInvoiceBalance(newInvoiceCreditCandidate) > 0.01
      && (canRaiseCredit || invoiceFitsAvailableCredit(newInvoiceCreditCandidate)),
    );
    return (
      <>
      <div className="sales-document-editor min-w-0 space-y-6 animate-in slide-in-from-right duration-300" data-tour="sales-form-title">
        <div className="sales-document-header flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
          <Button variant="ghost" size="icon" onClick={() => { clearSalesEditorDraft(salesDraftStorageKey); localDocRef.current = null; setEditingId(null); setIsCreating(false); commitLocalDoc(null); onClearInvoiceDraft?.(); }} className="shrink-0 rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="nh-module-title">{isCreating ? 'Nueva Factura' : `Factura ${localDoc?.number || `sin número · ${localDoc?.id.slice(0, 8)}`}`}</h2>
                {!isCreating && (() => {
                  const source = getSalesInvoiceOriginBadge(localDoc);
                  return source ? <Badge className={cn('border-none px-2 py-0.5 text-[8px] font-black', source.className)}>{source.label}</Badge> : null;
                })()}
              </div>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">{isCreating ? 'Completar datos para crear factura' : 'Detalle de la factura'}</p>
              {!isCreating && isInvoiceInCashQueue(localDoc as Invoice) && (
                <Badge className="mt-2 border-amber-500/30 bg-amber-500/10 text-[9px] font-black uppercase text-amber-700 dark:text-amber-300">
                  En cola de caja · {String(localDoc?.cashQueue?.status || '').toUpperCase() === 'CLAIMED' ? 'tomada; también puede pagarse aquí' : 'disponible para Caja'}
                </Badge>
              )}
            </div>
          </div>
          <SalesActionTooltips documentLabel="factura"><div className="flex min-w-0 flex-wrap items-stretch justify-start gap-2 sm:justify-end" data-tour="sales-form-actions">
            <SalesViewTutorial view="invoices" context="form" />
            {localDoc?.customerId && getCustomerPhone(localDoc) && (
            <SalesActionTooltip label={isCreating ? 'Guardar la factura como borrador antes de enviarla' : 'Enviar factura por WhatsApp'}><Button
                variant="outline"
                aria-label="WhatsApp"
                onClick={() => void handleWhatsApp()}
                className="w-full rounded-xl border-emerald-200 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-emerald-400/30 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-300 gap-2 font-black uppercase text-[10px] tracking-widest px-4 sm:w-auto"
              >
                <WhatsAppIcon fontSize="inherit" className="size-4" style={{ width: '1rem', height: '1rem', fontSize: '1rem' }} aria-hidden="true" /> WhatsApp
              </Button></SalesActionTooltip>
            )}
            {!isInvoiceLocked && ((isCreating && canPerform('SALES_INVOICES', 'create')) || (!isCreating && canPerform('SALES_INVOICES', 'edit'))) && (
              <>
                {isDraftInvoice && (
                  <Button
                    variant="outline"
                    className="w-full rounded-xl border-border/50 hover:bg-muted/70 hover:text-foreground font-black uppercase text-[10px] tracking-widest px-4 sm:w-auto"
                    onClick={() => void handleSaveInvoice('DRAFT')}
                  >
                    <><Save className="mr-2 size-4" />Guardar</>
                  </Button>
                )}
                {isDraftInvoice && canPerform('SALES_INVOICES', 'submit') && canPerform('SALES_INVOICES', 'pay') && <Button
                  type="button"
                  variant="outline"
                  className="w-full rounded-xl border-emerald-500/30 px-4 text-[10px] font-black uppercase tracking-widest text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400 sm:w-auto"
                  onClick={() => openInvoicePayment({ ...localDoc, status: 'DRAFT' } as Invoice)}
                >
                  <CreditCard className="mr-2 size-4" />Pagar
                </Button>}
                {isDraftInvoice && isCreating && canPerform('SALES_INVOICES', 'create') && canPerform('SALES_INVOICES', 'sendToCash') && <SalesActionTooltip label={hasOpenCash ? 'Enviar factura a Caja' : 'No hay una caja abierta en esta sucursal'}><Button
                  type="button"
                  variant="outline"
                  aria-label="Enviar factura a Caja"
                  disabled={!hasOpenCash || cashAvailabilityQuery.isLoading}
                  className={cn('w-full rounded-xl border-emerald-500/30 px-4 text-[10px] font-black uppercase tracking-widest text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400 sm:w-auto', (!hasOpenCash || cashAvailabilityQuery.isLoading) && 'cursor-not-allowed opacity-50')}
                  onClick={() => void handleSaveInvoice('CASH_QUEUE')}
                >
                  <Inbox className="mr-2 size-4" />Caja
                </Button></SalesActionTooltip>}
                {isCreating && isDraftInvoice && canPerform('SALES_INVOICES', 'create') && canPerform('SALES_INVOICES', 'sendToCredit') && <SalesActionTooltip label={!localDoc.customerId ? 'Selecciona un cliente con crédito disponible' : !canEmitNewInvoiceToCredit ? 'El crédito disponible debe cubrir el saldo de la factura' : 'Enviar factura a crédito'}><Button
                  type="button"
                  variant="outline"
                  className="w-full rounded-xl border-primary/40 px-4 text-[10px] font-black uppercase tracking-widest text-primary hover:bg-primary/10 sm:w-auto"
                  disabled={!canEmitNewInvoiceToCredit}
                  aria-label="Enviar a crédito"
                  onClick={() => openInvoiceCredit({ ...localDoc, status: 'DRAFT' } as Invoice)}
                >
                  <Send className="mr-2 size-4" />A crédito
                </Button></SalesActionTooltip>}
                {!isDraftInvoice && <Button
                  variant="default"
                  className="w-full rounded-xl bg-primary px-4 text-[10px] font-black uppercase tracking-widest text-primary-foreground shadow-xl shadow-primary/20 hover:bg-primary/90 hover:text-primary-foreground sm:w-auto"
                  onClick={() => void handleSaveInvoice('SAVE')}
                >
                  <><Save className="mr-2 size-4" />Guardar</>
                </Button>}
              </>
            )}
          </div></SalesActionTooltips>
        </div>

        {unifiedDesign && itemPickerOpen && (
          <UnifiedItemPicker
            open
            onOpenChange={setItemPickerOpen}
            title="Agregar productos y servicios"
            products={products as unknown as SalesCatalogItem[]}
            warehouseId={localDoc.warehouseId || getDefaultWarehouseId()}
            warehouseName={warehouses.find((warehouse) => warehouse.id === (localDoc.warehouseId || getDefaultWarehouseId()))?.name}
            loading={productsLoading}
            otherLocationsPermissionModule="SALES_INVOICES"
            allowQuickService
            getQuantityInDocument={(productId, variantId) => (localDoc.items || [])
              .filter((item: EditorLine) => String(item.productId || '') === productId && (!variantId || item.variantId === variantId))
              .reduce((sum: number, item: EditorLine) => sum + Number(item.quantity || 0), 0)}
            onConfirm={addPickedItems}
          />
        )}

         <VoiceSaleComposer
           products={products}
           disabled={isInvoiceLocked || productsLoading}
           featureEnabled={voiceDictationEnabled}
           compact
           title="Agregar productos por voz"
           onApply={applyVoiceLinesToInvoice}
         />

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-data">
            <CardContent className="min-w-0 space-y-3 p-4 sm:p-6">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información General</p>
              <div className="grid min-w-0 grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="order-1">
                  <p className="text-[10px] text-muted-foreground mb-1">Cliente</p>
                  <Combobox
                    options={customers
                      .filter(c => (c.status || '').toUpperCase() === 'ACTIVE' || c.id === localDoc?.customerId)
                      .map(c => ({ label: getCustomerDisplayName(c), value: c.id, description: getCustomerPickerDescription(c) || 'Sin datos adicionales' }))}
                    value={localDoc?.customerId || ''}
                    onChange={(val) => {
                      const selectedCustomer = customers.find((customer) => customer.id === val);
                      const priceListId = getCustomerPriceListId(val);
                      const items = (localDoc.items || []).map((item: any) => item.productId
                        ? resolveItemType(item) === 'SERVICE'
                          ? { ...item, itemType: 'SERVICE', priceListId, destinationPriceId: null, destinationSnapshot: null, unitPrice: 0, total: 0, priceMissing: false }
                          : { ...item, priceListId, destinationPriceId: null, destinationSnapshot: null, unitPrice: 0, total: 0, priceMissing: false }
                        : { ...item, priceListId, destinationPriceId: null, destinationSnapshot: null });
                      if (hasSalesProductPriceListConflicts(items, priceListId)) {
                        toast.error('No se puede aplicar esta lista: hay productos repetidos con la misma lista de precios.');
                        return;
                      }
                      const suggestedDueDate = isCreating
                        ? getCreditTermDeadline(localDoc.date, selectedCustomer?.creditDays ?? (raisesCreditEnabled ? 0 : null))
                        : null;
                      setLocalDoc({
                        ...localDoc,
                        customerId: val,
                        priceListId,
                        items,
                        ...(suggestedDueDate ? { dueDate: suggestedDueDate } : {}),
                        creditTermOverrideConfirmed: false,
                      });
                      if (!isCreating) handleUpdate(localDoc!.id, { customerId: val, priceListId, items });
                    }}
                    placeholder="Seleccionar Cliente"
                    searchPlaceholder="Buscar por código, nombre o apellido…"
                    disabled={isInvoiceLocked}
                  />
                  <p className="mt-2 text-[10px] font-bold text-muted-foreground">
                    El límite de crédito se valida únicamente al registrar un pago parcial o emitir una venta a crédito.
                  </p>
                </div>
                {!(onlyWarehouseId && (localDoc?.warehouseId === onlyWarehouseId || (!localDoc?.warehouseId && (isCreating || isInvoiceLocked)))) && (
                  <div className="order-9">
                    <p className="text-[10px] text-muted-foreground mb-1">Bodega de salida</p>
                    <Select
                      value={localDoc?.warehouseId || ''}
                      onValueChange={(warehouseId) => {
                        const items = (localDoc.items || []).map((item: any) => ({
                          ...item,
                          warehouseId,
                          serialNumbers: [],
                        }));
                        const nextDoc = { ...localDoc, warehouseId, items };
                        setLocalDoc(nextDoc);
                        if (!isCreating) void handleUpdate(localDoc!.id, { warehouseId, items } as any);
                      }}
                      disabled={isInvoiceLocked || warehouses.length === 0}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
                      <SelectContent>
                        {warehouses
                          .filter((warehouse: any) => warehouse?.isActive !== false || warehouse.id === localDoc?.warehouseId)
                          .map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <p className="mt-1 text-[10px] text-muted-foreground/70">El stock y la salida se validan en esta bodega.</p>
                  </div>
                )}
                <div className="order-3">
                  <p className="text-[10px] text-muted-foreground mb-1">Fecha Emisión</p>
                  <Input type="date" value={localDoc?.date ? (typeof localDoc.date === 'string' && localDoc.date.includes('T') ? localDoc.date.split('T')[0] : localDoc.date) : ''}
                    onChange={(e) => {
                      const date = e.target.value;
                      const customer = customers.find((item) => item.id === localDoc?.customerId);
                      const suggestedDueDate = isCreating ? getCreditTermDeadline(date, customer?.creditDays ?? (raisesCreditEnabled ? 0 : null)) : null;
                      setLocalDoc({ ...localDoc, date, ...(suggestedDueDate ? { dueDate: suggestedDueDate } : {}), creditTermOverrideConfirmed: false });
                    }} className="h-8 text-xs" disabled={isInvoiceLocked} />
                </div>
                <div className="order-4">
                {(() => {
                  const customer = customers.find((item) => item.id === localDoc?.customerId);
                  return <CreditTermDateField
                    issueDate={localDoc?.date}
                    creditDays={customer?.creditDays}
                    savedDeadline={localDoc?.creditTermDeadline}
                    value={localDoc?.dueDate ? (typeof localDoc.dueDate === 'string' && localDoc.dueDate.includes('T') ? localDoc.dueDate.split('T')[0] : localDoc.dueDate) : ''}
                    onChange={(dueDate) => setLocalDoc((current: any) => ({ ...current, dueDate, creditTermOverrideConfirmed: false }))}
                    overrideConfirmed={Boolean((localDoc as any)?.creditTermOverrideConfirmed)}
                    onOverrideConfirmedChange={(confirmed) => setLocalDoc((current: any) => ({ ...current, creditTermOverrideConfirmed: confirmed }))}
                    label="Vencimiento"
                    minDate={raisesCreditEnabled ? undefined : new Date().toISOString().split('T')[0]}
                    disabled={isInvoiceLocked}
                  />;
                })()}
                </div>
                {(formNeedsNumber || (isCreating && !typeInvoiceNumber)) && (
                  <div className="order-5">
                    <p className="text-[10px] text-muted-foreground mb-1">Número de factura</p>
                    {inlineInvoiceId ? (
                      <>
                        <Input
                          value={inlineNumber}
                          onChange={(event) => setInlineNumber(event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))}
                          onBlur={() => void saveInlineNumber()}
                          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void saveInlineNumber(); } }}
                          placeholder={suggestedNumber || 'Automático'}
                          maxLength={30}
                          disabled={inlineNumberSaving || isInvoiceLocked}
                          aria-label="Número de la factura"
                          className="h-9 font-mono font-bold uppercase"
                        />
                        <NumberAvailabilityFeedback check={inlineAvailability} />
                        {inlineNumber.trim() !== inlineReserved && <Button type="button" size="sm" variant="outline" disabled={inlineNumberSaving || Boolean(inlineNumber.trim() && !inlineAvailability.data?.available)} onClick={() => void saveInlineNumber()}>{inlineNumber.trim() ? 'Reservar número' : 'Quitar reserva'}</Button>}
                        <p className="mt-1 text-[10px] text-muted-foreground">{suggestedNumber ? <>Automático: <strong className="font-mono text-foreground">{suggestedNumber}</strong>. </> : ''}Reserva un número disponible; si lo deja vacío se asigna el siguiente de la serie.</p>
                      </>
                    ) : (
                      <>
                        <p className="flex h-9 items-center rounded-md border border-border/60 bg-muted/20 px-3 font-mono text-sm font-bold">{suggestedNumber || 'Automático'}</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">Se asigna automáticamente al cambiar de estado (emitir, cobrar o enviar a crédito) según la configuración de Ventas.</p>
                      </>
                    )}
                  </div>
                )}
                {isCreating && typeInvoiceNumber && (
                  <div className="order-5">
                    <p className="text-[10px] text-muted-foreground mb-1">Número de factura</p>
                    <Input
                      value={localDoc?.number || ''}
                      onChange={(event) => setLocalDoc({ ...localDoc, number: event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, '') })}
                      placeholder={suggestedNumber || 'Automático'}
                      maxLength={30}
                      aria-label="Número de la factura impresa"
                      className="h-9 font-mono font-bold uppercase"
                    />
                    <NumberAvailabilityFeedback check={newInvoiceAvailability} />
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {suggestedNumber ? <>Automático: <strong className="font-mono text-foreground">{suggestedNumber}</strong>. </> : 'Automático. '}
                      Puede escribir uno propio; si lo deja vacío se asigna el siguiente de la serie.
                    </p>
                  </div>
                )}
                <div className="order-6">
                  <p className="text-[10px] text-muted-foreground mb-1">Vendedor (Opcional)</p>
                  <Combobox
                    options={(employees || []).map(e => ({ label: `${e.firstName} ${e.lastName}`, value: e.id, description: e.position?.title }))}
                    value={localDoc?.sellerEmployeeId || ''}
                    onChange={(val) => { setLocalDoc({ ...localDoc, sellerEmployeeId: val }); if (!isCreating) handleUpdate(localDoc!.id, { sellerEmployeeId: val }); }}
                    placeholder={(employees || []).length === 0 ? 'Sin vendedores configurados' : 'Seleccionar Vendedor'}
                    emptyMessage="No hay vendedores. En Recursos Humanos, marca un departamento como «de vendedores» y asigna al empleado."
                    disabled={isInvoiceLocked}
                  />
                  {(employees || []).length === 0 && <p className="mt-1 text-[9px] text-amber-700">Solo pueden venderse a nombre de empleados activos de un departamento marcado como de vendedores.</p>}
                </div>
                <div className="order-8 space-y-2 md:col-span-2">
                  <p className="text-[10px] text-muted-foreground mb-1">Comisión configurada</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-[9px] uppercase tracking-wider text-muted-foreground">Porcentaje</Label><Input readOnly tabIndex={-1} value={!localDoc?.sellerEmployeeId ? '—' : isCreating ? 'Se calcula al guardar' : `${Number(localDoc?.commissionRate || 0).toFixed(2)}%`} className="h-8 bg-muted/20 text-xs" /></div>
                    <div><Label className="text-[9px] uppercase tracking-wider text-muted-foreground">Monto estimado</Label><Input readOnly tabIndex={-1} value={!localDoc?.sellerEmployeeId ? '—' : isCreating ? 'Se calcula al guardar' : Number(localDoc?.commissionAmount || 0).toFixed(getCurrencyDecimalPlaces())} className="h-8 bg-muted/20 text-xs" /></div>
                  </div>
                  <p className="text-[9px] text-muted-foreground">Se toma del plan de comisiones del vendedor (Ventas → Comisiones) sobre el subtotal neto; si el vendedor no tiene plan ni regla global, queda en 0%.</p>
                </div>
                  <div className="order-2">
                    <p className="text-[10px] text-muted-foreground mb-1">Moneda de la transacción</p>
                     <Select disabled={isInvoiceLocked} value={localDoc?.currency || 'NIO'} onValueChange={(currency) => {
                      if (!localDoc || currency === (localDoc.currency || 'NIO')) return;
                      const exchangeRate = currency === 'NIO' ? 1 : Number(globalRate || 1);
                      const converted = convertSalesDocumentAmounts(localDoc, currency, globalRate);
                      const nextDoc = { ...localDoc, ...converted, currency, exchangeRate };
                      const calc = recalcTotals(converted.items, localRates.dRate, localRates.tRate);
                      // recalcTotals suma los cargos del documento anterior: se cambian por los ya convertidos.
                      const total = calc.total - additionalChargesTotal(localDoc) + additionalChargesTotal(nextDoc);
                      setLocalDoc({ ...nextDoc, ...calc, total } as any);
                      // Una factura sin guardar todavía no tiene id: se guarda completa al crearla.
                      if (!isCreating && localDoc.id) {
                        void handleUpdate(localDoc.id, { ...calc, total, currency, exchangeRate, extraCharges: getExtraChargesPayload(nextDoc), extraCostDescription: converted.extraCostDescription, extraCostAmount: converted.extraCostAmount, deliveryAmount: converted.deliveryAmount } as any);
                      }
                    }}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar moneda" /></SelectTrigger>
                      <SelectContent><SelectItem value="NIO">Córdobas (C$)</SelectItem><SelectItem value="USD">Dólares ($)</SelectItem></SelectContent>
                    </Select>
                    <p className="mt-1 text-[10px] text-muted-foreground/70">Tasa configurada: <span className="font-bold">{localDoc?.currency === 'NIO' ? '1.00' : Number(localDoc?.exchangeRate || globalRate || 1).toFixed(2)}</span></p>
                  </div>
                  <div className="order-5" data-testid="sales-invoice-expected-delivery">
                    <p className="text-[10px] text-muted-foreground mb-1">Entrega esperada (opcional)</p>
                    <Input type="date" value={localDoc?.expectedDelivery ? (typeof localDoc.expectedDelivery === 'string' && localDoc.expectedDelivery.includes('T') ? localDoc.expectedDelivery.split('T')[0] : localDoc.expectedDelivery) : ''}
                      onChange={(event) => setLocalDoc({ ...localDoc, expectedDelivery: event.target.value || null })} className="h-8 text-xs" disabled={isInvoiceLocked} />
                    <p className="mt-1 text-[10px] text-muted-foreground/70">Se usa para alertar si el pago queda parcial antes de la entrega.</p>
                  </div>
              </div>
            </CardContent>
          </Card>

          {!isCreating && (
            <TripCostBlock onApplyPrice={(unitPrice) => {
              // El precio armado (bomba − descuento + flete) pasa a la primera línea; el cliente solo ve el precio final.
              const newItems = [...(localDoc.items || [])];
              if (!newItems.length) { toast.error('Agrega primero el producto de la factura.'); return; }
              newItems[0] = { ...newItems[0], unitPrice, total: Number(newItems[0].quantity || 1) * unitPrice };
              const calc = recalcTotals(newItems, localRates.dRate, localRates.tRate);
              setLocalDoc({ ...localDoc, items: newItems, ...calc });
              handleUpdate(localDoc!.id, { items: newItems, ...calc });
            }} sourceType="INVOICE" sourceId={String(localDoc?.id)} revenue={toBaseAmount(Number(localDoc?.subtotal ?? localDoc?.total ?? 0), localDoc?.currency, Number(localDoc?.exchangeRate || 0) || undefined)} quantity={Number(localDoc?.items?.[0]?.quantity) || undefined} currency={baseCurrency} readOnly={['PAID', 'CANCELLED', 'VOIDED', 'REFUNDED'].includes(String(localDoc?.status || '').toUpperCase())} />
          )}
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-summary">
            <CardContent className="min-w-0 p-4 space-y-3 sm:p-6">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen Financiero</p>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/10 p-2 text-[10px] font-black uppercase tracking-widest">
                <span className="text-muted-foreground">Aplicar impuestos/descuentos:</span>
                 <Button type="button" disabled={isInvoiceLocked} size="sm" variant={pricingMode === 'global' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => changePricingMode('global')}>Global</Button>
                 <Button type="button" disabled={isInvoiceLocked} size="sm" variant={pricingMode === 'individual' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => changePricingMode('individual')}>{'Por producto'}</Button>
              </div>
              <div className="space-y-3">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">Subtotal</span>
                  <div className="flex min-w-[9rem] items-center justify-end gap-2"><span className="w-8 shrink-0 text-right text-xs font-black">{localDoc?.currency === 'USD' ? '$' : 'C$'}</span><Input type="text" value={formatSalesAmount(localDoc?.subtotal)} readOnly className="h-8 w-24 max-w-full text-right font-bold tabular-nums bg-muted/20" /></div></div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">Descuento</span>
                  <div className="flex min-w-[9rem] flex-wrap items-center justify-end gap-2 text-rose-500">
                    {unifiedDesign && pricingMode === 'global' && <label className="flex h-8 items-center gap-1.5 rounded-md bg-muted/30 px-2 text-xs font-black text-foreground">
                      <input type="checkbox" aria-label="Aplicar descuento" checked={discountOpen || localRates.dRate > 0} onChange={(e) => {
                        const checked = e.target.checked;
                        const newRate = checked ? pricingDefaults.discountPercent : 0;
                        setDiscountOpen(checked);
                        pricingDefaults.update({ applyDiscount: checked });
                        setLocalRates(p => ({ ...p, dRate: newRate }));
                        setLocalDoc({ ...localDoc, ...recalcTotals(localDoc?.items || [], newRate, localRates.tRate) });
                      }} disabled={isInvoiceLocked} /> Aplicar descuento
                    </label>}
                    <div className="flex items-center mr-2">{pricingMode === 'global' && (!unifiedDesign || discountOpen || localRates.dRate > 0) ? <Input aria-label="Porcentaje de descuento" type="number" min="0" max="100" step="any" value={localRates.dRate ? Math.round(localRates.dRate * 10000) / 10000 : ''} placeholder="0" onChange={(e) => {
                      const newRate = Number(e.target.value); setLocalRates(p => ({ ...p, dRate: newRate }));
                      if (unifiedDesign) {
                        setDiscountOpen(true);
                        pricingDefaults.update({ applyDiscount: true, discountPercent: Math.min(100, Math.max(0, newRate || 0)) });
                      }
                      const calc = recalcTotals(localDoc?.items || [], newRate, localRates.tRate);
                      setLocalDoc({ ...localDoc, ...calc });
                     }} className="w-16 h-8 text-right font-bold text-rose-500 bg-transparent" disabled={isInvoiceLocked} /> : null} {pricingMode === 'global' && (!unifiedDesign || discountOpen || localRates.dRate > 0) && <span className="ml-1 text-xs font-black">%</span>}</div>
                    <span className="min-w-[7.5rem] text-right tabular-nums">-{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(localDoc?.discountAmount)}</span>
                  </div></div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">IVA global</span>
                  <div className="flex min-w-[9rem] flex-wrap items-center justify-end gap-2">
                    {pricingMode === 'global' && <label className="flex h-8 items-center gap-1.5 rounded-md bg-muted/30 px-2 text-xs font-black">
                      <input type="checkbox" checked={Number(localRates.tRate || 0) > 0} onChange={(e) => {
                        const newRate = e.target.checked ? 15 : 0;
                        if (unifiedDesign) pricingDefaults.update({ applyTax: e.target.checked });
                        const calc = recalcTotals(localDoc?.items || [], localRates.dRate, newRate);
                        setLocalRates(p => ({ ...p, tRate: newRate }));
                        setLocalDoc({ ...localDoc, ...calc });
                       }} disabled={isInvoiceLocked} /> Aplicar
                    </label>}
                    <span className="min-w-[7.5rem] text-right text-xs font-black tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(localDoc?.taxAmount)}</span>
                  </div></div>
                {getExtraChargesPayload(localDoc).map((charge, index) => <div key={`summary-extra-${index}`} className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">{charge.description || 'Coste extra'}</span><span className="min-w-[7.5rem] text-right font-mono tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(charge.amount)}</span></div>)}
                {Number(localDoc?.deliveryAmount || 0) > 0 && <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">{localDoc?.deliveryDescription || 'Delivery'}</span><span className="min-w-[7.5rem] text-right font-mono tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(localDoc?.deliveryAmount)}</span></div>}
                <div className="flex justify-between items-center text-base border-t pt-3 border-border/50">
                  <span className="font-black">Total</span>
                  <div className="flex flex-col items-end">
                    <span className="flex min-w-[9rem] items-center justify-end gap-2 text-primary font-black text-lg"><span className="w-8 shrink-0 text-right text-xs">{localDoc?.currency === 'USD' ? '$' : 'C$'}</span><span className="min-w-[7.5rem] text-right tabular-nums">{formatSalesAmount(localDoc?.total)}</span></span>
                    {localDoc?.currency === 'USD' && <p className="text-[10px] font-bold text-muted-foreground mt-1 italic">≈ C$ {formatSalesAmount(equivalentInOtherCurrency(localDoc?.total, localDoc?.currency, localDoc?.exchangeRate, globalRate).amount)}</p>}
                    {localDoc?.currency === 'NIO' && <p className="text-[10px] font-bold text-muted-foreground mt-1 italic">≈ $ {formatSalesAmount(equivalentInOtherCurrency(localDoc?.total, localDoc?.currency, localDoc?.exchangeRate, globalRate).amount)}</p>}
                  </div>
                </div>
                {!isCreating && String(localDoc?.status || '').toUpperCase() !== 'DRAFT' && (
                  <div className="flex justify-between items-center border-t border-border/40 pt-3">
                    <div>
                      <span className="text-sm font-black text-orange-500">Saldo pendiente</span>
                      <p className="text-[10px] text-muted-foreground">Total incluido IVA − pagos aplicados</p>
                    </div>
                    <span className="text-orange-500 font-black text-lg" title="Total incluido IVA menos pagos aplicados">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(getInvoiceBalance(localDoc))}</span>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Items */}
        <Card className="rounded-2xl border-border/50" data-tour="sales-form-items">
            <CardContent className="min-w-0 p-4 sm:p-6">
            <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 mb-4 sm:flex-row sm:items-center">
               <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Productos / Servicios</p>
               <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                 {unifiedDesign ? (
                   <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} disabled={isInvoiceLocked} onClick={() => setItemPickerOpen(true)} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                     <Plus className="size-3 mr-2" /> Agregar productos y servicios
                   </SalesCustomerActionButton>
                 ) : (['PRODUCT', 'SERVICE'] as const).map((itemType) => <SalesCustomerActionButton key={itemType} type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} disabled={isInvoiceLocked} onClick={() => {
                    const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                    const newItems = [...(localDoc.items || []), { id: itemId, itemType, description: '', quantity: 1, unitPrice: 0, total: 0, productId: null, warehouseId: itemType === 'SERVICE' ? undefined : localDoc?.warehouseId || getDefaultWarehouseId(), taxRate: 0, priceListId: localDoc?.priceListId || undefined, serialNumbers: [] }];
                    setLocalDoc({ ...localDoc, items: newItems });
                    setSalesProductPickerItemId(itemId);
                 }} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto"><Plus className="size-3 mr-2" /> Agregar {itemType === 'PRODUCT' ? 'Producto' : 'Servicio'}</SalesCustomerActionButton>)}
                 <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} disabled={isInvoiceLocked} onClick={() => updateExtraCharges([...normalizeExtraCharges(localDoc), { id: `extra-${Date.now()}`, description: '', amount: 0 }])} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                   <Plus className="size-3 mr-2" /> Agregar coste extra
                 </SalesCustomerActionButton>
                 <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} disabled={isInvoiceLocked || (Boolean(localDoc?.customerId) && (Boolean(localDoc?.deliveryDescription) || Number(localDoc?.deliveryAmount || 0) > 0))} title={localDoc?.deliveryDescription || Number(localDoc?.deliveryAmount || 0) > 0 ? 'Solo se permite un delivery por factura' : undefined} onClick={() => updateDelivery({ deliveryDescription: 'Delivery', deliveryAmount: 0 })} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                   <Plus className="size-3 mr-2" /> Agregar delivery
                 </SalesCustomerActionButton>
               </div>
            </div>
            <div className="invoice-lines space-y-2" data-pricing-mode={pricingMode}>
              <div className="invoice-line-header gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                <div className={cn('sales-line-product-header sales-quote-line-product-header', productLineLayoutClass)}>
                  <span>Producto</span>
                  {showPriceListColumn && <span>Lista de precios</span>}
                </div>
                {pricingMode === 'individual' && <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-1.5">
                  <div>Aplicar</div>
                  <div className="text-right">Desc.</div>
                </div>}
                <div className="text-center">Cant.</div>
                <div className="text-right">Precio U.</div>
                {pricingMode === 'individual' && <div className="text-right">IVA</div>}
                <div className="text-right">Total</div>
              </div>
              {(localDoc.items || []).map((item: any, idx: number) => (
                <div key={item.id || idx} className="invoice-line grid min-w-0 items-start gap-3 rounded-xl border border-border/50 bg-muted/5 p-3">
                  <div data-item-role="product-area" data-invoice-label="Producto" className="invoice-line-product min-w-0">
                    <div className={cn('sales-line-product-fields sales-quote-line-product-fields', productLineLayoutClass)}>
                      <div data-item-role="product-picker" className="sales-line-product-picker min-w-0">
                        <SalesProductPicker
                          otherLocationsPermissionModule="SALES_INVOICES"
                          products={getItemCatalog(item) as SalesCatalogItem[]}
                          value={item.productId || ''}
                          disabled={isInvoiceLocked || (Boolean(localDoc?.customerId) && productsLoading)}
                          customerSelected={Boolean(localDoc?.customerId)}
                          itemType={resolveItemType(item).toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT'}
                          warehouseId={getItemWarehouseId(item)}
                          variantId={item.variantId}
                          catalogLoading={productsLoading}
                          catalogError={productsError}
                          showSelectedVariant={false}
                          showSelectedStock={false}
                          className="h-8 rounded-md border border-input bg-background px-2"
                          open={salesProductPickerItemId === String(item.id || idx)}
                          onOpenChange={(open) => setSalesProductPickerItemId(open ? String(item.id || idx) : null)}
                          onChange={(val, pickedVariant, createdItem) => {
                        const newItems = [...(localDoc.items || [])];
                        const selectedProd = (resolveItemType(item) === 'SERVICE' ? serviceCatalog : productCatalog).find(p => String(p.id) === String(val)) ?? createdItem;
                        if (applyProductToLine(newItems, idx, val, selectedProd as EditorProduct | undefined, pickedVariant)) commitProductLines(newItems);
                          }}
                          placeholder={resolveItemType(item) === 'SERVICE' ? 'Seleccionar servicio...' : 'Seleccionar producto...'}
                        />
                        </div>
                      {resolveItemType(item) !== 'SERVICE' && <SalesVariantSelect
                        className="sales-line-variant sales-quote-line-variant-column"
                        labelLayout="stacked"
                        showLabel={false}
                        compactDisplay
                        placeholder="Seleccionar variante"
                        product={findProductForItem(item)}
                        warehouseId={getItemWarehouseId(item)}
                        value={item.variantId}
                        disabled={isInvoiceLocked}
                        onChange={(variantId, variant) => {
                          const nextItems = [...(localDoc.items || [])] as any[];
                          nextItems[idx] = {
                            ...nextItems[idx],
                            variantId,
                            destinationPriceId: null,
                            destinationSnapshot: null,
                            variantSku: variant?.sku || null,
                            variantName: variant?.name || null,
                            variantAttributes: variant?.attributes || null,
                          };
                          setLocalDoc({ ...localDoc, items: nextItems });
                          if (!isCreating) void handleUpdate(localDoc!.id, { items: nextItems } as any);
                        }}
                      />}
                      {item.productId && <SalesLinePriceListSelect lockToCustomerList
                        className="sales-line-price-list sales-quote-line-price-column"
                        labelLayout="stacked"
                        labelText="Lista de precios"
                        productId={findProductForItem(item)?.id || item.productId}
                        variantId={item.variantId}
                        productCode={findProductForItem(item)?.code || (item as any).productCode || (item as any).code}
                        productName={item.description}
                        itemType={item.itemType}
                        customerId={localDoc?.customerId ? String(localDoc.customerId) : null}
                        destinationPriceId={item.destinationPriceId}
                        destinationSnapshot={item.destinationSnapshot}
                        agreedUnitPrice={Number(item.unitPrice)}
                        value={item.priceListId}
                        defaultPriceListId={localDoc?.priceListId || getCustomerPriceListId(localDoc?.customerId)}
                        lineItems={localDoc?.items || []}
                        lineIndex={idx}
                        fallbackPrice={Number(findProductForItem(item)?.salePrice || 0)}
                        currency={localDoc?.currency}
                        exchangeRate={Number(localDoc?.exchangeRate || globalRate || 1)}
                        disabled={isInvoiceLocked}
                        onChange={(priceListId, result, source) => {
                          const applyPrice = (doc: typeof localDoc) => {
                            const nextItems = [...(doc.items || [])];
                            const matchedProduct = findProductForItem(nextItems[idx]);
                            nextItems[idx] = {
                              ...nextItems[idx],
                              productId: matchedProduct?.id || nextItems[idx].productId,
                              productCode: matchedProduct?.code || nextItems[idx].productCode || nextItems[idx].code,
                              priceListId,
                              destinationPriceId: result.destinationPriceId ?? null,
                              destinationSnapshot: result.destinationSnapshot ?? null,
                              unitPrice: result.unitPrice ?? 0,
                              total: Number(nextItems[idx].quantity || 1) * Number(result.unitPrice ?? 0),
                              priceMissing: result.priceMissing,
                            };
                            const calc = recalcTotals(nextItems, localRates.dRate, localRates.tRate);
                            return { calc, doc: { ...doc, ...calc, priceListId, items: calc.items } };
                          };
                          // Varias líneas nuevas resuelven su precio a la vez: cada una parte del último documento.
                          if (unifiedDesign && source === 'initial') {
                            setLocalDoc((current: typeof localDoc) => (current?.items?.[idx] ? applyPrice(current).doc : current));
                            return;
                          }
                          const next = applyPrice(localDoc);
                          setLocalDoc(next.doc);
                          if (!isCreating && source !== 'initial') void handleUpdate(localDoc!.id, { ...next.calc, priceListId, items: next.calc.items } as Partial<Invoice>);
                        }}
                      />}
                    </div>
                    {item.productId && (
                      <div className="mt-1 flex items-center gap-2 px-1">
                        {(() => {
                          const p = findProductForItem(item);
                          if (!p) return null;
                          if (resolveItemType(item) === 'SERVICE') {
                            const available = p.isActive !== false;
                            return (
                              <>
                                <Badge variant="outline" className={cn(
                                  "text-[9px] font-black border-none px-1.5 py-0 h-4 bg-muted/20",
                                  available ? "text-emerald-500 bg-emerald-500/10" : "text-rose-500 bg-rose-500/10"
                                )}>
                                  {available ? 'DISPONIBLE' : 'NO DISPONIBLE'}
                                </Badge>
                              </>
                            );
                          }
                          const warehouseId = getItemWarehouseId(item);
                          return (
                            <>
                              <SalesWarehouseStockHint
                                product={p}
                                warehouses={warehouses}
                                warehouseId={warehouseId}
                                variantId={item.variantId}
                                className="basis-full"
                              />
                              {item.priceMissing && <PriceMissingBadge />}
                            </>
                          );
                        })()}
                      </div>
                    )}
                    {item.productId && isSerialTracked(findProductForItem(item)) && (
                      <div className="mt-2 space-y-2 rounded-md border border-border/50 p-2 bg-muted/10">
                        <div className={cn('grid grid-cols-1 gap-2', !(onlyWarehouseId && (!item.warehouseId || item.warehouseId === onlyWarehouseId)) && 'md:grid-cols-2')}>
                          {!(onlyWarehouseId && (!item.warehouseId || item.warehouseId === onlyWarehouseId)) && (
                            <div>
                              <p className="text-[9px] text-muted-foreground uppercase tracking-widest mb-1">Almacén origen</p>
                              <Select disabled={isInvoiceLocked}
                                value={item.warehouseId || ''}
                                onValueChange={(val) => {
                                  const newItems = [...(localDoc.items || [])];
                                  newItems[idx] = { ...newItems[idx], warehouseId: val, serialNumbers: [] };
                                  setLocalDoc({ ...localDoc, items: newItems });
                                }}
                              >
                                <SelectTrigger className="h-8 text-[10px]"><SelectValue placeholder="Seleccionar almacén" /></SelectTrigger>
                                <SelectContent>
                                  {warehouses.map((w: any) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                          <div>
                            <p className="text-[9px] text-muted-foreground uppercase tracking-widest mb-1">IMEI/Series (uno por línea)</p>
                            <textarea
                              value={(item.serialNumbers || []).join('\n')}
                              onChange={(e) => {
                                const serialNumbers = e.target.value
                                  .split('\n')
                                  .map((n) => n.trim())
                                  .filter(Boolean);
                                const newItems = [...(localDoc.items || [])];
                                newItems[idx] = {
                                  ...newItems[idx],
                                  serialNumbers,
                                  quantity: serialNumbers.length > 0 ? serialNumbers.length : Number(newItems[idx].quantity || 1),
                                  total: (serialNumbers.length > 0 ? serialNumbers.length : Number(newItems[idx].quantity || 1)) * Number(newItems[idx].unitPrice || 0),
                                };
                                const calc = recalcTotals(newItems, localRates.dRate, localRates.tRate);
                                setLocalDoc({ ...localDoc, items: newItems, ...calc });
                              }}
                              disabled={isInvoiceLocked}
                              className="w-full h-20 rounded-md border border-input bg-background px-2 py-1 text-[10px] font-mono"
                              placeholder="Pega o escanea IMEI..."
                            />
                          </div>
                        </div>
                        <p className="text-[10px] text-muted-foreground">
                          Disponibles: {getAvailableSeriesForItem(item).length} · Seleccionados: {(item.serialNumbers || []).length}
                        </p>
                      </div>
                    )}
                  </div>
                  {pricingMode === 'individual' && (
                    <div data-invoice-label="Descuento e IVA" className="invoice-line-tax-options grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-1.5 text-[10px]">
                      <label className="relative flex min-w-0 flex-1 items-center font-black uppercase tracking-wider">
                        <span className="flex h-8 w-full items-center gap-1.5 rounded-md border border-input bg-background px-2">
                          <input type="checkbox" checked={Number(item.taxRate || 0) > 0} onChange={(event) => {
                            updateInvoiceItemTaxRate(idx, event.target.checked ? (getEffectiveServiceTaxRate(item) || 15) : 0);
                       }} disabled={isInvoiceLocked} />
                          <span className="text-xs">IVA</span>
                        </span>
                      </label>
                      <label className="flex h-8 min-w-0 flex-1 cursor-text items-center gap-1 overflow-hidden rounded-[6px] border border-[var(--input-border)] bg-input-background px-2 font-black uppercase tracking-wider focus-within:border-primary focus-within:ring-[3px] focus-within:ring-primary/50 has-[[aria-invalid=true]]:border-destructive">
                        {/* El ancho sigue al texto para que "%" quede pegado al número. */}
                        <Input type="number" min="0" max="100" step="any" style={{ fieldSizing: 'content', width: 'auto', minWidth: '2ch', maxWidth: '7ch' } as React.CSSProperties} aria-label={`Descuento en porcentaje de la línea ${idx + 1}`} value={item.discount || ''} onChange={(event) => {
                          const nextItems = [...(localDoc.items || [])];
                          nextItems[idx] = { ...nextItems[idx], discount: Number(event.target.value) || 0 };
                          const recalculated = recalcTotals(nextItems, 0, 0);
                          setLocalDoc({ ...localDoc, ...recalculated });
                          if (!isCreating) void handleUpdate(localDoc!.id, recalculated as any);
                        }} className="!h-full !min-h-0 shrink-0 !rounded-none !border-0 !bg-transparent !p-0 text-left text-xs !shadow-none !ring-0" disabled={isInvoiceLocked} />
                        <span className="min-w-0 truncate whitespace-nowrap text-[10px] tabular-nums text-muted-foreground">%{Number(item.discount || 0) > 0 && ` (${localDoc?.currency === 'USD' ? '$' : 'C$'} ${formatSalesAmount(Number(item.quantity || 0) * Number(item.unitPrice || 0) * Number(item.discount || 0) / 100)})`}</span>
                      </label>
                    </div>
                  )}
                  <div data-invoice-label="Cantidad" className="invoice-line-quantity min-w-0">
                    <QuantityInput aria-label={`Cantidad de la línea ${idx + 1}`} max={resolveItemType(item) === 'SERVICE' || getItemStock(item) === null ? 1000000 : Math.max(0, getItemStock(item) ?? 0)} value={Number(item.quantity) || ''} placeholder="1" stepperWrapperClassName="h-8"
                      onChange={(e) => {
                        const newQty = Number(e.target.value);
                        const p = findProductForItem(item);
                        const availableStock = getItemStock(item, p);
                        if (p && resolveItemType(item) !== 'SERVICE' && availableStock !== null && newQty > availableStock) {
                          // No se ajusta la cantidad en silencio: se rechaza el valor y se conserva la anterior.
                          toastInsufficientStock(`Stock insuficiente para ${item.description || 'el producto'} en la bodega seleccionada. Disponible: ${availableStock}`, { id: `stock-warn-${idx}` });
                          return;
                        }
                        const newItems = [...(localDoc.items || [])];
                        newItems[idx] = { ...newItems[idx], quantity: newQty, total: newQty * Number(newItems[idx].unitPrice || 0) };
                        const calc = recalcTotals(newItems, localRates.dRate, localRates.tRate);
                        setLocalDoc({ ...localDoc, items: newItems, ...calc });
                      }} onBlur={() => {
                        if (!isCreating) {
                          const calc = recalcTotals(localDoc.items || [], localRates.dRate, localRates.tRate);
                          handleUpdate(localDoc!.id, { items: localDoc.items, ...calc });
                        }
                       }} className="text-xs" disabled={Boolean(item.productId && isSerialTracked(findProductForItem(item))) || isInvoiceLocked} />
                  </div>
                  <div className="min-w-0" data-invoice-label="Precio unitario">
                    <Input type="number" inputMode="decimal" min="0" step="any" currencyPrecision value={item.unitPrice === undefined || item.unitPrice === null ? '' : item.unitPrice} placeholder="0"
                      readOnly={Boolean(item.productId)}
                      title={item.productId ? 'Precio definido por la lista de precios' : 'Precio personalizado'}
                      onChange={(e) => {
                        const newItems = [...(localDoc.items || [])];
                        const unitPrice = Number(String(e.target.value).replace(/,/g, '')) || 0;
                        newItems[idx] = { ...newItems[idx], unitPrice, total: Number(newItems[idx].quantity || 1) * unitPrice };
                        const calc = recalcTotals(newItems, localRates.dRate, localRates.tRate);
                        setLocalDoc({ ...localDoc, items: newItems, ...calc });
                      }} onBlur={() => {
                        if (!isCreating) {
                          const calc = recalcTotals(localDoc.items || [], localRates.dRate, localRates.tRate);
                          handleUpdate(localDoc!.id, { items: localDoc.items, ...calc });
                        }
                       }} className="h-8 w-full rounded-md border border-input bg-background text-xs text-right" disabled={isInvoiceLocked} />
                  </div>
                  {pricingMode === 'individual' && (
                    <div className="min-w-0" data-invoice-label="IVA">
                      <Input
                        type="text"
                        readOnly
                        value={formatSalesAmount(((Number(item.quantity || 0) * Number(item.unitPrice || 0)) - (Number(item.quantity || 0) * Number(item.unitPrice || 0) * Number(item.discount || 0) / 100)) * Number(item.taxRate || 0) / 100)}
                        className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-right text-xs font-black shadow-none"
                      />
                    </div>
                  )}
                  <div data-item-role="total-actions" className="invoice-line-total flex min-w-0 flex-wrap items-center justify-end gap-2 text-right">
                    <span className="min-w-0 break-words text-sm font-black">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(item.total)}</span>
                     <Button type="button" variant="ghost" size="icon" disabled={isInvoiceLocked} aria-label={`Eliminar línea ${idx + 1}`} className="size-6 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 rounded-md" onClick={() => {
                      const newItems = [...(localDoc.items || [])]; newItems.splice(idx, 1);
                      const calc = recalcTotals(newItems, localRates.dRate, localRates.tRate);
                      setLocalDoc({ ...localDoc, items: newItems, ...calc });
                    }}><Trash2 className="size-3" /></Button>
                  </div>
                  {lineIncome.enabled && (
                    <div className="col-span-full">
                      <InvoiceLineIncomeFields
                        incomeAccountId={item.incomeAccountId}
                        costCenterId={item.costCenterId}
                        options={lineIncome.options}
                        disabled={isInvoiceLocked}
                        onChange={(patch) => {
                          const newItems = [...(localDoc.items || [])];
                          newItems[idx] = { ...newItems[idx], ...patch };
                          setLocalDoc({ ...localDoc, items: newItems });
                          if (!isCreating) handleUpdate(localDoc!.id, { items: newItems });
                        }}
                      />
                    </div>
                  )}
                </div>
              ))}
              {(!localDoc.items || localDoc.items.length === 0) && (
                <div className="text-center py-6 text-xs text-muted-foreground/50 italic border border-dashed border-border/50 rounded-xl bg-muted/10">
                  No hay productos asignados. Haz clic en "{unifiedDesign ? 'Agregar productos y servicios' : 'Agregar Producto'}".
                </div>
              )}
            </div>
            {(normalizeExtraCharges(localDoc).length > 0 || localDoc.deliveryDescription || Number(localDoc.deliveryAmount || 0) > 0) && (
              <div className="mt-5 space-y-2 rounded-xl border border-border/50 bg-muted/10 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cargos adicionales</p>
                    <p className="text-[9px] text-muted-foreground/70">Se suman al total en la moneda de la factura.</p>
                  </div>
                  <span className="text-[10px] font-black text-muted-foreground">{localDoc.currency === 'USD' ? 'Dólares ($)' : 'Córdobas (C$)'}</span>
                </div>
                {normalizeExtraCharges(localDoc).map((charge, index) => (
                  <div key={charge.id} data-item-layout="extra-charge" className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-background/60 p-2">
                    <span className="w-full text-[9px] font-black uppercase tracking-widest text-muted-foreground sm:w-auto">Coste extra {index + 1}</span>
                    <Input value={charge.description} onChange={(event) => editExtraChargeDescription(index, event.target.value)} onBlur={persistExtraCharges} placeholder="Descripción" className="h-8 w-full min-w-0 text-xs sm:flex-1" disabled={isInvoiceLocked} />
                    <div className="flex w-full min-w-0 items-center gap-1 rounded-md border border-input bg-background px-2 sm:w-auto sm:min-w-[8.5rem]">
                      <span className="text-[10px] font-black text-muted-foreground">{localDoc.currency === 'USD' ? '$' : 'C$'}</span>
                      <Input type="number" min="0" step="0.01" value={charge.amount || ''} onChange={(event) => updateExtraCharges(normalizeExtraCharges(localDoc).map((item, itemIndex) => itemIndex === index ? { ...item, amount: Math.max(0, Number(event.target.value) || 0) } : item))} placeholder="Monto" className="h-8 border-0 px-0 text-right text-xs shadow-none focus-visible:ring-0" disabled={isInvoiceLocked} currencyPrecision />
                    </div>
                    {!isInvoiceLocked && <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar coste extra ${index + 1}`} className="size-7 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500" onClick={() => updateExtraCharges(normalizeExtraCharges(localDoc).filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="size-3.5" /></Button>}
                  </div>
                ))}
                {(localDoc.deliveryDescription || Number(localDoc.deliveryAmount || 0) > 0) && (
                  <div data-item-layout="delivery" className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-background/60 p-2">
                    <span className="w-full text-[9px] font-black uppercase tracking-widest text-muted-foreground sm:w-auto">Delivery</span>
                    <Input value={localDoc.deliveryDescription || ''} onChange={(event) => setLocalDoc({ ...localDoc, deliveryDescription: event.target.value })} onBlur={() => !isCreating && void handleUpdate(localDoc.id, { deliveryDescription: localDoc.deliveryDescription || null } as any)} placeholder="Descripción" className="h-8 w-full min-w-0 text-xs sm:flex-1" disabled={isInvoiceLocked} />
                    <div className="flex w-full min-w-0 items-center gap-1 rounded-md border border-input bg-background px-2 sm:w-auto sm:min-w-[8.5rem]">
                      <span className="text-[10px] font-black text-muted-foreground">{localDoc.currency === 'USD' ? '$' : 'C$'}</span>
                      <Input type="number" min="0" step="0.01" value={localDoc.deliveryAmount || ''} onChange={(event) => updateDelivery({ deliveryAmount: Math.max(0, Number(event.target.value) || 0) })} placeholder="Monto" className="h-8 border-0 px-0 text-right text-xs shadow-none focus-visible:ring-0" disabled={isInvoiceLocked} currencyPrecision />
                    </div>
                    {!isInvoiceLocked && <Button type="button" variant="ghost" size="icon" aria-label="Eliminar delivery" className="size-7 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500" onClick={() => updateDelivery({ deliveryDescription: null, deliveryAmount: 0 })}><Trash2 className="size-3.5" /></Button>}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-2xl border-border/50">
          <CardContent className="p-6">
            <p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Notas</p>
            <textarea disabled={isInvoiceLocked} value={localDoc?.notes || ''} onChange={(e) => setLocalDoc({ ...localDoc, notes: e.target.value })}
              className="w-full h-20 rounded-md border border-input bg-background px-3 py-2 text-sm resize-none" placeholder="Agregar notas..." />
          </CardContent>
        </Card>
      </div>
      {invoiceActionDialogs}
      </>
    );
  }

  // ─── TABLE VIEW ─────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div>
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title text-foreground" data-tour="sales-list-title">Control de Facturación</h2><SalesViewTutorial view="invoices" /></div>
      </div>
      <PendingTripCostsPanel onOpenInvoice={setEditingId} />
      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!summaryAvailable
          ? <SalesKpiCard title="Facturado Total" value="—" icon={FileText} color="text-primary" bg="bg-primary/10" />
          : displayMode === 'ORIGINAL'
          ? originalBilled.map((summary) => <SalesKpiCard key={`billed-${summary.currency}`} title={`Facturado Total (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} sub={countText(billedCount, 'factura', 'facturas')} icon={FileText} color="text-primary" bg="bg-primary/10" active={statusFilter === 'BILLED'} onClick={() => setStatusFilter(statusFilter === 'BILLED' ? 'ALL' : 'BILLED')} />)
          : <SalesKpiCard title={`Facturado Total (${displayCurrency}${valuationModeSuffix})`} value={formatExplicitAmount(totalBilledInDisplayCurrency, displayCurrency)} sub={countText(billedCount, 'factura', 'facturas')} icon={FileText} color="text-primary" bg="bg-primary/10" active={statusFilter === 'BILLED'} onClick={() => setStatusFilter(statusFilter === 'BILLED' ? 'ALL' : 'BILLED')} />}
        {!summaryAvailable ? <SalesKpiCard title="Por Cobrar" value="—" icon={TrendingUp} color="text-primary" bg="bg-primary/10" /> : displayMode === 'ORIGINAL'
           ? originalReceivable.map((summary) => <SalesKpiCard key={`receivable-${summary.currency}`} title={`Por Cobrar (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} sub={countText(receivableCount, 'pendiente de cobro', 'pendientes de cobro')} icon={TrendingUp} color="text-primary" bg="bg-primary/10" active={statusFilter === 'RECEIVABLE'} onClick={() => setStatusFilter(statusFilter === 'RECEIVABLE' ? 'ALL' : 'RECEIVABLE')} />)
           : <SalesKpiCard title={`Por Cobrar (${displayCurrency}${valuationModeSuffix})`} value={formatExplicitAmount(accountsReceivableInDisplayCurrency, displayCurrency)} sub={countText(receivableCount, 'pendiente de cobro', 'pendientes de cobro')} icon={TrendingUp} color="text-primary" bg="bg-primary/10" active={statusFilter === 'RECEIVABLE'} onClick={() => setStatusFilter(statusFilter === 'RECEIVABLE' ? 'ALL' : 'RECEIVABLE')} />}
         <SalesKpiCard title="A crédito" value={summaryAvailable ? summaryCreditCount.toLocaleString('es-NI') : '—'} sub="facturas a crédito con saldo" icon={AlertCircle} color="text-primary" bg="bg-primary/10" active={statusFilter === 'CREDIT'} onClick={() => setStatusFilter(statusFilter === 'CREDIT' ? 'ALL' : 'CREDIT')} />
        {!summaryAvailable ? <SalesKpiCard title="Cobrado" value="—" icon={CheckCircle2} color="text-primary" bg="bg-primary/10" /> : displayMode === 'ORIGINAL'
           ? originalPaid.map((summary) => <SalesKpiCard key={`paid-${summary.currency}`} title={`Cobrado (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} sub={countText(paidCount, 'pagada', 'pagadas')} icon={CheckCircle2} color="text-primary" bg="bg-primary/10" active={statusFilter === 'PAID'} onClick={() => setStatusFilter(statusFilter === 'PAID' ? 'ALL' : 'PAID')} />)
           : <SalesKpiCard title={`Cobrado (${displayCurrency}${valuationModeSuffix})`} value={formatExplicitAmount(paidInDisplayCurrency, displayCurrency)} sub={countText(paidCount, 'pagada', 'pagadas')} icon={CheckCircle2} color="text-primary" bg="bg-primary/10" active={statusFilter === 'PAID'} onClick={() => setStatusFilter(statusFilter === 'PAID' ? 'ALL' : 'PAID')} />}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          searchPlaceholder="Buscar factura, cliente o remisión..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="Facturas"
          moreOptions={<>
            {canPerform('SALES_INVOICES', 'create') && <DropdownMenuItem onSelect={() => setSalesImportOpen(true)}><Upload className="size-4" /> Importar Excel</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setExportDialogOpen(true)}><Download className="size-4" /> Exportar</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => { setReportDialogMounted(true); setReportDialogOpen(true); }}><FileText className="size-4" /> Reporte por cliente y ruta</DropdownMenuItem>
            <VoidInvoiceNumbersButton onSaved={() => onRefresh()} asMenuItem />
          </>}
          notificationAction={salesAlert && <PurchaseAlertsButton alert={salesAlert} sectionLabel="ventas" storageNamespace="erp-sales-alerts" onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          preferenceKey="sales.invoices"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: column.header }))}
          filterActive={statusFilter !== 'ALL' || Boolean(dateFrom || dateTo) || layoutMode !== 'table'}
          filters={<>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</span>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
                <SelectTrigger aria-label="Filtrar facturas por estado" className="h-10 w-full rounded-xl border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest"><SelectValue placeholder="Todos los estados" /></SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value="ALL">Todos los estados</SelectItem><SelectItem value="BILLED">Facturadas</SelectItem><SelectItem value="DRAFT">Borrador</SelectItem><SelectItem value="PENDING">Pendiente de cobro</SelectItem><SelectItem value="CASH_QUEUE">Enviada a caja</SelectItem><SelectItem value="PARTIAL">Pago parcial</SelectItem><SelectItem value="CREDIT">A crédito</SelectItem><SelectItem value="OVERDUE">A crédito · Atrasada</SelectItem><SelectItem value="PAID">Pagada</SelectItem><SelectItem value="PAID_CREDIT">Pagada · A crédito</SelectItem><SelectItem value="CANCELLATION_REQUESTED">Enviada a anulación</SelectItem><SelectItem value="VOIDED">Anulada</SelectItem><SelectItem value="CANCELLED">Cancelada (borrador)</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha de emisión</span>
              <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={onDateRangeChange || (() => undefined)} />
            </div>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vista</span>
              <ViewLayoutSelect preferenceKey="sales.invoices" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de facturas" className="w-full" />
            </label>
          </>}
          createAction={canPerform('SALES_INVOICES', 'create') && (
              <Button onClick={startNewInvoice} data-toolbar-role="primary" className="bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 shadow-xl shadow-primary/20 border border-primary/20">
                <Plus className="size-4" /> Nueva Factura
              </Button>
          )}
        />
        <EditableDataTable preferenceKey="sales.invoices"
          data={filteredData}
          pagination={pagination}
          showColumnVisibility={false}
          applySavedColumnVisibility
        columns={columns}
        showHorizontalControls
        actionsWidth="w-32"
        fitContent
          layoutMode={layoutMode}
          verticalScroll
          highlightedRowId={highlightedAlertId}
          showSelection={canPerform('SALES_INVOICES', 'cancel')}
          isRowSelectable={(invoice) => canPerform('SALES_INVOICES', 'cancel') && canBulkActionInvoice(invoice)}
          onRowUpdate={async (id, updates) => { await handleUpdate(id, updates); }}
          onRowClick={(row) => { void openInvoiceDetail(row); }}
          onBulkDelete={canPerform('SALES_INVOICES', 'cancel') ? async (ids) => {
            if (!canPerform('SALES_INVOICES', 'cancel')) return;
            const selectedRows = data.filter((invoice) => ids.includes(invoice.id) && canBulkActionInvoice(invoice));
            const draftRows = selectedRows.filter(isDraftInvoice);
            const invoiceRows = selectedRows.filter((invoice) => !isDraftInvoice(invoice) && isInvoiceCancellableFromList(invoice));
            const skippedCount = ids.length - draftRows.length - invoiceRows.length;
            if (!draftRows.length && !invoiceRows.length) {
              toast.error('No hay borradores o facturas elegibles para esta acción');
              return;
            }
            if (skippedCount > 0) {
              toast.info(`${skippedCount} factura${skippedCount === 1 ? '' : 's'} no elegible${skippedCount === 1 ? '' : 's'} se omitió${skippedCount === 1 ? '' : 'eron'}`);
            }
            setBulkInvoiceActionReason('');
            setBulkInvoiceActionReasonAttempted(false);
            setPendingBulkInvoiceActions({ draftIds: draftRows.map((invoice) => invoice.id), invoiceIds: invoiceRows.map((invoice) => invoice.id) });
          } : undefined}
          bulkAction="cancel"
          getBulkActionLabel={(ids) => {
            const selectedRows = data.filter((invoice) => ids.includes(invoice.id));
            const hasDrafts = selectedRows.some(isDraftInvoice);
            const hasInvoices = selectedRows.some((invoice) => !isDraftInvoice(invoice) && isInvoiceCancellableFromList(invoice));
            return hasDrafts && hasInvoices ? 'Cancelar / anular' : hasDrafts ? 'Cancelar' : 'Anular';
          }}
          getBulkConfirmationCopy={(ids) => {
            const selectedRows = data.filter((invoice) => ids.includes(invoice.id) && canBulkActionInvoice(invoice));
            const draftCount = selectedRows.filter(isDraftInvoice).length;
            const invoiceCount = selectedRows.filter((invoice) => !isDraftInvoice(invoice) && isInvoiceCancellableFromList(invoice)).length;
            if (draftCount > 0 && invoiceCount > 0) {
              return {
                title: directCancellation ? '¿Cancelar borradores y anular facturas?' : '¿Cancelar borradores y solicitar anulaciones?',
                description: directCancellation ? `Se cancelarán ${draftCount} borrador${draftCount === 1 ? '' : 'es'} y se anularán ${invoiceCount} factura${invoiceCount === 1 ? '' : 's'}.` : `Se cancelarán ${draftCount} borrador${draftCount === 1 ? '' : 'es'} y se enviarán ${invoiceCount} solicitud${invoiceCount === 1 ? '' : 'es'} para anular facturas emitidas.`,
                confirmLabel: 'Continuar',
              };
            }
            if (draftCount > 0) {
              return {
                title: `¿Cancelar ${draftCount} borrador${draftCount === 1 ? '' : 'es'}?`,
                description: 'Los borradores se cancelarán directamente y su registro se conservará. Esta acción no se puede deshacer.',
                confirmLabel: `Sí, cancelar ${draftCount} borrador${draftCount === 1 ? '' : 'es'}`,
              };
            }
            return {
              title: `¿${directCancellation ? 'Anular' : 'Solicitar la anulación de'} ${invoiceCount} factura${invoiceCount === 1 ? '' : 's'}?`,
              description: directCancellation ? 'Se anularán ahora: la mercadería vuelve al inventario y los cobros salen de la caja.' : 'Las facturas emitidas no se anularán ahora. Se enviará una solicitud a Contabilidad para revisión y aprobación.',
              confirmLabel: directCancellation ? 'Anular' : invoiceCount === 1 ? 'Enviar solicitud' : 'Enviar solicitudes',
            };
          }}
          isLoading={loading}
          bulkActions={canPerform('SALES_INVOICES', 'cancel') ? () => null : undefined}
          actions={(row) => (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 pr-1 xl:min-w-max xl:flex-nowrap">
              <WhatsAppActionButton
                phone={resolveCustomerPhone(row.customerId, row.customer, customers, row.customCustomerPhone)}
                documentLabel="factura"
                onSend={() => handleWhatsApp(row)}
              />
              {canPerform('SALES_INVOICES', 'create') && ['CANCELLED', 'VOIDED'].includes(String(row.status).toUpperCase()) && <SalesActionTooltip label="Refacturar (copia sin número)"><Button type="button" aria-label={`Refacturar ${row.number || `factura sin número · ${row.id.slice(0, 8)}`}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-primary hover:bg-primary/10" onClick={(event) => { event.stopPropagation(); void duplicateInvoice(row); }}><Copy className="size-4" /></Button></SalesActionTooltip>}
              {canPerform('SALES_INVOICES', 'cancel') && isDraftInvoice(row) && <SalesActionTooltip label="Cancelar factura en borrador"><Button type="button" aria-label={`Cancelar factura en borrador ${row.number || `sin número · ${row.id.slice(0, 8)}`}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors" onClick={() => { setPendingDraftCancelInvoiceId(row.id); setDraftCancelReason(''); setDraftCancelReasonAttempted(false); }}><Ban className="size-4" /></Button></SalesActionTooltip>}
              {canPerform('SALES_INVOICES', 'cancel') && isInvoiceCancellableFromList(row) && (
              <SalesActionTooltip label="Anular factura"><Button type="button" aria-label={`Solicitar anulación de ${row.number || `factura sin número · ${row.id.slice(0, 8)}`}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-rose-500 hover:bg-rose-500/10 transition-colors" onClick={() => { setPendingCancelIds([row.id]); setCancelReason(''); setCancelReasonAttempted(false); }}>
                  <Ban className="size-4" />
                </Button></SalesActionTooltip>
              )}
              <SalesActionTooltip label="Abrir factura"><Button type="button" aria-label={`Ver factura ${row.number || `sin número · ${row.id.slice(0, 8)}`}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors" onClick={(event) => { event.preventDefault(); event.stopPropagation(); void openInvoiceDetail(row); }}>
                <Eye className="size-4" />
              </Button></SalesActionTooltip>
            </div>
          )}
        />
      </div>

      <Dialog open={exportDialogOpen} onOpenChange={(open) => { if (!exportingInvoices) setExportDialogOpen(open); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Exportar facturas</DialogTitle>
            <DialogDescription>Se exportan las facturas según la búsqueda y los filtros aplicados. Elige el formato.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <Button type="button" variant="outline" className="h-20 flex-col gap-2" disabled={exportingInvoices} onClick={() => void handleExportInvoices('pdf')}><FileText className="size-5" /> PDF</Button>
            <Button type="button" variant="outline" className="h-20 flex-col gap-2" disabled={exportingInvoices} onClick={() => void handleExportInvoices('excel')}><FileSpreadsheet className="size-5" /> Excel</Button>
          </div>
          {exportingInvoices && <p className="text-center text-xs font-bold text-muted-foreground">Generando archivo…</p>}
        </DialogContent>
      </Dialog>
      {reportDialogMounted && <InvoiceReportDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        initialDateFrom={dateFrom}
        initialDateTo={dateTo}
        branchId={selectedBranchId}
        matchesStatus={matchesInvoiceStatus}
        statusLabel={invoiceStatusLabel}
        balanceOf={getInvoiceBalance}
      />}
      <SalesImportWizard
        open={salesImportOpen}
        onOpenChange={setSalesImportOpen}
        kind="INVOICE"
        tenantId={user?.clientTenantId || user?.tenantId || ''}
        isSidebarCollapsed={isSidebarCollapsed}
        onFinished={() => { void onRefresh?.(); }}
      />

      <ConfirmDialog
        open={numberGate !== null}
        onOpenChange={(open) => { if (!open && !numberGateLoading) setNumberGate(null); }}
        title="Confirmar el número de la factura"
        description="La factura recibirá este consecutivo al cambiar de estado. Se valida de nuevo que siga libre al asignarlo."
        confirmLabel="Confirmar y continuar"
        loading={numberGateLoading}
        disabled={Boolean(numberGate?.editable && numberGateValue.trim().toUpperCase() !== numberGate.suggested && !gateAvailability.data?.available)}
        onConfirm={async () => {
          if (!numberGate) return false;
          const value = numberGateValue.trim().toUpperCase();
          if (!value) return false;
          setNumberGateLoading(true);
          try {
            // Solo se reserva si se escribió uno distinto al propuesto; si no, se asigna el siguiente automático.
            if (numberGate.editable && value !== numberGate.suggested) {
              if (!gateAvailability.data?.available) return false;
              await invoicesService.reserveNumber(numberGate.invoice.id, { number: value });
            }
            const { run } = numberGate;
            setNumberGate(null);
            run();
            return true;
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'No se pudo reservar el número.');
            return false;
          } finally {
            setNumberGateLoading(false);
          }
        }}
      >
        {numberGate?.editable
          ? <div className="space-y-2"><Input value={numberGateValue} maxLength={30} disabled={numberGateLoading} aria-label="Número de la factura" className="h-10 font-mono font-bold uppercase" onChange={(event) => setNumberGateValue(event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))} /><NumberAvailabilityFeedback check={gateAvailability} /></div>
          : <p className="rounded-md border border-border/60 bg-muted/20 px-3 py-2 font-mono text-base font-bold">{numberGate?.suggested}</p>}
      </ConfirmDialog>

      <InvoiceDetailSheet
        key={detailInvoice?.id || 'invoice-detail'}
        invoice={detailInvoice}
        sourceBadge={getSalesInvoiceOriginBadge(detailInvoice)}
        open={Boolean(detailInvoice)}
        onClose={() => setDetailInvoice(null)}
        onOpenInvoice={(invoice) => { setDetailInvoice(null); setEditingId(invoice.id); }}
        onDownloadPdf={(invoice, format) => { void handleDownloadInvoicePdf(invoice, format); }}
        onDownloadPayment={(payment, invoice, format, remainingOverride) => { void handleDownloadPaymentVoucher(payment, invoice, format, remainingOverride); }}
        canExport={canPerform('SALES_INVOICES', 'export')}
        getPaymentRemaining={getHistoricalPaymentRemaining}
        getBalance={getInvoiceBalance}
        formatAmount={formatInvoiceAmount}
        formatDate={formatDateSafe}
        formatDateTime={formatDateTimeSafe}
        extraActions={detailInvoice ? <>
          {canPerform('SALES_INVOICES', 'export') && String(detailInvoice.status).toUpperCase() !== 'DRAFT' && <DinicoFormButton kind="invoice" autoOpen={autoPrintInvoiceId === detailInvoice.id} resolveNumber={(!detailInvoice.number || String(detailInvoice.number).startsWith('PEND-')) ? async () => {
            const result = await invoicesService.assignNumber(detailInvoice.id);
            setDetailInvoice({ ...detailInvoice, number: result.number });
            toast.success(`Factura ${result.number}`);
            void onRefresh();
            return result.number;
          } : undefined} data={invoiceFormData(detailInvoice, detailInvoice.customCustomerName || detailInvoice.customer?.name || customers.find((customer) => customer.id === detailInvoice.customerId)?.name || '')} onPrinted={() => { if (!detailInvoice.printedAt) void api.post(`/sales/invoices/${detailInvoice.id}/mark-printed`, {}).then(() => onRefresh()).catch(() => undefined); }} />}
          {canPerform('SALES_INVOICES', 'export') && String(detailInvoice.status).toUpperCase() !== 'DRAFT' && <DebitNoteButton invoice={detailInvoice as any} customer={{ ...(customers.find((customer) => customer.id === detailInvoice.customerId) || {}), ...(detailInvoice.customer || {}), name: detailInvoice.customCustomerName || detailInvoice.customer?.name || customers.find((customer) => customer.id === detailInvoice.customerId)?.name || '' } as any} />}
          <WhatsAppActionButton
            phone={resolveCustomerPhone(detailInvoice.customerId, detailInvoice.customer, customers, detailInvoice.customCustomerPhone)}
            documentLabel="factura"
            onSend={() => handleWhatsApp(detailInvoice)}
            showLabel
          />
          {canSendInvoiceToCash(detailInvoice) && <SalesActionTooltip label={hasOpenCash ? 'Enviar factura a Caja' : 'No hay una caja abierta en esta sucursal'}><Button type="button" variant="outline" aria-label="Enviar factura a Caja" className={cn('rounded-xl border-emerald-500/30 text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400', (!hasOpenCash || cashAvailabilityQuery.isLoading) && 'cursor-not-allowed opacity-50')} disabled={sendToCashLoadingId === detailInvoice.id || !hasOpenCash || cashAvailabilityQuery.isLoading} onClick={() => void handleSendInvoiceToCash(detailInvoice)}><Inbox className="mr-2 size-4" />Caja</Button></SalesActionTooltip>}
          {canPerform('SALES_INVOICES', 'sendToCredit') && (String(detailInvoice.status).toUpperCase() !== 'DRAFT' || canPerform('SALES_INVOICES', 'submit')) && !['PAID', 'CANCELLED', 'VOIDED', 'CREDIT'].includes(String(detailInvoice.status).toUpperCase()) && !detailInvoice.creditNotes?.some((credit) => ['ACTIVE', 'ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status).toUpperCase())) && getInvoiceActionBalance(detailInvoice) > 0.01 && <SalesActionTooltip label="Enviar factura a crédito"><Button type="button" variant="outline" aria-label="A crédito" className={cn('rounded-xl border-primary/30 text-primary hover:bg-primary/10', !canRaiseCredit && !invoiceFitsAvailableCredit(detailInvoice) && 'cursor-not-allowed text-muted-foreground opacity-60')} disabled={!canRaiseCredit && !invoiceFitsAvailableCredit(detailInvoice)} onClick={() => void askNumberThen(detailInvoice, () => openInvoiceCredit(detailInvoice))}><Send className="mr-2 size-4" />A crédito</Button></SalesActionTooltip>}
          {canPerform('SALES_INVOICES', 'pay') && (String(detailInvoice.status).toUpperCase() !== 'DRAFT' || canPerform('SALES_INVOICES', 'submit')) && !['PAID', 'CANCELLED', 'VOIDED'].includes(String(detailInvoice.status).toUpperCase()) && getInvoicePaymentBalance(detailInvoice, getInvoiceBalance(detailInvoice)) > 0 && <Button type="button" variant="outline" aria-label="Registrar pago" className="rounded-xl border-primary/30 text-primary hover:bg-primary/10" disabled={paymentLoading && paymentInvoice?.id === detailInvoice.id} onClick={() => void askNumberThen(detailInvoice, () => openInvoicePayment(detailInvoice))}><CreditCard className="mr-2 size-4" />Pagar</Button>}
          {(canPerform('SALES_INVOICES', 'createPaymentLink') || canPerform('SALES_INVOICES', 'reconcilePaymentLink') || canPerform('SALES_INVOICES', 'cancelPaymentLink')) && !['PAID', 'CANCELLED', 'VOIDED'].includes(String(detailInvoice.status).toUpperCase()) && getInvoiceBalance(detailInvoice) > 0.01 && <Button type="button" variant="outline" aria-label="Links de pago" className="rounded-xl border-primary/30 text-primary hover:bg-primary/10" onClick={() => setPaylinkInvoice(detailInvoice)}><Link2 className="mr-2 size-4" />Links</Button>}
          {(canPerform('SALES_INVOICES', 'createAppToAppPayment') || canPerform('SALES_INVOICES', 'reconcileAppToAppPayment')) && !['PAID', 'CANCELLED', 'VOIDED'].includes(String(detailInvoice.status).toUpperCase()) && getInvoiceBalance(detailInvoice) > 0.01 && <Button type="button" variant="outline" aria-label="Cobros con Poket" className="rounded-xl border-primary/30 text-primary hover:bg-primary/10" onClick={() => setPoketAppInvoice(detailInvoice)}><Smartphone className="mr-2 size-4" />Poket</Button>}
              {canPerform('SALES_INVOICES', 'create') && ['CANCELLED', 'VOIDED'].includes(String(detailInvoice.status).toUpperCase()) && <Button type="button" variant="outline" className="rounded-xl" onClick={() => void duplicateInvoice(detailInvoice)}><Copy className="mr-2 size-4" />Refacturar</Button>}
              {String(detailInvoice.status).toUpperCase() === 'DRAFT' && canPerform('SALES_INVOICES', 'submit') && <Button type="button" variant="outline" className="rounded-xl" onClick={() => void askNumberThen(detailInvoice, async () => {
                const invoiceLabel = detailInvoice.number || 'La factura';
                const toastId = toast.loading(`Dejando ${invoiceLabel} pendiente de cobro...`);
                try {
                  await invoicesService.submit(detailInvoice.id);
                  toast.success(`${invoiceLabel} quedó pendiente de cobro`, { id: toastId });
                  setDetailInvoice(null);
                  void onRefresh?.();
                } catch (error: any) {
                  toast.error(error?.response?.data?.message || error?.message || 'No se pudo pasar a pendiente', { id: toastId });
                }
              })}>Pasar a pendiente de cobro</Button>}
              <EditInvoiceDatesButton invoice={detailInvoice} onSaved={() => { setDetailInvoice(null); void onRefresh(); }} />
              {detailNeedsNumber && <>
                <p className="w-full text-xs text-muted-foreground">Sin número asignado{detailSuggestedNumber ? <>: le tocaría <strong className="font-mono text-foreground">{detailSuggestedNumber}</strong></> : ''}. Lo recibirá al cambiar de estado, registrar un pago o pasar a crédito{numberOnPrint ? ' o al imprimirse' : ''}{typeInvoiceNumber ? '. Puedes reservar otro número' : ''}.</p>
                {typeInvoiceNumber && <EditInvoiceNumberButton invoiceId={detailInvoice.id} number={detailInvoice.number || ''} suggestedNumber={detailSuggestedNumber} onSaved={() => undefined} />}
              </>}
              {detailInvoice.number && !String(detailInvoice.number).startsWith('PEND-') && !['CANCELLED', 'CANCELED', 'VOIDED', 'ANNULLED'].includes(String(detailInvoice.status).toUpperCase())
                && !/-ANUL\d*$/i.test(detailInvoice.number) && <EditInvoiceNumberButton invoiceId={detailInvoice.id} number={detailInvoice.number} onSaved={() => { setDetailInvoice(null); void onRefresh(); }} />}
              {canPerform('SALES_INVOICES', 'cancel') && isInvoiceCancellableFromList(detailInvoice) && <SalesActionTooltip label="Solicitar anulación a Contabilidad"><Button type="button" variant="outline" aria-label="Solicitar anulación" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" onClick={() => { setDetailInvoice(null); setPendingCancelIds([detailInvoice.id]); setCancelReason(''); setCancelReasonAttempted(false); }}><Ban className="mr-2 size-4" />Anular</Button></SalesActionTooltip>}
          {canPerform('SALES_INVOICES', 'cancel') && String(detailInvoice.status).toUpperCase() === 'DRAFT' && <Button type="button" variant="outline" aria-label="Cancelar factura en borrador" className="rounded-xl border-destructive/30 text-destructive hover:bg-destructive/10" onClick={() => { setDetailInvoice(null); setPendingDraftCancelInvoiceId(detailInvoice.id); setDraftCancelReason(''); setDraftCancelReasonAttempted(false); }}><Ban className="mr-2 size-4" />Cancelar</Button>}
        </> : undefined}
      />

      <PoketPayLinkDialog
        invoice={paylinkInvoice}
        open={Boolean(paylinkInvoice)}
        onOpenChange={(open) => { if (!open) setPaylinkInvoice(null); }}
        onRefresh={() => { void onRefresh?.(); if (paylinkInvoice) void openInvoiceDetail(paylinkInvoice); }}
      />

      <PoketAppToAppDialog
        invoice={poketAppInvoice}
        open={Boolean(poketAppInvoice)}
        onOpenChange={(open) => { if (!open) setPoketAppInvoice(null); }}
        onRefresh={() => { void onRefresh?.(); if (poketAppInvoice) void openInvoiceDetail(poketAppInvoice); }}
      />

      <ConfirmDialog
        open={pendingBulkInvoiceActions !== null}
        onOpenChange={(open) => {
          if (!open && !bulkInvoiceActionLoading) {
            setPendingBulkInvoiceActions(null);
            setBulkInvoiceActionReason('');
            setBulkInvoiceActionReasonAttempted(false);
          }
        }}
        title={pendingBulkInvoiceActions?.draftIds.length && pendingBulkInvoiceActions.invoiceIds.length
          ? (directCancellation ? '¿Cancelar borradores y anular facturas?' : '¿Cancelar borradores y solicitar anulaciones?')
          : pendingBulkInvoiceActions?.draftIds.length
            ? `¿Cancelar ${pendingBulkInvoiceActions.draftIds.length} borrador${pendingBulkInvoiceActions.draftIds.length === 1 ? '' : 'es'}?`
            : `¿${directCancellation ? 'Anular' : 'Solicitar la anulación de'} ${pendingBulkInvoiceActions?.invoiceIds.length ?? 0} factura${pendingBulkInvoiceActions?.invoiceIds.length === 1 ? '' : 's'}?`}
        description={pendingBulkInvoiceActions?.draftIds.length && pendingBulkInvoiceActions.invoiceIds.length
          ? `Se cancelarán ${pendingBulkInvoiceActions.draftIds.length} borrador${pendingBulkInvoiceActions.draftIds.length === 1 ? '' : 'es'} directamente y ${directCancellation ? `se anularán ${pendingBulkInvoiceActions.invoiceIds.length} factura${pendingBulkInvoiceActions.invoiceIds.length === 1 ? '' : 's'}` : `se enviarán ${pendingBulkInvoiceActions.invoiceIds.length} solicitud${pendingBulkInvoiceActions.invoiceIds.length === 1 ? '' : 'es'} de anulación a Contabilidad`}.`
          : pendingBulkInvoiceActions?.draftIds.length
            ? 'Los borradores se cancelarán directamente y su registro se conservará.'
            : directCancellation ? 'Se anularán ahora: la mercadería vuelve al inventario y los cobros salen de la caja.' : 'Las facturas emitidas no se anularán ahora. Se enviarán solicitudes a Contabilidad para revisión y aprobación.'}
        confirmLabel={pendingBulkInvoiceActions?.draftIds.length && pendingBulkInvoiceActions.invoiceIds.length
          ? 'Confirmar acciones'
          : pendingBulkInvoiceActions?.draftIds.length
            ? `Sí, cancelar ${pendingBulkInvoiceActions.draftIds.length} borrador${pendingBulkInvoiceActions.draftIds.length === 1 ? '' : 'es'}`
            : directCancellation ? 'Anular' : pendingBulkInvoiceActions?.invoiceIds.length === 1 ? 'Enviar solicitud' : 'Enviar solicitudes'}
        variant="destructive"
        loading={bulkInvoiceActionLoading}
        onConfirm={async () => {
          if (!canPerform('SALES_INVOICES', 'cancel') || !pendingBulkInvoiceActions) return false;
          if (!bulkInvoiceActionReason.trim()) { setBulkInvoiceActionReasonAttempted(true); return false; }
          const { draftIds, invoiceIds } = pendingBulkInvoiceActions;
          const toastId = toast.loading('Procesando las facturas seleccionadas...');
          setBulkInvoiceActionLoading(true);
          try {
            await Promise.all([
              ...draftIds.map((id) => invoicesService.cancelDraft(id, bulkInvoiceActionReason.trim(), globalThis.crypto?.randomUUID?.())),
              ...invoiceIds.map((id) => invoicesService.requestCancellation(id, bulkInvoiceActionReason.trim(), globalThis.crypto?.randomUUID?.(), bulkReleaseNumber, cancelRelatedPayments)),
            ]);
            const resultMessages = [
              draftIds.length ? `${draftIds.length} borrador${draftIds.length === 1 ? '' : 'es'} cancelado${draftIds.length === 1 ? '' : 's'}` : '',
              invoiceIds.length ? (directCancellation ? `${invoiceIds.length} factura${invoiceIds.length === 1 ? '' : 's'} anulada${invoiceIds.length === 1 ? '' : 's'}` : `${invoiceIds.length} solicitud${invoiceIds.length === 1 ? '' : 'es'} de anulación enviada${invoiceIds.length === 1 ? '' : 's'} a Contabilidad`) : '',
            ].filter(Boolean);
            toast.success(resultMessages.join(' · '), { id: toastId });
            setPendingBulkInvoiceActions(null);
            setEditingId(null);
            setIsCreating(false);
            setLocalDoc(null);
            await onRefresh?.();
            return true;
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'No se pudieron procesar las facturas seleccionadas', { id: toastId });
            return false;
          } finally {
            setBulkInvoiceActionLoading(false);
            setPendingBulkInvoiceActions(null);
            setBulkInvoiceActionReason('');
            setBulkInvoiceActionReasonAttempted(false);
            setBulkReleaseNumber(false);
            setCancelRelatedPayments(true);
          }
        }}
      >
        <RequiredReasonField id="invoice-bulk-action-reason" label="Motivo de cancelación o anulación" value={bulkInvoiceActionReason} onChange={setBulkInvoiceActionReason} attempted={bulkInvoiceActionReasonAttempted} disabled={bulkInvoiceActionLoading} placeholder="Ej.: cliente desistió, captura duplicada o error en datos fiscales…" />
        {Boolean(pendingBulkInvoiceActions?.invoiceIds.length) && <label htmlFor="bulk-release-number" className="mt-3 flex cursor-pointer items-center justify-start gap-2 text-left text-sm"><input id="bulk-release-number" type="checkbox" className="mt-0.5 size-4 shrink-0" checked={bulkReleaseNumber} disabled={bulkInvoiceActionLoading} onChange={(event) => setBulkReleaseNumber(event.target.checked)} /><span className="font-medium">Liberar número</span></label>}
        {hasLinkedPayments(pendingBulkInvoiceActions?.invoiceIds) && relatedPaymentsCheckbox('bulk-cancel-payments', bulkInvoiceActionLoading)}
      </ConfirmDialog>

      <ConfirmDialog
        open={pendingCancelIds !== null}
        onOpenChange={(open) => { if (!open && !cancelLoading) { setPendingCancelIds(null); setCancelReason(''); setCancelReasonAttempted(false); setCancelRelatedPayments(true); } }}
        title={pendingCancelIds?.length === 1 ? '¿Solicitar anulación?' : `¿Solicitar anulación de ${pendingCancelIds?.length ?? ''} facturas?`}
        description={directCancellation ? 'Se anulará ahora: la mercadería vuelve al inventario y los cobros salen de la caja.' : 'La factura no se anulará ahora. Se enviará una solicitud a Contabilidad para revisión y aprobación.'}
        confirmLabel={directCancellation ? 'Anular' : pendingCancelIds?.length === 1 ? 'Enviar solicitud' : 'Enviar solicitudes'}
        variant="destructive"
        loading={cancelLoading}
        onConfirm={async () => {
          if (!canPerform('SALES_INVOICES', 'cancel') || !pendingCancelIds?.length) return false;
          if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
          const ids = pendingCancelIds;
          const cancelToastId = toast.loading(directCancellation ? 'Anulando...' : ids.length === 1 ? 'Enviando solicitud a Contabilidad...' : `Enviando ${ids.length} solicitudes a Contabilidad...`);
          try {
            setCancelLoading(true);
            await Promise.all(ids.map((id) => invoicesService.requestCancellation(id, cancelReason.trim(), undefined, cancelReleaseNumber, cancelRelatedPayments)));
            toast.success(directCancellation ? (ids.length === 1 ? 'Factura anulada' : 'Facturas anuladas') : ids.length === 1 ? 'Solicitud enviada a Contabilidad' : 'Solicitudes enviadas a Contabilidad', { id: cancelToastId });
            setEditingId(null);
            setIsCreating(false);
            onRefresh();
            return true;
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'No se pudo enviar la solicitud de anulación', { id: cancelToastId });
            return false;
          } finally {
            setCancelLoading(false);
            setPendingCancelIds(null);
            setCancelReason('');
            setCancelReasonAttempted(false);
            setCancelReleaseNumber(false);
            setCancelRelatedPayments(true);
          }
        }}
      >
        <RequiredReasonField id="invoice-cancellation-request-reason" label="Motivo de anulación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} placeholder="Ej.: cliente solicitó la anulación, error en datos fiscales…" />
        <label htmlFor="cancel-release-number" className="mt-3 flex cursor-pointer items-center justify-start gap-2 text-left text-sm"><input id="cancel-release-number" type="checkbox" className="mt-0.5 size-4 shrink-0" checked={cancelReleaseNumber} disabled={cancelLoading} onChange={(event) => setCancelReleaseNumber(event.target.checked)} /><span className="font-medium">Liberar número</span></label>
        {hasLinkedPayments(pendingCancelIds) && relatedPaymentsCheckbox('cancel-related-payments', cancelLoading)}
      </ConfirmDialog>

      <ConfirmDialog
        open={pendingDraftCancelInvoiceId !== null}
        onOpenChange={(open) => {
          if (!open && !draftCancelLoading) {
            setPendingDraftCancelInvoiceId(null);
            setDraftCancelReason('');
            setDraftCancelReasonAttempted(false);
          }
        }}
        title="¿Cancelar factura en borrador?"
        description="La factura quedará cancelada y su registro se conservará. Las facturas emitidas se envían a Contabilidad para solicitar su anulación."
        confirmLabel="Cancelar factura"
        variant="destructive"
        loading={draftCancelLoading}
        onConfirm={async () => {
          if (!pendingDraftCancelInvoiceId || !canPerform('SALES_INVOICES', 'cancel')) return false;
          if (!draftCancelReason.trim()) { setDraftCancelReasonAttempted(true); return false; }
          const cancelToastId = toast.loading('Cancelando factura en borrador...');
          setDraftCancelLoading(true);
          try {
            await invoicesService.cancelDraft(pendingDraftCancelInvoiceId, draftCancelReason.trim(), globalThis.crypto?.randomUUID?.());
            toast.success('Factura en borrador cancelada', { id: cancelToastId });
            setPendingDraftCancelInvoiceId(null);
            setDetailInvoice(null);
            setEditingId(null);
            setIsCreating(false);
            setLocalDoc(null);
            await onRefresh?.();
            return true;
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'No se pudo cancelar la factura', { id: cancelToastId });
            return false;
          } finally {
            setDraftCancelLoading(false);
          }
        }}
      >
        <RequiredReasonField id="invoice-draft-cancellation-reason" label="Motivo de cancelación" value={draftCancelReason} onChange={setDraftCancelReason} attempted={draftCancelReasonAttempted} disabled={draftCancelLoading} placeholder="Ej.: cliente desistió, captura duplicada…" />
      </ConfirmDialog>



      {invoiceActionDialogs}

      <Dialog open={Boolean(paymentVoucher)} onOpenChange={(open) => { if (!open) setPaymentVoucher(null); }}>
        <DialogContent className="h-[min(90dvh,54rem)] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-2xl gap-0 overflow-hidden rounded-3xl !p-0">
          <DialogHeader className="min-w-0 shrink-0 border-b border-border/60 px-4 pb-4 pt-5 sm:px-6 sm:pt-6">
            <DialogTitle className="flex items-center gap-2 nh-module-title">
              <CheckCircle2 className="size-5 text-primary" />
              {(paymentVoucher?.payment.creditNoteId || paymentVoucher?.payment.creditNote) && paymentVoucher.remaining <= 0.01
                ? 'Crédito cancelado'
                : paymentVoucher?.remaining && paymentVoucher.remaining > 0.01 ? 'Pago parcial registrado' : 'Pago registrado'}
            </DialogTitle>
            <DialogDescription>
              Revisa el resultado del cobro, imprime el ticket ahora o descarga el voucher.
            </DialogDescription>
          </DialogHeader>
          {paymentVoucher && (() => {
            const paymentRows = paymentVoucher.payment.payments?.length ? paymentVoucher.payment.payments : [paymentVoucher.payment];
            const invoiceCurrency = paymentVoucher.invoice.currency || baseCurrency;
            const isPartial = paymentVoucher.remaining > 0.01;
            const invoiceTotal = Number(paymentVoucher.invoice.total || 0);
            const accumulatedPaid = Math.min(invoiceTotal, Math.max(0, invoiceTotal - paymentVoucher.remaining));
            const extraCharges = getSalesAdditionalCharges(paymentVoucher.invoice).filter((charge) => charge.amount > 0.001);
            const hasFinancialBreakdown = Number(paymentVoucher.invoice.subtotal || 0) > 0.001
              || Number(paymentVoucher.invoice.discountAmount || 0) > 0.001
              || Number(paymentVoucher.invoice.taxAmount || 0) > 0.001
              || extraCharges.length > 0;
            const isCreditSettlement = Boolean(paymentVoucher.payment.creditNoteId || paymentVoucher.payment.creditNote) && !isPartial;
            return (
              <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    {paymentVoucher.payment.number || 'Pago registrado'} · {paymentVoucher.invoice.number}
                  </p>
                  <p className="mt-1 text-2xl font-black text-primary">
                    {isCreditSettlement ? 'Crédito cancelado' : isPartial ? 'Abono aplicado' : 'Pago completo'}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Cliente: {paymentVoucher.invoice.customer?.name || paymentVoucher.payment.customer?.name || 'Cliente'}
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-border/50 bg-background/60 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Monto total</p>
                    <p className="mt-1 text-lg font-black">{formatInvoiceAmount(invoiceTotal, invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</p>
                  </div>
                  <div className="rounded-xl border border-border/50 bg-background/60 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Abonado</p>
                    <p className="mt-1 text-lg font-black">{formatInvoiceAmount(accumulatedPaid, invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</p>
                  </div>
                  <div className={cn('rounded-xl border p-3', isPartial ? 'border-primary/25 bg-primary/5' : 'border-emerald-500/20 bg-emerald-500/5')}>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Saldo pendiente</p>
                    <p className={cn('mt-1 text-lg font-black', isPartial ? 'text-primary' : 'text-emerald-600')}>
                      {formatInvoiceAmount(paymentVoucher.remaining, invoiceCurrency, paymentVoucher.invoice.exchangeRate)}
                    </p>
                  </div>
                </div>
                {paymentVoucher.change > 0.01 && (
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Cambio / vuelto entregado</p>
                    <p className="mt-1 text-lg font-black text-emerald-600 dark:text-emerald-400">{formatInvoiceAmount(paymentVoucher.change, invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</p>
                  </div>
                )}
                {hasFinancialBreakdown && (
                  <div className="rounded-2xl border border-border/50 bg-muted/10 p-4">
                    <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Resumen del documento</p>
                    <div className="space-y-2 text-xs">
                      {Number(paymentVoucher.invoice.subtotal || 0) > 0.001 && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Subtotal</span><span className="font-bold tabular-nums">{formatInvoiceAmount(Number(paymentVoucher.invoice.subtotal || 0), invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</span></div>}
                      {Number(paymentVoucher.invoice.discountAmount || 0) > 0.001 && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Descuento</span><span className="font-bold tabular-nums text-rose-500">- {formatInvoiceAmount(Number(paymentVoucher.invoice.discountAmount || 0), invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</span></div>}
                      {Number(paymentVoucher.invoice.taxAmount || 0) > 0.001 && <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">IVA</span><span className="font-bold tabular-nums">{formatInvoiceAmount(Number(paymentVoucher.invoice.taxAmount || 0), invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</span></div>}
                      {extraCharges.map((charge) => <div key={charge.id} className="flex items-center justify-between gap-3"><span className="min-w-0 truncate text-muted-foreground">{charge.description || 'Coste extra'}</span><span className="shrink-0 font-bold tabular-nums">{formatInvoiceAmount(charge.amount, invoiceCurrency, paymentVoucher.invoice.exchangeRate)}</span></div>)}
                    </div>
                  </div>
                )}
                <div className="rounded-2xl border border-border/60 bg-muted/10 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Formas de pago</p>
                    <span className="text-[10px] font-black uppercase tracking-widest text-primary">{isCreditSettlement ? 'Cancelado' : isPartial ? 'Abono' : 'Liquidado'}</span>
                  </div>
                  <div className="space-y-2">
                    {paymentRows.map((row, index) => (
                      <div key={`${row.id || row.method}-${index}`} className="rounded-xl border border-border/50 bg-background/70 px-3 py-2">
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="font-bold">{paymentMethodLabel(String(row.method || '').toUpperCase())}</span>
                          <span className="font-black tabular-nums">{formatInvoiceAmount(Number(row.amount || 0), row.currency, row.exchangeRate)}</span>
                        </div>
                        <p className="mt-1 text-[10px] text-muted-foreground">
                          Moneda: {row.currency || paymentVoucher.payment.currency}
                          {row.reference ? ` · Referencia: ${row.reference}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}
          <DialogFooter className="!flex-col shrink-0 gap-2 border-t border-border/70 bg-background px-4 py-3 sm:!flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:!space-x-0 sm:px-6 sm:py-4">
            <div className="flex w-full min-w-0 items-end justify-between gap-3 sm:w-auto sm:justify-start">
              <div className="w-24 shrink-0 space-y-1.5">
                <Label htmlFor="invoice-ticket-copies" className="text-xs">Copias</Label>
                <Input id="invoice-ticket-copies" aria-label="Cantidad de tickets a imprimir" type="number" min="1" max="99" step="1" showStepper inputMode="numeric" value={ticketCopies} onChange={(event) => setTicketCopies(event.target.value)} className="h-9" />
              </div>
              <Button type="button" variant="outline" onClick={() => setPaymentVoucher(null)} className="shrink-0">Cerrar</Button>
            </div>
            {ticketBluetoothError && <p role="alert" className="flex w-full items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{ticketBluetoothError}</p>}
            {paymentVoucher && <div className="flex w-full min-w-0 flex-wrap items-center justify-start gap-2 sm:ml-auto sm:w-auto sm:justify-end">
              <DinicoFormButton kind="receipt" data={receiptFormData({ ...paymentVoucher.payment, invoice: paymentVoucher.payment.invoice || paymentVoucher.invoice } as PaymentReceived, paymentVoucher.invoice.customCustomerName || paymentVoucher.payment.customer?.name || paymentVoucher.invoice.customer?.name || '', baseCurrency, ((paymentVoucher.invoice as any).payments || []).map((row: PaymentReceived) => ({ ...row, invoiceId: paymentVoucher.invoice.id })))} />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" disabled={ticketBluetoothPrinting} className="gap-2 font-black">
                    <Printer className="size-4" />{ticketBluetoothPrinting ? 'Buscando…' : 'Imprimir'}<ChevronDown className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onSelect={() => void handlePrintPaymentVoucher(paymentVoucher.payment, paymentVoucher.invoice, paymentVoucher.remaining, Number(ticketCopies))} disabled={ticketBluetoothPrinting}>
                    <FileText className="size-4" />Imprimir desde PDF
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void handlePrintPaymentVoucherBluetooth(paymentVoucher.payment, paymentVoucher.invoice, paymentVoucher.remaining, paymentVoucher.change)} disabled={ticketBluetoothPrinting}>
                    <Bluetooth className="size-4" />Buscar impresora Bluetooth
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <PdfDownloadButton onDownload={(format) => { void handleDownloadPaymentVoucher(paymentVoucher.payment, paymentVoucher.invoice, format, paymentVoucher.remaining); }} includePageSizes includeRoll label="Descargar voucher" action="download" />
            </div>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
