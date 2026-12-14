import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { useAuth } from '../../contexts/AuthContext';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { priceListsService, type PriceListItem, type PriceListMatrixProduct } from '../../services/price-lists.service';
import { formatCurrencyAmount } from '../../utils/currency';

interface Props {
  customerId: string;
  product: PriceListMatrixProduct;
  /** Lista del cliente, para mostrar su precio habitual como referencia. */
  priceListId?: string;
  items: PriceListItem[];
}

interface Draft { id?: string; name: string; price: string }

const EMPTY: Draft = { name: '', price: '' };

/** Variantes de precio de un producto para un cliente. */
export function PriceVariantEditor({ customerId, product, priceListId, items }: Props) {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const canEdit = canPerform('SALES_PRICE_LISTS', 'edit');
  const variants = product.variants || [];
  const [chosenVariantId, setChosenVariantId] = useState('');
  // Con una sola variante no hay nada que elegir: es la misma que usa la línea de venta.
  const variantId = chosenVariantId || variants[0]?.id || '';
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [added, setAdded] = useState<Draft>(EMPTY);
  // Cambiar la clave vacía el campo de precio aunque conserve el foco al guardar con Enter.
  const [addedCount, setAddedCount] = useState(0);

  const selection = { customerId, productId: product.id, variantId: variantId || undefined };
  const query = useTenantQuery(
    ['sales', 'price-lists', 'destination-editor', customerId, product.id, variantId],
    (signal) => priceListsService.getDestinationPrices(selection, signal),
  );

  const save = useMutation({
    mutationFn: (value: Draft) => priceListsService.saveDestinationPrice({
      ...selection, id: value.id, destination: value.name.trim(), price: Number(value.price),
    }),
    onSuccess: (_result, value) => {
      if (value.id) setDraft(EMPTY);
      else { setAdded(EMPTY); setAddedCount((count) => count + 1); }
      void query.refetch();
      void queryClient.invalidateQueries({ queryKey: ['sales', 'price-lists', 'matrix', user?.tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['tenant-module', user?.tenantId, 'sales', 'price-lists', 'customers'] });
      void queryClient.invalidateQueries({ queryKey: ['sales', 'price-lists', 'destinations', user?.tenantId, customerId] });
    },
  });

  const valid = (value: Draft) => Boolean(value.name.trim()) && Number(value.price) > 0;
  const submit = (event: FormEvent, value: Draft) => {
    event.preventDefault();
    if (valid(value) && !save.isPending) save.mutate(value);
  };

  const listItem = items.find((item) => item.priceListId === priceListId && item.productId === product.id && item.variantId === variantId)
    || items.find((item) => item.priceListId === priceListId && item.productId === product.id && !item.variantId);
  const currency = query.data?.currency || 'NIO';
  const prices = query.data?.prices || [];

  const fields = (value: Draft, change: (next: Draft) => void, focus?: boolean) => <>
    <Input aria-label="Nombre de la variante de precio" placeholder="Nombre, p. ej. Entrega en finca" value={value.name} maxLength={120}
      autoFocus={focus} disabled={save.isPending} className="h-10 min-w-0 flex-1 basis-40"
      onChange={(event) => change({ ...value, name: event.target.value })} />
    <div className="relative w-36 shrink-0">
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{currency === 'USD' ? '$' : 'C$'}</span>
      <Input aria-label={'Precio en ' + currency} placeholder="0.00" type="number" inputMode="decimal" min="0.01" step="0.01" value={value.price}
        disabled={save.isPending} className="h-10 pl-10 text-right tabular-nums"
        onChange={(event) => change({ ...value, price: event.target.value })} />
    </div>
  </>;

  return (
    <section aria-label="Variantes de precio" className="min-w-0 space-y-3">
      {variants.length > 1 && (
        <div role="group" aria-label="Variante del producto" className="flex flex-wrap gap-2">
          {variants.map((variant) => (
            <Button key={variant.id} type="button" size="sm" aria-pressed={variant.id === variantId}
              variant={variant.id === variantId ? 'default' : 'outline'} disabled={save.isPending}
              onClick={() => { setChosenVariantId(variant.id); setDraft(EMPTY); setAdded(EMPTY); save.reset(); }}>
              {variant.name || variant.sku || 'Variante'}
            </Button>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3">
        <span className="text-sm">Precio habitual de la lista</span>
        <span className="text-base font-bold tabular-nums">{listItem ? formatCurrencyAmount(Number(listItem.price), listItem.currency || currency) : 'Sin precio'}</span>
      </div>

      {query.isLoading && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Cargando variantes…</p>}
      {query.isError && (
        <div role="alert" className="flex items-center justify-between gap-2 text-sm text-destructive">
          No se pudieron cargar las variantes.
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Reintentar</Button>
        </div>
      )}
      {query.data && !query.data.priceListId && <p className="text-sm text-muted-foreground">Asigne una lista de precios activa a este cliente para crear variantes.</p>}

      {query.data?.priceListId && (
        <>
          {prices.length ? (
            <ul className="divide-y rounded-lg border">
              {prices.map((row) => (
                <li key={row.id} className="px-3 py-2">
                  {draft.id === row.id ? (
                    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => submit(event, draft)}>
                      {fields(draft, setDraft, true)}
                      <div className="flex w-full justify-end gap-2">
                        <Button type="button" size="sm" variant="ghost" disabled={save.isPending} onClick={() => { setDraft(EMPTY); save.reset(); }}>Cancelar</Button>
                        <Button type="submit" size="sm" disabled={save.isPending || !valid(draft)}>Guardar</Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 break-words text-sm font-medium">{row.destination}</span>
                      <span className="shrink-0 text-sm font-bold tabular-nums">{formatCurrencyAmount(Number(row.price), row.currency)}</span>
                      {canEdit && (
                        <Button type="button" size="icon" variant="ghost" className="size-8 shrink-0" title="Editar variante"
                          aria-label={'Editar variante ' + row.destination} disabled={save.isPending}
                          onClick={() => { setDraft({ id: row.id, name: row.destination, price: String(row.price) }); save.reset(); }}>
                          <Pencil className="size-4" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">Todavía no hay variantes para este producto.</p>
          )}

          {canEdit && (
            <form key={addedCount} className="flex flex-wrap items-center gap-2 border-t pt-3" onSubmit={(event) => submit(event, added)}>
              <p className="w-full text-sm font-semibold">Nueva variante</p>
              {fields(added, setAdded, addedCount > 0)}
              <Button type="submit" className="h-10" disabled={save.isPending || !valid(added)}>
                {save.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}Agregar
              </Button>
            </form>
          )}
        </>
      )}

      {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message || 'No se pudo guardar la variante.'}</p>}
      {save.isSuccess && <p role="status" className="text-sm text-muted-foreground">Variante guardada.</p>}
    </section>
  );
}
