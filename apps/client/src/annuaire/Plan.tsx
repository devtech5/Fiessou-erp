import { ABIDJAN, COMMUNES, estCommune, VILLES, type Commune, type Lieu, type Resultat, type Ville } from "@fiessou/noyau";

/** Où se place chaque commune sur le plan simplifié d'Abidjan, de 360 sur 540. */
const PLACES: Record<Commune, [x: number, y: number]> = {
  Abobo: [186, 58],
  Adjamé: [190, 160],
  Yopougon: [62, 178],
  Attécoubé: [104, 262],
  Cocody: [298, 176],
  Plateau: [200, 250],
  Treichville: [160, 390],
  Marcory: [236, 420],
  Koumassi: [310, 384],
  "Port-Bouët": [230, 506],
};
/** Le contour du pays, en longitude et latitude. */
const CONTOUR: [number, number][] = [
  [-7.5, 4.35], [-6.6, 4.7], [-5.9, 5.02], [-5, 5.13], [-4, 5.23], [-3.1, 5.1], [-2.75, 5.6], [-3.2, 6.3], [-3.25, 6.8], [-2.95, 7.2],
  [-2.8, 7.9], [-2.5, 8.2], [-2.7, 9.4], [-3.2, 9.9], [-4.3, 9.65], [-4.7, 9.75], [-5.4, 10.35], [-6.2, 10.55], [-6.9, 10.3], [-7.6, 10.4],
  [-8, 10.15], [-7.85, 8.5], [-8.2, 8.4], [-8.4, 7.55], [-8.3, 6.9], [-8.55, 6.5], [-7.9, 6.2], [-7.4, 5.7],
];
const placer = (longitude: number, latitude: number): [number, number] => [(longitude + 8.75) * 54 + 10, (10.8 - latitude) * 70 + 40];
/** La mer, du Liberia au Ghana ; le reste autour du pays est la terre des voisins. */
const COTE: [number, number][] = [[-16, 9.5], [-9.2, 5.3], ...CONTOUR.slice(0, 6), [-2, 4.75], [6, 4.75], [6, 0], [-16, 0]];
const points = (tour: readonly [number, number][]) => tour.map(([a, b]) => placer(a, b).map(Math.round)).join(" ");
/** Grand-Bassam touche Abidjan : son repère s'écarte un peu. */
const ECARTS: Partial<Record<Ville, [number, number]>> = { "Grand-Bassam": [20, 16] };
/** Le nom se met du côté où il reste de la place. */
const NOMS: Partial<Record<Ville, "gauche" | "droite" | "dessous">> = {
  Abidjan: "gauche",
  "Grand-Bassam": "dessous",
  "San-Pédro": "dessous",
  Divo: "gauche",
  Abengourou: "dessous",
};

function Repere({ lieu, x, y, nombre, choisi, nom, choisir }: {
  lieu: Lieu;
  x: number;
  y: number;
  nombre: number;
  choisi: boolean;
  nom: "gauche" | "droite" | "dessous" | "dessus";
  choisir: (l: Lieu) => void;
}) {
  const l = String(nombre).length * 8 + 22;
  const [tx, ty, ancre] = (
    {
      dessus: [x, y - 22, "middle"],
      dessous: [x, y + 32, "middle"],
      gauche: [x - l / 2 - 6, y + 5, "end"],
      droite: [x + l / 2 + 6, y + 5, "start"],
    } as const
  )[nom];
  return (
    <g
      className={`ann-repere${choisi ? " choisi" : ""}${nombre === 0 ? " vide" : ""}`}
      role="button"
      tabIndex={0}
      aria-pressed={choisi}
      aria-label={`${lieu}, ${nombre} ${nombre > 1 ? "adresses" : "adresse"}`}
      onClick={() => choisir(lieu)}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        choisir(lieu);
      }}
    >
      {/* Une zone de toucher plus grande que le dessin. */}
      <circle cx={x} cy={y - (nom === "dessus" ? 8 : 0)} r="27" fill="transparent" />
      <rect x={x - l / 2} y={y - 14} width={l} height="28" rx="14" />
      <text x={x} y={y + 5} textAnchor="middle">
        {nombre}
      </text>
      <text className="nom" x={tx} y={ty} textAnchor={ancre}>
        {lieu}
      </text>
    </g>
  );
}

/** Le pays, ou Abidjan et ses communes. Un plan dessiné, qui s'affiche sans charger de carte. */
export function Plan({ parLieu, lieu, choisir }: { parLieu: Resultat["parLieu"]; lieu: Lieu | null; choisir: (l: Lieu | null) => void }) {
  const abidjan = lieu === ABIDJAN || (lieu !== null && estCommune(lieu));
  const reperes = abidjan
    ? COMMUNES.map((c) => ({ lieu: c as Lieu, x: PLACES[c][0], y: PLACES[c][1], nom: "dessus" as const }))
    : (Object.keys(VILLES) as Ville[])
        // Une petite ville sans adresse encombrerait le plan ; elle reste dans la liste.
        .filter((v) => parLieu[v] || v === lieu)
        .map((v) => {
          const [x, y] = placer(VILLES[v][1], VILLES[v][0]);
          const [dx, dy] = ECARTS[v] ?? [0, 0];
          return { lieu: v as Lieu, x: x + dx, y: y + dy, nom: NOMS[v] ?? ("dessus" as const) };
        });
  return (
    <div className="ann-plan">
      <svg viewBox={abidjan ? "0 0 360 540" : "0 0 360 520"} role="group" aria-label={abidjan ? "Plan simplifié d’Abidjan" : "Plan simplifié de la Côte d’Ivoire"}>
        {abidjan ? (
          <>
            <path
              className="terre"
              d="M-60-40h500v330q-60 6-96 24-46 20-86 4-22-10-34 10-26 14-44-12-10-60-38-70-20 4-14 46-6 44-40 40-70-14-148 4zM106 368q30-28 78-14 50-10 90 2 60 4 72 36 6 44-46 54-60 14-104 2-66 6-86-24-14-32-4-56zM-60 484q150-14 250-4t250-6v160h-500z"
            />
            <path className="pont" d="M182 292v66M214 300l8 52M280 446v40" />
          </>
        ) : (
          <>
            <path className="voisins" d="M-400-200h1200v900h-1200z" />
            <polygon className="mer" points={points(COTE)} />
            <polygon className="terre" points={points(CONTOUR)} />
          </>
        )}
        {reperes.map((r) => (
          <Repere key={r.lieu} {...r} nombre={parLieu[r.lieu] ?? 0} choisi={r.lieu === lieu} choisir={choisir} />
        ))}
      </svg>
      <p>Plan simplifié</p>
      {lieu && (
        <button type="button" className="bouton creux" onClick={() => choisir(null)}>
          Tout le pays
        </button>
      )}
    </div>
  );
}
