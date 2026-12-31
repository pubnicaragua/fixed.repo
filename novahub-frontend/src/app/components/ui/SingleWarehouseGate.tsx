import { useEffect, type ReactNode } from 'react';
import { getOnlyWarehouseId } from '../../utils/single-warehouse';

interface SingleWarehouseGateProps {
  warehouses: readonly { id?: unknown; name?: string; isActive?: boolean | null }[] | null | undefined;
  value: string | null | undefined;
  /** Asigna la única bodega cuando el formulario todavía no tiene ninguna. */
  onAssign?: (warehouseId: string) => void;
  canAssign?: boolean;
  /** Filtros: sin selección equivale a la única bodega, así que no se muestran. */
  isFilter?: boolean;
  /** Celdas de tabla: muestra el nombre de la bodega en lugar del selector. */
  showName?: boolean;
  children: ReactNode;
}

/** Oculta un selector de bodega cuando solo hay una y por tanto no hay nada que elegir. */
export function SingleWarehouseGate({ warehouses, value, onAssign, canAssign = true, isFilter = false, showName = false, children }: SingleWarehouseGateProps) {
  const onlyId = getOnlyWarehouseId(warehouses);
  const shouldAssign = Boolean(onlyId) && !value && canAssign && Boolean(onAssign);

  useEffect(() => {
    if (shouldAssign) onAssign?.(onlyId);
    // onAssign cambia en cada render; solo debe ejecutarse cuando falta la bodega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldAssign, onlyId]);

  // Si el registro guarda otra bodega (p. ej. una inactiva), el selector sigue visible para cambiarla.
  const redundant = Boolean(onlyId) && (value === onlyId || (!value && (isFilter || shouldAssign)));
  if (!redundant) return <>{children}</>;
  if (!showName) return null;
  return <span className="block min-w-0 break-words text-xs">{warehouses?.find((warehouse) => String(warehouse.id) === onlyId)?.name}</span>;
}
