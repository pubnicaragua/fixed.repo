import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, FileCog, ListOrdered, Settings2, ShieldCheck } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Switch } from '../ui/switch';
import { ConsecutivosView } from './ConsecutivosView';
import type { OpenDocument } from './configuracion-numeracion';
import { getApiErrorMessage } from '../../services/api';
import { invoicesService, type SalesNumberingSettings } from '../../services/ventas.service';
import { numberingService } from './configuracion-numeracion';
import { InvoiceSeriesSettings } from './caja/InvoiceSeriesSettings';
import { ApprovalRequestsView } from './ApprovalRequestsView';

type Policies = Awaited<ReturnType<typeof invoicesService.getNumberPolicies>>;
type Task = 'home' | 'settings' | 'census' | 'series' | 'approvals';

const AUTOMATIC_SERIES = [
  { id: 'INVOICE', label: 'Facturas' },
  { id: 'ESTIMATE', label: 'Cotizaciones' },
  { id: 'SALES_ORDER', label: 'Órdenes de venta' },
  { id: 'PAYMENT_RECEIVED', label: 'Pagos recibidos' },
  { id: 'CREDIT_NOTE', label: 'Créditos' },
  { id: 'SALES_RETURN', label: 'Notas de crédito' },
] as const;

const FIXED_PREFIXES: Record<string, string> = {
  ESTIMATE: 'COT', SALES_ORDER: 'ORD', PAYMENT_RECEIVED: 'PAG', CREDIT_NOTE: 'NC', SALES_RETURN: 'DEV',
};

const SELECT = 'mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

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

export function ConfiguracionVentasView({ onOpenDocument }: { onOpenDocument: OpenDocument }) {
  const [task, setTask] = useState<Task>('home');
  const [settings, setSettings] = useState<SalesNumberingSettings | null>(null);
  const [policies, setPolicies] = useState<Policies>([]);
  const [prefixes, setPrefixes] = useState<string[]>([]);
  const [seriesType, setSeriesType] = useState<string>('INVOICE');
  const [seriesPrefix, setSeriesPrefix] = useState('');
  const [seriesMinimum, setSeriesMinimum] = useState('1');
  const [seriesMinimumReason, setSeriesMinimumReason] = useState('');
  const [listingMinimumReason, setListingMinimumReason] = useState('');
  const [loadedSeriesKey, setLoadedSeriesKey] = useState('');
  const [seriesSaving, setSeriesSaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const seriesKey = JSON.stringify([seriesType, seriesPrefix]);
  const seriesLoading = Boolean(seriesPrefix) && loadedSeriesKey !== seriesKey;

  const load = useCallback(async () => {
    try {
      const [numbering, reuse, series] = await Promise.all([
        invoicesService.getNumberingSettings(),
        invoicesService.getNumberPolicies(),
        invoicesService.getSeriesConfiguration(),
      ]);
      setSettings(numbering);
      setPolicies(reuse);
      const configuredPrefixes = [...new Set(series.items.map((item) => item.prefix).filter(Boolean))];
      setPrefixes(configuredPrefixes);
      setSeriesPrefix((current) => current || configuredPrefixes[0] || '');
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo cargar la configuración de ventas.'));
    }
  }, []);

  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  useEffect(() => {
    if (!seriesPrefix) return;
    let active = true;
    numberingService.getSeriesMinimum(seriesType, seriesPrefix)
      .then((result) => {
        if (!active) return;
        setSeriesMinimum(String(result.minimumValue));
        setLoadedSeriesKey(seriesKey);
      })
      .catch((err) => { if (active) toast.error(getApiErrorMessage(err, 'No se pudo cargar el mínimo de la serie.')); });
    return () => { active = false; };
  }, [seriesType, seriesPrefix, seriesKey]);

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

  const toggle = (key: 'invoiceOnPayment' | 'quoteOnIssue' | 'orderOnApproval', value: boolean) => save(async () => {
    setSettings(await invoicesService.saveNumberingSettings({ [key]: value }));
  });

  const prefixesForType = (type: string) => type === 'INVOICE' ? prefixes : [FIXED_PREFIXES[type]].filter(Boolean);

  const changeSeriesType = (type: string) => {
    setSeriesType(type);
    setSeriesPrefix(prefixesForType(type)[0] || '');
  };

  const saveSeriesMinimum = async () => {
    const value = Number(seriesMinimum);
    if (!Number.isSafeInteger(value) || value < 1 || value > 2147483647) {
      toast.error('El mínimo automático debe ser un entero entre 1 y 2147483647.');
      return;
    }
    setSeriesSaving(true);
    try {
      await numberingService.saveSeriesMinimum({ type: seriesType, prefix: seriesPrefix, minimumValue: value, reason: seriesMinimumReason.trim() });
      toast.success(`Solicitud para cambiar el mínimo de ${seriesPrefix} enviada a aprobación.`);
      setSeriesMinimumReason('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo guardar el mínimo de la serie.'));
    } finally {
      setSeriesSaving(false);
    }
  };

  const saveListingMinimum = async () => {
    const value = Number(settings?.listingMinimumValue);
    if (!Number.isSafeInteger(value) || value < 0 || value > 2147483647) {
      toast.error('El mínimo del listado debe ser un entero entre 0 y 2147483647.');
      return;
    }
    setSaving(true);
    try {
      await invoicesService.saveNumberingSettings({ listingMinimumValue: value, reason: listingMinimumReason.trim() });
      setListingMinimumReason('');
      toast.success('Solicitud de cambio del mínimo enviada a aprobación.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo solicitar el cambio del mínimo.'));
    } finally {
      setSaving(false);
    }
  };

  const tasks = [
    { id: 'settings' as const, icon: Settings2, title: 'Definir cuándo se asignan los números', description: 'Configura las reglas y mínimos de cada serie.' },
    { id: 'series' as const, icon: FileCog, title: 'Series de facturación', description: 'Configura los prefijos de facturación normal y Caja.' },
    { id: 'census' as const, icon: ListOrdered, title: 'Consultar números utilizados y libres', description: 'Busca consecutivos, veta números libres y revisa el historial.' },
    { id: 'approvals' as const, icon: ShieldCheck, title: 'Aprobaciones e historial', description: 'Revisa cambios sensibles solicitados por el equipo.' },
  ];

  const returnHome = () => setTask('home');
  const pageHeader = (
    <header className="min-w-0">
      <h1 className="nh-module-title text-foreground">Configuración</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Administra las reglas y herramientas de numeración de Ventas.</p>
    </header>
  );

  if (task !== 'home') {
    return (
      <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
        {pageHeader}
        <Button variant="ghost" size="sm" className="gap-2" onClick={returnHome}><ArrowLeft className="size-4" /> Volver a tareas</Button>
        {task === 'settings' && (
          <Card className="border-border/50 shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg"><Settings2 className="size-5 shrink-0 text-primary" /> Reglas de numeración</CardTitle>
              <p className="text-sm text-muted-foreground">Los cambios aplican a los documentos nuevos. Los números ya asignados se conservan.</p>
            </CardHeader>
            <CardContent>
              {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{error}<Button variant="outline" size="sm" onClick={() => void load()}>Reintentar</Button></div>}
              {!settings && !error && <p className="text-sm text-muted-foreground">Cargando…</p>}
              {settings && (
                <div className="divide-y divide-border/60">
                  <SettingRow id="invoice-on-payment" title="Asignar el número de factura al registrar el pago"
                    description="La factura conserva el borrador hasta su primer cobro o la aprobación del crédito. Las ventas por caja se numeran al momento en ambos casos."
                    checked={settings.invoiceOnPayment} disabled={saving} onChange={(value) => void toggle('invoiceOnPayment', value)} />
                  {prefixes.map((prefix) => (
                    <SettingRow key={prefix} id={`reuse-${prefix}`}
                      title={`Utilizar números libres (serie ${prefix})`}
                      description="La factura puede tomar el número libre más bajo que nunca se haya usado, se haya liberado o perteneciera a una factura anulada."
                      checked={Boolean(policies.find((policy) => policy.seriesKey === `INVOICE:GLOBAL:${prefix}`)?.allowReuse)}
                      disabled={saving} onChange={(value) => void save(async () => {
                        await invoicesService.saveNumberPolicy({ seriesKey: `INVOICE:GLOBAL:${prefix}`, allowReuse: value });
                        setPolicies(await invoicesService.getNumberPolicies());
                      })} />
                  ))}
                  <SettingRow id="quote-on-issue" title="Numerar cotizaciones al emitirlas"
                    description="La cotización conserva el borrador sin número hasta que la emites."
                    checked={settings.quoteOnIssue} disabled={saving} onChange={(value) => void toggle('quoteOnIssue', value)} />
                  <SettingRow id="order-on-approval" title="Numerar órdenes de venta al aprobarlas"
                    description="La orden conserva el borrador sin número hasta que se aprueba."
                    checked={settings.orderOnApproval} disabled={saving} onChange={(value) => void toggle('orderOnApproval', value)} />

                  <section className="grid gap-4 py-5 lg:grid-cols-2" aria-labelledby="listing-minimum-heading">
                    <div className="min-w-0">
                      <h3 id="listing-minimum-heading" className="text-sm font-semibold">Mínimo del listado para esta sucursal</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">El censo se comparte con quienes consultan esta sucursal y llega hasta este número, incluido.</p>
                    </div>
                    <div className="flex min-w-0 flex-col gap-2">
                      <Input aria-label="Mínimo del listado" type="number" min="0" max="2147483647" step="1" value={settings.listingMinimumValue}
                        disabled={saving} onChange={(event) => setSettings({ ...settings, listingMinimumValue: Number(event.target.value) })} />
                      <Input aria-label="Motivo del cambio del mínimo" value={listingMinimumReason} maxLength={500} placeholder="Motivo del cambio" disabled={saving} onChange={(event) => setListingMinimumReason(event.target.value)} />
                      <Button className="shrink-0 self-start" disabled={saving || listingMinimumReason.trim().length < 5} onClick={() => void saveListingMinimum()}>Solicitar cambio</Button>
                    </div>
                  </section>

                  <section className="grid gap-4 py-5 lg:grid-cols-2" aria-labelledby="series-minimum-heading">
                    <div className="min-w-0">
                      <h3 id="series-minimum-heading" className="text-sm font-semibold">Mínimo para asignación automática</h3>
                      <p className="mt-1 text-sm leading-6 text-muted-foreground">Este límite se guarda por serie. Las correcciones manuales pueden usar números inferiores si están libres y sin veto.</p>
                    </div>
                    <div className="grid min-w-0 gap-3 sm:grid-cols-3">
                      <label className="min-w-0 text-sm">Documento
                        <select className={SELECT} value={seriesType} onChange={(event) => changeSeriesType(event.target.value)}>
                          {AUTOMATIC_SERIES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                        </select>
                      </label>
                      <label className="min-w-0 text-sm">Serie
                        <select className={SELECT} value={seriesPrefix} onChange={(event) => setSeriesPrefix(event.target.value)} disabled={!prefixesForType(seriesType).length}>
                          {prefixesForType(seriesType).map((prefix) => <option key={prefix} value={prefix}>{prefix || 'Sin prefijo'}</option>)}
                        </select>
                      </label>
                      <label className="min-w-0 text-sm">Número mínimo
                        <Input className="mt-1" type="number" min="1" max="2147483647" step="1" value={seriesMinimum} disabled={seriesLoading || !seriesPrefix}
                          onChange={(event) => setSeriesMinimum(event.target.value)} />
                      </label>
                      <label className="min-w-0 text-sm sm:col-span-3">Motivo del cambio
                        <Input className="mt-1" value={seriesMinimumReason} maxLength={500} placeholder="Motivo del cambio" disabled={seriesLoading || !seriesPrefix || seriesSaving} onChange={(event) => setSeriesMinimumReason(event.target.value)} />
                      </label>
                      <div className="sm:col-span-3 sm:flex sm:justify-end">
                        <Button disabled={!seriesPrefix || seriesLoading || seriesSaving || seriesMinimumReason.trim().length < 5} onClick={() => void saveSeriesMinimum()}>
                          {seriesSaving ? 'Enviando…' : 'Solicitar cambio de mínimo'}
                        </Button>
                      </div>
                    </div>
                  </section>
                </div>
              )}
            </CardContent>
          </Card>
        )}
        {task === 'series' && <InvoiceSeriesSettings />}
        {task === 'census' && <ConsecutivosView onOpenDocument={onOpenDocument} />}
        {task === 'approvals' && <ApprovalRequestsView />}
      </div>
    );
  }

  return (
    <div className="min-w-0 max-w-full space-y-4 overflow-x-hidden">
      {pageHeader}
      <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {tasks.map(({ id, icon: Icon, title, description }) => (
          <button key={id} type="button" onClick={() => setTask(id)} aria-label={title}
            className="group flex min-w-0 items-center gap-4 rounded-2xl border border-border/60 bg-card p-5 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="size-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold">{title}</span>
              <span className="mt-1 block text-sm leading-5 text-muted-foreground">{description}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
          </button>
        ))}
      </div>
    </div>
  );
}
