'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CalendarCheck,
  MapPin,
  Star,
  UserCheck,
  Wrench,
} from 'lucide-react';
import {
  formatServicePrice,
  ServiceListing,
  servicesApi,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';

export function ProviderOverviewView() {
  const [listings, setListings] = useState<ServiceListing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);

  useEffect(() => {
    let active = true;
    servicesApi
      .getMyListings(undefined, false)
      .then((rows) => {
        if (active) setListings(rows);
      })
      .catch(() => {
        if (active) setListings([]);
      })
      .finally(() => {
        if (active) setLoadingListings(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeCount = listings.filter((item) => item.status === 'ACTIVE').length;
  const draftCount = listings.filter((item) => item.status === 'DRAFT' || item.status === 'PAUSED').length;

  return (
    <ProviderDashboardLayout
      title="EV Provider Dashboard"
      subtitle="Monitor your verification standing, EV service packages, service areas, and customer readiness."
    >
      {({ profile }) => (
        <>
          <div className="mp-stats-grid" style={{ marginBottom: 22 }}>
            <div className="mp-stat-card">
              <span>Verification Status</span>
              <strong style={{ fontSize: '1.25rem' }}>{profile.verification_status}</strong>
            </div>
            <div className="mp-stat-card">
              <span>Active EV Services</span>
              <strong>{loadingListings ? '…' : activeCount}</strong>
            </div>
            <div className="mp-stat-card">
              <span>Draft / Paused Services</span>
              <strong>{loadingListings ? '…' : draftCount}</strong>
            </div>
            <div className="mp-stat-card">
              <span>Covered Areas</span>
              <strong>{profile.areas.length || 1}</strong>
            </div>
            <div className="mp-stat-card">
              <span>Average Rating</span>
              <strong>
                {profile.reviews_count > 0
                  ? `${profile.average_rating.toFixed(1)}★ (${profile.reviews_count})`
                  : 'No reviews yet'}
              </strong>
            </div>
          </div>

          <div className="svc-profile-layout">
            <section className="svc-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h2 style={{ margin: 0 }}>Recent EV Service Packages</h2>
                <Link href="/services/dashboard/listings" className="mp-btn-outline">
                  Manage all services
                </Link>
              </div>

              {loadingListings ? (
                <div className="mp-skeleton-box" style={{ height: 140 }} />
              ) : listings.length === 0 ? (
                <div className="mp-state-card" style={{ padding: 24 }}>
                  <h3>No EV services created yet</h3>
                  <p>
                    Add EV diagnostics, battery health checks, or home charger installation packages
                    to prepare your catalog.
                  </p>
                  <Link href="/services/dashboard/listings" className="mp-btn-primary">
                    Create your first EV service
                  </Link>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {listings.slice(0, 5).map((item) => (
                    <div key={item.id} className="mp-seller-item">
                      <div>
                        <strong>{item.title}</strong>
                        <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 4 }}>
                          {item.category?.name || 'EV Service'} •{' '}
                          {formatServicePrice(item.pricing_type, item.price)}
                        </div>
                      </div>
                      <span
                        className={`svc-badge ${
                          item.status === 'ACTIVE'
                            ? 'svc-badge-verified'
                            : item.status === 'PAUSED'
                              ? 'svc-badge-pending'
                              : 'svc-badge-unverified'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <aside>
              <section className="svc-panel">
                <h2 style={{ fontSize: '1.06rem' }}>Quick Actions</h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <Link href="/services/dashboard/listings" className="mp-btn-outline">
                    <Wrench size={15} />
                    <span>Manage EV Services</span>
                  </Link>
                  <Link href="/services/dashboard/profile" className="mp-btn-outline">
                    <UserCheck size={15} />
                    <span>Edit Profile &amp; Certifications</span>
                  </Link>
                  <Link href="/services/dashboard/availability" className="mp-btn-outline">
                    <MapPin size={15} />
                    <span>Workshop Hours &amp; Service Areas</span>
                  </Link>
                  <Link href="/services/dashboard/bookings" className="mp-btn-outline">
                    <CalendarCheck size={15} />
                    <span>Appointments &amp; Requests</span>
                  </Link>
                  <Link href="/services/dashboard/reviews" className="mp-btn-outline">
                    <Star size={15} />
                    <span>Ratings &amp; Reviews</span>
                  </Link>
                </div>
              </section>
            </aside>
          </div>
        </>
      )}
    </ProviderDashboardLayout>
  );
}
