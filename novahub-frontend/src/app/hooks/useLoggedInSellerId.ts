import { useAuth } from '../contexts/AuthContext';
import { salesSellersService } from '../services/sales-sellers.service';
import { isEnterpriseModuleInFamily } from '../constants/enterpriseModules';
import { getLoggedInSellerEmployeeId } from '../utils/salesSeller';
import { useTenantQuery } from './useTenantQuery';

/**
 * Vendedor que los selects de Ventas preseleccionan para el usuario de la sesión:
 * sin Recursos Humanos, el vinculado en Ventas → Vendedores; si no, su ficha de empleado vendedor.
 */
export function useLoggedInSellerId(): string {
  const { user, canPerform } = useAuth();
  const hrSellerDirectory = Array.isArray(user?.enabledModules)
    && user.enabledModules.some((module: string) => isEnterpriseModuleInFamily(module, 'HR'));
  const canSell = ['SALES_QUOTES', 'SALES_ORDERS', 'SALES_INVOICES', 'SALES_CREDIT_NOTES', 'RETAIL_POS'].some((module) => canPerform(module, 'view'));
  const linked = useTenantQuery(['sales', 'linked-seller', user?.id || ''], (signal) => salesSellersService.getLinked(signal), {
    enabled: Boolean(user?.id) && !hrSellerDirectory && canSell,
    retry: 0,
  });
  return (!hrSellerDirectory && linked.data?.sellerId) || getLoggedInSellerEmployeeId(user);
}
