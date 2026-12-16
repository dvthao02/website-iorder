CREATE TYPE "public"."backlink_rel" AS ENUM('follow', 'nofollow', 'ugc', 'sponsored');--> statement-breakpoint
CREATE TYPE "public"."backlink_status" AS ENUM('pending', 'active', 'lost', 'broken');--> statement-breakpoint
CREATE TABLE "backlinks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_url" varchar(2000) NOT NULL,
	"target_url" varchar(2000) NOT NULL,
	"anchor_text" varchar(500),
	"rel" "backlink_rel" DEFAULT 'follow' NOT NULL,
	"status" "backlink_status" DEFAULT 'pending' NOT NULL,
	"checked_on" date,
	"note" text,
	"created_by" uuid,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "backlinks" ADD CONSTRAINT "backlinks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "backlinks_source_target_unique" ON "backlinks" USING btree (lower("source_url"),lower("target_url"));--> statement-breakpoint
CREATE INDEX "backlinks_status_index" ON "backlinks" USING btree ("status");