import { Table } from "@/app/components/ui/table";
import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Printer } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { currencyName, downloadStatementExcel, groupStatementByCurrency, loadCustomerStatementRows, printStatementPdf, shortDate, statementMoney as money, type StatementRow as Row } from '../../utils/customerStatementReport';

/** Hasta esta fecha el saldo viene de la carga de saldos del sistema anterior; después, de facturas registradas en el ERP. */
const BALANCE_LOAD_CUTOFF = '2026-11-30';
const supportLabel = (date: string) => date <= BALANCE_LOAD_CUTOFF
  ? { text: 'Soportada por saldo cargado al 30/11', className: 'text-emerald-700' }
  : { text: 'Factura registrada en diciembre', className: 'text-sky-700' };

type DocKind = 'all' | 'invoice' | 'advance';
const DOC_KIND_LABEL: Record<DocKind, string> = { all: 'Todos', invoice: 'Facturas', advance: 'Saldo a favor' };

/** Estado de cuenta del cliente: solo lo pendiente (facturas con saldo y saldo a favor), por moneda. Sin historial. */
export function CustomerStatementTab({ customerId, customerName, customerDoc, tenantName, tenantLogo, branchName, userName }: { customerId: string; customerName: string; customerDoc?: string | null; tenantName?: string; tenantLogo?: string | null; branchName?: string | null; userName?: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [docKind, setDocKind] = useState<DocKind>('all');
  const [docQuery, setDocQuery] = useState('');

  useEffect(() => {
    let live = true;
    setRows(null); setFailed(false);
    loadCustomerStatementRows(customerId).then((next) => { if (live) setRows(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [customerId]);

  const query = docQuery.trim().toLowerCase();
  const filtered = useMemo(() => (rows || []).filter((row) =>
    (!from || row.date >= from) && (!to || row.date <= to)
    && (docKind === 'all' || (docKind === 'advance') === (row.kind === 'advance'))
    && (!query || `${row.number} ${row.order}`.toLowerCase().includes(query))), [rows, from, to, docKind, query]);
  const groups = useMemo(() => groupStatementByCurrency(filtered), [filtered]);
  const filtersActive = !!(from || to || query || docKind !== 'all');
  const sum = (list: Row[], key: 'total' | 'paid' | 'balance') => list.reduce((acc, row) => acc + row[key], 0);

  const note = [from && to ? `Del ${shortDate(from)} al ${shortDate(to)}` : from ? `Desde el ${shortDate(from)}` : to ? `Hasta el ${shortDate(to)}` : '', docKind !== 'all' ? DOC_KIND_LABEL[docKind] : '', query ? `Documento «${docQuery.trim()}»` : ''].filter(Boolean).join(' · ');
  const branding = { tenantName, tenantLogo, branchName, userName, note };
  const canExport = filtered.length > 0;

  return (
    <Card className="rounded-2xl border-border/60 bg-card p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-widest">Estado de cuenta</h3>
          <p className="text-xs text-muted-foreground">Solo lo pendiente: facturas con saldo y saldo a favor del cliente. Plazo y atraso se cuentan en días.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className="gap-1.5 rounded-xl text-xs font-bold" disabled={!canExport} onClick={() => void downloadStatementExcel(customerName, customerDoc, filtered, branding)}><Download className="size-3.5" /> Excel</Button>
          <Button type="button" variant="outline" size="sm" className="gap-1.5 rounded-xl text-xs font-bold" disabled={!canExport} onClick={() => printStatementPdf(customerName, customerDoc, filtered, branding)}><Printer className="size-3.5" /> Imprimir / PDF</Button>
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-end gap-2 text-xs">
        <label className="flex flex-col gap-1 font-bold">Desde<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal" /></label>
        <label className="flex flex-col gap-1 font-bold">Hasta<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal" /></label>
        <label className="flex flex-col gap-1 font-bold">Documento
          <select value={docKind} onChange={(event) => setDocKind(event.target.value as DocKind)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal">
            {(Object.keys(DOC_KIND_LABEL) as DocKind[]).map((kind) => <option key={kind} value={kind}>{DOC_KIND_LABEL[kind]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-bold">Número<input type="search" value={docQuery} placeholder="Ej. 25772" onChange={(event) => setDocQuery(event.target.value)} className="h-9 w-32 rounded-xl border border-border bg-background px-2 font-normal" /></label>
        {filtersActive && <Button type="button" variant="ghost" size="sm" className="rounded-xl text-xs font-bold" onClick={() => { setFrom(''); setTo(''); setDocKind('all'); setDocQuery(''); }}>Quitar filtros</Button>}
      </div>
      {rows === null && !failed && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Cargando estado de cuenta…</p>}
      {failed && <p className="text-xs font-bold text-rose-600">No se pudo cargar el estado de cuenta. Intente de nuevo.</p>}
      {rows && !filtered.length && <p className="text-xs text-muted-foreground">{filtersActive ? 'No hay documentos pendientes con esos filtros.' : 'Este cliente no tiene facturas con saldo pendiente ni saldo a favor.'}</p>}
      {groups.map(([currency, list]) => (
        <div key={currency} className="mb-5 overflow-x-auto">
          <p className="mb-1 text-sm font-black">{currencyName(currency)}</p>
          <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[1100px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-foreground/70 text-left font-black">
                <th className="px-2 py-1.5">Fecha</th><th className="px-2 py-1.5">Factura</th><th className="px-2 py-1.5">Pedido</th><th className="px-2 py-1.5">Plazo</th><th className="px-2 py-1.5">Vencimiento</th>
                <th className="px-2 py-1.5 text-right">Total</th><th className="px-2 py-1.5 text-right">Pagos</th><th className="px-2 py-1.5 text-right">Saldo</th><th className="px-2 py-1.5 text-right">Atraso</th><th className="px-2 py-1.5">Recibos de caja aplicados</th><th className="px-2 py-1.5">Soporte</th>
              </tr>
            </thead>
            <tbody>
              {list.map((row) => (
                <tr key={row.id} className="border-b border-border/40 tabular-nums">
                  <td className="px-2 py-1.5">{shortDate(row.date)}</td><td className="px-2 py-1.5 font-semibold">{row.number}</td><td className="px-2 py-1.5">{row.order}</td><td className="px-2 py-1.5">{row.terms}</td><td className="px-2 py-1.5">{shortDate(row.due)}</td>
                  <td className="px-2 py-1.5 text-right">{money(row.total, currency)}</td><td className="px-2 py-1.5 text-right">{money(row.paid, currency)}</td><td className={`px-2 py-1.5 text-right font-bold ${row.kind === 'advance' ? 'text-emerald-700' : ''}`}>{money(row.balance, currency)}</td>
                  <td className={`px-2 py-1.5 text-right ${row.late > 0 ? 'font-black text-rose-600' : ''}`}>{row.late || ''}</td>
                  <td className="px-2 py-1.5 text-[11px]">{row.kind === 'advance' ? <span className="font-semibold text-emerald-700">Saldo a favor (anticipo sin aplicar)</span> : row.receipts?.length ? row.receipts.map((text) => <span key={text} className="block whitespace-nowrap">{text}</span>) : <span className="text-muted-foreground">Sin abonos</span>}</td>
                  <td className={`px-2 py-1.5 text-[11px] font-semibold ${row.kind === 'advance' ? '' : supportLabel(row.date).className}`}>{row.kind === 'advance' ? '' : supportLabel(row.date).text}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-foreground/70 font-black tabular-nums">
                <td colSpan={5} className="px-2 py-1.5 text-right">Totales</td>
                <td className="px-2 py-1.5 text-right">{money(sum(list, 'total'), currency)}</td><td className="px-2 py-1.5 text-right">{money(sum(list, 'paid'), currency)}</td><td className="px-2 py-1.5 text-right">{money(sum(list, 'balance'), currency)}</td><td />
                <td /><td />
              </tr>
            </tfoot>
          </Table>
        </div>
      ))}
    </Card>
  );
}
