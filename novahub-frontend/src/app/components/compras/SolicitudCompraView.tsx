import { formatDateOnly } from '../../utils/dateFormat';
import { useState, useMemo, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  ClipboardList, Eye, X, AlertTriangle, Trash2,
  CheckCircle, Send, Ban,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Label } from '../ui/label';
import { Card, CardContent } from '../ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Combobox } from '../ui/Combobox';
import { toast } from '@/app/services/toast';
import { purchaseRequestsService, purchaseManagementService } from '../../services/compras.service';
import type { PurchaseRequestSummary } from '../../services/compras.service';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { SupplierOrderCodeField } from './SupplierOrderCodeField';
import type { Product, PurchaseRequest, PurchaseManagement, Warehouse, Supplier } from '../../types';
import type { SalesPaginationControls } from '../../types';
import { cn } from '../ui/utils';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { PromptDialog } from '../ui/PromptDialog';
import { PurchaseKpiCard } from './PurchaseKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { PurchaseViewTutorial } from './PurchaseViewTutorial';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from './PurchaseAlertsButton';
import { EditableDataTable, type ColumnDef } from '../ui/EditableDataTable';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat, PdfExportScope } from '../../utils/pdfDownloadFormats';
import { generatePurchaseListPDF, generatePurchaseRecordPDF } from '../../utils/purchaseExports';
import { SalesDocumentDetailSheet, type SalesDocumentPanelData } from '../ventas/SalesDocumentDetailSheet';
import { getPurchasePriorityOption } from '../../utils/purchasePriority';
import { fetchAllPaginatedRows } from '../../utils/export-utils';
import { beginNotificationAction, completeNotificationAction } from '../../services/notification-action-coordinator';
import { WORKFLOW_DEPENDENCIES, workflowDependencyState } from '../../types/workflow-dependencies';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { SalesListToolbar } from '../ventas/SalesListToolbar';
import { useSingleFlight } from '../../hooks/useSingleFlight';

const STATUS_STYLES: Record<string, string> = {
  DRAFT: 'bg-primary/10 text-primary',
  SUBMITTED: 'bg-primary/10 text-primary',
  RECEIVED: 'bg-primary/10 text-primary',
  IN_REVIEW: 'bg-primary/10 text-primary',
  IN_QUOTATION: 'bg-primary/10 text-primary',
  PENDING_APPROVAL: 'bg-primary/10 text-primary',
  APPROVED: 'bg-primary/10 text-primary',
  REJECTED: 'bg-primary/10 text-primary',
  RETURNED_FOR_CORRECTION: 'bg-primary/10 text-primary',
  CONVERTED_TO_ORDER: 'bg-primary/10 text-primary',
  CLOSED: 'bg-primary/10 text-primary',
  CANCELLED: 'bg-primary/10 text-primary',
};

const PRIORITY_STYLES: Record<string, string> = {
  NORMAL: 'bg-primary/10 text-primary',
  URGENT: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  CRITICAL: 'bg-destructive/10 text-destructive',
};

function PurchasePriorityBadge({ value, className }: { value: unknown; className?: string }) {
  const priority = getPurchasePriorityOption(value);
  return <Badge variant="outline" className={cn(className, 'border-none px-2 py-0.5 text-[9px] font-black uppercase tracking-widest', PRIORITY_STYLES[priority.value])}>{priority.label}</Badge>;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Pendiente', SUBMITTED: 'Pendiente', RECEIVED: 'Pendiente',
  IN_REVIEW: 'Pendiente', IN_QUOTATION: 'Pendiente',
  PENDING_APPROVAL: 'Pendiente', APPROVED: 'Aprobada',
  REJECTED: 'Anulada', RETURNED_FOR_CORRECTION: 'Pendiente',
  CONVERTED_TO_ORDER: 'Aprobada', CLOSED: 'Aprobada', CANCELLED: 'Anulada',
};

const REQUEST_STATUS_OPTIONS = ['PENDING_APPROVAL', 'APPROVED', 'CANCELLED'] as const;

type RequestActionState = {
  request: PurchaseRequest;
  action: 'approve' | 'cancel';
};

function normalizeRequestStatus(status?: string): 'PENDING_APPROVAL' | 'APPROVED' | 'CANCELLED' {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'APPROVED' || normalized === 'CONVERTED_TO_ORDER' || normalized === 'CLOSED') return 'APPROVED';
  if (normalized === 'CANCELLED' || normalized === 'REJECTED') return 'CANCELLED';
  return 'PENDING_APPROVAL';
}

function getPurchaseRequestRequesterName(request: PurchaseRequest): string {
  const employeeName = [request.requestedBy?.firstName, request.requestedBy?.lastName].filter(Boolean).join(' ').trim();
  return employeeName || request.requestedBySalesSeller?.name || '';
}

interface SolicitudCompraViewProps {
  data: PurchaseRequest[];
  summaryData?: PurchaseRequestSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading?: boolean;
  onRefresh: () => void;
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  onStatusChange?: (value: string) => void;
  purchaseAlert?: PurchaseAlertDetail;
  warehouseCatalog?: Warehouse[];
  supplierCatalog?: Supplier[];
  productCatalog?: Product[];
  selectedBranchId?: string;
  supplierCatalogLoading?: boolean;
  supplierCatalogError?: boolean;
}

export function SolicitudCompraView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, pagination, onSearchChange, onStatusChange, purchaseAlert, warehouseCatalog: _warehouseCatalog, supplierCatalog = [], selectedBranchId = '', supplierCatalogLoading = false, supplierCatalogError = false }: SolicitudCompraViewProps) {
  const guard = useSingleFlight();
  const { user, canPerform } = useAuth();
  const canReadRequests = canPerform('PURCHASES_REQUESTS', 'read');
  const canExportRequests = canPerform('PURCHASES_REQUESTS', 'export');
  const canApproveRequests = canReadRequests && canPerform('PURCHASES_REQUESTS', 'approve');
  const canCancelRequests = canReadRequests && canPerform('PURCHASES_REQUESTS', 'cancel');
  const canDeleteManagement = canReadRequests && canPerform('PURCHASES_REQUESTS', 'deleteManagement');
  const canSubmitManagement = canReadRequests && canPerform('PURCHASES_REQUESTS', 'submit');
  // La gestión ocurre dentro de la vista Solicitudes; no es una vista
  // independiente del sidebar ni necesita una fila propia en la matriz.
  const canApproveManagement = canReadRequests && canPerform('PURCHASES_REQUESTS', 'approve');
  const canRejectManagement = canReadRequests && canPerform('PURCHASES_REQUESTS', 'reject');
  const canConvertManagement = canReadRequests && canPerform('PURCHASES_REQUESTS', 'convert');
  const supplierDependencyState = workflowDependencyState({
    isLoading: supplierCatalogLoading,
    isError: supplierCatalogError,
    data: supplierCatalog,
  });
  const supplierDependencyMessages = WORKFLOW_DEPENDENCIES.PURCHASE_REQUEST_APPROVAL_SUPPLIER.messages;
  const { exchangeRate: globalRate, displayCurrency, displayCurrencyLabel, displayMode, convertDisplayAmount, convertBetweenCurrencies, formatConvertedAmount } = useCurrency();
  const [search, setSearch] = useState('');
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);
  const [detailOpen, setDetailOpen] = useState<PurchaseRequest | null>(null);

  // Mantiene el panel de detalle sincronizado con la lista: si el documento cambia de estado, se actualiza sin cerrar el panel.

  useEffect(() => {

    if (!Array.isArray(data)) return;

    setDetailOpen((current) => {

      if (!current) return current;

      const fresh = (data as any[]).find((row) => row?.id === (current as any).id);

      return fresh && fresh !== current ? ({ ...current, ...fresh } as typeof current) : current;

    });

  }, [data]);
  const fuelTrace = useEnabledTenantFeatures().has('SALES_FUEL_TRACE_REPORT');
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [pendingApproveManagement, setPendingApproveManagement] = useState<PurchaseManagement | null>(null);
  const [pendingSubmitManagement, setPendingSubmitManagement] = useState<PurchaseManagement | null>(null);
  const [pendingDeleteManagement, setPendingDeleteManagement] = useState<PurchaseManagement | null>(null);
  const [pendingRejectManagement, setPendingRejectManagement] = useState<PurchaseManagement | null>(null);
  const [pendingConvertManagement, setPendingConvertManagement] = useState<PurchaseManagement | null>(null);
  const [pendingRequestAction, setPendingRequestAction] = useState<RequestActionState | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  // Radix mantiene el contenido montado durante el cierre animado. Conservamos
  // la intención visual para evitar que el título cambie a "Anular" un instante
  // antes de desmontar el diálogo de aprobación.
  const [requestActionPresentation, setRequestActionPresentation] = useState<RequestActionState | null>(null);
  const [approvalSupplierId, setApprovalSupplierId] = useState('');

  const filtered = useMemo(() => {
    return data.filter(r => {
      if (statusFilter !== 'all' && normalizeRequestStatus(r.status) !== statusFilter) return false;
      if (!search) return true;
      const s = search.toLowerCase();
      return (r.number || '').toLowerCase().includes(s)
        || getPurchaseRequestRequesterName(r).toLowerCase().includes(s)
        || (r.warehouse?.name?.toLowerCase().includes(s))
        || (r.supplier?.name?.toLowerCase().includes(s))
        || (r.management?.[0]?.supplier?.name?.toLowerCase().includes(s));
    });
  }, [data, search, statusFilter]);
  const hasRequestSummary = Boolean(summaryData && !summaryLoading && !summaryError);
  const summaryStatusCounts = Object.entries(summaryData?.statusCounts || {}).reduce<Record<'PENDING_APPROVAL' | 'APPROVED' | 'CANCELLED', number>>((counts, [status, count]) => {
    const normalizedStatus = normalizeRequestStatus(status);
    counts[normalizedStatus] += Number(count || 0);
    return counts;
  }, { PENDING_APPROVAL: 0, APPROVED: 0, CANCELLED: 0 });

  const handleExportListPdf = async (format: PdfDownloadFormat, scope: PdfExportScope = 'page', exportFilter = 'all') => {
    const exportToastId = toast.loading('Generando reporte de solicitudes...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<PurchaseRequest>((page, pageSize) => purchaseRequestsService.getAll({
          page,
          pageSize,
          report: true,
          export: true,
          light: true,
          search: search.trim() || undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          branchId: selectedBranchId || undefined,
        }))
        : data;
      const exportRows = allRows.filter((request) => {
        if (exportFilter === 'approved' && normalizeRequestStatus(request.status) !== 'APPROVED') return false;
        if (statusFilter !== 'all' && normalizeRequestStatus(request.status) !== statusFilter) return false;
        if (!search) return true;
        const value = search.toLowerCase();
        return (request.number || '').toLowerCase().includes(value)
          || getPurchaseRequestRequesterName(request).toLowerCase().includes(value)
          || (request.warehouse?.name?.toLowerCase().includes(value))
          || (request.supplier?.name?.toLowerCase().includes(value))
          || (request.management?.[0]?.supplier?.name?.toLowerCase().includes(value));
      });
      const totalRequests = exportRows.reduce((sum, request) => {
        const management = request.management?.[0];
        if (!management) return sum;
        return sum + convertBetweenCurrencies(
          Number(management.total || 0),
          (management.currency || displayCurrency) as any,
          displayCurrency as any,
          Number(management.exchangeRate || globalRate || 1),
          Number(globalRate || 1),
        );
      }, 0);
      await generatePurchaseListPDF({
        title: 'Solicitudes de compra',
        rows: exportRows,
        subtitle: [`Búsqueda: ${search || 'Todas'}`, `Estado: ${statusFilter}`, selectedBranchId ? `Sucursal: ${selectedBranchId}` : '', exportFilter === 'approved' ? 'Solo aprobadas' : ''].filter(Boolean).join(' · '),
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
        format,
        targetKey: 'compras.purchase-request',
        summary: { label: 'Total general', value: formatConvertedAmount(totalRequests, displayCurrency as any, globalRate), columnIndex: 3 },
        summaryPlacement: 'footer',
        columns: [
          { label: 'N° Solicitud', value: (row) => row.number },
          { label: 'Proveedor', value: (row) => row.supplier?.name || row.management?.[0]?.supplier?.name || 'Sin proveedor' },
          { label: 'Fecha', value: (row) => row.date ? formatDateOnly(row.date) : '—' },
          { label: 'Total', align: 'right', value: (row) => { const management = row.management?.[0]; return management ? formatRequestAmount(management.total, management.currency, management.exchangeRate) : '—'; } },
          { label: 'Estado', align: 'center', value: (row) => STATUS_LABELS[normalizeRequestStatus(row.status)] },
        ],
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el reporte', { id: exportToastId });
    }
  };

  const handleExportListExcel = async (scope: PdfExportScope = 'page', exportFilter = 'all') => {
    const exportToastId = toast.loading('Preparando Excel de solicitudes de compra...');
    try {
      const allRows = scope === 'all'
        ? await fetchAllPaginatedRows<PurchaseRequest>((page, pageSize) => purchaseRequestsService.getAll({
          page, pageSize, report: true, export: true, light: true,
          search: search.trim() || undefined,
          status: statusFilter !== 'all' ? statusFilter : undefined,
          branchId: selectedBranchId || undefined,
        }))
        : data;
      const exportRows = allRows.filter((request) => {
        if (exportFilter === 'approved' && normalizeRequestStatus(request.status) !== 'APPROVED') return false;
        if (statusFilter !== 'all' && normalizeRequestStatus(request.status) !== statusFilter) return false;
        if (!search) return true;
        const value = search.toLowerCase();
        return [request.number, getPurchaseRequestRequesterName(request), request.warehouse?.name, request.supplier?.name, request.management?.[0]?.supplier?.name].filter(Boolean).join(' ').toLowerCase().includes(value);
      });
      createReportWorkbook({
        fileName: 'solicitudes_de_compra.xlsx',
        sheets: [
          { name: 'Solicitudes', rows: exportRows.map((request) => { const management = request.management?.[0]; const sourceCurrency = management?.currency || displayCurrency; return { Numero: request.number || '—', Solicitante: getPurchaseRequestRequesterName(request) || '—', Proveedor: request.supplier?.name || management?.supplier?.name || 'Sin proveedor', Fecha: request.date || '—', Estado: STATUS_LABELS[normalizeRequestStatus(request.status)], Total: convertDisplayAmount(Number(management?.total || 0), sourceCurrency, management?.exchangeRate), Moneda: displayMode === 'ORIGINAL' ? sourceCurrency : displayCurrency }; }) },
          { name: 'Detalle', rows: exportRows.flatMap((request) => (request.items || []).map((item: any) => ({ Solicitud: request.number || request.id, Producto: item.product?.name || item.name || item.description || '—', Codigo: item.product?.code || item.sku || '—', Cantidad: Number(item.quantity || 0), Observaciones: item.notes || '—' }))) },
        ],
        filters: { Buscar: search, Estado: statusFilter, Alcance: scope === 'all' ? 'Todos los registros' : 'Página visible', Moneda: displayMode === 'ORIGINAL' ? 'Original por operación' : displayCurrencyLabel },
      });
      toast.success('Excel de solicitudes descargado', { id: exportToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo generar el Excel', { id: exportToastId });
    }
  };

  const getActiveManagement = (pr: PurchaseRequest): PurchaseManagement | undefined =>
    pr.management?.[0];
  const getRequestSupplierId = (pr: PurchaseRequest) => pr.supplierId || getActiveManagement(pr)?.supplierId || '';
  const actionButtonClass = 'rounded-lg text-muted-foreground hover:bg-muted/40 hover:text-foreground transition-colors';
  const actionIconClass = 'size-3.5';

  const renderRequestActions = (req: PurchaseRequest, card = false) => {
    const requestStatus = normalizeRequestStatus(req.status);
    const isPending = requestStatus === 'PENDING_APPROVAL';
    const isLoading = actionLoading === req.id;
    const buttonClass = 'size-8 rounded-lg';
    return (
      <div className={cn('flex flex-wrap items-center justify-end gap-1', card && 'w-full')} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        <Button type="button" variant="ghost" size="icon" className={cn(actionButtonClass, buttonClass)} onClick={() => setDetailOpen(req)} title="Ver detalle" aria-label="Ver detalle de la solicitud">
          <Eye className={actionIconClass} />
        </Button>
        {canApproveRequests && isPending && (
          <Button type="button" variant="ghost" size="icon" className={cn(actionButtonClass, buttonClass)} onClick={() => handleRequestApprove(req)} disabled={isLoading} title="Aprobar solicitud y enviar a órdenes de compra" aria-label="Aprobar solicitud y enviar a órdenes de compra">
            <Send className={actionIconClass} />
          </Button>
        )}
        {canCancelRequests && isPending && (
          <Button type="button" variant="ghost" size="icon" className={cn(actionButtonClass, buttonClass)} onClick={() => handleRequestCancel(req)} disabled={isLoading} title="Anular solicitud de compra" aria-label="Anular solicitud de compra">
            <Ban className={actionIconClass} />
          </Button>
        )}
      </div>
    );
  };

  const columns: ColumnDef<PurchaseRequest>[] = [
    {
      key: 'number',
      header: 'N° Solicitud',
      width: '140px',
      render: (value) => <span className="font-mono text-xs font-black text-primary">{value}</span>,
    },
    {
      key: 'status',
      header: 'Estado',
      width: '150px',
      render: (_value, row) => {
        const mgmt = getActiveManagement(row);
        const status = normalizeRequestStatus(row.status);
        return (
          <div className="flex flex-wrap items-center gap-1">
            <Badge variant="outline" className={cn('min-w-0 max-w-full whitespace-normal break-words border-none px-2 py-0.5 text-[9px] font-black uppercase tracking-widest [overflow-wrap:anywhere]', STATUS_STYLES[status])}>
              {STATUS_LABELS[status]}
            </Badge>
            {mgmt && mgmt.status === 'PENDING_APPROVAL' && (
              <Badge className="border-orange-500/20 bg-orange-500/10 text-[8px] text-orange-500">Gestión</Badge>
            )}
          </div>
        );
      },
    },
    {
      key: 'priority',
      header: 'Prioridad',
      width: '115px',
      render: (value) => <PurchasePriorityBadge value={value} />,
    },
    {
      key: 'supplier',
      header: 'Proveedor',
      width: '210px',
      render: (_value, row) => {
        const mgmt = getActiveManagement(row);
        return <span className="text-sm font-bold">{row.supplier?.name || mgmt?.supplier?.name || <span className="text-muted-foreground/50">—</span>}</span>;
      },
    },
    {
      key: 'total',
      header: 'Total',
      width: '150px',
      render: (_value, row) => {
        const mgmt = getActiveManagement(row);
        return mgmt
          ? <span className="font-mono text-xs font-black tabular-nums">{formatRequestAmount(mgmt.total, mgmt.currency, mgmt.exchangeRate)}</span>
          : <span className="text-muted-foreground/50">—</span>;
      },
    },
    {
      key: 'items',
      header: 'Ítems',
      width: '85px',
      render: (_value, row) => <span className="text-xs font-semibold tabular-nums">{row.items?.length || 0}</span>,
    },
    {
      key: 'requestedBy',
      header: 'Solicitante',
      width: '190px',
      render: (_value, row) => <span className="text-xs">{getPurchaseRequestRequesterName(row) || '—'}</span>,
    },
    {
      key: 'date',
      header: 'Fecha',
      width: '115px',
      render: (value) => <span className="text-xs text-muted-foreground">{value ? new Date(value).toLocaleDateString() : '—'}</span>,
    },
  ];

  const handleApproveManagement = (mgmt: PurchaseManagement) => {
    if (!canApproveManagement) return;
    setPendingApproveManagement(mgmt);
  };

  const handleSubmitManagement = (mgmt: PurchaseManagement) => {
    if (!canSubmitManagement || mgmt.status !== 'DRAFT') return;
    setPendingSubmitManagement(mgmt);
  };

  const handleDeleteManagement = (mgmt: PurchaseManagement) => {
    if (!canDeleteManagement || mgmt.status !== 'DRAFT') return;
    setPendingDeleteManagement(mgmt);
  };

  const confirmDeleteManagement = guard('confirmDeleteManagement', async () => {
    if (!canDeleteManagement || !pendingDeleteManagement || pendingDeleteManagement.status !== 'DRAFT') return;
    const mgmt = pendingDeleteManagement;
    setActionLoading(mgmt.id);
    const actionToken = beginNotificationAction();
    const deleteToastId = toast.loading('Eliminando gestión de compra...');
    try {
      await purchaseManagementService.delete(mgmt.id);
      toast.success('Gestión de compra eliminada', { id: deleteToastId });
      setPendingDeleteManagement(null);
      setDetailOpen(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al eliminar la gestión de compra', { id: deleteToastId });
    } finally { completeNotificationAction(actionToken); setActionLoading(null); }
  });

  const confirmSubmitManagement = guard('confirmSubmitManagement', async () => {
    if (!canSubmitManagement || !pendingSubmitManagement) return;
    const mgmt = pendingSubmitManagement;
    setActionLoading(mgmt.id);
    const actionToken = beginNotificationAction();
    const submitToastId = toast.loading('Enviando gestión a aprobación...');
    try {
      await purchaseManagementService.submit(mgmt.id);
      toast.success('Gestión enviada a aprobación', { id: submitToastId });
      setPendingSubmitManagement(null);
      onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al enviar la gestión a aprobación', { id: submitToastId });
    } finally { completeNotificationAction(actionToken); setActionLoading(null); }
  });

  const confirmApproveManagement = guard('confirmApproveManagement', async () => {
    if (!canApproveManagement) return;
    if (!pendingApproveManagement) return;
    const mgmt = pendingApproveManagement;
    setActionLoading(mgmt.id);
    const actionToken = beginNotificationAction();
    const approveToastId = toast.loading('Aprobando gestión de compra...');
    try { await purchaseManagementService.approve(mgmt.id); toast.success('Gestión aprobada', { id: approveToastId }); setPendingApproveManagement(null); onRefresh(); }
    catch (e: any) { toast.error(e?.message || 'Error al aprobar', { id: approveToastId }); }
    finally { completeNotificationAction(actionToken); setActionLoading(null); }
  });

  const handleRejectManagement = guard('handleRejectManagement', async (mgmt: PurchaseManagement) => {
    if (!canRejectManagement) return;
    setPendingRejectManagement(mgmt);
  });

  const confirmRejectManagement = guard('confirmRejectManagement', async (rejectReason: string) => {
    if (!canRejectManagement) return;
    if (!pendingRejectManagement) return;
    const mgmt = pendingRejectManagement;
    setActionLoading(mgmt.id);
    const actionToken = beginNotificationAction();
    const rejectToastId = toast.loading('Rechazando gestión de compra...');
    try { await purchaseManagementService.reject(mgmt.id, rejectReason || undefined); toast.success('Gestión rechazada', { id: rejectToastId }); setPendingRejectManagement(null); onRefresh(); }
    catch (e: any) { toast.error(e?.message || 'Error al rechazar', { id: rejectToastId }); }
    finally { completeNotificationAction(actionToken); setActionLoading(null); }
  });

  const handleConvertToOrder = guard('handleConvertToOrder', async (mgmt: PurchaseManagement) => {
    if (!canConvertManagement) return;
    setPendingConvertManagement(mgmt);
  });

  const confirmConvertToOrder = guard('confirmConvertToOrder', async () => {
    if (!canConvertManagement) return;
    if (!pendingConvertManagement) return;
    const mgmt = pendingConvertManagement;
    setActionLoading(mgmt.id);
    const actionToken = beginNotificationAction();
    const convertToastId = toast.loading('Generando orden de compra desde la gestión...');
    try {
      const order = await purchaseManagementService.convertToOrder(mgmt.id);
      toast.success(`Orden de compra #${order.number} generada`, { id: convertToastId });
      setPendingConvertManagement(null);
      onRefresh();
    } catch (e: any) { toast.error(e?.message || 'Error al convertir', { id: convertToastId }); }
    finally { completeNotificationAction(actionToken); setActionLoading(null); }
  });

  const handleRequestApprove = (req: PurchaseRequest) => {
    if (!canApproveRequests) return;
    if (normalizeRequestStatus(req.status) !== 'PENDING_APPROVAL') return;
    setApprovalSupplierId(getRequestSupplierId(req));
    const action: RequestActionState = { request: req, action: 'approve' };
    setRequestActionPresentation(action);
    setPendingRequestAction(action);
  };

  const handleRequestCancel = (req: PurchaseRequest) => {
    if (!canCancelRequests) return;
    if (normalizeRequestStatus(req.status) !== 'PENDING_APPROVAL') return;
    setApprovalSupplierId('');
    const action: RequestActionState = { request: req, action: 'cancel' };
    setCancelReason('');
    setCancelReasonAttempted(false);
    setRequestActionPresentation(action);
    setPendingRequestAction(action);
  };

  const confirmRequestAction = guard('confirmRequestAction', async (): Promise<boolean> => {
    if (!pendingRequestAction) return false;
    const { request: req, action } = pendingRequestAction;
    if (action === 'approve' && !canApproveRequests) return false;
    if (action === 'cancel' && !canCancelRequests) return false;
    if (action === 'approve' && !approvalSupplierId) {
      toast.error('Seleccione un proveedor para aprobar la solicitud.');
      return false;
    }
    if (action === 'cancel' && !cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
    setActionLoading(req.id);
    const actionToken = beginNotificationAction();
    const requestToastId = toast.loading(action === 'approve' ? 'Aprobando solicitud y generando orden de compra...' : 'Anulando solicitud de compra...');
    try {
      if (action === 'approve') {
        await purchaseRequestsService.approve(req.id, approvalSupplierId);
        toast.success(`${req.number} aprobada y enviada a órdenes de compra`, { id: requestToastId });
      } else {
        await purchaseRequestsService.changeStatus(req.id, 'CANCELLED', cancelReason.trim());
        toast.success(`${req.number} → Anulada`, { id: requestToastId });
      }
      setPendingRequestAction(null);
      setApprovalSupplierId('');
      setCancelReason('');
      setCancelReasonAttempted(false);
      onRefresh();
      return true;
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || `Error al ${action === 'approve' ? 'aprobar y enviar' : 'anular'} la solicitud`, { id: requestToastId });
      return false;
    }
    finally { completeNotificationAction(actionToken); setActionLoading(null); }
  });

  const formatRequestAmount = (amount: number | string | undefined | null, currency?: string, rate?: number) =>
    formatConvertedAmount(Number(amount || 0), (currency || displayCurrency) as any, rate ?? globalRate);

  const handleDownloadRequestPdf = async (request: PurchaseRequest, format: PdfDownloadFormat = 'configured') => {
    if (!canExportRequests) return;
    const pdfToastId = toast.loading('Generando PDF de la solicitud de compra...');
    try {
      const management = getActiveManagement(request);
      await generatePurchaseRecordPDF({
        format,
        targetKey: 'compras.purchase-request',
        document: {
          title: 'Solicitud de compra',
          number: request.number,
          date: request.date ? formatDateOnly(request.date) : undefined,
          status: STATUS_LABELS[normalizeRequestStatus(request.status)],
          supplier: request.supplier?.name || management?.supplier?.name || 'Sin proveedor',
          fields: [
            { label: 'Solicitante', value: getPurchaseRequestRequesterName(request) || '—' },
            { label: 'Bodega', value: request.warehouse?.name || '—' },
            { label: 'Prioridad', value: getPurchasePriorityOption(request.priority).label },
            { label: 'Fecha requerida', value: request.requiredDate ? new Date(request.requiredDate).toLocaleDateString('es-NI') : '—' },
            ...(management ? [{ label: 'Cotización', value: management.quotationNumber || '—' }, { label: 'Proveedor cotizado', value: management.supplier?.name || '—' }] : []),
          ],
          lines: management?.items?.length
            ? management.items.map((item: any) => ({ description: item.description || 'Artículo sin descripción', code: item.code, productCode: item.productCode, variantId: item.variantId, variantSku: item.variantSku, variantName: item.variantName, variantAttributes: item.variantAttributes, variant: item.variant, quantity: item.quantityProposed || item.quantityRequested || 0, unitPrice: formatRequestAmount(item.unitPrice, management.currency, management.exchangeRate), total: formatRequestAmount(item.total, management.currency, management.exchangeRate) }))
            : (request.items || []).map((item: any) => ({ description: item.description || item.name || 'Artículo sin descripción', code: item.code, productCode: item.productCode, variantId: item.variantId, variantSku: item.variantSku, variantName: item.variantName, variantAttributes: item.variantAttributes, variant: item.variant, quantity: item.quantity || 0, secondary: `Stock actual: ${item.currentStock ?? '—'} · Stock mínimo: ${item.minStock ?? '—'}` })),
          total: management ? formatRequestAmount(management.total, management.currency, management.exchangeRate) : undefined,
          totalLabel: 'Total cotizado',
          notes: request.notes || request.justification,
        },
        tenantName: user?.tenantName || '',
        tenantLogo: user?.sessionBranding?.logo || null,
      });
      toast.success('Previsualización abierta. Descarga o imprime el PDF desde el visor del navegador.', { id: pdfToastId });
    } catch (e: any) {
      toast.error(e?.message || 'No se pudo generar el PDF', { id: pdfToastId });
    }
  };

  const buildRequestPanel = (request: PurchaseRequest): SalesDocumentPanelData => {
    const management = getActiveManagement(request);
    return {
      id: request.id,
      number: request.number,
      title: 'Solicitud de compra',
      customerName: request.supplier?.name || management?.supplier?.name || 'Sin proveedor',
      hideCustomer: true,
      status: normalizeRequestStatus(request.status),
      sourceLabel: management ? 'Gestión de compra' : undefined,
      totalLabel: management ? formatRequestAmount(management.total, management.currency, management.exchangeRate) : 'Sin cotización',
      sourceCurrency: management?.currency,
      sourceExchangeRate: management?.exchangeRate,
      summaryDetails: [
        { label: 'Artículos', value: String(request.items?.length || 0) },
        { label: 'Prioridad', value: getPurchasePriorityOption(request.priority).label },
        { label: 'Bodega', value: request.warehouse?.name || 'No indicada' },
      ],
      metadata: [
        { label: 'Solicitante', value: getPurchaseRequestRequesterName(request) || 'No disponible' },
        { label: 'Proveedor', value: request.supplier?.name || management?.supplier?.name || 'No asignado' },
        { label: 'Fecha requerida', value: request.requiredDate ? new Date(request.requiredDate).toLocaleDateString('es-NI') : 'No disponible' },
        ...(management ? [{ label: 'Cotización', value: management.quotationNumber || 'No indicada' }] : []),
      ],
      lines: management?.items?.length
        ? management.items.map((item: any, index) => ({ id: String(item.id || index), description: item.description || 'Artículo sin descripción', quantity: Number(item.quantityProposed || item.quantityRequested || 0), unitPriceLabel: formatRequestAmount(item.unitPrice, management.currency, management.exchangeRate), totalLabel: formatRequestAmount(item.total, management.currency, management.exchangeRate), secondaryLabel: `Solicitado: ${item.quantityRequested || 0} · Propuesto: ${item.quantityProposed || 0}` }))
        : (request.items || []).map((item: any, index) => ({ id: String(item.id || index), description: item.description || item.name || 'Artículo sin descripción', quantity: Number(item.quantity || 0), secondaryLabel: `Stock actual: ${item.currentStock ?? '—'} · Stock mínimo: ${item.minStock ?? '—'}` })),
      notes: request.notes || request.justification,
    };
  };

  const requestKpis = [
    { title: 'Solicitudes', value: hasRequestSummary ? (statusFilter === 'all' ? summaryData?.total ?? 0 : summaryStatusCounts[normalizeRequestStatus(statusFilter)]) : '—', icon: ClipboardList, color: 'text-blue-500', bg: 'bg-blue-500/10', kind: 'indicator' as const },
    { title: 'Pendientes', value: hasRequestSummary ? summaryStatusCounts.PENDING_APPROVAL : '—', icon: AlertTriangle, color: 'text-primary', bg: 'bg-primary/10', kind: 'filter' as const, filter: 'PENDING_APPROVAL' },
    { title: 'Aprobadas', value: hasRequestSummary ? summaryStatusCounts.APPROVED : '—', icon: CheckCircle, color: 'text-primary', bg: 'bg-primary/10', kind: 'filter' as const, filter: 'APPROVED' },
    { title: 'Anuladas', value: hasRequestSummary ? summaryStatusCounts.CANCELLED : '—', icon: Ban, color: 'text-primary', bg: 'bg-primary/10', kind: 'filter' as const, filter: 'CANCELLED' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
      <ClipboardList className="size-6 text-primary" />
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title" data-tour="purchases-list-title">Solicitudes de Compra</h2><PurchaseViewTutorial view="requests" /></div>
      <Badge variant="secondary" className="text-xs">{data.length}</Badge>
      </div>
      <div className="space-y-2" data-tour="purchases-list-kpis" aria-busy={Boolean(summaryLoading)}>
        <KpiSummaryNotice loading={summaryLoading} error={summaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {requestKpis.map((k) => (
          <PurchaseKpiCard
            key={k.title}
            title={k.title}
            value={k.value}
            icon={k.icon}
            color={k.color}
            bg={k.bg}
            kind={k.kind}
            active={k.filter === statusFilter}
            onClick={k.filter ? () => {
              const next = statusFilter === k.filter ? 'all' : k.filter;
              setStatusFilter(next);
              onStatusChange?.(next);
            } : undefined}
          />
        ))}
        </div>
      </div>
      <div className="flex flex-col gap-4">

      <SalesListToolbar
        dataTourId="purchases-list-actions"
        searchPlaceholder="Buscar por número, solicitante, proveedor, bodega..."
        searchValue={search}
        onSearchChange={(value) => { setSearch(value); onSearchChange?.(value); }}
        moreLabel="solicitudes"
        preferenceKey="purchases.requests"
        columnOptions={columns.map((column) => ({ key: String(column.key), label: typeof column.header === 'string' ? column.header : String(column.key) }))}
        filterActive={statusFilter !== 'all' || layoutMode !== 'table'}
        filters={<>
          <Select value={statusFilter} onValueChange={(value) => { setStatusFilter(value); onStatusChange?.(value); }}>
            <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs"><SelectValue placeholder="Filtrar por estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los estados</SelectItem>
              {REQUEST_STATUS_OPTIONS.map((status) => <SelectItem key={status} value={status}>{STATUS_LABELS[status]}</SelectItem>)}
            </SelectContent>
          </Select>
          <ViewLayoutSelect preferenceKey="purchases.requests" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de solicitudes de compra" />
        </>}
        notificationAction={purchaseAlert && <PurchaseAlertsButton alert={purchaseAlert} onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
        moreOptions={<PdfDownloadButton
          asSubmenu label="Exportar" includePageSizes includeRoll={false}
          scopeSelector={{ pageCount: filtered.length, totalCount: pagination?.total || filtered.length }}
          filterSelector={{ label: 'Estado de solicitudes', defaultValue: 'all', options: [
            { value: 'all', label: 'Todas las solicitudes', description: 'Incluye todos los estados' },
            { value: 'approved', label: 'Solo aprobadas', description: 'Incluye únicamente solicitudes aprobadas' },
          ] }}
          onDownload={(format, scope, filter) => void handleExportListPdf(format, scope, filter)}
          onExcel={(scope, filter) => void handleExportListExcel(scope, filter)}
        />}
      />

      {loading ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">Cargando...</CardContent></Card>
      ) : layoutMode !== 'cards' ? (
        <EditableDataTable preferenceKey="purchases.requests"
          showColumnVisibility={false}
          applySavedColumnVisibility
          data={filtered}
          columns={columns}
          isLoading={loading}
          pagination={pagination}
          showSelection={false}
          layoutMode="responsive"
          highlightedRowId={highlightedAlertId}
          actionsWidth="w-64"
          onRowClick={(req) => setDetailOpen(req)}
          actions={(req) => renderRequestActions(req)}
        />
      ) : filtered.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">No hay solicitudes de compra</CardContent></Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" data-tour="sales-data-cards">
          {filtered.map((req) => {
            const mgmt = getActiveManagement(req);
            return (
              <motion.article key={req.id} layout className={cn('overflow-hidden rounded-2xl border border-border/50 bg-card/70 shadow-sm', highlightedAlertId === String(req.id) && 'border-primary ring-2 ring-primary/40 bg-primary/10')}>
                <CardContent className="space-y-4 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-sm font-black text-primary">{req.number}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">{formatDateOnly(req.date)}</p>
                    </div>
                    <Badge variant="outline" className={cn('shrink-0 border-none px-2 py-0.5 text-[9px] font-black uppercase tracking-widest', STATUS_STYLES[normalizeRequestStatus(req.status)])}>
                      {STATUS_LABELS[normalizeRequestStatus(req.status)]}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Proveedor</p>
                      <p className="mt-1 truncate font-semibold">{req.supplier?.name || mgmt?.supplier?.name || 'Sin asignar'}</p>
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total</p>
                      <p className="mt-1 font-mono font-black">{mgmt ? formatRequestAmount(mgmt.total, mgmt.currency, mgmt.exchangeRate) : '—'}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Prioridad</p>
                      <PurchasePriorityBadge value={req.priority} className="mt-1" />
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Artículos</p>
                      <p className="mt-1 font-semibold">{req.items?.length || 0}</p>
                    </div>
                  </div>
                  <div className="border-t border-border/30 pt-3">
                    <p className="truncate text-xs text-muted-foreground">
                      Solicitante: <span className="font-semibold text-foreground">{getPurchaseRequestRequesterName(req) || '—'}</span>
                    </p>
                    <div className="mt-3">{renderRequestActions(req, true)}</div>
                  </div>
                </CardContent>
              </motion.article>
            );
          })}
        </div>
      )}
      </div>

      <SalesDocumentDetailSheet
        key={detailOpen?.id || 'purchase-request-detail'}
        document={detailOpen ? buildRequestPanel(detailOpen) : null}
        entity="PURCHASE_REQUEST"
        open={Boolean(detailOpen)}
        onClose={() => setDetailOpen(null)}
        extraContent={fuelTrace && detailOpen ? (
          <section className="rounded-2xl border border-border/50 bg-muted/10 p-4">
            <SupplierOrderCodeField
              orderId={detailOpen.id}
              value={String((detailOpen as any).supplierOrderCode || '')}
              disabled={!canPerform('PURCHASES_REQUESTS', 'edit') || ['CANCELLED', 'REJECTED'].includes(normalizeRequestStatus(detailOpen.status))}
              onChange={(supplierOrderCode) => setDetailOpen((current) => (current ? { ...current, supplierOrderCode } as PurchaseRequest : current))}
              saveCode={purchaseRequestsService.setSupplierOrderCode}
              onSaved={onRefresh}
              testId="purchase-request-supplier-code"
            />
            <p className="mt-1 text-[11px] text-muted-foreground">Al convertir la solicitud en orden de compra, el código pasa a la orden.</p>
          </section>
        ) : undefined}
        extraActions={detailOpen && (() => {
          const management = getActiveManagement(detailOpen);
          const requestStatus = normalizeRequestStatus(detailOpen.status);
          return <>
            {requestStatus === 'PENDING_APPROVAL' && canApproveRequests && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => handleRequestApprove(detailOpen)} disabled={actionLoading === detailOpen.id}><CheckCircle className="size-4" /> Aprobar solicitud</Button>}
            {requestStatus === 'PENDING_APPROVAL' && canCancelRequests && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-rose-500" onClick={() => handleRequestCancel(detailOpen)} disabled={actionLoading === detailOpen.id}><X className="size-4" /> Cancelar solicitud</Button>}
            {management && management.status === 'DRAFT' && canDeleteManagement && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-destructive" onClick={() => handleDeleteManagement(management)} disabled={actionLoading === management.id}><Trash2 className="size-4" /> Eliminar gestión</Button>}
            {management && management.status === 'DRAFT' && canSubmitManagement && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => handleSubmitManagement(management)} disabled={actionLoading === management.id}><Send className="size-4" /> Enviar gestión a aprobación</Button>}
            {management && management.status === 'PENDING_APPROVAL' && canApproveManagement && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs" onClick={() => handleApproveManagement(management)} disabled={actionLoading === management.id}><CheckCircle className="size-4" /> Aprobar gestión</Button>}
            {management && management.status === 'PENDING_APPROVAL' && canRejectManagement && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-rose-500" onClick={() => handleRejectManagement(management)} disabled={actionLoading === management.id}><X className="size-4" /> Rechazar gestión</Button>}
            {management && management.status === 'APPROVED' && canConvertManagement && <Button type="button" variant="outline" className="gap-2 rounded-xl text-xs text-primary" onClick={() => handleConvertToOrder(management)} disabled={actionLoading === management.id}><Send className="size-4" /> Convertir a orden</Button>}
          </>;
        })()}
        onDownloadPdf={canExportRequests ? (format) => detailOpen ? void handleDownloadRequestPdf(detailOpen, format) : undefined : undefined}
      />

      <PromptDialog
        open={Boolean(pendingRejectManagement)}
        onOpenChange={open => { if (!open && !actionLoading) setPendingRejectManagement(null); }}
        title="Rechazar gestión"
        description="Indica el motivo para que quede registrado en el historial de la gestión."
        label="Motivo del rechazo"
        placeholder="Escribe el motivo…"
        confirmLabel="Rechazar"
        onConfirm={confirmRejectManagement}
        loading={Boolean(actionLoading && pendingRejectManagement)}
      />
      <ConfirmDialog
        open={Boolean(pendingDeleteManagement)}
        onOpenChange={open => { if (!open && !actionLoading) setPendingDeleteManagement(null); }}
        title="¿Eliminar gestión en borrador?"
        description="Solo se puede eliminar una gestión que sigue en borrador. La solicitud de compra y su historial se conservan."
        confirmLabel="Eliminar gestión"
        variant="destructive"
        onConfirm={confirmDeleteManagement}
        loading={Boolean(pendingDeleteManagement && actionLoading === pendingDeleteManagement.id)}
      />
      <ConfirmDialog
        open={Boolean(pendingSubmitManagement)}
        onOpenChange={open => { if (!open && !actionLoading) setPendingSubmitManagement(null); }}
        title="¿Enviar gestión a aprobación?"
        description="La gestión pasará a la bandeja de aprobación para que una persona autorizada la revise."
        confirmLabel="Enviar a aprobación"
        onConfirm={confirmSubmitManagement}
        loading={Boolean(pendingSubmitManagement && actionLoading === pendingSubmitManagement.id)}
      />
      <ConfirmDialog
        open={Boolean(pendingApproveManagement)}
        onOpenChange={open => { if (!open && !actionLoading) setPendingApproveManagement(null); }}
        title="¿Aprobar gestión de compra?"
        description="La gestión quedará aprobada y podrá convertirse en una orden de compra."
        confirmLabel="Aprobar gestión"
        variant="default"
        onConfirm={confirmApproveManagement}
        loading={Boolean(pendingApproveManagement && actionLoading === pendingApproveManagement.id)}
      />
      <ConfirmDialog
        open={Boolean(pendingRequestAction)}
        onOpenChange={open => { if (!open && !actionLoading) { setPendingRequestAction(null); setApprovalSupplierId(''); setCancelReason(''); setCancelReasonAttempted(false); } }}
        title={requestActionPresentation?.action === 'approve' ? '¿Aprobar y enviar a orden de compra?' : '¿Anular solicitud?'}
        description={requestActionPresentation?.action === 'approve'
          ? 'Selecciona el proveedor. La solicitud quedará aprobada y se creará una orden de compra sin cambiar de vista.'
          : 'La solicitud quedará anulada y no podrá aprobarse desde este flujo.'}
        confirmLabel={requestActionPresentation?.action === 'approve' ? 'Aprobar y enviar' : 'Anular'}
        variant={requestActionPresentation?.action === 'cancel' ? 'destructive' : 'default'}
        onConfirm={confirmRequestAction}
        closeOnConfirm={false}
        disabled={pendingRequestAction?.action === 'approve' && (!approvalSupplierId || supplierDependencyState !== 'ready')}
        loading={Boolean(pendingRequestAction && actionLoading === pendingRequestAction.request.id)}
      >
        {pendingRequestAction?.action === 'cancel' && <div className="mt-4"><RequiredReasonField id="purchase-request-cancel-reason" label="Motivo de anulación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={Boolean(actionLoading)} /></div>}
        {pendingRequestAction?.action === 'approve' && (
          <div className="mt-4 space-y-2 text-left">
            <Label htmlFor="purchase-request-approval-supplier" className="text-xs font-bold uppercase tracking-wider">
              Proveedor <span className="text-destructive">*</span>
            </Label>
            <Combobox
              options={supplierCatalog
                .filter(supplier => String(supplier.status || '').toUpperCase() === 'ACTIVE' || supplier.id === approvalSupplierId)
                .map(supplier => ({
                  label: supplier.name,
                  value: supplier.id,
                  description: supplier.code || undefined,
                }))}
              value={approvalSupplierId}
              onChange={setApprovalSupplierId}
              placeholder="Seleccionar proveedor..."
              searchPlaceholder="Buscar por nombre o código..."
              emptyMessage={supplierDependencyState === 'error' ? supplierDependencyMessages.error : supplierDependencyMessages.empty}
              maxVisibleOptions={supplierCatalog.length || 100}
              className="h-11 text-sm"
            />
            {supplierDependencyState === 'loading' && <p className="text-[11px] text-muted-foreground">{supplierDependencyMessages.loading}</p>}
            {supplierDependencyState === 'error' && <p className="text-[11px] text-destructive">{supplierDependencyMessages.error}</p>}
            {supplierDependencyState === 'empty' && <p className="text-[11px] text-amber-600 dark:text-amber-400">{supplierDependencyMessages.empty}</p>}
            <p className="text-[11px] text-muted-foreground">El proveedor seleccionado quedará vinculado a la solicitud y a la orden de compra que se creará.</p>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(pendingConvertManagement)}
        onOpenChange={open => { if (!open && !actionLoading) setPendingConvertManagement(null); }}
        title="¿Generar orden de compra?"
        description="Se creará una orden de compra a partir de esta gestión aprobada."
        confirmLabel="Generar orden"
        variant="default"
        onConfirm={confirmConvertToOrder}
        loading={Boolean(actionLoading && pendingConvertManagement)}
      />

    </div>
  );
}
