import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Info, Mail, MessageCircle, Pencil, RefreshCw, Search, X } from 'lucide-react';
import { customerCreditRemindersService } from '../../services/ventas.service';
import { useAuth } from '../../contexts/AuthContext';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { Textarea } from '../ui/textarea';
import { formatCurrencyAmount, formatQuantityNumber } from '../../utils/currency';
import { formatDateOnly } from '../../utils/dateFormat';
import { CustomerCreditReminderRulesButton } from './CustomerCreditReminderRulesButton';

type ReminderView = 'CREDIT' | 'LOAN';
type ReminderFilter = 'PENDING' | 'SENT' | 'RESOLVED_BY_PAYMENT' | 'ALL';

export function CustomerCreditRemindersButton({ view, canView, canSend, canEditCredit = false, canEditLoan = false, loansEnabled = false, open: controlledOpen, onOpenChange }: { view: ReminderView; canView: boolean; canSend: boolean; canEditCredit?: boolean; canEditLoan?: boolean; loansEnabled?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const { user, selectedBranchId } = useAuth();
  const queryClient = useQueryClient();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const tenantKey = user?.clientTenantId || user?.tenantId || 'anonymous';
  const queryKey = ['sales', 'customer-credit-reminders-pending-count', tenantKey, selectedBranchId || 'active-branch', view] as const;
  const countQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const pending = await customerCreditRemindersService.list(view, 'PENDING');
      return Array.isArray(pending) ? pending.length : 0;
    },
    enabled: canView,
    retry: 0,
    staleTime: 30_000,
  });
  const count = Number(countQuery.data || 0);
  const label = 'Avisos pendientes';
  const updateOpen = (nextOpen: boolean) => {
    if (controlledOpen === undefined) setInternalOpen(nextOpen);
    onOpenChange?.(nextOpen);
    if (!nextOpen) void queryClient.invalidateQueries({ queryKey });
  };

  if (!canView) return null;

  return <>
    <Button
      type="button"
      variant="outline"
      onClick={() => updateOpen(true)}
      className="relative h-10 shrink-0 gap-2 rounded-xl border-border/60 px-3 text-[10px] font-black uppercase tracking-widest"
      aria-label={count > 0 ? `${label}, ${count > 99 ? '99+' : count} pendientes` : label}
      title={label}
    >
      <Bell className="size-4" /> {label}
      {count > 0 && <Badge className="absolute -right-1 -top-1 h-5 min-w-5 justify-center rounded-full bg-rose-500 px-1 text-[10px] text-white">{count > 99 ? '99+' : count}</Badge>}
    </Button>
    <CustomerCreditRemindersDialog
      open={open}
      onOpenChange={updateOpen}
      view={view}
      canSend={canSend}
      canEditCredit={canEditCredit}
      canEditLoan={canEditLoan}
      loansEnabled={loansEnabled}
      onPendingCountChange={(nextCount) => queryClient.setQueryData(queryKey, nextCount)}
    />
  </>;
}

const PAGE_SIZE = 20;

const filterOptions: Array<{ value: ReminderFilter; label: string }> = [
  { value: 'PENDING', label: 'Pendientes' },
  { value: 'SENT', label: 'Enviados' },
  { value: 'RESOLVED_BY_PAYMENT', label: 'Resueltos' },
  { value: 'ALL', label: 'Todos' },
];

export const getRuleLabel = (ruleKey: string, ruleContext: any = {}) => {
  if (ruleKey === 'DAILY_ESCALATION') return `Escalado · ${Number(ruleContext.consecutiveMisses || 3)} cuotas diarias`;
  if (ruleKey === 'DAILY_FIRST') return `${Number(ruleContext.consecutiveMisses || 2)} cuotas diarias vencidas`;
  if (ruleKey === 'DAILY_FOLLOWUP') return `Seguimiento diario · ${Number(ruleContext.overdueDays || 0)} día(s)`;
  if (ruleKey === 'PERIODIC_BEFORE') {
    const days = Number(ruleContext.daysUntilDue || 0);
    return days === 1 ? 'Vence mañana' : days > 1 ? `Vence en ${days} días` : 'Pago próximo a vencer';
  }
  if (ruleKey === 'PERIODIC_DUE') return 'Vence hoy';
  if (ruleKey === 'PERIODIC_FOLLOWUP') {
    const days = Number(ruleContext.overdueDays || 0);
    return days > 0 ? `${days} día(s) de atraso` : 'Seguimiento de mora';
  }
  return 'Aviso de pago';
};

const normalizeSearchText = (value: unknown) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase();

function getReminderProducts(reminder: any) {
  const products = new Map<string, { key: string; documentNumber: string; name: string; quantity: number }>();
  for (const line of Array.isArray(reminder.breakdown) ? reminder.breakdown : []) {
    for (const product of Array.isArray(line.products) ? line.products : []) {
      const name = String(product.name || '').trim();
      if (!name) continue;
      const documentNumber = String(line.contractNumber || '');
      const key = `${documentNumber}:${product.productId || name}`;
      if (!products.has(key)) products.set(key, {
        key,
        documentNumber,
        name,
        quantity: Number(product.quantity || 0),
      });
    }
  }
  return [...products.values()];
}

function getReminderDates(reminder: any) {
  const dates = [...new Set((Array.isArray(reminder.breakdown) ? reminder.breakdown : [])
    .map((line: any) => String(line.dueDate || '').slice(0, 10))
    .filter(Boolean))].sort();
  if (dates.length) return dates;
  const scheduledDate = String(reminder.scheduledDate || '').slice(0, 10);
  return scheduledDate ? [scheduledDate] : [];
}

export function CustomerCreditRemindersDialog({
  open,
  onOpenChange,
  view,
  canSend,
  canEditCredit = false,
  canEditLoan = false,
  loansEnabled = false,
  onPendingCountChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: ReminderView;
  canSend: boolean;
  canEditCredit?: boolean;
  canEditLoan?: boolean;
  loansEnabled?: boolean;
  onPendingCountChange?: (count: number) => void;
}) {
  const [filter, setFilter] = useState<ReminderFilter>('PENDING');
  const [reminders, setReminders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyReminderId, setBusyReminderId] = useState<string | null>(null);
  const [openedDraftVersions, setOpenedDraftVersions] = useState<Record<string, number>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [messageEditorValue, setMessageEditorValue] = useState('');

  const refresh = async () => {
    setLoading(true);
    try {
      const nextReminders = await customerCreditRemindersService.list(view, filter);
      setReminders(Array.isArray(nextReminders) ? nextReminders : []);
      if (filter === 'PENDING') onPendingCountChange?.(Array.isArray(nextReminders) ? nextReminders.length : 0);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudieron cargar los avisos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void refresh();
  }, [open, view, filter]);

  const filteredReminders = useMemo(() => {
    const query = normalizeSearchText(searchTerm.trim());
    return reminders.filter((reminder) => {
      const products = getReminderProducts(reminder);
      const breakdown = Array.isArray(reminder.breakdown) ? reminder.breakdown : [];
      const documents = breakdown.map((line: any) => line.contractNumber || '').join(' ');
      const searchableText = normalizeSearchText([
        reminder.customer?.name,
        documents,
        products.map((product) => product.name).join(' '),
      ].join(' '));
      if (query && !searchableText.includes(query)) return false;

      const dates = getReminderDates(reminder);
      if (dateFrom && !dates.some((date) => date >= dateFrom)) return false;
      if (dateTo && !dates.some((date) => date <= dateTo)) return false;
      if (dateFrom && dateTo && !dates.some((date) => date >= dateFrom && date <= dateTo)) return false;
      return true;
    });
  }, [reminders, searchTerm, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filteredReminders.length / PAGE_SIZE));
  const visibleReminders = filteredReminders.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [filter, searchTerm, dateFrom, dateTo, view]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const openDraft = async (reminder: any, channel: 'WHATSAPP' | 'EMAIL') => {
    const draftWindow = window.open('about:blank', '_blank');
    if (draftWindow) draftWindow.opener = null;
    setBusyReminderId(reminder.id);
    try {
      const customMessage = messageDrafts[reminder.id]?.trim();
      const draft = await customerCreditRemindersService.openDraft(reminder.id, channel, customMessage || undefined);
      if (Number.isInteger(Number(draft.draftVersion))) {
        setOpenedDraftVersions((current) => ({ ...current, [reminder.id]: Number(draft.draftVersion) }));
      }
      const url = channel === 'WHATSAPP'
        ? `https://wa.me/${String(draft.recipient || '').replace(/\D/g, '')}?text=${encodeURIComponent(draft.message || '')}`
        : `mailto:${encodeURIComponent(draft.recipient || '')}?subject=${encodeURIComponent(`Recordatorio de pago ${draft.documentNumber || ''}`)}&body=${encodeURIComponent(draft.message || '')}`;
      if (draftWindow) draftWindow.location.href = url;
      else window.open(url, '_blank', 'noopener,noreferrer');
      await refresh();
      toast.success('Borrador actualizado con el saldo vigente. Confirma el envío después de enviarlo.');
    } catch (error: any) {
      draftWindow?.close();
      await refresh();
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo preparar el borrador.');
    } finally {
      setBusyReminderId(null);
    }
  };

  const confirmSent = async (reminderId: string) => {
    const draftVersion = openedDraftVersions[reminderId];
    if (!Number.isInteger(draftVersion)) {
      toast.error('Vuelve a preparar el borrador antes de confirmar el envío.');
      return;
    }
    setBusyReminderId(reminderId);
    try {
      await customerCreditRemindersService.confirmSent(reminderId, draftVersion);
      setOpenedDraftVersions((current) => {
        const next = { ...current };
        delete next[reminderId];
        return next;
      });
      toast.success('Envío confirmado por el operador. NovaHub no verifica la entrega del canal.');
      await refresh();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo registrar la confirmación.');
    } finally {
      setBusyReminderId(null);
    }
  };

  const saveMessageDraft = (reminderId: string) => {
    const message = messageEditorValue.trim();
    if (!message) {
      toast.error('Escribe un mensaje antes de guardarlo.');
      return;
    }
    setMessageDrafts((current) => ({ ...current, [reminderId]: message }));
    setEditingMessageId(null);
    toast.success('El mensaje se aplicará al preparar WhatsApp o correo.');
  };

  const resetMessageDraft = (reminderId: string, suggestedMessage: string) => {
    setMessageDrafts((current) => {
      const next = { ...current };
      delete next[reminderId];
      return next;
    });
    setMessageEditorValue(suggestedMessage);
  };

  const clearSearchFilters = () => {
    setSearchTerm('');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const title = view === 'LOAN' ? 'Avisos de préstamos' : 'Avisos de créditos';
  const rangeStart = filteredReminders.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  const rangeEnd = Math.min(page * PAGE_SIZE, filteredReminders.length);

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="!flex !max-h-[calc(100dvh-1rem)] !w-[calc(100%-1rem)] !max-w-[min(96vw,1500px)] !flex-col !overflow-hidden rounded-3xl p-4 sm:!w-[calc(100%-2rem)] sm:p-6">
      <DialogHeader className="shrink-0">
        <div className="flex min-w-0 flex-col items-start gap-3 pr-12 text-left sm:flex-row sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <DialogTitle className="flex items-center gap-2 nh-module-title"><Bell className="size-5 text-primary" /> {title}</DialogTitle>
            <DialogDescription>Revisa un aviso por cliente. NovaHub prepara el borrador; el envío y su confirmación son manuales.</DialogDescription>
          </div>
          <CustomerCreditReminderRulesButton canEditCredit={canEditCredit} canEditLoan={canEditLoan} loansEnabled={loansEnabled} />
        </div>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        <section className="space-y-3">
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-2">
              <h3 className="text-xs font-black uppercase tracking-widest">Lista de avisos</h3>
              <Popover>
                <PopoverTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0 rounded-full text-muted-foreground" aria-label="Cómo funcionan los avisos">
                    <CircleHelp className="size-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" sideOffset={8} className="w-[min(24rem,calc(100vw-2rem))] rounded-2xl p-4 text-xs leading-5">
                  <p className="font-black text-foreground">Cómo funcionan los avisos</p>
                  <div className="mt-2 space-y-2 text-muted-foreground">
                    <p><span className="font-bold text-foreground">Reglas por frecuencia:</span> los avisos previos, el vencimiento y los seguimientos de mora se ajustan desde el engranaje de configuración.</p>
                    <p><span className="font-bold text-foreground">Cuotas diarias:</span> puedes configurar las cuotas consecutivas que activan el aviso y su escalamiento.</p>
                    <p>Los avisos se agrupan por cliente y el envío se confirma manualmente.</p>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => void refresh()} disabled={loading}><RefreshCw className="mr-2 size-3.5" />{loading ? 'Actualizando…' : 'Actualizar'}</Button>
          </div>

          <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border/50 p-1" role="group" aria-label="Filtrar avisos por estado">
            {filterOptions.map((option) => <Button key={option.value} type="button" size="sm" variant={filter === option.value ? 'default' : 'ghost'} aria-pressed={filter === option.value} className="shrink-0 rounded-lg" onClick={() => setFilter(option.value)}>{option.label}</Button>)}
          </div>

          <div className="grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_180px_180px_auto]">
            <label className="min-w-0 space-y-1.5 text-xs font-semibold">
              <span>Buscar cliente o producto</span>
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Nombre, producto o documento…" aria-label="Buscar por cliente, producto o documento" className="h-10 min-w-0 pl-9" />
              </span>
            </label>
            <label className="min-w-0 space-y-1.5 text-xs font-semibold">
              <span>Vencimiento desde</span>
              <span className="relative block">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} aria-label="Filtrar vencimientos desde" className="h-10 min-w-0 pl-9" />
              </span>
            </label>
            <label className="min-w-0 space-y-1.5 text-xs font-semibold">
              <span>Vencimiento hasta</span>
              <span className="relative block">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} aria-label="Filtrar vencimientos hasta" className="h-10 min-w-0 pl-9" />
              </span>
            </label>
            <Button type="button" variant="outline" className="h-10 gap-2" onClick={clearSearchFilters} disabled={!searchTerm && !dateFrom && !dateTo}><X className="size-4" /> Limpiar</Button>
          </div>

          {loading && !reminders.length && <p role="status" className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">Cargando avisos…</p>}
          {!loading && !reminders.length && <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">No hay avisos en este estado.</p>}
          {!loading && reminders.length > 0 && filteredReminders.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">No hay avisos que coincidan con la búsqueda y las fechas.</p>}

          {filteredReminders.length > 0 && <>
            <Table
              responsiveCards={false}
              viewport
              containerStyle={{ minHeight: 0, maxHeight: 'min(54dvh, 620px)' }}
              containerClassName="rounded-xl border border-border/50 bg-card"
              className="min-w-[1360px] text-xs"
            >
              <TableHeader className="sticky top-0 z-20 bg-muted/95 backdrop-blur">
                <TableRow>
                  <TableHead className="w-[210px]">Cliente</TableHead>
                  <TableHead className="w-[300px]">Productos</TableHead>
                  <TableHead>Documento</TableHead>
                  <TableHead>Cuotas y vencimiento</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Abono pendiente</TableHead>
                  <TableHead className="text-right">Saldo total pendiente</TableHead>
                  <TableHead className="w-[300px] text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleReminders.map((reminder) => {
                  const customer = reminder.customer || {};
                  const breakdown = Array.isArray(reminder.breakdown) ? reminder.breakdown : [];
                  const products = getReminderProducts(reminder);
                  const documentNumbers = [...new Set(breakdown.map((line: any) => String(line.contractNumber || '')).filter(Boolean))];
                  const dueDates = getReminderDates(reminder);
                  const opened = reminder.status === 'OPENED';
                  const sent = reminder.status === 'SENT';
                  const resolved = reminder.status === 'RESOLVED_BY_PAYMENT';
                  const openedDraftIsCurrent = openedDraftVersions[reminder.id] === Number(reminder.draftVersion);
                  const hasPhone = Boolean(customer.contactPhone || customer.phone);
                  const hasEmail = Boolean(customer.contactEmail || customer.email);
                  const totals = Object.entries(reminder.totalsByCurrency || {}) as Array<[string, unknown]>;
                  const outstandingTotals = Object.entries(reminder.totalOutstandingByCurrency || {}) as Array<[string, unknown]>;
                  const stateLabel = resolved ? 'Resuelto por pago' : sent ? 'Enviado · confirmado' : opened ? 'Borrador abierto' : 'Pendiente';
                  const dueLabel = dueDates.length > 1
                    ? `${dueDates.length} cuotas · ${formatDateOnly(dueDates[0])} – ${formatDateOnly(dueDates[dueDates.length - 1])}`
                    : dueDates.length === 1 ? formatDateOnly(dueDates[0]) : 'Sin fecha';

                  return <TableRow key={reminder.id}>
                    <TableCell className="whitespace-normal align-top">
                      <p className="break-words font-black">{customer.name || 'Cliente'}</p>
                      <p className="mt-1 text-[10px] font-bold text-primary">{getRuleLabel(String(reminder.ruleKey || ''), reminder.ruleContext)}</p>
                    </TableCell>
                    <TableCell className="whitespace-normal align-top">
                      {products.length ? <ul className="space-y-1">
                        {products.map((product) => <li key={product.key} className="break-words">
                          <span className="font-semibold">{product.name}</span>
                          <span className="text-muted-foreground"> × {formatQuantityNumber(product.quantity, true)}</span>
                          {product.documentNumber && <span className="ml-1 block text-[10px] text-muted-foreground">{product.documentNumber}</span>}
                        </li>)}
                      </ul> : <span className="text-muted-foreground">{view === 'LOAN' ? 'Desembolso de préstamo' : 'Sin productos'}</span>}
                    </TableCell>
                    <TableCell className="whitespace-normal align-top font-semibold">{documentNumbers.length ? documentNumbers.join(', ') : '—'}</TableCell>
                    <TableCell className="whitespace-normal align-top">
                      <p>{breakdown.length} {breakdown.length === 1 ? 'cuota' : 'cuotas'}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">{dueLabel}</p>
                    </TableCell>
                    <TableCell className="whitespace-normal align-top">
                      <span className="inline-flex max-w-44 rounded-full bg-primary/10 px-2 py-1 text-[9px] font-black uppercase text-primary">{stateLabel}</span>
                    </TableCell>
                    <TableCell className="whitespace-normal align-top">
                      <div className="space-y-1.5">
                        {breakdown.map((line: any, index: number) => <p key={line.installmentId || `${line.contractNumber}-${index}`} className="flex justify-between gap-3 whitespace-nowrap">
                          <span className="text-muted-foreground">{breakdown.length > 1 ? `Cuota #${line.installmentNumber}` : 'Cuota'}</span>
                          <span className="font-semibold tabular-nums">{formatCurrencyAmount(Number(line.amount || 0), String(line.currency || 'NIO'))}</span>
                        </p>)}
                        {breakdown.length > 1 && <div className="flex justify-between gap-3 border-t border-border/50 pt-1.5">
                          <span className="text-[10px] font-bold text-muted-foreground">Total vencido</span>
                          <span className="text-[10px] font-black tabular-nums">{totals.map(([currency, amount]) => formatCurrencyAmount(Number(amount || 0), currency)).join(' + ')}</span>
                        </div>}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-normal text-right align-top">
                      {outstandingTotals.map(([currency, amount]) => <p key={currency} className="whitespace-nowrap font-black tabular-nums">{formatCurrencyAmount(Number(amount || 0), currency)}</p>)}
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {canSend && !sent && !resolved && <>
                          <Popover
                            open={editingMessageId === reminder.id}
                            onOpenChange={(nextOpen) => {
                              if (nextOpen) {
                                setEditingMessageId(reminder.id);
                                setMessageEditorValue(messageDrafts[reminder.id] ?? String(reminder.messageSnapshot || ''));
                              } else {
                                setEditingMessageId((current) => current === reminder.id ? null : current);
                              }
                            }}
                          >
                            <PopoverTrigger asChild>
                              <Button type="button" variant="outline" size="sm" disabled={busyReminderId === reminder.id} aria-label={`Editar mensaje para ${customer.name || 'cliente'}`}><Pencil className="mr-1.5 size-3.5" /> Editar mensaje</Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" side="left" className="w-[min(32rem,calc(100vw-2rem))] space-y-3 rounded-2xl p-4">
                              <div>
                                <p className="text-xs font-black">Editar mensaje</p>
                                <p className="mt-1 text-[11px] text-muted-foreground">El texto editado se usará al preparar WhatsApp o correo.</p>
                              </div>
                              <Textarea rows={8} maxLength={4000} value={messageEditorValue} onChange={(event) => setMessageEditorValue(event.target.value)} aria-label={`Texto del aviso para ${customer.name || 'cliente'}`} className="max-h-72 min-h-36 resize-y text-xs leading-relaxed" />
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <Button type="button" variant="ghost" size="sm" onClick={() => resetMessageDraft(reminder.id, String(reminder.messageSnapshot || ''))}>Restaurar sugerido</Button>
                                <Button type="button" size="sm" onClick={() => saveMessageDraft(reminder.id)}>Guardar mensaje</Button>
                              </div>
                              <p className="text-right text-[10px] text-muted-foreground">{messageEditorValue.length}/4,000</p>
                            </PopoverContent>
                          </Popover>
                          {hasPhone && <Button type="button" variant="outline" size="sm" disabled={busyReminderId === reminder.id} aria-label={`Preparar WhatsApp para ${customer.name || 'cliente'}`} onClick={() => void openDraft(reminder, 'WHATSAPP')}><MessageCircle className="size-3.5" /></Button>}
                          {hasEmail && <Button type="button" variant="outline" size="sm" disabled={busyReminderId === reminder.id} aria-label={`Preparar correo para ${customer.name || 'cliente'}`} onClick={() => void openDraft(reminder, 'EMAIL')}><Mail className="size-3.5" /></Button>}
                          {opened && openedDraftIsCurrent && <Button type="button" size="sm" disabled={busyReminderId === reminder.id} aria-label={`Confirmar envío para ${customer.name || 'cliente'}`} onClick={() => void confirmSent(reminder.id)}><CheckCircle2 className="size-3.5" /></Button>}
                          {opened && !openedDraftIsCurrent && <span role="status" className="max-w-48 text-[10px] text-amber-700 dark:text-amber-300">El aviso se actualizó; vuelve a abrir el borrador antes de confirmar.</span>}
                          {!hasPhone && !hasEmail && <span className="text-[10px] text-muted-foreground">Sin canal configurado</span>}
                        </>}
                      </div>
                    </TableCell>
                  </TableRow>;
                })}
              </TableBody>
            </Table>

            <div className="flex flex-col gap-3 border-t border-border/50 pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">Mostrando {rangeStart}–{rangeEnd} de {filteredReminders.length} avisos · 20 por página</p>
              <nav className="flex items-center justify-end gap-2" aria-label="Paginación de avisos">
                <span className="mr-1 text-xs text-muted-foreground">Página {page} de {totalPages}</span>
                <Button type="button" variant="outline" size="sm" aria-label="Página anterior" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page <= 1}>
                  <ChevronLeft className="size-4" /><span className="sr-only sm:not-sr-only sm:ml-1">Anterior</span>
                </Button>
                <Button type="button" variant="outline" size="sm" aria-label="Página siguiente" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page >= totalPages}>
                  <span className="sr-only sm:not-sr-only sm:mr-1">Siguiente</span><ChevronRight className="size-4" />
                </Button>
              </nav>
            </div>
          </>}

          <p className="flex items-start gap-2 text-[10px] text-muted-foreground"><Info className="mt-0.5 size-3.5 shrink-0" />Los enlaces abren el canal disponible; respeta las políticas del canal. «Enviado» registra tu confirmación, no verifica entrega.</p>
        </section>
      </div>
      <DialogFooter className="shrink-0"><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
