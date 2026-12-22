import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useTenantQuery, invalidateTenantQueries } from '../../hooks/useTenantQuery';
import { customerDebitNotesService, type CustomerDebitNote } from '../../services/customer-debit-notes.service';
import { paymentMethodLabel } from '../../utils/paymentMethods';
import { errorMessage } from '../organizacion/organizacion.utils';
import { NativeSelect } from '../organizacion/OrgBits';
import { Badge } from '../ui/badge';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { Button } from '../ui/button';
import { DateField } from '../ui/DateField';
import { Input } from '../ui/input';

const COLLECT_METHODS = ['CASH', 'CARD', 'TRANSFER', 'CHECK', 'QR', 'VOUCHER', 'OTHER'];

/** Pestaña del detalle de factura: cada nota de débito con su estado y «Marcar como pagada», que pide la referencia. */
export function InvoiceDebitNotes({ notes, formatAmount, formatDate }: {
  notes: CustomerDebitNote[]; formatAmount: (amount: number, currency?: string) => string; formatDate: (date: string) => string;
}) {
  const { canPerform } = useAuth();
  const client = useQueryClient();
  const [form, setForm] = useState<{ id: string; reference: string; date: string; method: string; bankAccountId: string } | null>(null);
  const [saving, setSaving] = useState(false);
  // Con la nota pendiente de conciliación contable no se pide banco.
  const options = useTenantQuery(['customer-debit-notes-options'], (signal) => customerDebitNotesService.options(signal), { enabled: Boolean(form) });
  const bankOptional = options.data?.bankOptional === true;

  const pay = async (note: CustomerDebitNote) => {
    if (!form || saving) return;
    const receivable = note.settlement === 'RECEIVABLE';
    const via = form.method === 'CASH' ? 'CASH' : 'BANK';
    setSaving(true);
    try {
      await customerDebitNotesService.collect(note.id, {
        reference: form.reference.trim(), date: form.date,
        ...(receivable ? { via, method: form.method, bankAccountId: via === 'BANK' ? form.bankAccountId || undefined : undefined } : {}),
      });
      toast.success(`Nota de débito ${note.number} marcada como pagada`);
      setForm(null);
      await invalidateTenantQueries(client);
    } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); }
  };

  return (
    <ul className="space-y-3">
      {notes.map((note) => {
        const editing = form?.id === note.id ? form : null;
        const needsBank = Boolean(editing) && note.settlement === 'RECEIVABLE' && editing!.method !== 'CASH' && !bankOptional;
        return (
          <li key={note.id} className="min-w-0 space-y-2 rounded-2xl border border-border/50 p-4">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-bold"><span className="font-mono">{note.number}</span> · {formatDate(String(note.date))}</p>
                <p className="break-words text-xs text-muted-foreground">{note.concept}</p>
              </div>
              <p className="shrink-0 text-sm font-black tabular-nums">{formatAmount(Number(note.amount), note.currency)}</p>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              {note.collectedAt
                ? <Badge className="border-none bg-emerald-500/10 text-[10px] font-black text-emerald-700">Pagada · {formatDate(String(note.collectedAt))}{note.collectedReference ? ` · Ref. ${note.collectedReference}` : ''}</Badge>
                : <Badge className="border-none bg-amber-500/10 text-[10px] font-black text-amber-700">Pendiente de pago</Badge>}
              {!note.collectedAt && !editing && canPerform('SALES_CREDIT_NOTES', 'create') && (
                <Button type="button" size="sm" variant="outline" onClick={() => setForm({ id: note.id, reference: '', date: new Date().toLocaleDateString('en-CA'), method: 'TRANSFER', bankAccountId: '' })}>Marcar como pagada</Button>
              )}
            </div>
            {editing && (
              <form className="space-y-2 border-t border-border/50 pt-2" onSubmit={(event) => { event.preventDefault(); void pay(note); }}>
                <label className="block text-xs font-semibold">Referencia del pago
                  <Input autoFocus required maxLength={80} value={editing.reference} onChange={(event) => setForm({ ...editing, reference: event.target.value })} className="mt-1 h-9" placeholder="Número de transferencia, recibo o voucher" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block text-xs font-semibold">Fecha del pago<DateField value={editing.date} onChange={(date) => setForm({ ...editing, date })} className="mt-1 h-9" placeholder="Fecha" title="Fecha del pago" /></label>
                  {note.settlement === 'RECEIVABLE' && (
                    <label className="block text-xs font-semibold">Método de pago
                      <NativeSelect value={editing.method} onChange={(event) => setForm({ ...editing, method: event.target.value, bankAccountId: '' })} className="mt-1 h-9">{COLLECT_METHODS.map((value) => <option key={value} value={value}>{paymentMethodLabel(value)}</option>)}</NativeSelect>
                    </label>
                  )}
                </div>
                {needsBank && <BankAccountSelect currency="NIO" endpoint="/bank-accounts/payment-options" value={editing.bankAccountId} onChange={(bankAccountId) => setForm({ ...editing, bankAccountId })} label="Banco donde entró el pago" required />}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setForm(null)}>Cancelar</Button>
                  <Button type="submit" size="sm" disabled={saving || !editing.reference.trim() || (needsBank && !editing.bankAccountId)}>{saving ? 'Guardando…' : 'Confirmar pago'}</Button>
                </div>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}
