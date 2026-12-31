CREATE TABLE "push_alert_opt_outs" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	CONSTRAINT "push_alert_opt_outs_user_id_kind_pk" PRIMARY KEY("user_id","kind"),
	CONSTRAINT "push_alert_opt_out_kind" CHECK ("push_alert_opt_outs"."kind" in ('schedule.published', 'schedule.changed', 'schedule.canceled', 'schedule.moved', 'schedule.restored', 'service.notes'))
);
--> statement-breakpoint
ALTER TABLE "push_alert_opt_outs" ADD CONSTRAINT "push_alert_opt_outs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;