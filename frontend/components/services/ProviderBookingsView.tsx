'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  PlayCircle,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {
  formatKarachiDateTime,
  formatServicePrice,
  ServiceAppointment,
  servicesApi,
  ServicesApiError,
  todayKarachiDateString,
} from '@/lib/api/services';
import { ProviderDashboardLayout } from './ProviderDashboardLayout';
import { ServiceNotificationsPanel } from './ServiceNotificationsPanel';
import { appointmentBadgeClass } from './CustomerAppointmentsView';

type ProviderBucket = 'incoming' | 'accepted' | 'upcoming' | 'completed' | 'cancelled' | 'all';

const PROVIDER_TABS: { key: ProviderBucket; label: string }[] = [
  { key: 'incoming', label: 'Incoming Requests' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'upcoming', label: 'Upcoming Jobs' },
  { key: 'completed', label: 'Completed Jobs' },
  { key: 'cancelled', label: 'Cancelled & Rejected' },
  { key: 'all', label: 'All Bookings' },
];

function BookingsManager() {
  const [bucket, setBucket] = useState<ProviderBucket>('all');
  const [items, setItems] = useState<ServiceAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<ServiceAppointment | null>(null);
  const [newDate, setNewDate] = useState(todayKarachiDateString);
  const [newTime, setNewTime] = useState('10:00');
  const [rescheduleNote, setRescheduleNote] = useState('');

  // Reject reason modal
  const [rejectTarget, setRejectTarget] = useState<ServiceAppointment | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await servicesApi.listMyProviderAppointments(bucket);
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof ServicesApiError
          ? err.message
          : 'Unable to load provider appointments.',
      );
    } finally {
      setLoading(false);
    }
  }, [bucket]);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  async function runAction(
    id: number,
    fn: () => Promise<ServiceAppointment>,
    successText: string,
  ) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successText);
      await loadBookings();
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to update appointment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleProposeReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduleTarget) return;
    await runAction(
      rescheduleTarget.id,
      () =>
        servicesApi.proposeReschedule(rescheduleTarget.id, {
          appointment_date: newDate,
          appointment_time: newTime,
          note: rescheduleNote.trim() || null,
        }),
      'Reschedule proposal sent to customer.',
    );
    setRescheduleTarget(null);
    setRescheduleNote('');
  }

  async function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    await runAction(
      rejectTarget.id,
      () => servicesApi.rejectAppointment(rejectTarget.id, rejectReason.trim() || undefined),
      'Booking request rejected.',
    );
    setRejectTarget(null);
    setRejectReason('');
  }

  return (
    <div>
      <ServiceNotificationsPanel onActionTaken={() => void loadBookings()} />

      <div className="svc-panel">
        <nav className="svc-dash-tabs" aria-label="Provider booking buckets">
          {PROVIDER_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`svc-dash-tab${bucket === tab.key ? ' is-active' : ''}`}
              onClick={() => setBucket(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {error ? (
          <div className="svc-status-alert is-rejected" role="alert">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <AlertTriangle size={18} />
              <span>{error}</span>
            </div>
          </div>
        ) : null}

        {notice ? (
          <div className="svc-status-alert is-verified" role="status">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <CheckCircle2 size={18} />
              <span>{notice}</span>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="mp-skeleton-box" style={{ height: 220 }} />
        ) : items.length === 0 ? (
          <div className="mp-state-card" style={{ padding: 24 }}>
            <h3>No EV service bookings in this view</h3>
            <p style={{ marginBottom: 0 }}>
              Incoming requests, confirmed jobs, and completed appointments appear here as customers
              schedule your EV services.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {items.map((appt) => (
              <article
                key={appt.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 14,
                  padding: 16,
                  background: '#ffffff',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong>#{appt.id} • {appt.service.title}</strong>
                      <span className={appointmentBadgeClass(appt.status)}>{appt.status}</span>
                    </div>
                    <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: 4 }}>
                      Customer: <strong>{appt.customer.name}</strong> •{' '}
                      {formatServicePrice(appt.service.pricing_type, appt.service.price)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '0.84rem' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, color: '#047857' }}>
                      <CalendarClock size={15} />
                      <span>{appt.scheduled_start_pkt || formatKarachiDateTime(appt.scheduled_start)}</span>
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                      {appt.delivery_mode === 'ONSITE'
                        ? `On-site: ${appt.service_address || 'Address provided'}`
                        : 'Workshop drop-off'}
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 10, fontSize: '0.86rem', color: '#334155', background: '#f8fafc', padding: 12, borderRadius: 10 }}>
                  <div>
                    <strong>EV:</strong> {appt.ev_make} {appt.ev_model}
                    {appt.ev_year ? ` (${appt.ev_year})` : ''}
                    {appt.ev_type ? ` • ${appt.ev_type}` : ''}
                    {appt.ev_registration ? ` • ${appt.ev_registration}` : ''}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    <strong>Problem:</strong> {appt.problem_description}
                  </div>
                  {appt.status === 'RESCHEDULE_REQUESTED' && appt.proposed_start_pkt ? (
                    <div style={{ marginTop: 4, color: '#92400e', fontWeight: 600 }}>
                      Proposed slot: {appt.proposed_start_pkt} – {appt.proposed_end_pkt}
                    </div>
                  ) : null}
                </div>

                <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  {appt.status === 'REQUESTED' ? (
                    <>
                      <button
                        type="button"
                        className="mp-btn-primary"
                        disabled={busyId === appt.id}
                        onClick={() =>
                          void runAction(
                            appt.id,
                            () => servicesApi.acceptAppointment(appt.id),
                            'Appointment request accepted.',
                          )
                        }
                      >
                        <CheckCircle2 size={14} />
                        <span>Accept</span>
                      </button>
                      <button
                        type="button"
                        className="mp-btn-outline"
                        disabled={busyId === appt.id}
                        onClick={() => {
                          setRescheduleTarget(appt);
                          setNewDate(todayKarachiDateString());
                        }}
                      >
                        <RefreshCw size={14} />
                        <span>Propose Reschedule</span>
                      </button>
                      <button
                        type="button"
                        className="mp-btn-danger"
                        disabled={busyId === appt.id}
                        onClick={() => setRejectTarget(appt)}
                      >
                        <XCircle size={14} />
                        <span>Reject</span>
                      </button>
                    </>
                  ) : null}

                  {appt.status === 'ACCEPTED' ? (
                    <>
                      <button
                        type="button"
                        className="mp-btn-primary"
                        disabled={busyId === appt.id}
                        onClick={() =>
                          void runAction(
                            appt.id,
                            () => servicesApi.confirmAppointment(appt.id),
                            'Appointment confirmed.',
                          )
                        }
                      >
                        <CheckCircle2 size={14} />
                        <span>Confirm Booking</span>
                      </button>
                      <button
                        type="button"
                        className="mp-btn-outline"
                        disabled={busyId === appt.id}
                        onClick={() => {
                          setRescheduleTarget(appt);
                          setNewDate(todayKarachiDateString());
                        }}
                      >
                        <Clock size={14} />
                        <span>Propose Reschedule</span>
                      </button>
                      <button
                        type="button"
                        className="mp-btn-danger"
                        disabled={busyId === appt.id}
                        onClick={() =>
                          void runAction(
                            appt.id,
                            () => servicesApi.cancelAppointment(appt.id, 'Cancelled by provider'),
                            'Appointment cancelled.',
                          )
                        }
                      >
                        Cancel
                      </button>
                    </>
                  ) : null}

                  {appt.status === 'CONFIRMED' ? (
                    <>
                      <button
                        type="button"
                        className="mp-btn-primary"
                        disabled={busyId === appt.id}
                        onClick={() =>
                          void runAction(
                            appt.id,
                            () => servicesApi.startAppointment(appt.id),
                            'Appointment marked In Progress.',
                          )
                        }
                      >
                        <PlayCircle size={14} />
                        <span>Start Job</span>
                      </button>
                      <button
                        type="button"
                        className="mp-btn-outline"
                        disabled={busyId === appt.id}
                        onClick={() => {
                          setRescheduleTarget(appt);
                          setNewDate(todayKarachiDateString());
                        }}
                      >
                        <RefreshCw size={14} />
                        <span>Reschedule</span>
                      </button>
                      <button
                        type="button"
                        className="mp-btn-danger"
                        disabled={busyId === appt.id}
                        onClick={() =>
                          void runAction(
                            appt.id,
                            () => servicesApi.cancelAppointment(appt.id, 'Cancelled by provider'),
                            'Appointment cancelled.',
                          )
                        }
                      >
                        Cancel
                      </button>
                    </>
                  ) : null}

                  {appt.status === 'IN_PROGRESS' ? (
                    <button
                      type="button"
                      className="mp-btn-primary"
                      disabled={busyId === appt.id}
                      onClick={() =>
                        void runAction(
                          appt.id,
                          () => servicesApi.completeAppointment(appt.id),
                          'Service job completed!',
                        )
                      }
                    >
                      <CheckCircle2 size={14} />
                      <span>Mark Completed</span>
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {rescheduleTarget ? (
        <div className="mp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="svc-reschedule-title">
          <form className="mp-modal-card" onSubmit={handleProposeReschedule}>
            <h3 id="svc-reschedule-title">Propose Reschedule (Pakistan Time)</h3>
            <p>Suggest a new date and time for {rescheduleTarget.customer.name}.</p>
            <div className="mp-form-grid">
              <div className="mp-field">
                <label htmlFor="resched-date">Date (PKT)</label>
                <input
                  id="resched-date"
                  className="mp-input"
                  type="date"
                  min={todayKarachiDateString()}
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  required
                />
              </div>
              <div className="mp-field">
                <label htmlFor="resched-time">Start Time (HH:MM PKT)</label>
                <input
                  id="resched-time"
                  className="mp-input"
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="mp-field" style={{ marginTop: 10 }}>
              <label htmlFor="resched-note">Note for Customer</label>
              <textarea
                id="resched-note"
                className="mp-textarea"
                rows={2}
                value={rescheduleNote}
                onChange={(e) => setRescheduleNote(e.target.value)}
                placeholder="e.g. Diagnostic bay free at 10:00 AM PKT"
              />
            </div>
            <div className="mp-modal-actions">
              <button
                type="button"
                className="mp-btn-outline"
                onClick={() => setRescheduleTarget(null)}
              >
                Cancel
              </button>
              <button type="submit" className="mp-btn-primary">
                Send Proposal
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {rejectTarget ? (
        <div className="mp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="svc-reject-title">
          <form className="mp-modal-card" onSubmit={handleRejectSubmit}>
            <h3 id="svc-reject-title">Reject Appointment Request?</h3>
            <div className="mp-field">
              <label htmlFor="reject-reason">Reason (Optional)</label>
              <textarea
                id="reject-reason"
                className="mp-textarea"
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Share why this slot or vehicle model cannot be serviced."
              />
            </div>
            <div className="mp-modal-actions">
              <button
                type="button"
                className="mp-btn-outline"
                onClick={() => setRejectTarget(null)}
              >
                Back
              </button>
              <button type="submit" className="mp-btn-danger">
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

export function ProviderBookingsView() {
  return (
    <ProviderDashboardLayout
      title="Service Appointments & Bookings"
      subtitle="Review incoming requests, accept or propose rescheduling, and track upcoming and completed EV jobs."
    >
      {() => <BookingsManager />}
    </ProviderDashboardLayout>
  );
}
