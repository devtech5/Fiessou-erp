import { useEffect, useState } from "react";

import { bilan, formaterF, modulesPour, type Ecriture, type Moyen } from "@fiessou/noyau";

import { DESSINS, Icone } from "../icones.tsx";
import { lireJournal, noter } from "../magasin.ts";
import { Montant } from "../mouvement.tsx";
import { entier, Erreur, heure, useAction, type PropsEcran } from "../outils.tsx";
import { Bonjour, resumesEntreprise } from "../metiers/entreprise/Accueil.tsx";
import { resumesMobile } from "../metiers/mobile/resumes.ts";
import { resumesRestaurant } from "../metiers/restaurant/resumes.ts";
import { Moyens } from "./Clients.tsx";
import { ASuivre, Habitudes, nombreux, Raccourcis } from "./Essentiel.tsx";
import { EnCeMoment } from "./Modules.tsx";
import { TitreCarte } from "./Page.tsx";

/** L'accueil : la caisse du jour, la semaine, puis les modules, chacun avec son chiffre utile. */
export function Jour({ etat, vue }: PropsEcran) {
  const { ecritures } = etat.jour;
  const { encaisse, depense, aCredit, parMoyen } = bilan(ecritures);
  const e = etat.entreprise!;
  const { role } = e;
  const vendeur = role === "vendeur";
  const resume = resumes({ etat, vue });
  const siens = modulesPour(e);
  const [premier, ...modules] = siens;
  const grand = nombreux(e);
  const raccourcis = [
    { nom: premier!.cle === "vendre" ? "Vente" : premier!.nom, adresse: premier!.cle, dessin: DESSINS[premier!.cle] ?? ("panier" as const) },
    ...(vendeur ? [] : [{ nom: "Dépense", adresse: "depense", dessin: "billet" as const }]),
    ...["vendre", "salle", "factures", "clients", "articles"].flatMap((cle) => {
      const m = siens.find((x) => x.cle === cle && x !== premier);
      return m ? [{ nom: cle === "factures" ? "Factures" : cle === "vendre" ? "Vente" : m.nom, adresse: cle, dessin: DESSINS[cle]! }] : [];
    }),
  ].slice(0, 4);
  return (
    <>
      <Bonjour etat={etat} vue={vue} />
      <div className="colonnes">
        <div className="colonne">
          <section className="caisse">
            <span>
              <Icone nom="banque" />
              {vendeur ? "Recette de ma caisse" : "Recette du jour"}
            </span>
            <b>
              <Montant valeur={encaisse} cle={`recette ${e.id} ${role}`} />
            </b>
            <p className="doux">
              {[...parMoyen.map((m) => [m.nom, m.montant] as const), ...(aCredit > 0 ? [["À crédit", aCredit] as const] : [])].map(([nom, montant], i) => (
                <span key={nom}>
                  {i > 0 && " · "}
                  {nom} <strong>{formaterF(montant)}</strong>
                </span>
              ))}
            </p>
            {depense > 0 && <p className="doux">Dépenses : {formaterF(depense)}</p>}
            <Raccourcis nom="Accès rapide" liste={raccourcis} />
          </section>
          {!vendeur && <Semaine etat={etat} />}
          {grand && <Habitudes etat={etat} compteId={vue.compte!.id} />}
        </div>
        {grand ? <ASuivre etat={etat} /> : <EnCeMoment modules={modules} resume={etat.mobile ? { ...resume, [premier!.cle]: resume.mobile! } : resume} />}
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

const pluriel = (n: number, nom: string) => `${n} ${nom}${n > 1 ? "s" : ""}`;

function resumes({ etat, vue }: PropsEcran): Record<string, string> {
  const du = etat.clients.reduce((s, c) => s + c.du, 0);
  const finis = etat.articles.filter((a) => a.suivi && a.stock <= 0).length;
  const equipe = vue.compte!.personnel.filter((p) => p.affectations.some((a) => a.entrepriseId === etat.entreprise!.id)).length;
  const articles = new Set(etat.articles.map((a) => a.modeleId ?? a.id)).size;
  return {
    // Les métiers donnent leurs propres chiffres.
    ...resumesEntreprise(etat),
    ...(etat.mobile ? resumesMobile(etat.mobile) : {}),
    ...(etat.restaurant ? resumesRestaurant(etat.restaurant) : {}),
    clients:
      du > 0 ? `Créances : ${formaterF(du)}` : etat.clients.length > 0 ? pluriel(etat.clients.length, "client") : "Fiches et créances",
    articles: articles === 0 ? "Ajoutez vos articles" : finis > 0 ? `${pluriel(finis, "stock")} à zéro` : pluriel(articles, "article"),
    comptes: "Recettes, dépenses et solde",
    personnel: equipe > 0 ? pluriel(equipe, "personne") : "Fiches, accès, salaires",
    parametres: etat.attente > 0 ? `${etat.attente} à envoyer` : "Tout est à jour",
  };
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
      <p className="doux">Pour un salaire, passez par la fiche de la personne, dans Personnel.</p>
      <h2>Mode de règlement</h2>
      <Erreur texte={erreur} />
      <Moyens occupe={enCours} />
    </form>
  );
}
