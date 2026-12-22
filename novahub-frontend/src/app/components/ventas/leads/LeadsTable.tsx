import { useMemo, useState } from 'react';
import { Download, Eye, FileSpreadsheet, Plus } from 'lucide-react';
import { Button } from '../../ui/button';
import { SalesActionTooltip } from '../SalesActionTooltip';
import { Input } from '../../ui/input';
import { EditableDataTable, type ColumnDef } from '../../ui/EditableDataTable';
import { toast } from '../../../services/toast';
import { SOURCE_LABEL, STAGES, businessLeadsService, formatMoney, type LeadInput, type LeadRow, type LeadSource, type LeadStage } from '../../../services/business-leads.service';
import { failure } from './leadUtils';
import { LeadImportDialog } from './LeadImportDialog';
import { downloadLeadsWorkbook } from './leadExcel';

const CURRENCIES = ['USD', 'NIO', 'EUR'];
const fieldClass = 'h-9 rounded-lg border border-border/60 bg-background px-2.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary';

interface TableRow extends Omit<LeadRow, 'nextActionAt'> { nextActionAt: string }

interface Props {
  items: LeadRow[];
  canCreate: boolean;
  canEdit: boolean;
  countries: string[];
  businessLines: string[];
  onStageChange: (lead: LeadRow, stage: LeadStage) => Promise<void>;
  onOpen: (id: string) => void;
  onChanged: () => void;
}

/** Los leads como hoja de cálculo: se edita cada celda con un clic, se agregan filas al vuelo y se cargan en masa desde Excel. */
export function LeadsTable({ items, canCreate, canEdit, countries, businessLines, onStageChange, onOpen, onChanged }: Props) {
  const [draft, setDraft] = useState({ company: '', country: '', businessLine: '', value: '', currency: 'USD' });
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const rows = useMemo<TableRow[]>(() => items.map((lead) => ({ ...lead, nextActionAt: lead.nextActionAt ? lead.nextActionAt.slice(0, 10) : '' })), [items]);

  const addRow = async () => {
    const company = draft.company.trim();
    if (!company) return;
    setAdding(true);
    try {
      const value = draft.value.trim() ? Number(draft.value.replace(/,/g, '')) : null;
      const input: LeadInput = { company, country: draft.country.trim() || null, businessLine: draft.businessLine.trim() || null, currency: draft.currency, estimatedValue: value !== null && Number.isFinite(value) ? value : null };
      await businessLeadsService.create(input);
      // Se conservan país, línea y moneda para registrar varios seguidos sin repetirlos.
      setDraft((current) => ({ ...current, company: '', value: '' }));
      onChanged();
    } catch (error) { toast.error(failure(error)); } finally { setAdding(false); }
  };

  const update = async (id: string | number, updates: Partial<TableRow>) => {
    const lead = items.find((item) => item.id === id);
    if (!lead) return;
    const { stage, ...rest } = updates;
    try {
      if (stage && stage !== lead.stage) await onStageChange(lead, stage as LeadStage);
      const changes: LeadInput = {};
      for (const [key, value] of Object.entries(rest)) {
        if (key === 'estimatedValue') changes.estimatedValue = value === '' || value === null ? null : Number(value);
        else if (key === 'probability') changes.probability = Number(value);
        else if (key === 'nextActionAt') changes.nextActionAt = value ? String(value) : null;
        else (changes as Record<string, unknown>)[key] = value === '' ? null : value;
      }
      if (Object.keys(changes).length) await businessLeadsService.update(lead.id, changes);
      onChanged();
    } catch (error) { toast.error(failure(error)); throw error; }
  };

  const columns: ColumnDef<TableRow>[] = [
    { key: 'company', header: 'Empresa', editable: canEdit, type: 'text', width: '190px' },
    { key: 'contactName', header: 'Contacto', editable: canEdit, type: 'text', width: '150px' },
    { key: 'phone', header: 'Teléfono', editable: canEdit, type: 'text', width: '120px' },
    { key: 'country', header: 'País', editable: canEdit, type: 'text', width: '120px' },
    { key: 'businessLine', header: 'Línea', editable: canEdit, type: 'text', width: '130px' },
    { key: 'industry', header: 'Giro del negocio', editable: canEdit, type: 'text', width: '140px' },
    { key: 'stage', header: 'Etapa', editable: canEdit, type: 'select', width: '130px', render: (value) => STAGES.find((stage) => stage.id === value)?.label ?? String(value ?? '—'), options: STAGES.map((stage) => ({ label: stage.label, value: stage.id })) },
    { key: 'estimatedValue', header: 'Podría representar', editable: canEdit, type: 'number', width: '140px', render: (value, row) => (value === null || value === undefined || value === '' ? '—' : formatMoney(Number(value), row.currency)) },
    { key: 'currency', header: 'Moneda', editable: canEdit, type: 'select', width: '90px', options: CURRENCIES.map((code) => ({ label: code, value: code })) },
    { key: 'probability', header: 'Prob. %', editable: canEdit, type: 'number', width: '80px' },
    { key: 'source', header: 'Origen', editable: canEdit, type: 'select', width: '130px', render: (value) => SOURCE_LABEL[value as LeadSource] ?? String(value ?? '—'), options: (Object.keys(SOURCE_LABEL) as LeadSource[]).map((key) => ({ label: SOURCE_LABEL[key], value: key })) },
    { key: 'nextAction', header: 'Siguiente paso', editable: canEdit, type: 'text', width: '170px' },
    { key: 'nextActionAt', header: 'Cuándo', editable: canEdit, type: 'date', width: '120px' },
    { key: 'website', header: 'Sitio o red social', editable: canEdit, type: 'text', width: '160px' },
  ];

  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Haz clic en cualquier celda para editarla; se guarda sola. Para varios a la vez, usa la carga masiva.</p>
        <div className="flex flex-wrap gap-2">
          {canCreate && <Button type="button" variant="outline" size="sm" onClick={() => setImporting(true)}><FileSpreadsheet className="mr-1.5 size-4" />Carga masiva</Button>}
          {items.length > 0 && <Button type="button" variant="outline" size="sm" onClick={() => void downloadLeadsWorkbook(items).catch((error) => toast.error(failure(error)))}><Download className="mr-1.5 size-4" />Exportar</Button>}
        </div>
      </div>

      {canCreate && (
        <form className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-border bg-muted/20 p-2.5" onSubmit={(event) => { event.preventDefault(); void addRow(); }} aria-label="Agregar un lead rápido">
          <div className="min-w-[200px] flex-1"><label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground" htmlFor="lt-company">Empresa o prospecto</label><Input id="lt-company" value={draft.company} maxLength={160} onChange={(e) => setDraft({ ...draft, company: e.target.value })} placeholder="Escribe y presiona Enter" /></div>
          <div><label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground" htmlFor="lt-country">País</label><input id="lt-country" list="lt-countries" className={`${fieldClass} w-36`} value={draft.country} maxLength={80} onChange={(e) => setDraft({ ...draft, country: e.target.value })} /><datalist id="lt-countries">{countries.map((name) => <option key={name} value={name} />)}</datalist></div>
          <div><label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground" htmlFor="lt-line">Línea</label><input id="lt-line" list="lt-lines" className={`${fieldClass} w-36`} value={draft.businessLine} maxLength={80} onChange={(e) => setDraft({ ...draft, businessLine: e.target.value })} /><datalist id="lt-lines">{businessLines.map((name) => <option key={name} value={name} />)}</datalist></div>
          <div><label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-muted-foreground" htmlFor="lt-value">Valor</label><div className="flex gap-1"><Input id="lt-value" type="number" min="0" inputMode="decimal" className="w-28" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} currencyPrecision /><select aria-label="Moneda" className={fieldClass} value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })}>{CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}</select></div></div>
          <Button type="submit" variant="outline" disabled={adding || !draft.company.trim()}><Plus className="mr-1.5 size-4" />Agregar lead</Button>
        </form>
      )}

      {rows.length === 0
        ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Aún no hay leads. Escribe el primero arriba o usa la carga masiva.</p>
        : <EditableDataTable<TableRow> preferenceKey="sales.leads" showViewLayoutControl data={rows} columns={columns} idField="id" onRowUpdate={update} canEdit={canEdit} allowInlineEditing showRowEditAction={false} layoutMode="table" keepTable actions={(row) => <SalesActionTooltip label="Abrir ficha del lead"><Button type="button" variant="ghost" size="icon" aria-label={`Ver detalle del lead ${row.company}`} onClick={() => onOpen(row.id)}><Eye className="size-4" /></Button></SalesActionTooltip>} />}
      {importing && <LeadImportDialog onClose={() => setImporting(false)} onDone={onChanged} />}
    </div>
  );
}
