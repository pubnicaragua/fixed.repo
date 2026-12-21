import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeft, CheckCircle2, Upload } from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { HorizontalTableScroller } from '../ui/HorizontalTableScroller';
import { ImportReviewSummary } from '../ui/ImportReviewSummary';
import { ImportProgressOverlay } from '../ui/ImportProgressOverlay';
import { useImportPreviewLayout } from '../../hooks/useImportPreviewLayout';
import { VirtualizedImportList, useVirtualizedImportRows } from '../ui/VirtualizedImportList';
import { CustomerCountrySelect, CustomerIdentifierInput, CustomerPhoneInput } from './CustomerContactFields';
import type { CustomerCountryOption } from '../../utils/customer-data';
import { formatCurrencyAmount, formatQuantityNumber } from '../../utils/currency';
import type { CustomerHistoryImportSummary } from '../../utils/customer-history-import';
import { favorTerms } from '../../utils/favorTerminology';

export type CustomerImportRow = {
  name: string;
  type: 'INDIVIDUAL' | 'COMPANY';
  companyName: string;
  fiscalRegime: string;
  priceListCode: string;
  taxId: string;
  ruc: string;
  email: string;
  phone: string;
  contactPhone: string;
  address: string;
  city: string;
  department: string;
  country: string;
  countryCode: string;
  createdAt: string;
  createdAtError?: boolean;
  creditLimit: number | '';
  creditLimitCurrency: 'NIO' | 'USD';
  creditLimitCurrencyError?: boolean;
  openingBalanceType: '' | 'PENDING' | 'FAVOR';
  openingBalanceAmount: number | '';
  openingBalanceCurrency: 'NIO' | 'USD';
  openingBalanceCurrencyError?: boolean;
  openingBalanceTypeError?: boolean;
  status: 'ACTIVE' | 'INACTIVE';
  notes: string;
  error?: string;
  warning?: string;
  historyReviewError?: string;
  historyReviewWarning?: string;
  historicalSummaries?: CustomerHistoryImportSummary[];
};

export type CustomerImportResult = {
  total: number;
  created: number;
  historicalSummariesCreated?: number;
  historicalSummariesSkipped?: number;
  historicalSummariesUnmatched?: number;
  skipped: number;
  errors: string[];
  warnings: string[];
};

interface CustomerImportPreviewProps {
  rows: CustomerImportRow[];
  fileName: string;
  priceLists: Array<{ id: string; code: string; name: string }>;
  defaultCreditLimitCurrency: 'NIO' | 'USD';
  defaultOpeningBalanceCurrency: 'NIO' | 'USD';
  countryOptions: CustomerCountryOption[];
  isSidebarCollapsed: boolean;
  historyOnly?: boolean;
  historicalImport?: boolean;
  importNotice?: string | null;
  importing: boolean;
  progress: number;
  result: CustomerImportResult | null;
  onRowUpdate: (index: number, field: keyof CustomerImportRow, value: string) => void;
  onBack: () => void;
  onConfirm: (openingBalanceDate?: string) => void;
  onDone: () => void;
}

const fieldClass = 'h-9 w-full min-w-0 rounded-lg border-border/70 bg-background/70 text-xs';

function ImportField({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`min-w-0 space-y-1 ${className}`}>
      <span className="block truncate text-[9px] font-black uppercase tracking-[0.14em] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function HistoricalSummaryPreview({ summaries, compact = false }: { summaries?: CustomerHistoryImportSummary[]; compact?: boolean }) {
  if (!summaries?.length) return null;
  const summaryLines = summaries.map((summary) => {
    const measureLabel = summary.measureLabel || 'medida';
    const measureUnit = String(summary.measureUnit || '').trim();
    const extraUnit = measureUnit && !measureLabel.toLocaleLowerCase().includes(measureUnit.toLocaleLowerCase()) ? ` ${measureUnit}` : '';
    return `${summary.activityType} · ${summary.recordCountLabel || 'Registros'}: ${summary.recordCount}${summary.measureValue !== null && summary.measureValue !== undefined ? ` · ${summary.measureValue} ${measureLabel}${extraUnit}` : ''} · ${formatCurrencyAmount(summary.amount, summary.currency, true)}`;
  });
  if (compact) {
    const label = `Historial importado: ${summaryLines.join('; ')}`;
    return <p title={label} aria-label={label} className="mt-1 max-w-full truncate rounded-md border border-primary/15 bg-primary/[0.035] px-2 py-1 text-[10px] leading-4 text-foreground"><span className="font-black text-primary">Historial:</span> {summaryLines.join(' · ')}</p>;
  }
  return (
    <div className="mt-2 space-y-1 rounded-lg border border-primary/15 bg-primary/[0.035] p-2 text-[10px] leading-relaxed">
      <p className="font-black uppercase tracking-wider text-primary">Resumen histórico importado</p>
      {summaryLines.map((line, index) => <p key={`${summaries[index].activityType}-${summaries[index].currency}`} className="break-words text-foreground">{line}</p>)}
    </div>
  );
}

function CustomerImportMobileCard({
  row,
  index,
  priceLists,
  countries,
  importing,
  onRowUpdate,
}: {
  row: CustomerImportRow;
  index: number;
  priceLists: Array<{ id: string; code: string; name: string }>;
  countries: CustomerCountryOption[];
  importing: boolean;
  onRowUpdate: (index: number, field: keyof CustomerImportRow, value: string) => void;
}) {
  const update = (field: keyof CustomerImportRow, value: string) => onRowUpdate(index, field, value);
  const validationClass = row.error
    ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
    : row.warning
      ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
      : 'border-emerald-500/25 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300';

  return (
    <article className={`min-w-0 rounded-2xl border p-3 shadow-sm ${row.error ? 'border-rose-500/35 bg-rose-500/[0.03]' : row.warning ? 'border-amber-500/35 bg-amber-500/[0.03]' : 'border-border/60 bg-card'}`}>
      <div className="flex min-w-0 items-start justify-between gap-3 border-b border-border/40 pb-3">
        <div className="flex min-w-0 items-start gap-2">
          {row.error ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-500" /> : row.warning ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />}
          <div className="min-w-0">
            <p className="truncate text-[9px] font-black uppercase tracking-[0.16em] text-muted-foreground">Registro {index + 1}</p>
            <p className="mt-0.5 break-words text-sm font-black text-foreground">{row.name || 'Cliente sin nombre'}</p>
            <HistoricalSummaryPreview summaries={row.historicalSummaries} />
          </div>
        </div>
        <Badge variant="outline" className={`shrink-0 border-none text-[9px] font-black uppercase ${row.error ? 'text-rose-600' : row.warning ? 'text-amber-600' : 'text-emerald-600'}`}>
          {row.error ? 'Error' : row.warning ? 'Aviso' : 'Correcto'}
        </Badge>
      </div>

      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        <ImportField label="Nombre *" className="sm:col-span-2">
          <Input className={fieldClass} value={row.name} onChange={(event) => update('name', event.target.value)} disabled={importing} />
        </ImportField>
        <ImportField label="Tipo *">
          <Select value={row.type} onValueChange={(value) => update('type', value)} disabled={importing}>
            <SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="INDIVIDUAL">Particular</SelectItem><SelectItem value="COMPANY">Empresa</SelectItem></SelectContent>
          </Select>
        </ImportField>
        <ImportField label="Fecha de ingreso"><Input className={fieldClass} type="date" value={row.createdAt} onChange={(event) => update('createdAt', event.target.value)} disabled={importing} /></ImportField>
        {row.type === 'COMPANY' && <ImportField label="Nombre de empresa" className="sm:col-span-2"><Input className={fieldClass} value={row.companyName} onChange={(event) => update('companyName', event.target.value)} disabled={importing} /></ImportField>}
        <ImportField label="Régimen fiscal">
          <Input className={fieldClass} value={row.fiscalRegime} placeholder="General" onChange={(event) => update('fiscalRegime', event.target.value)} disabled={importing} />
        </ImportField>
        <ImportField label="Lista de precios" className="sm:col-span-2">
          <Select value={row.priceListCode || '__no_price_list__'} onValueChange={(value) => update('priceListCode', value === '__no_price_list__' ? '' : value)} disabled={importing}>
            <SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="__no_price_list__">Sin lista asignada</SelectItem>{priceLists.map((list) => <SelectItem key={list.id} value={list.code}>{list.name}</SelectItem>)}</SelectContent>
          </Select>
        </ImportField>
        <CustomerIdentifierInput id={`import-tax-id-${index}`} value={row.taxId} onChange={(value) => update('taxId', value)} countryCode={row.countryCode} kind="taxId" disabled={importing} className={fieldClass} showHint={false} />
        <CustomerIdentifierInput id={`import-ruc-${index}`} value={row.ruc} onChange={(value) => update('ruc', value)} countryCode={row.countryCode} kind="ruc" disabled={importing} className={fieldClass} showHint={false} />
        <ImportField label="Correo"><Input className={fieldClass} type="email" value={row.email} onChange={(event) => update('email', event.target.value)} disabled={importing} /></ImportField>
        <CustomerPhoneInput id={`import-phone-${index}`} value={row.phone} onChange={(value) => update('phone', value)} countryCode={row.countryCode} disabled={importing} className={fieldClass} showHint={false} />
        <CustomerPhoneInput id={`import-contact-phone-${index}`} label="Teléfono contacto" value={row.contactPhone} onChange={(value) => update('contactPhone', value)} countryCode={row.countryCode} disabled={importing} className={fieldClass} showHint={false} />
        <ImportField label="Dirección" className="sm:col-span-2"><Input className={fieldClass} value={row.address} onChange={(event) => update('address', event.target.value)} disabled={importing} /></ImportField>
        <ImportField label="Ciudad"><Input className={fieldClass} value={row.city} onChange={(event) => update('city', event.target.value)} disabled={importing} /></ImportField>
        <ImportField label="Departamento"><Input className={fieldClass} value={row.department} onChange={(event) => update('department', event.target.value)} disabled={importing} /></ImportField>
        <CustomerCountrySelect id={`import-country-${index}`} value={row.countryCode} countries={countries} onChange={(value) => { update('countryCode', value); update('country', countries.find((country) => country.code === value)?.name || value); }} disabled={importing} showLabel={false} />
        <ImportField label="Límite de crédito"><Input className={`${fieldClass} text-right`} type="number" min="0" value={row.creditLimit} onChange={(event) => update('creditLimit', event.target.value)} disabled={importing} currencyPrecision /></ImportField>
        <ImportField label="Moneda del límite">
          <Select value={row.creditLimitCurrency} onValueChange={(value) => update('creditLimitCurrency', value)} disabled={importing}>
            <SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="NIO">Córdobas (NIO)</SelectItem><SelectItem value="USD">Dólares (USD)</SelectItem></SelectContent>
          </Select>
        </ImportField>
        <ImportField label="Tipo de saldo inicial">
          <Select value={row.openingBalanceType || '__none__'} onValueChange={(value) => update('openingBalanceType', value === '__none__' ? '' : value)} disabled={importing}>
            <SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="__none__">Sin saldo inicial</SelectItem><SelectItem value="PENDING">Pendiente</SelectItem><SelectItem value="FAVOR">A favor</SelectItem></SelectContent>
          </Select>
        </ImportField>
        <ImportField label="Importe de saldo inicial"><Input className={`${fieldClass} text-right`} type="number" min="0" step="0.01" value={row.openingBalanceAmount} onChange={(event) => update('openingBalanceAmount', event.target.value)} disabled={importing} currencyPrecision /></ImportField>
        <ImportField label="Moneda saldo inicial">
          <Select value={row.openingBalanceCurrency} onValueChange={(value) => update('openingBalanceCurrency', value)} disabled={importing}>
            <SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="NIO">Córdobas (NIO)</SelectItem><SelectItem value="USD">Dólares (USD)</SelectItem></SelectContent>
          </Select>
        </ImportField>
        <ImportField label="Estado">
          <Select value={row.status} onValueChange={(value) => update('status', value)} disabled={importing}>
            <SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="ACTIVE">Activo</SelectItem><SelectItem value="INACTIVE">Inactivo</SelectItem></SelectContent>
          </Select>
        </ImportField>
      </div>

      <div className={`mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${validationClass}`}>
        <span className="mr-1 text-[9px] font-black uppercase tracking-[0.14em]">Validación:</span>{row.error || row.warning || 'Correcto'}
      </div>
    </article>
  );
}

export function CustomerImportPreview({
  rows,
  fileName,
  priceLists,
  defaultCreditLimitCurrency,
  defaultOpeningBalanceCurrency,
  countryOptions,
  isSidebarCollapsed,
  historyOnly = false,
  historicalImport = false,
  importNotice,
  importing,
  progress,
  result,
  onRowUpdate,
  onBack,
  onConfirm,
  onDone,
}: CustomerImportPreviewProps) {
  useImportPreviewLayout();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [openingBalanceDate, setOpeningBalanceDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const mobileScrollRef = useRef<HTMLDivElement>(null);
  const gridTemplate = '80px 288px 160px 160px 224px 192px 224px 192px 176px 256px 176px 176px 288px 160px 192px 160px 176px 144px 160px 144px 144px 144px 288px';
  const tableVirtualizer = useVirtualizedImportRows(rows.length, tableScrollRef, 58);
  const validRows = rows.filter((row) => !row.error).length;
  const errorRows = rows.filter((row) => row.error).length;
  const warningRows = rows.filter((row) => !row.error && row.warning).length;
  const historySummaryRows = rows.filter((row) => !row.error && (row.historicalSummaries?.length || 0) > 0).length;
  const historySummaryCount = rows.reduce((count, row) => !row.error ? count + (row.historicalSummaries?.length || 0) : count, 0);
  const canConfirm = historyOnly ? historySummaryCount > 0 : validRows > 0;
  const hasPendingOpeningBalance = !historyOnly && rows.some((row) => row.openingBalanceType === 'PENDING' && Number(row.openingBalanceAmount) > 0);
  const hasHistoricalImport = historicalImport || rows.some((row) => row.historicalSummaries !== undefined || row.historyReviewError || row.historyReviewWarning);

  useEffect(() => {
    if (!result || historyOnly) return;
    const timer = window.setTimeout(onDone, 2800);
    return () => window.clearTimeout(timer);
  }, [result, historyOnly, onDone]);

  return (
    <div data-import-preview-shell="true" className={`fixed inset-y-0 right-0 left-0 z-40 flex h-dvh min-h-0 flex-col overflow-hidden bg-background p-3 sm:p-6 ${isSidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-[270px]'}`}>
      <div className="mx-auto flex min-h-0 w-full max-w-[1900px] flex-1 flex-col gap-3 sm:gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-primary">Importación masiva</p>
            <h1 className="nh-module-title mt-1">{historyOnly ? 'Vincular historial a clientes existentes' : hasHistoricalImport ? 'Previsualizar clientes e historial' : 'Previsualizar clientes'}</h1>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-sm">{historyOnly ? 'Se guardarán resúmenes informativos solo cuando la identificación coincida con un cliente único de este tenant. No se crearán ni modificarán clientes.' : hasHistoricalImport ? 'Verifica el cliente y su resumen histórico acumulado. El resumen es informativo y permanece separado de facturas, pagos, saldos y movimientos.' : `Edita los datos antes de crear los clientes. El número de cliente se genera automáticamente. La moneda del límite usa ${defaultCreditLimitCurrency} si no se indica; el saldo inicial usa la moneda base ${defaultOpeningBalanceCurrency}.`}</p>
          </div>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
          <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Archivo cargado</p><p className="truncate text-sm font-bold" title={fileName}>{fileName}</p></div>
          <div className="flex flex-wrap gap-2 text-xs">{historyOnly ? <><Badge variant="outline">Solo clientes existentes</Badge><Badge variant="secondary">Coincidencia exacta por identificación</Badge></> : <><Badge variant="secondary">Código automático</Badge><Badge variant="secondary">Duplicados se omiten</Badge>{hasHistoricalImport ? <Badge variant="outline">Resumen informativo</Badge> : <Badge variant="secondary">Empresa y saldos iniciales</Badge>}</>}<Badge variant="secondary">Avisos no bloquean</Badge></div>
        </div>

        <ImportReviewSummary total={rows.length} valid={historyOnly ? historySummaryRows : validRows} skipped={errorRows} warnings={warningRows} entityLabel={historyOnly ? 'clientes con resumen' : 'clientes'} />
        {importNotice && <div role="status" className="flex min-w-0 items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-800 dark:text-amber-200"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><p className="min-w-0 break-words">{importNotice}</p></div>}
        {hasPendingOpeningBalance && <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-primary/20 bg-primary/[0.04] p-4">
          <label className="min-w-48 space-y-1 text-xs font-bold text-foreground">
            <span className="block">Fecha de corte de saldos pendientes <span className="text-destructive" aria-hidden="true">*</span></span>
            <Input type="date" value={openingBalanceDate} onChange={(event) => setOpeningBalanceDate(event.target.value)} disabled={importing} required className="h-9 w-full rounded-lg" />
          </label>
          <p className="max-w-2xl text-xs text-muted-foreground">Esta fecha se usará para los asientos de apertura de los clientes con saldo pendiente. Los {favorTerms().terms} no se contabilizan en este proceso.</p>
        </div>}

        {historyOnly && <div className="hidden min-h-0 min-w-0 max-w-full flex-1 overflow-auto rounded-2xl border bg-card sm:block">
          <Table className="w-full min-w-[720px]">
            <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
              <TableRow><TableHead className="w-16">Estado</TableHead><TableHead className="min-w-56">Cliente e identificación</TableHead><TableHead className="min-w-64">Resumen histórico</TableHead><TableHead className="min-w-64">Revisión</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, index) => <TableRow key={`${row.taxId || row.ruc || row.name}-${index}`} className={row.error ? 'bg-rose-500/5' : row.warning ? 'bg-amber-500/5' : ''}>
                <TableCell>{row.error ? <AlertTriangle className="size-4 text-rose-500" /> : row.warning ? <AlertTriangle className="size-4 text-amber-500" /> : <CheckCircle2 className="size-4 text-emerald-500" />}</TableCell>
                <TableCell className="min-w-56"><p className="break-words font-bold text-foreground">{row.name || 'Cliente sin nombre'}</p><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{row.taxId || row.ruc || 'Sin identificación'}</p></TableCell>
                <TableCell className="min-w-64"><HistoricalSummaryPreview summaries={row.historicalSummaries} />{!row.historicalSummaries?.length && <span className="text-xs text-muted-foreground">Sin resumen válido</span>}</TableCell>
                <TableCell className={row.error ? 'text-xs font-medium text-rose-600' : row.warning ? 'text-xs font-medium text-amber-600' : 'text-xs text-emerald-600'}>{row.error || row.warning || 'Listo para validar identificación en el tenant'}</TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </div>}
        {historyOnly && <section className="flex min-h-0 flex-1 flex-col overflow-auto rounded-2xl border bg-card p-3 sm:hidden" aria-label="Resúmenes para vincular a clientes existentes">
          <div className="space-y-3">
            {rows.map((row, index) => <article key={`${row.taxId || row.ruc || row.name}-${index}`} className={`rounded-xl border p-3 ${row.error ? 'border-rose-500/35 bg-rose-500/[0.03]' : row.warning ? 'border-amber-500/35 bg-amber-500/[0.03]' : 'border-border/60'}`}>
              <div className="flex min-w-0 items-start gap-2">{row.error ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-500" /> : row.warning ? <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500" /> : <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" />}<div className="min-w-0"><p className="break-words text-sm font-bold">{row.name || 'Cliente sin nombre'}</p><p className="mt-1 break-all font-mono text-xs text-muted-foreground">{row.taxId || row.ruc || 'Sin identificación'}</p><HistoricalSummaryPreview summaries={row.historicalSummaries} />{!row.historicalSummaries?.length && <p className="mt-2 text-xs text-muted-foreground">Sin resumen válido</p>}<p className={`mt-2 break-words text-xs ${row.error ? 'text-rose-600' : row.warning ? 'text-amber-600' : 'text-muted-foreground'}`}>{row.error || row.warning || 'Se verificará la identificación exacta en el tenant.'}</p></div></div>
            </article>)}
          </div>
        </section>}

        {!historyOnly && <div className="hidden min-h-0 min-w-0 max-w-full flex-1 sm:flex">
          <HorizontalTableScroller scrollRef={tableScrollRef} scrollBehavior="auto" className="min-h-0 flex-1" tableClassName="scrollbar-overlay" label="Desplazamiento horizontal · columna por columna">
          <Table responsiveCards={false} containerClassName="overflow-visible" containerStyle={{ width: '4400px', minWidth: '4400px', maxWidth: 'none' }} className="block w-[4400px] min-w-[4400px]">
            <TableHeader className="sticky top-0 z-10 block bg-muted/95 backdrop-blur">
              <TableRow style={{ display: 'grid', gridTemplateColumns: gridTemplate }}>
                <TableHead className="w-20 min-w-20 whitespace-nowrap text-center">Estado</TableHead>
                <TableHead className="w-72 min-w-72 whitespace-nowrap">Nombre *</TableHead>
                <TableHead className="w-40 min-w-40 whitespace-nowrap">Fecha de ingreso</TableHead>
                <TableHead className="w-40 min-w-40 whitespace-nowrap">Tipo *</TableHead>
                <TableHead className="w-56 min-w-56 whitespace-nowrap">Nombre de empresa</TableHead>
                <TableHead className="w-48 min-w-48 whitespace-nowrap">Régimen fiscal</TableHead>
                <TableHead className="w-56 min-w-56 whitespace-nowrap">Lista de precios</TableHead>
                <TableHead className="w-48 min-w-48 whitespace-nowrap">Cédula</TableHead>
                <TableHead className="w-44 min-w-44 whitespace-nowrap">RUC</TableHead>
                <TableHead className="w-64 min-w-64 whitespace-nowrap">Correo</TableHead>
                <TableHead className="w-44 min-w-44 whitespace-nowrap">Teléfono</TableHead>
                <TableHead className="w-44 min-w-44 whitespace-nowrap">Teléfono contacto</TableHead>
                <TableHead className="w-72 min-w-72 whitespace-nowrap">Dirección</TableHead>
                <TableHead className="w-40 min-w-40 whitespace-nowrap">Ciudad</TableHead>
                <TableHead className="w-48 min-w-48 whitespace-nowrap">Departamento</TableHead>
                <TableHead className="w-40 min-w-40 whitespace-nowrap">País</TableHead>
                <TableHead className="w-44 min-w-44 whitespace-nowrap text-right">Límite crédito</TableHead>
                <TableHead className="w-36 min-w-36 whitespace-nowrap">Moneda límite</TableHead>
                <TableHead className="w-40 min-w-40 whitespace-nowrap">Tipo saldo inicial</TableHead>
                <TableHead className="w-36 min-w-36 whitespace-nowrap text-right">Saldo inicial</TableHead>
                <TableHead className="w-36 min-w-36 whitespace-nowrap">Moneda saldo</TableHead>
                <TableHead className="w-36 min-w-36 whitespace-nowrap">Estado</TableHead>
                <TableHead className="w-72 min-w-72 whitespace-nowrap">Validación</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody style={{ display: 'block', position: 'relative', height: tableVirtualizer.getTotalSize() }}>
              {tableVirtualizer.getVirtualItems().map((virtualRow) => {
                const index = virtualRow.index;
                const row = rows[index];
                return (
                <TableRow key={virtualRow.key} ref={tableVirtualizer.measureElement} data-index={virtualRow.index} style={{ display: 'grid', gridTemplateColumns: gridTemplate, position: 'absolute', left: 0, top: 0, width: '100%', transform: `translateY(${virtualRow.start}px)` }} className={row.error ? 'bg-rose-500/5' : row.warning ? 'bg-amber-500/5' : ''}>
                  <TableCell className="text-center">{row.error ? <AlertTriangle className="mx-auto size-4 text-rose-500" /> : row.warning ? <AlertTriangle className="mx-auto size-4 text-amber-500" /> : <CheckCircle2 className="mx-auto size-4 text-emerald-500" />}</TableCell>
                  <TableCell><Input className={fieldClass} value={row.name} onChange={(event) => onRowUpdate(index, 'name', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><Input className={fieldClass} type="date" aria-label={`Fecha de ingreso de ${row.name || `fila ${index + 1}`}`} value={row.createdAt} onChange={(event) => onRowUpdate(index, 'createdAt', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><Select value={row.type} onValueChange={(value) => onRowUpdate(index, 'type', value)} disabled={importing}><SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="INDIVIDUAL">Particular</SelectItem><SelectItem value="COMPANY">Empresa</SelectItem></SelectContent></Select></TableCell>
                  <TableCell>{row.type === 'COMPANY' && <Input className={fieldClass} value={row.companyName} onChange={(event) => onRowUpdate(index, 'companyName', event.target.value)} disabled={importing} />}</TableCell>
                  <TableCell><Input className={fieldClass} value={row.fiscalRegime} placeholder="General" onChange={(event) => onRowUpdate(index, 'fiscalRegime', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><Select value={row.priceListCode || '__no_price_list__'} onValueChange={(value) => onRowUpdate(index, 'priceListCode', value === '__no_price_list__' ? '' : value)} disabled={importing}><SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__no_price_list__">Sin lista asignada</SelectItem>{priceLists.map((list) => <SelectItem key={list.id} value={list.code}>{list.name}</SelectItem>)}</SelectContent></Select></TableCell>
                  <TableCell><CustomerIdentifierInput id={`import-desktop-tax-id-${index}`} value={row.taxId} onChange={(value) => onRowUpdate(index, 'taxId', value)} countryCode={row.countryCode} kind="taxId" disabled={importing} className={fieldClass} labelClassName="sr-only" showHint={false} /></TableCell>
                  <TableCell><CustomerIdentifierInput id={`import-desktop-ruc-${index}`} value={row.ruc} onChange={(value) => onRowUpdate(index, 'ruc', value)} countryCode={row.countryCode} kind="ruc" disabled={importing} className={fieldClass} labelClassName="sr-only" showHint={false} /></TableCell>
                  <TableCell><Input className={fieldClass} type="email" value={row.email} onChange={(event) => onRowUpdate(index, 'email', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><CustomerPhoneInput id={`import-desktop-phone-${index}`} value={row.phone} onChange={(value) => onRowUpdate(index, 'phone', value)} countryCode={row.countryCode} disabled={importing} className={fieldClass} labelClassName="sr-only" showHint={false} /></TableCell>
                  <TableCell><CustomerPhoneInput id={`import-desktop-contact-phone-${index}`} label="Teléfono contacto" value={row.contactPhone} onChange={(value) => onRowUpdate(index, 'contactPhone', value)} countryCode={row.countryCode} disabled={importing} className={fieldClass} labelClassName="sr-only" showHint={false} /></TableCell>
                  <TableCell><Input className={fieldClass} value={row.address} onChange={(event) => onRowUpdate(index, 'address', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><Input className={fieldClass} value={row.city} onChange={(event) => onRowUpdate(index, 'city', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><Input className={fieldClass} value={row.department} onChange={(event) => onRowUpdate(index, 'department', event.target.value)} disabled={importing} /></TableCell>
                  <TableCell><CustomerCountrySelect id={`import-desktop-country-${index}`} value={row.countryCode} countries={countryOptions} onChange={(value) => { onRowUpdate(index, 'countryCode', value); onRowUpdate(index, 'country', countryOptions.find((country) => country.code === value)?.name || value); }} disabled={importing} showLabel={false} /></TableCell>
                  <TableCell><Input className="h-9 w-full min-w-0 rounded-lg border-border/70 bg-background/70 text-right text-xs" type="number" min="0" value={row.creditLimit} onChange={(event) => onRowUpdate(index, 'creditLimit', event.target.value)} disabled={importing} currencyPrecision /></TableCell>
                  <TableCell><Select value={row.creditLimitCurrency} onValueChange={(value) => onRowUpdate(index, 'creditLimitCurrency', value)} disabled={importing}><SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NIO">NIO</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent></Select></TableCell>
                  <TableCell><Select value={row.openingBalanceType || '__none__'} onValueChange={(value) => onRowUpdate(index, 'openingBalanceType', value === '__none__' ? '' : value)} disabled={importing}><SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="__none__">Sin saldo inicial</SelectItem><SelectItem value="PENDING">Pendiente</SelectItem><SelectItem value="FAVOR">A favor</SelectItem></SelectContent></Select></TableCell>
                  <TableCell><Input className={`${fieldClass} text-right`} type="number" min="0" step="0.01" value={row.openingBalanceAmount} onChange={(event) => onRowUpdate(index, 'openingBalanceAmount', event.target.value)} disabled={importing} currencyPrecision /></TableCell>
                  <TableCell><Select value={row.openingBalanceCurrency} onValueChange={(value) => onRowUpdate(index, 'openingBalanceCurrency', value)} disabled={importing}><SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="NIO">NIO</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent></Select></TableCell>
                  <TableCell><Select value={row.status} onValueChange={(value) => onRowUpdate(index, 'status', value)} disabled={importing}><SelectTrigger size="sm" className={fieldClass}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ACTIVE">Activo</SelectItem><SelectItem value="INACTIVE">Inactivo</SelectItem></SelectContent></Select></TableCell>
                  <TableCell className={row.error ? 'text-xs font-medium text-rose-600' : row.warning ? 'text-xs font-medium text-amber-600' : 'text-xs text-emerald-600'}><span>{row.error || row.warning || 'Correcto'}</span><HistoricalSummaryPreview summaries={row.historicalSummaries} compact /></TableCell>
                </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {!rows.length && <div className="p-12 text-center text-sm text-muted-foreground">El archivo no contiene filas para importar.</div>}
          </HorizontalTableScroller>
        </div>}

        {!historyOnly && <section data-import-preview-mobile-section="true" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border bg-card p-3 sm:hidden" aria-label="Registros de clientes para revisar">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/40 pb-3">
            <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Revisión móvil</p><p className="mt-1 text-xs text-muted-foreground">Edita un cliente por tarjeta</p></div>
            <Badge variant="secondary" className="shrink-0 text-[10px]">{rows.length} registros</Badge>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            {rows.length ? <VirtualizedImportList count={rows.length} scrollRef={mobileScrollRef} estimateSize={600} overscan={2} className="pt-3 pr-1" renderItem={(index) => <div className="pb-3"><CustomerImportMobileCard row={rows[index]} index={index} priceLists={priceLists} countries={countryOptions} importing={importing} onRowUpdate={onRowUpdate} /></div>} /> : <div className="p-8 text-center text-sm text-muted-foreground">El archivo no contiene filas para importar.</div>}
          </div>
        </section>}

        <div className="flex shrink-0 flex-col items-stretch gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:pt-4">
          <Button variant="outline" onClick={onBack} disabled={importing} className="w-full sm:w-auto"><ArrowLeft className="mr-2 size-4" /> Volver a la carga</Button>
          <Button onClick={() => { setConfirmText(''); setConfirmOpen(true); }} disabled={importing || !canConfirm} className="w-full font-bold sm:w-auto"><Upload className="mr-2 size-4" /> {importing ? `Importando… ${progress}%` : historyOnly ? `Vincular ${historySummaryCount} resúmenes · omitir ${errorRows}` : `Importar ${validRows} válidos · omitir ${errorRows}`}</Button>
        </div>
      </div>

      <Dialog open={confirmOpen && !importing} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{historyOnly ? 'Confirmar vinculación de historial' : 'Confirmar importación'}</DialogTitle><DialogDescription>{historyOnly ? `Se intentarán vincular ${historySummaryCount} resúmenes a clientes con una coincidencia única por identificación en este tenant. No se crearán ni modificarán clientes; los ${errorRows} registros con errores se omitirán y los ${warningRows} avisos quedan para revisión. Escribe IMPORTAR para continuar.` : `Se importarán ${validRows} clientes válidos y se omitirán ${errorRows} con errores. Los ${warningRows} avisos no bloquean la carga. Escribe IMPORTAR para continuar.`}</DialogDescription></DialogHeader>
          <Input value={confirmText} onChange={(event) => setConfirmText(event.target.value.toUpperCase())} placeholder="IMPORTAR" autoFocus />
          <DialogFooter><Button variant="outline" onClick={() => setConfirmOpen(false)}>Cancelar</Button><Button onClick={() => { setConfirmOpen(false); onConfirm(hasPendingOpeningBalance ? openingBalanceDate : undefined); }} disabled={confirmText !== 'IMPORTAR' || (hasPendingOpeningBalance && !openingBalanceDate)}>Confirmar importación</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ImportProgressOverlay open={importing} progress={progress} title={historyOnly ? 'Vinculando historial' : 'Importando clientes'} description={historyOnly ? 'Validando identificaciones exactas y guardando únicamente los resúmenes.' : 'Generando números de cliente y guardando la información. No cierres esta ventana.'} />

      <Dialog open={result !== null} onOpenChange={(open) => { if (!open) onDone(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader><div className="flex flex-col items-center gap-3 py-3 text-center"><div className="flex size-20 animate-in zoom-in items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500 duration-500"><CheckCircle2 className="size-12 animate-pulse" /></div><DialogTitle className="text-xl">{historyOnly ? 'Vinculación completada' : 'Importación completada'}</DialogTitle><DialogDescription>{historyOnly ? `Se agregaron ${result?.historicalSummariesCreated || 0} resúmenes. ${result?.historicalSummariesSkipped || 0} ya existían iguales y ${result?.historicalSummariesUnmatched || 0} quedaron sin vincular por falta de coincidencia exacta. No se modificaron clientes.` : <>Los clientes válidos ya fueron registrados.{result?.historicalSummariesCreated ? ` Se guardaron ${result.historicalSummariesCreated} resúmenes históricos informativos; no se crearon facturas, pedidos, pagos ni saldos.` : ''}</>}</DialogDescription></div></DialogHeader>
          <div className="grid grid-cols-3 gap-2 text-center"><div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-emerald-500">{formatQuantityNumber(historyOnly ? result?.historicalSummariesCreated || 0 : result?.created || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">{historyOnly ? 'Resúmenes' : 'Creados'}</p></div><div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-amber-500">{historyOnly ? result?.historicalSummariesUnmatched || 0 : result?.warnings.length || 0}</p><p className="text-[10px] uppercase text-muted-foreground">{historyOnly ? 'Sin coincidencia' : 'Avisos'}</p></div><div className="rounded-xl border bg-muted/20 p-3"><p className="text-2xl font-black text-rose-500">{formatQuantityNumber(historyOnly ? result?.historicalSummariesSkipped || 0 : result?.skipped || 0)}</p><p className="text-[10px] uppercase text-muted-foreground">{historyOnly ? 'Repetidos' : 'Omitidos'}</p></div></div>
          {(result?.errors.length || result?.warnings.length) ? <div className="max-h-32 overflow-auto rounded-xl border p-3 text-xs text-muted-foreground"><p className="font-bold text-foreground">Detalles</p>{[...(result?.errors || []), ...(result?.warnings || [])].slice(0, 8).map((item, index) => <p key={index} className="mt-1">• {item}</p>)}</div> : null}
          <DialogFooter><Button className="w-full" onClick={onDone}>Continuar a clientes</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
