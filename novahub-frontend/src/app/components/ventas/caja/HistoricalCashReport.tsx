import { useSectionPageSize } from '../../../hooks/useSectionPageSize';
import { PageSizeSelect } from '../../ui/PageSizeSelect';
import { Table } from "@/app/components/ui/table";
import { formatDateOnly } from '../../../utils/dateFormat';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BarChart3, Download, FileText, ListChecks, Loader2, RefreshCw, WalletCards, X } from 'lucide-react';
import { Badge } from '../../ui/badge';
import { Button } from '../../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../ui/card';
import { DateField } from '../../ui/DateField';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';
import { useAuth } from '../../../contexts/AuthContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { cajaService, type HistoricalCashReport as HistoricalCashReportData, type HistoricalCashSessionDetail } from '../../../services/caja.service';
import { getApiErrorMessage } from '../../../services/api';
import { generateHistoricalCashReportPDF } from '../../../utils/pdfGenerator';
import { PdfDownloadButton } from '../../ui/PdfDownloadButton';
import type { PdfDownloadFormat } from '../../../utils/pdfDownloadFormats';
import { formatCurrencyAmount, formatQuantityNumber } from '../../../utils/currency';
import { CashMovementsReportDialog } from './CashMovementsReportDialog';

const today = new Date();
const thirtyDaysAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
const inputDate = (date: Date) => date.toISOString().slice(0, 10);
const PAYMENT_LABELS: Record<string, string> = {
  CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', CHECK: 'Cheque', OTHER: 'Otro',
};

const emptyReport: HistoricalCashReportData = {
  items: [], total: 0, page: 1, pageSize: 25, pages: 0, aggregationComplete: true,
  filters: {},
  summary: { sessions: 0, closedSessions: 0, saleCount: 0, byPaymentMethod: {} },
  options: { registers: [], cashiers: [], branches: [] },
};

const amount = (value: unknown, currency = 'NIO') => formatCurrencyAmount(value, currency);
const signedAmount = (value: unknown, currency = 'NIO') => `${Number(value || 0) >= 0 ? '+' : ''}${amount(value, currency)}`;

export function HistoricalCashReport({ initialRegisterId, canExport = true }: { initialRegisterId?: string; canExport?: boolean }) {
  const { user } = useAuth();
  const { themeConfig } = useTheme();
  const [filters, setFilters] = useState({
    dateFrom: inputDate(thirtyDaysAgo),
    dateTo: inputDate(today),
    branchId: '',
    registerId: initialRegisterId && initialRegisterId !== 'ALL' ? initialRegisterId : '',
    cashierId: '',
    paymentMethod: '',
    status: '',
    page: 1,
  });
  const [pageSize, setPageSize, pageSizeReady] = useSectionPageSize('sales.cash-history');
  const [report, setReport] = useState<HistoricalCashReportData>(emptyReport);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [sessionDetail, setSessionDetail] = useState<HistoricalCashSessionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailExporting, setDetailExporting] = useState(false);
  const [error, setError] = useState('');
  const [movementReportOpen, setMovementReportOpen] = useState(false);
  const [sessionReport, setSessionReport] = useState<{ id: string; label: string; closed: boolean } | null>(null);
  const openSessionReport = (session: any) => setSessionReport({
    id: session.id,
    label: `${session.register?.name || 'Sin caja'} · turno del ${new Date(session.openedAt || session.date).toLocaleDateString('es-NI')}`,
    closed: session.status === 'CLOSED',
  });

  const loadReport = useCallback(async (nextFilters = filters) => {
    setLoading(true);
    setError('');
    try {
      setReport(await cajaService.getHistoricalCashReport({ ...nextFilters, pageSize }));
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo cargar el reporte histórico de caja.'));
    } finally {
      setLoading(false);
    }
  }, [filters, pageSize]);

  // Carga al entrar y al cambiar el tamaño de página; los filtros esperan a «Aplicar filtros».
  useEffect(() => { if (pageSizeReady) void loadReport(); }, [pageSize, pageSizeReady]);

  const updateFilter = (key: string, value: string) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };
  const summary = report.summary || {};
  const paymentRows = useMemo(() => Object.entries(summary.byPaymentMethod || {}), [summary.byPaymentMethod]);
  const setPage = (page: number) => {
    const next = { ...filters, page };
    setFilters(next);
    void loadReport(next);
  };

  const exportPdf = async (format: PdfDownloadFormat = 'configured') => {
    setExporting(true);
    try {
      await generateHistoricalCashReportPDF({
        report,
        tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Nuestra Empresa',
        tenantLogo: themeConfig?.logo || user?.sessionBranding?.logo || user?.clientTenant?.logo || null,
        format,
      });
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo generar el PDF del reporte.'));
    } finally {
      setExporting(false);
    }
  };

  const loadSessionDetail = async (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setDetailLoading(true);
    setError('');
    try {
      setSessionDetail(await cajaService.getHistoricalCashSessionDetail(sessionId));
    } catch (err) {
      setSessionDetail(null);
      setError(getApiErrorMessage(err, 'No se pudo cargar el detalle de la sesión.'));
    } finally {
      setDetailLoading(false);
    }
  };

  // Con `sessionId` se descarga desde la fila, sin desplegar el cierre.
  const exportSessionDetail = async (format: PdfDownloadFormat = 'configured', sessionId?: string) => {
    if (!sessionId && !sessionDetail) return;
    setDetailExporting(true);
    try {
      const detail = sessionId ? await cajaService.getHistoricalCashSessionDetail(sessionId) : sessionDetail!;
      const { generateCashClosureReportPDF } = await import('../../../utils/pdfGenerator');
      await generateCashClosureReportPDF({
        detail,
        tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Nuestra Empresa',
        tenantLogo: themeConfig?.logo || user?.sessionBranding?.logo || user?.clientTenant?.logo || null,
        format,
      });
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo generar el cierre gerencial en PDF.'));
    } finally {
      setDetailExporting(false);
    }
  };

  const detailAmount = (value: unknown, currency = 'NIO') => amount(value, currency);

  return (
    <div className="space-y-5 min-w-0">
      {movementReportOpen && <CashMovementsReportDialog
        initialDateFrom={filters.dateFrom}
        initialDateTo={filters.dateTo}
        initialRegisterId={filters.registerId}
        branchId={filters.branchId}
        registers={report.options.registers}
        onClose={() => setMovementReportOpen(false)}
      />}
      {sessionReport && <CashMovementsReportDialog
        sessionId={sessionReport.id}
        sessionLabel={sessionReport.label}
        closedSession={sessionReport.closed}
        onClose={() => setSessionReport(null)}
      />}
      <Card className="border-border/50 shadow-sm">
        <CardHeader className="gap-3 pb-4">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-lg font-black uppercase tracking-tight">
                <BarChart3 className="size-5 text-primary" /> Reporte histórico de caja
              </CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">Consolidado por fecha, sucursal, caja, cajero, forma de pago, diferencias y depósitos.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="gap-2" onClick={() => void loadReport()} disabled={loading}>
                <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} /> Actualizar
              </Button>
              {canExport && (
                <Button type="button" variant="outline" className="gap-2" onClick={() => setMovementReportOpen(true)}>
                  <ListChecks className="size-4" /> Reporte de transacciones
                </Button>
              )}
              {canExport && (
                <PdfDownloadButton
                  onDownload={(format) => void exportPdf(format)}
                  disabled={exporting || loading || report.items.length === 0}
                  className="gap-2"
                >
                  {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />} Generar PDF
                </PdfDownloadButton>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8">
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Desde
            <DateField
              value={filters.dateFrom}
              onChange={(value) => updateFilter('dateFrom', value)}
              maxDate={filters.dateTo || undefined}
              placeholder="Fecha desde"
              title="Fecha desde"
            />
          </label>
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Hasta
            <DateField
              value={filters.dateTo}
              onChange={(value) => updateFilter('dateTo', value)}
              minDate={filters.dateFrom || undefined}
              placeholder="Fecha hasta"
              title="Fecha hasta"
            />
          </label>
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Sucursal
            <Select value={filters.branchId || 'ALL'} onValueChange={(value) => updateFilter('branchId', value === 'ALL' ? '' : value)}><SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger><SelectContent><SelectItem value="ALL">Todas</SelectItem>{report.options.branches.map((branch) => <SelectItem key={branch.id} value={branch.id}>{branch.name} ({branch.code})</SelectItem>)}</SelectContent></Select>
          </label>
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Caja
            <Select value={filters.registerId || 'ALL'} onValueChange={(value) => updateFilter('registerId', value === 'ALL' ? '' : value)}><SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger><SelectContent><SelectItem value="ALL">Todas</SelectItem>{report.options.registers.map((register) => <SelectItem key={register.id} value={register.id}>{register.code} · {register.name}</SelectItem>)}</SelectContent></Select>
          </label>
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Cajero
            <Select value={filters.cashierId || 'ALL'} onValueChange={(value) => updateFilter('cashierId', value === 'ALL' ? '' : value)}><SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger><SelectContent><SelectItem value="ALL">Todos</SelectItem>{report.options.cashiers.map((cashier) => <SelectItem key={cashier.id} value={cashier.id}>{cashier.name}</SelectItem>)}</SelectContent></Select>
          </label>
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Forma de pago
            <Select value={filters.paymentMethod || 'ALL'} onValueChange={(value) => updateFilter('paymentMethod', value === 'ALL' ? '' : value)}><SelectTrigger><SelectValue placeholder="Todas" /></SelectTrigger><SelectContent><SelectItem value="ALL">Todas</SelectItem>{Object.entries(PAYMENT_LABELS).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent></Select>
          </label>
          <label className="space-y-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Estado
            <Select value={filters.status || 'ALL'} onValueChange={(value) => updateFilter('status', value === 'ALL' ? '' : value)}><SelectTrigger><SelectValue placeholder="Todos" /></SelectTrigger><SelectContent><SelectItem value="ALL">Todos</SelectItem><SelectItem value="CLOSED">Cerradas</SelectItem><SelectItem value="OPEN">Abiertas</SelectItem><SelectItem value="COUNTING">En arqueo</SelectItem></SelectContent></Select>
          </label>
          <div className="flex items-end xl:col-span-2"><Button className="w-full" onClick={() => void loadReport()} disabled={loading}>Aplicar filtros</Button></div>
        </CardContent>
      </Card>

      {error && <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"><AlertTriangle className="mt-0.5 size-4 shrink-0" />{error}</div>}
      {!report.aggregationComplete && <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 size-4 shrink-0" />El rango contiene más de 10,000 sesiones; los totales visibles están limitados al bloque agregado.</div>}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ['Sesiones', summary.sessions || 0, 'text-foreground'],
          ['Ventas C$', amount(summary.salesNIO, 'NIO'), 'text-emerald-600 dark:text-emerald-400'],
          ['Ventas $', amount(summary.salesUSD, 'USD'), 'text-sky-600 dark:text-sky-400'],
          ['Diferencia C$', signedAmount(summary.differenceNIO, 'NIO'), Number(summary.differenceNIO || 0) < 0 ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'],
        ].map(([label, value, color]) => <Card key={String(label)} className="border-border/50 shadow-sm"><CardContent className="p-4"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</p><p className={`mt-2 text-2xl font-black ${color}`}>{value}</p></CardContent></Card>)}
      </div>

      <Card className="border-border/50 shadow-sm">
        <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base font-black"><WalletCards className="size-4 text-primary" /> Desglose por forma de pago</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {paymentRows.map(([method, value]: [string, any]) => <div key={method} className="rounded-xl border border-border/50 bg-muted/20 p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-bold">{PAYMENT_LABELS[method] || method}</p><Badge variant="outline">{formatQuantityNumber(value.count || 0)}</Badge></div><p className="mt-2 font-mono text-sm">{amount(value.amountNIO, 'NIO')}</p><p className="font-mono text-xs text-muted-foreground">{amount(value.amountUSD, 'USD')}</p></div>)}
        </CardContent>
      </Card>

      <Card className="border-border/50 shadow-sm">
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3"><CardTitle className="text-base font-black">Sesiones consolidadas</CardTitle><Badge variant="secondary">{formatQuantityNumber(report.total)} registros</Badge></CardHeader>
        <CardContent className="p-0">
          {loading ? <div className="flex items-center justify-center py-16 text-muted-foreground"><Loader2 className="mr-2 size-5 animate-spin" /> Cargando reporte…</div> : report.items.length === 0 ? <div className="py-16 text-center text-sm text-muted-foreground">No hay sesiones para los filtros seleccionados.</div> : <div className="overflow-x-auto"><Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[1180px] text-left text-sm"><thead className="border-y border-border/50 bg-muted/30 text-[10px] uppercase tracking-widest text-muted-foreground"><tr><th style={{ width: '8%' }} className="px-3 py-3">Fecha</th><th style={{ width: '13%' }} className="px-3 py-3">Sucursal / caja</th><th style={{ width: '10%' }} className="px-3 py-3">Cajero</th><th style={{ width: '7%' }} className="px-3 py-3">Estado</th><th style={{ width: '8%' }} className="px-3 py-3 text-right">Ventas C$</th><th style={{ width: '7%' }} className="whitespace-nowrap px-3 py-3 text-right">Ventas $</th><th style={{ width: '8%' }} className="px-3 py-3 text-right">Diferencia</th><th style={{ width: '8%' }} className="px-3 py-3 text-right">Depósito</th><th style={{ width: '28%', minWidth: 340 }} className="px-3 py-3 text-right">Detalle</th></tr></thead><tbody className="divide-y divide-border/40">{report.items.map((item: any) => <tr key={item.id} className="hover:bg-muted/20"><td className="whitespace-nowrap px-3 py-3 align-top"><p className="font-bold">{formatDateOnly(item.date)}</p><p className="text-xs text-muted-foreground">{item.closedAt ? `Cierre ${new Date(item.closedAt).toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}` : 'Sin cierre'}</p></td><td className="px-3 py-3 align-top"><p className="font-bold">{item.branch?.name || 'Sin sucursal'}</p><p className="text-xs text-muted-foreground">{item.register ? `${item.register.code} · ${item.register.name}` : 'Sin caja'}</p></td><td className="px-3 py-3 align-top">{item.openedBy?.name || '—'}</td><td className="px-3 py-3 align-top"><Badge variant={item.status === 'CLOSED' ? 'outline' : item.status === 'COUNTING' ? 'secondary' : 'default'}>{item.status === 'CLOSED' ? 'CERRADA' : item.status === 'COUNTING' ? 'EN ARQUEO' : 'ABIERTA'}</Badge><p className="mt-1 text-xs text-muted-foreground">{item.saleCount || 0} ventas</p></td><td className="whitespace-nowrap px-3 py-3 text-right font-mono">{amount(item.salesNIO, 'NIO')}</td><td className="whitespace-nowrap px-3 py-3 text-right font-mono">{amount(item.salesUSD, 'USD')}</td><td className={`whitespace-nowrap px-3 py-3 text-right font-mono font-bold ${Number(item.differenceNIO || 0) < 0 ? 'text-destructive' : ''}`}>{signedAmount(item.differenceNIO, 'NIO')}<p className="text-xs font-normal text-muted-foreground">{signedAmount(item.differenceUSD, 'USD')}</p></td><td className="whitespace-nowrap px-3 py-3 text-right font-mono">{amount(item.depositNIO, 'NIO')}<p className="text-xs text-muted-foreground">{amount(item.depositUSD, 'USD')}</p></td><td className="px-3 py-3"><div className="flex flex-wrap items-center justify-end gap-2">{canExport && <Button variant="outline" size="sm" className="gap-1.5 whitespace-nowrap" onClick={() => openSessionReport(item)}><ListChecks className="size-3.5" /> Transacciones</Button>}{canExport && !sessionDetail && !detailLoading && <><Button variant="outline" size="sm" className="gap-1.5 whitespace-nowrap" onClick={() => void exportSessionDetail('letter', item.id)} disabled={detailExporting}><Download className="size-3.5" /> Facturas</Button><Button size="sm" className="gap-1.5 whitespace-nowrap" onClick={() => void exportSessionDetail('roll-80', item.id)} disabled={detailExporting}><Download className="size-3.5" /> Gerencial</Button></>}<Button variant="outline" size="sm" className="gap-1.5 whitespace-nowrap" onClick={() => void loadSessionDetail(item.id)} disabled={detailLoading && selectedSessionId === item.id}><FileText className="size-3.5" /> Ver cierre</Button></div></td></tr>)}</tbody></Table></div>}
          {report.items.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 p-4"><p className="text-xs text-muted-foreground">Página {report.page} de {report.pages}</p><div className="flex flex-wrap items-center gap-2"><PageSizeSelect value={pageSize} onChange={(size) => { setPageSize(size); setFilters((current) => ({ ...current, page: 1 })); }} /><Button variant="outline" size="sm" disabled={report.page <= 1 || loading} onClick={() => setPage(report.page - 1)}>Anterior</Button><Button variant="outline" size="sm" disabled={report.page >= report.pages || loading} onClick={() => setPage(report.page + 1)}>Siguiente</Button></div></div>}
        </CardContent>
      </Card>

      {detailLoading && <Card className="border-primary/30 bg-primary/5 shadow-sm"><CardContent className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-5 animate-spin" /> Cargando el cierre gerencial…</CardContent></Card>}

      {sessionDetail && !detailLoading && <Card className="overflow-hidden border-primary/25 shadow-md">
        <CardHeader className="border-b border-border/50 bg-primary/[0.04] pb-4">
          <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg font-black uppercase tracking-tight"><FileText className="size-5 text-primary" /> Cierre gerencial de Caja</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">{sessionDetail.session.branch?.name || 'Sin sucursal'} · {sessionDetail.session.register?.code || 'Sin caja'} · {new Date(sessionDetail.session.openedAt).toLocaleDateString('es-NI')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {canExport && (
                <>
                  <Button type="button" variant="outline" className="gap-2" onClick={() => openSessionReport(sessionDetail.session)}>
                    <ListChecks className="size-4" /> Transacciones
                  </Button>
                  <Button type="button" variant="outline" className="gap-2" onClick={() => void exportSessionDetail('letter')} disabled={detailExporting}>
                    <Download className="size-4" /> Facturas
                  </Button>
                  <Button type="button" className="gap-2" onClick={() => void exportSessionDetail('roll-80')} disabled={detailExporting}>
                    <Download className="size-4" /> Gerencial
                  </Button>
                </>
              )}
              <Button type="button" variant="ghost" size="icon" className="text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar detalle" title="Cerrar" onClick={() => { setSessionDetail(null); setSelectedSessionId(''); }}><X className="size-4" /></Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Total facturado', `${detailAmount(sessionDetail.invoices.totals?.total?.NIO)} · ${detailAmount(sessionDetail.invoices.totals?.total?.USD, 'USD')}`, 'text-emerald-600 dark:text-emerald-400'],
              ['Pagos registrados', String(sessionDetail.payments.rows.length), 'text-sky-600 dark:text-sky-400'],
              ['Diferencia', `${detailAmount(sessionDetail.cash.difference.NIO)} · ${detailAmount(sessionDetail.cash.difference.USD, 'USD')}`, Number(sessionDetail.cash.difference.NIO || 0) < 0 ? 'text-destructive' : 'text-amber-600 dark:text-amber-400'],
              ['Depósito', `${detailAmount(sessionDetail.cash.deposit.NIO)} · ${detailAmount(sessionDetail.cash.deposit.USD, 'USD')}`, 'text-foreground'],
            ].map(([title, value, color]) => <div key={title} className="rounded-xl border border-border/50 bg-background p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{title}</p><p className={`mt-2 text-sm font-black ${color}`}>{value}</p></div>)}
          </div>

          <div className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
            <div className="rounded-xl border border-border/50">
              <div className="flex items-center justify-between border-b border-border/50 px-4 py-3"><p className="font-black">Facturación de la sesión</p><Badge variant="secondary">{formatQuantityNumber(sessionDetail.invoices.count)} documentos</Badge></div>
              <div className="max-h-72 overflow-auto"><Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[640px] text-left text-xs"><thead className="sticky top-0 bg-muted/80 text-[10px] uppercase tracking-widest text-muted-foreground"><tr><th className="px-3 py-2">Factura</th><th className="px-3 py-2">Cliente</th><th className="px-3 py-2">Estado</th><th className="px-3 py-2 text-right">Total</th></tr></thead><tbody className="divide-y divide-border/40">{sessionDetail.invoices.rows.length ? sessionDetail.invoices.rows.map((invoice: any) => <tr key={invoice.id}><td className="px-3 py-2 font-semibold">{invoice.number}</td><td className="max-w-[210px] truncate px-3 py-2">{invoice.customer}</td><td className="px-3 py-2"><Badge variant={['CANCELLED', 'VOIDED'].includes(String(invoice.status).toUpperCase()) ? 'destructive' : 'outline'}>{String(invoice.status || 'No aplica') === 'VOIDED' ? 'Anulada' : String(invoice.status || 'No aplica') === 'CANCELLED' ? 'Cancelada' : String(invoice.status || 'No aplica')}</Badge></td><td className="px-3 py-2 text-right font-mono">{detailAmount(invoice.total, invoice.currency)}</td></tr>) : <tr><td colSpan={4} className="px-3 py-8 text-center text-muted-foreground">No hay facturas asociadas.</td></tr>}</tbody></Table></div>
            </div>
            <div className="rounded-xl border border-border/50">
              <div className="flex items-center justify-between border-b border-border/50 px-4 py-3"><p className="font-black">Estados y pagos</p><Badge variant="secondary">{sessionDetail.payments.rows.length} pagos</Badge></div>
              <div className="space-y-3 p-4"><div className="flex flex-wrap gap-2">{Object.entries(sessionDetail.invoices.statuses || {}).map(([status, count]) => <Badge key={status} variant="outline">{status}: {count}</Badge>)}</div>{Object.entries(sessionDetail.payments.summary || {}).map(([method, value]: [string, any]) => <div key={method} className="flex items-center justify-between gap-3 border-b border-border/40 pb-2 text-sm last:border-0 last:pb-0"><span>{PAYMENT_LABELS[method] || method} <span className="text-xs text-muted-foreground">({formatQuantityNumber(value.count)})</span></span><span className="font-mono">{detailAmount(value.amountNIO)} · {detailAmount(value.amountUSD, 'USD')}</span></div>)}</div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-border/50 p-4"><p className="mb-3 font-black">Arqueo y denominaciones</p><div className="grid grid-cols-2 gap-3 text-sm"><div><p className="text-xs text-muted-foreground">Fondo inicial</p><p className="font-mono">{detailAmount(sessionDetail.cash.initial.NIO)} · {detailAmount(sessionDetail.cash.initial.USD, 'USD')}</p></div><div><p className="text-xs text-muted-foreground">Monto esperado</p><p className="font-mono">{detailAmount(sessionDetail.cash.expected.NIO)} · {detailAmount(sessionDetail.cash.expected.USD, 'USD')}</p></div><div><p className="text-xs text-muted-foreground">Monto contado</p><p className="font-mono">{detailAmount(sessionDetail.cash.counted.NIO)} · {detailAmount(sessionDetail.cash.counted.USD, 'USD')}</p></div><div><p className="text-xs text-muted-foreground">Denominaciones</p><p className="font-semibold">{sessionDetail.denominations.closing.length ? `${sessionDetail.denominations.closing.length} líneas de cierre` : 'No registradas'}</p></div></div></div>
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.04] p-4"><p className="mb-3 font-black">Alcance del cierre</p><div className="space-y-2 text-sm">{sessionDetail.unavailable.map((item) => <div key={item.label} className="flex items-start justify-between gap-3"><span>{item.label}</span><span className="text-right text-xs text-muted-foreground">{item.value}</span></div>)}</div></div>
          </div>
        </CardContent>
      </Card>}
    </div>
  );
}
