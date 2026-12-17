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

const FAMILY = /^(?:Anticipo del pago|Pago) a varias facturas \(/;
const isActive = (payment: any) => Number(payment.amount || 0) > 0 && !String(payment.notes || '').includes('Anulado:') && !FAMILY.test(String(payment.notes || ''));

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
  const [selected, setSelected] = useState<string[]>([]);
  const [number, setNumber] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (!open) { setCustomerId(''); setSelected([]); setNumber(''); } }, [open]);
  useEffect(() => { setSelected([]); }, [customerId]);

  const query = useQuery({
    queryKey: ['sales', 'unify-payments', customerId],
    queryFn: () => paymentsService.getAll({ customerId, page: 1, pageSize: 100 } as any),
    enabled: open && Boolean(customerId),
  });
  const payments = useMemo(() => ((query.data as any)?.data || []).filter(isActive), [query.data]);
  const chosen = payments.filter((payment: any) => selected.includes(payment.id));
  const currencies = new Set(chosen.map((payment: any) => payment.currency));
  const total = chosen.reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0);
  const currency = chosen[0]?.currency || 'NIO';
  const canSave = chosen.length >= 2 && currencies.size === 1 && number.trim().length > 0 && !saving;

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const save = async () => {
    setSaving(true);
    try {
      const result: any = await api.post('/sales/payments/unify', { paymentIds: selected, number: number.trim() });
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
          <DialogDescription>Para un recibo del papel que se registró en varias filas (por ejemplo, una por factura). Quedan con el mismo número, se suman los montos y cada parte dice si cancela, abona o anticipa. No cambia las facturas, los asientos ni el banco.</DialogDescription>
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
              {!query.isLoading && payments.length === 0 && <p className="p-3 text-muted-foreground">Este cliente no tiene cobros que se puedan unificar.</p>}
              {payments.map((payment: any) => (
                <label key={payment.id} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/40 px-3 py-2 hover:border-primary/40">
                  <span className="flex min-w-0 items-center gap-3">
                    <input type="checkbox" className="size-4 accent-primary" checked={selected.includes(payment.id)} onChange={() => toggle(payment.id)} />
                    <span className="min-w-0">
                      <span className="block font-mono">{payment.number}</span>
                      <span className="block text-[10px] font-normal text-muted-foreground">{String(payment.date || '').slice(0, 10)} · {payment.invoice?.number || 'Anticipo (sin factura)'}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-black tabular-nums">{formatExplicitAmount(Number(payment.amount || 0), payment.currency)}</span>
                </label>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="block">Número del recibo impreso
              <Input value={number} onChange={(event) => setNumber(event.target.value)} placeholder="0031930" className="mt-1" disabled={saving} />
            </label>
            <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-2 text-right">
              <p className="text-[10px] text-muted-foreground">Total del recibo ({chosen.length} cobros)</p>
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
