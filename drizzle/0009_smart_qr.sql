CREATE TABLE "smart_qr_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" varchar(120) NOT NULL,
	"slug" varchar(60) NOT NULL,
	"android_url" varchar(2000),
	"ios_url" varchar(2000),
	"default_url" varchar(2000) NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"logo_media_id" uuid,
	"style" jsonb NOT NULL,
	"created_by" uuid,
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "smart_qr_scans" (
	"qr_id" uuid NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"system" varchar(16) NOT NULL,
	"device" varchar(16) NOT NULL,
	"scans" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "smart_qr_scans_qr_id_hour_system_device_pk" PRIMARY KEY("qr_id","hour","system","device")
);
--> statement-breakpoint
ALTER TABLE "smart_qr_codes" ADD CONSTRAINT "smart_qr_codes_logo_media_id_media_assets_id_fk" FOREIGN KEY ("logo_media_id") REFERENCES "public"."media_assets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "smart_qr_codes" ADD CONSTRAINT "smart_qr_codes_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "smart_qr_scans" ADD CONSTRAINT "smart_qr_scans_qr_id_smart_qr_codes_id_fk" FOREIGN KEY ("qr_id") REFERENCES "public"."smart_qr_codes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "smart_qr_codes_slug_unique" ON "smart_qr_codes" USING btree ("slug");