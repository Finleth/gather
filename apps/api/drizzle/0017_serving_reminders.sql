CREATE TABLE "serving_reminder_deliveries" (
	"subscription_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"minutes_before" integer NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "serving_reminder_delivery_pk" PRIMARY KEY("subscription_id","user_id","occurrence_id","starts_at","minutes_before")
);
--> statement-breakpoint
CREATE TABLE "serving_reminder_preferences" (
	"user_id" uuid NOT NULL,
	"minutes_before" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "serving_reminder_preferences_user_id_minutes_before_pk" PRIMARY KEY("user_id","minutes_before"),
	CONSTRAINT "serving_reminder_interval" CHECK ("serving_reminder_preferences"."minutes_before" in (4320, 1440, 120))
);
--> statement-breakpoint
ALTER TABLE "serving_reminder_deliveries" ADD CONSTRAINT "serving_reminder_deliveries_subscription_id_push_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."push_subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serving_reminder_deliveries" ADD CONSTRAINT "serving_reminder_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serving_reminder_deliveries" ADD CONSTRAINT "serving_reminder_deliveries_occurrence_id_occurrences_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "serving_reminder_preferences" ADD CONSTRAINT "serving_reminder_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;