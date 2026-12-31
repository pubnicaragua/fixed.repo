import { useState } from 'react';
import { Settings2, Volume2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Switch } from '../ui/switch';
import { getApiErrorMessage } from '../../services/api';
import { salesGeneralSettingsService, type SalesGeneralSettings } from '../../services/ventas.service';
import { salesGeneralSettingsQueryKey, useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { DINICO_FORMS_FEATURE } from './dinico/DinicoFormButton';
import { useNotificationVoicePreference } from '../../hooks/useNotificationVoicePreference';
import type { NotificationVoiceMode } from '../../utils/notificationVoice';
import { NativeSelect } from '../organizacion/OrgBits';
import { useFavorTerm } from '../../hooks/useFavorTerm';
import { FAVOR_TERMINOLOGY_OPTIONS, type FavorTerminology } from '../../utils/favorTerminology';

export function ConfiguracionesGeneralesVentasView() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const tenantId = user?.clientTenantId || user?.tenantId;
  const settingsQuery = useSalesGeneralSettings();
  const { term, Term } = useFavorTerm();
  const [saving, setSaving] = useState(false);
  const enabled = settingsQuery.data?.allowCreditWithoutCustomerLimit === true;
  const withholdingsEnabled = settingsQuery.data?.paymentWithholdingsEnabled === true;
  const freightEnabled = settingsQuery.data?.customerFreightEnabled === true;
  const reconciliationsEnabled = settingsQuery.data?.reconciliationsEnabled === true;
  const autoOpenReceipt = settingsQuery.data?.autoOpenReceiptForm !== false;
  const autoOpenInvoice = settingsQuery.data?.autoOpenInvoiceForm === true;
  const voidReplacementDraft = settingsQuery.data?.autoVoidReplacementDraft === true;
  const excessAsAdvance = settingsQuery.data?.excessPaymentAsAdvance === true;
  const hasPrintForms = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const crossCurrencyEnabled = settingsQuery.data?.reconciliationAllowCrossCurrency !== false;

  const save = async (changes: Partial<SalesGeneralSettings>) => {
    setSaving(true);
    try {
      const settings = await salesGeneralSettingsService.save(changes);
      queryClient.setQueryData(salesGeneralSettingsQueryKey(tenantId), settings);
      toast.success('Configuración general de ventas guardada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar la configuración general de ventas.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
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
                Permite enviar facturas a crédito y emitir créditos de cliente sin validar el límite de crédito: no se
                bloquea la operación tenga o no el cliente un límite configurado, ni aunque lo exceda. Cuando no tenga días de crédito, se solicitará
                la fecha de vencimiento en cada operación.
              </p>
            </div>
            <Switch
              id="sales-credit-without-limit"
              className="shrink-0"
              checked={enabled}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ allowCreditWithoutCustomerLimit: value })}
              aria-label="Permitir crédito sin límite configurado"
            />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-payment-withholdings" className="cursor-pointer text-sm font-semibold">
                Retenciones en pagos (DGI e IMI)
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Muestra en los formularios de cobro (pagos, pago a varias facturas, facturas y caja) las opciones de
                retención DGI e IMI que el cliente aplica al pagar. Si está apagado, esas opciones no aparecen y no se
                pueden registrar retenciones. Los cobros con retención ya registrados no cambian.
              </p>
            </div>
            <Switch
              id="sales-payment-withholdings"
              className="shrink-0"
              checked={withholdingsEnabled}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ paymentWithholdingsEnabled: value })}
              aria-label="Habilitar retenciones en pagos"
            />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-customer-freight" className="cursor-pointer text-sm font-semibold">
                Clientes con flete
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Permite marcar en cada cliente si lleva flete. Con esto activo, el reporte de ventas y compras calcula el
                flete (tarifa de la ruta de origen y destino de la remisión × cantidad) solo para los clientes marcados y
                muestra la ganancia sin flete y con flete. No cambia precios, órdenes ni facturas.
              </p>
            </div>
            <Switch
              id="sales-customer-freight"
              className="shrink-0"
              checked={freightEnabled}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ customerFreightEnabled: value })}
              aria-label="Habilitar clientes con flete"
            />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-statement-route-filter" className="cursor-pointer text-sm font-semibold">
                Filtrar estado de cuenta por origen y destino
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Muestra en el estado de cuenta del cliente los filtros de origen y destino, tomados de los datos de emisión
                de la orden de venta. El Excel y el PDF salen con el filtro aplicado.
              </p>
            </div>
            <Switch
              id="sales-statement-route-filter"
              className="shrink-0"
              checked={settingsQuery.data.statementRouteFilterEnabled === true}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ statementRouteFilterEnabled: value })}
              aria-label="Habilitar filtro de origen y destino en el estado de cuenta"
            />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-credit-note-detail" className="cursor-pointer text-sm font-semibold">
                Notas de crédito por tipo y ajuste de precio
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Permite rebajar el precio por producto (o cobrar la subida con nota de débito) y muestra las notas en el detalle de la
                factura. Los descuentos van a gasto de venta y los cupones a un pasivo: antes de usarlo, elige esas cuentas en
                Contabilidad → Configuración contable → Notas de Crédito.
              </p>
            </div>
            <Switch
              id="sales-credit-note-detail"
              className="shrink-0"
              checked={settingsQuery.data.creditNoteDetailEnabled === true}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ creditNoteDetailEnabled: value })}
              aria-label="Habilitar notas de crédito por tipo"
            />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-reconciliations" className="cursor-pointer text-sm font-semibold">
                Conciliación de anticipos y saldos a favor
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Muestra la vista Conciliación en Ventas, justo después de Pagos recibidos. Permite elegir un cliente y aplicar sus
                anticipos y saldos a favor a facturas pendientes, cancelándolas o abonándolas, con su propio consecutivo. Si está
                apagado, la vista no aparece; las conciliaciones ya registradas no cambian.
              </p>
            </div>
            <Switch
              id="sales-reconciliations"
              className="shrink-0"
              checked={reconciliationsEnabled}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ reconciliationsEnabled: value })}
              aria-label="Habilitar conciliación"
            />
          </div>
        )}
        {settingsQuery.data && reconciliationsEnabled && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-reconciliation-cross-currency" className="cursor-pointer text-sm font-semibold">
                Conciliar entre monedas distintas
              </label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Permite que un anticipo en una moneda se aplique a una factura en otra. Cada documento conserva la tasa con la que
                se ingresó. Si lo apagas, solo se concilia en la misma moneda.
              </p>
            </div>
            <Switch
              id="sales-reconciliation-cross-currency"
              className="shrink-0"
              checked={crossCurrencyEnabled}
              disabled={saving || settingsQuery.isLoading}
              onCheckedChange={(value) => void save({ reconciliationAllowCrossCurrency: value })}
              aria-label="Conciliar entre monedas distintas"
            />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-void-replacement-draft" className="cursor-pointer text-sm font-semibold">Crear un borrador al anular una factura</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">Al aprobarse la anulación de una factura emitida, queda anulada y se crea sola una copia en borrador, editable, con la misma orden de venta; toma el número liberado o el siguiente cuando se emite. Si después se anula la orden de venta, el borrador se anula con ella. Aplica a toda la empresa.</p>
            </div>
            <Switch id="sales-void-replacement-draft" className="shrink-0" checked={voidReplacementDraft} disabled={saving || settingsQuery.isLoading} onCheckedChange={(value) => void save({ autoVoidReplacementDraft: value })} aria-label="Crear un borrador al anular una factura" />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-partial-keeps-balance" className="cursor-pointer text-sm font-semibold">Un pago parcial no envía la factura a crédito</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                La factura queda en «Pago parcial» con su monto abonado y saldo pendiente, sin crear un crédito. El límite de crédito del
                cliente se sigue validando según la opción de crédito sin límite. Las facturas que ya están a crédito no cambian.
              </p>
            </div>
            <Switch id="sales-partial-keeps-balance" className="shrink-0" checked={settingsQuery.data.partialPaymentKeepsInvoiceBalance === true} disabled={saving || settingsQuery.isLoading} onCheckedChange={(value) => void save({ partialPaymentKeepsInvoiceBalance: value })} aria-label="Un pago parcial no envía la factura a crédito" />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-excess-payment-advance" className="cursor-pointer text-sm font-semibold">Enviar el excedente de un cobro como {term} del cliente</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Si un cobro supera el saldo de la factura o del crédito, no se rechaza: se aplica el saldo pendiente y lo que sobra queda como {term}
                del cliente, con el mismo método, banco, referencia y número de recibo, y no se da vuelto aunque sea efectivo. Aplica a
                todos los cobros de Ventas, incluidos los pagos a varias facturas y los cobros mixtos. Apagado, el efectivo da vuelto y un excedente en
                tarjeta, transferencia o cheque no se acepta: se ajusta el monto al saldo. Activarlo habilita también los saldos a favor / anticipos de clientes.
              </p>
            </div>
            <Switch id="sales-excess-payment-advance" className="shrink-0" checked={excessAsAdvance} disabled={saving || settingsQuery.isLoading} onCheckedChange={(value) => void save({ excessPaymentAsAdvance: value })} aria-label={`Enviar el excedente de un cobro como ${term} del cliente`} />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-favor-terminology" className="cursor-pointer text-sm font-semibold">Cómo se nombra el saldo del cliente</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Elige si en Ventas se escribe «saldo a favor», «anticipo» o ambos («saldo a favor / anticipo»). Cambia solo los textos de las pantallas; los
                recibos ya registrados conservan lo que se guardó. Hoy: {Term}.
              </p>
            </div>
            <NativeSelect
              id="sales-favor-terminology"
              className="h-9 w-full shrink-0 sm:w-56"
              value={settingsQuery.data.favorTerminology || 'BOTH'}
              disabled={saving || settingsQuery.isLoading}
              onChange={(event) => void save({ favorTerminology: event.target.value as FavorTerminology })}
              aria-label="Cómo se nombra el saldo del cliente"
            >
              {FAVOR_TERMINOLOGY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </NativeSelect>
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-voice-dictation" className="cursor-pointer text-sm font-semibold">Dictado por voz</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Muestra un icono de micrófono en la factura y en la caja para dictar productos y cantidades. Lo dictado se revisa antes de
                agregarlo. Si está apagado, el micrófono no aparece. Aplica a toda la empresa.
              </p>
            </div>
            <Switch id="sales-voice-dictation" className="shrink-0" checked={settingsQuery.data.voiceDictationEnabled === true} disabled={saving || settingsQuery.isLoading} onCheckedChange={(value) => void save({ voiceDictationEnabled: value })} aria-label="Habilitar dictado por voz" />
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-pos-design" className="cursor-pointer text-sm font-semibold">Diseño de Facturación por Caja</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                «Simplificado» lleva el historial a un botón del encabezado; el IVA y el descuento empiezan desmarcados y cada usuario conserva
                lo que marque. «Clásico» deja la caja como siempre.
              </p>
            </div>
            <NativeSelect
              id="sales-pos-design"
              className="h-9 w-full shrink-0 sm:w-56"
              value={settingsQuery.data.posFormDesign || 'CLASSIC'}
              disabled={saving || settingsQuery.isLoading}
              onChange={(event) => void save({ posFormDesign: event.target.value as 'CLASSIC' | 'SIMPLIFIED' })}
              aria-label="Diseño de Facturación por Caja"
            >
              <option value="CLASSIC">Clásico</option>
              <option value="SIMPLIFIED">Simplificado</option>
            </NativeSelect>
          </div>
        )}
        {settingsQuery.data && (
          <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <label htmlFor="sales-form-design" className="cursor-pointer text-sm font-semibold">Selector de productos y servicios</label>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
                Aplica a caja, facturas, órdenes de venta y cotizaciones. «Unificado» agrega todo desde un solo botón y una ventana con selección
                múltiple y existencias; en facturas, órdenes y cotizaciones el IVA y el descuento empiezan desmarcados. «Clásico» usa el selector
                de siempre.
              </p>
            </div>
            <NativeSelect
              id="sales-form-design"
              className="h-9 w-full shrink-0 sm:w-56"
              value={settingsQuery.data.salesFormDesign || 'CLASSIC'}
              disabled={saving || settingsQuery.isLoading}
              onChange={(event) => void save({ salesFormDesign: event.target.value as 'CLASSIC' | 'UNIFIED' })}
              aria-label="Selector de productos y servicios"
            >
              <option value="CLASSIC">Clásico</option>
              <option value="UNIFIED">Unificado</option>
            </NativeSelect>
          </div>
        )}
        {settingsQuery.data && hasPrintForms && (
          <>
            <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <label htmlFor="sales-auto-open-receipt-form" className="cursor-pointer text-sm font-semibold">Abrir el formulario de impresión al terminar un cobro</label>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">Al registrar un pago se abre solo el recibo oficial para imprimirlo. Si lo apagas, el recibo se imprime desde su botón. Aplica a toda la empresa.</p>
              </div>
              <Switch id="sales-auto-open-receipt-form" className="shrink-0" checked={autoOpenReceipt} disabled={saving || settingsQuery.isLoading} onCheckedChange={(value) => void save({ autoOpenReceiptForm: value })} aria-label="Abrir el formulario de impresión al terminar un cobro" />
            </div>
            <div className="flex min-w-0 flex-col gap-4 border-t border-border/50 py-2 pt-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <label htmlFor="sales-auto-open-invoice-form" className="cursor-pointer text-sm font-semibold">Abrir el formulario de impresión al terminar una factura</label>
                <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">Al crear una factura se abre solo la factura oficial para imprimirla. Aplica a toda la empresa.</p>
              </div>
              <Switch id="sales-auto-open-invoice-form" className="shrink-0" checked={autoOpenInvoice} disabled={saving || settingsQuery.isLoading} onCheckedChange={(value) => void save({ autoOpenInvoiceForm: value })} aria-label="Abrir el formulario de impresión al terminar una factura" />
            </div>
          </>
        )}
      </CardContent>
    </Card>
    <NotificationVoiceCard />
    </>
  );
}

/** Preferencia personal: cada usuario decide cómo suenan sus notificaciones; no cambia nada para los demás. */
function NotificationVoiceCard() {
  const voice = useNotificationVoicePreference();
  const [saving, setSaving] = useState(false);
  const voiceEnabled = voice.mode !== 'CHIME';
  const change = async (next: NotificationVoiceMode) => {
    setSaving(true);
    try {
      await voice.save(next);
      toast.success('Tu preferencia de voz se guardó.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo guardar tu preferencia de voz.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Card className="mt-4 border-border/50 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Volume2 className="size-5 shrink-0 text-primary" /> Mis notificaciones
        </CardTitle>
        <p className="text-sm text-muted-foreground">Esta preferencia es solo tuya: no cambia lo que escuchan los demás usuarios ni la sucursal.</p>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        {voice.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
            No se pudo cargar tu preferencia de voz.
            <Button variant="outline" size="sm" onClick={() => void voice.refetch()}>Reintentar</Button>
          </div>
        )}
        <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <label htmlFor="user-notification-voice" className="cursor-pointer text-sm font-semibold">Voz en las notificaciones</label>
            <p className="mt-1 max-w-3xl text-sm leading-6 text-muted-foreground">
              Al llegar una notificación, además del sonido de aviso, dice en voz alta qué documento es
              (por ejemplo: Pago recibido, Orden de venta o Factura). Si está apagado, solo suena el aviso.
            </p>
          </div>
          <Switch
            id="user-notification-voice"
            className="shrink-0"
            checked={voiceEnabled}
            disabled={saving || voice.isLoading}
            onCheckedChange={(value) => void change(value ? 'BASIC' : 'CHIME')}
            aria-label="Habilitar voz en mis notificaciones"
          />
        </div>
        {voiceEnabled && (
          <div className="flex min-w-0 flex-col gap-2 sm:max-w-md">
            <label htmlFor="user-notification-voice-detail" className="text-sm font-medium">Qué dice la voz</label>
            <select
              id="user-notification-voice-detail"
              className="h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 text-sm"
              value={voice.mode}
              disabled={saving || voice.isLoading}
              onChange={(event) => void change(event.target.value as NotificationVoiceMode)}
            >
              <option value="BASIC">Solo el tipo de documento (Pago recibido)</option>
              <option value="DETAIL">Con detalle (Pago recibido nuevo, Factura anulada…)</option>
            </select>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
