'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  MapPin,
  Star,
  Truck,
  XCircle,
} from 'lucide-react';
import { LoadingState } from '@/components/Interface';
import { useAuth } from '@/lib/auth-context';
import {
  AppointmentStatus,
  formatKarachiDateTime,
  formatServicePrice,
  ServiceAppointment,
  servicesApi,
  ServicesApiError,
} from '@/lib/api/services';
import { ServicesAuthPrompt } from './ServicesShell';
import { ServiceNotificationsPanel } from './ServiceNotificationsPanel';

type CustomerBucket = 'upcoming' | 'pending' | 'completed' | 'cancelled' | 'all';

const BUCKETS: { key: CustomerBucket; label: string }[] = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'pending', label: 'Pending Requests' },
  { key: 'completed', label: 'Completed Services' },
  { key: 'cancelled', label: 'Cancelled & Rejected' },
  { key: 'all', label: 'All Bookings' },
];
// Audit: Customer appointment status filter tab handler
export function appointmentBadgeClass(status: AppointmentStatus): string {
  switch (status) {
    case 'CONFIRMED':
    case 'COMPLETED':
      return 'svc-badge svc-badge-verified';
    case 'ACCEPTED':
    case 'IN_PROGRESS':
      return 'svc-badge svc-badge-mode';
    case 'REQUESTED':
    case 'RESCHEDULE_REQUESTED':
      return 'svc-badge svc-badge-pending';
    case 'REJECTED':
    case 'CANCELLED':
      return 'svc-badge svc-badge-rejected';
    default:
      return 'svc-badge svc-badge-unverified';
  }
}
// Verified review rating submission handler
export function CustomerAppointmentsView() {
  const { user, loading: authLoading } = useAuth();
  const [bucket, setBucket] = useState<CustomerBucket>('all');
  const [items, setItems] = useState<ServiceAppointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState<ServiceAppointment | null>(null);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadAppointments = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await servicesApi.listMyCustomerAppointments(bucket);
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof ServicesApiError
          ? err.message
          : 'Unable to load your EV service appointments.',
      );
    } finally {
      setLoading(false);
    }
  }, [bucket, user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadAppointments();
    }
  }, [authLoading, loadAppointments, user]);

  async function handleConfirm(id: number) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await servicesApi.confirmAppointment(id);
      setNotice('Appointment confirmed in Pakistan Standard Time (PKT).');
      await loadAppointments();
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to confirm appointment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(id: number) {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await servicesApi.cancelAppointment(id, 'Cancelled by customer');
      setNotice('Appointment cancelled.');
      await loadAppointments();
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to cancel appointment.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!reviewTarget) return;
    if (comment.trim().length < 3) {
      setError('Write at least 3 characters of feedback.');
      return;
    }
    setSubmittingReview(true);
    setError(null);
    try {
      await servicesApi.submitAppointmentReview(reviewTarget.id, rating, comment.trim());
      setReviewTarget(null);
      setComment('');
      setRating(5);
      setNotice('Thank you! Your verified EV service review has been published.');
      await loadAppointments();
    } catch (err) {
      setError(err instanceof ServicesApiError ? err.message : 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  }

  if (authLoading) {
    return (
      <div className="mp-wrap" style={{ paddingTop: 32 }}>
        <LoadingState label="Checking your EV Grid session..." />
      </div>
    );
  }

  if (!user) {
    return (
      <ServicesAuthPrompt
        title="Sign in to view your EV Service Appointments"
        description="Track upcoming workshop or on-site EV appointments, approve reschedules, and submit verified reviews."
        redirectPath="/services/appointments"
      />
    );
  }

  return (
    <div className="mp-page">
      <div className="mp-wrap">
        <div className="mp-section-head" style={{ marginBottom: 16 }}>
          <div>
            <h1>My EV Service Appointments</h1>
            <p>Track requests, confirm rescheduled slots, and review completed EV services (times shown in PKT).</p>
          </div>
          <Link href="/services" className="mp-btn-primary">
            Book Another EV Service
          </Link>
        </div>

        <ServiceNotificationsPanel onActionTaken={() => void loadAppointments()} />

        <nav className="svc-dash-tabs" aria-label="Appointment filter tabs">
          {BUCKETS.map((tab) => (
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
          <div className="mp-state-card">
            <h3>No EV service appointments in this view</h3>
            <p>Explore verified EV mechanics, battery labs, and charger installers to schedule a booking.</p>
            <Link href="/services" className="mp-btn-primary">
              Find Verified EV Specialists
            </Link>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {items.map((appt) => (
              <article key={appt.id} className="svc-panel" style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.05rem', color: '#0f172a' }}>
                        {appt.service.title}
                      </strong>
                      <span className={appointmentBadgeClass(appt.status)}>{appt.status}</span>
                    </div>
                    <div style={{ fontSize: '0.86rem', color: '#475569', marginTop: 4 }}>
                      Specialist:{' '}
                      <Link href={`/services/${appt.provider_id}`} style={{ color: '#047857', fontWeight: 600 }}>
                        {appt.provider.name}
                      </Link>{' '}
                      • {formatServicePrice(appt.service.pricing_type, appt.service.price)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: '0.86rem', color: '#0f172a' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                      <CalendarClock size={15} color="#047857" />
                      <span>{appt.scheduled_start_pkt || formatKarachiDateTime(appt.scheduled_start)}</span>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: 2 }}>
                      Ends: {appt.scheduled_end_pkt}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    marginTop: 12,
                    padding: 12,
                    borderRadius: 12,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    display: 'grid',
                    gap: 6,
                    fontSize: '0.86rem',
                    color: '#334155',
                  }}
                >
                  <div>
                    <strong>EV Details:</strong> {appt.ev_make} {appt.ev_model}
                    {appt.ev_year ? ` (${appt.ev_year})` : ''}
                    {appt.ev_type ? ` • ${appt.ev_type}` : ''}
                    {appt.ev_registration ? ` • Reg: ${appt.ev_registration}` : ''}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Truck size={14} />
                    <span>
                      <strong>Delivery:</strong>{' '}
                      {appt.delivery_mode === 'ONSITE'
                        ? `On-site dispatch (${appt.service_address || 'Address provided'})`
                        : 'Workshop drop-off'}
                    </span>
                    {appt.provider.city ? (
                      <>
                        <MapPin size={14} style={{ marginLeft: 8 }} />
                        <span>{appt.provider.city}</span>
                      </>
                    ) : null}
                  </div>
                  <div>
                    <strong>Issue Description:</strong> {appt.problem_description}
                  </div>
                  {appt.status === 'RESCHEDULE_REQUESTED' && appt.proposed_start_pkt ? (
                    <div style={{ color: '#92400e', fontWeight: 600 }}>
                      Proposed New Slot: {appt.proposed_start_pkt} – {appt.proposed_end_pkt}
                      {appt.reschedule_note ? ` (${appt.reschedule_note})` : ''}
                    </div>
                  ) : null}
                  {appt.rejection_reason ? (
                    <div style={{ color: '#b91c1c' }}>
                      <strong>Rejection note:</strong> {appt.rejection_reason}
                    </div>
                  ) : null}
                  {appt.cancellation_reason ? (
                    <div style={{ color: '#64748b' }}>
                      <strong>Cancellation note:</strong> {appt.cancellation_reason}
                    </div>
                  ) : null}
                </div>

                {appt.review ? (
                  <div
                    style={{
                      marginTop: 12,
                      padding: 12,
                      borderRadius: 12,
                      background: '#ecfdf5',
                      border: '1px solid #a7f3d0',
                      fontSize: '0.86rem',
                    }}
                  >
                    <strong>Your Review ({appt.review.rating}/5 ★):</strong> {appt.review.comment}
                  </div>
                ) : null}

                <div style={{ display: 'flex', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                  {appt.status === 'ACCEPTED' || appt.status === 'RESCHEDULE_REQUESTED' ? (
                    <button
                      type="button"
                      className="mp-btn-primary"
                      disabled={busyId === appt.id}
                      onClick={() => void handleConfirm(appt.id)}
                    >
                      <CheckCircle2 size={15} />
                      <span>
                        {appt.status === 'RESCHEDULE_REQUESTED'
                          ? 'Accept New Time & Confirm'
                          : 'Confirm Appointment'}
                      </span>
                    </button>
                  ) : null}

                  {['REQUESTED', 'ACCEPTED', 'RESCHEDULE_REQUESTED', 'CONFIRMED'].includes(
                    appt.status,
                  ) ? (
                    <button
                      type="button"
                      className="mp-btn-danger"
                      disabled={busyId === appt.id}
                      onClick={() => void handleCancel(appt.id)}
                    >
                      <XCircle size={15} />
                      <span>Cancel</span>
                    </button>
                  ) : null}

                  {appt.can_review ? (
                    <button
                      type="button"
                      className="mp-btn-primary"
                      onClick={() => {
                        setReviewTarget(appt);
                        setRating(5);
                        setComment('');
                      }}
                    >
                      <Star size={15} />
                      <span>Leave Verified Review</span>
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}

        {reviewTarget ? (
          <div className="mp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="svc-review-modal">
            <form className="mp-modal-card" onSubmit={handleSubmitReview}>
              <h3 id="svc-review-modal">Review {reviewTarget.provider.name}</h3>
              <p style={{ marginBottom: 12 }}>
                Service: <strong>{reviewTarget.service.title}</strong>
              </p>

              <div className="mp-field" style={{ marginBottom: 12 }}>
                <label htmlFor="svc-review-rating">Rating (1 to 5 Stars)</label>
                <select
                  id="svc-review-rating"
                  className="mp-select"
                  value={rating}
                  onChange={(e) => setRating(Number(e.target.value))}
                >
                  <option value={5}>5 — Excellent EV service</option>
                  <option value={4}>4 — Very good</option>
                  <option value={3}>3 — Satisfactory</option>
                  <option value={2}>2 — Needs improvement</option>
                  <option value={1}>1 — Poor experience</option>
                </select>
              </div>

              <div className="mp-field">
                <label htmlFor="svc-review-comment">Written Feedback *</label>
                <textarea
                  id="svc-review-comment"
                  className="mp-textarea"
                  rows={4}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share how the EV diagnostic, repair, and communication went."
                />
              </div>

              <div className="mp-modal-actions">
                <button
                  type="button"
                  className="mp-btn-outline"
                  disabled={submittingReview}
                  onClick={() => setReviewTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="mp-btn-primary" disabled={submittingReview}>
                  {submittingReview ? 'Submitting...' : 'Submit Review'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </div>
  );
}
