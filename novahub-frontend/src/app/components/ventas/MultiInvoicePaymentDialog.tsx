import { matchesDocumentNumber } from './purchaseLinks';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';
import { Table } from "@/app/components/ui/table";
import { useEffect, useMemo, useState } from 'react';
import { Layers } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Combobox } from '../ui/Combobox';
import { DateField } from '../ui/DateField';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { NativeSelect } from '../organizacion/OrgBits';
import { toast } from '@/app/services/toast';
import { invoicesService, paymentsService } from '../../services/ventas.service';
import { isBankPaymentMethod, paymentMethodLabel, requiresPaymentReference } from '../../utils/paymentMethods';
import { useCurrency } from '../../contexts/CurrencyContext';
import { getCustomerFavorAmount } from '../../utils/customerBalance';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import type { Customer, Invoice, PaymentReceived } from '../../types';
import { DinicoFormButton } from './dinico/DinicoFormButton';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { groupedReceiptData } from './dinico/formData';
import { formatCurrencyAmount } from '../../utils/currency';
import { PaymentWithholdingFields } from './PaymentWithholdingFields';
import { WITHHOLDING_METHOD, computeWithholding, emptyWithholding, isWithholdingActive, parseWithholdingPercent, splitWithheld, type WithholdingConfig } from '../../utils/paymentWithholding';

const round = (value: number) => Math.round(value * 100) / 100;
const fmt = (value: number, currency = 'NIO') => formatCurrencyAmount(Number.isFinite(value) ? value : 0, currency);
const today = () => new Date().toISOString().slice(0, 10);
const OPEN = new Set(['PENDING', 'PARTIAL', 'OVERDUE', 'CREDIT', 'ISSUED', 'SENT', 'UNPAID']);

/** Reparte un monto entre facturas, de la más antigua a la más nueva: salda cada una y deja la última parcial. */
export function allocateAcrossInvoices(total: number, balances: number[]): number[] {
  let left = round(total);
  return balances.map((balance) => {
    const applied = Math.max(0, Math.min(left, round(balance)));
    left = round(left - applied);
    return applied;
  });
}

/** Suma `offset` al número final de un consecutivo conservando ceros y prefijo: PAG-0099 + 1 → PAG-0100. */
export function nextReceiptNumber(base: string, offset: number): string {
  const match = /^(.*?)(\d+)$/.exec(base);
  if (!match || !offset) return base;
  return `${match[1]}${String(BigInt(match[2]) + BigInt(offset)).padStart(match[2].length, '0')}`;
}

/** Un mismo pago que cancela unas facturas y abona otras: se registra un cobro por cada factura, con el mismo método, banco y referencia. */
export function MultiInvoicePaymentDialog({ open, onOpenChange, customers, accountingRequired, onDone }: {
  open: boolean; onOpenChange: (open: boolean) => void; customers: Customer[]; accountingRequired: boolean; onDone: () => void;
}) {
  const [customerId, setCustomerId] = useState('');
  const customerGroups = useMemo(() => {
    const groups = new Map<string, Customer[]>();
    for (const customer of customers) {
      // Las sucursales de un mismo cliente comparten el nombre del encargado (p. ej. «CETSA J0310000313075»); solo cambia el nombre de la empresa.
      const key = `name:${String(customer.name || '').trim().toLowerCase()}`;
      groups.set(key, [...(groups.get(key) || []), customer]);
    }
    return [...groups.entries()].map(([key, members]) => ({ key, name: members[0].name, members })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }, [customers]);
  const groupMembers = useMemo(() => customerGroups.find((group) => group.key === customerId)?.members || [], [customerGroups, customerId]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(false);
  const { baseCurrency, exchangeRate: tenantRate } = useCurrency();
  const [currency, setCurrency] = useState('');
  const [payCurrencyChoice, setPayCurrencyChoice] = useState('');
  const [rate, setRate] = useState('');
  const [keepSurplus, setKeepSurplus] = useState(true);
  const [useFavor, setUseFavor] = useState(false);
  const [favorInput, setFavorInput] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  // Si quien cobra escribe el total recibido, no se marca ninguna factura sola ni se le cambia ese total al marcar.
  const [totalTyped, setTotalTyped] = useState(false);
  const [total, setTotal] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  // Cómo se aplica el pago a cada factura: «Cancela» (todo su saldo) o «Abona» (un monto). Un abono que no se escribió a mano toma lo que sobra del total recibido.
  const [modes, setModes] = useState<Record<string, 'FULL' | 'PARTIAL'>>({});
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [method, setMethod] = useState('TRANSFER');
  const [bankAccountId, setBankAccountId] = useState<string | undefined>();
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(today());
  const [restDate, setRestDate] = useState('');
  const [saving, setSaving] = useState(false);
  // Recibo recién registrado: al terminar se abre directo el formulario para imprimirlo (empresas con formatos DINICO).
  const [printedReceipt, setPrintedReceipt] = useState<{ rows: PaymentReceived[]; customerName: string } | null>(null);
  const [withholding, setWithholding] = useState<WithholdingConfig>(emptyWithholding());
  // Número del recibo: se propone el siguiente de la serie y quien puede cambiar números lo edita aquí (igual que en un pago simple).
  const { user, canPerform } = useAuth();
  const salesSettings = useSalesGeneralSettings();
  const autoOpenReceiptForm = salesSettings.data?.autoOpenReceiptForm !== false;
  const typeReceiptNumber = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const canTypeReceiptNumber = typeReceiptNumber && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  const [receiptNumber, setReceiptNumber] = useState('');
  const [suggestedReceiptNumber, setSuggestedReceiptNumber] = useState('');
  const receiptAvailability = useDocumentNumberAvailability({ mode: 'create', kind: 'payments' }, receiptNumber, open && canTypeReceiptNumber);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setReceiptNumber(''); setSuggestedReceiptNumber('');
    void paymentsService.getDocumentNumbers()
      .then((series) => {
        const next = series.find((item) => item.prefix === 'PAG')?.nextNumber;
        if (!alive || !next) return;
        const value = String(next).toUpperCase();
        setSuggestedReceiptNumber(value);
        setReceiptNumber(value);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [open]);

  // Cada vez que se abre el pago empieza limpio: no arrastra la referencia, el cliente ni los montos del anterior.
  useEffect(() => {
    if (!open) return;
    setCustomerId(''); setReference(''); setRestDate(''); setAmounts({}); setModes({}); setManual({}); setTotal(''); setTotalTyped(false); setInvoiceSearch(''); setDate(today()); setUseFavor(false); setFavorInput(''); setWithholding(emptyWithholding());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  useEffect(() => {
    if (!open || !customerId) { setInvoices([]); return; }
    let live = true;
    setLoading(true);
    Promise.all(groupMembers.map((member) => invoicesService.getAll({ customerId: member.id, page: 1, pageSize: 200 } as any)))
      .then((results) => {
        if (!live) return;
        const list = results.flatMap((result) => ((result as any)?.data || []) as Invoice[]);
        const pending = list.filter((invoice) => Number(invoice.balance) > 0.01 && OPEN.has(String(invoice.status).toUpperCase()))
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        setInvoices(pending);
        setInvoiceSearch('');
        setCurrency(String(pending[0]?.currency || ''));
        setAmounts({}); setModes({}); setManual({}); setTotal(''); setTotalTyped(false);
      })
      .catch(() => toast.error('No se pudieron cargar las facturas del cliente.'))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [open, customerId, groupMembers]);

  const currencies = useMemo(() => [...new Set(invoices.map((invoice) => String(invoice.currency)))], [invoices]);
  const shown = useMemo(() => invoices.filter((invoice) => String(invoice.currency) === currency), [invoices, currency]);
  // Moneda en que el cliente pagó (córdobas o dólares) y su tipo de cambio; los saldos se muestran convertidos a ella.
  const payCurrency = payCurrencyChoice || currency;
  const crossCurrency = Boolean(currency) && payCurrency !== currency;
  const rateNum = Number(rate) > 0 ? Number(rate) : Number(tenantRate) > 0 ? Number(tenantRate) : 0;
  const payCurrencies = useMemo(() => [...new Set([currency, String(baseCurrency), 'USD'].filter(Boolean))], [currency, baseCurrency]);
  const balancePay = (invoice: Invoice) => {
    const balance = Number(invoice.balance);
    if (!crossCurrency) return round(balance);
    if (!rateNum) return 0;
    return round(String(currency) === String(baseCurrency) ? balance / rateNum : balance * rateNum);
  };
  const searchText = invoiceSearch.trim().toLowerCase();
  const visibleInvoices = searchText
    ? shown.filter((invoice) => matchesDocumentNumber(invoice.number, searchText) || [ (invoice as any).customer?.name, (invoice as any).customer?.companyName, fmt(Number(invoice.balance), invoice.currency), String(invoice.date).slice(0, 10)].some((value) => String(value || '').toLowerCase().includes(searchText)))
    : shown;
  const applied = shown.map((invoice) => ({ invoice, amount: round(Number(amounts[invoice.id] || 0)) })).filter((row) => row.amount > 0);
  const appliedTotal = round(applied.reduce((sum, row) => sum + row.amount, 0));
  // Retención del cliente: cada factura se salda completa con lo aplicado; la retención es su porcentaje y el resto es dinero.
  const withholdingOn = isWithholdingActive(withholding) && method !== 'CUSTOMER_BALANCE';
  const withholdingPct = withholdingOn ? parseWithholdingPercent(withholding)! : 0;
  const withheldOf = (amount: number) => (withholdingOn ? round(amount * withholdingPct / 100) : 0);
  const withheldTotal = round(applied.reduce((sum, row) => sum + withheldOf(row.amount), 0));
  // «Deducido»: el total escrito es dinero ya neto; lo que salda las facturas es ese total más la retención.
  const grossFromTotal = (value: number) => (withholdingOn ? computeWithholding(value, withholding).applied : value);
  const totalFromApplied = (value: number, cfg: WithholdingConfig = withholding) => (isWithholdingActive(cfg) && method !== 'CUSTOMER_BALANCE' && cfg.mode === 'DEDUCTED' ? round(value - round(value * parseWithholdingPercent(cfg)! / 100)) : value);
  const withholdingInvalid = withholding.enabled && method !== 'CUSTOMER_BALANCE' && !withholdingOn;
  // Con «Excedente de cobros como anticipo» activo, lo que pase del saldo de una factura queda como anticipo del cliente en el mismo recibo.
  const excessAsAdvance = salesSettings.data?.excessPaymentAsAdvance === true;
  const overBalance = excessAsAdvance ? undefined : applied.find((row) => row.amount > balancePay(row.invoice) + 0.01);
  // Saldo a favor de cada cliente del grupo, en la moneda del pago (hacia abajo para no pasar de lo disponible).
  const favorOf = (id: string) => {
    const base = getCustomerFavorAmount(groupMembers.find((member) => member.id === id));
    const value = payCurrency === String(baseCurrency) ? base : rateNum ? base / rateNum : 0;
    return Math.floor(value * 100 + 1e-6) / 100;
  };
  const customerOf = (invoice: Invoice) => String((invoice as any).customerId || customerId);
  const favorAvailable = round(groupMembers.reduce((sum, member) => sum + favorOf(member.id), 0));
  const favorMax = round([...new Set(applied.map((row) => customerOf(row.invoice)))].reduce((sum, id) => sum + Math.min(favorOf(id), applied.filter((row) => customerOf(row.invoice) === id).reduce((value, row) => value + row.amount, 0)), 0));
  const favorUsed = useFavor && method !== 'CUSTOMER_BALANCE' ? round(Math.min(favorInput === '' ? favorMax : Math.max(0, Number(favorInput) || 0), favorMax)) : 0;
  const moneyTotal = round(Math.max(0, appliedTotal - favorUsed - withheldTotal));
  const comparableTotal = withholdingOn && withholding.mode === 'DEDUCTED' ? round(appliedTotal - withheldTotal) : appliedTotal;
  const surplus = total && Number(total) > 0 ? round(Number(total) - comparableTotal + (totalTyped ? favorUsed : 0)) : 0;
  const advanceAmount = keepSurplus && surplus > 0.005 && method !== 'CUSTOMER_BALANCE' ? surplus : 0;
  const rateMissing = crossCurrency && !rateNum;
  const bankMethod = isBankPaymentMethod(method, true);
  const missingReference = requiresPaymentReference(method) && !reference.trim();
  const missingBank = accountingRequired && bankMethod && !bankAccountId;

  // Reparte el total recibido: las que «Cancelan» toman su saldo y los abonos sin monto escrito a mano se quedan con lo que sobra.
  const withAuto = (next: Record<string, string>, nextModes: Record<string, 'FULL' | 'PARTIAL'>, nextManual: Record<string, boolean>, totalValue: string) => {
    if (!(Number(totalValue) > 0)) return next;
    const result = { ...next };
    const ids = shown.map((invoice) => invoice.id).filter((id) => id in result);
    const fixed = ids.filter((id) => nextModes[id] === 'FULL' || nextManual[id]);
    const auto = ids.filter((id) => !fixed.includes(id));
    if (!auto.length) return result;
    const balanceOf = (id: string) => balancePay(shown.find((invoice) => invoice.id === id)!);
    let left = round(grossFromTotal(Number(totalValue)) - fixed.reduce((sum, id) => sum + (Number(result[id]) || 0), 0));
    for (const id of auto) {
      const value = Math.max(0, Math.min(left, balanceOf(id)));
      result[id] = String(round(value));
      left = round(left - value);
    }
    return result;
  };

  const typeTotal = (value: string) => {
    setTotal(value);
    setTotalTyped(Boolean(value));
    setAmounts((current) => withAuto(current, modes, manual, value));
  };

  const changeMode = (invoice: Invoice, mode: 'FULL' | 'PARTIAL') => {
    const nextModes = { ...modes, [invoice.id]: mode };
    const nextManual = { ...manual, [invoice.id]: false };
    const next = { ...amounts, [invoice.id]: String(balancePay(invoice)) };
    const result = mode === 'FULL' || !(Number(total) > 0) ? next : withAuto(next, nextModes, nextManual, total);
    setModes(nextModes); setManual(nextManual); setAmounts(result);
    if (!totalTyped) setTotal(String(totalFromApplied(round(Object.values(result).reduce((sum, value) => sum + (Number(value) || 0), 0)))));
  };

  const typeAmount = (invoice: Invoice, value: string) => {
    const typed = round(Number(value) || 0);
    setManual({ ...manual, [invoice.id]: true });
    setModes({ ...modes, [invoice.id]: typed >= balancePay(invoice) - 0.01 ? 'FULL' : 'PARTIAL' });
    setAmounts({ ...amounts, [invoice.id]: value });
  };

  // Marcar una factura aplica todo su saldo (o lo que reste del total recibido); desmarcarla la quita.
  const toggle = (invoice: Invoice, checked: boolean) => {
    const next = { ...amounts };
    if (!checked) { delete next[invoice.id]; setModes((current) => { const copy = { ...current }; delete copy[invoice.id]; return copy; }); setManual((current) => ({ ...current, [invoice.id]: false })); }
    else {
      const balance = balancePay(invoice);
      const used = round(Object.entries(next).reduce((sum, [id, value]) => sum + (id === invoice.id ? 0 : Number(value) || 0), 0));
      const remaining = total ? round(grossFromTotal(Number(total)) - used) : balance;
      const value = Math.max(0, Math.min(balance, remaining > 0 ? remaining : balance));
      next[invoice.id] = String(value);
      setModes((current) => ({ ...current, [invoice.id]: value >= balance - 0.01 ? 'FULL' : 'PARTIAL' }));
      setManual((current) => ({ ...current, [invoice.id]: false }));
    }
    setAmounts(next);
    if (!totalTyped) setTotal(String(totalFromApplied(round(Object.values(next).reduce((sum, value) => sum + (Number(value) || 0), 0)))));
  };

  // Al cambiar la retención, el total que se propone (si no lo escribieron) se recalcula con lo ya aplicado.
  const changeWithholding = (next: WithholdingConfig) => {
    setWithholding(next);
    if (!totalTyped) setTotal(appliedTotal > 0 ? String(totalFromApplied(appliedTotal, next)) : '');
  };

  const submit = async () => {
    if ((!applied.length && !(advanceAmount > 0)) || overBalance || missingReference || missingBank || rateMissing || withholdingInvalid) return;
    if (receiptAvailability.active && !receiptAvailability.data?.available) { toast.error('Comprueba la disponibilidad del número de recibo.'); return; }
    setSaving(true);
    try {
      const note = `(${applied.map((row) => row.invoice.number).join(', ')})`;
      // El saldo a favor cubre primero las facturas (cada una con el de su cliente); el resto se cobra con el método elegido.
      let favorLeft = favorUsed;
      const favorPool: Record<string, number> = {};
      const lines: any[] = applied.flatMap(({ invoice, amount }) => {
        const partial = amount < balancePay(invoice) - 0.01;
        const owner = customerOf(invoice);
        favorPool[owner] ??= favorOf(owner);
        const withheld = withheldOf(amount);
        const fromFavor = round(Math.max(0, Math.min(favorLeft, favorPool[owner], amount - withheld)));
        favorLeft = round(favorLeft - fromFavor);
        favorPool[owner] = round(favorPool[owner] - fromFavor);
        const line = {
          customerId: (invoice as any).customerId || customerId, invoiceId: invoice.id, date: new Date(`${date}T12:00:00`).toISOString(), amount, currency: payCurrency,
          exchangeRate: crossCurrency ? rateNum : Number(invoice.exchangeRate || 1), method, bankAccountId: bankMethod ? bankAccountId : undefined,
          reference: reference.trim() || undefined, notes: `Pago a varias facturas ${note}`,
          dueDate: partial && restDate ? new Date(`${restDate}T12:00:00`).toISOString() : undefined,
          // Si el usuario eligió la fecha del saldo restante, esa decisión confirma el aplazamiento del plazo pactado.
          ...(partial && restDate ? { creditTermOverrideConfirmed: true } : {}),
        };
        const rest = round(amount - withheld - fromFavor);
        return [
          ...(fromFavor > 0 ? [{ ...line, amount: fromFavor, method: 'CUSTOMER_BALANCE', bankAccountId: undefined, reference: undefined }] : []),
          ...(rest > 0 ? [{ ...line, amount: rest }] : []),
          // La retención salda su parte de la factura sin mover caja ni banco.
          // Una línea por tipo de retención (DGI / IMI), cada una con su porcentaje y su cuenta contable.
          ...splitWithheld(withheld, withholding).map((part) => ({ ...line, amount: part.amount, method: WITHHOLDING_METHOD, withholdingPercent: part.percent, withholdingKind: part.kind, bankAccountId: undefined, reference: undefined })),
        ];
      });
      if (advanceAmount > 0) {
        // Lo que sobra del recibo queda como anticipo (saldo a favor) del cliente, con la misma moneda, método y referencia.
        lines.push({
          customerId: (applied[0]?.invoice as any)?.customerId || (invoices[0] as any)?.customerId || groupMembers[0]?.id || customerId, date: new Date(`${date}T12:00:00`).toISOString(), amount: advanceAmount, currency: payCurrency,
          exchangeRate: payCurrency === String(baseCurrency) ? 1 : (crossCurrency ? rateNum : Number(applied[0]?.invoice.exchangeRate || rateNum || 1)), method, bankAccountId: bankMethod ? bankAccountId : undefined,
          reference: reference.trim() || undefined, notes: applied.length ? `Anticipo del pago a varias facturas ${note}` : 'Anticipo del cliente (saldo a favor)',
        });
      }
      // Un recibo es un solo número: todos los cobros (una factura cada uno, más el anticipo) quedan con ese mismo número, sin sufijos.
      // El servidor los une en un mismo recibo; aquí solo se indica el número de la primera línea (o lo asigna la serie).
      const typed = (receiptNumber.trim() || suggestedReceiptNumber).toUpperCase();
      if (canTypeReceiptNumber && typed && (lines.length > 1 || typed !== suggestedReceiptNumber)) lines[0].number = typed;
      // Un solo envío: o se registran todos los cobros del recibo o no queda ninguno.
      const created = await paymentsService.createBatch(lines);
      const createdRows = (Array.isArray(created) ? created : []).filter(Boolean);
      if (createdRows.length) {
        const groupName = customerGroups.find((group) => group.key === customerId)?.name;
        setPrintedReceipt({ rows: createdRows, customerName: groupName || createdRows[0]?.customer?.name || '' });
      }
      toast.success(applied.length ? `Pago registrado en ${applied.length} factura${applied.length === 1 ? "" : "s"}${advanceAmount > 0 ? " y anticipo por el sobrante" : ""}.` : "Anticipo registrado como saldo a favor del cliente.");
      setReference(''); setRestDate(''); setAmounts({}); setTotal(''); setTotalTyped(false);
      onDone(); onOpenChange(false);
    } catch (error: any) {
      onDone();
      const message = error?.response?.data?.message || error?.message || 'No se pudo registrar el pago.';
      toast.error(`No se registró ningún pago. ${Array.isArray(message) ? message.join(' · ') : message}`);
    } finally { setSaving(false); }
  };

  return (
    <>
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="!h-[100dvh] !max-h-[100dvh] !w-screen !max-w-none !rounded-none overflow-y-auto px-6 sm:px-10">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="size-4" />Un pago a varias facturas</DialogTitle>
          <DialogDescription>Marque las facturas que paga (se aplica todo su saldo) o escriba lo recibido y se reparte de la más antigua a la más nueva; puede ajustar cada monto. Todas quedan en un solo recibo con el mismo número. En cada factura elija si el pago la «Cancela» o solo «Abona» (si no escribe el abono, toma lo que sobra del total recibido). Si el cliente dejó un pago a favor (anticipo), elija el método «Saldo a favor» para aplicarlo a las facturas con la fecha que indique.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-xs font-semibold md:col-span-2">Cliente
            <Combobox value={customerId} onChange={setCustomerId} placeholder="Elija el cliente…" searchPlaceholder="Buscar cliente por nombre o RUC…" ariaLabel="Cliente" className="mt-1 h-9" options={customerGroups.map((group) => ({ value: group.key, label: `${group.name}${group.members.length > 1 ? ` (${group.members.length} sucursales)` : ''}` }))} />
          </label>
          <label className="text-xs font-semibold">Fecha del pago<DateField value={date} onChange={setDate} className="mt-1 h-9" /></label>
        </div>
        {loading && <p className="text-sm text-muted-foreground">Buscando facturas pendientes…</p>}
        {customerId && !loading && !invoices.length && <p className="text-sm text-muted-foreground">Este cliente no tiene facturas con saldo pendiente.</p>}
        {invoices.length > 0 && <>
          <div className="grid gap-3 md:grid-cols-4">
            {currencies.length > 1 && <label className="text-xs font-semibold">Moneda<NativeSelect value={currency} onChange={(event) => { setCurrency(event.target.value); setPayCurrencyChoice(''); setAmounts({}); setTotal(''); setTotalTyped(false); }} className="mt-1 h-9">{currencies.map((code) => <option key={code} value={code}>{code}</option>)}</NativeSelect></label>}
            <label className="text-xs font-semibold">Moneda del pago<NativeSelect value={payCurrency} onChange={(event) => { setPayCurrencyChoice(event.target.value); if (event.target.value !== currency && !rate) setRate(String(tenantRate || '')); setAmounts({}); setTotal(''); setTotalTyped(false); }} className="mt-1 h-9">{payCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}</NativeSelect></label>
            {crossCurrency && <label className="text-xs font-semibold">Tipo de cambio<Input type="number" min="0" step="0.0001" value={rate || String(tenantRate || '')} onChange={(event) => { setRate(event.target.value); setAmounts({}); setTotal(''); setTotalTyped(false); }} className="mt-1 h-9" /></label>}
            <label className="text-xs font-semibold">Total recibido ({payCurrency})<Input type="number" min="0" step="0.01" value={totalTyped || !favorUsed ? total : String(moneyTotal)} onChange={(event) => typeTotal(event.target.value)} className="mt-1 h-9"  currencyPrecision/>{Number(total) > 0 && <span className="mt-0.5 block text-[11px] font-bold tabular-nums text-primary">{fmt(totalTyped || !favorUsed ? Number(total) : moneyTotal, payCurrency)}</span>}</label>
            <label className="text-xs font-semibold">Método<NativeSelect value={method} onChange={(event) => setMethod(event.target.value)} className="mt-1 h-9">{['CASH', 'TRANSFER', 'CHECK', 'CARD', 'CUSTOMER_BALANCE'].map((code) => <option key={code} value={code}>{paymentMethodLabel(code)}</option>)}</NativeSelect></label>
            {requiresPaymentReference(method) && <label className="text-xs font-semibold">Referencia o N.º de cheque<Input value={reference} onChange={(event) => setReference(event.target.value)} className="mt-1 h-9" /></label>}
          </div>
          {method !== 'CUSTOMER_BALANCE' && <PaymentWithholdingFields value={withholding} onChange={changeWithholding} entered={withholding.mode === 'DEDUCTED' ? Number(total) || 0 : appliedTotal} currency={payCurrency} disabled={saving} idPrefix="multi-withholding" />}
          {(canTypeReceiptNumber || suggestedReceiptNumber) && (
            <div className="text-xs font-semibold">
              <p>Número de recibo</p>
              {canTypeReceiptNumber ? (
                <Input
                  value={receiptNumber}
                  onChange={(event) => setReceiptNumber(event.target.value.toUpperCase().replace(/[^A-Z0-9/-]/g, ''))}
                  onBlur={() => { if (!receiptNumber.trim() && suggestedReceiptNumber) setReceiptNumber(suggestedReceiptNumber); }}
                  placeholder={suggestedReceiptNumber || 'Automático'}
                  maxLength={30}
                  disabled={saving}
                  aria-label="Número del recibo"
                  className="mt-1 h-9 max-w-xs font-mono font-bold uppercase"
                />
              ) : <p className="mt-1 font-mono text-sm font-black">{suggestedReceiptNumber}</p>}
              {canTypeReceiptNumber && <NumberAvailabilityFeedback check={receiptAvailability} />}
              <p className="mt-1 text-[10px] font-normal text-muted-foreground">
                {applied.length > 1 ? 'Todas las facturas quedan en un solo recibo con este mismo número. ' : ''}
                {canTypeReceiptNumber ? 'Puede editarlo; se valida que no esté usado ni vetado. Si lo deja vacío vuelve el siguiente de la serie.' : 'Se asigna automáticamente al registrar.'}
              </p>
            </div>
          )}
          {favorAvailable > 0.01 && method !== 'CUSTOMER_BALANCE' && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-bold">
                <input type="checkbox" checked={useFavor} onChange={(event) => { setUseFavor(event.target.checked); setFavorInput(''); }} />
                Usar saldo a favor · disponible {fmt(favorAvailable, payCurrency)}
              </label>
              {useFavor && (<>
                <Input type="number" min="0" step="0.01" max={favorMax} value={favorInput === '' ? String(favorUsed || '') : favorInput} onChange={(event) => setFavorInput(Number(event.target.value) > favorMax ? String(favorMax) : event.target.value)} className="h-8 w-32" aria-label="Monto de saldo a favor" />
                <span className="text-muted-foreground">{payCurrency} · máximo {fmt(favorMax, payCurrency)} · a cobrar con {paymentMethodLabel(method)}: <b>{fmt(moneyTotal, payCurrency)}</b></span>
              </>)}
            </div>
          )}
          {bankMethod && <BankAccountSelect currency={payCurrency} allowUnlinked={!accountingRequired} required={accountingRequired} endpoint="/bank-accounts/payment-options" value={bankAccountId} onChange={setBankAccountId} label={accountingRequired ? 'Banco global de destino' : 'Banco destino (opcional)'} />}
          <Input value={invoiceSearch} onChange={(event) => setInvoiceSearch(event.target.value)} placeholder="Buscar factura por número, cliente, fecha o monto…" aria-label="Buscar factura" className="h-9" />
          <div className="max-h-[calc(100dvh-26rem)] min-h-[16rem] max-w-full overflow-auto rounded-xl border border-border/60">
            <Table bare responsiveCards={false} copyableCells={false} className="w-full text-xs">
              <thead className="bg-muted/50"><tr>{['', 'Factura', 'Fecha', `Saldo (${payCurrency})`, 'Tipo', 'Aplicar', 'Queda'].map((label) => <th key={label} className="px-3 py-2 text-left font-bold">{label}</th>)}</tr></thead>
              <tbody>{visibleInvoices.map((invoice) => {
                const value = round(Number(amounts[invoice.id] || 0));
                const balanceHere = balancePay(invoice);
                const left = round(balanceHere - value);
                return (
                  <tr key={invoice.id} className="border-t border-border/40">
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Aplicar a ${invoice.number}`} checked={value > 0} onChange={(event) => toggle(invoice, event.target.checked)} /></td>
                    <td className="px-3 py-2 font-bold">{invoice.number}{groupMembers.length > 1 && <span className="block text-[10px] font-semibold text-muted-foreground">{String((invoice as any).customer?.companyName || (invoice as any).customer?.name || '')}</span>}</td><td className="px-3 py-2">{String(invoice.date).slice(0, 10).split('-').reverse().join('/')}</td>
                    <td className="px-3 py-2 tabular-nums">{fmt(balanceHere, payCurrency)}{crossCurrency && <span className="block text-[10px] text-muted-foreground">{fmt(Number(invoice.balance), currency)}</span>}</td>
                    <td className="px-3 py-2"><NativeSelect value={value > 0 ? (modes[invoice.id] || (left <= 0.01 ? 'FULL' : 'PARTIAL')) : ''} disabled={value <= 0} onChange={(event) => changeMode(invoice, event.target.value as 'FULL' | 'PARTIAL')} className="h-8 w-28" aria-label={`Tipo de aplicación a ${invoice.number}`}>{value <= 0 && <option value="">—</option>}<option value="FULL">Cancela</option><option value="PARTIAL">Abona</option></NativeSelect></td>
                    <td className="px-3 py-2"><Input type="number" min="0" step="0.01" value={amounts[invoice.id] || ''} onChange={(event) => typeAmount(invoice, event.target.value)} className="h-8 w-28" aria-label={`Monto a aplicar a ${invoice.number}`}  currencyPrecision/></td>
                    <td className={`px-3 py-2 tabular-nums font-bold ${left < -0.01 ? 'text-destructive' : value > 0 && left <= 0.01 ? 'text-success' : ''}`}>{value > 0 && left <= 0.01 ? 'Cancela' : fmt(left, payCurrency)}</td>
                  </tr>
                );
              })}</tbody>
            </Table>
            {visibleInvoices.length === 0 && <p className="px-3 py-6 text-center text-xs text-muted-foreground">Ninguna factura coincide con «{invoiceSearch}».</p>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>Aplicado a facturas: <b>{fmt(appliedTotal, payCurrency)}</b>{withholdingOn && withheldTotal > 0 && <span className="ml-3 font-semibold text-amber-600 dark:text-amber-400">Retención {withholdingPct}%: − {fmt(withheldTotal, payCurrency)}</span>}{withholdingOn && withheldTotal > 0 && <span className="ml-3 font-semibold text-emerald-600 dark:text-emerald-400">Cobrado (recibes): {fmt(round(appliedTotal - withheldTotal), payCurrency)}</span>}{surplus > 0.005 && method !== 'CUSTOMER_BALANCE' ? <label className="ml-3 inline-flex items-center gap-1 font-semibold text-primary"><input type="checkbox" checked={keepSurplus} onChange={(event) => setKeepSurplus(event.target.checked)} /> Sobran {fmt(surplus, payCurrency)}: dejar como saldo a favor del cliente</label> : surplus < -0.01 ? <span className="ml-2 text-destructive">Faltan {fmt(Math.abs(surplus), payCurrency)} por repartir</span> : null}</span>
            {applied.some((row) => row.amount < balancePay(row.invoice) - 0.01) && <label className="flex items-center gap-2 font-semibold">Fecha para cancelar el saldo restante (opcional: sin fecha se conserva la de la factura)<DateField value={restDate} onChange={setRestDate} className="h-8" placeholder="Fecha de la factura" /></label>}
          </div>
          {overBalance && <p className="text-xs text-destructive">El monto de la factura {overBalance.invoice.number} supera su saldo.</p>}
        </>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cerrar</Button>
          <Button type="button" onClick={() => void submit()} disabled={saving || (receiptAvailability.active && !receiptAvailability.data?.available) || (!applied.length && !(advanceAmount > 0)) || Boolean(overBalance) || missingReference || missingBank || rateMissing || withholdingInvalid}>{saving ? 'Registrando…' : (applied.length ? `Registrar pago en ${applied.length} factura${applied.length === 1 ? '' : 's'}${advanceAmount > 0 ? ' + anticipo' : ''}` : 'Registrar como saldo a favor (anticipo)')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
      {printedReceipt && (
        <DinicoFormButton
          key={printedReceipt.rows[0]?.id}
          kind="receipt"
          autoOpen={autoOpenReceiptForm}
          hideTrigger
          onDialogClosed={() => setPrintedReceipt(null)}
          data={groupedReceiptData(printedReceipt.rows[0], printedReceipt.rows, printedReceipt.customerName, String(baseCurrency))}
        />
      )}
    </>
  );
}
