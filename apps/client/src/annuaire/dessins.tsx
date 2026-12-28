import { useId } from "react";

import { estSecteur, ouvreLaNuit, SECTEURS, type Carte, type Commerce, type Rubrique, type Secteur } from "@fiessou/noyau";

/**
 * Les bannières, dessinées pour Fiessou : un immeuble ou un entrepôt pour une
 * entreprise, une devanture pour un commerce, de nuit pour qui ouvre la nuit.
 * Rien n'y vient d'une saisie, sauf la couleur, que le serveur a contrôlée.
 */

export const COULEURS: Record<Rubrique, string> = {
  btp: "#b5651d",
  sante: "#0f7f8c",
  distribution: "#7a4a9a",
  informatique: "#2b5fa8",
  communication: "#c23b5e",
  logistique: "#2f6b4f",
  securite: "#42566b",
  conseil: "#8a5a14",
  agriculture: "#5c7f22",
  maquis: "#b3262e",
  restaurant: "#8e3b6e",
  boutique: "#e2572b",
  magasin: "#a36a12",
  hotel: "#2f6f9f",
  residence: "#4d7a3a",
  bar: "#5a3a9a",
  livreur: "#c4590c",
  demenageur: "#0f6f86",
  vtc: "#17806d",
};

/** Au trait, dans un carré de 28. */
const TRAITS: Record<Secteur, string> = {
  btp: "M4 20h20M8 20V8h12v12M14 4v4M11 12h2M15 12h2M11 16h2M15 16h2",
  sante: "M11 5h6v6h6v6h-6v6h-6v-6H5v-6h6z",
  distribution: "M14 4l10 5v10l-10 5L4 19V9zM4 9l10 5 10-5M14 14v10",
  informatique: "M4 6h20v13H4zM10 24h8M14 19v5",
  communication: "M5 11h5l11-6v18l-11-6H5zM10 17l2 6",
  logistique: "M3 8h13v11H3zM16 12h5l4 4v3h-9M8 22a2 2 0 1 0 .1 0M20 22a2 2 0 1 0 .1 0",
  securite: "M14 4l9 3v7q0 7-9 11-9-4-9-11V7zM10 14l3 3 5-6",
  conseil: "M5 23V13M11 23V6M17 23v-8M23 23V9",
  agriculture: "M14 24V12M14 14Q5 14 5 6q9 0 9 8M14 18q9 0 9-8-9 0-9 8",
};
/** En plein, au milieu d'une devanture de 160 sur 124. */
const ENSEIGNES: Record<Commerce, string> = {
  maquis:
    "M56 76h36v26q0 6-6 6H62q-6 0-6-6zm36 5h6q6 0 6 6v6q0 6-6 6h-6v-5h5q2 0 2-2v-4q0-2-2-2h-5zM54 76q0-9 9-8 3-6 11-4 7-4 11 3 9-1 9 9z",
  restaurant: "M62 64h3v14h3V64h3v14h3V64h3v18q0 4-5 5v21h-5V87q-5-1-5-5zM90 64q10 4 9 24h-5v20h-5z",
  boutique: "M50 78q12 2 18-8l26 18q14 2 14 14H50z",
  magasin: "M54 74l26-9 26 9v26l-26 9-26-9zm5 4v18l19 7V84zm42 0l-19 6v19l19-7z",
  hotel: "M50 70h5v16h50q5 0 5 6v14h-5v-7H55v7h-5zM59 74h16v9H59z",
  residence: "M80 64l28 22h-6v22H86V94H74v14H58V86h-6z",
  bar: "M58 66h44L83 87v14h10v5H67v-5h10V87zm9 5l5 6h16l5-6z",
  livreur: "M50 74h20v14H50zM88 70h9l7 17a9 9 0 1 1-5 2l-3-8-8 14H74a9 9 0 1 1-17-5h23l10-14h-2z",
  demenageur: "M48 70h36v27H48zM87 78h13l9 10v9H87zM58 97a6 6 0 1 0 .1 0zM98 97a6 6 0 1 0 .1 0z",
  vtc: "M56 86l8-16h32l8 16h4v16h-6v5h-8v-5H66v5h-8v-5h-6V86zm7 0h34l-5-11H68z",
};
/** Ceux qui roulent : on dessine leur véhicule sur la route. */
const ROULENT: readonly Rubrique[] = ["livreur", "demenageur", "vtc"];
const ENTREPOTS: readonly Rubrique[] = ["logistique", "distribution", "agriculture"];

const composantes = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hex = (v: number[]) => `#${v.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
const foncer = (c: string, k: number) => hex(composantes(c).map((v) => v * k));
const eclaircir = (c: string, k: number) => hex(composantes(c).map((v) => v + (255 - v) * k));

const suite = (n: number) => Array.from({ length: n }, (_, i) => i);

function Devanture({ rubrique, c }: { rubrique: Commerce; c: string }) {
  return (
    <>
      <path d="M18 14h124v110H18z" fill="#f6ead3" />
      <path d="M12 8h136v22H12z" fill={foncer(c, 0.78)} />
      <path d="M32 50h96v62H32z" fill="#fff7e2" />
      <path d="M32 50h96v10H32zM10 28h140v5H10z" fill="#0002" />
      <path d={ENSEIGNES[rubrique]} fill={foncer(c, 0.85)} />
      {suite(8).map((n) => (
        <path key={n} d={`M${10 + n * 17.5} 28h17.5v22a8.75 8.75 0 0 1-17.5 0z`} fill={n % 2 ? "#fff" : c} />
      ))}
      <path d="M26 112h108v12H26z" fill={foncer(c, 0.6)} />
    </>
  );
}

function Immeuble({ rubrique, c, nuit }: { rubrique: Secteur; c: string; nuit: boolean }) {
  const bas = ENTREPOTS.includes(rubrique);
  return (
    <>
      {bas ? (
        <>
          <path d="M4 52l38-20 38 20 38-20 38 20v72H4z" fill={eclaircir(c, 0.12)} />
          <path d="M4 52l38-20 38 20 38-20 38 20v8l-38-20-38 20-38-20-38 20z" fill={foncer(c, 0.7)} />
          <path d="M16 84h34v40H16zM110 84h34v40h-34z" fill="#eef3f3" />
          <path
            d="M16 92h34M16 100h34M16 108h34M16 116h34M110 92h34M110 100h34M110 108h34M110 116h34"
            stroke="#b7c5c9"
            strokeWidth="2"
          />
        </>
      ) : (
        <>
          <path d="M106 40h44v84h-44z" fill={eclaircir(c, 0.45)} />
          <path d="M24 4h92v120H24z" fill={c} />
          <path d="M106 4h10v120h-10z" fill={foncer(c, 0.72)} />
          {suite(15).map((n) => {
            const [i, j] = [Math.floor(n / 5), n % 5];
            return <path key={n} d={`M${31 + j * 15} ${10 + i * 13}h11v9h-11z`} fill={nuit && (i + j) % 2 ? "#ffd98a" : "#dff1f5"} />;
          })}
          <path d="M122 50h20v9h-20zM122 67h20v9h-20zM122 84h20v9h-20zM122 101h20v9h-20z" fill="#e9f4f6" />
          <path d="M52 98h36v26H52z" fill="#dff1f5" />
          <path d="M70 98v26" stroke="#7f9aa1" strokeWidth="2" />
        </>
      )}
      {rubrique === "btp" && (
        <path d="M150 124V-6M118-2h52M150-6l-14 4M150-6l14 4M126-2v22" stroke="#f2a632" strokeWidth="4" fill="none" />
      )}
      <rect x="48" y="50" width={bas ? 64 : 44} height={bas ? 30 : 42} rx="7" fill="#fff" />
      <svg x={bas ? 65 : 55} y={bas ? 50 : 55} width="30" height={bas ? 30 : 32} viewBox="0 0 28 28">
        <path d={TRAITS[rubrique]} fill="none" stroke={foncer(c, 0.8)} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
}

const Batiment = ({ rubrique, c, nuit }: { rubrique: Rubrique; c: string; nuit: boolean }) =>
  estSecteur(rubrique) ? <Immeuble rubrique={rubrique} c={c} nuit={nuit} /> : <Devanture rubrique={rubrique} c={c} />;

/** La devanture seule, pour la rue de l'accueil. */
export const Vitrine = ({ rubrique }: { rubrique: Rubrique | "entreprises" }) => (
  <svg viewBox="0 0 160 124" aria-hidden="true">
    {rubrique === "entreprises" ? (
      <Immeuble rubrique="informatique" c={COULEURS.informatique} nuit={false} />
    ) : (
      <Batiment rubrique={rubrique} c={COULEURS[rubrique]} nuit={false} />
    )}
  </svg>
);

export const IconeSecteur = ({ secteur }: { secteur: Secteur }) => (
  <svg className="icone" viewBox="0 0 28 28" aria-hidden="true">
    <path d={TRAITS[secteur]} />
  </svg>
);
export const SECTEURS_EN_ORDRE = Object.keys(SECTEURS) as Secteur[];

const Palmier = ({ x, sens = 1, nuit }: { x: number; sens?: 1 | -1; nuit: boolean }) => (
  <g transform={`translate(${x} 0) scale(${sens} 1)`}>
    <path d="M66 150q8-34 2-68l5-1q9 34 3 69z" fill={nuit ? "#2b2a3a" : "#6b4526"} />
    <path
      d="M70 82q-28-14-42 8 22-8 42-8 22-22 42-2-24-6-42 2-6-24-30-24 18 8 30 24 18-24 34-16-20 0-34 16z"
      fill={nuit ? "#1d5a4a" : "#2f7d55"}
    />
  </g>
);

/** La bannière d'une page. `large` : sur toute la largeur d'un ordinateur. */
export function Banniere({ carte, large = false }: { carte: Pick<Carte, "id" | "rubrique" | "horaires" | "couleur">; large?: boolean }) {
  const ciel = useId();
  const c = carte.couleur ?? COULEURS[carte.rubrique];
  const nuit = ouvreLaNuit(carte.horaires);
  // Chaque entreprise garde toujours le même quartier derrière elle.
  const graine = [...carte.id].reduce((s, l) => s + l.charCodeAt(0), 0);
  return (
    <svg className="ann-banniere" viewBox={large ? "-300 0 990 190" : "0 0 390 190"} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id={ciel} x2="0" y2="1">
          <stop stopColor={nuit ? "#081d3a" : "#7cc8d8"} />
          <stop offset="1" stopColor={nuit ? "#4a5a9a" : "#fff0cf"} />
        </linearGradient>
      </defs>
      <path d="M-300 0h990v190h-990z" fill={`url(#${ciel})`} />
      {nuit ? (
        <>
          <circle cx="330" cy="36" r="15" fill="#fdf3cf" />
          <circle cx="337" cy="31" r="13" fill="#1a3260" />
          <path
            d="M96 22h2v2h-2zM250 16h2v2h-2zM40 40h2v2h-2zM-90 26h2v2h-2zM-180 44h2v2h-2zM460 22h2v2h-2zM560 40h2v2h-2z"
            fill="#fff"
          />
        </>
      ) : (
        <circle cx="330" cy="40" r="20" fill="#fff" opacity=".9" />
      )}
      {suite(20).map((n) => {
        const i = n - 6;
        const h = 34 + ((graine * 7 + i * i * 13 + i * 29 + 400) % 58);
        return (
          <path
            key={n}
            d={`M${i * 50 - 4} ${150 - h}h44v${h}h-44z`}
            fill={nuit ? (i % 2 ? "#17365f" : "#1d4070") : i % 2 ? "#c9cede" : "#b5bed3"}
          />
        );
      })}
      <Palmier x={20} nuit={nuit} />
      <Palmier x={-180} nuit={nuit} />
      <Palmier x={440} sens={-1} nuit={nuit} />
      <Palmier x={640} sens={-1} nuit={nuit} />
      <path d="M-300 148h990v42h-990z" fill={nuit ? "#2a3d5c" : "#c3ced0"} />
      <path d="M-300 148h990v5h-990z" fill={nuit ? "#4b628a" : "#eef3f3"} />
      {ROULENT.includes(carte.rubrique) ? (
        <>
          <path d="M-300 176h990" stroke="#fff" strokeWidth="3" strokeDasharray="26 18" opacity=".8" />
          <ellipse cx="195" cy="166" rx="92" ry="6" fill="#0003" />
          <svg x="100" y="24" width="190" height="146" viewBox="46 62 66 50" overflow="visible">
            <path d={ENSEIGNES[carte.rubrique as Commerce]} fill={nuit ? eclaircir(c, 0.35) : c} />
          </svg>
        </>
      ) : (
        <>
          {nuit && <ellipse cx="195" cy="158" rx="130" ry="15" fill="#ffd98a" opacity=".5" />}
          <svg x="104" y="12" width="182" height="146" viewBox="0 0 160 124" overflow="visible">
            <Batiment rubrique={carte.rubrique} c={c} nuit={nuit} />
          </svg>
        </>
      )}
    </svg>
  );
}
