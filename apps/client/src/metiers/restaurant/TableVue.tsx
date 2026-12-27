import type { ButtonHTMLAttributes } from "react";

import { heure } from "../../outils.tsx";
import { formaterF, type Forme, type LigneCommande, type Reservation, type TableSalle } from "@fiessou/noyau";

/** Dimensions en millièmes de la largeur de la salle. */
export const TAILLES_TABLE: Record<Forme, [number, number]> = { ronde: [210, 210], carree: [230, 230], longue: [400, 220] };

export type EtatTable = "libre" | "reservee" | "occupee" | "prete" | "servie";
export const ETATS: Record<EtatTable, string> = {
  libre: "Libre",
  reservee: "Réservée",
  occupee: "En préparation",
  prete: "À servir",
  servie: "Servie",
};

export function etatTable(lignes: LigneCommande[], reservation?: Reservation): EtatTable {
  if (lignes.length === 0) return reservation ? "reservee" : "libre";
  if (lignes.some((l) => l.etat === "pret")) return "prete";
  return lignes.some((l) => l.etat === "prepare") ? "occupee" : "servie";
}

/** Répartit les chaises autour de la table. */
function chaises({ forme, places }: Pick<TableSalle, "forme" | "places">): [number, number][] {
  const [l, h] = TAILLES_TABLE[forme];
  if (forme !== "longue") {
    return Array.from({ length: places }, (_, i) => {
      const angle = (2 * Math.PI * i) / places - Math.PI / 2;
      const r = l / 2 - 26;
      return [l / 2 + r * Math.cos(angle), h / 2 + r * Math.sin(angle)];
    });
  }
  const haut = Math.ceil(places / 2);
  const rang = (n: number, y: number) => Array.from({ length: n }, (_, i): [number, number] => [40 + ((l - 80) * (i + 0.5)) / n, y]);
  return [...rang(haut, 26), ...rang(places - haut, h - 26)];
}

export function TableVue({
  table,
  lignes = [],
  reservation,
  hauteur,
  ...reste
}: { table: TableSalle; lignes?: LigneCommande[]; reservation?: Reservation; hauteur: number } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const [l, h] = TAILLES_TABLE[table.forme];
  const etat = etatTable(lignes, reservation);
  const total = lignes.filter((x) => !x.soldee).reduce((s, x) => s + x.prix * x.quantite, 0);
  const sous = total > 0 ? total.toLocaleString("fr-FR") : etat === "reservee" ? heure(reservation!.debut) : null;
  const r = table.forme === "longue" ? 18 : Math.max(10, Math.min(24, 130 / table.places));
  return (
    <button
      {...reste}
      type="button"
      className={`table ${etat}`}
      style={{ left: `${table.x / 10}%`, top: `${(table.y / hauteur) * 100}%`, width: `${l / 10}%` }}
      aria-label={`Table ${table.nom}, ${table.places} places, ${ETATS[etat]}${total > 0 ? `, ${formaterF(total)}` : ""}${etat === "reservee" ? ` à ${heure(reservation!.debut)}` : ""}`}
    >
      <svg viewBox={`0 0 ${l} ${h}`} aria-hidden="true">
        {chaises(table).map(([x, y], i) => (
          <circle key={i} className="chaise" cx={x} cy={y} r={r} />
        ))}
        {table.forme === "ronde" ? (
          <circle className="plateau" cx={l / 2} cy={h / 2} r={l / 2 - 36} />
        ) : (
          <rect className="plateau" x="38" y="38" width={l - 76} height={h - 76} rx="16" />
        )}
        <text className="numero" x={l / 2} y={sous ? h / 2 - 2 : h / 2 + 18} textAnchor="middle">
          {table.nom}
        </text>
        {sous && (
          <text className="somme" x={l / 2} y={h / 2 + 36} textAnchor="middle">
            {sous}
          </text>
        )}
      </svg>
    </button>
  );
}

export const hauteurSalle = (tables: Pick<TableSalle, "y">[]) => Math.max(600, ...tables.map((t) => t.y + 170));
export const sallesDe = (tables: TableSalle[]) => [...new Set(tables.map((t) => t.salle))];

export function Onglets({ noms, actif, choisir, titre }: { noms: string[]; actif: string; choisir: (n: string) => void; titre: string }) {
  if (noms.length < 2) return null;
  return (
    <div className="onglets defile" role="group" aria-label={titre}>
      {noms.map((n) => (
        <button key={n} aria-pressed={n === actif} onClick={() => choisir(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}
