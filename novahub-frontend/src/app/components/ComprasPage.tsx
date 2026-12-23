import { ConfiguracionComprasView } from './compras/ConfiguracionComprasView';
import { useCallback, useState, useEffect, useRef, useMemo } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Truck, Wallet, CalendarClock,
  ClipboardList, PackageCheck, RotateCcw,
  Banknote, BadgeDollarSign,
  ClipboardPen, Tags, Settings2,
} from 'lucide-react';
import { Tabs } from './ui/tabs';
import { ModuleSubnavigation } from './ui/ModuleSubnavigation';
import { Badge } from './ui/badge';
import { cn } from './ui/utils';
import { motion, AnimatePresence } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { useBranchScope } from '../hooks/useBranchScope';
import { hasFinanceModule } from '../utils/financeModule';
import { BranchScopeFilter } from './ui/BranchScopeFilter';
import { CurrencyValuationBanner } from './ui/CurrencyValuation';
import {
  suppliersService, expensesService, recurringExpensesService,
  purchaseOrdersService, purchaseReceiptsService,
  supplierInvoicesService, recurringSupplierInvoicesService,
  paymentsMadeService,
  purchaseRequestsService,
} from '../services/compras.service';
import type { PurchaseRequestSummary } from '../services/compras.service';
import { contabilidadService } from '../services/contabilidad.service';
import { inventoryService } from '../services/inventario.service';
import type {
  Supplier, Expense, RecurringExpense, PurchaseOrder,
  PurchaseReceipt, SupplierInvoice, RecurringSupplierInvoice,
  PaymentMade, PurchaseRequest,
} from '../types';
import type { SalesPageSize, SalesPaginationControls } from '../types';

import { ProveedoresView }         from './compras/ProveedoresView';
import { GastosView }              from './compras/GastosView';
import { GastosRecurrentesView }   from './compras/GastosRecurrentesView';
import { OrdenesCompraView }       from './compras/OrdenesCompraView';
import { RecepcionesCompraView }   from './compras/RecepcionesCompraView';
import { FacturasProveedorRecView } from './compras/FacturasProveedorRecView';
import { FacturasProveedorView }   from './compras/FacturasProveedorView';
import { PagosRealizadosView }     from './compras/PagosRealizadosView';
import { SolicitudCompraView }     from './compras/SolicitudCompraView';
import { SupplierLoansView }       from './finanzas/SupplierLoansView';
import type { PurchaseAlertDetail, PurchaseAlertItem } from './compras/PurchaseAlertsButton';
import { normalizePurchaseOrderStatus, PURCHASE_ORDER_ACTIONABLE_STATUSES } from '../utils/purchaseOrderStatus';

const COMPRAS_SECTIONS = [
  { id: 'solicitudes',   label: 'Solicitudes',         icon: ClipboardPen,   description: 'Solicitudes de compra', requiredModules: ['PURCHASES_REQUESTS', 'PURCHASES'] },
  { id: 'proveedores',   label: 'Proveedores',          icon: Truck,          description: 'Directorio de proveedores', requiredModules: ['PURCHASES_PROVIDERS', 'PURCHASES'] },
  { id: 'gastos',        label: 'Gastos',               icon: Wallet,         description: 'Registro de gastos', requiredModules: ['PURCHASES_EXPENSES', 'PURCHASES'] },
  { id: 'gastos-rec',    label: 'Gastos Recurrentes',   icon: CalendarClock,  description: 'Gastos fijos periódicos', requiredModules: ['PURCHASES_EXPENSES_REC', 'PURCHASES'] },
  { id: 'ordenes',       label: 'Órdenes de Compra',    icon: ClipboardList,  description: 'Pedidos a proveedores', requiredModules: ['PURCHASES_ORDERS', 'PURCHASES'] },
  { id: 'recepciones',   label: 'Recepciones',          icon: PackageCheck,   description: 'Entrada de mercancía', requiredModules: ['PURCHASES_RECEIPTS', 'PURCHASES'] },
  { id: 'facturas-rec',  label: 'Compras Recurrentes',  icon: RotateCcw,      description: 'Compras de productos periódicas', requiredModules: ['PURCHASES_INVOICES_REC', 'PURCHASES'] },
  { id: 'pagos',         label: 'Pagos Realizados',    icon: Banknote,       description: 'Histórico de pagos', requiredModules: ['PURCHASES_PAYMENTS', 'PURCHASES'] },
  { id: 'creditos',      label: 'Créditos del proveedor', icon: BadgeDollarSign, description: 'Compras recibidas a crédito y cuentas por pagar', requiredModules: ['PURCHASES_RECEIPTS', 'PURCHASES'] },
  { id: 'prestamos-proveedores', label: 'Préstamos recibidos', icon: Banknote, description: 'Préstamos recibidos de proveedores', requiredModules: ['FINANCIAL_SUPPLIER_LOANS', 'PURCHASES'] },
  { id: 'compras-configuracion', label: 'Configuración', icon: Settings2, description: 'Reglas de compras', requiredModules: ['PURCHASES'] },
];

interface ComprasPageProps {
  activeSubModule?: string;
  onSubModuleChange?: (subModule?: string) => void;
  isSidebarCollapsed?: boolean;
}

type ComprasData = {
  proveedores:   Supplier[];
  gastos:        Expense[];
  gastosRec:     RecurringExpense[];
  ordenes:       PurchaseOrder[];
  recepciones:   PurchaseReceipt[];
  facturasRec:   RecurringSupplierInvoice[];
  pagos:         PaymentMade[];
  creditos:      SupplierInvoice[];
  solicitudes:   PurchaseRequest[];
};

export function ComprasPage({ activeSubModule, onSubModuleChange, isSidebarCollapsed}: ComprasPageProps) {
  const { user, canPerform, hasAccess } = useAuth();
  const { isRestricted, accessibleBranches, selectedBranchId } = useBranchScope();
  const normalize = (s?: string) => {
    if (!s) return 'solicitudes';
    const map: Record<string, string> = {
      'solicitudes': 'solicitudes',
      'solicitudes-compra': 'solicitudes',
      'proveedores': 'proveedores',
      'gastos': 'gastos',
      'gastos-recurrentes': 'gastos-rec',
       'ordenes-compra': 'ordenes',
       'recepciones-compra': 'recepciones',
       'facturas-prov': 'creditos',
       'facturas-proveedor': 'creditos',
      'facturas-proveedor-rec': 'facturas-rec',
      'pagos-realizados': 'pagos',
      'creditos-proveedor': 'creditos',
    };
    return map[s] || s;
  };

  const tabsRef = useRef<HTMLDivElement>(null);
  const lastSyncedSubModuleRef = useRef(activeSubModule);
  const [activeSection, setActiveSection] = useState(normalize(activeSubModule));
  const queryClient = useQueryClient();
  const tenantKey = user?.tenantId || 'anonymous';
  const canReadAccounting = canPerform('ACCOUNTING', 'view');
  const canReadExpenseCategories = canPerform('ACCOUNTING_EXPENSE_CATEGORIES', 'view');
  const canCreateExpenseCategory = canPerform('ACCOUNTING_EXPENSE_CATEGORIES', 'create');
  const canReadChartAccounts = canPerform('ACCOUNTING_CHART', 'view');
  const canCreateRecurringExpenseCategory = canReadAccounting && canCreateExpenseCategory && canReadChartAccounts;
  const canReadInventory = canPerform('INVENTORY', 'view');
  const canViewPurchasesSection = useCallback((sectionId: string) => {
    const section = COMPRAS_SECTIONS.find((candidate) => candidate.id === sectionId);
    return Boolean(section?.requiredModules.some((module) => canPerform(module, 'view')));
  }, [canPerform]);
  const canReadPurchases = canPerform('PURCHASES', 'view')
    || COMPRAS_SECTIONS.some((section) => canViewPurchasesSection(section.id));
  const purchasesStaleTime = 15_000;
  const [searchState, setSearchState] = useState<Record<string, string>>({});
  const [debouncedSearchState, setDebouncedSearchState] = useState<Record<string, string>>({});
  const [statusState, setStatusState] = useState<Record<string, string>>({});
  const [paginationState, setPaginationState] = useState<Record<string, { page: number; pageSize: SalesPageSize }>>({});

  const [ordersPrefilter, setOrdersPrefilter] = useState<string | undefined>(undefined);
  const [targetRecord, setTargetRecord] = useState<{ section: string; id: string } | null>(null);
  const [expenseDateFilter, setExpenseDateFilter] = useState<{ from?: string; to?: string }>({});
  const updateExpenseDate = useCallback((from?: string, to?: string) => {
    setExpenseDateFilter((current) => (current.from === from && current.to === to) ? current : { from, to });
  }, []);

  const pageFor = (section: string) => paginationState[section] || { page: 1, pageSize: 50 as SalesPageSize };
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
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchState(searchState), 300);
    return () => window.clearTimeout(timer);
  }, [searchState]);
  const searchFor = (section: string) => debouncedSearchState[section]?.trim() || undefined;
  const statusFor = (section: string) => statusState[section] && statusState[section] !== 'ALL' && statusState[section] !== 'all' ? statusState[section] : undefined;
  const updateStatus = (section: string, value: string) => {
    setStatusState((current) => ({ ...current, [section]: value }));
    updatePage(section, 1);
  };

  const handleApprovedOrderReceipt = () => {
    setActiveSection('recepciones');
    onSubModuleChange?.('recepciones');
  };

  const [draftPaymentFromInvoice, setDraftPaymentFromInvoice] = useState<Partial<PaymentMade> | null>(null);
  const handleRegisterPaymentFromInvoice = (draft: Partial<PaymentMade>) => {
    setDraftPaymentFromInvoice(draft);
    setActiveSection('pagos');
    lastSyncedSubModuleRef.current = 'pagos';
    onSubModuleChange?.('pagos');
  };

  useEffect(() => {
    if (!activeSubModule) return;
    // No vuelvas a aplicar el mismo valor en cada render. Las invalidaciones
    // de React Query pueden refrescar el árbol mientras una acción de
    // recepción/pago está en curso y no deben devolvernos a Solicitudes.
    if (lastSyncedSubModuleRef.current === activeSubModule) return;
    lastSyncedSubModuleRef.current = activeSubModule;
    const nextSection = normalize(activeSubModule);
    if (COMPRAS_SECTIONS.some((section) => section.id === nextSection) && canViewPurchasesSection(nextSection)) {
      setActiveSection(nextSection);
    }
  }, [activeSubModule, canViewPurchasesSection]);

  useEffect(() => {
    if (canViewPurchasesSection(activeSection)) return;
    const fallback = COMPRAS_SECTIONS.find((section) => canViewPurchasesSection(section.id))?.id;
    if (fallback) setActiveSection(fallback);
  }, [activeSection, canViewPurchasesSection]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as any;
      if (detail?.module !== 'compras') return;
      if (detail?.subModule === 'ordenes-compra' && detail?.filter === 'TO_APPROVE' && canViewPurchasesSection('ordenes')) {
        setActiveSection('ordenes');
        setStatusState((s) => ({ ...s, ordenes: 'ALL' }));
        setOrdersPrefilter('TO_APPROVE');
        return;
      }
      const section = normalize(detail?.subModule);
      if (!COMPRAS_SECTIONS.some((item) => item.id === section) || !canViewPurchasesSection(section)) return;
      setActiveSection(section);
      const targetId = String(detail?.targetId || '').trim();
      const number = String(detail?.number || '').trim();
      setTargetRecord(targetId ? { section, id: targetId } : null);
      if (number) updateSearch(section, number);
    };
    window.addEventListener('navigate-module', handler);
    return () => window.removeEventListener('navigate-module', handler);
  }, [canViewPurchasesSection, updateSearch]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (activeSection === 'solicitudes' && tabsRef.current) {
        tabsRef.current.scrollLeft = 0;
        return;
      }
      const activeTab = tabsRef.current?.querySelector<HTMLElement>('[data-state="active"]');
      activeTab?.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeSection]);

  const toArr = (r: any) => Array.isArray(r) ? r : (r?.data || []);

  // Cada pestaña consulta únicamente lo que necesita. React Query conserva las
  // pestañas visitadas y cancela solicitudes obsoletas cuando se cambia rápido.
  const suppliersPage = pageFor('proveedores');
  const suppliersQuery = useQuery({
    queryKey: ['purchases', 'suppliers', tenantKey, suppliersPage.page, suppliersPage.pageSize, searchFor('proveedores')],
    queryFn: ({ signal }) => suppliersService.getAll({ page: suppliersPage.page, pageSize: suppliersPage.pageSize, search: searchFor('proveedores') }, signal),
    enabled: canViewPurchasesSection('proveedores') && activeSection === 'proveedores',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const suppliersSummaryQuery = useQuery({
    queryKey: ['purchases', 'suppliers-kpi-summary', tenantKey, searchFor('proveedores')],
    queryFn: ({ signal }) => suppliersService.getSummary({ search: searchFor('proveedores') || undefined }, signal),
    enabled: canViewPurchasesSection('proveedores') && activeSection === 'proveedores',
    staleTime: 30_000,
  });
  const suppliersCatalogQuery = useQuery({
    queryKey: ['purchases', 'suppliers-lookup', tenantKey, activeSection, 'all'],
    queryFn: ({ signal }) => suppliersService.getAllLookup({ status: 'ACTIVE' }, signal),
    // Un flujo consumidor no debe depender del permiso de la pantalla
    // completa de Proveedores. El endpoint devuelve una proyección mínima.
    enabled: canViewPurchasesSection(activeSection) && ['solicitudes', 'gastos', 'gastos-rec', 'ordenes', 'recepciones', 'facturas-rec', 'pagos', 'creditos'].includes(activeSection),
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const supplierCatalog = useMemo(() => toArr(suppliersCatalogQuery.data) as Supplier[], [suppliersCatalogQuery.data]);
  const chartAccountsQuery = useQuery({
    queryKey: ['purchases', 'chart-accounts-catalog', tenantKey],
    queryFn: ({ signal }) => contabilidadService.getChartOfAccounts(false, signal),
    enabled: canReadAccounting && (
      ['gastos', 'recepciones'].includes(activeSection)
      || (activeSection === 'gastos-rec' && canCreateRecurringExpenseCategory)
    ),
    staleTime: 30_000,
  });
  const expenseCategoriesQuery = useQuery({
    queryKey: ['purchases', 'expense-categories-catalog', tenantKey],
    queryFn: ({ signal }) => contabilidadService.getExpenseCategories(undefined, signal),
    enabled: canReadExpenseCategories && ['gastos', 'gastos-rec'].includes(activeSection),
    staleTime: 30_000,
  });
  const warehouseCatalogQuery = useQuery({
    queryKey: ['purchases', 'warehouses-catalog', tenantKey, selectedBranchId],
    queryFn: ({ signal }) => inventoryService.getWarehouseCatalog({
      branchId: selectedBranchId || user?.clientTenantId || user?.tenantId || undefined,
      scopeType: 'BRANCH',
      page: 1,
      pageSize: 200,
    }, signal),
    // Compras también tiene autorización para consultar este catálogo; no
    // debe depender del permiso de la pantalla completa de Inventario.
    enabled: (canReadInventory || canReadPurchases) && ['solicitudes', 'ordenes', 'recepciones', 'facturas-rec'].includes(activeSection),
    staleTime: 30_000,
  });
  const productCatalogQuery = useQuery({
    queryKey: ['purchases', 'products-catalog', tenantKey, 1, 200],
    queryFn: ({ signal }) => inventoryService.getProductLookup({ page: 1, pageSize: 200, purpose: 'PURCHASES' }, signal),
    enabled: canViewPurchasesSection(activeSection) && ['ordenes', 'recepciones', 'creditos', 'facturas-rec'].includes(activeSection),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const productCategoriesQuery = useQuery({
    queryKey: ['purchases', 'products-categories-catalog', tenantKey],
    queryFn: ({ signal }) => inventoryService.getCategoryLookup(signal),
    enabled: canViewPurchasesSection(activeSection) && ['ordenes', 'recepciones'].includes(activeSection),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const orderCatalogQuery = useQuery({
    queryKey: ['purchases', 'orders-lookup', tenantKey, 1, 200, selectedBranchId],
    queryFn: ({ signal }) => purchaseOrdersService.getLookup({ page: 1, pageSize: 200, branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('recepciones') && activeSection === 'recepciones',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const chartAccountCatalog = useMemo(() => toArr(chartAccountsQuery.data) as any[], [chartAccountsQuery.data]);
  const expenseCategoryCatalog = useMemo(() => toArr(expenseCategoriesQuery.data) as any[], [expenseCategoriesQuery.data]);
  const warehouseCatalog = useMemo(() => toArr(warehouseCatalogQuery.data) as any[], [warehouseCatalogQuery.data]);
  const productCatalog = useMemo(() => toArr(productCatalogQuery.data) as any[], [productCatalogQuery.data]);
  const productCategories = useMemo(() => toArr(productCategoriesQuery.data) as any[], [productCategoriesQuery.data]);
  const orderCatalog = useMemo(() => toArr(orderCatalogQuery.data) as any[], [orderCatalogQuery.data]);
  const expenseSummaryMonth = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return { from: start.toISOString(), to: end.toISOString() };
  }, []);
  const expensesPage = pageFor('gastos');
  const expensesQuery = useQuery({
    queryKey: ['purchases', 'expenses', tenantKey, expensesPage.page, expensesPage.pageSize, searchFor('gastos'), expenseDateFilter.from, expenseDateFilter.to],
    queryFn: ({ signal }) => expensesService.getAll({ page: expensesPage.page, pageSize: expensesPage.pageSize, search: searchFor('gastos'), dateFrom: expenseDateFilter.from, dateTo: expenseDateFilter.to }, signal),
    enabled: canViewPurchasesSection('gastos') && activeSection === 'gastos',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const expensesSummaryQuery = useQuery({
    queryKey: ['purchases', 'expenses-kpi-summary', tenantKey, searchFor('gastos'), expenseDateFilter.from, expenseDateFilter.to, expenseSummaryMonth.from, expenseSummaryMonth.to],
    queryFn: ({ signal }) => expensesService.getSummary({
      summarySearch: searchFor('gastos') || undefined,
      dateFrom: expenseDateFilter.from,
      dateTo: expenseDateFilter.to,
      monthFrom: expenseSummaryMonth.from,
      monthTo: expenseSummaryMonth.to,
    }, signal),
    enabled: canViewPurchasesSection('gastos') && activeSection === 'gastos',
  });
  const recurringExpensesPage = pageFor('gastos-rec');
  const recurringExpensesQuery = useQuery({
    queryKey: ['purchases', 'recurring-expenses', tenantKey, recurringExpensesPage.page, recurringExpensesPage.pageSize, searchFor('gastos-rec')],
    queryFn: ({ signal }) => recurringExpensesService.getAll({ page: recurringExpensesPage.page, pageSize: recurringExpensesPage.pageSize, search: searchFor('gastos-rec') }, signal),
    enabled: canViewPurchasesSection('gastos-rec') && activeSection === 'gastos-rec',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const recurringExpensesSummaryQuery = useQuery({
    queryKey: ['purchases', 'recurring-expenses-kpi-summary', tenantKey, searchFor('gastos-rec')],
    queryFn: ({ signal }) => recurringExpensesService.getSummary({
      summarySearch: searchFor('gastos-rec') || undefined,
    }, signal),
    enabled: canViewPurchasesSection('gastos-rec') && activeSection === 'gastos-rec',
  });
  const ordersPage = pageFor('ordenes');
  const ordersQuery = useQuery({
    queryKey: ['purchases', 'orders', tenantKey, ordersPage.page, ordersPage.pageSize, searchFor('ordenes'), statusFor('ordenes'), selectedBranchId],
    queryFn: ({ signal }) => purchaseOrdersService.getAll({ page: ordersPage.page, pageSize: ordersPage.pageSize, search: searchFor('ordenes'), status: statusFor('ordenes'), branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('ordenes') && activeSection === 'ordenes',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const receiptsPage = pageFor('recepciones');
  const receiptsQuery = useQuery({
    queryKey: ['purchases', 'receipts', tenantKey, receiptsPage.page, receiptsPage.pageSize, searchFor('recepciones'), selectedBranchId],
    queryFn: ({ signal }) => purchaseReceiptsService.getAll({ page: receiptsPage.page, pageSize: receiptsPage.pageSize, search: searchFor('recepciones'), branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('recepciones') && activeSection === 'recepciones',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const receiptsSummaryQuery = useQuery({
    queryKey: ['purchases', 'receipts-kpi-summary', tenantKey, searchFor('recepciones'), selectedBranchId],
    queryFn: ({ signal }) => purchaseReceiptsService.getSummary({ summarySearch: searchFor('recepciones') || undefined, branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('recepciones') && activeSection === 'recepciones',
  });
  const invoicesCatalogQuery = useQuery({
    queryKey: ['purchases', 'invoices-catalog', tenantKey, 1, 200, selectedBranchId],
    queryFn: ({ signal }) => supplierInvoicesService.getLookup({ page: 1, pageSize: 200, branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('pagos') && activeSection === 'pagos',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const invoiceCatalog = useMemo(() => toArr(invoicesCatalogQuery.data).map((invoice: any) => ({
    ...invoice,
    supplier: invoice.supplier || { id: invoice.supplierId, name: invoice.supplierName || '' },
  })) as SupplierInvoice[], [invoicesCatalogQuery.data]);
  const recurringInvoicesPage = pageFor('facturas-rec');
  const recurringInvoicesQuery = useQuery({
    queryKey: ['purchases', 'recurring-invoices', tenantKey, recurringInvoicesPage.page, recurringInvoicesPage.pageSize, searchFor('facturas-rec')],
    queryFn: ({ signal }) => recurringSupplierInvoicesService.getAll({ page: recurringInvoicesPage.page, pageSize: recurringInvoicesPage.pageSize, search: searchFor('facturas-rec') }, signal),
    enabled: canViewPurchasesSection('facturas-rec') && activeSection === 'facturas-rec',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const recurringInvoicesSummaryQuery = useQuery({
    queryKey: ['purchases', 'recurring-invoices-kpi-summary', tenantKey, searchFor('facturas-rec')],
    queryFn: ({ signal }) => recurringSupplierInvoicesService.getSummary({
      summarySearch: searchFor('facturas-rec') || undefined,
    }, signal),
    enabled: canViewPurchasesSection('facturas-rec') && activeSection === 'facturas-rec',
  });
  const paymentsPage = pageFor('pagos');
  const paymentsQuery = useQuery({
    queryKey: ['purchases', 'payments', tenantKey, paymentsPage.page, paymentsPage.pageSize, searchFor('pagos'), selectedBranchId],
    queryFn: ({ signal }) => paymentsMadeService.getAll({ page: paymentsPage.page, pageSize: paymentsPage.pageSize, search: searchFor('pagos'), branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('pagos') && activeSection === 'pagos',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const paymentsSummaryQuery = useQuery({
    queryKey: ['purchases', 'payments-kpi-summary', tenantKey, searchFor('pagos'), selectedBranchId],
    queryFn: ({ signal }) => paymentsMadeService.getSummary({ search: searchFor('pagos'), branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('pagos') && activeSection === 'pagos',
  });
  const creditsPage = pageFor('creditos');
  const creditInvoicesQuery = useQuery({
    queryKey: ['purchases', 'credit-invoices', tenantKey, creditsPage.page, creditsPage.pageSize, searchFor('creditos'), statusFor('creditos'), selectedBranchId],
    queryFn: ({ signal }) => supplierInvoicesService.getAll({
      page: creditsPage.page,
      pageSize: creditsPage.pageSize,
      search: searchFor('creditos'),
      status: statusFor('creditos') === 'PENDING' ? 'OPEN' : statusFor('creditos'),
      branchId: selectedBranchId || undefined,
    }, signal),
    enabled: canViewPurchasesSection('creditos') && activeSection === 'creditos',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const creditInvoicesSummaryQuery = useQuery({
    queryKey: ['purchases', 'credit-invoices-kpi-summary', tenantKey, searchFor('creditos'), selectedBranchId],
    queryFn: ({ signal }) => supplierInvoicesService.getSummary({
      summarySearch: searchFor('creditos') || undefined,
      branchId: selectedBranchId || undefined,
    }, signal),
    enabled: canViewPurchasesSection('creditos') && activeSection === 'creditos',
  });
  const requestsPage = pageFor('solicitudes');
  const requestsQuery = useQuery({
    queryKey: ['purchases', 'requests', tenantKey, requestsPage.page, requestsPage.pageSize, searchFor('solicitudes'), statusFor('solicitudes'), selectedBranchId],
    queryFn: ({ signal }) => purchaseRequestsService.getAll({ page: requestsPage.page, pageSize: requestsPage.pageSize, search: searchFor('solicitudes'), status: statusFor('solicitudes'), branchId: selectedBranchId || undefined }, signal),
    enabled: canViewPurchasesSection('solicitudes') && activeSection === 'solicitudes',
    placeholderData: keepPreviousData,
    staleTime: purchasesStaleTime,
  });
  const requestsSummaryQuery = useQuery({
    queryKey: ['purchases', 'requests-kpi-summary', tenantKey, searchFor('solicitudes'), selectedBranchId],
    queryFn: ({ signal }) => purchaseRequestsService.getSummary({
      summarySearch: searchFor('solicitudes') || undefined,
      branchId: selectedBranchId || undefined,
    }, signal),
    enabled: canViewPurchasesSection('solicitudes') && activeSection === 'solicitudes',
  });

  const data: ComprasData = {
    proveedores: toArr(activeSection === 'proveedores' ? suppliersQuery.data : suppliersCatalogQuery.data) as Supplier[],
    gastos: toArr(expensesQuery.data) as Expense[],
    gastosRec: toArr(recurringExpensesQuery.data) as RecurringExpense[],
    ordenes: toArr(ordersQuery.data) as PurchaseOrder[],
    recepciones: toArr(receiptsQuery.data) as PurchaseReceipt[],
    facturasRec: toArr(recurringInvoicesQuery.data) as RecurringSupplierInvoice[],
    pagos: toArr(paymentsQuery.data) as PaymentMade[],
    creditos: toArr(creditInvoicesQuery.data) as SupplierInvoice[],
    solicitudes: toArr(requestsQuery.data) as PurchaseRequest[],
  };
  const activeQuery = activeSection === 'gastos' ? expensesQuery
    : activeSection === 'gastos-rec' ? recurringExpensesQuery
    : activeSection === 'ordenes' ? ordersQuery
    : activeSection === 'recepciones' ? receiptsQuery
    : activeSection === 'facturas-rec' ? recurringInvoicesQuery
    : activeSection === 'pagos' ? paymentsQuery
    : activeSection === 'creditos' ? creditInvoicesQuery
    : activeSection === 'solicitudes' ? requestsQuery
    : suppliersQuery;
  const needsSupplierCatalog = activeSection !== 'proveedores'
    && ['solicitudes', 'gastos', 'gastos-rec', 'ordenes', 'recepciones', 'facturas-rec', 'pagos', 'creditos'].includes(activeSection);
  const needsCatalog = activeSection === 'pagos';
  const loading = activeQuery.isLoading
    || (needsSupplierCatalog && suppliersCatalogQuery.isLoading)
    || (needsCatalog && invoicesCatalogQuery.isLoading);
  const fetchData = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['purchases'] });
  }, [queryClient]);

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
    proveedores: makePagination('proveedores', suppliersQuery),
    gastos: makePagination('gastos', expensesQuery),
    gastosRec: makePagination('gastos-rec', recurringExpensesQuery),
    ordenes: makePagination('ordenes', ordersQuery),
    recepciones: makePagination('recepciones', receiptsQuery),
    facturasRec: makePagination('facturas-rec', recurringInvoicesQuery),
    pagos: makePagination('pagos', paymentsQuery),
    creditos: makePagination('creditos', creditInvoicesQuery),
    solicitudes: makePagination('solicitudes', requestsQuery),
  };

  const filteredData = {
    proveedores: data.proveedores,
    gastos: data.gastos,
    gastosRec: data.gastosRec,
    ordenes: data.ordenes,
    recepciones: data.recepciones,
    facturasRec: data.facturasRec,
    pagos: data.pagos,
    creditos: data.creditos,
    solicitudes: data.solicitudes,
  };

  const purchaseAlert = useMemo<PurchaseAlertDetail | null>(() => {
    const requestItems: PurchaseAlertItem[] = (filteredData.solicitudes as PurchaseRequest[]).filter((request) => {
      const status = String(request.status || '').toUpperCase();
      return !['APPROVED', 'CONVERTED_TO_ORDER', 'CLOSED', 'CANCELLED', 'REJECTED'].includes(status);
    }).map((request) => ({
      id: String(request.id),
      label: request.number,
      detail: request.supplier?.name || `${request.requestedBy?.firstName || ''} ${request.requestedBy?.lastName || ''}`.trim() || request.requestedBySalesSeller?.name || 'Sin proveedor asignado',
    }));
    const orderItems: PurchaseAlertItem[] = (filteredData.ordenes as PurchaseOrder[])
      .filter((order) => PURCHASE_ORDER_ACTIONABLE_STATUSES.includes(normalizePurchaseOrderStatus(order.status)))
      .map((order) => ({ id: String(order.id), label: order.number, detail: order.supplier?.name || 'Sin proveedor asignado' }));
    const receiptItems: PurchaseAlertItem[] = (filteredData.recepciones as PurchaseReceipt[])
      .filter((receipt) => ['PENDING', 'WITH_INCIDENTS'].includes(String(receipt.status || 'PENDING').toUpperCase()))
      .map((receipt) => ({ id: String(receipt.id), label: receipt.number, detail: receipt.supplier?.name || 'Sin proveedor asignado' }));
    const expenseItems: PurchaseAlertItem[] = (filteredData.gastos as Expense[])
      .filter((expense) => String(expense.status || '').toUpperCase() === 'PENDING')
      .map((expense) => ({
        id: String(expense.id),
        label: expense.number,
        detail: `${expense.description || 'Gasto'} · ${expense.supplier?.name || 'Sin proveedor'}`,
      }));

    const bySection: Record<'solicitudes' | 'ordenes' | 'recepciones' | 'gastos', PurchaseAlertDetail> = {
      solicitudes: { label: 'Solicitudes nuevas', singularLabel: 'solicitud nueva', count: requestItems.length, items: requestItems },
      ordenes: { label: 'Órdenes nuevas', singularLabel: 'orden nueva', count: orderItems.length, items: orderItems },
      recepciones: { label: 'Recepciones nuevas', singularLabel: 'recepción nueva', count: receiptItems.length, items: receiptItems },
      gastos: { label: 'Gastos nuevos', singularLabel: 'gasto nuevo', count: expenseItems.length, items: expenseItems },
    };
    if (!(Object.keys(bySection) as Array<keyof typeof bySection>).includes(activeSection as keyof typeof bySection)) {
      return null;
    }
    return bySection[activeSection as keyof typeof bySection];
  }, [activeSection, filteredData.gastos, filteredData.ordenes, filteredData.recepciones, filteredData.solicitudes]);

  return (
    <div className="purchases-module flex min-w-0 flex-1 overflow-x-hidden bg-background w-full">
      <main className="min-w-0 max-w-full flex-1 relative overflow-x-hidden">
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

          <Tabs value={activeSection} className="w-full" onValueChange={(val) => {
            if (!canViewPurchasesSection(val)) return;
            setActiveSection(val);
            lastSyncedSubModuleRef.current = val;
            onSubModuleChange?.(val);
          }}>
        <ModuleSubnavigation
          listRef={tabsRef}
          items={COMPRAS_SECTIONS.filter((section) => canViewPurchasesSection(section.id)
            && (section.id !== 'prestamos-proveedores' || activeSection === section.id
              || !(hasAccess('finanzas') && hasFinanceModule(user?.enabledModules)))).map((section) => ({ id: section.id, label: section.label, icon: <section.icon className="size-4" /> }))}
          value={activeSection}
          onValueChange={(value) => {
            if (!canViewPurchasesSection(value)) return;
            setActiveSection(value);
            lastSyncedSubModuleRef.current = value;
            onSubModuleChange?.(value);
          }}
          isSidebarCollapsed={isSidebarCollapsed}
          ariaLabel="Navegación de Compras"
        />
          <AnimatePresence mode="wait">
            {COMPRAS_SECTIONS.map(section => {
               if (activeSection !== section.id || !canViewPurchasesSection(section.id)) return null;
               const commonProps = { loading, onRefresh: fetchData, isSidebarCollapsed };
               return (
                 <motion.div
                   className="min-w-0 max-w-full"
                   key={section.id}
                   initial={{ opacity: 0, y: 10 }}
                   animate={{ opacity: 1, y: 0 }}
                   exit={{ opacity: 0, y: -10 }}
                   transition={{ duration: 0.2 }}
                 >
                    {section.id === 'solicitudes'  && <SolicitudCompraView  {...commonProps} summaryData={requestsSummaryQuery.data} summaryLoading={requestsSummaryQuery.isPending || requestsSummaryQuery.isFetching} summaryError={requestsSummaryQuery.isError} purchaseAlert={purchaseAlert || undefined} warehouseCatalog={warehouseCatalog} supplierCatalog={supplierCatalog} supplierCatalogLoading={suppliersCatalogQuery.isLoading} supplierCatalogError={suppliersCatalogQuery.isError} productCatalog={productCatalog} selectedBranchId={selectedBranchId || ''} data={filteredData.solicitudes} pagination={pagination.solicitudes} onSearchChange={(value) => updateSearch('solicitudes', value)} onStatusChange={(value) => updateStatus('solicitudes', value)} />}
                    {section.id === 'compras-configuracion' && <ConfiguracionComprasView />}
                    {section.id === 'proveedores'  && <ProveedoresView    {...commonProps} summaryData={suppliersSummaryQuery.data} summaryLoading={suppliersSummaryQuery.isPending || suppliersSummaryQuery.isFetching} summaryError={suppliersSummaryQuery.isError} data={filteredData.proveedores} pagination={pagination.proveedores} onSearchChange={(value) => updateSearch('proveedores', value)} />}
                    {section.id === 'gastos'        && <GastosView         {...commonProps} summaryData={expensesSummaryQuery.data} summaryLoading={expensesSummaryQuery.isPending || expensesSummaryQuery.isFetching} summaryError={expensesSummaryQuery.isError} purchaseAlert={purchaseAlert || undefined} targetId={targetRecord?.section === 'gastos' ? targetRecord.id : null} onClearTargetId={() => setTargetRecord(null)} supplierCatalog={supplierCatalog} expenseCategoryCatalog={expenseCategoryCatalog} accountCatalog={chartAccountCatalog} accountCatalogLoading={chartAccountsQuery.isPending || chartAccountsQuery.isFetching} canCreateCategoryInline={canCreateRecurringExpenseCategory} data={filteredData.gastos} pagination={pagination.gastos} onSearchChange={(value) => updateSearch('gastos', value)} onDateChange={updateExpenseDate} />}
                    {section.id === 'gastos-rec'    && <GastosRecurrentesView {...commonProps} summaryData={recurringExpensesSummaryQuery.data} summaryLoading={recurringExpensesSummaryQuery.isPending || recurringExpensesSummaryQuery.isFetching} summaryError={recurringExpensesSummaryQuery.isError} supplierCatalog={supplierCatalog} expenseCategoryCatalog={expenseCategoryCatalog} accountCatalog={chartAccountCatalog} accountCatalogLoading={chartAccountsQuery.isPending || chartAccountsQuery.isFetching} canCreateCategoryInline={canCreateRecurringExpenseCategory} data={filteredData.gastosRec} pagination={pagination.gastosRec} onSearchChange={(value) => updateSearch('gastos-rec', value)} />}
                     {section.id === 'ordenes'       && <OrdenesCompraView  {...commonProps} summarySearch={searchFor('ordenes')} purchaseAlert={purchaseAlert || undefined} targetId={targetRecord?.section === 'ordenes' ? targetRecord.id : null} onClearTargetId={() => setTargetRecord(null)} supplierCatalog={supplierCatalog} warehouseCatalog={warehouseCatalog} selectedBranchId={selectedBranchId} productCatalog={productCatalog} productCategories={productCategories} data={filteredData.ordenes} initialStatus={ordersPrefilter} onApprovedToReceipt={handleApprovedOrderReceipt} pagination={pagination.ordenes} onSearchChange={(value) => updateSearch('ordenes', value)} onStatusChange={(value) => updateStatus('ordenes', value)} />}
                    {section.id === 'recepciones'   && <RecepcionesCompraView {...commonProps} summaryData={receiptsSummaryQuery.data} summaryLoading={receiptsSummaryQuery.isPending || receiptsSummaryQuery.isFetching} summaryError={receiptsSummaryQuery.isError} summarySearch={searchFor('recepciones')} purchaseAlert={purchaseAlert || undefined} targetId={targetRecord?.section === 'recepciones' ? targetRecord.id : null} onClearTargetId={() => setTargetRecord(null)} supplierCatalog={supplierCatalog} accountCatalog={chartAccountCatalog} warehouseCatalog={warehouseCatalog.filter((warehouse: any) => !selectedBranchId || warehouse?.clientTenantId === selectedBranchId)} orderCatalog={orderCatalog} productCatalog={productCatalog} productCategories={productCategories} selectedBranchId={selectedBranchId || ''} data={filteredData.recepciones} pagination={pagination.recepciones} onSearchChange={(value) => updateSearch('recepciones', value)} />}
                   {section.id === 'facturas-rec'  && <FacturasProveedorRecView {...commonProps} summaryData={recurringInvoicesSummaryQuery.data} summaryLoading={recurringInvoicesSummaryQuery.isPending || recurringInvoicesSummaryQuery.isFetching} summaryError={recurringInvoicesSummaryQuery.isError} supplierCatalog={supplierCatalog} productCatalog={productCatalog} warehouseCatalog={warehouseCatalog} data={filteredData.facturasRec} pagination={pagination.facturasRec} onSearchChange={(value) => updateSearch('facturas-rec', value)} />}
                   {section.id === 'pagos'         && (
                    <PagosRealizadosView
                      {...commonProps}
                      supplierCatalog={supplierCatalog}
                      targetId={targetRecord?.section === 'pagos' ? targetRecord.id : null}
                      onClearTargetId={() => setTargetRecord(null)}
                      data={filteredData.pagos}
                      summaryData={paymentsSummaryQuery.data}
                      summaryLoading={paymentsSummaryQuery.isPending || paymentsSummaryQuery.isFetching}
                      summaryError={paymentsSummaryQuery.isError}
                      supplierInvoices={invoiceCatalog}
                      selectedBranchId={selectedBranchId || ''}
                      pagination={pagination.pagos}
                      onSearchChange={(value) => updateSearch('pagos', value)}
                      draftPaymentFromInvoice={draftPaymentFromInvoice}
                      onDraftConsumed={() => setDraftPaymentFromInvoice(null)}
                    />
                  )}
                   {section.id === 'creditos'      && <FacturasProveedorView {...commonProps} summaryData={creditInvoicesSummaryQuery.data} summaryLoading={creditInvoicesSummaryQuery.isPending || creditInvoicesSummaryQuery.isFetching} summaryError={creditInvoicesSummaryQuery.isError} supplierCatalog={supplierCatalog} productCatalog={productCatalog} selectedBranchId={selectedBranchId || ''} data={filteredData.creditos} pagination={pagination.creditos} onSearchChange={(value) => updateSearch('creditos', value)} onStatusChange={(value) => updateStatus('creditos', value)} onRegisterPaymentFromInvoice={handleRegisterPaymentFromInvoice} />}
                    {section.id === 'prestamos-proveedores' && <SupplierLoansView branchId={selectedBranchId} branches={accessibleBranches as any} />}
                 </motion.div>
               );
            })}
          </AnimatePresence>
          </Tabs>
        </div>
      </main>
    </div>
  );
}
