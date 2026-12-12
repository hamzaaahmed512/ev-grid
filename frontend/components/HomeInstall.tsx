'use client';

import { useEffect, useState } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const visitsKey = 'ev-grid.home-visits';
const offeredKey = 'ev-grid.install-offered';
let counted = false;

export default function HomeInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [instructions, setInstructions] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone) return;
    let eligible = false;
    try {
      let visits = Number(localStorage.getItem(visitsKey)) || 0;
      if (!counted && !sessionStorage.getItem(visitsKey)) {
        counted = true;
        localStorage.setItem(visitsKey, String(++visits));
        sessionStorage.setItem(visitsKey, '1');
      }
      eligible = visits >= 2 && !localStorage.getItem(offeredKey);
    } catch { /* Preserve normal browsing when storage is disabled. */ }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      if (eligible) setPrompt(event as InstallPrompt);
    };
    const installed = () => { setPrompt(null); setInstructions(false); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', installed);
    const timer = window.setTimeout(() => {
      void navigator.serviceWorker?.register('/sw.js').catch(() => {});
      if (eligible && /iPhone|iPad|iPod/.test(navigator.userAgent)) setInstructions(true);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', installed);
    };
  }, []);

  function dismiss() {
    setPrompt(null);
    setInstructions(false);
    try { localStorage.setItem(offeredKey, '1'); } catch { /* Dismissal still applies to this visit. */ }
  }

  if (!prompt && !instructions) return null;
  return (
    <aside className="gs-wrap" aria-label="Install EV Grid">
      <div className="partner-alert">
        <p>{instructions ? 'Open your browser’s Share or Install menu and look for Add to Home Screen.' : 'Add EV Grid to your home screen to find chargers faster next time.'}</p>
        <div className="inline-actions">
          {prompt && <button type="button" className="btn btn-primary" onClick={async () => {
            try {
              await prompt.prompt();
            } catch {
              setInstructions(true);
              setPrompt(null);
              return;
            }
            dismiss();
          }}>Add to Home Screen</button>}
          <button type="button" className="btn btn-outline" onClick={dismiss}>Dismiss</button>
        </div>
      </div>
    </aside>
  );
}
