/**
 * Vista previa dentro de la app para reportes PDF y Excel: nada se descarga
 * hasta que el usuario lo pide. Se monta sobre el DOM (sin React) para poder
 * llamarla desde cualquier utilidad de exportación, incluso tras cargas largas
 * en las que el navegador ya bloquearía una ventana emergente.
 */
import { closePendingPdfBrowserPreview, downloadPdfBlob } from './pdfBrowserPreview';

const EXCEL_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const MAX_PREVIEW_ROWS = 500;

let closeActivePreview: (() => void) | null = null;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration> = {}, text?: string) {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label: string, primary = false) {
  const node = element('button', {
    cursor: 'pointer',
    padding: '8px 16px',
    borderRadius: '6px',
    border: '1px solid var(--border)',
    background: primary ? 'var(--primary)' : 'transparent',
    color: primary ? 'var(--primary-foreground)' : 'inherit',
    fontWeight: '600',
    fontSize: '13px',
  }, label);
  node.type = 'button';
  return node;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function openPreview(fileName: string, onDownload: () => void, onClose?: () => void) {
  closeActivePreview?.();
  // Los menús de exportación abren una ventana "Preparando…" que aquí sobra.
  closePendingPdfBrowserPreview();

  const dialog = element('dialog', {
    width: 'min(1100px, 96vw)',
    height: '92vh',
    maxWidth: '96vw',
    maxHeight: '92vh',
    margin: 'auto',
    padding: '0',
    border: '1px solid var(--border)',
    borderRadius: '12px',
    background: 'var(--card)',
    color: 'var(--foreground)',
    overflow: 'hidden',
    pointerEvents: 'auto',
  });
  dialog.setAttribute('aria-label', `Vista previa de ${fileName}`);
  const layout = element('div', { display: 'flex', flexDirection: 'column', height: '100%' });
  const header = element('div', { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', padding: '12px 16px', borderBottom: '1px solid var(--border)' });
  const title = element('div', { flex: '1 1 200px', minWidth: '0' });
  title.append(
    element('div', { fontWeight: '700', fontSize: '14px' }, 'Vista previa'),
    element('div', { fontSize: '12px', opacity: '0.7', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, fileName),
  );
  const closeButton = button('Cerrar');
  const downloadButton = button('Descargar', true);
  header.append(title, closeButton, downloadButton);
  const body = element('div', { flex: '1', minHeight: '0', overflow: 'auto' });
  layout.append(header, body);
  dialog.append(layout);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    if (closeActivePreview === close) closeActivePreview = null;
    window.removeEventListener('popstate', close);
    if (dialog.open) dialog.close();
    dialog.remove();
    onClose?.();
  };
  closeButton.addEventListener('click', close);
  downloadButton.addEventListener('click', onDownload);
  dialog.addEventListener('close', close);
  window.addEventListener('popstate', close);
  closeActivePreview = close;

  document.body.appendChild(dialog);
  dialog.showModal();
  return { header, body, downloadButton };
}

export function previewPdfFile(blob: Blob, fileName: string) {
  const name = /\.pdf$/i.test(fileName) ? fileName : `${fileName}.pdf`;
  const url = URL.createObjectURL(blob);
  const { header, body, downloadButton } = openPreview(name, () => downloadPdfBlob(blob, name), () => URL.revokeObjectURL(url));
  // Respaldo para navegadores móviles que no muestran PDF dentro de un marco.
  const openButton = button('Abrir en pestaña');
  openButton.addEventListener('click', () => window.open(url, '_blank'));
  header.insertBefore(openButton, downloadButton);
  const frame = element('iframe', { display: 'block', width: '100%', height: '100%', border: '0' });
  frame.title = name;
  frame.src = url;
  body.appendChild(frame);
}

export async function previewExcelFile(blob: Blob, fileName: string) {
  const { body } = openPreview(fileName, () => downloadBlob(blob, fileName));
  const status = element('p', { padding: '24px', textAlign: 'center' }, 'Preparando la vista previa…');
  body.appendChild(status);
  try {
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array', cellNF: true });
    const tabs = element('div', { display: 'flex', flexWrap: 'wrap', gap: '6px', padding: '8px 12px' });
    const content = element('div', { padding: '0 12px 12px' });
    const showSheet = (sheetName: string) => {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], { header: 1, raw: false, defval: '' });
      const columns = rows.reduce((max, row) => Math.max(max, row.length), 0);
      const table = element('table', { borderCollapse: 'collapse', fontSize: '12px', minWidth: '100%' });
      // Es una hoja de cálculo: sin la conversión global de tablas a tarjetas.
      table.dataset.responsiveCards = 'false';
      table.dataset.stickyTable = 'false';
      const tbody = element('tbody');
      rows.slice(0, MAX_PREVIEW_ROWS).forEach((row) => {
        const tr = element('tr');
        for (let column = 0; column < columns; column += 1) {
          tr.appendChild(element('td', { border: '1px solid var(--border)', padding: '4px 8px', whiteSpace: 'pre', verticalAlign: 'top' }, String(row[column] ?? '')));
        }
        tbody.appendChild(tr);
      });
      table.appendChild(tbody);
      content.replaceChildren(table);
      if (!rows.length) content.replaceChildren(element('p', { padding: '12px' }, 'Esta hoja no tiene datos.'));
      if (rows.length > MAX_PREVIEW_ROWS) {
        content.appendChild(element('p', { padding: '12px 0', opacity: '0.7' }, `Se muestran las primeras ${MAX_PREVIEW_ROWS} filas de ${rows.length}. El archivo descargado las incluye todas.`));
      }
      Array.from(tabs.children).forEach((tab) => { (tab as HTMLElement).style.fontWeight = tab.textContent === sheetName ? '700' : '400'; });
    };
    workbook.SheetNames.forEach((sheetName) => {
      const tab = button(sheetName);
      tab.addEventListener('click', () => showSheet(sheetName));
      tabs.appendChild(tab);
    });
    body.replaceChildren(...(workbook.SheetNames.length > 1 ? [tabs] : []), content);
    showSheet(workbook.SheetNames[0]);
  } catch (error) {
    console.error('No se pudo previsualizar el Excel:', error);
    status.textContent = 'No se pudo mostrar la vista previa. Puedes descargar el archivo.';
  }
}

/** Reemplazo de `XLSX.writeFile` para reportes: primero vista previa. */
export async function previewWorkbook(workbook: import('xlsx').WorkBook, fileName: string) {
  const XLSX = await import('xlsx');
  const data = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
  await previewExcelFile(new Blob([data], { type: EXCEL_MIME }), fileName);
}
