import { useEffect, useState } from 'react';

const DISMISS_KEY = 'tavlo_install_dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export default function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isIos, setIsIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone || localStorage.getItem(DISMISS_KEY) === 'true') return;

    const ua = window.navigator.userAgent.toLowerCase();
    if (/iphone|ipad|ipod/.test(ua) && /safari/.test(ua) && !/crios|fxios/.test(ua)) {
      setIsIos(true);
      setShow(true);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShow(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, 'true');
    setShow(false);
  };

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-xl border border-zinc-700 bg-zinc-900/95 p-4 text-zinc-100 shadow-lg backdrop-blur">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">Install Tavlo</p>
          <p className="mt-1 text-sm text-zinc-300">
            {isIos
              ? 'Tap Share in Safari, then Add to Home Screen.'
              : 'Add Tavlo to your home screen for full-screen access.'}
          </p>
        </div>
        <button type="button" onClick={dismiss} className="text-sm text-zinc-400 hover:text-white">
          ✕
        </button>
      </div>
      {!isIos && deferredPrompt && (
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" onClick={dismiss} className="rounded-lg px-3 py-1.5 text-sm text-zinc-300">
            Not now
          </button>
          <button
            type="button"
            onClick={async () => {
              await deferredPrompt.prompt();
              await deferredPrompt.userChoice;
              setDeferredPrompt(null);
              setShow(false);
            }}
            className="rounded-lg bg-zinc-100 px-3 py-1.5 text-sm font-medium text-zinc-950"
          >
            Install
          </button>
        </div>
      )}
    </div>
  );
}