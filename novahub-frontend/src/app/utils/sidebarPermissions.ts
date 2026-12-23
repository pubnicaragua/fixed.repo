/**
 * Catálogo de permisos que representan vistas navegables del sidebar.
 *
 * Cada entrada navegable del sidebar tiene un identificador propio. Las
 * acciones de cada vista se definen en permissions.ts, pero la visibilidad
 * siempre parte de este registro único.
 */
export interface SidebarPermissionDefinition {
  id: string;
  label: string;
  parent: string;
  /** Los permisos internos de una vista no representan módulos facturables. */
  subscription?: boolean;
}

/** Orden de los módulos padres tal como aparecen en el sidebar del tenant. */
export const SIDEBAR_PERMISSION_PARENT_ORDER = [
  'DASHBOARD',
  'SALES',
  'PURCHASES',
  'RESTAURANT',
  'HOTEL',
  'FORCE_SALES',
  'TRACKING',
  'IMPORT_INTL',
  'INVENTORY',
  'FINANCIAL',
  'ACCOUNTING',
  'REPORTS',
  'HR',
  'ACTIVITIES',
  'ORGANIZATION',
  'MARKETING',
  'FLEET',
  'ASANA',
  'PROJECTS',
  'TICKETS',
  'HR_TRAINING',
  'SUPPORT_TECH',
  'LEGAL',
  'FINANCING',
  'NOVACHAT',
  'DOCUMENTS',
  'NOTIFICATIONS',
  'MY_COMPANY',
  'CONFIGURATION',
] as const;

export const SIDEBAR_PERMISSION_SUBMODULES: SidebarPermissionDefinition[] = [
  // Ventas
  { id: 'SALES_CLIENTS', label: 'Clientes', parent: 'SALES' },
  { id: 'SALES_QUOTES', label: 'Cotizaciones', parent: 'SALES' },
  { id: 'SALES_LEADS', label: 'Leads y red', parent: 'SALES' },
  { id: 'SALES_ORDERS', label: 'Órdenes de venta', parent: 'SALES' },
  { id: 'SALES_INVOICES', label: 'Facturas', parent: 'SALES' },
  { id: 'SALES_RECURRING', label: 'Facturas recurrentes', parent: 'SALES' },
  { id: 'SALES_PAYMENTS', label: 'Pagos recibidos', parent: 'SALES' },
  { id: 'SALES_COMMISSIONS', label: 'Vendedores', parent: 'SALES' },
  { id: 'SALES_RETURNS', label: 'Notas de crédito', parent: 'SALES' },
  { id: 'SALES_CREDIT_NOTES', label: 'Créditos', parent: 'SALES' },
  { id: 'SALES_CUSTOMER_LOANS', label: 'Préstamos', parent: 'SALES', subscription: false },
  { id: 'SALES_PRICE_LISTS', label: 'Listas de precios', parent: 'SALES' },
  // Vista administrativa de la empresa: se concede por rol, no es un módulo facturable.
  { id: 'SALES_SETTINGS', label: 'Configuración de ventas', parent: 'SALES', subscription: false },
  { id: 'RETAIL_POS', label: 'Facturación por caja', parent: 'SALES' },
  { id: 'RETAIL_CASH_CONTROL', label: 'Control de Caja', parent: 'SALES' },

  // Restaurante POS
  { id: 'RESTAURANT_SALON', label: 'Salón y mesas', parent: 'RESTAURANT' },
  { id: 'RESTAURANT_ORDERS', label: 'Comandas', parent: 'RESTAURANT' },
  { id: 'RESTAURANT_KITCHEN', label: 'Cocina', parent: 'RESTAURANT' },
  { id: 'RESTAURANT_MENU', label: 'Carta', parent: 'RESTAURANT' },
  { id: 'RESTAURANT_REPORTS', label: 'Reportes restaurante', parent: 'RESTAURANT' },

  // Hotel
  { id: 'HOTEL_ROOMS', label: 'Habitaciones', parent: 'HOTEL' },
  { id: 'HOTEL_RESERVATIONS', label: 'Reservas y estadías', parent: 'HOTEL' },

  // Fuerza Comercial
  { id: 'FORCE_SALES_MAP', label: 'Mapa comercial', parent: 'FORCE_SALES' },
  { id: 'FORCE_SALES_KANBAN', label: 'Kanban comercial', parent: 'FORCE_SALES' },
  { id: 'FORCE_SALES_HISTORY', label: 'Historial de visitas', parent: 'FORCE_SALES' },
  { id: 'FORCE_SALES_REPORTS', label: 'Reportes de gestores', parent: 'FORCE_SALES' },
  // Modos del mapa: se activan por empresa en Suscripciones y se permiten por rol.
  { id: 'FORCE_SALES_VISITS', label: 'Mapa: Visitas y zonas', parent: 'FORCE_SALES' },
  { id: 'FORCE_SALES_PROSPECTING', label: 'Mapa: Prospección', parent: 'FORCE_SALES' },
  { id: 'FORCE_SALES_DELIVERY', label: 'Mapa: Entregas', parent: 'FORCE_SALES' },

  // Compras
  { id: 'PURCHASES_REQUESTS', label: 'Solicitudes', parent: 'PURCHASES' },
  { id: 'PURCHASES_PROVIDERS', label: 'Proveedores', parent: 'PURCHASES' },
  { id: 'PURCHASES_EXPENSES', label: 'Gastos', parent: 'PURCHASES' },
  { id: 'PURCHASES_EXPENSES_REC', label: 'Gastos recurrentes', parent: 'PURCHASES' },
  { id: 'PURCHASES_ORDERS', label: 'Órdenes de compra', parent: 'PURCHASES' },
  { id: 'PURCHASES_RECEIPTS', label: 'Recepciones de compra', parent: 'PURCHASES' },
  { id: 'PURCHASES_INVOICES_REC', label: 'Compras recurrentes', parent: 'PURCHASES' },
  { id: 'PURCHASES_PAYMENTS', label: 'Pagos realizados', parent: 'PURCHASES' },
  { id: 'PURCHASES_RETURNS', label: 'Créditos del proveedor', parent: 'PURCHASES' },
  { id: 'FINANCIAL_SUPPLIER_LOANS', label: 'Préstamos recibidos', parent: 'PURCHASES' },

  // Tracking
  { id: 'TRACKING_TRANSIT', label: 'En tránsito', parent: 'TRACKING' },
  { id: 'TRACKING_RECEPTION', label: 'Recepción de paquetes', parent: 'TRACKING' },
  { id: 'TRACKING_BATCHES', label: 'Recepción en lote', parent: 'TRACKING' },
  { id: 'TRACKING_PACKAGES', label: 'Paquetes recibidos', parent: 'TRACKING' },
  { id: 'TRACKING_RECONCILIATION', label: 'Conciliación de compras', parent: 'TRACKING' },
  { id: 'TRACKING_BILLING', label: 'Disponibles para facturar', parent: 'TRACKING' },
  { id: 'TRACKING_CONFIG', label: 'Configuración de tracking', parent: 'TRACKING' },

  // Importaciones Internacionales
  { id: 'IMPORT_INTL_ORIGIN', label: 'Bodega Origen', parent: 'IMPORT_INTL' },
  { id: 'IMPORT_INTL_CONTAINERS', label: 'Contenedores', parent: 'IMPORT_INTL' },
  { id: 'IMPORT_INTL_CUSTOMS', label: 'Aduana / Prorrateo', parent: 'IMPORT_INTL' },
  { id: 'IMPORT_INTL_CONFIG', label: 'Configuración importaciones', parent: 'IMPORT_INTL' },

  // Inventario
  // Productos, Servicios, Ajustes, Auditorías y Pérdidas son vistas del
  // mismo catálogo/control de inventario y usan sus permisos existentes.
  { id: 'INVENTORY_PRODUCTS', label: 'Productos', parent: 'INVENTORY' },
  { id: 'INVENTORY_SERVICES', label: 'Servicios', parent: 'INVENTORY' },
  { id: 'INVENTORY_ATTRIBUTES', label: 'Atributos y categorías', parent: 'INVENTORY' },
  { id: 'INVENTORY_WAREHOUSES', label: 'Almacenes', parent: 'INVENTORY' },
  { id: 'INVENTORY_TRANSFERS', label: 'Transferencias', parent: 'INVENTORY' },
  { id: 'INVENTORY_ADJUSTMENTS', label: 'Ajustes y órdenes de consumo', parent: 'INVENTORY' },
  { id: 'INVENTORY_AUDITS', label: 'Auditorías', parent: 'INVENTORY' },
  { id: 'INVENTORY_LOSSES', label: 'Pérdidas', parent: 'INVENTORY' },
  { id: 'INVENTORY_MOVEMENTS', label: 'Movimientos', parent: 'INVENTORY' },
  { id: 'INVENTORY_ASSETS', label: 'Mobiliario y equipos', parent: 'INVENTORY' },
  { id: 'INVENTORY_CONFIG', label: 'Configuración de inventario', parent: 'INVENTORY' },

  // Finanzas
  { id: 'FINANCIAL_DASHBOARD', label: 'Resumen Financiero', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_BANK', label: 'Caja y Bancos', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_RECEIVABLES', label: 'Cuentas por Cobrar', parent: 'FINANCIAL', subscription: false },
  { id: 'FINANCIAL_PAYABLES', label: 'Cuentas por Pagar', parent: 'FINANCIAL', subscription: false },
  { id: 'FINANCIAL_SUPPLIER_LOANS', label: 'Préstamos de proveedores', parent: 'FINANCIAL', subscription: false },
  { id: 'FINANCIAL_INCOMES', label: 'Ingresos', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_EXPENSES', label: 'Gastos', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_EXPENSES_REC', label: 'Movimientos recurrentes', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_INCOMES_REC', label: 'Ingresos recurrentes', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_JOURNAL', label: 'Diario financiero', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_LEDGER', label: 'Libro mayor financiero', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_CALENDAR', label: 'Calendario Financiero', parent: 'FINANCIAL', subscription: false },
  { id: 'FINANCIAL_ANALYSIS', label: 'Análisis de ingresos y gastos', parent: 'FINANCIAL', subscription: false },
  { id: 'FINANCIAL_BALANCE', label: 'Balance General', parent: 'FINANCIAL' },
  { id: 'FINANCIAL_LOSSES', label: 'Pérdidas', parent: 'FINANCIAL', subscription: false },

  // Recursos Humanos
  { id: 'HR_DASHBOARD', label: 'Dashboard', parent: 'HR' },
  { id: 'HR_EMPLOYEES', label: 'Empleados', parent: 'HR' },
  { id: 'HR_DEPARTMENTS', label: 'Departamentos', parent: 'HR' },
  { id: 'HR_PAYROLL', label: 'Nóminas', parent: 'HR' },
  { id: 'HR_COMMISSIONS', label: 'Comisiones', parent: 'HR' },
  { id: 'HR_COMMISSIONS_CONFIG', label: 'Configuración de comisiones', parent: 'HR' },
  { id: 'HR_ATTENDANCE', label: 'Asistencia', parent: 'HR' },
  { id: 'HR_LEAVES', label: 'Vacaciones', parent: 'HR' },
  { id: 'HR_PERFORMANCE', label: 'Desempeño', parent: 'HR' },
  { id: 'HR_TRAINING', label: 'Capacitación', parent: 'HR' },
  { id: 'HR_BENEFITS', label: 'Beneficios', parent: 'HR' },
  { id: 'HR_PAYROLL_CONFIG', label: 'Configuración de nómina', parent: 'HR' },

  // Actividades
  { id: 'ACTIVITIES_TASKS', label: 'Tareas', parent: 'ACTIVITIES' },
  { id: 'ACTIVITIES_EVENTS', label: 'Eventos', parent: 'ACTIVITIES' },
  { id: 'ACTIVITIES_REMINDERS', label: 'Recordatorios', parent: 'ACTIVITIES' },
  { id: 'ACTIVITIES_LOGS', label: 'Bitácora', parent: 'ACTIVITIES' },
  { id: 'ACTIVITIES_CALENDAR', label: 'Calendario', parent: 'ACTIVITIES' },
  { id: 'ACTIVITIES_MEETINGS', label: 'Reuniones', parent: 'ACTIVITIES' },

  // Organización
  { id: 'ORGANIZATION_CALENDAR', label: 'Mi agenda', parent: 'ORGANIZATION' },
  { id: 'ORGANIZATION_SHARED', label: 'Compartido', parent: 'ORGANIZATION' },
  { id: 'ORGANIZATION_SETTINGS', label: 'Configuración', parent: 'ORGANIZATION' },
  { id: 'ORGANIZATION_TEAM', label: 'Equipo', parent: 'ORGANIZATION' },

  // Marketing
  { id: 'MARKETING_OVERVIEW', label: 'Resumen', parent: 'MARKETING' },
  { id: 'MARKETING_CLIENTS', label: 'Clientes y briefs', parent: 'MARKETING' },
  { id: 'MARKETING_CAMPAIGNS', label: 'Campañas', parent: 'MARKETING' },
  { id: 'MARKETING_CONTENT', label: 'Contenidos', parent: 'MARKETING' },
  { id: 'MARKETING_APPROVALS', label: 'Aprobaciones', parent: 'MARKETING' },
  { id: 'MARKETING_ASSETS', label: 'Biblioteca de activos', parent: 'MARKETING' },
  { id: 'MARKETING_ANALYTICS', label: 'Analítica', parent: 'MARKETING' },
  { id: 'MARKETING_SETTINGS', label: 'Configuración', parent: 'MARKETING' },

  // Flota y fletes
  { id: 'FLEET_VEHICLES', label: 'Vehículos', parent: 'FLEET' },
  { id: 'FLEET_RATES', label: 'Tarifas y rutas', parent: 'FLEET' },
  { id: 'FLEET_SETTINGS', label: 'Parámetros y costos', parent: 'FLEET' },
  { id: 'FLEET_REMISSION', label: 'Datos de remisión (órdenes de venta)', parent: 'FLEET' },
  { id: 'FLEET_COSTS', label: 'Costo interno del viaje', parent: 'FLEET' },
  { id: 'FLEET_REPORTS', label: 'Rentabilidad de flota', parent: 'FLEET' },

  // Asana
  { id: 'ASANA_TASKS', label: 'Tareas de Asana', parent: 'ASANA' },

  // Proyectos
  { id: 'PROJECTS_LIST', label: 'Portafolio', parent: 'PROJECTS' },
  { id: 'PROJECTS_TASKS', label: 'Planificación y tareas', parent: 'PROJECTS' },
  { id: 'PROJECTS_MILESTONES', label: 'Hitos y Avances', parent: 'PROJECTS' },
  { id: 'PROJECTS_QUOTATIONS', label: 'Cotizaciones Materiales', parent: 'PROJECTS' },
  { id: 'PROJECTS_EXPENSES', label: 'Costos y presupuesto', parent: 'PROJECTS' },
  { id: 'PROJECTS_COSTEO6D', label: 'Costeo 6D', parent: 'PROJECTS' },
  { id: 'PROJECTS_EVM', label: 'Control EVM', parent: 'PROJECTS' },
  { id: 'PROJECTS_MEMORIAS', label: 'Memorias de Cálculo', parent: 'PROJECTS' },
  { id: 'PROJECTS_EXPORT', label: 'Cotización Ejecutiva', parent: 'PROJECTS' },
  { id: 'PROJECTS_PARAMETROS', label: 'Parámetros del Proyecto', parent: 'PROJECTS' },
  { id: 'PROJECTS_DOCUMENTS', label: 'Documentos', parent: 'PROJECTS' },
  { id: 'PROJECTS_TIME', label: 'Tiempo y cronograma', parent: 'PROJECTS' },
  { id: 'PROJECTS_PROGRESS', label: 'Avance y evidencias', parent: 'PROJECTS' },

  // Documentos
  { id: 'DOCUMENTS_FILES', label: 'Archivos', parent: 'DOCUMENTS' },
  { id: 'DOCUMENTS_CONTRACTS', label: 'Contratos', parent: 'DOCUMENTS' },
  { id: 'DOCUMENTS_INVOICES', label: 'Facturas Legales', parent: 'DOCUMENTS' },
  { id: 'DOCUMENTS_REPORTS', label: 'Reportes', parent: 'DOCUMENTS' },
  { id: 'DOCUMENTS_FOLDERS', label: 'Carpetas', parent: 'DOCUMENTS' },
  { id: 'DOCUMENTS_STORAGE_PLANS', label: 'Planes de almacenamiento', parent: 'DOCUMENTS' },

  // Notificaciones
  { id: 'NOTIFICATIONS_ALERTS', label: 'Alertas', parent: 'NOTIFICATIONS' },
  { id: 'NOTIFICATIONS_MESSAGES', label: 'Mensajes', parent: 'NOTIFICATIONS' },
  { id: 'NOTIFICATIONS_PUSH', label: 'Push', parent: 'NOTIFICATIONS' },

  // Tickets y soporte
  { id: 'TICKETS_LIST', label: 'Tickets', parent: 'TICKETS' },
  { id: 'TICKETS_KNOWLEDGE_BASE', label: 'Base de Conocimiento', parent: 'TICKETS' },
  { id: 'TICKETS_AGENTS', label: 'Agentes', parent: 'TICKETS' },

  // Asesoría legal
  { id: 'LEGAL_CASES', label: 'Casos', parent: 'LEGAL' },
  { id: 'LEGAL_REMINDERS', label: 'Recordatorios', parent: 'LEGAL' },

  // Reportes
  { id: 'REPORTS_SALES', label: 'Ventas', parent: 'REPORTS' },
  { id: 'REPORTS_PURCHASES', label: 'Compras', parent: 'REPORTS' },
  { id: 'REPORTS_FINANCIAL', label: 'Financiero', parent: 'REPORTS' },
  { id: 'REPORTS_INVENTORY', label: 'Inventario', parent: 'REPORTS' },
  { id: 'REPORTS_CLIENTS', label: 'Clientes', parent: 'REPORTS' },
  { id: 'REPORTS_PROVIDERS', label: 'Proveedores', parent: 'REPORTS' },
  { id: 'REPORTS_HR', label: 'Recursos Humanos', parent: 'REPORTS' },

  // Financiamiento PyME
  { id: 'FINANCING_APPLICATIONS', label: 'Solicitudes', parent: 'FINANCING' },
  { id: 'FINANCING_CALCULATOR', label: 'Calculadora', parent: 'FINANCING' },

  // Contabilidad: únicamente las entradas presentes en el sidebar.
  { id: 'ACCOUNTING_CHART', label: 'Plan de Cuentas', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_JOURNAL', label: 'Libro Diario', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_RECEIVABLES', label: 'Cuentas por Cobrar', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_PAYABLES', label: 'Cuentas por Pagar', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_LEDGER', label: 'Libro Mayor', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_TRIAL_BALANCE', label: 'Balance de comprobación', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_PROFIT_LOSS', label: 'Estado de Resultados', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_BALANCE_SHEET', label: 'Balance General', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_CASH_FLOW', label: 'Flujo de Efectivo', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_EXCHANGE_DIFFERENCES', label: 'Diferencias Cambiarias', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_EQUITY', label: 'Cambios Patrimonio', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_ASSETS', label: 'Activos Fijos', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_RECONCILIATION', label: 'Conciliación bancaria', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_PERIODS', label: 'Períodos contables', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_FISCAL', label: 'Reportes Fiscales', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_INVOICE_AUDIT', label: 'Auditoría de Facturas', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_BUDGET', label: 'Presupuestos', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_EXPENSE_CATEGORIES', label: 'Categorías Gastos', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_HR_PAYMENT_REQUESTS', label: 'Solicitudes de pago RR. HH.', parent: 'ACCOUNTING' },
  { id: 'ACCOUNTING_CONFIG', label: 'Configuración', parent: 'ACCOUNTING' },
];

/** Requisitos de suscripción para cada subentrada real del sidebar. */
export const SIDEBAR_SUBMENU_MODULE_REQUIREMENTS: Record<string, string[]> = {
  'suscripciones:mi-sucursal': ['CONFIG_COMPANY'],
  'suscripciones:plan-sucursal': ['SUBSCRIPTIONS'],
  'suscripciones:usuarios': ['CONFIG_USERS'],
  'suscripciones:roles': ['CONFIG_ROLES'],
  'suscripciones:departamentos': ['CONFIG_DEPARTMENTS'],
  'suscripciones:dominio': ['CONFIG_DOMAINS'],
  'configuracion:branding': ['CONFIG_BRANDING'],
  'configuracion:documentos-pdf': ['CONFIG_PDF'],
  'configuracion:seguridad': ['CONFIG_SECURITY'],
  'configuracion:auditoria': ['AUDIT_LOGS'],
  'configuracion:currency': ['CONFIG_CURRENCY'],
  'configuracion:nova-pulse': ['CONFIG_NOVA_PULSE'],
  'configuracion:poket': ['CONFIG_COMPANY'],
  'configuracion:proyectos': ['PROJECTS', 'CONFIG_COMPANY'],
  'contabilidad:cuentas-cobrar': ['ACCOUNTING_RECEIVABLES'],
  'contabilidad:cuentas-pagar': ['ACCOUNTING_PAYABLES'],
  clientes: ['SALES_CLIENTS'],
  estimaciones: ['SALES_QUOTES'],
  leads: ['SALES_LEADS'],
  'ordenes-venta': ['SALES_ORDERS'],
  facturas: ['SALES_INVOICES'],
  'facturas-recurrentes': ['SALES_RECURRING'],
  'pagos-recibidos': ['SALES_PAYMENTS'],
  'conciliacion-ventas': ['SALES_PAYMENTS'],
  vendedores: ['SALES_COMMISSIONS'],
  'devoluciones-venta': ['SALES_RETURNS'],
  'notas-credito': ['SALES_CREDIT_NOTES'],
  prestamos: ['SALES_CUSTOMER_LOANS'],
  'fuerza-comercial': ['FORCE_SALES'],
  'fuerza-comercial-kanban': ['FORCE_SALES'],
  'fuerza-comercial-historial': ['FORCE_SALES'],
  'fuerza-comercial-reportes': ['FORCE_SALES'],
  'facturacion-caja': ['SALES', 'RETAIL_POS', 'SALES_POS', 'CAJA'],
  'control-caja': ['SALES', 'RETAIL_CASH_CONTROL', 'RETAIL_POS', 'SALES_POS', 'CAJA'],
  'listas-precios': ['SALES_PRICE_LISTS'],
  'ventas-configuracion': ['SALES_INVOICES'],

  solicitudes: ['PURCHASES_REQUESTS', 'PURCHASES'],
  proveedores: ['PURCHASES_PROVIDERS'],
  gastos: ['PURCHASES_EXPENSES'],
  'gastos-recurrentes': ['PURCHASES_EXPENSES_REC'],
  'ordenes-compra': ['PURCHASES_ORDERS'],
  'recepciones-compra': ['PURCHASES_RECEIPTS'],
  'facturas-proveedor-rec': ['PURCHASES_INVOICES_REC'],
  'pagos-realizados': ['PURCHASES_PAYMENTS'],
  'creditos-proveedor': ['PURCHASES_RETURNS'],

  'operacion-pos': ['RESTAURANT_ORDERS'],
  salon: ['RESTAURANT_SALON'],
  comandas: ['RESTAURANT_ORDERS'],
  cocina: ['RESTAURANT_KITCHEN'],
  'entrega-retiro': ['RESTAURANT_ORDERS'],
  carta: ['RESTAURANT_MENU'],
  'reportes-restaurante': ['RESTAURANT_REPORTS'],
  'restaurante:configuracion': ['RESTAURANT'],
  habitaciones: ['HOTEL_ROOMS'],
  reservas: ['HOTEL_RESERVATIONS'],
  'calendario-hospedaje': ['HOTEL_RESERVATIONS'],

  tracking: ['TRACKING_TRANSIT'],
  'tracking-recepcion': ['TRACKING_RECEPTION'],
  'tracking-lotes': ['TRACKING_BATCHES'],
  'tracking-paquetes': ['TRACKING_PACKAGES'],
  'tracking-conciliacion': ['TRACKING_RECONCILIATION'],
  'tracking-facturacion': ['TRACKING_BILLING'],
  'tracking-configuracion': ['TRACKING_CONFIG'],

  'intl-imports': ['IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  'bodega-origen': ['IMPORT_INTL_ORIGIN', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  contenedores: ['IMPORT_INTL_CONTAINERS', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  'aduana-prorrateo': ['IMPORT_INTL_CUSTOMS', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  'intl-configuracion': ['IMPORT_INTL_CONFIG', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],

  'dashboard-hr': ['HR_DASHBOARD'],
  empleados: ['HR_EMPLOYEES'],
  departamentos: ['HR_DEPARTMENTS'],
  nominas: ['HR_PAYROLL'],
  comisiones: ['HR_COMMISSIONS', 'HR_PAYROLL'],
  asistencia: ['HR_ATTENDANCE'],
  ausencias: ['HR_LEAVES'],
  evaluaciones: ['HR_PERFORMANCE'],
  seguimiento: ['HR_PERFORMANCE'],
  'metas-bonos': ['HR_PERFORMANCE'],
  capacitaciones: ['HR_TRAINING'],
  beneficios: ['HR_BENEFITS'],
  'config-nomina': ['HR_PAYROLL_CONFIG'],
  'solicitudes-pago-interno': ['HR_PAYROLL', 'HR_TRAINING', 'HR_BENEFITS'],

  'resumen-financiero': ['FINANCIAL_DASHBOARD'],
  'caja-bancos': ['FINANCIAL_BANK', 'FINANCIAL_ACCOUNTS'],
  'cuentas-cobrar': ['FINANCIAL_RECEIVABLES', 'FINANCIAL_INCOMES'],
  'cuentas-pagar': ['FINANCIAL_PAYABLES', 'FINANCIAL_EXPENSES'],
  'prestamos-proveedores': ['FINANCIAL_SUPPLIER_LOANS', 'PURCHASES'],
  'compras-configuracion': ['PURCHASES'],
  ingresos: ['FINANCIAL_INCOMES'],
  egresos: ['FINANCIAL_EXPENSES'],
  'movimientos-recurrentes': ['FINANCIAL_EXPENSES_REC'],
  'calendario-financiero': ['FINANCIAL_CALENDAR', 'FINANCIAL_DASHBOARD'],
  'analisis-ingresos-gastos': ['FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE'],
  'balance-general': ['FINANCIAL_BALANCE'],
  'finanzas:perdidas': ['FINANCIAL_LOSSES', 'FINANCIAL_EXPENSES'],
  'ingresos-recurrentes': ['FINANCIAL_INCOMES_REC'],
  'diario-financiero': ['FINANCIAL_JOURNAL'],
  'libro-mayor-financiero': ['FINANCIAL_LEDGER'],

  'mi-sucursal': ['CONFIG_COMPANY'],
  'plan-sucursal': ['SUBSCRIPTIONS'],
  usuarios: ['CONFIG_USERS'],
  roles: ['CONFIG_ROLES'],
  dominio: ['CONFIG_DOMAINS'],

  productos: ['INVENTORY_PRODUCTS'],
  'marcas-clientes': ['INVENTORY_PRODUCTS'],
  servicios: ['INVENTORY_SERVICES'],
  atributos: ['INVENTORY_ATTRIBUTES'],
  almacenes: ['INVENTORY_WAREHOUSES'],
  transferencias: ['INVENTORY_TRANSFERS'],
  ajustes: ['INVENTORY_ADJUSTMENTS'],
  auditorias: ['INVENTORY_AUDITS'],
  'inventario:ordenes-consumo': ['INVENTORY_ADJUSTMENTS'],
  'inventario:perdidas': ['INVENTORY_LOSSES'],
  'mobiliario-equipos': ['INVENTORY_ASSETS'],
  // La reposición se apoya en el permiso de Productos (misma lectura de existencias y costos).
  reposicion: ['INVENTORY_PRODUCTS'],
  movimientos: ['INVENTORY_MOVEMENTS'],
  'inventario:configuracion': ['INVENTORY_CONFIG'],

  alertas: ['NOTIFICATIONS_ALERTS'],
  mensajes: ['NOTIFICATIONS_MESSAGES'],
  push: ['NOTIFICATIONS_PUSH'],

  archivos: ['DOCUMENTS_FILES'],
  contratos: ['DOCUMENTS_CONTRACTS'],
  'doc-facturas': ['DOCUMENTS_INVOICES'],
  'doc-reportes': ['DOCUMENTS_REPORTS'],
  'nova-cloud-planes': ['DOCUMENTS_STORAGE_PLANS'],
  carpetas: ['DOCUMENTS_FOLDERS'],

  tareas: ['ACTIVITIES_TASKS'],
  reportes: ['ACTIVITIES_TASKS'],
  eventos: ['ACTIVITIES_EVENTS'],
  recordatorios: ['ACTIVITIES_REMINDERS'],
  bitacora: ['ACTIVITIES_LOGS'],
  calendario: ['ACTIVITIES_CALENDAR'],
  reuniones: ['ACTIVITIES_MEETINGS'],

  'organizacion:mi-agenda': ['ORGANIZATION_CALENDAR'],
  'organizacion:mi-dia': ['ORGANIZATION_CALENDAR'],
  'organizacion:estrategias': ['ORGANIZATION_SHARED'],
  'organizacion:compartido': ['ORGANIZATION_SHARED'],
  'organizacion:configuracion': ['ORGANIZATION_SETTINGS'],
  'organizacion:equipo': ['ORGANIZATION_TEAM'],
  'marketing:resumen': ['MARKETING_OVERVIEW'],
  'marketing:clientes': ['MARKETING_CLIENTS'],
  'marketing:campanas': ['MARKETING_CAMPAIGNS'],
  'marketing:contenidos': ['MARKETING_CONTENT'],
  'marketing:aprobaciones': ['MARKETING_APPROVALS'],
  'marketing:activos': ['MARKETING_ASSETS'],
  'marketing:analitica': ['MARKETING_ANALYTICS'],
  'marketing:configuracion': ['MARKETING_SETTINGS'],
  'flota:vehiculos': ['FLEET_VEHICLES'],
  'flota:tarifas': ['FLEET_RATES'],
  'flota:parametros': ['FLEET_SETTINGS'],
  'flota:rentabilidad': ['FLEET_REPORTS'],

  asana: ['ASANA'],

  proyectos: ['PROJECTS_LIST', 'PROJECTS'],
  'proyectos-resumen': ['PROJECTS_LIST', 'PROJECTS'],
  'proyectos-cotizaciones': ['PROJECTS_QUOTATIONS', 'PROJECTS'],
  'proyectos-evm': ['PROJECTS', 'PROJECTS'],
  'proyectos-planificacion': ['PROJECTS_TASKS', 'PROJECTS'],
  'proyectos-costos': ['PROJECTS_EXPENSES', 'PROJECTS'],
  'proyectos-costeo6d': ['PROJECTS_COSTEO6D', 'PROJECTS'],
  'proyectos-actividades': ['PROJECTS_LIST', 'PROJECTS'],
  'proyectos-memorias': ['PROJECTS_MEMORIAS', 'PROJECTS'],
  'proyectos-exportar': ['PROJECTS_EXPORT', 'PROJECTS'],
  'proyectos-parametros': ['PROJECTS_PARAMETROS', 'PROJECTS'],
  // Legacy aliases fallback
  'proyectos-tareas': ['PROJECTS_TASKS', 'PROJECTS'],
  'proyectos-hitos': ['PROJECTS_MILESTONES', 'PROJECTS'],
  'proyectos-documentos': ['PROJECTS_DOCUMENTS', 'PROJECTS'],
  'proyectos-tiempo': ['PROJECTS_TIME', 'PROJECTS'],
  'proyectos-avance': ['PROJECTS_PROGRESS', 'PROJECTS'],

  tickets: ['TICKETS_LIST'],
  // TICKETS_FAQS es el identificador histórico de esta misma vista.
  faqs: ['TICKETS_KNOWLEDGE_BASE', 'TICKETS_FAQS'],
  agents: ['TICKETS_AGENTS'],

  cases: ['LEGAL_CASES'],
  reminders: ['LEGAL_REMINDERS'],

  'reportes-ventas': ['REPORTS_SALES'],
  'reportes-compras': ['REPORTS_PURCHASES'],
  'reportes-financieros': ['REPORTS_FINANCIAL'],
  'reportes-inventario': ['REPORTS_INVENTORY'],
  'reportes-clientes': ['REPORTS_CLIENTS'],
  'reportes-proveedores': ['REPORTS_PROVIDERS'],
  'reportes-rrhh': ['REPORTS_HR'],
  'reportes-gestores-cobro': ['FORCE_SALES'],

  'solicitudes-financiamiento': ['FINANCING_APPLICATIONS'],
  'calculadora-financiamiento': ['FINANCING_CALCULATOR'],

  'plan-cuentas': ['ACCOUNTING_CHART'],
  'solicitudes-pago': ['ACCOUNTING_HR_PAYMENT_REQUESTS'],
  diario: ['ACCOUNTING_JOURNAL'],
  'libro-mayor': ['ACCOUNTING_LEDGER'],
  'cuentas-t': ['ACCOUNTING_LEDGER'],
  'balance-comprobacion': ['ACCOUNTING_TRIAL_BALANCE'],
  'estado-resultados': ['ACCOUNTING_PROFIT_LOSS'],
  'balance-general-contable': ['ACCOUNTING_BALANCE_SHEET'],
  'flujo-efectivo': ['ACCOUNTING_CASH_FLOW'],
  'diferencias-cambiarias': ['ACCOUNTING_EXCHANGE_DIFFERENCES'],
  'cambios-patrimonio': ['ACCOUNTING_EQUITY'],
  'activos-fijos': ['ACCOUNTING_ASSETS'],
  'libro-bancos': ['ACCOUNTING_LEDGER'],
  conciliacion: ['ACCOUNTING_RECONCILIATION'],
  periodos: ['ACCOUNTING_PERIODS'],
  'reportes-fiscales': ['ACCOUNTING_FISCAL'],
  'auditoria-facturas': ['ACCOUNTING_INVOICE_AUDIT'],
  presupuestos: ['ACCOUNTING_BUDGET'],
  'categorias-gastos': ['ACCOUNTING_EXPENSE_CATEGORIES'],
  configuracion: ['ACCOUNTING_CONFIG'],
};

/** Vistas retiradas del producto o aún no expuestas en la navegación. */
export const HIDDEN_DEFERRED_SALES_VIEW_IDS = new Set<string>([
  'entregas',
  'gestion-compras',
  'precios-proveedores',
  'organigrama',
  'sucursales',
  'tenancy',
  'plataforma',
  'paises',
  'precios',
]);

/** Alias para impedir que permisos históricos vuelvan a mostrarse en Roles. */
export const HIDDEN_PERMISSION_MODULE_IDS = new Set([
  'ENTREGAS',
  'SALES_DELIVERIES',
  'PURCHASES_MANAGEMENT',
  'PURCHASES_SUPPLIER_PRICES',
  'CONFIG_TENANCY',
  'CONFIG_PLATFORM',
  'CONFIG_COUNTRIES',
  'CONFIG_MODULE_PRICING',
  'CONFIG_ORG_CHART',
  'COMPANY_BRANCHES',
  'DATA_VISIBILITY',
]);

/** Permiso exacto de cada vista del sidebar. Puede diferir del módulo que habilita la suscripción. */
export const SIDEBAR_SUBMENU_PERMISSION_MODULES: Record<string, string[]> = {
  'suscripciones:mi-sucursal': ['CONFIG_COMPANY'],
  'suscripciones:plan-sucursal': ['SUBSCRIPTIONS'],
  'suscripciones:usuarios': ['CONFIG_USERS'],
  'suscripciones:roles': ['CONFIG_ROLES'],
  'suscripciones:departamentos': ['CONFIG_DEPARTMENTS'],
  'suscripciones:dominio': ['CONFIG_DOMAINS'],
  'configuracion:branding': ['CONFIG_BRANDING'],
  'configuracion:documentos-pdf': ['CONFIG_PDF'],
  'configuracion:seguridad': ['CONFIG_SECURITY'],
  'configuracion:auditoria': ['AUDIT_LOGS'],
  'configuracion:currency': ['CONFIG_CURRENCY'],
  'configuracion:nova-pulse': ['CONFIG_NOVA_PULSE'],
  'configuracion:poket': ['CONFIG_COMPANY'],
  'configuracion:proyectos': ['PROJECTS', 'CONFIG_COMPANY'],
  'contabilidad:cuentas-cobrar': ['ACCOUNTING_RECEIVABLES'],
  'contabilidad:cuentas-pagar': ['ACCOUNTING_PAYABLES'],
  'restaurante:operacion-pos': ['RESTAURANT_ORDERS'],
  'operacion-pos': ['RESTAURANT_ORDERS'],
  'restaurante:entrega-retiro': ['RESTAURANT_ORDERS'],
  'restaurante:configuracion': ['RESTAURANT'],
  'ventas-configuracion': ['SALES_SETTINGS'],
  'facturacion-caja': ['RETAIL_POS'],
  'control-caja': ['RETAIL_CASH_CONTROL'],
  'creditos-proveedor': ['PURCHASES_RETURNS'],
  'fuerza-comercial': ['FORCE_SALES'],
  'fuerza-comercial-kanban': ['FORCE_SALES'],
  'fuerza-comercial-historial': ['FORCE_SALES'],
  'fuerza-comercial-reportes': ['FORCE_SALES'],
  'cuentas-cobrar': ['FINANCIAL_RECEIVABLES', 'FINANCIAL_INCOMES'],
  'cuentas-pagar': ['FINANCIAL_PAYABLES', 'FINANCIAL_EXPENSES'],
  'prestamos-proveedores': ['FINANCIAL_SUPPLIER_LOANS', 'PURCHASES'],
  'compras-configuracion': ['PURCHASES'],
  'caja-bancos': ['FINANCIAL_BANK', 'FINANCIAL_ACCOUNTS'],
  'calendario-financiero': ['FINANCIAL_CALENDAR', 'FINANCIAL_DASHBOARD'],
  'analisis-ingresos-gastos': ['FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE'],
  'finanzas:perdidas': ['FINANCIAL_LOSSES', 'FINANCIAL_EXPENSES'],
  'rh:comisiones': ['HR_COMMISSIONS', 'HR_COMMISSIONS_CONFIG'],
  'rh:solicitudes-pago-interno': ['HR_PAYROLL', 'HR_TRAINING', 'HR_BENEFITS'],
  'inventario:productos': ['INVENTORY_PRODUCTS'],
  'inventario:marcas-clientes': ['INVENTORY_PRODUCTS'],
  'inventario:servicios': ['INVENTORY_SERVICES'],
  'inventario:atributos': ['INVENTORY_ATTRIBUTES'],
  'inventario:auditorias': ['INVENTORY_AUDITS'],
  'inventario:ordenes-consumo': ['INVENTORY_ADJUSTMENTS'],
  'inventario:perdidas': ['INVENTORY_LOSSES'],
  'inventario:mobiliario-equipos': ['INVENTORY_ASSETS'],
  'inventario:configuracion': ['INVENTORY_CONFIG'],
  asana: ['ASANA'],
};

/**
 * Configuración de ventas es sensible: un rol sin fila propia no la hereda del
 * módulo Ventas. Solo el administrador de la empresa o un rol con la vista
 * concedida explícitamente puede abrirla.
 */
export function hasSalesSettingsAccess(
  user: { isTenantAdmin?: boolean; isPlatformAdmin?: boolean; permissions?: Array<{ module?: string }> } | null | undefined,
  canPerform: (module: string, action: 'view' | 'edit') => boolean,
  action: 'view' | 'edit' = 'view',
): boolean {
  if (!user) return false;
  if (user.isTenantAdmin || user.isPlatformAdmin) return true;
  const hasOwnRow = Boolean(user.permissions?.some((permission) => String(permission?.module || '').toUpperCase() === 'SALES_SETTINGS'));
  return hasOwnRow && canPerform('SALES_SETTINGS', action);
}

/** Suscripciones equivalentes que exponen una fila de permiso en Roles. */
export const ROLE_PERMISSION_SCOPE_ALIASES: Record<string, string[]> = {
  HR_COMMISSIONS: ['HR_COMMISSIONS', 'HR_PAYROLL', 'HR'],
  HR_COMMISSIONS_CONFIG: ['HR_COMMISSIONS', 'HR_PAYROLL', 'HR'],
};

/** Tabs internos que no son entradas propias del sidebar, pero sí requieren autorización individual. */
export const INTERNAL_PERMISSION_SUBMODULES: SidebarPermissionDefinition[] = [
  // Cuentas financieras se muestran dentro de Caja y Bancos, pero sus
  // operaciones tienen endpoints y acciones propios en la API.
  { id: 'FINANCIAL_ACCOUNTS', label: 'Cuentas financieras', parent: 'FINANCIAL', subscription: false },

  // Configuración
  { id: 'CONFIG_BRANDING', label: 'Marca y Tema', parent: 'CONFIGURATION', subscription: false },
  { id: 'CONFIG_PDF', label: 'Documentos PDF', parent: 'CONFIGURATION', subscription: false },
  { id: 'CONFIG_SECURITY', label: 'Seguridad', parent: 'CONFIGURATION', subscription: false },
  { id: 'AUDIT_LOGS', label: 'Logs y auditoría', parent: 'CONFIGURATION', subscription: false },
  { id: 'CONFIG_CURRENCY', label: 'Moneda y Cambio', parent: 'CONFIGURATION', subscription: false },
  { id: 'CONFIG_NOVA_PULSE', label: 'Nova Pulse', parent: 'CONFIGURATION', subscription: false },

  // Mi Empresa
  { id: 'CONFIG_COMPANY', label: 'Datos generales', parent: 'MY_COMPANY', subscription: false },
  { id: 'SUBSCRIPTIONS', label: 'Módulos y Plan', parent: 'MY_COMPANY', subscription: false },
  { id: 'CONFIG_USERS', label: 'Usuarios', parent: 'MY_COMPANY', subscription: false },
  { id: 'CONFIG_ROLES', label: 'Roles y Permisos', parent: 'MY_COMPANY', subscription: false },
  { id: 'CONFIG_DEPARTMENTS', label: 'Departamentos', parent: 'MY_COMPANY', subscription: false },
  { id: 'CONFIG_DOMAINS', label: 'Dominio propio', parent: 'MY_COMPANY', subscription: false },
];

/** Catálogo completo usado por la matriz de roles; incluye tabs internos. */
export const PERMISSION_SUBMODULES: SidebarPermissionDefinition[] = [
  ...SIDEBAR_PERMISSION_SUBMODULES,
  ...INTERNAL_PERMISSION_SUBMODULES,
];

export const SIDEBAR_PERMISSION_MODULE_IDS = new Set([
  'SALES', 'PURCHASES', 'INVENTORY', 'FINANCIAL', 'ACCOUNTING', 'HR',
  'ACTIVITIES', 'ORGANIZATION', 'MARKETING', 'FLEET', 'ASANA', 'ASANA_TASKS', 'TICKETS', 'DOCUMENTS', 'NOTIFICATIONS', 'REPORTS',
  'FINANCING', 'LEGAL', 'HR_TRAINING', 'SUPPORT_TECH', 'NOVACHAT',
  // Identificadores históricos y módulos administrables que no son vistas raíz.
  'PROJECTS', 'FORCE_SALES', 'MY_COMPANY', 'CONFIGURATION', 'RESTAURANT',
  'RESTAURANT_TABLES', 'RESTAURANT_SALON', 'RESTAURANT_ORDERS', 'RESTAURANT_MENU', 'RESTAURANT_KITCHEN', 'RESTAURANT_REPORTS',
  'HOTEL', 'HOTEL_ROOMS', 'HOTEL_RESERVATIONS',
  'TRACKING', 'DASHBOARD',
  ...PERMISSION_SUBMODULES.map(({ id }) => id),
]);

/** Permisos internos que siguen existiendo, pero se gobiernan desde su vista padre. */
export const SIDEBAR_PERMISSION_PARENT_ALIASES: Record<string, string[]> = {
  MY_COMPANY: ['MY_COMPANY', 'CONFIG_COMPANY', 'CONFIG_USERS', 'CONFIG_ROLES', 'CONFIG_DEPARTMENTS', 'CONFIG_DOMAINS', 'SUBSCRIPTIONS'],
  CONFIGURATION: ['CONFIGURATION', 'CONFIG_BRANDING', 'CONFIG_SECURITY', 'AUDIT_LOGS', 'CONFIG_CURRENCY', 'CONFIG_PDF', 'CONFIG_NOVA_PULSE'],
};

/** Alias de lectura para roles guardados antes de separar las vistas. */
export const LEGACY_VIEW_PERMISSION_ALIASES: Record<string, string[]> = {
  SALES_CUSTOMER_LOANS: ['SALES_CLIENTS', 'SALES_CREDIT_NOTES'],
  RETAIL_POS: ['SALES_POS', 'SALES', 'CAJA'],
  RETAIL_CASH_CONTROL: ['RETAIL_POS', 'SALES_POS', 'SALES', 'CAJA'],
  FINANCIAL_BANK: ['FINANCIAL_ACCOUNTS'],
  FINANCIAL_ACCOUNTS: ['FINANCIAL_BANK'],
  CLIENTS: ['SALES_CLIENTS'],
  PROVIDERS: ['PURCHASES_PROVIDERS'],
  RESTAURANT_SALON: ['RESTAURANT_TABLES'],
  RESTAURANT_ORDERS: ['RESTAURANT_TABLES'],
  TICKETS_LIST: ['TICKETS_VIEW', 'TICKETS'],
  TICKETS_VIEW: ['TICKETS_LIST', 'TICKETS'],
  TICKETS_KNOWLEDGE_BASE: ['TICKETS_FAQS'],
  DOCUMENTS_STORAGE_PLANS: ['DOCUMENTS'],
  DOCUMENTS_FOLDERS: ['DOCUMENTS_FILES'],
  HR_DEPARTMENTS: ['HR_EMPLOYEES'],
  ACTIVITIES_CALENDAR: ['ACTIVITIES_EVENTS'],
  ACTIVITIES_MEETINGS: ['ACTIVITIES_EVENTS'],
  IMPORT_INTL: ['IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING', 'INVENTORY'],
  IMPORT_INTL_ORIGIN: ['IMPORT_INTL_ORIGIN', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  IMPORT_INTL_CONTAINERS: ['IMPORT_INTL_CONTAINERS', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  IMPORT_INTL_CUSTOMS: ['IMPORT_INTL_CUSTOMS', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
  IMPORT_INTL_CONFIG: ['IMPORT_INTL_CONFIG', 'IMPORT_INTL', 'TRACKING_TRANSIT', 'TRACKING'],
};
