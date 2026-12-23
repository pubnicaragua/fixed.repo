import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import type { CustomerDebitNote } from '../../services/customer-debit-notes.service';
import type { Invoice } from '../../types';
import { Badge } from '../ui/badge';
import { RequestOrderCancellationButton } from '../ui/OrderCancellation';
import { DINICO_FORMS_FEATURE, DinicoFormButton } from './dinico/DinicoFormButton';
import { noteFormData } from './dinico/formData';

/** Pestaña del detalle de factura: cada nota de débito con su estado, sus recibos y la impresión. Se cobra en Pagos Recibidos. */
export function InvoiceDebitNotes({ invoice, notes, formatAmount, formatDate }: {
  invoice: Invoice; notes: CustomerDebitNote[]; formatAmount: (amount: number, currency?: string) => string; formatDate: (date: string) => string;
}) {
  const printable = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const customer = { ...(invoice.customer || {}), name: (invoice as any).customCustomerName || invoice.customer?.name || '' };
  const printData = (note: CustomerDebitNote) => noteFormData('debit', {
    number: note.number, date: String(note.date).slice(0, 10), currency: note.currency || invoice.currency || 'NIO', invoice: { number: invoice.number },
    items: [{ description: note.concept, quantity: 1, unitPrice: note.amount, total: note.amount }],
  }, customer as any, invoice.date);

  return (
    <ul className="space-y-3">
      {notes.map((note) => {
        // Las que se registraron directo a banco o caja ya entraron cobradas.
        const paid = Boolean(note.collectedAt) || (note.settlement !== 'RECEIVABLE' && !note.pendingCollection);
        const collected = Number(note.collectedAmount || 0);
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
              {paid
                ? <Badge className="border-none bg-emerald-500/10 text-[10px] font-black text-emerald-700">Pagada{note.collectedAt ? ` · ${formatDate(String(note.collectedAt))}` : ''}</Badge>
                : <Badge className="border-none bg-amber-500/10 text-[10px] font-black text-amber-700">{collected > 0 ? `Abonada ${formatAmount(collected, note.currency)} · saldo ${formatAmount(Number(note.balance ?? note.amount), note.currency)}` : 'Pendiente de pago'}</Badge>}
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                {printable && <DinicoFormButton kind="note" data={printData(note)} />}
                <RequestOrderCancellationButton documentType="DEBIT_NOTE" documentId={note.id} documentNumber={note.number} />
              </div>
            </div>
            {(note.receipts?.length ?? 0) > 0 && (
              <ul className="space-y-1 border-t border-border/50 pt-2 text-xs text-muted-foreground">
                {note.receipts!.map((receipt) => (
                  <li key={receipt.id} className="flex flex-wrap justify-between gap-2"><span>Recibo {receipt.number} · {formatDate(String(receipt.date))}</span><span className="font-bold tabular-nums">{formatAmount(receipt.amount, note.currency)}</span></li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
