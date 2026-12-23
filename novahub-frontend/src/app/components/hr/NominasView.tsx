import { Table } from "@/app/components/ui/table";
import React from 'react';
import { EMPLOYEE_STATUS_SUFFIX, sortEmployees } from './employeeOrder';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DollarSign, Calculator, CheckCircle, Building2, ChevronDown, ChevronUp, Trash2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Wallet, Receipt, Send, Pencil, CalendarDays, Settings2, RotateCcw, Landmark, CircleDollarSign, Plus, Check, LayoutList, Rows3, MoreHorizontal, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { Button } from '../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Badge } from '../ui/badge';
import { Input } from '../ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { toast } from '@/app/services/toast';
import { hrService } from '../../services/hr.service';
import { Combobox } from '../ui/Combobox';
import { useCurrency } from '../../contexts/CurrencyContext';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { employeePaymentMethodLabel } from '../../utils/employeePaymentMethod';
import { generateConfiguredReportTemplate, getPdfDesignSettings, pdfDesignPaper } from '../../utils/pdfGenerator';
import { buildDatedDownloadFileName, buildHumanPdfFileName } from '../../utils/exportFileNames';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { StatCard } from './StatCard';
import { HistoricalPayrollDialog } from './HistoricalPayrollDialog';
import { History } from 'lucide-react';
import { formatDateEs } from '../../utils/dateFormat';
import { beginNotificationAction, completeNotificationAction, failNotificationAction } from '../../services/notification-action-coordinator';
import { pdfStatusLabel } from '../../utils/pdfStatus';
import { beginPdfBrowserPreview, showPdfInBrowserPreview } from '../../utils/pdfBrowserPreview';
import { PDF_DOWNLOAD_OPTIONS, type PdfDownloadFormat, type PdfPaperFormat } from '../../utils/pdfDownloadFormats';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { Checkbox } from '../ui/checkbox';
import { useUserViewPreferences } from '../../hooks/useUserViewPreferences';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '../ui/sheet';
import { EmployeeDetailDrawer } from './EmployeeDetailDrawer';

type PayrollFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY' | 'ALL';

const PAYROLL_FREQUENCY_OPTIONS: Array<{ value: PayrollFrequency; label: string }> = [
  { value: 'ALL', label: 'Todas las frecuencias' },
  { value: 'WEEKLY', label: 'Semanal' },
  { value: 'BIWEEKLY', label: 'Quincenal' },
  { value: 'MONTHLY', label: 'Mensual' },
];

const DEFAULT_PAYROLL_KPI_KEYS = ['pendingPayrolls', 'netPayable', 'contributions', 'commissions'];
const PAYROLL_KPI_OPTIONS = [
  { key: 'pendingPayrolls', label: 'Nóminas pendientes', icon: CheckCircle, format: 'count' },
  { key: 'netPayable', label: 'Neto por pagar', icon: Wallet, format: 'money' },
  { key: 'contributions', label: 'Aportes pendientes', icon: Landmark, format: 'money' },
  { key: 'commissions', label: 'Comisiones pendientes', icon: CircleDollarSign, format: 'money' },
  { key: 'employeeInss', label: 'INSS laboral pendiente', icon: Receipt, format: 'money' },
  { key: 'employerInss', label: 'INSS patronal pendiente', icon: Building2, format: 'money' },
  { key: 'ir', label: 'IR pendiente', icon: Receipt, format: 'money' },
  { key: 'inatec', label: 'INATEC pendiente', icon: Landmark, format: 'money' },
  { key: 'deductions', label: 'Deducciones pendientes', icon: DollarSign, format: 'money' },
  { key: 'thirteenthMonth', label: 'Décimo tercer mes pendiente', icon: CalendarDays, format: 'money' },
  { key: 'vacationProvision', label: 'Vacaciones pendientes', icon: CalendarDays, format: 'money' },
  { key: 'indemnity', label: 'Indemnización pendiente', icon: Receipt, format: 'money' },
] as const;

const PAYROLL_REVIEW_CONCEPTS = [
  { key: 'INSS_LABORAL', label: 'INSS laboral', group: 'Deducciones del empleado' },
  { key: 'IR', label: 'IR', group: 'Deducciones del empleado' },
  { key: 'DEDUCTIONS', label: 'Deducciones a terceros', group: 'Deducciones del empleado' },
  { key: 'INSS_PATRONAL', label: 'INSS patronal', group: 'Aportes patronales' },
  { key: 'INATEC', label: 'INATEC', group: 'Aportes patronales' },
  { key: 'THIRTEENTH_MONTH', label: 'Décimo tercer mes', group: 'Provisiones' },
  { key: 'VACATION_PROVISION', label: 'Vacaciones', group: 'Provisiones' },
  { key: 'INDEMNITY', label: 'Indemnización', group: 'Provisiones' },
] as const;

const PAYROLL_CONCEPT_AMOUNT_FIELDS = {
  INSS_LABORAL: ['inssLaboral', 'inssLaboralBase'],
  IR: ['ir', 'irBase'],
  DEDUCTIONS: ['deductions', 'deductionsBase'],
  INSS_PATRONAL: ['inssPatronal', 'inssPatronalBase'],
  INATEC: ['inatec', 'inatecBase'],
  THIRTEENTH_MONTH: ['trecenoMes', 'trecenoMesBase'],
  VACATION_PROVISION: ['vacacionesProv', 'vacacionesProvBase'],
  INDEMNITY: ['indemnizacion', 'indemnizacionBase'],
} as const;

const DEFAULT_PROCESS_CONCEPT_KEYS = PAYROLL_REVIEW_CONCEPTS.map((concept) => concept.key);
const DEFAULT_REVIEW_CONCEPTS = ['INSS_LABORAL', 'IR', 'DEDUCTIONS', 'INSS_PATRONAL', 'INATEC'];

const payrollFrequencyLabel = (frequency?: string) => ({
  WEEKLY: 'Semanal',
  BIWEEKLY: 'Quincenal',
  MONTHLY: 'Mensual',
} as Record<string, string>)[String(frequency || '').toUpperCase()] || 'No especificada';

const payrollEffectiveStatus = (payroll: any) => {
  const paymentStatus = String(payroll?.paymentStatus || 'PENDING').toUpperCase();
  if (paymentStatus === 'PARTIAL') return 'PARTIAL';
  if (payroll?.status === 'PAID' || paymentStatus === 'PAID') return 'PAID';
  if (paymentStatus === 'APPROVED') return 'APPROVED';
  if (paymentStatus === 'REQUESTED') return 'REQUESTED';
  return String(payroll?.status || 'PENDING').toUpperCase();
};

const canEditPayrollConceptSelection = (payroll: any) => Boolean(
  payroll
  && !payroll.hasPaymentRequest
  && ['REVIEW', 'PENDING'].includes(String(payroll.status || '').toUpperCase())
  && String(payroll.paymentStatus || 'PENDING').toUpperCase() === 'PENDING',
);

const isOverdue = (payroll: any) => {
  const status = payrollEffectiveStatus(payroll);
  if (status === 'PAID' || status === 'APPROVED') return false;
  if (!payroll?.periodEnd) return false;
  const end = new Date(payroll.periodEnd);
  return !isNaN(end.getTime()) && end < new Date();
};

const payrollGroupingPeriod = (value: string, grouping: 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY') => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (grouping === 'WEEKLY') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  if (grouping === 'BIWEEKLY') start.setDate(start.getDate() <= 15 ? 1 : 16);
  if (grouping === 'MONTHLY') start.setDate(1);
  const end = new Date(start);
  if (grouping === 'WEEKLY') end.setDate(start.getDate() + 6);
  if (grouping === 'BIWEEKLY') end.setDate(start.getDate() === 1 ? 15 : new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate());
  if (grouping === 'MONTHLY') end.setDate(new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate());
  return { start, end, key: `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}` };
};

const toLocalDateInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const payrollCivilDateKey = (value: string | number | Date | null | undefined) => {
  if (!value) return '';
  const datePart = typeof value === 'string' ? value.match(/^(\d{4}-\d{2}-\d{2})/)?.[1] : undefined;
  if (datePart) return datePart;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : toLocalDateInput(date);
};

export function NominasView({ payrolls, employees, onRefresh, scopeControl }: any) {
  const { displayCurrency, baseCurrency, valuationMode, formatCurrentAmount, formatExplicitAmount, convertAmount, convertCurrentAmount } = useCurrency();
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const payrollKpiPreferences = useUserViewPreferences('hr.payroll.kpis', 'personal');
  const obligationQuery = useQuery({
    queryKey: ['hr', 'payroll-obligation-summary'],
    queryFn: async ({ signal }) => {
      const response: any = await hrService.getPayrollObligationSummary(signal);
      return response?.data ?? response;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    enabled: canPerform('HR_PAYROLL', 'view'),
  });
  const obligationSummary = obligationQuery.data as any;
  const refreshPayrollObligations = () => void queryClient.invalidateQueries({ queryKey: ['hr', 'payroll-obligation-summary'] });
  const savedKpiKeys = Array.isArray(payrollKpiPreferences.preferences.visibleKpiKeys)
    ? payrollKpiPreferences.preferences.visibleKpiKeys.filter((key) => PAYROLL_KPI_OPTIONS.some((option) => option.key === key))
    : DEFAULT_PAYROLL_KPI_KEYS;
  const [filterEmployee, setFilterEmployee] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterFrequency, setFilterFrequency] = useState<PayrollFrequency>('ALL');
  const [filterPeriod, setFilterPeriod] = useState('all');
  const [periodFilterMode, setPeriodFilterMode] = useState<'all' | 'month' | 'range'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'grouped' | 'calendar'>('table');
  const [groupMode, setGroupMode] = useState<'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'>('BIWEEKLY');
  const [calendarMonthOffset, setCalendarMonthOffset] = useState(0);
  const [calendarRange, setCalendarRange] = useState({ from: '', to: '' });
  const [customDateRange, setCustomDateRange] = useState({ from: '', to: '' });
  const [includeCommissions, setIncludeCommissions] = useState(false);
  const [includePerformanceBonuses, setIncludePerformanceBonuses] = useState(false);
  const [includeRecurringBonuses, setIncludeRecurringBonuses] = useState(false);
  const [processDateRange, setProcessDateRange] = useState({ from: '', to: '' });
  const [processConceptKeys, setProcessConceptKeys] = useState<string[]>([...DEFAULT_PROCESS_CONCEPT_KEYS]);
  const [processEmployeeIds, setProcessEmployeeIds] = useState<string[]>([]);
  const [processEmployeeSearch, setProcessEmployeeSearch] = useState('');
  const [processEmployeeAdjustments, setProcessEmployeeAdjustments] = useState<Record<string, { bonuses: string; deductions: string; overtime: string }>>({});
  const [processCommonAdjustments, setProcessCommonAdjustments] = useState({ bonuses: '', deductions: '', overtime: '' });
  const [previewPayrollRows, setPreviewPayrollRows] = useState<any[]>([]);
  const [previewPayrollFailures, setPreviewPayrollFailures] = useState<any[]>([]);
  const [processStep, setProcessStep] = useState<'selection' | 'review'>('selection');
  const [processDialogOpen, setProcessDialogOpen] = useState(false);
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [payrollDetail, setPayrollDetail] = useState<any | null>(null);
  const [employeeDetailId, setEmployeeDetailId] = useState<string | null>(null);
  const [activeKpiKey, setActiveKpiKey] = useState<string | null>(null);
  const payrollPaymentDetailsQuery = useQuery({
    queryKey: ['hr', user?.clientTenantId || user?.tenantId, 'payroll', 'payment-details', payrollDetail?.id],
    queryFn: async ({ signal }) => {
      if (!payrollDetail?.id) return [];
      const response: any = await hrService.getPayrollPaymentDetails(payrollDetail.id, signal);
      const payload = response?.data ?? response;
      return Array.isArray(payload) ? payload : payload?.items ?? [];
    },
    enabled: Boolean(payrollDetail?.id && payrollDetail?.hasPaymentRequest),
    staleTime: 30_000,
  });
  const payrollPaymentRequests = payrollPaymentDetailsQuery.data ?? [];
  const processPeriodCandidatesQuery = useQuery({
    queryKey: ['hr', 'payroll', 'pending-periods', processDateRange.from, processDateRange.to],
    queryFn: async ({ signal }) => {
      const response: any = await hrService.getPendingPayrollPeriods(processDateRange.from, processDateRange.to, signal);
      return response?.data ?? response;
    },
    enabled: processDialogOpen && Boolean(processDateRange.from && processDateRange.to && processDateRange.from <= processDateRange.to) && canPerform('HR_PAYROLL', 'process'),
    staleTime: 15_000,
  });
  const [kpiSettingsOpen, setKpiSettingsOpen] = useState(false);
  const [kpiDraftKeys, setKpiDraftKeys] = useState<string[]>([...DEFAULT_PAYROLL_KPI_KEYS]);
  const [kpiSaving, setKpiSaving] = useState(false);
  const [reviewingPayroll, setReviewingPayroll] = useState<any | null>(null);
  const [reviewConceptKeys, setReviewConceptKeys] = useState<string[]>([...DEFAULT_REVIEW_CONCEPTS]);
  const [reviewIncludeCommissions, setReviewIncludeCommissions] = useState(false);
  const [reviewSaving, setReviewSaving] = useState(false);
  const [openingBalanceOpen, setOpeningBalanceOpen] = useState(false);
  const [openingBalanceSaving, setOpeningBalanceSaving] = useState(false);
  const [openingBalanceForm, setOpeningBalanceForm] = useState({ employeeId: '', frequency: 'MONTHLY', periodStart: '', periodEnd: '', currency: baseCurrency || 'NIO', amounts: {} as Record<string, string> });
  const currentMonthKey = toLocalDateInput(new Date()).slice(0, 7);
  const payrollPeriodOptions = [...new Set([currentMonthKey, ...payrolls.map((payroll: any) => payrollCivilDateKey(payroll.periodEnd || payroll.periodStart).slice(0, 7)).filter(Boolean)])].sort((a, b) => b.localeCompare(a));
  const [historicalOpen, setHistoricalOpen] = useState(false);
  const [processLoading, setProcessLoading] = useState(false);
  const employeeOptions = [
    { label: 'Todos los empleados', value: 'all' },
    // Activos primero y por código de empleado; quien ya no trabaja en la empresa queda al final y marcado.
    ...sortEmployees<any>(employees).map((emp: any) => ({
      label: `${emp.firstName} ${emp.lastName}${EMPLOYEE_STATUS_SUFFIX[String(emp.employmentStatus || '').toUpperCase()] ? ` · ${EMPLOYEE_STATUS_SUFFIX[String(emp.employmentStatus).toUpperCase()]}` : ''}`,
      value: emp.id,
      description: emp.employeeNumber,
    })),
  ];

  const employeeFilteredPayrolls = payrolls.filter((p: any) => {
    const matchesEmployee = filterEmployee === 'all' || p.employeeId === filterEmployee;
    const frequency = String(p.frequency || p.employee?.payFrequency || '').toUpperCase();
    const matchesFrequency = filterFrequency === 'ALL' || frequency === filterFrequency;
    const closingDate = payrollCivilDateKey(p.periodEnd);
    const period = closingDate.slice(0, 7);
    const activePeriodFilterMode = viewMode === 'calendar' ? 'all' : periodFilterMode;
    const matchesPeriod = activePeriodFilterMode !== 'month' || period === filterPeriod;
    const matchesDateRange = activePeriodFilterMode !== 'range'
      || ((!customDateRange.from || closingDate >= customDateRange.from) && (!customDateRange.to || closingDate <= customDateRange.to));
    return matchesEmployee && matchesFrequency && matchesPeriod && matchesDateRange;
  });
  const filteredPayrolls = employeeFilteredPayrolls.filter((p: any) => {
    let matchesStatus = true;
    if (filterStatus === 'OVERDUE') {
      matchesStatus = isOverdue(p);
    } else if (filterStatus === 'PENDING') {
      const eff = payrollEffectiveStatus(p);
      matchesStatus = eff === 'PENDING' || eff === 'REQUESTED' || isOverdue(p);
    } else if (filterStatus !== 'all') {
      matchesStatus = payrollEffectiveStatus(p) === filterStatus;
    }
    return matchesStatus;
  });

  const colFilters = useColumnFilters();
  const payrollEmployeeName = (p: any) => `${p.employee?.firstName || ''} ${p.employee?.lastName || ''}`.trim() || 'Sin empleado';
  const colFilterGetters = {
    employee: (p: any) => payrollEmployeeName(p),
    periodStart: (p: any) => (p.periodStart ? new Date(p.periodStart).getTime() : null),
    gross: (p: any) => Number(p.grossPay ?? p.grossPayBase ?? 0),
    net: (p: any) => Number(p.netPay ?? p.netPayBase ?? 0),
    cost: (p: any) => Number(p.costoTotalEmpresa ?? p.costoTotalEmpresaBase ?? 0),
    status: (p: any) => (isOverdue(p) ? 'OVERDUE' : payrollEffectiveStatus(p)),
  };
  const summaryPayrolls = colFilters.applyTo(employeeFilteredPayrolls, colFilterGetters, ['status']);
  const colFilteredPayrolls = colFilters.applyTo(filteredPayrolls, colFilterGetters);
  const employeeNameOptions = [...new Map(summaryPayrolls.map((p: any) => [payrollEmployeeName(p), payrollEmployeeName(p)])).entries()]
    .map(([, label]) => ({ value: label as string, label: label as string, count: summaryPayrolls.filter((p: any) => payrollEmployeeName(p) === label).length }));
  const statusOptionsForFilter = [
    { value: 'OVERDUE', label: 'Vencida', count: summaryPayrolls.filter((p: any) => isOverdue(p)).length },
    { value: 'REVIEW', label: 'Por revisar', count: summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'REVIEW').length },
    { value: 'PENDING', label: 'Pendiente', count: summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'PENDING' && !isOverdue(p)).length },
    { value: 'REQUESTED', label: 'Solicitud enviada', count: summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'REQUESTED' && !isOverdue(p)).length },
    { value: 'PARTIAL', label: 'Pago parcial', count: summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'PARTIAL').length },
    { value: 'APPROVED', label: 'Aprobada', count: summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'APPROVED').length },
    { value: 'PAID', label: 'Pagado', count: summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'PAID').length },
  ].filter((opt) => opt.count > 0 || opt.value === 'OVERDUE' || opt.value === 'PENDING' || opt.value === 'PAID');

  const payrollBase = (p: any, field: string, baseField: string) => {
    const amount = Number(p[field] ?? p[baseField] ?? 0);
    return valuationMode === 'CURRENT'
      ? convertCurrentAmount(amount, p.currency || p.employee?.currency || 'USD')
      : convertAmount(amount, p.currency || p.employee?.currency || 'USD', p.exchangeRate);
  };
  const payrollDisplay = (p: any, field: string, baseField: string) => formatCurrentAmount(payrollBase(p, field, baseField), displayCurrency);

  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE_OPTIONS = [10, 15, 25, 30, 35, 40, 45, 50];

  const [prevFilters, setPrevFilters] = useState({ filterEmployee, filterStatus, filterFrequency, filterPeriod, periodFilterMode, rangeFrom: customDateRange.from, rangeTo: customDateRange.to, pageSize });
  const [prevFilteredCount, setPrevFilteredCount] = useState(0);
  if (filterEmployee !== prevFilters.filterEmployee || filterStatus !== prevFilters.filterStatus || filterFrequency !== prevFilters.filterFrequency || filterPeriod !== prevFilters.filterPeriod || periodFilterMode !== prevFilters.periodFilterMode || customDateRange.from !== prevFilters.rangeFrom || customDateRange.to !== prevFilters.rangeTo || pageSize !== prevFilters.pageSize) {
    setPrevFilters({ filterEmployee, filterStatus, filterFrequency, filterPeriod, periodFilterMode, rangeFrom: customDateRange.from, rangeTo: customDateRange.to, pageSize });
    setCurrentPage(1);
  }
  if (colFilteredPayrolls.length !== prevFilteredCount) {
    setPrevFilteredCount(colFilteredPayrolls.length);
    setCurrentPage(1);
  }

  const totalPages = Math.ceil(colFilteredPayrolls.length / pageSize);
  const paginatedPayrolls = colFilteredPayrolls.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingBulkDeleteIds, setPendingBulkDeleteIds] = useState<string[] | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [editingPayroll, setEditingPayroll] = useState<any | null>(null);
  const [payrollForm, setPayrollForm] = useState({ periodStart: '', periodEnd: '', notes: '', bonuses: '', overtime: '', deductions: '', conceptsToPay: [] as string[] });
  const [payrollSaveLoading, setPayrollSaveLoading] = useState(false);
  const [payrollRecalculateLoading, setPayrollRecalculateLoading] = useState(false);

  const payrollSelectionScope = JSON.stringify({ filterEmployee, filterStatus, columnFilters: colFilters.state });
  const [previousPayrollSelectionScope, setPreviousPayrollSelectionScope] = useState(payrollSelectionScope);
  const [selectedPayrollIds, setSelectedPayrollIds] = useState<Set<string>>(() => new Set());
  if (previousPayrollSelectionScope !== payrollSelectionScope) {
    setPreviousPayrollSelectionScope(payrollSelectionScope);
    setSelectedPayrollIds(new Set());
  }
  const isBulkDeleteEligible = (payroll: any) => (
    !payroll.hasPaymentRequest
    && !payroll.isHistorical
    && !['PAID', 'PARTIAL'].includes(payrollEffectiveStatus(payroll))
  );
  const eligiblePayrolls = canPerform('HR_PAYROLL', 'delete') ? colFilteredPayrolls.filter(isBulkDeleteEligible) : [];
  const eligiblePayrollIds = eligiblePayrolls.map((payroll: any) => String(payroll.id));
  const selectedEligiblePayrollIds = eligiblePayrollIds.filter((id) => selectedPayrollIds.has(id));
  const allEligiblePayrollsSelected = eligiblePayrollIds.length > 0 && selectedEligiblePayrollIds.length === eligiblePayrollIds.length;
  const someEligiblePayrollsSelected = selectedEligiblePayrollIds.length > 0;
  const togglePayrollSelection = (id: string, checked: boolean | 'indeterminate') => {
    setSelectedPayrollIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const toggleAllEligiblePayrolls = (checked: boolean | 'indeterminate') => {
    setSelectedPayrollIds((current) => {
      const next = new Set(current);
      if (checked) eligiblePayrollIds.forEach((id) => next.add(id));
      else eligiblePayrollIds.forEach((id) => next.delete(id));
      return next;
    });
  };

  const toDateInputValue = (value: unknown) => {
    if (!value) return '';
    const raw = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
    // El fin se guarda a las 23:59 hora local, que en UTC ya es el día siguiente: hay que leerlo en hora local
    // o cada guardado corre la fecha un día.
    const date = new Date(raw);
    return Number.isNaN(date.getTime()) ? '' : toLocalDateInput(date);
  };

  const handleOpenEditPayroll = (payroll: any) => {
    setEditingPayroll(payroll);
    setPayrollForm({
      periodStart: toDateInputValue(payroll.periodStart),
      periodEnd: toDateInputValue(payroll.periodEnd),
      notes: payroll.notes || '',
      bonuses: String(Number(payroll.bonuses || 0)),
      overtime: String(Number(payroll.overtime || 0)),
      deductions: String(Number(payroll.deductions || 0)),
      conceptsToPay: Array.isArray(payroll.conceptsToPay)
        ? payroll.conceptsToPay.filter((key: string) => PAYROLL_REVIEW_CONCEPTS.some((concept) => concept.key === key))
        : [...DEFAULT_REVIEW_CONCEPTS],
    });
  };

  const handleSavePayroll = async () => {
    if (!editingPayroll || !payrollForm.periodStart || !payrollForm.periodEnd) {
      toast.error('Completa las fechas del período');
      return;
    }
    if (payrollForm.periodEnd < payrollForm.periodStart) {
      toast.error('La fecha final debe ser posterior o igual a la inicial');
      return;
    }
    const amounts = {
      bonuses: Number(payrollForm.bonuses || 0),
      overtime: Number(payrollForm.overtime || 0),
      deductions: Number(payrollForm.deductions || 0),
    };
    if (Object.values(amounts).some((value) => !Number.isFinite(value) || value < 0)) {
      toast.error('Bono, horas extra y deducciones deben ser números iguales o mayores a 0');
      return;
    }
    const amountsChanged = (['bonuses', 'overtime', 'deductions'] as const).some((key) => amounts[key] !== Number(editingPayroll[key] || 0));
    const canChangeConcepts = canEditPayrollConceptSelection(editingPayroll);
    const previousConcepts = Array.isArray(editingPayroll.conceptsToPay)
      ? editingPayroll.conceptsToPay.filter((key: string) => PAYROLL_REVIEW_CONCEPTS.some((concept) => concept.key === key))
      : [...DEFAULT_REVIEW_CONCEPTS];
    const nextConcepts = payrollForm.conceptsToPay.filter((key) => PAYROLL_REVIEW_CONCEPTS.some((concept) => concept.key === key));
    const conceptsChanged = canChangeConcepts
      && JSON.stringify([...previousConcepts].sort()) !== JSON.stringify([...nextConcepts].sort());
    const actionToken = beginNotificationAction();
    try {
      setPayrollSaveLoading(true);
      await hrService.updatePayroll(editingPayroll.id, {
        periodStart: new Date(`${payrollForm.periodStart}T00:00:00`).toISOString(),
        periodEnd: new Date(`${payrollForm.periodEnd}T23:59:59.999`).toISOString(),
        notes: payrollForm.notes || null,
        ...(amountsChanged ? amounts : {}),
        ...(conceptsChanged ? { conceptsToPay: nextConcepts } : {}),
      });
      // Al cambiar el bono, las horas extra o las deducciones se recalculan bruto, INSS, IR y neto.
      if (amountsChanged) await hrService.recalculatePayroll(editingPayroll.id);
      toast.success(amountsChanged
        ? conceptsChanged ? 'Nómina recalculada y selección de cargos actualizada' : 'Nómina actualizada y recalculada'
        : conceptsChanged ? 'Selección actualizada; los cargos desmarcados quedan pendientes' : 'Nómina actualizada');
      completeNotificationAction(actionToken);
      setEditingPayroll(null);
      onRefresh();
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'Error al actualizar la nómina';
      toast.error(Array.isArray(message) ? message[0] : message);
      failNotificationAction(actionToken);
    } finally {
      setPayrollSaveLoading(false);
    }
  };

  const handleRecalculatePayroll = async () => {
    if (!editingPayroll) return;
    const actionToken = beginNotificationAction();
    try {
      setPayrollRecalculateLoading(true);
      await hrService.recalculatePayroll(editingPayroll.id);
      toast.success('Nómina recalculada con el salario fijo y las comisiones del período');
      completeNotificationAction(actionToken);
      setEditingPayroll(null);
      onRefresh();
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'No se pudo recalcular la nómina';
      toast.error(Array.isArray(message) ? message[0] : message);
      failNotificationAction(actionToken);
    } finally {
      setPayrollRecalculateLoading(false);
    }
  };

  const handleOpenProcessPayroll = () => {
    if (!canPerform('HR_PAYROLL', 'process')) return;
    setProcessEmployeeIds(filterEmployee === 'all' ? [] : [filterEmployee]);
    setProcessEmployeeSearch('');
    setProcessEmployeeAdjustments({});
    setProcessCommonAdjustments({ bonuses: '', deductions: '', overtime: '' });
    setProcessConceptKeys([...DEFAULT_PROCESS_CONCEPT_KEYS]);
    setIncludeCommissions(false);
    setIncludePerformanceBonuses(false);
    setIncludeRecurringBonuses(false);
    setPreviewPayrollRows([]);
    setProcessStep('selection');
    const today = new Date();
    const defaultFrom = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 30);
    setProcessDateRange(customDateRange.from && customDateRange.to
      ? customDateRange
      : { from: toLocalDateInput(defaultFrom), to: toLocalDateInput(today) });
    setProcessDialogOpen(true);
  };

  const processCandidates = (processPeriodCandidatesQuery.data?.employees || []) as Array<{ id: string; firstName: string; lastName: string; employeeNumber?: string; payFrequency: string; pendingPeriodCount: number }>;
  const processCandidateIds = new Set(processCandidates.map((employee) => employee.id));
  const selectedProcessEmployeeIds = processEmployeeIds.filter((id) => processCandidateIds.has(id));
  const filteredProcessCandidates = processCandidates.filter((employee) => {
    const text = `${employee.firstName || ''} ${employee.lastName || ''} ${employee.employeeNumber || ''}`.toLocaleLowerCase();
    return !processEmployeeSearch || text.includes(processEmployeeSearch.toLocaleLowerCase());
  });
  const processOverrides = selectedProcessEmployeeIds.map((employeeId) => ({
    employeeId,
    bonuses: Number(processEmployeeAdjustments[employeeId]?.bonuses || processCommonAdjustments.bonuses || 0),
    deductions: Number(processEmployeeAdjustments[employeeId]?.deductions || processCommonAdjustments.deductions || 0),
    overtime: Number(processEmployeeAdjustments[employeeId]?.overtime || processCommonAdjustments.overtime || 0),
    includeCommissions,
    includePerformanceBonuses,
    includeRecurringBonuses,
    conceptsToPay: processConceptKeys,
  }));
  const handleProcessPayroll = async () => {
    if (!canPerform('HR_PAYROLL', 'process') || selectedProcessEmployeeIds.length === 0 || processPeriodCandidatesQuery.isLoading) return;
    const enteredAmounts = [...Object.values(processCommonAdjustments), ...Object.values(processEmployeeAdjustments).flatMap((amounts) => Object.values(amounts))].filter((value) => value !== '');
    if (enteredAmounts.some((value) => !Number.isFinite(Number(value)) || Number(value) < 0)) {
      toast.error('Los importes deben ser números iguales o mayores a 0.');
      return;
    }
    setProcessLoading(true);
    try {
      const payload: any = {
        closedPeriodRange: true,
        from: processDateRange.from,
        to: processDateRange.to,
        includeCommissions,
        conceptsToPay: processConceptKeys,
        employeeOverrides: processOverrides,
        employeeIds: selectedProcessEmployeeIds,
      };
      const result: any = await hrService.calculatePayroll(payload);
      setPreviewPayrollRows(Array.isArray(result?.payrolls) ? result.payrolls : []);
      setPreviewPayrollFailures(Array.isArray(result?.failures) ? result.failures : []);
      setProcessStep('review');
    } catch (error: any) {
      const msg = error?.response?.data?.message || error?.message || 'No se pudo calcular la vista previa';
      toast.error(Array.isArray(msg) ? msg[0] : msg);
    } finally {
      setProcessLoading(false);
    }
  };

  const handleConfirmProcessPayroll = async () => {
    if (!canPerform('HR_PAYROLL', 'process')) return;
    setProcessLoading(true);
    const actionToken = beginNotificationAction();
    try {
      const payload: any = {
        closedPeriodRange: true, from: processDateRange.from, to: processDateRange.to,
        includeCommissions, conceptsToPay: processConceptKeys,
        employeeIds: selectedProcessEmployeeIds, employeeOverrides: processOverrides,
      };
      const result: any = await hrService.bulkProcessPayroll(payload);
      const alreadyProcessed = Number(result?.alreadyProcessed || 0);
      const createdCount = Number(result?.count || 0);
      const failedCount = Array.isArray(result?.failures) ? result.failures.length : 0;
      if (createdCount === 0 && alreadyProcessed > 0) {
        toast.info('La nómina ya fue procesada para el período seleccionado.');
      } else if (alreadyProcessed > 0) {
        toast.success(`Nómina procesada: ${createdCount} registros creados. ${alreadyProcessed} ya habían sido procesados.`);
      } else {
        toast.success(`Nóminas generadas: ${createdCount} registros creados${failedCount ? `; ${failedCount} no se pudieron generar` : ''}`);
      }
      completeNotificationAction(actionToken);
      setProcessDialogOpen(false);
      onRefresh();
      refreshPayrollObligations();
    } catch (error: any) {
      const msg = error?.response?.data?.message || error?.message || 'Error al generar las nóminas';
      const message = Array.isArray(msg) ? msg[0] || 'Error al generar las nóminas' : msg;
      if (/ya (fue procesada|existe una nómina)/i.test(message)) {
        toast.info('Una o más nóminas ya existen para el período seleccionado.');
      } else {
        toast.error(message);
      }
      failNotificationAction(actionToken);
    } finally {
      setProcessLoading(false);
    }
  };

  const handleRequestPayment = async (id: string) => {
    if (!canPerform('HR_PAYROLL', 'requestPayment')) return;
    const actionToken = beginNotificationAction();
    try {
      const response: any = await hrService.createPaymentRequest({ requestType: 'PAYROLL', sourceId: id });
      void queryClient.invalidateQueries({ queryKey: ['hr-payment-requests'] });
      toast.success(!response?.sourcePaymentStatus
        ? 'Ya existe una solicitud abierta; revisa la bandeja de pagos.'
        : response.workflow === 'HR_INTERNAL'
          ? 'Solicitud de pago enviada a Recursos Humanos'
          : 'Solicitud de pago enviada a Contabilidad');
      completeNotificationAction(actionToken);
      onRefresh();
      refreshPayrollObligations();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar estado');
      failNotificationAction(actionToken);
    }
  };

  const openPayrollReview = (payroll: any) => {
    const currentConcepts = Array.isArray(payroll.conceptsToPay)
      ? payroll.conceptsToPay.filter((key: string) => PAYROLL_REVIEW_CONCEPTS.some((concept) => concept.key === key))
      : [...DEFAULT_REVIEW_CONCEPTS];
    setReviewConceptKeys(currentConcepts);
    setReviewIncludeCommissions(Number(payroll.commissionsSales || 0) > 0);
    setReviewingPayroll(payroll);
  };

  const handleConfirmPayroll = async () => {
    if (!reviewingPayroll || !canPerform('HR_PAYROLL', 'process')) return;
    const actionToken = beginNotificationAction();
    try {
      setReviewSaving(true);
      await hrService.confirmPayroll(reviewingPayroll.id, {
        conceptsToPay: reviewConceptKeys,
        includeCommissions: reviewIncludeCommissions,
      });
      toast.success('Nómina confirmada y lista para solicitar el pago.');
      completeNotificationAction(actionToken);
      setReviewingPayroll(null);
      onRefresh();
      refreshPayrollObligations();
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'No se pudo confirmar la nómina.';
      toast.error(Array.isArray(message) ? message[0] : message);
      failNotificationAction(actionToken);
    } finally {
      setReviewSaving(false);
    }
  };

  const handleReopenPayroll = async (payroll: any) => {
    if (!canPerform('HR_PAYROLL', 'edit')) return;
    const actionToken = beginNotificationAction();
    try {
      await hrService.reopenPayroll(payroll.id);
      toast.success('La nómina volvió a Por revisar.');
      completeNotificationAction(actionToken);
      onRefresh();
      refreshPayrollObligations();
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'No se pudo reabrir la nómina.';
      toast.error(Array.isArray(message) ? message[0] : message);
      failNotificationAction(actionToken);
    }
  };

  const handleSaveOpeningBalances = async () => {
    if (!canPerform('HR_PAYROLL', 'edit')) return;
    if (!openingBalanceForm.employeeId || !openingBalanceForm.periodStart || !openingBalanceForm.periodEnd) {
      toast.error('Selecciona el empleado y el período de origen.');
      return;
    }
    if (openingBalanceForm.periodEnd < openingBalanceForm.periodStart) {
      toast.error('El fin del período no puede ser anterior al inicio.');
      return;
    }
    const concepts = Object.entries(openingBalanceForm.amounts)
      .map(([conceptKey, value]) => ({ conceptKey, amount: Number(value || 0) }))
      .filter((concept) => concept.amount > 0);
    if (!concepts.length || concepts.some((concept) => !Number.isFinite(concept.amount))) {
      toast.error('Indica al menos un saldo pendiente mayor que cero.');
      return;
    }
    const actionToken = beginNotificationAction();
    try {
      setOpeningBalanceSaving(true);
      await hrService.createPayrollOpeningBalances({
        employeeId: openingBalanceForm.employeeId,
        frequency: openingBalanceForm.frequency,
        periodStart: new Date(`${openingBalanceForm.periodStart}T00:00:00`).toISOString(),
        periodEnd: new Date(`${openingBalanceForm.periodEnd}T23:59:59.999`).toISOString(),
        currency: openingBalanceForm.currency,
        concepts,
      });
      toast.success('Saldos anteriores registrados y confirmados.');
      completeNotificationAction(actionToken);
      setOpeningBalanceOpen(false);
      setOpeningBalanceForm({ employeeId: '', frequency: 'MONTHLY', periodStart: '', periodEnd: '', currency: baseCurrency || 'NIO', amounts: {} });
      void queryClient.invalidateQueries({ queryKey: ['hr', 'payroll-obligation-summary'] });
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'No se pudieron registrar los saldos.';
      toast.error(Array.isArray(message) ? message[0] : message);
      failNotificationAction(actionToken);
    } finally {
      setOpeningBalanceSaving(false);
    }
  };

  const handleDeletePayroll = async (id: string) => {
    const actionToken = beginNotificationAction();
    try {
      setDeleteLoading(true);
      await hrService.deletePayroll(id);
      toast.success('Nómina eliminada exitosamente');
      completeNotificationAction(actionToken);
      onRefresh();
      refreshPayrollObligations();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'Error al eliminar nómina');
      failNotificationAction(actionToken);
    } finally {
      setDeleteLoading(false);
      setPendingDeleteId(null);
    }
  };

  const handleBulkDeletePayroll = async (ids: string[]) => {
    if (!canPerform('HR_PAYROLL', 'delete') || ids.length === 0) return;
    const actionToken = beginNotificationAction();
    try {
      setDeleteLoading(true);
      const result: any = await hrService.bulkDeletePayroll(ids);
      const deletedCount = Number(result?.deletedCount || ids.length);
      setSelectedPayrollIds(new Set());
      setCurrentPage(1);
      toast.success(`${deletedCount} nómina(s) eliminada(s).`);
      completeNotificationAction(actionToken);
      onRefresh();
      refreshPayrollObligations();
    } catch (error: any) {
      const message = error?.response?.data?.message || error?.message || 'Error al eliminar las nóminas seleccionadas';
      toast.error(Array.isArray(message) ? message[0] : message);
      failNotificationAction(actionToken);
      onRefresh();
      refreshPayrollObligations();
    } finally {
      setDeleteLoading(false);
      setPendingBulkDeleteIds(null);
    }
  };

  const handleRequestAllPayments = async () => {
    if (!canPerform('HR_PAYROLL', 'requestPayment')) return;
    const pendingPayrolls = filteredPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'PENDING');
    if (pendingPayrolls.length === 0) {
      toast.info('No hay nóminas pendientes');
      return;
    }
    const actionToken = beginNotificationAction();
    const notificationBatchId = globalThis.crypto.randomUUID();
    try {
      const responses: any[] = await Promise.all(
        pendingPayrolls.map((p: any) => hrService.createPaymentRequest({
          requestType: 'PAYROLL',
          sourceId: p.id,
          notificationBatchId,
        }))
      );
      void queryClient.invalidateQueries({ queryKey: ['hr-payment-requests'] });
      const workflows = new Set(responses.map((response) => response?.workflow));
      const hasExistingRequest = responses.some((response) => !response?.sourcePaymentStatus);
      const destination = workflows.size === 1 && workflows.has('HR_INTERNAL')
        ? 'Recursos Humanos'
        : workflows.size === 1 && workflows.has('ACCOUNTING')
          ? 'Contabilidad'
          : 'el circuito de pagos';
      toast.success(hasExistingRequest
        ? `${pendingPayrolls.length} solicitudes revisadas; algunas ya estaban abiertas. Revisa la bandeja de pagos.`
        : `${pendingPayrolls.length} solicitudes registradas en ${destination}`);
      completeNotificationAction(actionToken);
      onRefresh();
      refreshPayrollObligations();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar estados');
      failNotificationAction(actionToken);
    }
  };

  const loadPayrollExportRows = async () => {
    const response = await hrService.getPayrolls({ page: 1, pageSize: 5000, report: true, export: true });
    const payload: any = (response as any)?.data ?? response;
    const rows: any[] = Array.isArray(payload) ? payload : payload?.items || payload?.rows || payload?.data || [];
    return rows.filter((payroll) => {
      const employeeMatch = filterEmployee === 'all' || payroll.employeeId === filterEmployee;
      let statusMatch = true;
      if (filterStatus === 'OVERDUE') {
        statusMatch = isOverdue(payroll);
      } else if (filterStatus === 'PENDING') {
        const eff = payrollEffectiveStatus(payroll);
        statusMatch = eff === 'PENDING' || eff === 'REQUESTED' || isOverdue(payroll);
      } else if (filterStatus !== 'all') {
        statusMatch = payrollEffectiveStatus(payroll) === filterStatus;
      }
      return employeeMatch && statusMatch;
    });
  };

  const payrollExportRows = (rows: any[]) => rows.map((payroll: any) => ({
    Empleado: payrollEmployeeName(payroll),
    Periodo: `${new Date(payroll.periodStart).toLocaleDateString()} - ${new Date(payroll.periodEnd).toLocaleDateString()}`,
    Periodicidad: payrollFrequencyLabel(payroll.frequency || payroll.employee?.payFrequency),
    'Salario bruto': payrollDisplay(payroll, 'grossPay', 'grossPayBase'),
    'Neto a pagar': payrollDisplay(payroll, 'netPay', 'netPayBase'),
    'Costo empresa': payrollDisplay(payroll, 'costoTotalEmpresa', 'costoTotalEmpresaBase'),
    Estado: isOverdue(payroll) ? 'Vencida' : pdfStatusLabel(payroll.status),
  }));

  const handleExportPDF = async (paperFormat: PdfDownloadFormat = 'letter') => {
    if (!canPerform('HR_PAYROLL', 'export')) return;
    try {
      const exportRows = await loadPayrollExportRows();
      const configured = await generateConfiguredReportTemplate({ targetKey: 'recursos-humanos.payrolls', title: 'Reporte de nóminas', tenantName: user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || null, rows: exportRows, columns: [{ header: 'Empleado', value: row => payrollEmployeeName(row) }, { header: 'Periodo', value: row => `${new Date(row.periodStart).toLocaleDateString()} - ${new Date(row.periodEnd).toLocaleDateString()}` }, { header: 'Periodicidad', value: row => payrollFrequencyLabel(row.frequency || row.employee?.payFrequency) }, { header: 'Salario bruto', value: row => payrollDisplay(row, 'grossPay', 'grossPayBase'), align: 'right' }, { header: 'Neto a pagar', value: row => payrollDisplay(row, 'netPay', 'netPayBase'), align: 'right' }, { header: 'Costo empresa', value: row => payrollDisplay(row, 'costoTotalEmpresa', 'costoTotalEmpresaBase'), align: 'right' }, { header: 'Estado', value: row => (isOverdue(row) ? 'Vencida' : pdfStatusLabel(row.status)) }], format: paperFormat, fileName: buildDatedDownloadFileName(['reporte_nominas'], 'pdf') });
      if (configured) { toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.'); return; }
      const pdfSettings = await getPdfDesignSettings('recursos-humanos.payrolls');
      const fallbackPaperFormat: PdfPaperFormat | undefined = paperFormat === 'configured' || paperFormat === 'novahub-format' ? undefined : paperFormat;
      const doc = new jsPDF(pdfDesignPaper(pdfSettings, 'recursos-humanos.payrolls', fallbackPaperFormat)) as any;
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = pageWidth * 0.05;
      doc.text("Reporte de Nominas", margin, 15);
      doc.setFontSize(10);
      doc.text(`Generado: ${new Date().toLocaleDateString()}`, margin, 22);

      const tableData = exportRows.map((p: any) => {
        return [
          `${p.employee?.firstName} ${p.employee?.lastName}`,
          `${new Date(p.periodStart).toLocaleDateString()} - ${new Date(p.periodEnd).toLocaleDateString()}`,
          payrollFrequencyLabel(p.frequency || p.employee?.payFrequency),
          payrollDisplay(p, 'grossPay', 'grossPayBase'),
          payrollDisplay(p, 'netPay', 'netPayBase'),
          payrollDisplay(p, 'costoTotalEmpresa', 'costoTotalEmpresaBase'),
          isOverdue(p) ? 'Vencida' : pdfStatusLabel(p.status)
        ];
      });

      doc.autoTable({
        startY: 28,
        tableWidth: pageWidth - margin * 2,
        margin: { left: margin, right: margin, bottom: 18 },
        head: [['Empleado', 'Periodo', 'Periodicidad', 'Bruto', 'Neto a Pagar', 'Costo Empresa', 'Estado']],
        body: tableData,
        styles: { cellPadding: 2, overflow: 'linebreak', valign: 'middle' },
        headStyles: { valign: 'middle' },
      });

      showPdfInBrowserPreview(doc.output('blob'), buildHumanPdfFileName(`Reporte de nóminas ${new Date().toISOString().slice(0, 10)}`));
      toast.success('Reporte PDF listo para previsualizar');
    } catch (error) {
      toast.apiFailure(error, 'No se pudo generar el reporte PDF de nóminas. Intenta de nuevo y comparte el aviso si continúa.');
    }
  };

  const handleExportExcel = async () => {
    if (!canPerform('HR_PAYROLL', 'export')) return;
    try {
      const rows = await loadPayrollExportRows();
      createReportWorkbook({
        fileName: buildDatedDownloadFileName(['reporte_nominas'], 'xlsx'),
        sheets: [{ name: 'Nóminas', rows: payrollExportRows(rows) }],
        filters: {
          Empleado: filterEmployee === 'all' ? 'Todos' : employeeOptions.find((option) => option.value === filterEmployee)?.label || filterEmployee,
          Estado: filterStatus === 'all' ? 'Todos' : filterStatus === 'OVERDUE' ? 'Vencida' : filterStatus,
        },
      });
      toast.success('Reporte Excel descargado');
    } catch (error) {
      toast.apiFailure(error, 'No se pudo generar el reporte Excel de nóminas. Intenta de nuevo y comparte el aviso si continúa.');
    }
  };

  const pendingPayrollsCount = summaryPayrolls.filter((p: any) => {
    const eff = payrollEffectiveStatus(p);
    return eff === 'REVIEW' || eff === 'PENDING' || eff === 'REQUESTED' || isOverdue(p);
  }).length;
  const pendingToRequestCount = summaryPayrolls.filter((p: any) => payrollEffectiveStatus(p) === 'PENDING').length;
  const payrollMetrics = obligationSummary?.metrics || {};
  const openKpiSettings = () => {
    setKpiDraftKeys([...savedKpiKeys]);
    setKpiSettingsOpen(true);
  };
  const saveKpiSettings = async () => {
    if (kpiDraftKeys.length === 0) {
      toast.error('Selecciona al menos un indicador.');
      return;
    }
    setKpiSaving(true);
    const saved = await payrollKpiPreferences.save({ visibleKpiKeys: kpiDraftKeys });
    setKpiSaving(false);
    if (!saved) {
      toast.error('No se pudieron guardar tus indicadores.');
      return;
    }
    toast.success('Indicadores guardados para tu usuario.');
    setKpiSettingsOpen(false);
  };
  const displayedKpiOptions = PAYROLL_KPI_OPTIONS.filter((option) => savedKpiKeys.includes(option.key));
  const groupedPayrollRows = colFilteredPayrolls.reduce((groups: Record<string, { title: string; payrolls: any[] }>, payroll: any) => {
    const period = payrollGroupingPeriod(payroll.periodEnd || payroll.periodStart, groupMode);
    if (!period) return groups;
    if (!groups[period.key]) groups[period.key] = { title: `${formatDateEs(period.start)} – ${formatDateEs(period.end)}`, payrolls: [] };
    groups[period.key].payrolls.push(payroll);
    return groups;
  }, {});
  const today = new Date();
  const calendarMonthStart = new Date(today.getFullYear(), today.getMonth() + calendarMonthOffset, 1);
  const calendarGridStart = new Date(calendarMonthStart);
  calendarGridStart.setDate(calendarGridStart.getDate() - ((calendarGridStart.getDay() + 6) % 7));
  const calendarDays = Array.from({ length: 42 }, (_, index) => new Date(calendarGridStart.getFullYear(), calendarGridStart.getMonth(), calendarGridStart.getDate() + index));
  const calendarMonthEnd = new Date(calendarMonthStart.getFullYear(), calendarMonthStart.getMonth() + 1, 0);
  const calendarRangeStart = calendarRange.from || toLocalDateInput(calendarMonthStart);
  const calendarRangeEnd = calendarRange.to || calendarRange.from || toLocalDateInput(calendarMonthEnd);
  const calendarPayrollsInRange = colFilteredPayrolls.filter((payroll: any) => {
    const closingDate = payrollCivilDateKey(payroll.periodEnd);
    return closingDate && closingDate >= calendarRangeStart && closingDate <= calendarRangeEnd;
  });
  const calendarRelatedPayrolls = calendarPayrollsInRange.flatMap((payroll: any) => {
    const closingDate = payrollCivilDateKey(payroll.periodEnd);
    const frequency = String(payroll.frequency || payroll.employee?.payFrequency || '').toUpperCase();
    if (!closingDate) return [];
    const previousCycle = colFilteredPayrolls
      .filter((candidate: any) => candidate.employeeId === payroll.employeeId
        && String(candidate.frequency || candidate.employee?.payFrequency || '').toUpperCase() === frequency
        && payrollCivilDateKey(candidate.periodEnd) < closingDate)
      .sort((a: any, b: any) => payrollCivilDateKey(b.periodEnd).localeCompare(payrollCivilDateKey(a.periodEnd)))[0];
    return previousCycle ? [previousCycle] : [];
  });
  const calendarDetailsRows = Array.from(new Map([...calendarPayrollsInRange, ...calendarRelatedPayrolls].map((payroll: any) => [String(payroll.id), payroll])).values())
    .sort((a: any, b: any) => payrollCivilDateKey(b.periodEnd).localeCompare(payrollCivilDateKey(a.periodEnd)));
  const handleCalendarDaySelect = (day: Date) => {
    const selectedDay = toLocalDateInput(day);
    setCalendarRange((current) => {
      if (!current.from || current.to) return { from: selectedDay, to: '' };
      return selectedDay >= current.from
        ? { from: current.from, to: selectedDay }
        : { from: selectedDay, to: current.from };
    });
    const now = new Date();
    setCalendarMonthOffset((day.getFullYear() - now.getFullYear()) * 12 + day.getMonth() - now.getMonth());
  };
  const kpiModalOption = PAYROLL_KPI_OPTIONS.find((option) => option.key === activeKpiKey);
  const kpiModalPayrolls = summaryPayrolls.filter((payroll: any) => {
    const status = payrollEffectiveStatus(payroll);
    if (activeKpiKey === 'pendingPayrolls') return ['REVIEW', 'PENDING', 'REQUESTED', 'PARTIAL'].includes(status) || isOverdue(payroll);
    if (activeKpiKey === 'netPayable') return !['PAID'].includes(status);
    if (activeKpiKey === 'commissions') return Number(payroll.commissionsSales || 0) > 0 && status !== 'PAID';
    if (activeKpiKey === 'contributions') return Number(payroll.inssPatronal || 0) + Number(payroll.inatec || 0) > 0 && status !== 'PAID';
    const fieldByKpi: Record<string, string> = { contributions: 'inssPatronal', employeeInss: 'inssLaboral', employerInss: 'inssPatronal', ir: 'ir', inatec: 'inatec', deductions: 'deductions', thirteenthMonth: 'trecenoMes', vacationProvision: 'vacacionesProv', indemnity: 'indemnizacion' };
    const field = fieldByKpi[String(activeKpiKey)];
    return field ? Number(payroll[field] || 0) > 0 && status !== 'PAID' : false;
  });
  const kpiModalAmount = (payroll: any) => {
    if (activeKpiKey === 'contributions') {
      const amount = payrollBase(payroll, 'inssPatronal', 'inssPatronalBase') + payrollBase(payroll, 'inatec', 'inatecBase');
      return formatExplicitAmount(amount, displayCurrency);
    }
    const amountField = activeKpiKey === 'netPayable' ? 'netPay' : activeKpiKey === 'commissions' ? 'commissionsSales' : ({ employeeInss: 'inssLaboral', employerInss: 'inssPatronal', ir: 'ir', inatec: 'inatec', deductions: 'deductions', thirteenthMonth: 'trecenoMes', vacationProvision: 'vacacionesProv', indemnity: 'indemnizacion' } as Record<string, string>)[String(activeKpiKey)] || 'netPay';
    return payrollDisplay(payroll, amountField, `${amountField}Base`);
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-3 overflow-x-hidden">
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {displayedKpiOptions.map((option) => {
          const Icon = option.icon;
          const metricValue = option.key === 'pendingPayrolls'
            ? Number(payrollMetrics.pendingPayrolls ?? pendingPayrollsCount)
            : Number(payrollMetrics[option.key] || 0);
          return (
            <StatCard
              key={option.key}
              label={option.label}
              value={option.format === 'count' ? metricValue.toLocaleString('es-NI') : formatExplicitAmount(metricValue, obligationSummary?.baseCurrency || baseCurrency)}
              icon={Icon}
              tone={option.key === 'pendingPayrolls' ? 'amber' : option.key === 'commissions' ? 'blue' : 'primary'}
              sub={option.format === 'money' ? `Moneda base: ${obligationSummary?.baseCurrency || baseCurrency}` : 'Por revisar o por pagar'}
              onClick={() => setActiveKpiKey(option.key)}
            />
          );
        })}
      </div>

      {/* Toolbar */}
      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/60 bg-muted/10 px-3 py-2 2xl:flex-row 2xl:items-center">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="shrink-0">{scopeControl}</div>
          <div className="w-full min-w-0 sm:w-[190px] sm:shrink-0">
            <Combobox
              options={employeeOptions}
              value={filterEmployee}
              onChange={setFilterEmployee}
              placeholder="Buscar empleado..."
              emptyMessage="No se encontró el empleado"
              data-tour="nominas-employee-filter"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-9 w-[118px] max-w-full shrink-0 rounded-md border border-input bg-background px-3 text-xs font-medium"
          >
            <option value="all">Todos</option>
            <option value="OVERDUE">Vencida</option>
            <option value="REVIEW">Por revisar</option>
            <option value="PENDING">Pendiente</option>
            <option value="PARTIAL">Pago parcial</option>
            <option value="APPROVED">Aprobada</option>
            <option value="PAID">Pagado</option>
          </select>
          <select value={filterFrequency} onChange={(event) => setFilterFrequency(event.target.value as PayrollFrequency)} className="h-9 w-[112px] max-w-full shrink-0 rounded-md border border-input bg-background px-3 text-xs font-medium">
            {PAYROLL_FREQUENCY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          {viewMode !== 'calendar' && <>
            <Select value={periodFilterMode} onValueChange={(value) => {
              const mode = value as typeof periodFilterMode;
              setPeriodFilterMode(mode);
              if (mode === 'all') {
                setFilterPeriod('all');
                setCustomDateRange({ from: '', to: '' });
              } else if (mode === 'month' && (filterPeriod === 'all' || !payrollPeriodOptions.includes(filterPeriod))) {
                setFilterPeriod(currentMonthKey);
              }
            }}>
              <SelectTrigger aria-label="Filtrar por fecha" className="h-9 w-[138px] shrink-0 text-xs font-medium">
                <SelectValue placeholder="Filtrar fecha" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="month">Por mes</SelectItem>
                <SelectItem value="range">Rango de fechas</SelectItem>
              </SelectContent>
            </Select>
            {periodFilterMode === 'month' && <Select value={filterPeriod} onValueChange={setFilterPeriod}>
              <SelectTrigger aria-label="Seleccionar mes" className="h-9 w-full text-xs font-medium sm:w-[160px] sm:shrink-0">
                <SelectValue placeholder="Seleccionar mes" />
              </SelectTrigger>
              <SelectContent className="max-h-72 overflow-y-auto">
                {payrollPeriodOptions.map((period) => <SelectItem key={period} value={period}>{new Date(`${period}-01T12:00:00`).toLocaleDateString('es-NI', { month: 'long', year: 'numeric' })}</SelectItem>)}
              </SelectContent>
            </Select>}
            {periodFilterMode === 'range' && <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1 rounded-lg border border-border bg-background p-1 sm:flex-nowrap sm:shrink-0">
              <Input aria-label="Fecha inicial del rango de nóminas" type="date" value={customDateRange.from} onChange={(event) => setCustomDateRange((current) => ({ ...current, from: event.target.value }))} className="h-7 w-[126px] shrink-0 border-0 px-2 text-xs" />
              <span className="text-muted-foreground">–</span>
              <Input aria-label="Fecha final del rango de nóminas" type="date" value={customDateRange.to} onChange={(event) => setCustomDateRange((current) => ({ ...current, to: event.target.value }))} className="h-7 w-[126px] shrink-0 border-0 px-2 text-xs" />
              {(customDateRange.from || customDateRange.to) && <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-xs" aria-label="Limpiar rango de fechas" onClick={() => setCustomDateRange({ from: '', to: '' })}>Limpiar</Button>}
            </div>}
          </>}
        </div>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:justify-end 2xl:w-auto 2xl:shrink-0 2xl:flex-nowrap" data-tour="hr-payroll-actions">
          {canPerform('HR_PAYROLL', 'delete') && eligiblePayrollIds.length > 0 && (
            <label className="flex min-h-9 max-w-full items-center gap-2 rounded-lg border border-border px-3 text-xs font-medium md:hidden">
              <Checkbox
                checked={allEligiblePayrollsSelected ? true : someEligiblePayrollsSelected ? 'indeterminate' : false}
                aria-label="Seleccionar todas las nóminas elegibles"
                onCheckedChange={toggleAllEligiblePayrolls}
              />
              Seleccionar todas las elegibles ({eligiblePayrollIds.length})
            </label>
          )}
          {canPerform('HR_PAYROLL', 'delete') && selectedEligiblePayrollIds.length > 0 && (
            <Button
              size="sm"
              variant="destructive"
              className="max-w-full"
              disabled={deleteLoading}
              onClick={() => setPendingBulkDeleteIds(selectedEligiblePayrollIds)}
            >
              <Trash2 className="mr-2 size-4 shrink-0" />
              Eliminar seleccionadas ({selectedEligiblePayrollIds.length})
            </Button>
          )}
          {pendingToRequestCount > 0 && canPerform('HR_PAYROLL', 'requestPayment') && (
            <Button size="sm" onClick={handleRequestAllPayments} className="bg-primary hover:bg-primary/90 !text-primary-foreground">
              <Send className="size-4 mr-2" />
              Solicitar pagos ({pendingToRequestCount})
            </Button>
          )}
          {(canPerform('HR_PAYROLL', 'view') || canPerform('HR_PAYROLL', 'process') || canPerform('HR_PAYROLL', 'edit') || canPerform('HR_PAYROLL', 'export')) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="outline" className="shrink-0"><MoreHorizontal className="mr-2 size-4" />Más acciones</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-[min(80vh,34rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl p-1.5">
                {canPerform('HR_PAYROLL', 'view') && <DropdownMenuItem onSelect={openKpiSettings}><Settings2 className="mr-2 size-4" />Configurar indicadores</DropdownMenuItem>}
                {canPerform('HR_PAYROLL', 'export') && <DropdownMenuSub>
                  <DropdownMenuSubTrigger><Download className="mr-2 size-4 text-primary" />Exportar</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-h-[min(80vh,34rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl p-1.5">
                    <DropdownMenuLabel className="px-2 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">PDF · tamaño de página</DropdownMenuLabel>
                    {PDF_DOWNLOAD_OPTIONS.filter((option) => option.group === 'standard').map((option) => <DropdownMenuItem key={option.value} onSelect={() => { beginPdfBrowserPreview(`Reporte PDF · ${option.name}`); void handleExportPDF(option.value); }} className="gap-2">
                      <FileText className="size-4 text-primary" /><span className="min-w-0 flex-1">{option.name}</span><span className="shrink-0 text-xs text-muted-foreground">{option.dimensions}</span>
                    </DropdownMenuItem>)}
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel className="px-2 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">Rollo / Voucher</DropdownMenuLabel>
                    {PDF_DOWNLOAD_OPTIONS.filter((option) => option.group === 'roll').map((option) => <DropdownMenuItem key={option.value} onSelect={() => { beginPdfBrowserPreview(`Reporte PDF · ${option.name}`); void handleExportPDF(option.value); }} className="gap-2">
                      <FileText className="size-4 text-primary" /><span className="min-w-0 flex-1">{option.name}</span><span className="shrink-0 text-xs text-muted-foreground">{option.dimensions}</span>
                    </DropdownMenuItem>)}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => void handleExportExcel()} className="gap-2"><FileSpreadsheet className="size-4 text-primary" />Exportar Excel</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>}
                {(canPerform('HR_PAYROLL', 'process') || canPerform('HR_PAYROLL', 'edit')) && <DropdownMenuSeparator />}
                {canPerform('HR_PAYROLL', 'process') && <DropdownMenuItem onSelect={() => setHistoricalOpen(true)}><History className="mr-2 size-4" />Cargar nóminas pagadas</DropdownMenuItem>}
                {canPerform('HR_PAYROLL', 'edit') && <DropdownMenuItem onSelect={() => setOpeningBalanceOpen(true)}><Plus className="mr-2 size-4" />Saldos anteriores</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {canPerform('HR_PAYROLL', 'process') && (
            <Button size="sm" onClick={handleOpenProcessPayroll} data-toolbar-role="primary" className="bg-primary hover:bg-primary/90 !text-primary-foreground" data-tour="nominas-process">
              <Calculator className="size-4 mr-2" />
              Generar nóminas
            </Button>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border/60 bg-card px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Forma de ver las nóminas">
          <Button type="button" size="sm" variant={viewMode === 'table' ? 'default' : 'ghost'} aria-pressed={viewMode === 'table'} onClick={() => setViewMode('table')}><LayoutList className="mr-2 size-4" />Tabla</Button>
          <Button type="button" size="sm" variant={viewMode === 'grouped' ? 'default' : 'ghost'} aria-pressed={viewMode === 'grouped'} onClick={() => setViewMode('grouped')}><Rows3 className="mr-2 size-4" />Por períodos</Button>
          <Button type="button" size="sm" variant={viewMode === 'calendar' ? 'default' : 'ghost'} aria-pressed={viewMode === 'calendar'} onClick={() => setViewMode('calendar')}><CalendarDays className="mr-2 size-4" />Calendario</Button>
        </div>
        {viewMode === 'grouped' && <label className="flex items-center gap-2 text-xs text-muted-foreground">Agrupar por cierre
          <select value={groupMode} onChange={(event) => setGroupMode(event.target.value as typeof groupMode)} className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium text-foreground">
            <option value="WEEKLY">Semana</option><option value="BIWEEKLY">Quincena</option><option value="MONTHLY">Mes</option>
          </select>
        </label>}
      </div>

      {/* Payroll Table */}
      <div data-tour="hr-payroll-data" className={`${viewMode === 'table' ? '' : 'hidden'} flex min-w-0 max-w-full flex-col overflow-hidden rounded-lg border`}>
        <div className="overflow-x-auto hidden md:block">
          <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[1100px]">
            <thead className="bg-muted/50">
              <tr>
                {canPerform('HR_PAYROLL', 'delete') && <th className="w-12 px-3 py-3 text-center"><Checkbox checked={allEligiblePayrollsSelected ? true : someEligiblePayrollsSelected ? 'indeterminate' : false} disabled={eligiblePayrollIds.length === 0 || deleteLoading} aria-label="Seleccionar todas las nóminas elegibles" onCheckedChange={toggleAllEligiblePayrolls} /></th>}
                <th className="px-4 py-3 text-left text-xs font-semibold"><span className="inline-flex items-center gap-1">Empleado<ColumnFilterMenu label="Empleado" options={employeeNameOptions} selected={colFilters.state.employee?.values || []} onSelect={(values) => colFilters.setValues('employee', values)} sort={colFilters.state.employee?.sort || null} onSort={(sort) => colFilters.setSort('employee', sort)} /></span></th>
                <th className="px-4 py-3 text-left text-xs font-semibold"><span className="inline-flex items-center gap-1">Período<ColumnFilterMenu label="Período" sort={colFilters.state.periodStart?.sort || null} onSort={(sort) => colFilters.setSort('periodStart', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguos' }]} /></span></th>
                <th className="px-4 py-3 text-left text-xs font-semibold">Periodicidad</th>
                <th className="px-4 py-3 text-right text-xs font-semibold"><span className="inline-flex items-center gap-1 justify-end">Salario Bruto<ColumnFilterMenu label="Salario Bruto" sort={colFilters.state.gross?.sort || null} onSort={(sort) => colFilters.setSort('gross', sort)} /></span></th>
                <th className="px-4 py-3 text-right text-xs font-semibold"><span className="inline-flex items-center gap-1 justify-end">Neto a Pagar<ColumnFilterMenu label="Neto a Pagar" sort={colFilters.state.net?.sort || null} onSort={(sort) => colFilters.setSort('net', sort)} /></span></th>
                <th className="px-4 py-3 text-right text-xs font-semibold"><span className="inline-flex items-center gap-1 justify-end">Costo Total Empresa<ColumnFilterMenu label="Costo Total Empresa" sort={colFilters.state.cost?.sort || null} onSort={(sort) => colFilters.setSort('cost', sort)} /></span></th>
                <th className="px-4 py-3 text-left text-xs font-semibold"><span className="inline-flex items-center gap-1">Estado<ColumnFilterMenu label="Estado" options={statusOptionsForFilter} selected={colFilters.state.status?.values || []} onSelect={(values) => colFilters.setValues('status', values)} sort={colFilters.state.status?.sort || null} onSort={(sort) => colFilters.setSort('status', sort)} /></span></th>
                <th className="px-4 py-3 text-right text-xs font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {paginatedPayrolls.map((payroll: any) => {
                const effectiveStatus = payrollEffectiveStatus(payroll);
                const employeePaymentAccount = payroll.employee?.primaryPaymentAccount;
                return (
                  <React.Fragment key={payroll.id}>
                  <tr className="cursor-pointer hover:bg-muted/50" onClick={() => setExpandedRow(expandedRow === payroll.id ? null : payroll.id)}>
                    {canPerform('HR_PAYROLL', 'delete') && <td className="px-3 py-3 text-center" onClick={(event) => event.stopPropagation()}><Checkbox checked={selectedPayrollIds.has(String(payroll.id))} disabled={!isBulkDeleteEligible(payroll) || deleteLoading} title={payroll.hasPaymentRequest ? 'Tiene una solicitud de pago generada' : payroll.isHistorical ? 'Es una nómina histórica' : undefined} aria-label={`Seleccionar nómina de ${payrollEmployeeName(payroll)}`} onCheckedChange={(checked) => togglePayrollSelection(String(payroll.id), checked)} /></td>}
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="size-8 rounded-full bg-gradient-to-br from-primary/60 to-primary flex items-center justify-center text-primary-foreground text-xs font-bold">
                          {payroll.employee?.firstName?.[0]}{payroll.employee?.lastName?.[0]}
                        </div>
                        <div>
                          <button type="button" onClick={(event) => { event.stopPropagation(); setPayrollDetail(payroll); }} className="break-words text-left text-sm font-medium text-primary underline-offset-2 hover:underline">
                            {payroll.employee?.firstName} {payroll.employee?.lastName}
                          </button>
                          <p className="text-xs text-muted-foreground">
                            {payroll.employee?.employeeNumber}
                          </p>
                          <p className="max-w-56 break-words text-[10px] text-muted-foreground">{employeePaymentMethodLabel(payroll.employee?.preferredPaymentMethod)}{employeePaymentAccount ? ` · ${employeePaymentAccount.bankName} · ${employeePaymentAccount.accountNumber} · ${employeePaymentAccount.currency}` : payroll.employee?.preferredPaymentMethod === 'TRANSFER' ? ' · Falta cuenta destino' : ''}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {formatDateEs(payroll.periodStart)} - {formatDateEs(payroll.periodEnd)}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      <span className="inline-flex rounded-lg border border-primary/20 bg-primary/10 px-2 py-1 text-[10px] font-black uppercase tracking-wide text-primary">
                        {payrollFrequencyLabel(payroll.frequency || payroll.employee?.payFrequency)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-semibold">
                      {payrollDisplay(payroll, 'grossPay', 'grossPayBase')}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold text-primary">
                      {payrollDisplay(payroll, 'netPay', 'netPayBase')}
                    </td>
                    <td className="px-4 py-3 text-right text-sm font-bold text-warning dark:text-warning">
                      {payrollDisplay(payroll, 'costoTotalEmpresa', 'costoTotalEmpresaBase')}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs px-2 py-1 rounded-lg font-bold ${
                        effectiveStatus === 'PAID' ? 'bg-success/10 text-success dark:bg-success/30 dark:text-success' :
                        effectiveStatus === 'PARTIAL' ? 'bg-orange-500/10 text-orange-600 dark:bg-orange-500/20 dark:text-orange-500' :
                        effectiveStatus === 'APPROVED' ? 'bg-info/10 text-info dark:bg-info/30 dark:text-info' :
                        effectiveStatus === 'REVIEW' ? 'bg-sky-500/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' :
                        isOverdue(payroll) ? 'bg-destructive/10 text-destructive dark:bg-destructive/30 dark:text-destructive border border-destructive/20 shadow-sm shadow-destructive/20' :
                        effectiveStatus === 'PENDING' || effectiveStatus === 'REQUESTED' ? 'bg-warning/10 text-warning dark:bg-warning/30 dark:text-warning' :
                        'bg-muted text-muted-foreground dark:bg-muted dark:text-muted-foreground'
                      }`}>
                        {effectiveStatus === 'PAID' ? 'Pagado' : effectiveStatus === 'PARTIAL' ? 'Pago parcial' : effectiveStatus === 'APPROVED' ? 'Aprobada' : effectiveStatus === 'REVIEW' ? 'Por revisar' : isOverdue(payroll) ? 'Vencida' : effectiveStatus === 'REQUESTED' ? 'Solicitada' : effectiveStatus === 'PENDING' ? 'Vigente' : pdfStatusLabel(effectiveStatus)}
                      </span>
                      {payroll.isHistorical && <p className="mt-1 text-[10px] text-muted-foreground">Histórica{payroll.paymentReference ? ` · ${payroll.paymentReference}` : ''}</p>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
                        {effectiveStatus !== 'PAID' && (
                          <>
                            {effectiveStatus === 'REVIEW' && canPerform('HR_PAYROLL', 'process') && (
                              <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); openPayrollReview(payroll); }} className="h-7 px-3 text-xs font-semibold text-primary hover:bg-primary/10">
                                <Check className="mr-1 size-3.5" /> Revisar
                              </Button>
                            )}
                            {effectiveStatus === 'PENDING' && canPerform('HR_PAYROLL', 'requestPayment') && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => { e.stopPropagation(); handleRequestPayment(payroll.id); }}
                                className="h-7 px-3 text-xs text-primary hover:text-primary hover:bg-primary/10 font-semibold"
                              >
                                <Send className="size-3.5 mr-1" />
                                Solicitar pago
                              </Button>
                            )}
                            {effectiveStatus === 'REQUESTED' && <span className="px-2 text-[10px] font-black uppercase text-warning">Solicitud enviada</span>}
                            {effectiveStatus === 'PENDING' && !payroll.hasPaymentRequest && canPerform('HR_PAYROLL', 'edit') && (
                              <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); void handleReopenPayroll(payroll); }} className="h-7 px-2 text-xs font-semibold text-muted-foreground" title="Volver a Por revisar" aria-label="Volver a Por revisar">
                                <RotateCcw className="size-3.5" />
                              </Button>
                            )}
                            {effectiveStatus === 'APPROVED' && <span className="px-2 text-[10px] font-black uppercase text-info">Aprobada en Contabilidad</span>}
                            {effectiveStatus === 'PARTIAL' && <span className="px-2 text-[10px] font-black uppercase text-orange-600">Pago parcial · saldo en Contabilidad</span>}
                            {canPerform('HR_PAYROLL', 'edit') && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => { e.stopPropagation(); handleOpenEditPayroll(payroll); }}
                                className="h-7 px-3 text-xs text-primary hover:text-primary hover:bg-primary/10 font-semibold"
                                title="Editar nómina"
                              >
                                <Pencil className="size-3.5 mr-1" />
                                Editar
                              </Button>
                            )}
                            {effectiveStatus !== 'PARTIAL' && !payroll.hasPaymentRequest && !payroll.isHistorical && canPerform('HR_PAYROLL', 'delete') && (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={(e) => { e.stopPropagation(); setPendingDeleteId(payroll.id); }}
                                className="h-7 px-3 text-xs text-destructive hover:text-destructive-foreground hover:bg-destructive/10 font-semibold"
                              >
                                <Trash2 className="size-3.5 mr-1" />
                                Eliminar
                              </Button>
                            )}
                          </>
                        )}
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={(e) => { e.stopPropagation(); setExpandedRow(expandedRow === payroll.id ? null : payroll.id); }}>
                          {expandedRow === payroll.id ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                  {/* Expanded row with desglose */}
                  {expandedRow === payroll.id && (
                    <tr className="bg-muted/30">
                      <td colSpan={canPerform('HR_PAYROLL', 'delete') ? 9 : 8} className="px-4 py-4">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                          <div className="space-y-2">
                            <p className="font-black uppercase tracking-widest text-destructive text-[10px]">Deducciones Empleado</p>
                            <div className="space-y-1">
                              <div className="flex justify-between"><span className="text-muted-foreground">INSS Laboral ({payroll.snapshotInssLaboralPct || '—'}%)</span><span className="font-bold">-{payrollDisplay(payroll, 'inssLaboral', 'inssLaboralBase')}</span></div>
                              <div className="flex justify-between"><span className="text-muted-foreground">IR ({payroll.snapshotIrPct || '—'}%)</span><span className="font-bold">-{payrollDisplay(payroll, 'ir', 'irBase')}</span></div>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <p className="font-black uppercase tracking-widest text-warning text-[10px]">Aportes Patronales</p>
                            <div className="space-y-1">
                              <div className="flex justify-between"><span className="text-muted-foreground">INSS Patronal ({payroll.snapshotInssPatronalPct || '—'}%)</span><span className="font-bold">+{payrollDisplay(payroll, 'inssPatronal', 'inssPatronalBase')}</span></div>
                              <div className="flex justify-between"><span className="text-muted-foreground">INATEC ({payroll.snapshotInatecPct || '—'}%)</span><span className="font-bold">+{payrollDisplay(payroll, 'inatec', 'inatecBase')}</span></div>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <p className="font-black uppercase tracking-widest text-info text-[10px]">Provisiones</p>
                            <div className="space-y-1">
                              <div className="flex justify-between"><span className="text-muted-foreground">Treceavo Mes ({payroll.snapshotTrecenoMesPct || '—'}%)</span><span className="font-bold">+{payrollDisplay(payroll, 'trecenoMes', 'trecenoMesBase')}</span></div>
                              <div className="flex justify-between"><span className="text-muted-foreground">Vacaciones ({payroll.snapshotVacacionesPct || '—'}%)</span><span className="font-bold">+{payrollDisplay(payroll, 'vacacionesProv', 'vacacionesProvBase')}</span></div>
                              <div className="flex justify-between"><span className="text-muted-foreground">Indemnización ({payroll.snapshotIndemnizacionPct || '—'}%)</span><span className="font-bold">+{payrollDisplay(payroll, 'indemnizacion', 'indemnizacionBase')}</span></div>
                            </div>
                          </div>
                          <div className="space-y-2">
                            <p className="font-black uppercase tracking-widest text-muted-foreground text-[10px]">Desglose</p>
                            <div className="space-y-1">
                              <div className="flex justify-between"><span className="text-muted-foreground">Bonos</span><span className="font-bold text-success">+{payrollDisplay(payroll, 'bonuses', 'bonusesBase')}</span></div>
                              <div className="flex justify-between"><span className="text-muted-foreground">H. Extra</span><span className="font-bold text-info">+{payrollDisplay(payroll, 'overtime', 'overtimeBase')}</span></div>
                              {Number(payroll.commissionsSales || 0) > 0 && (
                                <div className="flex justify-between"><span className="text-muted-foreground">Comisiones por Ventas</span><span className="font-bold text-success">+{payrollDisplay(payroll, 'commissionsSales', 'commissionsSalesBase')}</span></div>
                              )}
                              <div className="flex justify-between"><span className="text-muted-foreground">Otras Deducc.</span><span className="font-bold text-destructive">-{payrollDisplay(payroll, 'deductions', 'deductionsBase')}</span></div>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </Table>
        </div>

        {/* Mobile View */}
        <div className="block md:hidden space-y-4 p-4 bg-muted/10">
          {paginatedPayrolls.map((payroll: any) => {
            const effectiveStatus = payrollEffectiveStatus(payroll);
            const employeePaymentAccount = payroll.employee?.primaryPaymentAccount;
            return (
              <div key={payroll.id} className="relative min-w-0 max-w-full overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-card to-background p-4 shadow-sm sm:p-5">
                <div className="mb-4 flex min-w-0 items-center justify-between gap-2 border-b border-primary/10 pb-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {canPerform('HR_PAYROLL', 'delete') && <Checkbox checked={selectedPayrollIds.has(String(payroll.id))} disabled={!isBulkDeleteEligible(payroll) || deleteLoading} title={payroll.hasPaymentRequest ? 'Tiene una solicitud de pago generada' : payroll.isHistorical ? 'Es una nómina histórica' : undefined} aria-label={`Seleccionar nómina de ${payrollEmployeeName(payroll)}`} onCheckedChange={(checked) => togglePayrollSelection(String(payroll.id), checked)} />}
                    <div className="size-10 rounded-full bg-gradient-to-br from-primary/60 to-primary flex items-center justify-center text-primary-foreground text-sm font-bold">
                      {payroll.employee?.firstName?.[0]}{payroll.employee?.lastName?.[0]}
                    </div>
                    <div className="min-w-0">
                      <button type="button" onClick={() => setPayrollDetail(payroll)} className="break-words text-left text-sm font-bold tracking-tight text-primary underline-offset-2 hover:underline">{payroll.employee?.firstName} {payroll.employee?.lastName}</button>
                      <p className="text-[10px] text-muted-foreground uppercase">{payroll.employee?.employeeNumber}</p>
                      <p className="mt-0.5 max-w-full break-words text-[10px] text-muted-foreground">{employeePaymentMethodLabel(payroll.employee?.preferredPaymentMethod)}{employeePaymentAccount ? ` · ${employeePaymentAccount.bankName} · ${employeePaymentAccount.accountNumber} · ${employeePaymentAccount.currency}` : payroll.employee?.preferredPaymentMethod === 'TRANSFER' ? ' · Falta cuenta destino' : ''}</p>
                    </div>
                  </div>
                  <span className={`text-[10px] px-2 py-1 rounded-lg font-bold shadow-sm ${
                    effectiveStatus === 'PAID' ? 'bg-success/10 text-success dark:bg-success/30 dark:text-success' :
                    effectiveStatus === 'PARTIAL' ? 'bg-orange-500/10 text-orange-600 dark:bg-orange-500/20' :
                    effectiveStatus === 'APPROVED' ? 'bg-info/10 text-info dark:bg-info/30' :
                    effectiveStatus === 'REVIEW' ? 'bg-sky-500/10 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300' :
                    isOverdue(payroll) ? 'bg-destructive/10 text-destructive dark:bg-destructive/30 border border-destructive/20 shadow-destructive/20' :
                    effectiveStatus === 'PENDING' || effectiveStatus === 'REQUESTED' ? 'bg-warning/10 text-warning dark:bg-warning/30 dark:text-warning' :
                    'bg-muted text-muted-foreground dark:bg-muted'
                  }`}>
                    {effectiveStatus === 'PAID' ? 'PAGADO' : effectiveStatus === 'PARTIAL' ? 'PAGO PARCIAL' : effectiveStatus === 'APPROVED' ? 'APROBADA' : effectiveStatus === 'REVIEW' ? 'POR REVISAR' : isOverdue(payroll) ? 'VENCIDA' : effectiveStatus === 'REQUESTED' ? 'SOLICITADA' : effectiveStatus === 'PENDING' ? 'PENDIENTE' : pdfStatusLabel(effectiveStatus).toUpperCase()}
                  </span>
                </div>

                <div className="space-y-3 mb-4">
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-muted-foreground font-medium uppercase text-[10px] tracking-widest">Período</span>
                    <span className="font-semibold text-right">{formatDateEs(payroll.periodStart)} - {formatDateEs(payroll.periodEnd)}</span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-muted-foreground font-medium uppercase text-[10px] tracking-widest">Periodicidad</span>
                    <span className="font-semibold text-right text-primary">{payrollFrequencyLabel(payroll.frequency || payroll.employee?.payFrequency)}</span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-muted-foreground font-medium uppercase text-[10px] tracking-widest">Salario Bruto</span>
                    <span className="font-semibold text-right">{payrollDisplay(payroll, 'grossPay', 'grossPayBase')}</span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-primary/10 bg-primary/5 p-2 text-xs">
                    <span className="text-primary font-black uppercase text-[10px] tracking-widest">Neto a Pagar</span>
                    <span className="font-black text-primary text-sm text-right">{payrollDisplay(payroll, 'netPay', 'netPayBase')}</span>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    <span className="text-muted-foreground font-medium uppercase text-[10px] tracking-widest">Costo Total</span>
                    <span className="font-bold text-warning dark:text-warning text-right">{payrollDisplay(payroll, 'costoTotalEmpresa', 'costoTotalEmpresaBase')}</span>
                  </div>
                </div>

                <div className="flex min-w-0 flex-wrap items-center gap-2 border-t border-border/50 pt-3">
                  <Button size="sm" variant="outline" className="min-w-[calc(50%-0.25rem)] flex-1 rounded-xl text-[11px] h-8" onClick={() => setExpandedRow(expandedRow === payroll.id ? null : payroll.id)}>
                    {expandedRow === payroll.id ? <><ChevronUp className="size-3 mr-1"/>Desglose</> : <><ChevronDown className="size-3 mr-1"/>Desglose</>}
                  </Button>
                  {effectiveStatus !== 'PAID' && (
                    <>
                      {effectiveStatus === 'PENDING' && canPerform('HR_PAYROLL', 'requestPayment') && (
                        <Button size="sm" onClick={() => handleRequestPayment(payroll.id)} className="flex-1 bg-primary hover:bg-primary/90 text-primary-foreground rounded-xl text-[11px] h-8">
                          <Send className="size-3 mr-1" /> Solicitar pago
                        </Button>
                      )}
                      {effectiveStatus === 'REVIEW' && canPerform('HR_PAYROLL', 'process') && (
                        <Button size="sm" onClick={() => openPayrollReview(payroll)} className="min-w-[calc(50%-0.25rem)] flex-1 rounded-xl bg-primary text-[11px] text-primary-foreground hover:bg-primary/90 h-8">
                          <Check className="mr-1 size-3" /> Revisar
                        </Button>
                      )}
                      {effectiveStatus === 'PENDING' && !payroll.hasPaymentRequest && canPerform('HR_PAYROLL', 'edit') && (
                        <Button size="sm" variant="outline" onClick={() => void handleReopenPayroll(payroll)} className="h-8 rounded-xl px-3 text-muted-foreground" title="Volver a Por revisar" aria-label="Volver a Por revisar">
                          <RotateCcw className="size-3.5" />
                        </Button>
                      )}
                      {effectiveStatus === 'REQUESTED' && <span className="flex flex-1 items-center justify-center text-[10px] font-black uppercase text-warning">Solicitud enviada</span>}
                      {effectiveStatus === 'APPROVED' && <span className="flex flex-1 items-center justify-center text-[10px] font-black uppercase text-info">Aprobada en Contabilidad</span>}
                      {effectiveStatus === 'PARTIAL' && <span className="flex flex-1 items-center justify-center text-[10px] font-black uppercase text-orange-600">Pago parcial</span>}
                      {canPerform('HR_PAYROLL', 'edit') && (
                        <Button size="sm" variant="outline" onClick={() => handleOpenEditPayroll(payroll)} className="px-3 text-primary border-primary/30 hover:bg-primary/10 rounded-xl h-8" title="Editar nómina">
                          <Pencil className="size-3.5" />
                        </Button>
                      )}
                      {effectiveStatus !== 'PARTIAL' && !payroll.hasPaymentRequest && !payroll.isHistorical && canPerform('HR_PAYROLL', 'delete') && (
                        <Button size="sm" variant="outline" onClick={() => setPendingDeleteId(payroll.id)} className="px-3 text-destructive border-destructive hover:bg-destructive hover:border-destructive rounded-xl h-8">
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </>
                  )}
                </div>
                
                {expandedRow === payroll.id && (
                  <div className="mt-4 pt-4 border-t border-border/50 grid gap-x-4 gap-y-3 grid-cols-2 text-[10px]">
                    <div className="space-y-1.5">
                      <p className="font-black uppercase tracking-widest text-destructive text-[9px]">Deducciones</p>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">INSS L.</span><span className="font-bold text-destructive text-right">-{payrollDisplay(payroll, 'inssLaboral', 'inssLaboralBase')}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">IR</span><span className="font-bold text-destructive text-right">-{payrollDisplay(payroll, 'ir', 'irBase')}</span></div>
                      {Number(payroll.deductions || 0) > 0 && <div className="flex justify-between"><span className="text-muted-foreground mr-1">Otras</span><span className="font-bold text-destructive text-right">-{payrollDisplay(payroll, 'deductions', 'deductionsBase')}</span></div>}
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-black uppercase tracking-widest text-success text-[9px]">Ingresos</p>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">Bonos</span><span className="font-bold text-success text-right">+{payrollDisplay(payroll, 'bonuses', 'bonusesBase')}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">H. Extra</span><span className="font-bold text-success text-right">+{payrollDisplay(payroll, 'overtime', 'overtimeBase')}</span></div>
                      {Number(payroll.commissionsSales || 0) > 0 && (
                        <div className="flex justify-between"><span className="text-muted-foreground mr-1">Cmsns.</span><span className="font-bold text-success text-right">+{payrollDisplay(payroll, 'commissionsSales', 'commissionsSalesBase')}</span></div>
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-black uppercase tracking-widest text-warning text-[9px]">Aportes</p>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">INSS P.</span><span className="font-bold text-right">+{payrollDisplay(payroll, 'inssPatronal', 'inssPatronalBase')}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">INATEC</span><span className="font-bold text-right">+{payrollDisplay(payroll, 'inatec', 'inatecBase')}</span></div>
                    </div>
                    <div className="space-y-1.5">
                      <p className="font-black uppercase tracking-widest text-info text-[9px]">Provisiones</p>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">Vacac.</span><span className="font-bold text-info text-right">+{payrollDisplay(payroll, 'vacacionesProv', 'vacacionesProvBase')}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">Treaceavo</span><span className="font-bold text-info text-right">+{payrollDisplay(payroll, 'trecenoMes', 'trecenoMesBase')}</span></div>
                      <div className="flex justify-between"><span className="text-muted-foreground mr-1">Indem.</span><span className="font-bold text-info text-right">+{payrollDisplay(payroll, 'indemnizacion', 'indemnizacionBase')}</span></div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {viewMode === 'grouped' && (
        <div className="space-y-3">
          {Object.entries(groupedPayrollRows).sort(([a], [b]) => b.localeCompare(a)).map(([, group]) => (
            <section key={group.title} className="h-fit min-w-0 overflow-hidden rounded-xl border border-border/60 bg-card">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 bg-muted/20 px-4 py-3">
                <div><h3 className="text-sm font-bold">Período de cierre · {group.title}</h3><p className="text-xs text-muted-foreground">{group.payrolls.length} nóminas</p></div>
                <span className="text-sm font-bold">{formatExplicitAmount(group.payrolls.reduce((sum, payroll) => sum + payrollBase(payroll, 'netPay', 'netPayBase'), 0), displayCurrency)}</span>
              </header>
              <div className="grid min-w-0 grid-cols-1 items-start gap-3 p-3 sm:grid-cols-2 xl:grid-cols-3">
                {group.payrolls.map((payroll) => {
                  const status = payrollEffectiveStatus(payroll);
                  return <article key={payroll.id} className="h-fit min-w-0 self-start rounded-xl border border-border/60 bg-background/70 p-3 transition-colors hover:border-primary/30">
                    <button type="button" onClick={() => setPayrollDetail(payroll)} aria-label={`Ver detalle del pago de ${payrollEmployeeName(payroll)}, ${formatDateEs(payroll.periodStart)} a ${formatDateEs(payroll.periodEnd)}`} className="block w-full min-w-0 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                      <span className="flex min-w-0 items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block break-words text-sm font-bold">{payrollEmployeeName(payroll)}</span>
                          <span className="mt-0.5 block text-[11px] text-muted-foreground">{payroll.employee?.employeeNumber || 'Sin código'}</span>
                        </span>
                        <Badge variant="outline" className="max-w-[45%] shrink-0">{pdfStatusLabel(status)}</Badge>
                      </span>
                      <span className="mt-3 grid min-w-0 grid-cols-2 gap-2 border-t border-border/50 pt-3">
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Período</span>
                          <span className="mt-1 block break-words text-xs font-medium">{formatDateEs(payroll.periodStart)} – {formatDateEs(payroll.periodEnd)}</span>
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Frecuencia</span>
                          <span className="mt-1 block break-words text-xs font-medium">{payrollFrequencyLabel(payroll.frequency || payroll.employee?.payFrequency)}</span>
                        </span>
                      </span>
                      <span className="mt-3 flex min-w-0 flex-wrap items-end justify-between gap-2 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-primary">Neto de nómina</span>
                        <span className="text-right text-sm font-black tabular-nums text-primary">{payrollDisplay(payroll, 'netPay', 'netPayBase')}</span>
                      </span>
                      <span className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-primary"><Receipt className="size-3.5" />Ver detalle del pago</span>
                    </button>
                    <div className="mt-3 flex min-w-0 flex-wrap items-center gap-1.5 border-t border-border/50 pt-3">
                      {status === 'REVIEW' && canPerform('HR_PAYROLL', 'process') && <Button type="button" size="sm" onClick={() => openPayrollReview(payroll)}>Revisar</Button>}
                      {status === 'PENDING' && canPerform('HR_PAYROLL', 'requestPayment') && <Button type="button" size="sm" onClick={() => handleRequestPayment(payroll.id)}>Solicitar pago</Button>}
                      {status === 'PENDING' && !payroll.hasPaymentRequest && canPerform('HR_PAYROLL', 'edit') && <Button type="button" size="icon" variant="outline" aria-label="Reabrir nómina" onClick={() => void handleReopenPayroll(payroll)}><RotateCcw className="size-3.5" /></Button>}
                      {status !== 'PAID' && canPerform('HR_PAYROLL', 'edit') && <Button type="button" size="icon" variant="outline" aria-label="Editar nómina" onClick={() => handleOpenEditPayroll(payroll)}><Pencil className="size-3.5" /></Button>}
                      {isBulkDeleteEligible(payroll) && canPerform('HR_PAYROLL', 'delete') && <Button type="button" size="icon" variant="outline" aria-label="Eliminar nómina" onClick={() => setPendingDeleteId(payroll.id)}><Trash2 className="size-3.5" /></Button>}
                    </div>
                  </article>;
                })}
              </div>
            </section>
          ))}
          {colFilteredPayrolls.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">No hay nóminas para este rango.</p>}
        </div>
      )}

      {viewMode === 'calendar' && (
        <section className="overflow-hidden rounded-xl border border-border/60 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-3 py-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <Button type="button" size="icon" variant="outline" aria-label="Mes anterior" onClick={() => { setCalendarRange({ from: '', to: '' }); setCalendarMonthOffset((offset) => offset - 1); }}><ChevronLeft className="size-4" /></Button>
              <div className="min-w-0">
                <h3 className="text-sm font-bold capitalize">{calendarMonthStart.toLocaleDateString('es-NI', { month: 'long', year: 'numeric' })}</h3>
                <p className="text-xs text-muted-foreground">Marca una fecha inicial y otra final; los cierres aparecen en su día.</p>
              </div>
              <Button type="button" size="icon" variant="outline" aria-label="Mes siguiente" onClick={() => { setCalendarRange({ from: '', to: '' }); setCalendarMonthOffset((offset) => offset + 1); }}><ChevronRight className="size-4" /></Button>
            </div>
            {calendarRange.from && <Button type="button" size="sm" variant="ghost" onClick={() => setCalendarRange({ from: '', to: '' })}>Limpiar rango</Button>}
          </header>
          <div className="grid min-w-0 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.55fr)]">
            <div className="min-w-0 border-b border-border/50 xl:border-b-0 xl:border-r">
              <div className="grid grid-cols-7 border-b border-border/50 bg-muted/20 text-center text-[10px] font-semibold uppercase text-muted-foreground">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((day) => <div key={day} className="py-2">{day}</div>)}</div>
              <div className="grid grid-cols-7">
                {calendarDays.map((day) => {
                  const dayKey = toLocalDateInput(day);
                  const closingRows = calendarDetailsRows.filter((payroll: any) => payrollCivilDateKey(payroll.periodEnd) === dayKey);
                  const inSelectedRange = Boolean(calendarRange.from && dayKey >= calendarRange.from && dayKey <= (calendarRange.to || calendarRange.from));
                  const isRangeEdge = dayKey === calendarRange.from || Boolean(calendarRange.to && dayKey === calendarRange.to);
                  const rangeAction = calendarRange.from && !calendarRange.to ? 'fecha final' : 'fecha inicial';
                  const monthIsCurrent = day.getMonth() === calendarMonthStart.getMonth();
                  return <button
                    key={dayKey}
                    type="button"
                    aria-pressed={inSelectedRange}
                    aria-label={`${formatDateEs(dayKey)}${closingRows.length ? `, ${closingRows.length} nóminas relacionadas cierran este día` : ''}. Seleccionar como ${rangeAction} del rango.`}
                    onClick={() => handleCalendarDaySelect(day)}
                    className={`group flex min-h-[52px] min-w-0 flex-col items-center justify-start border-b border-r border-border/40 px-1 py-1.5 text-xs transition-colors hover:bg-primary/10 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${monthIsCurrent ? '' : 'text-muted-foreground/50'} ${inSelectedRange ? 'bg-primary/10' : ''}`}
                  >
                    <span className={`grid size-7 place-items-center rounded-full ${isRangeEdge ? 'bg-primary font-bold text-primary-foreground' : 'font-semibold group-hover:bg-primary/10'}`}>{day.getDate()}</span>
                    <span className="mt-0.5 flex h-2 items-center justify-center">
                      {closingRows.length > 0 && <span className="size-1.5 rounded-full bg-primary" />}
                      {closingRows.length > 1 && <span className="ml-1 text-[9px] leading-none">{closingRows.length}</span>}
                    </span>
                  </button>;
                })}
              </div>
            </div>
            <aside className="min-w-0 p-3 sm:p-4">
              <header className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold">Ciclos de nómina ({calendarDetailsRows.length})</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">Cierres del rango y el ciclo anterior relacionado por empleado.</p>
                </div>
                <Badge variant="outline" className="max-w-full shrink-0">{calendarRange.from
                  ? `${formatDateEs(calendarRange.from)}${calendarRange.to ? ` – ${formatDateEs(calendarRange.to)}` : ' · elige fecha final'}`
                  : `${formatDateEs(calendarRangeStart)} – ${formatDateEs(calendarRangeEnd)}`}</Badge>
              </header>
              {calendarRange.from && !calendarRange.to && <p className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">Seleccionaste el inicio. Haz clic en otra fecha para completar el rango.</p>}
              <div className="mt-3 space-y-2">
                {calendarDetailsRows.map((payroll: any) => (
                  <button
                    key={payroll.id}
                    type="button"
                    onClick={() => setPayrollDetail(payroll)}
                    aria-label={`Ver desglose de nómina de ${payrollEmployeeName(payroll)}, ${formatDateEs(payroll.periodStart)} a ${formatDateEs(payroll.periodEnd)}`}
                    className="grid min-w-0 w-full grid-cols-1 items-center gap-2 rounded-xl border border-border/60 bg-card p-3 text-left transition-colors hover:border-primary/30 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto_auto]"
                  >
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">{payrollEmployeeName(payroll)}</p>
                      <p className="text-[10px] text-muted-foreground">{payroll.employee?.employeeNumber || 'Sin código'}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium">{formatDateEs(payroll.periodStart)} – {formatDateEs(payroll.periodEnd)}</p>
                      <p className="text-[10px] text-muted-foreground">{payrollFrequencyLabel(payroll.frequency || payroll.employee?.payFrequency)}</p>
                    </div>
                    <div className="flex min-w-0 items-center justify-between gap-2 sm:block sm:text-right">
                      <span className="text-[10px] text-muted-foreground sm:hidden">Neto a pagar</span>
                      <span className="text-sm font-bold">{payrollDisplay(payroll, 'netPay', 'netPayBase')}</span>
                      <Badge variant="outline" className="mt-1 hidden max-w-full sm:inline-flex">{pdfStatusLabel(payrollEffectiveStatus(payroll))}</Badge>
                    </div>
                    <ChevronRight className="hidden size-4 text-muted-foreground sm:block" />
                    <div className="sm:hidden"><Badge variant="outline">{pdfStatusLabel(payrollEffectiveStatus(payroll))}</Badge></div>
                  </button>
                ))}
                {calendarDetailsRows.length === 0 && <div className="rounded-xl border border-dashed border-border/70 px-4 py-8 text-center text-sm text-muted-foreground">No hay nóminas con fecha de cierre en este rango.</div>}
              </div>
            </aside>
          </div>
        </section>
      )}

      {/* Pagination Controls */}
      {viewMode === 'table' && filteredPayrolls.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-border/20">
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground font-medium">
            <div className="flex items-center gap-2">
              <span>Mostrar</span>
              <select value={pageSize} onChange={e => setPageSize(Number(e.target.value))} className="h-8 rounded-lg border bg-background px-2 font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none transition-all cursor-pointer">
                {PAGE_SIZE_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
              </select>
              <span>por página</span>
            </div>
            <div className="h-4 w-px bg-border/40 hidden sm:block" />
            <p className="bg-primary/5 px-3 py-1 rounded-full border border-primary/10">
              Mostrando <span className="text-foreground font-black">{colFilteredPayrolls.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} - {Math.min(currentPage * pageSize, colFilteredPayrolls.length)}</span> de <span className="text-primary font-black">{colFilteredPayrolls.length}</span> registros totales
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" aria-label="Primera página" onClick={() => setCurrentPage(1)} disabled={currentPage === 1} className="p-2 rounded-lg border hover:bg-muted disabled:opacity-30 transition-all"><ChevronsLeft className="size-4" /></button>
            <button type="button" aria-label="Página anterior" onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))} disabled={currentPage === 1} className="p-2 rounded-lg border hover:bg-muted disabled:opacity-30 transition-all"><ChevronLeft className="size-4" /></button>
            <div className="flex items-center px-4 h-9 rounded-lg border bg-muted/30 font-black text-xs">
              Pág. {currentPage} / {Math.max(1, totalPages)}
            </div>
            <button type="button" aria-label="Página siguiente" onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))} disabled={currentPage === totalPages || totalPages === 0} className="p-2 rounded-lg border hover:bg-muted disabled:opacity-30 transition-all"><ChevronRight className="size-4" /></button>
            <button type="button" aria-label="Última página" onClick={() => setCurrentPage(totalPages)} disabled={currentPage === totalPages || totalPages === 0} className="p-2 rounded-lg border hover:bg-muted disabled:opacity-30 transition-all"><ChevronsRight className="size-4" /></button>
          </div>
        </div>
      )}

      {filteredPayrolls.length === 0 && (
        <div className="text-center py-12">
          <DollarSign className="size-12 mx-auto text-muted-foreground mb-4" />
          <p className="text-muted-foreground">No se encontraron registros de nómina</p>
        </div>
      )}

      <Dialog open={Boolean(activeKpiKey)} onOpenChange={(open) => { if (!open) setActiveKpiKey(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader><DialogTitle>{kpiModalOption?.label || 'Detalle del indicador'}</DialogTitle><DialogDescription>Detalle de las nóminas visibles que aportan a este indicador.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            {kpiModalPayrolls.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">No hay registros detallados en el rango y filtros actuales.</p> : kpiModalPayrolls.map((payroll: any) => {
              const amount = kpiModalAmount(payroll);
              return <div key={payroll.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 p-3">
                <div className="min-w-0"><button type="button" onClick={() => { setActiveKpiKey(null); setEmployeeDetailId(payroll.employeeId); }} className="text-left text-sm font-semibold text-primary hover:underline">{payrollEmployeeName(payroll)}</button><p className="text-xs text-muted-foreground">{formatDateEs(payroll.periodStart)} – {formatDateEs(payroll.periodEnd)} · {payrollFrequencyLabel(payroll.frequency || payroll.employee?.payFrequency)}</p></div>
                <div className="text-right"><p className="text-sm font-bold">{amount}</p><p className="text-xs text-muted-foreground">{pdfStatusLabel(payrollEffectiveStatus(payroll))}</p></div>
              </div>;
            })}
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(payrollDetail)} onOpenChange={(open) => { if (!open) setPayrollDetail(null); }}>
        <SheetContent side="right" className="erp-detail-panel--medium !top-1/2 !bottom-auto !h-fit !max-h-[calc(100dvh-1rem)] !-translate-y-1/2 rounded-2xl border bg-background/95 p-0 shadow-2xl">
          {payrollDetail && (() => {
            const paymentAccount = payrollDetail.employee?.primaryPaymentAccount;
            const paymentStatus = payrollEffectiveStatus(payrollDetail);
            const amountRows = (rows: Array<[string, string, string]>) => rows.map(([label, field, baseField]) => (
              <div key={field} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-border/40 py-2 last:border-b-0">
                <span className="min-w-0 break-words text-sm text-muted-foreground">{label}</span>
                <span className="shrink-0 text-right text-sm font-semibold tabular-nums">{payrollDisplay(payrollDetail, field, baseField)}</span>
              </div>
            ));
            return <>
              <SheetHeader className="shrink-0 border-b border-border/50 bg-muted/20 p-4 pr-14 sm:p-6 sm:pr-16">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary"><Wallet className="size-5" /></span>
                  <div className="min-w-0">
                    <SheetTitle className="text-left">Detalle de pago de nómina</SheetTitle>
                    <SheetDescription className="mt-1 break-words text-left">{payrollEmployeeName(payrollDetail)} · {formatDateEs(payrollDetail.periodStart)} – {formatDateEs(payrollDetail.periodEnd)}</SheetDescription>
                  </div>
                </div>
              </SheetHeader>
              <div className="space-y-4 p-4 sm:p-6">
                <section className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-primary/5 to-background p-4 sm:p-5">
                  <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">Neto del período</p>
                      <p className="mt-1 break-words text-2xl font-black tracking-tight text-primary sm:text-3xl">{payrollDisplay(payrollDetail, 'netPay', 'netPayBase')}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{payrollFrequencyLabel(payrollDetail.frequency || payrollDetail.employee?.payFrequency)} · cierre {formatDateEs(payrollDetail.periodEnd)}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 bg-background/60">{pdfStatusLabel(paymentStatus)}</Badge>
                  </div>
                  <div className="mt-4 grid min-w-0 grid-cols-1 gap-2 min-[420px]:grid-cols-3">
                    {[
                      ['Salario bruto', payrollDisplay(payrollDetail, 'grossPay', 'grossPayBase')],
                      ['Fecha de pago', payrollDetail.paymentDate ? formatDateEs(payrollDetail.paymentDate) : 'Sin fecha registrada'],
                      ['Costo empresa', payrollDisplay(payrollDetail, 'costoTotalEmpresa', 'costoTotalEmpresaBase')],
                    ].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl border border-border/50 bg-background/65 px-3 py-2.5">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
                      <p className="mt-1 break-words text-sm font-bold tabular-nums">{value}</p>
                    </div>)}
                  </div>
                </section>

                <section className="rounded-xl border border-border/60 bg-card p-3 sm:p-4">
                  <div className="mb-2 flex items-center gap-2"><Receipt className="size-4 text-primary" /><h3 className="text-sm font-bold">Información del pago</h3></div>
                  {payrollPaymentDetailsQuery.isLoading && <p className="rounded-lg bg-muted/30 px-3 py-3 text-sm text-muted-foreground">Cargando movimientos de pago…</p>}
                  {payrollPaymentDetailsQuery.isError && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-3 text-sm text-destructive">No se pudieron cargar los movimientos de pago.</p>}
                  {!payrollDetail.hasPaymentRequest && <div className="grid min-w-0 grid-cols-1 gap-x-4 min-[420px]:grid-cols-2">
                    <div className="min-w-0 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Método preferido</p><p className="mt-1 break-words text-sm font-medium">{employeePaymentMethodLabel(payrollDetail.employee?.preferredPaymentMethod)}</p></div>
                    <div className="min-w-0 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Cuenta destino registrada</p><p className="mt-1 break-words text-sm font-medium">{paymentAccount ? `${paymentAccount.bankName || 'Cuenta registrada'} · ${paymentAccount.accountNumber || 'Sin número'} · ${paymentAccount.currency || ''}` : 'Sin cuenta registrada'}</p></div>
                    <div className="min-w-0 border-t border-border/40 py-2 min-[420px]:col-span-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Referencia registrada</p><p className="mt-1 break-words text-sm font-medium [overflow-wrap:anywhere]">{payrollDetail.paymentReference || 'Sin referencia registrada'}</p></div>
                  </div>}
                  {payrollDetail.hasPaymentRequest && !payrollPaymentDetailsQuery.isLoading && !payrollPaymentDetailsQuery.isError && payrollPaymentRequests.length === 0 && <p className="rounded-lg border border-dashed border-border/60 px-3 py-4 text-center text-sm text-muted-foreground">Esta nómina tiene solicitud de pago, pero todavía no registra movimientos.</p>}
                  <div className="mt-3 space-y-3">
                    {payrollPaymentRequests.map((request: any) => <article key={request.id} className="min-w-0 rounded-xl border border-border/50 bg-background/60 p-3">
                      <header className="flex min-w-0 flex-wrap items-start justify-between gap-2 border-b border-border/40 pb-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold">Solicitud de pago</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">Solicitada {formatDateEs(request.requestedAt)}{request.paidAt ? ` · pagada ${formatDateEs(request.paidAt)}` : ''}</p>
                        </div>
                        <Badge variant="outline" className="shrink-0">{pdfStatusLabel(request.status)}</Badge>
                      </header>
                      {request.payments?.length ? <div className="mt-2 space-y-2">
                        {request.payments.map((payment: any) => <div key={payment.id} className="min-w-0 rounded-lg border border-border/40 bg-card px-3 py-2.5">
                          <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="break-words text-sm font-semibold">{employeePaymentMethodLabel(payment.method)}</p>
                              <p className="mt-0.5 text-xs text-muted-foreground">Registrado {formatDateEs(payment.createdAt)}{payment.otherPaymentDetails ? ` · ${payment.otherPaymentDetails}` : ''}</p>
                            </div>
                            <p className="shrink-0 text-right text-sm font-black tabular-nums">{formatExplicitAmount(Number(payment.amount || 0), payment.currency || request.currency || displayCurrency)}</p>
                          </div>
                          <div className="mt-2 grid min-w-0 grid-cols-1 gap-x-4 border-t border-border/40 pt-2 min-[420px]:grid-cols-2">
                            <p className="min-w-0 break-words text-xs text-muted-foreground">Cuenta destino: {payment.employeePaymentAccount ? `${payment.employeePaymentAccount.bankName || 'Cuenta registrada'} · ${payment.employeePaymentAccount.accountNumber || 'Sin número'} · ${payment.employeePaymentAccount.currency || ''}` : 'No indicada'}</p>
                            <p className="min-w-0 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">Referencia: {payment.reference || '—'}</p>
                            {payment.account?.name && <p className="min-w-0 break-words text-xs text-muted-foreground min-[420px]:col-span-2">Cuenta contable: {payment.account.name}</p>}
                            {payment.notes && <p className="min-w-0 break-words text-xs text-muted-foreground min-[420px]:col-span-2">Nota: {payment.notes}</p>}
                          </div>
                        </div>)}
                      </div> : <p className="pt-2 text-xs text-muted-foreground">La solicitud todavía no tiene líneas de pago registradas.</p>}
                    </article>)}
                  </div>
                </section>

                <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <section className="min-w-0 rounded-xl border border-border/60 bg-card p-3 sm:p-4">
                    <h3 className="mb-1 flex items-center gap-2 text-sm font-bold"><CircleDollarSign className="size-4 text-success" />Ingresos</h3>
                    {amountRows([['Salario base', 'baseSalary', 'baseSalaryBase'], ['Bonos', 'bonuses', 'bonusesBase'], ['Horas extra', 'overtime', 'overtimeBase'], ['Comisiones', 'commissionsSales', 'commissionsSalesBase'], ['Salario bruto', 'grossPay', 'grossPayBase']])}
                  </section>
                  <section className="min-w-0 rounded-xl border border-border/60 bg-card p-3 sm:p-4">
                    <h3 className="mb-1 flex items-center gap-2 text-sm font-bold"><Receipt className="size-4 text-destructive" />Deducciones del empleado</h3>
                    {amountRows([['Deducciones a terceros', 'deductions', 'deductionsBase'], ['INSS laboral', 'inssLaboral', 'inssLaboralBase'], ['IR', 'ir', 'irBase'], ['Neto del período', 'netPay', 'netPayBase']])}
                  </section>
                  <section className="min-w-0 rounded-xl border border-border/60 bg-card p-3 sm:p-4">
                    <h3 className="mb-1 flex items-center gap-2 text-sm font-bold"><Landmark className="size-4 text-warning" />Aportes patronales</h3>
                    {amountRows([['INSS patronal', 'inssPatronal', 'inssPatronalBase'], ['INATEC', 'inatec', 'inatecBase']])}
                  </section>
                  <section className="min-w-0 rounded-xl border border-border/60 bg-card p-3 sm:p-4">
                    <h3 className="mb-1 flex items-center gap-2 text-sm font-bold"><CalendarDays className="size-4 text-info" />Provisiones</h3>
                    {amountRows([['Décimo tercer mes', 'trecenoMes', 'trecenoMesBase'], ['Provisión de vacaciones', 'vacacionesProv', 'vacacionesProvBase'], ['Indemnización', 'indemnizacion', 'indemnizacionBase']])}
                  </section>
                </div>

                {payrollDetail.notes && <section className="rounded-xl border border-border/60 bg-card p-3 sm:p-4"><h3 className="text-sm font-bold">Notas de la nómina</h3><p className="mt-1 break-words text-sm text-muted-foreground">{payrollDetail.notes}</p></section>}
                <Button type="button" variant="outline" className="w-full" onClick={() => { const employeeId = payrollDetail.employeeId; setPayrollDetail(null); setEmployeeDetailId(employeeId); }}>Ver expediente del empleado</Button>
              </div>
              <div className="grid shrink-0 gap-2 border-t border-border/50 bg-background/90 p-3 sm:grid-cols-2 sm:p-4">
                {payrollEffectiveStatus(payrollDetail) === 'REVIEW' && canPerform('HR_PAYROLL', 'process') && <Button type="button" onClick={() => { const selected = payrollDetail; setPayrollDetail(null); openPayrollReview(selected); }}>Revisar nómina</Button>}
                {payrollEffectiveStatus(payrollDetail) === 'PENDING' && canPerform('HR_PAYROLL', 'requestPayment') && <Button type="button" onClick={() => { const id = payrollDetail.id; setPayrollDetail(null); void handleRequestPayment(id); }}>Solicitar pago</Button>}
                {payrollEffectiveStatus(payrollDetail) === 'PENDING' && !payrollDetail.hasPaymentRequest && canPerform('HR_PAYROLL', 'edit') && <Button type="button" variant="outline" onClick={() => { const selected = payrollDetail; setPayrollDetail(null); void handleReopenPayroll(selected); }}>Reabrir para revisar</Button>}
                {payrollEffectiveStatus(payrollDetail) !== 'PAID' && canPerform('HR_PAYROLL', 'edit') && <Button type="button" variant="outline" onClick={() => { const selected = payrollDetail; setPayrollDetail(null); handleOpenEditPayroll(selected); }}>Editar nómina</Button>}
                {isBulkDeleteEligible(payrollDetail) && canPerform('HR_PAYROLL', 'delete') && <Button type="button" variant="destructive" onClick={() => { setPendingDeleteId(payrollDetail.id); setPayrollDetail(null); }}>Eliminar nómina</Button>}
              </div>
            </>;
          })()}
        </SheetContent>
      </Sheet>

      <EmployeeDetailDrawer employeeId={employeeDetailId} onOpenChange={(open) => { if (!open) setEmployeeDetailId(null); }} />

      {historicalOpen && <HistoricalPayrollDialog employees={employees} onClose={() => setHistoricalOpen(false)} onDone={onRefresh} />}

      <Dialog open={processDialogOpen} onOpenChange={(open) => { if (!open && !processLoading) setProcessDialogOpen(false); }}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-5xl max-h-[calc(100dvh-1.5rem)] overflow-hidden">
          <DialogHeader className="shrink-0 pr-10">
            <DialogTitle className="flex items-center gap-2"><CalendarDays className="size-5 text-primary" /> Generar nóminas</DialogTitle>
            <DialogDescription>
      {processStep === 'selection' ? 'Elige un rango y los empleados con períodos cerrados pendientes o períodos en curso que ya comenzaron hace al menos un día. Revisa los importes antes de generar las nóminas.' : 'Revisa los cálculos por empleado y período antes de confirmar.'}
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
          <div className="space-y-3 py-2">
            {processStep === 'selection' ? <>
            <div className="grid min-w-0 gap-2 rounded-xl border border-border/70 p-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(14rem,1.2fr)] md:items-end">
              <label className="space-y-1 text-xs font-medium">Desde<Input type="date" value={processDateRange.from} disabled={processLoading} onChange={(event) => { setProcessDateRange((range) => ({ ...range, from: event.target.value })); setProcessEmployeeIds([]); setPreviewPayrollRows([]); setProcessStep('selection'); }} /></label>
              <label className="space-y-1 text-xs font-medium">Hasta<Input type="date" value={processDateRange.to} disabled={processLoading} onChange={(event) => { setProcessDateRange((range) => ({ ...range, to: event.target.value })); setProcessEmployeeIds([]); setPreviewPayrollRows([]); setProcessStep('selection'); }} /></label>
              <div className="text-xs text-muted-foreground sm:pb-2">Cierres dentro del rango; períodos en curso desde el día siguiente a su inicio. Se calcula el monto completo del período.</div>
            </div>
            <div className="space-y-2 rounded-xl border border-border/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">Empleados seleccionados ({selectedProcessEmployeeIds.length})</p><Button type="button" size="sm" variant="outline" disabled={processCandidates.length === 0 || processLoading || processPeriodCandidatesQuery.isLoading} onClick={() => setProcessEmployeeIds(processCandidates.map((employee) => employee.id))}>Seleccionar todas las pendientes ({processCandidates.length})</Button></div>
              <Input value={processEmployeeSearch} onChange={(event) => setProcessEmployeeSearch(event.target.value)} placeholder="Buscar empleado por nombre o código" aria-label="Buscar empleados para generar nóminas" />
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-border/50 p-2">
                {processPeriodCandidatesQuery.isLoading && <p className="py-3 text-center text-xs text-muted-foreground">Buscando períodos cerrados pendientes…</p>}
                {filteredProcessCandidates.map((employee) => <label key={employee.id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50">
                  <Checkbox checked={processEmployeeIds.includes(employee.id)} disabled={processLoading} onCheckedChange={(checked) => setProcessEmployeeIds((current) => checked ? [...new Set([...current, employee.id])] : current.filter((id) => id !== employee.id))} aria-label={`Seleccionar ${employee.firstName} ${employee.lastName}`} />
                  <span className="min-w-0 flex-1 truncate">{employee.firstName} {employee.lastName} <span className="text-xs text-muted-foreground">{employee.employeeNumber}</span></span>
                  <span className="shrink-0 text-right text-xs text-muted-foreground">{payrollFrequencyLabel(employee.payFrequency)} · {employee.pendingPeriodCount} períodos</span>
                </label>)}
                {!processPeriodCandidatesQuery.isLoading && filteredProcessCandidates.length === 0 && <p className="py-3 text-center text-xs text-muted-foreground">No hay períodos disponibles para este rango y búsqueda.</p>}
              </div>
            </div>
            {selectedProcessEmployeeIds.length > 0 && <details className="group rounded-xl border border-border/70 p-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
                <span className="min-w-0"><span className="block text-sm font-bold">Importes comunes del lote</span><span className="mt-0.5 block text-xs text-muted-foreground">Opcional · abrir para aplicar importes a todos o definir excepciones</span></span>
                <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="mt-3 space-y-2 border-t border-border/40 pt-3">
                <p className="text-xs text-muted-foreground">Se aplican a todas las nóminas seleccionadas. Puedes cambiar cada importe por empleado debajo.</p>
                <div className="grid gap-2 sm:grid-cols-3">{(['bonuses', 'deductions', 'overtime'] as const).map((field) => <label key={field} className="text-xs font-medium">{{ bonuses: 'Bono común', deductions: 'Deducción común', overtime: 'Horas extra comunes' }[field]}<Input type="number" min="0" step="0.01" value={processCommonAdjustments[field]} onChange={(event) => setProcessCommonAdjustments((current) => ({ ...current, [field]: event.target.value }))} className="mt-1 h-9" /></label>)}</div>
                <p className="border-t border-border/40 pt-2 text-sm font-bold">Excepciones por empleado <span className="text-xs font-normal text-muted-foreground">(deja vacío para usar el importe común)</span></p>
                {processCandidates.filter((employee) => selectedProcessEmployeeIds.includes(employee.id)).map((employee: any) => <div key={employee.id} className="grid min-w-0 gap-2 border-t border-border/40 pt-2 sm:grid-cols-[1fr_repeat(3,100px)] sm:items-end">
                  <p className="min-w-0 truncate text-xs font-semibold">{employee.firstName} {employee.lastName}</p>
                  {(['bonuses', 'deductions', 'overtime'] as const).map((field) => <label key={field} className="text-[10px] text-muted-foreground">{{ bonuses: 'Bono', deductions: 'Deducción', overtime: 'Horas extra' }[field]}<Input type="number" min="0" step="0.01" placeholder={processCommonAdjustments[field] || '0'} value={processEmployeeAdjustments[employee.id]?.[field] || ''} onChange={(event) => setProcessEmployeeAdjustments((current) => ({ ...current, [employee.id]: { bonuses: '', deductions: '', overtime: '', ...current[employee.id], [field]: event.target.value } }))} className="mt-1 h-8 text-xs" /></label>)}
                </div>)}
              </div>
            </details>}
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 sm:col-span-2"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Frecuencia y cierre</p><p className="mt-1 text-sm font-bold">Cada nómina conserva la frecuencia del empleado y usa su período cerrado correspondiente.</p><p className="mt-1 text-[11px] text-muted-foreground">Los períodos se incluyen una sola vez según su fecha de cierre, aunque haya semanas, quincenas y meses en el mismo rango.</p></div>
            </div>
            <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div className="space-y-3 rounded-xl border border-border/70 p-3">
              <div>
                <p className="text-sm font-bold">Desglose para la solicitud de pago</p>
                <p className="mt-1 text-xs text-muted-foreground">El neto del empleado y sus deducciones de INSS laboral e IR se calculan siempre. Estos checks deciden qué conceptos se incluirán después en la solicitud; los demás saldos se acumulan.</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {PAYROLL_REVIEW_CONCEPTS.map((concept) => (
                  <label key={concept.key} className="flex min-w-0 items-start gap-2.5 rounded-lg border border-border/70 px-3 py-2 text-sm">
                    <Checkbox
                      checked={processConceptKeys.includes(concept.key)}
                      disabled={processLoading}
                      onCheckedChange={(checked) => setProcessConceptKeys((current) => checked ? [...new Set([...current, concept.key])] : current.filter((key) => key !== concept.key))}
                      aria-label={`Incluir ${concept.label} en la selección inicial`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words font-medium leading-snug">{concept.label}</span>
                      <span className="mt-1 block break-words text-[10px] text-muted-foreground">{concept.group}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2 rounded-xl border border-border/70 p-3">
              <p className="text-sm font-bold">Ingresos opcionales <span className="text-xs font-normal text-muted-foreground">(ninguno seleccionado)</span></p>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex min-w-0 items-start gap-2 rounded-lg border border-border/50 p-2 text-xs"><Checkbox className="shrink-0" checked={includeCommissions} disabled={processLoading} onCheckedChange={(checked) => setIncludeCommissions(Boolean(checked))} aria-label="Incluir comisiones pendientes" /><span className="min-w-0 flex-1 break-words"><span className="font-semibold">Comisiones</span><span className="mt-0.5 block text-muted-foreground">Pendientes al cierre</span></span></label>
                <label className="flex min-w-0 items-start gap-2 rounded-lg border border-border/50 p-2 text-xs"><Checkbox className="shrink-0" checked={includePerformanceBonuses} disabled={processLoading} onCheckedChange={(checked) => setIncludePerformanceBonuses(Boolean(checked))} aria-label="Incluir bonos de desempeño" /><span className="min-w-0 flex-1 break-words"><span className="font-semibold">Bonos de desempeño</span><span className="mt-0.5 block text-muted-foreground">Aprobados y sin pagar</span></span></label>
                <label className="flex min-w-0 items-start gap-2 rounded-lg border border-border/50 p-2 text-xs"><Checkbox className="shrink-0" checked={includeRecurringBonuses} disabled={processLoading} onCheckedChange={(checked) => setIncludeRecurringBonuses(Boolean(checked))} aria-label="Incluir bonos programados" /><span className="min-w-0 flex-1 break-words"><span className="font-semibold">Bonos programados</span><span className="mt-0.5 block text-muted-foreground">Aplicables al período</span></span></label>
              </div>
            </div>
            </div>
            </> : <div className="space-y-2">
              <div className="flex flex-wrap justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm"><span>{previewPayrollRows.length} cálculos listos · {previewPayrollFailures.length} con errores</span><span className="font-bold">Neto total {formatExplicitAmount(previewPayrollRows.reduce((sum, payroll) => sum + convertCurrentAmount(Number(payroll.netPay || 0), payroll.currency || baseCurrency), 0), displayCurrency)}</span></div>
              <div className="max-h-[45vh] overflow-auto rounded-xl border border-border/60">
                <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[650px] text-left text-xs"><thead className="sticky top-0 bg-muted"><tr><th className="p-2">Empleado</th><th className="p-2">Frecuencia · período</th><th className="p-2 text-right">Bruto</th><th className="p-2 text-right">Neto</th><th className="p-2 text-right">Aportes</th></tr></thead><tbody className="divide-y divide-border/50">{previewPayrollRows.map((row) => { const employee=employees.find((item: any)=>item.id===row.employeeId); return <tr key={`${row.employeeId}-${row.periodStart}`}><td className="p-2 font-medium">{employee ? `${employee.firstName} ${employee.lastName}` : 'Empleado'}</td><td className="p-2">{payrollFrequencyLabel(row.frequency)} · {formatDateEs(row.periodStart)}–{formatDateEs(row.periodEnd)}</td><td className="p-2 text-right">{formatExplicitAmount(Number(row.grossPay || 0), row.currency || baseCurrency)}</td><td className="p-2 text-right font-bold">{formatExplicitAmount(Number(row.netPay || 0), row.currency || baseCurrency)}</td><td className="p-2 text-right">{formatExplicitAmount(Number(row.inssPatronal || 0) + Number(row.inatec || 0), row.currency || baseCurrency)}</td></tr>; })}</tbody></Table>
              </div>
              {previewPayrollFailures.length > 0 && <div className="max-h-32 space-y-1 overflow-y-auto rounded-lg border border-destructive/30 p-3 text-xs text-destructive">{previewPayrollFailures.map((failure: any, index: number) => { const employee = processCandidates.find((item) => item.id === failure.employeeId); return <p key={`${failure.employeeId}-${failure.periodStart}-${index}`}>{employee ? `${employee.firstName} ${employee.lastName}` : 'Empleado'} · {formatDateEs(failure.periodStart)}: {failure.message}</p>; })}</div>}
            </div>}
          </div>
          </div>
          <DialogFooter className="shrink-0 border-t border-border/60 pt-3">
            {processStep === 'review' && <Button variant="outline" onClick={() => setProcessStep('selection')} disabled={processLoading}>Volver a editar</Button>}
            <Button variant="outline" onClick={() => setProcessDialogOpen(false)} disabled={processLoading}>Cancelar</Button>
            <Button onClick={processStep === 'selection' ? handleProcessPayroll : handleConfirmProcessPayroll} disabled={processLoading || selectedProcessEmployeeIds.length === 0 || (processStep === 'review' && previewPayrollRows.length === 0) || processPeriodCandidatesQuery.isLoading}>
              {processLoading ? 'Calculando…' : processStep === 'selection' ? 'Revisar cálculo' : 'Generar nóminas'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={kpiSettingsOpen} onOpenChange={(open) => { if (!kpiSaving) setKpiSettingsOpen(open); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Settings2 className="size-5 text-primary" /> Indicadores visibles</DialogTitle>
            <DialogDescription>Elige los indicadores que quieres ver en Nóminas. Esta preferencia se guarda solo para tu usuario.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-3 sm:grid-cols-2">
            {PAYROLL_KPI_OPTIONS.map((option) => (
              <label key={option.key} className="flex min-w-0 items-start gap-3 rounded-xl border border-border p-3 text-sm">
                <Checkbox
                  checked={kpiDraftKeys.includes(option.key)}
                  onCheckedChange={(checked) => setKpiDraftKeys((current) => checked ? [...new Set([...current, option.key])] : current.filter((key) => key !== option.key))}
                  aria-label={`Mostrar ${option.label}`}
                />
                <span className="min-w-0 break-words font-medium">{option.label}</span>
              </label>
            ))}
          </div>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => setKpiSettingsOpen(false)} disabled={kpiSaving}>Cancelar</Button>
            <Button onClick={() => void saveKpiSettings()} disabled={kpiSaving}>{kpiSaving ? 'Guardando…' : 'Guardar selección'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reviewingPayroll)} onOpenChange={(open) => { if (!open && !reviewSaving) setReviewingPayroll(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Check className="size-5 text-primary" /> Revisar nómina</DialogTitle>
            <DialogDescription>
              {reviewingPayroll ? `${payrollEmployeeName(reviewingPayroll)} · ${formatDateEs(reviewingPayroll.periodStart)} – ${formatDateEs(reviewingPayroll.periodEnd)}` : 'Confirma los conceptos que se enviarán a pago.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
              <p className="font-bold">Neto del empleado: {reviewingPayroll ? payrollDisplay(reviewingPayroll, 'netPay', 'netPayBase') : ''}</p>
              <p className="mt-1 text-xs text-muted-foreground">El INSS laboral y el IR se siguen descontando siempre según la frecuencia de pago del empleado. Si no marcas esos conceptos, quedan acumulados para una solicitud posterior.</p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Conceptos para incluir en esta solicitud</p>
              {PAYROLL_REVIEW_CONCEPTS.map((concept) => (
                <label key={concept.key} className="flex min-w-0 items-start gap-3 rounded-xl border border-border px-3 py-2.5 text-sm">
                  <Checkbox
                    checked={reviewConceptKeys.includes(concept.key)}
                    onCheckedChange={(checked) => setReviewConceptKeys((current) => checked ? [...new Set([...current, concept.key])] : current.filter((key) => key !== concept.key))}
                    aria-label={`Incluir ${concept.label} en la solicitud de pago`}
                  />
                  <span className="min-w-0 flex-1 break-words font-medium">{concept.label}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{concept.group}</span>
                </label>
              ))}
            </div>
            <label className="flex min-w-0 items-start gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3 text-sm">
              <Checkbox checked={reviewIncludeCommissions} onCheckedChange={(checked) => setReviewIncludeCommissions(Boolean(checked))} aria-label="Incluir comisiones pendientes" />
              <span className="min-w-0 break-words"><span className="font-bold">Incluir comisiones y recompensas</span><span className="mt-1 block text-xs text-muted-foreground">Agrega todas las comisiones pendientes hasta el cierre del período.</span></span>
            </label>
          </div>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => setReviewingPayroll(null)} disabled={reviewSaving}>Cancelar</Button>
            <Button onClick={() => void handleConfirmPayroll()} disabled={reviewSaving}>{reviewSaving ? 'Confirmando…' : 'Confirmar nómina'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={openingBalanceOpen} onOpenChange={(open) => { if (!open && !openingBalanceSaving) setOpeningBalanceOpen(false); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Registrar saldos anteriores</DialogTitle>
            <DialogDescription>Confirma manualmente conceptos pendientes que vienen de períodos anteriores. Se conservarán con su período de origen.</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 gap-4 py-2 sm:grid-cols-2">
            <div className="min-w-0 space-y-2 sm:col-span-2">
              <label className="text-sm font-medium">Empleado</label>
              <Combobox options={employeeOptions.filter((option) => option.value !== 'all')} value={openingBalanceForm.employeeId} onChange={(employeeId) => setOpeningBalanceForm((current) => ({ ...current, employeeId }))} placeholder="Selecciona empleado..." emptyMessage="No se encontró el empleado" />
            </div>
            <div className="space-y-2">
              <label htmlFor="payroll-opening-frequency" className="text-sm font-medium">Frecuencia de origen</label>
              <select id="payroll-opening-frequency" value={openingBalanceForm.frequency} onChange={(event) => setOpeningBalanceForm((current) => ({ ...current, frequency: event.target.value }))} className="h-10 w-full max-w-full rounded-xl border border-input bg-background px-3 text-sm">
                {PAYROLL_FREQUENCY_OPTIONS.filter((option) => option.value !== 'ALL').map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="payroll-opening-currency" className="text-sm font-medium">Moneda</label>
              <select id="payroll-opening-currency" value={openingBalanceForm.currency} onChange={(event) => setOpeningBalanceForm((current) => ({ ...current, currency: event.target.value as typeof current.currency }))} className="h-10 w-full max-w-full rounded-xl border border-input bg-background px-3 text-sm">
                <option value="NIO">NIO · Córdoba</option><option value="USD">USD · Dólar</option>
              </select>
            </div>
            <div className="space-y-2"><label htmlFor="payroll-opening-start" className="text-sm font-medium">Inicio del período</label><Input id="payroll-opening-start" type="date" value={openingBalanceForm.periodStart} onChange={(event) => setOpeningBalanceForm((current) => ({ ...current, periodStart: event.target.value }))} /></div>
            <div className="space-y-2"><label htmlFor="payroll-opening-end" className="text-sm font-medium">Fin del período</label><Input id="payroll-opening-end" type="date" value={openingBalanceForm.periodEnd} onChange={(event) => setOpeningBalanceForm((current) => ({ ...current, periodEnd: event.target.value }))} /></div>
            <div className="space-y-2 sm:col-span-2">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Saldos por concepto</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {PAYROLL_REVIEW_CONCEPTS.map((concept) => (
                  <div key={concept.key} className="min-w-0 space-y-1">
                    <label htmlFor={`opening-${concept.key}`} className="text-xs font-medium">{concept.label}</label>
                    <Input id={`opening-${concept.key}`} type="number" min="0" step="0.01" value={openingBalanceForm.amounts[concept.key] || ''} onChange={(event) => setOpeningBalanceForm((current) => ({ ...current, amounts: { ...current.amounts, [concept.key]: event.target.value } }))} placeholder="0.00" currencyPrecision />
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={() => setOpeningBalanceOpen(false)} disabled={openingBalanceSaving}>Cancelar</Button>
            <Button onClick={() => void handleSaveOpeningBalances()} disabled={openingBalanceSaving}>{openingBalanceSaving ? 'Registrando…' : 'Confirmar saldos'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editingPayroll !== null} onOpenChange={(open) => { if (!open && !payrollSaveLoading) setEditingPayroll(null); }}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Editar nómina</DialogTitle>
            <DialogDescription>
              Ajusta los montos y elige qué cargos incluir en el próximo pago. Los cargos desmarcados se conservan como saldo pendiente.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="payroll-period-start" className="text-sm font-medium">Inicio del período</label>
              <Input id="payroll-period-start" type="date" value={payrollForm.periodStart} onChange={(e) => setPayrollForm((current) => ({ ...current, periodStart: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <label htmlFor="payroll-period-end" className="text-sm font-medium">Fin del período</label>
              <Input id="payroll-period-end" type="date" value={payrollForm.periodEnd} onChange={(e) => setPayrollForm((current) => ({ ...current, periodEnd: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <label htmlFor="payroll-bonuses" className="text-sm font-medium">Bono</label>
              <Input id="payroll-bonuses" type="number" min="0" step="0.01" value={payrollForm.bonuses} onChange={(e) => setPayrollForm((current) => ({ ...current, bonuses: e.target.value }))} placeholder="0.00" currencyPrecision />
            </div>
            <div className="space-y-2">
              <label htmlFor="payroll-overtime" className="text-sm font-medium">Horas extra</label>
              <Input id="payroll-overtime" type="number" min="0" step="0.01" value={payrollForm.overtime} onChange={(e) => setPayrollForm((current) => ({ ...current, overtime: e.target.value }))} placeholder="0.00" currencyPrecision />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="payroll-deductions" className="text-sm font-medium">Otras deducciones</label>
              <Input id="payroll-deductions" type="number" min="0" step="0.01" value={payrollForm.deductions} onChange={(e) => setPayrollForm((current) => ({ ...current, deductions: e.target.value }))} placeholder="0.00" currencyPrecision />
            </div>
            <section className="min-w-0 space-y-3 rounded-xl border border-border/60 p-3 sm:col-span-2 sm:p-4">
              <div>
                <h3 className="text-sm font-bold">Cargos para incluir en el próximo pago</h3>
                <p className="mt-1 text-xs text-muted-foreground">El neto del empleado no cambia al desmarcarlos. Esos importes no se eliminan: quedan acumulados para una solicitud posterior.</p>
              </div>
              <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                {editingPayroll && PAYROLL_REVIEW_CONCEPTS.map((concept) => {
                  const [amountField, baseField] = PAYROLL_CONCEPT_AMOUNT_FIELDS[concept.key];
                  const checked = payrollForm.conceptsToPay.includes(concept.key);
                  return <label key={concept.key} className={`flex min-w-0 items-start gap-2 rounded-lg border border-border/50 p-2.5 ${canEditPayrollConceptSelection(editingPayroll) ? 'cursor-pointer hover:bg-muted/30' : 'cursor-not-allowed opacity-60'}`}>
                    <Checkbox
                      checked={checked}
                      disabled={!canEditPayrollConceptSelection(editingPayroll) || payrollSaveLoading}
                      onCheckedChange={(value) => setPayrollForm((current) => ({
                        ...current,
                        conceptsToPay: value
                          ? [...new Set([...current.conceptsToPay, concept.key])]
                          : current.conceptsToPay.filter((key) => key !== concept.key),
                      }))}
                      aria-label={`Incluir ${concept.label} en el próximo pago`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-xs font-semibold">{concept.label}</span>
                      <span className="mt-0.5 block text-[10px] text-muted-foreground">{concept.group}</span>
                    </span>
                    <span className="shrink-0 text-right text-xs font-bold tabular-nums">{payrollDisplay(editingPayroll, amountField, baseField)}</span>
                  </label>;
                })}
              </div>
              {editingPayroll && !canEditPayrollConceptSelection(editingPayroll) && <p className="text-xs text-muted-foreground">La selección queda bloqueada porque esta nómina ya tiene una solicitud de pago o pagos registrados.</p>}
            </section>
            <div className="space-y-2 sm:col-span-2">
              <label htmlFor="payroll-notes" className="text-sm font-medium">Notas</label>
              <Input id="payroll-notes" value={payrollForm.notes} onChange={(e) => setPayrollForm((current) => ({ ...current, notes: e.target.value }))} placeholder="Observaciones opcionales" />
            </div>
          </div>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button variant="ghost" onClick={handleRecalculatePayroll} disabled={payrollSaveLoading || payrollRecalculateLoading || !canPerform('HR_PAYROLL', 'edit')}>
              {payrollRecalculateLoading ? 'Recalculando…' : 'Recalcular montos'}
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditingPayroll(null)} disabled={payrollSaveLoading || payrollRecalculateLoading}>Cancelar</Button>
              <Button onClick={handleSavePayroll} disabled={payrollSaveLoading || payrollRecalculateLoading}>{payrollSaveLoading ? 'Guardando…' : 'Guardar cambios'}</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog 
        open={pendingDeleteId !== null} 
        onOpenChange={open => { if (!open) setPendingDeleteId(null); }} 
        title="¿Eliminar Nómina?" 
        description="¿Estás seguro de eliminar esta nómina? Los datos no se podrán recuperar y las comisiones volverán a estado pendiente." 
        confirmLabel="Eliminar" 
        variant="destructive" 
        loading={deleteLoading} 
        onConfirm={() => pendingDeleteId ? handleDeletePayroll(pendingDeleteId) : Promise.resolve()} 
      />
      <ConfirmDialog
        open={pendingBulkDeleteIds !== null}
        onOpenChange={(open) => { if (!open && !deleteLoading) setPendingBulkDeleteIds(null); }}
        title="¿Eliminar nóminas seleccionadas?"
        description={pendingBulkDeleteIds ? `Se eliminarán ${pendingBulkDeleteIds.length} nómina(s) sin solicitud de pago. No se puede deshacer; las comisiones y bonos vinculados volverán a quedar disponibles.` : ''}
        confirmLabel="Eliminar nóminas"
        variant="destructive"
        loading={deleteLoading}
        onConfirm={() => pendingBulkDeleteIds ? handleBulkDeletePayroll(pendingBulkDeleteIds) : Promise.resolve()}
      />
    </div>
  );
}
