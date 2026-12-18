import { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Switch } from '../ui/switch';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { salesGeneralSettingsService, type SalesGeneralSettings } from '../../services/ventas.service';
import { salesGeneralSettingsQueryKey, useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { hasSalesSettingsAccess } from '../../utils/sidebarPermissions';

/** Parámetros de la vista Conciliación de Ventas, también disponibles desde Configuración contable. */
export function ConfiguracionConciliacionCard() {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = user?.clientTenantId || user?.tenantId;
  const settingsQuery = useSalesGeneralSettings();
  const [saving, setSaving] = useState(false);
  const editable = hasSalesSettingsAccess(user, canPerform, 'edit');
  const settings = settingsQuery.data;

  const save = async (changes: Partial<SalesGeneralSettings>) => {
    setSaving(true);
    try {
      queryClient.setQueryData(salesGeneralSettingsQueryKey(tenantId), await salesGeneralSettingsService.save(changes));
      toast.success('Configuración de conciliación guardada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar la configuración de conciliación.'));
    } finally {
      setSaving(false);
    }
  };

  if (!settings) return null;
  return (
    <Card>
      <CardHeader className="px-5 pb-3 pt-4">
        <div className="flex items-center gap-2">
          <ArrowLeftRight className="size-4 text-primary" />
          <CardTitle className="text-sm font-black uppercase tracking-tight">Conciliación de ventas</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 px-5 pb-4">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <label htmlFor="acct-reconciliations" className="cursor-pointer text-xs font-bold">Habilitar la vista Conciliación</label>
            <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">Aplica anticipos y saldos a favor a facturas pendientes (Ventas, después de Pagos recibidos). Cada aplicación genera un cobro con «Saldo a favor», así que la contabilidad sigue el flujo normal de cobros.</p>
          </div>
          <Switch id="acct-reconciliations" checked={settings.reconciliationsEnabled === true} disabled={saving || !editable} onCheckedChange={(value) => void save({ reconciliationsEnabled: value })} aria-label="Habilitar conciliación de ventas" />
        </div>
        {settings.reconciliationsEnabled && (
          <div className="flex min-w-0 flex-col gap-3 border-t border-border/50 pt-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="acct-reconciliation-cross" className="cursor-pointer text-xs font-bold">Conciliar entre monedas distintas</label>
              <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">Cada documento conserva la tasa con la que se ingresó: el anticipo en dólares se descuenta en dólares y la factura se rebaja en su moneda. El diferencial cambiario por tasas distintas se trata en el proceso de diferencias cambiarias de Contabilidad.</p>
            </div>
            <Switch id="acct-reconciliation-cross" checked={settings.reconciliationAllowCrossCurrency !== false} disabled={saving || !editable} onCheckedChange={(value) => void save({ reconciliationAllowCrossCurrency: value })} aria-label="Conciliar entre monedas distintas" />
          </div>
        )}
        {!editable && <p className="text-[10px] text-muted-foreground">Solo el administrador o un rol con Configuración de ventas puede cambiar estas opciones.</p>}
      </CardContent>
    </Card>
  );
}
