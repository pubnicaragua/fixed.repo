import { useEffect, useState } from 'react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { getApiErrorMessage } from '../../services/api';
import { DOCUMENT_NAME, DOCUMENT_TYPES, numberingService, type Census, type CensusFilter, type NumberState, type OpenDocument } from './configuracion-numeracion';

const STATE_LABEL: Record<NumberState, string> = {
  UNUSED: 'Sin usar',
  FREED: 'Libre (lo dejó una anulada)',
  CANCELLED: 'En un documento anulado',
  USED: 'Usado',
};
const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

export function ConsecutivosView({ onCorrect, onOpenDocument }: { onCorrect: (type: string, number: string) => void; onOpenDocument: OpenDocument }) {
  const [type, setType] = useState('INVOICE');
  const [prefix, setPrefix] = useState<string | undefined>();
  const [filter, setFilter] = useState<CensusFilter>('AVAILABLE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ key: string; data?: Census; error?: string }>({ key: '' });
  const key = JSON.stringify([type, prefix, filter, search, page]);
  const loading = result.key !== key;
  const data = result.data;

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      numberingService.census({ type, prefix, filter, search: search || undefined, page })
        .then((value) => { if (active) setResult({ key, data: value }); })
        .catch((err) => { if (active) setResult({ key, error: getApiErrorMessage(err, 'No se pudieron cargar los consecutivos.') }); });
    }, search ? 300 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [key, type, prefix, filter, search, page]);

  const editable = DOCUMENT_TYPES.find((item) => item.id === type)?.editable;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <Card className="border-border/50 shadow-sm">
      <CardContent className="space-y-4 pt-6">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Documento
            <select className={SELECT} value={type} onChange={(event) => { setType(event.target.value); setPrefix(undefined); setPage(1); }}>
              {DOCUMENT_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-sm">Serie
            <select className={SELECT} value={data?.prefix ?? ''} onChange={(event) => { setPrefix(event.target.value); setPage(1); }}>
              {(data?.prefixes || []).map((item) => <option key={item.prefix} value={item.prefix}>{item.prefix || 'Sin prefijo'}</option>)}
            </select>
          </label>
          <label className="text-sm">Mostrar
            <select className={SELECT} value={filter} onChange={(event) => { setFilter(event.target.value as CensusFilter); setPage(1); }}>
              <option value="AVAILABLE">Sin utilizar</option>
              <option value="CANCELLED">Anulados</option>
              <option value="ALL">Todos</option>
            </select>
          </label>
          <label className="text-sm">Buscar número
            <Input value={search} inputMode="numeric" placeholder="Ej. 26080" onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
          </label>
        </div>

        {result.error && !loading && <p role="alert" className="text-sm text-destructive">{result.error}</p>}
        {loading && <p className="text-sm text-muted-foreground">Cargando…</p>}
        {!loading && data && (
          <>
            {data.nextNumber && (
              <p className="text-sm">Siguiente número: <strong className="font-mono text-base text-primary">{data.nextNumber}</strong></p>
            )}
            {data.summary && (
              <p className="text-sm text-muted-foreground">
                Más alto: <strong className="text-foreground">{data.summary.highest}</strong> · Más bajo: <strong className="text-foreground">{data.summary.lowest}</strong>{data.summary.lowestFree ? <> · Libre más bajo: <strong className="text-foreground">{data.summary.lowestFree}</strong></> : null} · Usados: {data.summary.used} · Sin utilizar: <strong className="text-foreground">{data.summary.available}</strong> · Anulados: {data.summary.cancelled}
                {data.summary.unrecognized ? ` · Con otro formato: ${data.summary.unrecognized}` : ''}
              </p>
            )}
            <ul className="divide-y divide-border/60">
              {data.rows.map((row) => (
                <li key={row.from} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
                  <span className="font-mono font-bold">{row.numberTo ? `${row.numberTo} a ${row.number}` : row.number}</span>
                  <Badge variant={row.state === 'USED' ? 'secondary' : 'outline'}>{STATE_LABEL[row.state]}</Badge>
                  {row.count > 1 && <span className="text-muted-foreground">{row.count} números</span>}
                  {row.documents[0]?.date && <span className="text-muted-foreground">{new Date(row.documents[0].date).toLocaleDateString('es')}</span>}
                  {row.documents.length > 0 && (
                    <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
                      {row.documents.map((document) => {
                        const documentType = document.documentType || type;
                        return (
                          <span key={document.id} className="flex items-center gap-1">
                            {search && <span className="text-muted-foreground">Es {DOCUMENT_NAME[documentType]}{document.number !== row.number ? ` (${document.number})` : ''}</span>}
                            <Button variant="outline" size="sm" onClick={() => onOpenDocument(documentType, document.id, document.number)}>Ver detalle</Button>
                          </span>
                        );
                      })}
                      {editable && row.state === 'USED' && <Button variant="ghost" size="sm" onClick={() => onCorrect(type, row.number)}>Corregir</Button>}
                    </div>
                  )}
                </li>
              ))}
              {!data.rows.length && <li className="py-4 text-sm text-muted-foreground">No hay números para este filtro.</li>}
            </ul>
            {pages > 1 && (
              <div className="flex items-center justify-end gap-3 text-sm">
                <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <span>{page} de {pages}</span>
                <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
