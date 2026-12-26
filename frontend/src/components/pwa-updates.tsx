import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';

const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Registers the service worker and shows two small notices:
 * one when the app is ready to work offline, one when a new version is waiting.
 */
export function PwaUpdates() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Check for a new service worker while the app stays open.
      window.setInterval(() => {
        if (registration.active) void registration.update();
      }, CHECK_EVERY_MS);
    },
  });

  if (!offlineReady && !needRefresh) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-3 z-[80] mx-auto flex max-w-md flex-col gap-2 rounded-xl border bg-card p-3 shadow-lg sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex items-start gap-2 text-sm">
        {needRefresh ? (
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        ) : (
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        )}
        <span>
          {needRefresh
            ? 'A new version of DukaanHub is ready. Reload to use it.'
            : 'DukaanHub is saved for offline use. Pages you open now stay available without a network.'}
        </span>
      </p>
      <div className="flex shrink-0 justify-end gap-2">
        {needRefresh ? (
          <Button size="sm" onClick={() => void updateServiceWorker(true)}>
            Reload
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setNeedRefresh(false);
            setOfflineReady(false);
          }}
        >
          Close
        </Button>
      </div>
    </div>
  );
}
