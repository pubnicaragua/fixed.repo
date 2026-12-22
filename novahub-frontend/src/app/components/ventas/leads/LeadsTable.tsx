import { useMemo } from 'react';
import { Eye } from 'lucide-react';
import { Button } from '../../ui/button';
import { SalesActionTooltip } from '../SalesActionTooltip';
import { EditableDataTable, type ColumnDef } from '../../ui/EditableDataTable';
import { toast } from '../../../services/toast';
import { SOURCE_LABEL, STAGES, businessLeadsService, formatMoney, type LeadInput, type LeadRow, type LeadSource, type LeadStage } from '../../../services/business-leads.service';
import { failure } from './leadUtils';

const CURRENCIES = ['USD', 'NIO', 'EUR'];

interface TableRow extends Omit<LeadRow, 'nextActionAt'> { nextActionAt: string }

interface Props {
  items: LeadRow[];
  canEdit: boolean;
  filtered: boolean;
  onStageChange: (lead: LeadRow, stage: LeadStage) => Promise<void>;
  onOpen: (id: string) => void;
  onChanged: () => void;
}

/** Los leads como hoja de cálculo: se edita cada celda con un clic, se cargan en masa desde Excel. */
export function LeadsTable({ items, filtered, canEdit, onStageChange, onOpen, onChanged }: Props) {
  const rows = useMemo<TableRow[]>(() => items.map((lead) => ({ ...lead, nextActionAt: lead.nextActionAt ? lead.nextActionAt.slice(0, 10) : '' })), [items]);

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
      <p className="text-xs text-muted-foreground">Haz clic en cualquier celda para editarla; se guarda sola. Para varios a la vez, usa la carga masiva.</p>

      {rows.length === 0
        ? <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{filtered ? 'Ningún lead coincide con la búsqueda.' : 'Aún no hay leads. Crea el primero con «Nuevo lead» o usa la carga masiva.'}</p>
        : <EditableDataTable<TableRow> preferenceKey="sales.leads" showViewLayoutControl data={rows} columns={columns} idField="id" onRowUpdate={update} canEdit={canEdit} allowInlineEditing showRowEditAction={false} layoutMode="table" keepTable actions={(row) => <SalesActionTooltip label="Abrir ficha del lead"><Button type="button" variant="ghost" size="icon" aria-label={`Ver detalle del lead ${row.company}`} onClick={() => onOpen(row.id)}><Eye className="size-4" /></Button></SalesActionTooltip>} />}
    </div>
  );
}
