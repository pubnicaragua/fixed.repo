import { NativeSelect } from '../organizacion/OrgBits';
import { Input } from '../ui/input';
import { formatCurrencyAmount } from '../../utils/currency';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import {
  WITHHOLDING_KIND_LABELS, WITHHOLDING_MODE_LABELS, computeWithholding, isWithholdingActive, parseWithholdingParts, splitWithheld,
  type WithholdingConfig, type WithholdingMode,
} from '../../utils/paymentWithholding';

/**
 * Retención del cliente en un cobro: «Sin retención» / «Con retención», porcentaje de Retención DGI y de
 * Retención IMI (cada uno de 1 a 100, pueden aplicarse a la vez) y si el monto ingresado es «No deducido»
 * (la retención se calcula sobre él) o «Deducido» (ya viene neto).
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
  // Interruptor general de Ventas → Configuraciones generales: apagado = no se muestran ni se registran retenciones.
  const settingsQuery = useSalesGeneralSettings();
  const parts = parseWithholdingParts(value);
  const touched = value.percent !== '' || (value.imiPercent ?? '') !== '';
  const invalid = value.enabled && touched && parts === null;
  const breakdown = computeWithholding(entered, value);
  const showPreview = isWithholdingActive(value) && entered > 0;
  const previewParts = showPreview ? splitWithheld(breakdown.withheld, value) : [];
  const fmtPercent = (percent: number) => `${Number(percent.toFixed(4))}%`;
  if (settingsQuery.data?.paymentWithholdingsEnabled !== true) return null;
  return (
    <div className="min-w-0 space-y-2 rounded-xl border border-border/60 bg-muted/10 p-3" data-testid={`${idPrefix}-fields`}>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem_minmax(0,1fr)] sm:items-end">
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
            DGI
            <div className="relative mt-1">
              <Input
                type="number" inputMode="decimal" min={1} max={100} step="0.01" placeholder="0"
                aria-label="Porcentaje de retención DGI" aria-invalid={invalid || undefined}
                value={value.percent} disabled={disabled}
                onChange={(event) => onChange({ ...value, percent: event.target.value })}
                className="h-9 pr-7"
              />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
            </div>
          </label>
          <label className="min-w-0 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            IMI
            <div className="relative mt-1">
              <Input
                type="number" inputMode="decimal" min={1} max={100} step="0.01" placeholder="0"
                aria-label="Porcentaje de retención IMI" aria-invalid={invalid || undefined}
                value={value.imiPercent ?? ''} disabled={disabled}
                onChange={(event) => onChange({ ...value, imiPercent: event.target.value })}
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
        {value.mode === 'DEDUCTED'
          ? 'Cada porcentaje debe estar entre 1 y 100, y la suma de DGI e IMI debe ser menor que 100.'
          : 'Cada porcentaje debe estar entre 1 y 100, y la suma de DGI e IMI no puede pasar de 100.'}
      </p>}
      {value.enabled && !touched && <p className="text-[11px] text-muted-foreground">Indica el porcentaje de Retención DGI, de Retención IMI o de ambas.</p>}
      {showPreview && <dl className="space-y-1 border-t border-border/50 pt-2 text-xs tabular-nums" data-testid={`${idPrefix}-preview`}>
        <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Aplicado a la factura</dt><dd className="font-bold">{formatCurrencyAmount(breakdown.applied, currency)}</dd></div>
        {previewParts.map((part) => (
          <div key={part.kind} className="flex items-center justify-between gap-3"><dt className="font-bold text-amber-700 dark:text-amber-400">{WITHHOLDING_KIND_LABELS[part.kind]} {fmtPercent(part.percent)}</dt><dd className="font-bold text-amber-700 dark:text-amber-400">− {formatCurrencyAmount(part.amount, currency)}</dd></div>
        ))}
        <div className="flex items-center justify-between gap-3 border-t border-border/50 pt-1"><dt className="font-black uppercase tracking-widest text-muted-foreground">Cobrado (recibes)</dt><dd className="font-black text-primary">{formatCurrencyAmount(breakdown.received, currency)}</dd></div>
      </dl>}
    </div>
  );
}
