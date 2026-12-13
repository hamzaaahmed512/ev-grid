-- =============================================================================
-- VoltRelay / EV Grid — User Account Soft-Delete Preparation Migration
-- File: db/migrations/20261213_user_account_soft_delete.sql
-- =============================================================================
-- Purpose:
--   Adds non-destructive soft-delete tracking columns to `public.users` so
--   accounts can be deactivated/deleted without physical row deletion,
--   preserving historical bookings, charging sessions, vehicles, and reviews.
--
-- Safety Rules:
--   - ADDITIVE ONLY: no DROP, no DELETE, no UPDATE of existing rows.
--   - Idempotent: safe to re-run cleanly.
--   - Existing users default to account_status = 'active' and deleted_at = NULL.
-- =============================================================================

BEGIN;

ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS account_status VARCHAR(20) NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_users_account_status'
          AND conrelid = 'public.users'::regclass
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT chk_users_account_status
            CHECK (account_status IN ('active', 'deleted'));
    END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_users_active_supabase_uid
    ON public.users (supabase_uid)
    WHERE supabase_uid IS NOT NULL
      AND deleted_at IS NULL
      AND account_status = 'active';

CREATE INDEX IF NOT EXISTS idx_users_deleted_at
    ON public.users (deleted_at)
    WHERE deleted_at IS NOT NULL;

COMMIT;
