import { bilan, formaterF, modulesPour, type Moyen } from "@fiessou/noyau";

import { noter } from "../magasin.ts";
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
        <b>{formaterF(encaisse)}</b>
        {depense > 0 && <span>Dépenses : {formaterF(depense)}</span>}
      </section>
      <nav className="gros" aria-label="Accès rapide">
        <a className="premier" href={`#${premier!.cle}`}>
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
