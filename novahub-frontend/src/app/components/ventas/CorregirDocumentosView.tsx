import { useEffect, useState } from 'react';
import { toast } from '@/app/services/toast';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import { Input } from '../ui/input';
import { getApiErrorMessage } from '../../services/api';
import { DOCUMENT_TYPES, numberingService, type Census, type FoundDocument } from './configuracion-numeracion';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';

const SELECT = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm';

export function CorregirDocumentosView({ initial }: { initial?: { type: string; number: string } }) {
  const [type, setType] = useState(initial?.type || 'INVOICE');
  const [query, setQuery] = useState(initial?.number || '');
  const [found, setFound] = useState<FoundDocument[]>([]);
  const [selected, setSelected] = useState<FoundDocument | null>(null);
  const [free, setFree] = useState<Census['rows']>([]);
  const [target, setTarget] = useState('');
  const [targetPrefix, setTargetPrefix] = useState('');
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());

  const prefixOf = (value: string) => value.match(/^(.*?)-?\d+$/)?.[1] ?? '';
  const fullTarget = target ? (targetPrefix ? `${targetPrefix}-${target}` : target) : '';
  const availability = useDocumentNumberAvailability({ mode: 'settings', type, id: selected?.id }, fullTarget, Boolean(selected && target));
  const reset = () => { setSelected(null); setTarget(''); setTargetPrefix(''); setReason(''); setConfirmed(false); setFree([]); };

  const search = async () => {
    reset();
    try { setFound(await numberingService.documents(type, query.trim())); }
    catch (err) { toast.error(getApiErrorMessage(err, 'No se pudo buscar el documento.')); }
  };

  useEffect(() => {
    if (!selected) return;
    let active = true;
    const prefix = selected.number.match(/^(.*?)-?\d+$/)?.[1] || '';
    numberingService.census({ type, prefix, filter: 'AVAILABLE', page: 1 })
      .then((value) => { if (active) setFree(value.rows); })
      .catch((err) => toast.error(getApiErrorMessage(err, 'No se pudieron cargar los números libres.')));
    return () => { active = false; };
  }, [selected, type]);

  const save = async () => {
    if (!selected || !availability.data?.available) return;
    setSaving(true);
    try {
      const done = await numberingService.correct({ type, id: selected.id, expectedNumber: selected.number, number: fullTarget.toUpperCase(), reason: reason.trim(), confirmed }, requestKey);
      toast.success(`${done.previousNumber} pasó a ${done.number}.`);
      reset(); setFound([]); setQuery(done.number); setRequestKey(crypto.randomUUID());
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'No se pudo corregir el número.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-border/50 shadow-sm">
      <CardContent className="space-y-4 pt-6">
        <form className="grid gap-3 sm:grid-cols-[14rem_1fr_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); void search(); }}>
          <label className="text-sm">Documento
            <select className={SELECT} value={type} onChange={(event) => { setType(event.target.value); setFound([]); reset(); }}>
              {DOCUMENT_TYPES.filter((item) => item.editable).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <label className="text-sm">Número actual
            <Input value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <Button type="submit" disabled={query.trim().length < 2}>Buscar</Button>
        </form>

        {found.length > 0 && !selected && (
          <ul className="divide-y divide-border/60">
            {found.map((document) => (
              <li key={document.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="font-mono font-bold">{document.number}</span>
                <span className="text-muted-foreground">{new Date(document.date).toLocaleDateString('es')}</span>
                <Button variant="outline" size="sm" className="ml-auto" onClick={() => { setSelected(document); setTargetPrefix(prefixOf(document.number)); }}>Elegir</Button>
              </li>
            ))}
          </ul>
        )}

        {selected && (
          <div className="max-w-xl space-y-3">
            <p className="text-sm">Número actual: <strong className="font-mono">{selected.number}</strong></p>
            <div className="grid grid-cols-[minmax(7rem,10rem)_1fr] gap-2 text-sm">
              <label>Prefijo
                <select className={SELECT + ' mt-1 font-mono'} value={targetPrefix} onChange={(event) => setTargetPrefix(event.target.value)}>
                  {[...new Set([prefixOf(selected.number), targetPrefix])].map((item) => <option key={item || 'none'} value={item}>{item || 'Sin prefijo'}</option>)}
                </select>
              </label>
              <label>Número nuevo
                <Input value={target} list="free-numbers" inputMode="numeric" maxLength={10} placeholder="Solo el número, p. ej. 26081" onChange={(event) => setTarget(event.target.value.replace(/\D/g, ''))} />
                <datalist id="free-numbers">
                  {free.map((row) => <option key={row.from} value={String(row.number).replace(/^.*?-?(\d+)$/, '$1')}>{row.numberTo ? `libre hasta ${row.numberTo}` : 'libre'}</option>)}
                </datalist>
              </label>
            </div>
            <NumberAvailabilityFeedback check={availability} />
            <label className="block text-sm">Motivo
              <Input value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} />
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
              Verifiqué que el número nuevo no se usó fuera del sistema.
            </label>
            {fullTarget && <p className="text-sm text-muted-foreground">El documento pasará de {selected.number} a {fullTarget}; {selected.number} quedará libre.</p>}
            <div className="flex gap-2">
              <Button disabled={!target.trim() || !availability.data?.available || reason.trim().length < 5 || !confirmed || saving} onClick={() => void save()}>Cambiar número</Button>
              <Button variant="outline" onClick={reset}>Cancelar</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
