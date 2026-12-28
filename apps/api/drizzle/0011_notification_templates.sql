CREATE TABLE "notification_templates" (
	"kind" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL
);--> statement-breakpoint
INSERT INTO "notification_templates" ("kind", "title", "body") VALUES
  ('pending', 'New member request', '{firstName} {lastName} is awaiting approval.'),
  ('active', 'Account approved', 'Welcome to Gather! Your account is ready.'),
  ('schedule.published', 'Schedule published', '{serviceName}'),
  ('schedule.changed', 'Assignments changed', '{serviceName}'),
  ('schedule.canceled', 'Service canceled', '{serviceName}'),
  ('schedule.moved', 'Service rescheduled', '{serviceName}'),
  ('schedule.restored', 'Service restored', '{serviceName}'),
  ('schedule.batch', 'Schedule updated', '{serviceCount} services · {dateRange}');
