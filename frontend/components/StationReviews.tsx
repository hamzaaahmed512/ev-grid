'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import StarRating from './StarRating';

type StationReviewItem = {
  id: number;
  station_id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at?: string;
  author_name: string;
  is_owner?: boolean;
};

type StationReviewsResponse = {
  stationId: number;
  avg_rating: number | null;
  review_count: number;
  reviews: StationReviewItem[];
};

type Props = {
  station: number;
  onStatsChange?: (stats: { avg_rating: number | null; review_count: number }) => void;
};

const MAX_COMMENT_LENGTH = 500;

export default function StationReviews({ station, onStatsChange }: Props) {
  const { user, loading: authLoading } = useAuth();
  const pathname = usePathname();

  const [reviews, setReviews] = useState<StationReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [hasExistingReview, setHasExistingReview] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const submitLockRef = useRef<boolean>(false);
  const statsCallbackRef = useRef(onStatsChange);
  statsCallbackRef.current = onStatsChange;

  const loadReviews = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`/api/reviews?stationId=${encodeURIComponent(String(station))}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await response.json().catch(() => ({}))) as Partial<StationReviewsResponse> & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data?.error || 'Could not load station reviews.');
      }

      const list = Array.isArray(data.reviews) ? data.reviews : [];
      setReviews(list);

      const mine = list.find(item => Boolean(item.is_owner));
      if (mine) {
        setHasExistingReview(true);
        setRating(Number(mine.rating) || 0);
        setComment(mine.comment ?? '');
      } else {
        setHasExistingReview(false);
        setRating(0);
        setComment('');
      }

      statsCallbackRef.current?.({
        avg_rating: data.avg_rating ?? null,
        review_count: Number(data.review_count ?? list.length),
      });
    } catch (err) {
      setReviews([]);
      setError(err instanceof Error ? err.message : 'Unable to load reviews right now.');
    } finally {
      setLoading(false);
    }
  }, [station]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || submitLockRef.current) return;

    setFormError('');
    setStatusMessage('');

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setFormError('Please select a rating from 1 to 5 stars.');
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
      setFormError(`Comment must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          stationId: station,
          rating,
          comment: trimmedComment,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload?.error || 'Could not save your review.');
      }

      setStatusMessage('Thanks for your review');
      await loadReviews();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save your review.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }

  async function handleDelete() {
    if (!hasExistingReview || deleting || submitting) return;
    setFormError('');
    setStatusMessage('');
    setDeleting(true);
    try {
      const response = await fetch(`/api/reviews?stationId=${encodeURIComponent(String(station))}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        throw new Error(payload?.error || 'Could not delete your review.');
      }

      setHasExistingReview(false);
      setRating(0);
      setComment('');
      setStatusMessage('Your review was removed.');
      await loadReviews();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not delete your review.');
    } finally {
      setDeleting(false);
    }
  }

  const loginHref = pathname
    ? `/login?next=${encodeURIComponent(pathname)}`
    : '/login';

  return (
    <section className="platform-reviews station-detail-section" aria-label="Driver ratings and reviews">
      <h3>Driver ratings and reviews</h3>

      {!authLoading && !user && (
        <div className="partner-alert">
          <p>
            <Link href={loginHref} className="link-button">
              Sign in to rate this station
            </Link>
          </p>
        </div>
      )}

      {!authLoading && user && (
        <form className="partner-panel" onSubmit={handleSubmit}>
          <div>
            <label htmlFor={`station-rating-${station}`}>
              {hasExistingReview ? 'Your rating (update)' : 'Your rating (1 to 5 stars)'}
            </label>
            <div style={{ marginTop: 6 }}>
              <StarRating
                mode="input"
                value={rating}
                onChange={next => {
                  setRating(next);
                  if (formError) setFormError('');
                }}
                disabled={submitting || deleting}
                label={`Rate station ${station} from 1 to 5 stars`}
              />
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            <label htmlFor={`station-comment-${station}`}>Optional review comment</label>
            <textarea
              id={`station-comment-${station}`}
              rows={3}
              maxLength={MAX_COMMENT_LENGTH}
              value={comment}
              disabled={submitting || deleting}
              onChange={e => {
                setComment(e.target.value);
                if (formError) setFormError('');
              }}
              placeholder="Share your experience charging at this station (optional)"
            />
            <div className="inline-actions" style={{ justifyContent: 'space-between', marginTop: 4 }}>
              <small>
                {comment.length} / {MAX_COMMENT_LENGTH} characters
              </small>
            </div>
          </div>

          {formError && (
            <p className="partner-alert" role="alert" style={{ marginTop: 10 }}>
              {formError}
            </p>
          )}

          {statusMessage && (
            <p role="status" style={{ marginTop: 10 }}>
              {statusMessage}
            </p>
          )}

          <div className="inline-actions" style={{ marginTop: 12 }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || deleting}
            >
              {submitting
                ? hasExistingReview
                  ? 'Updating…'
                  : 'Submitting…'
                : hasExistingReview
                  ? 'Update review'
                  : 'Submit'}
            </button>

            {hasExistingReview && (
              <button
                type="button"
                className="btn btn-outline"
                disabled={submitting || deleting}
                onClick={handleDelete}
              >
                {deleting ? 'Deleting…' : 'Delete review'}
              </button>
            )}
          </div>
        </form>
      )}

      {error && (
        <p className="partner-alert" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      {loading ? (
        <p role="status" style={{ marginTop: 12 }}>
          Loading reviews…
        </p>
      ) : !error && reviews.length === 0 ? (
        <p style={{ marginTop: 12 }}>No reviews yet.</p>
      ) : (
        <div style={{ marginTop: 12 }}>
          {reviews.map(item => (
            <article key={item.id} className="partner-panel" style={{ marginBottom: 10 }}>
              <div className="inline-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="inline-actions" style={{ gap: 8, alignItems: 'center' }}>
                  <StarRating mode="display" value={item.rating} size={15} label={`${item.rating} star rating`} />
                  <strong>{item.author_name || 'EV Driver'}</strong>
                </span>
                <small>{new Date(item.created_at).toLocaleDateString()}</small>
              </div>
              {item.comment && <p style={{ marginTop: 8 }}>{item.comment}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}