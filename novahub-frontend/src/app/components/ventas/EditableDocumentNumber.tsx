import { useRef, useState, type ReactNode } from 'react';
import { api, getApiErrorMessage } from '../../services/api';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Input } from '../ui/input';

/**
 * Número de factura o de recibo que el administrador (o quien él autorice) corrige con un clic en la tabla.
 * Ajuste temporal de arranque: sin la función habilitada se ve igual que siempre.
 */
export function EditableDocumentNumber({ kind, id, number, onSaved, children }: { kind: 'invoices' | 'payments'; id: string; number: string; onSaved: () => unknown; children: ReactNode }) {
  const { user, canPerform } = useAuth();
  const enabled = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(number);
  const [saving, setSaving] = useState(false);
  /** Escape cierra sin que la pérdida de foco guarde. */
  const cancelled = useRef(false);
  if (!enabled || !(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'))) return <>{children}</>;

  const save = async () => {
    const next = value.trim();
    if (cancelled.current || saving) return;
    if (!next || next.toUpperCase() === number.toUpperCase()) { setEditing(false); return; }
    setSaving(true);
    try {
      const result: any = await api.put(`/sales/${kind}/${id}/number`, kind === 'invoices' ? { expectedNumber: number, number: next, reason: 'Corrección de número desde la tabla' } : { number: next });
      toast.success(`Número cambiado a ${result.number}`);
      setEditing(false);
      await onSaved();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo cambiar el número.'));
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <button type="button" className="rounded text-left font-mono text-xs font-black text-primary underline decoration-dashed underline-offset-4" title="Clic para cambiar el número" onClick={(event) => { event.stopPropagation(); cancelled.current = false; setValue(number); setEditing(true); }}>
        {number || '—'}
      </button>
    );
  }
  return (
    <Input autoFocus value={value} maxLength={30} disabled={saving} aria-label={`Nuevo número para ${number}`} className="h-8 w-44 font-mono text-xs"
      onClick={(event) => event.stopPropagation()}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => void save()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') event.currentTarget.blur();
        if (event.key === 'Escape') { cancelled.current = true; setEditing(false); }
      }}
    />
  );
}
