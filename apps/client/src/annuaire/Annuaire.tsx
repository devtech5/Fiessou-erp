import "./annuaire.css";

import { useEffect } from "react";

import { api } from "../api.ts";
import { DEMONSTRATION } from "../demo.ts";
import { Icone, type Trait } from "../icones.tsx";
import { Logo } from "../ecrans/Logo.tsx";
import { Bascule } from "../public/Bascule.tsx";
import { CONNEXION } from "../public/adresses.ts";
import { Lien } from "../public/Lien.tsx";
import { Accueil } from "./Accueil.tsx";
import { useLecture } from "./commun.tsx";
import { Fiche } from "./Fiche.tsx";
import { MesDemandes } from "./MesDemandes.tsx";
import { ACCUEIL, DEMANDES, useAdresse, versRecherche } from "./navigation.ts";
import { Recherche } from "./Recherche.tsx";
import { garderRetour, oublierRetour } from "./retour.ts";

const PAGES: [adresse: string, nom: string, icone: Trait][] = [
  [ACCUEIL, "Accueil", "maison"],
  [versRecherche({}), "Explorer", "loupe"],
  [DEMANDES, "Mes demandes", "facture"],
];

/** L'annuaire public : l'accueil, la recherche, la page d'une entreprise et les demandes de devis. */
export function Annuaire() {
  const adresse = useAdresse();
  const chemin = adresse.split("?", 1)[0]!.replace(/\/$/, "");
  // Revenu ici de lui-même, le visiteur n'a plus d'adresse à retrouver après une connexion.
  useEffect(oublierRetour, []);
  const moi = useLecture("moi", api.annuaire.moi).donnees;
  const page =
    chemin === ACCUEIL ? (
      <Accueil />
    ) : chemin === "/annuaire/recherche" ? (
      <Recherche adresse={adresse} />
    ) : chemin === DEMANDES ? (
      <MesDemandes connecte={moi && moi.acces === "ouvert"} />
    ) : (
      <Fiche key={chemin} id={decodeURIComponent(chemin.slice(ACCUEIL.length + 1))} />
    );
  const liens = PAGES.map(([vers, nom, icone]) => (
    <Lien key={vers} href={vers} aria-current={chemin === vers ? "page" : undefined}>
      <Icone nom={icone} />
      <span>{nom}</span>
    </Lien>
  ));
  // Un compte à terminer passe par la même porte : l'application y reprend où il s'est arrêté.
  const compte =
    moi?.acces === "ouvert" ? (
      <a className="ann-moi" href="/">
        <Icone nom="personnes" />
        <span>{moi.nom?.split(" ")[0]}</span>
      </a>
    ) : (
      <a className="ann-moi" href={CONNEXION} onClick={() => garderRetour()}>
        <Icone nom="personnes" />
        <span>Se connecter</span>
      </a>
    );
  return (
    <div className="ann">
      <header className="ann-entete">
        <div className="ann-large">
          <Lien className="ann-logo" href="/" aria-label="Fiessou, retour à l’arrivée">
            <Logo />
            <span>Fiessou</span>
          </Lien>
          <Bascule cote="public" />
          <nav aria-label="Annuaire">
            {liens}
            {compte}
          </nav>
        </div>
      </header>
      {DEMONSTRATION && <p className="ann-demo">Démonstration : toutes les entreprises de cet annuaire sont inventées.</p>}
      {page}
      <footer className="ann-pied">
        <div className="ann-large">
          <Lien href="/pro">Fiessou Pro, pour gérer votre entreprise</Lien>
          <p>Chaque entreprise remplit sa page. Vérifiez les informations avant de payer.</p>
        </div>
      </footer>
    </div>
  );
}
