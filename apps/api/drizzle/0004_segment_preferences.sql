CREATE TABLE "segment_preferences" (
	"user_id" uuid NOT NULL,
	"template_segment_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"frequency_percent" integer NOT NULL,
	CONSTRAINT "segment_preferences_user_id_template_segment_id_pk" PRIMARY KEY("user_id","template_segment_id"),
	CONSTRAINT "preference_frequency" CHECK ("segment_preferences"."frequency_percent" between 5 and 150 and "segment_preferences"."frequency_percent" % 5 = 0)
);
--> statement-breakpoint
ALTER TABLE "segment_preferences" ADD CONSTRAINT "segment_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_preferences" ADD CONSTRAINT "preference_membership_fk" FOREIGN KEY ("team_id","user_id") REFERENCES "public"."team_members"("team_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "segment_preferences" ADD CONSTRAINT "preference_template_team_fk" FOREIGN KEY ("template_segment_id","team_id") REFERENCES "public"."segment_templates"("id","team_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "preference_segment" ON "segment_preferences" USING btree ("template_segment_id");--> statement-breakpoint
CREATE INDEX "preference_membership" ON "segment_preferences" USING btree ("team_id","user_id");