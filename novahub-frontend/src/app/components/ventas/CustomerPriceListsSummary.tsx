import { useTenantQuery } from '../../hooks/useTenantQuery';
import { customerPriceListsService } from '../../services/price-lists.service';

/** Cuántas listas de precios tiene vinculadas un cliente y cuáles son. */
export function CustomerPriceListsSummary({ customerId, fallback }: { customerId: string; fallback?: string | null }) {
  const query = useTenantQuery(
    ['sales', 'price-lists', 'customer-lists', customerId],
    (signal) => customerPriceListsService.get(customerId, signal),
    { enabled: Boolean(customerId) },
  );
  // Sin permiso o sin conexión se muestra al menos la lista asignada que ya trae el cliente.
  if (!query.data) return <span>{query.isLoading ? 'Cargando…' : fallback || 'Sin lista asignada'}</span>;
  const count = query.data.length;
  return <span className="block">
    <span className="block">{count === 1 ? '1 lista vinculada' : `${count} listas vinculadas`}</span>
    {query.data.map((list) => <span key={list.id} className="block text-xs text-muted-foreground">
      {list.name} · {list.assigned ? 'asignada' : 'con precios propios'}
    </span>)}
  </span>;
}
