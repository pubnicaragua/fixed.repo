import { cloneElement, isValidElement, useState, useEffect, useRef, useCallback, useSyncExternalStore, type ComponentProps } from 'react';
import { createPortal } from 'react-dom';
import {
  TableViewportContext,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table';
import { Input } from './input';
import { cn } from './utils';
import { Pencil, Trash2, Ban, Copy, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Loader2, Settings2 } from 'lucide-react';
import { Button } from './button';
import { Checkbox } from './checkbox';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from '@/app/services/toast';
import { ConfirmDialog } from './ConfirmDialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './dialog';
import { Label } from './label';
import { Skeleton as BoneyardSkeleton } from 'boneyard-js/react';
import type { SalesPaginationControls } from '../../types';
import { TABLE_LAYOUT_BREAKPOINT, useCardsOnlyBelowTableBreakpoint } from './ViewLayoutSelect';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select';
import { cardHeading } from '../../utils/displayText';
import { getCopyTextFromNode, normalizeCopyText } from '../../utils/table-copy';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './dropdown-menu';
import { ViewLayoutSelect } from './ViewLayoutSelect';
import { useUserViewPreferences } from '../../hooks/useUserViewPreferences';
import { formatQuantityNumber } from '../../utils/currency';
import { applyColumnOrder } from '../../utils/table-column-order';

const EMPTY_SELECT_VALUE = '__erp_empty_select_value__';
const toRadixSelectValue = (value: unknown) => value === '' || value === null || value === undefined ? EMPTY_SELECT_VALUE : String(value);
const fromRadixSelectValue = (value: string) => value === EMPTY_SELECT_VALUE ? '' : value;

function ViewportManagedTable(props: ComponentProps<typeof Table>) {
  return (
    <TableViewportContext.Provider value={true}>
      <Table {...props} />
    </TableViewportContext.Provider>
  );
}

const toEditorInputValue = (value: unknown, type?: ColumnDef<any>['type']) => {
  if (value === null || value === undefined) return '';
  if (type === 'date') {
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
  }
  if (type === 'datetime-local') {
    const parsed = value instanceof Date ? value : new Date(String(value));
    if (Number.isNaN(parsed.getTime())) return String(value).slice(0, 16);
    const local = new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }
  return String(value);
};

export interface ColumnDef<T> {
  key: keyof T | string;
  header: string;
  width?: string;
  editable?: boolean | ((row: T) => boolean);
  type?: 'text' | 'number' | 'select' | 'date' | 'datetime-local' | 'badge';
  options?: { label: string; value: string; color?: string }[];
  render?: (value: any, row: T) => React.ReactNode;
  headerExtra?: React.ReactNode;
  /** Copy the user-facing value from this cell without activating the row. */
  copyValue?: (row: T) => string | null | undefined;
}

interface EditableDataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  onRowUpdate?: (id: string | number, updates: Partial<T>) => Promise<void>;
  onRowDelete?: (id: string | number) => Promise<void>;
  onBulkDelete?: (ids: (string | number)[]) => Promise<void>;
  /** Use cancel semantics for transactional records that must never be deleted. */
  bulkAction?: 'delete' | 'cancel' | 'reject';
  /** Nouns used to describe the selected records in bulk action confirmations. */
  bulkItemSingularLabel?: string;
  bulkItemPluralLabel?: string;
  /** Customize bulk action wording for domain-specific selections. */
  getBulkActionLabel?: (selectedIds: (string | number)[]) => string;
  getBulkConfirmationCopy?: (selectedIds: (string | number)[]) => {
    title?: string;
    description?: string;
    confirmLabel?: string;
    cancelLabel?: string;
  };
  /** Disable selection for rows whose workflow is already approved/applied. */
  isRowSelectable?: (row: T) => boolean;
  /** Keep selected row IDs when paginated data changes, within the same selection scope. */
  preserveSelectionAcrossPages?: boolean;
  /** Clear preserved selections when the active search or filters change. */
  selectionScopeKey?: string;
  onBulkDuplicate?: (ids: (string | number)[]) => Promise<void>;
  onBulkUpdate?: (ids: (string | number)[], updates: Partial<T>) => Promise<void>;
  idField?: keyof T;
  isLoading?: boolean;
  actions?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
  onRowDoubleClick?: (row: T) => void;
  highlightedRowId?: string | number | null;
  showSelection?: boolean;
  bulkActions?: (selectedIds: (string | number)[]) => React.ReactNode;
  showClearSelection?: boolean;
  onAddRow?: () => void;
  pagination?: SalesPaginationControls;
  actionsWidth?: string;
  fitContent?: boolean;
  layoutMode?: 'table' | 'cards' | 'responsive';
  showHorizontalControls?: boolean;
  /** Keep the table body in a localized vertical scroll viewport. Pagination remains outside it. */
  verticalScroll?: boolean;
  /** Explicit UI permission. Defaults to whether an update handler exists. */
  canEdit?: boolean;
  /** Opt in to cell editing for exceptional grids such as Leads y red. */
  allowInlineEditing?: boolean;
  /** Show the shared record editor in the action column when editable fields exist. */
  showRowEditAction?: boolean;
  /** Optional row-level authorization for editing and inline editing. */
  canEditRow?: (row: T) => boolean;
  /** Optional row-level authorization for deletion controls. */
  canDeleteRow?: (row: T) => boolean;
  /** Stable id for this record list's cross-device presentation preferences. */
  preferenceKey?: string;
  /** Initial order applied only before the user saves a custom order. */
  defaultColumnOrder?: string[];
  /** Add a list/cards selector inside the table when no outer selector exists. */
  showViewLayoutControl?: boolean;
  /** Se mantiene como tabla (con desplazamiento lateral) también en pantallas angostas. */
  keepTable?: boolean;
  /** Set false when the parent already renders a column selector. */
  showColumnVisibility?: boolean;
  /** Keep applying saved columns when the selector is rendered outside this table. */
  applySavedColumnVisibility?: boolean;
}

export function EditableDataTable<T extends { [key: string]: any }>({
  data: initialData,
  columns,
  onRowUpdate,
  onRowDelete,
  onBulkDelete,
  bulkAction = 'delete',
  bulkItemSingularLabel = 'registro',
  bulkItemPluralLabel = 'registros',
  getBulkActionLabel,
  getBulkConfirmationCopy,
  isRowSelectable,
  preserveSelectionAcrossPages = false,
  selectionScopeKey,
  onBulkDuplicate,
  idField = 'id' as keyof T,
  isLoading,
  actions,
  onRowClick,
  onRowDoubleClick,
  highlightedRowId,
  showSelection = true,
  bulkActions,
  pagination,
  actionsWidth = 'w-32',
  fitContent = false,
  layoutMode = 'responsive',
  showHorizontalControls = false,
  verticalScroll = true,
  canEdit,
  allowInlineEditing = false,
  showRowEditAction = true,
  canEditRow,
  canDeleteRow,
  preferenceKey,
  defaultColumnOrder,
  showViewLayoutControl = false,
  keepTable = false,
  showColumnVisibility = true,
  applySavedColumnVisibility = showColumnVisibility,
}: EditableDataTableProps<T>) {
  const savedView = useUserViewPreferences(preferenceKey);
  const [internalLayoutMode, setInternalLayoutMode] = useState<'table' | 'cards'>('table');
  const primaryColumnKey = columns.length ? String(columns[0].key) : '';
  const savedColumnKeys = savedView.preferences.visibleColumnKeys;
  const visibleColumns = applySavedColumnVisibility && savedColumnKeys
    ? columns.filter((column) => savedColumnKeys.includes(String(column.key)))
    : showColumnVisibility && savedColumnKeys
      ? columns.filter((column) => String(column.key) === primaryColumnKey || savedColumnKeys.includes(String(column.key)))
    : columns;
  const displayColumns = applyColumnOrder(
    visibleColumns,
    (column) => String(column.key),
    preferenceKey ? savedView.preferences.columnOrders?.[preferenceKey] ?? defaultColumnOrder : defaultColumnOrder,
  );
  const isBulkCancel = bulkAction === 'cancel';
  const isBulkReject = bulkAction === 'reject';
  const defaultBulkActionLabel = isBulkCancel ? 'Cancelar' : isBulkReject ? 'Rechazar' : 'Eliminar';
  const isEditingAllowed = canEdit ?? Boolean(onRowUpdate);
  const isColumnEditable = (row: T, column: ColumnDef<T>) => Boolean(
    (typeof column.editable === 'function' ? column.editable(row) : column.editable)
      && isEditingAllowed
      && (canEditRow?.(row) ?? true),
  );
  const getEditableColumns = (row: T) => columns.filter((column) => isColumnEditable(row, column));
  const canOpenRowEditor = (row: T) => Boolean(showRowEditAction && onRowUpdate && getEditableColumns(row).length > 0);
  const isCellEditable = (row: T, column: ColumnDef<T>) => allowInlineEditing && isColumnEditable(row, column);
  const isCompactTableViewport = useCardsOnlyBelowTableBreakpoint();
  const tableRootRef = useRef<HTMLDivElement>(null);
  const [isCompactTableContainer, setIsCompactTableContainer] = useState(false);
  const isSalesTable = preferenceKey?.startsWith('sales.') === true;
  const shouldPortalColumns = isSalesTable && showColumnVisibility && columns.length > 1;
  const subscribeToSalesToolbar = useCallback((onStoreChange: () => void) => {
    if (!shouldPortalColumns || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return () => undefined;
    const salesRoot = tableRootRef.current?.closest('.sales-module');
    const observer = new MutationObserver(onStoreChange);
    observer.observe(salesRoot || document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [shouldPortalColumns]);
  const getSalesToolbarSnapshot = useCallback(() => {
    if (!shouldPortalColumns) return null;
    const salesRoot = tableRootRef.current?.closest('.sales-module');
    const actionsRoot = salesRoot?.querySelector<HTMLElement>('[data-tour="sales-list-actions"]');
    return actionsRoot?.matches('.erp-list-toolbar')
      ? actionsRoot
      : actionsRoot?.querySelector<HTMLElement>('.erp-list-toolbar') || null;
  }, [shouldPortalColumns]);
  const salesToolbarTarget = useSyncExternalStore(subscribeToSalesToolbar, getSalesToolbarSnapshot, () => null);
  useEffect(() => {
    const element = tableRootRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const update = () => setIsCompactTableContainer(element.getBoundingClientRect().width < TABLE_LAYOUT_BREAKPOINT);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isLoading]);
  const explicitLayoutMode = showViewLayoutControl ? internalLayoutMode : layoutMode;
  const useSalesCards = isSalesTable && !keepTable && isCompactTableViewport;
  const effectiveLayoutMode = useSalesCards || (explicitLayoutMode === 'responsive' && (isCompactTableViewport || isCompactTableContainer))
    ? 'cards'
    : explicitLayoutMode;
  const cardFilterColumns = useSalesCards ? displayColumns.filter((column) => column.headerExtra) : [];
  const [data, setData] = useState<T[]>(initialData);
  const [selectedIds, setSelectedIds] = useState<Set<string | number>>(new Set());
  const bulkActionLabel = getBulkActionLabel?.(Array.from(selectedIds)) ?? defaultBulkActionLabel;
  const [editingCell, setEditingCell] = useState<{ rowId: string | number; colKey: string } | null>(null);
  const [editValue, setEditValue] = useState<any>(null);
  const [editingRecord, setEditingRecord] = useState<T | null>(null);
  const [recordEditValues, setRecordEditValues] = useState<Record<string, unknown>>({});
  const [recordEditSaving, setRecordEditSaving] = useState(false);
  const [draftRows, setDraftRows] = useState<Set<string | number>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | number | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [confirmBulkDeleteIds, setConfirmBulkDeleteIds] = useState<(string | number)[]>([]);
  const bulkConfirmationCopy = getBulkConfirmationCopy?.(confirmBulkDeleteIds);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);
  const [bulkDuplicateLoading, setBulkDuplicateLoading] = useState(false);
  const [mobileActionsRow, setMobileActionsRow] = useState<T | null>(null);
  const rowClickTimerRef = useRef<number | null>(null);
  const openingRowTimerRef = useRef<number | null>(null);
  const [openingRowId, setOpeningRowId] = useState<string | number | null>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const pointerInsideTable = useRef(false);
  const [focusedCell, setFocusedCell] = useState({ rowIndex: 0, colIndex: 0 });
  const hasRowEditAction = showRowEditAction && data.some((row) => canOpenRowEditor(row));
  const actionColumnWidth = (() => {
    const match = /^w-(\d+)$/.exec(actionsWidth);
    return (match ? Number(match[1]) * 4 : 128) + (hasRowEditAction ? 40 : 0);
  })();
  const selectableRows = data.filter((row) => isRowSelectable?.(row) ?? true);
  const selectableIds = selectableRows.map((row) => row[idField]);
  const allSelectableRowsSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));
  const someSelectableRowsSelected = selectableIds.some((id) => selectedIds.has(id));

  useEffect(() => {
    if (!showViewLayoutControl || savedView.isLoading || savedView.loadError) return;
    const preference = savedView.preferences.layoutMode;
    setInternalLayoutMode(preference === 'cards' ? 'cards' : 'table');
  }, [savedView.isLoading, savedView.loadError, savedView.preferences.layoutMode, showViewLayoutControl]);

  const setVisibleColumn = (key: string, isVisible: boolean) => {
    const visible = new Set(displayColumns.map((column) => String(column.key)));
    if (isVisible) visible.add(key);
    else if (key !== primaryColumnKey && visible.size > 1) visible.delete(key);
    void savedView.save({ visibleColumnKeys: [...visible] });
  };
  const columnVisibilityMenu = showColumnVisibility && columns.length > 1 && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" data-toolbar-role="columns" className="h-9 gap-2 rounded-lg" aria-label="Elegir columnas visibles">
          <Settings2 className="size-4" /> Columnas
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(70vh,32rem)] w-64">
        <DropdownMenuLabel>Columnas visibles</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {columns.map((column, index) => {
          const key = String(column.key);
          const checked = displayColumns.some((visibleColumn) => String(visibleColumn.key) === key);
          return (
            <DropdownMenuCheckboxItem
              key={key}
              checked={checked}
              disabled={index === 0 || (!checked && displayColumns.length === 1) || savedView.isLoading || savedView.loadError}
              onCheckedChange={(nextChecked) => setVisibleColumn(key, nextChecked)}
            >
              {column.header}
            </DropdownMenuCheckboxItem>
          );
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={savedView.isLoading || savedView.loadError}
          onSelect={(event) => event.preventDefault()}
          onClick={() => void savedView.save({ visibleColumnKeys: columns.map((column) => String(column.key)) })}
          className="justify-center font-semibold text-primary"
        >
          Restablecer por defecto
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  useEffect(() => {
    if (preserveSelectionAcrossPages) return;
    const selectableIdSet = new Set<string | number>(selectableIds as Array<string | number>);
    setSelectedIds((current) => {
      const next = new Set([...current].filter((id) => selectableIdSet.has(id)));
      if (next.size === current.size && [...next].every((id) => current.has(id))) return current;
      return next;
    });
  }, [data, idField, isRowSelectable, preserveSelectionAcrossPages]);

  useEffect(() => {
    if (preserveSelectionAcrossPages) setSelectedIds(new Set());
  }, [preserveSelectionAcrossPages, selectionScopeKey]);
  const markRowOpening = useCallback((row: T) => {
    const rowId = row[idField];
    setOpeningRowId(rowId);
    if (openingRowTimerRef.current !== null) window.clearTimeout(openingRowTimerRef.current);
    openingRowTimerRef.current = window.setTimeout(() => {
      setOpeningRowId((current) => String(current) === String(rowId) ? null : current);
      openingRowTimerRef.current = null;
    }, 900);
  }, [idField]);

  const openRowDetail = useCallback((row: T) => {
    markRowOpening(row);
    onRowClick?.(row);
  }, [markRowOpening, onRowClick]);

  const openRowEditor = (row: T) => {
    if (!canOpenRowEditor(row)) return;
    setEditingRecord(row);
    setRecordEditValues(Object.fromEntries(getEditableColumns(row).map((column) => {
      const key = String(column.key);
      return [key, row[key] ?? ''];
    })));
  };

  const saveRowEditor = async () => {
    if (!editingRecord || !onRowUpdate || recordEditSaving) return;
    const rowId = editingRecord[idField] as string | number;
    const updates: Partial<T> = {};
    getEditableColumns(editingRecord).forEach((column) => {
      const key = String(column.key);
      const originalValue = toEditorInputValue(editingRecord[key], column.type);
      const rawValue = recordEditValues[key] ?? '';
      const value = column.type === 'number' && rawValue !== '' ? Number(rawValue) : rawValue;
      if (String(originalValue ?? '') !== String(rawValue ?? '')) updates[key as keyof T] = value as T[keyof T];
    });
    if (Object.keys(updates).length === 0) {
      setEditingRecord(null);
      return;
    }

    try {
      setRecordEditSaving(true);
      await onRowUpdate(rowId, updates);
      setData((current) => current.map((row) => row[idField] === rowId ? { ...row, ...updates } : row));
      toast.success('Registro actualizado');
      setEditingRecord(null);
    } catch (error) {
      console.error('Failed to update row:', error);
      const message = (error as any)?.response?.data?.message || (error instanceof Error ? error.message : '');
      toast.error(message || 'No se pudo actualizar el registro');
    } finally {
      setRecordEditSaving(false);
    }
  };

  const handleRowInteraction = useCallback((event: React.MouseEvent, row: T, doubleClick = false) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, input, select, textarea')) return;
    if (!doubleClick && target.closest('[data-row-click-exempt="true"]')) return;

    if (doubleClick) {
      if (rowClickTimerRef.current !== null) window.clearTimeout(rowClickTimerRef.current);
      rowClickTimerRef.current = null;
      onRowDoubleClick?.(row);
      return;
    }

    if (onRowDoubleClick) {
      if (rowClickTimerRef.current !== null) window.clearTimeout(rowClickTimerRef.current);
      rowClickTimerRef.current = window.setTimeout(() => {
        rowClickTimerRef.current = null;
        openRowDetail(row);
      }, 160);
      return;
    }

    openRowDetail(row);
  }, [onRowDoubleClick, openRowDetail]);

  useEffect(() => () => {
    if (rowClickTimerRef.current !== null) window.clearTimeout(rowClickTimerRef.current);
    if (openingRowTimerRef.current !== null) window.clearTimeout(openingRowTimerRef.current);
  }, []);
  const tableMinWidth = fitContent
    ? displayColumns.reduce((total, column) => total + (Number.parseInt(String(column.width || ''), 10) || 140), 0) + (showSelection ? 48 : 0) + actionColumnWidth
    : undefined;

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const scrollTable = (direction: 'left' | 'right') => {
    const element = tableScrollRef.current;
    if (!element) return;
    const maxScroll = Math.max(0, element.scrollWidth - element.clientWidth);
    const distance = Math.max(240, Math.floor(element.clientWidth * 0.72));
    const nextPosition = direction === 'right'
      ? Math.min(maxScroll, element.scrollLeft + distance)
      : Math.max(0, element.scrollLeft - distance);
    if (Math.abs(nextPosition - element.scrollLeft) < 1) return;
    element.scrollTo({ left: nextPosition, behavior: 'smooth' });
  };

  useEffect(() => {
    if (editingCell && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select?.();
    }
  }, [editingCell]);

  const handleCellClick = (rowId: string | number, colKey: string, value: any, editable?: boolean) => {
    if (!editable || !isEditingAllowed) return;
    setEditingCell({ rowId, colKey });
    // Empty nullable fields must still mount as controlled inputs.
    setEditValue(value ?? '');
  };

  const handleCopyValue = async (value: string, header: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(value);
      toast.success(`${header} copiado`);
    } catch {
      toast.error('No se pudo copiar el dato. Comprueba los permisos del navegador.');
    }
  };

  const getCopyValue = (column: ColumnDef<T>, row: T, displayedValue: React.ReactNode) => {
    const sourceValue = column.copyValue
      ? column.copyValue(row)
      : column.render
        ? getCopyTextFromNode(displayedValue)
        : column.type === 'select'
          ? null
          : row[column.key as string];
    return normalizeCopyText(sourceValue);
  };

  const renderCopyAction = (column: ColumnDef<T>, value: string | null) => {
    if (value === null) return null;

    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        title={`Copiar ${column.header}`}
        aria-label={`Copiar ${column.header}`}
        className="size-7 shrink-0 rounded-md text-muted-foreground hover:bg-primary/10 hover:text-primary"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          void handleCopyValue(value, column.header);
        }}
      >
        <Copy className="size-3.5" />
      </Button>
    );
  };

  const focusGridCell = (rowIndex: number, colIndex: number) => {
    if (!data.length || !displayColumns.length) return;
    const nextRow = Math.max(0, Math.min(rowIndex, data.length - 1));
    const nextCol = Math.max(0, Math.min(colIndex, displayColumns.length - 1));
    setFocusedCell({ rowIndex: nextRow, colIndex: nextCol });
    requestAnimationFrame(() => {
      const cell = tableScrollRef.current?.querySelector<HTMLElement>(`[data-grid-row-index="${nextRow}"][data-grid-col-index="${nextCol}"]`);
      cell?.focus({ preventScroll: true });
      cell?.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'nearest' });
    });
  };

  const moveGridFocus = (key: string) => {
    let { rowIndex, colIndex } = focusedCell;
    if (key === 'ArrowLeft') colIndex -= 1;
    if (key === 'ArrowRight') colIndex += 1;
    if (key === 'ArrowUp') rowIndex -= 1;
    if (key === 'ArrowDown') rowIndex += 1;
    focusGridCell(rowIndex, colIndex);
  };

  const handleTableKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName) || target.isContentEditable) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      moveGridFocus(event.key);
    }
  };

  const handleSave = async (rowId: string | number, colKey: string, valueToSave?: any) => {
    if (!allowInlineEditing || !isEditingAllowed || !onRowUpdate) return;
    if (!editingCell && valueToSave === undefined) return;
    
    const column = columns.find((item) => String(item.key) === colKey);
    const rawValue = valueToSave !== undefined ? valueToSave : editValue;
    const value = column?.type === 'number' && rawValue !== '' && rawValue !== null
      ? Number(rawValue)
      : rawValue;
    const originalRow = data.find(r => r[idField] === rowId);

    if (!originalRow || !column || !isCellEditable(originalRow, column) || originalRow[colKey] === value) {
      setEditingCell(null);
      return;
    }
 
    // Optimistic Update
    const newData = data.map(r => r[idField] === rowId ? { ...r, [colKey]: value } : r);
    setData(newData);
    setDraftRows(prev => new Set(prev).add(rowId));
    setEditingCell(null);
 
    try {
      await onRowUpdate(rowId, { [colKey]: value } as Partial<T>);
      setDraftRows(prev => {
        const next = new Set(prev);
        next.delete(rowId);
        return next;
      });
    } catch (error) {
      console.error('Failed to update row:', error);
      setData(initialData); // Rollback
      setDraftRows(prev => {
        const next = new Set(prev);
        next.delete(rowId);
        return next;
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, rowId: string | number, colKey: string) => {
    if (e.key === 'Enter') {
      handleSave(rowId, colKey);
    } else if (e.key === 'Escape') {
      setEditingCell(null);
    } else if (e.key === 'Tab') {
      // Logic for Tab to move to next cell could go here
    }
  };

  const toggleSelectAll = () => {
    if (preserveSelectionAcrossPages) {
      setSelectedIds((current) => {
        const next = new Set(current);
        if (allSelectableRowsSelected) selectableIds.forEach((id) => next.delete(id));
        else selectableIds.forEach((id) => next.add(id));
        return next;
      });
      return;
    }
    if (allSelectableRowsSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableIds));
    }
  };

  const toggleSelectRow = (id: string | number) => {
    const row = data.find((candidate) => candidate[idField] === id);
    if (row && !(isRowSelectable?.(row) ?? true)) return;
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handlePaste = useCallback((e: React.ClipboardEvent) => {
    if (!allowInlineEditing || !isEditingAllowed || !onRowUpdate) return;
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
    e.preventDefault();
    const text = e.clipboardData.getData('text');
    const rows = text.split(/\r?\n/).filter(line => line.trim() !== '').map(row => row.split('\t'));
    if (rows.length === 0) return;
    
    const newData = [...data];
    let updatedCount = 0;
    rows.forEach((rowValues, rowIndex) => {
      if (rowIndex < newData.length) {
        if (!(canEditRow?.(newData[rowIndex]) ?? true)) return;
        const editableColumns = displayColumns.filter((col) =>
          typeof col.editable === 'function' ? col.editable(newData[rowIndex]) : col.editable,
        );
        const itemUpdates: Partial<T> = {};
        rowValues.forEach((val, colIndex) => {
          if (colIndex < editableColumns.length) {
            const col = editableColumns[colIndex];
            itemUpdates[col.key as keyof T] = val as any;
          }
        });
        newData[rowIndex] = { ...newData[rowIndex], ...itemUpdates };
        updatedCount++;
        if (onRowUpdate) onRowUpdate(newData[rowIndex][idField], itemUpdates);
      }
    });
    setData(newData);
    toast.success(`Sincronizadas ${updatedCount} filas desde Excel`);
  }, [data, columns, onRowUpdate, idField, isEditingAllowed, canEditRow, allowInlineEditing]);

  const handleBulkDuplicate = async () => {
    if (!onBulkDuplicate || selectedIds.size === 0) return;
    try {
      setBulkDuplicateLoading(true);
      await onBulkDuplicate(Array.from(selectedIds));
      setSelectedIds(new Set());
    } finally {
      setBulkDuplicateLoading(false);
    }
  };

  const renderTableColumnGroup = () => (
    <colgroup>
      {showSelection && <col style={{ width: '48px' }} />}
      {displayColumns.map((column) => <col key={column.key as string} style={{ width: column.width || '140px' }} />)}
      <col style={{ width: `${actionColumnWidth}px` }} />
    </colgroup>
  );

  const renderTableHeader = () => (
    <TableHeader
      className={cn(
        verticalScroll ? 'sticky top-0 z-50 bg-card shadow-sm' : 'bg-muted/30',
      )}
      style={verticalScroll
        ? { position: 'sticky', top: 0, zIndex: 50, backgroundColor: 'var(--card)', backgroundClip: 'padding-box' }
        : undefined}
    >
      <TableRow
        className="hover:bg-transparent border-none"
        style={verticalScroll ? { backgroundColor: 'var(--card)' } : undefined}
      >
        {showSelection && (
          <TableHead
            className={cn('h-12 w-12 text-center text-[13px] font-semibold', verticalScroll && 'sticky top-0 z-60 bg-card')}
            style={verticalScroll ? { position: 'sticky', top: 0, zIndex: 60, backgroundColor: 'var(--card)', backgroundClip: 'padding-box' } : undefined}
          >
            <Checkbox
              checked={allSelectableRowsSelected ? true : (preserveSelectionAcrossPages ? someSelectableRowsSelected : selectedIds.size > 0) ? 'indeterminate' : false}
              disabled={selectableIds.length === 0}
              aria-label={preserveSelectionAcrossPages ? 'Seleccionar todas las filas de esta página' : 'Seleccionar todas las filas'}
              onCheckedChange={toggleSelectAll}
            />
          </TableHead>
        )}
        {displayColumns.map((col) => (
          <TableHead
            key={col.key as string}
            data-column-key={String(col.key)}
            style={{
              width: col.width,
              ...(verticalScroll ? { position: 'sticky', top: 0, zIndex: 60, backgroundColor: 'var(--card)', backgroundClip: 'padding-box' } : {}),
            }}
            className={cn('h-12 whitespace-nowrap align-middle text-[13px] font-semibold text-muted-foreground', verticalScroll && 'sticky top-0 z-60 bg-card')}
          >
            <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap">
              <span className="min-w-0 truncate">{col.header}</span>
              {isValidElement(col.headerExtra)
                ? cloneElement(col.headerExtra as React.ReactElement<{ compact?: boolean }>, { compact: true })
                : col.headerExtra}
            </span>
          </TableHead>
        ))}
        <TableHead
          data-actions-column="true"
          className={cn('h-12 whitespace-nowrap pr-3 text-right align-middle text-[13px] font-semibold text-muted-foreground', actionsWidth, verticalScroll && 'sticky top-0 z-60 bg-card')}
          style={{ width: `${actionColumnWidth}px`, minWidth: `${actionColumnWidth}px`, ...(verticalScroll ? { position: 'sticky', top: 0, zIndex: 60, backgroundColor: 'var(--card)', backgroundClip: 'padding-box' } : {}) }}
        >
          Acciones
        </TableHead>
      </TableRow>
    </TableHeader>
  );

  return (
    <BoneyardSkeleton
      name="sales-data-table"
      loading={Boolean(isLoading)}
      select="viewport"
      animate="shimmer"
      transition={180}
      fallback={(
        <div className="w-full space-y-3 rounded-2xl border border-border/50 bg-card/30 p-4" aria-label="Cargando tabla">
          <div className="h-10 w-full animate-pulse rounded-xl bg-muted/40" />
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-14 w-full animate-pulse rounded-xl bg-muted/30" />
          ))}
        </div>
      )}
    >
    <div ref={tableRootRef} className="sales-data-table w-full min-w-0 max-w-full space-y-4" data-tour="sales-data-table" onPaste={handlePaste}>
      {salesToolbarTarget && columnVisibilityMenu && createPortal(columnVisibilityMenu, salesToolbarTarget)}
      {(preferenceKey && (showViewLayoutControl || (showColumnVisibility && columns.length > 1 && !salesToolbarTarget))) && (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {showViewLayoutControl && (
            <ViewLayoutSelect
              value={internalLayoutMode}
              defaultMode="table"
              onChange={(mode) => {
                const nextMode = mode === 'cards' ? 'cards' : 'table';
                setInternalLayoutMode(nextMode);
                void savedView.save({ layoutMode: nextMode });
              }}
              ariaLabel="Elegir distribución de registros"
              preferenceKey={preferenceKey}
            />
          )}
          {showColumnVisibility && columns.length > 1 && !salesToolbarTarget && columnVisibilityMenu}
          {savedView.loadError && (
            <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Reintentar cargar preferencias" title="Reintentar cargar preferencias" onClick={() => void savedView.retry()}>
              <Loader2 className="size-4" />
            </Button>
          )}
        </div>
      )}
      {useSalesCards && (cardFilterColumns.length > 0 || (showSelection && selectableIds.length > 0)) && (
        <div className="flex min-w-0 flex-wrap items-start gap-2">
          {showSelection && selectableIds.length > 0 && (
            <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border/60 bg-card px-3 text-xs font-semibold">
              <Checkbox
                checked={allSelectableRowsSelected ? true : someSelectableRowsSelected ? 'indeterminate' : false}
                onCheckedChange={toggleSelectAll}
              />
              Seleccionar página
            </label>
          )}
          {cardFilterColumns.length > 0 && (
            <details className="min-w-0 rounded-lg border border-border/60 bg-card">
              <summary className="cursor-pointer rounded-lg px-3 py-2.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                Orden y filtros
              </summary>
              <div className="flex flex-wrap gap-2 px-3 pb-3">
                {cardFilterColumns.map((column) => (
                  <div key={String(column.key)} className="flex min-w-0 items-center gap-1 text-xs">
                    <span>{column.header}</span>
                    {isValidElement(column.headerExtra)
                      ? cloneElement(column.headerExtra as React.ReactElement<{ compact?: boolean }>, { compact: true })
                      : column.headerExtra}
                  </div>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
      {/* Bulk Actions Toolbar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="flex flex-wrap items-center justify-between gap-3 p-3 bg-primary/5 border border-primary/20 rounded-xl mb-4"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="text-xs font-black uppercase tracking-widest text-primary">
                {selectedIds.size} Seleccionados
              </span>
              {preserveSelectionAcrossPages && (
                <span className="text-xs text-muted-foreground">La selección se conserva al cambiar de página.</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
               {bulkActions && bulkActions(Array.from(selectedIds))}
               {onBulkDuplicate && (
                 <Button
                   variant="outline"
                   size="sm"
                   className="h-8 text-[10px] font-black uppercase tracking-wider"
                   onClick={handleBulkDuplicate}
                   disabled={bulkDuplicateLoading}
                 >
                    <Copy className="size-3 mr-2" /> {bulkDuplicateLoading ? 'Duplicando...' : 'Duplicar'}
                 </Button>
               )}
               {onBulkDelete && (
                 <Button
                   variant="destructive"
                   size="sm"
                   className="h-8 text-[10px] font-black uppercase tracking-wider"
                   onClick={() => setConfirmBulkDeleteIds(Array.from(selectedIds))}
                 >
                    {isBulkCancel || isBulkReject ? <Ban className="mr-2 size-3.5" /> : <Trash2 className="mr-2 size-3" />}
                    {bulkActionLabel}
                 </Button>
               )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div
        className={cn(
          effectiveLayoutMode === 'cards' ? 'hidden' : effectiveLayoutMode === 'responsive' ? 'hidden xl:block' : 'block',
          'w-full min-w-0 max-w-full rounded-2xl border border-border/50 bg-card/30 backdrop-blur-sm'
        )}
        data-table-viewport="true"
        onMouseEnter={() => { pointerInsideTable.current = true; }}
        onMouseLeave={() => { pointerInsideTable.current = false; }}
      >
        {showHorizontalControls && effectiveLayoutMode !== 'cards' && (
          <div className="flex items-center justify-between gap-3 border-b border-border/40 bg-muted/10 px-3 py-2">
            <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">Desplazamiento horizontal</span>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" className="size-8 rounded-lg" onClick={() => scrollTable('left')} aria-label="Desplazar tabla a la izquierda"><ChevronLeft className="size-4" /></Button>
              <Button type="button" variant="outline" size="icon" className="size-8 rounded-lg" onClick={() => scrollTable('right')} aria-label="Desplazar tabla a la derecha"><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        )}
        <div
          ref={tableScrollRef}
          data-table-viewport-scroll="true"
          tabIndex={0}
          onKeyDownCapture={handleTableKeyDown}
          onMouseDown={() => tableScrollRef.current?.focus({ preventScroll: true })}
          aria-label="Tabla navegable. Usa las flechas para moverte entre filas y columnas."
          style={verticalScroll ? { overscrollBehaviorY: 'auto' } : undefined}
          className={cn(
            'w-full min-w-0 max-w-full overflow-x-auto outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
            verticalScroll
              ? 'min-h-[36rem] max-h-[44rem] overflow-y-auto overscroll-y-auto scrollbar-overlay'
              : 'overflow-y-clip',
          )}
        >
        <ViewportManagedTable
          columnOrderPreferenceKey={preferenceKey}
          defaultColumnOrder={defaultColumnOrder}
          responsiveCards={!isSalesTable && !keepTable}
          containerClassName={
            verticalScroll
              ? 'min-w-0 max-w-none overflow-visible'
              : fitContent
                ? 'w-full min-w-0 max-w-none overflow-visible'
                : undefined
          }
          containerStyle={tableMinWidth
            ? { width: `max(100%, ${tableMinWidth}px)`, maxWidth: 'none', ...(verticalScroll ? { overflow: 'visible' } : {}) }
            : verticalScroll ? { overflow: 'visible' } : undefined}
          style={tableMinWidth ? { width: '100%', minWidth: `${tableMinWidth}px`, maxWidth: 'none' } : undefined}
          className={cn(fitContent ? 'w-full min-w-full' : 'w-full min-w-max', 'table-fixed')}
        >
          {renderTableColumnGroup()}
          {renderTableHeader()}
          <TableBody>
            {data.map((row, rowIndex) => {
              const rowId = row[idField];
              const isDraft = draftRows.has(rowId);
              const isSelected = selectedIds.has(rowId);
              const isRowSelectableValue = isRowSelectable?.(row) ?? true;
              const isHighlighted = highlightedRowId != null && String(highlightedRowId) === String(rowId);
              const isOpening = openingRowId != null && String(openingRowId) === String(rowId);

              return (
                <TableRow 
                  key={rowId} 
                  onClick={(event) => handleRowInteraction(event, row)}
                  onDoubleClick={(event) => handleRowInteraction(event, row, true)}
                  className={cn(
                    "group/row h-14 transition-colors duration-150",
                    (onRowClick || onRowDoubleClick) && "cursor-pointer",
                    isHighlighted
                      ? "bg-primary/10 hover:bg-primary/15 border-l-2 border-l-primary ring-1 ring-inset ring-primary/50"
                      : isSelected ? "bg-primary/5 hover:bg-primary/10 border-l-2 border-l-primary" : "hover:bg-muted/20"
                  )}
                  aria-busy={isOpening || undefined}
                  data-detail-opening={isOpening ? 'true' : undefined}
                >
                  {showSelection && (
                    <TableCell className="text-center">
                      <Checkbox 
                        checked={isSelected} 
                        disabled={!isRowSelectableValue}
                        aria-label={isRowSelectableValue ? `Seleccionar fila ${String(rowId)}` : 'Registro protegido; no se puede seleccionar'}
                        title={isRowSelectableValue ? undefined : 'Registro aprobado o aplicado; no se puede seleccionar'}
                        onCheckedChange={() => toggleSelectRow(rowId)}
                      />
                    </TableCell>
                  )}
                  {displayColumns.map((col, colIndex) => {
                    const colKey = col.key as string;
                    const value = row[colKey];
                    const isEditing = editingCell?.rowId === rowId && editingCell?.colKey === colKey;
                    const displayedValue = col.render ? col.render(value, row) : (
                      <span className={cn(
                        "text-[13px] transition-colors",
                        isDraft ? "text-primary flex items-center gap-1.5" : "text-foreground font-normal"
                      )}>
                        {isDraft && <span title="Borrador">📝</span>}
                        {value}
                      </span>
                    );
                    const copyValue = isEditing ? null : getCopyValue(col, row, displayedValue);

                    return (
                      <TableCell 
                        key={colKey}
                        data-copy-value={copyValue ?? undefined}
                        data-copy-label={col.header}
                        data-copyable={copyValue === null ? 'false' : undefined}
                        data-row-click-exempt={isCellEditable(row, col) ? 'true' : undefined}
                        tabIndex={focusedCell.rowIndex === rowIndex && focusedCell.colIndex === colIndex ? 0 : -1}
                        data-grid-row-index={rowIndex}
                        data-grid-col-index={colIndex}
                        onFocus={() => setFocusedCell({ rowIndex, colIndex })}
                        onClick={() => {
                          focusGridCell(rowIndex, colIndex);
                          handleCellClick(rowId, colKey, value, isCellEditable(row, col));
                        }}
                        className={cn(
                          "relative group/cell h-14 min-w-0",
                          isCellEditable(row, col) ? "cursor-cell" : "cursor-default",
                          isCellEditable(row, col) && "hover:bg-primary/5 transition-colors",
                          isEditing && "p-0",
                          // El recuadro solo cuando la celda tiene el foco del teclado: antes la primera celda de cada tabla salía marcada sin que nadie la tocara.
                          !isEditing && "outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary/50"
                        )}
                      >
                        {isEditing ? (
                          <div
                            className="absolute inset-0 z-10 flex items-center bg-background border-2 border-primary p-1 shadow-xl"
                            onClick={(event) => event.stopPropagation()}
                          >
                            {col.type === 'select' ? (
                              <Select
                                value={toRadixSelectValue(editValue)}
                                onValueChange={(nextValue) => {
                                  const newVal = fromRadixSelectValue(nextValue);
                                  setEditValue(newVal);
                                  // For select, we often want to save immediately
                                  handleSave(rowId, colKey, newVal);
                                }}
                              >
                                <SelectTrigger size="sm" onBlur={() => handleSave(rowId, colKey)} className="h-full w-full rounded-none border-none bg-transparent px-2 text-[13px] font-medium shadow-none focus-visible:ring-0">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {col.options?.map(opt => (
                                    <SelectItem key={opt.value} value={toRadixSelectValue(opt.value)}>{opt.label}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                ref={inputRef}
                                type={col.type === 'datetime-local' ? 'datetime-local' : col.type === 'date' ? 'date' : col.type === 'number' ? 'number' : 'text'}
                                value={editValue ?? ''}
                                onChange={(e) => setEditValue(e.target.value)}
                                onBlur={(event) => handleSave(rowId, colKey, event.currentTarget.value)}
                                onKeyDown={(e) => handleKeyDown(e, rowId, colKey)}
                                className="h-full w-full border-none focus-visible:ring-0 text-[13px] font-medium px-2"
                              />
                            )}
                          </div>
                        ) : (
                          <div className="flex min-w-0 items-center gap-1 px-2">
                            <div className="min-w-0 flex-1 overflow-hidden">
                              {displayedValue}
                            </div>
                            {isCellEditable(row, col) && <Pencil className="ml-auto size-3 opacity-0 transition-opacity group-hover:opacity-30 text-primary" />}
                          </div>
                        )}
                      </TableCell>
                    );
                  })}
                  <TableCell
                    data-actions-column="true"
                    className={cn(
                      'h-14 min-w-0 max-w-full overflow-hidden whitespace-nowrap pr-2 text-right align-middle transition-colors pointer-events-auto',
                      actionsWidth,
                    )}
                    style={{ width: `${actionColumnWidth}px`, minWidth: `${actionColumnWidth}px` }}
                  >
                    <div data-action-group="true" className="relative z-30 flex min-w-max flex-nowrap items-center justify-end gap-1 overflow-visible whitespace-nowrap transition-all pointer-events-auto">
                      {isOpening && <span role="status" className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-primary/10 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-primary" title="Abriendo detalle">
                        <Loader2 className="size-3 animate-spin" /> <span className="hidden 2xl:inline">Abriendo…</span>
                      </span>}
                      {canOpenRowEditor(row) && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          title="Editar registro"
                          aria-label={`Editar registro ${cardHeading(row).title}`}
                          className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-primary/10 hover:text-primary"
                          onClick={(event) => { event.stopPropagation(); openRowEditor(row); }}
                        >
                          <Pencil className="size-4" />
                        </Button>
                      )}
                      {actions?.(row)}
                      {onRowDelete && (canDeleteRow?.(row) ?? true) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Eliminar registro"
                          aria-label="Eliminar registro"
                          className="size-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg"
                          onClick={() => setConfirmDeleteId(rowId)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            
            {/* Empty State */}
            {data.length === 0 && !isLoading && (
              <TableRow>
                <TableCell colSpan={displayColumns.length + (showSelection ? 2 : 1)} className="h-32 text-center text-muted-foreground/50 text-sm">
                   No hay registros disponibles.
                </TableCell>
              </TableRow>
            )}

            {/* Loading skeleton placeholder could go here */}
          </TableBody>
        </ViewportManagedTable>
        </div>
      </div>

      <div className={cn(effectiveLayoutMode === 'table' ? 'hidden' : 'grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]', effectiveLayoutMode === 'responsive' && 'xl:hidden')}>
        {data.map((row) => {
          const rowId = row[idField];
          const isSelected = selectedIds.has(rowId);
          const isRowSelectableValue = isRowSelectable?.(row) ?? true;
          const isHighlighted = highlightedRowId != null && String(highlightedRowId) === String(rowId);
          const isOpening = openingRowId != null && String(openingRowId) === String(rowId);
          return (
            <motion.article
              key={rowId}
              layout
              onClick={(event) => handleRowInteraction(event, row)}
              onDoubleClick={(event) => handleRowInteraction(event, row, true)}
              className={cn(
                'min-w-0 overflow-hidden rounded-2xl border border-border/50 bg-card/70 shadow-sm',
                (onRowClick || onRowDoubleClick) && 'cursor-pointer',
                isHighlighted ? 'border-primary bg-primary/10 ring-2 ring-primary/40' : isSelected && 'border-primary/50 bg-primary/5'
              )}
              aria-busy={isOpening || undefined}
              data-detail-opening={isOpening ? 'true' : undefined}
            >
              <div className="flex min-w-0 items-start justify-between gap-3 border-b border-border/40 p-4">
                <div className="flex min-w-0 items-start gap-3">
                  {showSelection && (
                    <Checkbox
                      className="mt-0.5 shrink-0"
                      checked={isSelected}
                      disabled={!isRowSelectableValue}
                      aria-label={isRowSelectableValue ? `Seleccionar registro ${String(rowId)}` : 'Registro protegido; no se puede seleccionar'}
                      title={isRowSelectableValue ? undefined : 'Registro aprobado o aplicado; no se puede seleccionar'}
                      onCheckedChange={() => toggleSelectRow(rowId)}
                    />
                  )}
                  <div className="min-w-0">
                    <p className={cn('text-sm font-black text-foreground', useSalesCards ? '[overflow-wrap:anywhere]' : 'truncate')}>
                      {cardHeading(row).title}
                    </p>
                    <p className="empty:hidden mt-0.5 break-words text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                      {cardHeading(row).subtitle}
                    </p>
                  </div>
                  {isOpening && <span role="status" className="inline-flex max-w-full shrink-0 items-center gap-1 rounded-lg bg-primary/10 px-2 py-1 text-[9px] font-black uppercase tracking-wider text-primary">
                    <Loader2 className="size-3 animate-spin" /> Abriendo…
                  </span>}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-x-4 gap-y-3 p-4 sm:grid-cols-2" data-sales-card-fields={effectiveLayoutMode === 'cards' || undefined}>
                {displayColumns.map((col) => {
                  const colKey = col.key as string;
                  const value = row[col.key as string];
                  const isEditing = editingCell?.rowId === rowId && editingCell?.colKey === colKey;
                  const displayedValue = isEditing
                    ? null
                    : col.render
                      ? col.render(value, row)
                      : String(value ?? '—');
                  const copyValue = isEditing ? null : getCopyValue(col, row, displayedValue);
                  return (
                    <div
                      key={colKey}
                      className={cn('min-w-0 rounded-xl', isCellEditable(row, col) && 'transition-colors hover:bg-primary/5')}
                      onClick={(event) => {
                        if (!isCellEditable(row, col)) return;
                        event.stopPropagation();
                        handleCellClick(rowId, colKey, value, isCellEditable(row, col));
                      }}
                    >
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <p className="min-w-0 text-[9px] font-black uppercase tracking-widest text-muted-foreground/60">
                          {col.header}
                        </p>
                        {isCellEditable(row, col) && !isEditing && (
                          <button
                            type="button"
                            title={`Editar ${col.header}`}
                            aria-label={`Editar ${col.header}`}
                            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-primary hover:bg-primary/10"
                            onPointerDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              handleCellClick(rowId, colKey, value, isCellEditable(row, col));
                            }}
                          >
                            <Pencil className="size-3" />
                          </button>
                        )}
                      </div>
                      {isEditing ? (
                        col.type === 'select' ? (
                          <Select
                            value={toRadixSelectValue(editValue)}
                            onValueChange={(nextValue) => {
                              const newValue = fromRadixSelectValue(nextValue);
                              setEditValue(newValue);
                              void handleSave(rowId, colKey, newValue);
                            }}
                          >
                            <SelectTrigger size="sm" onBlur={() => void handleSave(rowId, colKey)} onClick={(event) => event.stopPropagation()} className="h-9 w-full rounded-lg border-primary bg-background px-2 text-sm font-medium text-foreground">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {col.options?.map((option) => (
                                <SelectItem key={option.value} value={toRadixSelectValue(option.value)}>{option.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            ref={inputRef}
                            type={col.type === 'datetime-local' ? 'datetime-local' : col.type === 'date' ? 'date' : col.type === 'number' ? 'number' : 'text'}
                            value={editValue ?? ''}
                            onChange={(event) => setEditValue(event.target.value)}
                            onBlur={(event) => void handleSave(rowId, colKey, event.currentTarget.value)}
                            onKeyDown={(event) => handleKeyDown(event, rowId, colKey)}
                            onClick={(event) => event.stopPropagation()}
                            className="h-9 w-full min-w-0 rounded-lg border-primary text-sm font-medium"
                          />
                        )
                      ) : (
                        <div className="flex min-w-0 items-start gap-2">
                          <div className="min-w-0 flex-1 text-sm font-medium text-foreground [overflow-wrap:anywhere]">
                            {displayedValue}
                          </div>
                          {renderCopyAction(col, copyValue)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {(actions || onRowDelete || canOpenRowEditor(row)) && (
                <div data-action-group="true" className="flex min-w-0 flex-wrap items-center justify-end gap-2 border-t border-border/40 bg-muted/10 p-3">
                  {canOpenRowEditor(row) && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 rounded-xl px-4 text-xs font-black uppercase tracking-widest"
                      onClick={(event) => { event.stopPropagation(); openRowEditor(row); }}
                    >
                      <Pencil className="mr-2 size-4" /> Editar
                    </Button>
                  )}
                  {actions?.(row)}
                  {onRowDelete && (canDeleteRow?.(row) ?? true) && (
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-10 rounded-xl px-4 text-xs font-black uppercase tracking-widest"
                      onClick={() => setConfirmDeleteId(rowId)}
                    >
                      <Trash2 className="mr-2 size-4" /> Eliminar
                    </Button>
                  )}
                </div>
              )}
            </motion.article>
          );
        })}
        {data.length === 0 && !isLoading && (
          <div className="rounded-2xl border border-dashed border-border/50 px-4 py-12 text-center text-sm italic text-muted-foreground">
            No hay registros disponibles.
          </div>
        )}
      </div>

      {pagination && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/40 pt-3 text-xs text-muted-foreground" data-tour="sales-list-pagination">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span>Mostrar</span>
            <Select value={String(pagination.pageSize)} onValueChange={(nextValue) => pagination.onPageSizeChange(Number(nextValue) as SalesPaginationControls['pageSize'])}>
              <SelectTrigger size="sm" className="h-8 w-auto rounded-lg border-border/50 bg-background px-2 font-bold text-foreground" aria-label="Registros por página">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                {(pagination.pageSize >= 200 ? [200, 400, 500] : [50, 100, 200, 400, 500]).map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}
              </SelectContent>
            </Select>
            <span>por página</span>
            <span className="ml-2 rounded-lg border border-border/40 px-2 py-1">
              {pagination.total === 0 ? '0' : `${formatQuantityNumber((pagination.page - 1) * pagination.pageSize + 1)}-${formatQuantityNumber(Math.min(pagination.page * pagination.pageSize, pagination.total))}`} de {formatQuantityNumber(pagination.total)}{pagination.groupedRows !== undefined && pagination.groupedRows !== Math.min(pagination.pageSize, pagination.total - (pagination.page - 1) * pagination.pageSize) ? ` cobros · ${formatQuantityNumber(pagination.groupedRows)} ${pagination.groupedRows === 1 ? 'recibo' : 'recibos'} en pantalla` : ''}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination.onPageChange(1)} disabled={pagination.page <= 1} aria-label="Primera página"><ChevronsLeft className="size-4" /></button>
            <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination.onPageChange(pagination.page - 1)} disabled={pagination.page <= 1} aria-label="Página anterior"><ChevronLeft className="size-4" /></button>
            <span className="min-w-24 text-center font-bold text-foreground">Pág. {pagination.page} / {Math.max(1, pagination.totalPages)}</span>
            <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination.onPageChange(pagination.page + 1)} disabled={pagination.page >= pagination.totalPages} aria-label="Página siguiente"><ChevronRight className="size-4" /></button>
            <button type="button" className="rounded-lg border border-border/50 p-2 disabled:opacity-30" onClick={() => pagination.onPageChange(pagination.totalPages)} disabled={pagination.page >= pagination.totalPages} aria-label="Última página"><ChevronsRight className="size-4" /></button>
          </div>
        </div>
      )}

      <Dialog open={editingRecord !== null} onOpenChange={(open) => { if (!open && !recordEditSaving) setEditingRecord(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-2xl rounded-3xl">
          <DialogHeader>
            <DialogTitle>Editar registro</DialogTitle>
            <DialogDescription>Actualiza los campos permitidos para este registro.</DialogDescription>
          </DialogHeader>
          {editingRecord && (
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              {getEditableColumns(editingRecord).map((column) => {
                const key = String(column.key);
                const fieldId = `row-edit-${String(editingRecord[idField])}-${key}`;
                const value = recordEditValues[key];
                const options = column.options || [];
                const currentOptionExists = options.some((option) => String(option.value) === String(value ?? ''));
                return (
                  <div key={key} className="min-w-0 space-y-1.5">
                    <Label htmlFor={fieldId}>{column.header}</Label>
                    {column.type === 'select' && options.length > 0 ? (
                      <Select
                        value={toRadixSelectValue(value)}
                        onValueChange={(nextValue) => setRecordEditValues((current) => ({ ...current, [key]: fromRadixSelectValue(nextValue) }))}
                        disabled={recordEditSaving}
                      >
                        <SelectTrigger id={fieldId} className="w-full max-w-full">
                          <SelectValue placeholder={`Seleccionar ${column.header.toLowerCase()}`} />
                        </SelectTrigger>
                        <SelectContent>
                          {value !== '' && value !== null && value !== undefined && !currentOptionExists && (
                            <SelectItem value={toRadixSelectValue(value)}>{String(value)}</SelectItem>
                          )}
                          {options.map((option) => <SelectItem key={option.value} value={toRadixSelectValue(option.value)}>{option.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        id={fieldId}
                        type={column.type === 'datetime-local' ? 'datetime-local' : column.type === 'date' ? 'date' : column.type === 'number' ? 'number' : 'text'}
                        value={toEditorInputValue(value, column.type)}
                        onChange={(event) => setRecordEditValues((current) => ({ ...current, [key]: event.target.value }))}
                        disabled={recordEditSaving}
                        className="w-full max-w-full"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingRecord(null)} disabled={recordEditSaving}>Cancelar</Button>
            <Button type="button" onClick={() => void saveRowEditor()} disabled={recordEditSaving}>
              {recordEditSaving && <Loader2 className="mr-2 size-4 animate-spin" />}
              {recordEditSaving ? 'Guardando…' : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={mobileActionsRow !== null} onOpenChange={(open) => !open && setMobileActionsRow(null)}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-sm rounded-3xl p-0">
          <DialogHeader className="border-b border-border/40 px-5 py-4">
            <DialogTitle className="text-base font-black">Acciones del registro</DialogTitle>
            <DialogDescription className="sr-only">Acciones disponibles para el registro seleccionado</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 p-4" onClick={() => setMobileActionsRow(null)}>
            {mobileActionsRow && actions?.(mobileActionsRow)}
            {mobileActionsRow && onRowDelete && (canDeleteRow?.(mobileActionsRow) ?? true) && (
              <Button
                type="button"
                variant="destructive"
                className="h-11 w-full justify-start rounded-xl"
                onClick={() => setConfirmDeleteId(mobileActionsRow[idField])}
              >
                <Trash2 className="mr-2 size-4" /> Eliminar
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        open={confirmDeleteId !== null}
        onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}
        title="¿Eliminar registro?"
        description="¿Estás seguro de que deseas eliminar este registro? Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        variant="destructive"
        loading={deleteLoading}
        onConfirm={async () => {
          if (confirmDeleteId === null || !onRowDelete) return;
          try {
            setDeleteLoading(true);
            await onRowDelete(confirmDeleteId);
          } finally {
            setDeleteLoading(false);
            setConfirmDeleteId(null);
          }
        }}
      />
      <ConfirmDialog
        open={confirmBulkDeleteIds.length > 0}
        onOpenChange={(open) => { if (!open) setConfirmBulkDeleteIds([]); }}
        title={bulkConfirmationCopy?.title ?? (isBulkCancel
          ? `¿Cancelar ${confirmBulkDeleteIds.length} ${confirmBulkDeleteIds.length === 1 ? bulkItemSingularLabel : bulkItemPluralLabel}?`
          : isBulkReject ? '¿Rechazar registros seleccionados?' : '¿Eliminar registros seleccionados?')}
        description={bulkConfirmationCopy?.description ?? (isBulkCancel || isBulkReject
          ? isBulkCancel
            ? `Se cancelará${confirmBulkDeleteIds.length === 1 ? '' : 'n'} ${confirmBulkDeleteIds.length} ${confirmBulkDeleteIds.length === 1 ? bulkItemSingularLabel : bulkItemPluralLabel}. Se conservarán sus datos y esta acción no se puede deshacer.`
            : `${confirmBulkDeleteIds.length} registros quedarán rechazados. No se borrará ningún dato y esta acción no se puede deshacer.`
          : `Se eliminarán ${confirmBulkDeleteIds.length} registros. Esta acción no se puede deshacer.`)}
        cancelLabel={bulkConfirmationCopy?.cancelLabel ?? (isBulkCancel ? 'Volver' : 'Cancelar')}
        confirmLabel={bulkConfirmationCopy?.confirmLabel ?? (isBulkCancel
          ? `Sí, cancelar ${confirmBulkDeleteIds.length} ${confirmBulkDeleteIds.length === 1 ? bulkItemSingularLabel : bulkItemPluralLabel}`
          : bulkActionLabel)}
        variant="destructive"
        loading={bulkDeleteLoading}
        onConfirm={async () => {
          if (!onBulkDelete || confirmBulkDeleteIds.length === 0) return;
          try {
            setBulkDeleteLoading(true);
            await onBulkDelete(confirmBulkDeleteIds);
            setSelectedIds(new Set());
            setConfirmBulkDeleteIds([]);
          } finally {
            setBulkDeleteLoading(false);
          }
        }}
      />
    </div>
    </BoneyardSkeleton>
  );
}
