CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurrence_segment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"source" text NOT NULL,
	"assigned_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removal_reason" text,
	CONSTRAINT "assignment_source" CHECK ("assignments"."source" in ('automatic', 'manual', 'volunteer'))
);
--> statement-breakpoint
CREATE TABLE "occurrence_segments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"template_segment_id" uuid,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_offset_min" integer NOT NULL,
	"end_offset_min" integer NOT NULL,
	"start_at" timestamp with time zone,
	"end_at" timestamp with time zone,
	"staffing_mode" text NOT NULL,
	"target_count" integer,
	"canceled_at" timestamp with time zone,
	"manually_edited" boolean DEFAULT false NOT NULL,
	CONSTRAINT "dated_segment_offsets" CHECK ("occurrence_segments"."start_offset_min" between -1439 and 1439
    and "occurrence_segments"."end_offset_min" - "occurrence_segments"."start_offset_min" between 1 and 1440),
	CONSTRAINT "dated_segment_instants" CHECK (("occurrence_segments"."start_at" is null and "occurrence_segments"."end_at" is null)
    or ("occurrence_segments"."start_at" is not null and "occurrence_segments"."end_at" is not null and "occurrence_segments"."end_at" > "occurrence_segments"."start_at")),
	CONSTRAINT "dated_segment_staffing" CHECK (("occurrence_segments"."staffing_mode" = 'count' and "occurrence_segments"."target_count" is not null and "occurrence_segments"."target_count" > 0)
    or ("occurrence_segments"."staffing_mode" = 'all' and "occurrence_segments"."target_count" is null))
);
--> statement-breakpoint
CREATE TABLE "occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_template_id" uuid,
	"original_date" date,
	"local_date" date NOT NULL,
	"local_start_time" time NOT NULL,
	"start_at" timestamp with time zone,
	"timezone" text NOT NULL,
	"name" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"source_revision" integer,
	"manually_edited" boolean DEFAULT false NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "occurrence_original_pair" CHECK (("occurrences"."service_template_id" is null) = ("occurrences"."original_date" is null)),
	CONSTRAINT "occurrence_status" CHECK (("occurrences"."status" = 'draft' and "occurrences"."published_at" is null)
    or ("occurrences"."status" = 'published' and "occurrences"."published_at" is not null) or "occurrences"."status" = 'canceled')
);
--> statement-breakpoint
CREATE TABLE "schedule_generation_requests" (
	"actor_id" uuid NOT NULL,
	"key" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_generation_requests_actor_id_key_pk" PRIMARY KEY("actor_id","key")
);
--> statement-breakpoint
CREATE TABLE "withdrawals" (
	"occurrence_segment_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"withdrawn_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "withdrawals_occurrence_segment_id_user_id_pk" PRIMARY KEY("occurrence_segment_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "segment_templates" ADD COLUMN "duration_min" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_occurrence_segment_id_occurrence_segments_id_fk" FOREIGN KEY ("occurrence_segment_id") REFERENCES "public"."occurrence_segments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_users_id_fk" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence_segments" ADD CONSTRAINT "occurrence_segments_occurrence_id_occurrences_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrences"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence_segments" ADD CONSTRAINT "occurrence_segments_template_segment_id_segment_templates_id_fk" FOREIGN KEY ("template_segment_id") REFERENCES "public"."segment_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence_segments" ADD CONSTRAINT "occurrence_segments_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrences" ADD CONSTRAINT "occurrences_service_template_id_service_templates_id_fk" FOREIGN KEY ("service_template_id") REFERENCES "public"."service_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_generation_requests" ADD CONSTRAINT "schedule_generation_requests_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_occurrence_segment_id_occurrence_segments_id_fk" FOREIGN KEY ("occurrence_segment_id") REFERENCES "public"."occurrence_segments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "withdrawals" ADD CONSTRAINT "withdrawals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "active_assignment_segment_user" ON "assignments" USING btree ("occurrence_segment_id","user_id") WHERE "assignments"."removed_at" is null;--> statement-breakpoint
CREATE INDEX "active_assignment_user" ON "assignments" USING btree ("user_id") WHERE "assignments"."removed_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "dated_segment_original_key" ON "occurrence_segments" USING btree ("occurrence_id","template_segment_id");--> statement-breakpoint
CREATE INDEX "dated_segment_team" ON "occurrence_segments" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "occurrence_original_key" ON "occurrences" USING btree ("service_template_id","original_date");--> statement-breakpoint
CREATE INDEX "occurrence_date_status" ON "occurrences" USING btree ("local_date","status");--> statement-breakpoint
ALTER TABLE "segment_templates" ADD CONSTRAINT "segment_duration" CHECK ("segment_templates"."duration_min" between 1 and 1440);