CREATE TYPE "public"."notify_channel" AS ENUM('sms', 'email', 'push');--> statement-breakpoint
CREATE TYPE "public"."notify_event" AS ENUM('published', 'changed', 'pickup', 'shift24h', 'shift60m');--> statement-breakpoint
CREATE TABLE "notification_opt_outs" (
	"person_id" integer NOT NULL,
	"channel" "notify_channel" NOT NULL,
	"event" "notify_event" NOT NULL,
	CONSTRAINT "notification_opt_outs_person_id_channel_event_pk" PRIMARY KEY("person_id","channel","event")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" serial PRIMARY KEY NOT NULL,
	"person_id" integer NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "shift_reminders" (
	"shift_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"kind" "notify_event" NOT NULL,
	"sent_at" timestamp NOT NULL,
	CONSTRAINT "shift_reminders_shift_id_person_id_kind_pk" PRIMARY KEY("shift_id","person_id","kind")
);
--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "notifications_set_at" timestamp;--> statement-breakpoint
ALTER TABLE "shifts" ADD COLUMN "ever_published" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "notification_opt_outs" ADD CONSTRAINT "notification_opt_outs_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_reminders" ADD CONSTRAINT "shift_reminders_shift_id_shifts_id_fk" FOREIGN KEY ("shift_id") REFERENCES "public"."shifts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift_reminders" ADD CONSTRAINT "shift_reminders_person_id_people_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."people"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
UPDATE "shifts" SET "ever_published" = true WHERE "published_at" IS NOT NULL;