import { codeCourtFaible } from "@fiessou/noyau";

/**
 * Le code court protège l'écran quand le téléphone passe de main en main.
 * Il marche sans Internet. Il ne chiffre pas les données : contre un vol,
 * c'est le verrouillage du téléphone lui-même qui protège.
 */
const CLE = "fiessou-verrou";
const ESSAIS = 5;
/** Sans toucher l'écran pendant ce temps, le code est redemandé. */
export const REPOS = 5 * 60_000;

interface Garde {
  sel: string;
  empreinte: string;
  essais: number;
}

const lire = () => JSON.parse(localStorage.getItem(CLE) ?? "null") as Garde | null;
const ecrire = (g: Garde) => localStorage.setItem(CLE, JSON.stringify(g));
const enHexa = (octets: Uint8Array) => [...octets].map((o) => o.toString(16).padStart(2, "0")).join("");

async function empreinteDe(code: string, sel: string) {
  const texte = new TextEncoder();
  const cle = await crypto.subtle.importKey("raw", texte.encode(code), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: texte.encode(sel), iterations: 200_000 }, cle, 256);
  return enHexa(new Uint8Array(bits));
}

export const aUnCode = () => lire() !== null;
export const retirerCode = () => localStorage.removeItem(CLE);

/** Le code est proposé une seule fois, à la première entrée d'un compte sur cet appareil. */
const PROPOSE = "fiessou-code-propose";
export const codePropose = () => aUnCode() || localStorage.getItem(PROPOSE) !== null;
export const noterCodePropose = () => localStorage.setItem(PROPOSE, "oui");
export function oublierVerrou() {
  retirerCode();
  localStorage.removeItem(PROPOSE);
}

export async function choisirCode(code: string) {
  if (codeCourtFaible(code)) throw new Error("Ce code se devine trop vite. Évitez 0000, 1234 ou une année.");
  const sel = enHexa(crypto.getRandomValues(new Uint8Array(16)));
  ecrire({ sel, empreinte: await empreinteDe(code, sel), essais: 0 });
}

export const codeBloque = () => (lire()?.essais ?? 0) >= ESSAIS;

/** Rend vrai si le code est bon. Chaque erreur compte, même après un rechargement. */
export async function verifierCode(code: string): Promise<boolean> {
  const g = lire();
  if (!g) return true;
  if (codeBloque()) return false;
  ecrire({ ...g, essais: g.essais + 1 });
  if ((await empreinteDe(code, g.sel)) !== g.empreinte) return false;
  ecrire({ ...g, essais: 0 });
  return true;
}
