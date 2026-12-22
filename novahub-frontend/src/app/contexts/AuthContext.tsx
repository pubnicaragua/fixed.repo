import React, { createContext, useContext, useState, useCallback } from 'react';
import { api, clearRequestCaches } from '../services/api';
import { isLegacyAuthToken, storeAuthToken } from '../services/auth-token';
import { queryClient } from '../services/query-client';
import { clearSessionCache } from '../services/session-cache';
import { clearStorageUrlCache } from '../services/storage.service';
import { BrandLogoLoader } from '../components/BrandLogo';
import { LEGACY_VIEW_PERMISSION_ALIASES, SIDEBAR_PERMISSION_PARENT_ALIASES, SIDEBAR_PERMISSION_PARENT_ORDER, SIDEBAR_PERMISSION_MODULE_IDS, SIDEBAR_PERMISSION_SUBMODULES } from '../utils/sidebarPermissions';
import { canAccessModuleShell, canAccessModuleView, type ModuleViewPolicies } from '../utils/moduleViewAccess';
import { approvalActionValue } from '../utils/permissions';
import { managerBranchCanReadView } from '../utils/managerBranchPermissions';
import { resolveTenantAdminIdentity } from '../utils/tenantAdminIdentity';
import { isEnterpriseModuleInFamily, isEnterpriseModuleRoot } from '../constants/enterpriseModules';
import type { UserThemeSettings } from '../services/branding.service';

const SIDEBAR_PERMISSION_PARENT_MODULE_IDS = new Set<string>(SIDEBAR_PERMISSION_PARENT_ORDER);

export type Role = 'superadmin' | 'admin' | 'partner' | 'manager' | 'employee' | 'viewer' | 'platform_quote_user' | 'platform_support_agent';
export type UserType = 'admin' | 'collaborator' | 'manager' | 'customer_portal';

const SESSION_BRANDING_KEY = 'nh-session-branding';

function rememberSessionBranding(payload: any) {
  const apiUser = payload?.user || payload?.data || payload || {};
  const normalizedRole = String(apiUser?.role || '').toLowerCase();
  const normalizedUserType = String(apiUser?.userType || '').toLowerCase();
  const isDetachedPlatformAdmin = !apiUser?.clientTenantId
    && (['superadmin', 'super_admin', 'partner', 'platform_admin'].includes(normalizedRole)
      || (normalizedUserType === 'admin' && normalizedRole !== 'manager'));
  const hasActiveTenantBranding = Boolean(apiUser?.clientTenantId && apiUser?.clientTenant);
  const nextTenantId = apiUser?.clientTenantId || apiUser?.tenantId || apiUser?.enterpriseGroupId || '';
  let preservedLogo = '';
  if (!isDetachedPlatformAdmin && nextTenantId) {
    try {
      const existing = JSON.parse(localStorage.getItem(SESSION_BRANDING_KEY) || 'null');
      if (existing && existing.tenantId === nextTenantId && typeof existing.logo === 'string') {
        preservedLogo = existing.logo;
      }
    } catch {
      preservedLogo = '';
    }
  }
  const branding = isDetachedPlatformAdmin
    ? { kind: 'platform', name: 'NovaHub Platform', logo: null }
    : hasActiveTenantBranding
      ? { kind: 'branch', name: apiUser.clientTenant.name, logo: apiUser.clientTenant.logo || null }
      : (apiUser?.sessionBranding || {});
  const logo = branding.logo || apiUser?.clientTenant?.logo || preservedLogo || '';
  const name = branding.name || apiUser?.clientTenant?.name || '';
  if (!logo && !name) {
    localStorage.removeItem(SESSION_BRANDING_KEY);
    return;
  }
  localStorage.setItem(SESSION_BRANDING_KEY, JSON.stringify({
    tenantId: nextTenantId,
    logo,
    name: name || 'NovaHub ERP',
    kind: branding.kind || (apiUser?.clientTenant ? 'branch' : 'group'),
  }));
}

function getRememberedSessionBranding() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SESSION_BRANDING_KEY) || 'null');
    const impersonation = JSON.parse(localStorage.getItem('nh-impersonation-state') || 'null');
    if (impersonation?.branch?.name) {
      return {
        logo: impersonation.branch.logo ?? parsed?.logo ?? null,
        name: impersonation.branch.name,
        kind: 'branch',
      };
    }
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export type Module =
  | 'dashboard'
  | 'inventario'
  | 'ventas'
  | 'restaurante'
  | 'hospedaje'
  | 'compras'
  | 'finanzas'
  | 'rh'
  | 'clientes'
  | 'facturas'
  | 'inventario_productos'
  | 'inventario_almacenes'
  | 'inventario_transferencias'
  | 'inventario_ajustes'
  | 'inventario_movimientos'
  | 'proveedores'
  | 'actividades'
  | 'organizacion'
  | 'marketing'
  | 'flota'
  | 'asana'
  | 'proyectos'
  | 'tickets'
  | 'documentos'
  | 'notificaciones'
  | 'transferencias'
  | 'reportes'
  | 'roles'
  | 'configuracion'
  | 'auditoria'
  | 'suscripciones'
  | 'tenant-admin'
  | 'schema'
  | 'financiamiento-pyme'
  | 'centro-capacitacion'
  | 'soporte-tecnico'
  | 'asesoria-legal'
  | 'novachat'
  | 'inventario_productos'
  | 'contabilidad'
  | 'dashboard-ventas'
  | 'qa-console'
  | 'fuerza-comercial'
  | 'guia-implementacion'
  | 'tracking'
  | 'intl-imports'
  | 'platform-users';

export type SubModule = string;

export interface Permission {
  module: string; // Changed from Module to string to allow granular submodules like 'SALES_CLIENTS'
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canDeactivate: boolean;
  canCancel: boolean;
  canImport: boolean;
  canExport: boolean;
  [action: string]: string | boolean | undefined;
}

export type PermissionAction =
  | 'view' | 'create' | 'edit' | 'delete' | 'deactivate' | 'archive' | 'cancel'
  | 'import' | 'export' | 'approve' | 'reject' | 'authorize' | 'reopen'
  | 'close' | 'start' | 'lookup' | 'sync' | 'registerEvent' | 'bill' | 'closeByException' | 'reopenContainer'
  | 'confirm' | 'process' | 'pay' | 'submit' | 'apply' | 'reconcile'
  | 'assignPackages' | 'unassignPackages' | 'movePackages' | 'consolidate' | 'dispatch' | 'sendToCustoms' | 'addExpense'
  | 'editNumber'
  | 'receive' | 'retryInventory' | 'registerInvoice' | 'cancelInvoice' | 'issue' | 'void' | 'pause' | 'resume'
  | 'reverse' | 'duplicate' | 'convert' | 'assign' | 'download'
  | 'generate' | 'send' | 'print' | 'manage' | 'viewCost' | 'viewOtherLocations'
  | 'createPaymentLink' | 'reconcilePaymentLink' | 'cancelPaymentLink' | 'createAppToAppPayment' | 'reconcileAppToAppPayment'
  | 'post' | 'saveRun' | 'createJournal' | 'createReversal' | 'generateProjection' | 'processDepreciation' | 'requestPayment' | 'enroll'
  | 'updateBalance' | 'autoMatch' | 'addMovement' | 'editMovement' | 'matchMovement' | 'complete' | 'lock'
  | 'audit' | 'sendToCorrect' | 'reissueInvoice' | 'approveCancellation' | 'rejectCancellation' | 'completeEnrollment'
  | 'startReview' | 'disburse' | 'addDocument' | 'addNote'
  | 'importProspects' | 'updateProspect' | 'changeStage' | 'registerVisit' | 'discardProspect' | 'assignProspect'
  | 'attachEvidence' | 'manageConsent' | 'createRoute' | 'editRoute' | 'assignRoute' | 'changeRouteStatus'
  | 'completeRouteStop' | 'updatePresence' | 'hidePresence' | 'configureLocation'
  | 'useVisitsMode' | 'useProspectingMode' | 'useDeliveryMode'
  | 'startTask' | 'returnTaskToPending' | 'reassign' | 'manageSubtasks'
  | 'startTimeTracking' | 'stopTimeTracking' | 'addManualTimeEntry'
  | 'manageGuests' | 'sendInvitations' | 'scheduleMeeting' | 'changeStatus'
  | 'manageMembers' | 'comment' | 'reorder' | 'react' | 'linkErp' | 'autoPlan'
  | 'updateProgress' | 'manageMaterials' | 'sendToSuppliers' | 'manualFill' | 'reviewOverwrite' | 'selectOffers'
  | 'applyCostTemplate' | 'editPricing' | 'syncPricing' | 'manageCalculationMemory'
  | 'recordProgress' | 'editCurve' | 'createCapture' | 'deleteCapture' | 'managePublicLinks'
  | 'startTicket' | 'returnTicketToOpen' | 'resolveTicket' | 'closeTicket' | 'reopenTicket' | 'commentTicket'
  | 'startCase' | 'requestCaseDocuments' | 'returnCaseToPending' | 'completeCase' | 'cancelCase' | 'assignCase'
  | 'addCaseNote' | 'attachCaseDocument' | 'sendCaseMessage'
  | 'terminateEmployee' | 'deleteEmployeeDocument';

// Las acciones operativas legacy siguen resolviéndose contra "Aprobar" si no
// existe una decisión específica para conservar roles antiguos.
const DELETE_COMPATIBLE_ACTIONS: PermissionAction[] = ['deactivate', 'cancel', 'reject', 'reverse'];
const CREATE_COMPATIBLE_ACTIONS: PermissionAction[] = ['duplicate'];
const APPROVAL_COMPATIBLE_ACTIONS: PermissionAction[] = [
  'approve', 'authorize', 'reopen', 'close', 'confirm', 'process', 'pay', 'submit', 'apply', 'reconcile', 'convert', 'generate', 'send',
];
const EXPORT_COMPATIBLE_ACTIONS: PermissionAction[] = ['download', 'print'];

/**
 * Cada sesión nueva debe iniciar en el primer módulo accesible. La URL y el
 * almacenamiento local solo representan navegación de la sesión anterior.
 */
function resetNavigationState() {
  if (typeof window === 'undefined') return;

  localStorage.removeItem('erp-active-module');
  localStorage.removeItem('erp-active-submodule');

  const url = new URL(window.location.href);
  const hadNavigationParams = url.searchParams.has('m') || url.searchParams.has('sm');
  if (!hadNavigationParams) return;

  url.searchParams.delete('m');
  url.searchParams.delete('sm');
  window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  /** Tipo de identidad canónico. Los roles operativos no incluyen Manager. */
  userType: UserType;
  role: Role;
  customRoleName?: string;
  tenantId: string;
  /** Canonical tenant id used by the current backend session contract. */
  clientTenantId?: string;
  /** Cliente propietario asociado a una identidad CUSTOMER_PORTAL. */
  customerId?: string | null;
  tenantName: string;
  permissions: Permission[];
  platformPermissions: string[];
  enabledModules: string[];
  /** Audit se habilita únicamente para tenants cuyo giro corresponde a una firma auditora. */
  auditWorkspaceEnabled?: boolean;
  /** Políticas operativas heredadas del grupo, rubro y sucursal activa. */
  moduleAccessPolicies?: ModuleViewPolicies;
  /** Política efectiva completa, incluida la usada por tenant admins al configurar roles. */
  roleModuleAccessPolicies?: ModuleViewPolicies;
  isPlatformAdmin: boolean;
  isPlatformSupportAgent: boolean;
  isTenantUser: boolean;
  isTenantAdmin: boolean;
  /** Sesión temporal de trabajo de un Manager dentro de una sucursal. */
  managerMode?: boolean;
  /** El Manager es propietario principal del grupo y administra esta sucursal. */
  managerCanAdminBranch?: boolean;
  /** La política efectiva de sucursal permite todos sus módulos operativos activos. */
  managerFullBranchAccess?: boolean;
  /** Módulos con suscripción activa en la sucursal de la sesión Manager. */
  managerEnabledModules?: string[];
  /** Acceso a costos de inventario en la sucursal validada del grupo. */
  managerCanViewInventoryCost?: boolean;
  managerCanEdit?: boolean;
  branchIds?: string[];
  /** Registro laboral vinculado a la cuenta, cuando existe. */
  employee?: {
    id: string;
    employeeNumber?: string;
    firstName?: string;
    lastName?: string;
    isSeller?: boolean;
    employmentStatus?: string;
    clientTenantId?: string;
  } | null;
  /** Datos del tenant propietario tal como los devuelve /auth/profile.
   *  `expiresAt` es la fecha real de expiración de la suscripción/trial
   *  (validada contra el servidor, no un flag local editable). */
  clientTenant?: {
    name?: string;
    businessType?: string;
    timeZone?: string;
    expiresAt?: string | null;
    isActive?: boolean;
    plan?: string;
    logo?: string;
  } | null;
  /** Marca correspondiente al contexto que se está preparando (grupo o sucursal). */
  sessionBranding?: {
    tenantId?: string;
    kind?: 'group' | 'branch' | 'platform';
    name?: string;
    logo?: string | null;
  };
  /** Preferencia visual privada, hidratada con la sesión para evitar un flash de tema al iniciar. */
  themeSettings?: UserThemeSettings | null;
}

/**
 * Los administradores del tenant heredan todas las acciones, pero no pueden
 * saltarse la suscripción de su empresa. Configuración y Mi Empresa son
 * capacidades internas del tenant y no dependen de una suscripción operativa.
 */
const TENANT_SYSTEM_PERMISSION_MODULES = new Set([
  'CONFIGURATION', 'MY_COMPANY', 'SUBSCRIPTIONS',
  'CONFIG_COMPANY', 'CONFIG_BRANDING', 'CONFIG_PDF', 'CONFIG_SECURITY',
  'CONFIG_CURRENCY', 'CONFIG_USERS', 'CONFIG_ROLES', 'CONFIG_DOMAINS',
  'CONFIG_DEPARTMENTS', 'CONFIG_NOVA_PULSE', 'AUDIT_LOGS',
  'SUSCRIPCIONES', 'CONFIGURACION', 'ROLES', 'USUARIOS',
]);

const TENANT_PERMISSION_SUBSCRIPTION_ALIASES: Record<string, string[]> = {
  // Ventas incluye facturación y caja; la API de Caja conserva RETAIL_POS
  // como permiso canónico, por lo que ambos módulos deben ser equivalentes.
  RETAIL_POS: ['RETAIL_POS', 'SALES_POS', 'SALES', 'CAJA'],
  RETAIL_CASH_CONTROL: ['RETAIL_CASH_CONTROL', 'RETAIL_POS', 'SALES_POS', 'SALES', 'CAJA'],
  RESTAURANT_SALON: ['RESTAURANT_SALON', 'RESTAURANT_TABLES', 'RESTAURANT'],
  RESTAURANT_ORDERS: ['RESTAURANT_ORDERS', 'RESTAURANT_TABLES', 'RESTAURANT'],
  TICKETS_LIST: ['TICKETS_LIST', 'TICKETS_VIEW', 'TICKETS'],
  TICKETS_KNOWLEDGE_BASE: ['TICKETS_KNOWLEDGE_BASE', 'TICKETS_FAQS', 'TICKETS'],
  DOCUMENTS_STORAGE_PLANS: ['DOCUMENTS_STORAGE_PLANS', 'DOCUMENTS'],
  HR_DEPARTMENTS: ['HR_DEPARTMENTS', 'HR_EMPLOYEES', 'HR'],
  FINANCIAL_ACCOUNTS: ['FINANCIAL_ACCOUNTS', 'FINANCIAL_BANK', 'FINANCIAL_DASHBOARD', 'FINANCIAL_BALANCE'],
  FINANCIAL_BANK: ['FINANCIAL_BANK', 'FINANCIAL_ACCOUNTS'],
  FINANCIAL_INCOMES: ['FINANCIAL_INCOMES', 'FINANCIAL_RECEIVABLES', 'FINANCIAL_DASHBOARD', 'FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE'],
  FINANCIAL_RECEIVABLES: ['FINANCIAL_RECEIVABLES', 'FINANCIAL_INCOMES', 'FINANCIAL_DASHBOARD', 'FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE'],
  FINANCIAL_EXPENSES: ['FINANCIAL_EXPENSES', 'FINANCIAL_PAYABLES', 'FINANCIAL_DASHBOARD', 'FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE', 'FINANCIAL_LOSSES'],
  FINANCIAL_PAYABLES: ['FINANCIAL_PAYABLES', 'FINANCIAL_EXPENSES', 'FINANCIAL_DASHBOARD', 'FINANCIAL_ANALYSIS', 'FINANCIAL_BALANCE'],
  FINANCIAL_SUPPLIER_LOANS: ['FINANCIAL_SUPPLIER_LOANS', 'PURCHASES'],
  FINANCIAL_EXPENSES_REC: ['FINANCIAL_EXPENSES_REC', 'FINANCIAL_CALENDAR', 'FINANCIAL_ANALYSIS', 'FINANCIAL_DASHBOARD'],
  FINANCIAL_CALENDAR: ['FINANCIAL_CALENDAR', 'FINANCIAL_DASHBOARD', 'FINANCIAL_EXPENSES_REC'],
  FINANCIAL_ANALYSIS: ['FINANCIAL_ANALYSIS', 'FINANCIAL_REPORTS', 'FINANCIAL_BALANCE', 'FINANCIAL_DASHBOARD'],
  FINANCIAL_LOSSES: ['FINANCIAL_LOSSES', 'FINANCIAL_EXPENSES'],
  SALES_CLIENTS: ['SALES_CLIENTS', 'SALES', 'CLIENTS'],
  PURCHASES_PROVIDERS: ['PURCHASES_PROVIDERS', 'PURCHASES', 'PROVIDERS'],
  IMPORT_INTL: ['IMPORT_INTL', 'TRACKING', 'TRACKING_TRANSIT', 'INVENTORY'],
  IMPORT_INTL_ORIGIN: ['IMPORT_INTL_ORIGIN', 'IMPORT_INTL', 'TRACKING', 'TRACKING_TRANSIT'],
  IMPORT_INTL_CONTAINERS: ['IMPORT_INTL_CONTAINERS', 'IMPORT_INTL', 'TRACKING', 'TRACKING_TRANSIT'],
  IMPORT_INTL_CUSTOMS: ['IMPORT_INTL_CUSTOMS', 'IMPORT_INTL', 'TRACKING', 'TRACKING_TRANSIT'],
  IMPORT_INTL_CONFIG: ['IMPORT_INTL_CONFIG', 'IMPORT_INTL', 'TRACKING', 'TRACKING_TRANSIT'],
  PROJECTS: ['PROJECTS', 'PROYECTOS', 'PROJECTS_LIST'],
  PROJECTS_LIST: ['PROJECTS_LIST', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_TASKS: ['PROJECTS_TASKS', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_MILESTONES: ['PROJECTS_MILESTONES', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_QUOTATIONS: ['PROJECTS_QUOTATIONS', 'PROJECTS_EXPENSES', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_EXPENSES: ['PROJECTS_EXPENSES', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_DOCUMENTS: ['PROJECTS_DOCUMENTS', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_TIME: ['PROJECTS_TIME', 'PROJECTS', 'PROYECTOS'],
  PROJECTS_PROGRESS: ['PROJECTS_PROGRESS', 'PROJECTS_DOCUMENTS', 'PROJECTS', 'PROYECTOS'],
  FORCE_SALES: ['FORCE_SALES'],
};

function tenantPermissionSubscriptionCandidates(module: string): string[] {
  const normalized = String(module || '').toUpperCase();
  const candidates = new Set(TENANT_PERMISSION_SUBSCRIPTION_ALIASES[normalized] || [normalized]);
  const parent = normalized.split('_')[0];
  if (!isEnterpriseModuleRoot(normalized)
    && ['SALES', 'PURCHASES', 'INVENTORY', 'FINANCIAL', 'HR', 'ACCOUNTING', 'ACTIVITIES', 'ORGANIZATION', 'MARKETING', 'FLEET', 'ASANA', 'DOCUMENTS', 'NOTIFICATIONS', 'REPORTS', 'TICKETS', 'LEGAL', 'RESTAURANT', 'TRACKING', 'HOTEL', 'FINANCING', 'IMPORT', 'PROJECTS'].includes(parent)) {
    candidates.add(parent);
  }
  return [...candidates];
}

function tenantAdminHasModuleEnabled(user: User, module: string): boolean {
  const normalized = String(module || '').toUpperCase();
  if (TENANT_SYSTEM_PERMISSION_MODULES.has(normalized)
    && (!user.managerMode || user.managerCanAdminBranch)) return true;
  const sourceModules = user.managerMode && Array.isArray(user.managerEnabledModules)
    ? user.managerEnabledModules
    : user.enabledModules || [];
  const enabledModules = new Set(sourceModules.map((item) => String(item).toUpperCase()));
  const cashViewHasSalesScope = ['RETAIL_POS', 'RETAIL_CASH_CONTROL'].includes(normalized)
    && [...enabledModules].some((candidate) => isEnterpriseModuleInFamily(candidate, 'SALES'));
  return cashViewHasSalesScope || tenantPermissionSubscriptionCandidates(normalized).some((candidate) => enabledModules.has(candidate));
}

export interface BranchInfo {
  id: string;
  name: string;
  code: string;
  location?: string;
}

function clearClientSessionState(options: { preserveAuthToken?: boolean; preserveImpersonation?: boolean; preserveSessionBranding?: boolean } = {}) {
  void queryClient.cancelQueries();
  queryClient.clear();
  clearRequestCaches();
  clearStorageUrlCache();
  clearSessionCache(options);
  if (typeof window !== 'undefined' && !options.preserveAuthToken) {
    window.dispatchEvent(new CustomEvent('auth-session-reset'));
  }
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  hasAccess: (module: string) => boolean;
  canPerform: (module: string, action: PermissionAction) => boolean;
  login: (email: string, password: string) => Promise<void>;
  /**
   * Sets the auth session from a pre-existing token + user pair.
   * Used by the free-trial registration flow where the backend
   * already returns a valid JWT and the user object.
   */
  setSession: (token: string, user: any) => void;
  logout: () => void;
  switchIdentity: (userId: string) => Promise<void>;
  refreshEnabledModules: () => Promise<void>;
  /** Recarga permisos efectivos desde el backend sin reutilizar el perfil anterior. */
  refreshProfile: (options?: { force?: boolean }) => Promise<void>;
  /** Incrementa cada vez que una sesión autenticada debe iniciar navegación limpia. */
  sessionStartVersion: number;
  isLoading: boolean;
  userBranches: BranchInfo[];
  selectedBranchId: string | null;
  setSelectedBranchId: (id: string | null) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const ALL_MODULES: Module[] = [
  'dashboard', 'inventario', 'ventas', 'restaurante', 'compras', 'finanzas', 'rh',
  'clientes', 'proveedores', 'actividades', 'organizacion', 'marketing', 'flota', 'proyectos', 'tickets',
  'documentos', 'notificaciones', 'transferencias',
  'reportes', 'roles', 'configuracion', 'suscripciones', 'schema',
  'auditoria',
  'financiamiento-pyme', 'centro-capacitacion', 'soporte-tecnico', 'asesoria-legal',
  'contabilidad', 'novachat', 'qa-console', 'platform-users',
];

const getPermissionsByRole = (role: Role): Permission[] => {
  switch (role) {
    case 'superadmin':
    case 'admin':
      return ALL_MODULES.map(module => ({
        module,
        canView: true,
        canCreate: true,
        canEdit: true,
        canDelete: true,
        canDeactivate: true,
        canCancel: true,
        canImport: true,
        canExport: true,
      }));
    case 'manager':
      return ALL_MODULES.map(module => ({
        module,
        canView: true,
        canCreate: !['roles', 'configuracion', 'schema', 'suscripciones'].includes(module),
        canEdit: !['roles', 'configuracion', 'schema', 'suscripciones'].includes(module),
        canDelete: !['roles', 'configuracion', 'schema', 'suscripciones'].includes(module),
        canDeactivate: !['roles', 'configuracion', 'schema', 'suscripciones'].includes(module),
        canCancel: !['roles', 'configuracion', 'schema', 'suscripciones'].includes(module),
        canImport: !['roles', 'configuracion', 'schema', 'suscripciones'].includes(module),
        canExport: true,
      }));
    case 'employee':
      return ALL_MODULES.map(module => ({
        module,
        canView: !['roles', 'configuracion', 'finanzas', 'suscripciones', 'schema'].includes(module),
        canCreate: false, // Por defecto no crea nada sin un rol específico
        canEdit: false,   // Por defecto no edita nada sin un rol específico
        canDelete: false,
        canDeactivate: false,
        canCancel: false,
        canImport: false,
        canExport: false,
      }));
    case 'partner':
      return ALL_MODULES.map(module => ({
        module,
        canView: ['notificaciones', 'configuracion', 'reportes', 'dashboard', 'suscripciones', 'clientes'].includes(module),
        canCreate: ['suscripciones', 'clientes'].includes(module),
        canEdit: ['suscripciones', 'clientes'].includes(module),
        canDelete: false,
        canDeactivate: false,
        canCancel: false,
        canImport: false,
        canExport: ['notificaciones', 'configuracion', 'reportes', 'clientes'].includes(module),
      }));
    case 'viewer':
      return ALL_MODULES.map(module => ({
        module,
        canView: module !== 'roles' && module !== 'configuracion' && module !== 'rh' && module !== 'schema',
        canCreate: false,
        canEdit: false,
        canDelete: false,
        canDeactivate: false,
        canCancel: false,
        canImport: false,
        canExport: false,
      }));
    default:
      return ALL_MODULES.map(module => ({
        module,
        canView: false,
        canCreate: false,
        canEdit: false,
        canDelete: false,
        canDeactivate: false,
        canCancel: false,
        canImport: false,
        canExport: false,
      }));
  }
};

const normalizeRole = (rawRole: string): Role => {
  if (!rawRole) return 'employee';
  const lowered = rawRole.toLowerCase().replace(/[^a-z_]/g, '');
  if (lowered === 'superadmin' || lowered === 'super_admin') return 'superadmin';
  if (lowered === 'platform_quote_user') return 'platform_quote_user';
  if (lowered === 'platform_support_agent') return 'platform_support_agent';
  return lowered as Role;
};

const createUserObject = (apiPayload: any): User => {
  // Manejar el caso donde el backend devuelve { user: {...} } o { data: {...} }
  const apiUser = apiPayload?.user || apiPayload?.data || apiPayload || {};
  
  const normalizedUserType = String(apiUser?.userType || '').toLowerCase();
  const userType: UserType = normalizedUserType === 'customer_portal'
    ? 'customer_portal'
    : normalizedUserType === 'manager'
    ? 'manager'
    : normalizedUserType === 'admin'
      ? 'admin'
      : ['manager'].includes(String(apiUser?.role || '').toLowerCase())
        ? 'manager'
        : ['admin', 'super_admin', 'partner'].includes(String(apiUser?.role || '').toLowerCase())
          ? 'admin'
          : 'collaborator';
  // `role=manager` se mantiene como compatibilidad de presentación para
  // sesiones antiguas, pero la fuente de verdad es userType.
  const role = userType === 'manager' ? 'manager' : normalizeRole(apiUser?.role);
  
  // Platform Admins: SuperAdmin, Partner, or DEV admin
  // Las cuentas de plataforma históricas pueden llegar como ADMIN después
  // de la normalización de roles. La separación real es que no tienen
  // clientTenantId; los Managers quedan fuera porque su userType es MANAGER.
  const isPlatformAdmin = ['superadmin', 'partner', 'platform_quote_user'].includes(role)
    || (!apiUser.clientTenantId && userType === 'admin' && role !== 'manager');
  const isPlatformSupportAgent = role === 'platform_support_agent';

  const hasActiveTenantBranding = Boolean(apiUser?.clientTenantId && apiUser?.clientTenant);
  const rememberedTenantLogo = (() => {
    if (isPlatformAdmin || typeof window === 'undefined') return null;
    try {
      const existing = JSON.parse(localStorage.getItem(SESSION_BRANDING_KEY) || 'null');
      const targetTenantId = apiUser?.clientTenantId || apiUser?.tenantId || apiUser?.enterpriseGroupId || '';
      if (existing && (!targetTenantId || existing.tenantId === targetTenantId) && typeof existing.logo === 'string' && existing.logo.trim()) {
        return existing.logo;
      }
    } catch {
      // Ignore storage read errors
    }
    return null;
  })();
  const sessionBranding = isPlatformAdmin
    ? { kind: 'platform' as const, name: 'NovaHub Platform', logo: null }
    : hasActiveTenantBranding
      ? { kind: 'branch' as const, name: apiUser.clientTenant.name, logo: apiUser.clientTenant.logo || apiUser.sessionBranding?.logo || rememberedTenantLogo || null }
      : apiUser.sessionBranding || (apiUser.clientTenant
        ? { kind: 'branch' as const, name: apiUser.clientTenant.name, logo: apiUser.clientTenant.logo || rememberedTenantLogo || null }
        : undefined);
  
  const moduleEnumMapInverse: Record<string, string> = {
    'SALES': 'ventas',
    'PURCHASES': 'compras',
    'INVENTORY': 'inventario',
    'FINANCIAL': 'finanzas',
    'HR': 'rh',
    'PROJECTS': 'proyectos',
    'CLIENTS': 'clientes',
    'PROVIDERS': 'proveedores',
    'TOOLS': 'herramientas',
    'ACTIVITIES': 'actividades',
    'ORGANIZATION': 'organizacion',
    'MARKETING': 'marketing',
    'FLEET': 'flota',
    'ASANA': 'asana',
    'DOCUMENTS': 'documentos',
    'NOVACHAT': 'novachat',
    'NOTIFICATIONS': 'notificaciones',
    'REPORTS': 'reportes',
    'TICKETS': 'tickets',
    'ACCOUNTING': 'contabilidad',
    'CONFIGURATION': 'configuracion',
    'CONFIG_ROLES': 'roles',
    'CONFIG_USERS': 'usuarios',
    'SUBSCRIPTIONS': 'suscripciones',
    'QA_CONSOLE': 'qa-console',
    'FORCE_SALES': 'fuerza-comercial',
    // Estas son vistas granulares de Ventas, no deben colisionar con la fila
    // padre `ventas`; de lo contrario el permiso directo se descarta al
    // construir la sesión y POS termina sin crear/cobrar.
    'RETAIL_POS': 'RETAIL_POS',
    'RETAIL_CASH_CONTROL': 'RETAIL_CASH_CONTROL',
    'FINANCING': 'financiamiento-pyme',
    'LEGAL': 'asesoria-legal',
    'HR_TRAINING': 'centro-capacitacion',
    'SUPPORT_TECH': 'soporte-tecnico'
    , 'AUDIT_LOGS': 'auditoria'
  };

  const defaultPermissions = getPermissionsByRole(role);
  const specialPermissionActions = [
    'approve', 'reject', 'authorize', 'reopen', 'close', 'confirm', 'process', 'pay', 'submit', 'requestPayment', 'enroll',
    'apply', 'reconcile', 'reverse', 'duplicate', 'convert', 'assign', 'download',
    'receive', 'retryInventory', 'registerInvoice', 'cancelInvoice', 'issue', 'void', 'pause', 'resume',
    'generate', 'send', 'print', 'manage', 'start',
    'lookup', 'sync', 'registerEvent', 'bill', 'assignPackages', 'unassignPackages', 'movePackages',
    'consolidate', 'dispatch', 'sendToCustoms', 'addExpense', 'deliver',
    'post', 'saveRun', 'createJournal', 'createReversal', 'generateProjection', 'processDepreciation',
    'updateBalance', 'autoMatch', 'addMovement', 'editMovement', 'matchMovement', 'complete', 'lock',
    'audit', 'sendToCorrect', 'reissueInvoice', 'approveCancellation', 'rejectCancellation', 'completeEnrollment',
    'startReview', 'disburse', 'addDocument', 'addNote',
    'importProspects', 'updateProspect', 'changeStage', 'registerVisit', 'discardProspect', 'assignProspect',
    'attachEvidence', 'manageConsent', 'createRoute', 'editRoute', 'assignRoute', 'changeRouteStatus',
    'completeRouteStop', 'updatePresence', 'hidePresence', 'configureLocation',
    'useVisitsMode', 'useProspectingMode', 'useDeliveryMode',
    'startCase', 'requestCaseDocuments', 'returnCaseToPending', 'completeCase', 'cancelCase', 'assignCase',
    'addCaseNote', 'attachCaseDocument', 'sendCaseMessage',
    // Acciones dedicadas: no se derivan de `approve` ni de `edit`.
    'closeByException', 'reopenContainer',
  ] as const;
  const mapSpecialPermissionFlags = (permission: any) => Object.fromEntries(
    specialPermissionActions.flatMap(action => {
      const frontendKey = `can${action.charAt(0).toUpperCase()}${action.slice(1)}`;
      if (permission?.[action] === undefined && permission?.[frontendKey] === undefined) return [];
      return [[frontendKey, permission?.[action] !== undefined
        ? permission[action] === true
        : permission[frontendKey] === true]];
    }),
  );
  const mapPriceListScope = (permission: any) => Object.prototype.hasOwnProperty.call(permission || {}, 'allowedPriceListIds')
    ? {
        allowedPriceListIds: Array.isArray(permission.allowedPriceListIds)
          ? [...new Set(permission.allowedPriceListIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))]
          : [],
      }
    : {};
  
  // Normalizar permisos del servidor: puede venir como objeto {moduleName: {read,write,delete}} o como array
  const rawPerms = apiUser.permissions;
  let serverPermissionsSnippet: any[] = [];
  if (Array.isArray(rawPerms)) {
    serverPermissionsSnippet = rawPerms;
  } else if (rawPerms && typeof rawPerms === 'object') {
    // Convertir objeto a array: { ventas: { read: true, write: true, delete: false } } => [{ module: 'ventas', read: true, ... }]
    serverPermissionsSnippet = Object.entries(rawPerms).map(([key, val]: [string, any]) => ({
      module: key,
      ...(typeof val === 'object' ? val : {}),
    }));
  }
  
  // Mapeamos los permisos del servidor a la estructura del frontend
  const mergedPermissions = defaultPermissions.map(def => {
    // Buscar si el servidor envió algo para este módulo (o su nombre interno en el backend)
    const serverMatch = serverPermissionsSnippet.find((sp: any) => {
      const spMod = (sp.module || sp.id || '').toUpperCase();
      const defModBackend = Object.entries(moduleEnumMapInverse).find(([_, v]) => v === def.module)?.[0] || def.module.toUpperCase();
      return spMod === defModBackend || spMod === def.module.toUpperCase();
    });

    if (serverMatch) {
      return {
        module: def.module,
        canView: serverMatch.read !== undefined ? !!serverMatch.read : serverMatch.view !== undefined ? !!serverMatch.view : !!serverMatch.canView,
        canCreate: serverMatch.create !== undefined ? !!serverMatch.create : serverMatch.write !== undefined ? !!serverMatch.write : !!serverMatch.canCreate,
        canEdit: serverMatch.edit !== undefined ? !!serverMatch.edit : serverMatch.write !== undefined ? !!serverMatch.write : !!serverMatch.canEdit,
        canDelete: serverMatch.delete !== undefined ? !!serverMatch.delete : !!serverMatch.canDelete,
        canDeactivate: serverMatch.deactivate !== undefined ? !!serverMatch.deactivate : !!serverMatch.delete,
        canCancel: serverMatch.cancel !== undefined ? !!serverMatch.cancel : !!serverMatch.delete,
        canImport: !!serverMatch.import,
        canExport: !!serverMatch.export,
        canViewCost: serverMatch.viewCost === true || serverMatch.canViewCost === true,
        viewOtherLocations: serverMatch.viewOtherLocations === true || serverMatch.canViewOtherLocations === true,
        ...mapPriceListScope(serverMatch),
        approve: Object.prototype.hasOwnProperty.call(serverMatch, 'approve') ? !!serverMatch.approve : undefined,
        ...mapSpecialPermissionFlags(serverMatch),
      };
    }
    
    // Si tiene un rol personalizado pero no hay permiso explícito del servidor para este módulo
    // y NO es un admin global, denegamos cualquier acción de escritura/borrado.
    if (apiUser.customRoleId && !['admin', 'superadmin', 'partner'].includes(role)) {
      return {
        ...def,
        canView: false,
        canCreate: false,
        canEdit: false,
        canDelete: false,
        canDeactivate: false,
        canCancel: false,
        canImport: false,
        canExport: false,
      };
    }
    
    return def;
  });

  // Include granular permissions that were not in ALL_MODULES
  serverPermissionsSnippet.forEach((sp: any) => {
    const spMod = (sp.module || sp.id || '').toUpperCase();
    const mappedModule = moduleEnumMapInverse[spMod] || spMod;
    if (!mergedPermissions.find(p => p.module.toUpperCase() === mappedModule.toUpperCase() || p.module.toUpperCase() === spMod)) {
      mergedPermissions.push({
        module: mappedModule,
        canView: sp.read !== undefined ? !!sp.read : sp.view !== undefined ? !!sp.view : !!sp.canView,
        canCreate: sp.create !== undefined ? !!sp.create : sp.write !== undefined ? !!sp.write : !!sp.canCreate,
        canEdit: sp.edit !== undefined ? !!sp.edit : sp.write !== undefined ? !!sp.write : !!sp.canEdit,
        canDelete: sp.delete !== undefined ? !!sp.delete : !!sp.canDelete,
        canDeactivate: sp.deactivate !== undefined ? !!sp.deactivate : !!sp.delete,
        canCancel: sp.cancel !== undefined ? !!sp.cancel : !!sp.delete,
        canImport: !!sp.import,
        canExport: !!sp.export,
        canViewCost: sp.viewCost === true || sp.canViewCost === true,
        viewOtherLocations: sp.viewOtherLocations === true || sp.canViewOtherLocations === true,
        ...mapPriceListScope(sp),
        approve: Object.prototype.hasOwnProperty.call(sp, 'approve') ? !!sp.approve : undefined,
        ...mapSpecialPermissionFlags(sp),
      });
    }
  });

  return {
    id: apiUser.id,
    name: apiUser.name,
    email: apiUser.email,
    avatar: apiUser.avatar,
    userType,
    role,
    customRoleName: apiUser.customRoleName,
    // Un SuperAdmin es una identidad de plataforma, no un usuario operativo
    // de una sucursal. Conservamos el tenantId vacío en el frontend para que
    // ningún módulo tenant intente usarlo accidentalmente.
    tenantId: apiUser.clientTenantId || '',
    clientTenantId: apiUser.clientTenantId || undefined,
    customerId: apiUser.customerId || null,
    tenantName: isPlatformAdmin ? 'NovaHub Platform' : (apiUser.clientTenant?.name || 'Nova Hub'),
    permissions: mergedPermissions,
    platformPermissions: Array.isArray(apiUser.platformPermissions)
      ? apiUser.platformPermissions.map((permission: unknown) => String(permission))
      : [],
    enabledModules: apiUser.enabledModules || [],
    auditWorkspaceEnabled: Boolean(apiUser.auditWorkspaceEnabled),
    moduleAccessPolicies: apiUser.moduleAccessPolicies && typeof apiUser.moduleAccessPolicies === 'object'
      ? apiUser.moduleAccessPolicies as ModuleViewPolicies
      : undefined,
    roleModuleAccessPolicies: apiUser.roleModuleAccessPolicies && typeof apiUser.roleModuleAccessPolicies === 'object'
      ? apiUser.roleModuleAccessPolicies as ModuleViewPolicies
      : undefined,
    isPlatformAdmin,
    isPlatformSupportAgent,
    isTenantUser: !isPlatformAdmin && !isPlatformSupportAgent,
    isTenantAdmin: resolveTenantAdminIdentity(apiUser, {
      role,
      userType,
      isPlatformAdmin,
      isPlatformSupportAgent,
    }),
    managerMode: Boolean(apiUser.managerMode),
    managerCanAdminBranch: apiUser.managerCanAdminBranch === true,
    managerFullBranchAccess: apiUser.managerFullBranchAccess === true,
    managerEnabledModules: Array.isArray(apiUser.managerEnabledModules)
      ? apiUser.managerEnabledModules.map((module: unknown) => String(module).toUpperCase())
      : undefined,
    managerCanViewInventoryCost: apiUser.managerCanViewInventoryCost === true,
    managerCanEdit: Boolean(apiUser.managerCanEdit),
    branchIds: apiUser.branchIds || apiUser.branchAccess?.map((b: any) => b.id) || undefined,
    employee: apiUser.employee
      ? {
          id: apiUser.employee.id,
          employeeNumber: apiUser.employee.employeeNumber,
          firstName: apiUser.employee.firstName,
          lastName: apiUser.employee.lastName,
          isSeller: apiUser.employee.isSeller === true,
          employmentStatus: apiUser.employee.employmentStatus,
          clientTenantId: apiUser.employee.clientTenantId,
        }
      : null,
    sessionBranding,
    themeSettings: apiUser.themeSettings || null,
    clientTenant: apiUser.clientTenant
      ? {
          name: apiUser.clientTenant.name,
          businessType: apiUser.clientTenant.businessType,
          timeZone: apiUser.clientTenant.timeZone,
          expiresAt: apiUser.clientTenant.expiresAt ?? null,
          isActive: apiUser.clientTenant.isActive,
          plan: apiUser.clientTenant.plan,
          logo: apiUser.clientTenant.logo,
        }
      : null,
  };
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [sessionStartVersion, setSessionStartVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [userBranches, setUserBranches] = useState<BranchInfo[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null);
  const profileRefreshAtRef = React.useRef(0);

  React.useEffect(() => {
    if (window.location.pathname === '/landing') return;
    const remembered = isLoading ? getRememberedSessionBranding() : {};
    const workspaceName = user?.sessionBranding?.name
      || user?.clientTenant?.name
      || user?.tenantName
      || remembered.name
      || 'NovaHub ERP';
    document.title = workspaceName;
  }, [isLoading, user?.sessionBranding?.name, user?.clientTenant?.name, user?.tenantName]);

  React.useEffect(() => {
    const handleExternalLogout = (event: StorageEvent) => {
      if (event.key !== 'nh-auth-token' || event.newValue !== null) return;
      clearClientSessionState();
      resetNavigationState();
      setUser(null);
      setUserBranches([]);
      setSelectedBranchId(null);
    };

    window.addEventListener('storage', handleExternalLogout);
    return () => window.removeEventListener('storage', handleExternalLogout);
  }, []);

  const fetchBranches = useCallback(async () => {
    setUserBranches([]);
    setSelectedBranchId(null);
    try {
      const res = await api.get<any>('/auth/me/branches');
      const list = Array.isArray(res) ? res : Array.isArray((res as any)?.data) ? (res as any).data : [];
      const mapped = list.map((b: any) => ({ id: b.id, name: b.name, code: b.code, location: b.location }));
      setUserBranches(mapped);
      if (mapped.length === 1) {
        setSelectedBranchId(mapped[0].id);
      }
    } catch {
      setUserBranches([]);
      setSelectedBranchId(null);
    }
  }, []);

  const isAuthenticated = user !== null;

  const refreshProfile = useCallback(async (options: { force?: boolean } = {}) => {
    if (!user || !localStorage.getItem('nh-auth-token')) return;
    const now = Date.now();
    // A role/department change should be visible quickly without turning every
    // focus event into a burst of profile requests.
    if (!options.force && now - profileRefreshAtRef.current < 15_000) return;
    profileRefreshAtRef.current = now;
    try {
      const response = await api.get<any>('/auth/profile');
      rememberSessionBranding(response);
      setUser(createUserObject(response));
    } catch (error) {
      profileRefreshAtRef.current = 0;
      throw error;
    }
  }, [user]);

  React.useEffect(() => {
    const refreshOnResume = () => {
      if (document.visibilityState !== 'visible') return;
      void refreshProfile().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', refreshOnResume);
    window.addEventListener('focus', refreshOnResume);
    return () => {
      document.removeEventListener('visibilitychange', refreshOnResume);
      window.removeEventListener('focus', refreshOnResume);
    };
  }, [refreshProfile]);

  // Restore session from localStorage on mount
  React.useEffect(() => {
    const restoreSession = async () => {
      try {
        // A hard refresh can leave persisted UI/cache state from a previous
        // identity. Keep only the token long enough to validate it again.
        clearClientSessionState({ preserveAuthToken: true, preserveImpersonation: true, preserveSessionBranding: true });
        setUserBranches([]);
        setSelectedBranchId(null);
        const token = localStorage.getItem('nh-auth-token');
        if (!token) {
          setIsLoading(false);
          return;
        }

        if (isLegacyAuthToken(token)) {
          localStorage.removeItem('nh-auth-token');
          setIsLoading(false);
          return;
        }

        try {
          const me = await api.get<any>('/auth/profile');
          rememberSessionBranding(me);
          const restoredUser = createUserObject(me);
          setUser(restoredUser);
          if (restoredUser.userType !== 'customer_portal' && !restoredUser.isPlatformSupportAgent) fetchBranches();
        } catch {
          // Backward compatibility with backends that still use switch-context for session restore.
          const payload = JSON.parse(atob(token.split('.')[1]));
          const userId = payload.sub;
          if (!userId) {
            localStorage.removeItem('nh-auth-token');
            setIsLoading(false);
            return;
          }
          const response = await api.post<{ access_token: string; user: any }>('/auth/switch-context', { userId });
          storeAuthToken(response.access_token);
          rememberSessionBranding(response.user);
          const restoredUser = createUserObject(response.user);
          setUser(restoredUser);
          if (restoredUser.userType !== 'customer_portal' && !restoredUser.isPlatformSupportAgent) fetchBranches();
        }
      } catch (error) {
        console.error('Error restoring session:', error);
        localStorage.removeItem('nh-auth-token');
      } finally {
        setIsLoading(false);
      }
    };

    restoreSession();
  }, []);

  const hasAccess = useCallback((module: string): boolean => {
    if (!user) return false;
    const managerCanAdminBranch = Boolean(user.managerMode && user.managerCanAdminBranch);
    if (!user.isPlatformAdmin && !user.isTenantAdmin && !managerCanAdminBranch && !canAccessModuleShell(user.moduleAccessPolicies, module)) return false;

    // Audit is a separate tenant surface. The legacy AUDIT_LOGS permission
    // remains available for configuration logs, but it must not implicitly
    // expose the 16-module Audit workspace to every ERP tenant.
    if (module === 'auditoria' && !user.isPlatformAdmin) return Boolean(user.auditWorkspaceEnabled);

    if (module === 'fuerza-comercial') {
      return user.isPlatformAdmin ? user.role === 'superadmin' : tenantAdminHasModuleEnabled(user, 'FORCE_SALES');
    }
    if (!user.isPlatformAdmin && !user.isTenantAdmin && !managerCanAdminBranch && !canAccessModuleShell(user.moduleAccessPolicies, module)) return false;

    // Platform Admins (SuperAdmin, Partner) don't have ERP modules, only platform control modules.
    if (user.isPlatformAdmin) {
      if (user.role === 'platform_quote_user') {
        if (module === 'suscripciones') return user.platformPermissions.includes('PLATFORM_QUOTES');
        return false;
      }
      if (module === 'guia-implementacion') return user.role === 'superadmin';
      // La consola de SuperAdmin expone la auditoría como vista propia; no
      // debe conservar el módulo general de Configuración ni sus subpáginas.
      if (module === 'configuracion') return false;
      const platformModules = [
        'dashboard', 'suscripciones', 'tenant-admin', 'notificaciones',
        'centro-capacitacion', 'soporte-tecnico', 'asesoria-legal', 'novachat',
        'qa-console', 'fuerza-comercial',
        'auditoria', 'platform-users',
      ];
      const platformConfigurationModules = [
        'CONFIGURATION', 'CONFIG_COMPANY', 'CONFIG_BRANDING', 'CONFIG_PDF',
        'CONFIG_SECURITY', 'CONFIG_ROLES', 'CONFIG_USERS', 'CONFIG_CURRENCY',
        'CONFIG_DOMAINS', 'CONFIG_DEPARTMENTS', 'CONFIG_NOVA_PULSE', 'AUDIT_LOGS',
      ];
      if (module === 'qa-console') return user.role === 'superadmin';
      if (platformConfigurationModules.includes(String(module).toUpperCase())) return true;
      return platformModules.includes(module);
    }

    // Módulos solo para admin
    const adminOnlyModules = ['schema'];
    if (adminOnlyModules.includes(module) && !user.isTenantAdmin) return false;

    // 1. Verificar si el módulo está habilitado para el tenant (Suscripción)
    // Algunos módulos de sistema siempre están activos
    const coreModules = [
      'configuracion', 'suscripciones', 'notificaciones',
      'auditoria',
    ];
    const moduleEnumMap: Record<string, string> = {
      'ventas': 'SALES',
      'restaurante': 'RESTAURANT',
      'hospedaje': 'HOTEL',
      'tracking': 'TRACKING',
      'intl-imports': 'IMPORT_INTL',
      'compras': 'PURCHASES',
      'inventario': 'INVENTORY',
      'finanzas': 'FINANCIAL',
      'rh': 'HR',
      'proyectos': 'PROJECTS',
      'clientes': 'CLIENTS',
      'proveedores': 'PROVIDERS',
      'herramientas': 'TOOLS',
      'actividades': 'ACTIVITIES',
      'organizacion': 'ORGANIZATION',
      'marketing': 'MARKETING',
      'flota': 'FLEET',
      'asana': 'ASANA',
      'tickets': 'TOOLS',
      'documentos': 'DOCUMENTS',
      'notificaciones': 'NOTIFICATIONS',
      'reportes': 'REPORTS',
      'contabilidad': 'ACCOUNTING',
      'financiamiento-pyme': 'FINANCING',
      'asesoria-legal': 'LEGAL',
      'centro-capacitacion': 'HR_TRAINING',
      'soporte-tecnico': 'SUPPORT_TECH',
      'novachat': 'NOVACHAT',
      'fuerza-comercial': 'FORCE_SALES',
      'roles': 'CONFIG_ROLES',
      'usuarios': 'CONFIG_USERS',
      'configuracion': 'CONFIGURATION',
      'suscripciones': 'MY_COMPANY',
      'auditoria': 'AUDIT_LOGS',
    };
    const moduleGroupMap: Record<string, string[]> = {
      ventas: [
        'SALES', 'CLIENTS',
        'SALES_CLIENTS', 'SALES_QUOTES', 'SALES_LEADS', 'SALES_ORDERS', 'SALES_INVOICES',
        'SALES_RECURRING', 'SALES_RETURNS', 'SALES_CREDIT_NOTES', 'SALES_PAYMENTS', 'RETAIL_POS', 'SALES_POS',
        'SALES_PRICE_LISTS', 'RETAIL_CASH_CONTROL',
      ],
       restaurante: ['RESTAURANT', 'RESTAURANT_SALON', 'RESTAURANT_ORDERS', 'RESTAURANT_MENU', 'RESTAURANT_KITCHEN', 'RESTAURANT_REPORTS'],
      hospedaje: ['HOTEL', 'HOTEL_ROOMS', 'HOTEL_RESERVATIONS'],
      tracking: ['TRACKING', 'TRACKING_TRANSIT', 'TRACKING_RECEPTION', 'TRACKING_BATCHES', 'TRACKING_PACKAGES', 'TRACKING_RECONCILIATION', 'TRACKING_BILLING', 'TRACKING_CONFIG'],
      'intl-imports': ['IMPORT_INTL', 'IMPORT_INTL_ORIGIN', 'IMPORT_INTL_CONTAINERS', 'IMPORT_INTL_CUSTOMS', 'IMPORT_INTL_CONFIG', 'TRACKING', 'TRACKING_TRANSIT'],
      compras: [
        'PURCHASES', 'PROVIDERS',
        'PURCHASES_PROVIDERS', 'PURCHASES_REQUESTS', 'PURCHASES_EXPENSES', 'PURCHASES_EXPENSES_REC',
        'PURCHASES_ORDERS', 'PURCHASES_RECEIPTS',
        'PURCHASES_INVOICES_REC', 'PURCHASES_RETURNS', 'PURCHASES_PAYMENTS',
      ],
      inventario: [
        'INVENTORY',
        'INVENTORY_PRODUCTS', 'INVENTORY_WAREHOUSES', 'INVENTORY_TRANSFERS',
        'INVENTORY_ADJUSTMENTS', 'INVENTORY_SERVICES', 'INVENTORY_ATTRIBUTES',
        'INVENTORY_AUDITS', 'INVENTORY_LOSSES', 'INVENTORY_ASSETS', 'INVENTORY_CONFIG',
        'INVENTORY_MOVEMENTS',
      ],
      finanzas: [
        'FINANCIAL', 'FINANCIAL_BANK',
        'FINANCIAL_INCOMES', 'FINANCIAL_EXPENSES', 'FINANCIAL_EXPENSES_REC', 'FINANCIAL_BALANCE', 'FINANCIAL_DASHBOARD',
        'FINANCIAL_RECEIVABLES', 'FINANCIAL_PAYABLES', 'FINANCIAL_CALENDAR', 'FINANCIAL_ANALYSIS', 'FINANCIAL_LOSSES',
        'FINANCIAL_INCOMES_REC', 'FINANCIAL_ACCOUNTS', 'FINANCIAL_JOURNAL', 'FINANCIAL_LEDGER', 'FINANCIAL_BUDGET', 'FINANCIAL_REPORTS',
      ],
      actividades: [
        'ACTIVITIES',
        'ACTIVITIES_TASKS', 'ACTIVITIES_EVENTS', 'ACTIVITIES_REMINDERS', 'ACTIVITIES_LOGS', 'ACTIVITIES_CALENDAR', 'ACTIVITIES_MEETINGS',
      ],
      organizacion: [
        'ORGANIZATION',
        'ORGANIZATION_CALENDAR', 'ORGANIZATION_SHARED', 'ORGANIZATION_SETTINGS', 'ORGANIZATION_TEAM',
      ],
      marketing: [
        'MARKETING',
        'MARKETING_OVERVIEW', 'MARKETING_CLIENTS', 'MARKETING_CAMPAIGNS', 'MARKETING_CONTENT',
        'MARKETING_APPROVALS', 'MARKETING_ASSETS', 'MARKETING_ANALYTICS', 'MARKETING_SETTINGS',
      ],
      flota: ['FLEET', 'FLEET_VEHICLES', 'FLEET_RATES', 'FLEET_SETTINGS', 'FLEET_COSTS', 'FLEET_REMISSION', 'FLEET_REPORTS'],
      asana: ['ASANA', 'ASANA_TASKS'],
      proyectos: [
        'PROJECTS', 'PROYECTOS',
        'PROJECTS_LIST', 'PROJECTS_TASKS', 'PROJECTS_MILESTONES', 'PROJECTS_QUOTATIONS', 'PROJECTS_EXPENSES', 'PROJECTS_DOCUMENTS', 'PROJECTS_TIME', 'PROJECTS_PROGRESS',
      ],
      documentos: [
        'DOCUMENTS',
        'DOCUMENTS_FILES', 'DOCUMENTS_CONTRACTS', 'DOCUMENTS_INVOICES', 'DOCUMENTS_REPORTS', 'DOCUMENTS_FOLDERS', 'DOCUMENTS_STORAGE_PLANS',
      ],
      notificaciones: [
        'NOTIFICATIONS',
        'NOTIFICATIONS_ALERTS', 'NOTIFICATIONS_MESSAGES', 'NOTIFICATIONS_PUSH',
      ],
      reportes: [
        'REPORTS',
        'REPORTS_SALES', 'REPORTS_PURCHASES', 'REPORTS_FINANCIAL', 'REPORTS_INVENTORY', 'REPORTS_CLIENTS', 'REPORTS_PROVIDERS', 'REPORTS_HR',
      ],
      tickets: [
        'TICKETS', 'TICKETS_LIST', 'TICKETS_KNOWLEDGE_BASE', 'TICKETS_AGENTS',
      ],
      contabilidad: [
        'ACCOUNTING',
        'ACCOUNTING_CHART', 'ACCOUNTING_JOURNAL', 'ACCOUNTING_RECEIVABLES', 'ACCOUNTING_PAYABLES', 'ACCOUNTING_HR_PAYMENT_REQUESTS', 'ACCOUNTING_TRIAL_BALANCE',
        'ACCOUNTING_PROFIT_LOSS', 'ACCOUNTING_BALANCE_SHEET', 'ACCOUNTING_CASH_FLOW',
        'ACCOUNTING_LEDGER', 'ACCOUNTING_EXCHANGE_DIFFERENCES', 'ACCOUNTING_EQUITY', 'ACCOUNTING_ASSETS',
        'ACCOUNTING_RECONCILIATION', 'ACCOUNTING_PERIODS', 'ACCOUNTING_FISCAL',
        'ACCOUNTING_INVOICE_AUDIT', 'ACCOUNTING_BUDGET', 'ACCOUNTING_EXPENSE_CATEGORIES', 'ACCOUNTING_CONFIG',
      ],
      clientes: ['SALES', 'CLIENTS', 'SALES_CLIENTS'],
      proveedores: ['PURCHASES', 'PROVIDERS', 'PURCHASES_PROVIDERS'],
      'financiamiento-pyme': ['FINANCING', 'FINANCING_APPLICATIONS', 'FINANCING_CALCULATOR'],
      'asesoria-legal': ['LEGAL'],
      'centro-capacitacion': ['HR_TRAINING', 'TRAINING'],
      'soporte-tecnico': ['SUPPORT_TECH', 'SUPPORT'],
      'novachat': ['NOVACHAT'],
      'fuerza-comercial': ['FORCE_SALES'],
    };

    const backendModuleName = moduleEnumMap[module] || module.toUpperCase();
    const isAdminControlModule = adminOnlyModules.includes(module) && user.isTenantAdmin;
    const groupModules = moduleGroupMap[module] || [];
    
    // Las vistas granulares heredan el módulo padre sin confundir raíces independientes.
    const subscriptionCandidates = tenantPermissionSubscriptionCandidates(backendModuleName);
    const tenantEnabledModules = user.managerMode && Array.isArray(user.managerEnabledModules)
      ? user.managerEnabledModules
      : user.enabledModules;
    const cashViewHasSalesScope = ['RETAIL_POS', 'RETAIL_CASH_CONTROL'].includes(backendModuleName)
      && tenantEnabledModules.some((candidate) => isEnterpriseModuleInFamily(candidate, 'SALES'));
    const hasHrSubscriptionScope = backendModuleName === 'HR'
      && tenantEnabledModules.some((candidate) => isEnterpriseModuleInFamily(candidate, 'HR'));
    const isSubscribed = (user.managerMode
      ? managerCanAdminBranch && coreModules.includes(module)
      : coreModules.includes(module))
      || (!user.managerMode && isAdminControlModule)
      || cashViewHasSalesScope
      || hasHrSubscriptionScope
      || subscriptionCandidates.some((candidate) => tenantEnabledModules.includes(candidate))
      || groupModules.some(m => tenantEnabledModules.includes(m));
    
    if (!isSubscribed) return false;

    if (user.managerMode) {
      if (user.managerFullBranchAccess) return true;
      const requestedModule = backendModuleName.toUpperCase();
      const childParent = SIDEBAR_PERMISSION_SUBMODULES.find((item) => item.id === requestedModule)?.parent;
      const childViews = SIDEBAR_PERMISSION_SUBMODULES
        .filter((item) => item.parent === requestedModule)
        .map((item) => item.id);
      const relatedModules = [
        backendModuleName,
        childParent || '',
        ...childViews,
        ...(LEGACY_VIEW_PERMISSION_ALIASES[requestedModule] || []),
        ...(SIDEBAR_PERMISSION_PARENT_ALIASES[requestedModule] || []),
      ];
      return managerBranchCanReadView(user.permissions, module, relatedModules);
    }

    // El ADMIN tiene todas las acciones, pero únicamente dentro de los
    // módulos habilitados para su empresa.
    if (user.isTenantAdmin) return true;

    // 2. Verificar permisos del Rol
    const permissions = Array.isArray(user.permissions) ? user.permissions : [];
    const directPermission = permissions.find((p) => p.module.toUpperCase() === module.toUpperCase())
      || permissions.find((p) => p.module.toUpperCase() === backendModuleName.toUpperCase())
      // Las rutas antiguas pueden pedir el nombre del contenedor (Clientes,
      // Proveedores, POS, etc.) mientras el rol solo conserva la vista hija.
      // Una fila canónica falsa sigue teniendo prioridad sobre estos aliases.
      || (LEGACY_VIEW_PERMISSION_ALIASES[backendModuleName] || [])
        .map((alias) => permissions.find((p) => p.module.toUpperCase() === alias.toUpperCase()))
        .find((permission) => permission?.canView === true);
    // Si existe una fila explícita para la vista, esa fila es la autoridad.
    // Así, desactivar un hijo no queda anulado por el permiso del módulo padre.
    if (directPermission?.canView === true) return true;
    // La matriz de roles conserva también la fila del padre. En un rol
    // granular esa fila puede quedar en falso porque solo se habilitó uno de
    // sus hijos; no debe ocultar el shell que contiene al hijo permitido.
    // Para una vista hija, en cambio, la fila explícita falsa sigue siendo
    // una denegación fuerte y no se continúa con la herencia.
    const isParentModuleRequest = SIDEBAR_PERMISSION_PARENT_MODULE_IDS.has(backendModuleName.toUpperCase())
      || !SIDEBAR_PERMISSION_MODULE_IDS.has(String(module).toUpperCase());
    if (directPermission && !isParentModuleRequest) return false;

    const parentAliases = SIDEBAR_PERMISSION_PARENT_ALIASES[backendModuleName] || [];
    if (permissions.some((permission) =>
      parentAliases.includes(String(permission.module || '').toUpperCase()) && permission.canView
    )) return true;

    // A granular role may omit the parent row while still granting access to
    // one or more views inside the module; that is enough to render the shell.
    return permissions.some((permission) => {
      const key = permission.module.toUpperCase();
      return SIDEBAR_PERMISSION_MODULE_IDS.has(key)
        && isEnterpriseModuleInFamily(key, backendModuleName)
        && permission.canView;
    });
  }, [user]);

  const canPerform = useCallback((module: string, action: PermissionAction): boolean => {
    if (!user) return false;
    const normalizedModule = String(module || '');
    const upperModule = normalizedModule.toUpperCase();
    const managerCanAdminBranch = Boolean(user.managerMode && user.managerCanAdminBranch);
    const moduleScope = user.managerMode && Array.isArray(user.managerEnabledModules)
      ? user.managerEnabledModules
      : user.enabledModules || [];
    const hrTrainingWithinHr = upperModule === 'HR_TRAINING'
      && moduleScope.some((candidate) => isEnterpriseModuleInFamily(candidate, 'HR'));
    if (!user.isPlatformAdmin && !user.isTenantAdmin && !managerCanAdminBranch && !canAccessModuleView(user.moduleAccessPolicies, module)) return false;
    if (user.managerMode && !tenantAdminHasModuleEnabled(user, module) && !hrTrainingWithinHr) return false;
    if (user.managerMode && user.managerFullBranchAccess) {
      if (action !== 'viewCost') return tenantAdminHasModuleEnabled(user, module);
      const inventoryCostModules = new Set([
        'INVENTORY',
        'INVENTORY_PRODUCTS',
        'INVENTORY_SERVICES',
        'INVENTORY_MOVEMENTS',
        'INVENTORY_ASSETS',
        'INVENTORY_LOSSES',
        'INVENTORY_ADJUSTMENTS',
      ]);
      return user.managerCanViewInventoryCost === true
        && inventoryCostModules.has(String(module || '').toUpperCase())
        && tenantAdminHasModuleEnabled(user, module);
    }
    if (user.managerMode && action === 'viewCost') {
      const inventoryCostModules = new Set([
        'INVENTORY', 'INVENTORY_PRODUCTS', 'INVENTORY_SERVICES',
        'INVENTORY_MOVEMENTS', 'INVENTORY_ASSETS', 'INVENTORY_LOSSES', 'INVENTORY_ADJUSTMENTS',
      ]);
      return user.managerCanViewInventoryCost === true
        && inventoryCostModules.has(upperModule)
        && tenantAdminHasModuleEnabled(user, module);
    }
    // El administrador de la empresa tiene todas las acciones de los módulos
    // habilitados, incluidos permisos de flujo nuevos.
    if (user.isTenantAdmin) return tenantAdminHasModuleEnabled(user, module) || hrTrainingWithinHr;
    if (user.isPlatformAdmin) return hasAccess(module);

    const permissions = Array.isArray(user.permissions) ? user.permissions : [];
    const parentByGranularPrefix: Record<string, string> = {
      'PURCHASES_': 'PURCHASES',
      'SALES_': 'SALES',
      'RESTAURANT_': 'RESTAURANT',
      'HOTEL_': 'HOTEL',
      'INVENTORY_': 'INVENTORY',
      'FINANCIAL_': 'FINANCIAL',
      'HR_': 'HR',
      'NOTIFICATIONS_': 'NOTIFICATIONS',
      'REPORTS_': 'REPORTS',
      'DOCUMENTS_': 'DOCUMENTS',
      'ACTIVITIES_': 'ACTIVITIES',
      'ORGANIZATION_': 'ORGANIZATION',
      'MARKETING_': 'MARKETING',
      'FLEET_': 'FLEET',
      'ASANA_': 'ASANA',
      'PROVIDERS_': 'PROVIDERS',
      'CLIENTS_': 'CLIENTS',
      'PROJECTS_': 'PROJECTS',
      'ACCOUNTING_': 'ACCOUNTING',
      'CONFIG_': 'CONFIGURATION',
      'MY_COMPANY_': 'MY_COMPANY',
      'LEGAL_': 'LEGAL',
      'IMPORT_INTL_': 'IMPORT_INTL',
    };

    const findPermission = (moduleName: string) => permissions.find(
      (p) => String(p.module || '').toUpperCase() === String(moduleName || '').toUpperCase(),
    );

    let permission = findPermission(normalizedModule);
    if (!permission) {
      const legacyModules = LEGACY_VIEW_PERMISSION_ALIASES[upperModule] || [];
      permission = legacyModules.map(findPermission).find(Boolean);
    }
    if (!permission) {
      const parentAlias = Object.entries(SIDEBAR_PERMISSION_PARENT_ALIASES)
        .find(([, aliases]) => aliases.includes(upperModule))?.[0];
      if (parentAlias) permission = findPermission(parentAlias);
    }
    if (!permission) {
      const moduleEnumMap: Record<string, string> = {
        'inventario': 'INVENTORY',
        'ventas': 'SALES',
        'compras': 'PURCHASES',
        'finanzas': 'FINANCIAL',
        'rh': 'HR',
        'proyectos': 'PROJECTS',
        'clientes': 'CLIENTS',
        'proveedores': 'PROVIDERS',
        'herramientas': 'TOOLS',
        'actividades': 'ACTIVITIES',
        'organizacion': 'ORGANIZATION',
        'marketing': 'MARKETING',
        'flota': 'FLEET',
        'asana': 'ASANA',
        'documentos': 'DOCUMENTS',
      'notificaciones': 'NOTIFICATIONS',
      'reportes': 'REPORTS',
      'tickets': 'TICKETS',
      'contabilidad': 'ACCOUNTING',
      'roles': 'CONFIG_ROLES',
      'usuarios': 'CONFIG_USERS',
      'configuracion': 'CONFIGURATION',
      'suscripciones': 'SUBSCRIPTIONS',
      'qa-console': 'QA_CONSOLE',
        'financiamiento-pyme': 'FINANCING',
        'asesoria-legal': 'LEGAL',
        'centro-capacitacion': 'HR_TRAINING',
        'soporte-tecnico': 'SUPPORT_TECH',
        'novachat': 'NOVACHAT',
      'fuerza-comercial': 'FORCE_SALES',
        'auditoria': 'AUDIT_LOGS',
        'intl-imports': 'IMPORT_INTL',
      };
      const mappedModule = Object.entries(moduleEnumMap).find(([, v]) => v === normalizedModule)?.[0];
      if (mappedModule) permission = findPermission(mappedModule);
      if (!permission && !isEnterpriseModuleRoot(upperModule)) {
        const parentModule = Object.entries(parentByGranularPrefix).find(([prefix]) => upperModule.startsWith(prefix))?.[1];
        if (parentModule) permission = findPermission(parentModule);
      }
    }

    // Facturación por Caja y Control de Caja son vistas de Ventas. Algunos
    // roles antiguos guardan la fila técnica RETAIL_POS/RETAIL_CASH_CONTROL
    // en falso aunque el permiso padre SALES esté activo; para entrar a la
    // vista de lectura debe prevalecer el módulo padre. Las acciones de
    // operación (cobrar, cerrar, administrar, etc.) siguen usando la fila
    // específica y no heredan este atajo.
    if (action === 'view'
      && ['RETAIL_POS', 'RETAIL_CASH_CONTROL'].includes(upperModule)
      && !permission?.canView) {
      const salesPermission = findPermission('SALES');
      if (salesPermission?.canView === true) permission = salesPermission;
    }
    if (!permission) return false;
    if (upperModule === 'SALES_INVOICES' && action === 'pay') {
      const invoicePermission = findPermission('SALES_INVOICES');
      const invoicePayWasSet = invoicePermission && (
        Object.prototype.hasOwnProperty.call(invoicePermission, 'pay')
        || Object.prototype.hasOwnProperty.call(invoicePermission, 'canPay')
      );
      if (invoicePayWasSet) return approvalActionValue(invoicePermission, 'pay', 'SALES_INVOICES');
      const legacyPaymentsPermission = findPermission('SALES_PAYMENTS');
      return legacyPaymentsPermission
        ? approvalActionValue(legacyPaymentsPermission, 'pay', 'SALES_PAYMENTS')
        : false;
    }
    if (upperModule === 'SALES_INVOICES' && [
      'createPaymentLink', 'reconcilePaymentLink', 'cancelPaymentLink',
      'createAppToAppPayment', 'reconcileAppToAppPayment',
    ].includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    if (action === 'deactivate' || action === 'archive') {
      return approvalActionValue(permission, action, upperModule);
    }
    if (action === 'manage') return permission.canManage === true;
    if ((upperModule === 'PURCHASES_REQUESTS' && ['submit', 'approve', 'cancel', 'reject', 'convert'].includes(action))
      || (upperModule.startsWith('PURCHASES_') && ['submit', 'pay', 'cancel', 'cancelInvoice', 'reject', 'receive', 'retryInventory', 'registerInvoice', 'issue', 'apply', 'void', 'pause', 'resume'].includes(action))) {
      return approvalActionValue(permission, action, upperModule);
    }
    if (upperModule === 'INVENTORY_AUDITS' && ['start', 'close', 'approve', 'reopen', 'cancel'].includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    const trackingActions: Record<string, string[]> = {
      TRACKING_TRANSIT: ['lookup', 'sync', 'registerEvent'],
      TRACKING_RECEPTION: ['receive'],
      TRACKING_PACKAGES: ['import'],
      TRACKING_BATCHES: ['confirm'],
      TRACKING_RECONCILIATION: ['confirm'],
      TRACKING_BILLING: ['bill', 'deliver', 'send', 'issue', 'cancel'],
    };
    if (trackingActions[upperModule]?.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    const intlImportActions: Record<string, string[]> = {
      IMPORT_INTL_ORIGIN: ['registerEvent', 'deliver', 'cancel'],
      IMPORT_INTL_CONTAINERS: ['assignPackages', 'unassignPackages', 'movePackages', 'consolidate', 'dispatch', 'sendToCustoms', 'cancel'],
      IMPORT_INTL_CUSTOMS: ['addExpense', 'close'],
    };
    if (intlImportActions[upperModule]?.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    // Aprobar la anulación de una orden exige la casilla marcada.
    if ((action === 'approveCancellation' || action === 'rejectCancellation') && (upperModule === 'SALES_ORDERS' || upperModule === 'PURCHASES_ORDERS')) {
      return (permission as any)[action] === true || (permission as any)[action === 'approveCancellation' ? 'canApproveCancellation' : 'canRejectCancellation'] === true;
    }
    const accountingActions: Record<string, string[]> = {
      ACCOUNTING_JOURNAL: ['post', 'void'],
      ACCOUNTING_HR_PAYMENT_REQUESTS: ['reject', 'pay'],
      ACCOUNTING_EXCHANGE_DIFFERENCES: ['saveRun', 'createJournal', 'post', 'createReversal'],
      ACCOUNTING_ASSETS: ['generateProjection', 'processDepreciation'],
      ACCOUNTING_RECONCILIATION: ['updateBalance', 'autoMatch', 'addMovement', 'editMovement', 'matchMovement', 'complete'],
      ACCOUNTING_PERIODS: ['close', 'reopen', 'lock'],
      ACCOUNTING_INVOICE_AUDIT: ['audit', 'sendToCorrect', 'cancelInvoice', 'reissueInvoice', 'approveCancellation', 'rejectCancellation'],
    };
    if (accountingActions[upperModule]?.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    const hrActions: Record<string, string[]> = {
      HR_EMPLOYEES: ['submit', 'approve', 'reject'],
      HR_PAYROLL: ['process', 'requestPayment'],
      HR_LEAVES: ['approve', 'reject'],
      HR_TRAINING: ['enroll', 'start', 'complete', 'completeEnrollment', 'cancel', 'requestPayment'],
      HR_BENEFITS: ['assign', 'requestPayment'],
    };
    if (hrActions[upperModule]?.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    const financingActions: Record<string, string[]> = {
      FINANCING: ['startReview', 'approve', 'reject', 'disburse', 'reopen'],
      FINANCING_APPLICATIONS: ['addDocument', 'addNote'],
    };
    if (financingActions[upperModule]?.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    const forceSalesActions = [
      'export',
      'importProspects', 'updateProspect', 'changeStage', 'registerVisit', 'discardProspect', 'assignProspect',
      'attachEvidence', 'manageConsent', 'createRoute', 'editRoute', 'assignRoute', 'changeRouteStatus',
      'completeRouteStop', 'updatePresence', 'hidePresence', 'configureLocation',
      'useVisitsMode', 'useProspectingMode', 'useDeliveryMode',
    ];
    if (upperModule === 'FORCE_SALES' && forceSalesActions.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    const activitiesActions = [
      'startTask', 'returnTaskToPending', 'submit', 'complete', 'approve', 'reject', 'claim', 'reassign',
      'manageSubtasks', 'startTimeTracking', 'stopTimeTracking', 'addManualTimeEntry', 'cancel',
      'manageGuests', 'sendInvitations', 'scheduleMeeting', 'changeStatus',
    ];
    if (upperModule.startsWith('ACTIVITIES_') && activitiesActions.includes(action)) {
      return approvalActionValue(permission, action, upperModule);
    }
    if (permission.canManage === true) return true;
    const legacyActionAllowed = (permission as any)[`can${action.charAt(0).toUpperCase()}${action.slice(1)}`] === true;
    switch (action) {
      case 'viewCost': return permission.canViewCost === true || legacyActionAllowed;
      case 'viewOtherLocations': return permission.viewOtherLocations === true || legacyActionAllowed;
      case 'view': return permission.canView;
      case 'create': return permission.canCreate;
      case 'edit': return permission.canEdit;
      case 'delete': return permission.canDelete || permission.canDeactivate || permission.canCancel || legacyActionAllowed;
      case 'import': return permission.canImport;
      case 'export': return permission.canExport;
      case 'closeByException':
      case 'reopenContainer':
        // Cierre excepcional y reapertura exigen un permiso explicito:
        // caer en el `default` los haria heredables desde `edit`.
        return legacyActionAllowed;
      default:
        if (DELETE_COMPATIBLE_ACTIONS.includes(action)) return permission.canDelete || permission.canDeactivate || permission.canCancel || legacyActionAllowed;
        if (EXPORT_COMPATIBLE_ACTIONS.includes(action)) return permission.canExport;
        if (APPROVAL_COMPATIBLE_ACTIONS.includes(action)) {
          return approvalActionValue(permission, action, upperModule);
        }
        if (CREATE_COMPATIBLE_ACTIONS.includes(action)) return permission.canCreate || legacyActionAllowed;
        return permission.canEdit || legacyActionAllowed;
    }
  }, [user, hasAccess]);

  const login = useCallback(async (email: string, password: string) => {
    try {
      // Do not let a new login reuse any in-memory query, request or local
      // tenant state from the previous identity.
      clearClientSessionState();
      setUser(null);
      setUserBranches([]);
      setSelectedBranchId(null);
      const response = await api.post<{ access_token: string; user: any }>('/auth/login', { email, password });

      resetNavigationState();
      setSessionStartVersion((version) => version + 1);
      storeAuthToken(response.access_token);
      rememberSessionBranding(response.user);
      const loggedInUser = createUserObject(response.user);
      setUser(loggedInUser);
      if (loggedInUser.userType !== 'customer_portal' && !loggedInUser.isPlatformSupportAgent) fetchBranches();
    } catch (error: any) {
      throw new Error(error.message || 'Error al iniciar sesión. Verifica tus credenciales.', { cause: error });
    }
  }, [fetchBranches]);

  const setSession = useCallback((token: string, userData: any) => {
    clearClientSessionState();
    setUser(null);
    setUserBranches([]);
    setSelectedBranchId(null);
    resetNavigationState();
    setSessionStartVersion((version) => version + 1);
    storeAuthToken(token);
    rememberSessionBranding(userData);
    const sessionUser = createUserObject(userData);
    setUser(sessionUser);
    if (sessionUser.userType !== 'customer_portal' && !sessionUser.isPlatformSupportAgent) fetchBranches();
  }, [fetchBranches]);

  const logout = useCallback(() => {
    // El endpoint es best-effort: cerrar la sesión local nunca debe depender
    // de la disponibilidad del backend, pero cuando responde deja trazabilidad.
    void api.post('/auth/logout').catch(() => undefined);
    clearClientSessionState();
    resetNavigationState();
    setUser(null);
    setUserBranches([]);
    setSelectedBranchId(null);
    localStorage.removeItem('nh-auth-token');
    localStorage.removeItem(SESSION_BRANDING_KEY);
    localStorage.removeItem('erp-active-module');
    localStorage.removeItem('erp-active-submodule');
  }, []);

  const switchIdentity = useCallback(async (userId: string) => {
    if (!(import.meta as any).env.DEV) {
      console.warn('switchIdentity is disabled outside development');
      return;
    }
    try {
      // This development-only identity switch must follow the same cache
      // boundary as a normal login, while keeping the current token long
      // enough to authorize the switch-context request.
      clearClientSessionState({ preserveAuthToken: true });
      const response = await api.post<{ access_token: string; user: any }>('/auth/switch-context', { userId });
      window.dispatchEvent(new CustomEvent('auth-session-reset'));
      storeAuthToken(response.access_token);
      rememberSessionBranding(response.user);
      setSessionStartVersion((version) => version + 1);
      localStorage.removeItem('erp-active-module');
      localStorage.removeItem('erp-active-submodule');
      
      setUser(createUserObject(response.user));
      window.location.reload(); // Recargar para asegurar que todos los servicios se reinicien
    } catch (error: any) {
      console.error('Error switching identity:', error);
    }
  }, []);

  const refreshEnabledModules = useCallback(async () => {
    if (!user) return;
    try {
      const profile = await api.get<any>('/auth/profile');
      rememberSessionBranding(profile);
      setUser(createUserObject(profile));
    } catch (error) {
      console.error('Error refreshing enabledModules:', error);
    }
  }, [user?.id, user?.tenantId]);

  // Rehydrate module/view availability when an open tenant session returns to
  // the app, so a SuperAdmin change cannot leave stale navigation visible.
  React.useEffect(() => {
    if (!user?.id || user.isPlatformAdmin || user.isPlatformSupportAgent) return;
    let lastRefreshAt = 0;
    const refreshVisibleSession = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefreshAt < 5000) return;
      lastRefreshAt = Date.now();
      void refreshEnabledModules();
    };
    window.addEventListener('focus', refreshVisibleSession);
    document.addEventListener('visibilitychange', refreshVisibleSession);
    return () => {
      window.removeEventListener('focus', refreshVisibleSession);
      document.removeEventListener('visibilitychange', refreshVisibleSession);
    };
  }, [user?.id, user?.isPlatformAdmin, user?.isPlatformSupportAgent, refreshEnabledModules]);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated, hasAccess, canPerform, login, setSession, logout, switchIdentity, refreshEnabledModules, refreshProfile, sessionStartVersion, isLoading, userBranches, selectedBranchId, setSelectedBranchId }}>
      {isLoading ? (
        <BrandLogoLoader
          logo={getRememberedSessionBranding().logo}
          title={getRememberedSessionBranding().name || 'NovaHub ERP'}
          kind={getRememberedSessionBranding().kind || 'group'}
          description="Cargando tu sesión segura…"
        />
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
