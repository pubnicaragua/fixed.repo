import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { paymentsService } from '../../services/ventas.service';
import { getApiErrorMessage } from '../../services/api';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import type { PaymentReceived } from '../../types';
import { favorTerms } from '../../utils/favorTerminology';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Saldo que todavía no se ha usado de un pago recibido que quedó como anticipo (saldo a favor), en su propia moneda. */
export function getAdvanceAvailable(payment: Partial<PaymentReceived> | null | undefined): number {
  const p: any = payment;
  if (!p?.isCustomerAdvance || p.isActive === false) return 0;
  return Math.max(0, round2(Number(p.amount || 0) - Number(p.advanceAppliedAmount || 0)));
}

/**
 * Aplica el saldo disponible de un anticipo a una factura pendiente del mismo cliente.
 * Registra un cobro con «Saldo a favor» tomando el saldo de ESE anticipo.
 */
export function ApplyAdvanceDialog({ payment, open, onClose, onApplied }: {
  payment: PaymentReceived | null;
  open: boolean;
  onClose: () => void;
  onApplied?: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { baseCurrency, convertBetweenCurrencies, formatConvertedAmount } = useCurrency();
  const [invoiceId, setInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  const available = getAdvanceAvailable(payment);
  const currency = String(payment?.currency || baseCurrency).toUpperCase();
  const rate = Number(payment?.exchangeRate || 1) || 1;

  const invoicesQuery = useQuery({
    queryKey: ['sales', 'payment-eligible-invoices', user?.tenantId, 'advance', payment?.customerId],
    queryFn: ({ signal }) => paymentsService.getEligibleInvoices(String(payment?.customerId), undefined, signal),
    enabled: open && Boolean(payment?.customerId),
  });
  const invoices = useMemo(
    () => (invoicesQuery.data ?? []).filter((invoice: any) => Number(invoice.balance || 0) > 0.01 && invoice.paymentMethod !== 'CUSTOMER_LOAN'),
    [invoicesQuery.data],
  );
  const selected: any = invoices.find((invoice: any) => invoice.id === invoiceId);

  const maxAmount = useMemo(() => {
    if (!selected) return 0;
    const balanceInAdvanceCurrency = String(selected.currency || baseCurrency).toUpperCase() === currency
      ? Number(selected.balance || 0)
      : convertBetweenCurrencies(Number(selected.balance || 0), selected.currency || baseCurrency, currency, Number(selected.exchangeRate || 1), rate);
    // Se redondea hacia abajo para no pasar nunca de lo permitido.
    return Math.floor(Math.min(available, balanceInAdvanceCurrency) * 100 + 1e-6) / 100;
  }, [selected, available, currency, rate, baseCurrency, convertBetweenCurrencies]);

  useEffect(() => {
    if (!open) { setInvoiceId(''); setAmount(''); return; }
    // Por defecto, la primera factura con saldo.
    if (!invoiceId && invoices.length) setInvoiceId(String(invoices[0].id));
  }, [open, invoices, invoiceId]);
  useEffect(() => { setAmount(maxAmount > 0 ? String(maxAmount) : ''); }, [maxAmount]);

  const numericAmount = Number(amount || 0);
  const invalid = !selected || !(numericAmount > 0) || numericAmount > maxAmount + 0.005;

  const submit = async () => {
    if (!payment || invalid || saving) return;
    setSaving(true);
    try {
      await paymentsService.create({
        customerId: payment.customerId,
        invoiceId,
        date: new Date().toISOString(),
        amount: round2(numericAmount),
        currency: currency as any,
        exchangeRate: rate,
        method: 'CUSTOMER_BALANCE' as any,
        advancePaymentId: payment.id,
        notes: `Aplicación del anticipo ${payment.number}`,
      } as any);
      toast.success(`Saldo del ${favorTerms().term} ${payment.number} aplicado a la factura ${selected.number}`);
      await queryClient.invalidateQueries({ queryKey: ['sales'] });
      onApplied?.();
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo aplicar el ' + favorTerms().term));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !saving) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Aplicar {favorTerms().term} a una factura</DialogTitle>
          <DialogDescription>
            {favorTerms().Term} {payment?.number} · disponible {formatConvertedAmount(available, currency, rate)}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Factura pendiente</label>
            <select value={invoiceId} onChange={(event) => setInvoiceId(event.target.value)} disabled={saving}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-xs font-semibold">
              {!invoices.length && <option value="">{invoicesQuery.isLoading ? 'Cargando…' : 'El cliente no tiene facturas con saldo'}</option>}
              {invoices.map((invoice: any) => (
                <option key={invoice.id} value={invoice.id}>
                  {invoice.number} · saldo {formatConvertedAmount(Number(invoice.balance || 0), invoice.currency, invoice.exchangeRate)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto a aplicar ({currency})</label>
            <Input type="number" min="0" step="0.01" max={maxAmount} value={amount} disabled={saving || !selected}
              onChange={(event) => setAmount(event.target.value)} className="rounded-xl text-xs" />
            {selected && <p className="mt-1 text-[10px] text-muted-foreground">Máximo: {formatConvertedAmount(maxAmount, currency, rate)}</p>}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="rounded-xl" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="button" className="rounded-xl" onClick={submit} disabled={invalid || saving}>{saving ? 'Aplicando…' : 'Aplicar saldo'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
