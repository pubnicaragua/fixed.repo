import { useMemo, useState } from 'react';
import { BellRing, CalendarClock, Save, Settings2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import {
  customerCreditRemindersService,
  type CustomerCreditReminderFrequency,
  type CustomerCreditReminderPolicy,
  type CustomerCreditReminderRule,
  type CustomerCreditReminderScope,
} from '../../services/ventas.service';
import { toast } from '@/app/services/toast';

const FREQUENCIES: Array<{ value: CustomerCreditReminderFrequency; label: string }> = [
  { value: 'DAILY', label: 'Diaria' },
  { value: 'WEEKLY', label: 'Semanal' },
  { value: 'BIWEEKLY', label: 'Quincenal' },
  { value: 'MONTHLY', label: 'Mensual' },
];

const defaultRule = (frequency: CustomerCreditReminderFrequency): CustomerCreditReminderRule => ({
  beforeDueDays: frequency === 'DAILY' ? null : frequency === 'WEEKLY' ? 1 : frequency === 'BIWEEKLY' ? 2 : 3,
  dueDayEnabled: false,
  firstOverdueDays: frequency === 'DAILY' ? 1 : 3,
  repeatEveryDays: 7,
  maxOverdueReminders: 3,
  dailyInstallmentsThreshold: 2,
  dailyEscalationThreshold: 3,
});

const defaultPolicy = (): CustomerCreditReminderPolicy => ({
  general: {
    DAILY: defaultRule('DAILY'),
    WEEKLY: defaultRule('WEEKLY'),
    BIWEEKLY: defaultRule('BIWEEKLY'),
    MONTHLY: defaultRule('MONTHLY'),
  },
  credit: {},
  loan: {},
});

const unwrap = (value: any) => value?.data?.data ?? value?.data ?? value;
const policyFromResponse = (value: any): CustomerCreditReminderPolicy => {
  const defaults = defaultPolicy();
  const candidate = value?.policy || value || {};
  return {
    general: { ...defaults.general, ...(candidate.general || {}) },
    credit: { ...(candidate.credit || {}) },
    loan: { ...(candidate.loan || {}) },
  };
};

const scopeDetails: Record<CustomerCreditReminderScope, { label: string; description: string }> = {
  GENERAL: { label: 'General', description: 'Reglas predeterminadas para créditos y préstamos que no tengan una excepción.' },
  CREDIT: { label: 'Créditos', description: 'Puedes usar la regla general o ajustar cada frecuencia para los créditos.' },
  LOAN: { label: 'Préstamos', description: 'Puedes usar la regla general o ajustar cada frecuencia para los préstamos.' },
};

export function CustomerCreditReminderRulesButton({
  canEditCredit,
  canEditLoan,
  loansEnabled,
  iconOnly = false,
}: {
  canEditCredit: boolean;
  canEditLoan: boolean;
  loansEnabled: boolean;
  iconOnly?: boolean;
}) {
  const editableScopes = useMemo(() => {
    const scopes: CustomerCreditReminderScope[] = [];
    if (canEditCredit && (!loansEnabled || canEditLoan)) scopes.push('GENERAL');
    if (canEditCredit) scopes.push('CREDIT');
    if (canEditLoan && loansEnabled) scopes.push('LOAN');
    return scopes;
  }, [canEditCredit, canEditLoan, loansEnabled]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [policy, setPolicy] = useState<CustomerCreditReminderPolicy>(defaultPolicy);
  const [scope, setScope] = useState<CustomerCreditReminderScope>(editableScopes[0] || 'CREDIT');
  const [frequency, setFrequency] = useState<CustomerCreditReminderFrequency>('WEEKLY');

  const load = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const result = unwrap(await customerCreditRemindersService.getConfig());
      setPolicy(policyFromResponse(result));
    } catch (error: any) {
      setLoadError(true);
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo cargar la configuración de avisos.');
    } finally {
      setLoading(false);
    }
  };

  const inherited = scope !== 'GENERAL' && policy[scope.toLowerCase() as 'credit' | 'loan'][frequency] == null;
  const rule = scope === 'GENERAL'
    ? policy.general[frequency]
    : policy[scope.toLowerCase() as 'credit' | 'loan'][frequency] || policy.general[frequency];

  const updateRule = <K extends keyof CustomerCreditReminderRule>(key: K, value: CustomerCreditReminderRule[K]) => {
    setPolicy((current) => {
      if (scope === 'GENERAL') {
        const nextRule = { ...current.general[frequency], [key]: value } as CustomerCreditReminderRule;
        if (frequency === 'DAILY' && key === 'dailyInstallmentsThreshold'
          && nextRule.dailyEscalationThreshold > 0 && nextRule.dailyEscalationThreshold < Number(value)) {
          nextRule.dailyEscalationThreshold = Number(value);
        }
        if (frequency === 'DAILY' && key === 'dailyEscalationThreshold'
          && Number(value) > 0 && Number(value) < nextRule.dailyInstallmentsThreshold) {
          nextRule.dailyInstallmentsThreshold = Number(value);
        }
        return { ...current, general: { ...current.general, [frequency]: nextRule } };
      }
      const scopeKey = scope.toLowerCase() as 'credit' | 'loan';
      const existing = current[scopeKey][frequency] || current.general[frequency];
      const nextRule = { ...existing, [key]: value } as CustomerCreditReminderRule;
      if (frequency === 'DAILY' && key === 'dailyInstallmentsThreshold'
        && nextRule.dailyEscalationThreshold > 0 && nextRule.dailyEscalationThreshold < Number(value)) {
        nextRule.dailyEscalationThreshold = Number(value);
      }
      if (frequency === 'DAILY' && key === 'dailyEscalationThreshold'
        && Number(value) > 0 && Number(value) < nextRule.dailyInstallmentsThreshold) {
        nextRule.dailyInstallmentsThreshold = Number(value);
      }
      return { ...current, [scopeKey]: { ...current[scopeKey], [frequency]: nextRule } };
    });
  };

  const toggleInheritance = (useGeneral: boolean) => {
    if (scope === 'GENERAL') return;
    const scopeKey = scope.toLowerCase() as 'credit' | 'loan';
    setPolicy((current) => ({
      ...current,
      [scopeKey]: {
        ...current[scopeKey],
        [frequency]: useGeneral ? null : { ...(current[scopeKey][frequency] || current.general[frequency]) },
      },
    }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const currentRule = scope === 'GENERAL'
        ? policy.general[frequency]
        : policy[scope.toLowerCase() as 'credit' | 'loan'][frequency] || null;
      await customerCreditRemindersService.updateRule({ scope, frequency, rule: currentRule });
      toast.success('Configuración de avisos guardada.');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  if (!editableScopes.length) return null;

  const summary = frequency === 'DAILY'
    ? `El primer aviso se genera con ${rule.dailyInstallmentsThreshold} cuota(s) diarias consecutivas vencidas.`
    : rule.beforeDueDays === null
      ? 'No se generará un aviso antes de la fecha de vencimiento.'
      : `El aviso previo se generará ${rule.beforeDueDays === 1 ? '1 día' : `${rule.beforeDueDays} días`} antes del vencimiento.`;
  const overdueSummary = rule.repeatEveryDays === 0
    ? `El primer aviso de mora se genera ${rule.firstOverdueDays} día(s) después del vencimiento, sin repeticiones.`
    : `El primer aviso de mora se genera ${rule.firstOverdueDays} día(s) después y se repite cada ${rule.repeatEveryDays} día(s), hasta ${rule.maxOverdueReminders} aviso(s).`;

  return <>
    <Button type="button" variant="outline" size={iconOnly ? 'icon' : 'default'} onClick={() => { setOpen(true); void load(); }} className={iconOnly ? 'size-10 shrink-0 rounded-xl' : 'h-10 rounded-xl px-4 text-xs font-semibold'} aria-label="Configurar avisos" title="Define cuándo se crean los avisos de créditos y préstamos">
      <Settings2 className={iconOnly ? 'size-4' : 'mr-2 size-4'} /> {iconOnly ? null : 'Configurar avisos'}
    </Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-1rem)] min-w-0 overflow-y-auto rounded-2xl sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><BellRing className="size-5 text-primary" /> Reglas de avisos a clientes</DialogTitle>
          <DialogDescription>Define cuándo se crean avisos pendientes para créditos y préstamos. Los mensajes se adaptan a los días configurados y se envían desde el panel del cliente.</DialogDescription>
        </DialogHeader>
        {loading ? <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Cargando configuración…</div> : loadError ? <div className="rounded-xl border border-dashed border-destructive/40 p-8 text-center text-sm text-muted-foreground">No se pudo cargar la configuración. Cierra esta ventana e inténtalo de nuevo.</div> : <>
          <Tabs value={scope} onValueChange={(value) => setScope(value as CustomerCreditReminderScope)}>
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1">
              {editableScopes.map((option) => <TabsTrigger key={option} value={option} className="min-w-24 flex-1 rounded-lg px-3 py-2 text-xs">{scopeDetails[option].label}</TabsTrigger>)}
            </TabsList>
            <div className="mt-3 rounded-xl border border-border/60 bg-muted/10 p-3 text-sm text-muted-foreground">{scopeDetails[scope].description}</div>
            <TabsContent value={scope} className="mt-4 space-y-4">
              <div className="flex min-w-0 items-center gap-2 overflow-x-auto rounded-xl border border-border/60 bg-muted/20 p-1" role="group" aria-label="Frecuencia del crédito o préstamo">
                {FREQUENCIES.map((item) => <Button key={item.value} type="button" size="sm" variant={frequency === item.value ? 'default' : 'ghost'} onClick={() => setFrequency(item.value)} className="shrink-0 rounded-lg">{item.label}</Button>)}
              </div>
              {scope !== 'GENERAL' && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/60 p-3">
                <div className="flex min-w-0 items-start gap-3">
                  <Switch id="customer-reminder-use-general" checked={inherited} onCheckedChange={toggleInheritance} aria-label="Usar la regla general para esta frecuencia" />
                  <div className="min-w-0"><Label htmlFor="customer-reminder-use-general">Usar configuración general</Label><p className="mt-1 text-xs text-muted-foreground">{inherited ? 'Esta frecuencia seguirá los cambios generales.' : 'Puedes ajustar una regla propia para este tipo de cartera.'}</p></div>
                </div>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{inherited ? 'Hereda General' : 'Regla propia'}</span>
              </div>}
              <fieldset disabled={inherited} className="grid min-w-0 gap-4 disabled:opacity-60">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2 rounded-xl border border-border/60 p-3">
                    <Label htmlFor="customer-reminder-before-days">Aviso antes del vencimiento</Label>
                    <div className="flex items-center gap-2"><Input id="customer-reminder-before-days" type="number" min={1} max={365} value={rule.beforeDueDays ?? ''} onChange={(event) => updateRule('beforeDueDays', event.target.value === '' ? null : Number(event.target.value))} placeholder="Desactivado" /><span className="shrink-0 text-xs text-muted-foreground">días antes</span></div>
                    <p className="text-xs text-muted-foreground">Deja el campo vacío para no generar aviso previo.</p>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 p-3">
                    <div className="min-w-0"><Label htmlFor="customer-reminder-due-day">Avisar el día del vencimiento</Label><p className="mt-1 text-xs text-muted-foreground">Genera otro aviso cuando la cuota vence hoy.</p></div>
                    <Switch id="customer-reminder-due-day" checked={rule.dueDayEnabled} onCheckedChange={(checked) => updateRule('dueDayEnabled', checked)} />
                  </div>
                </div>

                <div className="space-y-3 rounded-xl border border-border/60 p-3">
                  <div className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="size-4 text-primary" /> Avisos después del vencimiento</div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5"><Label htmlFor="customer-reminder-first-overdue">Primer aviso después de</Label><div className="flex items-center gap-2"><Input id="customer-reminder-first-overdue" type="number" min={1} max={365} value={rule.firstOverdueDays} onChange={(event) => updateRule('firstOverdueDays', Math.max(1, Number(event.target.value) || 1))} /><span className="shrink-0 text-xs text-muted-foreground">días</span></div></div>
                    <div className="space-y-1.5"><Label htmlFor="customer-reminder-repeat">Repetir cada</Label><div className="flex items-center gap-2"><Input id="customer-reminder-repeat" type="number" min={0} max={365} value={rule.repeatEveryDays} onChange={(event) => updateRule('repeatEveryDays', Math.max(0, Number(event.target.value) || 0))} /><span className="shrink-0 text-xs text-muted-foreground">días · 0 no repetir</span></div></div>
                    <div className="space-y-1.5"><Label htmlFor="customer-reminder-max">Máximo de avisos de mora</Label><Input id="customer-reminder-max" type="number" min={1} max={20} value={rule.maxOverdueReminders} onChange={(event) => updateRule('maxOverdueReminders', Math.min(20, Math.max(1, Number(event.target.value) || 1)))} /></div>
                  </div>
                  {frequency === 'DAILY' && <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="customer-reminder-daily-threshold">Avisar desde cuántas cuotas diarias consecutivas vencidas</Label><Input id="customer-reminder-daily-threshold" type="number" min={1} max={100} value={rule.dailyInstallmentsThreshold} onChange={(event) => updateRule('dailyInstallmentsThreshold', Math.max(1, Number(event.target.value) || 1))} /></div>
                    <div className="space-y-1.5"><Label htmlFor="customer-reminder-daily-escalation">Escalar aviso desde cuántas cuotas</Label><Input id="customer-reminder-daily-escalation" type="number" min={0} max={100} value={rule.dailyEscalationThreshold} onChange={(event) => updateRule('dailyEscalationThreshold', Math.max(0, Number(event.target.value) || 0))} /><p className="text-xs text-muted-foreground">Debe ser igual o mayor que el umbral inicial. Usa 0 para desactivar el escalamiento.</p></div>
                  </div>}
                </div>
              </fieldset>
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
                <p className="font-semibold">Vista previa de la regla</p>
                <p className="mt-1 text-muted-foreground">{summary} {rule.dueDayEnabled ? 'También se genera aviso el día del vencimiento. ' : ''}{overdueSummary}</p>
                {frequency === 'DAILY' && rule.dailyEscalationThreshold > 0 && <p className="mt-1 text-muted-foreground">El aviso se marcará como escalado desde {rule.dailyEscalationThreshold} cuotas consecutivas vencidas.</p>}
                <p className="mt-2 text-xs text-muted-foreground">Los avisos quedan pendientes para que el equipo los envíe y confirme desde el panel del cliente.</p>
              </div>
            </TabsContent>
          </Tabs>
        </>}
        <DialogFooter className="flex-col gap-2 sm:flex-row">
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cerrar</Button>
          <Button type="button" onClick={() => void save()} disabled={loading || loadError || saving}>
            <Save className="mr-2 size-4" /> {saving ? 'Guardando…' : 'Guardar frecuencia'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
