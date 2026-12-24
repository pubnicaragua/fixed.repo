import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Plus, RefreshCcw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Combobox } from '../ui/Combobox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { RequestOrderCancellationButton, useOrderCancellations } from '../ui/OrderCancellation';
import { formatDateEs } from '../../utils/dateFormat';
import { formatQuantityNumber } from '../../utils/currency';

export type PurchaseAdjustMode = 'QUANTITY' | 'PRODUCT' | 'REPLACEMENT';

interface AffectedDocument {
  type: 'OV' | 'FACV';
  id: string;
  number: string | null;
  products?: { productId: string; name: string; quantity: number }[];
}

export interface PurchaseAdjustmentContext {
  version: number;
  order: {
    id: string; number: string; date: string; currency: string; supplierId: string; supplierName: string; warehouseId: string | null;
    supplierOrderCode: string | null; supplierInvoiceNumber: string | null;
  };
  hasSupplierInvoice: boolean;
  hasPayments: boolean;
  lines: {
    id: string; productId: string | null; variantId: string | null; description: string; quantity: number; unitPrice: number;
    stockApplies: boolean; sold: number; otherPurchases: number; stock: number;
  }[];
  documents: AffectedDocument[];
  history: { id: string; number: string; type: string; reason: string; createdByName?: string | null; approvedByName?: string | null; createdAt: string; journalNumber?: string | null }[];
}

const contextPath = (orderId: string) => `/purchases/orders/${orderId}/adjustments`;
const TITLE = { QUANTITY: 'Ajustar cantidad', PRODUCT: 'Cambiar producto', REPLACEMENT: 'Reemplazar orden anulada' } as const;
const HELP = {
  QUANTITY: 'Se registra como ajuste en el kárdex y en contabilidad, con su usuario y la fecha. No puede quedar por debajo de lo ya vendido.',
  PRODUCT: 'Sale el producto anterior y entra el nuevo, como ajuste en kárdex y contabilidad. No se permite si las ventas ligadas quedan sin respaldo.',
  REPLACEMENT: 'Capture la compra correcta. Debe cubrir lo que ya está vendido; la factura y los pagos del proveedor se conservan.',
} as const;

export function AffectedDocuments({ documents }: { documents: AffectedDocument[] }) {
  if (!documents.length) return <p className="text-sm text-muted-foreground">No hay órdenes ni facturas de venta ligadas.</p>;
  return <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
    <p className="font-bold">Ventas ligadas a esta compra</p>
    <ul className="mt-1 max-h-32 space-y-0.5 overflow-auto">
      {documents.map((document) => <li key={`${document.type}-${document.id}`}>
        <strong>{document.type === 'OV' ? 'Orden de venta' : 'Factura de venta'} {document.number || 'sin número'}</strong>
        {(document.products || []).map((product) => ` · ${product.name}: ${formatQuantityNumber(product.quantity)}`)}
      </li>)}
    </ul>
  </div>;
}

export function usePurchaseAdjustmentContext(orderId: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['purchases', 'order-adjustments', user?.tenantId, orderId],
    queryFn: () => api.get<PurchaseAdjustmentContext>(contextPath(orderId!)),
    enabled: Boolean(orderId),
    staleTime: 0,
  });
}

/** Botones de la tabla para una orden aprobada: ajustar, cambiar producto y anular, o reemplazar la ya autorizada. */
export function PurchaseOrderRowActions({ orderId, orderNumber, onOpen }: {
  orderId: string; orderNumber: string; onOpen: (mode: PurchaseAdjustMode, requestId?: string) => void;
}) {
  const { canPerform } = useAuth();
  const { data } = useOrderCancellations('PURCHASE_ORDER');
  const open = data?.find((row) => row.documentId === orderId && (row.status === 'PENDING' || row.status === 'AWAITING_REPLACEMENT'));
  const canEdit = canPerform('PURCHASES_ORDERS', 'read') && canPerform('PURCHASES_ORDERS', 'edit');
  const button = 'size-8 shrink-0 rounded-lg hover:bg-primary/10 hover:text-primary';

  return <>
    {canEdit && !open && <>
      <Button type="button" title="Ajustar cantidad" aria-label={`Ajustar cantidad de la orden ${orderNumber}`} variant="ghost" size="icon" className={button} onClick={() => onOpen('QUANTITY')}><SlidersHorizontal className="size-4" /></Button>
      <Button type="button" title="Cambiar producto" aria-label={`Cambiar producto de la orden ${orderNumber}`} variant="ghost" size="icon" className={button} onClick={() => onOpen('PRODUCT')}><ArrowLeftRight className="size-4" /></Button>
    </>}
    {canEdit && open?.status === 'AWAITING_REPLACEMENT' && <Button type="button" size="sm" title="Reemplazo de la anulación" aria-label={`Reemplazar la orden ${orderNumber}`} className="h-8 shrink-0 gap-1 rounded-lg px-2 text-xs" onClick={() => onOpen('REPLACEMENT', open.id)}><RefreshCcw className="size-3.5" />Reemplazar</Button>}
    {open?.status !== 'AWAITING_REPLACEMENT' && <RequestOrderCancellationButton iconOnly documentType="PURCHASE_ORDER" documentId={orderId} documentNumber={orderNumber} />}
  </>;
}

interface Row { key: string; id?: string; productId: string; variantId: string; quantity: string; unitPrice: string }

export function PurchaseOrderAdjustDialog({ orderId, mode, requestId, products, suppliers, warehouses, onClose, onDone }: {
  orderId: string;
  mode: PurchaseAdjustMode;
  requestId?: string;
  products: any[];
  suppliers: { id: string; name: string }[];
  warehouses: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => unknown;
}) {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = usePurchaseAdjustmentContext(orderId);
  const [rows, setRows] = useState<Row[]>([]);
  const [header, setHeader] = useState({ number: '', supplierOrderCode: '', supplierInvoiceNumber: '', date: '', supplierId: '', warehouseId: '' });
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [saving, setSaving] = useState(false);
  const replacement = mode === 'REPLACEMENT';

  // El formulario se llena una vez por versión de la orden; un refresco no borra lo que se está escribiendo.
  const [loadedVersion, setLoadedVersion] = useState<number | null>(null);
  if (data && loadedVersion !== data.version) {
    setLoadedVersion(data.version);
    setRows(data.lines.map((line) => ({
      key: line.id, id: line.id, productId: line.productId || '', variantId: line.variantId || '',
      quantity: String(line.quantity), unitPrice: String(line.unitPrice),
    })));
    setHeader({
      number: data.order.number, supplierOrderCode: data.order.supplierOrderCode || '', supplierInvoiceNumber: data.order.supplierInvoiceNumber || '',
      date: String(data.order.date).slice(0, 10), supplierId: data.order.supplierId, warehouseId: data.order.warehouseId || '',
    });
  }

  const productOptions = products.map((product: any) => ({ value: String(product.id), label: String(product.name || product.code || product.id), description: String(product.code || product.sku || '') }));
  const variantsOf = (productId: string): any[] => products.find((product: any) => String(product.id) === productId)?.variants || [];
  const patch = (key: string, changes: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  // Al cambiar de producto el precio es el costo registrado del nuevo, no el del anterior; sin costo queda vacío para escribirlo.
  const choose = (row: Row, productId: string, variantId = '') => {
    const original = data?.lines.find((line) => line.id === row.id);
    if (original && productId === original.productId && (!variantId || variantId === original.variantId)) {
      patch(row.key, { productId, variantId: original.variantId || '', unitPrice: String(original.unitPrice) });
      return;
    }
    const product = products.find((item: any) => String(item.id) === productId);
    const variants = variantsOf(productId);
    const variant = variants.find((item: any) => String(item.id) === variantId) || (variants.length === 1 ? variants[0] : undefined);
    const cost = variant?.costPrice != null ? Number(variant.costPrice) : Number(product?.costPrice ?? product?.details?.costPrice ?? product?.cost ?? 0) + Number(variant?.costModifier || 0);
    patch(row.key, { productId, variantId, unitPrice: cost > 0 ? String(cost) : '' });
  };
  const setField = (field: keyof typeof header) => (value: string) => setHeader((current) => ({ ...current, [field]: value }));

  const save = async () => {
    if (!data) return;
    if (!reason.trim()) { setAttempted(true); return; }
    if (rows.some((row) => !row.productId || !(Number(row.quantity) > 0) || row.unitPrice === '' || Number(row.unitPrice) < 0)) {
      toast.error('Revise producto, cantidad y precio de cada línea.');
      return;
    }
    const lines = rows.map((row) => ({
      ...(row.id ? { id: row.id } : {}), productId: row.productId, ...(row.variantId ? { variantId: row.variantId } : {}),
      quantity: Number(row.quantity), unitPrice: Number(row.unitPrice),
    }));
    setSaving(true);
    try {
      if (replacement) {
        const changed = {
          number: header.number, supplierOrderCode: header.supplierOrderCode, supplierInvoiceNumber: header.supplierInvoiceNumber,
          ...(header.date !== String(data.order.date).slice(0, 10) ? { date: header.date } : {}),
          ...(header.supplierId ? { supplierId: header.supplierId } : {}),
          ...(header.warehouseId ? { warehouseId: header.warehouseId } : {}),
        };
        await api.post(`/order-cancellations/${requestId}/replace`, { reason: reason.trim(), version: data.version, header: changed, lines });
      } else {
        await api.post(contextPath(orderId), { type: mode, reason: reason.trim(), version: data.version, lines });
      }
      toast.success(replacement ? 'Orden reemplazada' : 'Ajuste registrado');
      await queryClient.invalidateQueries();
      await onDone();
      onClose();
    } catch (failure) {
      toast.error(getApiErrorMessage(failure, 'No se pudo guardar el ajuste.'));
    } finally {
      setSaving(false);
    }
  };

  const field = (label: string, key: keyof typeof header, type = 'text') => <label className="min-w-0 space-y-1 text-xs font-medium">
    <span>{label}</span>
    <Input type={type} value={header[key]} disabled={saving} onChange={(event) => setField(key)(event.target.value)} />
  </label>;
  const pick = (label: string, key: keyof typeof header, options: { id: string; name: string }[], disabled: boolean, current: string) => <div className="min-w-0 space-y-1 text-xs font-medium">
    <span>{label}</span>
    <Combobox options={(options.some((option) => option.id === header[key]) || !header[key] ? options : [{ id: header[key], name: current }, ...options]).map((option) => ({ value: option.id, label: option.name }))} value={header[key]} onChange={setField(key)} ariaLabel={label} disabled={saving || disabled} className="w-full" contentClassName="z-[80]" />
  </div>;

  return <Dialog open onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
    <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle>{TITLE[mode]} · {data?.order.number || ''}</DialogTitle>
        <DialogDescription>{HELP[mode]}</DialogDescription>
      </DialogHeader>

      {isLoading && <p className="text-sm text-muted-foreground">Cargando la orden…</p>}
      {error && <p role="alert" className="text-sm text-rose-600">{getApiErrorMessage(error, 'No se pudo abrir la orden.')}</p>}

      {data && <div className="min-w-0 space-y-4">
        <AffectedDocuments documents={data.documents} />

        {replacement && <div className="grid gap-3 sm:grid-cols-2">
          {field('Número de orden', 'number')}
          {field('Número de pedido del proveedor (BOLT)', 'supplierOrderCode')}
          {field('Factura del proveedor', 'supplierInvoiceNumber')}
          {field('Fecha', 'date', 'date')}
          {pick('Proveedor', 'supplierId', suppliers, data.hasPayments, data.order.supplierName)}
          {pick('Bodega', 'warehouseId', warehouses, false, 'Bodega actual')}
        </div>}

        <div className="space-y-2">
          {rows.map((row, index) => {
            const original = data.lines.find((line) => line.id === row.id);
            const variants = variantsOf(row.productId);
            return <div key={row.key} className="grid min-w-0 gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_auto] sm:items-end">
              <div className="min-w-0 space-y-1 text-xs font-medium">
                <span>Producto</span>
                {mode === 'QUANTITY'
                  ? <p className="truncate py-2 text-sm">{original?.description}</p>
                  : <Combobox options={productOptions} value={row.productId} onChange={(value) => choose(row, value)} placeholder={original?.description || 'Elegir producto'} searchPlaceholder="Buscar producto..." ariaLabel={`Producto de la línea ${index + 1}`} disabled={saving} className="w-full" contentClassName="z-[80]" />}
                {mode !== 'QUANTITY' && variants.length > 1 && <Combobox options={variants.map((variant: any) => ({ value: String(variant.id), label: String(variant.name || variant.sku || variant.id) }))} value={row.variantId} onChange={(value) => choose(row, row.productId, value)} placeholder="Elegir variante" ariaLabel={`Variante de la línea ${index + 1}`} disabled={saving} className="w-full" contentClassName="z-[80]" />}
              </div>
              <label className="space-y-1 text-xs font-medium">
                <span>Cantidad</span>
                <Input type="number" min="0" step="any" inputMode="decimal" value={row.quantity} disabled={saving || mode === 'PRODUCT'} onChange={(event) => patch(row.key, { quantity: event.target.value })} />
              </label>
              <label className="space-y-1 text-xs font-medium">
                <span>Precio ({data.order.currency})</span>
                <Input type="number" min="0" step="any" inputMode="decimal" value={row.unitPrice} disabled={saving} onChange={(event) => patch(row.key, { unitPrice: event.target.value })} />
              </label>
              {replacement && rows.length > 1
                ? <Button type="button" variant="ghost" size="icon" aria-label={`Quitar la línea ${index + 1}`} disabled={saving} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}><Trash2 className="size-4" /></Button>
                : <span />}
              {original && <p className="text-xs text-muted-foreground sm:col-span-4">
                Antes: {formatQuantityNumber(original.quantity)} · Vendido: {formatQuantityNumber(original.sold)}
                {original.otherPurchases > 0 ? ` · Otras compras del mismo pedido: ${formatQuantityNumber(original.otherPurchases)}` : ''}
                {original.stockApplies ? ` · En bodega: ${formatQuantityNumber(original.stock)}` : ''}
              </p>}
            </div>;
          })}
          {replacement && <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => setRows((current) => [...current, { key: `new-${Date.now()}`, productId: '', variantId: '', quantity: '', unitPrice: '' }])}><Plus className="mr-1 size-4" />Agregar producto</Button>}
        </div>

        <RequiredReasonField id="purchase-adjustment-reason" label="Motivo" value={reason} onChange={setReason} attempted={attempted} disabled={saving} />

        {data.history.length > 0 && <details className="text-sm">
          <summary className="cursor-pointer font-medium">Ajustes anteriores ({data.history.length})</summary>
          <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
            {data.history.map((item) => <li key={item.id}>
              <strong>{item.number}</strong> · {formatDateEs(item.createdAt)} {new Date(item.createdAt).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' })} · {item.createdByName || 'usuario'}
              {item.approvedByName ? ` · Aprobó ${item.approvedByName}` : ''}{item.journalNumber ? ` · Asiento ${item.journalNumber}` : ''} · {item.reason}
            </li>)}
          </ul>
        </details>}
      </div>}

      <DialogFooter>
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button>
        <Button type="button" disabled={saving || !data} onClick={() => void save()}>{saving ? 'Guardando…' : replacement ? 'Guardar reemplazo' : 'Guardar ajuste'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
