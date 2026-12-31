import { useCallback, useEffect, useRef, useState } from 'react';
import { useSalesGeneralSettings } from './useSalesGeneralSettings';
import { useUserViewPreferences } from './useUserViewPreferences';
import type { UserViewPreferenceValues } from '../services/user-view-preferences.service';

export type SalesPricingDefaults = {
  applyTax: boolean;
  applyDiscount: boolean;
  discountPercent: number;
  pricingMode: 'global' | 'individual';
};

/** El tenant eligió en Configuración de Ventas el selector unificado de productos y servicios. */
export function useUnifiedSalesForm(): boolean {
  return useSalesGeneralSettings().data?.salesFormDesign === 'UNIFIED';
}

/** El tenant eligió el diseño simplificado de Facturación por Caja. */
export function useSimplifiedPosDesign(): boolean {
  return useSalesGeneralSettings().data?.posFormDesign === 'SIMPLIFIED';
}

/**
 * Marcas de IVA y descuento del selector unificado y de la caja simplificada. Empiezan desmarcadas y cada usuario
 * conserva lo que marque (misma persistencia que columnas y registros por página).
 */
export function useSalesPricingDefaults() {
  const { preferences, save, isLoading } = useUserViewPreferences('sales.pricing-defaults');
  const [changes, setChanges] = useState<Partial<SalesPricingDefaults>>({});
  const pending = useRef<Partial<SalesPricingDefaults>>({});
  const saveRef = useRef(save);
  useEffect(() => { saveRef.current = save; }, [save]);

  const merged: UserViewPreferenceValues = { ...preferences, ...changes };
  const values: SalesPricingDefaults = {
    applyTax: merged.applyTax === true,
    applyDiscount: merged.applyDiscount === true,
    discountPercent: Number(merged.discountPercent || 0),
    pricingMode: merged.pricingMode === 'individual' ? 'individual' : 'global',
  };

  const update = useCallback((patch: Partial<SalesPricingDefaults>) => {
    pending.current = { ...pending.current, ...patch };
    setChanges((current) => ({ ...current, ...patch }));
  }, []);

  const flush = useCallback(() => {
    if (!Object.keys(pending.current).length) return;
    const patch = pending.current;
    void saveRef.current(patch).then((saved) => {
      // Si la preferencia aún no se pudo leer, se conserva pendiente para el próximo intento.
      if (saved && pending.current === patch) pending.current = {};
    });
  }, []);

  // El porcentaje se escribe tecla a tecla: se guarda una sola vez al terminar.
  useEffect(() => {
    const timer = window.setTimeout(flush, 500);
    return () => window.clearTimeout(timer);
  }, [changes, flush, isLoading]);
  useEffect(() => flush, [flush]);

  return { ...values, isLoading, update };
}
