import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { customerDebitNotesService } from '../../services/customer-debit-notes.service';
import type { PriceAdjustmentInput } from '../../types';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';

/** Línea facturada con el valor (descuento e IVA incluidos) de toda su cantidad. */
export interface PriceAdjustmentSource {
  invoiceItemId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Estimación en pantalla; el servidor vuelve a calcular el importe desde la factura. */
function priceAdjustmentAmount(line: PriceAdjustmentSource, adjustment?: PriceAdjustmentInput) {
  if (!adjustment || !(line.unitPrice > 0) || !(line.quantity > 0)) return 0;
  const quantity = Math.min(line.quantity, Number(adjustment.quantity ?? line.quantity));
  return round(line.lineTotal * (quantity / line.quantity) * Math.abs(adjustment.newPrice - line.unitPrice) / line.unitPrice);
}

interface Props {
  lines: PriceAdjustmentSource[];
  value: PriceAdjustmentInput[];
  onChange: (value: PriceAdjustmentInput[], discountTotal: number) => void;
  formatPrice: (amount: number) => string;
  customerId: string;
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  reason: string;
  canCreateDebitNote: boolean;
}

export function PriceAdjustmentEditor({ lines, value, onChange, formatPrice, customerId, invoiceId, invoiceNumber, date, reason, canCreateDebitNote }: Props) {
  const [debitNumber, setDebitNumber] = useState('');
  const [saving, setSaving] = useState(false);
  const numberCheck = useDocumentNumberAvailability({ mode: 'debit-note' }, debitNumber);
  const byId = new Map(value.map((entry) => [entry.invoiceItemId, entry]));
  const isLower = (line: PriceAdjustmentSource, entry?: PriceAdjustmentInput) => Boolean(entry) && entry!.newPrice < line.unitPrice;
  const increases = lines.filter((line) => (byId.get(line.invoiceItemId)?.newPrice ?? 0) > line.unitPrice);
  const increaseTotal = round(increases.reduce((sum, line) => sum + priceAdjustmentAmount(line, byId.get(line.invoiceItemId)), 0));

  const update = (line: PriceAdjustmentSource, patch: { newPrice?: string; quantity?: string }) => {
    const current = byId.get(line.invoiceItemId);
    const next = new Map(byId);
    if (patch.newPrice === '') next.delete(line.invoiceItemId);
    else {
      const newPrice = patch.newPrice === undefined ? current?.newPrice ?? line.unitPrice : Math.max(0, Number(patch.newPrice) || 0);
      const quantity = patch.quantity === undefined ? current?.quantity ?? line.quantity : Math.min(line.quantity, Math.max(0, Number(patch.quantity) || 0));
      next.set(line.invoiceItemId, { invoiceItemId: line.invoiceItemId, newPrice, quantity });
    }
    const entries = [...next.values()];
    const total = round(lines.reduce((sum, row) => sum + (isLower(row, next.get(row.invoiceItemId)) ? priceAdjustmentAmount(row, next.get(row.invoiceItemId)) : 0), 0));
    onChange(entries, total);
  };

  const createDebitNote = async () => {
    if (!debitNumber.trim()) { toast.error('Escribe el número de la nota de débito'); return; }
    if (!reason.trim()) { toast.error('Ingresa el motivo del ajuste'); return; }
    setSaving(true);
    try {
      await customerDebitNotesService.create({
        number: debitNumber.trim(), customerId, invoiceId, date, settlement: 'RECEIVABLE', amount: increaseTotal,
        concept: `Ajuste de precio de la factura ${invoiceNumber}: ${reason.trim()}`,
        priceAdjustments: increases.map((line) => byId.get(line.invoiceItemId)!),
      });
      toast.success('Nota de débito registrada; queda pendiente de cobro');
      setDebitNumber('');
      onChange(value.filter((entry) => !increases.some((line) => line.invoiceItemId === entry.invoiceItemId)), round(lines.reduce((sum, row) => sum + (isLower(row, byId.get(row.invoiceItemId)) ? priceAdjustmentAmount(row, byId.get(row.invoiceItemId)) : 0), 0)));
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo registrar la nota de débito');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border-border/50">
      <CardContent className="space-y-3 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Precio por producto</p>
            <p className="mt-1 text-[10px] text-muted-foreground">Escribe el precio nuevo solo en los productos que cambian. La factura no se modifica y el inventario no se mueve.</p>
          </div>
          <Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">{lines.length} líneas</Badge>
        </div>
        <ul className="space-y-2">
          {lines.map((line) => {
            const entry = byId.get(line.invoiceItemId);
            const rises = Boolean(entry) && entry!.newPrice > line.unitPrice;
            const amount = entry && entry.newPrice !== line.unitPrice ? priceAdjustmentAmount(line, entry) : 0;
            return (
              <li key={line.invoiceItemId} className="grid min-w-0 gap-2 rounded-xl border border-border/50 p-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_8rem] sm:items-end">
                <div className="min-w-0">
                  <p className="break-words text-xs font-bold">{line.description}</p>
                  <p className="text-[10px] text-muted-foreground">Facturado: {line.quantity} × {formatPrice(line.unitPrice)}</p>
                </div>
                <label className="text-[10px] text-muted-foreground">Cantidad
                  <Input type="number" min="0" max={line.quantity} step="any" aria-label={`Cantidad a ajustar de ${line.description}`} className="mt-1 h-8 text-xs" value={entry?.quantity ?? line.quantity} disabled={!entry} onChange={(event) => update(line, { quantity: event.target.value })} />
                </label>
                <label className="text-[10px] text-muted-foreground">Precio nuevo
                  <Input type="number" min="0" step="any" aria-label={`Precio nuevo de ${line.description}`} placeholder={String(line.unitPrice)} className="mt-1 h-8 text-xs" value={entry?.newPrice ?? ''} onChange={(event) => update(line, { newPrice: event.target.value })} />
                </label>
                <p className={`text-right text-sm font-black tabular-nums ${rises ? 'text-orange-500' : amount ? 'text-rose-500' : 'text-muted-foreground'}`}>{amount ? `${rises ? '+' : '-'}${formatPrice(amount)}` : '—'}</p>
              </li>
            );
          })}
        </ul>
        {increases.length > 0 && (
          <div className="space-y-2 rounded-xl border border-orange-500/30 bg-orange-500/10 p-3">
            <p className="text-xs font-bold">El precio subió en {increases.length} producto{increases.length === 1 ? '' : 's'}: {formatPrice(increaseTotal)} se cobra con una nota de débito, no con esta nota.</p>
            {canCreateDebitNote && <div className="flex flex-wrap items-end gap-2">
              <label className="text-[10px] text-muted-foreground">Número de la nota de débito
                <Input className="mt-1 h-8 w-44 text-xs" maxLength={30} value={debitNumber} onChange={(event) => setDebitNumber(event.target.value)} />
              </label>
              <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" disabled={saving || numberCheck.data?.available === false} onClick={() => void createDebitNote()}>{saving ? 'Emitiendo…' : 'Emitir nota de débito'}</Button>
            </div>}
            {canCreateDebitNote && <NumberAvailabilityFeedback check={numberCheck} hideAvailable />}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
