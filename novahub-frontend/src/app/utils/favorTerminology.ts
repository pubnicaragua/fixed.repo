/**
 * Cómo se nombra en Ventas el saldo que el cliente tiene a favor. Es una preferencia por empresa
 * (Configuración de ventas): «saldo a favor», «anticipo» o ambos («saldo a favor / anticipo»).
 */
export type FavorTerminology = 'FAVOR' | 'ADVANCE' | 'BOTH';

export const FAVOR_TERMINOLOGY_OPTIONS: Array<{ value: FavorTerminology; label: string }> = [
  { value: 'BOTH', label: 'Saldo a favor / anticipo' },
  { value: 'FAVOR', label: 'Saldo a favor' },
  { value: 'ADVANCE', label: 'Anticipo' },
];

let current: FavorTerminology = 'BOTH';

/** Lo fija el hook al cargar la configuración, para los textos que se arman fuera de un componente (etiquetas de métodos, columnas). */
export function setFavorTerminology(mode: FavorTerminology | undefined) {
  current = mode === 'FAVOR' || mode === 'ADVANCE' ? mode : 'BOTH';
}

export function getFavorTerminology(): FavorTerminology {
  return current;
}

const SINGULAR: Record<FavorTerminology, string> = { FAVOR: 'saldo a favor', ADVANCE: 'anticipo', BOTH: 'saldo a favor / anticipo' };
const PLURAL: Record<FavorTerminology, string> = { FAVOR: 'saldos a favor', ADVANCE: 'anticipos', BOTH: 'saldos a favor / anticipos' };
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function favorTerms(mode: FavorTerminology = current) {
  return { term: SINGULAR[mode], Term: capitalize(SINGULAR[mode]), terms: PLURAL[mode], Terms: capitalize(PLURAL[mode]) };
}
