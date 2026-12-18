import { useEffect, useState } from 'react';
import { Ban, ChevronLeft, ChevronRight, Eye, History, Pencil, RotateCcw, Save } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { invoicesService } from '../../services/ventas.service';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { numberedDocumentStatus, useDocumentNumberAvailability, type NumberedDocumentInfo } from '../../hooks/useDocumentNumberAvailability';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import { formatCurrencyAmount } from '../../utils/currency';
import { formatDateOnly } from '../../utils/dateFormat';
import {
  DOCUMENT_NAME, DOCUMENT_TYPES, numberingService, type Census, type NumberState, type NumberVetoCandidate,
  type NumberVeto, type NumberVetoEvent,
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
const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
const CANCELLED_DOCUMENT_STATUSES = new Set(['CANCELLED', 'CANCELED', 'VOIDED', 'ANNULLED']);

export function ConsecutivosView() {
  const [detail, setDetail] = useState<{ type: string; id: string; number: string } | null>(null);
  const [detailResult, setDetailResult] = useState<{ key: string; data?: NumberedDocumentInfo; error?: string }>({ key: '' });
  const detailKey = detail ? `${detail.type}:${detail.id}` : '';
  const onOpenDocument = (type: string, id: string, number: string) => { setDetailResult({ key: '' }); setDetail({ type, id, number }); };
  useEffect(() => {
    if (!detail) return;
    let live = true;
    numberingService.documentInfo(detail.type, detail.id)
      .then((data) => { if (live) setDetailResult({ key: detailKey, data }); })
      .catch((error) => { if (live) setDetailResult({ key: detailKey, error: getApiErrorMessage(error, 'No se pudo consultar el documento.') }); });
    return () => { live = false; };
  }, [detail, detailKey]);
  const [type, setType] = useState('INVOICE');
  const [prefix, setPrefix] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<NumberState | 'ALL'>('ALL');
  const [numberFrom, setNumberFrom] = useState('');
  const [numberTo, setNumberTo] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [listMinimum, setListMinimum] = useState('');
  const [minimumSaving, setMinimumSaving] = useState(false);
  const [result, setResult] = useState<{ key: string; data?: Census; error?: string }>({ key: '' });
  const [vetoDialog, setVetoDialog] = useState(false);
  const [vetoTarget, setVetoTarget] = useState<string | null>(null);
  const [vetoReason, setVetoReason] = useState('');
  const [vetoSaving, setVetoSaving] = useState(false);
  const [vetoTab, setVetoTab] = useState<'active' | 'history' | 'corrections' | 'bulk'>('active');
  const [vetoPage, setVetoPage] = useState(1);
  const [vetoPageSize, setVetoPageSize] = useState(20);
  const [vetoes, setVetoes] = useState<NumberVeto[]>([]);
  const [vetoEvents, setVetoEvents] = useState<NumberVetoEvent[]>([]);
  const [correctionEvents, setCorrectionEvents] = useState<Array<{ eventOrder: number; number: string; previousNumber: string | null; documentType: string; documentId: string; actorName: string; reason: string | null; createdAt: string }>>([]);
  const [correctionNextCursor, setCorrectionNextCursor] = useState<number | null>(null);
  const [correctionCursors, setCorrectionCursors] = useState<Array<number | undefined>>([undefined]);
  const [vetoTotal, setVetoTotal] = useState(0);
  const [vetoResultKey, setVetoResultKey] = useState('');
  const [vetoError, setVetoError] = useState('');
  const [liftTarget, setLiftTarget] = useState<NumberVeto | null>(null);
  const [liftReason, setLiftReason] = useState('');
  const [liftSaving, setLiftSaving] = useState(false);
  const [bulkCandidates, setBulkCandidates] = useState<NumberVetoCandidate[]>([]);
  const [bulkSelectedNumbers, setBulkSelectedNumbers] = useState<string[]>([]);
  const [bulkNumberInput, setBulkNumberInput] = useState('');
  const [bulkRangeFrom, setBulkRangeFrom] = useState('');
  const [bulkRangeTo, setBulkRangeTo] = useState('');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [bulkSaving, setBulkSaving] = useState(false);
  const [correction, setCorrection] = useState<{ type: string; id: string; number: string } | null>(null);
  const [replacementNumber, setReplacementNumber] = useState('');
  const [replacementPrefix, setReplacementPrefix] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionSaving, setCorrectionSaving] = useState(false);
  const [correctionRequestKey, setCorrectionRequestKey] = useState(() => crypto.randomUUID());

  const invalidNumberBound = [numberFrom, numberTo].some((value) => value !== '' && (!Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 2147483647));
  const filtersError = invalidNumberBound
    ? 'Los consecutivos deben ser enteros entre 1 y 2147483647.'
    : numberFrom && numberTo && Number(numberFrom) > Number(numberTo)
      ? 'El consecutivo inicial debe ser menor o igual al final.'
      : dateFrom && dateTo && dateFrom > dateTo
        ? 'La fecha inicial debe ser anterior o igual a la fecha final.'
        : '';
  const key = JSON.stringify([type, prefix, search, stateFilter, numberFrom, numberTo, dateFrom, dateTo, page, pageSize, refreshVersion]);
  const loading = !filtersError && result.key !== key;
  const data = result.key === key ? result.data : undefined;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const vetoPages = Math.max(1, Math.ceil(vetoTotal / vetoPageSize));
  const correctionCursor = correctionCursors[vetoPage - 1];
  const vetoRequestKey = JSON.stringify([vetoTab, type, data?.prefix, vetoPage, vetoPageSize, correctionCursor, refreshVersion]);
  const vetoLoading = vetoDialog && vetoTab !== 'bulk' && Boolean(data?.prefix) && vetoRequestKey !== vetoResultKey;
  const searchedPrefix = search.trim().toUpperCase().match(/^(.*)-\d{1,10}(?:-ANUL\d*)?$/)?.[1];
  const searchPrefixMismatch = Boolean(data && searchedPrefix !== undefined && searchedPrefix !== data.prefix);
  const replacementDigits = replacementNumber.replace(/\D/g, '');
  const normalizedReplacement = replacementDigits ? (replacementPrefix ? `${replacementPrefix}-${replacementDigits}` : replacementDigits) : '';
  const parsedReplacement = normalizedReplacement.match(/^(?:(.*)-)?(\d{1,10})$/);
  const replacementMatchesSeries = Boolean(parsedReplacement && data && (parsedReplacement[1] || '') === data.prefix);
  const replacementValue = parsedReplacement ? Number(parsedReplacement[2]) : null;
  const targetCheck = useDocumentNumberAvailability({ mode: 'settings', type: correction?.type || type, id: correction?.id }, normalizedReplacement,
    Boolean(correction && replacementMatchesSeries && replacementValue && replacementValue <= 2147483647));
  const correctionCanSave = Boolean(correction && replacementMatchesSeries && replacementValue !== null && replacementValue > 0
    && replacementValue <= 2147483647 && targetCheck.data?.available && normalizedReplacement !== correction.number);

  useEffect(() => {
    let active = true;
    if (filtersError) {
      setResult({ key, error: filtersError });
      return () => { active = false; };
    }
    const timer = setTimeout(() => {
      numberingService.census({
        type, prefix, filter: 'ALL', state: stateFilter, search: search || undefined,
        numberFrom: numberFrom || undefined, numberTo: numberTo || undefined,
        dateFrom: dateFrom || undefined, dateTo: dateTo || undefined, page, pageSize,
      })
        .then((value) => {
          if (!active) return;
          setResult({ key, data: value });
          setListMinimum(String(value.minimumValue));
        })
        .catch((err) => { if (active) setResult({ key, error: getApiErrorMessage(err, 'No se pudieron cargar los consecutivos.') }); });
    }, search ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [key, type, prefix, search, stateFilter, numberFrom, numberTo, dateFrom, dateTo, page, pageSize, refreshVersion, filtersError]);


  useEffect(() => {
    if (!vetoDialog || !data?.prefix) return;
    if (vetoTab === 'bulk') return;
    let active = true;
    if (vetoTab === 'corrections') {
      invoicesService.getNumberEvents({
        seriesKey: `${type}:GLOBAL:${data.prefix}`, eventType: 'CORRECTED', limit: vetoPageSize,
        ...(correctionCursor ? { before: correctionCursor } : {}),
      }).then((result) => {
        if (!active) return;
        setCorrectionEvents(result.items);
        setCorrectionNextCursor(result.nextCursor);
        setVetoTotal(0);
        setVetoError('');
        setVetoResultKey(vetoRequestKey);
      }).catch((err) => {
        if (!active) return;
        setVetoError(getApiErrorMessage(err, 'No se pudo cargar el historial de correcciones.'));
        setVetoResultKey(vetoRequestKey);
      });
      return () => { active = false; };
    }
    const request = vetoTab === 'active'
      ? numberingService.getVetoes(type, data.prefix, vetoPage, vetoPageSize)
      : numberingService.getVetoEvents(type, data.prefix, vetoPage, vetoPageSize);
    request.then((result) => {
      if (!active) return;
      setVetoTotal(result.total);
      setVetoPageSize(result.pageSize);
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
  }, [vetoDialog, vetoRequestKey, vetoTab, vetoPage, vetoPageSize, correctionCursor, type, data?.prefix, refreshVersion]);

  const editable = DOCUMENT_TYPES.find((item) => item.id === type)?.editable;
  const dateTime = (value: string) => new Date(value).toLocaleString('es-NI', { dateStyle: 'medium', timeStyle: 'short' });
  const minimumWidth = data?.summary?.highest.match(/(\d+)$/)?.[1].length || 3;
  const formattedMinimum = `${data?.prefix ? `${data.prefix}-` : ''}${String(Number(listMinimum || 0)).padStart(minimumWidth, '0')}`;
  const formatBulkNumber = (value: number) => `${data?.prefix ? `${data.prefix}-` : ''}${String(value).padStart(minimumWidth, '0')}`;

  const refreshBulkPreview = async (incomingNumbers: string[]) => {
    const mergedNumbers = [...new Set([...bulkCandidates.map((item) => item.number), ...incomingNumbers])];
    if (mergedNumbers.length > 100) {
      setBulkError('Puedes revisar hasta 100 números en cada lote.');
      return;
    }
    if (!mergedNumbers.length) {
      setBulkError('Agrega números o un rango para consultar su disponibilidad.');
      return;
    }
    const existingNumbers = new Set(bulkCandidates.map((item) => item.number));
    setBulkSaving(true);
    setBulkError('');
    try {
      const result = await numberingService.previewVetoes({ type, prefix: data?.prefix || '', numbers: mergedNumbers });
      setBulkCandidates(result.items);
      setBulkSelectedNumbers((current) => {
        const selected = new Set(current);
        for (const item of result.items) {
          if (!existingNumbers.has(item.number) && item.eligible) selected.add(item.number);
        }
        return [...selected].filter((number) => result.items.some((item) => item.number === number));
      });
    } catch (error) {
      setBulkError(getApiErrorMessage(error, 'No se pudo consultar la disponibilidad de los números.'));
    } finally {
      setBulkSaving(false);
    }
  };

  const addBulkNumber = () => {
    const value = bulkNumberInput.trim().toUpperCase();
    if (!value) return;
    const number = /^\d{1,10}$/.test(value) ? formatBulkNumber(Number(value)) : value;
    void refreshBulkPreview([number]);
    setBulkNumberInput('');
  };

  const addBulkRange = () => {
    if (!/^\d+$/.test(bulkRangeFrom) || !/^\d+$/.test(bulkRangeTo)) {
      setBulkError('Escribe consecutivos enteros para el rango.');
      return;
    }
    const from = Number(bulkRangeFrom);
    const to = Number(bulkRangeTo);
    if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from < 1 || to > 2147483647 || from > to) {
      setBulkError('Escribe un rango válido entre 1 y 2147483647.');
      return;
    }
    const numbers = Array.from({ length: to - from + 1 }, (_, index) => formatBulkNumber(from + index));
    const newNumbers = numbers.filter((number) => !bulkCandidates.some((candidate) => candidate.number === number));
    if (numbers.length > 100 || bulkCandidates.length + newNumbers.length > 100) {
      setBulkError('Cada lote puede incluir hasta 100 números. Reduce el rango o revísalo en varios lotes.');
      return;
    }
    void refreshBulkPreview(numbers);
    setBulkRangeFrom('');
    setBulkRangeTo('');
  };

  const submitBulkVeto = async () => {
    const selected = bulkSelectedNumbers;
    if (!selected.length || selected.some((number) => !bulkCandidates.find((item) => item.number === number)?.eligible) || bulkReason.trim().length < 5) return;
    setBulkSaving(true);
    setBulkError('');
    try {
      const result = await numberingService.vetoBatch({ type, prefix: data?.prefix || '', numbers: selected, reason: bulkReason.trim() });
      if (!result.applied) {
        setBulkCandidates((current) => current.map((item) => {
          const conflict = result.conflicts?.find((candidate) => candidate.number === item.number);
          return conflict || item;
        }));
        setBulkError('Algunos números cambiaron de estado. Revisa los motivos señalados, ajusta la selección y vuelve a confirmar.');
        return;
      }
      setBulkCandidates([]);
      setBulkSelectedNumbers([]);
      setBulkReason('');
      setVetoPage(1);
      setVetoTab('active');
      setRefreshVersion((value) => value + 1);
      toast.success(`Se vetaron ${result.items?.length || selected.length} números.`);
    } catch (error) {
      setBulkError(getApiErrorMessage(error, 'No se pudieron vetar los números.'));
    } finally {
      setBulkSaving(false);
    }
  };

  const openCorrection = (documentType: string, id: string, number: string) => {
    setCorrection({ type: documentType, id, number });
    setReplacementNumber('');
    setReplacementPrefix(number.match(/^(.*?)-?\d+$/)?.[1] ?? data?.prefix ?? '');
    setCorrectionReason('');
    setCorrectionRequestKey(crypto.randomUUID());
  };

  const submitCorrection = async () => {
    if (!correction || !correctionCanSave || correctionReason.trim().length < 5) return;
    setCorrectionSaving(true);
    try {
      const updated = await numberingService.correct({
        type: correction.type,
        id: correction.id,
        expectedNumber: correction.number,
        number: normalizedReplacement,
        reason: correctionReason.trim(),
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
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <label className="min-w-0 text-sm">Documento
              <select className={SELECT} value={type} onChange={(event) => { setType(event.target.value); setPrefix(undefined); setStateFilter('ALL'); setPage(1); }}>
                {DOCUMENT_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-sm">Serie
              <select className={SELECT} value={data?.prefix ?? prefix ?? ''} onChange={(event) => { setPrefix(event.target.value); setSearch(''); setPage(1); }}>
                {(data?.prefixes || []).map((item) => <option key={item.prefix} value={item.prefix}>{item.prefix || 'Sin prefijo'}</option>)}
              </select>
            </label>
            <label className="min-w-0 text-sm">Buscar número exacto
              <Input value={search} placeholder="Ej. FAC-26080" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
              {searchPrefixMismatch && <span className="mt-1 block text-xs text-amber-600">El código pertenece a otra serie; selecciona la serie correspondiente para consultar su uso.</span>}
            </label>
            <label className="min-w-0 text-sm">Estado del número
              <select className={SELECT} value={stateFilter} onChange={(event) => { setStateFilter(event.target.value as NumberState | 'ALL'); setPage(1); }}>
                <option value="ALL">Todos los estados</option>
                <option value="USED">Usado</option>
                <option value="UNUSED">Sin usar</option>
                <option value="FREED">Liberado</option>
                <option value="CANCELLED">Anulado</option>
                <option value="VETOED">Vetado</option>
                {type === 'INVOICE' && <option value="NEXT">Siguiente automático</option>}
              </select>
            </label>
            <label className="min-w-0 text-sm">Consecutivo desde
              <Input type="number" inputMode="numeric" min="1" max="2147483647" step="1" placeholder="Ej. 22400" value={numberFrom} onChange={(event) => { setNumberFrom(event.target.value); setPage(1); }} />
            </label>
            <label className="min-w-0 text-sm">Consecutivo hasta
              <Input type="number" inputMode="numeric" min="1" max="2147483647" step="1" placeholder="Ej. 22500" value={numberTo} onChange={(event) => { setNumberTo(event.target.value); setPage(1); }} />
            </label>
            <label className="min-w-0 text-sm">Fecha de uso desde
              <Input type="date" value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setPage(1); }} />
            </label>
            <label className="min-w-0 text-sm">Fecha de uso hasta
              <Input type="date" value={dateTo} onChange={(event) => { setDateTo(event.target.value); setPage(1); }} />
            </label>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">El rango se aplica al consecutivo de la serie seleccionada. La fecha filtra documentos por su fecha de uso.</p>

          <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-muted/20 p-3 sm:flex-row sm:items-end sm:justify-between">
            <label className="w-full min-w-0 text-sm sm:max-w-xs">Mínimo del listado para esta sucursal
              <Input type="number" min="0" max="2147483647" step="1" value={listMinimum} onChange={(event) => setListMinimum(event.target.value)} />
              <span className="mt-1 block text-xs text-muted-foreground">Mínimo con esta serie: <strong className="font-mono text-foreground">{formattedMinimum}</strong></span>
            </label>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button variant="outline" size="icon" aria-label="Guardar mínimo" title={minimumSaving ? 'Guardando mínimo' : 'Guardar mínimo'} onClick={() => void saveMinimum()} disabled={minimumSaving || listMinimum === ''}>
                <Save className="size-4" />
              </Button>
              <div className="relative">
                <Button variant="outline" className="gap-2" aria-label="Ver vetados e historial" title="Ver vetados e historial" onClick={openVetoDialog} disabled={!data?.prefix}>
                  <History className="size-4" />
                  <span>Vetados</span>
                </Button>
                {data?.summary?.vetoed ? <Badge className="absolute -right-2 -top-2 px-1.5" variant="secondary">{data.summary.vetoed}</Badge> : null}
              </div>
            </div>
          </div>

          {(result.error || filtersError) && !loading && <p role="alert" className="text-sm text-destructive">{filtersError || result.error}</p>}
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

              <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-live="polite">
                {data.rows.map((row) => (
                  <article key={row.from} className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/60 bg-card p-3 shadow-sm">
                    <span className="break-all font-mono text-base font-bold">{row.number}</span>
                    <Badge variant={row.state === 'VETOED' ? 'destructive' : row.state === 'USED' ? 'secondary' : 'outline'} className="w-fit max-w-full whitespace-normal">{STATE_LABEL[row.state]}</Badge>
                    {row.documents.map((document) => {
                      const documentType = document.documentType || type;
                      return (
                        <div key={document.id} className="min-w-0 space-y-1 text-xs text-muted-foreground">
                          <span className="block break-words">Es {DOCUMENT_NAME[documentType] || 'un documento'}{document.date ? ' · ' + new Date(document.date).toLocaleDateString('es-NI') : ''}</span>
                          <div className="flex flex-wrap gap-1">
                            <Button variant="outline" size="icon" className="size-8" aria-label={`Ver detalle de ${DOCUMENT_NAME[documentType] || 'documento'} ${document.number}`} title="Ver detalle" onClick={() => onOpenDocument(documentType, document.id, document.number)}><Eye className="size-4" /></Button>
                            {row.state === 'USED' && !CANCELLED_DOCUMENT_STATUSES.has(String(document.status || '').toUpperCase())
                              && !/-ANUL\d*$/i.test(document.number) && DOCUMENT_TYPES.find((item) => item.id === documentType)?.editable && (
                              <Button variant="ghost" size="icon" className="size-8" aria-label={`Corregir ${document.number}`} title="Corregir número" onClick={() => openCorrection(documentType, document.id, document.number)}><Pencil className="size-4" /></Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {editable && ['UNUSED', 'FREED'].includes(row.state) && (
                      <Button variant="outline" size="icon" className="size-8" aria-label={`Vetar número ${row.number}`} title="Vetar número" onClick={() => { setVetoTarget(row.number); setVetoReason(''); }}><Ban className="size-4" /></Button>
                    )}
                    {row.state === 'VETOED' && <Button variant="ghost" size="icon" className="size-8" aria-label={`Ver historial del veto ${row.number}`} title="Ver registro del veto" onClick={openVetoDialog}><History className="size-4" /></Button>}
                  </article>
                ))}
                {!data.rows.length && <p className="col-span-full rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No hay números para esta búsqueda y rango.</p>}
              </div>

              <div className="sticky bottom-0 z-10 flex min-w-0 flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-border/70 bg-card/95 p-3 text-sm shadow-[0_-4px_12px_-8px_rgba(0,0,0,0.5)] backdrop-blur">
                <span className="mr-auto text-muted-foreground">{data.total.toLocaleString('es-NI')} códigos · página {page} de {pages}</span>
                <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground">Por página
                  <select className="h-9 w-20 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} aria-label="Códigos por página">
                    {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
                  </select>
                </label>
                <Button variant="outline" size="icon" aria-label="Página anterior" title="Página anterior" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
                <Button variant="outline" size="icon" aria-label="Página siguiente" title="Página siguiente" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
              </div>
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
            <DialogDescription>Elige el prefijo y escribe solo el número. La consulta indica si ya pertenece a otro documento.</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 grid-cols-[minmax(7rem,10rem)_1fr] gap-2 text-sm">
            <label className="min-w-0">Prefijo
              <select className={SELECT + ' mt-1 font-mono'} value={replacementPrefix} onChange={(event) => setReplacementPrefix(event.target.value)}>
                {[...new Set([replacementPrefix, ...(data?.prefixes || []).map((item) => item.prefix)])].map((item) => <option key={item || 'none'} value={item}>{item || 'Sin prefijo'}</option>)}
              </select>
            </label>
            <label className="min-w-0">Número nuevo
              <Input className="mt-1 font-mono" inputMode="numeric" value={replacementNumber} maxLength={10} placeholder="Solo el número, p. ej. 26081" onChange={(event) => setReplacementNumber(event.target.value.replace(/\D/g, ''))} />
            </label>
          </div>
          {normalizedReplacement && !replacementMatchesSeries && <p className="text-sm text-muted-foreground">Solo se puede corregir dentro de la misma serie: elige el prefijo {data?.prefix || 'actual'}.</p>}
          {replacementMatchesSeries && replacementValue !== null && (replacementValue < 1 || replacementValue > 2147483647) && <p className="text-sm text-destructive">El consecutivo debe ser un entero entre 1 y 2147483647.</p>}
          <NumberAvailabilityFeedback check={targetCheck} />
          {targetCheck.data?.record && <Button variant="outline" size="sm" onClick={() => onOpenDocument(correction?.type || type, targetCheck.data!.record!.id, targetCheck.data!.record!.number)}>Ver información del documento</Button>}
          <label className="min-w-0 text-sm">Motivo de la corrección
            <Textarea className="mt-1 min-h-20" value={correctionReason} maxLength={500} onChange={(event) => setCorrectionReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setCorrection(null)} disabled={correctionSaving}>Cancelar</Button>
            <Button onClick={() => void submitCorrection()} disabled={!correctionCanSave || correctionReason.trim().length < 5 || correctionSaving}>{correctionSaving ? 'Guardando…' : 'Guardar corrección'}</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={vetoDialog} onOpenChange={(open) => { setVetoDialog(open); if (!open) setVetoPage(1); }}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-1rem)] overflow-y-auto sm:!max-w-3xl">
          <DialogHeader>
          <DialogTitle>Vetos e historial de la serie {data?.prefix}</DialogTitle>
            <DialogDescription>Consulta el historial o veta números libres de esta serie.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button variant={vetoTab === 'active' ? 'default' : 'outline'} aria-pressed={vetoTab === 'active'} onClick={() => { setVetoTab('active'); setVetoPage(1); setCorrectionCursors([undefined]); setVetoError(''); }}>Vetos activos</Button>
            <Button variant={vetoTab === 'history' ? 'default' : 'outline'} aria-pressed={vetoTab === 'history'} onClick={() => { setVetoTab('history'); setVetoPage(1); setCorrectionCursors([undefined]); setVetoError(''); }}>Historial de vetos</Button>
            <Button variant={vetoTab === 'corrections' ? 'default' : 'outline'} aria-pressed={vetoTab === 'corrections'} onClick={() => { setVetoTab('corrections'); setVetoPage(1); setCorrectionCursors([undefined]); setVetoError(''); }}>Correcciones</Button>
            <Button variant={vetoTab === 'bulk' ? 'default' : 'outline'} aria-pressed={vetoTab === 'bulk'} onClick={() => { setVetoTab('bulk'); setVetoError(''); setBulkError(''); }}>Vetar números</Button>
          </div>
          {vetoError && <p role="alert" className="text-sm text-destructive">{vetoError}</p>}
          {vetoLoading && <p className="text-sm text-muted-foreground">Cargando vetos…</p>}
          {vetoTab === 'bulk' && (
            <div className="min-w-0 space-y-4">
              <p className="text-sm text-muted-foreground">Agrega números sueltos o un rango. Se revisa cada número y puedes quitar los que no quieras vetar. El lote admite hasta 100 números.</p>
              <div className="grid min-w-0 gap-3 md:grid-cols-2">
                <div className="flex min-w-0 items-end gap-2">
                  <label className="min-w-0 flex-1 text-sm">Número individual
                    <Input className="mt-1 font-mono uppercase" value={bulkNumberInput} maxLength={40} placeholder={`${data?.prefix || 'FAC'}-00001`} onChange={(event) => setBulkNumberInput(event.target.value.toUpperCase())} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addBulkNumber(); } }} />
                  </label>
                  <Button variant="outline" onClick={addBulkNumber} disabled={bulkSaving || !bulkNumberInput.trim()}>Agregar</Button>
                </div>
                <div className="grid min-w-0 grid-cols-2 items-end gap-2">
                  <label className="min-w-0 text-sm">Desde
                    <Input className="mt-1 font-mono" inputMode="numeric" value={bulkRangeFrom} onChange={(event) => setBulkRangeFrom(event.target.value)} />
                  </label>
                  <label className="min-w-0 text-sm">Hasta
                    <Input className="mt-1 font-mono" inputMode="numeric" value={bulkRangeTo} onChange={(event) => setBulkRangeTo(event.target.value)} />
                  </label>
                  <Button className="col-span-2" variant="outline" onClick={addBulkRange} disabled={bulkSaving || !bulkRangeFrom || !bulkRangeTo}>Agregar rango</Button>
                </div>
              </div>
              {bulkCandidates.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium">Disponibilidad revisada · {bulkCandidates.length} números</p>
                    <Button variant="ghost" size="sm" onClick={() => void refreshBulkPreview([])} disabled={bulkSaving}>Volver a comprobar</Button>
                  </div>
                  <div className="max-h-[32dvh] space-y-2 overflow-y-auto rounded-xl border border-border/60 p-2">
                    {bulkCandidates.map((candidate) => {
                      const selected = bulkSelectedNumbers.includes(candidate.number);
                      return (
                        <label key={candidate.number} className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border border-border/50 p-2">
                          <input
                            type="checkbox"
                            className="mt-1 size-4 shrink-0 accent-primary"
                            checked={selected}
                            aria-label={`Incluir número ${candidate.number} en el lote`}
                            onChange={(event) => setBulkSelectedNumbers((current) => event.target.checked
                              ? [...new Set([...current, candidate.number])]
                              : current.filter((number) => number !== candidate.number))}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="break-all font-mono font-semibold">{candidate.number}</span>
                              <Badge variant={candidate.eligible ? 'outline' : 'secondary'}>{candidate.eligible ? 'Libre' : STATE_LABEL[candidate.state as NumberState] || 'Excluido'}</Badge>
                            </span>
                            {candidate.reason && <span className="mt-1 block break-words text-xs text-muted-foreground">{candidate.reason}</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              {bulkError && <p role="alert" className="text-sm text-destructive">{bulkError}</p>}
              <label className="block min-w-0 text-sm">Motivo del veto
                <Textarea className="mt-1 min-h-20" value={bulkReason} maxLength={500} onChange={(event) => setBulkReason(event.target.value)} />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
                <span className="text-sm text-muted-foreground">Seleccionados {bulkSelectedNumbers.length} · aplicables {bulkCandidates.filter((item) => item.eligible && bulkSelectedNumbers.includes(item.number)).length}</span>
                <Button onClick={() => void submitBulkVeto()} disabled={bulkSaving || !bulkSelectedNumbers.length || bulkSelectedNumbers.some((number) => !bulkCandidates.find((item) => item.number === number)?.eligible) || bulkReason.trim().length < 5}>
                  {bulkSaving ? 'Guardando…' : 'Vetar seleccionados'}
                </Button>
              </div>
            </div>
          )}
          {!vetoLoading && vetoTab === 'active' && (
            <div className="space-y-2">
              {vetoes.map((veto) => (
                <div key={veto.id} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono font-semibold">{veto.number}</p>
                    <p className="break-words text-sm text-muted-foreground">{veto.reason}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{veto.actorName} · {dateTime(veto.createdAt)}</p>
                  </div>
                  <Button variant="outline" size="icon" className="size-8 shrink-0" aria-label={`Levantar veto de ${veto.number}`} title="Levantar veto" onClick={() => { setLiftTarget(veto); setLiftReason(''); }}><RotateCcw className="size-4" /></Button>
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
          {!vetoLoading && vetoTab === 'corrections' && (
            <div className="space-y-2">
              {correctionEvents.map((event) => (
                <article key={`${event.eventOrder}-${event.documentId}`} className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 p-3 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{event.previousNumber ? `${event.previousNumber} → ${event.number}` : event.number}</span>
                      <Badge variant="secondary">{DOCUMENT_NAME[event.documentType] || event.documentType}</Badge>
                    </div>
                    <p className="mt-1 break-words text-sm text-muted-foreground">{event.reason || 'Sin motivo registrado'}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{event.actorName} · {dateTime(event.createdAt)}</p>
                  </div>
                  <Button variant="outline" size="icon" className="size-8 shrink-0" aria-label={`Ver documento ${event.number}`} title="Ver documento" onClick={() => onOpenDocument(event.documentType, event.documentId, event.number)}><Eye className="size-4" /></Button>
                </article>
              ))}
              {!correctionEvents.length && <p className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">Todavía no hay correcciones registradas para esta serie.</p>}
            </div>
          )}
          {!vetoLoading && vetoTab !== 'bulk' && !vetoError && (
            <div className="sticky bottom-0 z-10 flex min-w-0 flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-border/70 bg-background/95 p-3 text-sm shadow-[0_-4px_12px_-8px_rgba(0,0,0,0.5)] backdrop-blur">
              <span className="mr-auto text-muted-foreground">{vetoTab === 'corrections' ? `Correcciones · página ${vetoPage}${correctionNextCursor ? ' · hay más resultados' : ''}` : `${vetoTotal.toLocaleString('es-NI')} ${vetoTab === 'active' ? 'vetos' : 'movimientos'} · página ${vetoPage} de ${vetoPages}`}</span>
              <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground">Por página
                <select className="h-9 w-20 rounded-md border border-input bg-background px-2 text-sm text-foreground" value={vetoPageSize} onChange={(event) => { setVetoPageSize(Number(event.target.value)); setVetoPage(1); setCorrectionCursors([undefined]); }} aria-label={vetoTab === 'corrections' ? 'Correcciones por página' : 'Vetos por página'}>
                  {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
              <Button variant="outline" size="icon" aria-label="Página anterior" title="Página anterior" disabled={vetoPage <= 1} onClick={() => setVetoPage(vetoPage - 1)}><ChevronLeft className="size-4" /></Button>
              <Button variant="outline" size="icon" aria-label="Página siguiente" title="Página siguiente" disabled={vetoTab === 'corrections' ? !correctionNextCursor : vetoPage >= vetoPages} onClick={() => {
                if (vetoTab === 'corrections' && correctionNextCursor) setCorrectionCursors((current) => [...current.slice(0, vetoPage), correctionNextCursor]);
                setVetoPage(vetoPage + 1);
              }}><ChevronRight className="size-4" /></Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(detail)} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <SheetContent side="right" className="erp-detail-panel erp-detail-panel--compact w-full min-w-0 overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Información del documento</SheetTitle>
            <SheetDescription>{detail ? `${DOCUMENT_NAME[detail.type] || 'Documento'} · ${detail.number}` : ''}</SheetDescription>
          </SheetHeader>
          {detailResult.key !== detailKey && <p className="text-sm text-muted-foreground">Cargando información…</p>}
          {detailResult.key === detailKey && detailResult.error && <p role="alert" className="text-sm text-destructive">{detailResult.error}</p>}
          {detailResult.key === detailKey && detailResult.data && (() => {
            const document = detailResult.data;
            const fields = [
              ['Número actual', document.number], ['Cliente', document.customerName], ['Fecha', document.date && formatDateOnly(document.date)],
              ['Estado', document.status ? numberedDocumentStatus(document.status) : null],
              ['Monto', document.amount != null ? formatCurrencyAmount(document.amount, document.currency || 'NIO') : null],
              ['Factura vinculada', document.invoiceNumber], ['Referencia', document.reference],
            ];
            return <dl className="grid gap-3 sm:grid-cols-2">{fields.filter(([, value]) => value != null && value !== '').map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-border/60 p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-semibold">{value}</dd></div>)}</dl>;
          })()}
        </SheetContent>
      </Sheet>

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
