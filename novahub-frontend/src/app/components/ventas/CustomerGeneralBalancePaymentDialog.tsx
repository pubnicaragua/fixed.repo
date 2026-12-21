import { useState } from 'react';
import { CircleDollarSign } from 'lucide-react';
import type { PaymentReceived } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useSalesIntegrationPolicy } from '../../hooks/useSalesIntegrationPolicy';
import { paymentsService } from '../../services/ventas.service';
import { createIdempotencyKey } from '../../services/api';
import { isBankPaymentMethod, requiresPaymentReference } from '../../utils/paymentMethods';
import { formatCurrencyAmount, getCurrencySymbol, normalizeCurrency } from '../../utils/currency';
import { printSalesPaymentTicket } from '../../utils/pdfGenerator';
import { toast } from '@/app/services/toast';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { SalesPaymentReceiptDialog } from './SalesPaymentReceiptDialog';
import { useCustomerFavorSurplus } from './CustomerFavorPanel';
import { buildGeneralBalancePaymentPayload, isValidGeneralBalancePaymentAmount } from './salesGeneralBalancePayment';
import { favorTerms } from '../../utils/favorTerminology';

export interface CustomerGeneralBalancePaymentTarget {
  prospectId: string;
  customerId: string;
  customerName: string;
  balance: number;
  currency: string;
  exchangeRate: number;
}

function CustomerGeneralBalancePaymentForm({ target, open, onOpenChange, onPaid }: {
  target: CustomerGeneralBalancePaymentTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaid: (payment: PaymentReceived) => void;
}) {
  const { canPerform } = useAuth();
  const { baseCurrency, exchangeRate: globalRate, toBaseAmount } = useCurrency();
  const integration = useSalesIntegrationPolicy();
  const accountingRequired = integration.data?.accountingRequired ?? true;
  const financeEnabled = integration.data?.financeEnabled ?? true;
  const openingCurrency = normalizeCurrency(target?.currency, baseCurrency);
  const balanceInBaseCurrency = target
    ? toBaseAmount(Number(target.balance || 0), openingCurrency, Number(target.exchangeRate || globalRate || 1))
    : 0;
  const [method, setMethod] = useState<'CASH' | 'TRANSFER' | 'CARD' | 'CHECK'>('CASH');
  const [amount, setAmount] = useState('0');
  const [reference, setReference] = useState('');
  const [bankAccountId, setBankAccountId] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const isBankMethod = isBankPaymentMethod(method, true);
  const hasReference = requiresPaymentReference(method);
  const surplusEnabled = useCustomerFavorSurplus();
  // En tarjeta, transferencia o cheque lo que excede el saldo no se devuelve: queda a favor del cliente.
  const typedAmount = Number(String(amount || '').replace(/,/g, '')) || 0;
  const surplus = surplusEnabled ? Math.max(0, Math.round((typedAmount - balanceInBaseCurrency) * 100) / 100) : 0;
  const appliedAmount = surplus > 0 ? Math.round((typedAmount - surplus) * 100) / 100 : typedAmount;

  const submit = async () => {
    if (!target) return;
    if (!canPerform('SALES_PAYMENTS', 'pay')) return void toast.error('No tienes permiso para registrar pagos.');
    const numericAmount = appliedAmount;
    if (!isValidGeneralBalancePaymentAmount(numericAmount, balanceInBaseCurrency)) {
      return void toast.error('Ingresa un abono mayor que cero y no superior al saldo general pendiente.');
    }
    if (hasReference && !reference.trim()) return void toast.error('La referencia es obligatoria para este método de pago.');
    if (accountingRequired && isBankMethod && !bankAccountId) return void toast.error('Selecciona el banco global donde se recibió el pago.');
    const payload = buildGeneralBalancePaymentPayload({
      customerId: target.customerId,
      amount: numericAmount,
      currency: baseCurrency,
      exchangeRate: 1,
      method,
      reference: hasReference ? reference : undefined,
      bankAccountId: (accountingRequired || financeEnabled) && isBankMethod ? bankAccountId : undefined,
      date: new Date(),
      notes: 'Abono registrado desde punto de Fuerza Comercial',
    });
    setSaving(true);
    let registeredPayment: PaymentReceived | null = null;
    try {
      const savedPayment = await paymentsService.create((surplus > 0
        ? { ...payload, favorSurplus: [{ method, amount: surplus, currency: baseCurrency, exchangeRate: 1, bankAccountId: (payload as any).bankAccountId, reference: hasReference ? reference.trim() : undefined }] }
        : payload) as Parameters<typeof paymentsService.create>[0], createIdempotencyKey('force-sales-opening-balance-payment'));
      const receiptPayment = {
        ...savedPayment,
        customer: savedPayment.customer || { id: target.customerId, name: target.customerName },
        amount: Number(savedPayment.amount || numericAmount),
        currency: savedPayment.currency || baseCurrency,
        exchangeRate: Number(savedPayment.exchangeRate || 1),
        balanceApplicationType: 'GENERAL_BALANCE',
        total: Number(savedPayment.amount || numericAmount),
      } as PaymentReceived & { total: number };
      toast.success('Abono aplicado al saldo general.');
      registeredPayment = receiptPayment;
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo registrar el abono.');
    } finally {
      setSaving(false);
    }
    if (registeredPayment) {
      onPaid(registeredPayment);
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CircleDollarSign className="size-5 text-primary" /> Abonar saldo general</DialogTitle>
          <DialogDescription>Registra un abono parcial o liquida el saldo pendiente importado del cliente.</DialogDescription>
        </DialogHeader>
        {target && <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div className="min-w-0">
              <p className="break-words text-xs font-bold text-muted-foreground">{target.customerName}</p>
              <p className="mt-1 text-xl font-black text-primary">Saldo pendiente {formatCurrencyAmount(balanceInBaseCurrency, baseCurrency)}</p>
              {openingCurrency !== baseCurrency && <p className="mt-1 text-xs text-muted-foreground">Saldo original: {formatCurrencyAmount(Number(target.balance || 0), openingCurrency)}</p>}
            </div>
            <Badge variant="outline">Saldo general</Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="force-sales-general-payment-method">Método de pago</Label>
              <Select value={method} onValueChange={(value) => { setMethod(value as typeof method); setBankAccountId(undefined); }}>
                <SelectTrigger id="force-sales-general-payment-method"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASH">Efectivo</SelectItem>
                  <SelectItem value="TRANSFER">Transferencia</SelectItem>
                  <SelectItem value="CARD">Tarjeta</SelectItem>
                  <SelectItem value="CHECK">Cheque</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="force-sales-general-payment-amount">Monto ({getCurrencySymbol(baseCurrency)})</Label>
              <Input id="force-sales-general-payment-amount" type="number" min="0.01" max={surplusEnabled ? undefined : balanceInBaseCurrency} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal"  currencyPrecision/>
            </div>
          </div>
          {(accountingRequired || financeEnabled) && isBankMethod && <BankAccountSelect currency={baseCurrency} allowUnlinked={!accountingRequired && financeEnabled} required={accountingRequired} endpoint="/bank-accounts/payment-options" value={bankAccountId} onChange={setBankAccountId} label={accountingRequired ? 'Banco global de destino' : 'Banco de destino (opcional)'} />}
          {hasReference && <div className="space-y-1.5"><Label htmlFor="force-sales-general-payment-reference" required>Referencia</Label><Input id="force-sales-general-payment-reference" value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Transferencia, voucher o cheque" /></div>}
          {surplus > 0 && <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300">{formatCurrencyAmount(surplus, baseCurrency)} de sobrante irá al {favorTerms().term} del cliente (no se da vuelto).</p>}
        </div>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button type="button" onClick={() => void submit()} disabled={saving || !target || !isValidGeneralBalancePaymentAmount(appliedAmount, balanceInBaseCurrency) || (accountingRequired && isBankMethod && !bankAccountId) || (hasReference && !reference.trim())}>{saving ? 'Registrando…' : 'Registrar abono'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CustomerGeneralBalancePaymentDialog({ target, open, onOpenChange, onPaid }: {
  target: CustomerGeneralBalancePaymentTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPaid: (payment: PaymentReceived) => void;
}) {
  const { user } = useAuth();
  const { baseCurrency, formatAmount } = useCurrency();
  const [receipt, setReceipt] = useState<PaymentReceived | null>(null);
  const tenantName = user?.sessionBranding?.name || user?.tenantName || 'Empresa';
  const tenantLogo = user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined;

  return <>
    <CustomerGeneralBalancePaymentForm
      key={`${open ? 'open' : 'closed'}:${target?.customerId || 'none'}:${target?.prospectId || 'none'}`}
      target={target}
      open={open}
      onOpenChange={onOpenChange}
      onPaid={(payment) => { setReceipt(payment); onPaid(payment); }}
    />
    <SalesPaymentReceiptDialog
      payment={receipt}
      open={Boolean(receipt)}
      onOpenChange={(next) => { if (!next) setReceipt(null); }}
      formatAmount={formatAmount}
      onPrint={(copies) => receipt ? printSalesPaymentTicket({ payment: receipt, tenantName, formatAmount, tenantLogo, baseCurrency, copies }) : undefined}
      title="Abono registrado"
    />
  </>;
}
