import { useQuery } from '@tanstack/react-query';
import { FileMinus2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { customerDebitNotesService } from '../../services/customer-debit-notes.service';
import { invoicesService } from '../../services/ventas.service';

/** Notas de crédito aplicadas y de débito de una factura, con los productos afectados. La factura no cambia. */
export function LinkedCreditNotes({ invoiceId, formatAmount, formatDate, enabled = true }: {
  invoiceId: string; formatAmount: (amount: number, currency?: string, rate?: number) => string; formatDate: (date: string) => string; enabled?: boolean;
}) {
  const { user, canPerform } = useAuth();
  const settings = useSalesGeneralSettings();
  const lossNotes = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const active = enabled && Boolean(invoiceId) && (settings.data?.creditNoteDetailEnabled === true || lossNotes);
  const tenantId = user?.tenantId || user?.clientTenantId;
  const invoiceQuery = useQuery({
    queryKey: ['sales', 'invoice-credit-notes', tenantId, invoiceId],
    queryFn: ({ signal }) => invoicesService.getById(invoiceId, signal),
    enabled: active,
  });
  const debitQuery = useQuery({
    queryKey: ['sales', 'invoice-debit-notes', tenantId, invoiceId],
    queryFn: ({ signal }) => customerDebitNotesService.list({ invoiceId }, signal),
    enabled: active && canPerform('SALES_CREDIT_NOTES', 'view'),
  });
  const invoice = invoiceQuery.data as any;
  const rows = [
    ...((invoice?.salesReturns || []) as any[]).map((note) => ({
      id: note.id, number: note.number, date: note.date, amount: -Number(note.appliedToInvoice || note.total || 0), reason: note.reason,
      kind: note.kind === 'LOSS' ? 'Pérdida' : note.items?.length ? 'Devolución' : note.priceAdjustments?.length ? 'Descuento de precio' : 'Descuento',
      details: note.priceAdjustments?.length
        ? note.priceAdjustments.map((line: any) => `${line.description}: ${line.quantity} de ${formatAmount(line.oldPrice, invoice.currency, invoice.exchangeRate)} a ${formatAmount(line.newPrice, invoice.currency, invoice.exchangeRate)}`)
        : (note.items || []).map((item: any) => `${item.description}: ${Number(item.quantity)} devuelto(s)`),
    })),
    ...(debitQuery.data || []).filter((note) => note.status !== 'CANCELLED').map((note: any) => ({
      id: note.id, number: note.number, date: note.date, amount: Number(note.amount), reason: note.concept, kind: 'Nota de débito',
      details: (note.priceAdjustments || []).map((line: any) => `${line.description}: ${line.quantity} de ${formatAmount(line.oldPrice, invoice?.currency, invoice?.exchangeRate)} a ${formatAmount(line.newPrice, invoice?.currency, invoice?.exchangeRate)}`),
    })),
  ];
  if (!active || (!invoiceQuery.isPending && !invoiceQuery.isError && rows.length === 0)) return null;
  return (
    <section className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.04] p-4" aria-label="Notas vinculadas">
      <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground"><FileMinus2 className="size-3.5" aria-hidden="true" /> Notas de crédito y débito</p>
      {invoiceQuery.isPending && <p className="mt-2 text-xs text-muted-foreground">Cargando notas…</p>}
      {(invoiceQuery.isError || debitQuery.isError) && <p role="alert" className="mt-2 text-xs text-destructive">No se pudieron cargar todas las notas.</p>}
      <ul className="mt-2 divide-y divide-border/50">
        {rows.map((row) => (
          <li key={row.id} className="min-w-0 py-2 first:pt-0 last:pb-0">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 break-words text-sm font-semibold"><span className="font-mono">{row.number}</span> · {row.kind}</p>
              <span className={`shrink-0 text-sm font-black tabular-nums ${row.amount < 0 ? 'text-rose-500' : 'text-orange-500'}`}>{row.amount < 0 ? '-' : '+'}{formatAmount(Math.abs(row.amount), invoice?.currency, invoice?.exchangeRate)}</span>
            </div>
            <p className="break-words text-[11px] text-muted-foreground">{formatDate(String(row.date))} · {row.reason}</p>
            {row.details.map((detail: string) => <p key={detail} className="break-words pl-3 text-[11px] text-muted-foreground">↳ {detail}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}
