CREATE TABLE "logo" (
	"entreprise_id" uuid PRIMARY KEY NOT NULL,
	"image" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "entreprise" ADD COLUMN "slogan" text;--> statement-breakpoint
ALTER TABLE "entreprise" ADD COLUMN "couleur" text;--> statement-breakpoint
ALTER TABLE "entreprise" ADD COLUMN "accent" text;--> statement-breakpoint
ALTER TABLE "entreprise" ADD COLUMN "logo" uuid;--> statement-breakpoint
ALTER TABLE "logo" ADD CONSTRAINT "logo_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;