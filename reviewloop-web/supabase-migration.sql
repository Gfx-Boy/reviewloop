-- ============================================================
-- ReviewLoop: Add missing columns to Supabase tables
-- Run this in: Supabase Dashboard > SQL Editor > New query
-- ============================================================

-- ---- REVIEWERS TABLE: 14 new columns ----
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS surname text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS country text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS phone_number text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS notes text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS airwallex_beneficiary_id text DEFAULT NULL;
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS sepa_iban text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS sepa_bic_swift text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS sepa_bank_name text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS sepa_bank_country text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS ach_account_number text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS ach_routing_number text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS ach_account_type text DEFAULT 'checking';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS ach_bank_name text DEFAULT '';
ALTER TABLE reviewers ADD COLUMN IF NOT EXISTS full_address text DEFAULT '';

-- ---- BOOKS TABLE: 1 new column ----
ALTER TABLE books ADD COLUMN IF NOT EXISTS country text DEFAULT '';

-- ---- PAYMENTS TABLE: ensure recipient_name exists (may already exist) ----
ALTER TABLE payments ADD COLUMN IF NOT EXISTS recipient_name text DEFAULT '';

-- ============================================================
-- FIX: NULL-out empty strings in unique-constrained columns
-- PostgreSQL allows multiple NULLs but not multiple '' in UNIQUE columns
-- Run this AFTER adding the columns above
-- ============================================================
UPDATE reviewers SET telegram_user_id = NULL WHERE telegram_user_id = '';
UPDATE reviewers SET amazon_user_id   = NULL WHERE amazon_user_id   = '';
UPDATE reviewers SET email            = NULL WHERE email            = '';

-- ============================================================
-- Verify: run each of these to confirm columns were added
-- ============================================================
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'reviewers' ORDER BY ordinal_position;
-- SELECT column_name FROM information_schema.columns WHERE table_name = 'books' ORDER BY ordinal_position;
