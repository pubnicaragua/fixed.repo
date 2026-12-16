import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2, RotateCcw } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { getApiErrorMessage } from '../../services/api';
import { invoicesService, type SalesDocumentSeries } from '../../services/ventas.service';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { InvoiceSeriesSettings } from './caja/InvoiceSeriesSettings';

/** Series de todos los documentos de Ventas; las facturas conservan su pantalla (normal y Caja). */
export function SeriesNumeracionSettings() {
  const [selected, setSelected] = useState('INVOICE');
  const [series, setSeries] = useState<SalesDocumentSeries[]>([]);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const current = series.find((item) => item.documentType === selected);

  const load = useCallback(() => invoicesService.getDocumentSeries()
    .then((items) => { setSeries(items); setError(''); })
    .catch((err) => setError(getApiErrorMessage(err, 'No se pudieron cargar las series.'))), []);

  useEffect(() => { void load(); }, [load]);

  const select = (documentType: string) => {
    setSelected(documentType);
    setDraft(series.find((item) => item.documentType === documentType)?.prefix || '');
  };

  const save = async (prefix: string | null) => {
    setSaving(true);
    try {
      const items = await invoicesService.saveDocumentSeries({ documentType: selected, prefix });
      setSeries(items);
      setDraft(items.find((item) => item.documentType === selected)?.prefix || '');
      toast.success(prefix ? 'Prefijo guardado.' : 'Prefijo predeterminado restaurado.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo guardar el prefijo.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <label className="block max-w-sm text-sm font-semibold">Documento a configurar
        <select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm" value={selected} onChange={(event) => select(event.target.value)}>
          <option value="INVOICE">Facturas</option>
          {series.map((item) => <option key={item.documentType} value={item.documentType}>{item.label}</option>)}
        </select>
      </label>
      {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{error}<Button variant="outline" size="sm" onClick={() => void load()}>Reintentar</Button></div>}
      {selected === 'INVOICE' && <InvoiceSeriesSettings />}
      {current && (
        <Card className="min-w-0 border-border/50 shadow-sm">
          <CardContent className="space-y-3 p-4 sm:p-6">
            <h2 className="text-base font-black">{current.label}</h2>
            <p className="text-sm text-muted-foreground">El cambio aplica a los documentos nuevos; los números ya asignados se conservan.</p>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:items-end">
              <label className="min-w-0 text-sm">Prefijo
                <Input className="mt-1 font-mono font-bold" value={draft} maxLength={10} placeholder={current.defaultPrefix} onChange={(event) => setDraft(event.target.value.toUpperCase())} />
              </label>
              <div className="rounded-xl border border-dashed border-primary/30 bg-primary/5 px-4 py-2.5 text-center">
                <p className="text-xs text-muted-foreground">Siguiente con el prefijo guardado</p>
                <p className="break-all font-mono text-lg font-black text-primary">{current.nextNumber}</p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button className="gap-2" disabled={saving || !draft.trim() || draft.trim() === current.prefix} onClick={() => void save(draft.trim())}>
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Guardar prefijo
              </Button>
              {current.configured && <Button variant="outline" className="gap-2" disabled={saving} onClick={() => void save(null)}><RotateCcw className="size-4" /> Restaurar predeterminado</Button>}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
