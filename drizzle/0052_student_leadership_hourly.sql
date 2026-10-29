-- Jake, 2026-10-29: Student Leadership Team is set up like Office Hours, one hourly rate on every
-- show type instead of the per show type rates. Students only, so $9 an hour and no TES rate.
-- Only a position not yet hourly-only changes, so a rate set later isn't undone.
UPDATE "person_positions" pp SET "hourly_rate_cents" = 900,
  "vb_rate_cents" = NULL, "linear_rate_cents" = NULL, "football_rate_cents" = NULL, "wep_av_rate_cents" = NULL
  FROM "positions" p
  WHERE pp."position_id" = p."id" AND NOT p."hourly_only"
    AND lower(regexp_replace(p."name", '[^a-zA-Z0-9]', '', 'g')) = 'studentleadershipteam';--> statement-breakpoint
UPDATE "positions" SET "hourly_only" = true, "hourly_rate_cents" = 900, "tes_rate_cents" = NULL, "vb_rate_cents" = NULL, "linear_rate_cents" = NULL, "football_rate_cents" = NULL, "wep_av_rate_cents" = NULL
  WHERE NOT "hourly_only" AND lower(regexp_replace("name", '[^a-zA-Z0-9]', '', 'g')) = 'studentleadershipteam';
