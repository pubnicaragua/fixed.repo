import { useEffect } from 'react';
import { favorTerms, setFavorTerminology, type FavorTerminology } from '../utils/favorTerminology';
import { useSalesGeneralSettings } from './useSalesGeneralSettings';

/**
 * Términos para nombrar el saldo del cliente según la preferencia de la empresa:
 * `term` («saldo a favor»), `Term` (capitalizado) y sus plurales `terms` / `Terms`.
 */
export function useFavorTerm() {
  const mode = (useSalesGeneralSettings().data?.favorTerminology || 'BOTH') as FavorTerminology;
  // Se fija durante el render para que las etiquetas de utilidades (p. ej. el método «Saldo a favor») ya salgan con el término correcto.
  setFavorTerminology(mode);
  useEffect(() => { setFavorTerminology(mode); }, [mode]);
  return favorTerms(mode);
}
