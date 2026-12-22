import type { ReactNode } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';

/**
 * Celda de una sola fila para muchos documentos: cuántos son y los primeros; el detalle completo se abre al pulsar,
 * con desplazamiento propio, sin agrandar la fila de la tabla.
 */
export function CompactDocumentList({ title, items }: { title: string; items: Array<{ key: string; label: string; detail: ReactNode }> }) {
  const [first, ...rest] = items;
  if (!first) return <span className="text-xs text-muted-foreground">—</span>;
  if (!rest.length) {
    return (
      <div className="min-w-0">
        <span className="font-mono text-xs font-bold">{first.label}</span>
        <span className="block text-[10px] text-muted-foreground">{first.detail}</span>
      </div>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex min-w-0 flex-col items-start rounded text-left" aria-label={`Ver ${items.length} ${title}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
          <span className="text-xs font-black text-primary underline decoration-dashed underline-offset-4">{items.length} {title}</span>
          <span className="whitespace-nowrap font-mono text-[10px] text-muted-foreground">{items.slice(0, 2).map((item) => item.label).join(', ')}{items.length > 2 ? ` +${items.length - 2}` : ''}</span>
        </button>
      </PopoverTrigger>
      {/* El contenido vive en un portal, pero sus clics suben por React hasta la fila: se detienen aquí. */}
      <PopoverContent align="start" className="w-80 max-w-[90vw] p-0" onClick={(event) => event.stopPropagation()}>
        <p className="border-b border-border/50 px-3 py-2 text-[10px] font-black uppercase tracking-widest text-muted-foreground">{items.length} {title}</p>
        <ul className="max-h-72 divide-y divide-border/40 overflow-y-auto">
          {items.map((item) => (
            <li key={item.key} className="px-3 py-1.5">
              <span className="font-mono text-xs font-bold">{item.label}</span>
              <span className="block text-[10px] text-muted-foreground">{item.detail}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
