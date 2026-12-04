'use client';

import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import {
  formatKarachiDateTime,
  ServiceReview,
  servicesApi,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';

function ProviderReviewsList({
  initialAvg,
  initialCount,
}: {
  initialAvg: number;
  initialCount: number;
}) {
  const [reviews, setReviews] = useState<ServiceReview[]>([]);
  const [avg, setAvg] = useState(initialAvg);
  const [count, setCount] = useState(initialCount);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    servicesApi
      .getMyProviderReviews()
      .then((res) => {
        if (!active) return;
        setReviews(res.items);
        setAvg(res.average_rating);
        setCount(res.reviews_count);
      })
      .catch(() => {
        if (active) setReviews([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="svc-panel">
      <div className="mp-stats-grid" style={{ marginBottom: 18 }}>
        <div className="mp-stat-card">
          <span>Average Rating</span>
          <strong>{count > 0 ? `${avg.toFixed(1)} ★` : '—'}</strong>
        </div>
        <div className="mp-stat-card">
          <span>Verified Reviews</span>
          <strong>{count}</strong>
        </div>
      </div>

      {loading ? (
        <div className="mp-skeleton-box" style={{ height: 140 }} />
      ) : reviews.length === 0 ? (
        <div className="mp-state-card" style={{ border: 'none', padding: 24 }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: '#fffbeb',
              color: '#b45309',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            }}
          >
            <Star size={24} />
          </div>
          <h3>No customer reviews yet</h3>
          <p style={{ maxWidth: 560, margin: '0 auto' }}>
            Verified reviews appear here once customers complete EV service appointments and submit
            their feedback.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {reviews.map((rev) => (
            <article
              key={rev.id}
              style={{
                padding: 14,
                borderRadius: 12,
                border: '1px solid #e2e8f0',
                background: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <strong>{rev.customer_name}</strong>
                <span className="svc-badge svc-badge-verified">
                  <Star size={12} />
                  <span>{rev.rating} / 5</span>
                </span>
              </div>
              {rev.service_title ? (
                <div style={{ fontSize: '0.8rem', color: '#047857', marginTop: 4 }}>
                  Service: {rev.service_title}
                </div>
              ) : null}
              <p style={{ margin: '8px 0 6px', fontSize: '0.9rem', color: '#334155' }}>
                {rev.comment}
              </p>
              <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                {rev.created_at_pkt || formatKarachiDateTime(rev.created_at)}
              </span>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProviderReviewsView() {
  return (
    <ProviderDashboardLayout
      title="Customer Ratings & Reviews"
      subtitle="Track verified customer feedback recorded after completed EV service jobs."
    >
      {({ profile }) => (
        <ProviderReviewsList
          initialAvg={profile.average_rating}
          initialCount={profile.reviews_count}
        />
      )}
    </ProviderDashboardLayout>
  );
}
