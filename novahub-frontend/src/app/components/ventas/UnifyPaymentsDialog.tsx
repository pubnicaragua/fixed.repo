import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Layers } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { paymentsService } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { useCurrency } from '../../contexts/CurrencyContext';
import type { Customer } from '../../types';
import { getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { Button } from '../ui/button';
import { Combobox } from '../ui/Combobox';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';

const FAMILY = /^(?:Anticipo del pago|Pago) a varias facturas \(([^)]*)\)/;
const isActive = (payment: any) => Number(payment.amount || 0) > 0 && !String(payment.notes || '').includes('Anulado:');

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customers: Customer[];
  onDone: () => unknown;
}

/** Junta cobros registrados por separado (uno por factura) en un solo recibo con el número impreso. */
export function UnifyPaymentsDialog({ open, onOpenChange, customers, onDone }: Props) {
  const { formatExplicitAmount } = useCurrency();
  const [customerId, setCustomerId] = useState('');
  const [selected, setSelected] = useState<string[]>([]); // llaves de recibo
  const [number, setNumber] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!open) { setCustomerId(''); setSelected([]); setNumber(''); } }, [open]);
  useEffect(() => { setSelected([]); }, [customerId]);

  const query = useQuery({
    queryKey: ['sales', 'unify-payments', customerId],
    queryFn: () => paymentsService.getAll({ customerId, page: 1, pageSize: 100, excludeReconciliations: true } as any),
    enabled: open && Boolean(customerId),
  });
  const payments = useMemo(() => ((query.data as any)?.data || []).filter(isActive), [query.data]);
  // Un recibo que ya estaba repartido en varias facturas es UNO solo en la lista, con sus partes adentro.
  const receipts = useMemo(() => {
    const groups = new Map<string, any[]>();
    for (const payment of payments) {
      const list = FAMILY.exec(String(payment.notes || ''))?.[1];
      const key = list ? `${String(payment.reference || '').trim().toLowerCase()}|${list}|${payment.currency}|${String(payment.date || '').slice(0, 10)}` : `solo:${payment.id}`;
      groups.set(key, [...(groups.get(key) || []), payment]);
    }
    return [...groups.entries()].map(([key, parts]) => {
      const ordered = [...parts].sort((a, b) => String(a.number).localeCompare(String(b.number), 'es', { numeric: true }));
      return { key, parts: ordered, number: String(ordered[0].number).replace(/-\d+$/, ''), date: String(ordered[0].date || '').slice(0, 10), reference: ordered[0].reference, currency: ordered[0].currency, total: ordered.reduce((sum, part) => sum + Number(part.amount || 0), 0) };
    });
  }, [payments]);
  const chosenReceipts = receipts.filter((receipt) => selected.includes(receipt.key));
  const chosen = chosenReceipts.flatMap((receipt) => receipt.parts);
  const currencies = new Set(chosen.map((payment: any) => payment.currency));
  const total = chosen.reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0);
  const currency = chosen[0]?.currency || 'NIO';
  const ids = chosen.map((payment: any) => payment.id);
  const availability = useDocumentNumberAvailability({ mode: 'unify', ids }, number, open && ids.length >= 2);
  const canSave = chosen.length >= 2 && currencies.size === 1 && Boolean(availability.data?.available) && !saving;

  const toggle = (key: string) => setSelected((current) => (current.includes(key) ? current.filter((item) => item !== key) : [...current, key]));

  const save = async () => {
    setSaving(true);
    try {
      const result: any = await api.post('/sales/payments/unify', { paymentIds: ids, number: number.trim() });
      toast.success(`Recibo ${result.number} unificado: ${result.numbers.length} cobros`);
      onOpenChange(false);
      await onDone();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo unificar.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="size-5 text-primary" /> Unificar recibos</DialogTitle>
          <DialogDescription>Elige todos los cobros del cliente que son un mismo recibo del papel (por ejemplo, uno por factura) y escribe el número impreso. Quedan con ese número, se suman los montos y cada parte dice si cancela, abona o anticipa. No cambia las facturas, los asientos ni el banco.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-xs font-semibold">
          <div>
            <p className="mb-1 text-[10px] text-muted-foreground">Cliente</p>
            <Combobox
              options={customers.map((customer) => ({ label: getCustomerDisplayName(customer), value: customer.id, description: getCustomerPickerDescription(customer) || 'Sin datos adicionales' }))}
              value={customerId}
              onChange={setCustomerId}
              placeholder="Seleccionar cliente"
            />
          </div>
          {customerId && (
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-border/50 p-2">
              {query.isLoading && <p className="p-3 text-muted-foreground">Cargando cobros…</p>}
              {!query.isLoading && receipts.length === 0 && <p className="p-3 text-muted-foreground">Este cliente no tiene cobros registrados.</p>}
              {receipts.map((receipt) => (
                <label key={receipt.key} className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-border/40 px-3 py-2 hover:border-primary/40">
                  <span className="flex min-w-0 items-start gap-3">
                    <input type="checkbox" className="mt-1 size-4 accent-primary" checked={selected.includes(receipt.key)} onChange={() => toggle(receipt.key)} />
                    <span className="min-w-0">
                      <span className="block font-mono">{receipt.number}{receipt.parts.length > 1 && <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 font-sans text-[9px] font-black uppercase text-primary">Varias facturas</span>}</span>
                      <span className="block text-[10px] font-normal text-muted-foreground">{receipt.date}{receipt.reference ? ` · ref. ${receipt.reference}` : ''}</span>
                      {receipt.parts.map((part: any) => (
                        <span key={part.id} className="block text-[10px] font-normal text-muted-foreground">
                          {part.invoice?.number ? <>{part.invoice.number}{part.invoice?.status ? <b> · {String(part.invoice.status).toUpperCase() === 'PAID' ? 'Cancela' : 'Abona'}</b> : null}</> : <b>Anticipa</b>} · {formatExplicitAmount(Number(part.amount || 0), part.currency)}
                        </span>
                      ))}
                    </span>
                  </span>
                  <span className="shrink-0 font-black tabular-nums">{formatExplicitAmount(receipt.total, receipt.currency)}</span>
                </label>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block">Número del recibo impreso
              <Input value={number} onChange={(event) => setNumber(event.target.value)} placeholder="0031930" className="mt-1" disabled={saving} />
              <NumberAvailabilityFeedback check={availability} />
            </label>
            <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-2 text-right">
              <p className="text-[10px] text-muted-foreground">Total del recibo ({chosenReceipts.length} {chosenReceipts.length === 1 ? 'recibo' : 'recibos'} · {chosen.length} cobros)</p>
              <p className="text-base font-black tabular-nums">{formatExplicitAmount(total, currency)}</p>
            </div>
          </div>
          {currencies.size > 1 && <p className="text-rose-600">Los cobros elegidos están en monedas distintas.</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="rounded-xl" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="button" className="rounded-xl" disabled={!canSave} onClick={() => void save()}>{saving ? 'Unificando…' : 'Unificar en un solo recibo'}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
