import { useState } from 'react';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Loader2, Search } from 'lucide-react';
import { toast } from 'sonner';
import { SalesViewTutorial } from './SalesViewTutorial';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Checkbox } from '../ui/checkbox';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { priceListCustomersService, priceListsService, type PriceList, type PriceListCustomerRow } from '../../services/price-lists.service';
import { formatQuantityNumber } from '../../utils/currency';
import { getCustomerDisplayName, getCustomerDisplaySubtitle } from '../../utils/customer-display';

const PAGE_SIZE = 50;

interface Props {
  /** Lista a editar; sin ella se crea una nueva. */
  list?: PriceList;
  lists: PriceList[];
  canAssign: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<unknown>;
}

/**
 * Crear o editar una lista: nombre y clientes que la usan.
 * Solo se envían los clientes que se marcan o desmarcan; el resto conserva su lista y los precios no se tocan.
 */
export function PriceListFormDialog({ list, lists, canAssign, onClose, onSaved }: Props) {
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(list);
  const [name, setName] = useState(list?.name || '');
  const [search, setSearch] = useState('');
  const [onlyAssigned, setOnlyAssigned] = useState(false);
  const [page, setPage] = useState(1);
  const [changes, setChanges] = useState<Map<string, { checked: boolean; from: string | null }>>(new Map());
  const [saving, setSaving] = useState(false);
  const debounced = useDebouncedValue(search, 300);
  const listFilter = onlyAssigned && current ? current.id : '';

  const query = useTenantQuery(
    ['sales', 'price-lists', 'customers', 'assign', debounced, listFilter, page],
    (signal) => priceListCustomersService.search({ search: debounced, priceListId: listFilter, page, pageSize: PAGE_SIZE }, signal),
    { enabled: canAssign, placeholderData: keepPreviousData },
  );
  const result = query.data;
  const totalPages = Math.max(1, Math.ceil((result?.total || 0) / PAGE_SIZE));
  const assignedCount = current ? result?.counts.find((row) => row.priceListId === current.id)?.count ?? 0 : 0;

  const pending = [...changes.values()];
  const added = pending.filter((change) => change.checked).length;
  const removed = pending.length - added;
  const moved = pending.filter((change) => change.checked && change.from).length;

  const toggle = (customer: PriceListCustomerRow, checked: boolean) => {
    const assigned = Boolean(current) && customer.priceListId === current?.id;
    setChanges((previous) => {
      const next = new Map(previous);
      if (checked === assigned) next.delete(customer.id);
      else next.set(customer.id, { checked, from: customer.priceListId });
      return next;
    });
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    const normalized = trimmed.toLocaleLowerCase('es');
    if (lists.some((row) => row.id !== current?.id && row.name.trim().toLocaleLowerCase('es') === normalized)) {
      toast.error('Ya existe una lista de precios con ese nombre en esta sucursal.');
      return;
    }
    setSaving(true);
    try {
      let target = current;
      if (!target) {
        target = await priceListsService.create({ name: trimmed });
        // Si falla la asignación, el diálogo queda editando la lista ya creada.
        setCurrent(target);
      } else if (trimmed !== target.name) {
        target = await priceListsService.update(target.id, { name: trimmed });
        setCurrent(target);
      }
      if (changes.size) {
        const ids = (checked: boolean) => [...changes].filter(([, change]) => change.checked === checked).map(([id]) => id);
        await priceListsService.updateCustomers(target.id, { assign: ids(true), unassign: ids(false) });
      }
      toast.success(list ? 'Lista de precios actualizada' : 'Lista de precios creada');
      onClose();
    } catch (error: any) {
      toast.error(error.message || 'No se pudo guardar la lista de precios');
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['sales', 'price-lists'] });
      await onSaved();
      setSaving(false);
    }
  };

  return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
    <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] !max-w-[40rem] overflow-y-auto p-4 sm:p-6">
      <DialogHeader data-tour="sales-form-title">
        <DialogTitle>{list ? 'Editar lista de precios' : 'Nueva lista de precios'}</DialogTitle>
        <DialogDescription>El nombre debe ser único en esta sucursal. Los precios de las listas no cambian al asignar clientes.</DialogDescription>
        {!list && <SalesViewTutorial view="price-lists" context="form" />}
      </DialogHeader>
      <label className="grid gap-1 text-sm font-medium" data-tour="sales-form-data">
        Nombre
        <Input placeholder="Nombre (ej. Promocional)" value={name} onChange={(event) => setName(event.target.value)} autoFocus disabled={saving} />
      </label>
      {canAssign && <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium">Clientes con esta lista (opcional){current ? ` (${formatQuantityNumber(assignedCount)})` : ''}</p>
          {current && <Button type="button" variant="outline" size="sm" aria-pressed={onlyAssigned} onClick={() => { setOnlyAssigned((value) => !value); setPage(1); }}>
            {onlyAssigned ? 'Ver todos los clientes' : 'Ver solo los asignados'}
          </Button>}
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" aria-label="Buscar cliente" placeholder="Buscar cliente por nombre o código" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
        </div>
        <div className="max-h-[40vh] min-h-32 overflow-y-auto rounded-xl border">
          {query.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Cargando clientes…</p>
            : query.isError ? <p className="p-6 text-center text-sm text-destructive">No se pudieron cargar los clientes. Intenta de nuevo.</p>
            : !result?.data.length ? <p className="p-6 text-center text-sm text-muted-foreground">No hay clientes con ese filtro.</p>
            : result.data.map((customer) => {
              const assigned = Boolean(current) && customer.priceListId === current?.id;
              const checked = changes.get(customer.id)?.checked ?? assigned;
              const otherList = !assigned && customer.priceListId ? customer.priceList?.name || 'otra lista' : '';
              const subtitle = getCustomerDisplaySubtitle(customer);
              return <label key={customer.id} className="flex cursor-pointer items-start gap-3 border-b px-3 py-2 last:border-b-0 hover:bg-muted/50">
                <Checkbox className="mt-0.5" checked={checked} disabled={saving} onCheckedChange={(value) => toggle(customer, value === true)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{getCustomerDisplayName(customer)}</span>
                  {subtitle && <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>}
                  {otherList && <span className={`block truncate text-xs ${checked ? 'font-medium text-amber-600' : 'text-muted-foreground'}`}>
                    {checked ? `Se moverá desde ${otherList}` : `Ahora en ${otherList}`}
                  </span>}
                  {assigned && !checked && <span className="block text-xs font-medium text-amber-600">Quedará sin lista</span>}
                </span>
              </label>;
            })}
        </div>
        {totalPages > 1 && <div className="flex items-center justify-end gap-2 text-sm text-muted-foreground">
          <Button type="button" variant="outline" size="icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft className="size-4" /></Button>
          <span>Página {page} de {totalPages}</span>
          <Button type="button" variant="outline" size="icon" aria-label="Página siguiente" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}><ChevronRight className="size-4" /></Button>
        </div>}
        {changes.size > 0 && <p className="text-sm font-medium" role="status">
          Cambios sin guardar: {added} por agregar{moved ? ` (${moved} desde otra lista)` : ''}, {removed} por quitar.
        </p>}
      </div>}
      <DialogFooter data-tour="sales-form-actions">
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
        <Button type="button" onClick={() => void save()} disabled={saving || !name.trim()}>
          {saving && <Loader2 className="mr-2 size-4 animate-spin" />}{list ? 'Guardar cambios' : 'Crear lista'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
