'use client';
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';
import type { WorkspaceKind } from '@/lib/workspace-types';
import PartnerReviews from './PartnerReviews';
import PartnerAnalytics from './PartnerAnalytics';
import PartnerEarnings from './PartnerEarnings';
import type { Report } from './partner-report';
import styles from './PartnerInsights.module.css';

export default function PartnerPlatform({ kind, section }: { kind: WorkspaceKind; section: 'analytics' | 'earnings' | 'reviews' }) {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true); setError('');
    try { setData(await partnerRequest(`/api/workspaces/${kind}/platform`)); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }, [kind]);
  useEffect(() => { void load(); }, [load]);

  if (!data) return <div className={styles.stack}>
    {error ? <div className={styles.empty} role="alert"><h3>We couldn’t load your reports</h3><p>{error}</p><button type="button" className={styles.ghost} disabled={busy} onClick={() => void load()}><RefreshCw size={15} aria-hidden="true" />Try again</button></div>
      : <div className={styles.empty} role="status"><p>Loading your reports…</p></div>}
  </div>;
  if (section === 'reviews') return <PartnerReviews reviews={data.reviews} stations={data.stations} busy={busy} reload={load} />;
  return <div className={styles.stack}>
    <div className={styles.cardHead} style={{ justifyContent: 'flex-end' }}>
      {error && <p className={styles.error} role="alert" style={{ flex: 1 }}>{error}</p>}
      <button type="button" className={styles.ghost} disabled={busy} onClick={() => void load()}><RefreshCw size={15} aria-hidden="true" />{busy ? 'Refreshing…' : 'Refresh'}</button>
    </div>
    {section === 'analytics' ? <PartnerAnalytics report={data} /> : <PartnerEarnings kind={kind} report={data} reload={load} />}
  </div>;
}
