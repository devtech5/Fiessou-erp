CREATE TABLE "identifiant" (
	"id" text PRIMARY KEY NOT NULL,
	"compte_id" text NOT NULL,
	"fournisseur" text NOT NULL,
	"utilisateur_id" text NOT NULL,
	"jeton_acces" text,
	"jeton_renouvellement" text,
	"jeton_identite" text,
	"jeton_acces_expire_le" timestamp with time zone,
	"jeton_renouvellement_expire_le" timestamp with time zone,
	"portee" text,
	"mot_de_passe" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "affectation" (
	"personne_id" uuid NOT NULL,
	"entreprise_id" uuid NOT NULL,
	"poste" text NOT NULL,
	"acces" text,
	CONSTRAINT "affectation_personne_id_entreprise_id_pk" PRIMARY KEY("personne_id","entreprise_id")
);
--> statement-breakpoint
CREATE TABLE "appareil" (
	"entreprise_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"nom" text NOT NULL,
	"caisse" integer NOT NULL,
	"utilisateur_id" text NOT NULL,
	"vu_le" timestamp with time zone DEFAULT now() NOT NULL,
	"tour" uuid NOT NULL,
	"retire_le" timestamp with time zone,
	CONSTRAINT "appareil_entreprise_id_id_pk" PRIMARY KEY("entreprise_id","id")
);
--> statement-breakpoint
CREATE TABLE "entreprise" (
	"id" uuid PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"metier" text NOT NULL,
	"taille" text NOT NULL,
	"depassement" text DEFAULT 'bloquer' NOT NULL,
	"telephone" text,
	"adresse" text,
	"dernier_rang" integer DEFAULT 0 NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membre" (
	"entreprise_id" uuid NOT NULL,
	"utilisateur_id" text NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "membre_entreprise_id_utilisateur_id_pk" PRIMARY KEY("entreprise_id","utilisateur_id")
);
--> statement-breakpoint
CREATE TABLE "operation" (
	"entreprise_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"rang" integer NOT NULL,
	"type" text NOT NULL,
	"corps" jsonb NOT NULL,
	"faite_le" bigint NOT NULL,
	"appareil_id" uuid NOT NULL,
	"utilisateur_id" text NOT NULL,
	"recue_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "operation_entreprise_id_id_pk" PRIMARY KEY("entreprise_id","id")
);
--> statement-breakpoint
CREATE TABLE "part" (
	"entreprise_id" uuid NOT NULL,
	"appareil_id" uuid NOT NULL,
	"article_id" uuid NOT NULL,
	"proposee" integer NOT NULL,
	"tenue" integer NOT NULL,
	CONSTRAINT "part_entreprise_id_appareil_id_article_id_pk" PRIMARY KEY("entreprise_id","appareil_id","article_id")
);
--> statement-breakpoint
CREATE TABLE "personne" (
	"id" uuid PRIMARY KEY NOT NULL,
	"compte_id" text NOT NULL,
	"nom" text NOT NULL,
	"telephone" text,
	"payee_par" uuid NOT NULL,
	"salaire" integer,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"jeton" text NOT NULL,
	"utilisateur_id" text NOT NULL,
	"expire_le" timestamp with time zone NOT NULL,
	"adresse_ip" text,
	"navigateur" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_jeton_unique" UNIQUE("jeton")
);
--> statement-breakpoint
CREATE TABLE "stock" (
	"entreprise_id" uuid NOT NULL,
	"article_id" uuid NOT NULL,
	"quantite" integer NOT NULL,
	"suivi" boolean NOT NULL,
	CONSTRAINT "stock_entreprise_id_article_id_pk" PRIMARY KEY("entreprise_id","article_id")
);
--> statement-breakpoint
CREATE TABLE "utilisateur" (
	"id" text PRIMARY KEY NOT NULL,
	"nom" text NOT NULL,
	"email" text NOT NULL,
	"email_verifie" boolean DEFAULT false NOT NULL,
	"image" text,
	"telephone" text,
	"telephone_verifie" boolean DEFAULT false NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "utilisateur_email_unique" UNIQUE("email"),
	CONSTRAINT "utilisateur_telephone_unique" UNIQUE("telephone")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"cible" text NOT NULL,
	"valeur" text NOT NULL,
	"expire_le" timestamp with time zone NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL,
	"modifie_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "identifiant" ADD CONSTRAINT "identifiant_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectation" ADD CONSTRAINT "affectation_personne_id_personne_id_fk" FOREIGN KEY ("personne_id") REFERENCES "public"."personne"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "affectation" ADD CONSTRAINT "affectation_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appareil" ADD CONSTRAINT "appareil_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appareil" ADD CONSTRAINT "appareil_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membre" ADD CONSTRAINT "membre_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "membre" ADD CONSTRAINT "membre_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation" ADD CONSTRAINT "operation_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operation" ADD CONSTRAINT "operation_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part" ADD CONSTRAINT "part_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personne" ADD CONSTRAINT "personne_compte_id_utilisateur_id_fk" FOREIGN KEY ("compte_id") REFERENCES "public"."utilisateur"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personne" ADD CONSTRAINT "personne_payee_par_entreprise_id_fk" FOREIGN KEY ("payee_par") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock" ADD CONSTRAINT "stock_entreprise_id_entreprise_id_fk" FOREIGN KEY ("entreprise_id") REFERENCES "public"."entreprise"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "identifiant_utilisateur_id_index" ON "identifiant" USING btree ("utilisateur_id");--> statement-breakpoint
CREATE INDEX "affectation_entreprise_id_index" ON "affectation" USING btree ("entreprise_id");--> statement-breakpoint
CREATE UNIQUE INDEX "appareil_entreprise_id_caisse_index" ON "appareil" USING btree ("entreprise_id","caisse");--> statement-breakpoint
CREATE INDEX "membre_utilisateur_id_index" ON "membre" USING btree ("utilisateur_id");--> statement-breakpoint
CREATE UNIQUE INDEX "operation_entreprise_id_rang_index" ON "operation" USING btree ("entreprise_id","rang");--> statement-breakpoint
CREATE UNIQUE INDEX "personne_compte_id_telephone_index" ON "personne" USING btree ("compte_id","telephone");--> statement-breakpoint
CREATE INDEX "personne_telephone_index" ON "personne" USING btree ("telephone");--> statement-breakpoint
CREATE INDEX "session_utilisateur_id_index" ON "session" USING btree ("utilisateur_id");--> statement-breakpoint
CREATE INDEX "verification_cible_index" ON "verification" USING btree ("cible");