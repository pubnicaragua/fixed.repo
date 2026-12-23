/**
 * Días de atraso en días de calendario: una factura que vence el 21 lleva 1 día el 22.
 * Contar horas desde el final del día de vencimiento perdía siempre un día.
 */
export function overdueDays(due: string, today: Date = new Date()): number {
  const day = (value: string) => Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  const days = Math.round((day(today.toLocaleDateString('en-CA')) - day(due)) / 86_400_000);
  return days > 0 ? days : 0;
}
