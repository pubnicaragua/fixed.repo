import { useState } from 'react';
import { Hash } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { getApiErrorMessage } from '../../services/api';
import { salesReturnsService } from '../../services/ventas.service';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/input';

/** Mismo permiso que en facturas y recibos: numeración habilitada y administrador o rol con «Cambiar número». */
export function useCanTypeReturnNumber() {
  const { user, canPerform } = useAuth();
  const enabled = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  return enabled && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
}

export function EditReturnNumberButton({ returnId, number, onSaved }: { returnId: string; number: string; onSaved: () => unknown }) {
  const allowed = useCanTypeReturnNumber();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(number);
  const [saving, setSaving] = useState(false);
  if (!allowed) return null;
  const next = value.trim().toUpperCase();

  return <>
    <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setValue(number); setOpen(true); }}>
      <Hash className="mr-2 size-4" />Editar número
    </Button>
    <ConfirmDialog
      open={open}
      onOpenChange={(nextOpen) => { if (!saving) setOpen(nextOpen); }}
      title={`Cambiar el número de ${number}`}
      description="Escribe el número completo. Si ya lo tiene otra nota de crédito, no se guarda."
      confirmLabel="Guardar número"
      loading={saving}
      disabled={!next || next === number.toUpperCase()}
      children={<Input value={value} maxLength={30} onChange={(event) => setValue(event.target.value)} aria-label="Nuevo número de nota de crédito" disabled={saving} />}
      onConfirm={async () => {
        if (!next || next === number.toUpperCase()) return false;
        setSaving(true);
        try {
          const result = await salesReturnsService.renumber(returnId, next);
          toast.success(`La nota de crédito ahora es ${result.number}.`);
          setOpen(false);
          await onSaved();
        } catch (error) {
          toast.error(getApiErrorMessage(error, 'No se pudo cambiar el número.'));
          return false;
        } finally {
          setSaving(false);
        }
      }}
    />
  </>;
}
