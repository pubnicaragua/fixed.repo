import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Ticket } from 'lucide-react';
import { salesReturnsService } from '../../services/ventas.service';
import { useAuth } from '../../contexts/AuthContext';
import { formatCurrencyAmount } from '../../utils/currency';
import type { SalesReturn } from '../../types';

type CreditRow = SalesReturn & { appliedToInvoice?: number; currency?: string; invoiceId?: string | null };

const remainingOf = (row: CreditRow) => Math.max(0, Math.round((Number(row.total || 0) - Number(row.appliedToInvoice || 0)) * 100) / 100);
const isCoupon = (row: CreditRow) => !row.invoiceId && !row.invoice && !row.items?.length;

/**
 * Fila desplegable con los cupones y notas de crédito del cliente que aún tienen saldo (en el orden en que se usan),
 * y los cupones que todavía no se pueden usar porque no se han aplicado.
 */
export function CustomerCouponRow({ customerId, hint }: { customerId?: string | null; hint?: string }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['sales', 'customer-coupons', user?.tenantId, customerId],
    queryFn: async ({ signal }) => {
      const response = await salesReturnsService.getAll({ customerId: String(customerId), page: 1, pageSize: 200 }, signal) as unknown as CreditRow[] | { data?: CreditRow[] };
      return Array.isArray(response) ? response : response?.data || [];
    },
    enabled: Boolean(customerId),
  });
  const rows = query.data || [];
  const available = rows.filter((row) => String(row.status).toUpperCase() === 'APPLIED' && remainingOf(row) > 0.01)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const pending = rows.filter((row) => ['DRAFT', 'APPROVED'].includes(String(row.status).toUpperCase()) && isCoupon(row));
  if (!available.length && !pending.length) return null;

  return (
    <details className="group rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] text-xs" data-testid="customer-coupon-row">
      <summary className="flex cursor-pointer list-none items-center gap-2 p-3 font-bold">
        <Ticket className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
        <span className="min-w-0 flex-1">Cupones y notas de crédito · {available.length} disponible{available.length === 1 ? '' : 's'}{pending.length ? ` · ${pending.length} sin aplicar` : ''}</span>
        <ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <ul className="space-y-1.5 border-t border-emerald-500/20 p-3">
        {available.map((row) => <li key={row.id} className="flex justify-between gap-3">
          <span className="min-w-0 break-words"><b className="font-mono">{row.number}</b> · {isCoupon(row) ? 'Cupón' : 'Nota de crédito'}{row.reason ? ` · ${row.reason}` : ''}</span>
          <b className="shrink-0 tabular-nums">{formatCurrencyAmount(remainingOf(row), row.currency || 'NIO')}</b>
        </li>)}
        {pending.map((row) => <li key={row.id} className="flex justify-between gap-3 text-muted-foreground">
          <span className="min-w-0 break-words"><b className="font-mono">{row.number}</b> · Cupón sin aplicar: apruébalo y aplícalo en Notas de Crédito para poder usarlo</span>
          <span className="shrink-0 tabular-nums">{formatCurrencyAmount(Number(row.total || 0), row.currency || 'NIO')}</span>
        </li>)}
        {hint && available.length > 0 && <li className="text-[11px] text-muted-foreground">{hint}</li>}
      </ul>
    </details>
  );
}
