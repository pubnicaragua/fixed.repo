import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useEffect, useMemo, useRef, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { AlertTriangle, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleDollarSign, CircleHelp, Download, FileSpreadsheet, History, Layers, ListChecks, Loader2, Package, Pencil, Plus, Search, Settings2, Square, SquareCheckBig, Tag, Upload, Users, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { HorizontalTableScroller } from '../ui/HorizontalTableScroller';
import { priceListsService, type PriceListItem } from '../../services/price-lists.service';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { GuidedTour, type GuidedTourStep } from '../ui/GuidedTour';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { ImportReviewSummary } from '../ui/ImportReviewSummary';
import { ImportPreviewField, ImportPreviewMobileCard, importPreviewFieldClass } from '../ui/ImportPreviewMobile';
import { useImportPreviewLayout } from '../../hooks/useImportPreviewLayout';
import { useUserViewPreferences } from '../../hooks/useUserViewPreferences';
import { formatSalesAmount } from '../../utils/salesPriceList';
import { filterAllowedPriceLists } from '../../utils/permissions';
import { formatExchangeRate } from '../../utils/currency';
import { toast } from '@/app/services/toast';
import { SalesViewTutorial } from './SalesViewTutorial';
import { SalesKpiCard } from './SalesKpiCard';
import { SalesActionTooltip } from './SalesActionTooltip';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { VirtualizedImportList, useVirtualizedImportRows } from '../ui/VirtualizedImportList';
import { buildDownloadFileName } from '../../utils/exportFileNames';
import { AuditHistoryModal } from '../ui/AuditHistoryModal';
import { PriceListCustomersDialog } from './PriceListCustomersDialog';
import { PriceListRowsTable } from './PriceListRowsTable';
import { PriceVariantsDialog } from './PriceVariantsDialog';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { PriceListPricingEditor, PriceListPricingModeSelect, type PriceListPricingMode } from '../ui/PriceListPricingEditor';
import { priceFromCost } from '../../utils/marginPricing';

interface PriceListsViewProps { products?: any[]; onRefresh?: () => void; isSidebarCollapsed?: boolean; }
type ImportRow = { code: string; name: string; cost: number | ''; prices: Record<string, number | ''>; error?: string };
type PriceImportResult = { updated: number; unchanged: number; errors: string[] };

const currencyLabel = (currency: string) => currency === 'USD' ? 'Dólares' : 'Córdobas';
const normalize = (value: unknown) => String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const resolveSharedPricingMode = (items: Array<PriceListItem | null | undefined>): PriceListPricingMode => {
  const configuredItems = items.filter((item): item is PriceListItem => Boolean(item));
  return configuredItems.length > 0 && configuredItems.every((item) => item.pricingMode === 'MARGIN') ? 'MARGIN' : 'FIXED';
};
const PRICE_MATRIX_COLUMN_WIDTHS = { selection: 40, code: 96, item: 256, category: 160, list: 176, actions: 208 };

const PRICE_LISTS_TOUR_STEPS: GuidedTourStep[] = [
  { target: '[data-tour="price-lists-title"]', title: 'Vista de Listas de precios', description: 'Aquí administras las tarifas de venta de productos y servicios. Usa las pestañas para mantener cada matriz separada.', tip: 'Minorista, Mayorista y Distribuidor vienen como listas predeterminadas. Las demás listas se agregan después.', placement: 'bottom' },
  { target: '[data-tour="price-lists-new"]', title: 'Crear una nueva lista', description: 'Usa Nueva lista para agregar una tarifa adicional, por ejemplo Promocional o Institucional. El sistema genera automáticamente su código.', placement: 'bottom' },
  { target: '[data-tour="price-lists-columns"]', title: 'Configurar columnas', description: 'Elige qué listas se ven en la tabla. La misma selección define las columnas que aparecerán al descargar o importar una plantilla.', placement: 'bottom' },
  { target: '[data-tour="price-lists-search"]', title: 'Buscar artículos', description: 'Filtra la matriz activa por código, SKU, nombre, categoría o SKU de variante. La paginación se reinicia al cambiar la búsqueda.', placement: 'bottom' },
  { target: '[data-tour="price-lists-currency"]', title: 'Moneda de visualización', description: 'La matriz usa la moneda seleccionada en el topbar para consultar y editar precios. El cálculo utiliza la tasa global configurada y conserva el valor base.', placement: 'bottom' },
  { target: '[data-tour="price-lists-pagination"]', title: 'Paginación', description: 'La matriz inicia con 50 productos por página para mantener la vista ágil. Puedes desactivarla o cambiar el tamaño cuando lo necesites.', placement: 'bottom' },
  { target: '[data-tour="price-lists-template"]', title: 'Descargar plantilla', description: 'Selecciona filas en la tabla y descarga una plantilla con los precios existentes y las listas visibles. La pestaña Productos incluye el costo de referencia.', placement: 'bottom' },
  { target: '[data-tour="price-lists-import"]', title: 'Importar precios', description: 'Carga una plantilla de productos o servicios desde su pestaña. El sistema identifica cada registro por código o SKU y permite revisar y editar los valores antes de confirmar.', tip: 'Las celdas vacías no cambian precios existentes. Las incidencias se corrigen antes de confirmar y el proceso muestra porcentaje y resultado final.', placement: 'bottom' },
  { target: '[data-tour="price-lists-matrix"]', title: 'Matriz y edición', description: 'Cada fila representa un producto o servicio y cada columna una lista. Haz clic en el lápiz para editar los precios visibles de esa fila y guarda una sola vez.', placement: 'top' },
];

function PriceImportPreviewPage({
  rows,
  fileName,
  lists,
  itemLabel,
  showCost,
  currency,
  rate,
  baseCurrency,
  isSidebarCollapsed,
  importing,
  progress,
  result,
  onRowUpdate,
  onBack,
  onConfirm,
  onDone,
}: {
  rows: ImportRow[];
  fileName: string;
  lists: any[];
  itemLabel: string;
  showCost: boolean;
  currency: 'NIO' | 'USD';
  rate: number;
  baseCurrency: string;
  isSidebarCollapsed: boolean;
  importing: boolean;
  progress: number;
  result: PriceImportResult | null;
  onRowUpdate: (index: number, field: string, value: string) => void;
  onBack: () => void;
  onConfirm: () => void;
  onDone: () => void;
}) {
  useImportPreviewLayout();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const validRows = rows.filter((row) => !row.error).length;
  const issueRows = rows.length - validRows;
  const gridTemplate = `80px 176px minmax(256px, 1fr) ${showCost ? '144px ' : ''}${lists.map(() => '144px').join(' ')} minmax(208px, 1fr)`;
  const tableVirtualizer = useVirtualizedImportRows(rows.length, tableScrollRef, 58, { overscan: 2 });

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(onDone, 2600);
    return () => window.clearTimeout(timer);
  }, [result, onDone]);

  const renderMobileCard = (row: ImportRow, index: number) => (
    <ImportPreviewMobileCard index={index} title={row.name || row.code} error={row.error}>
      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <ImportPreviewField label="Código / SKU"><Input className={`${importPreviewFieldClass} font-mono`} value={row.code} onChange={(event) => onRowUpdate(index, 'code', event.target.value)} disabled={importing} /></ImportPreviewField>
        <ImportPreviewField label="Producto"><Input className={importPreviewFieldClass} value={row.name} disabled /></ImportPreviewField>
        {showCost && <ImportPreviewField label={`Costo (${currencyLabel(currency)})`}><Input className={`${importPreviewFieldClass} text-right`} type="number" value={row.cost} disabled currencyPrecision /></ImportPreviewField>}
        {lists.map((list) => <ImportPreviewField key={list.id} label={list.name}><Input className={`${importPreviewFieldClass} text-right`} type="number" min="0" value={row.prices[list.code] ?? ''} onChange={(event) => onRowUpdate(index, list.code, event.target.value)} disabled={importing} currencyPrecision /></ImportPreviewField>)}
      </div>
    </ImportPreviewMobileCard>
  );

  return (
    <div data-import-preview-shell="true" className={`fixed inset-y-0 right-0 left-0 z-40 flex h-dvh min-h-0 flex-col overflow-hidden bg-background p-3 sm:p-6 ${isSidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-[270px]'}`}>
      <div className="mx-auto flex min-h-0 w-full max-w-[1800px] flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-primary">Actualización masiva</p>
            <h1 className="nh-module-title mt-1">Previsualizar precios</h1>
            <p className="mt-1 text-sm text-muted-foreground">Revisa y corrige los precios de {itemLabel.toLowerCase()} antes de actualizar las listas seleccionadas.</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
            <Badge variant="outline" className="border-primary/40 text-primary">Moneda: {currencyLabel(currency)}</Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Archivo cargado</p>
            <p className="truncate text-sm font-bold" title={fileName}>{fileName}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant="secondary">Tasa: {formatExchangeRate(currency === baseCurrency ? 1 : rate)}</Badge>
            {lists.map((list) => <Badge key={list.id} variant="outline">{list.name}</Badge>)}
          </div>
        </div>

        <ImportReviewSummary total={rows.length} valid={validRows} skipped={issueRows} entityLabel="actualizaciones de precio" />

        <div className="hidden min-h-0 min-w-0 flex-1 sm:flex">
        <HorizontalTableScroller scrollRef={tableScrollRef} scrollBehavior="auto" className="min-h-0 min-w-0 flex-1" tableClassName="overflow-x-auto overflow-y-auto scrollbar-overlay" label="Desplazamiento horizontal · columna por columna">
          <Table responsiveCards={false} containerClassName="w-max min-w-full max-w-none overflow-visible" className="block w-max min-w-[1050px]">
            <TableHeader className="sticky top-0 z-10 block bg-muted/95 backdrop-blur">
              <TableRow style={{ display: 'grid', gridTemplateColumns: gridTemplate }}>
                <TableHead className="w-20 min-w-20 whitespace-nowrap text-center">Estado</TableHead>
                <TableHead className="w-44">Código / SKU</TableHead>
                <TableHead className="min-w-64">{itemLabel}</TableHead>
                {showCost && <TableHead className="w-36 text-right">Costo</TableHead>}
                {lists.map((list) => <TableHead key={list.id} className="w-36 text-right">{list.name}</TableHead>)}
                <TableHead className="min-w-52">Validación</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody style={{ display: 'block', position: 'relative', height: tableVirtualizer.getTotalSize() }}>
              {tableVirtualizer.getVirtualItems().map((virtualRow) => {
                const index = virtualRow.index;
                const row = rows[index];
                return (
                <TableRow key={virtualRow.key} ref={tableVirtualizer.measureElement} data-index={index} style={{ display: 'grid', gridTemplateColumns: gridTemplate, position: 'absolute', left: 0, top: 0, width: '100%', transform: `translateY(${virtualRow.start}px)` }} className={row.error ? 'bg-rose-500/5' : ''}>
                  <TableCell className="text-center">{row.error ? <AlertTriangle className="mx-auto size-4 text-rose-500" /> : <CheckCircle2 className="mx-auto size-4 text-emerald-500" />}</TableCell>
                  <TableCell><Input className="h-9 font-mono text-xs" value={row.code} onChange={(event) => onRowUpdate(index, 'code', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell className="font-medium">{row.name || `${itemLabel} no encontrado`}</TableCell>
                  {showCost && <TableCell><Input className="h-9 text-right text-muted-foreground" type="number" value={row.cost} disabled currencyPrecision /></TableCell>}
                  {lists.map((list) => <TableCell key={list.id}><Input className="h-9 text-right" type="number" min="0" value={row.prices[list.code] ?? ''} onChange={(event) => onRowUpdate(index, list.code, event.target.value)} disabled={importing} currencyPrecision /></TableCell>)}
                  <TableCell className={row.error ? 'text-xs font-medium text-rose-600' : 'text-xs text-emerald-600'}>{row.error || 'Correcto'}</TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {!rows.length && <div className="p-12 text-center text-sm text-muted-foreground">El archivo no contiene filas para actualizar.</div>}
        </HorizontalTableScroller>
        </div>
        <section data-import-preview-mobile-section="true" className="flex min-h-0 min-w-0 max-w-full flex-1 flex-col overflow-hidden rounded-2xl border bg-card p-3 sm:hidden" aria-label="Actualizaciones de precios para revisar">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/40 pb-3">
            <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Revisión móvil</p><p className="mt-1 text-xs text-muted-foreground">Edita los precios por tarjeta</p></div>
            <Badge variant="secondary" className="shrink-0 text-[10px]">{rows.length} registros</Badge>
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {rows.length ? <VirtualizedImportList count={rows.length} scrollRef={mobileScrollRef} estimateSize={300} overscan={2} className="min-w-0 max-w-full space-y-3 pt-3 pr-1" renderItem={(index) => <div className="pb-3">{renderMobileCard(rows[index], index)}</div>} /> : <div className="p-8 text-center text-sm text-muted-foreground">El archivo no contiene filas para actualizar.</div>}
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <Button variant="outline" onClick={onBack} disabled={importing}>Volver a la carga</Button>
          <Button onClick={() => { setConfirmText(''); setConfirmOpen(true); }} disabled={importing || validRows === 0} className="font-bold">
            {importing ? `Actualizando… ${progress}%` : `Actualizar ${validRows} válidos · omitir ${issueRows}`}
          </Button>
        </div>
      </div>

      <Dialog open={confirmOpen && !importing} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar actualización de precios</DialogTitle>
            <DialogDescription>Se actualizarán {lists.length} listas para {validRows} registros válidos y se omitirán {issueRows} con incidencias. Escribe ACTUALIZAR para continuar.</DialogDescription>
          </DialogHeader>
          <Input value={confirmText} onChange={(event) => setConfirmText(event.target.value.toUpperCase())} placeholder="ACTUALIZAR" autoFocus />
          <DialogFooter><Button variant="outline" onClick={() => setConfirmOpen(false)}>Cancelar</Button><Button onClick={() => { setConfirmOpen(false); onConfirm(); }} disabled={confirmText !== 'ACTUALIZAR'}>Confirmar actualización</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportProgressOverlay open={importing} progress={progress} title="Actualizando precios" description="Estamos guardando los cambios en las listas. No cierres esta ventana." />

      <Dialog open={result !== null} onOpenChange={(open) => { if (!open) onDone(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><div className="flex flex-col items-center gap-3 py-3 text-center"><div className="flex size-20 animate-in zoom-in items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500 duration-500"><CheckCircle2 className="size-12 animate-pulse" /></div><DialogTitle className="text-xl">Actualización completada</DialogTitle><DialogDescription>Las listas de precios ya fueron actualizadas.</DialogDescription></div></DialogHeader>
          <div className="grid grid-cols-3 gap-2 text-center"><div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-emerald-500">{result?.updated || 0}</p><p className="text-[10px] uppercase text-muted-foreground">Actualizados</p></div><div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-sky-500">{result?.unchanged || 0}</p><p className="text-[10px] uppercase text-muted-foreground">Sin cambios</p></div><div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-rose-500">{result?.errors.length || 0}</p><p className="text-[10px] uppercase text-muted-foreground">Incidencias</p></div></div>
          <DialogFooter><Button className="w-full" onClick={onDone}>Continuar a listas de precios</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function PriceListsView({ products = [], onRefresh, isSidebarCollapsed = true }: PriceListsViewProps) {
  const { displayCurrency, baseCurrency, exchangeRate } = useCurrency();
  const { user, canPerform } = useAuth();
  const canCreatePriceList = canPerform('SALES_PRICE_LISTS', 'create');
  const canEditPriceList = canPerform('SALES_PRICE_LISTS', 'edit');
  const canImportPriceLists = canPerform('SALES_PRICE_LISTS', 'import');
  const canExportPriceLists = canPerform('SALES_PRICE_LISTS', 'export');
  const queryClient = useQueryClient();
  const tenantKey = user?.tenantId || 'anonymous';
  const [activeItemType, setActiveItemType] = useState<'PRODUCT' | 'SERVICE'>('PRODUCT');
  const [customersDialogOpen, setCustomersDialogOpen] = useState(false);
  const [variantCell, setVariantCell] = useState<{ listId: string; productId: string }>();
  const priceVariantsEnabled = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');

  const openVariantCell = (listId: string, productId: string) => {
    setVariantCell({ listId, productId });
  };
  const matrixQuery = useQuery({
    queryKey: ['sales', 'price-lists', 'matrix', tenantKey],
    queryFn: ({ signal }) => priceListsService.getMatrix(signal),
    enabled: Boolean(user?.tenantId) && canPerform('SALES_PRICE_LISTS', 'view'),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  const serviceMatrixQuery = useQuery({
    queryKey: ['sales', 'price-lists', 'services', tenantKey],
    queryFn: ({ signal }) => priceListsService.getServiceMatrix(signal),
    enabled: Boolean(user?.tenantId) && canPerform('SALES_PRICE_LISTS', 'view'),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
  const lists = useMemo(() => filterAllowedPriceLists(
    (activeItemType === 'SERVICE' ? serviceMatrixQuery.data?.lists : matrixQuery.data?.lists || []) as any[] || [],
    user,
  ), [activeItemType, serviceMatrixQuery.data, matrixQuery.data, user]);
  const matrixProducts = useMemo(() => matrixQuery.data?.products || [], [matrixQuery.data]);
  const variantList = lists.find((list) => list.id === variantCell?.listId);
  const variantProduct = matrixProducts.find((product) => product.id === variantCell?.productId);
  const tablePreferences = useUserViewPreferences('sales.price-lists');
  const [visibleListIds, setVisibleListIdsLocal] = useState<string[] | null>(null);
  const knownListIdsRef = useRef<Set<string> | null>(null);
  const setVisibleListIds = (next: string[] | null | ((current: string[] | null) => string[] | null)) => {
    const resolved = typeof next === 'function' ? next(visibleListIds) : next;
    setVisibleListIdsLocal(resolved);
    if (tablePreferences.isLoading || tablePreferences.loadError) return;
    const keys = resolved === null ? lists.map((list) => list.id) : resolved;
    void tablePreferences.save({ visibleColumnKeys: keys });
  };
  useEffect(() => {
    if (tablePreferences.isLoading || tablePreferences.loadError) return;
    setVisibleListIdsLocal(tablePreferences.hasSavedPreferences && tablePreferences.preferences.visibleColumnKeys
      ? tablePreferences.preferences.visibleColumnKeys
      : null);
  }, [tablePreferences.isLoading, tablePreferences.loadError, tablePreferences.hasSavedPreferences, tablePreferences.preferences.visibleColumnKeys]);
  const visibleAccessListIds = useMemo(() => new Set(lists.map((list) => list.id)), [lists]);
  const matrixItems = useMemo(() => {
    const source = activeItemType === 'SERVICE' ? serviceMatrixQuery.data?.items : matrixQuery.data?.items;
    return (source || []).filter((item) => visibleAccessListIds.has(item.priceListId)) as PriceListItem[];
  }, [activeItemType, serviceMatrixQuery.data, matrixQuery.data, visibleAccessListIds]);
  const [paginationEnabled, setPaginationEnabled] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [missingSelectedIds, setMissingSelectedIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState<string | null>(null);
  const savingProductRef = useRef<Set<string>>(new Set());
  const [editingProductIds, setEditingProductIds] = useState<Set<string>>(new Set());
  const [editingPrices, setEditingPrices] = useState<Record<string, Record<string, string>>>({});
  const [editingPricing, setEditingPricing] = useState<Record<string, Record<string, { pricingMode: PriceListPricingMode; marginPercent: string }>>>({});
  const [editingPricingModes, setEditingPricingModes] = useState<Record<string, PriceListPricingMode>>({});
  const [columnConfigOpen, setColumnConfigOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadScopeIds, setDownloadScopeIds] = useState<string[]>([]);
  const [missingOpen, setMissingOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResult, setImportResult] = useState<PriceImportResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importFile, setImportFile] = useState('');
  const [_importScopeIds, setImportScopeIds] = useState<string[]>([]);
  const [importCurrency, setImportCurrency] = useState(baseCurrency === 'USD' ? 'USD' : 'NIO');
  const [importRate, setImportRate] = useState<number>(Number(exchangeRate || 1));
  const [newListOpen, setNewListOpen] = useState(false);
  const [creatingList, setCreatingList] = useState(false);
  const creatingListRef = useRef(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingListName, setEditingListName] = useState('');
  const [auditHistoryList, setAuditHistoryList] = useState<any | null>(null);
  const [savingListName, setSavingListName] = useState(false);
  const savingListNameRef = useRef(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [variantDetailOpen, setVariantDetailOpen] = useState(false);
  const [selectedVariantProduct, setSelectedVariantProduct] = useState<any>(null);
  const [editingVariantPrices, setEditingVariantPrices] = useState<Record<string, Record<string, string>>>({});
  const [editingVariantPricing, setEditingVariantPricing] = useState<Record<string, Record<string, { pricingMode: PriceListPricingMode; marginPercent: string }>>>({});
  const [editingVariantPricingModes, setEditingVariantPricingModes] = useState<Record<string, PriceListPricingMode>>({});
  const [editingVariantIds, setEditingVariantIds] = useState<Set<string>>(new Set());
  const [savingVariant, setSavingVariant] = useState<string | null>(null);
  const savingVariantRef = useRef<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  const catalogProducts = useMemo(() => activeItemType === 'SERVICE'
    ? (serviceMatrixQuery.data?.services || [])
    : (matrixProducts.length ? matrixProducts : products).filter((product) => String(product.itemType || product.type || 'PRODUCT').toUpperCase() !== 'SERVICE'),
  [activeItemType, serviceMatrixQuery.data, matrixProducts, products]);
  const filteredCatalogProducts = useMemo(() => {
    const query = normalize(productSearch);
    if (!query) return catalogProducts;
    return catalogProducts.filter((product) => {
      const searchableValues = [
        product.code,
        product.name,
        product.category?.name,
        ...(product.variants || []).map((variant: any) => variant.sku),
      ];
      return searchableValues.some((value) => normalize(value).includes(query));
    });
  }, [catalogProducts, productSearch]);
  const visibleLists = useMemo(() => lists.filter((list) => visibleListIds?.includes(list.id)), [lists, visibleListIds]);
  const itemsByProduct = useMemo(() => {
    const result = new Map<string, Map<string, PriceListItem>>();
    matrixItems.forEach((item) => {
      // La matriz principal representa el precio del producto. Las variantes se
      // editan en su propio diálogo y no deben sustituir el precio base de la fila.
      if (item.variantId) return;
      const byList = result.get(item.productId) || new Map<string, PriceListItem>();
      byList.set(item.priceListId, item);
      result.set(item.productId, byList);
    });
    return result;
  }, [matrixItems]);
  const productByCode = useMemo(() => new Map(catalogProducts.map((product) => [normalize(product.code), product])), [catalogProducts]);
  const missingProducts = useMemo(() => filteredCatalogProducts.filter((product) => {
    const byList = itemsByProduct.get(product.id);
    return visibleLists.some((list) => !byList?.has(list.id));
  }), [filteredCatalogProducts, itemsByProduct, visibleLists]);
  const missingPriceCount = useMemo(() => missingProducts.reduce((total, product) => {
    const byList = itemsByProduct.get(product.id);
    return total + visibleLists.filter((list) => !byList?.has(list.id)).length;
  }, 0), [missingProducts, itemsByProduct, visibleLists]);
  const selectedCount = selectedProductIds.size;
  const rowsView = activeItemType === 'PRODUCT' && lists.length > 8;
  const importLists = visibleLists;
  const totalPages = Math.max(1, Math.ceil(filteredCatalogProducts.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const displayedProducts = useMemo(() => paginationEnabled ? filteredCatalogProducts.slice((currentPage - 1) * pageSize, currentPage * pageSize) : filteredCatalogProducts, [filteredCatalogProducts, currentPage, pageSize, paginationEnabled]);
  const displayedProductIds = useMemo(() => displayedProducts.map((product) => product.id), [displayedProducts]);
  const allDisplayedSelected = displayedProductIds.length > 0 && displayedProductIds.every((id) => selectedProductIds.has(id));

  const activeMatrixQuery = activeItemType === 'SERVICE' ? serviceMatrixQuery : matrixQuery;
  const itemLabel = activeItemType === 'SERVICE' ? 'Servicios' : 'Productos';
  const itemLabelSingular = activeItemType === 'SERVICE' ? 'servicio' : 'producto';
  const loading = activeMatrixQuery.isPending || activeMatrixQuery.isFetching;
  const changeActiveItemType = (itemType: 'PRODUCT' | 'SERVICE') => {
    if (itemType === activeItemType) return;
    setActiveItemType(itemType);
    setProductSearch('');
    setPage(1);
    setSelectedProductIds(new Set());
    setMissingSelectedIds(new Set());
    setEditingProductIds(new Set());
    setEditingPrices({});
    setEditingPricing({});
    setEditingPricingModes({});
  };
  const refreshMatrix = async () => {
    await Promise.all([
      queryClient.refetchQueries({ queryKey: ['sales', 'price-lists', 'matrix', tenantKey], type: 'active' }),
      queryClient.refetchQueries({ queryKey: ['sales', 'price-lists', 'services', tenantKey], type: 'active' }),
    ]);
  };

  useEffect(() => {
    if (activeMatrixQuery.isError) toast.error((activeMatrixQuery.error as any)?.message || 'No se pudo cargar la matriz de precios');
  }, [activeMatrixQuery.isError, activeMatrixQuery.error]);
  useEffect(() => {
    if (!lists.length || tablePreferences.isLoading || tablePreferences.loadError) return;
    if (visibleListIds === null) {
      setVisibleListIdsLocal(lists.map((list) => list.id));
      return;
    }
    // Solo se quitan listas que ya no existen y se agregan las listas nuevas. Antes se volvían a agregar
    // todas las que faltaban, así que una lista desmarcada reaparecía y el filtro parecía no funcionar.
    const known = knownListIdsRef.current;
    const validIds = visibleListIds.filter((id) => lists.some((list) => list.id === id));
    const next = known
      ? [...validIds, ...lists.filter((list) => !known.has(list.id) && !validIds.includes(list.id)).map((list) => list.id)]
      : validIds;
    knownListIdsRef.current = new Set(lists.map((list) => list.id));
    if (next.length === visibleListIds.length && next.every((id, index) => id === visibleListIds[index])) return;
    setVisibleListIdsLocal(next);
    if (tablePreferences.hasSavedPreferences) void tablePreferences.save({ visibleColumnKeys: next });
  }, [lists, visibleListIds, tablePreferences.isLoading, tablePreferences.loadError, tablePreferences.hasSavedPreferences, tablePreferences.save]);

  const toggleProduct = (id: string, source: 'main' | 'missing' = 'main') => {
    const setter = source === 'main' ? setSelectedProductIds : setMissingSelectedIds;
    setter((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = (ids: string[], source: 'main' | 'missing' = 'main') => {
    const setter = source === 'main' ? setSelectedProductIds : setMissingSelectedIds;
    setter((current) => {
      const next = new Set(current);
      const allSelected = ids.length > 0 && ids.every((id) => next.has(id));
      ids.forEach((id) => allSelected ? next.delete(id) : next.add(id));
      return next;
    });
  };

  const convertBaseToDisplay = (basePrice: number) => {
    const base = Number(basePrice || 0);
    if (displayCurrency === baseCurrency) return base;
    return baseCurrency === 'USD' ? base * Number(exchangeRate || 1) : base / Number(exchangeRate || 1);
  };

  const formatDisplayPrice = (basePrice: number) => `${displayCurrency === 'USD' ? '$' : 'C$'} ${formatSalesAmount(convertBaseToDisplay(basePrice))}`;

  // Los inputs type="number" no aceptan separadores de miles. El formato con
  // comas se reserva para la vista; aquí siempre debe entrar un decimal plano.
  const getEditablePriceValue = (basePrice: number) => {
    const displayPrice = convertBaseToDisplay(basePrice);
    return Number.isFinite(displayPrice) ? displayPrice.toFixed(getCurrencyDecimalPlaces()) : '';
  };

  const getTemplatePriceValue = (item?: PriceListItem) => {
    if (!item) return '';
    const basePrice = Number(item.basePrice ?? item.price);
    return Number.isFinite(basePrice) ? basePrice : '';
  };

  const getDisplayPriceValue = (item?: PriceListItem) => item
    ? formatSalesAmount(convertBaseToDisplay(Number(item.basePrice ?? item.price ?? 0)))
    : '';

  const getEditingPriceValue = (productId: string, listId: string, item?: PriceListItem) => {
    const values = editingPrices[productId];
    return values && Object.prototype.hasOwnProperty.call(values, listId)
      ? values[listId]
      : getDisplayPriceValue(item);
  };

  const getPricingDraft = (productId: string, listId: string, item?: PriceListItem) => ({
    pricingMode: editingPricingModes[productId] || 'FIXED',
    marginPercent: editingPricing[productId]?.[listId]?.marginPercent
      ?? (item?.marginPercent === null || item?.marginPercent === undefined ? '' : String(item.marginPercent)),
  });

  const canViewItemCost = canPerform(activeItemType === 'SERVICE' ? 'INVENTORY_SERVICES' : 'INVENTORY_PRODUCTS', 'viewCost');

  const openVariantDetail = (product: any) => {
    if (!product.variants?.length) return;
    setSelectedVariantProduct(product);
    setEditingVariantIds(new Set());
    setEditingVariantPrices({});
    setEditingVariantPricing({});
    setEditingVariantPricingModes({});
    setVariantDetailOpen(true);
  };

  const beginEditVariant = (variantId: string, product: any) => {
    if (!canEditPriceList || !product) return;
    const baseItems = visibleLists.map((list) => {
      const item = matrixItems.find(
        (i) => i.priceListId === list.id && i.productId === product.id && i.variantId === variantId
      );
      const parentItem = matrixItems.find(
        (i) => i.priceListId === list.id && i.productId === product.id && (!i.variantId || i.variantId === null)
      );
      const baseItem = item || parentItem;
      return baseItem;
    });
    const values = Object.fromEntries(visibleLists.map((list, index) => {
      const baseItem = baseItems[index];
      return [list.id, baseItem ? getEditablePriceValue(Number(baseItem.basePrice)) : ''];
    }));
    const settings = Object.fromEntries(visibleLists.map((list) => {
      const item = matrixItems.find((i) => i.priceListId === list.id && i.productId === product.id && i.variantId === variantId);
      const baseItem = item || matrixItems.find((i) => i.priceListId === list.id && i.productId === product.id && !i.variantId);
      return [list.id, {
        pricingMode: 'FIXED' as const,
        marginPercent: baseItem?.marginPercent === null || baseItem?.marginPercent === undefined ? '' : String(baseItem.marginPercent),
      }];
    }));
    setEditingVariantPrices((current) => ({ ...current, [variantId]: values }));
    setEditingVariantPricing((current) => ({ ...current, [variantId]: settings }));
    setEditingVariantPricingModes((current) => ({ ...current, [variantId]: resolveSharedPricingMode(baseItems) }));
    setEditingVariantIds((current) => new Set(current).add(variantId));
  };

  const cancelEditVariant = (variantId: string) => {
    setEditingVariantIds((current) => {
      const next = new Set(current);
      next.delete(variantId);
      return next;
    });
    setEditingVariantPrices((current) => {
      const next = { ...current };
      delete next[variantId];
      return next;
    });
    setEditingVariantPricing((current) => {
      const next = { ...current };
      delete next[variantId];
      return next;
    });
    setEditingVariantPricingModes((current) => {
      const next = { ...current };
      delete next[variantId];
      return next;
    });
  };

  const saveVariantPrices = async (variantId: string) => {
    if (!canEditPriceList || !selectedVariantProduct || savingVariantRef.current.has(variantId)) return;
    const values = editingVariantPrices[variantId] || {};
    const variant = selectedVariantProduct.variants?.find((entry: any) => entry.id === variantId);
    const cost = convertBaseToDisplay(Number(variant?.costPrice ?? selectedVariantProduct.costPrice ?? 0));
    const pricingMode = canViewItemCost ? editingVariantPricingModes[variantId] || 'FIXED' : 'FIXED';
    const invalidList = visibleLists.find((list) => {
      const rawValue = String(values[list.id] ?? '').trim();
      const marginPercent = String(editingVariantPricing[variantId]?.[list.id]?.marginPercent ?? '').trim();
      if (pricingMode === 'MARGIN') return marginPercent !== '' && priceFromCost(cost, Number(marginPercent), 'markup') === null;
      return rawValue !== '' && (!Number.isFinite(Number(rawValue)) || Number(rawValue) < 0);
    });
    if (invalidList) return toast.error(`El precio de ${invalidList.name} debe ser mayor o igual a cero`);
    const changes = visibleLists.map((list) => {
      const rawValue = String(values[list.id] ?? '').trim();
      const marginPercent = String(editingVariantPricing[variantId]?.[list.id]?.marginPercent ?? '').trim();
      if (pricingMode === 'MARGIN' && marginPercent === '') return null;
      if (pricingMode === 'FIXED' && rawValue === '') return null;
      const setting = { pricingMode, marginPercent };
      const price = pricingMode === 'MARGIN'
        ? priceFromCost(cost, Number(marginPercent), 'markup')
        : Number(rawValue);
      if (price === null) return null;
      const variantItem = matrixItems.find(
        (item) => item.priceListId === list.id && item.productId === selectedVariantProduct.id && item.variantId === variantId,
      );
      const parentItem = matrixItems.find(
        (item) => item.priceListId === list.id && item.productId === selectedVariantProduct.id && (!item.variantId || item.variantId === null),
      );
      const effectiveItem = variantItem || parentItem;
      const previousPrice = effectiveItem ? convertBaseToDisplay(Number(effectiveItem.basePrice ?? effectiveItem.price ?? 0)) : null;
      const rate = displayCurrency === baseCurrency ? 1 : Number(exchangeRate || 1);
      const samePrice = previousPrice !== null && Math.abs(previousPrice - price) < 0.000001;
      const sameFormat = Boolean(variantItem)
        && variantItem?.currency === displayCurrency
        && Number(variantItem?.exchangeRate || 1) === rate
        && variantItem?.pricingMode === pricingMode
        && (setting.pricingMode !== 'MARGIN' || Math.abs(Number(variantItem?.marginPercent) - Number(setting.marginPercent)) < 0.000001);
      if (samePrice && sameFormat) return null;
      return { list, price, setting };
    }).filter(Boolean) as Array<{ list: typeof visibleLists[number]; price: number; setting: { pricingMode: PriceListPricingMode; marginPercent: string } }>;
    if (!changes.length) return cancelEditVariant(variantId);
    savingVariantRef.current.add(variantId);
    setSavingVariant(variantId);
    try {
      await Promise.all(changes.map(({ list, price, setting }) =>
        priceListsService.updateItem(list.id, selectedVariantProduct.id, {
          price,
          currency: displayCurrency,
          exchangeRate: displayCurrency === baseCurrency ? 1 : Number(exchangeRate || 1),
          variantId,
          pricingMode,
          marginPercent: pricingMode === 'MARGIN' ? Number(setting.marginPercent) : null,
        })
      ));
      await refreshMatrix();
      cancelEditVariant(variantId);
      toast.success(`${changes.length} precio(s) de variante guardado(s)`);
    } catch (error: any) {
      toast.error(error.message || 'No se pudieron guardar los precios de la variante');
    } finally {
      savingVariantRef.current.delete(variantId);
      setSavingVariant(null);
    }
  };

  const getVariantItems = (productId: string, variantId: string) => {
    return matrixItems.filter(
      (item) => item.productId === productId && item.variantId === variantId
    );
  };

  const getParentItemForVariant = (productId: string, listId: string) => {
    return matrixItems.find(
      (item) => item.productId === productId && item.priceListId === listId && (!item.variantId || item.variantId === null)
    );
  };

  const beginEditProduct = (productId: string) => {
    if (!canEditPriceList) return;
    const byList = itemsByProduct.get(productId);
    const values = Object.fromEntries(visibleLists.map((list) => {
      const item = byList?.get(list.id);
      return [list.id, item ? getEditablePriceValue(Number(item.basePrice)) : ''];
    }));
    const settings = Object.fromEntries(visibleLists.map((list) => {
      const item = byList?.get(list.id);
      return [list.id, {
        pricingMode: 'FIXED' as const,
        marginPercent: item?.marginPercent === null || item?.marginPercent === undefined ? '' : String(item.marginPercent),
      }];
    }));
    setEditingPrices((current) => ({ ...current, [productId]: values }));
    setEditingPricing((current) => ({ ...current, [productId]: settings }));
    setEditingPricingModes((current) => ({ ...current, [productId]: resolveSharedPricingMode(visibleLists.map((list) => byList?.get(list.id))) }));
    setEditingProductIds((current) => new Set(current).add(productId));
  };

  const cancelEditProduct = (productId: string) => {
    setEditingProductIds((current) => {
      const next = new Set(current);
      next.delete(productId);
      return next;
    });
    setEditingPrices((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
    setEditingPricing((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
    setEditingPricingModes((current) => {
      const next = { ...current };
      delete next[productId];
      return next;
    });
  };

  const updateEditingPrice = (productId: string, listId: string, value: string) => {
    setEditingPrices((current) => ({ ...current, [productId]: { ...current[productId], [listId]: value } }));
  };

  const updateEditingPricing = (productId: string, listId: string, setting: { pricingMode: PriceListPricingMode; marginPercent: string }) => {
    setEditingPricing((current) => ({ ...current, [productId]: { ...current[productId], [listId]: setting } }));
  };

  const updateEditingMargin = (productId: string, listId: string, marginPercent: string) => {
    updateEditingPricing(productId, listId, { pricingMode: 'MARGIN', marginPercent });
  };

  const saveProductPrices = async (productId: string) => {
    if (!canEditPriceList || savingProductRef.current.has(productId)) return;
    const values = editingPrices[productId] || {};
    const settings = editingPricing[productId] || {};
    const byList = itemsByProduct.get(productId);
    const product = catalogProducts.find((entry) => entry.id === productId);
    const cost = convertBaseToDisplay(Number(product?.costPrice ?? product?.details?.costPrice ?? 0));
    const pricingMode = canViewItemCost ? editingPricingModes[productId] || 'FIXED' : 'FIXED';
    const currency = displayCurrency;
    const rate = currency === baseCurrency ? 1 : Number(exchangeRate || 1);
    const invalidList = visibleLists.find((list) => {
      const rawValue = String(values[list.id] ?? '').trim();
      const marginPercent = String(settings[list.id]?.marginPercent ?? '').trim();
      if (pricingMode === 'MARGIN') return marginPercent !== '' && priceFromCost(cost, Number(marginPercent), 'markup') === null;
      return rawValue !== '' && (!Number.isFinite(Number(rawValue)) || Number(rawValue) < 0);
    });
    if (invalidList) return toast.error(`El precio de ${invalidList.name} debe ser mayor o igual a cero`);
    const changes = visibleLists.map((list) => {
      const rawValue = String(values[list.id] ?? '').trim();
      const marginPercent = String(settings[list.id]?.marginPercent ?? '').trim();
      if (pricingMode === 'MARGIN' && marginPercent === '') return null;
      if (pricingMode === 'FIXED' && rawValue === '') return null;
      const setting = { pricingMode, marginPercent };
      const price = pricingMode === 'MARGIN'
        ? priceFromCost(cost, Number(marginPercent), 'markup')
        : Number(rawValue);
      if (price === null) return null;
      const existing = byList?.get(list.id);
      const previous = existing ? convertBaseToDisplay(Number(existing.basePrice)) : null;
      const sameSettings = existing?.pricingMode === setting.pricingMode
        && (pricingMode !== 'MARGIN' || Math.abs(Number(existing?.marginPercent) - Number(setting.marginPercent)) < 0.000001);
      if (previous !== null && Math.abs(previous - price) < 0.000001 && existing?.currency === currency && Number(existing.exchangeRate) === rate && sameSettings) return null;
      return { list, price, setting };
    }).filter(Boolean) as Array<{ list: typeof visibleLists[number]; price: number; setting: { pricingMode: PriceListPricingMode; marginPercent: string } }>;
    if (!changes.length) return cancelEditProduct(productId);
    savingProductRef.current.add(productId);
    setSaving(productId);
    try {
      await Promise.all(changes.map(({ list, price, setting }) => activeItemType === 'SERVICE'
        ? priceListsService.updateServiceItem(list.id, productId, { price, currency, exchangeRate: rate, pricingMode, marginPercent: pricingMode === 'MARGIN' ? Number(setting.marginPercent) : null })
        : priceListsService.updateItem(list.id, productId, { price, currency, exchangeRate: rate, variantId: null, pricingMode, marginPercent: pricingMode === 'MARGIN' ? Number(setting.marginPercent) : null })));
      // La respuesta de PATCH confirma la operación, pero la matriz debe
      // quedar basada en la lectura posterior al commit del servidor. Esto
      // evita mostrar un cambio solo local o conservar una fila variante en
      // memoria cuando se acaba de modificar el precio padre.
      await refreshMatrix();
      cancelEditProduct(productId);
      toast.success(`${changes.length} precio(s) guardado(s)`);
    } catch (error: any) { toast.error(error.message || 'No se pudieron guardar los precios'); }
    finally { savingProductRef.current.delete(productId); setSaving(null); }
  };

  const openDownload = (productIds: string[]) => {
    if (!canExportPriceLists) return;
    if (!productIds.length) return toast.error(`Selecciona al menos un ${itemLabelSingular}`);
    if (!importLists.length) return toast.error('Selecciona al menos una lista visible');
    setDownloadScopeIds(productIds);
    setDownloadOpen(true);
  };

  const downloadTemplate = (productIds: string[]) => {
    if (!canExportPriceLists) return;
    const selectedProducts = catalogProducts.filter((product) => productIds.includes(product.id));
    const hasVariants = selectedProducts.some((p) => p.variants && p.variants.length > 1);
    const headers = activeItemType === 'SERVICE'
      ? ['Código', 'Servicio', ...importLists.map((list) => list.name)]
      : hasVariants
        ? ['SKU', 'Producto', 'Atributos', 'Costo (ref.)', ...importLists.map((list) => list.name)]
        : ['Código', 'Producto', 'Costo (solo referencia)', ...importLists.map((list) => list.name)];
    const rows: any[][] = [];
    selectedProducts.forEach((product) => {
      const byList = itemsByProduct.get(product.id);
      if (hasVariants && product.variants && product.variants.length > 1) {
        product.variants.forEach((variant: any) => {
          const attrs = variant.attributes?.map((a: any) => `${a.attributeName}: ${a.value}`).join(', ') || '';
          const variantItems = matrixItems.filter(
            (i) => i.productId === product.id && i.variantId === variant.id
          );
          const variantPrices = importLists.map((list) => {
            const vi = variantItems.find((i) => i.priceListId === list.id);
            return getTemplatePriceValue(vi);
          });
          rows.push([variant.sku, product.name, attrs, Number(product.costPrice ?? product.details?.costPrice ?? 0), ...variantPrices]);
        });
      } else {
        rows.push(activeItemType === 'SERVICE'
          ? [product.code, product.name, ...importLists.map((list) => getTemplatePriceValue(byList?.get(list.id)))]
          : [product.code, product.name, Number(product.costPrice ?? product.details?.costPrice ?? 0), ...importLists.map((list) => getTemplatePriceValue(byList?.get(list.id)))]);
      }
    });
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    worksheet['!cols'] = activeItemType === 'SERVICE'
      ? [{ wch: 18 }, { wch: 34 }, ...importLists.map(() => ({ wch: 20 }))]
      : hasVariants
      ? [{ wch: 18 }, { wch: 34 }, { wch: 30 }, { wch: 18 }, ...importLists.map(() => ({ wch: 20 }))]
      : [{ wch: 18 }, { wch: 34 }, { wch: 22 }, ...importLists.map(() => ({ wch: 20 }))];
    const guide = XLSX.utils.aoa_to_sheet([
      ['GUÍA DE LLENADO · ACTUALIZACIÓN DE PRECIOS'],
      ['1. No cambies los encabezados Código/SKU ni los nombres de las listas.'],
      ...(activeItemType === 'PRODUCT' ? [['2. El costo es informativo y no se actualizará al importar.']] : []),
      [`3. Los precios existentes se incluyen en la moneda base del negocio (${baseCurrency}).`],
      [`4. Al importar esta plantilla, selecciona ${baseCurrency} para conservar el valor de los precios precargados.`],
      ['5. Ingresa únicamente los precios de las listas que deseas actualizar. Las celdas vacías no modifican el precio existente.'],
      ['6. Guarda el archivo como .xlsx y cárgalo desde Listas de Precios.'],
      hasVariants && activeItemType === 'PRODUCT' ? ['7. Para productos con variantes, usa el SKU de la variante (no el del producto padre).'] : [],
      ['Listas incluidas:', ...importLists.map((list) => list.name)],
    ].filter((row) => row.length > 0));
    guide['!cols'] = [{ wch: 72 }, ...importLists.map(() => ({ wch: 24 }))];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Precios');
    XLSX.utils.book_append_sheet(workbook, guide, 'Guía de llenado');
    XLSX.writeFile(workbook, buildDownloadFileName(['plantilla_precios', selectedProducts.length, activeItemType === 'SERVICE' ? 'servicios' : 'productos'], 'xlsx'));
    toast.success('Plantilla descargada');
    setDownloadOpen(false);
  };

  const openImport = (ids: string[] = []) => {
    if (!canImportPriceLists) return;
    if (!importLists.length) return toast.error('Selecciona al menos una lista visible');
    const scope = ids.length ? ids : catalogProducts.map((product) => product.id);
    if (!scope.length) return toast.error(`No hay ${itemLabel.toLowerCase()} disponibles para actualizar`);
    setImportScopeIds(scope); setImportRows([]); setImportFile(''); setImportOpen(true);
  };

  const clearPriceImportFile = () => {
    if (previewLoading || importing) return;
    setImportPreviewOpen(false);
    setImportRows([]);
    setImportFile('');
    setImportResult(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const validateImportRow = (row: ImportRow) => {
    const normalizedCode = normalize(row.code);
    const product = productByCode.get(normalizedCode);
    const variantMatch = !product ? catalogProducts.find((p) =>
      p.variants?.some((v: any) => normalize(v.sku) === normalizedCode)
    ) : null;
    const values = importLists.map((list) => row.prices[list.code]).filter((value) => value !== '' && value !== undefined);
    if (!row.code) return 'Código requerido';
    if (!product && !variantMatch) return 'Código no encontrado';
    if (!values.length) return 'Ingresa al menos un precio';
    if (values.some((value) => !Number.isFinite(Number(value)) || Number(value) < 0)) return 'Precio inválido';
    return undefined;
  };

  const readFile = async (file: File) => {
    if (!canImportPriceLists) return;
    setPreviewLoading(true);
    setPreviewProgress(3);
    try {
        const { rows: raw } = await parseSpreadsheetInWorker(file, 'precios', false, (progress) => {
          setPreviewProgress(Math.min(84, Math.max(3, progress)));
        });
        setPreviewProgress(88);
        const headers = (raw[0] || []).map((header: any) => normalize(header));
        const skuIndex = headers.findIndex((header: string) => ['sku', 'codigo', 'codigo / sku', 'code'].includes(header));
        if (skuIndex < 0) throw new Error('La plantilla necesita la columna Código');
        const costIndex = headers.findIndex((header: string) => header.includes('costo'));
        const listIndexes = importLists.map((list) => ({ list, index: headers.findIndex((header: string) => header.includes(normalize(list.code)) || header.includes(normalize(list.name))) })).filter((entry) => entry.index >= 0);
        if (!listIndexes.length) throw new Error('No se encontró ninguna columna de lista de precios visible');
        const rows = raw.slice(1).filter((row: any[]) => row.some((cell) => String(cell ?? '').trim())).map((row: any[]) => {
          const prices: Record<string, number | ''> = {};
          listIndexes.forEach(({ list, index }) => { prices[list.code] = row[index] === '' || row[index] === undefined ? '' : Number(row[index]); });
          const code = String(row[skuIndex] || '').trim();
          const product = productByCode.get(normalize(code));
          const variantMatch = !product ? catalogProducts.find((p) =>
            p.variants?.some((v: any) => normalize(v.sku) === normalize(code))
          ) : null;
          const resolvedProduct = product || variantMatch;
        const next: ImportRow = { code, name: resolvedProduct?.name || '', cost: activeItemType === 'SERVICE' ? 0 : costIndex >= 0 && row[costIndex] !== '' && row[costIndex] !== undefined ? Number(row[costIndex]) : Number(resolvedProduct?.costPrice ?? resolvedProduct?.details?.costPrice ?? 0), prices };
          next.error = validateImportRow(next);
          return next;
        });
        setPreviewProgress(96);
        setImportRows(rows); setImportFile(file.name); setPreviewProgress(100); toast.success(`${rows.length} filas encontradas`);
    } catch (error: any) { toast.error(error.message || 'No se pudo leer el archivo'); }
    finally { setPreviewLoading(false); setPreviewProgress(0); }
  };

  const handleOpenImportPreview = () => {
    if (!importFile || !importRows.length || previewLoading) return;
    setImportOpen(false);
    setImportPreviewOpen(true);
  };

  const updateImportRow = (index: number, field: string, value: string) => {
    setImportRows((current) => current.map((row, rowIndex) => {
      if (rowIndex !== index) return row;
      const next = { ...row, prices: { ...row.prices } };
      if (field === 'code') next.code = value;
      else if (!field.startsWith('cost')) next.prices[field] = value === '' ? '' : Number(value);
      next.name = productByCode.get(normalize(next.code))?.name || '';
      next.error = validateImportRow(next);
      return next;
    }));
  };

  const executeImport = async () => {
    if (!canImportPriceLists || importingRef.current) return;
    if (importRows.some((row) => row.error) || !importRows.length) return;
    importingRef.current = true;
    setImporting(true);
    setImportProgress(10);
    try {
      const result = await priceListsService.importMatrix({
        currency: importCurrency,
        exchangeRate: importCurrency === baseCurrency ? 1 : importRate,
        itemType: activeItemType,
        listCodes: importLists.map((list) => list.code),
        rows: importRows.map((row) => {
          const normalizedCode = normalize(row.code);
          const product = productByCode.get(normalizedCode);
          let variantId: string | undefined;
          if (!product) {
            const variantProduct = catalogProducts.find((p) =>
              p.variants?.some((v: any) => normalize(v.sku) === normalizedCode)
            );
            if (variantProduct) {
              const variant = variantProduct.variants?.find((v: any) => normalize(v.sku) === normalizedCode);
              variantId = variant?.id;
            }
          }
          return { code: row.code, variantId, prices: row.prices };
        }),
        confirmText: 'ACTUALIZAR',
      });
      setImportProgress(90);
      setImportResult({ updated: result.updated || 0, unchanged: result.unchanged || 0, errors: result.errors || [] });
      await refreshMatrix();
      setImportProgress(100);
    } catch (error: any) {
      toast.error(error.message || 'No se pudieron actualizar los precios');
    } finally {
      importingRef.current = false;
      setImporting(false);
      setImportProgress(0);
    }
  };

  const finishImport = () => {
    setImportResult(null);
    setImportPreviewOpen(false);
    setImportRows([]);
    setImportFile('');
  };

  if (importPreviewOpen) {
    return <PriceImportPreviewPage
      rows={importRows}
      fileName={importFile}
      lists={importLists}
      itemLabel={itemLabel}
      showCost={activeItemType === 'PRODUCT'}
      currency={importCurrency as 'USD' | 'NIO'}
      rate={importRate}
      baseCurrency={baseCurrency}
      isSidebarCollapsed={isSidebarCollapsed}
      importing={importing}
      progress={importProgress}
      result={importResult}
      onRowUpdate={updateImportRow}
      onBack={() => { setImportPreviewOpen(false); setImportOpen(true); }}
      onConfirm={executeImport}
      onDone={finishImport}
    />;
  }

  const createList = async () => {
    if (!canCreatePriceList || creatingListRef.current) return;
    const name = newListName.trim();
    if (!name) return;
    if (lists.some((list) => normalize(list.name) === normalize(name))) {
      toast.error('Ya existe una lista de precios con ese nombre en esta sucursal.');
      return;
    }
    creatingListRef.current = true;
    setCreatingList(true);
    try {
      await priceListsService.create({ name });
      setNewListOpen(false); setNewListName(''); await refreshMatrix(); toast.success('Lista de precios creada');
    } catch (error: any) { toast.error(error.message || 'No se pudo crear la lista'); }
    finally { creatingListRef.current = false; setCreatingList(false); }
  };

  const beginEditListName = (list: (typeof lists)[number]) => {
    if (!canEditPriceList) return;
    setEditingListId(list.id);
    setEditingListName(list.name);
  };

  const saveListName = async () => {
    if (!editingListId || !canEditPriceList || savingListNameRef.current) return;
    const name = editingListName.trim();
    if (!name) {
      toast.error('El nombre de la lista es requerido');
      return;
    }
    if (lists.some((list) => list.id !== editingListId && normalize(list.name) === normalize(name))) {
      toast.error('Ya existe una lista de precios con ese nombre en esta sucursal.');
      return;
    }

    savingListNameRef.current = true;
    setSavingListName(true);
    try {
      const updated = await priceListsService.update(editingListId, { name });
      queryClient.setQueryData(['sales', 'price-lists', 'matrix', tenantKey], (current: any) => {
        if (!current) return current;
        return {
          ...current,
          lists: (current.lists || []).map((list: any) => list.id === updated.id ? { ...list, ...updated } : list),
        };
      });
      setEditingListId(null);
      setEditingListName('');
      await onRefresh?.();
      toast.success('Nombre de lista actualizado');
    } catch (error: any) {
      toast.error(error.message || 'No se pudo actualizar el nombre de la lista');
    } finally {
      savingListNameRef.current = false;
      setSavingListName(false);
    }
  };

  const renderMissingProductCard = (product: any) => {
    const byList = itemsByProduct.get(product.id);
    const pendingLists = visibleLists.filter((list) => !byList?.has(list.id));
    const selected = missingSelectedIds.has(product.id);

    return (
      <article key={product.id} className={`rounded-2xl border p-4 shadow-sm transition ${selected ? 'border-primary/40 bg-primary/[0.03]' : 'border-border bg-card'}`}>
        <div className="flex min-w-0 items-start gap-3">
          <button
            type="button"
            onClick={() => toggleProduct(product.id, 'missing')}
            className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl transition ${selected ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted'}`}
            aria-label={`${selected ? 'Quitar' : 'Seleccionar'} ${product.name}`}
            aria-pressed={selected}
          >
            {selected ? <SquareCheckBig className="size-5" /> : <Square className="size-5" />}
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="max-w-full break-all rounded-md bg-muted px-2 py-1 font-mono text-[10px] font-bold text-primary">{product.code || 'SIN CÓDIGO'}</span>
              <Badge variant="outline" className="shrink-0 text-[10px]">{pendingLists.length} {pendingLists.length === 1 ? 'lista pendiente' : 'listas pendientes'}</Badge>
            </div>
            <h3 className="mt-2 break-words text-sm font-black leading-5 text-foreground">{product.name || 'Producto sin nombre'}</h3>
            <p className="mt-1 break-words text-xs text-muted-foreground">{product.category?.name || 'Sin categoría'}</p>
          </div>
        </div>
        <div className="mt-4 border-t border-border/60 pt-3">
          <p className="mb-2 text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Listas sin precio</p>
          <div className="flex flex-wrap gap-1.5">
            {pendingLists.map((list) => <Badge key={list.id} variant="secondary" className="max-w-full break-words text-[10px]">{list.name}</Badge>)}
            {!pendingLists.length && <span className="text-xs text-muted-foreground">Sin pendientes</span>}
          </div>
        </div>
      </article>
    );
  };

  const priceMatrix = (
    <Card className="min-w-0 rounded-2xl" data-tour="price-lists-matrix">
      <CardHeader className="flex flex-col items-start justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-6">
        <div className="min-w-0">
          <CardTitle>Matriz de precios · {itemLabel}</CardTitle>
          <p className="mt-1 max-w-3xl text-xs leading-5 text-muted-foreground">Selecciona {itemLabel.toLowerCase()} para descargar una plantilla. La carga identifica cada registro por su código o SKU{activeItemType === 'PRODUCT' ? '. El costo permanece en Inventario.' : '.'}</p>
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 text-[10px] text-muted-foreground" role="note"><Badge variant="secondary" className="opacity-60">Sin precio configurado</Badge><span>Las celdas atenuadas siguen disponibles para edición.</span></div>
        </div>
        <Badge variant="outline" className="shrink-0">{selectedCount} seleccionados</Badge>
      </CardHeader>
      <CardContent className="min-w-0 p-3 sm:p-6">
        <div className={`hidden min-w-0 ${!loading && !displayedProducts.length ? '' : 'lg:block'}`}>
          <HorizontalTableScroller
            verticalScroll
            scrollBehavior="auto"
            className="max-h-[44rem] min-h-0 min-w-0 rounded-xl border"
            tableClassName="!min-h-0 overflow-y-auto"
            label="Desplazamiento horizontal · columna por columna"
          >
          <Table
            responsiveCards={false}
            bare
            className="w-max min-w-full max-w-none table-fixed [&_th]:whitespace-normal"
            style={{
              width: PRICE_MATRIX_COLUMN_WIDTHS.selection
                + PRICE_MATRIX_COLUMN_WIDTHS.code
                + PRICE_MATRIX_COLUMN_WIDTHS.item
                + PRICE_MATRIX_COLUMN_WIDTHS.category
                + PRICE_MATRIX_COLUMN_WIDTHS.actions
                + visibleLists.length * PRICE_MATRIX_COLUMN_WIDTHS.list,
              minWidth: '100%',
              maxWidth: 'none',
              tableLayout: 'fixed',
            }}
          >
            <TableHeader
              className="sticky top-0 z-50 bg-card shadow-sm"
              style={{ position: 'sticky', top: 0, zIndex: 50, backgroundColor: 'var(--card)', backgroundClip: 'padding-box' }}
            >
              <TableRow>
                <TableHead className="w-10" style={{ width: PRICE_MATRIX_COLUMN_WIDTHS.selection, minWidth: PRICE_MATRIX_COLUMN_WIDTHS.selection }}>
                  <button type="button" onClick={() => toggleAll(displayedProductIds)} className="flex size-7 items-center justify-center rounded-md hover:bg-muted/60" aria-label={`Seleccionar ${itemLabel.toLowerCase()} visibles`}>
                    {allDisplayedSelected ? <SquareCheckBig className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                  </button>
                </TableHead>
                <TableHead style={{ width: PRICE_MATRIX_COLUMN_WIDTHS.code, minWidth: PRICE_MATRIX_COLUMN_WIDTHS.code }}>Código</TableHead>
                <TableHead style={{ width: PRICE_MATRIX_COLUMN_WIDTHS.item, minWidth: PRICE_MATRIX_COLUMN_WIDTHS.item }}>{activeItemType === 'SERVICE' ? 'Servicio' : 'Producto'}</TableHead>
                <TableHead style={{ width: PRICE_MATRIX_COLUMN_WIDTHS.category, minWidth: PRICE_MATRIX_COLUMN_WIDTHS.category }}>Categoría</TableHead>
                {visibleLists.map((list) => <TableHead key={list.id} className="text-right !whitespace-normal" style={{ width: PRICE_MATRIX_COLUMN_WIDTHS.list, minWidth: PRICE_MATRIX_COLUMN_WIDTHS.list }}><span className="flex min-w-0 items-center justify-end gap-1.5 whitespace-normal"><span className="min-w-0 break-words">{list.name}</span>{canPerform('SALES_PRICE_LISTS', 'view') && <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Ver historial de ${list.name}`} title={`Ver historial de ${list.name}`} onClick={() => setAuditHistoryList(list)}><History className="size-3.5" /></Button>}</span></TableHead>)}
                <TableHead className="text-right" style={{ width: PRICE_MATRIX_COLUMN_WIDTHS.actions, minWidth: PRICE_MATRIX_COLUMN_WIDTHS.actions, position: 'sticky', top: 0, zIndex: 60, backgroundColor: 'var(--card)', backgroundClip: 'padding-box' }}>Modo / acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? <TableRow><TableCell colSpan={5 + visibleLists.length} className="py-10 text-center text-muted-foreground">Cargando matriz…</TableCell></TableRow> : displayedProducts.map((product) => {
                const byList = itemsByProduct.get(product.id);
                const isEditing = editingProductIds.has(product.id);
                return (
                  <TableRow key={product.id}>
                    <TableCell>
                      <button type="button" onClick={() => toggleProduct(product.id)} aria-label={`Seleccionar ${product.name}`}>
                        {selectedProductIds.has(product.id) ? <SquareCheckBig className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                      </button>
                    </TableCell>
                    <TableCell className="min-w-24 whitespace-nowrap font-mono text-xs">{product.code}</TableCell>
                    <TableCell className="min-w-64 !whitespace-normal font-medium">{product.name}{product.variants && product.variants.length > 1 && <Badge variant="outline" className="ml-2 border-primary/40 text-primary text-[9px]"><Tag className="mr-0.5 size-2.5" />{product.variants.length}v</Badge>}</TableCell>
                    <TableCell className="min-w-40 whitespace-nowrap text-xs text-muted-foreground">{product.category?.name || '-'}</TableCell>
                    {visibleLists.map((list) => {
                      const item = byList?.get(list.id);
                      const pricing = getPricingDraft(product.id, list.id, item);
                      return <TableCell key={list.id} className={`min-w-40 text-right ${!item ? 'opacity-70 focus-within:opacity-100' : ''}`}>{isEditing ? <div className="mx-auto w-36 max-w-full text-left"><PriceListPricingEditor
                        listName={list.name}
                        price={getEditingPriceValue(product.id, list.id, item)}
                        pricingMode={pricing.pricingMode}
                        marginPercent={pricing.marginPercent}
                        cost={convertBaseToDisplay(Number(product.costPrice ?? product.details?.costPrice ?? 0))}
                        currency={displayCurrency}
                        allowMargin={canViewItemCost}
                        disabled={saving === product.id}
                        onPriceChange={(value) => updateEditingPrice(product.id, list.id, value)}
                        onMarginPercentChange={(value) => updateEditingMargin(product.id, list.id, value)}
                      />{!item && <span className="mt-1 block text-[9px] leading-3 text-muted-foreground">Sin precio configurado</span>}</div> : <div className={`ml-auto flex min-h-8 w-32 items-center justify-end rounded-md px-2 py-1.5 text-right text-sm font-semibold tabular-nums ${!item ? 'bg-muted/40 font-medium italic text-muted-foreground' : 'text-foreground'}`}>{item ? formatDisplayPrice(Number(item.basePrice ?? item.price ?? 0)) : 'Sin precio configurado'}</div>}</TableCell>;
                    })}
                      <TableCell className="min-w-52 text-right">
                      {isEditing && <div className="mb-2 text-left">
                        <span className="mb-1 block text-[9px] font-bold uppercase text-muted-foreground">Modo para todas las listas</span>
                        <PriceListPricingModeSelect
                          value={canViewItemCost ? editingPricingModes[product.id] || 'FIXED' : 'FIXED'}
                          onValueChange={(mode) => setEditingPricingModes((current) => ({ ...current, [product.id]: mode }))}
                          allowMargin={canViewItemCost}
                          disabled={saving === product.id}
                          ariaLabel={`Modo de precio para todas las listas de ${product.name}`}
                        />
                      </div>}
                      {isEditing ? <div className="flex items-center justify-end gap-1"><SalesActionTooltip label={`Guardar precios de ${product.name}`}><Button variant="ghost" size="icon" className="size-7 text-emerald-600" onClick={() => saveProductPrices(product.id)} disabled={saving === product.id} aria-label={`Guardar precios de ${product.name}`}>{saving === product.id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}</Button></SalesActionTooltip><SalesActionTooltip label={`Cancelar edición de precios de ${product.name}`}><Button variant="ghost" size="icon" className="size-7 text-red-600" onClick={() => cancelEditProduct(product.id)} disabled={saving === product.id} aria-label={`Cancelar edición de precios de ${product.name}`}><X className="size-4" /></Button></SalesActionTooltip></div> : canEditPriceList && <SalesActionTooltip label={`Editar precios de ${product.name}`}><Button variant="ghost" size="icon" className="size-7" aria-label={`Editar precios de ${product.name}`} onClick={() => beginEditProduct(product.id)}><Pencil className="size-4" /></Button></SalesActionTooltip>}
                      {product.variants && product.variants.length > 1 && <SalesActionTooltip label={`Ver variantes de ${product.name}`}><Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-primary" aria-label={`Ver variantes de ${product.name}`} onClick={() => openVariantDetail(product)}><Layers className="size-4" /></Button></SalesActionTooltip>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          </HorizontalTableScroller>
        </div>
        <div className="space-y-3 lg:hidden" aria-label="Matriz de precios en tarjetas">
          {loading ? <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">Cargando matriz…</div> : displayedProducts.map((product) => {
            const byList = itemsByProduct.get(product.id);
            const isEditing = editingProductIds.has(product.id);
            return (
              <article key={product.id} className="min-w-0 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
                <div className="flex min-w-0 items-start gap-3">
                  <button type="button" onClick={() => toggleProduct(product.id)} className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg hover:bg-muted/60" aria-label={`Seleccionar ${product.name}`}>
                    {selectedProductIds.has(product.id) ? <SquareCheckBig className="size-4 text-primary" /> : <Square className="size-4 text-muted-foreground" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <span className="max-w-full break-all font-mono text-[10px] font-bold text-primary">{product.code}</span>
                      {product.variants && product.variants.length > 1 && <Badge variant="outline" className="border-primary/40 text-[9px] text-primary"><Tag className="mr-0.5 size-2.5" />{product.variants.length} variantes</Badge>}
                    </div>
                    <h3 className="mt-1 break-words text-sm font-black leading-5">{product.name}</h3>
                    <p className="mt-0.5 break-words text-[10px] text-muted-foreground">{product.category?.name || 'Sin categoría'}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {isEditing ? <><SalesActionTooltip label={`Guardar precios de ${product.name}`}><Button variant="ghost" size="icon" className="size-8 text-emerald-600" onClick={() => saveProductPrices(product.id)} disabled={saving === product.id} aria-label={`Guardar precios de ${product.name}`}>{saving === product.id ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}</Button></SalesActionTooltip><SalesActionTooltip label={`Cancelar edición de precios de ${product.name}`}><Button variant="ghost" size="icon" className="size-8 text-red-600" onClick={() => cancelEditProduct(product.id)} disabled={saving === product.id} aria-label={`Cancelar edición de precios de ${product.name}`}><X className="size-4" /></Button></SalesActionTooltip></> : canEditPriceList && <SalesActionTooltip label={`Editar precios de ${product.name}`}><Button variant="ghost" size="icon" className="size-8" aria-label={`Editar precios de ${product.name}`} onClick={() => beginEditProduct(product.id)}><Pencil className="size-4" /></Button></SalesActionTooltip>}
                    {product.variants && product.variants.length > 1 && <SalesActionTooltip label={`Ver variantes de ${product.name}`}><Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-primary" aria-label={`Ver variantes de ${product.name}`} onClick={() => openVariantDetail(product)}><Layers className="size-4" /></Button></SalesActionTooltip>}
                  </div>
                </div>
                {isEditing && <div className="mt-3 rounded-xl border border-border/50 bg-muted/20 p-3">
                  <span className="mb-1.5 block text-[9px] font-bold uppercase text-muted-foreground">Modo para todas las listas</span>
                  <PriceListPricingModeSelect
                    value={canViewItemCost ? editingPricingModes[product.id] || 'FIXED' : 'FIXED'}
                    onValueChange={(mode) => setEditingPricingModes((current) => ({ ...current, [product.id]: mode }))}
                    allowMargin={canViewItemCost}
                    disabled={saving === product.id}
                    ariaLabel={`Modo de precio para todas las listas de ${product.name}`}
                  />
                </div>}
                <div className="mt-3 divide-y divide-border/50 rounded-xl border border-border/50 bg-muted/10">
                  {visibleLists.map((list) => {
                    const item = byList?.get(list.id);
                    const pricing = getPricingDraft(product.id, list.id, item);
                    return <div key={list.id} className={`flex min-w-0 items-center justify-between gap-3 px-3 py-2.5 first:rounded-t-xl last:rounded-b-xl ${!item ? 'opacity-70 focus-within:opacity-100' : ''}`}>
                      <span className="min-w-0 break-words text-xs font-bold">{list.name}<span className="ml-1.5 font-mono text-[9px] font-normal text-muted-foreground">{list.code}</span></span>
                      <div className="flex min-w-0 shrink-0 flex-col items-end">
                        {isEditing ? <div className="w-40 max-w-[58vw] text-left"><PriceListPricingEditor
                          listName={list.name}
                          price={getEditingPriceValue(product.id, list.id, item)}
                          pricingMode={pricing.pricingMode}
                          marginPercent={pricing.marginPercent}
                          cost={convertBaseToDisplay(Number(product.costPrice ?? product.details?.costPrice ?? 0))}
                          currency={displayCurrency}
                          allowMargin={canViewItemCost}
                          disabled={saving === product.id}
                          onPriceChange={(value) => updateEditingPrice(product.id, list.id, value)}
                          onMarginPercentChange={(value) => updateEditingMargin(product.id, list.id, value)}
                        />{!item && <span className="mt-1 block text-[9px] leading-3 text-muted-foreground">Sin precio configurado</span>}</div> : <span className={`text-right text-sm font-bold tabular-nums ${!item ? 'italic text-muted-foreground' : 'text-foreground'}`}>{item ? formatDisplayPrice(Number(item.basePrice ?? item.price ?? 0)) : 'Sin precio configurado'}</span>}
                      </div>
                    </div>;
                  })}
                  {!visibleLists.length && <p className="p-4 text-center text-xs text-muted-foreground">Selecciona al menos una lista para mostrar precios.</p>}
                </div>
              </article>
            );
          })}
        </div>
        {paginationEnabled && <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>Mostrando {displayedProducts.length} de {filteredCatalogProducts.length} {itemLabel.toLowerCase()}</span><div className="flex items-center gap-2"><Button variant="outline" size="sm" className="h-8" onClick={() => setPage(Math.max(1, currentPage - 1))} disabled={currentPage <= 1}><ChevronLeft className="size-4" /><span className="sr-only">Página anterior</span></Button><span>Página {currentPage} de {totalPages}</span><Button variant="outline" size="sm" className="h-8" onClick={() => setPage(Math.min(totalPages, currentPage + 1))} disabled={currentPage >= totalPages}><ChevronRight className="size-4" /><span className="sr-only">Página siguiente</span></Button></div></div>}
        {!catalogProducts.length && <p className="py-8 text-center text-sm text-muted-foreground">No hay {itemLabel.toLowerCase()} disponibles.{activeItemType === 'SERVICE' && ' Cree uno en Productos con tipo «Servicio» (por ejemplo, un flete) y aquí podrá ponerle precio por lista.'}</p>}
        {catalogProducts.length > 0 && !filteredCatalogProducts.length && <div className="space-y-3 py-8 text-center text-sm text-muted-foreground">
          <p>Ningún {itemLabelSingular} coincide con «{productSearch}». Esta búsqueda solo filtra {itemLabel.toLowerCase()} por código, nombre o categoría, no por cliente.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => { setProductSearch(''); setPage(1); }}>Limpiar búsqueda</Button>
            <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={() => setCustomersDialogOpen(true)}><Users className="mr-2 size-4" /> Precios por cliente</Button>
          </div>
        </div>}
        {!visibleLists.length && <p className="py-8 text-center text-sm text-muted-foreground">Selecciona al menos una lista para mostrar columnas.</p>}
      </CardContent>
    </Card>
  );

  return <div className="space-y-5">
    <PriceListCustomersDialog open={customersDialogOpen} onOpenChange={setCustomersDialogOpen} lists={lists} products={matrixQuery.data?.products || []} items={matrixQuery.data?.items || []} />
    {variantList && variantProduct && <PriceVariantsDialog key={variantList.id + variantProduct.id} list={variantList} product={variantProduct} items={matrixQuery.data?.items || []} onClose={() => setVariantCell(undefined)} />}
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="price-lists-title">Listas de Precios</h2><Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-muted-foreground" onClick={() => setShowTutorial(true)} aria-label="Cómo actualizar precios" title="Cómo actualizar precios"><CircleHelp className="size-4" /></Button></div>
      <div className="flex flex-wrap gap-2"><Button variant="outline" className="rounded-xl" onClick={() => setCustomersDialogOpen(true)}><Users className="mr-2 size-4" /> Precios por cliente</Button>{canCreatePriceList && <Button variant="outline" className="rounded-xl" onClick={() => setNewListOpen(true)} data-tour="price-lists-new"><Plus className="mr-2 size-4" /> Nueva lista</Button>}{canExportPriceLists && <Button variant="outline" className="rounded-xl" onClick={() => openDownload(rowsView ? catalogProducts.map((product) => product.id) : [...selectedProductIds])} disabled={rowsView ? !catalogProducts.length : !selectedCount} data-tour="price-lists-template"><Download className="mr-2 size-4" /> Plantilla ({rowsView ? catalogProducts.length : selectedCount})</Button>}{canImportPriceLists && <Button className="rounded-xl" onClick={() => openImport([...selectedProductIds])} disabled={!catalogProducts.length || !importLists.length} data-tour="price-lists-import"><Upload className="mr-2 size-4" /> Importar precios</Button>}</div>
    </div>

    <div role="tablist" aria-label="Tipo de artículo en listas de precios" className="flex w-full max-w-md gap-1 rounded-xl border bg-muted/40 p-1">
      {(['PRODUCT', 'SERVICE'] as const).map((itemType) => {
        const selected = activeItemType === itemType;
        const label = itemType === 'PRODUCT' ? 'Productos' : 'Servicios';
        return <button key={itemType} id={`price-list-tab-${itemType.toLowerCase()}`} type="button" role="tab" aria-controls="price-list-matrix-panel" aria-selected={selected} tabIndex={selected ? 0 : -1} onClick={() => changeActiveItemType(itemType)} onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const nextType = event.key === 'Home' ? 'PRODUCT' : event.key === 'End' ? 'SERVICE' : itemType === 'PRODUCT' ? 'SERVICE' : 'PRODUCT';
          changeActiveItemType(nextType);
          document.getElementById(`price-list-tab-${nextType.toLowerCase()}`)?.focus();
        }} className={`flex min-w-0 flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}>
          {itemType === 'PRODUCT' ? <Package className="size-4 shrink-0" /> : <Layers className="size-4 shrink-0" />}{label}
        </button>;
      })}
    </div>

    <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4" data-tour="price-lists-kpis">
      <SalesKpiCard title={itemLabel} value={loading || activeMatrixQuery.isError ? '—' : filteredCatalogProducts.length} icon={activeItemType === 'SERVICE' ? Layers : Package} color="text-primary" bg="bg-primary/10" kind="indicator" />
      <SalesKpiCard title="Listas visibles" value={loading || activeMatrixQuery.isError ? '—' : visibleLists.length} icon={ListChecks} color="text-primary" bg="bg-primary/10" kind="indicator" />
      <SalesKpiCard title="Precios cargados" value={loading || activeMatrixQuery.isError ? '—' : Math.max(0, filteredCatalogProducts.length * visibleLists.length - missingPriceCount)} icon={CircleDollarSign} color="text-primary" bg="bg-primary/10" kind="indicator" />
      <SalesKpiCard title={`${itemLabel} con precios faltantes`} value={loading || activeMatrixQuery.isError ? '—' : missingProducts.length} icon={AlertTriangle} color="text-primary" bg="bg-primary/10" kind="filter" active={missingOpen} onClick={() => { setMissingSelectedIds(new Set(missingProducts.map((product) => product.id))); setMissingOpen(true); }} />
    </div>
    <KpiSummaryNotice loading={loading} error={activeMatrixQuery.isError} />

    {/* Con muchas listas (una por cliente) las columnas por lista no se leen: se muestran como filas. */}
    {rowsView
      ? <PriceListRowsTable lists={lists} products={catalogProducts} items={matrixItems} canEdit={canEditPriceList} baseCurrency={baseCurrency} onSaved={refreshMatrix} onHistory={setAuditHistoryList} tariffProducts={matrixQuery.data?.tariffProducts} onVariants={priceVariantsEnabled ? openVariantCell : undefined} />
      : <>
    <div className="flex min-w-0 flex-col gap-3" data-tour="price-lists-filters">
      <div className="relative w-full min-w-0 sm:w-80" data-tour="price-lists-search"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setPage(1); }} placeholder={`Buscar ${itemLabelSingular}, código o SKU...`} aria-label={`Buscar ${itemLabelSingular}, código o SKU`} className="h-10 w-full rounded-xl pl-9 pr-9" />{productSearch && <button type="button" onClick={() => { setProductSearch(''); setPage(1); }} className="absolute right-2 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground" aria-label="Limpiar búsqueda"><X className="size-4" /></button>}</div>
      <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-stretch lg:justify-end">
        <div className="flex min-w-0 w-full items-center gap-2 rounded-xl border px-3 py-1.5 sm:flex-1 lg:w-auto lg:flex-none" data-tour="price-lists-currency"><span className="shrink-0 text-xs font-bold text-muted-foreground">Moneda</span><span className="min-w-0 flex-1 truncate px-2 text-sm font-bold text-foreground">{currencyLabel(displayCurrency)}</span><span className="shrink-0 text-[10px] text-muted-foreground">Topbar · Tasa {formatExchangeRate(exchangeRate)}</span></div>
        <div className="flex min-w-0 w-full items-center gap-2 rounded-xl border px-3 py-1.5 sm:flex-1 lg:w-[18rem] lg:flex-none" data-tour="price-lists-pagination"><span className="shrink-0 text-xs font-bold text-muted-foreground">Paginación</span><Select value={paginationEnabled ? 'on' : 'off'} onValueChange={(value) => { setPaginationEnabled(value === 'on'); setPage(1); }}><SelectTrigger className="h-8 min-w-0 flex-1 border-0 px-2 shadow-none"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="off">Desactivada</SelectItem><SelectItem value="on">Activada</SelectItem></SelectContent></Select>{paginationEnabled && <Select value={String(pageSize)} onValueChange={(value) => { setPageSize(Number(value)); setPage(1); }}><SelectTrigger className="h-8 w-20 shrink-0 border-0 px-2 shadow-none"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="25">25</SelectItem><SelectItem value="50">50</SelectItem><SelectItem value="100">100</SelectItem></SelectContent></Select>}</div>
        <Button variant="outline" className="h-auto min-h-10 w-full justify-center rounded-xl px-3 sm:flex-1 lg:w-[18rem] lg:flex-none" onClick={() => setColumnConfigOpen(true)} data-tour="price-lists-columns"><Settings2 className="mr-2 size-4" /> Configurar columnas <Badge variant="secondary" className="ml-2">{visibleLists.length}</Badge></Button>
      </div>
    </div>

    <div id="price-list-matrix-panel" role="tabpanel" aria-labelledby={`price-list-tab-${activeItemType.toLowerCase()}`} tabIndex={0} className="min-w-0 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {priceMatrix}
    </div>
    </>}
    <Dialog open={columnConfigOpen} onOpenChange={setColumnConfigOpen}>
      <DialogContent className="w-[calc(100vw-2rem)] !max-w-[44rem] gap-4 overflow-hidden p-5 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
            <Settings2 className="size-5 shrink-0 text-primary" /> Configurar columnas
          </DialogTitle>
          <DialogDescription className="max-w-xl text-sm leading-5">
            Elige qué listas se muestran en la tabla y cuáles aparecerán en la plantilla. Los cambios se reflejan inmediatamente.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 overflow-y-auto overscroll-contain pr-1 scrollbar-overlay">
          <div className="flex flex-col gap-2">
            {lists.map((list) => {
              const active = visibleListIds?.includes(list.id) ?? false;
              return (
                <div
                  key={list.id}
                  className={`flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2 transition ${active ? 'border-primary bg-primary/10' : 'border-border bg-muted/20 opacity-60'}`}
                >
                  <button
                    type="button"
                    onClick={() => setVisibleListIds((current) => active ? (current || []).filter((id) => id !== list.id) : [...(current || []), list.id])}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                  >
                    <span className={`flex size-5 shrink-0 items-center justify-center rounded border ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40'}`}>
                      {active && <CheckCircle2 className="size-3.5" />}
                    </span>
                    <span className="min-w-0 truncate">
                      <b>{list.name}</b>
                      <span className="ml-2 text-[10px] font-mono text-muted-foreground">{list.code}</span>
                    </span>
                  </button>
                  {canEditPriceList && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 shrink-0"
                      title={`Editar nombre de ${list.name}`}
                      aria-label={`Editar nombre de ${list.name}`}
                      onClick={() => beginEditListName(list)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <DialogFooter className="border-t border-border/60 pt-3">
          <Button variant="outline" onClick={() => setVisibleListIds(lists.map((list) => list.id))}>Mostrar todas</Button>
          <Button onClick={() => setVisibleListIds([])}>Ocultar todas</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>


    <Dialog open={missingOpen} onOpenChange={setMissingOpen}>
      <DialogContent className="flex h-[min(90dvh,52rem)] !w-[calc(100vw-1rem)] !max-w-[1120px] flex-col gap-0 overflow-hidden p-0 sm:!w-[calc(100vw-2rem)] sm:!max-w-[1120px]">
        <DialogHeader className="shrink-0 border-b border-border/60 px-5 py-5 text-left sm:px-7 sm:py-6">
          <div className="flex min-w-0 items-start gap-3 pr-8">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
              <AlertTriangle className="size-5" />
            </div>
            <div className="min-w-0">
            <DialogTitle className="text-lg sm:text-xl">{itemLabel} con precios faltantes</DialogTitle>
            <DialogDescription className="mt-1 max-w-3xl leading-5">Selecciona {itemLabel.toLowerCase()} y descarga una plantilla con las listas visibles pendientes. Las celdas vacías no modifican precios existentes.</DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex shrink-0 flex-col gap-3 border-b border-border/60 bg-muted/10 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-primary/40 bg-primary/5 text-primary">{missingSelectedIds.size} seleccionados</Badge>
            <span className="text-xs text-muted-foreground">de {missingProducts.length} {itemLabel.toLowerCase()} pendientes</span>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={() => openDownload([...missingSelectedIds])} disabled={!missingSelectedIds.size}>
              <Download className="mr-2 size-4" /> Descargar plantilla
            </Button>
            <Button size="sm" className="w-full sm:w-auto" onClick={() => { setMissingOpen(false); openImport([...missingSelectedIds]); }} disabled={!missingSelectedIds.size}>
              <Upload className="mr-2 size-4" /> Importar plantilla
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
          <div className="hidden min-w-0 overflow-hidden rounded-2xl border border-border/70 lg:block">
            <Table responsiveCards={false} className="w-full min-w-[48rem]">
              <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
                <TableRow>
                  <TableHead className="w-14">
                    <button type="button" onClick={() => toggleAll(missingProducts.map((product) => product.id), 'missing')} className="flex size-8 items-center justify-center rounded-lg hover:bg-muted" aria-label={`Seleccionar todos los ${itemLabel.toLowerCase()} pendientes`}>
                      {missingSelectedIds.size === missingProducts.length && missingProducts.length > 0 ? <SquareCheckBig className="size-5 text-primary" /> : <Square className="size-5 text-muted-foreground" />}
                    </button>
                  </TableHead>
                  <TableHead className="w-44">Código</TableHead>
                  <TableHead className="w-[32%]">Producto</TableHead>
                  <TableHead className="w-[20%]">Categoría</TableHead>
                  <TableHead className="w-[26%]">Listas sin precio</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {missingProducts.map((product) => {
                  const byList = itemsByProduct.get(product.id);
                  const pendingLists = visibleLists.filter((list) => !byList?.has(list.id));
                  const selected = missingSelectedIds.has(product.id);
                  return (
                    <TableRow key={product.id} className={selected ? 'bg-primary/[0.025]' : undefined}>
                      <TableCell>
                        <button type="button" onClick={() => toggleProduct(product.id, 'missing')} className="flex size-8 items-center justify-center rounded-lg hover:bg-muted" aria-label={`${selected ? 'Quitar' : 'Seleccionar'} ${product.name}`} aria-pressed={selected}>
                          {selected ? <SquareCheckBig className="size-5 text-primary" /> : <Square className="size-5 text-muted-foreground" />}
                        </button>
                      </TableCell>
                      <TableCell className="break-all font-mono text-xs font-bold text-primary">{product.code || 'SIN CÓDIGO'}</TableCell>
                      <TableCell className="break-words !whitespace-normal font-semibold">{product.name || 'Producto sin nombre'}</TableCell>
                      <TableCell className="break-words !whitespace-normal text-xs text-muted-foreground">{product.category?.name || 'Sin categoría'}</TableCell>
                      <TableCell className="!whitespace-normal"><div className="flex flex-wrap gap-1.5">{pendingLists.map((list) => <Badge key={list.id} variant="secondary" className="max-w-full break-words text-[10px]">{list.name}</Badge>)}</div></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="flex min-h-full flex-col lg:hidden">
            {missingProducts.length ? (
              <VirtualizedImportList
                count={missingProducts.length}
                estimateSize={158}
                overscan={4}
                className="min-h-[22rem] space-y-3 pr-1"
                renderItem={(index) => <div className="pb-3">{renderMissingProductCard(missingProducts[index])}</div>}
              />
            ) : <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Todos los {itemLabel.toLowerCase()} tienen precios en las listas visibles.</p>}
          </div>

          {!missingProducts.length && <p className="hidden p-8 text-center text-sm text-muted-foreground lg:block">Todos los {itemLabel.toLowerCase()} tienen precios en las listas visibles.</p>}
        </div>

        <DialogFooter className="shrink-0 border-t border-border/60 bg-card px-5 py-3 sm:px-7">
          <Button variant="outline" className="w-full sm:w-auto" onClick={() => setMissingOpen(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog open={downloadOpen} onOpenChange={setDownloadOpen}><DialogContent className="w-[calc(100vw-2rem)] !max-w-[36rem]"><DialogHeader><DialogTitle>Preparar plantilla de precios</DialogTitle><DialogDescription>Revisa el contenido antes de descargar el archivo.</DialogDescription></DialogHeader><div className="space-y-3 rounded-xl border bg-muted/20 p-4 text-sm"><div className="flex justify-between"><span>{itemLabel} seleccionados</span><b>{downloadScopeIds.length}</b></div><div className="flex justify-between"><span>Listas incluidas</span><b>{importLists.length}</b></div><div className="flex justify-between"><span>Precios existentes incluidos</span><b>{catalogProducts.filter((product) => downloadScopeIds.includes(product.id)).reduce((total, product) => total + importLists.filter((list) => itemsByProduct.get(product.id)?.has(list.id)).length, 0)}</b></div>{activeItemType === 'PRODUCT' && <div className="flex justify-between"><span>Costo de referencia</span><b>Incluido</b></div>}</div><div className="space-y-2 text-xs text-muted-foreground"><p>• La plantilla incluirá código, nombre y una columna por cada lista visible{activeItemType === 'PRODUCT' ? ', además del costo informativo' : ''}.</p><p>• Los precios existentes se descargan en moneda base ({baseCurrency}) como referencia.</p><p>• Las celdas vacías no modifican los precios existentes.</p></div><DialogFooter><Button variant="outline" onClick={() => setDownloadOpen(false)}>Cancelar</Button><Button onClick={() => downloadTemplate(downloadScopeIds)}><Download className="mr-2 size-4" /> Descargar plantilla</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={importOpen} onOpenChange={(open) => { if (!open && !importing) clearPriceImportFile(); setImportOpen(open); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Actualizar precios en varias listas</DialogTitle><DialogDescription>Carga el archivo y luego abre la previsualización completa para editarlo antes de confirmar.</DialogDescription></DialogHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border bg-muted/20 p-3"><span className="text-xs font-bold uppercase">Moneda</span><Select value={importCurrency} onValueChange={setImportCurrency}><SelectTrigger className="w-32"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NIO">Córdoba</SelectItem><SelectItem value="USD">Dólares</SelectItem></SelectContent></Select><span className="text-xs font-bold uppercase">Tasa</span><Input className="h-9 w-28" type="number" min="0.0001" step="any" value={importRate} onChange={(event) => setImportRate(Number(event.target.value) || 1)} disabled={importCurrency === baseCurrency} /><div className="flex w-full min-w-0 flex-wrap gap-1 sm:ml-auto sm:w-auto sm:justify-end">{importLists.map((list) => <Badge key={list.id} variant="secondary" className="max-w-full">{list.name}</Badge>)}</div></div>
        {!importFile ? <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center sm:p-12"><FileSpreadsheet className="size-12 text-primary" /><p className="font-bold">Carga el archivo Excel de precios</p><p className="text-xs text-muted-foreground">La tabla editable aparecerá en una vista completa después de cargarlo.</p><Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="mr-2 size-4" />Seleccionar archivo</Button><input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(event) => { if (event.target.files?.[0]) void readFile(event.target.files[0]); event.currentTarget.value = ''; }} /></div> : <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 sm:p-5"><CheckCircle2 className="size-8 shrink-0 text-emerald-500" /><div className="min-w-0 flex-1"><p className="font-bold">Archivo listo para previsualizar</p><p className="break-words text-sm text-muted-foreground">{importFile} · {importRows.length} filas detectadas</p></div><Button type="button" variant="ghost" size="sm" className="shrink-0 text-destructive hover:text-destructive" onClick={clearPriceImportFile} disabled={previewLoading || importing}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>}
        <div className="rounded-xl border bg-card p-4 text-xs text-muted-foreground"><p className="font-bold text-foreground">Listas incluidas</p><p className="mt-1 break-words">{importLists.map((list) => list.name).join(' · ')}</p><p className="mt-2 break-words">El costo se conserva como referencia. Las celdas vacías no modifican precios existentes.</p></div>
        <DialogFooter className="flex-wrap"><Button variant="outline" onClick={() => setImportOpen(false)} disabled={previewLoading}>Cerrar</Button>{importFile && <Button onClick={handleOpenImportPreview} disabled={previewLoading}>Previsualizar actualización</Button>}</DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={newListOpen} onOpenChange={(open) => { if (!creatingList) setNewListOpen(open); }}><DialogContent className="w-[calc(100vw-2rem)] !max-w-[34rem]"><DialogHeader data-tour="sales-form-title"><DialogTitle>Nueva lista de precios</DialogTitle><DialogDescription>Agrega una tarifa adicional para mostrarla como nueva columna en la matriz. El nombre se usa en las plantillas de importación y debe ser único en esta sucursal.</DialogDescription><SalesViewTutorial view="price-lists" context="form" /></DialogHeader><div data-tour="sales-form-data"><Input placeholder="Nombre (ej. Promocional)" value={newListName} onChange={(event) => setNewListName(event.target.value)} autoFocus disabled={creatingList} /></div><DialogFooter data-tour="sales-form-actions"><Button variant="outline" onClick={() => setNewListOpen(false)} disabled={creatingList}>Cancelar</Button><Button onClick={() => void createList()} disabled={creatingList || !newListName.trim()}>{creatingList ? 'Creando…' : 'Crear lista'}</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={editingListId !== null} onOpenChange={(open) => { if (!open && !savingListName) { setEditingListId(null); setEditingListName(''); } }}><DialogContent className="w-[calc(100vw-2rem)] !max-w-[36rem]"><DialogHeader><DialogTitle>Editar nombre de lista</DialogTitle><DialogDescription>El cambio se aplicará a la lista existente. Los clientes asignados seguirán vinculados a la misma lista y mostrarán el nuevo nombre automáticamente.</DialogDescription></DialogHeader><Input placeholder="Nombre de la lista" value={editingListName} onChange={(event) => setEditingListName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void saveListName(); }} autoFocus disabled={savingListName} /><DialogFooter><Button variant="outline" onClick={() => { setEditingListId(null); setEditingListName(''); }} disabled={savingListName}>Cancelar</Button><Button onClick={() => void saveListName()} disabled={savingListName || !editingListName.trim()}>{savingListName ? 'Guardando…' : 'Guardar nombre'}</Button></DialogFooter></DialogContent></Dialog>
    <ImportProgressOverlay open={previewLoading} progress={previewProgress} title="Preparando previsualización" description="Leyendo el archivo, identificando los SKU y validando los precios de las listas seleccionadas." />
    <Dialog open={variantDetailOpen} onOpenChange={(open) => { if (!open && savingVariant) return; setVariantDetailOpen(open); }}>
      <DialogContent className="!max-w-[90vw] !w-[90vw] max-h-[85vh] flex flex-col !overflow-hidden p-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="size-5 text-primary" /> Variantes — {selectedVariantProduct?.name}</DialogTitle>
          <DialogDescription>Precios por variante. Las celdas vacías heredan el precio del producto padre. Haz clic en el lápiz para editar.</DialogDescription>
          {savingVariant && <div role="status" aria-live="polite" className="mt-2 flex items-center gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs font-semibold text-primary"><Loader2 className="size-4 shrink-0 animate-spin" />Guardando precios de la variante… No cierres esta ventana.</div>}
        </DialogHeader>
        {selectedVariantProduct?.variants && (
          <div className="flex-1 min-h-0 overflow-auto rounded-xl border">
            <Table className="min-w-[72rem] table-fixed" containerClassName="w-full overflow-x-auto" responsiveCards>
              <colgroup>
                <col className="w-32" />
                <col className="w-[24rem]" />
                {visibleLists.map((list) => <col key={list.id} className="w-36" />)}
                <col className="w-16" />
              </colgroup>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-32 min-w-32">SKU</TableHead>
                  <TableHead className="w-[24rem] min-w-[16rem]">Atributos</TableHead>
                  {visibleLists.map((list) => (
                    <TableHead key={list.id} className="w-36 min-w-36 text-right">{list.name}</TableHead>
                  ))}
                  <TableHead className="w-16 min-w-16 text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {selectedVariantProduct.variants.map((variant: any) => {
                  const isEditing = editingVariantIds.has(variant.id);
                  return (
                    <TableRow key={variant.id}>
                      <TableCell className="font-mono text-xs">{variant.sku}</TableCell>
                      <TableCell className="text-xs">
                        {isEditing && <div className="mb-2 min-w-0">
                          <span className="mb-1 block text-[9px] font-bold uppercase text-muted-foreground">Modo para todas las listas</span>
                          <PriceListPricingModeSelect
                            value={canViewItemCost ? editingVariantPricingModes[variant.id] || 'FIXED' : 'FIXED'}
                            onValueChange={(mode) => setEditingVariantPricingModes((current) => ({ ...current, [variant.id]: mode }))}
                            allowMargin={canViewItemCost}
                            disabled={savingVariant === variant.id}
                            ariaLabel={`Modo de precio para todas las listas de ${variant.sku}`}
                            className="max-w-48"
                          />
                        </div>}
                        {variant.attributes?.length
                          ? variant.attributes.map((a: any) => (
                              <Badge key={a.attributeId} variant="secondary" className="mr-1 text-[9px]">{a.attributeName}: {a.value}</Badge>
                            ))
                          : <span className="text-muted-foreground">—</span>
                        }
                      </TableCell>
                      {visibleLists.map((list) => {
                        const variantItem = getVariantItems(selectedVariantProduct.id, variant.id).find((i) => i.priceListId === list.id);
                        const parentItem = getParentItemForVariant(selectedVariantProduct.id, list.id);
                        const baseItem = variantItem || parentItem;
                        const isFromParent = !variantItem && parentItem;
                        if (isEditing) {
                          const editValue = editingVariantPrices[variant.id]?.[list.id] ?? '';
                          const setting = editingVariantPricing[variant.id]?.[list.id] || {
                            pricingMode: baseItem?.pricingMode === 'MARGIN' ? 'MARGIN' as const : 'FIXED' as const,
                            marginPercent: baseItem?.marginPercent === null || baseItem?.marginPercent === undefined ? '' : String(baseItem.marginPercent),
                          };
                          const variantCost = convertBaseToDisplay(Number(variant.costPrice ?? selectedVariantProduct.costPrice ?? 0));
                          return (
                            <TableCell key={list.id} className={`w-36 min-w-36 text-right ${!baseItem ? 'opacity-60 focus-within:opacity-100' : ''}`}>
                              <div className="text-left">
                                <PriceListPricingEditor
                                  listName={list.name}
                                  price={editValue}
                                  pricingMode={canViewItemCost ? editingVariantPricingModes[variant.id] || 'FIXED' : 'FIXED'}
                                  marginPercent={setting.marginPercent}
                                  cost={variantCost}
                                  currency={displayCurrency}
                                  allowMargin={canViewItemCost}
                                  disabled={savingVariant === variant.id}
                                  onPriceChange={(value) => {
                                    setEditingVariantPrices((current) => ({ ...current, [variant.id]: { ...current[variant.id], [list.id]: value } }));
                                    setEditingVariantPricing((current) => ({ ...current, [variant.id]: { ...current[variant.id], [list.id]: { pricingMode: 'FIXED', marginPercent: '' } } }));
                                  }}
                                  onMarginPercentChange={(value) => setEditingVariantPricing((current) => ({ ...current, [variant.id]: { ...current[variant.id], [list.id]: { pricingMode: 'MARGIN', marginPercent: value } } }))}
                                />
                                {!baseItem && <span className="text-[9px] leading-3 text-muted-foreground">Sin precio configurado</span>}
                              </div>
                            </TableCell>
                          );
                        }
                        return (
                          <TableCell key={list.id} className={`text-right text-xs tabular-nums ${!baseItem ? 'opacity-60' : ''}`}>
                            {baseItem ? (
                              <span className={isFromParent ? 'text-muted-foreground italic' : ''}>
                                {formatDisplayPrice(convertBaseToDisplay(Number(baseItem.basePrice)))}
                                {isFromParent && <span className="ml-1 text-[9px]">(heredado)</span>}
                              </span>
                            ) : (
                              <span className="text-[10px] text-muted-foreground">Sin precio configurado</span>
                            )}
                          </TableCell>
                        );
                      })}
                      <TableCell className="text-right">
                        {isEditing ? (
                          <div className="flex gap-1 justify-end">
                          <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => cancelEditVariant(variant.id)} disabled={savingVariant === variant.id}><X className="size-3.5" /></Button>
                            <Button type="button" variant="ghost" size="icon" className="size-7 text-emerald-500" onClick={() => void saveVariantPrices(variant.id)} disabled={savingVariant === variant.id} aria-label="Guardar precios de variante">{savingVariant === variant.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}</Button>
                          </div>
                        ) : canEditPriceList ? (
                          <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => beginEditVariant(variant.id, selectedVariantProduct)} disabled={Boolean(savingVariant)}><Pencil className="size-3.5" /></Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setVariantDetailOpen(false)} disabled={Boolean(savingVariant)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <AuditHistoryModal isOpen={Boolean(auditHistoryList)} onClose={() => setAuditHistoryList(null)} entity="PRICE_LIST" entityId={auditHistoryList?.id || ''} title={`Historial: ${auditHistoryList?.name || 'lista de precios'}`} />
    {showTutorial && <GuidedTour steps={PRICE_LISTS_TOUR_STEPS} onClose={() => setShowTutorial(false)} title="Listas de precios" allowTargetInteraction />}
  </div>;
}
