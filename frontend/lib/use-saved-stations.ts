'use client';
import { useCallback, useEffect, useState, type SetStateAction } from 'react';

export function parseSavedStations(raw: string | null): number[] {
  if (!raw || raw.length > 20000) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? [...new Set(value.filter(id => Number.isSafeInteger(id) && id > 0))].slice(0, 1000) as number[] : [];
  } catch { return []; }
}
export function useSavedStations(userId: string | null): [number[], (value: SetStateAction<number[]>) => void] {
  const [state, setState] = useState<{ owner: string | null; ids: number[] }>({ owner: null, ids: [] });
  useEffect(() => {
    let ids: number[] = [];
    try { if (userId) ids = parseSavedStations(localStorage.getItem(`ev-grid.saved.${userId}`)); } catch { /* In-memory saving remains available. */ }
    setState({ owner: userId, ids });
    const sync = (event: StorageEvent) => { if (userId && event.key === `ev-grid.saved.${userId}`) setState({ owner: userId, ids: parseSavedStations(event.newValue) }); };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, [userId]);
  useEffect(() => {
    if (!userId || state.owner !== userId) return;
    try { localStorage.setItem(`ev-grid.saved.${userId}`, JSON.stringify(state.ids)); } catch { /* Storage may be blocked. */ }
  }, [state, userId]);
  const update = useCallback((value: SetStateAction<number[]>) => setState(previous => {
    const ids = previous.owner === userId ? previous.ids : [];
    return { owner: userId, ids: typeof value === 'function' ? value(ids) : value };
  }), [userId]);
  return [state.owner === userId ? state.ids : [], update];
}
