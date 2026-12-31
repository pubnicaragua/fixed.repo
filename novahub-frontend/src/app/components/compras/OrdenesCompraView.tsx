import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { usePharmacyFlowEnabled } from '../../hooks/usePharmacyFlowEnabled';
import { PurchaseBoxFields, purchaseDetailsProblem } from './PurchaseBoxFields';
import { useQuery } from '@tanstack/react-query';
import { usePurchaseGeneralSettings } from '../../hooks/usePurchaseGeneralSettings';
import { supplierPriceListsService } from '../../services/supplier-price-lists.service';
import { applyPendingListPrices } from '../../utils/supplierPriceList';
import { SupplierPriceListSelect } from './SupplierPriceListSelect';
import { 
  ClipboardList, Plus, Eye, Trash2, Ban, CheckCircle2, Clock, ChevronLeft, ChevronRight, Pencil, Download, FileText, X, Upload, AlertTriangle, Check, CircleHelp, ArrowRight
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { TaxDetail } from '../ui/TaxSelector';
import { isTaxExempt } from '../../utils/taxUtils';
import { purchaseOrdersService } from '../../services/compras.service';
import { inventoryService } from '../../services/inventario.service';
import { contabilidadService } from '../../services/contabilidad.service';
import { storageService } from '../../services/storage.service';
import type { PurchaseOrder, Supplier, Warehouse } from '../../types';
import type { SalesPaginationControls } from '../../types';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { HorizontalTableScroller } from '../ui/HorizontalTableScroller';
import { useImportPreviewLayout } from '../../hooks/useImportPreviewLayout';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { ImportReviewSummary } from '../ui/ImportReviewSummary';
import { ImportPreviewField, ImportPreviewMobileCard, importPreviewFieldClass } from '../ui/ImportPreviewMobile';
import { VirtualizedImportList, useVirtualizedImportRows } from '../ui/VirtualizedImportList';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { cn } from '../ui/utils';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { OrderCancellationPanel, RequestOrderCancellationButton, useOrderCancellations } from '../ui/OrderCancellation';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { PriceUnlockDialog, PriceUnlockForm } from './PriceUnlock';
import { SupplierOrderCodeField } from './SupplierOrderCodeField';
import { SupplierReferenceFields } from './SupplierReferenceFields';
import { LinkedSalesList } from './LinkedSalesList';
import { PurchaseOrderAdjustDialog, PurchaseOrderRowActions, type PurchaseAdjustMode } from './PurchaseOrderAdjustDialog';
import { generatePurchaseRecordPDF, generatePurchaseListPDF } from '../../utils/purchaseExports';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { SalesListToolbar } from '../ventas/SalesListToolbar';
import { PurchaseVariantPickerModal } from './PurchaseVariantPickerModal';
import { CurrencyValuationAmount } from '../ui/CurrencyValuation';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from './PurchaseAlertsButton';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatDateEs } from '../../utils/dateFormat';
import { formatCurrencyAmount, getCurrencySymbol as resolveCurrencySymbol, formatQuantityNumber } from '../../utils/currency';
import { getPurchaseOrderStatusOption, normalizePurchaseOrderStatus, PURCHASE_ORDER_ACTIONABLE_STATUSES, PURCHASE_ORDER_STATUS_OPTIONS } from '../../utils/purchaseOrderStatus';
import { formatDecimalInput, normalizeDecimalInput } from '../../utils/decimalInput';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { SalesDocumentDetailSheet, type SalesDocumentPanelData } from '../ventas/SalesDocumentDetailSheet';
import { getPurchaseOrderOriginBadge } from '../../utils/document-origin-badges';
import { parseVariantImportWorkbook, type VariantImportCatalog } from '../../utils/variant-import';
import { downloadCanonicalVariantImportTemplate } from '../../utils/variant-import-template';
import { priceListsService } from '../../services/price-lists.service';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { ProductSimilarityAlert } from '../inventory/ProductSimilarityAlert';
import { unitAllowsFractions, useProductCatalogOptions } from '../inventory/ProductCatalogOptions';
import type { SimilarProductGroup, SimilarProductMatch } from '../../services/inventario.service';
import { buildVariantDisplayName } from '../../types/variants';
import { resolveStandardProductPriceLists } from '../../utils/product-price-lists';
import { exportPurchaseOrdersExcel, quantitiesByProduct, quantitySum } from '../../utils/purchaseOrdersExcel';
import { Combobox } from '../ui/Combobox';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { firstReadable } from '../../utils/displayText';
import { DEFAULT_EXCHANGE_RATE } from '../../utils/currency';
import { SingleWarehouseGate } from '../ui/SingleWarehouseGate';
import { roundDecimal } from '../../utils/currency';
import { normalizePurchaseOrderQuantity } from '../../utils/purchaseOrderQuantity';
import { useSingleFlight } from '../../hooks/useSingleFlight';

interface Props {
  data: PurchaseOrder[];
  summarySearch?: string;
  loading: boolean;
  onRefresh: () => void;
  supplierCatalog?: Supplier[];
  warehouseCatalog?: Warehouse[];
  selectedBranchId?: string;
  productCatalog?: any[];
  productCategories?: any[];
  isSidebarCollapsed?: boolean;
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  onStatusChange?: (value: string) => void;
  purchaseAlert?: PurchaseAlertDetail;
  targetId?: string | null;
  onClearTargetId?: () => void;
  initialStatus?: string;
  prefillDoc?: Partial<PurchaseOrder> | null;
  onPrefillHandled?: () => void;
  onApprovedToReceipt?: (receipt?: any) => void;
}

const MAX_EVIDENCE_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_EVIDENCE_FILE_BYTES = 10 * 1024 * 1024;

const isPurchaseOrderInProcess = (status: unknown) => normalizePurchaseOrderStatus(status) === 'IN_PROCESS';

const getPurchaseOrderItemDisplayName = (item: any) => {
  const productId = String(item?.productId || '').trim();
  const candidates = item?.productId
    ? [item.name, item.description, item.code]
    : [item.description, item.name, item.code];
  return candidates
    .map((value) => String(value || '').trim())
    .find((value) => value && value.toLowerCase() !== productId.toLowerCase())
    || 'Producto sin nombre';
};

type PurchaseImportRow = {
  sku: string;
  productId?: string;
  variantId?: string;
  skuResolution?: 'LINK_EXISTING' | 'MANUAL';
  similarityResolution?: 'USE_EXISTING' | 'CREATE_NEW';
  similarityProductId?: string;
  description: string;
  brand?: string;
  attributes?: Array<{ attributeName?: string; name?: string; value: string }>;
  commercialNoteSnapshot?: string | null;
  unit?: string;
  category: string;
  categoryId?: string;
  quantity: string | number;
  unitPrice: string | number;
  taxType: string;
  taxBase?: string | number;
  taxRate: string | number;
  taxAmount?: number;
  withholdingType: string;
  withholdingBase?: string | number;
  withholdingRate: string | number;
  withholdingTotal?: number;
  currentStock?: number;
  _hasError?: boolean;
  _errorMessage?: string;
  _hasWarning?: boolean;
  _warningMessage?: string;
  _skuStatus?: 'found' | 'missing' | 'duplicate';
  _skuMessage?: string;
  variantLabel?: string;
  parentProductCode?: string;
  _importProductCode?: string;
  _importVariantSku?: string;
  _advanced?: boolean;
};

type PurchaseImportPreviewEntry =
  | {
      kind: 'parent';
      key: string;
      parentCode: string;
      parentName: string;
      variantIndices: number[];
      totalQuantity: number;
    }
  | {
      kind: 'row';
      key: string;
      rowIndex: number;
      parentKey?: string;
    };

type ImportCatalogOption = {
  id?: string;
  code: string;
  name: string;
  rate: number;
  baseCalculation?: string;
  isActive?: boolean;
};

const getCurrencyLabel = (currency?: string) => {
  const normalized = String(currency || 'NIO').toUpperCase();
  return normalized === 'USD' ? 'USD · Dólares' : 'NIO · Córdobas';
};

const getCurrencySymbol = (currency?: string) => resolveCurrencySymbol(currency || 'NIO');

const normalizePurchaseCurrency = (currency?: string): 'NIO' | 'USD' => String(currency || 'NIO').toUpperCase() === 'USD' ? 'USD' : 'NIO';

const normalizeSimilarityInputKey = (value: unknown) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .replace(/\s+/g, ' ')
  .toLowerCase();

const convertPurchaseAmount = (amount: unknown, fromCurrency: string, toCurrency: string, rate: number) => {
  const value = Number(amount);
  if (!Number.isFinite(value) || normalizePurchaseCurrency(fromCurrency) === normalizePurchaseCurrency(toCurrency)) return Number.isFinite(value) ? value : 0;
  const safeRate = Number(rate) > 0 ? Number(rate) : DEFAULT_EXCHANGE_RATE;
  return normalizePurchaseCurrency(fromCurrency) === 'USD' ? value * safeRate : value / safeRate;
};

const FALLBACK_IMPORT_TAX_OPTIONS: ImportCatalogOption[] = [
  { code: 'GRAVADO', name: 'IVA gravado', rate: 15 },
  { code: 'EXENTO', name: 'IVA exento', rate: 0 },
  { code: 'EXONERADO', name: 'IVA exonerado', rate: 0 },
  { code: 'NO_GRAVADO', name: 'IVA no gravado', rate: 0 },
  { code: 'NO_SUJETO', name: 'IVA no sujeto', rate: 0 },
  { code: 'TASA_ESPECIAL', name: 'IVA tasa especial', rate: 7 },
  { code: 'ISC_APLICABLE', name: 'ISC aplicable', rate: 0 },
];

const FALLBACK_IMPORT_WITHHOLDING_OPTIONS: ImportCatalogOption[] = [
  { code: 'IR_BIENES_1', name: 'IR bienes 1%', rate: 1 },
  { code: 'IR_BIENES_2', name: 'IR bienes 2%', rate: 2 },
  { code: 'IR_3', name: 'IR 3%', rate: 3 },
  { code: 'IR_SERVICIOS_2', name: 'IR servicios 2%', rate: 2 },
  { code: 'IR_HONORARIOS_10', name: 'IR honorarios 10%', rate: 10 },
  { code: 'IR_ALQUILERES_15', name: 'IR alquileres 15%', rate: 15 },
  { code: 'IR_OTROS_20', name: 'IR otros 20%', rate: 20 },
  { code: 'IR_5', name: 'IR 5%', rate: 5 },
  { code: 'IR_10', name: 'IR 10%', rate: 10 },
  { code: 'IR_15', name: 'IR 15%', rate: 15 },
  { code: 'IR_20', name: 'IR 20%', rate: 20 },
  { code: 'IR_25', name: 'IR 25%', rate: 25 },
  { code: 'IVA_RET_1', name: 'IVA retención 1%', rate: 1 },
  { code: 'IVA_RET_2', name: 'IVA retención 2%', rate: 2 },
  { code: 'IVA_RET_3', name: 'IVA retención 3%', rate: 3 },
  { code: 'IVA_RET_4', name: 'IVA retención 4%', rate: 4 },
  { code: 'IVA_RET_5', name: 'IVA retención 5%', rate: 5 },
];

const FALLBACK_PURCHASE_PRICE_LISTS = [
  { code: 'RETAIL', name: 'Minorista' },
  { code: 'WHOLESALE', name: 'Mayorista' },
  { code: 'DISTRIBUTOR', name: 'Distribuidor' },
];

interface PurchaseImportPreviewProps {
  rows: PurchaseImportRow[];
  products?: any[];
  fileName: string;
  isSidebarCollapsed?: boolean;
  importing: boolean;
  progress: number;
  currency: string;
  importCurrency: string;
  warehouseName?: string;
  conversionRate?: number;
  categoryOptions: any[];
  exchangeRate?: number;
  taxOptions: ImportCatalogOption[];
  withholdingOptions: ImportCatalogOption[];
  onRowUpdate: (index: number, field: keyof PurchaseImportRow, value: any) => void;
  onCategoryChange: (index: number, categoryId: string, categoryName?: string) => void;
  onCreateCategory: (name: string) => Promise<any>;
  onImportCurrencyChange: (currency: string) => void;
  onDownloadErrors: () => void;
  onConfirm: () => void;
  onBack: () => void;
  similarityPendingCount?: number;
  onReviewSimilarities?: () => void;
  salePriceCount?: number;
  salePriceLists?: string[];
  hasAdvancedCatalog?: boolean;
}

function PurchaseImportPreview({ rows, products = [], fileName, isSidebarCollapsed = true, importing, progress, currency, importCurrency, warehouseName, conversionRate, categoryOptions, exchangeRate, taxOptions, withholdingOptions, onRowUpdate, onCategoryChange, onCreateCategory, onImportCurrencyChange, onDownloadErrors, onConfirm, onBack, similarityPendingCount = 0, onReviewSimilarities, salePriceCount = 0, salePriceLists = [], hasAdvancedCatalog = false }: PurchaseImportPreviewProps) {
  useImportPreviewLayout();
  const { units: measureUnits } = useProductCatalogOptions();
  const importRowAllowsFractions = (row: PurchaseImportRow) => {
    const unit = products.find((product) => String(product?.id) === String(row.productId))?.unit || row.unit;
    return unitAllowsFractions(unit, measureUnits);
  };
  const validRows = rows.filter((row) => !row._hasError).length;
  const errorRows = rows.filter((row) => row._hasError).length;
  const warningRows = rows.filter((row) => !row._hasError && row._hasWarning).length;
  const issueRows = rows.filter((row) => row._hasError || row._hasWarning).length;
  const currencyCode = String(currency || 'NIO').toUpperCase();
  const importCurrencyCode = String(importCurrency || currencyCode).toUpperCase();
  const currencySymbol = getCurrencySymbol(currencyCode);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categoryRowIndex, setCategoryRowIndex] = useState<number | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [locallyCreatedCategories, setLocallyCreatedCategories] = useState<any[]>([]);
  const availableCategoryOptions = useMemo(() => {
    const byId = new Map<string, any>();
    [...categoryOptions, ...locallyCreatedCategories].forEach((category: any) => {
      const key = String(category?.id || category?.name || '').trim().toLowerCase();
      if (key) byId.set(key, category);
    });
    return [...byId.values()];
  }, [categoryOptions, locallyCreatedCategories]);
  const categoryComboboxOptions = useMemo(() => availableCategoryOptions
    .filter((category: any) => category.isActive !== false && category.id)
    .map((category: any) => ({
      value: String(category.id),
      label: String(category.name || category.id),
      description: category.type === 'SERVICE' ? 'Servicio' : 'Producto',
    })), [availableCategoryOptions]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const [collapsedParentKeys, setCollapsedParentKeys] = useState<Set<string>>(() => new Set());
  const gridTemplate = '32px 220px 300px 250px 180px 160px 96px 112px 128px 160px 112px 96px 112px 160px 112px 96px 128px';
  const previewEntries = useMemo<PurchaseImportPreviewEntry[]>(() => {
    const entries: PurchaseImportPreviewEntry[] = [];
    const parentEntries = new Map<string, Extract<PurchaseImportPreviewEntry, { kind: 'parent' }>>();

    rows.forEach((row, rowIndex) => {
      const parentCode = String(row.parentProductCode || '').trim();
      const variantLabel = String(row.variantLabel || '').trim();
      if (!row._advanced || !variantLabel) {
        entries.push({ kind: 'row', key: `row:${rowIndex}`, rowIndex });
        return;
      }

      const suffix = ` · ${variantLabel}`;
      const parentName = String(row.description || '').endsWith(suffix)
        ? String(row.description || '').slice(0, -suffix.length).trim()
        : String(row.description || '').trim() || parentCode || 'Producto padre';
      const groupKey = `parent:${(parentCode || parentName).toLowerCase()}`;
      let parent = parentEntries.get(groupKey);
      if (!parent) {
        parent = {
          kind: 'parent',
          key: groupKey,
          parentCode,
          parentName,
          variantIndices: [],
          totalQuantity: 0,
        };
        parentEntries.set(groupKey, parent);
        entries.push(parent);
      }
      parent.variantIndices.push(rowIndex);
      parent.totalQuantity += Math.max(0, Number(row.quantity) || 0);
    });

    return entries;
  }, [rows]);
  const groupedParents = previewEntries.filter((entry): entry is Extract<PurchaseImportPreviewEntry, { kind: 'parent' }> => entry.kind === 'parent');
  const visiblePreviewEntries = useMemo(() => previewEntries.flatMap((entry) => {
    if (entry.kind === 'row') return [entry];
    if (collapsedParentKeys.has(entry.key)) return [entry];
    return [entry, ...entry.variantIndices.map((rowIndex) => ({
      kind: 'row' as const,
      key: `${entry.key}:row:${rowIndex}`,
      rowIndex,
      parentKey: entry.key,
    }))];
  }), [collapsedParentKeys, previewEntries]);
  const hasGroupedVariants = groupedParents.length > 0;
  const allParentsExpanded = hasGroupedVariants && groupedParents.every((entry) => !collapsedParentKeys.has(entry.key));
  const allParentsCollapsed = hasGroupedVariants && groupedParents.every((entry) => collapsedParentKeys.has(entry.key));
  const tableVirtualizer = useVirtualizedImportRows(visiblePreviewEntries.length, tableScrollRef, 78, { overscan: 2 });

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => tableVirtualizer.measure());
    return () => window.cancelAnimationFrame(frame);
  }, [tableVirtualizer, visiblePreviewEntries]);

  const toggleParent = (key: string) => {
    setCollapsedParentKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const setAllParentsExpanded = (expanded: boolean) => {
    setCollapsedParentKeys(expanded ? new Set() : new Set(groupedParents.map((entry) => entry.key)));
  };

  const openCategoryDialog = (index: number, initialName: string) => {
    setCategoryRowIndex(index);
    setNewCategoryName(initialName.trim());
    setCategoryDialogOpen(true);
  };

  const handleCreateCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) {
      toast.error('El nombre de la categoría es requerido');
      return;
    }
    if (availableCategoryOptions.some((category: any) => String(category.name || '').trim().toLowerCase() === name.toLowerCase())) {
      toast.error('Esa categoría ya existe; selecciónala en la fila');
      return;
    }
    setCreatingCategory(true);
    try {
      const created = await onCreateCategory(name);
      setLocallyCreatedCategories((current) => [...current.filter((category: any) => String(category.id) !== String(created?.id)), created]);
      if (categoryRowIndex !== null && created?.id) onCategoryChange(categoryRowIndex, String(created.id), String(created.name || name));
      toast[created?.wasExisting ? 'warning' : 'success'](created?.wasExisting
        ? `La categoría "${created?.name || name}" ya existía. Se seleccionó la existente.`
        : `Categoría "${created?.name || name}" creada y asignada`);
      setCategoryDialogOpen(false);
      setNewCategoryName('');
      setCategoryRowIndex(null);
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo crear la categoría');
    } finally {
      setCreatingCategory(false);
    }
  };

  const renderMobileParent = (entry: Extract<PurchaseImportPreviewEntry, { kind: 'parent' }>) => {
    const expanded = !collapsedParentKeys.has(entry.key);
    return (
      <article className="mb-2 min-w-0 rounded-2xl border-2 border-primary/25 bg-primary/5 p-3 pb-4 shadow-sm">
        <button
          type="button"
          className="flex w-full min-w-0 items-start gap-3 text-left"
          aria-expanded={expanded}
          aria-label={`${expanded ? 'Contraer' : 'Expandir'} producto padre ${entry.parentName}`}
          onClick={() => toggleParent(entry.key)}
          disabled={importing}
        >
          <ChevronRight className={cn('mt-0.5 size-5 shrink-0 text-primary transition-transform', expanded && 'rotate-90')} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-[9px] font-black uppercase tracking-[0.16em] text-primary">Producto padre</span>
              <Badge variant="outline" className="border-primary/25 bg-background text-[9px] font-black text-primary">{entry.variantIndices.length} variantes</Badge>
            </span>
            <span className="mt-1 block break-words text-sm font-black text-foreground">{entry.parentName}</span>
            <span className="mt-1 block break-words font-mono text-[10px] text-muted-foreground">{entry.parentCode || 'Código padre no indicado'} · {entry.totalQuantity} unidades solicitadas</span>
          </span>
          <span className="shrink-0 text-[10px] font-bold text-primary">{expanded ? 'Contraer' : 'Expandir'}</span>
        </button>
        {expanded && <p className="mt-3 border-t border-primary/15 pt-3 pl-8 text-[11px] text-muted-foreground">Las variantes de este producto se muestran debajo como líneas de compra. El padre solo organiza la vista y no se agregará como una línea adicional.</p>}
      </article>
    );
  };

  const renderMobileCard = (row: PurchaseImportRow, index: number) => {
    const tax = calcItemTax(row);
    const withholding = calcItemWithholding(row);
    const taxValue = String(row.taxType || 'GRAVADO').toUpperCase();
    const withholdingValue = String(row.withholdingType || 'NONE').toUpperCase();
    const matchingCategory = availableCategoryOptions.find((category: any) => String(category.id) === String(row.categoryId)) || availableCategoryOptions.find((category: any) => String(category.name || '').trim().toLowerCase() === String(row.category || '').trim().toLowerCase());
    const categoryValue = row.categoryId || matchingCategory?.id || '__none__';
    const skuLinked = row._skuStatus === 'found' && row.skuResolution !== 'MANUAL';
    const card = (
      <ImportPreviewMobileCard index={index} title={row.description || row.sku} error={row._hasError ? row._errorMessage || row._skuMessage || 'Fila con errores' : undefined} warning={row._hasWarning ? row._warningMessage || 'Revisar fila' : undefined}>
        <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <ImportPreviewField label="SKU / variante"><div className="space-y-1"><Input title={row.sku} value={row.sku} onChange={(event) => onRowUpdate(index, 'sku', event.target.value)} className={`${importPreviewFieldClass} font-mono ${row._skuStatus === 'duplicate' ? 'border-red-500' : row._skuStatus === 'missing' ? 'border-amber-500' : ''}`} disabled={importing} />{row.variantLabel && <p className="break-words text-[10px] font-bold leading-4 text-primary" title={`Producto padre: ${row.parentProductCode || '—'}`}>Variante: {row.variantLabel}</p>}</div></ImportPreviewField>
          <ImportPreviewField label="Stock actual"><div className="flex h-9 items-center rounded-lg border border-border/60 bg-muted/20 px-3 text-xs font-black text-primary">{row.currentStock ?? '—'}</div></ImportPreviewField>
          <ImportPreviewField label="Aviso / vínculo" className="sm:col-span-2"><div className="space-y-2"><p className={`break-words text-xs ${row._hasError ? 'text-red-500' : row._hasWarning ? 'text-amber-500' : 'text-emerald-500'}`}>{row._errorMessage || row._warningMessage || row._skuMessage || 'Correcto'}</p>{row._skuStatus === 'found' && <select aria-label={`Resolución de SKU ${row.sku}`} value={skuLinked ? 'LINK_EXISTING' : 'MANUAL'} onChange={(event) => onRowUpdate(index, 'skuResolution', event.target.value)} className={importPreviewFieldClass} disabled={importing}><option value="LINK_EXISTING">Vincular producto existente</option><option value="MANUAL">Crear producto nuevo</option></select>}</div></ImportPreviewField>
          <ImportPreviewField label="Descripción *" className="sm:col-span-2"><Input value={row.description} onChange={(event) => onRowUpdate(index, 'description', event.target.value)} className={`${importPreviewFieldClass} ${!row.description ? 'border-red-500' : ''}`} disabled={importing} /></ImportPreviewField>
          <ImportPreviewField label="Notas"><div><Input value={row.commercialNoteSnapshot || ''} maxLength={100} onChange={(event) => onRowUpdate(index, 'commercialNoteSnapshot', event.target.value)} className={importPreviewFieldClass} disabled={importing} /><p className="mt-1 text-[10px] text-muted-foreground">{Array.from(row.commercialNoteSnapshot || '').length}/100</p></div></ImportPreviewField>
          <ImportPreviewField label="Categoría" className="sm:col-span-2"><div className="flex min-w-0 items-center gap-1"><Combobox options={categoryComboboxOptions} value={categoryValue === '__none__' ? '' : String(categoryValue)} onChange={(value) => onCategoryChange(index, value, categoryComboboxOptions.find((option) => option.value === value)?.label)} placeholder={row.category ? `No existe: ${row.category}` : 'Seleccionar categoría *'} searchPlaceholder="Buscar categoría..." emptyMessage="No se encontró la categoría" maxVisibleOptions={100} ariaLabel={`Categoría de ${row.sku || `fila ${index + 1}`}`} className={`${importPreviewFieldClass} min-w-0 flex-1 ${row._hasError ? 'border-red-500' : matchingCategory ? '' : 'border-amber-500/70 text-amber-700'}`} contentClassName="z-[80] w-[min(24rem,calc(100vw-2rem))]" disabled={importing} /><Button type="button" variant="outline" size="sm" className="size-9 shrink-0 rounded-lg border-amber-500/50 p-0 text-amber-600" title="Crear esta categoría" aria-label="Crear esta categoría" onClick={() => openCategoryDialog(index, row.category || '')} disabled={importing}><Plus className="size-3.5" /></Button></div></ImportPreviewField>
          <ImportPreviewField label="Cantidad"><Input type="number" min={1} showStepper stepperWrapperClassName="w-full" step={importRowAllowsFractions(row) ? 'any' : '1'} numericKind={importRowAllowsFractions(row) ? 'decimal' : 'integer'} value={row.quantity} onChange={(event) => onRowUpdate(index, 'quantity', event.target.value === '' ? '' : String(normalizePurchaseOrderQuantity(event.target.value, importRowAllowsFractions(row))))} onBlur={(event) => onRowUpdate(index, 'quantity', String(normalizePurchaseOrderQuantity(event.target.value, importRowAllowsFractions(row))))} className={`${importPreviewFieldClass} pr-9 text-right`} disabled={importing} /></ImportPreviewField>
          <ImportPreviewField label={`Costo unitario de compra (${currencySymbol})`}><Input type="text" inputMode="decimal" value={formatInputNumber(row.unitPrice)} onChange={(event) => onRowUpdate(index, 'unitPrice', normalizePurchaseDecimalInput(event.target.value))} className={`${importPreviewFieldClass} text-right`} disabled={importing} currencyPrecision /></ImportPreviewField>
          <ImportPreviewField label="Tipo IVA"><select value={taxValue} onChange={(event) => onRowUpdate(index, 'taxType', event.target.value)} className={importPreviewFieldClass} disabled={importing}><option value="">Seleccionar IVA</option>{taxOptions.filter((option) => option.isActive !== false).map((option) => <option key={option.code} value={option.code}>{option.name} ({option.rate}%)</option>)}</select></ImportPreviewField>
          <ImportPreviewField label={`Base IVA (${currencySymbol})`}><Input type="text" inputMode="decimal" value={formatInputNumber(isTaxExempt(taxValue) ? 0 : tax.taxBase)} readOnly className={`${importPreviewFieldClass} bg-muted/35 text-right text-muted-foreground`} currencyPrecision /></ImportPreviewField>
          <ImportPreviewField label="IVA %"><Input type="text" inputMode="decimal" value={formatDecimalInput(tax.taxRate, 2)} readOnly className={`${importPreviewFieldClass} bg-muted/35 text-right text-muted-foreground`} /></ImportPreviewField>
          <ImportPreviewField label={`Monto IVA (${currencySymbol})`}><div className="flex h-9 items-center justify-end rounded-lg border border-border/60 bg-muted/20 px-3 text-xs font-bold text-rose-500">{formatCurrencyAmount(tax.taxAmount, currencyCode)}</div></ImportPreviewField>
          <ImportPreviewField label="Retención" className="sm:col-span-2"><select value={withholdingValue} onChange={(event) => onRowUpdate(index, 'withholdingType', event.target.value)} className={importPreviewFieldClass} disabled={importing}><option value="NONE">0 · Sin retención</option>{withholdingOptions.filter((option) => option.isActive !== false && option.code !== 'NONE').map((option) => <option key={option.code} value={option.code}>{option.name} ({option.rate}%)</option>)}</select></ImportPreviewField>
          <ImportPreviewField label={`Base ret. (${currencySymbol})`}><Input type="text" inputMode="decimal" value={formatInputNumber(withholdingValue === 'NONE' ? 0 : withholding.withholdingBase)} readOnly className={`${importPreviewFieldClass} bg-muted/35 text-right text-muted-foreground`}  currencyPrecision/></ImportPreviewField>
          <ImportPreviewField label="Ret. %"><Input type="text" inputMode="decimal" value={formatDecimalInput(withholding.withholdingRate, 2)} readOnly className={`${importPreviewFieldClass} bg-muted/35 text-right text-muted-foreground`} /></ImportPreviewField>
          <ImportPreviewField label={`Monto ret. (${currencySymbol})`}><div className="flex h-9 items-center justify-end rounded-lg border border-border/60 bg-muted/20 px-3 text-xs font-bold text-amber-600">{formatCurrencyAmount(withholding.withholdingTotal, currencyCode)}</div></ImportPreviewField>
        </div>
      </ImportPreviewMobileCard>
    );
    return row.variantLabel
      ? <div className="ml-2 min-w-0 border-l-2 border-primary/25 pl-3"><p className="mb-2 break-words text-[10px] font-black uppercase tracking-[0.12em] text-primary">Variante de {row.parentProductCode || 'producto padre'}</p>{card}</div>
      : card;
  };

  return (
    <div data-import-preview-shell="true" className={`fixed inset-y-0 right-0 left-0 z-40 flex h-dvh min-h-0 flex-col overflow-hidden bg-background p-2.5 sm:p-4 ${isSidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-[270px]'}`}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 sm:gap-3">
        <div className="flex flex-col gap-2 border-b border-border/50 pb-2.5 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-primary">Importación de ítems</p>
            <h2 className="nh-module-title mt-1">Previsualizar productos</h2>
            <p className="mt-1 text-sm text-muted-foreground">Revisa y corrige los productos antes de agregarlos a esta orden de compra.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-primary/20 bg-primary/5 px-2.5 py-1.5 text-[11px] shadow-sm">
            <span className="font-black uppercase tracking-wider text-primary">Moneda de la orden</span>
            <Badge variant="outline" className="border-primary/30 bg-background font-black text-primary">{getCurrencyLabel(currencyCode)}</Badge>
            <span className="text-muted-foreground">Tasa: <b className="text-foreground">{currencyCode === 'NIO' ? '1.00' : Number(exchangeRate || 1).toFixed(2)} C$/$</b></span>
            <span className="h-4 w-px bg-primary/20" />
            <label className="font-black uppercase tracking-wider text-primary" htmlFor="purchase-import-currency">Moneda del archivo</label>
            <select
              id="purchase-import-currency"
              value={importCurrencyCode}
              onChange={(event) => onImportCurrencyChange(event.target.value)}
              disabled={importing}
              className="h-7 rounded-lg border-2 border-primary/25 bg-background px-2 text-[11px] font-bold uppercase shadow-sm outline-none focus:border-primary"
            >
              <option value="NIO">NIO · Córdobas</option>
              <option value="USD">USD · Dólares</option>
            </select>
            {importCurrencyCode !== currencyCode && <span className="text-muted-foreground">Se convirtió a {currencyCode === 'NIO' ? 'C$' : '$'} · tasa {Number(conversionRate || exchangeRate || 1).toFixed(2)} C$/$</span>}
            <span className="h-4 w-px bg-primary/20" />
            <span className="font-black uppercase tracking-wider text-primary">Bodega destino</span>
            <Badge variant="outline" className="max-w-full truncate border-primary/30 bg-background font-black text-primary" title={warehouseName || undefined}>{warehouseName || 'La seleccionada en la orden'}</Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/20 px-3 py-2 text-sm">
          <div className="min-w-0">
            <p className="font-semibold break-words">Archivo: {fileName}</p>
            <p className="text-xs text-muted-foreground">Los errores se omitirán. Las advertencias se mostrarán antes de confirmar.</p>
          </div>
          <Button variant="outline" size="sm" onClick={onDownloadErrors} disabled={issueRows === 0}>
            <Download className="mr-2 size-3.5" /> Descargar incidencias
          </Button>
        </div>

        <ImportReviewSummary total={rows.length} valid={validRows} skipped={errorRows} warnings={warningRows} entityLabel={hasGroupedVariants ? 'variantes (líneas)' : 'productos'} compact />

        {hasAdvancedCatalog && (salePriceCount > 0 ? (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-800 dark:text-emerald-200">
            <p className="font-black">Precios de venta incluidos: {salePriceCount}</p>
            <p className="mt-1">Listas: {salePriceLists.join(' · ')}. Se crearán en Inventario al recepcionar para usarlas en Caja.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-200">
            <p className="font-black">El archivo no incluye precios de venta.</p>
            <p className="mt-1">Los productos nuevos llegarán a Inventario sin listas para Caja. Completa la hoja Precios antes de confirmar.</p>
          </div>
        ))}

        {similarityPendingCount > 0 && (
          <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs" role="alert">
            <div className="min-w-0">
              <p className="font-black text-amber-800 dark:text-amber-200">Hay {similarityPendingCount} coincidencia(s) pendiente(s) por revisar.</p>
              <p className="mt-0.5 text-amber-700 dark:text-amber-300">Selecciona el producto existente o resuelve cada alerta antes de agregarlo a la orden.</p>
            </div>
            <Button type="button" variant="outline" size="sm" className="shrink-0 border-amber-500/50 text-amber-800 dark:text-amber-200" onClick={onReviewSimilarities} disabled={importing || !onReviewSimilarities}>
              Revisar coincidencias
            </Button>
          </section>
        )}

        {hasGroupedVariants && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs">
            <p className="min-w-0 flex-1 text-muted-foreground"><span className="font-black text-foreground">Catálogo agrupado:</span> {groupedParents.length} producto(s) padre · {rows.filter((row) => row._advanced && row.variantLabel).length} variante(s). El padre es informativo; solo sus variantes se agregarán a la orden.</p>
            <div className="flex shrink-0 gap-2">
              <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]" onClick={() => setAllParentsExpanded(true)} disabled={importing || allParentsExpanded}>Expandir todos</Button>
              <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]" onClick={() => setAllParentsExpanded(false)} disabled={importing || allParentsCollapsed}>Contraer todos</Button>
            </div>
          </div>
        )}

        <div className="hidden min-h-0 min-w-0 flex-1 sm:flex">
        <HorizontalTableScroller scrollRef={tableScrollRef} scrollBehavior="auto" compact className="min-h-0 min-w-0 flex-1" tableClassName="overflow-x-auto overflow-y-auto scrollbar-overlay" label="Desplazamiento horizontal · usa la barra inferior o las flechas">
          <Table containerClassName="!max-w-none !overflow-visible" containerStyle={{ width: '2500px', minWidth: '2500px', maxWidth: 'none' }} className="block w-[2500px] min-w-[2500px]">
            <TableHeader className="sticky top-0 z-10 block !bg-white shadow-sm dark:!bg-black">
              <TableRow style={{ display: 'grid', gridTemplateColumns: gridTemplate }}>
                <TableHead className="w-8 text-[10px] uppercase text-slate-900 dark:text-white"></TableHead>
                <TableHead className="w-56 text-[10px] uppercase text-slate-900 dark:text-white">SKU / variante</TableHead>
                <TableHead className="min-w-[300px] text-[10px] uppercase text-slate-900 dark:text-white">Aviso / vínculo</TableHead>
                <TableHead className="min-w-[240px] text-[10px] uppercase text-slate-900 dark:text-white">Descripción</TableHead>
                <TableHead className="w-44 text-[10px] uppercase text-slate-900 dark:text-white">Notas</TableHead>
                <TableHead className="w-40 text-[10px] uppercase text-slate-900 dark:text-white">Categoría</TableHead>
                <TableHead className="w-24 text-right text-[10px] uppercase text-slate-900 dark:text-white">Stock actual</TableHead>
                <TableHead className="w-28 text-right text-[10px] uppercase text-slate-900 dark:text-white">Cantidad</TableHead>
                <TableHead className="w-32 text-right text-[10px] uppercase text-slate-900 dark:text-white">Costo unitario de compra ({currencySymbol})</TableHead>
                <TableHead className="w-40 text-[10px] uppercase text-slate-900 dark:text-white">Tipo IVA</TableHead>
                <TableHead className="w-28 text-right text-[10px] uppercase text-slate-900 dark:text-white">Base IVA ({currencySymbol})</TableHead>
                <TableHead className="w-24 text-right text-[10px] uppercase text-slate-900 dark:text-white">IVA %</TableHead>
                <TableHead className="w-28 text-right text-[10px] uppercase text-slate-900 dark:text-white">Monto IVA ({currencySymbol})</TableHead>
                <TableHead className="w-40 text-[10px] uppercase text-slate-900 dark:text-white">Retención</TableHead>
                <TableHead className="w-28 text-right text-[10px] uppercase text-slate-900 dark:text-white">Base ret. ({currencySymbol})</TableHead>
                <TableHead className="w-24 text-right text-[10px] uppercase text-slate-900 dark:text-white">Ret. %</TableHead>
                <TableHead className="w-32 text-right text-[10px] uppercase text-slate-900 dark:text-white">Monto ret. ({currencySymbol})</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody style={{ display: 'block', position: 'relative', height: tableVirtualizer.getTotalSize() }}>
              {tableVirtualizer.getVirtualItems().map((virtualRow) => {
                const entry = visiblePreviewEntries[virtualRow.index];
                if (!entry) return null;
                if (entry.kind === 'parent') {
                  const expanded = !collapsedParentKeys.has(entry.key);
                  return (
                    <TableRow key={entry.key} ref={tableVirtualizer.measureElement} data-index={virtualRow.index} style={{ display: 'grid', gridTemplateColumns: gridTemplate, position: 'absolute', left: 0, top: 0, width: '100%', height: '76px', boxSizing: 'border-box', transform: `translateY(${virtualRow.start}px)` }} className="border-b-2 border-background bg-primary/5">
                      <TableCell colSpan={17} style={{ gridColumn: '1 / -1', width: '100%' }} className="p-0 whitespace-normal">
                        <button type="button" className="grid h-[72px] w-full min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-expanded={expanded} aria-label={`${expanded ? 'Contraer' : 'Expandir'} producto padre ${entry.parentName}`} onClick={() => toggleParent(entry.key)} disabled={importing}>
                          <ChevronRight className={cn('size-5 shrink-0 text-primary transition-transform', expanded && 'rotate-90')} aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className="text-[10px] font-black uppercase tracking-[0.16em] text-primary">Producto padre</span>
                              <span className="break-words font-mono text-xs font-bold text-foreground">{entry.parentCode || 'Código padre no indicado'}</span>
                              <Badge variant="outline" className="border-primary/25 bg-background text-[10px] font-black text-primary">{entry.variantIndices.length} variantes</Badge>
                              <span className="text-[10px] font-bold text-muted-foreground">{entry.totalQuantity} unidades solicitadas</span>
                            </span>
                            <span className="mt-1 block break-words text-sm font-black text-foreground">{entry.parentName}</span>
                          </span>
                          <span className="shrink-0 text-[10px] font-bold text-primary">{expanded ? 'Contraer' : 'Expandir'}</span>
                        </button>
                      </TableCell>
                    </TableRow>
                  );
                }

                const index = entry.rowIndex;
                const row = rows[index];
                if (!row) return null;
                const tax = calcItemTax(row);
                const withholding = calcItemWithholding(row);
                const taxValue = String(row.taxType || 'GRAVADO').toUpperCase();
                const withholdingValue = String(row.withholdingType || 'NONE').toUpperCase();
                const taxOptionExists = taxOptions.some((option) => option.code === taxValue);
                const withholdingOptionExists = withholdingOptions.some((option) => option.code === withholdingValue);
                const skuLinked = row._skuStatus === 'found' && row.skuResolution !== 'MANUAL';

                const matchingCategory = availableCategoryOptions.find((category: any) => String(category.id) === String(row.categoryId))
                  || availableCategoryOptions.find((category: any) => String(category.name || '').trim().toLowerCase() === String(row.category || '').trim().toLowerCase());
                const categoryValue = row.categoryId || matchingCategory?.id || '__none__';

                return (
                <TableRow key={entry.key} ref={tableVirtualizer.measureElement} data-index={virtualRow.index} style={{ display: 'grid', gridTemplateColumns: gridTemplate, position: 'absolute', left: 0, top: 0, width: '100%', height: entry.parentKey ? '78px' : undefined, boxSizing: 'border-box', transform: `translateY(${virtualRow.start}px)` }} className={cn('border-b-2 border-border/70 transition-colors hover:bg-muted/20', row._hasError ? 'bg-red-500/10' : row._hasWarning ? 'bg-amber-500/5' : 'bg-background')}>
                  <TableCell className={entry.parentKey ? 'border-l-2 border-primary/30 pl-3' : ''}>{row._hasError ? <AlertTriangle className="size-4 text-red-500" /> : row._hasWarning ? <AlertTriangle className="size-4 text-amber-500" /> : <Check className="size-4 text-emerald-500" />}</TableCell>
                  <TableCell className="p-1 align-top"><div className="flex min-w-[220px] flex-col gap-1"><Input title={row.sku} value={row.sku} onChange={(event) => onRowUpdate(index, 'sku', event.target.value)} className={`h-8 text-xs font-mono ${row._skuStatus === 'duplicate' ? 'border-red-500' : row._skuStatus === 'missing' ? 'border-amber-500' : ''}`} />{row.variantLabel && <span className="break-words text-[10px] font-bold leading-4 text-primary" title={`Producto padre: ${row.parentProductCode || '—'}`}>Variante: {row.variantLabel}</span>}</div></TableCell>
                  <TableCell className="p-1 align-top text-xs"><div className="flex min-w-[280px] flex-col gap-1"><span className={row._hasError ? 'text-red-500' : row._hasWarning ? 'text-amber-500' : 'text-emerald-500'}>{row._errorMessage || row._warningMessage || row._skuMessage || 'Correcto'}</span>{row._skuStatus === 'found' && <select aria-label={`Resolución de SKU ${row.sku}`} value={skuLinked ? 'LINK_EXISTING' : 'MANUAL'} onChange={(event) => onRowUpdate(index, 'skuResolution', event.target.value)} className="h-8 rounded-md border border-input bg-background px-2 text-xs"><option value="LINK_EXISTING">Vincular producto existente</option><option value="MANUAL">Crear producto nuevo (requiere SKU libre)</option></select>}</div></TableCell>
                  <TableCell className="min-w-[240px] p-1"><Input value={row.description} onChange={(event) => onRowUpdate(index, 'description', event.target.value)} className={`h-8 w-full text-xs ${!row.description ? 'border-red-500' : ''}`} /></TableCell>
                  <TableCell className="p-1"><Input value={row.commercialNoteSnapshot || ''} maxLength={100} onChange={(event) => onRowUpdate(index, 'commercialNoteSnapshot', event.target.value)} className="h-8 w-full text-xs" title={row.commercialNoteSnapshot || undefined} /></TableCell>
                  <TableCell className="p-1 align-top">
                    <div className="flex min-w-[250px] items-center gap-1">
                      <Combobox
                        options={categoryComboboxOptions}
                        value={categoryValue === '__none__' ? '' : String(categoryValue)}
                        onChange={(value) => onCategoryChange(index, value, categoryComboboxOptions.find((option) => option.value === value)?.label)}
                        placeholder={row.category ? `No existe: ${row.category}` : 'Seleccionar categoría *'}
                        searchPlaceholder="Buscar categoría..."
                        emptyMessage="No se encontró la categoría"
                        maxVisibleOptions={100}
                        ariaLabel={`Categoría de ${row.sku || `fila ${index + 1}`}`}
                        className={cn('h-8 min-w-0 flex-1', row._hasError ? 'border-red-500' : matchingCategory ? 'border-border' : 'border-amber-500/70 text-amber-700')}
                        contentClassName="z-[80] w-[min(24rem,calc(100vw-2rem))]"
                        disabled={importing}
                      />
                      <Button type="button" variant="outline" size="sm" className="h-8 w-8 shrink-0 rounded-lg border-2 border-amber-500/50 p-0 text-amber-600 shadow-sm" title="Crear esta categoría" aria-label={`Crear categoría para ${row.sku || `fila ${index + 1}`}`} onClick={() => openCategoryDialog(index, row.category || '')} disabled={importing}><Plus className="size-3.5" /></Button>
                    </div>
                    {row._errorMessage?.includes('Categoría') && <p className="mt-1 text-[10px] font-semibold text-red-500">Selecciona una categoría o créala con +</p>}
                  </TableCell>
                  <TableCell className="p-1 text-right text-xs font-black text-primary">{row.currentStock ?? '—'}</TableCell>
                  <TableCell className="p-1"><Input type="number" min={1} showStepper stepperWrapperClassName="w-full" step={importRowAllowsFractions(row) ? 'any' : '1'} numericKind={importRowAllowsFractions(row) ? 'decimal' : 'integer'} value={row.quantity} onChange={(event) => onRowUpdate(index, 'quantity', event.target.value === '' ? '' : String(normalizePurchaseOrderQuantity(event.target.value, importRowAllowsFractions(row))))} onBlur={(event) => onRowUpdate(index, 'quantity', String(normalizePurchaseOrderQuantity(event.target.value, importRowAllowsFractions(row))))} className="h-8 border-2 border-border bg-background pr-9 text-right text-xs shadow-sm" /></TableCell>
                  <TableCell className="p-1"><Input type="text" inputMode="decimal" value={formatInputNumber(row.unitPrice)} onChange={(event) => onRowUpdate(index, 'unitPrice', normalizePurchaseDecimalInput(event.target.value))} className="h-8 border-2 border-primary/30 bg-background text-right text-xs shadow-sm" currencyPrecision /></TableCell>
                  <TableCell className="p-1"><select value={taxValue} onChange={(event) => onRowUpdate(index, 'taxType', event.target.value)} className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"><option value="">Seleccionar IVA</option>{taxValue && !taxOptionExists && <option value={taxValue}>{taxValue}</option>}{taxOptions.filter((option) => option.isActive !== false).map((option) => <option key={option.code} value={option.code}>{option.name} ({option.rate}%)</option>)}</select></TableCell>
                  <TableCell className="p-1"><Input type="text" inputMode="decimal" value={formatInputNumber(isTaxExempt(taxValue) ? 0 : tax.taxBase)} readOnly aria-readonly="true" tabIndex={-1} className="h-8 border-2 border-border/70 bg-muted/35 text-right text-xs text-muted-foreground shadow-sm" currencyPrecision /></TableCell>
                  <TableCell className="p-1"><Input type="text" inputMode="decimal" value={formatDecimalInput(tax.taxRate, 2)} readOnly aria-readonly="true" tabIndex={-1} className="h-8 border-2 border-border/70 bg-muted/35 text-right text-xs text-muted-foreground shadow-sm" /></TableCell>
                  <TableCell className="p-1 text-right text-xs font-bold text-rose-500">{formatCurrencyAmount(tax.taxAmount, currencyCode)}</TableCell>
                  <TableCell className="p-1"><select value={withholdingValue} onChange={(event) => onRowUpdate(index, 'withholdingType', event.target.value)} className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"><option value="NONE">0 · Sin retención</option>{withholdingValue !== 'NONE' && !withholdingOptionExists && <option value={withholdingValue}>{withholdingValue}</option>}{withholdingOptions.filter((option) => option.isActive !== false && option.code !== 'NONE').map((option) => <option key={option.code} value={option.code}>{option.name} ({option.rate}%)</option>)}</select></TableCell>
                  <TableCell className="p-1"><Input type="text" inputMode="decimal" value={formatInputNumber(withholdingValue === 'NONE' ? 0 : withholding.withholdingBase)} readOnly aria-readonly="true" tabIndex={-1} className="h-8 border-2 border-border/70 bg-muted/35 text-right text-xs text-muted-foreground shadow-sm"  currencyPrecision/></TableCell>
                  <TableCell className="p-1"><Input type="text" inputMode="decimal" value={formatDecimalInput(withholding.withholdingRate, 2)} readOnly aria-readonly="true" tabIndex={-1} className="h-8 border-2 border-border/70 bg-muted/35 text-right text-xs text-muted-foreground shadow-sm" /></TableCell>
                  <TableCell className="p-1 text-right text-xs font-bold text-amber-600">{formatCurrencyAmount(withholding.withholdingTotal, currencyCode)}</TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </HorizontalTableScroller>
        </div>

        <section data-import-preview-mobile-section="true" className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden rounded-2xl border bg-card p-3 sm:hidden" aria-label="Productos de la orden para revisar">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/40 pb-3">
            <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Revisión móvil</p><p className="mt-1 text-xs text-muted-foreground">Edita un producto por tarjeta</p></div>
            <Badge variant="secondary" className="shrink-0 text-[10px]">{rows.length} variantes{hasGroupedVariants ? ` · ${groupedParents.length} padres` : ''}</Badge>
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {visiblePreviewEntries.length ? <VirtualizedImportList count={visiblePreviewEntries.length} scrollRef={mobileScrollRef} estimateSize={520} overscan={2} className="min-w-0 max-w-full space-y-3 pt-3 pr-1" renderItem={(entryIndex) => { const entry = visiblePreviewEntries[entryIndex]; return <div className="pb-3">{entry.kind === 'parent' ? renderMobileParent(entry) : renderMobileCard(rows[entry.rowIndex], entry.rowIndex)}</div>; }} /> : <div className="p-8 text-center text-sm text-muted-foreground">El archivo no contiene filas para importar.</div>}
          </div>
        </section>

        {importing && <div className="h-2 w-full overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all duration-300" style={{ width: `${progress}%` }} /></div>}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-background pt-3">
          <Button variant="outline" onClick={onBack} disabled={importing}><ChevronLeft className="mr-2 size-4" />Volver a la carga</Button>
          <Button onClick={onConfirm} disabled={importing || validRows === 0 || similarityPendingCount > 0} className="bg-primary font-bold text-primary-foreground">{importing ? `Agregando... ${progress}%` : similarityPendingCount > 0 ? 'Resuelve las coincidencias pendientes' : `Agregar ${validRows} válidos · omitir ${errorRows}`}</Button>
        </div>
      </div>
      <Dialog open={categoryDialogOpen} onOpenChange={(open) => { if (!creatingCategory) setCategoryDialogOpen(open); }}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader data-tour="purchases-order-category-title">
            <DialogTitle>Crear categoría</DialogTitle>
            <DialogDescription>La nueva categoría se asignará al producto seleccionado y estará disponible para las demás filas.</DialogDescription>
            <PurchaseViewTutorial view="orders" context="form" labelOverride="Cómo crear categoría" stepKeys={['title', 'data', 'actions']} targetPrefix="purchases-order-category" />
          </DialogHeader>
          <div className="space-y-2" data-tour="purchases-order-category-data">
            <label htmlFor="new-purchase-import-category" className="text-xs font-black uppercase tracking-wider text-foreground">Nombre de categoría</label>
            <Input id="new-purchase-import-category" value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="Ej. Tecnología" autoFocus disabled={creatingCategory} />
          </div>
          <DialogFooter data-tour="purchases-order-category-actions">
            <Button variant="outline" onClick={() => setCategoryDialogOpen(false)} disabled={creatingCategory}>Cancelar</Button>
            <Button onClick={() => void handleCreateCategory()} disabled={creatingCategory || !newCategoryName.trim()}>{creatingCategory ? 'Creando...' : 'Crear y asignar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImportProgressOverlay open={importing} progress={progress} title="Agregando productos" description="Validando y agregando los ítems válidos a la orden de compra. No cierres esta ventana." />
    </div>
  );
}

const normalizeImportHeader = (value: unknown) => String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

const normalizeImportHeaderForMatch = (value: unknown) => normalizeImportHeader(value)
  .replace(/(?:cordobas|dolares|usd|nio|c)$/i, '');

const matchesImportHeader = (header: unknown, aliases: string[]) => {
  const normalizedHeader = normalizeImportHeaderForMatch(header);
  return aliases.some((alias) => normalizeImportHeaderForMatch(alias) === normalizedHeader);
};

const parseImportNumber = (value: unknown, fallback: string | number = ''): string | number => {
  if (value === '' || value === undefined || value === null) return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN;

  let raw = String(value).trim();
  if (!raw) return fallback;
  raw = raw.replace(/[%$€£]|c\s*\$?/gi, '').replace(/\s/g, '');
  const lastComma = raw.lastIndexOf(',');
  const lastDot = raw.lastIndexOf('.');
  if (lastComma >= 0 && lastDot >= 0) {
    raw = lastComma > lastDot
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimals = raw.length - lastComma - 1;
    raw = decimals > 0 && decimals <= 2 ? raw.replace(',', '.') : raw.replace(/,/g, '');
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
};

const hasImportNumber = (value: unknown) => value !== ''
  && value !== undefined
  && value !== null
  && Number.isFinite(Number(value));

const hasInvalidImportNumber = (value: unknown) => value !== ''
  && value !== undefined
  && value !== null
  && !Number.isFinite(Number(value));

const mergeImportCatalogOptions = (configured: ImportCatalogOption[], fallback: ImportCatalogOption[]) => {
  const byCode = new Map<string, ImportCatalogOption>(fallback.map((option) => [option.code, option]));
  configured.forEach((option) => byCode.set(option.code, option));
  return Array.from(byCode.values());
};

const normalizeImportCatalogValue = (
  value: unknown,
  options: ImportCatalogOption[],
  fallbackCode: string,
  noneAliases: string[] = [],
) => {
  const raw = String(value ?? '').trim();
  if (!raw) return fallbackCode;
  const normalized = normalizeImportHeader(raw);
  if (noneAliases.some((alias) => normalizeImportHeader(alias) === normalized)) return fallbackCode;

  const option = options.find((candidate) => [
    candidate.code,
    candidate.name,
    `${candidate.name} (${candidate.rate}%)`,
    `${candidate.name} ${candidate.rate}%`,
  ].some((alias) => normalizeImportHeader(alias) === normalized));
  return option?.code || raw.toUpperCase();
};

function calcItemTax(item: any): { taxBase: number; taxRate: number; taxAmount: number } {
  const tt = (item.taxType || 'GRAVADO').toUpperCase();
  if (isTaxExempt(tt)) return { taxBase: 0, taxRate: 0, taxAmount: 0 };
  const quantity = Number(item.quantity);
  const unitPrice = Number(item.unitPrice);
  const lineTotal = Number.isFinite(quantity) && Number.isFinite(unitPrice) ? Math.max(0, quantity) * Math.max(0, unitPrice) : 0;
  const hasTaxRate = item.taxRate !== '' && item.taxRate !== null && item.taxRate !== undefined && Number.isFinite(Number(item.taxRate));
  const taxRate = hasTaxRate ? Math.max(0, Number(item.taxRate)) : (['GRAVADO', 'GRAVADO_15', 'IVA_GRAVADO_15'].includes(tt) ? 15 : 0);
  const configuredBase = Number(item.taxBase);
  const taxBase = Number.isFinite(configuredBase) && configuredBase > 0 ? configuredBase : lineTotal;
  return { taxRate, taxBase, taxAmount: (taxBase * taxRate) / 100 };
}

const DEFAULT_ORDER_WITHHOLDING_RATES: Record<string, number> = {
  IR_1: 1, IR_2: 2, IR_5: 5, IR_10: 10, IR_15: 15, IR_20: 20, IR_25: 25,
  IVA_1: 1, IVA_2: 2, IVA_3: 3, IVA_4: 4, IVA_5: 5,
  IR_BIENES_1: 1, IR_BIENES_2: 2, IR_SERVICIOS_2: 2,
  IR_HONORARIOS_10: 10, IR_ALQUILERES_15: 15, IR_OTROS_20: 20,
};

function calcItemWithholding(item: any): { withholdingBase: number; withholdingRate: number; withholdingTotal: number } {
  const type = String(item.withholdingType || 'NONE').toUpperCase();
  if (type === 'NONE' || type === '0') return { withholdingBase: 0, withholdingRate: 0, withholdingTotal: 0 };
  const quantity = Number(item.quantity);
  const unitPrice = Number(item.unitPrice);
  const lineTotal = Number.isFinite(quantity) && Number.isFinite(unitPrice) ? Math.max(0, quantity) * Math.max(0, unitPrice) : 0;
  const configuredBase = Number(item.withholdingBase);
  const withholdingBase = Number.isFinite(configuredBase) && configuredBase > 0 ? configuredBase : lineTotal;
  const hasWithholdingRate = item.withholdingRate !== '' && item.withholdingRate !== null && item.withholdingRate !== undefined && Number.isFinite(Number(item.withholdingRate));
  const withholdingRate = hasWithholdingRate ? Math.max(0, Number(item.withholdingRate)) : (DEFAULT_ORDER_WITHHOLDING_RATES[type] || 0);
  return { withholdingBase, withholdingRate, withholdingTotal: withholdingBase * withholdingRate / 100 };
}

const LINKED_PRODUCT_LOCKED_FIELDS = new Set([
  'code', 'name', 'description', 'category', 'categoryId', 'stock', 'currentStock', 'stockApplies',
]);

const formatInputNumber = (value: unknown) => {
  return formatDecimalInput(value);
};

const normalizePurchaseDecimalInput = (value: unknown) => {
  return normalizeDecimalInput(value);
};

const getProductListFromResponse = (response: any): any[] => (
  Array.isArray(response) ? response : Array.isArray(response?.data) ? response.data : []
);

const normalizeProductCode = (product: any) => String(product?.code || '').trim().toLowerCase();

const getProductInventoryLevels = (product: any): any[] => (
  Array.isArray(product?.inventoryLevels)
    ? product.inventoryLevels
    : (Array.isArray(product?.stockLevels) ? product.stockLevels : [])
);

const getProductStockForWarehouse = (product: any, variantId?: string | null, warehouseId?: string | null) => {
  if (!product) return undefined;
  const levels = getProductInventoryLevels(product);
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
};

type ImportProductIndex = {
  bySku: Map<string, { product: any; variant?: any }>;
  byId: Map<string, any>;
};

const buildImportProductIndex = (catalog: any[] = []): ImportProductIndex => {
  const bySku = new Map<string, { product: any; variant?: any }>();
  const byId = new Map<string, any>();
  for (const product of catalog) {
    const id = String(product?.id || '');
    if (id && !byId.has(id)) byId.set(id, product);
    const code = normalizeProductCode(product);
    if (code && !bySku.has(code)) bySku.set(code, { product, variant: undefined });
    for (const variant of Array.isArray(product?.variants) ? product.variants : []) {
      const sku = String(variant?.sku || '').trim().toLowerCase();
      if (sku && !bySku.has(sku)) bySku.set(sku, { product, variant });
    }
  }
  return { bySku, byId };
};

const findImportProductMatch = (sku: unknown, catalogOrIndex: any[] | ImportProductIndex = []): { product: any; variant?: any } | undefined => {
  const normalized = String(sku || '').trim().toLowerCase();
  if (!normalized) return undefined;
  if (!Array.isArray(catalogOrIndex)) return catalogOrIndex.bySku.get(normalized);
  return buildImportProductIndex(catalogOrIndex).bySku.get(normalized);
};

/**
 * Convierte la plantilla avanzada de Inventario en líneas de una orden.
 * Para productos con variantes se genera una línea por SKU. En una orden de
 * compra, Cantidad y Precio unitario de la hoja Inventario son los valores de
 * la línea; los nombres antiguos Stock inicial y Costo entrada solo quedan
 * como respaldo de archivos anteriores.
 */
const buildPurchaseImportRowsFromAdvancedCatalog = (catalog: VariantImportCatalog): PurchaseImportRow[] => {
  const variantsByProduct = new Map<string, VariantImportCatalog['variants']>();
  for (const variant of catalog.variants || []) {
    const key = String(variant.productCode || '').trim().toLowerCase();
    variantsByProduct.set(key, [...(variantsByProduct.get(key) || []), variant]);
  }

  return (catalog.products || []).flatMap((product) => {
    const productKey = String(product.code || '').trim().toLowerCase();
    const productVariants = variantsByProduct.get(productKey) || [];
    const lines = productVariants.length > 0
      ? productVariants.map((variant) => ({ sku: variant.sku, variant }))
      : [{ sku: product.code, variant: undefined }];

    return lines.map(({ sku, variant }) => {
      const stockRows = (catalog.stock || []).filter((stock) => {
        const stockSku = String(stock.variantSku || stock.productCode || '').trim().toLowerCase();
        return stockSku === String(sku || '').trim().toLowerCase()
          || (!variant && stockSku === productKey);
      });
      const requestedQuantity = stockRows.length > 0
        ? stockRows.reduce((sum, stock) => sum + Math.max(0, Number(stock.quantity || 0)), 0)
        : 0;
      const entryCost = stockRows.find((stock) => stock.unitCost !== undefined && stock.unitCost !== null && String(stock.unitCost).trim() !== '')?.unitCost;
      const effectiveCost = entryCost !== undefined
        ? Number(entryCost)
        : variant?.costPrice !== undefined && variant.costPrice !== null
          ? Number(variant.costPrice)
          : Number(product.costPrice || 0);
      const importLine = stockRows.find((stock) => stock.description || stock.commercialNote || stock.category || stock.taxType || stock.withholdingType || stock.currentStock !== undefined) || stockRows[0];
      const attributes = (variant?.attributes || []).map((attribute) => `${attribute.attributeName}: ${attribute.value}`).join(' · ');
      const variantLabel = variant?.name || attributes || variant?.sku || '';
      return {
        sku: String(sku || '').trim(),
        description: importLine?.description || `${product.name || product.code}${variantLabel ? ` · ${variantLabel}` : ''}`.trim(),
        variantLabel: variant ? variantLabel : undefined,
        parentProductCode: variant ? String(product.code || '').trim() : undefined,
         commercialNoteSnapshot: importLine?.commercialNote || product.commercialNote || null,
         brand: product.brand || '',
         attributes: variant?.attributes || [],
         category: importLine?.category || product.category || '',
        quantity: requestedQuantity,
        unitPrice: Number.isFinite(effectiveCost) ? effectiveCost : 0,
        currentStock: importLine?.currentStock,
        taxType: importLine?.taxType || 'GRAVADO',
        taxBase: importLine?.taxBase ?? '',
        taxRate: importLine?.taxRate ?? 15,
        taxAmount: importLine?.taxAmount,
        withholdingType: importLine?.withholdingType || 'NONE',
        withholdingBase: importLine?.withholdingBase ?? '',
        withholdingRate: importLine?.withholdingRate ?? 0,
        withholdingTotal: importLine?.withholdingTotal,
        _importProductCode: String(product.code || '').trim(),
        _importVariantSku: variant?.sku ? String(variant.sku).trim() : undefined,
        _advanced: true,
      } as PurchaseImportRow;
    });
  });
};

const normalizePurchasePriceKey = (value: unknown) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9]+/g, '')
  .toLowerCase();

const validatePurchaseCatalogPrices = (catalog: VariantImportCatalog, configuredPriceLists: Array<{ code: string; name: string }>) => {
  const priceLists = resolveStandardProductPriceLists(
    configuredPriceLists.length > 0 ? configuredPriceLists : FALLBACK_PURCHASE_PRICE_LISTS,
  );
  const listKeys = new Set(priceLists.flatMap((list) => [normalizePurchasePriceKey(list.code), normalizePurchasePriceKey(list.name)]));
  const productCodes = new Set((catalog.products || []).map((product) => normalizePurchasePriceKey(product.code)).filter(Boolean));
  const variantKeys = new Set((catalog.variants || []).map((variant) => `${normalizePurchasePriceKey(variant.productCode)}|${normalizePurchasePriceKey(variant.sku)}`));
  const seen = new Set<string>();

  for (const price of catalog.prices || []) {
    const amount = Number(price.price);
    const productCode = normalizePurchasePriceKey(price.productCode);
    const variantSku = normalizePurchasePriceKey(price.variantSku);
    const listKey = normalizePurchasePriceKey(price.priceListCode);
    if (!Number.isFinite(amount) || amount < 0) throw new Error(`El precio de venta de ${price.productCode || price.variantSku || 'la plantilla'} debe ser un número mayor o igual a cero.`);
    if (!productCode || !productCodes.has(productCode)) throw new Error(`El precio de venta ${price.productCode || price.variantSku || ''} no tiene un Código producto válido.`);
    if (!listKey || !listKeys.has(listKey)) throw new Error(`La lista de precios "${price.priceListCode || ''}" no existe o está inactiva.`);
    const isVariant = price.scope === 'VARIANT' || Boolean(variantSku);
    if (isVariant && !variantKeys.has(`${productCode}|${variantSku}`)) throw new Error(`La variante "${price.variantSku || ''}" del precio no existe en la plantilla.`);
    const uniqueKey = `${price.scope}:${productCode}:${variantSku}:${listKey}`;
    if (seen.has(uniqueKey)) throw new Error(`Hay un precio repetido para la lista "${price.priceListCode || ''}" y el SKU "${price.variantSku || price.productCode || ''}".`);
    seen.add(uniqueKey);
  }
};

/**
 * Conserva en la línea de compra la definición necesaria para materializar
 * el catálogo al recepcionar, incluyendo los precios de venta por lista.
 */
const buildPendingPurchaseCatalog = (
  catalog: VariantImportCatalog,
  row: PurchaseImportRow,
  priceCurrency = 'NIO',
  priceExchangeRate = 1,
) => {
  const sourceProductCode = String(row._importProductCode || row.parentProductCode || row.sku || '').trim();
  const parentCode = sourceProductCode.toLowerCase();
  const product = (catalog.products || []).find((candidate) => String(candidate.code || '').trim().toLowerCase() === parentCode);
  if (!product) return undefined;

  const sourceVariantSku = String(row._importVariantSku || row.sku || '').trim();
  const variant = (catalog.variants || []).find((candidate) => (
    String(candidate.sku || '').trim().toLowerCase() === sourceVariantSku.toLowerCase()
    && String(candidate.productCode || '').trim().toLowerCase() === String(product.code || '').trim().toLowerCase()
  ));
  const stockCost = (catalog.stock || [])
    .filter((stock) => {
      const stockSku = String(stock.variantSku || stock.productCode || '').trim().toLowerCase();
      return stockSku === sourceVariantSku.toLowerCase() || (!variant && stockSku === parentCode);
    })
    .map((stock) => Number(stock.unitCost))
    .find((cost) => Number.isFinite(cost) && cost >= 0);
  const productCost = Number(product.costPrice);
  const rowCost = Number(row.unitPrice);
  const sourcePriceProductCode = String(product.code || '').trim().toLowerCase();
  const productPrices = (catalog.prices || [])
    .filter((price) => String(price.scope || 'PRODUCT').toUpperCase() !== 'VARIANT'
      && String(price.productCode || '').trim().toLowerCase() === sourcePriceProductCode)
    .map((price) => ({ priceListCode: String(price.priceListCode || '').trim(), price: Number(price.price) }));
  const variantPrices = (catalog.prices || [])
    .filter((price) => String(price.scope || '').toUpperCase() === 'VARIANT'
      && String(price.productCode || '').trim().toLowerCase() === sourcePriceProductCode
      && String(price.variantSku || '').trim().toLowerCase() === sourceVariantSku.toLowerCase())
    .map((price) => ({ priceListCode: String(price.priceListCode || '').trim(), price: Number(price.price) }));
  const normalizedPriceCurrency = normalizePurchaseCurrency(priceCurrency);
  const normalizedPriceExchangeRate = Number(priceExchangeRate) > 0 ? Number(priceExchangeRate) : 1;
  const targetProductCode = variant ? String(product.code || '').trim() : String(row.sku || product.code || '').trim();
  const targetVariantSku = variant ? String(row.sku || variant.sku || '').trim() : '';

  return {
    format: 'NOVAHUB_PURCHASE_PENDING_V1',
    similarityResolution: row.similarityResolution || 'CREATE_NEW',
    allowSimilarProductCreate: row.similarityResolution === 'CREATE_NEW',
    priceCurrency: normalizedPriceCurrency,
    priceExchangeRate: normalizedPriceExchangeRate,
    product: {
      code: targetProductCode,
      name: product.name,
      category: row.category || product.category,
      categoryId: row.categoryId || undefined,
      description: product.description,
      commercialNote: product.commercialNote,
      unit: product.unit,
      costPrice: Number.isFinite(productCost) ? productCost : (!variant && Number.isFinite(rowCost) ? rowCost : undefined),
      taxRate: product.taxRate,
      trackInventory: product.trackInventory,
      trackBatch: product.trackBatch,
      trackSeries: product.trackSeries,
      brand: product.brand,
      isActive: product.isActive,
      prices: productPrices,
    },
    variant: variant ? {
      productCode: variant.productCode,
      sku: targetVariantSku,
      name: variant.name,
      costPrice: variant.costPrice ?? stockCost ?? (Number.isFinite(rowCost) ? rowCost : undefined),
      attributes: Array.isArray(variant.attributes) ? variant.attributes : [],
      prices: variantPrices,
    } : null,
  };
};

const buildPendingPurchaseCatalogFromRow = (row: PurchaseImportRow, priceCurrency = 'NIO', priceExchangeRate = 1) => ({
  format: 'NOVAHUB_PURCHASE_PENDING_V1',
  similarityResolution: row.similarityResolution || 'CREATE_NEW',
  allowSimilarProductCreate: row.similarityResolution === 'CREATE_NEW',
  priceCurrency: normalizePurchaseCurrency(priceCurrency),
  priceExchangeRate: Number(priceExchangeRate) > 0 ? Number(priceExchangeRate) : 1,
  product: {
    code: row.sku,
    name: row.description || row.sku,
    category: row.category,
    categoryId: row.categoryId || undefined,
    description: row.description || null,
    brand: row.brand || null,
    unit: 'unidad',
    costPrice: Number(row.unitPrice || 0),
    trackInventory: true,
    trackBatch: false,
    trackSeries: false,
    prices: [],
  },
  variant: null,
});

export function OrdenesCompraView({ data, summarySearch, loading, onRefresh, supplierCatalog = [], warehouseCatalog = [], selectedBranchId = '', productCatalog = [], productCategories = [], isSidebarCollapsed = true, pagination, onSearchChange, onStatusChange, purchaseAlert, targetId, onClearTargetId, initialStatus, prefillDoc, onPrefillHandled, onApprovedToReceipt }: Props) {
  const pharmacyFlow = usePharmacyFlowEnabled();
  const guard = useSingleFlight();
  const { canPerform, user } = useAuth();
  const { units: measureUnits } = useProductCatalogOptions();
  const { data: cancellationRows } = useOrderCancellations('PURCHASE_ORDER');
  const [adjusting, setAdjusting] = useState<{ orderId: string; mode: PurchaseAdjustMode; requestId?: string } | null>(null);
  const annulledOrderIds = new Set((cancellationRows || []).filter((row) => row.status === 'APPROVED').map((row) => row.documentId));
  // Función por empresa: amarra la compra con las ventas mediante el código de pedido que da el proveedor.
  const fuelTrace = useEnabledTenantFeatures().has('SALES_FUEL_TRACE_REPORT');
  // El filtro por producto revisa todas las órdenes, no solo la página visible.
  const [productFilter, setProductFilter] = useState('ALL');
  const productActive = productFilter !== 'ALL';
  const productOrdersQuery = useQuery({
    queryKey: ['purchases', 'orders', 'by-product', user?.tenantId, selectedBranchId],
    queryFn: ({ signal }) => fetchAllPaginatedRows<PurchaseOrder>((page, pageSize) => purchaseOrdersService.getAll({
      page, pageSize, report: true, export: true, branchId: selectedBranchId || undefined,
    }, signal)),
    enabled: productActive,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const ordersList = useMemo(() => (productActive ? productOrdersQuery.data || [] : data), [productActive, productOrdersQuery.data, data]);
  const matchesProduct = (order: PurchaseOrder) => !productActive || (order.items || []).some((item: any) => String(item.productId) === productFilter);
  const orderQuantity = (order: PurchaseOrder, productId?: string) => (order.items || [])
    .filter((item: any) => !productId || String(item.productId) === productId)
    .reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0);
  const orderProducts = (order: PurchaseOrder) => quantitiesByProduct((order.items || []).map((item: any) => ({ product: String(item.name || item.description || '—'), quantity: Number(item.quantity || 0) })));
  const formatProductQuantity = (value: number) => value.toLocaleString('es-NI', { maximumFractionDigits: 3 });
  const productOptions = useMemo(() => [
    { value: 'ALL', label: 'Todos los productos' },
    ...productCatalog.map((product: any) => ({ value: String(product.id), label: String(product.name || product.code || product.id), description: String(product.code || product.sku || '') })),
  ], [productCatalog]);
  const productLabel = productOptions.find((option) => option.value === productFilter)?.label || 'Todos los productos';
  const [savedCodeVersion, setSavedCodeVersion] = useState(0);
  const { exchangeRate: globalRate, displayCurrency, displayCurrencyLabel, displayMode, formatConvertedAmount, convertDisplayAmount, convertBetweenCurrencies } = useCurrency();
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  useEffect(() => {
    if (!targetId || !ordersList.some((order) => order.id === targetId)) return;
    setHighlightedAlertId(targetId);
    setEditingId(targetId);
    onClearTargetId?.();
  }, [targetId, ordersList, onClearTargetId]);
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [pendingBulkCancelIds, setPendingBulkCancelIds] = useState<string[]>([]);
  const [previewOrder, setPreviewOrder] = useState<Partial<PurchaseOrder> | null>(null);
  // La contraseña abre una orden a la vez; al cambiar de orden vuelve a pedirse.
  const pricePassword = useEnabledTenantFeatures().has('PURCHASES_PRICE_PASSWORD');
  const [unlockedOrderId, setUnlockedOrderId] = useState<string | null>(null);
  const directReceipt = useEnabledTenantFeatures().has('PURCHASES_DIRECT_RECEIPT');
  const pricesLocked = (orderId?: string | null) => pricePassword && Boolean(orderId) && orderId !== 'NEW' && String(orderId) !== unlockedOrderId;
  const [pendingApproveOrder, setPendingApproveOrder] = useState<Partial<PurchaseOrder> | null>(null);
  const [approving, setApproving] = useState(false);
  const [submittingOrderId, setSubmittingOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelLoading, setCancelLoading] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const purchaseItemAllowsFractions = (item: any) => {
    const unit = item?.unit || products.find((product) => String(product?.id) === String(item?.productId))?.unit;
    return unitAllowsFractions(unit, measureUnits);
  };
  const importProductIndex = useMemo(() => buildImportProductIndex(products), [products]);
  const [categories, setCategories] = useState<any[]>([]);
  const [purchasePriceLists, setPurchasePriceLists] = useState<Array<{ code: string; name: string }>>([]);
  const [taxOptions, setTaxOptions] = useState<ImportCatalogOption[]>(FALLBACK_IMPORT_TAX_OPTIONS);
  const [withholdingOptions, setWithholdingOptions] = useState<ImportCatalogOption[]>(FALLBACK_IMPORT_WITHHOLDING_OPTIONS);
  
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingId, setEditingId] = useState<string | null>(null);
  const prefillRef = useRef<Partial<PurchaseOrder> | null>(null);
  const [localDoc, setLocalDoc] = useState<Partial<PurchaseOrder> | null>(null);
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [variantPickerOpen, setVariantPickerOpen] = useState(false);
  const [variantPickerProduct, setVariantPickerProduct] = useState<any | null>(null);
  const [variantPickerIdx, setVariantPickerIdx] = useState<number>(0);
  const [importIntroOpen, setImportIntroOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [importData, setImportData] = useState<PurchaseImportRow[]>([]);
  const [advancedImportCatalog, setAdvancedImportCatalog] = useState<VariantImportCatalog | null>(null);
  const [importCurrency, setImportCurrency] = useState<'NIO' | 'USD'>(normalizePurchaseCurrency(displayCurrency));
  const [importDataCurrency, setImportDataCurrency] = useState<'NIO' | 'USD'>(normalizePurchaseCurrency(displayCurrency));
  const [importFileName, setImportFileName] = useState('');
  const [importProcessing, setImportProcessing] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const purchaseImportFileInputRef = useRef<HTMLInputElement>(null);
  const [importConfirmOpen, setImportConfirmOpen] = useState(false);
  const [importConfirmText, setImportConfirmText] = useState('');
  const [importResults, setImportResults] = useState<{ success: number; skipped: number; failed: number; errors: string[] } | null>(null);
  const [similarPurchaseGroups, setSimilarPurchaseGroups] = useState<SimilarProductGroup[]>([]);
  const [similarPurchaseResolvingKey, setSimilarPurchaseResolvingKey] = useState<string | null>(null);
  const [similarPurchaseAlertOpen, setSimilarPurchaseAlertOpen] = useState(false);
  const availableWarehouseCatalog = useMemo(() => {
    const currentWarehouse = localDoc?.warehouse;
    const entries = currentWarehouse?.id
      ? [...warehouseCatalog, currentWarehouse]
      : warehouseCatalog;
    const unique = new Map<string, any>();
    entries.forEach((warehouse: any) => {
      const id = String(warehouse?.id || '').trim();
      if (id) unique.set(id, warehouse);
    });
    return [...unique.values()];
  }, [localDoc?.warehouse, warehouseCatalog]);

  useEffect(() => {
    setSuppliers(supplierCatalog);
    setProducts(productCatalog);
    setCategories(productCategories);
  }, [supplierCatalog, productCatalog, productCategories]);

  useEffect(() => {
    if (!importIntroOpen && !importModalOpen && !importPreviewOpen) return;
    let active = true;
    const readCatalog = (response: any, fallback: ImportCatalogOption[]) => {
      const entries = (Array.isArray(response) ? response : response?.data || [])
        .filter((entry: any) => entry?.code)
        .map((entry: any) => ({
          id: entry.id,
          code: String(entry.code).trim().toUpperCase(),
          name: String(entry.name || entry.code).trim(),
          rate: Number(entry.rate || 0),
          baseCalculation: entry.baseCalculation,
          isActive: entry.isActive !== false,
        }));
      return entries.length > 0 ? entries : fallback;
    };

    Promise.all([
      contabilidadService.getTaxCatalog('TAX'),
      contabilidadService.getTaxCatalog('WITHHOLDING'),
      priceListsService.getAll(),
    ]).then(([taxResponse, withholdingResponse, priceListResponse]) => {
      if (!active) return;
      setTaxOptions(readCatalog(taxResponse, FALLBACK_IMPORT_TAX_OPTIONS));
      setWithholdingOptions(readCatalog(withholdingResponse, FALLBACK_IMPORT_WITHHOLDING_OPTIONS));
      const activePriceLists = (Array.isArray(priceListResponse) ? priceListResponse : [])
        .filter((list: any) => list?.isActive !== false)
        .map((list: any) => ({ code: String(list.code || '').trim().toUpperCase(), name: String(list.name || '').trim() }))
        .filter((list) => list.code && list.name);
      setPurchasePriceLists(resolveStandardProductPriceLists(activePriceLists));
    }).catch(() => {
      // Los valores de respaldo mantienen la previsualización operativa si el catálogo no responde.
    });

    return () => { active = false; };
  }, [importIntroOpen, importModalOpen, importPreviewOpen]);

  useEffect(() => {
    if (initialStatus) setStatusFilter(initialStatus);
  }, [initialStatus]);

  const validateImportRows = useCallback((rows: PurchaseImportRow[], catalog = products, rowIndexes?: ReadonlySet<number>) => {
    const productIndex = catalog === products ? importProductIndex : buildImportProductIndex(catalog);
    const categoryIndex = new Map(categories.map((category: any) => [String(category.name || '').trim().toLowerCase(), category]));
    const skuCounts = new Map<string, number>();
    const existingOrderSkus = new Set(((localDoc?.items || []) as any[]).map((item) => String(item.code || item.sku || '').trim().toLowerCase()).filter(Boolean));
    const importTaxOptions = mergeImportCatalogOptions(taxOptions, FALLBACK_IMPORT_TAX_OPTIONS);
    const importWithholdingOptions = mergeImportCatalogOptions(withholdingOptions, FALLBACK_IMPORT_WITHHOLDING_OPTIONS);
    const validTaxCodes = new Set(importTaxOptions.map((option) => option.code));
    const validWithholdingCodes = new Set(['NONE', ...importWithholdingOptions.map((option) => option.code)]);
    rows.forEach((row) => {
      const sku = String(row.sku || '').trim().toLowerCase();
      if (sku) skuCounts.set(sku, (skuCounts.get(sku) || 0) + 1);
    });

    return rows.map((sourceRow, rowIndex): PurchaseImportRow => {
      if (rowIndexes && !rowIndexes.has(rowIndex)) return sourceRow;
      const row = { ...sourceRow };
      const sku = String(row.sku || '').trim();
      const selectedProduct = row.similarityResolution === 'USE_EXISTING' && row.similarityProductId
        ? productIndex.byId.get(String(row.similarityProductId))
        : undefined;
      const selectedVariant = selectedProduct?.variants?.find((variant: any) => String(variant.id) === String(row.variantId))
        || selectedProduct?.variants?.find((variant: any) => normalizeSimilarityInputKey(variant.sku) === normalizeSimilarityInputKey(sku));
      const match = selectedProduct
        ? { product: selectedProduct, variant: selectedVariant }
        : findImportProductMatch(sku, productIndex)
          || (row._advanced && row.parentProductCode ? findImportProductMatch(row.parentProductCode, productIndex) : undefined);
      const product = match?.product;
      const exactSkuMatch = Boolean(match && (
        normalizeSimilarityInputKey(product?.code) === normalizeSimilarityInputKey(sku)
        || (product?.variants || []).some((variant: any) => normalizeSimilarityInputKey(variant?.sku) === normalizeSimilarityInputKey(sku))
      ));
      const forceManualSku = row.skuResolution === 'MANUAL' || row.similarityResolution === 'CREATE_NEW';
      const isAdvancedVariant = Boolean(row._advanced && row.variantLabel);
      // En una variante nueva, CREATE_NEW cambia el SKU de la variante; el
      // producto padre existente se conserva para no duplicarlo.
      const linkedProduct = forceManualSku && !isAdvancedVariant ? undefined : product;
      const linkedVariant = forceManualSku ? undefined : match?.variant;
      const quantity = Number(row.quantity);
      const importedUnitPrice = Number(row.unitPrice);
      const productCost = linkedVariant && linkedVariant.costPrice !== null && linkedVariant.costPrice !== undefined
        ? Number(linkedVariant.costPrice)
        : Number(linkedProduct?.costPrice ?? linkedProduct?.cost ?? 0) + Number(linkedVariant?.costModifier || 0);
      const unitPrice = linkedProduct && (!Number.isFinite(importedUnitPrice) || importedUnitPrice === 0) ? productCost : importedUnitPrice;
      const taxType = normalizeImportCatalogValue(row.taxType, importTaxOptions, 'GRAVADO');
      const withholdingType = normalizeImportCatalogValue(row.withholdingType, importWithholdingOptions, 'NONE', ['0', 'NONE', 'SIN RETENCION', 'NO APLICA', 'NINGUNA']);
      const taxOption = importTaxOptions.find((option) => option.code === taxType);
      const withholdingOption = importWithholdingOptions.find((option) => option.code === withholdingType);
      const categoryName = String(row.category || linkedProduct?.category?.name || linkedProduct?.category || '').trim();
      const categoryByName = categoryIndex.get(categoryName.toLowerCase());
      const resolvedCategoryId = String(row.categoryId || linkedProduct?.categoryId || linkedProduct?.category?.id || categoryByName?.id || '').trim();
      const canCreateCategoryOnImport = Boolean(row._advanced) && Boolean(categoryName);
      const lineTotal = Number.isFinite(quantity) && Number.isFinite(unitPrice) ? Math.max(0, quantity) * Math.max(0, unitPrice) : 0;
      const importedTaxRate = hasImportNumber(row.taxRate) ? Math.max(0, Number(row.taxRate)) : undefined;
      const importedWithholdingRate = hasImportNumber(row.withholdingRate) ? Math.max(0, Number(row.withholdingRate)) : undefined;
      const importedTaxBase = hasImportNumber(row.taxBase) ? Math.max(0, Number(row.taxBase)) : undefined;
      const importedWithholdingBase = hasImportNumber(row.withholdingBase) ? Math.max(0, Number(row.withholdingBase)) : undefined;
      const taxRate = isTaxExempt(taxType)
        ? 0
        : (importedTaxRate && importedTaxRate > 0 ? importedTaxRate : (taxOption?.rate ?? (['GRAVADO', 'GRAVADO_15', 'IVA_GRAVADO_15'].includes(taxType) ? 15 : 0)));
      const withholdingRate = withholdingType === 'NONE'
        ? 0
        : (importedWithholdingRate && importedWithholdingRate > 0 ? importedWithholdingRate : (withholdingOption?.rate ?? DEFAULT_ORDER_WITHHOLDING_RATES[withholdingType] ?? 0));
      const taxBase = isTaxExempt(taxType) ? 0 : (importedTaxBase !== undefined && importedTaxBase > 0 ? importedTaxBase : lineTotal);
      const withholdingBase = withholdingType === 'NONE' ? 0 : (importedWithholdingBase !== undefined && importedWithholdingBase > 0 ? importedWithholdingBase : lineTotal);
      const taxAmount = taxBase * taxRate / 100;
      const withholdingTotal = withholdingBase * withholdingRate / 100;
      const importedTaxAmount = hasImportNumber(row.taxAmount) ? Number(row.taxAmount) : undefined;
      const importedWithholdingTotal = hasImportNumber(row.withholdingTotal) ? Number(row.withholdingTotal) : undefined;
      const taxAmountMismatch = importedTaxAmount !== undefined && Math.abs(importedTaxAmount - taxAmount) > 0.01;
      const withholdingAmountMismatch = importedWithholdingTotal !== undefined && Math.abs(importedWithholdingTotal - withholdingTotal) > 0.01;
      const hasNegativeFiscalValue = [row.taxBase, row.taxRate, row.taxAmount, row.withholdingBase, row.withholdingRate, row.withholdingTotal]
        .some((value) => hasImportNumber(value) && Number(value) < 0);
      const errors = [
        !sku ? 'SKU requerido' : existingOrderSkus.has(sku.toLowerCase()) ? 'SKU ya está en esta orden' : skuCounts.get(sku.toLowerCase())! > 1 ? 'SKU duplicado en el archivo' : '',
        exactSkuMatch && row.similarityResolution === 'CREATE_NEW' ? 'Para crear un producto nuevo debes cambiar el SKU' : '',
        match && forceManualSku && row.similarityResolution !== 'CREATE_NEW' ? 'Este SKU ya está usado; escribe otro SKU para crear un producto nuevo' : '',
        !String(row.description || '').trim() && !linkedProduct ? 'Descripción requerida para SKU no encontrado' : '',
        !categoryName ? 'Categoría requerida' : !resolvedCategoryId && !canCreateCategoryOnImport ? 'Categoría no encontrada; selecciona una existente o créala' : '',
        !Number.isFinite(quantity) || quantity < 1 ? 'Cantidad debe ser al menos uno' : '',
        Number.isFinite(quantity) && !purchaseItemAllowsFractions(row) && !Number.isInteger(quantity) ? 'Cantidad debe ser un número entero' : '',
        !Number.isFinite(unitPrice) || unitPrice < 0 ? 'Costo unitario de compra inválido' : '',
        hasInvalidImportNumber(row.taxBase) || hasInvalidImportNumber(row.taxRate) || hasInvalidImportNumber(row.taxAmount) ? 'Los valores de IVA deben ser numéricos' : '',
        hasInvalidImportNumber(row.withholdingBase) || hasInvalidImportNumber(row.withholdingRate) || hasInvalidImportNumber(row.withholdingTotal) ? 'Los valores de retención deben ser numéricos' : '',
        hasNegativeFiscalValue ? 'Los valores de impuestos y retenciones no pueden ser negativos' : '',
        !validTaxCodes.has(taxType) ? 'Tipo de IVA inválido; selecciona una opción del catálogo' : '',
        !validWithholdingCodes.has(withholdingType) ? 'Retención inválida; selecciona una opción del catálogo' : '',
      ].filter(Boolean);
      const warningParts = [
        sku && !product && !forceManualSku
          ? row._advanced && row.variantLabel
            ? `Variante nueva de ${row.parentProductCode || 'producto padre'}; queda pendiente y se creará al recepcionar`
            : 'SKU no encontrado en inventario; se agregará como producto nuevo al recepcionar'
          : '',
        sku && !product && forceManualSku
          ? isAdvancedVariant
            ? `SKU libre; la variante se agregará al producto padre ${row.parentProductCode || 'de la plantilla'} al recepcionar`
            : 'SKU libre; se agregará como producto nuevo al recepcionar'
          : '',
        sku && product && forceManualSku && row.similarityResolution !== 'CREATE_NEW' ? 'SKU coincide con inventario; selecciona una resolución para continuar' : '',
        sku && product && row.similarityResolution === 'CREATE_NEW'
          ? isAdvancedVariant
            ? `Se creará la variante bajo el producto padre ${row.parentProductCode || product.code || 'de la plantilla'} al recepcionar`
            : 'Se creará un producto nuevo al recepcionar; el SKU importado debe ser diferente al existente'
          : '',
        canCreateCategoryOnImport && !resolvedCategoryId ? `La categoría "${categoryName}" se creará al recepcionar` : '',
        taxAmountMismatch ? `Monto IVA ajustado a ${taxAmount.toFixed(getCurrencyDecimalPlaces())} para coincidir con base y porcentaje` : '',
        withholdingAmountMismatch ? `Monto ret. ajustado a ${withholdingTotal.toFixed(getCurrencyDecimalPlaces())} para coincidir con base y porcentaje` : '',
      ].filter(Boolean);

      // Si el archivo trae una nota explícita, prevalece sobre la nota del
      // catálogo. La nota del producto solo sirve como valor de respaldo.
      const commercialNoteSnapshot = String(row.commercialNoteSnapshot || linkedProduct?.commercialNote || '').trim();
      const noteLength = Array.from(commercialNoteSnapshot).length;
      const noteError = noteLength > 100 ? 'La nota comercial no puede superar los 100 caracteres' : '';
      const pendingVariantOnExistingProduct = Boolean(row._advanced && row.variantLabel && linkedProduct && !linkedVariant);
      const linkedStock = pendingVariantOnExistingProduct
        ? (hasImportNumber(row.currentStock) ? Number(row.currentStock) : 0)
        : getProductStockForWarehouse(linkedProduct, linkedVariant?.id, localDoc?.warehouseId);
      const linkedName = linkedVariant
        ? `${linkedProduct?.name || ''} · ${linkedVariant.name || linkedVariant.sku || 'Variante'}`.trim()
        : linkedProduct?.name;

      return {
        ...row,
        sku: linkedVariant?.sku || (pendingVariantOnExistingProduct ? sku : linkedProduct?.code || sku),
        productId: linkedProduct?.id,
        variantId: linkedVariant?.id,
        currentStock: linkedProduct
          ? linkedStock
          : (hasImportNumber(row.currentStock) ? Number(row.currentStock) : undefined),
        description: String(row.description || linkedName || '').trim(),
        commercialNoteSnapshot,
        category: categoryName,
        categoryId: resolvedCategoryId,
        unitPrice,
        taxType,
        taxBase,
        taxRate,
        taxAmount,
        withholdingType,
        withholdingBase,
        withholdingRate,
        withholdingTotal,
        _hasError: errors.length > 0 || Boolean(noteError),
        _errorMessage: errors[0] || noteError,
        _hasWarning: warningParts.length > 0,
        _warningMessage: warningParts.join(' · '),
        _skuStatus: (skuCounts.get(sku.toLowerCase())! > 1 ? 'duplicate' : row.similarityResolution === 'CREATE_NEW' || !product || pendingVariantOnExistingProduct ? 'missing' : 'found') as PurchaseImportRow['_skuStatus'],
        _skuMessage: pendingVariantOnExistingProduct
          ? `Variante nueva de ${linkedProduct?.name || row.parentProductCode || 'producto padre'}; se creará al recepcionar`
          : row.similarityResolution === 'CREATE_NEW'
          ? row._advanced && row.variantLabel
            ? `Variante nueva del producto padre ${row.parentProductCode || 'de la plantilla'}; se creará al recepcionar`
            : 'Se creará como producto nuevo al recepcionar; SKU nuevo confirmado'
          : product
            ? (forceManualSku ? `SKU existente · escribe otro SKU para crear un producto nuevo: ${product.name || product.code || sku}` : `SKU existente · vinculado a: ${linkedName || product.code || sku}`)
          : sku
            ? row._advanced && row.variantLabel
              ? `Variante pendiente · producto padre: ${row.parentProductCode || '—'}`
              : 'SKU no encontrado en inventario · se agregará como producto nuevo al recepcionar'
            : '',
      };
    });
  }, [categories, importProductIndex, localDoc?.items, products, taxOptions, withholdingOptions]);

  const affectedImportRowIndexes = (rows: PurchaseImportRow[], targetIndex: number, priorSku?: unknown) => {
    const affected = new Set([targetIndex]);
    const changedSkuKeys = new Set([priorSku, rows[targetIndex]?.sku]
      .map(normalizeSimilarityInputKey)
      .filter(Boolean));
    if (changedSkuKeys.size > 0) rows.forEach((row, rowIndex) => {
      if (changedSkuKeys.has(normalizeSimilarityInputKey(row.sku))) affected.add(rowIndex);
    });
    return affected;
  };

  // La carga de catálogos puede terminar después de leer el archivo. En ese
  // caso una fila puede mostrar una categoría válida pero conservar el error
  // calculado cuando todavía no existían las opciones. Revalidamos sin esperar
  // otra edición del usuario y solo actualizamos el estado si cambió algo.
  useEffect(() => {
    if ((!importModalOpen && !importPreviewOpen) || importData.length === 0) return;
    setImportData((current) => {
      const refreshed = validateImportRows(current);
      const changed = refreshed.some((row, index) => {
        const previous = current[index];
        return row._hasError !== previous?._hasError
          || row._errorMessage !== previous?._errorMessage
          || row._hasWarning !== previous?._hasWarning
          || row._warningMessage !== previous?._warningMessage
          || row._skuStatus !== previous?._skuStatus
          || row.categoryId !== previous?.categoryId
          || row.taxRate !== previous?.taxRate
          || row.withholdingRate !== previous?.withholdingRate;
      });
      return changed ? refreshed : current;
    });
  }, [categories, importData.length, importModalOpen, importPreviewOpen, taxOptions, validateImportRows, withholdingOptions]);

  const resolveImportProducts = useCallback(async (rows: PurchaseImportRow[]) => {
    const catalog = [...products];
    const unresolvedSkus = Array.from(new Set(
      rows
        .map((row) => String(row.sku || '').trim())
        .filter((sku) => sku && !findImportProductMatch(sku, importProductIndex)),
    ));
    const remoteProducts: any[] = [];

    // El endpoint permite resolver varios SKU exactos en una sola consulta. Se
    // fragmenta para no exceder límites de URL de proxies o servidores.
    for (let start = 0; start < unresolvedSkus.length; start += 100) {
      const batch = unresolvedSkus.slice(start, start + 100);
      try {
        const response = await inventoryService.getProducts({
          type: 'PRODUCT',
          codes: batch.join(','),
          page: 1,
          pageSize: 5000,
          report: true,
          includeInactive: true,
        });
        const responseProducts = getProductListFromResponse(response);
        const responseIndex = buildImportProductIndex(responseProducts);
        const matchedIds = new Set(batch
          .map((sku) => findImportProductMatch(sku, responseIndex)?.product?.id)
          .filter(Boolean)
          .map(String));
        remoteProducts.push(...responseProducts.filter((product) => matchedIds.has(String(product.id))));
      } catch {
        // Si la resolución masiva falla, las filas quedan como manuales y la
        // persona puede corregirlas en la previsualización sin perder la carga.
      }
    }

    if (remoteProducts.length > 0) {
      setProducts((current) => {
        const merged = new Map(current.map((product: any) => [String(product.id), product]));
        remoteProducts.forEach((product) => merged.set(String(product.id), product));
        return Array.from(merged.values());
      });
    }

    return [...catalog, ...remoteProducts];
  }, [importProductIndex, products]);

  const handleDownloadPurchaseTemplate = useCallback(() => {
    downloadCanonicalVariantImportTemplate({
      categoryName: categories[0]?.name || 'Categoría',
      warehouseName: availableWarehouseCatalog.find((warehouse: any) => String(warehouse.id) === String(localDoc?.warehouseId))?.name || '',
      priceLists: purchasePriceLists,
      currency: String(localDoc?.currency || displayCurrency),
      exchangeRate: Number(localDoc?.exchangeRate || globalRate || 1),
      canViewInventoryCost: canPerform('INVENTORY_PRODUCTS', 'viewCost'),
      locations: availableWarehouseCatalog.map((warehouse: any) => ({
        label: String(warehouse.name || '').trim(),
        type: 'BODEGA' as const,
      })).filter((location) => location.label),
      fileName: 'plantilla_importacion_productos_orden_compra.xlsx',
      context: {
        mode: 'PURCHASE_ORDER',
        orderNumber: String(localDoc?.number || 'La orden abierta'),
        supplierName: suppliers.find((supplier) => String(supplier.id) === String(localDoc?.supplierId))?.name,
        purchaseWarehouseName: availableWarehouseCatalog.find((warehouse: any) => String(warehouse.id) === String(localDoc?.warehouseId))?.name,
        purchaseType: String(localDoc?.purchaseType || 'INVENTORY').toUpperCase(),
      },
    });
    toast.success('Plantilla vacía de productos para orden descargada');
  }, [availableWarehouseCatalog, canPerform, categories, displayCurrency, globalRate, localDoc?.currency, localDoc?.purchaseType, localDoc?.supplierId, localDoc?.warehouseId, purchasePriceLists, suppliers]);

  const handlePurchaseImportFile = useCallback(async (file: File) => {
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      toast.error('Selecciona un archivo Excel o CSV válido');
      return;
    }
    setImportProcessing(true);
    setPreviewLoading(true);
    setPreviewProgress(3);
    setSimilarPurchaseGroups([]);
    setSimilarPurchaseResolvingKey(null);
    setSimilarPurchaseAlertOpen(false);
    try {
          const { rows: raw, sheets } = await parseSpreadsheetInWorker(file, undefined, true, (progress) => {
            setPreviewProgress(Math.min(84, Math.max(3, progress)));
          });
          setPreviewProgress(88);
          const normalizedSheetNames = Object.keys(sheets || {}).map((name) => normalizeImportHeader(name).replace(/ /g, ''));
          const hasAdvancedSheets = normalizedSheetNames.includes('productos')
            && normalizedSheetNames.some((name) => ['variantes', 'atributos', 'precios', 'inventario'].includes(name));
          if (hasAdvancedSheets && sheets) {
            const catalog = parseVariantImportWorkbook(
              sheets,
              purchasePriceLists.length > 0 ? purchasePriceLists : FALLBACK_PURCHASE_PRICE_LISTS,
              { purchaseOrder: true },
            );
            validatePurchaseCatalogPrices(catalog, purchasePriceLists);
            const advancedRows = buildPurchaseImportRowsFromAdvancedCatalog(catalog);
            if (!advancedRows.length) throw new Error('La plantilla avanzada no contiene productos o variantes utilizables');
            setAdvancedImportCatalog(catalog);
            const importCatalog = await resolveImportProducts(advancedRows);
            setPreviewProgress(96);
            setImportData(validateImportRows(advancedRows, importCatalog));
            setImportDataCurrency(importCurrency);
            setImportFileName(file.name);
            setImportProgress(0);
            setPreviewProgress(100);
            toast.success(`${advancedRows.length} línea(s) por producto/variante encontradas`);
            return;
          }
          setAdvancedImportCatalog(null);
          if (raw.length < 2) throw new Error('El archivo está vacío o no tiene datos');
          const headers = raw[0].map(normalizeImportHeader);
          const fieldAliases: Record<string, string[]> = {
            sku: ['sku', 'sku / variante', 'sku variante', 'codigo / sku', 'codigo variante', 'codigo', 'código', 'code', 'product code'],
            description: ['descripcion', 'descripción', 'description', 'nombre', 'producto'],
            commercialNote: ['notas', 'nota', 'nota comercial', 'notas comerciales', 'commercial note', 'commercialnote'],
            brand: ['marca', 'brand'],
            category: ['categoria', 'categoría', 'category'],
            currentStock: ['stock actual', 'stock', 'existencia', 'current stock'],
            quantity: ['cantidad', 'quantity', 'qty'],
            unitPrice: ['costo unitario de compra', 'costo de compra', 'costo unitario', 'precio unitario', 'precio', 'unit price', 'cost price'],
            taxType: ['tipo iva', 'tipo de iva', 'iva', 'tax type'],
            taxBase: ['base iva', 'base de iva', 'tax base'],
            taxRate: ['iva %', 'iva%', 'tasa iva', 'tasa de iva', 'tax rate'],
            taxAmount: ['monto iva', 'importe iva', 'iva monto', 'tax amount'],
            withholdingType: ['retencion', 'retención', 'ret.', 'tipo retencion', 'tipo de retencion', 'withholding'],
            withholdingBase: ['base retencion', 'base de retencion', 'base ret.', 'withholding base'],
            withholdingRate: ['ret. %', 'ret %', 'tasa retencion', 'tasa de retencion', 'withholding rate'],
            withholdingTotal: ['monto ret', 'monto retencion', 'importe retencion', 'ret. monto', 'withholding amount'],
          };
          const columnMap: Record<string, number> = {};
          Object.entries(fieldAliases).forEach(([key, candidates]) => {
            const index = headers.findIndex((header: string) => matchesImportHeader(header, candidates));
            if (index >= 0) columnMap[key] = index;
          });
          const get = (row: any[], key: string) => columnMap[key] === undefined ? '' : row[columnMap[key]];
          const text = (row: any[], key: string, fallback = '') => String(get(row, key) ?? fallback).trim();
          const number = (row: any[], key: string, fallback: string | number = '') => {
            const value = get(row, key);
            return parseImportNumber(value, fallback);
          };
          const parsed = raw.slice(1)
            .filter((row) => row.some((cell) => cell !== null && cell !== undefined && String(cell).trim() !== ''))
            .map((row) => ({
              sku: text(row, 'sku'),
            description: text(row, 'description'),
               commercialNoteSnapshot: text(row, 'commercialNote'),
              brand: text(row, 'brand'),
              category: text(row, 'category'),
              currentStock: number(row, 'currentStock', undefined as any),
              quantity: number(row, 'quantity', 0),
              unitPrice: number(row, 'unitPrice', 0),
              taxType: normalizeImportCatalogValue(text(row, 'taxType', 'GRAVADO'), mergeImportCatalogOptions(taxOptions, FALLBACK_IMPORT_TAX_OPTIONS), 'GRAVADO'),
              taxBase: number(row, 'taxBase', ''),
              taxRate: number(row, 'taxRate', ''),
              taxAmount: number(row, 'taxAmount', ''),
              withholdingType: normalizeImportCatalogValue(text(row, 'withholdingType', 'NONE'), mergeImportCatalogOptions(withholdingOptions, FALLBACK_IMPORT_WITHHOLDING_OPTIONS), 'NONE', ['0', 'NONE', 'SIN RETENCION', 'NO APLICA', 'NINGUNA']),
              withholdingBase: number(row, 'withholdingBase', ''),
              withholdingRate: number(row, 'withholdingRate', ''),
              withholdingTotal: number(row, 'withholdingTotal', ''),
          } as PurchaseImportRow));
          if (!parsed.length) throw new Error('No se encontraron filas con datos');
          setPreviewProgress(90);
          const importCatalog = await resolveImportProducts(parsed);
          setPreviewProgress(96);
          setImportData(validateImportRows(parsed, importCatalog));
          setImportDataCurrency(importCurrency);
          setImportFileName(file.name);
          setImportProgress(0);
          setPreviewProgress(100);
          toast.success(`${parsed.length} artículo(s) encontrados`);
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo leer el archivo. Verifica que sea un Excel o CSV válido.');
    } finally {
      setImportProcessing(false);
      setPreviewLoading(false);
      setPreviewProgress(0);
    }
  }, [importCurrency, purchasePriceLists, resolveImportProducts, taxOptions, validateImportRows, withholdingOptions]);

  const handleClearPurchaseImportFile = useCallback(() => {
    if (importProcessing || importing || previewLoading) return;
    setImportPreviewOpen(false);
    setImportData([]);
    setAdvancedImportCatalog(null);
    setImportFileName('');
    setImportProgress(0);
    setSimilarPurchaseGroups([]);
    setSimilarPurchaseResolvingKey(null);
    setSimilarPurchaseAlertOpen(false);
    if (purchaseImportFileInputRef.current) purchaseImportFileInputRef.current.value = '';
  }, [importProcessing, importing, previewLoading]);

  const checkPurchaseImportSimilarity = useCallback(async (rows: PurchaseImportRow[]) => {
    const rowsToReview = rows.filter((row) => !row._hasError && row.similarityResolution !== 'USE_EXISTING' && row.similarityResolution !== 'CREATE_NEW');
    if (rowsToReview.length === 0) return [];
    const response = await inventoryService.checkSimilarProducts(rowsToReview.map((row) => ({
      code: row.sku,
      sku: row.sku,
      name: row.description,
      description: row.description,
      brand: row.brand,
      categoryId: row.categoryId,
      categoryName: row.category,
      attributes: row.attributes,
    })));
    const matches = response?.matches || [];
    if (matches.length > 0) {
      setSimilarPurchaseGroups(matches);
      setSimilarPurchaseAlertOpen(true);
      toast.warning(`Se detectaron ${matches.length} posible(s) coincidencia(s) en la orden de compra.`);
    }
    return matches;
  }, []);

  const handleOpenPurchaseImportPreview = useCallback(() => {
    if (previewLoading || importProcessing || importing || importData.length === 0) return;
    const orderCurrency = normalizePurchaseCurrency(localDoc?.currency || displayCurrency);
    if (importDataCurrency !== orderCurrency) {
      setImportData((current) => validateImportRows(current.map((row) => ({
        ...row,
        unitPrice: Number(convertPurchaseAmount(row.unitPrice, importDataCurrency, orderCurrency, globalRate).toFixed(6)),
        taxBase: '',
        withholdingBase: '',
      }))));
      setImportDataCurrency(orderCurrency);
    }
    setImportModalOpen(false);
    setImportPreviewOpen(true);
    void checkPurchaseImportSimilarity(importData).catch((error: any) => {
      toast.error(error?.message || 'No se pudo validar si los productos de la orden ya existen.');
    });
  }, [checkPurchaseImportSimilarity, displayCurrency, globalRate, importData, importDataCurrency, importProcessing, importing, localDoc?.currency, previewLoading, validateImportRows]);

  const handlePurchaseImportRowUpdate = (index: number, field: keyof PurchaseImportRow, value: any) => {
    setImportData((current) => {
      const nextRows = current.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        const nextRow = { ...row, [field]: value } as PurchaseImportRow;
        if (field === 'sku' || field === 'description' || field === 'brand' || field === 'attributes') {
          nextRow.similarityResolution = undefined;
          nextRow.similarityProductId = undefined;
        }
        const lineTotal = Number(nextRow.quantity || 0) * Number(nextRow.unitPrice || 0);
        if (field === 'taxType') {
          const selected = taxOptions.find((option) => option.code === String(value || '').toUpperCase());
          nextRow.taxRate = selected?.rate ?? (isTaxExempt(String(value || '').toUpperCase()) ? 0 : 15);
          nextRow.taxBase = isTaxExempt(String(value || '').toUpperCase()) ? 0 : lineTotal;
        }
        if (field === 'withholdingType') {
          const normalized = String(value || 'NONE').toUpperCase();
          const selected = withholdingOptions.find((option) => option.code === normalized);
          nextRow.withholdingRate = normalized === 'NONE' ? 0 : (selected?.rate ?? DEFAULT_ORDER_WITHHOLDING_RATES[normalized] ?? 0);
          nextRow.withholdingBase = normalized === 'NONE' ? 0 : lineTotal;
        }
        if (field === 'quantity' || field === 'unitPrice') {
          nextRow.taxBase = isTaxExempt(String(nextRow.taxType || 'GRAVADO').toUpperCase()) ? 0 : lineTotal;
          nextRow.withholdingBase = String(nextRow.withholdingType || 'NONE').toUpperCase() === 'NONE' ? 0 : lineTotal;
        }
        return nextRow;
      });
      const affectedIndexes = affectedImportRowIndexes(nextRows, index, current[index]?.sku);
      return validateImportRows(nextRows, products, affectedIndexes);
    });
    if (field === 'sku') {
      const previousRow = importData[index];
      const previousKeys = [previousRow?.sku, previousRow?.description, previousRow?.parentProductCode]
        .map(normalizeSimilarityInputKey)
        .filter(Boolean);
      setSimilarPurchaseGroups((current) => current.filter((group) => !previousKeys.includes(normalizeSimilarityInputKey(group.inputKey))));
      setSimilarPurchaseAlertOpen(false);
    }
  };

  const handlePurchaseImportCategoryChange = useCallback((index: number, categoryId: string, categoryName?: string) => {
    setImportData((current) => validateImportRows(current.map((row, rowIndex) => {
      if (rowIndex !== index) return row;
      const selected = categories.find((category: any) => String(category.id) === String(categoryId));
      return {
        ...row,
        categoryId: selected?.id || categoryId || '',
        category: selected?.name || categoryName || '',
      };
    })), products, new Set([index]));
  }, [categories, products, validateImportRows]);

  const handleCreatePurchaseImportCategory = useCallback(async (name: string) => {
    const categoryType = localDoc?.purchaseType === 'SERVICE' ? 'SERVICE' : 'PRODUCT';
    try {
      const response = await inventoryService.createCategory({
        name: name.trim(),
        type: categoryType,
      });
      const created = ((response as any)?.data || response || {}) as any;
      const createdCategory = {
        ...created,
        id: created.id || `purchase-import-category-${Date.now()}`,
        name: created.name || name.trim(),
        type: created.type || categoryType,
      };
      setCategories((current) => [...current.filter((category: any) => String(category.id) !== String(createdCategory.id)), createdCategory]);
      return createdCategory;
    } catch (error: any) {
      const existingFromError = (error?.data as any)?.category || (error?.data as any)?.message?.category;
      const isDuplicate = error?.code === 'CATEGORY_DUPLICATE'
        || Boolean(existingFromError?.id)
        || /ya existe la categoría|categor[ií]a.*duplic/i.test(String(error?.message || ''));
      if (!isDuplicate) throw error;

      const categoryList = existingFromError?.id
        ? [existingFromError]
        : await inventoryService.getCategories();
      const normalizedName = name.trim().toLowerCase();
      const existingCategory = categoryList.find((category: any) => (
        String(category.name || '').trim().toLowerCase() === normalizedName
        && String(category.type || categoryType).toUpperCase() === categoryType
      ));
      if (!existingCategory?.id) throw error;

      const selectedCategory = { ...existingCategory, wasExisting: true };
      setCategories((current) => [...current.filter((category: any) => String(category.id) !== String(selectedCategory.id)), selectedCategory]);
      return selectedCategory;
    }
  }, [localDoc?.purchaseType]);

  const handlePurchaseImportCurrencyChange = useCallback((nextCurrency: string) => {
    const next = normalizePurchaseCurrency(nextCurrency);
    const orderCurrency = normalizePurchaseCurrency(localDoc?.currency || displayCurrency);
    setImportCurrency(next);

    // En la previsualización las filas ya están expresadas en la moneda de la
    // orden. Cambiar el selector allí solo cambia la moneda de origen mostrada;
    // al volver a la carga se hará la conversión de ida y vuelta sin alterar
    // los precios editados.
    if (importPreviewOpen) return;

    if (importData.length > 0 && importDataCurrency !== next) {
      setImportData((current) => validateImportRows(current.map((row) => ({
        ...row,
        unitPrice: Number(convertPurchaseAmount(row.unitPrice, importDataCurrency, next, globalRate).toFixed(6)),
        taxBase: '',
        withholdingBase: '',
      }))));
      setImportDataCurrency(next);
    } else if (importData.length === 0) {
      setImportDataCurrency(next);
    }

    if (next !== orderCurrency) {
      toast.info(`La importación se convertirá a ${getCurrencyLabel(orderCurrency)} al previsualizar`);
    }
  }, [displayCurrency, globalRate, importData.length, importDataCurrency, importPreviewOpen, localDoc?.currency, validateImportRows]);

  const handleDownloadPurchaseImportErrors = useCallback(() => {
    const errors = importData.filter((row) => row._hasError || row._hasWarning).map((row) => ({
      SKU: row.sku,
      Descripción: row.description,
      Notas: row.commercialNoteSnapshot || '',
      Categoría: row.category,
      Cantidad: row.quantity,
      'Costo unitario de compra': row.unitPrice,
      'Tipo IVA': row.taxType,
      'Base IVA': row.taxBase,
      'IVA %': row.taxRate,
      'Monto IVA': row.taxAmount,
      Retención: row.withholdingType,
      'Base retención': row.withholdingBase,
      'Ret. %': row.withholdingRate,
      'Monto retención': row.withholdingTotal,
      Clasificación: row._hasError ? 'Error' : 'Advertencia',
      Detalle: row._errorMessage || row._warningMessage || row._skuMessage || 'Revisar fila',
    }));
    if (!errors.length) return;
    const sheet = XLSX.utils.json_to_sheet(errors);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Incidencias');
    XLSX.writeFile(workbook, 'incidencias_importacion_ordenes_compra.xlsx');
    toast.success('Reporte de incidencias descargado');
  }, [importData]);

  const handlePurchaseImportConfirm = guard('handlePurchaseImportConfirm', async () => {
    const validRows = importData.filter((row) => !row._hasError);
    if (!validRows.length) return toast.error('No hay filas válidas para importar');
    if (similarPurchaseGroups.length > 0) {
      setSimilarPurchaseAlertOpen(true);
      return toast.warning('Resuelve las coincidencias pendientes antes de agregar productos a la orden.');
    }
    if (validRows.length !== importData.length) toast.warning(`Se omitirán ${importData.length - validRows.length} fila(s) con errores`);
    const rowsToReview = validRows.filter((row) => row.similarityResolution !== 'USE_EXISTING' && row.similarityResolution !== 'CREATE_NEW');
    if (rowsToReview.length > 0) {
      try {
        const matches = await checkPurchaseImportSimilarity(rowsToReview);
        if (matches.length) {
          setImportConfirmOpen(false);
          return;
        }
        setImportData((current) => validateImportRows(current.map((row) => (
          !row.productId && rowsToReview.some((candidate) => normalizeSimilarityInputKey(candidate.sku || candidate.description) === normalizeSimilarityInputKey(row.sku || row.description))
            ? { ...row, similarityResolution: 'CREATE_NEW', similarityProductId: undefined }
            : row
        ))));
      } catch (error: any) {
        toast.error(error?.message || 'No se pudo validar si los productos de la orden ya existen.');
        return;
      }
    }
    setImportConfirmText('');
    setImportConfirmOpen(true);
  });

  const resolvePurchaseSimilarity = useCallback((group: SimilarProductGroup, match?: SimilarProductMatch, variant?: { id: string; sku: string }) => {
    if (!match?.id) return;
    const groupKey = normalizeSimilarityInputKey(group.inputKey);
    const rowIndex = importData.findIndex((row) => [row.sku, row.description, row.parentProductCode]
      .some((value) => normalizeSimilarityInputKey(value) === groupKey));
    if (rowIndex < 0) {
      toast.error('La fila importada ya no está disponible; vuelve a cargar la previsualización.');
      return;
    }
    const importedRow = importData[rowIndex];
    const importedVariant = Boolean(importedRow?._advanced && importedRow.variantLabel);
    const hasExactVariant = (match.variants || []).some((candidate) => normalizeSimilarityInputKey(candidate.sku) === normalizeSimilarityInputKey(importedRow?.sku || group.inputKey));
    const groupHasExactSkuMatch = group.matches.some((candidate) => [candidate.code, candidate.sku, ...(candidate.variants || []).map((candidateVariant) => candidateVariant.sku)]
      .some((value) => normalizeSimilarityInputKey(value) === normalizeSimilarityInputKey(importedRow?.sku || group.inputKey)));
    if (!variant && hasExactVariant) {
      toast.warning('La variante importada ya existe. Selecciona la variante exacta para usarla.');
      return;
    }
    if (!variant && importedVariant && groupHasExactSkuMatch && !hasExactVariant) {
      toast.warning('El SKU ya existe en otra coincidencia. Selecciona la variante existente o cambia el SKU para crear una nueva.');
      return;
    }
    if (!variant && (match.variants?.length || 0) > 1 && !importedVariant) {
      toast.warning('Este producto tiene varias variantes. Selecciona la variante exacta para agregarla a la orden.');
      return;
    }
    setSimilarPurchaseResolvingKey(`${group.inputKey}:${match.id}`);
    const selectedProduct = products.find((product: any) => String(product.id) === String(match.id));
    const selectedCatalogProduct = selectedProduct || {
      ...match,
      category: match.category ? { name: match.category } : undefined,
      costPrice: match.costPrice ?? 0,
      variants: match.variants || [],
    };
    const selectedVariant = variant
      || selectedProduct?.variants?.find((candidate: any) => String(candidate.id) === String(importData[rowIndex]?.variantId))
      || selectedProduct?.variants?.find((candidate: any) => normalizeSimilarityInputKey(candidate.sku) === normalizeSimilarityInputKey(importData[rowIndex]?.sku))
      || (!importedVariant && match.variants?.length === 1 ? match.variants[0] : undefined);
    const keepImportedVariantSku = importedVariant && !selectedVariant;
    setProducts((current) => [...current.filter((product: any) => String(product.id) !== String(match.id)), selectedCatalogProduct]);
    setImportData((current) => validateImportRows(current.map((row, index) => index === rowIndex
      ? {
        ...row,
        similarityResolution: 'USE_EXISTING',
        similarityProductId: match.id,
        skuResolution: 'LINK_EXISTING',
        productId: match.id,
        variantId: selectedVariant?.id,
        sku: selectedVariant?.sku || (keepImportedVariantSku ? row.sku : selectedProduct?.code || match.sku || match.code || row.sku),
        description: row.description || match.name,
        category: row.category || selectedProduct?.category?.name || selectedProduct?.category || match.category || '',
        categoryId: row.categoryId || selectedProduct?.categoryId || selectedProduct?.category?.id || '',
      }
      : row), [...products.filter((product: any) => String(product.id) !== String(match.id)), selectedCatalogProduct]));
    const remainingSimilarityGroups = similarPurchaseGroups.filter((candidate) => normalizeSimilarityInputKey(candidate.inputKey) !== groupKey);
    setSimilarPurchaseGroups(remainingSimilarityGroups);
    if (remainingSimilarityGroups.length === 0) setSimilarPurchaseAlertOpen(false);
    setSimilarPurchaseResolvingKey(null);
    toast.success(`Se vinculó ${selectedVariant ? `la variante ${selectedVariant.sku}` : `el producto ${match.name || match.code}`}. La cantidad de esta línea se conservará y se sumará al stock al recepcionar.`);
  }, [importData, products, similarPurchaseGroups, validateImportRows]);

  const createPurchaseSimilarityAsNew = useCallback((group: SimilarProductGroup, newSku?: string) => {
    const groupKey = normalizeSimilarityInputKey(group.inputKey);
    const exactSku = group.matches.some((match) => [match.code, match.sku, ...(match.variants || []).map((variant) => variant.sku)]
      .some((value) => normalizeSimilarityInputKey(value) === groupKey));
    const rowIndex = importData.findIndex((row) => [row.sku, row.description, row.parentProductCode]
      .some((value) => normalizeSimilarityInputKey(value) === groupKey));
    if (rowIndex < 0) return;
    const requestedSku = String(newSku || '').trim();
    if (exactSku && !requestedSku) {
      toast.error('Escribe un SKU nuevo para crear este registro.');
      return;
    }
    if (exactSku) {
      const normalizedRequestedSku = normalizeSimilarityInputKey(requestedSku);
      const matchesExistingProduct = Boolean(findImportProductMatch(requestedSku, importProductIndex));
      const duplicatesAnotherRow = importData.some((row, index) => index !== rowIndex && normalizeSimilarityInputKey(row.sku) === normalizedRequestedSku);
      if (!normalizedRequestedSku || matchesExistingProduct || duplicatesAnotherRow) {
        toast.error('El nuevo SKU ya existe o está repetido. Escribe un SKU diferente.');
        return;
      }
    }
    setImportData((current) => validateImportRows(current.map((row, index) => index === rowIndex
      ? { ...row, ...(exactSku ? { sku: requestedSku } : {}), similarityResolution: 'CREATE_NEW', similarityProductId: undefined, skuResolution: 'MANUAL', productId: undefined, variantId: undefined }
      : row)));
    const remainingSimilarityGroups = similarPurchaseGroups.filter((candidate) => normalizeSimilarityInputKey(candidate.inputKey) !== groupKey);
    setSimilarPurchaseGroups(remainingSimilarityGroups);
    if (remainingSimilarityGroups.length === 0) setSimilarPurchaseAlertOpen(false);
    toast.info('La fila se creará como un producto nuevo al recepcionar la orden.');
  }, [importData, importProductIndex, products, similarPurchaseGroups, validateImportRows]);

  const handleFinalPurchaseImport = guard('handleFinalPurchaseImport', async () => {
    if (importConfirmText !== 'IMPORTAR' || !localDoc) return;
    const validRows = importData.filter((row) => !row._hasError);
    const skipped = importData.length - validRows.length;
    setImporting(true);
    setImportProgress(15);
    const rowsToImport = validRows;
    try {
      // La importación solo agrega líneas a la orden. Para SKU nuevos se
      // conserva un snapshot pendiente; el catálogo y sus variantes se crean
      // dentro de la transacción de recepción, cuando la cantidad realmente
      // entra al inventario.
      setImportProgress(35);

      const importedItems = rowsToImport.map((row) => {
      const tax = calcItemTax(row);
      const withholding = calcItemWithholding(row);
      const quantity = Number(row.quantity);
      const unitPrice = Number(row.unitPrice);
      return {
        id: `import-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        productId: row.productId || '',
        variantId: row.variantId || null,
        code: row.sku,
        name: row.description || row.sku,
        description: row.description || row.sku,
        commercialNoteSnapshot: row.commercialNoteSnapshot || null,
        category: row.category,
        categoryId: row.categoryId
          || categories.find((c: any) => String(c.name || '').trim().toLowerCase() === String(row.category || '').trim().toLowerCase())?.id
          || '',
        stockApplies: String(localDoc.purchaseType || 'INVENTORY').toUpperCase() !== 'SERVICE',
        currentStock: row.currentStock,
        quantity,
        unitPrice,
        taxType: String(row.taxType || 'GRAVADO').toUpperCase(),
        taxRate: roundDecimal(tax.taxRate, 2),
        taxBase: roundDecimal(tax.taxBase, getCurrencyDecimalPlaces()),
        taxAmount: roundDecimal(tax.taxAmount, getCurrencyDecimalPlaces()),
        withholdingType: String(row.withholdingType || 'NONE').toUpperCase(),
        withholdingRate: roundDecimal(withholding.withholdingRate, 2),
        withholdingBase: roundDecimal(withholding.withholdingBase, getCurrencyDecimalPlaces()),
        withholdingTotal: roundDecimal(withholding.withholdingTotal, getCurrencyDecimalPlaces()),
        total: Number((quantity * unitPrice).toFixed(getCurrencyDecimalPlaces())),
        pendingCatalog: row.productId && !(row._advanced && row.variantLabel && !row.variantId)
          ? undefined
          : advancedImportCatalog
            ? buildPendingPurchaseCatalog(advancedImportCatalog, row, importCurrency, globalRate)
            : buildPendingPurchaseCatalogFromRow(row, importCurrency, globalRate),
      };
      });
      const currentItems = (localDoc.items || []) as any[];
      const combinedItems = [...currentItems, ...importedItems];
      const totals = calculateTotals(combinedItems);
      setLocalDoc((current) => current ? { ...current, items: combinedItems, ...totals } : current);
      setImportProgress(100);
      setImportResults({ success: importedItems.length, skipped: skipped + (validRows.length - rowsToImport.length), failed: 0, errors: [] });
      setImportPreviewOpen(false);
      setImportModalOpen(false);
      setImportConfirmOpen(false);
      setImportConfirmText('');
      setImportData([]);
      setImportFileName('');
      setAdvancedImportCatalog(null);
      setSimilarPurchaseGroups([]);
      setSimilarPurchaseResolvingKey(null);
      setSimilarPurchaseAlertOpen(false);
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo agregar la plantilla a la orden');
    } finally {
      setImporting(false);
      setImportProgress(0);
    }
  });

  useEffect(() => {
    if (editingId) {
      if (editingId === 'NEW') {
        const pre = prefillRef.current;
        if (pre) {
          prefillRef.current = null;
          const defaults = {
            supplierId: '',
            date: new Date().toISOString(),
            expectedDelivery: new Date(Date.now() + 7 * 86400000).toISOString(),
            currency: displayCurrency,
            exchangeRate: displayCurrency === 'NIO' ? 1 : globalRate,
            status: 'DRAFT',
            purchaseType: 'INVENTORY',
            requestedBy: 'Admin',
            address: '',
            items: [],
            subtotal: 0,
            taxAmount: 0,
            withholdingTotal: 0,
            withholdingBase: 0,
            total: 0
          };
          setLocalDoc({ ...defaults, ...pre } as Partial<PurchaseOrder>);
        } else if (!localDoc) {
          const defaults = {
            supplierId: '',
            date: new Date().toISOString(),
            expectedDelivery: new Date(Date.now() + 7 * 86400000).toISOString(),
            currency: displayCurrency,
            exchangeRate: displayCurrency === 'NIO' ? 1 : globalRate,
            status: 'DRAFT',
            purchaseType: 'INVENTORY',
            requestedBy: 'Admin',
            address: '',
            items: [],
            subtotal: 0,
            taxAmount: 0,
            withholdingTotal: 0,
            withholdingBase: 0,
            total: 0
          };
          setLocalDoc(defaults as Partial<PurchaseOrder>);
        }
      } else {
         const found = ordersList.find(x => x.id === editingId);
         if (found) {
           const cloned = JSON.parse(JSON.stringify(found));
           const orderCurrency = normalizePurchaseCurrency(cloned.currency || displayCurrency);
           cloned.currency = orderCurrency;
           cloned.exchangeRate = orderCurrency === 'NIO' ? 1 : (Number(cloned.exchangeRate) > 1 ? Number(cloned.exchangeRate) : globalRate);
           setLocalDoc(cloned);
         } else {
           setLocalDoc(null);
         }
      }
      setEvidenceFiles([]);
    } else {
      setLocalDoc(null);
      setEvidenceFiles([]);
    }
  }, [editingId, ordersList, displayCurrency, globalRate]);

  useEffect(() => {
    if (prefillDoc) {
      prefillRef.current = enrichPrefillItems(prefillDoc);
      setEditingId('NEW');
      onPrefillHandled?.();
    }
  }, [prefillDoc]);

  useEffect(() => {
    if (editingId === 'NEW' && localDoc && Array.isArray(localDoc.items) && productCatalog.length > 0) {
      const hasUnenriched = localDoc.items.some((it: any) => it.productId && (!it.code || !it.category));
      if (hasUnenriched) {
        const enriched = enrichPrefillItems(localDoc);
        setLocalDoc(enriched);
      }
    }
  }, [productCatalog, editingId, localDoc]);

  const enrichPrefillItems = (doc: any): any => {
    if (!doc || !Array.isArray(doc.items)) return doc;
    const items = doc.items.map((it: any) => {
      const prod = productCatalog.find((p: any) => String(p.id) === String(it.productId));
      const stockVal = prod
        ? getProductStockForWarehouse(prod, it.variantId, doc.warehouseId)
        : (it.currentStock ?? it.stock);
      if (prod) {
        const costPrice = Number(prod.costPrice ?? prod.cost ?? prod.price ?? it.unitPrice ?? 0);
        return {
          ...it,
          code: it.code || prod.code || prod.sku || '',
          name: it.name || prod.name || it.description || '',
          description: it.description || prod.name || it.name || '',
          category: prod.category?.name || prod.category || it.category || '',
          categoryId: it.categoryId || prod.categoryId || (prod.category?.id || ''),
          commercialNoteSnapshot: it.commercialNoteSnapshot || prod.commercialNote || null,
          stock: stockVal,
          currentStock: stockVal,
          unitPrice: (it.unitPrice != null && Number(it.unitPrice) > 0) ? Number(it.unitPrice) : costPrice,
        };
      }
      return { ...it, stock: stockVal, currentStock: stockVal };
    });
    return { ...doc, items, ...calculateTotals(items) };
  };


  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const filtered = ordersList.filter(o => {
    if (!matchesProduct(o)) return false;
    const orderStatus = normalizePurchaseOrderStatus(o.status);
    if (statusFilter === 'TO_APPROVE') {
      if (!isPurchaseOrderInProcess(orderStatus)) return false;
    } else if (statusFilter !== 'ALL' && normalizePurchaseOrderStatus(statusFilter) !== orderStatus) {
      return false;
    }
    if (!normalizedSearchTerm) return true;
    const haystack = [
      o.number,
      o.supplierOrderCode,
      ...(o.remisionNumbers || []),
      o.supplier?.name,
      o.address,
      o.requestedBy,
      o.notes,
      ...(o.items || []).flatMap((it: any) => [
        it.code,
        it.name,
        it.category,
        it.description,
      ]),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(normalizedSearchTerm);
  });

  const colFilters = useColumnFilters();
  const filterGetters = {
    number: (row: PurchaseOrder) => row.number || '',
    supplier: (row: PurchaseOrder) => row.supplier?.name || '-',
    date: (row: PurchaseOrder) => (row.date ? new Date(row.date).getTime() : null),
    total: (row: PurchaseOrder) => Number(row.total || 0),
    itemCount: (row: PurchaseOrder) => row.items?.length || 0,
    status: (row: PurchaseOrder) => normalizePurchaseOrderStatus(row.status),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const summaryFilterValues = useMemo(() => ({
    supplier: colFilters.state.supplier?.values || [],
    status: colFilters.state.status?.values || [],
  }), [colFilters.state.supplier?.values, colFilters.state.status?.values]);
  const serializedSummaryFilters = JSON.stringify(summaryFilterValues);
  const itemCountFilterValues = colFilters.state.itemCount?.values || [];
  const hasItemCountFilter = itemCountFilterValues.length > 0;
  const summaryQuery = useQuery({
    queryKey: ['purchases', 'orders-kpi-summary', user?.tenantId, selectedBranchId, summarySearch, serializedSummaryFilters],
    queryFn: ({ signal }) => purchaseOrdersService.getSummary({
      summarySearch: summarySearch || undefined,
      summaryFilters: serializedSummaryFilters,
      branchId: selectedBranchId || undefined,
    }, signal),
    enabled: !hasItemCountFilter && !productActive,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const itemCountFallbackQuery = useQuery({
    queryKey: ['purchases', 'orders-kpi-item-count-filter', user?.tenantId, selectedBranchId, summarySearch],
    queryFn: ({ signal }) => fetchAllReportPages<PurchaseOrder>(
      (filters) => purchaseOrdersService.getAll(filters, signal),
      { pageSize: 5000, report: true, branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasItemCountFilter && !productActive,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const itemCountFallbackRows = (productActive ? ordersList : itemCountFallbackQuery.data || []).filter((order) => {
    if (!matchesProduct(order)) return false;
    if (!normalizedSearchTerm) return true;
    const haystack = [order.number, order.supplierOrderCode, ...(order.remisionNumbers || []), order.supplier?.name, order.address, order.requestedBy, order.notes, ...(order.items || []).flatMap((item: any) => [item.code, item.name, item.category, item.description])].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(normalizedSearchTerm);
  });
  const clientSummary = hasItemCountFilter || productActive;
  const summaryRowsWithItemCountFilter = clientSummary
    ? colFilters.applyTo(itemCountFallbackRows, filterGetters)
    : undefined;
  const clientSummaryQuery = productActive ? productOrdersQuery : itemCountFallbackQuery;
  const summaryLoading = clientSummary
    ? clientSummaryQuery.isPending || clientSummaryQuery.isFetching
    : summaryQuery.isPending || summaryQuery.isFetching;
  const summaryError = clientSummary ? clientSummaryQuery.isError : summaryQuery.isError;
  const summaryReady = clientSummary
    ? clientSummaryQuery.data !== undefined
    : summaryQuery.data !== undefined;

  const statusOptionsForFilter = PURCHASE_ORDER_STATUS_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
    count: filtered.filter((order) => normalizePurchaseOrderStatus(order.status) === option.value).length,
  }));
  const itemCountOptions = [...new Set(filtered.map((order) => order.items?.length || 0))]
    .sort((a, b) => a - b)
    .map((value) => ({
      value: String(value),
      label: `${value} ${value === 1 ? 'ítem' : 'ítems'}`,
      count: filtered.filter((order) => (order.items?.length || 0) === value).length,
    }));

  const handleExportListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page', exportFilter = 'all') => {
    const exportToastId = toast.loading('Generando reporte de órdenes de compra...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<PurchaseOrder>((page, pageSize) => purchaseOrdersService.getAll({
          page,
          pageSize,
          report: true,
          export: true,
          search: searchTerm.trim() || undefined,
          status: statusFilter !== 'ALL' && statusFilter !== 'TO_APPROVE' ? statusFilter : undefined,
          branchId: selectedBranchId || undefined,
        }))
        : ordersList;
      const exportFiltered = allRows.filter((order) => {
        if (!matchesProduct(order)) return false;
        const orderStatus = normalizePurchaseOrderStatus(order.status);
        if (exportFilter === 'approved' && orderStatus !== 'APPROVED') return false;
        if (statusFilter === 'TO_APPROVE') {
          if (!isPurchaseOrderInProcess(orderStatus)) return false;
        } else if (statusFilter !== 'ALL' && normalizePurchaseOrderStatus(statusFilter) !== orderStatus) {
          return false;
        }
        if (!normalizedSearchTerm) return true;
        const haystack = [
          order.number,
          order.supplierOrderCode,
          ...(order.remisionNumbers || []),
          order.supplier?.name,
          order.address,
          order.requestedBy,
          order.notes,
          ...(order.items || []).flatMap((item: any) => [item.code, item.name, item.category, item.description]),
        ].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(normalizedSearchTerm);
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      const totalOrders = exportRows.reduce((sum, order) => sum + convertBetweenCurrencies(
        Number(order.total || 0),
        (order.currency || displayCurrency) as any,
        displayCurrency as any,
        Number(order.exchangeRate || globalRate || 1),
        Number(globalRate || 1),
      ), 0);
      await generatePurchaseListPDF({
        title: 'Órdenes de compra',
        rows: exportRows,
        subtitle: [`Búsqueda: ${searchTerm || 'Todas'}`, `Estado: ${statusFilter}`, selectedBranchId ? `Sucursal: ${selectedBranchId}` : '', exportFilter === 'approved' ? 'Solo aprobadas' : '', productActive ? `Producto: ${productLabel}` : ''].filter(Boolean).join(' · '),
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.purchase-order',
        summary: { label: `Total general · Cantidad: ${formatProductQuantity(exportRows.reduce((sum, order) => sum + orderQuantity(order), 0))}`, value: formatConvertedAmount(totalOrders, displayCurrency as any, globalRate), columnIndex: 6 },
        summaryPlacement: 'footer',
        columns: [
          { label: 'N° Orden', value: (row) => row.number },
          { label: 'Proveedor', value: (row) => row.supplier?.name || 'Sin proveedor' },
          { label: 'Fecha', value: (row) => row.date ? formatDateEs(row.date) : '—' },
          { label: 'Productos', value: (row) => orderProducts(row).map(([name, quantity]) => `${name}: ${formatProductQuantity(quantity)}`).join('\n') || '—' },
          { label: 'Ítems', align: 'center', value: (row) => String(row.items?.length || 0) },
          { label: 'Cant.', align: 'center', value: (row) => quantitySum((row.items || []).map((item: any) => Number(item.quantity || 0))) },
          { label: 'Total', align: 'right', value: (row) => formatConvertedAmount(Number(row.total || 0), row.currency, row.exchangeRate) },
          { label: 'Estado', align: 'center', value: (row) => getPurchaseOrderStatusOption(row.status).label },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el reporte', { id: exportToastId });
    }
  };

  const handleExportListExcel = async (scope: PdfExportScope = 'page', exportFilter = 'all') => {
    const exportToastId = toast.loading('Preparando Excel de órdenes de compra...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<PurchaseOrder>((page, pageSize) => purchaseOrdersService.getAll({
          page, pageSize, report: true, export: true,
          search: searchTerm.trim() || undefined,
          status: statusFilter !== 'ALL' && statusFilter !== 'TO_APPROVE' ? statusFilter : undefined,
          branchId: selectedBranchId || undefined,
        }))
        : ordersList;
      const exportRows = colFilters.applyTo(allRows.filter((order) => {
        if (!matchesProduct(order)) return false;
        const orderStatus = normalizePurchaseOrderStatus(order.status);
        if (exportFilter === 'approved' && orderStatus !== 'APPROVED') return false;
        if (statusFilter === 'TO_APPROVE' && !isPurchaseOrderInProcess(orderStatus)) return false;
        if (statusFilter !== 'ALL' && statusFilter !== 'TO_APPROVE' && normalizePurchaseOrderStatus(statusFilter) !== orderStatus) return false;
        if (!normalizedSearchTerm) return true;
        const haystack = [order.number, order.supplierOrderCode, ...(order.remisionNumbers || []), order.supplier?.name, order.address, order.requestedBy, order.notes, ...(order.items || []).flatMap((item: any) => [item.code, item.name, item.category, item.description])].filter(Boolean).join(' ').toLowerCase();
        return haystack.includes(normalizedSearchTerm);
      }), filterGetters);
      const statusText = statusFilter === 'ALL' ? 'Todos' : statusFilter === 'TO_APPROVE' ? 'Por aprobar' : getPurchaseOrderStatusOption(statusFilter).label;
      await exportPurchaseOrdersExcel(exportRows.map((order) => ({
        date: order.date,
        number: order.number || '—',
        supplierOrderCode: (order as any).supplierOrderCode || '—',
        supplier: order.supplier?.name || 'Sin proveedor',
        status: getPurchaseOrderStatusOption(order.status).label,
        currency: displayMode === 'ORIGINAL' ? (order.currency || '—') : displayCurrency,
        total: convertDisplayAmount(Number(order.total || 0), order.currency, order.exchangeRate),
        itemCount: order.items?.length || 0,
        quantity: orderQuantity(order),
        filteredQuantity: productActive ? orderQuantity(order, productFilter) : undefined,
        lines: (order.items || []).filter((item: any) => !productActive || String(item.productId) === productFilter).map((item: any) => ({
          code: item.code || item.sku || '—',
          product: item.name || item.description || '—',
          quantity: Number(item.quantity || 0),
          price: convertDisplayAmount(Number(item.unitPrice || item.price || 0), order.currency, order.exchangeRate),
          total: convertDisplayAmount(Number(item.total || Number(item.quantity || 0) * Number(item.unitPrice || 0)), order.currency, order.exchangeRate),
        })),
      })), {
        Buscar: searchTerm || 'Todas',
        Producto: productLabel,
        Estado: exportFilter === 'approved' ? 'Aprobada' : statusText,
        Alcance: scope === 'all' ? 'Todos los registros' : 'Página visible',
        Moneda: displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel,
      });
      toast.success('Excel de órdenes listo: revísalo y descárgalo.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el Excel', { id: exportToastId });
    }
  };

  const distinctSuppliers = [...new Map(filtered.map((o) => [o.supplier?.name || '-', o.supplier?.name || '-'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((o) => (o.supplier?.name || '-') === label).length }));

  const columns: ColumnDef<PurchaseOrder>[] = [
    { key: 'number',   header: 'N° Orden',   width: '140px',
      headerExtra: <ColumnFilterMenu label="N° Orden" sort={colFilters.state.number?.sort || null} onSort={(sort) => colFilters.setSort('number', sort)} />,
      render: (val, row) => (
        <div className="flex flex-col items-start gap-1">
          <span className="font-black font-mono text-primary text-xs">{val}</span>
          {((row as any).remisionNumbers || []).length > 0 && <span className="max-w-[220px] whitespace-normal break-words text-[10px] text-muted-foreground">Remisión: {(row as any).remisionNumbers.join(', ')}</span>}
          {(() => {
            const source = getPurchaseOrderOriginBadge(row);
            return source ? <Badge className={cn('border-none px-1.5 py-0 text-[8px] font-black', source.className)}>{source.label}</Badge> : null;
          })()}
        </div>
      ) },
    ...(fuelTrace ? [{ key: 'supplierOrderCode', header: 'Pedido proveedor', width: '150px',
      render: (_v: any, row: any) => <span className="font-mono text-xs font-bold">{row.supplierOrderCode || '-'}</span> }] as ColumnDef<PurchaseOrder>[] : []),
    { key: 'supplier', header: 'Proveedor',
      headerExtra: <ColumnFilterMenu label="Proveedor" options={distinctSuppliers} selected={colFilters.state.supplier?.values || []} onSelect={(values) => colFilters.setValues('supplier', values)} sort={colFilters.state.supplier?.sort || null} onSort={(sort) => colFilters.setSort('supplier', sort)} />,
      render: (_v, row) => <span className="font-bold text-sm">{row.supplier?.name||'-'}</span> },
    { key: 'date',     header: 'Fecha',     width: '110px',
      headerExtra: <ColumnFilterMenu label="Fecha" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />,
      render: (val) => <span className="text-xs text-muted-foreground">{val ? formatDateEs(val) : '-'}</span> },
    { key: 'itemCount', header: 'Ítems', width: '90px',
      headerExtra: <ColumnFilterMenu label="Ítems" options={itemCountOptions} selected={colFilters.state.itemCount?.values || []} onSelect={(values) => colFilters.setValues('itemCount', values)} sort={colFilters.state.itemCount?.sort || null} onSort={(sort) => colFilters.setSort('itemCount', sort)} sortType="number" />,
      render: (_val, row) => <span className="font-bold tabular-nums text-sm">{row.items?.length || 0}</span> },
    { key: 'productNames', header: 'Productos', width: '260px',
      render: (_v: any, row: any) => <div className="flex min-w-0 flex-col gap-0.5">{orderProducts(row).map(([name, quantity]) => <span key={name} className="whitespace-normal break-words text-xs">{name}: <b className="tabular-nums">{formatProductQuantity(quantity)}</b></span>)}</div> },
    { key: 'quantityTotal', header: fuelTrace ? 'Galones' : 'Cant. productos', width: '180px',
      render: (_v: any, row: any) => <span className="whitespace-normal font-bold tabular-nums text-sm">{quantitySum((row.items || []).map((item: any) => Number(item.quantity || 0)))}</span> },
    ...(productActive ? [{ key: 'productQuantity', header: 'Cant. filtrada', width: '120px',
      render: (_v: any, row: any) => <span className="font-bold tabular-nums text-sm text-primary">{orderQuantity(row, productFilter).toLocaleString('es-NI', { maximumFractionDigits: 3 })}</span> }] as ColumnDef<PurchaseOrder>[] : []),
    { key: 'total',    header: 'Total',     width: '130px',
      headerExtra: <ColumnFilterMenu label="Total" sort={colFilters.state.total?.sort || null} onSort={(sort) => colFilters.setSort('total', sort)} />,
      render: (val, row) => (
        <CurrencyValuationAmount amount={Number(val || 0)} sourceCurrency={row.currency} sourceExchangeRate={row.exchangeRate} className="font-black text-foreground" />
      ) },
    { key: 'status',   header: 'Estado',    width: '120px',
      headerExtra: <ColumnFilterMenu label="Estado" options={statusOptionsForFilter} selected={colFilters.state.status?.values || []} onSelect={(values) => colFilters.setValues('status', values)} sort={colFilters.state.status?.sort || null} onSort={(sort) => colFilters.setSort('status', sort)} />,
      render: (val, row: any) => { const option = getPurchaseOrderStatusOption(val); if (annulledOrderIds.has(String(row?.id))) return <Badge variant="outline" className={cn('text-[9px] font-black uppercase px-2 py-0.5 border-none', option.color)}>Anulada</Badge>; return <Badge variant="outline" className={cn('text-[9px] font-black uppercase px-2 py-0.5 border-none', option.color)}>{option.label}</Badge>; } },
  ];

  const handleUpdate = async (id: string | number, updates: Partial<PurchaseOrder>) => {
    const updateToastId = toast.loading('Guardando cambios en la orden de compra...');
    try { await purchaseOrdersService.update(id as string, updates); toast.success('Orden actualizada', { id: updateToastId }); onRefresh(); }
    catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar', { id: updateToastId }); throw new Error('Update failed'); }
  };

  const handleCancelConfirm = guard('handleCancelConfirm', async () => {
    if (!canPerform('PURCHASES_ORDERS', 'read') || !canPerform('PURCHASES_ORDERS', 'reject')) return;
    const requestedCancelIds = [...(pendingCancelId ? [pendingCancelId] : []), ...pendingBulkCancelIds];
    const cancelIds = requestedCancelIds.filter((id) => {
      const status = String(ordersList.find((order) => order.id === id)?.status || '').toUpperCase();
      return isPurchaseOrderInProcess(status);
    });
    if (cancelIds.length === 0 || !cancelReason.trim()) return;
    setCancelLoading(true);
    const cancelToastId = toast.loading(cancelIds.length === 1 ? 'Rechazando orden de compra...' : `Rechazando ${cancelIds.length} órdenes de compra...`);
    try {
      for (const id of cancelIds) {
        await purchaseOrdersService.reject(id, cancelReason.trim());
      }
      toast.success(cancelIds.length === 1 ? 'Orden de compra rechazada' : `${cancelIds.length} órdenes de compra rechazadas`, { id: cancelToastId });
      setPendingCancelId(null);
      setPendingBulkCancelIds([]);
      setCancelReason('');
      setPreviewOrder(null);
      if (editingId && cancelIds.includes(editingId)) setEditingId(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al rechazar', { id: cancelToastId });
    } finally {
      setCancelLoading(false);
    }
  });

  const handleApproveOrder = guard('handleApproveOrder', async (orderId: string) => {
    if (!canPerform('PURCHASES_ORDERS', 'read') || !canPerform('PURCHASES_ORDERS', 'approve')) return;
    if (!pendingApproveOrder || String(pendingApproveOrder.id) !== String(orderId) || !isPurchaseOrderInProcess(pendingApproveOrder.status)) return;
    setApproving(true);
    const approveToastId = toast.loading('Aprobando orden de compra y preparando recepción...');
    try {
      const result = await purchaseOrdersService.approve(orderId) as any;
      // Empresas con ingreso directo: la recepción ya vuelve recibida y no hay nada que completar.
      const enteredStock = String(result?.receipt?.status || '').toUpperCase() === 'RECEIVED';
      toast.success(enteredStock
        ? 'Orden aprobada. Los productos ya ingresaron al inventario.'
        : result?.receipt?.number
        ? `Orden aprobada. Recepción ${result.receipt.number} preparada.`
        : 'Orden de compra aprobada', { id: approveToastId });
      setPendingApproveOrder(null);
      setPreviewOrder(null);
      if (editingId === orderId) setEditingId(null);
      if (!enteredStock) onApprovedToReceipt?.(result?.receipt);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al aprobar', { id: approveToastId });
      onRefresh();
    } finally {
      setApproving(false);
    }
  });

  const handleSubmitOrder = guard('handleSubmitOrder', async (orderId: string) => {
    if (!canPerform('PURCHASES_ORDERS', 'read') || !canPerform('PURCHASES_ORDERS', 'submit')) return;
    setSubmittingOrderId(orderId);
    const submitToastId = toast.loading('Enviando orden de compra a proceso...');
    try {
      await purchaseOrdersService.submit(orderId);
      toast.success('Orden enviada a proceso', { id: submitToastId });
      setPreviewOrder(null);
      setEditingId(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo enviar la orden a proceso', { id: submitToastId });
    } finally {
      setSubmittingOrderId(null);
    }
  });

  const handleDownloadOrderPdf = async (order: Partial<PurchaseOrder>, format: PdfDownloadFormat = 'configured') => {
    const pdfToastId = toast.loading('Generando PDF de la orden de compra...');
    try {
      await generatePurchaseRecordPDF({
        format,
        targetKey: 'compras.purchase-order',
        document: {
          title: 'Orden de compra',
          number: String(order.number || 'Sin número'),
          date: order.date ? formatDateEs(order.date) : undefined,
          status: getPurchaseOrderStatusOption(order.status).label,
          supplier: order.supplier?.name || 'Sin proveedor',
          fields: [
            { label: 'Solicitud de compra', value: order.purchaseRequestNumber || 'No vinculada' },
            ...(fuelTrace ? [] : [{ label: 'Dirección', value: order.address || '—' }]),
            { label: 'Bodega', value: order.warehouse?.name || '—' },
          ],
          lines: (order.items || []).map((item: any) => ({
            description: getPurchaseOrderItemDisplayName(item),
            code: item.code,
            productCode: item.productCode,
            variantId: item.variantId,
            variantSku: item.variantSku,
            variantName: item.variantName,
            variantAttributes: item.variantAttributes,
            variant: item.variant,
            quantity: Number(item.quantity || 0),
            unitPrice: formatConvertedAmount(Number(item.unitPrice || 0), order.currency, order.exchangeRate || globalRate),
            total: formatConvertedAmount(Number(item.total || (Number(item.quantity || 0) * Number(item.unitPrice || 0))), order.currency, order.exchangeRate || globalRate),
            secondary: [item.category, item.commercialNoteSnapshot ? `Nota: ${item.commercialNoteSnapshot}` : ''].filter(Boolean).join(' · '),
          })),
          totals: [
            { label: 'Subtotal', value: formatConvertedAmount(Number(order.subtotal || 0), order.currency, order.exchangeRate || globalRate) },
            { label: 'Impuestos', value: formatConvertedAmount(Number(order.taxAmount || order.tax || 0), order.currency, order.exchangeRate || globalRate) },
            { label: 'Descuento', value: formatConvertedAmount(Number(order.withholdingAmount ?? order.withholdingTotal ?? 0), order.currency, order.exchangeRate || globalRate) },
          ],
          total: formatConvertedAmount(Number(order.total || 0), order.currency, order.exchangeRate || globalRate),
          totalLabel: 'Total',
          notes: order.notes,
        },
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: pdfToastId });
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo generar el PDF', { id: pdfToastId });
    }
  };

  const buildOrderPanel = (order: Partial<PurchaseOrder>): SalesDocumentPanelData => ({
    id: String(order.id || ''),
    number: String(order.number || 'Sin número'),
    title: 'Orden de compra',
    customerName: order.supplier?.name || 'Sin proveedor',
    hideCustomer: true,
    status: normalizePurchaseOrderStatus(order.status),
    sourceLabel: order.purchaseRequestId || order.purchaseRequestNumber ? 'Desde solicitud de compra' : undefined,
    totalLabel: formatConvertedAmount(Number(order.total || 0), order.currency, order.exchangeRate || globalRate),
    sourceCurrency: order.currency,
    sourceExchangeRate: order.exchangeRate || globalRate,
    summaryDetails: [
      { label: 'Líneas', value: String(order.items?.length || 0) },
      { label: 'Bodega', value: order.warehouse?.name || 'No indicada' },
      { label: 'Moneda', value: String(order.currency || displayCurrency).toUpperCase() },
    ],
    metadata: [
      { label: 'Proveedor', value: order.supplier?.name || 'No disponible' },
      ...(fuelTrace ? [{ label: 'Pedido del proveedor Nº', value: (order as any).supplierOrderCode || 'Sin código' }] : []),
      ...(fuelTrace ? [{ label: 'Remisiones', value: ((order as any).remisionNumbers || []).join(', ') || 'Sin remisión' }] : []),
      { label: 'Fecha', value: order.date ? formatDateEs(order.date) : 'No disponible' },
      ...(fuelTrace ? [] : [{ label: 'Dirección', value: order.address || 'No disponible' }]),
    ],
    lines: (order.items || []).map((item: any, index) => ({
      id: String(item.id || item.productId || index),
      description: getPurchaseOrderItemDisplayName(item),
      quantity: Number(item.quantity || 0),
      unitPriceLabel: formatConvertedAmount(Number(item.unitPrice || 0), order.currency, order.exchangeRate || globalRate),
      totalLabel: formatConvertedAmount(Number(item.total || (Number(item.quantity || 0) * Number(item.unitPrice || 0))), order.currency, order.exchangeRate || globalRate),
      secondaryLabel: [item.code ? `Código: ${item.code}${item.category ? ` · ${item.category}` : ''}` : item.category, item.commercialNoteSnapshot ? `Nota: ${item.commercialNoteSnapshot}` : ''].filter(Boolean).join(' · '),
    })),
    notes: order.notes,
  });

  // Órdenes aprobadas cuya recepción quedó sin procesar (empresas con ingreso directo).
  const handleEnterStock = guard('handleEnterStock', async (orderId: string) => {
    const toastId = toast.loading('Ingresando al inventario...');
    try {
      await purchaseOrdersService.approve(orderId);
      toast.success('Los productos ingresaron al inventario.', { id: toastId });
      setPreviewOrder(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo ingresar al inventario', { id: toastId });
    } finally {
      onRefresh();
    }
  });

  const renderOrderDetailPanel = () => (<>
    <PriceUnlockDialog open={Boolean(previewOrder) && pricesLocked(previewOrder?.id)} onUnlock={() => setUnlockedOrderId(String(previewOrder?.id))} onClose={() => setPreviewOrder(null)} />
    <SalesDocumentDetailSheet
      key={previewOrder?.id || 'purchase-order-detail'}
      document={previewOrder ? buildOrderPanel(previewOrder) : null}
      entity="PURCHASE_ORDER"
      open={Boolean(previewOrder) && !pricesLocked(previewOrder?.id)}
      onClose={() => setPreviewOrder(null)}
      onOpenDocument={() => {
        if (!previewOrder) return;
        setPreviewOrder(null);
        setEditingId(String(previewOrder.id));
      }}
      extraContent={fuelTrace && previewOrder ? <LinkedSalesList purchaseOrderId={String(previewOrder.id)} version={String((previewOrder as any).supplierOrderCode || '')} /> : undefined}
      extraActions={previewOrder ? <>
        {canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'submit') && normalizePurchaseOrderStatus(previewOrder.status) === 'DRAFT' && <Button type="button" variant="outline" className="rounded-xl" disabled={submittingOrderId === previewOrder.id} onClick={() => void handleSubmitOrder(String(previewOrder.id))}><ArrowRight className="mr-2 size-4" />Enviar a proceso</Button>}
        {canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'approve') && isPurchaseOrderInProcess(previewOrder.status) && <Button type="button" className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => { setPreviewOrder(null); setPendingApproveOrder(previewOrder); }}><CheckCircle2 className="mr-2 size-4" />Aprobar</Button>}
        {canPerform('PURCHASES_ORDERS', 'edit') && PURCHASE_ORDER_ACTIONABLE_STATUSES.includes(normalizePurchaseOrderStatus(previewOrder.status)) && <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setPreviewOrder(null); setEditingId(String(previewOrder.id)); }}><Pencil className="mr-2 size-4" />Editar</Button>}
        {canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'reject') && isPurchaseOrderInProcess(previewOrder.status) && <Button type="button" variant="outline" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" onClick={() => { setPreviewOrder(null); setPendingCancelId(String(previewOrder.id)); setCancelReason(''); }}><Ban className="mr-2 size-4" />Rechazar</Button>}
        {directReceipt && canPerform('PURCHASES_ORDERS', 'approve') && normalizePurchaseOrderStatus(previewOrder.status) === 'APPROVED' && <Button type="button" variant="outline" className="rounded-xl" onClick={() => void handleEnterStock(String(previewOrder.id))}>Ingresar al inventario</Button>}
        {previewOrder.id && normalizePurchaseOrderStatus(previewOrder.status) === 'APPROVED' && <RequestOrderCancellationButton documentType="PURCHASE_ORDER" documentId={String(previewOrder.id)} documentNumber={String(previewOrder.number || '')} />}
      </> : undefined}
      onDownloadPdf={canPerform('PURCHASES_ORDERS', 'export') ? (format) => previewOrder ? void handleDownloadOrderPdf(previewOrder, format) : undefined : undefined}
    />
  </>);

  const handleSaveDoc = guard('handleSaveDoc', async (newStatus: 'DRAFT' | 'IN_PROCESS' = 'DRAFT') => {
    if (editingId === 'NEW' ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')) return;
    if (!localDoc?.supplierId) return toast.error('Debe seleccionar un proveedor');
    if (!pharmacyFlow && !fuelTrace && !String(localDoc.address || '').trim()) return toast.error('Debe ingresar la dirección');
    if ((localDoc.items || []).length === 0) return toast.error('Debe agregar al menos un ítem');
    if ((localDoc.items || []).some((it: any) => !String(it.code || '').trim() || !String(it.name || '').trim())) {
      return toast.error('Cada ítem requiere código y nombre');
    }
    if ((localDoc.items || []).some((it: any) => !String(it.category || '').trim())) {
      return toast.error('Cada producto debe tener una categoría. Selecciónala o créala antes de guardar.');
    }
    const requiresWarehouse = String(localDoc.purchaseType || 'INVENTORY').toUpperCase() === 'INVENTORY'
      || (localDoc.items || []).some((it: any) => it.stockApplies === true);
    if (requiresWarehouse && !String(localDoc.warehouseId || '').trim()) {
      return toast.error('Selecciona una bodega destino de la sucursal activa.');
    }

    if (pharmacyFlow) {
      for (const [index, line] of (localDoc.items || []).entries()) {
        const problem = purchaseDetailsProblem((line as any).purchaseDetails);
        if (problem) return toast.error(`Producto ${index + 1}: ${problem}`);
      }
    }

    const normalizedItems = (localDoc.items || []).map((it: any) => {
      const quantity = normalizePurchaseOrderQuantity(it.quantity, purchaseItemAllowsFractions(it));
      const unitPrice = Math.max(0, Number(it.unitPrice || 0));
      const taxType = it.taxType || 'GRAVADO';
      const tax = calcItemTax({ ...it, quantity, unitPrice, taxType });
      const withholding = calcItemWithholding({ ...it, quantity, unitPrice });
      return {
        ...it,
        supplierPriceListId: it.productId ? (it.supplierPriceListId || null) : null,
        quantity,
        unitPrice,
        taxType,
        taxRate: roundDecimal(tax.taxRate, 2),
        taxBase: roundDecimal(tax.taxBase, getCurrencyDecimalPlaces()),
        taxAmount: roundDecimal(tax.taxAmount, getCurrencyDecimalPlaces()),
        withholdingType: it.withholdingType || 'NONE',
        withholdingRate: roundDecimal(withholding.withholdingRate, 2),
        withholdingBase: roundDecimal(withholding.withholdingBase, getCurrencyDecimalPlaces()),
        total: Number((quantity * unitPrice).toFixed(getCurrencyDecimalPlaces())),
      };
    });
    const calculatedTotals = calculateTotals(normalizedItems as any[]);
    const currentOrderStatus = normalizePurchaseOrderStatus(localDoc.status);
    const statusToSave = editingId === 'NEW'
      ? newStatus
      : (PURCHASE_ORDER_ACTIONABLE_STATUSES.includes(newStatus) && PURCHASE_ORDER_ACTIONABLE_STATUSES.includes(currentOrderStatus)
        ? (currentOrderStatus === 'IN_PROCESS' && newStatus === 'DRAFT' ? currentOrderStatus : newStatus)
        : currentOrderStatus);
    if (statusToSave === 'IN_PROCESS' && currentOrderStatus === 'DRAFT' && !canPerform('PURCHASES_ORDERS', 'submit')) {
      return toast.error('Tu rol no permite enviar la orden a proceso. Guarda el borrador o solicita ese permiso.');
    }
    const orderCurrency = normalizePurchaseCurrency(localDoc.currency || displayCurrency);
    const orderExchangeRate = orderCurrency === 'NIO' ? 1 : (Number(localDoc.exchangeRate) > 0 ? Number(localDoc.exchangeRate) : globalRate);
    const cleanedDoc: any = {
      ...localDoc,
      currency: orderCurrency,
      exchangeRate: orderExchangeRate,
      status: statusToSave,
      isService: localDoc.purchaseType === 'SERVICE',
      purchaseRequestId: localDoc.purchaseRequestId || null,
      purchaseRequestNumber: localDoc.purchaseRequestNumber || null,
      taxRate: 0,
      withholdingRate: 0,
      subtotal: Number(calculatedTotals.subtotal || 0),
      taxAmount: Number(calculatedTotals.taxAmount || 0),
      withholdingTotal: Number(calculatedTotals.withholdingTotal || 0),
      withholdingBase: Number(calculatedTotals.withholdingBase || 0),
      total: Number(calculatedTotals.total || 0),
      items: normalizedItems.map((it: any) => ({
        ...it,
        description: it.description || it.name || '',
        quantity: normalizePurchaseOrderQuantity(it.quantity, purchaseItemAllowsFractions(it)),
        unitPrice: Number(it.unitPrice || 0),
        taxType: it.taxType || 'GRAVADO',
        taxRate: Number(it.taxRate || 0),
        taxBase: Number(it.taxBase || 0),
        taxAmount: Number(it.taxAmount || 0),
        withholdingType: it.withholdingType || 'NONE',
        withholdingRate: Number(it.withholdingRate || 0),
        withholdingBase: it.withholdingType === 'NONE' ? 0 : Number(it.withholdingBase || 0),
        accountId: it.accountId || null,
        costCenterId: it.costCenterId || null,
        stock: it.stock === '' || it.stock === undefined || it.stock === null ? undefined : Number(it.stock),
        total: Number(it.total || 0),
      })),
    };

    const saveToastId = toast.loading(editingId === 'NEW'
      ? (statusToSave === 'DRAFT' ? 'Guardando orden de compra como borrador...' : 'Registrando orden de compra...')
      : 'Guardando orden de compra...');
    if (evidenceFiles.length > 0) {
      const uploaded: { url: string; name: string; type: string; size: number }[] = [];
      for (const file of evidenceFiles) {
        const isImage = file.type.startsWith('image/');
        if (isImage && file.size > MAX_EVIDENCE_IMAGE_BYTES) {
          toast.error(`La imagen original "${file.name}" es muy pesada. Máximo 10 MB`, { id: saveToastId });
          return;
        }
        if (!isImage && file.size > MAX_EVIDENCE_FILE_BYTES) {
          toast.error(`El archivo "${file.name}" es muy pesado. Máximo 10MB`, { id: saveToastId });
          return;
        }
        try {
          const evidence = await storageService.uploadFile('purchase-evidence', file, { folder: 'ordenes' });
          uploaded.push({ url: evidence.uri, name: file.name, type: file.type, size: file.size });
        } catch {
          toast.error(`No se pudo procesar el archivo "${file.name}"`, { id: saveToastId });
          return;
        }
      }
      cleanedDoc.evidenceFiles = uploaded;
      cleanedDoc.evidenceFileUrl = uploaded[0]?.url;
      cleanedDoc.evidenceFileName = uploaded[0]?.name;
      cleanedDoc.evidenceFileType = uploaded[0]?.type;
      cleanedDoc.evidenceFileSize = uploaded[0]?.size;
    }
    
    try {
      if (editingId === 'NEW') {
        await purchaseOrdersService.create(cleanedDoc);
        toast.success(statusToSave === 'DRAFT' ? 'Orden guardada como borrador' : 'Orden guardada en proceso', { id: saveToastId });
      } else {
        await purchaseOrdersService.update(editingId!, cleanedDoc);
        toast.success('Orden guardada', { id: saveToastId });
      }
      setEditingId(null);
      setEvidenceFiles([]);
      onRefresh();
    } catch (e: any) {
      const msg = e?.response?.data?.message || e?.message || '';
      if (msg.toLowerCase().includes('no existe') || e?.response?.status === 404) {
        toast.error('Uno de los productos seleccionados ya no está disponible o fue eliminado. Verifica los ítems e intenta de nuevo.', { id: saveToastId });
      } else {
        toast.error(msg || 'Error al guardar la orden de compra', { id: saveToastId });
      }
    }
  });

  const handleDeleteItem = (idx: number) => {
    if (!localDoc) return;
    const newItems = [...(localDoc.items || [])];
    newItems.splice(idx, 1);
    recalculateTotals(newItems);
  };

  const calculateTotals = (items: any[]) => {
    const subtotal = items.reduce((acc, it) => acc + (Number(it.quantity||0) * Number(it.unitPrice||0)), 0);
    const taxAmount = items.reduce((acc, it) => acc + calcItemTax(it).taxAmount, 0);
    const withholdingTotal = items.reduce((acc, it) => acc + calcItemWithholding(it).withholdingTotal, 0);
    const withholdingBase = items.reduce((acc, it) => acc + calcItemWithholding(it).withholdingBase, 0);
    const total = subtotal + taxAmount - withholdingTotal;
    return { subtotal, taxAmount, withholdingTotal, withholdingBase, total };
  };

  // Con el interruptor activo, el precio de cada línea sale de las listas vinculadas al proveedor.
  const { supplierPriceListsEnabled, supplierPriceManualEdit } = usePurchaseGeneralSettings();
  const supplierListsQuery = useQuery({
    queryKey: ['purchases', 'supplier-price-lists', user?.tenantId, 'for-supplier', localDoc?.supplierId],
    queryFn: () => supplierPriceListsService.forSupplier(String(localDoc?.supplierId)),
    enabled: supplierPriceListsEnabled && Boolean(editingId && localDoc?.supplierId),
  });
  const supplierLists = supplierListsQuery.data || [];

  useEffect(() => {
    const lists = supplierListsQuery.data;
    if (!supplierPriceListsEnabled || !lists || !localDoc?.items?.length) return;
    // En una orden nueva sin edición manual, las líneas importadas, clonadas o precargadas también toman la lista.
    const items = (localDoc.items as any[]).map((item) => (
      !supplierPriceManualEdit && editingId === 'NEW' && item.productId && item.listPending === undefined
        ? { ...item, listPending: true } : item));
    if (!items.some((item) => item.listPending && item.productId)) return;
    const currency = normalizePurchaseCurrency(localDoc.currency || displayCurrency);
    const priced = applyPendingListPrices(items, lists, {
      currency, exchangeRate: currency === 'NIO' ? 1 : (Number(localDoc.exchangeRate) > 1 ? Number(localDoc.exchangeRate) : globalRate),
    }).map((item: any, index) => {
      if (item === items[index]) return item;
      const fresh = { ...item, taxBase: 0, withholdingBase: 0 };
      const tax = calcItemTax(fresh);
      const withholding = calcItemWithholding(fresh);
      return { ...fresh, ...tax, withholdingBase: withholding.withholdingBase, withholdingRate: withholding.withholdingRate };
    });
    recalculateTotals(priced);
  }, [supplierListsQuery.data, localDoc?.items, supplierPriceListsEnabled, supplierPriceManualEdit, editingId]);

  const handleItemChange = (idx: number, field: string, value: any) => {
    if (!localDoc) return;
    const currentItem = (localDoc.items || [])[idx] as any;
    if (currentItem?.productId && LINKED_PRODUCT_LOCKED_FIELDS.has(field)) return;
    setLocalDoc((prev) => {
      if (!prev) return prev;
      const newItems = [...(prev.items || [])];
      const nextValue = field === 'quantity' && value !== ''
        ? normalizePurchaseOrderQuantity(value, purchaseItemAllowsFractions(currentItem))
        : value;
      newItems[idx] = { ...newItems[idx], [field]: nextValue };

      if (field === 'stockApplies' && !value) {
        newItems[idx].stock = undefined;
      }

      // La base guardada pertenece a la cantidad y el precio anteriores.
      if (field === 'quantity' || field === 'unitPrice') {
        newItems[idx].taxBase = 0;
        newItems[idx].withholdingBase = 0;
      }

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
          newItems[idx].taxRate = roundDecimal(tax.taxRate, 2);
          newItems[idx].taxBase = roundDecimal(tax.taxBase, getCurrencyDecimalPlaces());
          newItems[idx].taxAmount = roundDecimal(tax.taxAmount, getCurrencyDecimalPlaces());
        }
        const wt = (newItems[idx].withholdingType || 'NONE').toUpperCase();
        if (wt === 'NONE') {
          newItems[idx].withholdingRate = 0;
          newItems[idx].withholdingBase = 0;
        } else {
          const withholding = calcItemWithholding(newItems[idx]);
          newItems[idx].withholdingRate = roundDecimal(withholding.withholdingRate, 2);
          newItems[idx].withholdingBase = roundDecimal(withholding.withholdingBase, getCurrencyDecimalPlaces());
        }
        newItems[idx].total = roundDecimal(sub, 2);
      }
      const totals = calculateTotals(newItems);
      return { ...prev, items: newItems, ...totals };
    });
  };

  const handleSelectExistingProduct = (idx: number, productId: string) => {
    if (!localDoc) return;
    const selected = products.find((p: any) => String(p.id) === String(productId));
    if (!selected) return;

    if (Array.isArray(selected.variants) && selected.variants.length > 0) {
      setVariantPickerProduct(selected);
      setVariantPickerIdx(idx);
      setVariantPickerOpen(true);
      return;
    }

    applyProductToItem(idx, selected);
  };

  const applyProductToItem = (idx: number, selected: any) => {
    if (!localDoc) return;

    const newItems = [...(localDoc.items || [])];
    const currentItem = newItems[idx] || {};
    const selectedVariant = selected.variantId && Array.isArray(selected.variants)
      ? selected.variants.find((variant: any) => String(variant.id) === String(selected.variantId))
      : undefined;
    const purchasePrice = selectedVariant?.costPrice !== null && selectedVariant?.costPrice !== undefined
      ? Number(selectedVariant.costPrice)
      : Number(selected.costPrice ?? selected.cost ?? selected.price ?? 0) + Number(selectedVariant?.costModifier || 0);
    const currentStock = getProductStockForWarehouse(selected, selectedVariant?.id, localDoc.warehouseId)
      ?? (selected.quantity ?? 0);
    const quantity = normalizePurchaseOrderQuantity(currentItem.quantity, purchaseItemAllowsFractions(currentItem));
    const lineTotal = Number((quantity * purchasePrice).toFixed(getCurrencyDecimalPlaces()));
    const categoryId = selected.categoryId || selected.category?.id || categories.find((category: any) =>
      String(category.name || '').trim().toLowerCase() === String(selected.category?.name || selected.category || '').trim().toLowerCase()
    )?.id || '';
    newItems[idx] = {
      ...currentItem,
      productId: selected.id,
      variantId: selected.variantId || null,
      code: selected.code || selected.sku || '',
      name: selected.name || '',
      description: selected.description || selected.name || '',
      commercialNoteSnapshot: selected.commercialNote || null,
      category: selected.category?.name || selected.category || categoryId || '',
      categoryId,
      stockApplies: localDoc.purchaseType === 'SERVICE' ? false : true,
      stock: Number(currentStock),
      currentStock: Number(currentStock),
      unitPrice: purchasePrice,
      // La lista del proveedor, si la función está activa, reemplaza este precio en cuanto se conozca.
      supplierPriceListId: null,
      listPending: true,
      // El IVA no se asume: la línea empieza exenta y quien arma la orden lo marca.
      taxType: 'EXENTO',
      taxRate: 0,
      taxBase: 0,
      taxAmount: 0,
      withholdingType: 'NONE',
      withholdingRate: 0,
      withholdingBase: 0,
      quantity,
      total: lineTotal,
    };
    recalculateTotals(newItems);
  };

  const handlePurchaseVariantSelected = (variant: any) => {
    if (!variantPickerProduct) return;
    const selected = {
      ...variantPickerProduct,
      id: variantPickerProduct.id,
      code: variant.sku || variantPickerProduct.code,
      name: buildVariantDisplayName(variantPickerProduct.name, variant),
      costPrice: variant.costPrice !== null && variant.costPrice !== undefined && Number.isFinite(Number(variant.costPrice))
        ? Number(variant.costPrice)
        : Math.max(0, Number(variantPickerProduct.costPrice || 0) + Number(variant.costModifier || 0)),
      variantId: variant.id,
    };
    applyProductToItem(variantPickerIdx, selected);
  };

  const recalculateTotals = (items: any[]) => {
    const totals = calculateTotals(items);
    setLocalDoc(prev => ({ ...prev!, items, ...totals }));
  };

  const importedSalePrices = advancedImportCatalog?.prices || [];
  const importedSalePriceLists = [...new Set(importedSalePrices.map((price) => {
    const configured = purchasePriceLists.find((list) => String(list.code).toUpperCase() === String(price.priceListCode).toUpperCase());
    return configured?.name || price.priceListCode;
  }).filter(Boolean))];

  if (importPreviewOpen) {
    return (
      <>
      <ProductSimilarityAlert
        open={similarPurchaseAlertOpen && similarPurchaseGroups.length > 0}
        groups={similarPurchaseGroups}
          title="Alerta: posible producto existente en la orden"
          description="Se encontraron coincidencias por nombre, marca, SKU o atributos. Revisa si corresponde a un producto con variante o sin variante. Si el SKU es exacto, debes cambiarlo para crear un registro nuevo."
          selectionHint="Puedes crear un registro nuevo con otro SKU o vincularlo al producto/variante existente. Si lo vinculas, la cantidad de esta línea se conservará y se sumará al stock al recepcionar. En productos con variantes, la suma se hace sobre la variante seleccionada, no sobre el producto padre. El costo se calculará ponderando las existencias actuales y la entrada."
        canSelectParentForGroup={(group) => {
          const groupKey = normalizeSimilarityInputKey(group.inputKey);
          const row = importData.find((candidate) => [candidate.sku, candidate.description, candidate.parentProductCode]
            .some((value) => normalizeSimilarityInputKey(value) === groupKey));
          return Boolean(row?._advanced && row.variantLabel);
        }}
        resolvingKey={similarPurchaseResolvingKey}
        onOpenChange={(value) => { setSimilarPurchaseAlertOpen(value); if (!value) setSimilarPurchaseResolvingKey(null); }}
        onSelectExisting={(group, match, variant) => resolvePurchaseSimilarity(group, match, variant)}
        onCreateNew={(group, newSku) => createPurchaseSimilarityAsNew(group, newSku)}
        allowExactSkuCreateInput
        lineDetailsForGroup={(group) => {
          const groupKey = normalizeSimilarityInputKey(group.inputKey);
          const rowIndex = importData.findIndex((row) => [row.sku, row.description, row.parentProductCode]
            .some((value) => normalizeSimilarityInputKey(value) === groupKey));
          const row = rowIndex >= 0 ? importData[rowIndex] : undefined;
          if (!row) return undefined;
          return {
            unitPrice: row.unitPrice,
            currentStock: row.currentStock,
            currency: normalizePurchaseCurrency(importCurrency),
          };
        }}
      />
        <PurchaseImportPreview
          rows={importData}
          products={products}
          fileName={importFileName}
          isSidebarCollapsed={isSidebarCollapsed}
          importing={importing}
          progress={importProgress}
          currency={normalizePurchaseCurrency(localDoc?.currency || displayCurrency)}
          importCurrency={importCurrency}
          warehouseName={availableWarehouseCatalog.find((warehouse: any) => String(warehouse.id) === String(localDoc?.warehouseId))?.name || (String(localDoc?.purchaseType || 'INVENTORY').toUpperCase() === 'SERVICE' ? 'No aplica · Servicio' : undefined)}
          conversionRate={globalRate}
          categoryOptions={categories}
          exchangeRate={Number(localDoc?.exchangeRate || globalRate || 1)}
          taxOptions={taxOptions}
          withholdingOptions={withholdingOptions}
          onRowUpdate={handlePurchaseImportRowUpdate}
          onCategoryChange={handlePurchaseImportCategoryChange}
          onCreateCategory={handleCreatePurchaseImportCategory}
          onImportCurrencyChange={handlePurchaseImportCurrencyChange}
          onDownloadErrors={handleDownloadPurchaseImportErrors}
          onConfirm={handlePurchaseImportConfirm}
          salePriceCount={importedSalePrices.length}
          salePriceLists={importedSalePriceLists}
          hasAdvancedCatalog={Boolean(advancedImportCatalog)}
          similarityPendingCount={similarPurchaseGroups.length}
          onReviewSimilarities={() => setSimilarPurchaseAlertOpen(true)}
          onBack={() => { setSimilarPurchaseGroups([]); setSimilarPurchaseResolvingKey(null); setSimilarPurchaseAlertOpen(false); setImportPreviewOpen(false); setImportModalOpen(true); }}
        />
        <Dialog open={importConfirmOpen && !importing} onOpenChange={setImportConfirmOpen}>
          <DialogContent className="max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle>Agregar productos a la orden</DialogTitle>
              <DialogDescription>Las líneas válidas se agregarán a la orden actual. Los productos y variantes nuevos quedan pendientes y se crearán únicamente al recepcionar. Después pulsa Guardar para persistir la orden. Escribe IMPORTAR para confirmar.</DialogDescription>
            </DialogHeader>
            <Input value={importConfirmText} onChange={(event) => setImportConfirmText(event.target.value.toUpperCase())} placeholder="IMPORTAR" autoFocus />
            <DialogFooter>
              <Button variant="outline" onClick={() => setImportConfirmOpen(false)} disabled={importing}>Cancelar</Button>
              <Button onClick={handleFinalPurchaseImport} disabled={importConfirmText !== 'IMPORTAR' || importing}>Agregar productos</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <Dialog open={importResults !== null} onOpenChange={(open) => { if (!open) setImportResults(null); }}>
          <DialogContent className="max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle>Productos agregados</DialogTitle>
              <DialogDescription>Los ítems ya están dentro de esta orden de compra, pero todavía debes guardarla.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-emerald-500">{formatQuantityNumber(importResults?.success || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Ítems agregados</p></div>
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-amber-500">{formatQuantityNumber(importResults?.skipped || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Filas omitidas</p></div>
            </div>
            <DialogFooter><Button className="w-full" onClick={() => setImportResults(null)}>Volver a la orden</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        <ImportProgressOverlay
          open={previewLoading}
          progress={previewProgress}
          title="Preparando previsualización"
          description="Validando los productos y resolviendo sus vínculos con inventario."
        />
      </>
    );
  }

  if (editingId && localDoc) {
    const isNew = editingId === 'NEW';
    const currentStatus = normalizePurchaseOrderStatus(localDoc.status);
    const orderCurrency = normalizePurchaseCurrency(localDoc.currency || displayCurrency);
    const orderCurrencySymbol = getCurrencySymbol(orderCurrency);
    const equivalentCurrency = orderCurrency === 'USD' ? 'NIO' : 'USD';
    const equivalentCurrencySymbol = getCurrencySymbol(equivalentCurrency);
    const conversionRate = Number(globalRate) > 0 ? Number(globalRate) : DEFAULT_EXCHANGE_RATE;
    const convertToEquivalent = (amount: number) => orderCurrency === 'USD'
      ? Number(amount || 0) * conversionRate
      : Number(amount || 0) / conversionRate;
    const formatFinancialAmount = (amount: number) => formatCurrencyAmount(amount, localDoc.currency || 'NIO');
    const renderEquivalent = (amount: number, negative = false) => (
      <span className="block text-[9px] font-medium tabular-nums text-muted-foreground">
        ≈ {negative ? '-' : ''}{formatCurrencyAmount(Math.abs(convertToEquivalent(amount)), equivalentCurrency)}
      </span>
    );
    const canEditOrderItems = isNew
      ? canPerform('PURCHASES_ORDERS', 'create')
      : canPerform('PURCHASES_ORDERS', 'edit') && PURCHASE_ORDER_ACTIONABLE_STATUSES.includes(currentStatus);
    const isItemMasterFieldDisabled = (item: any) => Boolean(item.productId) || !canEditOrderItems;
    const financialTotals = calculateTotals((localDoc.items || []) as any[]);
    
    const summaryCard = (
          <Card className="rounded-2xl border-border/50" data-tour="purchases-form-summary">
            <CardContent className="p-6 flex flex-col justify-center h-full space-y-4">
              <p className="text-xs font-black uppercase tracking-widest text-foreground">Resumen Financiero</p>
              {pricesLocked(editingId) ? <PriceUnlockForm onUnlock={() => setUnlockedOrderId(String(editingId))} /> : <div className="space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Subtotal costo</span>
                   <span className="text-right font-bold tabular-nums">
                     {formatFinancialAmount(financialTotals.subtotal)}
                     {renderEquivalent(financialTotals.subtotal)}
                   </span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">IVA</span>
                   <span className="text-right font-bold tabular-nums text-rose-500">
                     {formatFinancialAmount(financialTotals.taxAmount)}
                     {renderEquivalent(financialTotals.taxAmount)}
                   </span>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Retenciones</span>
                   <span className="text-right font-bold tabular-nums text-amber-500">
                     -{formatFinancialAmount(financialTotals.withholdingTotal)}
                     {renderEquivalent(financialTotals.withholdingTotal, true)}
                   </span>
                </div>
                <div className="border-t pt-3 border-border/50">
                  <p className="text-[10px] text-foreground mb-2 font-bold uppercase tracking-widest">Impuestos por línea</p>
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>IVA calculado por producto según tipo fiscal (Gravado/Exento/No Gravado)</p>
                    <p>Retenciones calculadas por producto según tipo de retención</p>
                  </div>
                </div>
                <div className="flex justify-between items-center text-base border-t pt-3 border-border/50">
                  <span className="font-black uppercase text-xs tracking-widest">Total</span>
                  <span className="font-black text-xl text-primary tabular-nums text-right">
                      {formatFinancialAmount(financialTotals.total)}
                      <span className="mt-1 block text-[10px] font-bold text-muted-foreground">{renderEquivalent(financialTotals.total)}</span>
                  </span>
                </div>
              </div>}
            </CardContent>
          </Card>
    );

    return (
      <div className="min-w-0 max-w-full space-y-6 animate-in slide-in-from-right duration-300" data-tour="purchases-form-title">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={() => setEditingId(null)} className="rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div>
              <h2 className="nh-module-title">{isNew ? 'Nueva Orden de Compra' : `Orden ${localDoc.number}`}</h2>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Detalle del registro</p>
                {(() => {
                  const source = getPurchaseOrderOriginBadge(localDoc);
                  return source ? <Badge className={cn('border-none px-1.5 py-0 text-[8px] font-black', source.className)}>{source.label}</Badge> : null;
                })()}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3" data-tour="purchases-form-actions">
            <PurchaseViewTutorial view="orders" context="form" />
             {!isNew && (
                <Button variant="outline" className="rounded-xl border-primary/50 text-primary hover:bg-primary/10 font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={() => setPreviewOrder(localDoc)}>
                  <Eye className="size-3 mr-2" /> Vista previa
                </Button>
             )}
            {isNew && canPerform('PURCHASES_ORDERS', 'create') && (
              <>
                <Button variant="outline" onClick={() => handleSaveDoc('DRAFT')} className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4">
                  Guardar borrador
                </Button>
                {canPerform('PURCHASES_ORDERS', 'submit') && <Button data-testid="purchase-order-save-in-process" onClick={() => handleSaveDoc('IN_PROCESS')} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">Enviar a proceso</Button>}
              </>
            )}
            {!isNew && currentStatus === 'DRAFT' && canPerform('PURCHASES_ORDERS', 'edit') && (
              <>
                <Button variant="outline" onClick={() => handleSaveDoc('DRAFT')} className="rounded-xl font-black uppercase text-[10px] tracking-widest px-4">Guardar borrador</Button>
                {canPerform('PURCHASES_ORDERS', 'submit') && <Button onClick={() => handleSaveDoc('IN_PROCESS')} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">Enviar a proceso</Button>}
              </>
            )}
            {!isNew && currentStatus === 'DRAFT' && canPerform('PURCHASES_ORDERS', 'submit') && !canPerform('PURCHASES_ORDERS', 'edit') && (
              <Button onClick={() => void handleSubmitOrder(String(localDoc.id))} disabled={submittingOrderId === localDoc.id} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">Enviar a proceso</Button>
            )}
            {!isNew && currentStatus === 'IN_PROCESS' && canPerform('PURCHASES_ORDERS', 'edit') && (
              <Button onClick={() => handleSaveDoc('IN_PROCESS')} className="rounded-xl bg-primary shadow-xl shadow-primary/20 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-6">Guardar cambios</Button>
            )}
          </div>
        </div>

        <div className={pharmacyFlow ? 'grid gap-4' : 'grid md:grid-cols-2 gap-4'}>
          <Card className="rounded-2xl border-border/50" data-tour="purchases-form-data">
            <CardContent className={pharmacyFlow ? 'p-4 space-y-3' : 'p-6 space-y-3'}>
              <p className="text-xs font-black uppercase tracking-widest text-foreground">Información General</p>
              <div className={cn('grid grid-cols-1 gap-3 text-sm sm:grid-cols-2', pharmacyFlow && 'items-start md:grid-cols-4')}>
                {!isNew && (
                  <div>
                    <p className="text-[10px] text-foreground mb-1">Número</p>
                    <Input value={localDoc.number || ''} disabled className="h-8 text-xs font-black uppercase bg-muted/20" />
                  </div>
                )}
                {( !isNew || !!localDoc?.purchaseRequestNumber ) && (
                  <div>
                    <p className="text-[10px] text-foreground mb-1">Solicitud de Compra</p>
                    <Input value={localDoc?.purchaseRequestNumber || ''} disabled className="h-8 text-xs font-bold uppercase bg-muted/20" />
                  </div>
                )}
                {fuelTrace && (
                  <SupplierOrderCodeField
                    orderId={isNew ? null : localDoc.id}
                    value={(localDoc as any).supplierOrderCode || ''}
                    disabled={!canPerform('PURCHASES_ORDERS', isNew ? 'create' : 'edit')}
                    onChange={(supplierOrderCode) => setLocalDoc((current: any) => (current ? { ...current, supplierOrderCode } : current))}
                    onSaved={() => { setSavedCodeVersion((version) => version + 1); onRefresh(); }}
                  />
                )}
                {fuelTrace && (
                  <SupplierReferenceFields
                    orderId={isNew ? null : localDoc.id}
                    invoiceNumber={(localDoc as any).supplierInvoiceNumber || ''}
                    origin={(localDoc as any).origin || ''}
                    disabled={!canPerform('PURCHASES_ORDERS', isNew ? 'create' : 'edit')}
                    onChange={(change) => setLocalDoc((current: any) => (current ? { ...current, ...change } : current))}
                    onSaved={onRefresh}
                  />
                )}
                <div className={(isNew && !localDoc?.purchaseRequestNumber) ? 'col-span-2' : ''}>
                  <p className="text-[10px] text-foreground mb-1">Proveedor</p>
                  <div data-testid="purchase-order-supplier">
                  <Combobox 
                    disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                    options={suppliers
                      .filter(s => (s.status || '').toUpperCase() === 'ACTIVE' || s.id === localDoc.supplierId)
                      .map(s => ({ label: s.name, value: s.id, description: (s.code ? `[${s.code}] ` : '') + (s.phone || 'Sin teléfono') }))}
                    value={localDoc.supplierId || ''}
                    onChange={(val) => setLocalDoc({
                      ...localDoc,
                      supplierId: val,
                      // Las listas son de cada proveedor: al cambiarlo, las líneas toman las del nuevo.
                      ...(supplierPriceListsEnabled && val !== localDoc.supplierId
                        ? { items: (localDoc.items || []).map((item: any) => ({ ...item, ...(item.supplierPriceListId ? { unitPrice: 0 } : {}), supplierPriceListId: null, listPending: true })) as any }
                        : {}),
                    })}
                    placeholder="Seleccionar Proveedor"
                  />
                  </div>
                </div>
                <SingleWarehouseGate warehouses={availableWarehouseCatalog.filter((warehouse: any) => !selectedBranchId || warehouse.clientTenantId === selectedBranchId)} value={localDoc.warehouseId} canAssign={isNew ? canPerform('PURCHASES_ORDERS', 'create') : canPerform('PURCHASES_ORDERS', 'edit')} onAssign={(warehouseId) => setLocalDoc((current: any) => current ? { ...current, warehouseId } : current)}>
                  <div>
                    <p className="text-[10px] text-foreground mb-1">Bodega destino *</p>
                    <div data-testid="purchase-order-warehouse">
                    <Combobox
                      disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                      options={availableWarehouseCatalog
                        .filter((warehouse: any) => warehouse?.isActive !== false && (!selectedBranchId || warehouse.clientTenantId === selectedBranchId))
                        .map((warehouse: any) => ({
                          label: warehouse.name,
                          value: warehouse.id,
                          description: warehouse.location || 'Bodega operativa',
                        }))}
                      value={localDoc.warehouseId || ''}
                      onChange={(value) => setLocalDoc({ ...localDoc, warehouseId: value })}
                      placeholder="Seleccionar bodega destino"
                    />
                    </div>
                    <p className="mt-1 text-[10px] text-muted-foreground">Solo bodegas activas de la sucursal seleccionada.</p>
                  </div>
                </SingleWarehouseGate>
                <div>
                  <p className="text-[10px] text-foreground mb-1">Fecha Emisión</p>
                  <Input 
                    disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                    type="date" 
                    value={localDoc.date ? new Date(localDoc.date).toISOString().split('T')[0] : ''} 
                    onChange={(e) => setLocalDoc({ ...localDoc, date: new Date(e.target.value).toISOString() })} 
                    className="h-8 text-xs" 
                  />
                </div>
                <div>
                  <p className="text-[10px] text-foreground mb-1">Entrega Esperada</p>
                  <Input 
                    disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                    type="date" 
                    value={localDoc.expectedDelivery ? new Date(localDoc.expectedDelivery).toISOString().split('T')[0] : ''} 
                    onChange={(e) => setLocalDoc({ ...localDoc, expectedDelivery: new Date(e.target.value).toISOString() })} 
                    className="h-8 text-xs" 
                  />
                </div>
                <div>
                    <p className="text-[10px] text-foreground mb-1">Tipo de Compra</p>
                    <Select
                      disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                      value={localDoc.purchaseType || 'INVENTORY'}
                      onValueChange={(pt) => {
                        setLocalDoc({ ...localDoc, purchaseType: pt });
                        if (pt === 'SERVICE') {
                          const updatedItems = (localDoc.items || []).map((item: any) => ({
                            ...item, stockApplies: false, stock: undefined,
                          }));
                          setLocalDoc((prev: any) => prev ? { ...prev, purchaseType: pt, items: updatedItems } : prev);
                        }
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar tipo de compra" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="INVENTORY">Inventario</SelectItem>
                        <SelectItem value="ASSET">Activo Fijo</SelectItem>
                        <SelectItem value="SERVICE">Servicio</SelectItem>
                        <SelectItem value="ADMIN">Gasto Administrativo</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                {!fuelTrace && <div className={cn('order-2 col-span-2', pharmacyFlow && 'md:col-span-1')}>
                  <p className="text-[10px] text-foreground mb-1">Dirección{pharmacyFlow ? ' (opcional)' : ''}</p>
                  <Input
                    disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                    value={localDoc.address || ''}
                    onChange={(e) => setLocalDoc({ ...localDoc, address: e.target.value })}
                    className="h-8 text-xs"
                    placeholder="Dirección de entrega o facturación"
                  />
                </div>}
                <div className="order-1 col-span-1 sm:col-span-1">
                  <p className="text-[10px] text-foreground mb-1">Adjuntar evidencia (PDF, imagen, XLSX)</p>
                  <Input
                    disabled={isNew ? !canPerform('PURCHASES_ORDERS', 'create') : !canPerform('PURCHASES_ORDERS', 'edit')}
                    type="file"
                    multiple
                    accept=".pdf,.xlsx,.xls,image/*"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      setEvidenceFiles(prev => [...prev, ...files]);
                    }}
                    className="h-8 text-xs"
                  />
                  <p className="mt-1 text-[10px] text-muted-foreground">Imágenes originales max 10 MB; se optimizan. Otros archivos max 10 MB.</p>
                  {evidenceFiles.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {evidenceFiles.map((file, i) => (
                        <div key={i} className="flex items-center gap-2 p-2 rounded-lg bg-muted/30 border border-border/30">
                          {file.type.startsWith('image/') ? (
                            <img src={URL.createObjectURL(file)} alt={file.name} className="size-8 rounded object-cover border border-border/50" />
                          ) : (
                            <FileText className="size-4 text-primary shrink-0" />
                          )}
                          <span className="text-[10px] font-bold text-foreground truncate flex-1">{file.name}</span>
                          <span className="text-[9px] text-muted-foreground shrink-0">{(file.size / 1024).toFixed(0)} KB</span>
                          <Button variant="ghost" size="icon" className="size-6 shrink-0 text-rose-500 hover:bg-rose-500/10" onClick={() => setEvidenceFiles(prev => prev.filter((_, j) => j !== i))}>
                            <X className="size-3" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                  {evidenceFiles.length === 0 && localDoc.evidenceFileName && (
                    <div className="mt-2 flex items-center gap-2 p-2 rounded-lg bg-muted/30 border border-border/30">
                      <FileText className="size-4 text-primary shrink-0" />
                      <span className="text-[10px] font-bold text-foreground truncate flex-1">{localDoc.evidenceFileName}</span>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {!pharmacyFlow && summaryCard}
        </div>

        {fuelTrace && !isNew && <LinkedSalesList purchaseOrderId={String(localDoc.id)} version={`edit-${savedCodeVersion}`} />}

        <Card className="rounded-2xl border-border/50" data-tour="purchases-form-items">
          <CardContent className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <p className="text-xs font-black uppercase tracking-widest text-foreground">{pharmacyFlow ? 'Productos de orden' : 'Ítems de Orden'}</p>
              {canPerform('PURCHASES_ORDERS', 'import') && ((isNew && canPerform('PURCHASES_ORDERS', 'create')) || (!isNew && canPerform('PURCHASES_ORDERS', 'edit'))) && <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setImportIntroOpen(true)} className="h-8 rounded-xl text-[10px] font-black uppercase tracking-widest">
                  <Upload className="mr-2 size-3" /> Importar productos
                </Button>
                <Button data-testid="purchase-order-add-item" variant="outline" size="sm" onClick={() => {
                  const isServiceOrder = localDoc.purchaseType === 'SERVICE';
                  const newItems = [...(localDoc.items || []), { id: `new-${Date.now()}`, productId: '', code: '', name: '', category: '', categoryId: '', stockApplies: isServiceOrder ? false : false, stock: undefined, currentStock: 0, quantity: 1, unitPrice: 0, taxType: 'EXENTO', taxRate: 0, taxBase: 0, taxAmount: 0, withholdingType: 'NONE', withholdingRate: 0, withholdingBase: 0, accountId: '', total: 0 }];
                  setLocalDoc({ ...localDoc, items: newItems as any });
                }} className="h-8 text-[10px] font-black uppercase tracking-widest rounded-xl">
                  <Plus className="size-3 mr-2" /> {pharmacyFlow ? 'Agregar producto' : 'Agregar Item'}
                </Button>
              </div>}
            </div>
            
            <div className="space-y-3">
              {(localDoc.items || []).map((item: any, idx: number) => (
                <div key={item.id || idx} data-testid={`purchase-order-item-${idx}`} className="group relative min-w-0 rounded-2xl border-2 border-border/80 bg-card p-4 shadow-sm ring-1 ring-border/20 backdrop-blur-sm transition-all duration-200 hover:border-primary/50 hover:shadow-md">
                  {/* Selector acotado: queda en la cabecera y no consume una fila completa. */}
                  <div className={cn('flex min-w-0 flex-col gap-3 border-b border-border/30 pb-3 sm:flex-row sm:justify-between', pharmacyFlow ? 'sm:items-start' : 'sm:items-end')}>
                    <div className="min-w-0 flex-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground">Producto {idx + 1}</p>
                      {!item.productId && <p className="mt-1 text-[10px] font-medium text-foreground/70">Sin vincular · se creará como producto nuevo al recepcionar.</p>}
                    </div>
                    <div className="flex min-w-0 w-full items-end gap-2 sm:w-auto sm:max-w-[34rem] sm:flex-1">
                      <div className={cn('min-w-0 flex-1', !pharmacyFlow && 'sm:w-[28rem] sm:flex-none')}>
                        <div data-testid={`purchase-order-product-${idx}`}>
                        <Combobox
                          disabled={!canEditOrderItems}
                          options={[
                            { label: 'Producto nuevo al recepcionar', value: '__none__', description: 'Se creará desde los datos de esta línea' },
                            ...(item.productId && !products.some((product: any) => String(product?.id || '') === String(item.productId))
                              ? [{
                                  label: getPurchaseOrderItemDisplayName(item),
                                  value: String(item.productId),
                                  description: item.code ? `Código: ${item.code}` : 'Producto vinculado a esta orden',
                                }]
                              : []),
                            ...products.filter(Boolean).map((p: any) => ({
                              label: `${p.name || 'Producto'}${Array.isArray(p.variants) && p.variants.length > 0 ? ' · Tiene variantes' : ''}`,
                              value: String(p.id),
                              description: [
                                `${p.code || 'SIN-COD'} · ${p.category?.name || p.category || 'Sin categoría'}`,
                                p.commercialNote ? `Nota: ${p.commercialNote}` : null,
                              ].filter(Boolean).join(' · '),
                            }))
                          ]}
                          value={item.productId ? String(item.productId) : '__none__'}
                          onChange={(val) => {
                            if (val === '__none__' || !val) {
                              handleItemChange(idx, 'productId', '');
                              handleItemChange(idx, 'variantId', null);
                            } else {
                              handleSelectExistingProduct(idx, val);
                            }
                          }}
                          placeholder="Buscar producto..."
                          searchPlaceholder="Buscar por nombre, código o SKU..."
                          className="h-9 text-xs"
                        />
                        </div>
                        {item.variantId && (
                          <Badge variant="secondary" className="mt-1 max-w-full truncate font-mono text-[9px]">
                            Variante · {firstReadable(item.code, item.variantId)}
                          </Badge>
                        )}
                      </div>
                      {canEditOrderItems && (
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

                  {pharmacyFlow && item.stockApplies !== false && (
                    <PurchaseBoxFields
                      item={item}
                      salePrice={Number(products.find((p: any) => String(p.id) === String(item.productId))?.salePrice || 0)}
                      currency={localDoc.currency || 'NIO'}
                      disabled={!canEditOrderItems}
                      onChange={(details, totals) => {
                        handleItemChange(idx, 'purchaseDetails', details);
                        if (totals) {
                          handleItemChange(idx, 'quantity', totals.quantity);
                          handleItemChange(idx, 'unitPrice', totals.unitPrice);
                        }
                      }}
                    />
                  )}

                  {/* Fields grid */}
                  <div className={cn("purchase-item-fields grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2", item.productId ? "xl:grid-cols-5" : "xl:grid-cols-12")}>
                    {/* Con producto del inventario, código, nombre y categoría ya están definidos: no se repiten. */}
                    {!item.productId && <>
                    <div className="col-span-1 min-w-0 xl:col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Código</p>
                      <Input
                        disabled={!canEditOrderItems}
                        value={item.code || ''}
                        onChange={(e) => handleItemChange(idx, 'code', e.target.value)}
                        className="h-8 text-xs font-mono"
                        placeholder="Código"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-3">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Nombre</p>
                      <Input
                        disabled={isItemMasterFieldDisabled(item)}
                        value={item.name || ''}
                        onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                        className="h-8 text-xs"
                        placeholder={localDoc.purchaseType === 'SERVICE' ? 'Servicio' : 'Producto'}
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Categoría</p>
                      <Select
                        disabled={isItemMasterFieldDisabled(item)}
                        value={item.categoryId || '__none__'}
                        onValueChange={(categoryId) => {
                          const normalizedCategoryId = categoryId === '__none__' ? '' : categoryId;
                          const cat = categories.find((c: any) => String(c.id) === String(normalizedCategoryId));
                          handleItemChange(idx, 'categoryId', normalizedCategoryId);
                          handleItemChange(idx, 'category', cat?.name || '');
                        }}
                      >
                        <SelectTrigger className={cn("h-8 w-full text-xs", item.categoryId ? "" : "text-muted-foreground/50")}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__none__">Sin categoría</SelectItem>
                          {categories.map((c: any) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    </>}
                    <div className="col-span-1 min-w-0 xl:col-span-1">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Stock actual</p>
                      <div className="h-8 flex items-center">
                        {item.currentStock !== undefined && (item.productId || !pharmacyFlow) ? (
                          <span className="flex h-8 items-center rounded-md border border-[var(--input-border)] bg-background px-3 text-xs font-black text-primary tabular-nums">{Number(item.currentStock).toLocaleString()}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground/40">—</span>
                        )}
                      </div>
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-2">
                      <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Cant.</p>
                      <Input
                        data-testid="purchase-order-item-quantity"
                        disabled={!canEditOrderItems}
                        type="number"
                        min="1"
                        showStepper
                        stepperWrapperClassName="w-full"
                        step={purchaseItemAllowsFractions(item) ? 'any' : '1'}
                        numericKind={purchaseItemAllowsFractions(item) ? 'decimal' : 'integer'}
                        inputMode={purchaseItemAllowsFractions(item) ? 'decimal' : 'numeric'}
                        value={item.quantity ?? ''}
                        onChange={(e) => handleItemChange(idx, 'quantity', e.target.value)}
                        onBlur={(e) => handleItemChange(idx, 'quantity', normalizePurchaseOrderQuantity(e.target.value, purchaseItemAllowsFractions(item)))}
                        className="h-8 pr-9 text-xs text-right"
                        placeholder="1"
                      />
                    </div>
                    <div className="col-span-1 min-w-0 xl:col-span-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-foreground mb-1">Costo unitario</p>
                      {supplierPriceListsEnabled && !pricesLocked(editingId) && (
                        <SupplierPriceListSelect
                          className="mb-1 h-8"
                          lists={supplierLists}
                          productId={item.productId}
                          variantId={item.variantId}
                          value={item.supplierPriceListId}
                          allowNone={supplierPriceManualEdit}
                          disabled={!canEditOrderItems}
                          onChange={(listId) => {
                            const items = (localDoc.items || []).map((line: any, lineIndex: number) => (
                              lineIndex === idx ? { ...line, supplierPriceListId: listId, listPending: Boolean(listId) } : line));
                            setLocalDoc({ ...localDoc, items: items as any });
                          }}
                        />
                      )}
                      <Input
                        data-testid="purchase-order-item-price"
                        readOnly={supplierPriceListsEnabled && !supplierPriceManualEdit && Boolean(item.supplierPriceListId)}
                        disabled={!canEditOrderItems || pricesLocked(editingId)}
                        type={pricesLocked(editingId) ? 'password' : 'text'}
                        inputMode="decimal"
                        value={formatInputNumber(item.unitPrice)}
                        onChange={(e) => handleItemChange(idx, 'unitPrice', normalizePurchaseDecimalInput(e.target.value))}
                        className="h-8 text-xs text-right"
                        placeholder="0" currencyPrecision />
                    </div>
                  </div>

                  <details className={`purchase-item-tax min-w-0 border-t border-border/30 pt-2 ${pricesLocked(editingId) ? 'hidden' : ''}`}>
                    <summary className="cursor-pointer select-none text-[10px] font-black uppercase tracking-widest text-primary">Cambiar IVA o retención</summary>
                    <div className="mt-3">
                    <TaxDetail
                      item={item}
                      onItemChange={(field, value) => handleItemChange(idx, field, value)}
                      lineTotal={Number(item.quantity || 0) * Number(item.unitPrice || 0)}
                      disabled={!canEditOrderItems}
                      calculatedFieldsReadOnly
                    />
                    </div>
                  </details>

                  {/* Costo de la línea + impuestos + retención + total final */}
                  <div className={`flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-t border-border/50 pt-2 ${pricesLocked(editingId) ? 'hidden' : ''}`}>
                    <span className="text-[9px] font-black uppercase tracking-widest text-foreground">Subtotal costo</span>
                    <span className="text-sm font-black tabular-nums">
                      {formatCurrencyAmount(item.quantity * item.unitPrice || 0, localDoc.currency || 'NIO')}
                    </span>
                    <span className="text-[9px] font-black uppercase tracking-widest text-rose-500/70">IVA</span>
                    <span className="text-xs font-black tabular-nums text-rose-500">
                      {formatCurrencyAmount(calcItemTax(item).taxAmount || 0, localDoc.currency || 'NIO')}
                    </span>
                    <span className="text-[9px] font-black uppercase tracking-widest text-amber-500/70">Retención</span>
                    <span className="text-xs font-black tabular-nums text-amber-500">
                      -{formatCurrencyAmount(calcItemWithholding(item).withholdingTotal || 0, localDoc.currency || 'NIO')}
                    </span>
                    <span className="border-l border-border/70 pl-4 text-[9px] font-black uppercase tracking-widest text-primary">Total</span>
                    <span className="text-sm font-black tabular-nums text-primary">
                      {formatCurrencyAmount(Number(item.quantity || 0) * Number(item.unitPrice || 0) + calcItemTax(item).taxAmount - calcItemWithholding(item).withholdingTotal || 0, localDoc.currency || 'NIO')}
                    </span>
                  </div>
                </div>
              ))}
              {(!localDoc.items || localDoc.items.length === 0) && (
                <div className="text-center py-6 text-xs text-muted-foreground/50 italic border border-dashed border-border/50 rounded-xl bg-muted/10">
                  {pharmacyFlow ? 'No hay productos registrados.' : 'No hay ítems registrados.'}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {pharmacyFlow && summaryCard}

        <Dialog open={importIntroOpen} onOpenChange={setImportIntroOpen}>
          <DialogContent className="max-w-2xl rounded-2xl">
            <DialogHeader data-tour="purchases-order-import-intro-title">
              <DialogTitle className="flex items-center gap-2"><CircleHelp className="size-5 text-primary" /> Importar productos a la orden</DialogTitle>
              <DialogDescription>Carga varios ítems desde Excel sin crear una nueva orden de compra.</DialogDescription>
              <PurchaseViewTutorial view="orders" context="form" labelOverride="Cómo importar productos" stepKeys={['title', 'data', 'actions']} targetPrefix="purchases-order-import-intro" />
            </DialogHeader>
            <div className="space-y-4 text-sm" data-tour="purchases-order-import-intro-data">
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                <p className="font-black uppercase tracking-widest text-primary">Guía rápida</p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground">
                  <li>Descarga la plantilla con sus hojas de ítems y guía de llenado.</li>
                  <li>Completa un producto por fila con SKU, cantidad y costo de entrada; si cargas la plantilla avanzada, se generará una fila por SKU variante.</li>
                  <li>No distribuyas por bodega: esta orden ya tiene una única Bodega destino y todos sus productos la respetarán.</li>
                  <li>Revisa la previsualización: se validan SKU, duplicados, categoría, cantidad, costo, impuestos, retenciones y nota comercial antes de confirmar.</li>
                  <li>Confirma para agregar los ítems a esta orden; todavía deberás guardar la orden.</li>
                </ol>
              </div>
            </div>
            <DialogFooter className="flex-wrap gap-2" data-tour="purchases-order-import-intro-actions">
              <Button variant="outline" onClick={handleDownloadPurchaseTemplate}><Download className="mr-2 size-4" /> Descargar plantilla</Button>
              <Button onClick={() => { const orderCurrency = normalizePurchaseCurrency(localDoc?.currency || displayCurrency); setImportCurrency(orderCurrency); setImportDataCurrency(orderCurrency); setImportIntroOpen(false); setImportModalOpen(true); }}><Upload className="mr-2 size-4" /> Continuar con la carga</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={importModalOpen} onOpenChange={(open) => {
          if (importing || importProcessing) return;
          setImportModalOpen(open);
          if (!open) { const orderCurrency = normalizePurchaseCurrency(localDoc?.currency || displayCurrency); setSimilarPurchaseGroups([]); setSimilarPurchaseResolvingKey(null); setSimilarPurchaseAlertOpen(false); setImportData([]); setAdvancedImportCatalog(null); setImportFileName(''); setImportProgress(0); setImportCurrency(orderCurrency); setImportDataCurrency(orderCurrency); }
        }}>
          <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-3xl overflow-y-auto">
            <DialogHeader data-tour="purchases-order-import-title">
              <DialogTitle className="flex items-center gap-2"><FileText className="size-5" /> Cargar productos</DialogTitle>
              <DialogDescription>Selecciona un Excel o CSV. Los productos se agregarán a la orden solo después de revisar la previsualización.</DialogDescription>
              <PurchaseViewTutorial view="orders" context="form" labelOverride="Cómo importar productos" stepKeys={['title', 'data', 'actions']} targetPrefix="purchases-order-import" />
            </DialogHeader>
            <div className="space-y-4" data-tour="purchases-order-import-data">
              <div className="grid gap-3 rounded-xl border-2 border-primary/20 bg-primary/5 p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-black uppercase tracking-widest text-primary">Moneda de la orden</p>
                  <p className="mt-1 text-muted-foreground">Es la moneda final que se agregará a los productos.</p>
                  <Badge variant="outline" className="mt-2 border-primary/30 bg-background px-3 py-1 font-black text-primary">
                    {getCurrencyLabel(String(localDoc?.currency || displayCurrency))}
                  </Badge>
                </div>
                <div className="rounded-lg border-2 border-primary/25 bg-background/80 p-2 shadow-sm">
                  <label htmlFor="purchase-import-file-currency" className="font-black uppercase tracking-widest text-primary">Moneda del archivo</label>
                  <select
                    id="purchase-import-file-currency"
                    value={importCurrency}
                    onChange={(event) => handlePurchaseImportCurrencyChange(event.target.value)}
                    disabled={importProcessing}
                    className="mt-2 h-9 w-full rounded-md border-2 border-border bg-background px-2 text-xs font-bold uppercase shadow-sm outline-none focus:border-primary"
                  >
                    <option value="NIO">NIO · Córdobas</option>
                    <option value="USD">USD · Dólares</option>
                  </select>
                  <p className="mt-1 text-[10px] text-muted-foreground">Si es diferente, se convertirá automáticamente usando {Number(globalRate || 36.5).toFixed(2)} C$/$.</p>
                </div>
              </div>
              <div className="rounded-xl border bg-muted/20 p-4 text-xs text-muted-foreground">
                <p className="font-black uppercase tracking-widest text-foreground">Validaciones de la importación</p>
                <p className="mt-2">Se aplican las mismas validaciones de carga: SKU requerido y sin duplicados, categoría, cantidad mayor que cero, costo unitario de compra válido, IVA, retención y nota comercial de hasta 100 caracteres. Un SKU encontrado en Inventario se vinculará; uno desconocido quedará pendiente para crearse al recepcionar.</p>
                <p className="mt-2 font-semibold text-primary">La bodega no se toma del archivo: se usa únicamente la Bodega destino seleccionada en esta orden.</p>
                <Button variant="outline" size="sm" className="mt-3 gap-2" onClick={handleDownloadPurchaseTemplate}><Download className="size-4" /> Descargar plantilla y guía</Button>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground">Archivo Excel de productos</label>
                <Input type="file" accept=".xlsx,.xls,.csv" disabled={importProcessing} onChange={(event) => { const file = event.target.files?.[0]; if (file) handlePurchaseImportFile(file); event.currentTarget.value = ''; }} />
                {importFileName && <div className="flex flex-wrap items-center justify-between gap-2"><p className="break-words text-xs text-muted-foreground">Archivo cargado: <b>{importFileName}</b> · {importData.length} producto(s) detectados</p><Button type="button" variant="ghost" size="sm" className="shrink-0 text-xs text-destructive hover:text-destructive" onClick={handleClearPurchaseImportFile} disabled={importProcessing || importing || previewLoading}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>}
              </div>
            </div>
            <DialogFooter className="flex-wrap" data-tour="purchases-order-import-actions">
              <Button variant="outline" onClick={() => setImportModalOpen(false)} disabled={importProcessing}>Cerrar</Button>
              {importFileName && <Button onClick={handleOpenPurchaseImportPreview} disabled={importProcessing || importData.length === 0 || previewLoading}><Check className="mr-2 size-4" /> Previsualizar productos</Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={importConfirmOpen && !importing} onOpenChange={setImportConfirmOpen}>
          <DialogContent className="max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle>Agregar productos a la orden</DialogTitle>
              <DialogDescription>Las líneas válidas se agregarán a la orden actual. Los productos y variantes nuevos quedan pendientes y se crearán únicamente al recepcionar. Después pulsa Guardar para persistir la orden. Escribe IMPORTAR para confirmar.</DialogDescription>
            </DialogHeader>
            <Input value={importConfirmText} onChange={(event) => setImportConfirmText(event.target.value.toUpperCase())} placeholder="IMPORTAR" autoFocus />
            <DialogFooter>
              <Button variant="outline" onClick={() => setImportConfirmOpen(false)} disabled={importing}>Cancelar</Button>
              <Button onClick={handleFinalPurchaseImport} disabled={importConfirmText !== 'IMPORTAR' || importing}>Agregar productos</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={importResults !== null} onOpenChange={(open) => { if (!open) setImportResults(null); }}>
          <DialogContent className="max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle>Productos agregados</DialogTitle>
              <DialogDescription>Los ítems ya están dentro de esta orden de compra, pero todavía debes guardarla.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-emerald-500">{formatQuantityNumber(importResults?.success || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Ítems agregados</p></div>
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-amber-500">{formatQuantityNumber(importResults?.skipped || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Filas omitidas</p></div>
            </div>
            <DialogFooter><Button className="w-full" onClick={() => setImportResults(null)}>Volver a la orden</Button></DialogFooter>
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={Boolean(pendingCancelId || pendingBulkCancelIds.length > 0)}
          onOpenChange={(open) => { if (!open) { setPendingCancelId(null); setPendingBulkCancelIds([]); setCancelReason(''); } }}
          title={pendingBulkCancelIds.length > 0 ? 'Rechazar órdenes de compra' : 'Rechazar orden de compra'}
          description={pendingBulkCancelIds.length > 0 ? `${pendingBulkCancelIds.length} órdenes quedarán rechazadas. No se podrán recibir ni facturar.` : 'La orden quedará rechazada y no se podrá recibir ni facturar.'}
          confirmLabel={pendingBulkCancelIds.length > 0 ? 'Rechazar órdenes' : 'Rechazar orden'}
          variant="destructive"
          loading={cancelLoading}
          disabled={!cancelReason.trim()}
          onConfirm={handleCancelConfirm}
        >
          <div className="mt-4">
            <label className="text-sm font-medium text-foreground mb-1 block">Motivo de rechazo *</label>
            <textarea
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/20"
              rows={3}
              placeholder="Ej: proveedor no autorizado, error en productos..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
        </ConfirmDialog>

        <ConfirmDialog
          open={Boolean(pendingApproveOrder)}
          onOpenChange={(open) => { if (!open && !approving) setPendingApproveOrder(null); }}
          title="¿Aprobar orden de compra?"
          description="Al aprobarla, la orden pasará a estado Aprobada y se generará una recepción pendiente vinculada para registrar las cantidades entregadas."
          confirmLabel="Sí, aprobar orden"
          confirmSingleLine
          contentClassName="!max-w-[520px]"
          variant="default"
          loading={approving}
          closeOnConfirm={false}
          onConfirm={() => pendingApproveOrder?.id ? handleApproveOrder(pendingApproveOrder.id) : Promise.resolve()}
        >
          <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-left text-xs text-muted-foreground">
            <p className="font-black uppercase tracking-wider text-primary">{pendingApproveOrder?.number || 'Orden de compra'}</p>
            <p className="mt-1">Después podrás abrir la recepción pendiente, indicar lo recibido y procesar el inventario.</p>
          </div>
        </ConfirmDialog>

        {renderOrderDetailPanel()}

        <PurchaseVariantPickerModal
          open={variantPickerOpen}
          onOpenChange={setVariantPickerOpen}
          product={variantPickerProduct}
          onSelect={handlePurchaseVariantSelected}
        />
      </div>
    );
  }

  const countOrdersByStatus = (status: 'DRAFT' | 'IN_PROCESS' | 'APPROVED' | 'REJECTED') => clientSummary
    ? (summaryRowsWithItemCountFilter || []).filter((order) => normalizePurchaseOrderStatus(order.status) === status).length
    : Number(summaryQuery.data?.statusCounts?.[status] || 0);
  const kpis = [
    { title: 'Total órdenes', value: summaryReady ? (clientSummary ? summaryRowsWithItemCountFilter?.length || 0 : Number(summaryQuery.data?.total || 0)) : '—', icon: ClipboardList, color: 'text-primary', bg: 'bg-primary/10', filter: 'ALL' },
    { title: 'Borradores', value: summaryReady ? countOrdersByStatus('DRAFT') : '—', icon: FileText, color: 'text-primary', bg: 'bg-primary/10', filter: 'DRAFT' },
    { title: 'En proceso', value: summaryReady ? countOrdersByStatus('IN_PROCESS') : '—', icon: Clock, color: 'text-primary', bg: 'bg-primary/10', filter: 'IN_PROCESS' },
    { title: 'Aprobadas', value: summaryReady ? countOrdersByStatus('APPROVED') : '—', icon: CheckCircle2, color: 'text-primary', bg: 'bg-primary/10', filter: 'APPROVED' },
    { title: 'Rechazadas', value: summaryReady ? countOrdersByStatus('REJECTED') : '—', icon: Ban, color: 'text-primary', bg: 'bg-primary/10', filter: 'REJECTED' },
  ];

  return (
    <div className="min-w-0 max-w-full space-y-6 animate-in fade-in duration-500">
      <div><div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Órdenes de Compra</h2><PurchaseViewTutorial view="orders" /></div></div>
      <OrderCancellationPanel documentType="PURCHASE_ORDER" onChanged={onRefresh} />
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={Boolean(summaryLoading)}>
        <KpiSummaryNotice loading={summaryLoading} error={summaryError} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((k, i) => (
          <PurchaseKpiCard key={i} title={k.title} value={k.value} icon={k.icon} color={k.color} bg={k.bg} kind="filter" active={statusFilter === k.filter} onClick={() => { const next = statusFilter === k.filter ? 'ALL' : k.filter; setStatusFilter(next); onStatusChange?.(next); }} />
        ))}
        </div>
        {fuelTrace && !clientSummary && ((summaryQuery.data as any)?.gallonsBySupplier || []).length > 0 && (
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="mb-3 text-xs font-black uppercase tracking-wide text-muted-foreground">Galones comprados por proveedor</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {((summaryQuery.data as any).gallonsBySupplier as Array<{ supplier: string; gallons: number; products: Array<{ name: string; gallons: number }> }>).map((entry) => (
                <div key={entry.supplier} className="min-w-0 rounded-xl border border-border p-3">
                  <p className="truncate text-xs font-bold" title={entry.supplier}>{entry.supplier}</p>
                  <p className="text-xl font-black tabular-nums text-primary">{entry.gallons.toLocaleString('es-NI', { maximumFractionDigits: 3 })}</p>
                  {entry.products.map((product) => (
                    <p key={product.name} className="flex justify-between gap-2 text-[11px] text-muted-foreground">
                      <span className="truncate">{product.name}</span>
                      <span className="tabular-nums">{product.gallons.toLocaleString('es-NI', { maximumFractionDigits: 3 })}</span>
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          dataTourId="purchases-list-actions"
          searchPlaceholder="Buscar orden de compra..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="órdenes de compra"
          preferenceKey="purchases.orders"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
          filterActive={statusFilter !== 'ALL' || productActive || layoutMode !== 'table'}
          filters={<>
            <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); onStatusChange?.(value); }}>
              <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Estado de la orden" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas las órdenes</SelectItem>
                <SelectItem value="TO_APPROVE">Por aprobar</SelectItem>
                {statusOptionsForFilter.filter((option) => option.value !== 'ALL').map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Combobox options={productOptions} value={productFilter} onChange={(value) => setProductFilter(value || 'ALL')} placeholder="Todos los productos" searchPlaceholder="Buscar producto..." ariaLabel="Filtrar órdenes por producto" className="h-10 min-w-0 rounded-xl text-xs" />
            <ViewLayoutSelect preferenceKey="purchases.orders" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de órdenes de compra" />
          </>}
          notificationAction={purchaseAlert && <PurchaseAlertsButton alert={purchaseAlert} onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          moreOptions={canPerform('PURCHASES_ORDERS', 'export') && <PdfDownloadButton
            asSubmenu label="Exportar" includePageSizes includeRoll={false}
            scopeSelector={{ pageCount: filteredData.length, totalCount: productActive ? filteredData.length : pagination?.total || filteredData.length }}
            filterSelector={{ label: 'Estado de órdenes', defaultValue: 'all', options: [
              { value: 'all', label: 'Todas las órdenes', description: 'Incluye todos los estados' },
              { value: 'approved', label: 'Solo aprobadas', description: 'Incluye únicamente órdenes aprobadas' },
            ] }}
            onDownload={(format, scope, filter) => void handleExportListPdf(format, scope, filter)}
            onExcel={(scope, filter) => void handleExportListExcel(scope, filter)}
          />}
          createAction={canPerform('PURCHASES_ORDERS', 'create') && <Button onClick={() => setEditingId('NEW')} className="h-10 gap-2 rounded-xl px-4 text-[10px] font-black uppercase tracking-widest"><Plus className="size-4" /> Nueva Orden</Button>}
        />
        <EditableDataTable preferenceKey="purchases.orders" showColumnVisibility={false} applySavedColumnVisibility data={filteredData} columns={columns} onRowUpdate={handleUpdate} onRowClick={(row) => setPreviewOrder(row)} isLoading={loading || (productActive && productOrdersQuery.isFetching && !productOrdersQuery.data)} pagination={productActive ? undefined : pagination} showSelection={canPerform('PURCHASES_ORDERS', 'reject')} layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'} highlightedRowId={highlightedAlertId} bulkAction="cancel" showHorizontalControls actionsWidth="w-64" fitContent
          onBulkDelete={canPerform('PURCHASES_ORDERS', 'reject') ? async (ids) => {
            const validIds = ids.map(String).filter((id) => {
              if (id.startsWith('new-')) return false;
              return isPurchaseOrderInProcess(ordersList.find((order) => order.id === id)?.status);
            });
            if (validIds.length === 0) return;
            setPendingCancelId(null);
            setPendingBulkCancelIds(validIds);
            setCancelReason('');
          } : undefined}
          actions={(row) => (
            <div className="flex min-w-max items-center justify-end gap-1" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
              <Button title="Ver detalle completo" aria-label="Ver detalle completo de la orden" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={() => { setPreviewOrder(null); setEditingId(String(row.id)); }}>
                <Eye className="size-4" />
              </Button>
              {canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'submit') && normalizePurchaseOrderStatus(row.status) === 'DRAFT' && <Button type="button" title="Enviar orden a proceso" aria-label={`Enviar a proceso la orden ${row.number || ''}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-primary hover:bg-primary/10" disabled={submittingOrderId === row.id} onClick={() => void handleSubmitOrder(String(row.id))}><ArrowRight className="size-4" /></Button>}
              {canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'approve') && isPurchaseOrderInProcess(row.status) && <Button type="button" title="Aprobar orden de compra" aria-label="Aprobar orden de compra" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700" onClick={() => { setPreviewOrder(null); setPendingApproveOrder(row); }}><CheckCircle2 className="size-4" /></Button>}
              {canPerform('PURCHASES_ORDERS', 'edit') && PURCHASE_ORDER_ACTIONABLE_STATUSES.includes(normalizePurchaseOrderStatus(row.status)) && <Button title="Editar orden de compra" aria-label="Editar orden de compra" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={() => setEditingId(String(row.id))}><Pencil className="size-4" /></Button>}
              {canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'reject') && isPurchaseOrderInProcess(row.status) && <Button type="button" title="Rechazar orden de compra" aria-label="Rechazar orden de compra" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-rose-500 hover:bg-rose-500/10 hover:text-rose-600" onClick={() => { setPreviewOrder(null); setPendingCancelId(String(row.id)); setCancelReason(''); }}><Ban className="size-4" /></Button>}
              {normalizePurchaseOrderStatus(row.status) === 'APPROVED' && <PurchaseOrderRowActions orderId={String(row.id)} orderNumber={String(row.number || '')} onOpen={(mode, requestId) => setAdjusting({ orderId: String(row.id), mode, requestId })} />}
            </div>
          )}
        />

        {renderOrderDetailPanel()}

        {adjusting && <PurchaseOrderAdjustDialog key={`${adjusting.orderId}-${adjusting.mode}`} {...adjusting} products={productCatalog} suppliers={supplierCatalog} warehouses={warehouseCatalog} onClose={() => setAdjusting(null)} onDone={onRefresh} />}

        <ConfirmDialog
          open={Boolean(pendingCancelId || pendingBulkCancelIds.length > 0)}
          onOpenChange={(open) => { if (!open) { setPendingCancelId(null); setPendingBulkCancelIds([]); setCancelReason(''); } }}
          title={pendingBulkCancelIds.length > 0 ? 'Rechazar órdenes de compra' : 'Rechazar orden de compra'}
          description={pendingBulkCancelIds.length > 0 ? `${pendingBulkCancelIds.length} órdenes quedarán rechazadas. No se podrán recibir ni facturar.` : 'La orden quedará rechazada y no se podrá recibir ni facturar.'}
          confirmLabel={pendingBulkCancelIds.length > 0 ? 'Rechazar órdenes' : 'Rechazar orden'}
          variant="destructive"
          loading={cancelLoading}
          disabled={!cancelReason.trim()}
          onConfirm={handleCancelConfirm}
        >
          <div className="mt-4">
            <label className="text-sm font-medium text-foreground mb-1 block">Motivo de rechazo *</label>
            <textarea
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/20"
              rows={3}
              placeholder="Ej: proveedor no autorizado, error en productos..."
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </div>
        </ConfirmDialog>

        <ConfirmDialog
          open={Boolean(pendingApproveOrder)}
          onOpenChange={(open) => { if (!open && !approving) setPendingApproveOrder(null); }}
          title="¿Aprobar orden de compra?"
          description="Al aprobarla, la orden pasará a estado Aprobada y se generará una recepción pendiente vinculada para registrar las cantidades entregadas."
          confirmLabel="Sí, aprobar orden"
          confirmSingleLine
          contentClassName="!max-w-[520px]"
          variant="default"
          loading={approving}
          closeOnConfirm={false}
          onConfirm={() => pendingApproveOrder?.id ? handleApproveOrder(pendingApproveOrder.id) : Promise.resolve()}
        >
          <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-left text-xs text-muted-foreground">
            <p className="font-black uppercase tracking-wider text-primary">{pendingApproveOrder?.number || 'Orden de compra'}</p>
            <p className="mt-1">Después podrás abrir la recepción pendiente, indicar lo recibido y procesar el inventario.</p>
          </div>
        </ConfirmDialog>

        <Dialog open={false} onOpenChange={setImportIntroOpen}>
          <DialogContent className="max-w-2xl rounded-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CircleHelp className="size-5 text-primary" /> Importar órdenes de compra</DialogTitle>
              <DialogDescription>Prepara varias órdenes desde Excel y revísalas antes de guardarlas.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4 text-sm">
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4">
                <p className="font-black uppercase tracking-widest text-primary">Guía rápida</p>
                <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground">
                  <li>Descarga la plantilla con sus dos hojas: órdenes y guía de llenado.</li>
                  <li>Usa una fila por artículo; repite el número de orden para agrupar varios artículos.</li>
                  <li>Carga el archivo y corrige los errores en la previsualización.</li>
                  <li>Los SKU encontrados se vinculan al inventario; los no encontrados se muestran como advertencia y se crearán como productos nuevos al recepcionar.</li>
                </ol>
              </div>
              <p className="text-xs text-muted-foreground">La importación crea órdenes en estado Borrador. Las filas con errores no se crearán.</p>
            </div>
            <DialogFooter className="flex-wrap gap-2">
              <Button variant="outline" onClick={handleDownloadPurchaseTemplate}><Download className="mr-2 size-4" /> Descargar plantilla</Button>
              <Button onClick={() => { const orderCurrency = normalizePurchaseCurrency(localDoc?.currency || displayCurrency); setImportCurrency(orderCurrency); setImportDataCurrency(orderCurrency); setImportIntroOpen(false); setImportModalOpen(true); }}><Upload className="mr-2 size-4" /> Continuar con la carga</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={false} onOpenChange={(open) => {
          if (importing || importProcessing) return;
          setImportModalOpen(open);
          if (!open) { const orderCurrency = normalizePurchaseCurrency(localDoc?.currency || displayCurrency); setImportData([]); setAdvancedImportCatalog(null); setImportFileName(''); setImportProgress(0); setImportCurrency(orderCurrency); setImportDataCurrency(orderCurrency); }
        }}>
          <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-3xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><FileText className="size-5" /> Cargar órdenes de compra</DialogTitle>
              <DialogDescription>Selecciona un archivo Excel o CSV. Todavía no se crearán órdenes hasta confirmar la previsualización.</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="rounded-xl border bg-muted/20 p-4 text-xs text-muted-foreground">
                <p className="font-black uppercase tracking-widest text-foreground">Antes de cargar</p>
                <p className="mt-2">El proveedor debe existir. El SKU se buscará en Inventario y se informará si ya está en uso, si está duplicado en la plantilla o si no fue encontrado.</p>
                <Button variant="outline" size="sm" className="mt-3 gap-2" onClick={handleDownloadPurchaseTemplate}><Download className="size-4" /> Descargar plantilla y guía</Button>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground">Archivo Excel de órdenes</label>
                <Input ref={purchaseImportFileInputRef} type="file" accept=".xlsx,.xls,.csv" disabled={importProcessing} onChange={(event) => { const file = event.target.files?.[0]; if (file) handlePurchaseImportFile(file); event.currentTarget.value = ''; }} />
                {importFileName && <div className="flex flex-wrap items-center justify-between gap-2"><p className="break-words text-xs text-muted-foreground">Archivo cargado: <b>{importFileName}</b> · {importData.length} artículo(s) detectados</p><Button type="button" variant="ghost" size="sm" className="shrink-0 text-xs text-destructive hover:text-destructive" onClick={handleClearPurchaseImportFile} disabled={importProcessing || importing || previewLoading}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>}
              </div>
            </div>
            <DialogFooter className="flex-wrap">
              <Button variant="outline" onClick={() => setImportModalOpen(false)} disabled={importProcessing}>Cerrar</Button>
              {importFileName && <Button onClick={handleOpenPurchaseImportPreview} disabled={importProcessing || importData.length === 0 || previewLoading}><Check className="mr-2 size-4" /> Previsualizar importación</Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={false} onOpenChange={setImportConfirmOpen}>
          <DialogContent className="max-w-md rounded-2xl">
            <DialogHeader>
              <DialogTitle>Formalizar importación</DialogTitle>
              <DialogDescription>Se crearán las órdenes válidas en estado Borrador. Las filas con errores se omitirán. Escribe IMPORTAR para confirmar.</DialogDescription>
            </DialogHeader>
            <Input value={importConfirmText} onChange={(event) => setImportConfirmText(event.target.value.toUpperCase())} placeholder="IMPORTAR" autoFocus />
            <DialogFooter>
              <Button variant="outline" onClick={() => setImportConfirmOpen(false)} disabled={importing}>Cancelar</Button>
              <Button onClick={handleFinalPurchaseImport} disabled={importConfirmText !== 'IMPORTAR' || importing}>Confirmar importación</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={false} onOpenChange={(open) => { if (!open) setImportResults(null); }}>
          <DialogContent className="max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle>Importación completada</DialogTitle>
              <DialogDescription>Resumen de la carga de órdenes de compra.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 gap-3 text-center sm:grid-cols-3">
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-emerald-500">{formatQuantityNumber(importResults?.success || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Órdenes creadas</p></div>
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-amber-500">{formatQuantityNumber(importResults?.skipped || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Filas omitidas</p></div>
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-rose-500">{formatQuantityNumber(importResults?.failed || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Órdenes con error</p></div>
            </div>
            {!!importResults?.errors.length && <div className="max-h-40 overflow-y-auto rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-xs text-rose-500">{importResults.errors.map((error, index) => <p key={`${error}-${index}`}>{error}</p>)}</div>}
            <DialogFooter><Button className="w-full" onClick={() => setImportResults(null)}>Continuar a órdenes de compra</Button></DialogFooter>
          </DialogContent>
        </Dialog>

        <ImportProgressOverlay
          open={previewLoading}
          progress={previewProgress}
          title="Preparando previsualización"
          description="Leyendo el archivo, validando los productos y resolviendo sus vínculos con inventario."
        />
      </div>
    </div>
  );
}
