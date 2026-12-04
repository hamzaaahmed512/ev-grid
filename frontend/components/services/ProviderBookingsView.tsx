'use client';

import React from 'react';
import Link from 'next/link';
import { CalendarCheck, Clock } from 'lucide-react';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';

export function ProviderBookingsView() {
  return (
    <ProviderDashboardLayout
      title="Service Appointments & Bookings"
      subtitle="Review incoming EV repair appointments, dispatch schedule, and booking statuses."
    >
      {({ profile }) => (
        <div className="svc-panel">
          <div className="mp-state-card" style={{ border: 'none', padding: 24 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: '#ecfdf5',
                color: '#047857',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <CalendarCheck size={24} />
            </div>
            <h3>Appointment Queue Opens in Booking Release (Milestone 6)</h3>
            <p style={{ maxWidth: 600, margin: '0 auto 18px' }}>
              Your provider account ({profile.display_name}) has no booking requests yet because
              online appointment submission, accept/reject/reschedule transitions, and Pakistan-time
              slot reservations are delivered in Milestone 6.
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Link href="/services/dashboard/availability" className="mp-btn-outline">
                <Clock size={15} />
                <span>Configure Workshop Hours &amp; Areas</span>
              </Link>
              <Link href="/services/dashboard/listings" className="mp-btn-primary">
                Prepare EV Service Packages
              </Link>
            </div>
          </div>
        </div>
      )}
    </ProviderDashboardLayout>
  );
}
