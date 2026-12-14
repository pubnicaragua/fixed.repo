import { useEffect, useState } from 'react';
import { Button } from '../../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/card';
import { Input } from '../../ui/input';
import { getApiErrorMessage } from '../../../services/api';
import { invoicesService } from '../../../services/ventas.service';

type Series = Awaited<ReturnType<typeof invoicesService.getNumberSeries>>;
type Page = Awaited<ReturnType<typeof invoicesService.getNumberEvents>>;

const eventLabels: Record<string, string> = {
  ASSIGNED: 'Asignado', LEGACY_IMPORTED: 'Importado', RELEASED: 'Liberado',
  CORRECTED: 'Corregido', CANCELLED_PENDING_VERIFICATION: 'Anulado, pendiente de verificar',
  SUPERSEDED_PENDING_VERIFICATION: 'Sustituido, pendiente de verificar',
};

export function SalesNumberHistory() {
  const [series, setSeries] = useState<Series>([]);
  const [selected, setSelected] = useState('');
  const [number, setNumber] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<Page | null>(null);
  const [cursor, setCursor] = useState<number | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoiceId, setInvoiceId] = useState('');
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [invoiceResults, setInvoiceResults] = useState<Awaited<ReturnType<typeof invoicesService.searchCorrectionInvoices>>>([]);
  const [correction, setCorrection] = useState<Awaited<ReturnType<typeof invoicesService.getCorrectionTargets>> | null>(null);
  const [destination, setDestination] = useState('');
  const [reason, setReason] = useState('');
  const [review, setReview] = useState(false);
  const [requestKey, setRequestKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const loadCorrection = async () => {
    setSaving(true); setError(''); setMessage(''); setCorrection(null); setReview(false); setDestination('');
    try { setCorrection(await invoicesService.getCorrectionTargets(invoiceId.trim())); }
    catch (err) { setError(getApiErrorMessage(err, 'No se pudo consultar la factura.')); }
    finally { setSaving(false); }
  };
  const searchInvoices = async () => {
    setSaving(true); setError(''); setMessage(''); setCorrection(null); setInvoiceResults([]); setInvoiceId('');
    try { setInvoiceResults(await invoicesService.searchCorrectionInvoices(invoiceQuery.trim())); }
    catch (err) { setError(getApiErrorMessage(err, 'No se pudo buscar la factura.')); }
    finally { setSaving(false); }
  };
  const confirmCorrection = async () => {
    if (!correction || saving) return;
    setSaving(true); setError('');
    try {
      const result = await invoicesService.correctNumber(correction.invoice.id, { expectedNumber: correction.invoice.number, number: destination, reason: reason.trim() }, requestKey);
      setMessage(`Factura corregida a ${result.number}. Operación ${result.operationId}.`);
      setCorrection(null); setReview(false); setReason('');
      const refreshed = await invoicesService.getNumberEvents({ seriesKey: selected, ...(search ? { number: search } : {}) });
      setCursor(undefined); setPage(refreshed);
    } catch (err) { setReview(false); setError(getApiErrorMessage(err, 'No se pudo corregir el consecutivo.')); }
    finally { setSaving(false); }
  };

  useEffect(() => {
    let active = true;
    invoicesService.getNumberSeries().then((items) => {
      if (!active) return;
      setSeries(items);
      setSelected(items[0]?.seriesKey || '');
      if (!items.length) setLoading(false);
    }).catch((err) => { if (active) { setError(getApiErrorMessage(err, 'No se pudieron cargar las series.')); setLoading(false); } });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    invoicesService.getNumberEvents({ seriesKey: selected, ...(search ? { number: search } : {}), ...(cursor ? { before: cursor } : {}) })
      .then((result) => { if (active) { setPage(result); setError(''); } })
      .catch((err) => { if (active) setError(getApiErrorMessage(err, 'No se pudo cargar el historial.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selected, search, cursor]);

  return <Card className="min-w-0 overflow-hidden border-border/50">
    <CardHeader><CardTitle className="text-lg">Historial de consecutivos</CardTitle><p className="text-sm text-muted-foreground">Consulta los movimientos registrados de cada serie.</p></CardHeader>
    <CardContent className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-sm font-medium">Serie<select className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3" value={selected} onChange={(event) => { setSelected(event.target.value); setCursor(undefined); }}><option value="" disabled>Seleccionar serie</option>{series.map((item) => <option key={item.seriesKey} value={item.seriesKey}>{item.seriesType} · {item.prefix}</option>)}</select></label>
        <form className="flex min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); setCursor(undefined); setSearch(number.trim().toUpperCase()); }}><label className="min-w-0 text-sm font-medium">Número<Input value={number} onChange={(event) => setNumber(event.target.value)} placeholder="Todos" /></label><Button className="self-end" type="submit">Buscar</Button></form>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">Cargando historial…</p> : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : !page?.items.length ? <p className="text-sm text-muted-foreground">No hay movimientos registrados para esta selección.</p> : <div className="max-w-full overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b text-muted-foreground"><th className="p-2">Número</th><th className="p-2">Movimiento</th><th className="p-2">Documento</th><th className="p-2">Fecha</th><th className="p-2">Motivo</th></tr></thead><tbody>{page.items.map((event) => <tr key={event.eventOrder} className="border-b"><td className="p-2 font-mono">{event.number}</td><td className="p-2">{eventLabels[event.eventType] || event.eventType}</td><td className="p-2">{event.documentType} · {event.documentId.slice(0, 8)}</td><td className="p-2">{new Date(event.createdAt).toLocaleString('es')}</td><td className="p-2">{event.reason || '—'}</td></tr>)}</tbody></table></div>}
      <div className="flex gap-2">{cursor && <Button variant="outline" onClick={() => setCursor(undefined)}>Volver al inicio</Button>}{page?.nextCursor && <Button variant="outline" disabled={loading} onClick={() => setCursor(page.nextCursor || undefined)}>Siguientes</Button>}</div>
      <div className="space-y-3 border-t pt-4">
        <h3 className="font-semibold">Corregir factura</h3>
        <form className="flex max-w-xl flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(event) => { event.preventDefault(); void searchInvoices(); }}><label className="min-w-0 flex-1 text-sm">Número actual, histórico o ID<Input value={invoiceQuery} onChange={(event) => setInvoiceQuery(event.target.value)} /></label><Button type="submit" variant="outline" disabled={invoiceQuery.trim().length < 3 || saving}>Buscar factura</Button></form>
        {invoiceResults.length > 0 && <div className="space-y-2"><label className="block text-sm">Factura<select className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3" value={invoiceId} onChange={(event) => { setInvoiceId(event.target.value); setCorrection(null); }}><option value="">Seleccionar factura</option>{invoiceResults.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number || 'Sin número'} · {invoice.status} · {invoice.id}</option>)}</select></label><Button variant="outline" disabled={!invoiceId || saving} onClick={() => void loadCorrection()}>Consultar destinos</Button></div>}
        {message && <p role="status" className="text-sm text-primary">{message}</p>}
        {correction && <div className="space-y-3 rounded-md border p-3 text-sm"><p>Factura {correction.invoice.number} · serie {correction.seriesKey}</p>{!correction.reuseAllowed ? <p>La reutilización no está habilitada para esta serie.</p> : !correction.targets.length ? <p>No hay destinos liberados disponibles.</p> : <><label className="block">Destino<select className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-3" value={destination} onChange={(event) => { setDestination(event.target.value); setReview(false); setRequestKey(''); }}><option value="">Seleccionar número</option>{correction.targets.map((target) => <option key={target.number} value={target.number}>{target.number}</option>)}</select></label><label className="block">Motivo<Input value={reason} onChange={(event) => { setReason(event.target.value); setReview(false); setRequestKey(''); }} maxLength={500} /></label>{review ? <div className="space-y-2"><p>La factura conservará su ID y cambiará de {correction.invoice.number} a {destination}. El número anterior quedará liberado.</p><div className="flex gap-2"><Button disabled={saving} onClick={() => void confirmCorrection()}>Confirmar corrección</Button><Button variant="outline" onClick={() => setReview(false)}>Volver</Button></div></div> : <Button disabled={!destination || reason.trim().length < 5 || saving} onClick={() => { if (!requestKey) setRequestKey(globalThis.crypto.randomUUID()); setReview(true); }}>Revisar cambio</Button>}</>}</div>}
      </div>
    </CardContent>
  </Card>;
}
