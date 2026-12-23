import { matchesDocumentNumber } from './purchaseLinks';
import { useMemo, useState } from 'react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { DateField } from '../ui/DateField';
import { BankAccountSelect } from '../ui/BankAccountSelect';
import { NativeSelect } from '../organizacion/OrgBits';
import { toast } from '@/app/services/toast';
import { paymentsService } from '../../services/ventas.service';
import { isBankPaymentMethod, paymentMethodLabel, requiresPaymentReference } from '../../utils/paymentMethods';
import { useCurrency } from '../../contexts/CurrencyContext';
import { getCustomerFavorAmount } from '../../utils/customerBalance';
import type { Customer, Invoice, PaymentReceived } from '../../types';
import { DinicoFormButton } from './dinico/DinicoFormButton';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { groupedReceiptData } from './dinico/formData';
import { formatCurrencyAmount } from '../../utils/currency';
import { PaymentWithholdingFields } from './PaymentWithholdingFields';
import { cn } from '../ui/utils';
import { WITHHOLDING_METHOD, computeWithholding, emptyWithholding, isWithholdingActive, parseWithholdingPercent, splitWithheld, type WithholdingConfig } from '../../utils/paymentWithholding';
import { favorTerms } from '../../utils/favorTerminology';
import { CustomerCouponRow } from './CustomerCouponRow';

const round = (value: number) => Math.round(value * 100) / 100;
const fmt = (value: number, currency = 'NIO') => formatCurrencyAmount(Number.isFinite(value) ? value : 0, currency);
const shortDate = (value: unknown) => String(value || '').slice(0, 10).split('-').reverse().join('/');

/** Reparte un monto entre facturas, de la más antigua a la más nueva: salda cada una y deja la última parcial. */
export function allocateAcrossInvoices(total: number, balances: number[]): number[] {
  let left = round(total);
  return balances.map((balance) => {
    const applied = Math.max(0, Math.min(left, round(balance)));
    left = round(left - applied);
    return applied;
  });
}

type Mode = 'FULL' | 'PARTIAL';

/** Una nota de débito pendiente entra al reparto como un documento más, que siempre se paga completo. */
const isDebitNote = (invoice: Invoice) => Boolean((invoice as any).debitNoteId);
export function debitNoteAsDocument(note: { id: string; number: string; customerId: string; date: string; amount: number; currency: string }): Invoice {
  return { id: note.id, debitNoteId: note.id, number: `ND ${note.number}`, customerId: note.customerId, date: note.date, total: note.amount, balance: note.amount, currency: note.currency, exchangeRate: 1 } as unknown as Invoice;
}

/**
 * Un mismo pago que cancela unas facturas y abona otras: se registra un cobro por cada factura, con el mismo método, banco y referencia.
 * Vive dentro de «Registrar pago»: con una factura marcada se usa el formulario normal y con dos o más se activa este reparto.
 */
export function useMultiInvoicePayment({ invoices, groupMembers, customerId, customerName, date, accountingRequired, receiptNumber, suggestedReceiptNumber, canTypeReceiptNumber, numberBlocked, onDone }: {
  receiptNumber: string; suggestedReceiptNumber: string; canTypeReceiptNumber: boolean; numberBlocked: boolean; invoices: Invoice[]; groupMembers: Customer[]; customerId: string; customerName: string; date: string; accountingRequired: boolean; onDone: (ok: boolean) => void;
}) {
  const { baseCurrency, exchangeRate: tenantRate } = useCurrency();
  const [currency, setCurrency] = useState('');
  const [payCurrencyChoice, setPayCurrencyChoice] = useState('');
  const [rate, setRate] = useState('');
  const [keepSurplus, setKeepSurplus] = useState(true);
  const [useFavor, setUseFavor] = useState(false);
  const [favorInput, setFavorInput] = useState('');
  // Si quien cobra escribe el total recibido, no se le cambia ese total al marcar facturas.
  const [totalTyped, setTotalTyped] = useState(false);
  const [total, setTotal] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  // Cómo se aplica el pago a cada factura: «Cancela» (todo su saldo) o «Abona» (un monto). Un abono que no se escribió a mano toma lo que sobra del total recibido.
  const [modes, setModes] = useState<Record<string, Mode>>({});
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [method, setMethod] = useState('TRANSFER');
  const [bankAccountId, setBankAccountId] = useState<string | undefined>();
  const [reference, setReference] = useState('');
  const [restDate, setRestDate] = useState('');
  const [saving, setSaving] = useState(false);
  // Recibo recién registrado: al terminar se abre directo el formulario para imprimirlo (empresas con formatos DINICO).
  const [printedReceipt, setPrintedReceipt] = useState<{ rows: PaymentReceived[]; customerName: string } | null>(null);
  const [withholding, setWithholding] = useState<WithholdingConfig>(emptyWithholding());
  const salesSettings = useSalesGeneralSettings();
  const autoOpenReceiptForm = salesSettings.data?.autoOpenReceiptForm !== false;
  const pending = useMemo(() => invoices.filter((invoice) => Number(invoice.balance) > 0.01)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [invoices]);
  // Las facturas pueden estar en distintas monedas: cada una se convierte a la moneda en que pagó el cliente.
  const shown = pending;
  // Moneda en que el cliente pagó (córdobas o dólares) y su tipo de cambio; los saldos se muestran convertidos a ella.
  const payCurrency = payCurrencyChoice || currency;
  const rateNum = Number(rate) > 0 ? Number(rate) : Number(tenantRate) > 0 ? Number(tenantRate) : 0;
  const payCurrencies = useMemo(() => [...new Set([currency, ...pending.map((invoice) => String(invoice.currency)), String(baseCurrency), 'USD'].filter(Boolean))], [currency, pending, baseCurrency]);
  const balanceIn = (invoice: Invoice, payCur: string, rateValue: number) => {
    const balance = Number(invoice.balance);
    if (String(invoice.currency) === payCur) return round(balance);
    if (!rateValue) return 0;
    return round(String(invoice.currency) === String(baseCurrency) ? balance / rateValue : balance * rateValue);
  };
  const balancePay = (invoice: Invoice) => balanceIn(invoice, payCurrency, rateNum);
  const isCross = (invoice: Invoice) => String(invoice.currency) !== payCurrency;
  const applied = shown.map((invoice) => ({ invoice, amount: round(Number(amounts[invoice.id] || 0)) })).filter((row) => row.amount > 0);
  const selectedIds = applied.map((row) => row.invoice.id);
  const hasDebitNote = applied.some((row) => isDebitNote(row.invoice));
  // Con una nota de débito marcada el recibo se arma aquí, aunque sea el único documento.
  const active = selectedIds.length >= 2 || hasDebitNote;
  const invoiceRows = applied.filter((row) => !isDebitNote(row.invoice));
  const crossCurrency = applied.some((row) => isCross(row.invoice));
  const appliedTotal = round(applied.reduce((sum, row) => sum + row.amount, 0));
  // Retención del cliente: cada factura se salda completa con lo aplicado; la retención es su porcentaje y el resto es dinero.
  const withholdingOn = isWithholdingActive(withholding) && method !== 'CUSTOMER_BALANCE';
  const withholdingPct = withholdingOn ? parseWithholdingPercent(withholding)! : 0;
  const withheldOf = (amount: number) => (withholdingOn ? round(amount * withholdingPct / 100) : 0);
  const withheldTotal = round(invoiceRows.reduce((sum, row) => sum + withheldOf(row.amount), 0));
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
  const favorMax = round([...new Set(invoiceRows.map((row) => customerOf(row.invoice)))].reduce((sum, id) => sum + Math.min(favorOf(id), invoiceRows.filter((row) => customerOf(row.invoice) === id).reduce((value, row) => value + row.amount, 0)), 0));
  const favorUsed = useFavor && method !== 'CUSTOMER_BALANCE' ? round(Math.min(favorInput === '' ? favorMax : Math.max(0, Number(favorInput) || 0), favorMax)) : 0;
  const moneyTotal = round(Math.max(0, appliedTotal - favorUsed - withheldTotal));
  const comparableTotal = withholdingOn && withholding.mode === 'DEDUCTED' ? round(appliedTotal - withheldTotal) : appliedTotal;
  const surplus = total && Number(total) > 0 ? round(Number(total) - comparableTotal + (totalTyped ? favorUsed : 0)) : 0;
  const advanceAmount = keepSurplus && surplus > 0.005 && method !== 'CUSTOMER_BALANCE' ? surplus : 0;
  const rateMissing = crossCurrency && !rateNum;
  const bankMethod = isBankPaymentMethod(method, true);
  const missingReference = requiresPaymentReference(method) && !reference.trim();
  const missingBank = accountingRequired && bankMethod && !bankAccountId;
  // Las notas de débito se pagan con dinero: ni saldo a favor ni retención.
  const debitNoteWithFavor = hasDebitNote && method === 'CUSTOMER_BALANCE';

  // Reparte el total recibido: las que «Cancelan» toman su saldo y los abonos sin monto escrito a mano se quedan con lo que sobra.
  const withAuto = (next: Record<string, string>, nextModes: Record<string, Mode>, nextManual: Record<string, boolean>, totalValue: string) => {
    if (!(Number(totalValue) > 0)) return next;
    const result = { ...next };
    const ids = shown.map((invoice) => invoice.id).filter((id) => id in result);
    const fixed = ids.filter((id) => nextModes[id] === 'FULL' || nextManual[id] || isDebitNote(shown.find((invoice) => invoice.id === id)!));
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

  const changeMode = (invoice: Invoice, mode: Mode) => {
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
      const value = isDebitNote(invoice) ? balance : Math.max(0, Math.min(balance, remaining > 0 ? remaining : balance));
      next[invoice.id] = String(value);
      setModes((current) => ({ ...current, [invoice.id]: value >= balance - 0.01 ? 'FULL' : 'PARTIAL' }));
      setManual((current) => ({ ...current, [invoice.id]: false }));
    }
    setAmounts(next);
    if (!totalTyped) setTotal(String(totalFromApplied(round(Object.values(next).reduce((sum, value) => sum + (Number(value) || 0), 0)))));
  };

  /**
   * Pasa de una factura al reparto: las facturas dadas quedan marcadas en la moneda de la primera.
   * Si quien cobra ya había escrito un monto, ese monto se conserva como total recibido y se reparte de la más antigua
   * a la más nueva; sin monto escrito, cada factura toma todo su saldo.
   */
  const start = (first: Invoice[], typed?: { amount: number; currency: string; method?: string; reference?: string }, carry?: { method?: string; bankAccountId?: string; reference?: string; currency?: string }) => {
    if (!first.length) return;
    const keptCurrency = typed?.currency || (carry?.bankAccountId ? carry.currency : '');
    const nextCurrency = String(keptCurrency || first[0].currency);
    const tenantRateNum = Number(tenantRate) > 0 ? Number(tenantRate) : 0;
    const next: Record<string, string> = {};
    const nextModes: Record<string, Mode> = {};
    let used = 0;
    for (const invoice of first) {
      const balance = balanceIn(invoice, nextCurrency, tenantRateNum);
      const remaining = typed ? round(typed.amount - used) : balance;
      // Sin nada por repartir la factura queda marcada con su saldo completo y se avisa cuánto falta, como al marcarla a mano.
      const value = isDebitNote(invoice) ? balance : Math.max(0, Math.min(balance, remaining > 0 ? remaining : balance));
      next[invoice.id] = String(value);
      nextModes[invoice.id] = value >= balance - 0.01 ? 'FULL' : 'PARTIAL';
      used = round(used + value);
    }
    setCurrency(String(first[0].currency)); setPayCurrencyChoice(keptCurrency ? nextCurrency : ''); setRate('');
    setAmounts(next); setModes(nextModes); setManual({});
    // Lo ya elegido en el pago de una factura (método, banco, referencia) no se pierde al marcar la segunda.
    if (carry?.method && ['CASH', 'TRANSFER', 'CHECK', 'CARD', 'CUSTOMER_BALANCE'].includes(carry.method)) setMethod(carry.method);
    setBankAccountId(carry?.bankAccountId);
    if (carry?.reference) setReference(carry.reference);
    if (typed) {
      setTotalTyped(true);
      setTotal(String(typed.amount));
    } else {
      setTotalTyped(false);
      setTotal(String(totalFromApplied(round(Object.values(next).reduce((sum, value) => sum + (Number(value) || 0), 0)))));
    }
  };

  const reset = () => {
    setCurrency(''); setPayCurrencyChoice(''); setRate(''); setAmounts({}); setModes({}); setManual({}); setTotal(''); setTotalTyped(false);
    setReference(''); setRestDate(''); setUseFavor(false); setFavorInput(''); setKeepSurplus(true); setWithholding(emptyWithholding()); setBankAccountId(undefined);
  };

  // Al cambiar la moneda del pago o el tipo de cambio se vuelven a calcular los saldos de las facturas marcadas, sin desmarcarlas.
  const reallocate = (payCur: string, rateValue: number) => {
    const next: Record<string, string> = {};
    const nextModes: Record<string, Mode> = {};
    for (const invoice of applied.map((row) => row.invoice)) { next[invoice.id] = String(balanceIn(invoice, payCur, rateValue)); nextModes[invoice.id] = 'FULL'; }
    setAmounts(next); setModes(nextModes); setManual({}); setTotalTyped(false);
    setTotal(String(totalFromApplied(round(Object.values(next).reduce((sum, value) => sum + (Number(value) || 0), 0)))));
  };
  const changePayCurrency = (code: string) => { setPayCurrencyChoice(code); reallocate(code, rateNum); };
  const changeRate = (value: string) => { setRate(value); reallocate(payCurrency, Number(value) > 0 ? Number(value) : Number(tenantRate) > 0 ? Number(tenantRate) : 0); };

  // Al cambiar la retención, el total que se propone (si no lo escribieron) se recalcula con lo ya aplicado.
  const changeWithholding = (next: WithholdingConfig) => {
    setWithholding(next);
    if (!totalTyped) setTotal(appliedTotal > 0 ? String(totalFromApplied(appliedTotal, next)) : '');
  };

  const canSubmit = !saving && !numberBlocked
    && (applied.length > 0 || advanceAmount > 0) && !overBalance && !missingReference && !missingBank && !rateMissing && !withholdingInvalid && !debitNoteWithFavor;

  const submit = async () => {
    if (!canSubmit) return;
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
        const debitNoteId = isDebitNote(invoice) ? invoice.id : undefined;
        const withheld = debitNoteId ? 0 : withheldOf(amount);
        const fromFavor = debitNoteId ? 0 : round(Math.max(0, Math.min(favorLeft, favorPool[owner], amount - withheld)));
        favorLeft = round(favorLeft - fromFavor);
        favorPool[owner] = round(favorPool[owner] - fromFavor);
        const line = {
          customerId: (invoice as any).customerId || customerId, ...(debitNoteId ? { debitNoteId } : { invoiceId: invoice.id }), date: new Date(`${date}T12:00:00`).toISOString(), amount, currency: payCurrency,
          exchangeRate: isCross(invoice) ? rateNum : Number(invoice.exchangeRate || 1), method, bankAccountId: bankMethod ? bankAccountId : undefined,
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
      const typed = (receiptNumber.trim() || suggestedReceiptNumber).toUpperCase();
      if (canTypeReceiptNumber && typed && (lines.length > 1 || typed !== suggestedReceiptNumber)) lines[0].number = typed;
      // Un solo envío: o se registran todos los cobros del recibo o no queda ninguno.
      const created = await paymentsService.createBatch(lines);
      const createdRows = (Array.isArray(created) ? created : []).filter(Boolean);
      if (createdRows.length) setPrintedReceipt({ rows: createdRows, customerName: customerName || createdRows[0]?.customer?.name || '' });
      toast.success(applied.length ? `Pago registrado en ${applied.length} documento${applied.length === 1 ? '' : 's'}${advanceAmount > 0 ? ' y ${favorTerms().term} por el sobrante' : ''}.` : favorTerms().Term + ' registrado para el cliente.');
      reset();
      onDone(true);
    } catch (error: any) {
      onDone(false);
      const message = error?.response?.data?.message || error?.message || 'No se pudo registrar el pago.';
      toast.error(`No se registró ningún pago. ${Array.isArray(message) ? message.join(' · ') : message}`);
    } finally { setSaving(false); }
  };

  return {
    couponCustomerIds: [...new Set([customerId, ...groupMembers.map((member) => member.id)].filter(Boolean))],
    pending, shown, currency, payCurrency, payCurrencies, crossCurrency, isCross, rate, rateNum, tenantRate, changeRate, changePayCurrency,
    selectedIds, active, hasDebitNote, debitNoteWithFavor, applied, appliedTotal, withholding, withholdingOn, withholdingPct, withheldTotal, changeWithholding, overBalance,
    favorAvailable, favorMax, favorUsed, useFavor, setUseFavor, favorInput, setFavorInput, moneyTotal, surplus, advanceAmount, keepSurplus, setKeepSurplus,
    total, totalTyped, typeTotal, method, setMethod, bankMethod, bankAccountId, setBankAccountId, reference, setReference, restDate, setRestDate,
    amounts, saving, canSubmit, submit, accountingRequired, balancePay, changeMode, typeAmount, toggle, start, reset, modes, setTotal, setTotalTyped,
    printedReceipt, setPrintedReceipt, autoOpenReceiptForm, baseCurrency,
  };
}

export type MultiInvoiceState = ReturnType<typeof useMultiInvoicePayment>;

/** Columna izquierda: facturas pendientes del cliente. Una marcada = pago normal; varias = el reparto aparece en cada fila. */
export function InvoicePickList({ m, invoices, singleId, onToggle, showSede, disabled }: {
  m: MultiInvoiceState; invoices: Invoice[]; singleId: string; onToggle: (invoice: Invoice, checked: boolean) => void; showSede: boolean; disabled?: boolean;
}) {
  const { formatConvertedAmount } = useCurrency();
  const [search, setSearch] = useState('');
  const multi = m.active;
  const pendingList = useMemo(() => invoices.filter((invoice) => Number(invoice.balance) > 0.01)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()), [invoices]);
  const text = search.trim().toLowerCase();
  const visible = text
    ? pendingList.filter((invoice) => matchesDocumentNumber(invoice.number, text) || [(invoice as any).customer?.name, (invoice as any).customer?.companyName, fmt(Number(invoice.balance), invoice.currency), String(invoice.date).slice(0, 10)].some((value) => String(value || '').toLowerCase().includes(text)))
    : pendingList;
  if (!pendingList.length) return <p className="text-xs text-muted-foreground">Este cliente no tiene facturas ni notas de débito pendientes.</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar factura por número, fecha o monto…" aria-label="Buscar factura" className="h-9 min-w-0 flex-1 text-xs" />
      </div>
      <div className="max-h-[28rem] min-w-0 space-y-1.5 overflow-y-auto overflow-x-hidden pr-1">
        {visible.map((invoice) => {
          const checked = multi ? m.selectedIds.includes(invoice.id) : singleId === invoice.id;
          const debitNote = isDebitNote(invoice);
          const cross = multi && checked && m.isCross(invoice);
          const amount = Number(m.applied.find((row) => row.invoice.id === invoice.id)?.amount || 0);
          const balanceHere = m.balancePay(invoice);
          const left = round(balanceHere - amount);
          return (
            <div key={invoice.id} className={cn('rounded-xl border p-2.5 transition-colors', checked ? 'border-primary/40 bg-primary/[0.05]' : 'border-border/60 bg-background/70')}>
              <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                <input type="checkbox" className="size-4 shrink-0" aria-label={`Aplicar a ${invoice.number}`} checked={checked} disabled={disabled} onChange={(event) => onToggle(invoice, event.target.checked)} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="truncate text-xs font-black">{invoice.number}{debitNote && <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-[9px] font-black uppercase text-amber-700 dark:text-amber-300">Nota de débito</span>}{showSede && <span className="ml-2 text-[10px] font-semibold text-muted-foreground">{String((invoice as any).customer?.companyName || (invoice as any).customer?.name || '')}</span>}</p>
                  <p className="text-[10px] text-muted-foreground">{shortDate(invoice.date)} · saldo {formatConvertedAmount(Number(invoice.balance), String(invoice.currency), Number(invoice.exchangeRate || 1))}{cross && <> · se cobra como {fmt(balanceHere, m.payCurrency)}</>}</p>
                </div>
                {multi && checked && debitNote && (
                  <span className="text-[11px] font-bold tabular-nums text-success">Se paga completa · {fmt(amount, m.payCurrency)}</span>
                )}
                {multi && checked && !debitNote && (
                  <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
                    <NativeSelect value={m.modes[invoice.id] || (left <= 0.01 ? 'FULL' : 'PARTIAL')} onChange={(event) => m.changeMode(invoice, event.target.value as Mode)} className="h-8 w-28 max-w-full" aria-label={`Tipo de aplicación a ${invoice.number}`}>
                      <option value="FULL">Cancela</option><option value="PARTIAL">Abona</option>
                    </NativeSelect>
                    <Input type="number" min="0" step="0.01" value={m.amounts[invoice.id] ?? ''} onChange={(event) => m.typeAmount(invoice, event.target.value)} className="h-8 w-28 max-w-full tabular-nums" aria-label={`Monto a aplicar a ${invoice.number}`} currencyPrecision />
                    <span className={cn('w-24 text-right text-[11px] font-bold tabular-nums', left < -0.01 ? 'text-destructive' : left <= 0.01 ? 'text-success' : 'text-muted-foreground')}>{left <= 0.01 && left >= -0.01 ? 'Cancela' : fmt(left, m.payCurrency)}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {visible.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Ninguna factura coincide con «{search}».</p>}
      </div>
      {multi && m.applied.some((row) => !isDebitNote(row.invoice) && row.amount < m.balancePay(row.invoice) - 0.01) && (
        <label className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">Fecha para cancelar el saldo restante (opcional: sin fecha se conserva la de la factura)
          <DateField value={m.restDate} onChange={m.setRestDate} className="h-8" placeholder="Fecha de la factura" />
        </label>
      )}
      {m.overBalance && <p role="alert" className="text-xs text-destructive">El monto de la factura {m.overBalance.invoice.number} supera su saldo.</p>}
    </div>
  );
}

/** Columna derecha cuando hay varias facturas marcadas: el recibo único con su método, retención, saldo a favor y anticipo. */
export function MultiInvoiceReceiptPanel({ m }: { m: MultiInvoiceState }) {
  const count = m.applied.length;
  return (
    <div className="space-y-4" data-testid="multi-invoice-receipt">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold">Moneda del pago<NativeSelect value={m.payCurrency} onChange={(event) => m.changePayCurrency(event.target.value)} className="mt-1 h-9">{m.payCurrencies.map((code) => <option key={code} value={code}>{code}</option>)}</NativeSelect></label>
        {m.crossCurrency && <label className="text-xs font-semibold">Tipo de cambio<Input type="number" min="0" step="0.0001" value={m.rate || String(m.tenantRate || '')} onChange={(event) => m.changeRate(event.target.value)} className="mt-1 h-9" /></label>}
        <label className="text-xs font-semibold">Total recibido ({m.payCurrency})<Input type="number" min="0" step="0.01" value={m.totalTyped || !m.useFavor ? m.total : String(m.moneyTotal)} onChange={(event) => m.typeTotal(event.target.value)} className="mt-1 h-9" currencyPrecision />{Number(m.total) > 0 && <span className="mt-0.5 block text-[11px] font-bold tabular-nums text-primary">{fmt(m.totalTyped || !m.useFavor ? Number(m.total) : m.moneyTotal, m.payCurrency)}</span>}</label>
        <label className="text-xs font-semibold">Método<NativeSelect value={m.method} onChange={(event) => m.setMethod(event.target.value)} className="mt-1 h-9">{['CASH', 'TRANSFER', 'CHECK', 'CARD', 'CUSTOMER_BALANCE'].map((code) => <option key={code} value={code}>{paymentMethodLabel(code)}</option>)}</NativeSelect></label>
        {requiresPaymentReference(m.method) && <label className="text-xs font-semibold sm:col-span-2">Referencia o N.º de cheque<Input value={m.reference} onChange={(event) => m.setReference(event.target.value)} className="mt-1 h-9" /></label>}
      </div>
      {m.bankMethod && <BankAccountSelect currency={m.payCurrency} allowUnlinked={!m.accountingRequired} required={m.accountingRequired} endpoint="/bank-accounts/payment-options" value={m.bankAccountId} onChange={m.setBankAccountId} label={m.accountingRequired ? 'Banco global de destino' : 'Banco destino (opcional)'} />}
      {m.method !== 'CUSTOMER_BALANCE' && <PaymentWithholdingFields value={m.withholding} onChange={m.changeWithholding} entered={m.withholding.mode === 'DEDUCTED' ? Number(m.total) || 0 : m.appliedTotal} currency={m.payCurrency} disabled={m.saving} idPrefix="multi-withholding" />}
      {m.couponCustomerIds.map((id) => <CustomerCouponRow key={id} customerId={id} hint={`Para usarlos marca «Usar ${favorTerms().term}».`} />)}
      {m.favorAvailable > 0.01 && m.method !== 'CUSTOMER_BALANCE' && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3 text-xs">
          <label className="flex cursor-pointer items-center gap-2 font-bold">
            <input type="checkbox" checked={m.useFavor} onChange={(event) => { m.setUseFavor(event.target.checked); m.setFavorInput(''); }} />
            Usar {favorTerms().term} · disponible {fmt(m.favorAvailable, m.payCurrency)}
          </label>
          {m.useFavor && (<>
            <Input type="number" min="0" step="0.01" max={m.favorMax} value={m.favorInput === '' ? String(m.favorUsed || '') : m.favorInput} onChange={(event) => m.setFavorInput(Number(event.target.value) > m.favorMax ? String(m.favorMax) : event.target.value)} className="h-8 w-32" aria-label={`Monto de ${favorTerms().term}`} />
            <span className="text-muted-foreground">{m.payCurrency} · máximo {fmt(m.favorMax, m.payCurrency)} · a cobrar con {paymentMethodLabel(m.method)}: <b>{fmt(m.moneyTotal, m.payCurrency)}</b></span>
          </>)}
        </div>
      )}
      <div className="space-y-1 rounded-xl border border-primary/25 bg-primary/[0.04] p-3 text-xs">
        <div className="flex justify-between"><span>Recibido</span><b className="tabular-nums">{fmt(Number(m.total) || 0, m.payCurrency)}</b></div>
        <div className="flex justify-between"><span>Aplicado a {count} documento{count === 1 ? '' : 's'}</span><b className="tabular-nums">{fmt(m.appliedTotal, m.payCurrency)}</b></div>
        {m.withholdingOn && m.withheldTotal > 0 && <div className="flex justify-between font-semibold text-amber-600 dark:text-amber-400"><span>Retención {m.withholdingPct}%</span><b className="tabular-nums">− {fmt(m.withheldTotal, m.payCurrency)}</b></div>}
        {m.surplus > 0.005 && m.method !== 'CUSTOMER_BALANCE'
          ? <label className="flex flex-wrap items-center justify-between gap-2 font-semibold text-emerald-700 dark:text-emerald-300"><span className="flex items-center gap-2"><input type="checkbox" checked={m.keepSurplus} onChange={(event) => m.setKeepSurplus(event.target.checked)} /> Sobrante: dejar como {favorTerms().term} del cliente</span><b className="tabular-nums">{fmt(m.surplus, m.payCurrency)}</b></label>
          : m.surplus < -0.01 ? <div className="flex justify-between font-semibold text-destructive"><span>Faltan por repartir</span><b className="tabular-nums">{fmt(Math.abs(m.surplus), m.payCurrency)}</b></div> : null}
      </div>
      {m.debitNoteWithFavor && <p role="alert" className="text-xs text-destructive">Una nota de débito se paga con efectivo, transferencia, cheque o tarjeta.</p>}
      <Button type="button" className="w-full rounded-xl font-black uppercase text-[10px] tracking-widest" onClick={() => void m.submit()} disabled={!m.canSubmit}>
        {m.saving ? 'Registrando…' : (count ? `Registrar pago en ${count} documento${count === 1 ? '' : 's'}${m.advanceAmount > 0 ? ' + ${favorTerms().term}' : ''}` : 'Registrar como ' + favorTerms().term)}
      </Button>
    </div>
  );
}

/** Abre el formulario de impresión del recibo que acaba de registrarse (empresas con formatos DINICO). */
export function MultiInvoiceReceiptPrint({ m }: { m: MultiInvoiceState }) {
  if (!m.printedReceipt) return null;
  return (
    <DinicoFormButton
      key={m.printedReceipt.rows[0]?.id}
      kind="receipt"
      autoOpen={m.autoOpenReceiptForm}
      hideTrigger
      onDialogClosed={() => m.setPrintedReceipt(null)}
      data={groupedReceiptData(m.printedReceipt.rows[0], m.printedReceipt.rows, m.printedReceipt.customerName, String(m.baseCurrency))}
    />
  );
}
