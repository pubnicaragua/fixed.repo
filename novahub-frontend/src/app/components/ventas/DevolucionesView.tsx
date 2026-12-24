import { matchesDocumentNumber } from './purchaseLinks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  FileOutput, Plus, Clock, CheckCircle2, XCircle, Eye, ChevronLeft, ShieldCheck, Save
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { SalesActionTooltip, SalesActionTooltips } from './SalesActionTooltip';
import { Input, QuantityInput } from '../ui/input';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { useLocalStorageState } from '../../hooks/useLocalStorageState';
import { invoicesService, paymentsService, salesReturnsService } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { cn } from '../ui/utils';
import type { SalesReturn, Customer, Invoice, Product, SalesPaginationControls, SelectedSalesReturnCharge } from '../../types';
import { Badge } from '../ui/badge';
import { Combobox } from '../ui/Combobox';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { previewSalesTransactionPDF } from '../../utils/pdfGenerator';
import { SalesAccountingLegend } from './SalesAccountingLegend';
import { getMissingSalesPriceMessage, hasSalesProductPriceListConflicts } from '../../utils/salesPriceList';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';
import { SalesListToolbar } from './SalesListToolbar';
import { SalesViewTutorial } from './SalesViewTutorial';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { SalesKpiCard } from './SalesKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import type { SalesReturnKpiSummary } from '../../services/ventas.service';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from '../compras/PurchaseAlertsButton';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatCivilDateTime, formatDateEs, formatDateOnly } from '../../utils/dateFormat';
import { SALES_STATUS_COLORS, SALES_WORKFLOW_STATUS_COLORS } from '../../utils/salesStatus';
import { getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { SalesDocumentDetailSheet, getSalesLineIdentifiers, type SalesDocumentPanelData } from './SalesDocumentDetailSheet';
import { SalesWarehouseSelect, getDefaultSalesWarehouseId } from './SalesWarehouseSelect';
import { clearSalesEditorDraft, getSalesEditorDraftKey, readSalesEditorDraft, writeSalesEditorDraft } from '../../services/sales-draft-storage';
import { normalizeCurrency, roundCurrencyNumber, summarizeAmountsByCurrency, type SupportedCurrency } from '../../utils/currency';
import { normalizeSalesExtraCharges } from '../../utils/salesCharges';
import { initialDocumentExchangeRate } from '../../utils/currency';
import { useSingleFlight } from '../../hooks/useSingleFlight';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { PriceAdjustmentEditor } from './PriceAdjustmentEditor';
import { favorTerms } from '../../utils/favorTerminology';
import { ReturnSourceInvoice } from './ReturnSourceInvoice';
import { ApplyLossNoteDialog, isDeferredNote, isLossNote, isPendingDiscount, LossNoteFields } from './LossNote';
import { NoteChargeAccountField } from './NoteChargeAccountField';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { EditReturnNumberButton, useCanTypeReturnNumber } from './EditReturnNumberButton';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';

const toNonNegativeQuantity = (value: string | number, max?: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  const quantity = Math.max(0, Number(parsed.toFixed(6)));
  return max === undefined ? quantity : Math.min(max, quantity);
};

const roundMoney = (value: number) => roundCurrencyNumber(value);

const allocateInvoiceAmount = (target: number, rows: any[], valueKey: string, basisKey: string) => {
  if (!rows.length) return [];
  const targetAmount = roundMoney(target);
  const baseline = rows.reduce((sum, row) => sum + Number(row[valueKey] || 0), 0);
  const basisTotal = rows.reduce((sum, row) => sum + Math.max(0, Number(row[basisKey] || 0)), 0);
  const delta = targetAmount - baseline;
  let allocated = 0;
  return rows.map((row, index) => {
    if (index === rows.length - 1) return roundMoney(targetAmount - allocated);
    const weight = basisTotal > 0 ? Math.max(0, Number(row[basisKey] || 0)) / basisTotal : 1 / rows.length;
    const amount = roundMoney(Number(row[valueKey] || 0) + delta * weight);
    allocated = roundMoney(allocated + amount);
    return amount;
  });
};

const buildInvoiceReturnItems = (invoice?: Invoice | null) => {
  const invoiceItems = invoice?.items || [];
  const rows = invoiceItems.map((source: any) => {
    const originalQuantity = toNonNegativeQuantity(source.quantity || 0);
    const unitPrice = Number(source.unitPrice || 0);
    const gross = roundMoney(originalQuantity * unitPrice);
    const discountRate = Number(source.discount || 0);
    const taxRate = Number(source.taxRate || 0);
    const itemDiscount = roundMoney(gross * discountRate / 100);
    const net = roundMoney(Math.max(0, gross - itemDiscount));
    const itemTax = roundMoney(net * taxRate / 100);
    return { source, originalQuantity, unitPrice, gross, discountRate, taxRate, irRate: 0, itemDiscount, net, itemTax, itemIr: 0 };
  });
  const discounts = allocateInvoiceAmount(Number(invoice?.discountAmount || 0), rows, 'itemDiscount', 'gross');
  const taxes = allocateInvoiceAmount(Number(invoice?.taxAmount || 0), rows, 'itemTax', 'net');
  const irAmounts = allocateInvoiceAmount(0, rows, 'itemIr', 'net');
  const pricedRows = rows.map((row, index) => ({
    ...row,
    sourceDiscountAmount: discounts[index] || 0,
    sourceTaxAmount: taxes[index] || 0,
    sourceIrAmount: irAmounts[index] || 0,
    sourceLineTotal: roundMoney(row.gross - (discounts[index] || 0) + (taxes[index] || 0)),
  }));
  return pricedRows.map((row) => {
    const itemType = String(row.source.itemType || '').toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT';
    return {
      id: row.source.id,
      invoiceItemId: row.source.id,
      itemType,
      productId: row.source.productId || '',
      variantId: row.source.variantId || undefined,
      description: row.source.description || '',
      originalQuantity: row.originalQuantity,
      quantity: row.originalQuantity,
      quantityToInventory: itemType === 'SERVICE' ? 0 : row.originalQuantity,
      quantityDiscarded: itemType === 'SERVICE' ? row.originalQuantity : 0,
      discardReason: itemType === 'SERVICE' ? 'Servicio no inventariable' : '',
      unitPrice: row.unitPrice,
      taxRate: row.taxRate,
      discount: row.discountRate,
      irRate: row.irRate,
      irTaxId: row.source.irTaxId || undefined,
      priceListId: row.source.priceListId || undefined,
      total: row.sourceLineTotal,
      sourceSubtotal: row.gross,
      sourceDiscountAmount: row.sourceDiscountAmount,
      sourceTaxAmount: row.sourceTaxAmount,
      sourceIrAmount: row.sourceIrAmount,
      sourceLineTotal: row.sourceLineTotal,
    };
  });
};

const invoiceReturnChargesFor = (invoice?: Invoice | null): SelectedSalesReturnCharge[] => [
  ...normalizeSalesExtraCharges(invoice)
    .map((charge, sourceIndex) => ({
      kind: 'EXTRA' as const,
      sourceIndex,
      description: charge.description || `Coste extra ${sourceIndex + 1}`,
      amount: roundMoney(Math.max(0, Number(charge.amount || 0))),
    }))
    .filter((charge) => charge.amount > 0),
  ...(Number(invoice?.deliveryAmount || 0) > 0 ? [{
    kind: 'DELIVERY' as const,
    sourceIndex: 0,
    description: String(invoice?.deliveryDescription || '').trim() || 'Delivery',
    amount: roundMoney(Number(invoice?.deliveryAmount || 0)),
  }] : []),
];

const returnTotalsFor = (items: any[], invoice?: Invoice | null, selectedCharges: SelectedSalesReturnCharge[] = []) => {
  const rows = items.reduce((acc, item) => ({
    subtotal: roundMoney(acc.subtotal + Number(item.sourceSubtotal || 0) * (Number(item.quantity || 0) / Number(item.originalQuantity || item.quantity || 1))),
    discountAmount: roundMoney(acc.discountAmount + Number(item.sourceDiscountAmount || 0) * (Number(item.quantity || 0) / Number(item.originalQuantity || item.quantity || 1))),
    taxAmount: roundMoney(acc.taxAmount + Number(item.sourceTaxAmount || 0) * (Number(item.quantity || 0) / Number(item.originalQuantity || item.quantity || 1))),
    irAmount: 0,
    total: roundMoney(acc.total + Number(item.total || 0)),
  }), { subtotal: 0, discountAmount: 0, taxAmount: 0, irAmount: 0, total: 0 });
  const invoiceItems = invoice?.items || [];
  const isFull = invoiceItems.length > 0
    && invoiceItems.length === items.length
    && items.every((item) => Number(item.quantity || 0) >= Number(item.originalQuantity || item.quantity || 0));
  const lineTotals = isFull && invoice
    ? { subtotal: Number(invoice.subtotal || rows.subtotal), discountAmount: Number(invoice.discountAmount || 0), taxAmount: Number(invoice.taxAmount || 0), irAmount: 0, total: rows.total }
    : rows;
  return {
    ...lineTotals,
    total: roundMoney(lineTotals.total + selectedCharges.reduce((sum, charge) => sum + Number(charge.amount || 0), 0)),
  };
};

/** Nota sin factura ni productos: un cupón que la empresa concede y queda como saldo a favor del cliente. */
const isFavorCoupon = (record: any) => !isLossNote(record) && !isPendingDiscount(record) && !record?.items?.length && (record?.kind === 'COUPON' || (!record?.invoiceId && !record?.invoice));

/** Nota con factura pero sin productos: un descuento por monto sobre lo que falta cobrar. */
const isInvoiceDiscount = (record: any) => !isLossNote(record) && record?.kind !== 'COUPON' && (isPendingDiscount(record) || Boolean(record?.invoiceId)) && !record?.items?.length;

/** En vista previa e impresión el descuento se muestra como una sola línea con su motivo. */
const withDiscountLine = <T extends SalesReturn>(row: T): T => {
  if (isLossNote(row)) return { ...row, items: [{ id: row.id, description: `Pérdida: ${row.reason || ''}`, quantity: 1, unitPrice: Number(row.total || 0), total: Number(row.total || 0) }] } as unknown as T;
  if (!isInvoiceDiscount(row)) return row;
  const items = row.priceAdjustments?.length
    ? row.priceAdjustments.map((line) => ({ id: line.invoiceItemId, description: `${line.description} (precio ${line.oldPrice} → ${line.newPrice})`, quantity: line.quantity || 1, unitPrice: Number(line.amount) / Number(line.quantity || 1), total: Number(line.amount) }))
    : [{ id: row.id, description: `Descuento: ${row.reason || ''}`, quantity: 1, unitPrice: Number(row.total || 0), total: Number(row.total || 0) }];
  return { ...row, items } as unknown as T;
};

const invoicePendingBalance = (invoice: any) => Math.max(0, roundMoney(Number(invoice?.total || 0) - Number(invoice?.amountPaid || 0)));

interface DevolucionesViewProps {
  data: SalesReturn[];
  summaryData?: SalesReturnKpiSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  customers?: Customer[];
  invoices?: Invoice[];
  products?: Product[];
  warehouses?: any[];
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  selectedBranchId?: string;
  onDateRangeChange?: (dateFrom: string, dateTo: string) => void;
  targetReturnId?: string | null;
  onClearTargetReturnId?: () => void;
  onCreated?: (returnId: string) => void;
  salesAlert?: PurchaseAlertDetail;
}

const statusOptions = [
  { label: 'Borrador',   value: 'DRAFT',     color: SALES_WORKFLOW_STATUS_COLORS.DRAFT },
  { label: 'Aprobada',   value: 'APPROVED',  color: SALES_WORKFLOW_STATUS_COLORS.APPROVED },
  { label: 'Aplicada',   value: 'APPLIED',   color: SALES_STATUS_COLORS.PROCESSED },
  { label: 'Rechazada',  value: 'REJECTED',  color: SALES_STATUS_COLORS.REJECTED },
];

export function DevolucionesView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, customers = [], invoices = [], products = [], warehouses = [], pagination, onSearchChange, dateFrom = '', dateTo = '', selectedBranchId, onDateRangeChange, targetReturnId, onClearTargetReturnId, onCreated, salesAlert }: DevolucionesViewProps) {
  const guard = useSingleFlight();
  const { exchangeRate: globalRate, displayCurrency, baseCurrency, displayMode, formatConvertedAmount, formatExplicitAmount, toBaseAmount } = useCurrency();
  const { user, canPerform } = useAuth();
  const canTypeReturnNumber = useCanTypeReturnNumber();
  const [suggestedNumber, setSuggestedNumber] = useState('');
  const { themeConfig } = useTheme();
  const lossNotesEnabled = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const [applyingNote, setApplyingNote] = useState<SalesReturn | null>(null);
  const salesDraftStorageKey = getSalesEditorDraftKey('sales-return', user?.tenantId, user?.id);
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT' | 'APPROVED' | 'APPLIED' | 'REJECTED'>('ALL');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<any>(null);
  const patchLossDoc = useCallback((patch: Record<string, unknown>) => setLocalDoc((current: any) => (current ? { ...current, ...patch } : current)), []);
  const priceDetailEnabled = useSalesGeneralSettings().data?.creditNoteDetailEnabled === true;
  const priceByProduct = priceDetailEnabled && Boolean(localDoc?.byProduct ?? localDoc?.priceAdjustments?.length);
  const [editorInvoice, setEditorInvoice] = useState<Invoice | null>(null);
  const [detailReturn, setDetailReturn] = useState<SalesReturn | null>(null);

  // Mantiene el panel de detalle sincronizado con la lista: si el documento cambia de estado, se actualiza sin cerrar el panel.

  useEffect(() => {

    if (!Array.isArray(data)) return;

    setDetailReturn((current) => {

      if (!current) return current;

      const fresh = (data as any[]).find((row) => row?.id === (current as any).id);

      return fresh && fresh !== current ? ({ ...current, ...fresh } as typeof current) : current;

    });

  }, [data]);
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);
  useEffect(() => {
    if (!targetReturnId || !data.some((row) => row.id === targetReturnId)) return;
    setHighlightedAlertId(targetReturnId);
    onClearTargetReturnId?.();
  }, [targetReturnId, data, onClearTargetReturnId]);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);
  const resolveItemType = (item: any) => item.itemType || (products.find((p) => p.id === item.productId)?.itemType === 'SERVICE' ? 'SERVICE' : 'PRODUCT');
  const [isCreating, setIsCreating] = useState(false);
  const localDocRef = useRef<any>(null);
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const commitLocalDoc = (nextDoc: any) => {
    localDocRef.current = nextDoc;
    setLocalDoc(nextDoc);
  };

  // Número de la nota: el siguiente de la serie ya puesto, como en los recibos.
  const numberAvailability = useDocumentNumberAvailability({ mode: 'create', kind: 'returns' }, localDoc?.number || '', isCreating && canTypeReturnNumber);
  useEffect(() => {
    if (!isCreating || !canTypeReturnNumber) return;
    let alive = true;
    void paymentsService.getDocumentNumbers()
      .then((series) => {
        const next = series.find((item) => item.prefix === 'DEV')?.nextNumber;
        if (!alive || !next) return;
        setSuggestedNumber(next);
        setLocalDoc((current: any) => (current && !current.number ? { ...current, number: next } : current));
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [isCreating, canTypeReturnNumber]);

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
        if (stored.editingId) setEditingId(stored.editingId);
        setIsCreating(Boolean(stored.isCreating));
      }
      setDraftHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [salesDraftStorageKey]);

  useEffect(() => {
    if (!draftHydrated || !salesDraftStorageKey) return;
    if (!localDoc || (!editingId && !isCreating)) {
      clearSalesEditorDraft(salesDraftStorageKey);
      return;
    }
    writeSalesEditorDraft(salesDraftStorageKey, { editingId, isCreating, document: localDoc });
  }, [draftHydrated, editingId, isCreating, localDoc, salesDraftStorageKey]);

  const startEdit = (id: string) => {
    const r = data.find(x => x.id === id);
    if (!r) return;
    setEditorInvoice(null);
    setEditingId(id);
    setIsCreating(false);
    commitLocalDoc(JSON.parse(JSON.stringify(r)));
  };

  const closeEditor = () => {
    clearSalesEditorDraft(salesDraftStorageKey);
    localDocRef.current = null;
    setEditingId(null);
    setIsCreating(false);
    setEditorInvoice(null);
    commitLocalDoc(null);
  };

  useEffect(() => {
    if (!editingId || !localDoc?.invoiceId) {
      if (isCreating) setEditorInvoice(null);
      return;
    }
    let active = true;
    invoicesService.getById(localDoc.invoiceId)
      .then((invoice) => { if (active) setEditorInvoice(invoice); })
      .catch(() => { if (active) setEditorInvoice(null); });
    return () => { active = false; };
  }, [editingId, isCreating, localDoc?.invoiceId]);

  const filtered = data.filter(r =>
    (statusFilter === 'ALL' || String(r.status || '').toUpperCase() === statusFilter) &&
    (matchesDocumentNumber(r.number, searchTerm) ||
    (r.customer?.name || '').toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const colFilters = useColumnFilters();
  const filterGetters = {
    customer: (row: SalesReturn) => row.customer?.name || 'Cliente',
    date: (row: SalesReturn) => (row.date ? new Date(row.date).getTime() : null),
    total: (row: SalesReturn) => Number(row.total || 0),
    status: (row: SalesReturn) => String(row.status || '').toUpperCase(),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['sales', 'returns-kpi-filtered-rows', user?.tenantId, searchTerm, dateFrom, dateTo, selectedBranchId],
    queryFn: ({ signal }) => fetchAllReportPages<SalesReturn>(
      (filters) => salesReturnsService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo, branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  const summarySearchRows = (fallbackSummaryRows || []).filter((salesReturn) => {
    const search = searchTerm.toLowerCase();
    return matchesDocumentNumber(salesReturn.number, search) || (salesReturn.customer?.name || '').toLowerCase().includes(search);
  });
  const summaryRowsWithoutStatusFilter = colFilters.applyTo(summarySearchRows, filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((salesReturn) => statusFilter === 'ALL' || String(salesReturn.status || '').toUpperCase() === statusFilter), filterGetters);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const summaryGroups = summaryData?.groups || [];
  const selectedSummaryGroups = hasColumnValueFilters ? [] : summaryGroups.filter((group) => statusFilter === 'ALL' || group.status === statusFilter);
  const distinctCustomers = [...new Map(filtered.map((r) => [r.customer?.name || 'Cliente', r.customer?.name || 'Cliente'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((r) => (r.customer?.name || 'Cliente') === label).length }));
  const statusOptionsForFilter = statusOptions.map((option) => ({ value: option.value, label: option.label, count: filtered.filter((r) => String(r.status || '').toUpperCase() === option.value).length }));

  const startNew = () => {
    clearSalesEditorDraft(salesDraftStorageKey);
    setIsCreating(true);
    setEditingId(null);
    setEditorInvoice(null);
    commitLocalDoc({
      customerId: '',
      invoiceId: '',
      date: new Date().toISOString().split('T')[0],
      reason: '',
      items: [],
      selectedCharges: [],
      total: 0,
      currency: displayCurrency,
      exchangeRate: initialDocumentExchangeRate(displayCurrency, baseCurrency, globalRate),
      warehouseId: getDefaultSalesWarehouseId(warehouses) || null,
    });
  };

  // Todas las facturas del cliente: el catálogo general solo trae las más recientes y dejaba fuera las pendientes antiguas.
  const editorCustomerId = applyingNote?.customerId || ((editingId || isCreating) ? localDoc?.customerId || '' : '');
  const amountOnly = Boolean(applyingNote) || Boolean(localDoc?.isDiscount) || isLossNote(localDoc);
  const customerInvoicesQuery = useQuery({
    queryKey: ['sales', 'return-customer-invoices', user?.tenantId, editorCustomerId, selectedBranchId, amountOnly],
    queryFn: async ({ signal }) => {
      const rows: Invoice[] = [];
      for (let page = 1; page <= 20; page += 1) {
        const response: any = await invoicesService.getAll({ customerId: editorCustomerId, page, pageSize: 200, branchId: selectedBranchId || undefined, ...(amountOnly ? {} : { excludeReturned: true }) }, signal);
        const batch: Invoice[] = Array.isArray(response) ? response : response?.data || [];
        rows.push(...batch);
        if (batch.length < 200) break;
      }
      return rows;
    },
    enabled: Boolean(editorCustomerId),
  });
  const customerInvoiceRows = customerInvoicesQuery.data || [];

  const selectedInvoice = localDoc?.invoiceId
    ? (editorInvoice?.id === localDoc.invoiceId ? editorInvoice : [...customerInvoiceRows, ...invoices].find((invoice) => invoice.id === localDoc.invoiceId))
    : undefined;
  const recalcTotal = (items: any[], invoice: Invoice | null | undefined = selectedInvoice, selectedCharges: SelectedSalesReturnCharge[] = localDoc?.selectedCharges || []) => returnTotalsFor(items, invoice, selectedCharges).total;
  const isReturnPartial = (record: SalesReturn) => Boolean(record.isPartial ?? record.items?.some((item) =>
    Number(item.quantity || 0) + 0.0001 < Number(item.originalQuantity || item.quantity || 0),
  ));

  const handleSave = guard('handleSave', async () => {
    if (!localDoc) return;
    if (!localDoc.customerId) { toast.error('Selecciona un cliente'); return; }
    if (isLossNote(localDoc)) { await saveLoss(); return; }
    if (localDoc.isCoupon || (!isCreating && isFavorCoupon(localDoc))) { await saveCoupon(); return; }
    if (localDoc.isDiscount || (!isCreating && isInvoiceDiscount(localDoc))) { await saveDiscount(); return; }
    if (!localDoc.invoiceId) { toast.error('Selecciona la factura de origen'); return; }
    if (!localDoc.reason.trim()) { toast.error('Ingresa la razón de la nota de crédito'); return; }
    if (!localDoc.items?.length) { toast.error('La factura no tiene líneas para devolver'); return; }
    if (!(localDoc.items || []).some((item: any) => toNonNegativeQuantity(item.quantity || 0) > 0)) { toast.error('Selecciona al menos un artículo y devuelve una cantidad mayor que 0'); return; }
    // Solo las líneas con cantidad positiva forman parte de la devolución.
    // Las demás se conservan en el editor para poder ajustar la selección,
    // pero no deben bloquear el guardado ni llegar como líneas devueltas.
    const selectedItems = (localDoc.items || []).filter((item: any) => toNonNegativeQuantity(item.quantity || 0) > 0);
    const priceMessage = getMissingSalesPriceMessage(selectedItems);
    if (priceMessage) { toast.error(priceMessage); return; }
    const selectedCharges = Array.isArray(localDoc.selectedCharges) ? localDoc.selectedCharges : [];
    const returnTotals = returnTotalsFor(selectedItems, selectedInvoice, selectedCharges);
    const saveToastId = toast.loading(isCreating ? 'Creando nota de crédito...' : 'Guardando nota de crédito...');
    try {
      const payload: any = {
        customerId: localDoc.customerId,
        invoiceId: localDoc.invoiceId,
        date: new Date(localDoc.date).toISOString(),
        reason: localDoc.reason.trim(),
        items: selectedItems.map((item: any) => {
          const quantity = toNonNegativeQuantity(item.quantity || 0);
          const itemType = resolveItemType(item);
          const quantityToInventory = itemType === 'SERVICE'
            ? 0
            : Math.min(quantity, toNonNegativeQuantity(item.quantityToInventory || 0));
          const quantityDiscarded = toNonNegativeQuantity(quantity - quantityToInventory);
          return {
          invoiceItemId: item.invoiceItemId || undefined,
          productId: item.productId || undefined,
          variantId: item.variantId || undefined,
          description: item.description || '',
          commercialNoteSnapshot: item.commercialNoteSnapshot || null,
          quantity,
          originalQuantity: toNonNegativeQuantity(item.originalQuantity || item.quantity || 1),
          quantityToInventory,
          quantityDiscarded,
          discardReason: item.discardReason || undefined,
          unitPrice: Number(item.unitPrice || 0),
          taxRate: Number(item.taxRate || 0),
          discount: Number(item.discount || 0),
          irRate: 0,
          irTaxId: undefined,
          priceListId: item.priceListId || undefined,
          total: Number(item.total || 0),
          };
        }),
        ...returnTotals,
        selectedCharges,
        status: localDoc.status || 'DRAFT',
        currency: localDoc.currency || displayCurrency,
        exchangeRate: localDoc.exchangeRate || globalRate,
        warehouseId: localDoc.warehouseId || selectedInvoice?.warehouseId || null,
        priceListId: localDoc.priceListId || undefined,
      };
      if (isCreating) {
        const created = await salesReturnsService.create({ ...payload, number: localDoc.number?.trim() || undefined });
        if (created?.id) {
          setStatusFilter('ALL');
          setSearchTerm('');
          onSearchChange?.('');
          Object.keys(colFilters.state).forEach((key) => colFilters.reset(key));
          onCreated?.(created.id);
        }
        toast.success('Nota de crédito registrada', { id: saveToastId });
      } else {
        await salesReturnsService.update(localDoc.id, payload);
      }
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      setIsCreating(false); setEditingId(null); commitLocalDoc(null); await onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo guardar', { id: saveToastId }); }
  });

  const saveLoss = async () => {
    const total = roundMoney(Number(localDoc.total || 0));
    const byDriver = (localDoc.lossAssumedBy || 'DRIVER') === 'DRIVER';
    if (!(total > 0)) { toast.error('Ingresa el monto de la pérdida'); return; }
    if (!localDoc.reason?.trim()) { toast.error('Ingresa el motivo de la pérdida'); return; }
    if (byDriver && !localDoc.driverEmployeeId) { toast.error('Selecciona el conductor'); return; }
    const saveToastId = toast.loading('Guardando nota por pérdida...');
    try {
      const payload: any = {
        customerId: localDoc.customerId,
        invoiceId: localDoc.invoiceId || '',
        date: new Date(localDoc.date).toISOString(),
        reason: localDoc.reason.trim(),
        total,
        lossAssumedBy: byDriver ? 'DRIVER' : 'COMPANY',
        driverEmployeeId: byDriver ? localDoc.driverEmployeeId : '',
        currency: localDoc.currency || displayCurrency,
        exchangeRate: localDoc.exchangeRate || globalRate,
        warehouseId: localDoc.warehouseId || '',
        customerAccountId: localDoc.customerAccountId || undefined,
        driverAccountId: byDriver ? localDoc.driverAccountId || undefined : undefined,
        counterAccountId: byDriver ? undefined : localDoc.counterAccountId || undefined,
      };
      if (isCreating) {
        const created = await salesReturnsService.create({ ...payload, kind: 'LOSS', number: localDoc.number?.trim() || undefined });
        if (created?.id) {
          setStatusFilter('ALL');
          setSearchTerm('');
          onSearchChange?.('');
          Object.keys(colFilters.state).forEach((key) => colFilters.reset(key));
          onCreated?.(created.id);
        }
      } else {
        await salesReturnsService.update(localDoc.id, payload);
      }
      toast.success('Nota por pérdida guardada; apruébala para que rebaje la deuda', { id: saveToastId });
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      setIsCreating(false); setEditingId(null); commitLocalDoc(null); await onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo guardar la nota por pérdida', { id: saveToastId }); }
  };

  const saveDiscount = async () => {
    const total = roundMoney(Number(localDoc.total || 0));
    const byProduct = priceByProduct;
    // Las subidas de precio van por nota de débito: aquí solo viajan las rebajas.
    const invoiceItems = buildInvoiceReturnItems(selectedInvoice);
    const lower = byProduct ? (localDoc.priceAdjustments || []).filter((entry: any) => entry.newPrice < Number(invoiceItems.find((item) => item.invoiceItemId === entry.invoiceItemId)?.unitPrice || 0)) : [];
    if (byProduct && !lower.length) { toast.error('Indica un precio menor al facturado en al menos un producto'); return; }
    if (!(total > 0)) { toast.error('Ingresa el monto del descuento'); return; }
    if (!localDoc.reason?.trim()) { toast.error('Ingresa el motivo del descuento'); return; }
    if (selectedInvoice && total > invoicePendingBalance(selectedInvoice) + 0.001) { toast.error('El descuento supera el saldo pendiente de la factura'); return; }
    const saveToastId = toast.loading('Guardando descuento...');
    try {
      const payload: any = {
        customerId: localDoc.customerId,
        // Sin factura el descuento queda pendiente; se elige a cuál aplicarlo después.
        ...(localDoc.invoiceId ? { invoiceId: localDoc.invoiceId } : { currency: localDoc.currency || displayCurrency, exchangeRate: localDoc.exchangeRate || globalRate }),
        counterAccountId: localDoc.counterAccountId || undefined,
        date: new Date(localDoc.date).toISOString(),
        reason: localDoc.reason.trim(),
        total,
        // La lista vacía quita los productos de una nota que pasa a ser por monto.
        ...(byProduct ? { priceAdjustments: lower } : localDoc.priceAdjustments?.length ? { priceAdjustments: [] } : {}),
      };
      if (isCreating) {
        const created = await salesReturnsService.create({ ...payload, isDiscount: true, number: localDoc.number?.trim() || undefined } as any);
        if (created?.id) {
          setStatusFilter('ALL');
          setSearchTerm('');
          onSearchChange?.('');
          Object.keys(colFilters.state).forEach((key) => colFilters.reset(key));
          onCreated?.(created.id);
        }
      } else {
        await salesReturnsService.update(localDoc.id, payload);
      }
      toast.success(localDoc.invoiceId ? 'Descuento guardado; apruébalo y aplícalo para que rebaje la factura' : 'Descuento guardado; apruébalo y luego elige a qué factura aplicarlo', { id: saveToastId });
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      setIsCreating(false); setEditingId(null); commitLocalDoc(null); await onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo guardar el descuento', { id: saveToastId }); }
  };

  const saveCoupon = async () => {
    const total = roundMoney(Number(localDoc.total || 0));
    if (!(total > 0)) { toast.error('Ingresa el monto del cupón'); return; }
    if (!localDoc.reason?.trim()) { toast.error('Ingresa el motivo del cupón'); return; }
    const saveToastId = toast.loading('Guardando cupón...');
    try {
      const payload: any = {
        customerId: localDoc.customerId,
        date: new Date(localDoc.date).toISOString(),
        reason: localDoc.reason.trim(),
        total,
        currency: localDoc.currency || displayCurrency,
        exchangeRate: localDoc.exchangeRate || globalRate,
        warehouseId: localDoc.warehouseId || null,
        counterAccountId: localDoc.counterAccountId || undefined,
      };
      if (isCreating) {
        const created = await salesReturnsService.create({ ...payload, number: localDoc.number?.trim() || undefined });
        if (created?.id) {
          setStatusFilter('ALL');
          setSearchTerm('');
          onSearchChange?.('');
          Object.keys(colFilters.state).forEach((key) => colFilters.reset(key));
          onCreated?.(created.id);
        }
      } else {
        await salesReturnsService.update(localDoc.id, payload);
      }
      toast.success('Cupón guardado; apruébalo y aplícalo para que quede a favor del cliente', { id: saveToastId });
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      setIsCreating(false); setEditingId(null); commitLocalDoc(null); await onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo guardar el cupón', { id: saveToastId }); }
  };

  const handleExportPDF = async (row: SalesReturn, format: PdfDownloadFormat = 'configured') => {
    const previewToastId = toast.loading('Preparando la previsualización de la nota de crédito...');
    try {
      const tenantName = user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa';
      await previewSalesTransactionPDF({
        document: { ...withDiscountLine(row), number: row.number, customer: row.customer },
        tenantName,
        formatAmount: formatConvertedAmount,
        tenantLogo: themeConfig?.logo,
        documentType: 'return',
        format,
      });
      toast.success('Previsualización abierta. Descargá el PDF desde el visor del navegador.', { id: previewToastId });
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo abrir la previsualización', { id: previewToastId }); }
  };

  const buildReturnPanel = (row: SalesReturn): SalesDocumentPanelData => ({
    id: row.id,
    number: row.number,
    title: 'Nota de crédito',
    customerName: row.customer?.name || customers.find((customer) => customer.id === row.customerId)?.name || 'Cliente',
    status: String(row.status || ''),
    sourceLabel: row.invoice?.number ? `Factura origen: ${row.invoice.number}` : isFavorCoupon(row) ? 'Cupón' : undefined,
    totalLabel: formatConvertedAmount(Number(row.total || 0), row.currency, row.exchangeRate),
    sourceCurrency: row.currency,
    sourceExchangeRate: row.exchangeRate,
    summaryDetails: [
      { label: 'Tipo', value: noteTypeLabel(row) },
      ...(isLossNote(row) ? [{ label: 'La asume', value: row.lossAssumedBy === 'DRIVER' ? row.driverName || 'Conductor' : 'La empresa' }] : []),
      { label: 'Moneda', value: row.currency || 'NIO' },
    ],
    additionalCharges: (row.selectedCharges || [])
      .filter((charge) => Number(charge.amount || 0) > 0)
      .map((charge, index) => ({
        id: `${charge.kind}-${charge.sourceIndex}-${index}`,
        label: charge.description || (charge.kind === 'DELIVERY' ? 'Delivery' : `Coste extra ${index + 1}`),
        value: formatConvertedAmount(Number(charge.amount || 0), row.currency, row.exchangeRate),
      })),
    metadata: [
      { label: 'Fecha', value: formatCivilDateTime(row.date, row.createdAt) },
      { label: 'Factura origen', value: row.invoice?.number || (isDeferredNote(row) ? (String(row.status).toUpperCase() === 'APPROVED' ? 'Pendiente de aplicar' : 'Sin factura') : isFavorCoupon(row) ? 'Sin factura (cupón)' : 'No disponible') },
    ],
    lines: (withDiscountLine(row).items || []).map((item) => ({
      id: item.id,
      description: item.description,
      ...getSalesLineIdentifiers(item, products),
      secondaryLabel: item.commercialNoteSnapshot ? `Nota: ${item.commercialNoteSnapshot}` : undefined,
      quantity: Number(item.quantity || 0),
      unitPriceLabel: formatConvertedAmount(Number(item.unitPrice || 0), row.currency, row.exchangeRate),
      totalLabel: formatConvertedAmount(Number(item.total || 0), row.currency, row.exchangeRate),
    })),
    reason: row.reason,
  });

  const handleApprove = guard('handleApprove', async (id: string) => {
    if (!canPerform('SALES_RETURNS', 'approve')) return;
    const approveToastId = toast.loading('Aprobando nota de crédito...');
    try {
      await salesReturnsService.approve(id);
      toast.success('Nota de crédito aprobada', { id: approveToastId });
      onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al aprobar', { id: approveToastId }); }
  });

  const handleProcess = guard('handleProcess', async (id: string, invoiceId?: string) => {
    if (!canPerform('SALES_RETURNS', 'process')) return;
    const note = data.find((row) => row.id === id);
    // Una nota registrada sin factura pide primero a cuál se aplica.
    if (note && isDeferredNote(note) && !note.invoiceId && !invoiceId) { setDetailReturn(null); setApplyingNote(note); return; }
    const processToastId = toast.loading('Aplicando saldo y actualizando inventario...');
    try {
      await salesReturnsService.process(id, undefined, invoiceId);
      setApplyingNote(null);
      if (editingId === id) { setEditingId(null); setLocalDoc(null); }
      toast.success('Nota de crédito aplicada; saldo actualizado', { id: processToastId });
      onRefresh();
    } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al aplicar la nota de crédito', { id: processToastId }); }
  });

  // Get invoices for selected customer
  const baseCatalog = customerInvoicesQuery.data ? customerInvoiceRows : invoices;
  const invoiceCatalog = editorInvoice && !baseCatalog.some((invoice) => invoice.id === editorInvoice.id)
    ? [...baseCatalog, editorInvoice]
    : baseCatalog;
  const creatingDiscount = Boolean(localDoc?.isDiscount);
  // Un descuento solo aplica a facturas que aún deben.
  const customerInvoices = localDoc?.customerId
    ? invoiceCatalog.filter(i => i.customerId === localDoc.customerId && !['DRAFT', 'CANCELLED', 'VOIDED'].includes(String(i.status || '').toUpperCase())
      && (!(creatingDiscount || isPendingDiscount(localDoc) || isLossNote(localDoc)) || invoicePendingBalance(i) > 0.01))
    : [];
  const applicableInvoices = applyingNote
    ? customerInvoiceRows
      .filter((i) => i.customerId === applyingNote.customerId && !['DRAFT', 'CANCELLED', 'VOIDED'].includes(String(i.status || '').toUpperCase())
        && String(i.currency || '').toUpperCase() === String(applyingNote.currency || '').toUpperCase()
        && invoicePendingBalance(i) + 0.001 >= Number(applyingNote.total || 0))
      .map((i) => ({ id: i.id, number: i.number || 'Sin número', balance: invoicePendingBalance(i) }))
    : [];
  const noteTypeLabel = (row: SalesReturn) => isLossNote(row) ? 'Pérdida' : isFavorCoupon(row) ? 'Cupón' : isInvoiceDiscount(row) ? 'Descuento' : isReturnPartial(row) ? 'Parcial' : 'Total';

  const columns: ColumnDef<SalesReturn>[] = [
    { key: 'number', header: 'N° Devolución', width: '140px',
      render: (val, row) => (
        <span 
          className={cn(
            "text-xs font-black font-mono text-primary",
            canPerform('SALES_RETURNS', 'edit') ? "cursor-pointer hover:underline" : "cursor-default"
          )} 
          onClick={() => setDetailReturn(row)}
        >
          {val}
        </span>
      )
    },
    { key: 'customer', header: 'Cliente', headerExtra: <ColumnFilterMenu label="Cliente" options={distinctCustomers} selected={colFilters.state.customer?.values || []} onSelect={(values) => colFilters.setValues('customer', values)} sort={colFilters.state.customer?.sort || null} onSort={(sort) => colFilters.setSort('customer', sort)} />, render: (_, row) => <span className="text-[13px] font-bold text-foreground">{row.customer?.name || 'Cliente'}</span> },
    { key: 'date', header: 'Fecha', headerExtra: <ColumnFilterMenu label="Fecha" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />, render: (val, row) => <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">{formatCivilDateTime(val, row.createdAt)}</span> },
    { key: 'status', header: 'Estado', width: '110px', headerExtra: <ColumnFilterMenu label="Estado" options={statusOptionsForFilter} selected={colFilters.state.status?.values || []} onSelect={(values) => colFilters.setValues('status', values)} sort={colFilters.state.status?.sort || null} onSort={(sort) => colFilters.setSort('status', sort)} />, render: (val) => {
      const opt = statusOptions.find(o => o.value === (val||'').toUpperCase());
      return <Badge variant="outline" className={cn("text-[9px] font-black uppercase tracking-widest px-2 py-0.5 border-none shadow-none", opt?.color || 'bg-muted/20 text-muted-foreground')}>{opt?.label || val}</Badge>; } },
    { key: 'total', header: 'Total', width: '130px', headerExtra: <ColumnFilterMenu label="Total" sort={colFilters.state.total?.sort || null} onSort={(sort) => colFilters.setSort('total', sort)} />, render: (val, row) => <span className="text-[13px] font-black tabular-nums text-rose-500">{formatConvertedAmount(Number(val||0), (row as any).currency, (row as any).exchangeRate)}</span> },
    { key: 'invoice', header: 'Factura Origen', render: (_, row) => <span className="text-xs font-bold text-primary">{row.invoice?.number || (isDeferredNote(row) && String(row.status).toUpperCase() === 'APPROVED' ? 'Pendiente de aplicar' : isDeferredNote(row) || isFavorCoupon(row) ? 'Sin factura' : 'N/A')}</span> },
    { key: 'isPartial', header: 'Tipo', width: '95px', render: (_, row) => <Badge variant="outline" className={cn('border-none text-[9px] font-black uppercase', isLossNote(row) ? 'bg-rose-500/10 text-rose-600' : isFavorCoupon(row) ? 'bg-emerald-500/10 text-emerald-600' : isInvoiceDiscount(row) ? 'bg-sky-500/10 text-sky-600' : isReturnPartial(row) ? 'bg-amber-500/10 text-amber-500' : 'bg-primary/10 text-primary')}>{noteTypeLabel(row)}</Badge> },
  ];

  const totalReturnedInDisplayCurrency = hasColumnValueFilters ? summaryFilteredData.reduce(
    (acc, salesReturn) => acc + ((salesReturn as any).baseTotal !== null && (salesReturn as any).baseTotal !== undefined
      ? Number((salesReturn as any).baseTotal)
      : toBaseAmount(salesReturn.total || 0, (salesReturn as any).currency, (salesReturn as any).exchangeRate || globalRate)),
    0,
  ) : selectedSummaryGroups.reduce((sum, group) => sum + (group.baseTotalCount === group.count && group.baseTotal !== null
    ? group.baseTotal
    : toBaseAmount(group.total, group.currency, group.exchangeRate)), 0);
  const originalReturnedAmounts = hasColumnValueFilters
    ? summarizeAmountsByCurrency(summaryFilteredData, (salesReturn) => Number((salesReturn as any).total || 0), (salesReturn) => (salesReturn as any).currency, baseCurrency)
    : Object.values(summaryGroups.filter((group) => statusFilter === 'ALL' || group.status === statusFilter).reduce((acc, group) => {
      const currency = normalizeCurrency(group.currency, baseCurrency) as SupportedCurrency;
      const current = acc[currency] || { currency, amount: 0, count: 0 };
      current.amount += group.total;
      current.count += group.count;
      acc[currency] = current;
      return acc;
    }, {} as Record<SupportedCurrency, { currency: SupportedCurrency; amount: number; count: number }>));

  // ─── INLINE FORM ────────────────────────────────────────────────────
  if ((editingId || isCreating) && localDoc) {
    const statusOpt = statusOptions.find(o => o.value === (localDoc?.status || '').toUpperCase());
    const canApprove = !isCreating && (localDoc?.status || '').toUpperCase() === 'DRAFT' && canPerform('SALES_RETURNS', 'approve');
    const selectedCharges: SelectedSalesReturnCharge[] = Array.isArray(localDoc.selectedCharges) ? localDoc.selectedCharges : [];
    const invoiceReturnCharges = invoiceReturnChargesFor(selectedInvoice);
    const isCoupon = isCreating ? Boolean(localDoc.isCoupon) : isFavorCoupon(localDoc);
    const isDiscount = isCreating ? Boolean(localDoc.isDiscount) : isInvoiceDiscount(localDoc);
    const isLoss = isLossNote(localDoc);
    const discountBalance = invoicePendingBalance(selectedInvoice);
    const discountApplied = String(localDoc?.status || '').toUpperCase() === 'APPLIED';
    // Descuentos ya aplicados antes: el total en que queda la factura los resta también.
    const previousDiscounts = (((selectedInvoice as any)?.salesReturns || []) as Array<{ total: number; items?: unknown[] }>)
      .filter((note) => !note.items?.length)
      .reduce((sum, note) => sum + Number(note.total || 0), 0);
    const editorTotals = isCoupon || isDiscount || isLoss
      ? { subtotal: Number(localDoc.total || 0), discountAmount: 0, taxAmount: 0, irAmount: 0, total: Number(localDoc.total || 0) }
      : returnTotalsFor(localDoc.items || [], selectedInvoice, selectedCharges);
    const toggleReturnCharge = (charge: SelectedSalesReturnCharge) => {
      const isSelected = selectedCharges.some((selected) => selected.kind === charge.kind && selected.sourceIndex === charge.sourceIndex);
      const nextCharges = isSelected
        ? selectedCharges.filter((selected) => selected.kind !== charge.kind || selected.sourceIndex !== charge.sourceIndex)
        : [...selectedCharges, charge];
      setLocalDoc({ ...localDoc, selectedCharges: nextCharges, ...returnTotalsFor(localDoc.items || [], selectedInvoice, nextCharges) });
    };
    const editorCurrency = localDoc?.currency || displayCurrency;
    return (
      <div className="space-y-6 animate-in slide-in-from-right duration-300" data-tour="sales-form-title">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={closeEditor} className="rounded-full"><ChevronLeft className="size-5" /></Button>
            <div>
              <h2 className="nh-module-title">{isCreating ? 'Nueva Nota de Crédito' : `Nota ${localDoc?.number}`}</h2>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">{isLoss ? 'Pérdida de producto' : isCoupon ? 'Cupón, sin factura' : isDiscount ? 'Descuento por monto a una factura' : isCreating ? 'Aplicar ' + favorTerms().term + ' desde una factura' : 'Detalle de la nota de crédito'}</p>
            </div>
          </div>
          <SalesActionTooltips documentLabel="devolución"><div className="flex items-center gap-3" data-tour="sales-form-actions">
            <SalesViewTutorial view="returns" context="form" />
            {canPerform('SALES_RETURNS', 'edit') && (
              <>
                {!isCreating && (localDoc?.status || '').toUpperCase() === 'DRAFT' && canPerform('SALES_RETURNS', 'reject') && <Button variant="outline" className="rounded-xl border-rose-500/50 text-rose-500 hover:bg-rose-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={async () => { if (!window.confirm('¿Rechazar esta nota de crédito? El registro se conservará y no se podrá revertir.')) return; try { await salesReturnsService.reject(localDoc.id); setEditingId(null); setLocalDoc(null); onRefresh(); } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudo rechazar la nota'); } }}><XCircle className="size-3 mr-2" /> Rechazar</Button>}
                {canApprove && <Button variant="outline" className="rounded-xl border-emerald-500/50 text-emerald-500 hover:bg-emerald-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={() => { handleApprove(localDoc.id); setEditingId(null); setLocalDoc(null); }}><ShieldCheck className="size-3 mr-2" /> Aprobar</Button>}
                {!isCreating && (localDoc?.status || '').toUpperCase() === 'APPROVED' && canPerform('SALES_RETURNS', 'process') && <Button variant="outline" className="rounded-xl border-blue-500/50 text-blue-500 hover:bg-blue-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4" onClick={() => handleProcess(localDoc.id)}><CheckCircle2 className="mr-2 size-3" /> Aplicar</Button>}
                <Button className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6" onClick={handleSave}>
                  <Save className="mr-2 size-4" />Guardar
                </Button>
              </>
            )}
          </div></SalesActionTooltips>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-data">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información General</p>
              <SalesAccountingLegend flow="return" />
              {isCreating && <label className="block text-[10px] text-muted-foreground">Tipo de nota
                <select aria-label="Tipo de nota de crédito" className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-xs font-bold text-foreground" value={isLoss ? 'LOSS' : isCoupon ? 'COUPON' : isDiscount ? 'DISCOUNT' : 'RETURN'}
                  onChange={(event) => { const kind = event.target.value; setLocalDoc({ ...localDoc, isCoupon: kind === 'COUPON', isDiscount: kind === 'DISCOUNT', isLoss: kind === 'LOSS', lossAssumedBy: kind === 'LOSS' ? 'DRIVER' : undefined, driverEmployeeId: '', driverAccountId: '', invoiceId: '', items: [], selectedCharges: [], total: 0 }); }}>
                  <option value="RETURN">Devolución de factura</option>
                  <option value="DISCOUNT">Descuento por monto</option>
                  <option value="COUPON">Cupón sin factura</option>
                  {lossNotesEnabled && <option value="LOSS">Pérdida</option>}
                </select>
              </label>}
              {isCreating && canTypeReturnNumber && <label className="block text-[10px] text-muted-foreground">Número de la nota
                <Input value={localDoc?.number || ''} maxLength={30} placeholder={suggestedNumber || 'Automático'} aria-label="Número de la nota" className="mt-1 h-10 font-mono text-xs font-bold uppercase text-foreground"
                  onChange={(event) => setLocalDoc({ ...localDoc, number: event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, '') })}
                  onBlur={() => { if (!localDoc?.number && suggestedNumber) setLocalDoc({ ...localDoc, number: suggestedNumber }); }} />
                <NumberAvailabilityFeedback check={numberAvailability} hideAvailable />
                {suggestedNumber && <span className="mt-1 block">Siguiente: <strong className="font-mono text-foreground">{suggestedNumber}</strong></span>}
              </label>}
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div><p className="text-[10px] text-muted-foreground mb-1">Cliente</p>
                  <Combobox 
                    options={(customers || [])
                      .filter(c => (c.status || '').toUpperCase() === 'ACTIVE' || c.id === localDoc?.customerId)
                      .map(c => ({ label: getCustomerDisplayName(c), value: c.id, description: getCustomerPickerDescription(c) || 'Sin datos adicionales' }))}
                    value={localDoc?.customerId || ''} 
                    onChange={(val) => { const customer = customers?.find((entry) => entry.id === val); const priceListId = customer?.priceListId || null; const items = (localDoc?.items || []).map((item: any) => item.productId ? { ...item, priceListId, unitPrice: 0, total: 0, priceMissing: false } : { ...item, priceListId }); if (hasSalesProductPriceListConflicts(items, priceListId)) { toast.error('No se puede aplicar esta lista: hay productos repetidos con la misma lista de precios.'); return; } setLocalDoc({ ...localDoc, customerId: val, priceListId, items, invoiceId: '', selectedCharges: [], customerAccountId: '', total: isLoss ? localDoc.total : 0 }); }}
                    placeholder="Seleccionar Cliente" 
                  /></div>
                {!isCoupon && <div><p className="text-[10px] text-muted-foreground mb-1">{isLoss || isDiscount ? 'Factura (opcional)' : 'Factura Origen'}</p>
                  <Combobox options={[...(isLoss || (isDiscount && (isCreating || isPendingDiscount(localDoc))) ? [{ label: 'Sin factura: aplicar después', value: '' }] : []), ...(!isCreating && isPendingDiscount(localDoc) ? [] : customerInvoices).map(i => ({ label: `${i.number} — ${formatConvertedAmount(Number(i.total||0), i.currency, i.exchangeRate)}`, value: i.id }))]} value={localDoc?.invoiceId || ''} onChange={(val) => {
                    const inv = invoiceCatalog.find(i => i.id === val);
                    const invoiceItems = buildInvoiceReturnItems(inv).map((item: any) => {
                      const product = products.find((candidate) => candidate.id === item.productId);
                      const itemType = product?.itemType === 'SERVICE' ? 'SERVICE' : item.itemType;
                      return {
                        ...item,
                        itemType,
                        quantityToInventory: itemType === 'SERVICE' ? 0 : item.quantity,
                        quantityDiscarded: itemType === 'SERVICE' ? item.quantity : 0,
                        discardReason: itemType === 'SERVICE' ? 'Servicio no inventariable' : '',
                      };
                    });
                    if (isLoss) {
                      setLocalDoc({ ...localDoc, invoiceId: val, warehouseId: inv?.warehouseId || localDoc.warehouseId || null, currency: inv?.currency || localDoc.currency || displayCurrency, exchangeRate: inv?.exchangeRate || localDoc.exchangeRate || globalRate, driverEmployeeId: '', driverAccountId: '' });
                      return;
                    }
                    if (isDiscount) {
                      setLocalDoc({ ...localDoc, invoiceId: val, warehouseId: inv?.warehouseId || null, currency: inv?.currency || displayCurrency, exchangeRate: inv?.exchangeRate || globalRate, items: [], selectedCharges: [], total: 0, byProduct: val ? localDoc.byProduct : false, priceAdjustments: [] });
                      return;
                    }
                    const invoiceTotals = returnTotalsFor(invoiceItems, inv, []);
                    setLocalDoc({
                      ...localDoc,
                      invoiceId: val,
                      warehouseId: inv?.warehouseId || null,
                      currency: inv?.currency || localDoc?.currency || displayCurrency,
                      exchangeRate: inv?.exchangeRate || localDoc?.exchangeRate || globalRate,
                      items: invoiceItems,
                      selectedCharges: [],
                      ...invoiceTotals,
                    });
                   }} placeholder="Seleccionar Factura" /></div>}
                {isDiscount && priceDetailEnabled && localDoc?.invoiceId && <label className="text-[10px] text-muted-foreground">Forma del descuento
                  <select aria-label="Forma del descuento" className="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground" value={priceByProduct ? 'PRODUCT' : 'AMOUNT'}
                    onChange={(event) => setLocalDoc({ ...localDoc, byProduct: event.target.value === 'PRODUCT', priceAdjustments: event.target.value === 'PRODUCT' ? [] : localDoc.priceAdjustments, total: 0 })}>
                    <option value="AMOUNT">Por monto</option>
                    <option value="PRODUCT">Por precio de producto</option>
                  </select></label>}
                {isDiscount && <div><p className="text-[10px] text-muted-foreground mb-1">Monto del descuento</p>
                  <Input type="number" min="0" step="any" aria-label="Monto del descuento" className="h-8 text-xs" readOnly={priceByProduct} value={localDoc?.total || ''} onChange={(event) => setLocalDoc({ ...localDoc, total: Math.max(0, Number(event.target.value) || 0) })} /></div>}
                {isDiscount && !localDoc?.invoiceId && <div><p className="text-[10px] text-muted-foreground mb-1">Moneda</p>
                  <select aria-label="Moneda del descuento" className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs" disabled={!isCreating} value={localDoc?.currency || displayCurrency} onChange={(event) => setLocalDoc({ ...localDoc, currency: event.target.value, exchangeRate: initialDocumentExchangeRate(event.target.value as SupportedCurrency, baseCurrency, globalRate) })}>
                    <option value="NIO">Córdobas (C$)</option>
                    <option value="USD">Dólares (US$)</option>
                  </select></div>}
                {(isDiscount || isCoupon) && <NoteChargeAccountField field={isCoupon ? 'couponExpense' : 'discountExpense'} value={localDoc?.counterAccountId} onChange={(counterAccountId) => setLocalDoc((current: any) => current ? { ...current, counterAccountId } : current)} />}
                {isLoss && <LossNoteFields doc={{ ...localDoc, lossAssumedBy: localDoc.lossAssumedBy || 'DRIVER' }} onChange={patchLossDoc} />}
                {isCoupon && <>
                  <div><p className="text-[10px] text-muted-foreground mb-1">Monto del cupón</p>
                    <Input type="number" min="0" step="any" aria-label="Monto del cupón" className="h-8 text-xs" value={localDoc?.total || ''} onChange={(event) => setLocalDoc({ ...localDoc, total: Math.max(0, Number(event.target.value) || 0) })} /></div>
                  <div><p className="text-[10px] text-muted-foreground mb-1">Moneda</p>
                    <select aria-label="Moneda del cupón" className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs" value={localDoc?.currency || displayCurrency} onChange={(event) => setLocalDoc({ ...localDoc, currency: event.target.value, exchangeRate: initialDocumentExchangeRate(event.target.value as SupportedCurrency, baseCurrency, globalRate) })}>
                      <option value="NIO">Córdobas (C$)</option>
                      <option value="USD">Dólares (US$)</option>
                    </select></div>
                </>}
                {!isDiscount && !isLoss && <SalesWarehouseSelect
                  warehouses={warehouses}
                  value={localDoc?.warehouseId || selectedInvoice?.warehouseId}
                  onChange={(warehouseId) => setLocalDoc({ ...localDoc, warehouseId })}
                  disabled={Boolean(selectedInvoice?.warehouseId)}
                  required={!isCoupon}
                  helpText={selectedInvoice?.warehouseId ? 'La devolución debe usar la bodega de la factura origen.' : isCoupon ? 'Bodega o sucursal que concede el cupón.' : 'Se usará para recibir los productos devueltos.'}
                />}
                <div><p className="text-[10px] text-muted-foreground mb-1">Fecha</p>
                  <Input type="date" value={localDoc?.date ? (typeof localDoc.date === 'string' && localDoc.date.includes('T') ? localDoc.date.split('T')[0] : localDoc.date) : ''} onChange={(e) => setLocalDoc({ ...localDoc, date: e.target.value })} className="h-8 text-xs" /></div>
                {!isCreating && <div><p className="text-[10px] text-muted-foreground mb-1">Estado</p>
                  <span className={`text-xs font-black px-2 py-0.5 rounded-lg ${statusOpt?.color || 'bg-muted/20 text-muted-foreground'}`}>{statusOpt?.label || localDoc?.status}</span></div>}
                {!isCreating && <div><p className="text-[10px] text-muted-foreground mb-1">Tipo de nota</p>
                  <Badge variant="outline" className={cn('w-fit border-none text-[9px] font-black uppercase', isReturnPartial(localDoc) ? 'bg-amber-500/10 text-amber-500' : 'bg-primary/10 text-primary')}>{isLoss ? 'Pérdida' : isReturnPartial(localDoc) ? 'Parcial' : 'Total'}</Badge></div>}
              </div>
              <div><p className="text-[10px] text-muted-foreground mb-1">Motivo de la Nota</p>
                <textarea value={localDoc?.reason || ''} onChange={(e) => setLocalDoc({ ...localDoc, reason: e.target.value })}
                  className="w-full h-20 rounded-md border border-input bg-background px-3 py-2 text-sm resize-none" placeholder="Describe el motivo de la nota de crédito..." /></div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-summary">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen</p>
              <div className="flex justify-between items-center text-base border-b pb-3 border-border/50">
                <span className="font-black">{isLoss ? 'Pérdida' : isDiscount ? 'Descuento' : favorTerms().Term}</span>
                <span className="text-rose-500 font-black text-lg">{formatConvertedAmount(editorTotals.total, editorCurrency, localDoc?.exchangeRate)}</span>
              </div>
              {isDiscount && selectedInvoice && <div className="rounded-xl border border-primary/25 bg-primary/[0.06] p-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">La factura quedará en</p>
                <p className="mt-1 text-2xl font-black tabular-nums text-primary">{formatConvertedAmount(Math.max(0, roundMoney(Number(selectedInvoice.total || 0) - previousDiscounts - (discountApplied ? 0 : editorTotals.total))), editorCurrency, localDoc?.exchangeRate)}</p>
              </div>}
              {isDiscount && selectedInvoice && <dl className="space-y-1 text-xs">
                {([['Total original', Number(selectedInvoice.total || 0)], ['Saldo pendiente actual', discountBalance], ['Por cobrar con el descuento', discountApplied ? discountBalance : Math.max(0, discountBalance - editorTotals.total)]] as const).map(([label, amount]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="font-black tabular-nums">{formatConvertedAmount(amount, editorCurrency, localDoc?.exchangeRate)}</dd></div>)}
              </dl>}
              {!isCoupon && !isDiscount && !isLoss && <div className="grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-lg border border-border/50 bg-muted/10 p-2"><p className="text-muted-foreground">Subtotal</p><p className="mt-1 font-black">{formatConvertedAmount(editorTotals.subtotal, editorCurrency, localDoc?.exchangeRate)}</p></div>
                <div className="rounded-lg border border-border/50 bg-muted/10 p-2"><p className="text-muted-foreground">Descuento</p><p className="mt-1 font-black text-rose-500">-{formatConvertedAmount(editorTotals.discountAmount, editorCurrency, localDoc?.exchangeRate)}</p></div>
                <div className="rounded-lg border border-border/50 bg-muted/10 p-2"><p className="text-muted-foreground">IVA incluido</p><p className="mt-1 font-black">{formatConvertedAmount(editorTotals.taxAmount, editorCurrency, localDoc?.exchangeRate)}</p></div>
              </div>}
              {selectedCharges.length > 0 && <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs">
                <p className="font-black uppercase tracking-widest text-primary">Cargos seleccionados</p>
                {selectedCharges.map((charge, index) => <div key={`${charge.kind}-${charge.sourceIndex}-${index}`} className="mt-1 flex justify-between gap-3 text-muted-foreground"><span>{charge.description || (charge.kind === 'DELIVERY' ? 'Delivery' : `Coste extra ${index + 1}`)}</span><span className="shrink-0 font-black text-foreground">{formatConvertedAmount(Number(charge.amount || 0), editorCurrency, localDoc?.exchangeRate)}</span></div>)}
              </div>}
              {!isCreating && String(localDoc?.status || '').toUpperCase() === 'APPROVED' && <p role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs font-bold text-amber-700 dark:text-amber-300">{isLoss ? 'Aprobada y contabilizada, pendiente de aplicar: pulsa «Aplicar» y elige la factura.' : <>Aprobada, pero todavía sin efecto: pulsa «Aplicar» para que {isDiscount ? 'rebaje la factura' : 'genere el saldo'}.</>}</p>}
              <p className="text-[10px] text-muted-foreground italic">{isLoss ? 'Al aprobar se contabiliza. Con factura, además rebaja su saldo; sin factura queda pendiente de aplicar. No mueve inventario.' : isDiscount && !localDoc?.invoiceId ? 'Al aprobar se contabiliza y queda pendiente; después eliges a qué factura aplicarlo. No mueve inventario.' : isDiscount ? 'Al aprobar y aplicar, rebaja el saldo de la factura y al cobrarla solo se pide la diferencia. No mueve inventario.' : isCoupon ? 'Al aprobar y aplicar, queda como ' + favorTerms().term + ' del cliente. Se usa al cobrar una factura eligiendo «' + favorTerms().Term + '». No mueve inventario.' : 'Al aplicar esta nota, el sistema actualiza la factura, el inventario y el saldo del cliente.'}</p>
            </CardContent>
          </Card>
        </div>
        <ApplyLossNoteDialog key={applyingNote?.id || 'sin-nota'} note={applyingNote} invoices={applicableInvoices} loading={customerInvoicesQuery.isFetching}
    formatAmount={formatConvertedAmount} onClose={() => setApplyingNote(null)} onApply={(invoiceId) => { if (applyingNote) void handleProcess(applyingNote.id, invoiceId); }} />

        {isDiscount && priceByProduct && selectedInvoice && <PriceAdjustmentEditor
          lines={buildInvoiceReturnItems(selectedInvoice).map((item) => ({ invoiceItemId: item.invoiceItemId, description: item.description, quantity: item.originalQuantity, unitPrice: item.unitPrice, lineTotal: item.total }))}
          value={localDoc.priceAdjustments || []}
          onChange={(priceAdjustments, total) => setLocalDoc({ ...localDoc, priceAdjustments, total })}
          formatPrice={(amount) => formatConvertedAmount(amount, editorCurrency, localDoc?.exchangeRate)}
          customerId={localDoc.customerId}
          invoiceId={localDoc.invoiceId}
          invoiceNumber={selectedInvoice.number}
          date={typeof localDoc.date === 'string' ? localDoc.date.split('T')[0] : ''}
          reason={localDoc.reason || ''}
          canCreateDebitNote={canPerform('SALES_CREDIT_NOTES', 'create')}
        />}

        {!isCoupon && !isDiscount && !isLoss && <Card className="rounded-2xl border-border/50" data-tour="sales-form-items">
          <CardContent className="p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Detalle de la Nota de Crédito</p><p className="mt-1 text-[10px] text-muted-foreground">La factura seleccionada define las líneas; registra cantidades parciales y su destino.</p></div><Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">{localDoc.items?.length || 0} líneas</Badge></div>
            <div className="space-y-3">{(localDoc.items || []).map((item: any, idx: number) => {
              const returned = toNonNegativeQuantity(item.quantity || 0);
              const toInventory = toNonNegativeQuantity(item.quantityToInventory || 0, returned);
              const discarded = toNonNegativeQuantity(returned - toInventory);
              const itemType = resolveItemType(item);
              const quantityRatio = returned / Number(item.originalQuantity || returned || 1);
              const lineDiscountAmount = roundMoney(Number(item.sourceDiscountAmount || 0) * quantityRatio);
              const lineTaxAmount = roundMoney(Number(item.sourceTaxAmount || 0) * quantityRatio);
              const product = item.productId ? products.find((candidate) => candidate.id === item.productId) : undefined;
              const sku = item.sku || item.productSku || product?.code || item.productCode || item.code;
              return <div key={item.id || idx} className="grid min-w-0 gap-3 rounded-xl border border-border/50 bg-muted/5 p-3 xl:grid-cols-[minmax(210px,1.5fr)_100px_110px_130px_110px_minmax(190px,1fr)_100px] xl:items-end">
                <div><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">{itemType === 'SERVICE' ? 'Servicio' : 'Producto'}</p><p className="text-sm font-bold text-foreground">{item.description || 'Sin descripción'}</p>{itemType !== 'SERVICE' && <p className="mt-1 text-[10px] font-semibold text-muted-foreground">SKU: {sku || 'Sin SKU'}</p>}<p className="mt-1 text-[10px] text-muted-foreground">Facturado: {Number(item.originalQuantity || 0)}</p></div>
                <div><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Devuelve</p><QuantityInput aria-label="Cantidad devuelta" max={Number(item.originalQuantity || returned)} value={returned || ''} stepperWrapperClassName="h-9" onChange={(event) => { const next = toNonNegativeQuantity(event.target.value, Number(item.originalQuantity || returned)); const nextToInventory = itemType === 'SERVICE' ? 0 : Math.min(toInventory, next); const nextDiscarded = toNonNegativeQuantity(next - nextToInventory); const sourceTotal = Number(item.sourceLineTotal ?? item.total ?? 0); const items = [...localDoc.items]; items[idx] = { ...items[idx], quantity: next, quantityToInventory: nextToInventory, quantityDiscarded: nextDiscarded, total: roundMoney(sourceTotal * next / Number(item.originalQuantity || returned || 1)) }; setLocalDoc({ ...localDoc, items, total: recalcTotal(items) }); }} /></div>
                <div><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">A inventario</p><Input type="number" aria-label="Cantidad que regresa a inventario" min="0" max={returned} step="any" showStepper value={itemType === 'SERVICE' ? 0 : toInventory} disabled={itemType === 'SERVICE'} onChange={(event) => { const next = toNonNegativeQuantity(event.target.value, returned); const items = [...localDoc.items]; items[idx] = { ...items[idx], quantityToInventory: next, quantityDiscarded: toNonNegativeQuantity(returned - next) }; setLocalDoc({ ...localDoc, items }); }} /></div>
                <div><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Se descarta</p><div className="flex h-9 items-center rounded-md border border-input bg-background px-3 text-xs font-black text-amber-500">{discarded}</div></div>
                <div><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Precio U.</p><div className="rounded-md border border-input bg-muted/20 px-3 py-1.5 text-right"><p className="text-xs font-bold">{formatConvertedAmount(Number(item.unitPrice || 0), localDoc?.currency || displayCurrency, localDoc?.exchangeRate)}</p><p className="mt-0.5 text-[9px] font-medium text-muted-foreground">Desc. -{formatConvertedAmount(lineDiscountAmount, localDoc?.currency || displayCurrency, localDoc?.exchangeRate)} · IVA {formatConvertedAmount(lineTaxAmount, localDoc?.currency || displayCurrency, localDoc?.exchangeRate)}</p></div></div>
                <div><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Motivo de descarte {discarded > 0 ? '*' : ''}</p><Input value={item.discardReason || ''} disabled={itemType === 'SERVICE'} onChange={(event) => { const items = [...localDoc.items]; items[idx] = { ...items[idx], discardReason: event.target.value }; setLocalDoc({ ...localDoc, items }); }} placeholder={itemType === 'SERVICE' ? 'Servicio no inventariable' : 'Ej. Dañado, vencido...'} /></div>
                <div className="text-right"><p className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">{favorTerms().Term}</p><p className="text-lg font-black text-rose-500">{formatConvertedAmount(Number(item.total || 0), localDoc?.currency || displayCurrency, localDoc?.exchangeRate)}</p></div>
              </div>;
            })}{(!localDoc.items || localDoc.items.length === 0) && <div className="rounded-xl border border-dashed border-border/50 py-8 text-center text-xs text-muted-foreground">Selecciona una factura para cargar sus productos y servicios.</div>}</div>
            {selectedInvoice && <div className="mt-6 rounded-xl border border-border/50 bg-muted/5 p-4">
              <div className="mb-3"><p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Cargos de la factura</p><p className="mt-1 text-[10px] text-muted-foreground">Selecciona los cargos que también deseas devolver. Cada cargo se devuelve por su importe completo.</p></div>
              {invoiceReturnCharges.length > 0 ? <div className="space-y-2">{invoiceReturnCharges.map((charge) => {
                const checked = selectedCharges.some((selected) => selected.kind === charge.kind && selected.sourceIndex === charge.sourceIndex);
                return <label key={`${charge.kind}-${charge.sourceIndex}`} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/50 bg-background/60 p-3 text-sm transition-colors hover:border-primary/40">
                  <span className="flex min-w-0 items-center gap-3"><Input type="checkbox" checked={checked} onChange={() => toggleReturnCharge(charge)} className="size-4 shrink-0 accent-primary" /><span className="min-w-0 break-words font-semibold">{charge.description}</span></span>
                  <span className="shrink-0 font-black text-primary">{formatConvertedAmount(charge.amount, editorCurrency, localDoc?.exchangeRate)}</span>
                </label>;
              })}</div> : <p className="text-xs text-muted-foreground">La factura no tiene cargos adicionales para devolver.</p>}
            </div>}
          </CardContent>
        </Card>}
      </div>
    );
  }

  // ─── TABLE VIEW ─────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div><div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title text-foreground" data-tour="sales-list-title">Notas de Crédito</h2><SalesViewTutorial view="returns" /></div>
      </div>
      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {!summaryAvailable
          ? <SalesKpiCard title={`${favorTerms().Term} generado`} value="—" icon={FileOutput} color="text-primary" bg="bg-primary/10" />
          : displayMode === 'ORIGINAL'
          ? originalReturnedAmounts.map((summary) => <SalesKpiCard key={`returned-${summary.currency}`} title={`${favorTerms().Term} generado (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} icon={FileOutput} color="text-primary" bg="bg-primary/10" />)
          : <SalesKpiCard title={`${favorTerms().Term} generado (${displayCurrency})`} value={formatConvertedAmount(totalReturnedInDisplayCurrency, baseCurrency)} icon={FileOutput} color="text-primary" bg="bg-primary/10" />}
        <SalesKpiCard title="Borradores" value={summaryAvailable ? hasColumnValueFilters ? summaryRowsWithoutStatusFilter.filter(r => (r.status||'').toUpperCase() === 'DRAFT').length : summaryGroups.filter((group) => group.status === 'DRAFT').reduce((sum, group) => sum + group.count, 0) : '—'} icon={Clock} color="text-primary" bg="bg-primary/10" active={statusFilter === 'DRAFT'} onClick={() => setStatusFilter(statusFilter === 'DRAFT' ? 'ALL' : 'DRAFT')} />
        <SalesKpiCard title="Aprobadas" value={summaryAvailable ? hasColumnValueFilters ? summaryRowsWithoutStatusFilter.filter(r => (r.status||'').toUpperCase() === 'APPROVED').length : summaryGroups.filter((group) => group.status === 'APPROVED').reduce((sum, group) => sum + group.count, 0) : '—'} icon={CheckCircle2} color="text-primary" bg="bg-primary/10" active={statusFilter === 'APPROVED'} onClick={() => setStatusFilter(statusFilter === 'APPROVED' ? 'ALL' : 'APPROVED')} />
        <SalesKpiCard title="Rechazadas" value={summaryAvailable ? hasColumnValueFilters ? summaryRowsWithoutStatusFilter.filter(r => (r.status||'').toUpperCase() === 'REJECTED').length : summaryGroups.filter((group) => group.status === 'REJECTED').reduce((sum, group) => sum + group.count, 0) : '—'} icon={XCircle} color="text-primary" bg="bg-primary/10" active={statusFilter === 'REJECTED'} onClick={() => setStatusFilter(statusFilter === 'REJECTED' ? 'ALL' : 'REJECTED')} />
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          searchPlaceholder="Buscar nota de crédito..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="Notas de crédito"
          notificationAction={salesAlert && <PurchaseAlertsButton alert={salesAlert} sectionLabel="ventas" storageNamespace="erp-sales-alerts" onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          preferenceKey="sales.returns"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: column.header }))}
          filterActive={statusFilter !== 'ALL' || Boolean(dateFrom || dateTo) || layoutMode !== 'table'}
          filters={<>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</span>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
                <SelectTrigger aria-label="Filtrar notas de crédito por estado" className="h-10 w-full rounded-xl border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="ALL">Todos los estados</SelectItem>{statusOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
              </Select>
            </label>
            <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha de nota</span>
              <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={onDateRangeChange || (() => undefined)} />
            </div>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vista</span>
              <ViewLayoutSelect preferenceKey="sales.returns" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de notas de crédito" className="w-full" />
            </label>
          </>}
          createAction={canPerform('SALES_RETURNS', 'create') && (
              <Button onClick={startNew} data-toolbar-role="primary" className="bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 shadow-xl shadow-primary/20 border border-primary/20">
                <Plus className="size-4" /> Nueva Nota</Button>
          )}
        />
        <EditableDataTable preferenceKey="sales.returns" data={filteredData}
          showColumnVisibility={false}
          applySavedColumnVisibility
          pagination={pagination}
          bulkAction="reject"
          showSelection={canPerform('SALES_RETURNS', 'reject')}
          isRowSelectable={(row) => canPerform('SALES_RETURNS', 'reject') && String(row.status || '').toUpperCase() === 'DRAFT'}
          onBulkDelete={canPerform('SALES_RETURNS', 'reject') ? async (ids) => { if (!canPerform('SALES_RETURNS', 'reject')) return; const rejectToastId = toast.loading(`Rechazando ${ids.length} nota${ids.length === 1 ? '' : 's'} de crédito...`); try { for (const id of ids) { if (String(id).startsWith('new-')) continue; await salesReturnsService.reject(id as string); } toast.success('Notas de crédito rechazadas', { id: rejectToastId }); onRefresh(); } catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'No se pudieron rechazar', { id: rejectToastId }); } } : undefined}
          columns={columns} onRowUpdate={async () => {}} onRowClick={(row) => setDetailReturn(row)} isLoading={loading} actionsWidth="w-28" fitContent showHorizontalControls
          layoutMode={layoutMode}
          verticalScroll
          highlightedRowId={highlightedAlertId}
          actions={(row) => (
            <div className="flex items-center gap-1" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
                <SalesActionTooltip label="Abrir devolución"><Button type="button" aria-label={`Ver devolución ${row.number}`} variant="ghost" size="icon" className="size-8 rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors" onClick={() => setDetailReturn(row)}><Eye className="size-4" /></Button></SalesActionTooltip>
            </div>
          )}
        />
      </div>

      <SalesDocumentDetailSheet
        key={detailReturn?.id || 'return-detail'}
        document={detailReturn ? buildReturnPanel(detailReturn) : null}
        entity="SALES_RETURN"
        extraContent={detailReturn?.invoiceId ? <ReturnSourceInvoice invoiceId={detailReturn.invoiceId} /> : undefined}
        open={Boolean(detailReturn)}
        onClose={() => setDetailReturn(null)}
        onOpenDocument={() => {
          if (!detailReturn) return;
          setDetailReturn(null);
          startEdit(detailReturn.id);
        }}
        extraActions={detailReturn ? <>
          <EditReturnNumberButton returnId={detailReturn.id} number={detailReturn.number} onSaved={() => { setDetailReturn(null); return onRefresh(); }} />
          {canPerform('SALES_RETURNS', 'approve') && String(detailReturn.status || '').toUpperCase() === 'DRAFT' && <Button type="button" className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => handleApprove(detailReturn.id)}><ShieldCheck className="mr-2 size-4" />Aprobar</Button>}
          {canPerform('SALES_RETURNS', 'process') && String(detailReturn.status || '').toUpperCase() === 'APPROVED' && <Button type="button" className="rounded-xl bg-blue-600 text-white hover:bg-blue-700" onClick={() => handleProcess(detailReturn.id)}><CheckCircle2 className="mr-2 size-4" />Aplicar</Button>}
          {canPerform('SALES_RETURNS', 'reject') && String(detailReturn.status || '').toUpperCase() === 'DRAFT' && <Button type="button" variant="outline" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" onClick={() => { setDetailReturn(null); setPendingDeleteId(detailReturn.id); }}><XCircle className="mr-2 size-4" />Rechazar</Button>}
        </> : undefined}
        onDownloadPdf={canPerform('SALES_RETURNS', 'export') ? (format) => { if (detailReturn) void handleExportPDF(detailReturn, format); } : undefined}
      />

      <ApplyLossNoteDialog key={applyingNote?.id || 'sin-nota'} note={applyingNote} invoices={applicableInvoices} loading={customerInvoicesQuery.isFetching}
    formatAmount={formatConvertedAmount} onClose={() => setApplyingNote(null)} onApply={(invoiceId) => { if (applyingNote) void handleProcess(applyingNote.id, invoiceId); }} />

      <ConfirmDialog
        open={pendingDeleteId !== null}
        onOpenChange={(open) => { if (!open) setPendingDeleteId(null); }}
        title={"¿Rechazar nota de crédito?"}
        description="La devolución quedará rechazada y se conservará el registro. Solo pueden rechazarse devoluciones en borrador; las aprobadas o aplicadas no se revierten."
        confirmLabel="Rechazar nota"
        variant="destructive"
        loading={deleteLoading}
        onConfirm={async () => {
          if (!canPerform('SALES_RETURNS', 'reject')) return;
          if (!pendingDeleteId) return;
          const deleteToastId = toast.loading('Rechazando nota de crédito...');
          try {
            setDeleteLoading(true);
            await salesReturnsService.reject(pendingDeleteId);
            toast.success('Nota de crédito rechazada', { id: deleteToastId });
            onRefresh();
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'Error al rechazar', { id: deleteToastId });
          } finally {
            setDeleteLoading(false);
            setPendingDeleteId(null);
          }
        }}
      />
    </div>
  );
}

