import { useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog';
import { Input } from '../../ui/input';
import { NativeSelect } from '../../organizacion/OrgBits';
import { BankAccountSelect } from '../../ui/BankAccountSelect';
import { AccountingAccountSelect } from '../../ui/AccountingAccountSelect';
import { DateField } from '../../ui/DateField';
import { useEnabledTenantFeatures } from '../../../hooks/useEnabledTenantFeatures';
import { useAuth } from '../../../contexts/AuthContext';
import { useTenantQuery, invalidateTenantQueries } from '../../../hooks/useTenantQuery';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '../../organizacion/organizacion.utils';
import { customerDebitNotesService, type CustomerDebitNote } from '../../../services/customer-debit-notes.service';
import { DINICO_FORMS_FEATURE, DinicoFormButton } from './DinicoFormButton';
import { noteFormData } from './formData';
import { formatCurrencyAmount } from '../../../utils/currency';
import { getInvoicePaymentPresentation, paymentMethodLabel } from '../../../utils/paymentMethods';

interface Props {
  invoice: { id?: string; number?: string; date?: string; currency?: string; customerId?: string } & Parameters<typeof getInvoicePaymentPresentation>[0];
  customer: { name?: string; address?: string; phone?: string };
}

const today = () => new Date().toISOString().slice(0, 10);

/** Solo el efectivo entra a caja; los demás medios entran a un banco (o a la cuenta del débito que se elija). */
const NOTE_METHODS = ['CASH', 'CARD', 'TRANSFER', 'CHECK', 'QR', 'VOUCHER', 'OTHER'];
const settlementFor = (method: string): 'BANK' | 'CASH' | 'RECEIVABLE' => (method === 'CASH' || method === 'RECEIVABLE' ? method : 'BANK');

/**
 * Nota de débito de DINICO (p. ej. la comisión del POS que el cliente reembolsa). Se registra ya cobrada: genera el asiento
 * (débito al banco o a caja, crédito a comisiones bancarias), queda anulable y luego se imprime en el formato oficial.
 */
export function DebitNoteButton({ invoice, customer }: Props) {
  const enabled = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const { canPerform } = useAuth();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ number: '', concept: '', amount: '', date: today(), method: '', bankAccountId: '', debitAccountId: '', creditAccountId: '' });
  const [collecting, setCollecting] = useState<{ id: string; method: string; bankAccountId: string; date: string; reference: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [reason, setReason] = useState('');
  const notes = useTenantQuery(['customer-debit-notes', invoice.id || ''], (signal) => customerDebitNotesService.list({ invoiceId: invoice.id }, signal), { enabled: enabled && open && Boolean(invoice.id) });
  // Con la nota pendiente de conciliación contable no se preguntan cuentas ni banco: contabilidad completa el asiento.
  const options = useTenantQuery(['customer-debit-notes-options'], (signal) => customerDebitNotesService.options(signal), { enabled: enabled && open });
  const bankOptional = options.data?.bankOptional === true;
  if (!enabled) return null;
  const total = Number(form.amount) || 0;
  // Se propone el método con el que se pagó la factura; si fue mixto o a crédito, transferencia.
  const invoicePayment = getInvoicePaymentPresentation(invoice);
  const method = form.method || (NOTE_METHODS.includes(invoicePayment.method || '') ? String(invoicePayment.method) : 'TRANSFER');
  const settlement = settlementFor(method);
  const ready = total > 0 && form.concept.trim() && form.number.trim() && (settlement !== 'BANK' || bankOptional || form.bankAccountId || form.debitAccountId);
  const printable = (note: Pick<CustomerDebitNote, 'number' | 'date' | 'concept' | 'amount' | 'currency'>) => noteFormData('debit', {
    number: note.number, date: String(note.date).slice(0, 10), currency: note.currency || invoice.currency || 'NIO', invoice: { number: invoice.number },
    items: [{ description: note.concept, quantity: 1, unitPrice: note.amount, total: note.amount }],
  }, customer, invoice.date);

  const save = async () => {
    if (!invoice.customerId) { toast.error('La factura no tiene cliente.'); return; }
    setSaving(true);
    try {
      await customerDebitNotesService.create({ number: form.number.trim(), customerId: invoice.customerId, invoiceId: invoice.id, date: form.date, concept: form.concept.trim(), amount: total, settlement, method: settlement === 'RECEIVABLE' ? undefined : method, bankAccountId: settlement === 'BANK' && !form.debitAccountId ? form.bankAccountId : undefined, debitAccountId: form.debitAccountId || undefined, creditAccountId: form.creditAccountId || undefined });
      toast.success(settlement === 'RECEIVABLE' ? 'Nota de débito registrada: quedó sumada a la cartera del cliente' : 'Nota de débito registrada con su asiento');
      setForm({ ...form, number: '', concept: '', amount: '', debitAccountId: '', creditAccountId: '' });
      await invalidateTenantQueries(client);
      await notes.refetch();
    } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); }
  };
  const collect = async () => {
    if (!collecting) return;
    try {
      await customerDebitNotesService.collect(collecting.id, { via: settlementFor(collecting.method) as 'BANK' | 'CASH', method: collecting.method, bankAccountId: settlementFor(collecting.method) === 'BANK' ? collecting.bankAccountId : undefined, date: collecting.date, reference: collecting.reference.trim() });
      toast.success('Cobro registrado y asiento generado');
      setCollecting(null);
      await invalidateTenantQueries(client);
      await notes.refetch();
    } catch (error) { toast.error(errorMessage(error)); }
  };
  const cancel = async (note: CustomerDebitNote) => {
    if (reason.trim().length < 3) { toast.error('Escriba el motivo de la anulación.'); return; }
    try { await customerDebitNotesService.cancel(note.id, reason.trim()); toast.success('Nota anulada y asiento revertido'); setReason(''); await invalidateTenantQueries(client); await notes.refetch(); } catch (error) { toast.error(errorMessage(error)); }
  };

  return (
    <>
      <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => setOpen(true)} data-no-action-lock><FilePlus2 className="size-3.5" aria-hidden="true" />Nota de débito</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-xl overflow-y-auto" data-no-action-lock>
          <DialogHeader>
            <DialogTitle>Notas de débito de la factura {invoice.number}</DialogTitle>
            <DialogDescription>Registre el cargo que el cliente ya pagó (por ejemplo la comisión del POS). Se genera el asiento: débito al banco o a caja y crédito a la cuenta de comisiones bancarias. Luego imprima el formato oficial.</DialogDescription>
          </DialogHeader>
          {canPerform('SALES_CREDIT_NOTES', 'create') && (
            <div className="space-y-2 rounded-xl border border-border/60 p-3">
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs font-semibold">Número de la nota<Input value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} className="mt-1 h-9" placeholder="Del talonario" /></label>
                <label className="block text-xs font-semibold">Fecha<DateField value={form.date} onChange={(date) => setForm({ ...form, date })} className="mt-1 h-9" placeholder="Fecha" title="Fecha" /></label>
                <label className="col-span-2 block text-xs font-semibold">Concepto del cargo<Input value={form.concept} onChange={(event) => setForm({ ...form, concept: event.target.value })} className="mt-1 h-9" placeholder="Ej. Comisión por pago con tarjeta" /></label>
                <label className="block text-xs font-semibold">Monto<Input type="number" min="0" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} className="mt-1 h-9"  currencyPrecision/></label>
                <label className="block text-xs font-semibold">Método de pago
                  <NativeSelect value={method} onChange={(event) => setForm({ ...form, method: event.target.value, bankAccountId: '' })} className="mt-1 h-9">{NOTE_METHODS.map((value) => <option key={value} value={value}>{paymentMethodLabel(value)}</option>)}<option value="RECEIVABLE">Pendiente de cobro (suma a la cartera)</option></NativeSelect>
                  <span className="mt-1 block text-[11px] font-normal text-muted-foreground">Factura: {invoicePayment.methodLabel || invoicePayment.modalityLabel}</span>
                </label>
              </div>
              {!bankOptional && <div className="grid grid-cols-2 gap-2 rounded-lg border border-dashed border-border/60 p-2">
                <p className="col-span-2 text-[11px] text-muted-foreground">Opcional: elija las cuentas del asiento (catálogo abierto). Si las deja vacías se usan las predeterminadas: banco, caja o cuentas por cobrar al débito y comisiones bancarias al crédito.</p>
                <AccountingAccountSelect searchable label="Cuenta del débito" required={false} placeholder="Predeterminada" value={form.debitAccountId} onChange={(debitAccountId) => setForm({ ...form, debitAccountId })} />
                <AccountingAccountSelect searchable label="Cuenta del crédito" required={false} placeholder="Predeterminada" value={form.creditAccountId} onChange={(creditAccountId) => setForm({ ...form, creditAccountId })} />
              </div>}
              {!bankOptional && settlement === 'BANK' && !form.debitAccountId && <BankAccountSelect currency="NIO" endpoint="/bank-accounts/payment-options" value={form.bankAccountId} onChange={(bankAccountId) => setForm({ ...form, bankAccountId })} label="Banco donde entró el pago" required />}
              {bankOptional && <p className="text-[11px] text-muted-foreground">Pendiente de conciliación contable: la nota se registra sin elegir cuentas; el asiento queda en borrador para contabilidad.</p>}
              <Button type="button" onClick={() => void save()} disabled={saving || !ready}>{saving ? 'Registrando…' : 'Registrar nota de débito'}</Button>
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs font-bold">Notas registradas en esta factura</p>
            {(notes.data || []).map((note) => (
              <div key={note.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-3 text-xs ${note.status === 'CANCELLED' ? 'opacity-50' : ''}`}>
                <div><p className="font-bold">{note.number} · {formatCurrencyAmount(note.amount, note.currency || invoice.currency || 'NIO')}</p><p className="text-muted-foreground">{note.concept}{note.status === 'CANCELLED' ? ` · ANULADA (${note.cancelReason})` : ''}{note.pendingCollection ? ' · PENDIENTE DE COBRO (en la cartera del cliente)' : note.collectedAt ? ` · Cobrada ${String(note.collectedAt).slice(0, 10)}` : ''}</p></div>
                {note.status === 'ACTIVE' && (
                  <div className="flex items-center gap-2">
                    {note.pendingCollection && canPerform('SALES_CREDIT_NOTES', 'create') && (
                      collecting?.id === note.id ? (
                        <div className="flex w-full flex-wrap items-end gap-2">
                          <NativeSelect value={collecting.method} onChange={(event) => setCollecting({ ...collecting, method: event.target.value, bankAccountId: '' })} className="h-8 w-40">{NOTE_METHODS.map((value) => <option key={value} value={value}>{paymentMethodLabel(value)}</option>)}</NativeSelect>
                          {!bankOptional && settlementFor(collecting.method) === 'BANK' && <BankAccountSelect currency="NIO" endpoint="/bank-accounts/payment-options" value={collecting.bankAccountId} onChange={(bankAccountId) => setCollecting({ ...collecting, bankAccountId })} label="Banco" required />}
                          <DateField value={collecting.date} onChange={(date) => setCollecting({ ...collecting, date })} className="h-8 w-36" placeholder="Fecha" title="Fecha del cobro" />
                          <Input value={collecting.reference} maxLength={80} onChange={(event) => setCollecting({ ...collecting, reference: event.target.value })} className="h-8 w-40" placeholder="Referencia" aria-label="Referencia del pago" />
                          <Button type="button" size="sm" disabled={!collecting.reference.trim() || (settlementFor(collecting.method) === 'BANK' && !bankOptional && !collecting.bankAccountId)} onClick={() => void collect()}>Confirmar cobro</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setCollecting(null)}>Cancelar</Button>
                        </div>
                      ) : <Button type="button" size="sm" variant="outline" onClick={() => setCollecting({ id: note.id, method, bankAccountId: '', date: today(), reference: '' })}>Registrar cobro</Button>
                    )}
                    <DinicoFormButton kind="note" data={printable(note)} />
                    {canPerform('SALES_CREDIT_NOTES', 'cancel') && <><Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Motivo" className="h-8 w-32" /><Button type="button" size="sm" variant="outline" onClick={() => void cancel(note)}>Anular</Button></>}
                  </div>
                )}
              </div>
            ))}
            {!(notes.data || []).length && <p className="text-xs text-muted-foreground">Todavía no hay notas de débito en esta factura.</p>}
          </div>
          <DialogFooter><Button type="button" variant="outline" onClick={() => setOpen(false)}>Cerrar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
