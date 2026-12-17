import { Table } from "@/app/components/ui/table";
import { useRef, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Skeleton } from '../ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { useAuth } from '../../contexts/AuthContext';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { parseSpreadsheetInWorker } from '../../utils/import-spreadsheet';
import { flotaService, parseRateSheet, type FleetRoute, type RateImportResult, type RateImportRow } from '../../services/flota.service';
import { toast } from '../../services/toast';
import { priceListsService } from '../../services/price-lists.service';
import { MultiSelect } from '../ui/MultiSelect';
import { Badge } from '../ui/badge';
import { ErrorState, Field, PageTitle } from '../organizacion/OrgBits';
import { errorMessage } from '../organizacion/organizacion.utils';
import { useFleetRefresh } from './flota.helpers';
import { formatQuantityNumber } from '../../utils/currency';

const EMPTY = { origin: '', destination: '', zone: '', distanceKm: '', rate: '', priceListIds: [] as string[] };

export function TarifasView() {
  const { canPerform } = useAuth();
  const refresh = useFleetRefresh();
  const canCreate = canPerform('FLEET_RATES', 'create');
  const canEdit = canPerform('FLEET_RATES', 'edit');
  const canDelete = canPerform('FLEET_RATES', 'delete');
  const [search, setSearch] = useState('');
  const query = useTenantQuery(['fleet', 'routes', search], (signal) => flotaService.listRoutes({ search: search || undefined }, signal));
  const listsQuery = useTenantQuery(['fleet', 'route-price-lists'], (signal) => priceListsService.getAll(signal));
  const [draft, setDraft] = useState(EMPTY);
  const [adding, setAdding] = useState(false);
  const [editingRoute, setEditingRoute] = useState<FleetRoute | null>(null);
  const [routeEditDraft, setRouteEditDraft] = useState(EMPTY);
  const [savingEdit, setSavingEdit] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [importRows, setImportRows] = useState<RateImportRow[] | null>(null);
  const [importPreview, setImportPreview] = useState<RateImportResult | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importError, setImportError] = useState('');
  const [importing, setImporting] = useState(false);

  const add = async () => {
    setAdding(true); setError('');
    try {
      await flotaService.createRoute({ origin: draft.origin, destination: draft.destination, zone: draft.zone, distanceKm: draft.distanceKm, rate: draft.rate, priceListIds: draft.priceListIds });
      setDraft(EMPTY);
      toast.success('Tarifa agregada');
      await refresh();
    } catch (e) { setError(errorMessage(e)); } finally { setAdding(false); }
  };
  const patch = (route: FleetRoute, data: Record<string, unknown>) => flotaService.updateRoute(route.id, data).then(() => { void refresh(); });
  /** Guarda la tarifa escrita en la tabla; cero es válido (ruta sin cobro de flete). */
  const saveRate = async (route: FleetRoute, input: HTMLInputElement) => {
    const text = input.value.trim().replace(',', '.');
    if (text === '' || !Number.isFinite(Number(text)) || Number(text) < 0) { input.value = String(route.rate); return; }
    if (Number(text) === Number(route.rate)) return;
    try {
      await patch(route, { rate: text });
      toast.success(`Tarifa ${route.origin} → ${route.destination} guardada`);
    } catch (e) {
      input.value = String(route.rate);
      toast.error(errorMessage(e));
    }
  };
  const openEditRoute = (route: FleetRoute) => {
    setEditingRoute(route);
    setRouteEditDraft({
      origin: route.origin || '',
      destination: route.destination || '',
      zone: route.zone || '',
      distanceKm: route.distanceKm == null ? '' : String(route.distanceKm),
      rate: String(route.rate ?? ''),
      priceListIds: (route.priceLists || []).map((list) => list.id),
    });
  };
  const saveRouteEdit = async () => {
    if (!editingRoute || savingEdit) return;
    setSavingEdit(true);
    try {
      await patch(editingRoute, routeEditDraft);
      toast.success('Tarifa actualizada');
      setEditingRoute(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingEdit(false);
    }
  };
  const remove = async (route: FleetRoute) => {
    try { await flotaService.removeRoute(route.id); toast.success('Tarifa eliminada'); await refresh(); } catch (e) { toast.error(errorMessage(e)); }
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setImportError(''); setImportPreview(null); setImportWarnings([]);
    try {
      const sheet = await parseSpreadsheetInWorker(file);
      const parsed = parseRateSheet(sheet.rows as unknown[][]);
      setImportWarnings(parsed.warnings);
      if (!parsed.rows.length) { setImportRows([]); setImportError(parsed.warnings[0] || 'No encontré tarifas en el archivo.'); return; }
      setImportRows(parsed.rows);
      setImportPreview(await flotaService.importRoutes(parsed.rows, true));
    } catch (e) { setImportRows([]); setImportError(errorMessage(e, 'No se pudo leer el archivo.')); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  };
  const confirmImport = async () => {
    if (!importRows?.length) return;
    setImporting(true);
    try {
      const result = await flotaService.importRoutes(importRows, false);
      toast.success(`Tarifas cargadas: ${result.created ?? 0} nuevas y ${result.updated ?? 0} actualizadas`);
      setImportRows(null); setImportPreview(null);
      await refresh();
    } catch (e) { setImportError(errorMessage(e)); } finally { setImporting(false); }
  };

  const routes = query.data ?? [];
  /** Una lista solo puede estar en una ruta: a cada ruta se le ofrecen las libres y las suyas. */
  const listOptions = (ownerId: string | null) => {
    const takenByOther = new Set(routes.filter((route) => route.id !== ownerId).flatMap((route) => (route.priceLists || []).map((list) => list.id)));
    return (listsQuery.data || []).filter((list) => list.isActive && !takenByOther.has(list.id)).map((list) => ({ label: list.name, value: list.id, description: list.code }));
  };
  return (
    <div className="min-w-0 max-w-full space-y-5 overflow-x-hidden">
      <PageTitle
        eyebrow="Flota y fletes" title="Tarifas y rutas" subtitle="Tarifa de flete por origen y destino. Escribe la tarifa en la tabla y se guarda al salir de la casilla; con 0 no se cobra flete."
        actions={canCreate ? (
          <>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="sr-only" aria-label="Archivo de tarifas" onChange={(event) => void pickFile(event.target.files?.[0])} />
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}><Upload className="size-4" aria-hidden="true" />Importar Excel</Button>
          </>
        ) : undefined}
      />
      <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por origen, destino o zona" aria-label="Buscar tarifas" className="max-w-sm" />

      {canCreate && (
        <div className="grid min-w-0 gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Origen" htmlFor="rt-origin" required><Input id="rt-origin" value={draft.origin} onChange={(event) => setDraft({ ...draft, origin: event.target.value })} placeholder="Corinto" /></Field>
          <Field label="Destino" htmlFor="rt-dest" required><Input id="rt-dest" value={draft.destination} onChange={(event) => setDraft({ ...draft, destination: event.target.value })} placeholder="Estelí" /></Field>
          <Field label="Zona" htmlFor="rt-zone"><Input id="rt-zone" value={draft.zone} onChange={(event) => setDraft({ ...draft, zone: event.target.value })} placeholder="CA" /></Field>
          <Field label="Kilómetros" htmlFor="rt-km"><Input id="rt-km" inputMode="decimal" value={draft.distanceKm} onChange={(event) => setDraft({ ...draft, distanceKm: event.target.value })} /></Field>
          <Field label="Tarifa" htmlFor="rt-rate" required><Input id="rt-rate" inputMode="decimal" value={draft.rate} onChange={(event) => setDraft({ ...draft, rate: event.target.value })}  currencyPrecision/></Field>
          <div className="sm:col-span-2 lg:col-span-5">
            <Field label="Listas de precios" htmlFor="rt-lists" hint="Opcional. Una ruta puede tener varias listas; cada lista solo puede estar en una ruta.">
              <MultiSelect options={listOptions(null)} selected={draft.priceListIds} onChange={(priceListIds) => setDraft({ ...draft, priceListIds })} placeholder="Vincular listas de precios" searchPlaceholder="Buscar lista…" emptyMessage="No hay listas libres." />
            </Field>
          </div>
          <div className="flex items-end"><Button type="button" className="w-full" onClick={() => void add()} disabled={adding || !draft.origin || !draft.destination || !draft.rate}>{adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" aria-hidden="true" />}Agregar</Button></div>
          {error && <div className="sm:col-span-2 lg:col-span-6"><ErrorState message={error} /></div>}
        </div>
      )}

      {query.isLoading && <Skeleton className="h-64 w-full" aria-busy="true" />}
      {query.isError && <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />}
      {!query.isLoading && !query.isError && (
        <div className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-card">
          <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[860px] text-left text-[13px]">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr><th className="px-3 py-2">Origen</th><th className="px-3 py-2">Destino</th><th className="px-3 py-2">Zona</th><th className="px-3 py-2">Listas de precios</th><th className="px-3 py-2 text-right">Km</th><th className="px-3 py-2 text-right">Tarifa</th><th className="px-3 py-2 text-right">Acciones</th></tr>
            </thead>
            <tbody>
              {routes.length === 0 && <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">Todavía no hay tarifas. Agrega una arriba o importa tu tabla de Excel.</td></tr>}
              {routes.map((route) => (
                <tr key={`${route.id}:${route.origin}:${route.destination}:${route.zone}:${route.distanceKm}:${route.rate}`} className="border-b border-border/60 last:border-0">
                  <td className="px-3 py-1.5 font-medium">{route.origin}</td>
                  <td className="px-3 py-1.5 font-medium">{route.destination}</td>
                  <td className="px-3 py-1.5">{route.zone || '—'}</td>
                  <td className="px-3 py-1.5">{(route.priceLists || []).length
                    ? <div className="flex max-w-[260px] flex-wrap gap-1">{route.priceLists!.map((list) => <Badge key={list.id} variant="secondary" title={list.code}>{list.name}</Badge>)}</div>
                    : <span className="text-muted-foreground">Sin vincular</span>}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{route.distanceKm ?? '—'}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{canEdit
                    ? <Input inputMode="decimal" defaultValue={String(route.rate)} aria-label={`Tarifa ${route.origin} a ${route.destination}`} className="ml-auto h-8 w-28 text-right" onBlur={(event) => void saveRate(route, event.currentTarget)} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                    : route.rate}</td>
                  <td className="px-3 py-1.5"><div className="flex justify-end gap-1">
                    {canEdit && <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => openEditRoute(route)} aria-label={`Editar tarifa ${route.origin} a ${route.destination}`} title="Editar tarifa"><Pencil className="size-4" /></Button>}
                    {canDelete && <Button type="button" variant="ghost" size="icon" className="size-8" onClick={() => void remove(route)} aria-label={`Eliminar ${route.origin} a ${route.destination}`} title="Eliminar tarifa"><Trash2 className="size-4" /></Button>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}

      <Dialog open={editingRoute !== null} onOpenChange={(open) => { if (!open && !savingEdit) setEditingRoute(null); }}>
        <DialogContent className="w-[calc(100%-2rem)] !max-w-2xl rounded-3xl">
          <DialogHeader>
            <DialogTitle>Editar tarifa</DialogTitle>
            <DialogDescription>Actualiza los datos de la ruta.</DialogDescription>
          </DialogHeader>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Origen" htmlFor="edit-rate-origin" required><Input id="edit-rate-origin" value={routeEditDraft.origin} onChange={(event) => setRouteEditDraft({ ...routeEditDraft, origin: event.target.value })} disabled={savingEdit} /></Field>
            <Field label="Destino" htmlFor="edit-rate-destination" required><Input id="edit-rate-destination" value={routeEditDraft.destination} onChange={(event) => setRouteEditDraft({ ...routeEditDraft, destination: event.target.value })} disabled={savingEdit} /></Field>
            <Field label="Zona" htmlFor="edit-rate-zone"><Input id="edit-rate-zone" value={routeEditDraft.zone} onChange={(event) => setRouteEditDraft({ ...routeEditDraft, zone: event.target.value })} disabled={savingEdit} /></Field>
            <Field label="Kilómetros" htmlFor="edit-rate-distance"><Input id="edit-rate-distance" inputMode="decimal" value={routeEditDraft.distanceKm} onChange={(event) => setRouteEditDraft({ ...routeEditDraft, distanceKm: event.target.value })} disabled={savingEdit} /></Field>
            <div className="sm:col-span-2">
              <Field label="Listas de precios" htmlFor="edit-rate-lists" hint="Una ruta puede tener varias listas; cada lista solo puede estar en una ruta. El reporte toma de aquí el precio base y el flete.">
                <MultiSelect options={listOptions(editingRoute?.id ?? null)} selected={routeEditDraft.priceListIds} onChange={(priceListIds) => setRouteEditDraft({ ...routeEditDraft, priceListIds })} placeholder="Vincular listas de precios" searchPlaceholder="Buscar lista…" emptyMessage="No hay listas libres." disabled={savingEdit} />
              </Field>
            </div>
            <Field label="Tarifa" htmlFor="edit-rate-amount" required><Input id="edit-rate-amount" inputMode="decimal" value={routeEditDraft.rate} onChange={(event) => setRouteEditDraft({ ...routeEditDraft, rate: event.target.value })} disabled={savingEdit}  currencyPrecision/></Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingRoute(null)} disabled={savingEdit}>Cancelar</Button>
            <Button type="button" onClick={() => void saveRouteEdit()} disabled={savingEdit || !routeEditDraft.origin || !routeEditDraft.destination || !routeEditDraft.rate}>
              {savingEdit ? <Loader2 className="size-4 animate-spin" /> : 'Guardar cambios'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importRows !== null} onOpenChange={(value) => { if (!value) { setImportRows(null); setImportPreview(null); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Importar tarifas</DialogTitle>
            <DialogDescription>Revisa el resumen antes de guardar. Las tarifas que ya existen se actualizan; no se borra nada.</DialogDescription>
          </DialogHeader>
          {importError && <ErrorState message={importError} />}
          {importPreview && (
            <ul className="space-y-1 text-[13px]">
              <li>Tarifas leídas: <strong>{formatQuantityNumber(importPreview.total)}</strong></li>
              <li>Nuevas: <strong>{formatQuantityNumber(importPreview.toCreate ?? 0)}</strong> · Se actualizan: <strong>{formatQuantityNumber(importPreview.toUpdate ?? 0)}</strong></li>
            </ul>
          )}
          {importWarnings.length > 0 && <p className="max-h-24 overflow-y-auto rounded-lg bg-muted/50 p-2 text-[12px] text-muted-foreground">{importWarnings.slice(0, 8).join(' · ')}{importWarnings.length > 8 ? ` y ${importWarnings.length - 8} más` : ''}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { setImportRows(null); setImportPreview(null); }}>Cancelar</Button>
            <Button type="button" onClick={() => void confirmImport()} disabled={importing || !importPreview}>{importing && <Loader2 className="size-4 animate-spin" />}Cargar tarifas</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
