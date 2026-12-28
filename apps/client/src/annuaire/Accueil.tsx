import { useState } from "react";

import { aLieu, COMMERCES, COMMUNES, estSecteur, SANS_FILTRE, SECTEURS, type Carte, type Commerce, type Filtre } from "@fiessou/noyau";

import { api } from "../api.ts";
import { aller, INSCRIPTION } from "../public/adresses.ts";
import { Lien } from "../public/Lien.tsx";
import { ChercherTexte, ChoisirLieu, ChoisirSecteur } from "./champs.tsx";
import { Attente, Cartes, Partie, useLecture } from "./commun.tsx";
import { IconeSecteur, SECTEURS_EN_ORDRE, Vitrine } from "./dessins.tsx";
import { versRecherche } from "./navigation.ts";
import { Plan } from "./Plan.tsx";

const RUE: ["entreprises" | Commerce, string][] = [["entreprises", "Entreprises"], ...(Object.entries(COMMERCES) as [Commerce, string][])];
/** Deux rangées pleines sur un ordinateur, sinon une seule. */
const montrer = (cartes: readonly Carte[]) => cartes.slice(0, cartes.length < 8 ? 4 : 8);

export function Accueil() {
  const [f, definir] = useState<Filtre>(SANS_FILTRE);
  const tout = useLecture("tout", async () => {
    const [annuaire, ouverts, nuit] = await Promise.all([
      api.annuaire.chercher({}),
      api.annuaire.chercher({ rubrique: "commerces", heure: "maintenant" }),
      api.annuaire.chercher({ heure: "nuit" }),
    ]);
    return { annuaire, ouverts, nuit };
  });
  const { annuaire, ouverts, nuit } = tout.donnees ?? {};
  const entreprises = montrer(annuaire?.cartes.filter((c) => estSecteur(c.rubrique)) ?? []);
  const voir = (filtre: Partial<Filtre>) => (
    <Lien className="ann-suite" href={versRecherche(filtre)}>
      Tout voir
    </Lien>
  );
  return (
    <main className="ann-accueil">
      <div className="ann-haut">
        <div className="ann-large">
          <h1>Trouvez une entreprise, un service ou un produit</h1>
          <form
            role="search"
            className="ann-chercher"
            onSubmit={(e) => {
              e.preventDefault();
              aller(versRecherche(f));
            }}
          >
            <ChercherTexte valeur={f.q} changer={(q) => definir({ ...f, q })} />
            <ChoisirSecteur valeur={f.rubrique} changer={(rubrique) => definir({ ...f, rubrique })} />
            <ChoisirLieu valeur={f.lieu} changer={(lieu) => definir({ ...f, lieu })} />
            <button className="ann-orange">Chercher</button>
          </form>
        </div>
        <ul className="ann-rue">
          {RUE.map(([rubrique, nom]) => (
            <li key={rubrique}>
              <Lien href={versRecherche({ rubrique })}>
                {nom}
                <Vitrine rubrique={rubrique} />
              </Lien>
            </li>
          ))}
        </ul>
      </div>
      <div className="ann-large ann-corps">
        <Partie titre="Entreprises par secteur" suite={voir({ rubrique: "entreprises" })}>
          <ul className="ann-secteurs">
            {SECTEURS_EN_ORDRE.map((s) => (
              <li key={s}>
                <Lien href={versRecherche({ rubrique: s })}>
                  <IconeSecteur secteur={s} />
                  {SECTEURS[s]}
                </Lien>
              </li>
            ))}
          </ul>
          <Attente lecture={tout} />
          <Cartes cartes={entreprises} glisse />
        </Partie>
        {!!ouverts?.total && (
          <Partie titre="Commerces ouverts maintenant" suite={voir({ rubrique: "commerces", heure: "maintenant" })}>
            <Cartes cartes={montrer(ouverts.cartes)} glisse />
          </Partie>
        )}
        {!!nuit?.total && (
          <Partie titre="Ouverts la nuit" suite={voir({ heure: "nuit" })}>
            <Cartes cartes={montrer(nuit.cartes)} glisse />
          </Partie>
        )}
        {annuaire && (
          <Partie titre="Choisissez votre ville ou votre commune">
            <div className="ann-lieux">
              <Plan parLieu={annuaire.parLieu} lieu={null} choisir={(lieu) => aller(versRecherche({ lieu }))} />
              <ul>
                {COMMUNES.map((c) => (
                  <li key={c}>
                    <Lien href={versRecherche({ lieu: c })} aria-label={`Les adresses ${aLieu(c)}`}>
                      {c}
                      <span>{annuaire.parLieu[c] ?? 0}</span>
                    </Lien>
                  </li>
                ))}
              </ul>
            </div>
          </Partie>
        )}
        <section className="ann-inscrire">
          <div>
            <h2>Votre entreprise n’y est pas encore ?</h2>
            <p>Votre page est gratuite. Créez votre compte, remplissez-la et recevez des demandes de devis.</p>
          </div>
          <a className="ann-orange" href={INSCRIPTION}>
            Inscrire mon entreprise
          </a>
        </section>
      </div>
    </main>
  );
}
