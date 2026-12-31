import { useState } from 'react';
import { ChevronDown, Download, FileSpreadsheet, Image as ImageIcon, Printer, ReceiptText } from 'lucide-react';
import { Button } from './button';
import { cn } from './utils';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from './dropdown-menu';
import { PDF_DOWNLOAD_OPTIONS, type PdfPaperFormat, type PdfExportScope } from '../../utils/pdfDownloadFormats';
import { beginPdfBrowserPreview } from '../../utils/pdfBrowserPreview';

export interface PdfDownloadExtraOptions {
  withImages?: boolean;
}

interface PdfDownloadButtonProps {
  onDownload: (format: PdfPaperFormat, scope?: PdfExportScope, filter?: string, options?: PdfDownloadExtraOptions) => void;
  onExcel?: (scope?: PdfExportScope, filter?: string) => void;
  className?: string;
  disabled?: boolean;
  size?: 'default' | 'sm' | 'lg';
  includeRoll?: boolean;
  /** Para reportes anchos que no tienen sentido en papel de rollo. */
  hideRoll?: boolean;
  includePageSizes?: boolean;
  hasImages?: boolean;
  imagesCount?: number;
  label?: string;
  action?: 'download' | 'print';
  scopeSelector?: {
    defaultScope?: PdfExportScope;
    pageCount?: number;
    totalCount?: number;
  };
  filterSelector?: {
    label?: string;
    defaultValue?: string;
    options: Array<{ value: string; label: string; description?: string }>;
  };
  ariaLabel?: string;
  asSubmenu?: boolean;
}

/** Menú único para previsualizar una transacción sin ofrecer reportes de la tabla. */
export function PdfDownloadButton({ onDownload, onExcel, className, disabled = false, size = 'sm', hasImages = false, imagesCount = 0, label = 'Descargar', action = 'download', scopeSelector, filterSelector, ariaLabel, asSubmenu = false, hideRoll = false }: PdfDownloadButtonProps) {
  const [scope, setScope] = useState<PdfExportScope>(scopeSelector?.defaultScope || 'page');
  const [filter, setFilter] = useState(filterSelector?.defaultValue || filterSelector?.options[0]?.value || '');
  const [includeAttachedImages, setIncludeAttachedImages] = useState(true);
  const rollOptions = hideRoll ? [] : PDF_DOWNLOAD_OPTIONS.filter((option) => option.group === 'roll');
  const pageSizeOptions = PDF_DOWNLOAD_OPTIONS.filter((option) => option.group === 'standard');

  const triggerDownload = (format: PdfPaperFormat) => {
    beginPdfBrowserPreview(`Documento PDF · ${format}`);
    onDownload(
      format,
      scopeSelector ? scope : undefined,
      filterSelector ? filter : undefined,
      hasImages || imagesCount > 0 ? { withImages: includeAttachedImages } : undefined,
    );
  };

  const menuItems = (
    <>
        {(hasImages || imagesCount > 0) && (
          <>
            <DropdownMenuLabel className="flex items-center gap-1.5 px-2 py-1.5 text-[9px] uppercase tracking-[0.16em] text-popover-foreground/75">
              <ImageIcon className="size-3.5 text-primary" /> Renders / Imágenes
            </DropdownMenuLabel>
            <DropdownMenuCheckboxItem
              checked={includeAttachedImages}
              onCheckedChange={setIncludeAttachedImages}
              className="py-2"
              onSelect={(event) => event.preventDefault()}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-bold">Incluir imágenes adjuntas</span>
                <span className="block text-[10px] text-popover-foreground/75">
                  {imagesCount > 0 ? `${imagesCount} imagen(es) en anexo visual` : 'Anexo de renders y fotos'}
                </span>
              </span>
            </DropdownMenuCheckboxItem>
            <DropdownMenuSeparator />
          </>
        )}
        {scopeSelector && <>
          <DropdownMenuLabel className="px-2 py-1.5 text-[9px] uppercase tracking-[0.16em] text-popover-foreground/75">Alcance del reporte</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={scope} onValueChange={(value) => setScope(value as PdfExportScope)}>
            <DropdownMenuRadioItem value="page" className="py-2" onSelect={(event) => event.preventDefault()}>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">Solo esta página</span>
                <span className="block text-[10px] text-popover-foreground/75">{scopeSelector.pageCount ?? 0} registro(s) visibles</span>
              </span>
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="all" className="py-2" onSelect={(event) => event.preventDefault()}>
              <span className="min-w-0 flex-1">
                <span className="block font-bold">Todos los registros</span>
                <span className="block text-[10px] text-popover-foreground/75">{scopeSelector.totalCount ?? 0} registro(s) filtrados</span>
              </span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
        </>}
        {filterSelector && <>
          <DropdownMenuLabel className="px-2 py-1.5 text-[9px] uppercase tracking-[0.16em] text-popover-foreground/75">{filterSelector.label || 'Filtro del reporte'}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={filter} onValueChange={setFilter}>
            {filterSelector.options.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value} className="py-2" onSelect={(event) => event.preventDefault()}>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{option.label}</span>
                  {option.description && <span className="block text-[10px] text-popover-foreground/75">{option.description}</span>}
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
        </>}
        {onExcel && <>
          <DropdownMenuItem onClick={() => onExcel(scopeSelector ? scope : undefined, filterSelector ? filter : undefined)} className="gap-2 rounded-xl py-2.5 [&_svg]:text-primary data-[highlighted]:[&_svg]:!text-primary-foreground">
            <FileSpreadsheet className="size-4" />
            <span className="min-w-0 flex-1"><span className="block font-bold">Exportar Excel</span><span className="block text-[10px] text-popover-foreground/75">Todos los registros filtrados</span></span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>}
        <DropdownMenuLabel className="px-2 py-1.5 text-[9px] uppercase tracking-[0.16em] text-popover-foreground/75">Tamaño de página</DropdownMenuLabel>
        {pageSizeOptions.length > 0 && <>
          {pageSizeOptions.map((option) => (
            <DropdownMenuItem key={option.value} onClick={() => triggerDownload(option.value)} className="gap-2.5 rounded-xl py-2 [&_svg]:text-primary data-[highlighted]:[&_svg]:!text-primary-foreground">
              <Download className="size-3.5" />
              <span className="min-w-0 flex-1 truncate font-medium">{option.name}</span>
              <span className="shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground">{option.dimensions}</span>
            </DropdownMenuItem>
          ))}
        </>}
        {rollOptions.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="flex items-center gap-1.5 px-2 py-1.5 text-[9px] uppercase tracking-[0.16em] text-popover-foreground/75">
              <ReceiptText className="size-3.5" /> Rollos / Voucher
            </DropdownMenuLabel>
            {rollOptions.map((option) => (
              <DropdownMenuItem key={option.value} onClick={() => triggerDownload(option.value)} className="gap-2.5 rounded-xl py-2 [&_svg]:text-primary data-[highlighted]:[&_svg]:!text-primary-foreground">
                <ReceiptText className="size-3.5" />
                <span className="min-w-0 flex-1 truncate font-medium">{option.name}</span>
                <span className="shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums text-muted-foreground">{option.dimensions}</span>
              </DropdownMenuItem>
            ))}
          </>
        )}
    </>
  );

  if (asSubmenu) {
    return (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={disabled} aria-label={ariaLabel || label} className={cn('gap-2 rounded-xl', className)}>
          {action === 'print' ? <Printer className="size-4 text-primary" /> : <Download className="size-4 text-primary" />}
          {Boolean(label) && <span>{label}</span>}
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent sideOffset={6} className="max-h-[min(80vh,34rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl p-1.5">
          {menuItems}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size={size} disabled={disabled} aria-label={ariaLabel || label || (action === 'print' ? 'Imprimir PDF' : 'Descargar PDF')} className={cn('group gap-1.5 rounded-xl', className)}>
          {action === 'print'
            ? <Printer className="size-4 shrink-0 text-primary transition-colors group-hover:text-foreground" />
            : <Download className="size-4 shrink-0 text-primary transition-colors group-hover:text-foreground" />}
          {Boolean(label) && <span>{label}</span>}
          <ChevronDown className="size-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-[min(80vh,34rem)] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl p-1.5">
        {menuItems}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
