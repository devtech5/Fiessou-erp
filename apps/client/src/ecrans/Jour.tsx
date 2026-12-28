import { useEffect, useState } from "react";

import { bilan, formaterF, modulesPour, type Ecriture, type Etat, type Moyen } from "@fiessou/noyau";

import { lireJournal, noter } from "../magasin.ts";
import { Montant } from "../mouvement.tsx";
import { entier, Erreur, heure, useAction, type PropsEcran } from "../outils.tsx";
import { Bonjour } from "../metiers/entreprise/Accueil.tsx";
import { totalUv, transactionsFaites } from "../metiers/mobile/resumes.ts";
import { bonsAPreparer, reservationsDuJour } from "../metiers/restaurant/resumes.ts";
import { Moyens } from "./Clients.tsx";
import { nombreux } from "./Essentiel.tsx";
import { TitreCarte } from "./Page.tsx";
import { Bande, chiffreASuivre, Tuiles, type Chiffre } from "./Tuiles.tsx";

/** L'accueil d'un commerce : la caisse du jour, ce qui attend, les modules, puis les ventes. */
export function Jour({ etat, vue }: PropsEcran) {
  const { ecritures } = etat.jour;
  const e = etat.entreprise!;
  const vendeur = e.role === "vendeur";
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <Bande liste={chiffres(etat)} />
      <Tuiles etat={etat} vue={vue}>
        {!vendeur && (
          <a className="bouton creux" href="#depense">
            Nouvelle dépense
          </a>
        )}
      </Tuiles>
      <div className="colonnes egales">
        {!vendeur && <Semaine etat={etat} />}
        <section className="colonne">
          <h2>Aujourd’hui</h2>
          {ecritures.length === 0 ? (
            <p className="doux">{etat.mobile ? "Vos ventes, dépenses et commissions s’afficheront ici." : "Votre première vente s’affichera ici."}</p>
          ) : (
            <ul className="liste">
              {ecritures.map((x) => {
                const ticket = x.genre === "vente" || x.genre === "credit";
                return (
                  <li key={x.id}>
                    <div className="pousse">
                      {ticket ? (
                        <a className="aller" href={`#ticket-${x.id}`} aria-label={`Ticket de ${x.libelle}`}>
                          {x.libelle}
                        </a>
                      ) : (
                        x.libelle
                      )}
                      <p className="doux">
                        {heure(x.le)}, {x.moyen}
                        {x.auteur && x.auteur !== vue.compte!.nom && `, ${x.auteur}`}
                        {x.attente && ", gardé ici"}
                      </p>
                    </div>
                    <b>
                      {x.genre === "depense" && "− "}
                      {formaterF(x.montant)}
                    </b>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** La recette de chaque jour depuis lundi, lue dans le journal de la caisse. */
function Semaine({ etat }: Pick<PropsEcran, "etat">) {
  const [ecritures, definir] = useState<Ecriture[] | null>(null);
  const n = new Date();
  const rang = (n.getDay() + 6) % 7;
  const minuit = (i: number) => new Date(n.getFullYear(), n.getMonth(), n.getDate() - rang + i).getTime();
  const [debut, fin] = [minuit(0), minuit(7)];
  useEffect(() => {
    let present = true;
    void lireJournal({ debut, fin }).then((j) => present && definir(j));
    return () => void (present = false);
  }, [debut, fin, etat]);
  if (!ecritures) return null;
  const montants = JOURS.map((_, i) => bilan(ecritures.filter((e) => e.le >= minuit(i) && e.le < minuit(i + 1))).encaisse);
  const plusHaut = Math.max(...montants);
  // Un seul jour ne se compare à rien.
  if (montants.filter((m) => m > 0).length < 2) return null;
  return (
    <section className="carte">
      <TitreCarte dessin="courbe" titre="Cette semaine">
        <span className="doux">{formaterF(montants.reduce((s, m) => s + m, 0))}</span>
      </TitreCarte>
      <ul className="jours">
        {JOURS.map((jour, i) => (
          <li key={jour} className={i === rang ? "ce-jour" : ""}>
            <span className="muet">
              {jour} : {formaterF(montants[i]!)}
            </span>
            <i style={{ height: `${Math.round((100 * montants[i]!) / plusHaut)}%`, animationDelay: `${i * 45}ms` }} />
            <span aria-hidden="true">{jour.slice(0, 1).toUpperCase()}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** La recette d'abord, puis ce qui compte le plus dans ce commerce. */
function chiffres(etat: Etat): Chiffre[] {
  const { entreprise: e, restaurant, mobile } = etat;
  const { encaisse, depense, aCredit, parMoyen } = bilan(etat.jour.ecritures);
  const siens = new Set(modulesPour(e!).map((m) => m.cle));
  const moyens = [...parMoyen.map((m) => `${m.nom} ${formaterF(m.montant)}`), ...(aCredit > 0 ? [`À crédit ${formaterF(aCredit)}`] : [])];
  const bons = restaurant ? bonsAPreparer(restaurant) : 0;
  const debiteurs = etat.clients.filter((c) => c.du > 0);
  const finis = etat.articles.filter((a) => a.suivi && a.stock <= 0).length;
  const suite: (Chiffre | false | null | undefined)[] = [
    restaurant && siens.has("cuisine") && { nom: "À préparer", valeur: bons, detail: "Voir la cuisine", adresse: "cuisine", presse: bons > 0 },
    restaurant &&
      siens.has("reservations") && { nom: "Réservations", valeur: reservationsDuJour(restaurant), detail: "Aujourd’hui", adresse: "reservations" },
    mobile && siens.has("mobile") && { nom: "Transactions", valeur: transactionsFaites(mobile), detail: "Aujourd’hui", adresse: "mobile" },
    mobile &&
      siens.has("reseaux") && {
        nom: "Réseaux, en UV",
        valeur: mobile.ouvert ? formaterF(totalUv(mobile)) : "À saisir",
        detail: mobile.ouvert ? "Voir les soldes" : "Donner les soldes d’ouverture",
        adresse: "reseaux",
      },
    nombreux(e!) && chiffreASuivre(etat),
    siens.has("clients") && {
      nom: "Créances",
      valeur: formaterF(debiteurs.reduce((s, c) => s + c.du, 0)),
      detail: debiteurs.length === 0 ? "Aucun client ne doit" : `${debiteurs.length} client${debiteurs.length > 1 ? "s" : ""}`,
      adresse: "clients",
    },
    siens.has("articles") && { nom: "Stocks à zéro", valeur: finis, detail: "Voir le stock", adresse: "articles", presse: finis > 0 },
    { nom: "Ventes", valeur: etat.jour.ecritures.filter((x) => x.genre === "vente" || x.genre === "credit").length, detail: "Aujourd’hui" },
  ];
  return [
    {
      nom: e!.role === "vendeur" ? "Recette de ma caisse" : "Recette du jour",
      valeur: <Montant valeur={encaisse} cle={`recette ${e!.id} ${e!.role}`} />,
      detail: [...moyens, ...(depense > 0 ? [`dépenses ${formaterF(depense)}`] : [])].join(", ") || "Aucune vente pour le moment",
      adresse: siens.has("comptes") ? "comptes" : undefined,
    },
    ...suite.filter((c) => !!c),
  ];
}

const MOTIFS = ["Marchandise", "Transport", "Loyer", "Électricité, eau", "Autre"];

export function Depense() {
  const { enCours, erreur, lancer } = useAction();
  return (
    <form
      className="pile"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const moyen = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") as Moyen;
        void lancer(async () => {
          const montant = entier(f.get("montant"));
          if (montant === 0) throw new Error("Saisissez le montant de la dépense.");
          await noter("depense", { montant, motif: String(f.get("motif")), moyen });
          location.hash = "";
        });
      }}
    >
      <a className="retour" href="#">
        Retour
      </a>
      <h1>Nouvelle dépense</h1>
      <label className="champ">
        Montant en F
        <input className="montant" name="montant" inputMode="numeric" autoComplete="off" required />
      </label>
      <fieldset>
        <legend>Motif</legend>
        {MOTIFS.map((m, i) => (
          <label key={m} className="option">
            <input type="radio" name="motif" value={m} defaultChecked={i === 0} />
            {m}
          </label>
        ))}
      </fieldset>
      <p className="doux">Pour un salaire, passez par la fiche de la personne, dans Employés.</p>
      <h2>Mode de règlement</h2>
      <Erreur texte={erreur} />
      <Moyens occupe={enCours} />
    </form>
  );
}
