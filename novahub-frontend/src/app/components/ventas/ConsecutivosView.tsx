import { useEffect, useState } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Checkbox } from '../ui/checkbox';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { invoicesService } from '../../services/ventas.service';
import {
  DOCUMENT_NAME, DOCUMENT_TYPES, numberingService, type Census, type NumberState,
  type NumberVeto, type NumberVetoEvent, type OpenDocument,
} from './configuracion-numeracion';

const STATE_LABEL: Record<NumberState, string> = {
  UNUSED: 'Sin usar',
  FREED: 'Liberado',
  CANCELLED: 'Anulado',
  USED: 'Usado',
  VETOED: 'Vetado',
  NEXT: 'Siguiente automático',
};

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';
const PAGE_SIZE = 50;

export function ConsecutivosView({ onOpenDocument }: { onOpenDocument: OpenDocument }) {
  const [type, setType] = useState('INVOICE');
  const [prefix, setPrefix] = useState<string | undefined>();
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
  const [correction, setCorrection] = useState<{ type: string; id: string; number: string } | null>(null);
  const [replacementNumber, setReplacementNumber] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionConfirmed, setCorrectionConfirmed] = useState(false);
  const [correctionSaving, setCorrectionSaving] = useState(false);
  const [correctionRequestKey, setCorrectionRequestKey] = useState(() => crypto.randomUUID());
  const [targetCheck, setTargetCheck] = useState<{ key: string; data?: Census; error?: string }>({ key: '' });

  const key = JSON.stringify([type, prefix, search, page, refreshVersion]);
  const loading = result.key !== key;
  const data = result.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const vetoPages = Math.max(1, Math.ceil(vetoTotal / PAGE_SIZE));
  const vetoRequestKey = JSON.stringify([vetoTab, type, data?.prefix, vetoPage, refreshVersion]);
  const vetoLoading = vetoDialog && Boolean(data?.prefix) && vetoRequestKey !== vetoResultKey;
  const searchedPrefix = search.trim().toUpperCase().match(/^(.*)-\d{1,10}(?:-ANUL\d*)?$/)?.[1];
  const searchPrefixMismatch = Boolean(data && searchedPrefix !== undefined && searchedPrefix !== data.prefix);
  const normalizedReplacement = replacementNumber.trim().toUpperCase();
  const parsedReplacement = normalizedReplacement.match(/^(?:(.*)-)?(\d{1,10})$/);
  const replacementMatchesSeries = Boolean(parsedReplacement && data && (parsedReplacement[1] || '') === data.prefix);
  const targetCheckKey = JSON.stringify([correction?.type, correction?.id, normalizedReplacement]);
  const targetLoading = Boolean(correction && replacementMatchesSeries && targetCheck.key !== targetCheckKey);
  const targetData = targetCheck.key === targetCheckKey ? targetCheck.data : undefined;
  const targetCheckError = targetCheck.key === targetCheckKey ? targetCheck.error : undefined;
  const targetRow = targetData?.rows[0];
  const replacementValue = parsedReplacement ? Number(parsedReplacement[2]) : null;
  const highestValue = Number(data?.summary?.highest.match(/(\d+)$/)?.[1] || 0);
  const replacementAboveHighest = replacementValue !== null && replacementValue > highestValue;
  const correctionCanSave = Boolean(correction && replacementMatchesSeries && !targetLoading && !targetCheckError
    && replacementValue !== null && replacementValue > 0 && replacementValue <= 2147483647
    && ['UNUSED', 'FREED'].includes(targetRow?.state || '') && !replacementAboveHighest);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      numberingService.census({ type, prefix, filter: 'ALL', search: search || undefined, page })
        .then((value) => {
          if (!active) return;
          setResult({ key, data: value });
          setListMinimum(String(value.minimumValue));
        })
        .catch((err) => { if (active) setResult({ key, error: getApiErrorMessage(err, 'No se pudieron cargar los consecutivos.') }); });
    }, search ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [key, type, prefix, search, page, refreshVersion]);

  useEffect(() => {
    if (!correction || !replacementMatchesSeries || !data?.prefix) return;
    let active = true;
    const timer = setTimeout(() => {
      numberingService.census({ type: correction.type, prefix: data.prefix, filter: 'ALL', search: normalizedReplacement, page: 1 })
        .then((value) => { if (active) setTargetCheck({ key: targetCheckKey, data: value }); })
        .catch((err) => { if (active) setTargetCheck({ key: targetCheckKey, error: getApiErrorMessage(err, 'No se pudo validar el número destino.') }); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [correction?.id, correction?.type, data?.prefix, normalizedReplacement, replacementMatchesSeries, targetCheckKey]);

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
  const minimumWidth = data?.summary?.highest.match(/(\d+)$/)?.[1].length || 3;
  const formattedMinimum = `${data?.prefix ? `${data.prefix}-` : ''}${String(Number(listMinimum || 0)).padStart(minimumWidth, '0')}`;

  const openCorrection = (documentType: string, id: string, number: string) => {
    setCorrection({ type: documentType, id, number });
    setReplacementNumber('');
    setCorrectionReason('');
    setCorrectionConfirmed(false);
    setTargetCheck({ key: '' });
    setCorrectionRequestKey(crypto.randomUUID());
  };

  const submitCorrection = async () => {
    if (!correction || !correctionCanSave || correctionReason.trim().length < 5 || !correctionConfirmed) return;
    setCorrectionSaving(true);
    try {
      const updated = await numberingService.correct({
        type: correction.type,
        id: correction.id,
        expectedNumber: correction.number,
        number: normalizedReplacement,
        reason: correctionReason.trim(),
        confirmed: correctionConfirmed,
      }, correctionRequestKey);
      toast.success(`${updated.previousNumber} pasó a ${updated.number}.`);
      setCorrection(null);
      setRefreshVersion((value) => value + 1);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo corregir el número.'));
    } finally {
      setCorrectionSaving(false);
    }
  };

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
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
            <label className="min-w-0 text-sm">Buscar número exacto
              <Input value={search} placeholder="Ej. FAC-26080" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
              {searchPrefixMismatch && <span className="mt-1 block text-xs text-amber-600">El código pertenece a otra serie; selecciona la serie correspondiente para consultar su uso.</span>}
            </label>
          </div>

          <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 p-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="w-full min-w-0 text-sm sm:max-w-xs">Mínimo del listado para esta sucursal
              <Input type="number" min="0" max="2147483647" step="1" value={listMinimum} onChange={(event) => setListMinimum(event.target.value)} />
              <span className="mt-1 block text-xs text-muted-foreground">Mínimo con esta serie: <strong className="font-mono text-foreground">{formattedMinimum}</strong></span>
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
              {data.nextNumber && <p className="text-sm">{type === 'INVOICE' ? 'Siguiente número automático de factura (editable; todavía no cuenta como libre):' : 'Siguiente número sugerido:'} <strong className="font-mono text-base text-primary">{data.nextNumber}</strong></p>}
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
                          {DOCUMENT_TYPES.find((item) => item.id === documentType)?.editable && (
                            <Button className="w-full" variant="ghost" size="sm" onClick={() => openCorrection(documentType, document.id, document.number)}>Corregir aquí</Button>
                          )}
                        </div>
                      );
                    })}
                    {editable && ['UNUSED', 'FREED'].includes(row.state) && (
                      <Button variant="outline" size="sm" onClick={() => { setVetoTarget(row.number); setVetoReason(''); }}>Vetar número</Button>
                    )}
                    {row.state === 'VETOED' && <Button variant="ghost" size="sm" onClick={openVetoDialog}>Ver registro</Button>}
                  </article>
                ))}
                {!data.rows.length && <p className="col-span-full rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No hay números para esta búsqueda y rango.</p>}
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

      <Dialog open={Boolean(correction)} onOpenChange={(open) => { if (!open && !correctionSaving) setCorrection(null); }}>
        <DialogContent className="w-[calc(100%-1rem)] sm:!max-w-xl">
          <DialogHeader>
            <DialogTitle>Corregir {correction?.number}</DialogTitle>
            <DialogDescription>Escribe un número de la misma serie. La consulta indica si ya pertenece a otro documento.</DialogDescription>
          </DialogHeader>
          <label className="min-w-0 text-sm">Número nuevo
            <Input className="mt-1 font-mono uppercase" value={replacementNumber} maxLength={60} placeholder={`${data?.prefix || 'SERIE'}-000`} onChange={(event) => setReplacementNumber(event.target.value.toUpperCase())} />
          </label>
          {normalizedReplacement && !replacementMatchesSeries && <p className="text-sm text-muted-foreground">Escribe un número de la serie actual, por ejemplo {data?.prefix ? `${data.prefix}-` : ''}000.</p>}
          {replacementMatchesSeries && replacementValue !== null && (replacementValue < 1 || replacementValue > 2147483647) && <p className="text-sm text-destructive">El consecutivo debe ser un entero entre 1 y 2147483647.</p>}
          {targetLoading && <p className="text-sm text-muted-foreground">Consultando si el número está utilizado…</p>}
          {targetCheckError && <p role="alert" className="text-sm text-destructive">{targetCheckError}</p>}
          {!targetLoading && targetRow?.state === 'USED' && (
            <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="font-medium">Este número ya está utilizado:</p>
              {targetRow.documents.map((document) => {
                const documentType = document.documentType || correction?.type || type;
                return <div key={`${documentType}-${document.id}`} className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 break-words">{DOCUMENT_NAME[documentType] || 'Documento'} · <span className="font-mono">{document.number}</span></span>
                  <Button variant="outline" size="sm" onClick={() => onOpenDocument(documentType, document.id, document.number)}>Abrir documento</Button>
                </div>;
              })}
            </div>
          )}
          {!targetLoading && targetRow?.state === 'NEXT' && <p className="text-sm text-amber-600">Es el siguiente número automático y no se puede usar como destino de una corrección.</p>}
          {!targetLoading && targetRow?.state === 'VETOED' && <p className="text-sm text-destructive">Este número está vetado. Levanta el veto antes de usarlo.</p>}
          {!targetLoading && ['UNUSED', 'FREED'].includes(targetRow?.state || '') && replacementAboveHighest && <p className="text-sm text-muted-foreground">No está ocupado dentro del sistema, pero supera el mayor consecutivo registrado y no se puede usar para una corrección manual.</p>}
          {!targetLoading && ['UNUSED', 'FREED'].includes(targetRow?.state || '') && !replacementAboveHighest && <p className="text-sm text-emerald-600">El número no aparece utilizado por otro documento en esta serie y puede usarse.</p>}
          <label className="min-w-0 text-sm">Motivo de la corrección
            <Textarea className="mt-1 min-h-20" value={correctionReason} maxLength={500} onChange={(event) => setCorrectionReason(event.target.value)} />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <Checkbox className="mt-0.5" checked={correctionConfirmed} onCheckedChange={(checked) => setCorrectionConfirmed(checked === true)} />
            Verifiqué que el número nuevo no se usó fuera del sistema.
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setCorrection(null)} disabled={correctionSaving}>Cancelar</Button>
            <Button onClick={() => void submitCorrection()} disabled={!correctionCanSave || correctionReason.trim().length < 5 || !correctionConfirmed || correctionSaving}>{correctionSaving ? 'Guardando…' : 'Guardar corrección'}</Button>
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
