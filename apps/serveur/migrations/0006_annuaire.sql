CREATE TABLE "demande_devis" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entreprise_id" uuid NOT NULL,
	"utilisateur_id" text NOT NULL,
	"service" text,
	"besoin" text NOT NULL,
	"statut" text DEFAULT 'attente' NOT NULL,
	"reponse" text DEFAULT '' NOT NULL,
	"par_utilisateur" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"repondu_le" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "page_annuaire" (
	"entreprise_id" uuid PRIMARY KEY NOT NULL,
	"publiee" boolean NOT NULL,
	"rubrique" text NOT NULL,
	"ville" text NOT NULL,
	"commune" text,
	"presentation" text NOT NULL,
	"services" jsonb NOT NULL,
	"telephone" text,
	"whatsapp" text,
	"email" text,
	"site" text,
	"adresse" text,
	"repere" text,
	"position" jsonb,
	"horaires" jsonb,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demande_devis" ADD CONSTRAINT "demande_devis_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demande_devis" ADD CONSTRAINT "demande_devis_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demande_devis" ADD CONSTRAINT "demande_devis_par_utilisateur_utilisateur_id_fk" FOREIGN KEY ("par_utilisateur") REFERENCES "public"."utilisateur"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_annuaire" ADD CONSTRAINT "page_annuaire_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "demande_devis_entreprise_id_cree_le_index" ON "demande_devis" USING btree ("entreprise_id","cree_le");--> statement-breakpoint
CREATE INDEX "demande_devis_utilisateur_id_cree_le_index" ON "demande_devis" USING btree ("utilisateur_id","cree_le");--> statement-breakpoint
CREATE INDEX "page_annuaire_publiee_index" ON "page_annuaire" USING btree ("publiee");