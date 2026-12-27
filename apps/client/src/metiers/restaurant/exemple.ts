import { dessinerPlan, nouvelId, type Poste } from "@fiessou/noyau";

import { noterTout } from "../../magasin.ts";
import { preparerPhoto } from "./Photo.tsx";

/** Tirage reproductible : le même plat garde toujours le même dessin. */
function tirage(graine: number) {
  let g = graine * 7919 + 13;
  return () => (g = (g * 48271) % 2147483647) / 2147483647;
}
/** Beaucoup de petites formes dans un rond : grains, morceaux, herbes. */
function semer(n: number, [cx, cy, rx, ry]: number[], graine: number, forme: (x: number, y: number, a: number, h: number) => string) {
  const h = tirage(graine);
  return Array.from({ length: n }, () => {
    const [angle, r] = [h() * 2 * Math.PI, Math.sqrt(h())];
    return forme(cx! + rx! * r * Math.cos(angle), cy! + ry! * r * Math.sin(angle), h() * 360, h());
  }).join("");
}
const grain =
  (couleurs: string[], l = 5, e = 2.6) =>
  (x: number, y: number, a: number, h: number) =>
    `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${l}" ry="${e}" fill="${couleurs[Math.floor(h * couleurs.length)]}" transform="rotate(${a.toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;

const cadre = (fond: string, contenu: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><defs><radialGradient id="f" cx=".35" cy=".2" r="1.1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient><filter id="o" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="7" stdDeviation="7" flood-opacity=".32"/></filter><filter id="p" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-opacity=".35"/></filter></defs><rect width="480" height="360" fill="${fond}"/><rect width="480" height="360" fill="url(#f)"/>${contenu}</svg>`;
const assiette = (contenu: string) =>
  `<ellipse cx="240" cy="184" rx="172" ry="150" fill="#fbfaf6" filter="url(#o)"/><ellipse cx="240" cy="184" rx="136" ry="116" fill="#f0ede4"/>${contenu}`;
const bol = (couleur: string, sauce: string, contenu: string, x = 240, r = 128) =>
  `<circle cx="${x}" cy="182" r="${r}" fill="${couleur}" filter="url(#o)"/><circle cx="${x}" cy="182" r="${r - 16}" fill="${sauce}"/><ellipse cx="${x - r * 0.25}" cy="${182 - r * 0.42}" rx="${r * 0.4}" ry="${r * 0.12}" fill="#fff" opacity=".18"/>${contenu}`;
const crudites = (x: number, y: number) =>
  [0, 1, 2]
    .map(
      (i) =>
        `<circle cx="${x + i * 21}" cy="${y + (i % 2) * 11}" r="17" fill="#d8402c" filter="url(#p)"/><circle cx="${x + i * 21}" cy="${y + (i % 2) * 11}" r="11" fill="#ef7a5c"/>`,
    )
    .join("") +
  [0, 1].map((i) => `<circle cx="${x + 10 + i * 24}" cy="${y + 34}" r="13" fill="none" stroke="#e9d3ee" stroke-width="5"/>`).join("");
const poisson = `<g filter="url(#p)" transform="rotate(-14 270 160)"><path d="M150 160q70-62 170-14l44-30-8 46 12 44-48-28q-96 46-170-18z" fill="#8a4f1f"/><path d="M196 138l10 42M230 128l10 58M264 130l8 54M296 138l4 36" stroke="#4a2710" stroke-width="7" stroke-linecap="round"/><circle cx="176" cy="154" r="6" fill="#f8ead0"/></g>`;
const poulet = (x: number, y: number, a: number) =>
  `<g filter="url(#p)" transform="translate(${x} ${y}) rotate(${a})"><path d="M-54 4q0-44 50-42 44 4 50 34l40 10q14 4 10 14-6 8-18 4l-38-2q-20 26-54 22-38-6-40-40z" fill="#9c4a16"/><path d="M-36-10q14-18 40-14" stroke="#d98a45" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M-20 14l20-14M4 24l20-16" stroke="#5a270a" stroke-width="6" stroke-linecap="round"/></g>`;
const verre = (couleur: string, garniture: string) =>
  `<g filter="url(#o)"><path d="M172 66h136l-18 236q-2 16-18 16h-64q-16 0-18-16z" fill="#fff" opacity=".55"/><path d="M178 104h124l-15 194q-1 10-12 10h-70q-11 0-12-10z" fill="${couleur}"/></g><path d="M196 112l8 176" stroke="#fff" stroke-width="9" opacity=".35" stroke-linecap="round"/><rect x="206" y="120" width="36" height="34" rx="7" fill="#fff" opacity=".4" transform="rotate(-12 224 137)"/><rect x="246" y="132" width="34" height="32" rx="7" fill="#fff" opacity=".32" transform="rotate(16 263 148)"/><path d="M262 108L300 24" stroke="#f28c28" stroke-width="10" stroke-linecap="round"/>${garniture}`;
const boule = (x: number, y: number, r: number, c: string, clair: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" filter="url(#p)"/><ellipse cx="${x - r * 0.3}" cy="${y - r * 0.35}" rx="${r * 0.4}" ry="${r * 0.25}" fill="${clair}"/>`;

const PLATS: { nom: string; prix: number; rubrique: string; description: string; poste?: Poste; dessin: string }[] = [
  {
    nom: "Salade d’avocat",
    prix: 1500,
    rubrique: "Entrées",
    description: "Avocat, tomate, oignon",
    dessin: cadre(
      "#c8b48a",
      assiette(
        semer(60, [240, 186, 122, 100], 3, grain(["#5d9a3a", "#7dba4c", "#3f7a2a"], 22, 10)) +
          semer(
            11,
            [240, 180, 96, 74],
            5,
            (x, y, a) =>
              `<g transform="translate(${x} ${y}) rotate(${a})" filter="url(#p)"><path d="M-30 0q30-34 60 0-30-14-60 0z" fill="#d9e58a" stroke="#4d7a2c" stroke-width="4"/></g>`,
          ) +
          crudites(170, 210) +
          crudites(270, 130),
      ),
    ),
  },
  {
    nom: "Poulet braisé",
    prix: 4000,
    rubrique: "Grillades",
    description: "Demi-poulet au feu de bois, avec attiéké",
    dessin: cadre(
      "#7a4a2a",
      assiette(
        semer(420, [178, 214, 78, 60], 8, grain(["#f6ecc6", "#efe0ab", "#fff8df"])) +
          poulet(262, 142, -14) +
          poulet(292, 214, 12) +
          crudites(150, 128),
      ),
    ),
  },
  {
    nom: "Poisson braisé",
    prix: 5000,
    rubrique: "Grillades",
    description: "Carpe entière, tomate et oignon",
    dessin: cadre(
      "#2f6a72",
      assiette(`<g transform="translate(-16 26) scale(1.04)">${poisson}</g>` + crudites(150, 240) + crudites(280, 246)),
    ),
  },
  {
    nom: "Brochettes de bœuf",
    prix: 2500,
    rubrique: "Grillades",
    description: "Trois brochettes, piment à part",
    dessin: cadre(
      "#c9763a",
      assiette(
        [0, 1, 2]
          .map(
            (i) =>
              `<g filter="url(#p)" transform="translate(0 ${i * 56}) rotate(-10 240 130)"><path d="M104 130h280" stroke="#d9b47a" stroke-width="7" stroke-linecap="round"/>${[0, 1, 2, 3, 4].map((j) => `<rect x="${140 + j * 41}" y="${108 + (j % 2) * 4}" width="37" height="38" rx="10" fill="${j % 2 ? "#6e2f14" : "#854019"}"/>${j < 4 ? `<rect x="${174 + j * 41}" y="112" width="9" height="34" rx="4" fill="${j % 2 ? "#4f9a3c" : "#d8402c"}"/>` : ""}`).join("")}</g>`,
          )
          .join(""),
      ),
    ),
  },
  {
    nom: "Attiéké poisson",
    prix: 3000,
    rubrique: "Plats",
    description: "Poisson frit, tomate, oignon, piment",
    dessin: cadre(
      "#d9a441",
      assiette(
        semer(700, [222, 212, 116, 78], 21, grain(["#f6ecc6", "#efe0ab", "#fff8df", "#e6d595"])) +
          `<g transform="translate(6 -22) scale(.96)">${poisson}</g>` +
          crudites(286, 236),
      ),
    ),
  },
  {
    nom: "Foutou sauce graine",
    prix: 2500,
    rubrique: "Plats",
    description: "Foutou banane, viande de bœuf",
    dessin: cadre(
      "#4d7a4a",
      bol(
        "#f4f1ea",
        "#a3321a",
        semer(
          7,
          [330, 186, 62, 58],
          9,
          (x, y, a) =>
            `<rect x="${x - 19}" y="${y - 14}" width="38" height="28" rx="9" fill="#5a2411" transform="rotate(${a} ${x} ${y})" filter="url(#p)"/>`,
        ) + semer(26, [330, 182, 80, 80], 4, grain(["#d9622c", "#e98a3c"], 7, 5)),
        330,
        116,
      ) +
        `<ellipse cx="136" cy="190" rx="104" ry="92" fill="#fbfaf6" filter="url(#o)"/>` +
        boule(136, 178, 66, "#eebb45", "#f9dc86"),
    ),
  },
  {
    nom: "Riz sauce arachide",
    prix: 2000,
    rubrique: "Plats",
    description: "Riz parfumé, viande mijotée",
    dessin: cadre(
      "#8c3b2e",
      assiette(
        semer(620, [186, 190, 76, 90], 31, grain(["#fffdf6", "#f3efe2", "#fff"], 6, 2.4)) +
          `<path d="M246 96q104-10 118 84-4 92-112 100-40-90-6-184z" fill="#b8692a"/>` +
          semer(
            6,
            [302, 186, 40, 62],
            12,
            (x, y, a) =>
              `<rect x="${x - 19}" y="${y - 14}" width="38" height="28" rx="9" fill="#5f2c12" transform="rotate(${a} ${x} ${y})" filter="url(#p)"/>`,
          ),
      ),
    ),
  },
  {
    nom: "Kedjenou de poulet",
    prix: 3500,
    rubrique: "Plats",
    description: "Cuit à l’étouffée dans son canari",
    dessin: cadre(
      "#d8c39a",
      bol(
        "#5b3420",
        "#c1521f",
        `<g transform="translate(-10 -4) scale(.92)">${poulet(236, 160, -20)}${poulet(296, 226, 20)}</g>` +
          semer(16, [240, 184, 96, 92], 6, grain(["#d8402c", "#4f9a3c", "#f0b03c"], 12, 8)),
        240,
        146,
      ),
    ),
  },
  {
    nom: "Alloco",
    prix: 1000,
    rubrique: "Accompagnements",
    description: "Banane plantain frite",
    dessin: cadre(
      "#3f7f86",
      assiette(
        semer(
          34,
          [240, 186, 104, 84],
          17,
          (x, y, a, h) =>
            `<g transform="translate(${x} ${y}) rotate(${a})" filter="url(#p)"><rect x="-30" y="-14" width="60" height="28" rx="14" fill="${h > 0.5 ? "#e39a1f" : "#cf7d14"}"/><rect x="-20" y="-8" width="36" height="9" rx="4" fill="#f7c95c"/></g>`,
        ),
      ),
    ),
  },
  {
    nom: "Bissap",
    prix: 500,
    rubrique: "Boissons",
    description: "Fleurs d’hibiscus, menthe",
    poste: "bar",
    dessin: cadre(
      "#f0c7ce",
      verre("#9b1743", `<path d="M196 96q-34-46-62-20 12 34 62 20zM204 92q-8-54 26-60 14 40-26 60z" fill="#4f9a3c"/>`),
    ),
  },
  {
    nom: "Jus de gingembre",
    prix: 500,
    rubrique: "Boissons",
    description: "Gnamakoudji frais, citron",
    poste: "bar",
    dessin: cadre(
      "#7fb3a4",
      verre(
        "#eccb5c",
        `<circle cx="190" cy="92" r="36" fill="#f3dc55" filter="url(#p)"/><circle cx="190" cy="92" r="28" fill="#fbf0a4"/><path d="M190 64v56M162 92h56M170 72l40 40M210 72l-40 40" stroke="#f3dc55" stroke-width="4"/>`,
      ),
    ),
  },
  {
    nom: "Eau minérale, 1,5 L",
    prix: 1000,
    rubrique: "Boissons",
    description: "",
    poste: "bar",
    dessin: cadre(
      "#a9d3e4",
      `<g filter="url(#o)"><rect x="216" y="22" width="48" height="26" rx="6" fill="#1f6fa8"/><path d="M220 48h40q2 34 30 54 8 8 8 22v190q0 20-20 20h-76q-20 0-20-20V124q0-14 8-22 28-20 30-54z" fill="#e8f6fc" opacity=".92"/></g><rect x="182" y="158" width="116" height="84" fill="#1f6fa8"/><path d="M240 174q26 32 0 52-26-20 0-52z" fill="#fff"/><path d="M200 120v190" stroke="#fff" stroke-width="8" opacity=".8" stroke-linecap="round"/>`,
    ),
  },
];

/** Un menu et une salle fictifs, pour montrer le module en quelques secondes. Les images sont dessinées, pas photographiées. */
export async function remplirExemple() {
  const plats = await Promise.all(
    PLATS.map(async (p) => ({ ...p, id: nouvelId(), image: await preparerPhoto(new Blob([p.dessin], { type: "image/svg+xml" })) })),
  );
  await noterTout([
    ...plats.flatMap(({ id, nom, prix, rubrique, description, poste = "cuisine", image }) => [
      { type: "article.enregistre" as const, corps: { articleId: id, nom, prix, retire: false } },
      { type: "plat.enregistre" as const, corps: { articleId: id, rubrique, description, poste } },
      { type: "plat.photo" as const, corps: { articleId: id, image } },
    ]),
    ...dessinerPlan([
      { nom: "Salle", tables: 6, places: 4 },
      { nom: "Terrasse", tables: 4, places: 2 },
      { nom: "Salon privé", tables: 2, places: 8 },
    ]).map((t) => ({ type: "table.enregistree" as const, corps: { tableId: nouvelId(), ...t, retire: false } })),
  ]);
}
