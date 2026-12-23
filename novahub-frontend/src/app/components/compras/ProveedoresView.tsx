import { PartyAccountField } from '../contabilidad/AccountLinking';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import * as XLSX from 'xlsx';
import { Truck, Plus, Eye, TrendingDown, CheckCircle2, Upload, Download, Ban, Pencil, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { suppliersService, type SupplierKpiSummary } from '../../services/compras.service';
import type { Supplier, EntityStatus } from '../../types';
import type { SalesPaginationControls } from '../../types';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { toast } from '@/app/services/toast';
import { cn } from '../ui/utils';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { SupplierCreditTermsFields } from './SupplierCreditTermsFields';
import { SupplierDetailDrawer } from './SupplierDetailDrawer';
import { useCurrency } from '../../contexts/CurrencyContext';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { SupplierImportPreview, type SupplierImportResult, type SupplierImportRow } from './SupplierImportPreview';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { generatePurchaseListPDF } from '../../utils/purchaseExports';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { getSupplierDebtAmount, getSupplierFavorAmount } from '../../utils/supplierBalance';
import { normalizeCurrency, summarizeAmountsByCurrency, type SupportedCurrency } from '../../utils/currency';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { buildDatedDownloadFileName } from '../../utils/exportFileNames';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { isNicaraguanRucValid, normalizeNicaraguanRuc } from '../../utils/nicaraguan-ruc';
import { AccountingAccountSelect } from '../ui/AccountingAccountSelect';
import { NicaraguanRucInput } from '../ui/NicaraguanRucInput';
import { DropdownMenuItem } from '../ui/dropdown-menu';
import { SalesListToolbar } from '../ventas/SalesListToolbar';

interface ProveedoresViewProps { data: Supplier[]; loading: boolean; onRefresh: () => void; pagination?: SalesPaginationControls; onSearchChange?: (value: string) => void; summaryData?: SupplierKpiSummary; summaryLoading?: boolean; summaryError?: boolean; isSidebarCollapsed?: boolean; }

const emptyDraft = () => ({
  creditDays: '',
  creditLimit: '',
  code: '',
  name: '',
  companyName: '',
  type: 'COMPANY' as 'COMPANY' | 'INDIVIDUAL',
  ruc: '',
  contactName: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  country: '',
  notes: '',
  isCreditor: false,
  creditorAccountId: '',
  status: 'ACTIVE' as EntityStatus,
});

const isSupplierInactive = (s: Supplier) => (s as any).isActive === false || String((s as any).status || '').toUpperCase() === 'INACTIVE';

const compareSupplierNames = (left: Supplier, right: Supplier) =>
  String(left.name || '').trim().localeCompare(String(right.name || '').trim(), 'es', { sensitivity: 'base' }) ||
  String(left.id).localeCompare(String(right.id));

const supplierCodeNumber = (supplier: Supplier) => {
  const match = String(supplier.code || '').match(/(\d+)(?!.*\d)/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
};

export function ProveedoresView({ data, loading, onRefresh, pagination, onSearchChange, summaryData, summaryLoading, summaryError, isSidebarCollapsed = true }: ProveedoresViewProps) {
  const { canPerform, user } = useAuth();
  const { baseCurrency, displayMode, valuationModeSuffix, formatConvertedAmount, formatExplicitAmount } = useCurrency();
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [pendingToggle, setPendingToggle] = useState<Supplier | null>(null);
  const [pendingDeleteSupplier, setPendingDeleteSupplier] = useState<Supplier | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [selectedSupplierDetail, setSelectedSupplierDetail] = useState<Supplier | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importRows, setImportRows] = useState<SupplierImportRow[]>([]);
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [importResult, setImportResult] = useState<SupplierImportResult | null>(null);
  const importValidationTimerRef = useRef<number | null>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [draft, setDraft] = useState(emptyDraft());
  const supplierCreditTerms = useEnabledTenantFeatures().has('PURCHASE_SUPPLIER_CREDIT_TERMS');
  const [saving, setSaving] = useState(false);

  useEffect(() => () => {
    if (importValidationTimerRef.current !== null) window.clearTimeout(importValidationTimerRef.current);
  }, []);

  const filtered = data.filter(s => {
    const isActive = (s as any).isActive !== false && String((s as any).status || '').toUpperCase() !== 'INACTIVE';
    if (statusFilter === 'ACTIVE' && !isActive) return false;
    if (statusFilter === 'INACTIVE' && isActive) return false;
    const search = searchTerm.toLowerCase();
    return (
      String(s.name || '').toLowerCase().includes(search) ||
      String(s.companyName || '').toLowerCase().includes(search) ||
      (s.email || '').toLowerCase().includes(search) ||
      (s.code || '').toLowerCase().includes(search) ||
      (s.phone || '').toLowerCase().includes(search)
    );
  });

  const normalizeHeader = (value: unknown) => String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_/-]+/g, '');
  const getCell = (row: Record<string, any>, aliases: string[]) => {
    const match = aliases.map(normalizeHeader).find((alias) => Object.prototype.hasOwnProperty.call(row, alias));
    return match ? row[match] : '';
  };

  const emptyImportRow = (): SupplierImportRow => ({
    code: '', name: '', type: '', companyName: '', taxId: '', contactName: '', email: '', phone: '', address: '', city: '', country: 'Nicaragua', paymentTerms: '', notes: '', openingBalanceType: '', openingBalanceAmount: '', openingBalanceCurrency: baseCurrency, status: 'ACTIVE',
  });

  const validateImportRows = (rows: SupplierImportRow[]) => {
    const existingEmails = new Set(data.map((supplier) => String(supplier.email || '').trim().toLowerCase()).filter(Boolean));
    const existingTaxIds = new Set(data.map((supplier) => String(supplier.taxId || '').trim().toLowerCase()).filter(Boolean));
    const seenEmails = new Set<string>();
    const seenTaxIds = new Set<string>();
    return rows.map((row) => {
      const next: SupplierImportRow = { ...row, error: undefined, warning: undefined };
      const warnings: string[] = [];
      const email = row.email.trim().toLowerCase();
      const taxId = row.taxId.trim().toLowerCase();
      const openingAmountText = String(row.openingBalanceAmount || '').trim();
      const openingAmount = openingAmountText ? Number(openingAmountText) : 0;
      if (!row.name.trim()) next.error = 'Nombre obligatorio';
      else if (row.type && !['COMPANY', 'INDIVIDUAL'].includes(row.type)) next.error = 'Tipo de proveedor inválido';
      else if (email && !/^\S+@\S+\.\S+$/.test(email)) next.error = 'Correo inválido';
      else if (email && (existingEmails.has(email) || seenEmails.has(email))) next.error = 'Correo duplicado';
      else if (taxId && (existingTaxIds.has(taxId) || seenTaxIds.has(taxId))) next.error = 'Identificación fiscal duplicada';
      else if (openingAmountText && (!Number.isFinite(openingAmount) || openingAmount < 0)) next.error = 'Importe de saldo inicial inválido';
      else if (openingAmount > 0 && !row.openingBalanceType) next.error = 'Indica si el saldo inicial está pendiente o a favor';
      else if (openingAmount > 0 && !['NIO', 'USD'].includes(row.openingBalanceCurrency)) next.error = 'Moneda inicial inválida';
      if (!next.error) {
        if (row.type !== 'INDIVIDUAL' && !taxId) warnings.push('Empresa sin RUC; se agregará “RUC pendiente” a Notas');
        if (row.code.trim()) warnings.push('Se generará un código nuevo y el anterior se conservará en Notas');
        next.warning = warnings.join(' · ') || undefined;
      }
      if (email) { existingEmails.add(email); seenEmails.add(email); }
      if (taxId) { existingTaxIds.add(taxId); seenTaxIds.add(taxId); }
      return next;
    });
  };

  const downloadTemplate = () => {
    const headers = ['Nombre', 'Tipo', 'Nombre de empresa', 'RUC / identificación', 'Persona de contacto', 'Correo', 'Teléfono', 'Dirección', 'Ciudad', 'País', 'Condiciones de pago', 'Notas', 'Tipo de saldo inicial', 'Importe de saldo inicial', 'Moneda de saldo inicial', 'Estado'];
    const example = ['Proveedor Ejemplo', 'Empresa', 'Proveedor Ejemplo S.A.', 'J0310000000000', 'María López', 'proveedor@correo.com', '8888-1111', 'Managua', 'Managua', 'Nicaragua', 'Contado', '', '', '', baseCurrency, 'ACTIVO'];
    const sheet = XLSX.utils.aoa_to_sheet([headers, example]);
    sheet['!cols'] = headers.map((header) => ({ wch: Math.max(16, Math.min(30, header.length + 4)) }));
    const guide = XLSX.utils.aoa_to_sheet([
      ['GUÍA DE LLENADO · IMPORTACIÓN DE PROVEEDORES'],
      ['Puedes repetir la importación. Se genera un código nuevo y, si el archivo incluye uno anterior, se conserva en Notas como “Código anterior: ...”.'],
      ['Campo', 'Regla'],
      ['Nombre', 'Obligatorio. Es el nombre comercial o razón social del proveedor.'],
      ['Tipo', 'Empresa o Individual. Si falta esta columna, se conserva la compatibilidad con plantillas anteriores.'],
      ['Nombre de empresa', 'Opcional y separado del nombre del proveedor; aplica cuando el tipo es Empresa.'],
      ['RUC / identificación', 'No se puede repetir dentro de la empresa. Si falta para una Empresa, se mostrará un aviso, se importará y se agregará “RUC pendiente” a Notas.'],
      ['Correo', 'Opcional, pero debe tener formato válido y no estar registrado.'],
      ['Contacto y ubicación', 'Completa persona de contacto, teléfono, dirección, ciudad y país cuando aplique.'],
      ['Condiciones de pago', 'Opcional. Ejemplos: Contado, 30 días, crédito.'],
      ['Notas', 'Opcional. Puedes guardar referencias como “Código anterior: CLN0001” o “RUC pendiente”.'],
      ['Saldo inicial', 'Opcional. Elige Pendiente o A favor e indica importe y moneda. Si no hay importe, se omite. La moneda sugerida es la moneda base del tenant.'],
      ['Estado', 'Usa ACTIVO o INACTIVO.'],
      ['Previsualización', 'Después de cargar el archivo podrás corregir los datos y revisar errores y avisos. Los avisos no bloquean la importación.'],
    ]);
    guide['!cols'] = [{ wch: 30 }, { wch: 110 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Proveedores');
    XLSX.utils.book_append_sheet(workbook, guide, 'Guía de llenado');
    XLSX.writeFile(workbook, 'plantilla_proveedores.xlsx');
    toast.success('Plantilla descargada');
  };

  const readImportFile = async (file: File) => {
    setPreviewLoading(true);
    setPreviewProgress(3);
    try {
      if (!/\.(xlsx|xls|csv)$/i.test(file.name)) throw new Error('Solo se permiten archivos Excel (.xlsx, .xls) o CSV');
      const { rows: rawSheet } = await parseSpreadsheetInWorker(file, 'proveedores', false, (progress) => {
        setPreviewProgress(Math.min(84, Math.max(3, progress)));
      });
      setPreviewProgress(88);
      const raw = rawSheet[0]?.length === 1 && String(rawSheet[0][0] || '').toLowerCase().startsWith('sep=') ? rawSheet.slice(1) : rawSheet;
      if (raw.length < 2) throw new Error('El archivo no contiene filas para importar');
      const headers = (raw[0] || []).map(normalizeHeader);
      const parsed = raw.slice(1).filter((row: any[]) => row.some((cell) => String(cell ?? '').trim())).map((values: any[]) => {
        const source: Record<string, any> = {};
        headers.forEach((header: string, index: number) => { source[header] = values[index] ?? ''; });
        const row = emptyImportRow();
        row.code = String(getCell(source, ['codigo', 'code', 'codigoproveedor']) || '').trim();
        row.name = String(getCell(source, ['nombre', 'name', 'proveedor', 'razonsocial']) || '').trim();
        const rawType = normalizeHeader(getCell(source, ['tipo', 'type', 'tipoproveedor']) || '');
        row.type = rawType.includes('individ') || rawType.includes('person') || rawType.includes('particular')
          ? 'INDIVIDUAL'
          : rawType.includes('empresa') || rawType.includes('company') ? 'COMPANY' : rawType ? 'INVALID' as any : '';
        row.companyName = String(getCell(source, ['nombredeempresa', 'nombreempresa', 'companyname', 'empresa']) || '').trim();
        // La plantilla oficial usa "RUC / identificación"; al normalizar el
        // encabezado queda como "rucidentificacion", por lo que debe aceptar
        // tanto ese formato combinado como los nombres abreviados.
        row.taxId = String(getCell(source, ['ruc', 'rucidentificacion', 'identificacion', 'identificacionfiscal', 'taxid', 'numeroidentificacion']) || '').trim();
        row.contactName = String(getCell(source, ['personadecontacto', 'contacto', 'contactname']) || '').trim();
        row.email = String(getCell(source, ['correo', 'email']) || '').trim();
        row.phone = String(getCell(source, ['telefono', 'phone']) || '').trim();
        row.address = String(getCell(source, ['direccion', 'address']) || '').trim();
        row.city = String(getCell(source, ['ciudad', 'city']) || '').trim();
        row.country = String(getCell(source, ['pais', 'country']) || 'Nicaragua').trim();
        row.paymentTerms = String(getCell(source, ['condicionesdepago', 'condiciones', 'paymentterms']) || '').trim();
        row.notes = String(getCell(source, ['notas', 'notes', 'observaciones']) || '').trim();
        const rawOpeningType = normalizeHeader(getCell(source, ['tipodesaldoinicial', 'tiposaldoinicial', 'openingbalancetype', 'saldoinicialtipo']) || '');
        row.openingBalanceType = rawOpeningType.includes('pendiente') || rawOpeningType === 'pending'
          ? 'PENDING'
          : rawOpeningType.includes('favor') ? 'FAVOR' : rawOpeningType ? 'INVALID' as any : '';
        row.openingBalanceAmount = String(getCell(source, ['importedesaldoinicial', 'saldoinicialimporte', 'openingbalanceamount', 'saldoapertura']) || '').trim();
        row.openingBalanceCurrency = String(getCell(source, ['monedadesaldoinicial', 'saldoinicialmoneda', 'openingbalancecurrency']) || baseCurrency).trim().toUpperCase() as 'NIO' | 'USD';
        const status = normalizeHeader(getCell(source, ['estado', 'status']) || 'activo');
        row.status = status.includes('inactiv') ? 'INACTIVE' : 'ACTIVE';
        return row;
      });
      setPreviewProgress(94);
      setImportFile(file);
      setImportRows(validateImportRows(parsed));
      setPreviewProgress(100);
      setImportResult(null);
      toast.success(`${parsed.length} proveedores listos para previsualizar`);
    } catch (error: any) {
      setImportFile(null);
      setImportRows([]);
      toast.error(error?.message || 'No se pudo leer el archivo');
    } finally {
      setPreviewLoading(false);
      setPreviewProgress(0);
    }
  };

  const handleOpenImportPreview = () => {
    if (!importFile || !importRows.length || previewLoading) return;
    setImportOpen(false);
    setImportPreviewOpen(true);
  };

  const clearSupplierImportFile = () => {
    if (previewLoading || importing) return;
    setImportPreviewOpen(false);
    setImportResult(null);
    setImportRows([]);
    setImportFile(null);
    if (importFileInputRef.current) importFileInputRef.current.value = '';
  };

  const updateImportRow = (index: number, field: keyof SupplierImportRow, value: string) => {
    setImportRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, [field]: value } : row));
    if (importValidationTimerRef.current !== null) window.clearTimeout(importValidationTimerRef.current);
    importValidationTimerRef.current = window.setTimeout(() => {
      setImportRows((current) => validateImportRows(current));
      importValidationTimerRef.current = null;
    }, 260);
  };

  const executeImport = async (openingBalanceDate?: string) => {
    const validRows = importRows.filter((row) => !row.error);
    if (!validRows.length) return;
    setImporting(true);
    setImportProgress(10);
    setImportResult(null);
    try {
      const result = await suppliersService.importMassive({
        openingBalanceDate,
        rows: validRows.map(({ error: _error, warning: _warning, ...row }) => ({ ...row, type: row.type || undefined, companyName: row.type === 'INDIVIDUAL' ? undefined : row.companyName || undefined, openingBalanceType: row.openingBalanceType || undefined, code: row.code || undefined, ruc: row.taxId || undefined })),
      });
      setImportProgress(90);
      setImportResult(result);
      void onRefresh();
      setImportProgress(100);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo importar proveedores');
    } finally {
      setImporting(false);
      setImportProgress(0);
    }
  };

  const finishImport = () => {
    setImportResult(null);
    setImportPreviewOpen(false);
    setImportRows([]);
    setImportFile(null);
    setImportOpen(false);
  };

  const filteredAndSorted = [...filtered].sort(compareSupplierNames);

  const colFilters = useColumnFilters();
  const filterGetters = {
    code: (row: Supplier) => supplierCodeNumber(row),
    name: (row: Supplier) => {
      return row.name || '';
    },
    type: (row: Supplier) => String(row.type || 'COMPANY').toUpperCase(),
    balance: (row: Supplier) => Number(row.balance || 0),
    status: (row: Supplier) => isSupplierInactive(row) ? 'INACTIVE' : 'ACTIVE',
  };
  const filteredData = colFilters.applyTo(filteredAndSorted, filterGetters);
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['purchases', 'suppliers-kpi-filtered-rows', user?.tenantId, searchTerm],
    queryFn: ({ signal }) => fetchAllReportPages<Supplier>(
      (filters) => suppliersService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm.trim() || undefined },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  const summarySearchRows = (fallbackSummaryRows || []).filter((supplier) => {
    const search = searchTerm.toLowerCase();
    return String(supplier.name || '').toLowerCase().includes(search)
      || String(supplier.companyName || '').toLowerCase().includes(search)
      || String(supplier.email || '').toLowerCase().includes(search)
      || String(supplier.code || '').toLowerCase().includes(search)
      || String(supplier.phone || '').toLowerCase().includes(search);
  });
  const summaryRowsWithoutStatusFilter = colFilters.applyTo([...summarySearchRows].sort(compareSupplierNames), filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((supplier) => {
    const active = !isSupplierInactive(supplier);
    return statusFilter === 'ALL' || (statusFilter === 'ACTIVE' ? active : !active);
  }).sort(compareSupplierNames), filterGetters);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const summaryGroups = summaryData?.groups || [];
  const summaryGroupsWithoutStatusFilter = summaryGroups.filter((group) => statusFilter === 'ALL' || group.status === statusFilter);

  const handleExportListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page', exportFilter = 'all') => {
    const exportToastId = toast.loading('Generando reporte de proveedores...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<Supplier>((page, pageSize) => suppliersService.getAll({ page, pageSize, search: searchTerm.trim() || undefined, report: true, light: true }))
        : data;
      const exportRows = colFilters.applyTo(
        [...allRows].filter((supplier) => {
          const isActive = (supplier as any).isActive !== false && String((supplier as any).status || '').toUpperCase() !== 'INACTIVE';
          if (exportFilter === 'active' && !isActive) return false;
          if (exportFilter === 'inactive' && isActive) return false;
          if (statusFilter === 'ACTIVE' && !isActive) return false;
          if (statusFilter === 'INACTIVE' && isActive) return false;
          const search = searchTerm.toLowerCase();
          return String(supplier.name || '').toLowerCase().includes(search)
            || (supplier.email || '').toLowerCase().includes(search)
            || (supplier.code || '').toLowerCase().includes(search)
            || (supplier.phone || '').toLowerCase().includes(search);
        }).sort(compareSupplierNames),
        filterGetters,
      );
      await generatePurchaseListPDF({
        title: 'Proveedores',
        rows: exportRows,
        subtitle: [`Búsqueda: ${searchTerm || 'Todas'}`, `Estado: ${statusFilter}`, exportFilter === 'active' ? 'Solo activos' : exportFilter === 'inactive' ? 'Solo inactivos' : ''].filter(Boolean).join(' · '),
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.supplier',
        columns: [
          { label: 'Código', value: (row) => row.code || row.id?.slice(0, 8) || '—' },
          { label: 'Nombre', value: (row) => row.name || '—' },
          { label: 'Contacto', value: (row) => row.contactName || '—' },
          { label: 'Teléfono', value: (row) => row.phone || '—' },
          { label: 'Saldo pendiente', align: 'right', value: (row) => renderSupplierAmount(row.balanceOriginalCurrencyBreakdown, getSupplierDebtAmount(row)) },
          { label: 'Saldo a favor', align: 'right', value: (row) => renderSupplierAmount(row.balanceFavorOriginalCurrencyBreakdown, getSupplierFavorAmount(row)) },
          { label: 'Estado', align: 'center', value: (row) => isSupplierInactive(row) ? 'Inactivo' : 'Activo' },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el reporte', { id: exportToastId });
    }
  };

  const handleExportListExcel = async (exportFilter = 'all') => {
    const exportToastId = toast.loading('Preparando Excel de proveedores...');
    try {
      const allRows = await fetchAllPaginatedRows<Supplier>((page, pageSize) => suppliersService.getAll({ page, pageSize, search: searchTerm.trim() || undefined, report: true, light: true }));
      const exportRows = colFilters.applyTo(
        [...allRows].filter((supplier) => {
          const isActive = (supplier as any).isActive !== false && String((supplier as any).status || '').toUpperCase() !== 'INACTIVE';
          if (exportFilter === 'active' && !isActive) return false;
          if (exportFilter === 'inactive' && isActive) return false;
          if (statusFilter === 'ACTIVE' && !isActive) return false;
          if (statusFilter === 'INACTIVE' && isActive) return false;
          const search = searchTerm.toLowerCase();
          return String(supplier.name || '').toLowerCase().includes(search) || String(supplier.email || '').toLowerCase().includes(search) || String(supplier.code || '').toLowerCase().includes(search) || String(supplier.phone || '').toLowerCase().includes(search);
        }).sort(compareSupplierNames),
        filterGetters,
      ).map((supplier) => {
        const balanceByCurrency = (breakdown: Array<{ currency: string; amount: number }> | undefined, currency: SupportedCurrency, fallback: number) => {
          const matches = (breakdown || []).filter(item => normalizeCurrency(item.currency, baseCurrency) === currency);
          if (matches.length) return matches.reduce((sum, item) => sum + Number(item.amount || 0), 0);
          return !breakdown?.length && normalizeCurrency(baseCurrency, 'NIO') === currency ? fallback : 0;
        };
        const debt = getSupplierDebtAmount(supplier);
        const favor = getSupplierFavorAmount(supplier);
        return {
          Código: supplier.code || supplier.id?.slice(0, 8) || '—',
          Proveedor: supplier.name || '—',
          Contacto: supplier.contactName || '—',
          Correo: supplier.email || '—',
          Teléfono: supplier.phone || '—',
          ...(displayMode === 'ORIGINAL'
            ? {
              'Saldo pendiente NIO': balanceByCurrency(supplier.balanceOriginalCurrencyBreakdown, 'NIO', debt),
              'Saldo pendiente USD': balanceByCurrency(supplier.balanceOriginalCurrencyBreakdown, 'USD', debt),
              'Saldo a favor NIO': balanceByCurrency(supplier.balanceFavorOriginalCurrencyBreakdown, 'NIO', favor),
              'Saldo a favor USD': balanceByCurrency(supplier.balanceFavorOriginalCurrencyBreakdown, 'USD', favor),
            }
            : { [`Saldo pendiente (${baseCurrency})`]: debt, [`Saldo a favor (${baseCurrency})`]: favor }),
          Estado: isSupplierInactive(supplier) ? 'Inactivo' : 'Activo',
        };
      });
      createReportWorkbook({
        fileName: buildDatedDownloadFileName(['reporte_proveedores'], 'xlsx'),
        sheets: [{ name: 'Proveedores', rows: exportRows }],
        filters: { Búsqueda: searchTerm || 'Todas', Estado: statusFilter, Alcance: 'Todos los resultados filtrados', Subfiltro: exportFilter === 'all' ? 'Todos' : exportFilter },
      });
      toast.success('Reporte Excel descargado', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo preparar el Excel', { id: exportToastId });
    }
  };

  const typeOptions = [
    { value: 'COMPANY', label: 'Empresa', count: filteredAndSorted.filter((s) => String(s.type || 'COMPANY').toUpperCase() === 'COMPANY').length },
    { value: 'INDIVIDUAL', label: 'Individual', count: filteredAndSorted.filter((s) => String(s.type || 'COMPANY').toUpperCase() !== 'COMPANY').length },
  ];

  const statusOptions = [
    { label: 'Activo',   value: 'ACTIVE',   color: 'bg-primary/10 text-primary' },
    { label: 'Inactivo', value: 'INACTIVE', color: 'bg-muted/20 text-muted-foreground' },
  ];

  const renderSupplierAmount = (
    breakdown: Array<{ currency: string; amount: number }> | undefined,
    fallback: number,
  ) => {
    if (displayMode === 'ORIGINAL' && breakdown?.length) {
      return breakdown
        .map((item) => formatExplicitAmount(Number(item.amount || 0), normalizeCurrency(item.currency, baseCurrency) as SupportedCurrency))
        .join(' · ');
    }
    return formatConvertedAmount(fallback, baseCurrency);
  };

  const columns: ColumnDef<Supplier>[] = [
    { key: 'code',        header: 'ID / Código', width: '110px', copyValue: (row) => row.code || row.id?.slice(0, 8) || null,
      headerExtra: <ColumnFilterMenu label="Código" sort={colFilters.state.code?.sort || null} onSort={(sort) => colFilters.setSort('code', sort)} sortType="number" />,
      render: (val, row) => <span className="text-[13px] font-medium tabular-nums text-muted-foreground">{val || row.id.slice(0, 8)}</span> },
    { key: 'name',        header: 'Nombre',    editable: canPerform('PURCHASES_PROVIDERS', 'edit'),
      headerExtra: <ColumnFilterMenu label="Nombre" sort={colFilters.state.name?.sort || null} onSort={(sort) => colFilters.setSort('name', sort)} sortOptions={[{ value: 'asc', label: 'A → Z (alfabético)' }, { value: 'desc', label: 'Z → A (alfabético inverso)' }]} />,
      render: (val, row) => <div className="min-w-0"><span className="block truncate text-sm font-bold">{String(val || '')}</span>{row.companyName && <span className="block truncate text-[10px] text-muted-foreground">{row.companyName}</span>}</div> },
    { key: 'type', header: 'Tipo', width: '110px', editable: canPerform('PURCHASES_PROVIDERS', 'edit'), type: 'select',
      headerExtra: <ColumnFilterMenu label="Tipo" options={typeOptions} selected={colFilters.state.type?.values || []} onSelect={(values) => colFilters.setValues('type', values)} sort={colFilters.state.type?.sort || null} onSort={(sort) => colFilters.setSort('type', sort)} />,
      options: [
        { label: 'Empresa', value: 'COMPANY' },
        { label: 'Individual', value: 'INDIVIDUAL' },
      ],
      render: (val, row) => <span className="inline-flex items-center gap-1"><Badge variant="outline" className={cn('text-[9px] font-black uppercase tracking-widest px-2 py-0.5 border-none', String(val || 'COMPANY').toUpperCase() === 'COMPANY' ? 'bg-primary/10 text-primary' : 'bg-muted/20 text-muted-foreground')}>{String(val || 'COMPANY').toUpperCase() === 'COMPANY' ? 'Empresa' : 'Individual'}</Badge>{(row as any)?.isCreditor && <Badge variant="outline" className="border-none bg-amber-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-amber-600">Acreedor</Badge>}</span>
    },
    { key: 'ruc',         header: 'RUC',       width: '140px', editable: canPerform('PURCHASES_PROVIDERS', 'edit'), copyValue: (row) => row.ruc || row.taxId || null,
      render: (val, row) => <span className={cn('font-mono text-xs', val || row.taxId ? 'text-foreground' : 'text-muted-foreground/50')}>{val || row.taxId || '—'}</span>
    },
    { key: 'contactName', header: 'Contacto',  editable: canPerform('PURCHASES_PROVIDERS', 'edit') },
    { key: 'email',       header: 'Email',     editable: canPerform('PURCHASES_PROVIDERS', 'edit'), copyValue: (row) => row.email || null },
    { key: 'phone',       header: 'Teléfono',  width: '130px', editable: canPerform('PURCHASES_PROVIDERS', 'edit'), copyValue: (row) => row.phone || null },
    { key: 'balance', header: 'Saldos del proveedor', width: '200px',
      headerExtra: <ColumnFilterMenu label="Saldo del proveedor" sort={colFilters.state.balance?.sort || null} onSort={(sort) => colFilters.setSort('balance', sort)} sortType="number" />,
      render: (_val, row) => {
        const debt = getSupplierDebtAmount(row);
        const favor = getSupplierFavorAmount(row);
        if (debt <= 0.005 && favor <= 0.005) {
          return <span className="text-[11px] font-black uppercase tracking-widest text-muted-foreground">Saldo al día</span>;
        }
        return (
          <div className="min-w-[11rem] space-y-1 leading-tight">
            {debt > 0.005 && <div className="flex items-center justify-between gap-3"><span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Pendiente</span><span className="text-[12px] font-black tabular-nums text-rose-600 dark:text-rose-400">{renderSupplierAmount(row.balanceOriginalCurrencyBreakdown, debt)}</span></div>}
            {favor > 0.005 && <div className="flex items-center justify-between gap-3"><span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">A favor</span><span className="text-[12px] font-black tabular-nums text-emerald-600 dark:text-emerald-400">{renderSupplierAmount(row.balanceFavorOriginalCurrencyBreakdown, favor)}</span></div>}
          </div>
        );
      }
    },
    { key: 'status', header: 'Estado', width: '120px', editable: canPerform('PURCHASES_PROVIDERS', 'deactivate'), type: 'select', options: statusOptions,
      headerExtra: <ColumnFilterMenu label="Estado" options={statusOptions.map((option) => ({ value: option.value, label: option.label, count: filteredAndSorted.filter((supplier) => (isSupplierInactive(supplier) ? 'INACTIVE' : 'ACTIVE') === option.value).length }))} selected={colFilters.state.status?.values || []} onSelect={(values) => colFilters.setValues('status', values)} sort={colFilters.state.status?.sort || null} onSort={(sort) => colFilters.setSort('status', sort)} />,
      render: (val) => {
        const opt = statusOptions.find(o => o.value === (val||'').toUpperCase());
        return <Badge variant="outline" className={cn('text-[9px] font-black uppercase tracking-widest px-2 py-0.5 border-none', opt?.color || 'bg-muted/20 text-muted-foreground')}>{opt?.label || val}</Badge>;
      }
    },
  ];

  const handleUpdate = async (id: string | number, updates: Partial<Supplier>) => {
    try { 
      const sanitized: any = { ...updates };
      if (Object.prototype.hasOwnProperty.call(sanitized, 'code')) {
        delete sanitized.code;
        if (Object.keys(sanitized).length === 0) {
          toast.info('El código del proveedor se asigna automáticamente y no se puede modificar.');
          return;
        }
      }
      const rawStatus = sanitized.status;
      const isStatusMutation = (rawStatus !== undefined || typeof sanitized.isActive === 'boolean')
        && Object.keys(sanitized).every((key) => key === 'status' || key === 'isActive');
      if (isStatusMutation) {
        if (!canPerform('PURCHASES_PROVIDERS', 'read') || !canPerform('PURCHASES_PROVIDERS', 'deactivate')) return;
        const status = rawStatus !== undefined ? String(rawStatus).toUpperCase() : sanitized.isActive ? 'ACTIVE' : 'INACTIVE';
        await suppliersService.setStatus(String(id), status);
        toast.success(status === 'ACTIVE' ? 'Proveedor activado' : 'Proveedor desactivado');
        onRefresh();
        return;
      }
      if (!canPerform('PURCHASES_PROVIDERS', 'read') || !canPerform('PURCHASES_PROVIDERS', 'edit')) return;
      if (sanitized.status) sanitized.isActive = String(sanitized.status).toUpperCase() === 'ACTIVE';
      if (sanitized.email === '') sanitized.email = undefined;
      if (sanitized.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sanitized.email)) {
        toast.error('Correo electrónico inválido. Ingresa un email con formato válido (ej: proveedor@correo.com)');
        throw new Error('Email inválido');
      }
      await suppliersService.update(id as string, sanitized); 
      toast.success('Proveedor actualizado'); 
      onRefresh(); 
    }
    catch (e: any) { 
      if (e.message === 'Email inválido') throw e;
      const msg = e?.response?.data?.message || e?.message || '';
      if (msg.toLowerCase().includes('email') || msg.toLowerCase().includes('correo')) {
        toast.error('Correo electrónico inválido. Verifica el formato del email ingresado.');
      } else {
        toast.error('Error al actualizar: ' + msg);
      }
      throw e;
    }
  };

  const handleAdd = () => {
    setDraft(emptyDraft());
    setEditingSupplier(null);
    setCreateOpen(true);
  };

  const handleForgetPayableAccount = async () => {
    if (!editingSupplier) return;
    try {
      await suppliersService.update(editingSupplier.id, { payableAccountCode: null });
      setEditingSupplier({ ...editingSupplier, payableAccountCode: null });
      toast.success('En la próxima compra se volverá a pedir la cuenta');
      onRefresh();
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo olvidar la cuenta');
    }
  };

  const handleOpenEdit = (row: Supplier) => {
    setEditingSupplier(row);
    setDraft({
      code: row.code || '',
      name: row.name || '',
      companyName: row.companyName || '',
      type: String(row.type || 'COMPANY').toUpperCase() === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'COMPANY',
      ruc: row.ruc || row.taxId || '',
      contactName: row.contactName || '',
      email: row.email || '',
      phone: row.phone || '',
      address: row.address || '',
      city: row.city || '',
      country: row.country || '',
      notes: row.notes || '',
      isCreditor: Boolean((row as any).isCreditor),
      creditorAccountId: (row as any).creditorAccountId || '',
      creditDays: (row as any).creditDays != null ? String((row as any).creditDays) : '',
      creditLimit: (row as any).creditLimit != null ? String(Number((row as any).creditLimit)) : '',
      status: String(row.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    });
    setEditOpen(true);
  };

  const buildPayload = () => {
    const payload: any = {
      name: draft.name,
      type: draft.type,
      companyName: draft.type === 'COMPANY' ? draft.companyName.trim() || undefined : undefined,
      ruc: normalizeNicaraguanRuc(draft.ruc) || undefined,
      contactName: draft.contactName || undefined,
      email: draft.email || undefined,
      phone: draft.phone || undefined,
      address: draft.address || undefined,
      city: draft.city || undefined,
      country: draft.country || undefined,
      notes: draft.notes.trim() || undefined,
      isCreditor: draft.isCreditor,
      creditorAccountId: draft.isCreditor ? draft.creditorAccountId || null : null,
      ...(supplierCreditTerms ? { creditDays: draft.creditDays === '' ? null : Number(draft.creditDays), creditLimit: draft.creditLimit === '' ? null : Number(draft.creditLimit) } : {}),
    };
    if (!editingSupplier) payload.status = draft.status;
    return payload;
  };

  const handleSave = async () => {
    const normalizedRuc = normalizeNicaraguanRuc(draft.ruc);
    if (!draft.name.trim()) {
      toast.error('El nombre del proveedor es obligatorio');
      return;
    }
    if (draft.type === 'COMPANY' && !normalizedRuc) {
      toast.error('El RUC es obligatorio para un proveedor empresa');
      return;
    }
    if (normalizedRuc && !isNicaraguanRucValid(normalizedRuc)) {
      toast.error('El RUC debe tener 14 caracteres válidos sin guiones (ej. J0310000007669 o 0013007660022M)');
      return;
    }
    if (draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) {
      toast.error('Correo electrónico inválido. Ingresa un email con formato válido (ej: proveedor@correo.com)');
      return;
    }
    setSaving(true);
    try {
      if (editingSupplier) {
        await suppliersService.update(editingSupplier.id, buildPayload());
      } else {
        await suppliersService.create(buildPayload());
      }
      toast.success(editingSupplier ? 'Proveedor actualizado' : 'Proveedor creado');
      setCreateOpen(false);
      setEditOpen(false);
      setEditingSupplier(null);
      onRefresh();
    } catch (e: any) {
      const msg = e?.response?.data?.message || e?.message || 'Error al guardar proveedor';
      toast.error(msg.toLowerCase().includes('email') || msg.toLowerCase().includes('correo') ? 'Correo electrónico inválido. Verifica el formato del email ingresado.' : msg);
    } finally {
      setSaving(false);
    }
  };

  const totalSupplierDebt = hasColumnValueFilters
    ? summaryFilteredData.reduce((acc, supplier) => acc + getSupplierDebtAmount(supplier), 0)
    : summaryGroupsWithoutStatusFilter.reduce((acc, group) => acc + Number(group.balance || 0), 0);
  const totalSupplierDebtBreakdown = summarizeAmountsByCurrency(
    hasColumnValueFilters
      ? summaryFilteredData.flatMap((supplier) => supplier.balanceOriginalCurrencyBreakdown || [])
      : summaryGroupsWithoutStatusFilter.flatMap((group) => group.balanceOriginalCurrencyBreakdown || []),
    (item) => Number(item.amount || 0),
    (item) => item.currency,
  );
  const supplierDebtRows = totalSupplierDebtBreakdown.length
    ? totalSupplierDebtBreakdown
    : [{ currency: baseCurrency as SupportedCurrency, amount: totalSupplierDebt, count: 0 }];
  const supplierDebtKpis = !summaryAvailable
    ? [{ title: 'Cartera pendiente', value: '—' }]
    : displayMode === 'ORIGINAL'
    ? supplierDebtRows.map((item) => ({
      title: `Cartera pendiente (${item.currency})`,
      value: formatExplicitAmount(item.amount, normalizeCurrency(item.currency, baseCurrency) as SupportedCurrency),
    }))
    : [{ title: `Cartera pendiente${valuationModeSuffix}`, value: formatConvertedAmount(totalSupplierDebt, baseCurrency) }];

  const kpis = [
    { title: 'Total',     value: summaryAvailable ? (hasColumnValueFilters ? summaryFilteredData.length : summaryGroupsWithoutStatusFilter.reduce((total, group) => total + group.count, 0)) : '—', icon: Truck, color: 'text-blue-500', bg: 'bg-blue-500/10', kind: 'indicator' as const },
    { title: 'Activos',   value: summaryAvailable ? (hasColumnValueFilters ? summaryRowsWithoutStatusFilter.filter(s => !isSupplierInactive(s)).length : summaryGroups.filter((group) => group.status !== 'INACTIVE').reduce((total, group) => total + group.count, 0)) : '—', icon: CheckCircle2, color: 'text-primary', bg: 'bg-primary/10', kind: 'filter' as const, filter: 'ACTIVE' as const },
    ...supplierDebtKpis.map((item) => ({ title: item.title, value: item.value, icon: TrendingDown, color: 'text-rose-500', bg: 'bg-rose-500/10', kind: 'indicator' as const })),
  ];

  if (importPreviewOpen) {
    return <SupplierImportPreview rows={importRows} fileName={importFile?.name || ''} isSidebarCollapsed={isSidebarCollapsed} importing={importing} progress={importProgress} result={importResult} onRowUpdate={updateImportRow} onBack={() => { setImportPreviewOpen(false); setImportOpen(true); }} onConfirm={executeImport} onDone={finishImport} />;
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div>
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Proveedores</h2><PurchaseViewTutorial view="suppliers" /></div>
      </div>
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {kpis.map((k, i) => (
          <PurchaseKpiCard key={i} title={k.title} value={k.value} icon={k.icon} color={k.color} bg={k.bg} kind={k.kind} active={'filter' in k && k.filter === statusFilter} onClick={'filter' in k && k.filter ? () => setStatusFilter(statusFilter === k.filter ? 'ALL' : k.filter) : undefined} />
        ))}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <SalesListToolbar
          dataTourId="purchases-list-actions"
          searchPlaceholder="Buscar proveedor..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="proveedores"
          preferenceKey="purchases.suppliers"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
          filterActive={statusFilter !== 'ALL' || layoutMode !== 'table'}
          filters={<>
            <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}>
              <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Estado del proveedor" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todos los estados</SelectItem>
                <SelectItem value="ACTIVE">Activos</SelectItem>
                <SelectItem value="INACTIVE">Inactivos</SelectItem>
              </SelectContent>
            </Select>
            <ViewLayoutSelect preferenceKey="purchases.suppliers" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de proveedores" />
          </>}
          moreOptions={<>
            {canPerform('PURCHASES_PROVIDERS', 'export') && <PdfDownloadButton
              asSubmenu label="Exportar" includePageSizes includeRoll={false}
              scopeSelector={{ pageCount: filteredData.length, totalCount: pagination?.total || filteredData.length }}
              filterSelector={{ label: 'Estado de proveedores', defaultValue: 'all', options: [
                { value: 'all', label: 'Todos los proveedores', description: 'Incluye activos e inactivos' },
                { value: 'active', label: 'Solo activos', description: 'Incluye únicamente proveedores activos' },
                { value: 'inactive', label: 'Solo inactivos', description: 'Incluye únicamente proveedores inactivos' },
              ] }}
              onDownload={(format, scope, filter) => void handleExportListPdf(format, scope, filter)}
              onExcel={(_scope, filter) => void handleExportListExcel(filter)}
            />}
            {canPerform('PURCHASES_PROVIDERS', 'import') && <DropdownMenuItem onSelect={() => { setImportOpen(true); setImportPreviewOpen(false); setImportRows([]); setImportFile(null); setImportResult(null); }}><Upload className="size-4" /> Importar</DropdownMenuItem>}
          </>}
          createAction={canPerform('PURCHASES_PROVIDERS', 'create') && <Button onClick={handleAdd} className="h-10 gap-2 rounded-xl px-4 text-[10px] font-black uppercase tracking-widest"><Plus className="size-4" /> Nuevo Proveedor</Button>}
        />
        <EditableDataTable preferenceKey="purchases.suppliers" showColumnVisibility={false} applySavedColumnVisibility data={filteredData} columns={columns} onRowUpdate={handleUpdate} onRowClick={(row) => setSelectedSupplierDetail(row)} showRowEditAction={false} isLoading={loading} pagination={pagination} actionsWidth="w-40" fitContent showHorizontalControls showSelection={canPerform('PURCHASES_PROVIDERS', 'deactivate')} layoutMode={layoutMode === 'cards' ? 'cards' : 'responsive'}
          onAddRow={canPerform('PURCHASES_PROVIDERS', 'create') ? handleAdd : undefined}
          bulkActions={canPerform('PURCHASES_PROVIDERS', 'deactivate') ? (ids) => (
            <Button variant="destructive" size="sm" className="h-8 text-[10px] font-black uppercase tracking-wider"
              onClick={async () => {
                await Promise.all(ids.map(id => suppliersService.setStatus(String(id), 'INACTIVE')));
                toast.success(`${ids.length} proveedor(es) desactivado(s)`);
                onRefresh();
              }}
            >
              <Ban className="size-3 mr-2" /> Desactivar {ids.length}
            </Button>
          ) : undefined}
          actions={(row) => (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" title="Ver detalle" aria-label="Ver detalle del proveedor" className="size-8 rounded-lg transition-colors hover:bg-primary/10 hover:text-primary" onClick={() => setSelectedSupplierDetail(row)}><Eye className="size-4" /></Button>
              {canPerform('PURCHASES_PROVIDERS', 'edit') && (
                <Button variant="ghost" size="icon" title="Editar proveedor" aria-label="Editar proveedor" className="size-8 rounded-lg transition-colors hover:bg-primary/10 hover:text-primary" onClick={() => handleOpenEdit(row)}><Pencil className="size-4" /></Button>
              )}
              {canPerform('PURCHASES_PROVIDERS', 'deactivate') && (
                <Button variant="ghost" size="icon" title={isSupplierInactive(row) ? 'Activar proveedor' : 'Inactivar proveedor'} aria-label={isSupplierInactive(row) ? 'Activar proveedor' : 'Inactivar proveedor'} className="size-8 rounded-lg transition-colors hover:bg-primary/10 hover:text-primary" onClick={() => setPendingToggle(row)}><Ban className="size-4" /></Button>
              )}
            </div>
          )}
        />
      </div>

      <ConfirmDialog
        open={pendingToggle !== null}
        onOpenChange={(open) => { if (!open) setPendingToggle(null); }}
        title={pendingToggle && isSupplierInactive(pendingToggle) ? '¿Activar proveedor?' : '¿Desactivar proveedor?'}
        description={pendingToggle && isSupplierInactive(pendingToggle)
          ? 'El proveedor volverá a estar disponible en las operaciones.'
          : 'El proveedor quedará inactivo y no aparecerá en selecciones futuras.'}
        confirmLabel={pendingToggle && isSupplierInactive(pendingToggle) ? 'Activar' : 'Desactivar'}
        variant={pendingToggle && isSupplierInactive(pendingToggle) ? 'default' : 'destructive'}
        loading={deleteLoading}
        onConfirm={async () => {
          if (!pendingToggle) return;
          const activating = isSupplierInactive(pendingToggle);
          try {
            setDeleteLoading(true);
            await suppliersService.setStatus(pendingToggle.id, activating ? 'ACTIVE' : 'INACTIVE');
            toast.success(activating ? 'Proveedor activado correctamente' : 'Proveedor desactivado correctamente');
            onRefresh();
          } catch (error: any) {
            toast.apiFailure(error, activating ? 'No se pudo activar el proveedor.' : 'No se pudo desactivar el proveedor.');
          } finally {
            setDeleteLoading(false);
            setPendingToggle(null);
          }
        }}
      />

      <ConfirmDialog
        open={pendingDeleteSupplier !== null}
        onOpenChange={(open) => { if (!open) setPendingDeleteSupplier(null); }}
        title="¿Eliminar proveedor?"
        description="Esta acción elimina físicamente el proveedor. No se puede eliminar si tiene facturas, órdenes o pagos asociados; en ese caso, desactívelo para conservar su historial."
        confirmLabel="Eliminar proveedor"
        variant="destructive"
        loading={deleteLoading}
        onConfirm={async () => {
          if (!pendingDeleteSupplier || !canPerform('PURCHASES_PROVIDERS', 'read') || !canPerform('PURCHASES_PROVIDERS', 'delete')) return;
          try {
            setDeleteLoading(true);
            await suppliersService.delete(pendingDeleteSupplier.id);
            toast.success('Proveedor eliminado correctamente');
            setPendingDeleteSupplier(null);
            if (selectedSupplierDetail?.id === pendingDeleteSupplier.id) setSelectedSupplierDetail(null);
            onRefresh();
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'No se pudo eliminar el proveedor');
          } finally {
            setDeleteLoading(false);
          }
        }}
      />

      <Dialog open={importOpen} onOpenChange={(open) => { if (!open && !importing) { setImportRows([]); setImportFile(null); } setImportOpen(open); }}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-3xl overflow-y-auto">
          <DialogHeader data-tour="supplier-import-modal-title"><DialogTitle className="flex items-center gap-2"><Upload className="size-4" /> Importar proveedores</DialogTitle><DialogDescription>Carga una plantilla Excel o CSV. Luego abre la previsualización completa para corregir los datos antes de crear los proveedores.</DialogDescription><PurchaseViewTutorial view="suppliers" context="form" labelOverride="Cómo importar proveedores" stepKeys={['title', 'data', 'actions']} targetPrefix="supplier-import-modal" /></DialogHeader>
          <div className="space-y-4" data-tour="supplier-import-modal-data">
            <div className="rounded-xl border bg-muted/20 p-4 text-xs text-muted-foreground"><p className="font-black uppercase tracking-widest text-foreground">Antes de cargar</p><p className="mt-2">El código se genera automáticamente con el consecutivo de la sucursal. Si el archivo trae un código, se ignorará; los correos e identificaciones repetidas se marcarán como errores. Podrás editar los demás datos antes de confirmar.</p><Button variant="outline" size="sm" className="mt-3 gap-2" onClick={downloadTemplate}><Download className="size-4" /> Descargar plantilla Excel</Button></div>
            <div className="space-y-2"><label className="text-xs font-bold text-muted-foreground">Archivo Excel o CSV de proveedores</label><Input ref={importFileInputRef} type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) readImportFile(file); event.currentTarget.value = ''; }} />{importFile && <div className="flex flex-wrap items-center justify-between gap-2"><p className="break-words text-xs text-muted-foreground">Archivo cargado: <b>{importFile.name}</b> · {importRows.length} filas detectadas</p><Button type="button" variant="ghost" size="sm" className="shrink-0 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={clearSupplierImportFile} disabled={previewLoading || importing}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>}</div>
            <div className="rounded-xl border p-4 text-xs text-muted-foreground"><p className="font-bold text-foreground">Flujo de trabajo</p><ol className="mt-2 list-decimal space-y-1 pl-5"><li>Descarga la plantilla y completa los datos del proveedor.</li><li>Carga el archivo; el sistema lo valida sin guardar todavía.</li><li>Presiona “Previsualizar proveedores” para editar y revisar errores.</li><li>Confirma escribiendo IMPORTAR; solo se guardarán las filas válidas.</li></ol></div>
          </div>
          <DialogFooter className="flex-wrap" data-tour="supplier-import-modal-actions"><Button variant="outline" onClick={() => setImportOpen(false)} disabled={previewLoading}>Cerrar</Button>{importFile && <Button onClick={handleOpenImportPreview} disabled={previewLoading}>Previsualizar proveedores</Button>}</DialogFooter>
        </DialogContent>
      </Dialog>
      <ImportProgressOverlay open={previewLoading} progress={previewProgress} title="Preparando previsualización" description="Leyendo el archivo, validando columnas y preparando los proveedores para revisión." />

      <Dialog open={createOpen} onOpenChange={(open) => { if (!open && !saving) setCreateOpen(false); }}>
        <DialogContent className="!flex !max-h-[92vh] w-[calc(100vw-1rem)] !max-w-[min(94vw,1400px)] !flex-col overflow-hidden rounded-3xl p-0">
          <DialogHeader className="border-b border-border/40 px-5 py-5 sm:px-7" data-tour="purchases-form-title">
          <DialogTitle className="nh-module-title">Nuevo proveedor</DialogTitle>
            <DialogDescription>Completa los datos del proveedor y sus condiciones de contacto.</DialogDescription>
            <PurchaseViewTutorial view="suppliers" context="form" />
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-7" data-tour="purchases-form-data">
            <section className="space-y-3">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Identificación</h3></div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2 xl:col-span-2"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre *</label><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nombre del proveedor" className="h-11 rounded-xl" autoFocus /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo</label><Select value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v as 'COMPANY' | 'INDIVIDUAL' })}><SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="COMPANY">Empresa</SelectItem><SelectItem value="INDIVIDUAL">Individual</SelectItem></SelectContent></Select></div>
                {draft.type === 'COMPANY' && <div className="space-y-1.5 sm:col-span-2 xl:col-span-2"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre de empresa</label><Input value={draft.companyName} onChange={(e) => setDraft({ ...draft, companyName: e.target.value })} placeholder="Razón social" className="h-11 rounded-xl" /></div>}
                <NicaraguanRucInput id="supplier-create-ruc" value={draft.ruc} onChange={(ruc) => setDraft({ ...draft, ruc })} required={draft.type === 'COMPANY'} className="h-11 rounded-xl" />
              </div>
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5">
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={draft.isCreditor} onChange={(e) => setDraft({ ...draft, isCreditor: e.target.checked })} /> Es acreedor</label>
              <p className="text-xs text-muted-foreground">Un acreedor no vende mercadería: es alguien a quien se le debe (préstamo, servicio, impuesto). Se identifica aparte y su deuda se registra en la cuenta contable que elija.</p>
              {draft.isCreditor && <AccountingAccountSelect label="Cuenta contable del acreedor" required={false} value={draft.creditorAccountId} onChange={(creditorAccountId) => setDraft({ ...draft, creditorAccountId })} />}
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5" data-tour="purchases-form-summary">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Contacto</h3><p className="text-xs text-muted-foreground">Mantén actualizados los datos de contacto del proveedor.</p></div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Persona de contacto</label><Input value={draft.contactName} onChange={(e) => setDraft({ ...draft, contactName: e.target.value })} placeholder="Maria Lopez" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Email</label><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="proveedor@correo.com" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Teléfono</label><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="8888-1111" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Ciudad</label><Input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="Managua" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">País</label><Input value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })} placeholder="Nicaragua" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5 sm:col-span-2 xl:col-span-2"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Dirección</label><Input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} placeholder="Calle, número y referencias" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</label><div className="flex h-11 items-center rounded-xl border border-primary/20 bg-primary/5 px-3 text-sm font-bold text-primary">{editingSupplier ? 'Usa el botón Activar / Desactivar' : 'Activo al crear'}</div></div>
              </div>
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5">
              {supplierCreditTerms && <SupplierCreditTermsFields idPrefix="supplier" creditDays={draft.creditDays} creditLimit={draft.creditLimit} onChange={(change) => setDraft({ ...draft, ...change })} />}
              {editingSupplier?.payableAccountCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2">
                  <p className="text-sm">Cuenta por pagar recordada: <span className="font-bold">{editingSupplier.payableAccountCode}</span></p>
                  <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={handleForgetPayableAccount}>Olvidar y volver a preguntar</Button>
                </div>
              )}
              <div><h3 className="text-sm font-black uppercase tracking-widest">Notas</h3><p className="text-xs text-muted-foreground">Referencia interna del proveedor. En importaciones, las empresas sin RUC recibirán un aviso y la nota “RUC pendiente”.</p></div>
              <Textarea id="supplier-create-notes" aria-label="Notas del proveedor" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Código anterior: CLN0001" rows={3} className="rounded-xl" />
            </section>
          </div>
          <DialogFooter className="flex-wrap gap-2 border-t border-border/40 px-5 py-4 sm:px-7" data-tour="purchases-form-actions">
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving} className="w-full rounded-xl sm:w-auto">Cancelar</Button>
            <Button onClick={handleSave} disabled={saving || (draft.type === 'COMPANY' && !normalizeNicaraguanRuc(draft.ruc)) || (Boolean(normalizeNicaraguanRuc(draft.ruc)) && !isNicaraguanRucValid(draft.ruc))} className="w-full rounded-xl font-bold sm:w-auto">{saving ? 'Guardando...' : 'Guardar proveedor'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={(open) => { if (!open && !saving) { setEditOpen(false); setEditingSupplier(null); } }}>
        <DialogContent className="!flex !max-h-[92vh] w-[calc(100vw-1rem)] !max-w-[min(94vw,720px)] !flex-col overflow-hidden rounded-3xl p-0">
          <DialogHeader className="border-b border-border/40 px-5 py-5 sm:px-7" data-tour="purchases-form-title">
            <DialogTitle className="nh-module-title">Editar proveedor</DialogTitle>
            <DialogDescription>Actualiza la información del proveedor.</DialogDescription>
            <PurchaseViewTutorial view="suppliers" context="form" />
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-7" data-tour="purchases-form-data">
            <section className="space-y-3">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Identificación</h3><p className="text-xs text-muted-foreground">El código del proveedor no se puede modificar.</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Código</label><div className="flex h-11 items-center rounded-xl border border-input bg-muted/30 px-3 text-sm text-muted-foreground">{draft.code || '—'}</div></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre *</label><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Nombre del proveedor" className="h-11 rounded-xl" autoFocus /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo</label><Select value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v as 'COMPANY' | 'INDIVIDUAL' })}><SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="COMPANY">Empresa</SelectItem><SelectItem value="INDIVIDUAL">Individual</SelectItem></SelectContent></Select></div>
                {draft.type === 'COMPANY' && <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre de empresa</label><Input value={draft.companyName} onChange={(e) => setDraft({ ...draft, companyName: e.target.value })} placeholder="Razón social" className="h-11 rounded-xl" /></div>}
                <NicaraguanRucInput id="supplier-edit-ruc" value={draft.ruc} onChange={(ruc) => setDraft({ ...draft, ruc })} required={draft.type === 'COMPANY'} className="h-11 rounded-xl" />
              </div>
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5">
              <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={draft.isCreditor} onChange={(e) => setDraft({ ...draft, isCreditor: e.target.checked })} /> Es acreedor</label>
              <p className="text-xs text-muted-foreground">Un acreedor no vende mercadería: es alguien a quien se le debe (préstamo, servicio, impuesto). Se identifica aparte y su deuda se registra en la cuenta contable que elija.</p>
              {draft.isCreditor && <AccountingAccountSelect label="Cuenta contable del acreedor" required={false} value={draft.creditorAccountId} onChange={(creditorAccountId) => setDraft({ ...draft, creditorAccountId })} />}
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5" data-tour="purchases-form-summary">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Contacto</h3><p className="text-xs text-muted-foreground">Mantén actualizados los datos de contacto del proveedor.</p></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Persona de contacto</label><Input value={draft.contactName} onChange={(e) => setDraft({ ...draft, contactName: e.target.value })} placeholder="Maria Lopez" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Email</label><Input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="proveedor@correo.com" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Teléfono</label><Input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} placeholder="8888-1111" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Ciudad</label><Input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="Managua" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">País</label><Input value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })} placeholder="Nicaragua" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5 sm:col-span-2"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Dirección</label><Input value={draft.address} onChange={(e) => setDraft({ ...draft, address: e.target.value })} placeholder="Calle, número y referencias" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</label><div className="flex h-11 items-center rounded-xl border border-border bg-muted/20 px-3 text-sm font-bold text-muted-foreground">Usa el botón Activar / Desactivar</div></div>
              </div>
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5">
              {supplierCreditTerms && <SupplierCreditTermsFields idPrefix="supplier" creditDays={draft.creditDays} creditLimit={draft.creditLimit} onChange={(change) => setDraft({ ...draft, ...change })} />}
              {editingSupplier?.payableAccountCode && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2">
                  <p className="text-sm">Cuenta por pagar recordada: <span className="font-bold">{editingSupplier.payableAccountCode}</span></p>
                  <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={handleForgetPayableAccount}>Olvidar y volver a preguntar</Button>
                </div>
              )}
              {editingSupplier && <PartyAccountField key={editingSupplier.id} kind="suppliers" id={String(editingSupplier.id)} />}
              <div><h3 className="text-sm font-black uppercase tracking-widest">Notas</h3><p className="text-xs text-muted-foreground">Referencia interna del proveedor. En importaciones, las empresas sin RUC recibirán un aviso y la nota “RUC pendiente”.</p></div>
              <Textarea id="supplier-edit-notes" aria-label="Notas del proveedor" value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Código anterior: CLN0001" rows={3} className="rounded-xl" />
            </section>
          </div>
          <DialogFooter className="flex-wrap gap-2 border-t border-border/40 px-5 py-4 sm:px-7" data-tour="purchases-form-actions">
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={saving} className="w-full rounded-xl sm:w-auto">Cancelar</Button>
            <Button onClick={handleSave} disabled={saving || (draft.type === 'COMPANY' && !normalizeNicaraguanRuc(draft.ruc)) || (Boolean(normalizeNicaraguanRuc(draft.ruc)) && !isNicaraguanRucValid(draft.ruc))} className="w-full rounded-xl font-bold sm:w-auto">{saving ? 'Guardando...' : 'Guardar cambios'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <SupplierDetailDrawer
        supplierId={selectedSupplierDetail?.id ?? null}
        supplierSnapshot={selectedSupplierDetail}
        canExport={canPerform('PURCHASES_PROVIDERS', 'export')}
        extraActions={selectedSupplierDetail ? <>
          {canPerform('PURCHASES_PROVIDERS', 'edit') && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setSelectedSupplierDetail(null); handleOpenEdit(selectedSupplierDetail); }}><Pencil className="mr-1.5 size-3.5" />Editar</Button>}
          {canPerform('PURCHASES_PROVIDERS', 'deactivate') && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setSelectedSupplierDetail(null); setPendingToggle(selectedSupplierDetail); }}><Ban className="mr-1.5 size-3.5" />{isSupplierInactive(selectedSupplierDetail) ? 'Activar' : 'Inactivar'}</Button>}
        </> : undefined}
        onOpenChange={(open) => !open && setSelectedSupplierDetail(null)}
      />
    </div>
  );
}
