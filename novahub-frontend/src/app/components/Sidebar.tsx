import React from 'react';
import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Package,
  ShoppingCart,
  ChevronDown,
  BarChart3,
  Settings,
  X,
  ShoppingBag,
  DollarSign,
  Users,
  Truck,
  Route,
  FolderOpen,
  FolderKanban,
  Activity,
  BellRing,
  LayoutDashboard,
  Building2,
  UserCircle,
  FileSpreadsheet,
  ClipboardList,
  ClipboardPen,
  FileText,
  FileCheck,

  ShieldCheck,
  CreditCard,
  ArrowLeftRight,
  RotateCcw,
  PackageCheck,
  BadgeDollarSign,
  BadgePercent,
  Wallet,
  Banknote,
  CalendarClock,
  FileMinus,
  FileOutput,
  Plus,
  Database,
  ListTodo,
  CalendarDays,
  Bell,
  HardDrive,
  Scale,
  AlertTriangle,
  ShieldAlert,
  MessageCircle,
  MessageSquare,
  Send,
  Archive,
  History,
  Landmark,
  GraduationCap,
  LifeBuoy,
  BookOpen,
  Cloud,
  Calculator,
  Coins,
  FileDown,
  Sliders,
  BookOpenCheck,
  PieChart,
  TrendingUp,
  Calendar,
  FileBarChart,
  Settings2,
  TicketIcon,
  BriefcaseBusiness,
  Tags,
  Target,
  ClipboardCheck,
  TrendingDown,
  ChefHat,
  BedDouble,
  MapPinned,
  Ship,
  Globe,
  Boxes,
  Eye, Megaphone,
  Bug,
  CheckCircle2,
  Clock3,
  HelpCircle,
  Sparkles,
  Zap,
  Lightbulb,
} from 'lucide-react';
import { cn } from './ui/utils';
import { isEnterpriseModuleInFamily } from '../constants/enterpriseModules';
import { useAuth, type Module } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { BrandLogo } from './BrandLogo';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from './ui/tooltip';
import { useTenantQuery } from '../hooks/useTenantQuery';
import { useHrPaymentRequestIntegrationPolicy } from '../hooks/useHrPaymentRequestIntegrationPolicy';
import { businessLeadsService } from '../services/business-leads.service';
import { customerLoansService } from '../services/ventas.service';
import { useSalesGeneralSettings } from '../hooks/useSalesGeneralSettings';
import { HIDDEN_DEFERRED_SALES_VIEW_IDS, hasSalesSettingsAccess, SIDEBAR_SUBMENU_MODULE_REQUIREMENTS, SIDEBAR_SUBMENU_PERMISSION_MODULES } from '../utils/sidebarPermissions';
import { hasFinanceModule } from '../utils/financeModule';
import { canAccessModuleView } from '../utils/moduleViewAccess';

interface SidebarProps {
  activeModule: Module | 'overview';
  activeSubModule?: string;
  onModuleChange: (module: Module, subModule?: string) => void;
  isOpen: boolean;
  isCollapsed?: boolean;
  onClose: () => void;
  onOverview: () => void;
}

interface SubMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  hasAdd?: boolean;
  hidden?: boolean;
}

interface MenuItem {
  id: Module | 'overview';
  label: string;
  icon: React.ReactNode;
  submenu?: SubMenuItem[];
  section?: string;
  superadminOnly?: boolean;
  platformPermission?: string;
}

const TRAINING_SUBMODULES: SubMenuItem[] = [
  { id: 'ALL', label: 'Todos', icon: <GraduationCap className="size-4" /> },
  { id: 'SALES', label: 'Ventas', icon: <DollarSign className="size-4" /> },
  { id: 'PURCHASES', label: 'Compras', icon: <ShoppingCart className="size-4" /> },
  { id: 'INVENTORY', label: 'Inventario de Mercancías', icon: <Package className="size-4" /> },
  { id: 'FINANCIAL', label: 'Finanzas', icon: <Wallet className="size-4" /> },
  { id: 'HR', label: 'Recursos Humanos', icon: <Users className="size-4" /> },
  { id: 'ACTIVITIES', label: 'Actividades', icon: <ClipboardList className="size-4" /> },
  { id: 'CONFIGURATION', label: 'Configuración', icon: <Settings className="size-4" /> },
];

const SUPPORT_COMMON_SUBMODULES: SubMenuItem[] = [
  { id: 'ALL', label: 'Todos', icon: <LifeBuoy className="size-4" /> },
];

const SUPPORT_CUSTOMER_SUBMODULES: SubMenuItem[] = [
  { id: 'BUG', label: 'Error / Bug', icon: <Bug className="size-4" /> },
  { id: 'HELP', label: 'Ayuda General', icon: <HelpCircle className="size-4" /> },
  { id: 'CONFIG', label: 'Configuración', icon: <Settings className="size-4" /> },
  { id: 'FEATURE', label: 'Solicitud', icon: <Zap className="size-4" /> },
  { id: 'GENERAL', label: 'General', icon: <MessageSquare className="size-4" /> },
];

const SUPPORT_ADMIN_SUBMODULES: SubMenuItem[] = [
  { id: 'OPEN', label: 'Abierto', icon: <Clock3 className="size-4" /> },
  { id: 'IN_PROGRESS', label: 'En progreso', icon: <Activity className="size-4" /> },
  { id: 'RESOLVED', label: 'Resuelto', icon: <CheckCircle2 className="size-4" /> },
  { id: 'CLOSED', label: 'Cerrado', icon: <X className="size-4" /> },
];

const SUPPORT_CUSTOMER_SUBMODULE_IDS = new Set(SUPPORT_CUSTOMER_SUBMODULES.map(({ id }) => id));
const SUPPORT_ADMIN_SUBMODULE_IDS = new Set(SUPPORT_ADMIN_SUBMODULES.map(({ id }) => id));
const SUPPORT_SUBMODULES = [...SUPPORT_COMMON_SUBMODULES, ...SUPPORT_CUSTOMER_SUBMODULES, ...SUPPORT_ADMIN_SUBMODULES];

// La matriz de permisos y el sidebar deben consultar el mismo catálogo.
const SUBMENU_MODULE_REQUIREMENTS = SIDEBAR_SUBMENU_MODULE_REQUIREMENTS;

const menuItems: MenuItem[] = [
  {
    id: 'overview',
    label: 'Dashboard',
    icon: <LayoutDashboard className="size-5" />,
    section: 'General',
  },
  {
    id: 'ventas',
    label: 'Ventas',
    icon: <ShoppingBag className="size-5" />,
    section: 'Operaciones',
    submenu: [
      { id: 'clientes', label: 'Clientes', icon: <UserCircle className="size-4" /> },
      { id: 'leads', label: 'Leads y red', icon: <Target className="size-4" /> },
      { id: 'estimaciones', label: 'Cotizaciones', icon: <FileSpreadsheet className="size-4" /> },
      { id: 'ordenes-venta', label: 'Órdenes de venta', icon: <ClipboardList className="size-4" />, hasAdd: true },
      { id: 'facturas', label: 'Facturas', icon: <FileText className="size-4" /> },
      { id: 'facturas-recurrentes', label: 'Facturas recurrentes', icon: <RotateCcw className="size-4" /> },
      { id: 'pagos-recibidos', label: 'Pagos recibidos', icon: <CreditCard className="size-4" /> },
      { id: 'conciliacion-ventas', label: 'Conciliación', icon: <ArrowLeftRight className="size-4" /> },
      { id: 'devoluciones-venta', label: 'Notas de crédito', icon: <FileOutput className="size-4" /> },
      { id: 'notas-credito', label: 'Créditos', icon: <FileMinus className="size-4" /> },
      { id: 'prestamos', label: 'Préstamos', icon: <Banknote className="size-4" /> },
      { id: 'listas-precios', label: 'Listas de precios', icon: <Tags className="size-4" /> },
      { id: 'facturacion-caja', label: 'Facturación por caja', icon: <Calculator className="size-4" /> },
      { id: 'control-caja', label: 'Control de Caja', icon: <Coins className="size-4" /> },
      { id: 'vendedores', label: 'Vendedores', icon: <Users className="size-4" /> },
      { id: 'ventas-configuracion', label: 'Configuración', icon: <Settings2 className="size-4" /> },
    ]
  },
  {
    id: 'compras',
    label: 'Compras',
    icon: <ShoppingCart className="size-5" />,
    submenu: [
      { id: 'solicitudes', label: 'Solicitudes', icon: <ClipboardPen className="size-4" /> },
      { id: 'proveedores', label: 'Proveedores', icon: <Truck className="size-4" />, hasAdd: true },
      { id: 'gastos', label: 'Gastos', icon: <Wallet className="size-4" /> },
      { id: 'gastos-recurrentes', label: 'Gastos recurrentes', icon: <CalendarClock className="size-4" /> },
      { id: 'ordenes-compra', label: 'Órdenes de compra', icon: <ClipboardList className="size-4" /> },
      { id: 'recepciones-compra', label: 'Recepciones de compra', icon: <PackageCheck className="size-4" /> },
      { id: 'facturas-proveedor-rec', label: 'Compras recurrentes', icon: <RotateCcw className="size-4" /> },
      { id: 'pagos-realizados', label: 'Pagos realizados', icon: <Banknote className="size-4" /> },
      { id: 'creditos-proveedor', label: 'Créditos del proveedor', icon: <BadgeDollarSign className="size-4" /> },
      { id: 'prestamos-proveedores', label: 'Préstamos recibidos', icon: <Banknote className="size-4" /> },
      { id: 'compras-configuracion', label: 'Configuración de compras', icon: <Settings className="size-4" /> },
    ]
  },
  {
    id: 'restaurante',
    label: 'Restaurante POS',
    icon: <ChefHat className="size-5" />,
    section: 'Operaciones',
    submenu: [
      { id: 'operacion-pos', label: 'Operación POS', icon: <ShoppingBag className="size-4" /> },
      { id: 'salon', label: 'Salón y mesas', icon: <LayoutDashboard className="size-4" /> },
      { id: 'comandas', label: 'Comandas', icon: <ClipboardList className="size-4" /> },
      { id: 'cocina', label: 'Cocina', icon: <ChefHat className="size-4" /> },
      { id: 'carta', label: 'Carta y menú', icon: <ShoppingBag className="size-4" /> },
      { id: 'entrega-retiro', label: 'Entrega y retiro', icon: <Truck className="size-4" /> },
      { id: 'reportes-restaurante', label: 'Reportes', icon: <BarChart3 className="size-4" /> },
      { id: 'configuracion', label: 'Configuración', icon: <Settings2 className="size-4" /> },
    ],
  },
  {
    id: 'hospedaje',
    label: 'Hotel',
    icon: <BedDouble className="size-5" />,
    section: 'Operaciones',
    submenu: [
      { id: 'calendario-hospedaje', label: 'Calendario', icon: <CalendarDays className="size-4" /> },
      { id: 'habitaciones', label: 'Habitaciones', icon: <BedDouble className="size-4" /> },
      { id: 'reservas', label: 'Reservas y estadías', icon: <ClipboardList className="size-4" /> },
    ],
  },
  {
    id: 'fuerza-comercial',
    label: 'Fuerza Comercial',
    icon: <MapPinned className="size-5" />,
    section: 'Operaciones',
    submenu: [
      { id: 'fuerza-comercial', label: 'Mapa comercial', icon: <MapPinned className="size-4" /> },
      { id: 'fuerza-comercial-carteras', label: 'Carteras', icon: <FileSpreadsheet className="size-4" /> },
      { id: 'fuerza-comercial-kanban', label: 'Kanban comercial', icon: <LayoutDashboard className="size-4" /> },
      { id: 'fuerza-comercial-historial', label: 'Historial de visitas', icon: <History className="size-4" /> },
      { id: 'fuerza-comercial-reportes', label: 'Reportes de gestores', icon: <BarChart3 className="size-4" /> },
    ],
  },
  {
    id: 'tracking',
    label: 'Tracking de Importaciones',
    icon: <Ship className="size-5" />,
    section: 'Operaciones',
    submenu: [
      { id: 'tracking', label: 'En tránsito', icon: <Ship className="size-4" /> },
      { id: 'tracking-recepcion', label: 'Recepción de paquetes', icon: <PackageCheck className="size-4" /> },
      { id: 'tracking-lotes', label: 'Recepción en lote', icon: <Package className="size-4" /> },
      { id: 'tracking-paquetes', label: 'Paquetes recibidos', icon: <Package className="size-4" /> },
      { id: 'tracking-conciliacion', label: 'Conciliación de compras', icon: <Scale className="size-4" /> },
      { id: 'tracking-facturacion', label: 'Disponibles para facturar', icon: <FileText className="size-4" /> },
      { id: 'tracking-configuracion', label: 'Configuración', icon: <Settings2 className="size-4" /> },
    ],
  },
  {
    id: 'intl-imports',
    label: 'Importaciones Internacional',
    icon: <Globe className="size-5" />,
    section: 'Operaciones',
    submenu: [
      { id: 'bodega-origen', label: 'Bodega Origen', icon: <Boxes className="size-4" /> },
      { id: 'contenedores', label: 'Contenedores', icon: <PackageCheck className="size-4" /> },
      { id: 'aduana-prorrateo', label: 'Aduana / Prorrateo', icon: <Scale className="size-4" /> },
      { id: 'configuracion', label: 'Configuración', icon: <Settings2 className="size-4" /> },
    ],
  },
  {
    id: 'inventario',
    label: 'Inventario de Mercancías',
    icon: <Package className="size-5" />,
    submenu: [
      { id: 'productos', label: 'Productos', icon: <Package className="size-4" /> },
      { id: 'ordenes-consumo', label: 'Órdenes de Consumo', icon: <ClipboardList className="size-4" /> },
      { id: 'reposicion', label: 'Reposición', icon: <Sparkles className="size-4" /> },
      { id: 'marcas-clientes', label: 'Marcas por cliente', icon: <Tags className="size-4" /> },
      { id: 'servicios', label: 'Servicios', icon: <BriefcaseBusiness className="size-4" /> },
      { id: 'atributos', label: 'Atributos y Categoría', icon: <Tags className="size-4" /> },
      { id: 'almacenes', label: 'Bodegas', icon: <Archive className="size-4" /> },
      { id: 'transferencias', label: 'Transferencias', icon: <Truck className="size-4" /> },
      { id: 'ajustes', label: 'Ajustes', icon: <Scale className="size-4" /> },
      { id: 'auditorias', label: 'Auditorías', icon: <ClipboardCheck className="size-4" /> },
      { id: 'perdidas', label: 'Pérdidas', icon: <TrendingDown className="size-4" /> },
      { id: 'movimientos', label: 'Movimientos', icon: <History className="size-4" /> },
      { id: 'mobiliario-equipos', label: 'Mobiliario y Equipos', icon: <Building2 className="size-4" /> },
      { id: 'configuracion', label: 'Configuración', icon: <Settings2 className="size-4" /> },
    ]
  },
  {
    id: 'finanzas',
    label: 'Finanzas',
    icon: <DollarSign className="size-5" />,
    section: 'Administración',
    submenu: [
      { id: 'resumen-financiero', label: 'Resumen Financiero', icon: <BarChart3 className="size-4" /> },
      { id: 'caja-bancos', label: 'Caja y Bancos', icon: <Landmark className="size-4" /> },
      { id: 'cuentas-cobrar', label: 'Cuentas por Cobrar', icon: <BarChart3 className="size-4" /> },
      { id: 'cuentas-pagar', label: 'Cuentas por Pagar', icon: <BarChart3 className="size-4" /> },
      { id: 'prestamos-proveedores', label: 'Préstamos recibidos', icon: <Banknote className="size-4" /> },
      { id: 'ingresos', label: 'Ingresos', icon: <TrendingUp className="size-4" /> },
      { id: 'egresos', label: 'Gastos', icon: <Wallet className="size-4" /> },
      { id: 'movimientos-recurrentes', label: 'Movimientos Recurrentes', icon: <RotateCcw className="size-4" /> },
      { id: 'ingresos-recurrentes', label: 'Ingresos Recurrentes', icon: <TrendingUp className="size-4" /> },
      { id: 'diario-financiero', label: 'Diario financiero', icon: <FileText className="size-4" /> },
      { id: 'libro-mayor-financiero', label: 'Libro mayor financiero', icon: <BookOpenCheck className="size-4" /> },
      { id: 'calendario-financiero', label: 'Calendario Financiero', icon: <CalendarClock className="size-4" /> },
      { id: 'analisis-ingresos-gastos', label: 'Análisis de ingresos y gastos', icon: <BarChart3 className="size-4" /> },
      { id: 'balance-general', label: 'Balance General', icon: <Landmark className="size-4" /> },
      { id: 'perdidas', label: 'Pérdidas', icon: <TrendingDown className="size-4" /> },
    ]
  },
  {
    id: 'contabilidad',
    label: 'Contabilidad',
    icon: <BookOpen className="size-5" />,
    section: 'Administración',
    submenu: [
      { id: 'plan-cuentas', label: 'Plan de Cuentas', icon: <BookOpen className="size-4" /> },
      { id: 'diario', label: 'Libro Diario', icon: <FileText className="size-4" /> },
      { id: 'libro-mayor', label: 'Libro Mayor', icon: <BookOpenCheck className="size-4" /> },
      { id: 'cuentas-t', label: 'Cuentas T', icon: <BookOpenCheck className="size-4" /> },
      { id: 'cuentas-cobrar', label: 'Cuentas por Cobrar', icon: <BadgeDollarSign className="size-4" /> },
      { id: 'cuentas-pagar', label: 'Cuentas por Pagar', icon: <BadgeDollarSign className="size-4" /> },
      { id: 'balance-comprobacion', label: 'Balance de comprobación', icon: <Scale className="size-4" /> },
      { id: 'estado-resultados', label: 'Estado de Resultados', icon: <TrendingUp className="size-4" /> },
      { id: 'balance-general-contable', label: 'Balance General', icon: <PieChart className="size-4" /> },
      { id: 'flujo-efectivo', label: 'Flujo de Efectivo', icon: <DollarSign className="size-4" /> },
      { id: 'diferencias-cambiarias', label: 'Diferencias Cambiarias', icon: <BadgeDollarSign className="size-4" /> },
      { id: 'cambios-patrimonio', label: 'Cambios Patrimonio', icon: <FileSpreadsheet className="size-4" /> },
      { id: 'activos-fijos', label: 'Activos Fijos', icon: <Building2 className="size-4" /> },
      { id: 'libro-bancos', label: 'Libro Diario de Bancos', icon: <Landmark className="size-4" /> },
      { id: 'conciliacion', label: 'Conciliación bancaria', icon: <Landmark className="size-4" /> },
      { id: 'periodos', label: 'Períodos contables', icon: <Calendar className="size-4" /> },
      { id: 'reportes-fiscales', label: 'Reportes Fiscales', icon: <FileBarChart className="size-4" /> },
      { id: 'auditoria-facturas', label: 'Auditoría de Facturas', icon: <ClipboardCheck className="size-4" /> },
      { id: 'presupuestos', label: 'Presupuestos', icon: <Wallet className="size-4" /> },
      { id: 'solicitudes-pago', label: 'Solicitudes de pago RR. HH.', icon: <ClipboardCheck className="size-4" /> },
      { id: 'configuracion', label: 'Configuración', icon: <Settings2 className="size-4" /> },
    ]
  },
  {
    id: 'reportes',
    label: 'Reportes',
    icon: <BarChart3 className="size-5" />,
    submenu: [
      { id: 'reportes-ventas', label: 'Ventas', icon: <ShoppingCart className="size-4" /> },
      { id: 'reportes-compras', label: 'Compras', icon: <ShoppingCart className="size-4" /> },
      { id: 'reportes-financieros', label: 'Financiero', icon: <DollarSign className="size-4" /> },
      { id: 'reportes-inventario', label: 'Inventario de Mercancías', icon: <Package className="size-4" /> },
      { id: 'reportes-clientes', label: 'Clientes', icon: <Users className="size-4" /> },
      { id: 'reportes-proveedores', label: 'Proveedores', icon: <Truck className="size-4" /> },
      { id: 'reportes-rrhh', label: 'Recursos Humanos', icon: <Users className="size-4" /> },
      { id: 'reportes-gestores-cobro', label: 'Gestores de cobro', icon: <MapPinned className="size-4" /> },
    ]
  },
  {
    id: 'rh',
    label: 'Recursos Humanos',
    icon: <Users className="size-5" />,
    submenu: [
      { id: 'dashboard-hr', label: 'Dashboard', icon: <BarChart3 className="size-4" /> },
      { id: 'empleados', label: 'Empleados', icon: <Users className="size-4" /> },
      { id: 'departamentos', label: 'Departamentos', icon: <Building2 className="size-4" /> },
      { id: 'nominas', label: 'Nóminas', icon: <DollarSign className="size-4" /> },
      { id: 'solicitudes-pago-interno', label: 'Solicitudes de pago', icon: <ClipboardCheck className="size-4" /> },
      { id: 'comisiones', label: 'Comisiones', icon: <BadgePercent className="size-4" /> },
      { id: 'asistencia', label: 'Asistencia', icon: <CalendarClock className="size-4" /> },
      { id: 'ausencias', label: 'Vacaciones', icon: <CalendarClock className="size-4" /> },
      { id: 'evaluaciones', label: 'Desempeño', icon: <BarChart3 className="size-4" /> },
      { id: 'seguimiento', label: 'Seguimiento', icon: <CalendarClock className="size-4" /> },
      { id: 'metas-bonos', label: 'Metas y bonos', icon: <BadgePercent className="size-4" /> },
      { id: 'capacitaciones', label: 'Capacitación', icon: <FileCheck className="size-4" /> },
      { id: 'beneficios', label: 'Beneficios', icon: <Plus className="size-4" /> },
      { id: 'config-nomina', label: 'Configuración de nómina', icon: <Settings className="size-4" /> },
    ]
  },
  {
    id: 'actividades',
    label: 'Actividades',
    icon: <ClipboardList className="size-5" />,
    section: 'Herramientas',
    submenu: [
      { id: 'tareas', label: 'Tareas', icon: <ListTodo className="size-4" /> },
      { id: 'reportes', label: 'Reportes', icon: <ClipboardCheck className="size-4" /> },
      { id: 'eventos', label: 'Eventos', icon: <CalendarDays className="size-4" /> },
      { id: 'recordatorios', label: 'Recordatorios', icon: <Bell className="size-4" /> },
      { id: 'bitacora', label: 'Bitácora', icon: <Database className="size-4" /> },
      { id: 'calendario', label: 'Calendario', icon: <CalendarDays className="size-4" /> },
      { id: 'reuniones', label: 'Reuniones', icon: <Users className="size-4" /> },
    ]
  },
  {
    id: 'organizacion',
    label: 'Organización',
    icon: <CalendarDays className="size-5" />,
    section: 'Herramientas',
    submenu: [
      { id: 'mi-agenda', label: 'Mi agenda', icon: <CalendarDays className="size-4" /> },
      { id: 'mi-dia', label: 'Mi día', icon: <CalendarClock className="size-4" /> },
      { id: 'compartido', label: 'Compartido', icon: <Users className="size-4" /> },
      { id: 'estrategias', label: 'Estrategias', icon: <Lightbulb className="size-4" /> },
      { id: 'documentos', label: 'Documentos', icon: <FileText className="size-4" /> },
      { id: 'equipo', label: 'Equipo', icon: <Eye className="size-4" /> },
      { id: 'configuracion', label: 'Configuración', icon: <Settings className="size-4" /> },
    ]
  },
  {
    id: 'marketing',
    label: 'Marketing',
    icon: <Megaphone className="size-5" />,
    section: 'Herramientas',
    submenu: [
      { id: 'resumen', label: 'Resumen', icon: <LayoutDashboard className="size-4" /> },
      { id: 'clientes', label: 'Clientes y briefs', icon: <Users className="size-4" /> },
      { id: 'campanas', label: 'Campañas', icon: <Megaphone className="size-4" /> },
      { id: 'contenidos', label: 'Contenidos', icon: <CalendarDays className="size-4" /> },
      { id: 'aprobaciones', label: 'Aprobaciones', icon: <FileCheck className="size-4" /> },
      { id: 'activos', label: 'Biblioteca de activos', icon: <FolderOpen className="size-4" /> },
      { id: 'analitica', label: 'Analítica', icon: <Activity className="size-4" /> },
      { id: 'configuracion', label: 'Configuración', icon: <Settings className="size-4" /> },
    ]
  },
  {
    id: 'flota',
    label: 'Flota y fletes',
    icon: <Truck className="size-5" />,
    section: 'Herramientas',
    submenu: [
      { id: 'vehiculos', label: 'Vehículos', icon: <Truck className="size-4" /> },
      { id: 'tarifas', label: 'Tarifas y rutas', icon: <Route className="size-4" /> },
      { id: 'parametros', label: 'Parámetros y costos', icon: <Settings className="size-4" /> },
      { id: 'rentabilidad', label: 'Rentabilidad', icon: <BarChart3 className="size-4" /> },
    ]
  },
  {
    id: 'asana',
    label: 'Asana',
    icon: <ClipboardPen className="size-5" />,
    section: 'Herramientas',
  },
  {
    id: 'proyectos',
    label: 'Proyectos',
    icon: <FolderKanban className="size-5" />,
    section: 'Herramientas',
    submenu: [
      { id: 'proyectos', label: 'Portafolio', icon: <FolderKanban className="size-4" /> },
      { id: 'proyectos-resumen', label: 'Resumen, Avance y Documentos', icon: <Eye className="size-4" /> },
      { id: 'proyectos-cotizaciones', label: 'Cotizaciones Materiales', icon: <ShoppingCart className="size-4" /> },
      { id: 'proyectos-planificacion', label: 'Planificación y Tareas', icon: <ListTodo className="size-4" /> },
      { id: 'proyectos-costos', label: 'Presupuesto y Costos', icon: <Wallet className="size-4" /> },
      { id: 'proyectos-costeo6d', label: 'Costeo 6D', icon: <Coins className="size-4" /> },
      { id: 'proyectos-evm', label: 'Control EVM', icon: <Activity className="size-4" /> },
      { id: 'proyectos-memorias', label: 'Memorias de Cálculo', icon: <Calculator className="size-4" /> },
      { id: 'proyectos-exportar', label: 'Cotización Ejecutiva', icon: <FileDown className="size-4" /> },
      { id: 'proyectos-parametros', label: 'Parámetros del Proyecto', icon: <Sliders className="size-4" /> },
      { id: 'proyectos-actividades', label: 'Actividades e Historial', icon: <History className="size-4" /> },
    ],
  },
  {
    id: 'tickets', 
    label: 'Gestión de tickets',
    icon: <TicketIcon className="size-5" />,
    submenu: [
      { id: 'tickets', label: 'Tickets', icon: <TicketIcon className="size-4" /> },
      { id: 'faqs', label: 'Base de Conocimiento', icon: <BookOpen className="size-4" /> },
      { id: 'agents', label: 'Agentes', icon: <Users className="size-4" /> }
    ]
  },
  {
    id: 'centro-capacitacion',
    label: 'Centro de capacitación',
    icon: <GraduationCap className="size-5" />,
    section: 'Ayuda',
    submenu: TRAINING_SUBMODULES,
  },
  { id: 'soporte-tecnico', label: 'Soporte técnico', icon: <LifeBuoy className="size-5" />, submenu: SUPPORT_SUBMODULES },
  { 
    id: 'asesoria-legal', 
    label: 'Asesoría legal',
    icon: <Scale className="size-5" />,
    submenu: [
      { id: 'cases', label: 'Casos', icon: <FileText className="size-4" /> },
      { id: 'reminders', label: 'Recordatorios', icon: <Bell className="size-4" /> }
    ]
  },
  {
    id: 'financiamiento-pyme',
    label: 'Financiamiento PYME',
    icon: <Landmark className="size-5" />,
    submenu: [
      { id: 'solicitudes-financiamiento', label: 'Solicitudes', icon: <FileText className="size-4" /> },
      { id: 'calculadora-financiamiento', label: 'Calculadora', icon: <Calculator className="size-4" /> },
    ],
  },
  { id: 'novachat', label: 'Nova Suite', icon: <MessageCircle className="size-5" /> },
  {
    id: 'documentos',
    label: 'Nova Cloud',
    icon: <FolderOpen className="size-4" />,
    submenu: [
      { id: 'archivos', label: 'Archivos', icon: <HardDrive className="size-4" /> },
      { id: 'contratos', label: 'Contratos', icon: <Scale className="size-4" /> },
      { id: 'doc-facturas', label: 'Facturas Legales', icon: <FileText className="size-4" /> },
      { id: 'doc-reportes', label: 'Reportes', icon: <BarChart3 className="size-4" /> },
      { id: 'carpetas', label: 'Carpetas', icon: <FolderOpen className="size-4" /> },
      { id: 'nova-cloud-planes', label: 'Planes de Almacenamiento', icon: <Cloud className="size-4" /> }
    ]
  },
  {
    id: 'notificaciones',
    label: 'Notificaciones',
    icon: <BellRing className="size-5" />,
    submenu: [
      { id: 'alertas', label: 'Alertas', icon: <AlertTriangle className="size-4" /> },
      { id: 'mensajes', label: 'Mensajes', icon: <MessageSquare className="size-4" /> },
      { id: 'push', label: 'Push', icon: <Send className="size-4" /> }
    ]
  },
  {
    id: 'suscripciones',
    label: 'Mi Sucursal',
    icon: <Building2 className="size-5" />,
    section: 'Sistema',
    submenu: [
      { id: 'mi-sucursal', label: 'Datos generales', icon: <Building2 className="size-4" /> },
      { id: 'plan-sucursal', label: 'Módulos y plan', icon: <LayoutDashboard className="size-4" /> },
      { id: 'usuarios', label: 'Usuarios', icon: <Users className="size-4" /> },
      { id: 'roles', label: 'Roles', icon: <ShieldCheck className="size-4" /> },
      { id: 'departamentos', label: 'Departamentos', icon: <Building2 className="size-4" /> },
      { id: 'dominio', label: 'Dominio propio', icon: <Globe className="size-4" /> },
    ],
  },
  {
    id: 'configuracion',
    label: 'Configuración',
    icon: <Settings className="size-5" />,
    submenu: [
      { id: 'branding', label: 'Marca y tema', icon: <Tags className="size-4" /> },
      { id: 'documentos-pdf', label: 'Documentos PDF', icon: <FileText className="size-4" /> },
      { id: 'seguridad', label: 'Seguridad', icon: <ShieldCheck className="size-4" /> },
      { id: 'auditoria', label: 'Logs y auditoría', icon: <History className="size-4" /> },
      { id: 'currency', label: 'Moneda y cambio', icon: <Coins className="size-4" /> },
      { id: 'nova-pulse', label: 'Nova Pulse', icon: <MessageCircle className="size-4" /> },
      { id: 'poket', label: 'Poket PayLink', icon: <CreditCard className="size-4" /> },
      { id: 'proyectos', label: 'Proyectos', icon: <FolderKanban className="size-4" /> },
    ],
  },
];

/** Orden canónico de módulos: debe coincidir con el orden visual del sidebar. */
export const SIDEBAR_MODULE_ORDER: Array<Module | 'overview'> = menuItems.map((item) => item.id);

// Audit es una superficie adicional del tenant. Solo se agrega al sidebar
// cuando el backend marca el tenant como firma auditora; el menú ERP original
// permanece intacto para las demás organizaciones.
const auditWorkspaceMenuItem: MenuItem = {
  id: 'auditoria',
  label: 'NovaHub Audit',
  icon: <ShieldCheck className="size-5" />,
  section: 'NovaHub Audit',
  submenu: [
    { id: 'resumen-auditoria', label: 'Resumen de auditoría', icon: <LayoutDashboard className="size-4" /> },
    { id: 'clientes-auditados', label: 'Clientes y empresas auditadas', icon: <Building2 className="size-4" /> },
    { id: 'encargos-auditoria', label: 'Encargos de auditoría', icon: <BriefcaseBusiness className="size-4" /> },
    { id: 'aceptacion-auditoria', label: 'Aceptación e independencia', icon: <ClipboardCheck className="size-4" /> },
    { id: 'planificacion-auditoria', label: 'Planificación y materialidad', icon: <FileCheck className="size-4" /> },
    { id: 'importacion-contable', label: 'Importación contable', icon: <Database className="size-4" /> },
    { id: 'balanza-auditoria', label: 'Balanza y cédulas', icon: <FileText className="size-4" /> },
    { id: 'riesgos-controles', label: 'Matriz de riesgos y controles', icon: <ShieldAlert className="size-4" /> },
    { id: 'programas-auditoria', label: 'Programas de auditoría', icon: <ClipboardCheck className="size-4" /> },
    { id: 'muestreo-auditoria', label: 'Muestreo de auditoría', icon: <Database className="size-4" /> },
    { id: 'papeles-trabajo', label: 'Papeles de trabajo y pruebas', icon: <FileText className="size-4" /> },
    { id: 'centro-pbc', label: 'Centro documental y PBC', icon: <FolderOpen className="size-4" /> },
    { id: 'hallazgos-ajustes', label: 'Hallazgos e incorrecciones', icon: <ShieldAlert className="size-4" /> },
    { id: 'supervision-aprobaciones', label: 'Supervisión y aprobaciones', icon: <ClipboardCheck className="size-4" /> },
    { id: 'conclusiones-informes', label: 'Conclusiones e informes', icon: <FileCheck className="size-4" /> },
    { id: 'cierre-archivo', label: 'Cierre, archivo y seguimiento', icon: <FolderOpen className="size-4" /> },
    { id: 'logs-auditoria', label: 'Bitácora de auditoría', icon: <History className="size-4" /> },
  ],
};

const platformMenuItems: MenuItem[] = [
  {
    id: 'overview',
    label: 'Master Console',
    icon: <LayoutDashboard className="size-5" />,
    section: 'NovaHub Platform',
  },
  {
    id: 'guia-implementacion',
    label: 'Guía de implementación',
    icon: <ClipboardCheck className="size-5" />,
    section: 'NovaHub Platform',
    superadminOnly: true,
  },
  {
    id: 'fuerza-comercial',
    label: 'Fuerza Comercial',
    icon: <MapPinned className="size-5" />,
    section: 'NovaHub Platform',
    superadminOnly: true,
    submenu: [
      { id: 'fuerza-comercial', label: 'Mapa comercial', icon: <MapPinned className="size-4" /> },
      { id: 'fuerza-comercial-carteras', label: 'Carteras', icon: <FileSpreadsheet className="size-4" /> },
      { id: 'fuerza-comercial-kanban', label: 'Kanban comercial', icon: <LayoutDashboard className="size-4" /> },
      { id: 'fuerza-comercial-historial', label: 'Historial de visitas', icon: <History className="size-4" /> },
      { id: 'fuerza-comercial-reportes', label: 'Reportes de gestores', icon: <BarChart3 className="size-4" /> },
    ],
  },
  {
    id: 'suscripciones',
    label: 'Grupos y cotizaciones',
    icon: <Building2 className="size-5" />,
    submenu: [
      { id: 'groups', label: 'Grupos actuales', icon: <Building2 className="size-4" /> },
      { id: 'legacy', label: 'Usuarios heredados', icon: <Users className="size-4" /> },
      { id: 'requests', label: 'Solicitudes de trial', icon: <Clock3 className="size-4" /> },
      { id: 'module-requests', label: 'Cotizar módulos', icon: <FileText className="size-4" /> },
      { id: 'quotes', label: 'Cotizaciones', icon: <FileText className="size-4" /> },
      { id: 'support-agents', label: 'Agentes de soporte', icon: <LifeBuoy className="size-4" /> },
    ],
  },
  {
    id: 'platform-users',
    label: 'Usuarios de plataforma',
    icon: <Users className="size-5" />,
    section: 'NovaHub Platform',
    superadminOnly: true,
  },
  {
    id: 'novachat',
    label: 'Nova Suite · WhatsApp',
    icon: <MessageCircle className="size-5" />,
    section: 'NovaHub Platform',
    superadminOnly: true,
  },
  auditWorkspaceMenuItem,
  {
    id: 'centro-capacitacion',
    label: 'Capacitación ERP',
    icon: <GraduationCap className="size-5" />,
    section: 'Ayuda',
    submenu: TRAINING_SUBMODULES,
  },
  { id: 'soporte-tecnico', label: 'Soporte técnico', icon: <LifeBuoy className="size-5" />, submenu: SUPPORT_SUBMODULES },
  { id: 'asesoria-legal', label: 'Asesoría legal', icon: <Scale className="size-5" /> },
  {
    id: 'qa-console',
    label: 'Validador ERP (QA)',
    icon: <ShieldCheck className="size-5" />,
    section: 'NovaHub Platform',
    superadminOnly: true,
    submenu: [
      { id: 'resumen', label: 'Resumen por módulo', icon: <ShieldCheck className="size-4" /> },
      { id: 'checks', label: 'Checks', icon: <ClipboardCheck className="size-4" /> },
      { id: 'hallazgos', label: 'Hallazgos', icon: <Bug className="size-4" /> },
    ],
  },
];

/** Orden del sidebar específico para usuarios de la plataforma NovaHub. */
export const PLATFORM_SIDEBAR_MODULE_ORDER: Array<Module | 'overview'> = platformMenuItems.map((item) => item.id);

export function Sidebar({ activeModule, activeSubModule, onModuleChange, isOpen, isCollapsed, onClose, onOverview }: SidebarProps) {
  const { hasAccess, canPerform, user } = useAuth();
  const managerCanAdminBranch = Boolean(user?.managerMode && user.managerCanAdminBranch);
  const { themeConfig } = useTheme();
  const hrPaymentRequestPolicy = useHrPaymentRequestIntegrationPolicy();
  const usesInternalHrPaymentWorkflow = hrPaymentRequestPolicy.data?.workflow === 'HR_INTERNAL';
  // «Leads y red» es una función por empresa: el acceso del sidebar la respeta.
  const leadCapabilities = useTenantQuery(['sales', 'business-leads-capabilities'], (signal) => businessLeadsService.getCapabilities(signal), { staleTime: 5 * 60_000, retry: 0, enabled: canPerform('SALES_LEADS', 'view') });
  const leadsEnabled = Boolean(leadCapabilities.data?.enabled);
  const customerLoansCapability = useTenantQuery<{ enabled: boolean }>(['sales', 'customer-loans-sidebar-capability'], (signal) => customerLoansService.getConfig(signal), { staleTime: 60_000, retry: 0, enabled: canPerform('SALES_CUSTOMER_LOANS', 'view') });
  const customerLoansEnabled = customerLoansCapability.data?.enabled === true;
  const salesGeneralSettingsForSidebar = useSalesGeneralSettings();
  const reconciliationsEnabled = salesGeneralSettingsForSidebar.data?.reconciliationsEnabled === true;
  const workspaceName = user?.isPlatformAdmin
    ? 'NovaHub Platform'
    : (user?.sessionBranding?.name || user?.clientTenant?.name || themeConfig.tenantName || 'ERP Platform');
  const workspaceLogo = user?.isPlatformAdmin
    ? null
    : (user?.sessionBranding?.logo ?? user?.clientTenant?.logo ?? themeConfig.logo);
  const workspaceKind: 'group' | 'branch' | 'platform' = user?.isPlatformAdmin
    ? 'platform'
    : (user?.sessionBranding?.kind || (user?.clientTenant ? 'branch' : 'group'));
  const [isDesktopViewport, setIsDesktopViewport] = useState(
    () => typeof window === 'undefined' || window.innerWidth >= 1024,
  );

  useEffect(() => {
    const handleViewportChange = () => setIsDesktopViewport(window.innerWidth >= 1024);
    handleViewportChange();
    window.addEventListener('resize', handleViewportChange);
    return () => window.removeEventListener('resize', handleViewportChange);
  }, []);

  // El estado persistido de escritorio no debe convertir el menú móvil en
  // una barra de iconos: en pantallas pequeñas siempre se muestran las
  // etiquetas y los submenús navegables.
  const sidebarCollapsed = Boolean(isCollapsed && isDesktopViewport);
  const [expandedMenus, setExpandedMenus] = useState<Set<string>>(new Set(activeModule && activeModule !== 'overview' ? [activeModule] : []));

  const [prevActiveModule, setPrevActiveModule] = useState(activeModule);
  if (prevActiveModule !== activeModule) {
    setPrevActiveModule(activeModule);
    if (activeModule && activeModule !== 'overview') {
      setExpandedMenus(new Set([activeModule]));
    }
  }

  const tenantMenuItems = user?.auditWorkspaceEnabled ? [...menuItems, auditWorkspaceMenuItem] : menuItems;
  const activeMenuArray = Array.from(new Map(
    (user?.isPlatformAdmin ? platformMenuItems : tenantMenuItems)
      .filter((item) => (
        (!item.superadminOnly || user?.role === 'superadmin')
        && (!item.platformPermission
          || user?.role === 'superadmin'
          || user?.platformPermissions.includes(item.platformPermission)
          || (item.id === 'fuerza-comercial' && user?.platformPermissions.includes('PLATFORM_QUOTES')))
      ))
      .map((item) => [item.id, item] as const),
  ).values());

  const toggleMenu = (id: string) => {
    setExpandedMenus(prev => {
      if (prev.has(id)) return new Set();
      return new Set([id]);
    });
  };

  const handleMenuClick = (item: MenuItem) => {
    if (item.id === 'overview') {
      onOverview();
      if (window.innerWidth < 1024) onClose();
      return;
    }
    if (item.submenu) {
      if (sidebarCollapsed) {
        const visibleSubmenu = item.submenu.filter((subItem) => canShowSubmenuItem(item.id, subItem));
        const currentSubmenu = activeModule === item.id
          ? visibleSubmenu.find(subItem => subItem.id === activeSubModule)
          : undefined;
        const targetSubmenu = currentSubmenu || visibleSubmenu[0];

        if (targetSubmenu) {
          onModuleChange(item.id as Module, targetSubmenu.id);
          if (window.innerWidth < 1024) onClose();
        }
        return;
      }

      toggleMenu(item.id);
    } else {
      onModuleChange(item.id as Module);
      if (window.innerWidth < 1024) onClose();
    }
  };

  const handleSubmenuClick = (parentId: Module, subId: string) => {
    onModuleChange(parentId, subId);
    if (window.innerWidth < 1024) onClose();
  };

  const buildModuleHref = (module: Module | 'overview', subModule?: string) => {
    const params = new URLSearchParams();
    if (module !== 'overview') params.set('m', module);
    if (subModule) params.set('sm', subModule);
    const query = params.toString();
    return `${window.location.pathname}${query ? `?${query}` : ''}`;
  };

  const handleNavigationLinkClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    handler: () => void,
  ) => {
    // Keep the browser's native behavior for Ctrl/Cmd-click, middle-click,
    // Shift-click and Alt-click, including "Abrir vínculo en otra pestaña".
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    handler();
  };

  const PARENT_MODULE_MAP: Record<string, string> = {
    ventas: 'SALES',
    compras: 'PURCHASES',
    inventario: 'INVENTORY',
    finanzas: 'FINANCIAL',
    rh: 'HR',
    'rrhh': 'HR',
    proyectos: 'PROJECTS',
    reportes: 'REPORTS',
    documentos: 'DOCUMENTS',
    actividades: 'ACTIVITIES',
    organizacion: 'ORGANIZATION',
    marketing: 'MARKETING',
    flota: 'FLEET',
    asana: 'ASANA',
    tickets: 'TICKETS',
    notificaciones: 'NOTIFICATIONS',
    contabilidad: 'ACCOUNTING',
    'financiamiento-pyme': 'FINANCING',
    'asesoria-legal': 'LEGAL',
    'centro-capacitacion': 'HR_TRAINING',
    'soporte-tecnico': 'SUPPORT_TECH',
    restaurante: 'RESTAURANT',
    hospedaje: 'HOTEL',
    'fuerza-comercial': 'FORCE_SALES',
    tracking: 'TRACKING',
    'intl-imports': 'IMPORT_INTL',
    configuracion: 'CONFIGURATION',
    auditoria: 'AUDIT_LOGS',
  };

  const hasSubmenuAccess = (parentId: Module | 'overview', subId: string) => {
    if (!user || parentId === 'overview') return false;
    if (parentId === 'ventas' && subId === 'vendedores'
      && (user.enabledModules || []).some((module) => isEnterpriseModuleInFamily(String(module), 'HR'))) return false;
    if (parentId === 'auditoria' && (user.isPlatformAdmin || user.auditWorkspaceEnabled)) return true;
    if (parentId === 'suscripciones' && user.isPlatformAdmin) {
      if (user.role === 'platform_quote_user') return subId === 'quotes';
      const role = String(user.role || '').toUpperCase();
      const isSuperAdmin = role === 'SUPER_ADMIN' || role === 'SUPERADMIN';
      return ['groups', 'legacy', 'requests', 'quotes'].includes(subId)
        || (isSuperAdmin && ['module-requests', 'support-agents'].includes(subId));
    }
    if (parentId === 'qa-console') return user.role === 'superadmin' && ['resumen', 'checks', 'hallazgos'].includes(subId);
    // These entries are filters inside one module, not independent permission
    // scopes. Their parent view owns authorization and the current role chooses
    // which filter family is reachable.
    if (parentId === 'centro-capacitacion') {
      if (subId === 'HR') return hasAccess('rh');
      const trainingModules = user.managerMode && Array.isArray(user.managerEnabledModules)
        ? user.managerEnabledModules
        : user.enabledModules || [];
      return (user.isPlatformAdmin || trainingModules.some((module) => String(module).toUpperCase() === 'HR_TRAINING'))
        && hasAccess('centro-capacitacion');
    }
    if (parentId === 'soporte-tecnico') {
      return canPerform('SUPPORT_TECH', 'view') && isSubmenuVisibleForCurrentRole(parentId, subId);
    }
    // Operación POS is the restaurant's main entry point. Keep it visible when
    // the order permission is available even if an older module-view policy
    // has not yet persisted this newly introduced view id.
    if (parentId === 'restaurante' && subId === 'operacion-pos') {
      return canPerform('RESTAURANT_ORDERS', 'view') || canPerform('RESTAURANT', 'view');
    }
    if (parentId === 'restaurante' && subId === 'configuracion') {
      return Boolean(user.isTenantAdmin || user.isPlatformAdmin || managerCanAdminBranch) && canPerform('RESTAURANT', 'view');
    }
    if (!user.isPlatformAdmin && !user.isTenantAdmin && !managerCanAdminBranch && !canAccessModuleView(user.moduleAccessPolicies, subId)) return false;
    const parentMod = PARENT_MODULE_MAP[parentId] || (parentId === 'inventario' ? 'INVENTORY' : null);
    const isForceSalesPlatformUser = parentId === 'fuerza-comercial'
      && (user.isPlatformAdmin || user.platformPermissions.includes('PLATFORM_FORCE_SALES') || user.platformPermissions.includes('PLATFORM_QUOTES'));
    
    // Check if parent or any of its submodules is active
    let isParentOrSubmoduleActive = false;
    const isAlwaysAvailableSystemMenu = parentId === 'configuracion' || parentId === 'suscripciones' || parentId === 'proyectos';
    const enabledSet = new Set((user.enabledModules || []).map((m) => String(m).toUpperCase()));
    if (parentMod && !isAlwaysAvailableSystemMenu) {
      const hasSalesCashScope = parentId === 'ventas' && [...enabledSet].some((module) =>
        ['RETAIL_POS', 'RETAIL_CASH_CONTROL', 'SALES_POS', 'CAJA'].includes(module),
      );
      const hasTrackingOrImportScope = (parentId === 'tracking' || parentId === 'intl-imports') && [...enabledSet].some((module) =>
        ['TRACKING', 'TRACKING_TRANSIT', 'IMPORT_INTL'].includes(module),
      );
      if (enabledSet.has(parentMod) || enabledSet.has(parentId.toUpperCase()) || hasSalesCashScope || hasTrackingOrImportScope) {
        isParentOrSubmoduleActive = true;
      } else {
        isParentOrSubmoduleActive = [...enabledSet].some((module) => isEnterpriseModuleInFamily(module, parentMod));
      }
    }
    
    if (parentMod && !isAlwaysAvailableSystemMenu && !isParentOrSubmoduleActive && !isForceSalesPlatformUser) return false;

    const requiredModules = SUBMENU_MODULE_REQUIREMENTS[`${parentId}:${subId}`] || SUBMENU_MODULE_REQUIREMENTS[subId];
    if (!requiredModules || requiredModules.length === 0) {
      return parentMod ? canPerform(parentMod, 'view') || isForceSalesPlatformUser : false;
    }

    const hasRequired = requiredModules.some(mod => enabledSet.has(mod.toUpperCase()));
    // La suscripción al módulo padre habilita todas sus vistas. La
    // suscripción granular (sin padre) solo habilita los submódulos
    // específicos contratados.
    const hasParentModule = Boolean(parentMod && (enabledSet.has(parentMod) || enabledSet.has(parentId.toUpperCase()) || parentId === 'proyectos'));
    const hasSubscription = isAlwaysAvailableSystemMenu || hasRequired || hasParentModule;
    if (!hasSubscription) return false;

    // La suscripción habilita el módulo, pero el rol también debe tener
    // permiso de lectura sobre la vista concreta.
    const permissionModules = SIDEBAR_SUBMENU_PERMISSION_MODULES[`${parentId}:${subId}`]
      || SIDEBAR_SUBMENU_PERMISSION_MODULES[subId]
      || requiredModules;
    const hasExplicitViewPermission = permissionModules.some((mod) =>
      user.permissions?.some((permission) => String(permission.module || '').toUpperCase() === mod.toUpperCase()),
    );
    return hasExplicitViewPermission
      ? permissionModules.some((mod) =>
        user.permissions?.some((permission) => String(permission.module || '').toUpperCase() === mod.toUpperCase())
          && canPerform(mod, 'view'),
      )
      : permissionModules.some(mod => canPerform(mod, 'view'))
        || (parentMod ? canPerform(parentMod, 'view') : false);
  };

  const isSubmenuVisibleForCurrentRole = (parentId: Module | 'overview', subId: string) => {
    if (parentId !== 'soporte-tecnico' || subId === 'ALL') return true;
    return user?.isPlatformAdmin
      ? SUPPORT_ADMIN_SUBMODULE_IDS.has(subId)
      : SUPPORT_CUSTOMER_SUBMODULE_IDS.has(subId);
  };

  const canShowSubmenuItem = (parentId: Module | 'overview', subItem: SubMenuItem) => {
    const tenantFeatureEnabled = parentId !== 'ventas' || (
      subItem.id === 'ventas-configuracion' ? hasSalesSettingsAccess(user, canPerform)
        : subItem.id === 'leads' ? leadsEnabled
        : subItem.id === 'prestamos' ? customerLoansEnabled
        : subItem.id === 'conciliacion-ventas' ? reconciliationsEnabled
          : true
    );
    const hrPaymentWorkflowEnabled = parentId !== 'rh'
      || subItem.id !== 'solicitudes-pago-interno'
      || usesInternalHrPaymentWorkflow;
    // Préstamos recibidos se muestra en un solo sitio: Finanzas, o Compras si no hay Finanzas.
    const loansPlacement = subItem.id !== 'prestamos-proveedores' || (() => {
      const inFinance = hasAccess('finanzas') && hasFinanceModule(user?.enabledModules)
        && hasSubmenuAccess('finanzas', subItem.id);
      return parentId === 'finanzas' ? inFinance : !inFinance;
    })();
    return tenantFeatureEnabled
      && loansPlacement
      && hrPaymentWorkflowEnabled
      && !subItem.hidden
      && !HIDDEN_DEFERRED_SALES_VIEW_IDS.has(subItem.id)
      && isSubmenuVisibleForCurrentRole(parentId, subItem.id)
      && hasSubmenuAccess(parentId, subItem.id);
  };

  const sectionHeaderIds = (() => {
    const headers = new Set<string>();
    let lastSection = '';
    for (const item of activeMenuArray) {
      if (item.id === 'overview') {
        if (!hasAccess('dashboard')) continue;
      } else if (!hasAccess(item.id as Module)) {
        continue;
      }
      const visibleSubmenu = item.submenu
        ? item.submenu.filter((subItem) => canShowSubmenuItem(item.id, subItem))
        : undefined;
      if (item.submenu && (!visibleSubmenu || visibleSubmenu.length === 0)) continue;
      if (item.section && item.section !== lastSection) headers.add(item.id);
      if (item.section) lastSection = item.section;
    }
    return headers;
  })();

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
            onClick={onClose}
          />
        )}
      </AnimatePresence>

      <aside
        className={cn(
          'fixed left-0 top-0 z-50 h-dvh max-h-[100dvh] min-h-0 w-[min(270px,calc(100vw-0.5rem))] overflow-hidden overscroll-none border-r border-sidebar-border bg-sidebar transition-all duration-300',
          isOpen ? 'translate-x-0' : '-translate-x-full',
          'lg:sticky lg:translate-x-0',
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-[270px]'
        )}
      >
        <div className="flex h-full min-h-0 flex-col overflow-hidden">
          {/* Logo */}
          <div className={cn("flex min-h-16 min-w-0 items-center justify-between border-b border-sidebar-border px-3 py-2 overflow-visible", sidebarCollapsed && "lg:justify-center lg:py-0")}>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <BrandLogo
                src={workspaceLogo}
                alt={`Logo de ${workspaceName}`}
                kind={workspaceKind}
                className="size-9 rounded-xl bg-sidebar-accent text-sidebar-accent-foreground ring-0 transition-all"
                imageClassName="rounded-xl"
              />
              {!sidebarCollapsed && (
                <div className="flex min-w-0 flex-1 flex-col items-start leading-tight">
                  <span className="max-w-full break-words text-sm font-black tracking-tight text-sidebar-foreground">
                    {workspaceName}
                  </span>
                  <span className="mt-0.5 max-w-full truncate text-[10px] uppercase tracking-widest text-sidebar-foreground">
                    {user?.isPlatformAdmin ? 'NovaHub Platform' : user?.managerMode ? 'Modo supervisor' : 'NovaHub ERP'}
                  </span>
                </div>
              )}
            </div>
            <button
              onClick={onClose}
              className="flex size-8 shrink-0 items-center justify-center text-sidebar-foreground transition-colors hover:bg-primary/10 hover:text-primary lg:hidden"
              aria-label="Cerrar menú"
            >
              <X className="size-5" />
            </button>
          </div>

          {/* Navigation */}
          <div data-sidebar-navigation className="min-h-0 flex-1 touch-pan-y overscroll-contain overflow-y-auto py-3 pb-[calc(1rem+env(safe-area-inset-bottom))] no-scrollbar">
            <TooltipProvider delayDuration={100}>
            <nav className="px-3 space-y-0.5">
              {activeMenuArray.map((item) => {
                if (item.id === 'overview') {
                  if (!hasAccess('dashboard')) return null;
                } else if (!hasAccess(item.id as Module)) {
                  return null;
                }
                const visibleSubmenu = item.submenu
                  ? item.submenu.filter((subItem) => canShowSubmenuItem(item.id, subItem))
                  : undefined;

                if (item.submenu && (!visibleSubmenu || visibleSubmenu.length === 0)) return null;

                const isActive = activeModule === item.id;
                const isExpanded = expandedMenus.has(item.id);
                const showSection = sectionHeaderIds.has(item.id);
                const itemClassName = cn(
                  'flex w-full items-center gap-3 px-3 py-2 text-[13px] transition-colors duration-150',
                  isActive
                    ? 'hover:bg-sidebar-primary hover:text-sidebar-primary-foreground'
                    : 'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                  isActive && !item.submenu
                    ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-sm font-semibold'
                    : isActive && item.submenu
                      ? 'bg-sidebar-primary text-sidebar-primary-foreground ring-1 ring-sidebar-primary/30 shadow-sm font-semibold'
                      : 'text-sidebar-foreground'
                );
                const itemHref = buildModuleHref(item.id as Module | 'overview');
                const itemClickHandler = () => handleMenuClick(item);

                return (
                  <React.Fragment key={item.id}>
                    {showSection && !sidebarCollapsed && (
                      <div className="px-3 pt-6 pb-2 flex">
                        <span className="text-[11px] font-bold uppercase tracking-widest text-sidebar-foreground border-b border-sidebar-border/50 pb-1 w-full">
                          {item.section}
                        </span>
                      </div>
                    )}
                    {showSection && sidebarCollapsed && <div className="pt-4" />}
                    <div>
                      {sidebarCollapsed ? (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            {item.submenu ? (
                              <button onClick={itemClickHandler} className={itemClassName} aria-label={item.label}>
                                <span className="flex items-center justify-center shrink-0">{item.icon}</span>
                              </button>
                            ) : (
                              <a
                                href={itemHref}
                                onClick={(event) => handleNavigationLinkClick(event, itemClickHandler)}
                                className={itemClassName}
                                aria-label={item.label}
                                aria-current={isActive ? 'page' : undefined}
                              >
                                <span className="flex items-center justify-center shrink-0">{item.icon}</span>
                              </a>
                            )}
                          </TooltipTrigger>
                          <TooltipContent side="right" sideOffset={10} className="font-bold text-xs bg-sidebar-accent text-sidebar-accent-foreground border-sidebar-border shadow-lg">
                            {user?.role === 'partner' && item.id === 'clientes' ? 'Mis Clientes' : item.label}
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        item.submenu ? (
                          <button onClick={itemClickHandler} className={itemClassName} aria-expanded={isExpanded}>
                            <span className="flex items-center justify-center shrink-0">{item.icon}</span>
                            <span className="flex-1 text-left truncate">
                              {user?.role === 'partner' && item.id === 'clientes' ? 'Mis Clientes' : item.label}
                            </span>
                            {visibleSubmenu && visibleSubmenu.length > 0 && (
                              <motion.span
                                animate={{ rotate: isExpanded ? 180 : 0 }}
                                transition={{ duration: 0.2 }}
                                className="shrink-0"
                              >
                                <ChevronDown className="size-4 opacity-50" />
                              </motion.span>
                            )}
                          </button>
                        ) : (
                          <a
                            href={itemHref}
                            onClick={(event) => handleNavigationLinkClick(event, itemClickHandler)}
                            className={itemClassName}
                            aria-current={isActive ? 'page' : undefined}
                          >
                            <span className="flex items-center justify-center shrink-0">{item.icon}</span>
                            <span className="flex-1 text-left truncate">
                              {user?.role === 'partner' && item.id === 'clientes' ? 'Mis Clientes' : item.label}
                            </span>
                          </a>
                        )
                      )}

                      <AnimatePresence>
                        {visibleSubmenu && visibleSubmenu.length > 0 && isExpanded && !sidebarCollapsed && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2, ease: 'easeInOut' }}
                            className="overflow-hidden"
                          >
                            <div className="ml-5 mt-0.5 space-y-0.5 border-l border-sidebar-border/40 pl-3 py-1">
                              {visibleSubmenu.map((subItem) => (
                                <a
                                  key={subItem.id}
                                  href={buildModuleHref(item.id as Module, subItem.id)}
                                  onClick={(event) => handleNavigationLinkClick(
                                    event,
                                    () => handleSubmenuClick(item.id as Module, subItem.id),
                                  )}
                                  className={cn(
                                    'flex w-full items-center gap-2 px-2.5 py-1.5 text-[13px] transition-colors duration-150',
                                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                                    activeModule === item.id && activeSubModule === subItem.id
                                      ? 'bg-sidebar-primary text-sidebar-primary-foreground font-medium shadow-sm hover:bg-sidebar-primary hover:text-sidebar-primary-foreground'
                                      : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                                  )}
                                  aria-current={activeModule === item.id && activeSubModule === subItem.id ? 'page' : undefined}
                                >
                                  {subItem.icon}
                                  <span className="flex-1 text-left truncate">{subItem.label}</span>
                                </a>
                              ))}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </React.Fragment>
                );
              })}
            </nav>
            </TooltipProvider>
          </div>

          {/* User Info Footer */}
          <div className="shrink-0 border-t border-sidebar-border p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <div className={cn("flex items-center gap-3 rounded-xl bg-sidebar-accent text-sidebar-accent-foreground border border-sidebar-border/50", sidebarCollapsed ? "p-1.5 justify-center" : "px-3 py-3")}>
              <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-sm">
                {user?.name.charAt(0)}
              </div>
              {!sidebarCollapsed && (
                <div className="flex-1 overflow-hidden">
                  <p className="truncate text-sm font-medium text-sidebar-accent-foreground">
                    {user?.name}
                  </p>
                  <div className="flex">
                    <p className="truncate text-[11px] text-sidebar-accent-foreground capitalize odoo-highlight">
                      {user?.customRoleName || {
                        superadmin: 'Super Administrador',
                        partner: 'Partner',
                        admin: 'Administrador',
                        manager: 'Gerente',
                        employee: 'Empleado',
                        viewer: 'Solo Lectura',
                        user: 'Usuario',
                        platform_quote_user: 'Acceso especial',
                      }[user?.role?.toLowerCase() || ''] || user?.role}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
