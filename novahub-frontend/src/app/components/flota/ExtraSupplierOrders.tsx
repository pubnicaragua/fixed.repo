import { Plus, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import type { SupplierOrderOption } from '../../services/flota.service';

export type SupplierCodeStatus = 'EMPTY' | 'CHECKING' | 'MISSING' | SupplierOrderOption;

/** Aviso bajo un código de pedido: la compra a la que se vincula, o el bloqueo si no existe en Compras. */
export function SupplierCodeHint({ status }: { status: SupplierCodeStatus }) {
  if (status === 'EMPTY') return null;
  if (status === 'CHECKING') return <p className="mt-1 text-[10px] text-muted-foreground" role="status">Buscando en Compras…</p>;
  if (status === 'MISSING') {
    return <p role="alert" className="mt-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1 text-[12px] font-semibold text-destructive">Este pedido no existe en Compras. No se podrá guardar hasta corregir el código: sin esa compra la venta no tendría su costo ni su ganancia por galón.</p>;
  }
  return <p className="mt-1 text-[10px] text-emerald-600">Vinculado a {status.purchaseOrderNumber} · {status.supplierName || 'Sin proveedor'}</p>;
}

export interface SupplierOrderRow { supplierOrderNumber: string; remisionNumber: string; quantity: string }

interface Props {
  /** Galones del primer pedido (el de los campos de arriba); solo se piden cuando hay más de uno. */
  mainQuantity: string;
  rows: SupplierOrderRow[];
  options: SupplierOrderOption[] | undefined;
  /** Qué dice la búsqueda en Compras de un código: aún buscando, no existe o la compra encontrada. */
  statusOf: (code: string) => SupplierCodeStatus;
  disabled?: boolean;
  idPrefix: string;
  onChange: (change: { supplierOrderQuantity?: string; extraOrders?: SupplierOrderRow[] }) => void;
}

const amount = (value: string) => Number(value) || 0;

/** Pedidos adicionales del proveedor para una sola venta: cada uno con su remisión y los galones que aporta. */
export function ExtraSupplierOrders({ mainQuantity, rows, options, statusOf, disabled, idPrefix, onChange }: Props) {
  const total = rows.reduce((sum, row) => sum + amount(row.quantity), amount(mainQuantity));
  const update = (index: number, change: Partial<SupplierOrderRow>) => onChange({ extraOrders: rows.map((row, i) => (i === index ? { ...row, ...change } : row)) });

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
            <SupplierCodeHint status={statusOf(row.supplierOrderNumber)} />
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
