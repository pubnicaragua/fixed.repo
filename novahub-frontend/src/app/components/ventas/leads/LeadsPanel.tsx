import { Table } from "@/app/components/ui/table";
import { useState } from 'react';
import { Bot, CalendarCheck, Compass, Download, FileSpreadsheet, Gauge, Inbox, Network, Plug, Plus, Search, Table2, Tags, Target } from 'lucide-react';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { Input } from '../../ui/input';
import { LeadsLoading } from './LeadsLoading';
import { cn } from '../../ui/utils';
import { useAuth } from '../../../contexts/AuthContext';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue';
import { useTenantQuery } from '../../../hooks/useTenantQuery';
import { toast } from '../../../services/toast';
import { HEALTH_LABEL, OPEN_STAGE_IDS, STAGES, businessLeadsService, formatMoney, formatMoneyMap, type LeadRow, type LeadStage } from '../../../services/business-leads.service';
import { formatQuantityNumber } from '../../../utils/currency';
import { LeadDialog } from './LeadDialog';
import { LeadImportDialog } from './LeadImportDialog';
import { downloadLeadsWorkbook } from './leadExcel';
import { LeadsTable } from './LeadsTable';
import { failure } from './leadUtils';
import { NetworkView } from './NetworkView';
import { AssistantChat } from './AssistantChat';
import { AutomationPanel } from './AutomationPanel';
import { GoalsPanel } from './GoalsPanel';
import { OffersPanel } from './OffersPanel';
import { ProspectPanel } from './ProspectPanel';
import { ReviewInbox } from './ReviewInbox';
import { SalesKpiCard } from '../SalesKpiCard';

type View = 'table' | 'today' | 'pipeline' | 'network' | 'review' | 'offers' | 'goals' | 'connect' | 'prospect' | 'assistant';
const LIST_VIEWS: View[] = ['table', 'today', 'pipeline'];
const dayLabel = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('es-NI', { day: 'numeric', month: 'short' }) : 'Sin fecha');

function LeadCard({ lead, canEdit, onOpen, onMove, compact }: { lead: LeadRow; canEdit: boolean; onOpen: () => void; onMove?: (stage: LeadStage) => void; compact?: boolean }) {
  const health = HEALTH_LABEL[lead.health];
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-card p-3 text-left shadow-sm">
      <button type="button" onClick={onOpen} className="block w-full min-w-0 text-left">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 break-words text-sm font-bold">{lead.company}</p>
          {health && <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase', health.tone)}>{health.label}</span>}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{[lead.businessLine, lead.contactName, lead.ownerName].filter(Boolean).join(' · ') || 'Sin detalles'}</p>
        {lead.estimatedValue !== null && <p className="mt-1 text-sm font-black tabular-nums">{formatMoney(lead.estimatedValue, lead.currency)}<span className="ml-1 text-[10px] font-semibold text-muted-foreground">· {lead.probability}%</span></p>}
        {!compact && (lead.nextAction || lead.nextActionAt) && <p className="mt-1 break-words text-[11px] text-muted-foreground">➜ {lead.nextAction || 'Seguimiento'} · {dayLabel(lead.nextActionAt)}</p>}
        {lead.introducedBy && <p className="mt-0.5 truncate text-[10px] text-primary">Lo acercó {lead.introducedBy.name}</p>}
      </button>
      {onMove && canEdit && (
        <select aria-label={`Mover ${lead.company} de etapa`} className="mt-2 h-7 w-full rounded-lg border border-border/60 bg-background px-1.5 text-[11px]" value={lead.stage} onChange={(e) => onMove(e.target.value as LeadStage)}>
          {STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
        </select>
      )}
    </div>
  );
}

/** Leads de la empresa: lo que toca atender hoy, el embudo con lo que podría representar cada uno y la red de contactos que nos acerca a nuevos clientes. */
/** El botón principal va como «Nuevo cliente»; los secundarios, como «Filtros» y «Más» del resto de Ventas. */
const ACTION_BUTTON = 'bg-primary hover:bg-primary/90 text-primary-foreground font-black uppercase text-[10px] tracking-widest px-4 h-10 rounded-xl gap-2 border border-primary/20';
const SECONDARY_BUTTON = 'h-10 gap-2 rounded-xl border-border/50 px-3 text-[10px] font-black uppercase tracking-widest';

export function LeadsPanel() {
  const client = useQueryClient();
  const { canPerform } = useAuth();
  const canCreate = canPerform('SALES_LEADS', 'create');
  const canEdit = canPerform('SALES_LEADS', 'edit');
  const [view, setView] = useState<View>('table');
  const [search, setSearch] = useState('');
  const [line, setLine] = useState('');
  const [country, setCountry] = useState('');
  const [mine, setMine] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dialog, setDialog] = useState<{ id: string | null; stage?: LeadStage } | null>(null);
  // Se consulta al dejar de escribir y se conserva lo anterior mientras llega lo nuevo, sin parpadeos.
  const query = useDebouncedValue(search.trim(), 300);
  const list = useTenantQuery(['sales', 'business-leads', query, line, country, mine], (signal) => businessLeadsService.list({ search: query || undefined, businessLine: line || undefined, country: country || undefined, owner: mine ? 'me' : undefined }, signal), { staleTime: 15_000, placeholderData: keepPreviousData });
  const capabilities = useTenantQuery(['sales', 'business-leads-capabilities'], (signal) => businessLeadsService.getCapabilities(signal), { staleTime: 5 * 60_000 });
  const review = useTenantQuery(['sales', 'business-leads-review'], (signal) => businessLeadsService.listReview(signal), { staleTime: 30_000 });
  const isAdmin = Boolean(capabilities.data?.canManageAll);
  const reviewCount = review.data?.total ?? 0;
  const refresh = () => { void client.invalidateQueries({ queryKey: ['tenant-module'] }); };
  const summary = list.data?.summary;
  const items = list.data?.items ?? [];
  const lines = summary?.businessLines.map((row) => row.name) ?? [];
  const countryRows = summary?.countries ?? [];
  const countryNames = countryRows.map((row) => row.name).filter((name) => name !== 'Sin país');

  const move = async (lead: LeadRow, stage: LeadStage) => {
    if (stage === lead.stage) return;
    if (stage === 'LOST') { setDialog({ id: lead.id }); toast.info('Abre el lead y marca «Perdido» para contar por qué se perdió.'); return; }
    try { await businessLeadsService.changeStage(lead.id, { stage }); toast.success('Etapa actualizada'); refresh(); } catch (error) { toast.error(failure(error)); }
  };

  const groups: Array<{ key: string; title: string; tone: string; rows: LeadRow[] }> = [
    { key: 'OVERDUE', title: 'Atrasados', tone: 'text-red-700', rows: items.filter((l) => l.health === 'OVERDUE') },
    { key: 'DUE_TODAY', title: 'Para hoy', tone: 'text-amber-700', rows: items.filter((l) => l.health === 'DUE_TODAY') },
    { key: 'NO_ACTION', title: 'Sin siguiente paso', tone: 'text-orange-700', rows: items.filter((l) => l.health === 'NO_ACTION') },
    { key: 'STALE', title: 'Fríos: llevan más de una semana sin movimiento', tone: 'text-sky-700', rows: items.filter((l) => l.health === 'STALE') },
  ];
  const kpis = summary ? [
    { label: 'Leads abiertos', value: String(summary.open) },
    { label: 'Podrían representar', value: formatMoneyMap(summary.pipeline) },
    { label: 'Valor ponderado', value: formatMoneyMap(summary.weighted), hint: 'Valor × probabilidad' },
    { label: 'Ganado este mes', value: formatMoneyMap(summary.wonThisMonth), tone: 'text-emerald-700' },
    { label: 'Por atender', value: String(summary.followUps.overdue + summary.followUps.today), tone: summary.followUps.overdue ? 'text-red-700' : undefined, hint: `${summary.followUps.overdue} atrasados · ${summary.followUps.today} hoy` },
  ] : [];

  return (
    <div className="min-w-0 space-y-4" data-testid="business-leads">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="nh-module-title flex items-center gap-2"><Target className="size-5 text-primary" aria-hidden /> Leads y red de contactos</h2><p className="text-xs text-muted-foreground">Registra cada día a quién le podemos vender, cuánto podría representar y cómo entrarle.</p></div>
      </div>

      {summary && LIST_VIEWS.includes(view) && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{kpis.map((card) => <SalesKpiCard key={card.label} title={card.label} value={card.value} sub={card.hint} tone={/destructive|rose|red/.test(String(card.tone || '')) ? 'bad' : /amber|warning|orange/.test(String(card.tone || '')) ? 'warn' : 'default'} />)}</div>}

      {LIST_VIEWS.includes(view) && summary?.team && summary.team.length > 0 && (
        <details className="rounded-xl border border-border/60 bg-card p-3 text-sm">
          <summary className="cursor-pointer text-xs font-black uppercase tracking-widest text-muted-foreground">Actividad del equipo</summary>
          <div className="mt-2 overflow-x-auto"><Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[480px] text-sm"><thead className="text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground"><tr><th className="py-1">Persona</th><th className="py-1 text-right">Hoy</th><th className="py-1 text-right">7 días</th><th className="py-1 text-right">Abiertos</th><th className="py-1 text-right">Atrasados</th></tr></thead>
            <tbody>{summary.team.map((row) => <tr key={row.userId} className="border-t border-border/40"><td className="py-1.5 font-semibold">{row.name}</td><td className="py-1.5 text-right tabular-nums">{row.addedToday}</td><td className="py-1.5 text-right tabular-nums">{row.added7d}</td><td className="py-1.5 text-right tabular-nums">{formatQuantityNumber(row.open)}</td><td className={cn('py-1.5 text-right tabular-nums', row.overdue ? 'font-bold text-red-700' : '')}>{formatQuantityNumber(row.overdue)}</td></tr>)}</tbody></Table></div>
        </details>
      )}

      {LIST_VIEWS.includes(view) && countryRows.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Leads por país">
          <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Por país</span>
          {countryRows.map((row) => <button key={row.name} type="button" disabled={row.name === 'Sin país'} onClick={() => setCountry(country === row.name ? '' : row.name)} className={cn('rounded-full border px-2.5 py-1 text-xs font-semibold', country === row.name ? 'border-primary bg-primary/10 text-primary' : 'border-border/60 text-muted-foreground hover:text-foreground')}>{row.name} · {formatQuantityNumber(row.count)}{Object.keys(row.pipeline).length ? ' · ' + formatMoneyMap(row.pipeline) : ''}</button>)}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {/* El buscador va al inicio, como en los demás módulos; escribir desde otra pestaña lleva a la tabla. */}
        <div className="relative w-full sm:w-80"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden /><Input aria-label="Buscar lead" className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); if (!LIST_VIEWS.includes(view)) setView('table'); }} placeholder="Empresa, contacto o línea" /></div>
        <div role="tablist" aria-label="Vista de leads" className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-muted/30 p-1">
          {([['table', 'Tabla', Table2], ['today', 'Hoy', CalendarCheck], ['pipeline', 'Embudo', Target], ['prospect', 'Prospectar', Compass], ['review', 'Por revisar', Inbox], ['assistant', 'Asistente', Bot], ['network', 'Red de contactos', Network], ['offers', 'Ofertas', Tags], ['goals', 'Metas', Gauge], ['connect', 'Conexiones', Plug]] as const).map(([id, label, Icon]) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold', view === id ? 'bg-background text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground')}><Icon className="size-3.5" aria-hidden />{label}{id === 'review' && reviewCount > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] font-black text-primary-foreground">{reviewCount}</span>}</button>
          ))}
        </div>
        {LIST_VIEWS.includes(view) && (
          <>
            {lines.length > 0 && <select aria-label="Línea de negocio" className="h-10 rounded-xl border border-border/60 bg-background px-3 text-sm" value={line} onChange={(e) => setLine(e.target.value)}><option value="">Todas las líneas</option>{lines.map((name) => <option key={name} value={name}>{name}</option>)}</select>}
            {countryNames.length > 0 && <select aria-label="País" className="h-10 rounded-xl border border-border/60 bg-background px-3 text-sm" value={country} onChange={(e) => setCountry(e.target.value)}><option value="">Todos los países</option>{countryNames.map((name) => <option key={name} value={name}>{name}</option>)}</select>}
            {capabilities.data?.canManageAll && <label className="inline-flex items-center gap-1.5 text-xs font-semibold"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Solo los míos</label>}
          </>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {view === 'table' && canCreate && <Button type="button" variant="outline" className={SECONDARY_BUTTON} onClick={() => setImporting(true)}><FileSpreadsheet className="size-4" /> Carga masiva</Button>}
          {view === 'table' && items.length > 0 && <Button type="button" variant="outline" className={SECONDARY_BUTTON} onClick={() => void downloadLeadsWorkbook(items).catch((error) => toast.error(failure(error)))}><Download className="size-4" /> Exportar</Button>}
          {canCreate && <Button type="button" data-toolbar-role="primary" className={ACTION_BUTTON} onClick={() => setDialog({ id: null })}><Plus className="size-4" /> Nuevo lead</Button>}
        </div>
      </div>

      {view === 'prospect' ? <ProspectPanel isAdmin={isAdmin} onNavigate={(next) => setView(next)} />
        : view === 'assistant' ? <AssistantChat />
        : view === 'review' ? <ReviewInbox canEdit={canEdit} onOpen={(id) => setDialog({ id })} />
        : view === 'offers' ? <OffersPanel isAdmin={isAdmin} />
        : view === 'goals' ? <GoalsPanel isAdmin={isAdmin} />
        : view === 'connect' ? <AutomationPanel isAdmin={isAdmin} />
        : view === 'network' ? <NetworkView onOpenLead={(id) => setDialog({ id })} />
        : list.isLoading ? <LeadsLoading />
        : list.isError ? <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert">No se pudieron cargar los leads.</p>
        : view === 'table' ? <LeadsTable items={items} filtered={Boolean(query || line || country || mine)} canEdit={canEdit} onStageChange={move} onOpen={(id) => setDialog({ id })} onChanged={refresh} />
        : view === 'today' ? (
          <div className="space-y-5">
            {groups.every((group) => group.rows.length === 0) ? <Card className="rounded-2xl border-dashed p-8 text-center text-sm text-muted-foreground">{summary?.total ? 'Todo al día: no hay leads atrasados, para hoy ni sin siguiente paso.' : 'Todavía no hay leads. Registra el primero apenas encuentres a alguien a quien venderle.'}</Card>
              : groups.filter((group) => group.rows.length).map((group) => (
                <section key={group.key} aria-label={group.title}>
                  <h3 className={cn('mb-2 text-xs font-black uppercase tracking-widest', group.tone)}>{group.title} · {group.rows.length}</h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{group.rows.map((lead) => <LeadCard key={lead.id} lead={lead} canEdit={canEdit} onOpen={() => setDialog({ id: lead.id })} />)}</div>
                </section>
              ))}
          </div>
        ) : (
          <div className="grid min-w-0 gap-3 overflow-x-auto pb-2 lg:grid-flow-col lg:auto-cols-[minmax(230px,1fr)]" role="list" aria-label="Embudo de leads">
            {OPEN_STAGE_IDS.map((stageId) => {
              const stage = STAGES.find((s) => s.id === stageId)!;
              const rows = items.filter((lead) => lead.stage === stageId);
              return (
                <section key={stageId} role="listitem" className="min-w-0 space-y-2 rounded-2xl bg-muted/30 p-2" aria-label={stage.label}>
                  <header className="flex items-center justify-between gap-2 px-1"><div><p className="text-xs font-black uppercase tracking-widest">{stage.label}</p><p className="text-[10px] text-muted-foreground">{rows.length} · {formatMoneyMap(summary?.byStage[stageId]?.value)}</p></div>{canCreate && <button type="button" aria-label={`Agregar lead en ${stage.label}`} className="rounded-lg p-1 hover:bg-background" onClick={() => setDialog({ id: null, stage: stageId })}><Plus className="size-4" /></button>}</header>
                  {rows.length === 0 ? <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">Vacío</p> : rows.map((lead) => <LeadCard key={lead.id} lead={lead} canEdit={canEdit} onOpen={() => setDialog({ id: lead.id })} onMove={(next) => void move(lead, next)} />)}
                </section>
              );
            })}
            <section className="min-w-0 space-y-2 rounded-2xl bg-muted/30 p-2" aria-label="Cerrados">
              <header className="px-1"><p className="text-xs font-black uppercase tracking-widest">Cerrados</p><p className="text-[10px] text-muted-foreground">{formatQuantityNumber(summary?.byStage.WON.count ?? 0)} ganados · {formatQuantityNumber(summary?.byStage.LOST.count ?? 0)} perdidos</p></header>
              {items.filter((lead) => lead.stage === 'WON' || lead.stage === 'LOST').slice(0, 20).map((lead) => <LeadCard key={lead.id} lead={lead} canEdit={false} compact onOpen={() => setDialog({ id: lead.id })} />)}
            </section>
          </div>
        )}

      {importing && <LeadImportDialog onClose={() => setImporting(false)} onDone={refresh} />}
      {dialog && <LeadDialog key={`${dialog.id ?? 'new'}-${dialog.stage ?? ''}`} leadId={dialog.id} businessLines={lines} initial={dialog.stage ? { stage: dialog.stage } : undefined} onClose={() => setDialog(null)} />}
    </div>
  );
}
