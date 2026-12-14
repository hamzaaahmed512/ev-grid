'use client';
import { useMemo, useState } from 'react';
import { EyeOff, Flag, MessageSquareReply, MessageSquareText, Pencil, RefreshCw, Star, X } from 'lucide-react';
import { partnerRequest } from '@/lib/partner-request';
import styles from './PartnerReviews.module.css';

export type PartnerReview = { id: number; station_id: number; booking_id?: number; rating: number; body: string; reply: string | null; hidden: boolean; created_at?: string; updated_at?: string };
type Filter = 'all' | 'unanswered' | 'answered';

function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return <span className={styles.stars} role="img" aria-label={`${value.toFixed(1).replace(/\.0$/, '')} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map(n => <Star key={n} size={size} aria-hidden="true" data-on={n <= Math.round(value) || undefined} />)}
  </span>;
}

const date = (value?: string) => value ? new Date(value).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }) : '';

export default function PartnerReviews({ reviews, stations, busy, reload }: { reviews: PartnerReview[]; stations: { id: number; name: string }[]; busy: boolean; reload: () => Promise<void> }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [rating, setRating] = useState(0);
  const [station, setStation] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [reporting, setReporting] = useState<number | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const names = useMemo(() => new Map(stations.map(s => [s.id, s.name])), [stations]);

  const visibleReviews = reviews.filter(r => !r.hidden);
  const count = visibleReviews.length;
  const average = count ? visibleReviews.reduce((sum, r) => sum + r.rating, 0) / count : 0;
  const answered = visibleReviews.filter(r => r.reply).length;
  const unanswered = count - answered;
  const distribution = [5, 4, 3, 2, 1].map(n => ({ n, total: visibleReviews.filter(r => r.rating === n).length }));
  const reviewedStations = stations.filter(s => reviews.some(r => r.station_id === s.id));

  const list = reviews
    .filter(r => filter === 'all' || (filter === 'answered' ? !!r.reply : !r.reply && !r.hidden))
    .filter(r => !rating || r.rating === rating)
    .filter(r => !station || String(r.station_id) === station);

  async function send(action: 'reply' | 'report', id: number) {
    setSaving(true); setError(''); setNotice('');
    try {
      await partnerRequest('/api/reviews', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id, comment: draft.trim() }) });
      if (action === 'reply') { await reload(); setNotice('Your response is published.'); }
      else setNotice('Thanks. The review was reported to EV Grid for moderation.');
      setEditing(null); setReporting(null); setDraft('');
    } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
  }
  const open = (kind: 'reply' | 'report', review: PartnerReview) => {
    setError(''); setNotice('');
    if (kind === 'reply') { setReporting(null); setEditing(review.id); setDraft(review.reply || ''); }
    else { setEditing(null); setReporting(review.id); setDraft(''); }
  };

  return <div className={styles.reviews}>
    <section className={styles.summary} aria-label="Rating summary">
      <div className={styles.score}>
        <strong>{count ? average.toFixed(1) : '—'}</strong>
        <Stars value={average} size={20} />
        <span>{count ? `${count} ${count === 1 ? 'review' : 'reviews'}` : 'No reviews yet'}</span>
      </div>
      <ul className={styles.bars} aria-label="Ratings breakdown">
        {distribution.map(({ n, total }) => <li key={n}>
          <button type="button" aria-pressed={rating === n} onClick={() => setRating(rating === n ? 0 : n)} disabled={!total && rating !== n}>
            <span>{n}<Star size={12} aria-hidden="true" /></span>
            <i><b style={{ width: `${count ? total / count * 100 : 0}%` }} /></i>
            <small>{total}</small>
          </button>
        </li>)}
      </ul>
      <div className={styles.replyStats}>
        <div><strong>{count ? Math.round(answered / count * 100) : 0}%</strong><span>Response rate</span></div>
        <div data-alert={unanswered > 0 || undefined}><strong>{unanswered}</strong><span>Awaiting your reply</span></div>
      </div>
    </section>

    <div className={styles.toolbar}>
      <div className={styles.tabs} role="group" aria-label="Filter reviews">
        {([['all', 'All', reviews.length], ['unanswered', 'Needs reply', unanswered], ['answered', 'Replied', answered]] as const).map(([value, label, total]) =>
          <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}<span>{total}</span></button>)}
      </div>
      {reviewedStations.length > 1 && <label className={styles.select}><span className="sr-only">Location</span>
        <select value={station} onChange={e => setStation(e.target.value)}><option value="">All locations</option>{reviewedStations.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {rating > 0 && <button type="button" className={styles.clear} onClick={() => setRating(0)}>{rating} stars <X size={14} aria-hidden="true" /></button>}
      <button type="button" className={styles.refresh} onClick={() => void reload()} disabled={busy} aria-label="Refresh reviews" title="Refresh"><RefreshCw size={17} aria-hidden="true" /></button>
    </div>

    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}

    {list.length ? <ul className={styles.list}>{list.map(review => {
      const name = names.get(review.station_id) || 'Your location';
      return <li key={review.id} className={styles.card} data-hidden={review.hidden || undefined}>
        <header className={styles.cardHead}>
          <span className={styles.avatar} aria-hidden="true">{review.rating}</span>
          <div>
            <Stars value={review.rating} />
            <p>{name}{review.created_at ? ` · ${date(review.created_at)}` : ''}{review.booking_id ? ` · Booking #${review.booking_id}` : ''}</p>
          </div>
          {review.hidden ? <span className={styles.badge} data-tone="muted"><EyeOff size={13} aria-hidden="true" />Hidden by moderation</span>
            : !review.reply && <span className={styles.badge} data-tone="wait">Needs reply</span>}
        </header>
        <blockquote className={styles.body}>{review.body}</blockquote>

        {review.reply && editing !== review.id && <div className={styles.response}>
          <span><MessageSquareText size={15} aria-hidden="true" />Your public response</span>
          <p>{review.reply}</p>
        </div>}

        {editing === review.id && <form className={styles.form} onSubmit={e => { e.preventDefault(); void send('reply', review.id); }}>
          <label htmlFor={`reply-${review.id}`}>{review.reply ? 'Edit your public response' : 'Write a public response'}</label>
          <textarea id={`reply-${review.id}`} autoFocus required minLength={3} maxLength={2000} rows={4} value={draft} onChange={e => setDraft(e.target.value)} placeholder="Thank the driver and address any feedback. Everyone can see your response." />
          <div className={styles.formFoot}><small>{draft.length}/2000</small><button type="button" className={styles.ghost} onClick={() => setEditing(null)} disabled={saving}>Cancel</button><button className={styles.primary} disabled={saving || draft.trim().length < 3}>{saving ? 'Publishing…' : 'Publish response'}</button></div>
        </form>}

        {reporting === review.id && <form className={styles.form} data-tone="danger" onSubmit={e => { e.preventDefault(); void send('report', review.id); }}>
          <label htmlFor={`report-${review.id}`}>Why should EV Grid review this?</label>
          <textarea id={`report-${review.id}`} autoFocus required minLength={3} maxLength={1000} rows={3} value={draft} onChange={e => setDraft(e.target.value)} placeholder="For example: it mentions personal information, or it isn’t about a real visit." />
          <div className={styles.formFoot}><small>Only moderators see this.</small><button type="button" className={styles.ghost} onClick={() => setReporting(null)} disabled={saving}>Cancel</button><button className={styles.danger} disabled={saving || draft.trim().length < 3}>{saving ? 'Sending…' : 'Send report'}</button></div>
        </form>}

        {editing !== review.id && reporting !== review.id && <div className={styles.actions}>
          <button type="button" className={review.reply ? styles.ghost : styles.primary} onClick={() => open('reply', review)} disabled={saving}>
            {review.reply ? <><Pencil size={15} aria-hidden="true" />Edit response</> : <><MessageSquareReply size={15} aria-hidden="true" />Reply</>}
          </button>
          <button type="button" className={styles.link} onClick={() => open('report', review)} disabled={saving}><Flag size={14} aria-hidden="true" />Report</button>
        </div>}
      </li>;
    })}</ul>
      : <div className={styles.empty}>
        <span aria-hidden="true"><Star size={26} /></span>
        <h3>{reviews.length ? 'No reviews match these filters' : 'No reviews yet'}</h3>
        <p>{reviews.length ? 'Try another filter.' : 'Drivers can review a location after a completed reservation. New reviews will appear here.'}</p>
        {reviews.length > 0 && <button type="button" className={styles.ghost} onClick={() => { setFilter('all'); setRating(0); setStation(''); }}>Show all reviews</button>}
      </div>}
  </div>;
}
