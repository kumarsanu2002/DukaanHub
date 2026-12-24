import { useEffect, useRef, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  browserAlertState,
  enableBrowserAlerts,
  subscribeToPush,
  type BrowserAlertState,
} from '@/lib/browser-alerts';

const DISMISS_KEY = 'dukaanhub-order-alerts-dismissed';

function readDismissed() {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Dashboard banner that asks the owner to allow browser notifications for new
 * orders. Once allowed, the dashboard shows a system alert for each order and
 * the browser subscribes to push when the server has VAPID keys.
 */
export function OrderAlertsBanner() {
  const [state, setState] = useState<BrowserAlertState>(() => browserAlertState());
  const [dismissed, setDismissed] = useState(readDismissed);
  const [busy, setBusy] = useState(false);
  const pushRefreshed = useRef(false);

  useEffect(() => {
    // Permission may already be granted from a previous visit. Refresh the push
    // subscription quietly; this never shows a prompt.
    if (state === 'granted' && !pushRefreshed.current) {
      pushRefreshed.current = true;
      void subscribeToPush();
    }
  }, [state]);

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore blocked storage.
    }
    setDismissed(true);
  };

  const enable = async () => {
    setBusy(true);
    try {
      const result = await enableBrowserAlerts();
      if (result.permission === 'granted') pushRefreshed.current = true;
      setState(result.permission);
      if (result.permission === 'granted') {
        toast.success(
          result.push === 'subscribed'
            ? 'Browser alerts are on, even when the dashboard is closed'
            : 'Browser alerts are on while the dashboard is open',
        );
      } else if (result.permission === 'denied') {
        toast.error('Notifications are blocked in the browser');
      } else if (result.permission === 'default') {
        toast.error('Browser alerts were not allowed');
      } else {
        toast.error('This browser cannot show notifications');
      }
    } finally {
      setBusy(false);
    }
  };

  if (state === 'unsupported' || state === 'granted' || dismissed) return null;

  return (
    <div
      role="region"
      aria-label="Order alerts"
      className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.04] p-4"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <BellRing className="h-4 w-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">
          {state === 'denied' ? 'Browser alerts are blocked' : 'Get a browser alert for each new order'}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {state === 'denied'
            ? 'Allow notifications for DukaanHub in your browser settings, then reload this page.'
            : 'Allow notifications in this browser. You will get an alert each time a customer places an order.'}
        </p>
      </div>
      {state === 'default' ? (
        <Button size="sm" isLoading={busy} onClick={() => void enable()}>
          Turn on alerts
        </Button>
      ) : null}
      <button
        type="button"
        aria-label="Hide order alert prompt"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        onClick={dismiss}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
