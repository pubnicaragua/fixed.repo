import { useCallback, useEffect, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Switch } from '../ui/switch';
import { ConsecutivosView } from './ConsecutivosView';
import { CorregirDocumentosView } from './CorregirDocumentosView';
import type { OpenDocument } from './configuracion-numeracion';
import { getApiErrorMessage } from '../../services/api';
import { invoicesService, type SalesNumberingSettings } from '../../services/ventas.service';

type Policies = Awaited<ReturnType<typeof invoicesService.getNumberPolicies>>;

function SettingRow({ id, title, description, checked, disabled, onChange }: {
  id: string; title: string; description: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-4">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-semibold">{title}</span>
        <span className="mt-1 block text-sm leading-6 text-muted-foreground">{description}</span>
      </label>
      <Switch id={id} className="mt-1 shrink-0" checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

const TABS = [{ id: 'numeracion', label: 'Numeración' }, { id: 'consecutivos', label: 'Consecutivos' }, { id: 'corregir', label: 'Corregir documentos' }] as const;

export function ConfiguracionVentasView({ onOpenDocument }: { onOpenDocument: OpenDocument }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('numeracion');
  const [correction, setCorrection] = useState<{ type: string; number: string }>();
  const [settings, setSettings] = useState<SalesNumberingSettings | null>(null);
  const [policies, setPolicies] = useState<Policies>([]);
  const [prefixes, setPrefixes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {

    try {
      const [numbering, reuse, series] = await Promise.all([
        invoicesService.getNumberingSettings(),
        invoicesService.getNumberPolicies(),
        invoicesService.getSeriesConfiguration(),
      ]);
      setSettings(numbering);
      setPolicies(reuse);
      setPrefixes([...new Set(series.items.map((item) => item.prefix).filter(Boolean))]);
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo cargar la configuración de ventas.'));
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  const save = async (action: () => Promise<void>) => {
    setSaving(true);
    try {
      await action();
      toast.success('Configuración guardada.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo guardar la configuración.'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key: keyof SalesNumberingSettings, value: boolean) => save(async () => {
    setSettings(await invoicesService.saveNumberingSettings({ [key]: value }));
  });

  const toggleReuse = (prefix: string, allowReuse: boolean) => save(async () => {
    await invoicesService.saveNumberPolicy({ seriesKey: `INVOICE:GLOBAL:${prefix}`, allowReuse });
    setPolicies(await invoicesService.getNumberPolicies());
  });

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((item) => <Button key={item.id} size="sm" variant={tab === item.id ? 'default' : 'outline'} aria-pressed={tab === item.id} onClick={() => { setTab(item.id); setCorrection(undefined); }}>{item.label}</Button>)}
      </div>
      {tab === 'consecutivos' && <ConsecutivosView onOpenDocument={onOpenDocument} onCorrect={(type, number) => { setCorrection({ type, number }); setTab('corregir'); }} />}
      {tab === 'corregir' && <CorregirDocumentosView initial={correction} />}
      {tab === 'numeracion' && <Card className="max-w-3xl border-border/50 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Settings2 className="size-5 shrink-0 text-primary" /> Numeración de documentos</CardTitle>
          <p className="text-sm text-muted-foreground">Cada cambio se guarda al momento y aplica a los documentos nuevos; los ya numerados conservan su número.</p>
        </CardHeader>
        <CardContent>
          {error && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
              {error}<Button variant="outline" size="sm" onClick={() => { setError(''); void load(); }}>Reintentar</Button>
            </div>
          )}
          {!settings && !error && <p className="text-sm text-muted-foreground">Cargando…</p>}
          {settings && (
            <div className="divide-y divide-border/60">
              <SettingRow id="invoice-on-payment" title="Asignar el número de factura al registrar el pago"
                description="Activado: la factura queda sin número hasta su primer cobro o la aprobación del crédito. Desactivado: toma su número al crearse. Las ventas por Caja se numeran al momento en ambos casos."
                checked={settings.invoiceOnPayment} disabled={saving} onChange={(value) => void toggle('invoiceOnPayment', value)} />
              {prefixes.map((prefix) => (
                <SettingRow key={prefix} id={`reuse-${prefix}`}
                  title={prefixes.length > 1 ? `Utilizar números libres (sin usar y anulados) (serie ${prefix})` : 'Utilizar números libres (sin usar y anulados)'}
                  description="Activado: la siguiente factura toma el número libre más bajo (nunca usado, liberado o de una anulada, que queda como «número-ANUL»). Desactivado: sigue la numeración normal. Verifica antes que esos números no se hayan usado en papel o en otro sistema."
                  checked={Boolean(policies.find((policy) => policy.seriesKey === `INVOICE:GLOBAL:${prefix}`)?.allowReuse)}
                  disabled={saving} onChange={(value) => void toggleReuse(prefix, value)} />
              ))}
              <SettingRow id="quote-on-issue" title="Numerar cotizaciones al emitirlas"
                description="Activado: la cotización es un borrador sin número hasta que la emites."
                checked={settings.quoteOnIssue} disabled={saving} onChange={(value) => void toggle('quoteOnIssue', value)} />
              <SettingRow id="order-on-approval" title="Numerar órdenes de venta al aprobarlas"
                description="Activado: la orden no tiene número hasta que se aprueba."
                checked={settings.orderOnApproval} disabled={saving} onChange={(value) => void toggle('orderOnApproval', value)} />
            </div>
          )}
        </CardContent>
      </Card>}
    </div>
  );
}
