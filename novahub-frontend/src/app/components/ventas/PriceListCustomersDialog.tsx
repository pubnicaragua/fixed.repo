import { Table } from "@/app/components/ui/table";
import { useState } from 'react';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { keepPreviousData } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Tags } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Combobox } from '../ui/Combobox';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { priceListCustomersService, type PriceList, type PriceListItem, type PriceListMatrixProduct } from '../../services/price-lists.service';
import { formatCurrencyAmount, formatQuantityNumber } from '../../utils/currency';
import { getCustomerDisplayName, getCustomerDisplaySubtitle } from '../../utils/customer-display';
import { PriceVariantEditor } from './PriceVariantEditor';

const ALL = 'all';
const NONE = 'none';
const PAGE_SIZE = 50;
const MAX_COLUMNS = 8;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lists: PriceList[];
  products: PriceListMatrixProduct[];
  items: PriceListItem[];
  /** Sin estas acciones (falta de permiso) no se muestran los botones. */
  onCreateList?: () => void;
  onEditList?: (list: PriceList) => void;
}

/** Precios de cada cliente en una sola tabla (cliente × producto), según la lista que tiene asignada. */
export function PriceListCustomersDialog({ open, onOpenChange, lists, products, items, onCreateList, onEditList }: Props) {
  const featureEnabled = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');
  const [destinationCustomer, setDestinationCustomer] = useState<{ id: string; name: string; priceListId?: string; productId?: string } | null>(null);
  const [search, setSearch] = useState('');
  const [listId, setListId] = useState(ALL);
  const [page, setPage] = useState(1);
  const [productSearch, setProductSearch] = useState('');
  const debounced = useDebouncedValue(search, 300);


  const query = useTenantQuery(
    ['sales', 'price-lists', 'customers', debounced, listId, page],
    (signal) => priceListCustomersService.search({ search: debounced, priceListId: listId === ALL ? '' : listId, page, pageSize: PAGE_SIZE }, signal),
    { enabled: open && !destinationCustomer, placeholderData: keepPreviousData },
  );
  const result = query.data;
  const totalPages = Math.max(1, Math.ceil((result?.total || 0) / PAGE_SIZE));
  const countOf = (id: string | null) => result?.counts.find((row) => row.priceListId === id)?.count ?? 0;

  // Columnas: productos que tienen precio en alguna lista. El precio del producto manda sobre el de una variante.
  const priced = new Map<string, PriceListItem>();
  items.forEach((item) => {
    const key = `${item.priceListId}:${item.productId}`;
    if (!item.variantId || !priced.has(key)) priced.set(key, item);
  });
  const withPrice = new Set(items.map((item) => item.productId));
  if (featureEnabled) for (const customer of result?.data || []) {
    for (const productId of customer.tariffProductIds || []) withPrice.add(productId);
  }
  const term = productSearch.trim().toLowerCase();
  const matching = products.filter((product) => (withPrice.has(product.id) || (featureEnabled && Boolean(product.variants?.length)))
    && (!term || `${product.name} ${product.code}`.toLowerCase().includes(term)));
  const columns = matching.slice(0, MAX_COLUMNS);
  const priceOf = (priceListId: string | undefined, productId: string) => {
    const item = priceListId ? priced.get(`${priceListId}:${productId}`) : undefined;
    return item ? formatCurrencyAmount(item.price, item.currency || 'NIO') : '—';
  };

  return <Dialog open={open} onOpenChange={(next) => { if (!next) setDestinationCustomer(null); onOpenChange(next); }}>
    <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-6xl sm:max-w-6xl overflow-y-auto p-4 sm:p-6">
      <DialogHeader>
        <DialogTitle>{destinationCustomer ? `Variantes de precio · ${destinationCustomer.name}` : 'Precios por cliente'}</DialogTitle>
        <DialogDescription>{destinationCustomer
          ? 'Configura para este cliente los productos y los nombres y precios de sus variantes.'
          : 'Cada fila es un cliente y cada columna un producto, con el precio de su lista asignada.'}</DialogDescription>
      </DialogHeader>
      {!destinationCustomer && <>
        {(onCreateList || onEditList) && <div className="flex flex-wrap items-center gap-2">
          {onEditList && lists.map((list) => <Button key={list.id} type="button" variant="outline" size="sm" aria-label={`Editar lista ${list.name}`} onClick={() => onEditList(list)}>
            <Pencil className="mr-2 size-3.5" aria-hidden="true" />{list.name} ({countOf(list.id)})
          </Button>)}
          {onCreateList && <Button type="button" size="sm" onClick={onCreateList}><Plus className="mr-2 size-4" aria-hidden="true" /> Nueva lista</Button>}
        </div>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-11 pl-9" placeholder="Buscar cliente por nombre o código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </div>
          <Input className="h-11 sm:w-56" placeholder="Filtrar productos" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} />
          <Select value={listId} onValueChange={(value) => { setListId(value); setPage(1); }}>
            <SelectTrigger className="h-11 sm:w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas las listas</SelectItem>
              {lists.map((list) => <SelectItem key={list.id} value={list.id}>{list.name} ({countOf(list.id)})</SelectItem>)}
              <SelectItem value={NONE}>Sin lista asignada ({countOf(null)})</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </>}
      {featureEnabled && destinationCustomer && (
        <DestinationPriceEditor key={destinationCustomer.id + (destinationCustomer.productId || '')} customer={destinationCustomer} initialProductId={destinationCustomer.productId} products={products} items={items} onClose={() => setDestinationCustomer(null)} />
      )}
      {!destinationCustomer && <div className="max-h-[55vh] min-h-32 overflow-auto rounded-xl border">
        {query.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Cargando clientes…</p>
          : query.isError ? <p className="p-6 text-center text-sm text-destructive">No se pudieron cargar los clientes. Intenta de nuevo.</p>
          : !result?.data.length ? (
            <div className="flex min-h-32 flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-sm text-muted-foreground">
                {listId !== ALL && listId !== NONE && countOf(listId) === 0
                  ? 'Esta lista no tiene clientes asignados. Busca entre todas las listas para elegir un cliente.'
                  : 'No hay clientes con ese filtro.'}
              </p>
              {featureEnabled && listId !== ALL && listId !== NONE && countOf(listId) === 0 && (
                <Button type="button" variant="outline" size="sm" onClick={() => { setListId(ALL); setPage(1); }}>
                  Ver clientes de todas las listas
                </Button>
              )}
            </div>
          )
          : <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-max border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                <th className="sticky left-0 bg-muted px-3 py-2 text-left font-bold">Cliente</th>
                {columns.map((product) => <th key={product.id} className="border-l px-3 py-2 text-right font-bold">{product.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {result.data.map((customer) => <tr key={customer.id} className="border-t">
                <td className="sticky left-0 max-w-[18rem] bg-background px-3 py-1.5">
                  <p className="truncate font-medium">{getCustomerDisplayName(customer)}</p>
                  {getCustomerDisplaySubtitle(customer) && <p className="truncate text-xs text-muted-foreground">{getCustomerDisplaySubtitle(customer)}</p>}
                  <p className="truncate text-xs text-muted-foreground">{customer.priceLists?.length ? customer.priceLists.map((row) => row.name).join(', ') : customer.priceList?.name || 'Sin lista asignada'}</p>
                  {featureEnabled && customer.priceList?.id && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setDestinationCustomer({ id: customer.id, name: getCustomerDisplayName(customer), priceListId: customer.priceList?.id })}>
                      Variantes de precio
                    </Button>
                  )}
                </td>
                {columns.map((product) => {
                  const hasVariants = customer.tariffProductIds?.includes(product.id) || Boolean(product.variants?.length);
                  return <td key={product.id} className="whitespace-nowrap border-l px-3 py-1.5 text-right tabular-nums">
                    <span className="inline-flex items-center gap-2">
                      {priceOf(customer.priceList?.id, product.id)}
                      {featureEnabled && customer.priceList?.id && hasVariants && (
                        <Button type="button" size="icon" variant="ghost" className="size-7"
                          title="Abrir variantes de precio" aria-label={'Variantes de precio de ' + product.name + ' para ' + getCustomerDisplayName(customer)}
                          onClick={() => setDestinationCustomer({ id: customer.id, name: getCustomerDisplayName(customer), priceListId: customer.priceList?.id, productId: product.id })}>
                          <Tags className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                    </span>
                  </td>;
                })}
              </tr>)}
            </tbody>
          </Table>}
      </div>}
      {!destinationCustomer && <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{formatQuantityNumber(result?.total ?? 0)} clientes{matching.length > columns.length ? ` · ${formatQuantityNumber(columns.length)} de ${formatQuantityNumber(matching.length)} productos (use el filtro)` : ''}</span>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
          <span>Página {page} de {totalPages}</span>
          <Button type="button" variant="outline" size="icon" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
        </div>
      </div>}
    </DialogContent>
  </Dialog>;
}


function DestinationPriceEditor({ customer, products, items, initialProductId = '', onClose }: {
  customer: { id: string; name: string; priceListId?: string };
  initialProductId?: string;
  products: PriceListMatrixProduct[];
  items: PriceListItem[];
  onClose: () => void;
}) {
  const [productId, setProductId] = useState(initialProductId);
  const product = products.find((row) => row.id === productId);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Combobox ariaLabel="Producto" className="h-10 min-w-0 flex-1 text-sm" value={productId}
          placeholder="Seleccionar producto" searchPlaceholder="Buscar por nombre o código"
          options={products.map((row) => ({ label: row.name, value: row.id, description: row.code }))}
          onChange={setProductId} />
        <Button type="button" variant="ghost" onClick={onClose}>Volver a clientes</Button>
      </div>
      {product && <PriceVariantEditor key={product.id} customerId={customer.id} product={product} priceListId={customer.priceListId} items={items} />}
    </div>
  );
}
