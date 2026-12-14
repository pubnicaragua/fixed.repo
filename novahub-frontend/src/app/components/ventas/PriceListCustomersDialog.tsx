import { Table } from "@/app/components/ui/table";
import { useState } from 'react';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useAuth } from '../../contexts/AuthContext';
import { keepPreviousData, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Search, Tags } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Combobox } from '../ui/Combobox';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { priceListCustomersService, priceListsService, type PriceList, type PriceListItem, type PriceListMatrixProduct } from '../../services/price-lists.service';
import { formatCurrencyAmount, formatQuantityNumber } from '../../utils/currency';
import { getCustomerDisplayName, getCustomerDisplaySubtitle } from '../../utils/customer-display';

const ALL = 'all';
const NONE = 'none';
const PAGE_SIZE = 50;
const MAX_COLUMNS = 8;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lists: PriceList[];
  initialListId?: string;
  initialProductId?: string;
  products: PriceListMatrixProduct[];
  items: PriceListItem[];
}

/** Precios de cada cliente en una sola tabla (cliente × producto), según la lista que tiene asignada. */
export function PriceListCustomersDialog({ open, onOpenChange, lists, initialListId, initialProductId, products, items }: Props) {
  const featureEnabled = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');
  const [destinationCustomer, setDestinationCustomer] = useState<{ id: string; name: string; productId?: string } | null>(null);
  const [search, setSearch] = useState('');
  const [listId, setListId] = useState(initialListId || ALL);
  const [page, setPage] = useState(1);
  const [productSearch, setProductSearch] = useState(() => products.find((product) => product.id === initialProductId)?.code || '');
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
        <DestinationPriceEditor key={destinationCustomer.id + (destinationCustomer.productId || '')} customer={destinationCustomer} initialProductId={destinationCustomer.productId} products={products} onClose={() => setDestinationCustomer(null)} />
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
                  <p className="truncate text-xs text-muted-foreground">{customer.priceList ? customer.priceList.name : 'Sin lista asignada'}</p>
                  {featureEnabled && customer.priceList?.id && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setDestinationCustomer({ id: customer.id, name: getCustomerDisplayName(customer), productId: initialProductId })}>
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
                          onClick={() => setDestinationCustomer({ id: customer.id, name: getCustomerDisplayName(customer), productId: product.id })}>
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


function DestinationPriceEditor({ customer, products, initialProductId = '', onClose }: {
  customer: { id: string; name: string };
  initialProductId?: string;
  products: PriceListMatrixProduct[];
  onClose: () => void;
}) {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const [productId, setProductId] = useState(initialProductId);
  const [variantId, setVariantId] = useState('');
  const [destination, setDestination] = useState('');
  const [editingId, setEditingId] = useState<string>();
  const [price, setPrice] = useState('');
  const product = products.find((row) => row.id === productId);
  const variants = product?.variants || [];
  const selection = { customerId: customer.id, productId, variantId: variantId || undefined };
  const query = useTenantQuery(
    ['sales', 'price-lists', 'destination-editor', customer.id, productId, variantId],
    (signal) => priceListsService.getDestinationPrices(selection, signal),
    { enabled: Boolean(productId) && (!variants.length || Boolean(variantId)) },
  );
  const save = useMutation({
    mutationFn: () => priceListsService.saveDestinationPrice({ ...selection, id: editingId, destination, price: Number(price) }),
    onSuccess: () => {
      setEditingId(undefined);
      setDestination('');
      setPrice('');
      void query.refetch();
      void queryClient.invalidateQueries({ queryKey: ['sales', 'price-lists', 'matrix', user?.tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['tenant-module', user?.tenantId, 'sales', 'price-lists', 'customers'] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'price-lists', 'destinations', user?.tenantId, customer.id] });
    },
  });
  return (
    <section aria-label="Variantes de precio" className="grid gap-3 rounded-xl border p-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="min-w-0 text-sm font-semibold">Productos y tarifas del cliente</h3>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>Volver a clientes</Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Combobox ariaLabel="Producto" className="min-w-0 w-full" value={productId}
          placeholder="Seleccionar producto" searchPlaceholder="Buscar por nombre o código"
          options={products.map((row) => ({ label: row.name, value: row.id, description: row.code }))}
          disabled={save.isPending}
          onChange={(value) => { setProductId(value); setVariantId(''); setEditingId(undefined); setDestination(''); setPrice(''); save.reset(); }} />
        {!!variants.length && (
          <select aria-label="Variante del producto" className="min-w-0 rounded-md border bg-background px-2 py-2 text-sm" value={variantId}
            disabled={save.isPending}
            onChange={(event) => { setVariantId(event.target.value); setEditingId(undefined); setDestination(''); setPrice(''); save.reset(); }}>
            <option value="">Seleccionar variante del producto</option>
            {variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.name || variant.sku || variant.id}</option>)}
          </select>
        )}
      </div>
      {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Cargando tarifas…</p>}
      {query.isError && <p role="alert" className="text-sm text-destructive">No se pudieron cargar las tarifas.</p>}
      {query.data?.priceListId && (
        <>
          <ul className="grid max-h-32 gap-1 overflow-auto text-sm">
            {query.data.prices.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{row.destination} · {formatCurrencyAmount(Number(row.price), row.currency)}</span>
              {canPerform('SALES_PRICE_LISTS', 'edit') && <Button type="button" size="sm" variant="ghost" disabled={save.isPending}
                onClick={() => { setEditingId(row.id); setDestination(row.destination); setPrice(String(row.price)); save.reset(); }}>Editar tarifa</Button>}
            </li>)}
          </ul>
          {canPerform('SALES_PRICE_LISTS', 'edit') && (
            <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (destination.trim() && Number(price) > 0 && !save.isPending) save.mutate(); }}>
              <Input aria-label="Nombre de la variante de precio" placeholder="Nombre de la variante" value={destination} maxLength={120} required disabled={save.isPending}
                className="min-w-32 flex-1" onChange={(event) => setDestination(event.target.value)} />
              <Input aria-label={'Importe en ' + query.data.currency} placeholder={query.data.currency} value={price} type="number" min="0.01" step="0.01" required
                className="w-32" disabled={save.isPending} onChange={(event) => setPrice(event.target.value)} />
              <Button type="submit" disabled={save.isPending || !destination.trim() || !(Number(price) > 0)}>{editingId ? 'Guardar cambios' : 'Agregar tarifa'}</Button>
              {editingId && <Button type="button" variant="outline" disabled={save.isPending}
                onClick={() => { setEditingId(undefined); setDestination(''); setPrice(''); save.reset(); }}>Cancelar edición</Button>}
            </form>
          )}
        </>
      )}
      {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message || 'No se pudo guardar la tarifa.'}</p>}
      {save.isSuccess && <p role="status" className="text-sm text-muted-foreground">Tarifa guardada.</p>}
    </section>
  );
}
