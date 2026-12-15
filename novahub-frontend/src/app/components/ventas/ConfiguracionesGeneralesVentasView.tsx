import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Switch } from '../ui/switch';
import { getApiErrorMessage } from '../../services/api';
import { salesGeneralSettingsService } from '../../services/ventas.service';
import { salesGeneralSettingsQueryKey, useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { useAuth } from '../../contexts/AuthContext';

export function ConfiguracionesGeneralesVentasView() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const tenantId = user?.clientTenantId || user?.tenantId;
  const settingsQuery = useSalesGeneralSettings();
  const [saving, setSaving] = useState(false);
  const enabled = settingsQuery.data?.allowCreditWithoutCustomerLimit === true;

  const save = async (allowCreditWithoutCustomerLimit: boolean) => {
    setSaving(true);
    try {
      const settings = await salesGeneralSettingsService.save({ allowCreditWithoutCustomerLimit });
      queryClient.setQueryData(salesGeneralSettingsQueryKey(tenantId), settings);
      toast.success('Configuración general de ventas guardada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar la configuración general de ventas.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-border/50 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Settings2 className="size-5 shrink-0 text-primary" /> Configuraciones generales de ventas
        </CardTitle>
        <p className="text-sm text-muted-foreground">Estas reglas aplican a todas las sucursales de la empresa.</p>
      </CardHeader>
      <CardContent>
        {settingsQuery.isLoading && <p className="text-sm text-muted-foreground">Cargando configuración…</p>}
        {settingsQuery.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            No se pudo cargar la configuración general de ventas.
            <Button variant="outline" size="sm" onClick={() => void settingsQuery.refetch()}>Reintentar</Button>
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 py-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-credit-without-limit" className="cursor-pointer text-sm font-semibold">
                Permitir crédito sin límite configurado
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Permite enviar facturas a crédito y emitir créditos de cliente aunque no tengan un límite configurado.
                Si el cliente tiene un límite, se seguirá validando. Cuando no tenga días de crédito, se solicitará
                la fecha de vencimiento en cada operación.
              </p>
            </div>
            <Switch
              id="sales-credit-without-limit"
              className="shrink-0"
              checked={enabled}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save(value)}
              aria-label="Permitir crédito sin límite configurado"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
