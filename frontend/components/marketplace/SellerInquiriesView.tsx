'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Check, MessageSquare, Phone, Send, ShieldAlert, XCircle } from 'lucide-react';
import { EmptyState, ErrorNotice, LoadingState, PageHeading } from '@/components/Interface';
import { MarketplaceAuthPrompt } from './MarketplaceShell';
import {
  marketplaceApi,
  MarketplaceApiError,
  type InquiryStatus,
  type MarketplaceInquiry,
} from '@/lib/api/marketplace';
import { useAuth } from '@/lib/auth-context';

export default function SellerInquiriesView() {
  const { user, loading: authLoading } = useAuth();

  const [box, setBox] = useState<'received' | 'sent'>('received');
  const [statusFilter, setStatusFilter] = useState<'' | InquiryStatus>('');
  const [inquiries, setInquiries] = useState<MarketplaceInquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [replyDrafts, setReplyDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState('');

  const loadInquiries = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const rows = await marketplaceApi.listInquiries({
        box,
        status: statusFilter || undefined,
      });
      setInquiries(rows);
    } catch (err) {
      setError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load marketplace inquiries.',
      );
    } finally {
      setLoading(false);
    }
  }, [user, box, statusFilter]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadInquiries();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadInquiries]);

  async function handleReplySubmit(event: FormEvent<HTMLFormElement>, inquiryId: number) {
    event.preventDefault();
    const replyText = (replyDrafts[inquiryId] || '').trim();
    if (!replyText) return;
    setBusyId(inquiryId);
    setFeedback('');
    try {
      const updated = await marketplaceApi.replyToInquiry(inquiryId, replyText);
      setInquiries(prev => prev.map(item => (item.id === inquiryId ? updated : item)));
      setReplyDrafts(prev => ({ ...prev, [inquiryId]: '' }));
      setFeedback('Reply sent to buyer.');
    } catch (err) {
      setFeedback(
        err instanceof MarketplaceApiError ? err.message : 'Could not send reply.',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleStatusChange(inquiryId: number, status: 'READ' | 'CLOSED' | 'SPAM') {
    setBusyId(inquiryId);
    setFeedback('');
    try {
      const updated = await marketplaceApi.updateInquiryStatus(inquiryId, status);
      setInquiries(prev => prev.map(item => (item.id === inquiryId ? updated : item)));
    } catch (err) {
      setFeedback(
        err instanceof MarketplaceApiError ? err.message : 'Could not update status.',
      );
    } finally {
      setBusyId(null);
    }
  }

  if (authLoading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading marketplace inquiries" />
      </section>
    );
  }

  if (!user) {
    return (
      <MarketplaceAuthPrompt
        title="Sign in to view marketplace inquiries"
        description="Read and reply to messages from interested buyers or track inquiries you sent to sellers."
        nextPath="/marketplace/seller/inquiries"
      />
    );
  }

  if (loading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading marketplace inquiries" />
      </section>
    );
  }

  return (
    <section className="mp-wrap mp-page">
      <PageHeading
        eyebrow="Seller Hub"
        title="Marketplace inquiries"
        description="Respond to buyer questions on your listings or review inquiries you sent."
        action={
          <Link href="/marketplace/seller/listings" className="btn btn-outline">
            Manage listings
          </Link>
        }
      />

      <div className="mp-toolbar">
        <div className="tab-row" role="tablist" aria-label="Inquiry box" style={{ marginBottom: 0 }}>
          <button
            type="button"
            role="tab"
            aria-selected={box === 'received'}
            className={`tab ${box === 'received' ? 'active' : ''}`}
            onClick={() => setBox('received')}
          >
            Received (Seller)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={box === 'sent'}
            className={`tab ${box === 'sent' ? 'active' : ''}`}
            onClick={() => setBox('sent')}
          >
            Sent (Buyer)
          </button>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
          <span>Status</span>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as '' | InquiryStatus)}
          >
            <option value="">All statuses</option>
            <option value="NEW">New</option>
            <option value="READ">Read</option>
            <option value="REPLIED">Replied</option>
            <option value="CLOSED">Closed</option>
            <option value="SPAM">Spam</option>
          </select>
        </label>
      </div>

      {feedback && (
        <div className="ui-notice" role="status" style={{ marginBottom: 16 }}>
          {feedback}
        </div>
      )}

      {error ? (
        <ErrorNotice message={error} retry={loadInquiries} />
      ) : inquiries.length === 0 ? (
        <EmptyState
          title={box === 'received' ? 'No buyer inquiries yet' : 'No sent inquiries yet'}
          description={
            box === 'received'
              ? 'When buyers message you from your listing pages, their inquiries appear here.'
              : 'Questions you send to marketplace sellers will appear here.'
          }
          action={
            <Link href="/marketplace" className="btn btn-primary">
              Browse marketplace
            </Link>
          }
        />
      ) : (
        <div style={{ display: 'grid', gap: 16 }}>
          {inquiries.map(inquiry => (
            <article key={inquiry.id} className="partner-panel" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <div>
                  <span className="badge gray" style={{ marginRight: 8 }}>
                    {inquiry.status}
                  </span>
                  <strong style={{ fontSize: 15 }}>
                    <Link href={`/marketplace/${inquiry.listing_id}`}>
                      {inquiry.listing_title || `Listing #${inquiry.listing_id}`}
                    </Link>
                  </strong>
                </div>
                <small style={{ color: 'var(--muted)' }}>
                  {new Date(inquiry.created_at).toLocaleString()}
                </small>
              </div>

              <div style={{ background: '#f5f8f6', borderRadius: 12, padding: 14 }}>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
                  {inquiry.message}
                </p>
                {inquiry.contact_phone && (
                  <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--dark)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Phone size={14} aria-hidden="true" />
                    Contact phone: {inquiry.contact_phone}
                  </p>
                )}
              </div>

              {inquiry.seller_reply && (
                <div style={{ borderLeft: '3px solid var(--green)', background: '#edf7f0', borderRadius: 8, padding: '10px 14px' }}>
                  <strong style={{ display: 'block', fontSize: 12, color: 'var(--dark)', marginBottom: 4 }}>
                    Seller reply
                  </strong>
                  <p style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: 14 }}>
                    {inquiry.seller_reply}
                  </p>
                </div>
              )}

              {box === 'received' && inquiry.status !== 'CLOSED' && inquiry.status !== 'SPAM' && (
                <form
                  onSubmit={e => void handleReplySubmit(e, inquiry.id)}
                  style={{ display: 'grid', gap: 10 }}
                >
                  <div className="mp-field">
                    <label htmlFor={`reply-${inquiry.id}`}>
                      <MessageSquare size={14} aria-hidden="true" style={{ verticalAlign: 'middle' }} />{' '}
                      {inquiry.seller_reply ? 'Update reply' : 'Reply to buyer'}
                    </label>
                    <textarea
                      id={`reply-${inquiry.id}`}
                      rows={2}
                      required
                      maxLength={2000}
                      value={replyDrafts[inquiry.id] ?? ''}
                      onChange={e =>
                        setReplyDrafts(prev => ({ ...prev, [inquiry.id]: e.target.value }))
                      }
                      placeholder="Write a helpful response regarding availability, inspection, or pricing…"
                    />
                  </div>
                  <div className="inline-actions">
                    <button
                      type="submit"
                      className="btn btn-primary btn-sm"
                      disabled={busyId === inquiry.id}
                    >
                      <Send size={14} aria-hidden="true" /> Send reply
                    </button>
                    {inquiry.status === 'NEW' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={busyId === inquiry.id}
                        onClick={() => void handleStatusChange(inquiry.id, 'READ')}
                      >
                        <Check size={14} aria-hidden="true" /> Mark read
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={busyId === inquiry.id}
                      onClick={() => void handleStatusChange(inquiry.id, 'CLOSED')}
                    >
                      <XCircle size={14} aria-hidden="true" /> Close
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-quiet btn-sm"
                      disabled={busyId === inquiry.id}
                      onClick={() => void handleStatusChange(inquiry.id, 'SPAM')}
                    >
                      <ShieldAlert size={14} aria-hidden="true" /> Mark spam
                    </button>
                  </div>
                </form>
              )}

              {box === 'sent' && inquiry.status !== 'CLOSED' && (
                <div className="inline-actions">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={busyId === inquiry.id}
                    onClick={() => void handleStatusChange(inquiry.id, 'CLOSED')}
                  >
                    <XCircle size={14} aria-hidden="true" /> Close inquiry
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
