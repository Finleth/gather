CREATE TABLE "service_note_revisions" (
	"occurrence_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"text" text NOT NULL,
	"author_id" uuid NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_note_revisions_occurrence_id_revision_pk" PRIMARY KEY("occurrence_id","revision"),
	CONSTRAINT "service_note_revision_positive" CHECK ("service_note_revisions"."revision" > 0),
	CONSTRAINT "service_note_text_length" CHECK (length("service_note_revisions"."text") <= 4000)
);
--> statement-breakpoint
ALTER TABLE "occurrences" ADD COLUMN "has_notes" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "service_note_revisions" ADD CONSTRAINT "service_note_revisions_occurrence_id_occurrences_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrences"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_note_revisions" ADD CONSTRAINT "service_note_revisions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
INSERT INTO "notification_templates" ("kind", "title", "body")
VALUES ('service.notes', 'Service notes updated', '{serviceName}');
