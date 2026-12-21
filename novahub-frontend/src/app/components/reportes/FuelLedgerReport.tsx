import { previewWorkbook } from '../../utils/filePreview';
import { useMemo, useState } from 'react';
import { Download, Fuel, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Skeleton } from '../ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { ErrorState, NativeSelect } from '../organizacion/OrgBits';
import { errorMessage } from '../organizacion/organizacion.utils';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { api } from '../../services/api';
import { formatDateOnly } from '../../utils/dateFormat';
import { normalizeSearchText } from '../../utils/searchText';
import { formatCurrencyAmount, formatQuantityNumber, getCurrencySymbol } from '../../utils/currency';
import { useCurrency } from '../../contexts/CurrencyContext';

export const FUEL_LEDGER_FEATURE = 'INVENTORY_FUEL_LEDGER';
const KIND_LABELS: Record<string, string> = { SALDO_INICIAL: 'Saldo inicial', COMPRA: 'Compra', COSTO_DE_VENTA: 'Venta', AUTOCONSUMO: 'Autoconsumo' };
const PAGE_SIZE = 100;

const gallons = (value: number) => formatQuantityNumber(value, true);

interface LedgerRow {
  id: string; date: string; documentNumber: string | null; kind: string; counterparty: string | null;
  quantityIn: number; quantityOut: number; balanceQuantity: number;
  /** Los importes solo llegan a quien tiene «Ver costos». */
  costIn?: number; costOut?: number; saleAmount?: number; averageCost?: number; balanceCost?: number;
}
interface LedgerResponse {
  products: string[]; product: string | null; rows: LedgerRow[]; showMoney: boolean;
  summary: Record<'openingQuantity' | 'purchasedQuantity' | 'soldQuantity' | 'selfConsumptionQuantity' | 'closingQuantity', number> & Partial<Record<'openingCost' | 'purchasedCost' | 'salesAmount' | 'salesCost' | 'grossMargin' | 'selfConsumptionCost' | 'closingCost', number>>;
}

/** Inventario de combustible por galones («galonaje»). Solo consulta: no cambia existencias ni contabilidad. */
export function FuelLedgerReport() {
  const { baseCurrency } = useCurrency();
  const money = (value: number) => formatCurrencyAmount(value, baseCurrency);
  const enabled = useEnabledTenantFeatures().has(FUEL_LEDGER_FEATURE);
  const [product, setProduct] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [kind, setKind] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = useTenantQuery(
    ['inventory', 'fuel-ledger', product, from, to],
    (signal) => api.get<LedgerResponse>('/inventory/fuel-ledger', { params: { product: product || undefined, from: from || undefined, to: to || undefined }, signal }),
    { enabled },
  );
  const data = query.data;
  const filtered = useMemo(() => {
    const text = normalizeSearchText(search);
    return (data?.rows || []).filter((row) => (!kind || row.kind === kind) && (!text || normalizeSearchText(`${row.documentNumber || ''} ${row.counterparty || ''}`).includes(text)));
  }, [data?.rows, kind, search]);
  if (!enabled) return null;
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const visible = filtered.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const exportExcel = () => {
    if (!data) return;
    const s = data.summary;
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(data.showMoney ? [
      [`Inventario por galones · ${data.product}`], [],
      ['Concepto', 'Galones', getCurrencySymbol(baseCurrency)],
      ['Saldo inicial', s.openingQuantity, s.openingCost], ['Compras', s.purchasedQuantity, s.purchasedCost],
      ['Costo de lo vendido', s.soldQuantity, s.salesCost], ['Autoconsumo', s.selfConsumptionQuantity, s.selfConsumptionCost],
      ['Saldo final', s.closingQuantity, s.closingCost], ['Venta a precio', s.soldQuantity, s.salesAmount], ['Margen bruto', '', s.grossMargin],
    ] : [
      [`Inventario por galones · ${data.product}`], [],
      ['Concepto', 'Galones'],
      ['Saldo inicial', s.openingQuantity], ['Entradas', s.purchasedQuantity], ['Salidas por venta', s.soldQuantity], ['Autoconsumo', s.selfConsumptionQuantity], ['Saldo final', s.closingQuantity],
    ]), 'Resumen');
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(filtered.map((row) => ({
      Fecha: row.date, Documento: row.documentNumber || '', Movimiento: KIND_LABELS[row.kind] || row.kind, 'Proveedor / cliente': row.counterparty || '',
      'Entrada (gal)': row.quantityIn, ...(data.showMoney ? { 'Costo entrada': row.costIn } : {}), 'Salida (gal)': row.quantityOut, ...(data.showMoney ? { 'Costo salida': row.costOut, 'Venta a precio': row.saleAmount } : {}),
      'Saldo (gal)': row.balanceQuantity, ...(data.showMoney ? { 'Costo promedio': row.averageCost, [`Saldo ${getCurrencySymbol(baseCurrency)}`]: row.balanceCost } : {}),
    }))), 'Movimientos');
    void previewWorkbook(book, `galonaje_${String(data.product || 'combustible').toLowerCase()}_${from || data.rows[0]?.date || ''}_${to || data.rows[data.rows.length - 1]?.date || ''}.xlsx`);
  };

  const tile = (label: string, value: string, detail?: string) => (
    <div className="rounded-xl border border-border/60 bg-background p-3">
      <p className="text-[11px] font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
      {detail && <p className="text-xs tabular-nums text-muted-foreground">{detail}</p>}
    </div>
  );

  return (
    <Card className="mb-4 space-y-4 rounded-2xl p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-bold"><Fuel className="size-5 text-primary" aria-hidden="true" />Inventario por galones (galonaje){data && <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{data.showMoney ? 'Administración' : 'Operaciones · solo galones'}</span>}</h3>
          <p className="text-xs text-muted-foreground">Kárdex cargado desde su archivo. No mueve existencias ni genera asientos; los movimientos nuevos del ERP todavía no entran aquí.{data && !data.showMoney ? ' Tu rol ve solo galones; los precios y costos no se envían a esta pantalla.' : ''}</p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={exportExcel} disabled={!filtered.length}><Download className="mr-1 size-4" />Excel</Button>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {(data?.products.length || 0) > 1 && <NativeSelect value={data?.product || ''} onChange={(event) => { setProduct(event.target.value); setPage(1); }} aria-label="Producto" className="h-9 w-40">{data?.products.map((name) => <option key={name}>{name}</option>)}</NativeSelect>}
        <label className="text-[11px] font-semibold">Desde<Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="mt-1 h-9 w-40" /></label>
        <label className="text-[11px] font-semibold">Hasta<Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="mt-1 h-9 w-40" /></label>
        <NativeSelect value={kind} onChange={(event) => { setKind(event.target.value); setPage(1); }} aria-label="Tipo de movimiento" className="h-9 w-44">
          <option value="">Todos los movimientos</option>{Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </NativeSelect>
        <div className="relative min-w-[200px] flex-1"><Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Documento, proveedor o cliente" aria-label="Buscar en el galonaje" className="h-9 pl-8" /></div>
      </div>
      {query.isLoading && <Skeleton className="h-40 w-full" />}
      {query.error && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}
      {data && !data.rows.length && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No hay movimientos de galonaje en ese rango.</p>}
      {data && data.rows.length > 0 && (
        <>
          <div className={`grid gap-2 sm:grid-cols-2 ${data.showMoney ? 'xl:grid-cols-6' : 'xl:grid-cols-5'}`}>
            {tile('Saldo inicial', `${gallons(data.summary.openingQuantity)} gal`, data.showMoney ? money(data.summary.openingCost || 0) : undefined)}
            {tile(data.showMoney ? 'Compras' : 'Entradas', `${gallons(data.summary.purchasedQuantity)} gal`, data.showMoney ? money(data.summary.purchasedCost || 0) : undefined)}
            {tile(data.showMoney ? 'Vendido' : 'Salidas por venta', `${gallons(data.summary.soldQuantity)} gal`, data.showMoney ? `Costo ${money(data.summary.salesCost || 0)}` : undefined)}
            {data.showMoney && tile('Venta y margen bruto', money(data.summary.salesAmount || 0), `Margen ${money(data.summary.grossMargin || 0)}`)}
            {tile('Autoconsumo', `${gallons(data.summary.selfConsumptionQuantity)} gal`, data.showMoney ? money(data.summary.selfConsumptionCost || 0) : undefined)}
            {tile('Saldo final', `${gallons(data.summary.closingQuantity)} gal`, data.showMoney ? money(data.summary.closingCost || 0) : undefined)}
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <Table className={data.showMoney ? 'min-w-[1280px]' : 'min-w-[900px]'} responsiveCards={false}>
              <TableHeader><TableRow>{(data.showMoney ? ['Fecha', 'Documento', 'Movimiento', 'Proveedor / cliente', 'Entrada gal', `Costo entrada (${getCurrencySymbol(baseCurrency)})`, 'Salida gal', `Costo salida (${getCurrencySymbol(baseCurrency)})`, `Venta (${getCurrencySymbol(baseCurrency)})`, 'Saldo gal', `Costo prom. (${getCurrencySymbol(baseCurrency)})`, `Saldo ${getCurrencySymbol(baseCurrency)}`] : ['Fecha', 'Documento', 'Movimiento', 'Proveedor / cliente', 'Entrada gal', 'Salida gal', 'Saldo gal']).map((head, index) => <TableHead key={head} className={index >= 4 ? 'text-right' : ''}>{head}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {visible.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{formatDateOnly(row.date)}</TableCell>
                    <TableCell className="font-mono text-xs">{row.documentNumber || '—'}</TableCell>
                    <TableCell>{KIND_LABELS[row.kind] || row.kind}</TableCell>
                    <TableCell>{row.counterparty || '—'}</TableCell>
                    {(data.showMoney
                      ? [[row.quantityIn, false, false], [row.costIn, false, true], [row.quantityOut, false, false], [row.costOut, false, true], [row.saleAmount, false, true], [row.balanceQuantity, true, false], [row.averageCost, true, true], [row.balanceCost, true, true]]
                      : [[row.quantityIn, false, false], [row.quantityOut, false, false], [row.balanceQuantity, true, false]]
                    ).map(([value, always, isMoney], index) => <TableCell key={index} className="text-right tabular-nums">{value || always ? isMoney ? money(Number(value)) : gallons(Number(value)) : '—'}</TableCell>)}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-muted-foreground">{filtered.length.toLocaleString('es-NI')} movimientos. El resumen cubre todo el rango de fechas.</span>
            {pages > 1 && <div className="flex items-center gap-2"><Button type="button" size="sm" variant="outline" disabled={current <= 1} onClick={() => setPage(current - 1)}>Anterior</Button><span>Página {current} de {pages}</span><Button type="button" size="sm" variant="outline" disabled={current >= pages} onClick={() => setPage(current + 1)}>Siguiente</Button></div>}
          </div>
        </>
      )}
    </Card>
  );
}
