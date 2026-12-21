import { useEffect, useId, useState } from 'react';
import { AlertCircle, Bluetooth, CheckCircle2, ChevronDown, FileText, Printer } from 'lucide-react';
import type { PaymentReceived } from '../../types';
import { Button } from '../ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '../ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { paymentMethodLabel } from '../../utils/paymentMethods';
import { formatCivilDateTime } from '../../utils/dateFormat';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { printThermalPaymentTicket } from '../../utils/thermalPaymentTicket';
import { useCurrency } from '../../contexts/CurrencyContext';
import { DinicoFormButton } from './dinico/DinicoFormButton';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { receiptFormData } from './dinico/formData';
import { formatCurrencyAmount } from '../../utils/currency';
import { favorTerms } from '../../utils/favorTerminology';

interface SalesPaymentReceiptDialogProps {
  payment: PaymentReceived | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formatAmount: (amount: number, currency?: string, rate?: number) => string;
  onPrint: (copies: number) => void | Promise<void>;
  title?: string;
}

export function SalesPaymentReceiptDialog({
  payment,
  open,
  onOpenChange,
  formatAmount,
  onPrint,
  title = 'Pago registrado',
}: SalesPaymentReceiptDialogProps) {
  const { baseCurrency } = useCurrency();
  const autoOpenReceiptForm = useSalesGeneralSettings().data?.autoOpenReceiptForm !== false;
  const copiesInputId = useId();
  const [copies, setCopies] = useState('1');
  const [printing, setPrinting] = useState(false);
  const [printError, setPrintError] = useState('');
  const [printSuccess, setPrintSuccess] = useState('');
  useEffect(() => {
    if (open) {
      setCopies('1');
      setPrinting(false);
      setPrintError('');
      setPrintSuccess('');
    }
  }, [open, payment?.id]);
  if (!payment) return null;
  const copyCount = Math.max(1, Math.min(99, Math.floor(Number(copies) || 1)));

  const rows = payment.payments?.length ? payment.payments : [payment];
  // Un cobro aplicado al crédito de una factura pertenece a esa factura: se muestra la factura y no el número del crédito.
  const invoiceNumber = payment.invoice?.number || payment.invoiceNumber || payment.creditNote?.invoice?.number;
  const documentNumber = invoiceNumber || payment.creditNote?.number;
  const documentLabel = payment.sourceType === 'CUSTOMER_LOAN'
    ? 'Factura del préstamo'
    : invoiceNumber
      ? 'Factura'
      : payment.creditNote?.number
        ? 'Crédito'
        : payment.balanceApplicationType === 'GENERAL_BALANCE'
          ? 'Saldo general del cliente'
          : favorTerms().Term;
  // Lo que sobró del pago queda a favor del cliente: se imprime en el concepto y suma al monto recibido.
  const advance = Number((payment as any).receiptAdvance) || 0;
  const officialReceipt = receiptFormData(payment, payment.customer?.name || payment.invoice?.customer?.name || '', baseCurrency);
  const officialReceiptWithAdvance = advance > 0 && !/ANTICIP/i.test(officialReceipt.concept)
    ? {
      ...officialReceipt,
      amount: Math.round((officialReceipt.amount + advance) * 100) / 100,
      concept: [officialReceipt.concept, `ANTICIPA ${formatCurrencyAmount(advance, officialReceipt.currency || 'NIO')} A FAVOR DEL CLIENTE`].filter(Boolean).join(' · '),
    }
    : officialReceipt;
  const printTicket = async () => {
    setPrinting(true);
    setPrintError('');
    setPrintSuccess('');
    try {
      await printThermalPaymentTicket({
        number: payment.number,
        date: formatCivilDateTime(payment.date, payment.createdAt) || payment.date,
        customerName: payment.customer?.name || 'Cliente',
        documentLabel: documentNumber ? `${documentLabel}: ${documentNumber}` : documentLabel,
        amount: Number((payment as any).total ?? payment.amount ?? 0),
        currency: String(payment.currency || 'NIO'),
        method: paymentMethodLabel(String(payment.method || '').toUpperCase()),
        reference: payment.reference,
        notes: payment.notes,
        payments: rows.map((row) => ({
          method: paymentMethodLabel(String(row.method || payment.method || '').toUpperCase()),
          amount: Number(row.amount || 0),
          reference: row.reference,
        })),
      }, copyCount);
      setPrintSuccess(`${copyCount} ${copyCount === 1 ? 'ticket enviado' : 'tickets enviados'} a la impresora.`);
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : 'No se pudo imprimir en la impresora Bluetooth. Puedes reintentar o imprimir desde PDF.');
    } finally {
      setPrinting(false);
    }
  };
  const printPdf = async () => {
    setPrinting(true);
    setPrintError('');
    setPrintSuccess('');
    try {
      await onPrint(copyCount);
      setPrintSuccess('Se abrió la impresión desde PDF.');
    } catch (error) {
      setPrintError(error instanceof Error ? error.message : 'No se pudo abrir la impresión desde PDF.');
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 nh-module-title">
            <CheckCircle2 className="size-5 text-emerald-600" />
            {title}
          </DialogTitle>
          <DialogDescription>
            {payment.number || 'Comprobante de pago'} · El ticket está listo para imprimirse.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Monto recibido</p>
            <p className="mt-1 text-3xl font-black tabular-nums text-primary">
              {formatAmount(Number((payment as any).total ?? payment.amount ?? 0), payment.currency, payment.exchangeRate)}
            </p>
            <p className="mt-1 text-sm font-semibold text-foreground">{payment.customer?.name || 'Cliente'}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border/50 bg-background/60 p-3">
              <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Fecha</p>
              <p className="mt-1 text-sm font-bold">{formatCivilDateTime(payment.date, payment.createdAt) || '—'}</p>
            </div>
            <div className="rounded-xl border border-border/50 bg-background/60 p-3">
              <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">Documento aplicado</p>
              <p className="mt-1 break-words text-sm font-bold">{payment.sourceType === 'CUSTOMER_LOAN' && documentNumber ? `${documentLabel}: ${documentNumber}` : documentNumber || documentLabel}</p>
            </div>
          </div>

          <div className="space-y-2 rounded-2xl border border-border/50 p-4">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Detalle del pago</p>
            {rows.map((row, index) => (
              <div key={row.id || `${row.method}-${index}`} className="flex min-w-0 items-start justify-between gap-3 border-t border-border/40 pt-2 first:border-t-0 first:pt-0">
                <div className="min-w-0">
                  <p className="text-sm font-bold">{paymentMethodLabel(String(row.method || payment.method || '').toUpperCase())}</p>
                  {row.reference && <p className="break-words text-xs text-muted-foreground">Referencia: {row.reference}</p>}
                </div>
                <p className="shrink-0 text-sm font-black tabular-nums">
                  {formatAmount(Number(row.amount || 0), row.currency || payment.currency, row.exchangeRate || payment.exchangeRate)}
                </p>
                {(row.appliedPrincipal != null || row.appliedInterest != null) && <div className="grid w-full grid-cols-2 gap-x-3 gap-y-1 text-[10px] text-muted-foreground sm:grid-cols-4">
                  <span>Capital aplicado: <strong className="text-foreground">{formatAmount(Number(row.appliedPrincipal || 0), row.appliedCurrency || row.currency)}</strong></span>
                  <span>Interés aplicado: <strong className="text-foreground">{formatAmount(Number(row.appliedInterest || 0), row.appliedCurrency || row.currency)}</strong></span>
                  <span>Capital restante: <strong className="text-foreground">{formatAmount(Number(row.remainingPrincipal || 0), row.appliedCurrency || row.currency)}</strong></span>
                  <span>Interés restante: <strong className="text-foreground">{formatAmount(Number(row.remainingInterest || 0), row.appliedCurrency || row.currency)}</strong></span>
                  {(row as any).installmentAllocations?.map((allocation: any) => <span key={allocation.id} className="col-span-2 sm:col-span-4">
                    Cuota #{allocation.installment?.installmentNumber}: {formatAmount(Number(allocation.principalAmount || 0), row.appliedCurrency || row.currency)} a capital y {formatAmount(Number(allocation.interestAmount || 0), row.appliedCurrency || row.currency)} a intereses.
                  </span>)}
                </div>}
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="flex-col gap-3 sm:flex-col sm:items-stretch sm:justify-start sm:space-x-0">
          <div className="w-24 space-y-1.5">
            <Label htmlFor={copiesInputId} className="text-xs">Copias</Label>
            <Input id={copiesInputId} aria-label="Cantidad de tickets a imprimir" type="number" min="1" max="99" step="1" showStepper inputMode="numeric" value={copies} onChange={(event) => setCopies(event.target.value)} />
          </div>
          {printError && <p role="alert" className="flex w-full items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-left text-xs text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{printError}</p>}
          {printSuccess && <p role="status" className="flex w-full items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-left text-xs text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="size-4 shrink-0" />{printSuccess}</p>}
          <div className="flex w-full flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cerrar</Button>
            {/* Recibo oficial de caja de DINICO (solo si la empresa tiene los formatos): sale del pago recién registrado, sin ir a Pagos recibidos. */}
            <DinicoFormButton kind="receipt" data={officialReceiptWithAdvance} autoOpen={autoOpenReceiptForm} />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" disabled={printing} className="gap-2 font-black">
                  <Printer className="size-4" />{printing ? 'Preparando…' : 'Imprimir'}<ChevronDown className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => void printPdf()} disabled={printing}>
                  <FileText className="size-4" />Imprimir desde PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void printTicket()} disabled={printing}>
                  <Bluetooth className="size-4" />Buscar impresora Bluetooth
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
