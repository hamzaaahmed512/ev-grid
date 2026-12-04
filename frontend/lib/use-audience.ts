'use client';

import { useCallback, useEffect, useState } from 'react';

export type AudienceMode = 'drivers' | 'businesses';

const STORAGE_KEY = 'evgrid.audience';
const CHANGE_EVENT = 'evgrid-audience-changed';

function readStoredAudience(): AudienceMode {
  if (typeof window === 'undefined') return 'drivers';
  try {
    const param = new URLSearchParams(window.location.search).get('audience');
    if (param === 'businesses' || param === 'drivers') {
      window.sessionStorage.setItem(STORAGE_KEY, param);
      return param;
    }
    const stored = window.sessionStorage.getItem(STORAGE_KEY);
    return stored === 'businesses' ? 'businesses' : 'drivers';
  } catch {
    return 'drivers';
  }
}

export function useAudience(): [AudienceMode, (next: AudienceMode) => void] {
  const [audience, setAudienceState] = useState<AudienceMode>('drivers');

  useEffect(() => {
    setAudienceState(readStoredAudience());
    const onChanged = (event: Event) => {
      const detail = (event as CustomEvent<AudienceMode>).detail;
      if (detail === 'drivers' || detail === 'businesses') {
        setAudienceState(detail);
      } else {
        setAudienceState(readStoredAudience());
      }
    };
    window.addEventListener(CHANGE_EVENT, onChanged);
    return () => window.removeEventListener(CHANGE_EVENT, onChanged);
  }, []);

  const setAudience = useCallback((next: AudienceMode) => {
    setAudienceState(next);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors in private browsing
      }
      window.dispatchEvent(new CustomEvent<AudienceMode>(CHANGE_EVENT, { detail: next }));
    }
  }, []);

  return [audience, setAudience];
}
