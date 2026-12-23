import { AccountLinkSwitchCard } from '../contabilidad/AccountLinking';

export function ConfiguracionComprasView() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="nh-module-title">Configuración de compras</h2>
        <p className="text-sm text-muted-foreground">Reglas generales del módulo de Compras.</p>
      </div>
      <AccountLinkSwitchCard kind="suppliers" />
    </div>
  );
}
