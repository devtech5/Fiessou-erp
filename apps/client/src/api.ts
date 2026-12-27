import type { Compte, Depassement, Envoi, Metier, Personne, Reponse, Taille } from "@fiessou/noyau";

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
  PASSWORD_TOO_SHORT: "Le mot de passe doit avoir au moins 8 caractères.",
};

async function appeler<T>(chemin: string, corps?: unknown, method = corps === undefined ? "GET" : "POST"): Promise<T> {
  let reponse: Response;
  let contenu: { message?: string; code?: string };
  try {
    reponse = await fetch(`${SERVEUR}/api${chemin}`, {
      method,
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: corps === undefined ? undefined : JSON.stringify(corps),
      signal: AbortSignal.timeout(20_000),
    });
    // Un portail Wi-Fi ou un proxy répond parfois une page à la place du serveur.
    contenu = await reponse.json();
  } catch {
    throw new HorsLigne();
  }
  if (reponse.ok) return contenu as T;
  if (reponse.status === 429) throw new Error("Trop d’essais. Attendez une minute puis réessayez.");
  if (contenu.code) throw new Error(MESSAGES[contenu.code] ?? "Cette demande n’a pas pu aboutir.");
  if (reponse.status === 401) throw new SessionFinie("Connectez-vous de nouveau pour envoyer vos ventes.");
  throw new Error(contenu.message ?? "Cette demande n’a pas pu aboutir.");
}

export const api = {
  inscrire: (name: string, email: string, password: string) => appeler("/auth/sign-up/email", { name, email, password }),
  connecter: (email: string, password: string) => appeler("/auth/sign-in/email", { email, password }),
  deconnecter: () => appeler("/auth/sign-out", {}),
  compte: () => appeler<Compte>("/compte"),
  codeEmail: (email: string) => appeler("/auth/email-otp/send-verification-otp", { email, type: "email-verification" }),
  verifierEmail: (email: string, otp: string) => appeler("/auth/email-otp/verify-email", { email, otp }),
  codeTelephone: (phoneNumber: string) => appeler("/auth/phone-number/send-otp", { phoneNumber }),
  verifierTelephone: (phoneNumber: string, code: string) =>
    appeler("/auth/phone-number/verify", { phoneNumber, code, updatePhoneNumber: true }),
  codeMotDePasse: (email: string) => appeler("/auth/email-otp/request-password-reset", { email }),
  changerMotDePasse: (email: string, otp: string, password: string) => appeler("/auth/email-otp/reset-password", { email, otp, password }),
  creerActivite: (id: string, d: { nom: string; metier: Metier; taille: Taille }) => appeler<Compte>(`/entreprises/${id}`, d, "PUT"),
  enregistrerPersonne: ({ id, ...fiche }: Personne) => appeler<Compte>(`/personnel/${id}`, fiche, "PUT"),
  regler: (id: string, depassement: Depassement) => appeler<Compte>(`/entreprises/${id}`, { depassement }, "PATCH"),
  synchro: (id: string, envoi: Envoi) => appeler<Reponse>(`/entreprises/${id}/synchro`, envoi),
  retirerAppareil: (id: string, appareil: string) => appeler(`/entreprises/${id}/appareils/${appareil}/retirer`, {}),
};
