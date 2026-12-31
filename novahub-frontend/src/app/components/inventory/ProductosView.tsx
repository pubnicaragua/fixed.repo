import { PAGE_SIZE_OPTIONS, type PageSizeOption } from '../../utils/pageSize';
import { previewWorkbook } from '../../utils/filePreview';
import { memo, startTransition, useEffect, useMemo, useState, useRef, useCallback, type ComponentProps } from 'react';
import { CatalogOptionsDialog, MeasureUnitItems, useProductCatalogOptions, visibleUnitsFor } from './ProductCatalogOptions';
import { Search, Plus, Ban, X, Check, CheckCircle2, Package, Upload, FileSpreadsheet, AlertTriangle, Download, RefreshCw, Pencil, ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Square, SquareCheckBig, Minus, Image as ImageIcon, ImageOff, CircleHelp, Loader2, Send, PackageSearch, Warehouse as WarehouseIcon, Store, Barcode, Tag, Tags, Columns, Filter } from 'lucide-react';
import * as XLSX from 'xlsx';
import { extractProductImageArchive, productImageKey, PRODUCT_IMAGE_ARCHIVE_EXTENSIONS } from '../../utils/product-image-archive';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { HorizontalTableScroller } from '../ui/HorizontalTableScroller';
import { useImportPreviewLayout } from '../../hooks/useImportPreviewLayout';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { ImportReviewSummary } from '../ui/ImportReviewSummary';
import { ImportPreviewField, ImportPreviewMobileCard, importPreviewFieldClass } from '../ui/ImportPreviewMobile';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Combobox } from '../ui/Combobox';
import { Checkbox } from '../ui/checkbox';
import { toast } from '@/app/services/toast';
import { MultiSelectFilter } from './MultiSelectFilter';
import { ProductDetailDrawer } from './ProductDetailDrawer';
import { SalesKpiCard } from '../ventas/SalesKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { getKpiSummaryRows } from '../../utils/kpiSummary';
import { inventoryService, type SimilarProductGroup, type SimilarityResolution, type SimilarProductMatch } from '../../services/inventario.service';
import { getApiErrorMessage } from '../../services/api';
import { purchaseRequestsService } from '../../services/compras.service';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { DigitalCatalogDialog } from './catalog/DigitalCatalogDialog';
import { employeesService } from '../../services/rh.service';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { ProductImagePicker, ProductThumbnail } from '../ui/ProductImage';
import { ImageViewer } from '../ui/ImageViewer';
import { storageService } from '../../services/storage.service';
import { AddProductsModal } from './AddProductsModal';
import { ProductSimilarityAlert } from './ProductSimilarityAlert';
import { EditProductModal } from './EditProductModal';
import { LabelPrintModal } from './LabelPrintModal';
import { VariantManagerModal } from './VariantManagerModal';
import { GuidedTour, type GuidedTourStep } from '../ui/GuidedTour';
import { ViewLayoutSelect, useCardsOnlyBelowTableBreakpoint } from '../ui/ViewLayoutSelect';
import type { SalesPaginationControls } from '../../types';
import { CurrencyValuationAmount } from '../ui/CurrencyValuation';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { InventoryViewTutorial } from './InventoryViewTutorial';
import { VirtualizedImportList, useVirtualizedImportRows } from '../ui/VirtualizedImportList';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { buildVariantImportPreviewRows, parseVariantImportWorkbook, type VariantImportCatalog } from '../../utils/variant-import';
import { downloadCanonicalVariantImportTemplate, getCanonicalProductImportHeaders } from '../../utils/variant-import-template';
import { isStandardProductPriceListCode, resolveStandardProductPriceLists, STANDARD_PRODUCT_PRICE_LISTS } from '../../utils/product-price-lists';
import { normalizePurchasePriority, PURCHASE_PRIORITY_OPTIONS } from '../../utils/purchasePriority';
import { useDetailOpeningFeedback } from '../../hooks/useDetailOpeningFeedback';
import { formatExchangeRate } from '../../utils/currency';
import { priceListsService, type PriceList } from '../../services/price-lists.service';
import { useUserViewPreferences } from '../../hooks/useUserViewPreferences';
import { beginNotificationAction, completeNotificationAction, failNotificationAction } from '../../services/notification-action-coordinator';
import { resolveInventoryValuation } from '../../utils/inventory-valuation';
import { isEnterpriseModuleInFamily } from '../../constants/enterpriseModules';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '../ui/dropdown-menu';
import { generateConfiguredReportSectionsPDF } from '../../utils/pdfGenerator';
import type { PdfPaperFormat } from '../../utils/pdfDownloadFormats';
import { ExportMenu } from '../ui/ExportMenu';
import { buildDatedDownloadFileName } from '../../utils/exportFileNames';
import { ServicePriceListsDialog } from './ServicePriceListsDialog';
import { formatCurrencyAmount, formatQuantityNumber, getCurrencyDecimalPlaces } from '../../utils/currency';
import { SingleWarehouseGate } from '../ui/SingleWarehouseGate';

const WAREHOUSE_TYPES = [
  { value: 'MAIN', label: 'Principal' },
  { value: 'STORE', label: 'Tienda' },
  { value: 'DISTRIBUTION_CENTER', label: 'Centro de distribución' },
  { value: 'CONSUMPTION', label: 'Consumo' },
  { value: 'VIRTUAL', label: 'Virtual' },
];

const TAX_OPTIONS = [
  { value: '0.15', label: 'Gravado 15%' },
  { value: '0', label: 'Exento 0%' },
];

const DEFAULT_IMPORT_PRICE_LISTS: Array<Pick<PriceList, 'code' | 'name'>> = STANDARD_PRODUCT_PRICE_LISTS;

const normalizePriceListImportKey = (value: unknown) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toLowerCase();

const normalizeSimilarityInputKey = (value: unknown) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .replace(/\s+/g, ' ')
  .toLowerCase();

const similarityGroupHasResolution = (group: SimilarProductGroup, resolutions: SimilarityResolution[]) => {
  const resolution = resolutions.find((candidate) => normalizeSimilarityInputKey(candidate.inputKey) === normalizeSimilarityInputKey(group.inputKey));
  if (!resolution) return false;
  if (resolution.action === 'CREATE_NEW') return true;
  return Boolean(resolution.productId && group.matches.some((match) => match.id === resolution.productId));
};

const getImportCurrencySymbol = (currency: string) => String(currency || '').toUpperCase() === 'USD' ? '$' : 'C$';

const formatImportAmount = (value: unknown) => {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? amount.toLocaleString('en-US', { minimumFractionDigits: getCurrencyDecimalPlaces(), maximumFractionDigits: getCurrencyDecimalPlaces() })
    : '—';
};

const formatInventoryQuantity = (value: unknown) => formatQuantityNumber(value, true);

type ImportMoneyInputProps = ComponentProps<typeof Input> & { currencySymbol: string };

const ImportMoneyInput = ({ currencySymbol, className = '', ...props }: ImportMoneyInputProps) => (
  <div className="relative min-w-0">
    <span className="pointer-events-none absolute inset-y-0 left-2 z-10 flex items-center text-[10px] font-semibold text-muted-foreground">{currencySymbol}</span>
    <Input {...props} className={`${className} pl-7`} />
  </div>
);

const PRODUCTS_TOUR_STEPS: GuidedTourStep[] = [
  { target: '[data-tour="inventory-products-title"]', title: 'Vista de Productos', description: 'Aquí administras el catálogo, el costo, el stock y la distribución por bodega. Los precios de venta se gestionan desde Listas de precios.', placement: 'bottom' },
  { target: '[data-tour="inventory-products-kpis"]', title: 'Indicadores y filtros rápidos', description: 'Cada tarjeta identifica si es un Filtro o un Indicador. En Productos, las tarjetas de existencias filtran la lista; en Servicios, los valores de referencia solo informan.', placement: 'bottom' },
  { target: '[data-tour="inventory-products-filters"]', title: 'Filtros del catálogo', description: 'Aquí dispones de la búsqueda por producto o SKU, marca, bodegas, estado, unidad, impuesto y stock para filtrar tu catálogo en todo momento.', placement: 'bottom' },
  { target: '[data-tour="inventory-products-actions"]', title: 'Acciones del catálogo', description: 'Estas acciones permanecen disponibles en todo momento: crear productos, importar el catálogo, actualizar imágenes, solicitar una compra, imprimir etiquetas y abrir la ayuda de Inventario.', placement: 'bottom' },
  { target: '[data-tour="inventory-products-actions"]', title: 'Imágenes e importación', description: 'El botón para importar productos permanece disponible en esta vista y puede utilizarse varias veces. La carga masiva de imágenes también puede utilizarse en cualquier momento y en ambos casos usa ZIP o RAR con archivos llamados como el SKU.', tip: 'Los errores se omiten y los precios faltantes se muestran como avisos.', placement: 'bottom' },
  { target: '[data-tour="inventory-products-table"]', title: 'Registros y edición', description: 'Consulta los productos, edita únicamente los campos permitidos y abre el detalle haciendo clic en el registro o en su imagen.', placement: 'top' },
  { target: '[data-tour="inventory-products-pagination"]', title: 'Paginación', description: 'Selecciona 50, 100 o 200 registros, revisa el rango mostrado y utiliza los controles para ir al inicio, anterior, siguiente o final.', placement: 'top' },
];

export type ProductStatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';
export type ProductExportOptions = {
  amount: number | 'all';
  sortOrder: 'asc' | 'desc';
  scope: 'page' | 'custom' | 'all';
  rows?: any[];
  kind?: 'product' | 'service';
};
type InitialImportReimportMode = 'REJECT' | 'MERGE';
type SimilarityAlertMode = 'preview' | 'confirm';

const PRODUCT_TABLE_WIDTHS = {
  selector: '40px',
  code: '112px',
  name: '224px',
  brand: '144px',
  brandCustomer: '176px',
  note: '180px',
  category: '144px',
  unit: '112px',
  min: '80px',
  max: '80px',
  warehouse: '180px',
  stock: '96px',
  price: '112px',
  cost: '112px',
  status: '112px',
  priceUpdatedAt: '140px',
  priceStatus: '150px',
  actions: '128px',
} as const;

const PRODUCT_TABLE_WIDTH_NUMBERS: Record<string, number> = {
  selector: 40,
  code: 112,
  name: 224,
  brand: 144,
  brandCustomer: 176,
  note: 180,
  category: 144,
  unit: 112,
  min: 80,
  max: 80,
  warehouse: 180,
  stock: 96,
  price: 112,
  cost: 112,
  status: 112,
  priceUpdatedAt: 140,
  priceStatus: 150,
  actions: 128,
};

const COLUMN_DEFINITIONS = [
  { key: 'code', label: 'Código / SKU' },
  { key: 'name', label: 'Nombre / Imagen' },
  { key: 'stock', label: 'Stock', productOnly: true },
  { key: 'cost', label: 'Precio Costo', costOnly: true },
  { key: 'price', label: 'Precio Venta' },
  { key: 'warehouse', label: 'Bodegas / Estado' },
  { key: 'category', label: 'Categoría' },
  { key: 'unit', label: 'U. Medida', productOnly: true },
  { key: 'min', label: 'Mínimo', productOnly: true },
  { key: 'max', label: 'Máximo', productOnly: true },
  { key: 'brand', label: 'Marca', productOnly: true },
  { key: 'brandCustomer', label: 'Cliente', productOnly: true },
  { key: 'note', label: 'Nota comercial' },
  { key: 'priceUpdatedAt', label: 'Última Act. Precio' },
  { key: 'priceStatus', label: 'Estado del Precio' },
] as const;

const DEFAULT_VISIBLE_COLUMNS: Record<string, boolean> = {
  code: true,
  name: true,
  brand: true,
  brandCustomer: true,
  note: true,
  category: true,
  unit: true,
  min: true,
  max: true,
  warehouse: true,
  stock: true,
  price: true,
  cost: true,
  priceUpdatedAt: true,
  priceStatus: true,
};

const getPriceStatusInfo = (product: any) => {
  const rawDate = product.priceUpdatedAt || product.updatedAt || product.createdAt;
  if (!rawDate) {
    return {
      label: 'Desactualizado',
      status: 'stale',
      days: 999,
      dateStr: 'Sin registro',
      badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    };
  }

  const priceDate = new Date(rawDate);
  const diffTime = Math.max(0, Date.now() - priceDate.getTime());
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  const dateFormatted = new Intl.DateTimeFormat('es-NI', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(priceDate);

  if (diffDays <= 4) {
    return {
      label: 'Actualizado',
      status: 'updated',
      days: diffDays,
      dateStr: dateFormatted,
      badgeClass: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
    };
  } else if (diffDays <= 7) {
    return {
      label: 'Por actualizar',
      status: 'due_soon',
      days: diffDays,
      dateStr: dateFormatted,
      badgeClass: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
    };
  } else {
    return {
      label: 'Desactualizado',
      status: 'stale',
      days: diffDays,
      dateStr: dateFormatted,
      badgeClass: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
    };
  }
};

const getServiceTableWidth = (visibleColumns: Record<string, boolean>, canViewCost: boolean) => {
  const columns: { key: string; width: number; requiresCost?: boolean }[] = [
    { key: 'code', width: PRODUCT_TABLE_WIDTH_NUMBERS.code },
    { key: 'name', width: PRODUCT_TABLE_WIDTH_NUMBERS.name },
    { key: 'note', width: PRODUCT_TABLE_WIDTH_NUMBERS.note },
    { key: 'category', width: PRODUCT_TABLE_WIDTH_NUMBERS.category },
    { key: 'warehouse', width: PRODUCT_TABLE_WIDTH_NUMBERS.status },
    { key: 'price', width: PRODUCT_TABLE_WIDTH_NUMBERS.price },
    { key: 'cost', width: PRODUCT_TABLE_WIDTH_NUMBERS.cost, requiresCost: true },
    { key: 'priceUpdatedAt', width: PRODUCT_TABLE_WIDTH_NUMBERS.priceUpdatedAt },
    { key: 'priceStatus', width: PRODUCT_TABLE_WIDTH_NUMBERS.priceStatus },
  ];

  return columns.reduce((total, column) => {
    if (visibleColumns[column.key] === false || (column.requiresCost && !canViewCost)) return total;
    return total + column.width;
  }, PRODUCT_TABLE_WIDTH_NUMBERS.selector + PRODUCT_TABLE_WIDTH_NUMBERS.actions);
};

const SOLICITUD_PAGE_SIZE = 50;

const normalizeImportHeader = (value: unknown) => String(value ?? '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim()
  .replace(/\s+/g, ' ');

const hasProductVariants = (product: any) => {
  if (product?.isVariable === true) return true;
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  if (variants.length > 1) return true;
  return variants.some((variant: any) =>
    (Array.isArray(variant?.attributes) && variant.attributes.length > 0)
    || String(variant?.sku || '').trim().toLowerCase() !== String(product?.code || '').trim().toLowerCase()
    || String(variant?.name || '').trim().toLowerCase() !== 'estándar',
  );
};

interface ProductosViewProps {
  products: any[];
  summaryProducts?: any[];
  summaryProductsLoaded?: boolean;
  summaryAggregate?: {
    total: number;
    available: number;
    low: number;
    out: number;
    serviceCategories: number;
    serviceWeeklyAverage: number;
    serviceAveragePrice: number;
    brands: Array<{ value: string; label: string; count: number }>;
  };
  summaryLoading?: boolean;
  summaryError?: boolean;
  onLoadFullCatalog?: () => Promise<any[]>;
  onSummaryFiltersChange?: (filters: {
    unit: string;
    productClass?: string;
    taxRate: string;
    availability: 'all' | 'available' | 'unavailable';
    showAllWarehouseProducts: boolean;
  }) => void;
  categories: any[];
  warehouses?: any[];
  productWarehouseOptions?: any[];
  branches?: any[];
  series?: any[];
  movements?: any[];
  onRefresh: () => void;
  onExport?: (options: ProductExportOptions) => Promise<void> | void;
  isRefreshing?: boolean;
  onCreateProduct?: () => void;
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  onCategoryChange?: (value: string[]) => void;
  onBrandChange?: (value: string) => void;
  onWarehouseChange?: (value: string[]) => void;
  onUnitChange?: (value: string) => void;
  onTaxRateChange?: (value: string) => void;
  onStockStatusChange?: (value: string) => void;
  itemType?: 'PRODUCT' | 'SERVICE';
  isSidebarCollapsed?: boolean;
  targetProductId?: string | null;
  initialStockFilter?: 'all' | 'available' | 'low' | 'out' | 'expiring';
  productStatusFilter?: ProductStatusFilter;
  onProductStatusFilterChange?: (value: ProductStatusFilter) => void;
  onClearTargetProduct?: () => void;
  selectedBranchId?: string;
  branchWarehouseIds?: string[];
  stockWarehouseIds?: string[];
  unitFilter?: string;
  brandFilter?: string;
  taxRateFilter?: string;
  stockStatusFilter?: string;
}

interface EditingProduct {
  id: string;
  code: string;
  name: string;
  description?: string;
  commercialNote?: string | null;
  categoryId: string;
  salePrice: number | '';
  priceCurrency?: string;
  priceExchangeRate?: number;
  costPrice: number | '';
  unit?: string;
  minStock?: number;
  maxStock?: number;
  trackSerialNumbers?: boolean;
  itemType?: 'PRODUCT' | 'SERVICE';
  isActive?: boolean;
  warehouseId?: string;
  imageUrl?: string;
  imageStorageUri?: string;
  imageFile?: File;
  imagePreviewUrl?: string;
  removeImage?: boolean;
  initialStock?: number;
  initialAllocations?: Array<{
    id: string;
    warehouseId: string;
    quantity: number;
    minStock?: number;
    maxStock?: number;
  }>;
  isNew?: boolean;
}

interface ImportPreviewPageProps {
  importData: any[];
  advancedCatalog?: VariantImportCatalog | null;
  importFileName: string;
  importCurrency: string;
  categoryOptions: any[];
  warehouseOptions: any[];
  importing: boolean;
  importProgress: number;
  onRowUpdate: (index: number, field: string, value: any) => void;
  onStockWarehouseUpdate: (catalogIndex: number, warehouseName: string) => void;
  onDownloadErrors: () => void;
  onCreateCategory: (index: number, value: string) => void;
  canCreateCategory: boolean;
  canViewInventoryCost: boolean;
  onConfirm: () => void;
  onBack: () => void;
  onReady?: () => void;
  similarityPendingCount?: number;
  onReviewSimilarities?: () => void;
  isService?: boolean;
  priceLists?: Array<Pick<PriceList, 'code' | 'name'>>;
}

interface ProductImportPreviewRowProps {
  row: any;
  index: number;
  start: number;
  gridTemplate: string;
  categoryNames: Set<string>;
  warehouseNames: Set<string>;
  categoryOptions: any[];
  warehouseOptions: any[];
  importing: boolean;
  canViewInventoryCost: boolean;
  canCreateCategory: boolean;
  onRowUpdate: (index: number, field: string, value: any) => void;
  onCreateCategory: (index: number, value: string) => void;
  isService?: boolean;
  priceLists: Array<Pick<PriceList, 'code' | 'name'>>;
  currencySymbol: string;
  expandable?: boolean;
  expanded?: boolean;
  onToggle?: () => void;
}

type ProductImportPreviewEntry =
  | {
      kind: 'parent';
      key: string;
      rowIndex: number;
      variants: VariantImportCatalog['variants'];
    }
  | {
      kind: 'variant';
      key: string;
      parentKey: string;
      parentRowIndex: number;
      variant: VariantImportCatalog['variants'][number];
    }
  | {
      kind: 'row';
      key: string;
      rowIndex: number;
    };

const getAdvancedWarehouseNames = (row: any) => [...new Set(
  (Array.isArray(row?._stockRows) ? row._stockRows : [])
    .map((stockRow: any) => String(stockRow?.warehouse || '').trim())
    .filter(Boolean),
)];

const getAdvancedWarehouseSummary = (row: any) => {
  const names = getAdvancedWarehouseNames(row);
  if (names.length === 0) return 'Sin distribución';
  if (names.length === 1) return names[0];
  return `${names.length} bodegas · ${names.join(' · ')}`;
};

const ProductImportPreviewRow = memo(function ProductImportPreviewRow({
  row,
  index,
  start,
  gridTemplate,
  categoryNames,
  warehouseNames,
  categoryOptions,
  warehouseOptions,
  importing,
  canViewInventoryCost,
  canCreateCategory,
  onRowUpdate,
  onCreateCategory,
  isService = false,
  priceLists,
  currencySymbol,
  expandable = false,
  expanded = false,
  onToggle,
}: ProductImportPreviewRowProps) {
  const categoryExists = categoryNames.has(String(row.category || '').trim().toLowerCase());
  const warehouseExists = !row.warehouse || warehouseNames.has(String(row.warehouse || '').trim().toLowerCase());
  const isAdvanced = Boolean(row._advanced);
  const hasVariants = isAdvanced && (row._hasVariants === true || Number(row._variantCount || 0) > 0);
  const advancedWarehouseSummary = isAdvanced ? getAdvancedWarehouseSummary(row) : '';

  return (
    <TableRow
      data-index={index}
      aria-busy={importing}
      style={{ display: 'grid', gridTemplateColumns: gridTemplate, columnGap: '8px', position: 'absolute', left: 0, top: 0, width: '100%', height: isService ? '84px' : hasVariants ? '78px' : '58px', marginBottom: '8px', boxSizing: 'border-box', transform: `translateY(${start}px)` }}
      className={expandable ? 'border-y-2 border-primary/20 bg-primary/5' : row._hasError ? 'bg-destructive/10' : row._hasWarning ? 'bg-warning/5' : ''}
    >
      <TableCell className="p-1">
        {expandable ? (
          <button
            type="button"
            className="flex size-7 items-center justify-center rounded-md text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Contraer' : 'Expandir'} variantes de ${row.name || row.code || 'producto padre'}`}
            onClick={onToggle}
            disabled={importing}
          >
            <ChevronRight className={`size-4 transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
          </button>
        ) : row._hasError ? <AlertTriangle className="size-4 text-destructive" /> : row._hasWarning ? <AlertTriangle className="size-4 text-warning" /> : <Check className="size-4 text-success" />}
      </TableCell>
      <TableCell className="p-1"><Input value={row.code} onChange={(event) => onRowUpdate(index, 'code', event.target.value)} className={`h-8 text-xs font-mono ${!row.code ? 'border-destructive' : ''}`} /></TableCell>
      <TableCell className="min-w-[220px] p-1"><div className="space-y-1"><Input value={row.name} title={row.name} onChange={(event) => onRowUpdate(index, 'name', event.target.value)} className={`h-8 w-full text-xs ${!row.name ? 'border-destructive' : ''}`} />{isService && <Input value={row.description || ''} title={row.description || ''} onChange={(event) => onRowUpdate(index, 'description', event.target.value)} className="h-8 w-full text-xs" placeholder="Descripción" />}{hasVariants && <span className="flex flex-wrap items-center gap-1 text-[10px] font-black text-primary"><span>Producto padre</span><Badge variant="outline" className="border-primary/25 bg-primary/5 text-[9px] text-primary">{row._variantCount} variantes</Badge></span>}</div></TableCell>
      {!isService && <TableCell className="p-1"><Input value={row.brand || ''} title={row.brand || ''} onChange={(event) => onRowUpdate(index, 'brand', event.target.value)} className="h-8 text-xs" /></TableCell>}
      <TableCell className="min-w-[180px] p-1"><Input value={row.commercialNote || ''} maxLength={100} title={row.commercialNote || ''} onChange={(event) => onRowUpdate(index, 'commercialNote', event.target.value)} className="h-8 w-full text-xs" /></TableCell>
      <TableCell className="p-1 text-center">
        {row._imageStatus === 'matched' ? <span role="img" aria-label="Imagen vinculada" title="Imagen vinculada"><ImageIcon className="mx-auto size-4 text-success" /></span> : row._imageStatus === 'missing' ? <span role="img" aria-label="Imagen no vinculada" title="No se encontró una imagen con el mismo SKU"><ImageOff className="mx-auto size-4 text-destructive" /></span> : <span role="img" aria-label="Sin archivo de imágenes" title="No se cargó un ZIP o RAR de imágenes"><ImageOff className="mx-auto size-4 text-muted-foreground/50" /></span>}
      </TableCell>
      <TableCell className="p-1">
        {categoryExists ? (
          <Input value={row.category} onChange={(event) => onRowUpdate(index, 'category', event.target.value)} className="h-8 text-xs" />
        ) : (
          <div className="flex items-center gap-1">
            <Select value="__none__" onValueChange={(value) => { const category = categoryOptions.find((item: any) => item.id === value); if (category) onRowUpdate(index, 'category', category.name); }}>
              <SelectTrigger className="h-8 min-w-0 flex-1 border-warning/60 text-xs text-warning"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{row.category ? `No existe: ${row.category}` : 'Seleccionar categoría'}</SelectItem>
                {categoryOptions.length === 0 && <SelectItem value="__no_categories__" disabled>No hay registros</SelectItem>}
                {categoryOptions.map((category: any) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {canCreateCategory && <Button type="button" variant="outline" size="sm" className="h-8 w-8 shrink-0 rounded-lg p-0 text-warning" title="Crear esta categoría" aria-label="Crear esta categoría" onClick={() => onCreateCategory(index, row.category || '')}><Plus className="size-3.5" /></Button>}
          </div>
        )}
      </TableCell>
      <TableCell className="p-1"><Input value={row.unit ?? ''} onChange={(event) => onRowUpdate(index, 'unit', event.target.value)} className="h-8 text-right text-xs" /></TableCell>
      {isService && <TableCell className="p-1"><Input type="number" min={0} step="1" value={row.estimatedDuration ?? ''} onChange={(event) => onRowUpdate(index, 'estimatedDuration', event.target.value === '' ? undefined : Number(event.target.value))} aria-label="Duración estimada en minutos" className="h-8 text-right text-xs" /></TableCell>}
      {isService ? <>
        <TableCell className="p-1"><ImportMoneyInput type="number" min={0} value={row.salePrice ?? ''} onChange={(event) => onRowUpdate(index, 'servicePrice', event.target.value)} aria-label="Precio del servicio" className="h-8 text-right text-xs" currencySymbol={currencySymbol} /></TableCell>
        <TableCell className="p-1"><Input type="number" min={0} max={100} step="0.01" value={row.taxRate === undefined || row.taxRate === null ? '' : Number(row.taxRate) * 100} placeholder="0" aria-label="Tasa IVA del servicio" onChange={(event) => onRowUpdate(index, 'serviceTaxRate', event.target.value)} className="h-8 text-right text-xs" /></TableCell>
      </> : priceLists.map((list) => <TableCell key={list.code} className="p-1"><ImportMoneyInput type="number" min={0} value={row.prices?.[list.code] ?? ''} onChange={(event) => onRowUpdate(index, `price.${list.code}`, event.target.value)} aria-label={`Precio ${list.name}`} className="h-8 text-right text-xs" currencySymbol={currencySymbol} /></TableCell>)}
      {canViewInventoryCost && <TableCell className="p-1"><ImportMoneyInput type="number" min={0} value={row.costPrice ?? ''} onChange={(event) => onRowUpdate(index, 'costPrice', event.target.value)} aria-label={isService ? 'Costo del servicio' : 'Costo'} className="h-8 text-right text-xs" currencySymbol={currencySymbol} /></TableCell>}
      {isService ? <>
        <TableCell className="p-1"><Select value={row.isActive === false ? 'false' : 'true'} onValueChange={(value) => onRowUpdate(index, 'isActive', value === 'true')}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="true">Disponible</SelectItem><SelectItem value="false">No disponible</SelectItem></SelectContent></Select></TableCell>
      </> : hasVariants ? <>
        <TableCell className="p-1 text-center"><span className="text-[10px] font-semibold text-muted-foreground">Por variante</span></TableCell>
        <TableCell className="p-1 text-center"><span className="text-[10px] text-muted-foreground">—</span></TableCell>
        <TableCell className="p-1 text-center" title={advancedWarehouseSummary}><span className={`block min-w-0 whitespace-normal break-words text-[10px] font-semibold leading-tight ${row._hasError ? 'text-destructive' : 'text-muted-foreground'}`}>{advancedWarehouseSummary}</span></TableCell>
      </> : isAdvanced ? <>
        <TableCell className="p-1 text-right"><span className="text-xs tabular-nums">{formatInventoryQuantity(row.initialStock || 0)}</span></TableCell>
        <TableCell className="p-1 text-center"><span className="text-[10px] text-muted-foreground">Por bodega</span></TableCell>
        <TableCell className="p-1" title={advancedWarehouseSummary}><span className="block min-w-0 whitespace-normal break-words text-[10px] leading-tight text-muted-foreground">{advancedWarehouseSummary}</span></TableCell>
      </> : <>
        <TableCell className="p-1"><Input type="number" min={0} showStepper value={row.initialStock ?? ''} onChange={(event) => onRowUpdate(index, 'initialStock', Number(event.target.value) || 0)} aria-label="Stock inicial" title="Edita el stock inicial antes de confirmar la importación" className="h-8 text-right text-xs" /></TableCell>
        <TableCell className="p-1"><Input type="number" min={0} showStepper value={row.minStock} onChange={(event) => onRowUpdate(index, 'minStock', Number(event.target.value) || 0)} className="h-8 text-right text-xs" /></TableCell>
        <TableCell className="p-1">
          {warehouseOptions.length === 1 && row.warehouse && warehouseExists ? <span className="block break-words text-xs">{row.warehouse}</span> : warehouseExists ? (
            <Select value={row.warehouse || '__none__'} onValueChange={(value) => onRowUpdate(index, 'warehouse', value === '__none__' ? '' : value)}>
              <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
              <SelectContent><SelectItem value="__none__">Sin bodega</SelectItem>{warehouseOptions.length === 0 && <SelectItem value="__no_warehouses__" disabled>No hay bodegas</SelectItem>}{warehouseOptions.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.name}>{warehouse.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : (
            <div className="flex items-center gap-1">
              <Select value="__none__" onValueChange={(value) => onRowUpdate(index, 'warehouse', value === '__none__' ? '' : value)}>
                <SelectTrigger className="h-8 min-w-0 flex-1 border-warning/60 text-xs text-warning"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">{`No existe: ${row.warehouse}`}</SelectItem>{warehouseOptions.length === 0 && <SelectItem value="__no_warehouses__" disabled>No hay bodegas</SelectItem>}{warehouseOptions.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.name}>{warehouse.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </TableCell>
      </>}
      <TableCell className="p-1 text-xs"><span className={row._hasError ? 'text-destructive' : row._hasWarning ? 'text-warning' : 'text-success'}>{row._errorMessage || row._warningMessage || 'Correcto'}</span></TableCell>
    </TableRow>
  );
});

const ProductImportVariantPreviewRow = memo(function ProductImportVariantPreviewRow({
  entry,
  parentRow,
  start,
  gridTemplate,
  advancedCatalog,
  advancedPrices,
  summaryPriceLists,
  currencySymbol,
}: {
  entry: Extract<ProductImportPreviewEntry, { kind: 'variant' }>;
  parentRow: any;
  start: number;
  gridTemplate: string;
  advancedCatalog: VariantImportCatalog;
  advancedPrices: { productPrices: Map<string, Record<string, number>>; variantPrices: Map<string, Record<string, number>> };
  summaryPriceLists: Array<Pick<PriceList, 'code' | 'name'>>;
  currencySymbol: string;
}) {
  const { variant } = entry;
  const variantSku = String(variant.sku || '').trim();
  const stockRows = advancedCatalog.stock.filter((stock) => String(stock.variantSku || '').trim().toLowerCase() === variantSku.toLowerCase());
  const stockTotal = stockRows.reduce((sum, stock) => sum + Math.max(0, Number(stock.quantity || 0)), 0);
  const warehouseNames = [...new Set(stockRows.map((stock) => String(stock.warehouse || '').trim()).filter(Boolean))];
  const parentPrices = advancedPrices.productPrices.get(String(variant.productCode || '').trim().toUpperCase()) || {};
  const variantPrices = advancedPrices.variantPrices.get(variantSku.toUpperCase()) || {};
  const parentCost = parentRow?.costPrice === '' || parentRow?.costPrice === undefined || parentRow?.costPrice === null ? undefined : Number(parentRow.costPrice);
  const effectiveCost = variant.costPrice ?? parentCost;
  const attributes = Array.isArray(variant.attributes) ? variant.attributes : [];

  return (
    <TableRow
      data-index={entry.key}
      style={{ display: 'grid', gridTemplateColumns: gridTemplate, columnGap: '8px', position: 'absolute', left: 0, top: 0, width: '100%', minHeight: '84px', marginBottom: '8px', boxSizing: 'border-box', transform: `translateY(${start}px)` }}
      className="border-b-2 border-border/70 bg-muted/20"
    >
      <TableCell colSpan={99} style={{ gridColumn: '1 / -1' }} className="p-0 whitespace-normal">
        <div className="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-2 border-y border-border/70 border-l-4 border-primary/50 bg-muted/20 px-4 py-4 pl-6 text-xs">
          <div className="min-w-[170px]">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-primary">Variante</p>
            <p className="mt-1 break-words font-mono font-black text-foreground">{variantSku || 'Sin SKU'}</p>
          </div>
          <div className="min-w-[220px] flex-1">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-muted-foreground">Atributos</p>
            <div className="mt-1 flex min-w-0 flex-wrap gap-1">
              {attributes.length > 0 ? attributes.map((attribute) => <Badge key={`${attribute.attributeName}-${attribute.value}`} variant="secondary" className="max-w-full break-words text-[9px]">{attribute.attributeName}: {attribute.value}</Badge>) : <span className="text-[10px] text-muted-foreground">Sin atributos</span>}
            </div>
          </div>
          <div className="min-w-[240px] flex-1">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-muted-foreground">Precios efectivos</p>
            <div className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[10px]">
              {summaryPriceLists.length > 0 ? summaryPriceLists.map((list) => {
                const ownPrice = variantPrices[String(list.code).toUpperCase()];
                const effectivePrice = ownPrice ?? parentPrices[String(list.code).toUpperCase()];
                return <span key={list.code} className="whitespace-nowrap"><b>{list.name}:</b> {effectivePrice === undefined ? '—' : `${currencySymbol} ${formatImportAmount(effectivePrice)}${ownPrice !== undefined ? ' · propio' : ' · hereda'}`}</span>;
              }) : <span className="text-muted-foreground">Sin listas de precios</span>}
            </div>
          </div>
          <div className="min-w-[180px] max-w-[240px] flex-[0_1_240px]">
            <p className="text-[9px] font-black uppercase tracking-[0.14em] text-muted-foreground">Costo / stock</p>
            <p className="mt-1 font-bold tabular-nums">{effectiveCost === undefined ? 'Costo no indicado' : `${currencySymbol} ${formatImportAmount(effectiveCost)}`} · {formatInventoryQuantity(stockTotal)} uds.</p>
            <p className="mt-1 min-w-0 max-w-full whitespace-normal break-words text-[10px] leading-tight text-muted-foreground" title={warehouseNames.length ? warehouseNames.join(' · ') : 'Sin distribución'}>{warehouseNames.length ? warehouseNames.join(' · ') : 'Sin distribución'}</p>
          </div>
        </div>
      </TableCell>
    </TableRow>
  );
});

function ImportPreviewPage({
  importData,
  advancedCatalog,
  importFileName,
  importCurrency,
  categoryOptions,
  warehouseOptions,
  importing,
  importProgress,
  onRowUpdate,
  onStockWarehouseUpdate,
  onDownloadErrors,
  onCreateCategory,
  canCreateCategory,
  canViewInventoryCost,
  onConfirm,
  onBack,
  onReady,
  similarityPendingCount = 0,
  onReviewSimilarities,
  isService = false,
  priceLists = DEFAULT_IMPORT_PRICE_LISTS,
}: ImportPreviewPageProps) {
  useImportPreviewLayout();
  const [advancedCardOpen, setAdvancedCardOpen] = useState(false);
  const visiblePriceLists = isService ? [] : priceLists;
  const currencySymbol = getImportCurrencySymbol(importCurrency);
  const summaryPriceLists = useMemo(() => {
    const configuredCodes = new Set(visiblePriceLists.map((list) => String(list.code).toUpperCase()));
    const extraCodes = (advancedCatalog?.prices || [])
      .map((price) => String(price.priceListCode || '').trim().toUpperCase())
      .filter((code) => isStandardProductPriceListCode(code) && code && !configuredCodes.has(code));
    return [
      ...visiblePriceLists,
      ...[...new Set(extraCodes)].map((code) => ({ code, name: code })),
    ];
  }, [advancedCatalog?.prices, visiblePriceLists]);
  const advancedPrices = useMemo(() => {
    const productPrices = new Map<string, Record<string, number>>();
    const variantPrices = new Map<string, Record<string, number>>();
    for (const price of advancedCatalog?.prices || []) {
      const isVariantPrice = String(price.scope).toUpperCase() === 'VARIANT';
      const key = (isVariantPrice ? price.variantSku : price.productCode)?.trim().toUpperCase();
      if (!key) continue;
      const target = isVariantPrice ? variantPrices : productPrices;
      const listCode = String(price.priceListCode || '').trim().toUpperCase();
      target.set(key, { ...(target.get(key) || {}), [listCode]: Number(price.price) });
    }
    return { productPrices, variantPrices };
  }, [advancedCatalog?.prices]);
  const summaryGridTemplate = useMemo(() => [
    '150px', '160px', 'minmax(220px,1fr)', ...summaryPriceLists.map(() => '140px'), '130px', '100px',
  ].join(' '), [summaryPriceLists]);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const [rowsReady, setRowsReady] = useState(false);
  const gridTemplate = [
    '32px', '128px', 'minmax(220px, 1fr)', ...(!isService ? ['144px'] : []), '180px', '80px', '128px', '112px',
    ...(isService ? ['112px', '80px'] : visiblePriceLists.map(() => '112px')),
    ...(canViewInventoryCost ? ['112px'] : []),
    ...(isService ? ['130px'] : ['96px', '96px', '220px']),
    '160px',
  ].join(' ');
  const previewEntries = useMemo<Extract<ProductImportPreviewEntry, { kind: 'parent' | 'row' }>[]>(() => {
    const variantsByProductCode = new Map<string, NonNullable<typeof advancedCatalog>['variants']>();
    for (const variant of advancedCatalog?.variants || []) {
      const key = String(variant.productCode || '').trim().toLowerCase();
      variantsByProductCode.set(key, [...(variantsByProductCode.get(key) || []), variant]);
    }
    return importData.map((row, rowIndex) => {
      const hasVariants = Boolean(advancedCatalog && !isService && row._advanced && (row._hasVariants === true || Number(row._variantCount || 0) > 0));
      if (!hasVariants) return { kind: 'row', key: `row:${rowIndex}`, rowIndex };
      const parentCode = String(row._sourceCode || row.code || '').trim().toLowerCase();
      return {
        kind: 'parent',
        key: `parent:${parentCode || rowIndex}`,
        rowIndex,
        variants: variantsByProductCode.get(parentCode) || [],
      };
    });
  }, [advancedCatalog, importData, isService]);
  const [collapsedParentKeys, setCollapsedParentKeys] = useState<Set<string>>(() => new Set(previewEntries.filter((entry) => entry.kind === 'parent').map((entry) => entry.key)));
  const parentExpansionInitializedRef = useRef(previewEntries.some((entry) => entry.kind === 'parent'));
  const groupedParents = previewEntries.filter((entry): entry is Extract<ProductImportPreviewEntry, { kind: 'parent' }> => entry.kind === 'parent');
  const visiblePreviewEntries = useMemo<ProductImportPreviewEntry[]>(() => previewEntries.flatMap((entry) => {
    if (entry.kind === 'row') return [entry];
    if (collapsedParentKeys.has(entry.key)) return [entry];
    return [entry, ...entry.variants.map((variant, variantIndex) => ({
      kind: 'variant' as const,
      key: `${entry.key}:variant:${variant.sku || variantIndex}`,
      parentKey: entry.key,
      parentRowIndex: entry.rowIndex,
      variant,
    }))];
  }), [collapsedParentKeys, previewEntries]);
  const allParentsExpanded = groupedParents.length > 0 && groupedParents.every((entry) => !collapsedParentKeys.has(entry.key));
  const allParentsCollapsed = groupedParents.length > 0 && groupedParents.every((entry) => collapsedParentKeys.has(entry.key));
  const variantCount = groupedParents.reduce((sum, entry) => sum + entry.variants.length, 0);
  useEffect(() => {
    if (parentExpansionInitializedRef.current || groupedParents.length === 0) return;
    parentExpansionInitializedRef.current = true;
    setCollapsedParentKeys(new Set(groupedParents.map((entry) => entry.key)));
  }, [groupedParents]);
  const tableRowEstimate = useCallback((index: number) => {
    if (isService) return 92;
    const entry = visiblePreviewEntries[index];
    if (entry?.kind === 'variant') return 92;
    if (entry?.kind === 'parent') return 86;
    return 66;
  }, [isService, visiblePreviewEntries]);
  const tableVirtualizer = useVirtualizedImportRows(rowsReady ? visiblePreviewEntries.length : 0, tableScrollRef, tableRowEstimate, { overscan: 2 });
  useEffect(() => {
    if (!rowsReady) return;
    const frame = window.requestAnimationFrame(() => tableVirtualizer.measure());
    return () => window.cancelAnimationFrame(frame);
  }, [rowsReady, tableVirtualizer, visiblePreviewEntries]);
  const categoryNames = useMemo(() => new Set(categoryOptions.map((category: any) => String(category.name || '').trim().toLowerCase()).filter(Boolean)), [categoryOptions]);
  const warehouseNames = useMemo(() => new Set(warehouseOptions.map((warehouse: any) => String(warehouse.name || '').trim().toLowerCase()).filter(Boolean)), [warehouseOptions]);
  const { validRows, errorRows, warningRows, issueRows } = useMemo(() => {
    let valid = 0;
    let errors = 0;
    let warnings = 0;
    let issues = 0;
    for (const row of importData) {
      if (row._hasError) {
        errors += 1;
        issues += 1;
      } else {
        valid += 1;
        if (row._hasWarning) {
          warnings += 1;
          issues += 1;
        }
      }
    }
    return { validRows: valid, errorRows: errors, warningRows: warnings, issueRows: issues };
  }, [importData]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setRowsReady(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (rowsReady) onReady?.();
  }, [onReady, rowsReady]);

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

  const renderMobileCard = (row: any, index: number) => {
    const categoryExists = categoryNames.has(String(row.category || '').trim().toLowerCase());
    const warehouseExists = !row.warehouse || warehouseNames.has(String(row.warehouse || '').trim().toLowerCase());
    const isAdvanced = Boolean(row._advanced);
    const hasVariants = isAdvanced && (row._hasVariants === true || Number(row._variantCount || 0) > 0);
    const advancedWarehouseSummary = isAdvanced ? getAdvancedWarehouseSummary(row) : '';
    return (
      <ImportPreviewMobileCard index={index} title={row.name || row.code} error={row._hasError ? row._errorMessage || 'Fila con errores' : undefined} warning={row._hasWarning ? row._warningMessage || 'Revisar fila' : undefined}>
        <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <ImportPreviewField label={`${isService ? 'Código' : 'Código/Sku'} *`}><Input value={row.code} onChange={(event) => onRowUpdate(index, 'code', event.target.value)} className={`${importPreviewFieldClass} font-mono ${!row.code ? 'border-destructive' : ''}`} disabled={importing} /></ImportPreviewField>
          <ImportPreviewField label="Unidad"><Input value={row.unit ?? ''} onChange={(event) => onRowUpdate(index, 'unit', event.target.value)} className={importPreviewFieldClass} disabled={importing} /></ImportPreviewField>
          {isService && <ImportPreviewField label="Duración (min)"><Input type="number" min={0} step="1" value={row.estimatedDuration ?? ''} onChange={(event) => onRowUpdate(index, 'estimatedDuration', event.target.value === '' ? undefined : Number(event.target.value))} className={`${importPreviewFieldClass} text-right`} disabled={importing} /></ImportPreviewField>}
          <ImportPreviewField label="Nombre *" className="sm:col-span-2"><Input value={row.name} title={row.name} onChange={(event) => onRowUpdate(index, 'name', event.target.value)} className={`${importPreviewFieldClass} ${!row.name ? 'border-destructive' : ''}`} disabled={importing} /></ImportPreviewField>
          {!isService && <ImportPreviewField label="Marca"><Input value={row.brand || ''} title={row.brand || ''} onChange={(event) => onRowUpdate(index, 'brand', event.target.value)} className={importPreviewFieldClass} disabled={importing} /></ImportPreviewField>}
          {isService && <ImportPreviewField label="Descripción" className="sm:col-span-2"><Input value={row.description || ''} onChange={(event) => onRowUpdate(index, 'description', event.target.value)} className={importPreviewFieldClass} disabled={importing} /></ImportPreviewField>}
          <ImportPreviewField label="Nota comercial" className="sm:col-span-2"><Input value={row.commercialNote || ''} maxLength={100} title={row.commercialNote || ''} onChange={(event) => onRowUpdate(index, 'commercialNote', event.target.value)} className={importPreviewFieldClass} disabled={importing} /><span className="text-[10px] text-muted-foreground">{Array.from(String(row.commercialNote || '')).length}/100</span></ImportPreviewField>
          <ImportPreviewField label="Categoría" className="sm:col-span-2">
            {categoryExists ? <Input value={row.category} onChange={(event) => onRowUpdate(index, 'category', event.target.value)} className={importPreviewFieldClass} disabled={importing} /> : <div className="flex min-w-0 items-center gap-1"><Select value="__none__" onValueChange={(value) => { const category = categoryOptions.find((item: any) => item.id === value); if (category) onRowUpdate(index, 'category', category.name); }} disabled={importing}><SelectTrigger className={`${importPreviewFieldClass} min-w-0 flex-1 border-warning/60 text-warning`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none__">{row.category ? `No existe: ${row.category}` : 'Seleccionar categoría'}</SelectItem>{categoryOptions.length === 0 && <SelectItem value="__no_categories__" disabled>No hay registros</SelectItem>}{categoryOptions.map((category: any) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent></Select>{canCreateCategory && <Button type="button" variant="outline" size="sm" className="size-9 shrink-0 rounded-lg p-0 text-warning" title="Crear esta categoría" aria-label="Crear esta categoría" onClick={() => onCreateCategory(index, row.category || '')} disabled={importing}><Plus className="size-3.5" /></Button>}</div>}
          </ImportPreviewField>
          {isService ? <>
            <ImportPreviewField label="Precio"><ImportMoneyInput type="number" min={0} value={row.salePrice ?? ''} onChange={(event) => onRowUpdate(index, 'servicePrice', event.target.value)} className={`${importPreviewFieldClass} text-right`} disabled={importing} currencySymbol={currencySymbol} /></ImportPreviewField>
            <ImportPreviewField label="Tasa IVA (%)"><Input type="number" min={0} max={100} step="0.01" value={row.taxRate === undefined || row.taxRate === null ? '' : Number(row.taxRate) * 100} placeholder="0" onChange={(event) => onRowUpdate(index, 'serviceTaxRate', event.target.value)} className={`${importPreviewFieldClass} text-right`} disabled={importing} /></ImportPreviewField>
          </> : visiblePriceLists.map((list) => <ImportPreviewField key={list.code} label={list.name}><ImportMoneyInput type="number" min={0} value={row.prices?.[list.code] ?? ''} onChange={(event) => onRowUpdate(index, `price.${list.code}`, event.target.value)} className={`${importPreviewFieldClass} text-right`} disabled={importing} currencySymbol={currencySymbol} /></ImportPreviewField>)}
          {canViewInventoryCost && <ImportPreviewField label={isService ? 'Costo del servicio' : 'Costo'}><ImportMoneyInput type="number" min={0} value={row.costPrice ?? ''} onChange={(event) => onRowUpdate(index, 'costPrice', event.target.value)} className={`${importPreviewFieldClass} text-right`} disabled={importing} currencySymbol={currencySymbol} /></ImportPreviewField>}
          {isService ? <>
            <ImportPreviewField label="Disponibilidad"><Select value={row.isActive === false ? 'false' : 'true'} onValueChange={(value) => onRowUpdate(index, 'isActive', value === 'true')} disabled={importing}><SelectTrigger className={importPreviewFieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="true">Disponible</SelectItem><SelectItem value="false">No disponible</SelectItem></SelectContent></Select></ImportPreviewField>
          </> : isAdvanced ? <>
            <ImportPreviewField label={hasVariants ? 'Stock total del padre' : 'Stock inicial'}><div className={`${importPreviewFieldClass} flex items-center text-muted-foreground`}>{hasVariants ? 'Se calcula por variante' : formatInventoryQuantity(row.initialStock || 0)}</div></ImportPreviewField>
            <ImportPreviewField label="Stock mínimo"><div className={`${importPreviewFieldClass} flex items-center text-muted-foreground`}>{hasVariants ? 'Por SKU variante' : 'Por bodega'}</div></ImportPreviewField>
            <ImportPreviewField label="Bodega" className="sm:col-span-2"><div className={`${importPreviewFieldClass} flex items-center truncate text-muted-foreground`} title={advancedWarehouseSummary}>{advancedWarehouseSummary}</div></ImportPreviewField>
          </> : <>
          <ImportPreviewField label="Stock inicial"><Input type="number" min={0} showStepper value={row.initialStock ?? ''} onChange={(event) => onRowUpdate(index, 'initialStock', Number(event.target.value) || 0)} className={`${importPreviewFieldClass} text-right`} disabled={importing} /></ImportPreviewField>
          <ImportPreviewField label="Stock mínimo"><Input type="number" min={0} showStepper value={row.minStock} onChange={(event) => onRowUpdate(index, 'minStock', Number(event.target.value) || 0)} className={`${importPreviewFieldClass} text-right`} disabled={importing} /></ImportPreviewField>
            <ImportPreviewField label="Bodega" className="sm:col-span-2">
              {warehouseOptions.length === 1 && row.warehouse && warehouseExists ? <span className="block break-words text-xs">{row.warehouse}</span> : (
                <Select value={warehouseExists ? (row.warehouse || '__none__') : '__invalid__'} onValueChange={(value) => onRowUpdate(index, 'warehouse', value === '__none__' || value === '__invalid__' ? '' : value)} disabled={importing}>
                  <SelectTrigger className={`${importPreviewFieldClass} ${warehouseExists ? '' : 'border-warning/60 text-warning'}`}><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
                  <SelectContent>
                    {!warehouseExists && <SelectItem value="__invalid__" disabled>{row.warehouse ? `No existe: ${row.warehouse}` : 'Bodega requerida'}</SelectItem>}
                    {warehouseExists && <SelectItem value="__none__">Sin bodega</SelectItem>}
                    {warehouseOptions.length === 0 && <SelectItem value="__no_warehouses__" disabled>No hay bodegas activas</SelectItem>}
                    {warehouseOptions.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.name}>{warehouse.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </ImportPreviewField>
          </>}
          <ImportPreviewField label="Imagen" className="sm:col-span-2"><div className="flex min-h-9 items-center gap-2 rounded-lg border border-border/60 bg-muted/20 px-3 text-xs"><span className="shrink-0">{row._imageStatus === 'matched' ? <ImageIcon className="size-4 text-success" /> : <ImageOff className="size-4 text-muted-foreground" />}</span><span className="min-w-0 break-words text-muted-foreground">{row._imageStatus === 'matched' ? 'Imagen vinculada' : row._imageStatus === 'missing' ? 'No se encontró imagen para este SKU' : 'Sin archivo de imágenes'}</span></div></ImportPreviewField>
        </div>
      </ImportPreviewMobileCard>
    );
  };

  const renderMobileParent = (entry: Extract<ProductImportPreviewEntry, { kind: 'parent' }>) => {
    const expanded = !collapsedParentKeys.has(entry.key);
    const row = importData[entry.rowIndex];
    return (
      <article className="min-w-0 rounded-2xl border-2 border-primary/25 bg-primary/5 p-3 shadow-sm">
        <button type="button" className="flex w-full min-w-0 items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" aria-expanded={expanded} aria-label={`${expanded ? 'Contraer' : 'Expandir'} producto padre ${row?.name || row?.code || ''}`} onClick={() => toggleParent(entry.key)} disabled={importing}>
          <ChevronRight className={`mt-0.5 size-5 shrink-0 text-primary transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2"><span className="text-[9px] font-black uppercase tracking-[0.16em] text-primary">Producto padre</span><Badge variant="outline" className="border-primary/25 bg-background text-[9px] font-black text-primary">{entry.variants.length} variantes</Badge></span>
            <span className="mt-1 block break-words text-sm font-black text-foreground">{row?.name || row?.code || 'Producto padre'}</span>
            <span className="mt-1 block break-words font-mono text-[10px] text-muted-foreground">{row?.code || 'Sin código'} · {getAdvancedWarehouseSummary(row)}</span>
          </span>
          <span className="shrink-0 text-[10px] font-bold text-primary">{expanded ? 'Contraer' : 'Expandir'}</span>
        </button>
        {expanded && <div className="mt-3 border-t border-primary/15 pt-3">{renderMobileCard(row, entry.rowIndex)}</div>}
      </article>
    );
  };

  const renderMobileVariant = (entry: Extract<ProductImportPreviewEntry, { kind: 'variant' }>) => {
    const { variant } = entry;
    const parentRow = importData[entry.parentRowIndex];
    const stockRows = advancedCatalog?.stock.filter((stock) => String(stock.variantSku || '').trim().toLowerCase() === String(variant.sku || '').trim().toLowerCase()) || [];
    const stockTotal = stockRows.reduce((sum, stock) => sum + Math.max(0, Number(stock.quantity || 0)), 0);
    const warehouseNames = [...new Set(stockRows.map((stock) => String(stock.warehouse || '').trim()).filter(Boolean))];
    const parentPrices = advancedPrices.productPrices.get(String(variant.productCode || '').trim().toUpperCase()) || {};
    const variantPrices = advancedPrices.variantPrices.get(String(variant.sku || '').trim().toUpperCase()) || {};
    const parentCost = parentRow?.costPrice === '' || parentRow?.costPrice === undefined || parentRow?.costPrice === null ? undefined : Number(parentRow.costPrice);
    const effectiveCost = variant.costPrice ?? parentCost;
    return (
      <article className="ml-2 min-w-0 rounded-2xl border border-primary/20 border-l-4 bg-card p-3 pl-4 shadow-sm">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0"><p className="text-[9px] font-black uppercase tracking-[0.16em] text-primary">Variante</p><p className="mt-1 break-words font-mono text-sm font-black">{variant.sku}</p></div>
          <Badge variant="secondary" className="shrink-0 text-[9px]">{stockTotal} uds.</Badge>
        </div>
        <div className="mt-3 space-y-2 text-xs">
          <div><p className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">Atributos</p><div className="mt-1 flex flex-wrap gap-1">{variant.attributes.length ? variant.attributes.map((attribute) => <Badge key={`${attribute.attributeName}-${attribute.value}`} variant="secondary" className="text-[9px]">{attribute.attributeName}: {attribute.value}</Badge>) : <span className="text-muted-foreground">Sin atributos</span>}</div></div>
          <div><p className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">Precios efectivos</p><div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px]">{summaryPriceLists.length ? summaryPriceLists.map((list) => { const ownPrice = variantPrices[String(list.code).toUpperCase()]; const effectivePrice = ownPrice ?? parentPrices[String(list.code).toUpperCase()]; return <span key={list.code}><b>{list.name}:</b> {effectivePrice === undefined ? '—' : `${currencySymbol} ${formatImportAmount(effectivePrice)} · ${ownPrice === undefined ? 'hereda' : 'propio'}`}</span>; }) : <span className="text-muted-foreground">Sin listas de precios</span>}</div></div>
          <div><p className="text-[9px] font-black uppercase tracking-wider text-muted-foreground">Costo y bodega</p><p className="mt-1 font-bold tabular-nums">{effectiveCost === undefined ? 'Costo no indicado' : `${currencySymbol} ${formatImportAmount(effectiveCost)}`} · {warehouseNames.length ? warehouseNames.join(' · ') : 'Sin bodega'}</p></div>
        </div>
      </article>
    );
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain pr-1 scrollbar-overlay sm:gap-4">
      <div className="flex flex-col gap-3 border-b border-border/50 pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.18em] text-primary">{isService ? 'Importación de servicios' : 'Importación inicial'}</p>
          <h2 className="nh-module-title mt-1">Previsualizar {isService ? 'servicios' : 'productos'}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Revisa y corrige los registros antes de formalizar la carga.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="border-primary/40 text-primary">Moneda: {currencySymbol} · {importCurrency === 'USD' ? 'Dólares (USD)' : 'Córdobas (NIO)'}</Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 text-sm">
        <div className="min-w-0">
          <p className="font-semibold">Archivo: {importFileName}</p>
          <p className="text-xs text-muted-foreground">Los errores se omitirán y las advertencias no impedirán la carga.</p>
        </div>
        <Button variant="outline" size="sm" onClick={onDownloadErrors} disabled={issueRows === 0}>
          <Download className="mr-2 size-3.5" /> Descargar incidencias
        </Button>
      </div>

      <ImportReviewSummary total={importData.length} valid={validRows} skipped={errorRows} warnings={warningRows} entityLabel={isService ? 'servicios' : 'productos'} />

      {similarityPendingCount > 0 && !isService && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2.5 text-xs" role="alert">
          <div className="min-w-0">
            <p className="font-black text-warning dark:text-warning">Hay {similarityPendingCount} coincidencia(s) pendiente(s) por revisar.</p>
            <p className="mt-1 text-warning dark:text-warning">Selecciona el producto existente o resuelve cada alerta antes de importar.</p>
          </div>
          <Button type="button" variant="outline" size="sm" className="shrink-0 border-warning/50 text-warning dark:text-warning" onClick={onReviewSimilarities} disabled={importing || !onReviewSimilarities}>
            Revisar coincidencias
          </Button>
        </section>
      )}

      {groupedParents.length > 0 && !isService && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5 text-xs">
          <p className="min-w-0 flex-1 text-muted-foreground"><span className="font-black text-foreground">Catálogo agrupado:</span> {groupedParents.length} producto(s) padre · {variantCount} variante(s). Los atributos se conservan por SKU y el stock se distribuye por variante/bodega.</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]" onClick={() => setAllParentsExpanded(true)} disabled={importing || allParentsExpanded}>Expandir todos</Button>
            <Button type="button" variant="outline" size="sm" className="h-8 text-[11px]" onClick={() => setAllParentsExpanded(false)} disabled={importing || allParentsCollapsed}>Contraer todos</Button>
          </div>
        </div>
      )}

      {advancedCatalog && !isService && (
        <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4" aria-label="Resumen de importación con variantes">
          <button
            type="button"
            className="flex w-full flex-col gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/50 lg:flex-row lg:items-start lg:justify-between"
            aria-expanded={advancedCardOpen}
            aria-controls="advanced-import-details"
            title={advancedCardOpen ? 'Contraer detalles de la plantilla avanzada' : 'Expandir detalles de la plantilla avanzada'}
            onClick={() => setAdvancedCardOpen((open) => !open)}
          >
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-primary">Plantilla avanzada detectada</p>
              <p className="mt-1 text-sm font-semibold">Los precios base se cargarán por producto padre y las existencias únicamente por SKU de variante.</p>
              <p className="mt-1 text-xs text-muted-foreground">El precio PRODUCTO queda como base heredable. Un precio VARIANTE solo reemplaza esa lista para la variante indicada.</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                {[
                  ['Variantes', advancedCatalog.variants.length],
                  ['Atributos', advancedCatalog.attributes.length],
                  ['Precios', advancedCatalog.prices.length],
                  ['Existencias', advancedCatalog.stock.length],
                ].map(([label, value]) => <div key={String(label)} className="rounded-xl border border-primary/15 bg-background/70 px-3 py-2"><p className="text-lg font-black tabular-nums">{value}</p><p className="text-[10px] text-muted-foreground">{label}</p></div>)}
              </div>
              <ChevronDown className={`size-5 shrink-0 text-primary transition-transform ${advancedCardOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </div>
          </button>
          {advancedCardOpen && <div id="advanced-import-details" className="space-y-3">
          <div className="max-h-44 overflow-auto rounded-xl border border-border/50 bg-background/70">
            <div className="grid min-w-[620px] gap-2 border-b border-border/50 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-muted-foreground" style={{ gridTemplateColumns: summaryGridTemplate }}>
              <span>Producto padre</span><span>SKU variante</span><span>Atributos</span>{summaryPriceLists.map((list) => <span key={list.code}>{list.name}</span>)}<span>Costo propio</span><span>Stock filas</span>
            </div>
            {advancedCatalog.variants.slice(0, 80).map((variant) => {
              const stockCount = advancedCatalog.stock.filter((stock) => String(stock.variantSku).toLowerCase() === String(variant.sku).toLowerCase()).length;
              const parentPrices = advancedPrices.productPrices.get(String(variant.productCode).trim().toUpperCase()) || {};
              const ownPrices = advancedPrices.variantPrices.get(String(variant.sku).trim().toUpperCase()) || {};
              return <div key={`${variant.productCode}-${variant.sku}`} className="grid min-w-[620px] gap-2 border-b border-border/30 px-3 py-2 text-xs last:border-b-0" style={{ gridTemplateColumns: summaryGridTemplate }}><span className="font-mono">{variant.productCode}</span><span className="font-mono font-semibold">{variant.sku}</span><span className="flex flex-wrap gap-1">{variant.attributes.length ? variant.attributes.map((attribute) => <Badge key={`${attribute.attributeName}-${attribute.value}`} variant="secondary" className="text-[9px]">{attribute.attributeName}: {attribute.value}</Badge>) : <span className="text-muted-foreground">Sin atributos</span>}</span>{summaryPriceLists.map((list) => { const ownPrice = ownPrices[String(list.code).toUpperCase()]; const effectivePrice = ownPrice ?? parentPrices[String(list.code).toUpperCase()]; return <span key={list.code} className="tabular-nums">{effectivePrice === undefined ? '—' : <>{currencySymbol} {formatImportAmount(effectivePrice)}{ownPrice !== undefined && <span className="ml-1 text-[9px] text-primary" title="Precio específico de esta variante">*</span>}</>}</span>; })}<span>{variant.costPrice === undefined ? 'Hereda base' : `${currencySymbol} ${formatImportAmount(variant.costPrice)}`}</span><span className="tabular-nums">{formatInventoryQuantity(stockCount)}</span></div>;
            })}
          </div>
          {advancedCatalog.variants.length > 80 && <p className="text-[11px] text-muted-foreground">Se muestran 80 variantes en el resumen; la carga conserva todas las filas del archivo.</p>}
          {advancedCatalog.stock.length > 0 && <div className="space-y-2 rounded-xl border border-border/50 bg-background/70 p-3" aria-label="Distribución de existencias por variante">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-primary">Distribución por variante y bodega</p>
              <p className="text-[11px] text-muted-foreground">Cada fila del Excel puede usar una bodega distinta; el stock queda separado por variante y bodega.</p>
            </div>
            <div className="max-h-64 overflow-auto rounded-lg border border-border/40">
              <div className="grid min-w-[720px] grid-cols-[minmax(130px,1fr)_minmax(170px,1.2fr)_80px_minmax(220px,1fr)_100px] items-center gap-2 border-b border-border/40 bg-muted/30 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                <span>Producto padre</span><span>SKU variante</span><span>Stock</span><span>Bodega</span><span>Validación</span>
              </div>
              {advancedCatalog.stock.map((stockRow, stockIndex) => {
                const warehouse = String(stockRow.warehouse || '').trim();
                const warehouseExists = warehouseNames.has(warehouse.toLowerCase());
                const selectValue = warehouseExists ? warehouse : '__invalid__';
                return <div key={`${stockRow.productCode || ''}-${stockRow.variantSku}-${stockIndex}`} className="grid min-w-[720px] grid-cols-[minmax(130px,1fr)_minmax(170px,1.2fr)_80px_minmax(220px,1fr)_100px] items-center gap-2 border-b border-border/30 px-3 py-2 last:border-b-0">
                  <span className="truncate font-mono text-xs">{stockRow.productCode || '—'}</span>
                  <span className="min-w-0 font-mono text-xs font-semibold"><span className="block truncate">{stockRow.variantSku || '—'}</span>{(stockRow.lotNumber || stockRow.expirationDate) && <span className="block truncate text-[10px] font-normal text-muted-foreground" title={`Lote ${stockRow.lotNumber || '—'}`}>Lote {stockRow.lotNumber || '—'}</span>}{stockRow.expirationDate && <span className="block text-[10px] font-normal text-muted-foreground">Vence {stockRow.expirationDate}</span>}</span>
                  <span className="text-right text-xs tabular-nums">{formatInventoryQuantity(stockRow.quantity || 0)}</span>
                  {warehouseOptions.length === 1 && warehouseExists ? <span className="block break-words text-xs">{warehouse}</span> : (
                    <Select value={selectValue} onValueChange={(value) => onStockWarehouseUpdate(stockIndex, value)} disabled={importing}>
                      <SelectTrigger className={`h-8 min-w-0 text-xs ${warehouseExists ? '' : 'border-warning/60 text-warning'}`}><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
                      <SelectContent>
                        {!warehouseExists && <SelectItem value="__invalid__" disabled>{warehouse ? `No existe: ${warehouse}` : 'Bodega requerida'}</SelectItem>}
                        {warehouseOptions.length === 0 && <SelectItem value="__no_warehouses__" disabled>No hay bodegas activas</SelectItem>}
                        {warehouseOptions.map((option: any) => <SelectItem key={option.id} value={option.name}>{option.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  <span className={`text-[10px] font-semibold ${warehouseExists ? 'text-success' : 'text-destructive'}`}>{warehouseExists ? 'Correcta' : 'Rechazada'}</span>
                </div>;
              })}
            </div>
          </div>}
          <p className="text-xs text-muted-foreground">Los precios muestran el importe efectivo para cada lista en {currencySymbol}. Un asterisco (*) indica un precio específico de la variante; sin asterisco hereda el precio base del producto. Observación: los atributos y valores existentes se reutilizarán y los que no existan se crearán después de confirmar la importación. Los productos sin fila en Variantes recibirán automáticamente la variante Estándar.</p>
          </div>}
        </section>
      )}

      {!rowsReady ? (
        <div className="flex min-h-0 flex-1 items-center justify-center rounded-2xl border bg-card p-8 text-center">
          <div className="space-y-3">
            <Loader2 className="mx-auto size-8 animate-spin text-primary" />
            <p className="text-sm font-semibold">Preparando filas para revisión…</p>
            <p className="text-xs text-muted-foreground">La tabla se montará de forma virtualizada para no bloquear la página.</p>
          </div>
        </div>
      ) : <>
      <div className="hidden h-[clamp(28rem,68dvh,52rem)] min-h-[28rem] min-w-0 max-w-full flex-none sm:flex">
      <HorizontalTableScroller scrollRef={tableScrollRef} scrollBehavior="auto" className="min-h-0 min-w-0 flex-1" tableClassName="overflow-x-auto overflow-y-auto scrollbar-overlay" label="Desplazamiento horizontal · columna por columna">
          <Table responsiveCards={false} containerClassName="w-max min-w-full max-w-none overflow-visible" className={`block ${isService ? 'min-w-[1420px]' : 'min-w-[1500px]'}`}>
            <TableHeader className="sticky top-0 z-10 block bg-muted shadow-sm">
              <TableRow className="[&>th]:flex [&>th]:items-center" style={{ display: 'grid', gridTemplateColumns: gridTemplate, columnGap: '8px' }}>
                <TableHead className="w-8 text-[10px] uppercase"></TableHead>
                <TableHead className="w-32 text-[10px] uppercase">{isService ? 'Código' : 'Código/Sku'}</TableHead>
                <TableHead className="min-w-[220px] text-[10px] uppercase">{isService ? 'Nombre / descripción' : 'Nombre'}</TableHead>
                {!isService && <TableHead className="w-36 text-[10px] uppercase">Marca</TableHead>}
                <TableHead className="w-44 text-[10px] uppercase">Nota comercial</TableHead>
                <TableHead className="w-20 text-center text-[10px] uppercase">Imagen</TableHead>
                <TableHead className="w-32 text-[10px] uppercase">Categoría</TableHead>
                <TableHead className="w-28 text-right text-[10px] uppercase">Unidad</TableHead>
                {isService && <TableHead className="w-28 text-right text-[10px] uppercase">Duración (min)</TableHead>}
                {isService ? <><TableHead className="w-28 text-right text-[10px] uppercase">Precio</TableHead><TableHead className="w-20 text-right text-[10px] uppercase">IVA (%)</TableHead></> : visiblePriceLists.map((list) => <TableHead key={list.code} className="w-28 text-right text-[10px] uppercase">{list.name}</TableHead>)}
                  {canViewInventoryCost && <TableHead className="w-28 text-right text-[10px] uppercase">Costo</TableHead>}
                {isService ? <TableHead className="w-32 text-[10px] uppercase">Disponibilidad</TableHead> : <><TableHead className="w-24 text-right text-[10px] uppercase">Stock</TableHead><TableHead className="w-24 text-right text-[10px] uppercase">Min</TableHead><TableHead className="w-56 text-[10px] uppercase">Bodega</TableHead></>}
                <TableHead className="w-40 text-[10px] uppercase">Validación</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody style={{ display: 'block', position: 'relative', height: tableVirtualizer.getTotalSize() }}>
              {tableVirtualizer.getVirtualItems().map((virtualRow) => {
                const entry = visiblePreviewEntries[virtualRow.index];
                if (!entry) return null;
                if (entry.kind === 'variant') {
                  return <ProductImportVariantPreviewRow key={entry.key} entry={entry} parentRow={importData[entry.parentRowIndex]} start={virtualRow.start} gridTemplate={gridTemplate} advancedCatalog={advancedCatalog!} advancedPrices={advancedPrices} summaryPriceLists={summaryPriceLists} currencySymbol={currencySymbol} />;
                }
                const isParent = entry.kind === 'parent';
                return <ProductImportPreviewRow key={entry.key} row={importData[entry.rowIndex]} index={entry.rowIndex} start={virtualRow.start} gridTemplate={gridTemplate} categoryNames={categoryNames} warehouseNames={warehouseNames} categoryOptions={categoryOptions} warehouseOptions={warehouseOptions} importing={importing} canViewInventoryCost={canViewInventoryCost} canCreateCategory={canCreateCategory} onRowUpdate={onRowUpdate} onCreateCategory={onCreateCategory} priceLists={visiblePriceLists} currencySymbol={currencySymbol} isService={isService} expandable={isParent} expanded={isParent && !collapsedParentKeys.has(entry.key)} onToggle={isParent ? () => toggleParent(entry.key) : undefined} />;
              })}
            </TableBody>
          </Table>
      </HorizontalTableScroller>
      </div>

      <section data-import-preview-mobile-section="true" className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card p-3 sm:hidden" aria-label={`Registros de ${isService ? 'servicios' : 'productos'} para revisar`}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/40 pb-3">
          <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Revisión móvil</p><p className="mt-1 text-xs text-muted-foreground">Edita un {isService ? 'servicio' : 'producto'} por tarjeta</p></div>
          <Badge variant="secondary" className="shrink-0 text-[10px]">{importData.length} {isService ? 'servicios' : 'productos'}{groupedParents.length ? ` · ${variantCount} variantes` : ''}</Badge>
        </div>
        <div className="min-h-0 flex-1">
          {visiblePreviewEntries.length ? <VirtualizedImportList count={visiblePreviewEntries.length} scrollRef={mobileScrollRef} estimateSize={360} overscan={2} className="pt-3 pr-1" renderItem={(entryIndex) => { const entry = visiblePreviewEntries[entryIndex]; return <div className="pb-3">{entry.kind === 'parent' ? renderMobileParent(entry) : entry.kind === 'variant' ? renderMobileVariant(entry) : renderMobileCard(importData[entry.rowIndex], entry.rowIndex)}</div>; }} /> : <div className="p-8 text-center text-sm text-muted-foreground">El archivo no contiene filas para importar.</div>}
        </div>
      </section>
      </>}

      {importing && <div className="h-2 w-full overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all duration-300" style={{ width: `${importProgress}%` }} /></div>}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-background pt-3">
        <Button variant="outline" onClick={onBack} disabled={importing}><ChevronLeft className="mr-2 size-4" />Volver a la carga</Button>
        <Button onClick={onConfirm} disabled={importing || validRows === 0 || similarityPendingCount > 0} className="bg-primary font-bold text-primary-foreground">{importing ? `Importando... ${importProgress}%` : similarityPendingCount > 0 ? 'Resuelve las coincidencias pendientes' : `Importar ${validRows} válidos · omitir ${errorRows}`}</Button>
      </div>
    </div>
  );
}

export function ProductosView({ products, summaryProducts, summaryProductsLoaded = false, summaryAggregate, summaryLoading = false, summaryError = false, onLoadFullCatalog, onSummaryFiltersChange, categories, warehouses = [], productWarehouseOptions = [], branches = [], series = [], movements = [], onRefresh, onExport, isRefreshing = false, onCreateProduct, pagination, onSearchChange, onCategoryChange, onBrandChange, onWarehouseChange, onUnitChange, onTaxRateChange, onStockStatusChange, itemType, isSidebarCollapsed = true, targetProductId, initialStockFilter, productStatusFilter: controlledProductStatusFilter, onProductStatusFilterChange, onClearTargetProduct, selectedBranchId = '', branchWarehouseIds = [], stockWarehouseIds = [], unitFilter: controlledUnitFilter, brandFilter: controlledBrandFilter, taxRateFilter: controlledTaxRateFilter, stockStatusFilter: controlledStockStatusFilter }: ProductosViewProps) {
  const { openingId, startOpening } = useDetailOpeningFeedback();
  const { formatAmount, baseCurrency, exchangeRate } = useCurrency();
  const { user, canPerform } = useAuth();
  const canCreatePurchaseRequest = canPerform('PURCHASES_REQUESTS', 'create');
  const catalogItemType = itemType || 'PRODUCT';
  const isServiceView = catalogItemType === 'SERVICE';
  const catalogPermissionModule: 'INVENTORY_PRODUCTS' | 'INVENTORY_SERVICES' = isServiceView
    ? 'INVENTORY_SERVICES'
    : 'INVENTORY_PRODUCTS';
  const canViewInventoryCost = canPerform(catalogPermissionModule, 'viewCost');
  const canConfigureServicePriceLists = isServiceView
    && canPerform('SALES_PRICE_LISTS', 'view')
    && canPerform('SALES_PRICE_LISTS', 'edit');
  const tablePreferences = useUserViewPreferences('inventory.products');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const isCompactTableViewport = useCardsOnlyBelowTableBreakpoint();
  const catalogFiltersRef = useRef<HTMLDivElement>(null);
  const [catalogAvailableWidth, setCatalogAvailableWidth] = useState<number | null>(null);
  useEffect(() => {
    const element = catalogFiltersRef.current;
    if (!element) return;
    const measure = () => {
      const nextWidth = Math.round(element.getBoundingClientRect().width);
      setCatalogAvailableWidth((current) => current === nextWidth ? current : nextWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const isCompactCatalog = isCompactTableViewport || (catalogAvailableWidth !== null && catalogAvailableWidth < 1280);
  const effectiveLayoutMode = isCompactCatalog ? 'cards' : layoutMode;

  const [visibleColumns, setVisibleColumnsState] = useState<Record<string, boolean>>(DEFAULT_VISIBLE_COLUMNS);
  useEffect(() => {
    if (tablePreferences.isLoading || tablePreferences.loadError) return;
    const keys = tablePreferences.preferences.visibleColumnKeys;
    if (!keys) {
      setVisibleColumnsState(DEFAULT_VISIBLE_COLUMNS);
      return;
    }
    const allowed = new Set<string>(COLUMN_DEFINITIONS.map((column) => column.key));
    const visible = new Set(keys.filter((key) => allowed.has(key)));
    visible.add('code');
    visible.add('name');
    setVisibleColumnsState(Object.fromEntries(COLUMN_DEFINITIONS.map((column) => [column.key, visible.has(column.key)])));
  }, [tablePreferences.isLoading, tablePreferences.loadError, tablePreferences.preferences.visibleColumnKeys]);

  const setVisibleColumns = (next: Record<string, boolean> | ((current: Record<string, boolean>) => Record<string, boolean>)) => {
    const requested = typeof next === 'function' ? next(visibleColumns) : next;
    const normalized = { ...requested, code: true, name: true };
    setVisibleColumnsState(normalized);
    void tablePreferences.save({ visibleColumnKeys: Object.keys(normalized).filter((key) => normalized[key]) });
  };

  const toggleColumnVisibility = useCallback((key: string) => {
    if (key === 'code' || key === 'name') return;
    setVisibleColumns({ ...visibleColumns, [key]: visibleColumns[key] === false });
  }, [visibleColumns, tablePreferences.save]);

  const catalogTableScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tableScroller = catalogTableScrollRef.current;
    if (tableScroller) tableScroller.scrollLeft = 0;
  }, [isSidebarCollapsed, isServiceView]);
  const catalogTableWidth = useMemo(() => {
    if (isServiceView) {
      return getServiceTableWidth(visibleColumns, canViewInventoryCost);
    }
    let sum = PRODUCT_TABLE_WIDTH_NUMBERS.selector + PRODUCT_TABLE_WIDTH_NUMBERS.actions;
    COLUMN_DEFINITIONS.forEach((col: any) => {
      if (col.productOnly && isServiceView) return;
      if (col.costOnly && !canViewInventoryCost) return;
      if (visibleColumns[col.key] !== false) {
        sum += PRODUCT_TABLE_WIDTH_NUMBERS[col.key] || 120;
      }
    });
    return sum;
  }, [isServiceView, canViewInventoryCost, visibleColumns]);
  const [configuredPriceLists, setConfiguredPriceLists] = useState<PriceList[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    priceListsService.getAll(controller.signal)
      .then((lists) => setConfiguredPriceLists(Array.isArray(lists) ? lists : []))
      .catch((error) => {
        if (error?.name !== 'AbortError') console.error('No se pudieron cargar las listas de precios para la plantilla:', error);
      });
    return () => controller.abort();
  }, []);
  const importPriceLists = useMemo(() => {
    const unique = new Map<string, Pick<PriceList, 'code' | 'name'>>();
    const source = configuredPriceLists.filter((list) => list.isActive !== false);
    const resolved = resolveStandardProductPriceLists(source);
    resolved.forEach((list) => unique.set(normalizePriceListImportKey(list.code), list));
    return Array.from(unique.values());
  }, [configuredPriceLists]);
  const servicePriceLists = useMemo(() => {
    const activeLists = configuredPriceLists
      .filter((list) => list.isActive !== false)
      .map((list) => ({ code: list.code, name: list.name }));
    return activeLists.length > 0 ? activeLists : importPriceLists;
  }, [configuredPriceLists, importPriceLists]);
  const importPriceListsForView = isServiceView ? [] : importPriceLists;
  const getPrimaryImportPrice = useCallback((prices: Record<string, any> = {}) => {
    const first = importPriceListsForView.find((list) => prices[list.code] !== undefined && prices[list.code] !== null && prices[list.code] !== '');
    return Number(first ? prices[first.code] : 0);
  }, [importPriceListsForView]);
  const branchWarehouseIdSet = useMemo(() => new Set(branchWarehouseIds), [branchWarehouseIds]);
  const stockWarehouseIdSet = useMemo(
    () => new Set(stockWarehouseIds.length > 0 ? stockWarehouseIds : warehouses.map((warehouse: any) => warehouse.id).filter(Boolean)),
    [stockWarehouseIds, warehouses],
  );
  const [stockByProduct, setStockByProduct] = useState<Record<string, Record<string, number>>>({});
  const refreshStockMap = useCallback(async () => {
    try {
      const res: any = await inventoryService.getAllStock();
      const levels = Array.isArray(res) ? res : (res?.data || []);
      const map: Record<string, Record<string, number>> = {};
      for (const level of levels) {
        const productId = level.productId || level.product?.id;
        const warehouseId = level.warehouseId || level.warehouse?.id;
        if (!productId || !warehouseId) continue;
        if (!map[productId]) map[productId] = {};
        map[productId][warehouseId] = (map[productId][warehouseId] || 0) + Number(level.quantity || 0);
      }
      setStockByProduct(map);
    } catch (e) {
      console.error('Error al cargar stock de productos:', e);
    }
  }, []);
  const entityLabel = isServiceView ? 'servicio' : 'producto';
  const entityLabelCap = isServiceView ? 'Servicio' : 'Producto';
  const getServicePricePresentation = (product: any) => {
    const sourceCurrency = String(product?.priceCurrency || baseCurrency).toUpperCase();
    const originalAmount = Number(product?.salePriceOriginal);
    const hasOriginalAmount = Number.isFinite(originalAmount) && originalAmount > 0;
    return sourceCurrency !== baseCurrency && hasOriginalAmount
      ? { amount: originalAmount, sourceCurrency, sourceExchangeRate: Number(product?.priceExchangeRate || exchangeRate || 1) }
      : { amount: Number(product?.salePrice || 0), sourceCurrency: baseCurrency, sourceExchangeRate: 1 };
  };
  const [importAddedCategories, setImportAddedCategories] = useState<any[]>([]);
  const importCategoryOptions = useMemo(() => {
    const unique = new Map<string, any>();
    [...categories, ...importAddedCategories].forEach((category: any) => unique.set(category.id || category.name, category));
    return Array.from(unique.values());
  }, [categories, importAddedCategories]);
  const importWarehouseOptions = useMemo(() => {
    const unique = new Map<string, any>();
    // La carga de inventario solo acepta bodegas de sucursal activas. En
    // algunos momentos el listado general todavía puede estar vacío mientras
    // llega la consulta; usamos las opciones ya resueltas para productos como
    // respaldo, pero no inventamos nombres que el backend no pueda resolver.
    const source = warehouses.length > 0 ? warehouses : productWarehouseOptions;
    source
      .filter((warehouse: any) => warehouse?.isActive !== false && (!warehouse?.scopeType || warehouse.scopeType === 'BRANCH'))
      .forEach((warehouse: any) => unique.set(warehouse.id || warehouse.name, warehouse));
    return Array.from(unique.values());
  }, [warehouses, productWarehouseOptions]);
  const importCategoryByName = useMemo(() => new Map(
    importCategoryOptions.map((category: any) => [String(category.name || '').trim().toLowerCase(), category]),
  ), [importCategoryOptions]);
  const importWarehouseByName = useMemo(() => new Map(
    importWarehouseOptions.map((warehouse: any) => [String(warehouse.name || '').trim().toLowerCase(), warehouse]),
  ), [importWarehouseOptions]);
  const importCategoryNames = useMemo(() => new Set(
    importCategoryOptions.map((category: any) => String(category.name || '').trim().toLowerCase()),
  ), [importCategoryOptions]);
  const importWarehouseNames = useMemo(() => new Set(
    importWarehouseOptions.map((warehouse: any) => String(warehouse.name || '').trim().toLowerCase()),
  ), [importWarehouseOptions]);
  const displayWarehouseOptions = productWarehouseOptions.length > 0 ? productWarehouseOptions : warehouses;
  const warehouseNamesForProduct = useCallback((product: any) => {
    const names = new Set<string>();
    const productWarehouses = [
      ...(Array.isArray(product?.stockLevels) ? product.stockLevels : []),
      ...(Array.isArray(product?.warehouseCatalogs) ? product.warehouseCatalogs : []),
    ];
    for (const item of productWarehouses) {
      const warehouseId = item?.warehouseId || item?.warehouse?.id;
      if (!warehouseId || (selectedBranchId && !branchWarehouseIdSet.has(warehouseId))) continue;
      const warehouseName = item?.warehouse?.name || displayWarehouseOptions.find((warehouse: any) => warehouse.id === warehouseId)?.name;
      if (warehouseName) names.add(warehouseName);
    }
    return Array.from(names);
  }, [branchWarehouseIdSet, displayWarehouseOptions, selectedBranchId]);
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilters, setCategoryFilters] = useState<string[]>([]);
  const [warehouseFilters, setWarehouseFilters] = useState<string[]>([]);
  const [showAllWarehouseProducts, setShowAllWarehouseProducts] = useState(true);
  // Almacenes vinculados a alguna sucursal (todas las sucursales): se usa para
  // ocultar los productos de almacenes sin vínculo cuando el check está inactivo.
  const linkedWarehouseIds = useMemo(() => {
    const ids = new Set<string>();
    for (const branch of branches || []) {
      if (branch.warehouseId) ids.add(branch.warehouseId);
      for (const w of branch.warehouses || []) ids.add(w.id);
    }
    return ids;
  }, [branches]);
  const [expiryRows, setExpiryRows] = useState<any[]>([]);
  const [expiryLoading, setExpiryLoading] = useState(false);
  const [highlightedProductId, setHighlightedProductId] = useState<string | null>(null);
  const [availabilityFilter, setAvailabilityFilter] = useState<'all' | 'available' | 'unavailable'>('all');
  const [warehouseDetail, setWarehouseDetail] = useState<any | null>(null);
  const [branchDetail, setBranchDetail] = useState<any | null>(null);
  const [localProductStatusFilter, setLocalProductStatusFilter] = useState<ProductStatusFilter>('ALL');
  const effectiveProductStatusFilter = controlledProductStatusFilter ?? localProductStatusFilter;
  const catalogOptions = useProductCatalogOptions();
  const [catalogOptionsOpen, setCatalogOptionsOpen] = useState(false);
  const canEditCatalogOptions = canPerform('INVENTORY_CONFIG', 'edit');
  const [localClassFilter, setLocalClassFilter] = useState('');
  const effectiveClassFilter = localClassFilter;
  const [localUnitFilter, setLocalUnitFilter] = useState('');
  const effectiveUnitFilter = controlledUnitFilter ?? localUnitFilter;
  const [localBrandFilter, setLocalBrandFilter] = useState('');
  const effectiveBrandFilter = controlledBrandFilter ?? localBrandFilter;
  const [localTaxRateFilter, setLocalTaxRateFilter] = useState('');
  const effectiveTaxRateFilter = controlledTaxRateFilter ?? localTaxRateFilter;
  useEffect(() => {
    onSummaryFiltersChange?.({
      unit: effectiveUnitFilter,
      productClass: effectiveClassFilter,
      taxRate: effectiveTaxRateFilter,
      availability: availabilityFilter,
      showAllWarehouseProducts,
    });
  }, [availabilityFilter, effectiveClassFilter, effectiveTaxRateFilter, effectiveUnitFilter, onSummaryFiltersChange, showAllWarehouseProducts]);
  const [localStockStatusFilter, setLocalStockStatusFilter] = useState('');
  const effectiveStockStatusFilter = controlledStockStatusFilter ?? localStockStatusFilter;
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low' | 'out' | 'expiring'>(initialStockFilter || (effectiveStockStatusFilter as any) || 'all');
  useEffect(() => {
    if (controlledStockStatusFilter !== undefined && controlledStockStatusFilter !== '') {
      setStockFilter((controlledStockStatusFilter || 'all') as any);
    }
  }, [controlledStockStatusFilter]);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [initialImportIntroOpen, setInitialImportIntroOpen] = useState(false);
  const [importData, setImportData] = useState<any[]>([]);
  const [advancedImportCatalog, setAdvancedImportCatalog] = useState<VariantImportCatalog | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [importBatchId, setImportBatchId] = useState<string | null>(null);
  const [imageArchiveFileName, setImageArchiveFileName] = useState('');
  const [imageArchiveEntries, setImageArchiveEntries] = useState<Map<string, File>>(new Map());
  const [importProcessing, setImportProcessing] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [previewMounting, setPreviewMounting] = useState(false);
  const [importing, setImporting] = useState(false);
  const importValidationTimerRef = useRef<number | null>(null);
  const importValidationAffectedCodesRef = useRef<Set<string>>(new Set());
  const previewMountTimerRef = useRef<number | null>(null);
  const previewFinishTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageArchiveInputRef = useRef<HTMLInputElement>(null);
  const [bulkImageModalOpen, setBulkImageModalOpen] = useState(false);
  const [bulkImageFileName, setBulkImageFileName] = useState('');
  const [bulkImageEntries, setBulkImageEntries] = useState<Map<string, File>>(new Map());
  const [bulkImageProducts, setBulkImageProducts] = useState<any[]>([]);
  const [bulkImageMissingSkus, setBulkImageMissingSkus] = useState<string[]>([]);
  const [bulkImageProcessing, setBulkImageProcessing] = useState(false);
  const [bulkImageUploading, setBulkImageUploading] = useState(false);
  const [bulkImageProgress, setBulkImageProgress] = useState(0);
  const [bulkImageResults, setBulkImageResults] = useState<{ updated: number; failed: string[] } | null>(null);
  const bulkImageInputRef = useRef<HTMLInputElement>(null);
  const [editingRows, setEditingRows] = useState<Map<string, EditingProduct>>(new Map());
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
  const [pendingStatusChange, setPendingStatusChange] = useState<any | null>(null);
  const [statusChanging, setStatusChanging] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [productDetail, setProductDetail] = useState<any | null>(null);
  const openProductDetail = (product: any) => startOpening(product.id, () => setProductDetail(product));
  const [expandedProductImage, setExpandedProductImage] = useState<{ src: string; alt: string } | null>(null);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryDescription, setNewCategoryDescription] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [pendingCategoryRowIndex, setPendingCategoryRowIndex] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedProductMap, setSelectedProductMap] = useState<Map<string, any>>(new Map());
  const [productExportDialogOpen, setProductExportDialogOpen] = useState(false);
  const [productExportScope, setProductExportScope] = useState<'page' | 'custom' | 'all'>('page');
  const [productExportAmount, setProductExportAmount] = useState(String(pagination?.pageSize || 50));
  const [productExportSortOrder, setProductExportSortOrder] = useState<'asc' | 'desc'>('asc');
  const [isProductExporting, setIsProductExporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResults, setImportResults] = useState<{ success: number; skipped: number; failed: number; errors: string[]; warnings?: string[] } | null>(null);
  const [initialImportCompleted, setInitialImportCompleted] = useState(false);
  const [importCurrency, setImportCurrency] = useState(baseCurrency === 'USD' ? 'USD' : 'NIO');
  const [importExchangeRate, setImportExchangeRate] = useState<number>(Number(exchangeRate || 1));
  const [initialImportConfirmOpen, setInitialImportConfirmOpen] = useState(false);
  const [initialImportConfirmText, setInitialImportConfirmText] = useState('');
  const [initialImportReimportMode, setInitialImportReimportMode] = useState<InitialImportReimportMode>('REJECT');
  const [similarImportGroups, setSimilarImportGroups] = useState<SimilarProductGroup[]>([]);
  const [similarImportResolutions, setSimilarImportResolutions] = useState<Record<string, SimilarityResolution>>({});
  const [similarImportResolvingKey, setSimilarImportResolvingKey] = useState<string | null>(null);
  const [similarImportAlertMode, setSimilarImportAlertMode] = useState<SimilarityAlertMode | null>(null);
  const [similarImportAlertOpen, setSimilarImportAlertOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [modalProduct, setModalProduct] = useState<any | null>(null);
  const [servicePriceListProduct, setServicePriceListProduct] = useState<any | null>(null);
  const [variantManagerProduct, setVariantManagerProduct] = useState<any | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [labelModalOpen, setLabelModalOpen] = useState(false);
  useEffect(() => () => {
    if (importValidationTimerRef.current !== null) window.clearTimeout(importValidationTimerRef.current);
    if (previewMountTimerRef.current !== null) window.clearTimeout(previewMountTimerRef.current);
    if (previewFinishTimerRef.current !== null) window.clearTimeout(previewFinishTimerRef.current);
    if (solicitudPreparationTimerRef.current !== null) window.clearTimeout(solicitudPreparationTimerRef.current);
  }, []);
  
  const [skuErrors, setSkuErrors] = useState<Map<string, string>>(new Map());
  const debounceTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initialStockFilter) setStockFilter(initialStockFilter);
  }, [initialStockFilter]);

  useEffect(() => {
    if (initialStockFilter !== 'expiring' || isServiceView) {
      setExpiryRows([]);
      return;
    }
    let active = true;
    setExpiryLoading(true);
    inventoryService.getExpiryAlerts(30).then((response: any) => {
      if (active) setExpiryRows(Array.isArray(response?.data?.items) ? response.data.items : Array.isArray(response?.items) ? response.items : []);
    }).catch(() => {
      if (active) setExpiryRows([]);
    }).finally(() => {
      if (active) setExpiryLoading(false);
    });
    return () => { active = false; };
  }, [initialStockFilter, isServiceView]);

  useEffect(() => {
    if (!targetProductId) return;
    const target = products.find((product: any) => product.id === targetProductId);
    if (!target) return;
    setHighlightedProductId(targetProductId);
    setProductDetail(target);
    onClearTargetProduct?.();
    const timeout = window.setTimeout(() => setHighlightedProductId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [targetProductId, products, onClearTargetProduct]);

  // ─── Solicitud de compra desde inventario ─────────────────────────────────────
  const [solicitudOpen, setSolicitudOpen] = useState(false);
  const [solicitudProducts, setSolicitudProducts] = useState<Array<{
    productId: string; productName: string; code: string;
    currentStock: number; minStock: number; quantity: number;
    isVariable?: boolean;
    variants?: Array<{ id: string; name?: string; sku?: string; attributes?: Array<{ value: string }> }>;
    variantQuantities?: Record<string, number>;
  }>>([]);
  const [solicitudWarehouseId, setSolicitudWarehouseId] = useState('');
  const [solicitudJustification, setSolicitudJustification] = useState('');
  const [solicitudRequiredDate, setSolicitudRequiredDate] = useState('');
  const [solicitudSupplierOrderCode, setSolicitudSupplierOrderCode] = useState('');
  const solicitudFuelTrace = useEnabledTenantFeatures().has('SALES_FUEL_TRACE_REPORT');
  const digitalCatalogEnabled = useEnabledTenantFeatures().has('DIGITAL_CATALOG');
  const [digitalCatalogOpen, setDigitalCatalogOpen] = useState(false);
  const [solicitudPriority, setSolicitudPriority] = useState('NORMAL');
  const [solicitudCreating, setSolicitudCreating] = useState(false);
  const [solicitudRequesterMode, setSolicitudRequesterMode] = useState<'EMPLOYEE' | 'SALES_SELLER' | null>(null);
  const [solicitudEmployees, setSolicitudEmployees] = useState<any[]>([]);
  const [solicitudEmployeeId, setSolicitudEmployeeId] = useState('');
  const [solicitudSalesSellers, setSolicitudSalesSellers] = useState<Array<{ id: string; code?: string; name: string }>>([]);
  const [solicitudSalesSellerId, setSolicitudSalesSellerId] = useState('');
  const [solicitudRequesterLoading, setSolicitudRequesterLoading] = useState(false);
  const [solicitudProductSearch, setSolicitudProductSearch] = useState('');
  const [solicitudCategoryFilter, setSolicitudCategoryFilter] = useState('ALL');
  const [solicitudStockFilter, setSolicitudStockFilter] = useState<'ALL' | 'AVAILABLE' | 'LOW' | 'OUT'>('ALL');
  const [solicitudWarehouseFilter, setSolicitudWarehouseFilter] = useState('ALL');
  const [solicitudCatalogProducts, setSolicitudCatalogProducts] = useState<any[]>([]);
  const [solicitudCatalogLoading, setSolicitudCatalogLoading] = useState(false);
  const [solicitudOnlySelected, setSolicitudOnlySelected] = useState(false);
  const [solicitudPage, setSolicitudPage] = useState(1);
  const solicitudPreparationTimerRef = useRef<number | null>(null);

  // El listado ya trae los niveles necesarios para la tabla. El mapa global
  // solo se necesita para los detalles agregados o para la solicitud de compra;
  // cargarlo al entrar hacía una petición adicional y se repetía por página.
  useEffect(() => {
    if (!warehouseDetail && !branchDetail && !solicitudOpen) return;
    void refreshStockMap();
  }, [warehouseDetail, branchDetail, solicitudOpen, refreshStockMap]);

  const clearSolicitudPreparation = () => {
    if (solicitudPreparationTimerRef.current !== null) {
      window.clearTimeout(solicitudPreparationTimerRef.current);
      solicitudPreparationTimerRef.current = null;
    }
  };

  const closeSolicitud = () => {
    if (solicitudCreating) return;
    clearSolicitudPreparation();
    setSolicitudOpen(false);
  };

  const loadSolicitudRequesters = async () => {
    setSolicitudRequesterLoading(true);
    try {
      const requesterOptions = await purchaseRequestsService.getRequesterOptions();
      setSolicitudRequesterMode(requesterOptions.mode);
      if (requesterOptions.mode === 'EMPLOYEE') {
        const res = await employeesService.getAll({ page: 1, pageSize: 200 });
        const list = Array.isArray(res) ? res : ((res as any)?.data || []);
        setSolicitudEmployees(list);
        setSolicitudSalesSellers([]);
        setSolicitudSalesSellerId('');
        const linked = list.find((employee: any) => employee.userId === user?.id);
        setSolicitudEmployeeId(linked?.id || '');
      } else {
        setSolicitudEmployees([]);
        setSolicitudEmployeeId('');
        setSolicitudSalesSellers(requesterOptions.data || []);
        setSolicitudSalesSellerId('');
      }
    } catch (error: any) {
      const hrEnabled = Array.isArray(user?.enabledModules)
        && user.enabledModules.some((module: string) => isEnterpriseModuleInFamily(module, 'HR'));
      setSolicitudRequesterMode(hrEnabled ? 'EMPLOYEE' : 'SALES_SELLER');
      setSolicitudSalesSellers([]);
      setSolicitudSalesSellerId('');
      if (hrEnabled) {
        try {
          const res = await employeesService.getAll({ page: 1, pageSize: 200 });
          const list = Array.isArray(res) ? res : ((res as any)?.data || []);
          setSolicitudEmployees(list);
          const linked = list.find((employee: any) => employee.userId === user?.id);
          setSolicitudEmployeeId(linked?.id || '');
        } catch {
          setSolicitudEmployees([]);
          setSolicitudEmployeeId('');
        }
      } else {
        setSolicitudEmployees([]);
        setSolicitudEmployeeId('');
      }
      toast.error(error?.message || 'No se pudo cargar el catálogo de solicitantes.');
    } finally {
      setSolicitudRequesterLoading(false);
    }
  };

  useEffect(() => {
    if (!solicitudOpen) return;

    const controller = new AbortController();
    setSolicitudCatalogLoading(true);
    const timer = window.setTimeout(async () => {
      if (controller.signal.aborted) return;

      // El resumen de inventario ya trae el catálogo completo con sus niveles
      // por bodega. Prepararlo después del primer paint deja que el modal abra
      // de inmediato y muestre feedback mientras se procesa la lista.
      const summaryCatalog = (summaryProducts || []).filter((product: any) =>
        String(product.itemType || product.type || 'PRODUCT').toUpperCase() === 'PRODUCT',
      );
      if (summaryProductsLoaded) {
        startTransition(() => {
          setSolicitudCatalogProducts(summaryCatalog);
          setSolicitudCatalogLoading(false);
        });
        return;
      }

      try {
        const response = await inventoryService.getProducts({
          type: 'PRODUCT',
          page: 1,
          pageSize: 200,
          search: solicitudProductSearch.trim() || undefined,
          includeInactive: false,
        }, controller.signal);
        if (controller.signal.aborted) return;
        const list = Array.isArray(response) ? response : ((response as any)?.data || []);
        setSolicitudCatalogProducts(list.filter((product: any) =>
          String(product.itemType || product.type || 'PRODUCT').toUpperCase() === 'PRODUCT',
        ));
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Error loading products for purchase request:', error);
        setSolicitudCatalogProducts(products.filter((product: any) =>
          String(product.itemType || product.type || 'PRODUCT').toUpperCase() === 'PRODUCT',
        ));
      } finally {
        if (!controller.signal.aborted) setSolicitudCatalogLoading(false);
      }
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [products, summaryProducts, summaryProductsLoaded, solicitudOpen]);

  const getSolicitudProductSnapshot = (product: any, warehouseIdOverride?: string) => {
    // El stock de una solicitud siempre es el de una bodega concreta. El
    // filtro de bodega tiene prioridad y, si no se usa, se toma la bodega
    // destino de la solicitud. Nunca se cae al stock global del producto.
    const selectedWarehouseId = warehouseIdOverride || (solicitudWarehouseFilter !== 'ALL'
      ? solicitudWarehouseFilter
      : solicitudWarehouseId);
    const stockLevels = Array.isArray(product?.stockLevels) ? product.stockLevels : [];
    const levels = stockLevels.length > 0
      ? stockLevels
      : (Array.isArray(product?.allocations) ? product.allocations : []);
    const matchingLevels = selectedWarehouseId
      ? levels.filter((level: any) => String(level?.warehouseId || level?.warehouse?.id || '') === selectedWarehouseId)
      : levels;
    const perWarehouse = stockByProduct[product?.id] || {};
    if (!selectedWarehouseId) return { currentStock: null, minStock: null };
    const currentStock = selectedWarehouseId
      ? (matchingLevels.length > 0
        ? matchingLevels.reduce((sum: number, level: any) => sum + Number(level?.quantity || 0), 0)
        : Number(perWarehouse[selectedWarehouseId] || 0))
      : 0;
    const minStock = matchingLevels.length > 0
      ? Math.max(...matchingLevels.map((level: any) => Number(level?.minStock ?? product?.minStock ?? 0)))
      : 0;
    return { currentStock, minStock };
  };

  const getSolicitudVariantSnapshot = (product: any, variant: any, warehouseIdOverride?: string) => {
    const selectedWarehouseId = warehouseIdOverride || (solicitudWarehouseFilter !== 'ALL'
      ? solicitudWarehouseFilter
      : solicitudWarehouseId);
    const levels = (Array.isArray(product?.stockLevels) ? product.stockLevels : [])
      .filter((level: any) => String(level?.variantId || '') === String(variant?.id || ''));
    const matchingLevels = selectedWarehouseId
      ? levels.filter((level: any) => String(level?.warehouseId || level?.warehouse?.id || '') === selectedWarehouseId)
      : levels;
    if (!selectedWarehouseId) return { currentStock: null, minStock: null };
    return {
      currentStock: matchingLevels.reduce((sum: number, level: any) => sum + Number(level?.quantity || 0), 0),
      minStock: matchingLevels.length > 0
        ? Math.max(...matchingLevels.map((level: any) => Number(level?.minStock || 0)))
        : 0,
    };
  };

  const filteredSolicitudProducts = useMemo(() => {
    const search = normalizeImportHeader(solicitudProductSearch);
    const selectedProductIds = new Set(solicitudProducts.map((item) => String(item.productId)));
    return solicitudCatalogProducts.filter((product: any) => {
      const isSelected = selectedProductIds.has(String(product?.id));
      // Cuando la solicitud nació desde una selección de la tabla, el modal
      // muestra esos registros al abrirse; una búsqueda explícita habilita
      // resultados adicionales para agregarlos. Sin selección de tabla se
      // conserva el catálogo visible como antes.
      if (solicitudOnlySelected && !search && !isSelected) return false;
      const categoryId = String(product?.categoryId || product?.category?.id || '');
      const categoryName = String(product?.category?.name || product?.categoryName || '');
      const productWarehouseIds = [
        ...(Array.isArray(product?.warehouseCatalogs) ? product.warehouseCatalogs.map((entry: any) => entry.warehouseId || entry.warehouse?.id) : []),
        ...(Array.isArray(product?.stockLevels) ? product.stockLevels.map((entry: any) => entry.warehouseId || entry.warehouse?.id) : []),
        ...(Array.isArray(product?.allocations) ? product.allocations.map((entry: any) => entry.warehouseId || entry.warehouse?.id) : []),
      ].filter(Boolean).map(String);
      const snapshot = getSolicitudProductSnapshot(product);
      const threshold = snapshot.minStock > 0 ? snapshot.minStock : 2;
      const matchesSearch = !search
        || normalizeImportHeader(product?.name).includes(search)
        || normalizeImportHeader(product?.code).includes(search)
        || normalizeImportHeader(categoryName).includes(search)
        || (Array.isArray(product?.variants) && product.variants.some((variant: any) => normalizeImportHeader(variant?.sku).includes(search)));
      const matchesCategory = solicitudCategoryFilter === 'ALL' || categoryId === solicitudCategoryFilter;
      const matchesWarehouse = solicitudWarehouseFilter === 'ALL'
        || productWarehouseIds.length === 0
        || productWarehouseIds.includes(solicitudWarehouseFilter);
      const matchesStock = solicitudStockFilter === 'ALL'
        || (snapshot.currentStock !== null && (
          (solicitudStockFilter === 'OUT' && snapshot.currentStock <= 0)
          || (solicitudStockFilter === 'LOW' && snapshot.currentStock > 0 && snapshot.currentStock <= threshold)
          || (solicitudStockFilter === 'AVAILABLE' && snapshot.currentStock > 0 && snapshot.currentStock > threshold)
        ));
      return matchesSearch && matchesCategory && matchesWarehouse && matchesStock;
    });
  }, [solicitudCatalogProducts, solicitudProductSearch, solicitudCategoryFilter, solicitudStockFilter, solicitudWarehouseFilter, solicitudProducts, solicitudOnlySelected, stockByProduct, stockWarehouseIdSet]);

  const solicitudPageCount = Math.max(1, Math.ceil(filteredSolicitudProducts.length / SOLICITUD_PAGE_SIZE));
  const safeSolicitudPage = Math.min(solicitudPage, solicitudPageCount);
  const visibleSolicitudProducts = useMemo(() => {
    const start = (safeSolicitudPage - 1) * SOLICITUD_PAGE_SIZE;
    return filteredSolicitudProducts.slice(start, start + SOLICITUD_PAGE_SIZE);
  }, [filteredSolicitudProducts, safeSolicitudPage]);

  useEffect(() => {
    if (solicitudPage !== safeSolicitudPage) setSolicitudPage(safeSolicitudPage);
  }, [safeSolicitudPage, solicitudPage]);

  useEffect(() => {
    setSolicitudPage(1);
  }, [solicitudProductSearch, solicitudCategoryFilter, solicitudStockFilter, solicitudWarehouseFilter, solicitudOnlySelected]);

  const solicitudCategories = useMemo(() => {
    const categoriesById = new Map<string, string>();
    solicitudCatalogProducts.forEach((product: any) => {
      const id = String(product?.categoryId || product?.category?.id || '');
      const name = String(product?.category?.name || product?.categoryName || '').trim();
      if (id && name) categoriesById.set(id, name);
    });
    return [...categoriesById.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [solicitudCatalogProducts]);

  const buildSolicitudItems = (list: any[]) => list.map((p: any) => {
    const { currentStock, minStock } = getSolicitudProductSnapshot(p);
    const variants = Array.isArray(p.variants) ? p.variants : [];
    const isVariable = Boolean(p.isVariable || variants.length > 1) && variants.length > 0;
    return {
      productId: p.id,
      productName: p.name,
      code: p.code ?? '',
      currentStock: Number(currentStock ?? 0),
      minStock: Number(minStock ?? 0),
      quantity: isVariable ? 0 : 1,
      isVariable,
      variants,
      variantQuantities: isVariable
        ? Object.fromEntries(variants.map((variant: any) => [variant.id, 0]))
        : undefined,
    };
  });

  const openLowStockSolicitud = () => {
    if (!canCreatePurchaseRequest) return;
    clearSolicitudPreparation();
    void loadSolicitudRequesters();
    setSolicitudWarehouseId('');
    setSolicitudOnlySelected(false);
    setSolicitudWarehouseFilter('ALL');
    setSolicitudPage(1);
    setSolicitudCatalogLoading(true);
    // La bodega destino todavía no está seleccionada; las cantidades y el
    // stock se recalculan al elegirla y antes de enviar la solicitud.
    setSolicitudProducts([]);
    setSolicitudJustification('');
    setSolicitudRequiredDate('');
    setSolicitudPriority('NORMAL');
    setSolicitudProductSearch('');
    setSolicitudCategoryFilter('ALL');
    setSolicitudStockFilter('ALL');
    setSolicitudOpen(true);
    solicitudPreparationTimerRef.current = window.setTimeout(async () => {
      solicitudPreparationTimerRef.current = null;
      try {
        const catalog = summaryProductsLoaded ? (summaryProducts || []) : await onLoadFullCatalog?.();
        if (!summaryProductsLoaded && !onLoadFullCatalog) throw new Error('No está disponible la carga completa del catálogo.');
        const lowStock = (catalog || []).filter((p: any) => {
          if (String(p.itemType || p.type || 'PRODUCT').toUpperCase() !== 'PRODUCT') return false;
          const stockLevels = Array.isArray(p?.stockLevels) ? p.stockLevels : [];
          const levels = stockLevels.length > 0 ? stockLevels : (Array.isArray(p?.allocations) ? p.allocations : []);
          return levels.some((level: any) => {
            const quantity = Number(level?.quantity || 0);
            const minimum = Number(level?.minStock || 0);
            return quantity <= (minimum > 0 ? minimum : 2);
          });
        });
        startTransition(() => setSolicitudProducts(buildSolicitudItems(lowStock)));
      } catch (error: any) {
        setSolicitudProducts([]);
        toast.error(error?.response?.data?.message || error?.message || 'No se pudo cargar el catálogo completo para buscar productos con stock bajo.');
      } finally {
        setSolicitudCatalogLoading(false);
      }
    }, 0);
  };

  const openSelectedSolicitud = () => {
    if (!canCreatePurchaseRequest) return;
    if (selectedIds.size === 0) { toast.error('Selecciona al menos un producto'); return; }
    void loadSolicitudRequesters();
    // La selección puede contener productos de distintas páginas. El listado
    // `products` solo representa la página actual, por lo que reconstruimos
    // la selección desde el catálogo completo y priorizamos el registro que
    // conserve sus variantes.
    const catalogById = new Map<string, any>();
    selectedProductMap.forEach((product, productId) => catalogById.set(String(productId), product));
    [...products, ...(summaryProducts || []), ...solicitudCatalogProducts].forEach((product: any) => {
      const productId = String(product?.id || '').trim();
      if (!productId) return;
      const current = catalogById.get(productId);
      catalogById.set(productId, {
        ...current,
        ...product,
        variants: Array.isArray(product?.variants) && product.variants.length > 0
          ? product.variants
          : current?.variants,
      });
    });
    const selected = Array.from(selectedIds)
      .map((productId) => catalogById.get(String(productId)))
      .filter(Boolean);
    if (selected.length !== selectedIds.size) {
      toast.info('Algunos productos seleccionados no aparecen en la lista de inventario cargada, por eso no es posible incluirlos. Actualiza el inventario y vuelve a seleccionar los productos disponibles.');
      return;
    }
    setSolicitudWarehouseId('');
    setSolicitudOnlySelected(true);
    setSolicitudWarehouseFilter('ALL');
    setSolicitudPage(1);
    setSolicitudCatalogLoading(true);
    setSolicitudProducts(buildSolicitudItems(selected));
    setSolicitudJustification('');
    setSolicitudRequiredDate('');
    setSolicitudPriority('NORMAL');
    setSolicitudProductSearch('');
    setSolicitudCategoryFilter('ALL');
    setSolicitudStockFilter('ALL');
    setSolicitudOpen(true);
  };

  const updateSolicitudQuantity = (productId: string, quantity: number) => {
    setSolicitudProducts(prev => prev.map(item => item.productId === productId
      ? item.isVariable
        ? item
        : { ...item, quantity: Math.max(1, Number.isFinite(quantity) ? quantity : 1) }
      : item));
  };

  const updateSolicitudVariantQuantity = (productId: string, variantId: string, quantity: number) => {
    setSolicitudProducts((prev) => prev.map((item) => {
      if (item.productId !== productId) return item;
      const nextQuantity = quantity === 0 ? 0 : Math.max(0, Number.isFinite(quantity) ? quantity : 0);
      const nextAllocated = (item.variants || []).reduce(
        (sum, variant) => sum + (variant.id === variantId ? nextQuantity : Number(item.variantQuantities?.[variant.id] || 0)),
        0,
      );
      return {
        ...item,
        // En productos variables la cantidad del padre es solo el total
        // derivado de las cantidades capturadas por SKU variante.
        quantity: nextAllocated,
        variantQuantities: { ...(item.variantQuantities || {}), [variantId]: nextQuantity },
      };
    }));
  };

  const variantLabel = (variant: { name?: string; sku?: string; attributes?: Array<{ value: string }> }) =>
    variant.name || variant.attributes?.map((attribute) => attribute.value).join(' / ') || variant.sku || 'Variante';

  const getSolicitudVariantAllocation = (item: typeof solicitudProducts[number]) => {
    const allocated = item.variants?.reduce(
      (sum, variant) => sum + Number(item.variantQuantities?.[variant.id] || 0),
      0,
    ) || 0;
    return {
      allocated,
      exceeds: false,
      complete: !item.isVariable || allocated > 0,
    };
  };

  const toggleSolicitudProduct = (product: any) => {
    const item = buildSolicitudItems([product])[0];
    if (!item) return;
    setSolicitudProducts(prev => prev.some(existing => existing.productId === item.productId)
      ? prev.filter(existing => existing.productId !== item.productId)
      : [...prev, item]);
  };

  const removeSolicitudProduct = (productId: string) => {
    setSolicitudProducts((previous) => previous.filter((item) => item.productId !== productId));
  };

  const handleCreateSolicitud = async () => {
    if (!canCreatePurchaseRequest) return;
    if (solicitudProducts.length === 0) { toast.error('No hay productos en la solicitud'); return; }
    if (!solicitudWarehouseId) { toast.error('Selecciona una bodega'); return; }
    setSolicitudCreating(true);
    let actionToken: string | null = null;
    try {
      if (solicitudRequesterMode === 'EMPLOYEE' && !solicitudEmployeeId) {
        setSolicitudCreating(false);
        toast.error('Selecciona el empleado solicitante');
        return;
      }
      const invalidAllocation = solicitudProducts.find((item) => !getSolicitudVariantAllocation(item).complete);
      if (invalidAllocation) {
        const allocation = getSolicitudVariantAllocation(invalidAllocation);
        toast.error(`${invalidAllocation.productName}: solicita al menos una unidad indicando el SKU de la variante.`);
        setSolicitudCreating(false);
        return;
      }
      const catalog = summaryProductsLoaded ? (summaryProducts || []) : solicitudCatalogProducts;
      const items = solicitudProducts.flatMap(item => {
        const product = catalog.find((candidate: any) => String(candidate.id) === String(item.productId));
        const snapshot = product
          ? getSolicitudProductSnapshot(product, solicitudWarehouseId)
          : { currentStock: item.currentStock, minStock: item.minStock };
        if (item.isVariable && item.variants?.length) {
          const allocated = item.variants.map((variant) => ({
            variant,
            quantity: Number(item.variantQuantities?.[variant.id] || 0),
          }));
          return allocated
            .filter((entry) => entry.quantity > 0)
            .map(({ variant, quantity }) => {
              const variantSnapshot = product
                ? getSolicitudVariantSnapshot(product, variant, solicitudWarehouseId)
                : { currentStock: 0, minStock: 0 };
              return {
              productId: item.productId,
              variantId: variant.id,
              code: variant.sku || item.code || undefined,
              description: `${item.productName} · ${variantLabel(variant)}${variant.sku ? ` · ${variant.sku}` : ''}`,
              quantity,
              warehouseId: solicitudWarehouseId,
              currentStock: Number(variantSnapshot.currentStock ?? 0),
              minStock: Number(variantSnapshot.minStock ?? 0),
              };
            });
        }
        return [{
          productId: item.productId,
          code: item.code || undefined,
          description: item.productName,
          quantity: item.quantity,
          warehouseId: solicitudWarehouseId,
          currentStock: Number(snapshot.currentStock ?? 0),
          minStock: Number(snapshot.minStock ?? 0),
        }];
      });
      actionToken = beginNotificationAction();
      await purchaseRequestsService.create({
        status: 'PENDING_APPROVAL',
        priority: normalizePurchasePriority(solicitudPriority),
        justification: solicitudJustification || 'Solicitud generada desde inventario',
        ...(solicitudFuelTrace && solicitudSupplierOrderCode.trim() ? { supplierOrderCode: solicitudSupplierOrderCode.trim() } : {}),
        warehouseId: solicitudWarehouseId,
        requiredDate: solicitudRequiredDate || undefined,
        requestedById: solicitudRequesterMode === 'EMPLOYEE' ? solicitudEmployeeId : undefined,
        requestedBySalesSellerId: solicitudRequesterMode === 'SALES_SELLER' ? solicitudSalesSellerId || undefined : undefined,
        userId: user?.id,
        items,
      } as any);
      toast.success(`Solicitud creada con ${items.length} producto(s). Revisa Compras > Solicitudes.`);
      completeNotificationAction(actionToken);
      setSolicitudOpen(false);
      setSolicitudSupplierOrderCode('');
      clearSelectedProducts();
      onRefresh();
    } catch (e: any) {
      toast.error(e?.message || 'Error al crear solicitud');
      failNotificationAction(actionToken);
    } finally {
      setSolicitudCreating(false);
    }
  };

  const validateSkuDebounced = (productId: string, code: string, isNew: boolean) => {
    if (debounceTimeoutRef.current) clearTimeout(debounceTimeoutRef.current);
    debounceTimeoutRef.current = setTimeout(async () => {
      try {
        const response = await inventoryService.checkProductCode(code, isNew ? undefined : productId);
        const exists = response?.exists;
        setSkuErrors(prev => {
          const next = new Map(prev);
          if (exists) next.set(productId, 'Código duplicado');
          else next.delete(productId);
          return next;
        });
      } catch (e: any) {
        console.error('Error validating SKU', e);
      }
    }, 1000);
  };

  const newRowRef = useRef<HTMLInputElement>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  useEffect(() => {
    if (isServiceView) return;
    const controller = new AbortController();
    inventoryService.getInitialImportStatus(controller.signal).then((status) => {
      setInitialImportCompleted(Boolean(status.completed));
    }).catch(() => undefined);
    return () => controller.abort();
  }, [isServiceView, products.length]);

  // Reset page when filters change; keep selection so users can pick items and search freely
  useEffect(() => {
    setPage(1);
    pagination?.onPageChange(1);
  }, [searchTerm, warehouseFilters, stockFilter, availabilityFilter, effectiveProductStatusFilter, effectiveUnitFilter, effectiveBrandFilter, effectiveTaxRateFilter, effectiveStockStatusFilter, showAllWarehouseProducts, catalogItemType]);

  // La celda Stock muestra únicamente las existencias locales de la sucursal;
  // los almacenes corporativos pueden aparecer en la distribución, pero no se
  // mezclan en este total operativo.
  const getProductStock = (product: any) => {
    const levels = Array.isArray(product.stockLevels) ? product.stockLevels : [];
    if (levels.length > 0 && stockWarehouseIdSet.size > 0) {
      return levels
        .filter((l: any) => stockWarehouseIdSet.has(l.warehouseId || l.warehouse?.id))
        .reduce((sum: number, l: any) => sum + Number(l.quantity || 0), 0);
    }
    const perWarehouse = stockByProduct[product?.id];
    if (perWarehouse) {
      if (stockWarehouseIdSet.size > 0) {
        let total = 0;
        for (const warehouseId of stockWarehouseIdSet) total += perWarehouse[warehouseId] || 0;
        return total;
      }
      return Object.values(perWarehouse).reduce((sum, quantity) => sum + quantity, 0);
    }
    if (levels.length > 0) {
      return Number(product.stock ?? levels.reduce((sum: number, l: any) => sum + Number(l.quantity || 0), 0));
    }
    return Number(product.stock || 0);
  };

  const getProductStockMinimum = (product: any) => {
    const allLevels = Array.isArray(product.stockLevels) ? product.stockLevels : [];
    const levels = stockWarehouseIdSet.size > 0
      ? allLevels.filter((level: any) => stockWarehouseIdSet.has(level.warehouseId || level.warehouse?.id))
      : allLevels;
    const levelMinimums = levels.map((level: any) => Number(level.minStock || 0)).filter((value: number) => value > 0);
    if (levelMinimums.length > 0) return Math.max(...levelMinimums);
    const productMinimum = Number(product.minStock ?? product.details?.minStock ?? 0);
    return productMinimum > 0 ? productMinimum : 10;
  };

  const getProductInventoryValuation = (product: any) => resolveInventoryValuation(product, stockWarehouseIdSet);

  const colFilters = useColumnFilters();
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  useEffect(() => {
    if (!hasColumnValueFilters || summaryProductsLoaded || summaryLoading || !onLoadFullCatalog) return;
    void onLoadFullCatalog().catch((error: any) => {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo cargar el catálogo completo para aplicar los filtros de columna.');
    });
  }, [hasColumnValueFilters, onLoadFullCatalog, summaryLoading, summaryProductsLoaded]);
  const filterGetters = {
    code: (p: any) => p.code || '',
    name: (p: any) => {
      const sort = colFilters.state.name?.sort;
      return sort === 'desc' ? (p.createdAt || p.createdDate || p.created_on ? new Date(p.createdAt || p.createdDate || p.created_on).getTime() : 0) : p.name || '';
    },
    category: (p: any) => p.category?.name || 'Sin categoría',
    brand: (p: any) => String(p.brand || p.details?.brand || '').trim().toLowerCase(),
    stock: (p: any) => getProductStock(p),
  };
  const matchesProductFilters = (p: any) => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const normalizedBrandFilter = effectiveBrandFilter.trim().toLowerCase();
    const productBrand = String(p.brand || p.details?.brand || '').trim();
    const matchesVariantSku = Array.isArray(p.variants) && p.variants.some((variant: any) =>
      String(variant?.sku || '').toLowerCase().includes(normalizedSearch),
    );
    const matchesSearch = !normalizedSearch ||
      p.name?.toLowerCase().includes(normalizedSearch) ||
      p.code?.toLowerCase().includes(normalizedSearch) ||
      productBrand.toLowerCase().includes(normalizedSearch) ||
      p.category?.name?.toLowerCase().includes(normalizedSearch) ||
      matchesVariantSku;
    const productCategoryId = String(p.categoryId || p.category?.id || '');
    const matchesCategory = categoryFilters.length === 0 || categoryFilters.includes(productCategoryId);
    const productWarehouseIds = [
      ...(Array.isArray(p.warehouseCatalogs) ? p.warehouseCatalogs.map((catalog: any) => catalog.warehouseId || catalog.warehouse?.id) : []),
      ...(Array.isArray(p.stockLevels) ? p.stockLevels.map((level: any) => level.warehouseId || level.warehouse?.id) : []),
      ...(Array.isArray(p.allocations) ? p.allocations.map((allocation: any) => allocation.warehouseId || allocation.warehouse?.id) : []),
    ].filter(Boolean);
    const matchesWarehouse = warehouseFilters.length === 0
      || warehouseFilters.some((warehouseId) => productWarehouseIds.includes(warehouseId));
    // Con el filtro de sucursal en "Todas las sucursales", el check controla si
    // también se muestran los productos de almacenes que no están vinculados a
    // ninguna sucursal. Los productos sin almacén asignado siempre se muestran.
    const matchesLinkedScope = selectedBranchId || showAllWarehouseProducts
      || productWarehouseIds.length === 0
      || productWarehouseIds.some((warehouseId) => linkedWarehouseIds.has(warehouseId));
    const pType = String(p.itemType || p.type || 'PRODUCT').toUpperCase();
    const matchesType = pType === catalogItemType;
    const stock = getProductStock(p);
    const stockThreshold = getProductStockMinimum(p);
    const matchesKpiStock = stockFilter === 'all' || stockFilter === 'expiring'
      || (stockFilter === 'available' && pType === 'PRODUCT' && stock > stockThreshold)
      || (stockFilter === 'available' && pType === 'PRODUCT' && stockThreshold <= 0 && stock > 0)
      || (stockFilter === 'low' && pType === 'PRODUCT' && stock > 0 && stock <= stockThreshold)
      || (stockFilter === 'out' && pType === 'PRODUCT' && stock <= 0);
    const matchesStockStatus = !effectiveStockStatusFilter
      || (effectiveStockStatusFilter === 'available' && pType === 'PRODUCT' && stock > 0)
      || (effectiveStockStatusFilter === 'low' && pType === 'PRODUCT' && stock > 0 && stock <= stockThreshold)
      || (effectiveStockStatusFilter === 'out' && pType === 'PRODUCT' && stock <= 0);
    const matchesStock = Boolean(pagination) || (matchesKpiStock && matchesStockStatus);
    const matchesStatus = isServiceView || effectiveProductStatusFilter === 'ALL'
      || (effectiveProductStatusFilter === 'ACTIVE' && p.isActive !== false)
      || (effectiveProductStatusFilter === 'INACTIVE' && p.isActive === false);
    const matchesAvailability = pType !== 'SERVICE' || availabilityFilter === 'all'
      || (availabilityFilter === 'available' && p.isActive !== false)
      || (availabilityFilter === 'unavailable' && p.isActive === false);
    const matchesUnit = !effectiveUnitFilter || (p.unit || p.details?.unit || '') === effectiveUnitFilter;
    const matchesClass = !effectiveClassFilter || (p.productClass || p.details?.productClass || '') === effectiveClassFilter;
    const matchesBrand = !normalizedBrandFilter || productBrand.toLowerCase() === normalizedBrandFilter;
    const matchesTaxRate = !effectiveTaxRateFilter || String(p.taxRate ?? '') === effectiveTaxRateFilter;
    return matchesSearch && matchesCategory && matchesWarehouse && matchesLinkedScope && matchesType && matchesStock && matchesStatus && matchesAvailability && matchesUnit && matchesClass && matchesBrand && matchesTaxRate;
  };
  const matchesSummaryProductFilters = (p: any) => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const normalizedBrandFilter = effectiveBrandFilter.trim().toLowerCase();
    const productBrand = String(p.brand || p.details?.brand || '').trim();
    const matchesVariantSku = Array.isArray(p.variants) && p.variants.some((variant: any) =>
      String(variant?.sku || '').toLowerCase().includes(normalizedSearch),
    );
    const matchesSearch = !normalizedSearch ||
      p.name?.toLowerCase().includes(normalizedSearch) ||
      p.code?.toLowerCase().includes(normalizedSearch) ||
      productBrand.toLowerCase().includes(normalizedSearch) ||
      p.category?.name?.toLowerCase().includes(normalizedSearch) ||
      matchesVariantSku;
    const productCategoryId = String(p.categoryId || p.category?.id || '');
    const matchesCategory = categoryFilters.length === 0 || categoryFilters.includes(productCategoryId);
    const productWarehouseIds = [
      ...(Array.isArray(p.warehouseCatalogs) ? p.warehouseCatalogs.map((catalog: any) => catalog.warehouseId || catalog.warehouse?.id) : []),
      ...(Array.isArray(p.stockLevels) ? p.stockLevels.map((level: any) => level.warehouseId || level.warehouse?.id) : []),
      ...(Array.isArray(p.allocations) ? p.allocations.map((allocation: any) => allocation.warehouseId || allocation.warehouse?.id) : []),
    ].filter(Boolean);
    const matchesWarehouse = warehouseFilters.length === 0
      || warehouseFilters.some((warehouseId) => productWarehouseIds.includes(warehouseId));
    const matchesLinkedScope = selectedBranchId || showAllWarehouseProducts
      || productWarehouseIds.length === 0
      || productWarehouseIds.some((warehouseId) => linkedWarehouseIds.has(warehouseId));
    const pType = String(p.itemType || p.type || 'PRODUCT').toUpperCase();
    const matchesType = pType === catalogItemType;
    const matchesStatus = isServiceView || effectiveProductStatusFilter === 'ALL'
      || (effectiveProductStatusFilter === 'ACTIVE' && p.isActive !== false)
      || (effectiveProductStatusFilter === 'INACTIVE' && p.isActive === false);
    const matchesAvailability = pType !== 'SERVICE' || availabilityFilter === 'all'
      || (availabilityFilter === 'available' && p.isActive !== false)
      || (availabilityFilter === 'unavailable' && p.isActive === false);
    const matchesUnit = !effectiveUnitFilter || (p.unit || p.details?.unit || '') === effectiveUnitFilter;
    const matchesClass = !effectiveClassFilter || (p.productClass || p.details?.productClass || '') === effectiveClassFilter;
    const matchesBrand = !normalizedBrandFilter || productBrand.toLowerCase() === normalizedBrandFilter;
    const matchesTaxRate = !effectiveTaxRateFilter || String(p.taxRate ?? '') === effectiveTaxRateFilter;
    return matchesSearch && matchesCategory && matchesWarehouse && matchesLinkedScope && matchesType && matchesStatus && matchesAvailability && matchesUnit && matchesClass && matchesBrand && matchesTaxRate;
  };
  const filteredProducts = products
    .filter(matchesProductFilters)
    .sort((a: any, b: any) => String(a.code || '').localeCompare(String(b.code || ''), 'es', { numeric: true, sensitivity: 'base' }));

  const resolvedSummaryProducts = summaryProductsLoaded
    ? (Array.isArray(summaryProducts) ? summaryProducts : [])
    : getKpiSummaryRows({ data: summaryProducts, isLoading: summaryLoading, isError: summaryError });
  const summarySource = resolvedSummaryProducts || [];
  const filteredSummaryProducts = colFilters.applyTo(summarySource.filter(matchesSummaryProductFilters), filterGetters);
  const filteredData = colFilters.applyTo(filteredProducts, filterGetters);
  const totalProductsForExport = summaryProductsLoaded
    ? filteredSummaryProducts.length
    : (summaryAggregate ? Number(summaryAggregate.total || 0) : (pagination?.total ?? filteredProducts.length));
  const openProductExportDialog = () => {
    const pageAmount = Math.max(1, Math.min(pagination?.pageSize || filteredData.length || 50, totalProductsForExport || pagination?.pageSize || filteredData.length || 50));
    setProductExportScope('page');
    setProductExportAmount(String(pageAmount));
    setProductExportSortOrder('asc');
    setProductExportDialogOpen(true);
  };
  const handleProductExportAmountChange = (value: string) => {
    if (!/^\d*$/.test(value)) return;
    if (!value) {
      setProductExportAmount('');
      return;
    }
    const nextAmount = Number(value);
    if (!Number.isSafeInteger(nextAmount)) return;
    setProductExportAmount(String(Math.min(nextAmount, totalProductsForExport)));
  };
  const handleProductExport = async () => {
    if (!onExport) return;
    const requestedAmount = Number(productExportAmount);
    if (productExportScope === 'custom' && (!/^[1-9]\d*$/.test(productExportAmount) || !Number.isSafeInteger(requestedAmount) || requestedAmount > totalProductsForExport)) {
      toast.error(`Digite una cantidad entera entre 1 y ${totalProductsForExport.toLocaleString('es-NI')} producto(s)`);
      return;
    }

    setIsProductExporting(true);
    try {
      const sourceRows = productExportScope === 'page'
        ? filteredData
        : summaryProductsLoaded
          ? filteredSummaryProducts
          : colFilters.applyTo((await onLoadFullCatalog?.() || []).filter(matchesSummaryProductFilters), filterGetters);
      await onExport({
        amount: productExportScope === 'all' ? 'all' : requestedAmount,
        sortOrder: productExportSortOrder,
        scope: productExportScope,
        rows: sourceRows,
        kind: isServiceView ? 'service' : 'product',
      });
      setProductExportDialogOpen(false);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Error al exportar productos');
    } finally {
      setIsProductExporting(false);
    }
  };
  const handleProductPdfExport = async (paperFormat: PdfPaperFormat = 'letter') => {
    if (!canPerform(catalogPermissionModule, 'export')) return;
    let sourceRows = summaryProductsLoaded ? filteredSummaryProducts : [];
    if (!summaryProductsLoaded) {
      try {
        const catalog = await onLoadFullCatalog?.();
        sourceRows = colFilters.applyTo((catalog || []).filter(matchesSummaryProductFilters), filterGetters);
      } catch (error: any) {
        toast.error(error?.response?.data?.message || error?.message || 'No se pudo cargar el catálogo para generar el PDF.');
        return;
      }
    }
    const rows = sourceRows.map((item: any) => isServiceView
      ? [item.code || '', item.name || '', item.category?.name || item.categoryName || '', item.unit || item.details?.unit || 'servicio', item.salePrice ?? item.price ?? '', item.isActive === false ? 'Inactivo' : 'Activo']
      : [item.code || '', item.name || '', item.category?.name || item.categoryName || '', item.unit || item.details?.unit || 'unidad', Number(item.stock || 0), item.salePrice ?? item.salePriceOriginal ?? '', item.isActive === false ? 'Inactivo' : 'Activo']);
    if (!rows.length) {
      toast.error(`No hay ${isServiceView ? 'servicios' : 'productos'} para exportar con los filtros actuales.`);
      return;
    }
    try {
      await generateConfiguredReportSectionsPDF({
        targetKey: isServiceView ? 'inventario.services' : 'inventario.products',
        title: isServiceView ? 'Listado de servicios' : 'Listado de productos',
        tenantName: user?.clientTenant?.name || user?.tenantName || 'Mi Empresa',
        tenantLogo: user?.clientTenant?.logo || '',
        periodLabel: `Registros filtrados: ${rows.length}`,
        sections: [{
          id: isServiceView ? 'inventory-services' : 'inventory-products',
          title: isServiceView ? 'Servicios' : 'Productos',
          headers: isServiceView ? ['Código', 'Nombre', 'Categoría', 'Unidad', 'Precio', 'Estado'] : ['Código', 'Nombre', 'Categoría', 'Unidad', 'Stock', 'Precio', 'Estado'],
          rows,
        }],
        fileName: buildDatedDownloadFileName([isServiceView ? 'reporte_servicios' : 'reporte_inventario_productos'], 'pdf'),
        format: paperFormat,
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.');
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el PDF.');
    }
  };
  const categoryOptions = [...new Map(filteredProducts.map((p: any) => [p.category?.name || 'Sin categoría', p.category?.name || 'Sin categoría'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filteredProducts.filter((p: any) => (p.category?.name || 'Sin categoría') === label).length }));
  const brandOptions = useMemo(() => {
    if (!summaryProductsLoaded && Array.isArray(summaryAggregate?.brands)) {
      return summaryAggregate.brands.map((brand) => ({ value: brand.value, label: brand.label, count: brand.count }));
    }
    const source = (summaryProductsLoaded ? (summaryProducts || []) : products)
      .filter((product: any) => String(product.itemType || product.type || 'PRODUCT').toUpperCase() === catalogItemType);
    const grouped = new Map<string, { label: string; count: number }>();
    source.forEach((product: any) => {
      const label = String(product.brand || product.details?.brand || '').trim();
      const value = label.toLowerCase();
      if (!value) return;
      const current = grouped.get(value);
      grouped.set(value, { label: current?.label || label, count: (current?.count || 0) + 1 });
    });
    return [...grouped.entries()]
      .sort(([, left], [, right]) => left.label.localeCompare(right.label, 'es', { sensitivity: 'base' }))
      .map(([value, option]) => ({ value, ...option }));
  }, [catalogItemType, products, summaryAggregate?.brands, summaryProducts, summaryProductsLoaded]);

  const paginatedProducts = useMemo(() => {
    if (pagination) return filteredData;
    const start = (page - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, page, pageSize, pagination]);

  const selectedVisibleCount = useMemo(
    () => paginatedProducts.reduce((count, product: any) => count + (selectedIds.has(String(product?.id)) ? 1 : 0), 0),
    [paginatedProducts, selectedIds],
  );
  const allVisibleProductsSelected = paginatedProducts.length > 0 && selectedVisibleCount === paginatedProducts.length;
  const someVisibleProductsSelected = selectedVisibleCount > 0 && !allVisibleProductsSelected;
  const selectedCatalogProducts = useMemo(
    () => Array.from(selectedIds)
      .map((id) => selectedProductMap.get(String(id)))
      .filter(Boolean),
    [selectedIds, selectedProductMap],
  );

  const totalPages = pagination?.totalPages || Math.max(1, Math.ceil(filteredProducts.length / pageSize));

  const inventorySummary = useMemo(() => {
    if (!summaryProductsLoaded && summaryAggregate) {
      return {
        total: Number(summaryAggregate.total || 0),
        available: Number(summaryAggregate.available || 0),
        low: Number(summaryAggregate.low || 0),
        out: Number(summaryAggregate.out || 0),
      };
    }
    // Los KPIs usan el catálogo completo, pero aplicando exactamente los
    // mismos filtros de la tabla; nunca se limitan a la página visible.
    const stockProducts = filteredSummaryProducts.filter((product: any) => String(product.itemType || product.type || 'PRODUCT').toUpperCase() === catalogItemType);
    const isLow = (p: any) => {
      const stock = getProductStock(p);
      if (stock <= 0) return false;
      return stock <= getProductStockMinimum(p);
    };
    return {
      total: stockProducts.length,
      available: stockProducts.filter((p: any) => {
        if (catalogItemType === 'SERVICE') return true;
        const stock = getProductStock(p);
        if (stock <= 0) return false;
        return stock > getProductStockMinimum(p);
      }).length,
      low: catalogItemType === 'SERVICE' ? 0 : stockProducts.filter(isLow).length,
      out: catalogItemType === 'SERVICE' ? 0 : stockProducts.filter((p: any) => getProductStock(p) <= 0).length,
    };
  }, [filteredSummaryProducts, catalogItemType, stockByProduct, selectedBranchId, branchWarehouseIdSet, stockWarehouseIdSet, summaryAggregate, summaryProductsLoaded]);

  const serviceSummary = useMemo(() => {
    if (!summaryProductsLoaded && summaryAggregate) {
      return {
        categories: Number(summaryAggregate.serviceCategories || 0),
        weeklyAverage: Number(summaryAggregate.serviceWeeklyAverage || 0),
        averagePrice: Number(summaryAggregate.serviceAveragePrice || 0),
      };
    }
    const services = filteredSummaryProducts.filter((product: any) => String(product.itemType || product.type || '').toUpperCase() === 'SERVICE');
    const categories = new Set(services.map((service: any) => service.categoryId || service.category?.id).filter(Boolean));
    const now = Date.now();
    const twelveWeeksAgo = now - (12 * 7 * 24 * 60 * 60 * 1000);
    const prices = services.map((service: any) => Number(service.salePrice ?? service.price ?? 0)).filter((price) => Number.isFinite(price));
    const createdInLastTwelveWeeks = services.filter((service: any) => {
      const createdAt = new Date(service.createdAt || service.createdDate || service.created_on || '').getTime();
      return Number.isFinite(createdAt) && createdAt >= twelveWeeksAgo && createdAt <= now;
    }).length;
    return {
      categories: categories.size,
      weeklyAverage: createdInLastTwelveWeeks / 12,
      averagePrice: prices.length ? prices.reduce((sum, price) => sum + price, 0) / prices.length : 0,
    };
  }, [filteredSummaryProducts, summaryAggregate, summaryProductsLoaded]);

  const inventoryKpis = isServiceView
    ? [
        { title: 'Servicios', value: inventorySummary.total, icon: Package, color: 'text-primary', bg: 'bg-primary/10', kind: 'indicator' as const },
        { title: 'Categorías', value: serviceSummary.categories, icon: PackageSearch, color: 'text-info', bg: 'bg-info/10', kind: 'indicator' as const },
        { title: 'Servicios nuevos por semana', sub: 'Promedio de las últimas 12 semanas', value: serviceSummary.weeklyAverage.toFixed(1), icon: CheckCircle2, color: 'text-success', bg: 'bg-success/10', kind: 'indicator' as const },
        { title: 'Precio promedio', value: formatAmount(serviceSummary.averagePrice), icon: Barcode, color: 'text-warning', bg: 'bg-warning/10', kind: 'indicator' as const },
      ]
    : [
        { title: 'Productos', value: inventorySummary.total, icon: Package, color: 'text-foreground', bg: 'bg-muted/50', kind: 'filter' as const, filter: 'all' as const },
        { title: 'Disponibles', value: inventorySummary.available, icon: CheckCircle2, color: 'text-success', bg: 'bg-success/10', kind: 'filter' as const, filter: 'available' as const },
        { title: 'Stock bajo', value: inventorySummary.low, icon: AlertTriangle, color: 'text-warning', bg: 'bg-warning/10', kind: 'filter' as const, filter: 'low' as const },
        { title: 'Sin stock', value: inventorySummary.out, icon: Ban, color: 'text-destructive', bg: 'bg-destructive/10', kind: 'filter' as const, filter: 'out' as const },
      ];
  const activeProductFilterCount = [
    Boolean(searchTerm.trim()),
    warehouseFilters.length > 0,
    stockFilter !== 'all',
    availabilityFilter !== 'all',
    !isServiceView && effectiveProductStatusFilter !== 'ALL',
    Boolean(effectiveUnitFilter),
    Boolean(effectiveBrandFilter),
    Boolean(effectiveTaxRateFilter),
    Boolean(effectiveStockStatusFilter),
    !showAllWarehouseProducts,
  ].filter(Boolean).length;

  // ─── Estadísticas por almacén y sucursal (stock real de /inventory/stock) ──
  const warehouseStockStats = useMemo(() => {
    const stats = new Map<string, { products: number; units: number }>();
    for (const productId of Object.keys(stockByProduct)) {
      const perWarehouse = stockByProduct[productId];
      for (const warehouseId of Object.keys(perWarehouse)) {
        const quantity = Number(perWarehouse[warehouseId] || 0);
        if (quantity <= 0) continue;
        const entry = stats.get(warehouseId) || { products: 0, units: 0 };
        entry.products += 1;
        entry.units += quantity;
        stats.set(warehouseId, entry);
      }
    }
    return stats;
  }, [stockByProduct]);

  const branchStockStats = useMemo(() => {
    const stats = new Map<string, { warehouses: number; products: number; units: number }>();
    for (const branch of branches || []) {
      const linked = ((branch.warehouses || []) as any[]).filter((w: any) => w.isActive !== false);
      const warehouseIds = [
        ...(linked.length === 0 && branch.warehouseId ? [branch.warehouseId] : []),
        ...linked.map((w: any) => w.id),
      ].filter(Boolean) as string[];
      const products = new Set<string>();
      let units = 0;
      for (const productId of Object.keys(stockByProduct)) {
        const perWarehouse = stockByProduct[productId];
        let branchUnits = 0;
        for (const warehouseId of warehouseIds) {
          branchUnits += Number(perWarehouse[warehouseId] || 0);
        }
        if (branchUnits > 0) {
          products.add(productId);
          units += branchUnits;
        }
      }
      stats.set(branch.id, { warehouses: warehouseIds.length, products: products.size, units });
    }
    return stats;
  }, [branches, stockByProduct]);

  const warehouseTypeLabel = (type: string) =>
    WAREHOUSE_TYPES.find((t) => t.value === type)?.label || type || 'Bodega';

  const branchesForWarehouse = (warehouseId: string) =>
    (branches || []).filter((branch: any) =>
      branch.warehouseId === warehouseId || ((branch.warehouses || []) as any[]).some((w: any) => w.id === warehouseId),
    ).map((branch: any) => branch.name);

  const warehouseNamesForBranch = (branch: any) =>
    [...new Set<string>([
      ...((branch.warehouses || []) as any[]).map((w: any) => warehouses.find((wh: any) => wh.id === w.id)?.name),
      ...(branch.warehouseId ? [warehouses.find((wh: any) => wh.id === branch.warehouseId)?.name] : []),
    ].filter(Boolean))];

  // Stock visible según el filtro de sucursal: con sucursal seleccionada solo
  // suma el stock de los almacenes vinculados a esa sucursal; sin filtro (todas
  // las sucursales) muestra el stock total del producto. Prioriza el mapa real
  // de /inventory/stock (fresco tras transferencias) y cae a stockLevels o
  // product.stock si el listado no trae niveles.
  const getStockStatus = (product: any) => {
    const stock = getProductStock(product);
    if (stock <= 0) return { label: 'Sin Stock', color: 'bg-destructive/10 text-destructive', icon: 'critical' };
    if (stock <= getProductStockMinimum(product)) return { label: 'Bajo', color: 'bg-warning/10 text-warning', icon: 'low' };
    return { label: 'OK', color: 'bg-success/10 text-success', icon: 'ok' };
  };

  const getProductMaxStock = (product: any) => {
    const levels = Array.isArray(product.stockLevels) ? product.stockLevels : [];
    const values = levels
      .map((level: any) => Number(level.maxStock || 0))
      .filter((value: number) => value > 0);
    return values.length > 0 ? Math.max(...values) : Number(product.maxStock || 0);
  };

  const getStockAlertColor = (product: any) => {
    const stock = getProductStock(product);
    if (stock <= 0) return 'text-destructive font-bold';
    if (stock <= getProductStockMinimum(product)) return 'text-warning font-bold';
    const maxStock = getProductMaxStock(product);
    if (maxStock > 0 && stock > maxStock) return 'text-info';
    return 'text-foreground';
  };

  const handleAddRow = () => {
    const tempId = `new-${Date.now()}`;
    const newProduct: EditingProduct = {
      id: tempId,
      code: '',
      name: '',
      description: '',
      commercialNote: '',
      categoryId: categories[0]?.id || '',
      salePrice: '',
      priceCurrency: baseCurrency,
      priceExchangeRate: baseCurrency === 'NIO' ? 1 : 1,
      costPrice: '',
      unit: 'unidad',
      minStock: 0,
      maxStock: 0,
      trackSerialNumbers: false,
      itemType: catalogItemType,
      isNew: true,
      initialStock: 0,
       initialAllocations: catalogItemType === 'SERVICE' ? [] : warehouses.length > 0 ? [{ id: `alloc-${Date.now()}-0`, warehouseId: warehouses[0]?.id || '', quantity: 0, minStock: 0, maxStock: 0 }] : []
    };
    setEditingRows(new Map(editingRows).set(tempId, newProduct));
    setTimeout(() => newRowRef.current?.focus(), 100);
  };

  const handleCancelEdit = (id: string) => {
    const current = editingRows.get(id);
    if (current?.imagePreviewUrl) URL.revokeObjectURL(current.imagePreviewUrl);
    const newMap = new Map(editingRows);
    newMap.delete(id);
    setEditingRows(newMap);
  };

  const handleImageSelected = (id: string, file: File) => {
    const current = editingRows.get(id);
    if (!current) return;
    if (current.imagePreviewUrl) URL.revokeObjectURL(current.imagePreviewUrl);
    const previewUrl = URL.createObjectURL(file);
    const next = new Map(editingRows);
    next.set(id, { ...current, imageFile: file, imagePreviewUrl: previewUrl, removeImage: false });
    setEditingRows(next);
  };

  const handleImageRemoved = (id: string) => {
    const current = editingRows.get(id);
    if (!current) return;
    if (current.imagePreviewUrl) URL.revokeObjectURL(current.imagePreviewUrl);
    const next = new Map(editingRows);
    next.set(id, {
      ...current,
      imageFile: undefined,
      imagePreviewUrl: undefined,
      imageUrl: undefined,
      removeImage: true,
    });
    setEditingRows(next);
  };

  const handleUpdateField = (id: string, field: keyof EditingProduct, value: any) => {
    const current = editingRows.get(id);
    if (current) {
      let finalValue = value;
      // Keep an empty price as a valid editing draft so users can erase the
      // initial zero before typing a new amount. It is normalized on save.
      if (field === 'salePrice' || field === 'costPrice') {
        if (value === '') {
          finalValue = '';
        } else {
          const parsed = Number(value);
          finalValue = Number.isFinite(parsed) ? Math.max(0, parsed) : current[field];
        }
      } else if (field === 'initialStock' || field === 'minStock' || field === 'maxStock') {
        finalValue = Math.max(0, Number(value) || 0);
      } else if (field === 'commercialNote') {
        finalValue = Array.from(String(value ?? '')).slice(0, 100).join('');
      }
      const nextProduct = { ...current, [field]: finalValue };
      if (field === 'minStock' || field === 'maxStock') {
        nextProduct.initialAllocations = (current.initialAllocations || []).map((item) => ({
          ...item,
          [field]: finalValue,
        }));
      }
      setEditingRows(new Map(editingRows.set(id, nextProduct)));
      
      if (field === 'code') {
        validateSkuDebounced(id, finalValue as string, !!current.isNew);
      }
    }
  };

  const updateInitialAllocation = (
    productId: string,
    allocationId: string,
    patch: Partial<{ warehouseId: string; quantity: number; minStock: number; maxStock: number }>,
  ) => {
    const product = editingRows.get(productId);
    if (!product) return;
    const nextAllocations = (product.initialAllocations || []).map((item) =>
      item.id === allocationId ? { ...item, ...patch } : item,
    );
    setEditingRows(new Map(editingRows.set(productId, { ...product, initialAllocations: nextAllocations })));
  };

  const handleSaveRow = async (id: string) => {
    const product = editingRows.get(id);
    if (!product) return;
    const requiredAction = product.isNew ? 'create' : 'edit';
    if (!canPerform(catalogPermissionModule, requiredAction)) {
      toast.error(`No tienes permiso para ${product.isNew ? 'crear' : 'editar'} ${isServiceView ? 'servicios' : 'productos'}`);
      return;
    }

    if (skuErrors.get(id)) {
      toast.error('Corrige el error en el código antes de guardar');
      return;
    }

    if (!product.name || !product.code) {
      toast.error('Nombre y código son requeridos');
      return;
    }

    const validAllocations = product.isNew
      ? (product.initialAllocations || []).slice(0, 1).filter((item) =>
          item.warehouseId
          && (Number(item.quantity || 0) > 0 || Number(item.minStock || 0) > 0 || Number(item.maxStock || 0) > 0),
        )
      : [];

    if (validAllocations.length > 0 && warehouses.length === 0) {
      toast.error('No hay bodegas registradas para asignar stock inicial');
      return;
    }
    const invalidMax = (product.initialAllocations || []).some((item) =>
      Number(item.maxStock || 0) > 0 && Number(item.maxStock || 0) < Number(item.minStock || 0),
    );
    if (invalidMax) {
      toast.error('El máximo de inventario no puede ser menor que el mínimo');
      return;
    }

    setSavingIds((current) => new Set(current).add(id));
    const actionToken = beginNotificationAction();
    let uploadedImageUri: string | undefined;
    try {
      if (product.imageFile) {
        try {
          const uploaded = await storageService.uploadFile('product-image', product.imageFile, {
            folder: product.isNew ? 'catalog' : product.id,
          });
          uploadedImageUri = uploaded.uri;
        } catch (e) {
          // Si el almacenamiento falla (p. ej. sin permiso DOCUMENTS), el
          // producto se guarda igual sin la imagen y se avisa al usuario.
          console.error('No se pudo subir la imagen del producto:', e);
          toast.warning('El producto se guardará sin imagen: no se pudo subir la imagen (verifica el permiso de Documentos/almacenamiento).');
        }
      }
      const nextImageUrl = uploadedImageUri ?? (product.removeImage ? null : product.imageStorageUri);

      if (product.isNew) {
        const createdResponse = await inventoryService.createProduct({
          code: product.code,
          name: product.name,
          description: product.description || '',
          commercialNote: product.commercialNote || '',
          categoryId: product.categoryId,
          salePrice: Number(product.salePrice || 0) * (product.priceCurrency === baseCurrency ? 1 : product.priceCurrency === 'USD' ? exchangeRate : 1 / exchangeRate),
          salePriceOriginal: Number(product.salePrice || 0),
          priceCurrency: product.priceCurrency || baseCurrency,
          priceExchangeRate: Number(product.priceExchangeRate || 1),
           ...(canViewInventoryCost ? { costPrice: Number(product.costPrice || 0) } : {}),
          unit: product.unit || 'unidad',
          trackSerialNumbers: Boolean(product.trackSerialNumbers),
          type: product.itemType || catalogItemType,
          itemType: product.itemType || 'PRODUCT',
           ...(product.itemType === 'SERVICE' ? {} : { warehouseId: undefined }),
          initialStock: 0,
          imageUrl: nextImageUrl || undefined,
        } as any);
        const created = (createdResponse as any)?.data || createdResponse;
        const createdId = created?.id;
        if (validAllocations.length > 0 && createdId) {
          try {
            const productDetailResp = await inventoryService.getProduct(createdId);
            const fullProduct = (productDetailResp as any)?.data || productDetailResp;
            const variantId = fullProduct?.variants?.[0]?.id;

            if (variantId) {
              await Promise.all(
                validAllocations.map(async (item) => {
                  await inventoryService.updateStockLevel({
                    productId: createdId,
                    warehouseId: item.warehouseId,
                    variantId: variantId,
                    quantity: Number(item.quantity || 0),
                    minStock: Number(item.minStock ?? product.minStock ?? 0),
                    maxStock: Number(item.maxStock ?? product.maxStock ?? 0) || undefined,
                  });

                  if (Number(item.quantity || 0) > 0) {
                    await inventoryService.createMovement({
                      productId: createdId,
                      warehouseId: item.warehouseId,
                      variantId: variantId,
                      type: 'IN',
                      quantity: Number(item.quantity || 0),
                      reference: `STOCK-INICIAL-${created.code || createdId}`,
                    });
                  }
                })
              );
            }
          } catch (err: any) {
            console.error('Error allocating initial stock', err);
            toast.error(err?.response?.data?.message || err?.message || `${entityLabelCap} creado, pero hubo un error al asignar el stock`);
          }
        }
        toast.success(`${entityLabelCap} creado`);
      } else {
        await inventoryService.updateProduct(id, {
          code: product.code,
          name: product.name,
          description: product.description || '',
          commercialNote: product.commercialNote || '',
          categoryId: product.categoryId,
          salePrice: Number(product.salePrice || 0) * (product.priceCurrency === baseCurrency ? 1 : product.priceCurrency === 'USD' ? exchangeRate : 1 / exchangeRate),
          salePriceOriginal: Number(product.salePrice || 0),
          priceCurrency: product.priceCurrency || baseCurrency,
          priceExchangeRate: Number(product.priceExchangeRate || 1),
          ...(canViewInventoryCost ? { costPrice: Number(product.costPrice || 0) } : {}),
          unit: product.unit || 'unidad',
          trackSerialNumbers: Boolean(product.trackSerialNumbers),
          type: product.itemType || catalogItemType,
          itemType: product.itemType || 'PRODUCT',
          isActive: product.isActive,
          imageUrl: nextImageUrl,
        } as any);

        toast.success(`${entityLabelCap} actualizado`);
      }
      completeNotificationAction(actionToken);
      if (!product.isNew && product.imageStorageUri && product.imageStorageUri !== uploadedImageUri && (uploadedImageUri || product.removeImage)) {
        storageService.deleteFile(product.imageStorageUri).catch((error) => {
          console.warn('No se pudo eliminar la imagen anterior del producto', error);
        });
      }
      handleCancelEdit(id);
      onRefresh();
    } catch (e: any) {
      if (uploadedImageUri) storageService.deleteFile(uploadedImageUri).catch(() => undefined);
      toast.error(e.message || 'Error al guardar');
      failNotificationAction(actionToken);
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    }
  };

  const handleToggleProductStatus = (product: any) => {
    if (!canPerform(catalogPermissionModule, 'deactivate')) {
      toast.error(`No tienes permiso para activar o inactivar ${isServiceView ? 'servicios' : 'productos'}`);
      return;
    }
    setPendingStatusChange(product);
  };

  const handleConfirmStatusChange = async () => {
    if (!pendingStatusChange) return;
    if (!canPerform(catalogPermissionModule, 'deactivate')) {
      toast.error(`No tienes permiso para activar o inactivar ${isServiceView ? 'servicios' : 'productos'}`);
      return;
    }
    const nextIsActive = pendingStatusChange.isActive === false;
    setStatusChanging(true);
    const actionToken = beginNotificationAction();
    try {
      await inventoryService.updateProductStatus(pendingStatusChange.id, nextIsActive);
      toast.success(nextIsActive ? `${entityLabelCap} activado` : `${entityLabelCap} inactivado`);
      completeNotificationAction(actionToken);
      setPendingStatusChange(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo actualizar el estado');
      failNotificationAction(actionToken);
    } finally {
      setStatusChanging(false);
    }
  };

  const handleCreateCategory = async () => {
    if (!newCategoryName.trim()) return toast.error('El nombre de la categoría es requerido');
    setCreatingCategory(true);
    const actionToken = beginNotificationAction();
    try {
      const response = await inventoryService.createCategory({
        name: newCategoryName.trim(),
        description: newCategoryDescription.trim() || undefined,
        type: catalogItemType,
      });
      const created = ((response as any)?.data || response || {}) as any;
      const createdCategory = {
        ...created,
        id: created.id || `import-category-${Date.now()}`,
        name: created.name || newCategoryName.trim(),
        type: created.type || catalogItemType,
      };
      setImportAddedCategories((current) => [...current.filter((item) => item.id !== createdCategory.id), createdCategory]);
      if (pendingCategoryRowIndex !== null) {
        setImportData((current) => {
          const next = [...current];
          next[pendingCategoryRowIndex] = { ...next[pendingCategoryRowIndex], category: createdCategory.name, categoryId: createdCategory.id };
          return validateImportRows(next, imageArchiveEntries, imageArchiveFileName, [...importCategoryOptions, createdCategory], importWarehouseOptions);
        });
      }
      toast.success('Categoría creada');
      completeNotificationAction(actionToken);
      setCategoryModalOpen(false);
      setNewCategoryName('');
      setNewCategoryDescription('');
      setPendingCategoryRowIndex(null);
      onRefresh();
    } catch (error: any) {
      const existingCategory = (error?.data as any)?.category;
      const isDuplicate = error?.code === 'CATEGORY_DUPLICATE'
        || Boolean(existingCategory?.id)
        || /ya existe la categoría|categor[ií]a.*duplic/i.test(String(error?.message || ''));
      if (isDuplicate) {
        if (existingCategory?.id && pendingCategoryRowIndex !== null) {
          setImportData((current) => {
            const next = [...current];
            next[pendingCategoryRowIndex] = {
              ...next[pendingCategoryRowIndex],
              category: existingCategory.name,
              categoryId: existingCategory.id,
            };
            return validateImportRows(next, imageArchiveEntries, imageArchiveFileName, [...importCategoryOptions, existingCategory], importWarehouseOptions);
          });
        }
        setCategoryModalOpen(false);
        setNewCategoryName('');
        setNewCategoryDescription('');
        setPendingCategoryRowIndex(null);
        toast.warning(existingCategory?.name
          ? `Observación: la categoría "${existingCategory.name}" ya existe. Se seleccionó la existente.`
          : `Observación: ${error?.message || 'la categoría ya existe'}`);
      } else {
        toast.error(error?.message || 'Error al crear categoría');
      }
      failNotificationAction(actionToken);
    } finally {
      setCreatingCategory(false);
    }
  };

  const handlePriceCurrencyChange = (id: string, currency: string) => {
    const current = editingRows.get(id);
    if (!current) return;
    const next = new Map(editingRows);
    next.set(id, { ...current, priceCurrency: currency, priceExchangeRate: currency === baseCurrency ? 1 : Number(exchangeRate || 1) });
    setEditingRows(next);
  };

  const handleKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveRow(id);
    } else if (e.key === 'Escape') {
      handleCancelEdit(id);
    }
  };

  const renderEditableRow = (product: EditingProduct) => {
    const isSaving = savingIds.has(product.id);
    return (
      <TableRow key={product.id} className="bg-info/5">
        <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.selector, minWidth: PRODUCT_TABLE_WIDTHS.selector }}>
          <button type="button" onClick={(e) => { e.stopPropagation(); toggleSelect(product.id, product); }} className="flex items-center justify-center size-7 rounded-md hover:bg-muted/60" aria-pressed={selectedIds.has(String(product.id))} aria-label={selectedIds.has(String(product.id)) ? `Quitar ${product.name} de la selección` : `Seleccionar ${product.name}`} title={selectedIds.has(String(product.id)) ? 'Quitar de la selección' : 'Agregar a la selección'}>
            {selectedIds.has(String(product.id))
              ? <SquareCheckBig className="size-4 text-primary" />
              : <Square className="size-4 text-muted-foreground" />
            }
          </button>
        </TableCell>
        {visibleColumns.code !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.code, minWidth: PRODUCT_TABLE_WIDTHS.code }}>
          <div className="flex flex-col gap-1 w-full min-w-[90px]">
            <Input
              ref={product.isNew ? newRowRef : undefined}
              value={product.code}
              onChange={(e) => handleUpdateField(product.id, 'code', e.target.value)}
              onKeyDown={(e) => handleKeyDown(e, product.id)}
              className={`h-8 text-xs font-mono w-full ${skuErrors.get(product.id) ? 'border-destructive focus-visible:ring-destructive' : ''}`}
              disabled={isSaving}
            />
            {skuErrors.get(product.id) && (
              <span className="text-[9px] text-destructive font-bold uppercase tracking-wider leading-tight">{skuErrors.get(product.id)}</span>
            )}
          </div>
        </TableCell>}
        {visibleColumns.name !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.name, minWidth: PRODUCT_TABLE_WIDTHS.name }}>
          <div className="flex min-w-0 w-full items-start gap-2">
            <ProductImagePicker
              size="sm"
              src={product.imagePreviewUrl || product.imageUrl}
              productName={product.name}
              disabled={isSaving}
              onSelect={(file) => handleImageSelected(product.id, file)}
              onRemove={() => handleImageRemoved(product.id)}
            />
            <div className="min-w-0 flex-1 space-y-1.5 mt-0.5">
              <Input
                value={product.name}
                onChange={(e) => handleUpdateField(product.id, 'name', e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, product.id)}
                placeholder="Nombre"
                className="h-8 w-full min-w-0 text-xs"
                disabled={isSaving}
              />
              <Input
                value={product.description || ''}
                onChange={(e) => handleUpdateField(product.id, 'description', e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, product.id)}
                placeholder="Descripción"
                className="h-8 w-full min-w-0 text-xs"
                disabled={isSaving}
              />
              {!isServiceView && <Button
                type="button"
                variant={product.trackSerialNumbers ? 'default' : 'outline'}
                size="sm"
                className={`h-5 text-[8px] uppercase tracking-wider px-1.5 w-full ${product.trackSerialNumbers ? 'bg-primary text-primary-foreground' : ''}`}
                onClick={() => handleUpdateField(product.id, 'trackSerialNumbers', !product.trackSerialNumbers)}
                disabled={isSaving}
              >
                IMEI {product.trackSerialNumbers ? 'Activo' : 'Inactivo'}
              </Button>}
            </div>
          </div>
        </TableCell>}
        {!isServiceView && visibleColumns.stock !== false && <TableCell className="align-top pt-3 text-right" style={{ width: PRODUCT_TABLE_WIDTHS.stock, minWidth: PRODUCT_TABLE_WIDTHS.stock }}>
          {(() => {
            const allocations = (product.initialAllocations || []).slice(0, 1);
            const totalAllocated = allocations.reduce((acc, item) => acc + Number(item.quantity || 0), 0);
            return (
              <div className="space-y-1.5 min-w-0">
                {allocations.map((alloc) => (
                  <div key={alloc.id} className="h-8 flex items-center justify-end bg-muted/30 rounded-lg px-2">
                    <Input
                      type="number"
                      min={0}
                      value={alloc.quantity}
                      disabled
                      aria-label="Stock no editable"
                      title="El stock se administra mediante movimientos y ajustes de inventario"
                      className="h-8 text-xs text-right w-full cursor-not-allowed border-none bg-transparent opacity-60 shadow-none"
                      placeholder="0"
                    />
                  </div>
                ))}
                <div className="pt-1 flex justify-end">
                  <Badge className={`text-[10px] tabular-nums h-6 flex items-center ${totalAllocated > 0 ? 'bg-success/10 text-success' : 'bg-muted/20 text-muted-foreground'}`}>
                    Total: {formatInventoryQuantity(totalAllocated)}
                  </Badge>
                </div>
              </div>
            );
          })()}
        </TableCell>}
        {isServiceView && canViewInventoryCost && visibleColumns.cost !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.cost, minWidth: PRODUCT_TABLE_WIDTHS.cost }}>
          <Input
            type="number"
            min={0}
            step="any"
            value={product.costPrice}
            onChange={(e) => handleUpdateField(product.id, 'costPrice', e.target.value)}
            onKeyDown={(e) => handleKeyDown(e, product.id)}
            className="h-8 min-w-0 w-full text-right text-xs"
            disabled={isSaving} currencyPrecision />
        </TableCell>}
        {!isServiceView && canViewInventoryCost && visibleColumns.cost !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.cost, minWidth: PRODUCT_TABLE_WIDTHS.cost }}>
          <Input
            type="number"
            min={0}
            step="any"
            value={product.costPrice}
            onChange={(e) => handleUpdateField(product.id, 'costPrice', e.target.value)}
            onKeyDown={(e) => handleKeyDown(e, product.id)}
            className="h-8 min-w-0 w-full text-right text-xs"
            disabled={isSaving} currencyPrecision />
        </TableCell>}
        {isServiceView && visibleColumns.price !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.price, minWidth: PRODUCT_TABLE_WIDTHS.price }}>
          <div className="space-y-1">
            <div className="flex gap-1">
              <Select value={product.priceCurrency || baseCurrency} onValueChange={(value) => handlePriceCurrencyChange(product.id, value)} disabled={isSaving}>
                <SelectTrigger className="h-8 w-20 min-w-0 px-2 text-[10px]"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="NIO">NIO</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
              </Select>
              <Input
                type="number"
                min={0}
                step="any"
                value={product.salePrice}
                onChange={(e) => handleUpdateField(product.id, 'salePrice', e.target.value)}
                onKeyDown={(e) => handleKeyDown(e, product.id)}
                className="h-8 min-w-0 flex-1 text-right text-xs"
                disabled={isSaving} currencyPrecision />
            </div>
            <span className="block text-[9px] text-muted-foreground">Tasa: {formatExchangeRate(product.priceCurrency === baseCurrency ? 1 : exchangeRate)}</span>
          </div>
        </TableCell>}
        {visibleColumns.warehouse !== false && (isServiceView ? <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.status, minWidth: PRODUCT_TABLE_WIDTHS.status }}>
          <Select
            value={product.isActive === false ? 'false' : 'true'}
            onValueChange={(v) => handleUpdateField(product.id, 'isActive', v === 'true')}
            disabled={isSaving}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">Disponible</SelectItem>
              <SelectItem value="false">No disponible</SelectItem>
            </SelectContent>
          </Select>
        </TableCell> : <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.warehouse, minWidth: PRODUCT_TABLE_WIDTHS.warehouse }}>
          {(() => {
            const allocations = (product.initialAllocations || []).slice(0, 1);
            return (
              <div className="space-y-1.5 min-w-0">
                {allocations.map((alloc) => (
                  <div key={alloc.id} className="h-8 flex items-center">
                    <SingleWarehouseGate showName warehouses={warehouses} value={alloc.warehouseId} canAssign={!isSaving} onAssign={(warehouseId) => updateInitialAllocation(product.id, alloc.id, { warehouseId })}>
                      <Select
                        value={alloc.warehouseId || ''}
                        onValueChange={(v) => updateInitialAllocation(product.id, alloc.id, { warehouseId: v })}
                        disabled={isSaving}
                      >
                        <SelectTrigger className="h-8 w-full min-w-0 bg-muted/30 text-xs px-2 truncate [&>span]:truncate">
                          <SelectValue placeholder="Bodega..." />
                        </SelectTrigger>
                        <SelectContent>
                          {warehouses.map((w: any) => (
                            <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </SingleWarehouseGate>
                  </div>
                        ))}
              </div>
            );
          })()}
        </TableCell>)}
        {visibleColumns.category !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.category, minWidth: PRODUCT_TABLE_WIDTHS.category }}>
          <div className="space-y-1.5 min-w-0">
            <Select 
              value={product.categoryId} 
              onValueChange={(v) => handleUpdateField(product.id, 'categoryId', v)}
              disabled={isSaving}
            >
              <SelectTrigger className="h-8 w-full min-w-0 text-xs">
                <SelectValue placeholder="Categoría" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c: any) => (
                  <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 text-[9px] uppercase tracking-wider text-muted-foreground hover:text-primary px-2"
              onClick={() => { setPendingCategoryRowIndex(null); setCategoryModalOpen(true); }}
                disabled={isSaving}
              >
                <Plus className="size-3 mr-1" />
                Categoría
              </Button>
            </div>
          </div>
        </TableCell>}
        {!isServiceView && visibleColumns.unit !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.unit, minWidth: PRODUCT_TABLE_WIDTHS.unit }}>
          <Select 
            value={product.unit || 'unidad'} 
            onValueChange={(v) => handleUpdateField(product.id, 'unit', v)}
            disabled={isSaving}
          >
            <SelectTrigger className="h-8 w-full min-w-0 text-xs">
              <SelectValue placeholder="Unidad" />
            </SelectTrigger>
            <SelectContent>
              <MeasureUnitItems units={catalogOptions.units} current={product.unit} />
            </SelectContent>
          </Select>
        </TableCell>}
        {!isServiceView && visibleColumns.min !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.min, minWidth: PRODUCT_TABLE_WIDTHS.min }}>
          <Input
            type="number"
            min={0}
            showStepper
            value={product.minStock ?? 0}
            onChange={(e) => handleUpdateField(product.id, 'minStock', Math.max(0, Number(e.target.value) || 0))}
            onKeyDown={(e) => handleKeyDown(e, product.id)}
            className="h-8 min-w-0 w-full pr-9 text-right text-xs"
            disabled={isSaving}
          />
        </TableCell>}
        {!isServiceView && visibleColumns.max !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.max, minWidth: PRODUCT_TABLE_WIDTHS.max }}>
          <Input
            type="number"
            min={0}
            showStepper
            value={product.maxStock ?? 0}
            onFocus={(e) => e.target.select()}
            onChange={(e) => handleUpdateField(product.id, 'maxStock', Math.max(0, Number(e.target.value) || 0))}
            onKeyDown={(e) => handleKeyDown(e, product.id)}
            className="h-8 min-w-0 w-full pr-9 text-right text-xs"
            disabled={isSaving}
          />
        </TableCell>}
        {!isServiceView && visibleColumns.brand !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.brand, minWidth: PRODUCT_TABLE_WIDTHS.brand }}>
          <span className="block max-w-[144px] truncate text-xs text-muted-foreground" title={(product as any).brand || undefined}>
            {(product as any).brand || '—'}
          </span>
        </TableCell>}
        {!isServiceView && visibleColumns.brandCustomer !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.brandCustomer, minWidth: PRODUCT_TABLE_WIDTHS.brandCustomer }}>
          <span className="block max-w-[176px] truncate text-xs text-muted-foreground" title={(product as any).brandCustomerName || (product as any).brandCustomer?.name || undefined}>
            {(product as any).brandCustomerName || (product as any).brandCustomer?.name || 'Sin asignar'}
          </span>
        </TableCell>}
        {visibleColumns.note !== false && <TableCell className="align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.note, minWidth: PRODUCT_TABLE_WIDTHS.note }}>
          <Input
            value={product.commercialNote || ''}
            onChange={(e) => handleUpdateField(product.id, 'commercialNote', e.target.value)}
            onKeyDown={(e) => handleKeyDown(e, product.id)}
            placeholder="Nota comercial"
            maxLength={100}
            className="h-8 w-full min-w-0 text-xs"
            disabled={isSaving}
          />
          <span className="mt-1 block text-right text-[9px] text-muted-foreground">{Array.from(String(product.commercialNote || '')).length}/100</span>
        </TableCell>}
        {visibleColumns.priceUpdatedAt !== false && <TableCell className="align-top pt-3 text-xs text-muted-foreground" style={{ width: PRODUCT_TABLE_WIDTHS.priceUpdatedAt, minWidth: PRODUCT_TABLE_WIDTHS.priceUpdatedAt }}>—</TableCell>}
        {visibleColumns.priceStatus !== false && <TableCell className="align-top pt-3 text-xs text-muted-foreground" style={{ width: PRODUCT_TABLE_WIDTHS.priceStatus, minWidth: PRODUCT_TABLE_WIDTHS.priceStatus }}>—</TableCell>}
        <TableCell className="text-right align-top pt-3" style={{ width: PRODUCT_TABLE_WIDTHS.actions, minWidth: PRODUCT_TABLE_WIDTHS.actions }}>
          <div className="flex items-center justify-end gap-1">
            <Button 
              variant="ghost" 
              size="icon" 
              className="size-7 text-success hover:text-success-foreground hover:bg-success/10"
              onClick={() => handleSaveRow(product.id)}
              disabled={isSaving || !!skuErrors.get(product.id)}
            >
              {isSaving ? <div className="size-3 border-2 border-current border-t-transparent rounded-full animate-spin" /> : <Check className="size-4" />}
            </Button>
            <Button 
              variant="ghost" 
              size="icon" 
              className="size-7 text-destructive hover:text-destructive-foreground hover:bg-destructive/10"
              onClick={() => handleCancelEdit(product.id)}
              disabled={isSaving}
            >
              <X className="size-4" />
            </Button>
          </div>
        </TableCell>
      </TableRow>
    );
  };

  // ==================== SELECTION ====================
  const toggleSelectAll = () => {
    const visibleProducts = paginatedProducts.filter((product: any) => product?.id);
    const visibleIds = visibleProducts.map((product: any) => String(product.id));
    if (visibleIds.length === 0) return;
    const removeVisible = visibleIds.every((id) => selectedIds.has(id));

    setSelectedIds((previous) => {
      const next = new Set(previous);
      visibleIds.forEach((id) => (removeVisible ? next.delete(id) : next.add(id)));
      return next;
    });
    setSelectedProductMap((previous) => {
      const next = new Map(previous);
      visibleProducts.forEach((product: any) => {
        const id = String(product.id);
        if (removeVisible) next.delete(id);
        else next.set(id, product);
      });
      return next;
    });
  };

  const toggleSelect = (id: string, product?: any) => {
    const normalizedId = String(id);
    const isSelected = selectedIds.has(normalizedId);
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (isSelected) next.delete(normalizedId);
      else next.add(normalizedId);
      return next;
    });
    setSelectedProductMap((previous) => {
      const next = new Map(previous);
      if (isSelected) next.delete(normalizedId);
      else if (product) next.set(normalizedId, product);
      return next;
    });
  };

  const removeSelectedProduct = (id: string) => {
    const normalizedId = String(id);
    setSelectedIds((previous) => {
      const next = new Set(previous);
      next.delete(normalizedId);
      return next;
    });
    setSelectedProductMap((previous) => {
      const next = new Map(previous);
      next.delete(normalizedId);
      return next;
    });
  };

  const clearSelectedProducts = () => {
    setSelectedIds(new Set());
    setSelectedProductMap(new Map());
  };

  // ==================== EXCEL IMPORT ====================
  const handleDownloadSelectedTemplate = useCallback(async () => {
    if (selectedIds.size === 0) {
      toast.error('Selecciona al menos un producto');
      return;
    }
    if (selectedCatalogProducts.length !== selectedIds.size) {
      toast.info('Algunos productos seleccionados no aparecen en la lista actual, por eso no se puede preparar la plantilla. Actualiza la vista y vuelve a seleccionarlos.');
      return;
    }
    try {
      // La exportación parte de los registros ya visibles y completa cada uno
      // con su detalle para incluir variantes, listas de precios y existencias.
      // El endpoint mantiene el tenant y el alcance autorizados del usuario.
      const catalogProducts = await Promise.all(selectedCatalogProducts.map(async (product: any) => {
        if (!product?.id) return product;
        try {
          const detail = await inventoryService.getProduct(String(product.id));
          return { ...product, ...detail };
        } catch {
          // La tabla sigue siendo una fuente válida para exportar los campos
          // básicos si un detalle puntual no está disponible.
          return product;
        }
      }));
      const exportWarehouseIds = new Set(
        (stockWarehouseIds.length > 0 ? stockWarehouseIds : importWarehouseOptions.map((warehouse: any) => warehouse.id))
          .map((id) => String(id || '').trim())
          .filter(Boolean),
      );

      const priceListsByKey = new Map(importPriceLists.map((list) => [normalizePriceListImportKey(list.code), list]));
      importPriceLists.forEach((list) => priceListsByKey.set(normalizePriceListImportKey(list.name), list));
      const convertBaseAmount = (value: unknown) => {
        const amount = Number(value || 0);
        if (!Number.isFinite(amount)) return 0;
        const targetCurrency = String(importCurrency || baseCurrency).toUpperCase();
        const sourceCurrency = String(baseCurrency || 'NIO').toUpperCase();
        if (targetCurrency === sourceCurrency) return amount;
        const rate = Number(importExchangeRate || exchangeRate || 1);
        return sourceCurrency === 'NIO' && targetCurrency === 'USD' ? amount / rate : amount * rate;
      };
      const getProductPrice = (product: any, list: Pick<PriceList, 'code' | 'name'>, variantId?: string) => {
        const item = (product.priceListItems || []).find((candidate: any) => {
          const candidateList = candidate.priceList || {};
          const listMatches = normalizePriceListImportKey(candidateList.code) === normalizePriceListImportKey(list.code)
            || normalizePriceListImportKey(candidateList.name) === normalizePriceListImportKey(list.name);
          return listMatches && (variantId ? String(candidate.variantId || '') === String(variantId) : !candidate.variantId);
        });
        if (!item) return '';
        return convertBaseAmount(item.basePrice ?? item.price);
      };
      const getVariantCost = (product: any, variant: any) => {
        const cost = variant?.costPrice !== null && variant?.costPrice !== undefined
          ? variant.costPrice
          : product.costPrice;
        return canViewInventoryCost && cost !== undefined && cost !== null ? convertBaseAmount(cost) : '';
      };
      const isCustomVariant = (product: any, variant: any) => {
        const productCode = String(product.code || '').trim().toLowerCase();
        return product.variants?.length > 1 || String(variant?.sku || '').trim().toLowerCase() !== productCode || String(variant?.name || '').trim().toLowerCase() !== 'estándar';
      };
      const customVariants = catalogProducts.flatMap((product) => (product.variants || []).filter((variant: any) => isCustomVariant(product, variant)).map((variant: any) => ({ product, variant })));
      const productHeaders = getCanonicalProductImportHeaders(importPriceLists, canViewInventoryCost);
      const productRows = catalogProducts.map((product) => [
        product.code || '',
        product.name || '',
        product.description || '',
        product.commercialNote || '',
        product.category?.name || product.category || '',
        product.unit || product.details?.unit || 'unidad',
        product.brand || product.details?.brand || '',
        customVariants.some(({ product: candidate }) => String(candidate.code || '').trim().toLowerCase() === String(product.code || '').trim().toLowerCase()) ? 'SI' : 'NO',
        importCurrency,
        ...importPriceLists.map((list) => getProductPrice(product, list)),
        ...(canViewInventoryCost ? [convertBaseAmount(product.costPrice)] : []),
        product.trackSeries ?? product.details?.trackSeries ?? false ? 'SI' : 'NO',
        // Se exporta en porcentaje para que la reimportación conserve el IVA.
        product.taxRate === undefined || product.taxRate === null ? '' : Number((Number(product.taxRate) > 1 ? Number(product.taxRate) : Number(product.taxRate) * 100).toFixed(2)),
      ]);
      const variantHeaders = ['Código producto', 'SKU variante', 'Nombre variante', ...(canViewInventoryCost ? ['Costo variante'] : [])];
      const variantRows = customVariants.map(({ product, variant }) => [
        product.code || '',
        variant.sku || '',
        variant.name || '',
        ...(canViewInventoryCost ? [getVariantCost(product, variant)] : []),
      ]);
      const attributeRows = customVariants.flatMap(({ variant }) => (Array.isArray(variant.attributes) ? variant.attributes : []).map((attribute: any) => [
        variant.sku || '',
        attribute.attributeName || attribute.name || '',
        attribute.value || '',
      ]));
      const priceRows = catalogProducts.flatMap((product) => (product.priceListItems || []).flatMap((item: any) => {
        const list = priceListsByKey.get(normalizePriceListImportKey(item.priceList?.code || item.priceList?.name));
        if (!list) return [];
        const variant = (product.variants || []).find((candidate: any) => String(candidate.id) === String(item.variantId || ''));
        const variantIsCustom = variant && isCustomVariant(product, variant);
        return [[variantIsCustom ? 'VARIANTE' : 'PRODUCTO', product.code || '', variantIsCustom ? variant.sku || '' : '', list.name, convertBaseAmount(item.basePrice ?? item.price)]];
      }));
      const stockRows = catalogProducts.flatMap((product) => (product.stockLevels || [])
        .filter((level: any) => !selectedBranchId || exportWarehouseIds.size === 0 || exportWarehouseIds.has(String(level.warehouseId || level.warehouse?.id || '').trim()))
        .map((level: any) => {
        const variant = (product.variants || []).find((candidate: any) => String(candidate.id) === String(level.variantId || ''));
        const variantIsCustom = variant && isCustomVariant(product, variant);
        const warehouse = level.warehouse?.name || importWarehouseOptions.find((candidate: any) => String(candidate.id) === String(level.warehouseId))?.name || '';
        return [product.code || '', variantIsCustom ? variant.sku : product.code || '', warehouse, Number(level.quantity || 0), Number(level.minStock || 0), level.maxStock ?? '', getVariantCost(product, variant), importCurrency, importCurrency === 'USD' ? Number(importExchangeRate || exchangeRate || 1) : 1];
      }));
      const appendSheet = (workbook: XLSX.WorkBook, name: string, rows: any[][]) => {
        const sheet = XLSX.utils.aoa_to_sheet(rows);
        sheet['!cols'] = rows[0].map((header) => ({ wch: Math.max(12, Math.min(30, String(header).length + 2)) }));
        XLSX.utils.book_append_sheet(workbook, sheet, name);
      };
      const workbook = XLSX.utils.book_new();
      appendSheet(workbook, 'Productos', [productHeaders, ...productRows]);
      appendSheet(workbook, 'Variantes', [variantHeaders, ...variantRows]);
      appendSheet(workbook, 'Atributos', [['SKU variante', 'Atributo', 'Valor'], ...attributeRows]);
      appendSheet(workbook, 'Precios', [['Alcance', 'Código producto', 'SKU variante', 'Lista', 'Precio'], ...priceRows]);
      appendSheet(workbook, 'Inventario', [['Código producto', 'SKU variante', 'Bodega', 'Stock inicial', 'Stock mínimo', 'Stock máximo', 'Costo entrada', 'Moneda costo', 'Tasa costo'], ...stockRows]);
      const guide = XLSX.utils.aoa_to_sheet([
        ['GUÍA · PRODUCTOS REGISTRADOS PARA IMPORTACIÓN'],
        ['Productos exportados', `Incluye ${catalogProducts.length} producto(s) ya registrados, con sus datos actuales, variantes, atributos, precios y existencias disponibles en el alcance seleccionado.`],
        ['Productos', 'Usa los campos de la creación actual: código/Sku, nombre, descripción, nota comercial, categoría, unidad, marca, variable, moneda, precios minorista/mayorista/distribuidor, costo y serie/IMEI. Las imágenes se cargan mediante ZIP/RAR.'],
        ['Listas de precios', importPriceLists.map((list) => list.name).join(' · ') || 'Sin listas configuradas'],
        ['Variantes', 'Registra una fila por SKU en Variantes y sus atributos en Atributos. Los productos simples usan su SKU padre.'],
        ['Stock', 'Registra una fila por SKU y bodega en Inventario. En productos con variantes, el padre no lleva stock propio.'],
        ['Costo', canViewInventoryCost ? `Registra los costos en ${importCurrency}.` : 'El costo no se captura porque tu rol no tiene permiso para verlo.'],
        ['Moneda', `Los valores numéricos deben registrarse en ${importCurrency}; no llevan símbolo dentro de la celda.`],
      ]);
      guide['!cols'] = [{ wch: 28 }, { wch: 120 }];
      XLSX.utils.book_append_sheet(workbook, guide, 'Guía de llenado');
      void previewWorkbook(workbook, 'productos_registrados_seleccionados.xlsx');
      toast.success(`Excel descargado con ${catalogProducts.length} producto(s)`);
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el Excel de productos seleccionados');
    }
  }, [baseCurrency, canViewInventoryCost, exchangeRate, importCurrency, importExchangeRate, importPriceLists, importWarehouseOptions, selectedBranchId, selectedCatalogProducts, selectedIds, stockWarehouseIds]);

  const handleDownloadTemplate = useCallback(() => {
    const wb = XLSX.utils.book_new();
    if (isServiceView) {
      const headers = ['Código', 'Nombre', 'Descripción', 'Nota comercial', 'Categoría', 'Unidad', 'Duración estimada (min)', 'Precio', 'Tasa IVA (%)', ...(canViewInventoryCost ? ['Costo del servicio'] : []), 'Disponible'];
      const sampleRow: any[] = ['SRV-001', 'Ejemplo de servicio', 'Descripción que aparecerá en ventas y documentos', 'Detalle comercial opcional', categories[0]?.name || 'Categoría de servicios', 'servicio', 60, 150, 0, ...(canViewInventoryCost ? [80] : []), 'SI'];
      const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
      ws['!cols'] = headers.map((header) => ({ wch: Math.max(12, Math.min(28, header.length + 2)) }));
      XLSX.utils.book_append_sheet(wb, ws, 'Servicios');
      const guide = XLSX.utils.aoa_to_sheet([
        ['GUÍA DE LLENADO · IMPORTACIÓN DE SERVICIOS'],
        ['Puedes importar servicios en cualquier momento. Revisa, normaliza y corrige la previsualización antes de confirmar.'],
        ['Campo', 'Regla'],
        ['Código', 'Obligatorio y único dentro de la sucursal.'],
        ['Nombre', 'Obligatorio.'],
        ['Descripción', 'Opcional. Texto descriptivo del servicio.'],
        ['Nota comercial', 'Opcional; máximo 100 caracteres. Se muestra en ventas y documentos.'],
        ['Categoría', 'Debe existir y ser de tipo servicio.'],
        ['Precio', 'Obligatorio. Es el precio base/Minorista del servicio. Después de importarlo puedes configurar precios propios para otras listas desde la vista Servicios.'],
        ['Tasa IVA (%)', 'Opcional. Indica 0 para exento o la tasa aplicable, por ejemplo 15.'],
        ['Importante', 'Los servicios pueden llevar IVA según la tasa indicada. No se vinculan a bodegas, no manejan stock y no tienen variantes.'],
        ['Imágenes', 'Las imágenes se cargan únicamente mediante ZIP/RAR y se vinculan por coincidencia exacta del código.'],
        ['Contabilidad', 'La importación de servicios no crea asiento de apertura porque no crea existencias físicas. El costo se conserva en el servicio y se contabiliza cuando corresponda en una venta.'],
      ]);
      guide['!cols'] = [{ wch: 36 }, { wch: 110 }];
      XLSX.utils.book_append_sheet(wb, guide, 'Guía de llenado');
      XLSX.writeFile(wb, 'plantilla_importacion_servicios.xlsx');
      toast.success('Plantilla descargada');
      return;
    }

    downloadCanonicalVariantImportTemplate({
      categoryName: categories[0]?.name || 'Categoría',
      warehouseName: importWarehouseOptions[0]?.name || '',
      priceLists: importPriceLists,
      currency: importCurrency,
      exchangeRate: importExchangeRate,
      canViewInventoryCost,
      locations: importWarehouseOptions.map((warehouse: any) => ({
        label: String(warehouse.name || '').trim(),
        type: 'BODEGA' as const,
      })).filter((location) => location.label),
      fileName: 'plantilla_importacion_productos_con_variantes.xlsx',
    });
    toast.success('Plantilla vacía de productos y variantes descargada');
  }, [categories, importWarehouseOptions, canViewInventoryCost, isServiceView, importCurrency, importExchangeRate, importPriceLists]);

  const handleDownloadImportErrors = useCallback(() => {
    const errors = importData.filter((row) => row._hasError || row._hasWarning).map((row) => ({
      [isServiceView ? 'Código' : 'Código/Sku']: row.code || '', Nombre: row.name || '', ...(isServiceView ? {
        Descripción: row.description || '',
        'Nota comercial': row.commercialNote || '',
        Categoría: row.category || '',
        Unidad: row.unit || '',
        'Duración estimada (min)': row.estimatedDuration ?? '',
        Precio: row.salePrice ?? '',
        'Tasa IVA (%)': row.taxRate === undefined || row.taxRate === null ? '' : Number(row.taxRate) * 100,
        ...(canViewInventoryCost ? { 'Costo del servicio': row.costPrice ?? '' } : {}),
        Disponible: row.isActive === false ? 'NO' : 'SI',
      } : {
        'Nota comercial': row.commercialNote || '',
        Categoría: row.category || '',
        Bodega: row.warehouse || '',
        ...(canViewInventoryCost ? { Costo: row.costPrice ?? '' } : {}),
      }),
      ...(!isServiceView ? Object.fromEntries(importPriceListsForView.map((list) => [`Precio ${list.name}`, row.prices?.[list.code] ?? ''])) : {}),
      Clasificación: row._hasError ? 'Error' : 'Advertencia', Detalle: row._errorMessage || row._warningMessage || 'Revisar fila',
    }));
    if (!errors.length) return;
    const ws = XLSX.utils.json_to_sheet(errors); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Incidencias'); XLSX.writeFile(wb, 'incidencias_importacion_inicial.xlsx');
    toast.success('Reporte de incidencias descargado');
  }, [importData, canViewInventoryCost, isServiceView, importPriceListsForView]);

  const validateImportRows = useCallback((rows: any[], entries = imageArchiveEntries, archiveName = imageArchiveFileName, categoryOptions = importCategoryOptions, warehouseOptions = importWarehouseOptions, indexesToValidate?: ReadonlySet<number>) => {
    const codeCounts = new Map<string, number>();
    const categoryNames = categoryOptions === importCategoryOptions
      ? importCategoryNames
      : new Set(categoryOptions.map((category: any) => String(category.name || '').trim().toLowerCase()));
    const warehouseNames = warehouseOptions === importWarehouseOptions
      ? importWarehouseNames
      : new Set(warehouseOptions.map((warehouse: any) => String(warehouse.name || '').trim().toLowerCase()));
    rows.forEach((row) => {
      const code = String(row.code || '').trim().toLowerCase();
      if (code) codeCounts.set(code, (codeCounts.get(code) || 0) + 1);
    });
    return rows.map((row, rowIndex) => {
      if (indexesToValidate && !indexesToValidate.has(rowIndex)) return row;
      const code = String(row.code || '').trim();
      const commercialNote = String(row.commercialNote || '').trim();
      const categoryOk = categoryNames.has(String(row.category || '').trim().toLowerCase());
      const categoryWillBeCreated = Boolean(String(row.category || '').trim())
        && (isServiceView || (!isServiceView && Boolean(row._advanced)));
      const cost = row.costPrice === '' || row.costPrice === undefined || row.costPrice === null ? undefined : Number(row.costPrice);
      const rawTaxRate = row.taxRate === '' || row.taxRate === undefined || row.taxRate === null
        ? (isServiceView ? undefined : 0.15)
        : Number(row.taxRate);
      const taxRate = rawTaxRate > 1 ? rawTaxRate / 100 : rawTaxRate;
      const invalidTaxRate = rawTaxRate !== undefined
        && (!Number.isFinite(Number(rawTaxRate)) || Number(rawTaxRate) < 0 || !Number.isFinite(Number(taxRate)) || Number(taxRate) > 1);
      const prices = row.prices || {};
      const servicePrice = row.salePrice === '' || row.salePrice === undefined || row.salePrice === null ? undefined : Number(row.salePrice);
      const priceEntries = isServiceView ? [['Precio', servicePrice] as const] : importPriceListsForView.map((list) => [`Precio ${list.name}`, prices[list.code]] as const);
      const suppliedPrices = priceEntries.filter(([, value]) => value !== undefined && value !== '' && value !== null);
      const invalidPrice = suppliedPrices.find(([, value]) => !Number.isFinite(Number(value)) || Number(value) < 0);
      const hasAtLeastOnePrice = suppliedPrices.some(([, value]) => Number.isFinite(Number(value)) && Number(value) >= 0);
      const missingPrices = priceEntries.filter(([, value]) => value === undefined || value === '' || value === null).map(([label]) => label);
      const advancedStockRows = !isServiceView && row._advanced && Array.isArray(row._stockRows) ? row._stockRows : [];
      const advancedStockIssue = advancedStockRows.find((stockRow: any) => {
        const stockSku = String(stockRow?.variantSku || stockRow?.productCode || '').trim();
        const stockQuantity = Number(stockRow?.quantity ?? 0);
        const stockWarehouse = String(stockRow?.warehouse || '').trim();
        return !stockSku
          || !Number.isFinite(stockQuantity)
          || stockQuantity < 0
          || !stockWarehouse
          || !warehouseNames.has(stockWarehouse.toLowerCase());
      });
      const advancedStockError = advancedStockIssue
        ? `Inventario ${String(advancedStockIssue.variantSku || advancedStockIssue.productCode || '').trim() || 'sin SKU'}: ${!String(advancedStockIssue.warehouse || '').trim() ? 'bodega requerida' : !warehouseNames.has(String(advancedStockIssue.warehouse || '').trim().toLowerCase()) ? 'bodega no encontrada' : !Number.isFinite(Number(advancedStockIssue.quantity ?? 0)) || Number(advancedStockIssue.quantity ?? 0) < 0 ? 'stock inicial inválido' : 'fila inválida'}`
        : '';
      // El lote y su vencimiento solo cuentan en filas con existencia.
      const advancedLotIssue = advancedStockRows.find((stockRow: any) => Number(stockRow?.quantity ?? 0) > 0
        && ((stockRow?.expirationDate && !/^\d{4}-\d{2}-\d{2}$/.test(stockRow.expirationDate))
          || (stockRow?.expirationDate && !String(stockRow?.lotNumber || '').trim())));
      const advancedLotError = advancedLotIssue
        ? `Inventario ${String(advancedLotIssue.variantSku || advancedLotIssue.productCode || '').trim()}: ${!/^\d{4}-\d{2}-\d{2}$/.test(advancedLotIssue.expirationDate) ? 'fecha de vencimiento inválida (usa DD/MM/AAAA)' : 'indica el lote de la fecha de vencimiento'}`
        : '';
      const advancedStockSummaryOnly = !isServiceView && Boolean(row._advanced) && Array.isArray(row._stockRows);
      const stock = Number(row.initialStock || 0);
       const warehouseName = String(row.warehouse || '').trim();
       const warehouseExists = advancedStockSummaryOnly || !warehouseName || warehouseNames.has(warehouseName.toLowerCase());
       const warehouseOk = advancedStockSummaryOnly
         ? !advancedStockError
         : warehouseExists && (stock <= 0 || Boolean(row.warehouseId || warehouseName));
       const errors = [
        !code ? 'SKU requerido' : codeCounts.get(code.toLowerCase())! > 1 ? 'SKU duplicado en la plantilla' : '',
        !String(row.name || '').trim() ? 'Nombre requerido' : '',
        Array.from(commercialNote).length > 100 ? 'Nota comercial supera 100 caracteres' : '',
        invalidTaxRate ? 'Tasa de IVA inválida' : '',
         !categoryOk && !categoryWillBeCreated ? 'Categoría no encontrada' : '',
         !isServiceView && canViewInventoryCost && cost !== undefined && (!Number.isFinite(cost) || cost < 0) ? 'Costo inválido' : '',
         isServiceView && cost !== undefined && (!Number.isFinite(cost) || cost < 0) ? 'Costo del servicio inválido' : '',
         isServiceView && row.estimatedDuration !== undefined && row.estimatedDuration !== '' && (!Number.isInteger(Number(row.estimatedDuration)) || Number(row.estimatedDuration) < 0) ? 'Duración estimada inválida' : '',
         isServiceView && (!Number.isFinite(servicePrice) || servicePrice < 0) ? 'Precio del servicio inválido' : '',
         invalidPrice ? `Precio ${invalidPrice[0]} inválido` : !hasAtLeastOnePrice ? 'Debe incluir al menos un precio de venta' : '',
         !isServiceView && (!Number.isFinite(stock) || stock < 0 ? 'Stock inicial inválido' : !warehouseExists ? 'Bodega no encontrada' : !warehouseOk ? 'Selecciona una bodega para el stock inicial' : ''),
         advancedStockError,
         advancedLotError,
       ].filter(Boolean);
       const imageStatus = archiveName ? (code && entries.has(productImageKey(code)) ? 'matched' : 'missing') : 'none';
      const warningParts = [
        ...(!isServiceView && missingPrices.length > 0 ? [`Sin precio: ${missingPrices.join(', ')}`] : []),
        ...(categoryWillBeCreated && !categoryOk ? [`La categoría "${String(row.category || '').trim()}" se creará al confirmar`] : []),
      ];
      return {
        ...row,
        code,
         name: String(row.name || '').trim(),
         description: String(row.description || '').trim(),
        commercialNote,
        taxRate,
        ...(isServiceView ? { estimatedDuration: row.estimatedDuration === undefined || row.estimatedDuration === '' ? undefined : Number(row.estimatedDuration) } : {}),
         ...(isServiceView ? { initialStock: 0, minStock: 0, warehouse: '', warehouseId: undefined } : {}),
         ...(canViewInventoryCost ? { costPrice: cost } : {}),
        salePrice: isServiceView ? servicePrice : getPrimaryImportPrice(prices),
        _hasError: errors.length > 0,
        _errorMessage: errors[0],
        _hasWarning: warningParts.length > 0,
        _warningMessage: warningParts.join(' · '),
        _imageStatus: imageStatus,
      };
    });
  }, [importCategoryOptions, importWarehouseOptions, importCategoryNames, importWarehouseNames, imageArchiveEntries, imageArchiveFileName, canViewInventoryCost, isServiceView, importPriceListsForView, getPrimaryImportPrice]);

  const handleFileSelected = useCallback(async (file: File) => {
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      toast.error('Selecciona un archivo Excel o CSV válido');
      return;
    }
    setImportProcessing(true);
    const nextImportBatchId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `catalog-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    setImportBatchId(nextImportBatchId);
    setPreviewLoading(true);
    setPreviewProgress(3);
    setSimilarImportGroups([]);
    setSimilarImportResolutions({});
    setSimilarImportResolvingKey(null);
    setSimilarImportAlertMode(null);
    setSimilarImportAlertOpen(false);
    try {
        const { rows: raw, sheets } = await parseSpreadsheetInWorker(file, undefined, true, (progress) => {
          setPreviewProgress(Math.min(84, Math.max(3, progress)));
        });
        setPreviewProgress(88);
        const normalizedSheetNames = Object.keys(sheets || {}).map((name) => normalizeImportHeader(name).replace(/ /g, ''));
        const hasAdvancedSheets = !isServiceView
          && normalizedSheetNames.includes('productos')
          && normalizedSheetNames.some((name) => ['variantes', 'atributos', 'precios', 'inventario'].includes(name));
        if (hasAdvancedSheets && sheets) {
          const catalog = parseVariantImportWorkbook(sheets, importPriceLists);
          const previewRows = buildVariantImportPreviewRows(catalog);
          const validated = validateImportRows(previewRows);
          setAdvancedImportCatalog(catalog);
          setImportData(validated);
          setImportFileName(file.name);
          setImportProgress(0);
          setPreviewProgress(100);
          toast.success(`${catalog.products.length} producto(s), ${catalog.variants.length} variante(s) y ${catalog.attributes.length} atributo(s) encontrados`);
          return;
        }
        setAdvancedImportCatalog(null);
        if (raw.length < 2) {
          toast.error('El archivo está vacío o no tiene datos');
          return;
        }
        const headers = raw[0].map((h: any) => normalizeImportHeader(h));
        const colMap: Record<string, number> = {};
        const aliases: Record<string, string[]> = {
          code: ['código / sku', 'código', 'codigo', 'code', 'sku'], name: ['nombre', 'name', 'producto'], description: ['descripción', 'descripcion', 'description'], category: ['categoría', 'categoria', 'category', 'cat'], taxRate: ['tasa iva', 'iva', 'tax rate'], brand: ['marca', 'brand'], estimatedDuration: ['duración estimada', 'duracion estimada'], servicePrice: ['precio', 'precio servicio', 'service price'], unit: ['unidad', 'unit', 'medida'], trackInventory: ['control de inventario', 'track inventory'], minStock: ['stock mínimo', 'stock minimo', 'min stock'], costPrice: ['costo', 'precio costo', 'cost price'], initialStock: ['stock inicial', 'initial stock', 'cantidad', 'qty'], warehouse: ['bodega', 'almacén', 'almacen', 'warehouse'], trackBatch: ['control de lotes', 'track batch'], trackSeries: ['control de series', 'track series'], attributes: ['atributos json', 'atributos', 'attributes'], retailPrice: ['precio minorista', 'minorista', 'retail price'], wholesalePrice: ['precio mayorista', 'mayorista', 'wholesale price'], distributorPrice: ['precio distribuidor', 'distribuidor', 'distributor price'],
        };
          aliases.commercialNote = ['nota comercial', 'nota', 'commercial note', 'commercialnote'];
          aliases.isActive = ['disponible', 'estado', 'activo', 'active', 'is active'];
        for (const [key, alts] of Object.entries(aliases)) {
          const normalizedAliases = alts.map((alias) => normalizeImportHeader(alias));
          const idx = headers.findIndex((header: string) => normalizedAliases.some((alias) => header === alias || header.startsWith(`${alias} `)));
          if (idx >= 0) colMap[key] = idx;
        }
        const dynamicPriceColumns = new Map<number, string>();
        for (let index = 0; index < headers.length; index += 1) {
          const header = headers[index];
          const list = !isServiceView && importPriceListsForView.find((candidate) => [
            normalizeImportHeader(`Precio ${candidate.name}`),
            normalizeImportHeader(candidate.name),
            normalizeImportHeader(candidate.code),
          ].includes(header));
          if (list) dynamicPriceColumns.set(index, list.code);
        }
        const parsed = raw.slice(1).filter((row: any[]) => row.some(cell => cell !== null && cell !== undefined && String(cell).trim() !== '')).map((row: any[]) => {
          const get = (key: string) => colMap[key] !== undefined ? row[colMap[key]] : undefined;
          const toNumber = (key: string) => get(key) === '' || get(key) === undefined ? undefined : Number(get(key));
          const prices: Record<string, number | undefined> = {};
          dynamicPriceColumns.forEach((priceCode, index) => {
            const value = row[index];
            prices[priceCode] = value === '' || value === undefined || value === null ? undefined : Number(value);
          });
          if (!isServiceView && dynamicPriceColumns.size === 0) {
            prices.RETAIL = toNumber('retailPrice');
            prices.WHOLESALE = toNumber('wholesalePrice');
            prices.DISTRIBUTOR = toNumber('distributorPrice');
          }
          let attributes: any = undefined;
          if (get('attributes')) { try { attributes = JSON.parse(String(get('attributes'))); } catch { attributes = String(get('attributes')); } }
          const servicePrice = get('servicePrice') === '' || get('servicePrice') === undefined || get('servicePrice') === null
            ? undefined
            : Number(get('servicePrice'));
          return {
            code: String(get('code') || '').trim(),
            name: String(get('name') || '').trim(),
            category: String(get('category') || '').trim(),
            itemType: catalogItemType,
            commercialNote: String(get('commercialNote') || '').trim(),
            description: String(get('description') || '').trim(), taxRate: toNumber('taxRate') ?? (catalogItemType === 'SERVICE' ? undefined : 0.15), isActive: !['NO', 'N', '0', 'FALSE', 'INACTIVO', 'NO DISPONIBLE'].includes(String(get('isActive') ?? 'SI').trim().toUpperCase()), brand: colMap.brand === undefined ? undefined : (String(get('brand') ?? '').trim() || null), estimatedDuration: toNumber('estimatedDuration'), trackInventory: String(get('trackInventory') || 'SI').toUpperCase() !== 'NO', trackBatch: String(get('trackBatch') || '').toUpperCase() === 'SI', attributes,
            unit: String(get('unit') ?? '').trim().toLowerCase(),
            salePrice: catalogItemType === 'SERVICE'
              ? servicePrice
              : Number(prices.RETAIL ?? prices.WHOLESALE ?? prices.DISTRIBUTOR ?? 0),
            costPrice: get('costPrice') === '' || get('costPrice') === undefined ? undefined : Number(get('costPrice')),
             initialStock: catalogItemType === 'SERVICE' ? 0 : Number(get('initialStock') || 0),
             minStock: catalogItemType === 'SERVICE' ? 0 : Number(get('minStock') || 0),
             warehouse: catalogItemType === 'SERVICE' ? '' : String(get('warehouse') || '').trim(), prices: catalogItemType === 'SERVICE' ? {} : prices,
          };
        });
        setPreviewProgress(94);
        setImportData(validateImportRows(parsed));
        setImportFileName(file.name);
        setImportProgress(0);
        setPreviewProgress(100);
        toast.success(`${parsed.length} registros encontrados`);
    } catch (err) {
          console.error('Parse error', err);
          toast.error('No se pudo leer el archivo. Asegúrate de que sea un .xlsx o .csv válido.');
    } finally {
      setImportProcessing(false);
      setPreviewLoading(false);
      setPreviewProgress(0);
    }
  }, [validateImportRows, catalogItemType, isServiceView, importPriceLists, importPriceListsForView]);

  const handleClearImportFile = useCallback(() => {
    if (importing || importProcessing || previewLoading || previewMounting) return;
    setImportPreviewOpen(false);
    setImportFileName('');
    setImportBatchId(null);
    setImportData([]);
    setAdvancedImportCatalog(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }, [importing, importProcessing, previewLoading, previewMounting]);

  const handleClearImageArchive = useCallback(() => {
    if (importing || importProcessing) return;
    setImageArchiveFileName('');
    setImageArchiveEntries(new Map());
    setImportData((current) => current.map((row) => ({ ...row, _imageStatus: 'none' })));
    if (imageArchiveInputRef.current) imageArchiveInputRef.current.value = '';
  }, [importing, importProcessing]);

  const handleImageArchiveSelected = useCallback(async (file: File) => {
    if (!PRODUCT_IMAGE_ARCHIVE_EXTENSIONS.test(file.name)) {
      toast.error('Selecciona un archivo ZIP o RAR válido');
      return;
    }
    setImportProcessing(true);
    try {
      const entries = await extractProductImageArchive(file);
      setImageArchiveEntries(entries);
      setImageArchiveFileName(file.name);
      setImportData((prev) => validateImportRows(prev, entries, file.name));
      toast.success(`${entries.size} imagen(es) válidas encontradas en el ${/\.rar$/i.test(file.name) ? 'RAR' : 'ZIP'}`);
    } catch (error) {
      console.error('Image archive parse error', error);
      toast.error('No se pudo leer el archivo de imágenes. Verifica que no esté protegido con contraseña ni dividido en volúmenes.');
    } finally {
      setImportProcessing(false);
    }
  }, [validateImportRows]);

  const buildImportSimilarityItems = useCallback((rows: any[], catalog: VariantImportCatalog | null) => rows.map((row) => ({
    code: row.code,
    name: row.name,
    description: row.description,
    brand: row.brand,
    categoryId: row.categoryId,
    categoryName: row.categoryName || row.category,
    attributes: row.attributes,
    variants: catalog?.variants
      .filter((variant) => String(variant.productCode || '').trim().toLowerCase() === String(row._sourceCode || row.code).trim().toLowerCase())
      .map((variant) => ({ sku: variant.sku, attributes: variant.attributes })),
  })), []);

  const checkImportSimilarity = useCallback(async (
    rows: any[],
    catalog: VariantImportCatalog | null,
    mode: SimilarityAlertMode,
    resolutions: SimilarityResolution[] = [],
  ) => {
    if (isServiceView) return [];
    const similarityItems = buildImportSimilarityItems(rows, catalog);
    if (similarityItems.length === 0) return [];
    const similarityResponse = await inventoryService.checkSimilarProducts(similarityItems);
    const unresolvedGroups = (similarityResponse?.matches || []).filter((group) => !similarityGroupHasResolution(group, resolutions));
    if (unresolvedGroups.length > 0) {
      setSimilarImportGroups(unresolvedGroups);
      setSimilarImportAlertMode(mode);
      setSimilarImportAlertOpen(true);
      toast.warning(`Se detectaron ${unresolvedGroups.length} posible(s) coincidencia(s) en la importación.`);
    }
    return unresolvedGroups;
  }, [buildImportSimilarityItems, isServiceView]);

  const handleOpenImportPreview = useCallback(() => {
    if (previewLoading || previewMounting || importProcessing || importing || importData.length === 0) return;
    setPreviewMounting(true);
    setPreviewProgress(8);
    setImportModalOpen(false);
    previewMountTimerRef.current = window.setTimeout(() => {
      previewMountTimerRef.current = null;
      setPreviewProgress(45);
      startTransition(() => setImportPreviewOpen(true));
      void checkImportSimilarity(importData, advancedImportCatalog, 'preview').catch((error: any) => {
        toast.warning(`No se pudo validar coincidencias: ${error?.message || 'intenta revisar la importación nuevamente.'}`);
      });
    }, 80);
  }, [advancedImportCatalog, checkImportSimilarity, importData, importProcessing, importing, previewLoading, previewMounting]);

  const handleImportPreviewReady = useCallback(() => {
    setPreviewProgress(100);
    if (previewFinishTimerRef.current !== null) window.clearTimeout(previewFinishTimerRef.current);
    previewFinishTimerRef.current = window.setTimeout(() => {
      previewFinishTimerRef.current = null;
      setPreviewMounting(false);
      setPreviewProgress(0);
    }, 180);
  }, []);

  const handleImportRowUpdate = (index: number, field: string, value: any) => {
    const currentRow = importData[index];
    if (field === 'code') {
      const previousCode = String(currentRow?.code || '').trim().toLowerCase();
      const nextCode = String(value || '').trim().toLowerCase();
      if (previousCode) importValidationAffectedCodesRef.current.add(previousCode);
      if (nextCode) importValidationAffectedCodesRef.current.add(nextCode);
    }
    const isAdvancedProduct = Boolean(advancedImportCatalog && !isServiceView && currentRow?._advanced);
    const isSimpleAdvancedProduct = Boolean(
      isAdvancedProduct
      && !(currentRow._hasVariants === true || Number(currentRow._variantCount || 0) > 0),
    );
    if (isAdvancedProduct && field === 'warehouse') {
      const sourceCode = String(currentRow._sourceCode || currentRow.code || '').trim().toLowerCase();
      setAdvancedImportCatalog((previous) => {
        if (!previous) return previous;
        return {
          ...previous,
          stock: previous.stock.map((stockRow) => String(stockRow.productCode || '').trim().toLowerCase() === sourceCode
            ? { ...stockRow, warehouse: String(value || '').trim() }
            : stockRow),
        };
      });
    }
    if (isSimpleAdvancedProduct && ['initialStock', 'minStock', 'warehouse'].includes(field)) {
      const sourceCode = String(currentRow._sourceCode || currentRow.code || '').trim().toLowerCase();
      setAdvancedImportCatalog((previous) => {
        if (!previous) return previous;
        const stock = previous.stock.map((stockRow) => {
          const productCode = String(stockRow.productCode || '').trim().toLowerCase();
          const variantSku = String(stockRow.variantSku || '').trim().toLowerCase();
          if (productCode !== sourceCode || variantSku !== sourceCode) return stockRow;
          return {
            ...stockRow,
            ...(field === 'initialStock' ? { quantity: value === '' ? 0 : Number(value) || 0 } : {}),
            ...(field === 'minStock' ? { minStock: value === '' ? 0 : Number(value) || 0 } : {}),
            ...(field === 'warehouse' ? { warehouse: String(value || '').trim() } : {}),
          };
        });
        return { ...previous, stock };
      });
    }
    setImportData((prev) => {
      const next = [...prev];
      const row = { ...next[index], prices: { ...(next[index].prices || {}) } };
      if (field === 'servicePrice') {
        row.salePrice = value === '' ? undefined : Number(value);
      } else if (field === 'serviceTaxRate') {
        const percent = value === '' ? undefined : Number(value);
        row.taxRate = percent === undefined || !Number.isFinite(percent) ? undefined : percent / 100;
      } else if (field.startsWith('price.')) {
        const priceCode = field.split('.')[1];
        row.prices[priceCode] = value === '' ? undefined : Number(value);
        row.salePrice = getPrimaryImportPrice(row.prices);
      } else {
        row[field] = value;
      }
      if (isAdvancedProduct && field === 'warehouse') {
        row._stockRows = (row._stockRows || []).map((stockRow: any) => ({ ...stockRow, warehouse: String(value || '').trim() }));
      }
      if (field === 'category') {
        const category = importCategoryByName.get(String(value).trim().toLowerCase());
        row.categoryId = category?.id;
      }
      if (field === 'warehouse') {
        const warehouse = importWarehouseByName.get(String(value).trim().toLowerCase());
        row.warehouseId = warehouse?.id;
      }
      next[index] = row;
      return next;
    });
    if (importValidationTimerRef.current !== null) window.clearTimeout(importValidationTimerRef.current);
    importValidationTimerRef.current = window.setTimeout(() => {
      setImportData((current) => {
        const indexesToValidate = new Set([index]);
        const changedCodeKeys = importValidationAffectedCodesRef.current;
        if (changedCodeKeys.size) {
          current.forEach((candidate, candidateIndex) => {
            if (changedCodeKeys.has(String(candidate.code || '').trim().toLowerCase())) indexesToValidate.add(candidateIndex);
          });
          changedCodeKeys.clear();
        }
        return validateImportRows(current, imageArchiveEntries, imageArchiveFileName, importCategoryOptions, importWarehouseOptions, indexesToValidate);
      });
      importValidationTimerRef.current = null;
    }, 260);
  };

  const handleImportStockWarehouseUpdate = useCallback((catalogIndex: number, warehouseName: string) => {
    const normalizedWarehouse = String(warehouseName || '').trim();
    setAdvancedImportCatalog((previous) => {
      if (!previous || !previous.stock[catalogIndex]) return previous;
      return {
        ...previous,
        stock: previous.stock.map((stockRow, index) => index === catalogIndex
          ? { ...stockRow, warehouse: normalizedWarehouse }
          : stockRow),
      };
    });
    setImportData((current) => validateImportRows(current.map((row) => ({
      ...row,
      _stockRows: Array.isArray(row._stockRows)
        ? row._stockRows.map((stockRow: any) => Number(stockRow.__catalogIndex) === catalogIndex
          ? { ...stockRow, warehouse: normalizedWarehouse }
          : stockRow)
        : row._stockRows,
    }))));
  }, [validateImportRows]);

  const handleImportConfirm = useCallback(() => {
    if (!canPerform(catalogPermissionModule, 'import')) {
      toast.error(`No tienes permiso para importar ${isServiceView ? 'servicios' : 'productos'}`);
      return;
    }
    const valid = importData.filter((row) => !row._hasError);
    if (valid.length === 0) {
      toast.error('No hay registros válidos para importar');
      return;
    }
    if (similarImportGroups.length > 0) {
      setSimilarImportAlertOpen(true);
      toast.warning('Resuelve las coincidencias pendientes antes de formalizar la importación.');
      return;
    }
    if (valid.length !== importData.length) {
      toast.warning(`Se omitirán ${importData.length - valid.length} fila(s) con errores. Las advertencias no impedirán la carga.`);
    }
    setInitialImportConfirmOpen(true);
  }, [catalogPermissionModule, canPerform, importData, isServiceView, similarImportGroups.length]);

  const uploadInitialImportImages = useCallback(async (rows: any[], onProgress?: (progress: number) => void) => {
    const imageRows = rows.filter((row) => imageArchiveEntries.has(productImageKey(row.code)));
    if (imageRows.length === 0) {
      onProgress?.(90);
      return;
    }
    const updates: Array<{ code: string; imageUrl: string }> = [];
    const failed: string[] = [];
    let cursor = 0;
    let completed = 0;
    const uploadWorker = async () => {
      while (cursor < imageRows.length) {
        const row = imageRows[cursor++];
        const imageFile = imageArchiveEntries.get(productImageKey(row.code));
        if (!imageFile) {
          completed += 1;
          onProgress?.(55 + Math.round((completed / imageRows.length) * 35));
          continue;
        }
        try {
          const uploaded = await storageService.uploadFile('product-image', imageFile, { folder: 'catalogo-inicial' });
          updates.push({ code: row.code, imageUrl: uploaded.uri });
        } catch {
          failed.push(String(row.code || row.name || 'Producto'));
        }
        completed += 1;
        onProgress?.(55 + Math.round((completed / imageRows.length) * 35));
      }
    };
    toast.info(`Catálogo guardado. Vinculando ${imageRows.length} imagen(es) antes de finalizar...`);
    try {
      // Cuatro tareas mantienen buen rendimiento en equipos modestos: la
      // compresión usa canvas y más concurrencia puede competir con el hilo
      // de renderizado sin acelerar proporcionalmente la red.
      await Promise.all(Array.from({ length: Math.min(4, imageRows.length) }, () => uploadWorker()));
      if (updates.length > 0) {
        await inventoryService.updateProductImages(updates);
      }
      onProgress?.(95);
      if (failed.length > 0) toast.warning(`${failed.length} imagen(es) no pudieron vincularse; los ${isServiceView ? 'servicios' : 'productos'} permanecen creados.`);
      else toast.success(`${updates.length} imagen(es) vinculada(s) correctamente.`);
    } catch (error) {
      console.error('No se pudieron vincular las imágenes de la importación inicial', error);
      toast.warning(`Los ${isServiceView ? 'servicios' : 'productos'} fueron creados, pero no se pudieron vincular todas las imágenes. Puedes reintentarlo desde carga masiva de imágenes.`);
    }
  }, [imageArchiveEntries, isServiceView]);

  const handleFinalInitialImport = useCallback(async (skipSimilarityCheck = false, resolutionList?: SimilarityResolution[]) => {
    if (!canPerform(catalogPermissionModule, 'import')) {
      toast.error(`No tienes permiso para importar ${isServiceView ? 'servicios' : 'productos'}`);
      return;
    }
    const valid = importData.filter((row) => !row._hasError);
    if (initialImportConfirmText !== 'IMPORTAR' || valid.length === 0) return;
    const effectiveSimilarityResolutions = resolutionList || Object.values(similarImportResolutions);
    if (!skipSimilarityCheck) {
      try {
        const unresolvedGroups = await checkImportSimilarity(valid, advancedImportCatalog, 'confirm', effectiveSimilarityResolutions);
        if (unresolvedGroups.length) {
          setInitialImportConfirmOpen(false);
          return;
        }
      } catch (error: any) {
        toast.warning(`Observación: ${error?.message || 'no se pudo validar si la importación contiene productos similares.'}`);
        return;
      }
    }
    setImporting(true);
    setImportProgress(10);
    const actionToken = beginNotificationAction();
    try {
      const categoryByName = new Map(importCategoryOptions.map((category: any) => [String(category.name || '').trim().toLowerCase(), category]));
       const warehouseByName = new Map(importWarehouseOptions.map((warehouse: any) => [String(warehouse.name || '').trim().toLowerCase(), warehouse]));
      const finalCodeBySource = new Map(valid.map((row) => [String(row._sourceCode || row.code).trim().toLowerCase(), String(row.code || '').trim()]));
      const items = valid.map((row) => {
        const cat = categoryByName.get(String(row.category || '').trim().toLowerCase());
        const warehouse = warehouseByName.get(String(row.warehouse || '').trim().toLowerCase());
        return {
          code: row.code,
          name: row.name,
          categoryId: cat?.id,
          category: row.category,
          commercialNote: row.commercialNote,
          description: row.description, taxRate: row.taxRate, ...(isServiceView ? {} : { brand: row.brand }), estimatedDuration: row.estimatedDuration, trackInventory: row.trackInventory, trackBatch: row.trackBatch, attributes: row.attributes,
          unit: String(row.unit ?? '').trim(),
          ...(canViewInventoryCost ? { costPrice: row.costPrice } : {}),
           ...(isServiceView ? {} : { initialStock: row.initialStock, minStock: row.minStock || 0, warehouseId: warehouse?.id }),
           prices: isServiceView ? undefined : row.prices,
           price: row.salePrice,
           trackSeries: Boolean(row.trackSeries),
           isActive: row.isActive !== false,
         };
       });
       const advancedCatalogPayload = advancedImportCatalog && !isServiceView
         ? {
             ...advancedImportCatalog,
             products: valid.map((row) => {
               const category = categoryByName.get(String(row.category || '').trim().toLowerCase());
               return {
                 ...row,
                 code: row.code,
                 name: row.name,
                 categoryId: category?.id,
                 itemType: 'PRODUCT',
                 costPrice: canViewInventoryCost ? row.costPrice : undefined,
               };
             }),
             variants: advancedImportCatalog.variants
               .filter((variant) => finalCodeBySource.has(String(variant.productCode || '').trim().toLowerCase()))
               .map((variant) => ({
                 ...variant,
                 productCode: finalCodeBySource.get(String(variant.productCode || '').trim().toLowerCase()) || variant.productCode,
               })),
             prices: [
               ...advancedImportCatalog.prices
                 .filter((price) => isStandardProductPriceListCode(price.priceListCode) && String(price.scope).toUpperCase() === 'VARIANT' && finalCodeBySource.has(String(price.productCode || '').trim().toLowerCase()))
                 .map((price) => ({
                   ...price,
                   productCode: finalCodeBySource.get(String(price.productCode || '').trim().toLowerCase()) || price.productCode,
                 })),
               ...valid.flatMap((row) => Object.entries(row.prices || {})
                 .filter(([, value]) => value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value)) && Number(value) >= 0)
                 .map(([priceListCode, value]) => ({ scope: 'PRODUCT' as const, productCode: row.code, priceListCode, price: Number(value) }))),
             ],
             stock: advancedImportCatalog.stock
               .filter((stock) => !stock.productCode || finalCodeBySource.has(String(stock.productCode).trim().toLowerCase()))
               .map((stock) => {
                 const warehouse = warehouseByName.get(String(stock.warehouse || '').trim().toLowerCase());
                 return {
                   ...stock,
                   productCode: stock.productCode ? finalCodeBySource.get(String(stock.productCode).trim().toLowerCase()) || stock.productCode : undefined,
                   warehouseId: warehouse?.id,
                 };
               }),
           }
           : null;
        const catalogCurrencies = advancedCatalogPayload
          ? [...new Set(advancedCatalogPayload.products
            .map((product: any) => String(product.priceCurrency || '').trim().toUpperCase())
            .filter(Boolean))]
          : [];
        if (catalogCurrencies.length > 1) {
          throw new Error('La plantilla debe usar una sola moneda para todos los productos.');
        }
        const effectiveImportCurrency = catalogCurrencies[0] || importCurrency;
        if (!isServiceView) {
          const stockWarehouseIds = [...new Set((advancedCatalogPayload
            ? advancedCatalogPayload.stock
              .filter((stock: any) => Number(stock.quantity ?? 0) > 0)
              .map((stock: any) => String(stock.warehouseId || '').trim())
            : items
              .filter((item: any) => Number(item.initialStock ?? 0) > 0)
              .map((item: any) => String(item.warehouseId || '').trim()))
            .filter(Boolean))];
          if (stockWarehouseIds.length > 0) {
            const accountingResponse = await inventoryService.previewProductStockAccounting(stockWarehouseIds);
            const accountingPreview = (accountingResponse as any)?.data || accountingResponse;
            if (!accountingPreview?.ready) {
              const message = Array.isArray(accountingPreview?.errors) && accountingPreview.errors.length > 0
                ? accountingPreview.errors.join(' ')
                : 'Completa la configuración contable de Inventario y de las bodegas antes de importar stock.';
              throw new Error(message);
            }
          }
        }
        setImportProgress(25);
       const results = isServiceView
         ? await inventoryService.importServices({ items, currency: importCurrency, exchangeRate: importExchangeRate, reimportMode: initialImportReimportMode, confirmText: 'IMPORTAR' })
         : advancedCatalogPayload
           ? await inventoryService.importInitialCatalog({ catalog: advancedCatalogPayload, currency: effectiveImportCurrency, exchangeRate: importExchangeRate, priceListCode: 'RETAIL', createMissingAttributes: true, reimportMode: initialImportReimportMode, similarityResolutions: effectiveSimilarityResolutions, importBatchId: importBatchId || undefined, confirmText: 'IMPORTAR' })
           : await inventoryService.importInitialCatalog({ items, currency: importCurrency, exchangeRate: importExchangeRate, priceListCode: 'RETAIL', reimportMode: initialImportReimportMode, similarityResolutions: effectiveSimilarityResolutions, importBatchId: importBatchId || undefined, confirmText: 'IMPORTAR' });
      setImportProgress(55);
      await uploadInitialImportImages(valid, setImportProgress);
      setImportProgress(100);
      const resultErrors = Array.isArray(results.errors) ? results.errors : [];
      if (resultErrors.length) toast.warning('La importación terminó con incidencias. Revisa el detalle completo.');
      else toast.success(`Importación completada: ${valid.length} registro(s) procesado(s)`);
      completeNotificationAction(actionToken);
      setImportResults({ success: (results.success || 0) + (results.updatedProductCount || 0) + (results.updatedServiceCount || 0), skipped: (importData.length - valid.length) + (results.skipped || 0), failed: resultErrors.length, errors: resultErrors, warnings: results.warnings || [] });
      setImportModalOpen(false);
       setInitialImportConfirmOpen(false);
       setImportPreviewOpen(false);
       setInitialImportConfirmText('');
        setInitialImportReimportMode('REJECT');
        setSimilarImportGroups([]);
        setSimilarImportResolutions({});
        setSimilarImportResolvingKey(null);
        setSimilarImportAlertMode(null);
        setSimilarImportAlertOpen(false);
       setImportData([]);
      setAdvancedImportCatalog(null);
      setImportFileName('');
      setImportBatchId(null);
      setInitialImportCompleted(true);
      onRefresh();
    } catch (e: any) {
      const responseData = e?.data || e?.response?.data;
      if (responseData?.code === 'PRODUCT_SIMILAR_MATCH' && Array.isArray(responseData.matches) && responseData.matches.length > 0) {
        setSimilarImportGroups(responseData.matches);
        setSimilarImportAlertMode('confirm');
        setSimilarImportAlertOpen(true);
        setInitialImportConfirmOpen(false);
        toast.warning('La validación detectó otra coincidencia. Revisa la alerta antes de continuar.');
      } else {
        const message = getApiErrorMessage(e, 'No se pudo completar la importación.');
        setInitialImportConfirmOpen(false);
        setImportResults({ success: 0, skipped: valid.length, failed: 1, errors: [message] });
        toast.warning('La importación no se completó. Revisa el detalle completo.');
      }
      failNotificationAction(actionToken);
    } finally {
      setImporting(false);
      setImportProgress(0);
    }
  }, [importData, advancedImportCatalog, importCategoryOptions, importWarehouseOptions, importCurrency, importExchangeRate, initialImportConfirmText, initialImportReimportMode, importBatchId, onRefresh, canViewInventoryCost, uploadInitialImportImages, isServiceView, similarImportResolutions, catalogPermissionModule, canPerform, checkImportSimilarity]);

  const resolveImportSimilarity = useCallback(async (group: SimilarProductGroup, action: SimilarityResolution['action'], match?: SimilarProductMatch, variant?: NonNullable<SimilarProductMatch['variants']>[number]) => {
    const inputKey = normalizeSimilarityInputKey(group.inputKey);
    if (!inputKey) return;
    if (action === 'CREATE_NEW') {
      const exactSku = group.matches.some((candidate) => [candidate.code, candidate.sku, ...(candidate.variants || []).map((variant) => variant.sku)]
        .some((value) => normalizeSimilarityInputKey(value) === inputKey));
      if (exactSku) {
        toast.error('Ese SKU ya existe. Cambia el SKU o selecciona el producto existente.');
        return;
      }
    }
    if (action === 'USE_EXISTING' && !match?.id) {
      toast.error('Selecciona un producto válido para continuar.');
      return;
    }
    setSimilarImportResolvingKey(`${group.inputKey}:${action === 'USE_EXISTING' ? match?.id : 'CREATE_NEW'}`);
    const nextResolutions: Record<string, SimilarityResolution> = {
      ...similarImportResolutions,
      [inputKey]: { inputKey: group.inputKey, action, ...(match?.id ? { productId: match.id } : {}), ...(variant?.id ? { variantId: variant.id } : {}) },
    };
    const remainingGroups = similarImportGroups.filter((candidate) => normalizeSimilarityInputKey(candidate.inputKey) !== inputKey);
    setSimilarImportResolutions(nextResolutions);
    setSimilarImportGroups(remainingGroups);
    if (remainingGroups.length > 0) {
      setSimilarImportResolvingKey(null);
      return;
    }
    try {
      if (similarImportAlertMode === 'preview') {
        setSimilarImportAlertMode(null);
        setSimilarImportAlertOpen(false);
        toast.success('Coincidencias resueltas. Revisa la previsualización y confirma la importación cuando estés listo.');
      } else {
        toast.info('Coincidencias resueltas. Continuando con la importación…');
        await handleFinalInitialImport(true, Object.values(nextResolutions));
      }
    } finally {
      setSimilarImportResolvingKey(null);
    }
  }, [handleFinalInitialImport, similarImportAlertMode, similarImportGroups, similarImportResolutions]);

  const handleBulkImageArchiveSelected = useCallback(async (file: File) => {
    if (!PRODUCT_IMAGE_ARCHIVE_EXTENSIONS.test(file.name)) {
      toast.error('Selecciona un archivo ZIP o RAR válido');
      return;
    }
    setBulkImageProcessing(true);
    setBulkImageResults(null);
    try {
      const entries = await extractProductImageArchive(file);
      if (entries.size === 0) throw new Error('El archivo no contiene imágenes JPG, JPEG o PNG reconocibles.');
      const response = await inventoryService.getProducts({
        codes: Array.from(entries.keys()).join(','),
        type: 'PRODUCT',
        includeInactive: true,
        report: true,
        pageSize: Math.max(1, entries.size),
      } as any);
      const payload: any = response;
      const productsFromResponse = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.data?.data)
            ? payload.data.data
            : [];
      const productsBySku = new Map<string, any>(productsFromResponse.map((product: any) => [String(product.code || '').trim().toLowerCase(), product]));
      const matchedProducts = Array.from(entries.keys()).map((sku) => productsBySku.get(sku)).filter(Boolean);
      const missingSkus = Array.from(entries.keys()).filter((sku) => !productsBySku.has(sku));
      setBulkImageEntries(entries);
      setBulkImageFileName(file.name);
      setBulkImageProducts(matchedProducts);
      setBulkImageMissingSkus(missingSkus);
      toast.success(`${entries.size} imagen(es) reconocida(s); ${matchedProducts.length} producto(s) encontrado(s)`);
    } catch (error: any) {
      console.error('Bulk product image archive parse error', error);
      setBulkImageEntries(new Map());
      setBulkImageFileName('');
      setBulkImageProducts([]);
      setBulkImageMissingSkus([]);
      toast.error(error?.message || 'No se pudo preparar el archivo de imágenes');
    } finally {
      setBulkImageProcessing(false);
    }
  }, []);

  const handleClearBulkImageArchive = useCallback(() => {
    if (bulkImageProcessing || bulkImageUploading) return;
    setBulkImageFileName('');
    setBulkImageEntries(new Map());
    setBulkImageProducts([]);
    setBulkImageMissingSkus([]);
    setBulkImageResults(null);
    setBulkImageProgress(0);
    if (bulkImageInputRef.current) bulkImageInputRef.current.value = '';
  }, [bulkImageProcessing, bulkImageUploading]);

  const handleBulkImageUpload = useCallback(async () => {
    if (bulkImageUploading || bulkImageProducts.length === 0) return;
    setBulkImageUploading(true);
    setBulkImageProgress(0);
    const failed: string[] = [];
    const updates: Array<{ code: string; imageUrl: string }> = [];
    let cursor = 0;
    let completed = 0;
    const uploadWorker = async () => {
      while (cursor < bulkImageProducts.length) {
        const product = bulkImageProducts[cursor++];
        const sku = String(product.code || '').trim().toLowerCase();
        const imageFile = bulkImageEntries.get(sku);
        try {
          if (!imageFile) throw new Error('Imagen no encontrada');
          const uploaded = await storageService.uploadFile('product-image', imageFile, { folder: product.id });
          updates.push({ code: product.code, imageUrl: uploaded.uri });
        } catch (error) {
          console.error(`No se pudo actualizar la imagen del producto ${product.code}`, error);
          failed.push(String(product.code || product.name || 'Producto'));
        } finally {
          completed += 1;
          setBulkImageProgress(Math.round((completed / bulkImageProducts.length) * 90));
        }
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(4, bulkImageProducts.length) }, () => uploadWorker()));
      if (updates.length > 0) {
        await inventoryService.updateProductImages(updates);
        setBulkImageProgress(100);
        onRefresh();
      }
      setBulkImageResults({ updated: updates.length, failed });
      if (failed.length === 0) toast.success(`${updates.length} imagen(es) actualizada(s) correctamente`);
      else toast.warning(`${updates.length} imagen(es) actualizada(s) y ${failed.length} con incidencia`);
    } finally {
      setBulkImageUploading(false);
    }
  }, [bulkImageUploading, bulkImageProducts, bulkImageEntries, onRefresh]);

  return (
    <>
      <Card data-import-preview-shell={importPreviewOpen ? 'true' : undefined} className={importPreviewOpen ? `fixed inset-y-0 right-0 left-0 z-40 flex h-dvh min-h-0 w-auto max-w-none flex-col overflow-hidden rounded-none border-0 bg-background p-3 shadow-none sm:p-6 ${isSidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-[270px]'}` : 'rounded-xl border bg-card p-4'}>
      {importPreviewOpen ? (
        <ImportPreviewPage
          importData={importData}
          advancedCatalog={advancedImportCatalog}
          importFileName={importFileName}
          importCurrency={importCurrency}
          categoryOptions={importCategoryOptions}
          warehouseOptions={importWarehouseOptions}
          importing={importing}
          importProgress={importProgress}
          onRowUpdate={handleImportRowUpdate}
          onStockWarehouseUpdate={handleImportStockWarehouseUpdate}
          onDownloadErrors={handleDownloadImportErrors}
          onCreateCategory={(index, value) => {
            setPendingCategoryRowIndex(index);
            setNewCategoryName(value);
            setNewCategoryDescription('');
            setCategoryModalOpen(true);
          }}
          canCreateCategory={canPerform('INVENTORY_ATTRIBUTES', 'create')}
          canViewInventoryCost={canViewInventoryCost}
          onConfirm={handleImportConfirm}
          similarityPendingCount={similarImportGroups.length}
          onReviewSimilarities={() => setSimilarImportAlertOpen(true)}
          onBack={() => {
            if (previewMountTimerRef.current !== null) window.clearTimeout(previewMountTimerRef.current);
            if (previewFinishTimerRef.current !== null) window.clearTimeout(previewFinishTimerRef.current);
            setPreviewMounting(false);
            setPreviewProgress(0);
            setImportPreviewOpen(false);
            setSimilarImportGroups([]);
            setSimilarImportResolutions({});
            setSimilarImportResolvingKey(null);
            setSimilarImportAlertMode(null);
            setSimilarImportAlertOpen(false);
            setImportModalOpen(true);
          }}
          onReady={handleImportPreviewReady}
          isService={isServiceView}
          priceLists={importPriceListsForView}
        />
      ) : (
        <>
      {/* ─── Encabezado + KPIs ─── */}
      <div className="mb-4" data-tour="inventory-products-title">
        <div className="mb-3 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title">{isServiceView ? 'Servicios' : 'Productos y existencias'}</h2><Button type="button" size="icon" variant="ghost" data-tutorial-trigger="true" aria-label={`Cómo usar la vista de ${isServiceView ? 'servicios' : 'productos'}`} title={`Cómo usar la vista de ${isServiceView ? 'servicios' : 'productos'}`} className="size-8 shrink-0 rounded-lg text-muted-foreground" onClick={() => setShowTutorial(true)}>
          <CircleHelp className="size-4" />
        </Button><Button type="button" size="icon" variant="ghost" onClick={onRefresh} disabled={isRefreshing} className="size-8 shrink-0 rounded-lg text-muted-foreground" aria-label={`Actualizar ${isServiceView ? 'servicios' : 'productos'}`} title={`Actualizar ${isServiceView ? 'servicios' : 'productos'}`}><RefreshCw className={`size-4 ${isRefreshing ? 'animate-spin' : ''}`} /></Button></div>
            <p className="mt-1 text-xs font-medium text-muted-foreground">{isServiceView ? 'Catálogo de servicios' : `${displayWarehouseOptions.length} bodegas visibles`}</p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4" data-tour="inventory-products-kpis">
        {inventoryKpis.map((item) => (
            <SalesKpiCard
              key={item.title}
              title={item.title}
              value={resolvedSummaryProducts ? item.value : '—'}
              icon={item.icon}
              color={item.color}
              bg={item.bg}
              kind={item.kind}
              sub={'sub' in item ? (item as any).sub : undefined}
              active={'filter' in item ? stockFilter === item.filter : false}
              onClick={'filter' in item ? () => {
                const nextFilter = item.filter;
                setStockFilter(nextFilter);
                const statusParam = nextFilter === 'all' ? '' : nextFilter;
                setLocalStockStatusFilter(statusParam);
                onStockStatusChange?.(statusParam);
              } : undefined}
            />
          ))}
        </div>
        <KpiSummaryNotice loading={summaryLoading} error={summaryError} />
        {stockFilter === 'expiring' && !isServiceView && (
          <div className="mt-4 overflow-hidden rounded-2xl border border-amber-500/30 bg-amber-500/5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 px-4 py-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-700">Control FEFO</p>
                <h3 className="text-sm font-black">Lotes vencidos o próximos a vencer</h3>
              </div>
              <span className="text-xs font-bold text-muted-foreground">{expiryLoading ? 'Calculando…' : `${expiryRows.length} lotes visibles`}</span>
            </div>
            {expiryRows.length > 0 ? <div className="divide-y divide-amber-500/10">
              {expiryRows.slice(0, 8).map((row: any) => <button key={`${row.id}-${row.lotId}`} type="button" onClick={() => setHighlightedProductId(row.productId)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-amber-500/10">
                <span className="min-w-0"><strong className="block truncate text-xs">{row.productName}</strong><small className="mt-0.5 block text-[10px] text-muted-foreground">Lote {row.lotNumber} · {row.warehouseName}</small></span>
                <span className={`shrink-0 text-[10px] font-black ${row.status === 'EXPIRED' ? 'text-red-600' : 'text-amber-700'}`}>{row.status === 'EXPIRED' ? 'Vencido' : `${Math.max(0, Number(row.daysToExpire || 0))} días`} · {formatCurrencyAmount(row.atRiskCost, row.currency || 'NIO')}</span>
              </button>)}
            </div> : <div className="px-4 py-4 text-xs text-muted-foreground">No hay lotes con existencias dentro del horizonte de 30 días.</div>}
          </div>
        )}
        {!isServiceView && selectedBranchId && (() => {
          const selectedBranch = (branches || []).find((b: any) => b.id === selectedBranchId) || null;
          const linkedWarehouses = displayWarehouseOptions.filter((w: any) => branchWarehouseIdSet.has(w.id));
          if (!selectedBranch && linkedWarehouses.length === 0) return null;
          return (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {selectedBranch && (
                <button
                  type="button"
                  onClick={() => setBranchDetail(selectedBranch)}
                  title="Ver detalle de la sucursal"
                  className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary transition-colors hover:bg-primary/15"
                >
                  <Store className="size-3 shrink-0" />
                  <span className="max-w-40 truncate">{selectedBranch.name}</span>
                </button>
              )}
              {linkedWarehouses.length > 0 && (
                <>
                  <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Bodegas vinculadas</span>
                  {linkedWarehouses.map((warehouse: any) => (
                    <button
                      key={warehouse.id}
                      type="button"
                      onClick={() => setWarehouseDetail(warehouse)}
                      title="Ver detalle de la bodega"
                      className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-muted/20 px-2.5 py-1 text-[11px] font-bold text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5"
                    >
                      <WarehouseIcon className="size-3 shrink-0 text-info" />
                      <span className="max-w-40 truncate">{warehouse.name}</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          );
        })()}
      </div>

      {/* ─── Contenedor de Filtros (Fijo, estilo Balance de Comprobación) ─── */}
      <div ref={catalogFiltersRef} className="mb-4 space-y-4 rounded-2xl border border-border/50 bg-muted/30 p-4 shadow-sm sm:p-5" data-tour="inventory-products-filters">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-muted-foreground">
            <span className="flex items-center gap-2 rounded-lg border border-border/30 bg-background/50 px-3 py-1.5 text-foreground">
              <Filter className="size-3.5 text-primary" /> Filtros
            </span>
            <span className="hidden text-[10px] font-medium normal-case tracking-normal text-muted-foreground/70 sm:inline">
              Filtra y personaliza el catálogo de {isServiceView ? 'servicios' : 'productos'}
            </span>
          </div>
          {activeProductFilterCount > 0 && (
            <Badge variant="secondary" className="text-[10px]">
              {activeProductFilterCount} filtro{activeProductFilterCount > 1 ? 's' : ''} activo{activeProductFilterCount > 1 ? 's' : ''}
            </Badge>
          )}
        </div>

        <div className="erp-toolbar-filter-group flex min-w-0 flex-wrap items-center gap-2" data-toolbar-role="filters">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/40" />
            <Input
              placeholder={`Buscar ${isServiceView ? 'servicio' : 'producto'} o SKU...`}
              className="h-10 w-full rounded-xl border-border/50 bg-background/50 pl-9 text-xs font-bold tracking-widest sm:w-80"
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); onSearchChange?.(e.target.value); }}
            />
          </div>

          {!isServiceView && (
            <div className="relative min-w-0 flex-1 sm:flex-none">
              <Combobox
                options={brandOptions.map((option) => ({
                  value: option.value,
                  label: option.label,
                  description: `${option.count} producto${option.count === 1 ? '' : 's'}`,
                }))}
                value={brandOptions.some((option) => option.value === effectiveBrandFilter.trim().toLowerCase())
                  ? effectiveBrandFilter.trim().toLowerCase()
                  : ''}
                onChange={(value) => { setLocalBrandFilter(value); onBrandChange?.(value); }}
                placeholder="Marca"
                searchPlaceholder="Buscar marca..."
                emptyMessage="No hay marcas ingresadas"
                contentClassName="w-[min(20rem,calc(100vw-2rem))]"
                className="h-10 w-full rounded-xl border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest sm:w-52"
              />
            </div>
          )}

          {!isServiceView && (
            <SingleWarehouseGate isFilter warehouses={displayWarehouseOptions} value={warehouseFilters.join(',')}>
              <MultiSelectFilter
                label="Bodegas"
                placeholder="Buscar bodegas..."
                searchable
                options={displayWarehouseOptions.map((w: any) => ({ value: w.id, label: w.name }))}
                selected={warehouseFilters}
                onChange={(value) => { setWarehouseFilters(value); onWarehouseChange?.(value); }}
                className="h-10 min-w-[8.5rem] rounded-xl border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest"
              />
            </SingleWarehouseGate>
          )}

          {!isServiceView && (
            <Select value={effectiveProductStatusFilter} onValueChange={(value) => { const nextValue = value as ProductStatusFilter; setLocalProductStatusFilter(nextValue); onProductStatusFilterChange?.(nextValue); }}>
              <SelectTrigger className="erp-filter-select h-10 min-w-[7.5rem] rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary" aria-label="Filtrar productos por estado"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="ALL">Estado</SelectItem>
                <SelectItem value="ACTIVE">Activos</SelectItem>
                <SelectItem value="INACTIVE">Inactivos</SelectItem>
              </SelectContent>
            </Select>
          )}

          {isServiceView && (
            <Select value={availabilityFilter} onValueChange={(value) => setAvailabilityFilter(value as typeof availabilityFilter)}>
              <SelectTrigger className="erp-filter-select h-10 min-w-[9.5rem] rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary" aria-label="Filtrar servicios por disponibilidad"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">Disponibilidad</SelectItem>
                <SelectItem value="available">Disponibles</SelectItem>
                <SelectItem value="unavailable">No disponibles</SelectItem>
              </SelectContent>
            </Select>
          )}

          {!isServiceView && (
            <Select value={effectiveUnitFilter || '__all__'} onValueChange={(value) => { const v = value === '__all__' ? '' : value; setLocalUnitFilter(v); onUnitChange?.(v); }}>
              <SelectTrigger className="erp-filter-select h-10 min-w-[7.5rem] rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary" aria-label="Filtrar productos por unidad"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="__all__">Unidad</SelectItem>
                {visibleUnitsFor(catalogOptions.units, effectiveUnitFilter).map((opt) => (<SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>))}
              </SelectContent>
            </Select>
          )}

          {!isServiceView && catalogOptions.classes.length > 0 && (
            <Select value={effectiveClassFilter || '__all__'} onValueChange={(value) => setLocalClassFilter(value === '__all__' ? '' : value)}>
              <SelectTrigger className="erp-filter-select h-10 min-w-[8.5rem] rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary" aria-label="Filtrar productos por clasificación"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="__all__">Clasificación</SelectItem>
                {catalogOptions.classes.filter((opt) => !opt.hidden || opt.value === effectiveClassFilter).map((opt) => (<SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>))}
              </SelectContent>
            </Select>
          )}

          {!isServiceView && canEditCatalogOptions && (
            <Button type="button" size="sm" variant="outline" className="h-10 shrink-0 rounded-xl px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => setCatalogOptionsOpen(true)} title="Editar, ocultar o agregar unidades de medida y clasificaciones">
              <Tags className="mr-2 size-4" /> Unidades y clasificación
            </Button>
          )}
          <CatalogOptionsDialog open={catalogOptionsOpen} onOpenChange={setCatalogOptionsOpen} />

          {!isServiceView && (
            <Select value={effectiveTaxRateFilter || '__all__'} onValueChange={(value) => { const v = value === '__all__' ? '' : value; setLocalTaxRateFilter(v); onTaxRateChange?.(v); }}>
              <SelectTrigger className="erp-filter-select h-10 min-w-[7.5rem] rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary" aria-label="Filtrar productos por impuesto"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="__all__">Impuesto</SelectItem>
                {TAX_OPTIONS.map((opt) => (<SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>))}
              </SelectContent>
            </Select>
          )}

          {!isServiceView && (
            <Select value={effectiveStockStatusFilter || '__all__'} onValueChange={(value) => { const v = value === '__all__' ? '' : value; setLocalStockStatusFilter(v); setStockFilter((v || 'all') as any); onStockStatusChange?.(v); }}>
              <SelectTrigger className="erp-filter-select h-10 min-w-[7.5rem] rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary" aria-label="Filtrar productos por stock"><SelectValue /></SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="__all__">Stock</SelectItem>
                <SelectItem value="available">Con stock</SelectItem>
                <SelectItem value="low">Bajo</SelectItem>
                <SelectItem value="out">Sin stock</SelectItem>
              </SelectContent>
            </Select>
          )}

          {!selectedBranchId && !isServiceView && (
            <label className="flex h-10 shrink-0 cursor-pointer select-none items-center gap-2 rounded-xl border border-border/50 bg-background/50 px-3" title="Mostrar todos los productos incluyendo los de bodegas sin sucursal">
              <Checkbox checked={showAllWarehouseProducts} onCheckedChange={(checked) => setShowAllWarehouseProducts(checked !== false)} className="size-4" />
              <span className="whitespace-nowrap text-[10px] font-black uppercase tracking-widest text-muted-foreground">Todas las bodegas</span>
            </label>
          )}

          {(warehouseFilters.length > 0 || searchTerm || stockFilter !== 'all' || availabilityFilter !== 'all' || (!isServiceView && effectiveProductStatusFilter !== 'ALL') || effectiveUnitFilter || effectiveBrandFilter || effectiveTaxRateFilter || effectiveStockStatusFilter || !showAllWarehouseProducts) && (
            <Button variant="outline" size="sm" className="h-10 shrink-0 rounded-xl border-border/50 bg-background/50 px-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground" onClick={() => {
              setSearchTerm(''); setCategoryFilters([]); setWarehouseFilters([]); onSearchChange?.(''); onCategoryChange?.([]); onBrandChange?.(''); setLocalBrandFilter(''); onWarehouseChange?.([]); setStockFilter('all'); setAvailabilityFilter('all'); setLocalProductStatusFilter('ALL'); onProductStatusFilterChange?.('ALL'); setLocalUnitFilter(''); onUnitChange?.(''); setLocalTaxRateFilter(''); onTaxRateChange?.(''); setLocalStockStatusFilter(''); onStockStatusChange?.(''); setShowAllWarehouseProducts(true);
            }}>
              <X className="mr-2 size-4" /> Limpiar
            </Button>
          )}
        </div>
      </div>

      {/* ─── Acciones secundarias y primarias ─── */}
      <div className="erp-list-toolbar mb-4 flex flex-wrap items-center justify-start gap-2" data-tour="inventory-products-actions">
        {!isServiceView && digitalCatalogEnabled && canPerform('INVENTORY_PRODUCTS', 'view') && (
          <>
            <Button type="button" size="sm" className="h-10 shrink-0 rounded-xl bg-primary px-4 text-[10px] font-black uppercase tracking-widest text-primary-foreground" onClick={() => setDigitalCatalogOpen(true)}>
              <Store className="mr-2 size-4" />Catálogo digital
            </Button>
            {digitalCatalogOpen && <DigitalCatalogDialog open={digitalCatalogOpen} onOpenChange={setDigitalCatalogOpen} />}
          </>
        )}
<div className="erp-toolbar-primary-group flex w-full min-w-0 flex-wrap items-center justify-start gap-2 sm:w-auto sm:justify-end">
            <ViewLayoutSelect preferenceKey="inventory.products"
              value={layoutMode}
              onChange={setLayoutMode}
              ariaLabel={`Elegir distribución de ${isServiceView ? 'servicios' : 'productos'}`}
              dataTour="inventory-products-layout"
            />
            {effectiveLayoutMode === 'table' && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-w-0 flex-1 gap-2 rounded-xl font-bold sm:flex-none"
                    title="Personalizar visibilidad de columnas de la tabla"
                  >
                    <Columns className="size-4 text-primary" />
                    Columnas
                    <ChevronDown className="size-3.5 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-64 rounded-2xl p-2 space-y-1">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-border/50">
                    <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      Columnas Visibles
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        className="text-[10px] font-bold text-primary hover:underline"
                        onClick={(e) => {
                          e.preventDefault();
                          const allTrue: Record<string, boolean> = {};
                          COLUMN_DEFINITIONS.forEach((col: any) => { allTrue[col.key] = true; });
                          setVisibleColumns(allTrue);
                        }}
                      >
                        Mostrar todas
                      </button>
                      <span className="text-[10px] text-muted-foreground">•</span>
                      <button
                        type="button"
                        className="text-[10px] font-bold text-muted-foreground hover:text-foreground hover:underline"
                        onClick={(e) => {
                          e.preventDefault();
                          const basicKeys = new Set(['code', 'name', 'brand', 'stock', 'price', 'priceStatus']);
                          const minimal: Record<string, boolean> = {};
                          COLUMN_DEFINITIONS.forEach((col: any) => { minimal[col.key] = basicKeys.has(col.key); });
                          setVisibleColumns(minimal);
                        }}
                      >
                        Solo básicas
                      </button>
                    </div>
                  </div>

                  <div className="max-h-72 overflow-y-auto py-1 space-y-0.5">
                    {COLUMN_DEFINITIONS.filter((col: any) => {
                      if (col.productOnly && isServiceView) return false;
                      if (col.costOnly && !canViewInventoryCost) return false;
                      return true;
                    }).map((col: any) => {
                      const isChecked = visibleColumns[col.key] !== false;
                      return (
                        <DropdownMenuItem
                          key={col.key}
                          onSelect={(e) => e.preventDefault()}
                          onClick={() => toggleColumnVisibility(col.key)}
                          className="flex items-center gap-2.5 text-xs font-semibold rounded-xl cursor-pointer px-2 py-1.5 hover:bg-muted"
                        >
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={() => toggleColumnVisibility(col.key)}
                            className="size-4 rounded border-primary/40 data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                          />
                          <span className="flex-1 select-none">{col.label}</span>
                        </DropdownMenuItem>
                      );
                    })}
                  </div>

                  <DropdownMenuSeparator className="my-1" />
                  <DropdownMenuItem
                    className="text-xs font-bold text-primary justify-center rounded-xl cursor-pointer py-1.5"
                    onSelect={(e) => e.preventDefault()}
                    onClick={() => {
                      setVisibleColumns(DEFAULT_VISIBLE_COLUMNS);
}}
                  >
                    Restablecer por defecto
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {onExport && canPerform(catalogPermissionModule, 'export') && (
              <ExportMenu onPdf={(paperFormat) => void handleProductPdfExport(paperFormat)} onExcel={openProductExportDialog} className="min-w-0 flex-1 rounded-xl font-bold sm:flex-none" label="Exportar" />
            )}
          </div>
        {canPerform(catalogPermissionModule, 'import') && (
          <Button type="button" size="sm" variant="outline" className="h-10 shrink-0 rounded-xl border-primary/40 bg-background/50 px-3 text-[10px] font-black uppercase tracking-widest text-primary hover:bg-primary/10" onClick={() => setInitialImportIntroOpen(true)} title={`Importar ${isServiceView ? 'servicios' : 'el catálogo inicial'} desde una plantilla`}>
            <Upload className="mr-2 size-4" /> Importar
          </Button>
        )}
        {!isServiceView && canPerform(catalogPermissionModule, 'edit') && (
          <Button type="button" size="sm" variant="outline" className="h-10 shrink-0 rounded-xl border-border/50 bg-background/50 px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => setBulkImageModalOpen(true)} title="Actualizar imágenes masivamente por SKU">
            <ImageIcon className="mr-2 size-4" /> Imágenes
          </Button>
        )}
        {!isServiceView && selectedIds.size === 0 && canCreatePurchaseRequest && (
          <Button type="button" size="sm" variant="outline" aria-label="Solicitar compra" title="Crear una solicitud de compra desde inventario" className="h-10 shrink-0 rounded-xl border-primary/40 bg-background/50 px-3 text-[10px] font-black uppercase tracking-widest text-primary hover:bg-primary/10" onClick={openLowStockSolicitud}>
            <PackageSearch className="mr-2 size-4" />Solicitar compra
          </Button>
        )}
        {!isServiceView && canPerform(catalogPermissionModule, 'export') && (
          <Button type="button" size="sm" variant="outline" className="h-10 shrink-0 rounded-xl border-border/50 bg-background/50 px-3 text-[10px] font-black uppercase tracking-widest" onClick={() => setLabelModalOpen(true)} title="Imprimir etiquetas con código de barras">
            <Barcode className="mr-2 size-4" /> Etiquetas
          </Button>
        )}
        {canPerform(catalogPermissionModule, 'create') && (
          <Button type="button" size="sm" data-toolbar-role="primary" className="h-10 shrink-0 rounded-xl border border-primary/20 bg-primary px-4 text-[10px] font-black uppercase tracking-widest text-primary-foreground shadow-xl shadow-primary/20 hover:bg-primary/90" onClick={() => onCreateProduct ? onCreateProduct() : setCreateModalOpen(true)}>
            <Plus className="mr-2 size-4" /> Nuevo
          </Button>
        )}
      </div>

      {!isServiceView && selectedCatalogProducts.length > 0 && (
        <section className="mb-4 min-w-0 rounded-2xl border border-primary/25 bg-primary/[0.04] p-3" aria-labelledby="inventory-selected-products-title">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div id="inventory-selected-products-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-primary">
                <Check className="size-4 shrink-0" /> Productos seleccionados
                <Badge variant="secondary" className="text-[10px]">{selectedIds.size}</Badge>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">La selección permanece aunque cambies la búsqueda, los filtros o la página. Puedes exportar sus datos actuales o continuar con la solicitud.</p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              {canCreatePurchaseRequest && <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg border-primary/40 px-2.5 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10" onClick={openSelectedSolicitud}>
                <PackageSearch className="mr-1.5 size-3.5" /> Solicitar compra
              </Button>}
            {canPerform(catalogPermissionModule, 'export') && <Button type="button" size="sm" variant="outline" aria-label="Exportar Excel de productos seleccionados" title="Exportar los productos seleccionados con sus datos actuales" className="h-8 rounded-lg border-primary/40 px-2.5 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10" onClick={() => void handleDownloadSelectedTemplate()}>
              <Download className="mr-1.5 size-3.5" /> Exportar Excel
            </Button>}
              <Button type="button" size="sm" variant="ghost" className="h-8 rounded-lg px-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground hover:text-destructive" onClick={clearSelectedProducts}>
                <X className="mr-1.5 size-3.5" /> Quitar todos
              </Button>
            </div>
          </div>
          <div className="mt-3 flex max-h-28 min-w-0 flex-wrap gap-2 overflow-y-auto pr-1" role="list" aria-label="Productos seleccionados">
            {selectedCatalogProducts.map((product: any) => (
              <div key={String(product.id)} role="listitem" className="flex min-w-0 max-w-full items-center gap-2 rounded-xl border border-primary/20 bg-background/80 px-2.5 py-1.5">
                <div className="min-w-0">
                  <span className="block max-w-[15rem] truncate text-[11px] font-bold" title={product.name}>{product.name || 'Producto sin nombre'}</span>
                  <span className="block max-w-[15rem] truncate font-mono text-[9px] text-muted-foreground" title={product.code || undefined}>{product.code || 'Sin código'}</span>
                </div>
                <button type="button" className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => removeSelectedProduct(product.id)} aria-label={`Quitar ${product.name || 'producto'} de la selección`} title="Quitar de la selección">
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Cards are selectable on wide screens and remain the compact layout below 1280px. */}
      <div className={`${effectiveLayoutMode === 'cards' ? '' : 'hidden'} max-w-full space-y-3`} data-tour="inventory-products-table">
        {paginatedProducts.length === 0 ? (
          <Card className="rounded-2xl border-border/40 p-6 text-center">
            <Package className="mx-auto mb-2 size-9 opacity-20" />
            <p className="font-medium">{products.length > 0 ? 'No hay coincidencias' : `No hay ${isServiceView ? 'servicios' : 'productos'} registrados`}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {products.length > 0 ? 'Cambia los filtros o busca otro nombre o código.' : isServiceView ? 'Agrega un servicio para comenzar.' : 'Los productos se administran desde compras, POS u otros módulos.'}
            </p>
          </Card>
        ) : paginatedProducts.map((product) => {
          const status = getStockStatus(product);
          const warehousesForProduct = warehouseNamesForProduct(product);
          const costPrice = getProductInventoryValuation(product).costPrice;
          const maxStock = getProductMaxStock(product);
          const priceInfo = getPriceStatusInfo(product);
          return (
            <Card key={product.id} aria-busy={String(openingId) === String(product.id) || undefined} data-detail-opening={String(openingId) === String(product.id) ? 'true' : undefined} className={`min-w-0 overflow-hidden rounded-2xl border-border/40 p-4 shadow-sm ${selectedIds.has(String(product.id)) ? 'border-primary/50 bg-primary/[0.05]' : ''} ${highlightedProductId === product.id ? 'bg-primary/10 ring-2 ring-primary/60' : ''}`} onClick={() => openProductDetail(product)}>
              <div className="flex min-w-0 items-start gap-3">
                {!isServiceView && <button
                  type="button"
                  className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={(event) => { event.stopPropagation(); toggleSelect(product.id, product); }}
                  aria-pressed={selectedIds.has(String(product.id))}
                  aria-label={selectedIds.has(String(product.id)) ? `Quitar ${product.name} de la selección` : `Seleccionar ${product.name}`}
                  title={selectedIds.has(String(product.id)) ? 'Quitar de la selección' : 'Agregar a la selección'}
                >
                  {selectedIds.has(String(product.id)) ? <SquareCheckBig className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                </button>}
                <button
                  type="button"
                  className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  onClick={(event) => {
                    event.stopPropagation();
                    if (product.imageUrl) setExpandedProductImage({ src: product.imageUrl, alt: product.name });
                  }}
                  disabled={!product.imageUrl}
                  aria-label={product.imageUrl ? `Ver imagen de ${product.name}` : `${entityLabelCap} ${product.name} sin imagen`}
                >
                  <ProductThumbnail src={product.imageUrl} alt={product.name} size="md" />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="line-clamp-2 break-words font-semibold leading-tight" title={product.name}>{product.name}{String(openingId) === String(product.id) && <span role="status" className="ml-2 inline-flex shrink-0 items-center gap-1 text-[9px] font-black uppercase tracking-wider text-primary"><Loader2 className="size-3 animate-spin" /> Abriendo…</span>}</p>
                      {!isServiceView && hasProductVariants(product) && (
                        <span className="mt-0.5 block text-[9px] font-black uppercase tracking-wider text-primary">Variante</span>
                      )}
                      <p className="truncate font-mono text-xs text-muted-foreground">{product.code}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[9px] font-black uppercase">{isServiceView ? 'Servicio' : 'Producto'}</Badge>
                  </div>
                  <p className="mt-2 truncate text-xs text-muted-foreground">{product.category?.name || 'Sin categoría'}</p>
                  {!isServiceView && <>
                    <p className="mt-1 truncate text-xs text-muted-foreground"><span className="font-semibold">Marca:</span> {product.brand || product.details?.brand || '—'}</p>
                    <p className="truncate text-xs text-muted-foreground"><span className="font-semibold">Cliente:</span> {(product as any).brandCustomerName || (product as any).brandCustomer?.name || 'Sin asignar'}</p>
                  </>}
                  <p className="mt-1 max-w-full truncate text-xs text-muted-foreground" title={product.commercialNote || undefined}><span className="font-semibold">Nota:</span> {product.commercialNote || '—'}</p>
                  <div className="mt-3 grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-3 xl:grid-cols-4">
                     {isServiceView && <div>
                       <span className="text-muted-foreground">{isServiceView ? 'Precio' : 'Precio venta'}</span>
                       <CurrencyValuationAmount {...getServicePricePresentation(product)} className="font-bold" />
                     </div>}
                     {isServiceView && canViewInventoryCost && <div><span className="text-muted-foreground">Costo servicio</span><CurrencyValuationAmount amount={costPrice} sourceCurrency={baseCurrency} sourceExchangeRate={1} className="font-medium" /></div>}
                    {!isServiceView && <div>
                      <span className="text-muted-foreground">Existencias</span>
                      <p className={`font-bold tabular-nums ${getStockAlertColor(product)}`}>{formatInventoryQuantity(getProductStock(product))}</p>
                    </div>}
                    {!isServiceView && <>
                      <div className="min-w-0"><span className="text-muted-foreground">U. medida</span><p className="truncate font-medium">{product.unit || 'unidad'}</p></div>
                      <div><span className="text-muted-foreground">Mínimo</span><p className="font-bold tabular-nums">{formatInventoryQuantity(product.minStock || 0)}</p></div>
                      <div><span className="text-muted-foreground">Máximo</span><p className="font-bold tabular-nums">{formatInventoryQuantity(maxStock)}</p></div>
                       {canViewInventoryCost && <div><span className="text-muted-foreground">Precio costo</span><CurrencyValuationAmount amount={costPrice} sourceCurrency={(product as any).costCurrency || product.priceCurrency || baseCurrency} sourceExchangeRate={(product as any).costExchangeRate || product.priceExchangeRate} className="font-medium" /></div>}
                    </>}
                  </div>
                  {(visibleColumns.priceStatus !== false || visibleColumns.priceUpdatedAt !== false) && <div className="mt-3 grid min-w-0 grid-cols-1 gap-2 rounded-xl border border-border/40 bg-muted/15 p-3 sm:grid-cols-2">
                    {visibleColumns.priceStatus !== false && <div className="min-w-0">
                      <span className="block text-[10px] font-black uppercase tracking-wide text-muted-foreground">Estado del precio</span>
                      <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <Badge variant="outline" className={`max-w-full whitespace-normal break-normal text-[10px] font-bold ${priceInfo.badgeClass}`}>{priceInfo.label}</Badge>
                        {priceInfo.days < 999 && <span className="shrink-0 whitespace-nowrap text-[10px] text-muted-foreground">{priceInfo.days === 0 ? 'Actualizado hoy' : `Hace ${priceInfo.days} días`}</span>}
                      </div>
                    </div>}
                    {visibleColumns.priceUpdatedAt !== false && <div className="min-w-0">
                      <span className="block text-[10px] font-black uppercase tracking-wide text-muted-foreground">Última actualización</span>
                      <span className="mt-1 block whitespace-nowrap text-xs font-medium tabular-nums">{priceInfo.dateStr}</span>
                    </div>}
                  </div>}
                  {!isServiceView && <div className="mt-3 flex items-center gap-2 text-[10px] text-muted-foreground">
                    <span className="font-bold uppercase tracking-wider">IMEI</span>
                    <Badge variant="secondary" className="text-[9px]">{product.trackSerialNumbers ? 'Activo' : 'Inactivo'}</Badge>
                  </div>}
                  <div className="mt-3 flex min-w-0 items-center gap-2">
                    <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {isServiceView ? 'Estado' : 'Bodegas'}
                    </span>
                    <div className={`flex min-w-0 gap-1 ${isServiceView ? 'flex-wrap' : 'flex-col items-stretch'}`}>
                      {isServiceView ? (
                        <Badge variant="outline" className={product.isActive !== false ? 'bg-success/10 text-success border-success/20' : 'bg-destructive/10 text-destructive border-destructive/20'}>
                          {product.isActive !== false ? 'Disponible' : 'No disponible'}
                        </Badge>
                      ) : (
                        warehousesForProduct.length > 0
                          ? Array.from(new Set(warehousesForProduct)).map((name: any) => <Badge key={name} variant="secondary" title={name} className="w-full min-w-0 max-w-full !whitespace-normal break-words text-left text-[9px] leading-tight">{name}</Badge>)
                          : <span className="text-[10px] text-muted-foreground">-</span>
                      )}
                    </div>
                  </div>
                  {!isServiceView && status.label !== 'OK' && <Badge className={`mt-3 ${status.color} text-[10px]`}>{status.label}</Badge>}
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-1 border-t border-border/40 pt-3">
                {canConfigureServicePriceLists && <Button variant="ghost" size="icon" className="size-8 text-primary hover:bg-primary/10" title="Configurar listas de precios" aria-label={`Configurar listas de precios de ${product.name}`} onClick={(e) => { e.stopPropagation(); setServicePriceListProduct(product); }}><Tags className="size-3.5" /></Button>}
                {canPerform(catalogPermissionModule, 'edit') && <Button variant="ghost" size="icon" className="size-8" title={`Editar ${entityLabel}`} aria-label={`Editar ${entityLabel}`} onClick={(e) => { e.stopPropagation(); setModalProduct(product); }}><Pencil className="size-3.5" /></Button>}
                {product.isVariable && canPerform(catalogPermissionModule, 'read') && (
                  (canPerform(catalogPermissionModule, 'create') || canPerform(catalogPermissionModule, 'edit') || canPerform(catalogPermissionModule, 'delete'))
                ) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-primary hover:bg-primary/10"
                    title="Gestionar variantes"
                    aria-label="Gestionar variantes"
                    onClick={(e) => { e.stopPropagation(); setVariantManagerProduct(product); }}
                  >
                    <Tag className="size-3.5" />
                  </Button>
                )}
                {canPerform(catalogPermissionModule, 'deactivate') && <Button
                  variant="ghost"
                  size="icon"
                  className={`size-8 ${product.isActive === false ? 'text-success hover:bg-success hover:text-success-foreground' : 'text-warning hover:bg-warning hover:text-warning-foreground hover:text-warning-foreground'}`}
                  title={product.isActive === false ? `Activar ${entityLabel}` : `Inactivar ${entityLabel}`}
                  aria-label={product.isActive === false ? `Activar ${entityLabel}` : `Inactivar ${entityLabel}`}
                  onClick={(e) => { e.stopPropagation(); handleToggleProductStatus(product); }}
                ><Ban className="size-3.5" /></Button>}
              </div>
            </Card>
          );
        })}
      </div>

      {/* Desktop table */}
      <div className={`${effectiveLayoutMode === 'table' ? '' : 'hidden'} min-w-0 max-w-full`} data-tour="inventory-products-table">
        <HorizontalTableScroller
          scrollRef={catalogTableScrollRef}
          className="min-w-0 max-w-full"
          tableClassName="overflow-x-auto overflow-y-clip scrollbar-overlay"
          verticalWheelBehavior="page"
          label="Desplazamiento horizontal · columna por columna"
        >
        <Table
          responsiveCards={false}
          containerClassName="w-max min-w-full max-w-none min-h-0 overflow-visible"
          className="table-fixed"
          data-catalog-table={isServiceView ? 'service' : 'product'}
          style={{ width: `${catalogTableWidth}px`, minWidth: '100%', maxWidth: 'none' }}
        >
          <TableHeader>
            <TableRow className="bg-muted/50 border-b border-border/50">
              <TableHead style={{ width: PRODUCT_TABLE_WIDTHS.selector, minWidth: PRODUCT_TABLE_WIDTHS.selector }}>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); toggleSelectAll(); }}
                  className="flex size-7 items-center justify-center rounded-md hover:bg-muted/60"
                  aria-pressed={allVisibleProductsSelected}
                  aria-label={allVisibleProductsSelected ? 'Quitar selección de los productos visibles' : 'Seleccionar todos los productos visibles'}
                  title={allVisibleProductsSelected ? 'Quitar selección de los productos visibles' : 'Seleccionar todos los productos visibles'}
                >
                  {allVisibleProductsSelected
                    ? <SquareCheckBig className="size-4 text-primary" />
                    : someVisibleProductsSelected
                      ? <span className="flex size-4 items-center justify-center rounded-[3px] border-2 border-primary text-primary"><Minus className="size-3" /></span>
                      : <Square className="size-4 text-muted-foreground" />
                  }
                </button>
              </TableHead>
               {visibleColumns.code !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.code, minWidth: PRODUCT_TABLE_WIDTHS.code }}><span className="inline-flex items-center gap-1">{isServiceView ? 'Código' : 'Código/Sku'}<ColumnFilterMenu label={isServiceView ? 'Código' : 'Código/Sku'} sort={colFilters.state.code?.sort || null} onSort={(sort) => colFilters.setSort('code', sort)} /></span></TableHead>}
              {visibleColumns.name !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.name, minWidth: PRODUCT_TABLE_WIDTHS.name }}><span className="inline-flex items-center gap-1">{isServiceView ? 'Servicio' : 'Nombre'}<ColumnFilterMenu label={isServiceView ? 'Servicio' : 'Nombre'} sort={colFilters.state.name?.sort || null} onSort={(sort) => colFilters.setSort('name', sort)} sortOptions={[{ value: 'asc', label: 'A → Z (alfabético)' }, { value: 'desc', label: 'Más recientes' }]} /></span></TableHead>}
              {!isServiceView && visibleColumns.stock !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.stock, minWidth: PRODUCT_TABLE_WIDTHS.stock }}><span className="inline-flex items-center gap-1">Stock<ColumnFilterMenu label="Stock" sort={colFilters.state.stock?.sort || null} onSort={(sort) => colFilters.setSort('stock', sort)} /></span></TableHead>}
              {isServiceView && canViewInventoryCost && visibleColumns.cost !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.cost, minWidth: PRODUCT_TABLE_WIDTHS.cost }}>Costo servicio</TableHead>}
              {!isServiceView && canViewInventoryCost && visibleColumns.cost !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.cost, minWidth: PRODUCT_TABLE_WIDTHS.cost }}>Precio Costo</TableHead>}
              {isServiceView && visibleColumns.price !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.price, minWidth: PRODUCT_TABLE_WIDTHS.price }}>Precio</TableHead>}
              {visibleColumns.warehouse !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: isServiceView ? PRODUCT_TABLE_WIDTHS.status : PRODUCT_TABLE_WIDTHS.warehouse, minWidth: isServiceView ? PRODUCT_TABLE_WIDTHS.status : PRODUCT_TABLE_WIDTHS.warehouse }}>{isServiceView ? 'Estado' : 'Bodegas'}</TableHead>}
              {visibleColumns.category !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.category, minWidth: PRODUCT_TABLE_WIDTHS.category }}><span className="inline-flex items-center gap-1">Categoría<ColumnFilterMenu label="Categoría" options={categoryOptions} selected={colFilters.state.category?.values || []} onSelect={(values) => colFilters.setValues('category', values)} sort={colFilters.state.category?.sort || null} onSort={(sort) => colFilters.setSort('category', sort)} /></span></TableHead>}
              {!isServiceView && visibleColumns.unit !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.unit, minWidth: PRODUCT_TABLE_WIDTHS.unit }}>U.Medida</TableHead>}
              {!isServiceView && visibleColumns.min !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.min, minWidth: PRODUCT_TABLE_WIDTHS.min }}>Min</TableHead>}
              {!isServiceView && visibleColumns.max !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.max, minWidth: PRODUCT_TABLE_WIDTHS.max }}>Max</TableHead>}
              {!isServiceView && visibleColumns.brand !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.brand, minWidth: PRODUCT_TABLE_WIDTHS.brand }}><span className="inline-flex items-center gap-1">Marca<ColumnFilterMenu label="Marca" options={brandOptions} selected={colFilters.state.brand?.values || []} onSelect={(values) => colFilters.setValues('brand', values)} sort={colFilters.state.brand?.sort || null} onSort={(sort) => colFilters.setSort('brand', sort)} /></span></TableHead>}
              {!isServiceView && visibleColumns.brandCustomer !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.brandCustomer, minWidth: PRODUCT_TABLE_WIDTHS.brandCustomer }}>Cliente</TableHead>}
              {visibleColumns.note !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.note, minWidth: PRODUCT_TABLE_WIDTHS.note }}>Nota comercial</TableHead>}
              {visibleColumns.priceUpdatedAt !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.priceUpdatedAt, minWidth: PRODUCT_TABLE_WIDTHS.priceUpdatedAt }}>Última Act. Precio</TableHead>}
              {visibleColumns.priceStatus !== false && <TableHead className="font-black text-[10px] uppercase tracking-widest" style={{ width: PRODUCT_TABLE_WIDTHS.priceStatus, minWidth: PRODUCT_TABLE_WIDTHS.priceStatus }}>Estado del Precio</TableHead>}
              <TableHead data-actions-column="compact" className="font-black text-[10px] uppercase tracking-widest text-right" style={{ width: PRODUCT_TABLE_WIDTHS.actions, minWidth: PRODUCT_TABLE_WIDTHS.actions }}>Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* New rows being edited */}
            {Array.from(editingRows.values())
              .filter(p => p.isNew)
              .map(product => renderEditableRow(product))}
            
            {/* Existing products */}
            {filteredData.length === 0 && editingRows.size === 0 ? (
              <TableRow>
                 <TableCell colSpan={99} className="text-center py-12 text-muted-foreground">
                  <Package className="size-10 mx-auto mb-2 opacity-20" />
                  <p className="font-medium">{products.length > 0 ? 'No hay coincidencias' : `No hay ${isServiceView ? 'servicios' : 'productos'} registrados`}</p>
                  <p className="text-sm">
                    {products.length > 0 ? 'Cambia los filtros o busca otro nombre o codigo.' : isServiceView ? 'Agrega un servicio para comenzar.' : 'Los productos se administran desde compras, POS u otros módulos.'}
                  </p>
                  {products.length > 0 && (
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        className="mt-4"
                                        onClick={() => {
                                          setSearchTerm('');
                                          setCategoryFilters([]);
                                          setWarehouseFilters([]);
                                          setStockFilter('all');
                                        }}
                                      >
                                        Limpiar filtros
                                      </Button>
                                    )}
                </TableCell>
              </TableRow>
            ) : (
              paginatedProducts.map((product) => {
                const isEditing = editingRows.has(product.id);
                if (isEditing) {
                  return renderEditableRow(editingRows.get(product.id)!);
                }
                
                const status = getStockStatus(product);
                const warehouseNames = warehouseNamesForProduct(product);
                const priceInfo = getPriceStatusInfo(product);
                 return (
                   <TableRow 
                      key={product.id} 
                      className={`group cursor-pointer hover:bg-muted/30 ${selectedIds.has(String(product.id)) ? 'bg-primary/[0.05]' : ''} ${highlightedProductId === product.id ? 'bg-primary/10 ring-2 ring-inset ring-primary/60' : ''}`}
                      aria-busy={String(openingId) === String(product.id) || undefined}
                      data-detail-opening={String(openingId) === String(product.id) ? 'true' : undefined}
                      onClick={() => openProductDetail(product)}
                      onDoubleClick={() => canPerform(catalogPermissionModule, 'edit') && setModalProduct(product)}
                     >
                     <TableCell className="w-10">
                       <button type="button" onClick={(e) => { e.stopPropagation(); toggleSelect(product.id, product); }} className="flex items-center justify-center size-7 rounded-md hover:bg-muted/60" aria-pressed={selectedIds.has(String(product.id))} aria-label={selectedIds.has(String(product.id)) ? `Quitar ${product.name} de la selección` : `Seleccionar ${product.name}`} title={selectedIds.has(String(product.id)) ? 'Quitar de la selección' : 'Agregar a la selección'}>
                         {selectedIds.has(String(product.id))
                           ? <SquareCheckBig className="size-4 text-primary" />
                           : <Square className="size-4 text-muted-foreground" />
                         }
                       </button>
                     </TableCell>
                     {visibleColumns.code !== false && <TableCell className="font-mono text-xs text-muted-foreground">{product.code}</TableCell>}
                    {visibleColumns.name !== false && <TableCell>
                      <div className="flex w-full min-w-0 items-center gap-2.5 overflow-hidden">
                        {product.imageUrl ? (
                          <button
                            type="button"
                            className="rounded-xl transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedProductImage({ src: product.imageUrl, alt: product.name });
                            }}
                            aria-label={`Ver imagen de ${product.name}`}
                            title="Ver imagen"
                          >
                            <ProductThumbnail src={product.imageUrl} alt={product.name} size="sm" />
                          </button>
                        ) : (
                          <ProductThumbnail src={undefined} alt={product.name} size="sm" />
                        )}
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <button
                            type="button"
                            className="block w-full min-w-0 whitespace-normal break-words text-left text-sm font-medium leading-snug line-clamp-2 hover:text-primary underline-offset-2 hover:underline"
                            onClick={(e) => {
                              e.stopPropagation();
                              openProductDetail(product);
                            }}
                          >
                            {product.name}
                          </button>
                          {!isServiceView && hasProductVariants(product) && (
                            <span className="mt-0.5 block text-[9px] font-black uppercase tracking-wider text-primary">Variante</span>
                          )}
                          <div className="mt-1 flex min-w-0 flex-wrap items-center gap-1">
                            {!isServiceView && Boolean(
                              product.trackSerialNumbers ||
                              product.serialTracking ||
                              product.serialNumberTracking ||
                              String(product.trackingType || '').toUpperCase() === 'SERIAL',
                            ) && (
                              <Badge variant="outline" className="text-[9px] font-black">IMEI</Badge>
                            )}
                            {!isServiceView && status.label !== 'OK' && (
                              <Badge className={`${status.color} text-[10px] px-1.5 py-0`}>{status.label}</Badge>
                            )}
                          </div>
                        </div>
                      </div>
                    </TableCell>}
                    {!isServiceView && visibleColumns.stock !== false && <TableCell className={`text-right font-medium tabular-nums ${getStockAlertColor(product)}`}>
                      {formatInventoryQuantity(getProductStock(product))}
                    </TableCell>}
                    {isServiceView && canViewInventoryCost && visibleColumns.cost !== false && <TableCell className="text-right text-muted-foreground"><CurrencyValuationAmount amount={Number(product.costPrice || 0)} sourceCurrency={baseCurrency} sourceExchangeRate={1} className="font-medium" /></TableCell>}
                    {!isServiceView && canViewInventoryCost && visibleColumns.cost !== false && <TableCell className="text-right text-muted-foreground"><CurrencyValuationAmount amount={getProductInventoryValuation(product).costPrice} sourceCurrency={(product as any).costCurrency || product.priceCurrency || baseCurrency} sourceExchangeRate={(product as any).costExchangeRate || product.priceExchangeRate} className="font-medium" /></TableCell>}
                    {isServiceView && visibleColumns.price !== false && <TableCell className="text-right"><CurrencyValuationAmount {...getServicePricePresentation(product)} className="font-medium" /></TableCell>}
                    {visibleColumns.warehouse !== false && <TableCell>
                      {isServiceView ? (
                        <Badge variant="outline" className={product.isActive !== false ? 'bg-success/10 text-success border-success/20' : 'bg-destructive/10 text-destructive border-destructive/20'}>
                          {product.isActive !== false ? 'Disponible' : 'No disponible'}
                        </Badge>
                      ) : (
                        <div className="flex min-w-0 flex-col items-stretch gap-1">
                          {warehouseNames.length > 0
                            ? warehouseNames.map((whName: string) => (
                              <Badge key={whName} variant="secondary" title={whName} className="w-full min-w-0 max-w-full !whitespace-normal break-words bg-muted/50 text-left text-[9px] font-medium leading-tight">
                                {whName}
                              </Badge>
                            ))
                            : <span className="text-[10px] text-muted-foreground">-</span>}
                        </div>
                      )}
                    </TableCell>}
                    {visibleColumns.category !== false && <TableCell>
                      <span className="text-xs text-muted-foreground">{product.category?.name || '-'}</span>
                    </TableCell>}
                    {!isServiceView && visibleColumns.unit !== false && <TableCell>
                      <span className="text-xs text-muted-foreground capitalize">{product.unit || 'unidad'}</span>
                    </TableCell>}
                    {!isServiceView && visibleColumns.min !== false && <TableCell>
                      <span className="text-xs text-muted-foreground text-right block">{formatInventoryQuantity(product.minStock || 0)}</span>
                    </TableCell>}
                    {!isServiceView && visibleColumns.max !== false && <TableCell>
                      <span className="text-xs text-muted-foreground text-right block">
                        {getProductMaxStock(product) > 0 ? formatInventoryQuantity(getProductMaxStock(product)) : '-'}
                      </span>
                    </TableCell>}
                    {!isServiceView && visibleColumns.brand !== false && <TableCell>
                      <div className="min-w-0">
                        <span className="block max-w-[144px] truncate text-xs text-muted-foreground" title={product.brand || product.details?.brand || undefined}>
                          {product.brand || product.details?.brand || '—'}
                        </span>
                        <span className="mt-0.5 block max-w-[144px] truncate text-[10px] text-muted-foreground">{product.brandCustomerName || 'Sin asignar'}</span>
                      </div>
                    </TableCell>}
                    {!isServiceView && visibleColumns.brandCustomer !== false && <TableCell>
                      {(() => {
                        const customerName = String((product as any).brandCustomerName || (product as any).brandCustomer?.name || '').trim();
                        return <span className={`block max-w-[176px] truncate text-xs ${customerName ? 'text-foreground' : 'text-muted-foreground'}`} title={customerName || undefined}>
                          {customerName || 'Sin asignar'}
                        </span>;
                      })()}
                    </TableCell>}
                    {visibleColumns.note !== false && <TableCell className="max-w-[180px]">
                      <span className="block max-w-[180px] truncate text-xs text-muted-foreground" title={product.commercialNote || undefined}>
                        {product.commercialNote || '—'}
                      </span>
                    </TableCell>}
                    {visibleColumns.priceUpdatedAt !== false && <TableCell className="!whitespace-nowrap !break-normal text-xs text-muted-foreground">{priceInfo.dateStr}</TableCell>}
                    {visibleColumns.priceStatus !== false && <TableCell>
                      <Badge variant="outline" className={`inline-flex max-w-full flex-wrap items-center gap-x-1 px-2 py-1 text-[10px] font-bold ${priceInfo.badgeClass}`}>
                        <span className="shrink-0 !whitespace-nowrap !break-normal">{priceInfo.label}</span>
                        {priceInfo.days < 999 && (
                          <span className="shrink-0 !whitespace-nowrap !break-normal text-[9px] opacity-80">
                            ({priceInfo.days === 0 ? 'hoy' : `hace ${priceInfo.days}d`})
                          </span>
                        )}
                      </Badge>
                    </TableCell>}
                    <TableCell data-actions-column="compact" className="text-right">
                         <div data-action-group="true" className="flex min-w-max items-center justify-end gap-1">
                         {canConfigureServicePriceLists && (
                           <Button
                             variant="ghost"
                             size="icon"
                             className="size-7 text-primary hover:bg-primary/10"
                             title="Configurar listas de precios"
                             aria-label={`Configurar listas de precios de ${product.name}`}
                             onClick={(e) => { e.stopPropagation(); setServicePriceListProduct(product); }}
                           >
                             <Tags className="size-3.5" />
                           </Button>
                         )}
                         {canPerform(catalogPermissionModule, 'edit') && (
                             <Button 
                               variant="ghost" 
                               size="icon" 
                              className="size-7"
                              title={`Editar ${entityLabel}`}
                              aria-label={`Editar ${entityLabel}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setModalProduct(product);
                              }}
                            >
                             <Pencil className="size-3.5" />
                           </Button>
                       )}
                         {product.isVariable && canPerform(catalogPermissionModule, 'read') && (
                           (canPerform(catalogPermissionModule, 'create') || canPerform(catalogPermissionModule, 'edit') || canPerform(catalogPermissionModule, 'delete'))
                         ) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7 text-primary hover:bg-primary/10"
                            title="Gestionar variantes"
                            aria-label="Gestionar variantes"
                            onClick={(e) => {
                              e.stopPropagation();
                              setVariantManagerProduct(product);
                            }}
                          >
                            <Tag className="size-3.5" />
                          </Button>
                        )}
                         {canPerform(catalogPermissionModule, 'deactivate') && (
                            <Button 
                              variant="ghost" 
                              size="icon" 
                             className={`size-7 ${product.isActive === false ? 'text-success hover:text-success-foreground hover:bg-success' : 'text-warning hover:text-warning-foreground hover:bg-warning'}`}
                             title={product.isActive === false ? `Activar ${entityLabel}` : `Inactivar ${entityLabel}`}
                             aria-label={product.isActive === false ? `Activar ${entityLabel}` : `Inactivar ${entityLabel}`}
                             onClick={(e) => {
                               e.stopPropagation();
                                handleToggleProductStatus(product);
                             }}
                           >
                              <Ban className="size-3.5" />
                           </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        </HorizontalTableScroller>
      </div>

      {/* Pagination Footer */}
      <div className="mt-4 flex flex-col items-stretch justify-between gap-3 border-t border-border/40 pt-3 text-xs text-muted-foreground sm:flex-row sm:items-center" data-tour="inventory-products-pagination">
        <div className="flex items-center gap-2">
          <span>Mostrar</span>
          <select value={pagination?.pageSize || pageSize} onChange={(event) => { const nextSize = Number(event.target.value) as PageSizeOption; if (pagination) pagination.onPageSizeChange(nextSize); else { setPageSize(nextSize); setPage(1); } }} className="h-8 rounded-lg border border-border/50 bg-background px-2 font-bold text-foreground outline-none" aria-label="Registros por página">
            {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
          <span>por página</span>
          <span className="ml-2 rounded-lg border border-border/40 px-2 py-1">
            {filteredProducts.length === 0 ? 0 : `${((pagination?.page || page) - 1) * (pagination?.pageSize || pageSize) + 1}-${Math.min((pagination?.page || page) * (pagination?.pageSize || pageSize), pagination?.total || filteredProducts.length)}`} de {formatQuantityNumber(pagination?.total || filteredProducts.length)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1 sm:justify-end">
          <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination ? pagination.onPageChange(1) : setPage(1)} disabled={(pagination?.page || page) <= 1} aria-label="Primera página"><ChevronsLeft className="size-4" /></button>
          <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination ? pagination.onPageChange(Math.max(1, pagination.page - 1)) : setPage((p) => Math.max(1, p - 1))} disabled={(pagination?.page || page) <= 1} aria-label="Página anterior"><ChevronLeft className="size-4" /></button>
          <span className="min-w-24 text-center font-bold text-foreground">Pág. {pagination?.page || page} / {Math.max(1, totalPages)}</span>
          <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination ? pagination.onPageChange(Math.min(totalPages, pagination.page + 1)) : setPage((p) => Math.min(totalPages, p + 1))} disabled={(pagination?.page || page) >= totalPages} aria-label="Página siguiente"><ChevronRight className="size-4" /></button>
          <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination ? pagination.onPageChange(totalPages) : setPage(totalPages)} disabled={(pagination?.page || page) >= totalPages} aria-label="Última página"><ChevronsRight className="size-4" /></button>
        </div>
      </div>
        </>
      )}
      <Dialog open={productExportDialogOpen} onOpenChange={(open) => { if (!isProductExporting) setProductExportDialogOpen(open); }}>
        <DialogContent className="w-[calc(100vw-2rem)] max-w-lg">
          <DialogHeader>
             <DialogTitle className="flex items-center gap-2"><Download className="size-5 text-primary" /> Exportar {isServiceView ? 'servicios' : 'productos'}</DialogTitle>
             <DialogDescription>Hay {totalProductsForExport.toLocaleString('es-NI')} {isServiceView ? 'servicio(s)' : 'producto(s)'} disponibles con los filtros actuales.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Cantidad a exportar</label>
              <Select value={productExportScope} onValueChange={(value) => setProductExportScope(value as 'page' | 'custom' | 'all')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                   <SelectItem value="page">Página actual ({filteredData.length} {isServiceView ? 'servicio(s)' : 'producto(s)'})</SelectItem>
                  <SelectItem value="custom" disabled={totalProductsForExport < 1}>Cantidad personalizada</SelectItem>
                   <SelectItem value="all">Todos ({totalProductsForExport.toLocaleString('es-NI')})</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {productExportScope === 'custom' && <div className="space-y-1.5">
              <label htmlFor="product-export-amount" className="text-xs font-black uppercase tracking-wider text-muted-foreground">Número de productos</label>
              <Input id="product-export-amount" type="number" min={1} max={totalProductsForExport} step={1} inputMode="numeric" value={productExportAmount} onKeyDown={(event) => { if (['-', '+', '.', ',', 'e', 'E'].includes(event.key)) event.preventDefault(); }} onChange={(event) => handleProductExportAmountChange(event.target.value)} placeholder="Ej. 100" />
              <p className="text-[11px] text-muted-foreground">Puedes indicar hasta {totalProductsForExport.toLocaleString('es-NI')} producto(s).</p>
            </div>}
            <div className="space-y-1.5">
              <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">Orden del reporte</label>
              <Select value={productExportSortOrder} onValueChange={(value) => setProductExportSortOrder(value as 'asc' | 'desc')}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="asc">Ascendente: código A-Z</SelectItem>
                  <SelectItem value="desc">Descendente: código Z-A</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProductExportDialogOpen(false)} disabled={isProductExporting}>Cancelar</Button>
             <Button type="button" onClick={handleProductExport} disabled={isProductExporting || !onExport}>
               {isProductExporting ? <><Loader2 className="size-4 animate-spin" /> Preparando…</> : <><FileSpreadsheet className="size-4" /> Exportar Excel</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <EditProductModal
        product={modalProduct}
        categories={categories}
        itemType={catalogItemType}
        baseCurrency={baseCurrency}
        exchangeRate={Number(exchangeRate || 1)}
        onClose={() => setModalProduct(null)}
        onRefresh={onRefresh}
      />
      <ServicePriceListsDialog
        open={Boolean(servicePriceListProduct)}
        onOpenChange={(open) => { if (!open) setServicePriceListProduct(null); }}
        service={servicePriceListProduct}
        onSaved={onRefresh}
      />
      <VariantManagerModal
        open={variantManagerProduct !== null}
        onOpenChange={(v) => { if (!v) setVariantManagerProduct(null); }}
        product={variantManagerProduct}
        onRefresh={onRefresh}
      />
      <ConfirmDialog
        open={pendingStatusChange !== null}
        onOpenChange={(open) => { if (!open && !statusChanging) setPendingStatusChange(null); }}
        title={pendingStatusChange?.isActive === false ? `¿Activar ${entityLabel}?` : `¿Inactivar ${entityLabel}?`}
        description={pendingStatusChange?.isActive === false
          ? `${pendingStatusChange?.name || `El ${entityLabel}`} volverá a estar disponible para nuevas operaciones.`
          : `${pendingStatusChange?.name || `El ${entityLabel}`} quedará inactivo y no estará disponible para nuevas operaciones. Sus transacciones históricas se conservarán.`}
        confirmLabel={pendingStatusChange?.isActive === false ? `Activar ${entityLabel}` : `Inactivar ${entityLabel}`}
        variant={pendingStatusChange?.isActive === false ? 'default' : 'destructive'}
        loading={statusChanging}
        onConfirm={handleConfirmStatusChange}
      />
      <Dialog open={categoryModalOpen} onOpenChange={(open) => { setCategoryModalOpen(open); if (!open) setPendingCategoryRowIndex(null); }}>
        <DialogContent className="w-[calc(100vw-2rem)] !max-w-[min(92vw,520px)]">
          <DialogHeader data-tour="inventory-category-title">
            <DialogTitle>Nueva categoría</DialogTitle>
            <DialogDescription>Crea una categoría para usarla de inmediato en {isServiceView ? 'servicios' : 'productos'}.</DialogDescription>
            <InventoryViewTutorial label="Cómo crear categoría" targetPrefix="inventory-category" copy={{ data: { description: `Escribe el nombre y una descripción breve para clasificar ${isServiceView ? 'servicios' : 'productos'}.` }, actions: { description: 'Guarda la categoría para seleccionarla inmediatamente en el catálogo.' } }} />
          </DialogHeader>
          <div className="space-y-3" data-tour="inventory-category-data">
            <div>
              <p className="text-[10px] text-muted-foreground mb-1">Nombre</p>
              <Input value={newCategoryName} onChange={(e) => setNewCategoryName(e.target.value)} placeholder="Ej. Electrónica" className="h-9 text-xs" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground mb-1">Descripción (opcional)</p>
              <Input value={newCategoryDescription} onChange={(e) => setNewCategoryDescription(e.target.value)} placeholder="Descripción corta" className="h-9 text-xs" />
            </div>
          </div>
          <DialogFooter className="mt-2" data-tour="inventory-category-actions">
            <Button variant="outline" onClick={() => setCategoryModalOpen(false)}>Cancelar</Button>
            <Button className="bg-primary hover:bg-primary/90 text-primary-foreground" onClick={handleCreateCategory} disabled={creatingCategory}>
              {creatingCategory ? 'Guardando...' : 'Guardar categoría'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(warehouseDetail)} onOpenChange={(open) => !open && setWarehouseDetail(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><WarehouseIcon className="size-5 text-info" /> {warehouseDetail?.name || 'Bodega'}</DialogTitle>
            <DialogDescription>Detalle de la bodega con su stock real y productos asignados.</DialogDescription>
          </DialogHeader>
          {warehouseDetail && (() => {
            const stats = warehouseStockStats.get(warehouseDetail.id) || { products: 0, units: 0 };
            const parent = warehouses.find((w: any) => w.id === warehouseDetail.parentId);
            const branchNames = branchesForWarehouse(warehouseDetail.id);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Tipo</p>
                    <p className="mt-1 text-sm font-black">{warehouseTypeLabel(warehouseDetail.type)}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Ubicación</p>
                    <p className="mt-1 truncate text-sm font-black">{warehouseDetail.location || '—'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Productos</p>
                    <p className="mt-1 text-xl font-black tabular-nums">{stats.products}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Unidades</p>
                    <p className="mt-1 text-xl font-black tabular-nums">{formatQuantityNumber(stats.units)}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {parent && <Badge variant="outline" className="text-[10px]">Matriz: {parent.name}</Badge>}
                  {branchNames.map((name) => <Badge key={name} variant="secondary" className="text-[10px]">Sucursal: {name}</Badge>)}
                  {branchNames.length === 0 && !parent && (
                    <Badge variant="outline" className="text-[10px] text-muted-foreground">Sin sucursal asignada</Badge>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(branchDetail)} onOpenChange={(open) => !open && setBranchDetail(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Store className="size-5 text-info" /> {branchDetail?.name || 'Sucursal'}</DialogTitle>
            <DialogDescription>Detalle de la sucursal con sus bodegas vinculadas y stock agregado.</DialogDescription>
          </DialogHeader>
          {branchDetail && (() => {
            const stats = branchStockStats.get(branchDetail.id) || { warehouses: 0, products: 0, units: 0 };
            const warehouseNames = warehouseNamesForBranch(branchDetail);
            return (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Bodegas</p>
                    <p className="mt-1 text-sm font-black">{stats.warehouses}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Vinculados</p>
                    <p className="mt-1 truncate text-sm font-black">{warehouseNames.length > 0 ? warehouseNames.join(', ') : 'Sin bodegas'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Productos</p>
                    <p className="mt-1 text-xl font-black tabular-nums">{stats.products}</p>
                  </div>
                  <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Unidades</p>
                    <p className="mt-1 text-xl font-black tabular-nums">{formatQuantityNumber(stats.units)}</p>
                  </div>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
      <ProductDetailDrawer
        productId={productDetail?.id ?? null}
        onOpenChange={(open) => !open && setProductDetail(null)}
        productSnapshot={productDetail}
        warehouses={warehouses}
        movements={movements}
        series={series}
        extraActions={productDetail ? <>
          {canConfigureServicePriceLists && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setProductDetail(null); setServicePriceListProduct(productDetail); }}><Tags className="mr-1.5 size-3.5" />Precios por lista</Button>}
          {canPerform(catalogPermissionModule, 'edit') && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setProductDetail(null); setModalProduct(productDetail); }}><Pencil className="mr-1.5 size-3.5" />Editar</Button>}
          {productDetail.isVariable && canPerform(catalogPermissionModule, 'read') && (canPerform(catalogPermissionModule, 'create') || canPerform(catalogPermissionModule, 'edit') || canPerform(catalogPermissionModule, 'delete')) && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setProductDetail(null); setVariantManagerProduct(productDetail); }}><Tag className="mr-1.5 size-3.5" />Variantes</Button>}
          {canPerform(catalogPermissionModule, 'deactivate') && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs text-destructive" onClick={() => { setProductDetail(null); handleToggleProductStatus(productDetail); }}><Ban className="mr-1.5 size-3.5" />{productDetail.isActive === false ? 'Activar' : 'Inactivar'}</Button>}
        </> : undefined}
      />
      <ProductSimilarityAlert
        open={similarImportAlertOpen && similarImportGroups.length > 0}
        groups={similarImportGroups}
        title="Alerta: posible producto existente"
        description={`Se encontraron coincidencias por nombre, marca, SKU o atributos. Revisa los datos mostrados y selecciona el producto o variante existente cuando corresponda. Un SKU exacto no puede duplicarse; si la coincidencia no es exacta, puedes crear un registro nuevo.`}
        selectionHint="Al elegir un producto o variante existente, el stock se sumará en la bodega indicada. El costo se recalculará como promedio ponderado: (existencias actuales × costo actual + entrada × costo de entrada) ÷ existencias totales. Una reimportación exacta en modo MERGE conserva stock y costo."
        onOpenChange={(value) => { setSimilarImportAlertOpen(value); if (!value) setSimilarImportResolvingKey(null); }}
        resolvingKey={similarImportResolvingKey}
        onSelectExisting={(group, match, variant) => { void resolveImportSimilarity(group, 'USE_EXISTING', match, variant); }}
        onCreateNew={(group) => { void resolveImportSimilarity(group, 'CREATE_NEW'); }}
      />
      <AddProductsModal
        open={createModalOpen}
        onOpenChange={setCreateModalOpen}
        categories={categories}
        warehouses={warehouses}
        priceLists={isServiceView ? servicePriceLists : importPriceLists}
        onRefresh={onRefresh}
        onSelectExistingProduct={(match) => {
          setCreateModalOpen(false);
          void inventoryService.getProduct(match.id)
            .then((product) => setModalProduct(product))
            .catch(() => setModalProduct(match));
        }}
        itemType={catalogItemType}
      />
      <Dialog open={bulkImageModalOpen} onOpenChange={(open) => {
        if (bulkImageUploading) return;
        setBulkImageModalOpen(open);
        if (!open) {
          setBulkImageFileName('');
          setBulkImageEntries(new Map());
          setBulkImageProducts([]);
          setBulkImageMissingSkus([]);
          setBulkImageResults(null);
          setBulkImageProgress(0);
        }
      }}>
        <DialogContent className="w-[calc(100vw-2rem)] !max-w-2xl">
          <DialogHeader data-tour="inventory-bulk-images-title">
            <DialogTitle className="flex items-center gap-2"><ImageIcon className="size-5 text-primary" /> Carga masiva de imágenes</DialogTitle>
            <DialogDescription>
              Esta opción queda disponible permanentemente en Productos, incluso después de completar la importación inicial. Permite reemplazar o asignar imágenes a productos existentes sin modificar sus datos, precios o existencias.
            </DialogDescription>
            <InventoryViewTutorial label="Cómo cargar imágenes" targetPrefix="inventory-bulk-images" copy={{ data: { description: 'Selecciona un archivo ZIP o RAR y verifica las coincidencias por SKU.' }, actions: { description: 'Actualiza las imágenes reconocidas después de revisar los resultados.' } }} />
          </DialogHeader>
          <div className="space-y-4" data-tour="inventory-bulk-images-data">
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
              <p className="font-bold">Cómo funciona</p>
              <ul className="mt-2 space-y-1.5 text-muted-foreground">
                <li>• Sube un archivo ZIP o RAR; también se aceptan imágenes dentro de subcarpetas.</li>
                <li>• Cada imagen debe ser JPG, JPEG o PNG y llamarse exactamente como el SKU del producto, por ejemplo <span className="font-mono text-foreground">ABC-001.png</span>.</li>
                <li>• La coincidencia ignora mayúsculas y espacios al inicio o al final. Solo se actualizarán los SKU existentes; los demás se omitirán.</li>
                <li>• Si el producto ya tiene imagen, la nueva la reemplaza. Las imágenes de productos que no estén en el archivo no cambian.</li>
              </ul>
            </div>
            <div className="flex flex-col gap-3 rounded-xl border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-bold">Archivo de imágenes</p>
                <p className="text-xs text-muted-foreground">ZIP o RAR · JPG, JPEG y PNG · asociación por SKU</p>
                {bulkImageFileName && <p className="mt-1 truncate text-xs font-medium text-success" title={bulkImageFileName}>{bulkImageFileName}</p>}
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" className="shrink-0" onClick={() => bulkImageInputRef.current?.click()} disabled={bulkImageProcessing || bulkImageUploading}>
                  <Upload className="mr-2 size-4" /> {bulkImageFileName ? 'Cambiar archivo' : 'Seleccionar ZIP/RAR'}
                </Button>
                {bulkImageFileName && <Button type="button" variant="ghost" size="sm" className="shrink-0 text-destructive hover:text-destructive" onClick={handleClearBulkImageArchive} disabled={bulkImageProcessing || bulkImageUploading}>
                  <X className="mr-1.5 size-3.5" /> Quitar archivo
                </Button>}
              </div>
              <input ref={bulkImageInputRef} type="file" className="hidden" accept=".zip,.rar,application/zip,application/vnd.rar,application/x-rar-compressed" disabled={bulkImageProcessing || bulkImageUploading} onChange={(event) => { if (event.target.files?.[0]) handleBulkImageArchiveSelected(event.target.files[0]); event.currentTarget.value = ''; }} />
            </div>
            {bulkImageProcessing && <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-primary">Leyendo el archivo y buscando productos por SKU…</div>}
            {bulkImageFileName && !bulkImageProcessing && <div className="grid grid-cols-1 gap-2 text-center sm:grid-cols-3">
              <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-foreground">{bulkImageEntries.size}</p><p className="text-xs text-muted-foreground">Imágenes reconocidas</p></div>
              <div className="rounded-xl border bg-success/5 p-3"><p className="text-2xl font-black text-success">{bulkImageProducts.length}</p><p className="text-xs text-muted-foreground">Productos encontrados</p></div>
              <div className="rounded-xl border bg-warning/5 p-3"><p className="text-2xl font-black text-warning">{bulkImageMissingSkus.length}</p><p className="text-xs text-muted-foreground">SKU omitidos</p></div>
            </div>}
            {bulkImageMissingSkus.length > 0 && <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-xs text-warning dark:text-warning"><p className="font-bold">No se encontraron estos SKU:</p><p className="mt-1 break-words font-mono">{bulkImageMissingSkus.slice(0, 20).join(', ')}{bulkImageMissingSkus.length > 20 ? ` y ${bulkImageMissingSkus.length - 20} más` : ''}</p></div>}
            {bulkImageResults && <div className="rounded-lg border border-success/30 bg-success/5 p-3 text-sm"><p className="font-bold text-success dark:text-success">{bulkImageResults.updated} imagen(es) actualizada(s)</p>{bulkImageResults.failed.length > 0 && <p className="mt-1 text-xs text-destructive">Con incidencia: {bulkImageResults.failed.join(', ')}</p>}</div>}
          </div>
          <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between" data-tour="inventory-bulk-images-actions">
            <Button variant="outline" onClick={() => setBulkImageModalOpen(false)} disabled={bulkImageUploading}>Cerrar</Button>
            <Button onClick={handleBulkImageUpload} disabled={bulkImageProcessing || bulkImageUploading || bulkImageProducts.length === 0}>
              {bulkImageUploading ? `Actualizando… ${bulkImageProgress}%` : `Actualizar ${bulkImageProducts.length} producto(s)`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={initialImportIntroOpen} onOpenChange={setInitialImportIntroOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader data-tour="inventory-initial-import-title">
             <DialogTitle>{isServiceView ? 'Importación de servicios' : 'Importación inicial de inventario'}</DialogTitle>
             <DialogDescription>
               {isServiceView ? 'Puedes importar servicios en cualquier momento. Descarga la plantilla, completa los datos y revisa la previsualización antes de confirmar. Las imágenes opcionales pueden cargarse en ZIP o RAR.' : 'Puedes importar productos varias veces por sucursal. La plantilla avanzada usa Productos, Variantes, Atributos, Precios e Inventario; permite crear o reutilizar atributos y valores faltantes después de confirmarla. Los SKU existentes se actualizan sin duplicar IDs, existencias ni historial; las variantes nuevas se agregan.'}
             </DialogDescription>
             <InventoryViewTutorial label={isServiceView ? 'Cómo importar servicios' : 'Cómo importar inventario'} targetPrefix="inventory-initial-import" copy={{ data: { description: isServiceView ? 'Descarga la plantilla, prepara servicios, el precio base Minorista, costos e imágenes y revisa las reglas. Las demás listas se configuran desde Servicios.' : 'Descarga la plantilla, prepara productos, precios, costos, stock e imágenes y revisa las reglas.' }, actions: { description: 'Descarga la plantilla o continúa con la carga para iniciar la importación.' } }} />
          </DialogHeader>
          <div className="space-y-3 rounded-xl border bg-muted/20 p-4 text-sm" data-tour="inventory-initial-import-data">
             <p><b>La plantilla siempre incluye:</b> {canViewInventoryCost ? (isServiceView ? 'costo del servicio, ' : 'costo base y costo por variante, ') : ''}{isServiceView ? 'el precio base Minorista, disponibilidad e imagen opcional.' : 'una fila por producto, una fila por variante, atributos dinámicos, precios por alcance y stock por SKU/bodega; el stock del padre siempre se calcula, nunca se captura.'}</p>
             <p>Cada {isServiceView ? 'servicio' : 'producto'} debe tener SKU único, nombre, categoría y {canViewInventoryCost ? 'costo base y ' : ''}al menos un precio base. {isServiceView ? 'El servicio no lleva IVA. El precio importado es Minorista; los demás se configuran desde Servicios.' : 'La hoja Productos usa los mismos campos de la creación actual; no incluye modelo, color, peso, dimensiones, garantía ni otros datos de catálogo que no se capturan allí. Los precios de variante son opcionales y solo sobrescriben el precio padre para ese SKU.'}</p>
             {!isServiceView && <p>Si un atributo o valor no existe, se detectará en la revisión y se creará/reutilizará dentro de la misma transacción. Un producto sin filas en Variantes recibirá la variante Estándar.</p>}
             {isServiceView && <p>Los servicios no se vinculan a bodegas, no manejan stock inicial y no tienen variantes.</p>}
            <p>Opcionalmente puedes cargar un ZIP o RAR con imágenes JPG, JPEG o PNG cuyo nombre sea exactamente el SKU.</p>
          </div>
          <DialogFooter data-tour="inventory-initial-import-actions">
            <Button variant="outline" onClick={handleDownloadTemplate}><Download className="size-4 mr-2" />Descargar plantilla</Button>
             <Button onClick={() => { setInitialImportIntroOpen(false); setImportModalOpen(true); }}>Continuar con la carga</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {showTutorial && <GuidedTour
        steps={isServiceView ? PRODUCTS_TOUR_STEPS.map((step) => ({ ...step, title: step.title.replace('Productos', 'Servicios').replace('producto', 'servicio').replace('productos', 'servicios'), description: step.description.replaceAll('producto', 'servicio').replaceAll('Producto', 'Servicio').replaceAll('productos', 'servicios').replaceAll('Productos', 'Servicios') })) : PRODUCTS_TOUR_STEPS.filter((step) => !(step.title === 'Importar catálogo inicial' && (initialImportCompleted || products.length > 0)))}
        onClose={() => setShowTutorial(false)}
        title={isServiceView ? 'Servicios' : 'Productos'}
        allowTargetInteraction
      />}
      <Dialog open={importModalOpen} onOpenChange={(open) => {
        if (!importing && !previewLoading && !previewMounting) {
          setImportModalOpen(open);
          if (!open) { setImportPreviewOpen(false); setImportData([]); setAdvancedImportCatalog(null); setImportFileName(''); setImportBatchId(null); setImageArchiveFileName(''); setImageArchiveEntries(new Map()); setImportProgress(0); }
        }
      }}>
        <DialogContent className="w-[calc(100vw-2rem)] !max-w-[min(94vw,1000px)] max-h-[min(88vh,calc(100dvh-3rem))] flex flex-col">
          <DialogHeader data-tour="inventory-import-title">
             <DialogTitle>Importar {isServiceView ? 'Servicios' : 'Productos'}</DialogTitle>
             <DialogDescription>
               {isServiceView ? 'Sube servicios con descripción, categoría, precio base Minorista, costo y disponibilidad. Configura otras listas desde la vista Servicios. La carga se confirma en dos pasos.' : 'Sube productos nuevos o existentes de la sucursal. Puedes repetir la carga: los SKU existentes actualizan sus datos y precios, conservan IDs, existencias e historial, y las variantes nuevas se agregan. La carga se confirma en dos pasos.'}
             </DialogDescription>
             <InventoryViewTutorial label={`Cómo importar ${isServiceView ? 'servicios' : 'productos'}`} targetPrefix="inventory-import" copy={{ data: { description: isServiceView ? 'Configura moneda, tasa, archivo e imágenes; luego normaliza y revisa la previsualización. Los servicios no usan bodegas ni stock.' : 'Configura moneda, tasa, archivo, imágenes y bodega de destino; luego revisa la previsualización del catálogo.' }, actions: { description: 'Carga el archivo y abre la previsualización antes de confirmar.' } }} />
          </DialogHeader>
          <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-3" data-tour="inventory-import-data">
            <div><p className="mb-1 text-[10px] font-black uppercase text-muted-foreground">{isServiceView ? 'Precio incluido' : 'Listas incluidas'}</p><p className="h-9 flex items-center text-xs font-semibold">{isServiceView ? 'Precio base / Minorista' : importPriceLists.map((list) => list.name).join(' · ')}</p></div>
            <div><p className="mb-1 text-[10px] font-black uppercase text-muted-foreground">Moneda del archivo</p><Select value={importCurrency} onValueChange={setImportCurrency}><SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NIO">Córdoba (NIO)</SelectItem><SelectItem value="USD">Dólar (USD)</SelectItem></SelectContent></Select></div>
            <div><p className="mb-1 text-[10px] font-black uppercase text-muted-foreground">Tasa USD / moneda base</p><Input className="h-9 text-xs" type="number" min="0.0001" step="any" value={importExchangeRate} onChange={(event) => setImportExchangeRate(Number(event.target.value) || 1)} disabled={importCurrency === 'NIO'} /></div>
          </div>
          {importProcessing && <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">Procesando archivo, espera un momento...</div>}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed p-3">
            <div className="min-w-0">
               <p className="text-xs font-bold">Imágenes de {isServiceView ? 'servicios' : 'productos'} (opcional)</p>
              <p className="whitespace-normal text-[11px] text-muted-foreground">ZIP o RAR con archivos JPG, JPEG o PNG nombrados exactamente como el SKU. Se permiten subcarpetas y la asociación no distingue mayúsculas.</p>
              {imageArchiveFileName && <p className="mt-1 text-[11px] text-success">{imageArchiveFileName} · {imageArchiveEntries.size} imagen(es) reconocida(s)</p>}
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" className="shrink-0 text-xs" onClick={() => imageArchiveInputRef.current?.click()} disabled={importing || importProcessing}>
                <Upload className="size-3 mr-2" />{imageArchiveFileName ? 'Cambiar ZIP/RAR' : 'Cargar ZIP/RAR'}
              </Button>
              {imageArchiveFileName && <Button type="button" variant="ghost" size="sm" className="shrink-0 text-xs text-destructive hover:text-destructive" onClick={handleClearImageArchive} disabled={importing || importProcessing}>
                <X className="mr-1.5 size-3.5" /> Quitar
              </Button>}
            </div>
            <input type="file" className="hidden" accept=".zip,.rar,application/zip,application/vnd.rar,application/x-rar-compressed" ref={imageArchiveInputRef} onChange={(e) => { if (e.target.files?.[0]) handleImageArchiveSelected(e.target.files[0]); e.currentTarget.value = ''; }} />
          </div>
          
          <div className="flex-1 overflow-auto min-h-0 space-y-4 py-2">
            {!importFileName ? (
              <div className="space-y-4">
                <div 
                  className={`border-2 border-dashed border-primary/20 rounded-xl p-8 transition-colors text-center flex flex-col items-center gap-3 ${importProcessing ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:bg-primary/5'}`}
                  onClick={() => !importProcessing && fileInputRef.current?.click()}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (!importProcessing && e.dataTransfer.files?.[0]) handleFileSelected(e.dataTransfer.files[0]);
                  }}
                >
                  <div className="size-12 bg-primary/10 rounded-full flex items-center justify-center">
                    <FileSpreadsheet className="size-6 text-primary" />
                  </div>
                  <div>
                    <p className="font-bold">Haz clic para buscar un archivo</p>
                    <p className="text-xs text-muted-foreground mt-1">O arrástralo y suéltalo aquí</p>
                  </div>
                  <input type="file" className="hidden" accept=".xlsx,.xls,.csv" ref={fileInputRef} disabled={importProcessing || importing} onChange={(e) => {
                    if (e.target.files?.[0]) handleFileSelected(e.target.files[0]);
                    e.currentTarget.value = '';
                  }} />
                </div>
              </div>
            ) : !importPreviewOpen ? (
                <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-xl border border-dashed bg-muted/20 p-6 text-center">
                  <FileSpreadsheet className="size-10 text-primary" />
                  <div>
                    <p className="font-semibold">Archivo cargado correctamente</p>
                    <p className="mt-1 text-xs text-muted-foreground">La previsualización permanece oculta hasta que presiones el botón.</p>
                    <p className="mt-2 text-xs font-medium">{importFileName} · {importData.length} registro(s){imageArchiveFileName ? ` · ${imageArchiveFileName}` : ''}</p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={handleClearImportFile} disabled={importing || importProcessing || previewLoading || previewMounting}>
                    <X className="mr-1.5 size-3.5" /> Quitar archivo
                  </Button>
                  {importProcessing && <p className="text-xs text-primary">Procesando archivo, espera un momento...</p>}
              </div>
            ) : (
              <div className="space-y-4 flex flex-col h-full">
                <div className="flex items-center justify-between">
                  <p className="text-sm">
                    Archivo: <span className="font-semibold">{importFileName}</span> 
                    <span className="text-muted-foreground ml-2">({importData.length} filas válidas)</span>
                  </p>
                  <div className="flex flex-wrap justify-end gap-1"><Button variant="ghost" size="sm" className="h-7 text-xs" onClick={handleDownloadImportErrors} disabled={!importData.some((row) => row._hasError || row._hasWarning)}>Descargar incidencias</Button><Button variant="ghost" size="sm" className="h-7 text-xs text-destructive hover:text-destructive" onClick={handleClearImportFile} disabled={importing || previewLoading || previewMounting}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>
                </div>

                <div className="border rounded-md flex-1 overflow-auto">
                  <div className="min-w-[1900px]">
                    <Table>
                      <TableHeader className="bg-muted sticky top-0 z-10 shadow-sm">
                        <TableRow>
                          <TableHead className="text-[10px] uppercase w-8"></TableHead>
                          <TableHead className="text-[10px] uppercase w-32">{isServiceView ? 'Código' : 'Código/Sku'}</TableHead>
                          <TableHead className="text-[10px] uppercase">Nombre</TableHead>
                          {!isServiceView && <TableHead className="text-[10px] uppercase w-36">Marca</TableHead>}
                          {isServiceView && <TableHead className="text-[10px] uppercase w-52">Descripción</TableHead>}
                          <TableHead className="text-[10px] uppercase w-44">Nota comercial</TableHead>
                            <TableHead className="text-[10px] uppercase w-32">Categoría</TableHead>
                            <TableHead className="text-[10px] uppercase w-28 text-right">Unidad</TableHead>
                          {isServiceView ? <><TableHead className="text-[10px] uppercase w-28 text-right">Duración (min)</TableHead><TableHead className="text-[10px] uppercase w-28 text-right">Precio</TableHead><TableHead className="text-[10px] uppercase w-24 text-right">IVA (%)</TableHead></> : <><TableHead className="text-[10px] uppercase w-28 text-right">Minorista</TableHead><TableHead className="text-[10px] uppercase w-28 text-right">Mayorista</TableHead><TableHead className="text-[10px] uppercase w-28 text-right">Distribuidor</TableHead></>}
                          {canViewInventoryCost && <TableHead className="text-[10px] uppercase w-28 text-right">Costo</TableHead>}
                          {!isServiceView && <><TableHead className="text-[10px] uppercase w-24 text-right">Stock</TableHead><TableHead className="text-[10px] uppercase w-24 text-right">Min</TableHead><TableHead className="text-[10px] uppercase w-32">Bodega</TableHead></>}
                          <TableHead className="text-[10px] uppercase w-36">Validación</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {importData.map((row, i) => (
                          <TableRow key={i} className={row._hasError ? 'bg-destructive/10' : row._hasWarning ? 'bg-warning/5' : ''}>
                            <TableCell>
                              {row._hasError ? (
                                <AlertTriangle className="size-4 text-destructive" />
                              ) : row._hasWarning ? (
                                <AlertTriangle className="size-4 text-warning" />
                              ) : (
                                <Check className="size-4 text-success" />
                              )}
                            </TableCell>
                            <TableCell className="p-1">
                              <Input
                                value={row.code}
                                onChange={(e) => handleImportRowUpdate(i, 'code', e.target.value)}
                                className={`h-8 text-xs font-mono ${!row.code ? 'border-destructive' : ''}`}
                              />
                            </TableCell>
                            <TableCell className="p-1">
                              <Input
                                value={row.name}
                                onChange={(e) => handleImportRowUpdate(i, 'name', e.target.value)}
                                className={`h-8 text-xs ${!row.name ? 'border-destructive' : ''}`}
                              />
                            </TableCell>
                            {!isServiceView && <TableCell className="p-1"><Input value={row.brand || ''} onChange={(e) => handleImportRowUpdate(i, 'brand', e.target.value)} className="h-8 text-xs" /></TableCell>}
                            {isServiceView && <TableCell className="p-1"><Input value={row.description || ''} title={row.description || ''} onChange={(e) => handleImportRowUpdate(i, 'description', e.target.value)} className="h-8 text-xs" /></TableCell>}
                            <TableCell className="p-1"><Input value={row.commercialNote || ''} maxLength={100} title={row.commercialNote || ''} onChange={(e) => handleImportRowUpdate(i, 'commercialNote', e.target.value)} className="h-8 text-xs" /><span className="text-[10px] text-muted-foreground">{Array.from(String(row.commercialNote || '')).length}/100</span></TableCell>
                            <TableCell className="p-1">
                              {importCategoryByName.has(String(row.category || '').trim().toLowerCase()) ? (
                                <Input
                                  value={row.category}
                                  onChange={(e) => handleImportRowUpdate(i, 'category', e.target.value)}
                                  className="h-8 text-xs"
                                />
                              ) : (
                                <div className="flex items-center gap-1">
                                  <Select value="__none__" onValueChange={(value) => {
                                    const category = importCategoryOptions.find((item: any) => item.id === value);
                                    if (category) handleImportRowUpdate(i, 'category', category.name);
                                  }}>
                                    <SelectTrigger className="h-8 min-w-0 flex-1 border-warning/60 text-xs text-warning"><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="__none__">{row.category ? `No existe: ${row.category}` : 'Seleccionar categoría'}</SelectItem>
                                      {importCategoryOptions.map((category: any) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}
                                    </SelectContent>
                                  </Select>
                                  {canPerform('INVENTORY_ATTRIBUTES', 'create') && <Button type="button" variant="outline" size="sm" className="h-8 w-8 shrink-0 rounded-lg p-0 text-warning" title="Crear esta categoría" aria-label="Crear esta categoría" onClick={() => {
                                    setPendingCategoryRowIndex(i);
                                    setNewCategoryName(row.category || '');
                                    setNewCategoryDescription('');
                                    setCategoryModalOpen(true);
                                  }}><Plus className="size-3.5" /></Button>}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="p-1">
                              <Input
                                value={row.unit ?? ''}
                                onChange={(e) => handleImportRowUpdate(i, 'unit', e.target.value)}
                                className="h-8 text-xs"
                              />
                            </TableCell>
                            {isServiceView ? <><TableCell className="p-1"><Input type="number" min={0} value={row.estimatedDuration ?? ''} onChange={(e) => handleImportRowUpdate(i, 'estimatedDuration', e.target.value === '' ? undefined : Number(e.target.value))} className="h-8 text-xs text-right" /></TableCell><TableCell className="p-1"><Input type="number" min={0} value={row.salePrice ?? ''} onChange={(e) => handleImportRowUpdate(i, 'servicePrice', e.target.value)} className="h-8 text-xs text-right" currencyPrecision /></TableCell><TableCell className="p-1"><Input type="number" min={0} max={100} step="0.01" value={row.taxRate === undefined || row.taxRate === null ? '' : Number(row.taxRate) * 100} placeholder="0" aria-label="Tasa IVA del servicio" onChange={(e) => handleImportRowUpdate(i, 'serviceTaxRate', e.target.value)} className="h-8 text-xs text-right" /></TableCell></> : <><TableCell className="p-1"><Input type="number" min={0} value={row.prices?.RETAIL ?? ''} onChange={(e) => handleImportRowUpdate(i, 'price.RETAIL', e.target.value)} className="h-8 text-xs text-right" currencyPrecision /></TableCell><TableCell className="p-1"><Input type="number" min={0} value={row.prices?.WHOLESALE ?? ''} onChange={(e) => handleImportRowUpdate(i, 'price.WHOLESALE', e.target.value)} className="h-8 text-xs text-right" currencyPrecision /></TableCell><TableCell className="p-1"><Input type="number" min={0} value={row.prices?.DISTRIBUTOR ?? ''} onChange={(e) => handleImportRowUpdate(i, 'price.DISTRIBUTOR', e.target.value)} className="h-8 text-xs text-right" currencyPrecision /></TableCell></>}
                            {canViewInventoryCost && <TableCell className="p-1">
                              <Input type="number" min={0} value={row.costPrice ?? ''} onChange={(e) => handleImportRowUpdate(i, 'costPrice', e.target.value)} className="h-8 text-xs text-right" currencyPrecision />
                            </TableCell>}
                            {isServiceView ? <TableCell className="p-1"><Select value={row.isActive === false ? 'false' : 'true'} onValueChange={(value) => handleImportRowUpdate(i, 'isActive', value === 'true')}><SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="true">Disponible</SelectItem><SelectItem value="false">No disponible</SelectItem></SelectContent></Select></TableCell> : row._advanced && (row._hasVariants === true || Number(row._variantCount || 0) > 0) ? <>
                              <TableCell className="p-1 text-center"><span className="text-[10px] font-semibold text-muted-foreground">Por variante</span></TableCell>
                              <TableCell className="p-1 text-center"><span className="text-[10px] text-muted-foreground">—</span></TableCell>
                              <TableCell className="p-1 text-center">
                                {Array.isArray(row._stockRows) && row._stockRows.length > 0 && row.warehouse !== 'Varias bodegas' ? (() => {
                                  const warehouseExists = importWarehouseByName.has(String(row.warehouse || '').trim().toLowerCase());
                                  const selectValue = warehouseExists ? row.warehouse : '__invalid__';
                                  if (importWarehouseOptions.length === 1 && warehouseExists) return <span className="block break-words text-xs">{row.warehouse}</span>;
                                  return <Select value={selectValue || '__none__'} onValueChange={(value) => handleImportRowUpdate(i, 'warehouse', value === '__none__' || value === '__invalid__' ? '' : value)}>
                                    <SelectTrigger className={`h-8 text-xs ${!warehouseExists ? 'border-warning/60 text-warning' : ''}`} title="Aplica la bodega seleccionada a las filas de inventario de este producto"><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
                                    <SelectContent>
                                      {!warehouseExists && row.warehouse && <SelectItem value="__invalid__">{`No existe: ${row.warehouse}`}</SelectItem>}
                                      <SelectItem value="__none__">Sin bodega</SelectItem>
                                      {importWarehouseOptions.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.name}>{warehouse.name}</SelectItem>)}
                                    </SelectContent>
                                  </Select>;
                                })() : <span className="text-[10px] font-semibold text-muted-foreground">{row._stockRows?.length ? 'Varias bodegas' : 'Hoja Inventario'}</span>}
                              </TableCell>
                            </> : <>
                              <TableCell className="p-1">
                                <Input
                                  type="number"
                                  min={0}
                                  showStepper
                                  value={row.initialStock ?? ''}
                                  onChange={(e) => handleImportRowUpdate(i, 'initialStock', Number(e.target.value) || 0)}
                                  aria-label="Stock inicial"
                                  title="Edita el stock inicial antes de confirmar la importación"
                                  className="h-8 text-xs text-right"
                                />
                              </TableCell>
                              <TableCell className="p-1">
                              <Input type="number" min={0} showStepper value={row.minStock} onChange={(e) => handleImportRowUpdate(i, 'minStock', Number(e.target.value) || 0)} className="h-8 pr-9 text-xs text-right" />
                              </TableCell>
                              <TableCell className="p-1 text-center">
                                {importWarehouseOptions.length === 1 && row.warehouse && importWarehouseByName.has(String(row.warehouse).trim().toLowerCase()) ? <span className="block break-words text-xs">{row.warehouse}</span> : !row.warehouse || importWarehouseByName.has(String(row.warehouse || '').trim().toLowerCase()) ? (
                                  <Select value={row.warehouse || '__none__'} onValueChange={(value) => handleImportRowUpdate(i, 'warehouse', value === '__none__' ? '' : value)}><SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger><SelectContent><SelectItem value="__none__">Sin bodega</SelectItem>{importWarehouseOptions.length === 0 && <SelectItem value="__no_warehouses__" disabled>No hay bodegas</SelectItem>}{importWarehouseOptions.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.name}>{warehouse.name}</SelectItem>)}</SelectContent></Select>
                                ) : (
                                  <div className="flex items-center gap-1">
                                    <Select value="__none__" onValueChange={(value) => handleImportRowUpdate(i, 'warehouse', value === '__none__' ? '' : value)}>
                                      <SelectTrigger className="h-8 min-w-0 flex-1 border-warning/60 text-xs text-warning"><SelectValue /></SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="__none__">{`No existe: ${row.warehouse}`}</SelectItem>
                                        {importWarehouseOptions.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.name}>{warehouse.name}</SelectItem>)}
                                      </SelectContent>
                                    </Select>
                                  </div>
                                )}
                              </TableCell>
                            </>}
                            <TableCell className="p-1 text-xs"><span className={row._hasError ? 'text-destructive' : row._hasWarning ? 'text-warning' : 'text-success'}>{row._errorMessage || row._warningMessage || 'Correcto'}</span>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
                {importing && (
                  <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300 ease-out"
                      style={{ width: `${importProgress}%` }}
                    />
                  </div>
                )}
              </div>
            )}
            <div className="rounded-xl border bg-muted/30 p-4">
              <p className="mb-2 text-sm font-semibold">{isServiceView ? 'Columnas soportadas:' : 'Formato soportado:'}</p>
              <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
                <p>• <b>Código</b> (requerido)</p>
                <p>• <b>Nombre</b> (requerido)</p>
                {isServiceView && <p>• <b>Descripción</b></p>}
                <p>• <b>Nota comercial</b> (máximo 100 caracteres)</p>
                <p>• <b>Categoría</b></p>
                <p>• <b>{isServiceView ? 'Precio base / Minorista' : 'Precios por lista'}</b></p>
                {canViewInventoryCost && <p>• <b>{isServiceView ? 'Costo del servicio' : 'Costo'}</b></p>}
                {isServiceView ? <><p>• <b>Tasa IVA (%)</b> (0 para exento)</p><p>• <b>Disponible</b> (SI/NO)</p><p>• Sin bodega, stock ni variantes</p></> : <><p>• <b>Productos</b> y <b>Variantes</b></p><p>• <b>Atributos</b> dinámicos por fila</p><p>• <b>Precios</b>: PRODUCTO / VARIANTE</p><p>• <b>Inventario</b> por SKU y bodega</p><p>• Sin stock automático para variantes</p></>}
              </div>
              <Button variant="outline" size="sm" className="mt-4 w-full text-xs font-bold" onClick={handleDownloadTemplate}>
                <Download className="mr-2 size-3" />
                Descargar Plantilla de Ejemplo
              </Button>
            </div>
          </div>
          <DialogFooter className="mt-2 pt-2 border-t" data-tour="inventory-import-actions">
            <Button variant="outline" onClick={() => setImportModalOpen(false)} disabled={importing || previewLoading || previewMounting}>
              Cerrar
            </Button>
            {importFileName && (
              <Button 
                onClick={handleOpenImportPreview}
                disabled={importing || importProcessing || previewLoading || previewMounting || importData.length === 0}
                className="bg-primary text-primary-foreground font-bold"
              >
                {previewLoading || previewMounting ? <><Loader2 className="mr-2 size-3.5 animate-spin" />Preparando previsualización...</> : importProcessing ? 'Procesando archivos...' : 'Previsualizar importación'}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
        </Dialog>

      <Dialog open={initialImportConfirmOpen && !importing} onOpenChange={setInitialImportConfirmOpen}>
        <DialogContent>
          <DialogHeader data-tour="inventory-initial-confirm-title">
             <DialogTitle>Formalizar importación</DialogTitle>
             <DialogDescription>Esta acción procesará {importData.filter((row) => !row._hasError).length} {isServiceView ? 'servicios' : 'registros de catálogo'} y omitirá {importData.filter((row) => row._hasError).length} fila(s) con errores. {isServiceView ? 'La tasa IVA indicada se guardará en el servicio; los servicios no manejan bodega, stock ni variantes.' : 'Los SKU existentes se controlan por sucursal y sin distinguir mayúsculas/minúsculas.'} {isServiceView ? `El precio base Minorista se guardará en ${importCurrency}; las demás listas se configuran desde Servicios.` : `Los precios configurados se guardarán en ${importCurrency}; las listas sin precio quedarán pendientes.`} Escribe IMPORTAR para confirmar.</DialogDescription>
          <InventoryViewTutorial label="Cómo confirmar importación" targetPrefix="inventory-initial-confirm" copy={{ data: { description: 'Escribe IMPORTAR únicamente después de revisar las filas válidas, errores y advertencias.' }, actions: { description: `Confirma la importación para crear ${isServiceView ? 'los servicios' : 'los productos nuevos'}.` } }} />
          </DialogHeader>
          <div className="space-y-3" data-tour="inventory-initial-confirm-data">
            <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
              <label htmlFor="initial-import-reimport-mode" className="text-xs font-black uppercase tracking-wider text-muted-foreground">Si el SKU ya existe en esta sucursal</label>
              <select
                id="initial-import-reimport-mode"
                value={initialImportReimportMode}
                onChange={(event) => setInitialImportReimportMode(event.target.value as InitialImportReimportMode)}
                className="mt-2 h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-semibold text-foreground outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="REJECT">Omitirlo y reportarlo como incidencia</option>
                <option value="MERGE">Actualizar el registro existente</option>
              </select>
              <p className="mt-2 text-xs text-muted-foreground">
                {initialImportReimportMode === 'MERGE'
                  ? 'Se conserva el ID, historial, costo y stock del SKU exacto; se actualizan los datos maestros permitidos y se agregan variantes nuevas. Si eliges un existente desde la alerta con stock, se registra una entrada y se calcula el ponderado.'
                  : 'No se modificará el producto existente. La fila quedará reportada para revisión.'}
              </p>
            </div>
            <Input value={initialImportConfirmText} onChange={(event) => setInitialImportConfirmText(event.target.value.toUpperCase())} placeholder="IMPORTAR" autoFocus />
          </div>
          <DialogFooter data-tour="inventory-initial-confirm-actions"><Button variant="outline" onClick={() => setInitialImportConfirmOpen(false)}>Cancelar</Button><Button onClick={handleFinalInitialImport} disabled={initialImportConfirmText !== 'IMPORTAR' || importing}>Confirmar importación</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportProgressOverlay
        open={importing}
        progress={importProgress}
        title={`Importando ${isServiceView ? 'servicios' : 'productos'}`}
        description={importProgress >= 55 && imageArchiveFileName
          ? `Subiendo y vinculando las imágenes con los ${isServiceView ? 'servicios' : 'productos'} por SKU. No cierres esta ventana.`
          : 'Estamos guardando el catálogo y sus precios. No cierres esta ventana.'}
      />
      <ImportProgressOverlay open={bulkImageUploading} progress={bulkImageProgress} title="Actualizando imágenes" description={`Subiendo y vinculando las imágenes con los ${isServiceView ? 'servicios' : 'productos'} por SKU. No cierres esta ventana.`} />


      <Dialog open={importResults !== null} onOpenChange={(open) => { if (!open) setImportResults(null); }}>
        <DialogContent className="flex max-h-[min(88vh,calc(100dvh-1rem))] w-[calc(100vw-1rem)] max-w-2xl flex-col overflow-hidden">
          <DialogHeader data-tour="inventory-request-title">
            <div className="flex flex-col items-center gap-3 py-3 text-center">
              <div className={`flex size-16 animate-in zoom-in items-center justify-center rounded-full duration-500 ${importResults?.failed ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success'}`}>
                {importResults?.failed ? <AlertTriangle className="size-9" /> : <CheckCircle2 className="size-9" />}
              </div>
              <DialogTitle className="text-xl">{importResults?.failed ? 'Importación con incidencias' : 'Importación completada'}</DialogTitle>
               <DialogDescription>{importResults?.failed ? 'Consulta el mensaje completo y corrige las incidencias antes de volver a importar.' : isServiceView ? 'Los servicios ya están disponibles y la vista se actualizó correctamente.' : 'El inventario ya está disponible y la vista se actualizó correctamente.'}</DialogDescription>
            </div>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-success">{formatQuantityNumber(importResults?.success || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Importados</p></div>
            <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-warning">{formatQuantityNumber(importResults?.skipped || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Omitidos</p></div>
            <div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-destructive">{formatQuantityNumber(importResults?.failed || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">Incidencias</p></div>
          </div>
          {Boolean(importResults?.warnings?.length) && <p className="shrink-0 whitespace-pre-wrap break-words rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-warning dark:text-warning">{importResults?.warnings?.join('\n')}</p>}
          {Boolean(importResults?.errors?.length) && (
            <section role="alert" aria-label="Detalle completo de incidencias" className="min-h-0 flex-1 overflow-hidden rounded-xl border border-destructive/30 bg-destructive/5 p-3">
              <h3 className="mb-2 text-xs font-black uppercase tracking-wider text-destructive">Detalle completo de incidencias</h3>
              <ol className="max-h-[34vh] space-y-2 overflow-y-auto pr-2 text-xs text-foreground">
                {(importResults?.errors || []).map((error, index, errors) => <li key={`${index}-${error}`} className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{errors.length > 1 ? `${index + 1}. ` : ''}{error}</li>)}
              </ol>
            </section>
          )}
          <DialogFooter className="shrink-0">
            <Button className="w-full" onClick={() => setImportResults(null)}>Continuar al inventario</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportProgressOverlay
        open={previewLoading || previewMounting}
        progress={previewProgress}
        title={previewLoading ? 'Preparando previsualización' : 'Montando la previsualización'}
        description={previewLoading ? 'Leyendo el archivo, validando columnas y preparando los registros para edición.' : 'Preparando las filas visibles de forma virtualizada para que la página siga respondiendo.'}
      />

      <ImageViewer
        open={expandedProductImage !== null}
        onOpenChange={(open) => { if (!open) setExpandedProductImage(null); }}
        src={expandedProductImage?.src}
        alt={expandedProductImage?.alt || `Imagen del ${entityLabel}`}
        title={expandedProductImage?.alt || `Imagen del ${entityLabel}`}
      />

      <Dialog open={solicitudOpen} onOpenChange={(o) => { if (!o) closeSolicitud(); }}>
        <DialogContent className="!flex !w-[calc(100vw-1rem)] !max-w-[1100px] max-h-[min(90vh,calc(100dvh-1rem))] flex-col overflow-hidden rounded-3xl p-4 sm:p-6">
          <DialogHeader className="shrink-0 border-b border-border/40 pb-4">
            <DialogTitle className="flex min-w-0 flex-wrap items-center gap-2 pr-8">
              <PackageSearch className="size-4 shrink-0 text-primary" />
              <span className="min-w-0 break-words">Solicitud de compra</span>
              <Badge variant="outline" className="text-[10px]">{solicitudOnlySelected ? 'Selección de tabla' : 'Búsqueda de productos'}</Badge>
              <Badge variant="secondary" className="text-[10px]">{solicitudProducts.length} productos</Badge>
              {solicitudCatalogLoading && <Badge variant="outline" className="gap-1 text-[10px] text-primary"><Loader2 className="size-3 animate-spin" /> Cargando productos</Badge>}
            </DialogTitle>
            <DialogDescription className="break-words pr-8">
              {solicitudOnlySelected
                ? 'Se muestran inicialmente los productos que seleccionaste en la tabla. Usa el buscador para localizar y agregar otro producto.'
                : 'El catálogo se muestra como antes. Para localizar un producto, búscalo por nombre, código o categoría.'} La solicitud se guardará en Compras &gt; Solicitudes.
            </DialogDescription>
            <InventoryViewTutorial label="Cómo crear una solicitud de compra" targetPrefix="inventory-request" copy={{ data: { description: solicitudOnlySelected ? 'Completa los datos de la solicitud, revisa la selección de la tabla y usa el buscador para agregar productos por nombre, código o categoría.' : 'Selecciona empleado, bodega, justificación, fecha, prioridad y productos a solicitar. Para agregar un producto adicional, búscalo por nombre, código o categoría.' }, actions: { description: 'Crea la solicitud para enviarla al flujo de Compras.' } }} />
          </DialogHeader>
          {solicitudProducts.length > 0 && (
            <section className="shrink-0 rounded-2xl border border-primary/25 bg-primary/[0.04] p-3" aria-labelledby="solicitud-selected-products-title">
              <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div id="solicitud-selected-products-title" className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-primary">
                    <Check className="size-4 shrink-0" /> Productos incluidos
                    <Badge variant="secondary" className="text-[10px]">{solicitudProducts.length}</Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">Estos productos permanecen visibles aunque busques otro. Puedes ajustar cantidades o quitarlos desde aquí.</p>
                </div>
                <Button type="button" size="sm" variant="outline" className="h-8 w-fit shrink-0 rounded-lg px-2.5 text-[10px] font-black uppercase tracking-wider" onClick={() => setSolicitudOnlySelected((value) => !value)} disabled={solicitudCreating}>
                  {solicitudOnlySelected ? 'Ver catálogo completo' : 'Mostrar solo incluidos'}
                </Button>
              </div>
              <div className="mt-3 grid max-h-32 min-w-0 gap-2 overflow-y-auto pr-1 sm:grid-cols-2" role="list" aria-label="Productos incluidos en la solicitud">
                {solicitudProducts.map((item) => (
                  <div key={item.productId} role="listitem" className="flex min-w-0 items-center gap-2 rounded-xl border border-primary/20 bg-background/80 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[11px] font-bold" title={item.productName}>{item.productName}</span>
                      <span className="block truncate font-mono text-[9px] text-muted-foreground" title={item.code || undefined}>{item.code || 'Sin código'}</span>
                    </div>
                    {item.isVariable ? (
                      <Badge variant="outline" className="shrink-0 text-[9px]">{formatInventoryQuantity(item.quantity)} uds. · variantes</Badge>
                    ) : (
                      <Input type="number" min={1} showStepper stepperWrapperClassName="w-20 shrink-0" className="h-8 w-20 shrink-0 pr-9 text-right text-xs tabular-nums" value={item.quantity} onChange={(event) => updateSolicitudQuantity(item.productId, Number(event.target.value))} disabled={solicitudCreating} aria-label={`Cantidad de ${item.productName}`} />
                    )}
                    <button type="button" className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={() => removeSolicitudProduct(item.productId)} disabled={solicitudCreating} aria-label={`Quitar ${item.productName} de la solicitud`} title="Quitar de la solicitud">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-1" data-tour="inventory-request-data">
          <div className="space-y-4 pt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {solicitudRequesterMode === 'EMPLOYEE' ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold">Empleado solicitante *</label>
                  <Select value={solicitudEmployeeId} onValueChange={setSolicitudEmployeeId} disabled={solicitudCreating || solicitudRequesterLoading}>
                    <SelectTrigger className="h-9"><SelectValue placeholder={solicitudRequesterLoading ? 'Cargando...' : 'Seleccionar empleado...'} /></SelectTrigger>
                    <SelectContent>
                      {solicitudEmployees.length === 0 && <SelectItem value="__none__" disabled>No hay empleados registrados</SelectItem>}
                      {solicitudEmployees.map((emp: any) => (
                        <SelectItem key={emp.id} value={emp.id}>{emp.firstName} {emp.lastName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : solicitudRequesterMode === 'SALES_SELLER' ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold">Vendedor (opcional)</label>
                  <Select
                    value={solicitudSalesSellerId || '__none__'}
                    onValueChange={(value) => setSolicitudSalesSellerId(value === '__none__' ? '' : value)}
                    disabled={solicitudCreating || solicitudRequesterLoading}
                  >
                    <SelectTrigger className="h-9"><SelectValue placeholder={solicitudRequesterLoading ? 'Cargando...' : 'Seleccionar vendedor (opcional)'} /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Sin vendedor asignado</SelectItem>
                      {solicitudSalesSellers.length === 0
                        ? <SelectItem value="__empty__" disabled>No hay vendedores activos</SelectItem>
                        : solicitudSalesSellers.map((seller) => <SelectItem key={seller.id} value={seller.id}>{seller.name}{seller.code ? ` · ${seller.code}` : ''}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold">Solicitante</label>
                  <Select value="" disabled><SelectTrigger className="h-9"><SelectValue placeholder="Cargando configuración de la sucursal..." /></SelectTrigger></Select>
                </div>
              )}
              <SingleWarehouseGate warehouses={warehouses} value={solicitudWarehouseId} onAssign={setSolicitudWarehouseId}>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold">Bodega destino *</label>
                  <Select value={solicitudWarehouseId} onValueChange={setSolicitudWarehouseId} disabled={solicitudCreating}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Seleccionar..." /></SelectTrigger>
                    <SelectContent>
                      {warehouses.length === 0 && <SelectItem value="__none__" disabled>No hay bodegas registradas</SelectItem>}
                      {warehouses.map((w: any) => (
                        <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </SingleWarehouseGate>
              {solicitudFuelTrace && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold" htmlFor="request-supplier-order-code">Pedido del proveedor Nº</label>
                  <Input id="request-supplier-order-code" className="h-9" maxLength={40} value={solicitudSupplierOrderCode} disabled={solicitudCreating} onChange={(e) => setSolicitudSupplierOrderCode(e.target.value)} placeholder="Si el proveedor ya lo dio" data-testid="new-request-supplier-code" />
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-bold">Justificación</label>
                <Input className="h-9" value={solicitudJustification} onChange={(e) => setSolicitudJustification(e.target.value)} placeholder="Motivo de la solicitud..." />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold">Fecha requerida</label>
                <Input type="date" className="h-9" value={solicitudRequiredDate} onChange={(e) => setSolicitudRequiredDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold">Prioridad</label>
                <Select value={normalizePurchasePriority(solicitudPriority)} onValueChange={(value) => setSolicitudPriority(normalizePurchasePriority(value))} disabled={solicitudCreating}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {PURCHASE_PRIORITY_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.03] p-3">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="text-xs font-black uppercase tracking-wide">{solicitudOnlySelected ? 'Productos seleccionados' : 'Productos para solicitar'}</div>
                  <p className="text-[11px] text-muted-foreground">{solicitudOnlySelected ? 'La solicitud parte de tu selección. Busca por nombre, código o categoría para agregar otro producto.' : 'El catálogo se muestra como antes. Puedes filtrar por nombre, código, categoría, stock o bodega.'}</p>
                </div>
                <Badge variant="secondary" className="w-fit text-[10px]">{solicitudOnlySelected ? (solicitudProductSearch.trim() ? `${filteredSolicitudProducts.length} resultados` : `${filteredSolicitudProducts.length} seleccionados`) : `${filteredSolicitudProducts.length} visibles · ${solicitudProducts.length} incluidos`}</Badge>
              </div>
              <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                <div className={`relative ${solicitudOnlySelected ? 'md:col-span-3' : 'md:col-span-1'}`}>
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="solicitud-product-search"
                    value={solicitudProductSearch}
                    onChange={(event) => setSolicitudProductSearch(event.target.value)}
                    placeholder={solicitudOnlySelected ? 'Buscar para agregar por nombre, código o categoría...' : 'Buscar por nombre, código o categoría...'}
                    className="h-9 bg-background pl-9 pr-9"
                    disabled={solicitudCreating}
                    autoComplete="off"
                    aria-label="Buscar productos por nombre, código o categoría"
                  />
                  {solicitudProductSearch && (
                    <button type="button" className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setSolicitudProductSearch('')} aria-label="Limpiar búsqueda de productos">
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                {!solicitudOnlySelected && <Select value={solicitudCategoryFilter} onValueChange={setSolicitudCategoryFilter} disabled={solicitudCreating}>
                  <SelectTrigger className="h-9 bg-background"><SelectValue placeholder="Todas las categorías" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todas las categorías</SelectItem>
                    {solicitudCategories.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>}
                {!solicitudOnlySelected && <Select value={solicitudStockFilter} onValueChange={(value) => setSolicitudStockFilter(value as typeof solicitudStockFilter)} disabled={solicitudCreating}>
                  <SelectTrigger className="h-9 bg-background"><SelectValue placeholder="Todos los niveles de stock" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Todos los niveles de stock</SelectItem>
                    <SelectItem value="AVAILABLE">Sobre el mínimo</SelectItem>
                    <SelectItem value="LOW">Bajo el mínimo</SelectItem>
                    <SelectItem value="OUT">Sin existencia</SelectItem>
                  </SelectContent>
                </Select>}
              </div>
              <SingleWarehouseGate isFilter warehouses={warehouses} value={solicitudWarehouseFilter === 'ALL' ? '' : solicitudWarehouseFilter}>
                {!solicitudOnlySelected && <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">Filtrar stock por bodega</label>
                  <Select value={solicitudWarehouseFilter} onValueChange={setSolicitudWarehouseFilter} disabled={solicitudCreating}>
                    <SelectTrigger className="h-8 w-full bg-background text-xs sm:w-72"><SelectValue placeholder="Todas las bodegas" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todas las bodegas</SelectItem>
                      {warehouses.map((warehouse: any) => <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>}
              </SingleWarehouseGate>
              <div className="max-h-[min(42vh,28rem)] max-w-full overflow-x-hidden overflow-y-auto rounded-xl border border-border/60 bg-background/70">
                {solicitudCatalogLoading ? (
                  <div className="flex items-center justify-center gap-2 px-3 py-8 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Cargando productos...</div>
                ) : filteredSolicitudProducts.length > 0 ? (
                  <>
                    <div className="hidden max-w-full overflow-hidden md:block">
                      <Table className="w-full table-fixed" containerClassName="overflow-x-hidden">
                        <TableHeader>
                          <TableRow>
                            <TableHead className="w-[8%] text-center font-black text-[10px] uppercase">Sel.</TableHead>
                            <TableHead className="w-[37%] font-black text-[10px] uppercase">Producto</TableHead>
                            <TableHead className="w-[20%] font-black text-[10px] uppercase">Categoría</TableHead>
                            <TableHead className="w-[10%] text-right font-black text-[10px] uppercase">Stock</TableHead>
                            <TableHead className="w-[10%] text-right font-black text-[10px] uppercase">Min</TableHead>
                            <TableHead className="w-[15%] text-right font-black text-[10px] uppercase">Cantidad</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {visibleSolicitudProducts.map((product: any) => {
                            const selectedItem = solicitudProducts.find((item) => item.productId === product.id);
                            const snapshot = getSolicitudProductSnapshot(product);
                            const isSelected = Boolean(selectedItem);
                            return (
                              <TableRow key={product.id} className={isSelected ? 'bg-primary/[0.06]' : undefined}>
                                <TableCell className="text-center align-middle">
                                  <Checkbox checked={isSelected} onCheckedChange={() => toggleSolicitudProduct(product)} disabled={solicitudCreating} aria-label={`Seleccionar ${product.name}`} />
                                </TableCell>
                                <TableCell className="max-w-0 whitespace-normal align-middle text-xs font-medium">
                                  <div className="min-w-0">
                                    <span className="block break-words">{product.name}</span>
                                    <span className="block break-all font-mono text-[10px] text-muted-foreground">{product.code || 'Sin código'}</span>
                                    {isSelected && selectedItem?.isVariable && selectedItem.variants?.length ? (
                                      <div className="mt-2 space-y-1.5 rounded-lg border border-primary/20 bg-primary/5 p-2 text-left">
                                        <div className="flex items-center justify-between gap-2 text-[9px] font-black uppercase tracking-wide text-primary">
                                          <span>Distribución por variante</span>
                                          <span className="tabular-nums">Total: {getSolicitudVariantAllocation(selectedItem).allocated} uds.</span>
                                        </div>
                                        {selectedItem.variants.map((variant) => (
                                          <div key={variant.id} className="flex items-center justify-between gap-2">
                                            <span className="min-w-0 truncate text-[10px] font-medium">{variantLabel(variant)}{variant.sku ? <span className="ml-1 font-mono text-[9px] text-muted-foreground">· {variant.sku}</span> : null}</span>
                                            <Input
                                              type="number"
                                              min={0}
                                              showStepper
                                              stepperWrapperClassName="w-20 shrink-0"
                                              className="h-7 w-20 shrink-0 pr-9 text-right text-[10px] tabular-nums"
                                              value={selectedItem.variantQuantities?.[variant.id] || ''}
                                              onChange={(event) => updateSolicitudVariantQuantity(product.id, variant.id, Number(event.target.value))}
                                              disabled={solicitudCreating}
                                              aria-label={`Cantidad de ${variantLabel(variant)}`}
                                            />
                                          </div>
                                        ))}
                                        {!getSolicitudVariantAllocation(selectedItem).complete && <p className="text-[9px] font-semibold text-destructive">Captura al menos una unidad en una variante.</p>}
                                      </div>
                                    ) : null}
                                  </div>
                                </TableCell>
                                <TableCell className="max-w-0 whitespace-normal align-middle text-xs text-muted-foreground"><span className="block break-words">{product.category?.name || product.categoryName || 'Sin categoría'}</span></TableCell>
                                <TableCell className={`align-middle text-right text-xs tabular-nums ${snapshot.currentStock !== null && snapshot.currentStock <= Number(snapshot.minStock || 0) ? 'font-bold text-warning' : ''}`}>{snapshot.currentStock === null ? '—' : formatInventoryQuantity(snapshot.currentStock)}</TableCell>
                                <TableCell className="align-middle text-right text-xs tabular-nums">{snapshot.minStock === null ? '—' : formatInventoryQuantity(snapshot.minStock)}</TableCell>
                                <TableCell className="align-middle text-right">
                                  {isSelected && selectedItem.isVariable ? (
                                    <span className="ml-auto block w-full max-w-[6rem] rounded-md border border-primary/20 bg-primary/5 px-2 py-1.5 text-right text-xs font-black tabular-nums text-primary" aria-label={`Total por variantes de ${product.name}`}>
                                      {formatInventoryQuantity(selectedItem.quantity)} uds.
                                    </span>
                                  ) : (
                                    <Input type="number" min={1} showStepper stepperWrapperClassName="ml-auto w-full max-w-[6rem]" className="ml-auto h-8 w-full max-w-[6rem] pr-9 text-right text-xs" value={isSelected ? selectedItem.quantity : ''} onChange={(event) => updateSolicitudQuantity(product.id, Number(event.target.value))} disabled={!isSelected || solicitudCreating} placeholder="—" aria-label={`Cantidad total a solicitar de ${product.name}`} />
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="grid gap-2 p-2 md:hidden">
                      {visibleSolicitudProducts.map((product: any) => {
                        const selectedItem = solicitudProducts.find((item) => item.productId === product.id);
                        const snapshot = getSolicitudProductSnapshot(product);
                        const isSelected = Boolean(selectedItem);
                        return (
                          <article key={product.id} className={`min-w-0 rounded-xl border p-3 transition-colors ${isSelected ? 'border-primary/50 bg-primary/[0.06]' : 'border-border/60 bg-background/70'}`}>
                            <div className="flex min-w-0 items-start gap-3">
                              <Checkbox className="mt-0.5 shrink-0" checked={isSelected} onCheckedChange={() => toggleSolicitudProduct(product)} disabled={solicitudCreating} aria-label={`Seleccionar ${product.name}`} />
                              <div className="min-w-0 flex-1">
                                <p className="break-words text-sm font-bold leading-tight">{product.name}</p>
                                <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">{product.code || 'Sin código'}</p>
                                <Badge variant="outline" className="mt-2 max-w-full whitespace-normal break-words text-[10px] font-medium">{product.category?.name || product.categoryName || 'Sin categoría'}</Badge>
                              </div>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                              <div className="rounded-lg border border-border/50 bg-muted/20 px-2.5 py-2">
                                <span className="block text-[10px] font-black uppercase tracking-wide text-muted-foreground">Stock actual</span>
                                <span className={`mt-1 block font-bold tabular-nums ${snapshot.currentStock !== null && snapshot.currentStock <= Number(snapshot.minStock || 0) ? 'text-warning' : ''}`}>{snapshot.currentStock === null ? '—' : formatInventoryQuantity(snapshot.currentStock)}</span>
                              </div>
                              <div className="rounded-lg border border-border/50 bg-muted/20 px-2.5 py-2">
                                <span className="block text-[10px] font-black uppercase tracking-wide text-muted-foreground">Mínimo</span>
                                <span className="mt-1 block font-bold tabular-nums">{snapshot.minStock === null ? '—' : formatInventoryQuantity(snapshot.minStock)}</span>
                              </div>
                            </div>
                            {!isSelected || !selectedItem.isVariable ? (
                              <div className="mt-3 flex items-center justify-between gap-3 border-t border-border/40 pt-3">
                                <label htmlFor={`solicitud-quantity-${product.id}`} className="min-w-0 text-xs font-bold">Cantidad total a solicitar</label>
                                <Input id={`solicitud-quantity-${product.id}`} type="number" min={1} showStepper stepperWrapperClassName="w-24 shrink-0" className="h-9 w-24 shrink-0 pr-9 text-right text-xs" value={isSelected ? selectedItem.quantity : ''} onChange={(event) => updateSolicitudQuantity(product.id, Number(event.target.value))} disabled={!isSelected || solicitudCreating} placeholder="—" aria-label={`Cantidad total a solicitar de ${product.name}`} />
                              </div>
                            ) : null}
                            {isSelected && selectedItem?.isVariable && selectedItem.variants?.length ? (
                              <div className="mt-3 space-y-2 rounded-lg border border-primary/20 bg-primary/5 p-2.5">
                                <div className="flex items-center justify-between gap-2 text-[9px] font-black uppercase tracking-wide text-primary">
                                  <span>Distribución por variante</span>
                                  <span className="tabular-nums">Total: {getSolicitudVariantAllocation(selectedItem).allocated} uds.</span>
                                </div>
                                {selectedItem.variants.map((variant) => (
                                  <div key={variant.id} className="flex items-center justify-between gap-2">
                                    <span className="min-w-0 truncate text-[10px] font-medium">{variantLabel(variant)}{variant.sku ? <span className="ml-1 font-mono text-[9px] text-muted-foreground">· {variant.sku}</span> : null}</span>
                                    <Input
                                      type="number"
                                      min={0}
                                      showStepper
                                      stepperWrapperClassName="w-24 shrink-0"
                                      className="h-8 w-24 shrink-0 pr-9 text-right text-xs tabular-nums"
                                      value={selectedItem.variantQuantities?.[variant.id] || ''}
                                      onChange={(event) => updateSolicitudVariantQuantity(product.id, variant.id, Number(event.target.value))}
                                      disabled={solicitudCreating}
                                      aria-label={`Cantidad de ${variantLabel(variant)}`}
                                    />
                                  </div>
                                ))}
                                {!getSolicitudVariantAllocation(selectedItem).complete && <p className="text-[9px] font-semibold text-destructive">Captura al menos una unidad en una variante.</p>}
                              </div>
                            ) : null}
                          </article>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <div className="px-3 py-8 text-center text-xs text-muted-foreground">
                    <p>{solicitudOnlySelected && !solicitudProductSearch.trim() ? 'No quedan productos seleccionados en la tabla.' : 'No se encontraron productos con los filtros seleccionados.'}</p>
                    {solicitudOnlySelected && !solicitudProductSearch.trim() && <p className="mt-1 text-[11px]">Busca por nombre, código o categoría para agregar otro producto.</p>}
                  </div>
                )}
              </div>
              {filteredSolicitudProducts.length > SOLICITUD_PAGE_SIZE && (
                <div className="flex flex-col gap-2 pt-1 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Mostrando {((safeSolicitudPage - 1) * SOLICITUD_PAGE_SIZE) + 1}–{Math.min(safeSolicitudPage * SOLICITUD_PAGE_SIZE, filteredSolicitudProducts.length)} de {filteredSolicitudProducts.length} productos
                  </span>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <Button type="button" variant="outline" size="icon" className="size-8" onClick={() => setSolicitudPage((page) => Math.max(1, page - 1))} disabled={safeSolicitudPage === 1 || solicitudCatalogLoading} aria-label="Página anterior de productos">
                      <ChevronLeft className="size-4" />
                    </Button>
                    <span className="min-w-20 text-center font-semibold">Página {safeSolicitudPage} de {solicitudPageCount}</span>
                    <Button type="button" variant="outline" size="icon" className="size-8" onClick={() => setSolicitudPage((page) => Math.min(solicitudPageCount, page + 1))} disabled={safeSolicitudPage === solicitudPageCount || solicitudCatalogLoading} aria-label="Página siguiente de productos">
                      <ChevronRight className="size-4" />
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
          <DialogFooter className="shrink-0 gap-2 border-t border-border/40 pt-4 sm:gap-0" data-tour="inventory-request-actions">
            <Button className="w-full sm:w-auto" variant="outline" onClick={closeSolicitud} disabled={solicitudCreating}><X className="mr-1 size-3.5" /> Cancelar</Button>
            <Button className="w-full sm:w-auto" onClick={handleCreateSolicitud} disabled={solicitudCreating || solicitudRequesterLoading || !solicitudRequesterMode || solicitudProducts.length === 0 || !solicitudWarehouseId || (solicitudRequesterMode === 'EMPLOYEE' && !solicitudEmployeeId)}>
              {solicitudCreating && <Loader2 className="size-3.5 mr-1 animate-spin" />}
              <Send className="size-3.5 mr-1" /> Crear Solicitud
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <LabelPrintModal
        open={labelModalOpen}
        onClose={() => setLabelModalOpen(false)}
        products={products.filter((p: any) => String(p.itemType || p.type || 'PRODUCT').toUpperCase() === 'PRODUCT')}
        companyName={user?.tenantName || 'Nova Hub'}
      />

      </Card>
    </>
    );
}
