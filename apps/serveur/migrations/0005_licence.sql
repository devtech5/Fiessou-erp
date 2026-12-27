CREATE TABLE "commande" (
	"id" uuid PRIMARY KEY NOT NULL,
	"numero" integer GENERATED ALWAYS AS IDENTITY (sequence name "commande_numero_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1001 CACHE 1),
	"entreprise_id" uuid NOT NULL,
	"compte_id" text NOT NULL,
	"achat" jsonb NOT NULL,
	"paiement" text NOT NULL,
	"montant" integer NOT NULL,
	"statut" text DEFAULT 'attente' NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"payee_le" timestamp with time zone,
	"validee_par" text,
	"code" text,
	"activee_le" timestamp with time zone,
	CONSTRAINT "commande_numero_unique" UNIQUE("numero"),
	CONSTRAINT "commande_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "licence" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entreprise_id" uuid NOT NULL,
	"commande_id" uuid NOT NULL,
	"taille" text NOT NULL,
	"mois" integer NOT NULL,
	"inclus" integer NOT NULL,
	"plus" integer NOT NULL,
	"debut" timestamp with time zone NOT NULL,
	"fin" timestamp with time zone NOT NULL,
	CONSTRAINT "licence_commande_id_unique" UNIQUE("commande_id")
);
--> statement-breakpoint
CREATE TABLE "offre" (
	"id" text PRIMARY KEY NOT NULL,
	"contenu" jsonb NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL,
	"par_utilisateur" text
);
--> statement-breakpoint
CREATE TABLE "rappel_licence" (
	"entreprise_id" uuid NOT NULL,
	"fin" timestamp with time zone NOT NULL,
	"seuil" integer NOT NULL,
	CONSTRAINT "rappel_licence_entreprise_id_fin_seuil_pk" PRIMARY KEY("entreprise_id","fin","seuil")
);
--> statement-breakpoint
ALTER TABLE "commande" ADD CONSTRAINT "commande_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commande" ADD CONSTRAINT "commande_compte_id_utilisateur_id_fk" FOREIGN KEY ("compte_id") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commande" ADD CONSTRAINT "commande_validee_par_utilisateur_id_fk" FOREIGN KEY ("validee_par") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "licence" ADD CONSTRAINT "licence_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "licence" ADD CONSTRAINT "licence_commande_id_commande_id_fk" FOREIGN KEY ("commande_id") REFERENCES "public"."commande"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offre" ADD CONSTRAINT "offre_par_utilisateur_utilisateur_id_fk" FOREIGN KEY ("par_utilisateur") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rappel_licence" ADD CONSTRAINT "rappel_licence_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commande_entreprise_id_index" ON "commande" USING btree ("entreprise_id");--> statement-breakpoint
CREATE INDEX "commande_statut_index" ON "commande" USING btree ("statut");--> statement-breakpoint
CREATE UNIQUE INDEX "commande_en_attente" ON "commande" USING btree ("entreprise_id") WHERE "commande"."statut" = 'attente';--> statement-breakpoint
CREATE INDEX "licence_entreprise_id_index" ON "licence" USING btree ("entreprise_id");--> statement-breakpoint
CREATE INDEX "licence_fin_index" ON "licence" USING btree ("fin");