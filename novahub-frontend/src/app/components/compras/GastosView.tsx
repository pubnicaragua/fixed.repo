import { useState, useEffect, useRef, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { 
  Wallet, Plus, Eye, TrendingDown, Clock, Tag, ChevronLeft, CalendarRange, FileText, Upload, FileDown, Ban, Lock, CircleDollarSign, Send, Pencil, Trash2, X
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { DateField } from '../ui/DateField';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Combobox } from '../ui/Combobox';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { expensesService } from '../../services/compras.service';
import { contabilidadService } from '../../services/contabilidad.service';
import type { ExpenseSummary } from '../../services/compras.service';
import type { Expense, Supplier } from '../../types';
import type { SalesPaginationControls } from '../../types';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { cn } from '../ui/utils';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth, type PermissionAction } from '../../contexts/AuthContext';
import { usePurchasesIntegrationPolicy } from '../../hooks/usePurchasesIntegrationPolicy';
import { storageService } from '../../services/storage.service';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatDateEs } from '../../utils/dateFormat';
import { CurrencyValuationAmount } from '../ui/CurrencyValuation';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from './PurchaseAlertsButton';
import { hasPaymentReferenceField, requiresPaymentReference } from '../../utils/paymentMethods';
import { equivalentInOtherCurrency, formatCurrencyAmount, summarizeAmountsByCurrency } from '../../utils/currency';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { generatePurchaseListPDF, generatePurchaseRecordPDF } from '../../utils/purchaseExports';
import { SalesDocumentDetailSheet, type SalesDocumentPanelData } from '../ventas/SalesDocumentDetailSheet';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { downloadExpenseImportTemplate } from './expense-import-template';
import type { ExpenseImportBlockResponse, ExpenseImportPreviewResponse, ExpenseImportRow } from '../../services/compras.service';
import { ExpenseImportPreviewView } from './ExpenseImportPreviewView';
import { CurrencySelector } from '../ui/CurrencySelector';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { DropdownMenuItem } from '../ui/dropdown-menu';
import { SalesListToolbar } from '../ventas/SalesListToolbar';
import { isBankPaymentMethod } from '../../utils/paymentMethods';
import { formatDecimalInput, normalizeDecimalInput } from '../../utils/decimalInput';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { VoiceExpenseComposer } from './VoiceExpenseComposer';
import type { VoiceExpenseDraft } from '../../utils/voice-expense-parser';
import {
  ExpenseVatFields,
  calculateAddedVat,
  calculateIncludedVat,
  getExpenseEntryAmount,
  getExpenseTaxBreakdown,
  resolveExpenseTaxMode,
  type ExpenseTaxMode,
} from './ExpenseVatFields';
import { beginNotificationAction, completeNotificationAction, failNotificationAction } from '../../services/notification-action-coordinator';
import { useSingleFlight } from '../../hooks/useSingleFlight';

interface Props { data: Expense[]; summaryData?: ExpenseSummary; summaryLoading?: boolean; summaryError?: boolean; loading: boolean; onRefresh: () => void; supplierCatalog?: Supplier[]; expenseCategoryCatalog?: any[]; accountCatalog?: any[]; accountCatalogLoading?: boolean; canCreateCategoryInline?: boolean; pagination?: SalesPaginationControls; onSearchChange?: (value: string) => void; onDateChange?: (from?: string, to?: string) => void; purchaseAlert?: PurchaseAlertDetail; targetId?: string | null; onClearTargetId?: () => void; isSidebarCollapsed?: boolean; }
type KpiFilter = { type: 'none' } | { type: 'draft' } | { type: 'pending' } | { type: 'category'; category: string };
type DateFilterPreset = 'all' | 'month' | 'year' | 'range';
type ExpensePermissionAction = Extract<PermissionAction, 'edit' | 'delete' | 'cancel' | 'export' | 'submit' | 'pay'>;
const expensePermissionModule = (expense?: Partial<Expense> | null) =>
  expense?.originModule === 'FINANCIAL_EXPENSES' ? 'FINANCIAL_EXPENSES' : 'PURCHASES_EXPENSES';
const PAYMENT_SOURCE_LABELS: Record<string, string> = {
  EFECTIVO: 'Efectivo',
  CASH: 'Efectivo',
  TRANSFER: 'Transferencia',
  CHECK: 'Cheque',
  CARD: 'Tarjeta',
  MIXED: 'Pago mixto',
  BANK: 'Banco',
};
const paymentSourceLabel = (value?: string | null) => PAYMENT_SOURCE_LABELS[String(value || '').toUpperCase()] || value || '-';
const paymentMethodOptions = [
  { label: 'Efectivo', value: 'CASH' },
  { label: 'Tarjeta', value: 'CARD' },
  { label: 'Transferencia', value: 'TRANSFER' },
  { label: 'Cheque', value: 'CHECK' },
] as const;
const MAX_EVIDENCE_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_EVIDENCE_FILE_BYTES = 10 * 1024 * 1024;
const statusOpts = [
  { label: 'Borrador',  value: 'DRAFT',    color: 'bg-primary/10 text-primary' },
  { label: 'Pendiente', value: 'PENDING',  color: 'bg-primary/10 text-primary' },
  { label: 'Pagado',    value: 'PAID',     color: 'bg-primary/10 text-primary' },
];

export function GastosView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, supplierCatalog = [], expenseCategoryCatalog = [], accountCatalog = [], accountCatalogLoading = false, canCreateCategoryInline = false, pagination, onSearchChange, onDateChange, purchaseAlert, targetId, onClearTargetId, isSidebarCollapsed = true }: Props) {
  const guard = useSingleFlight();
  const { canPerform, user } = useAuth();
  const queryClient = useQueryClient();
  const canCreateExpenseCategory = canPerform('ACCOUNTING_EXPENSE_CATEGORIES', 'create');
  const expenseCategoryAccounts = useMemo(() => {
    const flat: any[] = [];
    const visit = (accounts: any[]) => accounts.forEach((account) => {
      if (!account || typeof account !== 'object') return;
      const { children, ...row } = account;
      flat.push(row);
      if (Array.isArray(children)) visit(children);
    });
    visit(accountCatalog);
    return flat.filter((account) => account.isActive !== false && account.acceptsPostings !== false);
  }, [accountCatalog]);
  const canExpensePerform = (expense: Partial<Expense> | null | undefined, action: ExpensePermissionAction) =>
    Boolean(expense && canPerform(expensePermissionModule(expense), action));
  const canDeleteExpense = (expense: Partial<Expense> | null | undefined) => Boolean(
    expense
    && canExpensePerform(expense, 'delete')
    && String(expense.status || '').toUpperCase() === 'DRAFT'
    && !(expensePermissionModule(expense) === 'FINANCIAL_EXPENSES' && String(expense.source || '').trim().toLowerCase().startsWith('compras')),
  );
  const canReadPurchaseExpenses = canPerform('PURCHASES_EXPENSES', 'read');
  const canReadFinancialExpenses = canPerform('FINANCIAL_EXPENSES', 'read');
  const canExportExpenseList = (canReadPurchaseExpenses || canReadFinancialExpenses)
    && (!canReadPurchaseExpenses || canPerform('PURCHASES_EXPENSES', 'export'))
    && (!canReadFinancialExpenses || canPerform('FINANCIAL_EXPENSES', 'export'));
  const integrationPolicyQuery = usePurchasesIntegrationPolicy();
  const integrationPolicyReady = !integrationPolicyQuery.isFetching && !integrationPolicyQuery.isError && Boolean(integrationPolicyQuery.data);
  const accountingConnectionEnabled = integrationPolicyReady && integrationPolicyQuery.data?.accountingRequired === true;
  const accountingRouteEnabled = integrationPolicyReady && integrationPolicyQuery.data?.accountingEnabled === true;
  const financeConnectionEnabled = integrationPolicyReady && integrationPolicyQuery.data?.financeEnabled === true;
  const { exchangeRate: globalRate, displayCurrency, displayCurrencyLabel, baseCurrency, displayMode, valuationMode, valuationModeSuffix, formatConvertedAmount, formatCurrentAmount, convertAmount, convertCurrentAmount, convertDisplayAmount, formatExplicitAmount } = useCurrency();
  const [expenseCategories, setExpenseCategories] = useState<any[]>([]);
  useEffect(() => { setExpenseCategories(expenseCategoryCatalog); }, [expenseCategoryCatalog]);
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [activeKpiFilter, setActiveKpiFilter] = useState<KpiFilter>({ type: 'none' });
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('all');
  const [rangeFrom, setRangeFrom] = useState<string>('');
  const [rangeTo, setRangeTo] = useState<string>('');
  const [appliedRange, setAppliedRange] = useState<{ from: string; to: string } | null>(null);

  useEffect(() => {
    if (datePreset === 'range') {
      onDateChange?.(appliedRange?.from, appliedRange?.to);
    } else {
      onDateChange?.(undefined, undefined);
    }
  }, [datePreset, appliedRange, onDateChange]);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [readingFile, setReadingFile] = useState(false);
  const [readingProgress, setReadingProgress] = useState(0);
  const [parsedImportRows, setParsedImportRows] = useState<Record<string, any>[]>([]);
  const [importResult, setImportResult] = useState<{ total: number; created: number; skipped: number; errors: string[] } | null>(null);
  const [expenseImportPreview, setExpenseImportPreview] = useState<ExpenseImportPreviewResponse | null>(null);
  const [expenseImportPreviewOpen, setExpenseImportPreviewOpen] = useState(false);
  const [expenseImportPreviewStale, setExpenseImportPreviewStale] = useState(false);
  const [validatingExpenseImport, setValidatingExpenseImport] = useState(false);
  const [expenseImportAttemptId, setExpenseImportAttemptId] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const expenseImportValidationTimerRef = useRef<number | null>(null);
  const expenseImportValidationRunningRef = useRef(false);
  const expenseImportValidationRevisionRef = useRef(0);
  const expenseImportValidationQueuedRef = useRef(false);
  
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<Partial<Expense> | null>(null);
  const [expenseTaxMode, setExpenseTaxMode] = useState<ExpenseTaxMode>('NONE');
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryForm, setCategoryForm] = useState({ code: '', name: '', accountId: '', description: '' });
  const [expenseValidationAttempted, setExpenseValidationAttempted] = useState(false);
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);
  const [paymentExpense, setPaymentExpense] = useState<Expense | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<(typeof paymentMethodOptions)[number]['value']>('CASH');
  const [paymentBankAccountId, setPaymentBankAccountId] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentValidationAttempted, setPaymentValidationAttempted] = useState(false);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [selectedExpenseDetail, setSelectedExpenseDetail] = useState<Expense | null>(null);

  const openExpenseEditor = (id: string) => {
    setExpenseValidationAttempted(false);
    setEditingId(id);
  };

  const closeExpenseEditor = () => {
    setExpenseValidationAttempted(false);
    setCategoryDialogOpen(false);
    setEditingId(null);
  };

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  useEffect(() => () => {
    if (expenseImportValidationTimerRef.current !== null) {
      window.clearTimeout(expenseImportValidationTimerRef.current);
    }
  }, []);

  useEffect(() => {
    if (!targetId || !data.some((expense) => expense.id === targetId)) return;
    setHighlightedAlertId(targetId);
    setEditingId(targetId);
    onClearTargetId?.();
  }, [targetId, data, onClearTargetId]);

  useEffect(() => {
    setSuppliers(supplierCatalog);
  }, [supplierCatalog]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (editingId) {
        if (editingId === 'NEW') {
           setLocalDoc({
             date: new Date().toISOString(),
              amount: 0,
              taxAmount: 0,
              taxMode: 'NONE',
               currency: displayCurrency,
              exchangeRate: displayCurrency === baseCurrency ? 1 : globalRate,
              category: 'OPERATIVO',
              categoryCustom: '',
              expenseCategoryId: '',
              description: '',
              paidTo: '',
              status: 'DRAFT',
              evidenceFileName: '',
              evidenceFileType: '',
              evidenceFileSize: 0,
              evidenceFileUrl: '',
            });
           setExpenseTaxMode('NONE');
        } else {
           const found = data.find(x => x.id === editingId);
           const mode = found ? resolveExpenseTaxMode(Number(found.amount || 0), Number(found.taxAmount || 0), found.taxMode) : 'NONE';
           const expense = found ? JSON.parse(JSON.stringify(found)) : null;
           setLocalDoc(expense ? {
             ...expense,
             amount: getExpenseEntryAmount(Number(expense.amount || 0), Number(expense.taxAmount || 0), mode),
             taxMode: mode,
           } : null);
           setExpenseTaxMode(mode);
        }
      } else {
        setLocalDoc(null);
        setExpenseTaxMode('NONE');
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [editingId, data, globalRate, displayCurrency]);

  const uniqueCategories = summaryData?.categories ?? Array.from(new Set(data.map(g => String(g.category || '').toUpperCase()).filter(Boolean)));

  const filtered = data.filter(g => {
    const matchesSearch =
      (g.description || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (g.category || '').toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (activeKpiFilter.type === 'draft') return String(g.status || '').toUpperCase() === 'DRAFT';
    if (activeKpiFilter.type === 'pending') return String(g.status || '').toUpperCase() === 'PENDING';
    if (activeKpiFilter.type === 'category') return String(g.category || '').toUpperCase() === activeKpiFilter.category;
    return true;
  });

  const colFilters = useColumnFilters();
  const filterGetters = {
    date: (row: Expense) => (row.date ? new Date(row.date).getTime() : null),
    category: (row: Expense) => String(row.category || '').toUpperCase(),
    amount: (row: Expense) => Number(row.amount || 0),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const hasExpenseSummary = Boolean(summaryData && !summaryLoading && !summaryError);
  const selectedSummaryCategories = colFilters.state.category?.values || [];
  const summaryCountGroups = (summaryData?.countGroups || []).filter((group) =>
    selectedSummaryCategories.length === 0 || selectedSummaryCategories.includes(group.category),
  );
  const summaryMonthlyGroups = (summaryData?.monthlyGroups || []).filter((group) => {
    if (selectedSummaryCategories.length > 0 && !selectedSummaryCategories.includes(group.category)) return false;
    if (activeKpiFilter.type === 'draft' && group.status !== 'DRAFT') return false;
    if (activeKpiFilter.type === 'pending' && group.status !== 'PENDING') return false;
    if (activeKpiFilter.type === 'category' && group.category !== activeKpiFilter.category) return false;
    return true;
  });
  const countSummaryRows = (status?: string) => summaryCountGroups
    .filter((group) => !status || group.status === status)
    .reduce((total, group) => total + group.count, 0);
  const categoryCount = new Set(summaryCountGroups.map((group) => group.category).filter(Boolean)).size;

  const handleExportListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page') => {
    if (!canExportExpenseList) return;
    const exportToastId = toast.loading('Generando reporte de gastos...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<Expense>((page, pageSize) => expensesService.getAll({
          page,
          pageSize,
          report: true,
          export: true,
          light: true,
          search: searchTerm.trim() || undefined,
          dateFrom: appliedRange?.from,
          dateTo: appliedRange?.to,
        }))
        : data;
      const exportFiltered = allRows.filter((expense) => {
        const search = searchTerm.toLowerCase();
        const matchesSearch = (expense.description || '').toLowerCase().includes(search)
          || (expense.category || '').toLowerCase().includes(search);
        if (!matchesSearch) return false;
        if (activeKpiFilter.type === 'draft') return String(expense.status || '').toUpperCase() === 'DRAFT';
        if (activeKpiFilter.type === 'pending') return String(expense.status || '').toUpperCase() === 'PENDING';
        if (activeKpiFilter.type === 'category') return String(expense.category || '').toUpperCase() === activeKpiFilter.category;
        return true;
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      if (exportRows.some((expense) => !canExpensePerform(expense, 'export'))) {
        throw new Error('Tu rol no permite exportar todos los gastos seleccionados');
      }
      const totalExpenses = exportRows.reduce((sum, expense) => sum + convertAmount(
        Number(expense.amount || 0),
        expense.currency,
        expense.exchangeRate,
      ), 0);
      await generatePurchaseListPDF({
        title: 'Gastos',
        rows: exportRows,
        subtitle: [`Período: ${appliedRange?.from || 'Inicio abierto'} – ${appliedRange?.to || 'hoy'}`, `Búsqueda: ${searchTerm || 'Todas'}`, `Filtro: ${activeKpiFilter.type === 'none' ? 'Todos' : activeKpiFilter.type}`].join(' · '),
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.expense',
        summary: { label: 'Total general', value: formatConvertedAmount(totalExpenses, displayCurrency, globalRate), columnIndex: 3 },
        summaryPlacement: 'footer',
        columns: [
          { label: 'Fecha', value: (row) => row.date ? formatDateEs(row.date) : '—' },
          { label: 'Categoría', value: (row) => row.category || '—' },
          { label: 'Descripción', value: (row) => row.description || '—' },
          { label: 'Monto', align: 'right', value: (row) => formatConvertedAmount(Number(row.amount || 0), row.currency, row.exchangeRate) },
          { label: 'Estado', align: 'center', value: (row) => statusOpts.find((option) => option.value === String(row.status || '').toUpperCase())?.label || row.status || '—' },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el reporte', { id: exportToastId });
    }
  };

  const handleExportExcel = async () => {
    if (!canExportExpenseList) return;
    try {
      const allRows = await fetchAllPaginatedRows<Expense>((page, pageSize) => expensesService.getAll({
        page, pageSize, report: true, export: true, light: true,
        search: searchTerm.trim() || undefined,
        dateFrom: appliedRange?.from,
        dateTo: appliedRange?.to,
      }));
      const search = searchTerm.toLowerCase();
      const exportFiltered = allRows.filter((expense) => {
        const matchesSearch = (expense.description || '').toLowerCase().includes(search)
          || (expense.category || '').toLowerCase().includes(search);
        if (!matchesSearch) return false;
        if (activeKpiFilter.type === 'draft') return String(expense.status || '').toUpperCase() === 'DRAFT';
        if (activeKpiFilter.type === 'pending') return String(expense.status || '').toUpperCase() === 'PENDING';
        if (activeKpiFilter.type === 'category') return String(expense.category || '').toUpperCase() === activeKpiFilter.category;
        return true;
      });
      const exportRows = colFilters.applyTo(exportFiltered, filterGetters);
      if (exportRows.some((expense) => !canExpensePerform(expense, 'export'))) {
        throw new Error('Tu rol no permite exportar todos los gastos seleccionados');
      }
      createReportWorkbook({
        fileName: 'gastos.xlsx',
        sheets: [{ name: 'Gastos', rows: exportRows.map(row => ({ Fecha: row.date || '—', Categoria: row.category || '—', Descripcion: row.description || '—', 'Base antes de IVA': convertDisplayAmount(Math.max(0, Number(row.amount || 0) - Number(row.taxAmount || 0)), row.currency || baseCurrency, row.exchangeRate), IVA: convertDisplayAmount(Number(row.taxAmount || 0), row.currency || baseCurrency, row.exchangeRate), Total: convertDisplayAmount(Number(row.amount || 0), row.currency || baseCurrency, row.exchangeRate), Moneda: displayMode === 'ORIGINAL' ? (row.currency || baseCurrency) : displayCurrency, Estado: row.status || '—' })) }],
        filters: { Búsqueda: searchTerm || 'Todas', Desde: appliedRange?.from || '—', Hasta: appliedRange?.to || '—', Filtro: activeKpiFilter.type === 'none' ? 'Todos' : activeKpiFilter.type === 'category' ? activeKpiFilter.category : activeKpiFilter.type, Moneda: displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel },
      });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el Excel de gastos');
    }
  };

  const normalizeImportHeader = (value: unknown) => String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_/-]+/g, '');
  const getImportCell = (row: Record<string, any>, aliases: string[]) => {
    const match = aliases.map(normalizeImportHeader).find((alias) => Object.prototype.hasOwnProperty.call(row, alias));
    return match ? row[match] : '';
  };

  const parseExpensesFile = async (file: File, onProgress?: (progress: number) => void) => {
    if (!/\.(xlsx|xls)$/i.test(file.name)) throw new Error('Selecciona un archivo Excel válido (.xlsx o .xls)');
    const { rows: rawSheet } = await parseSpreadsheetInWorker(file, 'gastos', false, onProgress);
    if (rawSheet.length < 2) return [];
    const headers = (rawSheet[0] || []).map(normalizeImportHeader);
    return rawSheet.slice(1).map((values: any[], index: number) => {
      const row: Record<string, any> = { sourceRowNumber: index + 2 };
      headers.forEach((header: string, columnIndex: number) => {
        const value = values[columnIndex];
        if (header) row[header] = value instanceof Date || typeof value === 'number' ? value : String(value ?? '').trim();
      });
      return row;
    }).filter((row) => Object.entries(row).some(([key, value]) => key !== 'sourceRowNumber' && String(value ?? '').trim()));
  };

  /** Nombre legible de una categoría guardada (OPERACIONAL, OPERATIVO, VENTAS…); nunca muestra el código tal cual. */
  const expenseCategoryLabel = (raw?: string | null, custom?: string | null) => {
    const code = String(raw || '').trim().toUpperCase();
    if (!code) return '—';
    if (code === 'OTRO') return String(custom || '').trim() || 'Otro';
    if (code === 'OPERACIONAL' || code === 'OPERATIVO') return 'Operacional';
    const lower = code.toLowerCase().replace(/_/g, ' ');
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  };

  // Se arma después de expenseCategoryLabel: usarla antes de su declaración revienta la pantalla («Cannot access … before initialization»).
  const categoryOptions = Array.from(new Set(filtered.map((g) => String(g.category || '').toUpperCase()).filter(Boolean)))
    .map((value) => ({ value, label: expenseCategoryLabel(value), count: filtered.filter((g) => String(g.category || '').toUpperCase() === value).length }));

  const normalizeExpenseCategory = (raw: string) => {
    const category = String(raw || '').trim().toUpperCase();
    if (['OPERACIONAL', 'OPERATIVO'].includes(category)) return 'OPERATIVO';
    return category;
  };

  const normalizeExpenseStatus = (raw: string) => {
    const status = String(raw || '').trim().toUpperCase();
    const translated: Record<string, string> = { BORRADOR: 'DRAFT', PENDIENTE: 'PENDING', PAGADO: 'PAID' };
    if (translated[status]) return translated[status];
    if (['DRAFT', 'PENDING', 'PAID'].includes(status)) return status;
    return status || 'PENDING';
  };

  const normalizeExpensePaymentSource = (raw: string) => {
    const method = String(raw || '').trim().toUpperCase();
    const aliases: Record<string, string> = {
      EFECTIVO: 'CASH', CASH: 'CASH', TARJETA: 'CARD', CARD: 'CARD',
      TRANSFERENCIA: 'TRANSFER', TRANSFER: 'TRANSFER', CHEQUE: 'CHECK', CHECK: 'CHECK',
    };
    return aliases[method] || method;
  };

  const parseImportNumber = (raw: unknown) => {
    if (typeof raw === 'number') return raw;
    const value = String(raw ?? '').trim().replace(/\s/g, '');
    if (!value) return undefined;
    const comma = value.lastIndexOf(',');
    const dot = value.lastIndexOf('.');
    const normalized = comma >= 0 && dot >= 0
      ? (comma > dot ? value.replace(/\./g, '').replace(',', '.') : value.replace(/,/g, ''))
      : comma >= 0 ? value.replace(',', '.') : value;
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : raw;
  };

  const normalizeImportDate = (raw: unknown) => {
    const asIsoDate = (year: number, month: number, day: number) => {
      const candidate = new Date(year, month - 1, day);
      if (candidate.getFullYear() !== year || candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;
      return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    };
    if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? raw : asIsoDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate()) || raw;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const date = new Date(Date.UTC(1899, 11, 30) + raw * 86400000);
      return asIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) || raw;
    }
    const value = String(raw ?? '').trim();
    if (!value) return value;
    const iso = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (iso) return asIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3])) || value;
    const local = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (local) return asIsoDate(Number(local[3]), Number(local[2]), Number(local[1])) || value;
    const serial = Number(value);
    if (Number.isFinite(serial) && serial > 0) {
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      return asIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) || value;
    }
    return value;
  };

  const handleExpenseFileChange = async (file: File | undefined) => {
    setImportFile(file || null);
    setParsedImportRows([]);
    setExpenseImportPreview(null);
    setExpenseImportPreviewOpen(false);
    setExpenseImportPreviewStale(false);
    setExpenseImportAttemptId(file ? crypto.randomUUID() : null);
    setImportResult(null);
    if (!file) return;
    setReadingFile(true);
    setReadingProgress(3);
    try {
      const rows = await parseExpensesFile(file, (progress) => {
        setReadingProgress(Math.min(84, Math.max(3, progress)));
      });
      setReadingProgress(90);
      setParsedImportRows(rows);
      setReadingProgress(100);
    } catch {
      setImportFile(null);
      setParsedImportRows([]);
      setExpenseImportPreviewStale(false);
      setExpenseImportAttemptId(null);
      toast.error('No se pudo leer el archivo. Verifica que sea un Excel válido.');
    } finally {
      setReadingFile(false);
      setReadingProgress(0);
    }
  };

  const buildExpenseImportRows = (rows: Record<string, any>[]): ExpenseImportRow[] => rows.map((row, index) => {
    const currency = String(getImportCell(row, ['moneda', 'currency']) || '').trim().toUpperCase();
    const paymentSource = normalizeExpensePaymentSource(String(getImportCell(row, ['metododepago', 'paymentsource', 'fuentedepago', 'cuentaorigen', 'paymentmethod'])));
    const bankAccountNumber = getImportCell(row, ['numerodecuentabancaria', 'cuentabancaria', 'bankaccountnumber', 'accountnumber']);
    const paidTo = String(getImportCell(row, ['pagadoa', 'paidto']) ?? '').trim();
    const hasLegacySupplierCodeColumn = ['codigodeproveedor', 'suppliercode', 'codigoproveedor']
      .some((key) => Object.prototype.hasOwnProperty.call(row, normalizeImportHeader(key)));
    const legacySupplierCode = String(getImportCell(row, ['codigodeproveedor', 'suppliercode', 'codigoproveedor']) ?? '').trim();
    return {
      sourceRowNumber: Number(row.sourceRowNumber) || index + 2,
      date: normalizeImportDate(getImportCell(row, ['fecha', 'date'])),
      description: String(getImportCell(row, ['descripcion', 'description', 'concepto']) ?? '').trim(),
      category: normalizeExpenseCategory(String(getImportCell(row, ['categoria', 'category']))),
      categoryCustom: String(getImportCell(row, ['categoriacustom', 'categorycustom', 'categoriapersonalizada']) ?? '').trim(),
      amount: parseImportNumber(getImportCell(row, ['monto', 'amount', 'importe', 'valor'])),
      currency: currency || undefined,
      status: normalizeExpenseStatus(String(getImportCell(row, ['estado', 'status']))),
      paymentSource: paymentSource || undefined,
      paidTo,
      // En la plantilla vigente, Pagado a es el código del proveedor. Los
      // archivos antiguos con la columna separada conservan su interpretación.
      supplierCode: (hasLegacySupplierCodeColumn ? legacySupplierCode : paidTo) || undefined,
      reference: String(getImportCell(row, ['referencia', 'reference']) ?? '').trim(),
      bankAccountNumber: typeof bankAccountNumber === 'number' ? bankAccountNumber : String(bankAccountNumber ?? '').trim(),
    };
  });

  const updateExpenseImportField = (
    sourceRowNumber: number,
    field: 'estado' | 'metododepago' | 'referencia' | 'numerodecuentabancaria',
    value: string,
  ) => {
    expenseImportValidationRevisionRef.current += 1;
    setImportResult(null);
    setParsedImportRows((current) => current.map((row) => (
      Number(row.sourceRowNumber) === sourceRowNumber ? { ...row, [field]: value } : row
    )));
    setExpenseImportPreviewStale(true);
    if (expenseImportValidationTimerRef.current !== null) {
      window.clearTimeout(expenseImportValidationTimerRef.current);
    }
    expenseImportValidationTimerRef.current = window.setTimeout(() => {
      expenseImportValidationTimerRef.current = null;
      if (expenseImportPreviewOpen) void handlePreviewExpenses(true);
    }, 450);
  };

  const handlePreviewExpenses = async (automaticRefresh = false) => {
    if (!importFile) {
      if (!automaticRefresh) toast.error('Selecciona un archivo Excel.');
      return;
    }
    if (expenseImportValidationRunningRef.current) {
      expenseImportValidationQueuedRef.current = true;
      return;
    }
    expenseImportValidationRunningRef.current = true;
    const validationRevision = expenseImportValidationRevisionRef.current;
    const showBlockingProgress = !automaticRefresh || !expenseImportPreviewOpen;
    if (showBlockingProgress) setImporting(true);
    setValidatingExpenseImport(true);
    setImportProgress(8);
    setImportResult(null);
    setExpenseImportPreviewStale(true);
    try {
      const rows = parsedImportRows.length > 0
        ? parsedImportRows
        : await parseExpensesFile(importFile, (progress) => {
          setImportProgress(Math.min(28, Math.max(8, Math.round(progress * 0.29))));
        });
      setImportProgress(28);
      if (rows.length === 0) {
        toast.error('El archivo no contiene filas para importar');
        return;
      }
      const payload = buildExpenseImportRows(rows);
      const previewRows: ExpenseImportPreviewResponse['rows'] = [];
      let integrations: ExpenseImportPreviewResponse['integrations'] | undefined;
      for (let offset = 0; offset < payload.length; offset += 50) {
        const end = Math.min(payload.length, offset + 50);
        setImportProgress(30 + Math.round((end / payload.length) * 65));
        try {
          const preview = await expensesService.previewImport(payload.slice(offset, end));
          previewRows.push(...preview.rows);
          integrations = preview.integrations;
        } catch (error: any) {
          const firstRow = payload[offset].sourceRowNumber;
          const lastRow = payload[end - 1].sourceRowNumber;
          const blockMessage = `No se pudo validar el bloque ${Math.floor(offset / 50) + 1} (filas ${firstRow}-${lastRow}): ${error?.message || 'error del servidor'}`;
          previewRows.push(...payload.slice(offset, end).map((row) => ({
            sourceRowNumber: row.sourceRowNumber,
            status: 'BLOCKED' as const,
            errors: [blockMessage],
            effects: { expense: false, financeMirror: false, accountingJournal: false },
          })));
        }
      }
      if (validationRevision !== expenseImportValidationRevisionRef.current) {
        expenseImportValidationQueuedRef.current = true;
        return;
      }
      const ready = previewRows.filter((row) => row.status === 'READY').length;
      setExpenseImportPreview({
        summary: { total: previewRows.length, ready, blocked: previewRows.length - ready },
        integrations: integrations || { financeEnabled: false, accountingEnabled: false, accountingConnectionEnabled: false, autoGenerationEnabled: false },
        rows: previewRows,
      });
      if (!expenseImportAttemptId) setExpenseImportAttemptId(crypto.randomUUID());
      setExpenseImportPreviewStale(false);
      setExpenseImportPreviewOpen(true);
      setImportOpen(false);
      setImportProgress(100);
      if (!automaticRefresh) {
        toast.success(`Vista previa lista: ${ready} listos y ${previewRows.length - ready} con errores.`);
      }
    } catch (error: any) {
      if (validationRevision === expenseImportValidationRevisionRef.current) {
        toast.apiFailure(error, 'No se pudo validar el archivo. Revisa el formato y vuelve a intentarlo.');
      } else {
        expenseImportValidationQueuedRef.current = true;
      }
    } finally {
      expenseImportValidationRunningRef.current = false;
      setValidatingExpenseImport(false);
      setImportProgress(0);
      if (showBlockingProgress) setImporting(false);
      if (expenseImportValidationQueuedRef.current || validationRevision !== expenseImportValidationRevisionRef.current) {
        expenseImportValidationQueuedRef.current = false;
        if (expenseImportValidationTimerRef.current !== null) {
          window.clearTimeout(expenseImportValidationTimerRef.current);
        }
        expenseImportValidationTimerRef.current = window.setTimeout(() => {
          expenseImportValidationTimerRef.current = null;
          if (expenseImportPreviewOpen) void handlePreviewExpenses(true);
        }, 250);
      }
    }
  };

  const handleConfirmExpenseImport = guard('handleConfirmExpenseImport', async (retryOnly = false) => {
    if (!expenseImportPreview || !expenseImportAttemptId || importing || validatingExpenseImport) return;
    if (expenseImportPreviewStale) {
      toast.error('Espera a que la vista previa se actualice automáticamente antes de confirmar.');
      return;
    }
    const eligible = expenseImportPreview.rows
      .filter((row) => retryOnly ? row.status === 'FAILED' : row.status === 'READY')
      .map((previewRow) => previewRow.sourceRowNumber);
    if (!eligible.length) {
      toast.error(retryOnly ? 'No hay filas fallidas para reintentar.' : 'No hay gastos listos para confirmar.');
      return;
    }
    const payload = buildExpenseImportRows(parsedImportRows).filter((row) => eligible.includes(row.sourceRowNumber));
    if (payload.some((row) => row.status === 'PAID') && !canPerform('PURCHASES_EXPENSES', 'pay')) {
      toast.error('Tu rol no permite confirmar gastos importados como pagados.');
      return;
    }
    setImporting(true);
    setImportProgress(5);
    setImportResult(null);
    const outcomes: ExpenseImportBlockResponse['rows'] = [];
    const blockErrors: string[] = [];
    let importCompleted = false;
    try {
      for (let offset = 0; offset < payload.length; offset += 50) {
        const block = payload.slice(offset, offset + 50);
        setImportProgress(5 + Math.round(((offset + block.length) / payload.length) * 90));
        try {
          const result = await expensesService.confirmImportBlock({ attemptId: expenseImportAttemptId, rows: block });
          outcomes.push(...result.rows);
          setExpenseImportPreview((current) => current ? {
            ...current,
            rows: current.rows.map((row) => {
              const outcome = result.rows.find((item) => item.sourceRowNumber === row.sourceRowNumber);
              return outcome ? { ...row, ...outcome } : row;
            }),
          } : current);
        } catch (error: any) {
          const message = error?.message || 'no se pudo confirmar el bloque';
          blockErrors.push(`Bloque ${Math.floor(offset / 50) + 1}: ${message}`);
          outcomes.push(...block.map((row) => ({
            sourceRowNumber: row.sourceRowNumber,
            status: 'FAILED',
            errors: [`No se pudo confirmar este bloque: ${message}`],
          })));
        }
      }
      const allRows = expenseImportPreview.rows.map((row) => {
        const outcome = outcomes.find((item) => item.sourceRowNumber === row.sourceRowNumber);
        return outcome ? { ...row, ...outcome } : row;
      });
      const created = allRows.filter((row) => row.status === 'CONFIRMED').length;
      const errors = allRows.flatMap((row) => (row.errors || []).map((error) => `Fila ${row.sourceRowNumber}: ${error}`));
      setExpenseImportPreview((current) => current ? { ...current, rows: allRows } : current);
      setImportResult({ total: allRows.length, created, skipped: allRows.length - created, errors: errors.slice(0, 100) });
      if (created > 0) onRefresh();
      const skipped = allRows.length - created;
      if (skipped > 0) {
        const firstError = errors[0] ? ` ${errors[0].slice(0, 150)}` : '';
        toast.error(`Importación terminada: ${created} confirmados; ${skipped} no confirmados.${firstError}`);
      } else {
        toast.success(`Importación terminada: ${created} gastos confirmados. Volviendo a la tabla.`);
      }
      importCompleted = true;
    } catch (error: any) {
      toast.apiFailure(error, 'No se pudo confirmar la importación. Revisa el resultado e inténtalo de nuevo.');
    } finally {
      setImporting(false);
      setImportProgress(0);
      if (importCompleted) finishImport();
    }
  });

  const finishImport = () => {
    if (expenseImportValidationTimerRef.current !== null) {
      window.clearTimeout(expenseImportValidationTimerRef.current);
      expenseImportValidationTimerRef.current = null;
    }
    expenseImportValidationRevisionRef.current += 1;
    setImportOpen(false);
    setExpenseImportPreviewOpen(false);
    setImportResult(null);
    setImportFile(null);
    setParsedImportRows([]);
    setExpenseImportPreview(null);
    setExpenseImportPreviewStale(false);
    setExpenseImportAttemptId(null);
  };

  const clearExpenseImportFile = () => {
    if (readingFile || importing) return;
    if (expenseImportValidationTimerRef.current !== null) {
      window.clearTimeout(expenseImportValidationTimerRef.current);
      expenseImportValidationTimerRef.current = null;
    }
    expenseImportValidationRevisionRef.current += 1;
    setExpenseImportPreviewOpen(false);
    setImportFile(null);
    setParsedImportRows([]);
    setImportResult(null);
    setExpenseImportPreview(null);
    setExpenseImportPreviewStale(false);
    setExpenseImportAttemptId(null);
    if (importFileInputRef.current) importFileInputRef.current.value = '';
  };

  if (expenseImportPreviewOpen && expenseImportPreview) {
    return (
      <ExpenseImportPreviewView
        rows={buildExpenseImportRows(parsedImportRows)}
        preview={expenseImportPreview}
        previewStale={expenseImportPreviewStale}
        fileName={importFile?.name || ''}
        isSidebarCollapsed={isSidebarCollapsed}
        importing={importing}
        validating={validatingExpenseImport}
        progress={importProgress}
        result={importResult}
        onFieldUpdate={updateExpenseImportField}
        onBack={() => { setExpenseImportPreviewOpen(false); setImportOpen(true); }}
        onRevalidate={() => { void handlePreviewExpenses(); }}
        onConfirm={() => { void handleConfirmExpenseImport(); }}
        onRetryFailed={() => { void handleConfirmExpenseImport(true); }}
        onFinish={finishImport}
      />
    );
  }

  const columns: ColumnDef<Expense>[] = [
    { key: 'date',        header: 'Fecha',     width: '110px',
      headerExtra: <ColumnFilterMenu label="Fecha" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />,
      render: (val) => <span className="text-xs text-muted-foreground">{val ? formatDateEs(val) : '-'}</span> },
    { key: 'category',    header: 'Categoría', width: '130px', editable: canPerform('PURCHASES_EXPENSES', 'edit') || canPerform('FINANCIAL_EXPENSES', 'edit'), type: 'select', options: [
        {label: 'Operacional', value: 'OPERATIVO'}, {label: 'Administrativo', value: 'ADMINISTRATIVO'}, {label: 'Ventas', value: 'VENTAS'}, {label: 'Financiero', value: 'FINANCIERO'}, {label: 'Otro', value: 'OTRO'}
      ],
      headerExtra: <ColumnFilterMenu label="Categoría" options={categoryOptions} selected={colFilters.state.category?.values || []} onSelect={(values) => colFilters.setValues('category', values)} sort={colFilters.state.category?.sort || null} onSort={(sort) => colFilters.setSort('category', sort)} />,
      render: (val, row) => <Badge variant="outline" className="text-[9px] uppercase bg-primary/5 text-primary border-none">{expenseCategoryLabel(val, row.categoryCustom)}</Badge> },
    { key: 'description', header: 'Descripción', editable: canPerform('PURCHASES_EXPENSES', 'edit') || canPerform('FINANCIAL_EXPENSES', 'edit') },
    { key: 'paidTo',      header: 'Pagado a', width: '170px',
      render: (val) => <span className="text-xs font-medium text-foreground">{val || '-'}</span> },
    { key: 'paymentSource', header: 'Método de pago', width: '145px',
      render: (val) => <span className="text-xs font-black text-muted-foreground">{paymentSourceLabel(val)}</span> },
    { key: 'amount',      header: 'Monto',     width: '130px',
      headerExtra: <ColumnFilterMenu label="Monto" sort={colFilters.state.amount?.sort || null} onSort={(sort) => colFilters.setSort('amount', sort)} />,
      render: (val, row) => (
        <CurrencyValuationAmount amount={Number(val || 0)} sourceCurrency={row.currency} sourceExchangeRate={row.exchangeRate} className="font-black text-rose-500" />
      ) },
    { key: 'status',      header: 'Estado',    width: '120px',
      render: (val) => { const o = statusOpts.find(x => x.value === (val||'').toUpperCase()); return <Badge variant="outline" className={cn('text-[9px] font-black uppercase px-2 py-0.5 border-none', o?.color||'bg-muted/20 text-muted-foreground')}>{o?.label || (String(val || '').toUpperCase() === 'APPROVED' ? 'Pendiente' : val) || 'Borrador'}</Badge>; } },
  ];

  const handleUpdate = async (id: string | number, updates: Partial<Expense>) => {
    const row = data.find(x => x.id === id);
    if (!row || !canExpensePerform(row, 'edit')) return;
    if (row && String(row.status || '').toUpperCase() === 'PAID') {
      toast.error('El gasto ya está PAGADO y contabilizado; no puede editarse en línea. Ábrelo en modo Ver.');
      throw new Error('PAID_LOCKED');
    }
    const updateToastId = toast.loading('Guardando cambios en el gasto...');
    try { await expensesService.update(id as string, updates); toast.success('Gasto actualizado', { id: updateToastId }); onRefresh(); }
    catch (e: any) { toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar', { id: updateToastId }); throw new Error('Update failed', { cause: e }); }
  };

  const handleStatusAction = guard('handleStatusAction', async (row: Expense, status: 'DRAFT' | 'PENDING') => {
    if (status === 'PENDING' && !canExpensePerform(row, 'submit')) return;
    if (status === 'DRAFT' && !canExpensePerform(row, 'edit')) return;
    const statusToastId = toast.loading(status === 'DRAFT' ? 'Guardando gasto como borrador...' : 'Enviando gasto a pendientes...');
    try {
      const update = status === 'PENDING' ? expensesService.updateStatus : expensesService.update;
      await update(row.id, { status } as any);
      toast.success(status === 'DRAFT' ? 'Gasto guardado como borrador' : 'Gasto guardado como pendiente', { id: statusToastId });
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo cambiar el estado del gasto', { id: statusToastId });
    }
  });

  const openPaymentDialog = (row: Expense) => {
    if (!canExpensePerform(row, 'pay')) return;
    setPaymentExpense(row);
    setPaymentMethod('CASH');
    setPaymentBankAccountId('');
    setPaymentReference('');
    setPaymentValidationAttempted(false);
  };

  const handlePayment = guard('handlePayment', async () => {
    if (!paymentExpense) return;
    if (!canExpensePerform(paymentExpense, 'pay')) return;
    setPaymentValidationAttempted(true);
    if (requiresPaymentReference(paymentMethod) && !paymentReference.trim()) {
      toast.error('La referencia es obligatoria para tarjeta, transferencia o cheque');
      return;
    }
    if (accountingConnectionEnabled && isBankPaymentMethod(paymentMethod) && !paymentBankAccountId) {
      toast.error('Selecciona la cuenta bancaria global que realizará el pago');
      return;
    }
    const paymentToastId = toast.loading(`Marcando ${paymentExpense.number} como pagado...`);
    try {
      setPaymentLoading(true);
      await expensesService.updateStatus(paymentExpense.id, {
        status: 'PAID',
        paymentSource: paymentMethod,
        bankAccountId: isBankPaymentMethod(paymentMethod) ? paymentBankAccountId : undefined,
        reference: paymentReference.trim() || undefined,
      } as any);
      toast.success(`Gasto pagado${financeConnectionEnabled ? ' y enviado a Finanzas' : ''}${accountingConnectionEnabled ? ' y contabilizado' : ''}.`, { id: paymentToastId });
      setPaymentExpense(null);
      setPaymentValidationAttempted(false);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo registrar el pago del gasto', { id: paymentToastId });
    } finally {
      setPaymentLoading(false);
    }
  });

  const handleDeleteConfirm = guard('handleDeleteConfirm', async () => {
    if (!pendingDeleteId) return;
    const pendingExpense = data.find((expense) => expense.id === pendingDeleteId)
      || (localDoc?.id === pendingDeleteId ? localDoc : null)
      || (selectedExpenseDetail?.id === pendingDeleteId ? selectedExpenseDetail : null);
    if (!canDeleteExpense(pendingExpense)) return;
    setDeleteLoading(true);
    const deleteToastId = toast.loading('Eliminando gasto...');
    try {
      await expensesService.delete(pendingDeleteId);
      toast.success('Gasto eliminado correctamente', { id: deleteToastId });
      setPendingDeleteId(null);
      if (editingId === pendingDeleteId) closeExpenseEditor();
      if (selectedExpenseDetail?.id === pendingDeleteId) setSelectedExpenseDetail(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al eliminar', { id: deleteToastId });
    } finally {
      setDeleteLoading(false);
    }
  });
  const handleCancelConfirm = guard('handleCancelConfirm', async () => {
    if (!pendingCancelId) return;
    const pendingExpense = data.find((expense) => expense.id === pendingCancelId)
      || (localDoc?.id === pendingCancelId ? localDoc : null)
      || (selectedExpenseDetail?.id === pendingCancelId ? selectedExpenseDetail : null);
    const status = String(pendingExpense?.status || '').toUpperCase();
    if (!pendingExpense || !canExpensePerform(pendingExpense, 'cancel') || !['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(status)) return;
    if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
    setCancelLoading(true);
    const cancelToastId = toast.loading('Anulando gasto...');
    try {
      await expensesService.cancel(pendingCancelId, cancelReason.trim());
      toast.success('Gasto anulado; se conservó su historial', { id: cancelToastId });
      setPendingCancelId(null);
      if (editingId === pendingCancelId) closeExpenseEditor();
      if (selectedExpenseDetail?.id === pendingCancelId) setSelectedExpenseDetail(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al anular el gasto', { id: cancelToastId });
    } finally {
      setCancelLoading(false);
    }
  });
  const handleSaveDoc = guard('handleSaveDoc', async (statusToSave: 'DRAFT' | 'PENDING' = 'PENDING') => {
    const isNew = editingId === 'NEW';
    const currentStatus = String(localDoc?.status || 'DRAFT').toUpperCase();
    if (isNew ? !canPerform('PURCHASES_EXPENSES', 'create') : !canExpensePerform(localDoc, 'edit')) return;
    if (!isNew && statusToSave === 'PENDING' && currentStatus !== 'PENDING' && !canExpensePerform(localDoc, 'submit')) return;
    setExpenseValidationAttempted(true);
    if (!String(localDoc?.description || '').trim()) return toast.error('Escribe la descripción del gasto.');
    if (!localDoc?.amount || localDoc.amount <= 0) return toast.error('El monto debe ser mayor a 0');
    const enteredAmount = Number(localDoc.amount);
    if (!Number.isFinite(enteredAmount) || enteredAmount <= 0) return toast.error('El monto debe ser mayor a 0');
    const taxBreakdown = getExpenseTaxBreakdown(enteredAmount, Number(localDoc.taxAmount || 0), expenseTaxMode);
    if (!Number.isFinite(taxBreakdown.taxAmount) || taxBreakdown.taxAmount < 0 || !Number.isFinite(taxBreakdown.totalAmount)) {
      return toast.error('Ingresa un monto y un IVA válidos.');
    }
    const { totalAmount, taxAmount } = taxBreakdown;
    // Clean data (ensure numbers and remove nested objects)
    const cleanedDoc = {
      ...localDoc,
      amount: totalAmount,
      taxAmount,
      taxMode: expenseTaxMode,
      exchangeRate: Number(localDoc.exchangeRate),
      baseAmount: Number(localDoc.baseAmount),
      status: statusToSave,
    };
    delete (cleanedDoc as any).account;
    delete (cleanedDoc as any).supplier;
    delete (cleanedDoc as any).originModule;

    if (localDoc.category === 'OTRO' && !String(localDoc.categoryCustom || '').trim()) {
      return toast.error('Escribe la categoría personalizada para guardar el gasto.');
    }

    if (evidenceFile) {
      const isImage = evidenceFile.type.startsWith('image/');
      if (isImage && evidenceFile.size > MAX_EVIDENCE_IMAGE_BYTES) {
        return toast.error('La imagen original es muy pesada. Máximo 10 MB');
      }
      if (!isImage && evidenceFile.size > MAX_EVIDENCE_FILE_BYTES) {
        return toast.error('El archivo es muy pesado. Máximo 10MB');
      }
      try {
        const evidence = await storageService.uploadFile('purchase-evidence', evidenceFile, { folder: 'gastos' });
        (cleanedDoc as any).evidenceFileUrl = evidence.uri;
        (cleanedDoc as any).evidenceFileName = evidenceFile.name;
        (cleanedDoc as any).evidenceFileType = evidenceFile.type;
        (cleanedDoc as any).evidenceFileSize = evidenceFile.size;
      } catch (error: unknown) {
        return toast.apiFailure(error, 'No se pudo cargar la evidencia del gasto');
      }
    }

    const saveToastId = toast.loading(statusToSave === 'DRAFT' ? 'Guardando gasto como borrador...' : 'Guardando gasto como pendiente...');
    try {
      if (editingId === 'NEW') {
        await expensesService.create(cleanedDoc as any);
        toast.success(statusToSave === 'DRAFT' ? 'Gasto guardado como borrador' : 'Gasto registrado como pendiente', { id: saveToastId });
      } else {
        await expensesService.update(editingId!, cleanedDoc as any);
        toast.success(statusToSave === 'DRAFT' ? 'Gasto guardado como borrador' : 'Gasto guardado como pendiente', { id: saveToastId });
      }
      setEditingId(null);
      setExpenseValidationAttempted(false);
      setEvidenceFile(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al guardar el gasto', { id: saveToastId });
    }
  });

  const handleCreateCategory = async () => {
    if (!canCreateExpenseCategory || !canCreateCategoryInline) return;
    const payload = {
      code: categoryForm.code.trim(),
      name: categoryForm.name.trim(),
      accountId: categoryForm.accountId,
      description: categoryForm.description.trim() || undefined,
      isActive: true,
    };
    if (!payload.code || !payload.name || !payload.accountId) {
      toast.error('Completa el código, el nombre y la cuenta contable');
      return;
    }

    const actionToken = beginNotificationAction();
    setCategorySaving(true);
    try {
      const response: any = await contabilidadService.createExpenseCategory(payload);
      const created = response?.data?.data ?? response?.data ?? response;
      if (!created?.id) throw new Error('La categoría se creó sin devolver su identificador');
      const categoryName = String(created.name || payload.name);
      setExpenseCategories((current) => [
        ...current.filter((category) => category.id !== created.id),
        { ...created, name: categoryName, isActive: true },
      ]);
      setLocalDoc((current) => current ? {
        ...current,
        category: categoryName.toUpperCase(),
        expenseCategoryId: String(created.id),
      } : current);
      setCategoryDialogOpen(false);
      setCategoryForm({ code: '', name: '', accountId: '', description: '' });
      void queryClient.invalidateQueries({ queryKey: ['purchases', 'expense-categories-catalog'] });
      toast.success('Categoría creada y seleccionada');
      completeNotificationAction(actionToken);
    } catch (error: any) {
      failNotificationAction(actionToken);
      const message = error?.response?.data?.message || error?.message || 'No se pudo crear la categoría';
      toast.error(String(Array.isArray(message) ? message[0] : message));
    } finally {
      setCategorySaving(false);
    }
  };

  const applyVoiceExpense = (draft: VoiceExpenseDraft) => {
    setLocalDoc((current) => current ? {
      ...current,
      description: draft.description,
      amount: draft.amount || 0,
      paymentSource: draft.paymentSource || current.paymentSource || 'CASH',
      paidTo: draft.paidTo || current.paidTo || '',
      category: draft.category,
      categoryCustom: draft.categoryCustom || current.categoryCustom || '',
    } : current);
  };

  const handleDownloadExpensePdf = async (expense: Expense, format: PdfDownloadFormat = 'configured') => {
    if (!canExpensePerform(expense, 'export')) return;
    const exportToastId = toast.loading('Generando PDF del gasto...');
    try {
      await generatePurchaseRecordPDF({
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.expense',
        document: {
          title: 'Gasto',
          number: String(expense.number || expense.id),
          date: expense.date ? formatDateEs(expense.date) : undefined,
          status: statusOpts.find((option) => option.value === String(expense.status || '').toUpperCase())?.label || expense.status,
          supplier: expense.supplier?.name || expense.paidTo || 'Sin proveedor',
          fields: [
            { label: 'Categoría', value: expenseCategoryLabel(expense.category, expense.categoryCustom) },
            { label: 'Fuente de pago', value: paymentSourceLabel(expense.paymentSource) },
            { label: 'Referencia', value: expense.reference || '—' },
          ],
          totals: [
            { label: 'Base antes de IVA', value: formatConvertedAmount(Math.max(0, Number(expense.amount || 0) - Number(expense.taxAmount || 0)), expense.currency, expense.exchangeRate) },
            { label: 'IVA', value: formatConvertedAmount(Number(expense.taxAmount || 0), expense.currency, expense.exchangeRate) },
            { label: 'Descuento', value: formatConvertedAmount(0, expense.currency, expense.exchangeRate) },
          ],
          total: formatConvertedAmount(Number(expense.amount || 0), expense.currency, expense.exchangeRate),
          totalLabel: 'Monto',
          lines: [{
            description: expense.description || 'Gasto',
            quantity: 1,
            unitPrice: String(String(expense.category || '').toUpperCase() === 'OTRO' ? expense.categoryCustom || 'OTRO' : expense.category || '—'),
            total: formatConvertedAmount(Number(expense.amount || 0), expense.currency, expense.exchangeRate),
          }],
          notes: expense.notes,
        },
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el PDF', { id: exportToastId });
    }
  };

  if (editingId && localDoc) {
    const isNew = editingId === 'NEW';
    const isPaidLocked = !isNew && String(localDoc.status || '').toUpperCase() === 'PAID';
    const currentStatus = String(localDoc.status || 'DRAFT').toUpperCase();
    const canSaveExpense = isNew ? canPerform('PURCHASES_EXPENSES', 'create') : canExpensePerform(localDoc, 'edit');
    const canSavePending = canSaveExpense && (isNew || currentStatus === 'PENDING' || canExpensePerform(localDoc, 'submit'));
    const canMutate = canSaveExpense && !isPaidLocked;
    const enteredAmount = Number(localDoc.amount || 0);
    const taxBreakdown = getExpenseTaxBreakdown(enteredAmount, Number(localDoc.taxAmount || 0), expenseTaxMode);
    const amountLabel = expenseTaxMode === 'INCLUDED_15'
      ? 'Monto ingresado (ya incluye IVA)'
      : expenseTaxMode === 'NONE'
        ? 'Monto del gasto'
        : 'Monto antes de IVA';
    return (
      <div className="min-w-0 max-w-full space-y-6 overflow-x-hidden animate-in slide-in-from-right duration-300" data-tour="purchases-form-title">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" onClick={closeExpenseEditor} className="rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div>
              <h2 className="nh-module-title">{isNew ? 'Registrar Gasto' : 'Editar Gasto'}</h2>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Detalle de transacción</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end sm:gap-3" data-tour="purchases-form-actions">
            <PurchaseViewTutorial view="expenses" context="form" />
             {!isNew && ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(currentStatus) && canExpensePerform(localDoc, 'cancel') && (
                <Button variant="outline" className="rounded-xl border-rose-500/50 text-rose-500 hover:bg-rose-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={() => setPendingCancelId(editingId)}>
                  <Ban className="size-3 mr-2" /> Anular
                </Button>
             )}
             {!isNew && canDeleteExpense(localDoc) && (
                <Button variant="outline" className="rounded-xl border-rose-500/30 text-rose-500 hover:bg-rose-700 hover:text-white font-black uppercase text-[10px] tracking-widest px-4"
                  onClick={() => setPendingDeleteId(editingId)}>
                  <Trash2 className="size-3 mr-2" /> Eliminar borrador
                </Button>
             )}
            {isPaidLocked && (
              <div className="flex w-full items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 px-4 py-2 text-[10px] font-black uppercase tracking-widest text-emerald-600 sm:w-auto">
                <Lock className="size-3.5" /> Gasto pagado y contabilizado · Solo lectura
              </div>
            )}
            {canMutate && (
              <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                <Button variant="outline" onClick={() => handleSaveDoc('DRAFT')} className="flex-1 rounded-xl px-4 font-black uppercase text-[10px] tracking-widest sm:flex-none">
                  Guardar borrador
                </Button>
                {canSavePending && <Button onClick={() => handleSaveDoc('PENDING')} className="flex-1 rounded-xl bg-primary px-5 font-black uppercase text-[10px] tracking-widest text-primary-foreground shadow-xl shadow-primary/20 sm:flex-none">
                  Guardar pendiente
                </Button>}
              </div>
            )}
          </div>
        </div>

        {canMutate && <div className="mb-4"><VoiceExpenseComposer disabled={isPaidLocked} onApply={applyVoiceExpense} /></div>}

        <div className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="min-w-0 rounded-2xl border-border/50" data-tour="purchases-form-data">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información del Gasto</p>
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label htmlFor="expense-description" required className="text-[10px] text-muted-foreground mb-1">Descripción / Concepto</Label>
                    <Input 
                      id="expense-description"
                      disabled={!canMutate}
                      required
                      aria-invalid={expenseValidationAttempted && !String(localDoc.description || '').trim()}
                      aria-describedby={expenseValidationAttempted && !String(localDoc.description || '').trim() ? 'expense-description-error' : undefined}
                      value={localDoc.description || ''} 
                      onChange={(e) => setLocalDoc({ ...localDoc, description: e.target.value })} 
                      className="h-8 text-xs font-bold" 
                      placeholder="Ej. Pago de internet mensual" 
                    />
                    {expenseValidationAttempted && !String(localDoc.description || '').trim() && <p id="expense-description-error" role="alert" className="mt-1 text-[10px] text-destructive">Escribe la descripción del gasto.</p>}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] text-muted-foreground mb-1">Categoría</p>
                    <div className="flex min-w-0 items-center gap-1">
                      <Select
                        disabled={!canMutate}
                        value={String(localDoc.category || 'OPERATIVO').toUpperCase()}
                        onValueChange={(cat) => {
                          const matched = expenseCategories.find((category) => String(category.name || '').toUpperCase() === cat);
                          setLocalDoc({ ...localDoc, category: matched?.name?.toUpperCase() || cat, expenseCategoryId: matched?.id || '' });
                        }}
                      >
                        <SelectTrigger className="h-8 min-w-0 flex-1 text-xs uppercase"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="OPERATIVO">Operativo</SelectItem>
                          <SelectItem value="ADMINISTRATIVO">Administrativo</SelectItem>
                          <SelectItem value="VENTAS">Ventas / Marketing</SelectItem>
                          <SelectItem value="FINANCIERO">Financiero</SelectItem>
                          <SelectItem value="OTRO">Otro</SelectItem>
                          {expenseCategories
                            .filter((category) => !['OPERATIVO', 'ADMINISTRATIVO', 'VENTAS', 'FINANCIERO', 'OTRO'].includes(String(category.name || '').toUpperCase()))
                            .map((category) => <SelectItem key={category.id} value={String(category.name).toUpperCase()}>{category.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {canCreateCategoryInline && <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                        title={accountCatalogLoading ? 'Cargando cuentas contables…' : expenseCategoryAccounts.length ? 'Agregar categoría de gasto' : 'No hay cuentas contables disponibles'}
                        aria-label="Agregar categoría de gasto"
                        disabled={!canMutate || accountCatalogLoading || expenseCategoryAccounts.length === 0}
                        onClick={() => {
                          setCategoryForm({ code: '', name: '', accountId: '', description: '' });
                          setCategoryDialogOpen(true);
                        }}
                      ><Plus className="size-4" /></Button>}
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Fecha del Gasto</p>
                    <Input 
                      disabled={!canMutate}
                      type="date" 
                      value={localDoc.date ? new Date(localDoc.date).toISOString().split('T')[0] : ''} 
                      onChange={(e) => setLocalDoc({ ...localDoc, date: new Date(e.target.value).toISOString() })} 
                      className="h-8 text-xs" 
                    />
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Proveedor (Opcional)</p>
                    <Combobox
                      disabled={!canMutate}
                      options={suppliers
                        .filter(s => (s.status || '').toUpperCase() === 'ACTIVE' || s.id === localDoc.supplierId)
                        .map(s => ({ label: s.name, value: s.id, description: (s.code ? `[${s.code}] ` : '') + (s.phone || 'Sin teléfono') }))}
                      value={localDoc.supplierId || ''}
                      onChange={(val) => {
                        const supplier = suppliers.find((item) => item.id === val);
                        setLocalDoc({ ...localDoc, supplierId: val, paidTo: supplier?.name || '' });
                      }}
                      placeholder="Asignar a un proveedor (opcional)"
                    />
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Pagado a</p>
                    <Input
                      disabled={!canMutate}
                      readOnly={Boolean(localDoc.supplierId)}
                      value={suppliers.find((supplier) => supplier.id === localDoc.supplierId)?.name || localDoc.paidTo || ''}
                      onChange={(e) => setLocalDoc({ ...localDoc, paidTo: e.target.value })}
                      className="h-8 text-xs"
                      placeholder={localDoc.supplierId ? 'Nombre del proveedor seleccionado' : 'Nombre de persona o proveedor'}
                    />
                  </div>
                  {String(localDoc.category || '').toUpperCase() === 'OTRO' && (
                    <div>
                      <Label htmlFor="expense-category-custom" required className="text-[10px] text-muted-foreground mb-1">Categoría personalizada</Label>
                      <Input
                        id="expense-category-custom"
                        disabled={!canMutate}
                        required
                        aria-invalid={expenseValidationAttempted && !String(localDoc.categoryCustom || '').trim()}
                        aria-describedby={expenseValidationAttempted && !String(localDoc.categoryCustom || '').trim() ? 'expense-category-custom-error' : undefined}
                        value={localDoc.categoryCustom || ''}
                        onChange={(e) => setLocalDoc({ ...localDoc, categoryCustom: e.target.value })}
                        className="h-8 text-xs"
                        placeholder="Ej. Mantenimiento externo"
                      />
                      {expenseValidationAttempted && !String(localDoc.categoryCustom || '').trim() && <p id="expense-category-custom-error" role="alert" className="mt-1 text-[10px] text-destructive">Escribe la categoría personalizada para guardar el gasto.</p>}
                    </div>
                  )}
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Referencia (Factura/Recibo)</p>
                    <Input 
                      disabled={!canMutate}
                      value={localDoc.reference || ''} 
                      onChange={(e) => setLocalDoc({ ...localDoc, reference: e.target.value })} 
                      className="h-8 text-xs" 
                      placeholder="N° Comprobante" 
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] text-muted-foreground mb-1">Adjuntar evidencia (PDF, imagen, XLSX)</p>
                    <Input
                      disabled={!canMutate}
                      type="file"
                      accept=".pdf,.xlsx,.xls,image/*"
                      onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                      className="h-8 text-xs"
                    />
                    <p className="mt-1 text-[10px] text-muted-foreground">Imágenes originales max 10 MB; se optimizan. Otros archivos max 10 MB.</p>
                    {(evidenceFile || localDoc.evidenceFileName) && (
                      <div className="mt-1 flex items-center gap-1 text-[10px] font-bold text-primary">
                        <FileText className="size-3" />
                        {evidenceFile?.name || localDoc.evidenceFileName}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="w-full min-w-0 rounded-2xl border-border/50" data-tour="purchases-form-summary">
            <CardContent className="p-6 flex flex-col justify-center h-full space-y-4">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Valor del Gasto</p>
              <div className="space-y-4">
                <div className="grid min-w-0 grid-cols-[minmax(6.5rem,20%)_minmax(0,1fr)] items-end gap-3 border-b border-border/50 pb-4">
                   <div className="min-w-0">
                      <CurrencySelector
                        value={localDoc.currency || baseCurrency}
                        baseCurrency={baseCurrency}
                        exchangeRate={globalRate}
                        label="Moneda"
                        ariaLabel="Moneda del gasto"
                        hideExchangeRate
                        rateDecimals={2}
                        disabled={!canMutate}
                        onChange={(nextCurrency) => setLocalDoc({ ...localDoc, currency: nextCurrency, exchangeRate: nextCurrency === baseCurrency ? 1 : globalRate } as any)}
                      />
                   </div>
                   <div className="min-w-0">
                      <Label htmlFor="expense-amount" required className="text-[10px] text-muted-foreground mb-1">{amountLabel}</Label>
                      <Input 
                        id="expense-amount"
                        disabled={!canMutate}
                        required
                        aria-invalid={expenseValidationAttempted && !(Number(localDoc.amount) > 0)}
                        aria-describedby={expenseValidationAttempted && !(Number(localDoc.amount) > 0) ? 'expense-amount-error' : undefined}
                        type="text"
                        inputMode="decimal"
                        min="0" 
                        value={Number(localDoc.amount || 0) === 0 ? '' : formatDecimalInput(localDoc.amount)}
                        onChange={(e) => {
                          const amount = Number(normalizeDecimalInput(e.target.value) || 0);
                          setLocalDoc({
                            ...localDoc,
                            amount: normalizeDecimalInput(e.target.value) as any,
                            ...(['INCLUDED_15', 'ADDED_15'].includes(expenseTaxMode) ? {
                              taxAmount: expenseTaxMode === 'INCLUDED_15' ? calculateIncludedVat(amount) : calculateAddedVat(amount),
                              taxMode: expenseTaxMode,
                            } : {}),
                          });
                        }}
                        className="h-9 w-full text-right text-lg font-black text-foreground"
                        placeholder="0.00" currencyPrecision />
                      {expenseValidationAttempted && !(Number(localDoc.amount) > 0) && <p id="expense-amount-error" role="alert" className="mt-1 self-end text-[10px] text-destructive">Ingresa un monto mayor que cero.</p>}
                   </div>
                </div>

                <ExpenseVatFields
                  idPrefix="expense"
                  amount={Number(localDoc.amount || 0)}
                  taxAmount={Number(localDoc.taxAmount || 0)}
                  mode={expenseTaxMode}
                  disabled={!canMutate}
                  attempted={expenseValidationAttempted}
                  onChange={(mode, taxAmount) => {
                    setExpenseTaxMode(mode);
                    setLocalDoc({ ...localDoc, taxMode: mode, taxAmount });
                  }}
                  onTaxAmountChange={(taxAmount) => setLocalDoc({ ...localDoc, taxAmount })}
                />

                <div className="grid grid-cols-2 gap-2 text-sm">
                  <span className="text-muted-foreground">Base antes de IVA</span>
                  <span className="text-right font-bold tabular-nums">{formatCurrencyAmount(taxBreakdown.baseAmount, localDoc.currency || baseCurrency)}</span>
                  <span className="text-muted-foreground">IVA</span>
                  <span className="text-right font-bold tabular-nums">{formatCurrencyAmount(taxBreakdown.taxAmount, localDoc.currency || baseCurrency)}</span>
                  <span className="font-black">Total del gasto</span>
                  <span className="text-right font-black tabular-nums text-foreground">{formatCurrencyAmount(taxBreakdown.totalAmount, localDoc.currency || baseCurrency)}</span>
                </div>

                {displayMode !== 'ORIGINAL' && <div className="flex justify-between items-center text-base pt-2">
                  <span className="font-black uppercase text-xs tracking-widest">Equivalente Estimado</span>
                  <span className="font-black text-muted-foreground tabular-nums text-right">
                      {(() => {
                        const equivalent = equivalentInOtherCurrency(taxBreakdown.totalAmount, localDoc.currency, localDoc.exchangeRate, globalRate);
                        return formatCurrencyAmount(equivalent.amount, equivalent.currency);
                      })()}
                  </span>
                </div>}
              </div>
            </CardContent>
          </Card>
        </div>
        <Dialog open={categoryDialogOpen} onOpenChange={(open) => { if (!categorySaving) setCategoryDialogOpen(open); }}>
          <DialogContent className="w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] !max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle>Nueva categoría de gasto</DialogTitle>
              <DialogDescription>Vincula la categoría con una cuenta contable para reutilizarla en tus gastos y en Contabilidad.</DialogDescription>
            </DialogHeader>
            <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void handleCreateCategory(); }}>
              <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="expense-category-code">Código *</Label>
                  <Input id="expense-category-code" value={categoryForm.code} onChange={(event) => setCategoryForm((current) => ({ ...current, code: event.target.value }))} placeholder="Ej. CAT-001" maxLength={40} />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="expense-category-name">Nombre *</Label>
                  <Input id="expense-category-name" value={categoryForm.name} onChange={(event) => setCategoryForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ej. Servicios básicos" maxLength={120} />
                </div>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="expense-category-account">Cuenta contable *</Label>
                <Select value={categoryForm.accountId} onValueChange={(accountId) => setCategoryForm((current) => ({ ...current, accountId }))}>
                  <SelectTrigger id="expense-category-account" className="w-full"><SelectValue placeholder="Seleccionar cuenta" /></SelectTrigger>
                  <SelectContent className="max-h-64 overflow-y-auto">
                    {expenseCategoryAccounts.map((account) => <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="expense-category-description">Descripción (opcional)</Label>
                <Input id="expense-category-description" value={categoryForm.description} onChange={(event) => setCategoryForm((current) => ({ ...current, description: event.target.value }))} placeholder="Descripción de la categoría" maxLength={240} />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" disabled={categorySaving} onClick={() => setCategoryDialogOpen(false)}>Cancelar</Button>
                <Button type="submit" disabled={categorySaving || !categoryForm.code.trim() || !categoryForm.name.trim() || !categoryForm.accountId}>
                  {categorySaving ? 'Creando…' : 'Crear y seleccionar'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  const toDisplayAmount = (amount: number, currency?: string, rate?: number) => valuationMode === 'CURRENT'
    ? convertCurrentAmount(amount, currency)
    : convertAmount(amount, currency, rate || globalRate);
  const monthlyTotalInDisplayCurrency = summaryMonthlyGroups
    .reduce((acc, group) => acc + toDisplayAmount(group.amount, group.currency, group.exchangeRate), 0);
  const originalMonthlyAmounts = summarizeAmountsByCurrency(
    summaryMonthlyGroups,
    (group) => group.amount,
    (group) => group.currency,
    baseCurrency,
  );

  const kpis = [
    { key: 'all', title: 'Gastos Operativos', value: hasExpenseSummary ? countSummaryRows() : '—', icon: Wallet, color: 'text-blue-500', bg: 'bg-blue-500/10', interactive: true },
    { key: 'draft', title: 'Borradores', value: hasExpenseSummary ? countSummaryRows('DRAFT') : '—', icon: FileText, color: 'text-primary', bg: 'bg-primary/10', interactive: true },
    { key: 'pending', title: 'Pendientes', value: hasExpenseSummary ? countSummaryRows('PENDING') : '—', icon: Clock, color: 'text-primary', bg: 'bg-primary/10', interactive: true },
    { key: 'category', title: 'Por Categoría', value: hasExpenseSummary ? categoryCount : '—', icon: Tag, color: 'text-purple-500', bg: 'bg-purple-500/10', interactive: true },
  ];

  const detailExpense = selectedExpenseDetail ? data.find((x) => x.id === selectedExpenseDetail.id) || selectedExpenseDetail : null;
  const buildExpensePanel = (expense: Expense): SalesDocumentPanelData => ({
    id: expense.id,
    number: String(expense.number || expense.id),
    title: 'Gasto',
    customerName: expense.supplier?.name || expense.paidTo || 'Sin proveedor',
    hideCustomer: true,
    status: String(expense.status || 'DRAFT').toUpperCase(),
    totalLabel: formatConvertedAmount(Number(expense.amount || 0), expense.currency, expense.exchangeRate),
    sourceCurrency: expense.currency,
    sourceExchangeRate: expense.exchangeRate,
    summaryDetails: [
      { label: 'Categoría', value: expenseCategoryLabel(expense.category, expense.categoryCustom) },
      { label: 'Método', value: paymentSourceLabel(expense.paymentSource) },
      { label: 'Base antes de IVA', value: formatConvertedAmount(Math.max(0, Number(expense.amount || 0) - Number(expense.taxAmount || 0)), expense.currency, expense.exchangeRate) },
      { label: 'IVA acreditable', value: formatConvertedAmount(Number(expense.taxAmount || 0), expense.currency, expense.exchangeRate) },
    ],
    metadata: [
      { label: 'Fecha', value: expense.date ? `${formatDateEs(expense.date)}${expense.time ? ` · ${expense.time}` : ''}` : 'No disponible' },
      { label: 'Proveedor', value: expense.supplier?.name || expense.paidTo || 'No disponible' },
      { label: 'Referencia', value: expense.reference || 'No disponible' },
      { label: 'Moneda', value: String(expense.currency || baseCurrency).toUpperCase() },
    ],
    lines: [{ id: expense.id, description: expense.description || 'Gasto sin descripción', quantity: 1, totalLabel: formatConvertedAmount(Number(expense.amount || 0), expense.currency, expense.exchangeRate) }],
    notes: expense.notes,
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div><div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Gastos</h2><PurchaseViewTutorial view="expenses" /></div></div>
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={Boolean(summaryLoading)}>
        <KpiSummaryNotice loading={summaryLoading} error={summaryError} />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {!hasExpenseSummary ? <PurchaseKpiCard title="Total del Mes" value="—" icon={TrendingDown} color="text-rose-500" bg="bg-rose-500/10" /> : displayMode === 'ORIGINAL'
          ? originalMonthlyAmounts.map((summary) => <PurchaseKpiCard key={`month-${summary.currency}`} title={`Total del Mes (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} icon={TrendingDown} color="text-rose-500" bg="bg-rose-500/10" />)
          : <PurchaseKpiCard title={`Total del Mes (${displayCurrency}${valuationModeSuffix})`} value={formatCurrentAmount(monthlyTotalInDisplayCurrency, displayCurrency)} icon={TrendingDown} color="text-rose-500" bg="bg-rose-500/10" />}
        {kpis.map((k, i) => {
          const isActive =
            (k.key === 'all' && activeKpiFilter.type === 'none') ||
            (k.key === 'pending' && activeKpiFilter.type === 'pending') ||
            (k.key === 'draft' && activeKpiFilter.type === 'draft') ||
            (k.key === 'category' && activeKpiFilter.type === 'category');
          return (
          <PurchaseKpiCard
            key={i}
            title={k.title}
            value={k.value}
            icon={k.icon}
            color={k.color}
            bg={k.bg}
            kind={k.interactive ? 'filter' : 'indicator'}
            active={isActive}
            onClick={k.interactive ? () => {
              if (!k.interactive) return;
              if (k.key === 'all') {
                setActiveKpiFilter({ type: 'none' });
                return;
              }
              if (k.key === 'pending') {
                setActiveKpiFilter(prev => prev.type === 'pending' ? { type: 'none' } : { type: 'pending' });
                return;
              }
              if (k.key === 'draft') {
                setActiveKpiFilter(prev => prev.type === 'draft' ? { type: 'none' } : { type: 'draft' });
                return;
              }
              if (k.key === 'category') {
                const fallbackCategory = selectedCategory || uniqueCategories[0] || '';
                if (!fallbackCategory) return;
                setSelectedCategory(fallbackCategory);
                setActiveKpiFilter(prev =>
                  prev.type === 'category' ? { type: 'none' } : { type: 'category', category: fallbackCategory },
                );
              }
            } : undefined}
          />
        )})}
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          dataTourId="purchases-list-actions"
          searchPlaceholder="Buscar gasto..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="gastos"
          preferenceKey="purchases.expenses"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
          filterActive={activeKpiFilter.type !== 'none' || datePreset !== 'all' || layoutMode !== 'table'}
          filters={<>
            <Select
              value={activeKpiFilter.type === 'none' ? 'all' : activeKpiFilter.type}
              onValueChange={(value) => {
                if (value === 'all') setActiveKpiFilter({ type: 'none' });
                else if (value === 'draft') setActiveKpiFilter({ type: 'draft' });
                else if (value === 'pending') setActiveKpiFilter({ type: 'pending' });
                else if (value === 'category') {
                  const category = selectedCategory || uniqueCategories[0];
                  if (category) { setSelectedCategory(category); setActiveKpiFilter({ type: 'category', category }); }
                }
              }}
            >
              <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Estado o categoría" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los gastos</SelectItem>
                <SelectItem value="draft">Borradores</SelectItem>
                <SelectItem value="pending">Pendientes</SelectItem>
                <SelectItem value="category" disabled={!uniqueCategories.length}>Por categoría</SelectItem>
              </SelectContent>
            </Select>
            {activeKpiFilter.type === 'category' && <Select value={selectedCategory} onValueChange={(category) => { setSelectedCategory(category); setActiveKpiFilter({ type: 'category', category }); }}>
              <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Categoría" /></SelectTrigger>
              <SelectContent>{uniqueCategories.map((category) => <SelectItem key={category} value={category}>{category}</SelectItem>)}</SelectContent>
            </Select>}
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant={datePreset === 'range' ? 'secondary' : 'outline'} className="h-10 min-w-0 justify-start gap-2 rounded-xl text-xs">
                  <CalendarRange className="size-4" />
                  {datePreset === 'range' && appliedRange ? `${appliedRange.from} → ${appliedRange.to}` : 'Rango de fechas'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-3" align="start">
                <div className="space-y-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="space-y-1"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Desde</p><DateField value={rangeFrom} onChange={setRangeFrom} maxDate={rangeTo || undefined} className="h-9 w-full text-xs sm:w-40" placeholder="Fecha desde" title="Fecha desde" /></div>
                    <div className="space-y-1"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Hasta</p><DateField value={rangeTo} onChange={setRangeTo} minDate={rangeFrom || undefined} className="h-9 w-full text-xs sm:w-40" placeholder="Fecha hasta" title="Fecha hasta" /></div>
                  </div>
                  <Button type="button" className="h-9 w-full rounded-xl text-[10px] font-black uppercase tracking-widest" disabled={!rangeFrom || !rangeTo || rangeFrom > rangeTo} onClick={() => { setAppliedRange({ from: rangeFrom, to: rangeTo }); setDatePreset('range'); }}>Aplicar rango</Button>
                </div>
              </PopoverContent>
            </Popover>
            {datePreset !== 'all' && <Button type="button" variant="outline" className="h-10 rounded-xl text-xs" onClick={() => { setDatePreset('all'); setAppliedRange(null); setRangeFrom(''); setRangeTo(''); }}>Limpiar fechas</Button>}
            {activeKpiFilter.type !== 'none' && <Button type="button" variant="outline" className="h-10 rounded-xl text-xs" onClick={() => setActiveKpiFilter({ type: 'none' })}>Limpiar filtro</Button>}
            <ViewLayoutSelect preferenceKey="purchases.expenses" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de gastos" />
          </>}
          notificationAction={purchaseAlert && <PurchaseAlertsButton alert={purchaseAlert} onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          moreOptions={<>
            {canExportExpenseList && <PdfDownloadButton asSubmenu label="Exportar" includePageSizes includeRoll={false} scopeSelector={{ pageCount: filteredData.length, totalCount: pagination?.total || filteredData.length }} onDownload={(format, scope) => void handleExportListPdf(format, scope)} onExcel={() => void handleExportExcel()} />}
            {canPerform('PURCHASES_EXPENSES', 'import') && <DropdownMenuItem onSelect={() => { setExpenseImportPreviewOpen(false); setImportOpen(true); setImportResult(null); setImportFile(null); setParsedImportRows([]); setExpenseImportPreview(null); setExpenseImportPreviewStale(false); setExpenseImportAttemptId(null); }}><Upload className="size-4" /> Importar</DropdownMenuItem>}
          </>}
          createAction={canPerform('PURCHASES_EXPENSES', 'create') && <Button onClick={() => openExpenseEditor('NEW')} className="h-10 gap-2 rounded-xl px-4 text-[10px] font-black uppercase tracking-widest"><Plus className="size-4" /> Registrar Gasto</Button>}
        />
        <div className="min-w-0">
          <div className="min-w-0">
        <EditableDataTable preferenceKey="purchases.expenses" showColumnVisibility={false} applySavedColumnVisibility data={filteredData} columns={columns} onRowUpdate={handleUpdate} showRowEditAction={false} isLoading={loading} pagination={pagination} layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'} highlightedRowId={highlightedAlertId} canEditRow={(row) => canExpensePerform(row, 'edit')} showSelection={filteredData.some((row) => canDeleteExpense(row))} isRowSelectable={(row) => canDeleteExpense(row)} onRowClick={(row) => setSelectedExpenseDetail(row)}
          onBulkDelete={filteredData.some((row) => canDeleteExpense(row)) ? async (ids) => {
            const deleteToastId = toast.loading(`Eliminando ${ids.length} borrador${ids.length === 1 ? '' : 'es'}...`);
            try {
              const selectedRows = ids.map((id) => filteredData.find((expense) => expense.id === id));
              if (selectedRows.some((row) => !canDeleteExpense(row))) {
                throw new Error('Solo se pueden eliminar borradores permitidos por tu rol');
              }
              for (const id of ids) {
                if (String(id).startsWith('new-')) continue;
                await expensesService.delete(id as string);
              }
              toast.success('Borradores eliminados', { id: deleteToastId });
              onRefresh();
            } catch (e: any) {
              toast.error(e?.response?.data?.message || e?.message || 'Error al eliminar', { id: deleteToastId });
            }
          } : undefined}
          actions={(row) => (
            <div className="flex items-center gap-1">
              <Button title="Ver detalle completo" aria-label="Ver detalle completo del gasto" variant="ghost" size="icon" className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={(event) => { event.stopPropagation(); setSelectedExpenseDetail(null); openExpenseEditor(row.id); }}><Eye className="size-4" /></Button>
              {canExpensePerform(row, 'edit') && ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(String(row.status || '').toUpperCase()) && (
                <Button title="Editar gasto" aria-label="Editar gasto" variant="ghost" size="icon" className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary" onClick={(event) => { event.stopPropagation(); openExpenseEditor(row.id); }}><Pencil className="size-4" /></Button>
              )}
              {canExpensePerform(row, 'submit') && String(row.status || '').toUpperCase() === 'DRAFT' && (
                <Button type="button" title="Cambiar a pendiente" aria-label="Cambiar gasto a pendiente" variant="ghost" size="icon" className="size-8 rounded-lg text-amber-600 hover:bg-amber-500/10 hover:text-amber-700" onClick={() => { void handleStatusAction(row, 'PENDING'); }}><Send className="size-4" /></Button>
              )}
              {canExpensePerform(row, 'pay') && String(row.status || '').toUpperCase() === 'PENDING' && (
                <Button type="button" title="Registrar pago" aria-label="Registrar pago del gasto" variant="ghost" size="icon" className="size-8 rounded-lg text-emerald-600 hover:bg-emerald-500/10 hover:text-emerald-700" onClick={() => openPaymentDialog(row)}><CircleDollarSign className="size-4" /></Button>
              )}
              {canExpensePerform(row, 'cancel') && ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(String(row.status || '').toUpperCase()) && (
                <Button type="button" title="Anular gasto" aria-label="Anular gasto y conservar historial" variant="ghost" size="icon" className="size-8 rounded-lg text-rose-500 hover:bg-rose-500/10 hover:text-rose-700" onClick={() => setPendingCancelId(row.id)}><Ban className="size-4" /></Button>
              )}
              {canDeleteExpense(row) && (
                <Button type="button" title="Eliminar borrador" aria-label="Eliminar borrador de gasto" variant="ghost" size="icon" className="size-8 rounded-lg text-rose-500 hover:bg-rose-500/10 hover:text-rose-700" onClick={() => setPendingDeleteId(row.id)}><Trash2 className="size-4" /></Button>
              )}
            </div>
          )}
        />
        </div>
        <SalesDocumentDetailSheet
          document={detailExpense ? buildExpensePanel(detailExpense) : null}
          entity="EXPENSE"
          open={Boolean(detailExpense)}
          onClose={() => setSelectedExpenseDetail(null)}
          extraActions={detailExpense && (() => {
            const status = String(detailExpense.status || '').toUpperCase();
            return <>
              {canExpensePerform(detailExpense, 'edit') && ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(status) && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => { setSelectedExpenseDetail(null); openExpenseEditor(detailExpense.id); }}><Pencil className="size-4" /> Editar</Button>}
              {canExpensePerform(detailExpense, 'submit') && status === 'DRAFT' && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-amber-600" onClick={() => void handleStatusAction(detailExpense, 'PENDING')}><Send className="size-4" /> Enviar a pendientes</Button>}
              {canExpensePerform(detailExpense, 'pay') && status === 'PENDING' && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-emerald-600" onClick={() => { setSelectedExpenseDetail(null); openPaymentDialog(detailExpense); }}><CircleDollarSign className="size-4" /> Registrar pago</Button>}
              {canExpensePerform(detailExpense, 'cancel') && ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED'].includes(status) && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-rose-500" onClick={() => setPendingCancelId(detailExpense.id)}><Ban className="size-4" /> Anular</Button>}
              {canDeleteExpense(detailExpense) && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-rose-500" onClick={() => setPendingDeleteId(detailExpense.id)}><Trash2 className="size-4" /> Eliminar borrador</Button>}
            </>;
          })()}
          onDownloadPdf={detailExpense && canExpensePerform(detailExpense, 'export') ? (format) => detailExpense ? void handleDownloadExpensePdf(detailExpense, format) : undefined : undefined}
        />
        </div>
        <ConfirmDialog
          open={!!pendingDeleteId}
          onOpenChange={(open) => !open && setPendingDeleteId(null)}
          title="Eliminar borrador de gasto"
          description="Esta acción elimina físicamente el borrador. Los gastos con historial o en otro estado se deben anular."
          confirmLabel="Eliminar borrador"
          onConfirm={handleDeleteConfirm}
          loading={deleteLoading}
        />

        <ConfirmDialog
          open={!!pendingCancelId}
          onOpenChange={(open) => { if (!open && !cancelLoading) { setPendingCancelId(null); setCancelReason(''); setCancelReasonAttempted(false); } }}
          title="Anular gasto"
          description="El registro y su historial se conservarán. El sistema revertirá los efectos que correspondan al estado actual del gasto."
          confirmLabel="Anular gasto"
          onConfirm={handleCancelConfirm}
          loading={cancelLoading}
          children={<RequiredReasonField id="purchase-expense-cancel-reason" label="Motivo de anulación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} />}
        />

        <Dialog open={Boolean(paymentExpense && canExpensePerform(paymentExpense, 'pay'))} onOpenChange={(open) => { if (!open && !paymentLoading) { setPaymentExpense(null); setPaymentValidationAttempted(false); } }}>
          <DialogContent className="w-[calc(100%-2rem)] !max-w-xl rounded-3xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 nh-module-title">
                <CircleDollarSign className="size-5 text-primary" /> Registrar pago del gasto
              </DialogTitle>
              <DialogDescription>
                El gasto quedará pagado, contabilizado con las cuentas configuradas y visible en Finanzas con su detalle.
              </DialogDescription>
            </DialogHeader>
            {paymentExpense && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{paymentExpense.number}</p>
                  <p className="mt-1 text-sm font-bold text-foreground">{paymentExpense.description}</p>
                  <p className="mt-2 text-2xl font-black text-primary">{formatConvertedAmount(Number(paymentExpense.amount || 0), paymentExpense.currency, paymentExpense.exchangeRate)}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Método de pago</p>
                    <Select value={paymentMethod} onValueChange={(nextMethod) => { const method = nextMethod as typeof paymentMethod; setPaymentMethod(method); if (!requiresPaymentReference(method)) setPaymentReference(''); if (!isBankPaymentMethod(method)) setPaymentBankAccountId(''); }}>
                      <SelectTrigger className="h-10 text-xs font-bold uppercase"><SelectValue /></SelectTrigger>
                      <SelectContent>{paymentMethodOptions.map((method) => <SelectItem key={method.value} value={method.value}>{method.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {isBankPaymentMethod(paymentMethod) && (accountingConnectionEnabled || financeConnectionEnabled) && <BankAccountSelect currency={paymentExpense.currency} value={paymentBankAccountId} onChange={setPaymentBankAccountId} label={accountingConnectionEnabled ? "Cuenta bancaria que realiza el pago" : "Banco opcional para el movimiento financiero"} required={accountingConnectionEnabled} invalid={paymentValidationAttempted && accountingConnectionEnabled && !paymentBankAccountId} errorMessage="Selecciona la cuenta bancaria que realizará el pago." className="sm:col-span-2" />}
                  {hasPaymentReferenceField(paymentMethod) && <div>
                    <Label htmlFor="expense-payment-reference" required={requiresPaymentReference(paymentMethod)} className="mb-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Referencia</Label>
                    <Input id="expense-payment-reference" value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} placeholder="Recibo, transferencia..." required={requiresPaymentReference(paymentMethod)} aria-invalid={paymentValidationAttempted && requiresPaymentReference(paymentMethod) && !paymentReference.trim()} aria-describedby={paymentValidationAttempted && requiresPaymentReference(paymentMethod) && !paymentReference.trim() ? 'expense-payment-reference-error' : undefined} className="h-10 text-xs" />
                    {paymentValidationAttempted && requiresPaymentReference(paymentMethod) && !paymentReference.trim() && <p id="expense-payment-reference-error" role="alert" className="mt-1 text-[10px] text-destructive">Ingresa la referencia del pago.</p>}
                  </div>}
                </div>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setPaymentExpense(null)} disabled={paymentLoading}>Cancelar</Button>
              <Button onClick={() => void handlePayment()} disabled={paymentLoading || (requiresPaymentReference(paymentMethod) && !paymentReference.trim()) || (accountingConnectionEnabled && isBankPaymentMethod(paymentMethod) && !paymentBankAccountId)} className="bg-primary font-black uppercase tracking-widest">
                {paymentLoading ? 'Registrando...' : 'Confirmar pago'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog open={importOpen && !importing} onOpenChange={(open) => { if (!open) clearExpenseImportFile(); setImportOpen(open); }}>
          <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-[min(92vw,680px)] overflow-y-auto rounded-3xl">
            <DialogHeader data-tour="purchases-expense-modal-title">
              <DialogTitle className="flex items-center gap-2"><Upload className="size-4" /> Importar gastos</DialogTitle>
              <DialogDescription>
                Sube un archivo Excel para registrar gastos masivamente. Usa la plantilla para mantener el formato correcto.
              </DialogDescription>
              <PurchaseViewTutorial view="expenses" context="form" labelOverride="Cómo importar gastos" stepKeys={['title', 'data', 'actions']} targetPrefix="purchases-expense-modal" />
            </DialogHeader>

            <div className="space-y-4" data-tour="purchases-expense-modal-data">
              <div className="rounded-xl border border-border/60 bg-muted/20 p-4">
                <p className="mb-2 text-xs font-black uppercase tracking-widest text-muted-foreground">Formato esperado</p>
                <p className="text-xs text-muted-foreground">
                  Una fila por gasto: <span className="font-mono">Fecha, Descripción, Categoría, Categoría personalizada, Monto, Moneda, Estado, Método de pago, Pagado a, Referencia{accountingRouteEnabled ? ', Número de cuenta bancaria' : ''}</span>. En Pagado a escribe únicamente el código del proveedor; si queda vacío, se vincula al Proveedor General de la sucursal. La tasa de cambio se aplica automáticamente desde la configuración de la sucursal.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Usa los estados Borrador, Pendiente o Pagado. La fecha y el monto son obligatorios. OTRO requiere categoría personalizada; TARJETA, TRANSFERENCIA y CHEQUE requieren referencia cuando el estado es Pagado.
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  El servidor muestra los efectos de Finanzas y Contabilidad según la configuración actual de esta sucursal. Se confirma en bloques de hasta 50 gastos.
                </p>
                <Button variant="ghost" size="sm" className="mt-3 h-8 gap-2" disabled={integrationPolicyQuery.isFetching || (!integrationPolicyQuery.data && !integrationPolicyQuery.isError)} onClick={() => { void integrationPolicyQuery.refetch().then((result) => {
                  if (result.isError || !result.data) throw new Error('No se pudo verificar la conexión de Contabilidad.');
                  return downloadExpenseImportTemplate(result.data.accountingEnabled === true);
                }).then(() => toast.success('Plantilla descargada')).catch(() => toast.error('No se pudo generar la plantilla')); }}>
                  <FileDown className="size-4" /> Descargar plantilla Excel
                </Button>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-bold text-muted-foreground">Archivo Excel</label>
                <Input ref={importFileInputRef} type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={(event) => { void handleExpenseFileChange(event.target.files?.[0]); event.target.value = ''; }} />
                {importFile && <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Archivo: <b>{importFile.name}</b> ({Math.round(importFile.size / 1024)} KB)</p><Button type="button" variant="ghost" size="sm" className="text-xs text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={clearExpenseImportFile} disabled={readingFile || importing}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>}
                {parsedImportRows.length > 0 && <p className="text-xs font-semibold text-muted-foreground">{parsedImportRows.length} fila(s) detectadas. La revisión detallada se abrirá en una vista completa antes de confirmar.</p>}
              </div>
            </div>

            <DialogFooter data-tour="purchases-expense-modal-actions">
              <Button variant="outline" onClick={() => setImportOpen(false)} disabled={importing}>Cerrar</Button>
              {expenseImportPreview ? (
                <Button onClick={() => { setImportOpen(false); setExpenseImportPreviewOpen(true); }} disabled={importing || !importFile} className="gap-2">
                  <Eye className="size-4" /> Volver a revisar gastos
                </Button>
              ) : (
                <Button onClick={() => void handlePreviewExpenses()} disabled={importing || !importFile || parsedImportRows.length === 0} className="gap-2">
                  <Eye className="size-4" /> Previsualizar {parsedImportRows.length ? `${parsedImportRows.length} gastos` : 'gastos'}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <ImportProgressOverlay
          open={importing && (!validatingExpenseImport || !expenseImportPreviewOpen)}
          progress={importProgress}
          title={validatingExpenseImport ? 'Validando gastos' : 'Importando gastos'}
          description={validatingExpenseImport ? 'Leyendo el archivo y calculando errores y efectos de cada fila en el servidor.' : 'Registrando los gastos listos en bloques de hasta 50.'}
        />
        <ImportProgressOverlay
          open={readingFile}
          progress={readingProgress}
          title="Preparando gastos"
          description="Leyendo el archivo y calculando la prevalidación antes de registrarlo."
        />
      </div>
    </div>
  );
}
