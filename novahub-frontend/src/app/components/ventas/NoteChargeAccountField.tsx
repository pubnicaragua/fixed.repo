import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { salesReturnsService } from '../../services/ventas.service';
import { Combobox } from '../ui/Combobox';

export type NoteChargeField = 'discountExpense' | 'couponExpense' | 'deliveryLossExpense';

/** Cuenta del cargo de una nota de crédito: con varias configuradas en Contabilidad se elige; con una se muestra. */
export function NoteChargeAccountField({ field, value, onChange }: { field: NoteChargeField; value?: string | null; onChange: (accountId: string) => void }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['sales', 'return-charge-accounts', user?.tenantId],
    queryFn: ({ signal }) => salesReturnsService.getChargeAccounts(signal),
  });
  const accounts = query.data?.[field] || [];
  // Una cuenta de otro tipo de nota (o que dejó de estar configurada) no se arrastra al guardar.
  const stale = Boolean(value) && Boolean(query.data) && !accounts.some((account) => account.id === value);
  useEffect(() => { if (stale) onChange(''); }, [stale, onChange]);

  if (query.isError) return <p role="alert" className="text-xs text-destructive sm:col-span-2">No se pudieron cargar las cuentas del cargo.</p>;
  if (!accounts.length) return null;
  if (accounts.length === 1) return <p className="text-[10px] text-muted-foreground sm:col-span-2">Cuenta del cargo: {accounts[0].code} — {accounts[0].name}</p>;
  return <div className="min-w-0"><p className="mb-1 text-[10px] text-muted-foreground">Cuenta del cargo</p>
    <Combobox ariaLabel="Cuenta del cargo" placeholder="Seleccione la cuenta" value={value || ''} onChange={onChange}
      options={accounts.map((account) => ({ value: account.id, label: `${account.code} — ${account.name}` }))} /></div>;
}
