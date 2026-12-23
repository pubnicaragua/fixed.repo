import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CheckCircle2, Flag, Video, CalendarDays, Hammer, ListTodo } from 'lucide-react';
import { format, isSameDay, isToday } from 'date-fns';
import { es } from 'date-fns/locale';
import { cn } from '../ui/utils';
import { formatWorked, layoutDay, summarizeDay, visibleHourRange, type CalendarItemKind } from './calendarLayout';

/** Elemento del calendario ya normalizado: un evento, una reunión, el vencimiento de una tarea o un tramo de trabajo registrado. */
export interface CalItem {
  id: string;
  kind: CalendarItemKind;
  title: string;
  start: Date;
  end: Date;
  /** Registro original (evento o tarea) para abrir su detalle. */
  raw: any;
  /** Para tareas: estado, y si el vencimiento ya pasó sin cerrarse. */
  status?: string;
  overdue?: boolean;
  /** Tarea con horario «desde – hasta»: se pinta como un bloque de esa duración. */
  scheduled?: boolean;
  subtitle?: string;
}

const HOUR_HEIGHT = 56;
const GUTTER = '3.5rem';

const hourLabel = (hour: number) => format(new Date(2026, 0, 1, hour), 'h a', { locale: es }).toLowerCase();

const kindStyle = (item: CalItem): string => {
  if (item.kind === 'event') return 'border-emerald-500 bg-emerald-500/15 text-emerald-900 dark:text-emerald-100';
  if (item.kind === 'meeting') return 'border-violet-500 bg-violet-500/15 text-violet-900 dark:text-violet-100';
  if (item.kind === 'work') return 'border-dashed border-sky-500 bg-sky-500/10 text-sky-900 dark:text-sky-100';
  const status = String(item.status || '').toUpperCase();
  if (status === 'COMPLETED') return 'border-muted-foreground/50 bg-muted text-muted-foreground';
  if (item.overdue) return 'border-destructive bg-destructive/10 text-destructive';
  if (item.scheduled) return 'border-primary bg-primary/10 text-foreground';
  return 'border-blue-500 bg-blue-500/15 text-blue-900 dark:text-blue-100';
};

const KindIcon = ({ item }: { item: CalItem }) => {
  if (item.kind === 'meeting') return <Video className="size-3 shrink-0" aria-hidden="true" />;
  if (item.kind === 'event') return <CalendarDays className="size-3 shrink-0" aria-hidden="true" />;
  if (item.kind === 'work') return <Hammer className="size-3 shrink-0" aria-hidden="true" />;
  if (item.scheduled && String(item.status || '').toUpperCase() !== 'COMPLETED') return <ListTodo className="size-3 shrink-0" aria-hidden="true" />;
  return String(item.status || '').toUpperCase() === 'COMPLETED'
    ? <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
    : <Flag className="size-3 shrink-0" aria-hidden="true" />;
};

const kindLabel: Record<CalendarItemKind, string> = {
  event: 'Evento', meeting: 'Reunión', 'task-due': 'Vence la tarea', work: 'Trabajo registrado',
};

interface CalendarTimeGridProps {
  days: Date[];
  items: CalItem[];
  onOpen: (item: CalItem) => void;
  /** En la vista de semana, tocar el encabezado de un día abre ese día. */
  onSelectDay?: (day: Date) => void;
  /** Clic o arrastre sobre un hueco: entrega el tramo elegido. */
  onCreateRange?: (start: Date, end: Date) => void;
  /** Arrastrar un bloque a otro día u hora. Solo se mueve lo que `canMove` permita. */
  canMove?: (item: CalItem) => boolean;
  onMove?: (item: CalItem, newStart: Date) => void;
}

interface Moving {
  item: CalItem;
  x: number;
  y: number;
  /** Distancia entre el inicio del elemento y el punto del que se agarró, en milisegundos. */
  grab: number;
  /** Destino mientras se arrastra; null hasta que el puntero se mueve lo suficiente. */
  target: { day: number; start: Date } | null;
}

const SNAP_MINUTES = 15;
const FREE_STRIP_PX = 22;

/** Cuadrícula por hora y por día: lo agendado, lo que vence y el trabajo realmente registrado, cada cosa en su hora. */
export function CalendarTimeGrid({ days, items, onOpen, onSelectDay, onCreateRange, canMove, onMove }: CalendarTimeGridProps) {
  const [moving, setMoving] = useState<Moving | null>(null);
  const columnRefs = useRef<Array<HTMLDivElement | null>>([]);
  /** Al soltar un arrastre el navegador también emite un clic: este aviso evita abrir el detalle. */
  const justMoved = useRef(false);
  const [drag, setDrag] = useState<{ day: number; from: number; to: number } | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const { startHour, endHour } = useMemo(() => visibleHourRange(items, days), [items, days]);
  const hours = useMemo(() => Array.from({ length: endHour - startHour }, (_, index) => startHour + index), [startHour, endHour]);
  const totalHeight = hours.length * HOUR_HEIGHT;
  const columns = `${GUTTER} repeat(${days.length}, minmax(0, 1fr))`;
  const freeStrip = onCreateRange ? FREE_STRIP_PX : 0;
  const nowOffset = ((now.getHours() * 60 + now.getMinutes()) / 60 - startHour) * HOUR_HEIGHT;

  const minutesAt = (event: ReactPointerEvent<HTMLDivElement>) => {
    const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
    const raw = startHour * 60 + (offset / HOUR_HEIGHT) * 60;
    return Math.min(endHour * 60, Math.max(startHour * 60, Math.floor(raw / SNAP_MINUTES) * SNAP_MINUTES));
  };
  const atMinutes = (day: Date, minutes: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.min(minutes, 23 * 60 + 59));
  /** Día y hora bajo el puntero; la columna se busca por posición porque el puntero queda capturado por el bloque. */
  const pointAt = (x: number, y: number) => {
    const dayIndex = columnRefs.current.slice(0, days.length).findIndex((column) => {
      const rect = column?.getBoundingClientRect();
      return Boolean(rect && x >= rect.left && x < rect.right);
    });
    if (dayIndex < 0) return null;
    const top = columnRefs.current[dayIndex]!.getBoundingClientRect().top;
    const minutes = startHour * 60 + ((y - top) / HOUR_HEIGHT) * 60;
    const day = days[dayIndex];
    return { day: dayIndex, time: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.round(minutes)) };
  };
  const snapDate = (date: Date) => {
    const step = SNAP_MINUTES * 60_000;
    const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    return new Date(midnight + Math.round((date.getTime() - midnight) / step) * step);
  };
  /** Con un clic se propone una hora; arrastrando, el tramo marcado. */
  const finishDrag = (day: Date, from: number, to: number) => {
    const first = Math.min(from, to);
    const last = from === to ? first + 60 : Math.max(from, to) + SNAP_MINUTES;
    onCreateRange?.(atMinutes(day, first), atMinutes(day, last));
  };

  const placedByDay = useMemo(
    () => days.map((day) => layoutDay(items, day, startHour, HOUR_HEIGHT)),
    [days, items, startHour],
  );

  return (
    <div className="max-h-[72vh] overflow-auto rounded-3xl border border-border/50 bg-card/80 shadow-sm" data-testid="calendar-time-grid">
      <div style={{ minWidth: days.length > 1 ? '46rem' : undefined }}>
        <div className="sticky top-0 z-30 grid border-b border-border/50 bg-card" style={{ gridTemplateColumns: columns }}>
          <div className="border-r border-border/30" aria-hidden="true" />
          {days.map((day) => {
            const summary = summarizeDay(items, day);
            const today = isToday(day);
            const content = (
              <>
                <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{format(day, 'EEE', { locale: es })}</span>
                <span className={cn('flex size-8 items-center justify-center rounded-full text-sm font-black', today ? 'bg-primary text-primary-foreground' : 'text-foreground')}>{format(day, 'd')}</span>
                <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[10px] font-semibold text-muted-foreground">
                  {summary.events + summary.meetings > 0 && <span title="Eventos y reuniones">{summary.events + summary.meetings} citas</span>}
                  {summary.dues > 0 && <span title="Tareas que vencen">{summary.dues} vencen</span>}
                  {summary.workedMinutes > 0 && <span title="Trabajo registrado en tareas" className="text-sky-700 dark:text-sky-300">{formatWorked(summary.workedMinutes)}</span>}
                  {summary.events + summary.meetings + summary.dues + summary.workedMinutes === 0 && <span>Libre</span>}
                </span>
              </>
            );
            return onSelectDay && days.length > 1 ? (
              <button key={day.toISOString()} type="button" onClick={() => onSelectDay(day)} className="flex min-w-0 flex-col items-center gap-1 border-r border-border/30 px-1 py-2 transition-colors hover:bg-muted/40" aria-label={`Abrir ${format(day, "EEEE d 'de' MMMM", { locale: es })}`}>
                {content}
              </button>
            ) : (
              <div key={day.toISOString()} className="flex min-w-0 flex-col items-center gap-1 border-r border-border/30 px-1 py-2">{content}</div>
            );
          })}
        </div>

        <div className="grid" style={{ gridTemplateColumns: columns }}>
          <div className="relative border-r border-border/30" style={{ height: totalHeight }}>
            {hours.map((hour, index) => (
              <span key={hour} className="absolute right-2 -translate-y-1/2 text-[10px] font-semibold tabular-nums text-muted-foreground" style={{ top: index === 0 ? 8 : index * HOUR_HEIGHT }}>
                {hourLabel(hour)}
              </span>
            ))}
          </div>
          {days.map((day, dayIndex) => (
            <div
              key={day.toISOString()}
              ref={(node) => { columnRefs.current[dayIndex] = node; }}
              className={cn('relative min-w-0 select-none border-r border-border/30', isToday(day) && 'bg-primary/[0.03]', onCreateRange && 'cursor-cell')}
              style={{ height: totalHeight }}
              data-testid="calendar-day-column"
              onPointerDown={(event) => {
                if (!onCreateRange || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
                // En pantallas táctiles el arrastre desplaza la página: allí basta con tocar (onPointerUp).
                const from = minutesAt(event);
                if (event.pointerType !== 'touch') event.currentTarget.setPointerCapture(event.pointerId);
                setDrag({ day: dayIndex, from, to: from });
              }}
              onPointerMove={(event) => {
                if (drag?.day !== dayIndex || event.pointerType === 'touch') return;
                const to = minutesAt(event);
                if (to !== drag.to) setDrag({ ...drag, to });
              }}
              onPointerUp={() => {
                if (drag?.day !== dayIndex) return;
                setDrag(null);
                finishDrag(day, drag.from, drag.to);
              }}
              onPointerCancel={() => setDrag(null)}
            >
              {drag?.day === dayIndex && drag.from !== drag.to && (
                <div
                  className="pointer-events-none absolute inset-x-0.5 z-20 rounded-md border-2 border-primary bg-primary/15 px-1.5 text-[10px] font-bold text-primary"
                  style={{ top: ((Math.min(drag.from, drag.to) - startHour * 60) / 60) * HOUR_HEIGHT, height: ((Math.abs(drag.to - drag.from) + SNAP_MINUTES) / 60) * HOUR_HEIGHT }}
                >
                  {format(atMinutes(day, Math.min(drag.from, drag.to)), 'h:mm a')} – {format(atMinutes(day, Math.max(drag.from, drag.to) + SNAP_MINUTES), 'h:mm a')}
                </div>
              )}
              {hours.map((hour, index) => (
                <div key={hour} className="absolute inset-x-0 border-t border-border/40" style={{ top: index * HOUR_HEIGHT }} aria-hidden="true" />
              ))}
              {hours.map((hour, index) => (
                <div key={`half-${hour}`} className="absolute inset-x-0 border-t border-dashed border-border/20" style={{ top: index * HOUR_HEIGHT + HOUR_HEIGHT / 2 }} aria-hidden="true" />
              ))}
              {isSameDay(day, now) && nowOffset >= 0 && nowOffset <= totalHeight && (
                <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center" style={{ top: nowOffset }} aria-hidden="true">
                  <span className="-ml-1 size-2 rounded-full bg-primary" />
                  <span className="h-px flex-1 bg-primary" />
                </div>
              )}
              {moving?.target?.day === dayIndex && (
                <div
                  className="pointer-events-none absolute inset-x-0.5 z-30 overflow-hidden rounded-md border-2 border-dashed border-primary bg-primary/15 px-1.5 text-[10px] font-bold text-primary"
                  style={{
                    top: ((moving.target.start.getHours() * 60 + moving.target.start.getMinutes()) / 60 - startHour) * HOUR_HEIGHT,
                    height: Math.max(24, ((moving.item.end.getTime() - moving.item.start.getTime()) / 3_600_000) * HOUR_HEIGHT),
                  }}
                >
                  <span className="block truncate">{format(moving.target.start, 'h:mm a')} · {moving.item.title}</span>
                </div>
              )}
              {placedByDay[dayIndex].map((placed) => {
                const item = placed.item as CalItem;
                const compact = placed.height < 34;
                return (
                  <button
                    key={`${item.kind}-${item.id}-${placed.start.getTime()}`}
                    type="button"
                    onClick={() => {
                      if (justMoved.current) { justMoved.current = false; return; }
                      onOpen(item);
                    }}
                    onPointerDown={(event) => {
                      justMoved.current = false;
                      // Con el dedo se desplaza la página; arrastrar es solo con ratón o lápiz.
                      if (!onMove || !canMove?.(item) || event.button !== 0 || event.pointerType === 'touch') return;
                      const point = pointAt(event.clientX, event.clientY);
                      if (!point) return;
                      event.currentTarget.setPointerCapture(event.pointerId);
                      setMoving({ item, x: event.clientX, y: event.clientY, grab: point.time.getTime() - item.start.getTime(), target: null });
                    }}
                    onPointerMove={(event) => {
                      if (!moving || (!moving.target && Math.hypot(event.clientX - moving.x, event.clientY - moving.y) < 5)) return;
                      const point = pointAt(event.clientX, event.clientY);
                      if (point) setMoving({ ...moving, target: { day: point.day, start: snapDate(new Date(point.time.getTime() - moving.grab)) } });
                    }}
                    onPointerUp={() => {
                      if (!moving) return;
                      setMoving(null);
                      if (!moving.target) return;
                      justMoved.current = true;
                      if (moving.target.start.getTime() !== moving.item.start.getTime()) onMove?.(moving.item, moving.target.start);
                    }}
                    onPointerCancel={() => setMoving(null)}
                    title={`${item.scheduled ? 'Tarea' : kindLabel[item.kind]}: ${item.title} (${format(placed.start, 'h:mm a')}${item.kind === 'task-due' && !item.scheduled ? '' : ` – ${format(placed.end, 'h:mm a')}`})${item.subtitle ? ` · ${item.subtitle}` : ''}`}
                    className={cn(
                      'absolute z-10 min-w-0 overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-[10px] leading-tight shadow-xs transition-shadow hover:z-20 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary',
                      onMove && canMove?.(item) && 'cursor-grab active:cursor-grabbing',
                      moving?.target && moving.item === item && 'opacity-40',
                      kindStyle(item),
                    )}
                    style={{
                      top: placed.top,
                      height: placed.height - 2,
                      // Queda una franja libre a la derecha para agregar otra tarea en el mismo horario.
                      left: `calc((100% - ${freeStrip}px) * ${placed.lane / placed.lanes} + 1px)`,
                      width: `calc((100% - ${freeStrip}px) / ${placed.lanes} - 3px)`,
                    }}
                  >
                    <span className="flex min-w-0 items-center gap-1 font-bold">
                      <KindIcon item={item} />
                      <span className="truncate">{item.title}</span>
                    </span>
                    {!compact && (
                      <span className="block truncate font-medium opacity-80">
                        {item.kind === 'task-due' && !item.scheduled ? `Vence ${format(placed.start, 'h:mm a')}` : `${format(placed.start, 'h:mm a')} – ${format(placed.end, 'h:mm a')}`}
                      </span>
                    )}
                    {!compact && item.subtitle && <span className="block truncate opacity-70">{item.subtitle}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
