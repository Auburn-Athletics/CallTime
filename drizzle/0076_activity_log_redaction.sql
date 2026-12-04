-- Campus IT advice (Dec 4 2026): keep pay rates and personal details out of the activity log.
-- Blanks dollar amounts and email addresses in entries already recorded; new entries are scrubbed as they're written.
UPDATE "audit_log"
SET "summary" = regexp_replace(
  regexp_replace("summary", '\$\s?[0-9][0-9,]*(\.[0-9]+)?', '[amount]', 'g'),
  '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g')
WHERE "summary" ~ '\$\s?[0-9]' OR "summary" ~ '@';
