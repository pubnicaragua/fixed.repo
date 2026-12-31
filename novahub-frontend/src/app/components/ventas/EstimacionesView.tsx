import { matchesDocumentNumber } from './purchaseLinks';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Table } from "@/app/components/ui/table";
import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import {
  FileSpreadsheet, Plus, TrendingUp, Clock, CheckCircle2, ArrowRightCircle, Eye, Trash2, Ban, ChevronLeft, Upload, Image as ImageIcon, Loader2, X, FileText, Inbox, Save
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { SalesActionTooltip, SalesActionTooltips } from './SalesActionTooltip';
import { Input, QuantityInput } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { ViewLayoutSelect, type ViewLayoutMode } from '../ui/ViewLayoutSelect';
import { useLocalStorageState } from '../../hooks/useLocalStorageState';
import { customersService, estimatesService, type EstimateKpiSummary } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { cn } from '../ui/utils';
import type { Estimate, EstimateItem, EstimateImage, Customer, Product, SalesPaginationControls, EstimateImagesPayload, EstimateCustomField } from '../../types';
import { normalizeEstimateImages, isEstimateCustomFieldExpired } from '../../types';
import { EstimateImageGallery } from './EstimateImageGallery';
import { Badge } from '../ui/badge';
import { Combobox } from '../ui/Combobox';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { convertSalesDocumentAmounts } from '../../utils/documentCurrency';
import { getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { generateEstimatePDF, previewSalesTransactionPDF } from '../../utils/pdfGenerator';
import { buildSalesPdfFileName } from '../../utils/exportFileNames';
import { beginPdfBrowserPreview, closePdfBrowserPreview, showPdfInBrowserPreview } from '../../utils/pdfBrowserPreview';
import { storageService } from '../../services/storage.service';
import { publicAccessService, publicLinkUrl } from '../../services/public-access.service';
import { PriceMissingBadge, SalesLinePriceListSelect } from './SalesLinePriceListSelect';
import { getCatalogUnitPrice, formatSalesAmount, getMissingSalesPriceMessage, hasSalesProductPriceListConflict, hasSalesProductPriceListConflicts } from '../../utils/salesPriceList';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';
import { SalesListToolbar } from './SalesListToolbar';
import { SalesViewTutorial } from './SalesViewTutorial';
import { SalesKpiCard } from './SalesKpiCard';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { fetchAllReportPages } from '../../hooks/useTenantQuery';
import { buildCustomerWhatsAppUrl, resolveCustomerPhone, WhatsAppActionButton } from './WhatsAppActionButton';
import { PurchaseAlertsButton, type PurchaseAlertDetail } from '../compras/PurchaseAlertsButton';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { formatCivilDateTime, formatDateEs, resolveDocumentDateAtSave } from '../../utils/dateFormat';
import { SALES_WORKFLOW_STATUS_COLORS } from '../../utils/salesStatus';
import { SalesDocumentDetailSheet, getSalesLineIdentifiers, type SalesDocumentPanelData } from './SalesDocumentDetailSheet';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import type { PdfDownloadExtraOptions } from '../ui/PdfDownloadButton';
import { EstimacionesKanban } from './EstimacionesKanban';
import { getLegacySalesExtraCostFields, getSalesExtraChargesAmount, getSalesExtraChargesPayload, normalizeSalesExtraCharges, type SalesExtraChargeLine } from '../../utils/salesCharges';
import { equivalentInOtherCurrency, summarizeAmountsByCurrency } from '../../utils/currency';
import { SalesWarehouseSelect, getDefaultSalesWarehouseId } from './SalesWarehouseSelect';
import { SalesWarehouseStockHint } from './SalesWarehouseStockHint';
import { getSingleSalesVariant } from '../../utils/sales-stock';
import { SalesVariantSelect } from './SalesVariantSelect';
import { SalesProductPicker, type SalesCatalogItem } from './SalesProductPicker';
import { UnifiedItemPicker, type UnifiedPickSelection } from './UnifiedItemPicker';
import { useSalesPricingDefaults, useUnifiedSalesForm } from '../../hooks/useUnifiedSalesForm';
import { SalesCustomerActionButton } from './SalesCustomerActionButton';
import { clearSalesEditorDraft, getSalesEditorDraftKey, readSalesEditorDraft, writeSalesEditorDraft } from '../../services/sales-draft-storage';
import { useLoggedInSellerId } from '../../hooks/useLoggedInSellerId';
import { TripCostBlock } from '../flota/TripCostBlock';
import { initialDocumentExchangeRate } from '../../utils/currency';
import { roundDecimal } from '../../utils/currency';
import { cajaService } from '../../services/caja.service';
import { useSingleFlight } from '../../hooks/useSingleFlight';

interface EstimacionesViewProps {
  data: Estimate[];
  summaryData?: EstimateKpiSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onConvertedToOrder?: (orderId: string) => void;
  onConvertedToInvoice?: (invoiceId: string) => void;
  customers?: Customer[];
  products?: Product[];
  productsLoading?: boolean;
  productsError?: boolean;
  warehouses?: any[];
  pagination?: SalesPaginationControls;
  onSearchChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  selectedBranchId?: string;
  onDateRangeChange?: (dateFrom: string, dateTo: string) => void;
  salesAlert?: PurchaseAlertDetail;
}

const statusOptions = [
  { label: 'Borrador',  value: 'DRAFT',     color: SALES_WORKFLOW_STATUS_COLORS.DRAFT },
  { label: 'Aprobada', value: 'APPROVED',  color: SALES_WORKFLOW_STATUS_COLORS.APPROVED },
  { label: 'Cancelada',value: 'CANCELLED', color: SALES_WORKFLOW_STATUS_COLORS.CANCELLED },
];
type EstimateWorkflowStatus = 'DRAFT' | 'APPROVED' | 'CANCELLED';
const normalizeEstimateStatus = (status: unknown) => ['IN_PROCESS', 'SENT'].includes(String(status || '').toUpperCase()) ? 'DRAFT' : String(status || '').toUpperCase();
const getEstimateWorkflowIssues = (estimate: Estimate | null | undefined): string[] => {
  if (!estimate) return ['Información general'];
  const issues: string[] = [];
  if (!estimate.customerId && !String((estimate as any).customCustomerName || '').trim()) issues.push('Cliente');
  if (!estimate.date || Number.isNaN(new Date(estimate.date).getTime())) issues.push('Fecha');
  if (!estimate.expiryDate || Number.isNaN(new Date(estimate.expiryDate).getTime())) issues.push('Válida hasta');
  const items = Array.isArray(estimate.items) ? estimate.items : [];
  if (!items.length) issues.push('al menos un producto o servicio');
  items.forEach((item: any, index) => {
    const label = `Ítem ${index + 1}`;
    if (!item.productId && !String(item.description || '').trim()) issues.push(`${label}: producto o servicio`);
    if (!Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0) issues.push(`${label}: cantidad mayor que cero`);
    if (!Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0) issues.push(`${label}: precio válido`);
  });
  return issues;
};
const isLocalEstimate = (id: string | number | undefined | null) => String(id || '').startsWith('local-');
const actionButtonClass = 'text-muted-foreground hover:bg-muted/40 hover:text-muted-foreground transition-colors';
const actionIconClass = 'size-4 text-muted-foreground';

const newPickedLineId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export function EstimacionesView({ data, summaryData, summaryLoading, summaryError, loading: _loading, onRefresh, onConvertedToOrder, onConvertedToInvoice, customers = [], products = [], productsLoading = false, productsError = false, warehouses = [], pagination, onSearchChange, dateFrom = '', dateTo = '', onDateRangeChange, selectedBranchId = '', salesAlert }: EstimacionesViewProps) {
  const guard = useSingleFlight();
  const destinationPricingEnabled = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');
  const { user, canPerform } = useAuth();
  const loggedInSellerId = useLoggedInSellerId();
  const { themeConfig } = useTheme();
  const { exchangeRate: globalRate, displayCurrency, baseCurrency, displayMode, formatConvertedAmount, formatExplicitAmount, toBaseAmount } = useCurrency();
  const salesDraftStorageKey = getSalesEditorDraftKey('estimate', user?.tenantId, user?.id);
  const [searchTerm, setSearchTerm] = useState('');
  const [layoutMode, setLayoutMode] = useState<ViewLayoutMode>('table');
  const [kanbanMode, setKanbanMode] = useState<boolean>(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | EstimateWorkflowStatus>('ALL');
  const [pendingCancelId, setPendingCancelId] = useState<string | null>(null);
  const [cancelLoading, setCancelLoading] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonAttempted, setCancelReasonAttempted] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [localDoc, setLocalDoc] = useState<Estimate | null>(null);
  const [salesProductPickerItemId, setSalesProductPickerItemId] = useState<string | null>(null);
  const [detailEstimate, setDetailEstimate] = useState<Estimate | null>(null);

  // Mantiene el panel de detalle sincronizado con la lista: si el documento cambia de estado, se actualiza sin cerrar el panel.

  useEffect(() => {

    if (!Array.isArray(data)) return;

    setDetailEstimate((current) => {

      if (!current) return current;

      const fresh = (data as any[]).find((row) => row?.id === (current as any).id);

      return fresh && fresh !== current ? ({ ...current, ...fresh } as typeof current) : current;

    });

  }, [data]);
  const [convertingId, setConvertingId] = useState<string | null>(null);
  const [issuingId, setIssuingId] = useState<string | null>(null);
  const issueEstimate = guard('issueEstimate', async (estimate: Estimate) => {
    if (issuingId) return;
    setIssuingId(estimate.id);
    try {
      const issued = await estimatesService.issue(estimate.id);
      setDetailEstimate(issued);
      toast.success(`Cotización ${issued.number || ''} emitida`);
      await onRefresh();
    } catch (error) {
      toast.apiFailure(error, 'No se pudo emitir la cotización.');
    } finally {
      setIssuingId(null);
    }
  });
  const [highlightedAlertId, setHighlightedAlertId] = useState<string | null>(null);
  const customerDetailsCacheRef = useRef(new Map<string, Customer>());
  const [localRates, setLocalRates] = useState({ dRate: 0, tRate: 0, irRate: 0, irTaxId: '' });
  const [pricingMode, setPricingMode] = useState<'global' | 'individual'>('global');
  const unifiedDesign = useUnifiedSalesForm();
  const pricingDefaults = useSalesPricingDefaults();
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  // Documento con «Aplicar descuento» marcado, aunque el porcentaje siga en cero.
  const [discountDocId, setDiscountDocId] = useState<string | null>(null);
  const localDraftRef = useRef<Estimate | null>(null);
  const savingEstimateRef = useRef(false);
  const localDocRef = useRef<Estimate | null>(null);
  const hydratedDraftKeyRef = useRef<string | null>(null);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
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

  const handleUploadImages = async (files: FileList | File[]) => {
    if (!localDoc || !files || files.length === 0) return;
    const fileArray = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (fileArray.length === 0) {
      toast.error('Selecciona archivos de imagen válidos (PNG, JPG, WEBP, etc.)');
      return;
    }
    setUploadingImage(true);
    const uploadToastId = toast.loading(`Subiendo ${fileArray.length} imagen${fileArray.length > 1 ? 'es' : ''}...`);
    try {
      const current = normalizeEstimateImages(localDoc.images);
      const uploadedList: EstimateImage[] = [];
      for (const file of fileArray) {
        const uploaded = await storageService.uploadFile('documents', file, { folder: 'cotizaciones' });
        uploadedList.push({
          id: crypto.randomUUID ? crypto.randomUUID() : `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          url: uploaded.url,
          name: file.name,
          title: '',
          description: '',
          caption: '',
          showFileName: current.showFileName,
          byteSize: file.size,
          createdAt: new Date().toISOString(),
        });
      }
      const nextPayload: EstimateImagesPayload = {
        items: [...current.items, ...uploadedList],
        columns: current.columns,
        size: current.size,
        showFileName: current.showFileName,
      };
      const nextDoc = { ...localDoc, images: nextPayload };
      commitLocalDoc(nextDoc);
      void handleUpdate(localDoc.id, { images: nextPayload } as any);
      toast.success(`${fileArray.length} imagen${fileArray.length > 1 ? 'es añadidas' : ' añadida'} con éxito`, { id: uploadToastId });
    } catch (error: any) {
      toast.error(error?.message || 'Error al subir las imágenes', { id: uploadToastId });
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleChangeImagesPayload = (nextPayload: EstimateImagesPayload) => {
    const currentDoc = localDocRef.current || localDoc;
    if (!currentDoc) return;
    const nextDoc = { ...currentDoc, images: nextPayload };
    commitLocalDoc(nextDoc);
  };

  const handlePersistImages = (customPayload?: unknown) => {
    const currentDoc = localDocRef.current || localDoc;
    if (!currentDoc) return;
    const isPayload = customPayload && typeof customPayload === 'object' && 'items' in customPayload;
    const targetPayload = isPayload ? (customPayload as EstimateImagesPayload) : currentDoc.images;
    void handleUpdate(currentDoc.id, { images: targetPayload } as any);
  };

  const [customFieldTitle, setCustomFieldTitle] = useState('');
  const [customFieldDescription, setCustomFieldDescription] = useState('');

  const getEstimateCustomFields = (doc: Estimate | null): EstimateCustomField[] => {
    if (!doc) return [];
    if (Array.isArray(doc.customFields)) {
      return doc.customFields.filter((f) => !isEstimateCustomFieldExpired(f));
    }
    const normalized = normalizeEstimateImages(doc.images);
    return (normalized.customFields || []).filter((f) => !isEstimateCustomFieldExpired(f));
  };

  const updateCustomFields = (nextFields: EstimateCustomField[]) => {
    const currentDoc = localDocRef.current || localDoc;
    if (!currentDoc) return;
    const currentImagesPayload = normalizeEstimateImages(currentDoc.images);
    const nextImagesPayload: EstimateImagesPayload = {
      ...currentImagesPayload,
      customFields: nextFields,
    };
    const nextDoc: Estimate = {
      ...currentDoc,
      customFields: nextFields,
      images: nextImagesPayload,
    };
    commitLocalDoc(nextDoc);
    void handleUpdate(currentDoc.id, {
      images: nextImagesPayload,
    } as any);
  };

  const handleAddCustomField = () => {
    if (!customFieldTitle.trim() || !customFieldDescription.trim()) {
      toast.error('Ingresa un título y una descripción para el campo adicional');
      return;
    }
    const currentFields = getEstimateCustomFields(localDocRef.current || localDoc);
    const updated = [
      ...currentFields,
      {
        id: crypto.randomUUID ? crypto.randomUUID() : `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: customFieldTitle.trim(),
        description: customFieldDescription.trim(),
        createdAt: new Date().toISOString(),
      },
    ];
    updateCustomFields(updated);
    setCustomFieldTitle('');
    setCustomFieldDescription('');
    toast.success('Campo adicional agregado');
  };

  const handleRemoveCustomField = (indexToRemove: number) => {
    const currentFields = getEstimateCustomFields(localDocRef.current || localDoc);
    const updated = currentFields.filter((_, idx) => idx !== indexToRemove);
    updateCustomFields(updated);
  };

  const commitLocalDoc = (nextDoc: Estimate | null) => {
    localDocRef.current = nextDoc;
    if (nextDoc && isLocalEstimate(nextDoc.id)) localDraftRef.current = nextDoc;
    setLocalDoc(nextDoc);
  };

  useEffect(() => {
    localDocRef.current = localDoc;
  }, [localDoc]);

  useEffect(() => {
    if (!salesDraftStorageKey || hydratedDraftKeyRef.current === salesDraftStorageKey) return;
    hydratedDraftKeyRef.current = salesDraftStorageKey;
    const stored = readSalesEditorDraft<Estimate>(salesDraftStorageKey);
    const timer = window.setTimeout(() => {
      if (stored) {
        if (stored.document) commitLocalDoc(stored.document);
        if (stored.editingId) setEditingId(stored.editingId);
        const rates = stored.metadata?.localRates;
        if (rates && typeof rates === 'object') setLocalRates(rates as { dRate: number; tRate: number; irRate: number; irTaxId: string });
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
  const productCatalog = products.filter((p) => p.itemType !== 'SERVICE');
  const serviceCatalog = products.filter((p) => p.itemType === 'SERVICE');
  const resolveItemType = (item: any) => item.itemType || (products.find((p) => p.id === item.productId)?.itemType === 'SERVICE' ? 'SERVICE' : 'PRODUCT');
  const getProductForItem = (item: Pick<EstimateItem, 'productId'> | null | undefined) => products.find((product) => product.id === item?.productId);
  const getActiveVariantCount = (item: Pick<EstimateItem, 'productId'> | null | undefined) => (getProductForItem(item)?.variants || [])
    .filter((variant) => (variant as { isActive?: boolean }).isActive !== false)
    .length;
  const showVariantColumn = (localDoc?.items || []).some((item: EstimateItem) => (
    Boolean(item.productId)
      && String(resolveItemType(item)).toUpperCase() !== 'SERVICE'
      && getActiveVariantCount(item) > 1
  ));
  const showPriceListColumn = (localDoc?.items || []).some((item: EstimateItem) => (
    Boolean(item.productId)
  ));
  const quoteLineProductLayoutClass = showVariantColumn
    ? showPriceListColumn ? 'sales-quote-line-product-layout--variant-and-price' : 'sales-quote-line-product-layout--variant-only'
    : showPriceListColumn ? 'sales-quote-line-product-layout--price-only' : 'sales-quote-line-product-layout--product-only';

  const handleConvertToOrder = guard('handleConvertToOrder', async (estimate: Estimate) => {
    if (!canPerform('SALES_QUOTES', 'convert')) {
      toast.error('No tienes permiso para convertir cotizaciones en órdenes');
      return;
    }
    if (convertingId) return;
    const editedEstimate = (editingId === estimate.id || isLocalEstimate(estimate.id)) ? localDocRef.current || localDoc : estimate;
    if (!editedEstimate || !['DRAFT'].includes(normalizeEstimateStatus(editedEstimate.status))) {
      toast.info('Solo se puede aprobar una cotización en borrador');
      return;
    }
    if (!editedEstimate.items?.length) {
      toast.error('La cotización debe contener al menos un producto o servicio');
      return;
    }
    const priceMessage = getMissingSalesPriceMessage(editedEstimate.items);
    if (priceMessage) {
      toast.error(priceMessage);
      return;
    }
    const workflowIssues = getEstimateWorkflowIssues(editedEstimate);
    if (workflowIssues.length) {
      toast.error(`No se puede aprobar la cotización. Faltan o están incompletos: ${workflowIssues.join('; ')}.`);
      return;
    }
    setConvertingId(estimate.id);
    const conversionToastId = toast.loading('Aprobando cotización y generando orden de venta...');
    try {
      let sourceEstimateId = String(estimate.id);
      if (isLocalEstimate(sourceEstimateId)) {
        const created = await estimatesService.create({ ...buildEstimateStatusPayload('DRAFT'), number: undefined } as any, globalThis.crypto?.randomUUID?.());
        sourceEstimateId = String(created.id);
      } else if (editingId === estimate.id) {
        await estimatesService.update(sourceEstimateId, buildEstimateStatusPayload('DRAFT'));
      }
      const order = await estimatesService.convertToOrder(sourceEstimateId, {
        sellerEmployeeId: loggedInSellerId || null,
      });
      toast.success('Cotización aprobada y enviada a Orden de Venta', { id: conversionToastId });
      onConvertedToOrder?.(order.id);
      await onRefresh();
      clearSalesEditorDraft(salesDraftStorageKey);
      localDraftRef.current = null;
      localDocRef.current = null;
      setEditingId(null);
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo enviar la cotización', { id: conversionToastId });
    } finally {
      setConvertingId(null);
    }
  });

  const handleConvertEstimateDirect = guard('handleConvertEstimateDirect', async (estimate: Estimate, toCash = false) => {
    if (!canPerform('SALES_QUOTES', 'convert')) return void toast.error('No tienes permiso para convertir cotizaciones.');
    if (toCash && !hasOpenCash) return void toast.error('Abre una caja en esta sucursal antes de enviar la cotización a Caja.');
    if (convertingId) return;
    const source = (editingId === estimate.id || isLocalEstimate(estimate.id)) ? localDocRef.current || localDoc : estimate;
    if (!source || !['DRAFT', 'APPROVED'].includes(normalizeEstimateStatus(source.status))) return void toast.info('Solo se pueden enviar cotizaciones en borrador o aprobadas.');
    if (!source.items?.length) return void toast.error('La cotización debe contener al menos un producto o servicio.');
    const priceMessage = getMissingSalesPriceMessage(source.items);
    if (priceMessage) return void toast.error(priceMessage);
    const workflowIssues = getEstimateWorkflowIssues(source);
    if (workflowIssues.length) return void toast.error(`No se puede enviar la cotización. Faltan o están incompletos: ${workflowIssues.join('; ')}.`);

    setConvertingId(String(estimate.id));
    const toastId = toast.loading(toCash ? 'Aprobando cotización y enviándola a Caja...' : 'Aprobando cotización y generando factura...');
    try {
      let sourceEstimateId = String(estimate.id);
      if (isLocalEstimate(sourceEstimateId)) {
        const created = await estimatesService.create({ ...buildEstimateStatusPayload('DRAFT'), number: undefined } as any, globalThis.crypto?.randomUUID?.());
        sourceEstimateId = String(created.id);
      } else if (editingId === estimate.id) {
        await estimatesService.update(sourceEstimateId, buildEstimateStatusPayload('DRAFT'));
      }
      const payload = { sellerEmployeeId: loggedInSellerId || null };
      let createdInvoiceId: string | null = null;
      if (toCash) {
        await estimatesService.convertToCash(sourceEstimateId, payload, globalThis.crypto?.randomUUID?.());
      } else {
        const converted = await estimatesService.convertToInvoice(sourceEstimateId, payload, globalThis.crypto?.randomUUID?.());
        createdInvoiceId = String(converted?.invoice?.id || converted?.id || '') || null;
      }
      toast.success(toCash ? 'Cotización enviada directamente a Caja' : 'Cotización enviada directamente a Facturas', { id: toastId });
      await onRefresh();
      clearSalesEditorDraft(salesDraftStorageKey);
      localDraftRef.current = null;
      localDocRef.current = null;
      setEditingId(null);
      setDetailEstimate(null);
      if (!toCash && createdInvoiceId) onConvertedToInvoice?.(createdInvoiceId);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo convertir la cotización', { id: toastId });
    } finally {
      setConvertingId(null);
    }
  });

  const filtered = data.filter(e => {
    const matchesStatus = statusFilter === 'ALL' || normalizeEstimateStatus(e.status) === statusFilter;
    const search = searchTerm.toLowerCase();
    return matchesStatus && (matchesDocumentNumber(e.number, search) || (e.customer?.name || '').toLowerCase().includes(search));
  });

  const colFilters = useColumnFilters();
  const filterGetters = {
    customerId: (row: Estimate) => row.customer?.name || 'Varios',
    date: (row: Estimate) => (row.date ? new Date(row.date).getTime() : null),
    status: (row: Estimate) => normalizeEstimateStatus(row.status),
  };
  const filteredData = colFilters.applyTo(filtered, filterGetters);
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['sales', 'estimates-kpi-filtered-rows', user?.tenantId, searchTerm, dateFrom, dateTo, selectedBranchId],
    queryFn: ({ signal }) => fetchAllReportPages<Estimate>(
      (filters) => estimatesService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo, branchId: selectedBranchId || undefined },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  const summarySearchRows = (fallbackSummaryRows || []).filter((estimate) => {
    const search = searchTerm.toLowerCase();
    return matchesDocumentNumber(estimate.number, search) || (estimate.customer?.name || '').toLowerCase().includes(search);
  });
  const summaryRowsWithoutStatusFilter = colFilters.applyTo(summarySearchRows, filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((estimate) => statusFilter === 'ALL' || normalizeEstimateStatus(estimate.status) === statusFilter), filterGetters);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const summaryGroups = summaryData?.groups || [];
  const selectedSummaryGroups = hasColumnValueFilters ? [] : summaryGroups.filter((group) => statusFilter === 'ALL' || group.status === statusFilter);
  const distinctCustomers = [...new Map(filtered.map((e) => [e.customer?.name || 'Varios', e.customer?.name || 'Varios'])).entries()]
    .map(([, label]) => ({ value: label, label, count: filtered.filter((e) => (e.customer?.name || 'Varios') === label).length }));
  const statusOptionsForFilter = statusOptions.map((option) => ({ value: option.value, label: option.label, count: filtered.filter((e) => normalizeEstimateStatus(e.status) === option.value).length }));

  const handleUpdate = async (id: string | number, updates: Partial<Estimate>) => {
    try {
      if (isLocalEstimate(id)) {
        const baseDoc = localDraftRef.current?.id === String(id)
          ? localDraftRef.current
          : localDocRef.current?.id === String(id)
            ? localDocRef.current
            : localDoc;
        if (!baseDoc) return;
        const nextDoc = { ...baseDoc, ...updates, items: updates.items ?? baseDoc.items } as Estimate;
        localDraftRef.current = nextDoc;
        commitLocalDoc(nextDoc);
        return;
      }
      await estimatesService.update(id.toString(), updates);
      await onRefresh();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar');
      throw e;
    }
  };

  const buildEstimateStatusPayload = (_status: 'DRAFT' = 'DRAFT') => {
    const docToUse = localDocRef.current || localDoc;
    return {
      number: docToUse?.number,
      customerId: docToUse?.customerId || null,
      date: resolveDocumentDateAtSave(
        docToUse?.date,
        (docToUse as any)?._draftStartedAt,
        isLocalEstimate(docToUse?.id),
      ),
      expiryDate: docToUse?.expiryDate,
      subtotal: docToUse?.subtotal,
      taxAmount: docToUse?.taxAmount,
      discountAmount: docToUse?.discountAmount,
      irRate: 0,
      irTaxId: null,
      irAmount: 0,
      priceListId: docToUse?.priceListId || null,
      total: docToUse?.total,
      extraCostDescription: docToUse?.extraCostDescription || null,
      extraCostAmount: docToUse?.extraCostAmount || 0,
      extraCharges: getSalesExtraChargesPayload(docToUse),
      deliveryDescription: docToUse?.deliveryDescription || null,
      deliveryAmount: docToUse?.deliveryAmount || 0,
      currency: docToUse?.currency,
      exchangeRate: docToUse?.exchangeRate,
      baseTotal: (docToUse as any)?.baseTotal,
      warehouseId: docToUse?.warehouseId || null,
      notes: docToUse?.notes,
      images: docToUse?.images || [],
      items: (docToUse?.items || []).map((item: any) => ({
        ...item,
        productCode: item.productCode || item.code || products.find((product) => product.id === item.productId)?.code,
      })),
      pricingMode,
      status,
    } as Partial<Estimate>;
  };

  const handleSaveEstimate = guard('handleSaveEstimate', async (_status: 'DRAFT' = 'DRAFT') => {
    if (!localDoc) return;
    if (savingEstimateRef.current) return;
    const saveToastId = toast.loading('Guardando cotización como borrador...');
    savingEstimateRef.current = true;
    try {
      if (isLocalEstimate(localDoc.id)) {
        const created = await estimatesService.create({ ...buildEstimateStatusPayload('DRAFT'), number: undefined } as any);
        localDraftRef.current = created;
        commitLocalDoc(created);
        await onRefresh();
      } else {
        await handleUpdate(localDoc.id, buildEstimateStatusPayload('DRAFT'));
      }
      clearSalesEditorDraft(salesDraftStorageKey);
      localDraftRef.current = null;
      localDocRef.current = null;
      setEditingId(null);
      toast.success('Cotización guardada como borrador', { id: saveToastId });
    } catch (e: any) {
      toast.error(e?.response?.data?.message || e?.message || 'No se pudo guardar la cotización', { id: saveToastId });
    } finally {
      savingEstimateRef.current = false;
    }
  });

  const getCustomerPhone = (estimate: Estimate | null = localDoc): string | null => {
    if (!estimate) return null;
    return resolveCustomerPhone(estimate.customerId, estimate.customer, customers, estimate.customCustomerPhone);
  };

  const resolveEstimateCustomer = async (estimate: Estimate): Promise<Customer | undefined> => {
    const snapshot = customers.find((customer) => customer.id === estimate.customerId) || estimate.customer;
    const cached = estimate.customerId ? customerDetailsCacheRef.current.get(estimate.customerId) : undefined;
    const base = { ...(estimate.customer || {}), ...(snapshot || {}), ...(cached || {}) };
    if (base.phone || base.contactPhone) return base as Customer;
    if (!estimate.customerId) return base as Customer;
    try {
      const detail = await customersService.getById(estimate.customerId);
      if (detail?.id) {
        customerDetailsCacheRef.current.set(estimate.customerId, detail as Customer);
        return { ...(base || {}), ...detail } as Customer;
      }
    } catch (error) {
      console.warn('No se pudo cargar el detalle completo del cliente para la cotización:', error);
    }
    return base as Customer;
  };

  const handleWhatsApp = async (estimateOverride?: Estimate) => {
    const baseEstimate = estimateOverride || localDoc;
    if (!baseEstimate) return;
    const pdfPreview = beginPdfBrowserPreview('Cotización para WhatsApp');
    let previewOpened = false;
    const currentCustomer = await resolveEstimateCustomer(baseEstimate);
    const estimate = currentCustomer ? { ...baseEstimate, customer: currentCustomer } : baseEstimate;
    const phone = getCustomerPhone(estimate);
    if (!phone) {
      closePdfBrowserPreview(pdfPreview);
      toast.error('El cliente no tiene un número asociado para enviar la cotización por WhatsApp');
      return;
    }

    let secureDocumentUrl: string | null = null;
    let securePortalUrl: string | null = null;
    let publicPdfUrl: string | null = null;

    const preparingToastId = estimate ? toast.loading('Generando PDF y preparando enlaces seguros...') : undefined;
    if (estimate) {
      try {
        if (estimate.customerId) {
          const [documentLink, portalLink] = await Promise.all([
            publicAccessService.createDocumentLink({ customerId: estimate.customerId, documentType: 'estimate', documentId: estimate.id, allowPrint: true, allowDownload: true, allowRelated: true }),
            publicAccessService.createPortalLink({ customerId: estimate.customerId }),
          ]);
          secureDocumentUrl = publicLinkUrl(documentLink.path);
          securePortalUrl = publicLinkUrl(portalLink.path);
        }
        if (secureDocumentUrl) closePdfBrowserPreview(pdfPreview);
        if (!secureDocumentUrl) {
          const activeCustomFields = getEstimateCustomFields(estimate);
          const { blob } = await generateEstimatePDF({
            estimate: { ...estimate, customer: currentCustomer, customFields: activeCustomFields },
            tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Empresa',
            tenantLogo: themeConfig?.logo,
            formatAmount: formatConvertedAmount,
            save: false,
          });
          showPdfInBrowserPreview(blob, buildSalesPdfFileName('estimate', estimate.number), pdfPreview);
          previewOpened = true;
          // Compatibilidad: solo usa el enlace legado si el servicio seguro no está disponible.
          const fileName = buildSalesPdfFileName('estimate', estimate.number);
          const pdfFile = new File([blob], fileName, { type: 'application/pdf' });
          const uploaded = await storageService.uploadFile('documents', pdfFile, { folder: 'cotizaciones' });
          if (uploaded?.url) publicPdfUrl = uploaded.url;
        }
      } catch (err) {
        if (!previewOpened) closePdfBrowserPreview(pdfPreview);
        console.warn('No se pudo generar enlace en la nube, usando modo estándar:', err);
      }
    }

    const customerName = estimate?.customer?.name || customers.find((c) => c.id === estimate?.customerId)?.name || '';
    const totalFormatted = `${estimate?.currency === 'USD' ? '$' : 'C$'}${formatSalesAmount(estimate?.total)}`;

    let message = `Hola ${customerName}, te compartimos la cotización ${estimate?.number || ''} por un total de ${totalFormatted}.`;
    if (secureDocumentUrl) {
      message += `\n\nPodés consultar la cotización de forma segura aquí:\n${secureDocumentUrl}`;
      if (securePortalUrl) message += `\n\nTambién podés consultar tu historial y saldo en el portal del cliente:\n${securePortalUrl}`;
    } else if (publicPdfUrl) {
      message += `\n\nPodés ver o descargar el documento PDF directamente desde este enlace:\n${publicPdfUrl}`;
    } else {
      message += ` Adjunto encontrarás el documento PDF con todos los detalles.`;
    }

    const whatsappUrl = buildCustomerWhatsAppUrl(phone, message);
    if (!whatsappUrl) { toast.error('El cliente no tiene un teléfono E.164 válido para WhatsApp.'); return; }
    window.open(whatsappUrl, '_blank');

    if (publicPdfUrl) {
      toast.success('¡Enlace público del PDF generado e incluido en el mensaje de WhatsApp!', preparingToastId ? { id: preparingToastId } : undefined);
    } else {
      toast.success('Previsualización abierta. Descarga el PDF desde el visor y adjúntalo en WhatsApp.', { ...(preparingToastId ? { id: preparingToastId } : {}) });
    }
  };

  const handleExportPDF = async (estimate: Estimate, format: PdfDownloadFormat = 'configured', options?: PdfDownloadExtraOptions) => {
    const previewToastId = toast.loading('Preparando la previsualización de la cotización...');
    try {
      const activeCustomFields = getEstimateCustomFields(estimate);
      const estimateWithFields = {
        ...estimate,
        customFields: activeCustomFields,
      };
      await previewSalesTransactionPDF({
        document: resolveEstimateCustomer(estimateWithFields).then((currentCustomer) => ({ ...estimateWithFields, customer: currentCustomer })),
        tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Empresa',
        tenantLogo: themeConfig?.logo,
        formatAmount: formatConvertedAmount as any,
        documentType: 'estimate',
        format,
        withImages: options?.withImages ?? true,
      });
      toast.success('Previsualización abierta. Descargá el PDF desde el visor del navegador.', { id: previewToastId });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo abrir la previsualización', { id: previewToastId });
    }
  };

  const buildEstimatePanel = (estimate: Estimate): SalesDocumentPanelData => ({
    id: estimate.id,
    number: estimate.number || `Sin número · ${estimate.id.slice(0, 8)}`,
    title: 'Cotización',
    customerName: estimate.customer?.name || customers.find((customer) => customer.id === estimate.customerId)?.name || 'Varios',
    status: normalizeEstimateStatus(estimate.status),
    totalLabel: formatConvertedAmount(Number(estimate.total || 0), estimate.currency, estimate.exchangeRate),
    sourceCurrency: estimate.currency,
    sourceExchangeRate: estimate.exchangeRate,
    summaryDetails: [
      { label: 'Moneda', value: estimate.currency || 'NIO' },
      { label: 'Líneas', value: String(estimate.items?.length || 0) },
      ...normalizeSalesExtraCharges(estimate)
        .filter((charge) => charge.amount > 0)
        .map((charge, index) => ({ label: charge.description || `Coste extra ${index + 1}`, value: formatConvertedAmount(charge.amount, estimate.currency, estimate.exchangeRate) })),
      ...(Number(estimate.deliveryAmount || 0) > 0 ? [{ label: estimate.deliveryDescription || 'Delivery', value: formatConvertedAmount(Number(estimate.deliveryAmount), estimate.currency, estimate.exchangeRate) }] : []),
    ],
    metadata: [
      { label: 'Fecha de emisión', value: formatCivilDateTime(estimate.date, estimate.createdAt) },
      { label: 'Vigencia', value: formatDateEs(estimate.expiryDate) },
    ],
    lines: (estimate.items || []).map((item) => ({
      id: item.id,
      description: item.description,
      ...getSalesLineIdentifiers(item, products),
      secondaryLabel: item.commercialNoteSnapshot ? `Nota: ${item.commercialNoteSnapshot}` : undefined,
      quantity: Number(item.quantity || 0),
      unitPriceLabel: formatConvertedAmount(Number(item.unitPrice || 0), estimate.currency, estimate.exchangeRate),
      totalLabel: formatConvertedAmount(Number(item.total || 0), estimate.currency, estimate.exchangeRate),
    })),
    notes: estimate.notes,
    images: estimate.images || [],
  });

  /** Marcas recordadas del diseño unificado: solo se usan en documentos nuevos. */
  const getDefaultGlobalRates = () => ({
    dRate: pricingDefaults.applyDiscount ? pricingDefaults.discountPercent : 0,
    tRate: pricingDefaults.applyTax ? 15 : 0,
  });

  const handleAddEstimate = () => {
    const now = new Date().toISOString();
    const draft = {
      id: `local-${Date.now()}`,
      number: '',
      customerId: '',
      date: now,
      _draftStartedAt: now,
      expiryDate: new Date(Date.now() + 30 * 86400000).toISOString(),
      items: [],
      subtotal: 0,
      taxAmount: 0,
      discountAmount: 0,
      irRate: 0,
      irAmount: 0,
      total: 0,
      extraCostDescription: null,
      extraCostAmount: 0,
      extraCharges: [],
      deliveryDescription: null,
      deliveryAmount: 0,
      baseTotal: 0,
      currency: displayCurrency,
      exchangeRate: initialDocumentExchangeRate(displayCurrency, baseCurrency, globalRate),
      warehouseId: getDefaultSalesWarehouseId(warehouses) || null,
      status: 'DRAFT',
    } as Estimate;
    localDraftRef.current = draft;
    commitLocalDoc(draft);
    const individual = unifiedDesign && pricingDefaults.pricingMode === 'individual';
    const rates = unifiedDesign && !individual ? getDefaultGlobalRates() : { dRate: 0, tRate: 0 };
    setLocalRates({ ...rates, irRate: 0, irTaxId: '' });
    setPricingMode(individual ? 'individual' : 'global');
    setDiscountDocId(unifiedDesign && pricingDefaults.applyDiscount ? String(draft.id) : null);
    setEditingId(draft.id);
  };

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
    const nextDoc = { ...localDoc, extraCharges: charges, ...legacyFields } as Estimate;
    const baseTotal = Number(localDoc.total || 0) - additionalChargesTotal(localDoc);
    const total = baseTotal + additionalChargesTotal(nextDoc);
    setLocalDoc({ ...nextDoc, total });
    // Conserva también las líneas vacías mientras se edita un borrador local.
    // El backend normaliza y filtra las líneas sin monto/descripción al guardar;
    // enviar aquí el payload filtrado hacía desaparecer la fila recién creada.
    void handleUpdate(localDoc.id, { extraCharges: charges, ...legacyFields, total } as Partial<Estimate>);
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
    const nextDoc = { ...localDoc, ...updates } as Estimate;
    const baseTotal = Number(localDoc.total || 0) - additionalChargesTotal(localDoc);
    const total = baseTotal + additionalChargesTotal(nextDoc);
    setLocalDoc({ ...nextDoc, total });
    void handleUpdate(localDoc.id, { ...updates, total } as Partial<Estimate>);
  };

  // Keep virtual rates to auto-apply when subtotal changes
  const recalcIndividualTotals = (items: any[]) => {
    const pricedItems = items.map((line: any) => {
      const gross = Number(line.quantity || 0) * Number(line.unitPrice || 0);
      const discount = gross * Number(line.discount || 0) / 100;
      const taxable = gross - discount;
      const tax = resolveItemType(line) === 'SERVICE' ? 0 : taxable * Number(line.taxRate || 0) / 100;
      return { ...line, irRate: 0, irTaxId: null, irAmount: 0, total: taxable + tax };
    });
    const subtotal = pricedItems.reduce((sum: number, line: any) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
    const discountAmount = pricedItems.reduce((sum: number, line: any) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0) * Number(line.discount || 0) / 100, 0);
    const taxAmount = pricedItems.reduce((sum: number, line: any) => {
      const gross = Number(line.quantity || 0) * Number(line.unitPrice || 0);
      return sum + (resolveItemType(line) === 'SERVICE' ? 0 : (gross - gross * Number(line.discount || 0) / 100) * Number(line.taxRate || 0) / 100);
    }, 0);
    return { items: pricedItems, subtotal, discountAmount, taxAmount, irAmount: 0, total: subtotal - discountAmount + taxAmount + additionalChargesTotal() };
  };
  const recalcGlobalTotals = (items: any[], dRate: number, tRate: number, _irRate = 0) => {
    const normalizedItems = items.map((line: any) => ({ ...line, irRate: 0, irTaxId: null, irAmount: 0, total: Number(line.quantity || 0) * Number(line.unitPrice || 0) }));
    const subtotal = normalizedItems.reduce((sum: number, line: any) => sum + Number(line.total || 0), 0);
    const discountAmount = subtotal * Math.max(0, Math.min(100, Number(dRate || 0))) / 100;
    const base = subtotal - discountAmount;
    const taxAmount = calculateGlobalTaxAmount(normalizedItems, dRate, tRate);
    return { items: normalizedItems, subtotal, discountAmount, taxAmount, irAmount: 0, total: base + taxAmount + additionalChargesTotal() };
  };

  /** Asigna un artículo a una línea: lo usan el selector de cada línea y el selector unificado. */
  const assignProductToLine = (newItems: any[], idx: number, selectedProd: any, val: string, pickedVariant?: any): boolean => {
    if (!localDoc) return false;
    const selectedVariant = resolveItemType(newItems[idx]) === 'SERVICE' ? null : pickedVariant || getSingleSalesVariant(selectedProd);
    const effectivePriceListId = newItems[idx].priceListId || (localDoc as any).priceListId || null;
    if (val && !destinationPricingEnabled && hasSalesProductPriceListConflict(newItems, val, effectivePriceListId, idx, (localDoc as any).priceListId || null)) {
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
      newItems[idx].productCode = selectedProd.code;
      newItems[idx].unitPrice = getCatalogUnitPrice(selectedProd, localDoc?.currency, Number(localDoc?.exchangeRate || globalRate || 1));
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
    const nextDoc = { ...localDoc, items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any;
    commitLocalDoc(nextDoc);
    if (!hasSalesProductPriceListConflicts(newItems, localDoc.priceListId)) void handleUpdate(localDoc!.id, {
      items: newItems,
      subtotal: newSubtotal,
      discountAmount: dAmount,
      taxAmount: tAmount,
      total: newTotal,
    } as any);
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
    const next = recalcIndividualTotals(lines);
    commitLocalDoc({ ...localDoc, ...next } as any);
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

  useEffect(() => {
    if (!draftHydrated) return;
    const timer = setTimeout(() => {
      if (editingId) {
        const localSnapshot = localDraftRef.current?.id === editingId
          ? localDraftRef.current
          : localDocRef.current?.id === editingId
            ? localDocRef.current
            : null;
        if (localSnapshot) {
          commitLocalDoc(localSnapshot);
        } else {
          const e = data.find(x => x.id === editingId);
          if (e) {
            const cloned = JSON.parse(JSON.stringify(e)) as Estimate;
            commitLocalDoc(cloned);
            setLocalRates({ ...calculateRates(e), irRate: 0, irTaxId: '' });
            setPricingMode((e.items || []).some((line: any) => Number(line.discount || 0) !== 0 || Number(line.taxRate || 0) !== 0) ? 'individual' : 'global');
          }
        }
      } else {
      clearSalesEditorDraft(salesDraftStorageKey);
      localDraftRef.current = null;
        localDocRef.current = null;
        commitLocalDoc(null);
        setLocalRates({ dRate: 0, tRate: 0, irRate: 0, irTaxId: '' });
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [draftHydrated, editingId, data]);

  const columns: ColumnDef<Estimate>[] = [
    {
      key: 'number',
      header: 'N° Cotización',
      width: '140px',
      render: (val, row) => (
        <span
          className={cn(
            "text-xs font-black font-mono text-primary",
            canPerform('SALES_QUOTES', 'edit') ? "cursor-pointer hover:underline" : "cursor-default"
          )}
          onClick={() => setDetailEstimate(row)}
        >
          {val || `Sin número · ${row.id.slice(0, 8)}`}
        </span>
      )
    },
    {
      key: 'customerId',
      header: 'Cliente',
      headerExtra: <ColumnFilterMenu label="Cliente" options={distinctCustomers} selected={colFilters.state.customerId?.values || []} onSelect={(values) => colFilters.setValues('customerId', values)} sort={colFilters.state.customerId?.sort || null} onSort={(sort) => colFilters.setSort('customerId', sort)} />,
      render: (_val, row) => <span className="text-[13px] font-bold text-foreground">{row.customer?.name || 'Varios'}</span>
    },
    {
      key: 'date',
      header: 'Fecha Emisión',
      headerExtra: <ColumnFilterMenu label="Fecha Emisión" sort={colFilters.state.date?.sort || null} onSort={(sort) => colFilters.setSort('date', sort)} sortOptions={[{ value: 'desc', label: 'Más recientes' }, { value: 'asc', label: 'Más antiguas' }]} />,
      render: (val, row) => <span className="whitespace-nowrap text-xs font-medium text-muted-foreground">{formatCivilDateTime(val, row.createdAt)}</span>
    },
    {
      key: 'status',
      header: 'Estado',
      width: '135px',
      editable: false,
      headerExtra: <ColumnFilterMenu label="Estado" options={statusOptionsForFilter} selected={colFilters.state.status?.values || []} onSelect={(values) => colFilters.setValues('status', values)} sort={colFilters.state.status?.sort || null} onSort={(sort) => colFilters.setSort('status', sort)} />,
      render: (val) => {
        const opt = statusOptions.find(o => o.value === normalizeEstimateStatus(val));
        return (
          <Badge variant="outline" className={cn(
            "whitespace-nowrap text-[9px] font-black uppercase tracking-wider px-2 py-0.5 border-none shadow-none",
            opt?.color || 'bg-muted/20 text-muted-foreground'
          )}>
            {opt?.label || val}
          </Badge>
        );
      }
    },
    {
      key: 'total',
      header: 'Total Neto',
      width: '150px',
      render: (val, row) => (
        <span className="text-[13px] font-black tabular-nums text-foreground">
          {formatConvertedAmount(Number(val || 0), row.currency, row.exchangeRate)}
        </span>
      )
    },
    {
      key: 'expiryDate',
      header: 'Validez',
      render: (val) => (
        <div className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
           <Clock className="size-3" />
           {formatDateEs(val)}
        </div>
      )
    }
  ];

  const quotedTotalInDisplayCurrency = hasColumnValueFilters
    ? summaryFilteredData.reduce(
      (acc, estimate) => acc + ((estimate as any).baseTotal !== null && (estimate as any).baseTotal !== undefined
        ? Number((estimate as any).baseTotal)
        : toBaseAmount(estimate.total || 0, estimate.currency, estimate.exchangeRate || globalRate)),
      0,
    )
    : selectedSummaryGroups.reduce((acc, group) => acc + (group.baseTotal !== null && group.baseTotalCount === group.count
      ? group.baseTotal
      : toBaseAmount(group.total, group.currency, group.exchangeRate || globalRate)), 0);
  const originalQuotedTotals = summarizeAmountsByCurrency(
    hasColumnValueFilters ? summaryFilteredData : selectedSummaryGroups,
    (estimate: any) => Number(estimate.total || 0),
    (estimate: any) => estimate.currency,
    baseCurrency,
  );
  const summaryTotal = hasColumnValueFilters ? summaryRowsWithoutStatusFilter.length : Number(summaryData?.total || 0);
  const approvedCount = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.filter((estimate) => String(estimate.status || '').toUpperCase() === 'APPROVED').length
    : summaryGroups.filter((group) => group.status === 'APPROVED').reduce((total, group) => total + group.count, 0);
  const cancelledCount = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.filter((estimate) => normalizeEstimateStatus(estimate.status) === 'CANCELLED').length
    : summaryGroups.filter((group) => normalizeEstimateStatus(group.status) === 'CANCELLED').reduce((total, group) => total + group.count, 0);
  const draftCount = hasColumnValueFilters
    ? summaryRowsWithoutStatusFilter.filter((estimate) => normalizeEstimateStatus(estimate.status) === 'DRAFT').length
    : summaryGroups.filter((group) => normalizeEstimateStatus(group.status) === 'DRAFT').reduce((total, group) => total + group.count, 0);

  if (editingId && localDoc) {
    return (
      <div className="space-y-6 animate-in slide-in-from-right duration-300" data-tour="sales-form-title">
        <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <Button variant="ghost" size="icon" onClick={() => { clearSalesEditorDraft(salesDraftStorageKey); localDraftRef.current = null; localDocRef.current = null; setEditingId(null); }} className="rounded-full">
              <ChevronLeft className="size-5" />
            </Button>
            <div className="min-w-0">
              <h2 className="nh-module-title">{isLocalEstimate(localDoc?.id) ? 'Nueva Cotización' : `Cotización ${localDoc?.number || `sin número · ${localDoc?.id.slice(0, 8)}`}`}</h2>
              <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Detalle de la cotización comercial</p>
            </div>
          </div>
          <SalesActionTooltips documentLabel="cotización"><div className="flex min-w-0 flex-wrap items-stretch justify-start gap-2 sm:justify-end" data-tour="sales-form-actions">
            <SalesViewTutorial view="quotes" context="form" />
            {localDoc?.customerId && (
              <Button variant="outline" onClick={() => void handleWhatsApp()} className="w-full rounded-xl border-emerald-200 px-4 text-[10px] font-black uppercase tracking-widest text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 dark:border-emerald-400/30 dark:hover:bg-emerald-500/10 dark:hover:text-emerald-300 sm:w-auto">
                <WhatsAppIcon fontSize="inherit" className="size-4" style={{ width: '1rem', height: '1rem', fontSize: '1rem' }} aria-hidden="true" /> WhatsApp
              </Button>
            )}
            {canPerform('SALES_QUOTES', 'edit') && !['APPROVED', 'CANCELLED'].includes(normalizeEstimateStatus(localDoc?.status)) && (
              <>
                {normalizeEstimateStatus(localDoc?.status) === 'DRAFT' && <>
                  <Button variant="outline" className="w-full rounded-xl border-border/50 px-6 text-[10px] font-black uppercase tracking-widest hover:bg-muted/70 hover:text-foreground sm:w-auto"
                    onClick={() => void handleSaveEstimate('DRAFT')}>
                    <><Save className="mr-2 size-4" />Guardar</>
                  </Button>
                  {canPerform('SALES_QUOTES', 'convert') && <Button className="w-full rounded-xl bg-primary px-6 text-[10px] font-black uppercase tracking-widest text-primary-foreground shadow-xl shadow-primary/20 hover:bg-primary/90 hover:text-primary-foreground sm:w-auto"
                    onClick={() => void handleConvertToOrder(localDoc)}>
                    <><ArrowRightCircle className="mr-2 size-4" />Crear orden</>
                  </Button>}
                </>}
              </>
            )}
            {canPerform('SALES_QUOTES', 'convert') && ['DRAFT', 'APPROVED'].includes(normalizeEstimateStatus(localDoc?.status)) && (
              <>
                <Button type="button" variant="outline" className="w-full rounded-xl sm:w-auto" disabled={convertingId === localDoc.id} onClick={() => void handleConvertEstimateDirect(localDoc, false)}>
                  <FileText className="mr-2 size-4" />Facturar
                </Button>
                <SalesActionTooltip label={hasOpenCash ? 'Enviar cotización a Caja' : 'No hay una caja abierta en esta sucursal'}><Button type="button" variant="outline" aria-label="Enviar cotización a Caja" className={cn('w-full rounded-xl sm:w-auto', !hasOpenCash && 'cursor-not-allowed opacity-50')} disabled={convertingId === localDoc.id || !hasOpenCash} onClick={() => void handleConvertEstimateDirect(localDoc, true)}>
                  <Inbox className="mr-2 size-4" />Caja
                </Button></SalesActionTooltip>
              </>
            )}
          </div></SalesActionTooltips>
        </div>
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-data">
            <CardContent className="min-w-0 space-y-3 p-4 sm:p-6">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información General</p>
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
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
                <SalesWarehouseSelect
                  autoSelect={normalizeEstimateStatus(localDoc?.status) === 'DRAFT'}
                  warehouses={warehouses}
                  value={localDoc?.warehouseId}
                  onChange={(warehouseId) => {
                    setLocalDoc({ ...localDoc, warehouseId } as any);
                    void handleUpdate(localDoc!.id, { warehouseId } as any);
                  }}
                  required={false}
                  helpText="La cotización conservará esta bodega al convertirse en orden."
                />
                <div>
                  <p className="text-[10px] text-muted-foreground mb-1">Fecha</p>
                  <Input type="date" clearable={false} defaultValue={typeof localDoc?.date === 'string' && localDoc.date.includes('T') ? localDoc.date.split('T')[0] : localDoc?.date || ''} onBlur={(e) => handleUpdate(localDoc!.id, { date: new Date(e.target.value).toISOString() })} className="h-8 text-xs" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground mb-1">Válida hasta</p>
                  <Input type="date" clearable={false} defaultValue={typeof localDoc?.expiryDate === 'string' && localDoc.expiryDate.includes('T') ? localDoc.expiryDate.split('T')[0] : localDoc?.expiryDate || ''} onBlur={(e) => handleUpdate(localDoc!.id, { expiryDate: new Date(e.target.value).toISOString() })} className="h-8 text-xs" />
                </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground mb-1">Moneda de la cotización</p>
                    <Select value={localDoc?.currency || 'NIO'} onValueChange={(currency) => {
                      if (!localDoc || currency === (localDoc.currency || 'NIO')) return;
                      const exchangeRate = currency === 'NIO' ? 1 : Number(globalRate || 1);
                      const converted = convertSalesDocumentAmounts(localDoc, currency, globalRate);
                      const recalculated = pricingMode === 'individual'
                        ? recalcIndividualTotals(converted.items)
                        : recalcGlobalTotals(converted.items, localRates.dRate, localRates.tRate, localRates.irRate);
                      // Los recálculos suman los cargos anteriores: se cambian por los ya convertidos.
                      const total = recalculated.total - additionalChargesTotal(localDoc) + additionalChargesTotal(converted);
                      const updates = { ...converted, ...recalculated, total, currency, exchangeRate };
                      setLocalDoc({ ...localDoc, ...updates } as any);
                      void handleUpdate(localDoc.id, updates as any);
                    }}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Seleccionar moneda" /></SelectTrigger>
                      <SelectContent><SelectItem value="NIO">Córdobas (C$)</SelectItem><SelectItem value="USD">Dólares ($)</SelectItem></SelectContent>
                    </Select>
                    <p className="mt-1 text-[10px] text-muted-foreground/70">Tasa configurada: <span className="font-bold">{localDoc?.currency === 'NIO' ? '1.00' : Number(localDoc?.exchangeRate || globalRate || 1).toFixed(2)}</span></p>
                  </div>
              </div>
            </CardContent>
          </Card>
          {!isLocalEstimate(localDoc?.id) && (
            <TripCostBlock sourceType="ESTIMATE" sourceId={String(localDoc?.id)} revenue={toBaseAmount(Number(localDoc?.subtotal ?? localDoc?.total ?? 0), localDoc?.currency, Number(localDoc?.exchangeRate || 0) || undefined)} quantity={Number(localDoc?.items?.[0]?.quantity) || undefined} currency={baseCurrency} />
          )}
          <Card className="rounded-2xl border-border/50" data-tour="sales-form-summary">
            <CardContent className="p-6 space-y-3">
              <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen Financiero</p>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/10 p-2 text-[10px] font-black uppercase tracking-widest">
                <span className="text-muted-foreground">Aplicar impuestos/descuentos:</span>
                <Button type="button" size="sm" variant={pricingMode === 'global' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => {
                  const items = (localDoc.items || []).map((line: any) => ({ ...line, taxRate: 0, discount: 0, irRate: 0, irTaxId: null, irAmount: 0 }));
                  // Un documento nuevo del diseño unificado recupera las marcas recordadas.
                  const rates = unifiedDesign && isLocalEstimate(localDoc.id) ? { ...localRates, ...getDefaultGlobalRates() } : localRates;
                  const recalculated = recalcGlobalTotals(items, rates.dRate, rates.tRate, rates.irRate);
                  if (unifiedDesign) {
                    setLocalRates(rates);
                    pricingDefaults.update({ pricingMode: 'global' });
                  }
                  setPricingMode('global');
                  setLocalDoc({ ...localDoc, ...recalculated } as any);
                  void handleUpdate(localDoc.id, recalculated as any);
                }}>Global</Button>
                <Button type="button" size="sm" variant={pricingMode === 'individual' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => { setPricingMode('individual'); if (unifiedDesign) { pricingDefaults.update({ pricingMode: 'individual' }); if (pricingMode !== 'individual') { const next = { ...localDoc, ...recalcIndividualTotals((localDoc.items || []).map((line: any) => ({ ...line, taxRate: resolveItemType(line) !== 'SERVICE' && pricingDefaults.applyTax ? 15 : 0, discount: 0 }))) }; setLocalDoc(next as any); void handleUpdate(localDoc.id, next as any); } } }}>Por producto</Button>
              </div>
              <div className="space-y-3">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Subtotal</span>
                  <div className="flex min-w-[9rem] items-center justify-end gap-2"><span className="w-8 shrink-0 text-right text-xs font-black">{localDoc?.currency === 'USD' ? '$' : 'C$'}</span><Input type="text" value={formatSalesAmount(localDoc?.subtotal)} readOnly className="w-28 h-8 text-right font-bold tabular-nums bg-muted/20" /></div>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Descuento</span>
                  <div className="flex min-w-[9rem] flex-wrap items-center justify-end gap-2 text-rose-500">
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
                    <span className="min-w-[7.5rem] text-right tabular-nums">-{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(localDoc?.discountAmount)}</span>
                  </div>
                </div>
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground">Impuesto (IVA)</span>
                  <div className="flex min-w-[9rem] items-center justify-end gap-2">
                    {pricingMode === 'global' && <label className="flex h-8 items-center gap-1.5 rounded-md bg-muted/30 px-2 text-xs font-black">
                      <input type="checkbox" checked={Number(localRates.tRate || 0) > 0} onChange={(e) => {
                        const newRate = e.target.checked ? 15 : 0;
                        if (unifiedDesign) pricingDefaults.update({ applyTax: e.target.checked });
                        const dAmount = Number(localDoc?.subtotal || 0) * (localRates.dRate / 100);
                        const base = Number(localDoc?.subtotal || 0) - dAmount;
                        const tAmount = calculateGlobalTaxAmount(localDoc?.items || [], localRates.dRate, newRate);
                        setLocalRates(prev => ({ ...prev, tRate: newRate }));
                        setLocalDoc({ ...localDoc, discountAmount: dAmount, taxAmount: tAmount, total: base + tAmount + additionalChargesTotal() } as any);
                        void handleUpdate(localDoc!.id, { discountAmount: dAmount, taxAmount: tAmount, total: base + tAmount + additionalChargesTotal() } as any);
                      }} /> Aplicar
                    </label>}
                    <span className="min-w-[7.5rem] text-right text-xs font-black tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(localDoc?.taxAmount)}</span>
                  </div>
                </div>
                {normalizeSalesExtraCharges(localDoc).filter((charge) => charge.amount > 0).map((charge, index) => <div key={charge.id} className="flex justify-between items-center text-sm"><span className="text-muted-foreground">{charge.description || `Coste extra ${index + 1}`}</span><span className="min-w-[7.5rem] text-right font-mono tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(charge.amount)}</span></div>)}
                {Number(localDoc?.deliveryAmount || 0) > 0 && <div className="flex justify-between items-center text-sm"><span className="text-muted-foreground">{localDoc?.deliveryDescription || 'Delivery'}</span><span className="min-w-[7.5rem] text-right font-mono tabular-nums">{localDoc?.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(localDoc?.deliveryAmount)}</span></div>}
                <div className="flex justify-between items-center text-base border-t pt-3 border-border/50">
                  <span className="font-black">Total</span>
                  <div className="flex flex-col items-end">
                    <div className="flex items-center gap-2 text-primary font-black">
                      <span className="w-8 shrink-0 text-right text-xs font-black">{localDoc?.currency === 'USD' ? '$' : 'C$'}</span>
                      <Input type="text" value={formatSalesAmount(localDoc?.total)} readOnly className="w-28 h-8 text-right font-black tabular-nums text-primary bg-muted/20" />
                    </div>
                    {localDoc?.currency === 'USD' && (
                      <p className="text-[10px] font-bold text-muted-foreground mt-1 italic">
                      ≈ C$ {formatSalesAmount(equivalentInOtherCurrency(localDoc?.total, localDoc?.currency, localDoc?.exchangeRate, globalRate).amount)}
                      </p>
                    )}
                    {localDoc?.currency === 'NIO' && (
                      <p className="text-[10px] font-bold text-muted-foreground mt-1 italic">
                        ≈ $ {formatSalesAmount(equivalentInOtherCurrency(localDoc?.total, localDoc?.currency, localDoc?.exchangeRate, globalRate).amount)}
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
                  <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} onClick={() => setItemPickerOpen(true)} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                    <Plus className="size-3 mr-2" /> Agregar productos y servicios
                  </SalesCustomerActionButton>
                )}
                {!unifiedDesign && (['PRODUCT', 'SERVICE'] as const).map((itemType) => <SalesCustomerActionButton key={itemType} type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} onClick={() => {
                  const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
                  const newItems = [...(localDoc.items || []), { id: itemId, itemType, productId: '', description: '', quantity: 1, unitPrice: 0, total: 0 }] as any[];
                  // eslint-disable-next-line react-hooks/refs -- se ejecuta al hacer clic, no durante el render
                  commitLocalDoc({ ...localDoc, items: newItems } as Estimate);
                  setSalesProductPickerItemId(itemId);
                }} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto"><Plus className="size-3 mr-2" /> Agregar {itemType === 'PRODUCT' ? 'Producto' : 'Servicio'}</SalesCustomerActionButton>)}
                <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} onClick={() => updateExtraCharges([...normalizeSalesExtraCharges(localDoc), { id: `extra-${Date.now()}`, description: '', amount: 0 }])} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                  <Plus className="size-3 mr-2" /> Agregar coste extra
                </SalesCustomerActionButton>
                <SalesCustomerActionButton type="button" variant="outline" size="sm" customerSelected={Boolean(localDoc?.customerId)} disabled={Boolean(localDoc?.customerId) && (Boolean(localDoc?.deliveryDescription) || Number(localDoc?.deliveryAmount || 0) > 0)} title={localDoc?.deliveryDescription || Number(localDoc?.deliveryAmount || 0) > 0 ? 'Solo se permite un delivery por cotización' : undefined} onClick={() => updateDelivery({ deliveryDescription: 'Delivery', deliveryAmount: 0 })} className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-widest sm:w-auto">
                  <Plus className="size-3 mr-2" /> Agregar delivery
                </SalesCustomerActionButton>
              </div>
            </div>
            {unifiedDesign && itemPickerOpen && (
              <UnifiedItemPicker
                open={itemPickerOpen}
                onOpenChange={setItemPickerOpen}
                title="Agregar a la cotización"
                products={products as SalesCatalogItem[]}
                warehouseId={pickerWarehouseId}
                warehouseName={warehouses.find((warehouse) => warehouse.id === pickerWarehouseId)?.name}
                loading={productsLoading}
                allowOutOfStock
                otherLocationsPermissionModule="SALES_QUOTES"
                allowQuickService
                getQuantityInDocument={(productId, variantId) => (localDoc.items || [])
                  .filter((line: any) => line.productId === productId && (!variantId || line.variantId === variantId))
                  .reduce((sum: number, line: any) => sum + Number(line.quantity || 0), 0)}
                onConfirm={addPickedItems}
              />
            )}
            <div className="space-y-2">
                <div className="hidden xl:grid grid-cols-12 gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground px-2">
                <div className={cn(
                  'sales-line-product-header sales-quote-line-product-header',
                  quoteLineProductLayoutClass,
                  'xl:col-span-7',
                  pricingMode === 'individual' && 'xl:col-span-5',
                )}>
                  <span>Producto</span>
                  {showPriceListColumn && <span>Lista de precios</span>}
                </div>
                {pricingMode === 'individual' && <div className="col-span-2 grid grid-cols-2 gap-1.5">
                  <div>Aplicar</div>
                  <div className="text-right">Desc.</div>
                </div>}
                <div className="col-span-1 text-right">Cant.</div>
                <div className={cn("col-span-2 text-right", pricingMode === 'individual' && "xl:col-span-1")}>Precio U.</div>
                {pricingMode === 'individual' && <div className="col-span-2 text-right xl:col-span-1">IVA</div>}
                <div className="col-span-2 text-right">Total</div>
              </div>
              {(localDoc.items || []).map((item: any, idx: number) => {
                const itemProduct = getProductForItem(item);
                const activeVariantCount = getActiveVariantCount(item);
                const itemType = String(resolveItemType(item)).toUpperCase();
                return (
                <div key={item.id || idx} data-item-layout="standard" data-pricing-mode={pricingMode} className="sales-item-row grid min-w-0 grid-cols-1 gap-3 rounded-xl border border-border/50 bg-muted/5 p-3 items-start xl:grid-cols-12 xl:gap-2 xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0">
                  <div data-item-role="product-area" className={cn("min-w-0 xl:col-span-7", pricingMode === 'individual' && "xl:col-span-5")}>
                      <div className={cn('sales-line-product-fields sales-quote-line-product-fields', quoteLineProductLayoutClass)}>
                        <div data-item-role="product-picker" className="sales-line-product-picker min-w-0"><SalesProductPicker
                      otherLocationsPermissionModule="SALES_QUOTES"
                      products={(resolveItemType(item) === 'SERVICE' ? serviceCatalog : productCatalog) as SalesCatalogItem[]}
                      value={item.productId || ''}
                      disabled={Boolean(localDoc?.customerId) && productsLoading}
                      customerSelected={Boolean(localDoc?.customerId)}
                      itemType={resolveItemType(item) === 'SERVICE' ? 'SERVICE' : 'PRODUCT'}
                      warehouseId={localDoc?.warehouseId}
                      allowOutOfStockSelection
                      variantId={item.variantId}
                      catalogLoading={productsLoading}
                      catalogError={productsError}
                      showSelectedVariant={false}
                      showSelectedStock={false}
                      open={salesProductPickerItemId === String(item.id || idx)}
                      onOpenChange={(open) => setSalesProductPickerItemId(open ? String(item.id || idx) : null)}
                      onChange={(val, pickedVariant) => {
                        const newItems = [...(localDoc.items || [])] as any[];
                        const selectedProd = (resolveItemType(item) === 'SERVICE' ? serviceCatalog : productCatalog).find(p => p.id === val);
                        if (assignProductToLine(newItems, idx, selectedProd, val, pickedVariant)) applyLineItems(newItems);
                      }}
                      placeholder={resolveItemType(item) === 'SERVICE' ? 'Seleccionar servicio...' : 'Seleccionar producto...'}
                      />
                     {itemProduct && (
                       <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-1">
                         <span className="min-w-0 truncate font-mono text-[10px] text-muted-foreground">Código {itemProduct.code}</span>
                       </div>
                     )}
                     </div>
                     {showVariantColumn && itemType !== 'SERVICE' && activeVariantCount > 1 && (
                         <SalesVariantSelect
                           className="sales-line-variant sales-quote-line-variant-column"
                           labelLayout="stacked"
                           showLabel={false}
                           compactDisplay
                         placeholder="Seleccionar variante"
                         allowOutOfStockSelection
                         product={itemProduct}
                         warehouseId={localDoc?.warehouseId}
                           value={item.variantId}
                           onChange={(variantId, variant) => {
                             const nextItems = [...(localDoc.items || [])] as any[];
                             nextItems[idx] = {
                               ...nextItems[idx],
                               variantId,
                               destinationPriceId: null,
                               destinationSnapshot: null,
                               variantSku: variant?.sku || null,
                               variantName: variant?.name || null,
                               variantAttributes: variant?.attributes || null,
                             };
                              commitLocalDoc({ ...localDoc, items: nextItems } as Estimate);
                            }}
                          />
                             )}
                     {showPriceListColumn && (
                       item.productId ? <SalesLinePriceListSelect lockToCustomerList
                       className="sales-line-price-list sales-quote-line-price-column"
                       labelLayout="stacked"
                       labelText="Lista de precios"
                      productId={(products.find((product) => product.id === item.productId) || products.find((product) => String(product.name).trim().toLowerCase() === String(item.description || '').trim().toLowerCase()))?.id || item.productId}
                      variantId={item.variantId}
                      productCode={(products.find((product) => product.id === item.productId) || products.find((product) => String(product.name).trim().toLowerCase() === String(item.description || '').trim().toLowerCase()))?.code || item.productCode || item.code}
                      productName={item.description}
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
                       onChange={(priceListId, result, source) => {
                      const withPrice = (doc: Estimate) => {
                        const nextItems = [...(doc.items || [])] as any[];
                        const matchedProduct = products.find((product) => product.id === nextItems[idx].productId)
                          || products.find((product) => String(product.name).trim().toLowerCase() === String(nextItems[idx].description || '').trim().toLowerCase());
                        nextItems[idx] = { ...nextItems[idx], productId: matchedProduct?.id || nextItems[idx].productId, productCode: matchedProduct?.code || nextItems[idx].productCode || nextItems[idx].code, priceListId, destinationPriceId: result.destinationPriceId ?? null, destinationSnapshot: result.destinationSnapshot ?? null, unitPrice: result.unitPrice ?? 0, priceMissing: result.priceMissing };
                        const calculated = pricingMode === 'individual' ? recalcIndividualTotals(nextItems) : recalcGlobalTotals(nextItems, localRates.dRate, localRates.tRate, localRates.irRate);
                        return { calculated, nextDoc: { ...doc, ...calculated, priceListId } as Estimate };
                      };
                      // Unificado: varias líneas nuevas resuelven su precio a la vez y cada una parte del documento más reciente.
                      if (unifiedDesign && source === 'initial') {
                        setLocalDoc((current) => {
                          if (!current) return current;
                          const { nextDoc } = withPrice(current);
                          localDocRef.current = nextDoc;
                          if (isLocalEstimate(nextDoc.id)) localDraftRef.current = nextDoc;
                          return nextDoc;
                        });
                        return;
                      }
                      const { calculated, nextDoc } = withPrice(localDoc);
                      commitLocalDoc(nextDoc);
                      if (source !== 'initial') void handleUpdate(localDoc!.id, { ...calculated, priceListId, items: calculated.items } as any);
                       }}
                       /> : null
                     )}
                     </div>
                     {item.productId && resolveItemType(item) !== 'SERVICE' && (
                      <SalesWarehouseStockHint
                        product={products.find((product) => product.id === item.productId)}
                        warehouses={warehouses}
                        warehouseId={localDoc?.warehouseId}
                        variantId={item.variantId}
                        className="basis-full"
                      />
                    )}
                    {item.priceMissing && <PriceMissingBadge className="mt-1" />}
                  </div>
                  {pricingMode === 'individual' && (
                    <div className="col-span-2 mt-0 grid min-w-0 grid-cols-2 items-start gap-1.5 self-start text-[10px]">
                      <label className="relative flex min-w-0 flex-1 items-center font-black uppercase tracking-wider">
                        <span className="flex h-8 w-full items-center gap-1.5 rounded-md bg-muted/30 px-2">
                          <input type="checkbox" checked={Number(item.taxRate || 0) > 0} onChange={(event) => {
                            const nextItems = [...(localDoc.items || [])];
                            nextItems[idx] = { ...nextItems[idx], taxRate: event.target.checked ? 15 : 0 };
                            const recalculated = recalcIndividualTotals(nextItems);
                            setLocalDoc({ ...localDoc, ...recalculated });
                            void handleUpdate(localDoc!.id, recalculated as any);
                          }} />
                          <span className="text-xs">IVA</span>
                        </span>
                      </label>
                      <label className="relative flex min-w-0 flex-1 items-center font-black uppercase tracking-wider">
                        <Input type="number" min="0" max="100" value={item.discount || ''} onChange={(event) => {
                          const nextItems = [...(localDoc.items || [])];
                          nextItems[idx] = { ...nextItems[idx], discount: Number(event.target.value) || 0 };
                          const recalculated = recalcIndividualTotals(nextItems);
                          setLocalDoc({ ...localDoc, ...recalculated });
                          void handleUpdate(localDoc!.id, recalculated as any);
                        }} className="w-full pr-6 text-left text-xs" />
                        <span className="pointer-events-none absolute right-2 text-[10px] text-muted-foreground">%</span>
                      </label>
                    </div>
                  )}
                  <div className="min-w-0 xl:col-span-1">
                    <QuantityInput
                      value={Number(item.quantity) || ''}
                      placeholder="1"
                      stepperWrapperClassName="h-8"
                      onChange={(e) => {
                        const newItems = [...(localDoc.items || [])] as any[];
                        newItems[idx].quantity = Number(e.target.value);
                        newItems[idx].total = Number(newItems[idx].quantity) * Number(newItems[idx].unitPrice || 0);
                        if (unifiedDesign && pricingMode === 'individual') {
                          const next = { ...localDoc, ...recalcIndividualTotals(newItems) };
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
                      onBlur={() => handleUpdate(localDoc!.id, { items: localDoc.items, subtotal: localDoc.subtotal, discountAmount: localDoc.discountAmount, taxAmount: localDoc.taxAmount, total: localDoc.total })}
                    />
                  </div>
                  <div className={cn("col-span-2", pricingMode === 'individual' && "xl:col-span-1")}>
                    <Input
                      type="text"
                      min="0"
                      value={item.unitPrice === undefined || item.unitPrice === null ? '' : formatSalesAmount(item.unitPrice)}
                      placeholder="0"
                      readOnly
                      className="w-full text-right text-xs"
                      onChange={(e) => {
                        const newItems = [...(localDoc.items || [])] as any[];
                        newItems[idx].unitPrice = Number(e.target.value);
                        newItems[idx].total = Number(newItems[idx].quantity || 0) * Number(newItems[idx].unitPrice);
                        const newSubtotal = newItems.reduce((acc, it) => acc + Number(it.total || 0), 0);
                        const dAmount = newSubtotal * (localRates.dRate / 100);
                        const base = newSubtotal - dAmount;
                        const tAmount = calculateGlobalTaxAmount(newItems, localRates.dRate, localRates.tRate);
                        const newTotal = base + tAmount + additionalChargesTotal();
                        setLocalDoc({ ...localDoc, items: newItems, subtotal: newSubtotal, discountAmount: dAmount, taxAmount: tAmount, total: newTotal } as any);
                      }}
                      onBlur={() => handleUpdate(localDoc!.id, { items: localDoc.items, subtotal: localDoc.subtotal, discountAmount: localDoc.discountAmount, taxAmount: localDoc.taxAmount, total: localDoc.total })}
                    />
                  </div>
                  {pricingMode === 'individual' && (
                    <div className="flex min-w-0 h-9 items-center justify-end xl:col-span-1">
                      <Input
                        type="text"
                        readOnly
                        value={formatSalesAmount(((Number(item.quantity || 0) * Number(item.unitPrice || 0)) - (Number(item.quantity || 0) * Number(item.unitPrice || 0) * Number(item.discount || 0) / 100)) * Number(item.taxRate || 0) / 100)}
                        className="h-9 w-16 border-none bg-transparent px-0 text-right text-xs font-black shadow-none focus-visible:ring-0 focus-visible:border-transparent"
                      />
                    </div>
                  )}
                  <div data-item-role="total-actions" className="flex min-w-0 items-center justify-end gap-3 whitespace-nowrap xl:col-span-2">
                    <span className="min-w-[7rem] shrink-0 text-right text-sm font-black">{localDoc?.currency === 'USD' ? '$' : 'C$'}{formatSalesAmount(item.total)}</span>
                    <Button variant="ghost" size="icon" className="size-7 shrink-0 rounded-md text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500" onClick={() => {
                        const newItems = [...(localDoc.items || [])] as any[];
                        newItems.splice(idx, 1);
                        const recalculated = pricingMode === 'individual'
                          ? recalcIndividualTotals(newItems)
                          : recalcGlobalTotals(newItems, localRates.dRate, localRates.tRate, localRates.irRate);
                        setLocalDoc({ ...localDoc, ...recalculated } as any);
                    }}>
                      <Trash2 className="size-3" />
                    </Button>
                  </div>
                </div>
              );
              })}
              {(!localDoc.items || localDoc.items.length === 0) && (
                <div className="text-center py-6 text-xs text-muted-foreground/50 italic border border-dashed border-border/50 rounded-xl bg-muted/10">
                  No hay productos o servicios asignados a esta cotización. Haz clic en "{unifiedDesign ? 'Agregar productos y servicios' : 'Agregar Producto'}".
                </div>
              )}
            </div>
            {(normalizeSalesExtraCharges(localDoc).length > 0 || localDoc.deliveryDescription || Number(localDoc.deliveryAmount || 0) > 0) && (
              <div className="mt-5 space-y-2 rounded-xl border border-border/50 bg-muted/10 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cargos adicionales</p>
                    <p className="text-[9px] text-muted-foreground/70">Se suman al total en la moneda de la cotización.</p>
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

        {/* Campos Adicionales para Exportación PDF */}
        <Card className="rounded-2xl border-border/50">
          <CardContent className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <div className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <FileSpreadsheet className="size-4" />
                </div>
                <div>
                  <p className="text-xs font-black uppercase tracking-widest text-foreground">
                    Campos Adicionales para PDF
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Agrega condiciones, garantías o especificaciones que se agruparán en una tabla en la exportación PDF.
                  </p>
                </div>
              </div>
            </div>

            {/* Formulario para agregar campo adicional con texto libre */}
            <div className="flex flex-col gap-2.5 rounded-xl border border-border/60 bg-muted/15 p-3 sm:flex-row sm:items-end">
              <div className="w-full sm:w-1/3 space-y-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Título del campo
                </label>
                <Input
                  value={customFieldTitle}
                  onChange={(e) => setCustomFieldTitle(e.target.value)}
                  placeholder="Ej: Garantía, Entrega, Color, etc."
                  className="h-8 text-xs bg-background w-full"
                />
              </div>
              <div className="flex-1 space-y-1">
                <label className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Descripción / Detalle
                </label>
                <Input
                  value={customFieldDescription}
                  onChange={(e) => setCustomFieldDescription(e.target.value)}
                  placeholder="Ej: 12 meses de garantía, 5 días hábiles..."
                  className="h-8 text-xs bg-background"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCustomField();
                    }
                  }}
                />
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleAddCustomField}
                className="h-8 gap-1 rounded-lg text-xs font-bold shrink-0"
              >
                <Plus className="size-3.5" /> Agregar
              </Button>
            </div>

            {/* Lista / Vista previa de la tabla de campos adicionales */}
            {getEstimateCustomFields(localDocRef.current || localDoc).length > 0 && (
              <div className="overflow-hidden rounded-xl border border-border/60 bg-background">
                <Table bare responsiveCards={false} copyableCells={false} className="w-full text-xs">
                  <thead className="bg-muted/40 text-[10px] font-black uppercase tracking-wider text-muted-foreground border-b border-border/40">
                    <tr>
                      <th className="py-2 px-3 text-left w-1/3">Campo / Título</th>
                      <th className="py-2 px-3 text-left">Descripción / Detalle</th>
                      <th className="py-2 px-3 text-center whitespace-nowrap w-24">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/30">
                    {getEstimateCustomFields(localDocRef.current || localDoc).map((field, idx) => (
                      <tr key={idx} className="hover:bg-muted/10 transition-colors">
                        <td className="py-2 px-3 font-semibold text-foreground align-top">
                          {field.title}
                        </td>
                        <td className="py-2 px-3 text-muted-foreground align-top">
                          {field.description}
                        </td>
                        <td className="py-2 px-3 text-center align-middle w-24">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveCustomField(idx)}
                            className="size-7 inline-flex items-center justify-center text-muted-foreground hover:bg-rose-500/10 hover:text-rose-600"
                            title="Eliminar campo"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Galería de Imágenes y Renders adjuntos */}
        <EstimateImageGallery
          images={localDoc?.images}
          onChange={handleChangeImagesPayload}
          onBlur={handlePersistImages}
          onUpload={handleUploadImages}
          uploading={uploadingImage}
        />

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
      <div className="flex min-w-0 items-center gap-2"><h2 className="nh-module-title text-foreground" data-tour="sales-list-title">Cotizaciones</h2><SalesViewTutorial view="quotes" /></div>
      </div>
      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        <div className="quotes-kpis grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {!summaryAvailable
          ? <SalesKpiCard title="Total Cotizado" value="—" icon={FileSpreadsheet} color="text-primary" bg="bg-primary/10" />
          : displayMode === 'ORIGINAL'
          ? originalQuotedTotals.map((summary) => <SalesKpiCard key={`quoted-${summary.currency}`} title={`Total Cotizado (${summary.currency})`} value={formatExplicitAmount(summary.amount, summary.currency)} icon={FileSpreadsheet} color="text-primary" bg="bg-primary/10" />)
          : <SalesKpiCard title={`Total Cotizado (${displayCurrency})`} value={formatConvertedAmount(quotedTotalInDisplayCurrency, baseCurrency)} icon={FileSpreadsheet} color="text-primary" bg="bg-primary/10" />}
        <SalesKpiCard title="Tasa Conversión" value={summaryAvailable ? `${((approvedCount / (summaryTotal || 1)) * 100).toFixed(0)}%` : '—'} icon={TrendingUp} color="text-primary" bg="bg-primary/10" />
        <SalesKpiCard title="Borradores" value={summaryAvailable ? draftCount : '—'} icon={Clock} color="text-primary" bg="bg-primary/10" active={statusFilter === 'DRAFT'} onClick={() => setStatusFilter(statusFilter === 'DRAFT' ? 'ALL' : 'DRAFT')} />
        <SalesKpiCard title="Aprobadas" value={summaryAvailable ? approvedCount : '—'} icon={CheckCircle2} color="text-primary" bg="bg-primary/10" active={statusFilter === 'APPROVED'} onClick={() => setStatusFilter(statusFilter === 'APPROVED' ? 'ALL' : 'APPROVED')} />
        <SalesKpiCard title="Canceladas" value={summaryAvailable ? cancelledCount : '—'} icon={Ban} color="text-primary" bg="bg-primary/10" active={statusFilter === 'CANCELLED'} onClick={() => setStatusFilter(statusFilter === 'CANCELLED' ? 'ALL' : 'CANCELLED')} />
        <SalesKpiCard title="Todas las cotizaciones" value={summaryAvailable ? summaryTotal : '—'} icon={FileText} active={statusFilter === 'ALL'} onClick={() => setStatusFilter('ALL')} />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <SalesListToolbar
          searchPlaceholder="Buscar cotización..."
          searchValue={searchTerm}
          onSearchChange={(value) => { setSearchTerm(value); onSearchChange?.(value); }}
          moreLabel="Cotizaciones"
          notificationAction={salesAlert && <PurchaseAlertsButton alert={salesAlert} sectionLabel="ventas" storageNamespace="erp-sales-alerts" onItemSelect={setHighlightedAlertId} showLabel buttonLabel="Novedades" />}
          preferenceKey="sales.estimates"
          columnOptions={columns.map((column) => ({ key: String(column.key), label: column.header }))}
          inlineFilters={<>
            <div className="min-w-0 max-md:w-full [&_button]:!h-10 [&_button]:!rounded-none">
              <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={onDateRangeChange || (() => undefined)} />
            </div>
            <ViewLayoutSelect preferenceKey="sales.estimates" value={kanbanMode ? 'kanban' : layoutMode} onChange={(mode) => { setLayoutMode(mode); setKanbanMode(mode === 'kanban'); }} showKanban ariaLabel="Elegir distribución de cotizaciones" className="!h-10 !rounded-none" />
          </>}
          createAction={canPerform('SALES_QUOTES', 'create') && (
              <Button onClick={handleAddEstimate} data-toolbar-role="primary" className="bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 shadow-xl shadow-primary/20 border border-primary/20">
                <Plus className="size-4" /> Nueva Cotización
              </Button>
          )}
        />
        {kanbanMode ? (
          <EstimacionesKanban
            data={data}
            onViewDetail={(est) => { setDetailEstimate(null); setEditingId(est.id); }}
            canEdit={canPerform('SALES_QUOTES', 'edit')}
          />
        ) : (
        <EditableDataTable preferenceKey="sales.estimates"
          data={filteredData}
          pagination={pagination}
          columns={columns}
          showColumnVisibility={false}
          applySavedColumnVisibility
          showSelection={false}
          onRowUpdate={handleUpdate}
          onRowClick={(row) => setDetailEstimate(row)}
          highlightedRowId={highlightedAlertId}
          actionsWidth="w-32"
          fitContent
          layoutMode={layoutMode}
          showHorizontalControls
          verticalScroll
          actions={(row) => (
            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 pr-1 xl:min-w-max xl:flex-nowrap" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
              <WhatsAppActionButton
                phone={resolveCustomerPhone(row.customerId, row.customer, customers, row.customCustomerPhone)}
                documentLabel="cotización"
                onSend={() => handleWhatsApp(row)}
              />
              <SalesActionTooltip label="Abrir cotización"><Button type="button" variant="ghost" aria-label={`Ver cotización ${row.number || `sin número · ${row.id.slice(0, 8)}`}`} size="icon" className={actionButtonClass} onClick={() => setDetailEstimate(row)}>
                <Eye className={actionIconClass} />
              </Button></SalesActionTooltip>
              {/* Mismo juego de iconos en todas las filas: solo un borrador se puede anular (regla del backend). */}
              {canPerform('SALES_QUOTES', 'cancel') && (() => {
                const status = normalizeEstimateStatus(row.status);
                const canCancel = status === 'DRAFT';
                const reason = status === 'CANCELLED' ? 'La cotización ya está anulada' : 'Solo se pueden anular cotizaciones en borrador';
                return (
                  <SalesActionTooltip label={canCancel ? 'Anular cotización' : reason}><Button type="button" aria-label={`Anular cotización ${row.number || `sin número · ${row.id.slice(0, 8)}`}`} aria-disabled={!canCancel} variant="ghost" size="icon" className={cn(actionButtonClass, !canCancel && 'cursor-not-allowed opacity-35')} onClick={() => { if (canCancel) setPendingCancelId(row.id); else toast.info(reason); }}>
                    <Ban className={actionIconClass} />
                  </Button></SalesActionTooltip>
                );
              })()}
            </div>
          )}
        />
        )}
      </div>

      <SalesDocumentDetailSheet
        key={detailEstimate?.id || 'estimate-detail'}
        document={detailEstimate ? buildEstimatePanel(detailEstimate) : null}
        entity="ESTIMATE"
        open={Boolean(detailEstimate)}
        onClose={() => setDetailEstimate(null)}
        onOpenDocument={() => {
          if (!detailEstimate) return;
          setDetailEstimate(null);
          setEditingId(detailEstimate.id);
        }}
        extraActions={detailEstimate ? <>
          <WhatsAppActionButton
            phone={resolveCustomerPhone(detailEstimate.customerId, detailEstimate.customer, customers, detailEstimate.customCustomerPhone)}
            documentLabel="cotización"
            onSend={() => handleWhatsApp(detailEstimate)}
            showLabel
          />
          {canPerform('SALES_QUOTES', 'edit') && !detailEstimate.number && normalizeEstimateStatus(detailEstimate.status) === 'DRAFT' && <Button type="button" variant="outline" disabled={issuingId === detailEstimate.id} onClick={() => void issueEstimate(detailEstimate)}>Emitir cotización</Button>}
          {canPerform('SALES_QUOTES', 'convert') && normalizeEstimateStatus(detailEstimate.status) === 'DRAFT' && <SalesActionTooltip label="Enviar cotización a orden de venta"><Button type="button" className="rounded-xl bg-primary text-primary-foreground" aria-label="Enviar cotización a orden de venta" disabled={convertingId === detailEstimate.id} onClick={() => { const estimate = detailEstimate; setDetailEstimate(null); void handleConvertToOrder(estimate); }}><ArrowRightCircle className="mr-2 size-4" />Crear orden</Button></SalesActionTooltip>}
          {canPerform('SALES_QUOTES', 'convert') && ['DRAFT', 'APPROVED'].includes(normalizeEstimateStatus(detailEstimate.status)) && <>
            <Button type="button" variant="outline" className="rounded-xl" disabled={convertingId === detailEstimate.id} onClick={() => { const estimate = detailEstimate; setDetailEstimate(null); void handleConvertEstimateDirect(estimate, false); }}><FileText className="mr-2 size-4" />Facturar</Button>
            <SalesActionTooltip label={hasOpenCash ? 'Enviar cotización a Caja' : 'No hay una caja abierta en esta sucursal'}><Button type="button" variant="outline" aria-label="Enviar cotización a Caja" className={cn('rounded-xl', !hasOpenCash && 'cursor-not-allowed opacity-50')} disabled={convertingId === detailEstimate.id || !hasOpenCash} onClick={() => { const estimate = detailEstimate; setDetailEstimate(null); void handleConvertEstimateDirect(estimate, true); }}><Inbox className="mr-2 size-4" />Caja</Button></SalesActionTooltip>
          </>}
          {canPerform('SALES_QUOTES', 'cancel') && normalizeEstimateStatus(detailEstimate.status) === 'DRAFT' && <Button type="button" variant="outline" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" onClick={() => { setDetailEstimate(null); setPendingCancelId(detailEstimate.id); }}><Ban className="mr-2 size-4" />Anular</Button>}
        </> : undefined}
        onDownloadPdf={canPerform('SALES_QUOTES', 'export') ? (format, _scope, _filter, options) => { if (detailEstimate) void handleExportPDF(detailEstimate, format, options); } : undefined}
      />

      <ConfirmDialog
        open={pendingCancelId !== null}
        onOpenChange={(open) => { if (!open) { setPendingCancelId(null); setCancelReason(''); setCancelReasonAttempted(false); } }}
        title={"¿Cancelar cotización?"}
        description="La cotización quedará cancelada y ya no podrá enviarse a una orden de venta. El registro se conservará en el historial."
        confirmLabel="Cancelar cotización"
        variant="destructive"
        loading={cancelLoading}
        children={<RequiredReasonField id="estimate-cancel-reason" label="Motivo de cancelación" value={cancelReason} onChange={setCancelReason} attempted={cancelReasonAttempted} disabled={cancelLoading} />}
        onConfirm={async () => {
          if (!canPerform('SALES_QUOTES', 'cancel')) return;
          if (!pendingCancelId) return;
          if (!cancelReason.trim()) { setCancelReasonAttempted(true); return false; }
          const cancelToastId = toast.loading('Cancelando cotización...');
          try {
            setCancelLoading(true);
            await estimatesService.cancel(pendingCancelId, cancelReason.trim());
            toast.success('Cotización cancelada', { id: cancelToastId });
            clearSalesEditorDraft(salesDraftStorageKey);
            localDraftRef.current = null;
            localDocRef.current = null;
            setEditingId(null);
            onRefresh();
          } catch (error: any) {
            toast.error(error?.response?.data?.message || error?.message || 'No se pudo cancelar la cotización', { id: cancelToastId });
          } finally {
            setCancelLoading(false);
            setPendingCancelId(null);
          }
        }}
      />
    </div>
  );
}
