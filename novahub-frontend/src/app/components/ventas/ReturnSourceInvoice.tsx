import { useQuery } from '@tanstack/react-query';
import { invoicesService } from '../../services/ventas.service';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { formatDateOnly } from '../../utils/dateFormat';
import { formatQuantityNumber } from '../../utils/currency';

/** Factura origen dentro del detalle de una nota de crédito: sus montos y sus productos. */
export function ReturnSourceInvoice({ invoiceId }: { invoiceId: string }) {
  const { user } = useAuth();
  const { formatConvertedAmount } = useCurrency();
  const query = useQuery({
    queryKey: ['sales', 'return-source-invoice', user?.tenantId, invoiceId],
    queryFn: ({ signal }) => invoicesService.getById(invoiceId, signal),
  });

  if (query.isPending) return <p className="rounded-2xl border border-border/50 p-4 text-sm text-muted-foreground">Cargando la factura origen…</p>;
  if (query.isError || !query.data) return <p role="alert" className="rounded-2xl border border-border/50 p-4 text-sm text-destructive">No se pudo cargar la factura origen. <button type="button" className="underline" onClick={() => void query.refetch()}>Reintentar</button></p>;

  const invoice: any = query.data;
  const money = (value: unknown) => formatConvertedAmount(Number(value || 0), invoice.currency, invoice.exchangeRate);
  // Lo cubierto por notas de crédito ya aplicadas está dentro de amountPaid, pero no es dinero cobrado.
  const credited = ((invoice.salesReturns || []) as Array<{ appliedToInvoice?: number }>).reduce((sum, note) => sum + Number(note.appliedToInvoice || 0), 0);
  const balance = Math.max(0, Number(invoice.total || 0) - Number(invoice.amountPaid || 0));
  const items: any[] = invoice.items || [];
  const charges: Array<{ description?: string | null; amount?: number }> = [
    ...(invoice.extraCharges?.length ? invoice.extraCharges : Number(invoice.extraCostAmount) ? [{ description: invoice.extraCostDescription, amount: invoice.extraCostAmount }] : []),
    ...(Number(invoice.deliveryAmount) ? [{ description: invoice.deliveryDescription || 'Entrega', amount: invoice.deliveryAmount }] : []),
  ];
  const amounts: Array<[string, string]> = [
    ['Subtotal', money(invoice.subtotal)],
    ...(Number(invoice.discountAmount) ? [['Descuento de la factura', money(invoice.discountAmount)] as [string, string]] : []),
    ['IVA', money(invoice.taxAmount)],
    ['Total', money(invoice.total)],
    ...(credited > 0.005 ? [['Notas de crédito aplicadas', money(credited)] as [string, string]] : []),
    ['Pagado', money(Math.max(0, Number(invoice.amountPaid || 0) - credited))],
    ['Saldo pendiente', money(balance)],
  ];

  return (
    <section className="space-y-3 rounded-2xl border border-border/50 p-4" data-testid="return-source-invoice">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Factura origen {invoice.number || ''}</p>
        <span className="text-xs font-bold text-muted-foreground">{balance > 0.01 ? 'Pendiente de cobro' : 'Saldada'}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        Fecha: <strong className="text-foreground">{formatDateOnly(invoice.date)}</strong>
        {invoice.dueDate && <> · Vence: <strong className="text-foreground">{formatDateOnly(invoice.dueDate)}</strong></>}
      </p>
      <dl className="space-y-1 text-xs">
        {amounts.map(([label, value]) => <div key={label} className="flex justify-between gap-3"><dt className="text-muted-foreground">{label}</dt><dd className="font-bold tabular-nums">{value}</dd></div>)}
      </dl>
      <div className="border-t border-border/50 pt-3">
        <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Productos de la factura · {items.length}</p>
        <div className="divide-y divide-border/50">
          {items.map((item) => <div key={item.id} className="flex min-w-0 items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold">{item.description || 'Artículo sin descripción'}</p>
              <p className="text-xs text-muted-foreground">{formatQuantityNumber(Number(item.quantity || 0), true)} × {money(item.unitPrice)}</p>
            </div>
            <p className="shrink-0 text-sm font-black tabular-nums">{money(item.total)}</p>
          </div>)}
          {charges.map((charge, index) => <div key={`charge-${index}`} className="flex justify-between gap-3 py-2 text-sm"><span className="break-words">{charge.description || 'Cargo adicional'}</span><b className="shrink-0 tabular-nums">{money(charge.amount)}</b></div>)}
          {!items.length && !charges.length && <p className="text-sm text-muted-foreground">La factura no tiene productos registrados.</p>}
        </div>
      </div>
    </section>
  );
}
