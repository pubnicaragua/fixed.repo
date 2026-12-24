/**
 * Vista del arrastre de columnas: etiqueta flotante, columna de origen resaltada y línea
 * que marca dónde va a caer. Se dibuja directo en el DOM para no re-renderizar la tabla
 * en cada movimiento del puntero.
 */

/** Píxeles que debe moverse el puntero antes de considerarlo arrastre y no un clic. */
const DRAG_THRESHOLD = 5;

type ColumnDragOptions = {
  header: HTMLTableCellElement;
  startX: number;
  startY: number;
  canDropOn: (targetKey: string) => boolean;
  /** `targetKey` es nulo si se soltó fuera de un destino válido o se canceló. */
  onEnd: (result: { targetKey: string | null; dragged: boolean }) => void;
};

export function trackColumnDrag({ header, startX, startY, canDropOn, onEnd }: ColumnDragOptions): () => void {
  const table = header.closest('table');
  const sourceKey = header.dataset.columnKey ?? '';
  let ghost: HTMLDivElement | null = null;
  let indicator: HTMLDivElement | null = null;
  let markedCells: Element[] = [];
  let targetKey: string | null = null;
  let pointer = { x: startX, y: startY };

  const startFeedback = () => {
    ghost = document.createElement('div');
    ghost.className = 'column-drag-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.textContent = header.innerText.replace(/\s+/g, ' ').trim();
    indicator = document.createElement('div');
    indicator.className = 'column-drag-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    document.body.append(indicator, ghost);
    document.documentElement.setAttribute('data-column-drag-active', 'true');
    markedCells = Array.from(table?.rows ?? [], (row) => row.cells[header.cellIndex]).filter(Boolean);
    markedCells.forEach((cell) => cell.setAttribute('data-column-drag-source', 'true'));
    window.getSelection()?.removeAllRanges();
  };

  const update = () => {
    if (!ghost || !indicator || !table) return;
    ghost.style.transform = `translate(${pointer.x + 12}px, ${pointer.y + 12}px)`;
    const hovered = document.elementFromPoint(pointer.x, pointer.y);
    // Se puede soltar sobre cualquier celda de la columna, no solo sobre el encabezado.
    const cell = hovered?.closest<HTMLTableCellElement>('td, th');
    const target = cell && cell.closest('table') === table ? table.tHead?.rows[0]?.cells[cell.cellIndex] : undefined;
    const key = target?.dataset.columnKey;
    targetKey = target && key && key !== sourceKey && canDropOn(key) ? key : null;
    ghost.toggleAttribute('data-invalid', !targetKey && key !== sourceKey);
    if (!target || !targetKey) {
      indicator.style.display = 'none';
      return;
    }
    // La columna movida queda a la derecha del destino si viene de la izquierda, y viceversa.
    const rect = target.getBoundingClientRect();
    const edge = header.cellIndex < target.cellIndex ? rect.right : rect.left;
    const bottom = Math.min(table.getBoundingClientRect().bottom, window.innerHeight);
    indicator.style.display = 'block';
    indicator.style.left = `${edge - 2}px`;
    indicator.style.top = `${rect.top}px`;
    indicator.style.height = `${Math.max(rect.height, bottom - rect.top)}px`;
  };

  const finish = (drop: boolean) => {
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleCancel);
    window.removeEventListener('keydown', handleKeyDown, true);
    window.removeEventListener('scroll', update, true);
    const dragged = ghost !== null;
    ghost?.remove();
    indicator?.remove();
    markedCells.forEach((cell) => cell.removeAttribute('data-column-drag-source'));
    document.documentElement.removeAttribute('data-column-drag-active');
    onEnd({ targetKey: drop && dragged ? targetKey : null, dragged });
  };

  const handleMove = (event: PointerEvent) => {
    pointer = { x: event.clientX, y: event.clientY };
    if (!ghost) {
      if (Math.hypot(pointer.x - startX, pointer.y - startY) < DRAG_THRESHOLD) return;
      startFeedback();
    }
    update();
  };
  const handleUp = (event: PointerEvent) => {
    handleMove(event);
    finish(true);
  };
  const handleCancel = () => finish(false);
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !ghost) return;
    event.preventDefault();
    event.stopPropagation();
    finish(false);
  };

  window.addEventListener('pointermove', handleMove);
  window.addEventListener('pointerup', handleUp);
  window.addEventListener('pointercancel', handleCancel);
  window.addEventListener('keydown', handleKeyDown, true);
  window.addEventListener('scroll', update, true);

  return () => finish(false);
}
