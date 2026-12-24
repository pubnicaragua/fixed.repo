import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Link2, Loader2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { api, getApiErrorMessage } from '../../services/api';
import { AccountLinkSwitchCard, useAccountLinkSettings } from '../contabilidad/AccountLinking';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Combobox } from '../ui/Combobox';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';

type Field = 'income' | 'cogs' | 'inventory';
type Product = { id: string; code: string; name: string; type: string; incomeAccountId: string | null; cogsAccountId: string | null; inventoryAccountId: string | null };
type Data = { products: Product[]; options: Record<Field, Array<{ id: string; code: string; name: string }>> };

const FIELDS: Array<{ field: Field; column: 'incomeAccountId' | 'cogsAccountId' | 'inventoryAccountId'; label: string }> = [
  { field: 'income', column: 'incomeAccountId', label: 'Ingreso por venta' },
  { field: 'cogs', column: 'cogsAccountId', label: 'Costo de venta' },
  { field: 'inventory', column: 'inventoryAccountId', label: 'Inventario' },
];
const PAGE = 20;

/** Un servicio no lleva cuenta de inventario. */
const fieldsOf = (product: Product) => FIELDS.filter((entry) => product.type !== 'SERVICE' || entry.field !== 'inventory');
const isPending = (product: Product) => fieldsOf(product).some((entry) => !product[entry.column]);

export function ProductAccountsPanel() {
  const { user, canPerform } = useAuth();
  const canEdit = canPerform('INVENTORY_CONFIG', 'edit');
  const enabled = useAccountLinkSettings().query.data?.products === true;
  const queryClient = useQueryClient();
  const queryKey = ['account-links', 'products', user?.tenantId];
  const query = useQuery({ queryKey, queryFn: () => api.get<Data>('/account-links/products'), enabled });
  const [search, setSearch] = useState('');
  const [onlyPending, setOnlyPending] = useState(false);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  const products = useMemo(() => query.data?.products || [], [query.data]);
  const pending = products.filter(isPending).length;
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => (!onlyPending || isPending(product))
      && (!term || `${product.code} ${product.name}`.toLowerCase().includes(term)));
  }, [products, search, onlyPending]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);

  const save = async (product: Product, field: Field, accountId: string) => {
    setBusy(product.id);
    try {
      await api.put(`/account-links/products/${product.id}`, { [field]: accountId || null });
      await queryClient.invalidateQueries({ queryKey });
      toast.success(accountId ? 'Cuenta vinculada.' : 'Cuenta desvinculada.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo vincular la cuenta.'));
    } finally {
      setBusy(null);
    }
  };

  const linkPending = async () => {
    setBusy('pending');
    try {
      const result = await api.post<{ products: number; accountsCreated: number }>('/account-links/products/link-pending', {});
      await queryClient.invalidateQueries({ queryKey });
      toast.success(`Productos vinculados. Cuentas creadas: ${result.accountsCreated}.`);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudieron vincular los productos.'));
    } finally {
      setBusy(null);
    }
  };

  return <div className="min-w-0 space-y-4">
    <AccountLinkSwitchCard kind="products" disabled={!canEdit} />

    {enabled && query.isPending && <Card className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Cargando productos…</Card>}
    {enabled && query.isError && <Card role="alert" className="p-5 text-sm text-destructive">{getApiErrorMessage(query.error, 'No se pudieron cargar los productos.')}</Card>}

    {enabled && query.data && <>
      <Card className="flex flex-col gap-3 rounded-2xl p-4 md:flex-row md:items-center md:justify-between">
        <Input aria-label="Buscar producto" className="max-w-full md:max-w-sm" placeholder="Buscar por código o nombre" value={search}
          onChange={(event) => { setSearch(event.target.value); setPage(0); }} />
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <Switch id="product-accounts-pending" checked={onlyPending} onCheckedChange={(value) => { setOnlyPending(value); setPage(0); }} />
            <Label htmlFor="product-accounts-pending" className="text-sm">Solo pendientes ({pending})</Label>
          </div>
          <Button disabled={!canEdit || busy !== null || pending === 0} onClick={() => void linkPending()}>
            {busy === 'pending' ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} Vincular y crear pendientes
          </Button>
        </div>
      </Card>

      {filtered.length === 0 && <Card className="p-8 text-center text-sm text-muted-foreground">No hay productos que mostrar.</Card>}

      {filtered.slice(current * PAGE, (current + 1) * PAGE).map((product) => <Card key={product.id} className="grid grid-cols-1 gap-3 rounded-2xl p-4 lg:grid-cols-[minmax(0,1.2fr)_repeat(3,minmax(0,1fr))] lg:items-start">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold">{product.name}</p>
          <p className="text-xs text-muted-foreground">Código {product.code}{product.type === 'SERVICE' ? ' · Servicio' : ''}</p>
          {isPending(product) && <Badge variant="outline" className="mt-1 border-warning/20 bg-warning/10 text-warning">Pendiente</Badge>}
        </div>
        {FIELDS.map((entry) => <div key={entry.field} className="min-w-0 space-y-1">
          <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">{entry.label}</p>
          {fieldsOf(product).includes(entry)
            ? <Combobox ariaLabel={`${entry.label} de ${product.name}`} value={product[entry.column] || ''} disabled={!canEdit || busy !== null}
              onChange={(value) => void save(product, entry.field, value)} placeholder="Sin vincular" emptyMessage="No hay cuentas: revisa la Configuración contable."
              options={[{ label: 'Sin vincular', value: '' }, ...query.data.options[entry.field].map((account) => ({ label: `${account.code} — ${account.name}`, value: account.id }))]} />
            : <p className="text-sm text-muted-foreground">No aplica</p>}
        </div>)}
      </Card>)}

      {pages > 1 && <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
        <span className="text-muted-foreground">Página {current + 1} de {pages}</span>
        <Button variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>Anterior</Button>
        <Button variant="outline" size="sm" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Siguiente</Button>
      </div>}
    </>}
  </div>;
}
