import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BriefcaseBusiness, ChevronLeft, ChevronRight, Grid2X2, List, MapPin, Package, Plus, Search, X } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { cn } from '../ui/utils';
import { NativeSelect } from '../organizacion/OrgBits';
import { useAuth } from '../../contexts/AuthContext';
import { inventoryService, type SalesOtherLocationsViewModule } from '../../services/inventario.service';
import { toast } from '../../services/toast';
import { formatSalesStock, getAvailableSalesStock, tracksSalesInventory } from '../../utils/sales-stock';
import { SalesOtherLocationsDialog } from './SalesOtherLocationsDialog';
import type { SalesCatalogItem, SalesCatalogVariant } from './SalesProductPicker';

export type UnifiedPickSelection = {
  product: SalesCatalogItem;
  variant?: SalesCatalogVariant;
  quantity: number;
};

type ItemType = 'PRODUCT' | 'SERVICE';

type Row = { key: string; product: SalesCatalogItem; variant?: SalesCatalogVariant; type: ItemType; name: string; stock: number | null };

type UnifiedItemPickerProps = {
  /** Montar solo mientras está abierto: así cada apertura empieza limpia. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  products: SalesCatalogItem[];
  warehouseId?: string | null;
  warehouseName?: string;
  loading?: boolean;
  /** Órdenes y cotizaciones pueden incluir artículos sin existencias. */
  allowOutOfStock?: boolean;
  /** Texto del precio; `null` si el documento lo resuelve después de agregar. */
  getPriceLabel?: (product: SalesCatalogItem, variant?: SalesCatalogVariant) => string | null;
  getQuantityInDocument?: (productId: string, variantId?: string) => number;
  otherLocationsPermissionModule?: SalesOtherLocationsViewModule;
  allowQuickService?: boolean;
  /** Para artículos sin existencias: abre el flujo de despacho desde otra sucursal. */
  onOutOfStock?: (product: SalesCatalogItem, variant?: SalesCatalogVariant) => void;
  onConfirm: (selections: UnifiedPickSelection[]) => void;
};

const PAGE_SIZE = 200;

type Availability = 'all' | 'available' | 'empty';

const normalize = (value: unknown) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .trim()
  .toLowerCase();

const itemTypeOf = (product: SalesCatalogItem): ItemType =>
  String(product.itemType || product.type || '').toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT';

const categoryOf = (product: SalesCatalogItem) =>
  String((typeof product.category === 'string' ? product.category : product.category?.name) || '').trim();

function variantLabel(variant: SalesCatalogVariant) {
  const attributes = Array.isArray(variant.attributes)
    ? (variant.attributes as Array<{ value?: string }>).map((attribute) => attribute?.value).filter(Boolean).join(' / ')
    : '';
  return attributes || variant.name || variant.sku || 'Variante';
}

/** Una fila por producto, servicio o variante activa. */
function buildRows(products: SalesCatalogItem[], warehouseId?: string | null): Row[] {
  return products.flatMap((product): Row[] => {
    if (product.isActive === false) return [];
    const type = itemTypeOf(product);
    const allVariants = type === 'SERVICE' ? [] : product.variants || [];
    const variants = allVariants.filter((variant) => variant.isActive !== false);
    if (allVariants.length > 0 && variants.length === 0) return [];
    const stockOf = (variantId?: string) => tracksSalesInventory(product) ? getAvailableSalesStock(product, warehouseId, variantId) : null;
    const name = product.name || 'Artículo';
    if (!variants.length) return [{ key: product.id, product, type, name, stock: stockOf() }];
    return variants.map((variant) => ({
      key: `${product.id}:${variant.id}`,
      product,
      variant,
      type,
      name: variants.length > 1 ? `${name} · ${variantLabel(variant)}` : name,
      stock: stockOf(variant.id),
    }));
  });
}

function ItemImage({ product, type }: { product: SalesCatalogItem; type: ItemType }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted text-muted-foreground" aria-hidden="true">
      {product.imageUrl && !failed
        ? <img src={product.imageUrl} alt="" className="size-full object-cover" onError={() => setFailed(true)} />
        : type === 'SERVICE' ? <BriefcaseBusiness className="size-4" /> : <Package className="size-4" />}
    </span>
  );
}

export function UnifiedItemPicker({
  open,
  onOpenChange,
  title,
  products,
  warehouseId,
  warehouseName,
  loading = false,
  allowOutOfStock = false,
  getPriceLabel,
  getQuantityInDocument,
  otherLocationsPermissionModule,
  allowQuickService = false,
  onOutOfStock,
  onConfirm,
}: UnifiedItemPickerProps) {
  const { canPerform } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<ItemType>('PRODUCT');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [brand, setBrand] = useState('all');
  // Con bodega elegida se abre mostrando solo lo que tiene existencias.
  const [availability, setAvailability] = useState<Availability>(() => String(warehouseId || '').trim() ? 'available' : 'all');
  const [view, setView] = useState<'cards' | 'list'>('cards');
  const [currentPage, setCurrentPage] = useState(1);
  const [showSelected, setShowSelected] = useState(false);
  const [focusKey, setFocusKey] = useState('');
  const [selected, setSelected] = useState<Record<string, { row: Row; quantity: string }>>({});
  const [created, setCreated] = useState<SalesCatalogItem[]>([]);
  const [otherLocationsProduct, setOtherLocationsProduct] = useState<SalesCatalogItem | null>(null);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickPrice, setQuickPrice] = useState('');
  const [quickTaxable, setQuickTaxable] = useState(true);
  const [quickBusy, setQuickBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const canViewOtherLocations = Boolean(otherLocationsPermissionModule && canPerform(otherLocationsPermissionModule, 'viewOtherLocations'));
  const canCreateService = allowQuickService && (canPerform('INVENTORY_SERVICES', 'create') || canPerform('SALES_INVOICES', 'create')
    || canPerform('SALES_QUOTES', 'create') || canPerform('SALES_ORDERS', 'create'));

  const rows = useMemo(
    () => buildRows([...created.filter((item) => !products.some((product) => product.id === item.id)), ...products], warehouseId),
    [created, products, warehouseId],
  );
  const tabRows = rows.filter((row) => row.type === tab);
  const categories = [...new Set(tabRows.map((row) => categoryOf(row.product)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const brands = [...new Set(tabRows.map((row) => String(row.product.brand || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const query = normalize(search);
  const filtered = tabRows.filter((row) => (category === 'all' || categoryOf(row.product) === category)
    && (brand === 'all' || String(row.product.brand || '').trim() === brand)
    // Los servicios y lo que no controla inventario siempre están disponibles.
    && (row.type === 'SERVICE' || availability === 'all'
      || (availability === 'available' ? !tracksSalesInventory(row.product) || (row.stock !== null && row.stock > 0) : row.stock === 0))
    && (!query || normalize(`${row.name} ${row.product.code} ${row.product.brand} ${row.variant?.sku} ${categoryOf(row.product)} ${row.product.commercialNote}`).includes(query)));

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const page = Math.min(currentPage, totalPages);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageRows = filtered.slice(pageStart, pageStart + PAGE_SIZE);

  const chosen = Object.values(selected);
  const blocked = (row: Row) => !allowOutOfStock && row.stock === 0;

  const select = (row: Row) => {
    if (blocked(row)) return;
    setFocusKey(row.key);
    setSelected((current) => ({ ...current, [row.key]: { row, quantity: '' } }));
  };
  const remove = (key: string) => setSelected((current) => {
    const next = { ...current };
    delete next[key];
    return next;
  });
  const setQuantity = (row: Row, value: string) => {
    let quantity = value;
    if (!allowOutOfStock && row.stock !== null && Number(value) > row.stock) {
      quantity = String(row.stock);
      toast.warning(`Solo hay ${formatSalesStock(row.stock)} disponibles de ${row.name}.`);
    }
    setSelected((current) => ({ ...current, [row.key]: { row, quantity } }));
  };

  const confirm = () => {
    if (!chosen.length) return;
    if (chosen.some((entry) => !(Number(entry.quantity) > 0))) {
      toast.error('Escribe una cantidad mayor que cero en cada artículo.');
      return;
    }
    onConfirm(chosen.map((entry) => ({ product: entry.row.product, variant: entry.row.variant, quantity: Number(entry.quantity) })));
    onOpenChange(false);
  };

  // Enter deja el artículo en «Por agregar» y vuelve al buscador para seguir con otro.
  const keepAndContinue = (event: KeyboardEvent<HTMLInputElement>, quantity: string) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    if (!(Number(quantity) > 0)) {
      toast.error('Escribe una cantidad mayor que cero.');
      return;
    }
    setFocusKey('');
    searchRef.current?.focus();
    searchRef.current?.select();
  };

  // Ctrl + Enter (⌘ + Enter) agrega al documento desde cualquier parte del modal.
  const confirmOnShortcut = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();
    confirm();
  };

  const createService = async () => {
    setQuickBusy(true);
    try {
      const response = await inventoryService.createQuickService({
        name: quickName.trim(),
        salePrice: Number(quickPrice),
        taxRate: quickTaxable ? 0.15 : 0,
      });
      const payload = response as unknown as { data?: { data?: unknown } };
      const item = (payload?.data?.data ?? payload?.data ?? payload) as SalesCatalogItem;
      const service = { ...item, itemType: 'SERVICE' };
      setCreated((current) => [service, ...current]);
      select({ key: service.id, product: service, type: 'SERVICE', name: service.name || quickName.trim(), stock: null });
      void queryClient.invalidateQueries({ queryKey: ['tenant-module'] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'price-lists', 'services'] });
      setQuickOpen(false);
      setQuickName('');
      setQuickPrice('');
      toast.success('Servicio creado y marcado para agregar.');
    } catch (error) {
      const failure = error as { response?: { data?: { message?: unknown } }; message?: string };
      const message = failure?.response?.data?.message || failure?.message || 'No se pudo crear el servicio';
      toast.error(String(Array.isArray(message) ? message[0] : message));
    } finally {
      setQuickBusy(false);
    }
  };

  const quantityInput = (row: Row, quantity: string, autoFocus: boolean) => (
    <Input
      type="number"
      min="0"
      step="any"
      inputMode="decimal"
      value={quantity}
      autoFocus={autoFocus}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setQuantity(row, event.target.value)}
      onKeyDown={(event) => keepAndContinue(event, quantity)}
      className="h-9 w-20 shrink-0 text-center font-bold"
      aria-label={`Cantidad de ${row.name}`}
    />
  );

  const stockBadge = (row: Row) => {
    if (row.type === 'SERVICE') return <Badge variant="outline" className="shrink-0">Servicio</Badge>;
    if (!tracksSalesInventory(row.product)) return <Badge variant="outline" className="shrink-0">Sin inventario</Badge>;
    if (row.stock === null) return <Badge variant="outline" className="shrink-0">Elige bodega</Badge>;
    return (
      <Badge variant="outline" className={cn('shrink-0', row.stock > 0 ? 'border-primary text-primary' : 'border-destructive text-destructive')}>
        {row.stock > 0 ? `Stock ${formatSalesStock(row.stock)}` : 'Sin existencias'}
      </Badge>
    );
  };

  const selectedGroup = (label: string, type: ItemType) => {
    const list = chosen.filter((entry) => entry.row.type === type);
    if (!list.length) return null;
    return (
      <div className="min-w-0">
        <p className="mb-1 mt-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label} ({list.length})</p>
        {list.map(({ row, quantity }) => (
          <div key={row.key} className="flex min-w-0 items-center gap-2 border-b border-border/50 py-2">
            <div className="min-w-0 flex-1">
              <p className="break-words text-xs font-bold">{row.name}</p>
              <p className="text-[10px] text-muted-foreground">{getPriceLabel?.(row.product, row.variant) || row.product.code}</p>
            </div>
            {quantityInput(row, quantity, false)}
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" onClick={() => remove(row.key)} aria-label={`Quitar ${row.name}`}>
              <X className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent onKeyDown={confirmOnShortcut} className="flex h-[calc(100dvh-1.5rem)] max-h-[calc(100dvh-1.5rem)] w-[calc(100%-1.5rem)] max-w-[1700px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1700px]">
          <DialogHeader className="border-b border-border/60 p-4 pr-12 text-left">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="sr-only sm:not-sr-only">
              Marca uno o varios artículos y escribe la cantidad.{warehouseName ? ` Existencias de ${warehouseName}.` : ''}
            </DialogDescription>
            <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Tipo de artículo">
              {([['PRODUCT', 'Productos'], ['SERVICE', 'Servicios']] as const).map(([value, label]) => (
                <Button key={value} type="button" size="sm" variant={tab === value ? 'default' : 'outline'} aria-pressed={tab === value}
                  onClick={() => { setTab(value); setSearch(''); setCategory('all'); setBrand('all'); setCurrentPage(1); setShowSelected(false); }}>
                  {label}
                </Button>
              ))}
            </div>
          </DialogHeader>

          <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-1 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
            <div className={cn('flex min-h-0 min-w-0 flex-col gap-2 p-3', showSelected && 'hidden lg:flex')}>
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div className="relative min-w-0 flex-[1_1_14rem]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input ref={searchRef} autoFocus value={search} onChange={(event) => { setSearch(event.target.value); setCurrentPage(1); }} className="pl-9"
                    placeholder="Buscar código, nombre, marca o SKU..." aria-label="Buscar en el catálogo" />
                </div>
                <NativeSelect className="h-9 w-[calc(50%-0.25rem)] sm:w-44" value={category} onChange={(event) => { setCategory(event.target.value); setCurrentPage(1); }} aria-label="Filtrar por categoría">
                  <option value="all">Todas las categorías</option>
                  {categories.map((name) => <option key={name} value={name}>{name}</option>)}
                </NativeSelect>
                {brands.length > 0 && (
                  <NativeSelect className="h-9 w-[calc(50%-0.25rem)] sm:w-40" value={brand} onChange={(event) => { setBrand(event.target.value); setCurrentPage(1); }} aria-label="Filtrar por marca">
                    <option value="all">Todas las marcas</option>
                    {brands.map((name) => <option key={name} value={name}>{name}</option>)}
                  </NativeSelect>
                )}
                {tab === 'PRODUCT' && (
                  <NativeSelect className="h-9 w-[calc(50%-0.25rem)] sm:w-40" value={availability} onChange={(event) => { setAvailability(event.target.value as Availability); setCurrentPage(1); }} aria-label="Filtrar por existencia">
                    <option value="all">Todo</option>
                    <option value="available">Con existencias</option>
                    <option value="empty">Sin existencias</option>
                  </NativeSelect>
                )}
                <div className="flex shrink-0 items-center gap-1 rounded-lg border border-border p-1" role="group" aria-label="Formato del catálogo">
                  <Button type="button" size="sm" variant={view === 'cards' ? 'secondary' : 'ghost'} className="h-7 px-2" aria-pressed={view === 'cards'} aria-label="Ver en tarjetas" onClick={() => setView('cards')}><Grid2X2 className="size-4" /></Button>
                  <Button type="button" size="sm" variant={view === 'list' ? 'secondary' : 'ghost'} className="h-7 px-2" aria-pressed={view === 'list'} aria-label="Ver en lista" onClick={() => setView('list')}><List className="size-4" /></Button>
                </div>
                {tab === 'SERVICE' && canCreateService && !quickOpen && (
                  <Button type="button" size="sm" variant="outline" onClick={() => { setQuickName(search.trim()); setQuickOpen(true); }}>
                    <Plus className="mr-1 size-3" /> Servicio nuevo
                  </Button>
                )}
              </div>

              {tab === 'SERVICE' && quickOpen && (
                <div className="grid min-w-0 gap-2 rounded-xl border border-dashed border-border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(7rem,1fr)_auto]">
                  <Input aria-label="Nombre del servicio" autoFocus value={quickName} maxLength={160} onChange={(event) => setQuickName(event.target.value)} placeholder="Nombre del servicio" />
                  <Input aria-label="Precio del servicio" type="number" min="0" step="0.01" value={quickPrice} onChange={(event) => setQuickPrice(event.target.value)} placeholder="Precio" />
                  <div className="flex gap-2">
                    <Button type="button" size="sm" disabled={quickBusy || !quickName.trim() || quickPrice === '' || !(Number(quickPrice) >= 0)} onClick={() => void createService()}>{quickBusy ? 'Creando…' : 'Crear'}</Button>
                    <Button type="button" size="sm" variant="outline" disabled={quickBusy} onClick={() => setQuickOpen(false)}>Cancelar</Button>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold sm:col-span-3">
                    <input type="checkbox" checked={quickTaxable} onChange={(event) => setQuickTaxable(event.target.checked)} disabled={quickBusy} />
                    Aplica IVA (15%)
                  </label>
                </div>
              )}

              <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain rounded-xl border border-border/60', view === 'cards' && 'grid grid-cols-1 content-start gap-2 p-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4')}>
                {loading && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">Cargando catálogo...</p>}
                {!loading && !filtered.length && <p className="col-span-full py-10 text-center text-sm text-muted-foreground">No se encontraron {tab === 'SERVICE' ? 'servicios' : 'productos'} con esos filtros.</p>}
                {!loading && pageRows.map((row) => {
                  const entry = selected[row.key];
                  const inDocument = getQuantityInDocument?.(row.product.id, row.variant?.id) || 0;
                  const price = getPriceLabel?.(row.product, row.variant);
                  return (
                    <div key={row.key} className={cn('flex min-w-0 flex-wrap items-center justify-end gap-2 px-3 py-2', view === 'cards' ? 'content-between rounded-xl border border-border/70 bg-card' : 'border-b border-border/50', entry && 'border-primary/60 bg-primary/5')}>
                      <label className={cn('flex min-w-0 items-center gap-3', view === 'cards' ? 'basis-full' : 'flex-[1_1_14rem]', blocked(row) ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}>
                        <input type="checkbox" className="size-4 shrink-0 accent-primary" checked={Boolean(entry)} disabled={blocked(row)}
                          onChange={(event) => event.target.checked ? select(row) : remove(row.key)} aria-label={`Seleccionar ${row.name}`} />
                        <ItemImage product={row.product} type={row.type} />
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-semibold">{row.name}</span>
                          <span className="block break-words font-mono text-[10px] text-muted-foreground">
                            {row.product.code || 'Sin código'}{row.product.brand ? ` · ${row.product.brand}` : ''}{inDocument ? ` · ya en el documento: ${formatSalesStock(inDocument)}` : ''}
                          </span>
                        </span>
                      </label>
                      {stockBadge(row)}
                      {price && <span className="shrink-0 text-sm font-bold tabular-nums">{price}</span>}
                      {canViewOtherLocations && tracksSalesInventory(row.product) && (
                        <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 text-primary" onClick={() => setOtherLocationsProduct(row.product)} aria-label={`Ver existencias de ${row.name} en otras ubicaciones`} title="Ver en otras ubicaciones">
                          <MapPin className="size-4" />
                        </Button>
                      )}
                      {entry
                        ? quantityInput(row, entry.quantity, focusKey === row.key)
                        : blocked(row) && onOutOfStock
                          ? <Button type="button" variant="outline" size="sm" className="shrink-0" onClick={() => { onOpenChange(false); onOutOfStock(row.product, row.variant); }}>Otras sucursales</Button>
                          : <Button type="button" variant="outline" size="sm" className="w-24 shrink-0" disabled={blocked(row)} onClick={() => select(row)}><Plus className="mr-1 size-3" /> Agregar</Button>}
                    </div>
                  );
                })}
              </div>
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <p className="text-[10px] text-muted-foreground" aria-live="polite">
                  Mostrando {filtered.length ? pageStart + 1 : 0}–{pageStart + pageRows.length} de {filtered.length} resultado(s)
                </p>
                <nav className="flex items-center gap-2" aria-label="Paginación del catálogo">
                  <Button type="button" variant="outline" size="sm" className="h-7 px-2" disabled={page <= 1} onClick={() => setCurrentPage(page - 1)} aria-label="Página anterior"><ChevronLeft className="size-4" /></Button>
                  <span className="text-xs text-muted-foreground">Página {page} de {totalPages}</span>
                  <Button type="button" variant="outline" size="sm" className="h-7 px-2" disabled={page >= totalPages} onClick={() => setCurrentPage(page + 1)} aria-label="Página siguiente"><ChevronRight className="size-4" /></Button>
                </nav>
              </div>
            </div>

            <aside className={cn('min-h-0 min-w-0 flex-col overflow-y-auto bg-muted/20 p-3 lg:flex lg:border-l lg:border-border/60', showSelected ? 'flex' : 'hidden')}>
              <p className="text-sm font-black">Por agregar ({chosen.length})</p>
              {!chosen.length && <p className="py-8 text-center text-xs text-muted-foreground">Marca los artículos que quieres agregar.</p>}
              {selectedGroup('Productos', 'PRODUCT')}
              {selectedGroup('Servicios', 'SERVICE')}
            </aside>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 p-3">
            <Button type="button" variant="outline" className="mr-auto lg:hidden" onClick={() => setShowSelected((current) => !current)}>
              {showSelected ? 'Ver catálogo' : `Ver por agregar (${chosen.length})`}
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="button" onClick={confirm} disabled={!chosen.length} title="Ctrl + Enter" aria-keyshortcuts="Control+Enter Meta+Enter">Agregar ({chosen.length})</Button>
          </div>
        </DialogContent>
      </Dialog>
      <SalesOtherLocationsDialog
        product={otherLocationsProduct}
        warehouseId={warehouseId}
        viewModule={otherLocationsPermissionModule || 'SALES_INVOICES'}
        open={Boolean(otherLocationsProduct)}
        onOpenChange={(nextOpen) => { if (!nextOpen) setOtherLocationsProduct(null); }}
      />
    </>
  );
}
