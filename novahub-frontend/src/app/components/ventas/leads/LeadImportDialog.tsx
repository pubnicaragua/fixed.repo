import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog';
import { toast } from '../../../services/toast';
import { businessLeadsService } from '../../../services/business-leads.service';
import { parseSpreadsheetInWorker } from '../../../utils/import-spreadsheet';
import { formatQuantityNumber } from '../../../utils/currency';
import { TEMPLATE_SHEET, downloadLeadsWorkbook, previewColumns, readLeadRows, type SheetLead } from './leadExcel';
import { failure } from './leadUtils';

const BATCH = 50;
const MAX_ROWS = 2000;
/** Celda de la vista previa: cuadrícula como la de una hoja de cálculo. */
const cell = 'border-b border-r border-border px-2 py-1.5';

/** Carga masiva: descargar la plantilla, llenarla, revisar lo que se leyó y cargarlo por tandas. */
export function LeadImportDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [items, setItems] = useState<SheetLead[]>([]);
  const [fileName, setFileName] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [result, setResult] = useState<{ created: number; errors: Array<{ row: number; message: string }> } | null>(null);
  const busy = progress !== null;
  const ready = items.filter((item) => item.problems.length === 0);
  const withProblems = items.length - ready.length;
  const columns = previewColumns(items);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setItems([]); setResult(null); setFileName(file.name);
    try {
      const { rows } = await parseSpreadsheetInWorker(file, TEMPLATE_SHEET);
      const read = readLeadRows(rows);
      if (read.length === 0) toast.error('El archivo no tiene filas con datos.');
      else if (read.length > MAX_ROWS) toast.error(`Carga hasta ${formatQuantityNumber(MAX_ROWS)} leads por archivo.`);
      else setItems(read);
    } catch (error) { toast.error(failure(error)); }
  };

  const load = async () => {
    const errors: Array<{ row: number; message: string }> = [];
    let created = 0;
    setProgress(0);
    let sent = 0;
    try {
      for (; sent < ready.length; sent += BATCH) {
        const batch = ready.slice(sent, sent + BATCH);
        const response = await businessLeadsService.bulkCreate(batch.map((item) => item.lead));
        created += response.created;
        errors.push(...response.errors.map((error) => ({ row: batch[error.row - 1]?.row ?? error.row, message: error.message })));
        setProgress(Math.min(ready.length, sent + BATCH));
      }
    } catch (error) {
      errors.push({ row: ready[sent]?.row ?? 0, message: `${failure(error)} Desde esta fila no se confirmó la carga; puedes volver a subir el archivo y los repetidos se omiten.` });
    }
    setProgress(null);
    setResult({ created, errors });
    setItems([]);
    if (created) { toast.success(`${formatQuantityNumber(created)} lead${created === 1 ? '' : 's'} cargado${created === 1 ? '' : 's'}`); onDone(); }
    // Se cierra sola solo si todo entró; con filas sin cargar se queda abierta para ver cuáles y por qué.
    if (created && errors.length === 0) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="nh-module-title">Carga masiva de leads</DialogTitle>
          <DialogDescription>Descarga la plantilla, llénala y súbela. Antes de cargar verás lo que se leyó. Solo «Empresa» es obligatoria.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" onClick={() => void downloadLeadsWorkbook().catch((error) => toast.error(failure(error)))} disabled={busy}><Download className="mr-1.5 size-4" />1. Descargar plantilla</Button>
          <Button type="button" variant="outline" asChild>
            <label className={busy ? 'pointer-events-none opacity-50' : 'cursor-pointer'}>
              <Upload className="mr-1.5 size-4" />2. Elegir archivo lleno
              <input type="file" accept=".xlsx,.xls,.csv" className="sr-only" disabled={busy} onChange={(event) => { void choose(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
          </Button>
          {fileName && <span className="min-w-0 truncate text-xs text-muted-foreground">{fileName}</span>}
        </div>

        {items.length > 0 && (
          <>
            <p className="text-sm" role="status">{formatQuantityNumber(ready.length)} listo{ready.length === 1 ? '' : 's'} para cargar{withProblems ? ` · ${formatQuantityNumber(withProblems)} con errores (no se cargan)` : ''}.</p>
            <div className="max-h-[50vh] overflow-auto rounded-md border border-border" tabIndex={0} role="region" aria-label="Vista previa del archivo">
              <table data-responsive-cards="false" className="w-max min-w-full border-separate border-spacing-0 text-xs">
                <thead>
                  <tr>{['Fila', 'Revisión', ...columns.map((column) => column.header)].map((title) => <th key={title} scope="col" className={`sticky top-0 z-10 whitespace-nowrap bg-muted text-left font-bold ${cell}`}>{title}</th>)}</tr>
                </thead>
                <tbody>
                  {[...items].sort((a, b) => Number(b.problems.length > 0) - Number(a.problems.length > 0) || a.row - b.row).slice(0, 200).map((item) => (
                    <tr key={item.row} className={item.problems.length ? 'bg-destructive/5' : 'hover:bg-muted/40'}>
                      <td className={`bg-muted/50 text-center tabular-nums text-muted-foreground ${cell}`}>{item.row}</td>
                      <td className={`${cell} ${item.problems.length ? 'min-w-56 text-destructive' : 'whitespace-nowrap text-muted-foreground'}`}>{item.problems.join(' ') || 'Lista'}</td>
                      {columns.map((column) => <td key={column.header} className={`max-w-64 truncate whitespace-nowrap ${cell}`} title={column.text(item.lead)}>{column.text(item.lead)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {items.length > 200 && <p className="text-xs text-muted-foreground">Se muestran 200 filas (primero las que tienen errores); se cargan todas las listas.</p>}
          </>
        )}

        {result && (
          <div className="space-y-2" role="status">
            <p className="text-sm font-semibold">{formatQuantityNumber(result.created)} cargado{result.created === 1 ? '' : 's'}{result.errors.length ? ` · ${formatQuantityNumber(result.errors.length)} sin cargar` : ''}.</p>
            {result.errors.length > 0 && <ul className="max-h-40 overflow-y-auto rounded-lg bg-destructive/5 p-2 text-xs text-destructive">{result.errors.map((error) => <li key={error.row}>Fila {error.row}: {error.message}</li>)}</ul>}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cerrar</Button>
          <Button type="button" onClick={() => void load()} disabled={busy || ready.length === 0}>{busy ? `Cargando ${progress} de ${ready.length}…` : `3. Cargar ${ready.length || ''} lead${ready.length === 1 ? '' : 's'}`}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
