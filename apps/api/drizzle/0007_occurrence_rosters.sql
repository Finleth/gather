CREATE TABLE "rosters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	CONSTRAINT "roster_state" CHECK (("rosters"."status" in ('draft', 'discarded') and "rosters"."published_at" is null)
    or ("rosters"."status" in ('published', 'superseded') and "rosters"."published_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "occurrences" DROP CONSTRAINT "occurrence_status";--> statement-breakpoint
ALTER TABLE "assignments" DROP CONSTRAINT "assignments_occurrence_segment_id_occurrence_segments_id_fk";
--> statement-breakpoint
DROP INDEX "active_assignment_segment_user";--> statement-breakpoint
DROP INDEX "occurrence_date_status";--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "occurrence_id" uuid;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "roster_id" uuid;--> statement-breakpoint
ALTER TABLE "occurrences" ADD COLUMN "canceled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "rosters" ADD CONSTRAINT "rosters_occurrence_id_occurrences_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrences"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "roster_occurrence_identity" ON "rosters" USING btree ("occurrence_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "roster_current_state" ON "rosters" USING btree ("occurrence_id","status") WHERE "rosters"."status" in ('draft', 'published');--> statement-breakpoint
CREATE UNIQUE INDEX "dated_segment_occurrence_identity" ON "occurrence_segments" USING btree ("occurrence_id","id");--> statement-breakpoint
INSERT INTO "rosters" ("occurrence_id", "status", "published_at")
SELECT "id", CASE WHEN "published_at" IS NULL THEN 'draft' ELSE 'published' END, "published_at"
FROM "occurrences";
--> statement-breakpoint
UPDATE "assignments" AS a SET "occurrence_id" = s."occurrence_id", "roster_id" = r."id"
FROM "occurrence_segments" AS s JOIN "rosters" AS r ON r."occurrence_id" = s."occurrence_id"
WHERE a."occurrence_segment_id" = s."id";
--> statement-breakpoint
UPDATE "occurrences" SET "canceled_at" = now() WHERE "status" = 'canceled';
--> statement-breakpoint
ALTER TABLE "assignments" ALTER COLUMN "occurrence_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "assignments" ALTER COLUMN "roster_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignment_roster_occurrence_fk" FOREIGN KEY ("occurrence_id","roster_id") REFERENCES "public"."rosters"("occurrence_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignment_segment_occurrence_fk" FOREIGN KEY ("occurrence_id","occurrence_segment_id") REFERENCES "public"."occurrence_segments"("occurrence_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_assignment_roster_segment_user" ON "assignments" USING btree ("roster_id","occurrence_segment_id","user_id") WHERE "assignments"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "occurrence_date" ON "occurrences" USING btree ("local_date");--> statement-breakpoint
ALTER TABLE "occurrences" DROP COLUMN "status";--> statement-breakpoint
ALTER TABLE "occurrences" DROP COLUMN "published_at";
