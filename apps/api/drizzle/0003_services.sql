CREATE TABLE "segment_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"service_template_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_offset_min" integer NOT NULL,
	"weeks_of_month" integer[] NOT NULL,
	"staffing_mode" text NOT NULL,
	"target_count" integer,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "segment_offset" CHECK ("segment_templates"."start_offset_min" between -1439 and 1439),
	CONSTRAINT "segment_weeks" CHECK (cardinality("segment_templates"."weeks_of_month") between 1 and 5 and "segment_templates"."weeks_of_month" <@ ARRAY[1,2,3,4,5]),
	CONSTRAINT "segment_staffing" CHECK (("segment_templates"."staffing_mode" = 'count' and "segment_templates"."target_count" is not null and "segment_templates"."target_count" > 0)
    or ("segment_templates"."staffing_mode" = 'all' and "segment_templates"."target_count" is null))
);
--> statement-breakpoint
CREATE TABLE "service_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"local_start_time" time NOT NULL,
	"recurrence_kind" text NOT NULL,
	"weekday" integer,
	"weeks_of_month" integer[] NOT NULL,
	"month_day" integer,
	"deleted_at" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_recurrence" CHECK ((
  "service_templates"."recurrence_kind" = 'weekday' and "service_templates"."weekday" is not null and "service_templates"."weekday" between 0 and 6
  and cardinality("service_templates"."weeks_of_month") between 1 and 5 and "service_templates"."weeks_of_month" <@ ARRAY[1,2,3,4,5]
  and "service_templates"."month_day" is null
) or (
  "service_templates"."recurrence_kind" = 'monthly-date' and "service_templates"."weekday" is null and cardinality("service_templates"."weeks_of_month") = 0
  and "service_templates"."month_day" is not null and "service_templates"."month_day" between 1 and 31
))
);
--> statement-breakpoint
ALTER TABLE "segment_templates" ADD CONSTRAINT "segment_templates_service_template_id_service_templates_id_fk" FOREIGN KEY ("service_template_id") REFERENCES "public"."service_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_templates" ADD CONSTRAINT "segment_templates_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "segment_service" ON "segment_templates" USING btree ("service_template_id");--> statement-breakpoint
CREATE INDEX "segment_team" ON "segment_templates" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "segment_team_identity" ON "segment_templates" USING btree ("id","team_id");
--> statement-breakpoint
-- Preserve any edited team details and ensure both teams needed by the initial service exist.
INSERT INTO "teams" ("name", "short_name", "color")
SELECT seed.name, seed.short_name, seed.color
FROM (VALUES ('Music team', 'Music', '#8682a1'), ('Hospitality team', 'Hospitality', '#688573')) AS seed(name, short_name, color)
WHERE NOT EXISTS (
  SELECT 1 FROM "teams" WHERE deleted_at IS NULL AND (
    lower(name) IN (lower(seed.name), lower(seed.short_name)) OR lower(short_name) = lower(seed.short_name)
  )
);
--> statement-breakpoint
WITH service AS (
  INSERT INTO "service_templates" ("name", "local_start_time", "recurrence_kind", "weekday", "weeks_of_month")
  VALUES ('Sunday morning service', '11:00', 'weekday', 0, ARRAY[1,2,3,4,5])
  RETURNING "id"
)
INSERT INTO "segment_templates" ("service_template_id", "team_id", "name", "start_offset_min", "weeks_of_month", "staffing_mode", "target_count")
SELECT service.id, teams.id, seed.name, seed.start_offset, seed.weeks, seed.staffing, seed.target
FROM service CROSS JOIN (VALUES
  ('Hospitality team', 'Pick up donuts', -90, ARRAY[1,2,3,4,5], 'count', 1),
  ('Hospitality team', 'Greeter', -15, ARRAY[1,2,3,4,5], 'count', 1),
  ('Music team', 'Prelude', -10, ARRAY[1,2,3,4,5], 'count', 1),
  ('Music team', 'Hymns 1–3', 0, ARRAY[1,3,4,5], 'count', 1),
  ('Music team', 'Orchestra: Hymns 1–3', 0, ARRAY[2], 'all', NULL),
  ('Music team', 'Offertory', 15, ARRAY[1,2,3,4,5], 'count', 1),
  ('Music team', 'Closing hymn', 50, ARRAY[1,2,3,4,5], 'count', 1),
  ('Music team', 'Communion', 55, ARRAY[1], 'count', 1),
  ('Music team', 'Postlude', 60, ARRAY[1,2,3,4,5], 'count', 1)
) AS seed(team_name, name, start_offset, weeks, staffing, target)
JOIN LATERAL (
  SELECT id FROM "teams" WHERE deleted_at IS NULL AND (
    lower(name) IN (lower(seed.team_name), lower(split_part(seed.team_name, ' ', 1)))
    OR lower(short_name) = lower(split_part(seed.team_name, ' ', 1))
  )
  ORDER BY (lower(name) = lower(seed.team_name)) DESC,
    (lower(name) = lower(split_part(seed.team_name, ' ', 1))) DESC, id
  LIMIT 1
) AS teams ON true;
