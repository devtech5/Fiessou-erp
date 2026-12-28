import { formaterF, modulesPour, type Bureau } from "@fiessou/noyau";

import { nombreux, Recherche } from "../../ecrans/Essentiel.tsx";
import { useAppareil } from "../../ecrans/Menu.tsx";
import { TitreCarte } from "../../ecrans/Page.tsx";
import { Bande, chiffreASuivre, Tuiles, type Chiffre } from "../../ecrans/Tuiles.tsx";
import type { PropsEcran } from "../../outils.tsx";
import { departNote } from "./Caisse.tsx";
import { enCours, peutDecider, peutPayer, somme } from "./commun.tsx";
import { ListeDemandes } from "./Demandes.tsx";
import { mesTravaux, MonTravail } from "./Planning.tsx";
import { Arrivee, SurPlace, VisiteurAttend } from "./Visiteurs.tsx";

export function Bonjour({ etat, vue }: PropsEcran) {
  const e = etat.entreprise!;
  const telephone = useAppareil() === "telephone";
  const jour = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <>
      <div>
        <h1>Bonjour {(e.moi?.nom ?? vue.compte!.nom).split(" ")[0]}</h1>
        <p className="doux">
          {jour[0]!.toUpperCase() + jour.slice(1)}
          {[e.moi?.poste, e.moi?.service].filter(Boolean).map((x) => `, ${x}`)}
        </p>
      </div>
      {/* Ailleurs que sur téléphone, la recherche est déjà en haut de l'écran. */}
      {telephone && nombreux(e) && <Recherche etat={etat} />}
    </>
  );
}

const PasOuvert = () => (
  <p>Rien n’est ouvert pour vous dans cette entreprise en ce moment. Demandez à votre responsable de vérifier votre accès.</p>
);

const tresorerie = (bureau: Bureau): Chiffre => ({
  nom: "Trésorerie disponible",
  valeur: departNote(bureau) ? formaterF(somme(bureau.soldes)) : "À saisir",
  detail: departNote(bureau) ? "Voir le détail" : "Saisir les soldes de départ",
  adresse: "caisse",
});

/** Le directeur voit où est l'argent, ce qui attend sa décision et ce qui presse, puis ses modules. */
export function AccueilDirection({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const aValider = bureau.demandes.filter((d) => peutDecider(e, d));
  const aPayer = bureau.demandes.filter((d) => peutPayer(e, d));
  const presents = bureau.visites.filter((v) => v.depart === null).length;
  const avances = bureau.avances.reduce((s, a) => s + a.reste, 0);
  const visiteurs = modulesPour(e).some((m) => m.cle === "visiteurs");
  const services = bureau.parService.some((s) => s.nom !== "Sans service") ? bureau.parService : [];
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      {e.equipe.length === 0 && e.role === "proprietaire" && (
        <p className="message">
          Commencez par ajouter votre personnel et ouvrir ses accès. <a href="#personnel">Ajouter une personne</a>
        </p>
      )}
      <Bande
        liste={[
          tresorerie(bureau),
          {
            nom: "Bons à approuver",
            valeur: aValider.length,
            detail: aValider.length > 0 ? `${formaterF(somme(aValider))}, décider` : "Aucun en attente",
            adresse: "demandes",
            presse: aValider.length > 0,
          },
          chiffreASuivre(etat),
        ]}
      />
      <Tuiles etat={etat} vue={vue} />
      <div className="colonnes">
        <section className="carte duo">
          <a href="#comptes">
            <span className="doux">Dépenses du mois</span>
            <b>{formaterF(bureau.depenseMois)}</b>
          </a>
          <a href="#demandes">
            <span className="doux">À décaisser</span>
            <b>{formaterF(somme(aPayer))}</b>
          </a>
        </section>
        <section className="carte duo">
          {visiteurs && (
            <a href="#visiteurs">
              <span className="doux">{presents > 1 ? "Visiteurs" : "Visiteur"} sur place</span>
              <b>{presents}</b>
            </a>
          )}
          <a href="#avances">
            <span className="doux">Avances en cours</span>
            <b>{formaterF(avances)}</b>
          </a>
        </section>
        {services.length > 0 && (
          <section className="carte pile">
            <TitreCarte dessin="courbe" titre="Dépenses par service" />
            <div>
              {services.map((s) => (
                <div key={s.nom} className="service">
                  <div>
                    {s.nom} <b>{formaterF(s.montant)}</b>
                  </div>
                  <i style={{ width: `${Math.round((100 * s.montant) / services[0]!.montant)}%` }} />
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

export function AccueilComptable({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const aPayer = bureau.demandes.filter((d) => d.statut === "validee");
  const attend = bureau.demandes.filter((d) => d.statut === "attente").length;
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      <Bande
        liste={[
          tresorerie(bureau),
          {
            nom: "Bons à décaisser",
            valeur: aPayer.length,
            detail:
              aPayer.length > 0 ? `${formaterF(somme(aPayer))}, décaisser` : attend > 0 ? `${attend} en attente d’approbation` : "Aucun en attente",
            adresse: "demandes",
            presse: aPayer.length > 0,
          },
          chiffreASuivre(etat),
        ]}
      />
      <Tuiles etat={etat} vue={vue} />
    </>
  );
}

export function AccueilEmploye({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  const miennes = bureau.demandes;
  const travaux = mesTravaux(etat).length;
  const avance = bureau.avances.find((a) => a.id === e.moi?.id);
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <VisiteurAttend bureau={bureau} entreprise={e} />
      <Bande
        liste={[
          { nom: "Mon travail", valeur: travaux, detail: travaux > 0 ? "À faire ou en cours" : "Rien en cours", adresse: "planning" },
          { nom: "Mes bons en cours", valeur: miennes.filter(enCours).length, detail: "Demander un bon", adresse: "demandes-nouvelle" },
          avance ? { nom: "Avance à retenir", valeur: formaterF(avance.reste) } : chiffreASuivre(etat),
        ]}
      />
      <Tuiles etat={etat} vue={vue} />
      <div className="colonnes egales">
        <MonTravail etat={etat} />
        <section className="carte pile">
          <TitreCarte dessin="billet" titre="Mes bons de caisse" />
          <ListeDemandes
            demandes={[...miennes.filter(enCours), ...miennes.filter((d) => !enCours(d))].slice(0, 20)}
            entreprise={e}
            bureau={bureau}
            vide="Vos bons de caisse s’afficheront ici."
          />
        </section>
      </div>
    </>
  );
}

export function AccueilGardien({ etat, vue }: PropsEcran) {
  const { bureau, entreprise: e } = etat;
  if (!bureau || !e) return <PasOuvert />;
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <SurPlace visites={bureau.visites} />
      <Arrivee entreprise={e} />
      <Tuiles etat={etat} vue={vue} />
    </>
  );
}
