import { useState } from "react";

import { ACCES, modulesPour, type Enseigne, type Entreprise } from "@fiessou/noyau";

import { DEMO } from "../demo.ts";
import { DESSINS, Icone, type Trait } from "../icones.tsx";
import type { Vue } from "../magasin.ts";
import { VENTE } from "../metiers/ecran.ts";
import { alertes, nonLus } from "../metiers/entreprise/alertes.ts";
import { accueilPour } from "../metiers/entreprise/index.ts";
import { Feuille } from "../mouvement.tsx";
import { initiales } from "../outils.tsx";
import { ChangerDePersonnage } from "./Demo.tsx";
import { Embleme } from "./Enseigne.tsx";
import { LignesASuivre, Recherche } from "./Essentiel.tsx";

/** Le haut de l'écran : où l'on est, chercher, la liaison, ce qui attend, et soi. */
export function EnTete({
  vue,
  titre,
  entreprise,
  enseigne,
  attente,
  telephone,
  ouvrirMenu,
}: {
  vue: Vue;
  titre: string;
  entreprise?: Entreprise;
  enseigne: Enseigne | null;
  attente: number;
  telephone: boolean;
  ouvrirMenu: () => void;
}) {
  const [cloche, definirCloche] = useState(false);
  const etat = entreprise && vue.etat;
  const suivis = etat ? Object.keys(alertes(etat)).length : 0;
  const lire = etat ? nonLus(etat) : 0;
  const nom = entreprise?.moi?.nom ?? vue.compte!.nom;
  return (
    <header className="entete">
      <div>
        {entreprise && telephone && (
          <button className="outil" aria-label="Menu" aria-haspopup="dialog" onClick={ouvrirMenu}>
            <Icone nom="menu" />
          </button>
        )}
        {(telephone || !entreprise) && (
          <a className="logo" href="#" aria-label="Accueil">
            <Embleme enseigne={enseigne} />
          </a>
        )}
        {entreprise ? (
          <a className="titre" href="#activites" aria-label={`${titre}, changer d’activité`}>
            <strong>{titre}</strong>
          </a>
        ) : (
          <strong>{titre}</strong>
        )}
        {etat && !telephone && <Recherche key={location.hash} etat={etat} />}
        {entreprise && !telephone && (
          <a className={vue.enLigne === false || attente > 0 ? "liaison coupee" : "liaison"} href="#synchro" role="status">
            {[vue.enLigne === false ? "Hors ligne" : attente === 0 && "En ligne", attente > 0 && `${attente} à envoyer`].filter(Boolean).join(", ")}
          </a>
        )}
        {/* Hors ligne, l'étiquette du bas le dit déjà. */}
        {telephone && attente > 0 && vue.enLigne !== false && (
          <a className="liaison coupee" href="#synchro">
            {attente} à envoyer
          </a>
        )}
        {etat && !telephone && modulesPour(entreprise).some((m) => m.cle === "messagerie") && (
          <a className="outil" href="#messagerie" aria-label={lire > 0 ? `Messagerie, ${lire} à lire` : "Messagerie"}>
            <Icone nom="bulle" />
            {lire > 0 && <i aria-hidden="true">{lire}</i>}
          </a>
        )}
        {etat && (
          <button className="outil" aria-haspopup="dialog" aria-label={suivis > 0 ? `À suivre, ${suivis}` : "À suivre"} onClick={() => definirCloche(true)}>
            <Icone nom="cloche" />
            {suivis > 0 && <i aria-hidden="true">{suivis}</i>}
          </button>
        )}
        {entreprise && (
          <a className="moi" href="#compte" aria-label={`Mon compte, ${nom}`}>
            <span className="rond">{initiales(nom)}</span>
            {!telephone && (
              <span className="grand">
                <b>{nom}</b>
                {entreprise.moi?.poste || (entreprise.role === "proprietaire" ? "Propriétaire" : ACCES[entreprise.role].nom)}
              </span>
            )}
          </a>
        )}
        {DEMO && (!telephone || !entreprise) && <ChangerDePersonnage />}
      </div>
      {etat && cloche && (
        <Feuille titre="À suivre" forme="feuille panneau" fermer={() => definirCloche(false)}>
          <h1>À suivre</h1>
          <div onClick={(e) => (e.target as Element).closest("a") && definirCloche(false)}>
            <LignesASuivre etat={etat} />
          </div>
          <button className="bouton creux" onClick={() => definirCloche(false)}>
            Fermer
          </button>
        </Feuille>
      )}
    </header>
  );
}

/** Le geste le plus fréquent de chacun, au milieu de la barre du bas. */
function gestePrincipal(e: Entreprise): { nom: string; adresse: string } | null {
  const modules = modulesPour(e);
  if (accueilPour(e) === null) {
    const m = modules.find((x) => x.cle === "vendre" && !modules.some((y) => y.cle === "mobile")) ?? modules[0]!;
    return { nom: m.cle === "vendre" ? "Nouvelle vente" : m.nom, adresse: m.cle };
  }
  if (modules.some((m) => m.cle === "courses") && VENTE.includes(e.role)) return { nom: "Nouvelle course", adresse: "courses-nouveau.courses" };
  return modules.some((m) => m.cle === "demandes") ? { nom: "Nouveau bon de caisse", adresse: "demandes-nouvelle" } : null;
}

/** Les deux modules de part et d'autre du geste, du plus attendu au moins attendu, avec un nom qui tient dessous. */
const VOISINS: [cle: string, nom: string][] = [
  ["salle", "Salle"],
  ["cuisine", "Cuisine"],
  ["courses", "Courses"],
  ["mobile", "Guichet"],
  ["reseaux", "Réseaux"],
  ["factures", "Factures"],
  ["messagerie", "Messages"],
  ["visiteurs", "Visiteurs"],
  ["caisse", "Trésorerie"],
  ["livraisons", "Colis"],
  ["demandes", "Bons"],
  ["taches", "Tâches"],
  ["planning", "Planning"],
  ["clients", "Clients"],
  ["articles", "Inventaire"],
  ["comptes", "Comptes"],
];

/** Sur téléphone, l'accueil, le geste du jour et le menu restent sous le pouce. */
export function Quai({ entreprise, actif, ouvrirMenu }: { entreprise: Entreprise; actif: string; ouvrirMenu: () => void }) {
  const modules = modulesPour(entreprise);
  const geste = gestePrincipal(entreprise);
  const [gauche, droite] = VOISINS.filter(([cle]) => cle !== geste?.adresse && modules.some((m) => m.cle === cle));
  const lien = (adresse: string, nom: string, dessin: Trait) => (
    <a key={adresse} href={`#${adresse}`} aria-current={actif === adresse ? "page" : undefined}>
      <Icone nom={dessin} />
      {nom}
    </a>
  );
  const voisin = (v?: [string, string]) => v && lien(v[0], v[1], DESSINS[v[0]] ?? "dossier");
  return (
    <nav className="quai" aria-label="Navigation">
      {lien("", "Accueil", "maison")}
      {voisin(gauche)}
      {geste && (
        <a className="geste" href={`#${geste.adresse}`} aria-label={geste.nom} title={geste.nom}>
          <Icone nom="plus" />
        </a>
      )}
      {voisin(droite)}
      <button aria-haspopup="dialog" onClick={ouvrirMenu}>
        <Icone nom="menu" />
        {/* Dans un restaurant, « Menu » est déjà la carte des plats. */}
        {modules.some((m) => m.cle === "carte") ? "Modules" : "Menu"}
      </button>
    </nav>
  );
}
