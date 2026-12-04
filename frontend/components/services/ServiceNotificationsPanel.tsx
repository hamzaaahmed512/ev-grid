'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import {
  formatKarachiDateTime,
  ServiceNotification,
  servicesApi,
} from '@/lib/api/services';

export function ServiceNotificationsPanel({
  onActionTaken,
}: {
  onActionTaken?: () => void;
}) {
  const [items, setItems] = useState<ServiceNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await servicesApi.listServiceNotifications(false);
      setItems(res.items);
      setUnread(res.unread);
    } catch {
      // Ignore if unavailable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  async function handleMarkRead(id: number) {
    try {
      await servicesApi.markServiceNotificationRead(id);
      await loadNotifications();
      onActionTaken?.();
    } catch {
      // Ignore transient error
    }
  }

  async function handleMarkAllRead() {
    try {
      await servicesApi.markAllServiceNotificationsRead();
      await loadNotifications();
      onActionTaken?.();
    } catch {
      // Ignore transient error
    }
  }

  if (loading || items.length === 0) return null;

  return (
    <section className="svc-panel" aria-label="Service booking notifications">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          marginBottom: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Bell size={17} color="#047857" />
          <h2 style={{ margin: 0, fontSize: '1.02rem' }}>
            Service Notifications {unread > 0 ? `(${unread} unread)` : ''}
          </h2>
        </div>
        {unread > 0 ? (
          <button type="button" className="mp-btn-outline" onClick={() => void handleMarkAllRead()}>
            <CheckCheck size={14} />
            <span>Mark all read</span>
          </button>
        ) : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {items.slice(0, 6).map((n) => (
          <div
            key={n.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              padding: '10px 12px',
              borderRadius: 12,
              border: '1px solid',
              borderColor: n.is_read ? '#e2e8f0' : '#a7f3d0',
              background: n.is_read ? '#f8fafc' : '#ecfdf5',
            }}
          >
            <div>
              <strong style={{ fontSize: '0.88rem', color: '#0f172a' }}>{n.title}</strong>
              <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: '#475569' }}>{n.message}</p>
              <span style={{ fontSize: '0.74rem', color: '#64748b' }}>
                {n.created_at_pkt || formatKarachiDateTime(n.created_at)}
              </span>
            </div>
            {!n.is_read ? (
              <button
                type="button"
                className="mp-btn-ghost"
                style={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}
                onClick={() => void handleMarkRead(n.id)}
              >
                Mark read
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </section>
  );
}
