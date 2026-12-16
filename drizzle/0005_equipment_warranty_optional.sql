ALTER TABLE "sales_equipment" ALTER COLUMN "warranty_months" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "sales_equipment" ALTER COLUMN "warranty_months" DROP NOT NULL;