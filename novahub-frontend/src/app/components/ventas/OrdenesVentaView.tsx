import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { matchesSalesDocumentSearch, purchaseLinkDetails } from './purchaseLinks';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useUserViewPreferences } from '../../hooks/useUserViewPreferences';
import { 
  Plus, TrendingUp, Clock, ArrowRightCircle, Eye, Ban, ChevronLeft, Trash2, Settings2, Check, Inbox, Save
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { SalesActionTooltip, SalesActionTooltips } from './SalesActionTooltip';
import { Input, QuantityInput } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { salesOrdersService, type SalesOrderKpiSummary } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { convertSalesDocumentAmounts } from '../../utils/documentCurrency';
import { toastInsufficientStock } from '../../utils/stockAlert';
import { cn } from '../ui/utils';
import type { SalesOrder, Customer, Product, Employee, SalesPaginationControls } from '../../types';
import { Badge } from '../ui/badge';
import { Combobox } from '../ui/Combobox';
import { useCurrency } from '../../contexts/CurrencyContext';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { OrderCancellationPanel, RequestOrderCancellationButton } from '../ui/OrderCancellation';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { generateEstimatePDF, previewSalesTransactionPDF } from '../../utils/pdfGenerator';
import { buildSalesPdfFileName } from '../../utils/exportFileNames';
import { beginPdfBrowserPreview, closePdfBrowserPreview, showPdfInBrowserPreview } from '../../utils/pdfBrowserPreview';
import { storageService } from '../../services/storage.service';
import { publicAccessService, publicLinkUrl } from '../../services/public-access.service';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { SalesLinePriceListSelect, PriceMissingBadge } from './SalesLinePriceListSelect';
import { SalesAccountingLegend } from './SalesAccountingLegend';
import { getCatalogUnitPrice, formatSalesAmount, getMissingSalesPriceMessage, hasSalesProductPriceListConflict, hasSalesProductPriceListConflicts } from '../../utils/salesPriceList';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';
import { SalesListToolbar } from './SalesListToolbar';
import { DropdownMenuItem } from '../ui/dropdown-menu';
import { SalesViewTutorial } from './SalesViewTutorial';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { SalesKpiCard } from './SalesKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { buildCustomerWhatsAppUrl, resolveCustomerPhone, WhatsAppActionButton } from './WhatsAppActionButton';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from '../compras/PurchaseAlertsButton';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatCivilDateTime, formatDateEs, formatDateOnly, resolveDocumentDateAtSave } from '../../utils/dateFormat';
import { getSalesStatusColor, SALES_WORKFLOW_STATUS_COLORS } from '../../utils/salesStatus';
import { SalesDocumentDetailSheet, getSalesLineIdentifiers, type SalesDocumentPanelData } from './SalesDocumentDetailSheet';
import { getLegacySalesExtraCostFields, getSalesExtraChargesAmount, getSalesExtraChargesPayload, normalizeSalesExtraCharges, type SalesExtraChargeLine } from '../../utils/salesCharges';
import { equivalentInOtherCurrency, summarizeAmountsByCurrency } from '../../utils/currency';
import { SalesWarehouseSelect, getDefaultSalesWarehouseId, getProductStockForSalesWarehouse } from './SalesWarehouseSelect';
import { SalesWarehouseStockHint } from './SalesWarehouseStockHint';
import { getSingleSalesVariant } from '../../utils/sales-stock';
import { SalesVariantSelect } from './SalesVariantSelect';
import { SalesProductPicker, type SalesCatalogItem } from './SalesProductPicker';
import { UnifiedItemPicker, type UnifiedPickSelection } from './UnifiedItemPicker';
import { useSalesPricingDefaults, useUnifiedSalesForm } from '../../hooks/useUnifiedSalesForm';
import { SalesCustomerActionButton } from './SalesCustomerActionButton';
import { AppOrdersButton, AppOrderTrackingBlock } from './AppOrdersPanel';
import { clearSalesEditorDraft, getSalesEditorDraftKey, readSalesEditorDraft, writeSalesEditorDraft } from '../../services/sales-draft-storage';
import { getSalesOrderOriginBadge } from '../../utils/document-origin-badges';
import { useLoggedInSellerId } from '../../hooks/useLoggedInSellerId';
import { getCurrencyDecimalPlaces } from '../../utils/currency';
import { TripCostBlock } from '../flota/TripCostBlock';
import { referenceMatches } from '../flota/supplierReference';
import { flotaService, type TripCostInput } from '../../services/flota.service';
import { initialDocumentExchangeRate } from '../../utils/currency';
import { roundDecimal } from '../../utils/currency';
import { cajaService } from '../../services/caja.service';
import { useSingleFlight } from '../../hooks/useSingleFlight';

interface OrdenesVentaViewProps {
  data: SalesOrder[];
  summaryData?: SalesOrderKpiSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onGenerateInvoice: (order: SalesOrder) => Promise<void> | void;
  targetOrderId?: string | null;
  onClearTargetOrderId?: () => void;
  customers?: Customer[];
  products?: Product[];
  productsLoading?: boolean;
  productsError?: boolean;
  warehouses?: any[];
  employees?: Employee[];
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  selectedBranchId?: string;
  onDateRangeChange?: (dateFrom: string, dateTo: string) => void;
  statusFilter?: OrderStatusFilter;
  onStatusFilterChange?: (value: OrderStatusFilter) => void;
  salesAlert?: PurchaseAlertDetail;
}

const statusOptions = [
  { label: 'Borrador',       value: 'DRAFT',       color: SALES_WORKFLOW_STATUS_COLORS.DRAFT },
  { label: 'Aprobada',       value: 'APPROVED',    color: SALES_WORKFLOW_STATUS_COLORS.APPROVED },
  { label: 'Cancelada',      value: 'CANCELLED',   color: SALES_WORKFLOW_STATUS_COLORS.CANCELLED },
];

export type OrderStatusFilter = 'ALL' | 'DRAFT' | 'APPROVED' | 'CANCELLED';
type OrderWorkflowStatus = 'DRAFT' | 'APPROVED';

const normalizeOrderStatus = (status: unknown) => {
  const normalized = String(status || '').toUpperCase();
  if (normalized === 'CONFIRMED') return 'APPROVED';
  if (['IN_PROCESS', 'IN_PROGRESS', 'PENDING_REVIEW'].includes(normalized)) return 'DRAFT';
  if (normalized === 'SHIPPED' || normalized === 'DELIVERED') return 'APPROVED';
  return normalized;
};

const getOrderWorkflowIssues = (order: SalesOrder | null | undefined): string[] => {
  if (!order) return ['Información general'];
  const issues: string[] = [];
  if (!order.customerId && !String((order as any).customCustomerName || '').trim()) issues.push('Cliente');
  if (!order.date || Number.isNaN(new Date(order.date).getTime())) issues.push('Fecha');
  const items = Array.isArray(order.items) ? order.items : [];
  if (!items.length) issues.push('al menos un producto o servicio');
  items.forEach((item: any, index) => {
    const label = `Ítem ${index + 1}`;
    if (!item.productId && !String(item.description || '').trim()) issues.push(`${label}: producto o servicio`);
    if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) issues.push(`${label}: cantidad mayor que cero`);
    if (!Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0) issues.push(`${label}: precio válido`);
  });
  return issues;
};

const newPickedLineId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function OrdenesVentaView({ data, summaryData, summaryLoading, summaryError, loading, onRefresh, onGenerateInvoice, targetOrderId, onClearTargetOrderId, customers = [], products = [], productsLoading = false, productsError = false, warehouses = [], employees = [], pagination, onSearchChange, dateFrom = '', dateTo = '', onDateRangeChange, selectedBranchId = '', statusFilter: controlledStatusFilter, onStatusFilterChange, salesAlert }: OrdenesVentaViewProps) {
  const guard = useSingleFlight();
  const destinationPricingEnabled = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');
  // Solo DINICO puede facturar órdenes sin productos ni servicios, con únicamente cargos (p. ej. un flete).
  const chargesOnlyAllowed = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const { exchangeRate: globalRate, displayCurrency, baseCurrency, displayMode, formatConvertedAmount, formatExplicitAmount, toBaseAmount, formatAmount } = useCurrency();
  const { user, canPerform } = useAuth();
  const loggedInSellerId = useLoggedInSellerId();
  const hideSeller = useEnabledTenantFeatures().has('SALES_ORDER_HIDE_SELLER');
  const tenantKey = user?.tenantId || user?.clientTenantId || 'anonymous';
  const { themeConfig } = useTheme();
  const salesDraftStorageKey = getSalesEditorDraftKey('sales-order', user?.tenantId, user?.id);
  const [searchTerm, setSearchTerm] = useState('');
  const [localStatusFilter, setLocalStatusFilter] = useState<OrderStatusFilter>('ALL');
  const statusFilter = controlledStatusFilter ?? localStatusFilter;
  const setStatusFilter = (value: OrderStatusFilter) => {
    onStatusFilterChange?.(value);
    if (controlledStatusFilter === undefined) setLocalStatusFilter(value);
  };
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<SalesOrder | null>(null);
  const [salesProductPickerItemId, setSalesProductPickerItemId] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<SalesOrder | null>(null);

  // Mantiene el panel de detalle sincronizado con la lista: si el documento cambia de estado, se actualiza sin cerrar el panel.

  useEffect(() => {

    if (!Array.isArray(data)) return;

    setDetailOrder((current) => {

      if (!current) return current;

      const fresh = (data as any[]).find((row) => row?.id === (current as any).id);

      return fresh && fresh !== current ? ({ ...current, ...fresh } as typeof current) : current;

    });

  }, [data]);
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);
  const [columnConfigOpen, setColumnConfigOpen] = useState(false);
  const tablePreferences = useUserViewPreferences('sales.orders');
  const defaultOrderColumnKeys = [
    'number', 'customer', 'itemCount', 'total', 'status', 'date',
    'invoiceNumber', 'invoicedAt', 'invoicedBy',
  ];
  const configuredOrderColumns = tablePreferences.preferences.visibleColumnKeys || defaultOrderColumnKeys;
  const visibleColumnKeys = configuredOrderColumns.includes('number') ? configuredOrderColumns : ['number', ...configuredOrderColumns];
  const setVisibleColumnKeys = (next: string[] | ((current: string[]) => string[])) => {
    const requestedKeys = typeof next === 'function' ? next(visibleColumnKeys) : next;
    const keys = requestedKeys.includes('number') ? requestedKeys : ['number', ...requestedKeys];
    void tablePreferences.save({ visibleColumnKeys: [...new Set(keys)] });
  };
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const productCatalog = products.filter((p) => p.itemType !== 'SERVICE');
  const serviceCatalog = products.filter((p) => p.itemType === 'SERVICE');
  const resolveItemType = (item: any) => item.itemType || (products.find((p) => p.id === item.productId)?.itemType === 'SERVICE' ? 'SERVICE' : 'PRODUCT');
  const findProductForItem = (item: any) => {
    const itemCode = String(item?.productCode || item?.code || '').trim().toLowerCase();
    const itemName = String(item?.description || '').trim().toLowerCase();
    return products.find((product) => product.id === item?.productId)
      || (itemCode ? products.find((product) => String(product.code || '').trim().toLowerCase() === itemCode) : undefined)
      || (itemName ? products.find((product) => String(product.name || '').trim().toLowerCase() === itemName) : undefined);
  };
  const getLineProductCatalog = (item: any): SalesCatalogItem[] => {
    const itemType = resolveItemType(item);
    const catalog: SalesCatalogItem[] = [...(itemType === 'SERVICE' ? serviceCatalog : productCatalog)];
    if (item.productId && !catalog.some((product) => String(product.id) === String(item.productId))) {
      const linkedProduct = findProductForItem(item);
      catalog.unshift(linkedProduct || {
        id: item.productId,
        code: item.productCode || item.code || '',
        name: item.description || 'Artículo vinculado',
        itemType,
        trackInventory: false,
        variants: [],
      });
    }
    return catalog;
  };
  const showVariantColumn = (localDoc?.items || []).some((item: any) => {
    const product = findProductForItem(item);
    return String(resolveItemType(item)).toUpperCase() !== 'SERVICE'
      && (product?.variants || []).filter((variant: any) => variant.isActive !== false).length > 1;
  });
  const showPriceTypeColumn = (localDoc?.items || []).some((item: any) => (
    Boolean(item.productId)
  ));
  const productLineLayoutClass = showVariantColumn
    ? showPriceTypeColumn ? 'sales-quote-line-product-layout--variant-and-price' : 'sales-quote-line-product-layout--variant-only'
    : showPriceTypeColumn ? 'sales-quote-line-product-layout--price-only' : 'sales-quote-line-product-layout--product-only';
  const [invoicingOrderId, setInvoicingOrderId] = useState<string | null>(null);
  const cashAvailabilityQuery = useQuery({
    queryKey: ['sales', 'open-cash-availability', user?.clientTenantId || user?.tenantId],
    queryFn: async () => {
      const response: any = await cajaService.getRegisters();
      const registers = Array.isArray(response) ? response : response?.data || [];
      return registers.some((register: any) => register.hasActiveSession);
    },
    enabled: Boolean(user?.clientTenantId || user?.tenantId),
    staleTime: 30_000,
  });
  const hasOpenCash = cashAvailabilityQuery.data === true;
  const savingOrderRef = useRef(false);
  // Remisión de una orden nueva: se captura en el mismo formulario y se guarda junto con la orden (un solo paso).
  const pendingTripRef = useRef<TripCostInput | null>(null);
  const handlePendingTrip = useCallback((payload: TripCostInput | null) => { pendingTripRef.current = payload; }, []);
  const [pricingMode, setPricingMode] = useState<'global' | 'individual'>('global');
  const unifiedDesign = useUnifiedSalesForm();
  const pricingDefaults = useSalesPricingDefaults();
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  // Documento con «Aplicar descuento» marcado, aunque el porcentaje siga en cero.
  const [discountDocId, setDiscountDocId] = useState<string | null>(null);
  const [localRates, setLocalRates] = useState({ dRate: 0, tRate: 0 });
  const localDocRef = useRef<SalesOrder | null>(null);
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);

  const commitLocalDoc = (nextDoc: SalesOrder | null) => {
    localDocRef.current = nextDoc;
    setLocalDoc(nextDoc);
  };

  useEffect(() => {
    localDocRef.current = localDoc;
  }, [localDoc]);

  useEffect(() => {
    if (!salesDraftStorageKey || hydratedDraftKeyRef.current === salesDraftStorageKey) return;
    hydratedDraftKeyRef.current = salesDraftStorageKey;
    const stored = readSalesEditorDraft<SalesOrder>(salesDraftStorageKey);
    const timer = window.setTimeout(() => {
      if (stored) {
        if (stored.document) commitLocalDoc(stored.document);
        if (stored.editingId) setEditingId(stored.editingId);
        const rates = stored.metadata?.localRates;
        if (rates && typeof rates === 'object') setLocalRates(rates as { dRate: number; tRate: number });
        const storedPricingMode = stored.metadata?.pricingMode;
        if (storedPricingMode === 'global' || storedPricingMode === 'individual') setPricingMode(storedPricingMode);
      }
      setDraftHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [salesDraftStorageKey]);

  useEffect(() => {
    if (!draftHydrated || !salesDraftStorageKey || hydratedDraftKeyRef.current !== salesDraftStorageKey) return;
    if (!editingId || !localDoc) {
      clearSalesEditorDraft(salesDraftStorageKey);
      return;
    }
    writeSalesEditorDraft(salesDraftStorageKey, {
      editingId,
      document: localDoc,
      metadata: { localRates, pricingMode },
    });
  }, [draftHydrated, editingId, localDoc, localRates, pricingMode, salesDraftStorageKey]);

  useEffect(() => {
    if (!highlightedAlertId) return;
    const timeout = window.setTimeout(() => setHighlightedAlertId(null), 5000);
    return () => window.clearTimeout(timeout);
  }, [highlightedAlertId]);

  const [approvingOrderId, setApprovingOrderId] = useState('');
  const handleApproveOrder = guard('handleApproveOrder', async (order: SalesOrder) => {
    if (!canPerform('SALES_ORDERS', 'approve') || approvingOrderId) return;
    setApprovingOrderId(order.id);
    try {
      const approved = await salesOrdersService.update(order.id, { status: 'APPROVED' } as Partial<SalesOrder>);
      toast.success(`Orden ${approved.number || order.id.slice(0, 8)} aprobada`);
      setDetailOrder(null);
      await onRefresh();
    } catch (error) {
      toast.apiFailure(error, 'No se pudo aprobar la orden de venta.');
    } finally {
      setApprovingOrderId('');
    }
  });

  const handleInvoiceOrder = guard('handleInvoiceOrder', async (order: SalesOrder, toCash = false) => {
    if (!canPerform('SALES_ORDERS', 'convert')) {
      toast.error('No tienes permiso para convertir órdenes en facturas');
      return;
    }
    if (toCash && !hasOpenCash) {
      toast.error('Abre una caja en esta sucursal antes de enviar la orden a Caja.');
      return;
    }
    if (invoicingOrderId) return;
    let orderForConversion = localDoc?.id === order.id
      ? {
          ...order,
          sellerEmployeeId: localDoc.sellerEmployeeId,
        }
      : order;
    const customer = orderForConversion.customer || customers.find((item) => item.id === orderForConversion.customerId);
    if (!customer || String(customer.status || '').toUpperCase() !== 'ACTIVE') {
      toast.error('El cliente de la orden no está activo');
      return;
    }
    // Caja siempre exige líneas; sin ellas solo factura quien lo tiene permitido y con algún cargo.
    if (!orderForConversion.items?.length && (toCash || !chargesOnlyAllowed || additionalChargesTotal(orderForConversion) <= 0)) {
      toast.error('La orden debe contener al menos un producto o servicio');
      return;
    }
    const priceMessage = getMissingSalesPriceMessage(orderForConversion.items || []);
    if (priceMessage) {
      toast.error(priceMessage);
      return;
    }
    for (const item of orderForConversion.items || []) {
      if (!item.description?.trim() || Number(item.quantity) <= 0 || Number(item.unitPrice) < 0) {
        toast.error('La orden contiene productos o servicios con datos inválidos');
        return;
      }
      if (item.productId) {
        const product = findProductForItem(item);
        if (product && String(product.status || '').toUpperCase() === 'INACTIVE') {
          toast.error(`El producto ${item.description} ya no está disponible`);
          return;
        }
        const availableStock = product && product.itemType !== 'SERVICE'
          ? getProductStockForSalesWarehouse(product, orderForConversion.warehouseId, item.variantId)
          : undefined;
        if (availableStock !== null && availableStock !== undefined && availableStock < Number(item.quantity)) {
          toastInsufficientStock(`Stock insuficiente para ${item.description} en la bodega seleccionada`);
          return;
        }
      }
    }
    if (orderForConversion.invoiceId || orderForConversion.invoiceNumber) {
      toast.info(`La orden ya está facturada${orderForConversion.invoiceNumber ? ` con ${orderForConversion.invoiceNumber}` : ''}`);
      return;
    }
    setInvoicingOrderId(order.id);
    const invoiceToastId = toast.loading(toCash ? 'Aprobando la orden y enviándola a Caja...' : 'Generando factura desde la orden de venta...');
    try {
      const currentStatus = normalizeOrderStatus(orderForConversion.status);
      if (!['DRAFT', 'APPROVED'].includes(currentStatus)) {
        toast.error('La orden debe estar en borrador o aprobada antes de enviarse a factura', { id: invoiceToastId });
        return;
      }
      if (toCash) {
        await salesOrdersService.convertToCash(orderForConversion.id, {
          sellerEmployeeId: orderForConversion.sellerEmployeeId || loggedInSellerId || null,
        }, globalThis.crypto?.randomUUID?.());
        toast.success('Orden aprobada, facturada y enviada a Caja', { id: invoiceToastId });
      } else {
        await onGenerateInvoice({ ...orderForConversion, status: 'APPROVED' as any });
        toast.success('Factura generada desde la orden de venta', { id: invoiceToastId });
      }
      await onRefresh();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo abrir la factura', { id: invoiceToastId });
    } finally {
      setInvoicingOrderId(null);
    }
  });

  const handleWhatsApp = async (order: SalesOrder) => {
    const phone = resolveCustomerPhone(order.customerId, order.customer, customers, order.customCustomerPhone);
    if (!phone) {
      toast.error('El cliente no tiene un número asociado para enviar la orden de venta por WhatsApp');
      return;
    }
    const pdfPreview = beginPdfBrowserPreview('Orden de venta para WhatsApp');
    let previewOpened = false;

    const customer = order.customer || customers.find((entry) => entry.id === order.customerId);
    let secureDocumentUrl: string | null = null;
    let securePortalUrl: string | null = null;
    let publicPdfUrl: string | null = null;

    const preparingToastId = toast.loading('Generando PDF y preparando el mensaje...');
    try {
      if (order.customerId) {
        const [documentLink, portalLink] = await Promise.all([
          publicAccessService.createDocumentLink({ customerId: order.customerId, documentType: 'sales-order', documentId: order.id, allowPrint: true, allowDownload: true, allowRelated: true }),
          publicAccessService.createPortalLink({ customerId: order.customerId }),
        ]);
        secureDocumentUrl = publicLinkUrl(documentLink.path);
        securePortalUrl = publicLinkUrl(portalLink.path);
      }
      if (secureDocumentUrl) closePdfBrowserPreview(pdfPreview);

      if (!secureDocumentUrl) {
        const { blob } = await generateEstimatePDF({
          estimate: { ...order, customer },
          tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Empresa',
          tenantLogo: themeConfig?.logo,
          formatAmount,
          documentType: 'order',
          save: false,
        });
        showPdfInBrowserPreview(blob, buildSalesPdfFileName('order', order.number), pdfPreview);
        previewOpened = true;
        const pdfFile = new File([blob], buildSalesPdfFileName('order', order.number), { type: 'application/pdf' });
        const uploaded = await storageService.uploadFile('documents', pdfFile, { folder: 'ordenes-venta' });
        if (uploaded?.url) publicPdfUrl = uploaded.url;
      }
    } catch (error) {
      if (!previewOpened) closePdfBrowserPreview(pdfPreview);
      console.warn('No se pudo generar enlace seguro de la orden, usando modo estándar:', error);
    }

    const totalFormatted = `${order.currency === 'USD' ? '$' : 'C$'}${formatSalesAmount(order.total)}`;
    let message = `Hola ${customer?.name || ''}, te compartimos la orden de venta ${order.number || ''} por un total de ${totalFormatted}.`;
    if (secureDocumentUrl) {
      message += `\n\nPodés consultar la orden de forma segura aquí:\n${secureDocumentUrl}`;
      if (securePortalUrl) message += `\n\nTambién podés consultar tu historial y saldo en el portal del cliente:\n${securePortalUrl}`;
    } else if (publicPdfUrl) {
      message += `\n\nPodés ver o descargar la orden en PDF desde este enlace:\n${publicPdfUrl}`;
    } else {
      message += ' Adjunto encontrarás el documento PDF con todos los detalles.';
    }

    const whatsappUrl = buildCustomerWhatsAppUrl(phone, message);
    if (!whatsappUrl) { toast.error('El cliente no tiene un teléfono E.164 válido para WhatsApp.'); return; }
    window.open(whatsappUrl, '_blank');
    toast.success('¡Se abrió WhatsApp con la orden de venta preparada!', { id: preparingToastId });
  };

  const handleExportPDF = async (order: SalesOrder, format: PdfDownloadFormat = 'configured') => {
    const previewToastId = toast.loading('Preparando la previsualización de la orden de venta...');
    try {
      await previewSalesTransactionPDF({
        document: { ...order, customer: customers.find((customer) => customer.id === order.customerId) || order.customer },
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
        formatAmount,
        tenantLogo: themeConfig?.logo,
        documentType: 'order',
        format,
      });
      toast.success('Previsualización abierta. Descargá el PDF desde el visor del navegador.', { id: previewToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo abrir la previsualización', { id: previewToastId });
    }
  };

  const buildOrderPanel = (order: SalesOrder): SalesDocumentPanelData => ({
    id: order.id,
    number: order.number || `Sin número · ${order.id.slice(0, 8)}`,
    title: 'Orden de venta',
    customerName: order.customer?.name || customers.find((customer) => customer.id === order.customerId)?.name || 'Varios',
    status: String(order.status || ''),
    sourceLabel: order.estimateId ? 'Desde cotización' : undefined,
    totalLabel: formatConvertedAmount(Number(order.total || 0), order.currency, order.exchangeRate),
    sourceCurrency: order.currency,
    sourceExchangeRate: order.exchangeRate,
    summaryDetails: [
      { label: 'Moneda', value: order.currency || 'NIO' },
      { label: 'Líneas', value: String(order.items?.length || 0) },
      ...normalizeSalesExtraCharges(order)
        .filter((charge) => charge.amount > 0)
        .map((charge, index) => ({ label: charge.description || `Coste extra ${index + 1}`, value: formatConvertedAmount(charge.amount, order.currency, order.exchangeRate) })),
      ...(Number(order.deliveryAmount || 0) > 0 ? [{ label: order.deliveryDescription || 'Delivery', value: formatConvertedAmount(Number(order.deliveryAmount), order.currency, order.exchangeRate) }] : []),
    ],
    metadata: [
      { label: 'Fecha', value: formatCivilDateTime(order.date, order.createdAt) },
      { label: 'Entrega estimada', value: order.expectedDelivery ? formatDateEs(order.expectedDelivery) : 'No definida' },
      ...(order.invoiceNumber ? [{ label: 'Factura relacionada', value: order.invoiceNumber }] : []),
      ...purchaseLinkDetails(order),
    ],
    lines: (order.items || []).map((item) => ({
      id: item.id,
      description: item.description,
      ...getSalesLineIdentifiers(item, products),
      secondaryLabel: item.commercialNoteSnapshot ? `Nota: ${item.commercialNoteSnapshot}` : undefined,
      quantity: Number(item.quantity || 0),
      unitPriceLabel: formatConvertedAmount(Number(item.unitPrice || 0), order.currency, order.exchangeRate),
      totalLabel: formatConvertedAmount(Number(item.total || 0), order.currency, order.exchangeRate),
    })),
    notes: order.notes,
  });

  useEffect(() => {
    if (!targetOrderId) return;
    const timer = setTimeout(() => {
      if (data.some((order) => order.id === targetOrderId)) {
        setHighlightedAlertId(targetOrderId);
        onClearTargetOrderId?.();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [targetOrderId, data, onClearTargetOrderId]);

  const filtered = data.filter((order) => {
    const status = normalizeOrderStatus(order.status);
    const matchesStatus = statusFilter === 'ALL' || status === statusFilter;
    const search = searchTerm.trim().toLowerCase();
    const matchesSearch = !search || matchesSalesDocumentSearch(order, search);
    return matchesStatus && matchesSearch;
  });

  const getDocumentNumber = (value: unknown) => {
    const match = String(value || '').match(/(\d+)(?!.*\d)/);
    return match ? Number(match[1]) : Number.NEGATIVE_INFINITY;
  };
  const statusOrdered = [...filtered].sort((a, b) => {
    const numberDifference = getDocumentNumber(b.number) - getDocumentNumber(a.number);
    if (Number.isFinite(numberDifference) && numberDifference !== 0) return numberDifference;
    return new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime();
  });

  const colFilters = useColumnFilters();
  const filterGetters = {
    number: (row: SalesOrder) => row.number || '',
    customer: (row: SalesOrder) => row.customer?.name || 'Varios',
    total: (row: SalesOrder) => Number(row.total || 0),
    date: (row: SalesOrder) => (row.date ? new Date(row.date).getTime() : null),
    invoicedAt: (row: SalesOrder) => (row.invoicedAt ? new Date(row.invoicedAt).getTime() : null),
  };
  const filteredData = colFilters.applyTo(statusOrdered, filterGetters);
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['sales', 'orders-kpi-filtered-rows', user?.tenantId, searchTerm, dateFrom, dateTo, selectedBranchId],
    queryFn: ({ signal }) => fetchAllReportPages<SalesOrder>(
      (filters) => salesOrdersService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm.trim() || undefined, dateFrom, dateTo, branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  const summarySearchRows = (fallbackSummaryRows || []).filter((order) => {
    const search = searchTerm.trim().toLowerCase();
    return !search || matchesSalesDocumentSearch(order, search);
  });
  const summaryRowsWithoutStatusFilter = colFilters.applyTo([...summarySearchRows].sort((a, b) => {
    const numberDifference = getDocumentNumber(b.number) - getDocumentNumber(a.number);
    if (Number.isFinite(numberDifference) && numberDifference !== 0) return numberDifference;
    return new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime();
  }), filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((order) => statusFilter === 'ALL' || normalizeOrderStatus(order.status) === statusFilter), filterGetters);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const summaryGroups = summaryData?.groups || [];
  const summaryTotal = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.length
    : summaryGroups.reduce((total, group) => total + group.count, 0);
  const selectedSummaryGroups = hasColumnValueFilters ? [] : summaryGroups.filter((group) => statusFilter === 'ALL' || group.status === statusFilter);
  const approvedSummaryGroups = selectedSummaryGroups.filter((group) => group.status === 'APPROVED');
  const approvedOrderCount = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.filter((order) => normalizeOrderStatus(order.status) === 'APPROVED').length
    : summaryGroups.filter((group) => group.status === 'APPROVED').reduce((total, group) => total + group.count, 0);
  const draftOrderCount = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.filter((order) => normalizeOrderStatus(order.status) === 'DRAFT').length
    : summaryGroups.filter((group) => group.status === 'DRAFT').reduce((total, group) => total + group.count, 0);
  const distinctCustomers = [...new Map(filtered.map((o) => [o.customer?.name || 'Varios', o.customer?.name || 'Varios'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((o) => (o.customer?.name || 'Varios') === label).length }));

  const handleUpdate = async (id: string | number, updates: Partial<SalesOrder>) => {
    try {
      if (String(id).startsWith('local-')) {
        const baseDoc = localDocRef.current?.id === String(id) ? localDocRef.current : localDoc;
        if (!baseDoc) return;
        commitLocalDoc({ ...baseDoc, ...updates, items: updates.items ?? baseDoc.items } as SalesOrder);
        return;
      }
      await salesOrdersService.update(id.toString(), updates);
      onRefresh();
    } catch (error: any) {
       toast.apiFailure(error, 'No se pudo actualizar el estado de la orden de venta.');
       throw error;
    }
  };

  const buildOrderStatusPayload = (status: OrderWorkflowStatus) => ({
    number: localDoc?.number,
    customerId: localDoc?.customerId || null,
    sellerEmployeeId: localDoc?.sellerEmployeeId || null,
    extraCostDescription: localDoc?.extraCostDescription || null,
    extraCostAmount: localDoc?.extraCostAmount || 0,
    extraCharges: getSalesExtraChargesPayload(localDoc),
    deliveryDescription: localDoc?.deliveryDescription || null,
    deliveryAmount: localDoc?.deliveryAmount || 0,
    priceListId: localDoc?.priceListId || null,
    date: resolveDocumentDateAtSave(
      localDoc?.date,
      (localDoc as any)?._draftStartedAt,
      String(localDoc?.id || '').startsWith('local-'),
    ),
    expectedDelivery: localDoc?.expectedDelivery || null,
    subtotal: localDoc?.subtotal,
    taxAmount: localDoc?.taxAmount,
    discountAmount: localDoc?.discountAmount,
    irRate: 0,
    irTaxId: null,
    irAmount: 0,
    total: localDoc?.total,
    currency: localDoc?.currency,
    exchangeRate: localDoc?.exchangeRate,
    baseTotal: localDoc?.baseTotal,
    warehouseId: localDoc?.warehouseId || null,
    notes: localDoc?.notes,
    items: localDoc?.items || [],
    pricingMode,
    status,
  } as Partial<SalesOrder>);

  const handleSaveOrder = guard('handleSaveOrder', async (status: OrderWorkflowStatus, options?: { sendToCash?: boolean; onPersisted?: (order: SalesOrder) => Promise<void> }): Promise<boolean> => {
    if (!localDoc) return false;
    const sendToCash = options?.sendToCash === true;
    const saveStatus: OrderWorkflowStatus = sendToCash ? 'DRAFT' : status;
    // «Crear factura» aplica la misma regla que Facturar, antes de guardar nada.
    if (options?.onPersisted && !(localDoc.items || []).length && (!chargesOnlyAllowed || additionalChargesTotal(localDoc) <= 0)) {
      toast.error('La orden debe contener al menos un producto o servicio');
      return false;
    }
    if (sendToCash && !canPerform('SALES_ORDERS', 'convert')) {
      toast.error('No tienes permiso para enviar órdenes a Caja');
      return false;
    }
    if (sendToCash && !hasOpenCash) {
      toast.error('Abre una caja en esta sucursal antes de enviar la orden a Caja.');
      return false;
    }
    const currentStatus = normalizeOrderStatus(localDoc.status);
    const isStatusTransition = String(localDoc.id).startsWith('local-') || currentStatus !== normalizeOrderStatus(saveStatus);
    if (saveStatus === 'APPROVED' && isStatusTransition && !canPerform('SALES_ORDERS', 'approve')) {
      toast.error('No tienes permiso para aprobar órdenes');
      return false;
    }
    if (savingOrderRef.current) return false;
    if (saveStatus !== 'DRAFT' || sendToCash) {
      const workflowIssues = getOrderWorkflowIssues(localDoc);
      if (workflowIssues.length) {
        toast.error(`No se puede enviar la orden. Faltan o están incompletos: ${workflowIssues.join('; ')}.`);
        return false;
      }
      const priceMessage = getMissingSalesPriceMessage(localDoc.items || []);
      if (priceMessage) {
        toast.error(priceMessage);
        return false;
      }
      for (const item of localDoc.items || []) {
        if (resolveItemType(item) !== 'SERVICE') continue;
        const p = findProductForItem(item);
        if (p && p.isActive === false) {
          toast.error(`El servicio ${p.name || item.description || ''} no está disponible`);
          return false;
        }
      }
      // Una orden nueva guarda su remisión después de crearse: la referencia se revisa antes de emitirla.
      const trip = String(localDoc.id).startsWith('local-') ? pendingTripRef.current?.trip : null;
      const codes = [trip, ...(trip?.extraOrders || [])].map((entry) => String(entry?.supplierOrderNumber || '').trim()).filter(Boolean);
      for (const code of codes) {
        // Si la empresa no usa esta validación o la consulta falla, decide el servidor.
        const reference = await flotaService.supplierOrderReference(code).catch(() => null);
        if (reference && !referenceMatches(reference, localDoc.items || [])) {
          toast.error(`No se puede emitir la orden: el pedido ${code} no coincide por producto con la compra ${reference.purchases.map((purchase) => purchase.number).join(', ')}. Revisa el detalle en los datos de la remisión.`);
          return false;
        }
      }
    }
    const saveToastId = toast.loading(
      sendToCash ? 'Guardando orden y enviándola a Caja...' : saveStatus === 'APPROVED' ? 'Aprobando orden de venta...' : 'Guardando orden de venta...',
    );
    savingOrderRef.current = true;
    try {
      let savedOrderId = String(localDoc.id);
      let persistedOrder: SalesOrder = { ...localDoc, status: saveStatus } as SalesOrder;
      if (String(localDoc.id).startsWith('local-')) {
        // La remisión se guarda después de crear la orden: si ya está usada, la orden quedaría emitida sin ella.
        const newTrip = pendingTripRef.current?.trip;
        const remissions = [newTrip, ...(newTrip?.extraOrders || [])].map((entry) => String(entry?.remisionNumber || '').trim()).filter(Boolean).join(',');
        if (remissions) {
          try { await flotaService.checkRemission(remissions); }
          catch (checkError: any) {
            // Con cualquier otro fallo de la consulta decide el servidor al guardar la remisión.
            if (checkError?.status === 409) {
              toast.error(`No se guardó la orden. ${checkError.message}`, { id: saveToastId });
              return false;
            }
          }
        }
        // Sin productos ni servicios, el servidor suma los cargos (coste extra y delivery) al total recibido:
        // se le manda la base en cero para que no queden sumados dos veces.
        const onlyCharges = !(localDoc.items || []).length;
        const created = await salesOrdersService.create({ ...buildOrderStatusPayload(saveStatus), number: undefined, ...(onlyCharges ? { subtotal: 0, discountAmount: 0, taxAmount: 0, total: 0 } : {}) } as any);
        savedOrderId = String(created?.id || '');
        persistedOrder = created as SalesOrder;
        const pendingTrip = pendingTripRef.current;
        pendingTripRef.current = null;
        if (pendingTrip && created?.id) {
          try { await flotaService.saveTrip('ORDER', String(created.id), pendingTrip); }
          catch (tripError: any) { toast.error(`La orden se guardó, pero no se pudo guardar la remisión: ${tripError?.message || 'inténtalo de nuevo desde la orden'}`); }
        }
        commitLocalDoc(created);
        if (!sendToCash) await onRefresh();
      } else {
        await handleUpdate(localDoc.id, buildOrderStatusPayload(saveStatus));
        persistedOrder = { ...localDoc, status: saveStatus } as SalesOrder;
      }
      if (options?.onPersisted) {
        if (!savedOrderId || savedOrderId.startsWith('local-')) throw new Error('No se pudo identificar la orden guardada.');
        await options.onPersisted({ ...persistedOrder, id: savedOrderId, status: 'DRAFT' } as SalesOrder);
      }
      if (sendToCash) {
        try {
          if (!savedOrderId || savedOrderId.startsWith('local-')) throw new Error('No se pudo identificar la orden guardada.');
          await salesOrdersService.convertToCash(savedOrderId, {
            sellerEmployeeId: localDoc.sellerEmployeeId || loggedInSellerId || null,
          }, globalThis.crypto?.randomUUID?.());
        } catch (cashError: any) {
          clearSalesEditorDraft(salesDraftStorageKey);
          localDocRef.current = null;
          setEditingId(null);
          void onRefresh();
          const rawMessage = cashError?.response?.data?.message || cashError?.message || 'No se pudo completar el envío a Caja.';
          const message = Array.isArray(rawMessage) ? rawMessage.join('; ') : String(rawMessage);
          toast.error(`${message} Si la factura quedó generada, envíala a Caja desde Facturas; si no, vuelve a intentarlo desde Órdenes.`, { id: saveToastId });
          return false;
        }
      }
      clearSalesEditorDraft(salesDraftStorageKey);
      localDocRef.current = null;
      setEditingId(null);
      if (sendToCash) void onRefresh();
      toast.success(
        sendToCash ? 'Orden aprobada, facturada y enviada a Caja' : options?.onPersisted ? 'Orden aprobada y factura creada' : saveStatus === 'APPROVED' ? 'Orden aprobada' : 'Orden guardada como borrador',
        { id: saveToastId },
      );
      return true;
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo guardar la orden de venta', { id: saveToastId });
      return false;
    } finally {
      savingOrderRef.current = false;
    }
  });

  const calculateRates = (doc: any) => {
    const sub = Number(doc?.subtotal || 0);
    if (sub === 0) return { dRate: 0, tRate: 0 };
    const dAmount = Number(doc?.discountAmount || 0);
    const dRate = (dAmount / sub) * 100;
    const base = sub - dAmount;
    const tAmount = Number(doc?.taxAmount || 0);
    const tRate = base > 0 ? (tAmount / base) * 100 : 0;
    return { dRate: roundDecimal(dRate, 2), tRate: roundDecimal(tRate, 2) };
  };

  const additionalChargesTotal = (doc: any = localDoc) => getSalesExtraChargesAmount(doc) + Math.max(0, Number(doc?.deliveryAmount || 0));

  const calculateGlobalTaxAmount = (items: any[], discountRate: number, taxRate: number) => {
    const productSubtotal = items
      .filter((line: any) => resolveItemType(line) !== 'SERVICE')
      .reduce((sum: number, line: any) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
    const productDiscount = productSubtotal * Math.max(0, Math.min(100, Number(discountRate || 0))) / 100;
    return Math.max(0, productSubtotal - productDiscount) * Math.max(0, Number(taxRate || 0)) / 100;
  };

  const updateExtraCharges = (charges: SalesExtraChargeLine[]) => {
    if (!localDoc) return;
    const payload = getSalesExtraChargesPayload({ extraCharges: charges });
    const legacyFields = getLegacySalesExtraCostFields(payload);
    const nextDoc = { ...localDoc, extraCharges: charges, ...legacyFields } as SalesOrder;
    const baseTotal = Number(localDoc.total || 0) - additionalChargesTotal(localDoc);
    const total = baseTotal + additionalChargesTotal(nextDoc);
    setLocalDoc({ ...nextDoc, total });
    // Conserva también las líneas vacías mientras se edita un borrador local.
    // El backend normaliza y filtra las líneas sin monto/descripción al guardar;
    // enviar aquí el payload filtrado hacía desaparecer la fila recién creada.
    void handleUpdate(localDoc.id, { extraCharges: charges, ...legacyFields, total } as Partial<SalesOrder>);
  };

  const editExtraChargeDescription = (index: number, description: string) => {
    if (!localDoc) return;
    setLocalDoc({
      ...localDoc,
      extraCharges: normalizeSalesExtraCharges(localDoc).map((item, itemIndex) => itemIndex === index ? { ...item, description } : item),
    });
  };

  const persistExtraCharges = () => {
    if (localDoc) updateExtraCharges(normalizeSalesExtraCharges(localDoc));
  };

  const updateDelivery = (updates: Record<string, unknown>) => {
    if (!localDoc) return;
    const nextDoc = { ...localDoc, ...updates } as SalesOrder;
    const baseTotal = Number(localDoc.total || 0) - additionalChargesTotal(localDoc);
    const total = baseTotal + additionalChargesTotal(nextDoc);
    setLocalDoc({ ...nextDoc, total });
    void handleUpdate(localDoc.id, { ...updates, total } as Partial<SalesOrder>);
  };

  const recalculateIndividualPricing = (items: any[]) => {
    const pricedItems = items.map((line) => {
      const gross = Number(line.quantity || 0) * Number(line.unitPrice || 0);
      const discount = gross * (Number(line.discount || 0) / 100);
      const taxable = gross - discount;
      const tax = resolveItemType(line) === 'SERVICE' ? 0 : taxable * (Number(line.taxRate || 0) / 100);
      return { ...line, total: taxable + tax };
    });
    const subtotal = pricedItems.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
    const discountAmount = pricedItems.reduce((sum, line) => sum + (Number(line.quantity || 0) * Number(line.unitPrice || 0) * Number(line.discount || 0) / 100), 0);
    const taxAmount = pricedItems.reduce((sum, line) => {
      const gross = Number(line.quantity || 0) * Number(line.unitPrice || 0);
      return sum + (resolveItemType(line) === 'SERVICE' ? 0 : ((gross - gross * Number(line.discount || 0) / 100) * Number(line.taxRate || 0) / 100));
    }, 0);
    return { items: pricedItems, subtotal, discountAmount, taxAmount, total: subtotal - discountAmount + taxAmount + additionalChargesTotal() };
  };

  const recalculateGlobalPricing = (items: any[], rates = localRates) => {
    const normalizedItems = items.map((line: any) => ({ ...line, total: Number(line.quantity || 0) * Number(line.unitPrice || 0) }));
    const subtotal = normalizedItems.reduce((sum: number, line: any) => sum + Number(line.total || 0), 0);
    const discountAmount = subtotal * (Number(rates.dRate || 0) / 100);
    const base = subtotal - discountAmount;
    const taxAmount = calculateGlobalTaxAmount(normalizedItems, rates.dRate, rates.tRate);
    return { items: normalizedItems, subtotal, discountAmount, taxAmount, total: base + taxAmount + additionalChargesTotal() };
  };


  /** Asigna un artículo a una línea: lo usan el selector de cada línea y el selector unificado. */
  const assignProductToLine = (newItems: any[], idx: number, selectedProd: any, val: string, pickedVariant?: any): boolean => {
    if (!localDoc) return false;
    const selectedVariant = resolveItemType(newItems[idx]) === 'SERVICE' ? null : pickedVariant || getSingleSalesVariant(selectedProd);
    const effectivePriceListId = newItems[idx].priceListId || localDoc.priceListId || null;
    if (val && !destinationPricingEnabled && hasSalesProductPriceListConflict(newItems, val, effectivePriceListId, idx, localDoc.priceListId || null)) {
      toast.error('Este producto ya está agregado con la misma lista de precios.');
      return false;
    }
    newItems[idx].productId = val;
    newItems[idx].destinationPriceId = null;
    newItems[idx].destinationSnapshot = null;
    newItems[idx].variantId = selectedVariant?.id || null;
    newItems[idx].variantSku = selectedVariant?.sku || null;
    newItems[idx].variantName = selectedVariant?.name || null;
    newItems[idx].variantAttributes = selectedVariant?.attributes || null;
    if (selectedProd) {
      newItems[idx].description = selectedProd.name;
      newItems[idx].commercialNoteSnapshot = selectedProd.commercialNote || null;
      newItems[idx].unitPrice = getCatalogUnitPrice(selectedProd, localDoc?.currency || 'NIO', Number(localDoc?.exchangeRate || globalRate || 1));
      newItems[idx].total = Number(newItems[idx].quantity) * Number(newItems[idx].unitPrice);
    } else {
      newItems[idx].description = 'Producto Customizado';
      newItems[idx].commercialNoteSnapshot = null;
      newItems[idx].unitPrice = 0;
      newItems[idx].total = 0;
    }
    return true;
  };

  /** Totales y guardado después de asignar artículos a las líneas. */
  const applyLineItems = (newItems: any[]) => {
    if (!localDoc) return;
    const newSubtotal = newItems.reduce((acc, it) => acc + Number(it.total || 0), 0);
    const dAmount = newSubtotal * (localRates.dRate / 100);
    const base = newSubtotal - dAmount;
    const tAmount = calculateGlobalTaxAmount(newItems, localRates.dRate, localRates.tRate);
    const newTotal = base + tAmount + additionalChargesTotal();
    setLocalDoc({ ...localDoc, items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
    if (!hasSalesProductPriceListConflicts(newItems, localDoc.priceListId)) void handleUpdate(localDoc!.id, { items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
  };

  const pickerWarehouseId = localDoc?.warehouseId || getDefaultSalesWarehouseId(warehouses) || null;

  const addPickedItems = (selections: UnifiedPickSelection[]) => {
    if (!localDoc) return;
    const lines = [...(localDoc.items || [])] as any[];
    for (const { product, variant, quantity } of selections) {
      const isService = String(product.itemType || product.type || '').toUpperCase() === 'SERVICE';
      const variantId = isService ? '' : String((variant || getSingleSalesVariant(product))?.id || '');
      const existing = lines.findIndex((line) => line.productId === product.id && String(line.variantId || '') === variantId);
      if (existing >= 0) {
        const nextQuantity = Number(lines[existing].quantity || 0) + quantity;
        const warehouseId = lines[existing].warehouseId || pickerWarehouseId;
        const availableStock = isService ? undefined : getProductStockForSalesWarehouse(product as any, warehouseId, variantId || undefined);
        if (availableStock !== null && availableStock !== undefined && nextQuantity > availableStock) {
          toastInsufficientStock(`Stock insuficiente para ${product.name || 'el producto'} en la bodega seleccionada. Disponible: ${availableStock}`);
          continue;
        }
        lines[existing] = { ...lines[existing], quantity: nextQuantity, total: nextQuantity * Number(lines[existing].unitPrice || 0) };
        continue;
      }
      lines.push({
        id: newPickedLineId(),
        itemType: isService ? 'SERVICE' : 'PRODUCT',
        productId: '',
        description: '',
        quantity,
        unitPrice: 0,
        total: 0,
        ...(pricingMode === 'individual' ? { taxRate: !isService && pricingDefaults.applyTax ? 15 : 0, discount: 0 } : {}),
      });
      if (!assignProductToLine(lines, lines.length - 1, product, product.id, variant)) lines.pop();
    }
    if (pricingMode !== 'individual') {
      applyLineItems(lines);
      return;
    }
    const next = recalculateIndividualPricing(lines);
    setLocalDoc({ ...localDoc, ...next } as any);
    if (!hasSalesProductPriceListConflicts(next.items, localDoc.priceListId)) void handleUpdate(localDoc.id, next as any);
  };

  const discountEnabled = localRates.dRate > 0 || (Boolean(localDoc) && discountDocId === String(localDoc?.id));

  const toggleGlobalDiscount = (checked: boolean) => {
    if (!localDoc) return;
    const dRate = checked ? pricingDefaults.discountPercent : 0;
    const dAmount = Number(localDoc.subtotal || 0) * (dRate / 100);
    const tAmount = calculateGlobalTaxAmount(localDoc.items || [], dRate, localRates.tRate);
    const total = Number(localDoc.subtotal || 0) - dAmount + tAmount + additionalChargesTotal();
    setDiscountDocId(checked ? String(localDoc.id) : null);
    pricingDefaults.update({ applyDiscount: checked });
    setLocalRates(prev => ({ ...prev, dRate }));
    setLocalDoc({ ...localDoc, discountAmount: dAmount, taxAmount: tAmount, total } as any);
    void handleUpdate(localDoc.id, { discountAmount: dAmount, taxAmount: tAmount, total } as any);
  };

  const formatNumber2 = (value: number) => formatSalesAmount(value);

  useEffect(() => {
    if (!draftHydrated) return;
    const timer = setTimeout(() => {
      if (editingId) {
        const localSnapshot = localDocRef.current?.id === editingId ? localDocRef.current : null;
        if (localSnapshot) {
          commitLocalDoc(localSnapshot);
        } else {
          const e = data.find(x => x.id === editingId);
          if (e) {
            const cloned = JSON.parse(JSON.stringify(e)) as SalesOrder;
            commitLocalDoc(cloned);
            setLocalRates(calculateRates(e));
            setPricingMode((e.items || []).some((line: any) => Number(line.discount || 0) !== 0 || Number(line.taxRate || 0) !== 0) ? 'individual' : 'global');
          }
        }
      } else {
        localDocRef.current = null;
        commitLocalDoc(null);
        setLocalRates({ dRate: 0, tRate: 0 });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [draftHydrated, editingId, data]);

  /** Marcas recordadas del diseño unificado: solo se usan en documentos nuevos. */
  const getDefaultGlobalRates = () => ({
    dRate: pricingDefaults.applyDiscount ? pricingDefaults.discountPercent : 0,
    tRate: pricingDefaults.applyTax ? 15 : 0,
  });

  const handleAddOrder = () => {
    const now = new Date().toISOString();
    const draft = {
      id: `local-${Date.now()}`,
      number: '',
      customerId: '',
      sellerEmployeeId: loggedInSellerId || undefined,
      date: now,
      _draftStartedAt: now,
      expectedDelivery: new Date(Date.now() + 7 * 86400000).toISOString(),
      discountAmount: 0,
      extraCostDescription: null,
      extraCostAmount: 0,
      extraCharges: [],
      deliveryDescription: null,
      deliveryAmount: 0,
      total: 0,
      subtotal: 0,
      taxAmount: 0,
      currency: displayCurrency as any,
      exchangeRate: initialDocumentExchangeRate(displayCurrency as any, baseCurrency, globalRate),
      status: 'DRAFT',
      items: [],
      warehouseId: undefined,
    } as any as SalesOrder;
    commitLocalDoc(draft);
    const individual = unifiedDesign && pricingDefaults.pricingMode === 'individual';
    const rates = unifiedDesign && !individual ? getDefaultGlobalRates() : { dRate: 0, tRate: 0 };
    setLocalRates({ ...rates });
    setPricingMode(individual ? 'individual' : 'global');
    setDiscountDocId(unifiedDesign && pricingDefaults.applyDiscount ? String(draft.id) : null);
    setEditingId(draft.id);
  };

  const columns: ColumnDef<SalesOrder>[] = [
    { 
      key: 'number', 
      header: 'N° Orden',
      width: '200px',
      headerExtra: <ColumnFilterMenu label="N° Orden" sort={colFilters.state.number?.sort || null} onSort={(sort) => colFilters.setSort('number', sort)} />,
      render: (val, row) => (
        <div className="flex min-w-0 flex-col items-start gap-1">
          <span 
            className={cn(
              "text-xs font-black font-mono text-primary",
              canPerform('SALES_ORDERS', 'edit') ? "cursor-pointer hover:underline" : "cursor-default"
            )} 
            onClick={() => setDetailOrder(row)}
          >
            {val || `Sin número · ${row.id.slice(0, 8)}`}
          </span>
          {purchaseLinkDetails(row).map((detail) => (
            <span key={detail.label} className="max-w-full break-words text-[10px] leading-tight text-muted-foreground">{detail.label}: {detail.value}</span>
          ))}
          {(() => {
            const source = getSalesOrderOriginBadge(row);
            return source ? <Badge className={cn('max-w-full rounded-md whitespace-normal break-words text-left leading-tight border-none px-1.5 py-0 text-[8px] font-black', source.className)}>{source.label}</Badge> : null;
          })()}
        </div>
      )
    },
    { 
      key: 'customer', 
      header: 'Cliente', 
      headerExtra: <ColumnFilterMenu label="Cliente" options={distinctCustomers} selected={colFilters.state.customer?.values || []} onSelect={(values) => colFilters.setValues('customer', values)} sort={colFilters.state.customer?.sort || null} onSort={(sort) => colFilters.setSort('customer', sort)} />,
      render: (_val, row) => <span className="text-[13px] font-bold text-foreground">{row.customer?.name || 'Varios'}</span>
    },
    {
      key: 'date',
      header: 'Fecha Compromiso',
      headerExtra: <ColumnFilterMenu label="Fecha Compromiso" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />,
      render: (val, row) => (
        <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
           <Clock className="size-3" />
           {formatCivilDateTime(val, row.createdAt)}
        </div>
      )
    },
    { 
      key: 'status', 
      header: 'Estado', 
      width: '135px',
      editable: false,
      render: (val) => {
        const normalizedStatus = normalizeOrderStatus(val);
        const opt = statusOptions.find(o => o.value === normalizedStatus);
        return (
          <Badge variant="outline" className={cn(
            "whitespace-nowrap text-[9px] font-black uppercase tracking-wider px-2 py-0.5 border-none shadow-none",
            opt?.color || 'bg-muted/20 text-muted-foreground'
          )}>
            {opt?.label || normalizedStatus || val}
          </Badge>
        );
      }
    },
    {
      key: 'total',
      header: 'Monto Total',
      width: '150px',
      headerExtra: <ColumnFilterMenu label="Monto Total" sort={colFilters.state.total?.sort || null} onSort={(sort) => colFilters.setSort('total', sort)} />,
      render: (val, row) => (
        <span className="text-[13px] font-black tabular-nums text-emerald-500">
          {formatConvertedAmount(Number(val || 0), row.currency, row.exchangeRate)}
        </span>
      )
    },
    {
      key: 'itemCount',
      header: 'Items',
      width: '100px',
      render: (_val, row) => <span className="text-xs font-medium text-muted-foreground">{row.items?.length || 0} art.</span>
    },
    { key: 'invoiceNumber', header: 'Factura relacionada', render: (val, row) => <span className="text-xs font-mono font-bold text-primary">{val || row.invoiceId || '—'}</span> },
    { key: 'invoicedAt', header: 'Fecha facturación', headerExtra: <ColumnFilterMenu label="Fecha facturación" sort={colFilters.state.invoicedAt?.sort || null} onSort={(sort) => colFilters.setSort('invoicedAt', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />, render: (val, row) => <span className="whitespace-nowrap text-xs text-muted-foreground">{val ? formatCivilDateTime(val, row.invoiceCreatedAt) : '—'}</span> },
    { key: 'invoicedBy', header: 'Facturado por', render: (_val, row) => <span className="text-xs text-muted-foreground">{row.invoicedBy?.name || '—'}</span> },
    { key: 'paymentNumber', header: 'Pago relacionado', render: (val, row) => <span className="text-xs font-mono font-bold text-emerald-500">{val || (row.invoiceId ? 'Pendiente' : '—')}</span> },
    { key: 'paymentDate', header: 'Fecha pago', render: (val, row) => <span className="whitespace-nowrap text-xs text-muted-foreground">{val ? formatCivilDateTime(val, row.paymentCreatedAt) : '—'}</span> },
    {
      key: 'paymentStatus',
      header: 'Estado pago',
      render: (val, row) => {
        const status = String(val || '').toUpperCase();
        const labels: Record<string, string> = { PAID: 'Pagada', PARTIAL: 'A crédito', CREDIT: 'A crédito', PENDING: 'Pendiente de cobro', OVERDUE: 'A crédito · Atrasada' };
        return row.invoiceId ? (
          <Badge variant="outline" className={cn(
            'whitespace-nowrap border-none px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shadow-none',
            getSalesStatusColor(status),
          )}>
            {labels[status] || status || 'Pendiente'}
          </Badge>
        ) : <span className="text-xs text-muted-foreground">—</span>;
      },
    },
  ];

  const visibleColumns = columns.filter((column) => visibleColumnKeys.includes(String(column.key)));
  const columnOptions = [
    { key: 'number', label: 'N° Orden' },
    { key: 'customer', label: 'Cliente' },
    { key: 'date', label: 'Fecha compromiso' },
    { key: 'status', label: 'Estado de la orden' },
    { key: 'total', label: 'Monto total' },
    { key: 'itemCount', label: 'Artículos' },
    { key: 'invoiceNumber', label: 'Factura relacionada' },
    { key: 'invoicedAt', label: 'Fecha facturación' },
    { key: 'invoicedBy', label: 'Facturado por' },
    { key: 'paymentNumber', label: 'Pago relacionado' },
    { key: 'paymentDate', label: 'Fecha de pago' },
    { key: 'paymentStatus', label: 'Estado de pago' },
  ];

  const approvedAmountInDisplayCurrency = hasColumnValueFilters
    ? summaryFilteredData
      .filter(order => normalizeOrderStatus(order.status) === 'APPROVED')
      // `total` + la tasa histórica son la fuente de verdad. `baseTotal` puede
      // pertenecer a registros antiguos que quedaron desfasados.
      .reduce((acc, order) => acc + toBaseAmount(order.total || 0, order.currency, order.exchangeRate), 0)
    : approvedSummaryGroups.reduce((acc, group) => acc + toBaseAmount(group.total, group.currency, group.exchangeRate), 0);
  const originalApprovedAmounts = summarizeAmountsByCurrency(
    hasColumnValueFilters ? summaryFilteredData.filter(order => normalizeOrderStatus(order.status) === 'APPROVED') : approvedSummaryGroups,
    (order: any) => Number(order.total || 0),
    (order: any) => order.currency,
    baseCurrency,
  );

  const commissionPendingSave = Boolean(localDoc?.sellerEmployeeId && String(localDoc.id).startsWith('local-'));

  if (editingId && localDoc) {
    return (
      <div className="sales-document-editor min-w-0 space-y-6 animate-in slide-in-from-right duration-300" data-tour="sales-form-title">
        <div className="sales-document-header flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-4">
            <Button variant="ghost" size="icon" onClick={() => { clearSalesEditorDraft(salesDraftStorageKey); localDocRef.current = null; setEditingId(null); }} className="shrink-0 rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div className="min-w-0">
              <h2 className="nh-module-title">{String(localDoc?.id).startsWith('local-') ? 'Nueva Orden' : `Orden ${localDoc?.number || `sin número · ${localDoc?.id.slice(0, 8)}`}`}</h2>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Detalle de la orden de venta</p>
            </div>
          </div>
          <SalesActionTooltips documentLabel="orden de venta"><div className="sales-document-actions flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end" data-tour="sales-form-actions">
            <SalesViewTutorial view="orders" context="form" />
            {(canPerform('SALES_ORDERS', 'edit') || (String(localDoc?.id || '').startsWith('local-') && canPerform('SALES_ORDERS', 'create'))) && !['APPROVED', 'CANCELLED'].includes(normalizeOrderStatus(localDoc?.status)) && (
              <>
                {normalizeOrderStatus(localDoc?.status) === 'DRAFT' && <>
                  <Button variant="outline" className="w-full rounded-xl border-border/50 px-6 font-black uppercase text-[10px] tracking-widest hover:bg-muted/70 hover:text-foreground sm:w-auto"
                    onClick={() => void handleSaveOrder('DRAFT')}>
                    <><Save className="mr-2 size-4" />Guardar</>
                  </Button>
                  {canPerform('SALES_ORDERS', 'convert') && canPerform('SALES_ORDERS', 'approve') && <Button data-testid="sales-order-create-invoice" className="w-full rounded-xl bg-primary px-6 font-black uppercase text-[10px] tracking-widest text-primary-foreground shadow-xl shadow-primary/20 hover:bg-primary/90 hover:text-primary-foreground sm:w-auto"
                    onClick={() => void handleSaveOrder('DRAFT', { onPersisted: onGenerateInvoice })}>
                    <><Check className="mr-2 size-4" />Crear factura</>
                  </Button>}
                  {canPerform('SALES_ORDERS', 'convert') && canPerform('SALES_ORDERS', 'approve') && <SalesActionTooltip label={hasOpenCash ? 'Enviar orden de venta a Caja' : 'No hay una caja abierta en esta sucursal'}><Button
                    type="button"
                    data-testid="sales-order-send-cash"
                    variant="outline"
                    aria-label="Enviar orden de venta a Caja"
                    disabled={!hasOpenCash || cashAvailabilityQuery.isLoading}
                    className={cn('w-full rounded-xl border-emerald-500/30 px-6 font-black uppercase text-[10px] tracking-widest text-emerald-700 hover:bg-emerald-500/10 dark:text-emerald-400 sm:w-auto', (!hasOpenCash || cashAvailabilityQuery.isLoading) && 'cursor-not-allowed opacity-50')}
                    onClick={() => void handleSaveOrder('DRAFT', { sendToCash: true })}
                  >
                    <Inbox className="mr-2 size-4" />Caja
                  </Button></SalesActionTooltip>}
                </>}
              </>
            )}
          </div></SalesActionTooltips>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-data">
            <CardContent className="min-w-0 space-y-3 p-4 sm:p-6">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información General</p>
              <SalesAccountingLegend flow="order" />
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="order-1" data-testid="sales-order-customer">
                  <p className="text-[10px] text-muted-foreground mb-1">Cliente</p>
                  <Combobox
                    options={(customers || [])
                      .filter(c => (c.status || '').toUpperCase() === 'ACTIVE' || c.id === localDoc?.customerId)
                      .map(c => ({ label: getCustomerDisplayName(c), value: c.id, description: getCustomerPickerDescription(c) || 'Sin datos adicionales' }))}
                    value={localDoc?.customerId || ''}
                    onChange={(val) => {
                      const customer = customers.find((entry) => entry.id === val);
                      const priceListId = customer?.priceListId || null;
                      const items = (localDoc?.items || []).map((item: any) => item.productId
                        ? { ...item, priceListId, destinationPriceId: null, destinationSnapshot: null, unitPrice: 0, total: 0, priceMissing: false }
                        : { ...item, priceListId, destinationPriceId: null, destinationSnapshot: null });
                      if (hasSalesProductPriceListConflicts(items, priceListId)) {
                        toast.error('No se puede aplicar esta lista: hay productos repetidos con la misma lista de precios.');
                        return;
                      }
                      setLocalDoc({ ...localDoc, customerId: val, priceListId, items } as any);
                      void handleUpdate(localDoc!.id, { customerId: val, priceListId, items } as any);
                    }}
                    placeholder="Seleccionar Cliente"
                  />
                </div>
                <div className="order-5 empty:hidden"><SalesWarehouseSelect
                  autoSelect={normalizeOrderStatus(localDoc?.status) === 'DRAFT'}
                  warehouses={warehouses}
                  testId="sales-order-warehouse"
                  value={localDoc?.warehouseId}
                  onChange={(warehouseId) => {
                    setLocalDoc({ ...localDoc, warehouseId } as any);
                    void handleUpdate(localDoc!.id, { warehouseId } as any);
                  }}
                  required={normalizeOrderStatus(localDoc?.status) === 'APPROVED'}
                  helpText="La orden y la factura usarán esta bodega de salida."
                /></div>
                {!hideSeller && <>
                <div className="order-6">
                  <p className="text-[10px] text-muted-foreground mb-1">Vendedor</p>
                  <Combobox
                    options={employees.map((employee) => ({ label: `${employee.firstName} ${employee.lastName}`, value: employee.id }))}
                    value={localDoc?.sellerEmployeeId || ''}
                    onChange={(val) => { setLocalDoc({ ...localDoc, sellerEmployeeId: val }); void handleUpdate(localDoc!.id, { sellerEmployeeId: val }); }}
                    placeholder="Seleccionar vendedor"
                  />
                </div>
                <div className="order-7 space-y-2 md:col-span-2">
                  <p className="text-[10px] text-muted-foreground mb-1">Comisión configurada</p>
                  <div className="grid grid-cols-2 gap-2">
                    <div><Label className="text-[9px] uppercase tracking-wider text-muted-foreground">Porcentaje</Label><Input readOnly tabIndex={-1} value={!localDoc?.sellerEmployeeId ? '—' : commissionPendingSave ? 'Al guardar' : `${Number(localDoc?.commissionRate || 0).toFixed(2)}%`} className="h-8 bg-muted/20 text-xs" /></div>
                    <div><Label className="text-[9px] uppercase tracking-wider text-muted-foreground">Monto de comisión</Label><Input readOnly tabIndex={-1} value={!localDoc?.sellerEmployeeId ? '—' : commissionPendingSave ? 'Al guardar' : Number(localDoc?.commissionAmount || 0).toFixed(getCurrencyDecimalPlaces())} className="h-8 bg-muted/20 text-xs" /></div>
                  </div>
                  <p className="text-[9px] text-muted-foreground">{commissionPendingSave ? 'El porcentaje y monto se calcularán y guardarán al guardar la orden.' : 'Se aplica automáticamente al subtotal neto; no se puede editar en la venta.'}</p>
                </div>
                </>}
                <div className="order-3">
                  <p className="text-[10px] text-muted-foreground mb-1">Fecha Emisión</p>
                  <Input type="date" clearable={false} defaultValue={localDoc?.date ? new Date(localDoc.date).toISOString().split('T')[0] : ''} onBlur={(e) => handleUpdate(localDoc!.id, { date: new Date(e.target.value).toISOString() })} className="h-8 text-xs" />
                </div>
                <div className="order-4">
                  <p className="text-[10px] text-muted-foreground mb-1">Entrega Esperada</p>
                  <Input type="date" clearable={false} defaultValue={localDoc?.expectedDelivery ? new Date(localDoc.expectedDelivery).toISOString().split('T')[0] : ''} onBlur={(e) => handleUpdate(localDoc!.id, { expectedDelivery: new Date(e.target.value).toISOString() })} className="h-8 text-xs" />
                </div>
                <div className="order-2">
                  <p className="text-[10px] text-muted-foreground mb-1">Moneda de la transacción</p>
                  <Select
                    value={localDoc?.currency || 'NIO'}
                    onValueChange={(currency) => {
                      if (!localDoc || currency === (localDoc.currency || 'NIO')) return;
                      const exchangeRate = currency === 'NIO' ? 1 : Number(globalRate || 1);
                      const converted = convertSalesDocumentAmounts(localDoc, currency, globalRate);
                      const recalculated = pricingMode === 'individual'
                        ? recalculateIndividualPricing(converted.items)
                        : recalculateGlobalPricing(converted.items);
                      // Los recálculos suman los cargos anteriores: se cambian por los ya convertidos.
                      const total = recalculated.total - additionalChargesTotal(localDoc) + additionalChargesTotal(converted);
                      const updates = { ...converted, ...recalculated, total, currency, exchangeRate };
                      setLocalDoc({ ...localDoc, ...updates } as any);
                      void handleUpdate(localDoc.id, updates as any);
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar moneda" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NIO">Córdobas (C$)</SelectItem>
                      <SelectItem value="USD">Dólares ($)</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-[10px] text-muted-foreground/70">
                    Tasa de cambio configurada: <span className="font-bold">{formatNumber2(Number(localDoc?.currency === 'NIO' ? 1 : localDoc?.exchangeRate || globalRate || 1))}</span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
          {(
            <TripCostBlock mode="REMISION" onDraftChange={handlePendingTrip} sourceType="ORDER" sourceId={String(localDoc?.id || '').startsWith('local-') ? null : String(localDoc?.id)} revenue={toBaseAmount(Number(localDoc?.subtotal ?? localDoc?.total ?? 0), localDoc?.currency, Number(localDoc?.exchangeRate || 0) || undefined)} quantity={Number(localDoc?.items?.[0]?.quantity) || undefined} currency={baseCurrency} saleLines={localDoc?.items || []} />
          )}
          <AppOrderTrackingBlock orderId={String(localDoc?.id || '').startsWith('local-') || !localDoc?.id ? null : String(localDoc.id)} />
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-summary">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen Financiero</p>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/10 p-2 text-[10px] font-black uppercase tracking-widest">
                <span className="text-muted-foreground">Aplicar impuestos/descuentos:</span>
                <Button type="button" size="sm" variant={pricingMode === 'global' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => {
                  const items = (localDoc.items || []).map((line: any) => ({ ...line, taxRate: 0, discount: 0, irRate: 0, irTaxId: null, irAmount: 0 }));
                  // Un documento nuevo del diseño unificado recupera las marcas recordadas.
                  const rates = unifiedDesign && String(localDoc.id).startsWith('local-') ? getDefaultGlobalRates() : localRates;
                  const recalculated = recalculateGlobalPricing(items, rates);
                  if (unifiedDesign) {
                    setLocalRates(rates);
                    pricingDefaults.update({ pricingMode: 'global' });
                  }
                  setPricingMode('global');
                  setLocalDoc({ ...localDoc, ...recalculated } as any);
                  void handleUpdate(localDoc.id, recalculated as any);
                }}>Global</Button>
                <Button type="button" size="sm" variant={pricingMode === 'individual' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => { setPricingMode('individual'); setLocalRates({ dRate: 0, tRate: 0 }); if (unifiedDesign) { pricingDefaults.update({ pricingMode: 'individual' }); if (pricingMode !== 'individual') { const next = { ...localDoc, ...recalculateIndividualPricing((localDoc.items || []).map((line: any) => ({ ...line, taxRate: resolveItemType(line) !== 'SERVICE' && pricingDefaults.applyTax ? 15 : 0, discount: 0 }))) }; setLocalDoc(next as any); void handleUpdate(localDoc.id, next as any); } } }}>Por producto</Button>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <div className="flex min-w-[9rem] items-center justify-end gap-2"><span className="w-8 shrink-0 text-right text-xs font-black">{localDoc?.currency === 'USD' ? '$' : 'C$'}</span><Input type="text" value={formatSalesAmount(localDoc?.subtotal)} readOnly className="w-28 h-8 text-right font-bold tabular-nums bg-muted/20" /></div>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Descuento</span>
                  <div className="flex flex-wrap items-center justify-end gap-2 text-rose-500">
                    {unifiedDesign && pricingMode === 'global' && (
                      <label className="flex h-8 items-center gap-1.5 rounded-md bg-muted/30 px-2 text-xs font-black text-foreground">
                        <input
                          type="checkbox"
                          checked={discountEnabled}
                          onChange={(event) => toggleGlobalDiscount(event.target.checked)}
                        />
                        Aplicar descuento
                      </label>
                    )}
                    <div className="flex items-center mr-2">{pricingMode === 'global' && (!unifiedDesign || discountEnabled) ? <Input type="number" min="0" max="100" value={localRates.dRate || ''} placeholder="0" onChange={(e) => {
                      const newRate = Number(e.target.value);
                      if (unifiedDesign) {
                        setDiscountDocId(String(localDoc?.id));
                        pricingDefaults.update({ applyDiscount: true, discountPercent: newRate });
                      }
                      const dAmount = Number(localDoc?.subtotal||0) * (newRate / 100);
                      const base = Number(localDoc?.subtotal||0) - dAmount;
                      const tAmount = calculateGlobalTaxAmount(localDoc?.items || [], newRate, localRates.tRate);
                      const newTotal = base + tAmount + additionalChargesTotal();
                      setLocalRates(prev => ({ ...prev, dRate: newRate }));
                      setLocalDoc({ ...localDoc, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                    }} onBlur={(e) => {
                      const newRate = Number(e.target.value);
                      const dAmount = Number(localDoc?.subtotal||0) * (newRate / 100);
                      const base = Number(localDoc?.subtotal||0) - dAmount;
                      const tAmount = calculateGlobalTaxAmount(localDoc?.items || [], newRate, localRates.tRate);
                      const newTotal = base + tAmount + additionalChargesTotal();
                      handleUpdate(localDoc!.id, { discountAmount: dAmount, taxAmount: tAmount, total: newTotal });
                    }} className="w-16 h-8 text-right font-bold text-rose-500 bg-transparent" /> : null} {pricingMode === 'global' && (!unifiedDesign || discountEnabled) && <span className="ml-1 text-xs font-black">%</span>}</div>
                    <span className="min-w-[7.5rem] text-right tabular-nums">-{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatNumber2(Number(localDoc?.discountAmount || 0))}</span>
                  </div>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Impuesto (IVA)</span>
                  <div className="flex items-center gap-2">
                    {pricingMode === 'global' ? (
                      <label className="flex h-8 items-center gap-1.5 rounded-md bg-muted/30 px-2 text-xs font-black">
                        <input
                          type="checkbox"
                          checked={Number(localRates.tRate || 0) > 0}
                          onChange={(e) => {
                            const newRate = e.target.checked ? 15 : 0;
                            if (unifiedDesign) pricingDefaults.update({ applyTax: e.target.checked });
                            const dAmount = Number(localDoc?.subtotal || 0) * (localRates.dRate / 100);
                            const base = Number(localDoc?.subtotal || 0) - dAmount;
                            const tAmount = calculateGlobalTaxAmount(localDoc?.items || [], localRates.dRate, newRate);
                            const newTotal = base + tAmount + additionalChargesTotal();
                            setLocalRates(prev => ({ ...prev, tRate: newRate }));
                            setLocalDoc({ ...localDoc, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                            void handleUpdate(localDoc!.id, { discountAmount: dAmount, taxAmount: tAmount, total: newTotal });
                          }}
                        />
                        Aplicar
                      </label>
                    ) : null}
                    <span className="min-w-[7.5rem] text-right text-xs font-black tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatNumber2(Number(localDoc?.taxAmount || 0))}</span>
                  </div>
                </div>
                {normalizeSalesExtraCharges(localDoc).filter((charge) => charge.amount > 0).map((charge, index) => <div key={charge.id} className="flex justify-between items-center text-sm"><span className="text-muted-foreground">{charge.description || `Coste extra ${index + 1}`}</span><span className="font-mono">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatNumber2(charge.amount)}</span></div>)}
                {Number(localDoc?.deliveryAmount || 0) > 0 && <div className="flex justify-between items-center text-sm"><span className="text-muted-foreground">{localDoc?.deliveryDescription || 'Delivery'}</span><span className="font-mono">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatNumber2(Number(localDoc?.deliveryAmount || 0))}</span></div>}
                <div className="flex justify-between items-center text-base border-t pt-3 border-border/50">
                  <span className="font-black">Total</span>
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-2 text-primary font-black">
                      {localDoc?.currency === 'USD' ? '$' : 'C$'} 
                      <Input type="text" value={formatSalesAmount(localDoc?.total)} readOnly className="w-28 h-8 text-right font-black tabular-nums text-primary bg-muted/20" />
                    </div>
                    {localDoc?.currency === 'USD' && (
                      <p className="text-[10px] font-bold text-muted-foreground mt-1 italic">
                        ≈ C$ {formatNumber2(equivalentInOtherCurrency(localDoc?.total, localDoc?.currency, localDoc?.exchangeRate, globalRate).amount)}
                      </p>
                    )}
                    {localDoc?.currency === 'NIO' && (
                      <p className="text-[10px] font-bold text-muted-foreground mt-1 italic">
                        ≈ $ {formatNumber2(equivalentInOtherCurrency(localDoc?.total, localDoc?.currency, localDoc?.exchangeRate, globalRate).amount)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* --- PRODUCT LINE ITEMS --- */}
        <Card className="rounded-2xl border-border/50" data-tour="sales-form-items">
          <CardContent className="min-w-0 p-4 sm:p-6">
            <div className="flex min-w-0 flex-col items-stretch justify-between gap-3 mb-4 sm:flex-row sm:items-center">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Productos / Servicios</p>
              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:justify-end">
                {unifiedDesign && (
                  <SalesCustomerActionButton data-testid="sales-order-add-product" type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} onClick={() => setItemPickerOpen(true)} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                    <Plus className="size-3 mr-2" /> Agregar productos y servicios
                  </SalesCustomerActionButton>
                )}
                {!unifiedDesign && (['PRODUCT', 'SERVICE'] as const).map((itemType) => <SalesCustomerActionButton key={itemType} data-testid={itemType === 'PRODUCT' ? 'sales-order-add-product' : 'sales-order-add-service'} type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} onClick={() => {
                  const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                  const newItems = [...(localDoc.items || []), { id: itemId, itemType, productId: '', description: '', quantity: 1, unitPrice: 0, total: 0 }] as any[];
                  setLocalDoc({ ...localDoc, items: newItems } as any);
                  setSalesProductPickerItemId(itemId);
                }} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto"><Plus className="size-3 mr-2" /> Agregar {itemType === 'PRODUCT' ? 'Producto' : 'Servicio'}</SalesCustomerActionButton>)}
                <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} onClick={() => updateExtraCharges([...normalizeSalesExtraCharges(localDoc), { id: `extra-${Date.now()}`, description: '', amount: 0 }])} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                  <Plus className="size-3 mr-2" /> Agregar coste extra
                </SalesCustomerActionButton>
                <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} disabled={Boolean(localDoc?.customerId) && (Boolean(localDoc?.deliveryDescription) || Number(localDoc?.deliveryAmount || 0) > 0)} title={localDoc?.deliveryDescription || Number(localDoc?.deliveryAmount || 0) > 0 ? 'Solo se permite un delivery por orden de venta' : undefined} onClick={() => updateDelivery({ deliveryDescription: 'Delivery', deliveryAmount: 0 })} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                  <Plus className="size-3 mr-2" /> Agregar delivery
                </SalesCustomerActionButton>
              </div>
            </div>
            {unifiedDesign && itemPickerOpen && (
              <UnifiedItemPicker
                open={itemPickerOpen}
                onOpenChange={setItemPickerOpen}
                title="Agregar a la orden"
                products={products as SalesCatalogItem[]}
                warehouseId={pickerWarehouseId}
                warehouseName={warehouses.find((warehouse) => warehouse.id === pickerWarehouseId)?.name}
                loading={productsLoading}
                otherLocationsPermissionModule="SALES_ORDERS"
                allowQuickService
                getQuantityInDocument={(productId, variantId) => (localDoc.items || [])
                  .filter((line: any) => line.productId === productId && (!variantId || line.variantId === variantId))
                  .reduce((sum: number, line: any) => sum + Number(line.quantity || 0), 0)}
                onConfirm={addPickedItems}
              />
            )}
            <div className="space-y-2">
              <div className="hidden xl:grid grid-cols-12 gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground px-2">
                <div className={cn('sales-line-product-header sales-quote-line-product-header col-span-7', pricingMode === 'individual' && 'xl:col-span-5', productLineLayoutClass)}>
                  <span>Producto</span>
                  {showPriceTypeColumn && <span>Lista de precios</span>}
                </div>
                {pricingMode === 'individual' && <div className="col-span-2 grid grid-cols-2 gap-1.5">
                  <div>Aplicar</div>
                  <div className="text-right">Desc.</div>
                </div>}
                <div className="col-span-1 text-right">Cant.</div>
                <div className={cn('col-span-2 text-right', pricingMode === 'individual' && 'xl:col-span-1')}>Precio U.</div>
                {pricingMode === 'individual' && <div className="col-span-2 text-right xl:col-span-1">IVA</div>}
                <div className="col-span-2 text-right">Total</div>
              </div>
              {(localDoc.items || []).map((item: any, idx: number) => (
                <div key={item.id || idx} data-item-layout="standard" data-pricing-mode={pricingMode} className={cn('sales-item-row grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-border/50 bg-muted/5 p-3 items-start xl:grid-cols-12 xl:gap-2 xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0', pricingMode === 'individual' && 'pricing-individual')}>
                  <div data-item-role="product-area" className={cn('min-w-0 xl:col-span-7', pricingMode === 'individual' && 'xl:col-span-5')}>
                    <div className={cn('sales-line-product-fields sales-quote-line-product-fields', productLineLayoutClass)}>
                      <div data-item-role="product-picker" data-testid={`sales-order-product-${idx}`} className="sales-line-product-picker min-w-0">
                        <SalesProductPicker
                          otherLocationsPermissionModule="SALES_ORDERS"
                          products={getLineProductCatalog(item) as SalesCatalogItem[]}
                          value={item.productId || ''}
                          disabled={Boolean(localDoc?.customerId) && productsLoading}
                          customerSelected={Boolean(localDoc?.customerId)}
                          itemType={String(resolveItemType(item)).toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT'}
                          warehouseId={item.warehouseId || localDoc?.warehouseId}
                          variantId={item.variantId}
                          catalogLoading={productsLoading}
                          catalogError={productsError}
                          showSelectedVariant={false}
                          showSelectedStock={false}
                          open={salesProductPickerItemId === String(item.id || idx)}
                          onOpenChange={(open) => setSalesProductPickerItemId(open ? String(item.id || idx) : null)}
                          onChange={(val, pickedVariant) => {
                            const newItems = [...(localDoc.items || [])] as any[];
                            const selectedProd = getLineProductCatalog(item).find(p => p.id === val);
                            if (assignProductToLine(newItems, idx, selectedProd, val, pickedVariant)) applyLineItems(newItems);
                          }}
                          placeholder={resolveItemType(item) === 'SERVICE' ? 'Seleccionar servicio...' : 'Seleccionar producto...'}
                        />
                      </div>
                      {String(resolveItemType(item)).toUpperCase() !== 'SERVICE' && (
                        <SalesVariantSelect
                          className="sales-line-variant sales-quote-line-variant-column"
                          labelLayout="stacked"
                          showLabel={false}
                          compactDisplay
                          placeholder="Seleccionar variante"
                          product={products.find((product) => product.id === item.productId)}
                          warehouseId={item.warehouseId || localDoc?.warehouseId}
                          value={item.variantId}
                          onChange={(variantId, variant) => setLocalDoc({
                            ...localDoc,
                            items: (localDoc.items || []).map((line: any, lineIndex: number) => lineIndex === idx
                              ? { ...line, variantId, destinationPriceId: null, destinationSnapshot: null, variantSku: variant?.sku || null, variantName: variant?.name || null, variantAttributes: variant?.attributes || null }
                              : line),
                          } as any)}
                        />
                      )}
                      {item.productId && (
                        <SalesLinePriceListSelect lockToCustomerList
                          className="sales-line-price-list sales-quote-line-price-column"
                          labelLayout="stacked"
                          labelText="Lista de precios"
                          productId={(productCatalog.find((product) => product.id === item.productId) || productCatalog.find((product) => String(product.name).trim() === String(item.description || '').trim()))?.id || item.productId}
                          variantId={item.variantId}
                          productCode={(productCatalog.find((product) => product.id === item.productId) || productCatalog.find((product) => String(product.name).trim() === String(item.description || '').trim()))?.code || item.code}
                          itemType={item.itemType}
                          customerId={localDoc?.customerId ? String(localDoc.customerId) : null}
                          destinationPriceId={item.destinationPriceId}
                          destinationSnapshot={item.destinationSnapshot}
                          agreedUnitPrice={Number(item.unitPrice)}
                          value={item.priceListId}
                          defaultPriceListId={localDoc?.priceListId}
                          lineItems={localDoc?.items || []}
                          lineIndex={idx}
                          currency={localDoc?.currency}
                          exchangeRate={Number(localDoc?.exchangeRate || globalRate || 1)}
                          onChange={(priceListId, result) => {
                            const currentItem = localDoc?.items?.[idx];
                            // Guarda de idempotencia: no actualizar si el precio ya está aplicado
                            if (
                              currentItem &&
                              currentItem.priceListId === priceListId &&
                              (currentItem.destinationPriceId || null) === (result.destinationPriceId || null) &&
                              Math.abs(Number(currentItem.unitPrice || 0) - Number(result.unitPrice || 0)) < 0.01 &&
                              !!currentItem.priceMissing === !!result.priceMissing
                            ) return;
                            const withPrice = (doc: SalesOrder) => {
                              const nextItems = [...(doc.items || [])] as any[];
                              nextItems[idx] = {
                                ...nextItems[idx],
                                productId: (productCatalog.find((product) => product.id === item.productId) || productCatalog.find((product) => String(product.name).trim() === String(item.description || '').trim()))?.id || nextItems[idx].productId,
                                priceListId,
                                destinationPriceId: result.destinationPriceId ?? null,
                                destinationSnapshot: result.destinationSnapshot ?? null,
                                unitPrice: result.unitPrice ?? 0,
                                total: Number(nextItems[idx].quantity || 1) * Number(result.unitPrice ?? 0),
                                priceMissing: result.priceMissing
                              };
                              const next = pricingMode === 'individual' ? recalculateIndividualPricing(nextItems) : recalculateGlobalPricing(nextItems);
                              return { ...doc, ...next } as SalesOrder;
                            };
                            // Solo actualiza estado local — sin handleUpdate para evitar el loop
                            // PATCH → onRefresh → deleteMany+create → IDs cambian → re-mount → loop
                            // El precio se persiste en el próximo save explícito (cantidad, guardar borrador, etc.)
                            // Unificado: varias líneas nuevas resuelven su precio a la vez y cada una parte del documento más reciente.
                            if (unifiedDesign) setLocalDoc((current) => (current ? withPrice(current) : current));
                            else setLocalDoc(withPrice(localDoc));
                          }}
                        />
                      )}
                    </div>

                    {item.productId && (
                      <div className="mt-1 flex min-h-4 flex-wrap items-center gap-x-2 gap-y-1 px-1">
                        {(() => {
                          const p = products.find(x => x.id === item.productId);
                          if (!p) return null;
                          if (resolveItemType(item) === 'SERVICE') {
                            const available = p.isActive !== false;
                            return (
                              <>
                                <Badge variant="outline" className={cn(
                                  "text-[9px] font-black border-none px-1.5 py-0 h-4 bg-muted/20",
                                  available ? "text-emerald-500 bg-emerald-500/10" : "text-rose-500 bg-rose-500/10"
                                )}>
                                  {available ? 'DISPONIBLE' : 'NO DISPONIBLE'}
                                </Badge>
                                {item.priceMissing && <PriceMissingBadge />}
                              </>
                            );
                          }
                          return (
                            <>
                              <SalesWarehouseStockHint
                                product={p}
                                warehouses={warehouses}
                                warehouseId={item.warehouseId || localDoc?.warehouseId}
                                variantId={item.variantId}
                                className="basis-full"
                              />
                              {item.priceMissing && <PriceMissingBadge />}
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                  {pricingMode === 'individual' && (
                    <div className="col-span-2 mt-0 grid min-w-0 grid-cols-2 items-start gap-1.5 self-start text-[10px]">
                      <label className="relative flex min-w-0 flex-1 items-center font-black uppercase tracking-wider">
                        <span className="flex h-8 w-full items-center gap-1.5 rounded-md bg-muted/30 px-2">
                          <input
                            type="checkbox"
                            checked={Number(item.taxRate || 0) > 0}
                            onChange={(event) => {
                              const nextItems = [...(localDoc.items || [])] as any[];
                              nextItems[idx] = { ...nextItems[idx], taxRate: event.target.checked ? 15 : 0 };
                              const next = recalculateIndividualPricing(nextItems);
                              setLocalDoc({ ...localDoc, ...next } as any);
                              void handleUpdate(localDoc!.id, next as any);
                            }}
                          />
                          <span className="text-xs">IVA</span>
                        </span>
                      </label>
                      <label className="relative flex min-w-0 flex-1 items-center font-black uppercase tracking-wider">
                        <Input
                          type="number"
                          min="0"
                          max="100"
                          value={item.discount || ''}
                          onChange={(event) => {
                            const nextItems = [...(localDoc.items || [])] as any[];
                            nextItems[idx] = { ...nextItems[idx], discount: Number(event.target.value) || 0 };
                            const next = recalculateIndividualPricing(nextItems);
                            setLocalDoc({ ...localDoc, ...next } as any);
                            void handleUpdate(localDoc!.id, next as any);
                          }}
                          className="w-full pr-6 text-left text-xs"
                        />
                        <span className="pointer-events-none absolute right-2 text-[10px] text-muted-foreground">%</span>
                      </label>
                    </div>
                  )}
                  <div className="min-w-0 xl:col-span-1">
                    <QuantityInput data-testid={`sales-order-quantity-${idx}`}
                       max={resolveItemType(item) === 'SERVICE' ? 1000000 : (products.find(x => x.id === item.productId) ? getProductStockForSalesWarehouse(products.find(x => x.id === item.productId), item.warehouseId || localDoc?.warehouseId, item.variantId) ?? 1000000 : 1000000)}
                      value={Number(item.quantity) || ''} 
                      placeholder="1"
                      onChange={(e) => {
                        const newQty = Number(e.target.value);
                        const p = products.find(x => x.id === item.productId);
                        const availableStock = p && resolveItemType(item) !== 'SERVICE'
                          ? getProductStockForSalesWarehouse(p, item.warehouseId || localDoc?.warehouseId, item.variantId)
                          : undefined;
                        if (availableStock !== null && availableStock !== undefined && newQty > availableStock) {
                          // No se ajusta la cantidad en silencio: se rechaza el valor y se conserva la anterior.
                          toastInsufficientStock(`Stock insuficiente para ${item.description || 'el producto'} en la bodega seleccionada. Disponible: ${availableStock}`, { id: `stock-warn-${idx}` });
                          return;
                        }
                        const newItems = [...(localDoc.items || [])] as any[];
                        newItems[idx].quantity = newQty;
                        newItems[idx].total = newQty * Number(newItems[idx].unitPrice || 0);
                        if (unifiedDesign && pricingMode === 'individual') {
                          const next = { ...localDoc, ...recalculateIndividualPricing(newItems) };
                          setLocalDoc(next as any);
                          void handleUpdate(localDoc!.id, next as any);
                          return;
                        }
                        const newSubtotal = newItems.reduce((acc, it) => acc + Number(it.total || 0), 0);
                        const dAmount = newSubtotal * (localRates.dRate / 100);
                        const base = newSubtotal - dAmount;
                        const tAmount = calculateGlobalTaxAmount(newItems, localRates.dRate, localRates.tRate);
                        const newTotal = base + tAmount + additionalChargesTotal();
                        setLocalDoc({ ...localDoc, items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                        void handleUpdate(localDoc!.id, { items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                      }}
                      onBlur={() => {
                        handleUpdate(localDoc!.id, { items: localDoc.items, subtotal: localDoc.subtotal, discountAmount: localDoc.discountAmount, taxAmount: localDoc.taxAmount, total: localDoc.total });
                      }}
                      className="text-xs"
                      stepperWrapperClassName="h-8"
                    />
                  </div>
                  <div className={cn('col-span-2 min-w-0', pricingMode === 'individual' && 'xl:col-span-1')}>
                    <Input 
                      min="0"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      currencyPrecision
                      value={item.unitPrice === undefined || item.unitPrice === null ? '' : item.unitPrice}
                      placeholder="0"
                      readOnly={Boolean(item.productId)}
                      title={item.productId ? 'Precio definido por la lista de precios' : 'Precio personalizado'}
                      onChange={(e) => {
                        const newItems = [...(localDoc.items || [])] as any[];
                        newItems[idx].unitPrice = Number(String(e.target.value).replace(/,/g, ''));
                        newItems[idx].total = Number(newItems[idx].quantity || 0) * Number(newItems[idx].unitPrice);
                        if (unifiedDesign && pricingMode === 'individual') {
                          const next = { ...localDoc, ...recalculateIndividualPricing(newItems) };
                          setLocalDoc(next as any);
                          return;
                        }
                        const newSubtotal = newItems.reduce((acc, it) => acc + Number(it.total || 0), 0);
                        const dAmount = newSubtotal * (localRates.dRate / 100);
                        const base = newSubtotal - dAmount;
                        const tAmount = calculateGlobalTaxAmount(newItems, localRates.dRate, localRates.tRate);
                        const newTotal = base + tAmount + additionalChargesTotal();
                        setLocalDoc({ ...localDoc, items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                      }}
                      onBlur={() => {
                        handleUpdate(localDoc!.id, { items: localDoc.items, subtotal: localDoc.subtotal, discountAmount: localDoc.discountAmount, taxAmount: localDoc.taxAmount, total: localDoc.total });
                      }}
                      className="h-8 text-xs text-right" 
                    />
                  </div>
                  {pricingMode === 'individual' && (
                    <div className="col-span-2 flex items-center justify-end xl:col-span-1">
                      <Input
                        type="text"
                        readOnly
                        value={formatSalesAmount(((Number(item.quantity || 0) * Number(item.unitPrice || 0)) - (Number(item.quantity || 0) * Number(item.unitPrice || 0) * Number(item.discount || 0) / 100)) * Number(item.taxRate || 0) / 100)}
                        className="h-8 w-16 border-none bg-transparent px-0 text-right text-xs font-black shadow-none focus-visible:ring-0 focus-visible:border-transparent"
                      />
                    </div>
                  )}
                  <div data-item-role="total-actions" className="col-span-2 flex items-center justify-end gap-2">
                    <span className="text-sm font-black w-16 text-right">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(item.total)}</span>
                    <Button variant="ghost" size="icon" className="size-6 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500 rounded-md" onClick={() => {
                        const newItems = [...(localDoc.items || [])] as any[];
                        newItems.splice(idx, 1);
                        const newSubtotal = newItems.reduce((acc, it) => acc + Number(it.total || 0), 0);
                        const dAmount = newSubtotal * (localRates.dRate / 100);
                        const base = newSubtotal - dAmount;
                        const tAmount = calculateGlobalTaxAmount(newItems, localRates.dRate, localRates.tRate);
                        const newTotal = base + tAmount + additionalChargesTotal();
                        setLocalDoc({ ...localDoc, items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                        void handleUpdate(localDoc!.id, { items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                    }}>
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
              ))}
              {(!localDoc.items || localDoc.items.length === 0) && (
                <div className="text-center py-6 text-xs text-muted-foreground/50 italic border border-dashed border-border/50 rounded-xl bg-muted/10">
                  No hay productos o servicios asignados a esta orden. Haz clic en "{unifiedDesign ? 'Agregar productos y servicios' : 'Agregar Producto'}".
                </div>
              )}
            </div>
            {(normalizeSalesExtraCharges(localDoc).length > 0 || localDoc.deliveryDescription || Number(localDoc.deliveryAmount || 0) > 0) && (
              <div className="mt-5 space-y-2 rounded-xl border border-border/50 bg-muted/10 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cargos adicionales</p>
                    <p className="text-[9px] text-muted-foreground/70">Se suman al total en la moneda de la orden.</p>
                  </div>
                  <span className="text-[10px] font-black text-muted-foreground">{localDoc.currency === 'USD' ? 'Dólares ($)' : 'Córdobas (C$)'}</span>
                </div>
                {normalizeSalesExtraCharges(localDoc).map((charge, index) => (
                  <div key={charge.id} data-item-layout="extra-charge" className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-background/60 p-2">
                    <span className="w-full text-[9px] font-black uppercase tracking-widest text-muted-foreground sm:w-auto">Coste extra {index + 1}</span>
                    <Input value={charge.description} onChange={(event) => editExtraChargeDescription(index, event.target.value)} onBlur={persistExtraCharges} placeholder="Descripción" className="h-8 w-full min-w-0 text-xs sm:flex-1" />
                    <div className="flex w-full min-w-0 items-center gap-1 rounded-md border border-input bg-background px-2 sm:w-auto sm:min-w-[8.5rem]">
                      <span className="text-[10px] font-black text-muted-foreground">{localDoc.currency === 'USD' ? '$' : 'C$'}</span>
                      <Input type="number" min="0" step="0.01" value={charge.amount || ''} onChange={(event) => updateExtraCharges(normalizeSalesExtraCharges(localDoc).map((item, itemIndex) => itemIndex === index ? { ...item, amount: Math.max(0, Number(event.target.value) || 0) } : item))} placeholder="Monto" className="h-8 border-0 px-0 text-right text-xs shadow-none focus-visible:ring-0" currencyPrecision />
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label={`Eliminar coste extra ${index + 1}`} className="size-7 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500" onClick={() => updateExtraCharges(normalizeSalesExtraCharges(localDoc).filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="size-3.5" /></Button>
                  </div>
                ))}
                {(localDoc.deliveryDescription || Number(localDoc.deliveryAmount || 0) > 0) && (
                  <div data-item-layout="delivery" className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-background/60 p-2">
                    <span className="w-full text-[9px] font-black uppercase tracking-widest text-muted-foreground sm:w-auto">Delivery</span>
                    <Input value={localDoc.deliveryDescription || ''} onChange={(event) => setLocalDoc({ ...localDoc, deliveryDescription: event.target.value })} onBlur={() => updateDelivery({ deliveryDescription: localDoc.deliveryDescription || null })} placeholder="Descripción" className="h-8 w-full min-w-0 text-xs sm:flex-1" />
                    <div className="flex w-full min-w-0 items-center gap-1 rounded-md border border-input bg-background px-2 sm:w-auto sm:min-w-[8.5rem]">
                      <span className="text-[10px] font-black text-muted-foreground">{localDoc.currency === 'USD' ? '$' : 'C$'}</span>
                      <Input type="number" min="0" step="0.01" value={localDoc.deliveryAmount || ''} onChange={(event) => updateDelivery({ deliveryAmount: Math.max(0, Number(event.target.value) || 0) })} placeholder="Monto" className="h-8 border-0 px-0 text-right text-xs shadow-none focus-visible:ring-0" currencyPrecision />
                    </div>
                    <Button type="button" variant="ghost" size="icon" aria-label="Eliminar delivery" className="size-7 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500" onClick={() => updateDelivery({ deliveryDescription: null, deliveryAmount: 0 })}><Trash2 className="size-3.5" /></Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {localDoc?.notes && (
          <Card className="rounded-2xl border-border/50">
            <CardContent className="p-6"><p className="text-xs font-black uppercase tracking-widest text-muted-foreground mb-2">Notas</p><p className="text-sm">{localDoc.notes}</p></CardContent>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div>
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title text-foreground" data-tour="sales-list-title">Órdenes de Venta</h2><SalesViewTutorial view="orders" /></div>
      </div>
      <OrderCancellationPanel documentType="SALES_ORDER" onChanged={onRefresh} />
      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <SalesKpiCard title="Órdenes registradas" value={summaryAvailable ? summaryTotal : '—'} icon={Clock} color="text-primary" bg="bg-primary/10" />
        {!summaryAvailable
          ? <SalesKpiCard title="Monto Aprobado" value="—" icon={TrendingUp} color="text-primary" bg="bg-primary/10" />
          : displayMode === 'ORIGINAL'
          ? originalApprovedAmounts.map((summary) => <SalesKpiCard key={`approved-${summary.currency}`} title={`Monto Aprobado (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} icon={TrendingUp} color="text-primary" bg="bg-primary/10" />)
          : <SalesKpiCard title={`Monto Aprobado (${displayCurrency})`} value={formatConvertedAmount(approvedAmountInDisplayCurrency, baseCurrency)} icon={TrendingUp} color="text-primary" bg="bg-primary/10" />}
        <SalesKpiCard title="Órdenes Aprobadas" value={summaryAvailable ? approvedOrderCount : '—'} icon={Check} color="text-primary" bg="bg-primary/10" active={statusFilter === 'APPROVED'} onClick={() => setStatusFilter(statusFilter === 'APPROVED' ? 'ALL' : 'APPROVED')} />
        <SalesKpiCard title="Órdenes en Borrador" value={summaryAvailable ? draftOrderCount : '—'} icon={Eye} color="text-primary" bg="bg-primary/10" active={statusFilter === 'DRAFT'} onClick={() => setStatusFilter(statusFilter === 'DRAFT' ? 'ALL' : 'DRAFT')} />
        </div>
      </div>
      <div className="flex flex-col gap-4">
        <SalesListToolbar
          searchPlaceholder="Buscar orden, cliente o remisión..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="Órdenes de venta"
          notificationAction={salesAlert && <PurchaseAlertsButton alert={salesAlert} sectionLabel="ventas" storageNamespace="erp-sales-alerts" onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          moreOptions={<>
            <AppOrdersButton asMenuItem />
            <DropdownMenuItem onSelect={() => setColumnConfigOpen(true)}><Settings2 className="size-4" /> Configurar columnas <span className="ml-auto text-[10px] text-muted-foreground">{visibleColumns.length}</span></DropdownMenuItem>
          </>}
          preferenceKey="sales.orders"
          filterActive={statusFilter !== 'ALL' || Boolean(dateFrom || dateTo) || layoutMode !== 'table'}
          filters={<>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</span>
              <Select value={statusFilter} onValueChange={(value) => setStatusFilter(value as OrderStatusFilter)}>
                <SelectTrigger aria-label="Filtrar órdenes por estado" className="h-10 w-full rounded-xl border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest"><SelectValue placeholder="Estado" /></SelectTrigger>
                <SelectContent><SelectItem value="ALL">Todos los estados</SelectItem><SelectItem value="DRAFT">Borradores</SelectItem><SelectItem value="APPROVED">Aprobadas</SelectItem><SelectItem value="CANCELLED">Canceladas</SelectItem></SelectContent>
              </Select>
            </label>
            <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha de orden</span>
              <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={onDateRangeChange || (() => undefined)} />
            </div>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vista</span>
              <ViewLayoutSelect preferenceKey="sales.orders" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de órdenes" className="w-full" />
            </label>
          </>}
          createAction={canPerform('SALES_ORDERS', 'create') && (
              <Button onClick={handleAddOrder} data-toolbar-role="primary" className="bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 shadow-xl shadow-primary/20 border border-primary/20">
                <Plus className="size-4" /> Nueva Orden
              </Button>
          )}
        />
        <div className="sales-orders-table min-w-0">
          <EditableDataTable preferenceKey="sales.orders" showColumnVisibility={false}
            data={filteredData}
            pagination={pagination}
            showHorizontalControls
            actionsWidth="w-32"
            fitContent
            columns={visibleColumns}
            layoutMode={layoutMode}
            verticalScroll
            onRowUpdate={handleUpdate}
            onRowClick={(row) => setDetailOrder(row)}
            highlightedRowId={highlightedAlertId}
            isLoading={loading}
            actions={(row) => (
              <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 pr-1 xl:min-w-max xl:flex-nowrap" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
                <WhatsAppActionButton
                  phone={resolveCustomerPhone(row.customerId, row.customer, customers, row.customCustomerPhone)}
                  documentLabel="orden de venta"
                  onSend={() => handleWhatsApp(row)}
                />
                {canPerform('SALES_ORDERS', 'approve') && normalizeOrderStatus(row.status) === 'DRAFT' && <SalesActionTooltip label="Aprobar orden de venta"><Button type="button" aria-label={`Aprobar orden ${row.number || row.id.slice(0, 8)}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-emerald-600 hover:bg-emerald-500/10" disabled={approvingOrderId === row.id} onClick={(event) => { event.stopPropagation(); void handleApproveOrder(row); }}><Check className="size-4" /></Button></SalesActionTooltip>}
                <SalesActionTooltip label="Abrir orden de venta"><Button type="button" aria-label={`Ver orden ${row.number || row.id.slice(0, 8)}`} variant="ghost" size="icon" className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground transition-colors" onClick={() => setDetailOrder(row)}><Eye className="size-4 text-muted-foreground" /></Button></SalesActionTooltip>
                {canPerform('SALES_ORDERS', 'cancel') &&
                  normalizeOrderStatus(row.status) === 'DRAFT' &&
                  !row.invoiceId && !row.invoiceNumber && (
                  <SalesActionTooltip label="Anular orden de venta"><Button
                    type="button"
                    aria-label={`Anular orden ${row.number || row.id.slice(0, 8)}`}
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground transition-colors"
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setPendingCancelId(row.id);
                    }}
                  >
                  <Ban className="size-4 text-muted-foreground" />
                  </Button></SalesActionTooltip>
                )}
              </div>
            )}
          />
        </div>
       </div>

      <SalesDocumentDetailSheet
        key={detailOrder?.id || 'order-detail'}
        document={detailOrder ? buildOrderPanel(detailOrder) : null}
        entity="SALES_ORDER"
        open={Boolean(detailOrder)}
        onClose={() => setDetailOrder(null)}
        onOpenDocument={() => {
          if (!detailOrder) return;
          setDetailOrder(null);
          setEditingId(detailOrder.id);
        }}
        extraActions={detailOrder ? <>
          <WhatsAppActionButton
            phone={resolveCustomerPhone(detailOrder.customerId, detailOrder.customer, customers, detailOrder.customCustomerPhone)}
            documentLabel="orden de venta"
            onSend={() => handleWhatsApp(detailOrder)}
            showLabel
          />
          {canPerform('SALES_ORDERS', 'approve') && normalizeOrderStatus(detailOrder.status) === 'DRAFT' && <Button type="button" className="rounded-xl bg-emerald-600 text-white hover:bg-emerald-700" disabled={approvingOrderId === detailOrder.id} onClick={() => void handleApproveOrder(detailOrder)}><Check className="mr-2 size-4" />Aprobar orden</Button>}
          {canPerform('SALES_ORDERS', 'convert') && (canPerform('SALES_ORDERS', 'approve') ? ['DRAFT', 'APPROVED'] : ['APPROVED']).includes(normalizeOrderStatus(detailOrder.status)) && !detailOrder.invoiceId && !detailOrder.invoiceNumber && <Button type="button" className="rounded-xl bg-primary text-primary-foreground" disabled={invoicingOrderId === detailOrder.id} onClick={() => { const order = detailOrder; setDetailOrder(null); void handleInvoiceOrder(order); }}><ArrowRightCircle className="mr-2 size-4" />Facturar</Button>}
          {canPerform('SALES_ORDERS', 'convert') && (canPerform('SALES_ORDERS', 'approve') ? ['DRAFT', 'APPROVED'] : ['APPROVED']).includes(normalizeOrderStatus(detailOrder.status)) && !detailOrder.invoiceId && !detailOrder.invoiceNumber && <SalesActionTooltip label={hasOpenCash ? 'Enviar orden de venta a Caja' : 'No hay una caja abierta en esta sucursal'}><Button type="button" variant="outline" aria-label="Enviar orden de venta a Caja" className={cn('rounded-xl', !hasOpenCash && 'cursor-not-allowed opacity-50')} disabled={invoicingOrderId === detailOrder.id || !hasOpenCash} onClick={() => { const order = detailOrder; setDetailOrder(null); void handleInvoiceOrder(order, true); }}><Inbox className="mr-2 size-4" />Caja</Button></SalesActionTooltip>}
          {canPerform('SALES_ORDERS', 'cancel') && normalizeOrderStatus(detailOrder.status) === 'DRAFT' && !detailOrder.invoiceId && !detailOrder.invoiceNumber && <Button type="button" variant="outline" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" onClick={() => { setDetailOrder(null); setPendingCancelId(detailOrder.id); }}><Ban className="mr-2 size-4" />Anular</Button>}
          {normalizeOrderStatus(detailOrder.status) === 'APPROVED' && <RequestOrderCancellationButton documentType="SALES_ORDER" documentId={detailOrder.id} documentNumber={detailOrder.number || detailOrder.id.slice(0, 8)} />}
        </> : undefined}
        onDownloadPdf={canPerform('SALES_ORDERS', 'export') ? (format) => { if (detailOrder) void handleExportPDF(detailOrder, format); } : undefined}
      />

      <Dialog open={columnConfigOpen} onOpenChange={setColumnConfigOpen}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-2xl rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Settings2 className="size-5 text-primary" /> Configurar columnas</DialogTitle>
            <DialogDescription>Elige qué información quieres ver en la lista o en las tarjetas de órdenes de venta. Los cambios se reflejan inmediatamente.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {columnOptions.map((option) => {
              const active = visibleColumnKeys.includes(option.key);
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setVisibleColumnKeys((current) => active
                    ? (current.length > 1 ? current.filter((key) => key !== option.key) : current)
                    : [...current, option.key])}
                  className={cn(
                    'flex min-h-11 items-center justify-between rounded-xl border px-3 text-left text-xs font-bold transition-colors',
                    active ? 'border-primary bg-primary/10 text-foreground' : 'border-border/60 bg-muted/10 text-muted-foreground hover:border-primary/50',
                  )}
                >
                  <span>{option.label}</span>
                  {active && <Check className="size-4 text-primary" />}
                </button>
              );
            })}
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setVisibleColumnKeys(columnOptions.map((option) => option.key))}>Mostrar todas</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pendingCancelId !== null}
        onOpenChange={(open) => { if (!open && !cancelLoading) { setPendingCancelId(null); setCancelReason(''); setCancelReasonAttempted(false); } }}
        title="¿Cancelar orden de venta?"
        description="La orden quedará cancelada y ya no podrá continuar al proceso de facturación."
        confirmLabel="Cancelar orden"
        variant="destructive"
        loading={cancelLoading}
        children={<RequiredReasonField id="sales-order-cancel-reason" label="Motivo de cancelación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} />}
        onConfirm={async () => {
          if (!canPerform('SALES_ORDERS', 'cancel')) return;
          if (!pendingCancelId) return;
          if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
          const cancelToastId = toast.loading('Cancelando orden de venta...');
          try {
            setCancelLoading(true);
            await salesOrdersService.cancel(pendingCancelId, cancelReason.trim());
            toast.success('Orden cancelada', { id: cancelToastId });
            clearSalesEditorDraft(salesDraftStorageKey);
            localDocRef.current = null;
            if (editingId === pendingCancelId) setEditingId(null);
            await onRefresh();
          } catch (error: any) {
            const message = error?.response?.data?.message || error?.message || 'Error al cancelar la orden';
            toast.error(Array.isArray(message) ? message.join(', ') : message, { id: cancelToastId });
          } finally {
            setCancelLoading(false);
            setPendingCancelId(null);
          }
        }}
      />

    </div>
  );
}
