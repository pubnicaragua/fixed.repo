import { useEffect, useState } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { invoicesService } from '../../services/ventas.service';
import {
  DOCUMENT_NAME, DOCUMENT_TYPES, numberingService, type Census, type CensusFilter, type NumberState,
  type NumberVeto, type NumberVetoEvent, type OpenDocument,
} from './configuracion-numeracion';

const STATE_LABEL: Record<NumberState, string> = {
  UNUSED: 'Sin usar',
  FREED: 'Liberado',
  CANCELLED: 'Anulado',
  USED: 'Usado',
  VETOED: 'Vetado',
};

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const PAGE_SIZE = 50;

export function ConsecutivosView({ onCorrect, onOpenDocument }: { onCorrect: (type: string, number: string) => void; onOpenDocument: OpenDocument }) {
  const [type, setType] = useState('INVOICE');
  const [prefix, setPrefix] = useState<string | undefined>();
  const [filter, setFilter] = useState<CensusFilter>('AVAILABLE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [listMinimum, setListMinimum] = useState('');
  const [minimumSaving, setMinimumSaving] = useState(false);
  const [result, setResult] = useState<{ key: string; data?: Census; error?: string }>({ key: '' });
  const [vetoDialog, setVetoDialog] = useState(false);
  const [vetoTarget, setVetoTarget] = useState<string | null>(null);
  const [vetoReason, setVetoReason] = useState('');
  const [vetoSaving, setVetoSaving] = useState(false);
  const [vetoTab, setVetoTab] = useState<'active' | 'history'>('active');
  const [vetoPage, setVetoPage] = useState(1);
  const [vetoes, setVetoes] = useState<NumberVeto[]>([]);
  const [vetoEvents, setVetoEvents] = useState<NumberVetoEvent[]>([]);
  const [vetoTotal, setVetoTotal] = useState(0);
  const [vetoResultKey, setVetoResultKey] = useState('');
  const [vetoError, setVetoError] = useState('');
  const [liftTarget, setLiftTarget] = useState<NumberVeto | null>(null);
  const [liftReason, setLiftReason] = useState('');
  const [liftSaving, setLiftSaving] = useState(false);

  const key = JSON.stringify([type, prefix, filter, search, page, refreshVersion]);
  const loading = result.key !== key;
  const data = result.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const vetoPages = Math.max(1, Math.ceil(vetoTotal / PAGE_SIZE));
  const vetoRequestKey = JSON.stringify([vetoTab, type, data?.prefix, vetoPage, refreshVersion]);
  const vetoLoading = vetoDialog && Boolean(data?.prefix) && vetoRequestKey !== vetoResultKey;

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      numberingService.census({ type, prefix, filter, search: search || undefined, page })
        .then((value) => {
          if (!active) return;
          setResult({ key, data: value });
          setListMinimum(String(value.minimumValue));
        })
        .catch((err) => { if (active) setResult({ key, error: getApiErrorMessage(err, 'No se pudieron cargar los consecutivos.') }); });
    }, search ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [key, type, prefix, filter, search, page, refreshVersion]);

  useEffect(() => {
    if (!vetoDialog || !data?.prefix) return;
    let active = true;
    const request = vetoTab === 'active'
      ? numberingService.getVetoes(type, data.prefix, vetoPage)
      : numberingService.getVetoEvents(type, data.prefix, vetoPage);
    request.then((result) => {
      if (!active) return;
      setVetoTotal(result.total);
      setVetoError('');
      if (vetoTab === 'active') setVetoes(result.items as NumberVeto[]);
      else setVetoEvents(result.items as NumberVetoEvent[]);
      setVetoResultKey(vetoRequestKey);
    }).catch((err) => {
      if (!active) return;
      setVetoError(getApiErrorMessage(err, 'No se pudo cargar el registro de vetos.'));
      setVetoResultKey(vetoRequestKey);
    });
    return () => { active = false; };
  }, [vetoDialog, vetoRequestKey, vetoTab, vetoPage, type, data?.prefix, refreshVersion]);

  const editable = DOCUMENT_TYPES.find((item) => item.id === type)?.editable;
  const dateTime = (value: string) => new Date(value).toLocaleString('es-NI', { dateStyle: 'medium', timeStyle: 'short' });

  const saveMinimum = async () => {
    const minimumValue = Number(listMinimum);
    if (!Number.isSafeInteger(minimumValue) || minimumValue < 0 || minimumValue > 2147483647) {
      toast.error('El mínimo del listado debe ser un entero entre 0 y 2147483647.');
      return;
    }
    setMinimumSaving(true);
    try {
      const updated = await invoicesService.saveNumberingSettings({ listingMinimumValue: minimumValue });
      setListMinimum(String(updated.listingMinimumValue));
      setPage(1);
      setRefreshVersion((value) => value + 1);
      toast.success('Mínimo del listado guardado para esta sucursal.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo guardar el mínimo del listado.'));
    } finally {
      setMinimumSaving(false);
    }
  };

  const submitVeto = async () => {
    if (!vetoTarget || vetoReason.trim().length < 5) {
      toast.error('Escribe un motivo de al menos cinco caracteres.');
      return;
    }
    setVetoSaving(true);
    try {
      await numberingService.veto({ type, prefix: data?.prefix || '', number: vetoTarget, reason: vetoReason.trim() });
      setVetoTarget(null);
      setVetoReason('');
      setRefreshVersion((value) => value + 1);
      toast.success('El número ' + vetoTarget + ' quedó vetado.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo vetar el número.'));
    } finally {
      setVetoSaving(false);
    }
  };

  const submitLift = async () => {
    if (!liftTarget || liftReason.trim().length < 5) {
      toast.error('Escribe el motivo para levantar el veto.');
      return;
    }
    setLiftSaving(true);
    try {
      await numberingService.liftVeto(liftTarget.id, liftReason.trim());
      setLiftTarget(null);
      setLiftReason('');
      setVetoPage(1);
      setRefreshVersion((value) => value + 1);
      toast.success('Se levantó el veto de ' + liftTarget.number + '.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo levantar el veto.'));
    } finally {
      setLiftSaving(false);
    }
  };

  const openVetoDialog = () => {
    setVetoTab('active');
    setVetoPage(1);
    setVetoDialog(true);
  };

  return (
    <>
      <Card className="min-w-0 border-border/50 shadow-sm">
        <CardContent className="min-w-0 space-y-4 pt-6">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="min-w-0 text-sm">Documento
              <select className={SELECT} value={type} onChange={(event) => { setType(event.target.value); setPrefix(undefined); setPage(1); }}>
                {DOCUMENT_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-sm">Serie
              <select className={SELECT} value={prefix ?? data?.prefix ?? ''} onChange={(event) => { setPrefix(event.target.value); setPage(1); }}>
                {(data?.prefixes || []).map((item) => <option key={item.prefix} value={item.prefix}>{item.prefix || 'Sin prefijo'}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-sm">Mostrar
              <select className={SELECT} value={filter} onChange={(event) => { setFilter(event.target.value as CensusFilter); setPage(1); }}>
                <option value="AVAILABLE">Sin utilizar</option>
                <option value="CANCELLED">Anulados</option>
                <option value="ALL">Todos los números</option>
              </select>
            </label>
            <label className="min-w-0 text-sm">Buscar número exacto
              <Input value={search} inputMode="numeric" placeholder="Ej. FAC-26080" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
            </label>
          </div>

          <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 p-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="w-full min-w-0 text-sm sm:max-w-xs">Mínimo del listado para esta sucursal
              <Input type="number" min="0" max="2147483647" step="1" value={listMinimum} onChange={(event) => setListMinimum(event.target.value)} />
            </label>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => void saveMinimum()} disabled={minimumSaving || listMinimum === ''}>
                {minimumSaving ? 'Guardando…' : 'Guardar mínimo'}
              </Button>
              <Button variant="outline" onClick={openVetoDialog} disabled={!data?.prefix}>
                Ver vetados
                {data?.summary?.vetoed ? <Badge className="ml-2" variant="secondary">{data.summary.vetoed}</Badge> : null}
              </Button>
            </div>
          </div>

          {result.error && !loading && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
          {loading && <p className="text-sm text-muted-foreground">Cargando…</p>}
          {!loading && data && (
            <>
              {data.nextNumber && <p className="text-sm">Siguiente número sugerido: <strong className="font-mono text-base text-primary">{data.nextNumber}</strong></p>}
              {data.summary && (
                <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <span>Más alto <strong className="text-foreground">{data.summary.highest}</strong></span>
                  <span>Más bajo registrado <strong className="text-foreground">{data.summary.lowest}</strong></span>
                  <span>Libre más bajo <strong className="text-foreground">{data.summary.lowestFree || '—'}</strong></span>
                  <span>Usados {data.summary.used}</span>
                  <span>Libres <strong className="text-foreground">{data.summary.available}</strong></span>
                  <span>Anulados {data.summary.cancelled}</span>
                  <span>Vetados {data.summary.vetoed}</span>
                  {data.summary.unrecognized ? <span>Otro formato {data.summary.unrecognized}</span> : null}
                </div>
              )}

              <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 2xl:grid-cols-8" aria-live="polite">
                {data.rows.map((row) => (
                  <article key={row.from} className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/60 bg-card p-3 shadow-sm">
                    <span className="break-all font-mono text-base font-bold">{row.number}</span>
                    <Badge variant={row.state === 'VETOED' ? 'destructive' : row.state === 'USED' ? 'secondary' : 'outline'} className="w-fit max-w-full whitespace-normal">{STATE_LABEL[row.state]}</Badge>
                    {row.documents.map((document) => {
                      const documentType = document.documentType || type;
                      return (
                        <div key={document.id} className="min-w-0 space-y-1 text-xs text-muted-foreground">
                          <span className="block break-words">Es {DOCUMENT_NAME[documentType] || 'un documento'}{document.date ? ' · ' + new Date(document.date).toLocaleDateString('es-NI') : ''}</span>
                          <Button className="w-full" variant="outline" size="sm" onClick={() => onOpenDocument(documentType, document.id, document.number)}>Ver detalle</Button>
                        </div>
                      );
                    })}
                    {editable && row.state === 'USED' && (
                      <Button variant="ghost" size="sm" onClick={() => onCorrect(type, row.number)}>Corregir</Button>
                    )}
                    {editable && ['UNUSED', 'FREED'].includes(row.state) && (
                      <Button variant="outline" size="sm" onClick={() => { setVetoTarget(row.number); setVetoReason(''); }}>Vetar número</Button>
                    )}
                    {row.state === 'VETOED' && <Button variant="ghost" size="sm" onClick={openVetoDialog}>Ver registro</Button>}
                  </article>
                ))}
                {!data.rows.length && <p className="col-span-full rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No hay números para este filtro y rango.</p>}
              </div>

              {pages > 1 && (
                <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
                  <span className="mr-auto text-muted-foreground">{data.total.toLocaleString('es-NI')} números</span>
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                  <span>{page} de {pages}</span>
                  <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(vetoTarget)} onOpenChange={(open) => { if (!open && !vetoSaving) setVetoTarget(null); }}>
        <DialogContent className="w-[calc(100%-1rem)] sm:!max-w-lg">
          <DialogHeader>
            <DialogTitle>Vetar {vetoTarget}</DialogTitle>
            <DialogDescription>El número quedará fuera de la asignación hasta que un administrador levante el veto. Se guardarán el motivo, el usuario y la hora.</DialogDescription>
          </DialogHeader>
          <label className="min-w-0 text-sm">Motivo
            <Textarea className="mt-1 min-h-24" value={vetoReason} maxLength={500} onChange={(event) => setVetoReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setVetoTarget(null)} disabled={vetoSaving}>Cancelar</Button>
            <Button onClick={() => void submitVeto()} disabled={vetoSaving || vetoReason.trim().length < 5}>{vetoSaving ? 'Guardando…' : 'Confirmar veto'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={vetoDialog} onOpenChange={(open) => { setVetoDialog(open); if (!open) setVetoPage(1); }}>
        <DialogContent className="w-[calc(100%-1rem)] sm:!max-w-3xl">
          <DialogHeader>
            <DialogTitle>Vetos de la serie {data?.prefix}</DialogTitle>
            <DialogDescription>Consulta quién vetó cada número y cuándo. El historial conserva los vetos levantados.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button variant={vetoTab === 'active' ? 'default' : 'outline'} aria-pressed={vetoTab === 'active'} onClick={() => { setVetoTab('active'); setVetoPage(1); }}>Activos</Button>
            <Button variant={vetoTab === 'history' ? 'default' : 'outline'} aria-pressed={vetoTab === 'history'} onClick={() => { setVetoTab('history'); setVetoPage(1); }}>Historial</Button>
          </div>
          {vetoError && <p role="alert" className="text-sm text-destructive">{vetoError}</p>}
          {vetoLoading && <p className="text-sm text-muted-foreground">Cargando vetos…</p>}
          {!vetoLoading && vetoTab === 'active' && (
            <div className="space-y-2">
              {vetoes.map((veto) => (
                <div key={veto.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold">{veto.number}</p>
                    <p className="break-words text-sm text-muted-foreground">{veto.reason}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{veto.actorName} · {dateTime(veto.createdAt)}</p>
                  </div>
                  <Button variant="outline" size="sm" className="shrink-0" onClick={() => { setLiftTarget(veto); setLiftReason(''); }}>Levantar veto</Button>
                </div>
              ))}
              {!vetoes.length && <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">No hay números vetados activos en esta serie.</p>}
            </div>
          )}
          {!vetoLoading && vetoTab === 'history' && (
            <div className="space-y-2">
              {vetoEvents.map((event) => (
                <div key={event.id} className="min-w-0 rounded-xl border border-border/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold">{event.number}</span>
                    <Badge variant={event.eventType === 'LIFTED' ? 'secondary' : 'outline'}>{event.eventType === 'LIFTED' ? 'Veto levantado' : 'Vetado'}</Badge>
                  </div>
                  <p className="mt-1 break-words text-sm text-muted-foreground">{event.reason}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{event.actorName} · {dateTime(event.createdAt)}</p>
                </div>
              ))}
              {!vetoEvents.length && <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Todavía no hay movimientos de veto para esta serie.</p>}
            </div>
          )}
          {vetoPages > 1 && (
            <div className="flex flex-wrap items-center justify-end gap-3 text-sm">
              <Button variant="outline" size="sm" disabled={vetoPage <= 1} onClick={() => setVetoPage(vetoPage - 1)}>Anterior</Button>
              <span>{vetoPage} de {vetoPages}</span>
              <Button variant="outline" size="sm" disabled={vetoPage >= vetoPages} onClick={() => setVetoPage(vetoPage + 1)}>Siguiente</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(liftTarget)} onOpenChange={(open) => { if (!open && !liftSaving) setLiftTarget(null); }}>
        <DialogContent className="w-[calc(100%-1rem)] sm:!max-w-lg">
          <DialogHeader>
            <DialogTitle>Levantar veto de {liftTarget?.number}</DialogTitle>
            <DialogDescription>El motivo, el usuario y la hora del levantamiento se guardarán en el historial.</DialogDescription>
          </DialogHeader>
          <label className="min-w-0 text-sm">Motivo para levantar el veto
            <Textarea className="mt-1 min-h-24" value={liftReason} maxLength={500} onChange={(event) => setLiftReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setLiftTarget(null)} disabled={liftSaving}>Cancelar</Button>
            <Button onClick={() => void submitLift()} disabled={liftSaving || liftReason.trim().length < 5}>{liftSaving ? 'Guardando…' : 'Confirmar levantamiento'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
