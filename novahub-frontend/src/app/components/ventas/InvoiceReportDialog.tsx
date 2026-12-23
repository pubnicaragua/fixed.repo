import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useBranchScope } from '../../hooks/useBranchScope';
import { invoicesService } from '../../services/ventas.service';
import { toast } from '../../services/toast';
import type { Invoice } from '../../types';
import { buildInvoiceExportRows, exportInvoicesExcel, exportInvoicesPdf } from '../../utils/invoicesListExport';
import { fetchAllReportPages } from '../../utils/reportPagination';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { MultiSelect } from '../ui/MultiSelect';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { SalesDateRangeFilter } from './SalesDateRangeFilter';

const STATUS_CHOICES = [
  ['ALL', 'Todos los estados'], ['BILLED', 'Facturadas'], ['RECEIVABLE', 'Por cobrar'], ['PENDING', 'Pendiente de cobro'],
  ['CASH_QUEUE', 'Enviada a caja'], ['CREDIT', 'A crédito'], ['OVERDUE', 'A crédito · Atrasada'], ['PAID', 'Pagada'],
  ['PAID_CREDIT', 'Pagada · A crédito'], ['DRAFT', 'Borrador'], ['CANCELLATION_REQUESTED', 'Enviada a anulación'],
  ['VOIDED', 'Anulada'], ['CANCELLED', 'Cancelada (borrador)'],
] as const;

const dayText = (value: string) => value.slice(0, 10).split('-').reverse().join('/');
const LABEL_CLASS = 'block text-[10px] font-black uppercase tracking-widest text-muted-foreground';

interface InvoiceReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDateFrom: string;
  initialDateTo: string;
  branchId: string;
  matchesStatus: (invoice: Invoice, status: string) => boolean;
  statusLabel: (invoice: Invoice) => string;
  balanceOf: (invoice: Invoice) => number;
}

/** Reporte de facturas por clientes, productos y origen/destino de la remisión, en PDF o Excel. */
export function InvoiceReportDialog({ open, onOpenChange, initialDateFrom, initialDateTo, branchId, matchesStatus, statusLabel, balanceOf }: InvoiceReportDialogProps) {
  const { user } = useAuth();
  const { allBranches } = useBranchScope();
  const [customerIds, setCustomerIds] = useState<string[]>([]);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [origins, setOrigins] = useState<string[]>([]);
  const [destinations, setDestinations] = useState<string[]>([]);
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [status, setStatus] = useState<string>('BILLED');
  const [generating, setGenerating] = useState(false);

  const options = useQuery({
    queryKey: ['sales', 'invoice-report-options', user?.clientTenantId || user?.tenantId],
    queryFn: ({ signal }) => invoicesService.getReportOptions(signal),
    enabled: open,
    // La ventana queda montada: cada vez que se abre vuelve a pedir las listas.
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const customers = options.data?.customers || [];
  const products = options.data?.products || [];
  // Un servidor sin actualizar responde sin la lista y además ignoraría el filtro: no es lo mismo que no tener productos.
  const productsUnavailable = Boolean(options.data) && !options.data?.products;
  const byRoute = origins.length > 0 || destinations.length > 0;

  const filterLines = () => {
    const names = customerIds.map((id) => customers.find((customer) => customer.id === id)?.name || id);
    const productNames = productIds.map((id) => products.find((product) => product.id === id)?.name || id);
    const branch = branchId ? allBranches.find((item) => item.id === branchId)?.name || branchId : '';
    return [
      names.length ? `${names.length === 1 ? 'Cliente' : 'Clientes'}: ${names.join('; ')}` : '',
      productNames.length ? `${productNames.length === 1 ? 'Producto' : 'Productos'}: ${productNames.join('; ')}` : '',
      origins.length ? `Origen: ${origins.join('; ')}` : '',
      destinations.length ? `Destino: ${destinations.join('; ')}` : '',
      dateFrom || dateTo ? `Fecha de emisión: ${[dateFrom && `desde ${dayText(dateFrom)}`, dateTo && `hasta ${dayText(dateTo)}`].filter(Boolean).join(' ')}` : '',
      status !== 'ALL' ? `Estado: ${STATUS_CHOICES.find(([value]) => value === status)?.[1] || status}` : '',
      branch ? `Sucursal: ${branch}` : '',
      byRoute ? 'Las facturas sin orden de venta o sin remisión no se incluyen al filtrar por origen o destino.' : '',
    ].filter(Boolean);
  };

  const generate = async (format: 'pdf' | 'excel') => {
    if (generating) return;
    setGenerating(true);
    try {
      const all = await fetchAllReportPages<Invoice>(
        (filters) => invoicesService.getAll(filters),
        {
          pageSize: 5000, report: true, withRoutes: true,
          customerIds: customerIds.join('|') || undefined,
          productIds: productIds.join('|') || undefined,
          origins: origins.join('|') || undefined,
          destinations: destinations.join('|') || undefined,
          dateFrom, dateTo, branchId: branchId || undefined,
        },
      );
      const rows = all.filter((invoice) => String(invoice.paymentMethod || '').toUpperCase() !== 'CUSTOMER_LOAN' && matchesStatus(invoice, status));
      if (rows.length === 0) { toast.info('No hay facturas con esos filtros.'); return; }
      const exportRows = buildInvoiceExportRows(rows, statusLabel, balanceOf);
      const exportOptions = { filterLines: filterLines(), showReportColumns: true, title: 'REPORTE DE FACTURAS', fileName: 'reporte_facturas' };
      if (format === 'excel') await exportInvoicesExcel(exportRows, exportOptions); else await exportInvoicesPdf(exportRows, exportOptions);
      toast.success(`Reporte generado con ${rows.length} factura${rows.length === 1 ? '' : 's'}.`);
      onOpenChange(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo generar el reporte.');
    } finally {
      setGenerating(false);
    }
  };

  const places = (values: string[]) => values.map((value) => ({ value, label: value }));
  const busy = generating || options.isPending;

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!generating) onOpenChange(next); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] overflow-y-auto sm:!max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reporte de facturas</DialogTitle>
          <DialogDescription>Elige solo los filtros que necesites; lo que dejes vacío incluye todo.</DialogDescription>
        </DialogHeader>
        {options.isError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-destructive">
            No se pudieron cargar los clientes, productos, orígenes y destinos.
            <Button type="button" variant="outline" size="sm" onClick={() => void options.refetch()}>Reintentar</Button>
          </div>
        )}
        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1.5 sm:col-span-2">
            <span className={LABEL_CLASS}>Clientes</span>
            <MultiSelect
              options={customers.map((customer) => ({ value: customer.id, label: customer.name, description: customer.code || undefined }))}
              selected={customerIds} onChange={setCustomerIds} disabled={busy}
              placeholder="Todos los clientes" searchPlaceholder="Buscar cliente..." emptyMessage="No hay clientes con facturas."
            />
          </div>
          <div className="min-w-0 space-y-1.5 sm:col-span-2">
            <span className={LABEL_CLASS}>Productos</span>
            <MultiSelect
              options={products.map((product) => ({ value: product.id, label: product.name, description: product.code || undefined }))}
              selected={productIds} onChange={setProductIds} disabled={busy || productsUnavailable}
              placeholder={productsUnavailable ? 'Filtro por producto no disponible todavía' : 'Todos los productos'} searchPlaceholder="Buscar producto..." emptyMessage="No hay productos facturados."
            />
            {productsUnavailable && <p role="status" className="text-xs font-bold text-muted-foreground">El servidor aún no tiene la actualización de este filtro. Cierra y vuelve a abrir el reporte en unos minutos.</p>}
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Origen de la remisión</span>
            <MultiSelect options={places(options.data?.origins || [])} selected={origins} onChange={setOrigins} disabled={busy}
              placeholder="Cualquier origen" searchPlaceholder="Buscar origen..." emptyMessage="No hay orígenes en remisiones." />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Destino de la remisión</span>
            <MultiSelect options={places(options.data?.destinations || [])} selected={destinations} onChange={setDestinations} disabled={busy}
              placeholder="Cualquier destino" searchPlaceholder="Buscar destino..." emptyMessage="No hay destinos en remisiones." />
          </div>
          {byRoute && <p className="text-xs font-bold text-muted-foreground sm:col-span-2">Al filtrar por origen o destino no salen las facturas sin orden de venta o sin remisión.</p>}
          <div className="min-w-0 space-y-1.5 sm:col-span-2">
            <span className={LABEL_CLASS}>Fecha de emisión</span>
            <SalesDateRangeFilter dateFrom={dateFrom} dateTo={dateTo} onChange={(from, to) => { setDateFrom(from); setDateTo(to); }} />
          </div>
          <label className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Estado</span>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="Estado de las facturas del reporte" className="h-10 w-full rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent align="start">
                {STATUS_CHOICES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="h-16 flex-col gap-2" disabled={busy || options.isError} onClick={() => void generate('pdf')}><FileText className="size-5" /> PDF</Button>
          <Button type="button" variant="outline" className="h-16 flex-col gap-2" disabled={busy || options.isError} onClick={() => void generate('excel')}><FileSpreadsheet className="size-5" /> Excel</Button>
        </div>
        {generating && <p role="status" className="text-center text-xs font-bold text-muted-foreground">Generando archivo…</p>}
      </DialogContent>
    </Dialog>
  );
}
