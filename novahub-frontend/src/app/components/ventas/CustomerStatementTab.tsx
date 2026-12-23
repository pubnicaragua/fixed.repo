import { Table } from "@/app/components/ui/table";
import { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Printer } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { currencyName, downloadStatementExcel, groupStatementByCurrency, loadCustomerStatementRows, printStatementPdf, shortDate, statementMoney as money, type StatementRow as Row, loadCustomerLedger, downloadLedgerExcel, printLedgerPdf, ledgerPeriod } from '../../utils/customerStatementReport';
import { closingDetail, filterLedger, filterLedgerDocs, filterLedgerProduct, filterPendingRows, type LedgerDocKind, type LedgerGroup, type LedgerProduct, LEDGER_PRODUCT_LABEL } from '../../utils/customerLedger';
import { favorTerms } from '../../utils/favorTerminology';

/** Hasta esta fecha el saldo viene de la carga de saldos del sistema anterior; después, de facturas registradas en el ERP. */
const BALANCE_LOAD_CUTOFF = '2026-11-30';
const supportLabel = (date: string) => date <= BALANCE_LOAD_CUTOFF
  ? { text: 'Soportada por saldo cargado al 30/11', className: 'text-emerald-700' }
  : { text: 'Factura registrada en diciembre', className: 'text-sky-700' };

const DOC_KIND_LABEL: Record<LedgerDocKind, string> = { all: 'Todos', invoice: 'Facturas', receipt: 'Recibos', debit: 'Notas de débito', adjustment: 'Notas de crédito / ajustes' };

/** Estado de cuenta del cliente: facturas con saldo, plazo, vencimiento y días de atraso, por moneda. */
export function CustomerStatementTab({ customerId, customerName, customerDoc, tenantName, tenantLogo, branchName }: { customerId: string; customerName: string; customerDoc?: string | null; tenantName?: string; tenantLogo?: string | null; branchName?: string | null }) {
  const branding = useMemo(() => ({ tenantName, tenantLogo, branchName }), [tenantName, tenantLogo, branchName]);
  const [docKind, setDocKind] = useState<LedgerDocKind>('all');
  const [docQuery, setDocQuery] = useState('');
  const [product, setProduct] = useState<LedgerProduct>('all');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setRows(null); setFailed(false);
    loadCustomerStatementRows(customerId).then((next) => { if (live) setRows(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [customerId]);

  // «Solo pendientes» es un filtro más: se combina con fecha, documento y producto.
  const [pendingOnly, setPendingOnly] = useState(false);
  const full = !pendingOnly;
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [ledger, setLedger] = useState<LedgerGroup[] | null>(null);
  const [ledgerFailed, setLedgerFailed] = useState(false);

  useEffect(() => { setLedger(null); setLedgerFailed(false); }, [customerId]);
  useEffect(() => {
    if (ledger) return;
    let live = true;
    setLedgerFailed(false);
    loadCustomerLedger(customerId).then((next) => { if (live) setLedger(next); }).catch(() => { if (live) setLedgerFailed(true); });
    return () => { live = false; };
  }, [customerId, ledger]);

  // El combustible y el tipo de documento salen del historial: sin él no se pueden filtrar las pendientes.
  const needsLedger = docKind !== 'all' || product !== 'all';
  const pending = useMemo(() => (rows && (!needsLedger || ledger) ? filterPendingRows(rows, ledger || [], { from, to, kind: docKind, product }) : null), [rows, ledger, needsLedger, from, to, docKind, product]);
  const groups = useMemo(() => groupStatementByCurrency(pending || []), [pending]);

  const shown = useMemo(() => filterLedgerDocs(filterLedger(filterLedgerProduct(ledger || [], product), from, to), docKind, docQuery), [ledger, from, to, docKind, docQuery, product]);
  const closings = useMemo(() => (to ? (ledger || []).map((group) => ({ currency: group.currency, to, ...closingDetail(group, to) })).filter((closing) => closing.pending.length || closing.advances) : []), [ledger, to]);
  const sum = (list: Row[], key: 'total' | 'paid' | 'balance') => list.reduce((acc, row) => acc + row[key], 0);

  const docFilterActive = docKind !== 'all' || !!docQuery.trim() || product !== 'all';
  const period = ledgerPeriod(from, to) + (docFilterActive ? ` · ${DOC_KIND_LABEL[docKind]}${docQuery.trim() ? ` «${docQuery.trim()}»` : ''}${product !== 'all' ? ` · ${LEDGER_PRODUCT_LABEL[product]}` : ''}` : '');
  const filtersActive = !!from || !!to || docFilterActive;
  const pendingPeriod = `Solo pendientes${filtersActive ? ` · facturas: ${period}` : ''}`;
  const downloadExcel = () => full ? downloadLedgerExcel(customerName, customerDoc, shown, period, closings, branding) : downloadStatementExcel(customerName, customerDoc, pending || [], branding, pendingPeriod);
  const printPdf = () => full ? printLedgerPdf(customerName, customerDoc, shown, period, closings, branding) : printStatementPdf(customerName, customerDoc, pending || [], branding, pendingPeriod);
  const canExport = full ? !!shown.length : !!pending?.length;

  return (
    <Card className="rounded-2xl border-border/60 bg-card p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-widest">Estado de cuenta</h3>
          <p className="text-xs text-muted-foreground">{full ? 'Todas las facturas y recibos, pagados incluidos, con saldo corrido.' : 'Facturas con saldo pendiente. Plazo y atraso se cuentan en días.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className="gap-1.5 rounded-xl text-xs font-bold" disabled={!canExport} onClick={() => void downloadExcel()}><Download className="size-3.5" /> Excel</Button>
          <Button type="button" variant="outline" size="sm" className="gap-1.5 rounded-xl text-xs font-bold" disabled={!canExport} onClick={printPdf}><Printer className="size-3.5" /> Imprimir / PDF</Button>
        </div>
      </div>
        <div className="mb-3 flex flex-wrap items-end gap-2 text-xs">
          <label className="flex flex-col gap-1 font-bold">Estado
            <select value={pendingOnly ? 'pending' : 'all'} onChange={(event) => { const only = event.target.value === 'pending'; setPendingOnly(only); if (only && (docKind === 'receipt' || docKind === 'adjustment')) setDocKind('all'); }} className="h-9 rounded-xl border border-border bg-background px-2 font-normal">
              <option value="all">Todos</option>
              <option value="pending">Solo pendientes</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold">Desde<input type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal" /></label>
          <label className="flex flex-col gap-1 font-bold">Hasta<input type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal" /></label>
          <label className="flex flex-col gap-1 font-bold">Documento
            <select value={docKind} onChange={(event) => setDocKind(event.target.value as LedgerDocKind)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal">
              {(Object.keys(DOC_KIND_LABEL) as LedgerDocKind[]).map((kind) => <option key={kind} value={kind} disabled={pendingOnly && (kind === 'receipt' || kind === 'adjustment')}>{DOC_KIND_LABEL[kind]}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-bold">Producto
            <select value={product} onChange={(event) => setProduct(event.target.value as LedgerProduct)} className="h-9 rounded-xl border border-border bg-background px-2 font-normal">
              {(Object.keys(LEDGER_PRODUCT_LABEL) as LedgerProduct[]).map((key) => <option key={key} value={key}>{LEDGER_PRODUCT_LABEL[key]}</option>)}
            </select>
          </label>
          {(filtersActive || pendingOnly) && <Button type="button" variant="ghost" size="sm" className="rounded-xl text-xs font-bold" onClick={() => { setFrom(''); setTo(''); setDocKind('all'); setDocQuery(''); setProduct('all'); setPendingOnly(false); }}>Quitar filtros</Button>}
        </div>
      {full && ledger === null && !ledgerFailed && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Cargando historial…</p>}
      {full && ledgerFailed && <p className="text-xs font-bold text-rose-600">No se pudo cargar el historial. Intente de nuevo.</p>}
      {full && ledger && !shown.length && <p className="text-xs text-muted-foreground">No hay facturas ni recibos{from || to || docFilterActive ? ' con esos filtros' : ''}.</p>}
      {full && shown.map((group) => (
        <div key={group.currency} className="mb-5 overflow-x-auto">
          <p className="mb-1 text-sm font-black">{currencyName(group.currency)}</p>
          <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[900px] table-fixed border-collapse text-xs">
            <colgroup><col className="w-[92px]" /><col className="w-[150px]" /><col className="w-[150px]" /><col className="w-[150px]" /><col className="w-[160px]" /><col /></colgroup>
            <thead>
              <tr className="border-b border-foreground/70 text-left font-black">
                <th className="px-2 py-1.5">Fecha</th><th className="px-2 py-1.5">Documento</th>
                <th className="px-2 py-1.5 text-right">Total</th><th className="px-2 py-1.5 text-right">Abono</th><th className="px-2 py-1.5 text-right">Saldo</th><th className="py-1.5 pl-4 pr-2">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {group.lines.map((line, index) => (
                <tr key={`${line.number}-${index}`} className="border-b border-border/40 align-top tabular-nums">
                  <td className="whitespace-nowrap px-2 py-1.5">{shortDate(line.date)}</td><td className="break-words px-2 py-1.5 font-semibold">{line.number}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right">{line.charge ? money(line.charge, group.currency) : ''}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right text-emerald-700">{line.credit ? money(line.credit, group.currency) : ''}</td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-right font-bold">{money(line.balance, group.currency)}</td>
                  <td className="break-words py-1.5 pl-4 pr-2">{line.detail}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-foreground/70 font-black tabular-nums">
                <td colSpan={2} className="px-2 py-1.5 text-right">Totales y saldo</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(group.charged, group.currency)}</td><td className="whitespace-nowrap px-2 py-1.5 text-right">{money(group.credited, group.currency)}</td><td className="whitespace-nowrap px-2 py-1.5 text-right">{money(group.balance, group.currency)}</td><td />
              </tr>
            </tfoot>
          </Table>
        </div>
      ))}
      {full && closings.map((closing) => (
        <div key={`cierre-${closing.currency}`} className="mb-5 overflow-x-auto rounded-xl border border-border p-3">
          <p className="mb-1 text-sm font-black">Cierre al {shortDate(closing.to)} · {currencyName(closing.currency)}</p>
          <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[560px] border-collapse text-xs">
            <thead>
              <tr className="border-b border-foreground/70 text-left font-black">
                <th className="px-2 py-1.5">Fecha</th><th className="px-2 py-1.5">Factura</th>
                <th className="px-2 py-1.5 text-right">Total</th><th className="px-2 py-1.5 text-right">Abonado</th><th className="px-2 py-1.5 text-right">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              {closing.pending.map((item) => (
                <tr key={item.number} className="border-b border-border/40 tabular-nums">
                  <td className="px-2 py-1.5">{shortDate(item.date)}</td><td className="px-2 py-1.5 font-semibold">{item.number}</td>
                  <td className="px-2 py-1.5 text-right">{money(item.total, closing.currency)}</td><td className="px-2 py-1.5 text-right">{money(item.paid, closing.currency)}</td><td className="px-2 py-1.5 text-right font-bold">{money(item.open, closing.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-black tabular-nums">
              <tr className="border-t border-foreground/70"><td colSpan={4} className="px-2 py-1 text-right">Facturas pendientes</td><td className="px-2 py-1 text-right">{money(closing.invoices, closing.currency)}</td></tr>
              <tr><td colSpan={4} className="px-2 py-1 text-right">Menos {favorTerms().term}</td><td className="px-2 py-1 text-right">{money(closing.advances, closing.currency)}</td></tr>
              <tr><td colSpan={4} className="px-2 py-1 text-right">Saldo al cierre</td><td className="px-2 py-1 text-right">{money(closing.balance, closing.currency)}</td></tr>
            </tfoot>
          </Table>
        </div>
      ))}
      {!full && pending === null && !failed && !(needsLedger && ledgerFailed) && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Cargando estado de cuenta…</p>}
      {!full && (failed || (needsLedger && ledgerFailed)) && <p className="text-xs font-bold text-rose-600">No se pudo cargar el estado de cuenta. Intente de nuevo.</p>}
      {!full && pending && !pending.length && <p className="text-xs text-muted-foreground">{rows?.length ? 'No hay facturas pendientes con esos filtros.' : 'Este cliente no tiene facturas con saldo pendiente.'}</p>}
      {!full && groups.map(([currency, list]) => (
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
                  <td className="px-2 py-1.5 text-right">{money(row.total, currency)}</td><td className="px-2 py-1.5 text-right">{money(row.paid, currency)}</td><td className="px-2 py-1.5 text-right font-bold">{money(row.balance, currency)}</td>
                  <td className={`px-2 py-1.5 text-right ${row.late > 0 ? 'font-black text-rose-600' : ''}`}>{row.late}</td>
                  <td className="px-2 py-1.5 text-[11px]">{row.receipts?.length ? row.receipts.map((text) => <span key={text} className="block whitespace-nowrap">{text}</span>) : <span className="text-muted-foreground">Sin abonos</span>}</td>
                  <td className={`px-2 py-1.5 text-[11px] font-semibold ${supportLabel(row.date).className}`}>{supportLabel(row.date).text}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-foreground/70 font-black tabular-nums">
                <td colSpan={5} className="px-2 py-1.5 text-right">Totales</td>
                <td className="px-2 py-1.5 text-right">{money(sum(list, 'total'), currency)}</td><td className="px-2 py-1.5 text-right">{money(sum(list, 'paid'), currency)}</td><td className="px-2 py-1.5 text-right">{money(sum(list, 'balance'), currency)}</td><td />
              <td /><td /></tr>
            </tfoot>
          </Table>
        </div>
      ))}
    </Card>
  );
}
