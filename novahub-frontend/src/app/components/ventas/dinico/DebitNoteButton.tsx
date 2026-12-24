import { useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog';
import { Input } from '../../ui/input';
import { Combobox } from '../../ui/Combobox';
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
import { NumberAvailabilityFeedback } from '../DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../../hooks/useDocumentNumberAvailability';
import { RequestOrderCancellationButton } from '../../ui/OrderCancellation';
import { formatCurrencyAmount } from '../../../utils/currency';

interface Props {
  invoice: { id?: string; number?: string; date?: string; currency?: string; customerId?: string };
  customer: { name?: string; address?: string; phone?: string };
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Nota de débito de DINICO (p. ej. la comisión del POS que el cliente reembolsa). Queda pendiente y se cobra en Pagos Recibidos;
 * genera el asiento, se anula con aprobación de Contabilidad y luego se imprime en el formato oficial.
 */
export function DebitNoteButton({ invoice, customer }: Props) {
  const enabled = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const { canPerform } = useAuth();
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ number: '', concept: '', amount: '', date: today(), creditAccountId: '' });
  const [saving, setSaving] = useState(false);
  const notes = useTenantQuery(['customer-debit-notes', invoice.id || ''], (signal) => customerDebitNotesService.list({ invoiceId: invoice.id }, signal), { enabled: enabled && open && Boolean(invoice.id) });
  // Con la nota pendiente de conciliación contable no se preguntan cuentas ni banco: contabilidad completa el asiento.
  const options = useTenantQuery(['customer-debit-notes-options'], (signal) => customerDebitNotesService.options(signal), { enabled: enabled && open });
  const bankOptional = options.data?.bankOptional === true;
  // Cuentas del cargo configuradas en Contabilidad: con varias se elige aquí; con una se usa esa.
  const chargeAccounts = options.data?.chargeAccounts || [];
  const mustChooseAccount = chargeAccounts.length > 1;
  const numberCheck = useDocumentNumberAvailability({ mode: 'debit-note' }, form.number, enabled && open);
  if (!enabled) return null;
  const total = Number(form.amount) || 0;
  const ready = total > 0 && form.concept.trim() && form.number.trim() && numberCheck.data?.available !== false
    && options.data && (!mustChooseAccount || chargeAccounts.some((account) => account.id === form.creditAccountId));
  const printable = (note: Pick<CustomerDebitNote, 'number' | 'date' | 'concept' | 'amount' | 'currency'>) => noteFormData('debit', {
    number: note.number, date: String(note.date).slice(0, 10), currency: note.currency || invoice.currency || 'NIO', invoice: { number: invoice.number },
    items: [{ description: note.concept, quantity: 1, unitPrice: note.amount, total: note.amount }],
  }, customer, invoice.date);

  const save = async () => {
    if (!invoice.customerId) { toast.error('La factura no tiene cliente.'); return; }
    setSaving(true);
    try {
      await customerDebitNotesService.create({ number: form.number.trim(), customerId: invoice.customerId, invoiceId: invoice.id, date: form.date, concept: form.concept.trim(), amount: total, settlement: 'RECEIVABLE', creditAccountId: form.creditAccountId || undefined });
      toast.success('Nota de débito registrada: quedó sumada al saldo del cliente');
      setForm({ ...form, number: '', concept: '', amount: '', creditAccountId: '' });
      await invalidateTenantQueries(client);
      await notes.refetch();
    } catch (error) { toast.error(errorMessage(error)); } finally { setSaving(false); }
  };
  return (
    <>
      <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => setOpen(true)} data-no-action-lock><FilePlus2 className="size-3.5" aria-hidden="true" />Nota de débito</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] max-w-xl overflow-y-auto" data-no-action-lock>
          <DialogHeader>
            <DialogTitle>Notas de débito de la factura {invoice.number}</DialogTitle>
            <DialogDescription>Registre el cargo que el cliente le debe (por ejemplo la comisión del POS). Suma a su saldo y se genera el asiento: débito a la cuenta del cliente y crédito a la cuenta del cargo. Luego imprima el formato oficial.</DialogDescription>
          </DialogHeader>
          {canPerform('SALES_CREDIT_NOTES', 'create') && (
            <div className="space-y-2 rounded-xl border border-border/60 p-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0 space-y-1"><label className="block text-xs font-semibold">Número de la nota<Input value={form.number} onChange={(event) => setForm({ ...form, number: event.target.value })} className="mt-1 h-9" placeholder={options.data?.nextNumber ? `Del talonario (sigue ${options.data.nextNumber})` : 'Del talonario'} /></label><NumberAvailabilityFeedback check={numberCheck} hideAvailable /></div>
                <label className="block text-xs font-semibold">Fecha<DateField value={form.date} onChange={(date) => setForm({ ...form, date })} className="mt-1 h-9" placeholder="Fecha" title="Fecha" /></label>
                <label className="col-span-2 block text-xs font-semibold">Concepto del cargo<Input value={form.concept} onChange={(event) => setForm({ ...form, concept: event.target.value })} className="mt-1 h-9" placeholder="Ej. Comisión por pago con tarjeta" /></label>
                <label className="block text-xs font-semibold">Monto<Input type="number" min="0" step="0.01" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} className="mt-1 h-9"  currencyPrecision/></label>
              </div>
              <p className="text-[11px] text-muted-foreground">Queda como saldo pendiente del cliente (no modifica la factura) hasta que se pague en Pagos Recibidos.</p>
              {mustChooseAccount && <div className="min-w-0 space-y-1">
                <p className="text-xs font-semibold">Cuenta del cargo</p>
                <Combobox ariaLabel="Cuenta del cargo" value={form.creditAccountId} onChange={(creditAccountId) => setForm({ ...form, creditAccountId })} placeholder="Seleccione la cuenta"
                  options={chargeAccounts.map((account) => ({ label: `${account.code} — ${account.name}`, value: account.id }))} />
              </div>}
              {chargeAccounts.length === 1 && <p className="text-[11px] text-muted-foreground">Cuenta del cargo: {chargeAccounts[0].code} — {chargeAccounts[0].name}</p>}
              {chargeAccounts.length === 0 && !bankOptional && <AccountingAccountSelect searchable label="Cuenta del crédito (opcional)" required={false} placeholder="Predeterminada: comisiones bancarias" value={form.creditAccountId} onChange={(creditAccountId) => setForm({ ...form, creditAccountId })} />}
              {bankOptional && <p className="text-[11px] text-muted-foreground">Pendiente de conciliación contable: el asiento queda en borrador para contabilidad.</p>}
              <Button type="button" onClick={() => void save()} disabled={saving || !ready}>{saving ? 'Registrando…' : 'Registrar nota de débito'}</Button>
            </div>
          )}
          <div className="space-y-2">
            <p className="text-xs font-bold">Notas registradas en esta factura</p>
            {(notes.data || []).map((note) => (
              <div key={note.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-3 text-xs ${note.status === 'CANCELLED' ? 'opacity-50' : ''}`}>
                <div><p className="font-bold">{note.number} · {formatCurrencyAmount(note.amount, note.currency || invoice.currency || 'NIO')}</p><p className="text-muted-foreground">{note.concept}{note.status === 'CANCELLED' ? ` · ANULADA (${note.cancelReason})` : ''}{note.pendingCollection ? Number(note.collectedAmount) > 0 ? ` · ABONADA ${formatCurrencyAmount(Number(note.collectedAmount), note.currency || 'NIO')}, saldo ${formatCurrencyAmount(Number(note.balance), note.currency || 'NIO')} (se cobra en Pagos Recibidos)` : ' · PENDIENTE DE COBRO (se cobra en Pagos Recibidos)' : note.collectedAt ? ` · Pagada ${String(note.collectedAt).slice(0, 10)}` : ''}</p></div>
                {note.status === 'ACTIVE' && (
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <DinicoFormButton kind="note" data={printable(note)} />
                    <RequestOrderCancellationButton documentType="DEBIT_NOTE" documentId={note.id} documentNumber={note.number} />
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
