ALTER TABLE "assignments" ADD COLUMN "commitment_segment_id" uuid;--> statement-breakpoint
ALTER TABLE "segment_templates" ADD COLUMN "assignment_link" jsonb;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_commitment_segment_id_segment_templates_id_fk" FOREIGN KEY ("commitment_segment_id") REFERENCES "public"."segment_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Resolve the seeded segment IDs once. Scheduling and subsequent edits use IDs.
WITH candidates AS (
  SELECT service.id,
    (array_agg(segment.id) FILTER (WHERE segment.name = 'Hymns 1–3'))[1] AS hymns,
    (array_agg(segment.id) FILTER (WHERE segment.name = 'Communion'))[1] AS communion,
    (array_agg(segment.id) FILTER (WHERE segment.name = 'Closing hymn'))[1] AS closing,
    (array_agg(segment.id) FILTER (WHERE segment.name = 'Postlude'))[1] AS postlude
  FROM service_templates service
  JOIN segment_templates segment ON segment.service_template_id = service.id
  WHERE service.deleted_at IS NULL AND service.name = 'Sunday morning service'
    AND service.recurrence_kind = 'weekday' AND service.weekday = 0
    AND segment.deleted_at IS NULL AND segment.staffing_mode = 'count' AND segment.target_count = 1
    AND segment.name IN ('Hymns 1–3', 'Communion', 'Closing hymn', 'Postlude')
  GROUP BY service.id
  HAVING count(*) = 4 AND count(DISTINCT segment.name) = 4
), configured AS (
  UPDATE segment_templates segment
  SET assignment_link = jsonb_build_object('mode', 'preferred', 'sourceSegmentIds',
    CASE WHEN segment.id = seed.closing THEN jsonb_build_array(seed.communion, seed.hymns)
      ELSE jsonb_build_array(seed.closing) END)
  FROM candidates seed
  WHERE (SELECT count(*) FROM candidates) = 1 AND segment.id IN (seed.closing, seed.postlude)
  RETURNING segment.service_template_id
)
UPDATE service_templates SET revision = revision + 1
WHERE id IN (SELECT service_template_id FROM configured);
