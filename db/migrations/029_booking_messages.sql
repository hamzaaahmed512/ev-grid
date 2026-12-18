BEGIN;

ALTER TABLE public.platform_notifications DROP CONSTRAINT platform_notifications_href_check;
ALTER TABLE public.platform_notifications ADD CONSTRAINT platform_notifications_href_check CHECK (href IN (
  '/application-status', '/dashboard/bookings', '/notifications',
  '/dashboard/host/reviews', '/dashboard/station/reviews',
  '/dashboard/host/earnings', '/dashboard/station/earnings',
  '/dashboard/host/bookings', '/dashboard/station/bookings'
));

CREATE TABLE public.booking_messages (
  id uuid PRIMARY KEY,
  booking_id integer NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sealed_body text NOT NULL CHECK (length(sealed_body) BETWEEN 32 AND 12000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (sender_id <> recipient_id)
);

CREATE INDEX booking_messages_recent_idx
  ON public.booking_messages(booking_id, created_at DESC, id DESC);

ALTER TABLE public.booking_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_messages FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.booking_message_exchange(
  actor uuid, reservation integer, message_id uuid DEFAULT NULL, ciphertext text DEFAULT NULL
) RETURNS TABLE(id uuid, sender_id uuid, sealed_body text, created_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  driver uuid;
  operator uuid;
  recipient uuid;
  location_type text;
BEGIN
  SELECT customer.supabase_uid, owner_account.supabase_uid, s.type
    INTO driver, operator, location_type
    FROM public.bookings b
    JOIN public.stations s ON s.id = b.station_id
    JOIN public.users customer ON customer.id = b.user_id
    LEFT JOIN public.users owner_account ON owner_account.id = s.owner_id
    WHERE b.id = reservation;

  IF actor IS NULL OR driver IS NULL OR operator IS NULL OR driver = operator
    OR (actor <> driver AND actor <> operator) THEN
    RAISE EXCEPTION 'Booking conversation unavailable' USING ERRCODE='42501';
  END IF;

  IF message_id IS NOT NULL AND ciphertext IS NOT NULL THEN
    recipient := CASE WHEN actor = driver THEN operator ELSE driver END;
    INSERT INTO public.booking_messages(id, booking_id, sender_id, recipient_id, sealed_body)
      VALUES (message_id, reservation, actor, recipient, ciphertext)
      ON CONFLICT ON CONSTRAINT booking_messages_pkey DO NOTHING;
    IF FOUND THEN
      INSERT INTO public.platform_notifications(user_id, event_key, message, href)
        VALUES (
          recipient, 'booking-message:' || message_id, 'New message for reservation #' || reservation,
          CASE WHEN actor = operator THEN '/dashboard/bookings'
               WHEN location_type = 'P2P' THEN '/dashboard/host/bookings'
               ELSE '/dashboard/station/bookings' END
        )
        ON CONFLICT ON CONSTRAINT platform_notifications_user_id_event_key_key DO NOTHING;
    ELSIF NOT EXISTS (
      SELECT 1 FROM public.booking_messages m
      WHERE m.id = message_id AND m.booking_id = reservation AND m.sender_id = actor
        AND m.recipient_id = recipient
    ) THEN
      RAISE EXCEPTION 'Message ID already in use' USING ERRCODE='23505';
    END IF;
  END IF;

  RETURN QUERY SELECT m.id, m.sender_id, m.sealed_body, m.created_at
    FROM public.booking_messages m
    WHERE m.booking_id = reservation AND actor IN (m.sender_id, m.recipient_id)
    ORDER BY m.created_at DESC, m.id DESC LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.booking_message_exchange(uuid, integer, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_message_exchange(uuid, integer, uuid, text) TO service_role;

COMMIT;
