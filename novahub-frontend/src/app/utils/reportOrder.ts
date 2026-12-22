/** En los reportes los movimientos van del más antiguo (arriba) al más reciente (abajo). */
export const oldestFirst = <T extends { date?: any; createdAt?: any; number?: any }>(rows: T[]): T[] => {
  const day = (row: T) => String(row.date || row.createdAt || '').slice(0, 10);
  return [...rows].sort((a, b) => day(a).localeCompare(day(b)) || String(a.number || '').localeCompare(String(b.number || ''), 'es', { numeric: true }));
};
