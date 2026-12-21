import { previewWorkbook } from '../../utils/filePreview';
import { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Separator } from '../ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Search, Filter, X, TrendingUp, TrendingDown, ChevronDown, ChevronUp, BarChart3, Settings2 } from 'lucide-react';
import { cn } from '../ui/utils';
import { contabilidadService } from '../../services/contabilidad.service';
import { toast } from '@/app/services/toast';
import { useAccountingQuery } from '../../hooks/useAccountingQuery';
import { AccountMovementsDetail } from './AccountMovementsDetail';
import { ReportSectionsDialog } from './ReportSectionsDialog';
import { DinicoIncomeStatement } from './dinico/DinicoIncomeStatement';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { DateField } from '../ui/DateField';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { buildDateFilteredDownloadFileName } from '../../utils/exportFileNames';
import { generateConfiguredReportTemplate } from '../../utils/pdfGenerator';
import { ExportMenu } from '../ui/ExportMenu';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { addCivilDays, formatDateOnly, todayIso } from '../../utils/dateFormat';
import { normalizeSearchText } from '../../utils/searchText';
import { AccountOrderControls } from './AccountOrderControls';
import { accountOrderDropProps, useAccountingAccountOrder } from './useAccountingAccountOrder';

interface PnLAccount {
  accountId: string;
  codigo: string;
  cuenta: string;
  currentAmount: number;
  isGroup?: boolean;
  level?: number;
}

interface PnLSection {
  id: string;
  label: string;
  sign: 'INCOME' | 'EXPENSE';
  accounts: PnLAccount[];
  total: number;
}

interface PnLData {
  ingresos: PnLAccount[];
  gastos: PnLAccount[];
  totalIngresos: number;
  totalGastos: number;
  sections?: PnLSection[];
}

export function EstadoResultadosView() {
  const { canPerform, user } = useAuth();
  const accountOrder = useAccountingAccountOrder('profit-loss');
  const dinicoFormat = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const timeZone = user?.clientTenant?.timeZone;
  const canExportProfitLoss = canPerform('ACCOUNTING_PROFIT_LOSS', 'export');
  const { baseCurrency, displayCurrency, displayMode, convertCurrentAmount, formatCurrentAmount } = useCurrency();
  const reportCurrency = displayMode === 'ORIGINAL' ? baseCurrency : displayCurrency;
  const toReportAmount = (amount: number) => displayMode === 'ORIGINAL' ? Number(amount || 0) : convertCurrentAmount(Number(amount || 0), baseCurrency);
  const initialFrom = () => addCivilDays(todayIso(timeZone), -30);
  const [dateFrom, setDateFrom] = useState(initialFrom);
  const [dateTo, setDateTo] = useState(() => todayIso(timeZone));
  const [expandedAccountId, setExpandedAccountId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const query = useAccountingQuery<PnLData | null>(
    ['profit-loss', dateFrom, dateTo],
    async (signal) => {
      if (!dateFrom || !dateTo) return null;
      const raw: any = await contabilidadService.getProfitLoss({
        dateFrom,
        dateTo,
      }, signal);
      const curr = raw?.current || raw || {};
      const mapAccounts = (list: any[]): PnLAccount[] => (list || []).map((a: any) => ({
        accountId: a.accountId || a.id || a.code || '',
        codigo: a.code || '',
        cuenta: a.name || '',
        currentAmount: a.balance || 0,
        isGroup: Boolean(a.isGroup),
        level: Number(a.level) || String(a.code || '').length,
      }));
      const result: PnLData = {
        ingresos: mapAccounts(curr.ingresos),
        gastos: mapAccounts(curr.gastos),
        totalIngresos: curr.totalIngresos || 0,
        totalGastos: curr.totalGastos || 0,
      };
      if (Array.isArray(curr.sections) && curr.sections.length > 0) {
        result.sections = curr.sections.map((s: any) => ({
          id: s.id || s.label,
          label: s.label || 'Sección',
          sign: String(s.sign || '').toUpperCase() === 'EXPENSE' ? 'EXPENSE' : 'INCOME',
          total: s.total || 0,
          accounts: mapAccounts(s.accounts),
        }));
      }
      return result;
    },
    { enabled: Boolean(dateFrom && dateTo) },
  );
  const data = query.data;
  const loading = query.isLoading || query.isFetching;
  useEffect(() => {
    if (query.error) toast.error(query.error.message || 'Error al cargar estado de resultados');
  }, [query.error]);

  const netIncome = (data?.totalIngresos || 0) - (data?.totalGastos || 0);
  const isProfit = netIncome >= 0;

  const fmt = (n: number) => formatCurrentAmount(n, baseCurrency);

  const toggleAccount = (account: PnLAccount) => {
    setExpandedAccountId(current => current === account.accountId ? null : account.accountId);
  };

  const handleExportExcel = () => {
    if (!canExportProfitLoss || !data) return;
    const sections = data.sections && data.sections.length > 0
      ? data.sections
      : [
        { id: 'income', label: 'INGRESOS', sign: 'INCOME' as const, accounts: data.ingresos, total: data.totalIngresos },
        { id: 'expense', label: 'GASTOS', sign: 'EXPENSE' as const, accounts: data.gastos, total: data.totalGastos },
      ];
    const rows = sections.flatMap((section) => [
      ...section.accounts.map((account) => ({
        Sección: section.label,
        Código: account.codigo,
        Cuenta: account.cuenta,
        Tipo: section.sign === 'INCOME' ? 'Ingreso' : 'Gasto',
        [`Período actual (${reportCurrency})`]: toReportAmount(account.currentAmount),
      })),
      { Sección: `Total ${section.label}`, Código: '', Cuenta: '', Tipo: '', [`Período actual (${reportCurrency})`]: toReportAmount(section.total) },
    ]);
    const workbook = XLSX.utils.book_new();
    const detailSheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Mensaje: 'Sin registros para el alcance seleccionado' }]);
    detailSheet['!cols'] = [{ wch: 24 }, { wch: 14 }, { wch: 38 }, { wch: 14 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(workbook, detailSheet, 'Estado de resultados');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Reporte', 'Estado de resultados'],
      ['Desde', dateFrom],
      ['Hasta', dateTo],
      ['Moneda', displayMode === 'ORIGINAL' ? `${baseCurrency} (moneda base de saldos agregados)` : reportCurrency],
      ['Total ingresos', toReportAmount(data.totalIngresos)],
      ['Total gastos', toReportAmount(data.totalGastos)],
      ['Resultado neto', toReportAmount(netIncome)],
    ]), 'Resumen');
    void previewWorkbook(workbook, buildDateFilteredDownloadFileName(['estado_resultados'], 'xlsx', dateFrom, dateTo));
    toast.success(`Estado de resultados exportado con ${rows.length} fila(s)`);
  };

  const handleExportPdf = async (format?: PdfDownloadFormat) => {
    if (!canExportProfitLoss || !data) return;
    const sections = data.sections && data.sections.length > 0
      ? data.sections
      : [
        { id: 'income', label: 'INGRESOS', sign: 'INCOME' as const, accounts: data.ingresos, total: data.totalIngresos },
        { id: 'expense', label: 'GASTOS', sign: 'EXPENSE' as const, accounts: data.gastos, total: data.totalGastos },
      ];
    const rows = sections.flatMap(section => section.accounts.map(account => ({
      section: section.label,
      code: account.codigo,
      account: account.cuenta,
      type: section.sign === 'INCOME' ? 'Ingreso' : 'Gasto',
      amount: fmt(account.currentAmount),
    })));
    await generateConfiguredReportTemplate({
      targetKey: 'contabilidad.profit-loss',
      title: `Estado de resultados · Moneda: ${displayMode === 'ORIGINAL' ? `${baseCurrency} (base)` : reportCurrency}`,
      tenantName: user?.sessionBranding?.name || user?.clientTenant?.name || user?.tenantName || 'NovaHub ERP',
      tenantLogo: user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined,
      rows,
      format: format || 'configured',
      columns: [
        { header: 'Sección', value: row => row.section },
        { header: 'Código', value: row => row.code },
        { header: 'Cuenta', value: row => row.account },
        { header: 'Tipo', value: row => row.type },
        { header: 'Período actual', value: row => row.amount, align: 'right' },
      ],
      totals: { 'Total ingresos': fmt(data.totalIngresos), 'Total gastos': fmt(data.totalGastos), 'Resultado neto': fmt(netIncome) },
      fileName: buildDateFilteredDownloadFileName(['estado_resultados'], 'pdf', dateFrom, dateTo),
    });
    toast.success(format === 'novahub-format' ? `PDF exportado con NovaHubFormat (${rows.length} cuentas)` : `PDF exportado con ${rows.length} cuenta(s)`);
  };

  const filterAccounts = (accounts: PnLAccount[]) => {
    const term = normalizeSearchText(searchTerm);
    if (!term) return accounts;
    return accounts.filter(a =>
      normalizeSearchText(a.cuenta).includes(term) || normalizeSearchText(a.codigo).includes(term),
    );
  };

  const renderSection = (title: string, accounts: PnLAccount[], total: number, color: string, tipo: 'INCOME' | 'EXPENSE') => {
    const sectionKey = `type:${tipo}`;
    const orderedAccounts = accountOrder.sort(sectionKey, accounts, (account) => account.accountId);
    const visibleAccounts = filterAccounts(orderedAccounts);
    const accountIds = orderedAccounts.map((account) => account.accountId);
    const canReorder = !searchTerm.trim();
    const orderControls = (account: PnLAccount) => canReorder ? (
      <AccountOrderControls accountId={account.accountId} accountName={account.cuenta} accountIds={accountIds} onMoveIndex={(from, to) => accountOrder.moveToIndex(sectionKey, accountIds, from, to)} />
    ) : null;
    const dropProps = (accountId: string) => canReorder
      ? accountOrderDropProps(accountId, accountIds, (from, to) => accountOrder.moveToIndex(sectionKey, accountIds, from, to))
      : {};
    return (    <div className="mb-6">
      <div className={cn("px-4 py-2 rounded-t-lg font-black text-sm uppercase tracking-widest text-white", color)}>
        {title}
      </div>
      <div data-accounting-layout="table" className="hidden md:block">
      <Table>
        <TableHeader className="bg-muted/30">
          <TableRow className="hover:bg-transparent border-border/50">
            <TableHead className="text-[10px] font-black uppercase tracking-widest text-foreground">Código</TableHead>
            <TableHead className="text-[10px] font-black uppercase tracking-widest text-foreground">Cuenta</TableHead>
            <TableHead className="text-[10px] font-black uppercase tracking-widest text-foreground text-right">Período Actual</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visibleAccounts.length === 0 ? (
            <TableRow><TableCell colSpan={3} className="py-6 text-center text-xs text-muted-foreground/60 italic">Sin resultados para la búsqueda</TableCell></TableRow>
          ) : (
          <>
          {visibleAccounts.flatMap((acc, i) => {
            const isExpanded = expandedAccountId === acc.accountId;
            const indent = Math.min(4, (acc.level || 1) - 1);
            return [
              <TableRow key={acc.accountId || i} {...dropProps(acc.accountId)} className={cn("border-border/30 hover:bg-muted/30", acc.isGroup && "bg-muted/20 font-semibold")}>
                <TableCell className="font-mono text-xs">{acc.codigo}</TableCell>
                <TableCell className="font-medium text-xs">
                  <div className="flex min-w-0 items-center gap-1">
                  {orderControls(acc)}
                  <button
                    type="button"
                    onClick={() => toggleAccount(acc)}
                    aria-expanded={isExpanded}
                    className={cn("flex min-w-0 items-center gap-2 text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40", !acc.isGroup && "pl-2")}
                    style={{ paddingLeft: `${indent * 12}px` }}
                  >
                    {acc.isGroup ? (
                      <ChevronDown className="size-3.5 shrink-0 text-primary" />
                    ) : isExpanded ? <ChevronUp className="size-3.5 shrink-0 text-primary" /> : <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />}
                    <span className={cn("break-words", acc.isGroup && "text-sm font-bold")}>{acc.cuenta}</span>
                  </button>
                  </div>
                </TableCell>
                <TableCell className={cn("text-right font-mono text-sm font-bold", acc.currentAmount >= 0 ? "text-emerald-600" : "text-red-600", acc.isGroup && "text-base")}>
                  {fmt(acc.currentAmount)}
                </TableCell>
              </TableRow>,
              ...(!acc.isGroup && isExpanded ? [
                <TableRow key={`detail-${acc.accountId || i}`} className="hover:bg-transparent">
                  <TableCell colSpan={3} className="p-0">
                    <AccountMovementsDetail
                      accountId={acc.accountId}
                      codigo={acc.codigo}
                      cuenta={acc.cuenta}
                      tipo={tipo}
                      dateFrom={dateFrom}
                      dateTo={dateTo}
                    />
                  </TableCell>
                </TableRow>,
              ] : []),
            ];
          })}
          </>
          )}
          <TableRow className="bg-muted/50 font-bold border-t-2 border-border">
            <TableCell colSpan={2} className="text-sm uppercase tracking-wider">Total {title}</TableCell>
            <TableCell className={cn("text-right font-mono text-sm", total >= 0 ? "text-emerald-600" : "text-red-600")}>{fmt(total)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      </div>
      <div data-accounting-layout="cards" className="space-y-2 p-3 md:hidden">
        {visibleAccounts.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground/60 italic">Sin resultados para la búsqueda</p>
        ) : (
        visibleAccounts.map((acc, i) => {
          const isExpanded = expandedAccountId === acc.accountId;
          const indent = Math.min(4, (acc.level || 1) - 1);
          return (
            <div key={acc.accountId || i} {...dropProps(acc.accountId)} className={cn("rounded-xl border border-border/60 bg-card/60 shadow-sm", acc.isGroup && "bg-muted/30 border-primary/20")}>
              <div className="flex w-full min-w-0 items-start justify-between gap-3 p-3 text-left">
                <div className="flex min-w-0 items-start gap-1">
                  {orderControls(acc)}
                  <button
                    type="button"
                    onClick={() => toggleAccount(acc)}
                    aria-expanded={isExpanded}
                    className="flex min-w-0 items-start gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  >
                <div className="flex min-w-0 items-start gap-2" style={{ paddingLeft: `${acc.isGroup ? 0 : indent * 10}px` }}>
                  {acc.isGroup ? <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-primary" /> : isExpanded ? <ChevronUp className="mt-0.5 size-3.5 shrink-0 text-primary" /> : <ChevronDown className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />}
                  <div className="min-w-0">
                  <p className="font-mono text-[10px] text-muted-foreground">{acc.codigo}</p>
                  <p className={cn("mt-0.5 whitespace-normal break-words text-sm", acc.isGroup ? "font-black" : "font-bold")} title={acc.cuenta}>{acc.cuenta}</p>
                  </div>
                </div>
                  </button>
                </div>
                <span className={cn("shrink-0 text-right font-mono text-sm font-black", acc.currentAmount >= 0 ? "text-emerald-600" : "text-red-600")}>
                  {fmt(acc.currentAmount)}
                </span>
              </div>
              {!acc.isGroup && isExpanded && (
                <AccountMovementsDetail
                  accountId={acc.accountId}
                  codigo={acc.codigo}
                  cuenta={acc.cuenta}
                  tipo={tipo}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                />
              )}
            </div>
          );
        })
        )}
        <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-3 font-bold">
          <span className="text-xs uppercase tracking-wider">Total {title}</span>
          <div className="text-right">
            <p className={cn("font-mono text-sm", total >= 0 ? "text-emerald-600" : "text-red-600")}>{fmt(total)}</p>
          </div>
        </div>
      </div>
    </div>
  );
  };

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center gap-4 p-5 bg-muted/30 rounded-2xl border border-border/50 shadow-sm">
        <div className="flex items-center gap-2 text-xs font-black text-foreground uppercase tracking-[0.2em] bg-background/50 px-3 py-1.5 rounded-lg border border-border/30 shrink-0">
          <Filter className="size-3.5" /> Filtros
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center lg:gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-black text-foreground uppercase tracking-widest">Desde</label>
            <DateField
              value={dateFrom}
              onChange={(val) => {
                if (dateTo && val && val > dateTo) {
                  toast.error('No se puede filtrar a una fecha anterior a la fecha inicial');
                  setDateTo(val);
                }
                setDateFrom(val);
              }}
              maxDate={dateTo || undefined}
              placeholder="Desde"
              className="sm:w-[180px]"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[9px] font-black text-foreground uppercase tracking-widest">Hasta</label>
            <DateField
              value={dateTo}
              onChange={(val) => {
                if (dateFrom && val && val < dateFrom) {
                  toast.error('No se puede filtrar a una fecha anterior a la fecha inicial');
                  return;
                }
                setDateTo(val);
              }}
              minDate={dateFrom || undefined}
              placeholder="Hasta"
              className="sm:w-[180px]"
            />
          </div>
          <div className="relative mt-5">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Buscar cuenta por nombre o código..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); setExpandedAccountId(null); }}
              className="h-9 w-full pl-8 text-xs sm:w-[260px]"
            />
          </div>
          {(dateFrom || dateTo) && (
            <button onClick={() => { setDateFrom(''); setDateTo(''); }} className="h-9 px-4 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground hover:text-rose-500 hover:bg-rose-500/5 rounded-xl border border-dashed border-border/60 transition-all mt-5">
              <X className="size-3" /> Limpiar
            </button>
          )}
        </div>
        <div className="lg:ml-auto pt-4 lg:pt-0 border-t lg:border-t-0 border-border/20 flex items-center gap-2">
          {canExportProfitLoss && <ExportMenu disabled={!data || loading} onPdf={(format) => void handleExportPdf(format)} onExcel={handleExportExcel} />}
          <Button variant="outline" size="sm" onClick={() => setShowSettings(true)} className="h-9 gap-1.5">
            <Settings2 className="size-4" /> Configuración
          </Button>
        </div>
      </div>

      {dinicoFormat && data && dateFrom && dateTo && <DinicoIncomeStatement dateFrom={dateFrom} dateTo={dateTo} canExport={canExportProfitLoss}
        income={data.ingresos.map((row) => ({ name: row.cuenta, amount: row.currentAmount, isGroup: row.isGroup }))}
        expenses={data.gastos.map((row) => ({ name: row.cuenta, amount: row.currentAmount, isGroup: row.isGroup }))} />}
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-border/30 px-5 pb-4 pt-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
              <BarChart3 className="size-5 text-primary" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-xl font-black uppercase italic tracking-tight">Estado de Resultados</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">Haz clic en una cuenta para consultar sus movimientos.</p>
            </div>
          </div>
          {dateFrom && dateTo && (
            <p className="mt-3 text-xs text-muted-foreground">
              Período: {formatDateOnly(dateFrom, 'es')} - {formatDateOnly(dateTo, 'es')}
            </p>
          )}
        </CardHeader>
        <CardContent className="p-4">
          {loading ? (
            <div className="h-40 flex items-center justify-center text-muted-foreground">Cargando...</div>
          ) : !data ? (
            <div className="h-40 flex items-center justify-center text-muted-foreground">Seleccione un rango de fechas para ver el reporte</div>
          ) : (
            <div>
              {data.sections && data.sections.length > 0 ? (
                data.sections.map((section, index) => (
                  <div key={section.id}>
                    {index > 0 && <Separator className="my-4" />}
                    {renderSection(
                      section.label,
                      section.accounts,
                      section.total,
                      section.sign === 'INCOME' ? 'bg-emerald-600' : 'bg-red-600',
                      section.sign,
                    )}
                  </div>
                ))
              ) : (
                <>
                  {renderSection('INGRESOS', data.ingresos, data.totalIngresos, 'bg-emerald-600', 'INCOME')}
                  <Separator className="my-4" />
                  {renderSection('GASTOS', data.gastos, data.totalGastos, 'bg-red-600', 'EXPENSE')}
                  <Separator className="my-4" />
                </>
              )}

              <div className={cn("rounded-xl border-2 p-5", isProfit ? "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/20 dark:border-emerald-800" : "border-red-200 bg-red-50 dark:bg-red-950/20 dark:border-red-800")}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {isProfit ? <TrendingUp className="size-8 text-emerald-500" /> : <TrendingDown className="size-8 text-red-500" />}
                    <div>
                      <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resultado Neto</p>
                      <p className={cn("text-2xl font-black", isProfit ? "text-emerald-600" : "text-red-600")}>
                        {isProfit ? '+' : ''}{fmt(netIncome)}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                  <div className="bg-emerald-500/10 rounded-lg p-3 text-center">
                    <p className="text-[9px] font-black uppercase tracking-widest text-emerald-600">Total Ingresos</p>
                    <p className="text-lg font-black text-emerald-600">{fmt(data.totalIngresos)}</p>
                  </div>
                  <div className="bg-red-500/10 rounded-lg p-3 text-center">
                    <p className="text-[9px] font-black uppercase tracking-widest text-red-600">Total Gastos</p>
                    <p className="text-lg font-black text-red-600">{fmt(data.totalGastos)}</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <ReportSectionsDialog
        open={showSettings}
        onOpenChange={setShowSettings}
        onSaved={() => query.refetch()}
      />
    </div>
  );
}

