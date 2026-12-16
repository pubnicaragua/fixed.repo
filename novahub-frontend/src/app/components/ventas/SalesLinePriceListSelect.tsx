import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { customerAvailableListsService, priceListsService, type PriceList } from '../../services/price-lists.service';
import { formatCurrencyAmount } from '../../utils/currency';
import { cn } from '../ui/utils';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { filterAllowedPriceLists } from '../../utils/permissions';
import { getCatalogUnitPrice, getSalesLinePriceListId, getSalesUnitPrice, hasConfiguredSalesPriceListPrice, hasSalesProductPriceListConflict, resolveVariantPrice, sameSalesId, unwrapSalesPriceListMatrix } from '../../utils/salesPriceList';


interface SalesLinePriceListSelectProps {
  customerId?: string | null;
  destinationPriceId?: string | null;
  destinationSnapshot?: string | null;
  agreedUnitPrice?: number;
  productId?: string | null;
  variantId?: string | null;
  productCode?: string | null;
  productName?: string | null;
  itemType?: string | null;
  value?: string | null;
  defaultPriceListId?: string | null;
  /** Precio base del catálogo, usado únicamente como respaldo de Minorista mientras se sincroniza la matriz. */
  fallbackPrice?: number;
  currency?: string;
  exchangeRate?: number;
  disabled?: boolean;
  className?: string;
  labelLayout?: 'inline' | 'stacked';
  labelText?: string;
  /** Líneas del documento para impedir repetir producto+lista desde cualquier orden de selección. */
  lineItems?: Array<{ productId?: string | null; variantId?: string | null; priceListId?: string | null; destinationPriceId?: string | null; itemType?: string | null }>;
  lineIndex?: number;
  /** Documentos nuevos de venta: permite fijar la lista del cliente cuando la empresa lo tiene activo. */
  lockToCustomerList?: boolean;
  onChange: (priceListId: string, result: { unitPrice?: number; priceMissing: boolean; destinationPriceId?: string | null; destinationSnapshot?: string | null }, source?: 'initial' | 'user') => void;
}

/** Selector compacto para elegir la tarifa comercial de una línea y devolver su precio bloqueado. */
export function SalesLinePriceListSelect({ customerId, destinationPriceId, destinationSnapshot, agreedUnitPrice, productId, variantId, productCode, productName, itemType, value, defaultPriceListId, fallbackPrice, currency = 'NIO', exchangeRate = 1, disabled, lineItems = [], lineIndex = -1, lockToCustomerList = false, className, labelLayout = 'inline', labelText = 'Tipo de precio', onChange }: SalesLinePriceListSelectProps) {
  const { user, canPerform } = useAuth();
  const lockFeature = useEnabledTenantFeatures().has('SALES_LOCK_CUSTOMER_PRICE_LIST');
  const isService = String(itemType || '').toUpperCase() === 'SERVICE';
  const destinationQuery = useQuery({
    queryKey: ['sales', 'price-lists', 'destinations', user?.tenantId, customerId, productId, variantId || ''],
    queryFn: ({ signal }) => priceListsService.getDestinationPrices({
      customerId: String(customerId), productId: String(productId), variantId: variantId || undefined,
    }, signal),
    enabled: Boolean(user?.tenantId && lockFeature && lockToCustomerList && customerId && productId && !isService
      && !disabled && canPerform('SALES_PRICE_LISTS', 'view')),
  });
  const destinationOptions = destinationQuery.data?.prices || [];
  const destinationListId = destinationQuery.data?.priceListId;

  const query = useQuery({
    queryKey: ['sales', 'price-lists', 'matrix', user?.tenantId || 'anonymous'],
    queryFn: ({ signal }) => priceListsService.getMatrix(signal),
    enabled: Boolean(user?.tenantId) && canPerform('SALES_PRICE_LISTS', 'view') && !isService,
    staleTime: 60_000,
  });
  const serviceQuery = useQuery({
    queryKey: ['sales', 'price-lists', 'services', user?.tenantId || 'anonymous'],
    queryFn: ({ signal }) => priceListsService.getServiceMatrix(signal),
    enabled: Boolean(user?.tenantId) && Boolean(productId) && canPerform('SALES_PRICE_LISTS', 'view') && isService,
    staleTime: 60_000,
  });

  const matrix = useMemo(() => {
    return unwrapSalesPriceListMatrix(query.data);
  }, [query.data]);
  const serviceMatrix = (serviceQuery.data as any)?.data || serviceQuery.data;

  const allLists = useMemo<PriceList[]>(() => (
    isService
      ? (Array.isArray(serviceMatrix?.lists) ? serviceMatrix.lists as PriceList[] : [])
      : (Array.isArray(matrix?.lists) ? matrix.lists as PriceList[] : [])
  ), [isService, matrix.lists, serviceMatrix]);
  // Con la lista del cliente activa solo se ofrecen las suyas, las que no tienen clientes y la ya guardada en la línea.
  const availableQuery = useQuery({
    queryKey: ['sales', 'price-lists', 'customer-available', user?.tenantId, customerId],
    queryFn: ({ signal }) => customerAvailableListsService.get(String(customerId), signal),
    enabled: Boolean(user?.tenantId && lockFeature && lockToCustomerList && customerId) && !disabled && canPerform('SALES_PRICE_LISTS', 'view'),
    staleTime: 60_000,
  });
  const availableIds = availableQuery.data?.ids;
  const lists = useMemo(() => filterAllowedPriceLists(allLists, user)
    .filter((list: any) => !availableIds || availableIds.includes(list.id) || sameSalesId(list.id, value)), [allLists, user, availableIds, value]);
  const visibleListIds = useMemo(() => new Set(lists.map((list: any) => list.id)), [lists]);
  const matrixItems = useMemo(
    () => (isService
      ? (Array.isArray(serviceMatrix?.items) ? serviceMatrix.items : [])
      : matrix.items).filter((item: any) => visibleListIds.has(item.priceListId)),
    [isService, matrix.items, serviceMatrix, visibleListIds],
  );
  const matrixProducts = isService
    ? (Array.isArray(serviceMatrix?.services) ? serviceMatrix.services : [])
    : matrix.products;
  const matrixProduct = matrixProducts.find((product: any) =>
    sameSalesId(product.code, productCode) || sameSalesId(product.id, productId),
  ) || matrixProducts.find((product: any) =>
    String(product.name || '').trim().toLowerCase() === String(productName || '').trim().toLowerCase(),
  );

  const inheritedPriceListId = lists.some((list: any) => sameSalesId(list.id, defaultPriceListId))
    ? defaultPriceListId
    : lists.find((list: any) => list.isDefault)?.id || lists[0]?.id || '';
  const blockedPriceListIds = useMemo(() => new Set(
    lineItems
      .filter((line, index) => index !== lineIndex
        && !line.destinationPriceId
        && String(line?.itemType || '').toUpperCase() !== 'SERVICE'
        && sameSalesId(line?.productId, productId)
        && String(line?.variantId || '') === String(variantId || ''))
      .map((line) => getSalesLinePriceListId(line, inheritedPriceListId))
      .filter(Boolean)
      .map((id) => String(id)),
  ), [lineItems, lineIndex, productId, variantId, inheritedPriceListId]);

  // Lista resuelta: la asignada al item, la de la orden, la default o la primera.
  // Si la lista heredada ya está ocupada por el mismo producto, se elige una
  // alternativa libre; nunca se aplica silenciosamente el par duplicado.
  const requestedListId = value || defaultPriceListId || '';
  const preferredListId = lists.some((list: any) => sameSalesId(list.id, requestedListId))
    ? requestedListId
    : inheritedPriceListId;
  const keepsExistingValue = Boolean(
    value
    && lists.some((list: any) => sameSalesId(list.id, value))
    && !blockedPriceListIds.has(String(value)),
  );
  // Lista fija del cliente: solo si tiene precio para el producto y no repite una línea.
  // Con varias listas disponibles se puede elegir; solo se fija cuando hay una.
  const singleList = !availableIds || lists.length <= 1;
  const offeredDestinationListId = singleList && lockFeature && !disabled && destinationOptions.length ? destinationListId : null;
  const lockedListId = offeredDestinationListId || (singleList && lockFeature && lockToCustomerList && !disabled && defaultPriceListId
    && lists.some((list: any) => sameSalesId(list.id, defaultPriceListId))
    && !blockedPriceListIds.has(String(defaultPriceListId))
    && hasConfiguredSalesPriceListPrice(matrixItems, String(defaultPriceListId), [productId, matrixProduct?.id], variantId)
    ? String(defaultPriceListId)
    : '');
  const resolvedListId = destinationPriceId && value ? value : lockedListId ? lockedListId : keepsExistingValue
    ? String(value)
    : !blockedPriceListIds.has(String(preferredListId))
      ? preferredListId
      : lists.find((list: any) => !blockedPriceListIds.has(String(list.id)))?.id || '';

  const hasConfiguredListPrice = (priceListId: string) => hasConfiguredSalesPriceListPrice(
    matrixItems,
    priceListId,
    [productId, matrixProduct?.id],
    variantId,
  );
  const selectedListHasConfiguredPrice = Boolean(resolvedListId && hasConfiguredListPrice(resolvedListId));

  /** Calcula el precio para un producto/variant+lista dados */
  const calcPrice = (priceListId: string, pid: string | null | undefined): { unitPrice?: number; priceMissing: boolean } => {
    if (!pid) return { priceMissing: false };
    if (!hasConfiguredListPrice(priceListId)) return { unitPrice: 0, priceMissing: true };

    if (variantId) {
      const resolved = resolveVariantPrice(matrixItems, priceListId, matrixProduct?.id || pid, variantId, true);
      if (resolved) {
        const unitPrice = getSalesUnitPrice(resolved, currency, exchangeRate);
        if (unitPrice !== undefined) return { unitPrice, priceMissing: false };
      }
    }

    const matchedProduct = matrixProduct || matrixProducts.find((product: any) => sameSalesId(product.id, pid));
    const matrixProductId = matchedProduct?.id;
    const entry = matrixItems.find((item: any) => {
      if (!sameSalesId(item.priceListId, priceListId)) return false;
      const itemProductId = item.productId ?? item.product?.id;
      return (sameSalesId(itemProductId, pid) || sameSalesId(itemProductId, matrixProductId)) && (!item.variantId || item.variantId === null);
    });
    if (!entry) {
      const selectedList = lists.find((list: any) => sameSalesId(list.id, priceListId));
      const canUseRetailFallback = !isService && (
        String(selectedList?.code || '').toUpperCase() === 'RETAIL'
        || String(selectedList?.name || '').trim().toLowerCase() === 'minorista'
      );
      const catalogFallbackPrice = Number(matchedProduct?.salePrice ?? fallbackPrice);
      if (canUseRetailFallback && catalogFallbackPrice > 0) {
        const unitPrice = getCatalogUnitPrice(matchedProduct ?? { salePrice: fallbackPrice }, currency, exchangeRate);
        return { unitPrice, priceMissing: false };
      }
      return { unitPrice: 0, priceMissing: true };
    }

    const unitPrice = getSalesUnitPrice(entry, currency, exchangeRate);
    if (unitPrice === undefined) return { unitPrice: 0, priceMissing: true };
    return { unitPrice, priceMissing: false };
  };

  // Solo notificar el precio inicial cuando la matriz carga por primera vez
  const initialAppliedRef = useRef<string>('');
  const latestOnChange = useRef(onChange);
  useEffect(() => {
    latestOnChange.current = onChange;
  });

  useEffect(() => {
    const isPriceQuerySuccess = isService ? serviceQuery.isSuccess : query.isSuccess;
    if (destinationPriceId || availableQuery.isLoading || !isPriceQuerySuccess || !lists.length || !productId || !resolvedListId) return;
    if (!hasConfiguredListPrice(resolvedListId)) return;

    const configuredEntry = matrixItems.find((item: any) => {
      const itemVariantId = item.variantId ?? item.variant?.id;
      return sameSalesId(item.priceListId, resolvedListId)
        && (sameSalesId(item.productId ?? item.product?.id, productId) || sameSalesId(item.productId ?? item.product?.id, matrixProduct?.id))
        && (sameSalesId(itemVariantId, variantId) || itemVariantId === null || itemVariantId === undefined || itemVariantId === '');
    });
    const key = `${customerId || ''}_${productId}_${variantId || ''}_${resolvedListId}_${currency}_${Math.round((exchangeRate || 1) * 10000)}_${configuredEntry?.price ?? ''}_${configuredEntry?.basePrice ?? ''}_${matrixProduct?.salePrice ?? ''}`;
    if (initialAppliedRef.current === key) return;
    initialAppliedRef.current = key;

    const result = calcPrice(resolvedListId, productId);
    latestOnChange.current(resolvedListId, result, 'initial');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query.isSuccess, serviceQuery.isSuccess, lists.length, matrix, matrixItems, matrixProduct, serviceMatrix, productId, variantId, resolvedListId, currency, exchangeRate, isService, destinationPriceId, customerId, availableQuery.isLoading]);

  /** Cuando el usuario elige explícitamente un tipo de precio */
  const handleUserSelect = (priceListId: string) => {
    if (!hasConfiguredListPrice(priceListId)) return;
    if (hasSalesProductPriceListConflict(lineItems, productId, priceListId, lineIndex, inheritedPriceListId, variantId)) return;
    const result = calcPrice(priceListId, productId);
    latestOnChange.current(priceListId, { ...result, destinationPriceId: null, destinationSnapshot: null }, 'user');
  };

  const destinationUnitPrice = (price: { price: number | string; currency: string }) => {
    const amount = Number(price.price);
    if (price.currency === currency) return amount;
    const rate = Number(exchangeRate) > 0 ? Number(exchangeRate) : 1;
    return Math.round((currency === 'USD' ? amount / rate : amount * rate) * 100) / 100;
  };
  const handleDestinationSelect = (id: string) => {
    if (!destinationListId) return;
    if (id === 'regular') {
      handleUserSelect(destinationListId);
      return;
    }
    const price = destinationOptions.find((option) => option.id === id);
    if (!price || hasSalesProductPriceListConflict(lineItems, productId, destinationListId, lineIndex, inheritedPriceListId, variantId, id)) return;
    latestOnChange.current(destinationListId, {
      unitPrice: destinationUnitPrice(price), priceMissing: false,
      destinationPriceId: id, destinationSnapshot: price.destination,
    }, 'user');
  };

  const isStacked = labelLayout === 'stacked';
  return (
    <div className={cn(isStacked ? 'w-full min-w-0 space-y-1' : 'w-[7rem] min-w-0 shrink-0 space-y-1', className)}>
      {isStacked && <span className="block truncate text-[9px] font-black uppercase tracking-[0.14em] text-muted-foreground">{labelText}</span>}
      <Select value={resolvedListId || ''} onValueChange={handleUserSelect} disabled={disabled || Boolean(lockedListId) || (isService ? serviceQuery.isLoading : query.isLoading) || !lists.length}>
        <SelectTrigger className={cn('min-w-0 truncate px-2 text-[9px]', isStacked ? 'h-8 w-full' : 'h-7 w-[7rem]')} aria-label={labelText}>
          <SelectValue placeholder={labelText} />
        </SelectTrigger>
        <SelectContent>
          {lists.map((list) => {
            const blocked = blockedPriceListIds.has(String(list.id)) && !sameSalesId(list.id, resolvedListId);
            const configured = hasConfiguredListPrice(list.id);
            return <SelectItem key={list.id} value={list.id} className={!configured ? 'text-muted-foreground opacity-50' : undefined} disabled={blocked || !configured}>
              {list.name}{blocked ? ' · Ya utilizada para este producto' : !configured ? ' · Sin precio configurado' : ''}
            </SelectItem>;
          })}
        </SelectContent>
      </Select>
      {lockFeature && lockToCustomerList && destinationOptions.length > 0 && (
        <Select value={destinationPriceId || 'regular'} onValueChange={handleDestinationSelect} disabled={disabled}>
          <SelectTrigger className="h-8 w-full min-w-0 truncate px-2 text-xs" aria-label="Variante de precio">
            <SelectValue placeholder="Variante de precio" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="regular" disabled={blockedPriceListIds.has(String(destinationListId)) || !selectedListHasConfiguredPrice}>
              Precio habitual
            </SelectItem>
            {destinationPriceId && !destinationOptions.some((option) => option.id === destinationPriceId) && (
              <SelectItem value={destinationPriceId} disabled>{destinationSnapshot || 'Precio acordado'}</SelectItem>
            )}
            {destinationOptions.map((price) => (
              <SelectItem key={price.id} value={price.id} disabled={hasSalesProductPriceListConflict(lineItems, productId, destinationListId, lineIndex, inheritedPriceListId, variantId, price.id)}>
                {price.id === destinationPriceId ? destinationSnapshot || price.destination : price.destination} · {formatCurrencyAmount(price.id === destinationPriceId && agreedUnitPrice !== undefined ? agreedUnitPrice : destinationUnitPrice(price), currency)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {lockFeature && destinationPriceId && destinationSnapshot && !destinationOptions.length && (
        <span className="block break-words text-xs text-muted-foreground">{destinationSnapshot}</span>
      )}
      {!destinationPriceId && productId && resolvedListId && !selectedListHasConfiguredPrice && <span role="status" className="block max-w-full break-words text-[9px] leading-3 text-muted-foreground">Sin precio configurado en esta lista</span>}
    </div>
  );
}

export function PriceMissingBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-black uppercase text-rose-500 bg-rose-500/10 border border-rose-500/20", className)}>
      <AlertTriangle className="size-3 shrink-0" />
      Sin precio configurado en esta lista
    </span>
  );
}
