/** Remisiones y órdenes de compra amarradas a la venta (las envía el servidor desde los datos del viaje). */
export const purchaseLinkDetails = (doc: any): Array<{ label: string; value: string }> => [
  { label: 'Orden de compra', value: (doc.purchaseOrderNumbers || []).join(', ') },
  { label: 'Pedido proveedor', value: (doc.supplierOrderNumbers || []).join(', ') },
  { label: 'Remisión', value: (doc.remisionNumbers || []).join(', ') },
].filter((detail) => detail.value);

/** Solo letras y dígitos: "FAC-26034", "fac 26034" y "FAC26034" son la misma clave. */
export const normalizeDocumentKey = (value: unknown) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Claves del texto buscado: sin símbolos y, además, sin ceros a la izquierda ("0026034" encuentra FAC-26034). */
const searchKeys = (search: string) => {
  const key = normalizeDocumentKey(search);
  if (!key) return [];
  const keys = new Set([key, key.replace(/^0+(?=[A-Z0-9])/, '')]);
  const prefixed = key.match(/^([A-Z]+)0+([0-9]+)$/);
  if (prefixed) keys.add(`${prefixed[1]}${prefixed[2]}`);
  return [...keys].filter(Boolean);
};

export const matchesSalesDocumentSearch = (doc: any, search: string) => {
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  const keys = searchKeys(search);
  return [
    doc.number,
    doc.customer?.name,
    ...(doc.purchaseOrderNumbers || []),
    ...(doc.supplierOrderNumbers || []),
    ...(doc.remisionNumbers || []),
  ].some((value) => {
    const text = String(value || '');
    return text.toLowerCase().includes(needle) || (keys.length > 0 && keys.some((key) => normalizeDocumentKey(text).includes(key)));
  });
};
