-- Security review (2026-11-18): payroll and the time clock.
-- Give up rather than hold busy tables if the lock isn't free quickly (see 0043).
SET LOCAL lock_timeout = '10s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '20s';--> statement-breakpoint
-- Times are stored as wall-clock times, so on the night clocks fall back 1:30 AM happens twice. A live clock-in or
-- clock-out also records the zone's offset from UTC at that moment (minutes east of UTC, -300 for CDT, -360 for CST),
-- so hours worked across the repeated hour come out right. Empty (older rows, times typed by hand) reads the first pass.
ALTER TABLE "time_punches" ADD COLUMN "clock_in_offset" smallint;--> statement-breakpoint
ALTER TABLE "time_punches" ADD COLUMN "clock_out_offset" smallint;--> statement-breakpoint
ALTER TABLE "time_punches" ADD CONSTRAINT "time_punches_offsets" CHECK (("clock_in_offset" IS NULL OR "clock_in_offset" BETWEEN -840 AND 840) AND ("clock_out_offset" IS NULL OR "clock_out_offset" BETWEEN -840 AND 840));
