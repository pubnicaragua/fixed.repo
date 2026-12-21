import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import { Badge } from '../ui/badge';
import { useAuth } from '../../contexts/AuthContext';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { reconciliationsService } from '../../services/ventas.service';
import { reconciliationModeLabel, reconciliationStatusLabel } from '../../utils/reconciliationExport';

/** Conciliaciones aplicadas a una factura: de qué anticipo o saldo salió cada monto y qué cobro generó. */
export function LinkedReconciliations({ invoiceId, formatAmount, formatDate, enabled = true }: {
  invoiceId: string; formatAmount: (amount: number, currency?: string, rate?: number) => string; formatDate: (date: string) => string; enabled?: boolean;
}) {
  const { user, canPerform } = useAuth();
  const settings = useSalesGeneralSettings();
  const active = enabled && Boolean(invoiceId) && settings.data?.reconciliationsEnabled === true && canPerform('SALES_PAYMENTS', 'read');
  const query = useQuery({
    queryKey: ['sales', 'reconciliations', 'by-invoice', user?.tenantId || user?.clientTenantId, invoiceId],
    queryFn: ({ signal }) => reconciliationsService.getAll({ invoiceId, page: 1, pageSize: 50 } as any, signal),
    enabled: active,
  });
  const rows = query.data?.data || [];
  if (!active || (!query.isPending && !query.isError && rows.length === 0)) return null;
  return (
    <section className="rounded-2xl border border-violet-500/20 bg-violet-500/[0.04] p-4" aria-label="Conciliaciones vinculadas">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground"><ArrowLeftRight className="size-3.5" aria-hidden="true" /> Conciliaciones</p>
        {!query.isPending && <span className="text-[10px] font-black text-primary">{rows.length} registro{rows.length === 1 ? '' : 's'}</span>}
      </div>
      {query.isPending && <p className="mt-2 text-xs text-muted-foreground">Cargando conciliaciones…</p>}
      {query.isError && <p role="alert" className="mt-2 text-xs text-destructive">No se pudieron cargar las conciliaciones.</p>}
      <ul className="mt-2 divide-y divide-border/50">
        {rows.map((row) => {
          const lines = row.lines.filter((line) => line.invoiceId === invoiceId);
          const voided = row.status !== 'ACTIVE';
          return (
            <li key={row.id} className="min-w-0 py-2 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold"><span className="font-mono">{row.number}</span>
                  {voided && <Badge className="border-none bg-rose-500/10 px-1.5 py-0 text-[9px] font-black uppercase text-rose-700 dark:text-rose-300">{reconciliationStatusLabel(row.status)}</Badge>}
                </p>
                <span className="text-[11px] text-muted-foreground">{formatDate(row.date)}</span>
              </div>
              <ul className="mt-1 space-y-1">
                {lines.map((line) => (
                  <li key={line.id} className="flex min-w-0 flex-wrap items-start justify-between gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span className="min-w-0 break-words">
                      Origen: <b className="font-mono text-foreground">{line.sourceNumber || 'Notas de crédito / saldo de apertura'}</b>
                      {line.sourceDate ? ` · ${formatDate(String(line.sourceDate))}` : ''}
                      {line.sourceAmount != null ? ` · recibido ${formatAmount(line.sourceAmount, line.sourceCurrency || line.currency)}` : ''}
                      {` · ${reconciliationModeLabel(line.mode)}`}
                      {line.paymentNumber ? ` · cobro ${line.paymentNumber}` : ''}
                    </span>
                    <span className={`shrink-0 text-sm font-black tabular-nums ${voided ? 'text-muted-foreground line-through' : 'text-violet-600 dark:text-violet-400'}`}>{formatAmount(line.amount, line.currency, line.exchangeRate)}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
