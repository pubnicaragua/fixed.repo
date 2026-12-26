import { Fragment, useMemo, useState } from 'react';
import { AlarmClock, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, FileSpreadsheet, FileText, Printer, Search, Wallet } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { invoicesService } from '../../services/ventas.service';
import { toast } from '../../services/toast';
import { exportReceivablesExcel, exportReceivablesPdf } from '../../utils/receivablesExport';
import { fetchAllReportPages } from '../../utils/reportPagination';
import { SalesKpiCard } from '../ventas/SalesKpiCard';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

/** Los mismos estados que suma «Por Cobrar» en Facturación (incluye las enviadas a caja). */
const PENDING_STATUSES = ['PENDING', 'OVERDUE', 'PARTIAL', 'CREDIT'];

interface Row { id: string; number: string; customer: string; dueDate: string; daysLate: number; original: number; balance: number }

const today = () => new Date().toLocaleDateString('en-CA');
const daysLate = (dueDate: string) => dueDate ? Math.max(0, Math.round((Date.parse(today()) - Date.parse(dueDate)) / 86_400_000)) : 0;
const shortDate = (value: string) => value ? value.split('-').reverse().join('/') : '—';

/**
 * Lo que los clientes deben a la fecha: no depende del período elegido en el dashboard.
 * Con `overdueOnly` es la tarjeta «Pagos vencidos»: solo facturas vencidas y solo su saldo.
 */
export function ReceivablesCard({ onOpenInvoices, overdueOnly = false }: { onOpenInvoices: () => void; overdueOnly?: boolean }) {
  const title = overdueOnly ? 'Pagos vencidos' : 'Por cobrar a clientes';
  const CardIcon = overdueOnly ? AlarmClock : Wallet;
  const { displayCurrency, valuationMode, exchangeRate, convertAmount, convertCurrentAmount, formatExplicitAmount, formatConvertedAmount } = useCurrency() as ReturnType<typeof useCurrency> & { exchangeRate?: number };
  const { user } = useAuth();
  const { themeConfig } = useTheme();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const [search, setSearch] = useState('');
  const [onlyLate, setOnlyLate] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const display = (amount: number, currency?: string, rate?: number) => valuationMode === 'CURRENT'
    ? convertCurrentAmount(amount, currency as never)
    : convertAmount(amount, currency as never, rate || exchangeRate);
  const money = (amount: number) => formatExplicitAmount(amount, displayCurrency);

  const summary = useTenantQuery<any>(['sales', 'receivables-summary'], (signal) => invoicesService.getSummary(undefined, signal), { staleTime: 30_000 });
  const detail = useTenantQuery<any[]>(['sales', 'receivables-detail'], async (signal) => (await Promise.all(PENDING_STATUSES.map((status) =>
    fetchAllReportPages((filters) => invoicesService.getAll(filters as never, signal), { status, light: true, pageSize: 100 }, signal)))).flat(), { enabled: open || overdueOnly, staleTime: 30_000 });

  const pending = ((summary.data?.groups || []) as any[]).filter((group) => PENDING_STATUSES.includes(group.status));
  const total = pending.reduce((sum, group) => sum + display(Math.max(0, group.total - group.amountPaid), group.currency, group.exchangeRate), 0);
  const count = pending.reduce((sum, group) => sum + Number(group.count || 0), 0);

  // Solo lo que falta por cobrar: al total se le restan los abonos y las saldadas no aparecen.
  const rows: Row[] = (detail.data || []).filter((invoice) => invoice.paymentMethod !== 'CUSTOMER_LOAN').map((invoice) => {
    const dueDate = String(invoice.dueDate || '').slice(0, 10);
    return {
      id: invoice.id,
      number: invoice.number || 'Sin número',
      customer: invoice.customer?.name || 'Cliente ocasional',
      dueDate,
      daysLate: daysLate(dueDate),
      original: display(Number(invoice.total || 0), invoice.currency, Number(invoice.exchangeRate || 0)),
      balance: display(Math.max(0, Number(invoice.total || 0) - Number(invoice.amountPaid || 0)), invoice.currency, Number(invoice.exchangeRate || 0)),
    };
  }).filter((row) => row.balance > 0.005 && (!overdueOnly || row.daysLate > 0));
  const detailTotal = rows.reduce((sum, row) => sum + row.balance, 0);
  const lateTotal = rows.reduce((sum, row) => sum + (row.daysLate > 0 ? row.balance : 0), 0);

  const needle = search.trim().toLowerCase();
  const visible = rows.filter((row) => (!onlyLate || row.daysLate > 0) && (!needle || `${row.customer} ${row.number}`.toLowerCase().includes(needle)));
  const customers = useMemo(() => {
    const byName = new Map<string, Row[]>();
    visible.forEach((row) => byName.set(row.customer, [...(byName.get(row.customer) || []), row]));
    return [...byName.entries()]
      .map(([name, list]) => ({ name, list: list.sort((a, b) => b.daysLate - a.daysLate), original: list.reduce((sum, row) => sum + row.original, 0), balance: list.reduce((sum, row) => sum + row.balance, 0) }))
      .sort((a, b) => b.balance - a.balance);
  }, [visible]);

  const toggle = (name: string) => setExpanded((current) => {
    const next = new Set(current);
    if (!next.delete(name)) next.add(name);
    return next;
  });

  const exportFile = async (format: 'excel' | 'pdf') => {
    try {
      const data = customers.flatMap((customer) => customer.list.map((row) => ({ ...row, dueDate: shortDate(row.dueDate) })));
      const options = { currency: displayCurrency, companyName: user?.sessionBranding?.name || user?.tenantName, logo: themeConfig?.logo };
      if (format === 'excel') await exportReceivablesExcel(data, { ...options, overdueOnly }); else await exportReceivablesPdf(data, { ...options, overdueOnly });
    } catch { toast.error('No se pudo generar el archivo.'); }
  };

  /** La misma vista previa de Facturación; desde el visor se imprime o descarga. */
  const viewAndPrint = async (row: Row) => {
    const toastId = toast.loading('Preparando la factura...');
    try {
      const [response, numbering] = await Promise.all([invoicesService.getById(row.id) as Promise<any>, invoicesService.getNumberOnPrint() as Promise<any>]);
      const document = response?.data ?? response;
      // El consecutivo de una factura preimpresa solo se asigna desde Facturación.
      if ((numbering?.data ?? numbering)?.invoiceOnPrint && (!document.number || String(document.number).startsWith('PEND-'))) {
        toast.error('Esta factura aún no tiene número: imprímela desde Facturas.', { id: toastId });
        return;
      }
      const [{ generateSalesTransactionPDF }, { previewPdfFile }] = await Promise.all([import('../../utils/pdfGenerator'), import('../../utils/filePreview')]);
      const { blob } = await generateSalesTransactionPDF({
        document,
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
        formatAmount: formatConvertedAmount as never,
        tenantLogo: themeConfig?.logo,
        documentType: 'invoice',
        format: 'configured',
        save: false,
      });
      // Se muestra dentro de la página: una ventana emergente abierta tras consultar la factura la bloquea el navegador.
      previewPdfFile(blob, `factura_${document.number || 'sin-numero'}.pdf`);
      toast.success('Factura lista para imprimir.', { id: toastId });
    } catch { toast.error('No se pudo abrir la factura.', { id: toastId }); }
  };

  const close = (next: boolean) => { setOpen(next); if (!next) setSelected(null); };

  return (
    <>
      <button type="button" className="executive-kpi" onClick={() => setOpen(true)} title={`Abrir detalle de ${title}`}>
        <span className="executive-kpi-top"><span className="flex size-[38px] shrink-0 items-center justify-center rounded-[10px] bg-[#72bf44] text-[#00402f]"><CardIcon className="size-5" /></span><span className="executive-kpi-label">{title}</span><ArrowUpRight className="executive-kpi-arrow" /></span>
        {/* El resumen del servidor no separa lo vencido: esa tarjeta suma las facturas una a una. */}
        <span className="executive-kpi-value">{(overdueOnly ? detail : summary).isPending ? '…' : (overdueOnly ? detail : summary).isError ? '—' : money(overdueOnly ? detailTotal : total)}</span>
        <span className="executive-kpi-change">{(overdueOnly ? detail : summary).isError ? 'No se pudo consultar' : overdueOnly ? (detail.isPending ? 'Consultando facturas…' : `${rows.length.toLocaleString('es-NI')} ${rows.length === 1 ? 'factura vencida' : 'facturas vencidas'} al día de hoy`) : `${count.toLocaleString('es-NI')} ${count === 1 ? 'factura pendiente' : 'facturas pendientes'} al día de hoy`}</span>
      </button>

      <Dialog open={open} onOpenChange={close}>
        {/* La vista previa de archivos vive fuera de esta ventana: usarla no debe cerrarla. */}
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl" onInteractOutside={(event) => { if ((event.target as Element | null)?.closest?.('dialog')) event.preventDefault(); }}>
          <DialogHeader>
            <DialogTitle className="nh-module-title">{selected ? `Factura ${selected.number}` : title}</DialogTitle>
            <DialogDescription>{selected ? selected.customer : overdueOnly ? 'Facturas vencidas al día de hoy' : 'Saldo pendiente al día de hoy'}</DialogDescription>
          </DialogHeader>

          {selected ? <InvoiceDetail row={selected} money={money} display={display} overdueOnly={overdueOnly} /> : detail.isPending ? <p className="py-10 text-center text-sm text-muted-foreground" role="status">Cargando…</p>
            : detail.isError ? <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">No se pudo cargar el detalle.</p>
            : <>
              <div className="grid gap-3 sm:grid-cols-3">
                {overdueOnly ? <>
                  <SalesKpiCard title="Total vencido" value={money(lateTotal)} tone={lateTotal > 0 ? 'bad' : 'default'} />
                  <SalesKpiCard title="Facturas vencidas" value={rows.length} />
                  <SalesKpiCard title="Clientes con atraso" value={new Set(rows.map((row) => row.customer)).size} />
                </> : <>
                  <SalesKpiCard title="Total por cobrar" value={money(detailTotal)} />
                  <SalesKpiCard title="Al día" value={money(detailTotal - lateTotal)} />
                  <SalesKpiCard title="Vencido" value={money(lateTotal)} tone={lateTotal > 0 ? 'bad' : 'default'} />
                </>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:mr-auto sm:w-64"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Buscar cliente o factura" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar cliente o factura" /></div>
                {!overdueOnly && <select aria-label="Mostrar" className="h-10 rounded-xl border border-border/60 bg-background px-3 text-sm" value={onlyLate ? 'late' : 'all'} onChange={(event) => setOnlyLate(event.target.value === 'late')}><option value="all">Todas</option><option value="late">Vencidas</option></select>}
                <Button type="button" variant="outline" className="h-10 gap-2 rounded-xl" onClick={() => void exportFile('excel')} disabled={!visible.length}><FileSpreadsheet className="size-4" /> Excel</Button>
                <Button type="button" variant="outline" className="h-10 gap-2 rounded-xl" onClick={() => void exportFile('pdf')} disabled={!visible.length}><FileText className="size-4" /> PDF</Button>
              </div>
              <div className="overflow-x-auto rounded-xl border border-border/60">
                <table data-responsive-cards="false" className="w-full min-w-[640px] text-sm">
                  <thead className="bg-muted/60 text-left text-xs font-bold"><tr><th className="px-3 py-2">Cliente / factura</th><th className="px-3 py-2">Vence</th><th className="px-3 py-2">Atraso</th>{!overdueOnly && <th className="px-3 py-2 text-right">Monto original</th>}<th className="px-3 py-2 text-right">Saldo</th></tr></thead>
                  <tbody>
                    {customers.map((customer) => {
                      const isOpen = expanded.has(customer.name) || Boolean(needle);
                      return (
                        <Fragment key={customer.name}>
                          <tr className="border-t border-border/50 font-bold">
                            <td className="px-3 py-2" colSpan={3}><button type="button" className="inline-flex items-center gap-1.5 text-left" aria-expanded={isOpen} onClick={() => toggle(customer.name)}>{isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{customer.name} ({customer.list.length})</button></td>
                            {!overdueOnly && <td className="px-3 py-2 text-right tabular-nums">{money(customer.original)}</td>}
                            <td className="px-3 py-2 text-right tabular-nums">{money(customer.balance)}</td>
                          </tr>
                          {isOpen && customer.list.map((row) => (
                            <tr key={row.id} className="cursor-pointer border-t border-border/30 hover:bg-muted/40" onClick={() => setSelected(row)}>
                              <td className="px-3 py-1.5 pl-9"><button type="button" className="font-semibold underline underline-offset-2" title="Ver detalle de la factura">{row.number}</button></td>
                              <td className="px-3 py-1.5">{shortDate(row.dueDate)}</td>
                              <td className={`px-3 py-1.5 ${row.daysLate ? 'font-bold text-destructive' : 'text-muted-foreground'}`}>{row.daysLate ? `${row.daysLate} ${row.daysLate === 1 ? 'día' : 'días'}` : 'Al día'}</td>
                              {!overdueOnly && <td className="px-3 py-1.5 text-right tabular-nums">{money(row.original)}</td>}
                              <td className="px-3 py-1.5 text-right tabular-nums">{money(row.balance)}</td>
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })}
                    {customers.length === 0 && <tr><td colSpan={overdueOnly ? 4 : 5} className="px-3 py-8 text-center text-muted-foreground">{rows.length ? 'Nada coincide con la búsqueda.' : overdueOnly ? 'No hay facturas vencidas.' : 'Ningún cliente tiene saldo pendiente.'}</td></tr>}
                  </tbody>
                </table>
              </div>
            </>}

          <DialogFooter>
            {selected && <Button type="button" variant="outline" className="gap-1 sm:mr-auto" onClick={() => setSelected(null)}><ChevronLeft className="size-4" /> Volver</Button>}
            {selected && <Button type="button" variant="outline" className="gap-2" onClick={() => void viewAndPrint(selected)}><Printer className="size-4" /> Ver e imprimir</Button>}
            <Button type="button" onClick={() => { close(false); onOpenInvoices(); }}>Ver en Facturas</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Detalle de una factura pendiente, sin salir del dashboard. */
function InvoiceDetail({ row, money, display, overdueOnly }: { row: Row; overdueOnly: boolean; money: (amount: number) => string; display: (amount: number, currency?: string, rate?: number) => number }) {
  const invoice = useTenantQuery<any>(['sales', 'receivable-invoice', row.id], (signal) => invoicesService.getById(row.id, signal), { staleTime: 30_000 });
  if (invoice.isPending) return <p className="py-10 text-center text-sm text-muted-foreground" role="status">Cargando…</p>;
  if (invoice.isError) return <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">No se pudo cargar la factura.</p>;

  const data = invoice.data?.data ?? invoice.data;
  const amount = (value: unknown) => money(display(Number(value || 0), data.currency, Number(data.exchangeRate || 0)));
  const facts = [['Fecha', shortDate(String(data.date || '').slice(0, 10))], ['Vence', shortDate(row.dueDate)], ['Atraso', row.daysLate ? `${row.daysLate} ${row.daysLate === 1 ? 'día' : 'días'}` : 'Al día']];
  const totals = [['Subtotal', amount(data.subtotal)], ['Descuento', amount(data.discountAmount)], ['Impuesto', amount(data.taxAmount)], ...(overdueOnly ? [] : [['Monto original', money(row.original)]]), ['Abonado', money(row.original - row.balance)], ['Saldo pendiente', money(row.balance)]];

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-3 gap-3 rounded-xl border border-border/60 p-3 text-sm">
        {facts.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-bold">{value}</dd></div>)}
      </dl>
      <div className="overflow-x-auto rounded-xl border border-border/60">
        <table data-responsive-cards="false" className="w-full min-w-[480px] text-sm">
          <thead className="bg-muted/60 text-left text-xs font-bold"><tr><th className="px-3 py-2">Descripción</th><th className="px-3 py-2 text-right">Cantidad</th><th className="px-3 py-2 text-right">Precio</th><th className="px-3 py-2 text-right">Total</th></tr></thead>
          <tbody>
            {(data.items || []).map((item: any, index: number) => (
              <tr key={item.id || index} className="border-t border-border/30">
                <td className="px-3 py-1.5">{item.product?.name || item.description || '—'}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{Number(item.quantity || 0).toLocaleString('es-NI')}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{amount(item.unitPrice)}</td>
                <td className="px-3 py-1.5 text-right tabular-nums">{amount(item.total)}</td>
              </tr>
            ))}
            {!data.items?.length && <tr><td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">Esta factura no tiene líneas de detalle.</td></tr>}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto w-full max-w-xs space-y-1 text-sm">
        {totals.map(([label, value]) => <div key={label} className={`flex justify-between gap-4 ${label === 'Saldo pendiente' ? 'border-t border-border/60 pt-1 font-extrabold' : ''}`}><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>)}
      </dl>
    </div>
  );
}
