-- ============================================================
-- Enable Supabase Realtime for all ReviewLoop tables
-- Run this in: Supabase Dashboard > SQL Editor > New query
-- ============================================================

-- Idempotently add tables to the supabase_realtime publication
-- (Supabase creates this publication by default)
-- Using ADD TABLE IF NOT EXISTS requires PG16+; for safety we use DO blocks

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'books'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE books;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'reviewers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE reviewers;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'assignments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE assignments;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'payments'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE payments;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'generated_reviews'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE generated_reviews;
  END IF;
END $$;

-- ============================================================
-- Verify: check which tables are in the publication
-- ============================================================
-- SELECT * FROM pg_publication_tables WHERE pubname = 'supabase_realtime';
