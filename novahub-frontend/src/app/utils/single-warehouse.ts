type WarehouseLike = { id?: unknown; isActive?: boolean | null };

/** Id de la única bodega activa, o '' cuando no hay ninguna o hay varias (y por tanto hay algo que elegir). */
export function getOnlyWarehouseId(warehouses: readonly WarehouseLike[] | null | undefined) {
  const active = (warehouses || []).filter((warehouse) => warehouse?.isActive !== false);
  return active.length === 1 ? String(active[0].id || '') : '';
}
