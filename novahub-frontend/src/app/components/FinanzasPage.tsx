import { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  DollarSign, TrendingUp, TrendingDown, BarChart3, CircleDollarSign,
  CalendarClock, Landmark, RotateCcw, Wallet,
  AlertTriangle, Calendar, CalendarDays, X,
} from 'lucide-react';
import { Tabs, TabsContent } from './ui/tabs';
import { ModuleSubnavigation } from './ui/ModuleSubnavigation';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { DateField } from './ui/DateField';
import { FinanceDashboardView } from './finanzas/FinanceDashboardView';
import { FinanceTableView } from './finanzas/FinanceTableView';
import { FinanceBalanceView } from './finanzas/FinanceBalanceView';
import { FinanceCashView } from './finanzas/FinanceCashView';
import { FinanceReceivablesView } from './finanzas/FinanceReceivablesView';
import { FinancePayablesView } from './finanzas/FinancePayablesView';
import { SupplierLoansView } from './finanzas/SupplierLoansView';
import { hasFinanceModule } from '../utils/financeModule';
import { Banknote } from 'lucide-react';
import { FinanceCalendarView } from './finanzas/FinanceCalendarView';
import { FinanceGeneralBalanceView } from './finanzas/FinanceGeneralBalanceView';
import { FinanceLossesView } from './finanzas/FinanceLossesView';
import { FinanceFundingModal } from './finanzas/FinanceFundingModal';
import { LoanInstallmentsPanel } from './finanzas/LoanInstallmentsPanel';
import { incomeKindLabel, isLoanKind, isOperatingIncome } from './finanzas/incomeKinds';
import { accountsService, financeDashboardService, financialIntegrationService, incomeService, expensesService, recurringExpensesService, recurringIncomesService } from '../services/finanzas.service';
import { FinancialJournalView } from './finanzas/FinancialJournalView';
import { contabilidadService } from '../services/contabilidad.service';
import { toast } from '@/app/services/toast';
import { motion } from 'motion/react';
import { useCurrency } from '../contexts/CurrencyContext';
import { useAuth } from '../contexts/AuthContext';
import { useBranchScope } from '../hooks/useBranchScope';
import { BranchScopeFilter } from './ui/BranchScopeFilter';
import { CurrencyValuationAmount, CurrencyValuationBanner } from './ui/CurrencyValuation';
import { cn } from './ui/utils';
import { financeCategoryLabel } from './finanzas/financeChartTheme';
import { fetchAllReportPages } from '../hooks/useTenantQuery';
import { beginNotificationAction, completeNotificationAction, failNotificationAction } from '../services/notification-action-coordinator';
import { getCurrencyDecimalPlaces } from '../utils/currency';
import { initialDocumentExchangeRate } from '../utils/currency';
import { formatDateOnly } from '../utils/dateFormat';

interface FinanzasPageProps {
  activeSubModule?: string;
  isSidebarCollapsed?: boolean;
  onSubModuleChange?: (subModule?: string) => void;
}

const PERIOD_PRESETS = [
  { label: 'Hoy', days: 0 },
  { label: '7 días', days: 7 },
  { label: 'Mes', days: 30 },
  { label: 'Trimestre', days: 90 },
  { label: 'Año', days: 365 },
];

const normalizeListResponse = (response: any) => {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data)) return response.data;
  return [];
};

function sortByRecentRegistration(items: any[]): any[] {
  return [...items].sort((left, right) => {
    const leftCreatedAt = new Date(left?.createdAt || left?.date || 0).getTime();
    const rightCreatedAt = new Date(right?.createdAt || right?.date || 0).getTime();
    if (rightCreatedAt !== leftCreatedAt) return rightCreatedAt - leftCreatedAt;

    const leftDate = new Date(left?.date || 0).getTime();
    const rightDate = new Date(right?.date || 0).getTime();
    if (rightDate !== leftDate) return rightDate - leftDate;
    return String(right?.id || '').localeCompare(String(left?.id || ''));
  });
}

function extractSalesDocumentNumber(income: any): string | null {
  const text = `${income?.description || ''} ${income?.notes || ''}`;
  const match = text.match(/\b(?:FAC|NC)-[A-Z0-9-]+\b/i);
  return match?.[0]?.toUpperCase() || null;
}

function groupSalesIncomePayments(
  rows: any[],
  baseCurrency: string,
  globalRate: number,
  toBaseAmount: (amount: number, sourceCurrency?: string, sourceExchangeRate?: number) => number,
) {
  const groups = new Map<string, any[]>();

  rows.forEach((row) => {
    const source = String(row?.source || '').trim().toLowerCase();
    const documentNumber = extractSalesDocumentNumber(row);
    const isSalesPayment = ['ventas - pagos', 'ventas - caja'].includes(source);
    const key = isSalesPayment && documentNumber ? `sales:${documentNumber}` : `income:${row.id}`;
    groups.set(key, [...(groups.get(key) || []), row]);
  });

  return [...groups.values()].map((children) => {
    const ordered = [...children].sort((left, right) => new Date(left?.createdAt || left?.date || 0).getTime() - new Date(right?.createdAt || right?.date || 0).getTime());
    if (ordered.length === 1) return ordered[0];

    const first = ordered[0];
    const documentNumber = extractSalesDocumentNumber(first) || 'documento';
    const currencies = new Set(ordered.map((row) => String(row?.currency || baseCurrency).toUpperCase()));
    const baseAmount = Number(ordered.reduce((sum, row) => sum + (
      row?.baseAmount !== undefined && row?.baseAmount !== null
        ? Number(row.baseAmount)
        : toBaseAmount(Number(row?.amount || 0), row?.currency, Number(row?.exchangeRate || globalRate))
    ), 0).toFixed(getCurrencyDecimalPlaces()));
    const sameCurrency = currencies.size <= 1;
    const isMixed = ordered.some((row) => /cobro mixto|pago mixto/i.test(String(row?.description || '')))
      || (String(first?.source || '').toLowerCase() === 'ventas - caja' && new Set(ordered.map((row) => String(row?.description || '').match(/\(([^)]+)\)/)?.[1] || '')).size > 1);
    const label = isMixed ? 'Pago mixto' : 'Pagos agrupados';

    return {
      ...first,
      id: `income-group:${documentNumber}`,
      number: first.number,
      amount: sameCurrency ? Number(ordered.reduce((sum, row) => sum + Number(row?.amount || 0), 0).toFixed(getCurrencyDecimalPlaces())) : baseAmount,
      currency: sameCurrency ? first.currency : baseCurrency,
      exchangeRate: sameCurrency ? Number(first.exchangeRate || 1) : 1,
      baseAmount,
      description: `${label} · ${documentNumber}`,
      notes: `${label} · ${ordered.length} movimientos. Usa "Ver desglose" para consultar cada ingreso.`,
      isGroupedIncome: true,
      groupedItems: ordered,
      paymentLabel: label,
      paymentCount: ordered.length,
    };
  });
}

export function FinanzasPage({ activeSubModule, onSubModuleChange, isSidebarCollapsed }: FinanzasPageProps) {
  const { user, canPerform } = useAuth();
  const canReadFinancial = canPerform('FINANCIAL', 'view');
  const canReadAccounting = canPerform('ACCOUNTING', 'view');
  const queryClient = useQueryClient();
  const { selectedBranchId, filterByBranch, isRestricted, accessibleBranches } = useBranchScope();
  const { displayCurrency, baseCurrency, exchangeRate: globalRate, valuationMode, valuationModeLabel, showValuationLegend, convertAmount, convertCurrentAmount, formatCurrentAmount, toBaseAmount } = useCurrency();
  const dashboardSummaryStartedAt = useRef<number | null>(null);

  const hasAccess = (moduleId: string) => {
    if (!user?.enabledModules) return true;
    if (user.enabledModules.includes(moduleId)) return true;
    // La suscripción al módulo padre (FINANCIAL) habilita todas sus vistas,
    // incluso con submódulos granulares contratados.
    return user.enabledModules.includes('FINANCIAL');
  };

  const subModuleToTab: Record<string, string> = { 
    'resumen-financiero': 'resumen',
    'caja-bancos': 'caja-bancos',
    'cuentas-cobrar': 'cuentas-cobrar',
    'cuentas-pagar': 'cuentas-pagar',
    'prestamos-proveedores': 'prestamos-proveedores',
    'ingresos': 'ingresos', 
    'gastos': 'gastos',
    'egresos': 'gastos', 
    'movimientos-recurrentes': 'recurrentes',
    'ingresos-recurrentes': 'ingresos-recurrentes',
    // Compatibilidad con enlaces guardados: Cuentas financieras ahora vive en Caja y Bancos.
    'cuentas-financieras': 'caja-bancos',
    'diario-financiero': 'diario-financiero',
    'libro-mayor-financiero': 'libro-mayor-financiero',
    // Compatibilidad con enlaces guardados: Presupuestos ahora vive en Análisis.
    'presupuestos-financieros': 'analisis',
    // Compatibilidad con enlaces guardados: Reportes financieros ahora vive en Balance General.
    'reportes-financieros-detalle': 'balance-general',
    'calendario-financiero': 'calendario',
    'analisis-ingresos-gastos': 'analisis',
    'balance-general': 'balance-general',
    'perdidas': 'perdidas',
  };
  
  const [activeTab, setActiveTab] = useState(() => activeSubModule ? (subModuleToTab[activeSubModule] || 'resumen') : 'resumen');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [activePreset, setActivePreset] = useState<string>('');
  const [targetFinanceId, setTargetFinanceId] = useState<{ tab: 'ingresos' | 'gastos'; id: string } | null>(null);

  const applyPreset = (label: string, days: number) => {
    setActivePreset(label);
    if (days === 0) {
      const d = new Date(); setDateFrom(d.toISOString().split('T')[0]); setDateTo(d.toISOString().split('T')[0]);
    } else {
      const to = new Date(); const from = new Date(); from.setDate(from.getDate() - days);
      setDateFrom(from.toISOString().split('T')[0]); setDateTo(to.toISOString().split('T')[0]);
    }
  };

  const clearFilters = () => { setDateFrom(''); setDateTo(''); setActivePreset(''); };
  const globalDateRange = { start: dateFrom, end: dateTo };
  const globalDateRangeKey = `${dateFrom}|${dateTo}`;

  const filterByDate = (items: any[]) => {
    if (!dateFrom && !dateTo) return items;
    return items.filter((item: any) => {
      const d = item.date || item.createdAt;
      if (!d) return true;
      const dt = new Date(d);
      if (dateFrom && dt < new Date(dateFrom)) return false;
      if (dateTo) { const end = new Date(dateTo); end.setHours(23, 59, 59, 999); if (dt > end) return false; }
      return true;
    });
  };

  const tenantKey = user?.clientTenantId || user?.tenantId || 'current';
  const financeParams = { pageSize: 5000, report: true, ...(dateFrom && { dateFrom }), ...(dateTo && { dateTo }) };
  const integrationPolicyQuery = useQuery({
    queryKey: ['finance', 'integration-policy', tenantKey],
    queryFn: ({ signal }) => financialIntegrationService.getPolicy(signal),
    enabled: canReadFinancial,
    staleTime: 60_000,
  });
  const integrationPolicy = integrationPolicyQuery.data as { accountingEnabled?: boolean } | undefined;
  const accountingConnectionEnabled = integrationPolicy?.accountingEnabled ?? true;
  const resolveAccountingConnectionEnabled = async () => {
    const policy = integrationPolicyQuery.isSuccess
      ? integrationPolicyQuery.data
      : (await integrationPolicyQuery.refetch()).data;
    return (policy as { accountingEnabled?: boolean } | undefined)?.accountingEnabled ?? true;
  };
  const activeDataTabs = {
    income: ['ingresos', 'analisis', 'balance-general'].includes(activeTab),
    expense: ['gastos', 'analisis', 'balance-general'].includes(activeTab),
    recurringExpense: ['recurrentes', 'calendario', 'analisis'].includes(activeTab),
    recurringIncome: ['recurrentes', 'ingresos-recurrentes', 'calendario', 'analisis'].includes(activeTab),
    accounts: ['ingresos', 'gastos', 'recurrentes', 'ingresos-recurrentes', 'balance-general'].includes(activeTab),
  };
  const dashboardSummaryQuery = useQuery({
    queryKey: ['finance', 'dashboard-operational-summary', tenantKey, dateFrom, dateTo],
    queryFn: ({ signal }) => financeDashboardService.getOperationalSummary({ ...(dateFrom && { dateFrom }), ...(dateTo && { dateTo }) }, signal),
    enabled: canReadFinancial && canPerform('FINANCIAL_DASHBOARD', 'view') && activeTab === 'resumen',
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  useEffect(() => {
    if (activeTab !== 'resumen') {
      dashboardSummaryStartedAt.current = null;
      return;
    }
    if (dashboardSummaryStartedAt.current === null && typeof performance !== 'undefined') {
      dashboardSummaryStartedAt.current = performance.now();
    }
    if (!(dashboardSummaryQuery.isSuccess || dashboardSummaryQuery.isError) || dashboardSummaryStartedAt.current === null) return;
    if (typeof performance !== 'undefined') {
      performance.measure('novahub.finance.dashboard-summary-ready', {
        start: dashboardSummaryStartedAt.current,
        end: performance.now(),
      });
    }
    dashboardSummaryStartedAt.current = null;
  }, [activeTab, dashboardSummaryQuery.isSuccess, dashboardSummaryQuery.isError, dashboardSummaryQuery.dataUpdatedAt]);
  const invalidateDashboardSummary = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['finance', 'dashboard-operational-summary', tenantKey] }),
    queryClient.invalidateQueries({ queryKey: ['finance', 'cash-bank-summary', tenantKey] }),
  ]);
  const incomesQuery = useQuery({
    queryKey: ['finance', 'income', tenantKey, dateFrom, dateTo],
    queryFn: ({ signal }) => fetchAllReportPages((filters) => incomeService.getAll(filters, signal), financeParams, signal),
    enabled: canReadFinancial && activeDataTabs.income,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const expensesQuery = useQuery({
    queryKey: ['finance', 'expenses', tenantKey, dateFrom, dateTo],
    queryFn: ({ signal }) => fetchAllReportPages((filters) => expensesService.getAll(filters, signal), financeParams, signal),
    enabled: canReadFinancial && activeDataTabs.expense,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const recurringExpensesQuery = useQuery({
    queryKey: ['finance', 'recurring-expenses', tenantKey, dateFrom, dateTo],
    queryFn: ({ signal }) => fetchAllReportPages((filters) => recurringExpensesService.getAll(filters, signal), financeParams, signal),
    enabled: (canReadFinancial || canPerform('FINANCIAL_EXPENSES_REC', 'view')) && activeDataTabs.recurringExpense,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const recurringIncomesQuery = useQuery({
    queryKey: ['finance', 'recurring-incomes', tenantKey, dateFrom, dateTo],
    queryFn: ({ signal }) => fetchAllReportPages((filters) => recurringIncomesService.getAll(filters, signal), financeParams, signal),
    enabled: (canReadFinancial || canPerform('FINANCIAL_INCOMES_REC', 'view')) && activeDataTabs.recurringIncome,
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const accountsQuery = useQuery({
    queryKey: ['finance', 'accounts', tenantKey],
    queryFn: ({ signal }) => fetchAllReportPages((filters) => accountsService.getAll(filters, signal), { pageSize: 5000, report: true }, signal),
    enabled: (integrationPolicyQuery.isSuccess || integrationPolicyQuery.isError)
      && accountingConnectionEnabled
      && (canReadFinancial || canPerform('FINANCIAL_ACCOUNTS', 'view'))
      && activeDataTabs.accounts,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const accountingMappingsQuery = useQuery({
    queryKey: ['finance', 'accounting-mappings', tenantKey],
    queryFn: ({ signal }) => contabilidadService.getSuggestedAccounts(signal),
    enabled: canReadAccounting && activeDataTabs.accounts,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  const incomes = normalizeListResponse(incomesQuery.data);
  const expenses = normalizeListResponse(expensesQuery.data);
  const recurringExpenses = normalizeListResponse(recurringExpensesQuery.data);
  const recurringIncomes = normalizeListResponse(recurringIncomesQuery.data);
  const accounts = normalizeListResponse(accountsQuery.data);
  const activeQueries = [
    activeTab === 'resumen' && dashboardSummaryQuery,
    activeDataTabs.income && incomesQuery,
    activeDataTabs.expense && expensesQuery,
    activeDataTabs.recurringExpense && recurringExpensesQuery,
    activeDataTabs.recurringIncome && recurringIncomesQuery,
    activeDataTabs.accounts && accountsQuery,
  ].filter(Boolean) as Array<{ isLoading: boolean; isError: boolean }>;
  const loading = activeQueries.some(query => query.isLoading);

  const fIncomes = sortByRecentRegistration(filterByDate(filterByBranch(incomes)));
  const fExpenses = sortByRecentRegistration(filterByDate(filterByBranch(expenses)));
  const fRecurringExpenses = filterByDate(filterByBranch(recurringExpenses)).filter((r: any) => Number(r.amount) > 0);
  const fRecurringIncomes = filterByDate(filterByBranch(recurringIncomes)).filter((r: any) => Number(r.amount) > 0);
  const fAccounts = filterByDate(filterByBranch(accounts));
  // Aportes de socio, préstamos y financiamientos no son ingreso: quedan fuera de totales, resumen y análisis.
  const operatingIncomes = fIncomes.filter(isOperatingIncome);
  const groupedIncomeRows = groupSalesIncomePayments(fIncomes, baseCurrency, globalRate, toBaseAmount);
  const dashboardSummary = dashboardSummaryQuery.data;
  const dashboardIncomeRows = (dashboardSummary?.incomeGroups || []).map((group) => ({
    date: `${group.month}-01T00:00:00.000Z`,
    amount: group.amount,
    currency: group.currency,
    exchangeRate: group.exchangeRate,
    kind: 'OPERATING',
  }));
  const dashboardExpenseRows = (dashboardSummary?.expenseGroups || []).map((group) => ({
    date: `${group.month}-01T00:00:00.000Z`,
    amount: group.amount,
    currency: group.currency,
    exchangeRate: group.exchangeRate,
    category: group.category,
  }));
  const dashboardUndatedExpenseRows = dashboardSummary?.undatedExpenseGroups || [];
  const dashboardRecentIncomeRows = dashboardSummary?.recentIncomeRows || [];
  const dashboardRecentExpenseRows = dashboardSummary?.recentExpenseRows || [];
  const dashboardRecurringForecastRows = dashboardSummary?.recurringForecastRows || [];
  const [fundingOpen, setFundingOpen] = useState(false);

  const normalizeItemResponse = (response: any) => {
    if (response && typeof response === 'object' && 'data' in response && response.data) {
      return response.data;
    }
    return response;
  };

  const getAccountType = (account: any) => String(account?.type || '').toUpperCase();

  const findAccountByPreferredTypes = (preferredTypes: string[]) => {
    const activeAccounts = accounts.filter((acc) => acc?.isActive !== false && acc?.acceptsPostings !== false);
    return (
      activeAccounts.find((acc) => preferredTypes.includes(getAccountType(acc))) ||
      activeAccounts.find((acc) => getAccountType(acc) === 'ASSET') ||
      accounts.find((acc) => preferredTypes.includes(getAccountType(acc))) ||
      accounts.find((acc) => getAccountType(acc) === 'ASSET') ||
      undefined
    );
  };

  const ensureDefaultAccount = async (accountKind: 'INCOME' | 'EXPENSE') => {
    const preferredTypes = accountKind === 'INCOME' ? ['INCOME', 'REVENUE'] : ['EXPENSE'];
    const configuredModule = accountKind === 'INCOME' ? 'financialIncome' : 'financialExpense';
    const configuredField = accountKind === 'INCOME' ? 'income' : 'expense';
    const configuredCode = accountingMappingsQuery.data?.mappings?.[configuredModule]?.[configuredField]?.code;
    const configured = configuredCode
      ? accounts.find((acc) => acc.code === configuredCode && acc.isActive !== false && acc.acceptsPostings !== false)
      : undefined;
    const existing = configured || findAccountByPreferredTypes(preferredTypes);
    if (existing) return existing;

    const suffix = Date.now().toString().slice(-6);
    const payload = {
      code: accountKind === 'INCOME' ? `ING-${suffix}` : `GAS-${suffix}`,
      name: accountKind === 'INCOME' ? 'Ingresos Generales' : 'Gastos Generales',
      type: accountKind as any,
    };

    const createdResponse = await accountsService.create(payload);
    const createdAccount = normalizeItemResponse(createdResponse);
    if (!createdAccount?.id) throw new Error('No se pudo crear una cuenta contable por defecto');
    queryClient.invalidateQueries({ queryKey: ['finance', 'accounts'] });
    toast.success(accountKind === 'INCOME' ? 'Se creó una cuenta de ingresos por defecto' : 'Se creó una cuenta de gastos por defecto');
    return createdAccount;
  };

  useEffect(() => {
    if (activeSubModule && subModuleToTab[activeSubModule]) {
      if (activeTab !== subModuleToTab[activeSubModule]) {
        setActiveTab(subModuleToTab[activeSubModule]);
      }
    }
  }, [activeSubModule, activeTab]);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail as any;
      if (detail?.module !== 'finanzas' || !['ingresos', 'gastos'].includes(detail?.subModule) || !detail?.targetId) return;
      setTargetFinanceId({ tab: detail.subModule, id: String(detail.targetId) });
    };
    window.addEventListener('navigate-module', handler);
    return () => window.removeEventListener('navigate-module', handler);
  }, []);

  const handleTabChange = (value: string) => {
    setActiveTab(value);
    const subModule = Object.keys(subModuleToTab).find(key => subModuleToTab[key] === value) || value;
    if (onSubModuleChange) onSubModuleChange(subModule);
  };

  useEffect(() => {
    if (activeQueries.length > 0 && activeQueries.every(query => query.isError)) {
      toast.error('Error al cargar datos financieros');
    }
  }, [activeTab, dateFrom, dateTo, activeQueries.map(query => query.isError).join('|')]);

  const INCOME_COLUMNS = [
    { key: 'number', label: 'No. Recibo', type: 'text' as const, editable: false },
    { key: 'createdAt', label: 'Fecha Reg.', type: 'datetime' as const, editable: false },
    { key: 'source', label: 'Origen', type: 'source' as const, editable: false },
    { key: 'kind', label: 'Tipo', type: 'text' as const, editable: false, render: (value: unknown) => incomeKindLabel(typeof value === 'string' ? value : null) },
    { key: 'description', label: 'Descripción', type: 'text' as const, editable: true },
    { key: 'category', label: 'Categoría', type: 'select' as const, editable: true },
    { key: 'amount', label: 'Monto', type: 'currency' as const, editable: true },
    { key: 'notes', label: 'Notas', type: 'text' as const, editable: true },
  ];

  const renderIncomeDetails = (item: any) => (
    <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
      {(item.groupedItems || [item]).map((child: any) => (
        <div key={child.id} className="rounded-xl border border-border/60 bg-muted/20 p-3">
          {!isOperatingIncome(child) && (
            <div className="mb-2 space-y-2">
              <p className="text-[11px] font-bold text-foreground">{incomeKindLabel(child.kind)}{child.counterpartyName ? ` · ${child.counterpartyName}` : ''}{child.account ? ` · ${child.account.code} ${child.account.name}` : ''}</p>
              {child.evidenceFileUrl && <p className="text-[11px] text-muted-foreground">Soporte: {child.evidenceFileName || 'archivo adjunto'}</p>}
              {isLoanKind(child.kind) && <LoanInstallmentsPanel incomeId={child.id} currency={child.currency} canPay={canPerform('FINANCIAL_INCOMES', 'edit')} />}
            </div>
          )}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-black text-primary">{child.number || 'Ingreso'}</p>
              <p className="mt-1 text-xs font-semibold text-foreground">{child.description || 'Ingreso automático'}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">{child.createdAt ? new Date(child.createdAt).toLocaleString('es-NI') : child.date ? formatDateOnly(child.date) : 'Sin fecha'}{child.notes ? ` · ${child.notes}` : ''}</p>
              {child.sourcePaymentId && !child.accountId && <p className="mt-2 text-[10px] font-semibold text-amber-700 dark:text-amber-300">Sin cuenta contable · Ventas→Contabilidad desconectada</p>}
            </div>
            <CurrencyValuationAmount amount={Number(child.amount || 0)} sourceCurrency={child.currency} sourceExchangeRate={child.exchangeRate} className="shrink-0 font-black text-emerald-600" />
          </div>
        </div>
      ))}
    </div>
  );

  const renderExpenseDetails = (item: any) => (
    <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
      <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-xs font-black text-primary">{item.number || 'Gasto'}</p>
            <p className="mt-1 text-xs font-semibold text-foreground">{item.description || 'Gasto registrado'}</p>
            <p className="mt-1 text-[10px] text-muted-foreground">{item.createdAt ? new Date(item.createdAt).toLocaleString('es-NI') : item.date ? formatDateOnly(item.date) : 'Sin fecha'}{item.notes ? ` · ${item.notes}` : ''}</p>
          </div>
          <CurrencyValuationAmount amount={Number(item.amount || 0)} sourceCurrency={item.currency} sourceExchangeRate={item.exchangeRate} className="shrink-0 font-black text-rose-600" />
        </div>
        <div className="mt-3 border-t border-border/30 pt-2 text-[10px] text-muted-foreground">
          <span className="font-bold text-foreground">Categoría:</span> {financeCategoryLabel(item.category)}
        </div>
        {item.sourcePaymentId && !item.accountId && <p className="mt-2 text-[10px] font-semibold text-amber-700 dark:text-amber-300">Sin cuenta contable · Ventas→Contabilidad desconectada</p>}
      </div>
    </div>
  );

  const EXPENSE_COLUMNS = [
    { key: 'number', label: 'No. Gasto', type: 'text' as const, editable: false },
    { key: 'createdAt', label: 'Fecha Reg.', type: 'datetime' as const, editable: false },
    { key: 'source', label: 'Origen', type: 'source' as const, editable: false },
    { key: 'description', label: 'Descripción', type: 'text' as const, editable: true },
    { key: 'category', label: 'Categoría', type: 'select' as const, editable: true },
    { key: 'amount', label: 'Monto', type: 'currency' as const, editable: true },
    { key: 'notes', label: 'Notas', type: 'text' as const, editable: true },
  ];

  const RECURRING_COLUMNS = [
    { key: 'createdAt', label: 'fecha', type: 'datetime' as const, editable: false },
    { key: 'source', label: 'origen', type: 'text' as const, editable: true },
    { key: 'description', label: 'descripcion', type: 'text' as const, editable: true },
    { key: 'frequency', label: 'frecuencia', type: 'select' as const, editable: true, options: [
      { value: 'DAILY', label: 'Diario' }, { value: 'WEEKLY', label: 'Semanal' }, { value: 'BIWEEKLY', label: 'Quincenal' },
      { value: 'CUSTOM_DAYS', label: 'Cada N días' }, { value: 'TWICE_MONTHLY', label: 'Día 15 y fin de mes' },
      { value: 'MONTHLY', label: 'Mensual' }, { value: 'QUARTERLY', label: 'Trimestral' }, { value: 'SEMIANNUAL', label: 'Semestral' }, { value: 'YEARLY', label: 'Anual' },
    ] },
    { key: 'intervalDays', label: 'cada N días', type: 'number' as const, editable: true, render: (value: number | null) => value || '—' },
    { key: 'dayOfMonth', label: 'día del mes', type: 'number' as const, editable: true, render: (value: number | null) => value || '—' },
    { key: 'amount', label: 'monto', type: 'currency' as const, editable: true },
    { key: 'category', label: 'categoria', type: 'select' as const, editable: true },
    { key: 'status', label: 'estado', type: 'select' as const, editable: false, options: [
      { value: 'ACTIVE', label: 'Activo' }, { value: 'PAUSED', label: 'Pausado' },
    ] },
  ];

  const handleUpdateExpense = async (id: string, updates: any) => {
    const existing = fExpenses.find((e: any) => e.id === id);
    if (existing && !['Manual', 'manual', '', null, undefined].includes(existing.source)) {
      toast.error('No se puede editar un registro generado automáticamente');
      return;
    }
    const actionToken = beginNotificationAction();
    try {
      await expensesService.update(id, updates);
      await queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
      await invalidateDashboardSummary();
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('No se pudo actualizar el gasto');
      failNotificationAction(actionToken);
      throw error;
    }
  };

  const handleUpdateIncome = async (id: string, updates: any) => {
    const existing = fIncomes.find((i: any) => i.id === id);
    if (existing && !['Manual', 'manual', '', null, undefined].includes(existing.source)) {
      toast.error('No se puede editar un ingreso generado automáticamente');
      return;
    }
    const actionToken = beginNotificationAction();
    try {
      await incomeService.update(id, updates);
      await queryClient.invalidateQueries({ queryKey: ['finance', 'income'] });
      await invalidateDashboardSummary();
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('No se pudo actualizar el ingreso');
      failNotificationAction(actionToken);
      throw error;
    }
  };

  const handleUpdateRecurring = async (id: string, updates: any) => {
    const actionToken = beginNotificationAction();
    try {
      const isIncome = recurringIncomes.some(r => r.id === id);
      if (isIncome) {
        await recurringIncomesService.update(id, updates);
        await queryClient.invalidateQueries({ queryKey: ['finance', 'recurring-incomes'] });
        await invalidateDashboardSummary();
      } else {
        await recurringExpensesService.update(id, updates);
        await queryClient.invalidateQueries({ queryKey: ['finance', 'recurring-expenses'] });
        await invalidateDashboardSummary();
      }
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('No se pudo actualizar el movimiento recurrente');
      failNotificationAction(actionToken);
      throw error;
    }
  };

  const handleAddRecurring = async (type: 'EXPENSE' | 'INCOME') => {
    const actionToken = beginNotificationAction();
    try {
      const needsAccounting = await resolveAccountingConnectionEnabled();
      const defaultAccount = needsAccounting
        ? await ensureDefaultAccount(type === 'INCOME' ? 'INCOME' : 'EXPENSE')
        : null;
      const payload: any = {
        source: type === 'INCOME' ? 'Nuevo Ingreso Recurrente' : 'Nuevo Gasto Recurrente',
        description: '',
        frequency: 'MONTHLY',
        dayOfMonth: new Date().getDate(),
        amount: 0,
        startDate: new Date().toISOString(),
        status: 'ACTIVE',
        category: 'OTROS',
        currency: 'NIO' as any,
        exchangeRate: initialDocumentExchangeRate('NIO', baseCurrency, globalRate),
      };
      if (defaultAccount?.id) payload.accountId = defaultAccount.id;
      if (type === 'INCOME') {
        await recurringIncomesService.create(payload);
        await queryClient.invalidateQueries({ queryKey: ['finance', 'recurring-incomes'] });
        await invalidateDashboardSummary();
      } else {
        await recurringExpensesService.create(payload);
        await queryClient.invalidateQueries({ queryKey: ['finance', 'recurring-expenses'] });
        await invalidateDashboardSummary();
      }
      toast.success(`Nuevo movimiento ${type === 'INCOME' ? 'de ingreso' : 'de gasto'} recurrente añadido`);
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('Error al crear movimiento recurrente');
      failNotificationAction(actionToken);
    }
  };

  const handleAddExpense = async () => {
    const actionToken = beginNotificationAction();
    try {
      const needsAccounting = await resolveAccountingConnectionEnabled();
      const defaultAccount = needsAccounting ? await ensureDefaultAccount('EXPENSE') : null;
      const newItem = { source: 'Manual', description: 'Nuevo Gasto', category: 'OTROS', amount: 0, date: new Date().toISOString(), ...(defaultAccount?.id ? { accountId: defaultAccount.id } : {}), currency: 'NIO' as any, exchangeRate: initialDocumentExchangeRate('NIO', baseCurrency, globalRate), status: 'PENDING' as any, notes: '' };
      await expensesService.create(newItem);
      await queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
      await invalidateDashboardSummary();
      toast.success('Nuevo gasto añadido');
      completeNotificationAction(actionToken);
    } catch (error) { toast.error('Error al crear gasto'); failNotificationAction(actionToken); }
  };

  const handleDeleteExpense = async (id: string) => {
    const actionToken = beginNotificationAction();
    try {
      await expensesService.delete(id);
      await queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
      await invalidateDashboardSummary();
      toast.success('Gasto eliminado');
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('No se pudo eliminar el gasto');
      failNotificationAction(actionToken);
      throw error;
    }
  };

  const handleCancelExpense = async (id: string, reason: string) => {
    const actionToken = beginNotificationAction();
    try {
      await expensesService.cancel(id, reason.trim());
      await queryClient.invalidateQueries({ queryKey: ['finance', 'expenses'] });
      await invalidateDashboardSummary();
      toast.success('Gasto anulado; se conservó su historial');
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('No se pudo anular el gasto');
      failNotificationAction(actionToken);
      throw error;
    }
  };

  const handleRecurringTransition = async (id: string, income: boolean, action: 'pause' | 'resume' | 'cancel', reason?: string) => {
    const module = income ? 'FINANCIAL_INCOMES_REC' : 'FINANCIAL_EXPENSES_REC';
    if (!canPerform(module, action)) {
      toast.error('No tienes permiso para cambiar esta programación');
      throw new Error('Permiso denegado');
    }
    const actionToken = beginNotificationAction();
    try {
      if (income) {
        if (action === 'pause') await recurringIncomesService.pause(id);
        else if (action === 'resume') await recurringIncomesService.resume(id);
        else await recurringIncomesService.cancel(id, reason?.trim() || '');
        await queryClient.invalidateQueries({ queryKey: ['finance', 'recurring-incomes'] });
        await invalidateDashboardSummary();
      } else {
        if (action === 'pause') await recurringExpensesService.pause(id);
        else if (action === 'resume') await recurringExpensesService.resume(id);
        else await recurringExpensesService.cancel(id, reason?.trim() || '');
        await queryClient.invalidateQueries({ queryKey: ['finance', 'recurring-expenses'] });
        await invalidateDashboardSummary();
      }
      const actionLabel = action === 'pause' ? 'pausada' : action === 'resume' ? 'reanudada' : 'cancelada';
      toast.success(`Programación ${actionLabel}; se conservaron el registro y su historial`);
      completeNotificationAction(actionToken);
    } catch (error) {
      toast.error('No se pudo cambiar el estado de la programación');
      failNotificationAction(actionToken);
      throw error;
    }
  };

  const toDisplayAmount = (amount: number, currency?: string, rate?: number) => valuationMode === 'CURRENT'
    ? convertCurrentAmount(amount, currency)
    : convertAmount(amount, currency, rate || globalRate);
  const totalIncome = operatingIncomes.reduce((acc, i) => acc + toDisplayAmount(Number(i.amount || i.baseAmount || 0), i.currency, i.exchangeRate), 0);
  const totalExpense = fExpenses.reduce((acc, e) => acc + toDisplayAmount(Number(e.amount || e.baseAmount || 0), e.currency, e.exchangeRate), 0);

  const tabs = [
    // El shell se autoriza con el padre; la vista concreta se decide con su
    // permiso hijo. Así, un hijo explícitamente permitido no queda oculto
    // porque otro permiso hermano esté desactivado.
    { id: 'resumen', label: 'Resumen', icon: BarChart3, module: 'finanzas', permission: ['FINANCIAL_DASHBOARD'] },
    { id: 'caja-bancos', label: 'Caja y Bancos', icon: Landmark, module: 'finanzas', permission: ['FINANCIAL_BANK', 'FINANCIAL_ACCOUNTS'] },
    { id: 'cuentas-cobrar', label: 'CxC', icon: TrendingUp, module: 'finanzas', permission: ['FINANCIAL_RECEIVABLES', 'FINANCIAL_INCOMES'] },
    { id: 'cuentas-pagar', label: 'CxP', icon: TrendingDown, module: 'finanzas', permission: ['FINANCIAL_PAYABLES', 'FINANCIAL_EXPENSES'] },
    { id: 'prestamos-proveedores', label: 'Préstamos recibidos', icon: Banknote, module: 'finanzas', permission: ['FINANCIAL_SUPPLIER_LOANS'] },
    { id: 'ingresos', label: 'Ingresos', icon: TrendingUp, module: 'finanzas', permission: ['FINANCIAL_INCOMES'] },
    { id: 'gastos', label: 'Gastos', icon: Wallet, module: 'finanzas', permission: ['FINANCIAL_EXPENSES'] },
    { id: 'recurrentes', label: 'Recurrentes', icon: RotateCcw, module: 'finanzas', permission: ['FINANCIAL_EXPENSES_REC'] },
    { id: 'ingresos-recurrentes', label: 'Ingresos recurrentes', icon: TrendingUp, module: 'finanzas', permission: ['FINANCIAL_INCOMES_REC'] },
    { id: 'diario-financiero', label: 'Diario financiero', icon: Calendar, module: 'finanzas', permission: ['FINANCIAL_JOURNAL'] },
    { id: 'libro-mayor-financiero', label: 'Libro mayor financiero', icon: BarChart3, module: 'finanzas', permission: ['FINANCIAL_LEDGER'] },
    { id: 'calendario', label: 'Calendario', icon: CalendarClock, module: 'finanzas', permission: ['FINANCIAL_CALENDAR', 'FINANCIAL_DASHBOARD'] },
    { id: 'analisis', label: 'Análisis de ingresos y gastos', icon: BarChart3, module: 'finanzas', permission: ['FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE'] },
    { id: 'balance-general', label: 'Balance General', icon: Landmark, module: 'finanzas', permission: ['FINANCIAL_BALANCE'] },
    { id: 'perdidas', label: 'Pérdidas', icon: TrendingDown, module: 'finanzas', permission: ['FINANCIAL_LOSSES', 'FINANCIAL_EXPENSES'] },
  ];

  return (
    <div className="finance-module mx-auto min-w-0 w-full max-w-[1700px] space-y-4 overflow-x-hidden p-3 pb-20 sm:p-6 md:px-10 md:pb-20 md:pt-4">

      <CurrencyValuationBanner />

      <h2 className="nh-module-title" data-tour="finance-page-title">{tabs.find((tab) => tab.id === activeTab)?.label || 'Finanzas'}</h2>

      <Tabs value={activeTab} className="w-full" onValueChange={handleTabChange}>
        <ModuleSubnavigation
          items={tabs.filter((tab) => (tab.id === 'prestamos-proveedores' ? hasFinanceModule(user?.enabledModules) : hasAccess(tab.module)) && tab.permission.some((module) => canPerform(module, 'view'))).map((tab) => ({ id: tab.id, label: tab.label, icon: <tab.icon className="size-4" /> }))}
          value={activeTab}
          onValueChange={handleTabChange}
          isSidebarCollapsed={isSidebarCollapsed}
          ariaLabel="Navegación de Finanzas"
          className="mb-2"
        />

        {/* Préstamos recibidos tiene sus propios filtros: los de fecha no lo afectan. */}
        <div hidden={activeTab === 'prestamos-proveedores'} className="w-full min-w-0 overflow-x-auto overscroll-x-contain rounded-xl border border-border/40 bg-card/50 custom-scrollbar">
          <div role="group" aria-label="Filtros globales de Finanzas" className="flex min-w-max items-center gap-1.5 p-1.5">
            <CalendarDays className="mx-1 size-4 shrink-0 text-primary" aria-hidden="true" />
            {PERIOD_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                aria-pressed={activePreset === preset.label}
                onClick={() => applyPreset(preset.label, preset.days)}
                className={cn(
                  'h-8 flex-none rounded-lg px-2.5 text-[10px] font-black uppercase tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                  activePreset === preset.label
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted/50 text-foreground/80 hover:bg-muted',
                )}
              >
                {preset.label}
              </button>
            ))}
            <div className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
            <div className="w-[132px] shrink-0">
              <DateField
                value={dateFrom}
                onChange={(value) => { setDateFrom(value); setActivePreset(''); }}
                maxDate={dateTo || undefined}
                className="h-8 w-full rounded-lg px-2 text-[11px] font-semibold text-foreground"
                placeholder="Desde"
                title="Fecha desde"
                ariaLabel="Fecha desde"
              />
            </div>
            <div className="w-[132px] shrink-0">
              <DateField
                value={dateTo}
                onChange={(value) => { setDateTo(value); setActivePreset(''); }}
                minDate={dateFrom || undefined}
                className="h-8 w-full rounded-lg px-2 text-[11px] font-semibold text-foreground"
                placeholder="Hasta"
                title="Fecha hasta"
                ariaLabel="Fecha hasta"
              />
            </div>
            {(dateFrom || dateTo || activePreset) && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={clearFilters}
                className="size-8 shrink-0 rounded-lg text-muted-foreground"
                title="Limpiar filtros"
                aria-label="Limpiar filtros de Finanzas"
              >
                <X className="size-4" />
              </Button>
            )}
            <BranchScopeFilter
              className="ml-1 w-[184px] shrink-0 [&_[data-slot=select-trigger]]:h-8 [&_[data-slot=select-trigger]]:rounded-lg [&_[data-slot=select-trigger]]:px-2 [&_[data-slot=select-trigger]]:text-[11px]"
              showLabel={false}
            />
          </div>
        </div>

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-4 min-h-[600px] min-w-0">
          {loading ? (
            <div className="flex items-center justify-center h-96">
              <div className="flex flex-col items-center gap-4">
                <div className="relative">
                  <div className="absolute inset-0 bg-gradient-to-r from-primary to-primary/60 blur-xl opacity-50 rounded-full" />
                  <div className="relative size-16 border-4 border-muted border-t-primary rounded-full animate-spin" />
                </div>
                <p className="text-sm font-bold text-muted-foreground tracking-wide">Cargando datos financieros...</p>
              </div>
            </div>
          ) : (
            <>
              <TabsContent value="resumen" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceDashboardView
                    incomes={dashboardIncomeRows}
                    expenses={dashboardExpenseRows}
                    undatedExpenses={dashboardUndatedExpenseRows}
                    recentIncomes={dashboardRecentIncomeRows}
                    recentExpenses={dashboardRecentExpenseRows}
                    recurringForecastRows={dashboardRecurringForecastRows}
                    operationalSummaryAvailable={dashboardSummaryQuery.isSuccess}
                    historicalFilterActive={Boolean(dateFrom || dateTo)}
                    onNavigate={(tab) => handleTabChange(tab)}
                  />
                </motion.div>
              </TabsContent>

              <TabsContent value="caja-bancos" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceCashView />
                </motion.div>
              </TabsContent>

              <TabsContent value="cuentas-cobrar" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceReceivablesView />
                </motion.div>
              </TabsContent>

              <TabsContent value="cuentas-pagar" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinancePayablesView />
                </motion.div>
              </TabsContent>

              <TabsContent value="prestamos-proveedores" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <SupplierLoansView branchId={selectedBranchId} branches={accessibleBranches as any} />
                </motion.div>
              </TabsContent>

              <TabsContent value="ingresos" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceTableView 
                    key={`finance-income-${globalDateRangeKey}`}
                    title="Ingresos"
                    globalDateRange={globalDateRange}
                    onClearGlobalDateRange={clearFilters}
                    data={groupedIncomeRows.map((i: any) => ({
                      ...i,
                      isPayment: !['Manual', 'manual', '', null, undefined].includes(i.source),
                    }))}
                    columns={INCOME_COLUMNS}
                    exportSummary={(rows) => ({
                      label: 'Total',
                      columnIndex: 5,
                      value: formatCurrentAmount(
                        rows.filter(isOperatingIncome).reduce((sum, row) => sum + toDisplayAmount(Number(row.amount ?? row.baseAmount ?? 0), row.currency, row.exchangeRate), 0),
                        displayCurrency,
                      ),
                    })}
                    onUpdate={handleUpdateIncome}
                    onAdd={async () => setFundingOpen(true)}
                    loading={loading}
                    canCreate={canPerform('FINANCIAL_INCOMES', 'create')}
                    canEdit={false}
                    canDelete={false}
                    canExport={canPerform('FINANCIAL_INCOMES', 'export')}
                    detailsRenderer={renderIncomeDetails}
                    auditEntity="FINANCIAL_INCOME"
                    targetItemId={targetFinanceId?.tab === 'ingresos' ? targetFinanceId.id : null}
                    onClearTargetItem={() => setTargetFinanceId(null)}
                  />
                  <FinanceFundingModal
                    open={fundingOpen}
                    onOpenChange={setFundingOpen}
                    exchangeRate={globalRate}
                    accountingEnabled={accountingConnectionEnabled}
                    accountingPolicyLoading={integrationPolicyQuery.isLoading}
                    incomeAccountPending={(integrationPolicyQuery.data as { incomeAccountPending?: boolean } | undefined)?.incomeAccountPending === true}
                    onSaved={async () => {
                      await Promise.all([
                        queryClient.invalidateQueries({ queryKey: ['finance', 'income'] }),
                        queryClient.invalidateQueries({ queryKey: ['finance', 'loan-installments'] }),
                      ]);
                    }}
                  />
                </motion.div>
              </TabsContent>

              <TabsContent value="gastos" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceTableView 
                    key={`finance-expense-${globalDateRangeKey}`}
                    title="Gastos"
                    globalDateRange={globalDateRange}
                    onClearGlobalDateRange={clearFilters}
                    data={fExpenses.map((e: any) => ({
                      ...e,
                      isPayment: !['Manual', 'manual', '', null, undefined].includes(e.source),
                    }))}
                    columns={EXPENSE_COLUMNS}
                    exportSummary={(rows) => ({
                      label: 'Total',
                      columnIndex: 5,
                      value: formatCurrentAmount(
                        rows.reduce((sum, row) => sum + toDisplayAmount(Number(row.amount ?? row.baseAmount ?? 0), row.currency, row.exchangeRate), 0),
                        displayCurrency,
                      ),
                    })}
                    onUpdate={handleUpdateExpense}
                    onAdd={handleAddExpense}
                    onDelete={async (id) => {
                      const item = fExpenses.find((e: any) => e.id === id);
                      if (item && !['Manual', 'manual', '', null, undefined].includes(item.source)) { toast.error('No se puede eliminar un registro generado automáticamente'); return; }
                      await handleDeleteExpense(id);
                    }}
                    loading={loading}
                    canCreate={false}
                    canEdit={false}
                    canDelete={canPerform('FINANCIAL_EXPENSES', 'delete')}
                    canDeleteItem={(item) => !item.isPayment && String(item.status || '').toUpperCase() === 'DRAFT'}
                    deleteActionLabel="Eliminar borrador"
                    canCancel={canPerform('FINANCIAL_EXPENSES', 'cancel')}
                    canCancelItem={(item) => !item.isPayment && ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(String(item.status || '').toUpperCase())}
                    onCancel={handleCancelExpense}
                    canExport={canPerform('FINANCIAL_EXPENSES', 'export')}
                    detailsRenderer={renderExpenseDetails}
                    auditEntity="FINANCIAL_EXPENSE"
                    targetItemId={targetFinanceId?.tab === 'gastos' ? targetFinanceId.id : null}
                    onClearTargetItem={() => setTargetFinanceId(null)}
                  />
                </motion.div>
              </TabsContent>

              <TabsContent value="recurrentes" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-lg font-black uppercase tracking-tight">Movimientos Recurrentes</h3>
                        <p className="text-xs text-muted-foreground">Plantillas de compromisos programados. No afectan totales hasta generar el movimiento real.</p>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-emerald-600 mb-2">Ingresos Recurrentes ({fRecurringIncomes.length})</p>
                        <FinanceTableView 
                          key={`finance-recurring-income-${globalDateRangeKey}`}
                          title=""
                          globalDateRange={globalDateRange}
                          onClearGlobalDateRange={clearFilters}
                          data={fRecurringIncomes}
                          columns={RECURRING_COLUMNS}
                          onUpdate={handleUpdateRecurring}
                          onAdd={() => handleAddRecurring('INCOME')}
                          loading={loading}
                          canCreate={false}
                          canEdit={false}
                          canPause={canPerform('FINANCIAL_INCOMES_REC', 'pause')}
                          canPauseItem={(item) => String(item.status || '').toUpperCase() === 'ACTIVE' && !item.recurringInvoiceId}
                          onPause={(id) => handleRecurringTransition(id, true, 'pause')}
                          canResume={canPerform('FINANCIAL_INCOMES_REC', 'resume')}
                          canResumeItem={(item) => String(item.status || '').toUpperCase() === 'PAUSED' && !item.recurringInvoiceId}
                          onResume={(id) => handleRecurringTransition(id, true, 'resume')}
                          canCancel={canPerform('FINANCIAL_INCOMES_REC', 'cancel')}
                          canCancelItem={(item) => ['ACTIVE', 'PAUSED'].includes(String(item.status || '').toUpperCase()) && !item.recurringInvoiceId}
                          onCancel={(id, reason) => handleRecurringTransition(id, true, 'cancel', reason)}
                          cancelActionLabel="Cancelar programación"
                          cancelDialogTitle="¿Cancelar programación de ingreso?"
                          cancelDialogDescription="Se detendrán las próximas ejecuciones. La programación y los ingresos ya generados se conservarán."
                          cancelConfirmLabel="Cancelar programación"
                          canExport={canPerform('FINANCIAL_INCOMES_REC', 'export')}
                          detailsRenderer={(item) => <div className="text-sm text-muted-foreground">Ingreso recurrente programado: {item.source || item.description || 'Sin descripción'}</div>}
                          auditEntity="RECURRING_FINANCIAL_INCOME"
                        />
                      </div>
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-rose-600 mb-2">Gastos Recurrentes ({fRecurringExpenses.length})</p>
                        <FinanceTableView 
                          key={`finance-recurring-expense-${globalDateRangeKey}`}
                          title=""
                          globalDateRange={globalDateRange}
                          onClearGlobalDateRange={clearFilters}
                          data={fRecurringExpenses}
                          columns={RECURRING_COLUMNS}
                          onUpdate={handleUpdateRecurring}
                          onAdd={() => handleAddRecurring('EXPENSE')}
                          loading={loading}
                          canCreate={false}
                          canEdit={false}
                          canPause={canPerform('FINANCIAL_EXPENSES_REC', 'pause')}
                          canPauseItem={(item) => String(item.status || '').toUpperCase() === 'ACTIVE' && !String(item.source || '').trim().toLowerCase().startsWith('compras')}
                          onPause={(id) => handleRecurringTransition(id, false, 'pause')}
                          canResume={canPerform('FINANCIAL_EXPENSES_REC', 'resume')}
                          canResumeItem={(item) => String(item.status || '').toUpperCase() === 'PAUSED' && !String(item.source || '').trim().toLowerCase().startsWith('compras')}
                          onResume={(id) => handleRecurringTransition(id, false, 'resume')}
                          canCancel={canPerform('FINANCIAL_EXPENSES_REC', 'cancel')}
                          canCancelItem={(item) => ['ACTIVE', 'PAUSED'].includes(String(item.status || '').toUpperCase()) && !String(item.source || '').trim().toLowerCase().startsWith('compras')}
                          onCancel={(id, reason) => handleRecurringTransition(id, false, 'cancel', reason)}
                          cancelActionLabel="Cancelar programación"
                          cancelDialogTitle="¿Cancelar programación de gasto?"
                          cancelDialogDescription="Se detendrán las próximas ejecuciones. La programación y los gastos ya generados se conservarán."
                          cancelConfirmLabel="Cancelar programación"
                          canExport={canPerform('FINANCIAL_EXPENSES_REC', 'export')}
                          detailsRenderer={(item) => <div className="text-sm text-muted-foreground">Gasto recurrente programado: {item.source || item.description || 'Sin descripción'}</div>}
                          auditEntity="RECURRING_FINANCIAL_EXPENSE"
                        />
                      </div>
                    </div>
                  </div>
                </motion.div>
              </TabsContent>

              <TabsContent value="ingresos-recurrentes" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceTableView
                    key={`finance-recurring-income-view-${globalDateRangeKey}`}
                    title="Ingresos recurrentes"
                    globalDateRange={globalDateRange}
                    onClearGlobalDateRange={clearFilters}
                    data={fRecurringIncomes}
                    columns={RECURRING_COLUMNS}
                    onUpdate={handleUpdateRecurring}
                    onAdd={() => handleAddRecurring('INCOME')}
                    loading={loading}
                    canCreate={canPerform('FINANCIAL_INCOMES_REC', 'create')}
                    canEdit={canPerform('FINANCIAL_INCOMES_REC', 'edit')}
                    canPause={canPerform('FINANCIAL_INCOMES_REC', 'pause')}
                    canPauseItem={(item) => String(item.status || '').toUpperCase() === 'ACTIVE' && !item.recurringInvoiceId}
                    onPause={(id) => handleRecurringTransition(id, true, 'pause')}
                    canResume={canPerform('FINANCIAL_INCOMES_REC', 'resume')}
                    canResumeItem={(item) => String(item.status || '').toUpperCase() === 'PAUSED' && !item.recurringInvoiceId}
                    onResume={(id) => handleRecurringTransition(id, true, 'resume')}
                    canCancel={canPerform('FINANCIAL_INCOMES_REC', 'cancel')}
                    canCancelItem={(item) => ['ACTIVE', 'PAUSED'].includes(String(item.status || '').toUpperCase()) && !item.recurringInvoiceId}
                    onCancel={(id, reason) => handleRecurringTransition(id, true, 'cancel', reason)}
                    cancelActionLabel="Cancelar programación"
                    cancelDialogTitle="¿Cancelar programación de ingreso?"
                    cancelDialogDescription="Se detendrán las próximas ejecuciones. La programación y los ingresos ya generados se conservarán."
                    cancelConfirmLabel="Cancelar programación"
                    canExport={canPerform('FINANCIAL_INCOMES_REC', 'export')}
                    detailsRenderer={(item) => <div className="text-sm text-muted-foreground">Ingreso recurrente programado: {item.source || item.description || 'Sin descripción'}</div>}
                    auditEntity="RECURRING_FINANCIAL_INCOME"
                  />
                </motion.div>
              </TabsContent>

              <TabsContent value="diario-financiero" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}><FinancialJournalView kind="journal" /></motion.div>
              </TabsContent>

              <TabsContent value="libro-mayor-financiero" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}><FinancialJournalView kind="ledger" /></motion.div>
              </TabsContent>

              <TabsContent value="calendario" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceCalendarView recurringExpenses={fRecurringExpenses} recurringIncomes={fRecurringIncomes} />
                </motion.div>
              </TabsContent>

              <TabsContent value="analisis" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceBalanceView key={`finance-analysis-${globalDateRangeKey}`} incomes={operatingIncomes} expenses={fExpenses} recurringIncomes={fRecurringIncomes} recurringExpenses={fRecurringExpenses} globalDateRange={globalDateRange} onClearGlobalDateRange={clearFilters} />
                </motion.div>
              </TabsContent>

              <TabsContent value="balance-general" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceGeneralBalanceView incomes={operatingIncomes} expenses={fExpenses} accounts={fAccounts} />
                </motion.div>
              </TabsContent>

              <TabsContent value="perdidas" className="m-0" asChild>
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
                  <FinanceLossesView key={`finance-losses-${globalDateRangeKey}`} globalDateRange={globalDateRange} onClearGlobalDateRange={clearFilters} />
                </motion.div>
              </TabsContent>
            </>
          )}
        </motion.div>
      </Tabs>
    </div>
  );
}
