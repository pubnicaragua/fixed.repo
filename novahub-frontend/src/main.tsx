import * as Sentry from '@sentry/react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClientProvider } from '@tanstack/react-query';
import App from './app/App.tsx';
import './styles/index.css';
import { startSessionRenewal } from './app/services/session-renewal';
import { queryClient } from './app/services/query-client';
import { toast } from 'sonner';
import { clearClientCaches, flushPendingChunkIncident, watchStaleModuleErrors } from './app/utils/chunk-recovery';
import { reportChunkLoadIncident } from './app/utils/chunk-telemetry';
import { AuthProvider } from './app/contexts/AuthContext';

Sentry.init({
  dsn:
    import.meta.env.VITE_SENTRY_DSN ||
    'https://e8777c5efd3a5c6531d70483c75a508b@o4511838597611520.ingest.us.sentry.io/4511838767939584',
  enabled: import.meta.env.VITE_E2E_DISABLE_SENTRY !== '1',
  environment: import.meta.env.MODE || 'development',
  release: __NOVAHUB_BUILD_ID__,
  integrations: [
    Sentry.browserTracingIntegration(),
    Sentry.replayIntegration(),
    // send console.log, console.warn, and console.error calls as logs to Sentry
    Sentry.consoleLoggingIntegration({ levels: ['log', 'warn', 'error'] }),
  ],
  // Enable logs to be sent to Sentry
  enableLogs: true,
  // Tracing
  tracesSampleRate: parseFloat(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE || (import.meta.env.MODE === 'production' ? '0.1' : '1.0')),
  // Set 'tracePropagationTargets' to control for which URLs distributed tracing should be enabled
  tracePropagationTargets: ['localhost', /\/api/],
  // Session Replay
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
});

flushPendingChunkIncident(reportChunkLoadIncident);

// Descargas y demás acciones que cargan su módulo al hacer clic: en una pestaña anterior al último despliegue fallan
// hasta recargar.
watchStaleModuleErrors(() => {
  toast.warning('Actualiza NovaHub para continuar', {
    id: 'novahub-stale-module',
    description: 'No se pudo cargar una parte de la aplicación, normalmente porque se publicó una versión nueva. Guarda tus cambios, actualiza y vuelve a intentarlo.',
    duration: Infinity,
    action: {
      label: 'Actualizar',
      onClick: () => void clearClientCaches({ unregisterWorkers: false }).then(() => window.location.reload()),
    },
  });
});

// Test trigger: visit /?sentry-test to send a metric + force a captured error
if (new URLSearchParams(window.location.search).has('sentry-test')) {
  const g = globalThis as typeof globalThis & { myUndefinedFunction?: () => void };
  Sentry.metrics.count('test_counter', 1);
  (g.myUndefinedFunction as () => void)();
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const serviceWorkerUrl = `/sw.js?v=${encodeURIComponent(__NOVAHUB_BUILD_ID__)}`;
    navigator.serviceWorker.register(serviceWorkerUrl, { updateViaCache: 'none' }).catch((error) => {
      console.warn('NovaHub offline shell unavailable', error);
    });
  });
}

startSessionRenewal();

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>
);
