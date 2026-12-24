import { NumberAvailabilityFeedback, PaymentReferenceAvailability } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';
import { displayReceiptNumber, receiptNumberLabel } from '../../utils/receiptNumber';
import { DinicoFormButton } from './dinico/DinicoFormButton';
import { groupedReceiptData, receiptFormData } from './dinico/formData';
import { groupReceivedPayments, isReceiptAdvance, receiptDocumentNumber, receiptInvoice, receiptWithholdings } from '../../utils/paymentReceiptDocuments';
import { EditableDocumentNumber } from './EditableDocumentNumber';
import { RequestOrderCancellationButton, useOrderCancellations, ReleaseNumberCheckbox } from '../ui/OrderCancellation';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkCheck,
  Plus, TrendingUp, Clock, CheckCircle2, Wallet, Eye, ChevronLeft, Trash2, Layers, Download, FileText, FileSpreadsheet
} from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { buildPaymentExportRows, exportPaymentsExcel, exportPaymentsPdf } from '../../utils/paymentsListExport';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { useLocalStorageState } from '../../hooks/useLocalStorageState';
import { customerLoansService, paymentsService, type PaymentKpiSummary } from '../../services/ventas.service';
import { useSalesIntegrationPolicy } from '../../hooks/useSalesIntegrationPolicy';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { toast } from '@/app/services/toast';
import { api } from '../../services/api';
import type { PaymentReceived, PaymentSourceFilter, Customer, Invoice, CreditNote, SalesPaginationControls } from '../../types';
import { Badge } from '../ui/badge';
import { Combobox } from '../ui/Combobox';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { CurrencySelector } from '../ui/CurrencySelector';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Switch } from '../ui/switch';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { previewSalesTransactionPDF, printSalesPaymentTicket } from '../../utils/pdfGenerator';
import { isCustomerLoanPartialPayment, suggestCustomerLoanPayment } from '../../utils/customerLoanPayment';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';
import { SalesListToolbar } from './SalesListToolbar';
import { DropdownMenuItem } from '../ui/dropdown-menu';
import { SalesViewTutorial } from './SalesViewTutorial';
import { PaymentNumberReservationsDialog } from './PaymentNumberReservationsDialog';
import { VoidPaymentNumbersButton } from './VoidPaymentNumbersButton';
import { UnifyPaymentsDialog } from './UnifyPaymentsDialog';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import { SalesActionTooltip, SalesActionTooltips } from './SalesActionTooltip';
import { SalesKpiCard } from './SalesKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatCivilDateTime, formatDateEs, formatDateOnly } from '../../utils/dateFormat';
import { hasPaymentReferenceField, isBankPaymentMethod, requiresManualPaymentAccount, requiresPaymentReference, paymentMethodLabel, isCardPaymentMethod, calculateCardCommission, formatCommissionPercent } from '../../utils/paymentMethods';
import { getSalesAdditionalCharges } from '../../utils/salesCharges';
import { cn } from '../ui/utils';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from '../compras/PurchaseAlertsButton';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../ui/sheet';
import { clearSalesEditorDraft, getSalesEditorDraftKey, readSalesEditorDraft, writeSalesEditorDraft } from '../../services/sales-draft-storage';
import { getCustomerDebtAmount, getCustomerFavorAmount, getMaximumCustomerFavorToApply } from '../../utils/customerBalance';
import { formatCurrencyAmount, getCurrencySymbol, summarizeAmountsByCurrency } from '../../utils/currency';
import { cajaService, type CashRegister, type CashRegisterSession } from '../../services/caja.service';
import { allocatePaymentLinesToBalance, cashCoversPaymentChange, getPaymentCashBase, getPaymentTotalBase, getPaymentTotalBaseForSettlement } from '../../utils/paymentSettlement';
import { SalesPaymentReceiptDialog } from './SalesPaymentReceiptDialog';
import { CustomerFavorPanel } from './CustomerFavorPanel';
import { ApplyAdvanceDialog, getAdvanceAvailable } from './ApplyAdvanceDialog';
import { splitFavorSurplus } from '../../utils/customerFavor';
import { useCustomerFavorSurplus } from './CustomerFavorPanel';
import { CustomerCouponRow } from './CustomerCouponRow';
import { InvoicePickList, MultiInvoiceReceiptPanel, MultiInvoiceReceiptPrint, debitNoteAsDocument, useMultiInvoicePayment } from './MultiInvoicePayment';
import { PendingCreditNotes } from './PendingCreditNotes';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { useSingleFlight } from '../../hooks/useSingleFlight';
import { PaymentWithholdingFields } from './PaymentWithholdingFields';
import { WITHHOLDING_METHOD, displayedLineAmount, storedFromDisplayedAmount, computeWithholding, emptyWithholding, isWithholdingActive, withWithholdingLine, type WithholdingConfig } from '../../utils/paymentWithholding';
import { favorTerms } from '../../utils/favorTerminology';

interface PagosRecibidosViewProps {
  data: PaymentReceived[];
  summaryData?: PaymentKpiSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => void;
  customers?: Customer[];
  credits?: CreditNote[];
  loansEnabled: boolean;
  paymentSource: PaymentSourceFilter;
  onPaymentSourceChange: (source: PaymentSourceFilter) => void;
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  selectedBranchId?: string;
  onDateRangeChange?: (dateFrom: string, dateTo: string) => void;
  salesAlert?: PurchaseAlertDetail;
}

const methodOptions = [
  { label: 'Efectivo', value: 'CASH', color: 'bg-emerald-500/10 text-emerald-500' },
  { label: 'Transferencia', value: 'TRANSFER', color: 'bg-blue-500/10 text-blue-500' },
  { label: 'Tarjeta', value: 'CARD', color: 'bg-purple-500/10 text-purple-500' },
  { label: 'Cheque', value: 'CHECK', color: 'bg-amber-500/10 text-amber-500' },
  { get label() { return favorTerms().Term; }, value: 'CUSTOMER_BALANCE', color: 'bg-emerald-500/10 text-emerald-500' },
];

const currencyLabels: Record<string, string> = {
  NIO: 'Córdobas (NIO)',
  USD: 'Dólares (USD)',
};

const paymentStatusLabels: Record<string, string> = {
  PENDING: 'Pendiente',
  PARTIAL: 'Pago parcial',
  PAID: 'Pagado',
  OVERDUE: 'Vencido',
  CREDIT: 'A crédito',
  CANCELLED: 'Cancelado',
  VOIDED: 'Anulado',
  ISSUED: 'Emitido',
  APPLIED: 'Aplicado',
  DRAFT: 'Borrador',
};

const formatPaymentStatus = (value?: unknown) => {
  const normalized = String(value || '').trim().toUpperCase();
  if (!normalized) return 'Sin estado';
  return paymentStatusLabels[normalized] || normalized.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
};

type ReceivedPaymentLine = {
  method: 'CASH' | 'TRANSFER' | 'CARD' | 'CHECK' | 'CUSTOMER_BALANCE';
  amount: number;
  currency: 'NIO' | 'USD';
  exchangeRate: number;
  accountId?: string;
  bankAccountId?: string;
  reference?: string;
  cardCommissionPercent?: number;
  cardCommissionAmount?: number;
  cardCommissionAccountId?: string;
};

/** Un cobro anulado queda en monto cero con la nota del motivo; un recibo agrupado, cuando lo están todos. */
const isVoidedReceipt = (row: PaymentReceived) => (row.payments?.length ? row.payments : [row])
  .every((part) => Number(part.amount || 0) === 0 && String(part.notes || '').includes('Anulado:'));

/** Monto original de un recibo anulado (no aplicado): se muestra aunque el cobro quede en cero. */
const voidedOriginalAmount = (row: PaymentReceived) => isVoidedReceipt(row)
  ? (row.payments?.length ? row.payments : [row]).reduce((sum, part) => sum + Number(part.cancelledAmount || 0), 0)
  : 0;

/** Motivo de anulación guardado en la nota ("Anulado: <motivo>"); vacío si no hay. */
const voidedReason = (row: PaymentReceived): string => {
  const reasons = (row.payments?.length ? row.payments : [row])
    .map((part) => String(part.notes || '').split('\n').find((line) => line.includes('Anulado:')) || '')
    .map((line) => line.slice(line.indexOf('Anulado:') + 'Anulado:'.length).trim())
    .filter(Boolean);
  return Array.from(new Set(reasons)).join(' · ');
};

type PaymentTarget = 'ADVANCE' | 'GENERAL_BALANCE' | 'INVOICE' | 'CREDIT' | 'LOAN';
const paymentSources: Array<{ value: PaymentSourceFilter; label: string }> = [
  { value: 'ALL', label: 'Todos los pagos' }, { value: 'DOCUMENT', label: 'Con documento' },
  { value: 'INVOICE', label: 'Facturas' }, { value: 'CREDIT', label: 'Créditos' },
  { value: 'LOAN', label: 'Préstamos' }, { value: 'GENERAL_BALANCE', label: 'Saldo general' },
  { value: 'ADVANCE', get label() { return favorTerms().Terms; } },
  { value: 'UNAPPLIED', label: 'Pendientes por aplicar' },
  { value: 'METHOD_TRANSFER', label: 'Solo transferencias' }, { value: 'METHOD_CHECK', label: 'Solo cheques (CK)' },
  { value: 'METHOD_CARD', label: 'Solo tarjeta' }, { value: 'METHOD_CASH', label: 'Solo efectivo' },
];

const isLoanPayment = (payment: PaymentReceived) => payment.sourceType === 'LOAN'
  || Boolean(payment.invoice?.customerLoan) || payment.invoice?.paymentMethod === 'CUSTOMER_LOAN';
const paymentDocumentNumber = (payment: PaymentReceived) =>
  payment.receiptInvoices?.length ? payment.receiptInvoices.map((item) => item.number).join(', ') : payment.invoice?.customerLoan?.number || receiptDocumentNumber(payment);

export function PagosRecibidosView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, customers = [], credits = [], loansEnabled, paymentSource, onPaymentSourceChange, pagination, onSearchChange, dateFrom = '', dateTo = '', selectedBranchId, onDateRangeChange, salesAlert }: PagosRecibidosViewProps) {
  const guard = useSingleFlight();
  const customerAdvances = useEnabledTenantFeatures().has('SALES_CUSTOMER_ADVANCES');
  const favorSurplusEnabled = useCustomerFavorSurplus();
  const allowCreditWithoutCustomerLimit = useSalesGeneralSettings().data?.allowCreditWithoutCustomerLimit === true;
  const { exchangeRate: globalRate, displayCurrency, baseCurrency, displayMode, formatConvertedAmount, formatExplicitAmount, convertBetweenCurrencies, toBaseAmount } = useCurrency();
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  // Anulación de varios recibos a la vez: cada uno viaja como solicitud a Contabilidad, igual que en Facturas.
  const cancellations = useOrderCancellations('PAYMENT_RECEIVED');
  const [bulkCancelIds, setBulkCancelIds] = useState<string[] | null>(null);
  const [bulkCancelReason, setBulkCancelReason] = useState('');
  const [bulkCancelAttempted, setBulkCancelAttempted] = useState(false);
  const [bulkCancelLoading, setBulkCancelLoading] = useState(false);
  const [releaseReceiptNumber, setReleaseReceiptNumber] = useState(false);
  const canCollectLoans = loansEnabled && canPerform('SALES_CUSTOMER_LOANS', 'read')
    && canPerform('SALES_CREDIT_NOTES', 'read') && canPerform('SALES_CREDIT_NOTES', 'pay');
  const salesIntegrationQuery = useSalesIntegrationPolicy();
  const salesAccountingRequired = salesIntegrationQuery.data?.accountingRequired ?? true;
  const salesFinanceEnabled = salesIntegrationQuery.data?.financeEnabled ?? true;
  const { themeConfig } = useTheme();
  const salesDraftStorageKey = getSalesEditorDraftKey('payment', user?.tenantId, user?.id);
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [isCreating, setIsCreating] = useState(false);
  const [localDoc, setLocalDoc] = useState<any>(null);
  const [paymentLines, setPaymentLines] = useState<ReceivedPaymentLine[]>([]);
  const [mixedPaymentEnabled, setMixedPaymentEnabled] = useState(false);
  const [withholding, setWithholding] = useState<WithholdingConfig>(emptyWithholding);
  const [partialPaymentEnabled, setPartialPaymentEnabled] = useState(false);
  const [cashRegisters, setCashRegisters] = useState<CashRegister[]>([]);
  const [cashRegisterId, setCashRegisterId] = useState('');
  // Número del recibo: automático, o escrito por quien puede cambiar números (igual que en facturas).
  const typeReceiptNumber = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const [typedReceiptNumber, setTypedReceiptNumber] = useState('');
  const [reservationsOpen, setReservationsOpen] = useState(false);
  const [unifyOpen, setUnifyOpen] = useState(false);
  // Número elegido en «Números reservados» para el pago que se está registrando.
  const [reservedNumber, setReservedNumber] = useState<{ id: string; number: string } | null>(null);
  const [suggestedReceiptNumber, setSuggestedReceiptNumber] = useState('');
  const canTypeReceiptNumber = typeReceiptNumber && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  const receiptAvailability = useDocumentNumberAvailability({ mode: 'create', kind: 'payments' }, typedReceiptNumber,
    isCreating && canTypeReceiptNumber && !reservedNumber && paymentLines.length <= 1 && localDoc?.paymentTarget !== 'LOAN');
  useEffect(() => {
    if (!isCreating || !canTypeReceiptNumber) return;
    let alive = true;
    void paymentsService.getDocumentNumbers()
      .then((series) => { const next = series.find((item) => item.prefix === 'PAG')?.nextNumber; if (alive && next) { const value = String(next).toUpperCase(); setSuggestedReceiptNumber(value); setTypedReceiptNumber((current) => current || value); } })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [isCreating, canTypeReceiptNumber]);
  const [cashSession, setCashSession] = useState<CashRegisterSession | null>(null);
  const [cashLoading, setCashLoading] = useState(false);
  const [selectedDetailPayment, setDetailPayment] = useState<PaymentReceived | null>(null);
  const [addingReference, setAddingReference] = useState(false);
  const [referenceDraft, setReferenceDraft] = useState('');
  const [savingReference, setSavingReference] = useState(false);
  const [editingBank, setEditingBank] = useState(false);
  const [bankDraft, setBankDraft] = useState<{ method: string; bankAccountId: string; reason: string }>({ method: '', bankAccountId: '', reason: '' });
  const [savingBank, setSavingBank] = useState(false);
  const [advanceToApply, setAdvanceToApply] = useState<PaymentReceived | null>(null);
  const [paymentReceipt, setPaymentReceipt] = useState<PaymentReceived | null>(null);
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);
  const localDocRef = useRef<any>(null);
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);

  // Un mismo cliente con varias sedes (p. ej. CETSA, Albuquerque, COOTRAPRICA) comparte el nombre: se elige una vez
  // y sus facturas pendientes salen juntas; la sede de la factura elegida es el destino del pago.
  const customerSedeGroups = useMemo(() => {
    const groups = new Map<string, Customer[]>();
    for (const customer of customers || []) {
      if ((customer.status || '').toUpperCase() !== 'ACTIVE' && customer.id !== localDoc?.customerId) continue;
      const key = String(customer.name || '').trim().toLowerCase();
      if (!key) continue;
      groups.set(key, [...(groups.get(key) || []), customer]);
    }
    return groups;
  }, [customers, localDoc?.customerId]);
  const selectedSedeGroup = localDoc?.customerGroupKey ? customerSedeGroups.get(String(localDoc.customerGroupKey)) : undefined;
  const queryCustomerIds: string[] = selectedSedeGroup && selectedSedeGroup.length > 1 ? selectedSedeGroup.map((customer) => customer.id) : localDoc?.customerId ? [String(localDoc.customerId)] : [];
  const paymentInvoicesQuery = useQuery({
    queryKey: ['sales', 'payment-eligible-invoices', user?.tenantId, selectedBranchId, queryCustomerIds.join(','), loansEnabled],
    queryFn: async ({ signal }) => {
      const lists = await Promise.all(queryCustomerIds.map((id) => paymentsService.getEligibleInvoices(id, selectedBranchId || undefined, signal)));
      return lists.flat();
    },
    enabled: queryCustomerIds.length > 0 && canPerform('SALES_PAYMENTS', 'read'),
  });
  const invoices = paymentInvoicesQuery.data ?? [];
  const paymentDebitNotesQuery = useQuery({
    queryKey: ['sales', 'payment-eligible-debit-notes', user?.tenantId, selectedBranchId, queryCustomerIds.join(',')],
    queryFn: async ({ signal }) => (await Promise.all(queryCustomerIds.map((id) => paymentsService.getEligibleDebitNotes(id, selectedBranchId || undefined, signal)))).flat(),
    enabled: queryCustomerIds.length > 0 && canPerform('SALES_PAYMENTS', 'read'),
  });
  const debitNoteDocuments = useMemo(() => (paymentDebitNotesQuery.data ?? []).map(debitNoteAsDocument), [paymentDebitNotesQuery.data]);
  const paymentCreditsQuery = useQuery({
    queryKey: ['sales', 'payment-eligible-credits', user?.tenantId, selectedBranchId, localDoc?.customerId],
    queryFn: ({ signal }) => paymentsService.getEligibleCredits(String(localDoc.customerId), selectedBranchId || undefined, signal),
    enabled: Boolean(localDoc?.customerId) && canPerform('SALES_PAYMENTS', 'read'),
    staleTime: 30_000,
  });
  const paymentCredits = useMemo(() => {
    const source = paymentCreditsQuery.data ?? credits;
    const byId = new Map((source || []).map((credit) => [credit.id, credit]));
    return [...byId.values()];
  }, [credits, paymentCreditsQuery.data]);

  const commitLocalDoc = (nextDoc: any) => {
    localDocRef.current = nextDoc;
    setLocalDoc(nextDoc);
  };

  useEffect(() => {
    localDocRef.current = localDoc;
  }, [localDoc]);

  useEffect(() => {
    if (!salesDraftStorageKey || hydratedDraftKeyRef.current === salesDraftStorageKey) return;
    hydratedDraftKeyRef.current = salesDraftStorageKey;
    const stored = readSalesEditorDraft<any>(salesDraftStorageKey);
    const timer = window.setTimeout(() => {
      if (stored) {
        if (stored.document) commitLocalDoc(stored.document);
        setIsCreating(Boolean(stored.isCreating));
        const paymentLines = stored.metadata?.paymentLines;
        if (Array.isArray(paymentLines)) setPaymentLines(paymentLines as ReceivedPaymentLine[]);
        setMixedPaymentEnabled(Boolean(stored.metadata?.mixedPaymentEnabled));
        setPartialPaymentEnabled(Boolean(stored.metadata?.partialPaymentEnabled));
        setReservedNumber((stored.metadata?.reservedNumber as { id: string; number: string } | undefined) || null);
      }
      setDraftHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [salesDraftStorageKey]);

  useEffect(() => {
    if (!draftHydrated || !salesDraftStorageKey) return;
    if (!localDoc || !isCreating) {
      clearSalesEditorDraft(salesDraftStorageKey);
      return;
    }
    writeSalesEditorDraft(salesDraftStorageKey, {
      editingId: null,
      isCreating: true,
      document: localDoc,
      metadata: { paymentLines, mixedPaymentEnabled, partialPaymentEnabled, reservedNumber },
    });
  }, [draftHydrated, isCreating, localDoc, mixedPaymentEnabled, partialPaymentEnabled, paymentLines, reservedNumber, salesDraftStorageKey]);

  useEffect(() => {
    if (!isCreating) {
      setCashRegisters([]);
      setCashRegisterId('');
      setCashSession(null);
      return;
    }
    let active = true;
    setCashLoading(true);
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
  }, [isCreating]);

  useEffect(() => {
    if (!isCreating || !cashRegisterId) {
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
  }, [isCreating, cashRegisterId]);

  const paymentLineRate = (currency: 'NIO' | 'USD') => currency === baseCurrency ? 1 : Number(globalRate || 1);
  const paymentLine = (method: ReceivedPaymentLine['method'], amount = 0, currency: 'NIO' | 'USD' = displayCurrency): ReceivedPaymentLine => ({
    method,
    amount,
    currency,
    exchangeRate: paymentLineRate(currency),
    reference: '',
  });
  const getPaymentLineBase = (line: ReceivedPaymentLine) => toBaseAmount(
    Number(line.amount || 0),
    line.currency,
    line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
  );
  // Retención del cliente: solo al pagar una factura. Lo que salda la factura es lo «aplicado», no lo ingresado.
  const withholdingAvailable = localDoc?.paymentTarget === 'INVOICE';
  const withholdingMoneyLines = paymentLines.filter((line) => line.method !== 'CUSTOMER_BALANCE');
  const withholdingEntered = Number(withholdingMoneyLines.reduce((sum, line) => sum + Number(line.amount || 0), 0).toFixed(getCurrencyDecimalPlaces()));
  const withholdingCurrency = withholdingMoneyLines[0]?.currency || displayCurrency;
  const withholdingMixedCurrency = withholdingMoneyLines.some((line) => line.currency !== withholdingCurrency);
  // Con una sola línea de dinero, «Monto» muestra lo realmente recibido (el ingresado menos la retención).
  const singleMoneyLineWithholding = withholdingMoneyLines.length === 1;
  const withholdingEnabled = withholdingAvailable && withholding.enabled;
  const withholdingActive = withholdingAvailable && isWithholdingActive(withholding);
  const withholdingInvalid = withholdingEnabled && !isWithholdingActive(withholding);
  const withholdingBreakdown = computeWithholding(withholdingEntered, withholdingActive ? withholding : null, getCurrencyDecimalPlaces());
  // Líneas tal como saldan la factura: en «Deducido» se suma lo retenido a lo cobrado (en «No deducido» lo aplicado ya es lo ingresado).
  const settlementLines: ReceivedPaymentLine[] = withholdingActive && !withholdingMixedCurrency && withholding.mode === 'DEDUCTED' && withholdingBreakdown.withheld > 0
    ? [...paymentLines, { method: WITHHOLDING_METHOD as any, amount: withholdingBreakdown.withheld, currency: withholdingCurrency, exchangeRate: withholdingMoneyLines[0]?.exchangeRate || 1 }]
    : paymentLines;
  const rawPaymentTotalBase = getPaymentTotalBase(settlementLines, getPaymentLineBase);
  const paymentCustomer = customers.find((customer) => customer.id === localDoc?.customerId);
  const paymentOpeningBalanceDue = Math.max(0, Number(paymentCustomer?.generalBalanceDue ?? paymentCustomer?.openingBalanceDue ?? 0));
  const isGeneralBalancePayment = String(localDoc?.balanceApplicationType || '').toUpperCase() === 'GENERAL_BALANCE';
  const paymentGeneralBalanceExceeded = isGeneralBalancePayment && rawPaymentTotalBase > paymentOpeningBalanceDue + 0.01;
  const paymentGeneralBalanceRemainingBase = Math.max(0, paymentOpeningBalanceDue - rawPaymentTotalBase);
  const paymentCustomerFavorBase = getCustomerFavorAmount(
    customers.find((customer) => customer.id === localDoc?.customerId),
  );
  const paymentCustomerFavorAppliedBase = paymentLines
    .filter((line) => line.method === 'CUSTOMER_BALANCE')
    .reduce((sum, line) => sum + toBaseAmount(
      Number(line.amount || 0),
      line.currency,
      line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
    ), 0);
  const paymentCustomerFavorExceeded = paymentCustomerFavorAppliedBase > paymentCustomerFavorBase + 0.01;
  const linkedPaymentDocument = localDoc?.invoiceId
    ? invoices.find((invoice) => invoice.id === localDoc.invoiceId)
    : localDoc?.creditNoteId
      ? paymentCredits.find((credit) => credit.id === localDoc.creditNoteId) || (localDoc as any).creditNote
      : undefined;
  const linkedLoanId = localDoc?.paymentTarget === 'LOAN'
    ? invoices.find((invoice) => invoice.id === localDoc.invoiceId)?.customerLoan?.id
    : undefined;
  const linkedDocumentBalanceBase = linkedPaymentDocument
    ? toBaseAmount(
      Number((linkedPaymentDocument as any).balance ?? (linkedPaymentDocument as any).total ?? 0),
      (linkedPaymentDocument as any).currency,
      Number((linkedPaymentDocument as any).exchangeRate || globalRate),
    )
    : 0;
  const linkedDocumentCurrency = linkedPaymentDocument && String((linkedPaymentDocument as any).currency || baseCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
  const linkedDocumentRate = Number((linkedPaymentDocument as any)?.exchangeRate || globalRate || 1);
  const paymentTotalBase = linkedPaymentDocument
    ? getPaymentTotalBaseForSettlement(
      settlementLines,
      linkedDocumentBalanceBase,
      linkedDocumentCurrency,
      baseCurrency,
      convertBetweenCurrencies,
      getPaymentLineBase,
    )
    : rawPaymentTotalBase;
  const paymentTotalInDocumentCurrency = linkedPaymentDocument
    ? convertBetweenCurrencies(paymentTotalBase, baseCurrency, linkedDocumentCurrency, 1, linkedDocumentRate)
    : paymentTotalBase;
  const paymentChangeBase = linkedPaymentDocument
    ? Math.max(0, paymentTotalBase - linkedDocumentBalanceBase)
    : 0;
  const paymentCashBase = getPaymentCashBase(paymentLines, getPaymentLineBase);
  const paymentGeneralBalanceExceededBase = Math.max(0, rawPaymentTotalBase - paymentOpeningBalanceDue);
  const paymentSurplusBase = favorSurplusEnabled && (linkedPaymentDocument || isGeneralBalancePayment) && localDoc?.customerId && !linkedLoanId && !withholdingActive
    ? splitFavorSurplus(paymentLines, isGeneralBalancePayment ? paymentOpeningBalanceDue : linkedDocumentBalanceBase, getPaymentLineBase).surplusBase : 0;
  const paymentCashChangeBase = Math.max(0, paymentChangeBase - paymentSurplusBase);
  const paymentChangeUnsupported = paymentSurplusBase <= 0 && paymentChangeBase > 0.01 && !cashCoversPaymentChange(settlementLines, linkedDocumentBalanceBase, getPaymentLineBase);
  // Con retención lo aplicado no puede superar el saldo: no hay vuelto ni sobrante a favor que repartir entre cobro y retención.
  const withholdingExceedsBalance = withholdingActive && Boolean(linkedPaymentDocument) && paymentChangeBase > 0.01;
  const withholdingBlocked = withholdingInvalid || (withholdingEnabled && withholdingMixedCurrency) || withholdingExceedsBalance;
  const paymentRemainingBase = Math.max(0, linkedDocumentBalanceBase - paymentTotalBase);
  const paymentRemainingInDocumentCurrency = linkedPaymentDocument
    ? convertBetweenCurrencies(paymentRemainingBase, baseCurrency, linkedDocumentCurrency, 1, linkedDocumentRate)
    : 0;
  // Pasar el plazo pactado ya no pide confirmación: el cobro siempre continúa.
  const paymentChangeInDocumentCurrency = linkedPaymentDocument
    ? convertBetweenCurrencies(paymentChangeBase, baseCurrency, linkedDocumentCurrency, 1, linkedDocumentRate)
    : 0;
  const paymentHasActiveCredit = Boolean(
    localDoc?.invoiceId
      && (linkedPaymentDocument as any)?.creditNotes?.some((credit: any) => ['ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status || '').toUpperCase())),
  );
  const paymentCreditAvailableBase = linkedPaymentDocument && localDoc?.invoiceId
    ? (() => {
      const apiAvailable = Number((linkedPaymentDocument as any).creditAvailableBase);
      if (Number.isFinite(apiAvailable)) return Math.max(0, apiAvailable);
      const customer = customers.find((item) => item.id === (linkedPaymentDocument as any).customerId);
      const limitCurrency = customer?.creditLimitCurrency === 'USD' ? 'USD' : 'NIO';
      const creditLimitBase = toBaseAmount(
        Number(customer?.creditLimit || 0),
        limitCurrency,
        limitCurrency === baseCurrency ? 1 : Number(globalRate || 1),
      );
      const debtWithoutInvoice = Math.max(0, getCustomerDebtAmount(customer) - linkedDocumentBalanceBase);
      return Math.max(0, Number((creditLimitBase - debtWithoutInvoice).toFixed(getCurrencyDecimalPlaces())));
    })()
    : 0;
  // Con «Permitir crédito sin límite configurado» activo, el límite de crédito del cliente no bloquea dejar saldo pendiente.
  const paymentCreditLimitOptional = allowCreditWithoutCustomerLimit;
  const paymentPartialCreditFits = !linkedPaymentDocument
    || !localDoc?.invoiceId
    || paymentCreditLimitOptional
    || Boolean(linkedLoanId)
    || paymentHasActiveCredit
    || paymentRemainingBase <= paymentCreditAvailableBase + 0.01;
  const paymentPartialActive = partialPaymentEnabled && paymentPartialCreditFits;
  const paymentSettlementLabel = paymentRemainingBase > 0.01
    ? 'Pendiente'
    : paymentChangeBase > 0.01 ? (paymentSurplusBase > 0.01 && paymentCashChangeBase <= 0.01 ? 'Sobrante como ' + favorTerms().term : 'Vuelto por dar') : linkedPaymentDocument ? 'Saldo cubierto' : isGeneralBalancePayment ? 'Saldo general' : favorTerms().Term;
  const handlePaymentMethodChange = (index: number, nextMethod: ReceivedPaymentLine['method']) => {
    setPaymentLines((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const nextLine = {
        ...item,
        method: nextMethod,
        accountId: undefined,
        bankAccountId: undefined,
        reference: '',
        cardCommissionPercent: nextMethod === 'CARD' ? item.cardCommissionPercent : 0,
        cardCommissionAmount: nextMethod === 'CARD' ? item.cardCommissionAmount : 0,
      };
      if (nextMethod !== 'CUSTOMER_BALANCE') return nextLine;
      const currentLineBase = toBaseAmount(
        Number(item.amount || 0),
        item.currency,
        item.currency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate),
      );
      const otherPaymentsBase = paymentTotalBase - currentLineBase;
      const maximumBase = getMaximumCustomerFavorToApply(
        paymentCustomerFavorBase,
        linkedDocumentBalanceBase,
        otherPaymentsBase,
      );
      return { ...nextLine, amount: maximumBase, currency: baseCurrency, exchangeRate: 1 };
    }));
  };

  const groupedPayments = useMemo(
    () => groupReceivedPayments(data, baseCurrency, globalRate, toBaseAmount),
    [data, baseCurrency, globalRate, toBaseAmount],
  );
  // El detalle se actualiza desde el recibo agrupado al recargar la lista.
  const detailPayment = selectedDetailPayment && (groupedPayments.find((row) =>
    (selectedDetailPayment.receiptGroupId && row.receiptGroupId === selectedDetailPayment.receiptGroupId)
    || row.id === selectedDetailPayment.id
    || row.payments?.some((payment) => payment.id === selectedDetailPayment.id)
  ) || selectedDetailPayment);
  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  const filtered = groupedPayments;

  const colFilters = useColumnFilters();
  const filterGetters = {
    customer: (row: PaymentReceived) => row.customer?.name || 'Cliente',
    date: (row: PaymentReceived) => (row.date ? new Date(row.date).getTime() : null),
    amount: (row: PaymentReceived) => Number(row.amount || 0),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportingPayments, setExportingPayments] = useState(false);
  const handleExportPayments = async (format: 'excel' | 'pdf') => {
    if (exportingPayments) return;
    setExportingPayments(true);
    try {
      // Trae todas las páginas con búsqueda, fechas, sucursal y origen; luego aplica los filtros de columna.
      const all = await fetchAllReportPages<PaymentReceived>(
        (filters) => paymentsService.getAll(filters),
        { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo, branchId: selectedBranchId || undefined, paymentSource, excludeReconciliations: true },
      );
      const rows = colFilters.applyTo(groupReceivedPayments(all, baseCurrency, globalRate, toBaseAmount), filterGetters);
      if (rows.length === 0) { toast.info('No hay pagos para exportar con los filtros actuales.'); return; }
      const exportRows = buildPaymentExportRows(rows, baseCurrency);
      const sourceText = paymentSources.find((option) => option.value === paymentSource)?.label || paymentSource;
      const filtersSummary = [
        paymentSource !== 'ALL' ? `Origen: ${sourceText}` : '',
        searchTerm ? `Búsqueda: ${searchTerm}` : '',
      ].filter(Boolean).join(' · ');
      const options = { tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', userName: user?.name, dateFrom, dateTo, filtersSummary };
      if (format === 'excel') await exportPaymentsExcel(exportRows, options); else await exportPaymentsPdf(exportRows, options);
      toast.success(`${exportRows.length} recibo${exportRows.length === 1 ? '' : 's'} exportado${exportRows.length === 1 ? '' : 's'}.`);
      setExportDialogOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar los pagos.');
    } finally {
      setExportingPayments(false);
    }
  };
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['sales', 'payments-kpi-filtered-rows', user?.tenantId, searchTerm, dateFrom, dateTo, selectedBranchId, paymentSource],
    queryFn: ({ signal }) => fetchAllReportPages<PaymentReceived>(
      (filters) => paymentsService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo, branchId: selectedBranchId || undefined, paymentSource, excludeReconciliations: true },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  const summaryGroupedPayments = useMemo(
    () => groupReceivedPayments(fallbackSummaryRows || [], baseCurrency, globalRate, toBaseAmount),
    [fallbackSummaryRows, baseCurrency, globalRate, toBaseAmount],
  );
  const fallbackFilteredSummaryRows = colFilters.applyTo(summaryGroupedPayments, filterGetters);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const activeSummary = summaryData?.all;
  const distinctCustomers = [...new Map(filtered.map((p) => [p.customer?.name || 'Cliente', p.customer?.name || 'Cliente'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((p) => (p.customer?.name || 'Cliente') === label).length }));

  const detailReferences = [...new Set((detailPayment?.payments?.length ? detailPayment.payments : detailPayment ? [detailPayment] : [])
    .filter((payment) => String(payment.method).toUpperCase() !== 'WITHHOLDING')
    .map((payment) => String(payment.reference || '').trim()).filter(Boolean))];
  const saveMissingReference = async () => {
    if (!detailPayment || !referenceDraft.trim() || savingReference) return;
    setSavingReference(true);
    try {
      await paymentsService.addReference(detailPayment.id, referenceDraft.trim());
      setAddingReference(false);
      setReferenceDraft('');
      toast.success('Referencia agregada al recibo.');
      onRefresh();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo agregar la referencia.');
    } finally {
      setSavingReference(false);
    }
  };

  const saveMethodAndBank = async () => {
    if (!detailPayment || savingBank) return;
    const wasBank = ['TRANSFER', 'CHECK', 'CARD'].includes(String(detailPayment.method || '').toUpperCase());
    const toBank = ['TRANSFER', 'CHECK', 'CARD'].includes((bankDraft.method || String(detailPayment.method || '')).toUpperCase());
    if (toBank && !wasBank && !bankDraft.bankAccountId) { toast.error('Elige la cuenta de banco que recibió el cobro.'); return; }
    if (!bankDraft.method && !bankDraft.bankAccountId) { toast.error('Elige el nuevo método o la nueva cuenta de banco.'); return; }
    setSavingBank(true);
    try {
      await paymentsService.changeMethodAndBank(detailPayment.id, { method: bankDraft.method || undefined, bankAccountId: toBank ? (bankDraft.bankAccountId || undefined) : undefined, reason: bankDraft.reason.trim() || undefined });
      setEditingBank(false);
      setBankDraft({ method: '', bankAccountId: '', reason: '' });
      toast.success('Método y banco del recibo actualizados.');
      setDetailPayment(null);
      onRefresh();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo cambiar el método o el banco.');
    } finally {
      setSavingBank(false);
    }
  };

  const handleUpdate = async (id: string | number, updates: Partial<PaymentReceived>) => {
    try {
      // El editor de fecha devuelve AAAA-MM-DD; se guarda al mediodía para que la zona horaria no la corra de día.
      const normalized: any = { ...updates };
      if (typeof normalized.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(normalized.date)) normalized.date = new Date(`${normalized.date}T12:00:00`).toISOString();
      await paymentsService.update(id.toString(), normalized);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar');
      throw e;
    }
  };

  const startNew = () => {
    clearSalesEditorDraft(salesDraftStorageKey);
    const initialLine = paymentLine('CASH');
    setReservedNumber(null);
    setIsCreating(true);
    setPaymentLines([initialLine]);
    setMixedPaymentEnabled(false); setWithholding(emptyWithholding());
    setPartialPaymentEnabled(false);
    commitLocalDoc({
      customerId: '',
      paymentTarget: 'ADVANCE',
      invoiceId: '',
      creditNoteId: '',
      balanceApplicationType: '',
      date: new Date().toISOString().split('T')[0],
      amount: 0,
      currency: initialLine.currency,
      exchangeRate: initialLine.exchangeRate,
      method: initialLine.method,
      accountId: '',
      bankAccountId: '',
      reference: '',
      notes: '',
    });
  };

  // Sync currency from topbar
  const handleSave = guard('handleSave', async () => {
    if (isCreating && !canPerform('SALES_PAYMENTS', 'pay')) return;
    if (!localDoc) return;
    if (!localDoc.customerId) { toast.error('Selecciona un cliente'); return; }
    if (['INVOICE', 'CREDIT', 'LOAN'].includes(localDoc.paymentTarget) && !linkedPaymentDocument) {
      toast.error('Selecciona un documento con saldo pendiente.');
      return;
    }
    if (localDoc.paymentTarget === 'LOAN' && (!linkedLoanId || !canCollectLoans)) {
      toast.error('Selecciona un préstamo habilitado para recibir abonos.');
      return;
    }
    const effectiveLines = paymentLines
      .map((line) => ({ ...line, amount: Number(line.amount || 0), reference: String(line.reference || '').trim() }))
      .filter((line) => line.amount > 0);
    if (!effectiveLines.length) { toast.error('Agrega al menos un medio de pago con monto mayor a 0'); return; }
    const linkedDocument = linkedPaymentDocument;
    const documentBalanceBase = linkedDocumentBalanceBase;
    // Lo que sobra en tarjeta, transferencia o cheque se abona al saldo a favor del cliente.
    if (withholdingInvalid) { toast.error('Indica un porcentaje de retención válido: de 1 a 100 (en «Deducido», menor que 100).'); return; }
    if (withholdingActive && withholdingMixedCurrency) { toast.error('Con retención, todas las formas de pago deben estar en la misma moneda.'); return; }
    if (withholdingExceedsBalance) { toast.error('Con retención, lo aplicado (monto ingresado más la retención, según «Deducido» o «No deducido») no puede superar el saldo pendiente de la factura.'); return; }
    const surplusAllowed = favorSurplusEnabled && Boolean((linkedDocument || isGeneralBalancePayment) && localDoc.customerId) && !linkedLoanId && !withholdingActive;
    const split = surplusAllowed ? splitFavorSurplus(effectiveLines, isGeneralBalancePayment ? paymentOpeningBalanceDue : documentBalanceBase, getPaymentLineBase) : { lines: effectiveLines, favorSurplus: [], surplusBase: 0 };
    if (linkedDocument && !surplusAllowed && paymentChangeBase > 0.01 && !cashCoversPaymentChange(effectiveLines, documentBalanceBase, getPaymentLineBase)) {
      toast.error('No se puede dar vuelto de una tarjeta, transferencia o banco. Reduce ese excedente o agrega efectivo.');
      return;
    }
    const allocatedLines = linkedDocument
      ? allocatePaymentLinesToBalance(
        split.lines,
        documentBalanceBase,
        getPaymentLineBase,
        (appliedBase, line) => {
          const lineRate = line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate);
          return Number(convertBetweenCurrencies(appliedBase, baseCurrency, line.currency, 1, lineRate).toFixed(getCurrencyDecimalPlaces()));
        },
      )
      : split.lines;
    // La retención es una línea más del cobro: salda la factura sin mover caja ni banco.
    const withheldMoneyLines = allocatedLines.filter((line) => line.method !== 'CUSTOMER_BALANCE');
    const withholdingTemplate = {
      customerId: localDoc.customerId,
      invoiceId: localDoc.invoiceId || undefined,
      date: new Date(localDoc.date).toISOString(),
      currency: withheldMoneyLines[0]?.currency,
      exchangeRate: withheldMoneyLines[0]?.exchangeRate,
      notes: localDoc.notes || undefined,
    };
    const submittedLines = (withholdingActive
      ? [...withWithholdingLine(withheldMoneyLines, withholding, withholdingTemplate, getCurrencyDecimalPlaces()), ...allocatedLines.filter((line) => line.method === 'CUSTOMER_BALANCE')]
      : allocatedLines) as ReceivedPaymentLine[];
    const submittedMoneyLineCount = submittedLines.filter((line) => String(line.method) !== WITHHOLDING_METHOD).length;
    if (receiptAvailability.active && submittedMoneyLineCount === 1 && !receiptAvailability.data?.available) { toast.error('Comprueba la disponibilidad del número de recibo.'); return; }
    const appliedBase = linkedDocument
      ? getPaymentTotalBaseForSettlement(
        submittedLines,
        documentBalanceBase,
        String((linkedDocument as any).currency || baseCurrency).toUpperCase(),
        baseCurrency,
        convertBetweenCurrencies,
        getPaymentLineBase,
      )
      : 0;
    const remainingToApplyBase = linkedDocument ? Math.max(0, documentBalanceBase - appliedBase) : 0;
    if (linkedDocument && !submittedLines.length) {
      toast.error('El documento seleccionado no tiene saldo pendiente.');
      return;
    }
    if (linkedDocument && remainingToApplyBase > 0.01 && !partialPaymentEnabled) {
      toast.error('Activa "Pago parcial" para registrar un importe menor al saldo del documento.');
      return;
    }
    if (linkedDocument && localDoc.invoiceId && remainingToApplyBase > 0.01 && !paymentPartialCreditFits) {
      toast.error('El saldo restante supera el crédito disponible del cliente. Reduce el monto del pago para habilitar Pago parcial.');
      return;
    }
    const customerFavorAppliedBase = submittedLines
      .filter((line) => line.method === 'CUSTOMER_BALANCE')
      .reduce((sum, line) => sum + toBaseAmount(
        line.amount,
        line.currency,
        line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
      ), 0);
    if (customerFavorAppliedBase > paymentCustomerFavorBase + 0.01) { toast.error(`El ${favorTerms().term} disponible es de ${formatConvertedAmount(paymentCustomerFavorBase, baseCurrency)}`); return; }
    if (linkedLoanId && customerFavorAppliedBase > 0) { toast.error('Los préstamos solo admiten abonos desde Caja o Banco.'); return; }
    if (customerFavorAppliedBase > 0.01 && !localDoc.invoiceId && !localDoc.creditNoteId) { toast.error('Selecciona una factura o crédito pendiente para aplicar el ' + favorTerms().term); return; }
    if (isGeneralBalancePayment && paymentOpeningBalanceDue <= 0.01) { toast.error('El cliente no tiene saldo general pendiente para abonar.'); return; }
    if (paymentGeneralBalanceExceeded && !split.favorSurplus.length) { toast.error(`El abono supera el saldo general pendiente de ${formatConvertedAmount(paymentOpeningBalanceDue, baseCurrency)}.`); return; }
    if (isGeneralBalancePayment && submittedLines.some((line) => line.method === 'CUSTOMER_BALANCE')) { toast.error('El ' + favorTerms().term + ' no puede utilizarse como medio de pago de un abono general.'); return; }
    if (submittedLines.some((line) => requiresPaymentReference(line.method) && !line.reference)) { toast.error('La referencia es obligatoria para tarjeta, transferencia o cheque'); return; }
    if (salesAccountingRequired && submittedLines.some((line) => requiresManualPaymentAccount(line.method) && !line.accountId)) { toast.error('Selecciona la cuenta contable que recibirá cada pago'); return; }
    if (salesAccountingRequired && submittedLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId)) { toast.error('Selecciona el banco global donde se recibió cada pago'); return; }
    if (reservedNumber && (linkedLoanId || submittedLines.length > 1)) { toast.error('Un número reservado solo se puede usar en un pago con una sola forma de pago y que no sea de préstamo.'); return; }
    const saveToastId = toast.loading('Registrando pago...');
    try {
      const firstLine = submittedLines.find((line) => String(line.method) !== WITHHOLDING_METHOD) || submittedLines[0];
      const payload = {
        customerId: localDoc.customerId,
        balanceApplicationType: isGeneralBalancePayment ? 'GENERAL_BALANCE' : undefined,
        invoiceId: localDoc.invoiceId || undefined,
        creditNoteId: localDoc.creditNoteId || undefined,
        date: new Date(localDoc.date).toISOString(),
        amount: Number(submittedLines.reduce((sum, line) => sum + line.amount, 0).toFixed(getCurrencyDecimalPlaces())),
        currency: firstLine.currency,
        exchangeRate: firstLine.exchangeRate,
        method: firstLine.method,
        accountId: salesAccountingRequired && requiresManualPaymentAccount(firstLine.method) ? firstLine.accountId : undefined,
        bankAccountId: (salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(firstLine.method, true) ? firstLine.bankAccountId : undefined,
        reference: hasPaymentReferenceField(firstLine.method) ? firstLine.reference : undefined,
        notes: localDoc.notes || undefined,
        number: reservedNumber?.number ?? (canTypeReceiptNumber && !linkedLoanId && submittedMoneyLineCount === 1 && typedReceiptNumber.trim() ? typedReceiptNumber.trim().toUpperCase() : undefined),
        numberReservationId: reservedNumber?.id,
        cashRegisterId: cashRegisterId || undefined,
        cashSessionId: cashSession?.id || undefined,
        cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(firstLine.method) ? firstLine.cardCommissionPercent || undefined : undefined,
        cardCommissionAmount: isCardPaymentMethod(firstLine.method) ? firstLine.cardCommissionAmount || undefined : undefined,
        cardCommissionAccountId: isCardPaymentMethod(firstLine.method) ? firstLine.cardCommissionAccountId || undefined : undefined,
        favorSurplus: split.favorSurplus.length ? split.favorSurplus.map((line) => ({
          ...line,
          bankAccountId: (salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(line.method, true) ? line.bankAccountId : undefined,
        })) : undefined,
      } as any;
      const submittedPayment = {
        ...payload,
        payments: submittedLines.map((line) => ({
            method: line.method,
            amount: line.amount,
            currency: line.currency,
            exchangeRate: line.exchangeRate,
            accountId: salesAccountingRequired && requiresManualPaymentAccount(line.method) ? line.accountId : undefined,
            bankAccountId: (salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(line.method, true) ? line.bankAccountId : undefined,
            reference: hasPaymentReferenceField(line.method) ? line.reference : undefined,
            notes: localDoc.notes || undefined,
            withholdingPercent: String(line.method) === WITHHOLDING_METHOD ? (line as any).withholdingPercent : undefined,
            withholdingKind: String(line.method) === WITHHOLDING_METHOD ? (line as any).withholdingKind : undefined,
            cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(line.method) ? line.cardCommissionPercent || undefined : undefined,
            cardCommissionAmount: isCardPaymentMethod(line.method) ? line.cardCommissionAmount || undefined : undefined,
            cardCommissionAccountId: isCardPaymentMethod(line.method) ? line.cardCommissionAccountId || undefined : undefined,
        })),
      };
      const savedPayment: PaymentReceived = linkedLoanId
        ? await customerLoansService.applyPayment(linkedLoanId, submittedPayment)
        : (submittedLines.length > 1 || withholdingActive)
          ? await paymentsService.createMixed(submittedPayment)
          : await paymentsService.create(payload);
      setTypedReceiptNumber('');
      setReservedNumber(null);
      const savedRows = savedPayment.payments?.length
        ? savedPayment.payments
        : submittedLines.map((line, index) => ({
          ...savedPayment,
          id: submittedLines.length > 1 ? `${savedPayment.id}:${index}` : savedPayment.id,
          amount: line.amount,
          baseAmount: toBaseAmount(line.amount, line.currency, Number(line.exchangeRate || globalRate || 1)),
          currency: line.currency,
          exchangeRate: line.exchangeRate,
          method: line.method,
          reference: line.reference,
          bankAccountId: line.bankAccountId,
        } as PaymentReceived));
      const sameCurrency = savedRows.every((row) => String(row.currency || baseCurrency).toUpperCase() === String(savedRows[0]?.currency || baseCurrency).toUpperCase());
      const receiptCurrency = sameCurrency ? savedRows[0]?.currency || baseCurrency : baseCurrency;
      const receiptRate = sameCurrency ? Number(savedRows[0]?.exchangeRate || 1) : 1;
      const receiptTotal = sameCurrency
        ? savedRows.reduce((sum, row) => sum + Number(row.amount || 0), 0)
        : savedRows.reduce((sum, row) => sum + Number(row.baseAmount ?? toBaseAmount(Number(row.amount || 0), row.currency, Number(row.exchangeRate || globalRate || 1))), 0);
      const savedInvoice = savedPayment.invoice || (localDoc.invoiceId && linkedPaymentDocument
        ? { ...linkedPaymentDocument, balance: paymentRemainingInDocumentCurrency }
        : undefined);
      const savedCredit = savedPayment.creditNote || (localDoc.creditNoteId && linkedPaymentDocument
        ? { ...linkedPaymentDocument, balance: paymentRemainingInDocumentCurrency }
        : undefined);
      setPaymentReceipt({
        ...savedPayment,
        amount: receiptTotal,
        total: receiptTotal,
        currency: receiptCurrency as any,
        exchangeRate: receiptRate,
        date: payload.date,
        customer: savedPayment.customer || paymentCustomer,
        invoice: savedInvoice as any,
        creditNote: savedCredit as any,
        balanceApplicationType: payload.balanceApplicationType,
        change: paymentChangeInDocumentCurrency,
        paymentLabel: linkedPaymentDocument
          ? remainingToApplyBase > 0.01 ? 'Pago parcial' : 'Pago completo'
          : isGeneralBalancePayment ? 'Abono al saldo general' : favorTerms().Term,
        payments: savedRows,
        // Sobrante que quedó a favor del cliente.
        receiptAdvance: Number((sameCurrency
          ? split.favorSurplus.reduce((sum, line) => sum + Number(line.amount || 0), 0)
          : split.surplusBase).toFixed(2)),
      } as PaymentReceived);
      toast.success('Pago registrado', { id: saveToastId });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'payment-eligible-invoices', user?.tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'payment-eligible-credits', user?.tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'payment-eligible-debit-notes', user?.tenantId] });
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      setIsCreating(false); commitLocalDoc(null); setPaymentLines([]); setMixedPaymentEnabled(false); setWithholding(emptyWithholding()); setPartialPaymentEnabled(false); onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo registrar el pago', { id: saveToastId }); }
  });

  const handleExportPDF = async (row: PaymentReceived, format: PdfDownloadFormat = 'configured') => {
    const previewToastId = toast.loading('Preparando la previsualización del comprobante...');
    try {
      const tenantName = user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa';
      const paymentRows = row.payments?.length ? row.payments : [row];
      const documentReference = paymentDocumentNumber(row) || (row.balanceApplicationType === 'GENERAL_BALANCE' ? 'Saldo general del cliente' : favorTerms().Term);
      const sameCurrency = paymentRows.every((payment) => String(payment.currency || '').toUpperCase() === String(paymentRows[0]?.currency || '').toUpperCase());
      const voucherCurrency = sameCurrency ? paymentRows[0]?.currency || row.currency : baseCurrency;
      const voucherRate = sameCurrency ? Number(paymentRows[0]?.exchangeRate || 1) : 1;
      const voucherTotal = sameCurrency
        ? paymentRows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
        : paymentRows.reduce((sum, payment) => sum + Number(payment.baseAmount ?? toBaseAmount(Number(payment.amount || 0), payment.currency, Number(payment.exchangeRate || globalRate || 1))), 0);
      await previewSalesTransactionPDF({
        document: {
          ...row,
          number: receiptNumberLabel(row.number),
          customer: row.customer,
          amount: voucherTotal,
          total: voucherTotal,
          currency: voucherCurrency,
          exchangeRate: voucherRate,
          notes: `${row.notes || ''}${row.notes ? '\n' : ''}Documento aplicado: ${documentReference}`,
          items: paymentRows.map((payment) => ({
            description: `Pago ${paymentMethodLabel(String(payment.method || row.method).toUpperCase())}${receiptDocumentNumber(payment) ? ` · ${receiptDocumentNumber(payment)}` : isReceiptAdvance(payment) ? ' · ${favorTerms().Term}' : ''}${payment.reference ? ` · Ref. ${payment.reference}` : ''}`,
            quantity: 1,
            unitPrice: Number(payment.amount || 0),
            total: Number(payment.amount || 0),
            currency: payment.currency,
          })),
        },
        tenantName,
        formatAmount: formatConvertedAmount,
        tenantLogo: themeConfig?.logo,
        documentType: 'payment',
        format,
      });
      toast.success('Previsualización abierta. Descargá el PDF desde el visor del navegador.', { id: previewToastId });
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo abrir la previsualización', { id: previewToastId }); }
  };

  const handlePrintPaymentTicket = async (payment: PaymentReceived, copies = 1) => {
    const printToastId = toast.loading('Preparando el ticket de pago...');
    try {
      await printSalesPaymentTicket({
        payment,
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
        formatAmount: formatConvertedAmount,
        tenantLogo: themeConfig?.logo,
        baseCurrency,
        copies,
      });
      toast.success('Ticket abierto para imprimir.', { id: printToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo preparar el ticket de pago', { id: printToastId });
    }
  };

  const customerInvoices = invoices.filter((invoice) => !invoice.customerLoan);
  const customerLoans = invoices.filter((invoice) => invoice.customerLoan?.id);
  const payableDocuments = [...customerInvoices, ...debitNoteDocuments];

  const setPaymentDocument = (kind: 'invoice' | 'creditNote', id: string, override?: Partial<ReceivedPaymentLine>) => {
    const document = kind === 'invoice'
      ? invoices.find((invoice) => invoice.id === id)
      : paymentCredits.find((credit) => credit.id === id);
    const currentLine = { ...(paymentLines[0] || paymentLine('CASH')), ...override };
    const documentBalance = Number((document as any)?.balance ?? (document as any)?.total ?? 0);
    const isLoanPayment = kind === 'invoice' && localDoc.paymentTarget === 'LOAN';
    const sourceAmount = document
      ? isLoanPayment
        ? suggestCustomerLoanPayment(documentBalance, (document as Invoice).customerLoan?.nextInstallment)
        : documentBalance
      : 0;
    const amount = document
      ? Number(convertBetweenCurrencies(
        sourceAmount,
        (document as any).currency,
        currentLine.currency,
        Number((document as any).exchangeRate || globalRate),
        currentLine.exchangeRate,
      ).toFixed(getCurrencyDecimalPlaces()))
      : 0;
    const nextLines = paymentLines.length
      ? paymentLines.map((line, index) => index === 0 ? { ...line, ...override, amount } : line)
      : [{ ...currentLine, amount }];
    const credit = kind === 'creditNote' ? document as any : null;
    setPaymentLines(nextLines);
    setPartialPaymentEnabled(Boolean(isLoanPayment && isCustomerLoanPartialPayment(documentBalance, sourceAmount)));
    setLocalDoc({
      ...localDoc,
      paymentTarget: kind === 'creditNote' ? 'CREDIT' : localDoc.paymentTarget === 'LOAN' ? 'LOAN' : 'INVOICE',
      balanceApplicationType: '',
      ...(kind === 'invoice' && (document as Invoice | undefined)?.customerId && selectedSedeGroup ? { customerId: (document as Invoice).customerId } : {}),
      invoiceId: kind === 'invoice' ? id : '',
      creditNoteId: kind === 'creditNote' ? id : '',
      amount,
      currency: currentLine.currency,
      exchangeRate: currentLine.exchangeRate,
    });
  };

  const setPaymentTarget = (target: PaymentTarget) => {
    const nextIsGeneral = target === 'GENERAL_BALANCE';
    const currentLine = paymentLines[0] || paymentLine('CASH');
    const nextMethod = currentLine.method === 'CUSTOMER_BALANCE' ? 'CASH' : currentLine.method;
    const targetAmount = nextIsGeneral
      ? Number(convertBetweenCurrencies(paymentOpeningBalanceDue, baseCurrency, currentLine.currency, 1, Number(currentLine.exchangeRate || globalRate)).toFixed(getCurrencyDecimalPlaces()))
      : 0;
    const nextLine: ReceivedPaymentLine = {
      ...currentLine,
      method: nextMethod,
      amount: targetAmount,
      accountId: undefined,
      bankAccountId: undefined,
      reference: '',
      cardCommissionPercent: nextMethod === 'CARD' ? currentLine.cardCommissionPercent : 0,
      cardCommissionAmount: nextMethod === 'CARD' ? currentLine.cardCommissionAmount : 0,
      cardCommissionAccountId: nextMethod === 'CARD' ? currentLine.cardCommissionAccountId : undefined,
    };
    setPaymentLines([nextLine]);
    setMixedPaymentEnabled(false); setWithholding(emptyWithholding());
    setPartialPaymentEnabled(false);
    setLocalDoc({
      ...localDoc,
      paymentTarget: target,
      balanceApplicationType: nextIsGeneral ? 'GENERAL_BALANCE' : '',
      invoiceId: '',
      creditNoteId: '',
      amount: targetAmount,
    });
  };

  const closePaymentForm = () => { setTypedReceiptNumber(''); clearSalesEditorDraft(salesDraftStorageKey); localDocRef.current = null; setIsCreating(false); commitLocalDoc(null); setPaymentLines([]); setMixedPaymentEnabled(false); setWithholding(emptyWithholding()); setPartialPaymentEnabled(false); };
  // Pago a varias facturas dentro del mismo formulario: con una factura marcada rige el pago normal y con dos o más, el reparto de un solo recibo.
  const multiMembers = selectedSedeGroup && selectedSedeGroup.length > 1 ? selectedSedeGroup : customers.filter((customer) => customer.id === localDoc?.customerId);
  const multi = useMultiInvoicePayment({
    invoices: payableDocuments,
    groupMembers: multiMembers,
    customerId: String(localDoc?.customerId || ''),
    customerName: multiMembers[0]?.name || '',
    date: localDoc?.date || new Date().toISOString().split('T')[0],
    accountingRequired: salesAccountingRequired,
    receiptNumber: typedReceiptNumber,
    suggestedReceiptNumber,
    canTypeReceiptNumber,
    numberBlocked: Boolean(receiptAvailability.active && !receiptAvailability.data?.available),
    onDone: (ok) => {
      void queryClient.invalidateQueries({ queryKey: ['sales', 'payment-eligible-debit-notes', user?.tenantId] });
      onRefresh(); if (ok) closePaymentForm();
    },
  });
  const multiActive = multi.active;
  useEffect(() => { multi.reset(); },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [isCreating, localDoc?.paymentTarget, localDoc?.customerGroupKey, localDoc?.customerId]);
  const togglePickedInvoice = (invoice: Invoice, checked: boolean) => {
    const firstLine = paymentLines[0];
    const lineAmount = Number(firstLine?.amount || 0);
    if (multiActive) {
      const remaining = multi.selectedIds.filter((id) => id !== invoice.id);
      if (!checked && remaining.length === 1 && customerInvoices.some((item) => item.id === remaining[0])) {
        // Al volver a una sola factura se conserva el total que el usuario había escrito.
        const keep = multi.totalTyped && Number(multi.total) > 0 ? { amount: Number(multi.total), currency: (String(multi.payCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO') as 'USD' | 'NIO' } : null;
        const currency = String(multi.payCurrency).toUpperCase() === 'USD' ? 'USD' as const : 'NIO' as const;
        const carried = { method: multi.method as ReceivedPaymentLine['method'], bankAccountId: multi.bankAccountId, reference: multi.reference, currency, exchangeRate: paymentLineRate(currency) };
        multi.reset(); setPaymentDocument('invoice', remaining[0], carried);
        if (keep) setPaymentLines((current) => current.map((line, index) => index === 0 ? { ...line, amount: keep.amount, currency: keep.currency, exchangeRate: paymentLineRate(keep.currency) } : line));
        return;
      }
      multi.toggle(invoice, checked);
      return;
    }
    const current = String(localDoc?.invoiceId || '');
    if (!checked) { setPaymentDocument('invoice', ''); return; }
    // Una nota de débito siempre pasa al recibo por documentos, sola o junto a la factura ya marcada.
    if (debitNoteDocuments.some((item) => item.id === invoice.id)) {
      const first = customerInvoices.find((item) => item.id === current);
      const typedNow = lineAmount > 0 && Math.abs(lineAmount - Number(localDoc?.amount || 0)) > 0.005;
      multi.start(first ? [first, invoice] : [invoice], typedNow ? { amount: lineAmount, currency: String(firstLine?.currency || ''), method: String(firstLine?.method || ''), reference: String(firstLine?.reference || '') } : undefined, firstLine ? { method: String(firstLine.method || ''), bankAccountId: firstLine.bankAccountId, reference: String(firstLine.reference || ''), currency: String(firstLine.currency || '') } : undefined);
      setPaymentDocument('invoice', '');
      return;
    }
    if (current && current !== invoice.id) {
      const first = customerInvoices.find((item) => item.id === current);
      if (first) {
        // Un monto distinto al que se propuso solo (saldo de la factura) es un monto escrito por el usuario: no se reemplaza.
        const typedNow = lineAmount > 0 && Math.abs(lineAmount - Number(localDoc?.amount || 0)) > 0.005;
        multi.start([first, invoice], typedNow ? { amount: lineAmount, currency: String(firstLine?.currency || ''), method: String(firstLine?.method || ''), reference: String(firstLine?.reference || '') } : undefined, firstLine ? { method: String(firstLine.method || ''), bankAccountId: firstLine.bankAccountId, reference: String(firstLine.reference || ''), currency: String(firstLine.currency || '') } : undefined);
        setPaymentDocument('invoice', '');
        return;
      }
    }
    // Sin factura marcada todavía, un monto ya escrito se respeta al elegir la primera.
    const typedFirst = !current && lineAmount > 0 ? lineAmount : 0;
    setPaymentDocument('invoice', invoice.id);
    if (typedFirst > 0) setPaymentLines((lines) => lines.map((line, index) => index === 0 ? { ...line, amount: typedFirst } : line));
  };

  /** Pide la anulación de todos los cobros del recibo único; cada uno se anula cuando Contabilidad lo aprueba. */
  const [receiptToCancel, setReceiptToCancel] = useState<PaymentReceived | null>(null);
  const [receiptCancelReason, setReceiptCancelReason] = useState('Facturas incorrectas');
  const [cancellingReceipt, setCancellingReceipt] = useState(false);
  const pendingCancellationIds = new Set((cancellations.data || []).filter((request) => request.status === 'PENDING').map((request) => request.documentId));
  const receiptToCancelChildren = (receiptToCancel?.payments || []).filter((child) => child.isActive !== false && Number(child.amount || 0) > 0 && !pendingCancellationIds.has(child.id));
  const cancelWholeReceipt = guard('cancelWholeReceipt', async () => {
    if (!receiptToCancelChildren.length || receiptCancelReason.trim().length < 3) return false;
    setCancellingReceipt(true);
    // Una sola solicitud por recibo: al aprobarla, el sistema anula juntos todos sus cobros.
    const results = await Promise.allSettled([api.post('/order-cancellations', { documentType: 'PAYMENT_RECEIVED', documentId: receiptToCancelChildren[0].id, reason: receiptCancelReason.trim(), releaseNumber: releaseReceiptNumber })]);
    await queryClient.invalidateQueries({ queryKey: ['order-cancellations', 'PAYMENT_RECEIVED'] });
    setCancellingReceipt(false);
    const failed = results.find((result) => result.status === 'rejected') as PromiseRejectedResult | undefined;
    if (failed) {
      toast.error(failed.reason?.response?.data?.message || failed.reason?.message || 'No se pudo enviar la solicitud.');
      return false;
    }
    toast.success('Solicitud enviada a Contabilidad. El recibo todavía no está anulado.');
    setReceiptToCancel(null);
    return true;
  });

  const columns: ColumnDef<PaymentReceived>[] = [
    { key: 'number', header: 'N° Pago', width: '120px', render: (val, row) => <EditableDocumentNumber kind="payments" id={row.id} number={receiptNumberLabel(String(val || ''))} onSaved={() => onRefresh()}><span className="text-[11px] font-black font-mono text-muted-foreground/60">{displayReceiptNumber(String(val || '')) || '—'}</span></EditableDocumentNumber> },
    { key: 'customer', header: 'Cliente', headerExtra: <ColumnFilterMenu label="Cliente" options={distinctCustomers} selected={colFilters.state.customer?.values || []} onSelect={(values) => colFilters.setValues('customer', values)} sort={colFilters.state.customer?.sort || null} onSort={(sort) => colFilters.setSort('customer', sort)} />, render: (_, row) => <span className="text-[13px] font-bold text-foreground">{row.customer?.name || 'Cliente'}</span> },
    { key: 'date', header: 'Fecha', type: 'date', editable: (row: any) => canPerform('SALES_PAYMENTS', 'edit') && row.isActive !== false && Number(row.amount || 0) > 0 && !['CANCELLED', 'VOIDED'].includes(String(row.status || '').toUpperCase()), headerExtra: <ColumnFilterMenu label="Fecha" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />, render: (val, row) => {
      if (!val) return <span className="text-xs text-muted-foreground">Sin fecha</span>;
      return <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">{formatCivilDateTime(val, row.createdAt)}</span>;
    } },
    {
      key: 'amount', header: 'Monto', width: '150px', headerExtra: <ColumnFilterMenu label="Monto" sort={colFilters.state.amount?.sort || null} onSort={(sort) => colFilters.setSort('amount', sort)} />, render: (val, row) => (
        voidedOriginalAmount(row) > 0 ? (
          <span className="flex flex-col">
            <span className="text-[13px] font-black tabular-nums text-muted-foreground">{formatConvertedAmount(voidedOriginalAmount(row), row.currency, row.exchangeRate)}</span>
            <span className="text-[9px] font-black uppercase tracking-wider text-rose-600">Anulado</span>
          </span>
        ) : (
        <span className="text-[13px] font-black tabular-nums text-emerald-500">
          {formatConvertedAmount(Number(val || 0), row.currency, row.exchangeRate)}
        </span>))
    },
    { key: 'reference', header: 'Referencia / Documento', render: (val, row) => {
      const documentNumber = paymentDocumentNumber(row);
      const paymentReference = String(val || '').trim();
      const methodText = paymentMethodLabel(String(row.method || '').toUpperCase());
      const remissions = (row.remisionNumbers || []).filter(Boolean);
      // Un recibo puede juntar varios cobros (pago mixto): se listan los bancos distintos, sin contar la retención.
      const banks = [...new Set((row.payments?.length ? row.payments : [row])
        .filter((part) => String(part.method || '').toUpperCase() !== 'WITHHOLDING')
        .map((part) => part.bankAccount?.bankName || part.bankAccount?.accountNumber)
        .filter(Boolean))];
      return (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-xs font-bold text-primary">{row.receiptInvoices ? (row.receiptInvoices.some((item) => item.kind !== 'INVOICE') ? 'Varios documentos' : 'Varias facturas') : documentNumber || (row.balanceApplicationType === 'GENERAL_BALANCE' ? 'Abono al saldo general' : favorTerms().Term)}</span>
          {(documentNumber || (row as any).receiptInvoices || row.balanceApplicationType !== 'GENERAL_BALANCE') && paymentReference && <span className="text-[10px] text-muted-foreground">Ref. {paymentReference} · {methodText}</span>}
          {banks.length > 0 && <span className="max-w-[220px] whitespace-normal break-words text-[10px] font-bold text-foreground">Banco: {banks.join(', ')}</span>}
          {(row as any).receiptInvoices && <span className="text-[10px] font-black text-emerald-700">Recibo único · {voidedOriginalAmount(row) > 0 ? <span className="text-muted-foreground">{formatCurrencyAmount(voidedOriginalAmount(row), row.currency || baseCurrency)}</span> : formatCurrencyAmount(row.amount, row.currency || baseCurrency)}</span>}
          {remissions.length > 0 && <span className="max-w-[220px] whitespace-normal break-words text-[10px] text-muted-foreground">Remisión: {remissions.join(', ')}</span>}
        </div>
      );
    } },
    {
      key: 'sourceType', header: 'Origen', width: '180px', render: (_val, row) => {
        const receiptInvoices = row.receiptInvoices;
        if (receiptInvoices) {
          const advance = Number((row as any).receiptAdvance || 0);
          return (
            <div className="flex min-w-0 flex-col gap-1">
              <Badge className="w-fit border-none bg-primary/10 px-2 py-0.5 text-[9px] font-black text-primary">{receiptInvoices.some((item) => item.kind !== 'INVOICE') ? 'Varios documentos' : 'Varias facturas'}</Badge>
              {receiptInvoices.map((item) => <span key={`${item.kind}:${item.number}`} className="text-[10px] text-muted-foreground">{item.number} · <b>{item.concept === 'CANCELA' ? 'Cancela' : 'Abona'}</b> · {(() => { const voided = Number(item.amount || 0) === 0 ? (row.payments || []).filter((part) => item.paymentIds.includes(part.id)).reduce((sum, part) => sum + Number(part.cancelledAmount || 0), 0) : 0; return voided > 0 ? <span>{formatCurrencyAmount(voided, row.currency || baseCurrency)}</span> : formatCurrencyAmount(item.amount, row.currency || baseCurrency); })()}{item.remissions.length ? ` · Rem. ${item.remissions.join(', ')}` : ''}</span>)}
              {advance > 0 && <span className="text-[10px] font-bold text-amber-700">Anticipa · {formatCurrencyAmount(advance, row.currency || baseCurrency)}</span>}
            </div>
          );
        }
        if (isLoanPayment(row)) return <Badge variant="secondary">Préstamo</Badge>;
        if (row.creditNote?.number) return <Badge className="border-none bg-primary/10 px-2 py-0.5 text-[9px] font-black text-primary">Crédito</Badge>;
        if (row.debitNoteNumber) return <Badge className="border-none bg-amber-500/10 px-2 py-0.5 text-[9px] font-black text-amber-700">Nota de débito</Badge>;
        if (!row.invoice?.number) return row.balanceApplicationType === 'GENERAL_BALANCE'
          ? <span className="text-xs text-muted-foreground">Saldo general</span>
          : Number(row.amount) > 0
            ? <Badge className="border-none bg-amber-500/10 px-2 py-0.5 text-[9px] font-black text-amber-700">{favorTerms().Term}</Badge>
            : <span className="text-xs text-muted-foreground">Sin documento</span>;
          const isCashSale = String(row.invoice?.sourceType ?? row.sourceType ?? '').toUpperCase() === 'CASH_SALE'
            || Boolean(row.invoice?.cashSessionId ?? row.cashSessionId)

          const invoiceStatus = String(row.invoice?.status || '').toUpperCase();
          const invoiceCancelled = invoiceStatus === 'CANCELLED';
          const invoiceVoided = invoiceStatus === 'VOIDED';
          const annulmentPending = (cancellations.data || []).some((request) => request.documentId === row.id && request.status === 'PENDING');
          return (
          <div className="flex min-w-0 flex-col items-start gap-1">
          <Badge
            className={cn(
              'border-none px-2 py-0.5 text-[9px] font-black',
               'bg-primary/10 text-primary',
            )}
          >
            {isCashSale ? 'Facturación por caja' : 'Factura normal'}
          </Badge>
          {isVoidedReceipt(row) && <Badge className="border-none bg-rose-500/10 px-2 py-0.5 text-[9px] font-black text-rose-700">Anulado</Badge>}
          <Badge className={cn('border-none px-2 py-0.5 text-[9px] font-black', (row as any).concept === 'CANCELA' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-sky-500/10 text-sky-700')}>{(row as any).concept === 'CANCELA' ? 'Cancela la factura' : 'Abona a la factura'}</Badge>
          {invoiceCancelled && <Badge className="border-none bg-rose-500/10 px-2 py-0.5 text-[9px] font-black text-rose-700">Factura cancelada</Badge>}
          {invoiceVoided && <Badge className="border-none bg-rose-500/10 px-2 py-0.5 text-[9px] font-black text-rose-700">Factura anulada</Badge>}
          {annulmentPending && <Badge className="border-none bg-amber-500/10 px-2 py-0.5 text-[9px] font-black text-amber-700">Anulación pendiente</Badge>}
          </div>
        );
      }
    },
    {
      key: 'method', header: 'Método', width: '160px',
      render: (val, row) => {
        const method = paymentMethodLabel(String(val || '').toUpperCase());
        return <div className="flex min-w-0 flex-col items-start gap-1"><Badge variant="outline" className="text-[9px] font-black uppercase tracking-widest px-2 py-0.5 border-none shadow-none bg-blue-500/10 text-blue-500">{method}</Badge><span className="text-[9px] font-bold text-muted-foreground">{row.paymentLabel || 'Pago único'}{row.paymentCount && row.paymentCount > 1 ? ` · ${row.paymentCount} movimientos` : ''}</span></div>;
      }
    },
  ];

  const paymentMethodCounts = hasColumnValueFilters
    ? fallbackFilteredSummaryRows.reduce((acc, payment) => {
      // Un pago mixto se representa como una fila agrupada en la tabla, pero sus
      // métodos reales viven en `payments`. El KPI debe contar esas líneas y no
      // la etiqueta sintética MIXED del grupo.
      const movements = payment.payments?.length ? payment.payments : [payment];
      movements
        .filter((movement) => movement.isActive !== false)
        .forEach((movement) => {
          const method = String(movement.method || '').trim().toUpperCase();
          if (method) acc[method] = (acc[method] || 0) + 1;
        });
      return acc;
    }, {} as Record<string, number>)
    : (activeSummary?.methodCounts || []).reduce((acc, method) => {
      if (method.method) acc[method.method] = method.count;
      return acc;
    }, {} as Record<string, number>);

  const rawMainMethod = Object.entries(paymentMethodCounts)
    .sort(([methodA, countA], [methodB, countB]) => countB - countA || methodA.localeCompare(methodB))[0]?.[0] || 'SIN_DATOS';
  const mainMethod = rawMainMethod === 'SIN_DATOS' ? 'Sin datos' : paymentMethodLabel(rawMainMethod);

  const totalCollectedInDisplayCurrency = hasColumnValueFilters
    ? fallbackFilteredSummaryRows.reduce(
      (acc, payment) => acc + (payment.baseAmount !== null && payment.baseAmount !== undefined
        ? Number(payment.baseAmount)
        : toBaseAmount(payment.amount || 0, payment.currency, payment.exchangeRate || globalRate)),
      0,
    )
    : Number(activeSummary?.baseTotal || 0);
  const originalCollectedAmounts = hasColumnValueFilters
    ? summarizeAmountsByCurrency(
      fallbackFilteredSummaryRows.flatMap((payment) => payment.payments?.length ? payment.payments.filter((movement) => movement.isActive !== false) : payment.isActive === false ? [] : [payment]),
      (payment) => Number(payment.amount || 0),
      (payment) => payment.currency,
      baseCurrency,
    )
    : activeSummary?.currencyBreakdown || [];

  const detailDocument = detailPayment?.invoice || detailPayment?.creditNote?.invoice || detailPayment?.creditNote;
  const detailIsInvoice = Boolean(detailPayment?.invoice || detailPayment?.creditNote?.invoice);
  const detailDocumentLabel = detailIsInvoice ? 'de la factura' : 'del crédito';
  const detailCharges = getSalesAdditionalCharges(detailDocument).filter((charge) => charge.amount > 0.001);
  const detailTotal = Number(detailDocument?.total || 0);
  const detailBalance = Math.max(0, Number(detailDocument?.balance ?? detailTotal - Number(detailDocument?.amountPaid || 0)));
  const detailPaid = detailTotal > 0 ? Math.min(detailTotal, Math.max(0, detailTotal - detailBalance)) : 0;
  const detailFinancialRows = [
    { label: 'Subtotal', amount: Math.max(0, Number(detailDocument?.subtotal || 0)) },
    { label: 'Descuento', amount: Math.max(0, Number(detailDocument?.discountAmount || 0)), negative: true },
    { label: 'IVA', amount: Math.max(0, Number(detailDocument?.taxAmount || 0)) },
    ...detailCharges.map((charge) => ({ label: charge.description || 'Coste extra', amount: charge.amount, negative: false })),
  ].filter((row) => row.amount > 0.001);
  const showDetailFinancials = Boolean(detailDocument && (detailFinancialRows.length || detailTotal > 0));
  const detailCurrency = String(detailDocument?.currency || detailPayment?.currency || baseCurrency).toUpperCase();
  const detailRate = Number(detailDocument?.exchangeRate || detailPayment?.exchangeRate || 1) || 1;
  const detailIsCreditSettled = Boolean(detailPayment?.creditNoteId || detailPayment?.creditNote)
    && String(detailPayment?.creditNote?.status || detailPayment?.invoice?.status || '').toUpperCase() === 'PAID';
  const detailDocumentStatus = detailPayment?.invoice?.status || detailPayment?.creditNote?.status;

  // ─── INLINE FORM ────────────────────────────────────────────────────
  if (isCreating && localDoc) {
    return (
      <div className="space-y-6 animate-in slide-in-from-right duration-300" data-tour="sales-form-title">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={closePaymentForm} className="rounded-full"><ChevronLeft className="size-5" /></Button>
            <div>
              <h2 className="nh-module-title">Registrar Pago</h2>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Completar datos del pago recibido</p>
            </div>
          </div>
          <SalesActionTooltips documentLabel="pago recibido"><div className="flex items-center gap-3" data-tour="sales-form-actions">
            <SalesViewTutorial view="payments" context="form" />
            {canPerform('SALES_PAYMENTS', 'pay') && !multiActive && (
            <Button className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6" onClick={handleSave} disabled={withholdingBlocked || paymentCustomerFavorExceeded || (paymentGeneralBalanceExceeded && !(paymentSurplusBase > 0 && paymentGeneralBalanceExceededBase <= paymentSurplusBase + 0.01)) || paymentChangeUnsupported || Boolean(cashRegisterId && (cashLoading || !cashSession)) || (Boolean(linkedPaymentDocument) && paymentRemainingBase > 0.01 && (!partialPaymentEnabled || !paymentPartialCreditFits)) || !paymentLines.some((line) => Number(line.amount || 0) > 0) || paymentLines.some((line) => requiresPaymentReference(line.method) && !String(line.reference || '').trim()) || (salesAccountingRequired && paymentLines.some((line) => requiresManualPaymentAccount(line.method) && !line.accountId)) || (salesAccountingRequired && paymentLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId))}>
              Confirmar Pago
            </Button>
            )}
          </div></SalesActionTooltips>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <div className="min-w-0 space-y-4">
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-data">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información del Pago</p>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-3 text-sm">
                <div><p className="text-[10px] text-muted-foreground mb-1">Cliente</p>
                  <Combobox 
                    options={[...customerSedeGroups.entries()].flatMap(([key, members]) => members.length > 1
                      ? [{ label: `${members[0].name} (${members.length} sedes)`, value: `group:${key}`, description: members.map((member) => member.companyName || member.name).join(' · ') }]
                      : members.map(c => ({ label: getCustomerDisplayName(c), value: c.id, description: getCustomerPickerDescription(c) || 'Sin datos adicionales' })))
                      .sort((a, b) => String(a.label).localeCompare(String(b.label)))}
                    value={localDoc.customerGroupKey && (customerSedeGroups.get(String(localDoc.customerGroupKey))?.length || 0) > 1 ? `group:${localDoc.customerGroupKey}` : localDoc.customerId} 
                    onChange={(val) => { const groupKey = String(val).startsWith('group:') ? String(val).slice(6) : ''; const groupMembers = groupKey ? customerSedeGroups.get(groupKey) : undefined; setLocalDoc({ ...localDoc, customerId: groupMembers?.[0]?.id || val, customerGroupKey: groupKey, paymentTarget: 'ADVANCE', balanceApplicationType: '', invoiceId: '', creditNoteId: '', amount: 0 }); setPaymentLines((current) => current.map((line, index) => index === 0 ? { ...line, amount: 0 } : line)); }}
                    placeholder="Seleccionar Cliente" 
                  /></div>
                {reservedNumber && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/[0.05] p-3 text-xs col-span-full">
                    <p>Este pago usará el número reservado <strong className="font-mono">{reservedNumber.number}</strong>.</p>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setReservedNumber(null)}>Quitar</Button>
                  </div>
                )}
                {!reservedNumber && canTypeReceiptNumber && paymentLines.length <= 1 && (
                  <div className="col-span-full">
                    <p className="text-[10px] text-muted-foreground mb-1">Número de recibo</p>
                    <Input
                      value={typedReceiptNumber}
                      onChange={(event) => setTypedReceiptNumber(event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))}
                      onBlur={() => { if (!typedReceiptNumber.trim() && suggestedReceiptNumber) setTypedReceiptNumber(suggestedReceiptNumber); }}
                      placeholder={suggestedReceiptNumber || 'Automático'}
                      maxLength={30}
                      aria-label="Número del recibo"
                      className="h-9 font-mono font-bold uppercase"
                    />
                    <NumberAvailabilityFeedback check={receiptAvailability} hideAvailable />
                    {suggestedReceiptNumber && <p className="mt-1 text-[10px] text-muted-foreground">Siguiente: <strong className="font-mono text-foreground">{suggestedReceiptNumber}</strong></p>}
                  </div>
                )}
                <div><p className="text-[10px] text-muted-foreground mb-1">Destino del pago</p>
                  <Select value={localDoc.paymentTarget || (localDoc.invoiceId ? 'INVOICE' : localDoc.creditNoteId ? 'CREDIT' : isGeneralBalancePayment ? 'GENERAL_BALANCE' : 'ADVANCE')} onValueChange={(value) => setPaymentTarget(value as PaymentTarget)}>
                    <SelectTrigger className="h-9 w-full min-w-0 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="ADVANCE">{favorTerms().Term} del cliente</SelectItem><SelectItem value="GENERAL_BALANCE">Abono al saldo general</SelectItem><SelectItem value="INVOICE">Factura</SelectItem><SelectItem value="CREDIT">Crédito</SelectItem>{canCollectLoans && <SelectItem value="LOAN">Préstamo</SelectItem>}</SelectContent>
                  </Select>
                </div>
                {localDoc.paymentTarget === 'LOAN' && <div><p className="text-[10px] text-muted-foreground mb-1">{localDoc.paymentTarget === 'LOAN' ? 'Préstamo pendiente' : 'Factura pendiente'}</p>
                  <Combobox options={(localDoc.paymentTarget === 'LOAN' && canCollectLoans ? customerLoans : localDoc.paymentTarget === 'INVOICE' ? customerInvoices : []).map(i => ({
                    label: `${i.customerLoan?.number || i.number}${selectedSedeGroup ? ` · ${(customers.find((customer) => customer.id === i.customerId)?.companyName) || ''}` : ''} — ${formatConvertedAmount(Number(i.balance || 0), i.currency, i.exchangeRate)} pend.`,
                    value: i.id,
                  }))}
                    value={localDoc.invoiceId} onChange={(val) => setPaymentDocument('invoice', val)}
                    placeholder={localDoc.paymentTarget === 'LOAN' ? 'Selecciona un préstamo' : 'Selecciona una factura'}
                    disabled={!localDoc.customerId || paymentInvoicesQuery.isLoading}
                    emptyMessage={paymentInvoicesQuery.isError ? 'No se pudieron cargar los saldos pendientes.' : 'El cliente no tiene saldos pendientes de este tipo.'} /></div>}
                {linkedLoanId && (linkedPaymentDocument as Invoice)?.customerLoan?.nextInstallment && <div className="rounded-xl border border-primary/15 bg-primary/[0.04] p-3 text-xs col-span-full">
                  <p className="font-bold text-foreground">Próxima cuota sugerida: #{(linkedPaymentDocument as Invoice).customerLoan?.nextInstallment?.installmentNumber} · {formatConvertedAmount(Number((linkedPaymentDocument as Invoice).customerLoan?.nextInstallment?.remainingAmount || 0), (linkedPaymentDocument as any).currency, (linkedPaymentDocument as any).exchangeRate)}</p>
                  <p className="mt-1 text-muted-foreground">Vence el {(linkedPaymentDocument as Invoice).customerLoan?.nextInstallment?.dueDate}. El monto inicia con esta cuota y puedes cambiarlo. Saldo total pendiente: {formatConvertedAmount(Number((linkedPaymentDocument as any).balance || 0), (linkedPaymentDocument as any).currency, (linkedPaymentDocument as any).exchangeRate)}.</p>
                </div>}
                {localDoc.paymentTarget === 'CREDIT' && <div><p className="text-[10px] text-muted-foreground mb-1">Crédito pendiente</p>
                  <Combobox options={paymentCredits.filter((credit) => credit.customerId === localDoc.customerId && ['ACTIVE', 'ISSUED', 'PARTIAL', 'APPLIED'].includes(String(credit.status || '').toUpperCase()) && Number(credit.balance ?? credit.total ?? 0) > 0).map((credit) => ({
                    label: `${credit.number} — ${formatConvertedAmount(Number(credit.balance ?? credit.total ?? 0), credit.currency, credit.exchangeRate)} pend.`,
                    value: credit.id,
                  }))}
                    value={localDoc.creditNoteId} onChange={(val) => setPaymentDocument('creditNote', val)} placeholder="Selecciona un crédito"
                    disabled={!localDoc.customerId || paymentCreditsQuery.isLoading}
                    emptyMessage={paymentCreditsQuery.isError ? 'No se pudieron cargar los créditos pendientes.' : 'El cliente no tiene créditos pendientes.'} /></div>}
                {isGeneralBalancePayment && <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-3 col-span-full">
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">Saldo general pendiente</p>
                  <p className="mt-1 text-sm font-black tabular-nums text-foreground">{formatConvertedAmount(paymentOpeningBalanceDue, baseCurrency)}</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">Este abono se aplicará al saldo general importado y no a una factura ni a un crédito.</p>
                  {paymentGeneralBalanceExceeded && !(paymentSurplusBase > 0) && <p className="mt-2 text-[10px] font-bold text-rose-600 dark:text-rose-400">El importe supera el saldo general disponible.</p>}
                </div>}
                <div><p className="text-[10px] text-muted-foreground mb-1">Fecha</p>
                  <Input type="date" value={localDoc.date} onChange={(e) => setLocalDoc({ ...localDoc, date: e.target.value })} className="h-8 text-xs" /></div>
              </div>
            </CardContent>
          </Card>
          {localDoc.paymentTarget === 'INVOICE' && localDoc.customerId && (<>
            <Card className="rounded-2xl border-border/50" data-tour="sales-form-invoices">
              <CardContent className="space-y-3 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">{debitNoteDocuments.length ? 'Facturas y notas de débito pendientes' : 'Facturas pendientes'}</p>
                  <Badge variant="outline" className="text-[10px] font-black uppercase tracking-widest">{multiActive ? `${multi.selectedIds.length} marcadas · un solo recibo` : localDoc.invoiceId ? '1 marcada' : 'Sin marcar'}</Badge>
                </div>
                {paymentInvoicesQuery.isLoading || paymentDebitNotesQuery.isLoading
                  ? <p className="text-xs text-muted-foreground">Buscando facturas pendientes…</p>
                  : paymentInvoicesQuery.isError
                    ? <p role="alert" className="text-xs text-destructive">No se pudieron cargar los saldos pendientes.</p>
                    : <>
                      {paymentDebitNotesQuery.isError && <p role="alert" className="text-xs text-destructive">No se pudieron cargar las notas de débito pendientes.</p>}
                      <InvoicePickList m={multi} invoices={payableDocuments} singleId={String(localDoc.invoiceId || '')} onToggle={togglePickedInvoice} showSede={Boolean(selectedSedeGroup && selectedSedeGroup.length > 1)} />
                    </>}
              </CardContent>
            </Card>
            <PendingCreditNotes customerIds={queryCustomerIds} onApplied={() => { void paymentInvoicesQuery.refetch(); onRefresh(); }} />
          </>)}
          </div>

          {multiActive ? (
            <Card className="rounded-2xl border-primary/30" data-tour="sales-form-summary">
              <CardContent className="space-y-3 p-6">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Recibo</p>
                <MultiInvoiceReceiptPanel m={multi} />
              </CardContent>
            </Card>
          ) : (
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-summary">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Monto</p>
              <div className="space-y-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Formas de pago</p>
                    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                      {linkedPaymentDocument && <label
                        className={cn(
                          'flex items-center gap-2 text-[10px] font-black uppercase tracking-widest',
                          paymentPartialCreditFits ? 'cursor-pointer text-muted-foreground' : 'cursor-not-allowed text-muted-foreground/50',
                        )}
                        title={!paymentPartialCreditFits ? 'El saldo restante supera el crédito disponible del cliente' : undefined}
                      >
                        <Switch checked={paymentPartialActive} onCheckedChange={setPartialPaymentEnabled} disabled={!paymentPartialCreditFits} aria-label="Activar pago parcial" />
                        Pago parcial
                      </label>}
                      <label className="flex cursor-pointer items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                        <Switch
                          checked={mixedPaymentEnabled}
                          onCheckedChange={(checked) => {
                            setMixedPaymentEnabled(checked);
                            if (!checked) setPaymentLines((current) => current.slice(0, 1));
                          }}
                          aria-label="Activar pago mixto"
                        />
                        Pago mixto
                      </label>
                    </div>
                  </div>
                  {linkedPaymentDocument && paymentRemainingBase > 0.01 && !paymentPartialCreditFits && !paymentHasActiveCredit && <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">El saldo restante supera el crédito disponible del cliente. Reduce el monto del pago para habilitar Pago parcial.</p>}
                  {paymentLines.map((line, index) => (
                    <div key={`${index}-${line.method}`} className="rounded-xl border border-border/60 bg-background/70 p-3">
                      <div className="flex flex-wrap items-start gap-2">
                        <div className="min-w-[9rem] flex-[2_1_9rem]"><p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Método</p><Select value={line.method} onValueChange={(nextMethod) => handlePaymentMethodChange(index, nextMethod as ReceivedPaymentLine['method'])}><SelectTrigger size="sm" className="h-9 w-full rounded-lg border-input bg-background px-2 text-xs font-bold uppercase"><SelectValue /></SelectTrigger><SelectContent>{methodOptions.filter((method) => method.value !== 'CUSTOMER_BALANCE' || (!linkedLoanId && !isGeneralBalancePayment && paymentCustomerFavorBase > 0.01 && Boolean(localDoc.invoiceId || localDoc.creditNoteId))).map((method) => <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>)}</SelectContent></Select></div>
                        <CurrencySelector className="min-w-[8rem] flex-[1_1_8rem]" value={line.currency} baseCurrency={baseCurrency} exchangeRate={globalRate} label="Moneda" disabled={line.method === 'CUSTOMER_BALANCE'} onChange={(nextCurrency) => setPaymentLines((current) => current.map((item, itemIndex) => {
                          if (itemIndex !== index) return item;
                          const previousRate = item.currency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate);
                          const nextRate = paymentLineRate(nextCurrency);
                          return { ...item, amount: Number(convertBetweenCurrencies(Number(item.amount || 0), item.currency, nextCurrency, previousRate, nextRate).toFixed(getCurrencyDecimalPlaces())), currency: nextCurrency, exchangeRate: nextRate, bankAccountId: undefined, cardCommissionPercent: 0, cardCommissionAmount: 0, cardCommissionAccountId: undefined };
                        }))} />
                        <div className="min-w-[8rem] flex-[1_1_8rem]"><p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto ({getCurrencySymbol(line.currency)})</p><Input type="number" min="0" step="0.01" value={(singleMoneyLineWithholding ? displayedLineAmount(line.amount, withholdingActive ? withholding : null, getCurrencyDecimalPlaces()) : line.amount) || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => { if (itemIndex !== index) return item; const typed = Number(event.target.value) || 0; const nextAmount = singleMoneyLineWithholding ? storedFromDisplayedAmount(typed, withholdingActive ? withholding : null, getCurrencyDecimalPlaces()) : typed; return { ...item, amount: nextAmount, cardCommissionAmount: isCardPaymentMethod(item.method) ? calculateCardCommission(nextAmount, Number(item.cardCommissionPercent || 0)) : item.cardCommissionAmount }; }))} className="h-9 text-xs tabular-nums"  currencyPrecision/></div>
                        <Button type="button" variant="ghost" size="icon" disabled={paymentLines.length === 1} onClick={() => setPaymentLines((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Eliminar medio de pago" className="mt-[19px] size-9 shrink-0 text-muted-foreground hover:text-rose-500"><Trash2 className="size-4" /></Button>
                      </div>
                      {linkedPaymentDocument && line.currency !== linkedDocumentCurrency && <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente pendiente: {formatExplicitAmount(convertBetweenCurrencies(paymentRemainingBase, baseCurrency, line.currency, 1, Number(line.exchangeRate || globalRate || 1)), line.currency)}</p>}
                      {line.method === 'CUSTOMER_BALANCE' && <p className="mt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Disponible a favor: {formatConvertedAmount(paymentCustomerFavorBase, baseCurrency)}. Puedes aplicar solo una parte.</p>}
                      {(salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(line.method, true) && <BankAccountSelect currency={line.currency} allowUnlinked={!salesAccountingRequired && salesFinanceEnabled} required={salesAccountingRequired} endpoint="/bank-accounts/payment-options" value={line.bankAccountId} onChange={(bankAccountId) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, bankAccountId } : item))} onAccountSelect={(account) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: account?.cardCommissionPercent || 0, cardCommissionAmount: isCardPaymentMethod(item.method) ? calculateCardCommission(Number(item.amount || 0), account?.cardCommissionPercent || 0) : 0, cardCommissionAccountId: account?.cardCommissionAccountId || undefined } : item))} label={salesAccountingRequired ? 'Banco global de destino' : 'Banco destino (opcional)'} className="mt-2" />}
                      {isCardPaymentMethod(line.method) && !salesAccountingRequired && <label className="mt-2 block max-w-40 text-[10px] font-bold text-muted-foreground">Comisión de tarjeta (%)<Input type="number" min="0" max="100" step="0.01" value={line.cardCommissionPercent || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: Number(event.target.value) || 0, cardCommissionAmount: calculateCardCommission(Number(item.amount || 0), Number(event.target.value) || 0) } : item))} className="mt-1 h-9" /></label>}
                      {isCardPaymentMethod(line.method) && (line.bankAccountId || !salesAccountingRequired) && Number(line.cardCommissionPercent || 0) > 0 && (
                        <div className="mt-2 flex items-center gap-3 rounded-lg border border-purple-500/20 bg-purple-500/5 px-3 py-2 text-[10px]">
                          <span className="font-black uppercase tracking-widest text-purple-600">Comisión:</span>
                          <span className="font-mono font-bold">{formatCommissionPercent(line.cardCommissionPercent)}</span>
                          <span className="text-muted-foreground">|</span>
                          <span className="font-black uppercase tracking-widest text-muted-foreground">Monto:</span>
                          <span className="font-mono font-bold text-purple-600">{formatExplicitAmount(Number(line.cardCommissionAmount || calculateCardCommission(Number(line.amount || 0), Number(line.cardCommissionPercent || 0))), line.currency)}</span>
                        </div>
                      )}
                      {hasPaymentReferenceField(line.method) && <div className="mt-2"><Label htmlFor={`received-payment-reference-${index}`} required={requiresPaymentReference(line.method)} className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Referencia</Label><Input id={`received-payment-reference-${index}`} value={line.reference || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} placeholder="Transferencia, voucher o cheque..." required={requiresPaymentReference(line.method)} className="h-9 text-xs" /><PaymentReferenceAvailability reference={line.reference || ''} /></div>}
                    </div>
                  ))}
                  {!linkedPaymentDocument && localDoc.customerId && <CustomerCouponRow customerId={localDoc.customerId} hint="Selecciona una factura para poder usarlos." />}
                  {linkedPaymentDocument && !linkedLoanId && <CustomerFavorPanel
                    lines={paymentLines}
                    onChange={setPaymentLines}
                    availableBase={paymentCustomerFavorBase}
                    customerId={localDoc.customerId}
                    balanceBase={linkedDocumentBalanceBase}
                    baseCurrency={baseCurrency}
                    globalRate={globalRate}
                    getBaseAmount={getPaymentLineBase}
                    createLine={(method, amount, currency, exchangeRate) => ({ ...paymentLine(method), amount, currency, exchangeRate })}
                    surplusAllowed={favorSurplusEnabled && Boolean(localDoc.customerId)}
                  />}
                  {withholdingAvailable && <PaymentWithholdingFields
                    value={withholding}
                    onChange={setWithholding}
                    entered={withholdingEntered}
                    currency={withholdingCurrency}
                    idPrefix="received-payment-withholding"
                  />}
                  {withholdingEnabled && withholdingMixedCurrency && <p role="alert" className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Con retención, todas las formas de pago deben estar en la misma moneda.</p>}
                  {withholdingExceedsBalance && <p role="alert" className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Con retención, lo aplicado no puede superar el saldo pendiente de la factura. Reduce el monto.</p>}
                  {mixedPaymentEnabled && <Button type="button" variant="outline" className="w-full rounded-xl border-dashed text-[10px] font-black uppercase tracking-widest" onClick={() => setPaymentLines((current) => [...current, paymentLine('CASH')])}><Plus className="mr-2 size-4" /> Agregar pago mixto</Button>}
                  <div className="flex items-center justify-between border-t border-border/50 pt-3 text-xs"><span className="font-black uppercase tracking-widest text-muted-foreground">Total aplicado (base)</span><span className="font-black text-primary">{formatConvertedAmount(paymentTotalBase, baseCurrency)}</span></div>
                  {customerAdvances && !linkedPaymentDocument && !isGeneralBalancePayment && localDoc.customerId && <p className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-3 text-xs" data-testid="payment-advance-note">Este cobro no tiene factura: quedará como <strong>{favorTerms().term}</strong> del cliente. En sus próximas ventas se aplica eligiendo «{favorTerms().Term}».</p>}
                  {isGeneralBalancePayment && paymentSurplusBase > 0 && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">{formatConvertedAmount(paymentSurplusBase, baseCurrency)} de sobrante irá al {favorTerms().term} del cliente (no se da vuelto).</p>}
                  {isGeneralBalancePayment && <div className="flex items-center justify-between text-xs"><span className="font-black uppercase tracking-widest text-muted-foreground">Pendiente general después del abono</span><span className={cn('font-black tabular-nums', paymentGeneralBalanceExceeded ? 'text-rose-600' : 'text-amber-600')}>{formatConvertedAmount(paymentGeneralBalanceRemainingBase, baseCurrency)}</span></div>}
                  {linkedPaymentDocument && <div className="flex items-center justify-between text-xs"><span className="font-black uppercase tracking-widest text-muted-foreground">Aplicado en documento</span><span className="font-black text-primary">{formatExplicitAmount(paymentTotalInDocumentCurrency, linkedDocumentCurrency)}</span></div>}
                   {linkedPaymentDocument && <div className="flex items-center justify-between text-xs"><span className={cn("font-black uppercase tracking-widest", paymentSettlementLabel === 'Pendiente' ? 'text-amber-600' : 'text-muted-foreground')}>{paymentSettlementLabel}</span><span className={cn("font-black", paymentSettlementLabel === 'Pendiente' ? 'text-amber-600' : 'text-emerald-600 dark:text-emerald-400')}>{formatConvertedAmount(paymentSettlementLabel === 'Pendiente' ? paymentRemainingBase : paymentChangeBase, baseCurrency)}</span></div>}
                  {linkedPaymentDocument && <div className="flex items-center justify-between text-xs"><span className="text-muted-foreground">Equivalente en documento</span><span className="font-black">{formatExplicitAmount(paymentRemainingBase > 0.01 ? paymentRemainingInDocumentCurrency : paymentChangeInDocumentCurrency, linkedDocumentCurrency)}</span></div>}
                  {!linkedPaymentDocument && <div className="flex items-center justify-between gap-3 text-xs"><span className="font-black uppercase tracking-widest text-muted-foreground">Destino</span><span className="text-right font-black text-muted-foreground">{isGeneralBalancePayment ? 'Abono al saldo general del cliente' : favorTerms().Term + ' de cliente'}</span></div>}
                   {paymentCashChangeBase > 0.01 && <p className={cn("rounded-lg px-3 py-2 text-[10px] font-bold", paymentChangeUnsupported ? 'bg-rose-500/10 text-rose-600' : 'bg-emerald-500/10 text-emerald-600')}>{paymentChangeUnsupported ? 'No se puede dar vuelto de una tarjeta, transferencia o banco. El excedente debe ser efectivo.' : `Vuelto por dar: ${formatConvertedAmount(paymentCashChangeBase, baseCurrency)} · efectivo disponible: ${formatConvertedAmount(paymentCashBase, baseCurrency)}`}</p>}
                </div>
                {linkedPaymentDocument && <div className="space-y-2 rounded-xl border border-border/60 bg-muted/10 p-3">
                  <div className="flex items-center justify-between gap-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Caja (opcional)</p>{cashSession && <span className="text-[10px] font-black text-emerald-600">Abierta</span>}</div>
                  {cashRegisters.length > 0 ? <Select value={cashRegisterId || '__none__'} onValueChange={(value) => setCashRegisterId(value === '__none__' ? '' : value)} disabled={cashLoading}><SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Selecciona la caja donde se recibió el pago" /></SelectTrigger><SelectContent><SelectItem value="__none__">Sin caja</SelectItem>{cashRegisters.map((register) => <SelectItem key={register.id} value={register.id}>{register.name} · {register.code}</SelectItem>)}</SelectContent></Select> : <p className="text-[10px] font-medium text-muted-foreground">Sin caja abierta. El pago se registrará sin movimiento en Control de Caja.</p>}
                  {cashRegisterId && !cashSession && !cashLoading && <p className="text-[10px] text-rose-600">La caja seleccionada no tiene una sesión abierta disponible.</p>}
                </div>}
                <div>
                  <p className="text-[10px] text-muted-foreground mb-1">Notas</p>
                  <textarea value={localDoc.notes} onChange={(e) => setLocalDoc({ ...localDoc, notes: e.target.value })}
                    className="w-full h-16 rounded-md border border-input bg-background px-3 py-2 text-sm resize-none" placeholder="Notas del pago..." />
                </div>
              </div>
            </CardContent>
          </Card>
          )}
        </div>


      </div>
    );
  }

  // ─── TABLE VIEW ─────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div><div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title text-foreground" data-tour="sales-list-title">Pagos Recibidos</h2><SalesViewTutorial view="payments" /></div>
      </div>
      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        {/* Una sola cuadrícula: todas las tarjetas tienen el mismo ancho y alto. */}
        <div className="grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-4 2xl:grid-cols-5">
        {!summaryAvailable
          ? <SalesKpiCard title="Total Recaudado" value="—" sub="en el período" icon={TrendingUp} color="text-primary" bg="bg-primary/10" />
          : displayMode === 'ORIGINAL'
          ? originalCollectedAmounts.map((summary) => <SalesKpiCard key={`collected-${summary.currency}`} title={`Total Recaudado (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} sub="en el período" icon={TrendingUp} color="text-primary" bg="bg-primary/10" />)
          : <SalesKpiCard title={`Total Recaudado (${displayCurrency})`} value={formatConvertedAmount(totalCollectedInDisplayCurrency, baseCurrency)} sub="en el período" icon={TrendingUp} color="text-primary" bg="bg-primary/10" />}
        <SalesKpiCard title="Pagos" sub="registrados" value={summaryAvailable ? hasColumnValueFilters ? fallbackFilteredSummaryRows.length : Number(activeSummary?.count || 0) : '—'} icon={CheckCircle2} color="text-primary" bg="bg-primary/10" />
        <SalesKpiCard title="Con documento" sub="con factura o crédito" value={summaryAvailable ? hasColumnValueFilters ? fallbackFilteredSummaryRows.filter(p => p.invoiceId || p.creditNoteId).length : Number(summaryData?.documented.count || 0) : '—'} icon={Clock} color="text-primary" bg="bg-primary/10" active={paymentSource === 'DOCUMENT'} onClick={() => onPaymentSourceChange(paymentSource === 'DOCUMENT' ? 'ALL' : 'DOCUMENT')} />
        <SalesKpiCard title="Método Principal" sub="el más usado" value={summaryAvailable ? mainMethod : '—'} icon={Wallet} color="text-primary" bg="bg-primary/10" />
        <div className="contents" data-testid="payment-method-counts">
          {([['UNAPPLIED', 'Pendientes por aplicar', null], ['METHOD_TRANSFER', 'Transferencias', 'TRANSFER'], ['METHOD_CHECK', 'Cheques (CK)', 'CHECK'], ['METHOD_CARD', 'Tarjeta', 'CARD'], ['METHOD_CASH', 'Efectivo', 'CASH']] as const).map(([source, title, method]) => {
            const count = !summaryAvailable ? '—' : method ? Number(paymentMethodCounts[method] || 0) : hasColumnValueFilters ? fallbackFilteredSummaryRows.filter((payment) => !payment.invoiceId && !payment.creditNoteId && !payment.debitNoteId).length : Number(summaryData?.unapplied?.count || 0);
            return <SalesKpiCard key={source} title={title} value={count} sub={method ? 'pagos' : 'sin factura ni crédito'} icon={method ? Wallet : Clock} color="text-primary" bg="bg-primary/10" active={paymentSource === source} onClick={() => onPaymentSourceChange(paymentSource === source ? 'ALL' : source)} />;
          })}
        </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2" data-testid="payment-quick-dates">
        {(() => {
          const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
          const now = new Date();
          const startOfWeek = new Date(now); startOfWeek.setDate(now.getDate() - ((now.getDay() + 6) % 7));
          const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
          const ranges: Array<[string, string, string]> = [
            ['Hoy', iso(now), iso(now)],
            ['Ayer', iso(yesterday), iso(yesterday)],
            ['Esta semana', iso(startOfWeek), iso(now)],
            ['Este mes', iso(new Date(now.getFullYear(), now.getMonth(), 1)), iso(now)],
            ['Mes anterior', iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))],
          ];
          return ranges.map(([label, from, to]) => {
            const active = dateFrom === from && dateTo === to;
            return <button key={label} type="button" onClick={() => (onDateRangeChange || (() => undefined))(active ? '' : from, active ? '' : to)} className={`h-9 rounded-xl border px-3 text-[11px] font-black uppercase tracking-widest transition-colors ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-border/50 bg-background/60 text-muted-foreground hover:bg-muted'}`}>{label}</button>;
          });
        })()}
        <div className="ml-1"><SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={onDateRangeChange || (() => undefined)} /></div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          searchPlaceholder="Buscar pago..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="Pagos recibidos"
          moreOptions={<>
            {canPerform('SALES_PAYMENTS', 'export') && <DropdownMenuItem onSelect={() => setExportDialogOpen(true)}><Download className="size-4" /> Exportar</DropdownMenuItem>}
            <DropdownMenuItem onSelect={() => setReservationsOpen(true)}><BookmarkCheck className="size-4" /> Números reservados</DropdownMenuItem>
            <VoidPaymentNumbersButton onSaved={() => onRefresh()} asMenuItem />
          </>}
          notificationAction={salesAlert && <PurchaseAlertsButton alert={salesAlert} sectionLabel="ventas" storageNamespace="erp-sales-alerts" onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          preferenceKey="sales.received-payments"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: column.header }))}
          filterActive={paymentSource !== 'ALL' || Boolean(dateFrom || dateTo) || layoutMode !== 'table'}
          filters={<>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Origen del pago</span>
              <Select value={paymentSource} onValueChange={(value) => onPaymentSourceChange(value as PaymentSourceFilter)}>
                <SelectTrigger aria-label="Filtrar pagos por origen" className="h-10 w-full rounded-xl border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest"><SelectValue /></SelectTrigger>
                <SelectContent>{paymentSources.filter(({ value }) => value !== 'LOAN' || loansEnabled).map(({ value, label }) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha de pago</span>
              <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={onDateRangeChange || (() => undefined)} />
            </div>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vista</span>
              <ViewLayoutSelect preferenceKey="sales.received-payments" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de pagos recibidos" className="w-full" />
            </label>
          </>}
          createAction={canPerform('SALES_PAYMENTS', 'pay') && (<div className="flex flex-wrap items-center gap-2">
              {(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber')) && <Button type="button" variant="outline" onClick={() => setUnifyOpen(true)} className="h-10 gap-2 rounded-xl px-4 text-[10px] font-black uppercase tracking-widest"><Layers className="size-4" /> Unificar recibos</Button>}
              <Button onClick={startNew} data-toolbar-role="primary" className="bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 shadow-xl shadow-primary/20 border border-primary/20">
                <Plus className="size-4" /> Registrar Pago</Button></div>
          )}
        />
        <Dialog open={exportDialogOpen} onOpenChange={(open) => { if (!exportingPayments) setExportDialogOpen(open); }}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Exportar pagos recibidos</DialogTitle>
              <DialogDescription>Se exportan los recibos según la búsqueda y los filtros aplicados. Elige el formato.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3">
              <Button type="button" variant="outline" className="h-20 flex-col gap-2" disabled={exportingPayments} onClick={() => void handleExportPayments('pdf')}><FileText className="size-5" /> PDF</Button>
              <Button type="button" variant="outline" className="h-20 flex-col gap-2" disabled={exportingPayments} onClick={() => void handleExportPayments('excel')}><FileSpreadsheet className="size-5" /> Excel</Button>
            </div>
            {exportingPayments && <p className="text-center text-xs font-bold text-muted-foreground">Generando archivo…</p>}
          </DialogContent>
        </Dialog>
        <EditableDataTable preferenceKey="sales.received-payments" data={filteredData}
          showColumnVisibility={false}
          applySavedColumnVisibility
          pagination={pagination ? { ...pagination, groupedRows: filteredData.length } : pagination}
          columns={columns} onRowUpdate={handleUpdate} onRowClick={(row) => setDetailPayment(row)} isLoading={loading} actionsWidth="w-28" fitContent showHorizontalControls
          showSelection={canPerform('SALES_PAYMENTS', 'cancel')}
          isRowSelectable={(row) => canPerform('SALES_PAYMENTS', 'cancel') && Number(row.amount || 0) > 0 && row.isActive !== false && !['CANCELLED', 'VOIDED'].includes(String(row.status || '').toUpperCase())}
          onBulkDelete={canPerform('SALES_PAYMENTS', 'cancel') ? async (ids) => {
            const pending = new Set((cancellations.data || []).filter((request) => request.status === 'PENDING').map((request) => request.documentId));
            // Un pago mixto trae varios cobros: se pide la anulación de cada uno.
            const targets = filteredData.filter((row) => ids.includes(row.id)).flatMap((row) => (row.payments && row.payments.length > 1
              ? row.payments.filter((child) => child.isActive !== false && Number(child.amount || 0) > 0) : [row]).map((child) => child.id)).filter((id) => !pending.has(id));
            if (!targets.length) { toast.error('Esos recibos ya tienen una solicitud pendiente o no se pueden anular.'); return; }
            if (targets.length < ids.length) toast.info('Se omitieron los recibos que ya tienen una solicitud pendiente.');
            setBulkCancelReason(''); setBulkCancelAttempted(false); setReleaseReceiptNumber(false); setBulkCancelIds(targets);
          } : undefined}
          bulkAction="cancel"
          bulkActions={canPerform('SALES_PAYMENTS', 'cancel') ? () => null : undefined}
          layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'}
          verticalScroll
          highlightedRowId={highlightedAlertId}
          actions={(row) => (
            <div className="flex items-center gap-1">
              <SalesActionTooltip label="Abrir pago recibido"><Button aria-label={`Ver pago ${row.number}`} variant="ghost" size="icon" className="size-8 rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors" onClick={() => setDetailPayment(row)}><Eye className="size-4" /></Button></SalesActionTooltip>
            </div>
          )}
        />
      </div>

      <UnifyPaymentsDialog open={unifyOpen} onOpenChange={setUnifyOpen} customers={customers} onDone={() => onRefresh()} />
      <PaymentNumberReservationsDialog
        open={reservationsOpen}
        onOpenChange={setReservationsOpen}
        onUse={(reservation) => { setReservationsOpen(false); startNew(); setReservedNumber({ id: reservation.id, number: reservation.number }); }}
      />

      <ApplyAdvanceDialog payment={advanceToApply} open={Boolean(advanceToApply)} onClose={() => setAdvanceToApply(null)} onApplied={() => { setDetailPayment(null); onRefresh(); }} />
      <Sheet open={Boolean(detailPayment)} onOpenChange={(open) => { if (!open) { setDetailPayment(null); setAddingReference(false); setReferenceDraft(''); } }}>
        <SheetContent side="right" className="erp-detail-panel erp-detail-panel--compact flex w-full min-w-0 flex-col gap-0 overflow-hidden border-l border-border/50 bg-background p-0">
          <SheetHeader className="sticky top-0 z-10 space-y-3 border-b border-border/50 bg-background/95 px-5 py-5 pr-12 backdrop-blur-md sm:px-6" data-tour="sales-payment-detail-title">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Wallet className="size-5" /></div>
              <div className="min-w-0">
                <SheetTitle className="truncate text-lg font-black uppercase tracking-tight">Detalle del pago</SheetTitle>
                <SheetDescription className="mt-1 truncate text-xs">{displayReceiptNumber(detailPayment?.number) || 'Recibo sin número'}</SheetDescription>
              </div>
            </div>
          </SheetHeader>
          {detailPayment && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6" data-tour="sales-payment-detail-data">
              <div className="rounded-2xl border border-primary/20 bg-primary/[0.06] p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto recibido en este recibo</p>
                {isVoidedReceipt(detailPayment) && voidedOriginalAmount(detailPayment) > 0 && (
                  <p className="mt-1 text-3xl font-black tabular-nums text-muted-foreground">{formatConvertedAmount(voidedOriginalAmount(detailPayment), detailPayment.currency, detailPayment.exchangeRate)} <span className="text-[10px] font-black uppercase no-underline tracking-wider text-rose-600">Anulado</span></p>
                )}
                <p className={`mt-1 text-3xl font-black tabular-nums text-primary${isVoidedReceipt(detailPayment) && voidedOriginalAmount(detailPayment) > 0 ? ' hidden' : ''}`}>{displayMode !== 'ORIGINAL' && displayCurrency === baseCurrency && detailPayment.currency !== baseCurrency && Number((detailPayment as any).baseAmount) > 0 ? formatConvertedAmount(Number((detailPayment as any).baseAmount), baseCurrency, 1) : formatConvertedAmount(Number(detailPayment.amount || 0), detailPayment.currency, detailPayment.exchangeRate)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] font-bold tracking-wider text-muted-foreground">
                  <Badge className="border-none bg-primary/10 text-primary">{isVoidedReceipt(detailPayment) ? 'Anulado' : detailIsCreditSettled ? 'Cancelado' : 'Registrado'}</Badge>
                  <Badge variant="outline" className="border-primary/20 text-primary">{detailPayment.paymentLabel || 'Pago único'}</Badge>
                  {detailPayment.receiptInvoices?.length ? <Badge variant="outline" className="border-primary/30 text-primary">{detailPayment.receiptInvoices.filter((item) => item.concept === 'CANCELA').length} de {detailPayment.receiptInvoices.length} documentos cancelados</Badge> : detailDocumentStatus && <Badge variant="outline" className="border-primary/30 text-primary">Estado {detailDocumentLabel}: {formatPaymentStatus(detailDocumentStatus)}</Badge>}
                  <span>Moneda: {currencyLabels[String(detailPayment.currency || baseCurrency).toUpperCase()] || 'No especificada'}</span>
                </div>
                {isVoidedReceipt(detailPayment) && voidedReason(detailPayment) && (
                  <div className="mt-3 rounded-xl border border-rose-200 bg-rose-500/5 px-3 py-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-rose-700">Motivo de anulación</p>
                    <p className="mt-0.5 whitespace-pre-wrap break-words text-sm font-semibold text-foreground">{voidedReason(detailPayment)}</p>
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {(detailPayment as any).receiptInvoices && !isVoidedReceipt(detailPayment) && canPerform('SALES_PAYMENTS', 'cancel') && (
                    <Button type="button" variant="outline" size="sm" className="rounded-xl border-rose-300 text-xs font-bold text-rose-700 hover:bg-rose-50" onClick={() => { setReceiptCancelReason('Facturas incorrectas'); setReleaseReceiptNumber(false); setReceiptToCancel(detailPayment); }}>
                      Solicitar anulación del recibo completo
                    </Button>
                  )}
                  {(() => {
                    // El anticipo puede ser el propio pago o una parte de un recibo agrupado (factura + sobrante).
                    const advanceRow = [detailPayment, ...(detailPayment.payments || [])].find((row) => getAdvanceAvailable(row) > 0.01);
                    if (!advanceRow || !canPerform('SALES_PAYMENTS', 'pay')) return null;
                    return (
                      <Button type="button" variant="outline" size="sm" className="rounded-xl border-emerald-300 text-xs font-bold text-emerald-700 hover:bg-emerald-50" onClick={() => setAdvanceToApply(advanceRow as PaymentReceived)}>
                        Aplicar {favorTerms().term} ({formatConvertedAmount(getAdvanceAvailable(advanceRow), advanceRow.currency, advanceRow.exchangeRate)}) a una factura
                      </Button>
                    );
                  })()}
                  {!(detailPayment.payments && detailPayment.payments.length > 1) && !isVoidedReceipt(detailPayment) && Number(detailPayment.amount || 0) > 0 && <RequestOrderCancellationButton documentType="PAYMENT_RECEIVED" documentId={detailPayment.id} documentNumber={detailPayment.number} />}
                  {canPerform('SALES_PAYMENTS', 'export') && <DinicoFormButton kind="receipt" data={groupedReceiptData(detailPayment, data, detailPayment.customer?.name || customers.find((customer) => customer.id === detailPayment.customerId)?.name || '', baseCurrency)} />}
                  {canPerform('SALES_PAYMENTS', 'export') && <SalesActionTooltip label={`Imprimir comprobante del pago ${detailPayment.number}`}><span className="inline-flex"><PdfDownloadButton onDownload={(format) => { void handleExportPDF(detailPayment, format); }} includePageSizes includeRoll label="Imprimir" action="print" /></span></SalesActionTooltip>}
                </div>
              </div>

              {(() => {
                const rows = detailPayment.payments?.length ? detailPayment.payments : [detailPayment];
                const withholdings = receiptWithholdings(rows);
                if (!withholdings.length) return null;
                const currencies = [...new Set(withholdings.map((line) => line.currency))];
                const totalOf = (currency: typeof currencies[number]) => withholdings.filter((line) => line.currency === currency).reduce((sum, line) => sum + line.amount, 0);
                // Recibido + retención = lo abonado a los documentos (solo si todo está en la misma moneda).
                const received = rows.filter((row) => String(row.method || '').toUpperCase() !== 'WITHHOLDING' && row.isActive !== false && Number(row.amount) > 0);
                const applied = currencies.length === 1 && received.length && received.every((row) => row.currency === currencies[0])
                  ? received.reduce((sum, row) => sum + Number(row.amount), totalOf(currencies[0]))
                  : null;
                return (
                  <div className="space-y-2 rounded-2xl border border-amber-500/30 bg-amber-500/[0.05] p-4">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Retención del cliente</p>
                    {withholdings.map((line) => (
                      <div key={line.key} className="flex items-start justify-between gap-3 text-sm">
                        <div>
                          <span className="font-black">{line.kind === 'IMI' ? 'IMI (alcaldía)' : 'DGI'}{line.percent > 0 ? ` · ${line.percent}%` : ''}</span>
                          {Boolean(detailPayment.receiptInvoices && line.documents.length) && <span className="block text-[10px] text-muted-foreground">{line.documents.join(', ')}</span>}
                        </div>
                        <span className="font-semibold tabular-nums">{formatConvertedAmount(line.amount, line.currency, line.exchangeRate)}</span>
                      </div>
                    ))}
                    {currencies.map((currency) => (
                      <div key={currency} className="flex items-center justify-between gap-3 border-t border-border/50 pt-2 text-sm">
                        <span className="font-black">Total retenido</span>
                        <span className="font-black tabular-nums text-amber-700 dark:text-amber-400">{formatConvertedAmount(totalOf(currency), currency, withholdings.find((line) => line.currency === currency)?.exchangeRate)}</span>
                      </div>
                    ))}
                    {applied !== null && (
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-muted-foreground">Recibido + retención</span>
                        <span className="font-semibold tabular-nums">{formatConvertedAmount(applied, currencies[0], withholdings[0].exchangeRate)}</span>
                      </div>
                    )}
                  </div>
                );
              })()}

              {detailPayment.receiptInvoices && (
                <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{detailPayment.receiptInvoices.some((item) => item.kind !== 'INVOICE') ? 'Documentos del recibo' : 'Facturas del recibo'}</p>
                    <span className="text-[10px] font-black text-primary">{detailPayment.receiptInvoices.length} {detailPayment.receiptInvoices.some((item) => item.kind !== 'INVOICE') ? 'documentos' : detailPayment.receiptInvoices.length === 1 ? 'factura' : 'facturas'}</span>
                  </div>
                  <div className="space-y-2">
                    {detailPayment.receiptInvoices.map((item) => {
                      const children = (detailPayment.payments || []).filter((part) => item.paymentIds.includes(part.id));
                      const child = children[0];
                      const document = child && (receiptInvoice(child) || child.creditNote);
                      const documentLabel = item.kind === 'INVOICE' ? 'la factura' : item.kind === 'DEBIT_NOTE' ? 'la nota de débito' : 'el crédito';
                      return (
                        <div key={`${item.kind}:${item.number}`} className="rounded-xl border border-border/50 bg-background/70 p-3">
                          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                            <span className="font-black">{item.number} · <span className={item.concept === 'CANCELA' ? 'text-emerald-700' : 'text-amber-700'}>{item.concept === 'CANCELA' ? `Cancela ${documentLabel}` : `Abona ${item.kind === 'CREDIT' ? 'al crédito' : `a ${documentLabel}`}`}</span></span>
                            <div className="shrink-0 text-right">
                              <span className="block text-[10px] text-muted-foreground">Monto aplicado en este recibo</span>
                              {Number(item.amount || 0) === 0 && children.some((part) => Number(part.cancelledAmount || 0) > 0)
                                ? <span className="font-black tabular-nums text-muted-foreground">{formatConvertedAmount(children.reduce((sum, part) => sum + Number(part.cancelledAmount || 0), 0), detailPayment.currency, detailPayment.exchangeRate)}</span>
                                : <span className="font-black tabular-nums text-emerald-600">{formatConvertedAmount(Number(item.amount || 0), detailPayment.currency, detailPayment.exchangeRate)}</span>}
                            </div>
                          </div>
                          {document?.total != null && (
                            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                              <span className="text-muted-foreground">Monto total {item.kind === 'INVOICE' ? 'de la factura' : 'del crédito'}</span>
                              <span className="font-semibold tabular-nums">{formatConvertedAmount(Number(document.total), document.currency, document.exchangeRate)}</span>
                            </div>
                          )}
                          {children.map((part) => (
                            <div key={part.id} className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                              <span>{paymentMethodLabel(String(part.method || '').toUpperCase())}</span>
                              <span>Referencia: {part.reference || 'Sin referencia'}</span>
                              {part.bankAccount?.bankName && <span>{part.bankAccount.bankName}</span>}
                              {part.creditNote?.number && item.kind === 'INVOICE' && <span>Crédito: {part.creditNote.number}</span>}
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                  {Number(detailPayment.receiptAdvance || 0) > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><span className="text-muted-foreground">{favorTerms().Term} del cliente</span><span className="font-semibold">{formatConvertedAmount(Number(detailPayment.receiptAdvance), detailPayment.currency, detailPayment.exchangeRate)}</span></div>}
                  <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-2 text-sm">
                    <span className="font-black">Total del recibo</span>
                    {isVoidedReceipt(detailPayment) && voidedOriginalAmount(detailPayment) > 0
                      ? <span className="font-black tabular-nums text-muted-foreground">{formatConvertedAmount(voidedOriginalAmount(detailPayment), detailPayment.currency, detailPayment.exchangeRate)}</span>
                      : <span className="font-black tabular-nums text-primary">{formatConvertedAmount(Number(detailPayment.amount || 0), detailPayment.currency, detailPayment.exchangeRate)}</span>}
                  </div>
                </div>
              )}

              {!(detailPayment as any).receiptInvoices && detailPayment.payments && detailPayment.payments.length > 1 && (
                <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Desglose del registro</p>
                    <span className="text-[10px] font-black text-primary">{detailPayment.payments.length} movimientos</span>
                  </div>
                  <div className="space-y-2">
                    {detailPayment.payments.map((child) => (
                      <div key={child.id} className="rounded-xl border border-border/50 bg-background/70 p-3">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="font-black">{paymentMethodLabel(String(child.method || '').toUpperCase())}</span>
                          {Number(child.amount || 0) === 0 && Number(child.cancelledAmount || 0) > 0
                            ? <span className="font-black tabular-nums text-muted-foreground">{formatConvertedAmount(Number(child.cancelledAmount), child.currency, child.exchangeRate)}</span>
                            : <span className="font-black tabular-nums text-emerald-600">{formatConvertedAmount(Number(child.amount || 0), child.currency, child.exchangeRate)}</span>}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                          <span>{displayReceiptNumber(child.number) || 'Recibo sin número'}</span>
                          <span>Referencia: {child.reference || 'Sin referencia'}</span>
                          {child.bankAccount?.bankName && <span>{child.bankAccount.bankName}</span>}
                        </div>
                        {Number(child.amount || 0) > 0 && <div className="mt-2"><RequestOrderCancellationButton documentType="PAYMENT_RECEIVED" documentId={child.id} documentNumber={child.number} /></div>}
                        {child.isActive !== false && canPerform('SALES_PAYMENTS', 'export') && <div className="mt-2"><DinicoFormButton kind="receipt" data={receiptFormData({ ...child, invoice: child.invoice || detailPayment.invoice }, detailPayment.customer?.name || customers.find((customer) => customer.id === detailPayment.customerId)?.name || '', baseCurrency, data)} /></div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {showDetailFinancials && detailDocument && !(detailPayment as any).receiptInvoices && (
                <div className="space-y-3 rounded-2xl border border-primary/15 bg-primary/[0.03] p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Resumen {detailDocumentLabel} {detailDocument.number}</p>
                  <div className="space-y-2 text-sm">
                    {detailFinancialRows.map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-4">
                        <span className="text-muted-foreground">{row.label}</span>
                        <span className="font-semibold tabular-nums">{(row as any).negative ? '- ' : ''}{formatConvertedAmount(row.amount, detailCurrency, detailRate)}</span>
                      </div>
                    ))}
                    <div className="border-t border-border/50 pt-2">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span className="font-black">Monto total {detailDocumentLabel}</span><span className="font-black tabular-nums text-primary">{formatConvertedAmount(detailTotal, detailCurrency, detailRate)}</span></div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span className="text-muted-foreground">Total abonado acumulado</span><span className="font-semibold tabular-nums text-emerald-600">{formatConvertedAmount(detailPaid, detailCurrency, detailRate)}</span></div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1"><span className="text-muted-foreground">Saldo pendiente actual</span><span className={cn('font-semibold tabular-nums', detailBalance > 0.001 ? 'text-amber-600' : 'text-emerald-600')}>{formatConvertedAmount(detailBalance, detailCurrency, detailRate)}</span></div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border/50 bg-muted/10 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cliente</p><p className="mt-1 break-words text-sm font-bold">{detailPayment.customer?.name || 'Cliente'}</p></div>
                <div className="rounded-xl border border-border/50 bg-muted/10 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha</p><p className="mt-1 text-sm font-bold">{formatCivilDateTime(detailPayment.date, detailPayment.createdAt) || '—'}</p></div>
                <div className="rounded-xl border border-border/50 bg-muted/10 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Método</p><p className="mt-1 text-sm font-bold">{paymentMethodLabel(String(detailPayment.method || '').toUpperCase())}</p></div>
                <div className="rounded-xl border border-border/50 bg-muted/10 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Documento / destino</p><p className="mt-1 break-words text-sm font-bold text-primary">{paymentDocumentNumber(detailPayment) || (detailPayment.balanceApplicationType === 'GENERAL_BALANCE' ? 'Abono al saldo general del cliente' : detailPayment.reference || favorTerms().Term)}</p></div>
              </div>

              <div className="space-y-3 rounded-2xl border border-border/50 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Información de conciliación</p>
                <div className="grid gap-3 text-sm sm:grid-cols-2">
                  <div><p className="text-[10px] text-muted-foreground">Origen</p><p className="mt-1 font-semibold">{detailPayment.receiptInvoices?.length ? (detailPayment.receiptInvoices.some((item) => item.kind === 'CREDIT') ? 'Pago a varios documentos' : 'Pago a varias facturas') : isLoanPayment(detailPayment) ? "Préstamo" : detailPayment.sourceLabel || (detailPayment.invoice?.number ? 'Factura' : detailPayment.creditNote?.number ? 'Crédito' : detailPayment.balanceApplicationType === 'GENERAL_BALANCE' ? 'Saldo general del cliente' : favorTerms().Term)}</p></div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Referencia</p>
                    <p className="mt-1 break-words font-semibold">{detailReferences.join(', ') || 'Sin referencia'}</p>
                    {!detailReferences.length && canPerform('SALES_PAYMENTS', 'edit') && !isVoidedReceipt(detailPayment) && Number(detailPayment.amount) > 0 && (
                      addingReference ? (
                        <form className="mt-2 space-y-2" onSubmit={(event) => { event.preventDefault(); void saveMissingReference(); }}>
                          <Label htmlFor="receipt-missing-reference">Nueva referencia</Label>
                          <Input id="receipt-missing-reference" autoFocus maxLength={200} value={referenceDraft} onChange={(event) => setReferenceDraft(event.target.value)} disabled={savingReference} />
                          <div className="flex flex-wrap gap-2">
                            <Button type="submit" size="sm" disabled={savingReference || !referenceDraft.trim()}>{savingReference ? 'Guardando…' : 'Guardar'}</Button>
                            <Button type="button" size="sm" variant="outline" disabled={savingReference} onClick={() => { setAddingReference(false); setReferenceDraft(''); }}>Cancelar</Button>
                          </div>
                        </form>
                      ) : <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => setAddingReference(true)}>Agregar referencia</Button>
                    )}
                  </div>
                  <div><p className="text-[10px] text-muted-foreground">Cuenta contable</p><p className="mt-1 break-words font-semibold">{(detailPayment as any).account?.name || detailPayment.accountId || 'No especificada'}</p></div>
                  <div><p className="text-[10px] text-muted-foreground">Banco</p><p className="mt-1 break-words font-semibold">{detailPayment.bankAccount?.bankName || detailPayment.bankAccount?.accountNumber || detailPayment.bankAccountId || 'No especificado'}</p></div>
                </div>
                {canPerform('SALES_PAYMENTS', 'edit') && !isVoidedReceipt(detailPayment) && Number(detailPayment.amount) > 0 && ['CASH', 'TRANSFER', 'CHECK', 'CARD', 'QR', 'VOUCHER'].includes(String(detailPayment.method || '').toUpperCase()) && (
                  editingBank ? (
                    <form className="space-y-2 border-t border-border/50 pt-3" onSubmit={(event) => { event.preventDefault(); void saveMethodAndBank(); }}>
                      <Label>Método de pago</Label>
                      <Select value={bankDraft.method || String(detailPayment.method || '').toUpperCase()} onValueChange={(value) => setBankDraft((current) => ({ ...current, method: value }))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value="CASH">Efectivo</SelectItem><SelectItem value="CARD">Tarjeta</SelectItem><SelectItem value="TRANSFER">Transferencia</SelectItem><SelectItem value="CHECK">Cheque</SelectItem><SelectItem value="QR">Pago QR</SelectItem><SelectItem value="VOUCHER">Vale</SelectItem></SelectContent>
                      </Select>
                      {['TRANSFER', 'CHECK', 'CARD'].includes(String(bankDraft.method || detailPayment.method || '').toUpperCase()) && (
                        <BankAccountSelect currency={detailPayment.currency} required={false} allowUnlinked={false} endpoint="/bank-accounts/payment-options" value={bankDraft.bankAccountId} onChange={(bankAccountId) => setBankDraft((current) => ({ ...current, bankAccountId }))} label="Cuenta de banco correcta" />
                      )}
                      <Label htmlFor="receipt-bank-reason">Motivo del cambio</Label>
                      <Input id="receipt-bank-reason" maxLength={300} value={bankDraft.reason} onChange={(event) => setBankDraft((current) => ({ ...current, reason: event.target.value }))} disabled={savingBank} placeholder="Ej.: se registró con el banco equivocado" />
                      <p className="text-[10px] text-muted-foreground">El recibo conserva su número y sus facturas. Si tiene asientos contables, se registra un asiento de reclasificación entre los bancos. La cuenta contable sigue al método: los bancarios usan la cuenta del banco elegido (con tarjeta se aplica su comisión) y efectivo, QR y vale usan la cuenta configurada de efectivo y dejan el recibo sin banco.</p>
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" size="sm" disabled={savingBank}>{savingBank ? 'Guardando…' : 'Guardar cambio'}</Button>
                        <Button type="button" size="sm" variant="outline" disabled={savingBank} onClick={() => { setEditingBank(false); setBankDraft({ method: '', bankAccountId: '', reason: '' }); }}>Cancelar</Button>
                      </div>
                    </form>
                  ) : <Button type="button" variant="outline" size="sm" onClick={() => setEditingBank(true)}>Cambiar método o banco</Button>
                )}
              </div>

              {detailPayment.notes && <div className="rounded-2xl border border-border/50 bg-muted/10 p-4"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Notas</p><p className="mt-1 whitespace-pre-wrap break-words text-sm">{detailPayment.notes}</p></div>}
            </div>
          )}
          <SheetFooter className="flex-row flex-wrap justify-end border-t border-border/50 px-5 py-3 sm:px-6">
            <Button type="button" variant="outline" className="min-w-24 rounded-xl" onClick={() => { setDetailPayment(null); setAddingReference(false); setReferenceDraft(''); setEditingBank(false); }}>Cerrar</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <SalesPaymentReceiptDialog
        payment={paymentReceipt}
        open={Boolean(paymentReceipt)}
        onOpenChange={(open) => !open && setPaymentReceipt(null)}
        formatAmount={formatConvertedAmount}
        onPrint={(copies) => paymentReceipt && handlePrintPaymentTicket(paymentReceipt, copies)}
      />

      <ConfirmDialog
        open={receiptToCancel !== null}
        onOpenChange={(open) => { if (!open && !cancellingReceipt) setReceiptToCancel(null); }}
        title="Solicitar anulación del recibo completo"
        description={receiptToCancel
          ? `Se enviará una sola solicitud para anular el recibo ${receiptToCancel.number} completo (${receiptToCancelChildren.length} ${receiptToCancelChildren.length === 1 ? 'cobro' : 'cobros'}) por ${formatCurrencyAmount(receiptToCancel.amount || 0, receiptToCancel.currency || baseCurrency)}. El recibo sigue vigente hasta que Contabilidad la apruebe.`
          : ''}
        confirmLabel="Enviar solicitud"
        cancelLabel="Cancelar"
        variant="destructive"
        loading={cancellingReceipt}
        disabled={receiptCancelReason.trim().length < 3}
        closeOnConfirm={false}
        onConfirm={cancelWholeReceipt}
      >
        <label className="block text-left text-xs font-bold text-foreground">Motivo (queda en auditoría)
          <Input value={receiptCancelReason} onChange={(event) => setReceiptCancelReason(event.target.value)} maxLength={200} className="mt-1.5 h-10" autoFocus />
        </label>
        <ReleaseNumberCheckbox id="receipt-release-number" checked={releaseReceiptNumber} onChange={setReleaseReceiptNumber} disabled={cancellingReceipt} />
      </ConfirmDialog>

      <ConfirmDialog
        open={bulkCancelIds !== null}
        onOpenChange={(open) => { if (!open && !bulkCancelLoading) { setBulkCancelIds(null); setBulkCancelReason(''); setBulkCancelAttempted(false); } }}
        title={bulkCancelIds?.length === 1 ? '¿Solicitar anulación del recibo?' : `¿Solicitar anulación de ${bulkCancelIds?.length ?? ''} recibos?`}
        description="Los recibos siguen vigentes hasta que Contabilidad los apruebe. Al aprobarse se reversa el cobro y su asiento. El número solo se puede volver a usar si marcas «Liberar número»."
        confirmLabel={bulkCancelIds?.length === 1 ? 'Enviar solicitud' : 'Enviar solicitudes'}
        variant="destructive"
        loading={bulkCancelLoading}
        onConfirm={async () => {
          if (!bulkCancelIds?.length) return false;
          if (!bulkCancelReason.trim()) { setBulkCancelAttempted(true); return false; }
          setBulkCancelLoading(true);
          const results = await Promise.allSettled(bulkCancelIds.map((documentId) => api.post('/order-cancellations', { documentType: 'PAYMENT_RECEIVED', documentId, reason: bulkCancelReason.trim(), releaseNumber: releaseReceiptNumber })));
          const failed = results.filter((result) => result.status === 'rejected').length;
          await queryClient.invalidateQueries({ queryKey: ['order-cancellations', 'PAYMENT_RECEIVED'] });
          if (failed) toast.error(`${failed} solicitud${failed === 1 ? '' : 'es'} no se pudo${failed === 1 ? '' : 'ieron'} enviar.`);
          if (failed < results.length) toast.success('Solicitudes enviadas a Contabilidad. Todavía no están anulados.');
          setBulkCancelLoading(false); setBulkCancelIds(null); setBulkCancelReason(''); setBulkCancelAttempted(false);
          return failed === 0;
        }}
      >
        <RequiredReasonField id="payment-bulk-cancellation-reason" label="Motivo de anulación" value={bulkCancelReason} onChange={setBulkCancelReason} attempted={bulkCancelAttempted} disabled={bulkCancelLoading} placeholder="Ej.: pago registrado por error, banco equivocado…" />
        <ReleaseNumberCheckbox id="bulk-receipt-release-number" checked={releaseReceiptNumber} onChange={setReleaseReceiptNumber} disabled={bulkCancelLoading} />
      </ConfirmDialog>
      <MultiInvoiceReceiptPrint m={multi} />
    </div>
  );
}
