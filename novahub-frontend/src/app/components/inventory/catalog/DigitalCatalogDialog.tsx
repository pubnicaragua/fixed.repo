import { useEffect, useState, type ReactNode } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, KeyRound, Store, Upload } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Textarea } from '../../ui/textarea';
import { Switch } from '../../ui/switch';
import { Badge } from '../../ui/badge';
import { Skeleton } from '../../ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../ui/tabs';
import { ErrorState, Field, NativeSelect } from '../../organizacion/OrgBits';
import { errorMessage } from '../../organizacion/organizacion.utils';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../../contexts/AuthContext';
import { useTenantQuery } from '../../../hooks/useTenantQuery';
import { storageService } from '../../../services/storage.service';
import { CATALOG_API_URL, type CatalogTemplate } from '../../../services/catalog-store.service';
import { digitalCatalogService, type CatalogAdminData, type CatalogSettings } from '../../../services/digital-catalog.service';
import { CatalogProductsTab } from './CatalogProductsTab';
import { CatalogOrdersTab } from './CatalogOrdersTab';
import { SingleWarehouseGate } from '../../ui/SingleWarehouseGate';

const TEMPLATES: Array<{ id: CatalogTemplate; name: string; hint: string; preview: string }> = [
  { id: 'VITRINA', name: 'Vitrina', hint: 'Fotos grandes y portada editorial. Sirve para casi todo.', preview: 'bg-[#f6f2ea] text-[#17140f] rounded-2xl' },
  { id: 'MERCADO', name: 'Mercado', hint: 'Compacta y llamativa: ferretería, repuestos, abarrotes.', preview: 'bg-[#fff6e0] text-[#111] rounded-lg border-2 border-[#111]' },
  { id: 'BOUTIQUE', name: 'Boutique', hint: 'Oscura y elegante: perfumes, moda, joyería.', preview: 'bg-[#0e0d0c] text-[#f3ede2] rounded-none' },
];

const storeAddress = (slug: string) => `${window.location.origin}/catalogo/${slug}`;

const copy = async (value: string, message: string) => {
  try { await navigator.clipboard.writeText(value); toast.success(message); } catch { toast.error('No se pudo copiar. Selecciónalo y cópialo a mano.'); }
};

export function DigitalCatalogDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92dvh] w-[96vw] max-w-5xl flex-col gap-3 overflow-hidden p-4 sm:max-w-5xl sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Store className="size-5 text-primary" aria-hidden="true" />Catálogo digital</DialogTitle>
          <DialogDescription>Publica productos de tu inventario en tu tienda o en tu propia web y recibe pedidos.</DialogDescription>
        </DialogHeader>
        {open && <CatalogWorkspace />}
      </DialogContent>
    </Dialog>
  );
}

function CatalogWorkspace() {
  const { canPerform } = useAuth();
  const canEdit = canPerform('INVENTORY_PRODUCTS', 'edit');
  const query = useTenantQuery(['digital-catalog', 'settings'], (signal) => digitalCatalogService.settings(signal));
  const [draft, setDraft] = useState<CatalogSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState('tienda');
  const data = query.data;
  // El borrador solo se carga la primera vez: refrescar contadores no borra lo que se está escribiendo.
  useEffect(() => { if (data) setDraft((current) => current || data.settings); }, [data]);

  if (query.error) return <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />;
  if (!data || !draft) return <Skeleton className="h-full w-full" />;

  const set = (patch: Partial<CatalogSettings>) => setDraft({ ...draft, ...patch });
  const save = async (patch: Partial<CatalogSettings> = {}, message = 'Cambios guardados.') => {
    setSaving(true);
    try {
      const { hasApiKey: _has, apiKeyPrefix: _prefix, apiKeyCreatedAt: _at, ...form } = { ...draft, ...patch };
      const saved = await digitalCatalogService.save(form);
      setDraft((current) => ({ ...(current as CatalogSettings), ...saved }));
      toast.success(message);
      await query.refetch();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };
  const refresh = () => void query.refetch();
  const currency = data.card.currency || 'NIO';
  const saveBar = canEdit && <div className="sticky bottom-0 flex justify-end border-t border-border/60 bg-background py-3"><Button type="button" disabled={saving} onClick={() => void save()}>{saving ? 'Guardando…' : 'Guardar cambios'}</Button></div>;

  return (
    <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
      <TabsList className="flex h-11 w-full shrink-0 justify-start overflow-x-auto overflow-y-hidden [&>button]:flex-none [&>button]:px-4">
        <TabsTrigger value="tienda">Mi tienda</TabsTrigger>
        <TabsTrigger value="productos">Productos ({data.publishedProducts})</TabsTrigger>
        <TabsTrigger value="diseno">Diseño</TabsTrigger>
        <TabsTrigger value="cobros">Cobros y entrega</TabsTrigger>
        <TabsTrigger value="pedidos">Pedidos{data.newOrders > 0 && <Badge className="ml-1">{data.newOrders}</Badge>}</TabsTrigger>
        <TabsTrigger value="web">Mi página web</TabsTrigger>
      </TabsList>
      <div className="min-h-0 flex-1 overflow-y-auto pt-3">
        <TabsContent value="tienda"><StoreTab data={data} draft={draft} canEdit={canEdit} saving={saving} onChange={set} onSave={save} goTo={setTab} />{saveBar}</TabsContent>
        <TabsContent value="productos"><CatalogProductsTab currency={currency} canEdit={canEdit} onChanged={refresh} /></TabsContent>
        <TabsContent value="diseno"><DesignTab data={data} draft={draft} canEdit={canEdit} onChange={set} />{saveBar}</TabsContent>
        <TabsContent value="cobros"><PaymentsTab data={data} draft={draft} canEdit={canEdit} onChange={set} />{saveBar}</TabsContent>
        <TabsContent value="pedidos"><CatalogOrdersTab canEdit={canEdit || canPerform('SALES_ORDERS', 'edit')} canConvert={canPerform('SALES_ORDERS', 'create')} onChanged={refresh} /></TabsContent>
        <TabsContent value="web"><WebTab draft={draft} canEdit={canEdit} onChanged={(patch) => { set(patch); refresh(); }} /></TabsContent>
      </div>
    </Tabs>
  );
}

function Toggle({ id, label, hint, checked, disabled, onChange }: { id: string; label: string; hint?: string; checked: boolean; disabled?: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-border/60 p-3">
      <label htmlFor={id} className="min-w-0"><span className="block text-sm font-semibold">{label}</span>{hint && <span className="block text-xs text-muted-foreground">{hint}</span>}</label>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>
  );
}

type TabProps = { data: CatalogAdminData; draft: CatalogSettings; canEdit: boolean; onChange: (patch: Partial<CatalogSettings>) => void };

function StoreTab({ data, draft, canEdit, saving, onChange, onSave, goTo }: TabProps & { saving: boolean; onSave: (patch?: Partial<CatalogSettings>, message?: string) => Promise<void>; goTo: (tab: string) => void }) {
  const url = storeAddress(data.settings.slug);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, { width: 360, margin: 1 }).then((image: string) => { if (active) setQr(image); }).catch(() => setQr(null));
    return () => { active = false; };
  }, [url]);
  const published = data.settings.isPublished;
  const steps: Array<[boolean, string, string]> = [
    [data.publishedProducts > 0, 'Publica tus productos', 'productos'],
    [Boolean(data.settings.whatsapp), 'Elige el diseño y pon tu WhatsApp', 'diseno'],
    [published, 'Revisa cobros y publica la tienda', 'cobros'],
  ];

  return (
    <div className="space-y-4 pb-3">
      <div className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${published ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-amber-500/40 bg-amber-500/5'}`}>
        <div className="min-w-0 flex-1">
          <p className="font-black">{published ? 'Tu tienda está en línea' : 'Tu tienda todavía no se ve'}</p>
          <p className="break-all text-sm text-muted-foreground">{url}</p>
        </div>
        {published && <>
          <Button type="button" variant="outline" size="sm" onClick={() => void copy(url, 'Enlace copiado.')}><Copy className="size-4" />Copiar enlace</Button>
          <Button asChild size="sm" variant="outline"><a href={url} target="_blank" rel="noreferrer"><ExternalLink className="size-4" />Ver tienda</a></Button>
        </>}
        {canEdit && <Button type="button" size="sm" disabled={saving} variant={published ? 'outline' : 'default'} onClick={() => void onSave({ isPublished: !published }, published ? 'La tienda dejó de verse.' : '¡Tu tienda está en línea!')}>{published ? 'Pausar tienda' : 'Publicar tienda'}</Button>}
      </div>
      <ol className="grid gap-2 sm:grid-cols-3">
        {steps.map(([done, label, target], index) => (
          <li key={label}>
            <button type="button" onClick={() => goTo(target)} className="flex w-full items-center gap-2 rounded-xl border border-border/60 p-3 text-left text-sm hover:border-primary">
              <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${done ? 'bg-emerald-600 text-white' : 'bg-muted'}`}>{done ? <Check className="size-3.5" /> : index + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>
      <div className="grid gap-4 md:grid-cols-[1fr_auto]">
        <Field label="Dirección de tu tienda" htmlFor="catalog-slug" hint={`${window.location.origin}/catalogo/…  Si la cambias, el enlace anterior deja de funcionar.`}>
          <Input id="catalog-slug" value={draft.slug} disabled={!canEdit} maxLength={50} onChange={(event) => onChange({ slug: event.target.value })} />
        </Field>
        {qr && published && (
          <figure className="justify-self-center text-center">
            <img src={qr} alt={`Código QR de ${url}`} className="size-36 rounded-xl border bg-white p-1" />
            <a href={qr} download={`qr-${data.settings.slug}.png`} className="text-xs font-semibold text-primary underline">Descargar QR</a>
          </figure>
        )}
      </div>
    </div>
  );
}

function DesignTab({ data, draft, canEdit, onChange }: TabProps) {
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) { toast.error('Elige una imagen de hasta 5 MB.'); return; }
    setUploading(true);
    try {
      const uploaded = await storageService.uploadFile('product-image', file, { folder: 'catalogo-portada' });
      onChange({ coverImageUrl: uploaded.uri });
      toast.success('Portada cargada. Guarda para aplicarla.');
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setUploading(false);
    }
  };
  const colorField = (key: 'primaryColor' | 'accentColor', label: string, brand: string) => (
    <Field label={label} htmlFor={`catalog-${key}`}>
      <div className="flex items-center gap-2">
        <input id={`catalog-${key}`} type="color" disabled={!canEdit} value={draft[key] || brand} onChange={(event) => onChange({ [key]: event.target.value })} className="h-10 w-16 cursor-pointer rounded-lg border" />
        {draft[key] ? <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ [key]: null })}>Usar el de mi marca</Button> : <span className="text-xs text-muted-foreground">De tu marca</span>}
      </div>
    </Field>
  );
  return (
    <div className="space-y-4 pb-3">
      <fieldset className="grid gap-3 sm:grid-cols-3">
        <legend className="mb-2 text-sm font-bold">Plantilla</legend>
        {TEMPLATES.map((template) => (
          <button key={template.id} type="button" disabled={!canEdit} aria-pressed={draft.template === template.id} onClick={() => onChange({ template: template.id })} className={`rounded-2xl border-2 p-2 text-left ${draft.template === template.id ? 'border-primary' : 'border-border/60'}`}>
            <span className={`block p-3 ${template.preview}`} aria-hidden="true">
              <span className="block text-lg font-black leading-none">Tu tienda</span>
              <span className="mt-2 grid grid-cols-3 gap-1">{[0, 1, 2].map((box) => <span key={box} className="block h-10 rounded-[inherit]" style={{ background: draft.primaryColor || data.brand.primaryColor, opacity: 1 - box * 0.25 }} />)}</span>
            </span>
            <span className="mt-2 block text-sm font-bold">{template.name}</span>
            <span className="block text-xs text-muted-foreground">{template.hint}</span>
          </button>
        ))}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre de la tienda" htmlFor="catalog-title"><Input id="catalog-title" maxLength={80} disabled={!canEdit} value={draft.title || ''} placeholder={data.brand.name} onChange={(event) => onChange({ title: event.target.value })} /></Field>
        <Field label="WhatsApp de ventas" htmlFor="catalog-whatsapp"><Input id="catalog-whatsapp" maxLength={30} inputMode="tel" disabled={!canEdit} value={draft.whatsapp || ''} placeholder="8888 8888" onChange={(event) => onChange({ whatsapp: event.target.value })} /></Field>
        <Field label="Frase de portada" htmlFor="catalog-tagline"><Input id="catalog-tagline" maxLength={160} disabled={!canEdit} value={draft.tagline || ''} onChange={(event) => onChange({ tagline: event.target.value })} /></Field>
        <Field label="Aviso arriba de la tienda" htmlFor="catalog-announcement"><Input id="catalog-announcement" maxLength={160} disabled={!canEdit} value={draft.announcement || ''} placeholder="Ej.: Envío gratis este fin de semana" onChange={(event) => onChange({ announcement: event.target.value })} /></Field>
        {colorField('primaryColor', 'Color principal', data.brand.primaryColor)}
        {colorField('accentColor', 'Color de acento', data.brand.accentColor)}
      </div>
      <p className="text-xs text-muted-foreground">El logo sale de la marca de tu empresa.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="outline" size="sm" disabled={!canEdit || uploading}>
          <label className="cursor-pointer"><Upload className="size-4" />{uploading ? 'Subiendo…' : 'Subir foto de portada'}<input type="file" accept="image/*" className="sr-only" disabled={!canEdit || uploading} onChange={(event) => void upload(event.target.files?.[0])} /></label>
        </Button>
        {draft.coverImageUrl && <><Badge variant="secondary">Con portada</Badge><Button type="button" size="sm" variant="ghost" onClick={() => onChange({ coverImageUrl: null })}>Quitar portada</Button></>}
      </div>
    </div>
  );
}

function PaymentsTab({ data, draft, canEdit, onChange }: TabProps) {
  const group = (title: string, children: ReactNode) => <section className="space-y-2"><h3 className="text-sm font-bold">{title}</h3>{children}</section>;
  return (
    <div className="grid gap-5 pb-3 md:grid-cols-2">
      {group('Cómo te pagan', <>
        <Toggle id="catalog-card" label="Tarjeta con tu cuenta de Poket" checked={draft.payByCard} disabled={!canEdit || (!data.card.ready && !draft.payByCard)}
          hint={data.card.ready ? `Lista en ${data.card.currency}. El pedido solo se marca pagado cuando Poket lo confirma.` : `Primero activa Poket en Configuración. ${data.card.reason || ''}`} onChange={(payByCard) => onChange({ payByCard })} />
        <Toggle id="catalog-transfer" label="Transferencia" checked={draft.payByTransfer} disabled={!canEdit} onChange={(payByTransfer) => onChange({ payByTransfer })} />
        {draft.payByTransfer && <Textarea aria-label="Datos para transferir" rows={3} maxLength={500} disabled={!canEdit} value={draft.transferInstructions || ''} placeholder="Banco, número de cuenta y a nombre de quién. Lo verá cualquiera que haga un pedido." onChange={(event) => onChange({ transferInstructions: event.target.value })} />}
        <Toggle id="catalog-ondelivery" label="Al recibir o retirar" checked={draft.payOnDelivery} disabled={!canEdit} onChange={(payOnDelivery) => onChange({ payOnDelivery })} />
        <p className="text-xs text-muted-foreground">Tarjeta, transferencia y la dirección de la tienda solo las cambia un administrador.</p>
      </>)}
      {group('Cómo entregas', <>
        <Toggle id="catalog-pickup" label="Retiro en el local" checked={draft.allowPickup} disabled={!canEdit} onChange={(allowPickup) => onChange({ allowPickup })} />
        <Toggle id="catalog-delivery" label="Envío" hint="Tú coordinas quién lo lleva." checked={draft.allowDelivery} disabled={!canEdit} onChange={(allowDelivery) => onChange({ allowDelivery })} />
        {draft.allowDelivery && <Field label="Costo fijo de envío" htmlFor="catalog-fee"><Input id="catalog-fee" type="number" min="0" step="0.01" disabled={!canEdit} value={String(draft.deliveryFee ?? 0)} onChange={(event) => onChange({ deliveryFee: Number(event.target.value) })}  currencyPrecision/></Field>}
      </>)}
      {group('Precios', <>
        <Field label="Lista de precios" htmlFor="catalog-pricelist" hint="Sin lista se usa el precio de venta del producto.">
          <NativeSelect id="catalog-pricelist" disabled={!canEdit} value={draft.priceListId || ''} onChange={(event) => onChange({ priceListId: event.target.value || null })}>
            <option value="">Precio de venta del producto</option>
            {data.priceLists.map((list) => <option key={list.id} value={list.id}>{list.name}</option>)}
          </NativeSelect>
        </Field>
        <Toggle id="catalog-tax" label="Sumar el IVA al precio" hint="Apágalo si tu precio de venta ya lo incluye. Revisa un producto antes de publicar." checked={draft.addTax} disabled={!canEdit} onChange={(addTax) => onChange({ addTax })} />
      </>)}
      {group('Existencias', <>
        <SingleWarehouseGate isFilter warehouses={data.warehouses} value={draft.warehouseId}>
          <Field label="Bodega que alimenta la tienda" htmlFor="catalog-warehouse">
            <NativeSelect id="catalog-warehouse" disabled={!canEdit} value={draft.warehouseId || ''} onChange={(event) => onChange({ warehouseId: event.target.value || null })}>
              <option value="">Todas las bodegas</option>
              {data.warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}
            </NativeSelect>
          </Field>
        </SingleWarehouseGate>
        <Field label="Qué ve el comprador" htmlFor="catalog-stock">
          <NativeSelect id="catalog-stock" disabled={!canEdit} value={draft.stockDisplay} onChange={(event) => onChange({ stockDisplay: event.target.value as CatalogSettings['stockDisplay'] })}>
            <option value="AVAILABILITY">Disponible, últimas unidades o agotado</option><option value="QUANTITY">Cuántos quedan</option><option value="HIDDEN">No mostrar existencias</option>
          </NativeSelect>
        </Field>
        <Toggle id="catalog-backorder" label="Aceptar pedidos de productos agotados" checked={draft.allowOutOfStock} disabled={!canEdit} onChange={(allowOutOfStock) => onChange({ allowOutOfStock })} />
        <p className="text-xs text-muted-foreground">Un pedido web no aparta inventario: se descuenta al procesar la venta.</p>
      </>)}
    </div>
  );
}

function WebTab({ draft, canEdit, onChanged }: { draft: CatalogSettings; canEdit: boolean; onChanged: (patch: Partial<CatalogSettings>) => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<'replace' | 'revoke' | null>(null);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try { await action(); setConfirming(null); } catch (error) { toast.error(errorMessage(error)); } finally { setBusy(false); }
  };
  const create = () => run(async () => { const result = await digitalCatalogService.createKey(); setKey(result.key); onChanged({ hasApiKey: true, apiKeyPrefix: result.key.slice(0, 12) }); });
  const revoke = () => run(async () => { await digitalCatalogService.revokeKey(); setKey(null); onChanged({ hasApiKey: false, apiKeyPrefix: null }); toast.success('Llave revocada.'); });
  const sample = `# 1) Productos publicados (desde TU servidor, nunca desde el navegador)
curl ${CATALOG_API_URL}/catalog-api/v1/catalog \\
  -H "x-api-key: TU_LLAVE"

# 2) Crear un pedido (usa un Idempotency-Key distinto por pedido)
curl -X POST ${CATALOG_API_URL}/catalog-api/v1/orders \\
  -H "x-api-key: TU_LLAVE" -H "Content-Type: application/json" \\
  -H "Idempotency-Key: pedido-123456" \\
  -d '{"items":[{"productId":"ID","variantId":null,"quantity":1}],
       "customer":{"name":"Ana","phone":"88888888"},
       "fulfillment":"PICKUP","paymentMethod":"ON_DELIVERY"}'

# 3) Consultar el pedido y su pago
curl ${CATALOG_API_URL}/catalog-api/v1/orders/TOKEN_DEL_PEDIDO -H "x-api-key: TU_LLAVE"`;

  return (
    <div className="space-y-4 pb-3">
      <p className="text-sm text-muted-foreground">Si ya tienes tu propia página, tu programador puede mostrar este catálogo y enviar pedidos con una llave. Los precios y totales los calcula NovaHub. Los pedidos con tarjeta devuelven <code>paymentUrl</code> para enviar al comprador a pagar.</p>
      <section className="space-y-2 rounded-2xl border border-border/60 p-4">
        <h3 className="flex items-center gap-2 text-sm font-bold"><KeyRound className="size-4" />Llave de la API</h3>
        <p className="text-sm">{draft.hasApiKey ? <>Activa: <code>{draft.apiKeyPrefix}…</code></> : 'Todavía no hay llave.'}</p>
        {key && (
          <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
            <p className="text-sm font-bold">Cópiala ahora: no se volverá a mostrar.</p>
            <code className="block break-all text-xs">{key}</code>
            <Button type="button" size="sm" variant="outline" onClick={() => void copy(key, 'Llave copiada.')}><Copy className="size-4" />Copiar llave</Button>
          </div>
        )}
        {canEdit && (confirming ? (
          <div className="flex flex-wrap items-center gap-2" role="alert">
            <span className="text-sm">La llave actual dejará de funcionar y tu web se desconectará.</span>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void (confirming === 'replace' ? create() : revoke())}>Sí, continuar</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setConfirming(null)}>Volver</Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={busy} onClick={() => (draft.hasApiKey ? setConfirming('replace') : void create())}>{draft.hasApiKey ? 'Reemplazar llave' : 'Crear llave'}</Button>
            {draft.hasApiKey && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setConfirming('revoke')}>Revocar</Button>}
          </div>
        ))}
      </section>
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold">Ejemplo para tu programador</h3><Button type="button" size="sm" variant="outline" onClick={() => void copy(sample, 'Ejemplo copiado.')}><Copy className="size-4" />Copiar</Button></div>
        <pre className="overflow-x-auto rounded-xl bg-muted p-3 text-xs"><code>{sample}</code></pre>
      </section>
    </div>
  );
}
