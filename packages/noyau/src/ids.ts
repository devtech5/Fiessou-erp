/**
 * UUID v7 : l'appareil crée lui-même l'identifiant, même sans réseau, et les
 * identifiants se rangent dans l'ordre du temps.
 */
export function nouvelId(maintenant = Date.now()): string {
  const o = crypto.getRandomValues(new Uint8Array(16));
  let t = maintenant;
  for (let i = 5; i >= 0; i--) {
    o[i] = t % 256;
    t = Math.floor(t / 256);
  }
  o[6] = (o[6]! & 0x0f) | 0x70;
  o[8] = (o[8]! & 0x3f) | 0x80;
  const h = [...o].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
