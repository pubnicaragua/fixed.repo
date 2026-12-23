import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { Card, CardContent } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Checkbox } from '../ui/checkbox';
import { Combobox } from '../ui/Combobox';
import { DateField } from '../ui/DateField';
import { Badge } from '../ui/badge';
import { Skeleton } from '../ui/skeleton';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useBranchScope } from '../../hooks/useBranchScope';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { getApiErrorMessage } from '../../services/api';
import { reconciliationsService, type CreateReconciliationPayload, type Reconciliation, type ReconciliationMode } from '../../services/ventas.service';
import { favorTerms } from '../../utils/favorTerminology';
import { planReconciliation, resolveAdvanceUses, type AdvanceUseMode } from '../../utils/reconciliationUses';
import { CustomerCouponRow } from './CustomerCouponRow';

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const today = () => new Date().toISOString().slice(0, 10);
const LABEL = 'mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground';
const GROUP = 'pt-1 text-[10px] font-black uppercase tracking-widest text-muted-foreground';
// La búsqueda ignora mayúsculas y separadores: «1,244,000» y «1244000» encuentran lo mismo.
const searchKey = (value: string) => value.toLowerCase().replace(/[\s,]/g, '');
const matches = (term: string, ...values: Array<string | number>) => !searchKey(term) || values.some((value) => searchKey(String(value)).includes(searchKey(term)));

// Del número mayor al menor. Los documentos se comparan por su número, lleven o no prefijo («PAG-31784» y «0031636»).
const documentSequence = (value: string) => Number(value.match(/\d+(?=\D*$)/)?.[0] || 0);
const byNumberDesc = (left: { number: string }, right: { number: string }) =>
  documentSequence(right.number) - documentSequence(left.number) || right.number.localeCompare(left.number, 'es', { numeric: true });

interface TargetState { mode: ReconciliationMode; amount: string }

export function NuevaConciliacionView({ customers, initialCustomerId, onCreated, onCancel }: {
  customers: Array<{ id: string; name?: string; companyName?: string | null; code?: string | null }>;
  initialCustomerId?: string;
  onCreated: (reconciliation: Reconciliation) => void;
  onCancel: () => void;
}) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { selectedBranchId } = useBranchScope();
  const { formatExplicitAmount, toBaseAmount, baseCurrency } = useCurrency();
  const settings = useSalesGeneralSettings();
  const allowCross = settings.data?.reconciliationAllowCrossCurrency !== false;

  const [customerId, setCustomerId] = useState(initialCustomerId || '');
  const [date, setDate] = useState(today());
  const [notes, setNotes] = useState('');
  const [advances, setAdvances] = useState<Record<string, string>>({});
  // Saldos cuyo monto se está escribiendo en la moneda base: guarda lo digitado; en `advances` queda el equivalente en la moneda del saldo.
  const [typedBase, setTypedBase] = useState<Record<string, string>>({});
  // Cómo se usa cada anticipo marcado; sin elegir nada es «Completo».
  const [useModes, setUseModes] = useState<Record<string, AdvanceUseMode>>({});
  const [otherUse, setOtherUse] = useState<string | null>(null);
  const [targets, setTargets] = useState<Record<string, TargetState>>({});
  const [saving, setSaving] = useState(false);
  const [advanceSearch, setAdvanceSearch] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  // La vista se monta de nuevo en cada apertura (ver ConciliacionView): arranca limpia y con su propia clave de idempotencia.
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  const candidates = useQuery({
    queryKey: ['sales', 'reconciliations', 'candidates', user?.tenantId, customerId, selectedBranchId || ''],
    queryFn: ({ signal }) => reconciliationsService.getCandidates(customerId, selectedBranchId || undefined, signal),
    enabled: Boolean(customerId),
    staleTime: 0,
  });
  const data = candidates.data;
  const nextNumber = useQuery({
    queryKey: ['sales', 'reconciliations', 'next-number', user?.tenantId],
    queryFn: ({ signal }) => reconciliationsService.getNextNumber(signal),
    staleTime: 0,
    retry: 2,
  });

  const changeCustomer = (value: string) => { setCustomerId(value); setAdvances({}); setTypedBase({}); setUseModes({}); setOtherUse(null); setTargets({}); setAdvanceSearch(''); setInvoiceSearch(''); idempotencyKey.current = crypto.randomUUID(); };

  const toBase = (amount: number, currency: string, rate: number) => round2(toBaseAmount(amount, currency as any, rate));

  const fromBase = (amount: number, currency: string, rate: number) => round2(currency === 'USD' ? amount / rate : amount * rate);
  // Para «El resto»: el centavo más cercano; solo sube uno si la factura quedaría corta.
  const coverFromBase = (base: number, currency: string, rate: number) => {
    const near = currency === baseCurrency ? round2(base) : fromBase(base, currency, rate);
    return toBase(near, currency, rate) >= base - 0.01 ? near : round2(near + 0.01);
  };
  const forgetTypedBase = (id: string) => setTypedBase((current) => { const next = { ...current }; delete next[id]; return next; });

  const summary = useMemo(() => {
    if (!data) return { uses: {} as Record<string, number>, originsBase: 0, targetsBase: 0, valid: false, problems: [] as string[], originCurrencies: new Set<string>(), targetCurrencies: new Set<string>() };
    const problems: string[] = [];
    let targetsBase = 0;
    const targetCurrencies = new Set<string>();
    for (const invoice of data.invoices) {
      const state = targets[invoice.id];
      if (!state) continue;
      const amount = state.mode === 'CANCEL' ? invoice.balance : Number(state.amount);
      if (!(amount > 0) || amount > invoice.balance + 0.005) problems.push(`Monto inválido en la factura ${invoice.number}.`);
      else { targetsBase += toBase(amount, invoice.currency, invoice.exchangeRate); targetCurrencies.add(invoice.currency); }
    }
    let originsBase = 0;
    const originCurrencies = new Set<string>();
    const selected = Object.keys(advances).flatMap((id) => data.advances.filter((advance) => advance.id === id));
    const uses = resolveAdvanceUses(selected.map((advance) => ({
      id: advance.id, available: advance.available, mode: useModes[advance.id] || 'FULL', typed: Number(advances[advance.id]),
      toBase: (amount: number) => toBase(amount, advance.currency, advance.exchangeRate),
      fromBase: (base: number) => coverFromBase(base, advance.currency, advance.exchangeRate),
    })), targetsBase, otherUse !== null ? Number(otherUse) || 0 : 0);
    for (const advance of selected) {
      const use = uses[advance.id];
      if (useModes[advance.id] === 'REST' && use === 0) continue;
      if (!(use > 0) || use > advance.available + 0.005) problems.push(`Monto inválido en el ${favorTerms().term} ${advance.number}.`);
      else { originsBase += toBase(use, advance.currency, advance.exchangeRate); originCurrencies.add(advance.currency); }
    }
    if (otherUse !== null) {
      const use = Number(otherUse);
      if (!(use > 0) || use > data.otherFavor.availableBase + 0.005) problems.push('Monto inválido en devoluciones / saldo de apertura.');
      else { originsBase += use; originCurrencies.add(data.baseCurrency); }
    }
    const maxRate = Math.max(1, ...data.advances.map((advance) => advance.exchangeRate), ...data.invoices.map((invoice) => invoice.exchangeRate));
    const tolerance = 0.01 + 0.005 * maxRate;
    if (!originCurrencies.size) problems.push('Selecciona al menos un ' + favorTerms().term + '.');
    if (!targetCurrencies.size) problems.push('Selecciona al menos una factura.');
    if (originsBase + tolerance < targetsBase) problems.push('Los saldos seleccionados no cubren el monto a aplicar.');
    if (!allowCross && new Set([...originCurrencies, ...targetCurrencies]).size > 1) problems.push('La empresa no permite conciliar entre monedas distintas.');
    return { uses, originsBase: round2(originsBase), targetsBase: round2(targetsBase), valid: problems.length === 0, problems, originCurrencies, targetCurrencies };
  }, [data, advances, useModes, otherUse, targets, allowCross, toBaseAmount]); // eslint-disable-line react-hooks/exhaustive-deps

  // El mismo orden del envío: completos y montos, otros saldos y «El resto» al final.
  const chosenIds = Object.keys(advances).filter((id) => summary.uses[id] > 0);
  const orderedIds = { fixed: chosenIds.filter((id) => useModes[id] !== 'REST'), rest: chosenIds.filter((id) => useModes[id] === 'REST') };
  const plan = (() => {
    if (!data || !summary.valid) return null;
    const source = (id: string) => {
      const advance = data.advances.find((item) => item.id === id)!;
      return { key: id, currency: advance.currency, rate: advance.exchangeRate || 1, use: summary.uses[id] };
    };
    return planReconciliation(
      [...orderedIds.fixed.map(source), ...(otherUse !== null ? [{ key: 'other', currency: data.baseCurrency, rate: 1, use: Number(otherUse) }] : []), ...orderedIds.rest.map(source)],
      data.invoices.filter((invoice) => targets[invoice.id]).map((invoice) => ({ currency: invoice.currency, rate: invoice.exchangeRate || 1, amount: targets[invoice.id].mode === 'CANCEL' ? invoice.balance : Number(targets[invoice.id].amount) })),
      data.baseCurrency,
    );
  })();
  // Los centavos de convertir entre monedas no son sobrante: se muestran como ajuste.
  const roundingBase = plan ? round2(summary.targetsBase - plan.totalBase) : 0;
  const isRounding = Math.abs(roundingBase) >= 0.01 && Math.abs(roundingBase) < 1;

  const submit = async () => {
    if (!data || !summary.valid || saving) return;
    const payload: CreateReconciliationPayload = {
      customerId: data.customer.id,
      date: new Date(`${date}T12:00:00`).toISOString(),
      notes: notes.trim() || undefined,
      branchId: selectedBranchId || undefined,
      origins: (() => {
        const line = (id: string) => ({ type: 'ADVANCE' as const, paymentId: id, amount: round2(summary.uses[id]) });
        return [
          ...orderedIds.fixed.map(line),
          ...(otherUse !== null ? [{ type: 'OTHER_FAVOR' as const, amount: round2(Number(otherUse)) }] : []),
          ...orderedIds.rest.map(line),
        ];
      })(),
      targets: data.invoices.filter((invoice) => targets[invoice.id]).map((invoice) => ({
        invoiceId: invoice.id, mode: targets[invoice.id].mode,
        ...(targets[invoice.id].mode === 'PARTIAL' ? { amount: round2(Number(targets[invoice.id].amount)) } : {}),
      })),
    };
    setSaving(true);
    try {
      const created = await reconciliationsService.create(payload, idempotencyKey.current);
      toast.success(`Conciliación ${created.number} registrada.`);
      await queryClient.invalidateQueries({ queryKey: ['sales'] });
      onCreated(created);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo registrar la conciliación.'));
    } finally {
      setSaving(false);
    }
  };

  const customerOptions = useMemo(() => customers.map((customer) => ({ value: customer.id, label: customer.name || customer.companyName || customer.id, description: customer.code || undefined })), [customers]);
  const diff = round2(summary.originsBase - summary.targetsBase);

  const sortedAdvances = [...(data?.advances || [])].sort(byNumberDesc);
  const sortedInvoices = [...(data?.invoices || [])].sort(byNumberDesc);
  const selectedAdvances = sortedAdvances.filter((advance) => advances[advance.id] !== undefined);
  const freeAdvances = sortedAdvances.filter((advance) => advances[advance.id] === undefined && matches(advanceSearch, advance.number, advance.available.toFixed(2)));
  const selectedInvoices = sortedInvoices.filter((invoice) => targets[invoice.id]);
  const freeInvoices = sortedInvoices.filter((invoice) => !targets[invoice.id] && matches(invoiceSearch, invoice.number, invoice.balance.toFixed(2), String(invoice.date).slice(0, 10)));
  const selectedOrigins = selectedAdvances.length + (otherUse !== null ? 1 : 0);

  const advanceRow = (advance: NonNullable<typeof data>['advances'][number]) => {
    const checked = advances[advance.id] !== undefined;
    return (
      <div key={advance.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${checked ? 'border-primary bg-primary/5' : 'border-border/60'}`}>
        <Checkbox checked={checked} onCheckedChange={(value) => setAdvances((current) => { const next = { ...current }; if (value) next[advance.id] = String(advance.available); else delete next[advance.id]; forgetTypedBase(advance.id); setUseModes((modes) => { const rest = { ...modes }; delete rest[advance.id]; return rest; }); return next; })} aria-label={`Usar ${favorTerms().term} ${advance.number}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black font-mono">{advance.number} <Badge variant="secondary" className="ml-1">{favorTerms().Term}</Badge></p>
          <p className="text-xs text-muted-foreground">Disponible {formatExplicitAmount(advance.available, advance.currency as any)}{advance.currency !== data!.baseCurrency && ` (${formatExplicitAmount(toBase(advance.available, advance.currency, advance.exchangeRate), data!.baseCurrency as any)}) · tasa ${advance.exchangeRate}`}</p>
        </div>
        {checked && (() => {
          const foreign = advance.currency !== data!.baseCurrency;
          const mode = useModes[advance.id] || 'FULL';
          const inBase = foreign && typedBase[advance.id] !== undefined;
          const planned = summary.uses[advance.id] || 0;
          const used = plan ? plan.used[advance.id] || 0 : planned;
          const money = (amount: number) => formatExplicitAmount(amount, advance.currency as any);
          return (
            <div className="flex min-w-0 max-w-full flex-col items-end gap-1">
              <div className="flex flex-wrap items-center justify-end gap-2 text-xs font-bold">Usar
                <select value={mode} onChange={(event) => {
                  const next = event.target.value as AdvanceUseMode;
                  // Al pasar a «Monto» se parte de lo que se estaba usando.
                  if (next === 'AMOUNT') { forgetTypedBase(advance.id); setAdvances((current) => ({ ...current, [advance.id]: String(planned || advance.available) })); }
                  setUseModes((current) => ({ ...current, [advance.id]: next }));
                }} className="h-9 rounded-lg border border-input bg-background px-2 text-xs font-bold" aria-label={`Cómo usar el ${favorTerms().term} ${advance.number}`}>
                  <option value="FULL">Completo</option>
                  <option value="REST">El resto</option>
                  <option value="AMOUNT">Monto</option>
                </select>
                {mode === 'AMOUNT' && (<>
                  <Input type="number" min="0" step="0.01" value={inBase ? typedBase[advance.id] : advances[advance.id]} onChange={(event) => {
                    const value = event.target.value;
                    if (inBase) setTypedBase((current) => ({ ...current, [advance.id]: value }));
                    setAdvances((current) => ({ ...current, [advance.id]: inBase && value !== '' ? String(fromBase(Number(value), advance.currency, advance.exchangeRate)) : value }));
                  }} className="h-9 w-40 text-right tabular-nums" aria-label={`Monto a usar del ${favorTerms().term} ${advance.number}`} />
                  {foreign ? (
                    <select value={inBase ? data!.baseCurrency : advance.currency} onChange={(event) => {
                      if (event.target.value === advance.currency) forgetTypedBase(advance.id);
                      else setTypedBase((current) => ({ ...current, [advance.id]: String(toBase(planned, advance.currency, advance.exchangeRate)) }));
                    }} className="h-9 rounded-lg border border-input bg-background px-2 text-xs font-bold" aria-label={`Moneda del monto del ${favorTerms().term} ${advance.number}`}>
                      <option value={advance.currency}>{advance.currency}</option>
                      <option value={data!.baseCurrency}>{data!.baseCurrency}</option>
                    </select>
                  ) : <span className="text-muted-foreground">{advance.currency}</span>}
                </>)}
              </div>
              <p className="text-right text-xs font-bold tabular-nums text-primary" data-testid="advance-use">{mode === 'REST' && used === 0
                ? (summary.targetsBase > 0 ? 'No hace falta: las facturas ya están cubiertas' : 'Marca las facturas para calcular el resto')
                : <>Se usa {money(used)}{foreign && ` (${formatExplicitAmount(toBase(used, advance.currency, advance.exchangeRate), data!.baseCurrency as any)})`}</>}</p>
              {planned - used > 0.011 && used > 0 && <p className="text-right text-[11px] text-muted-foreground">Las facturas no necesitan los {money(planned)} elegidos</p>}
              <p className="text-right text-[11px] tabular-nums text-muted-foreground">Le quedan {money(Math.max(0, round2(advance.available - used)))}</p>
            </div>
          );
        })()}
      </div>
    );
  };

  const otherRow = data && data.otherFavor.availableBase > 0.01 ? (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${otherUse !== null ? 'border-primary bg-primary/5' : 'border-border/60'}`}>
      <Checkbox checked={otherUse !== null} onCheckedChange={(value) => setOtherUse(value ? String(data.otherFavor.availableBase) : null)} aria-label="Usar devoluciones y saldo de apertura" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-black">Cupones, notas de crédito y saldo de apertura <Badge variant="secondary" className="ml-1">Otros</Badge></p>
        <p className="text-xs text-muted-foreground">Disponible {formatExplicitAmount(data.otherFavor.availableBase, data.baseCurrency as any)}</p>
      </div>
      {otherUse !== null && (
        <label className="flex items-center gap-2 text-xs font-bold">Usar
          <Input type="number" min="0" step="0.01" value={otherUse} onChange={(event) => setOtherUse(event.target.value)} className="h-9 w-32 text-right tabular-nums" aria-label="Monto a usar de notas de crédito y saldo de apertura" />
          <span className="text-muted-foreground">{data.baseCurrency}</span>
        </label>
      )}
    </div>
  ) : null;

  const invoiceRow = (invoice: NonNullable<typeof data>['invoices'][number]) => {
    const state = targets[invoice.id];
    return (
      <div key={invoice.id} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${state ? 'border-primary bg-primary/5' : 'border-border/60'}`}>
        <Checkbox checked={Boolean(state)} onCheckedChange={(value) => setTargets((current) => { const next = { ...current }; if (value) next[invoice.id] = { mode: 'CANCEL', amount: String(invoice.balance) }; else delete next[invoice.id]; return next; })} aria-label={`Aplicar a la factura ${invoice.number}`} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black font-mono">{invoice.number}</p>
          <p className="text-xs text-muted-foreground">Saldo {formatExplicitAmount(invoice.balance, invoice.currency as any)} de {formatExplicitAmount(invoice.total, invoice.currency as any)} · {String(invoice.date).slice(0, 10)}</p>
        </div>
        {state && (
          <div className="flex flex-wrap items-center gap-2">
            <select value={state.mode} onChange={(event) => setTargets((current) => ({ ...current, [invoice.id]: { mode: event.target.value as ReconciliationMode, amount: event.target.value === 'CANCEL' ? String(invoice.balance) : '' } }))} className="h-9 rounded-lg border border-input bg-background px-2 text-xs font-bold" aria-label={`Modo de aplicación de la factura ${invoice.number}`}>
              <option value="CANCEL">Cancelar</option>
              <option value="PARTIAL">Abonar</option>
            </select>
            {state.mode === 'PARTIAL' && (
              <Input type="number" min="0" step="0.01" value={state.amount} onChange={(event) => setTargets((current) => ({ ...current, [invoice.id]: { ...current[invoice.id], amount: event.target.value } }))} className="h-9 w-32 text-right tabular-nums" placeholder="Monto" aria-label={`Monto a abonar a la factura ${invoice.number}`} />
            )}
            <span className="text-xs text-muted-foreground">{invoice.currency}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in slide-in-from-right duration-300" data-tour="sales-form-title">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={onCancel} disabled={saving} className="rounded-full" aria-label="Volver a conciliaciones"><ChevronLeft className="size-5" /></Button>
          <div>
            <h2 className="nh-module-title">Nueva Conciliación</h2>
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground/40">Aplicar {favorTerms().terms} a facturas pendientes</p>
          </div>
        </div>
        <Button type="button" onClick={() => void submit()} disabled={!data || !summary.valid || saving} data-toolbar-role="primary" className="rounded-xl bg-primary px-6 text-[10px] font-black uppercase tracking-widest text-primary-foreground shadow-xl shadow-primary/20">
          {saving && <Loader2 className="mr-2 size-4 animate-spin" />}Confirmar conciliación
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="rounded-2xl border-border/50" data-tour="sales-form-data">
          <CardContent className="space-y-3 p-6">
            <p className="text-xs font-black uppercase tracking-widest text-muted-foreground">Información de la conciliación</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/[0.05] p-3 text-xs sm:col-span-2" data-testid="reconciliation-next-number">
                <span className="font-black uppercase tracking-widest text-muted-foreground">N° de conciliación</span>
                <span className="font-mono text-sm font-black text-primary">{nextNumber.data?.number || (nextNumber.isError ? 'Automático' : '…')}</span>
                <span className="w-full text-[10px] text-muted-foreground">Se asigna al confirmar la conciliación.</span>
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL}>Cliente</label>
                <Combobox value={customerId} onChange={changeCustomer} options={customerOptions} placeholder="Elija el cliente…" searchPlaceholder="Buscar cliente por nombre o código…" ariaLabel="Cliente" className="h-10" />
              </div>
              <div>
                <label className={LABEL}>Fecha</label>
                <DateField value={date} onChange={setDate} className="h-10 w-full" title="Fecha de la conciliación" />
              </div>
              <div>
                <label className={LABEL}>Notas (opcional)</label>
                <Input value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={500} placeholder="Motivo o referencia" className="h-10" />
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-border/50">
          <CardContent className="p-6">
            <p className="mb-3 text-xs font-black uppercase tracking-widest text-muted-foreground">Resumen</p>
            {data ? (
          <div className="text-xs" aria-live="polite" data-testid="reconciliation-summary">
            <div className="grid gap-2 sm:grid-cols-3">
              <div><p className={LABEL}>Saldos a usar ({baseCurrency})</p><p className="text-base font-black tabular-nums">{formatExplicitAmount(plan && isRounding ? plan.totalBase : summary.originsBase, baseCurrency as any)}</p></div>
              <div><p className={LABEL}>A aplicar a facturas ({baseCurrency})</p><p className="text-base font-black tabular-nums">{formatExplicitAmount(summary.targetsBase, baseCurrency as any)}</p></div>
              {isRounding
                ? <div data-testid="reconciliation-rounding"><p className={LABEL}>Ajuste por redondeo</p><p className="text-base font-black tabular-nums text-muted-foreground">{formatExplicitAmount(Math.abs(roundingBase), baseCurrency as any)}</p></div>
                : <div><p className={LABEL}>{diff >= 0 ? 'Sobrante sin usar' : 'Faltante'}</p><p className={`text-base font-black tabular-nums ${diff < -0.01 ? 'text-destructive' : 'text-emerald-600'}`}>{formatExplicitAmount(Math.abs(diff), baseCurrency as any)}</p></div>}
            </div>
            {isRounding && <p className="mt-2 text-muted-foreground">El ajuste son centavos de convertir entre monedas: no es un faltante ni un sobrante.</p>}
            <p className="mt-2 font-bold" data-testid="reconciliation-selected-count">{selectedInvoices.length} factura{selectedInvoices.length === 1 ? '' : 's'} seleccionada{selectedInvoices.length === 1 ? '' : 's'} de {sortedInvoices.length}</p>
            {summary.problems.length > 0 && (summary.originsBase > 0 || summary.targetsBase > 0) && <p role="alert" className="mt-2 text-destructive">{summary.problems[0]}</p>}
            <p className="mt-2 text-muted-foreground">Cada saldo se descuenta en su moneda y con la tasa con la que se ingresó; la factura se rebaja en la suya. El sobrante queda disponible.</p>
          </div>

            ) : <p className="text-sm text-muted-foreground">Elige un cliente para calcular el resumen.</p>}
          </CardContent>
        </Card>
      </div>

      {!customerId && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Elige un cliente para ver sus {favorTerms().terms} y facturas pendientes.</p>}
      {customerId && candidates.isPending && <div className="space-y-2"><Skeleton className="h-16 w-full" /><Skeleton className="h-16 w-full" /></div>}
      {customerId && candidates.isError && <p role="alert" className="text-sm text-destructive">{getApiErrorMessage(candidates.error, 'No se pudo cargar la información del cliente.')} <button type="button" className="underline" onClick={() => void candidates.refetch()}>Reintentar</button></p>}

      {data && (
        <div className="grid gap-4 lg:grid-cols-2">
              <Card className="rounded-2xl border-border/50"><CardContent className="space-y-2 p-6"><section aria-label={`${favorTerms().Terms}`} className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-widest">1 · {favorTerms().Terms}</h3>
                <Input type="search" value={advanceSearch} onChange={(event) => setAdvanceSearch(event.target.value)} placeholder="Buscar recibo por número o monto…" aria-label="Buscar recibo" className="h-10" />
                <CustomerCouponRow customerId={customerId} hint="Se usan marcando «Cupones, notas de crédito y saldo de apertura», en este orden." />
                {!data.advances.length && data.otherFavor.availableBase <= 0.01 && <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Este cliente no tiene {favorTerms().terms} disponibles.</p>}
                {selectedOrigins > 0 && <p className={GROUP}>Seleccionados ({selectedOrigins})</p>}
                {selectedAdvances.map(advanceRow)}
                {otherUse !== null && otherRow}
                {selectedOrigins > 0 && <p className={GROUP}>Disponibles</p>}
                {freeAdvances.map(advanceRow)}
                {advanceSearch && !freeAdvances.length && <p className="text-xs text-muted-foreground">Ningún recibo coincide con la búsqueda.</p>}
                {otherUse === null && otherRow}
              </section></CardContent></Card>

              <Card className="rounded-2xl border-border/50"><CardContent className="space-y-2 p-6"><section aria-label="Facturas pendientes" className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-widest">2 · Facturas pendientes</h3>
                <Input type="search" value={invoiceSearch} onChange={(event) => setInvoiceSearch(event.target.value)} placeholder="Buscar factura a pagar por número, monto o fecha…" aria-label="Buscar factura a pagar" className="h-10" />
                {!data.invoices.length && <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Este cliente no tiene facturas con saldo pendiente.</p>}
                {selectedInvoices.length > 0 && <p className={GROUP}>Seleccionadas para pagar ({selectedInvoices.length})</p>}
                {selectedInvoices.map(invoiceRow)}
                {selectedInvoices.length > 0 && <p className={GROUP}>Pendientes</p>}
                {freeInvoices.map(invoiceRow)}
                {invoiceSearch && !freeInvoices.length && <p className="text-xs text-muted-foreground">Ninguna factura coincide con la búsqueda.</p>}
              </section></CardContent></Card>

        </div>
      )}
    </div>
  );
}
