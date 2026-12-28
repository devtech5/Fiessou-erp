import { ABIDJAN, COMMERCES, COMMUNES, lireFiltre, SECTEURS, VILLES, type Filtre } from "@fiessou/noyau";

import { Icone } from "../icones.tsx";

/** Relit une valeur de liste comme une adresse : ce qui n'existe pas est ignoré. */
export const lireUn = <C extends "rubrique" | "lieu">(champ: C, valeur: string): Filtre[C] =>
  lireFiltre(new URLSearchParams([[champ === "lieu" ? "ville" : "secteur", valeur]]))[champ];

const Options = ({ de }: { de: Record<string, string> }) =>
  Object.entries(de).map(([cle, nom]) => (
    <option key={cle} value={cle}>
      {nom}
    </option>
  ));

export const ChoisirSecteur = ({ valeur, changer }: { valeur: Filtre["rubrique"]; changer: (r: Filtre["rubrique"]) => void }) => (
  <label className="ann-champ">
    <span className="muet">Secteur</span>
    <Icone nom="depot" />
    <select value={valeur ?? ""} onChange={(e) => changer(lireUn("rubrique", e.target.value))}>
      <option value="">Tous les secteurs</option>
      <optgroup label="Entreprises">
        <option value="entreprises">Toutes les entreprises</option>
        <Options de={SECTEURS} />
      </optgroup>
      <optgroup label="Commerces et services">
        <option value="commerces">Tous les commerces</option>
        <Options de={COMMERCES} />
      </optgroup>
    </select>
  </label>
);

export const ChoisirLieu = ({ valeur, changer }: { valeur: Filtre["lieu"]; changer: (l: Filtre["lieu"]) => void }) => (
  <label className="ann-champ">
    <span className="muet">Ville ou commune</span>
    <Icone nom="repere" />
    <select value={valeur ?? ""} onChange={(e) => changer(lireUn("lieu", e.target.value))}>
      <option value="">Toute la Côte d’Ivoire</option>
      <optgroup label="Abidjan et ses communes">
        <option>{ABIDJAN}</option>
        {COMMUNES.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </optgroup>
      <optgroup label="Autres villes">
        {Object.keys(VILLES)
          .filter((v) => v !== ABIDJAN)
          .map((v) => (
            <option key={v}>{v}</option>
          ))}
      </optgroup>
    </select>
  </label>
);

export const ChercherTexte = ({ valeur, changer }: { valeur: string; changer: (q: string) => void }) => (
  <label className="ann-champ">
    <span className="muet">Nom, service ou produit</span>
    <Icone nom="loupe" />
    <input
      type="search"
      placeholder="Nom, service ou produit"
      maxLength={80}
      autoComplete="off"
      enterKeyHint="search"
      value={valeur}
      onChange={(e) => changer(e.target.value)}
    />
  </label>
);
