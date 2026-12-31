CREATE TABLE "landing_site_releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"files" jsonb NOT NULL,
	"total_bytes" bigint DEFAULT 0 NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "landing_sites" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(40) NOT NULL,
	"name" varchar(120) NOT NULL,
	"domain" varchar(253),
	"is_enabled" boolean DEFAULT false NOT NULL,
	"draft_files" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"live_release_number" integer,
	"entry_paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"redirect_rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"not_found_mode" varchar(20) DEFAULT 'not_found' NOT NULL,
	"domain_check" jsonb,
	"domain_verified_at" timestamp with time zone,
	"created_by" uuid,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "landing_site_releases" ADD CONSTRAINT "landing_site_releases_site_id_landing_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."landing_sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "landing_site_releases" ADD CONSTRAINT "landing_site_releases_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "landing_sites" ADD CONSTRAINT "landing_sites_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "landing_site_releases_site_number_unique" ON "landing_site_releases" USING btree ("site_id","number");--> statement-breakpoint
CREATE INDEX "landing_site_releases_created_by_index" ON "landing_site_releases" USING btree ("created_by");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_sites_code_unique" ON "landing_sites" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_sites_domain_unique" ON "landing_sites" USING btree ("domain");--> statement-breakpoint
-- Landing page đầu tiên: ProEVC (proevc.vn), thay website nhánh iOrder EV. Chưa bật; người vận hành tải mã nguồn, trỏ tên miền rồi bật ở CMS.
INSERT INTO "landing_sites" ("code", "name", "domain", "entry_paths", "redirect_rules") VALUES ('proevc', 'ProEVC', 'proevc.vn', '["/proevc","/ev"]'::jsonb, '[{"from":"/iorder","to":"/","statusCode":302}]'::jsonb) ON CONFLICT DO NOTHING;
