/**
 * Tarea con horario: se guarda como una tarea normal (vence a la hora «hasta», con su duración estimada) y una marca
 * legible en los campos personalizados. Así no cambia la base de datos y sigue apareciendo en «Tareas».
 */
export const SCHEDULE_FIELD = 'Horario';

const pad = (value: number) => String(value).padStart(2, '0');

const toTime = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
/** Formato del selector de fecha y hora: aaaa-mm-ddThh:mm en hora local. */
export const toPickerValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${toTime(date)}`;

export function parsePickerValue(value: string): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export const scheduleText = (start: Date, end: Date) => `${toTime(start)} - ${toTime(end)}`;

/** Inicio y fin de una tarea con horario. Si luego se cambia el vencimiento, el bloque se mueve con él. */
export function scheduledRange(task: any): { start: Date; end: Date } | null {
  const minutes = Number(task?.estimatedMinutes);
  if (!task?.customFields?.[SCHEDULE_FIELD] || !task?.dueDate || !Number.isFinite(minutes) || minutes <= 0) return null;
  const end = new Date(task.dueDate);
  if (Number.isNaN(end.getTime())) return null;
  return { start: new Date(end.getTime() - minutes * 60_000), end };
}
