-- ============================================================
-- ReviewLoop: Add 'Generated' to assignment_status enum
-- and make reviewer_id nullable on assignments table.
-- Run this in: Supabase Dashboard > SQL Editor > New query
-- ============================================================

-- 1. Add 'Generated' to the assignment_status enum
-- (If the status column uses a CHECK constraint instead of a custom enum type,
--  we handle both cases.)

-- Attempt A: If using a PostgreSQL enum type
DO $$
BEGIN
  -- Try to add the value; ignore if it already exists
  ALTER TYPE assignment_status ADD VALUE IF NOT EXISTS 'Generated';
EXCEPTION
  WHEN undefined_object THEN
    -- The enum type doesn't exist; column probably uses a text CHECK constraint
    NULL;
END $$;

-- Attempt B: If the column uses a CHECK constraint instead of an enum type,
-- drop and recreate the constraint to include 'Generated'.
-- Uncomment the block below ONLY if Attempt A fails:
--
-- ALTER TABLE assignments DROP CONSTRAINT IF EXISTS assignments_status_check;
-- ALTER TABLE assignments ADD CONSTRAINT assignments_status_check
--   CHECK (status IN ('Generated', 'Notified', 'Waiting', 'Ready to Post', 'Submitted', 'Verified', 'Declined'));

-- 2. Make reviewer_id nullable (allow NULL for stub/unassigned rows)
ALTER TABLE assignments ALTER COLUMN reviewer_id DROP NOT NULL;

-- 3. Verify
-- SELECT column_name, is_nullable FROM information_schema.columns
--   WHERE table_name = 'assignments' AND column_name = 'reviewer_id';
