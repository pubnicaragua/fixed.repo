import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { flotaService } from '../../services/flota.service';
import { referenceMatches, type SaleLine } from './supplierReference';

const formatDate = (value: string | null) => (value ? value.slice(0, 10).split('-').reverse().join('/') : 'sin fecha');

/** Dice si el pedido escrito trae el mismo producto que la venta; si no, muestra la compra para poder corregirlo. */
export function SupplierReferenceCheck({ code, lines }: { code: string; lines: SaleLine[] }) {
  const reference = useTenantQuery(['fleet', 'supplier-orders', 'reference', code], (signal) => flotaService.supplierOrderReference(code, signal), { enabled: Boolean(code), retry: false });
  const data = reference.data;
  if (!data?.purchases.length || !lines.length) return null;

  if (referenceMatches(data, lines)) {
    return (
      <p className="flex items-start gap-2 text-[12px] text-emerald-600 dark:text-emerald-400" role="status">
        <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">Pedido {data.code}: el producto coincide con la compra {data.purchases.map((purchase) => purchase.number).join(', ')}.</span>
      </p>
    );
  }

  return (
    <div className="min-w-0 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-[12px]" role="alert">
      <p className="flex items-start gap-2 font-semibold text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 break-words">Pedido {data.code}: el producto de la venta no coincide con la compra. No se podrá emitir la orden.</span>
      </p>
      {data.purchases.map((purchase) => (
        <div key={purchase.number} className="mt-2 space-y-1 break-words text-foreground">
          <p><span className="font-semibold">{purchase.number}</span> · {formatDate(purchase.date)} · {purchase.supplierName || 'Sin proveedor'}</p>
          <ul className="list-disc pl-5">
            {purchase.items.map((item, index) => <li key={`${item.productId}-${index}`}>{item.name}: {item.quantity.toLocaleString('en-US')}</li>)}
          </ul>
        </div>
      ))}
      <p className="mt-2 break-words text-muted-foreground">
        {data.remisionNumbers.length ? `Remisión: ${data.remisionNumbers.join(', ')}` : 'Sin remisiones registradas en ventas.'}
      </p>
    </div>
  );
}
