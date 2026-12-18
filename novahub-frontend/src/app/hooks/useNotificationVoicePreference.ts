import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../contexts/AuthContext';
import { useEnabledTenantFeatures } from './useEnabledTenantFeatures';
import { getUserViewPreferences, saveUserViewPreferences } from '../services/user-view-preferences.service';
import { normalizeNotificationVoiceMode, type NotificationVoiceMode } from '../utils/notificationVoice';

const VIEW_KEY = 'notifications.voice';

/** Voz de las notificaciones: preferencia personal de cada usuario (no de la sucursal ni de la empresa). */
export function useNotificationVoicePreference() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = user?.clientTenantId || user?.tenantId;
  const speaksDinico = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const queryKey = ['user-preferences', 'notification-voice', tenantId, user?.id] as const;
  const query = useQuery({
    queryKey,
    queryFn: () => getUserViewPreferences(VIEW_KEY, 'personal'),
    enabled: Boolean(tenantId && user?.id),
    staleTime: 60_000,
    retry: false,
  });
  const saved = query.data?.preferences?.notificationVoiceMode;
  // Sin preferencia guardada, las empresas con formularios DINICO siguen escuchando la voz como hasta ahora.
  const mode: NotificationVoiceMode = saved ? normalizeNotificationVoiceMode(saved) : speaksDinico ? 'BASIC' : 'CHIME';
  const save = async (next: NotificationVoiceMode) => {
    const result = await saveUserViewPreferences(VIEW_KEY, 'personal', { notificationVoiceMode: next });
    queryClient.setQueryData(queryKey, result);
  };
  return { mode, save, isLoading: query.isLoading, isError: query.isError, refetch: query.refetch };
}
