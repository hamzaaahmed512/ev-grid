'use client';

import { useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { ago, kindOf, readable, tone, type NotificationInbox } from '@/lib/notification-display';
import { partnerRequest } from '@/lib/partner-request';
import { useDropdown } from '@/lib/use-dropdown';
import styles from './NotificationBell.module.css';

const SHOWN = 6;

/** The bell in the portal header: opens the latest notifications without leaving the page. */
export default function NotificationBell({ userId, unreadMessages }: { userId?: string | number; unreadMessages?: number }) {
  const client = useQueryClient();
  const id = useId();
  const { open, setOpen, root, trigger, onBlur } = useDropdown();
  const [failure, setFailure] = useState('');
  const key = ['notification-bell', userId];
  const { data, isError, isFetching, refetch } = useQuery<NotificationInbox>({
    queryKey: key,
    queryFn: ({ signal }) => partnerRequest('/api/notifications?page=1', { signal }),
    enabled: !!userId,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  // Messages are polled more often than the inbox, so never show fewer than the unread messages.
  const unread = Math.max(data?.unread ?? 0, unreadMessages ?? 0);

  useEffect(() => {
    const refresh = () => { void refetch(); };
    window.addEventListener('ev-notifications-changed', refresh);
    return () => window.removeEventListener('ev-notifications-changed', refresh);
  }, [refetch]);

  function toggle() {
    if (!open) { setFailure(''); void refetch(); }
    setOpen(!open);
  }

  async function markRead(target: number | null) {
    setFailure('');
    await client.cancelQueries({ queryKey: key });
    const previous = client.getQueryData<NotificationInbox>(key);
    const now = new Date().toISOString();
    client.setQueryData<NotificationInbox>(key, current => current && ({
      ...current,
      unread: target === null ? 0 : Math.max(0, current.unread - 1),
      items: current.items.map(item => target === null || item.id === target ? { ...item, read_at: item.read_at || now } : item),
    }));
    try {
      await partnerRequest('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: target }),
      });
    } catch {
      client.setQueryData(key, previous);
      setFailure('That couldn’t be marked as read. Please try again.');
    }
    void client.invalidateQueries({ queryKey: key });
    void client.invalidateQueries({ queryKey: ['message-unread'] });
  }

  const items = data?.items.slice(0, SHOWN) ?? [];

  return (
    <div className={styles.root} ref={root} onBlur={onBlur}>
      <button ref={trigger} type="button" className="portal-header-icon" onClick={toggle} aria-expanded={open} aria-controls={`${id}-panel`}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && <span className="message-unread-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && <section id={`${id}-panel`} className={styles.panel} aria-label="Latest notifications">
        <header className={styles.head}>
          <strong>Notifications</strong>
          {!!data?.unread && <button type="button" onClick={() => markRead(null)}><CheckCheck size={15} aria-hidden="true" />Mark all read</button>}
        </header>

        {failure && <p className={styles.failure} role="alert">{failure}</p>}

        {items.length ? <ul className={styles.list}>
          {items.map(item => {
            const kind = kindOf(item);
            return <li key={item.id}>
              <Link href={item.href} className={styles.item} data-unread={!item.read_at || undefined}
                onClick={() => { setOpen(false); if (!item.read_at) void markRead(item.id); }}>
                <span className={styles.icon} data-kind={kind.id} data-tone={tone(item.message)} aria-hidden="true"><kind.Icon size={17} /></span>
                <span className={styles.text}>
                  <span>{readable(item.message)}</span>
                  <small>{kind.label} · <time dateTime={item.created_at}>{ago(item.created_at)}</time></small>
                </span>
                {!item.read_at && <span className={styles.dot}><span className="sr-only">Unread</span></span>}
              </Link>
            </li>;
          })}
        </ul>
          : <div className={styles.empty} role="status">
            {data ? <><Bell size={24} aria-hidden="true" /><p>You’re all caught up.</p></>
              : isError && !isFetching ? <><p>Notifications couldn’t be loaded.</p><button type="button" onClick={() => refetch()}>Try again</button></>
                : <p>Loading notifications…</p>}
          </div>}

        <Link href="/notifications" className={styles.all} onClick={() => setOpen(false)}>See all notifications</Link>
      </section>}
    </div>
  );
}
