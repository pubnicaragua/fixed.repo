import type { SupplierOrderReference } from '../../services/flota.service';

/** Renglón de la venta que se compara con la compra de la referencia. */
export type SaleLine = { productId?: string | null; description?: string | null };

const normalize = (value: unknown) => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/** Misma regla que el servidor: basta un producto en común (por id o nombre). Las cantidades no se comparan. */
export function referenceMatches(reference: SupplierOrderReference, lines: SaleLine[]): boolean {
  const bought = reference.purchases.flatMap((purchase) => purchase.items);
  if (!bought.length || !lines.length) return true;
  const ids = new Set(bought.map((item) => item.productId).filter(Boolean));
  const names = new Set(bought.map((item) => normalize(item.name)));
  return lines.some((line) => (line.productId && ids.has(line.productId)) || names.has(normalize(line.description)));
}
