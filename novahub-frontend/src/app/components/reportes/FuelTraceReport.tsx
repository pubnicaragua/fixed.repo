import { Table } from "@/app/components/ui/table";
import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useBrowserPrint } from '../../hooks/useBrowserPrint';
import { generateTableHtml } from '../../utils/printUtils';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Skeleton } from '../ui/skeleton';
import { DateField } from '../ui/DateField';
import { ErrorState, Field } from '../organizacion/OrgBits';
import { errorMessage } from '../organizacion/organizacion.utils';
import { useAuth } from '../../contexts/AuthContext';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { flotaService, type FuelTraceRow } from '../../services/flota.service';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { buildDatedDownloadFileName } from '../../utils/exportFileNames';
import { formatCurrencyAmount } from '../../utils/currency';

const LINK_LABEL: Record<FuelTraceRow['linkStatus'], string> = {
  LINKED: 'Vinculada',
  NO_CODE: 'Sin pedido en la remisión',
  CODE_NOT_FOUND: 'Pedido sin orden de compra',
  PRODUCT_NOT_IN_PURCHASE: 'Producto no está en la compra',
  QUANTITY_UNASSIGNED: 'Galones sin pedido',
};

const isoDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const day = (value: string | null) => (value ? String(value).slice(0, 10).split('-').reverse().join('/') : '—');
const money = (value: number | null | undefined, currency: string | null, decimals?: number) => (value == null ? '—' : formatCurrencyAmount(value, currency || 'NIO', false, decimals));

/**
 * Ventas con su compra para contabilidad. Solo existe si el superadmin habilitó la función para la empresa y el rol puede ver
 * los reportes de flota o el libro diario. No depende del costo del flete.
 */
export function FuelTraceReport() {
  const { canPerform } = useAuth();
  const features = useEnabledTenantFeatures();
  const allowed = features.has('SALES_FUEL_TRACE_REPORT') && (canPerform('FLEET_REPORTS', 'view') || canPerform('ACCOUNTING_JOURNAL', 'view'));
  return allowed ? <FuelTraceTable /> : null;
}

type StatusFilter = 'ALL' | 'LINKED' | 'UNLINKED' | 'FREIGHT_PENDING' | Exclude<FuelTraceRow['linkStatus'], 'LINKED'>;

const matchesStatus = (row: FuelTraceRow, status: StatusFilter) => {
  if (status === 'ALL') return true;
  if (status === 'UNLINKED') return row.linkStatus !== 'LINKED';
  if (status === 'FREIGHT_PENDING') return row.freightApplies !== false && row.tripCost == null;
  return row.linkStatus === status;
};

const EXCEL_AMOUNTS: Record<string, (row: FuelTraceRow) => number | null> = {
  'Precio venta': (row) => row.saleUnitPrice,
  'Total venta': (row) => row.saleTotal,
  'Precio base': (row) => row.basePrice,
  'Precio flete': (row) => row.freightPrice,
  'Precio compra': (row) => row.purchaseUnitPrice,
  'Margen por galón': (row) => row.unitMargin,
  'Compra de lo vendido': (row) => row.purchaseAmount,
  'Venta sin IVA': (row) => row.saleNet,
  'Ganancia sin flete': (row) => row.grossProfit,
  'Flete': (row) => row.tripCost,
  'Ganancia con flete': (row) => row.netProfit,
};

/** Totales por moneda de venta. La ganancia final solo suma las ventas que ya tienen compra y flete. */
function traceTotals(rows: FuelTraceRow[]) {
  const byCurrency = new Map<string, { currency: string; sales: number; gross: number; grossCount: number; net: number; netCount: number; count: number }>();
  for (const row of rows) {
    const total = byCurrency.get(row.saleCurrency) || { currency: row.saleCurrency, sales: 0, gross: 0, grossCount: 0, net: 0, netCount: 0, count: 0 };
    total.sales += row.saleNet || 0;
    total.count += 1;
    if (row.grossProfit != null) { total.gross += row.grossProfit; total.grossCount += 1; }
    if (row.netProfit != null) { total.net += row.netProfit; total.netCount += 1; }
    byCurrency.set(row.saleCurrency, total);
  }
  return [...byCurrency.values()];
}

function FuelTraceTable() {
  const today = new Date();
  const [from, setFrom] = useState(isoDay(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(isoDay(today));
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const { printContent } = useBrowserPrint();
  const report = useTenantQuery(['fleet', 'fuel-trace', from, to], (signal) => flotaService.fuelTrace({ dateFrom: from, dateTo: to }, signal));
  const term = search.trim().toLowerCase();
  const rows = (report.data?.rows || []).filter((row) => matchesStatus(row, status)).filter((row) => !term || [row.invoiceNumber, row.orderNumber, row.remisionNumber, row.customer, row.product,
    row.supplierOrderCode, row.supplierName, row.purchaseOrderNumber, row.supplierInvoiceNumber, row.origin, row.destination]
    .some((value) => String(value ?? '').toLowerCase().includes(term)));
  const pending = rows.filter((row) => row.linkStatus !== 'LINKED').length;

  const showTripCost = Boolean(report.data?.includesTripCost);
  const totals = traceTotals(rows);

  const columns: Array<[string, (row: FuelTraceRow) => string | number]> = [
    ['Fecha venta', (row) => day(row.invoiceDate)],
    ['Factura', (row) => row.invoiceNumber],
    ['Orden de venta', (row) => row.orderNumber || '—'],
    ['Remisión', (row) => row.remisionNumber || '—'],
    ['Cliente', (row) => row.customer || '—'],
    ['Producto', (row) => row.product],
    ['Cantidad', (row) => row.quantity],
    ['Precio venta', (row) => money(row.saleUnitPrice, row.saleCurrency, 4)],
    ...(showTripCost ? ([
      ['Precio base', (row: FuelTraceRow) => money(row.basePrice, row.saleCurrency, 4)],
      ['Precio flete', (row: FuelTraceRow) => money(row.freightPrice, row.saleCurrency, 4)],
    ] as Array<[string, (row: FuelTraceRow) => string]>) : []),
    ['Total venta', (row) => money(row.saleTotal, row.saleCurrency)],
    ['Origen', (row) => row.origin || '—'],
    ['Destino', (row) => row.destination || '—'],
    ['Pedido proveedor', (row) => row.supplierOrderCode || '—'],
    ['Proveedor', (row) => row.supplierName || '—'],
    ['Orden de compra', (row) => row.purchaseOrderNumber || '—'],
    ['Factura proveedor', (row) => row.supplierInvoiceNumber || '—'],
    ['Fecha compra', (row) => day(row.purchaseDate)],
    ['Precio compra', (row) => money(row.purchaseUnitPrice, row.purchaseCurrency, 4)],
    ['Margen por galón', (row) => money(row.unitMargin, row.saleCurrency, 4)],
    ['Compra de lo vendido', (row) => money(row.purchaseAmount, row.purchaseCurrency)],
    ['Venta sin IVA', (row) => money(row.saleNet, row.saleCurrency)],
    ['Ganancia sin flete', (row) => money(row.grossProfit, row.saleCurrency)],
    ...(showTripCost ? ([
      ['Flete', (row: FuelTraceRow) => (row.tripCost == null ? (row.freightApplies === false ? 'No lleva' : 'Pendiente') : money(row.tripCost, row.saleCurrency))],
      ['Ganancia con flete', (row: FuelTraceRow) => money(row.netProfit, row.saleCurrency)],
    ] as Array<[string, (row: FuelTraceRow) => string]>) : []),
    ['Estado', (row) => LINK_LABEL[row.linkStatus]],
  ];

  const exportExcel = () => {
    createReportWorkbook({
      fileName: buildDatedDownloadFileName(['ventas_y_compras'], 'xlsx'),
      // Los montos salen como número para que contabilidad pueda sumarlos; las monedas van en sus propias columnas.
      sheets: [{ name: 'Ventas y compras', rows: rows.map((row) => ({
        ...Object.fromEntries(columns.map(([label, value]) => [label, label in EXCEL_AMOUNTS ? EXCEL_AMOUNTS[label](row) ?? '' : value(row)])),
        'Moneda venta': row.saleCurrency, 'Moneda compra': row.purchaseCurrency || '',
      })) }],
      filters: activeFilters(),
    });
  };

  const activeFilters = (): Record<string, string> => ({ Desde: from, Hasta: to, ...(status !== 'ALL' ? { Estado: statusOptions.find(([value]) => value === status)?.[1] || status } : {}), ...(term ? { Búsqueda: search.trim() } : {}) });

  const statusOptions: Array<[StatusFilter, string]> = [
    ['ALL', 'Todos'], ['LINKED', 'Vinculadas'], ['UNLINKED', 'Todo lo que falta por vincular'],
    ...(Object.entries(LINK_LABEL).filter(([value]) => value !== 'LINKED') as Array<[StatusFilter, string]>),
    ...(showTripCost ? [['FREIGHT_PENDING', 'Flete pendiente de llenar'] as [StatusFilter, string]] : []),
  ];

  // La hoja impresa sirve para avisar qué falta: solo las columnas necesarias; el detalle completo va en Excel.
  const printReport = () => {
    const printable = ['Fecha venta', 'Factura', 'Cliente', 'Producto', 'Cantidad', 'Remisión', 'Pedido proveedor', 'Orden de compra', 'Estado', ...(showTripCost ? ['Flete'] : [])];
    const chosen = columns.filter(([label]) => printable.includes(label));
    printContent(generateTableHtml({
      title: 'Ventas y su compra',
      columns: chosen.map(([label]) => ({ key: label, label })),
      rows: rows.map((row) => Object.fromEntries(chosen.map(([label, value]) => [label, value(row)]))),
      filters: activeFilters(),
    }), { title: 'Ventas y su compra' });
  };

  return (
    <section className="mb-6 min-w-0 max-w-full space-y-3 rounded-2xl border border-border/60 bg-card p-4" data-testid="fuel-trace-report">
      <div>
        <h2 className="text-base font-black">Ventas y su compra (contabilidad)</h2>
        <p className="text-xs text-muted-foreground">Cada venta facturada con el pedido al proveedor que la surtió. Aparece al facturar, sin esperar el costo del flete.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Desde" htmlFor="trace-from"><DateField value={from} onChange={setFrom} maxDate={to || undefined} className="h-10 w-[170px]" placeholder="Desde" title="Desde" /></Field>
        <Field label="Hasta" htmlFor="trace-to"><DateField value={to} onChange={setTo} minDate={from || undefined} className="h-10 w-[170px]" placeholder="Hasta" title="Hasta" /></Field>
        <Field label="Buscar" htmlFor="trace-search"><Input id="trace-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Factura, remisión, pedido, cliente…" className="h-10 w-64" /></Field>
        <Field label="Estado" htmlFor="trace-status">
          <select id="trace-status" value={status} onChange={(event) => setStatus(event.target.value as StatusFilter)} className="h-10 w-64 rounded-md border border-input bg-background px-3 text-sm">
            {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </Field>
        <div className="ml-auto flex gap-2">
          <Button type="button" variant="outline" onClick={printReport} disabled={!rows.length}><Printer className="size-4" aria-hidden="true" /> Imprimir</Button>
          <Button type="button" variant="outline" onClick={exportExcel} disabled={!rows.length}><Download className="size-4" aria-hidden="true" /> Excel</Button>
        </div>
      </div>
      {report.isLoading && <Skeleton className="h-32 w-full" />}
      {report.error && <ErrorState message={errorMessage(report.error)} onRetry={() => void report.refetch()} />}
      {report.data && (
        <>
          <p className="text-xs text-muted-foreground">{rows.length} renglones{pending > 0 ? ` · ${pending} sin vincular a su compra` : ''}{report.data.truncated ? ' · se muestran las facturas más recientes; acota las fechas' : ''}</p>
          {totals.map((total) => (
            <dl key={total.currency} className="grid gap-2 sm:grid-cols-3" data-testid="fuel-trace-totals">
              {([
                ['Venta sin IVA', total.sales, `${total.count} renglones`],
                ['Ganancia sin flete', total.grossCount ? total.gross : null, `${total.grossCount} de ${total.count} con su compra`],
                ...(showTripCost ? [['Ganancia con flete', total.netCount ? total.net : null, `${total.netCount} de ${total.count} con compra y flete`]] : []),
              ] as Array<[string, number | null, string]>).map(([label, amount, hint]) => (
                <div key={label} className="rounded-xl border border-border/60 p-3">
                  <dt className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</dt>
                  <dd className="text-lg font-black tabular-nums">{money(amount, total.currency)}</dd>
                  <dd className="text-[11px] text-muted-foreground">{hint}</dd>
                </div>
              ))}
            </dl>
          ))}
          <p className="text-[11px] text-muted-foreground">La ganancia es la venta sin IVA menos la compra de lo vendido{showTripCost ? ' y, en la última cifra, menos el flete' : ''}. No descuenta notas de crédito, devoluciones ni otros gastos.</p>
          <div className="max-w-full overflow-x-auto rounded-xl border border-border/60">
            <Table bare responsiveCards={false} copyableCells={false} className="w-max min-w-full text-xs" data-table-content-sized="true">
              <thead className="bg-muted/50"><tr>{columns.map(([label]) => <th key={label} className="whitespace-nowrap px-3 py-2 text-left font-bold">{label}</th>)}</tr></thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-border/40">
                    {columns.map(([label, value]) => (
                      <td key={label} className="whitespace-nowrap px-3 py-2">
                        {label === 'Estado' ? <Badge variant={row.linkStatus === 'LINKED' ? 'secondary' : 'outline'}>{value(row)}</Badge> : value(row)}
                      </td>
                    ))}
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-muted-foreground">No hay ventas facturadas con esos filtros.</td></tr>}
              </tbody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}
