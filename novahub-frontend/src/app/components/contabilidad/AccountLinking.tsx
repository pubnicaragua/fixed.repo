import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { api, getApiErrorMessage } from '../../services/api';
import { Card, CardContent } from '../ui/card';
import { Combobox } from '../ui/Combobox';
import { Switch } from '../ui/switch';

export type AccountLinkKind = 'customers' | 'suppliers' | 'employees';
type Settings = Record<AccountLinkKind | 'products', boolean>;
type Field = { accountId: string | null; options: Array<{ id: string; code: string; name: string }> };

const NAMES: Record<AccountLinkKind | 'products', { plural: string; group: string }> = {
  customers: { plural: 'clientes', group: 'por cobrar' },
  suppliers: { plural: 'proveedores', group: 'por pagar' },
  employees: { plural: 'empleados', group: 'por cobrar' },
  products: { plural: 'productos', group: '' },
};

export function useAccountLinkSettings() {
  const { user } = useAuth();
  const queryKey = ['account-links', 'settings', user?.tenantId];
  return { queryKey, query: useQuery({ queryKey, queryFn: () => api.get<Settings>('/account-links/settings') }) };
}

/** Interruptor de la vista de configuración de cada módulo. */
export function AccountLinkSwitchCard({ kind, disabled = false }: { kind: AccountLinkKind | 'products'; disabled?: boolean }) {
  const { queryKey, query } = useAccountLinkSettings();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const id = `account-link-${kind}`;

  const save = async (enabled: boolean) => {
    setSaving(true);
    try {
      queryClient.setQueryData(queryKey, await api.put<Settings>(`/account-links/settings/${kind}`, { enabled }));
      toast.success(enabled ? 'Vinculación activada.' : 'Vinculación desactivada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar la opción.'));
    } finally {
      setSaving(false);
    }
  };

  return <Card className="border-border/60">
    <CardContent className="flex items-start justify-between gap-4 py-5">
      <label htmlFor={id} className="min-w-0 cursor-pointer">
        <span className="block text-sm font-semibold">Vincular cuentas contables a {NAMES[kind].plural}</span>
        <span className="mt-1 block text-sm leading-6 text-muted-foreground">
          {kind === 'products'
            ? 'Cada producto lleva su cuenta de ingreso, costo e inventario y los asientos la usan. Un producto nuevo recibe la suya al registrar su primer movimiento.'
            : `En la ficha se elige la subcuenta ${NAMES[kind].group} de cada registro y los asientos la usan.`}
        </span>
        {query.isError && <span role="alert" className="mt-1 block text-sm text-destructive">{getApiErrorMessage(query.error, 'No se pudo cargar la opción.')}</span>}
      </label>
      <Switch id={id} className="mt-1 shrink-0" checked={query.data?.[kind] === true} disabled={disabled || saving || !query.data} onCheckedChange={(value) => void save(value)} />
    </CardContent>
  </Card>;
}

/** «Cuenta contable» de la ficha, visible con el interruptor activo. Se guarda al elegirla. */
export function PartyAccountField({ kind, id, disabled = false }: { kind: AccountLinkKind; id: string; disabled?: boolean }) {
  const enabled = useAccountLinkSettings().query.data?.[kind] === true;
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const queryKey = ['account-links', kind, id];
  const query = useQuery({ queryKey, queryFn: () => api.get<Field>(`/account-links/${kind}/${id}`), enabled });
  if (!enabled) return null;
  const label = `Cuenta contable ${NAMES[kind].group}`;

  const save = async (accountId: string) => {
    setSaving(true);
    try {
      queryClient.setQueryData(queryKey, await api.put<Field>(`/account-links/${kind}/${id}`, { accountId: accountId || null }));
      toast.success(accountId ? 'Cuenta vinculada.' : 'Cuenta desvinculada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo vincular la cuenta.'));
    } finally {
      setSaving(false);
    }
  };

  return <div className="space-y-1.5">
    <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{label}</p>
    <Combobox ariaLabel={label} value={query.data?.accountId || ''} onChange={(value) => void save(value)}
      disabled={disabled || saving || !query.data}
      placeholder={query.isPending ? 'Cargando cuentas…' : 'Sin vincular'}
      emptyMessage="No hay cuentas: revisa la Configuración contable."
      options={[{ label: 'Sin vincular', value: '' }, ...(query.data?.options || []).map((account) => ({ label: `${account.code} — ${account.name}`, value: account.id }))]} />
    {query.isError
      ? <p className="text-xs text-destructive">{getApiErrorMessage(query.error, 'No se pudieron cargar las cuentas.')}</p>
      : <p className="text-xs text-muted-foreground">Se guarda al elegirla.</p>}
  </div>;
}
