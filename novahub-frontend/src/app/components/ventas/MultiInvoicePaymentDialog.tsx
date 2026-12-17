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
import type { Customer, Invoice } from '../../types';
import { formatCurrencyAmount } from '../../utils/currency';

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
  const [method, setMethod] = useState('TRANSFER');
  const [bankAccountId, setBankAccountId] = useState<string | undefined>();
  const [reference, setReference] = useState('');
  const [date, setDate] = useState(today());
  const [restDate, setRestDate] = useState('');
  const [saving, setSaving] = useState(false);
  // Número del recibo: se propone el siguiente de la serie y quien puede cambiar números lo edita aquí (igual que en un pago simple).
  const { user, canPerform } = useAuth();
  const typeReceiptNumber = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const canTypeReceiptNumber = typeReceiptNumber && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  const [receiptNumber, setReceiptNumber] = useState('');
  const [suggestedReceiptNumber, setSuggestedReceiptNumber] = useState('');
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
    setCustomerId(''); setReference(''); setRestDate(''); setAmounts({}); setTotal(''); setTotalTyped(false); setInvoiceSearch(''); setDate(today()); setUseFavor(false); setFavorInput('');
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
        setAmounts({}); setTotal(''); setTotalTyped(false);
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
    ? shown.filter((invoice) => [invoice.number, (invoice as any).customer?.name, (invoice as any).customer?.companyName, fmt(Number(invoice.balance), invoice.currency), String(invoice.date).slice(0, 10)].some((value) => String(value || '').toLowerCase().includes(searchText)))
    : shown;
  const applied = shown.map((invoice) => ({ invoice, amount: round(Number(amounts[invoice.id] || 0)) })).filter((row) => row.amount > 0);
  const appliedTotal = round(applied.reduce((sum, row) => sum + row.amount, 0));
  const overBalance = applied.find((row) => row.amount > balancePay(row.invoice) + 0.01);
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
  const moneyTotal = round(Math.max(0, appliedTotal - favorUsed));
  const surplus = total && Number(total) > 0 ? round(Number(total) - appliedTotal + (totalTyped ? favorUsed : 0)) : 0;
  const advanceAmount = keepSurplus && surplus > 0.005 && method !== 'CUSTOMER_BALANCE' ? surplus : 0;
  const rateMissing = crossCurrency && !rateNum;
  const bankMethod = isBankPaymentMethod(method, true);
  const missingReference = requiresPaymentReference(method) && !reference.trim();
  const missingBank = accountingRequired && bankMethod && !bankAccountId;

  const typeTotal = (value: string) => {
    setTotal(value);
    setTotalTyped(Boolean(value));
  };

  // Marcar una factura aplica todo su saldo (o lo que reste del total recibido); desmarcarla la quita.
  const toggle = (invoice: Invoice, checked: boolean) => {
    const next = { ...amounts };
    if (!checked) delete next[invoice.id];
    else {
      const balance = balancePay(invoice);
      const used = round(Object.entries(next).reduce((sum, [id, value]) => sum + (id === invoice.id ? 0 : Number(value) || 0), 0));
      const remaining = total ? round(Number(total) - used) : balance;
      next[invoice.id] = String(Math.max(0, Math.min(balance, remaining > 0 ? remaining : balance)));
    }
    setAmounts(next);
    if (!totalTyped) setTotal(String(round(Object.values(next).reduce((sum, value) => sum + (Number(value) || 0), 0))));
  };

  const submit = async () => {
    if ((!applied.length && !(advanceAmount > 0)) || overBalance || missingReference || missingBank || rateMissing) return;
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
        const fromFavor = round(Math.max(0, Math.min(favorLeft, favorPool[owner], amount)));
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
        const rest = round(amount - fromFavor);
        return [
          ...(fromFavor > 0 ? [{ ...line, amount: fromFavor, method: 'CUSTOMER_BALANCE', bankAccountId: undefined, reference: undefined }] : []),
          ...(rest > 0 ? [{ ...line, amount: rest }] : []),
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
      // Un recibo es un solo número: la primera factura lo toma y las demás llevan el mismo con sufijo (31800, 31800-2, 31800-3),
      // como se ven los recibos del sistema anterior. Con una sola factura se respeta el número tal cual (o lo asigna la serie).
      const typed = (receiptNumber.trim() || suggestedReceiptNumber).toUpperCase();
      if (canTypeReceiptNumber && typed) {
        if (lines.length > 1) lines.forEach((line, index) => { line.number = index === 0 ? typed : `${typed}-${index + 1}`; });
        else if (typed !== suggestedReceiptNumber) lines[0].number = typed;
      }
      // Un solo envío: o se registran todos los cobros del recibo o no queda ninguno.
      await paymentsService.createBatch(lines);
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
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="!h-[100dvh] !max-h-[100dvh] !w-screen !max-w-none !rounded-none overflow-y-auto px-6 sm:px-10">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="size-4" />Un pago a varias facturas</DialogTitle>
          <DialogDescription>Marque las facturas que paga (se aplica todo su saldo) o escriba lo recibido y se reparte de la más antigua a la más nueva; puede ajustar cada monto. Cada factura queda con su propio recibo. Si el cliente dejó un pago a favor (anticipo), elija el método «Saldo a favor» para aplicarlo a las facturas con la fecha que indique.</DialogDescription>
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
          {(canTypeReceiptNumber || suggestedReceiptNumber) && (
            <div className="text-xs font-semibold">
              <p>{applied.length > 1 ? 'Número del primer recibo' : 'Número de recibo'}</p>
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
              <p className="mt-1 text-[10px] font-normal text-muted-foreground">
                {applied.length > 1 ? 'Todas las facturas van en un solo recibo con este número (por dentro cada una guarda un sufijo para ser única, pero no se muestra). ' : ''}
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
              <thead className="bg-muted/50"><tr>{['', 'Factura', 'Fecha', `Saldo (${payCurrency})`, 'Aplicar', 'Queda'].map((label) => <th key={label} className="px-3 py-2 text-left font-bold">{label}</th>)}</tr></thead>
              <tbody>{visibleInvoices.map((invoice) => {
                const value = round(Number(amounts[invoice.id] || 0));
                const balanceHere = balancePay(invoice);
                const left = round(balanceHere - value);
                return (
                  <tr key={invoice.id} className="border-t border-border/40">
                    <td className="px-3 py-2"><input type="checkbox" aria-label={`Aplicar a ${invoice.number}`} checked={value > 0} onChange={(event) => toggle(invoice, event.target.checked)} /></td>
                    <td className="px-3 py-2 font-bold">{invoice.number}{groupMembers.length > 1 && <span className="block text-[10px] font-semibold text-muted-foreground">{String((invoice as any).customer?.companyName || (invoice as any).customer?.name || '')}</span>}</td><td className="px-3 py-2">{String(invoice.date).slice(0, 10).split('-').reverse().join('/')}</td>
                    <td className="px-3 py-2 tabular-nums">{fmt(balanceHere, payCurrency)}{crossCurrency && <span className="block text-[10px] text-muted-foreground">{fmt(Number(invoice.balance), currency)}</span>}</td>
                    <td className="px-3 py-2"><Input type="number" min="0" step="0.01" value={amounts[invoice.id] || ''} onChange={(event) => setAmounts({ ...amounts, [invoice.id]: event.target.value })} className="h-8 w-28" aria-label={`Monto a aplicar a ${invoice.number}`}  currencyPrecision/></td>
                    <td className={`px-3 py-2 tabular-nums font-bold ${left < -0.01 ? 'text-destructive' : value > 0 && left <= 0.01 ? 'text-success' : ''}`}>{value > 0 && left <= 0.01 ? 'Cancela' : fmt(left, payCurrency)}</td>
                  </tr>
                );
              })}</tbody>
            </Table>
            {visibleInvoices.length === 0 && <p className="px-3 py-6 text-center text-xs text-muted-foreground">Ninguna factura coincide con «{invoiceSearch}».</p>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span>Aplicado: <b>{fmt(appliedTotal, payCurrency)}</b>{surplus > 0.005 && method !== 'CUSTOMER_BALANCE' ? <label className="ml-3 inline-flex items-center gap-1 font-semibold text-primary"><input type="checkbox" checked={keepSurplus} onChange={(event) => setKeepSurplus(event.target.checked)} /> Sobran {fmt(surplus, payCurrency)}: dejar como saldo a favor del cliente</label> : surplus < -0.01 ? <span className="ml-2 text-destructive">Faltan {fmt(Math.abs(surplus), payCurrency)} por repartir</span> : null}</span>
            {applied.some((row) => row.amount < balancePay(row.invoice) - 0.01) && <label className="flex items-center gap-2 font-semibold">Fecha para cancelar el saldo restante (opcional: sin fecha se conserva la de la factura)<DateField value={restDate} onChange={setRestDate} className="h-8" placeholder="Fecha de la factura" /></label>}
          </div>
          {overBalance && <p className="text-xs text-destructive">El monto de la factura {overBalance.invoice.number} supera su saldo.</p>}
        </>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cerrar</Button>
          <Button type="button" onClick={() => void submit()} disabled={saving || (!applied.length && !(advanceAmount > 0)) || Boolean(overBalance) || missingReference || missingBank || rateMissing}>{saving ? 'Registrando…' : (applied.length ? `Registrar pago en ${applied.length} factura${applied.length === 1 ? '' : 's'}${advanceAmount > 0 ? ' + anticipo' : ''}` : 'Registrar como saldo a favor (anticipo)')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
