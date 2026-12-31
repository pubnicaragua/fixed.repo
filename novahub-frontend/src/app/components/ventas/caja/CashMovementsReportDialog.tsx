import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../../contexts/AuthContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { useCashMovementCategories } from '../../../hooks/useCashMovementCategories';
import { getApiErrorMessage } from '../../../services/api';
import { cajaService } from '../../../services/caja.service';
import {
  exportCashMovementsExcel,
  exportCashMovementsPdf,
  filterMovements,
  movementCatalog,
  paymentKey,
  paymentLabel,
  summarizeMovements,
  type CashMovementContent,
  type CashMovementType,
  type CashTurnFigure,
} from '../../../utils/cashMovementsReport';
import { formatCurrencyAmount } from '../../../utils/currency';
import { formatDateOnly } from '../../../utils/dateFormat';
import type { PdfDownloadFormat } from '../../../utils/pdfDownloadFormats';
import { Button } from '../../ui/button';
import { DateField } from '../../ui/DateField';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog';
import { MultiSelect } from '../../ui/MultiSelect';
import { PdfDownloadButton } from '../../ui/PdfDownloadButton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';

const LABEL_CLASS = 'block text-[10px] font-black uppercase tracking-widest text-muted-foreground';

interface Props {
  onClose: () => void;
  /** Con sesión, el reporte es solo de ese turno (sin fechas ni cajas). */
  sessionId?: string;
  /** Cómo se nombra el turno en el reporte. */
  sessionLabel?: string;
  /** Cifras del arqueo tal como están en pantalla (turno sin cerrar). */
  liveTurnSummary?: CashTurnFigure[];
  /** Turno cerrado: el arqueo se lee del cierre guardado. */
  closedSession?: boolean;
  initialDateFrom?: string;
  initialDateTo?: string;
  initialRegisterId?: string;
  branchId?: string;
  registers?: { id: string; code: string; name: string }[];
}

export function CashMovementsReportDialog({ onClose, sessionId, sessionLabel = 'Turno actual de caja', liveTurnSummary, closedSession = false, initialDateFrom = '', initialDateTo = '', initialRegisterId, branchId, registers = [] }: Props) {
  const { user } = useAuth();
  const { themeConfig } = useTheme();
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [registerIds, setRegisterIds] = useState<string[]>(initialRegisterId ? [initialRegisterId] : []);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [optionIds, setOptionIds] = useState<string[]>([]);
  const [type, setType] = useState<CashMovementType>('ALL');
  const [paymentMethods, setPaymentMethods] = useState<string[]>([]);
  const [content, setContent] = useState<CashMovementContent>('full');
  const [generating, setGenerating] = useState(false);

  const categories = useCashMovementCategories().data || [];
  const filters = sessionId
    ? { sessionId }
    : { dateFrom, dateTo, branchId: branchId || undefined, registerIds: registerIds.join(',') || undefined };
  const movements = useQuery({
    queryKey: ['caja', 'movement-report', user?.clientTenantId || user?.tenantId, filters],
    queryFn: () => cajaService.getCashMovementReport({ ...filters, includeSales: true }),
    enabled: Boolean(sessionId || (dateFrom && dateTo)),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const closure = useQuery({
    queryKey: ['caja', 'session-closure', user?.clientTenantId || user?.tenantId, sessionId],
    queryFn: () => cajaService.getHistoricalCashSessionDetail(sessionId!),
    enabled: Boolean(sessionId && closedSession),
  });
  const cash = closure.data?.cash;
  const turnSummary = liveTurnSummary || (cash && [
    { concept: 'Fondo inicial', nio: cash.initial.NIO, usd: cash.initial.USD },
    { concept: 'Saldo esperado', nio: cash.expected.NIO, usd: cash.expected.USD },
    { concept: 'Efectivo contado', nio: cash.counted.NIO, usd: cash.counted.USD },
    { concept: 'Diferencia', nio: cash.difference.NIO, usd: cash.difference.USD },
    { concept: 'Depósito', nio: cash.deposit.NIO, usd: cash.deposit.USD },
  ]);

  const allRows = movements.data?.rows || [];
  const catalog = movementCatalog(categories, allRows);
  const rows = filterMovements(allRows, { categoryIds, optionIds, type, paymentMethods }, catalog.options);
  const { totals } = summarizeMovements(rows, catalog);
  // Con categorías elegidas, solo se ofrecen sus opciones.
  const optionChoices = [...catalog.options.entries()]
    .filter(([, option]) => !categoryIds.length || categoryIds.includes(option.categoryId))
    .map(([value, option]) => ({ value, label: option.name, description: catalog.names.get(option.categoryId) }));

  const changeCategories = (next: string[]) => {
    setCategoryIds(next);
    if (next.length) setOptionIds((current) => current.filter((id) => next.includes(catalog.options.get(id)?.categoryId || '')));
  };

  const generate = async (format: 'excel' | PdfDownloadFormat) => {
    if (generating || !rows.length) return;
    setGenerating(true);
    try {
      const periodLabel = sessionId
        ? sessionLabel
        : `${formatDateOnly(dateFrom)} al ${formatDateOnly(dateTo)}`;
      const input = {
        rows,
        catalog,
        content,
        periodLabel,
        tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Nuestra Empresa',
        tenantLogo: themeConfig?.logo || user?.sessionBranding?.logo || user?.clientTenant?.logo || null,
        turnSummary,
      };
      if (format === 'excel') await exportCashMovementsExcel(input); else await exportCashMovementsPdf(input, format);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo generar el reporte.'));
    } finally {
      setGenerating(false);
    }
  };

  const busy = generating || movements.isFetching || closure.isFetching;
  const unavailable = busy || !rows.length || movements.data?.complete === false;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !generating) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] overflow-y-auto sm:!max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reporte de transacciones de caja</DialogTitle>
          <DialogDescription>Ventas, entradas y salidas. Lo que dejes vacío incluye todo.</DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {!sessionId && <>
            <div className="min-w-0 space-y-1.5">
              <span className={LABEL_CLASS}>Desde</span>
              <DateField value={dateFrom} onChange={setDateFrom} maxDate={dateTo || undefined} title="Fecha desde" placeholder="Fecha desde" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <span className={LABEL_CLASS}>Hasta</span>
              <DateField value={dateTo} onChange={setDateTo} minDate={dateFrom || undefined} title="Fecha hasta" placeholder="Fecha hasta" />
            </div>
            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <span className={LABEL_CLASS}>Cajas</span>
              <MultiSelect
                options={registers.map((register) => ({ value: register.id, label: register.name, description: register.code }))}
                selected={registerIds} onChange={setRegisterIds} disabled={generating}
                placeholder="Todas las cajas" searchPlaceholder="Buscar caja..." emptyMessage="No hay cajas."
              />
            </div>
          </>}
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Categorías</span>
            <MultiSelect
              options={[...catalog.names.entries()].map(([value, label]) => ({ value, label }))}
              selected={categoryIds} onChange={changeCategories} disabled={generating}
              placeholder="Todas las categorías" searchPlaceholder="Buscar categoría..." emptyMessage="No hay categorías."
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Opciones</span>
            <MultiSelect
              options={optionChoices} selected={optionIds} onChange={setOptionIds} disabled={generating || !optionChoices.length}
              placeholder="Todas las opciones" searchPlaceholder="Buscar opción..." emptyMessage="No hay opciones."
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Tipo de movimiento</span>
            <Select value={type} onValueChange={(value) => setType(value as typeof type)}>
              <SelectTrigger aria-label="Tipo de movimiento" className="h-10 w-full rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Todas</SelectItem>
                <SelectItem value="SALE">Solo ventas</SelectItem>
                <SelectItem value="ENTRY">Solo entradas</SelectItem>
                <SelectItem value="EXIT">Solo salidas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Forma de pago</span>
            <MultiSelect
              options={[...new Set(allRows.map(paymentKey))].map((value) => ({ value, label: paymentLabel(value) }))}
              selected={paymentMethods} onChange={setPaymentMethods} disabled={generating}
              placeholder="Todas las formas de pago" searchPlaceholder="Buscar forma de pago..." emptyMessage="No hay formas de pago."
            />
          </div>
          <div className="min-w-0 space-y-1.5 sm:col-span-2">
            <span className={LABEL_CLASS}>Contenido</span>
            <Select value={content} onValueChange={(value) => setContent(value as CashMovementContent)}>
              <SelectTrigger aria-label="Contenido del reporte" className="h-10 w-full rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="full">Indicadores y listado</SelectItem>
                <SelectItem value="summary">Solo indicadores</SelectItem>
                <SelectItem value="list">Solo listado</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {movements.isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-destructive">
            {getApiErrorMessage(movements.error, 'No se pudieron cargar las transacciones.')}
            <Button type="button" variant="outline" size="sm" onClick={() => void movements.refetch()}>Reintentar</Button>
          </div>
        ) : (
          <div role="status" className="rounded-xl border border-border/50 bg-muted/20 p-3 text-xs">
            {movements.isFetching ? 'Cargando transacciones…' : !rows.length ? 'No hay transacciones con esos filtros.' : <>
              <p className="font-bold">{totals.count} {totals.count === 1 ? 'transacción' : 'transacciones'}</p>
              <p className="mt-1 text-muted-foreground">Ventas {formatCurrencyAmount(totals.salesNIO, 'NIO')} · {formatCurrencyAmount(totals.salesUSD, 'USD')}</p>
              <p className="text-muted-foreground">Entradas {formatCurrencyAmount(totals.entriesNIO, 'NIO')} · {formatCurrencyAmount(totals.entriesUSD, 'USD')}</p>
              <p className="text-muted-foreground">Salidas {formatCurrencyAmount(totals.exitsNIO, 'NIO')} · {formatCurrencyAmount(totals.exitsUSD, 'USD')}</p>
            </>}
          </div>
        )}
        {closure.isError && <p role="alert" className="text-xs font-bold text-amber-600">No se pudo cargar el arqueo del cierre; el reporte saldrá sin él.</p>}
        {Boolean(movements.data?.hiddenSessions) && <p className="text-xs font-bold text-amber-600">No se incluyen turnos con arqueo a ciegas pendiente de conteo.</p>}
        {movements.data && !movements.data.complete && <p className="text-xs font-bold text-amber-600">El rango es demasiado grande y el reporte quedaría incompleto: acorta las fechas.</p>}

        <div className="grid grid-cols-2 gap-3">
          <PdfDownloadButton className="h-16 w-full justify-center" label="PDF" hideRoll disabled={unavailable} onDownload={(format) => void generate(format)} />
          <Button type="button" variant="outline" className="h-16 flex-col gap-2" disabled={unavailable} onClick={() => void generate('excel')}><FileSpreadsheet className="size-5" /> Excel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
