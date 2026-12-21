import { Table } from "@/app/components/ui/table";
import { useState } from 'react';
import * as XLSX from 'xlsx';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { customersService, type CustomerBalanceImportBatch, type CustomerBalanceImportResult } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { getCurrencySymbol } from '../../utils/currency';
import { favorTerms } from '../../utils/favorTerminology';

type ImportRow = { code: string; name: string; amount: string | number | null; status: string; row: number };

interface CustomerBalanceImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerIds: string[];
  canPrepare: boolean;
  canImport: boolean;
  onCompleted: (result: CustomerBalanceImportResult) => void;
}

const normalizeHeader = (value: unknown) => String(value || '').trim().toLocaleLowerCase('es-NI')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');

const normalizeBalanceStatus = (value: unknown) => {
  const normalized = String(value || '').trim().toLocaleLowerCase('es-NI')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  const labels: Record<string, string> = {
    'pendiente activo': 'Pendiente activo',
    'pendiente atrasado': 'Pendiente atrasado',
    'pendiente vencido': 'Pendiente vencido',
  };
  return labels[normalized] || '';
};

const findImportColumns = (matrix: any[][]) => {
  for (let headerRow = 0; headerRow < Math.min(matrix.length, 20); headerRow += 1) {
    const headers = (matrix[headerRow] || []).map(normalizeHeader);
    const codeIndex = headers.findIndex((header) => ['codigo cliente', 'codigo del cliente', 'codigo de cliente', 'codigo', 'cod cliente'].includes(header));
    const nameIndex = headers.findIndex((header) => header.startsWith('nombre') || header === 'cliente');
    const balanceIndex = headers.findIndex((header) => header.startsWith('saldo') || header.startsWith('pendiente'));
    const amountIndex = balanceIndex >= 0 ? balanceIndex : headers.findIndex((header) => header.startsWith('monto') || header.startsWith('importe'));
    const statusIndex = headers.findIndex((header) => header.startsWith('estado'));
    if (codeIndex >= 0 && nameIndex >= 0 && amountIndex >= 0 && statusIndex >= 0) {
      return { headerRow, codeIndex, nameIndex, amountIndex, statusIndex };
    }
  }
  return null;
};

const exclusionReasonLabel = (reason: string) => {
  const labels: Record<string, string> = {
    HAS_BALANCE_DUE: 'tiene deuda pendiente',
    HAS_BALANCE_FAVOR: 'tiene ' + favorTerms().term + '',
    OPEN_CUSTOMER_LOAN: 'tiene un préstamo activo',
  };
  return String(reason || '').split(',').map((code) => labels[code] || code.replaceAll('_', ' ').toLocaleLowerCase('es-NI')).join('; ');
};

const parseAmount = (value: unknown): string | number | null => {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  if (typeof value === 'number') return value;
  const source = String(value).trim();
  let normalized = source
    .replace(/^(?:C\$|US\$|USD|NIO)\s*/i, '')
    .replace(/\s*(?:NIO|USD)$/i, '')
    .replace(/[\s\u00a0$₡]/g, '');
  if (/[a-z]/i.test(normalized)) return source;
  const comma = normalized.lastIndexOf(',');
  const dot = normalized.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) {
    normalized = comma > dot
      ? normalized.replace(/\./g, '').replace(',', '.')
      : normalized.replace(/,/g, '');
  } else if (comma >= 0) {
    const decimals = normalized.length - comma - 1;
    normalized = decimals > 0 && decimals <= 2 ? normalized.replace(',', '.') : normalized.replace(/,/g, '');
  }
  return normalized || String(value).trim();
};

export function CustomerBalanceImportDialog({ open, onOpenChange, customerIds, canPrepare, canImport, onCompleted }: CustomerBalanceImportDialogProps) {
  const [batch, setBatch] = useState<CustomerBalanceImportBatch | null>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [readLoading, setReadLoading] = useState(false);
  const [readProgress, setReadProgress] = useState(0);
  const [importLoading, setImportLoading] = useState(false);
  const [result, setResult] = useState<CustomerBalanceImportResult | null>(null);
  const validAmountCount = rows.filter(({ amount }) => amount !== null && String(amount).trim() !== '' && Number.isFinite(Number(amount)) && Number(amount) > 0).length;
  const emptyAmountCount = rows.filter(({ amount }) => amount === null || String(amount).trim() === '').length;
  const invalidAmountCount = rows.length - validAmountCount - emptyAmountCount;
  const invalidStatusCount = rows.filter(({ amount, status }) => amount !== null && String(amount).trim() !== ''
    && Number.isFinite(Number(amount)) && Number(amount) > 0 && !normalizeBalanceStatus(status)).length;
  const reviewSelection = async () => {
    if (!canPrepare) return;
    if (!customerIds.length) return void toast.error('Selecciona al menos un cliente de la tabla.');
    setReviewLoading(true);
    try {
      const prepared = await customersService.prepareBalanceImportBatch([...new Set(customerIds)]);
      setBatch(prepared);
      setRows([]);
      setFileName('');
      setResult(null);
      toast.success(`Revisión lista: ${prepared.customers.length} elegibles · ${prepared.excluded.length} excluidos.`);
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, 'No se pudo revisar la selección de clientes.'));
    } finally {
      setReviewLoading(false);
    }
  };

  const downloadTemplate = () => {
    if (!batch?.customers.length) return;
    const headers = ['Código del cliente', 'Nombre del cliente', `Saldo pendiente (${batch.currency})`, 'Estado del saldo'];
    const sheet = XLSX.utils.aoa_to_sheet([
      headers,
      ...batch.customers.map((customer) => [customer.code, customer.name, '', '']),
    ]);
    sheet['!cols'] = [{ wch: 24 }, { wch: 38 }, { wch: 24 }, { wch: 25 }];
    sheet['!autofilter'] = { ref: `A1:D${batch.customers.length + 1}` };
    const guide = XLSX.utils.aoa_to_sheet([
      ['GUÍA DE CARGA DE SALDOS DE CLIENTES'],
      ['Puedes importar cualquier archivo Excel que tenga las columnas Código del cliente, Nombre del cliente, Saldo y Estado. No necesita un identificador interno ni una hoja específica.'],
      ['El Código del cliente vincula el saldo con el cliente registrado. El nombre sirve para revisar que la fila sea correcta.'],
      ['Escribe un saldo positivo en la moneda base de la empresa y el estado completo: “Pendiente activo”, “Pendiente atrasado” o “Pendiente vencido”.'],
      ['Deja el saldo vacío para omitir esa fila. Las filas con saldo se validan de nuevo al importar.'],
      ['Si el cliente no existe en esta sucursal o ya no es elegible, el sistema devolverá un error indicando la fila y el motivo.'],
    ]);
    guide['!cols'] = [{ wch: 112 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Saldos');
    XLSX.utils.book_append_sheet(workbook, guide, 'Guía de llenado');
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `plantilla_saldos_clientes_${date}.xlsx`, { compression: true });
    toast.success(`Excel generado con ${batch.customers.length} clientes elegibles.`);
  };

  const readFile = async (file: File) => {
    setReadLoading(true);
    setReadProgress(3);
    setRows([]);
    setFileName('');
    setResult(null);
    try {
      const parsedWorkbook = await parseSpreadsheetInWorker(file, undefined, true, setReadProgress);
      const sheets = parsedWorkbook.sheets || (parsedWorkbook.sheetName ? { [parsedWorkbook.sheetName]: parsedWorkbook.rows } : {});
      const source = Object.entries(sheets).map(([sheetName, matrix]) => ({ sheetName, matrix, columns: findImportColumns(matrix) })).find((entry) => entry.columns);
      if (!source?.columns) {
        throw new Error('El Excel debe incluir estas columnas en una misma hoja: Código del cliente, Nombre, Saldo y Estado.');
      }
      const { headerRow, codeIndex, nameIndex, amountIndex, statusIndex } = source.columns;
      const entries = source.matrix.slice(headerRow + 1).map((cells, index) => ({
        code: String(cells?.[codeIndex] ?? '').trim(),
        name: String(cells?.[nameIndex] ?? '').trim(),
        amount: parseAmount(cells?.[amountIndex]),
        status: statusIndex >= 0 ? String(cells?.[statusIndex] ?? '').trim() : '',
        row: headerRow + index + 2,
      })).filter((entry) => entry.code || entry.name || entry.amount !== null || entry.status);
      if (!entries.length) throw new Error(`La hoja “${source.sheetName}” no contiene filas de clientes.`);
      setFileName(file.name);
      setRows(entries);
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, 'No se pudo leer el archivo de saldos.'));
    } finally {
      setReadLoading(false);
    }
  };

  const importFile = async () => {
    if (!canImport || !validAmountCount || invalidAmountCount || invalidStatusCount) return;
    setImportLoading(true);
    try {
      const imported = await customersService.importBalanceAdjustmentsFromFile({
        sourceFileName: fileName,
        rows: rows.map(({ code, name, amount, status, row }) => ({ code, name, amount, status, sourceRow: row })),
      });
      setResult(imported);
      onCompleted(imported);
      if (imported.imported) toast.success(`Se cargaron ${imported.imported} saldos en ${imported.currency}.`);
      else toast.error('No se cargó ningún saldo. Revisa las filas omitidas y rechazadas.');
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, 'No se pudo importar el archivo de saldos.'));
    } finally {
      setImportLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!reviewLoading && !readLoading && !importLoading) onOpenChange(next); }}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-1rem)] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileSpreadsheet className="size-5 text-primary" /> Importar saldos de clientes</DialogTitle>
          <DialogDescription>Puedes importar cualquier Excel que incluya Código del cliente, Nombre, Saldo y Estado. La revisión de clientes y la plantilla descargable son opcionales.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <section className="rounded-xl border border-primary/20 bg-primary/[0.035] p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-bold text-foreground">Elegibilidad y control</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Solo se incluyen clientes sin deuda, sin {favorTerms().term} y sin préstamos activos. El servidor revisa nuevamente el saldo al importar.</p>
              </div>
              {batch && <Badge variant="outline" className="shrink-0">{batch.currency}</Badge>}
            </div>
            {canPrepare && !batch && <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => void reviewSelection()} disabled={reviewLoading || !customerIds.length} className="gap-2">
                {reviewLoading ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                {reviewLoading ? 'Revisando…' : `Revisar selección${customerIds.length ? ` (${customerIds.length})` : ''}`}
              </Button>
              {!customerIds.length && <span className="text-xs text-muted-foreground">Selecciona clientes en la tabla para revisar su elegibilidad.</span>}
            </div>}
            {batch && <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              <div className="flex items-center gap-2 rounded-lg bg-background/70 p-2.5"><CheckCircle2 className="size-4 shrink-0 text-emerald-500" /><span>{batch.customers.length} clientes elegibles</span></div>
              <div className="flex items-center gap-2 rounded-lg bg-background/70 p-2.5"><AlertCircle className="size-4 shrink-0 text-amber-500" /><span>{batch.excluded.length} excluidos por saldo o préstamo</span></div>
            </div>}
          </section>

          {batch?.excluded.length ? <details open className="rounded-xl border border-border/60 p-3 text-xs">
            <summary className="cursor-pointer font-bold">Ver clientes excluidos</summary>
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-muted-foreground">
              {batch.excluded.map((customer) => <li key={customer.id} className="break-words"><b className="text-foreground">{customer.code} · {customer.name}</b> — {exclusionReasonLabel(customer.reason)}</li>)}
            </ul>
          </details> : null}

          {batch?.customers.length ? <details className="rounded-xl border border-border/60 p-3 text-xs">
            <summary className="cursor-pointer font-bold">Ver clientes que se incluirán</summary>
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto text-muted-foreground">
              {batch.customers.map((customer) => <li key={customer.id} className="break-words"><b className="text-foreground">{customer.code}</b> · {customer.name}</li>)}
            </ul>
          </details> : null}

          {batch && <section className="rounded-xl border border-primary/20 bg-primary/[0.035] p-4">
            {batch.customers.length > 0 ? <>
              <p className="text-sm font-bold text-foreground">Revisa los resultados antes de generar el archivo</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">El Excel incluirá únicamente los {batch.customers.length} clientes elegibles. Los {batch.excluded.length} excluidos no aparecerán en la plantilla.</p>
              {canPrepare && <Button type="button" onClick={downloadTemplate} className="mt-3 gap-2">
                <Download className="size-4" /> Descargar Excel revisado
              </Button>}
            </> : <p className="text-sm font-semibold text-amber-700 dark:text-amber-300" role="status">Ningún cliente seleccionado es elegible; no se generó el Excel.</p>}
          </section>}

          {canImport && <section className="space-y-2 rounded-xl border border-border/60 p-4">
            <label className="block text-sm font-bold text-foreground" htmlFor="customer-balance-import-file">Archivo Excel</label>
            <Input id="customer-balance-import-file" type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" disabled={readLoading || importLoading || Boolean(result)} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void readFile(file); event.currentTarget.value = ''; }} />
            {readLoading && <div className="space-y-1.5"><p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Revisando las columnas del archivo… {readProgress}%</p><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${readProgress}%` }} /></div></div>}
            {fileName && !readLoading && <p className="text-xs text-muted-foreground">{fileName} · {rows.length} filas · columnas reconocidas</p>}
            {rows.length > 0 && <>
              <div className="flex flex-wrap gap-2 text-[11px]">
                <Badge variant="outline">{validAmountCount} con saldo</Badge>
                <Badge variant="outline">{emptyAmountCount} vacías</Badge>
                {invalidAmountCount > 0 && <Badge variant="destructive">{invalidAmountCount} inválidas</Badge>}
                {invalidStatusCount > 0 && <Badge variant="destructive">{invalidStatusCount} con estado inválido</Badge>}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">El código vincula al cliente registrado; el nombre ayuda a revisar la fila. Cada saldo positivo requiere un estado completo: Pendiente activo, Pendiente atrasado o Pendiente vencido. Las filas sin saldo se omiten y las no elegibles mostrarán el motivo del rechazo.</p>
              <div className="max-h-64 overflow-auto rounded-xl border border-border/60">
                <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[820px] text-left text-xs">
                  <thead className="sticky top-0 bg-muted/80 text-[10px] uppercase tracking-wide text-muted-foreground"><tr><th className="p-2.5">Fila</th><th className="p-2.5">Código del cliente</th><th className="p-2.5">Nombre</th><th className="p-2.5">Saldo ({batch?.currency ? getCurrencySymbol(batch.currency) : 'moneda base'})</th><th className="p-2.5">Estado del saldo</th><th className="p-2.5">Revisión local</th></tr></thead>
                  <tbody className="divide-y divide-border/50">
                    {rows.map((row, index) => {
                      const blank = row.amount === null || String(row.amount).trim() === '';
                      const invalid = !blank && (!Number.isFinite(Number(row.amount)) || Number(row.amount) <= 0);
                      const invalidStatus = !blank && !invalid && !normalizeBalanceStatus(row.status);
                      const missingIdentity = !blank && (!row.code.trim() || !row.name.trim());
                      return <tr key={`${row.row}-${row.code}`} className={missingIdentity || invalid || invalidStatus ? 'bg-destructive/[0.035]' : ''}>
                        <td className="p-2.5 tabular-nums text-muted-foreground">{row.row}</td>
                        <td className="p-1.5"><Input type="text" aria-label={`Código del cliente en fila ${row.row}`} value={row.code} onChange={(event) => setRows((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, code: event.target.value } : entry))} className="h-8 min-w-32 font-mono" disabled={importLoading || Boolean(result)} /></td>
                        <td className="p-1.5"><Input type="text" aria-label={`Nombre del cliente en fila ${row.row}`} value={row.name} onChange={(event) => setRows((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, name: event.target.value } : entry))} className="h-8 min-w-44" disabled={importLoading || Boolean(result)} /></td>
                        <td className="p-1.5"><Input type="number" min="0.01" step="0.01" inputMode="decimal" aria-label={`Saldo para ${row.code}`} value={row.amount ?? ''} onChange={(event) => setRows((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, amount: event.target.value } : entry))} className="h-8 min-w-28 text-right tabular-nums" disabled={importLoading || Boolean(result)}  currencyPrecision/></td>
                        <td className="p-1.5"><Input type="text" aria-label={`Estado del saldo para ${row.code}`} placeholder="Pendiente activo" value={row.status} onChange={(event) => setRows((current) => current.map((entry, rowIndex) => rowIndex === index ? { ...entry, status: event.target.value } : entry))} className={`h-8 min-w-40 ${invalidStatus ? 'border-destructive focus-visible:ring-destructive' : ''}`} disabled={importLoading || Boolean(result)} /></td>
                        <td className={`p-2.5 ${missingIdentity || invalid || invalidStatus ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>{blank ? 'Se omitirá' : !row.code.trim() ? 'Falta el código del cliente' : !row.name.trim() ? 'Falta el nombre del cliente' : invalid ? 'Ingresa un saldo positivo o deja vacío' : invalidStatus ? 'Escribe Pendiente activo, Pendiente atrasado o Pendiente vencido' : 'Se validará al importar'}</td>
                      </tr>;
                    })}
                  </tbody>
                </Table>
              </div>
            </>}
          </section>}

          {result && <section role="status" className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-4 text-xs">
            <p className="font-bold text-foreground">Resultado: {result.imported} importados · {result.omitted} vacíos · {result.rejected} rechazados</p>
            {result.errors.slice(0, 8).map((error, index) => <p key={`${error.row}-${error.code}-${index}`} className="text-destructive">Fila {error.row} · {error.code}: {error.message}</p>)}
            {result.errors.length > 8 && <p className="text-muted-foreground">Hay {result.errors.length - 8} rechazos adicionales.</p>}
            {result.rejected > 0 && <p className="leading-relaxed text-muted-foreground">Las filas rechazadas no generaron cargos. El mismo archivo no volverá a crear los cargos que ya se aceptaron.</p>}
          </section>}
        </div>
        <DialogFooter className="flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={reviewLoading || readLoading || importLoading}>Cerrar</Button>
          {canImport && <Button type="button" onClick={() => void importFile()} disabled={importLoading || readLoading || Boolean(result) || !rows.length || !validAmountCount || invalidAmountCount > 0 || invalidStatusCount > 0} className="gap-2">
            {importLoading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
            {importLoading ? 'Importando…' : 'Importar saldos'}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
