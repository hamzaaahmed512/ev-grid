'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PortalFrame from './PortalFrame';
import { partnerRequest } from '@/lib/partner-request';
import type { AccountRole } from '@/lib/roles';

export type NotificationItem = {
  id: number;
  message: string;
  href: string;
  created_at: string;
  read_at: string | null;
};

export type NotificationInbox = {
  unread: number;
  total: number;
  items: NotificationItem[];
};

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
    } catch (e) {
      setData(previous);
      setError((e as Error).message);
      window.dispatchEvent(new Event('ev-notifications-changed'));
    } finally {
      setMutating(false);
    }
  }

  return (
    <PortalFrame role={initialRole} title="Notifications">
      <div className="platform-inbox">
        <div className="section-title">
          <div>
            <span className="eyebrow">YOUR EV GRID</span>
            <h1>Notifications</h1>
            <p>{data?.unread || 0} unread · Updates from your charging journey.</p>
          </div>
          <button
            className="btn btn-outline"
            disabled={busy || mutating || !data?.unread}
            onClick={() => read(null)}
          >
            Mark all read
          </button>
        </div>
        {error && (
          <div className="partner-alert" role="alert">
            <span>{error}</span>{' '}
            <button type="button" className="btn btn-outline btn-sm" onClick={() => load(page)}>
              Retry
            </button>
          </div>
        )}
        {busy && !data ? (
          <div className="partner-panel" role="status" aria-busy="true">
            Loading notifications…
          </div>
        ) : data?.items.length ? (
          data.items.map((item) => (
            <article
              className={`partner-panel platform-notification ${!item.read_at ? 'unread' : ''}`}
              key={item.id}
            >
              <div>
                <Link href={item.href}>{item.message}</Link>
                <time>{new Date(item.created_at).toLocaleString()}</time>
              </div>
              {!item.read_at && (
                <button
                  disabled={mutating}
                  className="btn btn-outline"
                  onClick={() => read(item.id)}
                >
                  Mark read
                </button>
              )}
            </article>
          ))
        ) : !busy ? (
          <div className="partner-panel workspace-empty">
            <h2>You’re all caught up.</h2>
            <p>Application, reservation and review activity will appear here.</p>
          </div>
        ) : null}
        <div className="admin-pagination">
          <button
            className="btn btn-outline"
            disabled={busy || page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </button>
          <span>Page {page}</span>
          <button
            className="btn btn-outline"
            disabled={busy || page * 20 >= (data?.total || 0)}
            onClick={() => setPage(page + 1)}
          >
            Next
          </button>
        </div>
        <p className="small-note">These are in-app updates. Email delivery is not configured.</p>
      </div>
    </PortalFrame>
  );
}
