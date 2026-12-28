-- Before batch IDs, a publish wrote one roster timestamp and PostgreSQL's
-- transaction timestamp (visible_at) across every insert in that operation.
WITH legacy AS (
  SELECT n.id,
    CASE WHEN count(*) OVER publication > 1
      THEN (min(n.id::text) OVER publication)::uuid END AS batch_id,
    EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.roster_id = r.id AND a.user_id = n.user_id AND a.removed_at IS NULL
    ) AS assigned
  FROM notifications n
  JOIN rosters r ON r.occurrence_id = n.related_entity_id
    AND n.dedupe_key = 'schedule.published/' || r.id || '/' || n.user_id
  WHERE n.kind = 'schedule.published' AND n.batch_id IS NULL AND r.published_at IS NOT NULL
  WINDOW publication AS (PARTITION BY n.user_id, n.visible_at, r.published_at)
)
UPDATE notifications n
SET batch_id = legacy.batch_id,
    kind = CASE WHEN legacy.assigned THEN 'schedule.published' ELSE 'schedule.changed' END
FROM legacy
WHERE n.id = legacy.id AND (legacy.batch_id IS NOT NULL OR NOT legacy.assigned);
