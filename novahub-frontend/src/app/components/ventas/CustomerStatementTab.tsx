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

/** Estado de cuenta del cliente: facturas con saldo, plazo, vencimiento y días de atraso, por moneda. */
export function CustomerStatementTab({ customerId, customerName, customerDoc }: { customerId: string; customerName: string; customerDoc?: string | null }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setRows(null); setFailed(false);
    loadCustomerStatementRows(customerId).then((next) => { if (live) setRows(next); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [customerId]);

  const groups = useMemo(() => groupStatementByCurrency(rows || []), [rows]);

  const sum = (list: Row[], key: 'total' | 'paid' | 'balance') => list.reduce((acc, row) => acc + row[key], 0);

  const downloadExcel = () => downloadStatementExcel(customerName, customerDoc, rows || []);
  const printPdf = () => printStatementPdf(customerName, customerDoc, rows || []);

  return (
    <Card className="rounded-2xl border-border/60 bg-card p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-black uppercase tracking-widest">Estado de cuenta</h3>
          <p className="text-xs text-muted-foreground">Facturas con saldo pendiente. Plazo y atraso se cuentan en días.</p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" className="gap-1.5 rounded-xl text-xs font-bold" disabled={!rows?.length} onClick={() => void downloadExcel()}><Download className="size-3.5" /> Excel</Button>
          <Button type="button" variant="outline" size="sm" className="gap-1.5 rounded-xl text-xs font-bold" disabled={!rows?.length} onClick={printPdf}><Printer className="size-3.5" /> Imprimir / PDF</Button>
        </div>
      </div>
      {rows === null && !failed && <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Cargando estado de cuenta…</p>}
      {failed && <p className="text-xs font-bold text-rose-600">No se pudo cargar el estado de cuenta. Intente de nuevo.</p>}
      {rows && !rows.length && <p className="text-xs text-muted-foreground">Este cliente no tiene facturas con saldo pendiente.</p>}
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
