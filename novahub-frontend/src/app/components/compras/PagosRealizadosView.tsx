import { CheckFormButton } from './dinico/CheckFormButton';
import { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Eye, Pencil, CheckCircle2, TrendingDown, Hash, ChevronLeft, Trash2, Ban } from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Switch } from '../ui/switch';
import { Combobox } from '../ui/Combobox';
import { paymentsService, supplierInvoicesService } from '../../services/compras.service';
import type { PaymentMadeSummary, SupplierInvoicePaymentLookup } from '../../services/compras.service';
import { fetchAllReportPages } from '../../utils/reportPagination';
import { storageService } from '../../services/storage.service';
import type { PaymentMade, Supplier, SupplierInvoice } from '../../types';
import type { SalesPaginationControls } from '../../types';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { toast } from '@/app/services/toast';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useSuggestedCheckNumbers } from './useSuggestedCheckNumbers';
import { usePurchasesIntegrationPolicy } from '../../hooks/usePurchasesIntegrationPolicy';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { SalesListToolbar } from '../ventas/SalesListToolbar';
import { CurrencyValuationAmount } from '../ui/CurrencyValuation';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { CurrencySelector } from '../ui/CurrencySelector';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatDateEs } from '../../utils/dateFormat';
import { hasPaymentReferenceField, isBankPaymentMethod, paymentMethodLabel, requiresPaymentReference } from '../../utils/paymentMethods';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { generatePurchaseListPDF, generatePurchaseRecordPDF } from '../../utils/purchaseExports';
import { formatPdfItemDescription } from '../../utils/pdf-line-details';
import { SalesDocumentDetailSheet } from '../ventas/SalesDocumentDetailSheet';
import { getCurrencySymbol, summarizeAmountsByCurrency } from '../../utils/currency';
import { cn } from '../ui/utils';
import { formatDecimalInput, normalizeDecimalInput } from '../../utils/decimalInput';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { getPaymentLineDocumentAmount } from '../../utils/paymentSettlement';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { SupplierLoanPayablesPanel } from '../finanzas/SupplierLoansView';
import { useSingleFlight } from '../../hooks/useSingleFlight';

interface Props {
  data: PaymentMade[];
  summaryData?: PaymentMadeSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => void;
  supplierInvoices?: SupplierInvoice[];
  supplierCatalog?: Supplier[];
  draftPaymentFromInvoice?: Partial<PaymentMade> | null;
  onDraftConsumed?: () => void;
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  selectedBranchId?: string;
  targetId?: string | null;
  onClearTargetId?: () => void;
}

const methodOpts = [
  { label: 'Efectivo',        value: 'CASH' },
  { label: 'Tarjeta',         value: 'CARD' },
  { label: 'Transferencia',   value: 'TRANSFER' },
  { label: 'Cheque',          value: 'CHECK' },
];

type PurchasePaymentMethod = 'CASH' | 'TRANSFER' | 'CHECK' | 'CARD';
type PurchasePaymentLine = {
  method: PurchasePaymentMethod;
  amount: number | string;
  currency: 'NIO' | 'USD';
  exchangeRate: number;
  bankAccountId?: string;
  reference?: string;
};

function paymentReferenceLabel(payment: PaymentMade): string {
  const reference = String(payment.reference || '').trim();
  if (reference) return reference;
  const method = String(payment.method || '').toUpperCase();
  if (method === 'CASH') return `No aplica · ${payment.number || payment.id}`;
  return payment.number || payment.id || 'Sin referencia';
}

function paymentVariantDetails(payment: PaymentMade): string {
  const invoice = payment.supplierInvoice as any;
  const receiptItems = Array.isArray(invoice?.purchaseReceipt?.items) ? invoice.purchaseReceipt.items : [];
  const invoiceItems = Array.isArray(invoice?.items) ? invoice.items : [];
  const items = receiptItems.length ? receiptItems : invoiceItems;
  const lines = items
    .filter((item: any) => Boolean(
      item?.variantId || item?.variantSku || item?.variantName || item?.variantAttributes
      || item?.variant?.id || item?.variant?.sku || item?.variant?.name || item?.variant?.attributes,
    ))
    .map((item: any) => formatPdfItemDescription(item, item?.description || 'Producto', false))
    .filter(Boolean);
  return lines.length ? `Detalle de variantes de la factura aplicada:\n${lines.join('\n')}` : '';
}

function groupedPaymentReferenceLabel(payments: PaymentMade[]): string {
  if (payments.length <= 1) return paymentReferenceLabel(payments[0] || {} as PaymentMade);
  return payments.map((payment) => `${paymentMethodLabel(String(payment.method || '').toUpperCase())}: ${paymentReferenceLabel(payment)}`).join(' · ');
}

function groupMadePayments(rows: PaymentMade[], baseCurrency: string, globalRate: number, toBaseAmount: (amount: number, currency?: string, exchangeRate?: number) => number) {
  const groups = new Map<string, PaymentMade[]>();
  rows.forEach((row) => {
    const key = row.supplierInvoiceId ? `invoice:${row.supplierInvoiceId}` : `payment:${row.id}`;
    groups.set(key, [...(groups.get(key) || []), row]);
  });
  return [...groups.values()].map((children) => {
    const ordered = [...children].sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());
    const active = ordered.filter((row) => row.isActive !== false);
    const effective = active.length ? active : ordered;
    const first = effective[0] || ordered[0];
    const currencies = new Set(effective.map((row) => row.currency));
    const baseAmount = Number(effective.reduce((sum, row) => sum + (row.baseAmount !== undefined && row.baseAmount !== null
      ? Number(row.baseAmount)
      : toBaseAmount(Number(row.amount || 0), row.currency, Number(row.exchangeRate || globalRate))), 0).toFixed(getCurrencyDecimalPlaces()));
    const sameCurrency = currencies.size <= 1;
    const isMixed = effective.length > 1 && (new Set(effective.map((row) => String(row.method || '').toUpperCase())).size > 1 || effective.some((row) => /pago mixto/i.test(String(row.notes || ''))));
    return {
      ...first,
      amount: sameCurrency ? Number(effective.reduce((sum, row) => sum + Number(row.amount || 0), 0).toFixed(getCurrencyDecimalPlaces())) : baseAmount,
      currency: sameCurrency ? first.currency : baseCurrency as any,
      exchangeRate: sameCurrency ? Number(first.exchangeRate || 1) : 1,
      baseAmount,
      method: isMixed ? 'MIXED' : first.method,
      payments: ordered,
      paymentLabel: isMixed ? 'Pago mixto' : ordered.length > 1 ? 'Pago parcial' : 'Pago único',
      paymentCount: ordered.length,
      isGroupedPayment: isMixed || ordered.length > 1,
      displayReference: groupedPaymentReferenceLabel(effective),
    } as PaymentMade;
  });
}

export function PagosRealizadosView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, supplierInvoices = [], supplierCatalog = [], draftPaymentFromInvoice, onDraftConsumed, pagination, onSearchChange, selectedBranchId = '', targetId, onClearTargetId }: Props) {
  const guard = useSingleFlight();
  const { canPerform, user } = useAuth();
  const integrationPolicyQuery = usePurchasesIntegrationPolicy();
  const integrationPolicyReady = !integrationPolicyQuery.isFetching && !integrationPolicyQuery.isError && Boolean(integrationPolicyQuery.data);
  const accountingConnectionEnabled = integrationPolicyReady && integrationPolicyQuery.data?.accountingRequired === true;
  const financeConnectionEnabled = integrationPolicyReady && integrationPolicyQuery.data?.financeEnabled === true;
  const { exchangeRate: globalRate, displayCurrency, displayCurrencyLabel, baseCurrency, displayMode, valuationMode, valuationModeSuffix, formatConvertedAmount, formatCurrentAmount, formatExplicitAmount, convertAmount, convertCurrentAmount, convertDisplayAmount, convertBetweenCurrencies, toBaseAmount } = useCurrency();
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [highlightedTargetId, setHighlightedTargetId] = useState<string | null>(null);
  
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [bills, setBills] = useState<SupplierInvoice[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<Partial<PaymentMade> | null>(null);
  const [paymentApplicationTarget, setPaymentApplicationTarget] = useState<'ADVANCE' | 'INVOICE' | 'GENERAL_BALANCE'>('ADVANCE');
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [pendingBulkPaymentIds, setPendingBulkPaymentIds] = useState<string[] | null>(null);
  const [pendingCancelGroup, setPendingCancelGroup] = useState<PaymentMade | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [paymentLines, setPaymentLines] = useState<PurchasePaymentLine[]>([{ method: 'CASH', amount: 0, currency: displayCurrency, exchangeRate: displayCurrency === baseCurrency ? 1 : globalRate }]);
  useSuggestedCheckNumbers(paymentLines, setPaymentLines);
  const [partialPaymentEnabled, setPartialPaymentEnabled] = useState(false);
  const [detailPayment, setDetailPayment] = useState<PaymentMade | null>(null);

  // Mantiene el panel de detalle sincronizado con la lista: si el documento cambia de estado, se actualiza sin cerrar el panel.

  useEffect(() => {

    if (!Array.isArray(data)) return;

    setDetailPayment((current) => {

      if (!current) return current;

      const fresh = (data as any[]).find((row) => row?.id === (current as any).id);

      return fresh && fresh !== current ? ({ ...current, ...fresh } as typeof current) : current;

    });

  }, [data]);
  const [paymentEvidenceFiles, setPaymentEvidenceFiles] = useState<File[]>([]);
  const consumedInvoiceDraftRef = useRef<Partial<PaymentMade> | null>(null);
  const groupedPayments = useMemo(() => groupMadePayments(data, baseCurrency, globalRate, toBaseAmount), [data, baseCurrency, globalRate, toBaseAmount]);

  const paymentLineRate = (currency: 'NIO' | 'USD') => currency === baseCurrency ? 1 : Number(globalRate || 1);
  const paymentLine = (method: PurchasePaymentMethod, amount = 0, currency: 'NIO' | 'USD' = displayCurrency): PurchasePaymentLine => ({
    method,
    amount,
    currency,
    exchangeRate: paymentLineRate(currency),
  });

  useEffect(() => {
    if (!targetId || !data.some((payment) => payment.id === targetId)) return;
    setHighlightedTargetId(targetId);
    setEditingId(targetId);
    onClearTargetId?.();
    const timeout = window.setTimeout(() => setHighlightedTargetId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [targetId, data, onClearTargetId]);

  const normalizeMethod = (method?: string): 'CASH' | 'TRANSFER' | 'CHECK' | 'CARD' => {
    const normalized = String(method || 'CASH').toUpperCase();
    if (['CASH', 'TRANSFER', 'CHECK', 'CARD'].includes(normalized)) {
      return normalized as 'CASH' | 'TRANSFER' | 'CHECK' | 'CARD';
    }
    return 'CASH';
  };

  useEffect(() => {
    setSuppliers(supplierCatalog);
  }, [supplierCatalog]);

  useEffect(() => {
    if (supplierInvoices.length > 0) {
      setBills(supplierInvoices);
    }
  }, [supplierInvoices]);

  useEffect(() => {
    if (draftPaymentFromInvoice) {
      setEditingId('NEW');
    }
  }, [draftPaymentFromInvoice]);

  useEffect(() => {
    if (editingId) {
      setPaymentEvidenceFiles([]);
      if (editingId === 'NEW') {
         // El borrador se consume en el mismo ciclo en que se abre esta vista.
         // No reinicializar el formulario vacío cuando el padre lo limpia.
         if (!draftPaymentFromInvoice && consumedInvoiceDraftRef.current) return;
         setPartialPaymentEnabled(false);
         const prefilled = draftPaymentFromInvoice || {};
         setPaymentApplicationTarget(prefilled.balanceApplicationType === 'GENERAL_BALANCE'
           ? 'GENERAL_BALANCE'
           : prefilled.supplierInvoiceId ? 'INVOICE' : 'ADVANCE');
         const prefilledMethod = normalizeMethod(prefilled.method as any);
         const prefilledCurrency = String(prefilled.currency || displayCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
         const initialCurrency = displayCurrency;
         const initialAmount = Number(convertBetweenCurrencies(
           Number(prefilled.amount || 0),
           prefilledCurrency,
           initialCurrency,
           Number(prefilled.exchangeRate || 1),
           paymentLineRate(initialCurrency),
         ).toFixed(getCurrencyDecimalPlaces()));
         setLocalDoc({
            supplierId: prefilled.supplierId || '',
           supplierInvoiceId: prefilled.supplierInvoiceId || '',
            balanceApplicationType: prefilled.balanceApplicationType || null,
            date: prefilled.date || new Date().toISOString(),
            amount: Number(prefilled.amount || 0),
            currency: initialCurrency,
            exchangeRate: paymentLineRate(initialCurrency),
            method: prefilledMethod,
            bankAccountId: prefilled.bankAccountId || '',
            reference: hasPaymentReferenceField(prefilledMethod) ? (prefilled.reference || (requiresPaymentReference(prefilledMethod) ? `PAG-${Date.now().toString().slice(-5)}` : '')) : '',
            notes: prefilled.notes || '',
           });
         setPaymentLines([{
           method: prefilledMethod,
           amount: initialAmount,
           currency: initialCurrency,
           exchangeRate: paymentLineRate(initialCurrency),
           bankAccountId: prefilled.bankAccountId || undefined,
           reference: hasPaymentReferenceField(prefilledMethod) ? (prefilled.reference || '') : '',
         }]);
         if (draftPaymentFromInvoice) {
           consumedInvoiceDraftRef.current = draftPaymentFromInvoice;
           onDraftConsumed?.();
         }
       } else {
          setPartialPaymentEnabled(false);
          const found = data.find(x => x.id === editingId);
          setLocalDoc(found ? JSON.parse(JSON.stringify(found)) : null);
          setPaymentApplicationTarget(found?.balanceApplicationType === 'GENERAL_BALANCE'
            ? 'GENERAL_BALANCE'
            : found?.supplierInvoiceId ? 'INVOICE' : 'ADVANCE');
          const existingLines = Array.isArray((found as any)?.payments) && (found as any).payments.length > 0
            ? (found as any).payments
            : found ? [found] : [];
          setPaymentLines(existingLines.map((payment: any) => ({
            method: normalizeMethod(payment.method as any),
            amount: Number(payment.amount || 0),
            currency: String(payment.currency || found?.currency || displayCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO',
            exchangeRate: Number(payment.exchangeRate || globalRate),
            bankAccountId: payment.bankAccountId || undefined,
            reference: hasPaymentReferenceField(payment.method) ? (payment.reference || '') : '',
          })));
       }
    } else {
      consumedInvoiceDraftRef.current = null;
      setLocalDoc(null);
      setPaymentApplicationTarget('ADVANCE');
      setPaymentLines([paymentLine('CASH')]);
      setPaymentEvidenceFiles([]);
    }
  }, [editingId, data, draftPaymentFromInvoice, onDraftConsumed]);

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const getMethodLabel = (method?: string) => {
    if (String(method || '').toUpperCase() === 'MIXED') return 'Pago mixto';
    return methodOpts.find((opt) => opt.value === normalizeMethod(method))?.label || method || '-';
  };
  const filtered = groupedPayments.filter((payment) => {
    if (!normalizedSearchTerm) return true;
    const linkedBill = bills.find((bill) => bill.id === payment.supplierInvoiceId);
    const haystack = [
      payment.reference,
      payment.number,
      payment.supplier?.name,
      payment.supplier?.code,
      payment.notes,
      payment.displayReference,
      payment.date ? formatDateEs(payment.date) : '',
      payment.amount,
      Number(payment.amount || 0).toLocaleString(),
      getMethodLabel(payment.method),
      linkedBill?.number,
      linkedBill?.status,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedSearchTerm);
  });

  const colFilters = useColumnFilters();
  const hasValueColumnFilters = Object.values(colFilters.state).some((filter) => (filter.values || []).length > 0);
  const tenantQueryKey = String((user as any)?.clientTenantId || (user as any)?.tenantId || 'current');
  const paymentInvoiceLookupQuery = useQuery({
    queryKey: ['purchases', 'payment-invoice-lookup', tenantQueryKey, localDoc?.supplierId || '', selectedBranchId, paymentApplicationTarget],
    queryFn: ({ signal }) => supplierInvoicesService.getAllLookup({
      supplierId: localDoc?.supplierId || undefined,
      branchId: selectedBranchId || undefined,
      pageSize: 200,
    }, signal),
    enabled: editingId === 'NEW' && paymentApplicationTarget === 'INVOICE' && Boolean(localDoc?.supplierId),
    staleTime: 30_000,
  });
  const availableInvoices = useMemo(() => {
    const invoices = new Map<string, SupplierInvoice | SupplierInvoicePaymentLookup>();
    bills.forEach((invoice) => invoices.set(invoice.id, invoice));
    (paymentInvoiceLookupQuery.data || []).forEach((invoice) => invoices.set(invoice.id, invoice));
    return invoices;
  }, [bills, paymentInvoiceLookupQuery.data]);
  const filteredSummaryReportQuery = useQuery({
    queryKey: ['purchases', 'payments-kpi-filtered-report', tenantQueryKey, searchTerm.trim(), selectedBranchId],
    queryFn: ({ signal }) => fetchAllReportPages<PaymentMade>(
      (filters) => paymentsService.getAll(filters as any, signal),
      { pageSize: 5000, report: true, search: searchTerm.trim(), branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasValueColumnFilters,
    staleTime: 0,
  });
  const filterGetters = {
    supplier: (row: PaymentMade) => row.supplier?.name || '-',
    date: (row: PaymentMade) => (row.date ? new Date(row.date).getTime() : null),
    amount: (row: PaymentMade) => Number(row.amount || 0),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const summaryGroupedPayments = useMemo(
    () => groupMadePayments(filteredSummaryReportQuery.data || [], baseCurrency, globalRate, toBaseAmount),
    [filteredSummaryReportQuery.data, baseCurrency, globalRate, toBaseAmount],
  );
  const summaryFilteredData = hasValueColumnFilters ? colFilters.applyTo(summaryGroupedPayments, filterGetters) : [];
  const kpiSummaryLoading = Boolean(summaryLoading || (hasValueColumnFilters && filteredSummaryReportQuery.isPending));
  const kpiSummaryError = Boolean(summaryError || (hasValueColumnFilters && filteredSummaryReportQuery.isError));
  const kpiSummaryAvailable = !kpiSummaryLoading && !kpiSummaryError
    && (hasValueColumnFilters ? Array.isArray(filteredSummaryReportQuery.data) : Boolean(summaryData));

  const linkedInvoiceForPayment = (payment: PaymentMade) =>
    payment.supplierInvoice || (payment.supplierInvoiceId ? availableInvoices.get(payment.supplierInvoiceId) : null) || null;
  const selectedInvoice = localDoc?.supplierInvoiceId
    ? availableInvoices.get(localDoc.supplierInvoiceId) || (localDoc as any).supplierInvoice || null
    : null;
  const selectedInvoiceReceiptNumber = selectedInvoice
    ? ('receiptNumber' in selectedInvoice ? selectedInvoice.receiptNumber : (selectedInvoice as any).purchaseReceipt?.number)
    : null;
  const selectedInvoiceDetailSummary = selectedInvoice && 'detailSummary' in selectedInvoice
    ? selectedInvoice.detailSummary
    : '';
  const selectedSupplier = suppliers.find((supplier) => supplier.id === localDoc?.supplierId) || null;
  const getPaymentLineBase = (line: PurchasePaymentLine) => toBaseAmount(
    Number(line.amount || 0),
    line.currency,
    line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
  );
  const paymentTotalBase = paymentLines.reduce((sum, line) => sum + getPaymentLineBase(line), 0);
  const originalEditingPaymentBase = editingId && editingId !== 'NEW' && localDoc
    ? Number(localDoc.baseAmount ?? toBaseAmount(Number(localDoc.amount || 0), localDoc.currency, Number(localDoc.exchangeRate || globalRate)))
    : 0;
  const originalEditingPayment = editingId && editingId !== 'NEW' ? data.find((payment) => payment.id === editingId) : null;
  const originalGeneralBalancePaymentBase = originalEditingPayment?.balanceApplicationType === 'GENERAL_BALANCE'
    ? Number(originalEditingPayment.baseAmount ?? toBaseAmount(Number(originalEditingPayment.amount || 0), originalEditingPayment.currency, Number(originalEditingPayment.exchangeRate || globalRate)))
    : 0;
  const selectedGeneralBalanceAvailableBase = Math.max(0, Number(selectedSupplier?.openingBalanceDue || 0) + originalGeneralBalancePaymentBase);
  const selectedInvoiceBalanceBase = selectedInvoice
    ? Math.max(0, toBaseAmount(
      Number((selectedInvoice as any).balance ?? (selectedInvoice as any).total ?? 0),
      (selectedInvoice as any).currency,
      Number((selectedInvoice as any).exchangeRate || globalRate),
    ) + originalEditingPaymentBase)
    : 0;
  const paymentRemainingBase = selectedInvoice
    ? Math.max(0, selectedInvoiceBalanceBase - paymentTotalBase)
    : 0;
  const selectedInvoiceCurrency = selectedInvoice && String((selectedInvoice as any).currency || baseCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
  const selectedInvoiceRate = Number((selectedInvoice as any)?.exchangeRate || globalRate || 1);
  const paymentTotalInInvoiceCurrency = selectedInvoice
    ? convertBetweenCurrencies(paymentTotalBase, baseCurrency, selectedInvoiceCurrency, 1, selectedInvoiceRate)
    : 0;
  const paymentRemainingInInvoiceCurrency = selectedInvoice
    ? convertBetweenCurrencies(paymentRemainingBase, baseCurrency, selectedInvoiceCurrency, 1, selectedInvoiceRate)
    : 0;
  const paymentOverInvoiceBalance = Boolean(selectedInvoice && paymentTotalBase > selectedInvoiceBalanceBase + 0.01);
  const paymentOverGeneralBalance = paymentApplicationTarget === 'GENERAL_BALANCE' && paymentTotalBase > selectedGeneralBalanceAvailableBase + 0.01;
  const expectedPaymentAmount = (payment: PaymentMade) => {
    const invoice = linkedInvoiceForPayment(payment) as any;
    return Number(invoice?.total || payment.amount || 0);
  };
  const paidPaymentAmount = (payment: PaymentMade) => {
    const invoice = linkedInvoiceForPayment(payment) as any;
    return invoice?.amountPaid !== undefined && invoice?.amountPaid !== null
      ? Number(invoice.amountPaid)
      : Number(payment.amount || 0);
  };
  const paymentExpectedCurrency = (payment: PaymentMade) => {
    const invoice = linkedInvoiceForPayment(payment) as any;
    return invoice?.currency || payment.currency;
  };
  const paymentExpectedRate = (payment: PaymentMade) => {
    const invoice = linkedInvoiceForPayment(payment) as any;
    return invoice?.exchangeRate || payment.exchangeRate;
  };

  const handleExportListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page', exportFilter = 'all') => {
    const exportToastId = toast.loading('Generando reporte de pagos...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<PaymentMade>((page, pageSize) => paymentsService.getAll({ page, pageSize, search: searchTerm.trim() || undefined, branchId: selectedBranchId || undefined, report: true, export: true, light: true }))
        : data;
      const allGroupedPayments = groupMadePayments(allRows, baseCurrency, globalRate, toBaseAmount);
      const exportFiltered = allGroupedPayments.filter((payment) => {
        if (exportFilter !== 'all') {
          const paymentMethods = [
            payment.method,
            ...(payment.payments || []).map((child) => child.method),
          ].map((method) => String(method || '').toUpperCase());
          if (!paymentMethods.includes(exportFilter.toUpperCase())) return false;
        }
        if (!normalizedSearchTerm) return true;
        const linkedBill = bills.find((bill) => bill.id === payment.supplierInvoiceId);
        const haystack = [
          payment.reference,
          payment.number,
          payment.supplier?.name,
          payment.supplier?.code,
          payment.notes,
          payment.displayReference,
          payment.date ? formatDateEs(payment.date) : '',
          payment.amount,
          Number(payment.amount || 0).toLocaleString(),
          getMethodLabel(payment.method),
          linkedBill?.number,
          linkedBill?.status,
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(normalizedSearchTerm);
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      const totalPaid = exportRows.reduce((sum, payment) => sum + convertBetweenCurrencies(
        paidPaymentAmount(payment),
        (linkedInvoiceForPayment(payment)?.currency || payment.currency || displayCurrency) as any,
        displayCurrency as any,
        Number(linkedInvoiceForPayment(payment)?.exchangeRate || payment.exchangeRate || globalRate || 1),
        Number(globalRate || 1),
      ), 0);
      await generatePurchaseListPDF({
        title: 'Pagos realizados',
        rows: exportRows,
        subtitle: [`Búsqueda: ${searchTerm || 'Todas'}`, selectedBranchId ? `Sucursal: ${selectedBranchId}` : '', exportFilter !== 'all' ? `Método: ${exportFilter}` : 'Método: Todos'].filter(Boolean).join(' · '),
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.payment-made',
        summary: { label: 'Total pagado', value: formatConvertedAmount(totalPaid, displayCurrency as any, globalRate), columnIndex: 4 },
        summaryPlacement: 'footer',
        columns: [
          { label: 'Referencia', value: (row) => row.displayReference || paymentReferenceLabel(row) },
          { label: 'Proveedor', value: (row) => row.supplier?.name || 'Sin proveedor' },
          { label: 'Fecha', value: (row) => row.date ? formatDateEs(row.date) : '—' },
          { label: 'Comprometido', align: 'right', value: (row) => formatConvertedAmount(expectedPaymentAmount(row), paymentExpectedCurrency(row), paymentExpectedRate(row)) },
          { label: 'Pagado', align: 'right', value: (row) => formatConvertedAmount(paidPaymentAmount(row), linkedInvoiceForPayment(row)?.currency || row.currency, linkedInvoiceForPayment(row)?.exchangeRate || row.exchangeRate) },
          { label: 'Método', align: 'center', value: (row) => getMethodLabel(row.method) },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el reporte', { id: exportToastId });
    }
  };

  const handleExportExcel = async () => {
    try {
      const allRows = await fetchAllPaginatedRows<PaymentMade>((page, pageSize) => paymentsService.getAll({ page, pageSize, search: searchTerm.trim() || undefined, branchId: selectedBranchId || undefined, report: true, export: true, light: true }));
      const allGroupedPayments = groupMadePayments(allRows, baseCurrency, globalRate, toBaseAmount);
      const exportFiltered = allGroupedPayments.filter((payment) => {
        if (!normalizedSearchTerm) return true;
        const linkedBill = bills.find((bill) => bill.id === payment.supplierInvoiceId);
        const haystack = [payment.reference, payment.number, payment.supplier?.name, payment.supplier?.code, payment.notes, payment.displayReference, payment.date ? formatDateEs(payment.date) : '', payment.amount, Number(payment.amount || 0).toLocaleString(), getMethodLabel(payment.method), linkedBill?.number, linkedBill?.status]
          .filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(normalizedSearchTerm);
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      createReportWorkbook({
        fileName: 'pagos_realizados.xlsx',
        sheets: [{ name: 'Pagos', rows: exportRows.map(row => {
          const expectedCurrency = paymentExpectedCurrency(row);
          const paidCurrency = linkedInvoiceForPayment(row)?.currency || row.currency || displayCurrency;
          const paidRate = linkedInvoiceForPayment(row)?.exchangeRate || row.exchangeRate;
          return { Referencia: row.displayReference || paymentReferenceLabel(row), Proveedor: row.supplier?.name || 'Sin proveedor', Fecha: row.date || '—', Comprometido: convertDisplayAmount(Number(expectedPaymentAmount(row) || 0), expectedCurrency, paymentExpectedRate(row)), Pagado: convertDisplayAmount(Number(paidPaymentAmount(row) || 0), paidCurrency, paidRate), Moneda: displayMode === 'ORIGINAL' ? paidCurrency : displayCurrency, Metodo: getMethodLabel(row.method) };
        }) }],
        filters: { Búsqueda: searchTerm || 'Todas', Sucursal: selectedBranchId || 'Todas', Método: 'Todos', Moneda: displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel },
      });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el Excel de pagos realizados');
    }
  };

  const distinctSuppliers = [...new Map(filtered.map((p) => [p.supplier?.name || '-', p.supplier?.name || '-'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((p) => (p.supplier?.name || '-') === label).length }));

  const isSupplierActive = (supplierId?: string) =>
    !!supplierId && (suppliers.find((s) => s.id === supplierId)?.status || '').toUpperCase() === 'ACTIVE';

  const columns: ColumnDef<PaymentMade>[] = [
    { key: 'reference', header: 'N° Pago / Referencia', width: '175px',
      render: (_value, row) => <span className="text-xs font-mono text-muted-foreground">{row.displayReference || paymentReferenceLabel(row)}</span> },
    { key: 'supplierInvoiceId', header: 'Destino', width: '120px',
      render: (val, row) => {
        const invoice = bills.find((bill) => bill.id === val);
        return <span className="text-xs font-bold text-primary">{invoice?.number || (row.balanceApplicationType === 'GENERAL_BALANCE' ? 'Saldo general' : 'Anticipo')}</span>;
      } },
    { key: 'supplier',  header: 'Proveedor',
      headerExtra: <ColumnFilterMenu label="Proveedor" options={distinctSuppliers} selected={colFilters.state.supplier?.values || []} onSelect={(values) => colFilters.setValues('supplier', values)} sort={colFilters.state.supplier?.sort || null} onSort={(sort) => colFilters.setSort('supplier', sort)} />,
      render: (_v, row) => <span className="font-bold text-sm">{row.supplier?.name||'-'}</span> },
    { key: 'date',      header: 'Fecha',      width: '110px',
      headerExtra: <ColumnFilterMenu label="Fecha" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />,
      render: (val) => <span className="text-xs text-muted-foreground">{val ? formatDateEs(val) : '-'}</span> },
    { key: 'expectedPayment', header: 'Importe comprometido', width: '155px',
      render: (_val, row) => (
        <CurrencyValuationAmount amount={expectedPaymentAmount(row)} sourceCurrency={paymentExpectedCurrency(row)} sourceExchangeRate={paymentExpectedRate(row)} className="font-black text-amber-600 dark:text-amber-400" />
      ) },
    { key: 'paidAmount', header: 'Pagado', width: '130px',
      headerExtra: <ColumnFilterMenu label="Pagado" sort={colFilters.state.amount?.sort || null} onSort={(sort) => colFilters.setSort('amount', sort)} />,
      render: (_val, row) => (
        <CurrencyValuationAmount amount={paidPaymentAmount(row)} sourceCurrency={linkedInvoiceForPayment(row)?.currency || row.currency} sourceExchangeRate={linkedInvoiceForPayment(row)?.exchangeRate || row.exchangeRate} className="font-black text-emerald-500" />
      ) },
    { key: 'method',    header: 'Método',     width: '160px',
      render: (val, row) => <div className="flex min-w-0 flex-col items-start gap-1"><Badge variant="outline" className="text-[9px] uppercase bg-blue-500/10 text-blue-500 border-none">{String(val || '').toUpperCase() === 'MIXED' ? 'Pago mixto' : paymentMethodLabel(String(val || '').toUpperCase())}</Badge><span className="text-[9px] font-bold text-muted-foreground">{row.paymentLabel || 'Pago único'}{row.paymentCount && row.paymentCount > 1 ? ` · ${row.paymentCount} movimientos` : ''}</span></div> },
  ];

  const handleUpdate = async (id: string | number, updates: Partial<PaymentMade>) => {
    if (!canPerform('PURCHASES_PAYMENTS', 'read') || !canPerform('PURCHASES_PAYMENTS', 'edit')) return;
    const updateToastId = toast.loading('Guardando cambios en el pago...');
    try {
      const payload = { ...updates } as any;
      if (payload.method) payload.method = normalizeMethod(payload.method);
      delete payload.reference;
      await paymentsService.update(id as string, payload);
      toast.success('Pago actualizado', { id: updateToastId });
      onRefresh();
    }
    catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar', { id: updateToastId }); throw new Error('Update failed'); }
  };

  const uploadPaymentEvidence = async (invoiceId: string, paymentId: string, paymentReference?: string) => {
    for (const file of paymentEvidenceFiles) {
      const isImage = file.type.startsWith('image/');
      const extension = file.name.toLowerCase().split('.').pop() || '';
      const isDocument = ['pdf', 'doc', 'docx', 'xls', 'xlsx'].includes(extension) || file.type === 'application/pdf';
      if (!isImage && !isDocument) throw new Error(`El archivo ${file.name} debe ser una imagen o un documento compatible.`);
      const maxSize = 10 * 1024 * 1024;
      if (file.size > maxSize) throw new Error(`El archivo ${file.name} supera el límite permitido.`);

      const uploaded = await storageService.uploadFile('purchase-evidence', file, { folder: `pagos/${paymentId}` });
      await supplierInvoicesService.addAttachment(invoiceId, {
        fileName: `Pago-${paymentReference || paymentId}-${file.name}`,
        fileType: file.type || 'application/octet-stream',
        fileSize: file.size,
        fileUrl: uploaded.uri,
      });
    }
  };

  const handleSaveDoc = guard('handleSaveDoc', async () => {
    const canSavePayment = editingId === 'NEW'
      ? canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay')
      : canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'edit');
    if (!canSavePayment) return;
    const canManagePaymentEvidence = canPerform('PURCHASES_RECEIPTS', 'read')
      && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
    if (!localDoc?.supplierId) return toast.error('Seleccione un proveedor');
    const effectiveLines = paymentLines
      .map((line) => ({
        ...line,
        method: normalizeMethod(line.method),
        amount: Number(line.amount || 0),
        reference: String(line.reference || '').trim(),
      }))
      .filter((line) => line.amount > 0);
    if (!effectiveLines.length) return toast.error('El monto debe ser mayor a 0');
    if (effectiveLines.some((line) => requiresPaymentReference(line.method) && !line.reference)) {
      return toast.error('La referencia es obligatoria para tarjeta, transferencia o cheque');
    }
    if (accountingConnectionEnabled && effectiveLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId)) {
      return toast.error('Seleccione el banco de cada pago con tarjeta, transferencia o cheque');
    }
    const effectivePaymentBase = effectiveLines.reduce((sum, line) => sum + toBaseAmount(
      line.amount,
      line.currency,
      line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
    ), 0);
    const invoiceBalanceBase = selectedInvoice
      ? Math.max(0, toBaseAmount(
        Number((selectedInvoice as any).balance ?? (selectedInvoice as any).total ?? 0),
        (selectedInvoice as any).currency,
        Number((selectedInvoice as any).exchangeRate || globalRate),
      ) + originalEditingPaymentBase)
      : 0;
    if (selectedInvoice && effectivePaymentBase > invoiceBalanceBase + 0.01) {
      return toast.error('El pago no puede superar el saldo pendiente de la factura del proveedor');
    }
    if (paymentApplicationTarget === 'GENERAL_BALANCE' && effectivePaymentBase > selectedGeneralBalanceAvailableBase + 0.01) {
      return toast.error('El pago no puede superar el saldo pendiente general del proveedor');
    }
    if (paymentApplicationTarget === 'GENERAL_BALANCE' && selectedGeneralBalanceAvailableBase <= 0.01) {
      return toast.error('El proveedor no tiene saldo inicial pendiente para abonar');
    }
    if (selectedInvoice && effectivePaymentBase < invoiceBalanceBase - 0.01 && !partialPaymentEnabled) {
      return toast.error('Active "Pago parcial" para registrar solo una parte de la factura');
    }
    if (!isSupplierActive(localDoc.supplierId)) return toast.error('No se pueden registrar pagos a proveedores inactivos');
    if (paymentEvidenceFiles.length > 0 && !localDoc.supplierInvoiceId) {
      return toast.error('Seleccione una factura de proveedor para asociar las evidencias del pago');
    }
    if (paymentEvidenceFiles.length > 0 && !canManagePaymentEvidence) {
      return toast.error('No tiene permiso para adjuntar comprobantes a la factura del proveedor');
    }
    for (const file of paymentEvidenceFiles) {
      const extension = file.name.toLowerCase().split('.').pop() || '';
      const isImage = file.type.startsWith('image/');
      const isDocument = ['pdf', 'doc', 'docx', 'xls', 'xlsx'].includes(extension) || file.type === 'application/pdf';
      const maxSize = 10 * 1024 * 1024;
      if (!isImage && !isDocument) return toast.error(`El archivo ${file.name} debe ser una imagen o un documento compatible`);
      if (file.size > maxSize) return toast.error(`El archivo ${file.name} supera el límite permitido`);
    }
    
    const saveToastId = toast.loading(editingId === 'NEW' ? 'Registrando pago a proveedor...' : 'Guardando pago a proveedor...');
    try {
      const firstLine = effectiveLines[0];
      const lineCurrency = (value: unknown) => String(value || displayCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
      const currency = lineCurrency(firstLine.currency);
      const exchangeRate = currency === baseCurrency ? 1 : Number(firstLine.exchangeRate || globalRate);
      const amount = Number(effectiveLines.reduce((sum, line) => sum + line.amount, 0).toFixed(getCurrencyDecimalPlaces()));
      const isMixedPayment = effectiveLines.length > 1;
      const baseAmount = Number(effectiveLines.reduce((sum, line) => sum + toBaseAmount(
        line.amount,
        lineCurrency(line.currency),
        lineCurrency(line.currency) === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
      ), 0).toFixed(getCurrencyDecimalPlaces()));
      const payload = {
        ...localDoc,
        balanceApplicationType: paymentApplicationTarget === 'GENERAL_BALANCE' ? 'GENERAL_BALANCE' : null,
        method: firstLine.method,
        amount,
        currency,
        exchangeRate,
        baseAmount,
        bankAccountId: !isMixedPayment && isBankPaymentMethod(firstLine.method, true) ? firstLine.bankAccountId : undefined,
        reference: !isMixedPayment && requiresPaymentReference(firstLine.method) ? firstLine.reference : undefined,
      } as any;
      let savedPayment: PaymentMade;
      if (editingId === 'NEW') {
        savedPayment = isMixedPayment
          ? await paymentsService.createMixed({
            ...payload,
            payments: effectiveLines.map((line) => ({
              method: line.method,
              amount: line.amount,
              currency: lineCurrency(line.currency),
              exchangeRate: lineCurrency(line.currency) === baseCurrency ? 1 : Number(line.exchangeRate || globalRate),
              baseAmount: Number(toBaseAmount(line.amount, lineCurrency(line.currency), lineCurrency(line.currency) === baseCurrency ? 1 : Number(line.exchangeRate || globalRate)).toFixed(getCurrencyDecimalPlaces())),
              bankAccountId: line.bankAccountId,
              reference: hasPaymentReferenceField(line.method) ? line.reference : undefined,
              notes: payload.notes,
            })),
          })
          : await paymentsService.create(payload);
      } else {
        if ((localDoc as any).payments?.length > 1) {
          throw new Error('Los pagos mixtos se consultan desde su desglose; anule el paquete y registre uno nuevo para modificarlo.');
        }
        savedPayment = await paymentsService.update(editingId!, payload);
      }

      let evidenceError = '';
      if (paymentEvidenceFiles.length > 0 && payload.supplierInvoiceId) {
        try {
          await uploadPaymentEvidence(String(payload.supplierInvoiceId), String(savedPayment.id), String(payload.reference || savedPayment.number || savedPayment.id));
        } catch (e: any) {
          evidenceError = e?.response?.data?.message || e?.message || 'No se pudieron adjuntar las evidencias.';
        }
      }
      toast.success(editingId === 'NEW' ? 'Pago registrado exitosamente' : 'Pago guardado', { id: saveToastId });
      if (evidenceError) toast.error(`El pago quedó registrado, pero ${evidenceError.toLowerCase()}`);
      setPaymentEvidenceFiles([]);
      setEditingId(null);
      onRefresh();
    } catch (e: any) { 
        toast.error(e?.response?.data?.message || e?.message || 'Error al registrar', { id: saveToastId });
    }
  });

  const currentBills = paymentInvoiceLookupQuery.data || bills.filter((b) => {
    if (!localDoc?.supplierId) return false;
    const sameSupplier = String(b.supplierId || '') === String(localDoc.supplierId || '');
    const isOpen = ['PENDING', 'PARTIAL', 'CREDIT', 'OVERDUE'].includes(String(b.status || '').toUpperCase());
    return sameSupplier && isOpen && Number(b.balance ?? b.total ?? 0) > 0.01;
  });

  const handleDownloadPaymentPdf = async (payment: PaymentMade, format: PdfDownloadFormat = 'configured') => {
    const exportToastId = toast.loading('Generando comprobante de pago...');
    try {
      const paymentRows = payment.payments?.length ? payment.payments : [payment];
      await generatePurchaseRecordPDF({
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.payment-made',
        document: {
          title: 'Pago a proveedor',
          number: String(payment.number || payment.reference || payment.id),
          date: payment.date ? formatDateEs(payment.date) : undefined,
          status: payment.isActive === false ? 'Anulado' : 'Pagado',
          supplier: payment.supplier?.name || 'Sin proveedor',
          fields: [
            { label: 'Destino', value: linkedInvoiceForPayment(payment)?.number || (payment.balanceApplicationType === 'GENERAL_BALANCE' ? 'Abono al saldo general' : 'Anticipo') },
            { label: 'Tipo', value: payment.paymentLabel || 'Pago único' },
            { label: 'Referencia', value: payment.displayReference || paymentReferenceLabel(payment) },
          ],
          lines: paymentRows.map((row) => ({ description: getMethodLabel(row.method), quantity: 1, unitPrice: formatConvertedAmount(Number(row.amount || 0), row.currency || displayCurrency, row.exchangeRate || payment.exchangeRate), total: formatConvertedAmount(Number(row.amount || 0), row.currency || displayCurrency, row.exchangeRate || payment.exchangeRate), secondary: `Referencia: ${paymentReferenceLabel(row)}${row.bankAccountId ? ` · Banco: ${row.bankAccountId}` : ''}` })),
          totals: [
            { label: 'Subtotal', value: formatConvertedAmount(Number(payment.amount || 0), payment.currency || displayCurrency, payment.exchangeRate) },
            { label: 'Impuestos', value: formatConvertedAmount(0, payment.currency || displayCurrency, payment.exchangeRate) },
            { label: 'Descuento', value: formatConvertedAmount(0, payment.currency || displayCurrency, payment.exchangeRate) },
          ],
          total: formatConvertedAmount(Number(payment.amount || 0), payment.currency || displayCurrency, payment.exchangeRate),
          totalLabel: 'Total pagado',
          notes: [payment.notes, paymentVariantDetails(payment)].filter(Boolean).join('\n'),
        },
      });
      toast.success('Comprobante generado', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el comprobante', { id: exportToastId });
    }
  };

  if (editingId && localDoc) {
    const isNew = editingId === 'NEW';
    const canCreatePayment = canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay');
    const canEditPayment = canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'edit');
    const canManagePaymentEvidence = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
    
    return (
      <div className="space-y-6 animate-in slide-in-from-right duration-300" data-tour="purchases-form-title">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => setEditingId(null)} className="rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div>
              <h2 className="nh-module-title">{isNew ? 'Registrar Pago' : `Pago ${localDoc.reference}`}</h2>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Desembolsos y Abonos</p>
            </div>
          </div>
          <div className="flex items-center gap-3" data-tour="purchases-form-actions">
            <PurchaseViewTutorial view="payments" context="form" />
             {!isNew && canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'cancel') && (
                 <Button variant="outline" className="rounded-xl border-rose-500/50 text-rose-500 hover:bg-rose-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={() => { setPendingCancelId(editingId); setCancelReason(''); }}>
                  <Ban className="mr-2 size-3.5" /> Anular
                </Button>
             )}
            {((isNew && canCreatePayment) || (!isNew && canEditPayment)) && (
              <Button onClick={handleSaveDoc} disabled={paymentOverInvoiceBalance || paymentOverGeneralBalance || paymentLines.some((line) => requiresPaymentReference(line.method) && !line.reference?.trim()) || (accountingConnectionEnabled && paymentLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId))} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">
                Guardar Pago
              </Button>
            )}
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <Card className="rounded-2xl border-border/50 col-span-2 md:col-span-1" data-tour="purchases-form-data">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información del Pago</p>
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="col-span-2">
                    <p className="text-[10px] text-muted-foreground mb-1">Proveedor</p>
                    <Combobox
                      disabled={isNew ? !canCreatePayment : !canEditPayment}
                      options={suppliers
                        .filter(s => (s.status || '').toUpperCase() === 'ACTIVE' || s.id === localDoc.supplierId)
                        .map(s => ({ label: s.name, value: s.id, description: [(s as any).isCreditor ? 'ACREEDOR' : '', s.companyName, s.code ? `[${s.code}]` : '', s.phone || ''].filter(Boolean).join(' · ') || 'Sin datos adicionales' }))}
                      value={localDoc.supplierId || ''}
                      onChange={(val) => setLocalDoc({
                        ...localDoc,
                        supplierId: val,
                        supplierInvoiceId: '',
                        balanceApplicationType: paymentApplicationTarget === 'GENERAL_BALANCE' ? 'GENERAL_BALANCE' : null,
                      })}
                      placeholder="Seleccionar proveedor..."
                    />
                  </div>
                  <div className="col-span-2">
                    <p className="text-[10px] text-muted-foreground mb-1">Destino del pago</p>
                    <Select
                      disabled={(isNew ? !canCreatePayment : !canEditPayment) || (!isNew && Boolean(localDoc.supplierInvoiceId))}
                      value={paymentApplicationTarget}
                      onValueChange={(value) => {
                        setPartialPaymentEnabled(false);
                        setPaymentApplicationTarget(value as 'ADVANCE' | 'INVOICE' | 'GENERAL_BALANCE');
                        setLocalDoc({
                          ...localDoc,
                          supplierInvoiceId: '',
                          balanceApplicationType: value === 'GENERAL_BALANCE' ? 'GENERAL_BALANCE' : null,
                        });
                      }}
                    >
                      <SelectTrigger className="h-10 w-full max-w-full text-xs font-bold"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ADVANCE">Anticipo al proveedor</SelectItem>
                        <SelectItem value="INVOICE" disabled={!isNew && !localDoc.supplierInvoiceId}>Factura de proveedor</SelectItem>
                        <SelectItem value="GENERAL_BALANCE">Abono al saldo general</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {paymentApplicationTarget === 'INVOICE' && <div className="col-span-2">
                    <p className="text-[10px] text-muted-foreground mb-1">Recepción / factura a pagar</p>
                    <p className="mb-2 text-[10px] text-muted-foreground">Seleccione el documento del proveedor. Si proviene de una recepción, se muestra su número y el detalle asociado.</p>
                    <Combobox
                      disabled={(isNew ? !canCreatePayment : !canEditPayment) || paymentInvoiceLookupQuery.isFetching}
                      options={currentBills.map((s) => {
                        const receiptNumber = 'receiptNumber' in s ? s.receiptNumber : null;
                        const detailSummary = 'detailSummary' in s ? s.detailSummary : '';
                        const invoiceCurrency = String(s.currency || baseCurrency).toUpperCase() === 'USD' ? 'USD' : 'NIO';
                        return {
                          label: [
                            `Factura ${s.number}`,
                            receiptNumber ? `Recepción ${receiptNumber}` : 'Sin recepción vinculada',
                            detailSummary,
                            `Saldo ${formatExplicitAmount(Number(s.balance ?? s.total ?? 0), invoiceCurrency)}`,
                          ].filter(Boolean).join(' · '),
                          description: `Vence ${s.dueDate ? formatDateEs(s.dueDate) : 'sin fecha'}`,
                          value: s.id,
                        };
                      })}
                      value={localDoc.supplierInvoiceId || ''}
                      onChange={(val) => {
                          const b = currentBills.find(x => x.id === val);
                          const nextCurrency = displayCurrency;
                          const nextAmount = Number(b ? (b.balance ?? b.total) : (localDoc.amount || 0));
                          const nextAmountInPaymentCurrency = b
                            ? Number(convertBetweenCurrencies(nextAmount, b.currency || baseCurrency, nextCurrency, Number(b.exchangeRate || 1), paymentLineRate(nextCurrency)).toFixed(getCurrencyDecimalPlaces()))
                            : Number(convertBetweenCurrencies(nextAmount, localDoc.currency || displayCurrency, nextCurrency, Number(localDoc.exchangeRate || globalRate), paymentLineRate(nextCurrency)).toFixed(getCurrencyDecimalPlaces()));
                          setLocalDoc({
                          ...localDoc,
                          supplierInvoiceId: val,
                          balanceApplicationType: null,
                            amount: nextAmountInPaymentCurrency,
                            currency: nextCurrency,
                            exchangeRate: paymentLineRate(nextCurrency),
                          });
                          setPartialPaymentEnabled(false);
                          setPaymentLines((current) => current.map((line, index) => index === 0 ? {
                            ...line,
                            amount: b ? Number(convertBetweenCurrencies(nextAmount, b.currency || baseCurrency, line.currency, Number(b.exchangeRate || 1), Number(line.exchangeRate || paymentLineRate(line.currency))).toFixed(getCurrencyDecimalPlaces())) : nextAmountInPaymentCurrency,
                          } : line));
                      }}
                      placeholder={!localDoc.supplierId ? 'Primero seleccione un proveedor' : paymentInvoiceLookupQuery.isFetching ? 'Cargando documentos...' : 'Seleccionar recepción o factura abierta'}
                      emptyMessage={paymentInvoiceLookupQuery.isError ? 'No se pudieron cargar los documentos de este proveedor.' : 'No hay facturas abiertas para este proveedor.'}
                    />
                    {paymentInvoiceLookupQuery.isError && <p role="alert" className="mt-1 text-[10px] font-medium text-destructive">No fue posible consultar las facturas. Intente actualizar la vista.</p>}
                  </div>}
                  {paymentApplicationTarget === 'GENERAL_BALANCE' && <div className="col-span-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.05] p-3">
                    <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">Abono al saldo general</p>
                    <p className="mt-1 text-xs text-muted-foreground">Se aplicará solo al saldo inicial pendiente, sin modificar facturas ni créditos del proveedor.</p>
                    <p className="mt-2 text-xs font-bold">Disponible: {formatConvertedAmount(selectedGeneralBalanceAvailableBase, baseCurrency)}</p>
                    {paymentOverGeneralBalance && <p className="mt-1 text-[10px] font-bold text-rose-600">El pago excede el saldo pendiente general.</p>}
                  </div>}
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Fecha de Pago</p>
                    <Input 
                      disabled={isNew ? !canCreatePayment : !canEditPayment}
                      type="date" 
                      value={localDoc.date ? new Date(localDoc.date).toISOString().split('T')[0] : ''} 
                      onChange={(e) => setLocalDoc({ ...localDoc, date: new Date(e.target.value).toISOString() })} 
                      className="h-8 text-xs" 
                    />
                  </div>
                  <div className="col-span-2 rounded-2xl border border-border/60 bg-muted/10 p-3">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Formas de pago</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">Un pago mixto se registra como un solo paquete con su desglose interno.</p>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                        {selectedInvoice && <label
                          className={cn(
                            'flex items-center gap-2 text-[10px] font-black uppercase tracking-widest',
                            paymentOverInvoiceBalance ? 'cursor-not-allowed text-muted-foreground/50' : 'cursor-pointer text-muted-foreground',
                          )}
                          title={paymentOverInvoiceBalance ? 'El monto no puede superar el saldo de la factura' : undefined}
                        >
                          <Switch checked={partialPaymentEnabled} onCheckedChange={setPartialPaymentEnabled} disabled={paymentOverInvoiceBalance} aria-label="Activar pago parcial" />
                          Pago parcial
                        </label>}
                        <Badge variant="outline" className="shrink-0 border-primary/20 bg-primary/5 text-primary">Mixto permitido</Badge>
                      </div>
                    </div>
                    <div className="mt-3 space-y-3">
                      {paymentLines.map((line, index) => (
                        <div key={`${index}-${line.method}`} className="rounded-xl border border-border/60 bg-background/70 p-3">
                          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,10rem)_minmax(7rem,10rem)_auto] sm:items-start">
                            <div>
                              <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Método</p>
                              <Select
                                disabled={isNew ? !canCreatePayment : !canEditPayment}
                                value={normalizeMethod(line.method)}
                                onValueChange={(method) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, method: method as PurchasePaymentMethod, bankAccountId: undefined, reference: '' } : item))}
                              >
                                <SelectTrigger className="h-10 w-full max-w-full text-xs font-bold uppercase"><SelectValue /></SelectTrigger>
                                <SelectContent>{methodOpts.map((method) => <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>)}</SelectContent>
                              </Select>
                            </div>
                            <CurrencySelector
                              value={line.currency}
                              baseCurrency={baseCurrency}
                              exchangeRate={globalRate}
                              label="Moneda"
                              disabled={isNew ? !canCreatePayment : !canEditPayment}
                              onChange={(newCurrency) => setPaymentLines((current) => current.map((item, itemIndex) => {
                                if (itemIndex !== index) return item;
                                const previousRate = item.currency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate);
                                const nextRate = paymentLineRate(newCurrency);
                                  return {
                                    ...item,
                                    amount: Number(convertBetweenCurrencies(Number(item.amount || 0), item.currency, newCurrency, previousRate, nextRate).toFixed(getCurrencyDecimalPlaces())),
                                    currency: newCurrency,
                                    exchangeRate: nextRate,
                                    bankAccountId: undefined,
                                    cardCommissionPercent: 0,
                                    cardCommissionAmount: 0,
                                    cardCommissionAccountId: undefined,
                                  };
                              }))}
                            />
                            <div>
                              <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto ({getCurrencySymbol(line.currency)})</p>
                              <Input
                                disabled={isNew ? !canCreatePayment : !canEditPayment}
                                type="text"
                                inputMode="decimal"
                                min="0"
                                value={Number(line.amount || 0) === 0 ? '' : formatDecimalInput(line.amount)}
                                onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, amount: normalizeDecimalInput(event.target.value) } : item))} currencyPrecision />
                            </div>
                            <Button type="button" variant="ghost" size="icon" disabled={paymentLines.length === 1} onClick={() => setPaymentLines((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Eliminar forma de pago" className="size-10 shrink-0 text-muted-foreground hover:text-rose-500 sm:mt-[19px]"><Trash2 className="size-4" /></Button>
                          </div>
                          {selectedInvoice && line.currency !== selectedInvoiceCurrency && <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente factura: {formatExplicitAmount(getPaymentLineDocumentAmount(line, selectedInvoiceCurrency, selectedInvoiceRate, baseCurrency, convertBetweenCurrencies), selectedInvoiceCurrency)}</p>}
                          {isBankPaymentMethod(line.method, true) && (accountingConnectionEnabled || financeConnectionEnabled) && <BankAccountSelect currency={line.currency} className="mt-2" value={line.bankAccountId} onChange={(bankAccountId) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, bankAccountId } : item))} label={accountingConnectionEnabled ? "Banco del pago" : "Banco opcional para el movimiento financiero"} required={accountingConnectionEnabled} />}
                          {hasPaymentReferenceField(line.method) && <div className="mt-2">
                            <p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Referencia *</p>
                            <Input value={line.reference || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} placeholder="Transferencia, voucher, cheque..." required={requiresPaymentReference(line.method)} />
                          </div>}
                        </div>
                      ))}
                      <Button type="button" variant="outline" className="w-full border-dashed text-[10px] font-black uppercase tracking-widest" onClick={() => setPaymentLines((current) => [...current, paymentLine('CARD')])}>
                        <Plus className="mr-2 size-4" /> Agregar pago mixto
                      </Button>
                    </div>
                  </div>
                  {selectedInvoice && <div className="col-span-2 rounded-2xl border border-amber-500/25 bg-amber-500/[0.05] p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">Liquidación de la factura</p>
                        <p className="mt-1 text-[10px] text-muted-foreground">Puede pagarla completa o registrar un abono para continuar después.</p>
                        {(selectedInvoiceReceiptNumber || selectedInvoiceDetailSummary) && <p className="mt-1 text-[10px] font-semibold text-foreground">{[
                          selectedInvoiceReceiptNumber ? `Recepción ${selectedInvoiceReceiptNumber}` : '',
                          selectedInvoiceDetailSummary,
                        ].filter(Boolean).join(' · ')}</p>}
                      </div>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
                      <div><span className="block text-[9px] font-black uppercase tracking-widest text-muted-foreground">Saldo anterior</span><span className="font-bold">{formatConvertedAmount(selectedInvoiceBalanceBase, baseCurrency)}</span></div>
                      <div><span className="block text-[9px] font-black uppercase tracking-widest text-muted-foreground">Este pago</span><span className="font-bold text-emerald-600 dark:text-emerald-400">{formatExplicitAmount(paymentTotalInInvoiceCurrency, selectedInvoiceCurrency)}</span><span className="block text-[10px] text-muted-foreground">Base: {formatConvertedAmount(paymentTotalBase, baseCurrency)}</span></div>
                       <div><span className="block text-[9px] font-black uppercase tracking-widest text-muted-foreground">Pendiente</span><span className={cn('font-bold', paymentRemainingBase > 0.01 ? 'text-amber-600' : 'text-emerald-600 dark:text-emerald-400')}>{formatExplicitAmount(paymentRemainingInInvoiceCurrency, selectedInvoiceCurrency)}</span><span className="block text-[10px] text-muted-foreground">Base: {formatConvertedAmount(paymentRemainingBase, baseCurrency)}</span></div>
                    </div>
                    {paymentOverInvoiceBalance && <p className="mt-2 text-[10px] font-bold text-rose-600">El monto excede el saldo de la factura.</p>}
                  </div>}
                  {canManagePaymentEvidence && <div className="col-span-2 rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
                    <div className="mb-2 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-foreground">Evidencias del pago</p>
                        <p className="text-[10px] text-muted-foreground">Comprobante en imagen o documento (PDF, DOCX, XLSX). Se asociará a la factura seleccionada.</p>
                      </div>
                      {!localDoc.supplierInvoiceId && <Badge variant="outline" className="w-fit border-amber-500/30 bg-amber-500/10 text-amber-600">Seleccione una factura</Badge>}
                    </div>
                    <Input
                      type="file"
                      multiple
                      accept="application/pdf,image/*,.pdf,.doc,.docx,.xls,.xlsx"
                      disabled={(isNew ? !canCreatePayment : !canEditPayment) || !localDoc.supplierInvoiceId}
                      onChange={(event) => setPaymentEvidenceFiles(Array.from(event.target.files || []))}
                      className="h-10 bg-background text-xs"
                    />
                    {paymentEvidenceFiles.length > 0 && <p className="mt-1 truncate text-[10px] text-muted-foreground">Archivos seleccionados: {paymentEvidenceFiles.map((file) => file.name).join(', ')}</p>}
                  </div>}
                  {!canManagePaymentEvidence && Boolean(localDoc.supplierInvoiceId) && <p className="col-span-2 text-[10px] text-muted-foreground">No puede adjuntar comprobantes a esta factura con los permisos actuales.</p>}
                  <div className="col-span-2">
                    <p className="text-[10px] text-muted-foreground mb-1">Notas ADicionales</p>
                    <Input 
                      disabled={isNew ? !canCreatePayment : !canEditPayment}
                      value={localDoc.notes || ''} 
                      onChange={(e) => setLocalDoc({ ...localDoc, notes: e.target.value })} 
                      className="h-8 text-xs" 
                      placeholder="Concepto interno..." 
                    />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/50" data-tour="purchases-form-summary">
            <CardContent className="p-6 flex flex-col justify-center h-full space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen del pago</p>
                <Badge variant="outline" className="border-emerald-500/20 bg-emerald-500/5 text-emerald-600">{paymentLines.length > 1 ? 'Pago mixto' : 'Pago único'}</Badge>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-border/50 pb-3">
                  <span className="font-black uppercase text-xs tracking-widest">Total entregado</span>
                  <span className="font-black text-xl text-emerald-500 tabular-nums">
                    {formatConvertedAmount(paymentTotalBase, baseCurrency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Equivalente base</span>
                  <span className="font-bold tabular-nums">
                    {formatConvertedAmount(paymentTotalBase, baseCurrency)}
                  </span>
                </div>
                <div className="rounded-xl border border-primary/15 bg-primary/[0.03] p-3 text-[10px] text-muted-foreground">
                  Cada método conserva su banco y referencia dentro del mismo pago. Efectivo no solicita referencia; tarjeta, transferencia y cheque la requieren.
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const toDisplayAmount = (amount: number, currency?: string, rate?: number) => valuationMode === 'CURRENT'
    ? convertCurrentAmount(amount, currency)
    : convertAmount(amount, currency, rate || globalRate);
  const paidTotalInDisplayCurrency = hasValueColumnFilters
    ? summaryFilteredData.reduce(
      (acc, payment) => acc + toDisplayAmount(Number(payment.amount ?? payment.baseAmount ?? 0), payment.currency, payment.exchangeRate),
      0,
    )
    : (summaryData?.valuationGroups || []).reduce(
      (acc, group) => acc + toDisplayAmount(Number(group.amount || 0), group.currency, group.exchangeRate),
      0,
    );
  const originalPaidAmounts = hasValueColumnFilters
    ? summarizeAmountsByCurrency(
      summaryFilteredData,
      (payment) => Number(payment.amount ?? payment.baseAmount ?? 0),
      (payment) => payment.currency,
      baseCurrency,
    )
    : summaryData?.currencyTotals || [];
  const summaryTransactionCount = hasValueColumnFilters
    ? summaryFilteredData.length
    : Number(summaryData?.transactionCount || 0);

  const kpis = [
    { title: 'Transacciones', value: kpiSummaryAvailable ? summaryTransactionCount : '—', icon: Hash, color: 'text-blue-500', bg: 'bg-blue-500/10' },
    { title: 'Conciliados', value: kpiSummaryAvailable ? summaryTransactionCount : '—', icon: CheckCircle2, color: 'text-emerald-500', bg: 'bg-emerald-500/10' },
  ];

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div><div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Pagos Realizados</h2><PurchaseViewTutorial view="payments" /></div></div>
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={kpiSummaryLoading}>
        <KpiSummaryNotice loading={kpiSummaryLoading} error={kpiSummaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {!kpiSummaryAvailable ? <PurchaseKpiCard title="Pagos Realizados" value="—" icon={TrendingDown} color="text-rose-500" bg="bg-rose-500/10" kind="indicator" /> : displayMode === 'ORIGINAL'
          ? originalPaidAmounts.map((summary) => <PurchaseKpiCard key={`paid-${summary.currency}`} title={`Pagos Realizados (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} icon={TrendingDown} color="text-rose-500" bg="bg-rose-500/10" kind="indicator" />)
          : <PurchaseKpiCard title={`Pagos Realizados (${displayCurrency}${valuationModeSuffix})`} value={formatCurrentAmount(paidTotalInDisplayCurrency, displayCurrency)} icon={TrendingDown} color="text-rose-500" bg="bg-rose-500/10" kind="indicator" />}
        {kpis.map((k, i) => (
          <PurchaseKpiCard key={i} title={k.title} value={k.value} icon={k.icon} color={k.color} bg={k.bg} kind="indicator" />
        ))}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          dataTourId="purchases-list-actions"
          searchPlaceholder="Buscar pago..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="pagos"
          preferenceKey="purchases.payments"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
          filterActive={layoutMode !== 'table'}
          filters={<ViewLayoutSelect preferenceKey="purchases.payments" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de pagos a proveedores" />}
          moreOptions={canPerform('PURCHASES_PAYMENTS', 'export') && <PdfDownloadButton
            asSubmenu label="Exportar" includePageSizes includeRoll={false}
            scopeSelector={{ pageCount: filteredData.length, totalCount: pagination?.total || filteredData.length }}
            filterSelector={{ label: 'Método de pago', defaultValue: 'all', options: [
              { value: 'all', label: 'Todos los métodos', description: 'Incluye todos los pagos' },
              ...methodOpts.map((method) => ({ value: method.value, label: method.label, description: `Incluye pagos por ${method.label.toLowerCase()}` })),
              { value: 'MIXED', label: 'Pago mixto', description: 'Incluye pagos con varios métodos' },
            ] }}
            onDownload={(format, scope, filter) => void handleExportListPdf(format, scope, filter)}
            onExcel={() => void handleExportExcel()}
          />}
          createAction={canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay') && <Button onClick={() => setEditingId('NEW')} className="h-10 gap-2 rounded-xl px-4 text-[10px] font-black uppercase tracking-widest"><Plus className="size-4" /> Registrar Pago</Button>}
        />
        <EditableDataTable preferenceKey="purchases.payments" showColumnVisibility={false} applySavedColumnVisibility data={filteredData} columns={columns} onRowUpdate={handleUpdate} onRowClick={(row) => setDetailPayment(row)} isLoading={loading} pagination={pagination} showSelection={canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'cancel')} layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'} highlightedRowId={highlightedTargetId} bulkAction="cancel"
          onBulkDelete={canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'cancel') ? async (ids) => {
            const paymentIds = new Set<string>();
            ids.forEach((id) => {
              const grouped = filteredData.find((payment) => payment.id === String(id));
              const details = grouped?.payments?.length ? grouped.payments : [{ id: String(id) } as PaymentMade];
              details.forEach((payment) => { if (payment.id && !String(payment.id).startsWith('new-')) paymentIds.add(String(payment.id)); });
            });
            if (!paymentIds.size) return;
            setCancelReason('');
            setCancelReasonAttempted(false);
            setPendingCancelGroup(null);
            setPendingBulkPaymentIds([...paymentIds]);
            setPendingCancelId('__bulk__');
          } : undefined}
           actions={(row) => (
              <div className="flex items-center gap-1">
                <Button title="Ver detalle completo" aria-label="Ver detalle completo del pago" variant="ghost" size="icon" className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={() => { setDetailPayment(null); setEditingId(row.id); }}><Eye className="size-4" /></Button>
                {canPerform('PURCHASES_PAYMENTS', 'edit') && !row.isGroupedPayment && <Button title="Editar pago" aria-label="Editar pago" variant="ghost" size="icon" className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={(event) => { event.stopPropagation(); setDetailPayment(null); setEditingId(row.id); }}><Pencil className="size-4" /></Button>}
              </div>
          )}
        />
      </div>
      <SupplierLoanPayablesPanel branchId={selectedBranchId} />
      <SalesDocumentDetailSheet
        document={detailPayment ? {
          id: detailPayment.id,
          number: String(detailPayment.number || detailPayment.reference || detailPayment.id),
          title: 'Pago a proveedor',
          customerName: detailPayment.supplier?.name || 'Sin proveedor',
          hideCustomer: true,
          status: detailPayment.isActive === false ? 'VOIDED' : 'PAID',
          totalLabel: formatConvertedAmount(Number(detailPayment.amount || 0), detailPayment.currency || displayCurrency, detailPayment.exchangeRate),
          sourceCurrency: detailPayment.currency || displayCurrency,
          sourceExchangeRate: detailPayment.exchangeRate,
          summaryDetails: [{ label: 'Tipo', value: detailPayment.paymentLabel || 'Pago único' }, { label: 'Método', value: getMethodLabel(detailPayment.method) }],
          metadata: [{ label: 'Fecha', value: detailPayment.date ? formatDateEs(detailPayment.date) : 'No disponible' }, { label: 'Destino', value: linkedInvoiceForPayment(detailPayment)?.number || (detailPayment.balanceApplicationType === 'GENERAL_BALANCE' ? 'Abono al saldo general' : 'Anticipo') }, { label: 'Referencia', value: detailPayment.displayReference || paymentReferenceLabel(detailPayment) }],
          lines: (detailPayment.payments?.length ? detailPayment.payments : [detailPayment]).map((payment, index) => ({ id: String(payment.id || index), description: getMethodLabel(payment.method), quantity: 1, unitPriceLabel: formatConvertedAmount(Number(payment.amount || 0), payment.currency || displayCurrency, payment.exchangeRate || detailPayment.exchangeRate), totalLabel: formatConvertedAmount(Number(payment.amount || 0), payment.currency || displayCurrency, payment.exchangeRate || detailPayment.exchangeRate), secondaryLabel: `Referencia: ${paymentReferenceLabel(payment)}${payment.bankAccountId ? ` · Banco: ${payment.bankAccountId}` : ''}` })),
          notes: detailPayment.notes,
        } : null}
        entity="PAYMENT_MADE"
        open={Boolean(detailPayment)}
        onClose={() => setDetailPayment(null)}
        extraActions={detailPayment ? <>
          {canPerform('PURCHASES_PAYMENTS', 'export') && (detailPayment.isGroupedPayment
            ? (detailPayment.payments || []).filter((row) => String(row.method || '').toUpperCase() === 'CHECK').map((row) => <CheckFormButton key={row.id} payment={{ ...detailPayment, ...row, supplier: row.supplier || detailPayment.supplier, supplierInvoice: row.supplierInvoice || detailPayment.supplierInvoice, notes: row.notes || detailPayment.notes }} />)
            : <CheckFormButton payment={detailPayment} />)}
          {canPerform('PURCHASES_PAYMENTS', 'edit') && !detailPayment.isGroupedPayment && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => { setDetailPayment(null); setEditingId(detailPayment.id); }}><Pencil className="size-4" /> Editar</Button>}
          {canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'cancel') && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-rose-500" onClick={() => { setPendingCancelId(detailPayment.id); setPendingCancelGroup(detailPayment); setCancelReason(''); }}><Ban className="size-4" /> Anular</Button>}
        </> : undefined}
        onDownloadPdf={canPerform('PURCHASES_PAYMENTS', 'export') ? (format) => detailPayment ? void handleDownloadPaymentPdf(detailPayment, format) : undefined : undefined}
      />
      <ConfirmDialog
        open={pendingCancelId !== null}
        onOpenChange={(open) => { if (!open && !cancelLoading) { setPendingCancelId(null); setPendingBulkPaymentIds(null); setPendingCancelGroup(null); setCancelReason(''); setCancelReasonAttempted(false); } }}
        title={pendingBulkPaymentIds ? `¿Anular ${pendingBulkPaymentIds.length} pagos?` : '¿Anular pago?'}
        description="El pago quedará anulado y se revertirá el saldo del proveedor y la factura asociada. Esta acción no se puede deshacer."
        confirmLabel={pendingBulkPaymentIds ? 'Anular pagos' : 'Anular Pago'}
        variant="destructive"
        loading={cancelLoading}
        onConfirm={async () => {
          if (!pendingCancelId || !canPerform('PURCHASES_PAYMENTS', 'read') || !canPerform('PURCHASES_PAYMENTS', 'cancel')) return;
          if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
          const cancelToastId = toast.loading(pendingBulkPaymentIds ? `Anulando ${pendingBulkPaymentIds.length} pagos a proveedor...` : 'Anulando pago a proveedor...');
          try {
            setCancelLoading(true);
            const details = pendingCancelGroup?.payments?.length ? pendingCancelGroup.payments : [{ id: pendingCancelId } as PaymentMade];
            const paymentIds = pendingBulkPaymentIds || [...new Set(details.map((payment) => String(payment.id)).filter((id) => id && !id.startsWith('new-')))]
            for (const paymentId of paymentIds) {
              await paymentsService.cancel(paymentId, cancelReason.trim());
            }
            toast.success(paymentIds.length > 1 ? 'Paquete de pagos anulado' : 'Pago anulado', { id: cancelToastId });
            setEditingId(null);
            onRefresh();
          } catch (e: any) {
            toast.error(e?.response?.data?.message || e?.message || 'Error al anular', { id: cancelToastId });
          } finally {
            setCancelLoading(false);
            setPendingCancelId(null);
            setPendingBulkPaymentIds(null);
            setPendingCancelGroup(null);
            setCancelReason('');
            setCancelReasonAttempted(false);
          }
        }}
        children={<RequiredReasonField id="supplier-payment-cancel-reason" label="Motivo de anulación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} placeholder="Ej.: pago duplicado, error en monto…" />}
      />
    </div>
  );
}
