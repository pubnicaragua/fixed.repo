import { useCallback, useRef } from 'react';

/**
 * Evita el doble envío (doble clic, Enter repetido): mientras una acción con la misma clave
 * sigue en curso, las nuevas llamadas se ignoran. A diferencia de un estado de React, el
 * candado es síncrono, así que cubre clics que llegan antes del siguiente render.
 */
export function useSingleFlight() {
  const inFlight = useRef<Set<string>>(new Set());
  return useCallback(<Args extends unknown[], R>(key: string, action: (...args: Args) => Promise<R>) =>
    async (...args: Args): Promise<R> => {
      if (inFlight.current.has(key)) return undefined as unknown as R;
      inFlight.current.add(key);
      try {
        return await action(...args);
      } finally {
        inFlight.current.delete(key);
      }
    }, []);
}
