import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

import { adresse } from "./aide.ts";

/** Un faux téléphone avec lecteur d'empreinte : juste assez de WebAuthn pour essayer le serveur. */
export function appareilFactice() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const id = randomBytes(32);
  let compteur = 0;
  const sha = (d: Buffer | string) => createHash("sha256").update(d).digest();
  const url = (b: Buffer) => b.toString("base64url");
  const texte = (t: string) => Buffer.concat([Buffer.from([0x60 | t.length]), Buffer.from(t)]);
  const octets = (b: Buffer) => Buffer.concat([b.length < 256 ? Buffer.from([0x58, b.length]) : Buffer.from([0x59, b.length >> 8, b.length & 255]), b]);
  const donnees = (drapeaux: number, reste = Buffer.alloc(0)) => {
    const n = Buffer.alloc(4);
    n.writeUInt32BE(++compteur);
    return Buffer.concat([sha(new URL(adresse).hostname), Buffer.from([drapeaux]), n, reste]);
  };
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  const commun = { id: url(id), rawId: url(id), type: "public-key", clientExtensionResults: {}, authenticatorAttachment: "platform" };
  return {
    creer({ challenge }: { challenge: string }, origin = adresse) {
      const jwk = publicKey.export({ format: "jwk" });
      const cose = Buffer.concat([
        Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
        octets(Buffer.from(jwk.x!, "base64url")),
        Buffer.from([0x22]),
        octets(Buffer.from(jwk.y!, "base64url")),
      ]);
      const auth = donnees(0x45, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]));
      const attestation = Buffer.concat([Buffer.from([0xa3]), texte("fmt"), texte("none"), texte("attStmt"), Buffer.from([0xa0]), texte("authData"), octets(auth)]);
      return {
        ...commun,
        response: { clientDataJSON: url(client("webauthn.create", challenge, origin)), attestationObject: url(attestation), transports: ["internal"] },
      };
    },
    /** `verifie` : faux si l'appareil n'a pas demandé l'empreinte. */
    signer({ challenge }: { challenge: string }, origin = adresse, verifie = true) {
      const [auth, c] = [donnees(verifie ? 0x05 : 0x01), client("webauthn.get", challenge, origin)];
      const signature = sign("sha256", Buffer.concat([auth, sha(c)]), privateKey);
      return { ...commun, response: { clientDataJSON: url(c), authenticatorData: url(auth), signature: url(signature) } };
    },
  };
}
