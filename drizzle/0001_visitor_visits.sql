CREATE TABLE "visitor_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ip_address" varchar(64) NOT NULL,
	"user_agent" varchar(400),
	"country" varchar(2),
	"referrer_host" varchar(200),
	"entry_path" varchar(400) NOT NULL,
	"last_path" varchar(400) NOT NULL,
	"page_views" integer DEFAULT 1 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "visitor_visits_ip_last_seen_index" ON "visitor_visits" USING btree ("ip_address","last_seen_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "visitor_visits_last_seen_index" ON "visitor_visits" USING btree ("last_seen_at" DESC NULLS LAST);