import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { formatCurrencyAmount } from '../../utils/currency';
import { splitFavorSurplus } from '../../utils/customerFavor';
import { Input } from '../ui/input';
import { CustomerCouponRow } from './CustomerCouponRow';
import { favorTerms } from '../../utils/favorTerminology';

type Line = { method: string; amount: number; currency?: any; exchangeRate?: number };

/**
 * El excedente de un cobro (efectivo incluido) se abona al cliente solo si la empresa activó «Excedente de cobros como anticipo».
 * Apagado, el efectivo da vuelto y el excedente de los demás medios se rechaza.
 */
export function useCustomerFavorSurplus() {
  return useSalesGeneralSettings().data?.excessPaymentAsAdvance === true;
}

/**
 * Check «Usar saldo a favor» (monto y moneda, sin pasar de lo disponible ni de lo que falta) y aviso del
 * sobrante que se abonará. El saldo usado se guarda como una línea de cobro CUSTOMER_BALANCE.
 */
export function CustomerFavorPanel<T extends Line>({ lines, onChange, availableBase, balanceBase, baseCurrency, globalRate, getBaseAmount, createLine, surplusAllowed, disabled, customerId }: {
  customerId?: string | null;
  lines: T[];
  onChange: (lines: T[]) => void;
  availableBase: number;
  balanceBase: number;
  baseCurrency: string;
  globalRate: number;
  getBaseAmount: (line: T) => number;
  createLine: (method: 'CASH' | 'CUSTOMER_BALANCE', amount: number, currency: 'NIO' | 'USD', exchangeRate: number) => T;
  surplusAllowed: boolean;
  disabled?: boolean;
}) {
  const favorLine = lines.find((line) => line.method === 'CUSTOMER_BALANCE');
  const others = lines.filter((line) => line.method !== 'CUSTOMER_BALANCE');
  const rateOf = (currency: string) => (currency === baseCurrency ? 1 : Number(globalRate || 1));
  // Se redondea hacia abajo para no pasar nunca de lo permitido.
  const fromBase = (amountBase: number, currency: string) => Math.floor((amountBase / (currency === baseCurrency ? 1 : rateOf(currency))) * 100 + 1e-6) / 100;
  const maxBase = Math.max(0, Math.min(availableBase, balanceBase));
  const currency = (favorLine?.currency || baseCurrency) as 'NIO' | 'USD';
  const surplus = surplusAllowed ? splitFavorSurplus(lines, balanceBase, getBaseAmount).surplusBase : 0;

  // Al cambiar el saldo usado, el primer medio de pago se ajusta para cubrir solo lo que falta.
  const apply = (amount: number, nextCurrency: 'NIO' | 'USD') => {
    const favor = createLine('CUSTOMER_BALANCE', amount, nextCurrency, rateOf(nextCurrency));
    const restBase = others.slice(1).reduce((sum, line) => sum + getBaseAmount(line), 0);
    const remainingBase = Math.max(0, balanceBase - getBaseAmount(favor) - restBase);
    const first = others[0] || createLine('CASH', 0, baseCurrency as 'NIO' | 'USD', 1);
    const firstCurrency = first.currency || baseCurrency;
    const adjusted = { ...first, amount: fromBase(remainingBase, firstCurrency) };
    onChange([...(remainingBase > 0.005 ? [adjusted] : []), ...others.slice(1), favor]);
  };
  const remove = () => {
    const restBase = others.slice(1).reduce((sum, line) => sum + getBaseAmount(line), 0);
    const first = others[0] || createLine('CASH', 0, baseCurrency as 'NIO' | 'USD', 1);
    onChange([{ ...first, amount: fromBase(Math.max(0, balanceBase - restBase), first.currency || baseCurrency) }, ...others.slice(1)]);
  };

  if (!(availableBase > 0.01 || favorLine || surplus > 0)) return <CustomerCouponRow customerId={customerId} />;
  return (
    <div className="space-y-2">
      <CustomerCouponRow customerId={customerId} hint={`Para usarlos marca «Usar ${favorTerms().term}»; se descuentan en este orden.`} />
      {(availableBase > 0.01 || favorLine) && (
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
            <input type="checkbox" className="size-4 shrink-0" checked={Boolean(favorLine)} disabled={disabled || (!favorLine && maxBase <= 0.01)}
              onChange={(event) => (event.target.checked ? apply(fromBase(maxBase, baseCurrency), baseCurrency as 'NIO' | 'USD') : remove())} />
            <span>Usar {favorTerms().term} · disponible {formatCurrencyAmount(availableBase, baseCurrency)}</span>
          </label>
          {favorLine && (
            <div className="mt-2 grid grid-cols-[1fr_8rem] gap-2">
              <Input type="number" min="0" step="0.01" aria-label={`Monto de ${favorTerms().term}`} disabled={disabled} value={favorLine.amount || ''}
                max={fromBase(maxBase, currency)}
                onChange={(event) => apply(Math.min(Math.max(0, Number(event.target.value) || 0), fromBase(maxBase, currency)), currency)} />
              <select aria-label={`Moneda del ${favorTerms().term}`} className="h-9 rounded-md border border-input bg-background px-2 text-xs" disabled={disabled} value={currency}
                onChange={(event) => {
                  const next = event.target.value as 'NIO' | 'USD';
                  apply(fromBase(Math.min(getBaseAmount(favorLine), maxBase), next), next);
                }}>
                <option value="NIO">Córdobas</option>
                <option value="USD">Dólares</option>
              </select>
              <p className="col-span-2 text-[10px] text-muted-foreground">Máximo: {formatCurrencyAmount(fromBase(maxBase, currency), currency)}</p>
            </div>
          )}
        </div>
      )}
      {surplus > 0 && (
        <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          {formatCurrencyAmount(surplus, baseCurrency)} de sobrante irá al {favorTerms().term} del cliente (no se da vuelto).
        </p>
      )}
    </div>
  );
}
