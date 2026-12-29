-- Revert of 0162_company_form_numbers.sql: nothing to undo. The numbers it copied are Cosmos's own and the build before
-- it printed the same numbers by default, so they stay; an admin can clear any of them in place.
BEGIN;
COMMIT;
