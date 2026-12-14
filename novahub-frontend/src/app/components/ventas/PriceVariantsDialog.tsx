import { useState } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Combobox } from '../ui/Combobox';
import { Button } from '../ui/button';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { priceListCustomersService, type PriceList, type PriceListItem, type PriceListMatrixProduct } from '../../services/price-lists.service';
import { getCustomerDisplayName } from '../../utils/customer-display';
import { PriceVariantEditor } from './PriceVariantEditor';

interface Props {
  list: PriceList;
  product: PriceListMatrixProduct;
  items: PriceListItem[];
  onClose: () => void;
}

const plain = (text: string) => text.trim().normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Abre directo las variantes del producto para el cliente de la lista que se tocó. */
export function PriceVariantsDialog({ list, product, items, onClose }: Props) {
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const debounced = useDebouncedValue(search, 300);
  const query = useTenantQuery(
    ['sales', 'price-lists', 'customers', debounced, list.id, 1],
    (signal) => priceListCustomersService.search({ search: debounced, priceListId: list.id, page: 1, pageSize: 50 }, signal),
    { placeholderData: keepPreviousData },
  );

  const customers = (query.data?.data || []).map((row) => ({ id: row.id, name: getCustomerDisplayName(row), code: row.code }));
  const total = query.data?.counts.find((row) => row.priceListId === list.id)?.count ?? 0;
  // Solo se preselecciona cuando no hay duda: un único cliente, o uno llamado igual que la lista.
  const obvious = total === 1 ? customers[0] : customers.find((row) => plain(row.name) === plain(list.name));
  const customer = chosen || obvious || null;
  const options = customers.map((row) => ({ value: row.id, label: row.name, description: row.code }));
  if (customer && !options.some((option) => option.value === customer.id)) options.unshift({ value: customer.id, label: customer.name, description: '' });

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto p-4 sm:max-w-xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="break-words pr-6">{product.name}</DialogTitle>
          <DialogDescription className="break-words">
            {customer && total === 1 ? `Variantes de precio para ${customer.name}` : `Variantes de precio · lista ${list.name}`}
          </DialogDescription>
        </DialogHeader>

        {query.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Cargando cliente…</p>}
        {query.isError && (
          <div role="alert" className="flex items-center justify-between gap-2 text-sm text-destructive">
            No se pudo cargar el cliente.
            <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Reintentar</Button>
          </div>
        )}
        {query.data && total === 0 && <p className="rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">Ningún cliente tiene asignada la lista «{list.name}». Asígnela desde Clientes para crear variantes.</p>}

        {total > 1 && (
          <Combobox ariaLabel="Cliente" className="h-10 w-full text-sm" value={customer?.id || ''}
            placeholder={`Elija el cliente (${total} usan esta lista)`} searchPlaceholder="Buscar por nombre o código"
            options={options} onSearchChange={setSearch}
            onChange={(id) => { const next = customers.find((row) => row.id === id); if (next) setChosen(next); }} />
        )}

        {customer && <PriceVariantEditor key={customer.id + product.id} customerId={customer.id} product={product} priceListId={list.id} items={items} />}
      </DialogContent>
    </Dialog>
  );
}
