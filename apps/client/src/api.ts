import type { Compte, Enseigne, Envoi, Fichier, Metier, Personne, Reglages, Reponse, Taille } from "@fiessou/noyau";

/** Vide sur le web : même adresse que la page. Les versions installées donneront l'adresse du serveur. */
const SERVEUR: string = import.meta.env.VITE_SERVEUR ?? "";

/** Le serveur n'a pas pu être joint, même si le téléphone affiche du réseau. */
export class HorsLigne extends Error {
  override name = "HorsLigne";
  constructor() {
    super("Pas d’Internet pour le moment. Vérifiez la connexion puis réessayez.");
  }
}
export class SessionFinie extends Error {
  override name = "SessionFinie";
}
/** L'activité n'existe plus pour cette personne : son accès a été retiré. */
export class AccesRetire extends Error {
  override name = "AccesRetire";
}

const MESSAGES: Record<string, string> = {
  USER_ALREADY_EXISTS: "Cette adresse e-mail a déjà un compte. Connectez-vous.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Cette adresse e-mail a déjà un compte. Connectez-vous.",
  INVALID_EMAIL_OR_PASSWORD: "Adresse e-mail ou mot de passe incorrect.",
  INVALID_EMAIL: "Cette adresse e-mail n’est pas valable.",
  INVALID_OTP: "Ce code n’est pas le bon. Vérifiez les 6 chiffres.",
  OTP_EXPIRED: "Ce code n’est plus valable. Demandez-en un nouveau.",
  OTP_NOT_FOUND: "Ce code n’est plus valable. Demandez-en un nouveau.",
  TOO_MANY_ATTEMPTS: "Trop d’erreurs. Demandez un nouveau code.",
  INVALID_PHONE_NUMBER: "Ce numéro ne peut pas recevoir de code. Donnez un numéro mobile.",
  PHONE_NUMBER_EXIST: "Ce numéro est déjà lié à un autre compte Fiessou.",
  INVALID_PASSWORD: "Mot de passe incorrect.",
  COMPTE_AVEC_EMAIL: "Ce numéro a déjà un compte Fiessou avec un e-mail. Entrez avec votre e-mail et votre mot de passe.",
  AUCUN_ACCES: "Ce numéro n’a pas encore d’accès. Demandez à votre patron de l’ajouter dans son personnel.",
  PASSWORD_ALREADY_SET: "Ce compte a déjà un mot de passe.",
  PASSWORD_TOO_SHORT: "Le mot de passe doit avoir au moins 8 caractères.",
};

const appeler = <T>(chemin: string, corps?: unknown, method = corps === undefined ? "GET" : "POST") =>
  demander<T>(chemin, {
    method,
    headers: { "content-type": "application/json" },
    body: corps === undefined ? undefined : JSON.stringify(corps),
    signal: AbortSignal.timeout(20_000),
  });

async function demander<T>(chemin: string, requete: RequestInit): Promise<T> {
  let reponse: Response;
  let contenu: { message?: string; code?: string };
  try {
    reponse = await fetch(`${SERVEUR}/api${chemin}`, { ...requete, credentials: "include" });
    // Un portail Wi-Fi ou un proxy répond parfois une page à la place du serveur.
    contenu = await reponse.json();
  } catch {
    throw new HorsLigne();
  }
  if (reponse.ok) return contenu as T;
  if (reponse.status === 429) throw new Error("Trop d’essais. Attendez une minute puis réessayez.");
  if (contenu.code) throw new Error(MESSAGES[contenu.code] ?? "Cette demande n’a pas pu aboutir.");
  if (reponse.status === 401) throw new SessionFinie("Connectez-vous de nouveau pour envoyer vos ventes.");
  if (reponse.status === 404) throw new AccesRetire(contenu.message ?? "Activité introuvable");
  throw new Error(contenu.message ?? "Cette demande n’a pas pu aboutir.");
}

export interface Personnage {
  cle: string;
  entreprise: string;
  nom: string;
  role: string;
}

export const api = {
  inscrire: (name: string, email: string, password: string) => appeler("/auth/sign-up/email", { name, email, password }),
  connecter: (email: string, password: string) => appeler("/auth/sign-in/email", { email, password }),
  deconnecter: () => appeler("/auth/sign-out", {}),
  compte: () => appeler<Compte>("/compte"),
  enseigne: (id: string) => appeler<Enseigne>(`/enseignes/${id}`),
  codeEmail: (email: string) => appeler("/auth/email-otp/send-verification-otp", { email, type: "email-verification" }),
  verifierEmail: (email: string, otp: string) => appeler("/auth/email-otp/verify-email", { email, otp }),
  /** Le mot de passe n'est demandé que pour remplacer un numéro déjà vérifié. */
  codeTelephone: (phoneNumber: string, motDePasse?: string) => appeler("/auth/phone-number/send-otp", { phoneNumber, motDePasse }),
  verifierTelephone: (phoneNumber: string, code: string, motDePasse?: string) =>
    appeler("/auth/phone-number/verify", { phoneNumber, code, motDePasse, updatePhoneNumber: true }),
  /** Un employé entre avec son seul numéro. */
  entrerParTelephone: (phoneNumber: string, code: string) => appeler("/auth/phone-number/verify", { phoneNumber, code }),
  codeNouvelEmail: (newEmail: string) => appeler("/auth/email-otp/request-email-change", { newEmail }),
  ajouterEmail: async (newEmail: string, otp: string, motDePasse: string) => {
    await appeler("/auth/email-otp/change-email", { newEmail, otp });
    return appeler<Compte>("/compte/mot-de-passe", { motDePasse });
  },
  codeMotDePasse: (email: string) => appeler("/auth/email-otp/request-password-reset", { email }),
  changerMotDePasse: (email: string, otp: string, password: string) => appeler("/auth/email-otp/reset-password", { email, otp, password }),
  creerActivite: (id: string, d: { nom: string; metier: Metier; taille: Taille }) => appeler<Compte>(`/entreprises/${id}`, d, "PUT"),
  enregistrerPersonne: ({ id, ...fiche }: Personne) => appeler<Compte>(`/personnel/${id}`, fiche, "PUT"),
  regler: (id: string, reglages: Reglages) => appeler<Compte>(`/entreprises/${id}`, reglages, "PATCH"),
  synchro: (id: string, envoi: Envoi) => appeler<Reponse>(`/entreprises/${id}/synchro`, envoi),
  /** Un fichier de 10 Mo passe en quelques minutes sur un réseau lent. */
  deposer: (id: string, fichier: string, contenu: File) =>
    demander<Fichier>(`/entreprises/${id}/fichiers/${fichier}?nom=${encodeURIComponent(contenu.name)}`, {
      method: "PUT",
      headers: { "content-type": "application/octet-stream" },
      body: contenu,
      signal: AbortSignal.timeout(300_000),
    }),
  adresseFichier: (id: string, fichier: string) => `${SERVEUR}/api/entreprises/${id}/fichiers/${fichier}`,
  /** Seulement sur l'adresse de démonstration. */
  demo: {
    code: (code: string) => appeler("/demo/code", { code }),
    personnages: () => appeler<Personnage[]>("/demo"),
    entrer: (cle: string) => appeler("/demo/personnage", { cle }),
    remettreAZero: () => appeler("/demo/remise-a-zero", {}),
  },
  retirerAppareil: (id: string, appareil: string) => appeler(`/entreprises/${id}/appareils/${appareil}/retirer`, {}),
};
