import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { salesGeneralSettingsService } from '../services/ventas.service';

export const salesGeneralSettingsQueryKey = (tenantId: string | undefined) =>
  ['sales', 'general-settings', tenantId] as const;

export function useSalesGeneralSettings() {
  const { user } = useAuth();
  const tenantId = user?.clientTenantId || user?.tenantId;

  return useQuery({
    queryKey: salesGeneralSettingsQueryKey(tenantId),
    queryFn: () => salesGeneralSettingsService.get(),
    enabled: Boolean(tenantId),
    staleTime: 30_000,
    retry: false,
  });
}
