import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const DISMISS_KEY = 'dukaanhub-install-dismissed';

/**
 * Shows an install bar when the browser offers to install DukaanHub as an app.
 * Hidden when the app already runs in standalone mode or the person dismissed it.
 */
export function InstallPrompt() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) return;
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      // Storage can be blocked. The prompt still works without it.
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setVisible(false);
      setPromptEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!visible || !promptEvent) return null;

  const install = async () => {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') setVisible(false);
    setPromptEvent(null);
  };

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // Ignore blocked storage.
    }
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="Install app"
      className="flex items-center justify-between gap-3 border-b bg-primary px-4 py-2 text-sm text-primary-foreground"
    >
      <p className="flex min-w-0 items-center gap-2">
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">Install DukaanHub on this device for quick access, even on slow networks.</span>
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <Button size="sm" variant="secondary" onClick={() => void install()}>
          Install
        </Button>
        <button
          type="button"
          aria-label="Dismiss install prompt"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-primary-foreground/15"
          onClick={dismiss}
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
