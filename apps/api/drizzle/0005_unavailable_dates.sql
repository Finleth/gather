CREATE TABLE "unavailable_dates" (
	"user_id" uuid NOT NULL,
	"local_date" date NOT NULL,
	CONSTRAINT "unavailable_dates_user_id_local_date_pk" PRIMARY KEY("user_id","local_date")
);
--> statement-breakpoint
ALTER TABLE "unavailable_dates" ADD CONSTRAINT "unavailable_dates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;