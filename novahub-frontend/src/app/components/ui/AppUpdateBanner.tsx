import { useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from './button';
import { clearClientCaches } from '../../utils/chunk-recovery';
import { getAvailableBuildId, startVersionWatcher, subscribeAvailableBuild } from '../../utils/app-version';

/**
 * Avisa cuando se publicó una versión nueva de NovaHub mientras esta pestaña seguía abierta.
 * Una pestaña con la versión anterior puede fallar al abrir pantallas que aún no había cargado (los módulos
 * viejos desaparecen con cada despliegue): actualizar a tiempo evita ese error.
 */
export function AppUpdateBanner() {
  const availableBuildId = useSyncExternalStore(subscribeAvailableBuild, getAvailableBuildId, () => null);
  const [updating, setUpdating] = useState(false);

  if (!availableBuildId) return null;

  const handleUpdate = async () => {
    setUpdating(true);
    // Se conserva el service worker (su suscripción push); solo se descarta lo que pudiera servir el documento viejo.
    await clearClientCaches({ unregisterWorkers: false });
    window.location.reload();
  };

  return (
    // Notificación flotante sin botón de cerrar: permanece hasta actualizar.
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-[100] flex w-[min(20rem,calc(100vw-2rem))] items-center gap-3 rounded-2xl border border-primary/30 bg-card p-3 shadow-xl"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
        <RefreshCw className="size-4 text-primary" aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-sm font-bold text-foreground">Nueva versión disponible</p>
      <Button size="sm" className="h-8 shrink-0 px-3 text-xs" onClick={() => void handleUpdate()} disabled={updating}>
        {updating ? 'Actualizando…' : 'Actualizar'}
      </Button>
    </div>
  );
}

export function AppUpdateWatcher() {
  useEffect(() => startVersionWatcher(), []);
  return null;
}
