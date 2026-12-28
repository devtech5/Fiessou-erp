import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/browser";

import type {
  Administration,
  Compte,
  DemandeEnvoyee,
  DemandeRecue,
  Enseigne,
  Envoi,
  FicheAnnuaire,
  Fichier,
  Filtre,
  GesteDevis,
  MaLicence,
  Metier,
  NouvelleCommande,
  NouvelleDemandeDevis,
  Offre,
  PageAnnuaire,
  Personne,
  Reglages,
  Reponse,
  Resultat,
  Securite,
  Taille,
  Visiteur,
} from "@fiessou/noyau";
import { ecrireFiltre } from "@fiessou/noyau";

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

/** Un refus que l'écran sait traiter, reconnu par son code. */
export class Refus extends Error {
  override name = "Refus";
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const MESSAGES: Record<string, string> = {
  USER_ALREADY_EXISTS: "Cette adresse e-mail a déjà un compte. Connectez-vous.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Cette adresse e-mail a déjà un compte. Connectez-vous.",
  INVALID_EMAIL_OR_PASSWORD: "Identifiant ou mot de passe incorrect.",
  APPAREIL_BLOQUE: "Cet appareil a été bloqué par le propriétaire du compte. Débloquez-le depuis un autre appareil, dans Sécurité.",
  BLOQUE: "Trop d’erreurs. Attendez 15 minutes sur cet appareil, puis réessayez.",
  CLE_REFUSEE: "Votre empreinte ou votre visage n’a pas été reconnu. Réessayez, ou entrez avec votre mot de passe.",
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

const appeler = <T>(chemin: string, corps?: unknown, method = corps === undefined ? "GET" : "POST", entetes: Record<string, string> = {}) =>
  demander<T>(chemin, {
    method,
    headers: { "content-type": "application/json", ...entetes },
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
  if (contenu.code) throw new Refus(contenu.code, MESSAGES[contenu.code] ?? contenu.message ?? "Cette demande n’a pas pu aboutir.");
  if (reponse.status === 429) throw new Error("Trop d’essais. Attendez un moment puis réessayez.");
  if (reponse.status === 401) throw new SessionFinie("Connectez-vous de nouveau pour envoyer vos ventes.");
  if (reponse.status === 404) throw new AccesRetire(contenu.message ?? "Activité introuvable");
  throw new Error(contenu.message ?? "Cette demande n’a pas pu aboutir.");
}

/** Un message que Fiessou aurait envoyé. */
export interface MessageEssai {
  id: string;
  pour: string;
  texte: string;
}

export interface Personnage {
  cle: string;
  entreprise: string;
  nom: string;
  role: string;
}

export type Canal = "whatsapp" | "sms";
export type Preuve = { cle: AuthenticationResponseJSON } | { application: string } | { secours: string } | { motDePasse: string };

export const api = {
  codeInscription: (email: string) => appeler("/auth/inscription/code", { email }),
  verifierInscription: async (email: string, code: string) =>
    (await appeler<{ jeton: string }>("/auth/inscription/verifier", { email, code })).jeton,
  inscrire: (jeton: string, nom: string, email: string, motDePasse: string) =>
    appeler("/auth/inscription/compte", { jeton, nom, email, motDePasse }),
  /** L'identifiant est l'e-mail ou le numéro. */
  connecter: (email: string, password: string) => appeler("/auth/sign-in/email", { email, password }),
  deconnecter: () => appeler("/auth/sign-out", {}),
  compte: () => appeler<Compte>("/compte"),
  enseigne: (id: string) => appeler<Enseigne>(`/enseignes/${id}`),
  codeTelephone: (phoneNumber: string, canal: Canal) =>
    appeler("/auth/phone-number/send-otp", { phoneNumber }, "POST", { "x-canal": canal }),
  verifierTelephone: (phoneNumber: string, code: string) =>
    appeler("/auth/phone-number/verify", { phoneNumber, code, updatePhoneNumber: true }),
  /** Un employé entre avec son seul numéro. */
  entrerParTelephone: (phoneNumber: string, code: string) => appeler("/auth/phone-number/verify", { phoneNumber, code }),
  codeNouvelEmail: (newEmail: string) => appeler("/auth/email-otp/request-email-change", { newEmail }),
  ajouterEmail: async (newEmail: string, otp: string, motDePasse: string) => {
    await appeler("/auth/email-otp/change-email", { newEmail, otp });
    return appeler<Compte>("/compte/mot-de-passe", { motDePasse });
  },
  codeOubli: (email: string) => appeler("/auth/oubli/code", { email }),
  verifierOubli: (email: string, code: string) => appeler("/auth/oubli/verifier", { email, code }),
  optionsEntreeCle: () => appeler<{ ouverture: string; options: PublicKeyCredentialRequestOptionsJSON }>("/auth/cle/options", {}),
  entrerParCle: (ouverture: string, reponse: AuthenticationResponseJSON) => appeler("/auth/cle/entrer", { ouverture, reponse }),
  securite: {
    lire: () => appeler<Securite>("/securite"),
    optionsPreuve: () => appeler<PublicKeyCredentialRequestOptionsJSON>("/securite/prouver/options", {}),
    prouver: (preuve: Preuve) => appeler<Securite>("/securite/prouver", preuve),
    declarer: (aMoi: boolean) => appeler<Securite>("/securite/appareil", { aMoi }),
    invitation: (jeton: string) => appeler<Securite>("/securite/invitation", { jeton }),
    optionsCle: () => appeler<PublicKeyCredentialCreationOptionsJSON>("/securite/cle/options", {}),
    ajouterCle: (reponse: RegistrationResponseJSON, nom: string) => appeler<Securite>("/securite/cle", { reponse, nom }),
    retirerCle: (id: string) => appeler<Securite>("/securite/cle/retirer", { id }),
    application: () => appeler<{ secret: string; lien: string }>("/securite/application", {}),
    confirmerApplication: (code: string) => appeler<Securite>("/securite/application/confirmer", { code }),
    retirerApplication: () => appeler<Securite>("/securite/application/retirer", {}),
    secours: () => appeler<{ lot: string; codes: string[] }>("/securite/secours", {}),
    confirmerSecours: (lot: string, code: string) => appeler<Securite>("/securite/secours/confirmer", { lot, code }),
    motDePasse: (motDePasse: string, fermerAutres: boolean) => appeler<Securite>("/securite/mot-de-passe", { motDePasse, fermerAutres }),
    appareil: (id: string, geste: "couper" | "bloquer" | "debloquer") => appeler<Securite>(`/securite/appareils/${id}/${geste}`, {}),
    annuler: (demande: string) => appeler<Securite>(`/securite/demandes/${demande}/annuler`, {}),
    codeNumero: (numero: string, canal: Canal) => appeler("/securite/numero/code", { numero, canal }),
    changerNumero: (numero: string, code: string) => appeler<Securite>("/securite/numero", { numero, code }),
    codePerte: () => appeler("/securite/perte/code", {}),
    demanderPerte: (code: string) => appeler<Securite>("/securite/perte", { code }),
    finirPerte: (code: string) => appeler<Securite>("/securite/perte/finir", { code }),
  },
  licence: {
    lire: (id: string) => appeler<MaLicence>(`/entreprises/${id}/licence`),
    commander: (id: string, commande: NouvelleCommande) => appeler<MaLicence>(`/entreprises/${id}/licence/commandes`, commande),
    annuler: (id: string, commande: string) => appeler<MaLicence>(`/entreprises/${id}/licence/commandes/${commande}/annuler`, {}),
    payerEssai: (id: string, commande: string) => appeler<MaLicence>(`/entreprises/${id}/licence/commandes/${commande}/payer-essai`, {}),
    activer: (code: string) => appeler<{ entrepriseId: string; compte: Compte }>("/licences/activer", { code }),
  },
  administration: {
    lire: () => appeler<Administration>("/administration/licences"),
    offre: (offre: Offre) => appeler<Administration>("/administration/offre", offre, "PUT"),
    commande: (id: string, geste: "valider" | "annuler") => appeler<Administration>(`/administration/commandes/${id}/${geste}`, {}),
  },
  inviter: async (personne: string) => (await appeler<{ jeton: string }>(`/personnel/${personne}/invitation`, {})).jeton,
  deciderAppareil: (id: string, accepter: boolean) => appeler<Compte>(`/appareils/${id}`, { accepter }),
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
  /** La partie publique : se lit sans compte. */
  annuaire: {
    moi: () => appeler<Visiteur>("/annuaire/moi"),
    chercher: (filtre: Partial<Filtre>) => appeler<Resultat>(`/annuaire${ecrireFiltre(filtre)}`),
    fiche: (id: string) => appeler<FicheAnnuaire>(`/annuaire/${encodeURIComponent(id)}`),
    adresseLogo: (id: string, version: string) => `${SERVEUR}/api/annuaire/${id}/logo?v=${version}`,
    demander: (id: string, demande: NouvelleDemandeDevis) => appeler<DemandeEnvoyee[]>(`/annuaire/${id}/devis`, demande),
    demandes: () => appeler<DemandeEnvoyee[]>("/annuaire/demandes"),
    annuler: (demande: string) => appeler<DemandeEnvoyee[]>(`/annuaire/demandes/${demande}/annuler`, {}),
  },
  /** La même chose, du côté de l'entreprise. */
  maPage: {
    lire: (id: string) => appeler<{ page: PageAnnuaire | null; demandes: DemandeRecue[] }>(`/entreprises/${id}/annuaire`),
    enregistrer: (id: string, page: PageAnnuaire) => appeler<PageAnnuaire>(`/entreprises/${id}/annuaire`, page, "PUT"),
    repondre: (id: string, demande: string, geste: GesteDevis, message = "") =>
      appeler<DemandeRecue[]>(`/entreprises/${id}/devis/${demande}`, { geste, message }),
  },
  /** Seulement sur l'adresse de démonstration. */
  demo: {
    code: (code: string) => appeler("/demo/code", { code }),
    personnages: () => appeler<Personnage[]>("/demo"),
    entrer: (cle: string) => appeler("/demo/personnage", { cle }),
    essayer: () => appeler("/demo/essai", {}),
    messages: () => appeler<MessageEssai[]>("/demo/messages"),
    remettreAZero: () => appeler("/demo/remise-a-zero", {}),
  },
  retirerAppareil: (id: string, appareil: string) => appeler(`/entreprises/${id}/appareils/${appareil}/retirer`, {}),
};
