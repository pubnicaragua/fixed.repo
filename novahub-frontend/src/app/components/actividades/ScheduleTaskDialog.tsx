import { useEffect, useState } from 'react';
import { ListTodo, Loader2 } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { DateTimePickerField } from '../ui/DateTimePickerField';
import { Textarea } from '../ui/textarea';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { toast } from '@/app/services/toast';
import { tasksService } from '../../services/actividades.service';
import { formatWorked } from './calendarLayout';
import { parsePickerValue, SCHEDULE_FIELD, scheduleText, toPickerValue } from './taskSchedule';

export interface ScheduleDraft {
  start: Date;
  end: Date;
  /** Si viene, se cambia el horario de esta tarea en lugar de crear otra. */
  task?: any;
}

interface ScheduleTaskDialogProps {
  draft: ScheduleDraft | null;
  people: any[];
  currentUserId?: string;
  onClose: () => void;
  onSaved: () => void;
}

const NOBODY = 'NONE';

export function ScheduleTaskDialog({ draft, people, currentUserId, onClose, onSaved }: ScheduleTaskDialogProps) {
  const [form, setForm] = useState({ title: '', from: '', to: '', assignee: NOBODY, description: '' });
  const [saving, setSaving] = useState(false);
  const editing = Boolean(draft?.task);

  useEffect(() => {
    if (!draft) return;
    setForm({
      title: draft.task?.title || '',
      from: toPickerValue(draft.start),
      to: toPickerValue(draft.end),
      assignee: draft.task?.assignments?.[0]?.userId || draft.task?.assignedToId || currentUserId || NOBODY,
      description: draft.task?.description || '',
    });
  }, [draft, currentUserId]);

  const start = parsePickerValue(form.from);
  const end = parsePickerValue(form.to);
  const minutes = start && end ? Math.round((end.getTime() - start.getTime()) / 60_000) : 0;
  const valid = Boolean(form.title.trim() && start && end && minutes > 0);

  const save = async () => {
    if (!valid || !start || !end) return;
    setSaving(true);
    try {
      const schedule = {
        dueDate: end.toISOString(),
        estimatedMinutes: minutes,
        customFields: { ...(draft?.task?.customFields || {}), [SCHEDULE_FIELD]: scheduleText(start, end) },
      };
      if (editing) {
        await tasksService.update(String(draft!.task.id), schedule as any);
      } else {
        await tasksService.create({
          ...schedule,
          title: form.title.trim(),
          description: form.description,
          priority: 'MEDIUM' as any,
          assignedTo: (form.assignee === NOBODY ? [] : [form.assignee]) as any,
        } as any);
      }
      toast.success(editing ? 'Horario actualizado' : 'Tarea agregada al calendario');
      onSaved();
      onClose();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || error?.message || 'No se pudo guardar la tarea');
    } finally {
      setSaving(false);
    }
  };

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));
  /** Al mover el inicio, el fin se corre igual para conservar la duración. */
  const setFrom = (value: string) => setForm((current) => {
    const next = parsePickerValue(value);
    if (!next) return { ...current, from: value };
    const before = parsePickerValue(current.from);
    const until = parsePickerValue(current.to);
    const length = before && until && until > before ? until.getTime() - before.getTime() : 60 * 60_000;
    return { ...current, from: value, to: toPickerValue(new Date(next.getTime() + length)) };
  });

  return (
    <Dialog open={Boolean(draft)} onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-black tracking-tight">
            <ListTodo className="size-5 text-primary" /> {editing ? 'Cambiar horario' : 'Nueva tarea'}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-title" className="text-xs font-bold">¿Qué vas a realizar? <span className="text-destructive">*</span></Label>
            <Input id="schedule-title" autoFocus disabled={editing} value={form.title} onChange={(e) => set('title')(e.target.value)} placeholder="Ej. Revisar inventario" className="h-10 rounded-xl" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Inicio</Label>
              <DateTimePickerField value={form.from} onChange={setFrom} placeholder="Fecha y hora de inicio" ariaLabel="Inicio" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Fin</Label>
              <DateTimePickerField value={form.to} onChange={set('to')} minDate={form.from || undefined} placeholder="Fecha y hora de finalización" ariaLabel="Fin" />
            </div>
          </div>
          <p className={minutes > 0 ? '-mt-2 text-xs font-bold text-primary' : '-mt-2 text-xs font-bold text-destructive'} aria-live="polite">
            {minutes > 0 ? `Duración: ${formatWorked(minutes)}` : !start || !end ? 'Elige el inicio y el fin.' : 'El fin debe ser después del inicio.'}
          </p>
          {!editing && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Responsable</Label>
                <Select value={form.assignee} onValueChange={set('assignee')}>
                  <SelectTrigger className="h-10 rounded-xl text-sm" aria-label="Responsable"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NOBODY}>Sin responsable</SelectItem>
                    {currentUserId && !people.some((person: any) => person.id === currentUserId) && <SelectItem value={currentUserId}>Yo</SelectItem>}
                    {people.map((person: any) => <SelectItem key={person.id} value={person.id}>{person.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="schedule-notes" className="text-xs font-bold">Detalle <span className="font-normal text-muted-foreground">(opcional)</span></Label>
                <Textarea id="schedule-notes" value={form.description} onChange={(e) => set('description')(e.target.value)} className="min-h-20 rounded-xl" />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" className="rounded-xl" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button type="button" className="rounded-xl" onClick={() => void save()} disabled={saving || !valid}>
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}{editing ? 'Guardar horario' : 'Guardar tarea'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
