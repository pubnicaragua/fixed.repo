/** Con Finanzas contratado, «Préstamos recibidos» vive ahí; sin Finanzas se queda en Compras. */
export const hasFinanceModule = (enabledModules?: readonly string[] | null) =>
  !enabledModules || enabledModules.some((module) => String(module).toUpperCase().startsWith('FINANCIAL'));
