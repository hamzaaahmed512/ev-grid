import { createClient as createServiceClient } from '@supabase/supabase-js';
import type { User } from '@supabase/supabase-js';
import { readRoles } from '@/lib/roles';
import { createClient } from '@/lib/supabase/server';
import { platformSession, platformFailure } from '@/lib/platform-server';
import { json, readBody } from '@/lib/partner-server';
import { sendSupportEmail } from '@/lib/email';

type ServerSupabaseClient = Awaited<ReturnType<typeof createClient>>;

type StationReviewDbRow = {
  id: number | string;
  booking_id: number | null;
  station_id: number;
  author_id: string;
  rating: number;
  body: string | null;
  reply: string | null;
  hidden: boolean | null;
  created_at: string;
  updated_at?: string | null;
};

function sanitizeBody(raw: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Comment must be text.' };
  }
  const stripped = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]*>/g, '')
    .trim();
  if (!stripped) {
    return { ok: true, value: null };
  }
  if (stripped.length > 500) {
    return { ok: false, error: 'Comment must be 500 characters or fewer.' };
  }
  return { ok: true, value: stripped };
}

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function getServiceLookupClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return null;
  }
  return createServiceClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function resolveAppUserIdWithClient(
  lookupClient: Pick<ServerSupabaseClient, 'from'>,
  authUser: Pick<User, 'id' | 'email' | 'user_metadata'>,
  allowLink: boolean
): Promise<number | null> {
  const authUserId = authUser.id;

  const byUid = await lookupClient
    .from('users')
    .select('id, supabase_uid')
    .eq('supabase_uid', authUserId)
    .maybeSingle();
  if (byUid.error) {
    console.error('resolveAppUserId by supabase_uid failed:', byUid.error);
  }
  if (byUid.data?.id != null) {
    return Number(byUid.data.id);
  }

  const byIdText = await lookupClient
    .from('users')
    .select('id, supabase_uid')
    .filter('id::text', 'eq', authUserId)
    .maybeSingle();
  if (byIdText.error) {
    console.error('resolveAppUserId by id::text failed:', byIdText.error);
  }
  if (byIdText.data?.id != null) {
    return Number(byIdText.data.id);
  }

  const normalizedEmail = typeof authUser.email === 'string' ? authUser.email.trim().toLowerCase() : '';
  if (normalizedEmail) {
    const byEmail = await lookupClient
      .from('users')
      .select('id, supabase_uid')
      .ilike('email', normalizedEmail)
      .maybeSingle();
    if (byEmail.error) {
      console.error('resolveAppUserId by email failed:', byEmail.error);
    }
    if (byEmail.data?.id != null) {
      const appId = Number(byEmail.data.id);
      if (allowLink && !byEmail.data.supabase_uid) {
        const linkResult = await lookupClient
          .from('users')
          .update({ supabase_uid: authUserId })
          .eq('id', appId)
          .is('supabase_uid', null);
        if (linkResult.error) {
          console.error('resolveAppUserId linking supabase_uid failed:', linkResult.error);
        }
      }
      return appId;
    }
  }

  return null;
}

async function resolveAppUserId(
  client: ServerSupabaseClient,
  authUser: Pick<User, 'id' | 'email' | 'user_metadata'>
): Promise<number | null> {
  const sessionResolved = await resolveAppUserIdWithClient(client, authUser, true);
  if (sessionResolved != null) {
    return sessionResolved;
  }

  const serviceClient = getServiceLookupClient();
  if (!serviceClient) {
    return null;
  }

  return resolveAppUserIdWithClient(serviceClient, authUser, true);
}

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const stationIdParam = query.get('stationId');

    // Station rating & review query: /api/reviews?stationId=123
    if (stationIdParam !== null) {
      const stationId = parsePositiveInt(stationIdParam);
      if (!stationId) {
        return json({ error: 'Valid stationId is required.' }, 400);
      }

      const client = await createClient();

      const { data: stationRow, error: stationError } = await client
        .from('stations')
        .select('id, rating')
        .eq('id', stationId)
        .maybeSingle();
      if (stationError) {
        console.error('GET /api/reviews station lookup failed:', stationError);
        return json({
          stationId,
          avg_rating: null,
          review_count: 0,
          reviews: [],
        });
      }
      if (!stationRow) {
        return json({ error: 'Station not found.' }, 404);
      }

      const { data: reviewRows, error: reviewsError } = await client
        .from('station_reviews')
        .select('id, booking_id, station_id, author_id, rating, body, reply, hidden, created_at, updated_at')
        .eq('station_id', stationId)
        .neq('hidden', true)
        .order('created_at', { ascending: false });
      if (reviewsError) {
        console.error('GET /api/reviews station_reviews query failed:', reviewsError);
        return json({
          stationId,
          avg_rating: null,
          review_count: 0,
          reviews: [],
        });
      }

      const rows = (reviewRows ?? []) as StationReviewDbRow[];
      const authorUuids = [
        ...new Set(
          rows
            .map(r => (typeof r.author_id === 'string' ? r.author_id.trim() : ''))
            .filter(Boolean)
        ),
      ];

      const nameByUuid = new Map<string, string>();
      if (authorUuids.length > 0) {
        const { data: usersData, error: usersError } = await client
          .from('users')
          .select('supabase_uid, name')
          .in('supabase_uid', authorUuids);
        if (usersError) {
          console.error('GET /api/reviews users name lookup failed:', usersError);
        } else if (usersData) {
          for (const u of usersData as Array<{ supabase_uid?: string | null; name?: string | null }>) {
            const uid = (u.supabase_uid || '').trim();
            if (!uid) continue;
            const display = (u.name || '').trim() || 'EV Driver';
            nameByUuid.set(uid, display);
          }
        }
      }

      let currentAuthUuid: string | null = null;
      try {
        const {
          data: { user: authUser },
        } = await client.auth.getUser();
        currentAuthUuid = authUser?.id ?? null;
      } catch {
        currentAuthUuid = null;
      }

      const reviews = rows.map(row => {
        const authorUuid = String(row.author_id ?? '');
        const cleanBody = row.body ?? null;
        return {
          id: row.id,
          booking_id: row.booking_id ?? null,
          station_id: Number(row.station_id),
          author_id: authorUuid,
          author: nameByUuid.get(authorUuid) ?? 'EV Driver',
          author_name: nameByUuid.get(authorUuid) ?? 'EV Driver',
          rating: Number(row.rating),
          body: cleanBody,
          comment: cleanBody,
          reply: row.reply ?? null,
          created_at: row.created_at,
          updated_at: row.updated_at ?? row.created_at,
          is_owner: Boolean(currentAuthUuid && authorUuid === currentAuthUuid),
        };
      });

      const reviewCount = reviews.length;
      const computedAvg =
        reviewCount > 0
          ? Number(
              (
                reviews.reduce((sum, item) => sum + (Number.isFinite(item.rating) ? item.rating : 0), 0) /
                reviewCount
              ).toFixed(1)
            )
          : null;

      return json({
        stationId,
        avg_rating: computedAvg,
        review_count: reviewCount,
        reviews,
      });
    }

    // Existing reservation/moderation review feed: /api/reviews?station=1&page=1
    const station = Number(query.get('station'));
    const page = Number(query.get('page') || 1);
    if (!Number.isSafeInteger(station) || station < 1 || !Number.isInteger(page) || page < 1 || page > 100000) {
      return json({ error: 'Invalid review filters.' }, 400);
    }
    const client = await createClient();
    const result = await client.rpc('public_station_reviews', { station, requested_page: page });
    if (result.error) throw result.error;
    return json(result.data);
  } catch (error) {
    console.error('GET /api/reviews failed:', error);
    return platformFailure(error, 'reviews');
  }
}

export async function POST(request: Request) {
  try {
    const { client, user } = await platformSession(request);
    const rawBody = await readBody(request);
    const body = (rawBody && typeof rawBody === 'object' ? rawBody : {}) as Record<string, unknown>;

    // Station star rating & optional comment (create or update current user's review)
    if (body.stationId !== undefined && body.action === undefined) {
      const stationId = parsePositiveInt(body.stationId);
      if (!stationId) {
        return json({ error: 'Valid stationId is required.' }, 400);
      }

      const ratingValue = body.rating;
      if (
        typeof ratingValue !== 'number' ||
        !Number.isInteger(ratingValue) ||
        ratingValue < 1 ||
        ratingValue > 5
      ) {
        return json({ error: 'Rating must be a whole number from 1 to 5.' }, 400);
      }

      const rawCommentInput = body.body !== undefined ? body.body : body.comment;
      const commentCheck = sanitizeBody(rawCommentInput);
      if (!commentCheck.ok) {
        return json({ error: commentCheck.error }, 400);
      }

      const roles = await readRoles(client, user.id);
      if (!roles.includes('driver')) {
        return json({ error: 'Only driver accounts can rate charging stations.' }, 403);
      }

      const { data: stationRow, error: stationError } = await client
        .from('stations')
        .select('id, owner_id')
        .eq('id', stationId)
        .maybeSingle();
      if (stationError) {
        console.error('POST /api/reviews station lookup failed:', stationError);
        throw stationError;
      }
      if (!stationRow) {
        return json({ error: 'Station not found.' }, 404);
      }

      const appUserId = await resolveAppUserId(client, user);
      if (!appUserId) {
        console.error('POST /api/reviews missing public.users profile for auth user:', user.id);
        return json(
          { error: 'Your account profile is not set up yet. Please contact support.' },
          403
        );
      }

      if (stationRow.owner_id != null && Number(stationRow.owner_id) === appUserId) {
        return json({ error: 'Station owners cannot rate their own station.' }, 403);
      }

      const { data: completedBookings, error: bookingError } = await client
        .from('bookings')
        .select('id')
        .eq('station_id', stationId)
        .eq('user_id', appUserId)
        .ilike('status', 'COMPLETED')
        .order('id', { ascending: false })
        .limit(1);
      if (bookingError) {
        console.error('POST /api/reviews completed booking lookup failed:', bookingError);
        throw bookingError;
      }
      if (!completedBookings || completedBookings.length === 0) {
        return json(
          { error: 'You can rate this station after a completed charging session.' },
          403
        );
      }

      const completedBookingId = Number(completedBookings[0].id);
      const dbWriter = getServiceLookupClient() ?? client;

      // Never trust author_id or user_id from request body; always use verified session user.id UUID.
      const { data: existingReview, error: existingError } = await dbWriter
        .from('station_reviews')
        .select('id, booking_id')
        .eq('station_id', stationId)
        .eq('author_id', user.id)
        .maybeSingle();
      if (existingError) {
        console.error('POST /api/reviews existing review lookup failed:', existingError);
        throw existingError;
      }

      if (existingReview) {
        const { data: updatedRow, error: updateError } = await dbWriter
          .from('station_reviews')
          .update({
            rating: ratingValue,
            body: commentCheck.value,
            booking_id: existingReview.booking_id ?? completedBookingId,
          })
          .eq('id', existingReview.id)
          .eq('author_id', user.id)
          .select('id, booking_id, station_id, author_id, rating, body, created_at, updated_at')
          .single();
        if (updateError) {
          console.error('POST /api/reviews update failed:', updateError);
          throw updateError;
        }

        return json(
          {
            saved: true,
            updated: true,
            review: {
              ...updatedRow,
              comment: updatedRow.body ?? null,
            },
          },
          200
        );
      }

      const { data: insertedRow, error: insertError } = await dbWriter
        .from('station_reviews')
        .insert({
          station_id: stationId,
          author_id: user.id,
          booking_id: completedBookingId,
          rating: ratingValue,
          body: commentCheck.value,
        })
        .select('id, booking_id, station_id, author_id, rating, body, created_at, updated_at')
        .single();
      if (insertError) {
        console.error('POST /api/reviews insert failed:', insertError);
        throw insertError;
      }

      return json(
        {
          saved: true,
          updated: false,
          review: {
            ...insertedRow,
            comment: insertedRow.body ?? null,
          },
        },
        201
      );
    }

    // Existing reservation review & moderation actions
    const moderationComment =
      typeof body.comment === 'string' ? body.comment : typeof body.body === 'string' ? body.body : '';
    if (typeof moderationComment !== 'string' || moderationComment.trim().length < 3 || moderationComment.length > 2000) {
      return json({ error: 'Enter 3–2000 characters.' }, 400);
    }
    if (body.action === 'create' && !(await readRoles(client, user.id)).includes('driver')) {
      return json({ error: 'Only driver accounts can submit a reservation review.' }, 403);
    }

    let result;
    if (
      body.action === 'create' &&
      Number.isSafeInteger(body.booking) &&
      Number(body.booking) > 0 &&
      Number.isInteger(body.rating) &&
      Number(body.rating) >= 1 &&
      Number(body.rating) <= 5
    ) {
      result = await client.rpc('write_station_review', {
        booking: body.booking,
        stars: body.rating,
        comment: moderationComment,
      });
    } else if (
      typeof body.action === 'string' &&
      ['reply', 'report', 'hide', 'restore'].includes(body.action) &&
      Number.isSafeInteger(body.id) &&
      Number(body.id) > 0
    ) {
      result = await client.rpc('act_station_review', {
        review: body.id,
        decision: body.action,
        comment: moderationComment,
      });
    } else {
      return json({ error: 'Invalid review action.' }, 400);
    }

    if (result.error) throw result.error;
    if (body.action === 'report') {
      await sendSupportEmail({
        replyTo: user.email ?? undefined,
        subject: `EV Grid review reported (#${body.id})`,
        text: `Review #${body.id} was reported for moderation.\nReporter: ${user.email || user.id}\n\nReason:\n${moderationComment.trim()}`,
      }).catch(() => {});
    }
    return json({ saved: true });
  } catch (error) {
    console.error('POST /api/reviews failed:', error);
    return platformFailure(error, 'reviews');
  }
}

export async function DELETE(request: Request) {
  try {
    const { client, user } = await platformSession(request);
    const url = new URL(request.url);
    let stationIdParam = url.searchParams.get('stationId');

    if (!stationIdParam) {
      try {
        const rawBody = await readBody(request);
        if (rawBody && typeof rawBody === 'object' && 'stationId' in rawBody) {
          stationIdParam = String((rawBody as Record<string, unknown>).stationId ?? '');
        }
      } catch {
        // Ignore empty DELETE body
      }
    }

    const stationId = parsePositiveInt(stationIdParam);
    if (!stationId) {
      return json({ error: 'Valid stationId is required.' }, 400);
    }

    const appUserId = await resolveAppUserId(client, user);
    if (!appUserId) {
      console.error('DELETE /api/reviews missing public.users profile for auth user:', user.id);
      return json(
        { error: 'Your account profile is not set up yet. Please contact support.' },
        403
      );
    }

    const dbWriter = getServiceLookupClient() ?? client;

    const { data: deletedRows, error: deleteError } = await dbWriter
      .from('station_reviews')
      .delete()
      .eq('station_id', stationId)
      .eq('author_id', user.id)
      .select('id');
    if (deleteError) {
      console.error('DELETE /api/reviews failed:', deleteError);
      throw deleteError;
    }

    if (!deletedRows || deletedRows.length === 0) {
      return json({ error: 'Review not found.' }, 404);
    }

    return json({ deleted: true, id: deletedRows[0].id });
  } catch (error) {
    console.error('DELETE /api/reviews failed:', error);
    return platformFailure(error, 'reviews');
  }
}