import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { ArrowLeftRight, Ban, CheckCircle2, Download, Eye, FileSpreadsheet, FileText, HandCoins, Plus, Printer, Receipt } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { CompactDocumentList } from './CompactDocumentList';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../ui/sheet';
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '../ui/dropdown-menu';
import { EditableDataTable, type ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { SalesListToolbar } from './SalesListToolbar';
import { SalesKpiCard } from './SalesKpiCard';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';
import { SaldosFavorDialog } from './SaldosFavorDialog';
import { NuevaConciliacionView } from './NuevaConciliacionView';
import { useOrderCancellations } from '../ui/OrderCancellation';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useBranchScope } from '../../hooks/useBranchScope';
import { api, getApiErrorMessage } from '../../services/api';
import { paymentsService, reconciliationsService, type Reconciliation } from '../../services/ventas.service';
import { exportReconciliationsCsv, exportReconciliationsXlsx, printReconciliation, reconciliationModeLabel, reconciliationStatusLabel } from '../../utils/reconciliationExport';
import type { SalesPageSize } from '../../types';
import { favorTerms } from '../../utils/favorTerminology';

const PREFERENCE_KEY = 'sales.reconciliations';
const STATUS_OPTIONS = [['', 'Todas'], ['ACTIVE', 'Vigentes'], ['VOIDED', 'Anuladas']] as const;

const statusBadge = (status: string) => (
  <Badge className={`border-none px-2 py-0.5 text-[9px] font-black ${status === 'ACTIVE' ? 'bg-emerald-500/10 text-emerald-700' : 'bg-destructive/10 text-destructive'}`}>
    {reconciliationStatusLabel(status)}
  </Badge>
);

/** Conciliación: aplica anticipos y saldos a favor de un cliente a sus facturas pendientes. */
export function ConciliacionView({ onChanged }: { onChanged?: () => void }) {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const { selectedBranchId } = useBranchScope();
  const { formatExplicitAmount, baseCurrency } = useCurrency();
  const tenantKey = user?.tenantId || user?.clientTenantId;

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState('');
  const [currency, setCurrency] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<SalesPageSize>(50);
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [newOpen, setNewOpen] = useState(false);
  const [newCustomerId, setNewCustomerId] = useState<string | undefined>();
  const [newSession, setNewSession] = useState(0);
  const [favorOpen, setFavorOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<Reconciliation | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => { const id = window.setTimeout(() => { setDebouncedSearch(search.trim()); setPage(1); }, 300); return () => window.clearTimeout(id); }, [search]);

  const filters = useMemo(() => ({
    search: debouncedSearch || undefined, dateFrom: dateFrom || undefined, dateTo: dateTo || undefined,
    status: status || undefined, currency: currency || undefined, branchId: selectedBranchId || undefined,
  }), [debouncedSearch, dateFrom, dateTo, status, currency, selectedBranchId]);

  const listQuery = useQuery({
    queryKey: ['sales', 'reconciliations', tenantKey, page, pageSize, filters],
    queryFn: ({ signal }) => reconciliationsService.getAll({ page, pageSize, ...filters } as any, signal),
    placeholderData: keepPreviousData,
  });
  const summaryQuery = useQuery({
    queryKey: ['sales', 'reconciliations-summary', tenantKey, filters],
    queryFn: ({ signal }) => reconciliationsService.getSummary(filters as any, signal),
    placeholderData: keepPreviousData,
  });
  const customersQuery = useQuery({
    queryKey: ['sales', 'reconciliations-customers', tenantKey],
    queryFn: ({ signal }) => paymentsService.getAllCustomerLookup({}, signal),
    staleTime: 60_000,
  });
  const detailQuery = useQuery({
    queryKey: ['sales', 'reconciliations-detail', tenantKey, detailId],
    queryFn: ({ signal }) => reconciliationsService.getById(String(detailId), signal),
    enabled: Boolean(detailId),
  });

  const cancellations = useOrderCancellations('RECONCILIATION');
  const pendingVoidIds = new Set((cancellations.data || []).filter((item) => item.status === 'PENDING').map((item) => item.documentId));

  const rows = listQuery.data?.data || [];
  const meta = listQuery.data?.meta;
  const summary = summaryQuery.data;
  const canCreate = canPerform('SALES_PAYMENTS', 'pay');
  const canVoid = canPerform('SALES_PAYMENTS', 'cancel');
  const canExport = canPerform('SALES_PAYMENTS', 'export');
  const filterActive = Boolean(status || currency || dateFrom || dateTo || layoutMode !== 'table');
  const formatBase = (value: number) => formatExplicitAmount(value, baseCurrency as any);
  // Datos de la factura a la que se aplicó y del anticipo o saldo del que salió, para seguir el flujo completo.
  const invoiceSummary = (line: Reconciliation['lines'][number]) => [
    line.invoiceDate ? String(line.invoiceDate).slice(0, 10) : null,
    line.invoiceTotal != null ? `total ${formatExplicitAmount(line.invoiceTotal, (line.invoiceCurrency || baseCurrency) as any)}` : null,
    line.invoiceBalance != null ? `saldo actual ${formatExplicitAmount(line.invoiceBalance, (line.invoiceCurrency || baseCurrency) as any)}` : null,
  ].filter(Boolean).join(' · ');
  const sourceSummary = (line: Reconciliation['lines'][number]) => [
    line.sourceType === 'ADVANCE' ? favorTerms().Term : 'Devoluciones / apertura',
    line.sourceDate ? String(line.sourceDate).slice(0, 10) : null,
    line.sourceAmount != null ? `recibido ${formatExplicitAmount(line.sourceAmount, (line.sourceCurrency || line.currency) as any)}` : null,
  ].filter(Boolean).join(' · ');

  const refreshAll = async () => { await queryClient.invalidateQueries({ queryKey: ['sales'] }); onChanged?.(); };

  const openNew = (customerId?: string) => { setNewCustomerId(customerId); setNewSession((value) => value + 1); setFavorOpen(false); setNewOpen(true); };

  const runExport = async (kind: 'xlsx' | 'csv') => {
    setExporting(true);
    try {
      // Con los mismos filtros que la lista, sin la paginación.
      const all = await reconciliationsService.getAll({ ...filters, report: true, page: 1, pageSize: 5000 } as any);
      if (!all.data.length) { toast.info('No hay conciliaciones para exportar con estos filtros.'); return; }
      if (kind === 'xlsx') await exportReconciliationsXlsx(all.data); else exportReconciliationsCsv(all.data);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo exportar.'));
    } finally {
      setExporting(false);
    }
  };

  const submitVoid = async () => {
    if (!voidTarget || voiding) return;
    if (voidReason.trim().length < 3) { toast.error('Indica el motivo de la anulación.'); return; }
    setVoiding(true);
    try {
      await api.post('/order-cancellations', { documentType: 'RECONCILIATION', documentId: voidTarget.id, reason: voidReason.trim() });
      await queryClient.invalidateQueries({ queryKey: ['order-cancellations', 'RECONCILIATION'] });
      toast.success(`Solicitud enviada. ${voidTarget.number} sigue vigente hasta que Contabilidad la apruebe.`);
      setVoidTarget(null); setVoidReason('');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo enviar la solicitud.'));
    } finally {
      setVoiding(false);
    }
  };

  const columns: ColumnDef<Reconciliation>[] = [
    { key: 'number', header: 'N° Conciliación', width: '150px', render: (value) => <span className="font-mono text-[11px] font-black text-primary">{String(value)}</span> },
    { key: 'customer', header: 'Cliente', render: (_value, row) => <span className="text-xs font-semibold">{row.customer?.name || '—'}</span>, copyValue: (row) => row.customer?.name },
    { key: 'date', header: 'Fecha', width: '110px', render: (value) => <span className="whitespace-nowrap text-xs text-muted-foreground">{String(value || '').slice(0, 10)}</span> },
    {
      key: 'invoiceNumbers', header: 'Facturas', copyValue: (row) => row.invoiceNumbers.join(', '), render: (_value, row) => {
        const invoices = [...new Map(row.lines.map((line) => [line.invoiceId, line])).values()];
        return <CompactDocumentList title="facturas" items={invoices.map((line) => ({ key: String(line.invoiceId), label: line.invoiceNumber || '—', detail: invoiceSummary(line) }))} />;
      },
    },
    {
      key: 'lines', header: 'Origen del saldo', copyValue: (row) => [...new Set(row.lines.map((line) => line.sourceNumber || 'Notas de crédito / apertura'))].join(', '), render: (_value, row) => {
        const sources = [...new Map(row.lines.map((line) => [line.sourcePaymentId || `other-${line.sourceType}`, line])).values()];
        return <CompactDocumentList title="orígenes" items={sources.map((line) => ({ key: line.sourcePaymentId || `other-${line.sourceType}`, label: line.sourceNumber || 'Notas de crédito / apertura', detail: sourceSummary(line) }))} />;
      },
    },
    {
      key: 'totalBase', header: 'Aplicado', width: '170px', render: (_value, row) => {
        const byCurrency = new Map<string, number>();
        for (const line of row.lines) byCurrency.set(line.currency, (byCurrency.get(line.currency) || 0) + line.amount);
        return (
          <div className="flex flex-col">
            <span className="text-[13px] font-black tabular-nums text-emerald-600">{formatBase(row.totalBase)}</span>
            {[...byCurrency].filter(([code]) => code !== baseCurrency).map(([code, amount]) => <span key={code} className="text-[10px] text-muted-foreground">{formatExplicitAmount(amount, code as any)} orig.</span>)}
          </div>
        );
      },
    },
    {
      key: 'status', header: 'Estado', width: '110px', render: (value, row) => (
        <div className="flex flex-col items-start gap-1">
          {statusBadge(String(value))}
          {value === 'ACTIVE' && pendingVoidIds.has(row.id) && <span className="text-[10px] font-bold text-amber-600">Anulación por aprobar</span>}
        </div>
      ),
    },
  ];

  const detail = detailQuery.data;

  if (newOpen) {
    return (
      <NuevaConciliacionView
        key={newSession}
        customers={customersQuery.data || []}
        initialCustomerId={newCustomerId}
        onCancel={() => setNewOpen(false)}
        onCreated={(created) => { setNewOpen(false); void refreshAll(); setDetailId(created.id); }}
      />
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <h2 className="nh-module-title text-foreground" data-tour="sales-list-title">Conciliación</h2>

      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={summaryQuery.isFetching}>
        {summaryQuery.isError && <p role="alert" className="text-xs text-destructive">No se pudieron calcular los indicadores. <button type="button" className="underline" onClick={() => void summaryQuery.refetch()}>Reintentar</button></p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SalesKpiCard title="Conciliaciones" value={summary ? summary.count : '—'} sub={summary ? `${summary.voided} anulada${summary.voided === 1 ? '' : 's'}` : undefined} icon={CheckCircle2}
            active={status === 'ACTIVE'} onClick={() => { setStatus(status === 'ACTIVE' ? '' : 'ACTIVE'); setPage(1); }} />
          <SalesKpiCard title={`Total conciliado (${baseCurrency})`} value={summary ? formatBase(summary.reconciledBase) : '—'}
            sub={summary?.reconciledByCurrency.filter((item) => item.currency !== baseCurrency).map((item) => formatExplicitAmount(item.amount, item.currency as any)).join(' · ') || undefined} icon={Receipt} />
          <SalesKpiCard title={`${favorTerms().Terms}`} value={summary ? formatBase(summary.favor.totalBase) : '—'} sub={summary ? `${summary.favor.customers} cliente${summary.favor.customers === 1 ? '' : 's'} · ver detalle` : undefined} icon={HandCoins}
            hint={`Ver los clientes con ${favorTerms().term}`} onClick={() => setFavorOpen(true)} active={favorOpen} tone={summary && summary.favor.totalBase > 0 ? 'good' : 'default'} />
          <SalesKpiCard title="Facturas pendientes" value={summary ? summary.pendingInvoices : '—'} sub="con saldo por cobrar" icon={FileText} />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <SalesListToolbar
          searchPlaceholder={`Buscar por N°, cliente, factura o ${favorTerms().term}…`}
          searchValue={search}
          onSearchChange={setSearch}
          moreLabel="Conciliación"
          moreOptions={canExport ? (
            <>
              <DropdownMenuLabel>Exportar con los filtros actuales</DropdownMenuLabel>
              <DropdownMenuItem disabled={exporting} onSelect={() => void runExport('xlsx')}><FileSpreadsheet className="size-4" /> Excel (.xlsx)</DropdownMenuItem>
              <DropdownMenuItem disabled={exporting} onSelect={() => void runExport('csv')}><Download className="size-4" /> CSV</DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          ) : undefined}
          preferenceKey={PREFERENCE_KEY}
          columnOptions={columns.map((column) => ({ key: String(column.key), label: column.header }))}
          filterActive={filterActive}
          filters={<>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</span>
              <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Filtrar por estado" className="h-10 w-full rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest">
                {STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Moneda</span>
              <select value={currency} onChange={(event) => { setCurrency(event.target.value); setPage(1); }} aria-label="Filtrar por moneda" className="h-10 w-full rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest">
                <option value="">Todas</option><option value="NIO">NIO</option><option value="USD">USD</option>
              </select>
            </label>
            <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha</span>
              <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); setPage(1); }} />
            </div>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vista</span>
              <ViewLayoutSelect preferenceKey={PREFERENCE_KEY} value={layoutMode} onChange={(value) => setLayoutMode(value === 'cards' ? 'cards' : 'table')} ariaLabel="Elegir distribución de conciliaciones" className="w-full" />
            </label>
          </>}
          createAction={canCreate && (
            <Button onClick={() => openNew()} data-toolbar-role="primary" className="h-10 gap-2 rounded-xl border border-primary/20 bg-primary px-4 text-[10px] font-black uppercase tracking-widest text-primary-foreground shadow-xl shadow-primary/20 hover:bg-primary/90">
              <Plus className="size-4" /> Nueva conciliación
            </Button>
          )}
        />
        {listQuery.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(listQuery.error, 'No se pudieron cargar las conciliaciones.')} <button type="button" className="underline" onClick={() => void listQuery.refetch()}>Reintentar</button></p>}
        <EditableDataTable<Reconciliation>
          preferenceKey={PREFERENCE_KEY}
          data={rows}
          columns={columns}
          showColumnVisibility={false}
          applySavedColumnVisibility
          isLoading={listQuery.isPending}
          pagination={meta ? { page: meta.page, pageSize: meta.pageSize as SalesPageSize, total: meta.total, totalPages: meta.totalPages, onPageChange: setPage, onPageSizeChange: (size) => { setPageSize(size); setPage(1); } } : undefined}
          onRowClick={(row) => setDetailId(row.id)}
          actionsWidth="w-28"
          fitContent
          showHorizontalControls
          verticalScroll
          layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'}
          actions={(row) => (
            <div className="flex items-center gap-1">
              <Button aria-label={`Ver conciliación ${row.number}`} variant="ghost" size="icon" className="size-8 rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary" onClick={() => setDetailId(row.id)}><Eye className="size-4" /></Button>
              {canVoid && row.status === 'ACTIVE' && !pendingVoidIds.has(row.id) && <Button aria-label={`Solicitar anulación de la conciliación ${row.number}`} variant="ghost" size="icon" className="size-8 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => { setVoidReason(''); setVoidTarget(row); }}><Ban className="size-4" /></Button>}
            </div>
          )}
        />
      </div>

      <SaldosFavorDialog open={favorOpen} onOpenChange={setFavorOpen} canReconcile={canCreate} onReconcile={(customerId) => openNew(customerId)} />

      <Sheet open={Boolean(detailId)} onOpenChange={(next) => { if (!next) setDetailId(null); }}>
        <SheetContent side="right" className="erp-detail-panel flex w-full min-w-0 flex-col gap-0 overflow-hidden border-l border-border/50 bg-background p-0">
          <SheetHeader className="space-y-3 border-b border-border/50 px-5 py-5 pr-12 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ArrowLeftRight className="size-5" /></div>
              <div className="min-w-0">
                <SheetTitle className="flex flex-wrap items-center gap-2 text-lg font-black uppercase tracking-tight">{detail ? `Conciliación ${detail.number}` : 'Conciliación'} {detail && statusBadge(detail.status)}</SheetTitle>
                <SheetDescription className="mt-1 truncate text-xs">{detail ? `${detail.customer?.name || ''} · ${String(detail.date).slice(0, 10)}` : 'Cargando…'}</SheetDescription>
              </div>
            </div>
          </SheetHeader>
          {/* Sin relleno arriba en el área con scroll: el encabezado fijo de la tabla se quedaría ese espacio más abajo y las filas asomarían encima. */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 pb-5 sm:px-6 sm:pb-6 [&>:first-child]:mt-5 sm:[&>:first-child]:mt-6">
          {detailQuery.isError && <p role="alert" className="text-sm text-destructive">No se pudo cargar el detalle.</p>}
          {detail && (
            <div className="space-y-3">
              {detail.notes && <p className="text-sm text-muted-foreground">Notas: {detail.notes}</p>}
              {detail.status === 'VOIDED' && <p className="text-sm text-destructive">Anulada{detail.voidReason ? `: ${detail.voidReason}` : ''}</p>}
              <div className="overflow-x-auto rounded-xl border border-border/60">
                <table className="w-full min-w-[640px] text-xs">
                  <thead className="bg-muted/40 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    <tr><th className="p-2">Origen</th><th className="p-2">Factura</th><th className="p-2">Aplicación</th><th className="p-2 text-right">Monto</th><th className="p-2 text-right">Tasa</th><th className="p-2">Cobro</th></tr>
                  </thead>
                  <tbody>
                    {detail.lines.map((line) => (
                      <tr key={line.id} className="border-t border-border/40">
                        <td className="p-2"><span className="font-mono font-bold">{line.sourceNumber || 'Notas de crédito / apertura'}</span><span className="block text-[10px] text-muted-foreground">{sourceSummary(line)}</span></td>
                        <td className="p-2"><span className="font-mono">{line.invoiceNumber}</span><span className="block text-[10px] text-muted-foreground">{invoiceSummary(line)}</span></td>
                        <td className="p-2">{reconciliationModeLabel(line.mode)}</td>
                        <td className="p-2 text-right tabular-nums">{formatExplicitAmount(line.amount, line.currency as any)}</td>
                        <td className="p-2 text-right tabular-nums text-muted-foreground">{line.currency === baseCurrency ? '—' : line.exchangeRate}</td>
                        <td className="p-2 font-mono text-muted-foreground">{line.paymentNumber || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-sm font-black">Total aplicado: <span className="text-emerald-600">{formatBase(detail.totalBase)}</span></p>
            </div>
          )}
          </div>
          <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t border-border/50 px-5 py-3 sm:px-6">
            <Button type="button" variant="outline" onClick={() => setDetailId(null)}>Cerrar</Button>
            {detail && canExport && <Button type="button" variant="outline" className="gap-2" onClick={() => { if (!printReconciliation(detail, (amount, code) => formatExplicitAmount(amount, code as any))) toast.error('El navegador bloqueó la ventana de impresión.'); }}><Printer className="size-4" /> Imprimir</Button>}
            {detail && canVoid && detail.status === 'ACTIVE' && <Button type="button" variant="destructive" className="gap-2" disabled={pendingVoidIds.has(detail.id)} onClick={() => { setVoidReason(''); setVoidTarget(detail); }}><Ban className="size-4" /> {pendingVoidIds.has(detail.id) ? 'Anulación pendiente de aprobación' : 'Solicitar anulación'}</Button>}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Dialog open={Boolean(voidTarget)} onOpenChange={(next) => { if (!next && !voiding) setVoidTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Solicitar anulación de {voidTarget?.number}</DialogTitle>
            <DialogDescription>La conciliación sigue vigente hasta que Contabilidad la apruebe. Al aprobarse se revierten sus cobros: el saldo vuelve a cada {favorTerms().term} con su tasa original y las facturas recuperan su saldo.</DialogDescription>
          </DialogHeader>
          <label className="space-y-1.5">
            <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Motivo de la anulación</span>
            <Input value={voidReason} onChange={(event) => setVoidReason(event.target.value)} maxLength={500} autoFocus className="h-10" aria-label="Motivo de la anulación" />
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setVoidTarget(null)} disabled={voiding}>Cancelar</Button>
            <Button type="button" variant="destructive" onClick={() => void submitVoid()} disabled={voiding || voidReason.trim().length < 3}>{voiding ? 'Enviando…' : 'Enviar solicitud'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
