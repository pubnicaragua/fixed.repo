import { useEffect, useRef, useState } from 'react';
import { Printer, Settings2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../../ui/dialog';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import { NativeSelect } from '../../organizacion/OrgBits';
import { toast } from '@/app/services/toast';
import { api } from '../../../services/api';
import { useEnabledTenantFeatures } from '../../../hooks/useEnabledTenantFeatures';
import logoUrl from './dinico-logo.png';
import { CheckDragEditor } from '../../compras/dinico/CheckDragEditor';
import {
  DEFAULT_FORM_SETTINGS, DINICO_INVOICE_ADJUST, DINICO_RECEIPT_OFFSET_Y_MM, INVOICE_PARTS, buildInvoicePages, buildNotePages, buildPrintDocument, buildReceiptPages, buildTestSheet, methodGroup, RECEIPT_PART_FOLLOWS,
  type FormSettings, type InvoiceFormData, type InvoicePart, type NoteFormData, type ReceiptFormData,
} from './officialForms';

import { loadRemoteSetting, saveRemoteSetting } from './formSettingsStore';
import { CONCEPT_TEMPLATE_KEY, FavoriteSettingsBar, FormSettingsHistory, loadRemoteFavorite, readFavorite, recordConfigSnapshot } from './formSettingsHistory';

/** Los números de factura de un concepto: lo que sigue a «FACTURA» o «FACTURAS» (25963 o 25963, 25970). */
const invoiceList = (text: string) => /FACTURAS?\s+([\dA-Z][\dA-Z-]*(?:,\s*[\dA-Z][\dA-Z-]*)*)/i.exec(String(text || ''))?.[1] || '';
const LAST_RECEIPT_KEY = 'nh-dinico-last-receipt';
/** Siguiente número del talonario: conserva los ceros a la izquierda (0031930 → 0031931). */
function nextReceiptNumber(last: string) {
  const text = String(last || '').trim();
  const match = /^(.*?)(\d+)$/.exec(text);
  if (!match) return '';
  return `${match[1]}${String(Number(match[2]) + 1).padStart(match[2].length, '0')}`;
}

/** Cambia el número de factura del concepto por {factura} para poder reutilizarlo en otros recibos. */
function toConceptTemplate(typed: string, baseConcept: string) {
  const list = invoiceList(baseConcept);
  if (list && typed.includes(list)) return typed.split(list).join('{factura}');
  const typedList = invoiceList(typed);
  return typedList ? typed.replace(typedList, '{factura}') : typed;
}
/** Aplica la plantilla guardada al recibo: pone el número de factura de este recibo donde dice {factura}. */
function applyConceptTemplate(template: string, baseConcept: string) {
  const list = invoiceList(baseConcept);
  // Una plantilla con CANCELA, ABONA o ANTICIPA no puede reemplazar lo que de verdad hizo este recibo.
  if (!template || !template.includes('{factura}') || !list || /CANCEL|ABON|ANTICIP/i.test(template)) return baseConcept;
  return template.split('{factura}').join(list);
}

export const DINICO_FORMS_FEATURE = 'SALES_DINICO_CASH_FORMS';

type Props = { className?: string; onPrinted?: () => void; /** Abre el formulario de impresión apenas aparece (recibo recién registrado). */ autoOpen?: boolean; /** Sin los botones en línea: solo el formulario, abierto por autoOpen. */ hideTrigger?: boolean; /** Se llama al cerrar el formulario, con o sin impresión. */ onDialogClosed?: () => void; /** Número definitivo que se asigna justo al imprimir (factura sin número todavía). */ resolveNumber?: () => Promise<string> } & ({ kind: 'invoice'; data: InvoiceFormData } | { kind: 'receipt'; data: ReceiptFormData } | { kind: 'note'; data: NoteFormData });

const storageKey = (kind: string) => `nh-dinico-form4:${kind}`;
/** Guarda en el navegador y en el servidor de la empresa. */
function persistSettings(kind: string, settings: unknown) {
  try { localStorage.setItem(storageKey(kind), JSON.stringify(settings)); } catch { /* sin almacenamiento */ }
  saveRemoteSetting(`settings:${kind}`, settings);
  recordConfigSnapshot(kind, settings);
}
function defaultSettings(kind: string): FormSettings {
  if (kind === 'invoice') return { ...DEFAULT_FORM_SETTINGS, adjust: DINICO_INVOICE_ADJUST };
  if (kind === 'receipt') return { ...DEFAULT_FORM_SETTINGS, offsetYMm: DINICO_RECEIPT_OFFSET_Y_MM };
  return DEFAULT_FORM_SETTINGS;
}
function readSettings(kind: string): FormSettings {
  const base = defaultSettings(kind);
  try {
    const saved = localStorage.getItem(storageKey(kind));
    if (saved) return { ...base, ...JSON.parse(saved) };
    // De la versión anterior se conserva papel y giro, pero no los corrimientos sueltos de cada parte.
    const { adjust: _adjust, ...previous } = JSON.parse(localStorage.getItem(`nh-dinico-form3:${kind}`) || '{}');
    if (!previous.offsetYMm) delete previous.offsetYMm;
    return { ...base, ...previous };
  } catch { return base; }
}

/** El logo viaja dentro del documento para que la impresión no dependa de la red. */
export async function asDataUrl(url: string) {
  const blob = await (await fetch(url)).blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo preparar el logo.'));
    reader.readAsDataURL(blob);
  });
}

export function printHtml(html: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.onload = () => {
    const target = frame.contentWindow;
    if (!target) return;
    target.addEventListener('afterprint', () => frame.remove());
    target.focus();
    target.print();
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}

/** Vista previa de la hoja tal como saldrá: mismo HTML que se manda a la impresora, ya con el giro elegido. Opcionalmente se coloca debajo la foto o el escaneo del formulario en blanco para comparar. */
export function PrintPreview({ html, settings }: { html: string; settings: FormSettings }) {
  const [background, setBackground] = useState('');
  const [opacity, setOpacity] = useState(0.55);
  const turn = settings.rotation ?? (settings.rotate180 ? 180 : 0);
  const quarter = turn === 90 || turn === 270;
  const fullH = settings.pageHeightMm && settings.pageHeightMm > settings.heightMm ? settings.pageHeightMm : settings.heightMm;
  const pageW = (quarter ? fullH : settings.widthMm) * 3.7795;
  const pageH = (quarter ? settings.widthMm : fullH) * 3.7795;
  const scale = Math.min(1, 440 / pageW);
  const shown = background ? html.replace('background: #fff;', 'background: transparent;') : html;
  const pick = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setBackground(String(reader.result || ''));
    reader.readAsDataURL(file);
  };
  return (
    <div className="rounded-xl border bg-muted/40 p-2">
      <p className="mb-2 text-xs text-muted-foreground">Así saldrá la hoja ({Math.round(pageW / 3.7795)} × {Math.round(pageH / 3.7795)} mm). El texto que se vea derecho aquí sale derecho en el papel, si la impresora toma la hoja con ese mismo sentido.</p>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <label className="cursor-pointer rounded-lg border bg-background px-2 py-1 font-semibold">Comparar con el formulario en blanco
          <input type="file" accept="image/*" className="sr-only" onChange={(event) => pick(event.target.files?.[0])} />
        </label>
        {background && <>
          <label className="flex items-center gap-1">Transparencia<input type="range" min="0.15" max="0.9" step="0.05" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} /></label>
          <button type="button" className="rounded-lg border px-2 py-1" onClick={() => setBackground('')}>Quitar</button>
        </>}
      </div>
      <div style={{ width: pageW * scale, height: pageH * scale }} className="relative mx-auto overflow-hidden bg-white shadow">
        {background && <img src={background} alt="Formulario en blanco" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'fill', opacity }} />}
        <iframe title="Vista previa de impresión" srcDoc={shown} sandbox="" style={{ position: 'absolute', left: 0, top: 0, width: pageW, height: pageH, border: 0, transform: `scale(${scale})`, transformOrigin: 'top left', pointerEvents: 'none', background: 'transparent' }} />
      </div>
      {background && <p className="mt-2 text-xs text-muted-foreground">Foto o escaneo del formulario, de frente y recortado al borde de la hoja, se ajusta al tamaño de la página. Si lo que ve cae dentro de los recuadros aquí, saldrá bien en el papel.</p>}
    </div>
  );
}

export function DinicoFormButton(props: Props) {
  const enabled = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<FormSettings>(() => readSettings(props.kind));
  // Al abrir, lo guardado en el servidor manda; si el servidor aún no tiene nada, se sube lo que ya había en este equipo.
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void loadRemoteSetting<Partial<FormSettings>>(`settings:${props.kind}`).then((remote) => {
      if (!live) return;
      if (remote && Object.keys(remote).length) {
        const merged = { ...defaultSettings(props.kind), ...remote } as FormSettings;
        try { localStorage.setItem(storageKey(props.kind), JSON.stringify(merged)); } catch { /* sin almacenamiento */ }
        setSettings(merged);
      } else {
        try { const local = localStorage.getItem(storageKey(props.kind)); if (local) saveRemoteSetting(`settings:${props.kind}`, JSON.parse(local)); } catch { /* sin almacenamiento */ }
      }
    });
    return () => { live = false; };
  }, [enabled, props.kind]);
  const [preview, setPreview] = useState('');
  const [drags, setDrags] = useState(0);
  // Datos del recibo corregidos a mano antes de imprimir; no cambian el pago registrado.
  const [edits, setEdits] = useState<Partial<ReceiptFormData>>({});
  const [receiptNumberEdit, setReceiptNumberEdit] = useState<{ source: string; value: string } | null>(null);
  // El último concepto que se escribe queda como plantilla: «CANCELA FACTURA {factura}» sirve para los próximos recibos.
  const [conceptTemplate, setConceptTemplate] = useState<string>(() => {
    try { return localStorage.getItem(CONCEPT_TEMPLATE_KEY) || ''; } catch { return ''; }
  });
  useEffect(() => {
    if (props.kind !== 'receipt') return;
    let live = true;
    void loadRemoteSetting<{ template?: string }>('concept-template').then((remote) => {
      if (live && remote?.template) { setConceptTemplate(remote.template); try { localStorage.setItem(CONCEPT_TEMPLATE_KEY, remote.template); } catch { /* sin almacenamiento */ } }
    });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.kind]);
  // Los datos corregidos a mano son de ese recibo: al cambiar de pago se vuelve a lo que registró el sistema (método, moneda, monto).
  // El banco y su número salen solos de la cuenta con que se pagó, aunque el pago no traiga su nombre.
  const [resolvedBank, setResolvedBank] = useState('');
  const bankIds = props.kind === 'receipt' ? (props.data.bankAccountIds || []).join(',') : '';
  const missingBank = props.kind === 'receipt' && !props.data.bankName;
  useEffect(() => {
    if (!missingBank || !bankIds) { setResolvedBank(''); return; }
    let live = true;
    api.get<any[]>('/bank-accounts/payment-options').then((accounts) => {
      if (!live) return;
      const names = bankIds.split(',').map((id) => (accounts || []).find((account) => account.id === id)).filter(Boolean)
        .map((account: any) => String(account.bankName || account.name || ''));
      setResolvedBank([...new Set(names)].join(' / '));
    }).catch(() => undefined);
    return () => { live = false; };
  }, [missingBank, bankIds]);
  // Solo se propone el siguiente número del talonario si el recibo aún no tiene número asignado.
  const [lastReceipt, setLastReceipt] = useState<string>(() => {
    try { return localStorage.getItem(LAST_RECEIPT_KEY) || ''; } catch { return ''; }
  });
  useEffect(() => {
    if (props.kind !== 'receipt') return;
    let live = true;
    void loadRemoteSetting<{ last?: string }>('receipt-last').then((remote) => {
      if (live && remote?.last) { setLastReceipt(remote.last); try { localStorage.setItem(LAST_RECEIPT_KEY, remote.last); } catch { /* sin almacenamiento */ } }
    });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.kind]);
  const assignedReceiptNumber = props.kind === 'receipt' ? props.data.number : '';
  const proposedReceiptNumber = assignedReceiptNumber || nextReceiptNumber(lastReceipt);
  const receiptBase = (props.kind === 'receipt'
    ? { ...props.data, number: proposedReceiptNumber, bankName: props.data.bankName || resolvedBank, concept: applyConceptTemplate(conceptTemplate, props.data.concept) }
    : null) as ReceiptFormData;
  const currentReceipt = {
    ...receiptBase,
    ...edits,
    number: assignedReceiptNumber
      ? (open && receiptNumberEdit?.source === assignedReceiptNumber ? receiptNumberEdit.value : assignedReceiptNumber)
      : edits.number ?? proposedReceiptNumber,
  };
  const editsKey = `nh-dinico-receipt-edits:${props.data.number}`;
  useEffect(() => {
    if (props.kind !== 'receipt') return;
    let local: Partial<ReceiptFormData> = {};
    try { local = JSON.parse(localStorage.getItem(editsKey) || '{}'); } catch { local = {}; }
    setEdits(local);
    // Lo corregido en un recibo también se recupera del servidor si este equipo no lo tiene.
    if (!Object.keys(local).length && enabled) {
      let live = true;
      void loadRemoteSetting<Partial<ReceiptFormData>>(`edits:${props.data.number}`.slice(0, 80)).then((remote) => { if (live && remote && Object.keys(remote).length) setEdits(remote); });
      return () => { live = false; };
    }
  }, [editsKey, props.kind, enabled]);
  // Lo corregido a mano en un recibo (método, banco, referencia, concepto) queda guardado para ese recibo.
  const saveEdits = (next: Partial<ReceiptFormData>) => {
    setEdits(next);
    try { if (Object.keys(next).length) localStorage.setItem(editsKey, JSON.stringify(next)); else localStorage.removeItem(editsKey); } catch { /* sin almacenamiento */ }
    saveRemoteSetting(`edits:${props.data.number}`.slice(0, 80), next);
  };
  const saveConceptTemplate = (typed: string) => {
    if (props.kind !== 'receipt') return;
    const template = toConceptTemplate(typed, props.data.concept);
    setConceptTemplate(template);
    try { localStorage.setItem(CONCEPT_TEMPLATE_KEY, template); } catch { /* sin almacenamiento */ }
    saveRemoteSetting('concept-template', { template });
    recordConfigSnapshot(props.kind, settings);
  };
  // Con la vista previa abierta, cada ajuste se ve al momento.
  useEffect(() => {
    if (preview) void showPreview();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings, edits, currentReceipt.number]);
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!enabled || !props.autoOpen || autoOpened.current) return;
    autoOpened.current = true;
    // openDialog se declara más abajo; el efecto corre después del render, cuando ya existe.
    openDialog();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, props.autoOpen]);
  if (!enabled) return null;
  const title = props.kind === 'invoice' ? 'Factura oficial de caja' : props.kind === 'receipt' ? 'Recibo oficial de caja' : props.data.kind === 'credit' ? 'Nota de crédito oficial' : 'Nota de débito oficial';
  // Al abrir un recibo se aplica la configuración favorita de su forma de pago, si la hay.
  const receiptGroup = props.kind === 'receipt' ? methodGroup(String((props.data.methods?.length ? props.data.methods : [props.data.method])[0] || '')) : '';
  const openDialog = () => {
    setReceiptNumberEdit(null);
    const favorite = receiptGroup ? readFavorite('receipt', receiptGroup) : null;
    setSettings(favorite ? { ...defaultSettings(props.kind), ...favorite } as FormSettings : readSettings(props.kind));
    setDrags((n) => n + 1);
    setOpen(true);
    if (receiptGroup && !favorite) {
      void loadRemoteFavorite('receipt', receiptGroup).then((remote) => {
        if (remote) { setSettings({ ...defaultSettings(props.kind), ...remote } as FormSettings); setDrags((n) => n + 1); }
      });
    }
  };
  // Todo cambio queda guardado al momento: lo que se ve en pantalla es lo que sale al imprimir.
  const set = (change: Partial<FormSettings>) => setSettings((current) => {
    const next = { ...current, ...change };
    persistSettings(props.kind, next);
    return next;
  });
  const number = (key: 'widthMm' | 'heightMm' | 'offsetXMm' | 'offsetYMm', text: string) => (
    <label className="block text-xs font-semibold">{text}
      <Input type="number" step="0.5" value={settings[key]} onChange={(event) => set({ [key]: Number(event.target.value) } as Partial<FormSettings>)} className="mt-1 h-9" />
    </label>
  );

  const buildHtml = async (settingsToPrint: FormSettings = settings, assignedNumber = '') => {
    const settings = settingsToPrint;
    const full = settings.mode === 'FULL';
    const logo = full ? await asDataUrl(logoUrl) : '';
    const pages = props.kind === 'invoice' ? buildInvoicePages(assignedNumber ? { ...props.data, number: assignedNumber } : props.data, full, settings, logo) : props.kind === 'receipt' ? buildReceiptPages(currentReceipt, full, settings, logo) : buildNotePages(props.data, full, settings, logo);
    return buildPrintDocument(pages, settings, `${title} ${assignedNumber || (props.kind === 'receipt' ? currentReceipt.number : props.data.number)}`);
  };
  const printTest = () => printHtml(buildPrintDocument([buildTestSheet(settings.widthMm, settings.heightMm)], settings, 'Hoja de prueba', { width: settings.widthMm, height: settings.heightMm }));
  const showPreview = async () => {
    try { setPreview(await buildHtml()); } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo preparar la vista previa.'); }
  };

  const movePart = (part: InvoicePart, axis: 'x' | 'y', centimeters: string) => {
    const next = { ...settings, adjust: { ...settings.adjust, [part]: { ...settings.adjust?.[part], [axis]: Math.round((Number(centimeters) || 0) * 100) / 10 } } };
    setSettings(next);
    persistSettings(props.kind, next);
  };

  const dragPart = (part: string, dx: number, dy: number) => { setDrags((n) => n + 1); setSettings((current) => {
    const field = props.kind === 'receipt' ? 'receiptAdjust' as const : props.kind === 'note' ? 'noteAdjust' as const : 'adjust' as const;
    const moved = (current[field] || {}) as Record<string, { x?: number; y?: number }>;
    // Un dato sin ajuste propio parte del que hereda de su fila, para que no salte al moverlo.
    const before = moved[part] ?? (props.kind === 'receipt' ? moved[RECEIPT_PART_FOLLOWS[part]] : undefined);
    const round = (mm: number) => Math.round(mm * 10) / 10;
    const next: FormSettings = { ...current, [field]: { ...moved, [part]: { x: round((before?.x || 0) + dx), y: round((before?.y || 0) + dy) } } };
    persistSettings(props.kind, next);
    return next;
  }); };
  // El editor muestra la hoja tal como se imprime (tamaño, hoja de 11 pulgadas, formulario y corrimiento general), solo sin el giro.
  const sheetHeight = settings.pageHeightMm && settings.pageHeightMm > settings.heightMm ? settings.pageHeightMm : settings.heightMm;
  // El editor dibuja también el diseño original (marcos y rótulos) para acomodar cada dato sin adivinar; al imprimir en papel prellenado solo salen los datos.
  const editorPages = !open || settings.mode !== 'DATA_ONLY' ? []
    : props.kind === 'invoice' ? buildInvoicePages(props.data, false, { ...settings, guide: true }, logoUrl).slice(0, 1)
    : props.kind === 'receipt' ? buildReceiptPages(currentReceipt, false, { ...settings, guide: true }, logoUrl)
    : props.kind === 'note' ? buildNotePages(props.data, false, { ...settings, guide: true }, logoUrl).slice(0, 1)
    : [];
  const editorHtml = editorPages.length ? buildPrintDocument(editorPages, { ...settings, rotation: 0, rotate180: false }, title) : '';

  const print = async (remember = true) => {
    if (!(settings.widthMm >= 100 && settings.widthMm <= 300 && settings.heightMm >= 80 && settings.heightMm <= 300)) { toast.error('Revisa el tamaño del papel en milímetros.'); return; }
    try {
      if (remember) persistSettings(props.kind, settings);
      const current = remember ? settings : readSettings(props.kind);
      if (!remember) setSettings(current);
      const assigned = props.resolveNumber ? await props.resolveNumber() : '';
      printHtml(await buildHtml(current, assigned));
      if (props.kind === 'receipt') {
        // Un recibo numerado por el ERP recupera siempre su número registrado al volver a abrirlo.
        const used = String(currentReceipt.number || '').trim();
        if (used) {
          if (!assignedReceiptNumber) saveEdits({ ...edits, number: used });
          setLastReceipt(used);
          try { localStorage.setItem(LAST_RECEIPT_KEY, used); } catch { /* sin almacenamiento */ }
          saveRemoteSetting('receipt-last', { last: used });
        }
      }
      props.onPrinted?.();
      setOpen(false);
      props.onDialogClosed?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'No se pudo preparar la impresión.');
    }
  };

  return (
    <>
      {!props.hideTrigger && <span className="inline-flex items-center gap-1">
        <Button type="button" variant="outline" size="sm" className={props.className} onClick={() => void print(false)} data-no-action-lock>
          <Printer className="mr-1 size-3.5" aria-hidden="true" /> Imprimir {title.toLowerCase()}
        </Button>
        <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => { openDialog(); }} aria-label={`Ajustar impresión: ${title}`} title="Ajustar impresión" data-no-action-lock>
          <Settings2 className="size-4" aria-hidden="true" />
        </Button>
      </span>}
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) props.onDialogClosed?.(); }}>
        <DialogContent className={`max-h-[90vh] w-[calc(100vw-2rem)] overflow-y-auto ${props.kind === 'note' ? 'max-w-lg' : '!max-w-3xl'}`} data-no-action-lock>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>Formulario continuo de DINICO. En la ventana de impresión usa márgenes «Ninguno» y escala 100 %.</DialogDescription>
          </DialogHeader>
          <label className="block text-xs font-semibold">Qué se imprime
            <NativeSelect value={settings.mode} onChange={(event) => set({ mode: event.target.value as FormSettings['mode'] })} className="mt-1 h-9">
              <option value="DATA_ONLY">Solo los datos, sobre el formulario ya impreso</option>
              <option value="FULL">Formato completo, en papel en blanco</option>
            </NativeSelect>
          </label>
          {props.kind === 'receipt' && (() => {
            const current = currentReceipt;
            const chosen = new Set((current.methods?.length ? current.methods : [current.method]).map(methodGroup));
            const toggle = (group: string, code: string) => {
              const next = new Set(chosen);
              if (next.has(group)) next.delete(group); else next.add(group);
              const methods = [...next].map((key) => (key === 'CARD' ? 'CARD' : key === 'CHECK' ? 'CHECK' : key === 'TRANSFER' ? 'TRANSFER' : 'CASH'));
              saveEdits({ ...edits, methods, method: methods[0] || code });
            };
            return (
              <div className="space-y-2 rounded-xl border border-border/60 p-3" data-testid="receipt-edits">
                <p className="text-xs font-bold">Datos del recibo (solo para esta impresión)</p>
                <div className="grid grid-cols-2 gap-2">
                  <label className="col-span-2 block text-xs font-semibold">{assignedReceiptNumber ? 'N.º de recibo asignado (editable para esta impresión)' : 'N.º de recibo (siguiente del talonario; puedes cambiarlo)'}<Input value={current.number} onChange={(event) => {
                    const value = event.target.value;
                    if (assignedReceiptNumber) setReceiptNumberEdit({ source: assignedReceiptNumber, value });
                    else saveEdits({ ...edits, number: value });
                  }} className="mt-1 h-9" data-testid="receipt-number" /></label>
                  <label className="col-span-2 block text-xs font-semibold">Recibí de<Input value={current.customer} onChange={(event) => saveEdits({ ...edits, customer: event.target.value })} className="mt-1 h-9" /></label>
                  <label className="col-span-2 block text-xs font-semibold">En concepto de<Input value={current.concept} onChange={(event) => { saveEdits({ ...edits, concept: event.target.value }); saveConceptTemplate(event.target.value); }} className="mt-1 h-9" /></label>
                  <label className="block text-xs font-semibold">Monto<Input type="number" step="0.01" value={current.amount} onChange={(event) => saveEdits({ ...edits, amount: Number(event.target.value) })} className="mt-1 h-9"  currencyPrecision/></label>
                  <label className="block text-xs font-semibold">Moneda
                    <NativeSelect value={String(current.currency).toUpperCase() === 'USD' ? 'USD' : 'NIO'} onChange={(event) => saveEdits({ ...edits, currency: event.target.value })} className="mt-1 h-9"><option value="NIO">Córdobas (C$)</option><option value="USD">Dólares (U$)</option></NativeSelect>
                  </label>
                  <label className="block text-xs font-semibold">Banco<Input value={current.bankName} onChange={(event) => saveEdits({ ...edits, bankName: event.target.value })} className="mt-1 h-9" /></label>
                  <label className="block text-xs font-semibold">Número / referencia<Input value={current.reference} onChange={(event) => saveEdits({ ...edits, reference: event.target.value })} className="mt-1 h-9" /></label>
                  <label className="block text-xs font-semibold">N.º de cheque<Input value={current.checkNumber || ''} onChange={(event) => saveEdits({ ...edits, checkNumber: event.target.value })} className="mt-1 h-9" /></label>
                </div>
                <div className="flex flex-wrap gap-3 text-xs">
                  {([['CASH', 'Efectivo'], ['TRANSFER', 'Transferencia'], ['CHECK', 'CK'], ['CARD', 'Tarjeta']] as const).map(([group, text]) => (
                    <label key={group} className="flex items-center gap-1.5 font-semibold"><input type="checkbox" checked={chosen.has(group)} onChange={() => toggle(group, group)} />{text}</label>
                  ))}
                </div>
                {Object.keys(edits).length > 0 && <Button type="button" variant="outline" size="sm" onClick={() => saveEdits({})}>Volver a los datos del pago</Button>}
              </div>
            );
          })()}
          <div className="grid grid-cols-2 gap-3">
            {number('widthMm', 'Ancho del papel (mm)')}
            {number('heightMm', 'Alto del papel (mm)')}
            {number('offsetXMm', 'Mover a la derecha (mm)')}
            {number('offsetYMm', 'Mover hacia abajo (mm)')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs font-semibold">Hoja que espera la impresora
              <NativeSelect value={settings.freePaper ? 'FREE' : settings.pageHeightMm ? 'SHEET' : 'FORM'} onChange={(event) => set({ freePaper: event.target.value === 'FREE', pageHeightMm: event.target.value === 'SHEET' ? 279 : undefined })} className="mt-1 h-9">
                <option value="FORM">Solo el formulario</option><option value="SHEET">Hoja continua de 11 pulgadas</option><option value="FREE">La elijo en la ventana de impresión</option>
              </NativeSelect>
            </label>
            <label className="block text-xs font-semibold">Formulario en la hoja
              <NativeSelect value={String(settings.slot ?? 0)} onChange={(event) => set({ slot: Number(event.target.value) as 0 | 1 })} className="mt-1 h-9" disabled={!settings.pageHeightMm}>
                <option value="0">El de arriba</option><option value="1">El de abajo</option>
              </NativeSelect>
            </label>
          </div>
          <label className="block text-xs font-semibold">Giro al imprimir
            <NativeSelect value={String(settings.rotation ?? (settings.rotate180 ? 180 : 0))} onChange={(event) => set({ rotation: Number(event.target.value) as 0 | 90 | 180 | 270, rotate180: Number(event.target.value) === 180 })} className="mt-1 h-9">
              <option value="0">Sin giro</option><option value="90">Girar 90°</option><option value="180">Girar 180° (si sale al revés)</option><option value="270">Girar 270°</option>
            </NativeSelect>
          </label>
          {editorHtml && (
            <div className="space-y-2">
              <p className="text-sm font-semibold">Arrastre con el mouse cada dato hasta su lugar. Se guarda solo.</p>
              <CheckDragEditor html={editorHtml} onMove={dragPart} widthMm={settings.widthMm} heightMm={sheetHeight} scaleX={settings.widthMm / 241} scaleY={settings.heightMm / 140} title={`${title}: arrastre cada dato`} />
              <Button type="button" variant="outline" size="sm" onClick={() => { const next = props.kind === 'invoice' ? { ...settings, adjust: DINICO_INVOICE_ADJUST } : props.kind === 'note' ? { ...settings, noteAdjust: undefined } : { ...settings, receiptAdjust: undefined }; setSettings(next); setDrags((n) => n + 1); persistSettings(props.kind, next); }}>Volver a las posiciones originales</Button>
            </div>
          )}
          {props.kind === 'invoice' && (
            <fieldset className="rounded-xl border p-3">
              <legend className="px-1 text-xs font-bold">Mover cada parte (en centímetros)</legend>
              <p className="mb-2 text-xs text-muted-foreground">Abajo y derecha son positivos; para subir o ir a la izquierda escriba un número negativo. 0,5 = medio centímetro.</p>
              <div className="grid grid-cols-[1fr_5.5rem_5.5rem] items-center gap-x-2 gap-y-1 text-xs">
                <span /><span className="font-semibold">Bajar</span><span className="font-semibold">Derecha</span>
                {INVOICE_PARTS.map((part) => [
                  <span key={part.key}>{part.label}</span>,
                  ...(['y', 'x'] as const).map((axis) => <Input key={`${part.key}-${axis}-${drags}`} type="number" step="0.1" aria-label={`${part.label}: ${axis === 'y' ? 'bajar' : 'derecha'} (cm)`} className="h-8" defaultValue={(settings.adjust?.[part.key]?.[axis] || 0) / 10} onChange={(event) => movePart(part.key, axis, event.target.value)} />),
                ])}
              </div>
            </fieldset>
          )}
          {settings.mode === 'FULL' && props.kind === 'invoice' && (
            <>
              <label className="block text-xs font-semibold">Cuentas bancarias del pie
                <Textarea rows={3} value={settings.bankAccounts} onChange={(event) => set({ bankAccounts: event.target.value })} placeholder="Escríbelas tal como están en su formulario y verifica cada número." className="mt-1" />
              </label>
              <label className="block text-xs font-semibold">Texto del pagaré (revísalo contra su formulario)
                <Textarea rows={4} value={settings.promissoryNote} onChange={(event) => set({ promissoryNote: event.target.value })} className="mt-1" />
              </label>
            </>
          )}
          {props.kind === 'receipt' && (
            <FavoriteSettingsBar
              kind="receipt"
              currentGroup={receiptGroup}
              currentSettings={settings}
              onApply={(favorite) => { setSettings({ ...defaultSettings(props.kind), ...favorite } as FormSettings); setDrags((n) => n + 1); }}
            />
          )}
          <FormSettingsHistory
            kind={props.kind}
            currentSettings={settings}
            onRestore={(restored, template) => {
              const next = { ...defaultSettings(props.kind), ...restored } as FormSettings;
              setSettings(next);
              persistSettings(props.kind, next);
              setDrags((n) => n + 1);
              if (props.kind === 'receipt') {
                setConceptTemplate(template);
                try { localStorage.setItem(CONCEPT_TEMPLATE_KEY, template); } catch { /* sin almacenamiento */ }
                saveRemoteSetting('concept-template', { template });
              }
            }}
          />
          {preview && <PrintPreview html={preview} settings={settings} />}
          <p className="text-xs text-muted-foreground">Cada cambio se guarda solo en esta computadora.</p>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setOpen(false); props.onDialogClosed?.(); }}>Cancelar</Button>
            <Button type="button" variant="outline" onClick={printTest}>Hoja de prueba</Button>
            <Button type="button" variant="outline" onClick={() => void showPreview()}>Vista previa</Button>
            <Button type="button" onClick={() => void print()}>Guardar e imprimir</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
