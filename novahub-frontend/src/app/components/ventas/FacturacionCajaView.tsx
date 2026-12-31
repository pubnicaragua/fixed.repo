import { Table } from "@/app/components/ui/table";
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import {
  Calculator, Plus, Trash2, Loader2, Receipt, Search,
  CreditCard, Clock, CircleHelp, ShoppingCart, List, LayoutGrid,
  AlertCircle, Bluetooth, Coins, Settings2, Store, MapPin, BellRing, RefreshCw, CheckCircle2, Ban, Download, FileText, Upload, ArrowLeftRight,
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { useDirectCancellation } from './useDirectCancellation';
import { Button } from '../ui/button';
import { safeGetItem, safeSetItem } from '../../services/safe-storage';
import { Badge } from '../ui/badge';
import { Input, MIN_DECIMAL_QUANTITY, QuantityInput } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { toast } from '@/app/services/toast';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../ui/dialog';
import { toastInsufficientStock } from '../../utils/stockAlert';
import { Switch } from '../ui/switch';
import { GuidedTour, type GuidedTourStep } from '../ui/GuidedTour';
import { ProductThumbnail } from '../ui/ProductImage';
import { Combobox } from '../ui/Combobox';
import { useCurrency } from '../../contexts/CurrencyContext';
import { printThermalPaymentTicket } from '../../utils/thermalPaymentTicket';
import { useAuth } from '../../contexts/AuthContext';
import { useNotificationDomainRefresh } from '../../hooks/useNotificationDomainRefresh';
import { useSalesIntegrationPolicy } from '../../hooks/useSalesIntegrationPolicy';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { useQueryClient } from '@tanstack/react-query';
import { cn } from '../ui/utils';
import { buildSalesPdfFileName } from '../../utils/exportFileNames';
import { customerMatchesSearch, getCustomerDisplayName, getCustomerPickerDescription } from '../../utils/customer-display';
import { formatCivilDateTime, formatDateOnly } from '../../utils/dateFormat';
import {
  cajaService,
  type CashRegister,
  type PosProduct,
  type PosProductVariant,
  type PosCustomer,
  type PosInvoice,
  type PosInvoiceItem,
  type PosPaymentLine,
  type CashRegisterSession,
  type CashRegisterAvailability,
  type PosWarehouseOption,
  type PotentialDuplicateSale,
  type BranchProductAvailability,
  type CreatePosHoldDto,
  type PosHoldItemInput,
  type InvoiceCashQueue,
  type CashQueueDocument,
  consumeInvoiceCashQueueEvents,
} from '../../services/caja.service';
import { invoicesService } from '../../services/ventas.service';
import { VariantPickerModal } from './VariantPickerModal';
import { AdministrarCajasModal } from './caja/AdministrarCajasModal';
import { BranchAvailabilityModal, type HoldReservationSelection } from './caja/BranchAvailabilityModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RequiredReasonField } from '../ui/RequiredReasonField';
import { brandingService } from '../../services/branding.service';
import { createIdempotencyKey } from '../../services/api';
import { Skeleton as BoneyardSkeleton } from 'boneyard-js/react';
import { priceListsService, type PriceList } from '../../services/price-lists.service';
import { PriceMissingBadge, SalesLinePriceListSelect } from './SalesLinePriceListSelect';
import { formatSalesAmount, getConfiguredPriceForVariant, getMissingSalesPriceMessage, hasSalesProductPriceListConflict, hasSalesProductPriceListConflicts, sameSalesId, unwrapSalesPriceListMatrix } from '../../utils/salesPriceList';
import { getLegacySalesExtraCostFields, getSalesExtraChargesAmount, getSalesExtraChargesPayload, normalizeSalesExtraCharges, type SalesExtraChargeLine } from '../../utils/salesCharges';
import { getSalesInvoiceStatusColor } from '../../utils/salesStatus';
import { PaymentWithholdingFields } from './PaymentWithholdingFields';
import { computeWithholding, displayedLineAmount, storedFromDisplayedAmount, emptyWithholding, isWithholdingActive, splitWithheld, withWithholdingLine, WITHHOLDING_METHOD, type WithholdingConfig } from '../../utils/paymentWithholding';
import { isBankPaymentMethod, requiresPaymentReference, isCardPaymentMethod, calculateCardCommission, formatCommissionPercent } from '../../utils/paymentMethods';
import { getPdfDesign, generateEstimatePDF, renderCuratedTemplateToPdf } from '../../utils/pdfGenerator';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { renderPdfTemplateToPdf } from '../../utils/pdf-template-renderer';
import { createDefaultTemplateDefinition, sanitizeTemplateDefinition } from '../../services/pdf-template-definition';
import { getPdfTemplateLogo } from '../../utils/pdfGenerator';
import { formatPdfVariantAttributes } from '../../utils/pdf-line-details';
import { SalesAccountingLegend } from './SalesAccountingLegend';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { CurrencySelector } from '../ui/CurrencySelector';
import { SalesWarehouseStockHint } from './SalesWarehouseStockHint';
import { SalesOtherLocationsDialog } from './SalesOtherLocationsDialog';
import { UnifiedItemPicker, type UnifiedPickSelection } from './UnifiedItemPicker';
import { useSalesPricingDefaults, useSimplifiedPosDesign, useUnifiedSalesForm } from '../../hooks/useUnifiedSalesForm';
import { usePosCashOptions } from '../../hooks/usePosCashOptions';
import { MovimientoManualModal } from './caja/MovimientoManualModal';
import { HistorialFacturasCajaDialog } from './caja/HistorialFacturasCajaDialog';
import { getAvailableSalesStock, getSalesStockOptionLabel } from '../../utils/sales-stock';
import type { SalesCatalogItem } from './SalesProductPicker';
import { getCustomerFavorAmount, getMaximumCustomerFavorToApply } from '../../utils/customerBalance';
import { allocatePaymentLinesToBalance, cashCoversPaymentChange, getPaymentChangeBase, getPaymentLinesDocumentAmount, getPaymentTotalBaseForSettlement, roundPaymentAmount } from '../../utils/paymentSettlement';
import { splitFavorSurplus } from '../../utils/customerFavor';
import { CustomerFavorPanel, useCustomerFavorSurplus } from './CustomerFavorPanel';
import { useLoggedInSellerId } from '../../hooks/useLoggedInSellerId';
import { formatCustomerPhoneForDisplay } from '../../utils/customer-data';
import { VoiceSaleComposer } from './VoiceSaleComposer';
import { SalesImportWizard } from './importacion/SalesImportWizard';
import { formatQuantityNumber, getCurrencyDecimalPlaces } from '../../utils/currency';
import { firstReadable } from '../../utils/displayText';
import { useSingleFlight } from '../../hooks/useSingleFlight';
import { favorTerms } from '../../utils/favorTerminology';

interface CartItem extends PosInvoiceItem {
  productId: string;
  productCode?: string | null;
  variantId?: string;
  lineTotal: number;
  taxRate: number;
  discount: number;
  irRate?: number;
  irTaxId?: string | null;
  priceListId?: string;
  priceMissing?: boolean;
  variant?: { id?: string | null; sku?: string | null; name?: string | null; attributes?: Array<{ attributeId?: string; attributeName?: string; value?: string }> } | null;
}

type PricingMode = 'global' | 'individual';

interface CartSession {
  cart: CartItem[];
  selectedCustomerId: string | undefined;
  emitDate: string;
  discountPercent: number;
  extraCharges: SalesExtraChargeLine[];
  deliveryDescription: string;
  deliveryAmount: number;
  selectedWarehouseId: string;
  includeTax: boolean;
  pricingMode: PricingMode;
}

interface PosDraftStorage {
  version: 1;
  branchId?: string;
  selectedRegisterId: string;
  selectedWarehouseId: string;
  selectedCustomerId?: string;
  selectedPriceListId: string;
  emitDate: string;
  discountPercent: number;
  extraCharges: SalesExtraChargeLine[];
  deliveryDescription: string;
  deliveryAmount: number;
  includeTax: boolean;
  pricingMode: PricingMode;
  catalogItemFilter: CatalogItemFilter;
  cart: CartItem[];
  sessions: Record<string, CartSession>;
}

interface InvoiceSummary {
  subtotal: number;
  tax: number;
  discount: number;
  ir: number;
  extraCost: number;
  delivery: number;
  total: number;
}

type CatalogViewMode = 'list' | 'catalog';
type CatalogItemFilter = 'ALL' | 'PRODUCT' | 'SERVICE';
type CatalogAvailabilityFilter = 'ALL' | 'AVAILABLE' | 'EMPTY';

const CATALOG_VIEW_STORAGE_KEY = 'novahub-pos-catalog-view';
const POS_SHOW_AVAILABILITY_KEY = 'novahub-pos-show-availability';
const POS_DRAFT_STORAGE_PREFIX = 'novahub-pos-draft:';

function getPosDraftStorageKey(userId?: string | null, tenantId?: string | null) {
  return `${POS_DRAFT_STORAGE_PREFIX}${tenantId || 'tenant'}:${userId || 'user'}`;
}

function readPosDraft(storageKey: string): PosDraftStorage | null {
  try {
    const parsed = JSON.parse(safeGetItem(storageKey) || 'null') as Partial<PosDraftStorage> | null;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.cart)) return null;
    return {
      version: 1,
      branchId: typeof parsed.branchId === 'string' ? parsed.branchId : undefined,
      selectedRegisterId: typeof parsed.selectedRegisterId === 'string' ? parsed.selectedRegisterId : '',
      selectedWarehouseId: typeof parsed.selectedWarehouseId === 'string' ? parsed.selectedWarehouseId : '',
      selectedCustomerId: typeof parsed.selectedCustomerId === 'string' ? parsed.selectedCustomerId : undefined,
      selectedPriceListId: typeof parsed.selectedPriceListId === 'string' ? parsed.selectedPriceListId : '',
      emitDate: typeof parsed.emitDate === 'string' ? parsed.emitDate : getTodayInputDate(),
      discountPercent: Number(parsed.discountPercent || 0),
      extraCharges: Array.isArray(parsed.extraCharges) ? parsed.extraCharges : [],
      deliveryDescription: typeof parsed.deliveryDescription === 'string' ? parsed.deliveryDescription : '',
      deliveryAmount: Number(parsed.deliveryAmount || 0),
      includeTax: parsed.includeTax !== false,
      pricingMode: parsed.pricingMode === 'individual' ? 'individual' : 'global',
      catalogItemFilter: parsed.catalogItemFilter === 'PRODUCT' || parsed.catalogItemFilter === 'SERVICE' ? parsed.catalogItemFilter : 'ALL',
      cart: parsed.cart as CartItem[],
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions as Record<string, CartSession> : {},
    };
  } catch {
    return null;
  }
}

function getInitialCatalogView(): CatalogViewMode {
  try {
    return localStorage.getItem(CATALOG_VIEW_STORAGE_KEY) === 'catalog' ? 'catalog' : 'list';
  } catch {
    return 'list';
  }
}

function getInitialShowAvailability(): boolean {
  try {
    return localStorage.getItem(POS_SHOW_AVAILABILITY_KEY) === '1';
  } catch {
    return false;
  }
}

const GENERAL_CUSTOMER_SELECT_VALUE = '__general_customer__';
const GENERAL_CUSTOMER_NAME = 'Cliente General';
const MIN_DISCOUNT_PERCENT = 0;
const MAX_DISCOUNT_PERCENT = 100;
// IVA general vigente para ventas en Nicaragua. Se usa como regla de cálculo
// del POS; no depende de un porcentaje guardado en el catálogo del producto.
const NICARAGUA_IVA_RATE = 15;

type PaymentCurrency = 'NIO' | 'USD';

async function printPosTicket(invoice: PosInvoice, cart: CartItem[], payments: PosPaymentLine[], currency: PaymentCurrency, exchangeRate: number, companyName: string, companyLogo?: string) {
  const win = window.open('', '_blank', 'width=420,height=700');
  if (!win) return;
  const targetKey = 'ventas.cash-ticket';
  try {
    const design = await getPdfDesign(targetKey);
    const settings = { ...(design?.settings || {}), companyName: design?.settings?.companyName || companyName, paperSize: design?.settings?.paperSize || 'ROLL-80', orientation: 'portrait' as const };
    const safeRate = currency === 'USD' ? Math.max(1, Number(exchangeRate) || 1) : 1;
    const money = (value: number) => `${currency === 'USD' ? '$' : 'C$'} ${formatSalesAmount(value)}`;
    const paymentLabel = (method: PosPaymentLine['method']) => method === 'CASH' ? 'Efectivo' : method === 'CARD' ? 'Tarjeta' : method === 'CHECK' ? 'Cheque' : method === 'CUSTOMER_BALANCE' ? favorTerms().Term : method === 'WITHHOLDING' ? 'Retención' : 'Transferencia';
    const paidDisplay = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const paidLocal = paidDisplay * safeRate;
    const changeLocal = Math.max(0, paidLocal - Number(invoice.total));
    const paymentSummary = payments.length
      ? payments.map(payment => `${paymentLabel(payment.method)} ${payment.currency === 'USD' ? '$' : 'C$'} ${formatSalesAmount(Number(payment.amount || 0))}`).join(' · ')
      : 'Saldo a crédito';
    const itemRows = cart.map(item => {
      return {
        description: item.description,
        quantity: item.quantity,
        unitPrice: money(Number(item.unitPrice || 0) / safeRate),
        total: money(Number(item.lineTotal || 0) / safeRate),
      };
    });
    const extraChargeRows = normalizeSalesExtraCharges(invoice).filter(charge => charge.amount > 0).map(charge => ({ description: charge.description || 'Coste extra', quantity: '', unitPrice: '', total: money(Number(charge.amount) / safeRate) }));
    const deliveryAmount = Number(invoice.deliveryAmount || 0);
    if (deliveryAmount > 0) extraChargeRows.push({ description: invoice.deliveryDescription || 'Delivery', quantity: '', unitPrice: '', total: money(deliveryAmount / safeRate) });
    const rows = [...itemRows, ...extraChargeRows];
    const documentDate = formatDateOnly(invoice.date || new Date());
    const settingsLogo = getPdfTemplateLogo(settings, companyLogo, targetKey);
    const ticketData = {
      company: { name: settings.companyName || companyName, slogan: settings.slogan, fiscalInfo: settings.fiscalInfo, address: settings.address, phone: settings.phone, email: settings.email, logo: settingsLogo },
      logo: settingsLogo,
      document: { title: 'COMPROBANTE DE VENTA', number: invoice.number, date: documentDate, meta: `Factura: ${invoice.number} · Caja: ${invoice.register?.code || 'N/D'} · ${documentDate}`, notes: `Pago: ${paymentSummary || 'Sin detalle'} · Cambio / vuelto: C$ ${formatSalesAmount(changeLocal)}` },
      customer: { name: invoice.customer?.name || invoice.customCustomerName || GENERAL_CUSTOMER_NAME, phone: invoice.customer?.phone || '' },
      party: { name: invoice.customer?.name || invoice.customCustomerName || GENERAL_CUSTOMER_NAME },
      rows,
      items: rows,
      totals: { subtotal: money(Number(invoice.subtotal || 0) / safeRate), discount: money(Number(invoice.discountAmount || 0) / safeRate), tax: money(Number(invoice.taxAmount || 0) / safeRate), total: money(Number(invoice.total || 0) / safeRate) },
      tableColumns: [
        { id: 'description', label: 'Descripción', token: 'description', width: 35, align: 'left' as const },
        { id: 'quantity', label: 'Cant.', token: 'quantity', width: 15, align: 'right' as const },
        { id: 'unitPrice', label: 'Precio', token: 'unitPrice', width: 24, align: 'right' as const },
        { id: 'total', label: 'Total', token: 'total', width: 26, align: 'right' as const },
      ],
    };
    const definition = sanitizeTemplateDefinition(design?.layoutZones?.definition || createDefaultTemplateDefinition(targetKey, settings), targetKey, settings);
    const fileName = `factura_${invoice.number || 'sin_numero'}.pdf`;
    const { blob } = settings.curatedTemplateSelection
      ? await renderCuratedTemplateToPdf({ targetKey, data: ticketData, fileName, save: false, format: 'roll-80' })
      : await renderPdfTemplateToPdf({ definition, settings, targetKey, data: ticketData, fileName, save: false });
    const pdfUrl = URL.createObjectURL(blob);
    win.location.replace(pdfUrl);
    let didPrint = false;
    const print = () => {
      if (didPrint) return;
      didPrint = true;
      try { win.focus(); win.print(); } catch { /* el usuario puede imprimir desde el visor del PDF */ }
    };
    win.addEventListener('load', print, { once: true });
    window.setTimeout(print, 900);
    window.setTimeout(() => URL.revokeObjectURL(pdfUrl), 60_000);
  } catch (error) {
    win.close();
    toast.error(error instanceof Error ? error.message : 'No se pudo preparar el ticket de caja');
  }
}
const POS_TOUR_STEPS: GuidedTourStep[] = [
  {
    target: '[data-tour="pos-register"]',
    title: '1. Selecciona la caja operativa',
    description: 'Toda factura debe registrarse en una caja. Elige la caja donde estás atendiendo para que el ingreso, el movimiento de caja y la contabilidad queden relacionados correctamente.',
    tip: 'Si no aparece ninguna opción, primero debes crear o habilitar una caja desde el módulo de Caja.',
    placement: 'bottom',
  },
  {
    target: '[data-tour="pos-customer"]',
    title: '2. Identifica al cliente',
    description: 'Selecciona un cliente registrado cuando necesites conservar su historial y saldo. Para una venta rápida sin datos específicos, puedes dejar “Cliente General”.',
    tip: 'Usar un cliente registrado facilita después consultar facturas, pagos y cuentas pendientes.',
    placement: 'bottom',
  },
  {
    target: '[data-tour="pos-date"]',
    title: '3. Confirma la fecha de emisión',
    description: 'Esta fecha se guardará como la fecha oficial de la venta y se utilizará en los reportes financieros y contables.',
    tip: 'Normalmente se utiliza la fecha de hoy. Cámbiala solamente cuando estés registrando una operación autorizada de otra fecha.',
    placement: 'bottom',
  },
  {
    target: '[data-tour="pos-catalog"]',
    title: '4. Agrega productos desde el catálogo',
    description: 'Busca por código o nombre y presiona “Agregar”. Puedes agregar varios productos; si agregas el mismo nuevamente, aumentará su cantidad en la factura.',
    tip: 'El precio mostrado proviene del catálogo de inventario. Verifica que productos, precios e IVA estén configurados antes de facturar.',
    placement: 'right',
  },
  {
    target: '[data-tour="pos-cart"]',
    title: '5. Revisa el detalle de la factura',
    description: 'Aquí puedes cambiar cantidades, comprobar precios y eliminar líneas antes de cobrar. El subtotal se recalcula automáticamente con cada ajuste.',
    tip: 'Revisa cuidadosamente el detalle antes de emitir: después de facturar, las correcciones deben manejarse mediante los procesos de devolución o nota de crédito.',
    placement: 'right',
  },
  {
    target: '[data-tour="pos-summary"]',
    title: '6. Comprueba descuento, IVA y total',
    description: 'Aplica un descuento porcentual si corresponde. El sistema calcula el IVA según la tasa configurada en cada producto y muestra el total final en córdobas (C$).',
    tip: 'El descuento afecta el subtotal. El IVA no se escribe manualmente aquí: se toma de la configuración del producto.',
    placement: 'left',
  },
  {
    target: '[data-tour="pos-pay"]',
    title: '7. Cobra y emite la factura',
    description: 'Cuando todo esté correcto, presiona “Pagar y Emitir Factura”. El sistema registrará la venta y alimentará los movimientos financieros, de caja y contabilidad.',
    tip: 'El botón solo se habilita cuando agregas al menos un producto y existe una caja seleccionada.',
    placement: 'left',
  },
  {
    target: '[data-tour="pos-history"]',
    title: '8. Verifica la operación en el historial',
    description: 'Después de emitir, la factura aparecerá aquí con su número, cliente, fecha, estado y total. El historial cambia cuando seleccionas otra caja.',
    tip: 'Ya conoces el flujo completo. Puedes volver a abrir esta guía cuando quieras desde el icono de ayuda.',
    placement: 'left',
  },
];

function getTodayInputDate() {
  return new Date().toISOString().split('T')[0];
}

function formatInvoiceDate(date: string, createdAt?: string | null) {
  return formatCivilDateTime(date, createdAt);
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function isQueueDocumentCollectible(queue: InvoiceCashQueue) {
  const document = queue.invoice || queue.creditNote;
  if (!document) return false;
  const status = String(document.status || '').toUpperCase();
  if (['PAID', 'CANCELLED', 'CREDIT', 'VOIDED'].includes(status)) return false;
  const balance = Number(document.balance);
  return !Number.isFinite(balance) || balance > 0.005;
}

function calculateLineTotal(quantity: number, unitPrice: number) {
  return quantity * unitPrice;
}

function normalizeCatalogTaxRatePercent(value: unknown) {
  const rate = Math.max(0, Number(value || 0));
  return rate > 0 && rate <= 1 ? rate * 100 : rate;
}

function calculateIndividualLineTotal(item: CartItem) {
  const gross = Number(item.quantity || 0) * Number(item.unitPrice || 0);
  const discount = gross * Number(item.discount || 0) / 100;
  const taxable = Math.max(0, gross - discount);
  const tax = taxable * Number(item.taxRate || 0) / 100;
  return taxable + tax;
}

function normalizeQuantity(value: string, fallback: number) {
  const quantity = Number(value);
  return Number.isFinite(quantity) && quantity >= MIN_DECIMAL_QUANTITY ? quantity : fallback;
}

function normalizeDiscountPercent(value: string) {
  const discount = Number(value);
  if (!Number.isFinite(discount)) return MIN_DISCOUNT_PERCENT;
  return Math.min(Math.max(discount, MIN_DISCOUNT_PERCENT), MAX_DISCOUNT_PERCENT);
}

function calculateInvoiceSummary(
  cart: CartItem[],
  discountPercent: number,
  includeTax: boolean,
  pricingMode: PricingMode = 'global',
  extraCostAmount = 0,
  deliveryAmount = 0,
): InvoiceSummary {
  const additionalCharges = Math.max(0, Number(extraCostAmount || 0)) + Math.max(0, Number(deliveryAmount || 0));
  const subtotal = cart.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0);
  if (pricingMode === 'individual') {
    const discount = cart.reduce((sum, item) => {
      const gross = Number(item.quantity || 0) * Number(item.unitPrice || 0);
      return sum + gross * Number(item.discount || 0) / 100;
    }, 0);
    const tax = cart.reduce((sum, item) => {
      const gross = Number(item.quantity || 0) * Number(item.unitPrice || 0);
      const taxable = Math.max(0, gross - gross * Number(item.discount || 0) / 100);
      return sum + taxable * Number(item.taxRate || 0) / 100;
    }, 0);
    return { subtotal, tax, discount, ir: 0, extraCost: Math.max(0, Number(extraCostAmount || 0)), delivery: Math.max(0, Number(deliveryAmount || 0)), total: subtotal + tax - discount + additionalCharges };
  }
  const discount = subtotal * (discountPercent / 100);
  const taxableSubtotal = cart.filter((item) => item.itemType !== 'SERVICE' || Number(item.taxRate || 0) > 0)
    .reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0);
  const taxableAfterDiscount = Math.max(0, taxableSubtotal - taxableSubtotal * discountPercent / 100);
  const tax = includeTax ? taxableAfterDiscount * (NICARAGUA_IVA_RATE / 100) : 0;
  return {
    subtotal,
    tax,
    discount,
    ir: 0,
    extraCost: Math.max(0, Number(extraCostAmount || 0)),
    delivery: Math.max(0, Number(deliveryAmount || 0)),
    total: subtotal + tax - discount + additionalCharges,
  };
}

function buildInvoiceItems(cart: CartItem[]): PosInvoiceItem[] {
  return cart.map((item) => ({
    productId: item.productId,
    itemType: item.itemType,
    variantId: item.itemType === 'SERVICE' ? undefined : item.variantId,
    description: item.description,
    commercialNoteSnapshot: item.commercialNoteSnapshot || null,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    priceListId: item.priceListId,
    taxRate: item.taxRate,
    discount: item.discount,
    irRate: 0,
    irTaxId: null,
    warehouseId: item.itemType === 'SERVICE' ? undefined : item.warehouseId,
  }));
}

function getInvoiceCustomerName(invoice: PosInvoice) {
  return invoice.customer?.name || invoice.customCustomerName || GENERAL_CUSTOMER_NAME;
}

interface FacturacionCajaViewProps {
  onNavigateToControlCaja?: (registerId?: string) => void;
  branchId?: string;
  employees?: Array<{ id: string; name?: string; firstName?: string; lastName?: string }>;
}

export function FacturacionCajaView({ onNavigateToControlCaja, branchId, employees = [] }: FacturacionCajaViewProps) {
  const guard = useSingleFlight();
  const { formatConvertedAmount: formatCurrency, formatExplicitAmount, displayCurrency, baseCurrency, exchangeRate: globalRate, convertBetweenCurrencies, toBaseAmount } = useCurrency();
  const { user, canPerform } = useAuth();
  const salesIntegrationQuery = useSalesIntegrationPolicy();
  const salesGeneralSettingsQuery = useSalesGeneralSettings();
  const allowCreditWithoutCustomerLimit = salesGeneralSettingsQuery.data?.allowCreditWithoutCustomerLimit === true;
  const salesAccountingRequired = salesIntegrationQuery.data?.accountingRequired ?? true;
  const salesFinanceEnabled = salesIntegrationQuery.data?.financeEnabled ?? true;
  const voiceDictationEnabled = salesGeneralSettingsQuery.data?.voiceDictationEnabled === true;
  const loggedInSellerId = useLoggedInSellerId();
  const canCreatePosInvoice = canPerform('RETAIL_POS', 'create');
  const canImportPosInvoices = canPerform('RETAIL_POS', 'read') && canPerform('RETAIL_POS', 'import');
  const canViewPosOtherLocations = canPerform('RETAIL_POS', 'viewOtherLocations');
  const canPayPos = canCreatePosInvoice && canPerform('RETAIL_POS', 'pay');
  const canPayPosQueue = canPerform('RETAIL_POS', 'pay');
  const canClaimPosQueue = canPerform('RETAIL_POS', 'claim');
  const canReleasePosQueue = canPerform('RETAIL_POS', 'release');
  const canReconcilePosQueue = canPerform('RETAIL_POS', 'reconcile');
  const canRequestInvoiceCancellation = canPerform('SALES_INVOICES', 'cancel');
  const directCancellation = useDirectCancellation();
  const [cancelInvoiceTarget, setCancelInvoiceTarget] = useState<PosInvoice | null>(null);
  const [cancelInvoiceReason, setCancelInvoiceReason] = useState('');
  const [cancelInvoiceReasonAttempted, setCancelInvoiceReasonAttempted] = useState(false);
  const [cancelInvoiceLoading, setCancelInvoiceLoading] = useState(false);
  const [cancellationRequestedIds, setCancellationRequestedIds] = useState<string[]>([]);
  const canCreatePosHold = canPerform('RETAIL_POS', 'create');
  const canManagePosRegisters = canPerform('RETAIL_CASH_CONTROL', 'manage');
  const canOpenRegisterManager = canManagePosRegisters
    || canPerform('RETAIL_CASH_CONTROL', 'create')
    || canPerform('RETAIL_CASH_CONTROL', 'edit')
    || canPerform('RETAIL_CASH_CONTROL', 'deactivate');
  // El comprobante se genera localmente después de un cobro POS exitoso.
  // Todo usuario que puede cobrar debe poder imprimir su voucher/ticket,
  // aunque su rol granular no tenga el flag histórico `print`.
  const canPrintPos = canPayPos || canPayPosQueue || canPerform('RETAIL_POS', 'print');
  const queryClient = useQueryClient();
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [manageCajasOpen, setManageCajasOpen] = useState(false);
  const [salesImportOpen, setSalesImportOpen] = useState(false);
  const [registerAvailability, setRegisterAvailability] = useState<CashRegisterAvailability | null>(null);
  const [warehouseOptions, setWarehouseOptions] = useState<PosWarehouseOption[]>([]);
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<PosInvoice[]>([]);
  const [exportingInvoiceId, setExportingInvoiceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const checkoutIdempotencyKey = useRef<string | null>(null);

  const handleExportInvoicePDF = async (inv: PosInvoice, format: PdfDownloadFormat = 'configured') => {
    setExportingInvoiceId(inv.id);
    try {
      let fullInvoice: any = inv;
      if (!inv.items || inv.items.length === 0) {
        if (createdInvoice?.id === inv.id && createdTicketCart.length > 0) {
          fullInvoice = { ...inv, items: createdTicketCart };
        } else {
          fullInvoice = await invoicesService.getById(inv.id);
        }
      }
      await generateEstimatePDF({
        estimate: fullInvoice,
        tenantName: companyName || user?.sessionBranding?.name || user?.clientTenant?.name || user?.tenantName || 'NovaHub',
        formatAmount: (amount, currency, rate) => formatExplicitAmount(Number(amount || 0), currency, rate),
        tenantLogo: companyLogo || user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined,
        documentType: 'invoice',
        save: true,
        format,
      });
      toast.success(`Factura ${inv.number} exportada a PDF`);
    } catch (error: any) {
      toast.error(getErrorMessage(error, 'Error al exportar la factura'));
    } finally {
      setExportingInvoiceId(null);
    }
  };

  const handlePrintCreatedTicketBluetooth = async () => {
    if (!createdInvoice || !createdPaymentLines.length) return;
    setCreatedTicketPrinting(true);
    setCreatedTicketError('');
    const rate = Math.max(1, Number(createdExchangeRate) || 1);
    const rows = createdPaymentLines.map((payment) => {
      const sourceCurrency = payment.currency || createdPaymentCurrency;
      const amount = Number(payment.amount || 0);
      const normalizedAmount = sourceCurrency === createdPaymentCurrency ? amount : sourceCurrency === 'USD' ? amount * rate : amount / rate;
      const method = payment.method === 'CASH' ? 'Efectivo' : payment.method === 'CARD' ? 'Tarjeta' : payment.method === 'CHECK' ? 'Cheque' : payment.method === 'CUSTOMER_BALANCE' ? favorTerms().Term : payment.method === 'WITHHOLDING' ? 'Retención' : 'Transferencia';
      return { method, amount: normalizedAmount };
    });
    const receivedBase = createdPaymentLines.reduce((sum, payment) => sum + Number(payment.amount || 0) * ((payment.currency || createdPaymentCurrency) === 'USD' ? rate : 1), 0);
    const totalBase = Number(createdInvoice.total || 0) * (createdPaymentCurrency === 'USD' ? rate : 1);
    try {
      await printThermalPaymentTicket({
        number: createdInvoice.number,
        date: formatInvoiceDate(createdInvoice.date, createdInvoice.createdAt),
        customerName: getInvoiceCustomerName(createdInvoice),
        documentLabel: `Factura ${createdInvoice.number}`,
        amount: rows.reduce((sum, row) => sum + row.amount, 0),
        currency: createdPaymentCurrency,
        method: rows.map((row) => row.method).join(' / '),
        notes: [Number(createdInvoice.balance || 0) > 0.01 ? `Saldo a crédito: ${formatCurrency(Number(createdInvoice.balance), createdInvoice.currency)}` : '', `Total factura: ${formatCurrency(Number(createdInvoice.total))}`, receivedBase > totalBase ? `Cambio: ${formatCurrency((receivedBase - totalBase) / (createdPaymentCurrency === 'USD' ? rate : 1), createdPaymentCurrency)}` : ''].filter(Boolean).join(' · '),
        payments: rows,
      }, Number(createdTicketCopies));
      toast.success('Ticket enviado a la impresora.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo conectar con la impresora. Puedes reintentar o imprimir desde PDF.';
      setCreatedTicketError(message);
      toast.error(message);
    } finally {
      setCreatedTicketPrinting(false);
    }
  };

  const [selectedRegisterId, setSelectedRegisterId] = useState('');
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | undefined>(undefined);
  const [selectedSellerEmployeeId, setSelectedSellerEmployeeId] = useState<string>(loggedInSellerId || '');
  const [priceLists, setPriceLists] = useState<PriceList[]>([]);
  const [priceListItems, setPriceListItems] = useState<Array<{ priceListId: string; productId: string; variantId?: string | null; price: number; currency: string; exchangeRate: number; basePrice: number }>>([]);
  const [selectedPriceListId, setSelectedPriceListId] = useState('');
  const [emitDate, setEmitDate] = useState(getTodayInputDate());
  const [classicDiscountPercent, setDiscountPercent] = useState(0);
  const [extraCharges, setExtraCharges] = useState<SalesExtraChargeLine[]>([]);
  const [deliveryDescription, setDeliveryDescription] = useState('');
  const [deliveryAmount, setDeliveryAmount] = useState(0);
  const [classicPricingMode, setPricingMode] = useState<PricingMode>('global');
  const [irTaxId] = useState<string | null>(null);
  const [productSearch, setProductSearch] = useState('');
  const skipInitialProductSearchRef = useRef(false);
  const [catalogItemFilter, setCatalogItemFilter] = useState<CatalogItemFilter>('ALL');
  const [catalogAvailabilityFilter, setCatalogAvailabilityFilter] = useState<CatalogAvailabilityFilter>('AVAILABLE');
  const [catalogBrandFilter, setCatalogBrandFilter] = useState('all');
  const [catalogCategoryFilter, setCatalogCategoryFilter] = useState('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartSessionRevision, setCartSessionRevision] = useState(0);
  const [isSearching, setIsSearching] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [classicIncludeTax, setIncludeTax] = useState(true);
  // Caja simplificada: IVA y descuento salen de la preferencia del usuario (desmarcados por defecto).
  const simplifiedDesign = useSimplifiedPosDesign();
  // El selector de productos y servicios se elige aparte del diseño de la caja.
  const unifiedPicker = useUnifiedSalesForm();
  const posCashOptionsQuery = usePosCashOptions();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const pricingDefaults = useSalesPricingDefaults();
  const includeTax = simplifiedDesign ? pricingDefaults.applyTax : classicIncludeTax;
  const pricingMode: PricingMode = simplifiedDesign ? pricingDefaults.pricingMode : classicPricingMode;
  const discountPercent = simplifiedDesign ? (pricingDefaults.applyDiscount ? pricingDefaults.discountPercent : 0) : classicDiscountPercent;
  const [itemPickerOpen, setItemPickerOpen] = useState(false);
  const [catalogView, setCatalogView] = useState<CatalogViewMode>(getInitialCatalogView);
  const [showAvailabilityAction, setShowAvailabilityAction] = useState<boolean>(getInitialShowAvailability);
  const [showPayment, setShowPayment] = useState(false);
  const [mixedPaymentEnabled, setMixedPaymentEnabled] = useState(false);
  const [posCreditEnabled, setPosCreditEnabled] = useState(false);
  const [posCreditDueDate, setPosCreditDueDate] = useState('');
  const [paymentCurrency, setPaymentCurrency] = useState<PaymentCurrency>(displayCurrency);
  const [activeSession, setActiveSession] = useState<CashRegisterSession | null>(null);
  const favorSurplusEnabled = useCustomerFavorSurplus();
  const [payments, setPayments] = useState<PosPaymentLine[]>([{ method: 'CASH', amount: 0, currency: displayCurrency, exchangeRate: displayCurrency === baseCurrency ? 1 : globalRate }]);
  const [createdInvoice, setCreatedInvoice] = useState<PosInvoice | null>(null);
  const [createdTicketCart, setCreatedTicketCart] = useState<CartItem[]>([]);
  const [createdPaymentLines, setCreatedPaymentLines] = useState<PosPaymentLine[]>([]);
  const [createdExchangeRate, setCreatedExchangeRate] = useState(1);
  const [createdPaymentCurrency, setCreatedPaymentCurrency] = useState<PaymentCurrency>(displayCurrency);
  const [createdTicketCopies, setCreatedTicketCopies] = useState('1');
  const [createdTicketPrinting, setCreatedTicketPrinting] = useState(false);
  const [createdTicketError, setCreatedTicketError] = useState('');
  const [createdOperationLabel, setCreatedOperationLabel] = useState('Factura emitida correctamente');
  const [companyName, setCompanyName] = useState('Empresa');
  const [companyLogo, setCompanyLogo] = useState('');
  const [duplicateMatches, setDuplicateMatches] = useState<PotentialDuplicateSale[]>([]);
  const [cashQueue, setCashQueue] = useState<InvoiceCashQueue[]>([]);
  const [cashQueueOpen, setCashQueueOpen] = useState(false);
  const [cashQueueLoading, setCashQueueLoading] = useState(false);
  const [cashQueueError, setCashQueueError] = useState<string | null>(null);
  const [cashQueueLastSyncAt, setCashQueueLastSyncAt] = useState<Date | null>(null);
  const [cashQueueConnection, setCashQueueConnection] = useState<'CONNECTING' | 'LIVE' | 'RECONNECTING' | 'ERROR'>('CONNECTING');
  const cashQueueRequestRef = useRef<Promise<void> | null>(null);
  const cashQueueEnabledRef = useRef(false);
  const [queueInvoice, setQueueInvoice] = useState<InvoiceCashQueue | null>(null);
  const [queuePayments, setQueuePayments] = useState<PosPaymentLine[]>([]);
  const [withholding, setWithholding] = useState<WithholdingConfig>(emptyWithholding);
  const [queueWithholding, setQueueWithholding] = useState<WithholdingConfig>(emptyWithholding);
  const [queueMixedPaymentEnabled, setQueueMixedPaymentEnabled] = useState(false);
  const [queuePartialPaymentEnabled, setQueuePartialPaymentEnabled] = useState(false);
  const [queueSubmitting, setQueueSubmitting] = useState(false);
  const queueSubmittingRef = useRef(false);
  const [queueClaimingId, setQueueClaimingId] = useState<string | null>(null);
  const [queueReleasingId, setQueueReleasingId] = useState<string | null>(null);
  const [reconcilingQueue, setReconcilingQueue] = useState(false);
  const queueClaimingRef = useRef<string | null>(null);
  const queueReleasingRef = useRef<string | null>(null);
  const reconcilingQueueRef = useRef(false);
  const cartSessions = useRef<Map<string, CartSession>>(new Map());
  const selectedRegisterIdRef = useRef('');
  const selectedWarehouseIdRef = useRef('');
  const posDraftHydratedRef = useRef(false);
  const posDraftStorageKey = useMemo(
    () => getPosDraftStorageKey(user?.id, user?.tenantId),
    [user?.id, user?.tenantId],
  );

  useEffect(() => {
    if (loggedInSellerId && !selectedSellerEmployeeId) setSelectedSellerEmployeeId(loggedInSellerId);
  }, [loggedInSellerId, selectedSellerEmployeeId]);

  useEffect(() => {
    selectedRegisterIdRef.current = selectedRegisterId;
  }, [selectedRegisterId]);

  useEffect(() => {
    selectedWarehouseIdRef.current = selectedWarehouseId;
  }, [selectedWarehouseId]);

  const getQueueDocument = (queue: InvoiceCashQueue): CashQueueDocument | null => queue.invoice || queue.creditNote || null;

  const normalizedExtraCharges = useMemo(
    () => getSalesExtraChargesPayload({ extraCharges }),
    [extraCharges],
  );
  const legacyExtraCostFields = useMemo(
    () => getLegacySalesExtraCostFields(normalizedExtraCharges),
    [normalizedExtraCharges],
  );
  const extraCostAmount = useMemo(
    () => getSalesExtraChargesAmount({ extraCharges }),
    [extraCharges],
  );

  const paymentLineRate = (currency: PaymentCurrency) => currency === baseCurrency ? 1 : Number(globalRate || 1);
  const paymentLine = (method: PosPaymentLine['method'], amount = 0, currency: PaymentCurrency = displayCurrency): PosPaymentLine => ({
    method,
    amount,
    currency,
    exchangeRate: paymentLineRate(currency),
  });

  const getCustomerFavorBase = (customerId?: string | null) => getCustomerFavorAmount(
    customers.find((customer) => customer.id === customerId),
  );

  const getPaymentLineBase = (payment: PosPaymentLine, fallbackCurrency: PaymentCurrency) => toBaseAmount(
    Number(payment.amount || 0),
    payment.currency || fallbackCurrency,
    (payment.currency || fallbackCurrency) === baseCurrency
      ? 1
      : Number(payment.exchangeRate || globalRate || activeSession?.exchangeRateUSD || 1),
  );

  // --- Retención del cliente ---
  // La retención es una línea más (`WITHHOLDING`) que salda la factura sin mover caja ni banco.
  // Solo las líneas de dinero (no saldo a favor) cuentan como «monto ingresado».
  const isWithholdingMoneyLine = (payment: PosPaymentLine) => payment.method !== 'CUSTOMER_BALANCE' && payment.method !== WITHHOLDING_METHOD;
  const singleMoneyPosLine = payments.filter(isWithholdingMoneyLine).length === 1;
  const singleMoneyQueueLine = queuePayments.filter(isWithholdingMoneyLine).length === 1;
  const getWithholdingEntered = (lines: PosPaymentLine[], fallbackCurrency: PaymentCurrency): { amount: number; currency: PaymentCurrency } => {
    const money = lines.filter(isWithholdingMoneyLine);
    const currencies = [...new Set(money.map((payment) => payment.currency || fallbackCurrency))];
    if (currencies.length <= 1) {
      return { amount: roundPaymentAmount(money.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)), currency: currencies[0] || fallbackCurrency };
    }
    return { amount: roundPaymentAmount(money.reduce((sum, payment) => sum + getPaymentLineBase(payment, fallbackCurrency), 0)), currency: baseCurrency as PaymentCurrency };
  };
  /** Líneas que realmente salda el cobro: dinero (ajustado si es «No deducido») + línea de retención. */
  const applyWithholdingToLines = (lines: PosPaymentLine[], config: WithholdingConfig, fallbackCurrency: PaymentCurrency): PosPaymentLine[] => {
    if (!isWithholdingActive(config)) return lines;
    const others = lines.filter((payment) => !isWithholdingMoneyLine(payment));
    const money = lines.filter((payment) => isWithholdingMoneyLine(payment) && Number(payment.amount || 0) > 0);
    const currencies = [...new Set(money.map((payment) => payment.currency || fallbackCurrency))] as PaymentCurrency[];
    if (currencies.length <= 1) {
      const currency = currencies[0] || fallbackCurrency;
      const rate = currency === baseCurrency ? 1 : Number(money[0]?.exchangeRate || paymentLineRate(currency));
      return [...others, ...(withWithholdingLine(money, config, { currency, exchangeRate: rate }) as PosPaymentLine[])];
    }
    // Monedas mezcladas: la retención se calcula y registra en moneda base.
    const enteredBase = roundPaymentAmount(money.reduce((sum, payment) => sum + getPaymentLineBase(payment, fallbackCurrency), 0));
    const { withheld } = computeWithholding(enteredBase, config);
    if (withheld <= 0) return lines;
    let remaining = config.mode === 'ON_ENTERED' ? withheld : 0;
    const adjusted = [...money].reverse().map((payment) => {
      if (remaining <= 0) return payment;
      const lineBase = getPaymentLineBase(payment, fallbackCurrency);
      const take = Math.min(remaining, lineBase);
      remaining = roundPaymentAmount(remaining - take);
      return { ...payment, amount: roundPaymentAmount(Number(payment.amount || 0) * (lineBase > 0 ? 1 - take / lineBase : 0)) };
    }).reverse().filter((payment) => Number(payment.amount || 0) > 0);
    // Una línea por tipo de retención (DGI / IMI), cada una con su porcentaje y su cuenta contable.
    return [...others, ...adjusted, ...splitWithheld(withheld, config).map((part) => ({ method: WITHHOLDING_METHOD, amount: part.amount, currency: baseCurrency as PaymentCurrency, exchangeRate: 1, withholdingPercent: part.percent, withholdingKind: part.kind } as PosPaymentLine))];
  };

  // La retención se reinicia al abrir/cerrar cada diálogo de cobro (ajuste de estado durante el render).
  const [withholdingResetKey, setWithholdingResetKey] = useState(showPayment);
  if (withholdingResetKey !== showPayment) {
    setWithholdingResetKey(showPayment);
    setWithholding(emptyWithholding());
  }
  const queueInvoiceId = queueInvoice?.id ?? null;
  const [queueWithholdingResetKey, setQueueWithholdingResetKey] = useState(queueInvoiceId);
  if (queueWithholdingResetKey !== queueInvoiceId) {
    setQueueWithholdingResetKey(queueInvoiceId);
    setQueueWithholding(emptyWithholding());
  }

  const hasOpenCashSession = Boolean(
    selectedRegisterId && activeSession?.id && activeSession.status === 'OPEN',
  );
  cashQueueEnabledRef.current = hasOpenCashSession;

  const loadCashQueue = useCallback(async () => {
    if (!user?.tenantId || !hasOpenCashSession) {
      setCashQueue([]);
      setCashQueueError(null);
      setCashQueueLastSyncAt(null);
      setCashQueueLoading(false);
      return;
    }
    if (cashQueueRequestRef.current) return cashQueueRequestRef.current;
    setCashQueueLoading(true);
    const request = (async () => {
      try {
        const response = await cajaService.getInvoiceCashQueue({ status: 'PENDING,CLAIMED', page: 1, pageSize: 50 });
        const payload = (response as any)?.data || response;
        if (!Array.isArray(payload?.items)) throw new Error('La respuesta de la cola de caja no es válida.');
        if (!cashQueueEnabledRef.current) return;
        // Defensa de interfaz: una factura puede haberse pagado desde Ventas,
        // Pagos recibidos u otra caja antes de que llegue el siguiente evento.
        // Nunca debe ofrecerse nuevamente como documento cobrable.
        setCashQueue(payload.items.filter((item: InvoiceCashQueue) => (
          (item.status === 'PENDING' || item.status === 'CLAIMED')
          && isQueueDocumentCollectible(item)
        )));
        setCashQueueError(null);
        setCashQueueLastSyncAt(new Date());
      } catch (error: unknown) {
        if ((error as any)?.name !== 'AbortError') {
          setCashQueueError(getErrorMessage(error, 'No se pudo sincronizar la cola de caja.'));
        }
      } finally {
        setCashQueueLoading(false);
        cashQueueRequestRef.current = null;
      }
    })();
    cashQueueRequestRef.current = request;
    return request;
  }, [hasOpenCashSession, user?.tenantId]);

  useEffect(() => {
    void loadCashQueue();
    const timer = window.setInterval(() => void loadCashQueue(), 60000);
    return () => window.clearInterval(timer);
  }, [loadCashQueue]);

  useEffect(() => {
    if (!user?.tenantId || !hasOpenCashSession) {
      setCashQueueConnection('CONNECTING');
      return;
    }
    const controller = new AbortController();
    let retryTimer: number | null = null;
    let retryAttempt = 0;
    const connect = async () => {
      if (controller.signal.aborted) return;
      setCashQueueConnection(retryAttempt > 0 ? 'RECONNECTING' : 'CONNECTING');
      try {
        await consumeInvoiceCashQueueEvents(
          controller.signal,
          (event) => {
            if (controller.signal.aborted) return;
            setCashQueueConnection('LIVE');
            void loadCashQueue();
          },
          () => {
            retryAttempt = 0;
            setCashQueueConnection('LIVE');
          },
        );
        if (!controller.signal.aborted) {
          retryAttempt += 1;
          setCashQueueConnection('RECONNECTING');
          retryTimer = window.setTimeout(() => void connect(), 1000);
        }
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        retryAttempt += 1;
        setCashQueueConnection('ERROR');
        const delay = Math.min(10000, 1000 * Math.max(1, retryAttempt));
        retryTimer = window.setTimeout(() => void connect(), delay);
      }
    };
    void connect();
    return () => {
      controller.abort();
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [hasOpenCashSession, loadCashQueue, user?.tenantId]);

  const handleClaimCashQueue = guard('handleClaimCashQueue', async (queue: InvoiceCashQueue) => {
    if (!canClaimPosQueue) return;
    if (queueClaimingRef.current) return;
    if (!selectedRegisterId || !activeSession) {
      toast.error('Apertura una sesión de caja para tomar la factura.');
      onNavigateToControlCaja?.(selectedRegisterId);
      return;
    }
    queueClaimingRef.current = queue.id;
    setQueueClaimingId(queue.id);
    try {
      const response = await cajaService.claimInvoiceCashQueue(queue.id, { registerId: selectedRegisterId, sessionId: activeSession.id });
      const claimed = (response as any)?.data || response;
      const claimedQueue = claimed?.invoice || claimed?.creditNote ? claimed : queue;
      const document = getQueueDocument(claimedQueue);
      if (!document) throw new Error('La entrada de la cola no tiene un documento cobrable.');
      setQueueInvoice(claimedQueue);
      setQueuePayments([paymentLine('CASH', Number(document.balance || 0), document.currency)]);
      setQueueMixedPaymentEnabled(false);
      setQueuePartialPaymentEnabled(false);
      await loadCashQueue();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'El documento ya fue tomado o no se pudo reservar en esta caja.'));
      void loadCashQueue();
    } finally {
      queueClaimingRef.current = null;
      setQueueClaimingId(null);
    }
  });

  const handleReleaseCashQueue = guard('handleReleaseCashQueue', async (queue: InvoiceCashQueue) => {
    if (!canReleasePosQueue) return;
    if (queueReleasingRef.current) return;
    queueReleasingRef.current = queue.id;
    setQueueReleasingId(queue.id);
    try {
      await cajaService.releaseInvoiceCashQueue(queue.id, { claimToken: queue.claimToken || undefined, reason: 'MANUAL' });
      if (queueInvoice?.id === queue.id) {
        setQueueInvoice(null);
        setQueuePayments([]);
        setQueueMixedPaymentEnabled(false);
        setQueuePartialPaymentEnabled(false);
      }
      const document = getQueueDocument(queue);
      toast.success(`${document?.number || 'Documento'} liberado para cualquier cajero.`);
      await loadCashQueue();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'No se pudo liberar la factura. Actualiza la cola e inténtalo nuevamente.'));
      void loadCashQueue();
    } finally {
      queueReleasingRef.current = null;
      setQueueReleasingId(null);
    }
  });

  const handleReconcileCashQueue = guard('handleReconcileCashQueue', async () => {
    if (!canReconcilePosQueue) return;
    if (reconcilingQueueRef.current) return;
    reconcilingQueueRef.current = true;
    setReconcilingQueue(true);
    try {
      const response = await cajaService.reconcileInvoiceCashQueue();
      const result = (response as any)?.data || response;
      toast.success(`Reconciliación completada: ${Number(result?.released || 0) + Number(result?.markedPaid || 0) + Number(result?.cancelled || 0)} entrada(s) corregida(s).`);
      await loadCashQueue();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'No se pudo reconciliar la cola de caja.'));
    } finally {
      reconcilingQueueRef.current = false;
      setReconcilingQueue(false);
    }
  });

  useEffect(() => {
    if (!canClaimPosQueue || !queueInvoice || !activeSession || !selectedRegisterId || !queueInvoice.claimToken) return;
    let disposed = false;
    const heartbeat = async () => {
      try {
        const response = await cajaService.heartbeatInvoiceCashQueue(queueInvoice.id, {
          registerId: selectedRegisterId,
          sessionId: activeSession.id,
          claimToken: queueInvoice.claimToken || undefined,
        });
        if (!disposed) {
          const renewed = (response as any)?.data || response;
          setQueueInvoice((current) => current?.id === queueInvoice.id ? { ...current, claimExpiresAt: renewed.claimExpiresAt, lastActivityAt: renewed.lastActivityAt } : current);
        }
      } catch (error: unknown) {
        if (disposed) return;
        setQueueInvoice(null);
        setQueuePayments([]);
        setQueuePartialPaymentEnabled(false);
        toast.error(getErrorMessage(error, 'La reserva expiró. Toma nuevamente la factura antes de cobrar.'));
        void loadCashQueue();
      }
    };
    void heartbeat();
    const timer = window.setInterval(() => void heartbeat(), 60000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [activeSession, canClaimPosQueue, loadCashQueue, queueInvoice?.claimToken, queueInvoice?.id, selectedRegisterId]);

  /** Lo que sobra en tarjeta, transferencia o cheque se abona al saldo a favor; aquí quedan las líneas que sí cobran el documento. */
  const getQueueSplit = () => {
    const document = queueInvoice ? getQueueDocument(queueInvoice) : null;
    // Con retención, las líneas que saldan la factura son el dinero (ajustado) más la línea de retención.
    const effectivePayments = document ? applyWithholdingToLines(queuePayments, queueWithholding, document.currency) : queuePayments;
    const none = { lines: effectivePayments, favorSurplus: [] as ReturnType<typeof splitFavorSurplus>['favorSurplus'], surplusBase: 0 };
    if (!favorSurplusEnabled || !document?.customerId || !activeSession) return none;
    const rate = document.currency === baseCurrency ? 1 : Number(document.exchangeRate || activeSession.exchangeRateUSD || globalRate || 1);
    return splitFavorSurplus(effectivePayments, toBaseAmount(Number(document.balance || 0), document.currency, rate), (payment) => getPaymentLineBase(payment, document.currency));
  };

  const withholdingBlockMessage = (config: WithholdingConfig, changeBase: number) => {
    if (config.enabled && !isWithholdingActive(config)) return 'Indica un porcentaje de retención válido o desactiva la retención.';
    if (isWithholdingActive(config) && changeBase > 0.005) return 'Con retención, el monto aplicado no puede superar el saldo pendiente. La retención no genera vuelto.';
    return '';
  };
  const queueWithholdingBlockMessage = (changeBase: number) => withholdingBlockMessage(queueWithholding, changeBase);

  const getQueuePaymentSummary = () => {
    if (!queueInvoice || !activeSession) return { totalBase: 0, paidBase: 0, changeBase: 0, missingBase: 0, changeUnsupported: false };
    const document = getQueueDocument(queueInvoice);
    if (!document) return { totalBase: 0, paidBase: 0, changeBase: 0, missingBase: 0, changeUnsupported: false };
    const invoiceCurrency = document.currency;
    const invoiceRate = invoiceCurrency === baseCurrency ? 1 : Number(document.exchangeRate || activeSession.exchangeRateUSD || globalRate || 1);
    const totalBase = toBaseAmount(Number(document.balance || 0), invoiceCurrency, invoiceRate);
    const getQueueLineBaseAmount = (payment: PosPaymentLine) => getPaymentLineBase(payment, invoiceCurrency);
    const { lines } = getQueueSplit();
    const paidBase = getPaymentTotalBaseForSettlement(
      lines,
      totalBase,
      invoiceCurrency,
      baseCurrency,
      convertBetweenCurrencies,
      getQueueLineBaseAmount,
    );
    const changeBase = Math.max(0, paidBase - totalBase);
    return {
      totalBase,
      paidBase,
      changeBase,
      changeUnsupported: changeBase > 0.005 && !cashCoversPaymentChange(lines, totalBase, getQueueLineBaseAmount, 0.005),
      missingBase: Math.max(0, totalBase - paidBase),
    };
  };

  const getQueuePaymentApplications = () => {
    if (!queueInvoice || !activeSession) return [] as PosPaymentLine[];
    const document = getQueueDocument(queueInvoice);
    if (!document) return [] as PosPaymentLine[];
    const invoiceCurrency = document.currency;
    return allocatePaymentLinesToBalance(
      getQueueSplit().lines,
      getQueuePaymentSummary().totalBase,
      (payment) => getPaymentLineBase(payment, invoiceCurrency),
      (appliedBase, payment) => {
        const currency = payment.currency || invoiceCurrency;
        const exchangeRate = currency === baseCurrency
          ? 1
          : Number(payment.exchangeRate || activeSession.exchangeRateUSD || globalRate || 1);
        return Number(convertBetweenCurrencies(appliedBase, baseCurrency, currency, 1, exchangeRate).toFixed(2));
      },
    );
  };

  const submitCashQueuePayment = guard('submitCashQueuePayment', async () => {
    if (!canPayPosQueue) return;
    if (!queueInvoice || !activeSession || !selectedRegisterId || queueSubmittingRef.current) return;
    const queueReceipt = queueInvoice;
    const document = getQueueDocument(queueReceipt);
    const isCreditQueue = Boolean(queueReceipt.creditNoteId || queueReceipt.creditNote);
    if (!document) return void toast.error('La entrada de la cola no tiene un documento cobrable.');
    const { totalBase, paidBase, changeUnsupported } = getQueuePaymentSummary();
    const queueCustomerFavorBase = getCustomerFavorBase(document.customerId);
    const queueCustomerFavorAppliedBase = queuePayments
      .filter((payment) => payment.method === 'CUSTOMER_BALANCE')
      .reduce((sum, payment) => sum + getPaymentLineBase(payment, document.currency), 0);
    if (queueCustomerFavorAppliedBase > queueCustomerFavorBase + 0.01) {
      toast.error(`El ${favorTerms().term} disponible es de ${formatCurrency(queueCustomerFavorBase, baseCurrency)}.`);
      return;
    }
    if (queueCustomerFavorAppliedBase > 0.01 && !document.customerId) {
      toast.error('Esta factura no tiene un cliente al cual aplicar ' + favorTerms().term + '.');
      return;
    }
    if (queueWithholding.enabled && !isWithholdingActive(queueWithholding)) {
      toast.error('Indica un porcentaje de retención válido o desactiva la retención.');
      return;
    }
    if (isWithholdingActive(queueWithholding) && paidBase - totalBase > 0.005) {
      toast.error('Con retención, el monto aplicado no puede superar el saldo pendiente. La retención no genera vuelto.');
      return;
    }
    if (changeUnsupported) {
      toast.error('No se puede dar vuelto de una tarjeta, transferencia o banco. El excedente debe cubrirse con efectivo.');
      return;
    }
    if (!isCreditQueue && paidBase + 0.005 < totalBase) { toast.error('El monto recibido debe cubrir el saldo pendiente.'); return; }
    if (isCreditQueue && paidBase + 0.005 < totalBase && !queuePartialPaymentEnabled) { toast.error('Activa "Pago parcial" para dejar un saldo pendiente.'); return; }
    if (!queueMixedPaymentEnabled && queuePayments.length === 1 && queuePayments[0]?.method !== 'CASH' && paidBase > totalBase + 0.005) {
      toast.error('El monto solo puede superar el total cuando el método es efectivo.');
      return;
    }
    if (queuePayments.some((payment) => requiresPaymentReference(payment.method) && !payment.reference?.trim())) { toast.error('La referencia es obligatoria para transferencia, tarjeta y cheque.'); return; }
    if (salesAccountingRequired && queuePayments.some((payment) => isBankPaymentMethod(payment.method, true) && !payment.bankAccountId)) { toast.error('Selecciona el banco para cada pago con tarjeta, transferencia o cheque.'); return; }
    const appliedPayments = getQueuePaymentApplications();
    if (!appliedPayments.length) { toast.error('Registra un monto válido para cubrir el saldo pendiente.'); return; }
    const changeBase = Math.max(0, paidBase - totalBase);
    const split = getQueueSplit();
    queueSubmittingRef.current = true;
    setQueueSubmitting(true);
    try {
      await cajaService.payInvoiceCashQueue(queueInvoice.id, { registerId: selectedRegisterId, sessionId: activeSession.id, claimToken: queueInvoice.claimToken || undefined, favorSurplus: split.favorSurplus.length ? split.favorSurplus.map((line) => ({ ...line, bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? line.bankAccountId : undefined })) : undefined, payments: appliedPayments.map((payment) => ({ ...payment, bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? payment.bankAccountId : undefined, cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(payment.method) ? payment.cardCommissionPercent : undefined })) }, createIdempotencyKey('invoice-cash-queue'));
      const paidInvoice = {
        ...document,
        customerId: document.customerId || '',
        date: document.date || new Date().toISOString(),
        subtotal: Number(document.subtotal ?? document.total ?? 0),
        taxAmount: Number(document.taxAmount || 0),
        discountAmount: Number(document.discountAmount || 0),
        total: Number(document.total || 0),
        balance: Math.max(0, Number(document.balance || 0) - Number(convertBetweenCurrencies(Math.min(paidBase, totalBase), baseCurrency, document.currency, 1, Number(document.exchangeRate || 1)))),
        status: paidBase + 0.005 >= totalBase ? 'PAID' : 'CREDIT',
        register: queueReceipt.register ? { ...queueReceipt.register } as CashRegister : undefined,
      } as PosInvoice;
      const receiptCart: CartItem[] = (document.items || []).map((item) => ({
        productId: item.id,
        productCode: (item as any).productCode || (item as any).product?.code || null,
        variantId: item.variantId || undefined,
        variant: item.variant ? { id: item.variant.id, sku: item.variant.sku, name: item.variant.name, attributes: Array.isArray(item.variant.attributes) ? item.variant.attributes : undefined } : null,
        description: item.description,
        quantity: Number(item.quantity || 0),
        unitPrice: Number(item.unitPrice || 0),
        lineTotal: Number(item.total ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)),
        taxRate: 0,
        discount: 0,
      }));
      setCreatedInvoice(paidInvoice);
      setCreatedTicketCart(receiptCart);
       // El comprobante debe conservar lo recibido para poder mostrar el
       // vuelto; `appliedPayments` contiene únicamente lo aplicado al saldo.
       setCreatedPaymentLines([...split.lines]);
      setCreatedExchangeRate(Number(document.exchangeRate || activeSession.exchangeRateUSD || 1));
      setCreatedPaymentCurrency(document.currency);
      setCreatedOperationLabel('Cobro realizado correctamente');
      toast.success(`${isCreditQueue ? 'Crédito' : 'Factura'} ${document.number} cobrado en caja.${changeBase > 0.005 ? ` Cambio: ${baseCurrency === 'USD' ? '$' : 'C$'} ${formatSalesAmount(changeBase)}` : ''}`);
      setQueueInvoice(null);
      setQueuePayments([]);
      setQueuePartialPaymentEnabled(false);
      await Promise.all([loadCashQueue(), queryClient.invalidateQueries({ queryKey: ['sales'] }), queryClient.invalidateQueries({ queryKey: ['finance'] }), queryClient.invalidateQueries({ queryKey: ['accounting'] })]);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'No se pudo registrar el cobro de la factura.'));
    } finally {
      queueSubmittingRef.current = false;
      setQueueSubmitting(false);
    }
  });

  // --- Venta suspendida / reservada inter-sucursal ---
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const [availabilityProduct, setAvailabilityProduct] = useState<PosProduct | null>(null);
  const [availabilityVariantId, setAvailabilityVariantId] = useState<string | null>(null);
  const [availabilityQuantity, setAvailabilityQuantity] = useState(1);
  const [availabilityRows, setAvailabilityRows] = useState<BranchProductAvailability[]>([]);
  const [otherLocationsProduct, setOtherLocationsProduct] = useState<PosProduct | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [holdSubmitting, setHoldSubmitting] = useState(false);
  const holdSubmittingRef = useRef(false);
  const [holdCreateDto, setHoldCreateDto] = useState<CreatePosHoldDto | null>(null);
  const selectedPaymentCustomerId = holdCreateDto?.customerId || selectedCustomerId;
  const selectedPaymentCustomerFavorBase = getCustomerFavorBase(selectedPaymentCustomerId);
  const selectedPaymentCustomerFavorAppliedBase = payments
    .filter((payment) => payment.method === 'CUSTOMER_BALANCE')
    .reduce((sum, payment) => sum + getPaymentLineBase(payment, paymentCurrency), 0);
  const selectedPaymentCustomerFavorExceeded = selectedPaymentCustomerFavorAppliedBase > selectedPaymentCustomerFavorBase + 0.01;
  const handlePaymentMethodChange = (index: number, nextMethod: PosPaymentLine['method']) => {
    setPayments((current) => current.map((item, itemIndex) => {
      if (itemIndex !== index) return item;
      const nextLine = {
        ...item,
        method: nextMethod,
        reference: requiresPaymentReference(nextMethod) ? item.reference : undefined,
        bankAccountId: isBankPaymentMethod(nextMethod, true) ? item.bankAccountId : undefined,
        cardCommissionPercent: nextMethod === 'CARD' ? item.cardCommissionPercent : 0,
        cardCommissionAmount: nextMethod === 'CARD' ? item.cardCommissionAmount : 0,
      };
      if (nextMethod !== 'CUSTOMER_BALANCE') return nextLine;
      const currentLineBase = getPaymentLineBase(item, paymentCurrency);
      const otherPaymentsBase = current.reduce((sum, payment) => sum + getPaymentLineBase(payment, paymentCurrency), 0) - currentLineBase;
      const documentRate = paymentCurrency === baseCurrency ? 1 : Number(globalRate || activeSession?.exchangeRateUSD || 1);
      const maximumBase = getMaximumCustomerFavorToApply(
        selectedPaymentCustomerFavorBase,
        toBaseAmount(summary.total, paymentCurrency, documentRate),
        otherPaymentsBase,
      );
      return { ...nextLine, amount: maximumBase, currency: baseCurrency, exchangeRate: 1 };
    }));
  };
  const [variantPickerOpen, setVariantPickerOpen] = useState(false);
  const [variantPickerProduct, setVariantPickerProduct] = useState<PosProduct | null>(null);

  useEffect(() => {
    if (!user?.tenantId) return;
    setPriceLists([]);
    setPriceListItems([]);
    setSelectedPriceListId('');
    let active = true;
    void Promise.all([priceListsService.getAll(), priceListsService.getMatrix(), priceListsService.getServiceMatrix()]).then(([lists, matrix, serviceMatrix]) => {
      if (!active) return;
      const normalizedLists = Array.isArray(lists) ? lists : ((lists as any)?.data || []);
      const normalizedMatrix = unwrapSalesPriceListMatrix(matrix);
      const normalizedServiceMatrix = unwrapSalesPriceListMatrix(serviceMatrix);
      setPriceLists(normalizedLists);
      setPriceListItems([...normalizedMatrix.items, ...normalizedServiceMatrix.items].map((item) => ({
        priceListId: String(item.priceListId),
        productId: String(item.productId),
        variantId: item.variantId || item.variant?.id ? String(item.variantId || item.variant.id) : null,
        price: Number(item.price),
        currency: String(item.currency || 'NIO'),
        exchangeRate: Number(item.exchangeRate || 1),
        basePrice: Number(item.basePrice),
      })));
      setSelectedPriceListId((current) => {
        if (current) return current;
        const retailList = normalizedLists.find((list: PriceList) => String(list.code || '').toUpperCase() === 'RETAIL' || String(list.name || '').toLowerCase().includes('minorista'));
        return retailList?.id || normalizedLists.find((list: PriceList) => list.isDefault)?.id || normalizedLists[0]?.id || '';
      });
    }).catch(() => undefined);
    return () => { active = false; };
  }, [user?.tenantId]);

  const getConfiguredPrice = (priceListId: string, productId: string, variantId?: string | null, allowZero = false) => {
    const resolved = getConfiguredPriceForVariant(
      priceListItems,
      priceListId,
      productId,
      variantId,
      paymentCurrency,
      Number(activeSession?.exchangeRateUSD || 1),
      allowZero,
    );
    return resolved.priceMissing ? undefined : resolved.unitPrice;
  };

  const getCatalogPrice = (product: PosProduct) => {
    if (product.itemType === 'SERVICE') return getConfiguredPrice(selectedPriceListId, product.id, null, true);
    return getConfiguredPrice(selectedPriceListId, product.id);
  };

  const handleRegisterChange = (newRegisterId: string, skipSave = false) => {
    // Guardar sesión de la caja actual
    if (selectedRegisterId && !skipSave) {
      cartSessions.current.set(selectedRegisterId, {
        cart,
        selectedCustomerId,
        emitDate,
        discountPercent,
        selectedWarehouseId,
        extraCharges,
        deliveryDescription,
        deliveryAmount,
        includeTax,
        pricingMode,
      });
      setCartSessionRevision((current) => current + 1);
    }

    // Restaurar sesión de la nueva caja
    const savedSession = cartSessions.current.get(newRegisterId);
    if (savedSession) {
      setCart(savedSession.cart);
      setSelectedCustomerId(savedSession.selectedCustomerId);
      setEmitDate(savedSession.emitDate);
      setDiscountPercent(savedSession.discountPercent);
      setSelectedWarehouseId(savedSession.selectedWarehouseId || warehouseOptions.find((warehouse) => warehouse.canOperate)?.id || '');
      setExtraCharges(savedSession.extraCharges || []);
      setDeliveryDescription(savedSession.deliveryDescription || '');
      setDeliveryAmount(Number(savedSession.deliveryAmount || 0));
      setIncludeTax(savedSession.includeTax);
      setPricingMode(savedSession.pricingMode || 'global');
    } else {
      // Estado fresco
      setCart([]);
      setSelectedCustomerId(undefined);
      setEmitDate(getTodayInputDate());
      setDiscountPercent(0);
      setSelectedWarehouseId(warehouseOptions.find((warehouse) => warehouse.canOperate)?.id || '');
      setExtraCharges([]);
      setDeliveryDescription('');
      setDeliveryAmount(0);
      setIncludeTax(true);
      setPricingMode('global');
    }

    setSelectedRegisterId(newRegisterId);
  };


  const loadInitialData = useCallback(async () => {
    setLoading(true);
    skipInitialProductSearchRef.current = true;
    try {
      const [cashRegisters, registeredCustomers, posWarehouses] = await Promise.all([
        cajaService.getRegisters(),
        cajaService.getCustomers(),
        cajaService.getPosWarehouses(),
      ]);
      const branchRegisters = cashRegisters;
      setRegisters(branchRegisters);
      setWarehouseOptions(posWarehouses);

      if (branchRegisters.length === 0) {
        try {
          setRegisterAvailability(await cajaService.getRegisterAvailability());
        } catch {
          // Si el endpoint de diagnóstico no responde, se conserva el mensaje
          // de acceso como fallback y no se bloquea el resto de la vista.
          setRegisterAvailability(null);
        }
      } else {
        setRegisterAvailability(null);
      }

      const storedDraft = readPosDraft(posDraftStorageKey);
      const canRestoreDraft = Boolean(
        storedDraft
        && (!storedDraft.branchId || !branchId || storedDraft.branchId === branchId),
      );
      const draft = canRestoreDraft ? storedDraft : null;
      const currentRegisterId = selectedRegisterIdRef.current;
      const openRegister = branchRegisters.find((register) => register.hasActiveSession);
      const fallbackRegisterId = openRegister?.id || branchRegisters[0]?.id || '';
      const draftRegisterId = draft?.selectedRegisterId && branchRegisters.some((register) => register.id === draft.selectedRegisterId)
        ? draft.selectedRegisterId
        : '';
      const initialRegisterId = currentRegisterId && branchRegisters.some((register) => register.id === currentRegisterId)
        ? currentRegisterId
        : draftRegisterId || fallbackRegisterId;
      if (initialRegisterId !== currentRegisterId) setSelectedRegisterId(initialRegisterId);

      const currentWarehouseId = selectedWarehouseIdRef.current;
      const firstWarehouseId = posWarehouses.find((warehouse) => warehouse.canOperate)?.id || '';
      const draftWarehouseId = draft?.selectedWarehouseId && posWarehouses.some((warehouse) => warehouse.id === draft.selectedWarehouseId && warehouse.canOperate)
        ? draft.selectedWarehouseId
        : '';
      const initialWarehouseId = currentWarehouseId && posWarehouses.some((warehouse) => warehouse.id === currentWarehouseId && warehouse.canOperate)
        ? currentWarehouseId
        : draftWarehouseId || firstWarehouseId;
      if (initialWarehouseId !== currentWarehouseId) setSelectedWarehouseId(initialWarehouseId);

      if (!posDraftHydratedRef.current) {
        if (draft) {
          cartSessions.current = new Map(
            Object.entries(draft.sessions)
              .filter(([, session]) => Boolean(session && Array.isArray(session.cart)))
              // La fecha no se recupera del borrador: una venta nueva es de hoy.
              .map(([registerId, session]) => [registerId, { ...session, emitDate: getTodayInputDate() }]),
          );
          setCart(draft.cart);
          setSelectedCustomerId(draft.selectedCustomerId);
          setSelectedPriceListId(draft.selectedPriceListId);
          setDiscountPercent(draft.discountPercent);
          setExtraCharges(draft.extraCharges);
          setDeliveryDescription(draft.deliveryDescription);
          setDeliveryAmount(draft.deliveryAmount);
          setIncludeTax(draft.includeTax);
          setPricingMode(draft.pricingMode);
          setCatalogItemFilter(draft.catalogItemFilter);
        }
        posDraftHydratedRef.current = true;
      }

      const availableProducts = await cajaService.getProducts(undefined, initialWarehouseId || undefined);
      setProducts(availableProducts);
      setCustomers(registeredCustomers);
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Error al cargar datos de caja'));
    } finally {
      setLoading(false);
    }
  }, [branchId, posDraftStorageKey]);

  const loadRecentInvoices = useCallback(async (registerId: string, silent = false) => {
    try {
      setRecentInvoices(await cajaService.getRecentInvoices(registerId));
    } catch (error: unknown) {
      if (!silent) {
        setRecentInvoices([]);
        toast.error(getErrorMessage(error, 'Error al cargar historial de caja'));
      }
    }
  }, []);

  const refreshCashViewFromNotification = useCallback(async () => {
    await Promise.all([
      loadCashQueue(),
      selectedRegisterId ? loadRecentInvoices(selectedRegisterId, true) : Promise.resolve(),
    ]);
  }, [loadCashQueue, loadRecentInvoices, selectedRegisterId]);

  useNotificationDomainRefresh({
    module: 'ventas',
    subModules: ['facturacion-caja'],
    onRefresh: refreshCashViewFromNotification,
  });

  useEffect(() => {
    void loadInitialData();
    brandingService.getCurrent().then((branding) => {
      if (branding?.companyName?.trim()) setCompanyName(branding.companyName.trim());
      if (branding?.logo) setCompanyLogo(branding.logo);
    }).catch(() => undefined);
  }, [loadInitialData]);

  useEffect(() => {
    if (!user?.id || !posDraftHydratedRef.current) return;
    safeSetItem(posDraftStorageKey, JSON.stringify({
      version: 1,
      branchId,
      selectedRegisterId,
      selectedWarehouseId,
      selectedCustomerId,
      selectedPriceListId,
      emitDate,
      discountPercent,
      extraCharges,
      deliveryDescription,
      deliveryAmount,
      includeTax,
      pricingMode,
      catalogItemFilter,
      cart,
      sessions: Object.fromEntries(cartSessions.current.entries()),
    } satisfies PosDraftStorage));
  }, [
    branchId,
    cart,
    cartSessionRevision,
    catalogItemFilter,
    deliveryAmount,
    deliveryDescription,
    discountPercent,
    emitDate,
    extraCharges,
    includeTax,
    posDraftStorageKey,
    pricingMode,
    productSearch,
    selectedCustomerId,
    selectedPriceListId,
    selectedRegisterId,
    selectedWarehouseId,
    user?.id,
  ]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedRegisterId) {
      setActiveSession(null);
      return () => { cancelled = true; };
    }
    setActiveSession(null);
    cajaService.getActiveSession(selectedRegisterId)
      .then((session) => {
        if (!cancelled) setActiveSession(session || null);
      })
      .catch(() => {
        if (!cancelled) setActiveSession(null);
      });
    return () => { cancelled = true; };
  }, [selectedRegisterId]);

  useEffect(() => {
    if (!hasOpenCashSession) {
      setCashQueue([]);
      setQueueInvoice(null);
      setQueuePayments([]);
      setQueueMixedPaymentEnabled(false);
      setQueuePartialPaymentEnabled(false);
    }
  }, [hasOpenCashSession]);

  useEffect(() => {
    try {
      safeSetItem(CATALOG_VIEW_STORAGE_KEY, catalogView);
    } catch {
      // La preferencia es opcional; la vista sigue funcionando sin almacenamiento local.
    }
  }, [catalogView]);

  useEffect(() => {
    try {
      safeSetItem(POS_SHOW_AVAILABILITY_KEY, showAvailabilityAction ? '1' : '0');
    } catch {
      // La preferencia es opcional; la tabla sigue funcionando sin almacenamiento local.
    }
  }, [showAvailabilityAction]);

  useEffect(() => {
    if (!selectedRegisterId) {
      setRecentInvoices([]);
      return;
    }

    void loadRecentInvoices(selectedRegisterId);
  }, [loadRecentInvoices, selectedRegisterId]);

  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  useEffect(() => {
    setCart((current) => {
      let changed = false;
      const normalized = current.map((item) => {
        const catalogProduct = productsById.get(item.productId);
        const catalogItemType = catalogProduct?.itemType;
        if (!catalogItemType) return item;
        const isService = catalogItemType === 'SERVICE';
        const catalogTaxRate = normalizeCatalogTaxRatePercent(catalogProduct.taxRate);
        const effectiveServiceTaxRate = isService
          ? (pricingMode === 'global' || item.taxRate === undefined || item.taxRate === null ? catalogTaxRate : item.taxRate)
          : item.taxRate;
        if (item.itemType === catalogItemType && Number(item.taxRate || 0) === Number(effectiveServiceTaxRate || 0)) return item;
        changed = true;
        return {
          ...item,
          itemType: catalogItemType,
          taxRate: isService ? effectiveServiceTaxRate : item.taxRate,
          variantId: isService ? undefined : item.variantId,
          warehouseId: isService ? undefined : item.warehouseId,
          priceListId: item.priceListId,
        };
      });
      return changed ? normalized : current;
    });
  }, [productsById, pricingMode]);

  // Búsqueda dinámica en el backend
  useEffect(() => {
    if (!selectedRegisterId) return;
    if (!productSearch.trim() && skipInitialProductSearchRef.current) {
      skipInitialProductSearchRef.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const availableProducts = await cajaService.getProducts(productSearch.trim() || undefined, selectedWarehouseId || undefined, controller.signal);
        if (!controller.signal.aborted) setProducts(availableProducts);
      } catch (error) {
        if (!controller.signal.aborted) console.error('Error fetching products:', error);
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [productSearch, selectedRegisterId, selectedWarehouseId]);

  const filteredProducts = useMemo(
    () => products.filter((product) => {
      if (catalogItemFilter !== 'ALL' && String(product.itemType || 'PRODUCT').toUpperCase() !== catalogItemFilter) return false;
      if (catalogBrandFilter !== 'all' && String(product.brand || '').toLowerCase() !== catalogBrandFilter.toLowerCase()) return false;
      const categoryId = String(product.categoryId || product.category?.id || product.category?.name || '');
      if (catalogCategoryFilter !== 'all' && categoryId !== catalogCategoryFilter) return false;
      if (catalogAvailabilityFilter !== 'ALL') {
        if (product.itemType === 'SERVICE') {
          if (catalogAvailabilityFilter === 'EMPTY' || product.isActive === false) return false;
          return true;
        }
        if (!product.trackInventory) return false;
        const stock = getAvailableSalesStock(product, selectedWarehouseId);
        if (stock === null) return false;
        if (catalogAvailabilityFilter === 'AVAILABLE' && stock <= 0) return false;
        if (catalogAvailabilityFilter === 'EMPTY' && stock > 0) return false;
      }
      return true;
    }),
    [products, catalogItemFilter, catalogAvailabilityFilter, catalogBrandFilter, catalogCategoryFilter, selectedWarehouseId],
  );

  const catalogBrands = useMemo(() => [...new Set(products.map((product) => String(product.brand || '').trim()).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right, 'es')), [products]);
  const catalogCategories = useMemo(() => {
    const values = new Map<string, string>();
    products.forEach((product) => {
      const name = String(product.category?.name || '').trim();
      const id = String(product.categoryId || product.category?.id || name).trim();
      if (name && id) values.set(id, name);
    });
    return [...values.entries()].sort((left, right) => left[1].localeCompare(right[1], 'es'));
  }, [products]);

  const getGlobalCartQuantity = (productId: string, variantId?: string, warehouseId?: string) => {
    let total = 0;
    cartSessions.current.forEach((session, regId) => {
      if (regId !== selectedRegisterId) {
        total += session.cart
          .filter((item) => item.productId === productId
            && (variantId ? item.variantId === variantId : !item.variantId)
            && item.warehouseId === warehouseId)
          .reduce((sum, item) => sum + Number(item.quantity || 0), 0);
      }
    });
    return total;
  };

  const openAvailabilityFor = async (product: PosProduct, quantity: number, variantId?: string | null) => {
    if (!canViewPosOtherLocations) return;
    const normalizedVariantId = String(variantId || '').trim() || null;
    setAvailabilityProduct(product);
    setAvailabilityVariantId(normalizedVariantId);
    setAvailabilityQuantity(quantity);
    setAvailabilityRows([]);
    setAvailabilityOpen(true);
    setAvailabilityLoading(true);
    try {
      setAvailabilityRows(await cajaService.getProductAvailability(product.id, quantity, undefined, normalizedVariantId));
    } catch (error: unknown) {
      setAvailabilityRows([]);
      toast.error(getErrorMessage(error, 'Error al consultar disponibilidad'));
    } finally {
      setAvailabilityLoading(false);
    }
  };

  const stockBlockedMessage = (product: PosProduct, globalQty: number) => {
    return globalQty > 0
      ? `Stock insuficiente para ${product.name}. Tienes ${globalQty} separadas en otras cajas y solo hay ${product.currentStock} disponibles acá.`
      : `Stock insuficiente para ${product.name}. Solo hay ${product.currentStock} unidades disponibles en esta sucursal.`;
  };

  const notifyInsufficientStock = (message: string, product: PosProduct, quantity: number, variantId?: string) => {
    if (!canViewPosOtherLocations) {
      toastInsufficientStock(message);
      return;
    }
    void openAvailabilityFor(product, quantity, variantId);
  };

  const handleAddOrCheck = (product: PosProduct) => {
    if (product.itemType === 'SERVICE') {
      addItem(product);
      return;
    }
    const activeVariants = product.variants || [];
    if ((product.isVariable || product.hasVariants) && activeVariants.length === 0) {
      toast.error(`El producto ${product.name} no tiene variantes activas para vender.`);
      return;
    }
    if (activeVariants.length > 1) {
      setVariantPickerProduct(product);
      setVariantPickerOpen(true);
      return;
    }
    if (activeVariants.length === 1) {
      handleVariantSelected(product, activeVariants[0]);
      return;
    }
    if (product.trackInventory && product.currentStock !== null && product.currentStock !== undefined && product.currentStock <= 0) {
      if (canViewPosOtherLocations) void openAvailabilityFor(product, 1);
      else toastInsufficientStock(stockBlockedMessage(product, 0));
      return;
    }
    addItem(product);
  };

  const handleVariantSelected = (product: PosProduct, variant: PosProductVariant, requestedQuantity = 1, overrideUnitPrice?: number) => {
    const quantity = normalizeQuantity(String(requestedQuantity), 1);
    const isService = product.itemType === 'SERVICE';
    const warehouseId = isService ? undefined : (selectedWarehouseId || undefined);
    const configuredPrice = isService
      ? getConfiguredPrice(selectedPriceListId, product.id, null, true)
      : getConfiguredPrice(selectedPriceListId, product.id, variant.id);
    const hasOverridePrice = Number.isFinite(overrideUnitPrice);
    const effectivePrice = hasOverridePrice ? Number(overrideUnitPrice) : (configuredPrice ?? 0);
    const priceMissing = !hasOverridePrice && configuredPrice === undefined;
    const variantDescription = variant.attributes?.length
      ? `${product.name} - ${variant.attributes.map((a) => a.value).join(' / ')}`
      : product.name;
    const globalQty = getGlobalCartQuantity(product.id, variant.id, warehouseId);
    const existing = cart.find((i) => i.productId === product.id && i.variantId === variant.id && i.warehouseId === warehouseId);
    const requestedQty = (existing?.quantity || 0) + quantity;

    if (!isService && hasSalesProductPriceListConflict(cart, product.id, selectedPriceListId, existing ? cart.indexOf(existing) : -1, selectedPriceListId, variant.id)) {
      toast.error('Este producto ya está agregado con la misma lista de precios.');
      return;
    }

    if (product.trackInventory && !warehouseId) {
      toast.error('Selecciona una bodega de salida antes de agregar el producto.');
      return;
    }

    if (product.trackInventory && (variant.currentStock == null || requestedQty + globalQty > variant.currentStock)) {
      const available = Math.max(0, Number(variant.currentStock || 0) - globalQty);
      notifyInsufficientStock(`Stock insuficiente para ${variantDescription}. Disponible en esta bodega: ${available}`, product, requestedQty, variant.id);
      return;
    }

    setCart((prev) => {
      const current = prev.find((i) => i.productId === product.id && i.variantId === variant.id && i.warehouseId === warehouseId);
      if (current) {
        return prev.map((i) =>
          i.productId === product.id && i.variantId === variant.id && i.warehouseId === warehouseId
            ? { ...i, ...(hasOverridePrice ? { unitPrice: effectivePrice, priceMissing: false } : {}), quantity: i.quantity + quantity, lineTotal: calculateLineTotal(i.quantity + quantity, hasOverridePrice ? effectivePrice : i.unitPrice) }
            : i,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          productCode: product.code,
          itemType: product.itemType,
          variantId: isService ? undefined : variant.id,
          variant: isService ? null : { id: variant.id, sku: variant.sku, name: variant.name, attributes: variant.attributes },
          warehouseId,
          description: variantDescription,
          commercialNoteSnapshot: product.commercialNote || null,
          quantity,
          unitPrice: effectivePrice,
          priceListId: selectedPriceListId || undefined,
          priceMissing,
          discount: 0,
          taxRate: simplifiedDesign && pricingMode === 'individual' && !includeTax ? 0 : isService ? normalizeCatalogTaxRatePercent(product.taxRate) : NICARAGUA_IVA_RATE,
          lineTotal: calculateLineTotal(quantity, effectivePrice),
        },
      ];
    });
  };

  const addItem = (product: PosProduct, requestedQuantity = 1, overrideUnitPrice?: number) => {
    const quantity = normalizeQuantity(String(requestedQuantity), 1);
    const isService = product.itemType === 'SERVICE';
    const warehouseId = isService ? undefined : (selectedWarehouseId || undefined);
    if (product.trackInventory && !warehouseId) {
      toast.error('Selecciona una bodega de salida antes de agregar el producto.');
      return;
    }
    const configuredPrice = isService
      ? getConfiguredPrice(selectedPriceListId, product.id, null, true)
      : getConfiguredPrice(selectedPriceListId, product.id);
    const hasOverridePrice = Number.isFinite(overrideUnitPrice);
    const effectivePrice = hasOverridePrice ? Number(overrideUnitPrice) : (configuredPrice ?? 0);
    const priceMissing = !hasOverridePrice && configuredPrice === undefined;
    if (priceMissing) {
      toast.warning(`${isService ? 'El servicio' : 'El producto'} "${product.name}" no tiene precio en esta lista. Puedes agregarlo, pero selecciona una lista configurada antes de emitir.`);
    }
    const existing = cart.find((i) => i.productId === product.id && i.warehouseId === warehouseId);
    const globalQty = getGlobalCartQuantity(product.id, undefined, warehouseId);
    const requestedQty = (existing?.quantity || 0) + quantity;

    if (!isService && hasSalesProductPriceListConflict(cart, product.id, selectedPriceListId, existing ? cart.indexOf(existing) : -1, selectedPriceListId)) {
      toast.error('Este producto ya está agregado con la misma lista de precios.');
      return;
    }

    if (product.trackInventory && product.currentStock !== null && product.currentStock !== undefined && requestedQty + globalQty > product.currentStock) {
      notifyInsufficientStock(stockBlockedMessage(product, globalQty), product, requestedQty);
      return;
    }

    setCart((prev) => {
      const current = prev.find((i) => i.productId === product.id && i.warehouseId === warehouseId);

      if (current) {
        return prev.map((i) =>
          i.productId === product.id && i.warehouseId === warehouseId
            ? {
              ...i,
              ...(hasOverridePrice ? { unitPrice: effectivePrice, priceMissing: false } : {}),
              quantity: i.quantity + quantity,
              lineTotal: calculateLineTotal(i.quantity + quantity, hasOverridePrice ? effectivePrice : i.unitPrice),
            }
            : i,
        );
      }

      return [
        ...prev,
        {
          productId: product.id,
          productCode: product.code,
          itemType: product.itemType,
          warehouseId,
          description: product.name,
          commercialNoteSnapshot: product.commercialNote || null,
          quantity,
          unitPrice: effectivePrice,
          priceListId: selectedPriceListId || undefined,
          priceMissing,
          discount: 0,
          // En modo global este valor solo indica si el servicio está gravado.
          taxRate: simplifiedDesign && pricingMode === 'individual' && !includeTax ? 0 : isService ? normalizeCatalogTaxRatePercent(product.taxRate) : NICARAGUA_IVA_RATE,
          lineTotal: calculateLineTotal(quantity, effectivePrice),
        },
      ];
    });
  };

  const addPickedItems = (selections: UnifiedPickSelection[]) => {
    selections.forEach(({ product, variant, quantity }) => {
      if (variant) handleVariantSelected(product as PosProduct, variant as PosProductVariant, quantity);
      else addItem(product as PosProduct, quantity);
    });
  };

  const updateQty = (productId: string, quantity: number, variantId?: string, warehouseId?: string) => {
    const product = productsById.get(productId);
    const finalQty = quantity;
    if (product && product.trackInventory && product.currentStock !== null && product.currentStock !== undefined) {
      const variant = variantId ? product.variants?.find((candidate) => candidate.id === variantId) : undefined;
      const availableStock = variantId ? Number(variant?.currentStock || 0) : Number(product.currentStock);
      const globalQty = getGlobalCartQuantity(productId, variantId, warehouseId);
      if (quantity + globalQty > availableStock) {
        const message = variant
          ? `Stock insuficiente para ${product.name} - ${variant.attributes?.map((attribute) => attribute.value).join(' / ') || variant.name}. Disponible en esta bodega: ${Math.max(0, availableStock - globalQty)}`
          : stockBlockedMessage(product, globalQty);
        notifyInsufficientStock(message, product, quantity, variantId);
        // No se ajusta la cantidad en silencio: se rechaza el cambio y se conserva la cantidad anterior.
        return;
      }
    }

    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId
          && (variantId ? item.variantId === variantId : !item.variantId)
          && item.warehouseId === warehouseId
          ? { ...item, quantity: finalQty, lineTotal: calculateLineTotal(finalQty, item.unitPrice) }
          : item,
      ),
    );
  };

  const removeItem = (productId: string, variantId?: string, warehouseId?: string) => {
    setCart((prev) => prev.filter((item) => !(
      item.productId === productId
      && (variantId ? item.variantId === variantId : !item.variantId)
      && item.warehouseId === warehouseId
    )));
  };

  const refreshCatalog = useCallback(async () => {
    try {
      setProducts(await cajaService.getProducts(productSearch.trim() || undefined, selectedWarehouseId || undefined));
    } catch {
      // Se conserva el catálogo actual si el refresco falla.
    }
  }, [selectedWarehouseId, productSearch]);

  const handleHoldReservation = guard('handleHoldReservation', async (selection: HoldReservationSelection) => {
    if (!canCreatePosHold || (selection.payNow && !canPayPos)) return;
    if (holdSubmittingRef.current) return;
    if (!availabilityProduct) return;
    if (!selectedRegisterId) {
      toast.error('Seleccioná una caja');
      return;
    }
    if (!activeSession) {
      toast.error('La caja no tiene una sesión activa');
      return;
    }

    const product = availabilityProduct;
    const isService = product.itemType === 'SERVICE';
    const configuredPrice = isService
      ? getConfiguredPrice(selectedPriceListId, product.id, null, true)
      : getConfiguredPrice(selectedPriceListId, product.id, availabilityVariantId);
    const selectedVariant = availabilityVariantId
      ? product.variants?.find((variant) => variant.id === availabilityVariantId)
      : undefined;
    const description = selectedVariant?.attributes?.length
      ? `${product.name} - ${selectedVariant.attributes.map((attribute) => attribute.value).join(' / ')}`
      : selectedVariant?.name
        ? `${product.name} - ${selectedVariant.name}`
        : product.name;
    const items: PosHoldItemInput[] = [{
      productId: product.id,
      itemType: product.itemType,
      variantId: isService ? undefined : availabilityVariantId || undefined,
      description,
      commercialNoteSnapshot: product.commercialNote || null,
      quantity: availabilityQuantity,
      unitPrice: configuredPrice ?? 0,
      priceListId: selectedPriceListId || undefined,
      taxRate: isService ? normalizeCatalogTaxRatePercent(product.taxRate) : NICARAGUA_IVA_RATE,
      deliveryWarehouseId: isService ? undefined : selection.deliveryWarehouseId || undefined,
    }];
    const dto: CreatePosHoldDto = {
      registerId: selectedRegisterId,
      sessionId: activeSession.id,
      customerId: selectedCustomerId,
      sellerEmployeeId: selectedSellerEmployeeId || undefined,
      date: emitDate,
      discountPercent: pricingMode === 'global' ? discountPercent || undefined : undefined,
      extraCostDescription: legacyExtraCostFields.extraCostDescription,
      extraCostAmount: legacyExtraCostFields.extraCostAmount > 0 ? legacyExtraCostFields.extraCostAmount : undefined,
      extraCharges: normalizedExtraCharges,
      deliveryDescription: deliveryDescription.trim() || undefined,
      deliveryAmount: deliveryAmount > 0 ? deliveryAmount : undefined,
      pricingMode,
      irRate: 0,
      irTaxId: undefined,
      includeTax,
      priceListId: selectedPriceListId || undefined,
      deliveryClientTenantId: selection.deliveryClientTenantId,
      items,
      currency: 'NIO',
      exchangeRate: Number(activeSession.exchangeRateUSD),
      payNow: false,
      notes: selection.notes,
    };

    if (selection.payNow) {
      setHoldCreateDto(dto);
      setAvailabilityOpen(false);
      setPayments([paymentLine('CASH', 0, 'NIO')]);
      setMixedPaymentEnabled(false);
      setPaymentCurrency('NIO');
      setShowPayment(true);
      return;
    }

    holdSubmittingRef.current = true;
    setHoldSubmitting(true);
    try {
      const res = await cajaService.createHold(dto, createIdempotencyKey('hold'));
      const created = (res as any)?.data || res;
      toast.success(`Venta ${created.number} reservada. El cliente deberá retirarla en la sucursal seleccionada.`);
      setAvailabilityOpen(false);
      setAvailabilityProduct(null);
      setAvailabilityVariantId(null);
      void refreshCatalog();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Error al reservar la venta'));
    } finally {
      holdSubmittingRef.current = false;
      setHoldSubmitting(false);
    }
  });

  const submitHoldCreatePayment = guard('submitHoldCreatePayment', async () => {
    if (!canPayPos) return;
    if (!holdCreateDto || !activeSession || submittingRef.current) return;
    const holdTotal = calculateInvoiceSummary(
      holdCreateDto.items.map((item) => ({
        productId: item.productId || '',
        itemType: item.itemType,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        taxRate: item.taxRate || 0,
        discount: item.discount || 0,
        irRate: 0,
        lineTotal: 0,
      })),
      holdCreateDto.discountPercent || 0,
      holdCreateDto.includeTax !== false,
      holdCreateDto.pricingMode,
      getSalesExtraChargesAmount({ extraCharges: holdCreateDto.extraCharges }),
      holdCreateDto.deliveryAmount || 0,
    ).total;
    const normalizedHoldTotal = roundPaymentAmount(holdTotal);
    const holdTotalBase = roundPaymentAmount(toBaseAmount(normalizedHoldTotal, 'NIO', 1));
    const getHoldPaymentBase = (payment: PosPaymentLine) => getPaymentLineBase(payment, 'NIO');
    const receivedBase = getPaymentTotalBaseForSettlement(
      payments,
      holdTotalBase,
      'NIO',
      baseCurrency,
      convertBetweenCurrencies,
      getHoldPaymentBase,
    );
    const changeBase = getPaymentChangeBase(payments, holdTotalBase, (payment) => getPaymentLineBase(payment, 'NIO'));
    if (changeBase > 0.005 && !cashCoversPaymentChange(payments, holdTotalBase, (payment) => getPaymentLineBase(payment, 'NIO'), 0.005)) {
      toast.error('No se puede dar vuelto de una tarjeta, transferencia o banco. El excedente debe cubrirse con efectivo.');
      return;
    }
    const customerFavorBase = getCustomerFavorBase(holdCreateDto.customerId || selectedCustomerId);
    const customerFavorAppliedBase = payments
      .filter((payment) => payment.method === 'CUSTOMER_BALANCE')
      .reduce((sum, payment) => sum + getPaymentLineBase(payment, 'NIO'), 0);
    if (customerFavorAppliedBase > customerFavorBase + 0.01) {
      toast.error(`El ${favorTerms().term} disponible es de ${formatCurrency(customerFavorBase, baseCurrency)}.`);
      return;
    }
    if (customerFavorAppliedBase > 0.01 && !holdCreateDto.customerId && !selectedCustomerId) {
      toast.error('Selecciona un cliente para aplicar su ' + favorTerms().term + '.');
      return;
    }
    if (receivedBase < holdTotalBase) {
      toast.error('El monto recibido debe ser igual o mayor al total');
      return;
    }
    if (!mixedPaymentEnabled && payments.length === 1 && payments[0]?.method !== 'CASH' && receivedBase > holdTotalBase + 0.005) {
      toast.error('El monto solo puede superar el total cuando el método es efectivo.');
      return;
    }
    if (payments.some((payment) => requiresPaymentReference(payment.method) && !payment.reference?.trim())) {
      toast.error('La transferencia, tarjeta o cheque requiere una referencia');
      return;
    }
    if (salesAccountingRequired && payments.some((payment) => isBankPaymentMethod(payment.method) && !payment.bankAccountId)) {
      toast.error('Selecciona el banco global para cada pago con tarjeta, transferencia o cheque');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    const submitToastId = toast.loading('Cobrando y reservando venta...');
    try {
      const res = await cajaService.createHold(
        { ...holdCreateDto, payments: payments.map((payment) => ({ ...payment, bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? payment.bankAccountId : undefined, cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(payment.method) ? payment.cardCommissionPercent : undefined })), currency: 'NIO', exchangeRate: Number(activeSession.exchangeRateUSD), payNow: true },
        createIdempotencyKey('hold'),
      );
      const created = (res as any)?.data || res;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['finance'] }),
        queryClient.invalidateQueries({ queryKey: ['accounting'] }),
      ]);
      toast.success(`Venta ${created.number} cobrada. Factura ${created.invoiceNumber || ''} emitida desde esta caja.`, { id: submitToastId });
      setShowPayment(false);
      setHoldCreateDto(null);
      setMixedPaymentEnabled(false);
      setAvailabilityProduct(null);
      void refreshCatalog();
    } catch (error: unknown) {
      toast.error(getErrorMessage(error, 'Error al cobrar la venta'), { id: submitToastId });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  });

  const changePricingMode = (mode: PricingMode) => {
    if (mode === pricingMode) return;
    if (simplifiedDesign) {
      // No toca las marcas guardadas: solo ajusta las líneas al modo elegido.
      setCart((current) => current.map((item) => {
        const catalogRate = normalizeCatalogTaxRatePercent(productsById.get(item.productId)?.taxRate);
        const taxRate = item.itemType === 'SERVICE' ? catalogRate : NICARAGUA_IVA_RATE;
        return { ...item, discount: 0, taxRate: mode === 'individual' && !includeTax ? 0 : taxRate };
      }));
      pricingDefaults.update({ pricingMode: mode });
      return;
    }
    if (mode === 'individual') {
      setDiscountPercent(0);
      setCart((current) => current.map((item) => ({
        ...item,
        taxRate: Number(item.taxRate || 0) > 0
          ? Number(item.taxRate)
          : item.itemType === 'SERVICE'
            ? (includeTax ? normalizeCatalogTaxRatePercent(productsById.get(item.productId)?.taxRate) : 0)
            : (includeTax ? NICARAGUA_IVA_RATE : 0),
      })));
    } else {
      setIncludeTax(cart.some((item) => item.itemType === 'SERVICE'
        ? normalizeCatalogTaxRatePercent(productsById.get(item.productId)?.taxRate) > 0
        : Number(item.taxRate || 0) > 0));
      setCart((current) => current.map((item) => item.itemType === 'SERVICE'
        ? { ...item, taxRate: normalizeCatalogTaxRatePercent(productsById.get(item.productId)?.taxRate) }
        : item));
      setDiscountPercent(0);
    }
    setPricingMode(mode);
  };

  const updateCartItemCharges = (
    productId: string,
    changes: Partial<Pick<CartItem, 'taxRate' | 'discount'>>,
    variantId?: string,
    warehouseId?: string,
  ) => {
    setCart((current) => current.map((item) => item.productId === productId
      && item.variantId === variantId
      && item.warehouseId === warehouseId
      ? { ...item, ...changes, taxRate: Math.min(100, Math.max(0, Number(changes.taxRate ?? item.taxRate) || 0)), discount: Math.min(100, Math.max(0, Number(changes.discount ?? item.discount) || 0)) }
      : item));
  };

  const summary = useMemo(
    () => calculateInvoiceSummary(cart, discountPercent, includeTax, pricingMode, extraCostAmount, deliveryAmount),
    [cart, discountPercent, includeTax, pricingMode, extraCostAmount, deliveryAmount],
  );
  const missingPriceMessage = useMemo(() => getMissingSalesPriceMessage(cart), [cart]);

  const selectedRegister = registers.find((r) => r.id === selectedRegisterId);
  const directWarehouseOptions = useMemo(
    () => warehouseOptions.filter((warehouse) => warehouse.canOperate),
    [warehouseOptions],
  );
  // Con una sola bodega operativa no se muestran selectores: queda elegida sola.
  const onlyWarehouseId = directWarehouseOptions.length === 1 ? directWarehouseOptions[0].id : '';
  const hideWarehouseSelect = Boolean(onlyWarehouseId) && selectedWarehouseId === onlyWarehouseId;
  if (onlyWarehouseId && selectedWarehouseId !== onlyWarehouseId) setSelectedWarehouseId(onlyWarehouseId);

  const changeCartItemWarehouse = (item: CartItem, warehouseId: string) => {
    const nextWarehouseId = warehouseId || undefined;
    const product = productsById.get(item.productId);
    if (product?.trackInventory && !nextWarehouseId) {
      toast.error('Selecciona una bodega de salida para este producto.');
      return;
    }
    const nextCart = cart.map((line) => (
      line.productId === item.productId
        && line.variantId === item.variantId
        && line.warehouseId === item.warehouseId
        ? { ...line, warehouseId: nextWarehouseId }
        : line
    ));
    if (hasSalesProductPriceListConflicts(nextCart, selectedPriceListId)) {
      toast.error('No se puede cambiar la bodega: el producto ya usa esa lista de precios en otra línea.');
      return;
    }
    setCart(nextCart);
  };

  const handleCustomerChange = (value: string) => {
    const customerId = value === GENERAL_CUSTOMER_SELECT_VALUE ? undefined : value;
    const customer = customers.find((item) => item.id === customerId);
    const retailList = priceLists.find((list) => String(list.code || '').toUpperCase() === 'RETAIL' || String(list.name || '').toLowerCase().includes('minorista'));
    const nextListId = customer
      ? customer.priceListId || priceLists.find((list) => list.isDefault)?.id || priceLists[0]?.id || ''
      : retailList?.id || priceLists.find((list) => list.isDefault)?.id || priceLists[0]?.id || '';
    const nextCart = cart.map((item) => {
      const isService = productsById.get(item.productId)?.itemType === 'SERVICE';
      const price = isService
        ? getConfiguredPrice(nextListId, item.productId, null, true)
        : getConfiguredPrice(nextListId, item.productId, item.variantId);
      return price === undefined
        ? { ...item, itemType: isService ? 'SERVICE' : item.itemType, priceListId: nextListId || undefined, unitPrice: 0, lineTotal: 0, priceMissing: true }
        : { ...item, itemType: isService ? 'SERVICE' : item.itemType, priceListId: nextListId || undefined, unitPrice: price, lineTotal: calculateLineTotal(item.quantity, price), priceMissing: false };
    });
    if (hasSalesProductPriceListConflicts(nextCart, nextListId)) {
      toast.error('No se puede aplicar esta lista: hay productos repetidos con la misma lista de precios.');
      return;
    }
    setSelectedCustomerId(customerId);
    setSelectedPriceListId(nextListId);
    setCart(nextCart);
  };

  const handlePay = () => {
    if (!canPayPos) return;
    if (cart.length === 0) {
      toast.error('Agregá al menos un producto');
      return;
    }
    if (hasSalesProductPriceListConflicts(cart, selectedPriceListId)) {
      toast.error('No se puede emitir: hay productos repetidos con la misma lista de precios.');
      return;
    }

    if (!selectedRegisterId) {
      toast.error('Seleccioná una caja');
      return;
    }

    if (!activeSession) {
      toast.error('La caja no tiene una sesión activa');
      return;
    }
    if (missingPriceMessage) {
      toast.error(missingPriceMessage);
      return;
    }
    for (const item of cart) {
      const product = productsById.get(item.productId);
      if (product?.itemType === 'SERVICE' && product.isActive === false) {
        toast.error(`El servicio ${product.name || item.description || ''} no está disponible`);
        return;
      }
    }
    setPayments([paymentLine('CASH')]);
    setMixedPaymentEnabled(false);
    setPosCreditEnabled(false);
    setPosCreditDueDate(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    setPaymentCurrency(displayCurrency);
    setCreatedInvoice(null);
    setCreatedTicketCart([...cart]);
    setCreatedPaymentLines([]);
    checkoutIdempotencyKey.current = null;
    setHoldCreateDto(null);
    setShowPayment(true);
  };

  const submitPayment = guard('submitPayment', async (confirmedDuplicate = false) => {
    if (holdCreateDto) {
      await submitHoldCreatePayment();
      return;
    }
    if (!canPayPos) return;
    if (submittingRef.current) return;
    if (!activeSession) return;
    if (missingPriceMessage) {
      toast.error(missingPriceMessage);
      return;
    }
    const documentRate = paymentCurrency === baseCurrency ? 1 : Number(globalRate || activeSession.exchangeRateUSD || 1);
    const totalDocument = roundPaymentAmount(summary.total);
    const totalBase = roundPaymentAmount(toBaseAmount(totalDocument, paymentCurrency, documentRate));
    const getCurrentPaymentBase = (payment: PosPaymentLine) => getPaymentLineBase(payment, paymentCurrency);
    const surplusAllowed = favorSurplusEnabled && Boolean(selectedCustomerId) && !holdCreateDto;
    if (withholding.enabled && !isWithholdingActive(withholding)) {
      toast.error('Indica un porcentaje de retención válido o desactiva la retención.');
      return;
    }
    // Con retención, las líneas que saldan la factura son el dinero (ajustado) más la línea de retención.
    const effectivePayments = applyWithholdingToLines(payments, withholding, paymentCurrency);
    if (isWithholdingActive(withholding) && getPaymentChangeBase(effectivePayments, totalBase, getCurrentPaymentBase) > 0.005) {
      toast.error('Con retención, el monto aplicado no puede superar el total. La retención no genera vuelto.');
      return;
    }
    const split = surplusAllowed ? splitFavorSurplus(effectivePayments, totalBase, getCurrentPaymentBase) : { lines: effectivePayments, favorSurplus: [], surplusBase: 0 };
    const receivedBase = getPaymentTotalBaseForSettlement(
      split.lines,
      totalBase,
      paymentCurrency,
      baseCurrency,
      convertBetweenCurrencies,
      getCurrentPaymentBase,
    );
    const sendBalanceToCredit = Boolean(posCreditEnabled && !holdCreateDto);
    const customerForCredit = selectedCustomerId ? customers.find((customer) => customer.id === selectedCustomerId) : null;
    const creditLimitIsOptional = allowCreditWithoutCustomerLimit;
    const remainingCreditBase = roundPaymentAmount(Math.max(0, totalBase - receivedBase));
    if (sendBalanceToCredit && !selectedCustomerId) {
      toast.error('Selecciona un cliente antes de enviar el saldo a crédito.');
      return;
    }
    if (sendBalanceToCredit && !creditLimitIsOptional && remainingCreditBase > Number(customerForCredit?.availableCredit || 0) + 0.01) {
      toast.error(`El saldo a crédito supera el límite disponible del cliente (${formatCurrency(Number(customerForCredit?.availableCredit || 0), baseCurrency)}).`);
      return;
    }
    if (sendBalanceToCredit && remainingCreditBase > 0.01 && (!posCreditDueDate || Number.isNaN(new Date(`${posCreditDueDate}T12:00:00`).getTime()))) {
      toast.error('Selecciona una fecha válida para el vencimiento del saldo a crédito.');
      return;
    }
    const changeBase = Math.max(0, receivedBase - totalBase);
    if (changeBase > 0.005 && !cashCoversPaymentChange(split.lines, totalBase, (payment) => getPaymentLineBase(payment, paymentCurrency), 0.005)) {
      toast.error('No se puede dar vuelto de una tarjeta, transferencia o banco. El excedente debe cubrirse con efectivo.');
      return;
    }
    const customerFavorBase = getCustomerFavorBase(selectedCustomerId);
    const customerFavorAppliedBase = payments
      .filter((payment) => payment.method === 'CUSTOMER_BALANCE')
      .reduce((sum, payment) => sum + getPaymentLineBase(payment, paymentCurrency), 0);
    if (customerFavorAppliedBase > customerFavorBase + 0.01) {
      toast.error(`El ${favorTerms().term} disponible es de ${formatCurrency(customerFavorBase, baseCurrency)}.`);
      return;
    }
    if (customerFavorAppliedBase > 0.01 && !selectedCustomerId) {
      toast.error('Selecciona un cliente para aplicar su ' + favorTerms().term + '.');
      return;
    }
    if (receivedBase < totalBase && !sendBalanceToCredit) {
      toast.error('El monto recibido debe ser igual o mayor al total');
      return;
    }
    if (!mixedPaymentEnabled && payments.length === 1 && payments[0]?.method !== 'CASH' && receivedBase > totalBase + 0.005) {
      toast.error('El monto solo puede superar el total cuando el método es efectivo.');
      return;
    }
    if (payments.some((payment) => requiresPaymentReference(payment.method) && !payment.reference?.trim())) {
      toast.error('La referencia es obligatoria para transferencia, tarjeta y cheque');
      return;
    }
    if (salesAccountingRequired && payments.some((payment) => isBankPaymentMethod(payment.method, true) && !payment.bankAccountId)) {
      toast.error('Selecciona el banco global para cada pago con tarjeta, transferencia o cheque');
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    const submitToastId = toast.loading(confirmedDuplicate ? 'Emitiendo factura...' : 'Verificando y preparando la factura...');
    try {
      const checkoutPayload = {
        registerId: selectedRegisterId,
        sessionId: activeSession.id,
        customerId: selectedCustomerId,
        sellerEmployeeId: selectedSellerEmployeeId || undefined,
        customCustomerName: selectedCustomerId ? undefined : GENERAL_CUSTOMER_NAME,
        date: emitDate,
        discountPercent: discountPercent || undefined,
        extraCostDescription: legacyExtraCostFields.extraCostDescription,
        extraCostAmount: legacyExtraCostFields.extraCostAmount > 0 ? legacyExtraCostFields.extraCostAmount : undefined,
        extraCharges: normalizedExtraCharges,
        deliveryDescription: deliveryDescription.trim() || undefined,
        deliveryAmount: deliveryAmount > 0 ? deliveryAmount : undefined,
        pricingMode,
        irRate: 0,
        irTaxId: irTaxId || undefined,
        priceListId: selectedPriceListId || undefined,
        items: buildInvoiceItems(cart),
        includeTax,
        currency: paymentCurrency,
        exchangeRate: documentRate,
        ...(split.favorSurplus.length ? { favorSurplus: split.favorSurplus.map((line) => ({ ...line, bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? line.bankAccountId : undefined })) } : {}),
        payments: split.lines.filter((payment) => Number(payment.amount || 0) > 0).map((payment) => ({ ...payment, bankAccountId: (salesAccountingRequired || salesFinanceEnabled) ? payment.bankAccountId : undefined, cardCommissionPercent: !salesAccountingRequired && isCardPaymentMethod(payment.method) ? payment.cardCommissionPercent : undefined })),
        allowPartialPayment: sendBalanceToCredit,
        dueDate: sendBalanceToCredit && remainingCreditBase > 0.01 ? new Date(`${posCreditDueDate}T12:00:00`).toISOString() : undefined,
        ...(confirmedDuplicate && duplicateMatches.length > 0
          ? { duplicateConfirmation: { candidateIds: duplicateMatches.map((match) => match.id) } }
          : {}),
      };

      if (!confirmedDuplicate) {
        const duplicateCheck = await cajaService.checkPotentialDuplicates(checkoutPayload);
        if (duplicateCheck.matches?.length) {
          setDuplicateMatches(duplicateCheck.matches);
          checkoutIdempotencyKey.current = null;
          toast.info('Se requiere confirmar la posible venta duplicada', { id: submitToastId });
          return;
        }
      }

      const idempotencyKey = checkoutIdempotencyKey.current || createIdempotencyKey('checkout');
      checkoutIdempotencyKey.current = idempotencyKey;
      const createdResponse = await cajaService.createInvoice(checkoutPayload, idempotencyKey);
      const created = (createdResponse as any)?.data || createdResponse;

      // Una venta POS crea factura, pago recibido, ingreso financiero y un
      // único asiento contable dentro de la misma transacción. Invalidamos
      // todos los consumidores para que no sigan mostrando una instantánea
      // anterior mientras conservan su staleTime local.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
        queryClient.invalidateQueries({ queryKey: ['finance'] }),
        queryClient.invalidateQueries({ queryKey: ['accounting'] }),
      ]);

      const createdBalance = Number(created.balance || 0);
      toast.success(createdBalance > 0.01
        ? `Factura emitida a crédito. Saldo: ${formatCurrency(createdBalance, created.currency, created.exchangeRate)}`
        : 'Factura emitida exitosamente', { id: submitToastId });
      setCreatedInvoice(created);
      setCreatedPaymentLines(split.lines.filter((payment) => Number(payment.amount || 0) > 0));
      setCreatedExchangeRate(Number(activeSession.exchangeRateUSD));
      setCreatedPaymentCurrency(paymentCurrency);
      setCreatedOperationLabel('Factura emitida correctamente');
      setShowPayment(false);
      setMixedPaymentEnabled(false);
      setPosCreditEnabled(false);
      setDuplicateMatches([]);
      checkoutIdempotencyKey.current = null;

      // Limpiar datos en memoria de esta caja
      setCart([]);
      setEmitDate(getTodayInputDate());
      setDiscountPercent(0);
      setExtraCharges([]);
      setDeliveryDescription('');
      setDeliveryAmount(0);
      cartSessions.current.delete(selectedRegisterId);
      setCartSessionRevision((current) => current + 1);

      await loadRecentInvoices(selectedRegisterId);

      // Verificamos si existen otras cajas en la "cola" con productos pendientes
      const pendingSessionEntry = Array.from(cartSessions.current.entries()).find(([_id, session]) => session.cart && session.cart.length > 0);

      if (!pendingSessionEntry) {
        setSelectedCustomerId(undefined); // Solo borrar cliente global si no hay mas cajas
      } else {
        handleRegisterChange(pendingSessionEntry[0], true); // skipSave = true
      }
    } catch (error: unknown) {
      if ((error as any)?.status) checkoutIdempotencyKey.current = null;
      const errorData = (error as any)?.data;
      if ((error as any)?.code === 'POTENTIAL_DUPLICATE_SALE' && Array.isArray(errorData?.matches)) {
        setDuplicateMatches(errorData.matches);
        checkoutIdempotencyKey.current = null;
        toast.info('Se requiere confirmar la posible venta duplicada', { id: submitToastId });
        return;
      }
      toast.error(getErrorMessage(error, 'Error al emitir factura'), { id: submitToastId });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  });

  const clearCart = () => {
    setCart([]);
    setEmitDate(getTodayInputDate());
    setDiscountPercent(0);
    setExtraCharges([]);
    setDeliveryDescription('');
    setDeliveryAmount(0);
    setPricingMode('global');
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-8 animate-spin text-primary" />
      </div>
    );
  }

  const isAutoClosePending = activeSession?.status === 'COUNTING' && Boolean(activeSession.autoClosePendingAt);
  const isRegisterDisabled = Boolean(selectedRegister) && activeSession?.status !== 'OPEN';
  const showPosMovement = posCashOptionsQuery.data?.posCashMovement === true
    && canPerform('RETAIL_CASH_CONTROL', 'movement')
    && hasOpenCashSession
    && !isAutoClosePending;

  const getHistoryRowParts = (inv: PosInvoice) => {
    const statusLabel = inv.status === 'PAID' ? 'PAGADA' : inv.status === 'DRAFT' ? 'BORRADOR' : inv.status === 'VOIDED' ? 'ANULADA' : inv.status === 'CANCELLED' ? 'CANCELADA' : inv.status;
    const isExportingThis = exportingInvoiceId === inv.id;
    const cancellationRequested = cancellationRequestedIds.includes(inv.id)
      || Boolean((inv as PosInvoice & { cancellationRequests?: { status?: string }[] }).cancellationRequests?.some((request) => ['PENDING', 'PROCESSING', 'FAILED'].includes(String(request.status || '').toUpperCase())));
    const canCancelThis = canRequestInvoiceCancellation && !cancellationRequested && ['PAID', 'PARTIAL', 'PENDING', 'CREDIT', 'OVERDUE'].includes(String(inv.status || '').toUpperCase());
    return {
      status: (
        <div className="flex flex-wrap items-center gap-1">
          <Badge className={cn('border-none text-[9px]', getSalesInvoiceStatusColor(inv.status))}>{statusLabel}</Badge>
          {cancellationRequested && <Badge variant="outline" className="text-[9px]">Anulación solicitada</Badge>}
        </div>
      ),
      actions: (
        <>
          <PdfDownloadButton
            size="sm"
            className="h-7 px-2 text-[10px]"
            label=""
            disabled={isExportingThis}
            includePageSizes
            includeRoll
            onDownload={(format) => void handleExportInvoicePDF(inv, format)}
          />
          {canCancelThis && <Button type="button" variant="ghost" size="icon" className="size-7 rounded-lg text-destructive hover:bg-destructive/10" aria-label={`Solicitar anulación de ${inv.number}`} title="Solicitar anulación" onClick={() => { setHistoryOpen(false); setCancelInvoiceTarget(inv); setCancelInvoiceReason(''); setCancelInvoiceReasonAttempted(false); }}><Ban className="size-4" /></Button>}
        </>
      ),
    };
  };

  const renderInvoiceHistory = () => recentInvoices.length === 0 ? (
    <p className="text-xs text-muted-foreground text-center py-4">
      No hay facturas emitidas en esta sesión.
    </p>
  ) : (
    <div className="space-y-2 max-h-60 overflow-y-auto">
      {recentInvoices.map((inv) => {
        const row = getHistoryRowParts(inv);
        return (
          <div key={inv.id} className="rounded-xl border border-border/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="basis-full min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="whitespace-nowrap font-mono text-[10px] text-muted-foreground">{inv.number}</span>
                {row.status}
              </div>
              <p className="text-[10px] text-muted-foreground truncate">
                {getInvoiceCustomerName(inv)} &middot; {formatInvoiceDate(inv.date, inv.createdAt)}
              </p>
            </div>
            <div className="flex w-full items-center gap-2">
              <span className="mr-auto text-xs font-black font-mono">{formatCurrency(inv.total)}</span>
              {row.actions}
            </div>
          </div>
        );
      })}
    </div>
  );

  if (registers.length === 0) {
    const availabilityMessage = (() => {
      if (!registerAvailability) {
        return {
          title: 'No se puede verificar el acceso a POS',
          description: 'No fue posible confirmar si existen cajas o sucursales configuradas. Intenta actualizar la vista o contacta al administrador.',
        };
      }
      if (registerAvailability.totalRegisters === 0 && registerAvailability.totalBranches === 0) {
        return {
          title: 'No hay sucursales ni cajas configuradas',
          description: 'Primero registra una sucursal y crea al menos una caja activa desde la configuración del equipo para comenzar a facturar.',
        };
      }
      if (registerAvailability.totalRegisters === 0) {
        return {
          title: 'No hay cajas configuradas',
          description: 'Ya existen sucursales, pero todavía no hay cajas registradoras. Crea una caja activa desde la configuración del equipo para comenzar a facturar.',
        };
      }
      if (registerAvailability.activeBranches === 0) {
        return {
          title: 'No hay sucursales activas',
          description: 'Hay cajas registradas, pero no existe una sucursal activa a la que puedan asociarse. Activa o configura una sucursal desde la configuración del equipo.',
        };
      }
      if (registerAvailability.activeRegisters === 0) {
        return {
          title: 'No hay cajas activas',
          description: 'Las cajas registradas están inactivas. Activa al menos una caja desde la configuración del equipo para comenzar a facturar.',
        };
      }
      return {
        title: 'Acceso restringido a POS',
        description: 'Hay cajas activas en el sistema, pero tu usuario no tiene acceso a ninguna. Contacta al administrador para que te asigne una caja desde la configuración del equipo.',
      };
    })();

    if (loading) {
      return (
        <BoneyardSkeleton
          name="sales-pos-shell"
          loading
          select="viewport"
          animate="shimmer"
          fallback={<div className="space-y-4 rounded-2xl border border-border/40 p-6"><div className="h-14 w-full animate-pulse rounded-xl bg-muted/40" /><div className="h-72 w-full animate-pulse rounded-2xl bg-muted/30" /></div>}
        >
          <div />
        </BoneyardSkeleton>
      );
    }
    return (
      <>
        <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
          <div className="size-20 rounded-full bg-rose-500/10 flex items-center justify-center mb-6">
            <CreditCard className="size-10 text-rose-500" />
          </div>
          <h2 className="nh-module-title text-foreground mb-2">{availabilityMessage.title}</h2>
          <p className="text-muted-foreground max-w-md mb-6">
            {availabilityMessage.description}
          </p>
          {canOpenRegisterManager ? (
            <Button onClick={() => setManageCajasOpen(true)} className="gap-2 rounded-xl font-bold">
              <Settings2 className="size-4" /> Configurar caja
            </Button>
          ) : (
            <p className="text-sm font-bold text-destructive" role="status">Sin permiso para configurar cajas</p>
          )}
        </div>
        {canOpenRegisterManager && <AdministrarCajasModal
          open={manageCajasOpen}
          onOpenChange={setManageCajasOpen}
          onRegistersChanged={() => {
            loadInitialData();
            setActiveSession(null);
          }}
          permissionModule="RETAIL_CASH_CONTROL"
        />}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <Dialog open={cashQueueOpen && hasOpenCashSession} onOpenChange={setCashQueueOpen}>
        <DialogContent className="max-h-[85dvh] w-[calc(100%-2rem)] !max-w-3xl overflow-y-auto p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-10">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-primary/15 p-2.5 text-primary"><BellRing className="size-5" /></div>
              <div>
                <DialogTitle className="text-sm font-black uppercase tracking-tight">Documentos enviados a caja</DialogTitle>
                <DialogDescription className="mt-0.5 max-w-3xl text-[11px] text-muted-foreground">Toma una factura o crédito pendiente y registra el cobro desde esta sesión. Reconciliar libera reservas vencidas y retira documentos ya pagados o anulados.</DialogDescription>
              </div>
              <Badge className="border-none bg-primary/15 text-primary">{cashQueue.length}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canImportPosInvoices && <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 border-primary/30 text-xs font-bold text-primary" onClick={() => { setCashQueueOpen(false); setSalesImportOpen(true); }}>
                <Upload className="size-3.5" /> Importar Excel
              </Button>}
              {canReconcilePosQueue && (['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'ADMINISTRADOR'].includes(String(user?.role || '').toUpperCase()) || user?.isPlatformAdmin) && <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 text-xs font-bold" onClick={() => void handleReconcileCashQueue()} disabled={reconcilingQueue} title="Libera reservas vencidas y marca como procesadas las entradas cuyo documento ya fue pagado" aria-label="Reconciliar cola de caja">{reconcilingQueue ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />} {reconcilingQueue ? 'Reconciliando…' : 'Reconciliar'}</Button>}
              <Button type="button" variant="ghost" size="sm" className="h-8 gap-1.5 text-xs font-bold" onClick={() => void loadCashQueue()} disabled={cashQueueLoading}>
                <RefreshCw className={cn('size-3.5', cashQueueLoading && 'animate-spin')} /> Actualizar
              </Button>
            </div>
          </div>
          <div>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground" aria-live="polite">
             <span className={cn('inline-flex items-center gap-1.5', cashQueueConnection === 'ERROR' ? 'text-destructive' : 'text-primary')}>
               <span className={cn('size-1.5 rounded-full', cashQueueConnection === 'ERROR' ? 'bg-destructive' : cashQueueConnection === 'RECONNECTING' ? 'bg-primary animate-pulse' : 'bg-primary')} />
              {cashQueueConnection === 'LIVE' ? 'En vivo' : cashQueueConnection === 'RECONNECTING' ? 'Reconectando' : cashQueueConnection === 'ERROR' ? 'Canal no disponible' : 'Conectando'}
            </span>
            <span>Última sincronización: {cashQueueLastSyncAt ? cashQueueLastSyncAt.toLocaleTimeString('es-NI') : 'Sin sincronización confirmada'}</span>
          </div>
          {cashQueueError && (
            <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <span><AlertCircle className="mr-1.5 inline size-4" />{cashQueueError}{cashQueue.length > 0 ? ' Se conservan los datos de la última sincronización correcta.' : ''}</span>
              <Button type="button" variant="outline" size="sm" className="h-7 border-destructive/30 text-xs text-destructive" onClick={() => void loadCashQueue()} disabled={cashQueueLoading}>Reintentar</Button>
            </div>
          )}
          {cashQueue.length > 0 ? (
            <div className="mt-4 grid max-h-[12rem] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {cashQueue.map((queue) => {
                const document = getQueueDocument(queue);
                if (!document) return null;
                const isCreditQueue = Boolean(queue.creditNoteId || queue.creditNote);
                const customer = document.customer?.name || document.customCustomerName || GENERAL_CUSTOMER_NAME;
                const isMine = queue.status === 'CLAIMED' && queue.claimedById === user?.id;
                const canForceRelease = ['ADMIN', 'SUPER_ADMIN', 'SUPERADMIN', 'ADMINISTRADOR'].includes(String(user?.role || '').toUpperCase()) || Boolean(user?.isPlatformAdmin);
                const canRelease = isMine || canForceRelease;
                return (
                  <div key={queue.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/50 bg-background/80 p-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2"><span className="font-black">{document.number}</span><Badge variant="outline" className="text-[9px]">{isCreditQueue ? 'Crédito' : 'Factura'}</Badge><Badge variant="outline" className="text-[9px]">{queue.status === 'PENDING' ? 'Pendiente' : isMine ? 'Tomada por mí' : `Tomada por ${queue.claimedBy?.name || 'otro cajero'}`}</Badge></div>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{customer}</p>
                      <p className="mt-1 font-mono text-sm font-black text-primary">{document.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(Number(document.balance || 0))} <span className="font-sans text-[10px] font-medium text-muted-foreground">pendiente</span></p>
                      {queue.status === 'CLAIMED' && queue.claimExpiresAt && <p className="mt-1 text-[10px] font-semibold text-primary">Reserva hasta {new Date(queue.claimExpiresAt).toLocaleTimeString('es-NI')}</p>}
                    </div>
                    <div className="flex items-center gap-2">
                      {canClaimPosQueue && queue.status === 'PENDING' && <Button type="button" size="sm" className="h-9 rounded-lg bg-primary text-xs font-black text-primary-foreground hover:bg-primary/90" onClick={() => void handleClaimCashQueue(queue)} disabled={queueClaimingId !== null}><CheckCircle2 className={cn('mr-1.5 size-4', queueClaimingId === queue.id && 'animate-pulse')} /> {queueClaimingId === queue.id ? 'Tomando…' : `Tomar ${isCreditQueue ? 'crédito' : 'factura'}`}</Button>}
                       {canReleasePosQueue && queue.status === 'CLAIMED' && canRelease && <Button type="button" variant="outline" size="sm" className="h-9 rounded-lg border-primary/40 text-xs font-black text-primary" onClick={() => void handleReleaseCashQueue(queue)} disabled={queueReleasingId !== null}>{queueReleasingId === queue.id ? 'Liberando…' : 'Liberar'}</Button>}
                      {canPayPosQueue && isMine && <Button type="button" size="sm" className="h-9 rounded-lg bg-primary text-xs font-black" onClick={() => { setCashQueueOpen(false); setQueueInvoice(queue); setQueuePayments([paymentLine('CASH', Number(document.balance || 0), document.currency)]); setQueueMixedPaymentEnabled(false); setQueuePartialPaymentEnabled(false); }}>Cobrar ahora</Button>}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : cashQueueError ? null : (
            <p className="mt-4 rounded-xl border border-dashed border-border/60 px-3 py-3 text-xs text-muted-foreground">No hay facturas pendientes enviadas a caja.</p>
          )}
          </div>
        </DialogContent>
      </Dialog>

      {isRegisterDisabled ? (
        <div className="flex flex-col items-center justify-center py-24 px-4 text-center border-2 border-dashed border-border/50 rounded-2xl bg-muted/10">
          <div className="size-24 rounded-full bg-destructive/10 flex items-center justify-center mb-6">
            <AlertCircle className="size-12 text-destructive" />
          </div>
          <h2 className="nh-module-title text-foreground mb-3">
            {isAutoClosePending ? 'Arqueo pendiente de cierre automático' : activeSession?.status === 'COUNTING' ? 'Caja en arqueo manual' : 'Caja Cerrada'}
          </h2>
          <p className="text-muted-foreground max-w-lg mb-8 text-sm">
            {isAutoClosePending
              ? 'Esta caja está bloqueada por el cierre automático. Completa el arqueo y cierre desde Control de Caja para volver a facturar.'
              : activeSession?.status === 'COUNTING'
                ? 'Esta caja está en proceso de arqueo y no puede emitir facturas hasta completar o resolver el cierre.'
                : 'Esta caja no tiene una sesión activa o ya fue cerrada. Debe aperturar la caja para poder agregar productos y emitir facturas.'}
          </p>

          <div className="flex flex-col items-center gap-6 w-full max-w-sm">
            <div className="space-y-1.5 w-full text-left" data-tour="pos-register">
              <Label className="text-[10px] uppercase font-black tracking-widest text-muted-foreground ml-1">Cambiar Caja Operativa</Label>
              <Select value={selectedRegisterId} onValueChange={handleRegisterChange}>
                <SelectTrigger className="h-12 rounded-xl border-border/60"><SelectValue placeholder="Seleccionar caja" /></SelectTrigger>
                <SelectContent>
                  {registers.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      <span className={!r.hasActiveSession ? 'text-muted-foreground' : ''}>
                        {r.code} - {r.name}{r.activeSessionStatus === 'COUNTING' ? (r.autoClosePendingAt ? ' (cierre automático pendiente)' : ' (en arqueo)') : !r.hasActiveSession && ' (sin sesión)'}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              size="lg"
              onClick={() => onNavigateToControlCaja?.(selectedRegisterId)}
              className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase tracking-widest"
            >
              <Coins className="mr-2 size-5" />
              {isAutoClosePending ? 'Ir a Control de Caja para completar' : 'Ir a Control de Caja para Abrir'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-6">
          <div className="space-y-5">
            <Card className="min-w-0 border-border/50 shadow-sm">
              <CardContent className="min-w-0 p-4 sm:p-5">
                <h3 className="mb-5 flex items-center gap-2 text-sm font-black uppercase tracking-tight">
                  <SalesAccountingLegend flow="pos" paymentMethod={payments[0]?.method} presentation="tooltip" />
                  <Receipt className="size-4 text-primary" /> Datos de la factura
                  <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                  {showPosMovement && (
        <Button type="button" variant="outline" className="h-10 shrink-0 gap-2 rounded-xl border-primary/30 text-xs font-bold normal-case tracking-normal text-primary" onClick={() => setMovementOpen(true)} aria-haspopup="dialog" title="Registrar una entrada o salida de caja">
          <ArrowLeftRight className="size-4" /> Movimiento
        </Button>
                  )}
                  {simplifiedDesign && (
        <Button type="button" variant="outline" className="h-10 shrink-0 gap-2 rounded-xl border-primary/30 text-xs font-bold normal-case tracking-normal text-primary" onClick={() => setHistoryOpen(true)} aria-haspopup="dialog" title="Ver, descargar o anular las facturas de esta caja">
          <Clock className="size-4" /> Historial
        </Button>
                  )}
                  {onNavigateToControlCaja && canPerform('RETAIL_CASH_CONTROL', 'view') && (
        <Button type="button" variant="outline" className="h-10 shrink-0 gap-2 rounded-xl border-primary/30 text-xs font-bold normal-case tracking-normal text-primary" onClick={() => onNavigateToControlCaja(selectedRegisterId || undefined)} title="Ir a Control de Caja para hacer el arqueo">
          <Calculator className="size-4" /> Arqueo
        </Button>
                  )}
                  {hasOpenCashSession && (
        <Button type="button" variant="outline" size="icon" className="relative size-10 shrink-0 rounded-xl border-primary/30 text-primary" onClick={() => setCashQueueOpen(true)} aria-haspopup="dialog" aria-label={`Documentos enviados a caja: ${cashQueue.length}`} title="Documentos enviados a caja">
          <BellRing className="size-5" />
          {(cashQueue.length > 0 || cashQueueError) && <span aria-hidden="true" className={cn('absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-black', cashQueueError ? 'bg-destructive text-destructive-foreground' : 'bg-primary text-primary-foreground')}>{cashQueueError ? '!' : cashQueue.length}</span>}
        </Button>
                  )}
                  </span>
                </h3>
                <div className={cn('grid min-w-0 grid-cols-1 gap-5 sm:grid-cols-2', hideWarehouseSelect ? 'lg:grid-cols-4' : 'lg:grid-cols-5')}>
                  <div className="min-w-0 space-y-3" data-tour="pos-register">
                    <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Caja Operativa</Label>
                    <Select value={selectedRegisterId} onValueChange={handleRegisterChange}>
                      <SelectTrigger className="!h-11 w-full min-w-0 rounded-xl"><SelectValue placeholder="Seleccionar caja" /></SelectTrigger>
                      <SelectContent>
                        {registers.map((r) => (
                          <SelectItem key={r.id} value={r.id}>
                            <span className={!r.hasActiveSession ? 'text-muted-foreground' : ''}>
                              {r.code} - {r.name}{r.activeSessionStatus === 'COUNTING' ? (r.autoClosePendingAt ? ' (cierre automático pendiente)' : ' (en arqueo)') : !r.hasActiveSession && ' (sin sesión)'}
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {!hideWarehouseSelect && (
                    <div className="min-w-0 space-y-3" data-tour="pos-warehouse">
                      <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Bodega de salida</Label>
                      <div className="relative">
                        <Store className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-primary" />
                        <Select
                          value={selectedWarehouseId}
                          onValueChange={(value) => setSelectedWarehouseId(value)}
                          disabled={isRegisterDisabled || directWarehouseOptions.length === 0}
                        >
                          <SelectTrigger className="!h-11 w-full min-w-0 rounded-xl border-primary/20 bg-primary/[0.04] pl-10 pr-3 shadow-sm">
                            <SelectValue placeholder={directWarehouseOptions.length > 0 ? 'Seleccionar bodega' : 'Sin bodegas operativas'} />
                          </SelectTrigger>
                          <SelectContent>
                            {directWarehouseOptions.map((warehouse) => (
                              <SelectItem key={warehouse.id} value={warehouse.id}>
                                <span className="truncate font-semibold">{warehouse.name}</span>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}
                  <div className="min-w-0 space-y-3" data-tour="pos-customer">
                    <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Cliente / Empresa</Label>
                    <Combobox
                      options={[
                        { label: GENERAL_CUSTOMER_NAME, value: GENERAL_CUSTOMER_SELECT_VALUE },
                        ...customers.map(c => ({ label: getCustomerDisplayName(c), value: c.id, description: getCustomerPickerDescription(c) || undefined }))
                      ]}
                      value={selectedCustomerId ?? GENERAL_CUSTOMER_SELECT_VALUE}
                      onChange={handleCustomerChange}
                      disabled={isRegisterDisabled}
                      placeholder={GENERAL_CUSTOMER_NAME}
                      emptyMessage="No se encontraron clientes"
                      className="!h-11 w-full min-w-0 rounded-xl text-sm font-normal"
                    />
                    <p className="text-[10px] text-muted-foreground">
                      Lista de precios: <span className="font-semibold text-foreground">{priceLists.find((list) => sameSalesId(list.id, selectedPriceListId))?.name || 'No configurada'}</span>
                    </p>
                  </div>
                  <div className="min-w-0 space-y-3" data-tour="pos-seller">
                    <Label htmlFor="pos-seller" className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Vendedor</Label>
                    <Select value={selectedSellerEmployeeId || '__none__'} onValueChange={(value) => setSelectedSellerEmployeeId(value === '__none__' ? '' : value)} disabled={isRegisterDisabled}>
                      <SelectTrigger id="pos-seller" className="!h-11 w-full min-w-0 rounded-xl"><SelectValue placeholder="Seleccionar vendedor" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Sin vendedor</SelectItem>
                        {employees.map((employee) => (
                          <SelectItem key={employee.id} value={employee.id}>
                            {firstReadable(employee.name, `${employee.firstName || ''} ${employee.lastName || ''}`.trim(), employee.id)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground">La comisión se toma automáticamente de la escala configurada.</p>
                  </div>
                  <div className="min-w-0 space-y-3" data-tour="pos-date">
                    <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Fecha de Emisión</Label>
                    <Input type="date" clearable={false} value={emitDate} onChange={(e) => setEmitDate(e.target.value || getTodayInputDate())} disabled={isRegisterDisabled} className="!h-11 !w-full !py-0 rounded-xl" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <VoiceSaleComposer
              products={products}
              disabled={isRegisterDisabled}
              featureEnabled={voiceDictationEnabled}
              compact
              onApply={(lines, metadata) => {
                if (metadata.customerText) {
                  const matchedCustomer = customers.find((customer) => customerMatchesSearch(customer, metadata.customerText || ''));
                  if (matchedCustomer) handleCustomerChange(matchedCustomer.id);
                  else toast.warning(`No encontré el cliente “${metadata.customerText}”; la venta quedará sin cliente seleccionado.`);
                }
                if (metadata.paymentMethod && metadata.total !== null) {
                  setPayments([paymentLine(metadata.paymentMethod as PosPaymentLine['method'], metadata.total)]);
                }
                const dictatedPrice = metadata.unitPrice !== null && lines.length === 1
                  ? (metadata.unitPriceCurrency && metadata.unitPriceCurrency !== paymentCurrency
                    ? convertBetweenCurrencies(metadata.unitPrice, metadata.unitPriceCurrency, paymentCurrency, 1, Number(globalRate || activeSession?.exchangeRateUSD || 1))
                    : metadata.unitPrice)
                  : undefined;
                if (metadata.unitPrice !== null && lines.length !== 1) {
                  toast.warning('Detecté un precio dictado, pero hay varias líneas. Revisá el precio de cada producto en el detalle.');
                }
                lines.forEach((line) => {
                  const activeVariants = (line.product.variants || []).filter((variant) => variant.isActive !== false);
                  const selectedVariant = line.variantName
                    ? activeVariants.find((variant) => String(variant.name || '').trim().toLocaleLowerCase('es-NI') === String(line.variantName || '').trim().toLocaleLowerCase('es-NI'))
                    : activeVariants.length === 1 ? activeVariants[0] : undefined;
                  if (line.variantName && !selectedVariant) {
                    toast.error(`No encontré la variante “${line.variantName}” de ${line.product.name}. Revisala en el detalle.`);
                    return;
                  }
                  if (activeVariants.length > 1 && !selectedVariant) {
                    toast.warning(`Seleccioná la variante de ${line.product.name} antes de cobrar.`);
                    return;
                  }
                  if (selectedVariant) handleVariantSelected(line.product, selectedVariant, line.quantity, dictatedPrice);
                  else addItem(line.product, line.quantity, dictatedPrice);
                });
              }}
            />

            {unifiedPicker ? (
              <Card className="border-border/50 shadow-sm" data-tour="pos-catalog">
                <CardContent className="p-4">
                  <Button type="button" className="h-12 w-full gap-2 rounded-xl font-black" disabled={isRegisterDisabled} onClick={() => setItemPickerOpen(true)}>
                    <Plus className="size-4" /> Agregar productos y servicios
                  </Button>
                </CardContent>
              </Card>
            ) : (
            <Card className="border-border/50 shadow-sm" data-tour="pos-catalog">
              <CardContent className="p-5">
                <div className="mb-4 space-y-3">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight">Catálogo de venta</h3>
                    <p className="mt-1 text-[11px] text-muted-foreground">{filteredProducts.length} {catalogItemFilter === 'SERVICE' ? 'servicios' : catalogItemFilter === 'PRODUCT' ? 'productos' : 'artículos'} disponibles</p>
                  </div>
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-2">
                      {canViewPosOtherLocations && <label
                        title="Muestra en cada producto un botón para consultar su disponibilidad en otras sucursales"
                        className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-xl border border-border/60 bg-muted/30 px-2.5 text-[10px] font-black uppercase tracking-wider text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground select-none"
                      >
                        <input
                          type="checkbox"
                          checked={showAvailabilityAction}
                          onChange={(event) => setShowAvailabilityAction(event.target.checked)}
                          className="size-3.5 accent-primary"
                        />
                        Disponibilidad
                      </label>}
                      <div className="inline-flex h-8 items-center rounded-xl border border-border/60 bg-muted/30 p-1" role="group" aria-label="Vista del catálogo">
                        <button
                          type="button"
                          aria-pressed={catalogView === 'list'}
                          onClick={() => setCatalogView('list')}
                          className={`flex h-6 items-center gap-1 rounded-lg px-2.5 text-[10px] font-black uppercase tracking-wider transition-all ${catalogView === 'list' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                          <List className="size-3" /> Lista
                        </button>
                        <button
                          type="button"
                          aria-pressed={catalogView === 'catalog'}
                          onClick={() => setCatalogView('catalog')}
                          className={`flex h-6 items-center gap-1 rounded-lg px-2.5 text-[10px] font-black uppercase tracking-wider transition-all ${catalogView === 'catalog' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                          <LayoutGrid className="size-3" /> Catálogo
                        </button>
                      </div>
                    </div>
                    <div className="relative w-full sm:w-72">
                      {isSearching ? (
                        <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground animate-spin" />
                      ) : (
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                      )}
                      <Input
                        value={productSearch}
                        onChange={(e) => setProductSearch(e.target.value)}
                        placeholder="Buscar producto o servicio..."
                        disabled={isRegisterDisabled}
                        className="pl-9 h-8 w-full rounded-lg text-xs focus-visible:ring-primary focus-visible:border-primary"
                      />
                    </div>
                  </div>
                </div>
                <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/20 p-1.5" role="group" aria-label="Tipo de artículo">
                  <span className="px-2 text-[10px] font-black uppercase tracking-wider text-muted-foreground">Mostrar:</span>
                  {([
                    ['ALL', 'Todos'],
                    ['PRODUCT', 'Productos'],
                    ['SERVICE', 'Servicios'],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={catalogItemFilter === value}
                      onClick={() => setCatalogItemFilter(value)}
                      className={cn('rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-wider transition-colors', catalogItemFilter === value ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mb-4 grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3">
                  <Select value={catalogBrandFilter} onValueChange={setCatalogBrandFilter}>
                    <SelectTrigger aria-label="Filtrar por marca"><SelectValue placeholder="Todas las marcas" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las marcas</SelectItem>
                      {catalogBrands.map((brand) => <SelectItem key={brand} value={brand}>{brand}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={catalogCategoryFilter} onValueChange={setCatalogCategoryFilter}>
                    <SelectTrigger aria-label="Filtrar por categoría"><SelectValue placeholder="Todas las categorías" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todas las categorías</SelectItem>
                      {catalogCategories.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={catalogAvailabilityFilter} onValueChange={(value) => setCatalogAvailabilityFilter(value as CatalogAvailabilityFilter)}>
                    <SelectTrigger aria-label="Filtrar disponibilidad"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todo</SelectItem>
                      <SelectItem value="AVAILABLE">Disponibles</SelectItem>
                      <SelectItem value="EMPTY">Sin existencias</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {catalogView === 'list' ? (
                  <div className="@container overflow-y-auto overflow-x-auto rounded-xl border border-border/50 max-h-80 sm:max-h-96">
                    {/* Vista lista para móvil */}
                    <div className="divide-y divide-border/25 sm:hidden">
                      {filteredProducts.slice(0, 30).map((prod) => (
                        <div key={prod.id} className="p-3 hover:bg-muted/20 transition-colors space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <Badge variant="outline" className="font-mono text-[9px] text-primary">{prod.code}</Badge>
                              <Badge variant="secondary" className="text-[9px]">{prod.itemType === 'SERVICE' ? 'Servicio' : 'Producto'}</Badge>
                              {prod.itemType === 'SERVICE' ? (
                                <Badge variant="outline" className={`text-[9px] px-1.5 py-0 font-mono ${prod.isActive !== false ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/5" : "text-rose-500 border-rose-500/30 bg-rose-500/5"}`}>
                                  {prod.isActive !== false ? 'Disponible' : 'No disp.'}
                                </Badge>
                              ) : (
                                prod.trackInventory && (
                                  <Badge variant="outline" className={`shrink-0 whitespace-nowrap px-2.5 py-1 text-xs font-black ${prod.currentStock == null || !selectedWarehouseId ? "text-muted-foreground border-border" : prod.currentStock > 0 ? "border-primary bg-primary text-primary-foreground" : "border-destructive bg-destructive text-destructive-foreground"}`}>
                                    {getSalesStockOptionLabel(prod, selectedWarehouseId)}
                                  </Badge>
                                )
                              )}
                            </div>
                            <span className="font-mono text-xs font-black text-primary shrink-0 whitespace-nowrap">
                              {getCatalogPrice(prod) === undefined ? <span className="text-[10px] text-rose-500 font-bold uppercase">Sin precio</span> : formatCurrency(getCatalogPrice(prod) ?? 0)}
                            </span>
                          </div>
                          <div>
                            <p className="text-xs font-bold text-foreground leading-snug">{prod.name}</p>
                            {prod.brand && <p className="text-[10px] font-bold text-primary uppercase mt-0.5">{prod.brand}{prod.brandCustomerName ? ` · ${prod.brandCustomerName}` : ''}</p>}
                          </div>
                          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                            <Button size="sm" variant="default" onClick={() => handleAddOrCheck(prod)}
                              disabled={isRegisterDisabled || (prod.itemType === 'SERVICE' ? prod.isActive === false : (!canViewPosOtherLocations && prod.trackInventory && prod.currentStock != null && prod.currentStock <= 0))}
                              className="h-7 text-[10px] font-bold rounded-lg px-2.5">
                              <Plus className="mr-1 size-3" /> {prod.itemType === 'SERVICE' ? (prod.isActive === false ? 'No Disp.' : 'Agregar') : (prod.trackInventory && (!prod.currentStock || prod.currentStock <= 0) ? (canViewPosOtherLocations ? 'Ver otras sucursales' : 'Sin existencias') : 'Agregar')}
                            </Button>
                            {canViewPosOtherLocations && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                              <Button size="sm" variant="ghost"
                                onClick={() => setOtherLocationsProduct(prod)}
                                disabled={isRegisterDisabled}
                                aria-label={`Ver existencias de ${prod.name} en otras ubicaciones`}
                                className="h-7 text-[10px] font-bold text-primary rounded-lg px-2">
                                <MapPin className="mr-1 size-3" /> Otras ubicaciones
                              </Button>
                            )}
                            {canViewPosOtherLocations && showAvailabilityAction && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                              <Button size="sm" variant="outline"
                                onClick={() => void openAvailabilityFor(prod, cart.find((item) => item.productId === prod.id)?.quantity || 1)}
                                disabled={isRegisterDisabled}
                                title={`Consultar disponibilidad de ${prod.name} en otras sucursales`}
                                className="h-7 text-[10px] font-bold text-primary hover:bg-primary/10 rounded-lg px-2">
                                <Store className="mr-1 size-3" /> Disponibilidad
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                      {filteredProducts.length === 0 && (
                        <div className="p-8 text-center text-xs text-muted-foreground">No hay productos ni servicios disponibles</div>
                      )}
                    </div>

                    {/* Vista tabla para pantallas medianas y grandes */}
                    <Table bare responsiveCards={false} copyableCells={false} data-responsive-cards="false" className="hidden sm:table w-full min-w-[520px] table-fixed text-xs">
                      <colgroup>
                        <col className="w-[16%]" />
                        <col className="w-[30%]" />
                        <col className="w-[18%]" />
                        <col className="w-[15%]" />
                        <col className="w-[21%]" />
                      </colgroup>
                      <thead className="sticky top-0 z-10">
                        <tr className="border-b border-border/30 bg-muted/50 backdrop-blur-sm">
                          <th className="px-2 sm:px-3 py-2.5 text-left text-[10px] font-black uppercase leading-tight tracking-widest text-muted-foreground whitespace-nowrap">Código</th>
                          <th className="px-2 sm:px-3 py-2.5 text-left text-[10px] font-black uppercase leading-tight tracking-widest text-muted-foreground">Descripción</th>
                          <th className="px-2 sm:px-3 py-2.5 text-center text-[10px] font-black uppercase leading-tight tracking-widest text-muted-foreground whitespace-nowrap">Existencia</th>
                          <th className="px-2 sm:px-3 py-2.5 text-right text-[10px] font-black uppercase leading-tight tracking-widest text-muted-foreground whitespace-nowrap">Precio unit.</th>
                          <th data-actions-column="compact" className="px-2 sm:px-3 py-2.5 text-center text-[10px] font-black uppercase leading-tight tracking-widest text-muted-foreground whitespace-nowrap">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/20">
                        {filteredProducts.slice(0, 30).map((prod) => (
                          <tr key={prod.id} className="transition-colors hover:bg-muted/20">
                            <td className="min-w-0 px-2 sm:px-3 py-2.5 font-mono font-bold text-primary truncate">{prod.code}</td>
                            <td className="min-w-0 px-2 sm:px-3 py-2.5">
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="min-w-0">
                                  <div className="flex min-w-0 items-center gap-2">
                                    <p className="min-w-0 truncate font-bold">{prod.name}</p>
                                    {prod.brand && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold text-primary">{prod.brand}</span>}
                                    <Badge variant="secondary" className="shrink-0 text-[9px]">{prod.itemType === 'SERVICE' ? 'Servicio' : 'Producto'}</Badge>
                                  </div>
                                </div>
                              </div>
                              {prod.commercialNote && <p className="max-w-[320px] truncate text-[10px] text-primary" title={prod.commercialNote}>Nota: {prod.commercialNote}</p>}
                            </td>
                            <td className="px-2 sm:px-3 py-2.5 text-center">
                              {prod.itemType === 'SERVICE' ? (
                                <Badge variant="outline" className={`justify-center !min-w-[3.5rem] @[720px]:!min-w-[7.5rem] text-[9px] px-1.5 py-1 ${prod.isActive !== false ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/5" : "text-rose-500 border-rose-500/30 bg-rose-500/5"}`}>
                                  {prod.isActive !== false ? 'Disponible' : 'No disp.'}
                                </Badge>
                              ) : (
                                prod.trackInventory && (
                                  <Badge variant="outline" className={`justify-center !min-w-[3.5rem] @[720px]:!min-w-[7.5rem] shrink-0 px-2.5 py-1 text-xs font-black ${prod.currentStock != null && selectedWarehouseId ? "!whitespace-nowrap " : ""}${prod.currentStock == null || !selectedWarehouseId ? "text-muted-foreground border-border" : prod.currentStock > 0 ? "border-primary bg-primary text-primary-foreground" : "border-destructive bg-destructive text-destructive-foreground"}`}>
                                    {(() => { const stockLabel = getSalesStockOptionLabel(prod, selectedWarehouseId); return stockLabel?.startsWith('Disponible: ') ? <span><span className="hidden @[720px]:inline">Disponible: </span>{stockLabel.slice('Disponible: '.length)}</span> : stockLabel; })()}
                                  </Badge>
                                )
                              )}
                            </td>
                            <td className="px-2 sm:px-3 py-2.5 text-right font-mono whitespace-nowrap">
                              {getCatalogPrice(prod) === undefined ? <span className="text-[10px] font-black uppercase text-rose-500">Sin precio</span> : formatCurrency(getCatalogPrice(prod) ?? 0)}
                            </td>
                            <td data-actions-column="compact" className="px-2 sm:px-3 py-2.5 text-center">
                              <div className="flex flex-wrap items-center justify-center gap-1">
                                <Button size="sm" variant="default" onClick={() => handleAddOrCheck(prod)}
                                  disabled={isRegisterDisabled || (prod.itemType === 'SERVICE' ? prod.isActive === false : (!canViewPosOtherLocations && prod.trackInventory && prod.currentStock != null && prod.currentStock <= 0))}
                                  className="h-8 max-w-full whitespace-nowrap rounded-lg px-3 text-[11px] font-black disabled:opacity-50">
                                  <Plus className="mr-1 size-3" /> {prod.itemType === 'SERVICE' ? (prod.isActive === false ? 'No Disp.' : 'Agregar') : (prod.trackInventory && (!prod.currentStock || prod.currentStock <= 0) ? (canViewPosOtherLocations ? 'Ver otras sucursales' : 'Sin existencias') : 'Agregar')}
                                </Button>
                                {canViewPosOtherLocations && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                                  <Button size="sm" variant="ghost"
                                    onClick={() => setOtherLocationsProduct(prod)}
                                    disabled={isRegisterDisabled}
                                    aria-label={`Ver existencias de ${prod.name} en otras ubicaciones`}
                                    title="Otras ubicaciones"
                                    className="size-8 rounded-lg p-0 text-primary disabled:opacity-50">
                                    <MapPin className="size-4" />
                                  </Button>
                                )}
                                {canViewPosOtherLocations && !(prod.itemType !== 'SERVICE' && prod.trackInventory) && <span aria-hidden="true" className="size-8 shrink-0" />}
                                {canViewPosOtherLocations && showAvailabilityAction && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                                  <Button size="sm" variant="outline"
                                    onClick={() => void openAvailabilityFor(prod, cart.find((item) => item.productId === prod.id)?.quantity || 1)}
                                    disabled={isRegisterDisabled}
                                    title={`Consultar disponibilidad de ${prod.name} en otras sucursales`}
                                    className="h-7 whitespace-nowrap rounded-lg px-1.5 sm:px-2 text-[10px] font-bold text-primary hover:bg-primary/10 disabled:opacity-50">
                                    <Store className="mr-1 size-3" /> Disponibilidad
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                        {filteredProducts.length === 0 && (
                          <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No hay productos ni servicios disponibles</td></tr>
                        )}
                      </tbody>
                    </Table>
                  </div>
                ) : (
                  <div className="max-h-[42rem] overflow-y-auto pr-1">
                    {filteredProducts.length > 0 ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                        {filteredProducts.slice(0, 30).map((prod) => (
                          <article key={prod.id} className="group flex flex-col overflow-hidden rounded-2xl border border-border/60 bg-card transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg">
                            <ProductThumbnail
                              src={prod.imageUrl}
                              alt={prod.name}
                              size="catalog"
                              fit="contain"
                              className="rounded-none border-x-0 border-t-0 bg-muted/25 p-3 shadow-none"
                            />
                            <div className="flex flex-1 flex-col gap-3 p-4">
                              <div className="flex-1">
                                <div className="mb-1.5 flex items-start justify-between gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                                    <Badge variant="outline" className="font-mono text-[9px] text-primary">{prod.code}</Badge>
                                    <Badge variant="secondary" className="text-[9px]">{prod.itemType === 'SERVICE' ? 'Servicio' : 'Producto'}</Badge>
                                    {prod.itemType === 'SERVICE' ? (
                                      <Badge variant="outline" className={`text-[9px] px-1.5 py-0 font-mono ${prod.isActive !== false ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/5" : "text-rose-500 border-rose-500/30 bg-rose-500/5"}`}>
                                        {prod.isActive !== false ? 'Disponible' : 'No disponible'}
                                      </Badge>
                                    ) : (
                                      prod.trackInventory && (
                                        <Badge variant="outline" className={`shrink-0 whitespace-nowrap px-2.5 py-1 text-xs font-black ${prod.currentStock == null || !selectedWarehouseId ? "text-muted-foreground border-border" : prod.currentStock > 0 ? "border-primary bg-primary text-primary-foreground" : "border-destructive bg-destructive text-destructive-foreground"}`}>
                                          {getSalesStockOptionLabel(prod, selectedWarehouseId)}
                                        </Badge>
                                      )
                                    )}
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1">
                                    {canViewPosOtherLocations && showAvailabilityAction && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                                      <Button size="icon" variant="ghost"
                                        onClick={() => void openAvailabilityFor(prod, cart.find((item) => item.productId === prod.id)?.quantity || 1)}
                                        disabled={isRegisterDisabled}
                                        title={`Consultar disponibilidad de ${prod.name} en otras sucursales`}
                                        className="size-6 rounded-lg text-primary hover:bg-primary/10 disabled:opacity-50">
                                        <Store className="size-3.5" />
                                      </Button>
                                    )}
                                    <span className="font-mono text-sm font-black text-primary whitespace-nowrap">
                                      {getCatalogPrice(prod) === undefined ? 'Sin precio' : formatCurrency(getCatalogPrice(prod) ?? 0)}
                                    </span>
                                  </div>
                                </div>
                                <h4 className="truncate text-sm font-black">{prod.name}</h4>
                                {prod.brand && <p className="truncate text-[10px] font-bold uppercase tracking-wider text-primary">{prod.brand}{prod.brandCustomerName ? ` · ${prod.brandCustomerName}` : ''}</p>}
                              </div>
                              <div className="mt-auto space-y-2">
                                <Button
                                  onClick={() => handleAddOrCheck(prod)}
                                  disabled={isRegisterDisabled || (prod.itemType === 'SERVICE' ? prod.isActive === false : (!canViewPosOtherLocations && prod.trackInventory && prod.currentStock != null && prod.currentStock <= 0))}
                                  className="h-9 w-full rounded-xl text-[10px] font-black uppercase tracking-wider"
                                >
                                  <ShoppingCart className="mr-2 size-3.5" />
                                  {prod.itemType === 'SERVICE' ? (prod.isActive === false ? 'No Disponible' : 'Agregar a factura') : (prod.trackInventory && (!prod.currentStock || prod.currentStock <= 0) ? (canViewPosOtherLocations ? 'Ver otras sucursales' : 'Sin existencias') : 'Agregar a factura')}
                                </Button>
                                {canViewPosOtherLocations && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                                  <Button
                                    variant="outline"
                                    onClick={() => setOtherLocationsProduct(prod)}
                                    disabled={isRegisterDisabled}
                                    className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-wider"
                                  >
                                    <MapPin className="mr-2 size-3" /> Ver en otras ubicaciones
                                  </Button>
                                )}
                                {canViewPosOtherLocations && showAvailabilityAction && prod.itemType !== 'SERVICE' && prod.trackInventory && (
                                  <Button
                                    variant="outline"
                                    onClick={() => void openAvailabilityFor(prod, cart.find((item) => item.productId === prod.id)?.quantity || 1)}
                                    disabled={isRegisterDisabled}
                                    className="h-8 w-full rounded-xl text-[10px] font-black uppercase tracking-wider"
                                  >
                                    <Store className="mr-2 size-3" /> Disponibilidad
                                  </Button>
                                )}
                              </div>
                            </div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-border/60 px-4 py-10 text-center text-sm text-muted-foreground">
                        No hay productos ni servicios disponibles
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
            )}

            <Card className="border-border/50 shadow-sm" data-tour="pos-cart">
              <CardContent className="p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-black uppercase tracking-tight">
                    Detalle Factura{' '}
                    {selectedRegister && (
                      <span className="text-primary">({selectedRegister.code} - {selectedRegister.name})</span>
                    )}
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isRegisterDisabled}
                      onClick={() => setExtraCharges((current) => [...current, { id: `extra-${Date.now()}`, description: '', amount: 0 }])}
                      className="h-8 rounded-xl border-primary/25 px-2.5 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10"
                    >
                      <Plus className="mr-1.5 size-3" /> Agregar coste extra
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isRegisterDisabled || Boolean(deliveryDescription) || deliveryAmount > 0}
                      title={deliveryDescription || deliveryAmount > 0 ? 'Solo se permite un delivery por factura' : undefined}
                      onClick={() => { setDeliveryDescription('Delivery'); setDeliveryAmount(0); }}
                      className="h-8 rounded-xl border-emerald-500/25 px-2.5 text-[10px] font-black uppercase tracking-wider text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                    >
                      <Plus className="mr-1.5 size-3" /> Agregar delivery
                    </Button>
                  </div>
                </div>
                {cart.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-8">
                    No hay ítems agregados en esta caja{selectedRegister ? ` (${selectedRegister.code} - ${selectedRegister.name})` : ''}.
                  </p>
                ) : (
                  <>
                  <div className="space-y-3" aria-label="Productos y servicios agregados">
                    {cart.map((item) => {
                      const product = productsById.get(item.productId);
                      const itemTotal = pricingMode === 'individual' ? calculateIndividualLineTotal(item) : item.lineTotal;
                      return (
                        <article
                          key={`${item.productId}-${item.variantId || 'base'}-${item.warehouseId || 'service'}`}
                          data-item-layout="sales-cart"
                          className="w-full min-w-0 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4"
                        >
                          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0 flex-1">
                              <h4 className="break-words text-sm font-black leading-5">{item.description}</h4>
                              {item.commercialNoteSnapshot && <p className="mt-1 break-words text-xs text-muted-foreground">Nota: {item.commercialNoteSnapshot}</p>}
                              {product?.itemType !== 'SERVICE' && <SalesWarehouseStockHint product={product} warehouses={directWarehouseOptions} warehouseId={item.warehouseId} variantId={item.variantId} className="mt-2 px-0" />}
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => removeItem(item.productId, item.variantId, item.warehouseId)}
                              disabled={isRegisterDisabled}
                              className="size-8 shrink-0 self-end rounded-lg text-destructive hover:bg-destructive/10 sm:self-start"
                              aria-label={`Eliminar ${item.description}`}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>

                          <div className="my-4 border-t border-border/50" />

                          <div className={cn('grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3', onlyWarehouseId && (product?.itemType === 'SERVICE' || item.warehouseId === onlyWarehouseId)
                            ? 'xl:grid-cols-[minmax(12rem,1.25fr)_minmax(5rem,0.55fr)_minmax(6rem,0.65fr)_minmax(5.5rem,0.6fr)_minmax(7rem,0.8fr)_minmax(7rem,0.8fr)]'
                            : 'xl:grid-cols-[minmax(12rem,1.25fr)_minmax(12rem,1.25fr)_minmax(5rem,0.55fr)_minmax(6rem,0.65fr)_minmax(5.5rem,0.6fr)_minmax(7rem,0.8fr)_minmax(7rem,0.8fr)]')}>
                            <div className="min-w-0">
                              <SalesLinePriceListSelect
                                lockToCustomerList
                                labelLayout="stacked"
                                productId={item.productId}
                                variantId={item.variantId}
                                productCode={product?.code}
                                itemType={product?.itemType}
                                value={item.priceListId}
                                defaultPriceListId={selectedPriceListId}
                                lineItems={cart}
                                lineIndex={cart.indexOf(item)}
                                currency={paymentCurrency}
                                exchangeRate={Number(activeSession?.exchangeRateUSD || 1)}
                                disabled={isRegisterDisabled}
                                onChange={(priceListId, result) => {
                                  setCart((current) => current.map((line) =>
                                    line.productId === item.productId && line.variantId === item.variantId && line.warehouseId === item.warehouseId
                                      ? { ...line, priceListId, unitPrice: result.unitPrice || 0, priceMissing: result.priceMissing, lineTotal: calculateLineTotal(line.quantity, result.unitPrice || 0) }
                                      : line,
                                  ));
                                }}
                              />
                              {item.priceMissing && <PriceMissingBadge className="mt-1" />}
                            </div>

                            {!(onlyWarehouseId && (product?.itemType === 'SERVICE' || item.warehouseId === onlyWarehouseId)) && (
                              <div className="min-w-0 space-y-1.5">
                                <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Bodega de salida</Label>
                                {product?.itemType === 'SERVICE' ? (
                                  <span className="flex min-h-9 items-center text-xs text-muted-foreground">No aplica para servicios</span>
                                ) : (
                                  <Select value={item.warehouseId || ''} onValueChange={(value) => changeCartItemWarehouse(item, value)} disabled={isRegisterDisabled || directWarehouseOptions.length === 0}>
                                    <SelectTrigger className="h-9 w-full min-w-0 rounded-lg text-xs"><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
                                    <SelectContent>{directWarehouseOptions.map((warehouse) => <SelectItem key={warehouse.id} value={warehouse.id}>{warehouse.name}</SelectItem>)}</SelectContent>
                                  </Select>
                                )}
                              </div>
                            )}

                            <div className="min-w-0 space-y-1.5">
                              <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">IVA</Label>
                              {pricingMode === 'individual' ? (
                                <label className="flex min-h-9 items-center gap-2 rounded-lg border border-border/60 px-3 text-xs font-bold text-muted-foreground">
                                  <input
                                    type="checkbox"
                                    checked={Number(item.taxRate || 0) > 0}
                                    onChange={(event) => updateCartItemCharges(item.productId, { taxRate: event.target.checked ? (normalizeCatalogTaxRatePercent(product?.taxRate) || NICARAGUA_IVA_RATE) : 0 }, item.variantId, item.warehouseId)}
                                    disabled={isRegisterDisabled}
                                    className="size-3.5 accent-primary"
                                  />
                                  {Number(item.taxRate || 0) > 0 ? `${Number(item.taxRate)}%` : 'No aplica'}
                                </label>
                              ) : (
                                <span className="flex min-h-9 items-center text-xs text-muted-foreground">
                                  {product?.itemType === 'SERVICE' ? (Number(item.taxRate || 0) > 0 ? 'IVA global' : 'Exento') : 'Global'}
                                </span>
                              )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                              <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Descuento (%)</Label>
                              {pricingMode === 'individual' ? (
                                <Input type="number" min={0} max={100} value={item.discount || ''} onChange={(event) => updateCartItemCharges(item.productId, { discount: Number(event.target.value) || 0 }, item.variantId, item.warehouseId)} disabled={isRegisterDisabled} className="h-9 w-full rounded-lg text-right text-xs font-mono" placeholder="0" />
                              ) : (
                                <span className="flex min-h-9 items-center text-xs text-muted-foreground">Global</span>
                              )}
                            </div>

                            <div className="min-w-0 space-y-1.5">
                              <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Cantidad</Label>
                              <QuantityInput value={item.quantity} onChange={(event) => updateQty(item.productId, normalizeQuantity(event.target.value, item.quantity), item.variantId, item.warehouseId)} disabled={isRegisterDisabled} className="text-xs font-mono" stepperWrapperClassName="h-9" />
                            </div>

                            <div className="min-w-0 space-y-1.5">
                              <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Precio unitario</Label>
                              <span className="flex min-h-9 min-w-0 items-center overflow-hidden rounded-lg bg-muted/30 px-3 font-mono text-xs font-bold">{formatCurrency(item.unitPrice)}</span>
                            </div>

                            <div className="min-w-0 space-y-1.5">
                              <Label className="block text-[10px] font-black uppercase leading-4 tracking-widest text-muted-foreground">Subtotal</Label>
                              <span className="flex min-h-9 min-w-0 items-center overflow-hidden rounded-lg bg-primary/10 px-3 font-mono text-sm font-black text-primary">{formatCurrency(itemTotal)}</span>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  </>
                )}
                {(extraCharges.length > 0 || Boolean(deliveryDescription) || deliveryAmount > 0) && (
                  <div className="mt-5 space-y-2 rounded-xl border border-border/50 bg-muted/10 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cargos adicionales</p>
                        <p className="text-[9px] text-muted-foreground/70">Se agregan como líneas al detalle y al asiento contable.</p>
                      </div>
                      <span className="text-[10px] font-black text-muted-foreground">{paymentCurrency === 'USD' ? 'Dólares ($)' : 'Córdobas (C$)'}</span>
                    </div>
                    {extraCharges.map((charge, index) => (
                      <div key={charge.id} className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-border/40 bg-background/60 p-2">
                        <span className="w-full text-[9px] font-black uppercase tracking-widest text-muted-foreground sm:w-auto">Coste extra {index + 1}</span>
                        <Input
                          value={charge.description}
                          onChange={(event) => setExtraCharges((current) => current.map((item) => item.id === charge.id ? { ...item, description: event.target.value } : item))}
                          placeholder="Descripción"
                          className="h-8 min-w-0 flex-1 text-xs"
                          disabled={isRegisterDisabled}
                        />
                        <div className="flex min-w-[8.5rem] items-center gap-1 rounded-md border border-input bg-background px-2">
                          <span className="text-[10px] font-black text-muted-foreground">{paymentCurrency === 'USD' ? '$' : 'C$'}</span>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={charge.amount || ''}
                            onChange={(event) => setExtraCharges((current) => current.map((item) => item.id === charge.id ? { ...item, amount: Math.max(0, Number(event.target.value) || 0) } : item))}
                            placeholder="Monto"
                            className="h-8 border-0 px-0 text-right text-xs shadow-none focus-visible:ring-0"
                            disabled={isRegisterDisabled} currencyPrecision />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Eliminar coste extra ${index + 1}`}
                          className="size-7 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                          onClick={() => setExtraCharges((current) => current.filter((item) => item.id !== charge.id))}
                          disabled={isRegisterDisabled}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    ))}
                    {(Boolean(deliveryDescription) || deliveryAmount > 0) && (
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-emerald-500/20 bg-background/60 p-2">
                        <span className="w-full text-[9px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400 sm:w-auto">Delivery</span>
                        <Input
                          value={deliveryDescription}
                          onChange={(event) => setDeliveryDescription(event.target.value)}
                          placeholder="Descripción"
                          className="h-8 min-w-0 flex-1 text-xs"
                          disabled={isRegisterDisabled}
                        />
                        <div className="flex min-w-[8.5rem] items-center gap-1 rounded-md border border-input bg-background px-2">
                          <span className="text-[10px] font-black text-muted-foreground">{paymentCurrency === 'USD' ? '$' : 'C$'}</span>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            value={deliveryAmount || ''}
                            onChange={(event) => setDeliveryAmount(Math.max(0, Number(event.target.value) || 0))}
                            placeholder="Monto"
                            className="h-8 border-0 px-0 text-right text-xs shadow-none focus-visible:ring-0"
                            disabled={isRegisterDisabled} currencyPrecision />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Eliminar delivery"
                          className="size-7 shrink-0 text-muted-foreground hover:bg-rose-500/10 hover:text-rose-500"
                          onClick={() => { setDeliveryDescription(''); setDeliveryAmount(0); }}
                          disabled={isRegisterDisabled}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="space-y-5 sticky top-24">
            <Card className="border-border/50 shadow-sm" data-tour="pos-summary">
              <CardContent className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 text-sm font-black uppercase tracking-tight">
                    <Calculator className="size-4 text-primary" /> Resumen Financiero
                  </h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setShowTutorial(true)}
                    className="size-8 shrink-0 rounded-lg text-muted-foreground"
                    aria-label="Abrir guía Cómo facturar"
                    title="Cómo facturar"
                  >
                    <CircleHelp className="size-4" />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border/50 bg-muted/20 p-2">
                  <span className="text-[10px] uppercase font-black tracking-widest text-muted-foreground">Aplicar impuestos/descuentos:</span>
                  <Button type="button" size="sm" variant={pricingMode === 'global' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => changePricingMode('global')} disabled={isRegisterDisabled}>Global</Button>
                  <Button type="button" size="sm" variant={pricingMode === 'individual' ? 'default' : 'outline'} className="h-7 rounded-lg px-2 text-[10px]" onClick={() => changePricingMode('individual')} disabled={isRegisterDisabled}>Por producto</Button>
                </div>
                {pricingMode === 'global' && simplifiedDesign ? (
                  <>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <input type="checkbox" className="size-4 accent-primary" checked={pricingDefaults.applyTax} disabled={isRegisterDisabled} onChange={(event) => pricingDefaults.update({ applyTax: event.target.checked })} />
                      Aplicar IVA
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-bold">
                      <input type="checkbox" className="size-4 accent-primary" checked={pricingDefaults.applyDiscount} disabled={isRegisterDisabled} onChange={(event) => pricingDefaults.update({ applyDiscount: event.target.checked })} />
                      Aplicar descuento
                    </label>
                    {pricingDefaults.applyDiscount && (
                      <Input type="number" min={0} max={100} value={pricingDefaults.discountPercent || ''} placeholder="0" aria-label="Porcentaje de descuento" className="h-10 rounded-xl" disabled={isRegisterDisabled} onChange={(event) => pricingDefaults.update({ discountPercent: normalizeDiscountPercent(event.target.value) })} />
                    )}
                  </>
                ) : pricingMode === 'global' ? (
                  <>
                    <div className="space-y-1.5">
                      <Label className="text-[10px] uppercase font-black tracking-widest text-muted-foreground">Aplicar Descuento (%)</Label>
                      <Input
                        type="number"
                        value={discountPercent || ''}
                        onChange={(e) => setDiscountPercent(normalizeDiscountPercent(e.target.value))}
                        placeholder="0"
                        className="h-10 rounded-xl"
                        min={0}
                        max={100}
                        disabled={isRegisterDisabled}
                      />
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <Label className="text-[10px] uppercase font-black tracking-widest text-muted-foreground">Incluir IVA en productos y servicios gravados</Label>
                      <Switch checked={includeTax} onCheckedChange={setIncludeTax} disabled={isRegisterDisabled} />
                    </div>
                  </>
                ) : (
                  <p className="rounded-lg bg-primary/5 px-3 py-2 text-[11px] text-muted-foreground">
                    El IVA individual se configura por línea para productos y servicios; el descuento puede configurarse por línea para ambos.
                  </p>
                )}
                <div className="space-y-2 pt-2 border-t border-border/30">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Subtotal Bruto:</span>
                    <span className="font-mono">{formatCurrency(summary.subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Descuento aplicado:</span>
                    <span className="font-mono text-destructive">- {formatCurrency(summary.discount)}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">IVA calculado:</span>
                    <span className="font-mono">{formatCurrency(summary.tax)}</span>
                  </div>
                  {normalizedExtraCharges.filter((charge) => charge.amount > 0).map((charge, index) => <div key={`${charge.description}-${index}`} className="flex justify-between gap-3 text-xs"><span className="min-w-0 truncate text-muted-foreground">{charge.description || `Coste extra ${index + 1}`}:</span><span className="shrink-0 font-mono">{formatCurrency(charge.amount)}</span></div>)}
                  {summary.delivery > 0 && <div className="flex justify-between text-xs"><span className="text-muted-foreground">{deliveryDescription.trim() || 'Delivery'}:</span><span className="font-mono">{formatCurrency(summary.delivery)}</span></div>}
                </div>
                <div className="pt-3 border-t border-border/30">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-black">Total a Pagar:</span>
                    <span className="text-xl font-black text-primary">{formatCurrency(summary.total)}</span>
                  </div>
                </div>
                {canPayPos && <Button
                  size="lg"
                  data-tour="pos-pay"
                  onClick={handlePay}
                  disabled={submitting || cart.length === 0 || isRegisterDisabled || Boolean(missingPriceMessage)}
                  className="w-full h-12 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold uppercase tracking-widest gap-2 shadow-lg shadow-primary/20"
                >
                  {submitting ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
                  Pagar y Emitir Factura
                </Button>}
                <Button variant="outline" onClick={clearCart} disabled={isRegisterDisabled} className="w-full h-10 rounded-xl font-bold text-xs gap-2">
                  Limpiar
                </Button>
              </CardContent>
            </Card>

            {!simplifiedDesign && <Card className="border-border/50 shadow-sm" data-tour="pos-history">
              <CardContent className="p-5">
                <h3 className="text-sm font-black uppercase tracking-tight flex items-center gap-2 mb-3">
                  <Clock className="size-4 text-primary" /> Historial Reciente por Caja
                </h3>
                {renderInvoiceHistory()}
              </CardContent>
            </Card>}
</div>
          </div>
        )}
      {historyOpen && (
        <HistorialFacturasCajaDialog
          registerId={selectedRegisterId || undefined}
          onClose={() => setHistoryOpen(false)}
          renderRow={(inv) => ({
            ...getHistoryRowParts(inv),
            number: inv.number,
            customer: getInvoiceCustomerName(inv),
            date: formatInvoiceDate(inv.date, inv.createdAt),
            total: formatCurrency(inv.total),
          })}
        />
      )}
      <MovimientoManualModal
        open={movementOpen}
        onOpenChange={setMovementOpen}
        onAddMovement={async (dto) => {
          if (!activeSession) throw new Error('No hay una caja abierta');
          await cajaService.addMovement(activeSession.id, dto);
        }}
      />
      <ConfirmDialog
        open={cancelInvoiceTarget !== null}
        onOpenChange={(open) => { if (!open && !cancelInvoiceLoading) setCancelInvoiceTarget(null); }}
        title={`¿${directCancellation ? 'Anular' : 'Solicitar anulación de'} ${cancelInvoiceTarget?.number || 'la factura'}?`}
        description={directCancellation ? 'Se anulará ahora: la mercadería vuelve al inventario y el cobro sale de la caja.' : 'La factura no se anulará ahora. Contabilidad revisará la solicitud; si la aprueba, también se anulan sus pagos.'}
        confirmLabel={directCancellation ? 'Anular factura' : 'Enviar solicitud'}
        variant="destructive"
        loading={cancelInvoiceLoading}
        onConfirm={async () => {
          if (!canRequestInvoiceCancellation || !cancelInvoiceTarget) return false;
          if (!cancelInvoiceReason.trim()) { setCancelInvoiceReasonAttempted(true); return false; }
          const invoiceId = cancelInvoiceTarget.id;
          setCancelInvoiceLoading(true);
          try {
            await invoicesService.requestCancellation(invoiceId, cancelInvoiceReason.trim(), createIdempotencyKey('pos-invoice-cancellation'), false, true);
            if (directCancellation) {
              toast.success('Factura anulada');
              void refreshCashViewFromNotification();
            } else {
              setCancellationRequestedIds((ids) => [...ids, invoiceId]);
              toast.success('Solicitud enviada a Contabilidad');
            }
            return true;
          } catch (error: unknown) {
            toast.error(getErrorMessage(error, 'No se pudo enviar la solicitud de anulación'));
            return false;
          } finally {
            setCancelInvoiceLoading(false);
          }
        }}
      >
        <RequiredReasonField id="pos-invoice-cancellation-reason" label="Motivo de anulación" value={cancelInvoiceReason} onChange={setCancelInvoiceReason} attempted={cancelInvoiceReasonAttempted} disabled={cancelInvoiceLoading} placeholder="Ej.: cliente desistió o error al facturar" />
      </ConfirmDialog>

      {createdInvoice && (
        <div className="nh-modal-root fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4" role="dialog" aria-modal="true" aria-labelledby="invoice-result-title">
          <div className="nh-modal-surface max-h-[min(90vh,calc(100dvh-2rem))] w-full min-w-0 max-w-2xl overflow-y-auto rounded-3xl border border-border/60 bg-background p-4 shadow-2xl sm:p-6">
            <div className="nh-modal-header flex min-w-0 items-start justify-between gap-4 border-b border-border/50 pb-4">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.2em] text-emerald-600">{createdOperationLabel}</p>
                <h2 id="invoice-result-title" className="mt-1 text-2xl font-black uppercase italic tracking-tight">{createdInvoice.number}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{formatInvoiceDate(createdInvoice.date, createdInvoice.createdAt)} · {getInvoiceCustomerName(createdInvoice)}{createdInvoice.customer?.phone ? ` · ${formatCustomerPhoneForDisplay(createdInvoice.customer.phone, createdInvoice.customer.countryCode || 'NI')}` : ''}</p>
                <p className="mt-1 text-xs font-bold text-primary">Caja: {createdInvoice.register?.code || 'N/D'}</p>
              </div>
              <Button type="button" variant="ghost" className="text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => setCreatedInvoice(null)} aria-label="Cerrar detalle de factura" title="Cerrar">✕</Button>
            </div>

            <div className="mt-5 overflow-hidden rounded-2xl border border-border/50">
              <div className="grid grid-cols-[1fr_auto_auto] gap-3 border-b border-border/50 bg-muted/30 px-4 py-3 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                <span>Artículo</span><span>Cant.</span><span>Total</span>
              </div>
              {createdTicketCart.map((item) => (
                <div key={item.productId} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 border-b border-border/30 px-4 py-3 text-sm last:border-0">
                  <span className="min-w-0"><span className="block font-bold">{item.description}</span>{item.variantId && <span className="block truncate text-[10px] font-mono font-semibold text-primary">SKU variante: {firstReadable(item.variant?.sku, item.variantId)}</span>}{item.commercialNoteSnapshot && <span className="block truncate text-[10px] font-normal text-muted-foreground" title={item.commercialNoteSnapshot}>Nota: {item.commercialNoteSnapshot}</span>}</span>
                  <span className="font-mono text-muted-foreground">{formatQuantityNumber(item.quantity, true)}</span>
                  <span className="font-mono font-bold">{formatCurrency(item.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl bg-muted/30 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Métodos de pago</p>
                <div className="mt-2 space-y-1 text-sm">
                  {createdPaymentLines.map((payment, index) => (
                    <div key={`${payment.method}-${index}`} className="flex justify-between gap-3">
                      <span>{payment.method === 'CASH' ? 'Efectivo' : payment.method === 'CARD' ? 'Tarjeta' : payment.method === 'CHECK' ? 'Cheque' : payment.method === 'CUSTOMER_BALANCE' ? favorTerms().Term : payment.method === 'WITHHOLDING' ? `Retención${payment.withholdingPercent ? ` (${payment.withholdingPercent}%)` : ''}` : 'Transferencia'}</span>
                      <span className="font-mono font-bold">{(payment.currency || paymentCurrency) === 'USD' ? '$' : 'C$'} {formatSalesAmount(payment.amount)}</span>
                    </div>
                  ))}
                  {createdPaymentLines.length === 0 && <p className="text-sm font-bold text-amber-600 dark:text-amber-400">Sin abono inicial · Saldo a crédito</p>}
                </div>
              </div>
              <div className="rounded-2xl border border-primary/20 bg-primary/10 p-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-primary">Total factura</p>
                <p className="mt-2 text-2xl font-black text-primary">{formatCurrency(Number(createdInvoice.total))}</p>
                {Number(createdInvoice.discountAmount) > 0 && <p className="mt-1 text-[11px] text-rose-600">Descuento: - {formatCurrency(Number(createdInvoice.discountAmount))}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">IVA: {formatCurrency(Number(createdInvoice.taxAmount))}</p>
                <p className="mt-1 text-[11px] text-muted-foreground">Recibido (base): C$ {formatSalesAmount(createdPaymentLines.reduce((sum, payment) => sum + Number(payment.amount || 0) * ((payment.currency || createdPaymentCurrency) === 'USD' ? createdExchangeRate : 1), 0))}</p>
                {Number(createdInvoice.balance || 0) > 0.01 && <p className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-400">A crédito: {formatCurrency(Number(createdInvoice.balance), createdInvoice.currency, createdInvoice.exchangeRate)}</p>}
                <p className="text-[11px] font-bold text-emerald-600">Cambio: C$ {formatSalesAmount(Math.max(0, createdPaymentLines.reduce((sum, payment) => sum + Number(payment.amount || 0) * ((payment.currency || createdPaymentCurrency) === 'USD' ? createdExchangeRate : 1), 0) - Number(createdInvoice.total) * (createdPaymentCurrency === 'USD' ? createdExchangeRate : 1)))}</p>
              </div>
            </div>

            {createdTicketError && <p role="alert" className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">{createdTicketError}</p>}
            {canPrintPos && createdPaymentLines.length > 0 && <div className="mt-4 flex min-w-0 flex-col gap-2 rounded-2xl border border-border/60 bg-muted/15 p-3 sm:flex-row sm:items-end">
              <label className="w-full space-y-1 text-xs font-bold text-muted-foreground sm:w-28">Copias de ticket<Input aria-label="Cantidad de tickets a imprimir" type="number" min="1" max="99" step="1" showStepper inputMode="numeric" value={createdTicketCopies} onChange={(event) => setCreatedTicketCopies(event.target.value)} /></label>
              <p className="min-w-0 flex-1 text-xs text-muted-foreground">Al imprimir, NovaHub buscará una conexión Bluetooth compatible. Si no funciona, puedes reintentar o imprimir desde PDF.</p>
            </div>}

            <div className="nh-modal-footer mt-6 flex flex-col-reverse justify-end gap-2 pt-4 sm:flex-row sm:flex-wrap">
              <Button variant="outline" onClick={() => setCreatedInvoice(null)} className="rounded-xl font-black">Cerrar</Button>
              {canPrintPos && createdPaymentLines.length > 0 && <>
                <Button type="button" variant="outline" disabled={createdTicketPrinting} onClick={() => void printPosTicket(createdInvoice, createdTicketCart, createdPaymentLines, createdPaymentCurrency, createdExchangeRate, companyName, companyLogo)} className="rounded-xl"><FileText className="mr-2 size-4" />Imprimir desde PDF</Button>
                <Button type="button" disabled={createdTicketPrinting} onClick={() => void handlePrintCreatedTicketBluetooth()} className="rounded-xl font-black"><Bluetooth className="mr-2 size-4" />{createdTicketPrinting ? 'Buscando…' : `Imprimir ${Math.max(1, Math.min(99, Math.floor(Number(createdTicketCopies) || 1)))} por Bluetooth`}</Button>
              </>}
              {canPrintPos && (
                <PdfDownloadButton
                  label="Exportar / Imprimir"
                  size="default"
                  className="rounded-xl font-black shadow-lg shadow-primary/20"
                  includePageSizes
                  includeRoll
                  disabled={exportingInvoiceId === createdInvoice.id}
                  onDownload={(format) => void handleExportInvoicePDF(createdInvoice, format)}
                />
              )}
            </div>
          </div>
        </div>
      )}
      {showPayment && activeSession && (
        <div className="nh-modal-root fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="payment-modal-title">
          <div className="nh-modal-surface max-h-[min(90vh,calc(100dvh-2rem))] w-full min-w-0 max-w-3xl overflow-y-auto rounded-2xl border bg-background p-4 shadow-2xl sm:p-6">
            <div className="nh-modal-header mb-5 flex min-w-0 items-start justify-between gap-3 border-b border-border/50 pb-4">
              <div className="min-w-0">
                <h2 id="payment-modal-title" className="text-lg font-black">Checkout / Pago</h2>
                {holdCreateDto && <p className="text-xs font-bold text-primary">Reserva con cobro inmediato</p>}
              </div>
               <Button type="button" variant="ghost" className="text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Cerrar pago" title="Cerrar" onClick={() => { setShowPayment(false); setHoldCreateDto(null); setMixedPaymentEnabled(false); }}>✕</Button>
            </div>

            {(() => {
              const holdTotal = holdCreateDto
                ? calculateInvoiceSummary(
                  holdCreateDto.items.map((item) => ({
                    productId: item.productId || '',
                    itemType: item.itemType,
                    description: item.description,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    taxRate: item.taxRate || 0,
                    discount: item.discount || 0,
                    irRate: 0,
                    lineTotal: 0,
                  })),
                  holdCreateDto.discountPercent || 0,
                  holdCreateDto.includeTax !== false,
                  holdCreateDto.pricingMode,
                  getSalesExtraChargesAmount({ extraCharges: holdCreateDto.extraCharges }),
                  holdCreateDto.deliveryAmount || 0,
                ).total
                : null;
              const documentCurrency = holdTotal !== null ? 'NIO' : paymentCurrency;
              const documentRate = paymentCurrency === baseCurrency ? 1 : Number(globalRate || activeSession.exchangeRateUSD || 1);
              const totalToPayDocument = holdTotal !== null
                ? roundPaymentAmount(convertBetweenCurrencies(roundPaymentAmount(holdTotal), 'NIO', paymentCurrency, 1, documentRate))
                : roundPaymentAmount(summary.total);
              const totalToPayBase = roundPaymentAmount(toBaseAmount(
                holdTotal !== null ? roundPaymentAmount(holdTotal) : totalToPayDocument,
                documentCurrency,
                holdTotal !== null ? 1 : documentRate,
              ));
              const getCurrentPaymentBase = (payment: PosPaymentLine) => getPaymentLineBase(payment, paymentCurrency);
              const surplusAllowed = favorSurplusEnabled && Boolean(selectedCustomerId) && !holdCreateDto;
              const withholdingEntered = getWithholdingEntered(payments, paymentCurrency);
              const effectivePayments = holdCreateDto ? payments : applyWithholdingToLines(payments, withholding, paymentCurrency);
              const chargeLines = surplusAllowed ? splitFavorSurplus(effectivePayments, totalToPayBase, getCurrentPaymentBase).lines : effectivePayments;
              const totalPaidBase = getPaymentTotalBaseForSettlement(
                chargeLines,
                totalToPayBase,
                documentCurrency,
                baseCurrency,
                convertBetweenCurrencies,
                getCurrentPaymentBase,
              );
              const pendingBase = roundPaymentAmount(Math.max(0, totalToPayBase - totalPaidBase));
              const changeLocal = roundPaymentAmount(Math.max(0, totalPaidBase - totalToPayBase));
              const changeUnsupported = changeLocal > 0.005 && !cashCoversPaymentChange(chargeLines, totalToPayBase, getCurrentPaymentBase, 0.005);
              const withholdingMessage = holdCreateDto ? '' : (withholding.enabled && !isWithholdingActive(withholding)
                ? 'Indica un porcentaje de retención válido o desactiva la retención.'
                : isWithholdingActive(withholding) && changeLocal > 0.005 ? 'Con retención, el monto aplicado no puede superar el total. La retención no genera vuelto.' : '');
              const totalPaidDocument = getPaymentLinesDocumentAmount(
                chargeLines,
                paymentCurrency,
                documentRate,
                baseCurrency,
                convertBetweenCurrencies,
              );
              const pendingDocument = roundPaymentAmount(Math.max(0, totalToPayDocument - totalPaidDocument));
              const changeDocument = roundPaymentAmount(Math.max(0, totalPaidDocument - totalToPayDocument));
              const paymentCurrencies = [...new Set(payments.map((payment) => payment.currency || paymentCurrency))] as PaymentCurrency[];
              const indicatorPaymentCurrencies = paymentCurrencies.filter((currency) => currency !== paymentCurrency);
              const formatIndicatorEquivalent = (amount: number) => indicatorPaymentCurrencies.map((currency) => {
                const paymentLine = payments.find((payment) => (payment.currency || paymentCurrency) === currency);
                const paymentRate = currency === baseCurrency
                  ? 1
                  : Number(paymentLine?.exchangeRate || globalRate || activeSession.exchangeRateUSD || 1);
                return formatExplicitAmount(convertBetweenCurrencies(amount, baseCurrency, currency, 1, paymentRate), currency);
              }).join(' · ');

              return (
                <>
                  <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl bg-primary/10 p-3">
                      <span className="text-xs text-primary font-bold">Total a pagar</span>
                      <div className="text-xl font-black text-primary">{formatExplicitAmount(totalToPayDocument, paymentCurrency)}</div>
                      {indicatorPaymentCurrencies.length > 0 && <div className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatIndicatorEquivalent(totalToPayBase)}</div>}
                    </div>
                    <div className="rounded-xl bg-muted/40 p-3 border border-border/50">
                      <span className="text-xs text-muted-foreground">Pagado</span>
                      <div className="text-xl font-black">{formatExplicitAmount(totalPaidDocument, paymentCurrency)}</div>
                      {indicatorPaymentCurrencies.length > 0 && <div className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatIndicatorEquivalent(totalPaidBase)}</div>}
                    </div>
                    <div className={cn("rounded-xl p-3 border", pendingBase > 0 ? "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300" : "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400")}>
                      <span className="text-xs font-bold">Pendiente</span>
                      <div className="text-xl font-black">{formatExplicitAmount(pendingDocument, paymentCurrency)}</div>
                      {indicatorPaymentCurrencies.length > 0 && <div className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatIndicatorEquivalent(pendingBase)}</div>}
                    </div>
                    <div className={cn("rounded-xl p-3 border", changeUnsupported ? "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400" : changeLocal > 0 ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400" : "bg-muted/20 border-border/30 text-muted-foreground")}>
                      <span className="text-xs font-bold">Cambio</span>
                      <div className="text-xl font-black">{formatExplicitAmount(changeDocument, paymentCurrency)}</div>
                      {indicatorPaymentCurrencies.length > 0 && <div className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatIndicatorEquivalent(changeLocal)}</div>}
                    </div>
                  </div>
                  {changeUnsupported && <p className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-[10px] font-bold text-rose-600 dark:text-rose-400">No se puede dar vuelto de una tarjeta, transferencia o banco. Reduce esos montos o agrega suficiente efectivo para cubrir el excedente.</p>}
                  {withholdingMessage && <p role="alert" className="mb-4 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-[10px] font-bold text-rose-600 dark:text-rose-400">{withholdingMessage}</p>}


                  {!holdCreateDto && canPayPos && (() => {
                    const creditCustomer = selectedCustomerId ? customers.find((customer) => customer.id === selectedCustomerId) : null;
                    const availableCredit = Number(creditCustomer?.availableCredit || 0);
                    const creditLimitIsOptional = allowCreditWithoutCustomerLimit;
                    return (
                      <div className="mb-3 space-y-3 rounded-xl border border-primary/20 bg-primary/[0.04] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[10px] font-black uppercase tracking-widest text-foreground">Enviar saldo a crédito</p>
                            <p className="mt-1 text-[10px] text-muted-foreground">{creditLimitIsOptional ? 'La configuración permite financiar sin validar el límite de crédito. Se puede dejar un abono inicial o financiar toda la factura.' : 'El cliente debe tener límite disponible. Se puede dejar un abono inicial o financiar toda la factura.'}</p>
                          </div>
                          <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-bold">
                            <Switch
                              checked={posCreditEnabled}
                              onCheckedChange={setPosCreditEnabled}
                              disabled={submitting || !selectedCustomerId || pendingBase <= 0.01 || (availableCredit <= 0 && !creditLimitIsOptional)}
                              aria-label="Enviar saldo pendiente a crédito"
                            />
                            Crédito
                          </label>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-muted-foreground">{creditCustomer ? (creditLimitIsOptional ? `Sin validar límite de ${creditCustomer.name}` : `Límite disponible de ${creditCustomer.name}`) : 'Selecciona un cliente en la venta para consultar su límite'}</span>
                          {creditCustomer && <span className={cn('font-black', availableCredit > 0 || creditLimitIsOptional ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600')}>{creditLimitIsOptional ? 'Sin límite' : formatCurrency(availableCredit, baseCurrency)}</span>}
                        </div>
                        {posCreditEnabled && <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="pos-credit-due-date" className="text-[10px] font-bold">Vencimiento del saldo</Label>
                            <Input id="pos-credit-due-date" type="date" value={posCreditDueDate} min={emitDate} onChange={(event) => setPosCreditDueDate(event.target.value)} disabled={submitting} />
                          </div>
                          <p className="self-end text-[10px] font-semibold text-muted-foreground">Saldo por enviar a crédito: {formatExplicitAmount(pendingDocument, paymentCurrency)}. El servidor vuelve a validar el límite si está configurado.</p>
                        </div>}
                      </div>
                    );
                  })()}

                   <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-border/50 bg-muted/20 px-3 py-2">
                     <div>
                       <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Forma de pago</p>
                       <p className="mt-1 text-[10px] text-muted-foreground">Activa pago mixto para combinar varios medios.</p>
                     </div>
                     <label className="flex cursor-pointer items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                       <Switch
                         checked={mixedPaymentEnabled}
                         onCheckedChange={(checked) => {
                           setMixedPaymentEnabled(checked);
                           if (!checked) setPayments((current) => current.slice(0, 1));
                         }}
                         disabled={submitting}
                         aria-label="Activar pago mixto"
                       />
                       Pago mixto
                     </label>
                   </div>

                   <div className="space-y-3">
                    {payments.map((payment, index) => (
                      <div key={`${payment.method}-${index}`} className="rounded-xl border p-3">
                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(8rem,10rem)_minmax(7rem,10rem)_auto] gap-2">
                           <Select value={payment.method} onValueChange={(value: PosPaymentLine['method']) => handlePaymentMethodChange(index, value)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="CASH">Efectivo</SelectItem>
                              <SelectItem value="CARD">Tarjeta</SelectItem>
                              <SelectItem value="TRANSFER">Transferencia</SelectItem>
                              <SelectItem value="CHECK">Cheque</SelectItem>
                              {selectedPaymentCustomerFavorBase > 0.01 && <SelectItem value="CUSTOMER_BALANCE">{favorTerms().Term}</SelectItem>}
                            </SelectContent>
                          </Select>
                          <CurrencySelector value={payment.currency || paymentCurrency} baseCurrency={baseCurrency} exchangeRate={globalRate} label="Moneda" hideLabel rateDecimals={2} disabled={payment.method === 'CUSTOMER_BALANCE' || submitting} onChange={(nextCurrency) => setPayments(current => current.map((item, itemIndex) => {
                            if (itemIndex !== index) return item;
                            const previousCurrency = item.currency || paymentCurrency;
                            const previousRate = previousCurrency === baseCurrency ? 1 : Number(item.exchangeRate || globalRate || activeSession.exchangeRateUSD || 1);
                            const nextRate = paymentLineRate(nextCurrency);
                            return { ...item, amount: Number(convertBetweenCurrencies(Number(item.amount || 0), previousCurrency, nextCurrency, previousRate, nextRate).toFixed(getCurrencyDecimalPlaces())), currency: nextCurrency, exchangeRate: nextRate, bankAccountId: undefined, cardCommissionPercent: 0, cardCommissionAmount: 0, cardCommissionAccountId: undefined };
                          }))} />
                          <Input type="number" min="0" step="0.01" placeholder={`Monto (${payment.currency || paymentCurrency})`} value={(singleMoneyPosLine ? displayedLineAmount(payment.amount, isWithholdingActive(withholding) ? withholding : null) : payment.amount) || ''} onChange={(event) => setPayments(current => current.map((item, itemIndex) => { if (itemIndex !== index) return item; const typed = Number(event.target.value) || 0; const nextAmount = singleMoneyPosLine ? storedFromDisplayedAmount(typed, isWithholdingActive(withholding) ? withholding : null) : typed; return { ...item, amount: nextAmount, cardCommissionAmount: isCardPaymentMethod(item.method) ? calculateCardCommission(nextAmount, Number(item.cardCommissionPercent || 0)) : item.cardCommissionAmount }; }))}  currencyPrecision/>
                          <Button variant="ghost" disabled={payments.length === 1} onClick={() => setPayments(current => current.filter((_, itemIndex) => itemIndex !== index))}>✕</Button>
                        </div>
                        {payment.currency && payment.currency !== paymentCurrency && <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente pendiente: {formatExplicitAmount(convertBetweenCurrencies(pendingBase, baseCurrency, payment.currency, 1, Number(payment.exchangeRate || globalRate || activeSession.exchangeRateUSD || 1)), payment.currency)}</p>}
                        {payment.method === 'CUSTOMER_BALANCE' && <p className="mt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Disponible a favor: {formatCurrency(selectedPaymentCustomerFavorBase, baseCurrency)}. Puedes aplicar solo una parte.</p>}
                        {payment.method === 'CARD' && <Input className="mt-2" placeholder="Voucher / referencia *" value={payment.reference || ''} onChange={(event) => setPayments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} />}
                        {payment.method === 'TRANSFER' && (
                          <Input className="mt-2" placeholder="ID de referencia *" value={payment.reference || ''} onChange={(event) => setPayments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} />
                        )}
                        {payment.method === 'CHECK' && <Input className="mt-2" placeholder="Número de cheque *" value={payment.reference || ''} onChange={(event) => setPayments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} />}
                        {(salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(payment.method, true) && <BankAccountSelect currency={payment.currency} className="mt-2" allowUnlinked={!salesAccountingRequired && salesFinanceEnabled} required={salesAccountingRequired} endpoint="/bank-accounts/payment-options" value={payment.bankAccountId} onChange={(bankAccountId) => setPayments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, bankAccountId } : item))} onAccountSelect={(account) => setPayments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: account?.cardCommissionPercent || 0, cardCommissionAmount: isCardPaymentMethod(item.method) ? calculateCardCommission(Number(item.amount || 0), account?.cardCommissionPercent || 0) : 0, cardCommissionAccountId: account?.cardCommissionAccountId || undefined } : item))} label={salesAccountingRequired ? 'Banco global de destino' : 'Banco destino (opcional)'} />}
                        {isCardPaymentMethod(payment.method) && !salesAccountingRequired && <label className="mt-2 block max-w-40 text-[10px] font-bold text-muted-foreground">Comisión de tarjeta (%)<Input type="number" min="0" max="100" step="0.01" value={payment.cardCommissionPercent || ''} onChange={(event) => setPayments(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: Number(event.target.value) || 0, cardCommissionAmount: calculateCardCommission(Number(item.amount || 0), Number(event.target.value) || 0) } : item))} className="mt-1 h-9" /></label>}
                        {isCardPaymentMethod(payment.method) && (payment.bankAccountId || !salesAccountingRequired) && Number(payment.cardCommissionPercent || 0) > 0 && (
                          <div className="mt-2 flex items-center gap-3 rounded-lg border border-purple-500/20 bg-purple-500/5 px-3 py-2 text-[10px]">
                            <span className="font-black uppercase tracking-widest text-purple-600">Comisión:</span>
                            <span className="font-mono font-bold">{formatCommissionPercent(payment.cardCommissionPercent)}</span>
                            <span className="text-muted-foreground">|</span>
                            <span className="font-black uppercase tracking-widest text-muted-foreground">Monto:</span>
                            <span className="font-mono font-bold text-purple-600">{payment.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(Number(payment.cardCommissionAmount || calculateCardCommission(Number(payment.amount || 0), Number(payment.cardCommissionPercent || 0))))}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <CustomerFavorPanel
                    lines={payments}
                    onChange={setPayments}
                    availableBase={selectedPaymentCustomerFavorBase}
                    customerId={selectedPaymentCustomerId}
                    balanceBase={totalToPayBase}
                    baseCurrency={baseCurrency}
                    globalRate={globalRate}
                    getBaseAmount={(payment) => getPaymentLineBase(payment, paymentCurrency)}
                    createLine={(method, amount, currency, exchangeRate) => ({ ...paymentLine(method, amount, currency), exchangeRate })}
                    surplusAllowed={favorSurplusEnabled && Boolean(selectedCustomerId) && !holdCreateDto}
                  />
                  {mixedPaymentEnabled && <Button variant="outline" className="mt-3 w-full" onClick={() => setPayments(current => [...current, paymentLine('CARD')])}>+ Agregar pago mixto</Button>}
                  {!holdCreateDto && <div className="mt-3"><PaymentWithholdingFields idPrefix="pos-withholding" value={withholding} onChange={setWithholding} entered={withholdingEntered.amount} currency={withholdingEntered.currency} disabled={submitting} /></div>}
                </>
              );
            })()}
            <div className="nh-modal-footer mt-5 flex flex-col-reverse justify-end gap-2 border-t border-border/50 pt-4 sm:flex-row"><Button variant="ghost" onClick={() => { setShowPayment(false); setHoldCreateDto(null); setMixedPaymentEnabled(false); }}>Cancelar</Button><Button onClick={() => void submitPayment()} disabled={submitting || selectedPaymentCustomerFavorExceeded || payments.some((payment) => requiresPaymentReference(payment.method) && !payment.reference?.trim()) || (salesAccountingRequired && payments.some((payment) => isBankPaymentMethod(payment.method, true) && !payment.bankAccountId))}>{submitting ? <Loader2 className="size-4 animate-spin" /> : holdCreateDto ? 'Cobrar venta' : 'Confirmar y emitir'}</Button></div>

          </div>
        </div>
      )}
      {queueInvoice && (() => {
        const document = getQueueDocument(queueInvoice);
        if (!document) return null;
        const isCreditQueue = Boolean(queueInvoice.creditNoteId || queueInvoice.creditNote);
        const handleQueuePaymentMethodChange = (index: number, nextMethod: PosPaymentLine['method']) => {
          setQueuePayments((current) => current.map((item, itemIndex) => {
            if (itemIndex !== index) return item;
            const nextLine = {
              ...item,
              method: nextMethod,
              reference: requiresPaymentReference(nextMethod) ? item.reference : undefined,
              bankAccountId: isBankPaymentMethod(nextMethod, true) ? item.bankAccountId : undefined,
            };
            if (nextMethod !== 'CUSTOMER_BALANCE') return nextLine;
            const currentLineBase = getPaymentLineBase(item, document.currency);
            const otherPaymentsBase = current.reduce((sum, payment) => sum + getPaymentLineBase(payment, document.currency), 0) - currentLineBase;
            const documentRate = document.currency === baseCurrency
              ? 1
              : Number(document.exchangeRate || activeSession?.exchangeRateUSD || globalRate || 1);
            const maximumBase = getMaximumCustomerFavorToApply(
              getCustomerFavorBase(document.customerId),
              toBaseAmount(Number(document.balance || 0), document.currency, documentRate),
              otherPaymentsBase,
            );
            return { ...nextLine, amount: maximumBase, currency: baseCurrency, exchangeRate: 1 };
          }));
        };
        return (
        <div className="nh-modal-root fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="queue-payment-title">
          <div className="nh-modal-surface max-h-[min(90vh,calc(100dvh-2rem))] w-full min-w-0 max-w-3xl overflow-y-auto rounded-3xl border border-border/60 bg-card p-4 shadow-2xl sm:p-6">
            <div className="nh-modal-header flex min-w-0 items-start justify-between gap-4 border-b border-border/50 pb-4">
              <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.18em] text-primary">Cobro desde cola de caja</p><h2 id="queue-payment-title" className="mt-1 nh-module-title">{isCreditQueue ? 'Crédito' : 'Factura'} {document.number}</h2><p className="mt-1 break-words text-sm text-muted-foreground">{document.customer?.name || document.customCustomerName || GENERAL_CUSTOMER_NAME}</p></div>
                <Button type="button" variant="ghost" size="icon" className="rounded-xl" onClick={() => { if (!queueSubmitting) { setQueueInvoice(null); setQueuePayments([]); setQueueMixedPaymentEnabled(false); setQueuePartialPaymentEnabled(false); } }} aria-label="Cerrar cobro">×</Button>
            </div>
            <div className="mt-5 rounded-2xl bg-primary/10 p-4"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Saldo pendiente</p><p className="mt-1 font-mono text-2xl font-black text-primary">{document.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(Number(document.balance || 0))}</p>{isCreditQueue && <p className="mt-1 text-xs font-semibold text-muted-foreground">Puedes registrar un abono o cancelar todo el saldo.</p>}</div>
             <div className="mt-5 space-y-3">
               <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/50 bg-muted/20 px-3 py-2">
                 <div>
                   <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Forma de pago</p>
                   <p className="mt-1 text-[10px] text-muted-foreground">Activa Pago parcial para conservar saldo o Pago mixto para combinar medios.</p>
                 </div>
                 <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                   {isCreditQueue && <label className="flex cursor-pointer items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                     <Switch
                       checked={queuePartialPaymentEnabled}
                       onCheckedChange={setQueuePartialPaymentEnabled}
                       disabled={queueSubmitting}
                       aria-label="Activar pago parcial"
                     />
                     Pago parcial
                   </label>}
                   <label className="flex cursor-pointer items-center gap-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                     <Switch
                       checked={queueMixedPaymentEnabled}
                       onCheckedChange={(checked) => {
                         setQueueMixedPaymentEnabled(checked);
                         if (!checked) setQueuePayments((current) => current.slice(0, 1));
                       }}
                       disabled={queueSubmitting}
                       aria-label="Activar pago mixto"
                     />
                     Pago mixto
                   </label>
                 </div>
               </div>
               {queuePayments.map((payment, index) => (
                <div key={`${payment.method}-${index}`} className="rounded-xl border border-border/50 bg-muted/10 p-3">
                  <div className="grid gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))]">
                    <Select value={payment.method} onValueChange={(value: PosPaymentLine['method']) => handleQueuePaymentMethodChange(index, value)}>
                      <SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CASH">Efectivo</SelectItem><SelectItem value="CARD">Tarjeta</SelectItem><SelectItem value="TRANSFER">Transferencia</SelectItem><SelectItem value="CHECK">Cheque</SelectItem>{getCustomerFavorBase(document.customerId) > 0.01 && <SelectItem value="CUSTOMER_BALANCE">{favorTerms().Term}</SelectItem>}</SelectContent>
                    </Select>
                    <CurrencySelector value={payment.currency || document.currency} baseCurrency={baseCurrency} exchangeRate={globalRate} label="Moneda" hideLabel rateDecimals={2} disabled={payment.method === 'CUSTOMER_BALANCE' || queueSubmitting} onChange={(nextCurrency) => setQueuePayments((current) => current.map((item, itemIndex) => { if (itemIndex !== index) return item; const previousCurrency = item.currency || document.currency; const previousRate = previousCurrency === baseCurrency ? 1 : Number(item.exchangeRate || activeSession?.exchangeRateUSD || globalRate || 1); const nextRate = nextCurrency === baseCurrency ? 1 : Number(activeSession?.exchangeRateUSD || globalRate || 1); return { ...item, amount: Number(convertBetweenCurrencies(Number(item.amount || 0), previousCurrency, nextCurrency, previousRate, nextRate).toFixed(getCurrencyDecimalPlaces())), currency: nextCurrency, exchangeRate: nextRate, bankAccountId: undefined, cardCommissionPercent: 0, cardCommissionAmount: 0, cardCommissionAccountId: undefined }; }))} />
                  <Input type="number" min="0" step="0.01" value={(singleMoneyQueueLine ? displayedLineAmount(payment.amount, isWithholdingActive(queueWithholding) ? queueWithholding : null) : payment.amount) || ''} onChange={(event) => setQueuePayments((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, amount: singleMoneyQueueLine ? storedFromDisplayedAmount(Number(event.target.value) || 0, isWithholdingActive(queueWithholding) ? queueWithholding : null) : Number(event.target.value) || 0 } : item))} placeholder="Monto" currencyPrecision />
                    <Button type="button" variant="ghost" disabled={queuePayments.length === 1} onClick={() => setQueuePayments((current) => current.filter((_, itemIndex) => itemIndex !== index))}>×</Button>
                  </div>
                  {payment.currency && payment.currency !== document.currency && <p className="mt-1 text-[10px] font-bold text-muted-foreground">Equivalente pendiente: {formatExplicitAmount(convertBetweenCurrencies(getQueuePaymentSummary().missingBase, baseCurrency, payment.currency, 1, Number(payment.exchangeRate || activeSession?.exchangeRateUSD || globalRate || 1)), payment.currency)}</p>}
                  {payment.method === 'CUSTOMER_BALANCE' && <p className="mt-2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Disponible a favor: {formatCurrency(getCustomerFavorBase(document.customerId), baseCurrency)}. Puedes aplicar solo una parte.</p>}
                  {requiresPaymentReference(payment.method) && <div className="mt-2"><Label htmlFor={`cash-queue-payment-reference-${document.id}-${index}`} required className="mb-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">Referencia</Label><Input id={`cash-queue-payment-reference-${document.id}-${index}`} required aria-required="true" className="h-9" placeholder="Transferencia, voucher o cheque..." value={payment.reference || ''} onChange={(event) => setQueuePayments((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, reference: event.target.value } : item))} /></div>}
                  {(salesAccountingRequired || salesFinanceEnabled) && isBankPaymentMethod(payment.method, true) && <BankAccountSelect currency={payment.currency} className="mt-2" allowUnlinked={!salesAccountingRequired && salesFinanceEnabled} required={salesAccountingRequired} endpoint="/bank-accounts/payment-options" value={payment.bankAccountId} onChange={(bankAccountId) => setQueuePayments((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, bankAccountId } : item))} label={salesAccountingRequired ? 'Banco de destino' : 'Banco destino (opcional)'} />}
                  {isCardPaymentMethod(payment.method) && !salesAccountingRequired && <label className="mt-2 block max-w-40 text-[10px] font-bold text-muted-foreground">Comisión de tarjeta (%)<Input type="number" min="0" max="100" step="0.01" value={payment.cardCommissionPercent || ''} onChange={(event) => setQueuePayments((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, cardCommissionPercent: Number(event.target.value) || 0, cardCommissionAmount: calculateCardCommission(Number(item.amount || 0), Number(event.target.value) || 0) } : item))} className="mt-1 h-9" /></label>}
                </div>
              ))}
               <CustomerFavorPanel
                 lines={queuePayments}
                 onChange={setQueuePayments}
                 availableBase={getCustomerFavorBase(document.customerId)}
                 customerId={document.customerId}
                 balanceBase={toBaseAmount(Number(document.balance || 0), document.currency, document.currency === baseCurrency ? 1 : Number(document.exchangeRate || activeSession?.exchangeRateUSD || globalRate || 1))}
                 baseCurrency={baseCurrency}
                 globalRate={globalRate}
                 getBaseAmount={(payment) => getPaymentLineBase(payment, document.currency)}
                 createLine={(method, amount, currency, exchangeRate) => ({ ...paymentLine(method, amount, currency), exchangeRate })}
                 surplusAllowed={favorSurplusEnabled && Boolean(document.customerId)}
                 disabled={queueSubmitting}
               />
               {queueMixedPaymentEnabled && <Button type="button" variant="outline" className="w-full rounded-xl" onClick={() => setQueuePayments((current) => [...current, paymentLine('CARD', 0, document.currency)])}>+ Agregar pago mixto</Button>}
               {(() => {
                 const queueEntered = getWithholdingEntered(queuePayments, document.currency as PaymentCurrency);
                 return <PaymentWithholdingFields idPrefix="cash-queue-withholding" value={queueWithholding} onChange={setQueueWithholding} entered={queueEntered.amount} currency={queueEntered.currency} disabled={queueSubmitting} />;
               })()}
             </div>
            {(() => {
              const paymentSummary = getQueuePaymentSummary();
              const queueDocumentRate = document.currency === baseCurrency ? 1 : Number(document.exchangeRate || globalRate || activeSession?.exchangeRateUSD || 1);
              const queueAmountInDocument = (amount: number) => convertBetweenCurrencies(amount, baseCurrency, document.currency, 1, queueDocumentRate);
              const queuePaymentCurrencies = [...new Set(queuePayments.map((payment) => payment.currency || document.currency))] as PaymentCurrency[];
              const queueIndicatorPaymentCurrencies = queuePaymentCurrencies.filter((currency) => currency !== document.currency);
              const formatQueueIndicatorEquivalent = (amount: number) => queueIndicatorPaymentCurrencies.map((currency) => {
                const paymentLine = queuePayments.find((payment) => (payment.currency || document.currency) === currency);
                const paymentRate = currency === baseCurrency
                  ? 1
                  : Number(paymentLine?.exchangeRate || globalRate || activeSession?.exchangeRateUSD || 1);
                return formatExplicitAmount(convertBetweenCurrencies(amount, baseCurrency, currency, 1, paymentRate), currency);
              }).join(' · ');
              return (
                <>
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-primary/20 bg-primary/5 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total a pagar</p><p className="mt-1 font-mono text-lg font-black text-primary">{formatExplicitAmount(queueAmountInDocument(paymentSummary.totalBase), document.currency)}</p>{queueIndicatorPaymentCurrencies.length > 0 && <p className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatQueueIndicatorEquivalent(paymentSummary.totalBase)}</p>}</div>
                  <div className="rounded-xl border border-border/50 bg-muted/20 p-3"><p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Pagado</p><p className="mt-1 font-mono text-lg font-black">{formatExplicitAmount(queueAmountInDocument(paymentSummary.paidBase), document.currency)}</p>{queueIndicatorPaymentCurrencies.length > 0 && <p className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatQueueIndicatorEquivalent(paymentSummary.paidBase)}</p>}</div>
                  <div className={cn('rounded-xl border p-3', paymentSummary.missingBase > 0.005 ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300')}><p className="text-[10px] font-black uppercase tracking-widest">Pendiente</p><p className="mt-1 font-mono text-lg font-black">{formatExplicitAmount(queueAmountInDocument(paymentSummary.missingBase), document.currency)}</p>{queueIndicatorPaymentCurrencies.length > 0 && <p className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatQueueIndicatorEquivalent(paymentSummary.missingBase)}</p>}</div>
                  <div className={cn('rounded-xl border p-3', paymentSummary.changeUnsupported ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300' : paymentSummary.changeBase > 0 ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-border/50 bg-muted/20 text-muted-foreground')}><p className="text-[10px] font-black uppercase tracking-widest">Cambio / vuelto</p><p className="mt-1 font-mono text-lg font-black">{formatExplicitAmount(queueAmountInDocument(paymentSummary.changeBase), document.currency)}</p>{queueIndicatorPaymentCurrencies.length > 0 && <p className="text-[10px] font-bold text-muted-foreground">Equivalente en pago: {formatQueueIndicatorEquivalent(paymentSummary.changeBase)}</p>}</div>
                </div>
                {paymentSummary.changeUnsupported && <p className="mt-3 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-[10px] font-bold text-rose-600 dark:text-rose-400">No se puede dar vuelto de una tarjeta, transferencia o banco. El excedente debe cubrirse con efectivo.</p>}
                {queueWithholdingBlockMessage(paymentSummary.changeBase) && <p role="alert" className="mt-3 rounded-xl border border-rose-500/20 bg-rose-500/5 p-3 text-[10px] font-bold text-rose-600 dark:text-rose-400">{queueWithholdingBlockMessage(paymentSummary.changeBase)}</p>}
                </>
              );
            })()}
              <div className="nh-modal-footer mt-6 flex flex-col-reverse justify-end gap-2 border-t border-border/50 pt-4 sm:flex-row"><Button type="button" variant="outline" onClick={() => { setQueueInvoice(null); setQueuePayments([]); setQueueMixedPaymentEnabled(false); setQueuePartialPaymentEnabled(false); }} disabled={queueSubmitting}>Cancelar</Button><Button type="button" onClick={() => void submitCashQueuePayment()} disabled={queueSubmitting || getQueuePaymentSummary().changeUnsupported || Boolean(queueWithholdingBlockMessage(getQueuePaymentSummary().changeBase))}>{queueSubmitting ? <Loader2 className="size-4 animate-spin" /> : 'Confirmar cobro'}</Button></div>
          </div>
        </div>
        );
      })()}
      {itemPickerOpen && (
        <UnifiedItemPicker
          open={itemPickerOpen}
          onOpenChange={setItemPickerOpen}
          title="Agregar a la venta"
          products={products as unknown as SalesCatalogItem[]}
          warehouseId={selectedWarehouseId}
          warehouseName={warehouseOptions.find((warehouse) => warehouse.id === selectedWarehouseId)?.name}
          getPriceLabel={(product, variant) => {
            const isService = (product as PosProduct).itemType === 'SERVICE';
            const price = getConfiguredPrice(selectedPriceListId, product.id, isService ? null : variant?.id, isService);
            return price === undefined ? 'Sin precio' : formatCurrency(price);
          }}
          getQuantityInDocument={(productId, variantId) => cart.filter((item) => item.productId === productId && (!variantId || item.variantId === variantId)).reduce((sum, item) => sum + Number(item.quantity || 0), 0)}
          otherLocationsPermissionModule="RETAIL_POS"
          onOutOfStock={canViewPosOtherLocations ? (product) => handleAddOrCheck(product as PosProduct) : undefined}
          onConfirm={addPickedItems}
        />
      )}
      {showTutorial && <GuidedTour steps={simplifiedDesign ? POS_TOUR_STEPS.filter((step) => !step.target.includes('pos-history')) : POS_TOUR_STEPS} onClose={() => setShowTutorial(false)} title="Facturación por Caja" />}
      <ConfirmDialog
        open={duplicateMatches.length > 0}
        onOpenChange={(open) => {
          if (!open) {
            setDuplicateMatches([]);
            checkoutIdempotencyKey.current = null;
          }
        }}
        title="Posible venta duplicada"
        description="Encontramos ventas recientes con características similares. Revisa la información antes de continuar."
        confirmLabel="Continuar venta"
        cancelLabel="Revisar"
        variant="warning"
        loading={submitting}
        onConfirm={() => submitPayment(true)}
      >
        <div className="mt-3 max-h-52 space-y-2 overflow-y-auto text-left">
          {duplicateMatches.map((match) => (
            <div key={match.id} className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2 font-bold">
                <span>{match.number}</span>
                <span>{match.currency === 'USD' ? '$' : 'C$'} {formatSalesAmount(match.total)}</span>
              </div>
              <p className="mt-1 text-muted-foreground">{match.customerName} · {match.registerName}</p>
              <p className="mt-1 text-[10px] text-amber-700 dark:text-amber-300">Coincidencias: {match.matchedCriteria.join(', ')}</p>
            </div>
          ))}
        </div>
      </ConfirmDialog>
      <VariantPickerModal
        open={variantPickerOpen}
        onOpenChange={setVariantPickerOpen}
        product={variantPickerProduct}
        warehouseId={selectedWarehouseId}
        warehouses={directWarehouseOptions}
        onSelect={(variant) => {
          if (variantPickerProduct) handleVariantSelected(variantPickerProduct, variant);
        }}
      />
      <BranchAvailabilityModal
        open={availabilityOpen}
        onOpenChange={(open) => {
          setAvailabilityOpen(open);
          if (!open) {
            setAvailabilityProduct(null);
            setAvailabilityVariantId(null);
          }
        }}
        product={availabilityProduct}
        variantLabel={availabilityVariantId
          ? (() => {
            const selectedVariant = availabilityProduct?.variants?.find((variant) => variant.id === availabilityVariantId);
            return selectedVariant?.attributes?.length
              ? selectedVariant.attributes.map((attribute) => attribute.value).join(' / ')
              : selectedVariant?.name || null;
          })()
          : null}
        requestedQuantity={availabilityQuantity}
        availability={availabilityRows}
        loading={availabilityLoading}
        submitting={holdSubmitting}
        onSubmit={(selection) => void handleHoldReservation(selection)}
        canCreateHold={canCreatePosHold}
        canPayNow={canPayPos}
      />
      <SalesOtherLocationsDialog
        product={otherLocationsProduct}
        warehouseId={selectedWarehouseId}
        viewModule="RETAIL_POS"
        open={Boolean(otherLocationsProduct)}
        onOpenChange={(open) => { if (!open) setOtherLocationsProduct(null); }}
      />
      {canImportPosInvoices && <SalesImportWizard
        open={salesImportOpen}
        onOpenChange={setSalesImportOpen}
        kind="POS"
        canImport={canImportPosInvoices}
        tenantId={user?.clientTenantId || user?.tenantId || ''}
        register={selectedRegister}
        session={activeSession}
        onFinished={() => { if (selectedRegisterId) void loadRecentInvoices(selectedRegisterId); }}
      />}
      <AdministrarCajasModal
        open={manageCajasOpen}
        onOpenChange={setManageCajasOpen}
        onRegistersChanged={() => {
          loadInitialData();
          setActiveSession(null);
        }}
        permissionModule="RETAIL_CASH_CONTROL"
      />
    </div>
  );
}
