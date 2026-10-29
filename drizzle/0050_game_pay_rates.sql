-- Pay for This Game (Jake, 2026-10-29): a different rate for one position on one game,
-- such as extra pay over a holiday or school break. It replaces the usual rate for
-- everyone in that position on that game, except full-time staff, who stay at $0.
CREATE TABLE IF NOT EXISTS "event_pay_rates" (
	"event_id" integer NOT NULL REFERENCES "events"("id") ON DELETE cascade,
	"position_id" integer NOT NULL REFERENCES "positions"("id") ON DELETE cascade,
	"rate_cents" integer NOT NULL,
	PRIMARY KEY ("event_id","position_id")
);--> statement-breakpoint
ALTER TABLE "event_pay_rates" ENABLE ROW LEVEL SECURITY;
