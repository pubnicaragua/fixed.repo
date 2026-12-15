import { useState, useEffect } from 'react';
import { 
  FileStack, Plus, Eye, Pencil, Trash2, Ban, Clock, AlertTriangle, CheckCircle2, ChevronLeft, Banknote, FileDown, Info
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Combobox } from '../ui/Combobox';
import { billsService, type SupplierInvoiceSummary } from '../../services/compras.service';
import { storageService } from '../../services/storage.service';
import { TaxDetail } from '../ui/TaxSelector';
import { isTaxExempt } from '../../utils/taxUtils';
import type { SupplierInvoice, Supplier } from '../../types';
import type { SalesPaginationControls } from '../../types';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { cn } from '../ui/utils';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { usePurchasesIntegrationPolicy } from '../../hooks/usePurchasesIntegrationPolicy';
import { generatePurchaseListPDF, generatePurchaseRecordPDF } from '../../utils/purchaseExports';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { buildDatedDownloadFileName } from '../../utils/exportFileNames';
import { formatDateEs, formatDateOnly} from '../../utils/dateFormat';
import { PurchaseAuditButton } from './PurchaseAuditButton';
import { getPurchaseInvoiceOriginBadge } from '../../utils/document-origin-badges';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from './PurchaseAlertsButton';
import { CurrencySelector } from '../ui/CurrencySelector';
import { equivalentInOtherCurrency, formatCurrencyAmount, summarizeAmountsByCurrency } from '../../utils/currency';
import { formatDecimalInput, normalizeDecimalInput } from '../../utils/decimalInput';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { SalesListToolbar } from '../ventas/SalesListToolbar';
import { unitAllowsFractions, useProductCatalogOptions } from '../inventory/ProductCatalogOptions';
import { useSingleFlight } from '../../hooks/useSingleFlight';

interface Props {
  data: SupplierInvoice[];
  summaryData?: SupplierInvoiceSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => void;
  draftInvoiceFromOrder?: any;
  onDraftConsumed?: () => void;
  onRegisterPaymentFromInvoice?: (draft: any) => void;
  supplierCatalog?: Supplier[];
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  onStatusChange?: (value: string) => void;
  purchaseAlert?: PurchaseAlertDetail;
  targetId?: string | null;
  onClearTargetId?: () => void;
  selectedBranchId?: string;
  productCatalog?: any[];
}

const statusOpts = [
  { label: 'Pendiente',   value: 'PENDING',  color: 'bg-primary/10 text-primary' },
  { label: 'Parcial',     value: 'PARTIAL',  color: 'bg-primary/10 text-primary' },
  { label: 'A crédito',   value: 'CREDIT',   color: 'bg-primary/10 text-primary' },
  { label: 'Pagada',      value: 'PAID',     color: 'bg-primary/10 text-primary' },
  { label: 'Vencida',     value: 'OVERDUE',  color: 'bg-primary/10 text-primary' },
  { label: 'Reembolsada', value: 'REFUNDED', color: 'bg-primary/10 text-primary' },
];

function calcItemTax(item: any): { taxBase: number; taxRate: number; taxAmount: number } {
  const tt = (item.taxType || 'GRAVADO').toUpperCase();
  if (isTaxExempt(tt)) return { taxBase: 0, taxRate: 0, taxAmount: 0 };
  const lineTotal = Number(item.quantity || 0) * Number(item.unitPrice || 0);
  const taxRate = Number(item.taxRate) || 15;
  const taxBase = Number(item.taxBase) || lineTotal;
  return { taxRate, taxBase, taxAmount: (taxBase * taxRate) / 100 };
}

export function FacturasProveedorView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, draftInvoiceFromOrder, onDraftConsumed, onRegisterPaymentFromInvoice, supplierCatalog = [], productCatalog = [], pagination, onSearchChange, onStatusChange, purchaseAlert, targetId, onClearTargetId, selectedBranchId }: Props) {
  const guard = useSingleFlight();
  const { units: measureUnits } = useProductCatalogOptions();
  const itemAllowsFractions = (item: any) => unitAllowsFractions(item?.unit || productCatalog.find((product: any) => String(product.id) === String(item?.productId))?.unit, measureUnits);
  const { canPerform, user } = useAuth();
  const integrationPolicyQuery = usePurchasesIntegrationPolicy();
  const integrationPolicyReady = !integrationPolicyQuery.isFetching && !integrationPolicyQuery.isError && Boolean(integrationPolicyQuery.data);
  const accountingRequired = integrationPolicyReady && integrationPolicyQuery.data?.accountingRequired === true;
  const {
    exchangeRate: globalRate,
    displayCurrency,
    baseCurrency,
    displayMode,
    valuationMode,
    valuationModeLabel,
    valuationModeSuffix,
    showValuationLegend,
    formatConvertedAmount,
    formatExplicitAmount,
    formatHistoricalAmount,
    formatCurrentAmount,
    convertAmount,
    convertCurrentAmount,
    convertBetweenCurrencies,
  } = useCurrency();
  const [searchTerm, setSearchTerm] = useState('');
  const [exportingInvoiceList, setExportingInvoiceList] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  useEffect(() => {
    if (!targetId || !data.some((invoice) => invoice.id === targetId)) return;
    setHighlightedAlertId(targetId);
    setEditingId(targetId);
    onClearTargetId?.();
  }, [targetId, data, onClearTargetId]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [pendingCancelIds, setPendingCancelIds] = useState<string[] | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<Partial<SupplierInvoice> | null>(null);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const generateSupplierInvoiceNumber = () => `INV-${Date.now().toString().slice(-6)}`;

  useEffect(() => {
    setSuppliers(supplierCatalog);
  }, [supplierCatalog]);

  useEffect(() => {
    if (draftInvoiceFromOrder) {
      const applyDraft = () => {
        if (!String(draftInvoiceFromOrder.purchaseOrderId || '').trim()) {
          toast.error('La factura solo puede generarse desde una orden de compra.');
          onDraftConsumed?.();
          return;
        }
        setLocalDoc({ number: generateSupplierInvoiceNumber(), ...draftInvoiceFromOrder, _fromDraft: true });
        setEditingId('NEW');
        if (onDraftConsumed) onDraftConsumed();
      };
      applyDraft();
    }
  }, [draftInvoiceFromOrder]);

  const openEditor = (id: string | null) => {
    setEditingId(id);
    if (id && id !== 'NEW') {
      const found = data.find(x => x.id === id);
      setLocalDoc(found ? JSON.parse(JSON.stringify(found)) : null);
    }
  };

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const matchesInvoiceFilters = (b: SupplierInvoice) => {
    const st = (b.status || '').toUpperCase();
    if (statusFilter === 'PENDING') { if (!['PENDING', 'PARTIAL', 'CREDIT', 'OVERDUE'].includes(st)) return false; }
    else if (statusFilter !== 'ALL' && st !== statusFilter) return false;
    if (!normalizedSearchTerm) return true;
    const haystack = [
      b.number,
      b.supplier?.name,
      b.supplier?.code,
      b.supplier?.email,
      b.supplier?.phone,
      b.notes,
      b.status,
      b.date ? formatDateOnly(b.date) : '',
      b.dueDate ? formatDateOnly(b.dueDate) : '',
      String(b.total ?? ''),
      String(b.amountPaid ?? ''),
      String(b.balance ?? ''),
      ...(b.items || []).map((item: any) => item.description),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedSearchTerm);
  };
  const filtered = data.filter(matchesInvoiceFilters);
  const summaryReady = summaryData !== undefined && !summaryError;

  const isSupplierActive = (supplierId?: string) =>
    !!supplierId && (suppliers.find((s) => s.id === supplierId)?.status || '').toUpperCase() === 'ACTIVE';
  const isPayingStatus = (status?: string) => ['PAID', 'PARTIAL'].includes((status || '').toUpperCase());

  const getBillPaymentAmount = (invoice: Partial<SupplierInvoice>) => {
    const total = Number(invoice.total || 0);
    const amountPaid = Number(invoice.amountPaid || 0);
    const balance = Number(invoice.balance || 0);
    if (balance > 0) return balance;
    if (total > 0 && amountPaid > 0 && amountPaid < total) return total - amountPaid;
    return total;
  };

  const columns: ColumnDef<SupplierInvoice>[] = [
    { key: 'number',   header: 'N° Factura',   width: '170px',
      render: (val, row) => {
        const source = getPurchaseInvoiceOriginBadge(row);
        return <div className="flex min-w-0 flex-col items-start gap-1"><span className="font-black font-mono text-primary text-xs">{val||'-'}</span>{source && <Badge className={cn('max-w-full rounded-md whitespace-normal break-words text-left leading-tight border-none px-1.5 py-0 text-[8px] font-black', source.className)}>{source.label}</Badge>}</div>;
      } },
    { key: 'supplier', header: 'Proveedor',
      render: (_v, row) => <span className="font-bold text-sm">{row.supplier?.name||'-'}</span> },
    { key: 'date',     header: 'Emisión',     width: '110px',
      render: (val) => <span className="text-xs text-muted-foreground">{val ? new Date(val).toLocaleDateString() : '-'}</span> },
    { key: 'dueDate',  header: 'Vencimiento', width: '110px',
      render: (val) => { const isLate = new Date(val).getTime() < Date.now(); return <span className={cn("text-xs", isLate && "text-rose-500 font-bold")}>{val ? new Date(val).toLocaleDateString() : '-'}</span>; } },
    { key: 'total',    header: 'Total',       width: '130px',
      render: (val, row) => {
        const amount = Number(val || 0);
        const sourceCurrency = String(row.currency || baseCurrency).toUpperCase();
        const difference = sourceCurrency === baseCurrency || sourceCurrency === displayCurrency
          ? 0
          : convertCurrentAmount(amount, row.currency) - convertAmount(amount, row.currency, row.exchangeRate || globalRate);
        return (
          <div className="min-w-0">
            <span className="font-black tabular-nums text-rose-500">
              {valuationMode === 'CURRENT'
                ? formatCurrentAmount(amount, row.currency)
                : formatHistoricalAmount(amount, row.currency, row.exchangeRate)}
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
      } },
    { key: 'status',   header: 'Estado',      width: '110px',
      render: (val) => { const o = statusOpts.find(x => x.value === (val||'').toUpperCase()); return <Badge variant="outline" className={cn('text-[9px] font-black uppercase px-2 py-0.5 border-none', o?.color||'bg-muted/20 text-muted-foreground')}>{o?.label||val}</Badge>; } },
  ];

  const handleUpdate = async (id: string | number, updates: Partial<SupplierInvoice>) => {
    const currentInvoice = data.find((x) => x.id === id);
    const statusToApply = (updates.status || currentInvoice?.status || '').toString();
    if (isPayingStatus(statusToApply) && currentInvoice?.supplierId && !isSupplierActive(currentInvoice.supplierId)) {
      toast.error('No se puede registrar pago en facturas de proveedores inactivos');
      return;
    }
    const updateToastId = toast.loading('Guardando cambios en la factura de proveedor...');
    try {
      await billsService.update(id as string, updates);
      toast.success('Factura actualizada', { id: updateToastId });
      onRefresh();
    }
    catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar', { id: updateToastId }); }
  };

  const handleCancelConfirm = guard('handleCancelConfirm', async () => {
    if (!pendingCancelIds?.length || !canPerform('PURCHASES_RECEIPTS', 'read') || !canPerform('PURCHASES_RECEIPTS', 'cancelInvoice')) return;
    if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
    const ids = pendingCancelIds;
    setCancelLoading(true);
    const cancelToastId = toast.loading(ids.length === 1 ? 'Anulando factura de proveedor...' : `Anulando ${ids.length} facturas de proveedor...`);
    try {
      for (const id of ids) await billsService.cancel(id, cancelReason.trim());
      toast.success(ids.length === 1 ? 'Factura de proveedor anulada' : 'Facturas de proveedor anuladas', { id: cancelToastId });
      setPendingCancelIds(null);
      setCancelReason('');
      setCancelReasonAttempted(false);
      if (ids.includes(String(editingId))) {
        openEditor(null);
        setLocalDoc(null);
      }
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al anular factura', { id: cancelToastId });
    } finally {
      setCancelLoading(false);
    }
  });

  const handleSaveDoc = guard('handleSaveDoc', async () => {
    const canSaveInvoice = editingId === 'NEW'
      ? canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice')
      : canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'edit');
    if (!canSaveInvoice) return;
    if (!String(localDoc?.purchaseOrderId || '').trim()) {
      return toast.error('La factura debe generarse desde una orden de compra.');
    }
    if (!localDoc?.supplierId) return toast.error('Debe seleccionar un proveedor');
    if (!String(localDoc?.number || '').trim()) return toast.error('Debe ingresar el número de factura');
    if (isPayingStatus(String(localDoc.status || '')) && !isSupplierActive(localDoc.supplierId)) {
      return toast.error('No se puede registrar pago en facturas de proveedores inactivos');
    }
    
    const saveToastId = toast.loading(editingId === 'NEW' ? 'Registrando factura de proveedor...' : 'Guardando factura de proveedor...');
    try {
      const docToSave: any = {
        ...localDoc,
        taxRate: 0,
        withholdingRate: 0,
        subtotal: Number(localDoc.subtotal || 0),
        taxAmount: Number(localDoc.taxAmount || 0),
        withholdingTotal: Number(localDoc.withholdingTotal || 0),
        withholdingBase: Number(localDoc.withholdingBase || 0),
        total: Number(localDoc.total || 0),
        items: (localDoc.items || []).map((it: any) => ({
          ...it,
          description: it.description || it.name || '',
          quantity: Number(it.quantity || 0),
          unitPrice: Number(it.unitPrice || 0),
          taxType: it.taxType || 'GRAVADO',
          taxRate: isTaxExempt(it.taxType) ? 0 : Number(it.taxRate || 15),
          taxBase: isTaxExempt(it.taxType) ? 0 : Number(it.taxBase || 0),
          taxAmount: Number(it.taxAmount || 0),
          withholdingType: it.withholdingType || 'NONE',
          withholdingRate: Number(it.withholdingRate || 0),
          withholdingBase: it.withholdingType === 'NONE' ? 0 : Number(it.withholdingBase || 0),
          accountId: it.accountId || null,
          costCenterId: it.costCenterId || null,
          total: Number(it.total || 0),
        })),
      };
      delete docToSave._sourceOrderId;
      delete docToSave._fromDraft;

      if (editingId === 'NEW') {
        if (docToSave.purchaseOrderId) {
          const duplicateForOrder = data.some((inv) => inv.purchaseOrderId === docToSave.purchaseOrderId);
          if (duplicateForOrder) {
            toast.error('Ya existe una factura para esta orden de compra', { id: saveToastId });
            return;
          }
        }
        if (docToSave.purchaseReceiptId) {
          const duplicateForReceipt = data.some((inv) => inv.purchaseReceiptId === docToSave.purchaseReceiptId);
          if (duplicateForReceipt) {
            toast.error('Ya existe una factura para esta recepción', { id: saveToastId });
            return;
          }
        }

        const createdResponse = await billsService.create(docToSave);
        const created = (createdResponse as any)?.data || createdResponse;
        if (attachmentFiles.length > 0 && created?.id) await uploadInvoiceAttachments(String(created.id));
        
        toast.success('Factura creada exitosamente', { id: saveToastId });
        openEditor(null);
        setLocalDoc(null);
      } else {
        await billsService.update(editingId!, docToSave);
        if (attachmentFiles.length > 0 && editingId) await uploadInvoiceAttachments(String(editingId));
        toast.success('Factura guardada', { id: saveToastId });
      }
      onRefresh();
      setAttachmentFiles([]);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al guardar la factura', { id: saveToastId });
    }
  });

  const uploadInvoiceAttachments = async (invoiceId: string) => {
    for (const file of attachmentFiles) {
      if (file.size > 10 * 1024 * 1024) throw new Error(`El comprobante "${file.name}" supera el límite de 10 MB`);
      const uploaded = await storageService.uploadFile('purchase-evidence', file, { folder: `facturas/${invoiceId}` });
      await billsService.addAttachment(invoiceId, {
        fileName: file.name,
        fileType: file.type || 'application/octet-stream',
        fileSize: file.size,
        fileUrl: uploaded.uri,
      });
    }
  };

  const openInvoiceAttachment = async (attachment: any) => {
    try {
      const url = await storageService.resolveUrl(attachment.fileUrl);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo abrir el comprobante');
    }
  };

  const handleDeleteItem = (idx: number) => {
    if (!localDoc) return;
    const newItems = [...(localDoc.items || [])];
    newItems.splice(idx, 1);
    recalculateTotals(newItems);
  };

  const handleItemChange = (idx: number, field: string, value: any) => {
    if (!localDoc) return;
    const newItems = [...(localDoc.items || [])];
    const nextValue = field === 'unitPrice' ? normalizeDecimalInput(value) : value;
    newItems[idx] = { ...newItems[idx], [field]: nextValue };
    
    if (['quantity', 'unitPrice', 'taxType', 'taxRate', 'taxBase', 'taxAmount', 'withholdingType', 'withholdingRate'].includes(field)) {
       const q = Number(newItems[idx].quantity || 0);
       const p = Number(newItems[idx].unitPrice || 0);
       const sub = q * p;
       const tt = (newItems[idx].taxType || 'GRAVADO').toUpperCase();
       if (isTaxExempt(tt)) {
         newItems[idx].taxRate = 0;
         newItems[idx].taxBase = 0;
         newItems[idx].taxAmount = 0;
       } else {
         const tax = calcItemTax(newItems[idx]);
         newItems[idx].taxRate = tax.taxRate;
         newItems[idx].taxBase = tax.taxBase;
         newItems[idx].taxAmount = tax.taxAmount;
       }
       const wt = (newItems[idx].withholdingType || 'NONE').toUpperCase();
       if (wt === 'NONE') {
         newItems[idx].withholdingRate = 0;
         newItems[idx].withholdingBase = 0;
       }
       newItems[idx].total = sub;
    }
    recalculateTotals(newItems);
  };

  const calculateTotals = (items: any[]) => {
    const subtotal = items.reduce((acc, it) => acc + (Number(it.quantity||0) * Number(it.unitPrice||0)), 0);
    const taxAmount = items.reduce((acc, it) => {
      return acc + calcItemTax(it).taxAmount;
    }, 0);
    const withholdingTotal = items.reduce((acc, it) => {
      const wt = (it.withholdingType || 'NONE').toUpperCase();
      if (wt === 'NONE') return acc + 0;
      const lineTotal = Number(it.quantity||0) * Number(it.unitPrice||0);
      const base = Number(it.withholdingBase) || lineTotal;
      const rate = Number(it.withholdingRate) || 0;
      return acc + (base * rate / 100);
    }, 0);
    const withholdingBase = items.reduce((acc, it) => {
      const wt = (it.withholdingType || 'NONE').toUpperCase();
      if (wt === 'NONE') return acc + 0;
      const lineTotal = Number(it.quantity||0) * Number(it.unitPrice||0);
      return acc + (Number(it.withholdingBase) || lineTotal);
    }, 0);
    const total = subtotal + taxAmount - withholdingTotal;
    return { subtotal, taxAmount, withholdingTotal, withholdingBase, total };
  };

  const recalculateTotals = (items: any[]) => {
    const totals = calculateTotals(items);
    setLocalDoc(prev => ({ ...prev!, items, ...totals }));
  };

  const handleDownloadSupplierInvoicePdf = async (format: PdfDownloadFormat, sourceDocument: SupplierInvoice | any = localDoc) => {
    if (!sourceDocument) return;
    const exportToastId = toast.loading('Generando PDF de la factura de proveedor…');
    try {
      const currency = String(sourceDocument.currency || displayCurrency || 'NIO');
      const rate = Number(sourceDocument.exchangeRate || globalRate || 1);
      const items = Array.isArray(sourceDocument.items) ? sourceDocument.items : Array.isArray(sourceDocument.lines) ? sourceDocument.lines : [];
      const totals = calculateTotals(items);
      const money = (value: unknown) => formatConvertedAmount(Number(value || 0), currency as any, rate);
      await generatePurchaseRecordPDF({
        format,
        targetKey: 'compras.supplier-invoice',
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        document: {
          title: 'Factura de proveedor',
          number: String(sourceDocument.number || sourceDocument.id || 'N/A'),
          date: sourceDocument.date ? formatDateOnly(sourceDocument.date) : undefined,
          status: sourceDocument.status,
          supplier: sourceDocument.supplier?.name || sourceDocument.supplierName || '',
          supplierData: sourceDocument.supplier || undefined,
          fields: [
            { label: 'Moneda', value: currency },
            ...(sourceDocument.dueDate ? [{ label: 'Vencimiento', value: formatDateOnly(sourceDocument.dueDate) }] : []),
          ],
          lines: items.map((item: any) => ({
            description: item.description || item.product?.name || 'Producto',
            quantity: Number(item.quantity || 0),
            unitPrice: money(item.unitPrice ?? item.price),
            total: money(item.total ?? Number(item.quantity || 0) * Number(item.unitPrice ?? item.price ?? 0)),
          })),
          totals: [
            { label: 'Subtotal', value: money(sourceDocument.subtotal ?? totals.subtotal) },
            { label: 'Impuestos', value: money(sourceDocument.taxAmount ?? totals.taxAmount) },
          ],
          total: money(sourceDocument.total ?? totals.total),
          notes: sourceDocument.notes || '',
        },
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el PDF de la factura de proveedor', { id: exportToastId });
    }
  };

  const getSupplierInvoiceExportRows = async (scope: PdfExportScope) => {
    if (scope !== 'all') return filtered;
    const serverStatus = statusFilter === 'ALL' ? undefined : statusFilter === 'PENDING' ? 'OPEN' : statusFilter;
    const rows = await fetchAllPaginatedRows<SupplierInvoice>((page, pageSize) => billsService.getAll({
      page,
      pageSize,
      search: searchTerm.trim() || undefined,
      status: serverStatus,
      branchId: selectedBranchId || undefined,
      report: true,
      light: true,
      export: true,
    }));
    return rows.filter(matchesInvoiceFilters);
  };

  const handleExportInvoiceListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page') => {
    setExportingInvoiceList(true);
    const exportToastId = toast.loading('Generando reporte de créditos del proveedor...');
    try {
      const rows = await getSupplierInvoiceExportRows(scope);
      if (!rows.length) {
        toast.error('No hay facturas para exportar con los filtros actuales.', { id: exportToastId });
        return;
      }
      const amountLabel = (amount: number, invoice: SupplierInvoice) => valuationMode === 'CURRENT'
        ? formatCurrentAmount(amount, invoice.currency)
        : formatHistoricalAmount(amount, invoice.currency, invoice.exchangeRate);
      await generatePurchaseListPDF({
        title: 'Créditos del proveedor',
        rows,
        subtitle: [`Búsqueda: ${searchTerm.trim() || 'Todas'}`, `Estado: ${statusOpts.find((option) => option.value === statusFilter)?.label || 'Todos'}`, selectedBranchId ? 'Sucursal seleccionada' : 'Todas las sucursales'].join(' · '),
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.supplier-invoice',
        columns: [
          { label: 'Factura', value: (invoice) => invoice.number || '—' },
          { label: 'Proveedor', value: (invoice) => invoice.supplier?.name || 'Sin proveedor' },
          { label: 'Emisión', align: 'center', value: (invoice) => formatDateEs(invoice.date) || '—' },
          { label: 'Vencimiento', align: 'center', value: (invoice) => formatDateEs(invoice.dueDate) || '—' },
          { label: 'Total', align: 'right', value: (invoice) => amountLabel(Number(invoice.total || 0), invoice) },
          { label: 'Pagado', align: 'right', value: (invoice) => amountLabel(Number(invoice.amountPaid || 0), invoice) },
          { label: 'Saldo', align: 'right', value: (invoice) => amountLabel(Number(invoice.balance || 0), invoice) },
          { label: 'Estado', align: 'center', value: (invoice) => statusOpts.find((option) => option.value === String(invoice.status || '').toUpperCase())?.label || invoice.status || '—' },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'No se pudo generar el reporte de créditos del proveedor.', { id: exportToastId });
    } finally {
      setExportingInvoiceList(false);
    }
  };

  const handleExportInvoiceListExcel = async (scope: PdfExportScope = 'page') => {
    setExportingInvoiceList(true);
    try {
      const rows = await getSupplierInvoiceExportRows(scope);
      if (!rows.length) {
        toast.error('No hay facturas para exportar con los filtros actuales.');
        return;
      }
      const filters = {
        Búsqueda: searchTerm.trim() || 'Todas',
        Estado: statusOpts.find((option) => option.value === statusFilter)?.label || 'Todos',
        Sucursal: selectedBranchId ? 'Sucursal seleccionada' : 'Todas las sucursales',
        Alcance: scope === 'all' ? 'Todos los registros filtrados' : 'Página actual',
      };
      createReportWorkbook({
        fileName: buildDatedDownloadFileName(['creditos_proveedor'], 'xlsx'),
        sheets: [{
          name: 'Créditos del proveedor',
          rows: rows.map((invoice) => ({
            Factura: invoice.number || '—',
            Proveedor: invoice.supplier?.name || 'Sin proveedor',
            Emisión: formatDateEs(invoice.date) || '—',
            Vencimiento: formatDateEs(invoice.dueDate) || '—',
            Total: Number(invoice.total || 0),
            Pagado: Number(invoice.amountPaid || 0),
            Saldo: Number(invoice.balance || 0),
            Moneda: invoice.currency || baseCurrency,
            Estado: statusOpts.find((option) => option.value === String(invoice.status || '').toUpperCase())?.label || invoice.status || '—',
          })),
        }],
        filters,
      });
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'No se pudo generar el Excel de créditos del proveedor.');
    } finally {
      setExportingInvoiceList(false);
    }
  };

  if (editingId && localDoc) {
    const isNew = editingId === 'NEW';
    const canRegisterInvoice = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
    const canEditInvoice = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'edit');
    const canManageInvoiceEvidence = canRegisterInvoice;
    const currentStatus = statusOpts.find(s => s.value === (localDoc.status||'').toUpperCase());
    const paymentDraft = {
      supplierId: localDoc.supplierId || '',
      supplierInvoiceId: localDoc.id || '',
      date: new Date().toISOString(),
      amount: getBillPaymentAmount(localDoc),
      currency: (localDoc.currency as any) || displayCurrency,
      exchangeRate: localDoc.exchangeRate || globalRate,
      method: 'CASH',
      reference: '',
      notes: `Pago de factura proveedor ${localDoc.number || localDoc.id || ''}`.trim(),
    };
    
    return (
      <><div className="min-w-0 max-w-full space-y-6 animate-in slide-in-from-right duration-300" data-tour="purchases-form-title">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => { openEditor(null); setLocalDoc(null); }} className="rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div>
              <h2 className="nh-module-title">{isNew ? 'Nueva Factura de Proveedor' : `Factura ${localDoc.number||''}`}</h2>
              <div className="flex flex-wrap items-center gap-2"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Detalle financiero</p>{(() => { const source = getPurchaseInvoiceOriginBadge(localDoc); return source ? <Badge className={cn('border-none px-2 py-0.5 text-[8px] font-black', source.className)}>{source.label}</Badge> : null; })()}</div>
            </div>
          </div>
          <div className="flex items-center gap-3" data-tour="purchases-form-actions">
            <PurchaseViewTutorial view="invoices" context="form" />
                {!isNew && canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancelInvoice') && (
                  <Button variant="outline" className="rounded-xl border-rose-500/50 text-rose-500 hover:bg-rose-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4"
                    onClick={() => { setPendingCancelIds([editingId]); setCancelReason(''); setCancelReasonAttempted(false); }}>
                    <Ban className="mr-2 size-3.5" /> Anular
                  </Button>
                )}
              {!isNew && canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay') && onRegisterPaymentFromInvoice && (
                <Button
                  variant="outline"
                  className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={() => onRegisterPaymentFromInvoice(paymentDraft)}
                >
                  <Banknote className="size-3 mr-2" /> Registrar Pago
                </Button>
              )}
            {((isNew && canRegisterInvoice) || (!isNew && canEditInvoice)) && (
              <Button onClick={handleSaveDoc} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">
                Guardar Factura
              </Button>
            )}
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <Card className="rounded-2xl border-border/50" data-tour="purchases-form-data">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información General</p>
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="col-span-2">
                  <p className="text-[10px] text-muted-foreground mb-1">Número de Factura <span className="text-rose-500">*</span></p>
                  <Input 
                    value={localDoc.number || ''} 
                    onChange={(e) => setLocalDoc({ ...localDoc, number: e.target.value })}
                    className="h-8 text-xs font-black uppercase" 
                    placeholder="Ej: F001-000001" 
                  />
                </div>
                <div className="col-span-2">
                  <p className="text-[10px] text-muted-foreground mb-1">Proveedor</p>
                  <Combobox 
                    disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                    options={suppliers
                      .filter(s => (s.status || '').toUpperCase() === 'ACTIVE' || s.id === localDoc.supplierId)
                      .map(s => ({ label: s.name, value: s.id, description: (s.code ? `[${s.code}] ` : '') + (s.phone || 'Sin teléfono') }))}
                    value={localDoc.supplierId || ''}
                    onChange={(val) => setLocalDoc({ ...localDoc, supplierId: val })}
                    placeholder="Seleccionar Proveedor"
                  />
                </div>
                {isNew && (
                  <div className="col-span-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs text-primary">
                    Esta factura fue generada desde una orden de compra. Los datos de la orden y su recepción se mantienen vinculados.
                  </div>
                )}
                <div>
                  <p className="text-[10px] text-muted-foreground mb-1">Fecha Emisión</p>
                  <Input 
                    disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                    type="date" 
                    value={localDoc.date ? new Date(localDoc.date).toISOString().split('T')[0] : ''} 
                    onChange={(e) => setLocalDoc({ ...localDoc, date: new Date(e.target.value).toISOString() })} 
                    className="h-8 text-xs" 
                  />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground mb-1">Fecha Vencimiento</p>
                  <Input 
                    disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                    type="date" 
                    value={localDoc.dueDate ? new Date(localDoc.dueDate).toISOString().split('T')[0] : ''} 
                    onChange={(e) => setLocalDoc({ ...localDoc, dueDate: new Date(e.target.value).toISOString() })} 
                    className="h-8 text-xs" 
                  />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground mb-1">Estado</p>
                  <div className="flex h-8 items-center"><Badge variant="outline" className={cn('text-[9px] font-black uppercase border-none', currentStatus?.color || 'bg-muted/20 text-muted-foreground')}>{currentStatus?.label || localDoc.status || 'Pendiente'}</Badge></div>
                </div>
                <CurrencySelector
                  value={localDoc.currency || baseCurrency}
                  baseCurrency={baseCurrency}
                  exchangeRate={globalRate}
                  label="Moneda"
                  disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                  onChange={(nextCurrency) => {
                    const sourceCurrency = localDoc.currency || baseCurrency;
                    const sourceRate = Number(localDoc.exchangeRate || (sourceCurrency === baseCurrency ? 1 : globalRate));
                    const nextRate = nextCurrency === baseCurrency ? 1 : globalRate;
                    const convert = (value: any) => Number(convertBetweenCurrencies(Number(value || 0), sourceCurrency, nextCurrency, sourceRate, nextRate).toFixed(getCurrencyDecimalPlaces()));
                    const nextItems = (localDoc.items || []).map((item: any) => ({
                      ...item,
                      unitPrice: convert(item.unitPrice),
                      taxBase: convert(item.taxBase),
                      taxAmount: convert(item.taxAmount),
                      withholdingBase: convert(item.withholdingBase),
                      total: convert(item.total),
                    }));
                    const totals = calculateTotals(nextItems);
                    setLocalDoc({ ...localDoc, ...totals, items: nextItems, currency: nextCurrency, exchangeRate: nextRate });
                  }}
                />
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-2xl border-border/50" data-tour="purchases-form-summary">
            <CardContent className="p-6 flex flex-col justify-center h-full space-y-4">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen Financiero</p>
              <div className="space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                   <span className="font-bold tabular-nums">{formatCurrencyAmount(Number(localDoc.subtotal || 0), localDoc.currency)}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">IVA</span>
                   <span className="font-bold tabular-nums text-rose-500">{formatCurrencyAmount(Number(localDoc.taxAmount || 0), localDoc.currency)}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Total bruto</span>
                   <span className="font-bold tabular-nums">{formatCurrencyAmount(Number(localDoc.subtotal || 0) + Number(localDoc.taxAmount || 0), localDoc.currency)}</span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">IR retenido</span>
                   <span className="font-bold tabular-nums text-amber-500">-{formatCurrencyAmount(Number(localDoc.withholdingTotal || 0), localDoc.currency)}</span>
                </div>
                <div className="border-t pt-3 border-border/50">
                  <p className="text-[10px] text-muted-foreground mb-2 font-bold uppercase tracking-widest">Impuestos por línea</p>
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>IVA calculado por producto según tipo fiscal (Gravado/Exento/No Gravado)</p>
                    <p>Retenciones calculadas por producto según tipo de retención</p>
                  </div>
                </div>
                <div className="flex justify-between items-center text-base border-t pt-3 border-border/50">
                  <span className="font-black uppercase text-xs tracking-widest">Neto a pagar</span>
                  <span className="font-black text-xl text-primary tabular-nums text-right">
                     {formatCurrencyAmount(Number(localDoc.total || 0), localDoc.currency)}
                     {localDoc.currency === 'NIO' && <span className="block text-[9px] text-muted-foreground mt-1">≈ {formatCurrencyAmount(equivalentInOtherCurrency(localDoc.total, localDoc.currency, localDoc.exchangeRate, globalRate).amount, 'USD')}</span>}
                  </span>
                </div>
                <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
                  <div className="flex items-center gap-2">
                    <Info className="size-3.5 shrink-0 text-primary" />
                    <p className="text-[10px] font-black uppercase tracking-widest text-foreground">{!integrationPolicyReady ? 'Verificando conexión contable' : accountingRequired ? 'Contabilización al pagar' : 'Compra operativa'}</p>
                  </div>
                  {!integrationPolicyReady ? <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">Estamos consultando la conexión efectiva. Al guardar, el servidor validará si esta operación requiere cuentas o asientos.</p> : accountingRequired ? <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                    El total bruto es subtotal + IVA. El IR no se suma al efectivo: se retiene al proveedor y queda como obligación fiscal. Al liquidarla, el asiento queda Debe bruto = Haber pago neto + IR retenido.
                  </p> : <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">Con la configuración actual, la factura y sus pagos se conservan en Compras sin generar asientos automáticos.</p>}
                  {accountingRequired && <p className="mt-1 text-[9px] font-semibold text-primary">Las cuentas y los medios de pago se configuran en Contabilidad → Configuración → Compras.</p>}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="rounded-2xl border-border/50" data-tour="purchases-form-items">
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Ítems a Facturar</p>
              {((isNew && canRegisterInvoice) || (!isNew && canEditInvoice)) && (
                <Button variant="outline" size="sm" onClick={() => {
                  const newItems = [...(localDoc.items || []), { id: `new-${Date.now()}`, description: '', quantity: 1, unitPrice: 0, taxType: 'GRAVADO', taxRate: 15, taxBase: 0, taxAmount: 0, withholdingType: 'NONE', withholdingRate: 0, withholdingBase: 0, accountId: '', total: 0 }];
                  setLocalDoc({ ...localDoc, items: newItems as any });
                }} className="h-8 text-[10px] font-black uppercase tracking-widest rounded-xl">
                  <Plus className="size-3 mr-2" /> Agregar Item
                </Button>
              )}
            </div>
            
            <div className="space-y-3">
              {(localDoc.items || []).map((item: any, idx: number) => (
                <div key={item.id || idx} className="group relative rounded-2xl border border-border/40 bg-background/60 backdrop-blur-sm p-4 space-y-3 hover:border-primary/30 hover:shadow-md transition-all duration-200">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1.5">Descripción</p>
                      <Input 
                        disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                        value={item.description || ''} 
                        onChange={(e) => handleItemChange(idx, 'description', e.target.value)} 
                        className="h-8 text-xs" 
                        placeholder="Concepto o servicio facturado" 
                      />
                    </div>
                    {((isNew && canRegisterInvoice) || (!isNew && canEditInvoice)) && (
                      <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground/40 hover:bg-rose-500/10 hover:text-rose-500 rounded-xl opacity-0 group-hover:opacity-100 transition-all" onClick={() => handleDeleteItem(idx)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                  <div className="purchase-item-fields grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1">Cant.</p>
                      <Input 
                        disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                        type="number" min="0" showStepper
                        step={itemAllowsFractions(item) ? 'any' : '1'}
                        numericKind={itemAllowsFractions(item) ? 'decimal' : 'integer'}
                        value={item.quantity === 0 ? '' : item.quantity} 
                        onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)} 
                        className="h-8 pr-9 text-xs text-right" placeholder="0"
                      />
                    </div>
                    <div className="col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1">Precio U.</p>
                      <Input 
                        disabled={isNew ? !canRegisterInvoice : !canEditInvoice}
                        type="text" inputMode="decimal" min="0"
                        value={item.unitPrice === 0 ? '' : formatDecimalInput(item.unitPrice)}
                        onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)} 
                        className="h-8 text-xs text-right" placeholder="0" currencyPrecision />
                    </div>
                    <div className="col-span-4">
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1">Impuestos y Retenciones</p>
                      <TaxDetail
                        item={item}
                        onItemChange={(field, value) => handleItemChange(idx, field, value)}
                        lineTotal={Number(item.quantity || 0) * Number(item.unitPrice || 0)}
                      />
                    </div>
                    <div className="col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1">Cuentas contables</p>
                      <div className="flex h-8 items-center rounded-md border border-primary/20 bg-primary/5 px-2 text-[10px] font-bold text-primary">
                        Inventario, IVA y CxP se toman de la configuración global
                      </div>
                    </div>
                    <div className="col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/50 mb-1">Total</p>
                      <span className="block h-8 leading-8 text-xs font-black text-right tabular-nums">
                         {formatCurrencyAmount(Number(item.total || 0), localDoc.currency)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-4 pt-1 border-t border-border/30">
                    <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/40">Subtotal</span>
                    <span className="text-sm font-black tabular-nums">
                       {formatCurrencyAmount(Number(item.quantity * item.unitPrice || 0), localDoc.currency)}
                    </span>
                    {(item.taxType && !isTaxExempt(item.taxType) && item.taxType !== '') && (
                      <>
                        <span className="text-[9px] font-black uppercase tracking-widest text-rose-500/60">IVA</span>
                        <span className="text-xs font-black tabular-nums text-rose-500">
                           {formatCurrencyAmount(Number((Number(item.quantity || 0) * Number(item.unitPrice || 0)) * (Number(item.taxRate || 15) / 100)), localDoc.currency)}
                        </span>
                      </>
                    )}
                    {item.withholdingType !== 'NONE' && (
                      <>
                        <span className="text-[9px] font-black uppercase tracking-widest text-amber-500/60">Ret.</span>
                        <span className="text-xs font-black tabular-nums text-amber-500">
                           -{formatCurrencyAmount(Number((Number(item.quantity || 0) * Number(item.unitPrice || 0)) * (Number(item.withholdingRate || 0) / 100)), localDoc.currency)}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
              {(!localDoc.items || localDoc.items.length === 0) && (
                <div className="text-center py-6 text-xs text-muted-foreground/50 italic border border-dashed border-border/50 rounded-xl bg-muted/10">
                  No hay ítems registrados.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/50">
          <CardContent className="space-y-3 p-6">
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Comprobantes de la factura</p>
              <p className="mt-1 text-xs text-muted-foreground">Puedes adjuntar uno o varios PDF, imágenes o archivos de soporte. Máximo 10 MB por archivo.</p>
            </div>
            {((localDoc.attachments || []) as any[]).length > 0 && (
              <div className="space-y-2">
                {((localDoc.attachments || []) as any[]).map((attachment: any) => (
                  <div key={attachment.id} className="flex items-center gap-2 rounded-xl border border-border/50 bg-muted/20 p-2">
                    <FileDown className="size-4 shrink-0 text-primary" />
                    <button type="button" className="min-w-0 flex-1 truncate text-left text-xs font-bold hover:text-primary" onClick={() => openInvoiceAttachment(attachment)}>{attachment.fileName}</button>
                    {!isNew && canManageInvoiceEvidence && (
                      <Button variant="ghost" size="icon" className="size-7 shrink-0 text-rose-500" aria-label={`Eliminar ${attachment.fileName}`} onClick={async () => { try { await billsService.removeAttachment(String(editingId), attachment.id); setLocalDoc((prev: any) => prev ? { ...prev, attachments: (prev.attachments || []).filter((item: any) => item.id !== attachment.id) } : prev); toast.success('Comprobante eliminado'); } catch (error: any) { toast.error(error?.response?.data?.message || error?.message || 'No se pudo eliminar el comprobante'); } }}><Trash2 className="size-3.5" /></Button>
                    )}
                  </div>
                ))}
              </div>
            )}
            {canManageInvoiceEvidence && (
              <Input type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv" onChange={(event) => setAttachmentFiles(Array.from(event.target.files || []))} className="h-9 text-xs" />
            )}
            {attachmentFiles.length > 0 && <p className="text-xs text-muted-foreground">Pendientes por subir: {attachmentFiles.map(file => file.name).join(', ')}</p>}
          </CardContent>
        </Card>
      </div>

    </>
    );
  }

  const pendingGroups = summaryData?.pendingGroups || [];
  const pendingTotalInDisplayCurrency = pendingGroups
    .reduce((acc, group) => {
      const amount = Number(group.amount || 0);
      const converted = valuationMode === 'CURRENT'
        ? convertCurrentAmount(amount, group.currency)
        : convertAmount(amount, group.currency, group.exchangeRate || globalRate);
      return acc + converted;
    }, 0);
  const originalPendingAmounts = summarizeAmountsByCurrency(
    pendingGroups,
    (group) => Number(group.amount || 0),
    (group) => group.currency,
    baseCurrency,
  );

  const kpis = [
     { title: 'Facturas', value: summaryReady ? summaryData.total : '—', icon: FileStack, color: 'text-blue-500', bg: 'bg-blue-500/10', filter: 'ALL' },
     { title: 'Vencidas', value: summaryReady ? summaryData.overdueCount : '—', icon: AlertTriangle, color: 'text-primary', bg: 'bg-primary/10', filter: 'OVERDUE' },
     { title: 'Pagadas (Mes)', value: summaryReady ? summaryData.paidCount : '—', icon: CheckCircle2, color: 'text-primary', bg: 'bg-primary/10', filter: 'PAID' },
  ];

  return (
    <div className="min-w-0 max-w-full space-y-6 animate-in fade-in duration-500">
      <div>
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Créditos del proveedor</h2><PurchaseViewTutorial view="invoices" /></div>
      <p className="mt-1 text-xs text-muted-foreground">Mercancía recibida que el proveedor nos permite pagar después. El saldo mostrado es una obligación de la empresa.</p>
      </div>
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={Boolean(summaryLoading)}>
        <KpiSummaryNotice loading={summaryLoading} error={summaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {!summaryReady ? <PurchaseKpiCard title="Por Pagar" value="—" icon={Clock} color="text-primary" bg="bg-primary/10" kind="filter" /> : displayMode === 'ORIGINAL'
          ? originalPendingAmounts.map((summary) => <PurchaseKpiCard key={`pending-${summary.currency}`} title={`Por Pagar (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} icon={Clock} color="text-primary" bg="bg-primary/10" kind="filter" active={statusFilter === 'PENDING'} onClick={() => { const next = statusFilter === 'PENDING' ? 'ALL' : 'PENDING'; setStatusFilter(next); onStatusChange?.(next); }} />)
          : <PurchaseKpiCard title={`Por Pagar (${displayCurrency}${valuationModeSuffix})`} value={formatCurrentAmount(pendingTotalInDisplayCurrency, displayCurrency)} icon={Clock} color="text-primary" bg="bg-primary/10" kind="filter" active={statusFilter === 'PENDING'} onClick={() => { const next = statusFilter === 'PENDING' ? 'ALL' : 'PENDING'; setStatusFilter(next); onStatusChange?.(next); }} />}
        {kpis.map((k, i) => (
          <PurchaseKpiCard key={i} title={k.title} value={k.value} icon={k.icon} color={k.color} bg={k.bg} kind="filter" active={statusFilter === k.filter} onClick={() => { const next = statusFilter === k.filter ? 'ALL' : k.filter; setStatusFilter(next); onStatusChange?.(next); }} />
        ))}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          dataTourId="purchases-list-actions"
          searchPlaceholder="Buscar factura de proveedor..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="facturas de proveedor"
          preferenceKey="purchases.invoices"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
          filterActive={statusFilter !== 'ALL' || layoutMode !== 'table'}
          filters={<>
            <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); onStatusChange?.(value); }}>
              <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Estado de factura" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los estados</SelectItem>
                <SelectItem value="PENDING">Pendientes</SelectItem>
                {statusOpts.filter((option) => option.value !== 'PENDING').map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <ViewLayoutSelect preferenceKey="purchases.invoices" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de facturas de proveedor" />
          </>}
          notificationAction={purchaseAlert && <PurchaseAlertsButton alert={purchaseAlert} onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          moreOptions={canPerform('PURCHASES_RECEIPTS', 'export') && <PdfDownloadButton
            asSubmenu
            label="Exportar"
            includePageSizes
            includeRoll={false}
            disabled={loading || exportingInvoiceList || (!filtered.length && !Number(pagination?.total || 0))}
            scopeSelector={{ pageCount: filtered.length, totalCount: pagination?.total ?? filtered.length }}
            onDownload={(format, scope) => void handleExportInvoiceListPdf(format, scope)}
            onExcel={(scope) => void handleExportInvoiceListExcel(scope || 'all')}
          />}
        />
        <EditableDataTable preferenceKey="purchases.invoices" showColumnVisibility={false} applySavedColumnVisibility data={filtered} columns={columns} onRowUpdate={handleUpdate} isLoading={loading} pagination={pagination} actionsWidth="w-56" showSelection={canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancelInvoice')} layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'} showHorizontalControls highlightedRowId={highlightedAlertId} bulkAction="cancel"
          onBulkDelete={canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancelInvoice') ? async (ids) => {
            const validIds = ids.map(String).filter((id) => !id.startsWith('new-'));
            if (!validIds.length) return;
            setCancelReason('');
            setCancelReasonAttempted(false);
            setPendingCancelIds(validIds);
          } : undefined}
          actions={(row) => (
            <div className="flex gap-1">
              <Button title={canPerform('PURCHASES_RECEIPTS', 'edit') ? "Editar" : "Ver"} variant="ghost" size="icon" className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={() => openEditor(row.id)}>{canPerform('PURCHASES_RECEIPTS', 'edit') ? <Pencil className="size-4" /> : <Eye className="size-4" />}</Button>
              {canPerform('PURCHASES_RECEIPTS', 'export') && !String(row.id).startsWith('new-') && <PdfDownloadButton label="" includePageSizes includeRoll size="sm" className="size-8 rounded-lg p-0" onDownload={(format) => void handleDownloadSupplierInvoicePdf(format, row)} />}
              {canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay') && onRegisterPaymentFromInvoice && Number(row.balance ?? row.total ?? 0) > 0.01 && !['PAID', 'CANCELLED'].includes(String(row.status || '').toUpperCase()) && (
                <Button
                  title="Registrar Pago"
                  variant="ghost"
                  size="icon"
                  className="size-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => onRegisterPaymentFromInvoice({
                    supplierId: row.supplierId,
                    supplierInvoiceId: row.id,
                    date: new Date().toISOString(),
                    amount: getBillPaymentAmount(row),
                    currency: row.currency || displayCurrency,
                    exchangeRate: row.exchangeRate || globalRate,
                    method: 'CASH',
                    reference: '',
                    notes: `Pago de factura proveedor ${row.number || row.id || ''}`.trim(),
                  })}
                >
                  <Banknote className="size-4" />
                </Button>
              )}
              <PurchaseAuditButton entity="SUPPLIER_INVOICE" entityId={row.id} title="Auditoria de la Factura" />
              {canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancelInvoice') && (
                <Button title="Anular factura" aria-label="Anular factura" variant="ghost" size="icon" className="size-8 rounded-lg hover:bg-rose-500/10 hover:text-rose-500" onClick={() => { setPendingCancelIds([row.id]); setCancelReason(''); setCancelReasonAttempted(false); }}><Ban className="size-4" /></Button>
              )}
            </div>
          )}
        />
        <ConfirmDialog
          open={pendingCancelIds !== null}
          onOpenChange={(open) => { if (!open && !cancelLoading) { setPendingCancelIds(null); setCancelReason(''); setCancelReasonAttempted(false); } }}
          title={pendingCancelIds?.length === 1 ? 'Anular Factura de Proveedor' : `Anular ${pendingCancelIds?.length ?? ''} Facturas de Proveedor`}
          description="La factura quedará cancelada y se revertirá su efecto en el saldo del proveedor. Esta acción no se puede deshacer."
          confirmLabel={pendingCancelIds?.length === 1 ? 'Anular Factura' : 'Anular Facturas'}
          variant="destructive"
          loading={cancelLoading}
          onConfirm={handleCancelConfirm}
          children={<RequiredReasonField id="supplier-invoice-cancel-reason" label="Motivo de anulación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} placeholder="Ej.: factura duplicada, error del proveedor…" />}
        />

      </div>
    </div>
  );
}
