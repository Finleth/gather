ALTER TABLE "serving_reminder_preferences" DROP CONSTRAINT "serving_reminder_interval";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "serving_reminders_enabled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "serving_reminder_preferences" ADD CONSTRAINT "serving_reminder_interval" CHECK ("serving_reminder_preferences"."minutes_before" between 5 and 4320);