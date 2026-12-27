CREATE TABLE "appareil_compte" (
	"id" uuid PRIMARY KEY NOT NULL,
	"utilisateur_id" text NOT NULL,
	"empreinte" text NOT NULL,
	"nom" text NOT NULL,
	"de_confiance" boolean DEFAULT false NOT NULL,
	"bloque_le" timestamp with time zone,
	"vu_le" timestamp with time zone DEFAULT now() NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "application_codes" (
	"utilisateur_id" text PRIMARY KEY NOT NULL,
	"secret" text NOT NULL,
	"confirmee_le" timestamp with time zone,
	"dernier_pas" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cle_acces" (
	"id" text PRIMARY KEY NOT NULL,
	"utilisateur_id" text NOT NULL,
	"nom" text NOT NULL,
	"cle_publique" text NOT NULL,
	"compteur" bigint NOT NULL,
	"transports" jsonb NOT NULL,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "code_secours" (
	"utilisateur_id" text NOT NULL,
	"lot" uuid NOT NULL,
	"rang" integer NOT NULL,
	"empreinte" text NOT NULL,
	"utilise_le" timestamp with time zone,
	CONSTRAINT "code_secours_lot_rang_pk" PRIMARY KEY("lot","rang")
);
--> statement-breakpoint
CREATE TABLE "demande_compte" (
	"id" uuid PRIMARY KEY NOT NULL,
	"utilisateur_id" text NOT NULL,
	"type" text NOT NULL,
	"valeur" text,
	"disponible_le" timestamp with time zone NOT NULL,
	"close_le" timestamp with time zone,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "essai" (
	"cle" text PRIMARY KEY NOT NULL,
	"nombre" integer NOT NULL,
	"fin_le" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "evenement_compte" (
	"id" uuid PRIMARY KEY NOT NULL,
	"utilisateur_id" text NOT NULL,
	"type" text NOT NULL,
	"detail" text,
	"cree_le" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invitation" (
	"empreinte" text PRIMARY KEY NOT NULL,
	"personne_id" uuid NOT NULL,
	"expire_le" timestamp with time zone NOT NULL,
	"utilisee_le" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "appareil_id" uuid;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "prouvee" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "prouvee_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "session" ADD COLUMN "pour_mot_de_passe" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "utilisateur" ADD COLUMN "protege_le" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "utilisateur" ADD COLUMN "lot_secours" uuid;--> statement-breakpoint
ALTER TABLE "appareil_compte" ADD CONSTRAINT "appareil_compte_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "application_codes" ADD CONSTRAINT "application_codes_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cle_acces" ADD CONSTRAINT "cle_acces_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "code_secours" ADD CONSTRAINT "code_secours_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "demande_compte" ADD CONSTRAINT "demande_compte_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evenement_compte" ADD CONSTRAINT "evenement_compte_utilisateur_id_utilisateur_id_fk" FOREIGN KEY ("utilisateur_id") REFERENCES "public"."utilisateur"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_personne_id_personne_id_fk" FOREIGN KEY ("personne_id") REFERENCES "public"."personne"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appareil_compte_utilisateur_id_empreinte_index" ON "appareil_compte" USING btree ("utilisateur_id","empreinte");--> statement-breakpoint
CREATE INDEX "cle_acces_utilisateur_id_index" ON "cle_acces" USING btree ("utilisateur_id");--> statement-breakpoint
CREATE INDEX "code_secours_utilisateur_id_index" ON "code_secours" USING btree ("utilisateur_id");--> statement-breakpoint
CREATE UNIQUE INDEX "demande_compte_utilisateur_id_type_index" ON "demande_compte" USING btree ("utilisateur_id","type") WHERE "demande_compte"."close_le" is null;--> statement-breakpoint
CREATE INDEX "evenement_compte_utilisateur_id_cree_le_index" ON "evenement_compte" USING btree ("utilisateur_id","cree_le");