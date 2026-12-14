import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import {
  Users, FileSpreadsheet, ClipboardList, FileText,
  RotateCcw, CreditCard, FileOutput, FileMinus, Banknote,
  Calculator, Coins, Tags, Target, FileCog, Settings2
} from 'lucide-react';
import { useEnabledTenantFeatures } from '../hooks/useEnabledTenantFeatures';
import { InvoiceNumberDialog } from './ventas/InvoiceNumberDialog';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useBranchScope } from '../hooks/useBranchScope';
import { BranchScopeFilter } from './ui/BranchScopeFilter';
import { CurrencyValuationBanner } from './ui/CurrencyValuation';
import type { PurchaseAlertDetail, PurchaseAlertItem } from './compras/PurchaseAlertsButton';
import { Tabs } from './ui/tabs';
import { ModuleSubnavigation } from './ui/ModuleSubnavigation';
import { Badge } from './ui/badge';
import { 
  customersService, 
  estimatesService, 
  salesOrdersService, 
  invoicesService, 
  paymentsService,
  recurringInvoicesService,
  salesReturnsService,
  creditNotesService,
  creditDocumentsService,
  customerLoansService,
  sellersService,
} from '../services/ventas.service';
import type { 
  Customer, Estimate, SalesOrder, Invoice, Employee,
  PaymentReceived, PaymentSourceFilter, RecurringInvoice, SalesReturn,
  CreditNote, CreditDocument, Product
} from '../types';
import type { SalesPageSize, SalesPaginationControls } from '../types';
import { inventoryService } from '../services/inventario.service';
import { hrService } from '../services/hr.service';
import { HIDDEN_DEFERRED_SALES_VIEW_IDS } from '../utils/sidebarPermissions';
import { getLoggedInSellerEmployeeId } from '../utils/salesSeller';
import { fetchAllReportPages, useTenantQuery } from '../hooks/useTenantQuery';
import { businessLeadsService } from '../services/business-leads.service';
import { LeadsPanel } from './ventas/leads/LeadsPanel';
import { isEnterpriseModuleInFamily } from '../constants/enterpriseModules';

// Sub-Views
import { ClientesView } from './ventas/ClientesView';
import { EstimacionesView } from './ventas/EstimacionesView';
import { AdvancedQuotesGate } from './ventas/AdvancedQuotesGate';
import { OrdenesVentaView, type OrderStatusFilter } from './ventas/OrdenesVentaView';
import { FacturasView } from './ventas/FacturasView';
import { FacturasRecurrentesView } from './ventas/FacturasRecurrentesView';
import { PagosRecibidosView } from './ventas/PagosRecibidosView';
import { DevolucionesView } from './ventas/DevolucionesView';
import { NotasCreditoView } from './ventas/NotasCreditoView';
import { CustomerLoansView } from './ventas/CustomerLoansView';
import { FacturacionCajaView } from './ventas/FacturacionCajaView';
import { ControlDashboardCajaView } from './ventas/ControlDashboardCajaView';
import { PriceListsView } from './ventas/PriceListsView';
import { InvoiceSeriesSettings } from './ventas/caja/InvoiceSeriesSettings';
import { ConfiguracionVentasView } from './ventas/ConfiguracionVentasView';
import { VendedoresView } from './ventas/VendedoresView';

const SALES_SECTIONS = [
  { id: 'clientes', label: 'Clientes', icon: Users, description: 'Directorio y datos comerciales', requiredModules: ['SALES_CLIENTS'] },
  { id: 'leads', label: 'Leads y red', icon: Target, description: 'Prospectos, embudo y red de contactos', requiredModules: ['SALES_LEADS'] },
  { id: 'estimaciones', label: 'Cotizaciones', icon: FileSpreadsheet, description: 'Cotizaciones comerciales', requiredModules: ['SALES_QUOTES'] },
  { id: 'ordenes-venta', label: 'Órdenes de Venta', icon: ClipboardList, description: 'Pedidos por procesar', requiredModules: ['SALES_ORDERS'] },
  { id: 'facturas', label: 'Facturas', icon: FileText, description: 'Control de cobros', requiredModules: ['SALES_INVOICES'] },
  { id: 'facturas-recurrentes', label: 'Facturas Recurrentes', icon: RotateCcw, description: 'Suscripciones y contratos', requiredModules: ['SALES_RECURRING'] },
  { id: 'pagos-recibidos', label: 'Pagos Recibidos', icon: CreditCard, description: 'Historial de ingresos', requiredModules: ['SALES_PAYMENTS'] },
  { id: 'devoluciones-venta', label: 'Notas de Crédito', icon: FileOutput, description: 'Retornos y saldos a favor', requiredModules: ['SALES_RETURNS'] },
  { id: 'notas-credito', label: 'Créditos', icon: FileMinus, description: 'Productos y servicios a crédito', requiredModules: ['SALES_CREDIT_NOTES'] },
  { id: 'prestamos', label: 'Préstamos', icon: Banknote, description: 'Cartera de préstamos a clientes', requiredModules: ['SALES_CUSTOMER_LOANS'] },
  { id: 'listas-precios', label: 'Listas de Precios', icon: Tags, description: 'Tarifas de venta', requiredModules: ['SALES_PRICE_LISTS'] },
  { id: 'series-facturacion', label: 'Series de facturación', icon: FileCog, description: 'Nombre y consecutivo de las facturas', requiredModules: ['SALES_INVOICES'] },
  { id: 'facturacion-caja', label: 'Facturación por Caja', icon: Calculator, description: 'POS y facturación directa', requiredModules: ['SALES'] },
  { id: 'control-caja', label: 'Control de Caja', icon: Coins, description: 'Apertura, arqueo y dashboard', requiredModules: ['SALES'] },
  { id: 'vendedores', label: 'Vendedores', icon: Users, description: 'Comisiones, metas y liquidaciones', requiredModules: ['SALES_COMMISSIONS'] },
  { id: 'ventas-configuracion', label: 'Configuración', icon: Settings2, description: 'Numeración de documentos', requiredModules: ['SALES_INVOICES'] },
];
const VISIBLE_SALES_SECTIONS = SALES_SECTIONS.filter((section: any) => !section.hidden && !HIDDEN_DEFERRED_SALES_VIEW_IDS.has(section.id));

interface VentasPageProps {
  activeSubModule?: string;
  isSidebarCollapsed?: boolean;
  onSubModuleChange?: (sub: string) => void;
}

export function VentasPage({ activeSubModule, onSubModuleChange, isSidebarCollapsed }: VentasPageProps) {
  const { user, canPerform } = useAuth();
  const { selectedBranchId, filterByBranch, isRestricted, accessibleBranches } = useBranchScope();
  const canReadHr = canPerform('HR', 'view');
  const hrSellerDirectoryEnabled = Array.isArray(user?.enabledModules)
    && user.enabledModules.some((module: string) => isEnterpriseModuleInFamily(module, 'HR'));
  const leadCapabilities = useTenantQuery(['sales', 'business-leads-capabilities'], (signal) => businessLeadsService.getCapabilities(signal), { staleTime: 5 * 60_000, retry: 0, enabled: canPerform('SALES_LEADS', 'view') });
  const leadsEnabled = Boolean(leadCapabilities.data?.enabled);
  const customerLoansCapability = useTenantQuery<{ enabled: boolean }>(['sales', 'customer-loans-config', selectedBranchId || 'active-branch'], (signal) => customerLoansService.getConfig(signal), { staleTime: 60_000, retry: 0, enabled: canPerform('SALES_CUSTOMER_LOANS', 'view') || canPerform('SALES_PAYMENTS', 'read') });
  const customerLoansEnabled = Boolean(customerLoansCapability.data?.enabled);
  const [paymentSource, setPaymentSource] = useState<PaymentSourceFilter>('ALL');
  const activePaymentSource = paymentSource === 'LOAN' && !customerLoansEnabled ? 'ALL' : paymentSource;
  const canViewSalesSection = useCallback((sectionId: string) => {
    const section = SALES_SECTIONS.find((candidate) => candidate.id === sectionId);
    if (sectionId === 'vendedores' && hrSellerDirectoryEnabled) return false;
    if (sectionId === 'leads' && !leadsEnabled) return false;
    if (sectionId === 'prestamos' && !customerLoansEnabled) return false;
    if ((sectionId === 'series-facturacion' || sectionId === 'ventas-configuracion') && !(user?.isTenantAdmin || user?.isPlatformAdmin)) return false;
    return Boolean(section?.requiredModules.some((module) => canPerform(module, 'view')));
  }, [canPerform, customerLoansEnabled, hrSellerDirectoryEnabled, leadsEnabled]);
  const queryClient = useQueryClient();
  const [activeSection, setActiveSection] = useState(activeSubModule || 'clientes');
  const [invoiceDraft, setInvoiceDraft] = useState<Partial<Invoice> | null>(null);
  const [targetInvoiceId, setTargetInvoiceId] = useState<string | null>(null);
  const [targetReturnId, setTargetReturnId] = useState<string | null>(null);
  const [targetInvoiceDetailId, setTargetInvoiceDetailId] = useState<string | null>(null);
  const [targetOrderId, setTargetOrderId] = useState<string | null>(null);
  const [controlCajaTargetParams, setControlCajaTargetParams] = useState<{registerId?: string, section?: 'dashboard' | 'session' | 'history'} | null>(null);
  const [searchState, setSearchState] = useState<Record<string, string>>({});
  const [debouncedSearchState, setDebouncedSearchState] = useState<Record<string, string>>({});
  const [dateFilters, setDateFilters] = useState<Record<string, { dateFrom: string; dateTo: string }>>({});
  const tabsRef = useRef<HTMLDivElement>(null);
  const previousActiveSectionRef = useRef(activeSection);

  // Sync section with Sidebar prop
  useEffect(() => {
    if (activeSubModule) {
      const exists = VISIBLE_SALES_SECTIONS.some(s => s.id === activeSubModule) && canViewSalesSection(activeSubModule);
      if (exists) {
        setActiveSection(activeSubModule);
      }
    }
  }, [activeSubModule, canViewSalesSection]);

  useEffect(() => {
    if (canViewSalesSection(activeSection)) return;
    const fallback = VISIBLE_SALES_SECTIONS.find((section) => canViewSalesSection(section.id))?.id;
    if (fallback) {
      setActiveSection(fallback);
      onSubModuleChange?.(fallback);
    }
  }, [activeSection, canViewSalesSection, onSubModuleChange]);

  useEffect(() => {
    if (previousActiveSectionRef.current === 'facturas' && activeSection !== 'facturas') {
      setInvoiceDraft(null);
    }
    previousActiveSectionRef.current = activeSection;
  }, [activeSection]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (activeSection === 'clientes' && tabsRef.current) {
        tabsRef.current.scrollLeft = 0;
        return;
      }
      const activeTab = tabsRef.current?.querySelector<HTMLElement>('[data-state="active"]');
      activeTab?.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeSection, isSidebarCollapsed]);
  
  const tenantKey = user?.tenantId || 'anonymous';
  const toArray = (response: any) => Array.isArray(response) ? response : (response?.data || []);
  const [paginationState, setPaginationState] = useState<Record<string, { page: number; pageSize: SalesPageSize }>>({});
  const [ordersStatusFilter, setOrdersStatusFilter] = useState<OrderStatusFilter>('ALL');
  const pageFor = (section: string) => paginationState[section] || { page: 1, pageSize: 200 as SalesPageSize };
  const updatePage = (section: string, page: number) => setPaginationState((current) => ({
    ...current,
    [section]: { ...pageFor(section), page: Math.max(1, page) },
  }));
  const updatePageSize = (section: string, pageSize: SalesPageSize) => setPaginationState((current) => ({
    ...current,
    [section]: { page: 1, pageSize },
  }));
  const updateSearch = (section: string, value: string) => {
    setSearchState((current) => ({ ...current, [section]: value }));
    updatePage(section, 1);
  };
  const dateFor = (section: string) => dateFilters[section] || { dateFrom: '', dateTo: '' };
  const updateDateRange = (section: string, dateFrom: string, dateTo: string) => {
    setDateFilters((current) => ({ ...current, [section]: { dateFrom, dateTo } }));
    updatePage(section, 1);
  };

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent).detail as any;
      if (detail?.module !== 'ventas') return;

      const section = detail.subModule;
      if (section === 'control-caja') {
        setControlCajaTargetParams({
          registerId: detail.registerId || undefined,
          section: detail.section === 'session' ? 'session' : 'history',
        });
        setActiveSection('control-caja');
        onSubModuleChange?.('control-caja');
        return;
      }

      if (!VISIBLE_SALES_SECTIONS.some((item) => item.id === section) || !canViewSalesSection(section)) return;
      setActiveSection(section);
      onSubModuleChange?.(section);

      const number = String(detail.number || '').trim();
      if (section === 'facturas') {
        setTargetInvoiceId(detail.invoiceId || detail.targetId || null);
        if (number) updateSearch('facturas', number);
      } else if (section === 'ordenes-venta') {
        setTargetOrderId(detail.orderId || detail.targetId || null);
        if (number) updateSearch('ordenes-venta', number);
      } else if (section === 'pagos-recibidos' && number) {
        updateSearch('pagos-recibidos', number);
      }
    };
    window.addEventListener('navigate-module', handler);
    return () => window.removeEventListener('navigate-module', handler);
  }, [canViewSalesSection, onSubModuleChange, updateSearch]);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchState(searchState), 300);
    return () => window.clearTimeout(timer);
  }, [searchState]);
  const searchFor = (section: string) => debouncedSearchState[section]?.trim() || undefined;
  const isListSection = !['facturacion-caja', 'control-caja'].includes(activeSection);
  const needsCatalogs = isListSection && !['clientes', 'prestamos'].includes(activeSection);
  const needsCreditCapacity = activeSection === 'notas-credito'
    || (activeSection === 'facturas' && canPerform('SALES_INVOICES', 'sendToCredit'));
  const needsGenericCustomersCatalog = needsCatalogs && !needsCreditCapacity;
  const needsProducts = ['estimaciones', 'ordenes-venta', 'facturas', 'facturas-recurrentes', 'devoluciones-venta', 'notas-credito'].includes(activeSection);
  const needsInvoices = ['ordenes-venta', 'facturas', 'devoluciones-venta'].includes(activeSection);
  const branchFilter = selectedBranchId ? { branchId: selectedBranchId } : {};
  const customersPage = pageFor('clientes');
  const estimatesPage = pageFor('estimaciones');
  const ordersPage = pageFor('ordenes-venta');
  const ordersStatusParam = ordersStatusFilter === 'ALL' ? undefined : ordersStatusFilter;
  const invoicesPage = pageFor('facturas');
  const paymentsPage = pageFor('pagos-recibidos');
  const recurringPage = pageFor('facturas-recurrentes');
  const returnsPage = pageFor('devoluciones-venta');
  const creditNotesPage = pageFor('notas-credito');
  const isReturnInvoiceCatalog = activeSection === 'devoluciones-venta';
  const invoiceQueryPage = isReturnInvoiceCatalog ? { page: 1, pageSize: 200 } : invoicesPage;
  const customersDates = dateFor('clientes');
  const estimatesDates = dateFor('estimaciones');
  const ordersDates = dateFor('ordenes-venta');
  const invoicesDates = dateFor('facturas');
  const recurringDates = dateFor('facturas-recurrentes');
  const paymentsDates = dateFor('pagos-recibidos');
  const returnsDates = dateFor('devoluciones-venta');
  const creditNotesDates = dateFor('notas-credito');

  // TanStack Query keeps the active tab fast and prevents duplicate requests.
  // Catalogs use the maximum allowed page so existing comboboxes keep all their
  // current options while the transactional tables use the default page of 50.
  const customersListQuery = useQuery({
    queryKey: ['sales', 'customers', tenantKey, customersPage.page, customersPage.pageSize, searchFor('clientes'), customersDates.dateFrom, customersDates.dateTo],
    queryFn: ({ signal }) => customersService.getAll({ page: customersPage.page, pageSize: customersPage.pageSize, search: searchFor('clientes'), ...customersDates }, signal),
    enabled: canViewSalesSection('clientes') && activeSection === 'clientes',
    placeholderData: keepPreviousData,
  });
  const customersSummaryQuery = useQuery({
    queryKey: ['sales', 'customers-kpi-summary', tenantKey, searchFor('clientes'), customersDates.dateFrom, customersDates.dateTo],
    queryFn: ({ signal }) => customersService.getSummary({ search: searchFor('clientes'), ...customersDates }, signal),
    enabled: canViewSalesSection('clientes') && activeSection === 'clientes',
    staleTime: 30_000,
  });
  const customersCatalogQuery = useQuery({
    queryKey: ['sales', 'customers-catalog', tenantKey, activeSection, 'active'],
    // El lookup limita cada página a 200 y ordena por nombre; con una sola página
    // los clientes más nuevos (o con nombres tardíos) no aparecían al facturar.
    queryFn: ({ signal }) => activeSection === 'pagos-recibidos'
      ? paymentsService.getAllCustomerLookup({ status: 'ACTIVE' }, signal)
      : customersService.getAllLookup({ status: 'ACTIVE' }, signal),
    // El flujo consumidor autoriza el lookup mínimo; no se exige abrir la
    // pantalla completa de Clientes para facturar, cobrar o devolver.
    enabled: canViewSalesSection(activeSection) && needsGenericCustomersCatalog,
    placeholderData: keepPreviousData,
  });
  const customersCreditCapacityQuery = useQuery({
    queryKey: ['sales', 'customers-credit-capacity-catalog', tenantKey, 'active'],
    queryFn: ({ signal }) => customersService.getAllCreditCapacityLookup({ status: 'ACTIVE' }, signal),
    enabled: canViewSalesSection(activeSection) && needsCreditCapacity,
    placeholderData: keepPreviousData,
  });
  const estimatesQuery = useQuery({
    queryKey: ['sales', 'estimates', tenantKey, estimatesPage.page, estimatesPage.pageSize, searchFor('estimaciones'), estimatesDates.dateFrom, estimatesDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => estimatesService.getAll({ page: estimatesPage.page, pageSize: estimatesPage.pageSize, search: searchFor('estimaciones'), ...estimatesDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('estimaciones') && activeSection === 'estimaciones',
    placeholderData: keepPreviousData,
  });
  const estimatesSummaryQuery = useQuery({
    queryKey: ['sales', 'estimates-kpi-summary', tenantKey, searchFor('estimaciones'), estimatesDates.dateFrom, estimatesDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => estimatesService.getSummary({ search: searchFor('estimaciones'), ...estimatesDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('estimaciones') && activeSection === 'estimaciones',
    staleTime: 30_000,
  });
  const ordersQuery = useQuery({
    queryKey: ['sales', 'orders', tenantKey, ordersPage.page, ordersPage.pageSize, searchFor('ordenes-venta'), ordersDates.dateFrom, ordersDates.dateTo, selectedBranchId, ordersStatusParam],
    queryFn: ({ signal }) => salesOrdersService.getAll({ page: ordersPage.page, pageSize: ordersPage.pageSize, search: searchFor('ordenes-venta'), status: ordersStatusParam, ...ordersDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('ordenes-venta') && activeSection === 'ordenes-venta',
    placeholderData: keepPreviousData,
  });
  const ordersSummaryQuery = useQuery({
    queryKey: ['sales', 'orders-kpi-summary', tenantKey, searchFor('ordenes-venta'), ordersDates.dateFrom, ordersDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => salesOrdersService.getSummary({ search: searchFor('ordenes-venta'), ...ordersDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('ordenes-venta') && activeSection === 'ordenes-venta',
    staleTime: 30_000,
  });
  const invoicesQuery = useQuery({
    queryKey: isReturnInvoiceCatalog
      ? ['sales', 'invoices-return-catalog', tenantKey, selectedBranchId]
      : ['sales', 'invoices', tenantKey, invoiceQueryPage.page, invoiceQueryPage.pageSize, searchFor('facturas'), invoicesDates.dateFrom, invoicesDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => isReturnInvoiceCatalog
        ? invoicesService.getAll({ page: 1, pageSize: 200, excludeReturned: true, ...branchFilter }, signal)
      : invoicesService.getAll({ page: invoiceQueryPage.page, pageSize: invoiceQueryPage.pageSize, search: searchFor('facturas'), ...invoicesDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('facturas') && needsInvoices,
    placeholderData: keepPreviousData,
  });
  const invoicesSummaryQuery = useQuery({
    queryKey: ['sales', 'invoices-kpi-summary', tenantKey, searchFor('facturas'), invoicesDates.dateFrom, invoicesDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => invoicesService.getSummary({ search: searchFor('facturas'), ...invoicesDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('facturas') && activeSection === 'facturas',
    staleTime: 30_000,
  });
  const paymentsQuery = useQuery({
    queryKey: ['sales', 'payments', tenantKey, paymentsPage.page, paymentsPage.pageSize, searchFor('pagos-recibidos'), paymentsDates.dateFrom, paymentsDates.dateTo, selectedBranchId, activePaymentSource],
    queryFn: ({ signal }) => paymentsService.getAll({ page: paymentsPage.page, pageSize: paymentsPage.pageSize, search: searchFor('pagos-recibidos'), ...paymentsDates, ...branchFilter, paymentSource: activePaymentSource }, signal),
    enabled: canViewSalesSection('pagos-recibidos') && activeSection === 'pagos-recibidos',
    placeholderData: keepPreviousData,
  });
  const paymentsSummaryQuery = useQuery({
    queryKey: ['sales', 'payments-kpi-summary', tenantKey, searchFor('pagos-recibidos'), paymentsDates.dateFrom, paymentsDates.dateTo, selectedBranchId, activePaymentSource],
    queryFn: ({ signal }) => paymentsService.getSummary({ search: searchFor('pagos-recibidos'), ...paymentsDates, ...branchFilter, paymentSource: activePaymentSource }, signal),
    enabled: canViewSalesSection('pagos-recibidos') && activeSection === 'pagos-recibidos',
    staleTime: 30_000,
  });
  const recurringQuery = useQuery({
    queryKey: ['sales', 'recurring-invoices', tenantKey, recurringPage.page, recurringPage.pageSize, searchFor('facturas-recurrentes'), recurringDates.dateFrom, recurringDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => recurringInvoicesService.getAll({ page: recurringPage.page, pageSize: recurringPage.pageSize, search: searchFor('facturas-recurrentes'), ...recurringDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('facturas-recurrentes') && activeSection === 'facturas-recurrentes',
    placeholderData: keepPreviousData,
  });
  const recurringUpcomingDateKey = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  })();
  const recurringSummaryQuery = useQuery({
    queryKey: ['sales', 'recurring-invoices-kpi-summary', tenantKey, searchFor('facturas-recurrentes'), recurringDates.dateFrom, recurringDates.dateTo, selectedBranchId, recurringUpcomingDateKey],
    queryFn: ({ signal }) => {
      const now = new Date();
      const upcomingFrom = new Date(now);
      upcomingFrom.setHours(0, 0, 0, 0);
      const upcomingTo = new Date(now);
      upcomingTo.setDate(upcomingTo.getDate() + 7);
      return recurringInvoicesService.getSummary({
        search: searchFor('facturas-recurrentes'),
        ...recurringDates,
        ...branchFilter,
        upcomingFrom: upcomingFrom.toISOString(),
        upcomingTo: upcomingTo.toISOString(),
      }, signal);
    },
    enabled: canViewSalesSection('facturas-recurrentes') && activeSection === 'facturas-recurrentes',
    staleTime: 30_000,
  });
  const returnsQuery = useQuery({
    queryKey: ['sales', 'returns', tenantKey, returnsPage.page, returnsPage.pageSize, searchFor('devoluciones-venta'), returnsDates.dateFrom, returnsDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => salesReturnsService.getAll({ page: returnsPage.page, pageSize: returnsPage.pageSize, search: searchFor('devoluciones-venta'), ...returnsDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('devoluciones-venta') && activeSection === 'devoluciones-venta',
    placeholderData: keepPreviousData,
  });
  const returnsSummaryQuery = useQuery({
    queryKey: ['sales', 'returns-kpi-summary', tenantKey, searchFor('devoluciones-venta'), returnsDates.dateFrom, returnsDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => salesReturnsService.getSummary({ search: searchFor('devoluciones-venta'), ...returnsDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('devoluciones-venta') && activeSection === 'devoluciones-venta',
    staleTime: 30_000,
  });
  const creditNotesQuery = useQuery({
    queryKey: ['sales', 'credit-notes-payment-catalog', tenantKey, selectedBranchId],
    queryFn: ({ signal }) => creditNotesService.getAll({ page: 1, pageSize: 200, ...branchFilter }, signal),
    enabled: canViewSalesSection('notas-credito') && activeSection === 'notas-credito',
    placeholderData: keepPreviousData,
  });
  const creditDocumentsQuery = useQuery({
    queryKey: ['sales', 'credit-documents', tenantKey, creditNotesPage.page, creditNotesPage.pageSize, searchFor('notas-credito'), creditNotesDates.dateFrom, creditNotesDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => creditDocumentsService.getAll({ page: creditNotesPage.page, pageSize: creditNotesPage.pageSize, search: searchFor('notas-credito'), ...creditNotesDates, ...branchFilter }, signal),
    enabled: canViewSalesSection('notas-credito') && activeSection === 'notas-credito',
    placeholderData: keepPreviousData,
  });
  const creditNotesSummaryQuery = useQuery({
    queryKey: ['sales', 'credit-documents-kpi-summary', tenantKey, searchFor('notas-credito'), creditNotesDates.dateFrom, creditNotesDates.dateTo, selectedBranchId],
    queryFn: ({ signal }) => fetchAllReportPages<CreditDocument>(
      (filters) => creditDocumentsService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchFor('notas-credito'), ...creditNotesDates, ...branchFilter },
      signal,
    ),
    enabled: canViewSalesSection('notas-credito') && activeSection === 'notas-credito',
  });
  const productsQuery = useQuery({
    queryKey: ['sales', 'products-catalog', tenantKey, selectedBranchId, 'PRODUCT', 'all-pages'],
    queryFn: ({ signal }) => inventoryService.getAllProductLookupPages({ pageSize: 200, purpose: 'SALES', type: 'PRODUCT' }, signal),
    enabled: canViewSalesSection(activeSection) && needsProducts,
  });
  const servicesQuery = useQuery({
    queryKey: ['sales', 'products-catalog', tenantKey, selectedBranchId, 'SERVICE', 'all-pages'],
    queryFn: ({ signal }) => inventoryService.getAllProductLookupPages({ pageSize: 200, purpose: 'SALES', type: 'SERVICE' }, signal),
    enabled: canViewSalesSection(activeSection) && needsProducts,
  });
  const seriesQuery = useQuery({
    queryKey: ['sales', 'series', tenantKey],
    queryFn: () => inventoryService.getSeries(),
     enabled: canViewSalesSection('facturas') && activeSection === 'facturas',
    placeholderData: keepPreviousData,
  });
  const warehousesQuery = useQuery({
    queryKey: ['sales', 'warehouses', tenantKey, selectedBranchId],
    queryFn: ({ signal }) => inventoryService.getWarehouseCatalog({ branchId: selectedBranchId || user?.clientTenantId || undefined, scopeType: 'BRANCH', page: 1, pageSize: 200 }, signal),
    enabled: canViewSalesSection(activeSection) && needsProducts,
    placeholderData: keepPreviousData,
  });
  const employeesQuery = useQuery({
    queryKey: ['sales', 'employees', tenantKey],
    // RRHH admite como máximo 200 por página; pedir 500 dejaba fuera a los demás vendedores.
    queryFn: ({ signal }) => fetchAllReportPages((filters) => hrService.getEmployees(filters, signal), { status: 'ACTIVE', isSeller: true, pageSize: 200 }, signal),
    enabled: canReadHr && ['ordenes-venta', 'facturas', 'notas-credito'].includes(activeSection),
    placeholderData: keepPreviousData,
  });
  const sellerLookupQuery = useQuery({
    queryKey: ['sales', 'seller-lookup', tenantKey, activeSection],
    queryFn: ({ signal }) => sellersService.getLookup({ page: 1, pageSize: 500 }, signal),
    enabled: ['ordenes-venta', 'facturas', 'notas-credito', 'facturacion-caja'].includes(activeSection)
      && (canPerform('SALES_ORDERS', 'view') || canPerform('SALES_INVOICES', 'view') || canPerform('SALES_CREDIT_NOTES', 'view') || canPerform('RETAIL_POS', 'view') || canPerform('SALES', 'view')),
    placeholderData: keepPreviousData,
  });

  const loggedInSellerId = getLoggedInSellerEmployeeId(user);
  const salesEmployees = useMemo(() => {
    const lookupCatalog = toArray(sellerLookupQuery.data) as any[];
    const catalog = (sellerLookupQuery.data !== undefined ? lookupCatalog : toArray(employeesQuery.data)) as Employee[];
    if (!loggedInSellerId || catalog.some((employee) => employee.id === loggedInSellerId)) return catalog;
    const linkedEmployee = user?.employee;
    if (!linkedEmployee?.id) return catalog;
    return [{
      id: linkedEmployee.id,
      clientTenantId: linkedEmployee.clientTenantId || user?.clientTenantId,
      tenantId: linkedEmployee.clientTenantId || user?.tenantId || '',
      code: linkedEmployee.employeeNumber || linkedEmployee.id,
      firstName: linkedEmployee.firstName || user?.name?.split(' ')[0] || '',
      lastName: linkedEmployee.lastName || user?.name?.split(' ').slice(1).join(' ') || '',
      email: user?.email || '',
      position: '',
      department: '',
      hireDate: '',
      salary: 0,
      salaryType: 'monthly',
      currency: 'NIO',
      status: 'active',
      employmentStatus: linkedEmployee.employmentStatus || 'ACTIVE',
      isSeller: true,
      createdAt: '',
      updatedAt: '',
    } as Employee, ...catalog];
  }, [employeesQuery.data, loggedInSellerId, sellerLookupQuery.data, user]);

  const data = {
    clientes: toArray(activeSection === 'clientes'
      ? customersListQuery.data
      : needsCreditCapacity ? customersCreditCapacityQuery.data : customersCatalogQuery.data) as Customer[],
    estimaciones: toArray(estimatesQuery.data) as Estimate[],
    ordenes: toArray(ordersQuery.data) as SalesOrder[],
    facturas: toArray(invoicesQuery.data) as Invoice[],
    recurrentes: toArray(recurringQuery.data) as RecurringInvoice[],
    pagos: toArray(paymentsQuery.data) as PaymentReceived[],
    devoluciones: toArray(returnsQuery.data) as SalesReturn[],
    notasCredito: toArray(creditNotesQuery.data) as CreditNote[],
    documentosCredito: toArray(creditDocumentsQuery.data) as CreditDocument[],
    productos: [...toArray(productsQuery.data), ...toArray(servicesQuery.data)].map((product: any) => ({
      ...product,
      warehouseCatalog: (productsQuery.data as any)?.warehouseCatalog || (servicesQuery.data as any)?.warehouseCatalog || product.warehouseCatalog,
      itemType: product.itemType || product.type || 'PRODUCT',
    })) as Product[],
    series: toArray(seriesQuery.data),
    warehouses: toArray(warehousesQuery.data),
    employees: salesEmployees,
  };

  const filteredData = {
    clientes: filterByBranch(data.clientes),
    estimaciones: filterByBranch(data.estimaciones),
    ordenes: filterByBranch(data.ordenes),
    facturas: filterByBranch(data.facturas),
    recurrentes: filterByBranch(data.recurrentes),
    pagos: data.pagos,
    // El API de devoluciones ya aplica branchId y el alcance de almacenes.
    // Evita filtrarlas otra vez con el catálogo local, que puede no reflejar
    // todos los almacenes asociados y dejar la tabla vacía aunque los KPI sí cuenten registros.
    devoluciones: data.devoluciones,
    notasCredito: filterByBranch(data.notasCredito),
    documentosCredito: filterByBranch(data.documentosCredito),
    productos: data.productos,
    series: data.series,
    warehouses: data.warehouses,
    employees: data.employees,
  };

  const salesAlert = useMemo<PurchaseAlertDetail | null>(() => {
    const estimateItems: PurchaseAlertItem[] = filteredData.estimaciones
      .filter((estimate) => ['DRAFT', 'SENT'].includes(String(estimate.status || '').toUpperCase()))
      .map((estimate) => ({
        id: String(estimate.id),
        label: estimate.number || `Sin número · ${estimate.id.slice(0, 8)}`,
        detail: estimate.customer?.name || 'Sin cliente asignado',
      }));
    const orderItems: PurchaseAlertItem[] = filteredData.ordenes
      .filter((order) => ['DRAFT', 'PENDING_REVIEW'].includes(String(order.status || '').toUpperCase()))
      .map((order) => ({
        id: String(order.id),
        label: order.number || `Sin número · ${order.id.slice(0, 8)}`,
        detail: order.customer?.name || 'Sin cliente asignado',
      }));
    const invoiceItems: PurchaseAlertItem[] = filteredData.facturas
      .filter((invoice) => ['DRAFT', 'PENDING', 'PARTIAL'].includes(String(invoice.status || '').toUpperCase()))
      .map((invoice) => ({
        id: String(invoice.id),
        label: invoice.number || `Sin número · ${invoice.id.slice(0, 8)}`,
        detail: invoice.customer?.name || 'Sin cliente asignado',
      }));
    const recurringItems: PurchaseAlertItem[] = filteredData.recurrentes
      .filter((invoice) => !['EXPIRED', 'CANCELLED'].includes(String(invoice.status || '').toUpperCase()))
      .map((invoice) => ({
        id: String(invoice.id),
        label: `Recurrente ${String(invoice.id).slice(0, 8)}`,
        detail: invoice.customer?.name || 'Sin cliente asignado',
      }));
    const paymentItems: PurchaseAlertItem[] = filteredData.pagos
      .filter((payment) => payment.isActive !== false)
      .map((payment) => ({
        id: String(payment.id),
        label: payment.number,
        detail: payment.customer?.name || payment.invoice?.number || 'Pago recibido',
      }));
    const returnItems: PurchaseAlertItem[] = filteredData.devoluciones
      .filter((item) => ['PENDING'].includes(String(item.status || '').toUpperCase()))
      .map((item) => ({
        id: String(item.id),
        label: item.number,
        detail: item.customer?.name || item.invoice?.number || 'Sin factura asociada',
      }));
    const creditNoteItems: PurchaseAlertItem[] = filteredData.notasCredito
      .filter((item) => ['DRAFT'].includes(String(item.status || '').toUpperCase()))
      .map((item) => ({
        id: String(item.id),
        label: item.number,
        detail: item.customer?.name || 'Sin cliente asignado',
      }));

    const bySection: Record<string, PurchaseAlertDetail> = {
      estimaciones: { label: 'Cotizaciones nuevas', singularLabel: 'cotización nueva', count: estimateItems.length, items: estimateItems },
      'ordenes-venta': { label: 'Órdenes nuevas', singularLabel: 'orden nueva', count: orderItems.length, items: orderItems },
      facturas: { label: 'Facturas nuevas', singularLabel: 'factura nueva', count: invoiceItems.length, items: invoiceItems },
      'facturas-recurrentes': { label: 'Facturas recurrentes nuevas', singularLabel: 'factura recurrente nueva', count: recurringItems.length, items: recurringItems },
      'pagos-recibidos': { label: 'Pagos nuevos', singularLabel: 'pago nuevo', count: paymentItems.length, items: paymentItems },
      'devoluciones-venta': { label: 'Notas de crédito nuevas', singularLabel: 'nota de crédito nueva', count: returnItems.length, items: returnItems },
      'notas-credito': { label: 'Créditos nuevos', singularLabel: 'crédito nuevo', count: creditNoteItems.length, items: creditNoteItems },
    };
    return bySection[activeSection] || null;
  }, [activeSection, filteredData.devoluciones, filteredData.estimaciones, filteredData.facturas, filteredData.notasCredito, filteredData.ordenes, filteredData.pagos, filteredData.recurrentes]);

  const activeQuery = activeSection === 'clientes' ? customersListQuery
    : activeSection === 'estimaciones' ? estimatesQuery
      : activeSection === 'ordenes-venta' ? ordersQuery
        : activeSection === 'facturas' ? invoicesQuery
          : activeSection === 'facturas-recurrentes' ? recurringQuery
            : activeSection === 'pagos-recibidos' ? paymentsQuery
              : activeSection === 'devoluciones-venta' ? returnsQuery
                : activeSection === 'notas-credito' ? creditDocumentsQuery
                  : undefined;
  const productCatalogLoading = productsQuery.isPending || servicesQuery.isPending;
  const productCatalogError = productsQuery.isError || servicesQuery.isError;
  const loading = Boolean(activeQuery?.isPending
    || (needsGenericCustomersCatalog && customersCatalogQuery.isPending)
    || (needsCreditCapacity && customersCreditCapacityQuery.isPending)
    || (needsProducts && productCatalogLoading));

  const makePagination = (section: string, query: any): SalesPaginationControls => {
    const state = pageFor(section);
    const meta = query.data?.meta;
    return {
      ...state,
      total: Number(meta?.total || 0),
      totalPages: Number(meta?.totalPages || 1),
      onPageChange: (page) => updatePage(section, page),
      onPageSizeChange: (pageSize) => updatePageSize(section, pageSize),
    };
  };
  const pagination = {
    clientes: makePagination('clientes', customersListQuery),
    estimaciones: makePagination('estimaciones', estimatesQuery),
    ordenes: makePagination('ordenes-venta', ordersQuery),
    facturas: makePagination('facturas', invoicesQuery),
    recurrentes: makePagination('facturas-recurrentes', recurringQuery),
    pagos: makePagination('pagos-recibidos', paymentsQuery),
    devoluciones: makePagination('devoluciones-venta', returnsQuery),
    notasCredito: makePagination('notas-credito', creditDocumentsQuery),
  };

  const fetchData = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['sales'] });
  }, [queryClient]);
  const clearTargetInvoiceDetailId = useCallback(() => setTargetInvoiceDetailId(null), []);

  // Con «fijar numeración», al enviar la orden a factura se pide el número de la factura impresa.
  const typeInvoiceNumber = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  // DINICO: la factura nace sin número definitivo y se asigna al tomarla en Facturas.
  const numberAssignedLater = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const [numberPrompt, setNumberPrompt] = useState<{ orderNumber?: string } | null>(null);
  const numberPromptResolver = useRef<((value: string | null) => void) | null>(null);
  const askInvoiceNumber = (orderNumber?: string) => new Promise<string | null>((resolve) => {
    numberPromptResolver.current = resolve;
    setNumberPrompt({ orderNumber });
  });
  const answerInvoiceNumber = (value: string | null) => {
    setNumberPrompt(null);
    numberPromptResolver.current?.(value);
    numberPromptResolver.current = null;
  };

  const handleGenerateInvoice = async (order: SalesOrder) => {
    let typedNumber: string | undefined;
    if (typeInvoiceNumber && !numberAssignedLater) {
      const answer = await askInvoiceNumber((order as any).number);
      if (!answer) return;
      typedNumber = answer;
    }
    const invoice = await salesOrdersService.convertToInvoice(order.id, {
      ...(order.accountId ? { accountId: order.accountId } : {}),
      ...(order.sellerEmployeeId ? { sellerEmployeeId: order.sellerEmployeeId } : {}),
      ...(typedNumber ? { number: typedNumber } : {}),
    });
    // La conversión devuelve la factura, pero la lista paginada puede seguir
    // teniendo una versión anterior en caché. Leerla por ID garantiza que el
    // detalle se abra con todas sus líneas, incluyendo productos y servicios.
    await invoicesService.getById(invoice.id).catch(() => invoice);
    await fetchData();
    if (canViewSalesSection('facturas')) {
      setInvoiceDraft(null);
      setTargetInvoiceId(invoice.id);
      updateSearch('facturas', '');
      updateDateRange('facturas', '', '');
      updatePage('facturas', 1);
      setActiveSection('facturas');
      onSubModuleChange?.('facturas');
    }
  };

  const handleConvertedQuoteToOrder = (orderId: string) => {
    if (!canViewSalesSection('ordenes-venta')) return;
    setOrdersStatusFilter('ALL');
    updateSearch('ordenes-venta', '');
    updateDateRange('ordenes-venta', '', '');
    updatePage('ordenes-venta', 1);
    setTargetOrderId(orderId);
    setActiveSection('ordenes-venta');
    onSubModuleChange?.('ordenes-venta');
  };

  const handleConvertedQuoteToInvoice = (invoiceId: string) => {
    if (!canViewSalesSection('facturas')) return;
    setInvoiceDraft(null);
    setTargetInvoiceId(null);
    setTargetInvoiceDetailId(invoiceId);
    updateSearch('facturas', '');
    updateDateRange('facturas', '', '');
    updatePage('facturas', 1);
    setActiveSection('facturas');
    onSubModuleChange?.('facturas');
  };

  const openNumberedDocument = (type: string, id: string, number: string) => {
    if (type === 'INVOICE') return handleConvertedQuoteToInvoice(id);
    if (type === 'SALES_ORDER') {
      handleConvertedQuoteToOrder(id);
      // Filtrada por su número, la orden queda a la vista para abrirla.
      updateSearch('ordenes-venta', number);
      return;
    }
    const section = ({ ESTIMATE: 'estimaciones', PAYMENT_RECEIVED: 'pagos-recibidos', CREDIT_NOTE: 'notas-credito', SALES_RETURN: 'devoluciones-venta' } as Record<string, string>)[type];
    if (!section || !canViewSalesSection(section)) return;
    // Estas vistas se abren filtradas por el número del documento.
    updateSearch(section, number);
    updateDateRange(section, '', '');
    updatePage(section, 1);
    if (type === 'SALES_RETURN') setTargetReturnId(id);
    setActiveSection(section);
    onSubModuleChange?.(section);
  };

  const handleCreatedReturn = (returnId: string) => {
    updateSearch('devoluciones-venta', '');
    updateDateRange('devoluciones-venta', '', '');
    updatePage('devoluciones-venta', 1);
    setTargetReturnId(returnId);
  };

  return (
    <div className="sales-module flex min-w-0 flex-1 overflow-x-hidden bg-background w-full">
      <main className="min-w-0 max-w-full flex-1 relative overflow-x-hidden">
        <InvoiceNumberDialog open={Boolean(numberPrompt)} orderNumber={numberPrompt?.orderNumber} onConfirm={(value) => answerInvoiceNumber(value)} onCancel={() => answerInvoiceNumber(null)} />
        <div className="mx-auto min-h-[calc(100vh-5rem)] w-full max-w-[1700px] min-w-0 p-4 sm:p-6 md:px-10 md:pb-10 md:pt-4">
          {(isRestricted || accessibleBranches.length > 1) && (
            <div className="mb-3 flex justify-end">
              {isRestricted && (
                <Badge variant="outline" className="rounded-md border-amber-500/30 bg-amber-500/5 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-amber-600 dark:text-amber-400">
                  {accessibleBranches.length} sucursal(es)
                </Badge>
              )}
              <BranchScopeFilter className="ml-auto" showLabel={false} />
            </div>
          )}
          <CurrencyValuationBanner className="mb-3" />

          <Tabs value={activeSection} className="w-full" onValueChange={(val) => { if (!canViewSalesSection(val)) return; setActiveSection(val); if (onSubModuleChange) onSubModuleChange(val); }}>
            <ModuleSubnavigation
              listRef={tabsRef}
              items={VISIBLE_SALES_SECTIONS.filter((section) => canViewSalesSection(section.id)).map((section) => ({ id: section.id, label: section.label, icon: <section.icon className="size-4" /> }))}
              value={activeSection}
              onValueChange={(value) => { if (!canViewSalesSection(value)) return; setActiveSection(value); onSubModuleChange?.(value); }}
              isSidebarCollapsed={isSidebarCollapsed}
              ariaLabel="Navegación de Ventas"
            />
          <AnimatePresence mode="wait">
            <motion.div
              className="min-w-0 max-w-full"
              key={activeSection}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {activeSection === 'clientes' && (
                <ClientesView data={filteredData.clientes} loading={loading || customersListQuery.isPlaceholderData} error={customersListQuery.error} summaryData={customersSummaryQuery.data} summaryLoading={customersSummaryQuery.isPending || customersSummaryQuery.isFetching} summaryError={customersSummaryQuery.isError} onRefresh={fetchData} pagination={pagination.clientes} onSearchChange={(value) => updateSearch('clientes', value)} dateFrom={customersDates.dateFrom} dateTo={customersDates.dateTo} onDateRangeChange={(from, to) => updateDateRange('clientes', from, to)} isSidebarCollapsed={isSidebarCollapsed} />
              )}
              {activeSection === 'estimaciones' && (
                <AdvancedQuotesGate simple={<EstimacionesView data={filteredData.estimaciones} summaryData={estimatesSummaryQuery.data} summaryLoading={estimatesSummaryQuery.isPending || estimatesSummaryQuery.isFetching} summaryError={estimatesSummaryQuery.isError} loading={loading} onRefresh={fetchData} onConvertedToOrder={handleConvertedQuoteToOrder} onConvertedToInvoice={handleConvertedQuoteToInvoice} customers={filteredData.clientes} products={data.productos} productsLoading={productCatalogLoading} productsError={productCatalogError} warehouses={data.warehouses} pagination={pagination.estimaciones} onSearchChange={(value) => updateSearch('estimaciones', value)} dateFrom={estimatesDates.dateFrom} dateTo={estimatesDates.dateTo} selectedBranchId={selectedBranchId || ''} onDateRangeChange={(from, to) => updateDateRange('estimaciones', from, to)} salesAlert={salesAlert || undefined} />} />
              )}
              {activeSection === 'ordenes-venta' && (
                <OrdenesVentaView data={filteredData.ordenes} summaryData={ordersSummaryQuery.data} summaryLoading={ordersSummaryQuery.isPending || ordersSummaryQuery.isFetching} summaryError={ordersSummaryQuery.isError} loading={loading} onRefresh={fetchData} onGenerateInvoice={handleGenerateInvoice} targetOrderId={targetOrderId} onClearTargetOrderId={() => setTargetOrderId(null)} customers={filteredData.clientes} products={data.productos} productsLoading={productCatalogLoading} productsError={productCatalogError} warehouses={data.warehouses} employees={data.employees} pagination={pagination.ordenes} onSearchChange={(value) => updateSearch('ordenes-venta', value)} dateFrom={ordersDates.dateFrom} dateTo={ordersDates.dateTo} selectedBranchId={selectedBranchId || ''} onDateRangeChange={(from, to) => updateDateRange('ordenes-venta', from, to)} statusFilter={ordersStatusFilter} onStatusFilterChange={(value) => { setOrdersStatusFilter(value); updatePage('ordenes-venta', 1); }} salesAlert={salesAlert || undefined} />
              )}
              {activeSection === 'facturas' && (
                <FacturasView 
                  data={filteredData.facturas} 
                  summaryData={invoicesSummaryQuery.data}
                  summaryLoading={invoicesSummaryQuery.isPending || invoicesSummaryQuery.isFetching}
                  summaryError={invoicesSummaryQuery.isError}
                  loading={loading} 
                  onRefresh={fetchData} 
                  customers={filteredData.clientes} 
                  products={data.productos} 
                  productsLoading={productCatalogLoading}
                  productsError={productCatalogError}
                  series={data.series}
                  warehouses={data.warehouses}
                  employees={data.employees}
                  invoiceDraft={invoiceDraft || undefined}
                  onClearInvoiceDraft={() => setInvoiceDraft(null)}
                  targetInvoiceId={targetInvoiceId}
                  onClearTargetInvoiceId={() => setTargetInvoiceId(null)}
                  targetInvoiceDetailId={targetInvoiceDetailId}
                  onClearTargetInvoiceDetailId={clearTargetInvoiceDetailId}
                  pagination={pagination.facturas}
                  onSearchChange={(value) => updateSearch('facturas', value)}
                  dateFrom={invoicesDates.dateFrom}
                  dateTo={invoicesDates.dateTo}
                  selectedBranchId={selectedBranchId || ''}
                  onDateRangeChange={(from, to) => updateDateRange('facturas', from, to)}
                  salesAlert={salesAlert || undefined}
                  isSidebarCollapsed={isSidebarCollapsed}
                />
              )}
              {activeSection === 'facturas-recurrentes' && (
                <FacturasRecurrentesView data={filteredData.recurrentes} summaryData={recurringSummaryQuery.data} summaryLoading={recurringSummaryQuery.isPending || recurringSummaryQuery.isFetching} summaryError={recurringSummaryQuery.isError} loading={loading} onRefresh={fetchData} customers={filteredData.clientes} products={data.productos} productsLoading={productCatalogLoading} productsError={productCatalogError} warehouses={data.warehouses} pagination={pagination.recurrentes} onSearchChange={(value) => updateSearch('facturas-recurrentes', value)} dateFrom={recurringDates.dateFrom} dateTo={recurringDates.dateTo} onDateRangeChange={(from, to) => updateDateRange('facturas-recurrentes', from, to)} salesAlert={salesAlert || undefined} />
              )}
              {activeSection === 'pagos-recibidos' && (
                <PagosRecibidosView data={filteredData.pagos} summaryData={paymentsSummaryQuery.data} summaryLoading={paymentsSummaryQuery.isPending || paymentsSummaryQuery.isFetching} summaryError={paymentsSummaryQuery.isError} loading={loading} onRefresh={fetchData} customers={filteredData.clientes} loansEnabled={customerLoansEnabled} paymentSource={activePaymentSource} onPaymentSourceChange={(source) => { setPaymentSource(source); updatePage("pagos-recibidos", 1); }} pagination={pagination.pagos} onSearchChange={(value) => updateSearch('pagos-recibidos', value)} dateFrom={paymentsDates.dateFrom} dateTo={paymentsDates.dateTo} selectedBranchId={selectedBranchId || ''} onDateRangeChange={(from, to) => updateDateRange('pagos-recibidos', from, to)} salesAlert={salesAlert || undefined} />
              )}
              {activeSection === 'devoluciones-venta' && (
                <DevolucionesView data={filteredData.devoluciones} summaryData={returnsSummaryQuery.data} summaryLoading={returnsSummaryQuery.isPending || returnsSummaryQuery.isFetching} summaryError={returnsSummaryQuery.isError} loading={loading} onRefresh={fetchData} customers={filteredData.clientes} invoices={filteredData.facturas} products={data.productos} warehouses={data.warehouses} pagination={pagination.devoluciones} onSearchChange={(value) => updateSearch('devoluciones-venta', value)} dateFrom={returnsDates.dateFrom} dateTo={returnsDates.dateTo} selectedBranchId={selectedBranchId || ''} onDateRangeChange={(from, to) => updateDateRange('devoluciones-venta', from, to)} targetReturnId={targetReturnId} onClearTargetReturnId={() => setTargetReturnId(null)} onCreated={handleCreatedReturn} salesAlert={salesAlert || undefined} />
              )}
              {activeSection === 'notas-credito' && (
                <NotasCreditoView data={filteredData.documentosCredito.filter((item) => item.kind !== 'CUSTOMER_LOAN')} summaryData={creditNotesSummaryQuery.data} summaryLoading={creditNotesSummaryQuery.isPending || creditNotesSummaryQuery.isFetching} summaryError={creditNotesSummaryQuery.isError} loading={loading} onRefresh={fetchData} customers={filteredData.clientes} customersError={customersCreditCapacityQuery.isError} employees={salesEmployees} products={data.productos} productsLoading={productCatalogLoading} productsError={productCatalogError} warehouses={data.warehouses} pagination={pagination.notasCredito} onSearchChange={(value) => updateSearch('notas-credito', value)} dateFrom={creditNotesDates.dateFrom} dateTo={creditNotesDates.dateTo} onDateRangeChange={(from, to) => updateDateRange('notas-credito', from, to)} salesAlert={salesAlert || undefined} />
              )}
              {activeSection === 'prestamos' && customerLoansEnabled && <CustomerLoansView enabled={customerLoansEnabled} selectedBranchId={selectedBranchId || undefined} />}
              {activeSection === 'leads' && <LeadsPanel />}
              {activeSection === 'series-facturacion' && <InvoiceSeriesSettings />}
              {activeSection === 'ventas-configuracion' && <ConfiguracionVentasView onOpenDocument={openNumberedDocument} />}
              {activeSection === 'listas-precios' && (
                <PriceListsView products={data.productos} onRefresh={fetchData} isSidebarCollapsed={isSidebarCollapsed} />
              )}
              {activeSection === 'facturacion-caja' && (
                <FacturacionCajaView 
                  employees={salesEmployees}
                  branchId={selectedBranchId || undefined}
                  onNavigateToControlCaja={(registerId) => {
                    setControlCajaTargetParams(registerId ? { registerId, section: 'session' } : null);
                    setActiveSection('control-caja');
                    onSubModuleChange?.('control-caja');
                  }}
                />
              )}
              {activeSection === 'control-caja' && (
                <ControlDashboardCajaView 
                  onNavigateToFacturacion={() => {
                    setActiveSection('facturacion-caja');
                    if (onSubModuleChange) onSubModuleChange('facturacion-caja');
                  }}
                  initialRegisterId={controlCajaTargetParams?.registerId}
                  initialSection={controlCajaTargetParams?.section}
                />
              )}
              {activeSection === 'vendedores' && !hrSellerDirectoryEnabled && <VendedoresView />}
            </motion.div>
          </AnimatePresence>
          </Tabs>
        </div>
      </main>
    </div>
  );
}
