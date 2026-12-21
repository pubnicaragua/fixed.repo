import { previewWorkbook } from '../../utils/filePreview';
import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import {
  Search, Filter, RefreshCw, X, ArrowDownUp,
  ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, BookOpen, Loader2,
} from 'lucide-react';
import { cn } from '../ui/utils';
import { contabilidadService } from '../../services/contabilidad.service';
import { toast } from '@/app/services/toast';
import { Combobox } from '../ui/Combobox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { accountingList, useAccountingQuery } from '../../hooks/useAccountingQuery';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '../ui/sheet';
import { journalPartyLabel, journalPartyTypeLabel, referenceTypeLabel, withJournalParty } from '../../utils/accountingLabels';
import { DateField } from '../ui/DateField';
import { useAuth } from '../../contexts/AuthContext';
import { generateLedgerPDF } from '../../utils/pdfGenerator';
import { PdfDownloadButton, type PdfExportScope } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { buildDateFilteredDownloadFileName } from '../../utils/exportFileNames';
import { formatDateOnly } from '../../utils/dateFormat';
import { useCurrency } from '../../contexts/CurrencyContext';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { firstReadable } from '../../utils/displayText';
// import { motion } from 'motion/react';

interface LedgerEntry {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType?: string;
  date: string;
  createdAt?: string;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  balance: number;
  journalId?: string | null;
  journalNumber?: string | null;
  partyType?: 'CUSTOMER' | 'SUPPLIER';
  partyName?: string;
  branches?: Array<{ id: string; code?: string; name: string }>;
}

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  ASSET: 'Activos',
  LIABILITY: 'Pasivos',
  EQUITY: 'Patrimonio',
  INCOME: 'Ingresos',
  EXPENSE: 'Gastos',
};

const accountTypeLabel = (tipo?: string) => ACCOUNT_TYPE_LABELS[String(tipo || '').toUpperCase()] || String(tipo || '');

const MOVEMENT_TYPES = [
  { value: 'DEBIT', label: 'Solo débitos' },
  { value: 'CREDIT', label: 'Solo créditos' },
];

const PAGE_SIZES = [50, 100, 200];

function formatCurrency(n: number): string {
  return new Intl.NumberFormat('es-NI', { minimumFractionDigits: getCurrencyDecimalPlaces(), maximumFractionDigits: getCurrencyDecimalPlaces() }).format(n);
}

function formatAccountingDate(value?: string | Date | null): string {
  return formatDateOnly(value) || '—';
}

function journalStatusLabel(value?: string): string {
  const labels: Record<string, string> = { DRAFT: 'Borrador', POSTED: 'Contabilizado', VOIDED: 'Anulado' };
  return labels[String(value || '').toUpperCase()] || 'Sin estado';
}

export function LibroMayorView() {
  const { user, canPerform } = useAuth();
  const { baseCurrency, displayCurrency, displayMode, convertCurrentAmount } = useCurrency();
  const reportCurrency = displayMode === 'ORIGINAL' ? baseCurrency : displayCurrency;
  const toReportAmount = (amount: number) => displayMode === 'ORIGINAL' ? Number(amount || 0) : convertCurrentAmount(Number(amount || 0), baseCurrency);
  const [filterAccountId, setFilterAccountId] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterSearch, setFilterSearch] = useState('');
  const [filterMovement, setFilterMovement] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [selectedEntry, setSelectedEntry] = useState<LedgerEntry | null>(null);
  const [selectedJournal, setSelectedJournal] = useState<unknown | null>(null);
  const [journalLoading, setJournalLoading] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const ledgerParams = useMemo(() => ({
    ...(filterAccountId ? { accountId: filterAccountId } : {}),
    ...(filterDateFrom ? { dateFrom: filterDateFrom } : {}),
    ...(filterDateTo ? { dateTo: filterDateTo } : {}),
  }), [filterAccountId, filterDateFrom, filterDateTo]);
  const entriesQuery = useAccountingQuery<LedgerEntry[]>(['ledger', ledgerParams], async (signal) => accountingList(await contabilidadService.getLedger(ledgerParams, signal)) as LedgerEntry[]);
  const accountsQuery = useAccountingQuery<Array<{ id: string; code: string; name: string; children?: unknown[] }>>(['accounts'], async (signal) => accountingList(await contabilidadService.getChartOfAccounts(false, signal)) as Array<{ id: string; code: string; name: string; children?: unknown[] }>);
  const entries = useMemo(() => entriesQuery.data || [], [entriesQuery.data]);
  const loading = entriesQuery.isLoading || entriesQuery.isFetching;
  const accounts = useMemo(() => {
    const result: { id: string; code: string; name: string }[] = [];
    const flatten = (items: Array<{ id: string; code: string; name: string; children?: unknown[] }>) => items.forEach(a => { result.push({ id: a.id, code: a.code, name: a.name }); if (Array.isArray(a.children)) flatten(a.children as Array<{ id: string; code: string; name: string; children?: unknown[] }>); });
    flatten(accountsQuery.data || []);
    return result;
  }, [accountsQuery.data]);
  const loadEntries = () => entriesQuery.refetch();

  async function handleEntryClick(entry: LedgerEntry) {
    setSelectedEntry(entry);
    setSelectedJournal(null);
    if (!entry.journalId) {
      setJournalLoading(false);
      return;
    }
    setJournalLoading(true);
    try {
      setSelectedJournal(await contabilidadService.getJournal(entry.journalId));
    } catch (error: unknown) {
      toast.error((error as { message?: string })?.message || 'No se pudo cargar el detalle del asiento');
    } finally {
      setJournalLoading(false);
    }
  }

  function closeEntryDetail() {
    setSelectedEntry(null);
    setSelectedJournal(null);
    setJournalLoading(false);
  }

  const accountOptions = accounts.map((a) => ({
    label: `${a.code} - ${a.name}`,
    value: a.id,
  }));

  const filteredEntries = useMemo(() => {
    const normalizedSearch = filterSearch.trim().toLowerCase();
    return entries.filter(entry => {
      if (filterMovement === 'DEBIT' && !(entry.debit > 0)) return false;
      if (filterMovement === 'CREDIT' && !(entry.credit > 0)) return false;
      if (!normalizedSearch) return true;
      return [entry.accountCode, entry.accountName, entry.description, entry.reference, entry.partyName]
        .some(value => String(value || '').toLowerCase().includes(normalizedSearch));
    });
  }, [entries, filterMovement, filterSearch]);

  const orderedEntries = useMemo(() => {
    return [...filteredEntries].sort((left, right) => {
      const leftCreatedAt = new Date(left.createdAt || left.date).getTime();
      const rightCreatedAt = new Date(right.createdAt || right.date).getTime();
      const createdDifference = leftCreatedAt - rightCreatedAt;
      if (createdDifference !== 0) return sortOrder === 'asc' ? createdDifference : -createdDifference;

      const leftDate = new Date(left.date).getTime();
      const rightDate = new Date(right.date).getTime();
      const dateDifference = leftDate - rightDate;
      if (dateDifference !== 0) return sortOrder === 'asc' ? dateDifference : -dateDifference;

      return sortOrder === 'asc'
        ? left.id.localeCompare(right.id)
        : right.id.localeCompare(left.id);
    });
  }, [filteredEntries, sortOrder]);

  const totalEntries = orderedEntries.length;
  const totalPages = Math.max(1, Math.ceil(totalEntries / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleEntries = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return orderedEntries.slice(start, start + pageSize);
  }, [orderedEntries, currentPage, pageSize]);
  const rangeStart = totalEntries === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const rangeEnd = Math.min(currentPage * pageSize, totalEntries);
  const totalDebits = filteredEntries.reduce((s, e) => s + e.debit, 0);
  const totalCredits = filteredEntries.reduce((s, e) => s + e.credit, 0);

  const canExport = canPerform('ACCOUNTING_LEDGER', 'export');

  const selectedAccountName = useMemo(() => {
    if (!filterAccountId) return undefined;
    const acc = accounts.find((a) => a.id === filterAccountId);
    return acc ? `${acc.code} - ${acc.name}` : undefined;
  }, [filterAccountId, accounts]);

  const handleExportPDF = async (format: PdfDownloadFormat = 'configured', scope?: PdfExportScope) => {
    if (!canExport) return;
    setExportingPdf(true);
    try {
      let exportEntries = orderedEntries;
      if (scope === 'all' || orderedEntries.length === 0) {
        const exportResponse = await contabilidadService.getLedger({ ...ledgerParams, page: 1, pageSize: 5000, report: true, export: true }, undefined);
        exportEntries = accountingList(exportResponse) as LedgerEntry[];
      }
      const orderedExportEntries = [...exportEntries].sort((left, right) => {
        const leftCreatedAt = new Date(left.createdAt || left.date).getTime();
        const rightCreatedAt = new Date(right.createdAt || right.date).getTime();
        const createdDifference = leftCreatedAt - rightCreatedAt;
        if (createdDifference !== 0) return sortOrder === 'asc' ? createdDifference : -createdDifference;
        return sortOrder === 'asc' ? left.id.localeCompare(right.id) : right.id.localeCompare(left.id);
      });
      if (orderedExportEntries.length === 0) throw new Error('No hay movimientos en el libro mayor para exportar');
      const exportRows = orderedExportEntries.map((e) => ({
        date: formatAccountingDate(e.date),
        accountCode: e.accountCode,
        accountName: e.accountName,
        accountType: accountTypeLabel(e.accountType),
        description: withJournalParty(e.description || '-', e),
        reference: e.reference || '-',
        debit: toReportAmount(e.debit || 0),
        credit: toReportAmount(e.credit || 0),
        balance: toReportAmount(e.balance || 0),
      }));

      const exportDebits = orderedExportEntries.reduce((sum, entry) => sum + Number(entry.debit || 0), 0);
      const exportCredits = orderedExportEntries.reduce((sum, entry) => sum + Number(entry.credit || 0), 0);
      await generateLedgerPDF({
        rows: exportRows,
        tenantName: user?.sessionBranding?.name || user?.clientTenant?.name || user?.tenantName || 'NovaHub',
        tenantLogo: user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined,
        dateFrom: filterDateFrom,
        dateTo: filterDateTo,
        accountName: selectedAccountName,
        currencyLabel: displayMode === 'ORIGINAL' ? `${baseCurrency} (base)` : reportCurrency,
        format,
        totals: {
          debitos: formatCurrency(toReportAmount(exportDebits)),
          creditos: formatCurrency(toReportAmount(exportCredits)),
          saldo: formatCurrency(toReportAmount(exportDebits - exportCredits)),
        },
      });
      toast.success(`PDF exportado con ${orderedExportEntries.length} movimiento(s)`);
    } catch (error: unknown) {
      toast.error((error as { message?: string })?.message || 'Error al exportar a PDF');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = (scope?: PdfExportScope) => {
    if (!canExport) return;
    setExportingExcel(true);
    void (async () => {
    try {
      let exportEntries = orderedEntries;
      if (scope === 'all' || orderedEntries.length === 0) {
        const exportResponse = await contabilidadService.getLedger({ ...ledgerParams, page: 1, pageSize: 5000, report: true, export: true }, undefined);
        exportEntries = accountingList(exportResponse) as LedgerEntry[];
      }
      const orderedExportEntries = [...exportEntries].sort((left, right) => {
        const leftCreatedAt = new Date(left.createdAt || left.date).getTime();
        const rightCreatedAt = new Date(right.createdAt || right.date).getTime();
        const createdDifference = leftCreatedAt - rightCreatedAt;
        if (createdDifference !== 0) return sortOrder === 'asc' ? createdDifference : -createdDifference;
        return sortOrder === 'asc' ? left.id.localeCompare(right.id) : right.id.localeCompare(left.id);
      });
      if (orderedExportEntries.length === 0) throw new Error('No hay movimientos en el libro mayor para exportar');
      const rows = orderedExportEntries.map((e) => ({
        Fecha: formatAccountingDate(e.date),
        Código: e.accountCode,
        Cuenta: e.accountName,
        Tipo: accountTypeLabel(e.accountType),
        Descripción: e.description || '-',
        'Cliente / Proveedor': e.partyName || '-',
        Referencia: e.reference || '-',
        [`Débito (${reportCurrency})`]: toReportAmount(e.debit || 0),
        [`Crédito (${reportCurrency})`]: toReportAmount(e.credit || 0),
        [`Saldo (${reportCurrency})`]: toReportAmount(e.balance || 0),
      }));

      const workbook = XLSX.utils.book_new();
      const detailSheet = XLSX.utils.json_to_sheet(rows);
      detailSheet['!cols'] = [
        { wch: 14 },
        { wch: 14 },
        { wch: 30 },
        { wch: 14 },
        { wch: 40 },
        { wch: 30 },
        { wch: 20 },
        { wch: 16 },
        { wch: 16 },
        { wch: 16 },
      ];
      XLSX.utils.book_append_sheet(workbook, detailSheet, 'Libro Mayor');

      const summarySheet = XLSX.utils.aoa_to_sheet([
        ['Reporte', 'Libro Mayor'],
        ['Cuenta filtrada', selectedAccountName || 'Todas las cuentas'],
        ['Desde', filterDateFrom || 'Inicio'],
        ['Hasta', filterDateTo || 'Actual'],
        ['Moneda', displayMode === 'ORIGINAL' ? `${baseCurrency} (moneda base de saldos agregados)` : reportCurrency],
        ['Total movimientos', orderedExportEntries.length],
        ['Total débitos', toReportAmount(orderedExportEntries.reduce((sum, entry) => sum + Number(entry.debit || 0), 0))],
        ['Total créditos', toReportAmount(orderedExportEntries.reduce((sum, entry) => sum + Number(entry.credit || 0), 0))],
        ['Saldo neto', toReportAmount(orderedExportEntries.reduce((sum, entry) => sum + Number(entry.debit || 0) - Number(entry.credit || 0), 0))],
      ]);
      summarySheet['!cols'] = [{ wch: 20 }, { wch: 30 }];
      XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumen');

      void previewWorkbook(workbook, buildDateFilteredDownloadFileName(['libro_mayor'], 'xlsx', filterDateFrom, filterDateTo));
      toast.success(`Excel exportado con ${orderedExportEntries.length} movimiento(s)`);
    } catch (error: unknown) {
      toast.error((error as { message?: string })?.message || 'Error al exportar a Excel');
    } finally {
      setExportingExcel(false);
    }
    })();
  };

  function clearFilters() {
    setFilterAccountId('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterSearch('');
    setFilterMovement('');
    setSortOrder('desc');
    setPage(1);
  }

  const hasFilters = filterAccountId || filterDateFrom || filterDateTo || filterSearch || filterMovement;

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center sm:justify-between gap-4">
        <div>
          <h2 className="nh-module-title">
            Libro <span className="text-primary">Mayor</span>
          </h2>
        </div>
        {canExport && (
          <div className="flex items-center gap-2 self-start lg:self-auto">
            <PdfDownloadButton
              label={exportingPdf || exportingExcel ? 'Exportando…' : 'Exportar'}
              disabled={orderedEntries.length === 0 || exportingPdf || exportingExcel}
              includePageSizes
              includeRoll={false}
              scopeSelector={{
                pageCount: orderedEntries.length,
                totalCount: orderedEntries.length,
              }}
              onDownload={(format, scope) => void handleExportPDF(format, scope)}
              onExcel={(scope) => void handleExportExcel(scope)}
            />
          </div>
        )}
      </div>

      <div className="space-y-4 rounded-2xl border border-border/50 bg-muted/30 p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-muted-foreground">
            <span className="flex items-center gap-2 rounded-lg border border-border/30 bg-background/50 px-3 py-1.5">
              <Filter className="size-3.5" /> Filtros
            </span>
            <span className="hidden text-[10px] font-medium normal-case tracking-normal text-muted-foreground/70 sm:inline">Refina los movimientos del libro</span>
          </div>
        </div>

        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-1 lg:col-span-3">
            <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Cuenta contable</label>
            <Combobox
              options={accountOptions}
              value={filterAccountId}
              onChange={setFilterAccountId}
              placeholder="Todas las cuentas"
              emptyMessage="Sin resultados"
              className="h-9"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 sm:col-span-2 lg:col-span-5">
            <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Buscar movimiento</label>
            <div className="relative min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={filterSearch}
                onChange={event => setFilterSearch(event.target.value)}
                placeholder="Cuenta, descripción o referencia"
                className="h-9 w-full pl-9"
              />
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 lg:col-span-2">
            <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Desde</label>
            <DateField
              value={filterDateFrom}
              onChange={(val) => {
                if (filterDateTo && val && val > filterDateTo) {
                  toast.error('No se puede filtrar a una fecha anterior a la fecha inicial');
                  setFilterDateTo(val);
                }
                setFilterDateFrom(val);
              }}
              maxDate={filterDateTo || undefined}
              placeholder="Fecha inicial"
              className="w-full"
            />
          </div>
          <div className="flex min-w-0 flex-col gap-1.5 lg:col-span-2">
            <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Hasta</label>
            <DateField
              value={filterDateTo}
              onChange={(val) => {
                if (filterDateFrom && val && val < filterDateFrom) {
                  toast.error('No se puede filtrar a una fecha anterior a la fecha inicial');
                  return;
                }
                setFilterDateTo(val);
              }}
              minDate={filterDateFrom || undefined}
              placeholder="Fecha final"
              className="w-full"
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3 border-t border-border/30 pt-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:min-w-[220px] lg:max-w-[280px]">
            <label className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Movimiento</label>
            <Select value={filterMovement || 'ALL'} onValueChange={value => setFilterMovement(value === 'ALL' ? '' : value)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Débitos y créditos" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Débitos y créditos</SelectItem>
                {MOVEMENT_TYPES.map(type => <SelectItem key={type.value} value={type.value}>{type.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 sm:min-w-[220px] lg:max-w-[280px]">
            <label className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground"><ArrowDownUp className="size-3" /> Orden</label>
            <Select value={sortOrder} onValueChange={value => setSortOrder(value as 'asc' | 'desc')}>
              <SelectTrigger className="h-9 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="asc">Más antiguos primero</SelectItem>
                <SelectItem value="desc">Más recientes primero</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            {hasFilters && (
              <button onClick={clearFilters} className="flex h-9 items-center gap-1.5 rounded-xl border border-dashed border-border/60 px-4 text-[10px] font-black uppercase tracking-widest text-muted-foreground transition-all hover:bg-rose-500/5 hover:text-rose-500">
                <X className="size-3" /> Limpiar
              </button>
            )}
            <Button variant="outline" size="sm" onClick={loadEntries} disabled={loading} className="h-9 w-full sm:w-auto">
              <RefreshCw className={cn("size-4", loading && "animate-spin")} /> Actualizar
            </Button>
          </div>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-lg font-bold">
            <span>Movimientos del Libro Mayor</span>
            {entries.length > 0 && (
              <Badge variant="outline" className="text-[10px] font-bold">{totalEntries} de {entries.length} movimientos</Badge>
            )}
          </CardTitle>
          {entries.length > 0 && (
            <p className="mt-1 text-[10px] text-muted-foreground">
              La paginación solo organiza la vista. Los totales se calculan sobre los {totalEntries} movimientos que cumplen los filtros.
            </p>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="size-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <Search className="size-12 mb-3 opacity-30" />
              <p className="text-sm font-medium">No hay movimientos</p>
              <p className="text-xs mt-1">Ajusta los filtros para ver resultados</p>
            </div>
          ) : (
            <>
            <div data-accounting-layout="table" className="hidden overflow-x-auto md:block">
              <Table className="accounting-ledger-table min-w-[1380px] table-fixed">
                <TableHeader className="bg-muted/50">
                  <TableRow className="hover:bg-transparent border-border/50">
                    <TableHead className="w-[104px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Fecha</TableHead>
                    <TableHead className="w-[138px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Código</TableHead>
                    <TableHead className="w-[190px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Cuenta</TableHead>
                    <TableHead className="w-[112px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Tipo</TableHead>
                    <TableHead className="w-[340px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Descripción</TableHead>
                    <TableHead className="w-[150px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60">Referencia</TableHead>
                    <TableHead className="w-[130px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60 text-right">Débito</TableHead>
                    <TableHead className="w-[130px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60 text-right">Crédito</TableHead>
                    <TableHead className="w-[140px] text-[10px] font-black uppercase tracking-widest text-muted-foreground/60 text-right">Saldo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleEntries.map((entry) => (
                    <TableRow key={entry.id} className="cursor-pointer border-border/30 hover:bg-primary/5" onClick={() => { void handleEntryClick(entry); }} title="Ver detalle del asiento contable">
                      <TableCell className="accounting-keep-inline text-xs font-mono">{formatAccountingDate(entry.date)}</TableCell>
                      <TableCell className="accounting-keep-inline font-mono text-xs">{entry.accountCode}</TableCell>
                      <TableCell className="max-w-[190px] whitespace-normal font-medium text-xs">{entry.accountName}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="accounting-keep-inline text-[9px] font-bold uppercase tracking-wider">{accountTypeLabel(entry.accountType)}</Badge>
                      </TableCell>
                      <TableCell className="accounting-wrap-cell max-w-[340px] whitespace-normal text-xs text-muted-foreground">
                        {entry.description}
                        {entry.partyName && <span className="mt-0.5 block font-semibold text-primary">{journalPartyLabel(entry)}</span>}
                      </TableCell>
                      <TableCell className="accounting-keep-inline text-xs text-muted-foreground">{entry.reference || '-'}</TableCell>
                      <TableCell className={cn("accounting-keep-inline text-right font-mono text-xs", entry.debit > 0 && "text-emerald-600")}>
                        {entry.debit > 0 ? formatCurrency(entry.debit) : '-'}
                      </TableCell>
                      <TableCell className={cn("accounting-keep-inline text-right font-mono text-xs", entry.credit > 0 && "text-red-600")}>
                        {entry.credit > 0 ? formatCurrency(entry.credit) : '-'}
                      </TableCell>
                      <TableCell className={cn("accounting-keep-inline text-right font-mono text-xs font-bold", entry.balance >= 0 ? "text-emerald-600" : "text-red-600")}>
                        {formatCurrency(entry.balance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div data-accounting-layout="cards" className="space-y-3 p-3 md:hidden">
              {visibleEntries.map((entry) => (
                <div key={entry.id} className="cursor-pointer rounded-xl border border-border/60 bg-card/60 p-3 shadow-sm transition-colors hover:border-primary/40 hover:bg-primary/5" onClick={() => { void handleEntryClick(entry); }} title="Ver detalle del asiento contable">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        <p className="accounting-keep-inline font-mono text-[10px] text-muted-foreground">{formatAccountingDate(entry.date)}</p>
                        <p className="accounting-keep-inline font-mono text-[10px] text-muted-foreground">{entry.accountCode}</p>
                      </div>
                      <p className="mt-0.5 break-words text-sm font-bold" title={entry.accountName}>{entry.accountName}</p>
                      <p className="mt-1 break-words text-xs text-muted-foreground" title={entry.description}>{entry.description}</p>
                      {entry.partyName && <p className="mt-1 break-words text-xs font-semibold text-primary">{journalPartyLabel(entry)}</p>}
                      <Badge variant="outline" className="accounting-keep-inline mt-1.5 text-[9px] font-bold uppercase tracking-wider">{accountTypeLabel(entry.accountType)}</Badge>
                    </div>
                    <span className={cn("shrink-0 font-mono text-sm font-black", entry.balance >= 0 ? "text-emerald-600" : "text-red-600")}>
                      {formatCurrency(entry.balance)}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border/50 pt-3">
                    <div className="min-w-0"><p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Débito</p><p className={cn("truncate font-mono text-xs", entry.debit > 0 && "text-emerald-600")}>{entry.debit > 0 ? formatCurrency(entry.debit) : '-'}</p></div>
                    <div className="min-w-0 text-right"><p className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground">Crédito</p><p className={cn("truncate font-mono text-xs", entry.credit > 0 && "text-red-600")}>{entry.credit > 0 ? formatCurrency(entry.credit) : '-'}</p></div>
                  </div>
                  <div className="mt-2 break-words border-t border-border/50 pt-2 text-[10px] text-muted-foreground"><span className="font-bold text-foreground/80">Referencia:</span> {entry.reference || 'Sin referencia'}</div>
                </div>
              ))}
            </div>
            </>
          )}
        </CardContent>
        {filteredEntries.length > 0 && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 bg-muted/20 px-4 py-4 sm:px-6">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Totales del resultado completo</span>
                <p className="mt-1 text-[10px] text-muted-foreground">Incluye todos los movimientos filtrados, no solo la página visible.</p>
              </div>
              <div className="flex items-center gap-6 text-sm font-mono font-bold sm:gap-8">
                <span className="text-emerald-600">Debe {formatCurrency(totalDebits)}</span>
                <span className="text-red-600">Haber {formatCurrency(totalCredits)}</span>
                <span className="text-primary">Saldo {formatCurrency(totalDebits - totalCredits)}</span>
              </div>
            </div>
            <div className="flex flex-col gap-3 rounded-b-2xl border-t border-border/40 bg-background/60 px-4 py-4 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <span>Mostrando {rangeStart}-{rangeEnd} de {totalEntries}</span>
                <span className="text-muted-foreground/60">·</span>
                <label htmlFor="ledger-page-size">Por página</label>
                <select
                  id="ledger-page-size"
                  value={pageSize}
                  onChange={event => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                  className="h-8 rounded-lg border border-border/50 bg-background px-2 font-bold text-foreground outline-none"
                >
                  {PAGE_SIZES.map(size => <option key={size} value={size}>{size}</option>)}
                </select>
              </div>
              <div className="flex items-center justify-between gap-1 sm:justify-end">
                <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => setPage(1)} disabled={currentPage <= 1} aria-label="Primera página">
                  <ChevronsLeft className="size-4" />
                </button>
                <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => setPage(value => Math.max(1, value - 1))} disabled={currentPage <= 1} aria-label="Página anterior">
                  <ChevronLeft className="size-4" />
                </button>
                <span className="min-w-24 text-center font-bold text-foreground">Pág. {currentPage} / {totalPages}</span>
                <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => setPage(value => Math.min(totalPages, value + 1))} disabled={currentPage >= totalPages} aria-label="Página siguiente">
                  <ChevronRight className="size-4" />
                </button>
                <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => setPage(totalPages)} disabled={currentPage >= totalPages} aria-label="Última página">
                  <ChevronsRight className="size-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </Card>

      <Sheet open={Boolean(selectedEntry)} onOpenChange={(open) => { if (!open) closeEntryDetail(); }}>
        <SheetContent side="right" className="erp-detail-panel erp-detail-panel--compact flex w-full min-w-0 flex-col gap-0 overflow-hidden p-0">
          <SheetHeader className="sticky top-0 z-10 border-b border-border/50 bg-background/95 px-5 py-5 backdrop-blur-md sm:px-6">
            <div className="flex items-start gap-3 pr-8">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <BookOpen className="size-5" />
              </div>
              <div className="min-w-0">
                <SheetTitle className="truncate text-lg font-black uppercase tracking-tight">
                  {selectedJournal ? `Asiento #${selectedJournal.number}` : 'Detalle del asiento'}
                </SheetTitle>
                <SheetDescription className="mt-1 text-xs">
                  {selectedEntry ? `${selectedEntry.accountCode} · ${selectedEntry.accountName}` : 'Movimiento contable'}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
            {selectedEntry && (
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
                <div className="min-w-0">
                  <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Movimiento seleccionado</p>
                  <p className="mt-1 truncate text-sm font-bold" title={selectedEntry.description}>{selectedEntry.description}</p>
                </div>
                <div className="text-right">
                  <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Fecha</p>
                  <p className="mt-1 text-sm font-bold">{formatAccountingDate(selectedEntry.date)}</p>
                </div>
                <div className="min-w-0 border-t border-border/40 pt-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600">Debe</p>
                  <p className="mt-1 font-mono text-sm font-black tabular-nums">{selectedEntry.debit > 0 ? formatCurrency(selectedEntry.debit) : '—'}</p>
                </div>
                <div className="border-t border-border/40 pt-3 text-right">
                  <p className="text-[9px] font-black uppercase tracking-widest text-rose-500">Haber</p>
                  <p className="mt-1 font-mono text-sm font-black tabular-nums">{selectedEntry.credit > 0 ? formatCurrency(selectedEntry.credit) : '—'}</p>
                </div>
              </div>
            )}

            {journalLoading ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border/60 py-16 text-muted-foreground">
                <Loader2 className="size-7 animate-spin text-primary" />
                <p className="mt-3 text-xs font-semibold">Cargando detalle del asiento…</p>
              </div>
            ) : selectedJournal ? (
              <>
                <div className="space-y-4 rounded-2xl border border-border/60 bg-card/60 p-4">
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Descripción del asiento</p>
                    <p className="mt-1 text-sm font-bold">{selectedJournal.description || 'Sin descripción'}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Fecha</p>
                      <p className="mt-1 font-semibold">{formatAccountingDate(selectedJournal.date)}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Estado</p>
                      <Badge className="mt-1 text-[9px] font-black uppercase">{journalStatusLabel(selectedJournal.status)}</Badge>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-border/60 bg-muted/15 p-4">
                  <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Operación de origen</p>
                  <p className="mt-1 text-sm font-bold">{referenceTypeLabel(selectedJournal.referenceType)}</p>
                  <p className="mt-1 break-words font-mono text-xs text-muted-foreground">Documento: {selectedJournal.referenceNumber || 'Sin número de documento'}</p>
                  {selectedJournal.partyName && <p className="mt-1 break-words text-sm font-semibold">{journalPartyTypeLabel(selectedJournal)}: {selectedJournal.partyName}</p>}
                  <p className="mt-3 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Sucursal de origen</p>
                  <p className="mt-1 text-sm font-semibold">
                    {selectedJournal.branchLinks?.length
                      ? selectedJournal.branchLinks.map((link: { branch?: { name?: string } }) => link.branch?.name).filter(Boolean).join(' · ')
                      : 'General / sin sucursal vinculada'}
                  </p>
                  <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Este asiento se generó a partir de la operación indicada y sus líneas son las que alimentan el Libro Mayor.</p>
                </div>

                <section className="overflow-hidden rounded-2xl border border-border/60">
                  <div className="border-b border-border/60 bg-muted/30 px-4 py-3">
                    <h3 className="text-sm font-black uppercase tracking-tight">Líneas del asiento</h3>
                    <p className="mt-1 text-[10px] text-muted-foreground">Cada cuenta se presenta en su columna contable correspondiente.</p>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_minmax(88px,auto)_minmax(88px,auto)] gap-3 border-b border-border/60 px-4 py-2 text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                    <span>Cuenta / concepto</span>
                    <span className="text-right text-emerald-600">Debe</span>
                    <span className="text-right text-rose-500">Haber</span>
                  </div>
                  <div className="divide-y divide-border/60">
                    {(selectedJournal.lines || []).map((line: { id: string; account?: { code?: string; name?: string }; accountId?: string; description?: string; debit?: number; credit?: number }) => (
                      <div key={line.id} className="grid grid-cols-[minmax(0,1fr)_minmax(88px,auto)_minmax(88px,auto)] items-center gap-3 px-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold" title={line.account ? `${line.account.code} - ${line.account.name}` : firstReadable(line.accountId)}>{line.account ? `${line.account.code} - ${line.account.name}` : firstReadable(line.accountId)}</p>
                          {line.description && <p className="mt-1 truncate text-[10px] text-muted-foreground" title={line.description}>{line.description}</p>}
                        </div>
                        <p className="text-right font-mono text-[11px] font-black tabular-nums text-emerald-600">{Number(line.debit) > 0 ? formatCurrency(Number(line.debit)) : '—'}</p>
                        <p className="text-right font-mono text-[11px] font-black tabular-nums text-rose-500">{Number(line.credit) > 0 ? formatCurrency(Number(line.credit)) : '—'}</p>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-border/60 bg-muted/30 px-4 py-3 text-xs font-black tabular-nums">
                    <span className="uppercase tracking-widest text-muted-foreground">Totales</span>
                    <span className="text-right"><span className="text-emerald-600">{formatCurrency((selectedJournal.lines || []).reduce((sum: number, line: { debit?: number }) => sum + Number(line.debit || 0), 0))}</span><span className="mx-1 text-muted-foreground">·</span><span className="text-rose-500">{formatCurrency((selectedJournal.lines || []).reduce((sum: number, line: { credit?: number }) => sum + Number(line.credit || 0), 0))}</span></span>
                  </div>
                </section>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-border/60 px-4 py-10 text-center">
                <p className="text-sm font-bold">Asiento no disponible</p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Este movimiento no tiene un asiento contable relacionado. Referencia: {selectedEntry?.reference || 'sin referencia'}.</p>
              </div>
            )}
          </div>
          <SheetFooter className="flex-row flex-wrap justify-end border-t border-border/50 px-5 py-3 sm:px-6">
            <Button type="button" variant="outline" className="min-w-24 rounded-xl" onClick={closeEntryDetail}>Cerrar</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </div>
  );
}
