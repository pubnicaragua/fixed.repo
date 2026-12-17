import { NativeSelect } from '../organizacion/OrgBits';
import { Input } from '../ui/input';
import { formatCurrencyAmount } from '../../utils/currency';
import {
  WITHHOLDING_MODE_LABELS, computeWithholding, isWithholdingActive, parseWithholdingPercent,
  type WithholdingConfig, type WithholdingMode,
} from '../../utils/paymentWithholding';

/**
 * Retención del cliente en un cobro: «Sin retención» / «Con retención», porcentaje (1–100) y si el
 * monto ingresado es «No deducido» (la retención se calcula sobre él) o «Deducido» (ya viene neto).
 * Compartido por todos los diálogos que registran cobros de ventas.
 */
export function PaymentWithholdingFields({ value, onChange, entered, currency, disabled, idPrefix = 'withholding' }: {
  value: WithholdingConfig;
  onChange: (next: WithholdingConfig) => void;
  /** Monto que el usuario ingresó en el cobro (suma de sus líneas de dinero). */
  entered: number;
  currency?: string;
  disabled?: boolean;
  idPrefix?: string;
}) {
  const percent = parseWithholdingPercent(value);
  const invalid = value.enabled && value.percent !== '' && percent === null;
  const breakdown = computeWithholding(entered, value);
  const showPreview = isWithholdingActive(value) && entered > 0;
  return (
    <div className="min-w-0 space-y-2 rounded-xl border border-border/60 bg-muted/10 p-3" data-testid={`${idPrefix}-fields`}>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] sm:items-end">
        <label className="min-w-0 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
          Retención
          <NativeSelect
            aria-label="Retención del cobro"
            value={value.enabled ? 'YES' : 'NO'}
            disabled={disabled}
            onChange={(event) => onChange({ ...value, enabled: event.target.value === 'YES' })}
            className="mt-1 h-9"
          >
            <option value="NO">Sin retención</option>
            <option value="YES">Con retención</option>
          </NativeSelect>
        </label>
        {value.enabled && <>
          <label className="min-w-0 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Porcentaje
            <div className="relative mt-1">
              <Input
                type="number" inputMode="decimal" min={1} max={100} step="0.01"
                aria-label="Porcentaje de retención" aria-invalid={invalid || undefined}
                value={value.percent} disabled={disabled}
                onChange={(event) => onChange({ ...value, percent: event.target.value })}
                className="h-9 pr-7"
              />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
            </div>
          </label>
          <label className="min-w-0 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            Monto ingresado
            <NativeSelect
              aria-label="El monto ingresado es deducido o no deducido"
              value={value.mode} disabled={disabled}
              onChange={(event) => onChange({ ...value, mode: event.target.value as WithholdingMode })}
              className="mt-1 h-9"
            >
              <option value="ON_ENTERED">{WITHHOLDING_MODE_LABELS.ON_ENTERED}</option>
              <option value="DEDUCTED">{WITHHOLDING_MODE_LABELS.DEDUCTED}</option>
            </NativeSelect>
          </label>
        </>}
      </div>
      {invalid && <p role="alert" className="text-[11px] font-semibold text-destructive">
        {value.mode === 'DEDUCTED' ? 'El porcentaje debe estar entre 1 y menos de 100.' : 'El porcentaje debe estar entre 1 y 100.'}
      </p>}
      {showPreview && <dl className="space-y-1 border-t border-border/50 pt-2 text-xs tabular-nums" data-testid={`${idPrefix}-preview`}>
        <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Aplicado a la factura</dt><dd className="font-bold">{formatCurrencyAmount(breakdown.applied, currency)}</dd></div>
        <div className="flex items-center justify-between gap-3"><dt className="font-bold text-amber-700 dark:text-amber-400">Retención {percent !== null ? `${Number(percent.toFixed(4))}%` : ''}</dt><dd className="font-bold text-amber-700 dark:text-amber-400">− {formatCurrencyAmount(breakdown.withheld, currency)}</dd></div>
        <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-1"><dt className="font-black uppercase tracking-widest text-muted-foreground">Cobrado (recibes)</dt><dd className="font-black text-primary">{formatCurrencyAmount(breakdown.received, currency)}</dd></div>
      </dl>}
    </div>
  );
}
