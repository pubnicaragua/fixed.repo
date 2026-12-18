import { useState } from 'react';
import { Printer } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Switch } from '../ui/switch';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { DEFAULT_RECONCILIATION_PRINT_CONFIG, salesGeneralSettingsService, type ReconciliationPrintConfig } from '../../services/ventas.service';
import { salesGeneralSettingsQueryKey } from '../../hooks/useSalesGeneralSettings';

type BooleanKey = { [K in keyof ReconciliationPrintConfig]: ReconciliationPrintConfig[K] extends boolean ? K : never }[keyof ReconciliationPrintConfig];

const FIELDS: Array<{ key: BooleanKey; label: string; hint: string }> = [
  { key: 'showCompanyName', label: 'Nombre de la empresa', hint: 'Encabezado del comprobante.' },
  { key: 'showCustomer', label: 'Cliente', hint: 'Nombre del cliente conciliado.' },
  { key: 'showStatus', label: 'Estado', hint: 'Vigente o anulada junto a la fecha.' },
  { key: 'showNotes', label: 'Notas', hint: 'Las notas escritas al conciliar.' },
  { key: 'showOrigin', label: 'Origen del saldo', hint: 'Anticipo o nota de crédito que se usó.' },
  { key: 'showExchangeRate', label: 'Tasa de cambio', hint: 'La tasa con la que se ingresó cada documento.' },
  { key: 'showOriginalAmounts', label: 'Equivalente en moneda base', hint: 'Columna con el monto convertido a la moneda base.' },
  { key: 'showPaymentNumber', label: 'Número del cobro generado', hint: 'El recibo PAG que originó cada aplicación.' },
  { key: 'showSignatures', label: 'Líneas de firma', hint: 'Elaborado por / Recibido por (cliente).' },
];

/** Qué muestra el comprobante imprimible de las conciliaciones. Aplica a toda la empresa. */
export function ConfiguracionComprobanteConciliacion({ config, disabled }: { config?: ReconciliationPrintConfig; disabled?: boolean }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = user?.clientTenantId || user?.tenantId;
  const saved = config || DEFAULT_RECONCILIATION_PRINT_CONFIG;
  const [draft, setDraft] = useState<ReconciliationPrintConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const current = draft || saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const update = (changes: Partial<ReconciliationPrintConfig>) => setDraft({ ...current, ...changes });

  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const next = await salesGeneralSettingsService.save({ reconciliationPrintConfig: current });
      queryClient.setQueryData(salesGeneralSettingsQueryKey(tenantId), next);
      setDraft(null);
      toast.success('Se guardó el comprobante de conciliación para toda la empresa.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar el comprobante de conciliación.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2"><Printer className="size-4 text-primary" /><CardTitle className="text-base">Comprobante de conciliación</CardTitle></div>
        <p className="text-sm text-muted-foreground">Define qué se muestra al imprimir una conciliación. El cambio aplica a todos los usuarios de la empresa.</p>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map((field) => (
            <div key={field.key} className="flex items-start justify-between gap-3 rounded-xl border border-border/50 p-3">
              <div className="min-w-0">
                <label htmlFor={`recon-print-${field.key}`} className="cursor-pointer text-sm font-semibold">{field.label}</label>
                <p className="text-xs text-muted-foreground">{field.hint}</p>
              </div>
              <Switch id={`recon-print-${field.key}`} checked={current[field.key]} disabled={disabled || saving} onCheckedChange={(value) => update({ [field.key]: value })} aria-label={field.label} />
            </div>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1.5 sm:col-span-1">
            <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tamaño de papel</span>
            <select value={current.paperSize} disabled={disabled || saving} onChange={(event) => update({ paperSize: event.target.value as ReconciliationPrintConfig['paperSize'] })} aria-label="Tamaño de papel" className="h-10 w-full rounded-xl border border-border/50 bg-background/50 px-3 text-sm">
              <option value="A4">A4</option><option value="LETTER">Carta</option><option value="HALF_LETTER">Media carta</option>
            </select>
          </label>
          <label className="space-y-1.5 sm:col-span-1">
            <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Texto de encabezado</span>
            <Input value={current.headerText} maxLength={300} disabled={disabled || saving} onChange={(event) => update({ headerText: event.target.value })} placeholder="Ej. RUC, dirección, teléfono" aria-label="Texto de encabezado" className="h-10" />
          </label>
          <label className="space-y-1.5 sm:col-span-1">
            <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Texto al pie</span>
            <Input value={current.footerText} maxLength={300} disabled={disabled || saving} onChange={(event) => update({ footerText: event.target.value })} placeholder="Ej. Documento de uso interno" aria-label="Texto al pie" className="h-10" />
          </label>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {dirty && <Button type="button" variant="outline" onClick={() => setDraft(null)} disabled={saving}>Descartar cambios</Button>}
          <Button type="button" onClick={() => void save()} disabled={!dirty || saving || disabled}>{saving ? 'Guardando…' : 'Guardar comprobante'}</Button>
        </div>
      </CardContent>
    </Card>
  );
}
