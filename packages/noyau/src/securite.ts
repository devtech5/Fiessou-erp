import type { Role } from "./droits.ts";

/**
 * La protection d'un compte, montrée par une couleur. Rouge : l'e-mail est
 * vérifié, pas encore le numéro. Orange : il manque le double facteur. Vert :
 * tout est en place, et le compte peut prendre un abonnement.
 */
export const NIVEAUX = {
  rouge: { nom: "Compte non protégé", part: 10 },
  orange: { nom: "Protection incomplète", part: 60 },
  vert: { nom: "Compte protégé", part: 100 },
} as const;
export type Niveau = keyof typeof NIVEAUX;

export const niveauDe = (c: { emailVerifie: boolean; telephoneVerifie: boolean; protege: boolean }): Niveau =>
  c.telephoneVerifie ? (c.protege ? "vert" : "orange") : "rouge";

/** Ce qui manque à une session avant d'ouvrir l'application. */
export type Blocage =
  /** Le mot de passe est bon, reste à prouver le double facteur. */
  | "second-facteur"
  /** Mot de passe oublié : il faut en choisir un nouveau. */
  | "mot-de-passe"
  /** Un gérant ou un comptable doit d'abord protéger son compte. */
  | "a-proteger"
  /** Le patron doit autoriser ce téléphone. */
  | "appareil";

/** Ces accès touchent à l'argent ou au personnel : le double facteur y est obligatoire. */
export const accesSensible = (role: Role) => role === "gerant" || role === "comptable";

export interface AppareilDuCompte {
  id: string;
  nom: string;
  ici: boolean;
  deConfiance: boolean;
  bloque: boolean;
  vuLe: number;
}

export type TypeEvenement =
  | "appareil.nouveau"
  | "appareil.bloque"
  | "essais.bloques"
  | "mot-de-passe.change"
  | "protection.activee"
  | "protection.changee"
  | "secours.utilise"
  | "secours.renouveles"
  | "numero.demande"
  | "numero.change"
  | "perte.demande"
  | "perte.finie"
  | "demande.annulee";

export const EVENEMENTS: Record<TypeEvenement, string> = {
  "appareil.nouveau": "Connexion depuis un nouvel appareil",
  "appareil.bloque": "Appareil bloqué",
  "essais.bloques": "Trop d’erreurs à la connexion",
  "mot-de-passe.change": "Mot de passe changé",
  "protection.activee": "Double facteur activé",
  "protection.changee": "Double facteur modifié",
  "secours.utilise": "Code de secours utilisé",
  "secours.renouveles": "Nouveaux codes de secours",
  "numero.demande": "Changement de numéro demandé",
  "numero.change": "Numéro changé",
  "perte.demande": "Récupération du compte demandée",
  "perte.finie": "Compte récupéré, double facteur à refaire",
  "demande.annulee": "Demande annulée",
};

export interface Securite {
  nom: string;
  email: string | null;
  telephone: string | null;
  niveau: Niveau;
  blocage: Blocage | null;
  aMotDePasse: boolean;
  /** Faux quand il faut prouver de nouveau son identité avant un changement important. */
  preuveValable: boolean;
  /** Cet appareil n'a encore jamais été déclaré comme sien. */
  appareilNouveau: boolean;
  application: boolean;
  /** Vides tant que la session est bloquée. */
  cles: { id: string; nom: string; creeLe: number }[];
  aUneCle: boolean;
  codesRestants: number;
  appareils: AppareilDuCompte[];
  demandes: { id: string; type: "numero" | "perte"; valeur: string | null; disponibleLe: number }[];
  evenements: { id: string; type: TypeEvenement; detail: string | null; quand: number }[];
}

/** Un nouveau téléphone d'employé, que le patron doit accepter. */
export interface AppareilEnAttente {
  id: string;
  personne: string;
  appareil: string;
  quand: number;
}

export const CODES_SECOURS = 8;
/** Le code que la personne retape, pour être sûre de les avoir gardés. */
export const RANG_A_RETAPER = 3;

const COURANTS =
  /^(motdepasse|password|passw0rd|azerty|qwerty|iloveyou|jetaime|bonjour|soleil|abidjan|cotedivoire|coteivoire|fiessou|admin|administrateur|bienvenue|welcome|football|chocolat|doudou|loulou|princesse|maman|papa|jesus|dieu|dieumerci|amour|secret|letmein|dragon|monkey|elephant|elephants)[\d!.@#*_-]*$/;

/** Rend la raison du refus, ou null si le mot de passe convient. */
export function jugerMotDePasse(motDePasse: string, personne: { nom?: string; email?: string } = {}): string | null {
  if (motDePasse.length < 8) return "Le mot de passe doit avoir au moins 8 caractères.";
  if (motDePasse.length > 128) return "Le mot de passe est trop long.";
  const plat = aplatir(motDePasse);
  const suite = "0123456789012345678909876543210987654321abcdefghijklmnopqrstuvwxyzazertyuiopqsdfghjklmwxcvbnqwertyuiop";
  if (COURANTS.test(plat) || /^(.{1,3})\1+$/.test(plat) || suite.includes(plat))
    return "Ce mot de passe est trop courant. Choisissez-en un plus personnel.";
  const morceaux = [...(personne.nom ?? "").split(/\s+/), (personne.email ?? "").split("@")[0]!].map(aplatir);
  if (morceaux.some((m) => m.length >= 4 && plat.includes(m)))
    return "Le mot de passe ne doit contenir ni votre nom ni votre e-mail.";
  return null;
}
const aplatir = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** 0000, 1234, 8765… : les premiers codes qu'essaie un voleur. */
export function codeCourtFaible(code: string): boolean {
  const ecarts = [...code].slice(1).map((c, i) => Number(c) - Number(code[i]));
  const pareils = ecarts.every((e) => e === ecarts[0]);
  return (pareils && Math.abs(ecarts[0] ?? 0) <= 1) || code.slice(0, 2) === code.slice(2) || /^(19|20)\d\d$/.test(code);
}

/** Un code de secours s'écrit en deux groupes : 4821 9037. */
export const lireCodeSecours = (saisie: string) => saisie.replace(/\D/g, "");
export const ecrireCodeSecours = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`;
