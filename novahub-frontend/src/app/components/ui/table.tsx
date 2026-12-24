"use client";

import * as React from "react";

import { ChevronLeft, ChevronRight, Copy } from "lucide-react";

import { cn } from "./utils";
import { Button } from "./button";
import { toast } from "@/app/services/toast";
import { getCopyTextFromNode, normalizeCopyText } from "../../utils/table-copy";
import { formatQuantityNumber } from "../../utils/currency";
import { useUserViewPreferences } from "../../hooks/useUserViewPreferences";
import { applyColumnOrder, reorderColumnKeys } from "../../utils/table-column-order";
import { trackColumnDrag } from "./table-column-drag";

/** Lo provee DataTableViewport: dentro de él las flechas de desplazamiento ya existen y no se duplican. */
export const TableViewportContext = React.createContext(false);
/** Permite que un módulo muestre navegación de columnas de forma consistente en todas sus tablas. */
export const TableNavigationContext = React.createContext<boolean | null>(null);

export function TableNavigationProvider({ children, showControls = true }: { children: React.ReactNode; showControls?: boolean }) {
  return <TableNavigationContext.Provider value={showControls}>{children}</TableNavigationContext.Provider>;
}

/**
 * Flechas de desplazamiento horizontal estándar: aparecen cuando la tabla necesita desplazamiento
 * o cuando su módulo activa navegación consistente para todas sus tablas.
 */
function useHorizontalOverflow(ref: React.RefObject<HTMLDivElement | null>) {
  const [state, setState] = React.useState({ overflow: false, left: false, right: false });
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    let frame: number | null = null;
    const measure = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const overflow = element.scrollWidth > element.clientWidth + 4;
        const left = element.scrollLeft > 4;
        const right = element.scrollLeft + element.clientWidth < element.scrollWidth - 4;
        setState((current) => (current.overflow === overflow && current.left === left && current.right === right ? current : { overflow, left, right }));
      });
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    return () => {
      element.removeEventListener("scroll", measure);
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [ref]);
  return state;
}

function textFromNode(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textFromNode).join(" ");
  if (React.isValidElement(node)) return textFromNode(node.props.children);
  return "";
}

function getResponsiveHeaderLabels(children: React.ReactNode): string[] {
  const labels: string[] = [];

  const visit = (nodes: React.ReactNode, insideHeader = false) => {
    React.Children.forEach(nodes, (node) => {
      if (!React.isValidElement(node)) return;
      if (node.type === TableHeader || node.type === 'thead') {
        visit(node.props.children, true);
        return;
      }
      if (insideHeader && (node.type === TableRow || node.type === 'tr')) {
        React.Children.forEach(node.props.children, (cell) => {
          if (React.isValidElement(cell) && (cell.type === TableHead || cell.type === 'th')) {
            labels.push(textFromNode(cell.props.children).replace(/\s+/g, " ").trim());
          }
        });
        return;
      }
      if (insideHeader) visit(node.props.children, true);
    });
  };

  visit(children);
  return labels;
}

function addResponsiveCellLabels(children: React.ReactNode, labels: string[]): React.ReactNode {
  return React.Children.map(children, (node) => {
    if (!React.isValidElement(node)) return node;
      if (node.type === TableRow || node.type === 'tr') {
      let cellIndex = 0;
      const rowChildren = React.Children.map(node.props.children, (cell) => {
        if (!React.isValidElement(cell) || (cell.type !== TableCell && cell.type !== 'td')) return cell;
        const label = cell.props["data-label"] ?? labels[cellIndex] ?? "";
        cellIndex += 1;
        return React.cloneElement(cell, { "data-label": label });
      });
      return React.cloneElement(node, { children: rowChildren });
    }
    if (node.type === TableBody || node.type === 'tbody' || node.type === TableFooter || node.type === 'tfoot' || node.type === React.Fragment) {
      return React.cloneElement(node, { children: addResponsiveCellLabels(node.props.children, labels) });
    }
    return node;
  });
}

function addCopyValuesToTableCells(children: React.ReactNode, labels: string[]): React.ReactNode {
  return React.Children.map(children, (node) => {
    if (!React.isValidElement(node)) return node;

    if (node.type === TableRow || node.type === 'tr') {
      let cellIndex = 0;
      const rowChildren = React.Children.map(node.props.children, (cell) => {
        if (!React.isValidElement(cell) || (cell.type !== TableCell && cell.type !== 'td')) return cell;
        const label = cell.props["data-copy-label"] ?? cell.props["data-label"] ?? labels[cellIndex] ?? "";
        cellIndex += 1;

        if (
          cell.props["data-copyable"] === false
          || cell.props["data-copyable"] === "false"
          || cell.props["data-actions-column"] === true
          || cell.props["data-actions-column"] === "true"
          || cell.props.colSpan
        ) return cell;

        const explicitValue = cell.props["data-copy-value"];
        const copyValue = explicitValue !== undefined
          ? normalizeCopyText(explicitValue)
          : getCopyTextFromNode(cell.props.children);
        if (copyValue === null) return cell;

        return React.cloneElement(cell, {
          "data-copy-value": copyValue,
          "data-copy-label": label || "dato",
        });
      });
      return React.cloneElement(node, { children: rowChildren });
    }

    if (node.type === TableBody || node.type === 'tbody' || node.type === TableFooter || node.type === 'tfoot' || node.type === React.Fragment) {
      return React.cloneElement(node, { children: addCopyValuesToTableCells(node.props.children, labels) });
    }
    return node;
  });
}

function columnKeyForHeader(cell: React.ReactElement, index: number): string {
  const explicitKey = cell.props['data-column-key'];
  if (typeof explicitKey === 'string' && explicitKey.trim()) {
    return explicitKey.trim().replace(/[^a-z0-9._:-]/gi, '-').slice(0, 128) || `columna-${index}`;
  }
  const label = textFromNode(cell.props.children).trim().toLocaleLowerCase('es-NI');
  if (!label || cell.props['data-actions-column'] === true || cell.props['data-actions-column'] === 'true') return `fixed-${index}`;
  const slug = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug || 'columna'}-${index}`;
}

function isActionHeader(cell: React.ReactElement): boolean {
  const label = textFromNode(cell.props.children).replace(/\s+/g, ' ').trim().toLocaleLowerCase('es-NI').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return cell.props['data-actions-column'] === true
    || cell.props['data-actions-column'] === 'true'
    || /^(acciones?|actions?|opciones?|options?|mas acciones|mas opciones|ver|detalle|abrir|gestionar|editar|eliminar|imprimir)$/.test(label);
}

function isMovableHeader(cell: React.ReactElement): boolean {
  return Boolean(textFromNode(cell.props.children).trim()) && !isActionHeader(cell);
}

function getFirstHeaderCells(children: React.ReactNode): React.ReactElement[] {
  let headerRow: React.ReactElement | null = null;
  const findHeaderRow = (nodes: React.ReactNode) => React.Children.forEach(nodes, (node) => {
    if (!React.isValidElement(node) || headerRow) return;
    if (node.type === TableRow || node.type === 'tr') headerRow = node;
    else if (node.type === TableHeader || node.type === 'thead' || node.type === React.Fragment) findHeaderRow(node.props.children);
  });
  findHeaderRow(children);
  if (!headerRow) return [];
  return React.Children.toArray(headerRow.props.children).filter((node): node is React.ReactElement =>
    React.isValidElement(node) && (node.type === TableHead || node.type === 'th'));
}

function getTableKeys(children: React.ReactNode): string[] {
  return getFirstHeaderCells(children).map(columnKeyForHeader);
}

function getFirstBodyCells(children: React.ReactNode): React.ReactElement[] {
  let bodyCells: React.ReactElement[] = [];
  const findFirstRow = (nodes: React.ReactNode) => React.Children.forEach(nodes, (node) => {
    if (!React.isValidElement(node) || bodyCells.length) return;
    if (node.type === TableRow || node.type === 'tr') {
      const cells = React.Children.toArray(node.props.children).filter((cell): cell is React.ReactElement => React.isValidElement(cell)
        && (cell.type === TableCell || cell.type === 'td' || cell.type === 'th'));
      if (cells.length && !cells.some((cell) => cell.props.colSpan)) bodyCells = cells;
      return;
    }
    if (node.type === React.Fragment) findFirstRow(node.props.children);
  });
  const findBody = (nodes: React.ReactNode) => React.Children.forEach(nodes, (node) => {
    if (!React.isValidElement(node) || bodyCells.length) return;
    if (node.type === TableBody || node.type === 'tbody') findFirstRow(node.props.children);
    else if (node.type === React.Fragment) findBody(node.props.children);
  });
  findBody(children);
  return bodyCells;
}

function containsActionControl(node: React.ReactNode): boolean {
  if (Array.isArray(node)) return node.some(containsActionControl);
  if (!React.isValidElement(node)) return false;
  if (node.props['data-actions-column'] === true || node.props['data-actions-column'] === 'true'
    || node.type === 'button' || node.type === Button || node.type === 'a') return true;
  return containsActionControl(node.props.children);
}

function getActionHeaderKeys(headers: React.ReactElement[], children: React.ReactNode): string[] {
  const bodyCells = getFirstBodyCells(children);
  return headers.flatMap((header, index) => {
    const hasActionControl = bodyCells[index] ? containsActionControl(bodyCells[index]) : false;
    return isActionHeader(header) || (!textFromNode(header.props.children).trim() && hasActionControl)
      ? [columnKeyForHeader(header, index)]
      : [];
  });
}

function reorderTableCells(children: React.ReactNode, savedKeys: string[] | undefined, onPointerStart: (key: string, event: React.PointerEvent<HTMLTableCellElement>) => void, onHeaderClickCapture: (event: React.MouseEvent<HTMLElement>) => void): React.ReactNode {
  const headerRows: React.ReactElement[] = [];
  const collectHeaderRows = (nodes: React.ReactNode) => React.Children.forEach(nodes, (node) => {
    if (!React.isValidElement(node)) return;
    if (node.type === TableRow || node.type === 'tr') headerRows.push(node);
    else if (node.type === TableHeader || node.type === 'thead' || node.type === React.Fragment) collectHeaderRows(node.props.children);
  });
  collectHeaderRows(children);
  if (headerRows.length !== 1) return children;

  const headerCells = getFirstHeaderCells(children);
  if (headerCells.length < 2 || headerCells.some((cell) => cell.props.colSpan > 1 || cell.props.rowSpan > 1)) return children;
  const keys = headerCells.map((cell, index) => columnKeyForHeader(cell, index));
  if (new Set(keys).size !== keys.length) return children;
  const actionKeys = getActionHeaderKeys(headerCells, children);
  const immovableKeys = keys.filter((key, index) => !isMovableHeader(headerCells[index]));
  const orderedKeys = applyColumnOrder(keys, (key) => key, savedKeys, actionKeys);
  const orderedMovablePositions = orderedKeys
    .filter((key) => !immovableKeys.includes(key))
    .map((key) => keys.indexOf(key));
  const displayPositions = Array<number>(keys.length).fill(-1);
  keys.forEach((key, index) => {
    if (immovableKeys.includes(key) && !actionKeys.includes(key)) displayPositions[index] = index;
  });
  const actionPositions = [...keys.keys()].slice(keys.length - actionKeys.length);
  actionPositions.forEach((position, index) => {
    displayPositions[position] = keys.indexOf(actionKeys[index]);
  });
  const movablePositions = displayPositions.map((sourceIndex, index) => sourceIndex < 0 ? index : -1).filter((index) => index >= 0);
  movablePositions.forEach((position, index) => { displayPositions[position] = orderedMovablePositions[index]; });

  const transformRows = (nodes: React.ReactNode): React.ReactNode => React.Children.map(nodes, (node) => {
    if (!React.isValidElement(node)) return node;
    if (node.type === 'colgroup') {
      const columns = React.Children.toArray(node.props.children);
      if (columns.length !== keys.length) return node;
      return React.cloneElement(node, { children: displayPositions.map((sourceIndex) => columns[sourceIndex]) });
    }
    if (node.type === TableRow || node.type === 'tr') {
      const cells = React.Children.toArray(node.props.children);
      const isHeader = headerRows.includes(node);
      const typedCells = cells.filter((cell): cell is React.ReactElement => React.isValidElement(cell)
        && (isHeader
          ? cell.type === TableHead || cell.type === 'th'
          : cell.type === TableCell || cell.type === 'td' || cell.type === 'th'));
      if (typedCells.length !== keys.length || typedCells.some((cell) => cell.props.colSpan > 1 || cell.props.rowSpan > 1)) return node;
      const orderedCells = displayPositions.map((sourceIndex) => typedCells[sourceIndex]);
      if (isHeader) {
        return React.cloneElement(node, { children: orderedCells.map((cell, index) => {
          const sourceIndex = displayPositions[index];
          const key = keys[sourceIndex];
          const movable = isMovableHeader(headerCells[sourceIndex]);
          return React.cloneElement(cell, {
            key: cell.key ?? key,
            'data-column-key': key,
            onPointerDown: movable ? (event: React.PointerEvent<HTMLTableCellElement>) => onPointerStart(key, event) : undefined,
            onClickCapture: movable ? onHeaderClickCapture : undefined,
            title: movable ? (cell.props.title ?? 'Arrastra para cambiar el orden') : cell.props.title,
            style: { ...cell.props.style, touchAction: movable ? 'none' : cell.props.style?.touchAction },
            className: cn(cell.props.className, movable && 'cursor-grab active:cursor-grabbing'),
          });
        }) });
      }
      return React.cloneElement(node, { children: orderedCells.map((cell) => React.cloneElement(cell, { key: cell.key })) });
    }
    if (node.type === TableHeader || node.type === 'thead' || node.type === TableBody || node.type === 'tbody'
      || node.type === TableFooter || node.type === 'tfoot' || node.type === React.Fragment) {
      return React.cloneElement(node, { children: transformRows(node.props.children) });
    }
    return node;
  });
  return transformRows(children);
}

type TableProps = React.ComponentProps<"table"> & {
  containerClassName?: string;
  containerStyle?: React.CSSProperties;
  responsiveCards?: boolean;
  viewport?: boolean;
  copyableCells?: boolean;
  /** Keeps the original DOM structure when an existing native table opts in to column ordering. */
  bare?: boolean;
  columnOrderPreferenceKey?: string;
  defaultColumnOrder?: string[];
};

function Table({ className, containerClassName, containerStyle, responsiveCards = true, viewport = false, copyableCells = true, bare = false, columnOrderPreferenceKey, defaultColumnOrder, ...props }: TableProps) {
  const tableId = React.useId();
  const routeKey = typeof window === 'undefined' ? 'root' : window.location.pathname;
  const safeRouteKey = routeKey.replace(/[^a-z0-9._:-]/gi, '.').replace(/\.{2,}/g, '.').slice(0, 84);
  const safeTableId = tableId.replace(/[^a-z0-9._:-]/gi, '.').slice(-30);
  const generatedTableKey = `table:${safeRouteKey}:${safeTableId}`;
  const tableKey = (columnOrderPreferenceKey || generatedTableKey).replace(/[^a-z0-9._:-]/gi, '.').slice(0, 128);
  const savedView = useUserViewPreferences(columnOrderPreferenceKey || 'ui.table-columns');
  const cancelDrag = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => cancelDrag.current?.(), []);
  const suppressHeaderClick = React.useRef(false);
  const [draftOrder, setDraftOrder] = React.useState<{ scope: string; keys: string[] }>();
  const orderScope = JSON.stringify([savedView.identityKey, tableKey]);
  const currentOrder = (draftOrder?.scope === orderScope ? draftOrder.keys : undefined)
    ?? savedView.preferences.columnOrders?.[tableKey];
  const onColumnDrop = (source: string, target: string) => {
    const keys = getTableKeys(props.children);
    const headers = getFirstHeaderCells(props.children);
    const keyedHeaders = headers.map((header, index) => ({ header, key: columnKeyForHeader(header, index) }));
    const fixedKeys = keyedHeaders.filter(({ header }) => !isMovableHeader(header)).map(({ key }) => key);
    const actionKeys = getActionHeaderKeys(headers, props.children);
    const next = applyColumnOrder(keys, (key) => key, currentOrder ?? defaultColumnOrder, actionKeys);
    const reordered = reorderColumnKeys(next, source, target, fixedKeys);
    if (reordered.some((key, index) => key !== next[index])) {
      setDraftOrder({ scope: orderScope, keys: reordered });
    }
  };
  const savedKeys = currentOrder ?? defaultColumnOrder;
  const { save, isLoading, loadError, canPersist } = savedView;
  const saveOrder = React.useRef(save);
  React.useEffect(() => { saveOrder.current = save; }, [save]);
  React.useEffect(() => {
    if (!draftOrder || draftOrder.scope !== orderScope || !canPersist || isLoading || loadError) return;
    let active = true;
    const timeout = window.setTimeout(() => {
      void saveOrder.current({ columnOrders: { [tableKey]: draftOrder.keys } }).then((saved) => {
        if (!active) return;
        if (saved) setDraftOrder((current) => current === draftOrder ? undefined : current);
        else toast.error('No se pudo guardar el orden de las columnas.');
      });
    }, 250);
    return () => { active = false; window.clearTimeout(timeout); };
  }, [draftOrder, orderScope, canPersist, isLoading, loadError, tableKey]);
  const onPointerStart = (key: string, event: React.PointerEvent<HTMLTableCellElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('input, select, textarea, [role="checkbox"], .cursor-col-resize')) return;
    cancelDrag.current?.();
    suppressHeaderClick.current = false;
    (event.target as Element).setPointerCapture(event.pointerId);
    cancelDrag.current = trackColumnDrag({
      header: event.currentTarget,
      startX: event.clientX,
      startY: event.clientY,
      // Acciones y columnas sin título quedan fijas: no se ofrecen como destino.
      canDropOn: (target) => {
        const headers = getFirstHeaderCells(props.children);
        const index = headers.findIndex((header, position) => columnKeyForHeader(header, position) === target);
        return index >= 0 && isMovableHeader(headers[index]);
      },
      onEnd: ({ targetKey, dragged }) => {
        cancelDrag.current = null;
        if (!dragged) return;
        // El clic que sigue a un arrastre no debe ordenar ni abrir el menú del encabezado.
        suppressHeaderClick.current = true;
        window.setTimeout(() => { suppressHeaderClick.current = false; }, 0);
        if (targetKey) onColumnDrop(key, targetKey);
      },
    });
  };
  const onHeaderClickCapture = (event: React.MouseEvent<HTMLElement>) => {
    if (!suppressHeaderClick.current) return;
    suppressHeaderClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  };
  const orderedTableChildren = reorderTableCells(props.children, savedKeys, onPointerStart, onHeaderClickCapture);
  const insideViewport = React.useContext(TableViewportContext);
  const navigationOverride = React.useContext(TableNavigationContext);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const scrollState = useHorizontalOverflow(containerRef);
  const showControls = !insideViewport && navigationOverride !== false && (navigationOverride === true || scrollState.overflow);
  const scrollBy = (direction: "left" | "right") => {
    const element = containerRef.current;
    if (!element) return;
    const table = element.querySelector<HTMLTableElement>('[data-slot="table"]');
    const headerCells = table?.tHead?.rows[0]?.cells;
    const maxScroll = Math.max(0, element.scrollWidth - element.clientWidth);
    const viewportLeft = element.getBoundingClientRect().left;
    const boundaries = [...new Set([
      0,
      ...Array.from(headerCells ?? []).map((cell) => Math.min(maxScroll, Math.max(0, cell.getBoundingClientRect().right - viewportLeft + element.scrollLeft))),
      maxScroll,
    ])].sort((a, b) => a - b);
    const nextPosition = direction === "right"
      ? boundaries.find((position) => position > element.scrollLeft + 4) ?? maxScroll
      : [...boundaries].reverse().find((position) => position < element.scrollLeft - 4) ?? 0;
    if (Math.abs(nextPosition - element.scrollLeft) > 1) {
      element.scrollTo({ left: nextPosition, behavior: "smooth" });
      return;
    }
    element.scrollBy({ left: (direction === "right" ? 1 : -1) * Math.max(240, Math.floor(element.clientWidth * 0.78)), behavior: "smooth" });
  };
  const headerLabels = getResponsiveHeaderLabels(orderedTableChildren);
  const responsiveChildren = responsiveCards
    ? addResponsiveCellLabels(orderedTableChildren, headerLabels)
    : orderedTableChildren;
  const tableChildren = copyableCells ? addCopyValuesToTableCells(responsiveChildren, headerLabels) : responsiveChildren;

  const tableElement = (
    <table
      data-slot="table"
      data-responsive-cards={responsiveCards ? "true" : undefined}
      className={cn("w-full caption-bottom text-sm", className)}
      {...props}
    >{tableChildren}</table>
  );
  if (bare) return tableElement;

  const container = (
    <div
      ref={containerRef}
      data-slot="table-container"
      data-responsive-cards-container={responsiveCards ? "true" : undefined}
      data-table-viewport-scroll={viewport ? "true" : undefined}
      style={viewport
        ? { ...containerStyle, minHeight: containerStyle?.minHeight ?? "36rem", maxHeight: containerStyle?.maxHeight ?? "44rem", overscrollBehaviorY: "auto" }
        : containerStyle}
      className={cn(
        "relative w-full max-w-full overflow-x-auto overflow-y-clip",
        containerClassName,
        viewport && "min-h-[36rem] max-h-[44rem] overflow-y-auto overscroll-y-auto scrollbar-overlay",
      )}
    >
      {tableElement}
    </div>
  );

  if (insideViewport) return container;
  return (
    <div className="w-full min-w-0 max-w-full">
      {showControls && (
        <div className="mb-1 flex items-center justify-between gap-2" data-table-scroll-controls="true">
          <span className="text-[10px] font-medium text-muted-foreground/70">Navegar columnas</span>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => scrollBy("left")} disabled={!scrollState.left} aria-label="Desplazar una columna a la izquierda" className="inline-flex size-7 items-center justify-center rounded-lg border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"><ChevronLeft className="size-4" /></button>
            <button type="button" onClick={() => scrollBy("right")} disabled={!scrollState.right} aria-label="Desplazar una columna a la derecha" className="inline-flex size-7 items-center justify-center rounded-lg border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"><ChevronRight className="size-4" /></button>
          </div>
        </div>
      )}
      {container}
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      data-sticky-table-header="true"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "bg-muted/50 border-t font-medium [&>tr]:last:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

const TableRow = React.forwardRef<HTMLTableRowElement, React.ComponentProps<"tr">>(function TableRow({ className, ...props }, ref) {
  return (
    <tr
      ref={ref}
      data-slot="table-row"
      className={cn(
        "hover:bg-muted/50 data-[state=selected]:bg-muted border-b transition-colors",
        className,
      )}
      {...props}
    />
  );
});
TableRow.displayName = "TableRow";

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "text-foreground h-10 px-2 text-left align-middle text-xs font-semibold whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, children, ...props }: React.ComponentProps<"td">) {
  const formattedChildren = React.Children.map(children, (child) =>
    typeof child === "number" && Number.isFinite(child) ? formatQuantityNumber(child, true) : child,
  );
  const { ["data-copy-value"]: copyValueProp, ["data-copy-label"]: copyLabelProp, ...cellProps } = props as React.ComponentProps<"td"> & {
    "data-copy-value"?: string;
    "data-copy-label"?: string;
  };
  const copyValue = normalizeCopyText(copyValueProp);
  const copyLabel = normalizeCopyText(copyLabelProp) || "dato";

  const copyCellValue = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!copyValue) return;
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(copyValue);
      toast.success(`${copyLabel} copiado`);
    } catch {
      toast.error("No se pudo copiar el dato. Comprueba los permisos del navegador.");
    }
  };

  return (
    <td
      data-slot="table-cell"
      data-table-cell-copyable={copyValue ? "true" : undefined}
      className={cn(
        "min-w-0 p-2 align-middle whitespace-normal break-words [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]",
        className,
        copyValue && "group/table-cell relative",
      )}
      {...cellProps}
    >
      {formattedChildren}
      {copyValue && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          data-table-cell-copy="true"
          title={`Copiar ${copyLabel}`}
          aria-label={`Copiar ${copyLabel}`}
          className="table-cell-copy-action absolute right-1 top-1/2 z-10 size-7 -translate-y-1/2 rounded-md bg-background/90 text-muted-foreground shadow-sm hover:bg-primary/10 hover:text-primary"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => void copyCellValue(event)}
        >
          <Copy className="size-3.5" />
        </Button>
      )}
    </td>
  );
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("text-muted-foreground mt-4 text-sm", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
};
