import { useEffect, useState, useRef } from 'react';
import { flushSync } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Bell,
  MessageSquare,
  Menu,
  LogOut,
  Settings as SettingsIcon,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Wallet,
  CircleDollarSign,
  ShoppingCart,
  ChevronDown,
  Check,
  Clock3,
  TrendingUp,
  ArrowLeft,
  FileText,
  Camera,
  Loader2,
  Trash2,
} from 'lucide-react';
import { Input } from './ui/input';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';


import { useAuth, type Module } from '../contexts/AuthContext';
import { api } from '../services/api';
import { storageService } from '../services/storage.service';
import { useNotifications } from '../hooks/useNotifications';
import { useMessageInboxPreview } from '../hooks/useUnreadMessagesCount';
import { messagesService } from '../services/notificaciones.service';
import { supportConversationsService } from '../services/support-conversations.service';
import { updateMessageThread } from './notificaciones/message-thread-cache';
import { navigateToNotification } from '../utils/notificationNavigation';
import { useCurrency } from '../contexts/CurrencyContext';
import { persistThemeMode, readPersistedDarkMode } from '../utils/theme-mode';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { toast } from '@/app/services/toast';
import { classifyApiError } from '@/app/services/api-error';
import { getApiErrorMessage } from '@/app/services/api';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from './ui/dialog';
import { Label } from './ui/label';
import { usersService } from '../services/users.service';
import { Lock } from 'lucide-react';
import { TrialCountdownBanner } from './auth/TrialCountdownBanner';
import { JornadaButton } from './seguimiento/JornadaWidget';
import { getPasswordError } from '../utils/accountValidation';
import { PasswordRequirements } from './PasswordRequirements';
import { useImpersonation } from '../contexts/ImpersonationContext';
import { tenantsService, type TenantBillingInvoice } from '../services/tenants.service';
import { NotificationGroupDetailsDialog } from './notifications/NotificationGroupDetailsDialog';
import type { Message, Notification } from '../types';
import { getCurrencyDecimalPlaces } from '../utils/currency';

interface TopbarProps {
  onMenuClick: () => void;
  onNavigate: (module: Module, subModule?: string) => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

interface ThemeViewTransition {
  finished: Promise<void>;
  skipTransition?: () => void;
}

type ThemeTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ThemeViewTransition;
};

let activeThemeTransition: ThemeViewTransition | null = null;
let requestedDarkMode: boolean | null = null;
let themeChangeVersion = 0;

function getSavedDarkMode() {
  return readPersistedDarkMode();
}

function getAvatarInitials(name?: string) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const initials = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return initials.map((part) => part[0]).join('').toUpperCase();
}

function getOverdueInvoices(invoices?: TenantBillingInvoice[]) {
  const now = Date.now();
  return (invoices || []).filter((invoice) => {
    const status = String(invoice.status || '').toUpperCase();
    const dueDate = invoice.dueDate ? new Date(invoice.dueDate).getTime() : Number.NaN;
    return status !== 'PAID' && Number.isFinite(dueDate) && dueDate < now;
  });
}

function formatInvoiceDate(value?: string | null) {
  if (!value) return 'fecha no disponible';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'fecha no disponible'
    : new Intl.DateTimeFormat('es-NI', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

function formatInvoiceTotal(value?: number | string | null) {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('es-NI', { minimumFractionDigits: getCurrencyDecimalPlaces(), maximumFractionDigits: getCurrencyDecimalPlaces() }).format(amount)
    : null;
}

function getMessageThreadPreview(thread: Message) {
  const latest = thread.messages?.[thread.messages.length - 1];
  const content = String(latest?.content || '').trim();
  if (content) return content;
  const attachments = latest?.attachments || [];
  if (attachments.length === 1) return `📎 ${attachments[0].fileName}`;
  if (attachments.length > 1) return `📎 ${attachments.length} archivos adjuntos`;
  return thread.preview || 'Abre esta conversación para ver los mensajes.';
}

function formatMessageTimestamp(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-NI', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date);
}

function getNotificationDetail(
  notification: { title?: string | null; message?: string | null },
  options: { overdueInvoices?: TenantBillingInvoice[]; billingLoading?: boolean; billingLoaded?: boolean } = {},
) {
  const message = String(notification.message || '').trim();
  const title = String(notification.title || '').trim();

  if (/^facturas vencidas$/i.test(title)) {
    if (options.billingLoading) return 'Cargando el detalle de las facturas vencidas…';
    const overdueInvoices = getOverdueInvoices(options.overdueInvoices);
    if (overdueInvoices.length > 0) {
      return overdueInvoices.map((invoice) => {
        const number = String(invoice.number || invoice.id || 'sin número');
        const total = formatInvoiceTotal(invoice.total);
        return `Factura ${number} · vencida desde ${formatInvoiceDate(invoice.dueDate)}${total ? ` · total ${total}` : ''}`;
      }).join('\n');
    }
    if (options.billingLoaded) return 'No se encontraron facturas vencidas en el estado actual de la suscripción.';
    return 'No se pudo cargar el detalle de las facturas vencidas. Abre Suscripciones para revisarlas.';
  }

  if (message) return message;
  if (/factura/i.test(title)) return 'Revisa el cliente, vencimiento y saldo pendiente de las facturas relacionadas.';
  if (/crédito|credito|nota de crédito|nota de credito/i.test(title)) return 'Revisa el vencimiento, saldo y aplicación del crédito relacionado.';
  if (/suspendida por mora|suspensi[oó]n/i.test(title)) return 'La cuenta requiere atención. Revisa la suscripción y la causa de la suspensión.';
  return 'Abre esta notificación para consultar el detalle.';
}

export function Topbar({ onMenuClick, onNavigate, isCollapsed, onToggleCollapse }: TopbarProps) {
  const { user, logout, hasAccess, canPerform, refreshProfile } = useAuth();
  const canOpenMessages = hasAccess('notificaciones') && canPerform('NOTIFICATIONS_MESSAGES', 'view');
  const { unreadCount: unreadMessagesCount, threads: messageThreads, isLoading: messagesLoading, isError: messagesError } = useMessageInboxPreview(canOpenMessages);
  const queryClient = useQueryClient();
  const authUser = user as (typeof user & { clientTenantId?: string; tenantId?: string }) | null;
  const messageTenantKey = authUser?.clientTenantId || authUser?.tenantId || 'current';
  const messageUserKey = user?.id || 'current';
  const { isImpersonating, branch, manager, exitBranch } = useImpersonation();
  const isBranchManagerSession = Boolean(isImpersonating && branch);
  const [dismissedSupervisorBranchId, setDismissedSupervisorBranchId] = useState<string | null>(null);
  const showSupervisorNotice = Boolean(
    isBranchManagerSession
    && branch?.id
    && dismissedSupervisorBranchId !== branch.id,
  );

  useEffect(() => {
    if (!isBranchManagerSession || !branch?.id) return;
    const timeout = window.setTimeout(() => setDismissedSupervisorBranchId(branch.id), 15_000);
    return () => window.clearTimeout(timeout);
  }, [isBranchManagerSession, branch?.id]);
  const hasPosAccess = canPerform('RETAIL_POS', 'view');
  const { unreadCount, markAsRead, markGroupAsRead, markAllAsRead, notifications } = useNotifications();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [markingAllNotificationsRead, setMarkingAllNotificationsRead] = useState(false);
  const [markingAllMessagesRead, setMarkingAllMessagesRead] = useState(false);
  const [selectedMessageThread, setSelectedMessageThread] = useState<Message | null>(null);
  const [selectedNotificationGroup, setSelectedNotificationGroup] = useState<Notification | null>(null);
  const [billingHistory, setBillingHistory] = useState<{ history?: TenantBillingInvoice[] } | null>(null);
  const [billingHistoryLoading, setBillingHistoryLoading] = useState(false);
  const billingLoadedTenantRef = useRef<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ label: string; description: string; module: string; subModule: string; group: string }[]>([]);
  const searchRef = useRef<HTMLDivElement>(null);

  const billingTenantId = user?.clientTenantId;
  const hasOverdueSubscriptionNotice = notifications.some((notification) => (
    /^facturas vencidas$/i.test(String(notification.title || '').trim())
  ));

  useEffect(() => {
    billingLoadedTenantRef.current = null;
    setBillingHistory(null);
  }, [billingTenantId]);

  useEffect(() => {
    if (
      !notificationsOpen
      || !billingTenantId
      || !hasOverdueSubscriptionNotice
      || billingLoadedTenantRef.current === billingTenantId
    ) return;

    const controller = new AbortController();
    billingLoadedTenantRef.current = billingTenantId;
    setBillingHistoryLoading(true);
    void tenantsService.getBillingHistory(billingTenantId, controller.signal)
      .then(setBillingHistory)
      .catch(() => {
        if (!controller.signal.aborted) setBillingHistory(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setBillingHistoryLoading(false);
      });

    return () => controller.abort();
  }, [billingTenantId, hasOverdueSubscriptionNotice, notificationsOpen]);

  const overdueInvoices = billingHistory?.history;
  const hasConfigurationAccess = hasAccess('configuracion');

  const SEARCH_CATALOG = [
    { label: 'Facturas de Venta', description: 'Emisión, cobro y anulación de facturas', module: 'ventas', subModule: 'facturas', keywords: ['factura', 'venta', 'cobro', 'cliente'], group: 'Ventas' },
    { label: 'Presupuestos', description: 'Cotizaciones y presupuestos a clientes', module: 'ventas', subModule: 'estimaciones', keywords: ['presupuesto', 'cotizacion', 'estimacion'], group: 'Ventas' },
    { label: 'Órdenes de Venta', description: 'Órdenes de venta y pedidos', module: 'ventas', subModule: 'ordenes-venta', keywords: ['orden', 'pedido', 'venta'], group: 'Ventas' },
    { label: 'Clientes', description: 'Registro y gestión de clientes', module: 'ventas', subModule: 'clientes', keywords: ['cliente', 'contacto'], group: 'Ventas' },
    { label: 'Pagos Recibidos', description: 'Cobros y pagos de clientes', module: 'ventas', subModule: 'pagos-recibidos', keywords: ['pago', 'cobro', 'recibido'], group: 'Ventas' },
    { label: 'Conciliación de ventas', description: 'Aplicar anticipos y saldos a favor a facturas', module: 'ventas', subModule: 'conciliacion-ventas', keywords: ['conciliacion', 'anticipo', 'saldo a favor', 'aplicar'], group: 'Ventas' },
    { label: 'Productos', description: 'Catálogo de productos y servicios', module: 'inventario', subModule: 'productos', keywords: ['producto', 'articulo', 'servicio', 'sku'], group: 'Inventario de Mercancías' },
    { label: 'Categorías', description: 'Categorías de productos', module: 'inventario', subModule: 'categorias', keywords: ['categoria', 'tipo'], group: 'Inventario de Mercancías' },
    { label: 'Movimientos', description: 'Entradas y salidas de inventario', module: 'inventario', subModule: 'movimientos', keywords: ['movimiento', 'entrada', 'salida'], group: 'Inventario de Mercancías' },
    { label: 'Ajustes de Stock', description: 'Ajustes manuales de inventario', module: 'inventario', subModule: 'ajustes', keywords: ['ajuste', 'stock'], group: 'Inventario de Mercancías' },
    { label: 'Transferencias', description: 'Movimientos entre almacenes', module: 'inventario', subModule: 'transferencias', keywords: ['transferencia', 'almacen'], group: 'Inventario de Mercancías' },
    { label: 'Mobiliario y Equipos', description: 'Activos de la empresa (edificios, vehículos, equipos)', module: 'inventario', subModule: 'mobiliario-equipos', keywords: ['mobiliario', 'activo', 'edificio', 'vehiculo', 'equipo', 'maquinaria'], group: 'Inventario de Mercancías' },
    { label: 'Proveedores', description: 'Registro y gestión de proveedores', module: 'compras', subModule: 'proveedores', keywords: ['proveedor', 'vendor'], group: 'Compras' },
    { label: 'Órdenes de Compra', description: 'Órdenes de compra a proveedores', module: 'compras', subModule: 'ordenes-compra', keywords: ['orden', 'compra', 'pedido'], group: 'Compras' },
    { label: 'Recepciones', description: 'Recepción de mercadería', module: 'compras', subModule: 'recepciones-compra', keywords: ['recepcion', 'entrada', 'mercaderia'], group: 'Compras' },
    { label: 'Pagos Realizados', description: 'Pagos a proveedores', module: 'compras', subModule: 'pagos-realizados', keywords: ['pago', 'proveedor'], group: 'Compras' },
    { label: 'Solicitudes de Compra', description: 'Solicitudes internas de compra', module: 'compras', subModule: 'solicitudes-compra', keywords: ['solicitud', 'requisicion'], group: 'Compras' },
    { label: 'Gastos', description: 'Gastos operativos directos', module: 'compras', subModule: 'gastos', keywords: ['gasto', 'caja chica'], group: 'Compras' },
    { label: 'Plan de Cuentas', description: 'Catálogo de cuentas contables', module: 'contabilidad', subModule: 'cuentas', keywords: ['cuenta', 'contable', 'plan', 'catalogo'], group: 'Contabilidad' },
    { label: 'Cuentas por Cobrar', description: 'Documentos pendientes o pagados de clientes', module: 'contabilidad', subModule: 'cuentas-cobrar', keywords: ['cuentas', 'cobrar', 'clientes', 'contabilidad'], group: 'Contabilidad' },
    { label: 'Cuentas por Pagar', description: 'Documentos pendientes o pagados a proveedores', module: 'contabilidad', subModule: 'cuentas-pagar', keywords: ['cuentas', 'pagar', 'proveedores', 'contabilidad'], group: 'Contabilidad' },
    { label: 'Asientos Contables', description: 'Diario y asientos contables', module: 'contabilidad', subModule: 'asientos', keywords: ['asiento', 'diario', 'contable'], group: 'Contabilidad' },
    { label: 'Balance General', description: 'Reporte de balance general', module: 'contabilidad', subModule: 'balance-general', keywords: ['balance', 'activo', 'pasivo'], group: 'Contabilidad' },
    { label: 'Diferencias Cambiarias', description: 'Valoración histórica y actual de saldos en moneda extranjera', module: 'contabilidad', subModule: 'diferencias-cambiarias', keywords: ['moneda', 'cambio', 'tasa', 'ganancia', 'perdida', 'revaluacion'], group: 'Contabilidad' },
    { label: 'Estado de Resultados', description: 'Pérdidas y ganancias', module: 'contabilidad', subModule: 'estado-resultados', keywords: ['resultado', 'ganancia', 'perdida'], group: 'Contabilidad' },
    { label: 'Conciliación Bancaria', description: 'Conciliación de cuentas bancarias', module: 'contabilidad', subModule: 'conciliacion', keywords: ['conciliacion', 'banco'], group: 'Contabilidad' },
    { label: 'Reportes Fiscales', description: 'IVA, IR, INSS, INATEC', module: 'contabilidad', subModule: 'reportes-fiscales', keywords: ['fiscal', 'iva', 'ir', 'inss', 'dgi'], group: 'Contabilidad' },
    { label: 'Resumen Financiero', description: 'Dashboard financiero con KPIs', module: 'finanzas', subModule: 'resumen-financiero', keywords: ['finanzas', 'resumen', 'dashboard'], group: 'Finanzas' },
    { label: 'Caja y Bancos', description: 'Saldo y movimientos de efectivo', module: 'finanzas', subModule: 'caja-bancos', keywords: ['caja', 'banco', 'efectivo'], group: 'Finanzas' },
    { label: 'CxC', description: 'Cuentas por cobrar', module: 'finanzas', subModule: 'cuentas-cobrar', keywords: ['cxc', 'cobrar', 'pendiente'], group: 'Finanzas' },
    { label: 'CxP', description: 'Cuentas por pagar', module: 'finanzas', subModule: 'cuentas-pagar', keywords: ['cxp', 'pagar', 'pendiente'], group: 'Finanzas' },
    { label: 'Empleados', description: 'Registro y expediente de empleados', module: 'rh', subModule: 'empleados', keywords: ['empleado', 'trabajador', 'colaborador'], group: 'RRHH' },
    { label: 'Nóminas', description: 'Procesamiento de nóminas', module: 'rh', subModule: 'nominas', keywords: ['nomina', 'salario', 'pago'], group: 'RRHH' },
    { label: 'Asistencia', description: 'Control de asistencia y marcaje', module: 'rh', subModule: 'asistencia', keywords: ['asistencia', 'marcaje', 'reloj'], group: 'RRHH' },
    { label: 'Ausencias', description: 'Solicitudes de permisos y vacaciones', module: 'rh', subModule: 'ausencias', keywords: ['ausencia', 'permiso', 'vacacion'], group: 'RRHH' },
    { label: 'Configuración', description: 'Ajustes generales del sistema', module: 'configuracion', subModule: undefined, keywords: ['configuracion', 'ajustes'], group: 'Sistema' },
  ];

  const getSearchResults = (query: string) => {
    if (!query.trim()) return [];
    const q = query.toLowerCase().trim();
    return SEARCH_CATALOG
      .filter(entry => entry.module !== 'configuracion' || hasConfigurationAccess)
      .filter(entry =>
        entry.label.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.keywords.some(k => k.includes(q))
      )
      .slice(0, 12)
      .map(entry => ({ label: entry.label, description: entry.description, module: entry.module, subModule: entry.subModule || '', group: entry.group }));
  };

  const groupedResults = Object.entries(
    searchResults.reduce((acc: Record<string, typeof searchResults>, r) => {
      (acc[r.group] = acc[r.group] || []).push(r);
      return acc;
    }, {})
  );

  const selectSearchResult = (item: typeof searchResults[number]) => {
    setSearchQuery('');
    setSearchResults([]);
    onNavigate(item.module as Module);
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('navigate-submodule', { detail: { subModule: item.subModule } }));
    }, 100);
  };

  // Close search results on outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchResults([]);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isUpdatingAvatar, setIsUpdatingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!avatarFile) {
      setAvatarPreview(null);
      return undefined;
    }
    const previewUrl = URL.createObjectURL(avatarFile);
    setAvatarPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [avatarFile]);

  const closeAvatarModal = () => {
    if (isUpdatingAvatar) return;
    setShowAvatarModal(false);
    setAvatarFile(null);
  };

  const saveAvatar = async (avatar: string | null) => {
    if (!user?.id) return;
    try {
      setIsUpdatingAvatar(true);
      await api.patch('/auth/profile/avatar', { avatar });
      await refreshProfile({ force: true });
      toast.success(avatar ? 'Foto de perfil actualizada' : 'Foto de perfil eliminada');
      setShowAvatarModal(false);
      setAvatarFile(null);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo actualizar la foto de perfil');
    } finally {
      setIsUpdatingAvatar(false);
    }
  };

  const handleAvatarUpload = async () => {
    if (!avatarFile || !user?.id) return;
    try {
      setIsUpdatingAvatar(true);
      const uploaded = await storageService.uploadUserAvatar(avatarFile, user.id);
      // Persist the storage reference and let the backend canonicalize it to
      // the public URL of the `user_avatars` bucket. This also repairs older
      // environments where the frontend and backend Supabase URLs differed.
      await api.patch('/auth/profile/avatar', { avatar: uploaded.uri });
      await refreshProfile({ force: true });
      toast.success('Foto de perfil actualizada');
      setShowAvatarModal(false);
      setAvatarFile(null);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo cargar la foto de perfil');
    } finally {
      setIsUpdatingAvatar(false);
    }
  };

  const handleChangePassword = async () => {
    const passwordError = getPasswordError(newPassword);
    if (passwordError) {
      toast.error(passwordError);
      return;
    }
    if (!user?.id) return;

    try {
      setIsUpdatingPassword(true);
      await usersService.changePassword(user.id, newPassword);
      toast.success('Contraseña actualizada exitosamente');
      setShowPasswordModal(false);
      setNewPassword('');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'Error al actualizar la contraseña');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleLogout = () => {
    logout();
    // En producción: redirect to login
  };

  const handleSettings = () => {
    onNavigate('configuracion');
  };

  const openMessagePreview = (thread: Message) => {
    setMessagesOpen(false);
    setSelectedMessageThread(thread);
    if (thread.unreadCount <= 0) return;

    const markRead = thread.kind === 'SUPPORT'
      ? supportConversationsService.markRead(thread.id)
      : messagesService.markRead(thread.id);
    void markRead.then(() => {
      const cacheKey = thread.kind === 'SUPPORT'
        ? ['tenant-module', messageTenantKey, 'support-conversations', messageUserKey, 'branch-inbox']
        : ['tenant-module', messageTenantKey, 'notifications', messageUserKey, 'messages'];
      queryClient.setQueryData<Message[]>(cacheKey, (current) => updateMessageThread(current, thread.id, (item) => ({
        ...item,
        unreadCount: 0,
        messages: item.messages.map((message) => ({ ...message, isRead: true })),
      })));
      setSelectedMessageThread((current) => current?.id === thread.id
        ? { ...current, unreadCount: 0, messages: current.messages.map((message) => ({ ...message, isRead: true })) }
        : current);
    }).catch((error: any) => {
      toast.error(error?.response?.data?.message || 'No se pudo marcar la conversación como leída.');
    });
  };

  const openMessageInPanel = (thread: Message) => {
    setSelectedMessageThread(null);
    window.dispatchEvent(new CustomEvent('navigate-module', {
      detail: { module: 'notificaciones', subModule: 'mensajes', messageId: thread.id },
    }));
  };

  const markAllMessagesAsRead = async () => {
    const unreadThreads = messageThreads.filter((thread) => thread.unreadCount > 0);
    if (!unreadThreads.length || markingAllMessagesRead) return;

    setMarkingAllMessagesRead(true);
    const queue = [...unreadThreads];
    const completed: Message[] = [];
    const failed: Message[] = [];
    const failureErrors: unknown[] = [];
    const workers = Array.from({ length: Math.min(5, queue.length) }, async () => {
      while (queue.length) {
        const thread = queue.shift();
        if (!thread) return;
        try {
          if (thread.kind === 'SUPPORT') await supportConversationsService.markRead(thread.id);
          else await messagesService.markRead(thread.id);
          completed.push(thread);
        } catch (error: unknown) {
          failed.push(thread);
          failureErrors.push(error);
        }
      }
    });

    await Promise.all(workers);
    const completedIds = new Set(completed.map((thread) => thread.id));
    completed.forEach((thread) => {
      const cacheKey = thread.kind === 'SUPPORT'
        ? ['tenant-module', messageTenantKey, 'support-conversations', messageUserKey, 'branch-inbox']
        : ['tenant-module', messageTenantKey, 'notifications', messageUserKey, 'messages'];
      queryClient.setQueryData<Message[]>(cacheKey, (current) => updateMessageThread(current, thread.id, (item) => ({
        ...item,
        unreadCount: 0,
        messages: item.messages.map((message) => ({ ...message, isRead: true })),
      })));
    });
    setSelectedMessageThread((current) => current && completedIds.has(current.id)
      ? { ...current, unreadCount: 0, messages: current.messages.map((message) => ({ ...message, isRead: true })) }
      : current);
    setMarkingAllMessagesRead(false);

    if (failed.length) {
      const summary = `${completed.length} conversación${completed.length === 1 ? '' : 'es'} marcada${completed.length === 1 ? '' : 's'} como leída${completed.length === 1 ? '' : 's'}; ${failed.length} no se pudieron marcar.`;
      const technicalFailure = failureErrors.find((error) => classifyApiError(error) === 'TECHNICAL');
      if (technicalFailure) {
        toast.apiFailure(technicalFailure, 'No se pudieron marcar algunas conversaciones como leídas.', {
          description: summary,
        });
      } else {
        const firstFailure = failureErrors[0];
        const reason = firstFailure
          ? getApiErrorMessage(firstFailure, 'Comprueba que la conversación siga disponible y que tengas permiso para verla.')
          : 'Comprueba que la conversación siga disponible y que tengas permiso para verla.';
        toast.warning(`${summary} Motivo: ${reason}`);
      }
    } else toast.success('Todos los mensajes quedaron marcados como leídos.');
  };

  const markAllNotificationsAsRead = async () => {
    if (!unreadCount || markingAllNotificationsRead) return;

    setMarkingAllNotificationsRead(true);
    try {
      await markAllAsRead();
      toast.success('Todas las notificaciones quedaron marcadas como leídas.');
    } catch (error: unknown) {
      toast.apiFailure(error, 'No se pudieron marcar las notificaciones como leídas.');
    } finally {
      setMarkingAllNotificationsRead(false);
    }
  };

  const [isDark, setIsDark] = useState(getSavedDarkMode);

  useEffect(() => {
    const root = document.documentElement;
    const syncFromRoot = () => setIsDark(root.classList.contains('dark'));
    const observer = new MutationObserver(syncFromRoot);

    const syncFromStorage = (event: StorageEvent) => {
      if (event.key !== 'erp-theme-mode' && event.key !== 'novahub:manager-theme') return;
      const nextDark = readPersistedDarkMode();
      root.classList.toggle('dark', nextDark);
      setIsDark(nextDark);
    };

    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    window.addEventListener('storage', syncFromStorage);

    return () => {
      observer.disconnect();
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const toggleTheme = (event?: React.MouseEvent<HTMLElement>) => {
    const root = document.documentElement;
    const transitionDocument = document as ThemeTransitionDocument;
    // La clase del DOM es la fuente de verdad; así cada clic funciona aunque
    // React tenga una actualización pendiente o el tema cambie desde otra pestaña.
    const nextDark = !(requestedDarkMode ?? root.classList.contains('dark'));
    const requestVersion = ++themeChangeVersion;
    requestedDarkMode = nextDark;

    const applyTheme = () => {
      // Un callback de View Transitions puede ejecutarse después de un segundo
      // clic. Si ya existe una intención más reciente, no debe sobrescribirla.
      if (requestVersion !== themeChangeVersion) return;
      root.classList.toggle('dark', nextDark);
      persistThemeMode(nextDark);
      flushSync(() => setIsDark(nextDark));
      requestedDarkMode = null;
    };

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!transitionDocument.startViewTransition || reduceMotion) {
      applyTheme();
      return;
    }

    // Un segundo clic no espera a que termine la esfera: cancela solo el efecto
    // visual anterior y aplica la nueva intención inmediatamente.
    if (activeThemeTransition) {
      const previousTransition = activeThemeTransition;
      activeThemeTransition = null;
      delete root.dataset.themeTransition;
      previousTransition.skipTransition?.();
      applyTheme();
      return;
    }

    const bounds = event?.currentTarget.getBoundingClientRect();
    const x = bounds ? bounds.left + bounds.width / 2 : window.innerWidth / 2;
    const y = bounds ? bounds.top + bounds.height / 2 : window.innerHeight / 2;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    root.style.setProperty('--theme-transition-x', `${x}px`);
    root.style.setProperty('--theme-transition-y', `${y}px`);
    root.style.setProperty('--theme-transition-radius', `${Math.ceil(radius)}px`);
    root.dataset.themeTransition = 'active';

    try {
      const transition = transitionDocument.startViewTransition(applyTheme);
      activeThemeTransition = transition;
      void transition.finished
        .catch(() => undefined)
        .finally(() => {
          if (activeThemeTransition === transition) {
            activeThemeTransition = null;
            delete root.dataset.themeTransition;
          }
        });
    } catch {
      activeThemeTransition = null;
      delete root.dataset.themeTransition;
      applyTheme();
    }
  };

  const {
    currency,
    currencyInteractionEnabled,
    displayMode,
    setDisplayMode,
    displayModeLabel,
    valuationMode,
    setValuationMode,
    valuationModeLabel,
    showValuationLegend,
    setShowValuationLegend,
  } = useCurrency();

  const cycleDisplayMode = () => {
    if (displayMode === 'ORIGINAL') return setDisplayMode('NIO');
    if (displayMode === 'NIO') return setDisplayMode('USD');
    return setDisplayMode('ORIGINAL');
  };

  const ROLE_LABELS: Record<string, string> = {
    superadmin: 'Super Administrador',
    partner: 'Partner',
    admin: 'Administrador',
    manager: 'Gerente',
    employee: 'Empleado',
    viewer: 'Solo Lectura',
    user: 'Usuario',
    platform_quote_user: 'Acceso especial',
  };

  const getRoleLabel = (role: string) => ROLE_LABELS[role?.toLowerCase()] || role;

  return (
    <div className="sticky top-0 z-30 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <TrialCountdownBanner />
      {showSupervisorNotice && branch && (
        <div
          role="status"
          aria-label={`Modo supervisor en ${branch.name}`}
          className="flex min-h-10 items-center justify-between gap-3 border-b border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-700 dark:text-amber-400 sm:px-4 lg:px-6"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-widest">Modo supervisor</span>
            <span className="truncate">Trabajando en <strong>{branch.name}</strong> como {manager?.name || user?.name}</span>
          </div>
          <button
            type="button"
            onClick={exitBranch}
            className="flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-500/15 px-3 py-1.5 text-[10px] font-black uppercase tracking-widest transition-colors hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Volver al panel</span>
            <span className="sm:hidden">Volver</span>
          </button>
        </div>
      )}
      <header className="flex h-16 min-w-0 items-center gap-2 border-b border-border bg-background/95 px-3 sm:gap-3 sm:px-4 lg:gap-4 lg:px-6" >
      {/* Menu Toggle (Mobile) */}
      <Button
        variant="ghost"
        size="icon"
        onClick={onMenuClick}
        className="lg:hidden shrink-0"
        aria-label="Abrir menú"
      >
        <Menu className="size-5" />
      </Button>

      {/* Menu Toggle (Desktop) */}
      <Button
        variant="ghost"
        size="icon"
        onClick={onToggleCollapse}
        className="hidden lg:flex shrink-0 text-muted-foreground mr-2"
        aria-label="Contraer/Expandir menú"
      >
        {isCollapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
      </Button>

      {/* Search */}
      <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-4">
        <div className="relative min-w-0 w-12 shrink-0 transition-[width] duration-200 focus-within:w-48 sm:w-[min(32vw,20rem)] sm:focus-within:w-[min(32vw,20rem)] lg:w-full lg:max-w-sm" ref={searchRef}>
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Buscar módulos y secciones..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchResults(getSearchResults(e.target.value));
            }}
            onFocus={() => searchQuery.trim() && setSearchResults(getSearchResults(searchQuery))}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchQuery('');
                setSearchResults([]);
                return;
              }
              if (e.key === 'Enter' && searchResults.length > 0) {
                selectSearchResult(searchResults[0]);
              }
            }}
            aria-label="Buscar módulos y secciones"
            aria-controls="topbar-search-results"
            aria-expanded={searchResults.length > 0}
            title="Buscar módulos y secciones"
            className="h-9 w-full min-w-0 border-border/40 bg-muted/20 pl-9 pr-2 text-xs text-[color:var(--contrast-text)] placeholder:text-transparent focus:bg-background sm:pr-4 sm:placeholder:text-[color:var(--contrast-text)]"
          />
          {searchResults.length > 0 && (
            <div id="topbar-search-results" role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-xl border border-border bg-popover py-2 shadow-xl">
              {groupedResults.map(([group, items]) => (
                <div key={group}>
                  <p className="px-3 py-1 text-[9px] font-black uppercase tracking-widest text-muted-foreground">{group}</p>
                  {items.map((item, i) => (
                    <button
                      type="button"
                      role="option"
                      key={`${item.label}-${i}`}
                      className="w-full flex items-center gap-3 px-3 py-2 text-xs hover:bg-muted/70 transition-colors text-left"
                      onClick={() => selectSearchResult(item)}
                    >
                      <span className="size-6 rounded-md bg-primary/10 flex items-center justify-center text-primary font-bold text-[10px]">{group[0]}</span>
                      <div>
                        <p className="font-medium text-foreground">{item.label}</p>
                        <p className="text-[10px] text-muted-foreground">{item.description}</p>
                      </div>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
          {searchQuery.trim() && searchResults.length === 0 && (
            <div role="status" className="absolute left-0 right-0 top-full z-50 mt-1 rounded-xl border border-border bg-popover px-3 py-3 text-xs text-muted-foreground shadow-xl">
              No encontramos un módulo o sección con ese nombre.
            </div>
          )}
        </div>

      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-3 lg:gap-4">
        {hasPosAccess && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onNavigate('ventas');
              window.dispatchEvent(new CustomEvent('navigate-module', {
                detail: { module: 'ventas', subModule: 'facturacion-caja' }
              }));
            }}
            className="h-9 gap-2 px-3 border-border bg-card hover:bg-primary/10"
            title="Ir a Facturación por Caja"
            id="topbar-quick-caja"
          >
            <ShoppingCart className="size-4 text-primary" />
            <span className="text-xs font-bold hidden sm:inline">Caja</span>
          </Button>
        )}

        {/* Currency and valuation view */}
        <div className="hidden items-center gap-0.5 rounded-xl border border-border bg-card p-0.5 lg:flex" title="Moneda de presentación y modo de valoración">
          <Button
            variant="ghost"
            size="sm"
            onClick={cycleDisplayMode}
            className="h-8 gap-2 rounded-lg px-2.5 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
            title={currencyInteractionEnabled ? 'Cambiar moneda de presentación' : 'Cambio de moneda bloqueado por configuración'}
            disabled={!currencyInteractionEnabled}
          >
            {displayMode === 'ORIGINAL'
              ? <FileText className="size-4 text-primary" />
              : currency === 'USD' ? <CircleDollarSign className="size-4 text-emerald-500" /> : <Wallet className="size-4 text-orange-500" />}
            <span className="text-xs font-bold">{displayMode === 'ORIGINAL' ? 'ORIGINAL' : currency}</span>
            {showValuationLegend && <span className="hidden text-[9px] font-black uppercase tracking-wider text-muted-foreground xl:inline">{valuationModeLabel}</span>}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="size-8 rounded-lg text-muted-foreground hover:bg-muted" aria-label="Cambiar modo de valoración" title="Cambiar modo de valoración">
                <ChevronDown className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80 rounded-xl border-border/60 p-2">
              <DropdownMenuLabel className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Moneda de presentación
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setDisplayMode('ORIGINAL')} className="items-start gap-3 rounded-lg p-3">
                <FileText className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    Original
                    {displayMode === 'ORIGINAL' && <Check className="size-3.5 text-emerald-500" />}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">Conserva la moneda de cada operación y no muestra equivalentes.</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDisplayMode('NIO')} className="items-start gap-3 rounded-lg p-3">
                <Wallet className="mt-0.5 size-4 shrink-0 text-orange-500" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    Córdoba (NIO)
                    {(displayMode === 'NIO' || (displayMode === 'DEFAULT' && currency === 'NIO')) && <Check className="size-3.5 text-emerald-500" />}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">Convierte los importes a córdobas para una lectura única.</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setDisplayMode('USD')} className="items-start gap-3 rounded-lg p-3">
                <CircleDollarSign className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    Dólar (USD)
                    {(displayMode === 'USD' || (displayMode === 'DEFAULT' && currency === 'USD')) && <Check className="size-3.5 text-emerald-500" />}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">Convierte los importes a dólares para una lectura única.</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1.5" />
              <DropdownMenuLabel className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                Valoración de tasas
              </DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setValuationMode('HISTORICAL')} className="items-start gap-3 rounded-lg p-3">
                <Clock3 className="mt-0.5 size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    Histórico
                    {valuationMode === 'HISTORICAL' && <Check className="size-3.5 text-emerald-500" />}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">Usa la tasa guardada en cada transacción. Recomendado para revisar documentos.</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setValuationMode('CURRENT')} className="items-start gap-3 rounded-lg p-3">
                <TrendingUp className="mt-0.5 size-4 shrink-0 text-amber-500" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-xs font-black uppercase tracking-wide">
                    Actual
                    {valuationMode === 'CURRENT' && <Check className="size-3.5 text-emerald-500" />}
                  </span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">Convierte saldos en moneda extranjera con la tasa vigente. No modifica la transacción.</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator className="my-1.5" />
              <DropdownMenuCheckboxItem
                checked={showValuationLegend}
                onCheckedChange={setShowValuationLegend}
                className="items-start gap-3 rounded-lg p-3 pl-8"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-black uppercase tracking-wide">Mostrar detalle</span>
                  <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">Muestra Histórico/Actual y la diferencia cambiaria en los importes.</span>
                </span>
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <Button
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          className="hidden h-9 w-9 lg:inline-flex"
          aria-label={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
          title={isDark ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
        >
          {isDark ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </Button>

        <JornadaButton />

        {canOpenMessages && (
          <Popover open={messagesOpen} onOpenChange={setMessagesOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative text-muted-foreground hover:text-foreground"
                aria-label={unreadMessagesCount > 0 ? `Mensajes, ${unreadMessagesCount} sin leer` : 'Mensajes'}
                title={unreadMessagesCount > 0 ? `Mensajes · ${unreadMessagesCount} sin leer` : 'Mensajes'}
              >
                <MessageSquare className="size-5" />
                {unreadMessagesCount > 0 && (
                  <Badge variant="destructive" className="absolute -top-1 -right-1 h-5 w-5 justify-center rounded-full p-0 text-[10px]">
                    {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                  </Badge>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={8}
              className="topbar-notifications-panel w-[min(24rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border-border/70 bg-popover/95 p-0 shadow-2xl backdrop-blur-xl"
              style={{ maxHeight: 'var(--radix-popover-content-available-height)' }}
            >
              <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground">Mensajes</p>
                  <p className="topbar-notifications-meta mt-0.5 text-[11px]">
                    {unreadMessagesCount ? `${unreadMessagesCount} sin leer` : 'Conversaciones recientes'}
                  </p>
                </div>
                <button
                  type="button"
                  className="topbar-notifications-action shrink-0 rounded-md px-1 text-xs font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  onClick={() => { setMessagesOpen(false); onNavigate('notificaciones', 'mensajes'); }}
                >
                  Ver todos
                </button>
              </div>
              <div className="topbar-notifications-scroll flex flex-col gap-1.5 overflow-y-auto overscroll-contain p-2.5" style={{ maxHeight: 'min(360px, calc(var(--radix-popover-content-available-height) - 7rem))' }}>
                {messageThreads.slice(0, 5).map((thread) => (
                  <button
                    type="button"
                    key={thread.id}
                    className="topbar-notification-item group flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                    onClick={() => openMessagePreview(thread)}
                    aria-label={`Leer conversación: ${thread.title}`}
                  >
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${thread.unreadCount ? 'bg-primary' : 'bg-muted-foreground/40'}`} />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold leading-5">{thread.kind === 'SUPPORT' ? 'Soporte técnico' : thread.participant?.name || 'Conversación'}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">{formatMessageTimestamp(thread.lastMessageAt)}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs font-medium text-foreground/80">{thread.title}</span>
                      <span className="topbar-notifications-detail mt-1 block whitespace-pre-line break-words text-xs leading-4">{getMessageThreadPreview(thread)}</span>
                    </span>
                    {thread.unreadCount > 0 && <Badge variant="destructive" className="h-5 min-w-5 shrink-0 justify-center rounded-full px-1 text-[10px]">{thread.unreadCount > 9 ? '9+' : thread.unreadCount}</Badge>}
                  </button>
                ))}
                {messagesLoading && <div className="rounded-xl border border-dashed border-border/70 px-4 py-7 text-center text-sm text-muted-foreground">Cargando conversaciones…</div>}
                {!messagesLoading && messagesError && <div role="alert" className="rounded-xl border border-dashed border-destructive/30 px-4 py-7 text-center text-sm text-muted-foreground">No se pudieron cargar los mensajes.</div>}
                {!messagesLoading && !messagesError && messageThreads.length === 0 && <div className="rounded-xl border border-dashed border-border/70 px-4 py-7 text-center text-sm text-muted-foreground">No hay conversaciones recientes.</div>}
              </div>
              {unreadMessagesCount > 0 && (
                <div className="border-t border-border/60 bg-muted/10 p-2">
                  <button
                    type="button"
                    disabled={markingAllMessagesRead}
                    className="topbar-notifications-more flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60"
                    onClick={() => void markAllMessagesAsRead()}
                  >
                    {markingAllMessagesRead ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                    {markingAllMessagesRead ? 'Marcando como leídos…' : 'Marcar todos como leídos'}
                  </button>
                </div>
              )}
            </PopoverContent>
          </Popover>
        )}

        {/* Notifications */}
        <Popover
          open={notificationsOpen}
          onOpenChange={setNotificationsOpen}
        >
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="relative text-muted-foreground hover:text-foreground"
              aria-label={unreadCount > 0 ? `Notificaciones, ${unreadCount} sin leer` : 'Notificaciones'}
            >
              <Bell className="size-5" />
              {unreadCount > 0 && (
                <Badge variant="destructive" className="absolute -top-1 -right-1 h-5 w-5 justify-center rounded-full p-0 text-[10px]">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Badge>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={8}
            className="topbar-notifications-panel w-[min(24rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border-border/70 bg-popover/95 p-0 shadow-2xl backdrop-blur-xl"
            style={{ maxHeight: 'var(--radix-popover-content-available-height)' }}
          >
            <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-muted/20 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">Notificaciones</p>
                <p className="topbar-notifications-meta mt-0.5 text-[11px]">Alertas y novedades de tu empresa</p>
              </div>
              <button
                type="button"
                className="topbar-notifications-action shrink-0 rounded-md px-1 text-xs font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                onClick={() => {
                  setNotificationsOpen(false);
                  onNavigate('notificaciones');
                }}
              >
                Ver todas
              </button>
            </div>
            <div
              className="topbar-notifications-scroll flex flex-col gap-1.5 overflow-y-auto overscroll-contain p-2.5"
              style={{ maxHeight: 'min(360px, calc(var(--radix-popover-content-available-height) - 7rem))' }}
            >
              {notifications.length > 0 ? (
                notifications.slice(0, 5).map((n) => {
                  const detail = getNotificationDetail(n, {
                    overdueInvoices,
                    billingLoading: billingHistoryLoading,
                    billingLoaded: Boolean(billingHistory),
                  });
                  const readableDetail = detail.startsWith('TAREA:')
                    ? detail.split(':').slice(2).join(':')
                    : detail.startsWith('RECORDATORIO:')
                      ? detail.split(':').slice(2).join(':')
                      : detail;
                  return (
                    <button
                      type="button"
                      key={n.id}
                      className="topbar-notification-item group flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      onClick={() => {
                        setNotificationsOpen(false);
                        setSelectedNotificationGroup(n);
                      }}
                    >
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-muted-foreground/60' : 'bg-primary'}`} />
                      <div className="min-w-0 flex-1">
                        <span className="topbar-notification-title block break-words text-sm font-semibold leading-5">{n.title}</span>
                        <span className="topbar-notification-detail mt-1 block whitespace-pre-line break-words text-xs leading-4">
                          {n.isGroup ? n.message : readableDetail}
                        </span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="topbar-notifications-empty rounded-xl border border-dashed border-border/70 px-4 py-8 text-center text-sm">
                  No hay notificaciones nuevas.
                </div>
              )}
            </div>
            {(unreadCount > 0 || notifications.length > 5) && (
              <div className="border-t border-border/60 bg-muted/10 p-2">
                <div className="flex flex-col gap-1">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      disabled={markingAllNotificationsRead}
                      className="topbar-notifications-more flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60"
                      onClick={() => void markAllNotificationsAsRead()}
                    >
                      {markingAllNotificationsRead ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                      {markingAllNotificationsRead ? 'Marcando como leídas…' : 'Marcar todas como leídas'}
                    </button>
                  )}
                  {notifications.length > 5 && (
                    <button
                      type="button"
                      className="topbar-notifications-more w-full rounded-lg py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                      onClick={() => {
                        setNotificationsOpen(false);
                        onNavigate('notificaciones');
                      }}
                    >
                      Ver {notifications.length - 5} más
                    </button>
                  )}
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>

        <NotificationGroupDetailsDialog
          open={Boolean(selectedNotificationGroup)}
          group={selectedNotificationGroup}
          onOpenChange={(open) => { if (!open) setSelectedNotificationGroup(null); }}
          onOpenNotification={(notification) => {
            setSelectedNotificationGroup(null);
            void markAsRead(notification.id);
            navigateToNotification(notification);
          }}
          onMarkGroupRead={markGroupAsRead}
        />

        <Dialog open={Boolean(selectedMessageThread)} onOpenChange={(open) => { if (!open) setSelectedMessageThread(null); }}>
          <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{selectedMessageThread?.title || 'Conversación'}</DialogTitle>
              <DialogDescription>
                {selectedMessageThread?.kind === 'SUPPORT' ? 'Conversación con Soporte Técnico' : `Conversación con ${selectedMessageThread?.participant?.name || 'usuario'}`}
              </DialogDescription>
            </DialogHeader>
            <div className="flex max-h-[min(50dvh,28rem)] flex-col gap-2 overflow-y-auto rounded-xl border border-border/60 bg-muted/10 p-3">
              {(selectedMessageThread?.messages || []).slice(-5).map((message) => (
                <div key={message.id} className={`max-w-[90%] rounded-xl px-3 py-2 ${message.mine ? 'ml-auto bg-primary/10' : 'mr-auto bg-background'}`}>
                  <p className="text-[10px] font-semibold text-muted-foreground">{message.mine ? 'Vos' : message.sender?.name || selectedMessageThread?.participant?.name || 'Usuario'} · {formatMessageTimestamp(message.createdAt)}</p>
                  {message.content && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.content}</p>}
                  {!!message.attachments?.length && <p className="mt-1 break-words text-xs text-primary">📎 {message.attachments.map((attachment) => attachment.fileName).join(', ')}</p>}
                </div>
              ))}
              {!selectedMessageThread?.messages?.length && <p className="text-sm text-muted-foreground">{selectedMessageThread ? getMessageThreadPreview(selectedMessageThread) : ''}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setSelectedMessageThread(null)}>Cerrar</Button>
              {selectedMessageThread && <Button onClick={() => openMessageInPanel(selectedMessageThread)}>Ver conversación en Mensajes</Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* User Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="ml-1 h-auto min-h-10 max-w-full shrink-0 gap-2 px-1.5 py-1 hover:bg-transparent xl:gap-3 xl:px-2" aria-label="Menú de usuario">
              <Avatar className="size-9 rounded-full border-2 border-primary/30">
                <AvatarImage src={user?.avatar} alt={user?.name} className="object-cover" />
                <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                  {getAvatarInitials(user?.name)}
                </AvatarFallback>
              </Avatar>
              <div className="hidden min-w-0 max-w-[min(18vw,13rem)] flex-col items-start text-left leading-tight xl:flex">
                <span className="break-words text-[14px] font-semibold text-foreground">{user?.name}</span>
                <span className="break-words text-[12px] font-medium capitalize text-primary">
                  {user?.customRoleName || getRoleLabel(user?.role || '')}
                </span>
              </div>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-1rem))] max-w-[calc(100vw-1rem)] overflow-y-auto">
            <DropdownMenuLabel className="min-w-0">
              <div className="flex min-w-0 flex-col space-y-1">
                <p className="break-words text-sm font-medium">{user?.name}</p>
                <p className="break-all text-xs text-muted-foreground">{user?.email}</p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {hasConfigurationAccess && (
              <DropdownMenuItem onClick={handleSettings}>
                <SettingsIcon className="mr-2 size-4 text-primary" />
                <span>Configuración</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => setShowAvatarModal(true)}>
              <Camera className="mr-2 size-4 text-primary" />
              <span>Foto de perfil</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setShowPasswordModal(true)}>
              <Lock className="mr-2 size-4 text-primary" />
              <span>Cambiar Contraseña</span>
            </DropdownMenuItem>
            <div className="lg:hidden">
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="px-2 py-1.5 text-[10px] font-black uppercase tracking-widest text-muted-foreground">Moneda de presentación</DropdownMenuLabel>
              <DropdownMenuItem disabled={!currencyInteractionEnabled} onClick={() => setDisplayMode('ORIGINAL')} className="gap-2">
                <FileText className="size-4 text-primary" />
                <span>Original</span>
                {displayMode === 'ORIGINAL' && <Check className="ml-auto size-3.5 text-emerald-500" />}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!currencyInteractionEnabled} onClick={() => setDisplayMode('NIO')} className="gap-2">
                <Wallet className="size-4 text-orange-500" />
                <span>Córdoba (NIO)</span>
                {(displayMode === 'NIO' || (displayMode === 'DEFAULT' && currency === 'NIO')) && <Check className="ml-auto size-3.5 text-emerald-500" />}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!currencyInteractionEnabled} onClick={() => setDisplayMode('USD')} className="gap-2">
                <CircleDollarSign className="size-4 text-emerald-500" />
                <span>Dólar (USD)</span>
                {(displayMode === 'USD' || (displayMode === 'DEFAULT' && currency === 'USD')) && <Check className="ml-auto size-3.5 text-emerald-500" />}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!currencyInteractionEnabled} onClick={cycleDisplayMode} className="gap-2 text-muted-foreground">
                <span className="size-4 text-center text-[10px] font-black">↻</span>
                <span>Vista actual: {displayModeLabel}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setValuationMode(valuationMode === 'CURRENT' ? 'HISTORICAL' : 'CURRENT')}
                className="gap-2"
              >
                {valuationMode === 'CURRENT' ? <TrendingUp className="size-4 text-amber-500" /> : <Clock3 className="size-4 text-primary" />}
                <span>Vista: {valuationModeLabel}</span>
                <span className="ml-auto text-[9px] font-black uppercase tracking-widest text-muted-foreground">Cambiar</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => setShowValuationLegend(!showValuationLegend)}
                className="gap-2"
              >
                <span className="size-4 rounded-full border border-current text-center text-[9px] font-black leading-[14px]">{showValuationLegend ? '✓' : ''}</span>
                <span>Detalle cambiario: {showValuationLegend ? 'Visible' : 'Oculto'}</span>
                <span className="ml-auto text-[9px] font-black uppercase tracking-widest text-muted-foreground">Cambiar</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={toggleTheme} className="gap-2">
                {isDark ? <Sun className="size-4 text-amber-500" /> : <Moon className="size-4 text-primary" />}
                <span>{isDark ? 'Tema claro' : 'Tema oscuro'}</span>
                <span className="ml-auto text-[9px] font-black uppercase tracking-widest text-muted-foreground">Cambiar</span>
              </DropdownMenuItem>
            </div>
            <DropdownMenuSeparator />
            {isBranchManagerSession ? (
              <DropdownMenuItem onClick={exitBranch} className="gap-2 text-amber-700 focus:text-amber-700 dark:text-amber-400 dark:focus:text-amber-400">
                <ArrowLeft className="size-4" />
                <span>Volver al panel anterior</span>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={handleLogout} className="text-red-600 dark:text-red-400 focus:text-red-600 dark:focus:text-red-400 focus:bg-red-500/10 transition-colors">
                <LogOut className="mr-2 size-4 text-rose-500" />
                <span>Cerrar Sesión</span>
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <Dialog open={showPasswordModal} onOpenChange={setShowPasswordModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Lock className="size-5 text-primary" /> Cambiar Contraseña</DialogTitle>
            <DialogDescription>
              Ingresa la nueva contraseña para tu cuenta.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-xs font-black uppercase tracking-widest text-muted-foreground">Nueva Contraseña</Label>
              <Input 
                type="password" 
                placeholder="8 caracteres, mayúscula, número y símbolo" 
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`rounded-xl ${getPasswordError(newPassword) ? 'border-destructive' : ''}`}
              />
              <PasswordRequirements value={newPassword} />
              {getPasswordError(newPassword) && <p className="text-xs text-destructive">{getPasswordError(newPassword)}</p>}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowPasswordModal(false)} disabled={isUpdatingPassword}>Cancelar</Button>
            <Button onClick={handleChangePassword} disabled={isUpdatingPassword || !!getPasswordError(newPassword)} className="bg-primary text-primary-foreground">
              {isUpdatingPassword ? 'Guardando...' : 'Guardar Contraseña'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showAvatarModal} onOpenChange={(open) => open ? setShowAvatarModal(true) : closeAvatarModal()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Camera className="size-5 text-primary" /> Foto de perfil</DialogTitle>
            <DialogDescription>
              Es opcional. Si la agregas, aparecerá junto a tu nombre para identificarte en Nova Maps y en el ERP.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-4">
            <Avatar className="size-28 rounded-full border-4 border-primary/20 shadow-sm">
              <AvatarImage src={avatarPreview || user?.avatar} alt={user?.name || 'Foto de perfil'} className="object-cover" />
              <AvatarFallback className="bg-primary text-2xl text-primary-foreground">{getAvatarInitials(user?.name)}</AvatarFallback>
            </Avatar>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              capture="user"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.currentTarget.value = '';
                if (!file) return;
                if (!file.type.startsWith('image/')) {
                  toast.error('Selecciona una imagen válida');
                  return;
                }
                if (file.size > 10 * 1024 * 1024) {
                  toast.error('La foto no puede superar 10 MB');
                  return;
                }
                setAvatarFile(file);
              }}
            />
            <p className="text-center text-xs text-muted-foreground">JPG, PNG, WebP o AVIF. NovaHub optimiza la imagen antes de guardarla.</p>
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button type="button" variant="outline" className="flex-1 gap-2" onClick={() => avatarInputRef.current?.click()} disabled={isUpdatingAvatar}>
                <Camera className="size-4" /> Seleccionar foto
              </Button>
              {user?.avatar && (
                <Button type="button" variant="ghost" className="gap-2 text-destructive hover:text-destructive" onClick={() => void saveAvatar(null)} disabled={isUpdatingAvatar}>
                  <Trash2 className="size-4" /> Quitar
                </Button>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeAvatarModal} disabled={isUpdatingAvatar}>Cancelar</Button>
            <Button onClick={() => void handleAvatarUpload()} disabled={!avatarFile || isUpdatingAvatar} className="gap-2 bg-primary text-primary-foreground">
              {isUpdatingAvatar ? <Loader2 className="size-4 animate-spin" /> : <Camera className="size-4" />}
              {isUpdatingAvatar ? 'Guardando…' : 'Guardar foto'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </header>
    </div>
  );
}
