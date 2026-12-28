ALTER TABLE "notifications" ADD COLUMN "content" jsonb;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "dismissed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
CREATE INDEX "notifications_recipient_entity" ON "notifications" USING btree ("user_id","related_entity_id","visible_at");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_window" CHECK ("notifications"."expires_at" is null or "notifications"."expires_at" > "notifications"."visible_at");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_message" CHECK ("notifications"."kind" <> 'message' or ("notifications"."content" is not null and "notifications"."expires_at" is not null));