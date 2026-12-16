import { Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Button } from '../ui/button';
import { PriceListRowsTable } from './PriceListRowsTable';
import type { ComponentProps } from 'react';

interface Props extends ComponentProps<typeof PriceListRowsTable> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sin permiso para crear no se muestra el botón. */
  onCreateList?: () => void;
}

/** Buscador de listas de precios: cada lista con los precios de sus productos. */
export function PriceListCustomersDialog({ open, onOpenChange, onCreateList, ...table }: Props) {
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-6xl sm:max-w-6xl overflow-y-auto p-4 sm:p-6"
      // Escape en una casilla de precio solo cancela la edición, no cierra la ventana.
      onEscapeKeyDown={(event) => { if (document.activeElement?.hasAttribute('data-price-cell')) event.preventDefault(); }}>
      <DialogHeader>
        <DialogTitle>Precios por cliente</DialogTitle>
        <DialogDescription>Busca una lista o filtra por productos para ver sus precios. Con el lápiz cambias su nombre y sus clientes.</DialogDescription>
      </DialogHeader>
      {onCreateList && <div className="flex justify-end">
        <Button type="button" size="sm" onClick={onCreateList}><Plus className="mr-2 size-4" aria-hidden="true" /> Nueva lista</Button>
      </div>}
      <PriceListRowsTable {...table} />
    </DialogContent>
  </Dialog>;
}
