-- ============================================================================
-- 0008 SALES ROLE
-- Adds the internal "salesperson" role. This is a separate file on purpose:
-- Postgres cannot USE a new enum value in the same transaction that adds it,
-- so run this file on its own, then run 0009.
-- ============================================================================
alter type user_role add value if not exists 'salesperson';
