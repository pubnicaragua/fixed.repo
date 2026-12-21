import { Fragment, useEffect, useState } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, ChevronLeft, ChevronsLeft, ChevronsRight, Search, ArrowLeftRight } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Badge } from '../ui/badge';
import { Skeleton } from '../ui/skeleton';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { reconciliationsService, type FavorBalanceRow } from '../../services/ventas.service';
import { favorTerms } from '../../utils/favorTerminology';

const PAGE_SIZES = [50, 100, 200] as const;
const KIND_LABEL: Record<string, string> = { ADVANCE: favorTerms().Term, RETURN: 'Nota de crédito', OPENING: 'Saldo de apertura' };

function FavorDetail({ customerId, enabled }: { customerId: string; enabled: boolean }) {
  const { user } = useAuth();
  const { formatExplicitAmount } = useCurrency();
  const detail = useQuery({
    queryKey: ['sales', 'reconciliations', 'favor-detail', user?.tenantId, customerId],
    queryFn: ({ signal }) => reconciliationsService.getFavorBalanceDetail(customerId, signal),
    enabled,
    staleTime: 15_000,
  });
  if (detail.isPending) return <div className="space-y-2 p-3"><Skeleton className="h-5 w-1/2" /><Skeleton className="h-5 w-2/3" /></div>;
  if (detail.isError) return <p role="alert" className="p-3 text-xs text-destructive">No se pudo cargar el detalle. <button type="button" className="underline" onClick={() => void detail.refetch()}>Reintentar</button></p>;
  const items = detail.data?.items || [];
  return (
    <div className="overflow-x-auto p-3">
      <table className="w-full min-w-[560px] text-xs">
        <thead>
          <tr className="text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">
            <th className="py-1 pr-3">Documento</th><th className="py-1 pr-3">Tipo</th><th className="py-1 pr-3">Fecha</th>
            <th className="py-1 pr-3 text-right">Original</th><th className="py-1 pr-3 text-right">Aplicado</th><th className="py-1 pr-3 text-right">Disponible</th><th className="py-1 text-right">Tasa</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={`${item.kind}-${item.id}`} className="border-t border-border/40">
              <td className="py-1.5 pr-3 font-mono font-bold">{item.number || '—'}</td>
              <td className="py-1.5 pr-3">{KIND_LABEL[item.kind] || item.kind}</td>
              <td className="py-1.5 pr-3 whitespace-nowrap text-muted-foreground">{item.date ? String(item.date).slice(0, 10) : '—'}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{formatExplicitAmount(item.original, item.currency as any)}</td>
              <td className="py-1.5 pr-3 text-right tabular-nums">{formatExplicitAmount(item.applied, item.currency as any)}</td>
              <td className="py-1.5 pr-3 text-right font-black tabular-nums text-emerald-600">{formatExplicitAmount(item.available, item.currency as any)}</td>
              <td className="py-1.5 text-right tabular-nums text-muted-foreground">{item.currency === detail.data?.baseCurrency ? '—' : item.exchangeRate}</td>
            </tr>
          ))}
          {!items.length && <tr><td colSpan={7} className="py-3 text-center text-muted-foreground">Sin documentos con saldo.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Clientes con saldo a favor: tabla con encabezado fijo, paginación en el servidor y detalle expandible por cliente. */
export function SaldosFavorDialog({ open, onOpenChange, canReconcile, onReconcile }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canReconcile: boolean;
  onReconcile: (customerId: string) => void;
}) {
  const { user } = useAuth();
  const { formatExplicitAmount, baseCurrency } = useCurrency();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<(typeof PAGE_SIZES)[number]>(50);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => { const id = window.setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 300); return () => window.clearTimeout(id); }, [search]);
  const handleOpenChange = (next: boolean) => {
    if (!next) { setSearch(''); setDebounced(''); setPage(1); setExpanded(null); }
    onOpenChange(next);
  };

  const query = useQuery({
    queryKey: ['sales', 'reconciliations', 'favor-balances', user?.tenantId, page, pageSize, debounced],
    queryFn: ({ signal }) => reconciliationsService.getFavorBalances({ page, pageSize, search: debounced } as any, signal),
    enabled: open,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const rows: FavorBalanceRow[] = query.data?.data || [];
  const meta = query.data?.meta;
  const totals = query.data?.totals;
  const totalPages = meta?.totalPages || 1;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1rem)] max-w-4xl flex-col gap-3 overflow-hidden p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle>{favorTerms().Terms} por cliente</DialogTitle>
          <DialogDescription>{favorTerms().Terms}, notas de crédito y saldos de apertura que todavía no se han aplicado.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Clientes con {favorTerms().term}</p>
            <p className="text-lg font-black tabular-nums" data-testid="favor-customers-count">{totals ? totals.customers : '—'}</p>
          </div>
          <div className="rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total ({baseCurrency})</p>
            <p className="text-lg font-black tabular-nums text-emerald-600">{totals ? formatExplicitAmount(totals.totalBase, baseCurrency as any) : '—'}</p>
          </div>
          <div className="relative ml-auto w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar cliente…" aria-label={`Buscar cliente con ${favorTerms().term}`} className="h-10 rounded-xl pl-9" />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border/60" data-testid="favor-table-scroll">
          <table className="w-full min-w-[640px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 top-0 z-30 w-10 border-b border-border/60 bg-card px-2 py-2" aria-label="Expandir" />
                <th className="sticky top-0 z-20 border-b border-border/60 bg-card px-3 py-2 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground">Cliente</th>
                <th className="sticky top-0 z-20 border-b border-border/60 bg-card px-3 py-2 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Documentos</th>
                <th className="sticky top-0 z-20 border-b border-border/60 bg-card px-3 py-2 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Saldo por moneda</th>
                <th className="sticky top-0 z-20 border-b border-border/60 bg-card px-3 py-2 text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground">Total ({baseCurrency})</th>
                {canReconcile && <th className="sticky right-0 top-0 z-30 border-b border-border/60 bg-card px-3 py-2" aria-label="Acciones" />}
              </tr>
            </thead>
            <tbody>
              {query.isPending && Array.from({ length: 5 }).map((_, index) => (
                <tr key={`sk-${index}`}><td colSpan={canReconcile ? 6 : 5} className="p-3"><Skeleton className="h-6 w-full" /></td></tr>
              ))}
              {query.isError && <tr><td colSpan={canReconcile ? 6 : 5} role="alert" className="p-6 text-center text-sm text-destructive">No se pudo cargar la lista. <button type="button" className="underline" onClick={() => void query.refetch()}>Reintentar</button></td></tr>}
              {!query.isPending && !query.isError && !rows.length && <tr><td colSpan={canReconcile ? 6 : 5} className="p-8 text-center text-sm text-muted-foreground">{debounced ? 'Ningún cliente coincide con la búsqueda.' : 'No hay clientes con ' + favorTerms().term + '.'}</td></tr>}
              {rows.map((row) => {
                const isOpen = expanded === row.customerId;
                return (
                  <Fragment key={row.customerId}>
                    <tr className="group hover:bg-muted/30">
                      <td className="sticky left-0 z-10 border-b border-border/40 bg-card px-2 py-2 group-hover:bg-muted/30">
                        <Button type="button" variant="ghost" size="icon" className="size-8 rounded-lg" aria-expanded={isOpen} aria-label={`${isOpen ? 'Ocultar' : 'Ver'} detalle de ${row.name}`} onClick={() => setExpanded(isOpen ? null : row.customerId)}>
                          {isOpen ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                        </Button>
                      </td>
                      <td className="border-b border-border/40 px-3 py-2 font-semibold">{row.name}{row.code && <span className="ml-2 text-[10px] font-mono text-muted-foreground">{row.code}</span>}</td>
                      <td className="border-b border-border/40 px-3 py-2 text-right tabular-nums">{row.documents}</td>
                      <td className="border-b border-border/40 px-3 py-2 text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          {row.byCurrency.map((item) => <Badge key={item.currency} variant="secondary" className="tabular-nums">{formatExplicitAmount(item.amount, item.currency as any)}</Badge>)}
                        </div>
                      </td>
                      <td className="border-b border-border/40 px-3 py-2 text-right font-black tabular-nums text-emerald-600">{formatExplicitAmount(row.totalBase, baseCurrency as any)}</td>
                      {canReconcile && (
                        <td className="sticky right-0 z-10 border-b border-border/40 bg-card px-3 py-2 text-right group-hover:bg-muted/30">
                          <Button type="button" size="sm" variant="outline" className="h-8 gap-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest" onClick={() => onReconcile(row.customerId)}>
                            <ArrowLeftRight className="size-3.5" /> Conciliar
                          </Button>
                        </td>
                      )}
                    </tr>
                    {isOpen && (
                      <tr><td colSpan={canReconcile ? 6 : 5} className="border-b border-border/40 bg-muted/20 p-0"><FavorDetail customerId={row.customerId} enabled /></td></tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" data-testid="favor-pagination">
          <span>{meta ? `${meta.total} cliente${meta.total === 1 ? '' : 's'} · página ${meta.page} de ${totalPages}` : ''}</span>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5">Por página
              <select value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value) as (typeof PAGE_SIZES)[number]); setPage(1); }} className="h-8 rounded-lg border border-input bg-background px-2 text-xs" aria-label="Clientes por página">
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <Button type="button" variant="outline" size="icon" className="size-8" disabled={page <= 1} onClick={() => setPage(1)} aria-label="Primera página"><ChevronsLeft className="size-4" /></Button>
            <Button type="button" variant="outline" size="icon" className="size-8" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))} aria-label="Página anterior"><ChevronLeft className="size-4" /></Button>
            <Button type="button" variant="outline" size="icon" className="size-8" disabled={page >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))} aria-label="Página siguiente"><ChevronRight className="size-4" /></Button>
            <Button type="button" variant="outline" size="icon" className="size-8" disabled={page >= totalPages} onClick={() => setPage(totalPages)} aria-label="Última página"><ChevronsRight className="size-4" /></Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
