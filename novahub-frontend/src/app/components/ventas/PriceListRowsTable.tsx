import { Table } from "@/app/components/ui/table";
import { useState } from 'react';
import { ChevronDown, History, Loader2, Pencil, Search, Tags } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { toast } from '@/app/services/toast';
import { priceListsService, type PriceList, type PriceListItem, type PriceListMatrixProduct } from '../../services/price-lists.service';
import { formatSalesAmount } from '../../utils/salesPriceList';

interface Props {
  lists: PriceList[];
  products: PriceListMatrixProduct[];
  items: PriceListItem[];
  canEdit: boolean;
  baseCurrency: string;
  onSaved: () => Promise<unknown>;
  onHistory: (list: PriceList) => void;
  tariffProducts?: Array<{ priceListId: string; productId: string }>;
  onVariants?: (listId: string, productId: string) => void;
  /** Editar el nombre de la lista y sus clientes. */
  onEdit?: (list: PriceList) => void;
  /** Muestra el botón de variantes en todos los productos, no solo en los que ya tienen. */
  variantsForAll?: boolean;
}

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const symbol = (currency: string) => (currency === 'USD' ? '$' : 'C$');

/** Una fila por lista (cliente) y una columna por producto. El precio se edita tocando la celda. */
export function PriceListRowsTable({ lists, products, items, canEdit, baseCurrency, onSaved, onHistory, tariffProducts = [], onVariants, onEdit, variantsForAll }: Props) {
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<{ listId: string; productId: string; value: string } | null>(null);
  const [saving, setSaving] = useState('');
  const [productIds, setProductIds] = useState<string[]>([]);

  // El precio del producto (sin variante) es el de la fila.
  const prices = new Map(items.filter((item) => !item.variantId).map((item) => [`${item.priceListId}:${item.productId}`, item]));
  const variantPrices = new Set(items.filter((item) => item.variantId).map((item) => item.priceListId + ":" + item.productId));
  for (const tariff of tariffProducts) variantPrices.add(tariff.priceListId + ":" + tariff.productId);
  const sorted = [...products].sort((a, b) => String(a.code).localeCompare(String(b.code), 'es', { numeric: true }));
  const term = plain(search.trim());
  // Con productos elegidos se muestran sus columnas y las listas que les tienen precio.
  const chosen = sorted.filter((product) => productIds.includes(product.id));
  const columns = chosen.length ? chosen : sorted;
  const rows = lists.filter((list) => (!term || plain(list.name).includes(term))
    && (!chosen.length || chosen.some((product) => prices.has(list.id + ':' + product.id) || variantPrices.has(list.id + ':' + product.id))));

  const save = async () => {
    if (!editing || saving) return;
    const { listId, productId } = editing;
    const key = `${listId}:${productId}`;
    const current = prices.get(key);
    const text = editing.value.trim().replace(',', '.');
    const price = Number(text);
    if (!text || (current && price === Number(current.price))) { setEditing(null); return; }
    if (!Number.isFinite(price) || price < 0) { toast.error('Escriba un precio válido.'); return; }
    setSaving(key);
    try {
      await priceListsService.updateItem(listId, productId, {
        price, currency: current?.currency || baseCurrency, exchangeRate: Number(current?.exchangeRate) || 1, variantId: null, pricingMode: 'FIXED', marginPercent: null,
      });
      await onSaved();
      setEditing(null);
      toast.success('Precio guardado');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo guardar el precio');
    } finally {
      setSaving('');
    }
  };

  return <div className="space-y-3">
    <div className="flex flex-col gap-2 sm:flex-row">
      <div className="relative w-full sm:w-96">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="h-11 pl-9" placeholder="Buscar lista de precios por nombre" aria-label="Buscar lista de precios por nombre" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" className="h-11 w-full justify-between sm:w-72">
            <span className="truncate">{!chosen.length ? 'Todos los productos' : chosen.length === 1 ? chosen[0].name : `${chosen.length} productos`}</span>
            <ChevronDown className="ml-2 size-4 shrink-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-72 w-72 overflow-y-auto">
          <DropdownMenuCheckboxItem checked={!chosen.length} onCheckedChange={() => setProductIds([])}>Todos los productos</DropdownMenuCheckboxItem>
          {sorted.map((product) => <DropdownMenuCheckboxItem key={product.id} checked={productIds.includes(product.id)}
            // El menú queda abierto para marcar varios.
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) => setProductIds((ids) => checked ? [...ids, product.id] : ids.filter((id) => id !== product.id))}>
            {product.name}
          </DropdownMenuCheckboxItem>)}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
    <p className="text-sm text-foreground">{rows.length} de {lists.length} listas.{canEdit ? ' Toque un precio para cambiarlo; se guarda con Enter o al salir de la casilla. Escape cancela.' : ''}</p>
    <div className="max-h-[70vh] min-w-0 max-w-full overflow-auto rounded-xl border bg-card focus-visible:outline-primary" tabIndex={0} role="region" aria-label="Precios por cliente y producto">
      <Table bare responsiveCards={false} copyableCells={false} className="w-max min-w-full border-collapse text-sm text-foreground">
        <thead className="sticky top-0 z-20 bg-muted">
          <tr>
            <th className="sticky left-0 z-10 w-32 min-w-32 border-b border-r bg-muted px-3 py-2 text-left font-bold sm:w-[22rem] sm:min-w-[14rem]">Lista de precios</th>
            {columns.map((product) => <th key={product.id} className="w-40 min-w-36 border-b border-r px-3 py-2 text-right font-bold">{product.name}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((list) => <tr key={list.id} className="border-b hover:bg-muted/40">
            <th scope="row" className="sticky left-0 w-32 min-w-32 max-w-32 border-r bg-card px-3 py-1 text-left font-medium sm:w-[22rem] sm:min-w-[14rem] sm:max-w-[22rem]">
              <span className="flex items-center justify-between gap-2">
                <span className="truncate" title={list.name}>{list.name}</span>
                <span className="flex shrink-0 items-center">
                {onEdit && <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Editar ${list.name}`} title="Editar nombre y clientes" onClick={() => onEdit(list)}><Pencil className="size-3.5" /></Button>}
                <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`Ver historial de ${list.name}`} title="Ver historial" onClick={() => onHistory(list)}><History className="size-3.5" /></Button>
                </span>
              </span>
            </th>
            {columns.map((product) => {
              const key = `${list.id}:${product.id}`;
              const item = prices.get(key);
              const shown = item ? `${symbol(item.currency)} ${formatSalesAmount(item.price)}` : '—';
              const active = editing?.listId === list.id && editing.productId === product.id;
              return <td key={product.id} className="border-r px-1 py-0.5 text-right tabular-nums">
                <div className="flex items-center justify-end">
                {active ? <span className="flex items-center justify-end gap-1">
                  {saving === key && <Loader2 className="size-4 animate-spin" />}
                  <Input autoFocus data-price-cell inputMode="decimal" className="h-8 w-28 text-right" aria-label={`Precio de ${product.name} para ${list.name}`} value={editing.value} disabled={saving === key}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => setEditing({ ...editing, value: event.target.value })}
                    onKeyDown={(event) => { if (event.key === 'Enter') void save(); if (event.key === 'Escape') setEditing(null); }}
                    onBlur={() => void save()} currencyPrecision />
                </span> : canEdit
                  ? <button type="button" className="w-full rounded-md px-2 py-1.5 text-right hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Cambiar precio de ${product.name} para ${list.name}: ${shown}`}
                    onClick={() => { if (!saving) setEditing({ listId: list.id, productId: product.id, value: item ? String(Number(item.price)) : '' }); }}>{shown}</button>
                  : <span className="block px-2 py-1.5">{shown}</span>}
                {onVariants && !active && (variantsForAll || product.variants?.length || variantPrices.has(key)) ? (
                  <Button type="button" size="icon" variant="ghost" className="size-7 shrink-0"
                    title="Abrir variantes de precio" aria-label={'Variantes de precio de ' + product.name + ' para ' + list.name}
                    onClick={() => onVariants(list.id, product.id)}><Tags className="size-4" aria-hidden="true" /></Button>
                ) : null}
                </div>
              </td>;
            })}
          </tr>)}
          {!rows.length && <tr><td colSpan={columns.length + 1} className="p-6 text-center">No hay listas que coincidan.</td></tr>}
        </tbody>
      </Table>
    </div>
  </div>;
}
