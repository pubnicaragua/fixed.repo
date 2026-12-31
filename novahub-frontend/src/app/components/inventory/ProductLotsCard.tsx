import { useState } from 'react';
import { CalendarDays, Check, Loader2 } from 'lucide-react';
import { inventoryService } from '../../services/inventario.service';
import { toast } from '@/app/services/toast';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Calendar } from '../ui/calendar';
import { Card } from '../ui/card';
import { Input } from '../ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';

const isoToText = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
const pad = (value: number) => String(value).padStart(2, '0');
const dateToText = (date: Date) => `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;

/** DD/MM/AAAA → fecha, solo si existe en el calendario. */
function parseDate(text: string): Date | undefined {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day, 12);
  return year >= 2000 && date.getDate() === day && date.getMonth() === month - 1 ? date : undefined;
}

function LotRow({ lot, canEdit, onSaved }: { lot: any; canEdit: boolean; onSaved: () => void }) {
  const saved = isoToText(lot.manufactureDate);
  const [text, setText] = useState(saved);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const expiry = String(lot.expirationDate || '').slice(0, 10);
  const expired = Boolean(expiry) && parseDate(isoToText(expiry))!.getTime() < new Date().setHours(0, 0, 0, 0);
  const date = parseDate(text);
  const problem = text.length === 10 && !date
    ? 'Esa fecha no es válida.'
    : date && date.getTime() > new Date().setHours(23, 59, 59, 999)
      ? 'La fabricación no puede ser una fecha futura.'
      : date && expiry && text.split('/').reverse().join('-') > expiry ? 'No puede ser posterior al vencimiento.' : '';
  const canSave = canEdit && text !== saved && !problem && (!text || Boolean(date));

  const save = async () => {
    setSaving(true);
    try {
      await inventoryService.updateLot(lot.id, { manufactureDate: text ? text.split('/').reverse().join('-') : null });
      toast.success('Fecha de fabricación guardada');
      onSaved();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo guardar la fecha de fabricación');
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="min-w-0 rounded-lg border border-border/60 bg-muted/20 p-3">
      <div className="grid min-w-0 grid-cols-2 gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Lote</p>
          <p className="break-all text-sm font-bold">{lot.number}</p>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Vence</p>
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
            {expiry ? isoToText(expiry) : 'Sin fecha'}
            {expired && <Badge variant="destructive">Vencido</Badge>}
          </p>
        </div>
      </div>
      <div className="mt-3 border-t border-border/60 pt-3">
        <p className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">Fecha de fabricación</p>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex w-44 max-w-full gap-1">
            <Input type="text" inputMode="numeric" aria-label={`Fecha de fabricación del lote ${lot.number}`} aria-invalid={Boolean(problem) || undefined} placeholder="DD/MM/AAAA" disabled={!canEdit || saving} value={text}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, '').slice(0, 8);
                setText([digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/'));
              }}
              className="h-8 min-w-0 flex-1 text-xs" />
            <Popover open={open} onOpenChange={setOpen}>
              <PopoverTrigger asChild>
                <button type="button" disabled={!canEdit || saving} aria-label="Abrir calendario de fabricación" className="flex size-8 shrink-0 items-center justify-center rounded-md border border-input bg-background hover:bg-muted">
                  <CalendarDays className="size-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-auto p-0">
                <Calendar selected={date} onSelect={(picked) => { if (!picked) return; setText(dateToText(picked)); setOpen(false); }} />
              </PopoverContent>
            </Popover>
          </div>
          {canEdit && (
            <Button type="button" size="sm" className="h-8 px-3 text-xs" disabled={!canSave || saving} onClick={() => void save()}>
              {saving ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Check className="mr-2 size-4" />}Guardar
            </Button>
          )}
        </div>
        {problem && <p className="mt-1 text-[11px] text-rose-500" role="alert">{problem}</p>}
      </div>
    </li>
  );
}

export function ProductLotsCard({ lots, canEdit, onSaved }: { lots: any[]; canEdit: boolean; onSaved: () => void }) {
  return (
    <Card className="min-w-0 p-4">
      <p className="mb-3 text-sm font-bold">Lotes y fechas de vencimiento</p>
      <ul className="space-y-3">
        {lots.map((lot) => <LotRow key={`${lot.id}-${lot.manufactureDate || ''}`} lot={lot} canEdit={canEdit} onSaved={onSaved} />)}
      </ul>
    </Card>
  );
}
