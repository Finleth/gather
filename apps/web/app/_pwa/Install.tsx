'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type InstallPrompt = Event & { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> };
type InstallState = {
  platform: 'ios' | 'android';
  dismissed: boolean;
  dismiss(): void;
  install?: () => Promise<void>;
};

const InstallContext = createContext<InstallState | null>(null);
const dismissalKey = 'gather-install-dismissed';

// Keep the one-use browser prompt available across sign-in and client navigation.
export function InstallProvider({ children }: { children: ReactNode }) {
  const [platform, setPlatform] = useState<InstallState['platform']>();
  const [prompt, setPrompt] = useState<InstallPrompt>();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {
        console.warn('Gather could not register the offline fallback.');
      });
    }

    if (window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && navigator.standalone)) return;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    if (!ios && !/Android/.test(navigator.userAgent)) return;
    setPlatform(ios ? 'ios' : 'android');
    try { setDismissed(localStorage.getItem(dismissalKey) === '1'); } catch { /* Storage is optional. */ }

    function ready(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    }
    function installed() {
      setPrompt(undefined);
      setPlatform(undefined);
      dismiss();
    }
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', installed);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  function dismiss() {
    setDismissed(true);
    try { localStorage.setItem(dismissalKey, '1'); } catch { /* Still hidden for this visit. */ }
  }

  async function install() {
    if (!prompt) return;
    setPrompt(undefined);
    try {
      const choice = await prompt.prompt();
      if (choice?.outcome === 'accepted') setPlatform(undefined);
      else dismiss();
    } catch {
      // The browser may have withdrawn its prompt. Keep the menu instructions available.
    }
  }

  return <InstallContext.Provider value={platform ? { platform, dismissed, dismiss, install: prompt && install } : null}>
    {children}
  </InstallContext.Provider>;
}

export function InstallCard({ account = false }: { account?: boolean }) {
  const state = useContext(InstallContext);
  const [expanded, setExpanded] = useState(false);
  if (!state || (state.dismissed && !account)) return null;

  return <section aria-labelledby="install-heading" className={`rounded-xl bg-mint p-4 ${account ? '' : 'mb-5'}`}>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="flex flex-1 basis-56 items-center gap-3">
        <span className="size-8.5 shrink-0 rounded-[11px] bg-[url('/icon-192.png')] bg-cover" aria-hidden="true" />
        <div>
          <h2 id="install-heading" className="m-0 font-heading text-base font-bold">Install Gather</h2>
          <p className="m-0 text-sm text-soft">Open your schedule from your home screen.</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {state.install && !expanded
          ? <button type="button" className="button primary" onClick={state.install}>Install app</button>
          : <button type="button" className="button primary" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide steps' : 'How to install'}</button>}
        {!account && <button type="button" className="text-button min-h-11" onClick={state.dismiss}>Maybe later</button>}
      </div>
    </div>
    {expanded && <ol className="mb-0 mt-3 space-y-1 pl-5">
      {state.platform === 'ios' ? <>
        <li>Open Gather in Safari and tap <strong>Share</strong>.</li>
        <li>Choose <strong>Add to Home Screen</strong>.</li>
        <li>Turn on <strong>Open as Web App</strong> if shown, then tap <strong>Add</strong>.</li>
      </> : <>
        <li>Open Gather in Chrome and tap the three-dot menu.</li>
        <li>Choose <strong>Add to Home screen</strong>, then <strong>Install</strong>.</li>
      </>}
    </ol>}
  </section>;
}
