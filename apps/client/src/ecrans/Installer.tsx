import { useState } from "react";

import { GESTES, installer, passerALaNouvelle, useInstallation } from "../installation.ts";
import { useAction, type PropsEcran } from "../outils.tsx";

const PLUS_TARD = "fiessou-installer-plus-tard";

/** Sur l'accueil : une nouvelle version à prendre, sinon l'application à installer. Jamais les deux. */
export function InvitationInstaller() {
  const { installee, unBouton, nouvelle } = useInstallation();
  const [plusTard, definirPlusTard] = useState(() => localStorage.getItem(PLUS_TARD) !== null);
  const { enCours, lancer } = useAction();
  if (nouvelle) return <NouvelleVersion />;
  if (installee || plusTard || (!unBouton && GESTES !== "apple")) return null;
  const fermer = () => {
    localStorage.setItem(PLUS_TARD, "oui");
    definirPlusTard(true);
  };
  return (
    <section className="carte inviter">
      <img src="/icone-192.png" alt="" width="52" height="52" />
      <div className="pousse">
        <strong>Installez Fiessou sur cet appareil</strong>
        <p className="doux">Une icône pour l’ouvrir d’un geste, même sans Internet.</p>
      </div>
      <div className="rang">
        {unBouton ? (
          <button className="bouton" disabled={enCours} onClick={() => void lancer(installer)}>
            Installer
          </button>
        ) : (
          <a className="bouton" href="#installer">
            Voir comment
          </a>
        )}
        <button className="bouton creux" onClick={fermer}>
          Plus tard
        </button>
      </div>
    </section>
  );
}

function NouvelleVersion() {
  const { enCours, lancer } = useAction();
  return (
    <section className="carte inviter">
      <div className="pousse">
        <strong>Une nouvelle version est prête</strong>
        <p className="doux">Fiessou se rouvre en quelques secondes. Votre travail est gardé.</p>
      </div>
      <button className="bouton" disabled={enCours} onClick={() => void lancer(async () => passerALaNouvelle())}>
        Mettre à jour
      </button>
    </section>
  );
}

const ETAPES = {
  apple: [
    "Ouvrez Fiessou dans Safari.",
    "Touchez le bouton Partager, le carré avec une flèche vers le haut.",
    "Choisissez « Sur l’écran d’accueil », puis « Ajouter ».",
  ],
  mac: ["Dans la barre du haut, ouvrez le menu « Fichier ».", "Choisissez « Ajouter au Dock », puis « Ajouter »."],
  autre: [
    "Ouvrez Fiessou dans Chrome, Edge ou Brave.",
    "Ouvrez le menu du navigateur, en haut à droite.",
    "Choisissez « Installer Fiessou » ou « Ajouter à l’écran d’accueil ».",
  ],
};

export function Installer({ etat }: PropsEcran) {
  const { installee, unBouton, nouvelle } = useInstallation();
  const { enCours, lancer } = useAction();
  return (
    <>
      <h1>Installer Fiessou</h1>
      {nouvelle && <NouvelleVersion />}
      {installee ? (
        <p className="message bien">Fiessou est installé sur cet appareil.</p>
      ) : (
        <>
          <p>Fiessou s’ouvre alors depuis son icône, en plein écran, et marche sans Internet comme aujourd’hui.</p>
          {unBouton ? (
            <button className="bouton large" disabled={enCours} onClick={() => void lancer(installer)}>
              Installer sur cet appareil
            </button>
          ) : (
            <>
              {/* Sur iPhone, l'application installée a sa propre mémoire, séparée de Safari. */}
              {GESTES !== "autre" && etat.attente > 0 && (
                <p className="message">
                  {etat.attente > 1 ? `${etat.attente} opérations ne sont pas encore envoyées` : "Une opération n’est pas encore envoyée"}. Retrouvez
                  Internet avant d’installer.
                </p>
              )}
              <ol className="etapes-installer">
                {ETAPES[GESTES].map((texte) => (
                  <li key={texte}>{texte}</li>
                ))}
              </ol>
              {GESTES !== "autre" && <p className="doux">Vous vous connecterez une fois de plus, à la première ouverture.</p>}
            </>
          )}
        </>
      )}
      <a className="retour" href="#parametres">Retour aux paramètres</a>
    </>
  );
}
