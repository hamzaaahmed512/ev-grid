'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { CalendarDays, EyeOff, MapPin, MessageSquareText, Pencil, RefreshCw, Star, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { EmptyState, ErrorNotice, LoadingState } from '@/components/Interface';
import styles from './reviews.module.css';

type MyReview = {
  id: number | string;
  booking_id: number | null;
  station_id: number;
  station_name: string;
  station_city: string | null;
  station_address: string | null;
  rating: number;
  body: string | null;
  reply: string | null;
  hidden: boolean;
  created_at: string;
  updated_at: string;
};

type PendingReview = {
  booking_id: number;
  station_id: number;
  station_name: string;
  station_city: string | null;
  station_address: string | null;
  completed_at: string;
};

type ReviewsMeResponse = {
  mine: MyReview[];
  pending: PendingReview[];
};

const FETCH_TIMEOUT_MS = 4000;
const MAX_COMMENT_LENGTH = 500;

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

async function fetchWithTimeout(input: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(input, {
      ...init,
      credentials: 'include',
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The request timed out. Please try again.');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

async function readErrorMessage(response: Response, fallback: string) {
  const text = await response.text().catch(() => '');
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text) as { error?: string; detail?: string };
    return parsed.error || parsed.detail || fallback;
  } catch {
    return text.length < 200 ? text : fallback;
  }
}

/** Read-only 5-star display matching Station portal Reviews (rounded Lucide stars in #f5a524 / #d5dde2). */
function ReviewStars({ value, size = 16, label }: { value: number; size?: number; label: string }) {
  const rounded = Math.round(Number(value) || 0);
  return (
    <span className={styles.stars} role="img" aria-label={`${label}: ${rounded} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map(n => (
        <Star key={n} size={size} aria-hidden="true" data-on={n <= rounded || undefined} />
      ))}
    </span>
  );
}

/** Interactive 1-5 star selector matching Station portal star SVG, rounded corners, and amber/gray colors. */
function ReviewStarInput({
  value,
  onChange,
  disabled,
  label,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled: boolean;
  label: string;
}) {
  const [hovered, setHovered] = useState<number | null>(null);
  const active = hovered !== null ? hovered : value;

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, current: number) {
    if (disabled) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      onChange(current >= 5 ? 1 : current + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      onChange(current <= 1 ? 5 : current - 1);
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={styles.starGroup}
      onMouseLeave={() => setHovered(null)}
    >
      {[1, 2, 3, 4, 5].map(n => {
        const starText = `${n} ${n === 1 ? 'star' : 'stars'}`;
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={starText}
            disabled={disabled}
            data-on={n <= active || undefined}
            className={styles.starButton}
            onMouseEnter={() => {
              if (!disabled) setHovered(n);
            }}
            onFocus={() => {
              if (!disabled) setHovered(n);
            }}
            onBlur={() => setHovered(null)}
            onClick={() => {
              if (!disabled) onChange(n);
            }}
            onKeyDown={event => handleKeyDown(event, n)}
          >
            <Star size={22} aria-hidden="true" />
            <span className="sr-only">{starText}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function DriverReviewsPage() {
  const { user, loading: authLoading } = useAuth();

  const [mine, setMine] = useState<MyReview[]>([]);
  const [pending, setPending] = useState<PendingReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [ratingStationId, setRatingStationId] = useState<number | null>(null);
  const [editingStationId, setEditingStationId] = useState<number | null>(null);
  const [confirmDeleteStationId, setConfirmDeleteStationId] = useState<number | null>(null);
  const [rating, setRating] = useState<number>(0);
  const [comment, setComment] = useState<string>('');
  const [formError, setFormError] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);

  const submitLockRef = useRef<boolean>(false);
  const deleteLockRef = useRef<boolean>(false);
  const hasLoadedRef = useRef<boolean>(false);

  const load = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!silent) {
      setLoading(!hasLoadedRef.current);
      setRefreshing(true);
      setError('');
    }
    try {
      const response = await fetchWithTimeout('/api/reviews/me', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, 'Your ratings and reviews could not be loaded.'));
      }
      const data = (await response.json()) as Partial<ReviewsMeResponse>;
      setMine(Array.isArray(data.mine) ? data.mine : []);
      setPending(Array.isArray(data.pending) ? data.pending : []);
      hasLoadedRef.current = true;
    } catch (err) {
      if (!silent) {
        setError(err instanceof Error ? err.message : 'Your ratings and reviews could not be loaded.');
      }
    } finally {
      if (!silent) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!authLoading && user?.id) {
      void load();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user?.id, load]);

  function openRateForm(item: PendingReview) {
    setFormError('');
    setNotice('');
    setConfirmDeleteStationId(null);
    setEditingStationId(null);
    setRatingStationId(item.station_id);
    setRating(0);
    setComment('');
  }

  function openEditForm(review: MyReview) {
    setFormError('');
    setNotice('');
    setConfirmDeleteStationId(null);
    setRatingStationId(null);
    setEditingStationId(review.station_id);
    setRating(Number(review.rating) || 0);
    setComment(review.body ?? '');
  }

  function closeForms() {
    if (submitting || deleting) return;
    setFormError('');
    setRatingStationId(null);
    setEditingStationId(null);
    setRating(0);
    setComment('');
  }

  async function handleSubmitReview(
    event: FormEvent<HTMLFormElement>,
    target: { mode: 'create'; item: PendingReview } | { mode: 'edit'; review: MyReview }
  ) {
    event.preventDefault();
    if (submitting || deleting || submitLockRef.current) return;

    setFormError('');
    setNotice('');

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      setFormError('Please select a rating from 1 to 5 stars.');
      return;
    }

    const trimmedComment = comment.trim();
    if (trimmedComment.length > MAX_COMMENT_LENGTH) {
      setFormError(`Comment must be ${MAX_COMMENT_LENGTH} characters or fewer.`);
      return;
    }

    const stationId = target.mode === 'create' ? target.item.station_id : target.review.station_id;

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const response = await fetchWithTimeout('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stationId,
          rating,
          comment: trimmedComment,
        }),
      });
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, 'Could not save your review.'));
      }

      const payload = (await response.json()) as {
        review?: {
          id?: number | string;
          booking_id?: number | null;
          station_id?: number;
          rating?: number;
          body?: string | null;
          created_at?: string;
          updated_at?: string | null;
        };
      };

      const saved = payload.review;
      const nowIso = new Date().toISOString();

      if (target.mode === 'create') {
        const createdReview: MyReview = {
          id: saved?.id ?? `temp-${stationId}`,
          booking_id: saved?.booking_id ?? target.item.booking_id,
          station_id: stationId,
          station_name: target.item.station_name,
          station_city: target.item.station_city,
          station_address: target.item.station_address,
          rating: Number(saved?.rating ?? rating),
          body: saved?.body !== undefined ? saved.body : trimmedComment || null,
          reply: null,
          hidden: false,
          created_at: saved?.created_at ?? nowIso,
          updated_at: saved?.updated_at ?? saved?.created_at ?? nowIso,
        };
        setPending(prev => prev.filter(entry => entry.station_id !== stationId));
        setMine(prev => [createdReview, ...prev.filter(entry => entry.station_id !== stationId)]);
        setRatingStationId(null);
        setNotice('Thanks for your review.');
      } else {
        setMine(prev =>
          prev.map(entry =>
            entry.station_id === stationId
              ? {
                  ...entry,
                  rating: Number(saved?.rating ?? rating),
                  body: saved?.body !== undefined ? saved.body : trimmedComment || null,
                  updated_at: saved?.updated_at ?? nowIso,
                }
              : entry
          )
        );
        setEditingStationId(null);
        setNotice('Review updated.');
      }

      setRating(0);
      setComment('');
      void load({ silent: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save your review.');
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  }

  async function handleConfirmDelete(review: MyReview) {
    if (deleting || submitting || deleteLockRef.current) return;

    setFormError('');
    setNotice('');
    deleteLockRef.current = true;
    setDeleting(true);
    try {
      const response = await fetchWithTimeout(
        `/api/reviews?stationId=${encodeURIComponent(String(review.station_id))}`,
        { method: 'DELETE' }
      );
      if (!response.ok) {
        throw new Error(await readErrorMessage(response, 'Could not delete your review.'));
      }

      setMine(prev => prev.filter(entry => entry.station_id !== review.station_id));
      setConfirmDeleteStationId(null);
      setNotice('Your review was removed.');
      void load({ silent: true });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not delete your review.');
    } finally {
      setDeleting(false);
      deleteLockRef.current = false;
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Ratings &amp; reviews</h1>
          <p>Rate stations after completed charging sessions and manage the reviews you have written.</p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => void load()}
            disabled={loading || refreshing}
            aria-label="Refresh ratings and reviews"
            title="Refresh"
          >
            <RefreshCw size={18} aria-hidden="true" className={refreshing ? styles.spin : undefined} />
          </button>
          <Link className="btn btn-primary" href="/dashboard/driver?view=explore">
            Find a charger
          </Link>
        </div>
      </header>

      {error && <ErrorNotice message={error} retry={() => void load()} />}
      {notice && (
        <p className="ui-notice success" role="status">
          {notice}
        </p>
      )}

      {loading ? (
        <LoadingState label="Loading your ratings and reviews…" />
      ) : (
        <>
          <section className={styles.section} aria-labelledby="ready-to-review-heading">
            <div className={styles.sectionHeader}>
              <h2 id="ready-to-review-heading">
                Ready to review <span className={styles.count}>{pending.length}</span>
              </h2>
            </div>

            {pending.length === 0 ? (
              <EmptyState
                title="No completed bookings waiting"
                description="No completed bookings yet. Book and complete a charging session to leave a review."
                action={
                  <Link className="btn btn-primary" href="/dashboard/driver?view=explore">
                    Find a charger
                  </Link>
                }
              />
            ) : (
              <div className={styles.grid}>
                {pending.map(item => {
                  const isRating = ratingStationId === item.station_id;
                  return (
                    <article key={`${item.station_id}-${item.booking_id}`} className={styles.card}>
                      <div className={styles.cardHead}>
                        <span className={styles.ratingBadge} aria-hidden="true">
                          <Star size={20} />
                        </span>
                        <div className={styles.cardTitleGroup}>
                          <h3>{item.station_name}</h3>
                          <p className={styles.meta}>
                            <span className={styles.metaItem}>
                              <MapPin size={14} aria-hidden="true" />
                              {item.station_city || 'City unlisted'}
                            </span>
                            <span className={styles.metaItem}>
                              <CalendarDays size={14} aria-hidden="true" />
                              Completed {formatDate(item.completed_at)}
                            </span>
                          </p>
                        </div>
                        {!isRating && (
                          <button
                            type="button"
                            className={`${styles.primaryBtn} ${styles.cardActionEnd}`}
                            disabled={submitting || deleting}
                            onClick={() => openRateForm(item)}
                          >
                            <Star size={16} aria-hidden="true" />
                            Rate now
                          </button>
                        )}
                      </div>

                      {isRating && (
                        <ReviewForm
                          idPrefix={`rate-${item.station_id}`}
                          ratingLabel="Your rating (1 to 5 stars)"
                          ratingAriaLabel={`Rate ${item.station_name} from 1 to 5 stars`}
                          placeholder="Share how your charging session went (optional)"
                          submitLabel="Submit review"
                          submittingLabel="Submitting…"
                          rating={rating}
                          comment={comment}
                          formError={formError}
                          submitting={submitting}
                          onRatingChange={next => {
                            setRating(next);
                            if (formError) setFormError('');
                          }}
                          onCommentChange={next => {
                            setComment(next);
                            if (formError) setFormError('');
                          }}
                          onCancel={closeForms}
                          onSubmit={event => void handleSubmitReview(event, { mode: 'create', item })}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className={styles.section} aria-labelledby="your-reviews-heading">
            <div className={styles.sectionHeader}>
              <h2 id="your-reviews-heading">
                Your reviews <span className={styles.count}>{mine.length}</span>
              </h2>
            </div>

            {mine.length === 0 ? (
              <EmptyState
                title="No reviews yet"
                description="You have not written any reviews yet."
              />
            ) : (
              <div className={styles.grid}>
                {mine.map(review => {
                  const isEditing = editingStationId === review.station_id;
                  const isConfirmingDelete = confirmDeleteStationId === review.station_id;
                  const wasEdited = Boolean(
                    review.updated_at &&
                      review.created_at &&
                      Date.parse(review.updated_at) - Date.parse(review.created_at) > 1000
                  );

                  return (
                    <article
                      key={String(review.id)}
                      className={styles.card}
                      data-hidden={review.hidden || undefined}
                    >
                      <header className={styles.cardHead}>
                        <span className={styles.ratingBadge} aria-hidden="true">
                          {review.rating}
                        </span>
                        <div className={styles.cardTitleGroup}>
                          <ReviewStars value={review.rating} label={review.station_name} />
                          <p className={styles.meta}>
                            <Link
                              className={styles.stationLink}
                              href={`/?section=Find+Chargers&station=${review.station_id}`}
                            >
                              <strong>{review.station_name}</strong>
                            </Link>
                            {review.station_city && <span>· {review.station_city}</span>}
                            <span>
                              · {formatDate(review.created_at)}
                              {wasEdited ? ' · Edited' : ''}
                            </span>
                          </p>
                        </div>

                        {review.hidden && (
                          <span className={styles.hiddenBadge}>
                            <EyeOff size={13} aria-hidden="true" />
                            Hidden by moderator
                          </span>
                        )}
                      </header>

                      {!isEditing && (
                        <>
                          {review.body ? (
                            <p className={styles.commentBody}>{review.body}</p>
                          ) : (
                            <p className={styles.mutedNote}>No written comment.</p>
                          )}

                          {review.reply && (
                            <blockquote className={styles.replyBox}>
                              <strong>
                                <MessageSquareText size={15} aria-hidden="true" />
                                Station reply
                              </strong>
                              <p>{review.reply}</p>
                            </blockquote>
                          )}

                          {!isConfirmingDelete ? (
                            <div className={styles.actions}>
                              <button
                                type="button"
                                className={styles.ghostBtn}
                                disabled={submitting || deleting}
                                onClick={() => openEditForm(review)}
                              >
                                <Pencil size={15} aria-hidden="true" />
                                Edit
                              </button>
                              <button
                                type="button"
                                className={styles.dangerOutlineBtn}
                                disabled={submitting || deleting}
                                onClick={() => {
                                  setFormError('');
                                  setNotice('');
                                  setRatingStationId(null);
                                  setEditingStationId(null);
                                  setConfirmDeleteStationId(review.station_id);
                                }}
                              >
                                <Trash2 size={15} aria-hidden="true" />
                                Delete
                              </button>
                            </div>
                          ) : (
                            <div className={styles.confirmBox} role="alert">
                              <p>
                                Are you sure you want to delete your review for{' '}
                                <strong>{review.station_name}</strong>? This action cannot be undone.
                              </p>
                              {formError && (
                                <p className="partner-alert" role="alert">
                                  {formError}
                                </p>
                              )}
                              <div className={styles.actions}>
                                <button
                                  type="button"
                                  className={styles.dangerSolidBtn}
                                  disabled={deleting}
                                  onClick={() => void handleConfirmDelete(review)}
                                >
                                  {deleting ? 'Deleting…' : 'Yes, delete'}
                                </button>
                                <button
                                  type="button"
                                  className={styles.ghostBtn}
                                  disabled={deleting}
                                  onClick={() => {
                                    if (!deleting) {
                                      setFormError('');
                                      setConfirmDeleteStationId(null);
                                    }
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      {isEditing && (
                        <ReviewForm
                          idPrefix={`edit-${review.station_id}`}
                          ratingLabel="Update your rating (1 to 5 stars)"
                          ratingAriaLabel={`Update rating for ${review.station_name} from 1 to 5 stars`}
                          placeholder="Update your review comment (optional)"
                          submitLabel="Save changes"
                          submittingLabel="Saving…"
                          rating={rating}
                          comment={comment}
                          formError={formError}
                          submitting={submitting}
                          onRatingChange={next => {
                            setRating(next);
                            if (formError) setFormError('');
                          }}
                          onCommentChange={next => {
                            setComment(next);
                            if (formError) setFormError('');
                          }}
                          onCancel={closeForms}
                          onSubmit={event => void handleSubmitReview(event, { mode: 'edit', review })}
                        />
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

type ReviewFormProps = {
  idPrefix: string;
  ratingLabel: string;
  ratingAriaLabel: string;
  placeholder: string;
  submitLabel: string;
  submittingLabel: string;
  rating: number;
  comment: string;
  formError: string;
  submitting: boolean;
  onRatingChange: (next: number) => void;
  onCommentChange: (next: string) => void;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** Shared inline star + comment form for creating and editing a station review. */
function ReviewForm({
  idPrefix,
  ratingLabel,
  ratingAriaLabel,
  placeholder,
  submitLabel,
  submittingLabel,
  rating,
  comment,
  formError,
  submitting,
  onRatingChange,
  onCommentChange,
  onCancel,
  onSubmit,
}: ReviewFormProps) {
  const commentId = `${idPrefix}-comment`;
  return (
    <form className={styles.form} onSubmit={onSubmit}>
      <div>
        <span className={styles.fieldLabel}>{ratingLabel}</span>
        <ReviewStarInput
          value={rating}
          onChange={onRatingChange}
          disabled={submitting}
          label={ratingAriaLabel}
        />
      </div>

      <div>
        <label className={styles.fieldLabel} htmlFor={commentId}>
          Optional review comment
        </label>
        <textarea
          id={commentId}
          className={styles.textarea}
          maxLength={MAX_COMMENT_LENGTH}
          value={comment}
          disabled={submitting}
          onChange={event => onCommentChange(event.target.value)}
          placeholder={placeholder}
        />
      </div>

      {formError && (
        <p className="partner-alert" role="alert">
          {formError}
        </p>
      )}

      <div className={styles.formFoot}>
        <small>
          {comment.length} / {MAX_COMMENT_LENGTH} characters
        </small>
        <button type="button" className={styles.ghostBtn} disabled={submitting} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={styles.primaryBtn} disabled={submitting}>
          {submitting ? submittingLabel : submitLabel}
        </button>
      </div>
    </form>
  );
}
