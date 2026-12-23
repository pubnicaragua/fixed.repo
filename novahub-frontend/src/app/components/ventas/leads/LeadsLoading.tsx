import { Loader2 } from 'lucide-react';

/** Carga de las pestañas de Leads: un indicador discreto en lugar de un bloque del color de la empresa. */
export function LeadsLoading() {
  return <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status" aria-busy="true"><Loader2 className="size-5 animate-spin text-primary" aria-hidden /> Cargando…</div>;
}
