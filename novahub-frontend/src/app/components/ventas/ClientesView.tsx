import { PartyAccountField } from '../contabilidad/AccountLinking';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useUserViewPreferences } from '../../hooks/useUserViewPreferences';
import * as XLSX from 'xlsx';
import { 
  Users, UserPlus, Search, CreditCard, CheckCircle2, Eye, Loader2, Pencil, Upload, Download, Ban, CircleX, Settings2, Check, CircleHelp, X, Plus, Star, Trash2, MoreHorizontal, SlidersHorizontal, FileText, FileSpreadsheet, ReceiptText
} from 'lucide-react';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';
import { Input } from '../ui/input';
import { EditableDataTable, ColumnDef } from '../ui/EditableDataTable';
import { customersService, type CustomerKpiSummary } from '../../services/ventas.service';
import { priceListsService, type PriceList } from '../../services/price-lists.service';
import { CustomerPriceListsSummary } from './CustomerPriceListsSummary';
import { toast } from '@/app/services/toast';
import { downloadReceivablesPdf } from '../../utils/customerStatementReport';
import { cn } from '../ui/utils';
import { SalesKpiCard } from './SalesKpiCard';
import { SalesActionTooltip } from './SalesActionTooltip';
import { DateField } from '../ui/DateField';
import { formatDateEs } from '../../utils/dateFormat';
import { KpiSummaryNotice } from '../ui/KpiSummaryNotice';
import { useAuth } from '../../contexts/AuthContext';
import type { Customer, CustomerContact, CustomerContactPayload, SalesPaginationControls } from '../../types';
import { Badge } from '../ui/badge';
import { useCurrency } from '../../contexts/CurrencyContext';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Checkbox } from '../ui/checkbox';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { CustomerDetailDrawer } from './CustomerDetailDrawer';
import { CustomerPendingReminderClientsButton } from './CustomerRemindersPanel';
import { CustomerBalanceImportDialog } from './CustomerBalanceImportDialog';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { CustomerImportPreview, type CustomerImportResult, type CustomerImportRow } from './CustomerImportPreview';
import { GuidedTour, type GuidedTourStep } from '../ui/GuidedTour';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { ColumnFilterMenu, useColumnFilters } from '../ui/ColumnFilterMenu';
import { SalesViewTutorial } from './SalesViewTutorial';
import { ViewLayoutSelect } from '../ui/ViewLayoutSelect';
import { getCustomerDebtAmount, getCustomerFavorAmount } from '../../utils/customerBalance';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { normalizeCustomerImportDate } from '../../utils/customer-import-date';
import { normalizeCurrency, preserveCreditLimitCurrency, summarizeAmountsByCurrency, type SupportedCurrency } from '../../utils/currency';
import { fetchAllReportPages, useTenantQuery } from '../../hooks/useTenantQuery';
import { CustomerCountrySelect, CustomerIdentifierInput, CustomerPhoneInput, useCustomerFormOptions, countryNameForForm } from './CustomerContactFields';
import { countryCodeFromLegacy, customerRucRequired, formatCustomerPhoneForDisplay, identifierComparisonKey, isCustomerIdentifierValid, isCustomerImportPhoneValid, isCustomerPhoneValid, normalizeCustomerPhone } from '../../utils/customer-data';
import { normalizeNicaraguanRuc } from '../../utils/nicaraguan-ruc';
import { customerMatchesSearch, getCustomerDisplayName, getCustomerDisplaySubtitle } from '../../utils/customer-display';
import { resolveMissingRucCreditDecision } from '../../utils/customer-credit-confirmation';
import { aggregateCustomerHistory, mergeCustomerHistoryByIdentifier, prepareCustomerHistoryForImport, type CustomerHistoryImportOptions, type CustomerHistorySourceRow } from '../../utils/customer-history-import';
import { buildCustomerHistoryTemplateHeaders, DEFAULT_CUSTOMER_HISTORY_PROFILE, normalizeCustomerHistoryProfile, type CustomerHistoryProfile } from '../../utils/customer-history-profile';
import { generateConfiguredReportSectionsPDF } from '../../utils/pdfGenerator';
import { PDF_DOWNLOAD_OPTIONS, type PdfPaperFormat } from '../../utils/pdfDownloadFormats';
import { beginPdfBrowserPreview, closePdfBrowserPreview, showPdfInBrowserPreview, type PdfBrowserPreviewSession } from '../../utils/pdfBrowserPreview';
import { buildDatedDownloadFileName } from '../../utils/exportFileNames';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { favorTerms } from '../../utils/favorTerminology';
import { consumeStaleModuleReload, recoverFromStaleModule } from '../../utils/chunk-recovery';
import { reportChunkLoadIncident } from '../../utils/chunk-telemetry';

interface ClientesViewProps {
  data: Customer[];
  loading: boolean;
  error?: unknown;
  onRefresh: () => Promise<void> | void;
  pagination?: SalesPaginationControls;
  summaryData?: CustomerKpiSummary;
  summaryLoading?: boolean;
  summaryError?: boolean;
  onSearchChange?: (value: string) => void;
  dateFrom?: string;
  dateTo?: string;
  onDateRangeChange?: (dateFrom: string, dateTo: string) => void;
  isSidebarCollapsed?: boolean;
}

type CustomerDraft = {
  name: string;
  companyName: string;
  type: 'individual' | 'company';
  fiscalRegime: string;
  priceListId: string;
  taxId: string;
  ruc: string;
  email: string;
  phone: string;
  contacts: CustomerContactDraft[];
  contactsVersion?: number;
  address: string;
  city: string;
  department: string;
  country: string;
  countryCode: string;
  creditLimit: string;
  creditLimitCurrency: SupportedCurrency;
  creditDays: string;
  /** El cliente lleva flete (solo reportes). Visible con el interruptor de Configuraciones generales de ventas. */
  carriesFreight?: boolean;
  notes: string;
  status: 'ACTIVE' | 'INACTIVE';
  /** Fecha de ingreso (AAAA-MM-DD) al crear; vacía = hoy. Permite registrar clientes anteriores. */
  createdAt?: string;
};

type CustomerContactDraft = {
  id?: string;
  isPrimary: boolean;
  name: string;
  roleOrRelationship: string;
  phone: string;
  email: string;
  originalPhone?: string;
  originalEmail?: string;
};

type CustomerUpdatePayload = Omit<Partial<Customer>, 'contacts' | 'taxId'> & { taxId?: string | null; contacts?: CustomerContactPayload[]; confirmMissingRuc?: boolean; expectedContactsVersion?: number };
type PendingMissingRucConfirmation = {
  customerId: string | number;
  updates: CustomerUpdatePayload;
  closeEditOnSuccess: boolean;
};

class MissingRucConfirmationRequired extends Error {}

type CustomerImportMode = 'CUSTOMERS' | 'HISTORICAL' | 'HISTORY_ONLY';
type CustomerHistoryColumn = 'nameColumn' | 'identifierColumn' | 'amountColumn' | 'measureColumn' | 'documentColumn' | 'currencyColumn' | 'activityTypeColumn' | 'countryColumn';
type CustomerHistoryImportConfig = {
  nameColumn: string;
  identifierColumn: string;
  amountColumn: string;
  measureColumn: string;
  documentColumn: string;
  currencyColumn: string;
  activityTypeColumn: string;
  countryColumn: string;
  activityType: string;
  recordCountLabel: string;
  measureLabel: string;
  measureUnit: string;
  fallbackCurrency: SupportedCurrency | '';
};
type CustomerHistorySource = { headers: string[]; rows: Array<{ rowNumber: number; values: any[] }> };

const emptyCustomerDraft = (creditLimitCurrency: SupportedCurrency = 'NIO', countryCode = 'NI', country = 'Nicaragua'): CustomerDraft => ({
  name: '', companyName: '', type: 'individual', fiscalRegime: '', priceListId: '',
  taxId: '', ruc: '', email: '', phone: '', contacts: [], contactsVersion: 0, address: '', city: '', department: '',
  country, countryCode, creditLimit: '', creditLimitCurrency, creditDays: '', carriesFreight: false, notes: '', status: 'ACTIVE', createdAt: '',
});

const isCustomerRucInvalid = (draft: Pick<CustomerDraft, 'ruc' | 'type' | 'countryCode'>) => {
  const ruc = String(draft.ruc || '').trim();
  return Boolean(ruc) && !isCustomerIdentifierValid(ruc, 'ruc', draft.countryCode);
};

/** Valor del selector que crea una lista de precios con el nombre del cliente al guardarlo. */
const NEW_PRICE_LIST = '__new_price_list__';

const DEFAULT_CUSTOMER_COLUMN_KEYS = ['code', 'name', 'taxId', 'ruc', 'type', 'fiscalRegime', 'priceListId', 'email', 'phone', 'department', 'creditLimit', 'creditDays', 'balance', 'customerLoans', 'createdAt', 'status'];

type CustomerColumnPreferences = string[] | { version: number; keys: string[] };

function migrateCustomerColumnKeys(preferences: CustomerColumnPreferences): string[] {
  if (!Array.isArray(preferences)) return preferences.keys;
  return preferences.includes('createdAt') ? preferences : [...preferences, 'createdAt'];
}

const compareCustomerNames = (left: Customer, right: Customer) =>
  String(left.name || '').trim().localeCompare(String(right.name || '').trim(), 'es', { sensitivity: 'base' }) ||
  String(left.id).localeCompare(String(right.id));

const customerCodeNumber = (customer: Customer) => {
  const match = String(customer.code || '').match(/(\d+)(?!.*\d)/);
  return match ? Number(match[1]) : Number.NEGATIVE_INFINITY;
};

const compareCustomerRecency = (left: Customer, right: Customer) => {
  const leftCreatedAt = left.createdAt ? new Date(left.createdAt).getTime() : 0;
  const rightCreatedAt = right.createdAt ? new Date(right.createdAt).getTime() : 0;
  return rightCreatedAt - leftCreatedAt || customerCodeNumber(right) - customerCodeNumber(left) || compareCustomerNames(left, right);
};

const customerToDraft = (customer: Customer, fallbackCurrency: SupportedCurrency = 'NIO'): CustomerDraft => ({
  name: customer.name || '',
  companyName: customer.companyName || '',
  type: String(customer.type || '').toUpperCase() === 'COMPANY' ? 'company' : 'individual',
  fiscalRegime: customer.fiscalRegime || '',
  priceListId: customer.priceListId || customer.priceList?.id || '',
  // Un RUC copiado en el campo de cédula se muestra vacío y al guardar queda limpio.
  taxId: customer.taxId && !(identifierComparisonKey(customer.taxId) === identifierComparisonKey(customer.ruc) && !isCustomerIdentifierValid(customer.taxId, 'taxId', customer.countryCode || 'NI')) ? customer.taxId : '',
  ruc: customer.ruc || '',
  email: customer.email || '',
  phone: customer.phone || '',
  contacts: (customer.contacts || []).map((contact) => ({
    id: contact.id,
    name: contact.name || '',
    roleOrRelationship: contact.roleOrRelationship || '',
    phone: contact.phone || '',
    email: contact.email || '',
    isPrimary: Boolean(contact.isPrimary),
    originalPhone: contact.phone || '',
    originalEmail: contact.email || '',
  })),
  contactsVersion: customer.contactsVersion ?? 0,
  address: customer.address || '',
  city: customer.city || '',
  department: customer.department || '',
  country: customer.country || 'Nicaragua',
    countryCode: customer.countryCode || countryCodeFromLegacy(customer.country) || 'NI',
  creditLimit: customer.creditLimit === undefined || customer.creditLimit === null ? '' : String(customer.creditLimit),
  creditLimitCurrency: normalizeCurrency(customer.creditLimitCurrency, fallbackCurrency),
  creditDays: customer.creditDays === undefined || customer.creditDays === null ? '' : String(customer.creditDays),
  carriesFreight: customer.carriesFreight === true,
  notes: customer.notes || '',
  status: String(customer.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
});

function CustomerContactsEditor({
  contacts,
  onChange,
  customerType,
  countryCode,
  idPrefix,
}: {
  contacts: CustomerContactDraft[];
  onChange: (contacts: CustomerContactDraft[]) => void;
  customerType: CustomerDraft['type'];
  countryCode: string;
  idPrefix: string;
}) {
  const isCompany = customerType === 'company';
  const updateContact = (index: number, updates: Partial<CustomerContactDraft>) => {
    onChange(contacts.map((contact, contactIndex) => contactIndex === index ? { ...contact, ...updates } : contact));
  };
  const addContact = () => onChange([...contacts, {
    name: '', roleOrRelationship: '', phone: '', email: '', isPrimary: false,
  }]);

  return (
    <section className="min-w-0 space-y-3 border-t border-border/40 pt-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-sm font-black uppercase tracking-widest">{isCompany ? 'Contactos de la empresa' : 'Referencias'}</h3>
          <p className="text-xs text-muted-foreground">{isCompany
            ? 'Registra las personas de cada área y marca cuál es el contacto principal.'
            : 'Agrega referencias personales cuando las necesites; esta sección puede quedar vacía.'}</p>
        </div>
        <Button type="button" variant="outline" size="sm" className="shrink-0 gap-1.5" onClick={addContact}>
          <Plus className="size-4" />{isCompany ? 'Agregar contacto' : 'Agregar referencia'}
        </Button>
      </div>
      {contacts.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border/70 px-3 py-4 text-xs text-muted-foreground">
          {isCompany ? 'Aún no hay contactos registrados.' : 'Este cliente no tiene referencias registradas.'}
        </p>
      ) : (
        <div className="min-w-0 space-y-3">
          {contacts.map((contact, index) => {
            const contactId = contact.id || `${idPrefix}-${index}`;
            return (
              <div key={contactId} className="min-w-0 space-y-3 rounded-2xl border border-border/60 bg-muted/10 p-3 sm:p-4">
                <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    value={contact.name}
                    onChange={(event) => updateContact(index, { name: event.target.value })}
                    placeholder={isCompany ? 'Nombre del contacto' : 'Nombre de la referencia'}
                    aria-label={`${isCompany ? 'Contacto' : 'Referencia'} ${index + 1}: nombre`}
                    maxLength={160}
                    className="h-10 min-w-0 flex-1"
                  />
                  <div className="flex shrink-0 items-center gap-2">
                    {isCompany && <Button
                      type="button"
                      size="sm"
                      variant={contact.isPrimary ? 'default' : 'outline'}
                      aria-pressed={contact.isPrimary}
                      disabled={!contact.name.trim() && !contact.isPrimary}
                      onClick={() => {
                        const nextIsPrimary = !contact.isPrimary;
                        onChange(contacts.map((item, itemIndex) => ({
                          ...item,
                          isPrimary: nextIsPrimary && itemIndex === index,
                        })));
                      }}
                      className="gap-1.5"
                    ><Star className="size-3.5" />{contact.isPrimary ? 'Quitar como principal' : 'Marcar principal'}</Button>}
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Eliminar ${isCompany ? 'contacto' : 'referencia'} ${index + 1}`}
                      onClick={() => onChange(contacts.filter((_, itemIndex) => itemIndex !== index))}
                      className="size-9 shrink-0 text-muted-foreground hover:text-destructive"
                    ><Trash2 className="size-4" /></Button>
                  </div>
                </div>
                <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  <div className="min-w-0 space-y-1.5">
                    <label htmlFor={`${idPrefix}-${index}-role`} className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{isCompany ? 'Cargo' : 'Parentesco o relación'}</label>
                    <Input id={`${idPrefix}-${index}-role`} value={contact.roleOrRelationship} onChange={(event) => updateContact(index, { roleOrRelationship: event.target.value })} placeholder={isCompany ? 'Ej. Contabilidad, ventas, administración' : 'Ej. Familiar, amistad, referencia'} maxLength={120} className="h-10 min-w-0" />
                  </div>
                  <CustomerPhoneInput id={`${idPrefix}-${index}-phone`} label="Teléfono" value={contact.phone} onChange={(value) => updateContact(index, { phone: value })} countryCode={countryCode} />
                  <div className="min-w-0 space-y-1.5">
                    <label htmlFor={`${idPrefix}-${index}-email`} className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Correo</label>
                    <Input id={`${idPrefix}-${index}-email`} type="email" value={contact.email} onChange={(event) => updateContact(index, { email: event.target.value })} placeholder="correo@ejemplo.com" maxLength={254} className="h-10 min-w-0" />
                  </div>
                </div>
                {!contact.id && !contact.name.trim() && <p className="text-[11px] text-muted-foreground">Completa el nombre para guardar este contacto.</p>}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

const FISCAL_REGIMES = ['Régimen Simplificado (Cuota Fija)', 'Régimen General'];

const CUSTOMERS_TOUR_STEPS: GuidedTourStep[] = [
  { target: '[data-tour="customers-title"]', title: 'Directorio de Clientes', description: 'Aquí administras los clientes, sus datos fiscales, ubicación, crédito, estado y lista de precios asignada.', placement: 'bottom' },
  { target: '[data-tour="sales-list-kpis"]', title: 'KPIs de clientes', description: 'Total Clientes, Particulares y Empresas son filtros rápidos. Saldo es un indicador monetario para priorizar la cobranza; la tarjeta activa se refleja en la lista.', placement: 'bottom' },
  { target: '[data-tour="sales-list-actions"]', title: 'Búsqueda de clientes', description: 'Busca por nombre, identificación o contacto para encontrar clientes rápidamente.', placement: 'bottom' },
  { target: '[data-tour="customers-filters"]', title: 'Filtros y vista', description: 'Elige el estado, el rango de fecha de ingreso y si quieres consultar los clientes en lista o tarjetas.', placement: 'bottom' },
  { target: '[data-tour="customers-more-options"]', title: 'Más opciones', description: 'Desde este menú puedes importar saldos o clientes, exportar el directorio y configurar las columnas visibles.', placement: 'bottom' },
  { target: '[data-tour="customers-new"]', title: 'Crear clientes', description: 'Agrega uno o varios clientes desde el formulario. Registra el identificador fiscal que corresponda; la cédula y el RUC pueden registrarse juntos.', placement: 'bottom' },
  { target: '[data-tour="customers-table"]', title: 'Consultar y gestionar', description: 'Abre el detalle desde Ver, edita los campos permitidos y cambia el estado con confirmación. Los clientes inactivos no se pueden usar en nuevas operaciones.', placement: 'top' },
  { target: '[data-tour="sales-list-pagination"]', title: 'Paginación', description: 'Elige 50, 100 o 200 clientes por página. El rango muestra qué registros estás viendo del total y las flechas permiten ir al inicio, anterior, siguiente o final.', placement: 'top' },
];

export function ClientesView({ data, loading, error, onRefresh, pagination, onSearchChange, dateFrom, dateTo, onDateRangeChange, summaryData, summaryLoading, summaryError, isSidebarCollapsed = true }: ClientesViewProps) {
  const { baseCurrency, displayCurrency, displayMode, formatConvertedAmount, formatCurrentAmount, formatExplicitAmount } = useCurrency();
  const { canPerform, user, selectedBranchId } = useAuth();
  const freightEnabled = useSalesGeneralSettings().data?.customerFreightEnabled === true;
  const canViewCustomerCreditReminders = canPerform('SALES_CREDIT_NOTES', 'view');
  const canViewCustomerLoans = canPerform('SALES_CUSTOMER_LOANS', 'view');
  const { countries, defaultCountryCode } = useCustomerFormOptions();
  const tenantKey = user?.tenantId || 'anonymous';
  const activeClientTenantKey = user?.clientTenantId || user?.tenantId || 'anonymous';
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCustomerDetail, setSelectedCustomerDetail] = useState<Customer | null>(null);
  const [selectedCustomerDetailTab, setSelectedCustomerDetailTab] = useState<'general' | 'recordatorios'>('general');
  const openCustomerDetail = (customer: Customer, tab: 'general' | 'recordatorios' = 'general') => {
    setSelectedCustomerDetailTab(tab);
    setSelectedCustomerDetail(customer);
  };
  const customerLoansConfigQuery = useTenantQuery<{ enabled: boolean }>(
    ['sales', 'customer-loans-config', selectedBranchId || 'active-branch'],
    (signal) => customersService.getCustomerLoansConfig(signal),
    { enabled: canViewCustomerLoans, retry: 0, staleTime: 60_000 },
  );
  const customerLoansEnabled = Boolean(canViewCustomerLoans && customerLoansConfigQuery.data?.enabled);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [customerTypeFilter, setCustomerTypeFilter] = useState<'ALL' | 'INDIVIDUAL' | 'COMPANY'>('ALL');
  const [balanceFilter, setBalanceFilter] = useState<'ALL' | 'PENDING'>('ALL');
  const [pendingStatusChange, setPendingStatusChange] = useState<Customer | null>(null);
  const [statusChanging, setStatusChanging] = useState(false);
  const [pendingForceSalesDelete, setPendingForceSalesDelete] = useState<{
    customerId: string;
    customerName: string;
    prospect: { id: string; name: string; address?: string | null };
  } | null>(null);
  const [forceSalesDeleteLoading, setForceSalesDeleteLoading] = useState(false);
  const [pendingBulkDeactivateIds, setPendingBulkDeactivateIds] = useState<(string | number)[]>([]);
  const [balanceImportOpen, setBalanceImportOpen] = useState(false);
  const [balanceImportCustomerIds, setBalanceImportCustomerIds] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<CustomerImportMode>('CUSTOMERS');
  const isHistoricalImport = importMode !== 'CUSTOMERS';
  const isHistoryOnlyImport = importMode === 'HISTORY_ONLY';
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importRows, setImportRows] = useState<CustomerImportRow[]>([]);
  const [customerImportBaseRows, setCustomerImportBaseRows] = useState<CustomerImportRow[]>([]);
  const [historySource, setHistorySource] = useState<CustomerHistorySource | null>(null);
  const [historyImportNotice, setHistoryImportNotice] = useState<string | null>(null);
  const [historyProfile, setHistoryProfile] = useState<CustomerHistoryProfile>({ ...DEFAULT_CUSTOMER_HISTORY_PROFILE });
  const [historyProfileBranchKey, setHistoryProfileBranchKey] = useState<string | null>(null);
  const [historyProfileError, setHistoryProfileError] = useState<string | null>(null);
  const [historyProfileDialogOpen, setHistoryProfileDialogOpen] = useState(false);
  const [historyProfileSaving, setHistoryProfileSaving] = useState(false);
  const [historyProfileDraft, setHistoryProfileDraft] = useState<CustomerHistoryProfile>({ ...DEFAULT_CUSTOMER_HISTORY_PROFILE });
  const historyProfileLoading = importOpen && historyProfileBranchKey !== activeClientTenantKey;
  const [historyConfig, setHistoryConfig] = useState<CustomerHistoryImportConfig>({
    nameColumn: '', identifierColumn: '', amountColumn: '', measureColumn: '', documentColumn: '', currencyColumn: '', activityTypeColumn: '', countryColumn: '',
    activityType: DEFAULT_CUSTOMER_HISTORY_PROFILE.activityType, recordCountLabel: DEFAULT_CUSTOMER_HISTORY_PROFILE.recordCountLabel, measureLabel: '', measureUnit: '', fallbackCurrency: '',
  });
  const [importPreviewOpen, setImportPreviewOpen] = useState(false);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [exportingCustomers, setExportingCustomers] = useState(false);
  const [customerExportDialogOpen, setCustomerExportDialogOpen] = useState(false);
  const [customerExportFormat, setCustomerExportFormat] = useState<'pdf' | 'xlsx'>('pdf');
  const [customerExportPaperFormat, setCustomerExportPaperFormat] = useState<PdfPaperFormat>('letter');
  const [customerExportColumnKeys, setCustomerExportColumnKeys] = useState<string[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0);
  const [importResult, setImportResult] = useState<CustomerImportResult | null>(null);
  const importValidationTimerRef = useRef<number | null>(null);
  const [priceLists, setPriceLists] = useState<PriceList[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editCustomer, setEditCustomer] = useState<CustomerDraft>(() => emptyCustomerDraft(displayCurrency, defaultCountryCode, countryNameForForm(defaultCountryCode, countries)));
  const [savingEdit, setSavingEdit] = useState(false);
  const [pendingMissingRucConfirmation, setPendingMissingRucConfirmation] = useState<PendingMissingRucConfirmation | null>(null);
  const [portalAccess, setPortalAccess] = useState<any>(null);
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalSaving, setPortalSaving] = useState(false);
  const [portalEmail, setPortalEmail] = useState('');
  const [portalPassword, setPortalPassword] = useState('');
  const [portalEnabled, setPortalEnabled] = useState(true);
  const [columnConfigOpen, setColumnConfigOpen] = useState(false);
  const tablePreferences = useUserViewPreferences('sales.customers');
  const defaultCustomerColumnKeys = customerLoansEnabled
    ? DEFAULT_CUSTOMER_COLUMN_KEYS
    : DEFAULT_CUSTOMER_COLUMN_KEYS.filter((key) => key !== 'customerLoans');
  const configuredCustomerColumns = migrateCustomerColumnKeys({
    version: 2,
    keys: tablePreferences.preferences.visibleColumnKeys || defaultCustomerColumnKeys,
  });
  const visibleColumnKeys = configuredCustomerColumns.includes('code') ? configuredCustomerColumns : ['code', ...configuredCustomerColumns];
  const setVisibleColumnKeys = (next: string[] | ((current: string[]) => string[])) => {
    const requestedKeys = typeof next === 'function' ? next(visibleColumnKeys) : next;
    const keys = requestedKeys.includes('code') ? requestedKeys : ['code', ...requestedKeys];
    void tablePreferences.save({ visibleColumnKeys: [...new Set(keys)] });
  };
  const [creating, setCreating] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'table' | 'cards'>('table');
  const [newCustomer, setNewCustomer] = useState<CustomerDraft>(() => emptyCustomerDraft(displayCurrency, defaultCountryCode, countryNameForForm(defaultCountryCode, countries)));
  const [pendingCustomers, setPendingCustomers] = useState<Array<CustomerDraft & { id: string }>>([]);
  const [showTutorial, setShowTutorial] = useState(false);

  useEffect(() => {
    if (tablePreferences.isLoading || tablePreferences.loadError) return;
    setLayoutMode(tablePreferences.preferences.layoutMode === 'cards' ? 'cards' : 'table');
  }, [tablePreferences.isLoading, tablePreferences.loadError, tablePreferences.preferences.layoutMode]);

  useEffect(() => () => {
    if (importValidationTimerRef.current !== null) window.clearTimeout(importValidationTimerRef.current);
  }, []);

  useEffect(() => {
    priceListsService.getAll().then((response: any) => setPriceLists(Array.isArray(response) ? response : (response?.data || []))).catch(() => setPriceLists([]));
  }, []);

  useEffect(() => {
    if (!importOpen || !canPerform('SALES_CLIENTS', 'import') || historyProfileBranchKey === activeClientTenantKey) return;
    let cancelled = false;
    customersService.getCustomerHistoryProfile()
      .then((profile) => {
        if (cancelled) return;
        setHistoryProfile(normalizeCustomerHistoryProfile(profile));
        setHistoryProfileError(null);
        setHistoryProfileBranchKey(activeClientTenantKey);
      })
      .catch((profileError: unknown) => {
        if (!cancelled) {
          setHistoryProfile({ ...DEFAULT_CUSTOMER_HISTORY_PROFILE });
          setHistoryProfileError(profileError instanceof Error ? profileError.message : 'No se pudo cargar el perfil de historial.');
          setHistoryProfileBranchKey(activeClientTenantKey);
        }
      });
    return () => { cancelled = true; };
  }, [importOpen, activeClientTenantKey, canPerform, historyProfileBranchKey]);

  const normalizeHeader = (value: unknown) => String(value || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s_/-]+/g, '');
  const getCell = (row: Record<string, any>, aliases: string[]) => {
    const match = aliases.map(normalizeHeader).find((alias) => Object.prototype.hasOwnProperty.call(row, alias));
    return match ? row[match] : '';
  };

  const emptyImportRow = (): CustomerImportRow => ({ name: '', type: 'INDIVIDUAL', companyName: '', fiscalRegime: '', priceListCode: '', taxId: '', ruc: '', email: '', phone: '', contactPhone: '', address: '', city: '', department: '', country: countryNameForForm(defaultCountryCode, countries), countryCode: defaultCountryCode, creditLimit: '', creditLimitCurrency: baseCurrency, openingBalanceType: '', openingBalanceAmount: '', openingBalanceCurrency: baseCurrency, status: 'ACTIVE', notes: '', createdAt: '' });

  const validateImportRows = (rows: CustomerImportRow[]) => {
    const existingTaxIds = new Set(data.flatMap((customer) => [customer.taxId, customer.ruc]).map(identifierComparisonKey).filter(Boolean));
    const seenTaxIds = new Set<string>();
    return rows.map((row) => {
      const next: CustomerImportRow = { ...row, error: undefined, warning: undefined };
      const warnings: string[] = [];
      const identifiers = [row.taxId, row.ruc].map(identifierComparisonKey).filter(Boolean);
      const priceListMatch = row.priceListCode && priceLists.some((list) => list.code.toLowerCase() === row.priceListCode.trim().toLowerCase() || list.name.toLowerCase() === row.priceListCode.trim().toLowerCase());
      if (!row.name.trim()) next.error = 'Nombre obligatorio';
      else if (isHistoricalImport && row.historyReviewError) next.error = row.historyReviewError;
      else if (isHistoryOnlyImport && !identifiers.length) next.error = 'Identificación obligatoria para vincular el historial';
      else if (!isHistoryOnlyImport && row.taxId && !isCustomerIdentifierValid(row.taxId, 'taxId', row.countryCode)) next.error = 'Identificación fiscal inválida para el país';
      else if (!isHistoryOnlyImport && row.ruc && !isCustomerIdentifierValid(row.ruc, 'ruc', row.countryCode)) next.error = 'RUC inválido para el país';
      else if (identifiers.some((identifier) => seenTaxIds.has(identifier) || (!isHistoricalImport && existingTaxIds.has(identifier)))) next.error = 'Cédula o RUC duplicado';
      else if (row.creditLimit !== '' && (!Number.isFinite(Number(row.creditLimit)) || Number(row.creditLimit) < 0)) next.error = 'Límite de crédito inválido';
      else if (row.creditLimitCurrencyError || !['NIO', 'USD'].includes(row.creditLimitCurrency)) next.error = 'Moneda del límite inválida';
      else if (row.createdAtError) next.error = 'Fecha de ingreso inválida; usa dd/mm/aaaa o aaaa-mm-dd';
      else if (row.openingBalanceAmount !== '' && (!Number.isFinite(Number(row.openingBalanceAmount)) || Number(row.openingBalanceAmount) < 0)) next.error = 'Saldo inicial inválido';
      else if (Number(row.openingBalanceAmount || 0) > 0 && (row.openingBalanceTypeError || !['PENDING', 'FAVOR'].includes(row.openingBalanceType))) next.error = 'Selecciona un tipo válido para el saldo inicial';
      else if (row.openingBalanceCurrencyError || !['NIO', 'USD'].includes(row.openingBalanceCurrency)) next.error = 'Moneda del saldo inicial inválida';
      if (!next.error) {
        if (row.type === 'COMPANY' && !row.ruc.trim()) warnings.push('Empresa sin RUC; se agregará “RUC pendiente” a Notas');
        if (row.phone && !isCustomerImportPhoneValid(row.phone, row.countryCode)) warnings.push('No se pudo validar automáticamente el teléfono; se conservará');
        if (row.contactPhone && !isCustomerImportPhoneValid(row.contactPhone, row.countryCode)) warnings.push('No se pudo validar automáticamente el teléfono de contacto; se conservará');
        if (row.priceListCode && !priceListMatch) warnings.push('Lista no encontrada; se importará sin lista');
        if (isHistoricalImport && identifiers.some((identifier) => existingTaxIds.has(identifier))) warnings.push('La identificación está en los clientes cargados; solo se vinculará el resumen si el tenant confirma una coincidencia única.');
        if (row.historyReviewWarning) warnings.push(row.historyReviewWarning);
        next.warning = warnings.join(' · ') || undefined;
      }
      identifiers.forEach((identifier) => { seenTaxIds.add(identifier); existingTaxIds.add(identifier); });
      return next;
    });
  };

  const defaultHistoryConfig = (headers: string[], profile: CustomerHistoryProfile = historyProfile): CustomerHistoryImportConfig => {
    const normalizedHeaders = headers.map(normalizeHeader);
    const pick = (aliases: string[]) => {
      const aliasSet = aliases.map(normalizeHeader).filter(Boolean);
      const index = normalizedHeaders.findIndex((header) => aliasSet.includes(header));
      return index < 0 ? '' : String(index);
    };
    const measureColumn = pick([profile.measureLabel || '', 'noches', 'cantidad', 'quantity', 'unidades']);
    const measureHeader = measureColumn ? headers[Number(measureColumn)] : '';
    const normalizedMeasureHeader = normalizeHeader(measureHeader);
    return {
      nameColumn: pick(['nombre', 'cliente', 'name', 'customer', 'huesped', 'huésped']),
      identifierColumn: pick(['identificacion', 'identificación', 'identificacionfiscal', 'cedula', 'cédula', 'taxid', 'ruc', 'rut', 'pasaporte', 'documentoid']),
      amountColumn: pick(['total', 'totalfacturado', 'importe', 'monto', 'amount', 'cost', 'costo', 'gastado']),
      measureColumn,
      documentColumn: pick(['numerodocumento', 'documento', 'numerofactura', 'factura', 'folio', 'referencia', 'documentnumber']),
      currencyColumn: pick(['moneda', 'currency', 'divisa']),
      activityTypeColumn: pick(['tipoactividad', 'tipoactividadhistorica', 'actividad', 'tipodehistorial', 'activitytype']),
      countryColumn: pick(['paisclientesugerido', 'paiscliente', 'paisdelcliente', 'countrycustomer', 'customercountry', 'pais', 'country']),
      activityType: profile.activityType || DEFAULT_CUSTOMER_HISTORY_PROFILE.activityType,
      recordCountLabel: profile.recordCountLabel || DEFAULT_CUSTOMER_HISTORY_PROFILE.recordCountLabel,
      measureLabel: profile.measureLabel || (measureHeader ? String(measureHeader).trim() : ''),
      measureUnit: profile.measureUnit || (normalizedMeasureHeader.includes('noche') ? 'noches' : ''),
      fallbackCurrency: '',
    };
  };

  const historyCell = (row: { values: any[] }, column: string) => column ? row.values[Number(column)] ?? '' : '';

  const buildHistoryImportRows = (source: CustomerHistorySource, config: CustomerHistoryImportConfig, previousRows: CustomerImportRow[] = []) => {
    const existingRowsByIdentifier = new Map(previousRows.flatMap((row) => [row.taxId, row.ruc]
      .map(identifierComparisonKey).filter(Boolean).map((key) => [key, row] as [string, CustomerImportRow])));
    const mappedRows: CustomerHistorySourceRow[] = source.rows.map((sourceRow) => ({
      rowNumber: sourceRow.rowNumber,
      identifier: historyCell(sourceRow, config.identifierColumn),
      name: historyCell(sourceRow, config.nameColumn) || existingRowsByIdentifier.get(identifierComparisonKey(historyCell(sourceRow, config.identifierColumn)))?.name || '',
      amount: historyCell(sourceRow, config.amountColumn),
      measure: config.measureColumn ? historyCell(sourceRow, config.measureColumn) : undefined,
      document: config.documentColumn ? historyCell(sourceRow, config.documentColumn) : undefined,
      currency: config.currencyColumn ? historyCell(sourceRow, config.currencyColumn) : config.fallbackCurrency,
      activityType: config.activityTypeColumn ? historyCell(sourceRow, config.activityTypeColumn) : undefined,
    }));
    const aggregationOptions: CustomerHistoryImportOptions = {
      activityType: config.activityType,
      recordCountLabel: config.recordCountLabel,
      measureLabel: config.measureLabel,
      measureUnit: config.measureUnit,
      documentColumnSelected: Boolean(config.documentColumn),
      activityTypeColumnSelected: Boolean(config.activityTypeColumn),
      fallbackCurrency: config.fallbackCurrency || null,
    };
    const aggregated = aggregateCustomerHistory(mappedRows, aggregationOptions);
    const countryCodesByIdentifier = new Map<string, Set<string>>();
    if (config.countryColumn) {
      source.rows.forEach((sourceRow) => {
        const identifier = identifierComparisonKey(historyCell(sourceRow, config.identifierColumn));
        const countryCode = countryCodeFromLegacy(historyCell(sourceRow, config.countryColumn));
        if (!identifier || !countryCode) return;
        const countryCodes = countryCodesByIdentifier.get(identifier) || new Set<string>();
        countryCodes.add(countryCode);
        countryCodesByIdentifier.set(identifier, countryCodes);
      });
    }
    return aggregated.customers.map((customer) => {
      const previous = existingRowsByIdentifier.get(identifierComparisonKey(customer.identifier));
      const row: CustomerImportRow = previous ? { ...previous } : emptyImportRow();
      row.name = previous?.name || customer.name;
      row.taxId = previous?.taxId || customer.identifier;
      const historyPreparation = prepareCustomerHistoryForImport(customer);
      const countryCodes = countryCodesByIdentifier.get(identifierComparisonKey(customer.identifier));
      if (countryCodes?.size === 1) {
        row.countryCode = [...countryCodes][0];
        row.country = countryNameForForm(row.countryCode, countries);
      }
      const countryWarning = countryCodes && countryCodes.size > 1
        ? 'La misma identificación aparece con países distintos; revisa el país del cliente.'
        : undefined;
      row.historyReviewError = historyPreparation.identityErrors.join(' · ') || undefined;
      row.historyReviewWarning = [
        ...customer.warnings,
        ...(historyPreparation.historicalErrors.length ? [`No se guardará resumen histórico para este cliente: ${historyPreparation.historicalErrors.join(' · ')}.`] : []),
        ...(countryWarning ? [countryWarning] : []),
      ].join(' · ') || undefined;
      row.historicalSummaries = historyPreparation.summaries;
      return row;
    });
  };

  const updateHistoryConfig = <K extends keyof CustomerHistoryImportConfig>(field: K, value: CustomerHistoryImportConfig[K]) => {
    const nextConfig = { ...historyConfig, [field]: value };
    setHistoryConfig(nextConfig);
    if (!historySource) return;
    const preparedHistoryRows = buildHistoryImportRows(historySource, nextConfig, customerImportBaseRows);
    if (importMode === 'HISTORICAL' && customerImportBaseRows.length) {
      const merged = mergeCustomerHistoryByIdentifier(customerImportBaseRows, preparedHistoryRows);
      const notice = merged.unmatchedHistoryGroups
        ? `${merged.unmatchedHistoryGroups} grupo(s) de historial no se vincularon a un cliente único por identificación.`
        : null;
      setHistoryImportNotice(notice);
      setImportRows(validateImportRows(merged.rows));
      return;
    }
    setImportRows(validateImportRows(preparedHistoryRows));
  };

  const openHistoryProfileEditor = () => {
    setHistoryProfileDraft({ ...historyProfile });
    setHistoryProfileDialogOpen(true);
  };

  const saveHistoryProfile = async (event: { preventDefault: () => void }) => {
    event.preventDefault();
    if (!canPerform('SALES_CLIENTS', 'edit')) return;
    setHistoryProfileSaving(true);
    setHistoryProfileError(null);
    try {
      const saved = await customersService.saveCustomerHistoryProfile({
        activityType: historyProfileDraft.activityType,
        recordCountLabel: historyProfileDraft.recordCountLabel,
        measureLabel: historyProfileDraft.measureLabel,
        measureUnit: historyProfileDraft.measureUnit,
      });
      const normalized = normalizeCustomerHistoryProfile(saved);
      setHistoryProfile(normalized);
      setHistoryProfileDraft(normalized);
      setHistoryProfileDialogOpen(false);
      toast.success('Perfil de historial guardado para esta sucursal');
    } catch (saveError: any) {
      const message = String(saveError?.message || 'No se pudo guardar el perfil de historial.');
      setHistoryProfileError(message);
      toast.error(message);
    } finally {
      setHistoryProfileSaving(false);
    }
  };

  const buildHistorySource = (raw: any[][]): CustomerHistorySource => ({
    headers: (raw[0] || []).map((header) => String(header ?? '').trim()),
    rows: raw.slice(1)
      .map((values: any[], index: number) => ({ rowNumber: index + 2, values }))
      .filter((sourceRow) => sourceRow.values.some((cell) => String(cell ?? '').trim())),
  });

  const parseCustomerImportRows = (raw: any[][]) => {
    if (raw.length < 2) throw new Error('La hoja Clientes no contiene filas para importar');
    const headers = (raw[0] || []).map(normalizeHeader);
    return raw.slice(1).filter((row: any[]) => row.some((cell) => String(cell ?? '').trim())).map((values: any[]) => {
      const source: Record<string, any> = {};
      headers.forEach((header: string, index: number) => { source[header] = values[index] ?? ''; });
      const row = emptyImportRow();
      row.name = String(getCell(source, ['nombre', 'name', 'cliente']) || '').trim();
      const importedCreatedAt = normalizeCustomerImportDate(getCell(source, ['fechadeingreso', 'fechaingreso', 'fechaalta', 'fechadealta', 'fechaderegistro', 'fecharegistro', 'createdat', 'registeredat', 'dateadded']));
      row.createdAt = importedCreatedAt.value;
      row.createdAtError = importedCreatedAt.invalid;
      const type = normalizeHeader(getCell(source, ['tipo', 'type']) || 'particular');
      row.type = type.includes('company') || type.includes('empresa') || type.includes('juridica') ? 'COMPANY' : 'INDIVIDUAL';
      row.companyName = String(getCell(source, ['nombredeempresa', 'companyname', 'empresanombre', 'nombreempresa']) || '').trim();
      row.fiscalRegime = String(getCell(source, ['regimenfiscal', 'regimen', 'fiscalregime']) || '').trim();
      const priceListValue = String(getCell(source, ['listadeprecios', 'lista', 'priceList', 'priceListCode']) || '').trim();
      row.priceListCode = priceLists.find((list) => list.code.toLowerCase() === priceListValue.toLowerCase() || list.name.toLowerCase() === priceListValue.toLowerCase())?.code || priceListValue;
      row.taxId = String(getCell(source, ['cedula', 'rut', 'identificacionfiscal', 'identificacion', 'taxid']) || '').trim();
      row.ruc = String(getCell(source, ['ruc']) || '').trim();
      row.email = String(getCell(source, ['correo', 'email']) || '').trim();
      row.phone = String(getCell(source, ['telefono', 'phone']) || '').trim();
      row.contactPhone = String(getCell(source, ['telefonocontacto', 'contactphone', 'telefonodelcontacto']) || '').trim();
      row.address = String(getCell(source, ['direccion', 'address']) || '').trim();
      row.city = String(getCell(source, ['ciudad', 'city']) || '').trim();
      row.department = String(getCell(source, ['departamento', 'department']) || '').trim();
      row.country = String(getCell(source, ['pais', 'country']) || countryNameForForm(defaultCountryCode, countries)).trim();
      const importedCountryCode = getCell(source, ['codigopais', 'countrycode', 'iso', 'iso2']);
      row.countryCode = countryCodeFromLegacy(importedCountryCode) || countryCodeFromLegacy(row.country) || defaultCountryCode;
      const creditLimit = getCell(source, ['limitedecredito', 'creditlimit', 'limite']);
      row.creditLimit = creditLimit === '' || creditLimit === undefined ? '' : Number(creditLimit);
      const creditLimitCurrency = String(getCell(source, ['monedalimitedecredito', 'creditlimitcurrency', 'monedalimite', 'monedalimit']))
        .trim().toUpperCase();
      if (creditLimitCurrency) {
        const acceptedCreditLimitCurrencies = ['NIO', 'USD', 'US$', '$', 'C$', 'CORDOBA', 'CORDOBAS'];
        row.creditLimitCurrency = creditLimitCurrency === 'USD' || creditLimitCurrency === 'US$' || creditLimitCurrency === '$' ? 'USD' : creditLimitCurrency === 'NIO' || creditLimitCurrency === 'C$' || creditLimitCurrency === 'CORDOBA' || creditLimitCurrency === 'CORDOBAS' ? 'NIO' : baseCurrency;
        if (!acceptedCreditLimitCurrencies.includes(creditLimitCurrency)) row.creditLimitCurrencyError = true;
      }
      const openingBalanceAmount = getCell(source, ['saldoinicial', 'openingbalanceamount', 'importeapertura', 'saldoapertura']);
      row.openingBalanceAmount = openingBalanceAmount === '' || openingBalanceAmount === undefined ? '' : Number(openingBalanceAmount);
      const openingBalanceType = normalizeHeader(getCell(source, ['tiposaldoinicial', 'openingbalancetype', 'tipodesaldo', 'direccionsaldo']));
      row.openingBalanceType = openingBalanceType.includes('favor') ? 'FAVOR' : openingBalanceType.includes('pendiente') || openingBalanceType.includes('deuda') ? 'PENDING' : '';
      if (openingBalanceType && !row.openingBalanceType) row.openingBalanceTypeError = true;
      const openingBalanceCurrency = String(getCell(source, ['monedasaldoinicial', 'openingbalancecurrency', 'monedasaldo', 'monedaapertura']) || '').trim().toUpperCase();
      if (openingBalanceCurrency) {
        const acceptedOpeningCurrencies = ['NIO', 'USD', 'US$', '$', 'C$', 'CORDOBA', 'CORDOBAS'];
        row.openingBalanceCurrency = openingBalanceCurrency === 'USD' || openingBalanceCurrency === 'US$' || openingBalanceCurrency === '$' ? 'USD' : openingBalanceCurrency === 'NIO' || openingBalanceCurrency === 'C$' || openingBalanceCurrency === 'CORDOBA' || openingBalanceCurrency === 'CORDOBAS' ? 'NIO' : baseCurrency;
        if (!acceptedOpeningCurrencies.includes(openingBalanceCurrency)) row.openingBalanceCurrencyError = true;
      }
      const status = normalizeHeader(getCell(source, ['estado', 'status']) || 'activo');
      row.status = status.includes('inactiv') ? 'INACTIVE' : 'ACTIVE';
      row.notes = String(getCell(source, ['notas', 'notes', 'observaciones']) || '').trim();
      return row;
    });
  };

  const downloadTemplate = async () => {
    const includeHistory = importMode === 'HISTORICAL';
    if (includeHistory && historyProfileLoading) {
      toast.error('Espera a que cargue el perfil de historial antes de descargar la plantilla.');
      return;
    }
    let availablePriceLists = priceLists;
    try {
      const response: any = await priceListsService.getAll();
      availablePriceLists = Array.isArray(response) ? response : (Array.isArray(response?.data) ? response.data : priceLists);
      setPriceLists(availablePriceLists);
    } catch {
      // La plantilla todavía puede generarse con el último catálogo cargado.
    }
    const importablePriceLists = availablePriceLists.filter((list) => list.isActive !== false);
    const defaultCountry = countries.find((country) => country.code === defaultCountryCode);
    const taxIdHeader = defaultCountry?.taxIdLabel || 'Identificación fiscal';
    const headers = ['Nombre', 'Fecha de ingreso', 'Tipo', 'Nombre de empresa', taxIdHeader, 'RUC', 'Correo', 'Teléfono', 'Teléfono contacto', 'Dirección', 'Ciudad', 'Departamento', 'País', 'Código país', 'Régimen fiscal', 'Límite de crédito', 'Moneda límite de crédito', 'Lista de precios', 'Tipo saldo inicial', 'Saldo inicial', 'Moneda saldo inicial', 'Estado', 'Notas'];
    const example = ['Cliente Ejemplo', '', 'PARTICULAR', '', defaultCountryCode === 'NI' ? '001-010190-1000A' : '', '', 'cliente@correo.com', defaultCountryCode === 'NI' ? '88888888' : '', '', 'Del parque central 2 cuadras al sur', 'Managua', 'Managua', countryNameForForm(defaultCountryCode, countries), defaultCountryCode, 'Régimen general', 0, baseCurrency, importablePriceLists[0]?.code || '', '', '', baseCurrency, 'ACTIVO', ''];
    const sheet = XLSX.utils.aoa_to_sheet([headers, example]);
    sheet['!cols'] = headers.map((header) => ({ wch: Math.max(16, Math.min(30, header.length + 4)) }));
    const historyHeaders = includeHistory ? buildCustomerHistoryTemplateHeaders(historyProfile) : [];
    const historySheet = includeHistory ? XLSX.utils.aoa_to_sheet([historyHeaders]) : null;
    if (historySheet) historySheet['!cols'] = historyHeaders.map((header) => ({ wch: Math.max(16, Math.min(28, header.length + 5)) }));
    const guideRows: any[][] = [
      [`GUÍA DE LLENADO · CLIENTES${includeHistory ? ' E HISTORIAL' : ''}`],
      [includeHistory ? 'La importación puede ejecutarse una sola vez con las hojas Clientes e Historial. Cada cliente válido recibirá un número automático del sistema.' : 'Completa la hoja Clientes. Cada cliente válido recibirá un número automático del sistema.'],
      ['Campo', 'Regla'],
      ['Nombre', 'Obligatorio. Identifica a la persona natural o jurídica.'],
      ['Fecha de ingreso', 'Opcional. Si se deja vacía, se usa la fecha actual del sistema. Acepta fechas de Excel, aaaa-mm-dd o dd/mm/aaaa.'],
      ['Tipo', 'Usa PARTICULAR para una persona o EMPRESA para una empresa.'],
      ['Nombre de empresa', 'Opcional y solo para empresas. Se guarda por separado del nombre y de la razón social.'],
      ['Cédula y RUC', 'Completa el identificador fiscal que corresponda al tipo de cliente. Si falta el RUC de una empresa, aparecerá un aviso, se importará y se agregará “RUC pendiente” a Notas.'],
      ['País y Código país', 'Indica el país del cliente usando preferiblemente el código ISO de 2 letras (por ejemplo, NI, US, CA o MX). Los teléfonos sin prefijo + se interpretan según ese país; los números internacionales usan el prefijo que traen.'],
      ['Teléfono', 'Para números nacionales, usa el Código país indicado y escribe los dígitos sin prefijo. También se acepta el formato internacional completo con +, incluso si pertenece a otro país. Si el sistema no puede validar automáticamente un número, lo conservará y mostrará un aviso.'],
      ['Teléfono contacto', 'Usa las mismas reglas que en Teléfono. Si la celda tiene un número, configura la columna como Texto para conservar el signo +, ceros iniciales y todos los dígitos.'],
      ['Correo, dirección y ubicación', 'Completa correo, dirección, ciudad y departamento cuando aplique.'],
      ['Régimen fiscal', 'Opcional. Ejemplo: Régimen general, cuota fija o exento.'],
      ['Lista de precios', 'Opcional. Usa el código o nombre de una lista existente. Si no existe, se mostrará un aviso y se importará sin asignación.'],
      ...(includeHistory ? [
        ['Hoja Historial', `Opcional. Agrega una fila por ${historyProfile.activityType.toLocaleLowerCase()} u otro antecedente. El sistema calcula “${historyProfile.recordCountLabel}” contando filas o documentos únicos si completas Número de documento. Los clientes sin filas en esta hoja también se importan.`],
        ['Identificación del historial', 'Debe coincidir con la cédula o RUC de la hoja Clientes. No se vincula por nombre; un historial sin coincidencia queda para revisión.'],
        ['Total, medida y moneda', `Indica el importe total y la moneda en cada registro. La medida ${historyProfile.measureLabel ? `“${historyProfile.measureLabel}”` : 'es opcional'}; un símbolo “$” necesita que selecciones USD o NIO en la vista previa.`],
        ['Número de documento', 'Opcional. Si el mismo documento aparece más de una vez con el mismo importe, se cuenta una sola vez y el importe no se duplica.'],
        ['TipoActividad', `Opcional. Puedes separar los antecedentes por tipo y moneda. Si dejas la celda vacía, se usa “${historyProfile.activityType}”.`],
      ] : []),
      ['Límite de crédito', 'Opcional. Usa un número mayor o igual a cero. El importe se interpreta y guarda en la moneda indicada en la columna Moneda límite de crédito; no se convierte a la moneda base.'],
      ['Moneda límite de crédito', `Si capturas un límite, indica NIO o USD. También se aceptan C$, US$ y $. Si el archivo no trae esta columna o la celda está vacía, se usará ${baseCurrency}, la moneda base de la empresa.`],
      ['Tipo saldo inicial y saldo inicial', 'Opcional. Indica PENDIENTE para una deuda general que el cliente tiene con tu empresa o A FAVOR para un saldo disponible. Deja el importe vacío si no hay saldo inicial.'],
      ['Moneda saldo inicial', `Usa NIO o USD; si no se indica, se usará ${baseCurrency}, la moneda base de la empresa. La tasa vigente se conservará al importar.`],
      ['Estado', 'Usa ACTIVO o INACTIVO. Los clientes inactivos no podrán utilizarse en nuevas operaciones.'],
      ['Previsualización', includeHistory ? 'Selecciona “Clientes + historial (un solo archivo)”. Revisa listas de precios, identificación, moneda y resumen antes de importar. Los avisos no bloquean la importación.' : 'Selecciona “Solo clientes” para revisar los datos antes de importar. Los avisos no bloquean las filas válidas.'],
      [],
      ['LISTAS DE PRECIOS DISPONIBLES', 'Estas son las listas activas al momento de descargar esta plantilla. Puedes usar el código o el nombre en la columna Lista de precios.'],
      ['Código', 'Nombre'],
      ...(importablePriceLists.length ? importablePriceLists.map((list) => [list.code, list.name]) : [['—', 'No hay listas de precios activas registradas.']]),
    ];
    const guide = XLSX.utils.aoa_to_sheet(guideRows);
    guide['!cols'] = [{ wch: 28 }, { wch: 110 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Clientes');
    if (historySheet) XLSX.utils.book_append_sheet(workbook, historySheet, 'Historial');
    XLSX.utils.book_append_sheet(workbook, guide, 'Guía de llenado');
    XLSX.writeFile(workbook, includeHistory ? 'plantilla_clientes_con_historial.xlsx' : 'plantilla_clientes.xlsx');
    toast.success('Plantilla descargada');
  };

  const readImportFile = async (file: File) => {
    if (historyProfileLoading) {
      toast.error('Espera a que cargue el perfil de historial antes de leer el archivo.');
      return;
    }
    setPreviewLoading(true);
    setPreviewProgress(3);
    setHistoryImportNotice(null);
    setCustomerImportBaseRows([]);
    setImportFile(null);
    setImportRows([]);
    setHistorySource(null);
    try {
      if (!/\.(xlsx|xls)$/i.test(file.name)) {
        throw new Error('Solo se permiten archivos Excel (.xlsx o .xls)');
      }
      const parsedWorkbook = await parseSpreadsheetInWorker(file, 'clientes', true, (progress) => {
        setPreviewProgress(Math.min(84, Math.max(3, progress)));
      });
      setPreviewProgress(88);
      const sheetEntries = Object.entries(parsedWorkbook.sheets || {});
      const findSheet = (...aliases: string[]) => {
        const normalizedAliases = new Set(aliases.map(normalizeHeader));
        return sheetEntries.find(([name]) => normalizedAliases.has(normalizeHeader(name)))?.[1];
      };
      const customerSheet = findSheet('clientes', 'customers', 'customer');
      const historySheet = findSheet('historial', 'history', 'estadias', 'facturas');

      if (isHistoryOnlyImport || (isHistoricalImport && !customerSheet)) {
        const rawHistory = historySheet || parsedWorkbook.rows;
        if (rawHistory.length < 1) throw new Error('El archivo no contiene encabezados de historial');
        const source = buildHistorySource(rawHistory);
        if (!source.rows.length) throw new Error('El archivo no contiene registros de historial');
        const config = defaultHistoryConfig(source.headers);
        setHistorySource(source);
        setHistoryConfig(config);
        setCustomerImportBaseRows([]);
        setHistoryImportNotice(null);
        setImportFile(file);
        const prepared = buildHistoryImportRows(source, config);
        setImportRows(validateImportRows(prepared));
        setPreviewProgress(100);
        setImportResult(null);
        const withHistory = prepared.filter((row) => (row.historicalSummaries || []).length > 0).length;
        toast.success(`${prepared.length} clientes únicos preparados · ${withHistory} con resumen histórico completo`);
        return;
      }

      const rawCustomers = customerSheet || parsedWorkbook.rows;
      const parsedCustomers = parseCustomerImportRows(rawCustomers);
      setPreviewProgress(94);
      setImportFile(file);
      if (isHistoricalImport && customerSheet) {
        setCustomerImportBaseRows(parsedCustomers);
        if (historySheet) {
          const source = buildHistorySource(historySheet);
          const config = defaultHistoryConfig(source.headers);
          const preparedHistoryRows = source.rows.length ? buildHistoryImportRows(source, config, parsedCustomers) : [];
          const merged = mergeCustomerHistoryByIdentifier(parsedCustomers, preparedHistoryRows);
          setHistorySource(source);
          setHistoryConfig(config);
          setHistoryImportNotice(merged.unmatchedHistoryGroups
            ? `${merged.unmatchedHistoryGroups} grupo(s) de historial no se vincularon a un cliente único por identificación.`
            : null);
          setImportRows(validateImportRows(merged.rows));
          const withHistory = merged.rows.filter((row) => (row.historicalSummaries || []).length > 0).length;
          toast.success(`${parsedCustomers.length} clientes preparados · ${withHistory} con resumen histórico completo`);
        } else {
          setHistorySource(null);
          setHistoryImportNotice('No se encontró una hoja Historial; se cargarán únicamente los clientes.');
          setImportRows(validateImportRows(parsedCustomers));
          toast.success(`${parsedCustomers.length} clientes listos; no se encontró historial en el archivo`);
        }
      } else {
        setCustomerImportBaseRows([]);
        setHistorySource(null);
        setHistoryImportNotice(null);
        setImportRows(validateImportRows(parsedCustomers));
        toast.success(`${parsedCustomers.length} clientes listos para previsualizar`);
      }
      setPreviewProgress(100);
      setImportResult(null);
    } catch (error: any) {
      setImportFile(null);
      setImportRows([]);
      setCustomerImportBaseRows([]);
      setHistorySource(null);
      setHistoryImportNotice(null);
      toast.error(error?.message || 'No se pudo leer el archivo');
    } finally {
      setPreviewLoading(false);
      setPreviewProgress(0);
    }
  };

  const handleOpenImportPreview = () => {
    if (!importFile || !importRows.length || previewLoading) return;
    setImportOpen(false);
    setImportPreviewOpen(true);
  };

  const clearCustomerImportFile = () => {
    if (previewLoading || importing) return;
    setImportPreviewOpen(false);
    setImportResult(null);
    setImportRows([]);
    setCustomerImportBaseRows([]);
    setImportFile(null);
    setHistorySource(null);
    setHistoryImportNotice(null);
    setPreviewProgress(0);
    if (importFileInputRef.current) importFileInputRef.current.value = '';
  };

  const updateImportRow = (index: number, field: keyof CustomerImportRow, value: string) => {
    const updateRow = (row: CustomerImportRow) => ({
      ...row,
      [field]: field === 'creditLimit' || field === 'openingBalanceAmount' ? (value === '' ? '' : Number(value)) : value,
      ...(field === 'createdAt' ? { createdAtError: undefined } : {}),
      ...(field === 'creditLimitCurrency' ? { creditLimitCurrencyError: undefined } : {}),
      ...(field === 'openingBalanceCurrency' ? { openingBalanceCurrencyError: undefined } : {}),
      ...(field === 'openingBalanceType' ? { openingBalanceTypeError: undefined } : {}),
    });
    setImportRows((current) => current.map((row, rowIndex) => rowIndex === index ? updateRow(row) : row));
    if (importMode === 'HISTORICAL' && customerImportBaseRows.length) {
      setCustomerImportBaseRows((current) => current.map((row, rowIndex) => rowIndex === index ? updateRow(row) : row));
    }
    if (importValidationTimerRef.current !== null) window.clearTimeout(importValidationTimerRef.current);
    importValidationTimerRef.current = window.setTimeout(() => {
      setImportRows((current) => validateImportRows(current));
      importValidationTimerRef.current = null;
    }, 260);
  };

  const executeImport = async (openingBalanceDate?: string) => {
    const validRows = importRows.filter((row) => !row.error);
    const historicalSummaries = isHistoricalImport
      ? validRows.flatMap((row) => (row.historicalSummaries || []).map((summary) => ({ ...summary, identifier: row.taxId || row.ruc })))
      : undefined;
    if (isHistoryOnlyImport ? !historicalSummaries?.length : !validRows.length) return;
    setImporting(true);
    setImportProgress(10);
    setImportResult(null);
    try {
      const result = await customersService.importMassive({
        openingBalanceDate,
        sourceFileName: isHistoricalImport ? importFile?.name : undefined,
        historyOnly: isHistoryOnlyImport,
        historicalSummaries,
        rows: isHistoryOnlyImport ? [] : validRows.map(({ error: _error, warning: _warning, historyReviewError: _historyError, historyReviewWarning: _historyWarning, historicalSummaries: _summaries, createdAtError: _createdAtError, creditLimitCurrencyError: _currencyError, openingBalanceCurrencyError: _openingCurrencyError, openingBalanceTypeError: _openingTypeError, ...row }) => ({
          ...row,
          type: row.type === 'COMPANY' ? 'company' : 'individual',
          companyName: row.type === 'COMPANY' ? row.companyName.trim() || undefined : undefined,
          creditLimit: row.creditLimit === '' ? undefined : row.creditLimit,
          creditLimitCurrency: row.creditLimitCurrency,
          openingBalanceAmount: row.openingBalanceAmount === '' ? undefined : row.openingBalanceAmount,
          openingBalanceType: row.openingBalanceType || undefined,
        })),
      });
      setImportProgress(90);
      const omittedHistoricalSummaries = isHistoricalImport
        ? validRows.filter((row) => row.historyReviewWarning && !(row.historicalSummaries || []).length).length
        : 0;
      setImportResult({
        ...result,
        warnings: omittedHistoricalSummaries
          ? [`La previsualización incluye ${omittedHistoricalSummaries} clientes sin resumen histórico por datos pendientes de revisión.`, ...result.warnings]
          : result.warnings,
      });
      // Espera el refresco para que los clientes importados ya estén visibles
      // al volver al listado.
      if (!isHistoryOnlyImport && pagination && pagination.page !== 1) pagination.onPageChange(1);
      await onRefresh();
      setImportProgress(100);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo importar clientes');
    } finally {
      setImporting(false);
      setImportProgress(0);
    }
  };

  const finishImport = () => {
    setImportResult(null);
    setImportPreviewOpen(false);
    setImportRows([]);
    setCustomerImportBaseRows([]);
    setImportFile(null);
    setHistorySource(null);
    setHistoryImportNotice(null);
  };

  const filtered = data.filter(c => {
    // En la vista principal el servidor ya aplica la búsqueda sobre el conjunto
    // completo; no vuelvas a filtrar una página parcial con una segunda regla.
    const search = onSearchChange ? '' : searchTerm.trim().toLocaleLowerCase('es-NI');
    const customerStatus = String(c.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (statusFilter !== 'ALL' && customerStatus !== statusFilter) return false;
    if (customerTypeFilter !== 'ALL' && String(c.type || '').toUpperCase() !== customerTypeFilter) return false;
    if (balanceFilter === 'PENDING' && getCustomerDebtAmount(c) <= 0.009) return false;
    const contactMatches = [c.primaryContact, ...(c.contacts || [])].some((contact) =>
      [contact?.name, contact?.roleOrRelationship, contact?.phone, contact?.email]
        .some((value) => String(value || '').toLocaleLowerCase('es-NI').includes(search)),
    );
    return (
      !search ||
      String(c.name || '').toLowerCase().includes(search) ||
      String(c.companyName || '').toLowerCase().includes(search) ||
      (c.email || '').toLowerCase().includes(search) ||
      (c.code || '').toLowerCase().includes(search) ||
      (c.taxId || '').toLowerCase().includes(search) ||
      (c.ruc || '').toLowerCase().includes(search) ||
      (c.phone || '').toLowerCase().includes(search) ||
      contactMatches
    );
  });

  const colFilters = useColumnFilters();
  // La fecha real de creación define el orden inicial; el código solo desempata.
  const filteredAndSorted = [...filtered].sort(compareCustomerRecency);
  const filterGetters = {
    code: (row: Customer) => customerCodeNumber(row),
    name: (row: Customer) => {
      return row.name || '';
    },
    type: (row: Customer) => String(row.type || '').toUpperCase(),
  };
  const filteredData = colFilters.applyTo(filteredAndSorted, filterGetters);
  const requestCustomerExport = (format: 'pdf' | 'xlsx', paperFormat: PdfPaperFormat = 'letter') => {
    if (!canPerform('SALES_CLIENTS', 'export')) return;
    setCustomerExportFormat(format);
    setCustomerExportPaperFormat(paperFormat);
    setCustomerExportColumnKeys([...visibleColumnKeys]);
    setCustomerExportDialogOpen(true);
  };

  const exportCustomerColumnValue = (customer: Customer, key: string): string | number => {
    switch (key) {
      case 'code': return customer.code || customer.id?.slice(0, 8) || '—';
      case 'name': return customer.name || '—';
      case 'taxId': return customer.taxId || '—';
      case 'ruc': return customer.ruc || '—';
      case 'type': return String(customer.type || '').toUpperCase() === 'INDIVIDUAL' ? 'Particular' : 'Empresa';
      case 'fiscalRegime': return customer.fiscalRegime || '—';
      case 'priceListId': return customer.priceList?.name || priceLists.find((list) => list.id === customer.priceListId)?.name || 'Sin asignar';
      case 'email': return customer.email || '—';
      case 'phone': return customer.phone ? formatCustomerPhoneForDisplay(String(customer.phone), customer.countryCode || countryCodeFromLegacy(customer.country) || 'NI') : '—';
      case 'department': return customer.department || '—';
      case 'creditLimit': return customer.creditLimit == null ? '—' : formatCurrentAmount(Number(customer.creditLimit), normalizeCurrency(customer.creditLimitCurrency, baseCurrency));
      case 'creditDays': return customer.creditDays == null ? 'Sin plazo' : Number(customer.creditDays) === 0 ? 'Mismo día' : `${customer.creditDays} días`;
      case 'balance': {
        const debt = getCustomerDebtAmount(customer);
        const favor = getCustomerFavorAmount(customer);
        return [
          ...(debt > 0.005 ? [`Pendiente: ${formatCurrentAmount(debt, baseCurrency)}`] : []),
          ...(favor > 0.005 ? [`A favor: ${formatCurrentAmount(favor, baseCurrency)}`] : []),
        ].join(' · ') || 'Saldo al día';
      }
      case 'unsupportedBalance': {
        const info = (customer as any).unsupportedBalance;
        if (!info) return '—';
        return Math.abs(Number(info.unsupportedBalance || 0)) <= 1 ? 'Cuadrado' : formatCurrentAmount(Number(info.unsupportedBalance), baseCurrency);
      }
      case 'customerLoans': {
        const loans = customer.customerLoansSummary;
        return loans?.totalCount ? `${loans.activeCount} vigente(s) · ${formatCurrentAmount(Number(loans.outstandingBalance || 0), normalizeCurrency(loans.currency, baseCurrency))}` : 'Sin préstamos';
      }
      case 'createdAt': return customer.createdAt ? formatDateEs(customer.createdAt, true) : '—';
      case 'status': return String(customer.status || '').toUpperCase() === 'INACTIVE' ? 'Inactivo' : 'Activo';
      default: return '—';
    }
  };

  /** Clientes que cumplen TODOS los filtros activos (búsqueda, estado, tipo, fecha, saldo y columnas), sin paginar. */
  const loadFilteredCustomersForExport = async (): Promise<Customer[]> => {
    const exportCustomersRows = await fetchAllReportPages<Customer>(
      (filters) => customersService.getAll(filters),
      {
        pageSize: 5000,
        report: true,
        export: true,
        search: searchTerm.trim() || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      },
    );
    const normalizedSearch = searchTerm.trim().toLocaleLowerCase('es');
    const matchingRows = exportCustomersRows.filter((customer) => {
      const customerStatus = String(customer.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
      const customerType = String(customer.type || '').toUpperCase();
      return customerMatchesSearch(customer, normalizedSearch)
        && (statusFilter === 'ALL' || customerStatus === statusFilter)
        && (customerTypeFilter === 'ALL' || customerType === customerTypeFilter)
        && (balanceFilter === 'ALL' || getCustomerDebtAmount(customer) > 0.009);
    }).sort(compareCustomerRecency);
    return colFilters.applyTo(matchingRows, filterGetters);
  };
  /** Predicado para los reportes «de todos»: solo facturas/recibos de los clientes que pasan los filtros. */
  const buildCustomerReportFilter = async () => {
    const customers = await loadFilteredCustomersForExport();
    const norm = (value: unknown) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
    const ids = new Set(customers.map((customer) => String(customer.id)));
    const names = new Set(customers.map((customer) => norm(customer.name)));
    return (row: any) => {
      const id = row?.customerId || row?.customer?.id;
      return (id && ids.has(String(id))) || names.has(norm(row?.customer?.name || row?.customerName));
    };
  };

  /** Cada despliegue retira los módulos de la versión anterior: en una pestaña vieja el reporte solo sale tras recargar. */
  const recoverIfOutdated = (moduleName: string, error: unknown) =>
    recoverFromStaleModule(moduleName, error, reportChunkLoadIncident);
  useEffect(() => {
    if (consumeStaleModuleReload()) toast.info('NovaHub se actualizó. Vuelve a generar el reporte.', { duration: 10_000 });
  }, []);
  const exportCustomers = async (format: 'pdf' | 'xlsx', paperFormat: PdfPaperFormat = 'letter', selectedColumnKeys = visibleColumnKeys, previewSession: PdfBrowserPreviewSession | null = null) => {
    if (!canPerform('SALES_CLIENTS', 'export')) {
      closePdfBrowserPreview(previewSession);
      return;
    }
    const selectedColumns = columnOptions.filter((option) => selectedColumnKeys.includes(option.key));
    if (selectedColumns.length === 0) {
      toast.error('Selecciona al menos una columna para exportar.');
      return;
    }
    setExportingCustomers(true);
    try {
      const customers = await loadFilteredCustomersForExport();
      const activeCount = customers.filter((customer) => String(customer.status || '').toUpperCase() !== 'INACTIVE').length;
      const inactiveCount = customers.length - activeCount;
      const individualCount = customers.filter((customer) => String(customer.type || '').toUpperCase() === 'INDIVIDUAL').length;
      const companyCount = customers.filter((customer) => String(customer.type || '').toUpperCase() === 'COMPANY').length;
      const rows = customers.map((customer) => Object.fromEntries(
        selectedColumns.map((column) => [column.label, exportCustomerColumnValue(customer, column.key)]),
      ));
      if (!rows.length) {
        closePdfBrowserPreview(previewSession);
        toast.error('No hay clientes para exportar con los filtros actuales.');
        return;
      }

      const filters = {
        Búsqueda: searchTerm.trim() || 'Todas',
        Estado: statusFilter === 'ALL' ? 'Todos' : statusFilter === 'ACTIVE' ? 'Activos' : 'Inactivos',
        Tipo: customerTypeFilter === 'ALL' ? 'Todos' : customerTypeFilter === 'INDIVIDUAL' ? 'Particulares' : 'Empresas',
        'Fecha de ingreso': dateFrom || dateTo ? `${dateFrom || 'Sin inicio'} – ${dateTo || 'Sin fin'}` : 'Todas',
        Saldo: balanceFilter === 'PENDING' ? 'Con saldo pendiente' : 'Todos',
      };
      const fileName = buildDatedDownloadFileName(['listado_de_clientes'], format);
      if (format === 'xlsx') {
        createReportWorkbook({
          fileName,
          sheets: [{ name: 'Clientes', rows }],
          filters,
        });
      } else {
        const report = await generateConfiguredReportSectionsPDF({
          targetKey: 'ventas.customers',
          title: 'Listado de clientes',
          tenantName: user?.tenantName || 'Mi Empresa',
          tenantLogo: user?.sessionBranding?.logo || '',
          kpis: [
            { label: 'CLIENTES', value: String(rows.length), detail: 'En este listado' },
            { label: 'ACTIVOS', value: String(activeCount), detail: 'Estado activo' },
            { label: 'INACTIVOS', value: String(inactiveCount), detail: 'Estado inactivo' },
            { label: 'PARTICULARES', value: String(individualCount), detail: 'Personas' },
            { label: 'EMPRESAS', value: String(companyCount), detail: 'Organizaciones' },
          ],
          sections: [{ id: 'sales-customers', title: 'Clientes', headers: Object.keys(rows[0]), widths: selectedColumns.map(() => 100 / Math.max(selectedColumns.length, 1)), rows: rows.map((row) => Object.values(row)) }],
          fileName,
          format: paperFormat,
          useVectorTables: rows.length > 500,
          save: false,
        });
        showPdfInBrowserPreview(report.output('blob'), fileName, previewSession);
      }
      toast.success(format === 'xlsx'
        ? 'Reporte de clientes exportado en Excel.'
        : 'Vista previa del reporte lista. Puedes descargar el PDF desde el visor.');
    } catch (error) {
      closePdfBrowserPreview(previewSession);
      if (recoverIfOutdated('clientes-exportar', error)) return;
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el reporte de clientes.');
    } finally {
      setExportingCustomers(false);
    }
  };
  const [allReceivablesBusy, setAllReceivablesBusy] = useState(false);
  /** Un solo PDF 16:9 con las cuentas por cobrar de todos los clientes (factura, remisión y recibos aplicados). */
  const downloadAllReceivables = async () => {
    if (allReceivablesBusy) return;
    setAllReceivablesBusy(true);
    const toastId = toast.loading('Preparando las cuentas por cobrar de todos los clientes…');
    try {
      const { downloadAllReceivablesPdf } = await import('../../utils/receivablesLandscapePdf');
      const customerFilter = await buildCustomerReportFilter();
      const done = await downloadAllReceivablesPdf({ customerFilter, tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', onProgress: (message) => toast.loading(message, { id: toastId }) });
      if (!done) toast.info('No hay facturas con saldo pendiente.');
    } catch (error) {
      if (recoverIfOutdated('clientes-cuentas-por-cobrar', error)) return;
      toast.error('No se pudo generar el PDF de cuentas por cobrar.');
    } finally {
      toast.dismiss(toastId);
      setAllReceivablesBusy(false);
    }
  };
  const [allStatementsBusy, setAllStatementsBusy] = useState(false);
  const [statementsFormatOpen, setStatementsFormatOpen] = useState(false);
  /** Estados de cuenta de todos los clientes en un solo archivo. */
  const downloadAllStatements = async (format: 'pdf' | 'xlsx') => {
    if (allStatementsBusy) return;
    setAllStatementsBusy(true);
    const toastId = toast.loading('Preparando los estados de cuenta de todos los clientes…');
    try {
      const tools = await import('../../utils/allStatementsReport');
      const run = format === 'pdf' ? tools.downloadAllStatementsPdf : tools.downloadAllStatementsExcel;
      const customerFilter = await buildCustomerReportFilter();
      const done = await run({ customerFilter, tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', userName: user?.name, onProgress: (message) => toast.loading(message, { id: toastId }) });
      if (!done) toast.info('No hay facturas con saldo pendiente ni ' + favorTerms().term + '.');
    } catch (error: any) {
      console.error('Estados de cuenta de todos', error);
      if (recoverIfOutdated('clientes-estados-de-cuenta', error)) return;
      toast.error(`No se pudieron generar los estados de cuenta. ${error?.response?.data?.message || error?.message || ''}`.trim());
    } finally {
      toast.dismiss(toastId);
      setAllStatementsBusy(false);
    }
  };
  const [agingBusy, setAgingBusy] = useState(false);
  /** Un solo PDF con la antigüedad de saldos de todos los clientes. */
  const downloadAgingAll = async () => {
    if (agingBusy) return;
    setAgingBusy(true);
    const toastId = toast.loading('Preparando la antigüedad de saldos…');
    try {
      const { downloadAgingBalancesPdf } = await import('../../utils/receivablesLandscapePdf');
      const customerFilter = await buildCustomerReportFilter();
      const done = await downloadAgingBalancesPdf({ customerFilter, tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', onProgress: (message) => toast.loading(message, { id: toastId }) });
      if (!done) toast.info('No hay facturas con saldo pendiente.');
    } catch (error) {
      if (recoverIfOutdated('clientes-antiguedad-de-saldos', error)) return;
      toast.error('No se pudo generar la antigüedad de saldos.');
    } finally {
      toast.dismiss(toastId);
      setAgingBusy(false);
    }
  };
  const [statementBusyId, setStatementBusyId] = useState<string | null>(null);
  /** Cuentas por cobrar en PDF (facturado, pagado, pendiente, factura y remisión) de uno o varios clientes. */
  const downloadCustomerReceivables = async (customerIds: string[]) => {
    if (statementBusyId || !customerIds.length) return;
    setStatementBusyId(customerIds.length === 1 ? customerIds[0] : 'bulk');
    const toastId = customerIds.length > 1 ? toast.loading(`Preparando cuentas por cobrar de ${customerIds.length} clientes…`) : undefined;
    try {
      const wanted = new Set(customerIds);
      const customers = ((data as any[]) || []).filter((customer) => wanted.has(String(customer.id)))
        .map((customer) => ({ id: String(customer.id), name: String(customer.name || customer.code || 'Cliente'), doc: customer.taxId || customer.ruc || null }));
      const done = await downloadReceivablesPdf({ customers: customers.length ? customers : customerIds.map((id) => ({ id, name: 'Cliente' })), tenantName: user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '' });
      if (!done) toast.info('Los clientes seleccionados no tienen facturas.');
    } catch (error) {
      if (recoverIfOutdated('clientes-cuentas-por-cobrar', error)) return;
      toast.error('No se pudo generar el PDF de cuentas por cobrar.');
    } finally {
      if (toastId !== undefined) toast.dismiss(toastId);
      setStatementBusyId(null);
    }
  };
  const hasColumnValueFilters = Object.values(colFilters.state).some((filter) => Boolean(filter.values?.length));
  const columnFilterSummaryQuery = useQuery({
    queryKey: ['sales', 'customers-kpi-filtered-rows', tenantKey, searchTerm, dateFrom, dateTo],
    queryFn: ({ signal }) => fetchAllReportPages<Customer>(
      (filters) => customersService.getAll(filters, signal),
      { pageSize: 5000, report: true, search: searchTerm, dateFrom, dateTo },
      signal,
    ),
    enabled: hasColumnValueFilters,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const fallbackSummaryRows = hasColumnValueFilters ? columnFilterSummaryQuery.data : undefined;
  // El fallback ya filtra en backend e incluye los nombres de contactos relacionados.
  const summarySearchRows = fallbackSummaryRows || [];
  const summaryRowsWithoutTypeFilter = colFilters.applyTo(summarySearchRows.filter((customer) => {
    const customerStatus = String(customer.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    return statusFilter === 'ALL' || customerStatus === statusFilter;
  }).sort(compareCustomerRecency), filterGetters);
  const summaryRowsWithoutQuickFilters = colFilters.applyTo([...summarySearchRows].sort(compareCustomerRecency), filterGetters);
  const summaryFilteredData = colFilters.applyTo(summarySearchRows.filter((customer) => {
    const customerStatus = String(customer.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    return (statusFilter === 'ALL' || customerStatus === statusFilter)
      && (customerTypeFilter === 'ALL' || String(customer.type || '').toUpperCase() === customerTypeFilter);
  }).sort(compareCustomerRecency), filterGetters);
  const isKpiSummaryLoading = hasColumnValueFilters
    ? columnFilterSummaryQuery.isPending || columnFilterSummaryQuery.isFetching
    : summaryLoading;
  const isKpiSummaryError = hasColumnValueFilters ? columnFilterSummaryQuery.isError : summaryError;
  const summaryAvailable = hasColumnValueFilters ? fallbackSummaryRows !== undefined : summaryData !== undefined;
  const summaryGroups = summaryData?.groups || [];
  const summaryGroupsWithoutStatusFilter = summaryGroups.filter((group) => statusFilter === 'ALL' || group.status === statusFilter);
  const summaryGroupsForDebt = summaryGroupsWithoutStatusFilter.filter((group) => customerTypeFilter === 'ALL' || group.type === customerTypeFilter);
  const loadError = error instanceof Error ? error.message : error ? 'No se pudo cargar la información de clientes.' : '';
  const typeOptions = [
    { value: 'INDIVIDUAL', label: 'Particular', count: filtered.filter((c) => String(c.type || '').toUpperCase() === 'INDIVIDUAL').length },
    { value: 'COMPANY', label: 'Empresa', count: filtered.filter((c) => String(c.type || '').toUpperCase() === 'COMPANY').length },
  ];

  const changeCreditLimitCurrency = (draft: CustomerDraft, nextCurrency: SupportedCurrency): CustomerDraft => ({
    ...draft,
    creditLimitCurrency: nextCurrency,
      });

  const handleUpdate = async (id: string | number, updates: CustomerUpdatePayload) => {
    try {
      if (updates.status !== undefined && Object.keys(updates).length === 1) {
        await customersService.setStatus(id.toString(), updates.status);
        toast.success('Estado del cliente actualizado');
        await onRefresh();
        return;
      }
      const currentCustomer = data.find((customer) => String(customer.id) === String(id));
      const storedCreditLimitCurrency = preserveCreditLimitCurrency(updates.creditLimitCurrency, currentCustomer?.creditLimitCurrency);
      const effectiveUpdates = updates.creditLimitCurrency === undefined && updates.creditLimit !== undefined && storedCreditLimitCurrency
        ? { ...updates, creditLimitCurrency: storedCreditLimitCurrency }
        : updates;
      if (updates.email !== undefined && String(updates.email || '').trim() && !/^\S+@\S+\.\S+$/.test(String(updates.email).trim())) {
        throw new Error('El correo no es válido (ej. cliente@correo.com)');
      }
      const countryCode = String(updates.countryCode || currentCustomer?.countryCode || countryCodeFromLegacy(currentCustomer?.country) || 'NI');
      if (updates.phone !== undefined && String(updates.phone || '').trim() && !isCustomerPhoneValid(String(updates.phone), countryCode)) throw new Error('El teléfono no es válido para el país seleccionado');
      if (updates.contactPhone !== undefined && String(updates.contactPhone || '').trim() && !isCustomerPhoneValid(String(updates.contactPhone), countryCode)) throw new Error('El teléfono del contacto no es válido para el país seleccionado');
      if (updates.creditLimit !== undefined) {
        const limit = Number(updates.creditLimit);
        if (!Number.isFinite(limit) || limit < 0) throw new Error('El límite de crédito debe ser un número mayor o igual a cero');
      }
      if (effectiveUpdates.creditLimitCurrency !== undefined && !['NIO', 'USD'].includes(String(effectiveUpdates.creditLimitCurrency).toUpperCase())) {
        throw new Error('La moneda del límite de crédito debe ser NIO o USD');
      }
      if (updates.creditDays !== undefined && updates.creditDays !== null) {
        const days = Number(updates.creditDays);
        if (!Number.isFinite(days) || days < 0 || !Number.isInteger(days)) throw new Error('El plazo de crédito debe ser un número entero de días (0 = vence el mismo día)');
      }
      const nextType = String(updates.type ?? currentCustomer?.type ?? '').toUpperCase();
      const nextRuc = String(updates.ruc ?? currentCustomer?.ruc ?? '').trim();
      if (updates.taxId !== undefined && String(updates.taxId || '').trim() && !isCustomerIdentifierValid(String(updates.taxId), 'taxId', countryCode)) throw new Error('La identificación fiscal no es válida para el país seleccionado');
      if (updates.ruc !== undefined && String(updates.ruc || '').trim() && !isCustomerIdentifierValid(String(updates.ruc), 'ruc', countryCode)) throw new Error('El RUC no es válido para el país seleccionado');
      const nextIdentifiers = [updates.taxId ?? currentCustomer?.taxId, updates.ruc ?? currentCustomer?.ruc]
        .map((value) => identifierComparisonKey(String(value || '')))
        .filter(Boolean);
      const duplicateCustomer = data.find((customer) => {
        if (String(customer.id) === String(id)) return false;
        const customerIdentifiers = [customer.taxId, customer.ruc]
          .map((value) => identifierComparisonKey(String(value || '')))
          .filter(Boolean);
        return nextIdentifiers.some((identifier) => customerIdentifiers.includes(identifier));
      });
      if (duplicateCustomer) {
        throw new Error(`La cédula o el RUC ya está registrado en el cliente ${duplicateCustomer.name}.`);
      }
      const rucDecision = resolveMissingRucCreditDecision({
        rucRequired: customerRucRequired(nextType, countryCode),
        previousRucRequired: currentCustomer
          ? customerRucRequired(String(currentCustomer.type || '').toUpperCase(), currentCustomer.countryCode || countryCodeFromLegacy(currentCustomer.country))
          : false,
        ruc: nextRuc,
        previousRuc: currentCustomer?.ruc,
        previousCreditLimit: currentCustomer?.creditLimit,
        nextCreditLimit: effectiveUpdates.creditLimit ?? currentCustomer?.creditLimit,
        previousCreditLimitCurrency: currentCustomer?.creditLimitCurrency || baseCurrency,
        nextCreditLimitCurrency: effectiveUpdates.creditLimitCurrency ?? currentCustomer?.creditLimitCurrency,
      });
      if (rucDecision === 'confirm' && effectiveUpdates.confirmMissingRuc !== true) {
        setPendingMissingRucConfirmation({ customerId: id, updates: effectiveUpdates, closeEditOnSuccess: false });
        throw new MissingRucConfirmationRequired('Falta confirmar que se guardará el límite sin RUC.');
      }
      const normalizedUpdates = effectiveUpdates.ruc === undefined
        ? effectiveUpdates
        : {
          ...effectiveUpdates,
          ruc: countryCode.toUpperCase() === 'NI'
            ? normalizeNicaraguanRuc(effectiveUpdates.ruc)
            : String(effectiveUpdates.ruc || '').trim(),
        };
      await customersService.update(id.toString(), normalizedUpdates);
      toast.success('Cliente actualizado correctamente');
      await onRefresh();
    } catch (e: any) {
      if (!(e instanceof MissingRucConfirmationRequired)) {
        toast.error(e?.response?.data?.message || e?.message || 'Error al actualizar cliente');
      }
      throw e;
    }
  };

  const buildCustomerPayload = (draft: CustomerDraft, forUpdate = false): CustomerUpdatePayload => ({
    ...(!forUpdate && draft.createdAt ? { createdAt: draft.createdAt } : {}),
    name: draft.name.trim(),
    companyName: draft.type === 'company' ? draft.companyName.trim() || null : null,
    type: draft.type,
    fiscalRegime: draft.fiscalRegime.trim() || undefined,
    priceListId: draft.priceListId && draft.priceListId !== NEW_PRICE_LIST ? draft.priceListId : undefined,
    taxId: draft.taxId.trim() || (forUpdate ? null : undefined),
    ruc: draft.countryCode.toUpperCase() === 'NI' ? normalizeNicaraguanRuc(draft.ruc) || null : draft.ruc.trim() || null,
    email: draft.email.trim() || undefined,
    phone: draft.phone.trim() ? normalizeCustomerPhone(draft.phone, draft.countryCode) || draft.phone.trim() : forUpdate ? null : undefined,
    contacts: draft.contacts.map((contact) => ({
      ...(contact.id ? { id: contact.id } : {}),
      name: contact.name.trim() || null,
      roleOrRelationship: contact.roleOrRelationship.trim() || null,
      phone: contact.phone.trim() || null,
      email: contact.email.trim() || null,
      isPrimary: draft.type === 'company' && contact.isPrimary,
    })),
    ...(forUpdate ? { expectedContactsVersion: draft.contactsVersion ?? 0 } : {}),
    address: draft.address.trim() || undefined,
    city: draft.city.trim() || undefined,
    department: draft.department.trim() || undefined,
    country: draft.country.trim() || undefined,
    countryCode: draft.countryCode,
    creditLimit: draft.creditLimit === '' ? undefined : Number(draft.creditLimit),
    creditLimitCurrency: draft.creditLimitCurrency,
    creditDays: draft.creditDays === '' ? (forUpdate ? null : undefined) : Number(draft.creditDays),
    ...(freightEnabled ? { carriesFreight: draft.carriesFreight === true } : {}),
    notes: draft.notes.trim() || undefined,
    status: draft.status,
  });

  const validateCustomerDraft = (draft: CustomerDraft, excludeCustomerId?: string) => {
    if (!draft.name.trim()) {
      toast.error('El nombre del cliente es obligatorio');
      return false;
    }
    if (draft.email.trim() && !/^\S+@\S+\.\S+$/.test(draft.email.trim())) {
      toast.error('El correo del cliente no es válido');
      return false;
    }
    if (draft.taxId.trim() && !isCustomerIdentifierValid(draft.taxId, 'taxId', draft.countryCode)) { toast.error('La identificación fiscal no es válida para el país seleccionado'); return false; }
    if (draft.ruc.trim() && !isCustomerIdentifierValid(draft.ruc, 'ruc', draft.countryCode)) { toast.error('El RUC debe tener 14 caracteres válidos sin guiones (ej. J0310000007669 o 0013007660022M)'); return false; }
    if (draft.phone.trim() && !isCustomerPhoneValid(draft.phone, draft.countryCode)) { toast.error('El teléfono no es válido para el país seleccionado'); return false; }
    if (draft.contacts.length > 50) { toast.error('Un cliente puede tener hasta 50 contactos o referencias.'); return false; }
    if (draft.type === 'company' && draft.contacts.filter((contact) => contact.isPrimary).length > 1) { toast.error('Solo puedes marcar un contacto como principal.'); return false; }
    for (const [index, contact] of draft.contacts.entries()) {
      if (!contact.name.trim() && !contact.id) { toast.error(`Completa el nombre del contacto o referencia ${index + 1}.`); return false; }
      if (contact.isPrimary && draft.type === 'company' && !contact.name.trim()) { toast.error('El contacto principal debe tener nombre.'); return false; }
      if (contact.phone.trim() && contact.phone !== contact.originalPhone && !isCustomerPhoneValid(contact.phone, draft.countryCode)) { toast.error(`El teléfono del contacto ${index + 1} no es válido para el país seleccionado.`); return false; }
      if (contact.email.trim() && contact.email !== contact.originalEmail && !/^\S+@\S+\.\S+$/.test(contact.email.trim())) { toast.error(`El correo del contacto ${index + 1} no es válido.`); return false; }
    }
    const identifiers = [draft.taxId, draft.ruc].map((value) => identifierComparisonKey(value)).filter(Boolean);
    const duplicateCustomer = data.find((customer) => {
      if (excludeCustomerId && String(customer.id) === String(excludeCustomerId)) return false;
      const customerIdentifiers = [customer.taxId, customer.ruc]
        .map((value) => identifierComparisonKey(String(value || '')))
        .filter(Boolean);
      return identifiers.some((identifier) => customerIdentifiers.includes(identifier));
    });
    if (duplicateCustomer) {
      toast.error(`La cédula o el RUC ya está registrado en el cliente ${duplicateCustomer.name}.`);
      return false;
    }
    if (draft.creditLimit !== '' && (!Number.isFinite(Number(draft.creditLimit)) || Number(draft.creditLimit) < 0)) {
      toast.error('El límite de crédito debe ser un número mayor o igual a cero');
      return false;
    }
    if (!['NIO', 'USD'].includes(draft.creditLimitCurrency)) {
      toast.error('La moneda del límite de crédito debe ser NIO o USD');
      return false;
    }
    if (draft.creditDays !== '' && (!Number.isFinite(Number(draft.creditDays)) || Number(draft.creditDays) < 0 || !Number.isInteger(Number(draft.creditDays)))) {
      toast.error('El plazo de crédito debe ser un número entero de días (0 = vence el mismo día)');
      return false;
    }
    return true;
  };

  const openEditCustomer = async (customer: Customer) => {
    let fullCustomer: Customer;
    try {
      fullCustomer = await customersService.getById(String(customer.id));
    } catch (error: any) {
      toast.error(error?.message || 'No se pudieron cargar los contactos completos del cliente.');
      return;
    }
    setEditingCustomer(fullCustomer);
    setEditCustomer(customerToDraft(fullCustomer, baseCurrency));
    setPortalAccess(null);
    setPortalEmail('');
    setPortalPassword('');
    setPortalEnabled(true);
    setEditOpen(true);
    setPortalLoading(true);
    customersService.getPortalAccess(fullCustomer.id)
      .then((access) => {
        setPortalAccess(access);
        setPortalEmail(access?.user?.email || '');
        setPortalEnabled(access?.user?.isActive !== false);
      })
      .catch(() => setPortalAccess({ enabled: false }))
      .finally(() => setPortalLoading(false));
  };

  const handleSavePortalAccess = async () => {
    if (!editingCustomer) return;
    if (!portalEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(portalEmail.trim())) {
      toast.error('Escribe un correo válido para el acceso del portal.');
      return;
    }
    if (!portalAccess?.enabled && !portalPassword) {
      toast.error('La contraseña es obligatoria al crear el acceso.');
      return;
    }
    setPortalSaving(true);
    try {
      const result = await customersService.savePortalAccess(editingCustomer.id, { email: portalEmail.trim(), ...(portalPassword ? { password: portalPassword } : {}), isActive: portalEnabled });
      setPortalAccess(result);
      setPortalPassword('');
      toast.success('Acceso del portal guardado. El cliente podrá entrar desde este mismo login.');
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo guardar el acceso del portal.');
    } finally {
      setPortalSaving(false);
    }
  };

  const handleSaveEdit = async () => {
    if (!editingCustomer) return;
    const decision = resolveMissingRucCreditDecision({
      rucRequired: customerRucRequired(editCustomer.type, editCustomer.countryCode),
      previousRucRequired: customerRucRequired(
        String(editingCustomer.type || '').toUpperCase(),
        editingCustomer.countryCode || countryCodeFromLegacy(editingCustomer.country),
      ),
      ruc: editCustomer.ruc,
      previousRuc: editingCustomer.ruc,
      previousCreditLimit: editingCustomer.creditLimit,
      nextCreditLimit: editCustomer.creditLimit === '' ? undefined : Number(editCustomer.creditLimit),
      previousCreditLimitCurrency: editingCustomer.creditLimitCurrency || baseCurrency,
      nextCreditLimitCurrency: editCustomer.creditLimitCurrency,
    });
    if (!validateCustomerDraft(editCustomer, String(editingCustomer.id))) return;
    const updates = buildCustomerPayload(editCustomer, true);
    if (decision === 'confirm') {
      setPendingMissingRucConfirmation({ customerId: editingCustomer.id, updates, closeEditOnSuccess: true });
      return;
    }
    setSavingEdit(true);
    try {
      await handleUpdate(editingCustomer.id, updates);
      setEditOpen(false);
      setEditingCustomer(null);
    } catch {
      // handleUpdate already displays the server or validation error.
    } finally {
      setSavingEdit(false);
    }
  };

  const confirmSaveWithoutRuc = async () => {
    if (!pendingMissingRucConfirmation) return;
    const pending = pendingMissingRucConfirmation;
    setSavingEdit(true);
    try {
      await handleUpdate(pending.customerId, { ...pending.updates, confirmMissingRuc: true });
      if (pending.closeEditOnSuccess) {
        setEditOpen(false);
        setEditingCustomer(null);
      }
      setPendingMissingRucConfirmation(null);
    } catch {
      // handleUpdate already displays the server or validation error.
    } finally {
      setSavingEdit(false);
    }
  };

  const handleAddPendingCustomer = () => {
    if (!validateCustomerDraft(newCustomer)) return;
    setPendingCustomers((current) => [...current, { ...newCustomer, id: `draft-${Date.now()}-${current.length}` }]);
    setNewCustomer(emptyCustomerDraft(displayCurrency, defaultCountryCode, countryNameForForm(defaultCountryCode, countries)));
    toast.success('Cliente agregado a la lista de espera');
  };

  /** Si se eligió «Crear lista nueva», la crea (o reutiliza la del mismo nombre) y devuelve el borrador con su id. */
  const withNewPriceList = async <T extends CustomerDraft>(draft: T): Promise<T> => {
    if (draft.priceListId !== NEW_PRICE_LIST) return draft;
    const name = draft.name.trim();
    const existing = priceLists.find((list) => String(list.name || '').trim().toLowerCase() === name.toLowerCase());
    if (existing) return { ...draft, priceListId: existing.id };
    const response: any = await priceListsService.create({ name });
    const created = response?.data?.data ?? response?.data ?? response;
    if (!created?.id) throw new Error('No se pudo crear la lista de precios del cliente.');
    setPriceLists((current) => [...current, created]);
    return { ...draft, priceListId: created.id };
  };

  const handleCreateClient = async () => {
    if (!validateCustomerDraft(newCustomer)) return;
    setCreating(true);
    try {
      await customersService.create(buildCustomerPayload(await withNewPriceList(newCustomer)));
      toast.success('Nuevo cliente creado');
      setNewCustomer(emptyCustomerDraft(displayCurrency, defaultCountryCode, countryNameForForm(defaultCountryCode, countries)));
      if (pendingCustomers.length === 0) setCreateOpen(false);
      if (pagination && pagination.page !== 1) pagination.onPageChange(1);
      await onRefresh();
    } catch (e: any) {
      console.error('Error creating customer:', e);
      toast.error(e?.response?.data?.message || e?.message || 'Error al crear cliente');
    } finally {
      setCreating(false);
    }
  };

  const handleSavePendingCustomers = async () => {
    if (!pendingCustomers.length) return;
    setCreating(true);
    try {
      const result = await Promise.allSettled(pendingCustomers.map(async ({ id: _id, ...draft }) => customersService.create(buildCustomerPayload(await withNewPriceList(draft)))));
      const created = result.filter((item) => item.status === 'fulfilled').length;
      const failed = result.length - created;
      if (failed) toast.warning(`${created} clientes guardados y ${failed} no se pudieron guardar`);
      else toast.success(`${created} clientes guardados correctamente`);
      setPendingCustomers([]);
      setNewCustomer(emptyCustomerDraft(displayCurrency, defaultCountryCode, countryNameForForm(defaultCountryCode, countries)));
      setCreateOpen(false);
      if (pagination && pagination.page !== 1) pagination.onPageChange(1);
      await onRefresh();
    } finally {
      setCreating(false);
    }
  };

  if (importPreviewOpen) {
    return <CustomerImportPreview rows={importRows} fileName={importFile?.name || ''} priceLists={priceLists} defaultCreditLimitCurrency={baseCurrency} defaultOpeningBalanceCurrency={baseCurrency} countryOptions={countries} isSidebarCollapsed={isSidebarCollapsed} historyOnly={isHistoryOnlyImport} historicalImport={isHistoricalImport} importNotice={historyImportNotice} importing={importing} progress={importProgress} result={importResult} onRowUpdate={updateImportRow} onBack={() => { setImportPreviewOpen(false); setImportOpen(true); }} onConfirm={executeImport} onDone={finishImport} />;
  }

  const renderCustomerAmount = (
    breakdown: Array<{ currency: string; amount: number }> | undefined,
    fallback: number,
  ) => {
    if (displayMode === 'ORIGINAL' && breakdown?.length) {
      return breakdown.map((item) => (
        <span key={item.currency} className="ml-2 inline-block">
          {formatExplicitAmount(Number(item.amount || 0), normalizeCurrency(item.currency, baseCurrency) as SupportedCurrency)}
        </span>
      ));
    }
    return formatConvertedAmount(fallback, baseCurrency);
  };

  const columns: ColumnDef<Customer>[] = [
    { 
      key: 'name', 
      header: 'Nombre del cliente',
      width: '220px',
      editable: canPerform('SALES_CLIENTS', 'edit'),
      headerExtra: <ColumnFilterMenu label="Nombre" options={[{ value: '__empty__', label: 'Sin nombre' }]} selected={colFilters.state.name?.values || []} onSelect={(values) => colFilters.setValues('name', values)} sort={colFilters.state.name?.sort || null} onSort={(sort) => colFilters.setSort('name', sort)} sortOptions={[{ value: 'asc', label: 'A → Z (alfabético)' }, { value: 'desc', label: 'Z → A (alfabético inverso)' }]} />,
      render: (val, row) => {
        const isCompany = String(row.type || '').toUpperCase() === 'COMPANY';
        const mainName = isCompany ? getCustomerDisplayName(row) : String(val || '').trim();
        const contactName = isCompany ? getCustomerDisplaySubtitle(row) : '';
        const showContact = contactName && contactName.toLocaleLowerCase('es-NI') !== mainName.toLocaleLowerCase('es-NI');
        return <span className="block min-w-0"><span className="block truncate text-[13px] font-medium text-foreground">{mainName || 'Sin nombre'}</span>{showContact && <span className="block truncate text-[11px] text-muted-foreground">{contactName}</span>}</span>;
      }
    },
    { 
      key: 'code', 
      header: 'ID / Código',
      width: '110px',
      copyValue: (row) => row.code || row.id?.slice(0, 8) || null,
      headerExtra: <ColumnFilterMenu label="Código" sort={colFilters.state.code?.sort || null} onSort={(sort) => colFilters.setSort('code', sort)} sortType="number" />,
      render: (val, row) => <span className="text-[13px] font-medium tabular-nums text-muted-foreground">{val || row.id.slice(0, 8)}</span>
    },
    { 
      key: 'type', 
      header: 'Tipo', 
      width: '110px',
      editable: canPerform('SALES_CLIENTS', 'edit'),
      type: 'select',
      headerExtra: <ColumnFilterMenu label="Tipo" options={typeOptions} selected={colFilters.state.type?.values || []} onSelect={(values) => colFilters.setValues('type', values)} sort={colFilters.state.type?.sort || null} onSort={(sort) => colFilters.setSort('type', sort)} />,
      options: [
        { label: 'Particular', value: 'INDIVIDUAL', color: 'bg-primary/10 text-primary' },
        { label: 'Empresa', value: 'COMPANY', color: 'bg-primary/10 text-primary' }
      ],
      render: (val) => (
        <Badge variant="outline" className={cn(
          "text-xs font-medium px-2 py-0.5 border-none shadow-none",
          'bg-primary/10 text-primary'
        )}>
          {(val || '').toUpperCase() === 'COMPANY' ? 'Empresa' : 'Particular'}
        </Badge>
      )
    },
    {
      key: 'taxId',
      header: 'Cédula',
      width: '130px',
      copyValue: (row) => row.taxId || null,
      editable: canPerform('SALES_CLIENTS', 'edit'),
      render: (val) => <span className="text-[13px] text-muted-foreground">{val || '—'}</span>,
    },
    {
      key: 'ruc',
      header: 'RUC',
      width: '130px',
      copyValue: (row) => row.ruc || null,
      editable: canPerform('SALES_CLIENTS', 'edit'),
      render: (val) => <span className="text-[13px] text-muted-foreground">{val || '—'}</span>,
    },
    {
      key: 'fiscalRegime',
      header: 'Régimen fiscal',
      width: '150px',
      editable: canPerform('SALES_CLIENTS', 'edit'),
      render: (val) => <span className="text-[13px] text-muted-foreground">{val || '—'}</span>,
    },
    {
      key: 'priceListId',
      header: 'Lista de precios',
      width: '165px',
      editable: canPerform('SALES_CLIENTS', 'edit'),
      type: 'select',
      options: [
        { label: 'Sin lista asignada', value: '' },
        ...priceLists
          .filter((list) => list.isActive !== false)
          .map((list) => ({ label: list.name, value: list.id })),
      ],
      render: (_val, row) => <span className="text-[13px] font-medium text-primary">{row.priceList?.name || 'Sin asignar'}</span>,
    },
    { key: 'email', header: 'Correo', width: '185px', editable: canPerform('SALES_CLIENTS', 'edit'), copyValue: (row) => row.email || null },
    { key: 'phone', header: 'Teléfono', width: '175px', editable: (row) => canPerform('SALES_CLIENTS', 'edit') && String(row.type || '').toUpperCase() !== 'COMPANY', copyValue: (row) => {
      const phone = String(row.type || '').toUpperCase() === 'COMPANY' ? row.primaryContact?.phone || row.phone : row.phone;
      return phone ? formatCustomerPhoneForDisplay(String(phone), row.countryCode || countryCodeFromLegacy(row.country) || 'NI') : null;
    }, render: (_value, row) => {
      const phone = String(row.type || '').toUpperCase() === 'COMPANY' ? row.primaryContact?.phone || row.phone : row.phone;
      return <span className="whitespace-nowrap text-[13px] text-muted-foreground">{phone ? formatCustomerPhoneForDisplay(String(phone), row.countryCode || countryCodeFromLegacy(row.country) || 'NI') : '—'}</span>;
    } },
    { key: 'department', header: 'Departamento', width: '150px', editable: canPerform('SALES_CLIENTS', 'edit') },
    {
      key: 'balance',
      header: 'Saldos del cliente',
      width: '200px',
      render: (_val, row) => {
        const debt = getCustomerDebtAmount(row);
        const favor = getCustomerFavorAmount(row);
        const balanceStatusLabel = row.customerBalanceStatus === 'MATURED'
          ? 'Pendiente vencido'
          : row.customerBalanceStatus === 'OVERDUE'
            ? 'Pendiente atrasado'
            : row.customerBalanceStatus === 'ACTIVE' ? 'Pendiente activo' : '';
        const balanceStatusClass = row.customerBalanceStatus === 'MATURED'
          ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          : row.customerBalanceStatus === 'OVERDUE'
            ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
        if (debt <= 0.005 && favor <= 0.005 && !balanceStatusLabel) {
          return <span className="customer-balance-summary block w-full text-center text-[11px] font-black uppercase tracking-widest text-muted-foreground">Saldo al día</span>;
        }
        return (
          <div className="customer-balance-summary flex min-w-[11rem] flex-col items-center space-y-1 text-center leading-tight">
            {debt > 0.005 && <span className="text-[12px] font-black tabular-nums text-rose-600 dark:text-rose-400">{renderCustomerAmount(row.balanceDueOriginalCurrencyBreakdown, debt)}</span>}
            {favor > 0.005 && <span className="flex flex-col items-center"><span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">A favor</span><span className="text-[12px] font-black tabular-nums text-emerald-600 dark:text-emerald-400">{renderCustomerAmount(row.balanceFavorOriginalCurrencyBreakdown, favor)}</span></span>}
            {balanceStatusLabel && <Badge variant="outline" className={`text-[10px] font-bold ${balanceStatusClass}`}>{balanceStatusLabel}</Badge>}
          </div>
        );
      },
    },
    {
      key: 'unsupportedBalance',
      header: 'Saldo por soportar',
      width: '190px',
      render: (_val, row) => {
        const info = (row as any).unsupportedBalance as { asOf: string; legacyBalance: number; erpBalance: number; unsupportedBalance: number } | null | undefined;
        if (!info) return <span className="block w-full text-center text-xs text-muted-foreground">—</span>;
        const diff = Number(info.unsupportedBalance || 0);
        const title = `Corte ${formatDateEs(info.asOf)} · Sistema anterior: ${formatCurrentAmount(info.legacyBalance)} · Soportado en el ERP: ${formatCurrentAmount(info.erpBalance)}`;
        if (Math.abs(diff) <= 1) return <span title={title} className="block w-full text-center text-[11px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">Cuadrado</span>;
        return (
          <div title={title} className="flex flex-col items-center leading-tight">
            <span className={`text-[12px] font-black tabular-nums ${diff > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>{formatCurrentAmount(diff)}</span>
            <span className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">{diff > 0 ? 'Falta soportar' : 'Sobra en ERP'}</span>
          </div>
        );
      },
    },
    { key: 'creditLimit', header: 'Límite de crédito', width: '160px', editable: canPerform('SALES_CLIENTS', 'edit'), type: 'number', render: (val, row) => <span className="text-xs font-bold tabular-nums">{formatCurrentAmount(Number(val || 0), normalizeCurrency(row.creditLimitCurrency, baseCurrency))}</span> },
    { key: 'creditDays', header: 'Plazo crédito', width: '110px', editable: canPerform('SALES_CLIENTS', 'edit'), type: 'number', render: (val) => <span className="cell-nowrap text-xs font-bold tabular-nums">{val == null ? 'Sin plazo' : Number(val) === 0 ? 'Mismo día' : `${val} días`}</span> },
    ...(customerLoansEnabled ? [{
      key: 'customerLoans',
      header: 'Préstamos vigentes',
      width: '185px',
      render: (_value: any, row: Customer) => {
        const loans = row.customerLoansSummary;
        if (!loans?.totalCount) return <span className="text-xs text-muted-foreground">Sin préstamos</span>;
        return <div className="min-w-0 space-y-1"><p className="text-[11px] font-bold text-foreground">{loans.activeCount} vigente{loans.activeCount === 1 ? '' : 's'}</p><p className="break-words text-xs font-black tabular-nums text-rose-600 dark:text-rose-400">{formatConvertedAmount(Number(loans.outstandingBalance || 0), normalizeCurrency(loans.currency, baseCurrency))}</p></div>;
      },
    } as ColumnDef<Customer>] : []),
    { key: 'createdAt', header: 'Fecha de ingreso', width: '165px', render: (value) => <span className="text-xs font-medium text-muted-foreground">{formatDateEs(value, true)}</span> },
    { 
      key: 'status', 
      header: 'Estado', 
      width: '110px',
      editable: canPerform('SALES_CLIENTS', 'deactivate'),
      type: 'select',
      options: [
        { label: 'Activo', value: 'ACTIVE', color: 'bg-primary/10 text-primary' },
        { label: 'Inactivo', value: 'INACTIVE', color: 'bg-primary/10 text-primary' }
      ],
      render: (val) => (
        <Badge variant="outline" className={cn(
          "text-[9px] font-black uppercase tracking-widest px-2 py-0.5 border-none shadow-none",
          'bg-primary/10 text-primary'
        )}>
          {(val || '').toUpperCase() === 'ACTIVE' ? 'Activo' : 'Inactivo'}
        </Badge>
      )
    }
  ];

  const customerColumnKeys = columns.map((column) => String(column.key));
  const priorityCustomerColumnKeys = ['balance', 'createdAt', 'creditLimit'];
  const customerDefaultColumnOrder = [
    ...priorityCustomerColumnKeys.filter((key) => customerColumnKeys.includes(key)),
    ...customerColumnKeys.filter((key) => ![...priorityCustomerColumnKeys, 'fiscalRegime'].includes(key)),
    ...customerColumnKeys.filter((key) => key === 'fiscalRegime'),
  ];

  const visibleColumns = columns.filter((column) => visibleColumnKeys.includes(String(column.key)));
  const totalDue = hasColumnValueFilters
    ? summaryFilteredData.reduce((acc, customer) => acc + getCustomerDebtAmount(customer), 0)
    : summaryGroupsForDebt.reduce((acc, group) => acc + Number(group.balanceDue || 0), 0);
  const totalDueBreakdown = summarizeAmountsByCurrency(
    hasColumnValueFilters
      ? summaryFilteredData.flatMap((customer) => customer.balanceDueOriginalCurrencyBreakdown || [])
      : summaryGroupsForDebt.flatMap((group) => group.balanceDueOriginalCurrencyBreakdown || []),
    (item) => Number(item.amount || 0),
    (item) => item.currency,
  );
  const dueBreakdown = totalDueBreakdown.length
    ? totalDueBreakdown
    : [{ currency: baseCurrency as SupportedCurrency, amount: totalDue, count: 0 }];
  const dueKpis = displayMode === 'ORIGINAL'
    ? dueBreakdown.map((item) => ({
      title: `Cartera pendiente (${item.currency})`,
      value: formatExplicitAmount(item.amount, normalizeCurrency(item.currency, baseCurrency) as SupportedCurrency),
    }))
    : [{ title: 'Cartera pendiente', value: formatConvertedAmount(totalDue, baseCurrency) }];
  const columnOptions = [
    { key: 'name', label: 'Nombre' },
    { key: 'code', label: 'Código' },
    { key: 'taxId', label: 'Cédula' },
    { key: 'ruc', label: 'RUC' },
    { key: 'type', label: 'Tipo' },
    { key: 'fiscalRegime', label: 'Régimen fiscal' },
    { key: 'priceListId', label: 'Lista de precios' },
    { key: 'email', label: 'Correo' },
    { key: 'phone', label: 'Teléfono' },
    { key: 'department', label: 'Departamento' },
    { key: 'balance', label: 'Saldos del cliente' },
    { key: 'unsupportedBalance', label: 'Saldo por soportar' },
    { key: 'creditLimit', label: 'Límite de crédito' },
    { key: 'creditDays', label: 'Plazo crédito' },
    ...(customerLoansEnabled ? [{ key: 'customerLoans', label: 'Préstamos vigentes' }] : []),
    { key: 'createdAt', label: 'Fecha de ingreso' },
    { key: 'status', label: 'Estado' },
  ];
  const confirmCustomerExport = async () => {
    const selected = [...customerExportColumnKeys];
    const previewSession = customerExportFormat === 'pdf'
      ? beginPdfBrowserPreview('Reporte de clientes')
      : null;
    if (customerExportFormat === 'pdf' && !previewSession) {
      toast.error('No se pudo abrir la previsualización. Habilita las ventanas emergentes para NovaHub.');
      return;
    }
    setCustomerExportDialogOpen(false);
    await exportCustomers(customerExportFormat, customerExportPaperFormat, selected, previewSession);
  };
  const renderHistoryColumnSelector = (field: CustomerHistoryColumn, label: string, required = false) => (
    <label className="min-w-0 space-y-1.5">
      <span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">{label}{required ? ' *' : ''}</span>
      <Select value={historyConfig[field] || '__none__'} onValueChange={(value) => updateHistoryConfig(field, value === '__none__' ? '' : value)} disabled={previewLoading || importing}>
        <SelectTrigger className="h-9 min-w-0 max-w-full rounded-lg text-xs"><SelectValue placeholder="Seleccionar columna" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">Sin seleccionar</SelectItem>
          {historySource?.headers.map((header, index) => <SelectItem key={`${index}-${header}`} value={String(index)}>{header || `Columna ${index + 1}`}</SelectItem>)}
        </SelectContent>
      </Select>
    </label>
  );
  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* KPIs Section */}
      <div className="flex min-w-0 items-center gap-2">
      <h2 className="nh-module-title text-foreground" data-tour="customers-title">Directorio de clientes</h2>
      <Button
      variant="ghost"
      size="icon"
      onClick={() => setShowTutorial(true)}
      className="size-8 shrink-0 text-muted-foreground"
      aria-label="Cómo gestionar clientes"
      title="Cómo gestionar clientes"
      >
      <CircleHelp className="size-4" />
      </Button>
      </div>
      <div className="space-y-2" data-tour="sales-list-kpis" aria-busy={Boolean(isKpiSummaryLoading)}>
        <KpiSummaryNotice loading={isKpiSummaryLoading} error={isKpiSummaryError} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <SalesKpiCard title="Total Clientes" value={summaryAvailable ? (hasColumnValueFilters ? summaryRowsWithoutQuickFilters.length : Number(summaryData?.total || 0)) : '—'} icon={Users} color="text-primary" bg="bg-primary/10" kind="filter" active={customerTypeFilter === 'ALL' && statusFilter === 'ALL'} onClick={() => { setCustomerTypeFilter('ALL'); setStatusFilter('ALL'); }} />
          <SalesKpiCard title="Particulares" value={summaryAvailable ? (hasColumnValueFilters ? summaryRowsWithoutTypeFilter.filter(c => (c.type || '').toUpperCase() === 'INDIVIDUAL').length : summaryGroupsWithoutStatusFilter.filter((group) => group.type === 'INDIVIDUAL').reduce((total, group) => total + group.count, 0)) : '—'} icon={Users} color="text-primary" bg="bg-primary/10" active={customerTypeFilter === 'INDIVIDUAL'} onClick={() => setCustomerTypeFilter(customerTypeFilter === 'INDIVIDUAL' ? 'ALL' : 'INDIVIDUAL')} />
          <SalesKpiCard title="Empresas" value={summaryAvailable ? (hasColumnValueFilters ? summaryRowsWithoutTypeFilter.filter(c => (c.type || '').toUpperCase() === 'COMPANY').length : summaryGroupsWithoutStatusFilter.filter((group) => group.type === 'COMPANY').reduce((total, group) => total + group.count, 0)) : '—'} icon={CheckCircle2} color="text-primary" bg="bg-primary/10" active={customerTypeFilter === 'COMPANY'} onClick={() => setCustomerTypeFilter(customerTypeFilter === 'COMPANY' ? 'ALL' : 'COMPANY')} />
          {(summaryAvailable ? dueKpis : [{ title: 'Cartera pendiente', value: '—' }]).map((kpi) => <SalesKpiCard key={kpi.title} title={kpi.title} value={kpi.value} icon={CreditCard} color="text-primary" bg="bg-primary/10" />)}
        </div>
      </div>

      {loadError && !loading && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          No se pudo cargar la lista de clientes: {loadError}
        </div>
      )}

      {/* Main Content */}
      <div className="flex flex-col gap-4">
        <Collapsible defaultOpen={false} className="min-w-0 space-y-3">
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-3 py-2" data-tour="sales-list-actions">
          <div className="customer-search-group grid min-w-0 w-full grid-cols-[minmax(0,1fr)] items-center gap-2 sm:w-auto sm:flex-none">
            <div className="relative min-w-0 w-full sm:w-80">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground/40" />
              <Input 
                placeholder="Buscar cliente..." 
                className="h-10 w-full rounded-xl border-border/50 bg-background/50 pl-9 text-xs font-bold tracking-widest"
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); onSearchChange?.(e.target.value); }}
              />
            </div>
          </div>
          <div className="customer-actions erp-list-toolbar flex min-w-0 flex-wrap items-center justify-start gap-2 lg:justify-end">
            <CustomerPendingReminderClientsButton
              canViewCredit={canViewCustomerCreditReminders}
              canViewLoans={customerLoansEnabled}
              onSelectCustomer={(customer) => openCustomerDetail(customer, 'recordatorios')}
            />
            <CollapsibleTrigger asChild>
              <Button
                type="button"
                variant={statusFilter !== 'ALL' || balanceFilter !== 'ALL' || dateFrom || dateTo || layoutMode !== 'table' ? 'secondary' : 'outline'}
                data-tour="customers-filters"
                aria-label="Mostrar filtros de clientes"
                className="group h-10 shrink-0 rounded-xl border-border/50 px-3 text-[10px] font-black uppercase tracking-widest"
              >
                <SlidersHorizontal className="mr-2 size-4" /> Filtros
              </Button>
            </CollapsibleTrigger>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  data-tour="customers-more-options"
                  aria-label="Más opciones"
                  title="Más opciones"
                  className="h-10 shrink-0 gap-1.5 rounded-xl border-border/50 px-3 text-[10px] font-black uppercase tracking-widest"
                >
                  <MoreHorizontal className="size-4" /> <span>Más</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-1rem)]">
                <DropdownMenuLabel className="px-3 text-[10px] uppercase tracking-widest text-muted-foreground">Opciones de clientes</DropdownMenuLabel>
                <DropdownMenuItem disabled={allStatementsBusy} onSelect={() => setStatementsFormatOpen(true)}>
                  <Download className="size-4" /> Estados de cuenta de todos
                </DropdownMenuItem>
                <DropdownMenuItem disabled={allReceivablesBusy} onSelect={() => void downloadAllReceivables()}>
                  <Download className="size-4" /> Cuentas por cobrar de todos (PDF 16:9)
                </DropdownMenuItem>
                <DropdownMenuItem disabled={agingBusy} onSelect={() => void downloadAgingAll()}>
                  <Download className="size-4" /> Antigüedad de saldos de todos (PDF)
                </DropdownMenuItem>
                {canPerform('SALES_CLIENTS', 'import') && <>
                  <DropdownMenuItem onSelect={() => { setBalanceImportCustomerIds([]); setBalanceImportOpen(true); }}>
                    <CreditCard className="size-4" /> Importar saldos
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => { setImportOpen(true); setImportResult(null); }}>
                    <Upload className="size-4" /> Importar clientes
                  </DropdownMenuItem>
                </>}
                {canPerform('SALES_CLIENTS', 'export') && <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <Download className="size-4 text-primary" /> Exportar
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent sideOffset={6} className="max-h-[min(80vh,34rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto">
                      <DropdownMenuLabel className="px-3 text-[10px] uppercase tracking-widest text-muted-foreground">PDF · Papel</DropdownMenuLabel>
                      {PDF_DOWNLOAD_OPTIONS.filter((option) => option.group === 'standard').map((option) => (
                        <DropdownMenuItem key={option.value} disabled={exportingCustomers || loading} onSelect={() => requestCustomerExport('pdf', option.value)}>
                          <FileText className="size-4" /> {option.name} <span className="ml-auto text-[10px] text-muted-foreground">{option.dimensions}</span>
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel className="px-3 text-[10px] uppercase tracking-widest text-muted-foreground">PDF · Rollo / voucher</DropdownMenuLabel>
                      {PDF_DOWNLOAD_OPTIONS.filter((option) => option.group === 'roll').map((option) => (
                        <DropdownMenuItem key={option.value} disabled={exportingCustomers || loading} onSelect={() => requestCustomerExport('pdf', option.value)}>
                          <ReceiptText className="size-4" /> {option.name} <span className="ml-auto text-[10px] text-muted-foreground">{option.dimensions}</span>
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={exportingCustomers || loading} onSelect={() => requestCustomerExport('xlsx')}>
                        <FileSpreadsheet className="size-4 text-primary" /> Excel (.xlsx)
                      </DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>}
                {(canPerform('SALES_CLIENTS', 'import') || canPerform('SALES_CLIENTS', 'export')) && <DropdownMenuSeparator />}
                <DropdownMenuItem onSelect={() => setColumnConfigOpen(true)}>
                  <Settings2 className="size-4" /> Configurar columnas <span className="ml-auto text-[10px] text-muted-foreground">{visibleColumns.length}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {canPerform('SALES_CLIENTS', 'create') && (
              <Button 
                onClick={() => { setNewCustomer(emptyCustomerDraft(displayCurrency, defaultCountryCode, countryNameForForm(defaultCountryCode, countries))); setCreateOpen(true); }}
                data-toolbar-role="primary"
                data-tour="customers-new"
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 border border-primary/20"
              >
                <UserPlus className="size-4" /> Nuevo cliente
              </Button>
            )}
          </div>
        </div>

        <CollapsibleContent className="min-w-0 rounded-xl border border-border/50 bg-card/40 p-3 sm:p-4">
          <div className={cn(
            'grid w-full min-w-0 grid-cols-1 items-start gap-x-4 gap-y-3 md:grid-cols-2',
            onDateRangeChange ? 'xl:max-w-[1000px] xl:grid-cols-[160px_minmax(380px,440px)_180px_140px]' : 'sm:max-w-[420px]',
          )}>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</span>
              <Select value={statusFilter} onValueChange={(nextValue) => setStatusFilter(nextValue as 'ALL' | 'ACTIVE' | 'INACTIVE')}>
                <SelectTrigger aria-label="Filtrar clientes por estado" className="erp-filter-select h-10 w-full min-w-0 rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value="ACTIVE">Activos</SelectItem>
                  <SelectItem value="INACTIVE">Inactivos</SelectItem>
                  <SelectItem value="ALL">Todos</SelectItem>
                </SelectContent>
              </Select>
            </label>
            {onDateRangeChange && (
              <div role="group" aria-label="Filtrar por fecha de ingreso" className="min-w-0">
                <div className="grid min-w-0 grid-cols-1 gap-x-1.5 gap-y-1 xl:grid-cols-[max-content_minmax(100px,1fr)_minmax(100px,1fr)_auto] xl:items-end">
                  <span title={dateFrom || dateTo ? 'Rango de fechas aplicado' : undefined} className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground xl:self-start">Fecha de ingreso</span>
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-muted-foreground">Desde</span>
                    <DateField value={dateFrom} onChange={(value) => onDateRangeChange?.(value, dateTo)} maxDate={dateTo || undefined} ariaLabel="Fecha de ingreso desde" title="Fecha desde" placeholder="Fecha desde" className="h-10 w-full min-w-0 px-2 sm:px-3" />
                  </label>
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[9px] font-black uppercase tracking-widest text-muted-foreground">Hasta</span>
                    <DateField value={dateTo} onChange={(value) => onDateRangeChange?.(dateFrom, value)} minDate={dateFrom || undefined} ariaLabel="Fecha de ingreso hasta" title="Fecha hasta" placeholder="Fecha hasta" className="h-10 w-full min-w-0 px-2 sm:px-3" />
                  </label>
                  <Button type="button" variant="ghost" size="icon" aria-label="Limpiar fechas de ingreso" title="Limpiar fechas" disabled={!dateFrom && !dateTo} onClick={() => onDateRangeChange?.('', '')} className="mb-0.5 size-8 shrink-0 rounded-lg text-muted-foreground hover:text-foreground">
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            )}
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Saldo</span>
              <Select value={balanceFilter} onValueChange={(nextValue) => setBalanceFilter(nextValue as 'ALL' | 'PENDING')}>
                <SelectTrigger aria-label="Filtrar clientes por saldo pendiente" className="erp-filter-select h-10 w-full min-w-0 rounded-xl border border-border/50 bg-background/50 px-3 text-xs font-bold uppercase tracking-widest outline-none focus:border-primary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value="ALL">Todos</SelectItem>
                  <SelectItem value="PENDING">Con saldo pendiente</SelectItem>
                </SelectContent>
              </Select>
            </label>
            <div className="min-w-0 space-y-1.5">
              <span className="block text-[10px] font-black uppercase tracking-widest text-muted-foreground">Vista</span>
              <ViewLayoutSelect preferenceKey="sales.customers" value={layoutMode} onChange={(value) => setLayoutMode(value === 'kanban' ? 'table' : value)} ariaLabel="Elegir distribución de clientes" dataTour="customers-layout" className="w-full" />
            </div>
          </div>
        </CollapsibleContent>
        </Collapsible>

        <Card className="min-w-0 overflow-hidden rounded-2xl border-border/50 bg-card/40 shadow-sm" data-tour="customers-table">
          <CardContent className="min-w-0 p-1.5 sm:p-3">
            <EditableDataTable preferenceKey="sales.customers" defaultColumnOrder={customerDefaultColumnOrder} showColumnVisibility={false}
              data={filteredData}
              columns={visibleColumns}
              preserveSelectionAcrossPages
              selectionScopeKey={JSON.stringify({ search: searchTerm.trim(), statusFilter, customerTypeFilter, balanceFilter, dateFrom, dateTo, columnFilters: colFilters.state })}
              onRowUpdate={handleUpdate}
              onRowClick={(row) => openCustomerDetail(row)}
              showRowEditAction={false}
              showSelection={canPerform('SALES_CLIENTS', 'deactivate') || canPerform('SALES_CLIENTS', 'export')}
              isLoading={loading}
              pagination={pagination}
              showClearSelection={false}
              actionsWidth="w-32"
              fitContent
              layoutMode={layoutMode}
              showHorizontalControls
              verticalScroll
              actions={(row) => (
                <div className="flex items-center gap-1">
                   <SalesActionTooltip label="Abrir ficha del cliente"><Button type="button" variant="ghost" size="icon" aria-label={`Ver detalle del cliente ${row.name || row.code || ''}`} className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary transition-colors" onClick={() => openCustomerDetail(row)}><Eye className="size-4" /></Button></SalesActionTooltip>
                   <SalesActionTooltip label="Descargar cuentas por cobrar (PDF)"><Button type="button" variant="ghost" size="icon" aria-label={`Descargar cuentas por cobrar de ${row.name || row.code || ''}`} className="size-8 rounded-lg hover:bg-primary/10 hover:text-primary transition-colors" disabled={statementBusyId === String(row.id)} onClick={() => void downloadCustomerReceivables([String(row.id)])}>{statementBusyId === String(row.id) ? <Loader2 className="size-4 animate-spin" /> : <FileText className="size-4" />}</Button></SalesActionTooltip>
                </div>
              )}
              bulkActions={(selectedIds) => <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10"
                  disabled={statementBusyId !== null}
                  onClick={() => void downloadCustomerReceivables(selectedIds.map(String))}
                >
                  {statementBusyId === 'bulk' ? <Loader2 className="mr-2 size-3 animate-spin" /> : <FileText className="mr-2 size-3" />} Cuentas por cobrar (PDF)
                </Button>
                {canPerform('SALES_CLIENTS', 'export') && <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10"
                  onClick={() => { setBalanceImportCustomerIds(selectedIds.map(String)); setBalanceImportOpen(true); }}
                >
                  <Download className="mr-2 size-3" /> Preparar Excel de saldos
                </Button>}
                {canPerform('SALES_CLIENTS', 'deactivate') && <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-[10px] font-black uppercase tracking-wider text-primary hover:bg-primary/10"
                  onClick={() => setPendingBulkDeactivateIds(selectedIds)}
                >
                  <Ban className="mr-2 size-3" /> Desactivar clientes
                </Button>}
              </>}
            />
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={pendingMissingRucConfirmation !== null}
        onOpenChange={(open) => { if (!open && !savingEdit) setPendingMissingRucConfirmation(null); }}
        title="Guardar límite sin RUC"
        description="Este cliente no tiene RUC. Si confirmas, se guardará el cambio del límite de crédito sin ese dato. Podrás agregar el RUC después."
        confirmLabel="Guardar sin RUC"
        cancelLabel="Volver a editar"
        variant="warning"
        loading={savingEdit}
        onConfirm={confirmSaveWithoutRuc}
      />

      <ConfirmDialog
        open={pendingForceSalesDelete !== null}
        onOpenChange={(open) => { if (!open && !forceSalesDeleteLoading) setPendingForceSalesDelete(null); }}
        title="¿Eliminar cliente vinculado?"
        description={pendingForceSalesDelete
          ? `“${pendingForceSalesDelete.customerName}” está vinculado al punto “${pendingForceSalesDelete.prospect.name}”${pendingForceSalesDelete.prospect.address ? ` (${pendingForceSalesDelete.prospect.address})` : ''}. Si confirmas, se eliminará el cliente y el punto comercial y su historial se conservarán sin vínculo.`
          : ''}
        confirmLabel="Eliminar y desvincular"
        cancelLabel="Cancelar"
        variant="destructive"
        loading={forceSalesDeleteLoading}
        onConfirm={async () => {
          if (!pendingForceSalesDelete) return;
          setForceSalesDeleteLoading(true);
          try {
            const confirmUnlinkForceSalesPoint = true;
            await customersService.delete(pendingForceSalesDelete.customerId, confirmUnlinkForceSalesPoint);
            toast.success('Cliente eliminado y punto comercial desvinculado');
            if (String(selectedCustomerDetail?.id) === pendingForceSalesDelete.customerId) setSelectedCustomerDetail(null);
            await onRefresh();
            setPendingForceSalesDelete(null);
          } catch (error: any) {
            toast.error(error?.message || 'No se pudo eliminar el cliente vinculado');
          } finally {
            setForceSalesDeleteLoading(false);
          }
        }}
      />

      <ConfirmDialog
        open={pendingStatusChange !== null}
        onOpenChange={(open) => { if (!open && !statusChanging) setPendingStatusChange(null); }}
        title={pendingStatusChange && String(pendingStatusChange.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? '¿Activar cliente?' : '¿Inactivar cliente?'}
        description={pendingStatusChange && String(pendingStatusChange.status || 'ACTIVE').toUpperCase() === 'INACTIVE'
          ? `El cliente ${pendingStatusChange.name || ''} volverá a estar disponible en las operaciones.`
          : `El cliente ${pendingStatusChange?.name || ''} quedará inactivo y no estará disponible para nuevas operaciones.`}
        confirmLabel={pendingStatusChange && String(pendingStatusChange.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'Activar cliente' : 'Inactivar cliente'}
        variant={pendingStatusChange && String(pendingStatusChange.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'default' : 'destructive'}
        loading={statusChanging}
        onConfirm={async () => {
          if (!pendingStatusChange) return;
          const nextStatus = String(pendingStatusChange.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'ACTIVE' : 'INACTIVE';
          try {
            setStatusChanging(true);
            await customersService.setStatus(String(pendingStatusChange.id), nextStatus);
            toast.success('Estado del cliente actualizado');
            await onRefresh();
            setPendingStatusChange(null);
          } finally {
            setStatusChanging(false);
          }
        }}
      />

      <ConfirmDialog
        open={pendingBulkDeactivateIds.length > 0}
        onOpenChange={(open) => { if (!open && !statusChanging) setPendingBulkDeactivateIds([]); }}
        title="¿Desactivar clientes seleccionados?"
        description={`Se desactivarán ${pendingBulkDeactivateIds.length} clientes y no estarán disponibles para nuevas operaciones.`}
        confirmLabel="Desactivar clientes"
        variant="destructive"
        loading={statusChanging}
        onConfirm={async () => {
          if (pendingBulkDeactivateIds.length === 0) return;
          try {
            setStatusChanging(true);
            await Promise.all(pendingBulkDeactivateIds.map((id) => handleUpdate(id, { status: 'INACTIVE' } as Partial<Customer>)));
            setPendingBulkDeactivateIds([]);
          } finally {
            setStatusChanging(false);
          }
        }}
      />

      <CustomerDetailDrawer
        customerId={selectedCustomerDetail?.id ?? null}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedCustomerDetail(null);
            setSelectedCustomerDetailTab('general');
          }
        }}
        customerSnapshot={selectedCustomerDetail}
        initialTab={selectedCustomerDetailTab}
        canViewCreditReminders={canViewCustomerCreditReminders}
        canViewLoanReminders={customerLoansEnabled}
        canExport={canPerform('SALES_CLIENTS', 'export')}
        extraActions={selectedCustomerDetail ? <>
          {canPerform('SALES_CLIENTS', 'edit') && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setSelectedCustomerDetail(null); openEditCustomer(selectedCustomerDetail); }}><Pencil className="mr-1.5 size-3.5" />Editar</Button>}
          {canPerform('SALES_CLIENTS', 'deactivate') && <Button type="button" variant="outline" className="h-8 rounded-xl text-xs" onClick={() => { setSelectedCustomerDetail(null); setPendingStatusChange(selectedCustomerDetail); }}><Ban className="mr-1.5 size-3.5" />{String(selectedCustomerDetail.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'Activar' : 'Inactivar'}</Button>}
        </> : undefined}
      />

      <CustomerBalanceImportDialog
        key={`${balanceImportOpen}:${balanceImportCustomerIds.join('|')}`}
        open={balanceImportOpen}
        onOpenChange={setBalanceImportOpen}
        customerIds={balanceImportCustomerIds}
        canPrepare={canPerform('SALES_CLIENTS', 'export')}
        canImport={canPerform('SALES_CLIENTS', 'import')}
        onCompleted={() => { void onRefresh(); }}
      />

      <Dialog open={columnConfigOpen} onOpenChange={setColumnConfigOpen}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-2xl rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Settings2 className="size-5 text-primary" /> Configurar columnas</DialogTitle>
            <DialogDescription>Elige qué información quieres ver. La tabla se ajustará automáticamente al espacio disponible y actualizará la vista al instante.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {columnOptions.map((option) => {
              const active = visibleColumnKeys.includes(option.key);
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => setVisibleColumnKeys((current) => active ? (current.length > 1 ? current.filter((key) => key !== option.key) : current) : [...current, option.key])}
                  className={cn('flex min-h-11 items-center justify-between rounded-xl border px-3 text-left text-xs font-bold transition-colors', active ? 'border-primary bg-primary/10 text-foreground' : 'border-border/60 bg-muted/10 text-muted-foreground hover:border-primary/50')}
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

      <Dialog open={statementsFormatOpen} onOpenChange={setStatementsFormatOpen}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Download className="size-5 text-primary" /> Estados de cuenta de todos</DialogTitle>
            <DialogDescription>Elige el formato del archivo con los estados de cuenta de todos los clientes.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Button type="button" variant="outline" disabled={allStatementsBusy} className="h-auto min-h-20 flex-col gap-2 rounded-2xl py-4" onClick={() => { setStatementsFormatOpen(false); void downloadAllStatements('pdf'); }}>
              <FileText className="size-6 text-primary" /> <span className="text-sm font-bold">PDF</span>
            </Button>
            <Button type="button" variant="outline" disabled={allStatementsBusy} className="h-auto min-h-20 flex-col gap-2 rounded-2xl py-4" onClick={() => { setStatementsFormatOpen(false); void downloadAllStatements('xlsx'); }}>
              <FileSpreadsheet className="size-6 text-primary" /> <span className="text-sm font-bold">Excel (.xlsx)</span>
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setStatementsFormatOpen(false)}>Cancelar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={customerExportDialogOpen} onOpenChange={(open) => { if (!exportingCustomers) setCustomerExportDialogOpen(open); }}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-3xl rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Download className="size-5 text-primary" /> Columnas para exportar</DialogTitle>
            <DialogDescription>Elige las columnas que incluirá este archivo. La selección inicial sigue las columnas visibles de la tabla.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[55vh] grid-cols-1 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {columnOptions.map((option) => {
              const active = customerExportColumnKeys.includes(option.key);
              return <button
                key={option.key}
                type="button"
                aria-pressed={active}
                onClick={() => setCustomerExportColumnKeys((current) => active ? current.filter((key) => key !== option.key) : [...current, option.key])}
                className={cn('flex min-h-11 items-center justify-between rounded-xl border px-3 text-left text-xs font-bold transition-colors', active ? 'border-primary bg-primary/10 text-foreground' : 'border-border/60 bg-muted/10 text-muted-foreground hover:border-primary/50')}
              >
                <span>{option.label}</span>{active && <Check className="size-4 text-primary" />}
              </button>;
            })}
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={exportingCustomers} onClick={() => setCustomerExportColumnKeys([...visibleColumnKeys])}>Usar columnas visibles</Button>
            <Button type="button" variant="outline" disabled={exportingCustomers} onClick={() => setCustomerExportColumnKeys(columnOptions.map((option) => option.key))}>Seleccionar todas</Button>
            <Button type="button" variant="outline" disabled={exportingCustomers} onClick={() => setCustomerExportDialogOpen(false)}>Cancelar</Button>
            <Button type="button" disabled={exportingCustomers || customerExportColumnKeys.length === 0} onClick={() => void confirmCustomerExport()}>
              {exportingCustomers ? 'Preparando…' : `Exportar ${customerExportFormat === 'pdf' ? 'PDF' : 'Excel'}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={(open) => { if (!open && !creating) setCreateOpen(false); }}>
        <DialogContent className="!flex !max-h-[92vh] w-[calc(100vw-1rem)] !max-w-[min(94vw,1400px)] !flex-col overflow-hidden rounded-3xl p-0">
          <DialogHeader className="border-b border-border/40 px-5 py-5 sm:px-7" data-tour="sales-form-title">
            <DialogTitle className="nh-module-title">Nuevo cliente</DialogTitle>
          <DialogDescription>Completa los datos del cliente y usa “Agregar a la lista” para preparar varios registros antes de guardarlos juntos.</DialogDescription>
            <SalesViewTutorial view="customers" context="form" />
          </DialogHeader>
          <div className="min-h-0 min-w-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-7" data-tour="sales-form-data">
            <div className="min-w-0 space-y-6">
              <section className="space-y-3">
                <div><h3 className="text-sm font-black uppercase tracking-widest">Identificación</h3><p className="text-xs text-muted-foreground">El número de cliente se genera automáticamente.</p></div>
                {newCustomer.type === 'company' ? (
                  <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-12">
                    <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-8"><label htmlFor="new-customer-company-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre de la empresa</label><Input id="new-customer-company-name" value={newCustomer.companyName} onChange={(e) => setNewCustomer({ ...newCustomer, companyName: e.target.value })} placeholder="Ej.: NovaHub" className="h-11 rounded-xl" /></div>
                    <div className="min-w-0 space-y-1.5 xl:col-span-4"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo *</label><Select value={newCustomer.type} onValueChange={(value) => setNewCustomer({ ...newCustomer, type: value as CustomerDraft['type'] })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">Particular</SelectItem><SelectItem value="company">Empresa</SelectItem></SelectContent></Select></div>
                    <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-6"><label htmlFor="new-customer-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre del encargado o contacto *</label><Input id="new-customer-name" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} placeholder="Nombre y apellidos de la persona encargada" className="h-11 rounded-xl" autoFocus /></div>
                    <div className="min-w-0 sm:col-span-1 xl:col-span-3"><CustomerIdentifierInput id="new-customer-tax-id" value={newCustomer.taxId} onChange={(value) => setNewCustomer({ ...newCustomer, taxId: value })} countryCode={newCustomer.countryCode} kind="taxId" className="h-11 rounded-xl" /></div>
                    <div className="min-w-0 sm:col-span-1 xl:col-span-3"><CustomerIdentifierInput id="new-customer-ruc" value={newCustomer.ruc} onChange={(value) => setNewCustomer({ ...newCustomer, ruc: value })} countryCode={newCustomer.countryCode} kind="ruc" required={false} className="h-11 rounded-xl" /></div>
                  </div>
                ) : (
                  <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2"><label htmlFor="new-customer-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre completo *</label><Input id="new-customer-name" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} placeholder="Nombre y apellidos del cliente" className="h-11 rounded-xl" autoFocus /></div>
                    <div className="min-w-0 space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo *</label><Select value={newCustomer.type} onValueChange={(value) => setNewCustomer({ ...newCustomer, type: value as CustomerDraft['type'] })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">Particular</SelectItem><SelectItem value="company">Empresa</SelectItem></SelectContent></Select></div>
                    <div className="min-w-0 sm:col-span-1"><CustomerIdentifierInput id="new-customer-tax-id" value={newCustomer.taxId} onChange={(value) => setNewCustomer({ ...newCustomer, taxId: value })} countryCode={newCustomer.countryCode} kind="taxId" className="h-11 rounded-xl" /></div>
                    <div className="min-w-0 sm:col-span-1"><CustomerIdentifierInput id="new-customer-ruc" value={newCustomer.ruc} onChange={(value) => setNewCustomer({ ...newCustomer, ruc: value })} countryCode={newCustomer.countryCode} kind="ruc" required={false} className="h-11 rounded-xl" /></div>
                  </div>
                )}
              </section>
              <section className="space-y-3 border-t border-border/40 pt-5" data-tour="sales-form-summary">
                <div><h3 className="text-sm font-black uppercase tracking-widest">Contacto y ubicación</h3><p className="text-xs text-muted-foreground">Completa la información esencial del cliente.</p></div>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Fecha de ingreso</label><Input type="date" max={new Date().toISOString().slice(0, 10)} value={newCustomer.createdAt || ''} onChange={(e) => setNewCustomer({ ...newCustomer, createdAt: e.target.value })} aria-label="Fecha de ingreso del cliente" title="Déjala vacía para usar hoy; elige una fecha anterior para registrar un cliente antiguo" className="h-11 rounded-xl" /></div>
                  <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Correo</label><Input type="email" value={newCustomer.email} onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })} placeholder="correo@ejemplo.com" className="h-11 rounded-xl" /></div>
                  <CustomerPhoneInput id="new-customer-phone" label={newCustomer.type === 'company' ? 'Teléfono de la empresa' : 'Teléfono'} value={newCustomer.phone} onChange={(value) => setNewCustomer({ ...newCustomer, phone: value })} countryCode={newCustomer.countryCode} />
                  <div className="space-y-1.5 xl:col-span-1"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Dirección</label><Input value={newCustomer.address} onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })} placeholder="Calle, número y referencias" className="h-11 rounded-xl" /></div>
                  <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Ciudad</label><Input value={newCustomer.city} onChange={(e) => setNewCustomer({ ...newCustomer, city: e.target.value })} placeholder="Ciudad" className="h-11 rounded-xl" /></div>
                  <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Departamento</label><Input value={newCustomer.department} onChange={(e) => setNewCustomer({ ...newCustomer, department: e.target.value })} placeholder="Departamento" className="h-11 rounded-xl" /></div>
                  <CustomerCountrySelect id="new-customer-country" value={newCustomer.countryCode} countries={countries} onChange={(value) => setNewCustomer({ ...newCustomer, countryCode: value, country: countryNameForForm(value, countries) })} />
                  <div className="space-y-1.5 xl:col-span-3"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Notas</label><textarea value={newCustomer.notes} onChange={(e) => setNewCustomer({ ...newCustomer, notes: e.target.value })} placeholder="Observaciones opcionales" className="min-h-20 w-full resize-y rounded-xl border border-foreground/20 bg-background px-3 py-2 text-sm outline-none focus:border-primary" /></div>
                </div>
                <CustomerContactsEditor contacts={newCustomer.contacts} onChange={(contacts) => setNewCustomer((current) => ({ ...current, contacts }))} customerType={newCustomer.type} countryCode={newCustomer.countryCode} idPrefix="new-customer-contact" />
              </section>
              <section className="space-y-3 border-t border-border/40 pt-5">
                <div><h3 className="text-sm font-black uppercase tracking-widest">Condiciones comerciales</h3><p className="text-xs text-muted-foreground">Estos cambios quedan registrados en el historial del cliente.</p></div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-1.5 sm:col-span-1"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Régimen fiscal</label><Select value={newCustomer.fiscalRegime} onValueChange={(v) => setNewCustomer({ ...newCustomer, fiscalRegime: v })}><SelectTrigger className="h-11 rounded-xl text-sm"><SelectValue placeholder="Seleccionar régimen" /></SelectTrigger><SelectContent>{FISCAL_REGIMES.map((r) => <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>)}</SelectContent></Select></div>
                  <div className="min-w-0 space-y-1.5 sm:col-span-1"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Límite de crédito</label><div className="grid min-w-0 grid-cols-[minmax(0,1fr)_9rem] gap-2"><Input type="number" min="0" value={newCustomer.creditLimit} onChange={(e) => setNewCustomer({ ...newCustomer, creditLimit: e.target.value })} placeholder="0.00" className="h-11 min-w-0 rounded-xl" currencyPrecision /><Select value={newCustomer.creditLimitCurrency} onValueChange={(value) => setNewCustomer((current) => changeCreditLimitCurrency(current, value as SupportedCurrency))}><SelectTrigger aria-label="Moneda del límite de crédito" className="h-11 w-full min-w-0 rounded-xl whitespace-nowrap"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NIO">NIO · C$</SelectItem><SelectItem value="USD">USD · $</SelectItem></SelectContent></Select></div><p className="text-[10px] text-muted-foreground">Cambiar moneda convierte el límite con la tasa vigente.</p></div>
                  <div className="space-y-1.5 sm:col-span-1"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Plazo de crédito (días)</label><Input type="number" min="0" value={newCustomer.creditDays} onChange={(e) => setNewCustomer({ ...newCustomer, creditDays: e.target.value })} placeholder="0 = vence el mismo día" className="h-11 rounded-xl" /></div>
                  {freightEnabled && <div className="flex items-end"><label className="flex h-11 items-center gap-2 text-sm font-semibold"><Checkbox checked={newCustomer.carriesFreight === true} onCheckedChange={(checked) => setNewCustomer({ ...newCustomer, carriesFreight: checked === true })} /> Lleva flete</label></div>}
                  <div className="space-y-1.5 sm:col-span-1"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Lista de precios</label><Select value={newCustomer.priceListId || '__no_price_list__'} onValueChange={(value) => setNewCustomer({ ...newCustomer, priceListId: value === '__no_price_list__' ? '' : value })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__no_price_list__">Sin lista asignada</SelectItem><SelectItem value={NEW_PRICE_LIST}>+ Crear lista nueva con el nombre del cliente</SelectItem>{priceLists.map((list) => <SelectItem key={list.id} value={list.id}>{list.name}</SelectItem>)}</SelectContent></Select></div>
                </div>
              </section>
            </div>
            {pendingCustomers.length > 0 && (
              <aside className="min-w-0 rounded-2xl border border-border/50 bg-muted/10 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-widest">Clientes en lista de ingreso múltiple</h3>
                    <p className="mt-1 text-xs text-muted-foreground">Registros preparados para guardarse juntos.</p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">{pendingCustomers.length}</Badge>
                </div>
                <div className="mt-4 max-h-[42vh] space-y-2 overflow-y-auto pr-1">
                  {pendingCustomers.map((customer, index) => <div key={customer.id} className="flex items-start justify-between gap-3 rounded-xl border border-border/50 bg-background/50 p-3"><div className="min-w-0"><p className="truncate text-sm font-bold">{index + 1}. {customer.name}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{customer.taxId || customer.ruc || 'Sin identificación'} · {priceLists.find((list) => list.id === customer.priceListId)?.name || 'Sin lista asignada'} · Límite {customer.creditLimitCurrency}</p></div><Button variant="ghost" size="icon" title="Quitar de la lista" className="size-8 shrink-0 rounded-lg text-muted-foreground hover:text-destructive" onClick={() => setPendingCustomers((current) => current.filter((item) => item.id !== customer.id))}><CircleX className="size-4" /></Button></div>)}
                </div>
              </aside>
            )}
          </div>
          <DialogFooter className="flex-col gap-2 border-t border-border/40 px-5 py-4 sm:flex-row sm:flex-wrap sm:justify-between sm:px-7" data-tour="sales-form-actions">
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating} className="w-full rounded-xl sm:w-auto">Cerrar</Button>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button variant="outline" onClick={handleAddPendingCustomer} disabled={creating || !newCustomer.name.trim() || isCustomerRucInvalid(newCustomer)} className="w-full rounded-xl sm:w-auto">Agregar a la lista</Button>
              <Button variant="outline" onClick={handleCreateClient} disabled={creating || !newCustomer.name.trim() || isCustomerRucInvalid(newCustomer)} className="w-full rounded-xl sm:w-auto">{creating ? 'Guardando...' : 'Guardar'}</Button>
              {pendingCustomers.length > 0 && <Button onClick={handleSavePendingCustomers} disabled={creating} className="w-full rounded-xl font-bold sm:w-auto">{creating ? 'Guardando...' : `Guardar ${pendingCustomers.length} clientes`}</Button>}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editOpen} onOpenChange={(open) => { if (!open && !savingEdit) { setEditOpen(false); setEditingCustomer(null); } }}>
        <DialogContent className="!flex !max-h-[92vh] w-[calc(100vw-1rem)] !max-w-[min(94vw,1200px)] !flex-col overflow-hidden rounded-3xl p-0">
          <DialogHeader className="border-b border-border/40 px-5 py-5 sm:px-7">
            <DialogTitle className="nh-module-title">Editar cliente</DialogTitle>
            <DialogDescription>Actualiza la información del cliente. La cédula y el RUC deben ser únicos en el sistema.</DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-5 sm:p-7">
            <section className="space-y-3">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Identificación</h3><p className="text-xs text-muted-foreground">El código del cliente no se puede modificar.</p></div>
              {editCustomer.type === 'company' ? (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-12">
                  <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-6"><label htmlFor="edit-customer-company-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre de la empresa</label><Input id="edit-customer-company-name" value={editCustomer.companyName} onChange={(e) => setEditCustomer({ ...editCustomer, companyName: e.target.value })} placeholder="Ej.: NovaHub" className="h-11 rounded-xl" /></div>
                  <div className="min-w-0 space-y-1.5 xl:col-span-3"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo *</label><Select value={editCustomer.type} onValueChange={(value) => setEditCustomer({ ...editCustomer, type: value as CustomerDraft['type'] })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">Particular</SelectItem><SelectItem value="company">Empresa</SelectItem></SelectContent></Select></div>
                  <div className="min-w-0 space-y-1.5 xl:col-span-3"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</label><Select value={editCustomer.status} onValueChange={(value) => setEditCustomer({ ...editCustomer, status: value as CustomerDraft['status'] })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ACTIVE">Activo</SelectItem><SelectItem value="INACTIVE">Inactivo</SelectItem></SelectContent></Select></div>
                  <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-6"><label htmlFor="edit-customer-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre del encargado o contacto *</label><Input id="edit-customer-name" value={editCustomer.name} onChange={(e) => setEditCustomer({ ...editCustomer, name: e.target.value })} placeholder="Nombre y apellidos de la persona encargada" className="h-11 rounded-xl" autoFocus /></div>
                  <div className="min-w-0 sm:col-span-1 xl:col-span-3"><CustomerIdentifierInput id="edit-customer-tax-id" value={editCustomer.taxId} onChange={(value) => setEditCustomer({ ...editCustomer, taxId: value })} countryCode={editCustomer.countryCode} kind="taxId" className="h-11 rounded-xl" /></div>
                  <div className="min-w-0 sm:col-span-1 xl:col-span-3"><CustomerIdentifierInput id="edit-customer-ruc" value={editCustomer.ruc} onChange={(value) => setEditCustomer({ ...editCustomer, ruc: value })} countryCode={editCustomer.countryCode} kind="ruc" required={false} className="h-11 rounded-xl" /></div>
                </div>
              ) : (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <div className="min-w-0 space-y-1.5 sm:col-span-2 xl:col-span-2"><label htmlFor="edit-customer-name" className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Nombre completo *</label><Input id="edit-customer-name" value={editCustomer.name} onChange={(e) => setEditCustomer({ ...editCustomer, name: e.target.value })} placeholder="Nombre y apellidos del cliente" className="h-11 rounded-xl" autoFocus /></div>
                  <div className="min-w-0 space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Tipo *</label><Select value={editCustomer.type} onValueChange={(value) => setEditCustomer({ ...editCustomer, type: value as CustomerDraft['type'] })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">Particular</SelectItem><SelectItem value="company">Empresa</SelectItem></SelectContent></Select></div>
                  <div className="min-w-0 sm:col-span-1"><CustomerIdentifierInput id="edit-customer-tax-id" value={editCustomer.taxId} onChange={(value) => setEditCustomer({ ...editCustomer, taxId: value })} countryCode={editCustomer.countryCode} kind="taxId" className="h-11 rounded-xl" /></div>
                  <div className="min-w-0 sm:col-span-1"><CustomerIdentifierInput id="edit-customer-ruc" value={editCustomer.ruc} onChange={(value) => setEditCustomer({ ...editCustomer, ruc: value })} countryCode={editCustomer.countryCode} kind="ruc" required={false} className="h-11 rounded-xl" /></div>
                  <div className="min-w-0 space-y-1.5 sm:col-span-1"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Estado</label><Select value={editCustomer.status} onValueChange={(value) => setEditCustomer({ ...editCustomer, status: value as CustomerDraft['status'] })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ACTIVE">Activo</SelectItem><SelectItem value="INACTIVE">Inactivo</SelectItem></SelectContent></Select></div>
                </div>
              )}
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Contacto y ubicación</h3><p className="text-xs text-muted-foreground">Mantén actualizados los datos de contacto del cliente.</p></div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Correo</label><Input type="email" value={editCustomer.email} onChange={(e) => setEditCustomer({ ...editCustomer, email: e.target.value })} placeholder="correo@ejemplo.com" className="h-11 rounded-xl" /></div>
                <CustomerPhoneInput id="edit-customer-phone" label={editCustomer.type === 'company' ? 'Teléfono de la empresa' : 'Teléfono'} value={editCustomer.phone} onChange={(value) => setEditCustomer({ ...editCustomer, phone: value })} countryCode={editCustomer.countryCode} />
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Dirección</label><Input value={editCustomer.address} onChange={(e) => setEditCustomer({ ...editCustomer, address: e.target.value })} placeholder="Calle, número y referencias" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Ciudad</label><Input value={editCustomer.city} onChange={(e) => setEditCustomer({ ...editCustomer, city: e.target.value })} placeholder="Ciudad" className="h-11 rounded-xl" /></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Departamento</label><Input value={editCustomer.department} onChange={(e) => setEditCustomer({ ...editCustomer, department: e.target.value })} placeholder="Departamento" className="h-11 rounded-xl" /></div>
                <CustomerCountrySelect id="edit-customer-country" value={editCustomer.countryCode} countries={countries} onChange={(value) => setEditCustomer({ ...editCustomer, countryCode: value, country: countryNameForForm(value, countries) })} />
                <div className="space-y-1.5 sm:col-span-2 xl:col-span-3"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Notas</label><textarea value={editCustomer.notes} onChange={(e) => setEditCustomer({ ...editCustomer, notes: e.target.value })} placeholder="Observaciones opcionales" className="min-h-20 w-full resize-y rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary" /></div>
              </div>
              <CustomerContactsEditor contacts={editCustomer.contacts} onChange={(contacts) => setEditCustomer((current) => ({ ...current, contacts }))} customerType={editCustomer.type} countryCode={editCustomer.countryCode} idPrefix="edit-customer-contact" />
            </section>
            <section className="space-y-3 border-t border-border/40 pt-5">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Condiciones comerciales</h3><p className="text-xs text-muted-foreground">Estos cambios quedan registrados en el historial del cliente.</p></div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Régimen fiscal</label><Select value={editCustomer.fiscalRegime} onValueChange={(v) => setEditCustomer({ ...editCustomer, fiscalRegime: v })}><SelectTrigger className="h-11 rounded-xl text-sm"><SelectValue placeholder="Seleccionar régimen" /></SelectTrigger><SelectContent>{FISCAL_REGIMES.map((r) => <SelectItem key={r} value={r} className="text-xs">{r}</SelectItem>)}</SelectContent></Select></div>
                <div className="min-w-0 space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Límite de crédito</label><div className="grid min-w-0 grid-cols-[minmax(0,1fr)_9rem] gap-2"><Input type="number" min="0" value={editCustomer.creditLimit} onChange={(e) => setEditCustomer({ ...editCustomer, creditLimit: e.target.value })} placeholder="0.00" className="h-11 min-w-0 rounded-xl" currencyPrecision /><Select value={editCustomer.creditLimitCurrency} onValueChange={(value) => setEditCustomer((current) => changeCreditLimitCurrency(current, value as SupportedCurrency))}><SelectTrigger aria-label="Moneda del límite de crédito" className="h-11 w-full min-w-0 rounded-xl whitespace-nowrap"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NIO">NIO · C$</SelectItem><SelectItem value="USD">USD · $</SelectItem></SelectContent></Select></div><p className="text-[10px] text-muted-foreground">Cambiar moneda convierte el límite con la tasa vigente.</p></div>
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Plazo de crédito (días)</label><Input type="number" min="0" value={editCustomer.creditDays} onChange={(e) => setEditCustomer({ ...editCustomer, creditDays: e.target.value })} placeholder="0 = vence el mismo día" className="h-11 rounded-xl" /></div>
                {freightEnabled && <div className="flex items-end"><label className="flex h-11 items-center gap-2 text-sm font-semibold"><Checkbox checked={editCustomer.carriesFreight === true} onCheckedChange={(checked) => setEditCustomer({ ...editCustomer, carriesFreight: checked === true })} /> Lleva flete</label></div>}
                <div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Lista de precios</label><Select value={editCustomer.priceListId || '__no_price_list__'} onValueChange={(value) => setEditCustomer({ ...editCustomer, priceListId: value === '__no_price_list__' ? '' : value })}><SelectTrigger className="h-11 w-full rounded-xl border-border bg-background px-3 text-sm"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__no_price_list__">Sin lista asignada</SelectItem>{priceLists.map((list) => <SelectItem key={list.id} value={list.id}>{list.name}</SelectItem>)}</SelectContent></Select>{editingCustomer && <div className="text-xs"><CustomerPriceListsSummary customerId={String(editingCustomer.id)} fallback={editingCustomer.priceList?.name} /></div>}</div>
              </div>
              {editingCustomer && <PartyAccountField kind="customers" id={String(editingCustomer.id)} disabled={!canPerform('SALES_CLIENTS', 'edit')} />}
            </section>
            <section className="space-y-4 border-t border-border/40 pt-5">
              <div><h3 className="text-sm font-black uppercase tracking-widest">Acceso del portal del cliente</h3><p className="text-xs leading-5 text-muted-foreground">El cliente entra desde el login principal y verá únicamente sus productos, inventario, ventas y facturas. Este acceso no abre Ventas, Caja ni Contabilidad.</p></div>
              {portalLoading ? <div className="h-20 animate-pulse rounded-2xl bg-muted/40" /> : <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] p-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Correo de acceso *</label><Input type="email" value={portalEmail} onChange={(event) => setPortalEmail(event.target.value)} placeholder="acceso@marca.com" className="h-11 rounded-xl bg-background" /><p className="text-[10px] leading-4 text-muted-foreground">Debe ser un correo que no esté registrado en ningún usuario de Nova Hub. Se valida globalmente, no contra otros clientes.</p></div><div className="space-y-1.5"><label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{portalAccess?.enabled ? 'Nueva contraseña' : 'Contraseña *'}</label><Input type="password" value={portalPassword} onChange={(event) => setPortalPassword(event.target.value)} placeholder={portalAccess?.enabled ? 'Dejar en blanco para conservarla' : 'Mínimo 8 caracteres'} className="h-11 rounded-xl bg-background" autoComplete="new-password" /></div></div><div className="mt-4 flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-xs font-semibold"><Checkbox checked={portalEnabled} onCheckedChange={(checked) => setPortalEnabled(checked === true)} /> Acceso activo</label><div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row"><p className="self-center text-[10px] leading-4 text-muted-foreground sm:max-w-[270px]">Mínimo 8 caracteres, una mayúscula, un número y un carácter especial.</p><Button type="button" onClick={handleSavePortalAccess} disabled={portalSaving || !portalEmail.trim()} className="w-full rounded-xl sm:w-auto">{portalSaving ? 'Guardando...' : portalAccess?.enabled ? 'Actualizar acceso' : 'Crear acceso'}</Button></div></div>{portalAccess?.user?.email && <p className="mt-3 text-[11px] text-muted-foreground">Usuario vinculado: <span className="font-bold text-foreground">{portalAccess.user.email}</span> · {portalAccess.user.isActive ? 'Activo' : 'Inactivo'}</p>}</div>}
            </section>
          </div>
          <DialogFooter className="flex-wrap gap-2 border-t border-border/40 px-5 py-4 sm:px-7">
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={savingEdit} className="w-full rounded-xl sm:w-auto">Cancelar</Button>
            <Button onClick={handleSaveEdit} disabled={savingEdit || isCustomerRucInvalid(editCustomer)} className="w-full rounded-xl font-bold sm:w-auto">{savingEdit ? 'Guardando...' : 'Guardar cambios'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={(open) => { if (!open && !importing) clearCustomerImportFile(); setImportOpen(open); }}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-[min(92vw,720px)] overflow-y-auto rounded-3xl p-5 sm:p-6">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><Upload className="size-4" /> Importar clientes</DialogTitle><DialogDescription>{isHistoryOnlyImport ? 'Vincula resúmenes acumulados a clientes existentes mediante identificación normalizada.' : isHistoricalImport ? 'Carga en un solo Excel los clientes, sus listas de precios y sus resúmenes históricos opcionales.' : 'Carga una plantilla Excel. Luego abre la previsualización completa para corregir los datos antes de crear los clientes.'}</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <label className="block max-w-full space-y-1.5"><span className="text-xs font-bold text-muted-foreground">Contenido del archivo</span><Select value={importMode} onValueChange={(value) => { setImportMode(value as CustomerImportMode); setImportFile(null); setImportRows([]); setCustomerImportBaseRows([]); setHistorySource(null); setHistoryImportNotice(null); setImportResult(null); if (importFileInputRef.current) importFileInputRef.current.value = ''; }} disabled={previewLoading || importing}><SelectTrigger className="h-10 rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="CUSTOMERS">Solo clientes</SelectItem><SelectItem value="HISTORICAL">Clientes + historial (un solo archivo)</SelectItem><SelectItem value="HISTORY_ONLY">Vincular historial a clientes existentes</SelectItem></SelectContent></Select></label>
            {(isHistoricalImport || isHistoryOnlyImport) && <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-primary/15 bg-primary/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 text-xs">
                <p className="font-black text-foreground">Perfil de historial de esta sucursal</p>
                {historyProfileLoading ? <p className="mt-1 text-muted-foreground">Cargando configuración…</p> : <p className="mt-1 break-words text-muted-foreground">Actividad: <b className="text-foreground">{historyProfile.activityType}</b> · Conteo: <b className="text-foreground">{historyProfile.recordCountLabel}</b>{historyProfile.measureLabel ? <> · Medida: <b className="text-foreground">{historyProfile.measureLabel}{historyProfile.measureUnit ? ` (${historyProfile.measureUnit})` : ''}</b></> : null}</p>}
                {historyProfileError && <p role="status" className="mt-1 text-amber-700 dark:text-amber-300">No se pudo leer el perfil; se usarán etiquetas neutrales. {historyProfileError}</p>}
                <p className="mt-1 text-[10px] text-muted-foreground">Los cambios puntuales de esta importación no modifican el perfil.</p>
              </div>
              {canPerform('SALES_CLIENTS', 'edit') && <Button type="button" variant="outline" size="sm" className="shrink-0 gap-2" onClick={openHistoryProfileEditor} disabled={historyProfileLoading || historyProfileSaving}><Settings2 className="size-4" />Configurar perfil</Button>}
            </section>}
            <div className="rounded-xl border bg-muted/20 p-4 text-xs text-muted-foreground"><p className="font-black uppercase tracking-widest text-foreground">Antes de cargar</p>{!isHistoryOnlyImport && <p className="mt-2">La columna Fecha de ingreso es opcional; déjala vacía para usar la fecha actual. Si una fecha no es válida, podrás corregirla en la vista previa.</p>}{isHistoryOnlyImport ? <><p className="mt-2">Se guardará únicamente el resumen histórico informativo. El sistema busca cada identificación normalizada dentro del tenant y solo vincula cuando encuentra un cliente único. No crea ni modifica clientes, facturas, pedidos, pagos, saldos ni asientos.</p><p className="mt-2">Las identificaciones faltantes o sin coincidencia exacta quedan para revisión; no se vinculan automáticamente por nombre. Los totales de monedas distintas se mantienen separados.</p></> : isHistoricalImport ? <><p className="mt-2">Carga las hojas Clientes e Historial en un solo archivo. Se importan también los clientes sin historial. La lista de precios sale de la hoja Clientes.</p><p className="mt-2">El resumen se vincula solo por una cédula o RUC exacto y único. Las filas de Historial con moneda o importe inválido se omiten completas para ese cliente; no crean facturas, pagos, saldos ni asientos. Un “$” requiere seleccionar la moneda explícitamente.</p><Button variant="outline" size="sm" className="mt-3 gap-2" onClick={downloadTemplate}><Download className="size-4" /> Descargar plantilla con historial</Button></> : <><p className="mt-2">El número de cliente lo asigna automáticamente el sistema. Las cédulas o RUC duplicados se marcarán como errores. Los avisos, como una lista de precios inexistente, no bloquean las filas.</p><p className="mt-2">Para teléfonos, indica el Código país ISO (por ejemplo, NI o US) y escribe los dígitos nacionales sin guiones: 88888888 con NI o 2025550123 con US. También se acepta el número completo con + y prefijo internacional; en ese caso, conserva la celda como Texto.</p><Button variant="outline" size="sm" className="mt-3 gap-2" onClick={downloadTemplate}><Download className="size-4" /> Descargar plantilla Excel</Button></>}</div>
            <div className="space-y-2"><label className="text-xs font-bold text-muted-foreground">Archivo Excel {isHistoricalImport ? 'de clientes e historial' : 'de clientes'}</label><Input ref={importFileInputRef} type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" onChange={(event) => { const file = event.target.files?.[0]; if (file) readImportFile(file); event.currentTarget.value = ''; }} />{importFile && <div className="flex flex-wrap items-center justify-between gap-2"><p className="break-words text-xs text-muted-foreground">Archivo cargado: <b>{importFile.name}</b> · {isHistoricalImport ? `${historySource?.rows.length || 0} filas de historial · ${importRows.length} clientes` : `${importRows.length} clientes`}</p><Button type="button" variant="ghost" size="sm" className="shrink-0 text-xs text-destructive hover:text-destructive" onClick={clearCustomerImportFile} disabled={previewLoading || importing}><X className="mr-1.5 size-3.5" />Quitar archivo</Button></div>}</div>
            {isHistoricalImport && historySource && <section className="space-y-3 rounded-2xl border border-primary/20 bg-primary/[0.025] p-4">
              {historySource.rows.length ? <><div><h3 className="text-xs font-black uppercase tracking-wider text-foreground">Asignar columnas del historial</h3><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">Revisa las asignaciones y usa la vista previa para comprobar el resumen de cada cliente.</p></div>
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                {renderHistoryColumnSelector('nameColumn', 'Nombre del cliente', true)}
                {renderHistoryColumnSelector('identifierColumn', 'Identificación', true)}
                {renderHistoryColumnSelector('amountColumn', 'Importe total', true)}
                {renderHistoryColumnSelector('activityTypeColumn', 'Tipo de historial por fila')}
                {renderHistoryColumnSelector('measureColumn', 'Medida opcional')}
                {renderHistoryColumnSelector('documentColumn', 'Número de documento o préstamo opcional')}
                {renderHistoryColumnSelector('currencyColumn', 'Moneda de origen')}
                {renderHistoryColumnSelector('countryColumn', 'País del cliente (opcional)')}
                {!historyConfig.activityTypeColumn && <label className="min-w-0 space-y-1.5"><span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">Tipo de historial</span><Input value={historyConfig.activityType} onChange={(event) => updateHistoryConfig('activityType', event.target.value)} placeholder={historyProfile.activityType} className="h-9 rounded-lg text-xs" disabled={previewLoading || importing} /></label>}
                <label className="min-w-0 space-y-1.5"><span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">Etiqueta del conteo</span><Input value={historyConfig.recordCountLabel} onChange={(event) => updateHistoryConfig('recordCountLabel', event.target.value)} placeholder={historyProfile.recordCountLabel} className="h-9 rounded-lg text-xs" disabled={previewLoading || importing} /></label>
                {historyConfig.measureColumn && <label className="min-w-0 space-y-1.5"><span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">Etiqueta de medida</span><Input value={historyConfig.measureLabel} onChange={(event) => updateHistoryConfig('measureLabel', event.target.value)} placeholder={historyProfile.measureLabel || 'Medida'} className="h-9 rounded-lg text-xs" disabled={previewLoading || importing} /></label>}
                {historyConfig.measureColumn && <label className="min-w-0 space-y-1.5"><span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">Unidad de medida (opcional)</span><Input value={historyConfig.measureUnit} onChange={(event) => updateHistoryConfig('measureUnit', event.target.value)} placeholder={historyProfile.measureUnit || 'unidad'} className="h-9 rounded-lg text-xs" disabled={previewLoading || importing} /></label>}
                <label className="min-w-0 space-y-1.5"><span className="block text-[10px] font-black uppercase tracking-wider text-muted-foreground">Moneda explícita para filas vacías o con $</span><Select value={historyConfig.fallbackCurrency || '__none__'} onValueChange={(value) => updateHistoryConfig('fallbackCurrency', value === '__none__' ? '' : value as SupportedCurrency)} disabled={previewLoading || importing}><SelectTrigger className="h-9 rounded-lg text-xs"><SelectValue placeholder="Revisar moneda" /></SelectTrigger><SelectContent><SelectItem value="__none__">Seleccionar moneda</SelectItem><SelectItem value="NIO">Córdobas (NIO)</SelectItem><SelectItem value="USD">Dólares (USD)</SelectItem></SelectContent></Select></label>
              </div>
              <p className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-3 text-[10px] leading-relaxed text-muted-foreground">{isHistoryOnlyImport ? 'Se requiere identificación para buscar una coincidencia exacta y única dentro del tenant. No se crean clientes y nunca se vincula por nombre; importes, moneda y medida inválidos dejan el resumen pendiente.' : 'La identificación es necesaria para vincular el historial. Los clientes sin cédula o RUC igual se cargarán, pero sin resumen. Totales o monedas inválidos omiten el resumen completo de ese cliente; los datos se revisan antes de importar y no se estiman.'}</p></> : <p className="rounded-xl border border-border/60 bg-background/60 p-3 text-xs text-muted-foreground">{isHistoryOnlyImport ? 'La hoja Historial no tiene registros para vincular.' : 'La hoja Historial está vacía. Se cargarán los clientes con sus listas de precios y sin resumen histórico.'}</p>}
            </section>}
            <div className="rounded-xl border p-4 text-xs text-muted-foreground"><p className="font-bold text-foreground">Flujo de trabajo</p><ol className="mt-2 list-decimal space-y-1 pl-5">{isHistoryOnlyImport ? <><li>Asigna las columnas y la moneda explícita.</li><li>Revisa identificación, conteo, medida e importe de cada resumen.</li><li>Confirma para vincular solo las coincidencias exactas y únicas; revisa después los casos sin coincidencia.</li></> : isHistoricalImport ? <><li>Asigna nombre, identificación, importe y moneda; completa el tipo de historial.</li><li>Revisa los clientes agrupados y el conteo, medida e importe de cada resumen.</li><li>Corrige los errores de identidad. Los datos históricos inválidos se conservan como aviso y no generan resumen para ese cliente.</li><li>Confirma escribiendo IMPORTAR. El historial queda separado de los movimientos del sistema.</li></> : <><li>Descarga la plantilla y completa los datos del cliente, sin código.</li><li>Carga el archivo; el sistema lo prepara sin mostrar cambios todavía.</li><li>Presiona “Previsualizar clientes” para editar y revisar errores.</li><li>Confirma escribiendo IMPORTAR; los clientes válidos recibirán su número automático.</li></>}</ol></div>
          </div>
          <DialogFooter className="flex-wrap"><Button variant="outline" onClick={() => setImportOpen(false)} disabled={previewLoading}>Cerrar</Button>{importFile && <Button onClick={handleOpenImportPreview} disabled={previewLoading}>Previsualizar {isHistoricalImport ? 'clientes e historial' : 'clientes'}</Button>}</DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={historyProfileDialogOpen} onOpenChange={(open) => { if (!historyProfileSaving) setHistoryProfileDialogOpen(open); }}>
        <DialogContent className="max-h-[90vh] w-[calc(100vw-2rem)] !max-w-[min(92vw,560px)] overflow-y-auto rounded-3xl p-5 sm:p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Settings2 className="size-4 text-primary" /> Perfil de historial de la sucursal</DialogTitle>
            <DialogDescription>Estos valores se aplican como predeterminados a futuras plantillas y previsualizaciones de esta sucursal. Las importaciones anteriores conservan sus etiquetas.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={saveHistoryProfile}>
            <label className="block min-w-0 space-y-1.5"><span className="text-xs font-bold text-muted-foreground">Tipo de actividad predeterminado <span className="text-destructive" aria-hidden="true">*</span></span><Input required maxLength={80} value={historyProfileDraft.activityType} onChange={(event) => setHistoryProfileDraft((profile) => ({ ...profile, activityType: event.target.value }))} placeholder="Ej.: Préstamos, Estadías" className="h-10 rounded-xl" disabled={historyProfileSaving} /></label>
            <label className="block min-w-0 space-y-1.5"><span className="text-xs font-bold text-muted-foreground">Etiqueta del conteo <span className="text-destructive" aria-hidden="true">*</span></span><Input required maxLength={80} value={historyProfileDraft.recordCountLabel} onChange={(event) => setHistoryProfileDraft((profile) => ({ ...profile, recordCountLabel: event.target.value }))} placeholder="Ej.: Número de préstamos" className="h-10 rounded-xl" disabled={historyProfileSaving} /></label>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block min-w-0 space-y-1.5"><span className="text-xs font-bold text-muted-foreground">Etiqueta de medida (opcional)</span><Input maxLength={80} value={historyProfileDraft.measureLabel} onChange={(event) => setHistoryProfileDraft((profile) => ({ ...profile, measureLabel: event.target.value }))} placeholder="Ej.: Noches, Monto original" className="h-10 rounded-xl" disabled={historyProfileSaving} /></label>
              <label className="block min-w-0 space-y-1.5"><span className="text-xs font-bold text-muted-foreground">Unidad (opcional)</span><Input maxLength={32} value={historyProfileDraft.measureUnit} onChange={(event) => setHistoryProfileDraft((profile) => ({ ...profile, measureUnit: event.target.value }))} placeholder="Ej.: noches, USD" className="h-10 rounded-xl" disabled={historyProfileSaving} /></label>
            </div>
            {historyProfileError && <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive">{historyProfileError}</p>}
            <DialogFooter className="flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setHistoryProfileDialogOpen(false)} disabled={historyProfileSaving}>Cancelar</Button>
              <Button type="submit" disabled={historyProfileSaving}>{historyProfileSaving ? 'Guardando…' : 'Guardar perfil'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ImportProgressOverlay open={previewLoading} progress={previewProgress} title="Preparando previsualización" description="Leyendo el archivo, validando columnas y preparando los clientes para revisión." />
      {showTutorial && <GuidedTour steps={CUSTOMERS_TOUR_STEPS} onClose={() => setShowTutorial(false)} title="Clientes" allowTargetInteraction />}
    </div>
  );
}
