import { Table } from "@/app/components/ui/table";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, Download, FileSpreadsheet, Loader2, Plus, RotateCcw, Search, Ban, Play, Save } from 'lucide-react';
import { Button } from '../ui/button';
import { Combobox } from '../ui/Combobox';
import { Input } from '../ui/input';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { api } from '../../services/api';
import { inventoryService } from '../../services/inventario.service';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';
interface Row {
  key: string;
  id?: string;
  number: string;
  date: string;
  equipment: string;
  driverName: string;
  warehouseId: string;
  productId: string;
  quantity: string;
  description: string;
  status: string;
  save: SaveState;
  error?: string;
  /** Orden ya procesada con cambios por guardar (pide motivo). */
  dirty?: boolean;
}
type Field = 'number' | 'date' | 'equipment' | 'driverName' | 'warehouseId' | 'productId' | 'quantity' | 'description';
const FIELDS: Field[] = ['number', 'date', 'equipment', 'driverName', 'warehouseId', 'productId', 'quantity', 'description'];

let keySeq = 0;
const newKey = () => `row-${Date.now().toString(36)}-${keySeq++}`;
const blankRow = (base?: Partial<Row>): Row => ({
  key: newKey(), number: '', date: base?.date || '', equipment: '', driverName: '', warehouseId: base?.warehouseId || '', productId: base?.productId || '',
  quantity: '', description: '', status: 'PENDING', save: 'idle',
});
const fromApi = (row: any): Row => ({
  key: row.id, id: row.id, number: row.number || '', date: row.date || '', equipment: row.equipment || '', driverName: row.driverName || '',
  warehouseId: row.warehouseId || '', productId: row.productId || '', quantity: row.quantity === null || row.quantity === undefined ? '' : String(row.quantity),
  description: row.description || '', status: row.status || 'PENDING', save: 'saved',
});
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Acepta 09-12-26, 09/12/2026 o 2026-12-09 y devuelve AAAA-MM-DD (o '' si no se entiende). */
function parseDate(value: string): string {
  const text = value.trim();
  if (!text) return '';
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(text);
  if (match) return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(text);
  if (!match) return '';
  const year = match[3].length === 2 ? `20${match[3]}` : match[3];
  return `${year}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
}

export function ConsumptionOrdersView({ warehouses, active = true }: { warehouses: any[]; active?: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [processOpen, setProcessOpen] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [correcting, setCorrecting] = useState<Row | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);
  const [results, setResults] = useState<{ processed: string[]; failed: Array<{ number: string; message: string }> } | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const inFlight = useRef(new Set<string>());
  const retries = useRef(new Map<string, number>());
  const latest = useRef<Row[]>([]);
  latest.current = rows;
  const cells = useRef(new Map<string, HTMLElement>());

  const productsQuery = useQuery({
    queryKey: ['consumption-orders', 'products', 'recent'],
    queryFn: () => inventoryService.getAllProductLookupPages({ sort: 'recent' } as any),
    enabled: active,
    staleTime: 5 * 60_000,
  });
  const products: Array<{ id: string; name: string; plain?: string }> = useMemo(() => ((productsQuery.data as any)?.data || []).map((product: any) => ({ id: product.id, name: product.code ? `${product.code} · ${product.name}` : product.name, plain: product.name })), [productsQuery.data]);
  const warehouseOptions: Array<{ id: string; name: string }> = useMemo(() => (warehouses || []).filter((w: any) => w.isActive !== false).map((w: any) => ({ id: w.id, name: w.name })), [warehouses]);

  const load = useCallback(async () => {
    try {
      const result = await api.get<{ rows: any[]; total: number }>('/inventory/consumption-orders', { search: search || undefined, limit: 300 } as any);
      // Siempre en el orden del consecutivo de la orden (16930, 16931…), no por fecha: así Procesar no las desordena.
      const saved = (result?.rows || []).map(fromApi).sort((a, b) => a.number.localeCompare(b.number, 'es', { numeric: true }));
      // Lo que aún no se guarda (filas nuevas en pantalla) se conserva debajo de lo ya guardado.
      setRows((current) => {
        const pending = current.filter((row) => !row.id);
        const base = saved.length ? saved : [];
        return [...base, ...(pending.length ? pending : (search ? [] : Array.from({ length: 10 }, () => blankRow(lastValues(base)))))];
      });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudieron cargar las órdenes de consumo.');
    } finally { setLoaded(true); }
  }, [search]);
  useEffect(() => { if (active) void load(); }, [active, load]);
  useEffect(() => () => { timers.current.forEach((timer) => clearTimeout(timer)); }, []);

  const lastValues = (list: Row[]) => {
    const last = [...list].reverse().find((row) => row.date || row.warehouseId || row.productId);
    return { date: last?.date, warehouseId: last?.warehouseId, productId: last?.productId };
  };

  const patch = (key: string, change: Partial<Row>) => setRows((current) => current.map((row) => row.key === key ? { ...row, ...change } : row));

  const saveRow = useCallback(async (key: string) => {
    const row = latest.current.find((candidate) => candidate.key === key);
    if (!row || row.status !== 'PENDING') return;
    if (!row.number.trim()) return;
    if (inFlight.current.has(key)) { schedule(key, 400); return; }
    inFlight.current.add(key);
    patch(key, { save: 'saving', error: undefined });
    try {
      const saved = await api.put<any>('/inventory/consumption-orders/upsert', {
        id: row.id, number: row.number, date: row.date || null, equipment: row.equipment, driverName: row.driverName,
        warehouseId: row.warehouseId || null, productId: row.productId || null, quantity: row.quantity === '' ? null : Number(row.quantity), description: row.description,
      });
      // Si la persona siguió escribiendo mientras se guardaba, solo se anota el id; lo nuevo se guarda enseguida.
      retries.current.delete(key);
      setRows((current) => current.map((candidate) => candidate.key === key ? { ...candidate, id: saved.id, save: 'saved' } : candidate));
      const after = latest.current.find((candidate) => candidate.key === key);
      if (after && (after.number !== row.number || after.date !== row.date || after.equipment !== row.equipment || after.driverName !== row.driverName || after.warehouseId !== row.warehouseId || after.productId !== row.productId || after.quantity !== row.quantity || after.description !== row.description)) schedule(key, 300);
    } catch (error: any) {
      const reason = error?.response?.data?.message || error?.message || 'No se pudo guardar';
      // Fallos temporales (límite de peticiones, red, servidor): reintenta solo con espera creciente antes de avisar.
      const status = Number(error?.status ?? error?.response?.status);
      const transient = status === 429 || status >= 500 || !status || /demasiad|conexi|servidor|failed to fetch|network/i.test(String(reason));
      const attempt = (retries.current.get(key) || 0) + 1;
      if (transient && attempt <= 4) {
        retries.current.set(key, attempt);
        patch(key, { save: 'saving', error: undefined });
        schedule(key, Math.min(2000 * 2 ** (attempt - 1), 15000));
        return;
      }
      retries.current.delete(key);
      patch(key, { save: 'error', error: reason });
      toast.error(`La orden ${row.number} no se guardó: ${reason}`, { id: `consumption-save-${key}`, duration: 12000 });
    } finally { inFlight.current.delete(key); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const schedule = (key: string, delay = 700) => {
    clearTimeout(timers.current.get(key));
    timers.current.set(key, setTimeout(() => { timers.current.delete(key); void saveRow(key); }, delay));
  };

  /** Equipos y conductores ya escritos (en cualquier orden), para sugerirlos y completar la pareja habitual. */
  const equipmentList = useMemo(() => [...new Set(rows.map((row) => row.equipment.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [rows]);
  const driverList = useMemo(() => [...new Set(rows.map((row) => row.driverName.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [rows]);
  /** Último conductor usado con ese equipo (o último equipo del conductor), si es una coincidencia exacta. */
  const usualPartner = (field: 'equipment' | 'driverName', value: string) => {
    const wanted = normalize(value); if (!wanted) return '';
    const other = field === 'equipment' ? 'driverName' : 'equipment';
    const match = [...latest.current].reverse().find((row) => normalize(row[field]) === wanted && row[other].trim());
    return match ? match[other] : '';
  };
  const edit = (key: string, field: Field, value: string) => {
    const current = latest.current.find((row) => row.key === key);
    if ((field === 'equipment' || field === 'driverName') && current && current.status !== 'CANCELLED') {
      const other = field === 'equipment' ? 'driverName' : 'equipment';
      if (!current[other].trim()) {
        const partner = usualPartner(field, value);
        if (partner) { patch(key, { [field]: value, [other]: partner, ...(current.status === 'PROCESSED' ? { dirty: true } : { save: 'idle' }) } as Partial<Row>); if (current.status !== 'PROCESSED') schedule(key); return; }
      }
    }
    if (current?.status === 'PROCESSED') { patch(key, { [field]: value, dirty: true } as Partial<Row>); return; }
    patch(key, { [field]: value, save: 'idle' } as Partial<Row>);
    schedule(key);
  };

  const addRows = (count = 10) => setRows((current) => [...current, ...Array.from({ length: count }, () => blankRow(lastValues(current)))]);

  /** Pegar desde Excel: cada línea es una fila y cada tabulador una columna, desde la celda donde se pegó. */
  const handlePaste = (event: React.ClipboardEvent, startKey: string, startField: Field) => {
    const text = event.clipboardData.getData('text');
    if (!text.includes('\t') && !text.includes('\n')) return;
    event.preventDefault();
    const matrix = text.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((line) => line.split('\t'));
    const startIndex = rows.findIndex((row) => row.key === startKey);
    const startCol = FIELDS.indexOf(startField);
    if (startIndex < 0) return;
    let unmatched = 0;
    const next = [...rows];
    while (next.length < startIndex + matrix.length) next.push(blankRow(lastValues(next)));
    const touched: string[] = [];
    matrix.forEach((cols, rowOffset) => {
      const target = { ...next[startIndex + rowOffset] };
      if (target.status !== 'PENDING') return;
      cols.forEach((raw, colOffset) => {
        const field = FIELDS[startCol + colOffset];
        if (!field) return;
        const value = raw.trim();
        if (field === 'date') target.date = parseDate(value);
        else if (field === 'warehouseId') { const found = warehouseOptions.find((w) => normalize(w.name) === normalize(value)); if (found) target.warehouseId = found.id; else if (value) unmatched += 1; }
        else if (field === 'productId') { const found = products.find((p) => normalize(p.name) === normalize(value) || normalize(p.plain || '') === normalize(value)); if (found) target.productId = found.id; else if (value) unmatched += 1; }
        else if (field === 'quantity') target.quantity = value.replace(/,/g, '');
        else (target as any)[field] = value;
      });
      target.save = 'idle';
      next[startIndex + rowOffset] = target;
      touched.push(target.key);
    });
    setRows(next);
    touched.forEach((key, index) => schedule(key, 500 + index * 40));
    toast.success(`${matrix.length} fila${matrix.length === 1 ? '' : 's'} pegada${matrix.length === 1 ? '' : 's'}; se guardan solas.`);
    if (unmatched) toast.error(`${unmatched} bodega(s) o producto(s) no coincidieron con el catálogo: elíjalos en la lista.`);
  };

  const move = (event: React.KeyboardEvent, key: string, field: Field) => {
    if (event.key !== 'Enter' && event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const index = rows.findIndex((row) => row.key === key);
    const target = rows[event.key === 'ArrowUp' ? index - 1 : index + 1];
    if (!target) { if (event.key === 'Enter') addRows(1); return; }
    event.preventDefault();
    cells.current.get(`${target.key}:${field}`)?.focus();
  };

  const cancelRow = async (row: Row) => {
    if (!row.id) { setRows((current) => current.filter((candidate) => candidate.key !== row.key)); return; }
    const reason = 'Orden cancelada desde el tablero';
    try { await api.post(`/inventory/consumption-orders/${row.id}/cancel`, { reason }); patch(row.key, { status: 'CANCELLED' }); toast.success(`Orden ${row.number} cancelada.`); }
    catch (error: any) { toast.error(error?.response?.data?.message || error?.message || 'No se pudo cancelar.'); }
  };

  const restoreRow = async (row: Row) => {
    if (!row.id) return;
    try { await api.post(`/inventory/consumption-orders/${row.id}/restore`, {}); patch(row.key, { status: 'PENDING', save: 'saved' }); toast.success(`Orden ${row.number} recuperada: ya puede editarla.`); }
    catch (error: any) { toast.error(error?.response?.data?.message || error?.message || 'No se pudo recuperar.'); }
  };

  const [exporting, setExporting] = useState(false);
  /** Exporta todo lo ingresado (las filas con número) con el logo y el formato de DINICO. */
  const exportOrders = async (format: 'xlsx' | 'pdf') => {
    const entered = rows.filter((row) => row.number.trim());
    if (!entered.length) { toast.info('Todavía no hay órdenes ingresadas para exportar.'); return; }
    setExporting(true);
    try {
      const data = entered.map((row) => ({
        number: row.number, date: row.date, equipment: row.equipment, driverName: row.driverName,
        warehouse: warehouseOptions.find((w) => w.id === row.warehouseId)?.name || '', product: products.find((p) => p.id === row.productId)?.name || '',
        quantity: row.quantity, notes: row.description, status: row.status,
      }));
      const tools = await import('../../utils/consumptionOrdersExport');
      if (format === 'xlsx') await tools.exportConsumptionOrdersExcel(data); else await tools.exportConsumptionOrdersPdf(data);
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo exportar.');
    } finally { setExporting(false); }
  };

  const saveCorrection = async () => {
    if (!correcting) return false;
    setSavingCorrection(true);
    try {
      await api.put('/inventory/consumption-orders/upsert', {
        id: correcting.id, number: correcting.number, date: correcting.date || null, equipment: correcting.equipment, driverName: correcting.driverName,
        warehouseId: correcting.warehouseId || null, productId: correcting.productId || null, quantity: correcting.quantity === '' ? null : Number(correcting.quantity),
        description: correcting.description, editReason: correctionReason.trim(),
      });
      toast.success(`Orden ${correcting.number} corregida.`);
      setCorrecting(null); setCorrectionReason('');
      await load();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo guardar la corrección.');
    } finally { setSavingCorrection(false); }
    return false;
  };

  const readyToProcess = rows.filter((row) => row.id && row.status === 'PENDING' && row.save === 'saved' && row.warehouseId && row.productId && row.date && Number(row.quantity) > 0);
  const processReady = async () => {
    setProcessing(true);
    try {
      const result = await api.post<{ processed: string[]; failed: Array<{ number: string; message: string }> }>('/inventory/consumption-orders/process', { ids: readyToProcess.map((row) => row.id) });
      setResults(result);
      setProcessOpen(false);
      await load();
      if (!result.failed.length) toast.success(`${result.processed.length} órdenes procesadas.`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo procesar.');
    } finally { setProcessing(false); }
    return false;
  };

  const pending = rows.filter((row) => row.save === 'saving').length;
  const failed = rows.filter((row) => row.save === 'error').length;
  const savedCount = rows.filter((row) => row.id && row.status !== 'CANCELLED').length;

  const input = (row: Row, field: Field, className = '') => (
    <Input
      ref={(node) => { if (node) cells.current.set(`${row.key}:${field}`, node); }}
      type={field === 'quantity' ? 'number' : field === 'date' ? 'date' : 'text'}
      min={field === 'quantity' ? 0 : undefined}
      step={field === 'quantity' ? 'any' : undefined}
      numericKind={field === 'quantity' ? 'decimal' : undefined}
      showStepper={field === 'quantity'}
      value={row[field]}
      disabled={row.status === 'CANCELLED'}
      inputMode={field === 'quantity' ? 'decimal' : undefined}
      onChange={(event) => edit(row.key, field, event.target.value)}
      onPaste={(event) => handlePaste(event, row.key, field)}
      onKeyDown={(event) => move(event, row.key, field)}
      className={`h-9 w-full border-0 bg-transparent px-2 ${field === 'quantity' ? 'pr-9' : ''} text-sm outline-none focus:bg-primary/5 focus:ring-1 focus:ring-primary disabled:text-muted-foreground disabled:line-through ${className}`}
      aria-label={field}
      list={field === 'equipment' ? 'consumption-equipment-list' : field === 'driverName' ? 'consumption-driver-list' : undefined}
      autoComplete={field === 'equipment' || field === 'driverName' ? 'off' : undefined}
    />
  );
  const select = (row: Row, field: 'warehouseId' | 'productId', options: Array<{ id: string; name: string }>) => field === 'productId' ? (
    <Combobox
      options={options.map((option) => ({ label: option.name, value: option.id }))}
      value={row.productId}
      onChange={(value) => edit(row.key, 'productId', value)}
      disabled={row.status === 'CANCELLED'}
      placeholder="Buscar producto…"
      searchPlaceholder="Escriba código o nombre"
      emptyMessage="Ningún producto coincide."
      ariaLabel="Producto"
      className="h-9 w-full justify-between border-0 bg-transparent px-1 text-sm font-normal shadow-none"
    />
  ) : (
    <select
      ref={(node) => { if (node) cells.current.set(`${row.key}:${field}`, node); }}
      value={row[field]}
      disabled={row.status === 'CANCELLED'}
      onChange={(event) => edit(row.key, field, event.target.value)}
      onKeyDown={(event) => move(event, row.key, field)}
      className="h-9 w-full border-0 bg-transparent px-1 text-sm outline-none focus:bg-primary/5 focus:ring-1 focus:ring-primary disabled:text-muted-foreground"
      aria-label={field}
    >
      <option value="" />
      {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
    </select>
  );

  return (
    <div className="space-y-3" data-testid="consumption-orders">
      <ConfirmDialog
        open={processOpen}
        onOpenChange={(open) => { if (!processing) setProcessOpen(open); }}
        title="Procesar órdenes de consumo"
        description={`Se descontará de cada bodega lo consumido en ${readyToProcess.length} orden(es). Si una bodega no tiene existencias suficientes, esa orden queda pendiente con el motivo. El asiento contable lo define Contabilidad en el libro diario.`}
        confirmLabel="Procesar"
        cancelLabel="Cancelar"
        loading={processing}
        closeOnConfirm={false}
        onConfirm={processReady}
      />
      <ConfirmDialog
        open={correcting !== null}
        onOpenChange={(open) => { if (!open && !savingCorrection) setCorrecting(null); }}
        title="Corregir orden ya procesada"
        description={correcting ? `La orden ${correcting.number} ya descontó inventario. Al guardar, se devuelve lo descontado a su bodega y se registra el consumo corregido con la fecha de la orden. Nada se borra.` : ''}
        confirmLabel="Guardar corrección"
        cancelLabel="Cancelar"
        loading={savingCorrection}
        disabled={correctionReason.trim().length < 3}
        closeOnConfirm={false}
        onConfirm={saveCorrection}
      >
        <label className="block text-left text-xs font-bold text-foreground">Motivo de la corrección (queda en el movimiento)
          <Input value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} maxLength={200} className="mt-1.5 h-10" autoFocus />
        </label>
      </ConfirmDialog>
      {results && results.failed.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs" role="alert">
          <p className="font-bold text-amber-900">{results.processed.length} procesadas; {results.failed.length} quedaron pendientes:</p>
          <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5">
            {results.failed.map((item) => <li key={item.number}><b>{item.number}</b>: {item.message}</li>)}
          </ul>
          <button type="button" className="mt-1 font-semibold underline" onClick={() => setResults(null)}>Cerrar aviso</button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Órdenes de consumo</h2>
          <p className="text-xs text-muted-foreground">Escriba o pegue desde Excel: cada fila se guarda sola al llenar el N.° de orden. Enter baja a la fila siguiente.</p>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold">
          {pending > 0 ? <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="size-3.5 animate-spin" />Guardando {pending}…</span>
            : failed > 0 ? <span className="flex items-center gap-1 text-rose-600"><CircleAlert className="size-3.5" />{failed} sin guardar</span>
            : <span className="flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-3.5" />{savedCount} guardadas</span>}
          <div className="relative"><Search className="pointer-events-none absolute left-2 top-2.5 size-4 text-muted-foreground" /><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar orden, equipo o conductor" className="h-9 w-64 pl-8" /></div>
          <Button type="button" size="sm" variant="outline" disabled={!readyToProcess.length || pending > 0} onClick={() => setProcessOpen(true)}><Play className="mr-1 size-4" />Procesar {readyToProcess.length || ''}</Button>
          <Button type="button" size="sm" variant="outline" disabled={exporting} onClick={() => void exportOrders('xlsx')}><FileSpreadsheet className="mr-1 size-4" />Excel</Button>
          <Button type="button" size="sm" variant="outline" disabled={exporting} onClick={() => void exportOrders('pdf')}><Download className="mr-1 size-4" />PDF</Button>
          <Button type="button" size="sm" onClick={() => addRows(10)}><Plus className="mr-1 size-4" />Agregar 10 filas</Button>
        </div>
      </div>
      <datalist id="consumption-equipment-list">{equipmentList.map((value) => <option key={value} value={value} />)}</datalist>
      <datalist id="consumption-driver-list">{driverList.map((value) => <option key={value} value={value} />)}</datalist>
      <div className="overflow-auto rounded-xl border bg-background" style={{ maxHeight: 'calc(100dvh - 15rem)' }}>
        <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[1100px] border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-muted/80 text-left text-[11px] font-bold uppercase tracking-wide backdrop-blur">
            <tr>
              <th className="w-10 px-2 py-2">#</th><th className="w-28 px-2">N.° orden</th><th className="w-32 px-2">Fecha</th><th className="w-32 px-2">Equipo</th>
              <th className="w-52 px-2">Conductor</th><th className="w-48 px-2">Bodega</th><th className="w-48 px-2">Producto</th><th className="w-28 px-2">Cantidad</th>
              <th className="px-2">Observaciones</th><th className="w-24 px-2">Estado</th><th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {!loaded && <tr><td colSpan={11} className="p-6 text-center text-muted-foreground">Cargando…</td></tr>}
            {rows.map((row, index) => (
              <tr key={row.key} className={`border-t ${row.status === 'CANCELLED' ? 'bg-muted/40' : row.save === 'error' ? 'bg-rose-50' : ''}`}>
                <td className="px-2 text-xs text-muted-foreground">{index + 1}</td>
                <td>{input(row, 'number', 'font-semibold')}</td>
                <td>{input(row, 'date')}</td>
                <td>{input(row, 'equipment')}</td>
                <td>{input(row, 'driverName')}</td>
                <td>{select(row, 'warehouseId', warehouseOptions)}</td>
                <td>{select(row, 'productId', products)}</td>
                <td>{input(row, 'quantity', 'text-right')}</td>
                <td>{input(row, 'description')}</td>
                <td className="px-2 text-xs">
                  {row.status === 'CANCELLED' ? <span className="font-semibold text-muted-foreground">Cancelada</span>
                    : row.status === 'PROCESSED' ? <span className="flex items-center gap-1 font-semibold text-blue-700"><CheckCircle2 className="size-3.5" />{row.dirty ? 'Sin guardar' : 'Procesada'}</span>
                    : row.save === 'saving' ? <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    : row.save === 'error' ? <button type="button" title={`${row.error || 'Error'} — clic para reintentar`} className="max-w-[16rem] text-left font-semibold leading-tight text-rose-600 underline-offset-2 hover:underline" onClick={() => { patch(row.key, { save: 'idle' }); schedule(row.key, 0); }}>{row.error || 'Error'}</button>
                    : row.id ? <span className="flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="size-3.5" />Guardada</span>
                    : (row.date || row.equipment || row.driverName || row.quantity) && !row.number.trim() ? <span className="font-semibold text-amber-700">Falta N.°</span> : null}
                </td>
                <td className="px-1">{row.status === 'PROCESSED' && row.dirty ? <button type="button" title="Guardar corrección (pide motivo)" className="text-emerald-700 hover:text-emerald-900" onClick={() => { setCorrectionReason(''); setCorrecting(row); }}><Save className="size-4" /></button> : row.status === 'CANCELLED' && row.id ? <button type="button" title="Recuperar orden (vuelve a pendiente)" className="text-emerald-700 hover:text-emerald-900" onClick={() => void restoreRow(row)}><RotateCcw className="size-4" /></button> : row.status === 'PENDING' && (row.id || row.number) ? <button type="button" title="Cancelar orden" className="text-muted-foreground hover:text-rose-600" onClick={() => void cancelRow(row)}><Ban className="size-4" /></button> : null}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </div>
  );
}
