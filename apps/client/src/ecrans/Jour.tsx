import { useEffect, useState } from "react";

import { bilan, formaterF, modulesPour, type Ecriture, type Moyen } from "@fiessou/noyau";

import { lireJournal, noter } from "../magasin.ts";
import { Montant } from "../mouvement.tsx";
import { entier, Erreur, heure, useAction, type PropsEcran } from "../outils.tsx";
import { resumesEntreprise } from "../metiers/entreprise/Accueil.tsx";
import { resumesMobile } from "../metiers/mobile/resumes.ts";
import { resumesRestaurant } from "../metiers/restaurant/resumes.ts";
import { Moyens } from "./Clients.tsx";
import { ListeModules } from "./Modules.tsx";

/** L'accueil : la caisse du jour, puis les modules de base, chacun avec son chiffre utile. */
export function Jour({ etat, vue }: PropsEcran) {
  const { ecritures } = etat.jour;
  const { encaisse, depense } = bilan(ecritures);
  const role = etat.entreprise!.role;
  const vendeur = role === "vendeur";
  const resume = resumes({ etat, vue });
  const [premier, ...modules] = modulesPour(etat.entreprise!);
  return (
    <>
      <section className="caisse">
        <span>{vendeur ? "Recette de ma caisse" : "Recette du jour"}</span>
        <b>
          <Montant valeur={encaisse} cle={`recette ${etat.entreprise!.id} ${role}`} />
        </b>
        {depense > 0 && <span>Dépenses : {formaterF(depense)}</span>}
      </section>
      {!vendeur && <Semaine etat={etat} />}
      <nav className="gros" aria-label="Accès rapide">
        {/* Sur téléphone, ce bouton est dans la barre du bas. */}
        <a className={etat.mobile ? "premier" : "premier grand-ecran"} href={`#${premier!.cle}`}>
          {premier!.nom}
          {etat.mobile && <span className="doux">{resume.mobile}</span>}
        </a>
        {!vendeur && (
          <a className="large" href="#depense">
            Nouvelle dépense
          </a>
        )}
      </nav>
      <ListeModules modules={modules} resume={resume} />
      <section className="pile">
        <h2>Aujourd’hui</h2>
        {ecritures.length === 0 ? (
          <p className="doux">{etat.mobile ? "Vos ventes, dépenses et commissions s’afficheront ici." : "Votre première vente s’affichera ici."}</p>
        ) : (
          <ul className="liste">
            {ecritures.map((e) => (
              <li key={e.id}>
                <div className="pousse">
                  {e.libelle}
                  <p className="doux">
                    {heure(e.le)}, {e.moyen}
                    {e.auteur && e.auteur !== vue.compte!.nom && `, ${e.auteur}`}
                    {e.attente && ", gardé ici"}
                  </p>
                </div>
                <b>
                  {e.genre === "depense" && "− "}
                  {formaterF(e.montant)}
                </b>
                {(e.genre === "vente" || e.genre === "credit") && (
                  <a className="lien" href={`#ticket-${e.id}`} aria-label={`Ticket de ${e.libelle}`}>
                    Ticket
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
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
      <div className="entre">
        <h2>Cette semaine</h2>
        <span className="doux">{formaterF(montants.reduce((s, m) => s + m, 0))}</span>
      </div>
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

/** Tous les modules sur un écran, depuis la barre du bas. */
export const ToutModules = ({ etat, vue }: PropsEcran) => (
  <>
    <h1>Modules</h1>
    <ListeModules modules={modulesPour(etat.entreprise!)} resume={resumes({ etat, vue })} />
  </>
);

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
