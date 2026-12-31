import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  PackageCheck, Plus, Eye, Trash2, CheckCircle2, ChevronLeft, Ban,
  AlertTriangle, XCircle, ArrowDown, FileText, Banknote, Calculator, ArrowRight, Paperclip, CircleDollarSign, RefreshCw, Send, BookOpenCheck
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Combobox } from '../ui/Combobox';
import { Label } from '../ui/label';
import { paymentsService, purchaseOrdersService, purchaseReceiptsService, supplierInvoicesService, type PurchaseReceiptSummary } from '../../services/compras.service';
import { storageService } from '../../services/storage.service';
import { useCurrency } from '../../contexts/CurrencyContext';
import type { Currency, PaymentMethod, PurchaseReceipt, Supplier, PurchaseOrder, Warehouse } from '../../types';
import type { SalesPaginationControls, InventoryCostOperation } from '../../types';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { toast } from '@/app/services/toast';
import { classifyApiError } from '@/app/services/api-error';
import { getApiErrorMessage } from '../../services/api';
import { TaxTypeSelect } from '../ui/TaxSelector';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { cn } from '../ui/utils';
import { useAuth } from '../../contexts/AuthContext';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { SalesListToolbar } from '../ventas/SalesListToolbar';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from './PurchaseAlertsButton';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatDateEs } from '../../utils/dateFormat';
import { formatExchangeRate, getCurrencySymbol } from '../../utils/currency';
import { getPaymentLineDocumentAmount } from '../../utils/paymentSettlement';
import { usePurchasesIntegrationPolicy } from '../../hooks/usePurchasesIntegrationPolicy';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { CurrencySelector } from '../ui/CurrencySelector';
import { Switch } from '../ui/switch';
import { hasPaymentReferenceField, isBankPaymentMethod, requiresPaymentReference } from '../../utils/paymentMethods';
import { SalesDocumentDetailSheet, type SalesDocumentPanelData } from '../ventas/SalesDocumentDetailSheet';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { generatePurchaseListPDF, previewPurchaseRecordPDF } from '../../utils/purchaseExports';
import { formatDecimalInput, normalizeDecimalInput } from '../../utils/decimalInput';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { VoiceSaleComposer } from '../ventas/VoiceSaleComposer';
import type { VoiceSaleLine, VoiceSaleMetadata } from '../../utils/voice-sale-parser';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { firstReadable } from '../../utils/displayText';
import { unitAllowsFractions, useProductCatalogOptions } from '../inventory/ProductCatalogOptions';
import { useSingleFlight } from '../../hooks/useSingleFlight';
import { LinkInvoiceDialog, PayInvoiceGroupDialog, ReceiptSelectionBar } from './ReceiptInvoiceGroup';
import { PaymentAccountingDialog } from './PaymentAccountingDialog';
import { usePurchaseReference } from '../../hooks/usePurchaseReference';
import { usePurchaseGeneralSettings } from '../../hooks/usePurchaseGeneralSettings';
import { SingleWarehouseGate } from '../ui/SingleWarehouseGate';

interface Props { data: PurchaseReceipt[]; summaryData?: PurchaseReceiptSummary; summaryLoading?: boolean; summaryError?: boolean; summarySearch?: string; loading: boolean; onRefresh: () => void; supplierCatalog?: Supplier[]; accountCatalog?: any[]; warehouseCatalog?: Warehouse[]; orderCatalog?: PurchaseOrder[]; productCatalog?: any[]; productCategories?: any[]; selectedBranchId?: string; pagination?: SalesPaginationControls; onSearchChange?: (value: string) => void; purchaseAlert?: PurchaseAlertDetail; targetId?: string | null; onClearTargetId?: () => void; }

const statusOpts = [
  { label: 'Pendiente', value: 'PENDING', color: 'bg-primary/10 text-primary' },
  { label: 'Recibido', value: 'RECEIVED', color: 'bg-primary/10 text-primary' },
  { label: 'Recibido con incidencias', value: 'WITH_INCIDENTS', color: 'bg-primary/10 text-primary' },
  { label: 'Pagada',        value: 'PAID',           color: 'bg-primary/10 text-primary' },
  { label: 'Cancelada',     value: 'CANCELLED',       color: 'bg-primary/10 text-primary' },
];

function getActiveReceiptInvoices(receipt: Pick<PurchaseReceipt, 'supplierInvoices'>) {
  return (receipt.supplierInvoices || []).filter((invoice: any) => String(invoice.status || '').toUpperCase() !== 'CANCELLED');
}

function isReceiptPaid(receipt: Pick<PurchaseReceipt, 'supplierInvoices'>) {
  const invoices = getActiveReceiptInvoices(receipt);
  return invoices.length > 0 && invoices.every((invoice: any) => {
    const status = String(invoice.status || '').toUpperCase();
    const total = Number(invoice.total || 0);
    const balance = Number(invoice.balance);
    return status === 'PAID' || (total > 0 && Number.isFinite(balance) && balance <= 0.01);
  });
}

function getReceiptDisplayStatus(receipt: Pick<PurchaseReceipt, 'status' | 'supplierInvoices'>) {
  const operationalStatus = String(receipt.status || 'PENDING').toUpperCase();
  if (operationalStatus === 'CANCELLED' || operationalStatus === 'REJECTED') return 'CANCELLED';
  if (operationalStatus === 'PAID') return 'PAID';
  if (operationalStatus === 'PARTIAL') return isReceiptPaid(receipt) ? 'PAID' : 'WITH_INCIDENTS';
  return isReceiptPaid(receipt) ? 'PAID' : operationalStatus;
}

/** La cuenta por pagar en espera se envía aunque la recepción ya esté pagada. */
function canSendReceiptAccounting(receipt: Pick<PurchaseReceipt, 'supplierInvoices'> & { accountingPending?: boolean }) {
  return Boolean(receipt.accountingPending) && getActiveReceiptInvoices(receipt).length > 0;
}

function getReceiptPaymentStatus(receipt: Pick<PurchaseReceipt, 'supplierInvoices'>) {
  const openInvoices = getActiveReceiptInvoices(receipt).filter((invoice) =>
    Number(invoice.balance ?? invoice.total ?? 0) > 0.01,
  );
  if (openInvoices.some((invoice) => String(invoice.status || '').toUpperCase() === 'CREDIT')) return 'CREDIT';
  if (openInvoices.some((invoice) => String(invoice.status || '').toUpperCase() === 'OVERDUE')) return 'OVERDUE';
  if (openInvoices.some((invoice) => String(invoice.status || '').toUpperCase() === 'PARTIAL')) return 'PARTIAL';
  return null;
}

const STATUS_OPTIONS_RECEIVING = ['RECEIVED', 'WITH_INCIDENTS'];
// Una recepción ya marcada como recibida sigue siendo editable mientras no
// tenga una factura registrada. Esto permite trasladar unidades entre
// recibidas y rechazadas cuando se corrige la revisión física.
const RECEIPT_EDITABLE_STATUSES = ['PENDING', 'WITH_INCIDENTS', 'RECEIVED'];
const RECEIPT_NON_TAXABLE_TYPES = new Set(['EXENTO', 'EXONERADO', 'NO_GRAVADO', 'NO_SUJETO']);
const RECEIPT_WITHHOLDING_RATES: Record<string, number> = {
  IR_1: 1, IR_2: 2, IR_5: 5, IR_10: 10, IR_15: 15, IR_20: 20, IR_25: 25,
  IVA_1: 1, IVA_2: 2, IVA_3: 3, IVA_4: 4, IVA_5: 5,
  IR_BIENES_1: 1, IR_BIENES_2: 2, IR_SERVICIOS_2: 2,
  IR_HONORARIOS_10: 10, IR_ALQUILERES_15: 15, IR_OTROS_20: 20,
};

function calculateReceiptLineAmounts(item: any) {
  const quantity = Math.max(0, Number(item.quantityReceived || 0));
  const unitPrice = Math.max(0, Number(item.unitPrice || 0));
  const lineTotal = roundReceiptMoney(quantity * unitPrice);
  const taxType = String(item.taxType || 'GRAVADO').toUpperCase();
  const taxable = !RECEIPT_NON_TAXABLE_TYPES.has(taxType);
  const taxRate = taxable
    ? (Number(item.taxRate) > 0 ? Number(item.taxRate) : (['GRAVADO', 'GRAVADO_15'].includes(taxType) ? 15 : 0))
    : 0;
  const taxBase = taxable ? lineTotal : 0;
  const taxAmount = roundReceiptMoney(taxBase * taxRate / 100);
  const withholdingType = String(item.withholdingType || 'NONE').toUpperCase();
  const withholdingRate = withholdingType === 'NONE'
    ? 0
    : (Number(item.withholdingRate) > 0 ? Number(item.withholdingRate) : (RECEIPT_WITHHOLDING_RATES[withholdingType] || 0));
  const withholdingBase = withholdingType === 'NONE' ? 0 : lineTotal;
  const withholdingAmount = roundReceiptMoney(withholdingBase * withholdingRate / 100);
  return { lineTotal, taxRate, taxBase, taxAmount, withholdingRate, withholdingBase, withholdingAmount };
}

function roundReceiptMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeReceiptItemsForForm(items: any[]) {
  return (items || []).map((item) => {
    const ordered = Number(item.quantityOrdered || 0);
    const received = Math.max(0, Number(item.quantityReceived || 0));
    const rejected = Math.max(0, Number(item.quantityRejected || 0));
    if (ordered <= 0) return { ...item, quantityReceived: received, quantityRejected: rejected };
    // La cantidad procesada en inventario no bloquea la corrección de la
    // recepción: el backend revierte la diferencia con un movimiento de
    // salida antes de guardar. Así una unidad puede pasar de recibida a
    // rechazada y volver a recibida sin que el formulario la reestablezca.
    const normalizedRejected = Math.min(rejected, ordered);
    const maxReceived = Math.max(0, ordered - normalizedRejected);
    return {
      ...item,
      quantityReceived: Math.min(received, maxReceived),
      quantityRejected: normalizedRejected,
    };
  });
}

function calculateReceiptTotalsForForm(items: any[]) {
  const totals = (items || []).reduce((result, item) => {
    const amounts = calculateReceiptLineAmounts(item);
    result.subtotal += amounts.lineTotal;
    result.taxAmount += amounts.taxAmount;
    result.withholdingTotal += amounts.withholdingAmount;
    result.withholdingBase += amounts.withholdingBase;
    return result;
  }, { subtotal: 0, taxAmount: 0, withholdingTotal: 0, withholdingBase: 0 });
  return {
    subtotal: roundReceiptMoney(totals.subtotal),
    taxAmount: roundReceiptMoney(totals.taxAmount),
    withholdingTotal: roundReceiptMoney(totals.withholdingTotal),
    withholdingBase: roundReceiptMoney(totals.withholdingBase),
  };
}

const RECEIPT_CURRENCY_META: Record<string, { code: string; label: string; symbol: string }> = {
  USD: { code: 'USD', label: 'Dólares', symbol: '$' },
  NIO: { code: 'NIO', label: 'Córdobas', symbol: 'C$' },
};

function normalizeReceiptCurrency(value?: unknown) {
  return String(value || '').toUpperCase() === 'USD' ? 'USD' : 'NIO';
}

function getReceiptCurrencyMeta(value?: unknown) {
  return RECEIPT_CURRENCY_META[normalizeReceiptCurrency(value)];
}

function formatReceiptAmount(value: number, currency?: unknown) {
  const meta = getReceiptCurrencyMeta(currency);
  return `${meta.symbol} ${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: getCurrencyDecimalPlaces(), maximumFractionDigits: getCurrencyDecimalPlaces() })}`;
}

function formatInventoryOperationAmount(value: number, currency: string) {
  return formatReceiptAmount(value, currency);
}

function formatInventoryOperationQuantity(value: number) {
  return Number(value || 0).toLocaleString('es-NI', { maximumFractionDigits: 4 });
}

function getReceiptProductStock(product: any, variantId?: string | null, warehouseId?: string | null) {
  if (!product) return undefined;
  const levels = Array.isArray(product.inventoryLevels)
    ? product.inventoryLevels
    : (Array.isArray(product.stockLevels) ? product.stockLevels : []);
  const normalizedWarehouseId = String(warehouseId || '').trim();
  const scopedLevels = normalizedWarehouseId
    ? levels.filter((level: any) => String(level?.warehouseId || '') === normalizedWarehouseId)
    : levels;
  const matchingLevels = variantId
    ? scopedLevels.filter((level: any) => String(level?.variantId || '') === String(variantId))
    : scopedLevels;
  if (variantId || normalizedWarehouseId || matchingLevels.length > 0) {
    return matchingLevels.reduce((sum: number, level: any) => sum + Number(level?.quantity || 0), 0);
  }
  if (product.stock !== undefined && product.stock !== null) return Number(product.stock);
  return levels.reduce((sum: number, level: any) => sum + Number(level?.quantity || 0), 0);
}

function getReceiptCommercialNote(item: any, products: any[] = []) {
  const currentNote = String(item?.commercialNoteSnapshot ?? item?.commercialNote ?? '').trim();
  if (currentNote) return currentNote;
  const parentProduct = item?.product || products.find((product: any) => String(product?.id) === String(item?.productId));
  return String(parentProduct?.commercialNote || '').trim();
}

function getReceiptCurrentStock(item: any, products: any[] = [], fallbackWarehouseId?: string | null) {
  if (item?.stockApplies === false) return undefined;
  // La relación `item.product` que devuelve recepción es parcial (id y nota
  // comercial), no incluye los niveles de inventario. Para mostrar la
  // existencia real debemos tomar primero el producto completo del catálogo;
  // la relación embebida queda como respaldo para respuestas históricas.
  const catalogProduct = products.find((candidate: any) => String(candidate?.id) === String(item?.productId));
  const product = catalogProduct || item?.product;
  const warehouseId = item?.warehouseId || fallbackWarehouseId || null;
  const catalogStock = product ? getReceiptProductStock(product, item?.variantId, warehouseId) : undefined;
  if (catalogStock !== undefined) return catalogStock;
  if (item?.currentStock !== null && item?.currentStock !== undefined) return Number(item.currentStock);
  if (item?.stock !== null && item?.stock !== undefined) return Number(item.stock);
  return undefined;
}

function getInventoryCostOperations(response: any): InventoryCostOperation[] {
  const payload = response?.data ?? response;
  return Array.isArray(payload?.inventoryCostOperations) ? payload.inventoryCostOperations : [];
}

function getItemsMissingWarehouse(items: any[], onlyReceived = false) {
  return (items || []).filter((item: any) =>
    item?.stockApplies !== false
    && !String(item?.warehouseId || '').trim()
    && (!onlyReceived || Number(item?.quantityReceived || 0) > 0),
  );
}

function getWarehouseWarningLabels(items: any[]) {
  return getItemsMissingWarehouse(items, true)
    .map((item: any, index: number) => String(item?.description || item?.name || item?.code || `Producto ${index + 1}`).trim())
    .filter(Boolean);
}

interface ReceiptPaymentDraft {
  receiptId: string;
  receiptNumber: string;
  supplierOrderCode?: string;
  supplierName: string;
  supplierId: string;
  supplierInvoiceId?: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceDueDate: string;
  amount: number;
  currency: Currency;
  exchangeRate?: number;
  reference: string;
  notes: string;
  invoiceOnly?: boolean;
  /** El asiento de la recepción sigue en espera de que se envíe a contabilizar. */
  accountingPending?: boolean;
}

const RECEIPT_PAYMENT_METHODS = [
  { label: 'Efectivo', value: 'CASH' },
  { label: 'Tarjeta', value: 'CARD' },
  { label: 'Transferencia bancaria', value: 'TRANSFER' },
  { label: 'Cheque', value: 'CHECK' },
];

type ReceiptPaymentLine = {
  method: PaymentMethod;
  amount: number | string;
  currency: 'NIO' | 'USD';
  exchangeRate: number;
  bankAccountId?: string;
  reference?: string;
};

async function uploadReceiptPaymentEvidence(files: File[], invoiceId: string, paymentId: string, reference: string) {
  for (const file of files) {
    const extension = file.name.toLowerCase().split('.').pop() || '';
    const isImage = file.type.startsWith('image/');
    const isDocument = ['pdf', 'doc', 'docx', 'xls', 'xlsx'].includes(extension) || file.type === 'application/pdf';
    const maxSize = 10 * 1024 * 1024;
    if (!isImage && !isDocument) throw new Error(`El archivo ${file.name} debe ser una imagen o un documento compatible.`);
    if (file.size > maxSize) throw new Error(`El archivo ${file.name} supera el límite permitido.`);
    const uploaded = await storageService.uploadFile('purchase-evidence', file, { folder: `pagos/${paymentId}` });
    await supplierInvoicesService.addAttachment(invoiceId, {
      fileName: `Pago-${reference}-${file.name}`,
      fileType: file.type || 'application/octet-stream',
      fileSize: file.size,
      fileUrl: uploaded.uri,
    });
  }
}

function ReceiptPaymentDialog({ draft, onClose, onSaved, onRegisterInvoice, onSendAccounting, accountingConnectionEnabled, financeConnectionEnabled, canPay, canRegisterInvoice }: { draft: ReceiptPaymentDraft | null; onClose: () => void; onSaved: () => void; onRegisterInvoice: (payload: { draft: ReceiptPaymentDraft; number: string; date: string; dueDate: string; files: File[] }) => Promise<any>; onSendAccounting: (receiptId: string) => void; accountingConnectionEnabled: boolean; financeConnectionEnabled: boolean; canPay: boolean; canRegisterInvoice: boolean }) {
  const guard = useSingleFlight();
  const { displayCurrency, baseCurrency, exchangeRate: globalRate, convertBetweenCurrencies, toBaseAmount, formatConvertedAmount, formatExplicitAmount } = useCurrency();
  const [paymentLines, setPaymentLines] = useState<ReceiptPaymentLine[]>([]);
  const [partialPaymentEnabled, setPartialPaymentEnabled] = useState(false);
  const [notes, setNotes] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [invoiceId, setInvoiceId] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [invoiceDueDate, setInvoiceDueDate] = useState('');
  const [invoiceFiles, setInvoiceFiles] = useState<File[]>([]);
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [sendAccounting, setSendAccounting] = useState(false);
  const [invoiceValidationAttempted, setInvoiceValidationAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [paymentValidationAttempted, setPaymentValidationAttempted] = useState(false);

  const paymentLineRate = (currency: 'NIO' | 'USD') => currency === baseCurrency ? 1 : Number(globalRate || 1);

  useEffect(() => {
    if (!draft) return;
    const draftMethod: PaymentMethod = 'CASH';
    const initialCurrency = displayCurrency === 'USD' ? 'USD' : 'NIO';
    const initialRate = paymentLineRate(initialCurrency);
    const initialAmount = Number(convertBetweenCurrencies(
      Number(draft.amount || 0),
      draft.currency,
      initialCurrency,
      Number(draft.exchangeRate || globalRate || 1),
      initialRate,
    ).toFixed(getCurrencyDecimalPlaces()));
    setPaymentLines([{ method: draftMethod, amount: initialAmount, currency: initialCurrency, exchangeRate: initialRate, reference: draft.reference || '' }]);
    setPartialPaymentEnabled(false);
    setNotes(draft.notes || '');
    setFiles([]);
    setInvoiceId(draft.supplierInvoiceId || '');
    setInvoiceNumber(draft.invoiceNumber || '');
    setInvoiceDate(draft.invoiceDate || new Date().toISOString().slice(0, 10));
    setInvoiceDueDate(draft.invoiceDueDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setInvoiceFiles([]);
    setSendAccounting(false);
    setInvoiceValidationAttempted(false);
    setPaymentValidationAttempted(false);
  }, [draft, displayCurrency, globalRate]);

  const closePaymentDialog = () => {
    setInvoiceValidationAttempted(false);
    setPaymentValidationAttempted(false);
    onClose();
  };

  const handleRegisterInvoice = guard('handleRegisterInvoice', async () => {
    if (!draft) return;
    if (!canRegisterInvoice) return toast.error('Tu rol no permite registrar facturas de proveedor.');
    setInvoiceValidationAttempted(true);
    if (!invoiceNumber.trim()) return toast.error('Ingresa el número de factura del proveedor.');
    setInvoiceSaving(true);
    const invoiceToastId = toast.loading('Registrando factura...');
    try {
      const invoice = await onRegisterInvoice({ draft, number: invoiceNumber.trim(), date: invoiceDate, dueDate: invoiceDueDate, files: invoiceFiles });
      const savedInvoice = invoice?.data ?? invoice;
      if (draft.invoiceOnly) {
      toast.success('Compra a crédito registrada. Ya puedes verla en Créditos del proveedor y registrar el pago desde ahí, Pagos realizados o la recepción.', { id: invoiceToastId });
        closePaymentDialog();
        if (sendAccounting && draft.accountingPending) onSendAccounting(draft.receiptId);
        return;
      }
      setInvoiceId(String(savedInvoice?.id || ''));
      setInvoiceNumber(String(savedInvoice?.number || invoiceNumber.trim()));
      setPaymentLines((current) => current.map((line, index) => index === 0 ? { ...line, amount: Number(savedInvoice?.balance ?? savedInvoice?.total ?? draft.amount) } : line));
      setInvoiceFiles([]);
      setInvoiceValidationAttempted(false);
      toast.success('Factura y evidencia registradas. Ya puedes confirmar el pago.', { id: invoiceToastId });
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo registrar la factura.', { id: invoiceToastId });
    } finally {
      setInvoiceSaving(false);
    }
  });

  const handleSubmit = guard('handleSubmit', async () => {
    if (!draft) return;
    if (!canPay) return toast.error('Tu rol no permite registrar pagos a proveedores.');
    setPaymentValidationAttempted(true);
    const resolvedInvoiceId = invoiceId || draft.supplierInvoiceId;
    if (!resolvedInvoiceId) return toast.error('Registra primero la factura y su evidencia.');
    const effectiveLines = paymentLines
      .map((line) => ({ ...line, amount: Number(line.amount || 0), reference: String(line.reference || '').trim() }))
      .filter((line) => line.amount > 0);
    if (!effectiveLines.length) return toast.error('El monto debe ser mayor que cero.');
    if (effectiveLines.some((line) => requiresPaymentReference(line.method) && !line.reference)) {
      return toast.error('Ingresa la referencia para cada pago con tarjeta, transferencia o cheque.');
    }
    if (accountingConnectionEnabled && effectiveLines.some((line) => isBankPaymentMethod(line.method, true) && !line.bankAccountId)) {
      return toast.error('Selecciona el banco de cada pago con tarjeta, transferencia o cheque.');
    }
    if (files.length === 0) return toast.error('Adjunte al menos una evidencia del pago.');
    const paymentBaseAmount = Number(effectiveLines.reduce((sum, line) => sum + toBaseAmount(
      line.amount,
      line.currency,
      line.currency === baseCurrency ? 1 : line.exchangeRate,
    ), 0).toFixed(getCurrencyDecimalPlaces()));
    const draftBaseAmount = Number(toBaseAmount(Number(draft.amount || 0), draft.currency, Number(draft.exchangeRate || globalRate || 1)).toFixed(getCurrencyDecimalPlaces()));
    if (paymentBaseAmount > draftBaseAmount + 0.01) return toast.error('El monto convertido no puede superar el saldo pendiente.');
    if (paymentBaseAmount < draftBaseAmount - 0.01 && !partialPaymentEnabled) return toast.error('Activa "Pago parcial" para registrar solo una parte de la factura.');
    setSaving(true);
    const saveToastId = toast.loading('Registrando pago y generando la integración contable...');
    try {
      const payload = {
        supplierId: draft.supplierId,
        supplierInvoiceId: resolvedInvoiceId,
        date: new Date().toISOString(),
        amount: effectiveLines[0].amount,
        currency: effectiveLines[0].currency,
        exchangeRate: effectiveLines[0].exchangeRate,
        method: effectiveLines[0].method,
        bankAccountId: effectiveLines.length === 1 && isBankPaymentMethod(effectiveLines[0].method, true) ? effectiveLines[0].bankAccountId : undefined,
        reference: effectiveLines.length === 1 && requiresPaymentReference(effectiveLines[0].method) ? effectiveLines[0].reference : undefined,
        notes: notes.trim() || (draft.supplierOrderCode ? `Pago del pedido ${draft.supplierOrderCode}` : `Pago de la recepción ${draft.receiptNumber}`),
      };
      const payment = effectiveLines.length > 1
        ? await paymentsService.createMixed({
          ...payload,
          payments: effectiveLines.map((line) => ({
            method: line.method,
            amount: line.amount,
            currency: line.currency,
            exchangeRate: line.exchangeRate,
            bankAccountId: line.bankAccountId,
            reference: hasPaymentReferenceField(line.method) ? line.reference : undefined,
            notes: payload.notes,
          })),
        })
        : await paymentsService.create(payload);

      let evidenceError = '';
      try {
        const paymentId = String(payment.id || (payment as any)?.payments?.[0]?.id || '');
        await uploadReceiptPaymentEvidence(files, resolvedInvoiceId, paymentId, effectiveLines[0].reference || 'EFECTIVO');
      } catch (error: any) {
        evidenceError = error?.response?.data?.message || error?.message || 'no se pudieron adjuntar todas las evidencias';
      }

      toast.success(`Pago registrado${financeConnectionEnabled ? ' en Finanzas' : ''}${accountingConnectionEnabled ? ' y Contabilidad' : ''}.`, { id: saveToastId });
      if (evidenceError) toast.error(`El pago quedó registrado, pero ${evidenceError.toLowerCase()}`);
      onSaved();
      closePaymentDialog();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo registrar el pago.', { id: saveToastId });
    } finally {
      setSaving(false);
    }
  });

  const paymentBaseAmount = draft
    ? Number(paymentLines.reduce((sum, line) => sum + toBaseAmount(
      Number(line.amount || 0),
      line.currency,
      line.currency === baseCurrency ? 1 : line.exchangeRate,
    ), 0).toFixed(getCurrencyDecimalPlaces()))
    : 0;
  const draftBaseAmount = draft
    ? Number(toBaseAmount(Number(draft.amount || 0), draft.currency, Number(draft.exchangeRate || globalRate || 1)).toFixed(getCurrencyDecimalPlaces()))
    : 0;
  const paymentExceedsDraftBalance = paymentBaseAmount > draftBaseAmount + 0.01;
  const draftCurrency = draft ? getReceiptCurrencyMeta(draft.currency).code : baseCurrency;
  const draftRate = Number(draft?.exchangeRate || globalRate || 1);
  const paymentRemainingBase = Math.max(0, draftBaseAmount - paymentBaseAmount);
  const paymentRemainingInDraftCurrency = draft
    ? convertBetweenCurrencies(paymentRemainingBase, baseCurrency, draftCurrency, 1, draftRate)
    : 0;

  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open && !saving && !invoiceSaving) closePaymentDialog(); }}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1rem)] !max-w-3xl flex-col overflow-hidden rounded-3xl border-primary/20 bg-background p-0 shadow-2xl">
        <DialogHeader className="border-b border-border/60 bg-gradient-to-br from-primary/[0.12] via-background to-primary/[0.05] px-6 py-6 pr-12" data-tour="purchases-payment-title">
          <DialogTitle className="flex items-center gap-3 nh-module-title">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">{draft?.invoiceOnly ? <FileText className="size-5" /> : <CircleDollarSign className="size-5" />}</span>
            {draft?.invoiceOnly ? 'Agregar factura' : 'Registrar pago de la recepción'}
          </DialogTitle>
          <DialogDescription>{draft?.invoiceOnly ? 'El proveedor te entrega la mercancía a crédito: registra su factura para crear la cuenta por pagar y liquidarla después.' : 'El pago quedará guardado también en Pagos realizados y actualizará el saldo de la cuenta por pagar.'}</DialogDescription>
          <PurchaseViewTutorial view="payments" context="form" labelOverride={draft?.invoiceOnly ? 'Cómo registrar compra a crédito' : 'Cómo registrar pago'} targetPrefix="purchases-payment" />
        </DialogHeader>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
          {draft && (
            <div className="space-y-5 px-6 py-5" data-tour="purchases-payment-data">
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4" data-tour="purchases-payment-summary">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{draft.supplierOrderCode ? `Pedido ${draft.supplierOrderCode}` : `Recepción ${draft.receiptNumber}`} · {draft.supplierName || 'Proveedor'}</p>
                  <p className="mt-1 text-2xl font-black text-primary">Total a pagar: {formatReceiptAmount(draft.amount, draft.currency)}</p>
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Factura: {draft.invoiceNumber || 'Pendiente de registrar'}</p>
                </div>
                <Badge className="bg-primary/10 text-primary">Pendiente</Badge>
              </div>
            </div>
            {!invoiceId ? (
              <div className="space-y-4 rounded-2xl border border-primary/25 bg-primary/[0.03] p-4">
                <div>
                  <p className="text-xs font-black uppercase tracking-widest text-foreground">{draft.invoiceOnly ? 'Factura de compra a crédito' : 'Factura y cuenta por pagar'}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">{draft.invoiceOnly ? 'Registra el número y las fechas; la evidencia es opcional. El saldo quedará pendiente de pago.' : 'Registra la factura del proveedor aquí.'}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="receipt-invoice-number" required className="mb-1 text-[10px] font-black uppercase tracking-widest">Número de factura</Label>
                    <Input id="receipt-invoice-number" value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} disabled={invoiceSaving} required aria-invalid={invoiceValidationAttempted && !invoiceNumber.trim()} aria-describedby={invoiceValidationAttempted && !invoiceNumber.trim() ? 'receipt-invoice-number-error' : undefined} placeholder="Ej. A-001-000123" className="h-10 font-mono" />
                    {invoiceValidationAttempted && !invoiceNumber.trim() && <p id="receipt-invoice-number-error" role="alert" className="mt-1 text-[10px] text-destructive">Ingresa el número de factura del proveedor.</p>}
                  </div>
                  <div><p className="mb-1 text-[10px] font-black uppercase tracking-widest">Fecha factura</p><Input type="date" value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} disabled={invoiceSaving} className="h-10" /></div>
                  <div><p className="mb-1 text-[10px] font-black uppercase tracking-widest">Vencimiento</p><Input type="date" value={invoiceDueDate} onChange={(event) => setInvoiceDueDate(event.target.value)} disabled={invoiceSaving} className="h-10" /></div>
                  <div><p className="mb-1 text-[10px] font-black uppercase tracking-widest">Total factura · calculado ({getReceiptCurrencyMeta(draft.currency).symbol})</p><Input value={formatReceiptAmount(draft.amount, draft.currency)} readOnly aria-readonly="true" disabled={invoiceSaving} className="h-10 border-primary/30 bg-primary/5 font-black text-primary" /></div>
                </div>
                <div>
                  <Label htmlFor="receipt-invoice-evidence" className="mb-1 text-[10px] font-black uppercase tracking-widest">Evidencia de factura (opcional)</Label>
                  <Input id="receipt-invoice-evidence" type="file" multiple accept="application/pdf,image/*,.pdf" onChange={(event) => setInvoiceFiles(Array.from(event.target.files || []))} disabled={invoiceSaving} className="h-10 bg-background text-xs" />
                  <p className="mt-1 text-[10px] text-muted-foreground">Imagen original hasta 10 MB; se optimiza. PDF hasta 10 MB.</p>
                  {invoiceFiles.length > 0 && <p className="mt-1 flex items-center gap-1 truncate text-[10px] font-bold text-primary"><Paperclip className="size-3 shrink-0" />{invoiceFiles.map((file) => file.name).join(', ')}</p>}
                </div>
                {draft.invoiceOnly && accountingConnectionEnabled && (draft.accountingPending ? (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                    <Label htmlFor="receipt-invoice-accounting" className="min-w-0 cursor-pointer">
                      <span className="block text-xs font-black">Enviar a contabilizar ahora</span>
                      <span className="block text-[10px] font-medium text-muted-foreground">Al guardar verás el asiento y podrás cambiar las cuentas. Apagado, queda en espera.</span>
                    </Label>
                    <Switch id="receipt-invoice-accounting" checked={sendAccounting} onCheckedChange={setSendAccounting} disabled={invoiceSaving} />
                  </div>
                ) : (
                  <p className="rounded-xl border border-border bg-muted/30 p-3 text-[10px] text-muted-foreground">La recepción no tiene un asiento en espera de envío.</p>
                ))}
                <Button onClick={handleRegisterInvoice} disabled={!canRegisterInvoice || invoiceSaving} className="h-10 w-full rounded-xl font-black uppercase tracking-widest">{invoiceSaving ? 'Registrando factura...' : (draft.invoiceOnly ? 'Guardar factura' : 'Registrar factura y continuar')}</Button>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2 rounded-2xl border border-border/60 bg-muted/10 p-3">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Formas de pago</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">Activa Pago parcial para conservar saldo; el pago mixto queda agrupado en un mismo registro.</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                      <label className={cn('flex items-center gap-2 text-[10px] font-black uppercase tracking-widest', paymentExceedsDraftBalance ? 'cursor-not-allowed text-muted-foreground/50' : 'cursor-pointer text-muted-foreground')} title={paymentExceedsDraftBalance ? 'El monto no puede superar el saldo pendiente' : undefined}>
                        <Switch checked={partialPaymentEnabled} onCheckedChange={setPartialPaymentEnabled} disabled={saving || paymentExceedsDraftBalance} aria-label="Activar pago parcial" />
                        Pago parcial
                      </label>
                      <Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">Mixto permitido</Badge>
                    </div>
                  </div>
                  <div className="space-y-3">
                    {paymentLines.map((line, index) => (
                      <div key={`${index}-${line.method}`} className="rounded-xl border border-border/60 bg-background/70 p-3">
                        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,11rem)_minmax(9rem,11rem)_auto] sm:items-start">
                          <div>
                            <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Método</p>
                            <Select value={line.method} onValueChange={(method) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, method: method as PaymentMethod, bankAccountId: undefined, reference: '' } : item))} disabled={saving}>
                              <SelectTrigger className="h-10 w-full text-xs font-bold uppercase"><SelectValue /></SelectTrigger>
                              <SelectContent>{RECEIPT_PAYMENT_METHODS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
                            </Select>
                          </div>
                          <CurrencySelector className="[&_button]:h-10" value={line.currency} baseCurrency={baseCurrency} exchangeRate={globalRate} label="Moneda" rateDecimals={2} disabled={saving} onChange={(nextCurrency) => setPaymentLines((current) => current.map((item, itemIndex) => {
                            if (itemIndex !== index) return item;
                            const previousRate = item.currency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate);
                            const nextRate = paymentLineRate(nextCurrency);
                            return { ...item, amount: Number(convertBetweenCurrencies(Number(item.amount || 0), item.currency, nextCurrency, previousRate, nextRate).toFixed(getCurrencyDecimalPlaces())), currency: nextCurrency, exchangeRate: nextRate, bankAccountId: undefined };
                          }))} />
                          <div>
                            <Label htmlFor={`receipt-payment-amount-${index}`} required className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto ({getCurrencySymbol(line.currency)})</Label>
                            <Input id={`receipt-payment-amount-${index}`} type="text" inputMode="decimal" min="0" required aria-invalid={paymentValidationAttempted && !(Number(line.amount) > 0)} aria-describedby={paymentValidationAttempted && !(Number(line.amount) > 0) ? `receipt-payment-amount-${index}-error` : undefined} value={formatDecimalInput(line.amount) || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, amount: normalizeDecimalInput(event.target.value) } : item))} disabled={saving} className="h-10 font-black tabular-nums" currencyPrecision />
                            {paymentValidationAttempted && !(Number(line.amount) > 0) && <p id={`receipt-payment-amount-${index}-error`} role="alert" className="mt-1 text-[10px] text-destructive">Ingresa un monto mayor que cero para esta forma de pago.</p>}
                          </div>
                          <Button type="button" variant="ghost" size="icon" disabled={paymentLines.length === 1 || saving} onClick={() => setPaymentLines((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Eliminar forma de pago" className="size-10 shrink-0 text-muted-foreground hover:text-rose-500 sm:mt-[19px]"><Trash2 className="size-4" /></Button>
                          </div>
                        {draft && line.currency !== draftCurrency && <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente factura: {formatExplicitAmount(getPaymentLineDocumentAmount(line, draftCurrency, draftRate, baseCurrency, convertBetweenCurrencies), draftCurrency)}</p>}
                        {isBankPaymentMethod(line.method, true) && (accountingConnectionEnabled || financeConnectionEnabled) && <BankAccountSelect currency={line.currency} className="mt-2" value={line.bankAccountId} onChange={(bankAccountId) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, bankAccountId } : item))} label={accountingConnectionEnabled ? "Banco del pago" : "Banco opcional para el movimiento financiero"} required={accountingConnectionEnabled} invalid={paymentValidationAttempted && accountingConnectionEnabled && !line.bankAccountId} errorMessage="Selecciona el banco de este pago." />}
                        {hasPaymentReferenceField(line.method) && <div className="mt-2">
                          <Label htmlFor={`receipt-payment-reference-${index}`} required={requiresPaymentReference(line.method)} className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Referencia</Label>
                          <Input id={`receipt-payment-reference-${index}`} value={line.reference || ''} onChange={(event) => setPaymentLines((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} disabled={saving} placeholder="Transferencia, voucher, cheque..." required={requiresPaymentReference(line.method)} aria-invalid={paymentValidationAttempted && requiresPaymentReference(line.method) && !String(line.reference || '').trim()} aria-describedby={paymentValidationAttempted && requiresPaymentReference(line.method) && !String(line.reference || '').trim() ? `receipt-payment-reference-${index}-error` : undefined} className="h-10 font-mono" />
                          {paymentValidationAttempted && requiresPaymentReference(line.method) && !String(line.reference || '').trim() && <p id={`receipt-payment-reference-${index}-error`} role="alert" className="mt-1 text-[10px] text-destructive">Ingresa la referencia para este pago.</p>}
                        </div>}
                      </div>
                    ))}
                    <Button type="button" variant="outline" className="w-full border-dashed text-[10px] font-black uppercase tracking-widest" onClick={() => setPaymentLines((current) => [...current, { method: 'CARD', amount: 0, currency: displayCurrency === 'USD' ? 'USD' : 'NIO', exchangeRate: paymentLineRate(displayCurrency === 'USD' ? 'USD' : 'NIO') }])} disabled={saving}><Plus className="mr-2 size-4" /> Agregar pago mixto</Button>
                  </div>
                  <div className="mt-3 space-y-1 border-t border-border/50 pt-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    <div className="flex items-center justify-between"><span>Total aplicado (base)</span><span className="text-primary">{formatConvertedAmount(paymentLines.reduce((sum, line) => sum + toBaseAmount(Number(line.amount || 0), line.currency, line.currency === baseCurrency ? 1 : Number(line.exchangeRate || globalRate)), 0), baseCurrency)}</span></div>
                    {draft && <>
                      <div className="flex items-center justify-between"><span>Equivalente factura aplicado</span><span className="text-primary">{formatExplicitAmount(convertBetweenCurrencies(paymentBaseAmount, baseCurrency, draftCurrency, 1, draftRate), draftCurrency)}</span></div>
                      <div className="flex items-center justify-between text-xs">
                        <span className={paymentExceedsDraftBalance ? 'text-amber-700 dark:text-amber-300' : paymentRemainingBase > 0.01 ? 'text-amber-600' : 'text-muted-foreground'}>{paymentExceedsDraftBalance ? 'Exceso sobre el saldo pendiente' : paymentRemainingBase > 0.01 ? 'Saldo pendiente después del pago' : 'Saldo cubierto'}</span>
                        <span className={cn('font-black tabular-nums', paymentExceedsDraftBalance ? 'text-amber-700 dark:text-amber-300' : paymentRemainingBase > 0.01 ? 'text-amber-600' : 'text-emerald-600 dark:text-emerald-400')}>{formatConvertedAmount(paymentExceedsDraftBalance ? paymentBaseAmount - draftBaseAmount : paymentRemainingBase, baseCurrency)}</span>
                      </div>
                      {paymentExceedsDraftBalance && <p role="status" aria-live="polite" className="text-[10px] font-medium text-amber-700 dark:text-amber-300">Reduce el pago al saldo pendiente de {formatReceiptAmount(Number(draft.amount), draft.currency)} para poder confirmarlo.</p>}
                      <div className="flex items-center justify-between"><span>Equivalente restante en factura</span><span className="text-foreground">{formatExplicitAmount(paymentRemainingInDraftCurrency, draftCurrency)}</span></div>
                    </>}
                  </div>
                  <p className="mt-1 text-[10px] text-muted-foreground">Máximo: {formatReceiptAmount(Number(draft.amount), draft.currency)} · Efectivo no requiere referencia.</p>
                </div>
                <div className="sm:col-span-2">
                  <Label htmlFor="receipt-payment-evidence" required className="mb-1 text-[10px] font-black uppercase tracking-widest">Evidencias del pago</Label>
                  <Input id="receipt-payment-evidence" type="file" multiple required aria-invalid={paymentValidationAttempted && files.length === 0} aria-describedby={paymentValidationAttempted && files.length === 0 ? 'receipt-payment-evidence-error' : undefined} accept="application/pdf,image/*,.pdf,.doc,.docx,.xls,.xlsx" onChange={(event) => setFiles(Array.from(event.target.files || []))} disabled={saving} className="h-10 bg-background text-xs" />
                  {paymentValidationAttempted && files.length === 0 && <p id="receipt-payment-evidence-error" role="alert" className="mt-1 text-[10px] text-destructive">Adjunta al menos una evidencia antes de registrar el pago.</p>}
                  <p className="mt-1 text-[10px] text-muted-foreground">Imágenes originales hasta 10 MB; se optimizan. Documentos hasta 10 MB.</p>
                  {files.length > 0 && <p className="mt-1 flex items-center gap-1 truncate text-[10px] font-bold text-primary"><Paperclip className="size-3 shrink-0" />{files.map((file) => file.name).join(', ')}</p>}
                </div>
                <div className="sm:col-span-2"><p className="mb-1 text-[10px] font-black uppercase tracking-widest">Notas</p><Input value={notes} onChange={(event) => setNotes(event.target.value)} disabled={saving} placeholder="Observación del pago (opcional)" className="h-10" /></div>
              </div>
            )}
            </div>
          )}
        </div>
        <DialogFooter className="border-t border-border/60 bg-muted/[0.12] px-6 py-4" data-tour="purchases-payment-actions">
          <Button variant="outline" onClick={onClose} disabled={saving || invoiceSaving} className="rounded-xl font-black uppercase tracking-widest">Cancelar</Button>
          {invoiceId && !draft?.invoiceOnly && <Button onClick={handleSubmit} disabled={!canPay || saving || !draft} className="rounded-xl bg-primary font-black uppercase tracking-widest text-primary-foreground">{saving ? 'Registrando...' : 'Confirmar pago'}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RecepcionesCompraView({ data, summaryData, summaryLoading, summaryError, summarySearch, loading, onRefresh, supplierCatalog = [], warehouseCatalog = [], orderCatalog = [], productCatalog = [], productCategories = [], selectedBranchId = '', pagination, onSearchChange, purchaseAlert, targetId, onClearTargetId }: Props) {
  const guard = useSingleFlight();
  const { units: measureUnits } = useProductCatalogOptions();
  const itemAllowsFractions = (item: any) => unitAllowsFractions(item?.unit || productCatalog.find((product: any) => String(product.id) === String(item?.productId))?.unit, measureUnits);
  const { canPerform, user } = useAuth();
  const integrationPolicyQuery = usePurchasesIntegrationPolicy();
  const integrationPolicyReady = !integrationPolicyQuery.isFetching && !integrationPolicyQuery.isError && Boolean(integrationPolicyQuery.data);
  const accountingConnectionEnabled = integrationPolicyReady && integrationPolicyQuery.data?.accountingRequired === true;
  const financeConnectionEnabled = integrationPolicyReady && integrationPolicyQuery.data?.financeEnabled === true;
  const { baseCurrency, displayCurrency, displayCurrencyLabel, displayMode, convertDisplayAmount, formatConvertedAmount, toBaseAmount } = useCurrency();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'RECEIVED' | 'WITH_INCIDENTS' | 'PAID' | 'CANCELLED'>('ALL');
  const [pendingCancelIds, setPendingCancelIds] = useState<string[] | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  
  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailReceipt, setDetailReceipt] = useState<PurchaseReceipt | null>(null);
  // Se guarda el registro completo: la selección sobrevive a búsquedas y cambios de página.
  const [selection, setSelection] = useState<PurchaseReceipt[]>([]);
  const [linkingInvoice, setLinkingInvoice] = useState(false);
  const [payGroupId, setPayGroupId] = useState<string | null>(null);
  const [accountingReceiptId, setAccountingReceiptId] = useState<string | null>(null);
  const { payOnlyLinkedInvoices } = usePurchaseGeneralSettings();
  const { orderCodeOf } = usePurchaseReference();

  // Mantiene el panel de detalle sincronizado con la lista: si el documento cambia de estado, se actualiza sin cerrar el panel.

  useEffect(() => {

    if (!Array.isArray(data)) return;

    setDetailReceipt((current) => {

      if (!current) return current;

      const fresh = (data as any[]).find((row) => row?.id === (current as any).id);

      return fresh && fresh !== current ? ({ ...current, ...fresh } as typeof current) : current;

    });

  }, [data]);
  const [localDoc, setLocalDoc] = useState<Partial<PurchaseReceipt> | null>(null);
  const [receiptValidationAttempted, setReceiptValidationAttempted] = useState(false);
  const [warehouseValidationAttempted, setWarehouseValidationAttempted] = useState(false);
  const [inventoryCostOperations, setInventoryCostOperations] = useState<InventoryCostOperation[] | null>(null);
  const [paymentDraft, setPaymentDraft] = useState<ReceiptPaymentDraft | null>(null);
  const [creditDraft, setCreditDraft] = useState<{ receipt: PurchaseReceipt; invoice: any } | null>(null);
  const [creditReason, setCreditReason] = useState('');
  const [creditCreationAttempted, setCreditCreationAttempted] = useState(false);
  const [creditQuantities, setCreditQuantities] = useState<Record<string, number>>({});
  const [creditLoading, setCreditLoading] = useState(false);

  const openReceiptEditor = (id: string) => {
    setReceiptValidationAttempted(false);
    setWarehouseValidationAttempted(false);
    setEditingId(id);
  };

  const closeReceiptEditor = () => {
    setReceiptValidationAttempted(false);
    setWarehouseValidationAttempted(false);
    setEditingId(null);
  };

  useEffect(() => {
    if (!targetId || !data.some((receipt) => receipt.id === targetId)) return;
    setHighlightedAlertId(targetId);
    setReceiptValidationAttempted(false);
    setWarehouseValidationAttempted(false);
    setEditingId(targetId);
    onClearTargetId?.();
  }, [targetId, data, onClearTargetId]);

  useEffect(() => {
    setSuppliers(supplierCatalog);
    setOrders(orderCatalog);
    setWarehouses(warehouseCatalog);
    setProducts(productCatalog);
    setCategories(productCategories);
  }, [supplierCatalog, orderCatalog, warehouseCatalog, productCatalog, productCategories]);

  const availableProducts = products.length > 0 ? products : productCatalog;

  const [prevEdit, setPrevEdit] = useState({ editingId, data });
  if (editingId !== prevEdit.editingId || data !== prevEdit.data) {
    setPrevEdit({ editingId, data });
    if (editingId) {
      if (editingId === 'NEW') {
         setLocalDoc({
           supplierId: '',
           purchaseOrderId: '',
           date: new Date().toISOString(),
          status: 'PENDING' as any,
           items: [],
         });
       } else {
        const found = data.find(x => x.id === editingId);
        const cloned = found ? JSON.parse(JSON.stringify(found)) : null;
        setLocalDoc(cloned ? {
          ...cloned,
             items: (cloned.items || []).map((item: any) => ({
               ...item,
               currentStock: getReceiptCurrentStock(item, availableProducts, cloned.purchaseOrder?.warehouseId),
               commercialNoteSnapshot: getReceiptCommercialNote(item, availableProducts) || null,
             })),
        } : null);
       }
     } else {
       setLocalDoc(null);
      }
  }

  const filtered = data.filter(r => {
    if (statusFilter !== 'ALL' && getReceiptDisplayStatus(r) !== statusFilter) return false;
    return (r.number||'').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String((r.purchaseOrder as any)?.supplierOrderCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (r.supplier?.name||'').toLowerCase().includes(searchTerm.toLowerCase());
  });

  const colFilters = useColumnFilters();
  const activeReceiptInvoices = getActiveReceiptInvoices;
  const expectedReceiptPayment = (receipt: PurchaseReceipt) => {
    const orderTotal = Number(receipt.purchaseOrder?.total || 0);
    const invoiceTotal = activeReceiptInvoices(receipt).reduce((sum, invoice: any) => sum + Number(invoice.total || 0), 0);
    return orderTotal > 0 ? orderTotal : invoiceTotal || Number(receipt.total || 0);
  };
  const paidReceiptAmount = (receipt: PurchaseReceipt) =>
    activeReceiptInvoices(receipt).reduce((sum, invoice: any) => sum + Number(invoice.amountPaid || 0), 0);
  const receiptExpectedCurrency = (receipt: PurchaseReceipt) => receipt.purchaseOrder?.currency || receipt.currency;
  const receiptPaidCurrency = (receipt: PurchaseReceipt) => activeReceiptInvoices(receipt)[0]?.currency || receipt.currency;
  const receiptTotalDetails = (receipt: PurchaseReceipt) => {
    const receiptStatus = getReceiptDisplayStatus(receipt);
    const hasReceivedQuantity = (receipt.items || []).some((item) => Number(item.quantityReceived || 0) > 0);
    const hasFinalAmount = ['RECEIVED', 'WITH_INCIDENTS', 'PAID'].includes(receiptStatus) || hasReceivedQuantity;
    const linkedOrder = receipt.purchaseOrder;
    const expectedTotal = Number(linkedOrder?.total || 0);
    const finalTotal = Number(receipt.total || 0);
    const amount = hasFinalAmount
      ? (finalTotal > 0 ? finalTotal : expectedTotal)
      : (expectedTotal > 0 ? expectedTotal : finalTotal);
    return {
      amount,
      currency: hasFinalAmount ? (receipt.currency || linkedOrder?.currency) : (linkedOrder?.currency || receipt.currency),
      exchangeRate: hasFinalAmount ? (receipt.exchangeRate || linkedOrder?.exchangeRate) : (linkedOrder?.exchangeRate || receipt.exchangeRate),
    };
  };
  const buildReceiptPanel = (receipt: PurchaseReceipt): SalesDocumentPanelData => {
    const totals = receiptTotalDetails(receipt);
    const operationCurrency = normalizeReceiptCurrency(receipt.currency || receipt.purchaseOrder?.currency);
    return {
      id: receipt.id,
      number: receipt.number,
      title: 'Recepción de compra',
      customerName: receipt.supplier?.name || 'Proveedor sin nombre',
      hideCustomer: true,
      status: getReceiptDisplayStatus(receipt),
      sourceLabel: receipt.purchaseOrder?.number ? `Orden de compra ${receipt.purchaseOrder.number}` : undefined,
      totalLabel: formatConvertedAmount(totals.amount, totals.currency, totals.exchangeRate),
      sourceCurrency: totals.currency,
      sourceExchangeRate: totals.exchangeRate,
      summaryDetails: [
        { label: 'Moneda de operación', value: operationCurrency },
        { label: 'Moneda de visualización', value: displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel },
        { label: 'Líneas', value: String(receipt.items?.length || 0) },
        { label: 'Importe comprometido', value: formatConvertedAmount(expectedReceiptPayment(receipt), receiptExpectedCurrency(receipt), receipt.purchaseOrder?.exchangeRate || receipt.exchangeRate) },
        { label: 'Pagado', value: formatConvertedAmount(paidReceiptAmount(receipt), receiptPaidCurrency(receipt), activeReceiptInvoices(receipt)[0]?.exchangeRate || receipt.exchangeRate) },
      ],
      metadata: [
        { label: 'Proveedor', value: receipt.supplier?.name || 'No disponible' },
        { label: 'Fecha de recepción', value: receipt.date ? formatDateEs(receipt.date) : 'No disponible' },
        { label: 'Orden de compra', value: receipt.purchaseOrder?.number || 'No vinculada' },
      ],
      lines: (receipt.items || []).map((item) => {
        const ordered = Number(item.quantityOrdered || 0);
        const received = Number(item.quantityReceived || 0);
        const rejected = Number(item.quantityRejected || 0);
        const lineTotal = received * Number(item.unitPrice || 0);
        return {
          id: item.id,
          description: item.description || item.name || item.code || 'Artículo sin descripción',
          quantity: received,
          unitPriceLabel: formatConvertedAmount(Number(item.unitPrice || 0), receipt.currency || operationCurrency, receipt.exchangeRate || receipt.purchaseOrder?.exchangeRate),
          totalLabel: formatConvertedAmount(lineTotal, receipt.currency || operationCurrency, receipt.exchangeRate || receipt.purchaseOrder?.exchangeRate),
          secondaryLabel: `Ordenada: ${ordered} · Recibida: ${received} · Rechazada: ${rejected}${item.commercialNoteSnapshot ? ` · Nota: ${item.commercialNoteSnapshot}` : ''}`,
        };
      }),
      notes: receipt.notes,
    };
  };
  const filterGetters = {
    supplier: (row: PurchaseReceipt) => row.supplier?.name || '-',
    date: (row: PurchaseReceipt) => (row.date ? new Date(row.date).getTime() : null),
    total: (row: PurchaseReceipt) => Number(row.total || row.purchaseOrder?.total || 0),
    status: (row: PurchaseReceipt) => getReceiptDisplayStatus(row),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterFallbackQuery = useQuery({
    queryKey: ['purchases', 'receipts-kpi-filtered-rows', user?.tenantId, selectedBranchId, summarySearch],
    queryFn: ({ signal }) => fetchAllReportPages<PurchaseReceipt>(
      (filters) => purchaseReceiptsService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: summarySearch || undefined, branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterFallbackQuery.data || [] : [];
  const normalizedSummarySearch = String(summarySearch || '').trim().toLowerCase();
  const summarySearchRows = fallbackSummaryRows.filter((receipt) =>
    !normalizedSummarySearch
    || String(receipt.number || '').toLowerCase().includes(normalizedSummarySearch)
    || String((receipt.purchaseOrder as any)?.supplierOrderCode || '').toLowerCase().includes(normalizedSummarySearch)
    || String(receipt.supplier?.name || '').toLowerCase().includes(normalizedSummarySearch),
  );
  const summaryRowsWithoutStatusFilter = colFilters.applyTo(summarySearchRows, filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((receipt) => statusFilter === 'ALL' || getReceiptDisplayStatus(receipt) === statusFilter), filterGetters);
  const resolvedSummaryRows = hasColumnValueFilters ? columnFilterFallbackQuery.data : summaryData;
  const isSummaryLoading = hasColumnValueFilters
    ? columnFilterFallbackQuery.isPending || columnFilterFallbackQuery.isFetching
    : summaryLoading;
  const isSummaryError = hasColumnValueFilters ? columnFilterFallbackQuery.isError : summaryError;
  const summaryReady = resolvedSummaryRows !== undefined && !isSummaryError;

  const handleExportListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page', exportFilter?: string) => {
    const exportToastId = toast.loading('Generando reporte de recepciones...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<PurchaseReceipt>((page, pageSize) => purchaseReceiptsService.getAll({
          page,
          pageSize,
          report: true,
          export: true,
          light: true,
          search: searchTerm.trim() || undefined,
          branchId: selectedBranchId || undefined,
        }))
        : data;
      const exportFiltered = allRows.filter((receipt) => {
        if (exportFilter === 'paid' && getReceiptDisplayStatus(receipt) !== 'PAID') return false;
        if (statusFilter !== 'ALL' && getReceiptDisplayStatus(receipt) !== statusFilter) return false;
        const search = searchTerm.toLowerCase();
        return (receipt.number || '').toLowerCase().includes(search)
          || String((receipt.purchaseOrder as any)?.supplierOrderCode || '').toLowerCase().includes(search)
          || (receipt.supplier?.name || '').toLowerCase().includes(search);
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      const totalBase = exportRows.reduce((sum, receipt) => {
        const details = receiptTotalDetails(receipt);
        return sum + toBaseAmount(details.amount, details.currency, details.exchangeRate);
      }, 0);
      await generatePurchaseListPDF({
        title: 'Recepciones de compra',
        rows: exportRows,
        subtitle: [`Búsqueda: ${searchTerm || 'Todas'}`, `Estado: ${statusFilter}`, selectedBranchId ? `Sucursal: ${selectedBranchId}` : '', exportFilter === 'paid' ? 'Solo pagadas' : ''].filter(Boolean).join(' · '),
        summary: { label: 'Total general', value: formatConvertedAmount(totalBase, baseCurrency, 1), columnIndex: payOnlyLinkedInvoices ? 5 : 4 },
        summaryPlacement: 'footer',
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.purchase-receipt',
        columns: [
          { label: 'N° Recepción', width: 16, value: (row) => row.number },
          ...(payOnlyLinkedInvoices ? [{ label: 'N° Pedido', width: 12, value: (row: any) => row.purchaseOrder?.supplierOrderCode || '—' }] : []),
          { label: 'Proveedor', width: 22, value: (row) => row.supplier?.name || 'Sin proveedor' },
          { label: 'Fecha', width: 12, value: (row) => row.date ? formatDateEs(row.date) : '—' },
          { label: 'Comprometido', width: 17, align: 'right', value: (row) => formatConvertedAmount(expectedReceiptPayment(row), receiptExpectedCurrency(row), row.purchaseOrder?.exchangeRate || row.exchangeRate) },
          { label: 'Pagado', width: 17, align: 'right', value: (row) => formatConvertedAmount(paidReceiptAmount(row), receiptPaidCurrency(row), activeReceiptInvoices(row)[0]?.exchangeRate || row.exchangeRate) },
          { label: 'Estado', width: 16, align: 'center', value: (row) => statusOpts.find((option) => option.value === getReceiptDisplayStatus(row))?.label || row.status || '—' },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el reporte', { id: exportToastId });
    }
  };

  const handleExportExcel = async () => {
    try {
      const allRows = await fetchAllPaginatedRows<PurchaseReceipt>((page, pageSize) => purchaseReceiptsService.getAll({
        page, pageSize, report: true, export: true, light: true,
        search: searchTerm.trim() || undefined,
        branchId: selectedBranchId || undefined,
      }));
      const exportFiltered = allRows.filter((receipt) => {
        if (statusFilter !== 'ALL' && getReceiptDisplayStatus(receipt) !== statusFilter) return false;
        const search = searchTerm.toLowerCase();
        return (receipt.number || '').toLowerCase().includes(search)
          || String((receipt.purchaseOrder as any)?.supplierOrderCode || '').toLowerCase().includes(search)
          || (receipt.supplier?.name || '').toLowerCase().includes(search);
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      createReportWorkbook({
        fileName: 'recepciones_compra.xlsx',
        sheets: [{ name: 'Recepciones', rows: exportRows.map(row => {
          const expectedCurrency = receiptExpectedCurrency(row) || baseCurrency;
          const paidCurrency = receiptPaidCurrency(row) || baseCurrency;
          const paidRate = activeReceiptInvoices(row)[0]?.exchangeRate || row.exchangeRate;
          return {
            Numero: row.number || '—',
            ...(payOnlyLinkedInvoices ? { Pedido: (row.purchaseOrder as any)?.supplierOrderCode || '—' } : {}),
            Proveedor: row.supplier?.name || 'Sin proveedor',
            Fecha: row.date || '—',
            Comprometido: convertDisplayAmount(expectedReceiptPayment(row), expectedCurrency, row.purchaseOrder?.exchangeRate || row.exchangeRate),
            Pagado: convertDisplayAmount(paidReceiptAmount(row), paidCurrency, paidRate),
            'Moneda comprometido': displayMode === 'ORIGINAL' ? expectedCurrency : displayCurrency,
            'Moneda pagado': displayMode === 'ORIGINAL' ? paidCurrency : displayCurrency,
            Estado: getReceiptDisplayStatus(row),
          };
        }) }],
        filters: { Búsqueda: searchTerm || 'Todas', Estado: statusFilter, Sucursal: selectedBranchId || 'Todas', Moneda: displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel },
      });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el Excel de recepciones');
    }
  };

  const receiptPdfParams = (receipt: PurchaseReceipt, format: PdfDownloadFormat) => {
    const receiptTotals = calculateReceiptTotalsForForm(receipt.items || []);
    const operationCurrency = normalizeReceiptCurrency(receipt.currency || receipt.purchaseOrder?.currency);
    const operationExchangeRate = receipt.exchangeRate || receipt.purchaseOrder?.exchangeRate;
    const totalDetails = receiptTotalDetails(receipt);
    const expectedCurrency = normalizeReceiptCurrency(receiptExpectedCurrency(receipt));
    const paidInvoice = activeReceiptInvoices(receipt)[0];
    const paidCurrency = normalizeReceiptCurrency(paidInvoice?.currency || receipt.currency);
    const displayCurrencyDescription = displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel;

    return {
      tenantName: user?.tenantName || '',
      tenantLogo: user?.sessionBranding?.logo || null,
      format,
      targetKey: 'compras.purchase-receipt',
      document: {
        title: 'Recepción de compra',
        number: receipt.number,
        date: receipt.date ? formatDateEs(receipt.date) : undefined,
        status: statusOpts.find((option) => option.value === getReceiptDisplayStatus(receipt))?.label || receipt.status,
        supplier: receipt.supplier?.name || 'Sin proveedor',
        fields: [
          { label: 'Orden de compra', value: receipt.purchaseOrder?.number || 'No vinculada' },
          { label: 'Moneda de operación', value: operationCurrency },
          { label: 'Moneda de visualización', value: displayCurrencyDescription },
          { label: displayMode === 'ORIGINAL' ? `Importe comprometido (${expectedCurrency})` : 'Importe comprometido', value: formatConvertedAmount(expectedReceiptPayment(receipt), expectedCurrency, receipt.purchaseOrder?.exchangeRate || receipt.exchangeRate) },
          { label: displayMode === 'ORIGINAL' ? `Pagado (${paidCurrency})` : 'Pagado', value: formatConvertedAmount(paidReceiptAmount(receipt), paidCurrency, paidInvoice?.exchangeRate || receipt.exchangeRate) },
        ],
        lines: (receipt.items || []).map((item) => ({
          description: item.description || item.name || item.code || 'Artículo sin descripción',
          code: item.code,
          productCode: (item as any).productCode,
          variantId: (item as any).variantId,
          variantSku: (item as any).variantSku,
          variantName: (item as any).variantName,
          variantAttributes: (item as any).variantAttributes,
          variant: (item as any).variant,
          quantity: Number(item.quantityReceived || 0),
          unitPrice: formatConvertedAmount(Number(item.unitPrice || 0), operationCurrency, operationExchangeRate),
          total: formatConvertedAmount(Number(item.quantityReceived || 0) * Number(item.unitPrice || 0), operationCurrency, operationExchangeRate),
          secondary: `Ordenada: ${Number(item.quantityOrdered || 0)} · Rechazada: ${Number(item.quantityRejected || 0)}${item.commercialNoteSnapshot ? ` · Nota: ${item.commercialNoteSnapshot}` : ''}`,
        })),
        totals: [
          { label: 'Subtotal', value: formatConvertedAmount(Number(receipt.subtotal ?? receiptTotals.subtotal), operationCurrency, operationExchangeRate) },
          { label: 'Impuestos', value: formatConvertedAmount(Number(receipt.taxAmount ?? receiptTotals.taxAmount), operationCurrency, operationExchangeRate) },
          { label: 'Retención', value: formatConvertedAmount(Number(receipt.withholdingTotal ?? receiptTotals.withholdingTotal), operationCurrency, operationExchangeRate) },
        ],
        total: formatConvertedAmount(totalDetails.amount, totalDetails.currency, totalDetails.exchangeRate),
        totalLabel: 'Total recibido',
        notes: receipt.notes,
      },
    };
  };

  const handleDownloadReceiptPdf = async (receipt: PurchaseReceipt, format: PdfDownloadFormat) => {
    const exportToastId = toast.loading('Preparando vista previa de la recepción...');
    try {
      await previewPurchaseRecordPDF(receiptPdfParams(receipt, format));
      toast.success('Vista previa abierta en el navegador', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo abrir la vista previa del PDF', { id: exportToastId });
    }
  };

  const canLinkInvoices = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
  const canCancelReceipts = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancel');
  // Marcar sirve para dos cosas que no se mezclan: vincular factura (recibidas sin factura) o cancelar (pendientes).
  const selectionKind = (receipt: any): 'link' | 'cancel' | null => {
    const status = getReceiptDisplayStatus(receipt);
    if (status === 'PENDING') return canCancelReceipts ? 'cancel' : null;
    if (!canLinkInvoices || !['RECEIVED', 'WITH_INCIDENTS'].includes(status)) return null;
    const hasInvoice = (receipt.supplierInvoices || []).some((invoice: any) => String(invoice.status || '').toUpperCase() !== 'CANCELLED');
    const pendingInventory = (receipt.items || []).some((item: any) => item.stockApplies !== false && Number(item.quantityReceived || 0) > Number(item.inventoryProcessedQuantity || 0));
    return hasInvoice || pendingInventory ? null : 'link';
  };
  const fitsSelection = (receipt: any, current: any[]) => {
    const kind = selectionKind(receipt);
    if (!kind) return false;
    const first = current[0];
    if (!first) return true;
    if (kind !== selectionKind(first)) return false;
    return kind === 'cancel' || (receipt.supplierId === first.supplierId && normalizeReceiptCurrency(receipt.currency) === normalizeReceiptCurrency(first.currency));
  };
  const selectedKind = selection.length ? selectionKind(selection[0]) : null;
  const handleSelectionChange = (ids: (string | number)[]) => {
    setSelection((current) => {
      const wanted = new Set(ids.map(String));
      const next = current.filter((receipt) => wanted.has(String(receipt.id)));
      for (const receipt of filteredData) {
        if (wanted.has(String(receipt.id)) && !next.some((item) => item.id === receipt.id) && fitsSelection(receipt, next)) next.push(receipt);
      }
      return next;
    });
  };

  const distinctSuppliers = [...new Map(filtered.map((r) => [r.supplier?.name || '-', r.supplier?.name || '-'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((r) => (r.supplier?.name || '-') === label).length }));
  const statusOptionsForFilter = statusOpts.map((o) => ({ value: o.value, label: o.label, count: filtered.filter((r) => getReceiptDisplayStatus(r) === o.value).length }));

  const columns: ColumnDef<PurchaseReceipt>[] = [
    { key: 'number',    header: 'N° Recepción',    width: '120px',
      render: (val, row) => {
        const invoice = (row.supplierInvoices || []).find((item: any) => String(item.status || '').toUpperCase() !== 'CANCELLED') as any;
        return <div className="flex min-w-0 flex-col">
          <span className="font-black font-mono text-primary text-xs">{val}</span>
          {invoice?.number && <span className="break-words text-[10px] text-muted-foreground">Fact. {invoice.number}{invoice.groupId ? ' · compartida' : ''}</span>}
        </div>;
      } },
    ...(payOnlyLinkedInvoices ? [{ key: 'supplierOrderCode', header: 'N° Pedido', width: '120px',
      render: (_v: any, row: any) => <span className="break-words font-mono text-xs font-bold">{row.purchaseOrder?.supplierOrderCode || '-'}</span> }] as ColumnDef<PurchaseReceipt>[] : []),
    { key: 'supplier',  header: 'Proveedor',   width: '200px',
      headerExtra: <ColumnFilterMenu label="Proveedor" options={distinctSuppliers} selected={colFilters.state.supplier?.values || []} onSelect={(values) => colFilters.setValues('supplier', values)} sort={colFilters.state.supplier?.sort || null} onSort={(sort) => colFilters.setSort('supplier', sort)} />,
      render: (_v, row) => <span className="font-bold text-sm">{row.supplier?.name||'-'}</span> },
    { key: 'date',      header: 'Fecha',       width: '110px',
      headerExtra: <ColumnFilterMenu label="Fecha" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'M�s recientes' }, { value: 'asc', label: 'M�s antiguas' }]} />,
      render: (val) => <span className="text-xs text-muted-foreground">{val ? formatDateEs(val) : '-'}</span> },
    { key: 'total',     header: 'Total recepción', width: '145px',
      headerExtra: <ColumnFilterMenu label="Total" sort={colFilters.state.total?.sort || null} onSort={(sort) => colFilters.setSort('total', sort)} />,
      render: (_value, row) => {
        const receiptStatus = getReceiptDisplayStatus(row);
        const hasReceivedQuantity = (row.items || []).some((item) => Number(item.quantityReceived || 0) > 0);
        const hasFinalAmount = ['RECEIVED', 'WITH_INCIDENTS', 'PAID'].includes(receiptStatus) || hasReceivedQuantity;
        const linkedOrder = row.purchaseOrder;
        const expectedTotal = Number(linkedOrder?.total || 0);
        const finalTotal = Number(row.total || 0);
        const amount = hasFinalAmount
          ? (finalTotal > 0 ? finalTotal : expectedTotal)
          : (expectedTotal > 0 ? expectedTotal : finalTotal);
        const sourceCurrency = hasFinalAmount
          ? (row.currency || linkedOrder?.currency)
          : (linkedOrder?.currency || row.currency);
        const sourceExchangeRate = hasFinalAmount
          ? (row.exchangeRate || linkedOrder?.exchangeRate)
          : (linkedOrder?.exchangeRate || row.exchangeRate);

        return (
          <div className="flex flex-col items-start gap-0.5">
            <span className="text-sm font-black tabular-nums text-foreground">
              {formatConvertedAmount(amount, sourceCurrency, sourceExchangeRate)}
            </span>
            <span className="text-[10px] font-bold text-muted-foreground">
              {hasFinalAmount ? 'Total final' : 'Total esperado'}
            </span>
          </div>
        );
      } },
    { key: 'expectedPayment', header: 'Importe comprometido', width: '155px',
      render: (_value, row) => (
        <div className="flex flex-col items-start gap-0.5">
          <span className="text-sm font-black tabular-nums text-amber-600 dark:text-amber-400">
            {formatConvertedAmount(expectedReceiptPayment(row), receiptExpectedCurrency(row), row.purchaseOrder?.exchangeRate || row.exchangeRate)}
          </span>
          <span className="text-[10px] font-bold text-muted-foreground">Orden original</span>
        </div>
      ) },
    { key: 'paidAmount', header: 'Pagado', width: '135px',
      render: (_value, row) => (
        <div className="flex flex-col items-start gap-0.5">
          <span className="text-sm font-black tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatConvertedAmount(paidReceiptAmount(row), receiptPaidCurrency(row), activeReceiptInvoices(row)[0]?.exchangeRate || row.exchangeRate)}
          </span>
          <span className="text-[10px] font-bold text-muted-foreground">Pagos registrados</span>
        </div>
      ) },
    { key: 'items',     header: 'Ítems',       width: '140px',
      render: (_v, row) => {
        const items = row.items || [];
        const total = items.length;
        const rechazados = items.filter(i => Number(i.quantityRejected||0) > 0);
        const faltantes = items.filter(i => Number(i.quantityRejected || 0) <= 0 && Number(i.quantityReceived) < Number(i.quantityOrdered));
        return <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-black tabular-nums">{total} art.</span>
          {faltantes.length > 0 && <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-black text-amber-500">{faltantes.length} falt.</span>}
          {rechazados.length > 0 && <span className="rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-black text-amber-600 dark:text-amber-400">{rechazados.length} no acept.</span>}
        </div>;
      } },
    { key: 'status',    header: 'Estado',      width: '180px',
      headerExtra: <ColumnFilterMenu label="Estado" options={statusOptionsForFilter} selected={colFilters.state.status?.values || []} onSelect={(values) => colFilters.setValues('status', values)} sort={colFilters.state.status?.sort || null} onSort={(sort) => colFilters.setSort('status', sort)} />,
      render: (_val, row) => {
        const displayStatus = getReceiptDisplayStatus(row);
        const receiptStatus = statusOpts.find((option) => option.value === displayStatus);
        const paymentStatus = getReceiptPaymentStatus(row);
        const paymentStatusLabel = paymentStatus === 'CREDIT' ? 'Crédito' : paymentStatus === 'PARTIAL' ? 'Pago parcial' : paymentStatus === 'OVERDUE' ? 'Vencida' : '';
        const paymentStatusClass = paymentStatus === 'OVERDUE' ? 'bg-destructive/10 text-destructive' : paymentStatus === 'PARTIAL' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'bg-primary/10 text-primary';
        return (
          <div className="flex min-w-0 flex-col items-center gap-1">
            {paymentStatusLabel && <Badge variant="outline" className={cn('max-w-full whitespace-normal break-words border-none px-2 py-0.5 text-center text-[9px] font-black uppercase leading-tight', paymentStatusClass)}>{paymentStatusLabel}</Badge>}
            {row.accountingPending && <Badge title="Aprobada y recibida; su asiento aún no se ha contabilizado" variant="outline" className="max-w-full whitespace-normal break-words border-none bg-amber-500/10 px-2 py-1 text-center text-[9px] font-black uppercase leading-tight text-amber-700 dark:text-amber-300">Por contabilizar</Badge>}
            {paymentStatus !== 'CREDIT' && !(row.accountingPending && displayStatus === 'RECEIVED') && <Badge title={receiptStatus?.label || displayStatus} variant="outline" className={cn('max-w-full whitespace-normal break-words border-none px-2 py-1 text-center text-[9px] font-black uppercase leading-tight', receiptStatus?.color || 'bg-muted/20 text-muted-foreground')}>{receiptStatus?.label || displayStatus}</Badge>}
          </div>
        );
      } },
  ];

  const handleUpdate = async (id: string | number, updates: Partial<PurchaseReceipt>) => {
    let updateToastId: string | number | undefined;
    try {
      const currentReceipt = data.find((x) => x.id === id);
      const previousStatus = String(currentReceipt?.status || '').toUpperCase();
      const requestedStatus = String(updates.status || currentReceipt?.status || '').toUpperCase();
      const requiresReceive = !STATUS_OPTIONS_RECEIVING.includes(previousStatus) && STATUS_OPTIONS_RECEIVING.includes(requestedStatus);
      if (requiresReceive) {
        const missingWarehouseItems = getItemsMissingWarehouse(currentReceipt?.items || [], true);
        if (missingWarehouseItems.length > 0) {
          const labels = getWarehouseWarningLabels(currentReceipt?.items || []);
          toast.error(`Selecciona una bodega para cada producto recibido: ${labels.join(', ')}`);
          return;
        }
      }
      updateToastId = toast.loading('Actualizando recepción y sincronizando inventario...');
      const updateResponse = await purchaseReceiptsService.update(id as string, requiresReceive ? { ...updates, deferApproval: true } as any : updates);
      const inventoryResponse = requiresReceive && canPerform('PURCHASES_RECEIPTS', 'receive')
        ? await purchaseReceiptsService.approve(id as string)
        : updateResponse;
      const operations = getInventoryCostOperations(inventoryResponse);
      if (operations.length > 0) setInventoryCostOperations(operations);
      toast.success('Recepción actualizada', updateToastId ? { id: updateToastId } : undefined);
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    }
    catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar', updateToastId ? { id: updateToastId } : undefined); throw new Error('Update failed'); }
  };

  const handleReceiveReceipt = guard('handleReceiveReceipt', async (receiptId: string) => {
    if (!canPerform('PURCHASES_RECEIPTS', 'read') || !canPerform('PURCHASES_RECEIPTS', 'receive')) return;
    const receiveToastId = toast.loading('Procesando recepción e inventario...');
    try {
      const response = await purchaseReceiptsService.approve(receiptId);
      const operations = getInventoryCostOperations(response);
      if (operations.length > 0) setInventoryCostOperations(operations);
      toast.success('Recepción procesada', { id: receiveToastId });
      closeReceiptEditor();
      setDetailReceipt(null);
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo procesar la recepción', { id: receiveToastId });
    }
  });

  const handleCancelConfirm = guard('handleCancelConfirm', async () => {
    if (!pendingCancelIds?.length || !canPerform('PURCHASES_RECEIPTS', 'read') || !canPerform('PURCHASES_RECEIPTS', 'cancel')) return;
    if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
    const ids = pendingCancelIds;
    setCancelLoading(true);
    const cancelToastId = toast.loading(ids.length === 1 ? 'Cancelando recepción...' : `Cancelando ${ids.length} recepciones...`);
    try {
      let cancelled = 0;
      let failed = 0;
      let firstFailure: unknown;
      for (const id of ids) {
        try { await purchaseReceiptsService.cancel(id, cancelReason.trim()); cancelled += 1; }
        catch (error: unknown) { failed += 1; firstFailure ??= error; }
      }
      if (failed > 0) {
        const summary = `${cancelled} recepción${cancelled === 1 ? '' : 'es'} cancelada${cancelled === 1 ? '' : 's'}; ${failed} no se pudieron cancelar.`;
        if (classifyApiError(firstFailure) === 'TECHNICAL') {
          toast.apiFailure(firstFailure, 'No se pudieron cancelar algunas recepciones.', {
            id: cancelToastId,
            description: summary,
          });
        } else {
          const reason = firstFailure
            ? getApiErrorMessage(firstFailure, 'Revisa el estado y los permisos de las recepciones pendientes.')
            : 'Revisa el estado y los permisos de las recepciones pendientes.';
          toast.warning(`${summary} Motivo: ${reason}`, { id: cancelToastId });
        }
      }
      else toast.success(`${cancelled} recepción${cancelled === 1 ? '' : 'es'} cancelada${cancelled === 1 ? '' : 's'}.`, { id: cancelToastId });
      if (ids.some((id) => id === editingId)) closeReceiptEditor();
      setSelection([]);
      setPendingCancelIds(null);
      setCancelReason('');
      setCancelReasonAttempted(false);
      onRefresh();
    } finally {
      setCancelLoading(false);
    }
  });

  const openPaymentModal = (receipt: any, invoice?: any, invoiceOnly = false) => {
    const canRegisterInvoice = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
    const canPay = canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay');
    if (invoiceOnly ? !canRegisterInvoice : !canPay) {
      toast.error(invoiceOnly ? 'Tu rol no permite registrar facturas de proveedor.' : 'Tu rol no permite registrar pagos a proveedores.');
      return;
    }
    const receiptStatus = getReceiptDisplayStatus(receipt);
    if (!['RECEIVED', 'WITH_INCIDENTS'].includes(receiptStatus)) {
      toast.error('El pago solo se puede registrar cuando la recepción está recibida o recibida con incidencias.');
      return;
    }
    if (invoice?.groupId) {
      setPayGroupId(String(invoice.groupId));
      return;
    }
    const receiptTotals = calculateReceiptTotalsForForm(receipt.items || []);
    const calculatedTotal = Math.max(0, Number((receiptTotals.subtotal + receiptTotals.taxAmount - receiptTotals.withholdingTotal).toFixed(getCurrencyDecimalPlaces())));
    const balance = invoice?.id ? Number(invoice.balance || 0) : calculatedTotal;
    if (invoice?.id && balance <= 0) {
      toast.error('Esta recepción no tiene una cuenta por pagar con saldo pendiente.');
      return;
    }
    if (!invoice?.id && balance <= 0) {
      toast.error('Esta recepción no tiene un total recibido válido para registrar la factura.');
      return;
    }
    setPaymentDraft({
      receiptId: String(receipt.id),
      receiptNumber: String(receipt.number || ''),
      supplierOrderCode: orderCodeOf((receipt.purchaseOrder as any)?.supplierOrderCode),
      supplierName: String(receipt.supplier?.name || ''),
      supplierId: String(receipt.supplierId || ''),
      supplierInvoiceId: invoice?.id ? String(invoice.id) : '',
      invoiceNumber: String(invoice?.number || ''),
      invoiceDate: invoice?.date ? new Date(invoice.date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
      invoiceDueDate: invoice?.dueDate ? new Date(invoice.dueDate).toISOString().slice(0, 10) : new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      amount: balance,
      currency: normalizeReceiptCurrency(invoice?.currency || receipt.currency),
      exchangeRate: Number(invoice?.exchangeRate || receipt.exchangeRate || 1),
      reference: '',
      notes: orderCodeOf((receipt.purchaseOrder as any)?.supplierOrderCode) ? `Pago del pedido ${(receipt.purchaseOrder as any).supplierOrderCode}` : `Pago de la recepción ${receipt.number || ''}`,
      invoiceOnly,
      accountingPending: Boolean(receipt.accountingPending),
    });
  };

  const openReceiptCredit = (receipt: PurchaseReceipt, invoice: any) => {
    const receiptStatus = getReceiptDisplayStatus(receipt);
    if (!['RECEIVED', 'WITH_INCIDENTS'].includes(receiptStatus)) {
      toast.error('La recepción debe estar recibida antes de crear una nota de crédito por devolución.');
      return;
    }
    if (!invoice?.id || String(invoice.status || '').toUpperCase() === 'CANCELLED') {
      toast.error('La recepción no tiene una factura de proveedor válida para crear la nota de crédito.');
      return;
    }
    setCreditDraft({ receipt, invoice });
    setCreditReason('');
    setCreditCreationAttempted(false);
    setCreditQuantities(Object.fromEntries((receipt.items || []).map((item: any) => [item.id, 0])));
  };

  const handleCreateCreditFromReceipt = guard('handleCreateCreditFromReceipt', async () => {
    if (!creditDraft || !canPerform('PURCHASES_RECEIPTS', 'read') || !canPerform('PURCHASES_RETURNS', 'create')) return;
    setCreditCreationAttempted(true);
    const items = Object.entries(creditQuantities)
      .map(([receiptItemId, quantity]) => ({ receiptItemId, quantity: Math.trunc(Number(quantity || 0)) }))
      .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);
    if (!creditReason.trim()) {
      toast.error('Indica el motivo de la devolución o ajuste.');
      return;
    }
    if (items.length === 0) {
      toast.error('Selecciona al menos un artículo y una cantidad para devolver o ajustar.');
      return;
    }
    setCreditLoading(true);
    const createToastId = toast.loading('Creando nota de crédito por devolución...');
    try {
      await purchaseReceiptsService.createCredit(creditDraft.receipt.id, {
        date: new Date().toISOString(),
        reason: creditReason.trim(),
        items,
      });
      toast.success('Nota de crédito creada como borrador', { id: createToastId });
      setCreditDraft(null);
      setCreditReason('');
      setCreditCreationAttempted(false);
      setCreditQuantities({});
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo crear el crédito', { id: createToastId });
    } finally {
      setCreditLoading(false);
    }
  });

  const handleSaveDoc = guard('handleSaveDoc', async () => {
    const canEdit = editingId === 'NEW'
      ? canPerform('PURCHASES_RECEIPTS', 'create')
      : canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'edit');
    const canReceive = canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'receive');
    if (!canEdit && !canReceive) return;
    setReceiptValidationAttempted(true);
    if (!localDoc?.supplierId) return toast.error('Debe seleccionar un proveedor');
    if (!localDoc?.purchaseOrderId) return toast.error('Debe seleccionar una orden de compra');
    const linkedOrderForSave = orders.find((order) => String(order.id) === String(localDoc.purchaseOrderId));
    const receiptCurrency = normalizeReceiptCurrency(localDoc.currency || linkedOrderForSave?.currency);
    const receiptExchangeRate = Number(localDoc.exchangeRate || linkedOrderForSave?.exchangeRate || 1);
    const itemsToSave = normalizeReceiptItemsForForm((localDoc.items || []).map((item: any) => ({
      ...item,
      commercialNoteSnapshot: getReceiptCommercialNote(item, availableProducts) || null,
    })));
    const autoComputedStatus = calcStatus(itemsToSave);
    const financialTotals = calculateReceiptTotalsForForm(itemsToSave);
    const documentToSave = {
      ...localDoc,
      currency: receiptCurrency as any,
      exchangeRate: receiptExchangeRate,
      items: itemsToSave,
      status: autoComputedStatus as any,
      ...financialTotals,
      total: roundReceiptMoney(financialTotals.subtotal + financialTotals.taxAmount - financialTotals.withholdingTotal),
    };
    const isReceiving = STATUS_OPTIONS_RECEIVING.includes(autoComputedStatus);
    const previousStatus = editingId !== 'NEW'
      ? String(data.find((receipt) => receipt.id === editingId)?.status || '').toUpperCase()
      : '';
    const existingReceipt = editingId !== 'NEW' ? data.find((receipt) => receipt.id === editingId) : undefined;
    const existingReceived = STATUS_OPTIONS_RECEIVING.includes(String(existingReceipt?.status || '').toUpperCase());
    const quantitiesChanged = Boolean(existingReceipt && itemsToSave.some((item: any) => {
      const oldItem = (existingReceipt.items || []).find((candidate: any) => String(candidate.id) === String(item.id));
      return oldItem && (
        Number(oldItem.quantityReceived || 0) !== Number(item.quantityReceived || 0)
        || Number(oldItem.quantityRejected || 0) !== Number(item.quantityRejected || 0)
      );
    }));
    const requiresReceive = (isReceiving && (editingId === 'NEW' || !STATUS_OPTIONS_RECEIVING.includes(previousStatus)))
      || (existingReceived && quantitiesChanged);
    if (isReceiving) {
      const missingWarehouseItems = getItemsMissingWarehouse(itemsToSave, true);
      setWarehouseValidationAttempted(missingWarehouseItems.length > 0);
      if (missingWarehouseItems.length > 0) {
        const labels = getWarehouseWarningLabels(itemsToSave);
        return toast.error(`Selecciona una bodega para cada producto recibido: ${labels.join(', ')}`);
      }
    } else {
      setWarehouseValidationAttempted(false);
    }
    const saveToastId = toast.loading(editingId === 'NEW' ? 'Registrando recepción de compra...' : 'Guardando recepción de compra...');
    try {
      let inventoryResponse: any;
      let initialOperations: InventoryCostOperation[] = [];
      if (editingId === 'NEW') {
        const createdResponse = await purchaseReceiptsService.create(requiresReceive ? { ...documentToSave, deferApproval: true } as any : documentToSave as any);
        const createdReceipt = (createdResponse as any)?.data || createdResponse;
        initialOperations = getInventoryCostOperations(createdResponse);
        inventoryResponse = requiresReceive && canReceive && createdReceipt?.id
          ? await purchaseReceiptsService.approve(createdReceipt.id)
          : createdResponse;
        toast.success('Recepción creada', { id: saveToastId });
      } else {
        const updateResponse = await purchaseReceiptsService.update(editingId!, requiresReceive ? { ...documentToSave, deferApproval: true } as any : documentToSave as any);
        inventoryResponse = requiresReceive && canReceive ? await purchaseReceiptsService.approve(editingId!) : updateResponse;
        toast.success('Recepción guardada', { id: saveToastId });
      }
      const operations = getInventoryCostOperations(inventoryResponse);
      if (operations.length > 0) setInventoryCostOperations(operations);
      else if (initialOperations.length > 0) setInventoryCostOperations(initialOperations);
      setEditingId(null);
      setReceiptValidationAttempted(false);
      setWarehouseValidationAttempted(false);
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al guardar la recepción', { id: saveToastId });
    }
  });

  const registerInvoiceFromPaymentModal = guard('registerInvoiceFromPaymentModal', async ({ draft, number, date, dueDate, files }: { draft: ReceiptPaymentDraft; number: string; date: string; dueDate: string; files: File[] }) => {
    if (!canPerform('PURCHASES_RECEIPTS', 'read') || !canPerform('PURCHASES_RECEIPTS', 'registerInvoice')) {
      throw new Error('Tu rol no permite registrar facturas de proveedor.');
    }
    const receipt = data.find((item) => String(item.id) === String(draft.receiptId));
    if (!receipt) throw new Error('No se encontró la recepción seleccionada. Actualiza la lista e inténtalo nuevamente.');
    if (!['RECEIVED', 'WITH_INCIDENTS'].includes(getReceiptDisplayStatus(receipt))) {
      throw new Error('La recepción debe estar recibida antes de registrar la factura.');
    }

    const uploaded: Array<{ fileName: string; fileType: string; fileSize: number; fileUrl: string }> = [];
    for (const file of files) {
      const isImage = file.type.startsWith('image/');
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      if (!isImage && !isPdf) throw new Error(`"${file.name}" no es una imagen ni un PDF.`);
      if (isImage && file.size > 10 * 1024 * 1024) throw new Error(`La imagen original "${file.name}" supera el límite de 10 MB.`);
      if (isPdf && file.size > 10 * 1024 * 1024) throw new Error(`El PDF "${file.name}" supera el límite de 10 MB.`);
      const evidence = await storageService.uploadFile('purchase-evidence', file, { folder: `recepciones/${draft.receiptId}` });
      uploaded.push({
        fileName: file.name,
        fileType: file.type || (isPdf ? 'application/pdf' : 'application/octet-stream'),
        fileSize: file.size,
        fileUrl: evidence.uri,
      });
    }

    const receiptTotals = calculateReceiptTotalsForForm(receipt.items || []);
    const calculatedInvoiceTotal = Math.max(0, Number((receiptTotals.subtotal + receiptTotals.taxAmount - receiptTotals.withholdingTotal).toFixed(getCurrencyDecimalPlaces())));
    const receiptCurrency = normalizeReceiptCurrency(receipt.currency || receipt.purchaseOrder?.currency || draft.currency);
    const receiptExchangeRate = Number(receipt.exchangeRate || receipt.purchaseOrder?.exchangeRate || draft.exchangeRate || 1);
    const response = await purchaseReceiptsService.registerInvoice(draft.receiptId, {
      number,
      date: date || undefined,
      dueDate: dueDate || undefined,
      status: draft.invoiceOnly ? 'CREDIT' : 'PENDING',
      total: calculatedInvoiceTotal,
      currency: receiptCurrency,
      exchangeRate: receiptExchangeRate,
      attachments: uploaded,
    });
    onRefresh();
    void queryClient.invalidateQueries({ queryKey: ['purchases'] });
    return response;
  });

  const handleDeleteItem = (idx: number) => {
    setLocalDoc((current) => {
      if (!current) return current;
      const newItems = [...(current.items || [])];
      newItems.splice(idx, 1);
      const autoStatus = calcStatus(newItems);
      const financialTotals = calculateReceiptTotalsForForm(newItems);
      return {
        ...current,
        items: newItems as any,
        status: autoStatus as any,
        ...financialTotals,
        total: roundReceiptMoney(financialTotals.subtotal + financialTotals.taxAmount - financialTotals.withholdingTotal),
      };
    });
  };

  const calcStatus = (items: any[]) => {
    if (!items || items.length === 0) return 'PENDING';
    const hasRejected = items.some(it => Number(it.quantityRejected||0) > 0);
    const allReceived = items.every(it => Number(it.quantityReceived||0) >= Number(it.quantityOrdered||0));
    const anyReceived = items.some(it => Number(it.quantityReceived||0) > 0);
    const hasMissing = items.some(it => Number(it.quantityReceived || 0) + Number(it.quantityRejected || 0) < Number(it.quantityOrdered || 0));
    if (!anyReceived && !hasRejected) return 'PENDING';
    if (hasRejected || hasMissing) return 'WITH_INCIDENTS';
    if (allReceived) return 'RECEIVED';
    return 'PENDING';
  };

  const handleRepairInventory = async (receipt: PurchaseReceipt) => {
    if (!canPerform('PURCHASES_RECEIPTS', 'read') || !canPerform('PURCHASES_RECEIPTS', 'retryInventory')) return;
    const repairToastId = toast.loading('Sincronizando recepción con inventario...');
    try {
      const response = await purchaseReceiptsService.retryInventory(String(receipt.id));
      const operations = getInventoryCostOperations(response);
      if (operations.length > 0) setInventoryCostOperations(operations);
      toast.success('Inventario sincronizado correctamente', { id: repairToastId });
      onRefresh();
      void queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo sincronizar el inventario', { id: repairToastId });
    }
  };

  const handleItemChange = (idx: number, field: string, value: any) => {
    setLocalDoc((current) => {
      if (!current) return current;
      const newItems = [...(current.items || [])];
      const numericField = ['quantityOrdered', 'quantityReceived', 'quantityRejected', 'unitPrice', 'taxRate', 'withholdingRate'].includes(field);
      const decimalField = ['unitPrice', 'taxRate', 'withholdingRate'].includes(field);
      const nextValue = numericField
        ? decimalField ? normalizeDecimalInput(value) : (Number(value) || 0)
        : value;
      const currentItem = newItems[idx] || {};
      const ordered = Math.max(0, Number(currentItem.quantityOrdered || 0));
      const currentReceived = Math.max(0, Number(currentItem.quantityReceived || 0));
      const currentRejected = Math.max(0, Number(currentItem.quantityRejected || 0));

      if (field === 'quantityReceived' && ordered > 0) {
        const nextReceived = Math.min(ordered, nextValue);
        // Si se reduce lo recibido, la unidad liberada pasa a rechazadas solo
        // cuando el usuario ya está corrigiendo una recepción completa. En
        // cualquier otro caso se conserva la cantidad rechazada existente.
        const nextRejected = Math.min(currentRejected, Math.max(0, ordered - nextReceived));
        newItems[idx] = { ...currentItem, quantityReceived: nextReceived, quantityRejected: nextRejected };
      } else if (field === 'quantityRejected' && ordered > 0) {
        const nextRejected = Math.min(ordered, nextValue);
        const previousAllocated = currentReceived + currentRejected;
        const availableReceived = Math.max(0, ordered - nextRejected);
        let nextReceived = Math.min(currentReceived, availableReceived);
        // Al quitar un rechazo de una línea ya completa, la unidad vuelve a
        // recibidas automáticamente. Si la línea aún estaba incompleta, no
        // inventamos una recepción nueva.
        if (nextRejected < currentRejected && previousAllocated >= ordered) {
          nextReceived = Math.min(availableReceived, currentReceived + (currentRejected - nextRejected));
        }
        newItems[idx] = { ...currentItem, quantityReceived: nextReceived, quantityRejected: nextRejected };
      } else {
        newItems[idx] = { ...currentItem, [field]: nextValue };
      }
      const normalizedItems = normalizeReceiptItemsForForm(newItems);
      const autoStatus = calcStatus(normalizedItems);
      const financialTotals = calculateReceiptTotalsForForm(normalizedItems);
      return {
        ...current,
        items: normalizedItems as any,
        status: autoStatus as any,
        ...financialTotals,
        total: roundReceiptMoney(financialTotals.subtotal + financialTotals.taxAmount - financialTotals.withholdingTotal),
      };
    });
  };

  const applyVoiceLinesToReceipt = (lines: VoiceSaleLine<any>[], metadata: VoiceSaleMetadata) => {
    if (!lines.length) return;
    setLocalDoc((current) => {
      if (!current) return current;
      const order = orders.find((candidate) => String(candidate.id) === String(current.purchaseOrderId));
      const defaultWarehouseId = String((order as any)?.warehouseId || (order as any)?.warehouse?.id || '');
      const addedItems = lines.map((line) => {
        const product = line.product as any;
        const variant = line.variantName
          ? (product.variants || []).find((candidate: any) => String(candidate.name || '').trim().toLowerCase() === String(line.variantName || '').trim().toLowerCase())
          : undefined;
        const quantity = Math.max(0, Number(line.quantity || 0));
        return {
          productId: product.id,
          variantId: variant?.id || null,
          description: product.name,
          quantityOrdered: quantity,
          quantityReceived: quantity,
          quantityRejected: 0,
          unitPrice: Number(product.costPrice ?? product.details?.costPrice ?? 0),
          taxType: 'GRAVADO',
          taxRate: 15,
          withholdingType: 'NONE',
          withholdingRate: 0,
          stockApplies: true,
          warehouseId: defaultWarehouseId,
          currentStock: getReceiptCurrentStock(product, availableProducts, defaultWarehouseId) ?? null,
          categoryId: product.categoryId || '',
          commercialNoteSnapshot: product.commercialNote || null,
        };
      });
      const normalizedItems = normalizeReceiptItemsForForm([...(current.items || []), ...addedItems]);
      const financialTotals = calculateReceiptTotalsForForm(normalizedItems);
      const nextStatus = calcStatus(normalizedItems);
      return {
        ...current,
        items: normalizedItems as any,
        status: nextStatus as any,
        notes: metadata.notes || metadata.unmatchedText
          ? `${String(current.notes || '').trim()}${current.notes ? '\n' : ''}${metadata.notes ? `[DICTADO] ${metadata.notes}` : ''}${metadata.unmatchedText ? `${metadata.notes ? '\n' : ''}[NO CATALOGADO] ${metadata.unmatchedText}` : ''}`
          : current.notes,
        ...financialTotals,
        total: roundReceiptMoney(financialTotals.subtotal + financialTotals.taxAmount - financialTotals.withholdingTotal),
      };
    });
  };

  const currentAvailableOrders = orders.filter(o => o.supplierId === localDoc?.supplierId && ['APPROVED'].includes((o.status||'').toUpperCase()) && !(o.receipts || []).some((receipt: any) => String(receipt.status || '').toUpperCase() === 'PENDING'));

  const paymentDialog = <ReceiptPaymentDialog draft={paymentDraft} onClose={() => setPaymentDraft(null)} onSaved={() => { onRefresh(); void queryClient.invalidateQueries({ queryKey: ['purchases'] }); }} onRegisterInvoice={registerInvoiceFromPaymentModal} onSendAccounting={setAccountingReceiptId} accountingConnectionEnabled={accountingConnectionEnabled} financeConnectionEnabled={financeConnectionEnabled} canPay={canPerform('PURCHASES_PAYMENTS', 'read') && canPerform('PURCHASES_PAYMENTS', 'pay')} canRegisterInvoice={canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice')} />;
  const creditDialog = (
    <Dialog open={Boolean(creditDraft)} onOpenChange={(open) => { if (!open && !creditLoading) { setCreditDraft(null); setCreditReason(''); setCreditCreationAttempted(false); setCreditQuantities({}); } }}>
      <DialogContent className="w-[calc(100%-2rem)] !max-w-2xl rounded-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 nh-module-title">
            <Send className="size-5 text-primary" /> Crear nota de crédito por devolución
          </DialogTitle>
          <DialogDescription>
            Esta opción es únicamente para devoluciones o ajustes que reduzcan la cuenta por pagar. No es la compra a crédito que otorga el proveedor.
          </DialogDescription>
        </DialogHeader>
        {creditDraft && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                {creditDraft.receipt.number || 'Recepción'} · {creditDraft.invoice.number || 'Factura de proveedor'}
              </p>
              <p className="mt-1 text-sm font-black text-primary">{creditDraft.receipt.supplier?.name || 'Sin proveedor'}</p>
              <p className="mt-2 text-[10px] font-bold text-muted-foreground">
                Factura origen: {creditDraft.invoice.number || 'Sin número'} · Las existencias ya recibidas no se modificarán al crear el borrador.
              </p>
            </div>
            <div role="group" aria-label="Artículos y cantidades a devolver" aria-required="true" aria-invalid={creditCreationAttempted && !Object.values(creditQuantities).some((quantity) => Number(quantity) > 0)} className={cn('rounded-2xl border bg-muted/10 p-3', creditCreationAttempted && !Object.values(creditQuantities).some((quantity) => Number(quantity) > 0) ? 'border-destructive' : 'border-border/60')}>
              <div className="mb-2 grid grid-cols-[minmax(0,1fr)_7rem_7rem] gap-3 px-2 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                <span>Artículo recibido</span><span className="text-right">Recibido</span><span className="text-right">Acreditar</span>
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {(creditDraft.receipt.items || []).filter((item: any) => Number(item.quantityReceived || 0) > 0).map((item: any) => {
                  const received = Number(item.quantityReceived || 0);
                  const allowsFractions = itemAllowsFractions(item);
                  const maxCreditQuantity = Math.max(0, allowsFractions ? received : Math.floor(received));
                  const requestedQuantity = Number(creditQuantities[item.id] || 0);
                  const quantity = Math.min(maxCreditQuantity, Math.max(0, allowsFractions ? requestedQuantity : Math.trunc(requestedQuantity)));
                  return (
                    <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_7rem_7rem] items-center gap-3 rounded-xl border border-border/50 bg-background/80 px-2 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold">{item.description || item.name || item.code || 'Artículo sin descripción'}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{item.productId ? 'Producto de inventario' : 'Servicio'} · {formatReceiptAmount(Number(item.unitPrice || 0), creditDraft.receipt.currency)}</p>
                      </div>
                      <span className="text-right text-xs font-black tabular-nums">{received}</span>
                      <Input
                        type="number"
                        min="0"
                        showStepper
                        max={maxCreditQuantity}
                        step={allowsFractions ? 'any' : '1'}
                        numericKind={allowsFractions ? 'decimal' : 'integer'}
                        value={quantity || ''}
                        aria-label={`Cantidad a acreditar de ${item.description || item.name || 'artículo'}`}
                        onChange={(event) => {
                          const parsedValue = Number(event.target.value);
                          const next = Number.isFinite(parsedValue)
                            ? Math.min(maxCreditQuantity, Math.max(0, allowsFractions ? parsedValue : Math.trunc(parsedValue)))
                            : 0;
                          setCreditQuantities((current) => ({ ...current, [item.id]: next }));
                        }}
                        className="h-9 pr-9 text-right text-xs font-black tabular-nums"
                      />
                    </div>
                  );
                })}
              </div>
              {creditCreationAttempted && !Object.values(creditQuantities).some((quantity) => Number(quantity) > 0) && <p role="alert" className="mt-2 text-[10px] text-destructive">Selecciona al menos un artículo y una cantidad para devolver o ajustar.</p>}
            </div>
            <RequiredReasonField id="purchase-receipt-credit-reason" label="Motivo de la devolución o ajuste" value={creditReason} onChange={setCreditReason} attempted={creditCreationAttempted} disabled={creditLoading} placeholder="Ej. Devolución por producto dañado o faltante" errorMessage="Explica por qué se solicita la devolución o el ajuste." />
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => { setCreditDraft(null); setCreditReason(''); setCreditCreationAttempted(false); setCreditQuantities({}); }} disabled={creditLoading}>Cancelar</Button>
          <Button type="button" onClick={() => void handleCreateCreditFromReceipt()} disabled={creditLoading} className="bg-primary font-black text-primary-foreground hover:bg-primary/90">
            {creditLoading ? 'Creando...' : 'Crear nota de crédito'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  if (editingId && localDoc) {
    const isNew = editingId === 'NEW';
    const receiptStatus = String(localDoc.status || 'PENDING').toUpperCase();
    const persistedStatus = isNew
      ? receiptStatus
      : String(data.find((receipt) => receipt.id === editingId)?.status || receiptStatus).toUpperCase();
    const linkedInvoice = (localDoc as any)?.supplierInvoices?.find((item: any) => String(item.status || '').toUpperCase() !== 'CANCELLED');
    const canEditCurrent = isNew
      ? canPerform('PURCHASES_RECEIPTS', 'create')
      : RECEIPT_EDITABLE_STATUSES.includes(persistedStatus) && canPerform('PURCHASES_RECEIPTS', 'edit') && !linkedInvoice;
    const canReceiveCurrent = RECEIPT_EDITABLE_STATUSES.includes(persistedStatus)
      && canPerform('PURCHASES_RECEIPTS', 'read')
      && canPerform('PURCHASES_RECEIPTS', 'receive')
      && !linkedInvoice;
    const canChangeReceivingDetails = canReceiveCurrent;
    const displayStatus = getReceiptDisplayStatus(localDoc as PurchaseReceipt);
    const currentStatus = statusOpts.find(s => s.value === displayStatus);
    const linkedOrder = (localDoc as any)?.purchaseOrder
      || orders.find((order) => String(order.id) === String(localDoc.purchaseOrderId));
    const receiptCurrency = normalizeReceiptCurrency(localDoc.currency || linkedOrder?.currency);
    const receiptCurrencyMeta = getReceiptCurrencyMeta(receiptCurrency);
    const receiptExchangeRate = Number(localDoc.exchangeRate || linkedOrder?.exchangeRate || 1);
    const linkedRequest = linkedOrder?.purchaseRequestNumber || linkedOrder?.purchaseRequestId;
    const orderOptions = [...currentAvailableOrders, ...(linkedOrder ? [linkedOrder] : [])]
      .filter((order, index, list) => list.findIndex((candidate) => String(candidate.id) === String(order.id)) === index);
    const financialTotals = calculateReceiptTotalsForForm(localDoc.items || []);
    const itemsMissingWarehouse = getItemsMissingWarehouse(localDoc.items || []);
    
    return (
      <div className="min-w-0 max-w-full space-y-6 animate-in slide-in-from-right duration-300" data-tour="purchases-form-title">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={closeReceiptEditor} className="rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="nh-module-title">{isNew ? 'Nueva Recepción' : `Recepción ${localDoc.number||''}`}</h2>
                <Badge variant="outline" className={cn('border-none px-2 py-0.5 text-[9px] font-black uppercase tracking-widest', currentStatus?.color||'bg-muted/20 text-muted-foreground')}>{currentStatus?.label||'Pendiente'}</Badge>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">
                <span>Inventario ingresado</span>
                <Badge variant="outline" className="border-primary/25 bg-primary/5 px-2 py-0.5 text-[9px] font-black tracking-wide text-primary">
                  {receiptCurrencyMeta.symbol} · {receiptCurrencyMeta.code} · {receiptCurrencyMeta.label}
                </Badge>
                {receiptCurrency === 'USD' && <span className="font-bold normal-case tracking-normal text-muted-foreground">Tasa: {formatExchangeRate(receiptExchangeRate)} C$/$</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3" data-tour="purchases-form-actions">
            <PurchaseViewTutorial view="receipts" context="form" />
            {!isNew && canReceiveCurrent && canEditCurrent && (
              <Button onClick={handleSaveDoc} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">
                <PackageCheck className="mr-2 size-3.5" /> {persistedStatus === 'PENDING' ? 'Recepcionar' : 'Guardar recepción'}
              </Button>
            )}
            {!isNew && canReceiveCurrent && !canEditCurrent && (
              <Button onClick={handleSaveDoc} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">
                <PackageCheck className="mr-2 size-3.5" /> {persistedStatus === 'PENDING' ? 'Procesar recepción' : 'Guardar recepción'}
              </Button>
            )}
            {isNew && canPerform('PURCHASES_RECEIPTS', 'create') && (
              <Button onClick={handleSaveDoc} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">
                {canReceiveCurrent && STATUS_OPTIONS_RECEIVING.includes(calcStatus(localDoc.items || [])) ? 'Guardar y recepcionar' : 'Guardar'}
              </Button>
            )}
            {!isNew && canEditCurrent && !canReceiveCurrent && (
              <Button onClick={handleSaveDoc} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">
                Guardar
              </Button>
            )}
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <Card className="rounded-2xl border-border/50 col-span-2" data-tour="purchases-form-data">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-foreground">Información General</p>
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
                <div>
                  <Label htmlFor="receipt-supplier" required className="text-[10px] text-foreground mb-1">Proveedor</Label>
                  <Combobox 
                    id="receipt-supplier"
                    required
                    aria-invalid={receiptValidationAttempted && !localDoc.supplierId}
                    aria-describedby={receiptValidationAttempted && !localDoc.supplierId ? 'receipt-supplier-error' : undefined}
                    disabled={!canEditCurrent}
                    options={suppliers
                      .filter(s => (s.status || '').toUpperCase() === 'ACTIVE' || s.id === localDoc.supplierId)
                      .map(s => ({ label: s.name, value: s.id, description: (s.code ? `[${s.code}] ` : '') + (s.phone || 'Sin teléfono') }))}
                    value={localDoc.supplierId || ''}
                    onChange={(val) => setLocalDoc({ ...localDoc, supplierId: val, purchaseOrderId: '' })}
                    placeholder="Seleccionar Proveedor"
                  />
                  {receiptValidationAttempted && !localDoc.supplierId && <p id="receipt-supplier-error" role="alert" className="mt-1 text-[10px] text-destructive">Selecciona el proveedor de esta recepción.</p>}
                </div>
                <div>
                  <Label htmlFor="receipt-purchase-order" required className="text-[10px] text-foreground mb-1">Orden de Compra</Label>
                  <Combobox 
                    id="receipt-purchase-order"
                    required
                    aria-invalid={receiptValidationAttempted && !localDoc.purchaseOrderId}
                    aria-describedby={receiptValidationAttempted && !localDoc.purchaseOrderId ? 'receipt-purchase-order-error' : undefined}
                    disabled={!canEditCurrent}
                    options={orderOptions.map(c => {
                      const orderCurrencyMeta = getReceiptCurrencyMeta(c.currency);
                      return {
                        label: `${c.number} · ${orderCurrencyMeta.symbol} (Total: ${formatReceiptAmount(Number(c.total || 0), c.currency)})`,
                        value: c.id,
                      };
                    })}
                    value={localDoc.purchaseOrderId || ''}
                    onChange={async (val) => {
                       const listOrd = orderOptions.find(x => x.id === val);
                       let ord = listOrd;
                       if (val) {
                         const detail = await purchaseOrdersService.getById(val).catch(() => null);
                         const detailOrder = (detail as any)?.data ?? detail;
                         const detailItems = detailOrder?.items;
                         if (Array.isArray(detailItems) && detailItems.length) {
                           ord = { ...(listOrd || {}), ...detailOrder, items: detailItems } as any;
                         }
                       }
                        const orderWarehouseId = (ord as any)?.warehouseId || '';
                        const newItems = ord?.items?.map((it: any) => ({
                           ...it,
                           description: (it as any).description,
                          code: (it as any).code || (it as any).sku || '',
                          name: (it as any).name || '',
                          variantId: (it as any).variantId || null,
                          category: (it as any).category || '',
                          categoryId: (it as any).categoryId
                            || categories.find((c: any) => String(c.name || '').trim().toLowerCase() === String((it as any).category || '').trim().toLowerCase())?.id
                            || '',
                          stockApplies: (it as any).stockApplies !== false,
                           stock: getReceiptCurrentStock(it, availableProducts, orderWarehouseId) ?? null,
                           currentStock: getReceiptCurrentStock(it, availableProducts, orderWarehouseId) ?? null,
                          quantityOrdered: (it as any).quantity,
                          quantityReceived: (it as any).quantity,
                          productId: (it as any).productId,
                          unitPrice: (it as any).unitPrice || 0,
                          taxType: (it as any).taxType || 'GRAVADO',
                          taxRate: (it as any).taxRate || 15,
                          withholdingType: (it as any).withholdingType || 'NONE',
                          withholdingRate: (it as any).withholdingRate || 0,
                          accountId: (it as any).accountId || '',
                          costCenterId: (it as any).costCenterId || null,
                          // La recepción hereda la bodega destino de la orden.
                          // Si la orden histórica no la tiene, la selección debe
                          // quedar vacía para forzar una elección válida.
                           warehouseId: orderWarehouseId,
                          commercialNoteSnapshot: getReceiptCommercialNote(it, availableProducts) || null,
                        })) || [];
                        const autoStatus = calcStatus(newItems);
                        setLocalDoc({
                          ...localDoc,
                          purchaseOrderId: val,
                          currency: normalizeReceiptCurrency(ord?.currency || listOrd?.currency || 'NIO') as any,
                          exchangeRate: Number(ord?.exchangeRate || listOrd?.exchangeRate || 1),
                          items: newItems as any,
                          status: autoStatus as any,
                        });
                     }}
                    placeholder={localDoc.supplierId ? "Seleccionar Orden" : "Seleccione un proveedor primero"}
                  />
                  {receiptValidationAttempted && !localDoc.purchaseOrderId && <p id="receipt-purchase-order-error" role="alert" className="mt-1 text-[10px] text-destructive">Selecciona la orden de compra asociada.</p>}
                  {!isNew && (
                    <div className="mt-2 flex min-w-0 items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-[10px] text-muted-foreground">
                      <FileText className="size-3.5 shrink-0 text-primary" />
                      <span className="shrink-0 font-black uppercase tracking-wide text-primary">Ruta:</span>
                      <span className="truncate font-bold text-foreground">
                        {linkedRequest ? `Solicitud ${linkedRequest} → ` : ''}
                        Orden ${linkedOrder?.number || (localDoc as any).purchaseOrderNumber || 'no disponible'} → Recepción {localDoc.number || 'actual'}
                      </span>
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-[10px] text-foreground mb-1">Fecha Recepción</p>
                  <Input 
                    disabled={!canEditCurrent}
                    type="date" 
                    value={localDoc.date ? new Date(localDoc.date).toISOString().split('T')[0] : ''} 
                    onChange={(e) => setLocalDoc({ ...localDoc, date: new Date(e.target.value).toISOString() })} 
                    className="h-8 text-xs" 
                  />
                </div>
                <div>
                  <p className="text-[10px] text-foreground mb-1">Moneda de la orden</p>
                  <div className="flex min-h-8 flex-wrap items-center gap-2 rounded-md border border-primary/20 bg-primary/5 px-2 py-1">
                    <span className="text-xs font-black text-primary">{receiptCurrencyMeta.symbol} · {receiptCurrencyMeta.code}</span>
                    <span className="text-[10px] font-bold text-muted-foreground">{receiptCurrencyMeta.label}</span>
                  </div>
                  {receiptCurrency === 'USD' && <p className="mt-1 text-[10px] text-muted-foreground">Tasa: {formatExchangeRate(receiptExchangeRate)} C$/$</p>}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <VoiceSaleComposer
          products={availableProducts}
          disabled={!canEditCurrent || products.length === 0}
          title="Entrada rápida por voz"
          description="Dictá productos recibidos y cantidades. Se agregan al borrador; el inventario solo cambia al guardar y aprobar la recepción."
          onApply={applyVoiceLinesToReceipt}
        />

        {(localDoc.items || []).some((it: any) => {
          const qOrd = Number(it.quantityOrdered||0);
          const qRec = Number(it.quantityReceived||0);
          const qRej = Number(it.quantityRejected||0);
          return qRec < qOrd || qRej > 0;
        }) && (
          <Card className="rounded-2xl border-border/60 bg-muted/10">
            <CardContent className="p-4 flex items-center gap-4 flex-wrap">
              <AlertTriangle className="size-5 shrink-0 text-muted-foreground" />
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Resumen de cantidades</p>
              {(localDoc.items || []).map((it: any, i: number) => {
                const qOrd = Number(it.quantityOrdered||0);
                const qRec = Number(it.quantityReceived||0);
                const qRej = Number(it.quantityRejected||0);
                const falt = qRej > 0 ? 0 : Math.max(0, qOrd - qRec);
                return <div key={i} className="text-[9px] font-bold text-muted-foreground">
                  {it.description || `Ítem ${i+1}`}: {falt > 0 && <span className="text-amber-500">{falt} faltante(s) </span>}
                  {qRej > 0 && <span className="text-amber-600 dark:text-amber-400">{qRej} no aceptado(s)</span>}
                  {(falt <= 0 && qRej <= 0) && <span className="text-emerald-500">Completo</span>}
                  {i < (localDoc.items||[]).length - 1 && <span className="mx-1.5 text-muted-foreground/30">|</span>}
                </div>;
              })}
            </CardContent>
          </Card>
        )}

        <Card className="rounded-2xl border-border/50" data-tour="purchases-form-items">
          <CardContent className="p-6">
            <div className="flex items-center justify-between mb-4">
              <p className="text-xs font-black uppercase tracking-widest text-foreground">Productos Recibidos</p>
            </div>

            {itemsMissingWarehouse.length > 0 && (
              <div role="status" aria-live="polite" className="mb-4 flex flex-col gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/[0.06] p-4 sm:flex-row sm:items-start">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="size-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-[0.12em] text-amber-700 dark:text-amber-300">Selecciona la bodega de destino</p>
                  <p className="mt-1 text-xs font-semibold text-foreground">Selecciona una bodega para cada producto antes de registrar cantidades recibidas.</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">El sistema necesita saber en qué bodega ingresará la existencia y actualizará el costo promedio.</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {itemsMissingWarehouse.map((item: any, index: number) => <Badge key={`${item.id || index}-warehouse-warning`} variant="outline" className="border-amber-500/30 bg-background/70 text-[9px] font-bold text-amber-700 dark:text-amber-300">{item.description || item.name || item.code || `Producto ${index + 1}`}</Badge>)}
                  </div>
                </div>
              </div>
            )}
            
            <div className="space-y-3">
              {(localDoc.items || []).map((item: any, idx: number) => {
                const qOrdered = Number(item.quantityOrdered || 0);
                const qReceived = Number(item.quantityReceived || 0);
                const qRejected = Number(item.quantityRejected || 0);
                const rechazado = qRejected > 0;
                const faltante = !rechazado && qReceived < qOrdered && qReceived >= 0;
                const missingWarehouse = item.stockApplies !== false && !String(item.warehouseId || '').trim();
                const lineAmounts = calculateReceiptLineAmounts(item);
                return (
                <div key={item.id || idx} className={cn('group relative min-w-0 rounded-2xl border-2 border-border/80 bg-card p-4 shadow-sm ring-1 ring-border/20 backdrop-blur-sm transition-all duration-200', receiptValidationAttempted && missingWarehouse ? 'border-destructive bg-destructive/[0.035]' : rechazado ? 'border-amber-500/25 bg-amber-500/[0.03] hover:border-amber-500/45' : faltante ? 'border-orange-500/30 bg-orange-500/5 hover:border-orange-500/50' : 'hover:border-primary/50 hover:shadow-md')}>
                  {((faltante || rechazado) && !isNew) && (
                    <div className="flex items-center gap-1.5 mb-2">
                      {faltante && <Badge variant="outline" className="text-[8px] font-black uppercase px-1.5 py-0 border-none bg-amber-500/10 text-amber-500"><ArrowDown className="size-2.5 mr-1" /> Faltante: {qOrdered - qReceived} uds.</Badge>}
                      {rechazado && <Badge variant="outline" className="text-[8px] font-black uppercase px-1.5 py-0 border-none bg-amber-500/10 text-amber-700 dark:text-amber-300"><XCircle className="size-2.5 mr-1" /> No aceptado: {qRejected} uds.</Badge>}
                    </div>
                  )}
                  <div className="flex min-w-0 flex-col gap-3 border-b border-border/30 pb-3 sm:flex-row sm:items-end sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground">
                        Producto de inventario
                        {item.productId && (
                          <span className="ml-2 inline-flex items-center gap-1 text-primary font-black">
                            <span className="size-1.5 rounded-full bg-primary inline-block" />
                            Vinculado · campos bloqueados
                          </span>
                        )}
                        {!item.productId && item.stockApplies !== false && (
                          <Badge variant="outline" className="ml-2 border-amber-500/30 bg-amber-500/10 px-1.5 py-0 text-[8px] font-black uppercase tracking-wider text-amber-600">
                            Nuevo al recepcionar
                          </Badge>
                        )}
                      </p>
                      <p className="mt-1 text-[10px] font-medium text-foreground/70">
                        {item.productId ? 'Desvincula el producto para editar este ítem manualmente.' : 'Sin vincular · se creará como producto nuevo al recepcionar.'}
                      </p>
                    </div>
                    <div className="flex min-w-0 w-full items-end gap-2 sm:w-auto sm:max-w-[34rem] sm:flex-1">
                      <div className="min-w-0 flex-1 sm:w-[28rem] sm:flex-none">
                        <Combobox
                          disabled={!canEditCurrent}
                          options={[
                            { label: 'Producto nuevo al recepcionar', value: '__none__', description: 'Se creará desde los datos de esta línea' },
                            ...products.filter(Boolean).map((p: any) => ({
                              label: p.name || 'Producto',
                              value: String(p.id),
                              description: [
                                `${p.code || 'SIN-COD'} · ${p.category?.name || p.category || 'Sin categoría'}`,
                                p.commercialNote ? `Nota: ${p.commercialNote}` : null,
                              ].filter(Boolean).join(' · '),
                            })),
                          ]}
                          value={item.productId ? String(item.productId) : '__none__'}
                          onChange={(val) => {
                            if (val === '__none__' || !val) {
                              handleItemChange(idx, 'productId', '');
                              handleItemChange(idx, 'variantId', null);
                              return;
                            }
                            const prod = products.find((p) => String(p.id) === String(val));
                            handleItemChange(idx, 'productId', val);
                            if (prod) {
                              const productStock = getReceiptProductStock(prod, item.variantId, item.warehouseId);
                              handleItemChange(idx, 'description', prod.name);
                              handleItemChange(idx, 'name', prod.name);
                              handleItemChange(idx, 'code', prod.code || prod.sku || '');
                              handleItemChange(idx, 'category', prod.category?.name || prod.category || '');
                              handleItemChange(idx, 'categoryId', prod.categoryId || prod.category?.id || '');
                              handleItemChange(idx, 'commercialNoteSnapshot', prod.commercialNote || null);
                              handleItemChange(idx, 'stock', productStock ?? null);
                              handleItemChange(idx, 'currentStock', productStock ?? null);
                              handleItemChange(idx, 'unitPrice', Number(prod.costPrice || prod.cost || prod.price || 0));
                            }
                          }}
                          placeholder="Buscar producto..."
                          searchPlaceholder="Buscar por nombre, código o SKU..."
                          className="h-9 text-xs"
                        />
                        {item.variantId && (
                          <Badge variant="secondary" className="mt-1 max-w-full truncate font-mono text-[9px]">
                            Variante · {firstReadable(item.code, item.variantId)}
                          </Badge>
                        )}
                      </div>
                      {canEditCurrent && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Eliminar ítem"
                          className="size-9 shrink-0 rounded-xl text-muted-foreground/60 transition-colors hover:bg-rose-500/10 hover:text-rose-500 sm:opacity-0 sm:group-hover:opacity-100"
                          onClick={() => handleDeleteItem(idx)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="purchase-item-fields grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-12">
                    <div className="col-span-1 min-w-0 xl:col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Código</p>
                      <Input
                        disabled={!canEditCurrent}
                        value={item.code || ''}
                        onChange={(e) => handleItemChange(idx, 'code', e.target.value)}
                        className="h-8 text-xs font-mono"
                        placeholder="Código"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-3">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Nombre</p>
                      <Input
                        disabled={!canEditCurrent}
                        value={item.description || item.name || ''}
                        onChange={(e) => handleItemChange(idx, 'description', e.target.value)}
                        className="h-8 text-xs"
                        placeholder="Producto"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Categoría</p>
                      <Select
                        disabled={Boolean(item.productId) || !canEditCurrent}
                        value={item.categoryId || '__none__'}
                        onValueChange={(categoryId) => {
                          const normalizedCategoryId = categoryId === '__none__' ? '' : categoryId;
                          const category = categories.find((candidate: any) => String(candidate.id) === String(normalizedCategoryId));
                          handleItemChange(idx, 'categoryId', normalizedCategoryId);
                          handleItemChange(idx, 'category', category?.name || '');
                        }}
                      >
                        <SelectTrigger className={cn('h-8 w-full text-xs', item.categoryId ? '' : 'text-muted-foreground/50')}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Sin categoría</SelectItem>
                          {categories.map((c: any) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Stock actual</p>
                      <div className="flex h-8 items-center">
                         {getReceiptCurrentStock(item, availableProducts, localDoc?.warehouseId) !== null && getReceiptCurrentStock(item, availableProducts, localDoc?.warehouseId) !== undefined
                           ? <span className="text-xs font-black text-primary tabular-nums">{Number(getReceiptCurrentStock(item, availableProducts, localDoc?.warehouseId)).toLocaleString()}</span>
                          : <span className="text-xs text-muted-foreground/40">—</span>}
                      </div>
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Cant. ordenada</p>
                      <Input
                        disabled={!canEditCurrent}
                        type="number"
                        min="0"
                        showStepper
                        step={itemAllowsFractions(item) ? 'any' : '1'}
                        numericKind={itemAllowsFractions(item) ? 'decimal' : 'integer'}
                        value={item.quantityOrdered === 0 ? '' : item.quantityOrdered}
                        onChange={(e) => handleItemChange(idx, 'quantityOrdered', e.target.value)}
                        className="h-8 bg-muted/20 pr-9 text-right text-xs"
                        placeholder="0"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Cant. recibida</p>
                      <Input
                        disabled={!canChangeReceivingDetails}
                        type="number"
                        min="0"
                        showStepper
                        step={itemAllowsFractions(item) ? 'any' : '1'}
                        numericKind={itemAllowsFractions(item) ? 'decimal' : 'integer'}
                        value={item.quantityReceived === 0 ? '' : item.quantityReceived}
                        onChange={(e) => handleItemChange(idx, 'quantityReceived', e.target.value)}
                        className={cn('h-8 pr-9 text-right text-xs font-bold', faltante ? 'border-amber-500/50 text-amber-500' : 'border-emerald-500/50 text-emerald-500')}
                        placeholder="0"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Cant. rechazada</p>
                      <Input
                        disabled={!canChangeReceivingDetails}
                        type="number"
                        min="0"
                        showStepper
                        step={itemAllowsFractions(item) ? 'any' : '1'}
                        numericKind={itemAllowsFractions(item) ? 'decimal' : 'integer'}
                        value={item.quantityRejected === 0 ? '' : item.quantityRejected}
                        onChange={(e) => handleItemChange(idx, 'quantityRejected', e.target.value)}
                        className={cn('h-8 pr-9 text-right text-xs font-bold', rechazado ? 'border-amber-500/50 text-amber-700 dark:text-amber-300' : '')}
                        placeholder="0"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Precio U. ({receiptCurrencyMeta.symbol})</p>
                      <Input
                        disabled={!canEditCurrent}
                        type="text"
                        inputMode="decimal"
                        min="0"
                        value={item.unitPrice === 0 ? '' : formatDecimalInput(item.unitPrice)}
                        onChange={(e) => handleItemChange(idx, 'unitPrice', e.target.value)}
                        className="h-8 text-right text-xs"
                        placeholder="0" currencyPrecision />
                    </div>
                  </div>

                  <div className="purchase-item-fields mt-3 grid min-w-0 grid-cols-1 items-end gap-2 border-t border-border/30 pt-3 sm:grid-cols-2 xl:grid-cols-12">
                    <div className="col-span-1 min-w-0 sm:col-span-2 xl:col-span-5">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-foreground">Nota comercial</p>
                        <span className="text-[9px] text-muted-foreground">{Array.from(getReceiptCommercialNote(item, availableProducts)).length}/100</span>
                      </div>
                      <Input
                        disabled={!canEditCurrent}
                         value={getReceiptCommercialNote(item, availableProducts)}
                        maxLength={100}
                        onChange={(e) => handleItemChange(idx, 'commercialNoteSnapshot', e.target.value.slice(0, 100))}
                        className="h-8 text-xs"
                        placeholder="Nota visible en documentos"
                      />
                    </div>

                    <div className="col-span-1 min-w-0 xl:col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Tipo IVA</p>
                      <TaxTypeSelect
                        type="TAX"
                        value={item.taxType || ''}
                        disabled={!canEditCurrent}
                        onChange={(v) => {
                          handleItemChange(idx, 'taxType', v);
                          handleItemChange(idx, 'taxRate', v === 'GRAVADO_15' || v === 'GRAVADO' ? 15 : 0);
                        }}
                      />
                    </div>
                    <SingleWarehouseGate warehouses={warehouses} value={item.warehouseId} canAssign={canEditCurrent || canChangeReceivingDetails} onAssign={(warehouseId) => handleItemChange(idx, 'warehouseId', warehouseId)}>
                      <div className="col-span-1 min-w-0 sm:col-span-2 xl:col-span-5">
                        <div className="mb-1 flex items-center gap-2">
                          <Label htmlFor={`receipt-item-warehouse-${idx}`} required className="text-[9px] font-black uppercase tracking-widest">Bodega destino</Label>
                        </div>
                        <Combobox
                          id={`receipt-item-warehouse-${idx}`}
                          required
                          aria-invalid={warehouseValidationAttempted && missingWarehouse}
                          aria-describedby={warehouseValidationAttempted && missingWarehouse ? `receipt-item-warehouse-${idx}-error` : undefined}
                          disabled={!canEditCurrent && !canChangeReceivingDetails}
                          options={warehouses
                            .filter((w) => (w as any)?.isActive !== false)
                            .map((w) => ({
                              label: w.name,
                              value: w.id,
                              description: w.code ? `[${w.code}] ${w.location || ''}` : (w.location || ''),
                            }))}
                          value={item.warehouseId || ''}
                          onChange={(val) => handleItemChange(idx, 'warehouseId', val)}
                          className={warehouseValidationAttempted && missingWarehouse ? 'border-2 border-destructive bg-destructive/5 text-destructive shadow-sm' : ''}
                          placeholder="Seleccionar bodega destino"
                        />
                        {warehouseValidationAttempted && missingWarehouse && <p id={`receipt-item-warehouse-${idx}-error`} role="alert" className="mt-1 text-[10px] text-destructive">Selecciona la bodega donde ingresará este producto.</p>}
                      </div>
                    </SingleWarehouseGate>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-end">
                    <div className="flex min-w-0 items-start gap-2 sm:ml-2">
                      <div className="min-w-0 flex-1 sm:w-56 sm:flex-none sm:pt-1.5">
                      <TaxTypeSelect
                        type="WITHHOLDING"
                        value={item.withholdingType || 'NONE'}
                        disabled={!canEditCurrent}
                        onChange={(v) => {
                          handleItemChange(idx, 'withholdingType', v)
                          if (v !== 'NONE') {
                            const rates: Record<string, number> = { IR_1:1, IR_2:2, IR_5:5, IR_10:10, IR_15:15, IR_20:20, IR_25:25, IVA_1:1, IVA_2:2, IVA_3:3, IR_BIENES_2:2, IR_SERVICIOS_2:2, IR_BIENES_1:1, IR_HONORARIOS_10:10, IR_ALQUILERES_15:15, IR_OTROS_20:20 }
                            handleItemChange(idx, 'withholdingRate', rates[v] || 0)
                          } else {
                            handleItemChange(idx, 'withholdingRate', 0)
                          }
                        }}
                      />
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-y-1 whitespace-nowrap text-[10px] tabular-nums sm:w-48">
                        <span className="text-muted-foreground">Subtotal <b className="text-foreground">{formatReceiptAmount(lineAmounts.lineTotal, receiptCurrency)}</b></span>
                        <span className="text-rose-500">IVA +{formatReceiptAmount(lineAmounts.taxAmount, receiptCurrency)}</span>
                        {lineAmounts.withholdingAmount > 0 && <span className="text-amber-600">Retención -{formatReceiptAmount(lineAmounts.withholdingAmount, receiptCurrency)}</span>}
                        <span className="text-xs font-black">{formatReceiptAmount(Number((lineAmounts.lineTotal + lineAmounts.taxAmount - lineAmounts.withholdingAmount).toFixed(getCurrencyDecimalPlaces())), receiptCurrency)}</span>
                      </div>
                    </div>
                  </div>
                </div>
                );
              })}
              {(!localDoc.items || localDoc.items.length === 0) && (
                <div className="text-center py-6 text-xs text-muted-foreground/50 italic border border-dashed border-border/50 rounded-xl bg-muted/10">
                  No hay ítems registrados.
                </div>
              )}
              <div data-tour="purchases-form-summary">
              {(localDoc.items || []).length > 0 && (
                <div className="grid grid-cols-2 gap-3 border-t border-border/50 pt-4 text-xs sm:grid-cols-5">
                  <div><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">Subtotal recibido</p><p className="font-black tabular-nums">{formatReceiptAmount(financialTotals.subtotal, receiptCurrency)}</p></div>
                  <div><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">IVA</p><p className="font-black tabular-nums text-rose-500">+{formatReceiptAmount(financialTotals.taxAmount, receiptCurrency)}</p></div>
                  <div><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">Total bruto</p><p className="font-black tabular-nums">{formatReceiptAmount(financialTotals.subtotal + financialTotals.taxAmount, receiptCurrency)}</p></div>
                  <div><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">IR retenido</p><p className="font-black tabular-nums text-amber-600">-{formatReceiptAmount(financialTotals.withholdingTotal, receiptCurrency)}</p></div>
                  <div><p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">Neto a pagar</p><p className="font-black tabular-nums text-primary">{formatReceiptAmount(financialTotals.subtotal + financialTotals.taxAmount - financialTotals.withholdingTotal, receiptCurrency)}</p></div>
                </div>
              )}
              </div>
            </div>
          </CardContent>
        </Card>
        {paymentDialog}
      </div>
    );
  }

  const receivedReceipts = summaryRowsWithoutStatusFilter.filter((receipt) => getReceiptDisplayStatus(receipt) === 'RECEIVED');
  const incidentReceipts = summaryRowsWithoutStatusFilter.filter((receipt) => getReceiptDisplayStatus(receipt) === 'WITH_INCIDENTS');
  const totalItemsReceived = hasColumnValueFilters
    ? receivedReceipts.reduce((acc, receipt) => acc + (receipt.items?.reduce((sum, item: any) => sum + Number(item.quantityReceived || 0), 0) || 0), 0)
    : Number(summaryData?.receivedQuantity || 0);
  const totalRechazados = hasColumnValueFilters
    ? incidentReceipts.reduce((acc, receipt) => acc + (receipt.items?.reduce((sum, item: any) => sum + Number(item.quantityRejected || 0), 0) || 0), 0)
    : Number(summaryData?.incidentRejectedQuantity || 0);
  const withIncidencias = hasColumnValueFilters ? incidentReceipts.length : Number(summaryData?.incidentCount || 0);
  const receiptsCount = hasColumnValueFilters
    ? summaryFilteredData.length
    : statusFilter === 'ALL'
      ? Number(summaryData?.total || 0)
      : Number(summaryData?.statusCounts?.[statusFilter] || 0);

  const kpis = [
    { title: 'Recepciones', value: summaryReady ? receiptsCount : '—', icon: PackageCheck, color: 'text-blue-500', bg: 'bg-blue-500/10', kind: 'indicator' as const },
    { title: 'Ítems Recibidos', value: summaryReady ? totalItemsReceived : '—', icon: CheckCircle2, color: 'text-primary', bg: 'bg-primary/10', kind: 'filter' as const, filter: 'RECEIVED' as const },
    { title: 'Incidencias', value: summaryReady ? `${withIncidencias} rec. / ${totalRechazados} rech.` : '—', icon: AlertTriangle, color: 'text-primary', bg: 'bg-primary/10', kind: 'filter' as const, filter: 'WITH_INCIDENTS' as const },
  ];

  return (
    <div className="min-w-0 max-w-full space-y-6 animate-in fade-in duration-500">
      <div><div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Recepciones</h2><PurchaseViewTutorial view="receipts" /></div></div>
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={Boolean(isSummaryLoading)}>
        <KpiSummaryNotice loading={isSummaryLoading} error={isSummaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((k, i) => (
          <PurchaseKpiCard key={i} title={k.title} value={k.value} icon={k.icon} color={k.color} bg={k.bg} kind={k.kind} active={k.filter === statusFilter} onClick={k.filter ? () => setStatusFilter(statusFilter === k.filter ? 'ALL' : k.filter) : undefined} />
        ))}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          dataTourId="purchases-list-actions"
          searchPlaceholder="Buscar recepción..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="recepciones"
          preferenceKey="purchases.receipts"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
          filterActive={statusFilter !== 'ALL' || layoutMode !== 'table'}
          filters={<>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
              <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Estado de recepción" /></SelectTrigger>
              <SelectContent><SelectItem value="ALL">Todas las recepciones</SelectItem>{statusOpts.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
            <ViewLayoutSelect preferenceKey="purchases.receipts" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de recepciones" />
          </>}
          notificationAction={purchaseAlert && <PurchaseAlertsButton alert={purchaseAlert} onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          moreOptions={canPerform('PURCHASES_RECEIPTS', 'export') && <PdfDownloadButton asSubmenu label="Exportar" includePageSizes includeRoll={false} scopeSelector={{ pageCount: filteredData.length, totalCount: pagination?.total || filteredData.length }} filterSelector={{ label: 'Estado de recepciones', defaultValue: 'all', options: [{ value: 'all', label: 'Todas las recepciones', description: 'Incluye todos los estados' }, { value: 'paid', label: 'Solo pagadas', description: 'Incluye únicamente estado Pagada' }] }} onDownload={(format, scope, filter) => void handleExportListPdf(format, scope, filter)} onExcel={() => void handleExportExcel()} />}
          createAction={canPerform('PURCHASES_RECEIPTS', 'create') && <Button onClick={() => openReceiptEditor('NEW')} className="h-10 gap-2 rounded-xl px-4 text-[10px] font-black uppercase tracking-widest"><Plus className="size-4" /> Nueva Recepción</Button>}
        />
        <ReceiptSelectionBar
          receipts={selection}
          canLink={selectedKind === 'link'}
          canCancel={selectedKind === 'cancel'}
          onRemove={(id) => setSelection((current) => current.filter((receipt) => String(receipt.id) !== id))}
          onClear={() => setSelection([])}
          onLink={() => setLinkingInvoice(true)}
          onCancel={() => { setCancelReason(''); setCancelReasonAttempted(false); setPendingCancelIds(selection.map((receipt) => String(receipt.id))); }}
        />
        <EditableDataTable preferenceKey="purchases.receipts" showColumnVisibility={false} applySavedColumnVisibility data={filteredData} columns={columns} onRowUpdate={handleUpdate} onRowClick={(row) => setDetailReceipt(row)} isLoading={loading} pagination={pagination} showSelection={canLinkInvoices || canCancelReceipts} layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'} highlightedRowId={highlightedAlertId}
          selectedRowIds={selection.map((receipt) => receipt.id)}
          onSelectedRowIdsChange={handleSelectionChange}
          preserveSelectionAcrossPages
          isRowSelectable={(row) => selection.some((receipt) => receipt.id === row.id) || fitsSelection(row, selection)}
          actions={(row) => {
            const receiptStatus = getReceiptDisplayStatus(row);
            const canReceiveRow = receiptStatus === 'PENDING'
              && canPerform('PURCHASES_RECEIPTS', 'read')
              && canPerform('PURCHASES_RECEIPTS', 'receive');
            const isPayableReceipt = ['RECEIVED', 'WITH_INCIDENTS'].includes(receiptStatus);
            const needsInventorySync = ['RECEIVED', 'WITH_INCIDENTS'].includes(receiptStatus)
              && (!row.inventoryProcessedAt || (row.items || []).some((item: any) =>
                item.stockApplies !== false
                && Number(item.quantityReceived || 0) > Number(item.inventoryProcessedQuantity || 0),
              ));
            const activeInvoice = isPayableReceipt
              ? (row.supplierInvoices || []).find((invoice: any) => String(invoice.status || '').toUpperCase() !== 'CANCELLED')
              : undefined;
            const payableInvoice = activeInvoice && Number(activeInvoice.balance || 0) > 0 ? activeInvoice : undefined;
            const canAccessCreditAction = isPayableReceipt
              && canPerform('PURCHASES_RECEIPTS', 'read')
              && canPerform('PURCHASES_RETURNS', 'create');
            const creditBlockedReason = !activeInvoice
              ? 'Registra primero la factura del proveedor'
              : needsInventorySync
                ? 'Procesa primero la entrada en inventario'
                : '';
            const canAccessPaymentAction = Boolean(payableInvoice)
              && canPerform('PURCHASES_PAYMENTS', 'read')
              && canPerform('PURCHASES_PAYMENTS', 'pay');
            const canAccessInvoiceAndPaymentAction = !payOnlyLinkedInvoices && isPayableReceipt && !activeInvoice && !needsInventorySync
              && canPerform('PURCHASES_PAYMENTS', 'read')
              && canPerform('PURCHASES_PAYMENTS', 'pay')
              && canPerform('PURCHASES_RECEIPTS', 'read')
              && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
            const canAccessInvoiceAction = isPayableReceipt && !activeInvoice
              && canPerform('PURCHASES_RECEIPTS', 'read')
              && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
            return (
              <div className="flex min-w-max items-center justify-end gap-1" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
                <Button title="Ver detalle completo" aria-label={`Ver detalle completo de ${row.number || 'recepción'}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => { setDetailReceipt(null); openReceiptEditor(String(row.id)); }}>
                  <Eye className="size-4" />
                </Button>
                {canReceiveRow && (
                  <Button
                    title="Recepcionar"
                    aria-label={`Recepcionar ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => openReceiptEditor(String(row.id))}
                  >
                    <PackageCheck className="size-4" />
                  </Button>
                )}
                {canAccessInvoiceAction && (
                  <Button
                    title="Agregar factura a esta recepción"
                    aria-label={`Agregar factura a ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => openPaymentModal(row, undefined, true)}
                  >
                    <FileText className="size-4" />
                  </Button>
                )}
                {canAccessInvoiceAndPaymentAction && (
                  <Button
                    title="Registrar factura y pagar"
                    aria-label={`Registrar factura y pagar ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700"
                    onClick={() => openPaymentModal(row)}
                  >
                    <Banknote className="size-4" />
                  </Button>
                )}
                {canSendReceiptAccounting(row) && canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice') && (
                  <Button title="Enviar a contabilizar la cuenta por pagar" aria-label={`Enviar a contabilizar ${row.number || 'recepción'}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-amber-600 hover:bg-amber-500/10" onClick={() => setAccountingReceiptId(String(row.id))}>
                    <BookOpenCheck className="size-4" />
                  </Button>
                )}
                {canAccessPaymentAction && (
                  <Button
                    title="Registrar pago"
                    aria-label={`Registrar pago de ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => openPaymentModal(row, payableInvoice)}
                  >
                    <Banknote className="size-4" />
                  </Button>
                )}
                {canAccessCreditAction && (
                  <Button
                    title={creditBlockedReason || 'Crear nota de crédito por devolución'}
                    aria-label={`${creditBlockedReason || 'Crear nota de crédito por devolución'} desde ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    disabled={Boolean(creditBlockedReason)}
                    className={cn('size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground', creditBlockedReason && 'cursor-not-allowed opacity-50')}
                    onClick={() => openReceiptCredit(row, activeInvoice)}
                  >
                    <Send className="size-4" />
                  </Button>
                )}
                {needsInventorySync && canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'retryInventory') && (
                  <Button
                    title="Reintentar sincronización con inventario"
                    aria-label={`Reintentar inventario de ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => void handleRepairInventory(row)}
                  >
                    <RefreshCw className="size-4" />
                  </Button>
                )}
                {canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancel') && receiptStatus === 'PENDING' && (
                  <Button
                    title="Cancelar recepción"
                    aria-label={`Cancelar ${row.number || 'recepción'}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                    onClick={() => { setPendingCancelIds([row.id]); setCancelReason(''); setCancelReasonAttempted(false); }}
                  >
                    <Ban className="size-4" />
                  </Button>
                )}
              </div>
            );
          }}
        />
      </div>
      {paymentDialog}
      {creditDialog}
      {linkingInvoice && <LinkInvoiceDialog
        receipts={selection}
        onClose={() => setLinkingInvoice(false)}
        onSaved={() => { setLinkingInvoice(false); setSelection([]); onRefresh(); void queryClient.invalidateQueries({ queryKey: ['purchases'] }); }}
      />}
      {accountingReceiptId && <PaymentAccountingDialog receiptId={accountingReceiptId} onClose={() => setAccountingReceiptId(null)}
        onSaved={() => { setAccountingReceiptId(null); onRefresh(); void queryClient.invalidateQueries({ queryKey: ['purchases'] }); }}
      />}
      {payGroupId && <PayInvoiceGroupDialog
        key={payGroupId}
        groupId={payGroupId}
        onClose={() => setPayGroupId(null)}
        onSaved={() => { setPayGroupId(null); onRefresh(); void queryClient.invalidateQueries({ queryKey: ['purchases'] }); }}
        accountingConnectionEnabled={accountingConnectionEnabled}
        financeConnectionEnabled={financeConnectionEnabled}
      />}

      <SalesDocumentDetailSheet
        key={detailReceipt?.id || 'receipt-detail'}
        document={detailReceipt ? buildReceiptPanel(detailReceipt) : null}
        entity="PURCHASE_RECEIPT"
        open={Boolean(detailReceipt)}
        onClose={() => setDetailReceipt(null)}
        extraActions={detailReceipt ? (() => {
          const receiptStatus = getReceiptDisplayStatus(detailReceipt);
          const canReceiveRow = receiptStatus === 'PENDING'
            && canPerform('PURCHASES_RECEIPTS', 'read')
            && canPerform('PURCHASES_RECEIPTS', 'receive');
          const isPayableReceipt = ['RECEIVED', 'WITH_INCIDENTS'].includes(receiptStatus);
          const needsInventorySync = isPayableReceipt
            && (!detailReceipt.inventoryProcessedAt || (detailReceipt.items || []).some((item: any) =>
              item.stockApplies !== false
              && Number(item.quantityReceived || 0) > Number(item.inventoryProcessedQuantity || 0),
            ));
          const activeInvoice = isPayableReceipt
            ? (detailReceipt.supplierInvoices || []).find((invoice: any) => String(invoice.status || '').toUpperCase() !== 'CANCELLED')
            : undefined;
          const payableInvoice = activeInvoice && Number(activeInvoice.balance || 0) > 0 ? activeInvoice : undefined;
          const canAccessCreditAction = isPayableReceipt
            && canPerform('PURCHASES_RECEIPTS', 'read')
            && canPerform('PURCHASES_RETURNS', 'create');
          const creditBlockedReason = !activeInvoice
            ? 'Registra primero la factura del proveedor'
            : needsInventorySync
              ? 'Procesa primero la entrada en inventario'
              : '';
          const canAccessPaymentAction = Boolean(payableInvoice)
            && canPerform('PURCHASES_PAYMENTS', 'read')
            && canPerform('PURCHASES_PAYMENTS', 'pay');
          const canAccessInvoiceAndPaymentAction = !payOnlyLinkedInvoices && isPayableReceipt && !activeInvoice && !needsInventorySync
            && canPerform('PURCHASES_PAYMENTS', 'read')
            && canPerform('PURCHASES_PAYMENTS', 'pay')
            && canPerform('PURCHASES_RECEIPTS', 'read')
            && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
          const canAccessInvoiceAction = isPayableReceipt && !activeInvoice
            && canPerform('PURCHASES_RECEIPTS', 'read')
            && canPerform('PURCHASES_RECEIPTS', 'registerInvoice');
          return <>
            {canReceiveRow && <Button type="button" className="rounded-xl bg-primary text-primary-foreground" onClick={() => { setDetailReceipt(null); openReceiptEditor(detailReceipt.id); }}><PackageCheck className="mr-2 size-4" />Recepcionar</Button>}
            {canAccessInvoiceAction && <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setDetailReceipt(null); openPaymentModal(detailReceipt, undefined, true); }}><FileText className="mr-2 size-4" />Agregar factura</Button>}
            {canAccessInvoiceAndPaymentAction && <Button type="button" variant="outline" className="rounded-xl border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10" onClick={() => { setDetailReceipt(null); openPaymentModal(detailReceipt); }}><Banknote className="mr-2 size-4" />Registrar factura y pagar</Button>}
            {canSendReceiptAccounting(detailReceipt) && canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'registerInvoice') && <Button type="button" variant="outline" className="rounded-xl border-amber-500/30 text-amber-600 hover:bg-amber-500/10" onClick={() => { const id = String(detailReceipt.id); setDetailReceipt(null); setAccountingReceiptId(id); }}><BookOpenCheck className="mr-2 size-4" />Enviar a contabilizar</Button>}
            {canAccessPaymentAction && <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setDetailReceipt(null); openPaymentModal(detailReceipt, payableInvoice); }}><Banknote className="mr-2 size-4" />Registrar pago</Button>}
            {canAccessCreditAction && <Button type="button" variant="outline" className={cn('rounded-xl', creditBlockedReason && 'cursor-not-allowed opacity-50')} disabled={Boolean(creditBlockedReason)} onClick={() => openReceiptCredit(detailReceipt, activeInvoice)}><Send className="mr-2 size-4" />Crear nota de crédito</Button>}
            {needsInventorySync && canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'retryInventory') && <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setDetailReceipt(null); void handleRepairInventory(detailReceipt); }}><RefreshCw className="mr-2 size-4" />Reintentar inventario</Button>}
            {canPerform('PURCHASES_RECEIPTS', 'read') && canPerform('PURCHASES_RECEIPTS', 'cancel') && receiptStatus === 'PENDING' && <Button type="button" variant="outline" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" onClick={() => { setDetailReceipt(null); setPendingCancelIds([detailReceipt.id]); setCancelReason(''); setCancelReasonAttempted(false); }}><Ban className="mr-2 size-4" />Cancelar</Button>}
          </>;
        })() : undefined}
        onDownloadPdf={canPerform('PURCHASES_RECEIPTS', 'export') ? (format) => detailReceipt ? void handleDownloadReceiptPdf(detailReceipt, format) : undefined : undefined}
      />

      <Dialog open={inventoryCostOperations !== null} onOpenChange={(open) => { if (!open) setInventoryCostOperations(null); }}>
        <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] !max-w-[min(96vw,1400px)] overflow-hidden rounded-3xl border-primary/20 bg-background/95 p-0 shadow-2xl backdrop-blur-xl">
          <DialogHeader className="border-b border-border/60 bg-gradient-to-br from-primary/[0.10] via-background to-emerald-500/[0.06] px-6 py-6 pr-12">
            <DialogTitle className="flex items-center gap-3 nh-module-title">
              <span className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
                <Calculator className="size-5" />
              </span>
              Costo promedio actualizado
            </DialogTitle>
            <DialogDescription className="max-w-3xl text-sm leading-relaxed">
              El inventario se actualizó por producto usando el promedio ponderado de la existencia anterior y las unidades recién recibidas. Esta es la operación aplicada en moneda base.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[62vh] space-y-4 overflow-y-auto px-6 py-5">
            {(inventoryCostOperations || []).map((operation, index) => {
              const previousQuantity = Number(operation.previousQuantity || 0);
              const previousUnitCost = Number(operation.previousUnitCost || 0);
              const previousTotalCost = Number(operation.previousTotalCost ?? previousQuantity * previousUnitCost);
              const receivedQuantity = Number(operation.receivedQuantity || 0);
              const receivedUnitCost = Number(operation.receivedUnitCost || 0);
              const receivedSubtotal = Number(operation.receivedSubtotal || 0);
              const receivedTaxAmount = Number(operation.receivedTaxAmount || 0);
              const receivedWithholdingTotal = Number(operation.receivedWithholdingTotal || 0);
              const receivedTotalCost = Number(operation.receivedTotalCost ?? receivedQuantity * receivedUnitCost);
              const finalQuantity = Number(operation.finalQuantity || 0);
              const newAverageCost = Number(operation.newAverageCost || 0);

              return (
                <section key={`${operation.productId}-${index}`} className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
                  <div className="flex flex-col gap-3 border-b border-border/60 bg-muted/[0.18] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="truncate text-base font-black text-foreground">{operation.productName}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">
                        {operation.productCode && <span className="font-mono text-primary">{operation.productCode}</span>}
                        <span>Producto {index + 1} de {inventoryCostOperations?.length || 0}</span>
                      </p>
                    </div>
                    <Badge variant="outline" className="w-fit border-emerald-500/30 bg-emerald-500/10 text-[10px] font-black uppercase tracking-wider text-emerald-600">
                      <CheckCircle2 className="mr-1.5 size-3.5" /> Costo actualizado
                    </Badge>
                  </div>

                  <div className="grid gap-3 p-5 md:grid-cols-[1fr_auto_1fr_auto_1fr] md:items-stretch">
                    <div className="rounded-2xl border border-border/70 bg-background/70 p-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Existencia anterior</p>
                      <p className="mt-3 text-xl font-black tabular-nums">{formatInventoryOperationQuantity(previousQuantity)} uds.</p>
                      <p className="mt-1 text-xs text-muted-foreground">{formatInventoryOperationAmount(previousUnitCost, operation.baseCurrency)} por unidad</p>
                      <p className="mt-2 border-t border-border/50 pt-2 text-xs font-black tabular-nums text-foreground">Valor: {formatInventoryOperationAmount(previousTotalCost, operation.baseCurrency)}</p>
                    </div>

                    <div className="hidden items-center justify-center text-primary md:flex"><ArrowRight className="size-5" /></div>

                    <div className="rounded-2xl border border-primary/25 bg-primary/[0.06] p-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-primary">Entrada recibida</p>
                      <p className="mt-3 text-xl font-black tabular-nums text-primary">+{formatInventoryOperationQuantity(receivedQuantity)} uds.</p>
                      <p className="mt-1 text-xs text-muted-foreground">{formatInventoryOperationAmount(receivedUnitCost, operation.baseCurrency)} por unidad efectivo</p>
                      <p className="mt-2 border-t border-primary/15 pt-2 text-xs font-black tabular-nums text-primary">Valor: {formatInventoryOperationAmount(receivedTotalCost, operation.baseCurrency)}</p>
                    </div>

                    <div className="hidden items-center justify-center text-primary md:flex"><ArrowRight className="size-5" /></div>

                    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.08] p-4">
                      <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">Nuevo resultado</p>
                      <p className="mt-3 text-xl font-black tabular-nums text-emerald-700 dark:text-emerald-400">{formatInventoryOperationQuantity(finalQuantity)} uds.</p>
                      <p className="mt-1 text-xs text-muted-foreground">Nuevo costo promedio por unidad</p>
                      <p className="mt-2 border-t border-emerald-500/20 pt-2 text-sm font-black tabular-nums text-emerald-700 dark:text-emerald-400">{formatInventoryOperationAmount(newAverageCost, operation.baseCurrency)}</p>
                    </div>
                  </div>

                  <div className="mx-5 mb-5 grid gap-2 rounded-2xl border border-primary/20 bg-primary/[0.035] p-4 text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">Subtotal entrada</p>
                      <p className="mt-1 font-black tabular-nums">{formatInventoryOperationAmount(receivedSubtotal, operation.baseCurrency)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">IVA incluido</p>
                      <p className="mt-1 font-black tabular-nums text-rose-500">+{formatInventoryOperationAmount(receivedTaxAmount, operation.baseCurrency)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">Retención aplicada</p>
                      <p className="mt-1 font-black tabular-nums text-amber-600">-{formatInventoryOperationAmount(receivedWithholdingTotal, operation.baseCurrency)}</p>
                    </div>
                    <div className="border-t border-primary/15 pt-2 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                      <p className="text-[9px] font-black uppercase tracking-widest text-primary">Costo efectivo entrada</p>
                      <p className="mt-1 font-black tabular-nums text-primary">{formatInventoryOperationAmount(receivedTotalCost, operation.baseCurrency)}</p>
                    </div>
                  </div>

                  <div className="mx-5 mb-5 rounded-2xl border border-dashed border-primary/30 bg-primary/[0.035] p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <p className="text-[10px] font-black uppercase tracking-widest text-primary">Operación ponderada</p>
                      <p className="text-[10px] font-bold text-muted-foreground">Moneda base: {operation.baseCurrency}{operation.sourceCurrency !== operation.baseCurrency ? ` · entrada ${operation.sourceCurrency} · tasa ${formatExchangeRate(operation.exchangeRate)}` : ''}</p>
                    </div>
                    <p className="mt-3 overflow-x-auto whitespace-nowrap font-mono text-xs font-bold text-foreground">
                      ({formatInventoryOperationQuantity(previousQuantity)} × {formatInventoryOperationAmount(previousUnitCost, operation.baseCurrency)}) + ({formatInventoryOperationQuantity(receivedQuantity)} × {formatInventoryOperationAmount(receivedUnitCost, operation.baseCurrency)})
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      ({formatInventoryOperationAmount(previousTotalCost, operation.baseCurrency)} + {formatInventoryOperationAmount(receivedTotalCost, operation.baseCurrency)}) ÷ {formatInventoryOperationQuantity(finalQuantity)} uds. = <strong className="text-base text-primary">{formatInventoryOperationAmount(newAverageCost, operation.baseCurrency)}</strong>
                    </p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Entrada: {formatInventoryOperationAmount(receivedSubtotal, operation.baseCurrency)} + IVA {formatInventoryOperationAmount(receivedTaxAmount, operation.baseCurrency)} − retención {formatInventoryOperationAmount(receivedWithholdingTotal, operation.baseCurrency)} = <strong className="text-primary">{formatInventoryOperationAmount(receivedTotalCost, operation.baseCurrency)}</strong>
                    </p>
                  </div>

                  {(operation.lines || []).length > 0 && (
                    <div className="border-t border-border/60 px-5 py-4">
                      <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Detalle de entradas consideradas</p>
                      <div className="space-y-2">
                        {operation.lines.map((line, lineIndex) => (
                          <div key={`${operation.productId}-line-${lineIndex}`} className="grid gap-2 rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-xs sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center">
                            <span className="min-w-0 truncate font-bold">{line.description}</span>
                            <span className="tabular-nums text-muted-foreground">{formatInventoryOperationQuantity(line.quantity)} uds.</span>
                            <span className="tabular-nums text-muted-foreground">{formatInventoryOperationAmount(line.baseUnitCost, operation.baseCurrency)}/ud. efectivo</span>
                            <span className="text-right font-black tabular-nums text-foreground">
                              {formatInventoryOperationAmount(line.totalCost, operation.baseCurrency)}
                              <span className="mt-0.5 block text-[10px] font-normal text-muted-foreground">IVA +{formatInventoryOperationAmount(line.sourceTaxAmount, operation.sourceCurrency)} · Ret. -{formatInventoryOperationAmount(line.sourceWithholdingAmount, operation.sourceCurrency)}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <DialogFooter className="border-t border-border/60 bg-muted/[0.12] px-6 py-4">
            <Button className="w-full rounded-xl font-black uppercase tracking-widest sm:w-auto" onClick={() => setInventoryCostOperations(null)}>
              Entendido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingCancelIds !== null}
        onOpenChange={(open) => { if (!open && !cancelLoading) { setPendingCancelIds(null); setCancelReason(''); setCancelReasonAttempted(false); } }}
        title={pendingCancelIds?.length === 1 ? '¿Cancelar recepción?' : `¿Cancelar ${pendingCancelIds?.length ?? ''} recepciones?`}
        description="La recepción se conservará para auditoría, pero quedará cancelada y ya no podrá continuar al inventario. Esta acción no se puede deshacer."
        confirmLabel={pendingCancelIds?.length === 1 ? 'Cancelar recepción' : 'Cancelar recepciones'}
        variant="destructive"
        loading={cancelLoading}
        onConfirm={handleCancelConfirm}
        children={<RequiredReasonField id="purchase-receipt-cancel-reason" label="Motivo de cancelación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} placeholder="Ej.: recepción duplicada, orden cancelada, error del proveedor…" />}
      />
    </div>
  );
}
