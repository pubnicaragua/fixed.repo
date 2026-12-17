import { Plus, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import type { SupplierOrderOption } from '../../services/flota.service';

export interface SupplierOrderRow { supplierOrderNumber: string; remisionNumber: string; quantity: string }

interface Props {
  /** Galones del primer pedido (el de los campos de arriba); solo se piden cuando hay más de uno. */
  mainQuantity: string;
  rows: SupplierOrderRow[];
  options: SupplierOrderOption[] | undefined;
  disabled?: boolean;
  idPrefix: string;
  onChange: (change: { supplierOrderQuantity?: string; extraOrders?: SupplierOrderRow[] }) => void;
}

const amount = (value: string) => Number(value) || 0;

/** Pedidos adicionales del proveedor para una sola venta: cada uno con su remisión y los galones que aporta. */
export function ExtraSupplierOrders({ mainQuantity, rows, options, disabled, idPrefix, onChange }: Props) {
  const total = rows.reduce((sum, row) => sum + amount(row.quantity), amount(mainQuantity));
  const update = (index: number, change: Partial<SupplierOrderRow>) => onChange({ extraOrders: rows.map((row, i) => (i === index ? { ...row, ...change } : row)) });
  const hint = (code: string) => {
    if (!code.trim() || !options) return null;
    const linked = options.find((option) => option.code.trim().toLowerCase() === code.trim().toLowerCase());
    return <p role={linked ? undefined : 'alert'} className={linked ? 'mt-1 text-[10px] text-emerald-600' : 'mt-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1 text-[12px] font-semibold text-destructive'}>{linked ? `Vinculado a ${linked.purchaseOrderNumber} · ${linked.supplierName || 'Sin proveedor'}` : 'Este pedido no existe en Compras. Revisa el código: sin él esta venta no tendrá su compra ni su ganancia por galón en el reporte.'}</p>;
  };

  return (
    <div className="space-y-2 rounded-xl border border-dashed border-border p-3" data-testid="extra-supplier-orders">
      {rows.length > 0 && (
        <label className="block max-w-xs text-[11px] font-semibold" htmlFor={`${idPrefix}-main-quantity`}>
          Galones del primer pedido
          <Input id={`${idPrefix}-main-quantity`} type="number" min="0" step="any" inputMode="decimal" showStepper disabled={disabled} value={mainQuantity} onChange={(event) => onChange({ supplierOrderQuantity: event.target.value })} className="mt-1 h-9 pr-9" />
        </label>
      )}
      {rows.map((row, index) => (
        <div key={index} className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <div>
            <Input aria-label={`Pedido del proveedor ${index + 2}`} placeholder="Pedido del proveedor Nº" disabled={disabled} maxLength={40} value={row.supplierOrderNumber} onChange={(event) => update(index, { supplierOrderNumber: event.target.value })} list={`${idPrefix}-pedidos-lista`} className="h-9" />
            {hint(row.supplierOrderNumber)}
          </div>
          <Input aria-label={`Remisión del pedido ${index + 2}`} placeholder="Remisión Nº" disabled={disabled} maxLength={40} value={row.remisionNumber} onChange={(event) => update(index, { remisionNumber: event.target.value })} className="h-9" />
          <Input aria-label={`Galones del pedido ${index + 2}`} placeholder="Galones" type="number" min="0" step="any" inputMode="decimal" showStepper disabled={disabled} value={row.quantity} onChange={(event) => update(index, { quantity: event.target.value })} className="h-9 pr-9" />
          <Button type="button" variant="ghost" size="icon" disabled={disabled} aria-label={`Quitar pedido ${index + 2}`} onClick={() => onChange({ extraOrders: rows.filter((_, i) => i !== index) })}><X className="size-4" aria-hidden="true" /></Button>
        </div>
      ))}
      <datalist id={`${idPrefix}-pedidos-lista`}>{(options || []).map((option) => <option key={option.id} value={option.code}>{`${option.purchaseOrderNumber} · ${option.supplierName || 'Sin proveedor'}`}</option>)}</datalist>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" disabled={disabled || rows.length >= 20} onClick={() => onChange({ extraOrders: [...rows, { supplierOrderNumber: '', remisionNumber: '', quantity: '' }] })}>
          <Plus className="size-4" aria-hidden="true" /> Agregar otro pedido
        </Button>
        {rows.length > 0 && <p className="text-xs font-bold" role="status">Total de los pedidos: {total.toLocaleString('es-NI')} galones. Cada pedido necesita número y galones.</p>}
      </div>
    </div>
  );
}
