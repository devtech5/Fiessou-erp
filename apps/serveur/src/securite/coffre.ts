import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** Tout ce qui se calcule à partir du secret du serveur. Chaque usage a sa propre clé. */
export function creerCoffre(secret: string) {
  const cle = (usage: string) => Buffer.from(hkdfSync("sha256", secret, "fiessou", usage, 32));
  const [cleEmpreinte, cleChiffre] = [cle("empreinte"), cle("chiffre")];
  return {
    /** Un code court se devinerait à partir d'un simple hachage : l'empreinte dépend donc du secret. */
    empreinte: (...morceaux: string[]) => createHmac("sha256", cleEmpreinte).update(JSON.stringify(morceaux)).digest("hex"),
    chiffrer(texte: string) {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", cleChiffre, iv);
      const contenu = Buffer.concat([c.update(texte, "utf8"), c.final()]);
      return Buffer.concat([iv, c.getAuthTag(), contenu]).toString("base64");
    },
    dechiffrer(chiffre: string) {
      const o = Buffer.from(chiffre, "base64");
      const d = createDecipheriv("aes-256-gcm", cleChiffre, o.subarray(0, 12), { authTagLength: 16 });
      d.setAuthTag(o.subarray(12, 28));
      return d.update(o.subarray(28), undefined, "utf8") + d.final("utf8");
    },
  };
}
export type Coffre = ReturnType<typeof creerCoffre>;

export const nouveauJeton = () => randomBytes(32).toString("base64url");
export const chiffresAuHasard = (n: number) => Array.from({ length: n }, () => randomInt(10)).join("");
export const pareils = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/* L'application de codes : TOTP, RFC 6238, tel que le lisent Google Authenticator et les autres. */
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PAS = 30_000;

export const nouveauSecretTotp = () => Array.from(randomBytes(32), (o) => BASE32[o % 32]).join("");

export function codeTotp(secret: string, pas: number): string {
  let bits = "";
  for (const c of secret) bits += BASE32.indexOf(c).toString(2).padStart(5, "0");
  const cle = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(pas));
  const h = createHmac("sha1", cle).update(message).digest();
  const debut = h[19]! & 0x0f;
  return String((h.readUInt32BE(debut) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export const pasTotp = (maintenant = Date.now()) => Math.floor(maintenant / PAS);

/** Rend le pas du code s'il est bon, avec une demi-minute de tolérance de chaque côté. */
export function verifierTotp(secret: string, code: string, dernierPas: number): number | null {
  const ici = pasTotp();
  for (const pas of [ici, ici - 1, ici + 1]) if (pas > dernierPas && pareils(codeTotp(secret, pas), code)) return pas;
  return null;
}
