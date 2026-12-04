'use client';

import React from 'react';
import { Star } from 'lucide-react';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';

export function ProviderReviewsView() {
  return (
    <ProviderDashboardLayout
      title="Customer Ratings & Reviews"
      subtitle="Track verified customer feedback recorded after completed EV service jobs."
    >
      {({ profile }) => (
        <div className="svc-panel">
          <div className="mp-stats-grid" style={{ marginBottom: 18 }}>
            <div className="mp-stat-card">
              <span>Average Rating</span>
              <strong>
                {profile.reviews_count > 0 ? `${profile.average_rating.toFixed(1)} ★` : '—'}
              </strong>
            </div>
            <div className="mp-stat-card">
              <span>Verified Reviews</span>
              <strong>{profile.reviews_count}</strong>
            </div>
          </div>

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
              EV Grid only publishes reviews from customers who completed a verified EV service
              appointment. Completed job reviews will appear here automatically once the appointment
              booking workflow is enabled.
            </p>
          </div>
        </div>
      )}
    </ProviderDashboardLayout>
  );
}
