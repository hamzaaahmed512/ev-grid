'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { LoadingState } from './Interface';
import styles from './NotificationCenter.module.css';
import PortalFrame from './PortalFrame';
import { partnerRequest } from '@/lib/partner-request';
import { ago, kindOf, readable, tone, type NotificationInbox, type NotificationItem } from '@/lib/notification-display';
import type { AccountRole } from '@/lib/roles';

export type { NotificationInbox, NotificationItem };

type Props = {
  initialData?: NotificationInbox | null;
  initialError?: string;
  initialRole?: AccountRole;
};

export default function NotificationCenter({
  initialData = null,
  initialError = '',
  initialRole,
}: Props) {
  const [data, setData] = useState<NotificationInbox | null>(initialData);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(!initialData && !initialError);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState(initialError);
  const [view, setView] = useState<'all' | 'unread'>('all');
  const skipInitialFetch = useRef(Boolean(initialData || initialError));

  const load = useCallback(async (targetPage: number) => {
    setBusy(true);
    setError('');
    try {
      const next = (await partnerRequest(`/api/notifications?page=${targetPage}`)) as NotificationInbox;
      setData(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (skipInitialFetch.current && page === 1) {
      skipInitialFetch.current = false;
      return;
    }
    load(page);
  }, [page, load]);

  async function read(id: number | null) {
    if (!data) return;
    const previous = data;
    const now = new Date().toISOString();
    const nextItems = data.items.map((item) =>
      id === null || item.id === id ? { ...item, read_at: item.read_at || now } : item,
    );
    const nextUnread =
      id === null
        ? 0
        : Math.max(
            0,
            data.unread - (data.items.some((item) => item.id === id && !item.read_at) ? 1 : 0),
          );

    setData({ ...data, unread: nextUnread, items: nextItems });
    setMutating(true);
    setError('');
    window.dispatchEvent(new Event('ev-notifications-changed'));

    try {
      await partnerRequest('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      // Again once saved, so the header bell re-reads the stored state.
      window.dispatchEvent(new Event('ev-notifications-changed'));
    } catch (e) {
      setData(previous);
      setError((e as Error).message);
      window.dispatchEvent(new Event('ev-notifications-changed'));
    } finally {
      setMutating(false);
    }
  }

  const items = (data?.items ?? []).filter(item => view === 'all' || !item.read_at);
  const groups = groupByDay(items);
  const pages = Math.max(1, Math.ceil((data?.total || 0) / 20));

  return (
    <PortalFrame role={initialRole} title="Notifications">
      <div className={styles.page}>
        <header className={styles.header}>
          <div>
            <h1>Notifications</h1>
            <p>{data ? data.unread ? `${data.unread} unread` : 'You’re all caught up' : 'Updates about your bookings, messages and account'}</p>
          </div>
          <div className={styles.headerActions}>
            <button type="button" className={styles.iconButton} onClick={() => load(page)} disabled={busy} aria-label="Refresh notifications" title="Refresh">
              <RefreshCw size={18} aria-hidden="true" className={busy ? styles.spin : undefined} />
            </button>
            <button type="button" className={styles.button} disabled={busy || mutating || !data?.unread} onClick={() => read(null)}>
              <CheckCheck size={17} aria-hidden="true" />Mark all read
            </button>
          </div>
        </header>

        {error && <div className={styles.error} role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => load(page)}>Try again</button>
        </div>}

        {data && data.total > 0 && <div className={styles.tabs} role="tablist" aria-label="Filter notifications">
          <button type="button" role="tab" aria-selected={view === 'all'} className={styles.tab} onClick={() => setView('all')}>All</button>
          <button type="button" role="tab" aria-selected={view === 'unread'} className={styles.tab} onClick={() => setView('unread')}>
            Unread{data.unread > 0 && <span>{data.unread}</span>}
          </button>
        </div>}

        {busy && !data ? <LoadingState label="Loading notifications…" />
          : items.length ? <div className={styles.groups}>
            {groups.map(group => <section key={group.label} className={styles.group} aria-label={group.label}>
              <h2>{group.label}</h2>
              <ul>
                {group.items.map(item => {
                  const kind = kindOf(item);
                  return <li key={item.id} className={styles.item} data-unread={!item.read_at || undefined}>
                    <span className={styles.icon} data-kind={kind.id} data-tone={tone(item.message)} aria-hidden="true"><kind.Icon size={18} /></span>
                    <Link href={item.href} className={styles.body} onClick={() => { if (!item.read_at) void read(item.id); }}>
                      <span className={styles.message}>{readable(item.message)}</span>
                      <span className={styles.meta}>
                        {kind.label} · <time dateTime={item.created_at} title={new Date(item.created_at).toLocaleString('en-PK')}>{ago(item.created_at)}</time>
                        {!item.read_at && <span className="sr-only"> · unread</span>}
                      </span>
                    </Link>
                    {!item.read_at
                      ? <button type="button" className={styles.markRead} disabled={mutating} onClick={() => read(item.id)} aria-label="Mark as read" title="Mark as read">
                        <span className={styles.dot} aria-hidden="true" /><Check size={16} aria-hidden="true" />
                      </button>
                      : <span className={styles.readSpacer} aria-hidden="true" />}
                  </li>;
                })}
              </ul>
            </section>)}
          </div>
          : !busy && <section className={styles.empty}>
            <span className={styles.emptyIcon}><Bell size={28} aria-hidden="true" /></span>
            <h2>{view === 'unread' && data?.total ? 'No unread notifications' : 'You’re all caught up'}</h2>
            <p>Booking confirmations, messages from stations, application decisions and reviews will show up here.</p>
            {view === 'unread' && !!data?.total && <button type="button" className={styles.button} onClick={() => setView('all')}>Show all notifications</button>}
          </section>}

        {pages > 1 && <nav className={styles.pager} aria-label="Notification pages">
          <button type="button" className={styles.button} disabled={busy || page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={16} aria-hidden="true" />Newer</button>
          <span>Page {page} of {pages}</span>
          <button type="button" className={styles.button} disabled={busy || page >= pages} onClick={() => setPage(page + 1)}>Older<ChevronRight size={16} aria-hidden="true" /></button>
        </nav>}

        <p className={styles.footnote}>Notifications appear here in the app. Email delivery isn’t set up yet.</p>
      </div>
    </PortalFrame>
  );
}

function groupByDay(items: NotificationItem[]) {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const today = start(new Date());
  const groups: { label: string; items: NotificationItem[] }[] = [];
  for (const item of items) {
    const days = Math.round((today - start(new Date(item.created_at))) / 86_400_000);
    const label = days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? 'This week' : days < 31 ? 'This month' : 'Earlier';
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item); else groups.push({ label, items: [item] });
  }
  return groups;
}
