import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { invoicesService, salesReturnsService } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { invalidateTenantQueries } from '../../hooks/useTenantQuery';
import { formatCurrencyAmount } from '../../utils/currency';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Combobox } from '../ui/Combobox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

const rowsOf = (response: any): any[] => (Array.isArray(response) ? response : response?.data || []);
const pendingBalance = (invoice: any) => Math.max(0, Math.round((Number(invoice?.total || 0) - Number(invoice?.amountPaid || 0)) * 100) / 100);
const isCouponNote = (note: any) => !note.kind && !note.invoiceId && !note.items?.length;
const typeLabel = (note: any) => note.kind === 'LOSS' ? 'Pérdida' : note.kind === 'DISCOUNT' ? 'Descuento'
  : isCouponNote(note) ? 'Cupón' : note.items?.length ? 'Devolución' : 'Descuento';

/** Notas de crédito aprobadas y sin aplicar del cliente, para aplicarlas desde el cobro eligiendo la factura. */
export function PendingCreditNotes({ customerIds, onApplied }: { customerIds: string[]; onApplied: () => void }) {
  const { user, canPerform } = useAuth();
  const client = useQueryClient();
  const [selected, setSelected] = useState<any | null>(null);
  const [invoiceId, setInvoiceId] = useState('');
  const [saving, setSaving] = useState(false);
  const notesQuery = useQuery({
    queryKey: ['sales', 'payment-pending-credit-notes', user?.tenantId, customerIds.join(',')],
    queryFn: async ({ signal }) => (await Promise.all(customerIds.map((customerId) =>
      salesReturnsService.getAll({ customerId, status: 'APPROVED', page: 1, pageSize: 200 } as any, signal)))).flatMap(rowsOf),
    enabled: customerIds.length > 0 && canPerform('SALES_RETURNS', 'read'),
  });
  // Sin factura propia la elige quien cobra; con ella, la nota solo puede ir a esa.
  const chooses = Boolean(selected) && !selected.invoiceId;
  const invoicesQuery = useQuery({
    queryKey: ['sales', 'credit-note-target-invoices', user?.tenantId, selected?.customerId],
    queryFn: async ({ signal }) => rowsOf(await invoicesService.getAll({ customerId: selected.customerId, page: 1, pageSize: 500 } as any, signal)),
    enabled: chooses,
  });
  const invoices = (invoicesQuery.data || []).filter((invoice) => !['DRAFT', 'CANCELLED', 'VOIDED'].includes(String(invoice.status || '').toUpperCase())
    && String(invoice.currency || '').toUpperCase() === String(selected?.currency || '').toUpperCase()
    && pendingBalance(invoice) + 0.001 >= Number(selected?.total || 0));
  const notes = notesQuery.data || [];
  const close = () => { setSelected(null); setInvoiceId(''); };

  const apply = async (target?: string) => {
    setSaving(true);
    try {
      await salesReturnsService.process(selected.id, undefined, target);
      toast.success(target || selected.invoiceId ? 'Nota aplicada a la factura' : 'Cupón aplicado: quedó como saldo a favor');
      close();
      await invalidateTenantQueries(client);
      await client.invalidateQueries({ queryKey: ['sales'] });
      onApplied();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo aplicar la nota de crédito');
    } finally { setSaving(false); }
  };

  if (notesQuery.isError) return <p role="alert" className="text-xs text-destructive">No se pudieron cargar las notas de crédito por aplicar.</p>;
  if (!notes.length) return null;

  return (
    <Card className="rounded-2xl border-amber-500/30" data-testid="pending-credit-notes">
      <CardContent className="space-y-3 p-6">
        <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Notas de crédito por aplicar</p>
        <ul className="space-y-2">
          {notes.map((note) => (
            <li key={note.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 p-3 text-xs">
              <div className="min-w-0 break-words">
                <p className="font-bold"><span className="font-mono">{note.number}</span> · {typeLabel(note)} · {formatCurrencyAmount(Number(note.total || 0), note.currency || 'NIO')}</p>
                <p className="text-muted-foreground">{note.invoice?.number ? `Para la factura ${note.invoice.number}` : 'Sin factura'}{note.reason ? ` · ${note.reason}` : ''}</p>
              </div>
              {canPerform('SALES_RETURNS', 'process') && <Button type="button" size="sm" variant="outline" className="shrink-0 rounded-xl text-xs" onClick={() => { setSelected(note); setInvoiceId(''); }}>Aplicar</Button>}
            </li>
          ))}
        </ul>
      </CardContent>
      <Dialog open={Boolean(selected)} onOpenChange={(open) => { if (!open && !saving) close(); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aplicar {selected?.number}</DialogTitle>
            <DialogDescription>{selected ? `${typeLabel(selected)} por ${formatCurrencyAmount(Number(selected.total || 0), selected.currency || 'NIO')}. ${chooses ? 'Elija la factura que se rebaja.' : `Se aplica a la factura ${selected.invoice?.number || 'de la nota'}.`}` : ''}</DialogDescription>
          </DialogHeader>
          {chooses && <>
            <Combobox ariaLabel="Factura a la que se aplica" placeholder={invoicesQuery.isFetching ? 'Cargando facturas…' : 'Seleccionar factura'} value={invoiceId} onChange={setInvoiceId}
              options={invoices.map((invoice) => ({ value: invoice.id, label: `${invoice.number} — saldo ${formatCurrencyAmount(pendingBalance(invoice), invoice.currency || 'NIO')}` }))} />
            {invoicesQuery.isError && <p role="alert" className="text-xs text-destructive">No se pudieron cargar las facturas.</p>}
            {!invoicesQuery.isFetching && !invoicesQuery.isError && invoices.length === 0 && <p className="text-xs text-muted-foreground">No hay facturas en esta moneda con saldo suficiente.</p>}
          </>}
          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={saving} onClick={close}>Cancelar</Button>
            {selected && isCouponNote(selected) && <Button type="button" variant="outline" disabled={saving} onClick={() => void apply()}>Dejar como saldo a favor</Button>}
            <Button type="button" disabled={saving || (chooses && !invoiceId)} onClick={() => void apply(chooses ? invoiceId : undefined)}>{saving ? 'Aplicando…' : 'Aplicar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
