import { nouvelId, type Corps, type TypeOperation } from "@fiessou/noyau";

import { creerApplication } from "../application.ts";
import type { Base } from "../base.ts";

/** Une personne d'exemple, et comment ouvrir une session à son nom. */
export interface Personnage {
  cle: string;
  entreprise: string;
  nom: string;
  role: string;
  /** Rend les cookies de la nouvelle session. */
  entrer: () => Promise<string[]>;
}

export type Appel = (chemin: string, corps: unknown, method?: string) => Promise<unknown>;
export type Evenement = { [T in TypeOperation]: { type: T; corps: Corps<T>; ilYA?: number } }[TypeOperation];

const JOUR = 86_400_000;
export const MOT_DE_PASSE = "exemple2026";

/**
 * L'application, avec de quoi la remplir d'exemples. Tout passe par ses vraies
 * adresses : l'exemple obéit aux mêmes règles que la vie réelle. Les codes de
 * vérification restent ici, rien n'est envoyé.
 */
export function creerPlateau({ base, adresse, secret }: { base: Base; adresse: string; secret: string }) {
  const codes = new Map<string, string>();
  const retenir = async (cible: string, texte: string) => void codes.set(cible, texte.slice(0, 6));
  const app = creerApplication({
    base,
    adresse,
    secret,
    exemple: true,
    stockEntier: true,
    // La démonstration vit en mémoire.
    quotaFichiers: 20 * 1024 * 1024,
    messager: { email: (a, _, t) => retenir(a, t), telephone: retenir },
  });

  const demander = async (chemin: string, corps: unknown, method: string, cookie = "") => {
    const brut = corps instanceof Uint8Array;
    const r = await app.request(`/api${chemin}`, {
      method,
      headers: { cookie, "content-type": "application/json", origin: new URL(adresse).origin },
      body: corps === undefined ? undefined : brut ? new Uint8Array(corps) : JSON.stringify(corps),
    });
    if (!r.ok) throw new Error(`${chemin} : ${r.status} ${await r.text()}`);
    return r;
  };
  function visiteur(): Appel {
    const cookies = new Map<string, string>();
    return async (chemin, corps, method = "POST") => {
      const r = await demander(chemin, corps, method, [...cookies].map((c) => c.join("=")).join("; "));
      for (const c of r.headers.getSetCookie()) {
        const [nom, ...valeur] = c.split(";")[0]!.split("=");
        cookies.set(nom!, valeur.join("="));
      }
      return r.json();
    };
  }

  const appareils = new Map<Appel, string>();
  return {
    app,
    async inscrire(nom: string, email: string, telephone: string): Promise<Appel> {
      const appel = visiteur();
      await appel("/auth/inscription/code", { email });
      const { jeton } = (await appel("/auth/inscription/verifier", { email, code: codes.get(email) })) as { jeton: string };
      await appel("/auth/inscription/compte", { jeton, nom, email, motDePasse: MOT_DE_PASSE });
      await appel("/auth/phone-number/send-otp", { phoneNumber: telephone });
      await appel("/auth/phone-number/verify", { phoneNumber: telephone, code: codes.get(telephone), updatePhoneNumber: true });
      return appel;
    },
    /** Reprend une session de patron, dans un autre exemple que le sien. */
    async revenir(email: string): Promise<Appel> {
      const appel = visiteur();
      await appel("/auth/sign-in/email", { email, password: MOT_DE_PASSE });
      return appel;
    },
    async employe(telephone: string): Promise<Appel> {
      const appel = visiteur();
      await appel("/auth/phone-number/send-otp", { phoneNumber: telephone });
      await appel("/auth/phone-number/verify", { phoneNumber: telephone, code: codes.get(telephone) });
      return appel;
    },
    /** `ilYA` : l'âge de chaque opération, en jours. */
    async noter(entreprise: string, qui: Appel, evenements: Evenement[]) {
      // Jamais avant le début du mois : les totaux du mois resteraient vides en tout début de mois.
      const debutMois = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime();
      if (!appareils.has(qui)) appareils.set(qui, nouvelId());
      const operations = evenements.map(({ type, corps, ilYA = 0 }) => {
        const faiteLe = Math.max(debutMois, Math.round(Date.now() - ilYA * JOUR));
        return { id: nouvelId(faiteLe), type, faiteLe, corps };
      });
      const envoi = { appareil: { id: appareils.get(qui)!, nom: "Exemple" }, depuis: 0, tour: null, operations };
      const { refusees } = (await qui(`/entreprises/${entreprise}/synchro`, envoi)) as { refusees: { raison: string }[] };
      if (refusees[0]) throw new Error(`Exemple refusé : ${refusees[0].raison}`);
    },
    entrerPatron: (email: string) => async () =>
      (await demander("/auth/sign-in/email", { email, password: MOT_DE_PASSE }, "POST")).headers.getSetCookie(),
    entrerEmploye: (telephone: string) => async () => {
      await demander("/auth/phone-number/send-otp", { phoneNumber: telephone }, "POST");
      const code = codes.get(telephone);
      return (await demander("/auth/phone-number/verify", { phoneNumber: telephone, code }, "POST")).headers.getSetCookie();
    },
  };
}
export type Plateau = ReturnType<typeof creerPlateau>;
